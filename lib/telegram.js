// Alertes importantes sur Telegram (en plus de Discord). Inactif si TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID manquent.
import { fmt } from './analyse.js';
import { reglage } from './reglages.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const cut = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));
const jeton = () => process.env.TELEGRAM_BOT_TOKEN || '';
export const telegramConfigure = () => Boolean(jeton() && reglage('TELEGRAM_CHAT_ID'));

async function api(methode, corps) {
  const res = await fetch(`https://api.telegram.org/bot${jeton()}/${methode}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(corps),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(`Telegram : ${data.description || res.status}`);
  return data.result;
}

/** Dernier chat ayant écrit au bot (pour trouver TELEGRAM_CHAT_ID). */
export async function trouverChatId() {
  const maj = await api('getUpdates', { limit: 20 });
  const m = [...maj].reverse().map((u) => u.message || u.channel_post).find(Boolean);
  return m ? { id: String(m.chat.id), nom: m.chat.first_name || m.chat.title || '' } : null;
}

export async function envoyerTelegram({ texte, photo, bouton }) {
  if (!telegramConfigure()) return false;
  const chat_id = reglage('TELEGRAM_CHAT_ID');
  const reply_markup = bouton ? { inline_keyboard: [[{ text: bouton.texte, url: bouton.url }]] } : undefined;
  if (photo) {
    try {
      await api('sendPhoto', { chat_id, photo, caption: cut(texte, 1000), parse_mode: 'HTML', reply_markup });
      return true;
    } catch { /* photo refusée : on envoie le texte seul */ }
  }
  await api('sendMessage', { chat_id, text: cut(texte, 4000), parse_mode: 'HTML', disable_web_page_preview: true, reply_markup });
  return true;
}

export function alerteTelegram(item, a, messageVendeur) {
  const marge = a.benefice >= 0 ? `+${fmt(a.benefice)}` : fmt(a.benefice);
  const lignes = [
    `🏆 <b>${esc(a.nom)} — ${fmt(a.prix)}</b>`,
    `📈 Marge <b>${marge}</b> (×${a.ratio.toFixed(2)}) · revente ~${fmt(a.revente)}`,
    a.reparation ? `🛠️ Pièces ${fmt(a.reparation)}` : null,
    a.pannes?.length ? `🔎 Défaut : ${esc(a.pannes.join(', '))}` : null,
    item.lieu ? `📍 ${esc(item.lieu)}` : null,
    a.alertes?.length ? `⚠️ ${esc(a.alertes.slice(0, 2).join(' · '))}` : null,
    '',
    `✉️ <code>${esc(cut(messageVendeur, 450))}</code>`,
  ].filter((l) => l !== null);
  return {
    texte: lignes.join('\n'),
    photo: (item.images && item.images[0]) || item.image || null,
    bouton: item.url ? { texte: '🔗 Ouvrir l’annonce', url: item.url } : null,
  };
}
