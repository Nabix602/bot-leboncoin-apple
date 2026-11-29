// Tests sans aucune dépendance : `node test/selftest.mjs`
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';

process.env.INGEST_SECRET = 'secret-de-test';

const { analyser, trouverModele, normalise, detecterAlertes, infosModele } = await import('../lib/analyse.js');
const { buildSellerMessage, offreSuggeree } = await import('../lib/message.js');
const { verifyDiscordSignature } = await import('../lib/verify.js');

let n = 0;
const test = async (nom, fn) => {
  try {
    await fn();
    n++;
    console.log(`  ✓ ${nom}`);
  } catch (e) {
    console.error(`  ✗ ${nom}\n    ${e.message}`);
    process.exitCode = 1;
  }
};

console.log('Reconnaissance des modèles');
await test('variantes d’écriture', () => {
  assert.equal(trouverModele('IPHONE13 PRO MAX 256go'), 'iphone 13 pro max');
  assert.equal(trouverModele('iPhone 14pro écran cassé'), 'iphone 14 pro');
  assert.equal(trouverModele('iphone 11 + chargeur'), 'iphone 11');
  assert.equal(trouverModele('iPad 9ème génération 64 Go'), 'ipad 9');
  assert.equal(trouverModele('iPad Air 5 wifi'), 'ipad air 5');
  assert.equal(trouverModele('Apple Watch Série 7 45mm'), 'apple watch series 7');
  assert.equal(trouverModele('Apple Watch 8 41mm'), 'apple watch series 8');
  assert.equal(trouverModele('Apple Watch Ultra 2'), 'apple watch ultra 2');
  assert.equal(trouverModele('Apple Watch SE 2ème génération'), 'apple watch se 2');
  assert.equal(trouverModele('Samsung Galaxy S21'), null);
});

console.log('Analyse d’annonces');
await test('iPhone 13 écran cassé à 70 € => excellent', () => {
  const a = analyser({ titre: 'iPhone 13 128Go écran cassé', description: 'Vendu en l’état, il s’allume.', prix: 70 });
  const m = infosModele('iphone 13');
  assert.equal(a.cle, 'iphone 13');
  assert.deepEqual(a.pannes, ['ecran']);
  assert.equal(a.reparation, m.reparations.ecran);
  assert.equal(a.ratio, m.revente / (70 + m.reparations.ecran));
  assert.equal(a.verdict.niveau, 'top');
});
await test('même appareil trop cher => pas assez rentable', () => {
  const a = analyser({ titre: 'iPhone 13 écran cassé', prix: 250 });
  assert.equal(a.verdict.niveau, 'faible');
});
await test('dos cassé + écran ok => seulement la vitre arrière', () => {
  const a = analyser({ titre: 'iPhone 12', description: 'Écran parfait mais dos cassé', prix: 80 });
  assert.deepEqual(a.pannes, ['vitre_arriere']);
});
await test('écran ok + batterie cassée => pas de panne écran', () => {
  const a = analyser({ titre: 'iPhone 12', description: 'Écran ok mais batterie HS', prix: 80 });
  assert.deepEqual(a.pannes, ['batterie']);
});
await test('santé batterie < 80 % => batterie', () => {
  const a = analyser({ titre: 'iPhone 12', description: 'Santé batterie 72%', prix: 150 });
  assert.deepEqual(a.pannes, ['batterie']);
});
await test('iCloud verrouillé => bloquant', () => {
  const a = analyser({ titre: 'iPhone 12 verrouillé iCloud', prix: 60 });
  assert.equal(a.bloquant, true);
  assert.equal(a.verdict.niveau, 'bloquant');
});
await test('"déverrouillé, sans iCloud" => pas bloquant', () => {
  const a = analyser({ titre: 'iPhone 12 déverrouillé sans iCloud', prix: 60 });
  assert.equal(a.bloquant, false);
  assert.equal(a.alertes.length, 0);
});
await test('signaux : Face ID HS, liquide, arnaque', () => {
  assert.ok(detecterAlertes('iphone 13 face id hs').alertes.some((x) => x.includes('Face ID')));
  assert.ok(detecterAlertes('iphone tombé dans l eau').alertes.some((x) => x.includes('liquide')));
  assert.ok(detecterAlertes('contactez moi sur whatsapp').alertes.some((x) => x.includes('arnaque')));
});
await test('iPad : pas de vitre arrière chiffrée', () => {
  const a = analyser({ titre: 'iPad 9 dos cassé', prix: 100 });
  assert.deepEqual(a.pannesIgnorees, ['vitre_arriere']);
});
await test('modèle inconnu', () => {
  const a = analyser({ titre: 'Pixel 8 écran cassé', prix: 50 });
  assert.equal(a.reconnu, false);
});

