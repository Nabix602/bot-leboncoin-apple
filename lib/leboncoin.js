// Lecture des pages de recherche Leboncoin (sans compte), à faible fréquence.
//
// ⚠️ Leboncoin protège son site contre les robots et ses conditions d'utilisation interdisent l'extraction
// automatisée. Depuis un hébergeur comme Vercel, les requêtes seront peut-être refusées. Dans ce cas le bot
// le signale et s'arrête : il ne cherche PAS à contourner la protection.

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

import { reglage } from './reglages.js';

export class BlocageError extends Error {}

/** URLs de recherche à surveiller : variable LBC_SEARCH_URLS (une par ligne), 6 maximum. */
export function urlsConfigurees(valeur = reglage('LBC_SEARCH_URLS')) {
  return String(valeur || '')
    .split(/\s+/)
    .filter(Boolean)
    .filter((u) => {
      try {
        const h = new URL(u).hostname;
        return h === 'leboncoin.fr' || h.endsWith('.leboncoin.fr') || h === 'vinted.fr' || h.endsWith('.vinted.fr');
      } catch {
        return false;
      }
    })
    .slice(0, 6);
}

const estAnnonce = (o) => o && typeof o === 'object' && o.list_id !== undefined && typeof o.subject === 'string';

/** Cherche les annonces dans le JSON de la page, où qu'elles soient (robuste aux changements de structure). */
export function extraireAnnonces(html) {
  const m = String(html).match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return null;
  let data;
  try {
    data = JSON.parse(m[1]);
  } catch {
    return null;
  }

  const trouvees = new Map();
  const visiter = (noeud, profondeur = 0) => {
    if (!noeud || typeof noeud !== 'object' || profondeur > 14) return;
    if (Array.isArray(noeud) && noeud.some(estAnnonce)) {
      for (const ad of noeud.filter(estAnnonce)) trouvees.set(String(ad.list_id), ad);
      return;
    }
    for (const v of Object.values(noeud)) visiter(v, profondeur + 1);
  };
  visiter(data);
  return [...trouvees.values()];
}

export function versItem(ad) {
  const prix = Array.isArray(ad.price)
    ? ad.price[0]
    : typeof ad.price === 'number'
      ? ad.price
      : ad.price_cents
        ? ad.price_cents / 100
        : null;
  const id = String(ad.list_id);
  const images = [
    ...new Set(
      [...(Array.isArray(ad.images?.urls) ? ad.images.urls : []), ad.images?.thumb_url, ad.images?.small_url].filter(
        (u) => typeof u === 'string' && /^https?:\/\//.test(u)
      )
    ),
  ].slice(0, 4);
  return {
    images,
    id,
    url: typeof ad.url === 'string' ? ad.url : `https://www.leboncoin.fr/ad/${ad.category_name || 'annonce'}/${id}`,
    title: ad.subject,
    price: typeof prix === 'number' && Number.isFinite(prix) ? prix : null,
    description: String(ad.body || ''),
    image: images[0] || null,
  };
}

export async function recupererRecherche(url, { timeoutMs = 8000 } = {}) {
  const res = await fetch(url, {
    headers: {
      'user-agent': UA,
      accept: 'text/html,application/xhtml+xml',
      'accept-language': 'fr-FR,fr;q=0.9',
    },
    redirect: 'follow',
    signal: AbortSignal.timeout(timeoutMs),
  });
  const html = await res.text();

  if (res.status === 403 || res.status === 429) {
    throw new BlocageError(`Leboncoin a refusé la requête (HTTP ${res.status})`);
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  const annonces = extraireAnnonces(html);
  if (annonces === null) {
    throw new BlocageError('Page reçue sans données d’annonces (protection anti-robot, ou format de page modifié)');
  }
  return annonces.map(versItem);
}
