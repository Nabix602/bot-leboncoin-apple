// Endpoint de test : évalue des annonces que tu lui donnes (sans lire Leboncoin), pour vérifier tes réglages.
//   POST {"dryRun":true,"items":[{"title","price","url","description"}]}
import { json } from '../lib/http.js';
import { safeEqual } from '../lib/verify.js';
import { traiterItems } from '../lib/pipeline.js';
import { appliquerConfig } from '../lib/config.js';
import { isNew, redisConfigure } from '../lib/dedupe.js';

const idDepuisUrl = (url = '') => (url.match(/(\d{7,})(?:\.htm)?(?:[/?#]|$)/) || [])[1] || null;

// "1 299 €" ou 450 → nombre
const lirePrix = (valeur) => {
  if (typeof valeur === 'number') return valeur;
  const m = String(valeur ?? '').match(/(\d{1,3}(?:[\s .]\d{3})+|\d+)/);
  return m ? Number(m[1].replace(/[\s .]/g, '')) : null;
};

function normaliserItem(i = {}) {
  return {
    id: i.id || idDepuisUrl(i.url),
    url: i.url || null,
    title: String(i.title || ''),
    price: lirePrix(i.price),
    description: String(i.description || ''),
    image: i.image || null,
    images: Array.isArray(i.images) ? i.images : [],
    lieu: String(i.lieu || '').slice(0, 80),
  };
}

export default {
  async fetch(request) {
    if (request.method !== 'POST') return json({ erreur: 'POST uniquement' }, 405);

    const secret = process.env.INGEST_SECRET || '';
    if (!secret || !safeEqual(request.headers.get('x-ingest-secret') || '', secret)) {
      return json({ erreur: 'Non autorisé' }, 401);
    }

    let corps;
    try {
      corps = await request.json();
    } catch {
      return json({ erreur: 'JSON invalide' }, 400);
    }
    if (!Array.isArray(corps.items) || !corps.items.length) {
      return json({ erreur: 'Envoie {"items":[{"title","price","url","description"}]}' }, 400);
    }

    await appliquerConfig();

    // Premier passage d'une recherche : on mémorise les annonces déjà en ligne sans rien envoyer.
    if (corps.baseline === true) {
      if (!redisConfigure()) return json({ erreur: 'Redis requis' }, 400);
      let marquees = 0;
      for (const it of corps.items.slice(0, 50).map(normaliserItem)) if (it.id && (await isNew(it.id))) marquees++;
      return json({ baseline: true, recus: corps.items.length, marquees });
    }

    const simulation = corps.dryRun === true || new URL(request.url).searchParams.get('dry') === '1';
    if (!simulation && !redisConfigure()) return json({ erreur: 'Redis requis' }, 400);
    const items = corps.items.slice(0, 50).map(normaliserItem);
    const resultats = await traiterItems(items, { simulation });
    return json({ recus: items.length, simulation, resultats });
  },
};
