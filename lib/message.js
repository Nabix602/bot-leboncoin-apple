import { fmt } from './analyse.js';

const PANNE_TXT = {
  ecran: 'l’écran',
  vitre_arriere: 'la vitre arrière',
  batterie: 'la batterie',
  clavier: 'le clavier',
  chargeur: 'l’absence de chargeur',
  disque: 'le stockage',
  charniere: 'la charnière',
};

// Chaque phrase commence par « il » : elle est insérée après « qu’ » (« Pouvez-vous me confirmer qu’il s’allume… »)
const VERIFS = {
  iphone: 'il s’allume bien, sans verrouillage iCloud, avec Face ID et boutons OK',
  ipad: 'il s’allume bien, sans verrouillage iCloud, avec tactile et boutons OK',
  watch: 'il n’y a pas de verrouillage d’activation et qu’elle se charge normalement',
  macbook: 'il démarre bien, sans verrouillage iCloud ni mot de passe firmware, et se charge normalement',
  pc: 'il démarre bien, sans mot de passe BIOS, et se charge normalement',
};

const arrondi5 = (n) => Math.floor(n / 5) * 5;

/** Offre raisonnable : seulement si elle reste crédible (>= 70 % du prix demandé). */
export function offreSuggeree(a) {
  if (!a.reconnu || !a.prix || a.prixMax === undefined) return null;
  if (a.prixMax <= 0 || a.prixMax >= a.prix) return null;
  if (a.prixMax < a.prix * 0.7) return null;
  const offre = arrondi5(a.prixMax);
  return offre > 0 && offre < a.prix ? offre : null;
}

/** Message prêt à copier-coller au vendeur. */
export function buildSellerMessage(a) {
  const nom = a.nom || 'appareil';
  const lignes = ['Bonjour,', `Votre ${nom} est-il toujours disponible ?`];

  const verifs = VERIFS[a.famille] || VERIFS.iphone;
  const pannes = (a.pannes || []).map((p) => PANNE_TXT[p]).filter(Boolean);
  if (pannes.length) {
    lignes.push(`Pouvez-vous me confirmer que la panne concerne uniquement ${pannes.join(' et ')}, et qu’${verifs} ?`);
  } else {
    lignes.push(`Pouvez-vous me confirmer qu’${verifs} ?`);
  }

  lignes.push('Je suis disponible pour venir le récupérer rapidement, paiement en main propre.');

  const offre = offreSuggeree(a);
  if (offre) lignes.push(`Serait-il possible de faire ${fmt(offre)} ?`);

  lignes.push('Cordialement');
  return lignes.join('\n');
}
