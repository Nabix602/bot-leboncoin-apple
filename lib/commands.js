// Définition des commandes slash (enregistrées auprès de Discord via /api/register).
export const COMMANDES = [
  {
    name: 'marge',
    description: 'Calcule la marge d’un achat à réparer',
    options: [
      { type: 3, name: 'modele', description: 'Ex : iphone 13, macbook air m1, ou « pc portable i5 8250u 8go ssd 256 »', required: true, autocomplete: true },
      { type: 4, name: 'prix', description: 'Prix d’achat en €', required: true, min_value: 0 },
      {
        type: 3,
        name: 'panne',
        description: 'Réparation à prévoir',
        required: false,
        choices: [
          { name: 'Aucune (appareil fonctionnel)', value: 'aucune' },
          { name: 'Écran', value: 'ecran' },
          { name: 'Vitre arrière', value: 'vitre_arriere' },
          { name: 'Batterie', value: 'batterie' },
          { name: 'Écran + vitre arrière', value: 'ecran,vitre_arriere' },
          { name: 'Écran + batterie', value: 'ecran,batterie' },
          { name: 'Clavier (ordinateur)', value: 'clavier' },
          { name: 'Chargeur manquant (ordinateur)', value: 'chargeur' },
        ],
      },
    ],
  },
  {
    name: 'prix',
    description: 'Fiche prix d’un modèle : revente, pièces, prix d’achat maximum',
    options: [{ type: 3, name: 'modele', description: 'Ex : ipad air 5', required: true, autocomplete: true }],
  },
  { name: 'aide', description: 'Comment utiliser le bot' },
  {
    name: 'config',
    description: 'Régler le bot (réservé aux admins du serveur)',
    default_member_permissions: '32', // « Gérer le serveur » : Discord cache la commande aux autres
    dm_permission: false,
    options: [
      { type: 1, name: 'voir', description: 'Afficher les réglages actuels' },
      {
        type: 1,
        name: 'salon',
        description: 'Choisir le salon des alertes',
        options: [{ type: 7, name: 'salon', description: 'Salon où envoyer les alertes', required: true, channel_types: [0, 5] }],
      },
      {
        type: 1,
        name: 'budget',
        description: 'Budget d’achat maximum',
        options: [
          { type: 4, name: 'montant', description: 'En euros (iPhone, iPad, Apple Watch)', required: true, min_value: 10, max_value: 5000 },
          { type: 4, name: 'ordi', description: 'Budget MacBook / PC portables (optionnel)', min_value: 10, max_value: 5000 },
        ],
      },
      {
        type: 1,
        name: 'ratio',
        description: 'Objectif de rentabilité',
        options: [
          { type: 10, name: 'objectif', description: 'Ex : 2 pour ×2', required: true, min_value: 1.1, max_value: 10 },
          { type: 10, name: 'alerte', description: 'Seuil d’alerte (optionnel)', min_value: 1.1, max_value: 10 },
        ],
      },
      {
        type: 1,
        name: 'recherche_ajouter',
        description: 'Ajouter une recherche Leboncoin à surveiller',
        options: [{ type: 3, name: 'url', description: 'Adresse de la page de recherche leboncoin.fr', required: true }],
      },
      {
        type: 1,
        name: 'recherche_retirer',
        description: 'Retirer une recherche (numéro affiché par /config voir)',
        options: [{ type: 4, name: 'numero', description: 'Numéro de la recherche', required: true, min_value: 1, max_value: 6 }],
      },
      { type: 1, name: 'reinitialiser', description: 'Revenir aux réglages de Vercel' },
    ],
  },
];
