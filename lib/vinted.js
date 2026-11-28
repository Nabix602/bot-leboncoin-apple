// Lecture des recherches Vinted (pages publiques, sans compte). Une seule tentative, aucun contournement.
import { BlocageError } from './leboncoin.js';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';
const HEADERS = { 'user-agent': UA, accept: 'text/html,application/xhtml+xml', 'accept-language': 'fr-FR,fr;q=0.9' };

export const estVinted = (u) => {
  try {
    const h = new URL(u).hostname;
    return h === 'vinted.fr' || h.endsWith('.vinted.fr');
  } catch {
    return false;
  }
};

const decode = (s) =>
  String(s || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ');

const nombre = (s) => {
  const m = String(s).match(/(\d+(?:[.,]\d+)?)\s*€/);
  return m ? Number(m[1].replace(',', '.')) : null;
};

/** Lit les annonces d'une page de recherche Vinted (titre, prix, état, photo, lien). */
export function extraireAnnoncesVinted(html) {
  const items = new Map();
  const morceaux = html.split(/data-testid="product-item-id-(\d+)"/).slice(1);
  for (let i = 0; i < morceaux.length; i += 2) {
    const id = morceaux[i];
    const bloc = morceaux[i + 1] || '';
    if (items.has(id) || /--/.test(bloc.slice(0, 3))) continue;
    const alt = decode((bloc.match(/<img[^>]*\balt="([^"]*)"/) || [])[1]);
    const src = decode((bloc.match(/<img[^>]*\bsrc="(https:[^"]+)"/) || [])[1]);
    const href = decode((bloc.match(/href="(\/items\/\d+[^"]*)"/) || [])[1]);
    if (!alt || !href) continue;
    // alt : « titre, Marque: …, Modèle: …, État: …, 110.00 €, 116.20 € » (le dernier prix inclut la protection acheteur)
    const euros = [...alt.matchAll(/(\d+(?:[.,]\d+)?)\s*€/g)].map((m) => Number(m[1].replace(',', '.')));
    const prix = euros.length >= 2 ? euros[euros.length - 2] : euros[0] ?? null;
    const titre = alt.split(/,\s*Marque:/)[0].trim();
    const etat = (alt.match(/État:\s*([^,]+)/) || [])[1] || '';
    items.set(id, {
      id: `vinted-${id}`,
      url: `https://www.vinted.fr${href.split('?')[0]}`,
      title: titre,
      price: Number.isFinite(prix) ? prix : null,
      description: etat ? `État : ${etat}` : '',
      images: src ? [src] : [],
      image: src || null,
      vinted: true,
    });
  }
  return [...items.values()];
}

export async function recupererVinted(url, { timeoutMs = 8000 } = {}) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(timeoutMs) });
  if (res.status === 403 || res.status === 429) throw new BlocageError(`Vinted a refusé la requête (HTTP ${res.status})`);
  if (!res.ok) throw new Error(`Vinted : HTTP ${res.status}`);
  const items = extraireAnnoncesVinted(await res.text());
  if (!items.length) throw new BlocageError('Vinted : aucune annonce lisible dans la page');
  return items;
}

/** Complète une annonce avec sa description et ses photos (page de l'annonce). Garde l'annonce telle quelle en cas d'échec. */
export async function enrichirVinted(item, { timeoutMs = 6000 } = {}) {
  try {
    const res = await fetch(item.url, { headers: HEADERS, signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return item;
    const html = await res.text();
    const desc = decode(
      (html.match(/<meta[^>]*property="og:description"[^>]*content="([^"]*)"/) || html.match(/<meta[^>]*content="([^"]*)"[^>]*property="og:description"/) || [])[1]
    );
    const photos = [
      ...new Set([...html.matchAll(/https:\/\/images\d*\.vinted\.net\/t\/[^"'\\\s]+?\/(?:f800|1024x768|800x600)\/[^"'\\\s]+/g)].map((m) => decode(m[0]))),
    ].slice(0, 4);
    const images = photos.length ? photos : item.images;
    return { ...item, description: [item.description, desc].filter(Boolean).join('\n'), images, image: images[0] || item.image };
  } catch {
    return item;
  }
}
