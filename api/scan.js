// Surveille tes recherches Leboncoin. À appeler toutes les 5 minutes par un déclencheur externe :
//   https://TON-PROJET.vercel.app/api/scan?secret=TON_INGEST_SECRET
//   &dry=1       → simulation : montre ce qui est lu et décidé, n'envoie rien
//   &baseline=1  → à faire UNE fois : marque les annonces actuelles comme déjà vues (évite l'avalanche au départ)
import { json } from '../lib/http.js';
import { safeEqual } from '../lib/verify.js';
import { BlocageError, recupererRecherche, urlsConfigurees } from '../lib/leboncoin.js';
import { traiterItems } from '../lib/pipeline.js';
import { budgetMax, budgetOrdi } from '../lib/pipeline.js';
import { isNew, marquerUneFois, redisConfigure, redisGet } from '../lib/dedupe.js';
import { enrichirVinted, estVinted, recupererVinted } from '../lib/vinted.js';
import { reglage } from '../lib/reglages.js';
import { envoyerTelegram, trouverChatId } from '../lib/telegram.js';
import { appliquerConfig } from '../lib/config.js';
import { postToDiscord } from '../lib/discord.js';

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const secret = request.headers.get('x-ingest-secret') || url.searchParams.get('secret') || '';
    const attendu = process.env.INGEST_SECRET || '';
    if (!attendu || !safeEqual(secret, attendu)) return json({ erreur: 'Non autorisé' }, 401);

    await appliquerConfig(); // salon, budget, objectif et recherches réglés avec /config

    // &telegram=id : trouve ton identifiant de chat Telegram (écris d'abord /start à ton bot) ; &telegram=test : message de test
    const tg = url.searchParams.get('telegram');
    if (tg) {
      try {
        if (tg === 'id') return json({ chat: await trouverChatId() || 'aucun message reçu : écris /start à ton bot Telegram puis recharge' });
        return json({ envoye: await envoyerTelegram({ texte: '✅ <b>Test Telegram</b> : le bot t’enverra ici les meilleures affaires.' }) });
      } catch (e) {
        return json({ erreur: String(e.message || e) }, 500);
      }
    }

    // &test=salons : un message de test dans chaque salon (iPhone, iPad, Watch, Ordi, meilleures affaires)
    if (url.searchParams.get('test') === 'salons') {
      const noms = { IPHONE: 'iPhone', IPAD: 'iPad', WATCH: 'Apple Watch', ORDI: 'Ordi' };
      const res = {};
      for (const [k, nom] of Object.entries(noms)) {
        const hook = reglage(`DISCORD_WEBHOOK_VINTED_${k}`);
        if (!hook) { res[nom] = 'webhook manquant'; continue; }
        try { await postToDiscord({ content: `✅ Test : salon **${nom}** bien relié.` }, { webhook: hook }); res[nom] = 'ok'; }
        catch (e) { res[nom] = 'échec : ' + String(e.message || e).slice(0, 80); }
      }
      const top = reglage('DISCORD_WEBHOOK_TOP');
      if (!top) res['Meilleures affaires'] = 'webhook manquant';
      else { try { await postToDiscord({ content: '✅ Test : salon **Meilleures affaires** bien relié.' }, { webhook: top }); res['Meilleures affaires'] = 'ok'; } catch (e) { res['Meilleures affaires'] = 'échec : ' + String(e.message || e).slice(0, 80); } }
      return json(res);
    }

    // &test=1 : envoie un message de test (avec notification) dans le salon d'alertes
    if (url.searchParams.get('test') === '1') {
      try {
        await postToDiscord({ content: '🔔 **Test de notification** : si tu vois ce message avec une alerte, le bot te prévient bien.', ping: true });
        return json({ test: 'envoyé', ping: process.env.DISCORD_PING || reglage('DISCORD_PING') || 'non réglé' });
      } catch (e) {
        return json({ test: 'échec', erreur: String(e.message || e) }, 500);
      }
    }

    const simulation = url.searchParams.get('dry') === '1';
    const baseline = url.searchParams.get('baseline') === '1';

    const recherches = urlsConfigurees();
    if (!recherches.length) {
      return json({ erreur: 'Aucune recherche valide : renseigne LBC_SEARCH_URLS (une URL leboncoin.fr par ligne)' }, 400);
    }
    if (!simulation && !redisConfigure()) {
      return json({ erreur: 'Redis requis (UPSTASH_REDIS_REST_URL / _TOKEN) pour ne pas renvoyer les mêmes annonces à chaque passage' }, 400);
    }

    const rapport = [];
    const parId = new Map();
    for (const [i, u] of recherches.entries()) {
      if (i > 0) await pause(800); // on reste discret
      try {
        const items = await (estVinted(u) ? recupererVinted(u) : recupererRecherche(u));
        items.forEach((it) => parId.set(it.id, it));
        rapport.push({ recherche: i + 1, annonces: items.length });
      } catch (e) {
        rapport.push({ recherche: i + 1, erreur: e.message, bloque: e instanceof BlocageError });
      }
    }
    let items = [...parId.values()];

    // Vinted : la page de recherche ne donne que le titre ; on lit la description des annonces nouvelles et dans le budget.
    const plafond = Math.max(budgetMax(), budgetOrdi());
    const aLire = [];
    for (const it of items) {
      if (!it.vinted || (it.price != null && it.price > plafond) || aLire.length >= 12) continue;
      if (!simulation && !baseline && (await redisGet(`lbc:${it.id}`))) continue; // déjà vue
      aLire.push(it.id);
    }
    const lues = new Map((await Promise.all(items.filter((i) => aLire.includes(i.id)).map(enrichirVinted))).map((i) => [i.id, i]));
    items = items.map((i) => lues.get(i.id) || i);

    // Tout est bloqué : on prévient dans Discord (une fois par heure) et on s'arrête là.
    if (!simulation && rapport.every((r) => r.bloque)) {
      if (await marquerUneFois('lbc:alerte-blocage', 3600)) {
        await postToDiscord({
          content:
            '⚠️ **Leboncoin bloque les requêtes du bot** : aucune recherche n’a pu être lue. ' +
            'Le bot ne contourne pas la protection ; il réessaiera au prochain passage.',
        }).catch(() => {});
      }
    }

    if (baseline) {
      let marquees = 0;
      for (const it of items) if (await isNew(it.id)) marquees++;
      return json({ baseline: true, recherches: rapport, vues: items.length, marquees });
    }

    const resultats = await traiterItems(items, { simulation, marche: true });
    return json({
      simulation,
      recherches: rapport,
      vues: items.length,
      envoyees: resultats.filter((r) => r.envoye).length,
      resultats: simulation ? resultats : resultats.filter((r) => r.decision !== 'ignore'),
    });
  },
};
