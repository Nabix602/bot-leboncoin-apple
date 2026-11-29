// Commandes /achat /vente /stock /supprimer
import { redisConfigure } from './dedupe.js';
import { fmt } from './analyse.js';
import { bilan, ecrire, embedDashboard, lire, majDashboard, nom } from './stock.js';

const EPHEMERE = 64;
const texte = (content) => ({ type: 4, data: { content, flags: EPHEMERE } });
const opt = (it, n) => it.data?.options?.find((o) => o.name === n)?.value;
const propre = (v) => (v == null ? '' : String(v).trim().slice(0, 60));
const aujourdhui = () => new Date().toISOString().slice(0, 10);
const marqueDe = (m, saisie) => propre(saisie) || (/(iphone|ipad|macbook|watch|airpods|imac)/i.test(m) ? 'Apple' : '');

export async function commandeStock(it) {
  if (!redisConfigure()) return texte('❌ La mémoire (Redis) n’est pas branchée : impossible d’enregistrer.');
  const cmd = it.data?.name;
  try {
    const d = await lire();

    if (cmd === 'achat') {
      const modele = propre(opt(it, 'modele'));
      const achat = Number(opt(it, 'prix'));
      if (!modele || !(achat >= 0)) return texte('Indique le modèle et le prix d’achat.');
      const item = { id: d.suivant++, marque: marqueDe(modele, opt(it, 'marque')), modele, stockage: propre(opt(it, 'stockage')), achat, vente: null, dateAchat: aujourdhui(), dateVente: null };
      d.items.push(item);
      await ecrire(d);
      const ok = await majDashboard(d);
      return texte(`✅ **#${item.id}** ${nom(item)} ajouté au stock (${fmt(achat)}).${ok ? '' : '\n_(Salon tableau de bord non relié : voir /stock)_'}`);
    }

    if (cmd === 'vente') {
      const vente = Number(opt(it, 'prix_vente'));
      if (!(vente >= 0)) return texte('Indique le prix de vente.');
      const numero = opt(it, 'numero');
      let item;
      if (numero) {
        item = d.items.find((i) => i.id === Number(numero));
        if (!item) return texte(`Aucun article #${numero}. Regarde /stock.`);
        if (item.vente != null) return texte(`#${numero} est déjà vendu (${fmt(item.vente)}).`);
      } else {
        const modele = propre(opt(it, 'modele'));
        const achat = Number(opt(it, 'prix_achat'));
        if (!modele || !(achat >= 0)) return texte('Sans numéro de stock, indique **modele** et **prix_achat** (marque et stockage en option).');
        item = { id: d.suivant++, marque: marqueDe(modele, opt(it, 'marque')), modele, stockage: propre(opt(it, 'stockage')), achat, vente: null, dateAchat: aujourdhui(), dateVente: null };
        d.items.push(item);
      }
      item.vente = vente;
      item.dateVente = aujourdhui();
      await ecrire(d);
      const ok = await majDashboard(d);
      const gain = vente - item.achat;
      return texte(`💰 **#${item.id}** ${nom(item)} vendu ${fmt(vente)} (acheté ${fmt(item.achat)}) → **${gain >= 0 ? '+' : ''}${fmt(gain)}**.${ok ? '' : '\n_(Salon tableau de bord non relié : voir /stock)_'}`);
    }

    if (cmd === 'supprimer') {
      const n = Number(opt(it, 'numero'));
      const i = d.items.findIndex((x) => x.id === n);
      if (i < 0) return texte(`Aucun article #${n}.`);
      const [x] = d.items.splice(i, 1);
      await ecrire(d);
      await majDashboard(d);
      return texte(`🗑️ **#${x.id}** ${nom(x)} supprimé.`);
    }

    if (cmd === 'stock') {
      const ok = await majDashboard(d);
      const b = bilan(d);
      if (ok) return texte(`📊 Tableau de bord actualisé : ${b.stock.length} en stock (${fmt(b.capital)}), ${b.vendus.length} vendu(s), bénéfice ${fmt(b.benefice)}.`);
      return { type: 4, data: { embeds: [embedDashboard(d)], flags: EPHEMERE } };
    }
  } catch (e) {
    return texte('❌ ' + String(e.message || e));
  }
  return texte('Commande non gérée.');
}
