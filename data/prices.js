// =====================================================================
//  TABLE DE PRIX — À AJUSTER PAR TOI
//
//  Ces chiffres sont des ESTIMATIONS INDICATIVES, pas des données de marché.
//  Mets à jour :
//   - "revente"  : prix auquel tu revends l'appareil réparé, en bon état,
//                  stockage de référence 128 Go (iPhone/iPad) ou taille standard (Watch).
//                  Regarde les annonces VENDUES / réelles sur Leboncoin, Back Market, eBay.
//   - réparations : coût des PIÈCES seulement (ta main-d'œuvre est gratuite).
//
//  Pour ajouter un modèle : copie une ligne et change le nom (en minuscules).
//  "alias" = autres façons d'écrire le même modèle dans les annonces.
// =====================================================================

const iphone = (revente, ecran, vitre_arriere, batterie, alias = []) => ({
  famille: 'iphone',
  revente,
  alias,
  reparations: { ecran, vitre_arriere, batterie },
});

// Les iPad ont un dos en aluminium : pas de vitre arrière.
const ipad = (revente, ecran, batterie, alias = []) => ({
  famille: 'ipad',
  revente,
  alias,
  reparations: { ecran, batterie },
});

const watch = (revente, ecran, vitre_arriere, batterie, alias = []) => ({
  famille: 'watch',
  revente,
  alias,
  reparations: { ecran, vitre_arriere, batterie },
});

// MacBook : prix de revente pour un 13" avec 256 Go. Réparations = pièces seulement.
// (Le clavier d'un MacBook est vendu avec la coque du dessus, d'où le coût élevé.)
const macbook = (revente, ecran, batterie, clavier, alias = []) => ({
  famille: 'macbook',
  revente,
  alias,
  reparations: { ecran, batterie, clavier, chargeur: 30, charniere: 35 },
});