console.log('Message au vendeur');
await test('offre crédible ajoutée, sinon non', () => {
  const a = analyser({ titre: 'iPhone 13 écran cassé', prix: 100 });
  const offre = offreSuggeree(a);
  assert.ok(offre && offre < 100 && offre >= 70, `offre = ${offre}`);
  assert.ok(buildSellerMessage(a).includes(`${offre} €`));
  const top = analyser({ titre: 'iPhone 13 écran cassé', prix: 60 });
  assert.equal(offreSuggeree(top), null);
  assert.ok(buildSellerMessage(top).includes('écran'));
});

console.log('Signature Discord et points d’entrée');
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const cleHex = Buffer.from(publicKey.export({ format: 'jwk' }).x, 'base64url').toString('hex');
process.env.DISCORD_PUBLIC_KEY = cleHex;

const signer = (corps, ts = String(Date.now())) => ({
  'x-signature-ed25519': sign(null, Buffer.from(ts + corps), privateKey).toString('hex'),
  'x-signature-timestamp': ts,
});
const appeler = async (handler, corps, entetes) =>
  handler.fetch(new Request('https://exemple.vercel.app/api/x', { method: 'POST', headers: entetes, body: corps }));

await test('signature valide / falsifiée', () => {
  const corps = '{"type":1}';
  const h = signer(corps);
  assert.equal(
    verifyDiscordSignature({ publicKeyHex: cleHex, signatureHex: h['x-signature-ed25519'], timestamp: h['x-signature-timestamp'], rawBody: corps }),
    true
  );
  assert.equal(
    verifyDiscordSignature({ publicKeyHex: cleHex, signatureHex: h['x-signature-ed25519'], timestamp: h['x-signature-timestamp'], rawBody: corps + ' ' }),
    false
  );
});

const interactions = (await import('../api/interactions.js')).default;
await test('PING => PONG ; mauvaise signature => 401', async () => {
  const corps = JSON.stringify({ type: 1 });
  const ok = await appeler(interactions, corps, signer(corps));
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { type: 1 });
  const ko = await appeler(interactions, corps, { ...signer(corps), 'x-signature-timestamp': '123' });
  assert.equal(ko.status, 401);
});
await test('autocomplétion du modèle', async () => {
  const corps = JSON.stringify({ type: 4, data: { name: 'marge', options: [{ name: 'modele', type: 3, value: 'ipad air', focused: true }] } });
  const res = await (await appeler(interactions, corps, signer(corps))).json();
  assert.equal(res.type, 8);
  assert.deepEqual(res.data.choices.map((c) => c.value), ['ipad air 4', 'ipad air 5']);
});
await test('/marge et /prix', async () => {
  const marge = JSON.stringify({ type: 2, data: { name: 'marge', options: [
    { name: 'modele', type: 3, value: 'iphone 13' }, { name: 'prix', type: 4, value: 70 }, { name: 'panne', type: 3, value: 'ecran' }] } });
  const r1 = await (await appeler(interactions, marge, signer(marge))).json();
  assert.equal(r1.type, 4);
  assert.match(r1.data.embeds[0].title, /iPhone 13 acheté 70 €/);
  const prix = JSON.stringify({ type: 2, data: { name: 'prix', options: [{ name: 'modele', type: 3, value: 'iPhone 14 Pro' }] } });
  const r2 = await (await appeler(interactions, prix, signer(prix))).json();
  assert.match(r2.data.embeds[0].title, /iPhone 14 Pro/);
  const inconnu = JSON.stringify({ type: 2, data: { name: 'marge', options: [{ name: 'modele', type: 3, value: 'nokia 3310' }, { name: 'prix', type: 4, value: 5 }] } });
  const r3 = await (await appeler(interactions, inconnu, signer(inconnu))).json();
  assert.equal(r3.data.flags, 64);
});

