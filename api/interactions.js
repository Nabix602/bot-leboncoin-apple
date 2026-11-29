// Point d'entrée des commandes slash Discord (« Interactions Endpoint URL »).
import { verifyDiscordSignature } from '../lib/verify.js';
import { json } from '../lib/http.js';
import {
  calculer,
  fmt,
  infosModele,
  listeModeles,
  LIBELLE_PANNE,
  normalise,
  ratioCible,
  reparationsPC,
  titleCase,
  trouverModele,
  verdictPour,
} from '../lib/analyse.js';
import { estimerPC } from '../lib/pc.js';
import { appliquerConfig } from '../lib/config.js';
import { commandeStock } from '../lib/commande-stock.js';
import { commandeConfig } from '../lib/commande-config.js';
import { buildMargeEmbed } from '../lib/discord.js';

const REFERENCE = { macbook: '256 Go, 13"', watch: 'taille standard' };

const PING = 1;
const COMMANDE = 2;
const AUTOCOMPLETE = 4;
const EPHEMERE = 64;

const reponse = (data) => ({ type: 4, data });
const erreur = (content) => reponse({ content, flags: EPHEMERE });

const option = (it, nom) => it.data?.options?.find((o) => o.name === nom)?.value;

function resoudreModele(saisie) {
  if (!saisie) return null;
  return infosModele(saisie) ? saisie : trouverModele(saisie);
}

function autocomplete(it) {
  const focus = it.data?.options?.find((o) => o.focused);
  const q = normalise(focus?.value || '');
  const choix = listeModeles()
    .filter((cle) => !q || normalise(cle).includes(q))
    .slice(0, 25)
    .map((cle) => ({ name: titleCase(cle), value: cle }));
  return { type: 8, data: { choices: choix } };
}

function commandeMarge(it) {
  const saisie = option(it, 'modele');
  const cle = resoudreModele(saisie);
  const prix = Number(option(it, 'prix'));
  if (!Number.isFinite(prix) || prix < 0) return erreur('Indique un prix d’achat valide.');

  const brut = option(it, 'panne') || 'aucune';
  const pannes = brut === 'aucune' ? [] : brut.split(',');

  let calc;
  let nom;
  let config = null;
  if (cle) {
    calc = calculer({ cle, prix, pannes });
    nom = titleCase(cle);
  } else {
    // Pas un modèle connu : on essaie de lire une config de PC portable ("pc portable i5 8250u 8go ssd 256")
    const pc = estimerPC(normalise(saisie || ''));
    if (!pc) {
      return erreur(
        'Modèle inconnu. Choisis-en un dans la liste (ex : iphone 13, macbook air m1) ou, pour un PC portable, ' +
          'décris-le avec son processeur : « pc portable i5 8250u 8go ssd 256 ».'
      );
    }
    calc = calculer({ prix, pannes, reventeBase: pc.revente, reparations: reparationsPC() });
    nom = pc.nom;
    config = pc.config;
  }
  const a = { ...calc, prix, nom, config, verdict: verdictPour(calc.ratio, false) };
  return reponse({ embeds: [buildMargeEmbed(a)] });
}

function commandePrix(it) {
  const cle = resoudreModele(option(it, 'modele'));
  if (!cle) return erreur('Modèle inconnu. Choisis-en un dans la liste qui s’affiche en tapant.');
  const m = infosModele(cle);

  const lignes = Object.entries(m.reparations).map(([panne, cout]) => {
    const { prixMax } = calculer({ cle, prix: 0, pannes: [panne] });
    return `• **${LIBELLE_PANNE[panne]}** : pièces ${fmt(cout)} → achète **≤ ${fmt(prixMax)}**`;
  });
  const { prixMax: sansPanne } = calculer({ cle, prix: 0, pannes: [] });
  lignes.push(`• **Appareil fonctionnel** → achète **≤ ${fmt(sansPanne)}**`);

  return reponse({
    embeds: [
      {
        title: `📋 ${titleCase(cle)}`,
        color: 0x3498db,
        description: `Revente estimée : **${fmt(m.revente)}** (${REFERENCE[m.famille] || '128 Go'} de référence)\nObjectif : ×${ratioCible()}\n\n${lignes.join('\n')}`,
        footer: { text: 'Prix de data/prices.js — ajuste-les à ton marché' },
      },
    ],
  });
}

function commandeAide() {
  return reponse({
    embeds: [
      {
        title: '🤖 Aide',
        color: 0x5865f2,
        description:
          '**/marge** `modele` `prix` `panne` → calcule ta marge sur un achat à réparer (iPhone, iPad, Apple Watch, MacBook ; ' +
          'pour un PC portable écris sa config : `pc portable i5 8250u 8go ssd 256`)\n' +
          '**/prix** `modele` → prix d’achat maximum pour atteindre ton objectif\n\n' +
          'Les bonnes annonces Leboncoin arrivent automatiquement dans le salon d’alertes, avec un message prêt à envoyer au vendeur.',
      },
    ],
  });
}

export default {
  async fetch(request) {
    if (request.method !== 'POST') return new Response('Bot Discord en ligne', { status: 200 });

    const brut = await request.text();
    const ok = verifyDiscordSignature({
      publicKeyHex: process.env.DISCORD_PUBLIC_KEY || '',
      signatureHex: request.headers.get('x-signature-ed25519') || '',
      timestamp: request.headers.get('x-signature-timestamp') || '',
      rawBody: brut,
    });
    if (!ok) return new Response('Signature invalide', { status: 401 });

    let it;
    try {
      it = JSON.parse(brut);
    } catch {
      return new Response('JSON invalide', { status: 400 });
    }

    if (it.type === PING) return json({ type: 1 });
    if (it.type === AUTOCOMPLETE) return json(autocomplete(it));
    if (it.type === COMMANDE) {
      await appliquerConfig(); // réglages de /config (objectif, budget…) pris en compte
      switch (it.data?.name) {
        case 'config':
          return json(await commandeConfig(it));
        case 'marge':
          return json(commandeMarge(it));
        case 'prix':
          return json(commandePrix(it));
        case 'aide':
          return json(commandeAide());
        case 'achat':
        case 'vente':
        case 'stock':
        case 'supprimer':
          return json(await commandeStock(it));
      }
    }
    return json(erreur('Commande non gérée.'));
  },
};
