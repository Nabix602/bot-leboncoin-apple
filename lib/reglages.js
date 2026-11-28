// Réglages modifiables depuis Discord (/config) : ils passent AVANT les variables d'environnement Vercel.
const surcharges = new Map();

/** Remplace l'ensemble des surcharges (les valeurs vides ou absentes retombent sur Vercel). */
export function definirSurcharges(obj = {}) {
  surcharges.clear();
  for (const [nom, valeur] of Object.entries(obj)) {
    if (valeur !== undefined && valeur !== null && valeur !== '') surcharges.set(nom, String(valeur));
  }
}

export const reglage = (nom) => surcharges.get(nom) ?? process.env[nom];
