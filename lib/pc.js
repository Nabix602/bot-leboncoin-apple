// Estimation de la valeur d'un PC portable d'après la config lue dans l'annonce.
// Reçoit du texte DÉJÀ normalisé (minuscules, sans accents, ponctuation → espaces).
// Le résultat est approximatif : les tarifs viennent de data/prices.js (section « pc »).
import prices from '../data/prices.js';

const CFG = prices.pc;

const MARQUES = [
  'asus', 'acer', 'hp', 'dell', 'lenovo', 'msi', 'huawei', 'microsoft', 'samsung', 'lg', 'razer',
  'toshiba', 'medion', 'packard bell', 'gigabyte', 'alienware', 'honor', 'xiaomi', 'chuwi', 'fujitsu', 'sony',
];

const MOTS_PORTABLE =
  /\b(?:pc portable|ordinateur portable|ordi portable|laptop|notebook|ultrabook|portable gamer|pc gamer portable|chromebook)\b/;
const MOT_PORTABLE_SEUL = /\bportable\b/; // seul, il est ambigu (téléphone portable) : accepté uniquement avec un processeur lisible
const SERIES =
  /\b(?:thinkpad|thinkbook|ideapad|yoga|legion|latitude|inspiron|xps|vostro|precision|elitebook|probook|zbook|pavilion|omen|envy|spectre|victus|vivobook|zenbook|expertbook|rog|tuf|strix|zephyrus|aspire|swift|nitro|predator|travelmate|katana|stealth|raider|titan|cyborg|modern|prestige|matebook|galaxy book|surface laptop|gram|blade)\b/;
const PAS_UN_PORTABLE = /\b(?:de bureau|fixe|tour|unite centrale|all in one|tout en un|imac|mac mini|mac studio|mini pc)\b/;

function detecterCpu(t) {
  let m = t.match(/\bcore ultra ([3579])\b/);
  if (m) return { tier: `i${m[1]}`, gen: 14, label: `Core Ultra ${m[1]}`, precis: true };

  // i5 8250u, i7 1165g7, i5 12500h : la génération se déduit du numéro
  m = t.match(/\bi([3579])\s?(\d{4,5})(?:[a-z]{1,2}\d?)?\b/);
  if (m) {
    const n = m[2];
    const gen = n.length === 5 || n[0] === '1' ? Number(n.slice(0, 2)) : Number(n[0]);
    return { tier: `i${m[1]}`, gen, label: `Core i${m[1]} ${gen}e gén.`, precis: true };
  }
  // "i5 8eme gen" → après normalisation : "i5 8"
  m = t.match(/\bi([3579])\s(\d{1,2})\b(?!\s?(?:go|gb|to|tb))/);
  if (m && Number(m[2]) >= 2 && Number(m[2]) <= 14) {
    return { tier: `i${m[1]}`, gen: Number(m[2]), label: `Core i${m[1]} ${m[2]}e gén.`, precis: true };
  }

  m = t.match(/\bryzen\s?([3579])\s?(\d)(\d{3})(?:[a-z]{1,2})?\b/);
  if (m) {
    return { tier: `i${m[1]}`, gen: Number(m[2]) + 6, label: `Ryzen ${m[1]} ${m[2]}${m[3]}`, precis: true };
  }
  m = t.match(/\bryzen\s?([3579])\b/);
  if (m) return { tier: `i${m[1]}`, gen: 9, label: `Ryzen ${m[1]}`, precis: false };

  if (/\b(?:celeron|pentium|athlon|atom|n4000|n4020|n5000|n5100|n100|n95)\b/.test(t)) {
    return { tier: 'entry', gen: CFG.genRef, label: 'Processeur d’entrée de gamme', precis: true };
  }
  if (/\bcore i([3579])\b/.test(t)) {
    const [, n] = t.match(/\bcore i([3579])\b/);
    return { tier: `i${n}`, gen: 8, label: `Core i${n}`, precis: false };
  }
  return null;
}

function detecterRam(t) {
  const explicite =
    t.match(/(?:^|\s)(\d{1,2})\s?(?:go|gb)\s?(?:de\s)?(?:ram|ddr\d?|lpddr\d?|memoire)\b/) ||
    t.match(/\b(?:ram|memoire)\s?(?:de\s)?(\d{1,2})\b/);
  if (explicite) return Number(explicite[1]);
  // "8 Go / 512 Go SSD" : on retient la plus petite capacité plausible pour de la RAM
  const candidats = [...t.matchAll(/(?:^|\s)(\d{1,2})\s?(?:go|gb)\b(?!\s?(?:emmc|stockage))/g)]
    .map((m) => Number(m[1]))
    .filter((n) => [4, 6, 8, 12, 16, 24, 32].includes(n));
  return candidats.length ? Math.min(...candidats) : null;
}