const ingest = (await import('../api/ingest.js')).default;
await test('/api/ingest : secret requis, simulation sans envoi', async () => {
  const items = [
    { title: 'iPhone 13 128Go écran cassé', price: 70, url: 'https://www.leboncoin.fr/ad/telephonie/2812345678', description: 'S’allume, écran fissuré' },
    { title: 'iPhone 12 verrouillé iCloud', price: '60 €', url: 'https://www.leboncoin.fr/ad/telephonie/2899999999' },
  ];
  const sans = await appeler(ingest, JSON.stringify({ items }), {});
  assert.equal(sans.status, 401);
  const res = await appeler(ingest, JSON.stringify({ items, dryRun: true }), { 'x-ingest-secret': 'secret-de-test' });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.recus, 2);
  assert.equal(data.resultats[0].decision, 'alerte');
  assert.equal(data.resultats[1].decision, 'ignore');
  assert.equal(data.resultats[1].prix, 60, 'prix donné en texte');
  assert.ok(data.resultats.every((r) => r.envoye === false));
});

// ---------------------------------------------------------------------------
console.log('MacBook et PC portables');
const { detecterPannes, detecterStockage } = await import('../lib/analyse.js');
const { estimerPC } = await import('../lib/pc.js');
const { traiterItems } = await import('../lib/pipeline.js');
const prixData = (await import('../data/prices.js')).default;

