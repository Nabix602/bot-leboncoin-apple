// Réglages enregistrés dans Redis par /config, appliqués au début de chaque appel.
import { redisGet, redisSet } from './dedupe.js';
import { definirSurcharges } from './reglages.js';

const CLE = 'lbc:config';

export async function lireConfig() {
  const brut = await redisGet(CLE);
  try {
    const cfg = brut ? JSON.parse(brut) : {};
    return cfg && typeof cfg === 'object' ? cfg : {};
  } catch {
    return {};
  }
}

export const ecrireConfig = (cfg) => redisSet(CLE, JSON.stringify(cfg), null); // sans expiration

/** Lit la config et la rend active pour la suite de l'appel. */
export async function appliquerConfig() {
  const cfg = await lireConfig();
  definirSurcharges({
    BUDGET_MAX: cfg.budget,
    BUDGET_MAX_ORDI: cfg.budgetOrdi,
    RATIO_CIBLE: cfg.ratio,
    RATIO_ALERTE: cfg.ratioAlerte,
    DISCORD_CHANNEL_ID: cfg.salon,
    // liste vidée volontairement : une espace évite de retomber sur les recherches de Vercel
    LBC_SEARCH_URLS: Array.isArray(cfg.searches) ? cfg.searches.join('\n') || ' ' : undefined,
  });
  return cfg;
}
