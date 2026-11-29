// Suivi des achats / ventes / stock, enregistré dans Redis, et tableau de bord Discord mis à jour tout seul.
import { fmt } from './analyse.js';
import { redisLire, redisSet } from './dedupe.js';
import { reglage } from './reglages.js';

const CLE = 'lbc:stock';
const CLE_MSG = 'lbc:stock-msg';
const cut = (s, n) => (String(s).length > n ? String(s).slice(0, n - 1) + '…' : String(s));

export async function lire() {
  const v = await redisLire(CLE);
  return v ? JSON.parse(v) : { suivant: 1, items: [] };
}
export const ecrire = (d) => redisSet(CLE, JSON.stringify(d), null);

export const nom = (i) => [i.marque, i.modele, i.stockage].filter(Boolean).join(' ');
const signe = (n) => (n >= 0 ? `+${fmt(n)}` : fmt(n));

export function bilan(d) {
  const vendus = d.items.filter((i) => i.vente != null);
  const stock = d.items.filter((i) => i.vente == null);
  const coutVendus = vendus.reduce((s, i) => s + i.achat, 0);
  const ca = vendus.reduce((s, i) => s + i.vente, 0);
  return {
    stock,
    vendus,
    capital: stock.reduce((s, i) => s + i.achat, 0),
    ca,
    benefice: ca - coutVendus,
    marge: coutVendus ? Math.round(((ca - coutVendus) / coutVendus) * 100) : 0,
  };
}

export function embedDashboard(d) {
  const b = bilan(d);
  const lignesStock = b.stock.slice(-15).map((i) => `**#${i.id}** ${nom(i)} — acheté ${fmt(i.achat)}`);
  const lignesVentes = [...b.vendus]
    .sort((x, y) => String(y.dateVente).localeCompare(String(x.dateVente)))
    .slice(0, 10)
    .map((i) => `**#${i.id}** ${nom(i)} — ${fmt(i.achat)} → ${fmt(i.vente)} (**${signe(i.vente - i.achat)}**)`);
  return {
    title: '📊 Tableau de bord',
    color: 0x2ecc71,
    fields: [
      { name: `📦 En stock (${b.stock.length}) · ${fmt(b.capital)} immobilisés`, value: cut(lignesStock.join('\n') || '_Rien en stock_', 1000) },
      { name: `💰 Dernières ventes (${b.vendus.length} au total)`, value: cut(lignesVentes.join('\n') || '_Aucune vente_', 1000) },
      { name: '📈 Bilan', value: `Chiffre d’affaires : **${fmt(b.ca)}**\nBénéfice : **${signe(b.benefice)}**\nMarge moyenne : **${b.marge} %**` },
    ],
    footer: { text: 'Mis à jour automatiquement · /achat /vente /stock /supprimer' },
    timestamp: new Date().toISOString(),
  };
}

/** Met à jour (ou crée) le message du tableau de bord via le webhook du salon. Renvoie true si fait. */
export async function majDashboard(d) {
  const hook = reglage('DISCORD_WEBHOOK_DASHBOARD');
  if (!hook) return false;
  const corps = JSON.stringify({ embeds: [embedDashboard(d)], allowed_mentions: { parse: [] } });
  const entetes = { 'content-type': 'application/json' };
  try {
    const id = await redisLire(CLE_MSG);
    if (id) {
      const r = await fetch(`${hook}/messages/${id}`, { method: 'PATCH', headers: entetes, body: corps });
      if (r.ok) return true;
    }
    const r = await fetch(`${hook}?wait=true`, { method: 'POST', headers: entetes, body: corps });
    if (!r.ok) return false;
    const m = await r.json();
    if (m?.id) await redisSet(CLE_MSG, String(m.id), null);
    return true;
  } catch {
    return false;
  }
}
