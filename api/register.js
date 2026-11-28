// À ouvrir UNE FOIS dans le navigateur après le déploiement :
//   https://TON-PROJET.vercel.app/api/register?secret=TON_INGEST_SECRET
// Enregistre les commandes slash (/marge, /prix, /aide) auprès de Discord.
import { json } from '../lib/http.js';
import { safeEqual } from '../lib/verify.js';
import { COMMANDES } from '../lib/commands.js';

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const secret = request.headers.get('x-ingest-secret') || url.searchParams.get('secret') || '';
    const attendu = process.env.INGEST_SECRET || '';
    if (!attendu || !safeEqual(secret, attendu)) return json({ erreur: 'Non autorisé' }, 401);

    const { DISCORD_APP_ID: appId, DISCORD_BOT_TOKEN: token, DISCORD_GUILD_ID: serveur } = process.env;
    if (!appId || !token) return json({ erreur: 'DISCORD_APP_ID et DISCORD_BOT_TOKEN manquent' }, 500);

    const cible = serveur
      ? `https://discord.com/api/v10/applications/${appId}/guilds/${serveur}/commands`
      : `https://discord.com/api/v10/applications/${appId}/commands`;

    const res = await fetch(cible, {
      method: 'PUT',
      headers: { Authorization: `Bot ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(COMMANDES),
    });
    const data = await res.json().catch(() => ({}));
    return json(
      { ok: res.ok, portee: serveur ? 'serveur' : 'global', commandes: res.ok ? data.map((c) => c.name) : data },
      res.ok ? 200 : 502
    );
  },
};