const enGo = (n, unite) => {
  const v = Number(n);
  if (unite === 'to' || unite === 'tb') return v * 1024;
  return !unite && v <= 4 ? v * 1024 : v; // "ssd 1" = 1 To
};

function detecterStockagePc(t) {
  const candidats = [];
  for (const m of t.matchAll(/(?:^|\s)(\d{1,4})\s?(go|gb|to|tb)\s?(?:de\s)?(?:ssd|nvme|m\.?2)\b/g)) {
    candidats.push(enGo(m[1], m[2]));
  }
  for (const m of t.matchAll(/\b(?:ssd|nvme)\s?(?:de\s)?(\d{1,4})\s?(go|gb|to|tb)?\b/g)) {
    candidats.push(enGo(m[1], m[2]));
  }
  const ssd = candidats.filter((n) => n >= 64);
  if (ssd.length) return { type: 'ssd', go: Math.max(...ssd) };
  if (/\b(?:hdd|disque dur|sata)\b/.test(t) && !/\bssd\b/.test(t)) return { type: 'hdd', go: null };
  return null;
}

function detecterGpu(t) {
  const m = t.match(/\b(?:gtx|rtx)\s?(\d{3,4})\b/);
  if (m) return CFG.gpu[Number(m[1])] ?? CFG.gpu.autre;
  if (/\b(?:radeon rx|rx\s?\d{4}m?)\b/.test(t)) return CFG.gpu.autre;
  return 0;
}

const arrondi5 = (n) => Math.round(n / 5) * 5;
const titre = (s) => s.replace(/\b\w/g, (c) => c.toUpperCase());
const MARQUE_AFFICHEE = { hp: 'HP', msi: 'MSI', lg: 'LG' };

/** L'annonce parle d'un PC portable (même si on ne peut pas le chiffrer). */
export function ressemblePC(t) {
  return Boolean(t) && !PAS_UN_PORTABLE.test(t) && (MOTS_PORTABLE.test(t) || SERIES.test(t));
}

/** @returns {null | {nom:string, revente:number, config:string, complet:boolean}} */
export function estimerPC(t) {
  if (!t || PAS_UN_PORTABLE.test(t)) return null;
  const cpu = detecterCpu(t);
  if (!cpu) return null; // sans processeur lisible on ne chiffre rien : l'annonce part en « à vérifier »
  if (!MOTS_PORTABLE.test(t) && !SERIES.test(t) && !MOT_PORTABLE_SEUL.test(t)) return null;

  const ram = detecterRam(t);
  const stockage = detecterStockagePc(t);
  const gpu = detecterGpu(t);

  const facteur = Math.min(1.7, Math.max(0.6, 1 + CFG.pasParGen * (cpu.gen - CFG.genRef)));
  let valeur = CFG.base[cpu.tier] * facteur;

  if (ram !== null) valeur += CFG.ram[ram] ?? (ram > 64 ? CFG.ram[64] : ram < 4 ? CFG.ram[4] : 0);
  if (stockage?.type === 'hdd') valeur += CFG.ssd.hdd;
  else if (stockage?.go >= 1000) valeur += CFG.ssd.tresGrand;
  else if (stockage?.go >= 500) valeur += CFG.ssd.grand;
  else if (stockage?.go !== undefined && stockage.go <= 128) valeur += CFG.ssd.petit;
  valeur += gpu;
  valeur = Math.max(40, arrondi5(valeur));

  const marque = MARQUES.find((x) => new RegExp(`\\b${x}\\b`).test(t));
  const morceaux = [cpu.label];
  if (ram !== null) morceaux.push(`${ram} Go RAM`);
  if (stockage?.type === 'ssd') morceaux.push(stockage.go >= 1024 ? `SSD ${stockage.go / 1024} To` : `SSD ${stockage.go} Go`);
  else if (stockage?.type === 'hdd') morceaux.push('disque dur (HDD)');
  if (gpu) morceaux.push('carte graphique dédiée');

  return {
    nom: `PC portable${marque ? ' ' + (MARQUE_AFFICHEE[marque] || titre(marque)) : ''}`,
    revente: valeur,
    config: morceaux.join(' · '),
    complet: cpu.precis && ram !== null && stockage !== null,
  };
}
