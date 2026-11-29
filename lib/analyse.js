import prices from '../data/prices.js';
import { estimerPC, ressemblePC } from './pc.js';
import { reglage } from './reglages.js';

const MODELES = prices.modeles;

// ---------------------------------------------------------------------
// Réglages (modifiables via les variables d'environnement Vercel)
// ---------------------------------------------------------------------
const num = (v, defaut) => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : defaut;
};
export const ratioCible = () => num(reglage('RATIO_CIBLE'), 2);
export const ratioAlerte = () => num(reglage('RATIO_ALERTE'), 1.8);
export const fraisDivers = () => num(process.env.FRAIS_DIVERS, 0);

export const fmt = (n) => `${Math.round(n)} €`;

// ---------------------------------------------------------------------
// Normalisation du texte des annonces
// ---------------------------------------------------------------------
export const normalise = (s = '') =>
  String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/(iphone|ipad)(\d)/g, '$1 $2')
    .replace(/macbook\s?(air|pro)/g, 'macbook $1')
    .replace(/(\d)(pro|plus|mini|max)\b/g, '$1 $2')
    .replace(/promax/g, 'pro max')
    .replace(/\bseries?\s*(\d+)/g, 'series $1')
    .replace(/\bwatch\s+s(\d+)\b/g, 'watch series $1')
    .replace(/\bwatch\s+(\d{1,2})\b/g, 'watch series $1')
    .replace(/(\d+)\s?(?:eme|e|th|nd|rd|st)\b/g, '$1')
    .replace(/\b(generation|gen)\b/g, ' ')
    .replace(/[^a-z0-9.%]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export function titleCase(cle) {
  return cle
    .split(' ')
    .map((w) => {
      if (w === 'iphone') return 'iPhone';
      if (w === 'ipad') return 'iPad';
      if (w === 'macbook') return 'MacBook';
      if (w === 'se') return 'SE';
      if (/^m\d$/.test(w)) return w.toUpperCase();
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(' ');
}

// ---------------------------------------------------------------------
// Reconnaissance du modèle (le nom le plus long l'emporte)
// ---------------------------------------------------------------------
const ENTREES = Object.entries(MODELES)
  .flatMap(([cle, m]) => [cle, ...(m.alias || [])].map((nom) => ({ nom: normalise(nom), cle })))
  .sort((a, b) => b.nom.length - a.nom.length);

const parNom = (nom) => ENTREES.find((e) => e.nom === normalise(nom))?.cle ?? null;

export function trouverModele(texte) {
  const t = ` ${normalise(texte)} `;

  // MacBook : "MacBook Air 13" 2020 M1" → la puce prime, sinon l'année (les titres intercalent souvent la taille)
  const air = /\bmacbook air\b/.test(t);
  const pro = /\bmacbook pro\b/.test(t);
  if (air || pro) {
    const gamme = air ? 'air' : 'pro';
    const puce = t.match(/\bm([1-4])\b/);
    if (puce) {
      const cle = parNom(`macbook ${gamme} m${puce[1]}`);
      if (cle) return cle;
    }
    const an = t.match(/\b(20(?:1[5-9]|2[0-4]))\b/);
    if (an) {
      const cle = parNom(`macbook ${gamme} ${an[1]}`);
      if (cle) return cle;
    }
  }

  const hit = ENTREES.find((e) => t.includes(` ${e.nom} `));
  return hit ? hit.cle : null;
}

export const listeModeles = () => Object.keys(MODELES);
export const infosModele = (cle) => MODELES[cle] || null;
export const reparationsPC = () => prices.pc.reparations;

// ---------------------------------------------------------------------
// Stockage (on garde la plus grande valeur plausible : "16 Go RAM + 512 Go SSD" → 512)
// ---------------------------------------------------------------------
export function detecterStockage(texte, table = prices.stockage) {
  const t = normalise(texte);
  let meilleur = null;
  for (const m of t.matchAll(/(?:^|\s)(\d{1,4})\s?(go|gb|to|tb)\b/g)) {
    let n = Number(m[1]);
    if (m[2] === 'to' || m[2] === 'tb') n *= 1024;
    if (table[n] && (meilleur === null || n > meilleur)) meilleur = n;
  }
  return meilleur;
}

// ---------------------------------------------------------------------
// Pannes
// ---------------------------------------------------------------------
const CASSE = '(?:cass|fissur|fel|bris|eclat|craquel|abim)\\w*';
const DOS = '(?:arriere|dos|derriere)';
const OK = '(?:ok|nickel|parfait\\w*|bon|bonne|intact\\w*|propre|neuf|neuve|impeccable)';

const MOTIFS_PANNE = {
  ecran: new RegExp(
    `ecran\\W+(?:(?!dos|arriere|clavier|batterie|${OK}\\b)\\w+\\W+){0,2}?(?:${CASSE}|hs\\b|noir|raye|lignes?|vert|defaill\\w*|ne marche|tache\\w*)` +
      `|(?:vitre|face|facade|dalle|tactile)\\W+(?:avant\\W+)?(?:${CASSE}|hs\\b)` +
      `|${CASSE}\\W+(?:(?!dos|arriere)\\w+\\W+){0,2}?(?:ecran|vitre avant|face avant)(?!\\W+${OK}\\b)`
  ),
  vitre_arriere: new RegExp(
    `${DOS}\\W+(?:(?!ecran|avant|ok|nickel|parfait|intact|bon|propre|mais)\\w+\\W+){0,2}?${CASSE}` +
      `|${CASSE}\\W+(?:(?!ecran|avant)\\w+\\W+){0,2}?${DOS}\\b|back glass`
  ),
  batterie: new RegExp(
    `batterie\\W+(?:(?!ecran|dos|arriere|clavier|remplacee|changee|${OK}\\b)\\w+\\W+){0,2}?` +
      `(?:hs\\b|usee|morte|faible|gonfl\\w+|a changer|a remplacer|degradee|fatiguee|dechargee|defectueu\\w+|ne tient|tient plus|service)` +
      `|autonomie\\W+(?:\\w+\\W+){0,2}?(?:faible|reduite|limitee|mediocre|courte|nulle|hs\\b)`
  ),
  clavier: new RegExp(
    `clavier\\W+(?:(?!ecran|batterie|dos|${OK}\\b)\\w+\\W+){0,2}?(?:hs\\b|cass\\w*|defaill\\w*|ne marche|ne fonctionne|capricieu\\w*|deregle\\w*)` +
      `|touches?\\W+(?:(?!ecran|batterie|${OK}\\b)\\w+\\W+){0,2}?(?:hs\\b|cass\\w*|manquant\\w*|ne marche|ne fonctionne)` +
      `|manque\\w*\\W+(?:\\w+\\W+){0,2}?touches?`
  ),
  chargeur: new RegExp(
    `(?:sans|pas de|pas d|aucun|manque|manquant)\\W+(?:(?:le|son|de|d|du|un|mon)\\W+)?(?:chargeur|alimentation|bloc secteur|magsafe)` +
      `|(?:chargeur|alimentation)\\W+(?:\\w+\\W+){0,2}?(?:non fourni|manquant|absent|perdu|pas fourni)`
  ),
  disque: new RegExp(
    `(?:sans|pas de|pas d|aucun|manque)\\W+(?:(?:le|son|de|d|du|un|mon)\\W+)?(?:disque|ssd|hdd|stockage)` +
      `|(?:disque|ssd|hdd)\\W+(?:(?!ecran|clavier|batterie|${OK}\\b)\\w+\\W+){0,2}?(?:hs\\b|mort|defaill\\w*|absent|manquant|retire|enleve)`
  ),
  charniere: /charnieres?\W+(?:\w+\W+){0,2}?(?:cass\w*|hs\b|defaill\w*|abim\w*|lache\w*)/,
};

// Pannes cherchées selon la famille d'appareil
const PANNES_TELEPHONE = ['ecran', 'vitre_arriere', 'batterie'];
const PANNES_ORDI = ['ecran', 'batterie', 'clavier', 'chargeur', 'disque', 'charniere'];
const PANNES_PAR_FAMILLE = { macbook: PANNES_ORDI, pc: PANNES_ORDI };

export function detecterPannes(texte, famille = 'iphone') {
  const t = normalise(texte);
  const autorisees = PANNES_PAR_FAMILLE[famille] || PANNES_TELEPHONE;
  const pannes = Object.entries(MOTIFS_PANNE)
    .filter(([nom, re]) => autorisees.includes(nom) && re.test(t))
    .map(([nom]) => nom);

  // Santé batterie chiffrée (ex : "santé batterie 72%")
  const sante = t.match(/(?:sante|capacite|etat)[^0-9]{0,25}(\d{2,3})\s?%/);
  if (sante && Number(sante[1]) < 80 && !pannes.includes('batterie') && autorisees.includes('batterie')) {
    pannes.push('batterie');
  }
  return pannes;
}

export const LIBELLE_PANNE = {
  ecran: 'Écran',
  vitre_arriere: 'Vitre arrière',
  batterie: 'Batterie',
  clavier: 'Clavier',
  chargeur: 'Chargeur manquant',
  disque: 'Stockage absent / HS',
  charniere: 'Charnière',
};

// ---------------------------------------------------------------------
// Signaux d'alerte
// ---------------------------------------------------------------------
const NEGATIONS = [
  /sans (?:\w+ ){0,1}(?:icloud|verrouillage|blocage|mdm|compte|bios|firmware|mot de passe)/g,
  /pas (?:de |d )?(?:\w+ ){0,1}(?:icloud|verrouillage|blocage|mdm|compte|bios|firmware|mot de passe)/g,
  /aucun (?:\w+ ){0,1}(?:icloud|verrouillage|blocage|mot de passe)/g,
  /icloud (?:libre|ok|retire|supprime|desactive|deconnecte)/g,
  /compte (?:icloud )?(?:supprime|retire|deconnecte)/g,
  /deverrouill\w*/g,
  /debloqu\w*/g,
  /libere\w*/g,
];

const LOCK_FORT = new RegExp(
  '(?:icloud|activation lock|apple id|id apple)\\W+(?:\\w+\\W+){0,2}?(?:verrouill|bloque|actif|lock)' +
    '|(?:verrouill|bloque)\\w*\\W+(?:\\w+\\W+){0,2}?(?:icloud|apple id|id apple)' +
    '|blacklist\\w*|\\bmdm\\b'
);
const LOCK_CODE = /(?:code|mot de passe)\W+(?:\w+\W+){0,1}?(?:oublie|inconnu|perdu)/;
const LOCK_BIOS = new RegExp(
  '(?:bios|uefi|firmware|efi)\\W+(?:\\w+\\W+){0,2}?(?:verrouill\\w*|bloque\\w*|mot de passe|password|lock\\w*|protege\\w*)' +
    '|(?:mot de passe|password)\\W+(?:\\w+\\W+){0,2}?(?:bios|uefi|firmware|efi)'
);
const LOCK_FAIBLE = /icloud|verrouill\w*|bloque\w*/;

const SIGNAUX = [
  [/whatsapp|western union|mandat cash|paiement (?:a distance|avant)|virement (?:avant|d abord)/,
    '🚩 Signaux d’arnaque (paiement ou échange hors Leboncoin)'],
  [/face id\W+(?:\w+\W+){0,1}?(?:hs\b|ne marche|ne fonctionne|defaillant|cass\w*)/,
    '⚠️ Face ID HS : non réparable simplement, la revente chute'],
  [/carte mere|ne s allume (?:plus|pas)|ne demarre (?:plus|pas)|ne charge (?:plus|pas)|bootloop|boucle (?:sur|de)/,
    '⚠️ Allumage / charge / carte mère : risque de panne non réparable'],
  [/liquide|oxyd\w*|\beau\b|humid\w*/, '💧 Contact avec un liquide : risque de pannes en cascade'],
  [/pour pieces|piece\w* detachee|hs pour piece/, '🧩 Vendu pour pièces'],
];

export function detecterAlertes(texte, famille = null) {
  let t = normalise(texte);
  for (const re of NEGATIONS) t = t.replace(re, ' ');
  const ordi = famille === 'pc' || famille === 'macbook';

  const alertes = [];
  let bloquant = false;
  let raisonBloquant = null;

  if (LOCK_FORT.test(t)) {
    bloquant = true;
    raisonBloquant = 'Appareil verrouillé (iCloud / MDM / blacklist) : réparer ne le débloquera pas';
  } else if (ordi && LOCK_BIOS.test(t)) {
    bloquant = true;
    raisonBloquant = 'Mot de passe BIOS / firmware : l’ordinateur est verrouillé, réparer ne le débloquera pas';
  } else if (!ordi && LOCK_CODE.test(t)) {
    bloquant = true;
    raisonBloquant = 'Code ou mot de passe inconnu : appareil probablement verrouillé';
  } else if (LOCK_FAIBLE.test(t)) {
    alertes.push('🔒 L’annonce parle de verrouillage / iCloud : demande l’IMEI ou le numéro de série et une capture de l’écran d’accueil');
  }
  if (ordi && !bloquant && LOCK_CODE.test(t)) {
    alertes.push('🔑 Mot de passe de session oublié : prévoir une réinstallation (Mac : vérifier qu’il n’y a pas de verrouillage iCloud / firmware)');
  }
  let risque = false;
  for (const [re, message] of SIGNAUX) {
    if (re.test(t)) {
      alertes.push(message);
      risque = true; // état incertain : l'annonce reste affichée mais n'est jamais présentée comme un bon plan sûr
    }
  }

  return { alertes, bloquant, raisonBloquant, risque };
}

// ---------------------------------------------------------------------
// Calcul de rentabilité
// ---------------------------------------------------------------------
/**
 * Soit `cle` (modèle connu), soit `reventeBase` + `reparations` (PC portable estimé).
 * reventeBase = revente de référence (marché ou estimation) ; sinon celle du tableau data/prices.js.
 */
export function calculer({ cle = null, prix, pannes = [], coefStockage = 1, reventeBase = null, reparations = null }) {
  const m = cle ? MODELES[cle] : null;
  const table = reparations || m.reparations;
  const revente = Math.round((reventeBase ?? m.revente) * coefStockage);
  const connues = pannes.filter((p) => table[p] !== undefined);
  const pannesIgnorees = pannes.filter((p) => table[p] === undefined);
  const reparation = connues.reduce((s, p) => s + table[p], 0);
  const frais = fraisDivers();
  const cout = prix + reparation + frais;
  const ratio = cout > 0 ? revente / cout : null;
  return {
    revente,
    reparation,
    frais,
    cout,
    ratio,
    benefice: revente - cout,
    prixMax: Math.max(0, Math.floor(revente / ratioCible() - reparation - frais)),
    pannesRetenues: connues,
    pannesIgnorees,
  };
}

export function verdictPour(ratio, bloquant, risque = false) {
  if (bloquant) return { niveau: 'bloquant', emoji: '⛔', label: 'À éviter', couleur: 0xe74c3c };
  if (ratio === null || ratio === undefined)
    return { niveau: 'inconnu', emoji: '❓', label: 'Non évalué', couleur: 0x95a5a6 };
  const x = `×${ratio.toFixed(2)}`;
  if (risque && ratio >= ratioAlerte()) {
    return { niveau: 'risque', emoji: '⚠️', label: `Risqué (${x}) : état incertain, vérifie bien`, couleur: 0xe67e22 };
  }
  if (ratio >= ratioCible()) return { niveau: 'top', emoji: '🔥', label: `Excellent (${x})`, couleur: 0x2ecc71 };
  if (ratio >= ratioAlerte()) return { niveau: 'bon', emoji: '👍', label: `Intéressant (${x})`, couleur: 0x3498db };
  return { niveau: 'faible', emoji: '😐', label: `Pas assez rentable (${x})`, couleur: 0x95a5a6 };
}

// ---------------------------------------------------------------------
// Analyse complète d'une annonce
// ---------------------------------------------------------------------
export function analyser({ titre = '', description = '', prix = null, revente = null, echantillon = null }) {
  const texte = `${titre} ${description}`;
  const cle = trouverModele(titre) || trouverModele(texte);
  const infos = cle ? MODELES[cle] : null;
  // Pas de modèle connu : on tente l'estimation « PC portable » d'après la config lue
  const pc = infos ? null : estimerPC(normalise(texte));
  const famille = infos ? infos.famille : pc ? 'pc' : null;

  const { alertes, bloquant, raisonBloquant, risque: risqueSignaux } = detecterAlertes(texte, famille);
  const base = { prix, famille, alertes: [...alertes], bloquant, raisonBloquant };
  let risque = risqueSignaux;

  if (prix !== null && prix > 0 && prix < 15) {
    base.alertes.push('💶 Prix d’appel ou suspect (moins de 15 €)');
    risque = true;
  }

  if (!infos && !pc) {
    // PC portable repéré mais sans processeur lisible : on le dit, pour que tu puisses demander la config
    const indice = ressemblePC(normalise(texte)) ? 'pc-sans-cpu' : null;
    return { ...base, reconnu: false, indice, verdict: verdictPour(null, bloquant) };
  }

  const pannes = detecterPannes(texte, famille);
  const tableStockage = famille === 'macbook' ? prices.stockageMac : prices.stockage;
  const stockage = famille === 'watch' || famille === 'pc' ? null : detecterStockage(texte, tableStockage);
  const coefStockage = stockage ? tableStockage[stockage] : 1;
  const reparations = infos ? infos.reparations : prices.pc.reparations;
  const reventeBase = infos ? revente : pc.revente;

  const sortie = {
    ...base,
    reconnu: true,
    cle,
    nom: infos ? titleCase(cle) : pc.nom,
    config: pc ? pc.config : null,
    pannes,
    stockage,
    sourceRevente: pc ? 'estimation' : revente ? 'marché' : 'tableau',
    echantillon: !pc && revente ? echantillon : null,
  };

  if (pc) {
    sortie.alertes.push('🧮 Valeur estimée d’après le processeur / la RAM / le SSD lus dans l’annonce : approximatif, compare avec des annonces vendues');
    if (!pc.complet) sortie.alertes.push('ℹ️ Config incomplète dans l’annonce (processeur précis, RAM ou stockage manquants) : demande-les au vendeur');
  }

  if (prix === null || prix <= 0) {
    return {
      ...sortie,
      ...calculer({ cle, prix: 0, pannes, coefStockage, reventeBase, reparations }),
      ratio: null,
      benefice: null,
      verdict: verdictPour(null, bloquant),
    };
  }

  const calc = calculer({ cle, prix, pannes, coefStockage, reventeBase, reparations });
  if (calc.pannesIgnorees.length) {
    sortie.alertes.push(
      `ℹ️ Panne non chiffrée pour ce modèle (${calc.pannesIgnorees.map((p) => LIBELLE_PANNE[p]).join(', ')}) : réparation sous-estimée`
    );
  }
  if (calc.revente > 0 && prix < calc.revente * 0.15) {
    sortie.alertes.push('🚩 Prix très bas par rapport à la valeur : arnaque ou appareil pour pièces ?');
    risque = true;
  }
  return { ...sortie, ...calc, risque, verdict: verdictPour(calc.ratio, bloquant, risque) };
}

// ---------------------------------------------------------------------
// Annonces écartées d'office : accessoires (coques, chargeurs…) et vieux iPhone (avant le X)
// ---------------------------------------------------------------------
const ACCESSOIRE =
  /\b(coques?|etuis?|housses?|pochettes?|chargeurs?|cables?|adaptateurs?|prises?|verres? trempes?|films? de protection|protege[- ]ecrans?|protections?|protectora|protector|supports?|supporto|stands?|standers?|bracelets?|correas?|cinturinos?|airpods?|ecouteurs?|casques?|batteries? externes?|powerbanks?|pencil|crayons?|stylets?|souris|mouse|dock|stations?|boites? vides?|boitiers?|pieces? detachees|cases?|covers?|hulles?|hullen|funda|fundas|hoesjes?|hoesje|custodia|custodie|tasche|ledertasche|sleeve|folio|combo touch|autocollants?|stickers?|lots? de|pack \d)\b/;
const PIECE_EN_TETE = /^\s*(vitre|ecran|batterie|lcd|nappe|piece|pieces|kit|dos|facade)\b/;
const AVEC = /(\bavec\b|\bsans\b|\+|\bmit\b|\bcon\b|\bwith\b|\bmet\b|\binclus|\boffert|\bfourni)/;
const DEBUT_APPAREIL = /^\s*(apple\s+)?(iphone|ipad|macbook|apple watch|watch|ordinateur|pc|portable)\b/;
const VIEIL_IPHONE = /\biphone\s*(?:[4-8]|[4-8]s|[4-8]\s*plus|se)\b(?!\s*(?:\(?2022|3))/;

export function ecarter(titre = '') {
  const t = normalise(titre);
  if (VIEIL_IPHONE.test(t)) return true;
  if (PIECE_EN_TETE.test(t)) return true;
  // « iPhone 12 avec coque » reste un téléphone ; « iPhone 12 coque transparente » ou « Case iPhone 12 » non.
  return ACCESSOIRE.test(t) && !(DEBUT_APPAREIL.test(t) && AVEC.test(t));
}
