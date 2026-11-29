// ==UserScript==
// @name         Leboncoin → Bot Discord
// @namespace    https://github.com/Nabix602/bot-leboncoin-apple
// @version      1.0
// @description  Lit les annonces de TA page de recherche Leboncoin (avec ta zone) et les envoie à ton bot, qui poste les bonnes affaires sur Discord.
// @match        https://www.leboncoin.fr/recherche*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      bot-leboncoin-apple.vercel.app
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';
  const INGEST_URL = 'https://bot-leboncoin-apple.vercel.app/api/ingest';
  const RAFRAICHIR_MIN = 5; // minutes entre deux lectures (la page se recharge toute seule)

  let secret = GM_getValue('secret', '');
  if (!secret) {
    secret = (prompt('Colle ton INGEST_SECRET (une seule fois) :') || '').trim();
    if (secret) GM_setValue('secret', secret);
  }

  const badge = document.createElement('div');
  badge.style.cssText =
    'position:fixed;bottom:12px;right:12px;z-index:99999;background:#111;color:#fff;font:12px sans-serif;padding:8px 10px;border-radius:8px;opacity:.9;max-width:260px';
  const dire = (t) => {
    badge.textContent = '🤖 ' + t;
    if (!badge.isConnected) document.body.appendChild(badge);
  };

  const estAnnonce = (o) => o && typeof o === 'object' && o.list_id !== undefined && typeof o.subject === 'string';
  function lireAnnonces() {
    const el = document.getElementById('__NEXT_DATA__');
    if (!el) return [];
    let data;
    try { data = JSON.parse(el.textContent); } catch { return []; }
    const trouvees = new Map();
    const visiter = (n, p = 0) => {
      if (!n || typeof n !== 'object' || p > 14) return;
      if (Array.isArray(n) && n.some(estAnnonce)) { n.filter(estAnnonce).forEach((a) => trouvees.set(String(a.list_id), a)); return; }
      Object.values(n).forEach((v) => visiter(v, p + 1));
    };
    visiter(data);
    return [...trouvees.values()].map((ad) => {
      const prix = Array.isArray(ad.price) ? ad.price[0] : typeof ad.price === 'number' ? ad.price : ad.price_cents ? ad.price_cents / 100 : null;
      const imgs = [...(Array.isArray(ad.images?.urls) ? ad.images.urls : []), ad.images?.thumb_url].filter((u) => typeof u === 'string');
      const lieu = ad.location ? `${ad.location.city || ''}${ad.location.zipcode ? ' (' + String(ad.location.zipcode).slice(0, 2) + ')' : ''}`.trim() : '';
      return {
        id: String(ad.list_id),
        url: ad.url || `https://www.leboncoin.fr/ad/${ad.category_name || 'annonce'}/${ad.list_id}`,
        title: ad.subject,
        price: prix,
        description: String(ad.body || ''),
        images: [...new Set(imgs)].slice(0, 4),
        lieu,
      };
    });
  }

  function envoyer() {
    const items = lireAnnonces().slice(0, 50);
    if (!items.length) return dire('Aucune annonce lue sur cette page');
    const cle = 'baseline:' + location.pathname + location.search;
    const premiere = !GM_getValue(cle, false);
    GM_xmlhttpRequest({
      method: 'POST',
      url: INGEST_URL,
      headers: { 'content-type': 'application/json', 'x-ingest-secret': secret },
      data: JSON.stringify({ items, baseline: premiere }),
      onload: (r) => {
        if (r.status === 200) {
          if (premiere) GM_setValue(cle, true);
          dire(premiere ? `${items.length} annonces mémorisées (point de départ)` : `${items.length} annonces lues, bot prévenu`);
        } else if (r.status === 401) {
          GM_setValue('secret', '');
          dire('Secret refusé : recharge la page et recolle-le');
        } else dire('Erreur du bot : ' + r.status);
      },
      onerror: () => dire('Bot injoignable'),
    });
  }

  if (!secret) return dire('Secret manquant : recharge la page');
  envoyer();
  setTimeout(() => location.reload(), RAFRAICHIR_MIN * 60000 + Math.random() * 60000);
})();
