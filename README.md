# Bot Discord — annonces Leboncoin à réparer et revendre

Le bot consulte tes **recherches Leboncoin** (sans compte, sans e-mail), lit les descriptions, repère la panne,
calcule ta marge (revente − achat − pièces) et poste sur ton serveur Discord les bonnes affaires, **avec jusqu'à 4 photos**
et un **message prêt à copier** pour le vendeur.

Appareils : **iPhone, iPad, Apple Watch, MacBook, PC portables**. Budget par défaut : **100 €** maximum.

```
cron-job.org (toutes les 5 min) → /api/scan (Vercel) → lit tes recherches Leboncoin → calcule → salon Discord
Discord /marge /prix /aide ────→ /api/interactions (Vercel)
```

Ce que le bot **ne fait pas** : il n'écrit pas aux vendeurs, ne réserve rien et ne se connecte à aucun compte
(ce serait contraire aux conditions de Leboncoin et ferait bloquer ton compte). C'est toi qui envoies le message, en 10 secondes.

> ⚠️ **Point faible à connaître : Leboncoin bloque beaucoup les robots**, surtout depuis un hébergeur comme Vercel.
> Je n'ai pas pu tester contre le vrai site. Le bot fait **une seule tentative** par recherche, ne cherche **pas** à contourner
> la protection, et te prévient dans Discord (une fois par heure) s'il est bloqué. Fais l'étape 5 (test) avant de compter dessus.

---

## 1. Discord (≈ 5 min)

