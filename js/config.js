// Thème de « La Ménagerie Fantastique » : tout ce qui est nom, couleur, image ou icône.
// La logique du jeu (game.js) ne connaît que les identifiants d'espèces.

export const THEME = {
  title: 'La Ménagerie Fantastique',
  subtitle: 'La Grande Foire des Merveilles',
  winnerTitle: 'Grand Maître de la Ménagerie',
  reserveName: 'La Ménagerie',
  cardName: 'Édit',
  board: 'assets/plateau.png',
  cardBack: 'assets/dos-carte.png',
};

// focus : point (en fraction de l'image) centré dans le jeton rond — la tête de la créature.
// zoom : largeur de l'image par rapport au diamètre du jeton.
export const SPECIES_THEME = {
  dragon: {
    name: 'Dragon', plural: 'Dragons', feminine: false,
    color: '#a8231b', light: '#e0523f', glow: 'rgba(240, 90, 60, 0.85)',
    image: 'assets/dragon.png', focus: { x: 0.6, y: 0.17 }, zoom: 2.6,
    icon: '🐉',
  },
  griffon: {
    name: 'Griffon', plural: 'Griffons', feminine: false,
    color: '#b8860b', light: '#e8c04a', glow: 'rgba(240, 200, 80, 0.85)',
    image: 'assets/griffon.png', focus: { x: 0.58, y: 0.17 }, zoom: 2.6,
    icon: '🦅',
  },
  licorne: {
    name: 'Licorne', plural: 'Licornes', feminine: true,
    color: '#c97b9c', light: '#f3d3e0', glow: 'rgba(250, 200, 225, 0.9)',
    image: 'assets/licorne.png', focus: { x: 0.68, y: 0.18 }, zoom: 2.8,
    icon: '🦄',
  },
  kraken: {
    name: 'Kraken', plural: 'Krakens', feminine: false,
    color: '#1d4e89', light: '#3fa7c9', glow: 'rgba(70, 170, 220, 0.85)',
    image: 'assets/kraken.png', focus: { x: 0.56, y: 0.29 }, zoom: 2.2,
    icon: '🐙',
  },
  phenix: {
    name: 'Phénix', plural: 'Phénix', feminine: false,
    color: '#d0601c', light: '#9b4fc4', glow: 'rgba(240, 130, 60, 0.85)',
    image: 'assets/phenix.png', focus: { x: 0.56, y: 0.19 }, zoom: 2.5,
    icon: '🔥',
  },
};

// Noms des IA : prénom + épithète accordée.
export const AI_NAMES = {
  feminine: {
    first: ['Morgana', 'Ysolde', 'Séléné', 'Brunehilde', 'Elowen', 'Mélisande', 'Ombeline', 'Viviane'],
    epithets: ['la Sombre', 'la Rusée', "l'Enchanteresse", 'des Étoiles', 'la Flamboyante', "aux Yeux d'Ambre"],
  },
  masculine: {
    first: ['Aldric', 'Thalorin', 'Galdor', 'Balthazar', 'Corwin', 'Fendral', 'Isembart', 'Mérovan'],
    epithets: ['le Gris', 'le Sage', "l'Ancien", 'le Rusé', 'le Téméraire', 'des Brumes', "à la Barbe d'Argent"],
  },
};

export const TIMING = {
  aiDelay: 1000,   // ms entre deux actions d'une IA
  flight: 550,     // vol d'une carte ou d'un jeton
};

// Image de secours : médaillon SVG aux couleurs de l'espèce, avec son initiale.
export function fallbackSvg(speciesId) {
  const s = SPECIES_THEME[speciesId];
  const letter = s ? s.name[0] : '?';
  const c1 = s ? s.light : '#c9a227';
  const c2 = s ? s.color : '#2b1d14';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300">
<defs><radialGradient id="g" cx="50%" cy="35%" r="70%"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></radialGradient></defs>
<rect width="200" height="300" fill="url(#g)"/>
<circle cx="100" cy="110" r="62" fill="none" stroke="#f1e4c3" stroke-opacity=".6" stroke-width="3"/>
<path d="M100 30 L106 50 L100 46 L94 50 Z M100 270 L106 250 L100 254 L94 250 Z" fill="#f1e4c3" fill-opacity=".7"/>
<text x="100" y="135" font-family="Cinzel Decorative, serif" font-size="72" text-anchor="middle" fill="#f1e4c3">${letter}</text>
<text x="100" y="215" font-family="Cinzel, serif" font-size="22" text-anchor="middle" fill="#f1e4c3">${s ? s.name : ''}</text>
</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

export function fallbackBackSvg() {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300">
<rect width="200" height="300" fill="#5a1a14"/>
<rect x="10" y="10" width="180" height="280" rx="10" fill="none" stroke="#c9a227" stroke-width="3"/>
<rect x="18" y="18" width="164" height="264" rx="7" fill="none" stroke="#c9a227" stroke-width="1"/>
<circle cx="100" cy="150" r="50" fill="none" stroke="#c9a227" stroke-width="2"/>
<path d="M100 105 L110 145 L150 150 L110 155 L100 195 L90 155 L50 150 L90 145 Z" fill="#c9a227"/>
</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
