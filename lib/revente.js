// Prix de revente d'après le marché : médiane des annonces en bon état du même modèle sur Leboncoin.
// Le résultat est gardé 24 h dans Redis. Si le marché ne peut pas être lu, on retombe sur data/prices.js.
import prices from '../data/prices.js';
import {
  detecterAlertes,
  detecterPannes,
  detecterStockage,
  infosModele,
  trouverModele,
} from './analyse.js';
import { redisGet, redisSet } from './dedupe.js';
import { recupererRecherche } from './leboncoin.js';

export const MIN_ECHANTILLON = 6;
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const coefVente = () => {
  const n = Number(process.env.COEF_PRIX_VENTE);
  return process.env.COEF_PRIX_VENTE && Number.isFinite(n) && n > 0 ? n : 0.9;
};

/** Recherche « référence » : le modèle, vendu par des particuliers, dans une fourchette de prix réaliste. */
export function urlReference(cle) {
  const table = infosModele(cle).revente;
  return (
    'https://www.leboncoin.fr/recherche?text=' +
    encodeURIComponent(cle) +
    `&price=${Math.round(table * 0.5)}-${Math.round(table * 2)}&owner_type=private`
  );
}

/**
 * Médiane des prix (ramenés à 128 Go) des annonces du même modèle sans panne ni signal suspect.
 * Les prix affichés sont des prix demandés : on applique COEF_PRIX_VENTE (0,9 par défaut) pour tenir
 * compte de la négociation.
 */
export function medianeMarche(items, cle) {
  const { revente: table, famille } = infosModele(cle);
  const tableStockage = famille === 'macbook' ? prices.stockageMac : prices.stockage;
  const valeurs = [];
  for (const it of items) {
    if (!it.price || it.price <= 0) continue;
    if (trouverModele(it.title) !== cle) continue;
    const texte = `${it.title} ${it.description || ''}`;
    if (detecterPannes(texte, famille).length) continue;
    const { alertes, bloquant } = detecterAlertes(texte, famille);
    if (bloquant || alertes.length) continue;
    const stockage = detecterStockage(texte, tableStockage);
    const normalise = it.price / (stockage ? tableStockage[stockage] : 1);
    if (normalise < table * 0.5 || normalise > table * 2) continue;
    valeurs.push(normalise);
  }
  if (valeurs.length < MIN_ECHANTILLON) return { n: valeurs.length, valeur: null };
  valeurs.sort((a, b) => a - b);
  const mid = Math.floor(valeurs.length / 2);
  const mediane = valeurs.length % 2 ? valeurs[mid] : (valeurs[mid - 1] + valeurs[mid]) / 2;
  return { n: valeurs.length, valeur: Math.round(mediane * coefVente()) };
}

const lireJson = (s) => {
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
};

/**
 * Prix de revente marché pour une liste de modèles → { cle: { valeur, n } } (seulement ceux qu'on a pu établir).
 * Au plus `max` nouvelles lectures de Leboncoin par passage, espacées, pour rester discret.
 */
export async function reventesMarche(modeles, { max = 3, pauseMs = 800 } = {}) {
  const sortie = {};
  let appels = 0;
  for (const cle of modeles) {
    const enCache = lireJson(await redisGet(`lbc:revente:${cle}`));
    if (enCache) {
      if (enCache.valeur) sortie[cle] = enCache;
      continue; // résultat (même négatif) déjà connu
    }
    if (appels >= max) continue;
    if (appels > 0) await pause(pauseMs);
    appels++;

    let res = { n: 0, valeur: null };
    try {
      res = medianeMarche(await recupererRecherche(urlReference(cle)), cle);
    } catch {
      // lecture impossible : on se rabat sur le tableau
    }
    await redisSet(`lbc:revente:${cle}`, JSON.stringify(res), res.valeur ? 86400 : 3600);
    if (res.valeur) sortie[cle] = res;
  }
  return sortie;
}