1. [Portail développeur](https://discord.com/developers/applications) → ton application → **General Information** :
   copie **Application ID** et **Public Key**.
2. Onglet **Bot** → *Reset Token* → copie le token. **Ne le partage à personne** (ni dans un chat, ni sur GitHub).
3. Dans Discord : *Paramètres → Avancé → Mode développeur*, puis clic droit sur le salon d'alertes →
   **Copier l'identifiant du salon**. Fais pareil avec ton serveur (optionnel : les commandes apparaissent tout de suite).
4. **OAuth2 → URL Generator** : coche `bot` et `applications.commands`, permissions *View Channel*, *Send Messages*,
   *Embed Links*. Ouvre l'URL générée pour inviter le bot sur ton serveur.

## 2. Déploiement Vercel

Dans ce dossier : `npx vercel` (première fois), puis `npx vercel --prod`
(ou mets le dossier sur GitHub et importe-le sur vercel.com).

**Mémoire anti-doublons (obligatoire) :** Vercel → ton projet → *Storage* → ajoute **Upstash Redis** (gratuit).
Les variables sont ajoutées toutes seules. Sans lui, le bot ne tourne qu'en simulation.

Dans **Settings → Environment Variables**, ajoute (voir `.env.example`) :

| Variable | Valeur |
|---|---|
| `DISCORD_APP_ID` | Application ID |
| `DISCORD_PUBLIC_KEY` | Public Key |
| `DISCORD_BOT_TOKEN` | token du bot |
| `DISCORD_CHANNEL_ID` | identifiant du salon d'alertes |
| `DISCORD_GUILD_ID` | (optionnel) identifiant du serveur |
| `DISCORD_WEBHOOK_URL` | (optionnel) webhook du salon d'alertes : à la place de `DISCORD_CHANNEL_ID`, il impose le salon. Discord : paramètres du salon → Intégrations → Webhooks → Nouveau webhook → copier l'URL. Traite-la comme un secret. |
| `INGEST_SECRET` | une longue chaîne aléatoire que tu inventes |
| `LBC_SEARCH_URLS` | tes recherches Leboncoin, une adresse par ligne, 6 maximum (voir ci-dessous) |
| `BUDGET_MAX` | `100` (par défaut) |
| `BUDGET_MAX_ORDI` | (optionnel) budget des MacBook / PC portables si différent |

Puis **redéploie** (`npx vercel --prod`) pour que les variables soient prises en compte.

**Tes recherches :** sur leboncoin.fr, fais une recherche (par exemple « iphone »), règle *prix max 100 €*, *Particuliers*,
tri *Plus récentes*, puis **copie l'adresse de la page**. Une recherche par type d'appareil marche bien :
`iphone`, `ipad`, `apple watch`, `macbook`, `pc portable` (un exemple est dans `.env.example`).

## 3. Relier Discord au bot

1. Portail développeur → **General Information → Interactions Endpoint URL** =
   `https://ton-projet.vercel.app/api/interactions` → *Save*. Discord envoie un test : s'il échoue, vérifie `DISCORD_PUBLIC_KEY` et le redéploiement.
2. Ouvre une fois dans ton navigateur :
   `https://ton-projet.vercel.app/api/register?secret=TON_INGEST_SECRET`
   → tu dois voir `"ok": true` avec `marge`, `prix`, `aide`.
3. Dans Discord, tape `/marge` : ça marche.

## 4. Test de la lecture de Leboncoin (simulation, rien n'est envoyé)

Ouvre :

`https://ton-projet.vercel.app/api/scan?secret=TON_INGEST_SECRET&dry=1`

- `"recherches": [{"annonces": 35}, …]` → **Leboncoin répond**, le bot lit les annonces. 🎉
  Regarde `resultats` : modèle reconnu, panne, revente, ratio et décision pour chaque annonce.
- `"bloque": true` → Leboncoin refuse les requêtes de Vercel. Le bot ne contourne pas ; dis-moi, on verra une autre approche.

## 5. Démarrage et déclenchement toutes les 5 minutes

1. **Une seule fois**, marque les annonces actuelles comme déjà vues (sinon tu reçois tout d'un coup) :
   `https://ton-projet.vercel.app/api/scan?secret=TON_INGEST_SECRET&baseline=1`
2. Les tâches planifiées gratuites de Vercel sont limitées (une par jour, à ma connaissance) : utilise un service externe gratuit,
   par exemple [cron-job.org](https://cron-job.org). Crée une tâche **toutes les 5 minutes** qui appelle
   `https://ton-projet.vercel.app/api/scan` avec l'en-tête `x-ingest-secret: TON_INGEST_SECRET`
   (ou, à défaut, l'adresse avec `?secret=…`).
3. Pour recevoir les notifications sur ton téléphone : Discord → salon d'alertes → notifications → *Tous les messages*.

À chaque passage, au plus 10 alertes partent (le reste au passage suivant).

---

## Comment le bot calcule

- **Ratio** = revente estimée ÷ (prix d'achat + pièces + frais). Objectif par défaut : **×2** (`RATIO_CIBLE`).
- Alerte à partir de ×1,8 (`RATIO_ALERTE`) : 🔥 objectif atteint, 👍 intéressant, ⚠️ **risqué** (voir plus bas).
- **Prix max** = prix d'achat à ne pas dépasser pour atteindre l'objectif.
- **Revente** : pour iPhone, iPad, Apple Watch et MacBook, médiane des annonces du même modèle en bon état sur Leboncoin
  (réduite de 10 % pour tenir compte de la négociation, `COEF_PRIX_VENTE`), gardée 24 h ; sinon le tableau `data/prices.js`.
- **Pannes lues dans la description** :
  - iPhone / iPad / Watch : écran, vitre arrière, batterie (ou santé batterie < 80 %), stockage.
  - MacBook / PC : écran, batterie, clavier, charnière, chargeur manquant, stockage absent ou HS.
- **MacBook** : reconnus par la puce (M1…M3) ou l'année. Le tableau suppose un 13" de 256 Go, ajuste pour un 15–16" ou 16 Go de RAM.
- **PC portables (toutes marques)** : pas de liste de modèles, la valeur est **estimée d'après le processeur, la RAM, le SSD et la carte graphique
  lus dans l'annonce**. C'est **approximatif**, et ça le dit dans chaque alerte. Sans processeur lisible, le bot n'invente rien :
  il envoie « ❓ à vérifier » pour que tu demandes la config.
- **Annonces écartées** : appareil verrouillé (iCloud, MDM, blacklist, mot de passe BIOS / firmware, code oublié sur téléphone), au-dessus du budget.
- **Annonces marquées ⚠️ risqué** (jamais présentées comme un bon plan sûr) : ne s'allume pas / carte mère, liquide, vendu pour pièces,
  Face ID HS, signaux d'arnaque (WhatsApp, paiement hors Leboncoin), prix anormalement bas.

## Réglages utiles

Toutes les valeurs se règlent dans `.env.example` / les variables Vercel, et les prix dans `data/prices.js`.

- **Les prix de `data/prices.js` sont des estimations de départ, pas des données de marché.** Ajuste la revente
  (regarde les annonces réellement vendues) et le coût des pièces avant de te fier aux verdicts.
- À 100 €, tu verras surtout des iPhone 11–12, des iPad 9, des Apple Watch et des vieux MacBook ou PC, souvent à pièces :
  monte `BUDGET_MAX_ORDI` (par exemple 200) si tu veux voir plus d'ordinateurs.

## Commandes Discord

- `/marge modele prix panne` → ta marge sur un achat (modèles de la liste ; pour un PC portable, décris sa config :
  `pc portable i5 8250u 8go ssd 256`).
- `/prix modele` → revente, coût des pièces et **prix d'achat maximum** pour atteindre ton objectif.
- `/aide`.

## Régler le bot depuis Discord : `/config` (admins du serveur)

Après chaque mise à jour du code, rouvre `…/api/register?secret=…` pour enregistrer les nouvelles commandes. `/config` demande la mémoire Redis (étape 2).

- `/config voir` : affiche les réglages actuels.
- `/config salon` : choisit le salon des alertes (le bot y envoie un message de test).
- `/config budget montant ordi` : budget d'achat max (et celui des MacBook / PC portables).
- `/config ratio objectif alerte` : objectif de rentabilité et seuil d'alerte.
- `/config recherche_ajouter url` et `/config recherche_retirer numero` : gère les recherches Leboncoin (6 max).
- `/config reinitialiser` : revient aux réglages de Vercel.

Ces réglages passent avant les variables de Vercel. Seules les variables secrètes (token, clés) restent dans Vercel.

## Tester sans Leboncoin

```bash
curl -X POST https://ton-projet.vercel.app/api/ingest \
  -H "x-ingest-secret: TON_INGEST_SECRET" -H "content-type: application/json" \
  -d '{"dryRun":true,"items":[{"title":"MacBook Air 2018 128Go","price":70,"description":"Clavier HS, sans chargeur"}]}'
```

Tests automatiques du code : `npm test` (aucune dépendance à installer).