export default {
  // Coefficient appliqué à la revente selon le stockage détecté (référence = 128 Go)
  stockage: { 32: 0.8, 64: 0.9, 128: 1, 256: 1.08, 512: 1.18, 1024: 1.3, 2048: 1.5 },
  // Idem pour les MacBook (référence = 256 Go)
  stockageMac: { 128: 0.85, 256: 1, 512: 1.15, 1024: 1.35, 2048: 1.6 },

  // ----------------- PC portables (toutes marques) -----------------
  // Pas de liste de modèles : la valeur est estimée d'après le processeur, la RAM, le stockage et la carte
  // graphique lus dans l'annonce. C'est APPROXIMATIF : le bot le précise dans chaque alerte.
  pc: {
    // Valeur d'un PC avec le processeur de la génération de référence, 8 Go de RAM et un SSD de 256 Go
    base: { entry: 70, i3: 130, i5: 190, i7: 250, i9: 350 },
    genRef: 8, // génération Intel de référence (≈ 2018) ; Ryzen converti : série 3000 ≈ gén. 9, 5000 ≈ 11, 7000 ≈ 13
    pasParGen: 0.08, // +8 % par génération plus récente, -8 % par génération plus ancienne
    ram: { 4: -35, 8: 0, 12: 20, 16: 40, 32: 70, 64: 100 },
    ssd: { hdd: -35, petit: -20, moyen: 0, grand: 25, tresGrand: 50 }, // HDD seul / ≤128 Go / 256 Go / ≥512 Go / ≥1 To
    // Bonus carte graphique dédiée (numéro du modèle GTX / RTX → euros)
    gpu: {
      1050: 120, 1650: 120, 1060: 220, 1660: 220, 2050: 220, 3050: 220, 4050: 350,
      2060: 350, 3060: 350, 2070: 450, 3070: 500, 4060: 500, 2080: 550,
      3080: 700, 4070: 700, 4080: 900, 4090: 1100, 5050: 400, 5060: 600, 5070: 800, 5080: 1000,
      autre: 150,
    },
    // Coût des pièces
    reparations: { ecran: 60, batterie: 40, clavier: 35, chargeur: 25, disque: 30, charniere: 25 },
  },

  modeles: {
    // ----------------------------- iPhone -----------------------------
    //                         revente  écran  dos  batterie
    'iphone x':                iphone(100, 40, 22, 16, ['iphone 10']),
    'iphone xr':               iphone(110, 30, 22, 16),
    'iphone xs':               iphone(120, 45, 24, 16),
    'iphone xs max':           iphone(140, 55, 26, 16),
    'iphone 11':               iphone(150, 40, 25, 18),
    'iphone 11 pro':           iphone(200, 70, 30, 20),
    'iphone 11 pro max':       iphone(230, 80, 30, 20),
    'iphone 12 mini':          iphone(170, 70, 30, 20),
    'iphone 12':               iphone(220, 70, 30, 20),
    'iphone 12 pro':           iphone(270, 80, 32, 20),
    'iphone 12 pro max':       iphone(320, 90, 35, 22),
    'iphone 13 mini':          iphone(250, 80, 32, 22),
    'iphone 13':               iphone(320, 85, 32, 22),
    'iphone 13 pro':           iphone(400, 110, 35, 22),
    'iphone 13 pro max':       iphone(450, 120, 38, 24),
    'iphone 14':               iphone(400, 100, 35, 25),
    'iphone 14 plus':          iphone(430, 110, 38, 25),
    'iphone 14 pro':           iphone(550, 150, 40, 28),
    'iphone 14 pro max':       iphone(620, 170, 42, 28),
    'iphone 15':               iphone(500, 120, 40, 28),
    'iphone 15 plus':          iphone(540, 130, 42, 28),
    'iphone 15 pro':           iphone(650, 170, 45, 30),
    'iphone 15 pro max':       iphone(750, 190, 48, 30),
    'iphone 16':               iphone(600, 140, 45, 30),
    'iphone 16 plus':          iphone(680, 150, 48, 30),
    'iphone 16 pro':           iphone(800, 200, 50, 32),

    // ------------------------------ iPad ------------------------------
    //                         revente  écran  batterie
    'ipad 9':                  ipad(200, 55, 30),
    'ipad 10':                 ipad(290, 90, 35),
    'ipad air 4':              ipad(340, 100, 35),
    'ipad air 5':              ipad(430, 110, 35),
    'ipad mini 5':             ipad(250, 70, 28),
    'ipad mini 6':             ipad(350, 100, 32),
    'ipad pro 11':             ipad(480, 190, 40),

    // --------------------------- Apple Watch --------------------------
    //                         revente  écran  dos  batterie
    'apple watch series 6':    watch(120, 55, 15, 25),
    'apple watch series 7':    watch(160, 65, 15, 25),
    'apple watch series 8':    watch(200, 70, 15, 28),
    'apple watch series 9':    watch(270, 85, 15, 28),
    'apple watch series 10':   watch(330, 100, 15, 30),
    'apple watch se':          watch(110, 45, 15, 22),
    'apple watch se 2':        watch(140, 50, 15, 22, ['apple watch se 2022', 'apple watch se 2023']),
    'apple watch ultra':       watch(400, 120, 20, 35),
    'apple watch ultra 2':     watch(550, 130, 20, 35),

    // ----------------------------- MacBook ----------------------------
    //                         revente  écran  batterie  clavier
    'macbook air 2015':        macbook(160, 90, 45, 80),
    'macbook air 2017':        macbook(200, 90, 45, 80),
    'macbook air 2018':        macbook(280, 130, 50, 110),
    'macbook air 2019':        macbook(300, 130, 50, 110),
    'macbook air 2020':        macbook(350, 140, 55, 120),
    'macbook air m1':          macbook(520, 170, 60, 130, ['macbook air 2020 m1']),
    'macbook air m2':          macbook(700, 230, 70, 140, ['macbook air 2022']),
    'macbook air m3':          macbook(800, 260, 75, 150, ['macbook air 2024']),
    'macbook pro 2015':        macbook(260, 140, 55, 110),
    'macbook pro 2016':        macbook(290, 160, 60, 130),
    'macbook pro 2017':        macbook(330, 160, 60, 130),
    'macbook pro 2018':        macbook(400, 190, 65, 150),
    'macbook pro 2019':        macbook(450, 190, 65, 150),
    'macbook pro 2020':        macbook(480, 200, 70, 150),
    'macbook pro m1':          macbook(700, 260, 70, 150, ['macbook pro 2021']),
    'macbook pro m2':          macbook(900, 300, 75, 160, ['macbook pro 2022']),
    'macbook pro m3':          macbook(1100, 330, 80, 170, ['macbook pro 2023']),
  },
};