await test('MacBook : puce et année reconnues malgré la taille intercalée', () => {
  assert.equal(trouverModele('MacBook Air 13" 2017 8Go'), 'macbook air 2017');
  assert.equal(trouverModele('MacBook Air M1 2020'), 'macbook air m1');
  assert.equal(trouverModele('MacBook Air 2022'), 'macbook air m2');
  assert.equal(trouverModele('MacBookPro 2019 i7'), 'macbook pro 2019');
  assert.equal(trouverModele('MacBook Pro 14 M3'), 'macbook pro m3');
  assert.equal(trouverModele('MacBook'), null);
});
await test('MacBook : stockage lu sans confondre avec la RAM', () => {
  assert.equal(detecterStockage('MacBook Pro 16 Go RAM 512 Go SSD', prixData.stockageMac), 512);
  const a = analyser({ titre: 'MacBook Pro 2018 13 pouces 512Go', description: 'Clavier avec touches manquantes, écran ok, sans chargeur', prix: 95 });
  assert.deepEqual(a.pannes, ['clavier', 'chargeur']);
  assert.equal(a.stockage, 512);
  assert.equal(a.reparation, infosModele('macbook pro 2018').reparations.clavier + infosModele('macbook pro 2018').reparations.chargeur);
});
await test('pannes d’ordinateur : pas de faux positif entre organes voisins', () => {
  assert.deepEqual(detecterPannes('Écran ok, clavier HS, batterie neuve', 'pc'), ['clavier']);
  assert.deepEqual(detecterPannes('SSD 1To écran HS', 'pc'), ['ecran']);
  assert.deepEqual(detecterPannes('Clavier cassé, écran ok', 'macbook'), ['clavier']);
  assert.deepEqual(detecterPannes('charnière cassée, sans disque dur', 'pc').sort(), ['charniere', 'disque']);
  assert.deepEqual(detecterPannes('Sans chargeur', 'iphone'), [], 'pas de panne « chargeur » pour un téléphone');
});
await test('verrouillages : iCloud / firmware / BIOS bloquent, un mot de passe Windows oublié non', () => {
  assert.equal(analyser({ titre: 'MacBook Air 2022', description: 'Verrouillé iCloud', prix: 80 }).bloquant, true);
  assert.equal(analyser({ titre: 'MacBook Air 2019', description: 'Mot de passe firmware oublié', prix: 80 }).bloquant, true);
  assert.equal(analyser({ titre: 'Portable Lenovo i5 10eme generation', description: 'bios verrouillé par mot de passe', prix: 60 }).bloquant, true);
  const w = analyser({ titre: 'HP Pavilion i3-1005G1', description: 'Mot de passe Windows oublié, à réinstaller', prix: 70 });
  assert.equal(w.bloquant, false);
  assert.ok(w.alertes.some((x) => x.includes('Mot de passe de session')));
  assert.equal(analyser({ titre: 'iPhone 12', description: 'code oublié', prix: 80 }).bloquant, true);
  assert.equal(analyser({ titre: 'PC portable i5 8250u', description: 'sans mot de passe bios', prix: 80 }).bloquant, false);
});
await test('PC portable : valeur estimée d’après le processeur, la RAM et le SSD', () => {
  const a = estimerPC(normalise('PC portable Asus VivoBook i5-8250U 8Go RAM 256Go SSD'));
  assert.equal(a.revente, 190);
  assert.equal(a.nom, 'PC portable Asus');
  assert.equal(a.config, 'Core i5 8e gén. · 8 Go RAM · SSD 256 Go');
  assert.equal(a.complet, true);
  assert.equal(estimerPC(normalise('Lenovo ThinkPad T480 Core i7 8650U 16 Go RAM SSD 512 Go')).revente, 315);
  assert.equal(estimerPC(normalise('HP Pavilion i3-1005G1')).nom, 'PC portable HP');
  assert.equal(estimerPC(normalise('Acer Nitro 5 GTX 1650 i5 9300H 8Go SSD 512')).config.includes('8 Go RAM'), true);
  assert.equal(estimerPC(normalise('PC de bureau tour i5 8400 8go ssd 256')), null);
  assert.equal(estimerPC(normalise('Ordinateur portable Dell Latitude')), null, 'sans processeur on ne chiffre pas');
});
await test('PC portable sans processeur lisible => « à vérifier » avec une indication', () => {
  const a = analyser({ titre: 'PC portable HP', description: 'Écran ok, clavier HS', prix: 50 });
  assert.equal(a.reconnu, false);
  assert.equal(a.indice, 'pc-sans-cpu');
  assert.equal(analyser({ titre: 'Samsung Galaxy S21', prix: 50 }).indice, null);
});
await test('PC portable : annonce chiffrée, marquée approximative, message vendeur adapté', () => {
  const a = analyser({ titre: 'PC portable Asus i5-8250U 8Go RAM 256Go SSD', description: 'Écran fissuré, sinon fonctionne bien', prix: 60 });
  assert.equal(a.famille, 'pc');
  assert.deepEqual(a.pannes, ['ecran']);
  assert.equal(a.reparation, 60);
  assert.equal(a.sourceRevente, 'estimation');
  assert.ok(a.alertes.some((x) => x.includes('approximatif')));
  const msg = buildSellerMessage(a);
  assert.ok(msg.includes('Votre PC portable Asus'));
  assert.ok(msg.includes('BIOS'));
});
await test('appareil mort ou vendu pour pièces => « Risqué », jamais « Excellent »', () => {
  const a = analyser({ titre: 'Macbook pro 2015 15 pouces', description: 'Ne s’allume pas, vendu pour pièces', prix: 60 });
  assert.ok(a.ratio >= 4);
  assert.equal(a.verdict.niveau, 'risque');
  assert.ok(a.alertes.some((x) => x.includes('pièces')));
});
await test('budget : 100 € par défaut, BUDGET_MAX_ORDI pour les ordinateurs', async () => {
  const items = [
    { id: '1', title: 'MacBook Air 2017 écran cassé', price: 140, description: '' },
    { id: '2', title: 'iPhone 13 écran cassé', price: 140, description: '' },
    { id: '3', title: 'iPhone 13 écran cassé', price: 90, description: '' },
  ];
  const titres = async () => (await traiterItems(items, { simulation: true })).map((r) => `${r.titre}|${r.prix}`);
  assert.deepEqual(await titres(), ['iPhone 13 écran cassé|90']);
  process.env.BUDGET_MAX_ORDI = '150';
  assert.deepEqual(await titres(), ['MacBook Air 2017 écran cassé|140', 'iPhone 13 écran cassé|90']);
  delete process.env.BUDGET_MAX_ORDI;
});
await test('/marge : MacBook, et PC portable décrit avec sa config', async () => {
  const cmd = (modele, prix, panne) =>
    JSON.stringify({ type: 2, data: { name: 'marge', options: [
      { name: 'modele', type: 3, value: modele }, { name: 'prix', type: 4, value: prix }, ...(panne ? [{ name: 'panne', type: 3, value: panne }] : [])] } });
  const mac = cmd('macbook air m1', 100, 'batterie');
  const r1 = await (await appeler(interactions, mac, signer(mac))).json();
  assert.match(r1.data.embeds[0].title, /MacBook Air M1 acheté 100 €/);
  const pc = cmd('pc portable i5 8250u 8go ssd 256', 60, 'ecran');
  const r2 = await (await appeler(interactions, pc, signer(pc))).json();
  assert.match(r2.data.embeds[0].title, /PC portable acheté 60 €/);
  assert.ok(JSON.stringify(r2.data.embeds[0].fields).includes('Core i5 8e gén.'));
  const inconnu = cmd('pc portable hp', 60);
  assert.equal((await (await appeler(interactions, inconnu, signer(inconnu))).json()).data.flags, 64);
});

