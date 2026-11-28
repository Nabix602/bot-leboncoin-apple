// Commande /config : règle le bot depuis Discord (réservée aux admins du serveur).
// Les réglages sont gardés dans Redis et passent avant les variables d'environnement de Vercel.
import { fmt, ratioAlerte, ratioCible } from './analyse.js';
import { appliquerConfig, ecrireConfig, lireConfig } from './config.js';
import { redisConfigure } from './dedupe.js';
import { postToDiscord } from './discord.js';
import { urlsConfigurees } from './leboncoin.js';
import { budgetMax, budgetOrdi } from './pipeline.js';
import { reglage } from './reglages.js';

const EPHEMERE = 64; // seul celui qui tape la commande voit la réponse
const MAX_RECHERCHES = 6;
const MANAGE_GUILD = 0x20n;
const ADMINISTRATOR = 0x8n;

const reponse = (data) => ({ type: 4, data: { flags: EPHEMERE, ...data } });
const texte = (content) => reponse({ content });
const cut = (s, n) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));

function estAdmin(it) {
  try {
    return (BigInt(it.member?.permissions ?? 0) & (MANAGE_GUILD | ADMINISTRATOR)) !== 0n;
  } catch {
    return false;
  }
}

/** Recherches de base (celles de Vercel), utilisées tant que /config n'en a pas encore modifié. */
const recherchesDeBase = () => urlsConfigurees(process.env.LBC_SEARCH_URLS);

async function voir() {
  const cfg = await lireConfig();
  const recherches = Array.isArray(cfg.searches) ? cfg.searches : recherchesDeBase();
  const salon = reglage('DISCORD_CHANNEL_ID');
  const liste = recherches.length
    ? recherches.map((u, i) => `${i + 1}. ${cut(u, 85)}`).join('\n')
    : '_aucune : ajoute-en avec /config recherche_ajouter_';

  const notes = [];
  if (process.env.DISCORD_WEBHOOK_URL) notes.push('Un webhook (DISCORD_WEBHOOK_URL) impose le salon d’alertes.');
  if (!redisConfigure()) notes.push('Redis n’est pas configuré : /config ne peut pas enregistrer de changement.');

  return reponse({
    embeds: [
      {
        title: '⚙️ Réglages du bot',
        color: 0x5865f2,
        fields: [
          { name: '📣 Salon des alertes', value: salon ? `<#${salon}>` : 'non défini', inline: true },
          { name: '💶 Budget', value: fmt(budgetMax()), inline: true },
          { name: '💻 Budget MacBook / PC', value: fmt(budgetOrdi()), inline: true },
          { name: '🎯 Objectif', value: `×${ratioCible()}`, inline: true },
          { name: '🔔 Seuil d’alerte', value: `×${ratioAlerte()}`, inline: true },
          { name: `🔎 Recherches Leboncoin (${recherches.length}/${MAX_RECHERCHES})`, value: cut(liste, 1000) },
        ],
        footer: { text: notes.join(' ') || 'Modifie avec /config salon, budget, ratio, recherche_ajouter…' },
      },
    ],
  });
}

export async function commandeConfig(it) {
  if (!estAdmin(it)) {
    return texte('🔒 Cette commande est réservée aux admins du serveur (permission « Gérer le serveur »).');
  }
  const sous = it.data?.options?.[0];
  if (!sous) return texte('Choisis une action : `/config voir`, `salon`, `budget`, `ratio`, `recherche_ajouter`…');
  const opt = (nom) => sous.options?.find((o) => o.name === nom)?.value;

  if (sous.name === 'voir') return voir();
  if (!redisConfigure()) {
    return texte(
      '⚠️ La mémoire Redis n’est pas configurée : ajoute **Upstash Redis** dans Vercel (onglet Storage) pour pouvoir modifier les réglages ici.'
    );
  }

  const cfg = await lireConfig();
  const enregistrer = async () => {
    await ecrireConfig(cfg);
    await appliquerConfig();
  };

  switch (sous.name) {
    case 'salon': {
      const id = String(opt('salon'));
      if (process.env.DISCORD_WEBHOOK_URL) {
        return texte('ℹ️ Un webhook (variable DISCORD_WEBHOOK_URL) impose déjà le salon : supprime-la dans Vercel pour choisir le salon ici.');
      }
      try {
        await postToDiscord(
          { embeds: [{ title: '✅ Salon d’alertes configuré', description: 'Les bonnes annonces arriveront ici.', color: 0x2ecc71 }] },
          { salon: id }
        );
      } catch {
        return texte(
          `❌ Je ne peux pas écrire dans <#${id}> : donne au bot les permissions « Voir le salon », « Envoyer des messages » et « Intégrer des liens » sur ce salon, puis réessaie.`
        );
      }
      cfg.salon = id;
      await enregistrer();
      return texte(`✅ Les alertes seront envoyées dans <#${id}>.`);
    }

    case 'budget': {
      cfg.budget = Number(opt('montant'));
      if (opt('ordi') !== undefined) cfg.budgetOrdi = Number(opt('ordi'));
      await enregistrer();
      return texte(`✅ Budget : **${fmt(budgetMax())}** (iPhone, iPad, Watch) · **${fmt(budgetOrdi())}** (MacBook, PC portables).`);
    }

    case 'ratio': {
      const objectif = Number(opt('objectif'));
      const alerte = opt('alerte') !== undefined ? Number(opt('alerte')) : Math.min(ratioAlerte(), objectif);
      if (alerte > objectif) return texte('❌ Le seuil d’alerte ne peut pas dépasser l’objectif.');
      cfg.ratio = objectif;
      cfg.ratioAlerte = alerte;
      await enregistrer();
      return texte(`✅ Objectif **×${ratioCible()}** · alerte à partir de **×${ratioAlerte()}**.`);
    }

    case 'recherche_ajouter': {
      const valides = urlsConfigurees(String(opt('url') || '').trim());
      if (valides.length !== 1) {
        return texte('❌ Je n’accepte que des adresses de recherche **leboncoin.fr** ou **vinted.fr** (règle tes filtres sur le site, puis copie l’adresse de la page).');
      }
      const liste = Array.isArray(cfg.searches) ? [...cfg.searches] : recherchesDeBase();
      if (liste.includes(valides[0])) return texte('ℹ️ Cette recherche est déjà dans la liste.');
      if (liste.length >= MAX_RECHERCHES) {
        return texte(`❌ ${MAX_RECHERCHES} recherches maximum : retire-en une avec \`/config recherche_retirer\`.`);
      }
      liste.push(valides[0]);
      cfg.searches = liste;
      await enregistrer();
      return texte(`✅ Recherche ajoutée (${liste.length}/${MAX_RECHERCHES}).`);
    }

    case 'recherche_retirer': {
      const liste = Array.isArray(cfg.searches) ? [...cfg.searches] : recherchesDeBase();
      const n = Number(opt('numero'));
      if (!Number.isInteger(n) || n < 1 || n > liste.length) {
        return texte(`❌ Numéro invalide : il y a ${liste.length} recherche(s). Regarde les numéros avec \`/config voir\`.`);
      }
      liste.splice(n - 1, 1);
      cfg.searches = liste;
      await enregistrer();
      return texte(`✅ Recherche n°${n} retirée (${liste.length}/${MAX_RECHERCHES} restantes).`);
    }

    case 'reinitialiser': {
      await ecrireConfig({});
      await appliquerConfig();
      return texte('✅ Réglages remis à ceux de Vercel (salon, budget, objectif et recherches).');
    }

    default:
      return texte('Action inconnue.');
  }
}
