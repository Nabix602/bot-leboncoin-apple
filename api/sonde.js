// Teste quels sites répondent depuis Vercel (statut HTTP uniquement). Protégé par le secret.
import { json } from '../lib/http.js';
import { safeEqual } from '../lib/verify.js';

const SITES = {
  paruvendu: 'https://www.paruvendu.fr/communautaire/annonces/?q=iphone',
  vivastreet: 'https://www.vivastreet.com/annonces/fr/?q=iphone',
  troc: 'https://www.troc.com/fr/search?q=iphone',
  cashconverters: 'https://www.cashconverters.fr/recherche?q=iphone',
  rakuten: 'https://fr.shopping.rakuten.com/search/iphone+12',
  facebook: 'https://www.facebook.com/marketplace/paris/search?query=iphone',
  wallapop: 'https://fr.wallapop.com/app/search?keywords=iphone',
  leboncoin: 'https://www.leboncoin.fr/recherche?text=iphone',
};

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const secret = request.headers.get('x-ingest-secret') || url.searchParams.get('secret') || '';
    if (!process.env.INGEST_SECRET || !safeEqual(secret, process.env.INGEST_SECRET)) return json({ erreur: 'Non autorisé' }, 401);
    const voir = url.searchParams.get('voir');
    if (voir === 'item') {
      const r = await fetch(url.searchParams.get('u'), { headers: { 'user-agent': 'Mozilla/5.0', 'accept-language': 'fr-FR,fr;q=0.9' } });
      const t = await r.text();
      const ex = [...t.matchAll(/city|country_code|"country"|location|Localisation|postal|latitude/gi)].slice(0, 12).map((m) => t.slice(Math.max(0, m.index - 80), m.index + 160).replace(/\s+/g, ' '));
      return json({ statut: r.status, taille: t.length, ex });
    }
    if (voir === 'vinted') {
      const r = await fetch(SITES.vinted, { headers: { 'user-agent': 'Mozilla/5.0', 'accept-language': 'fr-FR,fr;q=0.9' } });
      const t = await r.text();
      const idx = [...t.matchAll(/"price"|"total_item_price"|item-box|\/items\/\d+/g)].slice(0, 3).map((m) => m.index);
      const ex = idx.map((i) => t.slice(Math.max(0, i - 300), i + 900));
      const scripts = [...t.matchAll(/<script[^>]*>/g)].slice(0, 15).map((m) => m[0]);
      return json({ taille: t.length, idx, scripts, ex });
    }
    const out = {};
    for (const [nom, u] of Object.entries(SITES)) {
      try {
        const r = await fetch(u, { headers: { 'user-agent': 'Mozilla/5.0', 'accept-language': 'fr-FR,fr;q=0.9' }, signal: AbortSignal.timeout(8000) });
        const t = await r.text();
        out[nom] = { statut: r.status, taille: t.length, annonces: /€|eur/i.test(t) && /iphone/i.test(t), prix: (t.match(/\d+\s?€/g) || []).length };
      } catch (e) {
        out[nom] = { erreur: e.message };
      }
    }
    return json(out);
  },
};