// ---------------------------------------------------------------------------
console.log('Surveillance directe de Leboncoin (réseau simulé)');
const { extraireAnnonces, versItem } = await import('../lib/leboncoin.js');
const { medianeMarche } = await import('../lib/revente.js');
const scan = (await import('../api/scan.js')).default;

const nextData = (ads) =>
  `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: { searchData: { ads } } } })}</script></html>`;
const annonce = (id, subject, prix, body = '') => ({
  list_id: id,
  subject,
  body,
  price: [prix],
  url: `https://www.leboncoin.fr/ad/telephonie/${id}`,
  images: {
    urls: [1, 2, 3, 4, 5].map((i) => `https://img.leboncoin.fr/${id}-${i}.jpg`),
    thumb_url: `https://img.leboncoin.fr/${id}-t.jpg`,
  },
});

const BUDGET_HTML = nextData([
  annonce(2812345678, 'iPhone 13 128Go écran cassé', 70, "S'allume, écran fissuré"),
  annonce(2899999999, 'iPhone 12 verrouillé iCloud', 60),
  annonce(2877777777, 'iPhone 14 écran cassé', 150),
]);
const REF_HTML = nextData([
  ...[300, 310, 320, 330, 340, 350, 360, 370].map((p, i) => annonce(2700000000 + i, 'iPhone 13 128Go', p)),
  annonce(2700000100, 'iPhone 13 écran cassé', 150),
]);

await test('lecture du JSON de la page, 4 photos maximum', () => {
  const ads = extraireAnnonces(BUDGET_HTML);
  assert.equal(ads.length, 3);
  const item = versItem(ads[0]);
  assert.equal(item.id, '2812345678');
  assert.equal(item.price, 70);
  assert.equal(item.images.length, 4);
  assert.equal(extraireAnnonces('<html>rien</html>'), null);
});

await test('médiane du marché : ignore les annonces cassées, exige 6 exemples', () => {
  const items = extraireAnnonces(REF_HTML).map(versItem);
  assert.deepEqual(medianeMarche(items, 'iphone 13'), { n: 8, valeur: Math.round(335 * 0.9) });
  assert.equal(medianeMarche(items.slice(0, 4), 'iphone 13').valeur, null);
});

Object.assign(process.env, {
  LBC_SEARCH_URLS: 'https://www.leboncoin.fr/recherche?category=17&price=min-100&sort=time&order=desc',
  UPSTASH_REDIS_REST_URL: 'https://redis.test',
  UPSTASH_REDIS_REST_TOKEN: 't',
  DISCORD_BOT_TOKEN: 'tok',
  DISCORD_CHANNEL_ID: '123',
});
const memoire = new Map();
const appels = { discord: [], lbc: [] };
let reponseLbc = (u) => new Response(u.includes('text=iphone%2013') ? REF_HTML : BUDGET_HTML, { status: 200 });
globalThis.fetch = async (input, init = {}) => {
  const u = String(input);
  if (u.startsWith('https://redis.test')) {
    const [cmd, cle, val, ...reste] = JSON.parse(init.body);
    if (cmd === 'GET') return Response.json({ result: memoire.get(cle) ?? null });
    if (reste.includes('NX') && memoire.has(cle)) return Response.json({ result: null });
    memoire.set(cle, val);
    return Response.json({ result: 'OK' });
  }
  if (u.startsWith('https://discord.com/api/v10/channels/')) {
    appels.discord.push(JSON.parse(init.body));
    return Response.json({ id: '1' });
  }
  if (u.startsWith('https://www.leboncoin.fr/')) {
    appels.lbc.push(u);
    return reponseLbc(u);
  }
  throw new Error(`fetch inattendu : ${u}`);
};
const lancerScan = async (query = '') => {
  const res = await scan.fetch(new Request(`https://exemple.vercel.app/api/scan?secret=secret-de-test${query}`));
  return { status: res.status, data: await res.json() };
};

