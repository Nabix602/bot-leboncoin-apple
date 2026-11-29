// Évalue une liste d'annonces et envoie les bonnes dans Discord (commun à /api/scan et /api/ingest).
import { analyser, ecarter, ratioAlerte, trouverModele } from './analyse.js';
import { buildSellerMessage } from './message.js';
import { buildAlertEmbeds, buildUnknownEmbed, postToDiscord, webhookPour } from './discord.js';
import { isNew } from './dedupe.js';
import { reventesMarche } from './revente.js';
import { reglage } from './reglages.js';
import { alerteTelegram, envoyerTelegram } from './telegram.js';

const MAX_ENVOIS_PAR_PASSAGE = 10; // évite d'inonder le salon ; le reste partira au passage suivant

export const budgetMax = () => {
  const brut = reglage('BUDGET_MAX');
  const n = Number(brut);
  return brut && Number.isFinite(n) && n > 0 ? n : 100;
};

/** Budget des MacBook / PC portables : BUDGET_MAX_ORDI, sinon le même que le reste. */
export const budgetOrdi = () => {
  const brut = reglage('BUDGET_MAX_ORDI');
  const n = Number(brut);
  return brut && Number.isFinite(n) && n > 0 ? n : budgetMax();
};

export function decider(a) {
  if (a.bloquant) return 'ignore';
  if (!a.reconnu || a.ratio === null || a.ratio === undefined) {
    // Par défaut on ne signale que les cas utiles (modèle connu sans prix, PC sans processeur) ; NOTIFY_UNKNOWN=1 signale tout.
    const utile = a.reconnu || a.indice === 'pc-sans-cpu';
    return process.env.NOTIFY_UNKNOWN === '1' || (utile && process.env.NOTIFY_UNKNOWN !== '0') ? 'inconnu' : 'ignore';
  }
  // Marge absurde sans panne : presque toujours un accessoire ou une annonce piégée, pas une affaire.
  if (a.ratio > 6 && !(a.pannes || []).length) return 'ignore';
  // Seulement les vraies affaires : objectif de ratio atteint, marge minimale en euros, et pas un cas « risqué » (ne s'allume pas, liquide…).
  if (a.verdict?.niveau === 'risque') return 'ignore';
  const margeMin = Number(reglage('MARGE_MIN')) || 40;
  if (a.benefice < margeMin) return 'ignore';
  return a.ratio >= ratioAlerte() ? 'alerte' : 'ignore';
}

/**
 * @param {object[]} items annonces {id,url,title,price,description,image,images}
 * @param {{simulation?:boolean, marche?:boolean}} options
 *   marche : calcule la revente d'après les annonces du marché (sinon : tableau data/prices.js)
 */
export async function traiterItems(items, { simulation = false, marche = false } = {}) {
  // Premier tri large (le budget le plus haut) ; le tri exact par famille se fait après l'analyse.
  const plafond = Math.max(budgetMax(), budgetOrdi());
  const dansBudget = items.filter((i) => !ecarter(i.title)).filter((i) => i.price === null || i.price === undefined || i.price <= plafond);

  let reventes = {};
  if (marche) {
    const modeles = [
      ...new Set(dansBudget.map((i) => trouverModele(i.title) || trouverModele(`${i.title} ${i.description}`)).filter(Boolean)),
    ];
    reventes = await reventesMarche(modeles);
  }

  const resultats = [];
  let envois = 0;

  for (const item of dansBudget.slice(0, 250)) {
    const cle = trouverModele(item.title) || trouverModele(`${item.title} ${item.description}`);
    const ref = cle ? reventes[cle] : null;
    const a = analyser({
      titre: item.title,
      description: item.description,
      prix: item.price,
      revente: ref?.valeur ?? null,
      echantillon: ref?.n ?? null,
    });
    const limite = a.famille === 'macbook' || a.famille === 'pc' ? budgetOrdi() : budgetMax();
    if (item.price > limite) continue;
    const decision = decider(a);
    const ligne = {
      titre: item.title,
      prix: item.price,
      url: item.url,
      modele: a.nom || null,
      pannes: a.pannes || [],
      revente: a.revente ?? null,
      sourceRevente: a.sourceRevente || null,
      ratio: a.ratio ? Number(a.ratio.toFixed(2)) : null,
      verdict: a.verdict.label,
      decision,
      envoye: false,
    };

    if (!simulation && decision !== 'ignore') {
      if (envois >= MAX_ENVOIS_PAR_PASSAGE) {
        ligne.decision = 'reporte';
      } else {
        try {
          if (await isNew(item.id || item.url)) {
            const webhook = webhookPour(item, a.famille);
            if (decision === 'alerte') {
              await postToDiscord({
                content: a.verdict.niveau === 'top' ? '🔥 **Bon plan !**' : '🔔 Annonce intéressante',
                ping: a.verdict.niveau === 'top' || a.verdict.niveau === 'bon',
                embeds: buildAlertEmbeds(item, a, buildSellerMessage(a)),
              }, { webhook });
              // « Meilleures affaires » : objectif atteint ET grosse marge → salon dédié Discord + Telegram.
              const importante = a.verdict.niveau === 'top' && a.benefice >= (Number(reglage('MARGE_TOP')) || 80);
              if (importante) {
                const hookTop = reglage('DISCORD_WEBHOOK_TOP');
                if (hookTop) {
                  await postToDiscord(
                    { content: '🏆 **Meilleure affaire**', ping: true, embeds: buildAlertEmbeds(item, a, buildSellerMessage(a)) },
                    { webhook: hookTop }
                  ).catch(() => {});
                }
                await envoyerTelegram(alerteTelegram(item, a, buildSellerMessage(a))).catch(() => {});
              }
            } else {
              await postToDiscord({ embeds: [buildUnknownEmbed(item, a)] }, { webhook });
            }
            ligne.envoye = true;
            envois++;
          } else {
            ligne.decision = 'deja_vu';
          }
        } catch (e) {
          ligne.erreur = String(e.message || e);
        }
      }
    }
    resultats.push(ligne);
  }
  return resultats;
}
