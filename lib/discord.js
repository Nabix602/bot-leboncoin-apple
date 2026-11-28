import { fmt, ratioCible, LIBELLE_PANNE } from './analyse.js';
import { reglage } from './reglages.js';

const API = 'https://discord.com/api/v10';
const cut = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

async function envoyer(url, options, essai = 0) {
  const res = await fetch(url, options);
  if (res.status === 429 && essai < 1) {
    const { retry_after = 1 } = await res.json().catch(() => ({}));
    await new Promise((r) => setTimeout(r, Math.min(3000, retry_after * 1000)));
    return envoyer(url, options, essai + 1);
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Discord ${res.status} : ${cut(detail, 300)}`);
  }
  return res;
}

/** Envoie un message dans le salon d'alertes (via le bot, ou via un webhook si configuré). */
export async function postToDiscord({ content = '', embeds = [] }, { salon: salonImpose } = {}) {
  const corps = JSON.stringify({ content, embeds, allowed_mentions: { parse: [] } });
  const entetes = { 'content-type': 'application/json' };

  if (process.env.DISCORD_WEBHOOK_URL && !salonImpose) {
    await envoyer(`${process.env.DISCORD_WEBHOOK_URL}?wait=true`, { method: 'POST', headers: entetes, body: corps });
    return;
  }
  const token = process.env.DISCORD_BOT_TOKEN;
  const salon = salonImpose || reglage('DISCORD_CHANNEL_ID');
  if (!token || !salon) throw new Error('DISCORD_BOT_TOKEN et DISCORD_CHANNEL_ID (ou DISCORD_WEBHOOK_URL) manquent');
  await envoyer(`${API}/channels/${salon}/messages`, {
    method: 'POST',
    headers: { ...entetes, Authorization: `Bot ${token}` },
    body: corps,
  });
}

const libellePannes = (pannes = []) => pannes.map((p) => LIBELLE_PANNE[p] || p).join(' + ');

const imagesValides = (item) =>
  (item.images?.length ? item.images : item.image ? [item.image] : []).filter((u) => /^https?:\/\//.test(u)).slice(0, 4);

const sourceRevente = (a) =>
  a.sourceRevente === 'marché'
    ? `marché, ${a.echantillon} annonces`
    : a.sourceRevente === 'estimation'
      ? 'estimation d’après la config'
      : 'tableau data/prices.js';

const libelleStockage = (a) =>
  a.config
    ? { name: '🖥️ Config lue', value: a.config }
    : {
        name: '💾 Stockage',
        value: a.stockage ? (a.stockage >= 1024 ? `${a.stockage / 1024} To` : `${a.stockage} Go`) : 'non précisé',
        inline: true,
      };

/**
 * Alerte complète pour une bonne annonce : un embed principal + jusqu'à 3 embeds « photo ».
 * Discord affiche les embeds qui ont la même url sous forme de galerie.
 */
export function buildAlertEmbeds(item, a, messageVendeur) {
  const photos = imagesValides(item);
  const champs = [
    { name: '💶 Prix demandé', value: fmt(a.prix), inline: true },
    { name: '🔁 Revente estimée', value: `${fmt(a.revente)}\n_(${sourceRevente(a)})_`, inline: true },
    { name: '🛠️ Réparation (pièces)', value: a.reparation ? fmt(a.reparation) : '—', inline: true },
    { name: '📈 Bénéfice estimé', value: `${fmt(a.benefice)} (×${a.ratio.toFixed(2)})`, inline: true },
    { name: `🎯 Prix max pour ×${ratioCible()}`, value: fmt(a.prixMax), inline: true },
    libelleStockage(a),
    { name: '🔎 Panne(s) détectée(s)', value: a.pannes.length ? libellePannes(a.pannes) : 'Aucune détectée dans l’annonce' },
  ];
  if (a.alertes.length) {
    champs.push({ name: '⚠️ À vérifier', value: cut(a.alertes.map((x) => `• ${x}`).join('\n'), 1000) });
  }

  const principal = {
    title: cut(`${a.verdict.emoji} ${a.nom} — ${fmt(a.prix)}`, 256),
    url: item.url || undefined,
    color: a.verdict.couleur,
    description: `**${a.verdict.label}**\n\n✉️ **Message prêt à copier :**\n\`\`\`\n${cut(messageVendeur, 900)}\n\`\`\``,
    fields: champs,
    image: photos[0] ? { url: photos[0] } : undefined,
    footer: { text: 'Estimations indicatives — vérifie l’état réel avant d’acheter' },
  };
  // La galerie n'existe que si les embeds partagent la même url.
  const supplementaires = item.url ? photos.slice(1).map((u) => ({ url: item.url, image: { url: u } })) : [];
  return [principal, ...supplementaires];
}

/** Annonce qu'on n'a pas pu évaluer (modèle inconnu ou prix non lu). */
export function buildUnknownEmbed(item, a) {
  const raison = a.reconnu
    ? `Modèle reconnu (${a.nom}) mais prix non lu.`
    : a.indice === 'pc-sans-cpu'
      ? 'PC portable repéré, mais le processeur n’est pas lisible dans l’annonce : impossible de chiffrer. Demande la config (processeur, RAM, SSD).'
      : 'Modèle non reconnu.';
  return {
    title: cut(`❓ À vérifier : ${item.title || 'annonce'}`, 256),
    url: item.url,
    color: 0x95a5a6,
    description: `${raison}${a.prix ? `\nPrix lu : ${fmt(a.prix)}` : ''}`,
    fields: a.alertes.length ? [{ name: '⚠️ À vérifier', value: cut(a.alertes.map((x) => `• ${x}`).join('\n'), 1000) }] : undefined,
    thumbnail: item.image && /^https?:\/\//.test(item.image) ? { url: item.image } : undefined,
  };
}

/** Résultat de la commande /marge. */
export function buildMargeEmbed(a) {
  return {
    title: `${a.verdict.emoji} ${a.nom} acheté ${fmt(a.prix)}`,
    color: a.verdict.couleur,
    description: `**${a.verdict.label}**`,
    fields: [
      { name: '🔁 Revente estimée', value: fmt(a.revente), inline: true },
      { name: '🛠️ Réparation (pièces)', value: a.reparation ? `${fmt(a.reparation)} (${libellePannes(a.pannesRetenues)})` : '—', inline: true },
      { name: '💰 Coût total', value: fmt(a.cout), inline: true },
      { name: '📈 Bénéfice', value: a.ratio ? `${fmt(a.benefice)} (×${a.ratio.toFixed(2)})` : '—', inline: true },
      { name: `🎯 Prix max pour ×${ratioCible()}`, value: fmt(a.prixMax), inline: true },
      ...(a.config ? [{ name: '🖥️ Config', value: a.config }] : []),
      ...(a.pannesIgnorees?.length
        ? [{ name: 'ℹ️ Non chiffré', value: `${a.pannesIgnorees.map((p) => LIBELLE_PANNE[p] || p).join(', ')} : pas de tarif pour ce modèle` }]
        : []),
    ],
    footer: { text: 'Estimations basées sur data/prices.js — ajuste-les à ton marché' },
  };
}