await test('simulation : revente du marché, budget respecté, rien d’envoyé', async () => {
  memoire.clear();
  const { status, data } = await lancerScan('&dry=1');
  assert.equal(status, 200);
  assert.equal(appels.discord.length, 0);
  const iphone13 = data.resultats.find((r) => r.titre.includes('iPhone 13'));
  assert.equal(iphone13.sourceRevente, 'marché');
  assert.equal(iphone13.revente, Math.round(335 * 0.9));
  assert.equal(iphone13.decision, 'alerte');
  assert.ok(!data.resultats.some((r) => r.titre.includes('iPhone 14')), 'hors budget (150 €)');
});

await test('passage réel : alerte Discord avec galerie de 4 photos, puis plus de doublon', async () => {
  appels.lbc.length = 0;
  const { data } = await lancerScan();
  assert.equal(data.envoyees, 1);
  assert.equal(appels.lbc.length, 1, 'la revente marché vient du cache : pas de nouvelle lecture');
  const [msg] = appels.discord;
  assert.equal(msg.embeds.length, 4);
  assert.ok(msg.embeds[0].image.url.endsWith('-1.jpg'));
  assert.ok(msg.embeds.slice(1).every((e) => e.url === msg.embeds[0].url && e.image));
  assert.ok(JSON.stringify(msg.embeds[0].fields).includes('marché, 8 annonces'));
  assert.ok(JSON.stringify(msg.embeds[0].fields).includes('Votre iPhone 13'));
  const { data: second } = await lancerScan();
  assert.equal(second.envoyees, 0);
  assert.ok(second.resultats.some((r) => r.decision === 'deja_vu'));
  assert.equal(appels.discord.length, 1);
});

await test('baseline : marque l’existant sans rien envoyer', async () => {
  memoire.clear();
  appels.discord.length = 0;
  const { data } = await lancerScan('&baseline=1');
  assert.equal(data.marquees, 3);
  const { data: apres } = await lancerScan();
  assert.equal(apres.envoyees, 0);
  assert.equal(appels.discord.length, 0);
});

await test('blocage Leboncoin : signalé une seule fois par heure, sans contournement', async () => {
  memoire.clear();
  appels.discord.length = 0;
  appels.lbc.length = 0;
  reponseLbc = () => new Response('<html>captcha</html>', { status: 403 });
  const { data } = await lancerScan();
  assert.equal(data.recherches[0].bloque, true);
  assert.equal(appels.lbc.length, 1, 'une seule tentative, pas d’insistance');
  assert.equal(appels.discord.length, 1);
  assert.ok(appels.discord[0].content.includes('bloque'));
  await lancerScan();
  assert.equal(appels.discord.length, 1);
});

await test('sans Redis, un passage réel est refusé (simulation permise)', async () => {
  const sauvegarde = process.env.UPSTASH_REDIS_REST_URL;
  delete process.env.UPSTASH_REDIS_REST_URL;
  assert.equal((await lancerScan()).status, 400);
  assert.equal((await lancerScan('&dry=1')).status, 200);
  process.env.UPSTASH_REDIS_REST_URL = sauvegarde;
});

await test('secret manquant => 401', async () => {
  const res = await scan.fetch(new Request('https://exemple.vercel.app/api/scan'));
  assert.equal(res.status, 401);
});

console.log(`\n${process.exitCode ? 'ÉCHEC' : 'OK'} — ${n} tests passés`);
