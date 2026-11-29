// Moteur de « La Ménagerie Fantastique ».
// Logique pure : aucun accès au DOM. Chaque action renvoie un NOUVEL état
// (l'état reçu n'est jamais modifié), ce qui facilite les tests et l'affichage.

export const SPECIES = ['dragon', 'griffon', 'licorne', 'kraken', 'phenix'];
export const CARD_VALUES = [0, 1, 2, 3, 4, 5];
export const CREATURES_PER_SPECIES = 6;
export const PILE_LIMIT = 6;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 5;
export const MIN_ROUNDS = 1;
export const MAX_ROUNDS = 10;

// Distribution selon le nombre de joueurs : cartes par main, cartes écartées face cachée.
export const DEAL = {
  2: { hand: 15, discard: 0 },
  3: { hand: 10, discard: 0 },
  4: { hand: 7, discard: 2 },
  5: { hand: 6, discard: 0 },
};

// Variante pioche : main réduite, le reste forme une pioche face cachée.
// Par défaut à 2 et 3 joueurs, où la distribution complète permet de déduire la main adverse.
export const DRAW_HAND = 5;
export const defaultDrawPile = (n) => n <= 3;

// --- Hasard reproductible -------------------------------------------------

export function createRng(seed = Date.now()) {
  let a = seed >>> 0;
  return function mulberry32() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rng) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// --- Matériel --------------------------------------------------------------

export function createDeck() {
  const deck = [];
  for (const species of SPECIES) {
    for (const value of CARD_VALUES) deck.push({ id: `${species}-${value}`, species, value });
  }
  return deck;
}

function emptyBySpecies(fill) {
  return Object.fromEntries(SPECIES.map((s) => [s, typeof fill === 'function' ? fill() : fill]));
}

export function pileValue(pile) {
  return pile.length ? pile[pile.length - 1].value : 0;
}

export function speciesValues(state) {
  return Object.fromEntries(SPECIES.map((s) => [s, pileValue(state.piles[s])]));
}

export function menagerieCount(state) {
  return SPECIES.reduce((sum, s) => sum + state.menagerie[s], 0);
}

// --- Création et manches ---------------------------------------------------

/**
 * players : [{ name, type: 'human' | 'ai' }]
 * options : { seed } pour une partie reproductible,
 *           { drawPile } pour forcer ou refuser la variante pioche,
 *           { rounds } nombre de manches (par défaut, autant que de joueurs).
 */
export function createGame(players, { seed, drawPile, rounds } = {}) {
  if (!Array.isArray(players) || players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) {
    throw new Error(`Il faut entre ${MIN_PLAYERS} et ${MAX_PLAYERS} joueurs.`);
  }
  const numRounds = rounds ?? players.length;
  if (!Number.isInteger(numRounds) || numRounds < MIN_ROUNDS || numRounds > MAX_ROUNDS) {
    throw new Error(`Il faut entre ${MIN_ROUNDS} et ${MAX_ROUNDS} manches.`);
  }
  const state = {
    seed: seed ?? Math.floor(Math.random() * 2 ** 32),
    rngCalls: 0,
    players: players.map((p, i) => ({
      id: i,
      name: p.name,
      type: p.type === 'ai' ? 'ai' : 'human',
      hand: [],
      creatures: emptyBySpecies(0),
      score: 0,
    })),
    numRounds,
    variant: { drawPile: drawPile ?? defaultDrawPile(players.length) },
    round: -1,
    firstPlayer: 0,
    current: 0,
    phase: 'setup',
    piles: emptyBySpecies(() => []),
    menagerie: emptyBySpecies(CREATURES_PER_SPECIES),
    discard: [],
    drawPile: [],
    roundResults: [],
    log: [],
  };
  return startRound(state);
}

// Le générateur est recréé depuis la graine + le nombre de tirages déjà faits,
// pour que l'état reste un simple objet sérialisable.
function withRng(state, fn) {
  const rng = createRng(state.seed);
  for (let i = 0; i < state.rngCalls; i++) rng();
  let calls = 0;
  const counted = () => { calls++; return rng(); };
  const result = fn(counted);
  state.rngCalls += calls;
  return result;
}

function startRound(prev) {
  const state = structuredClone(prev);
  state.round += 1;
  const n = state.players.length;
  state.firstPlayer = state.round % n;
  state.current = state.firstPlayer;
  state.piles = emptyBySpecies(() => []);
  state.menagerie = emptyBySpecies(CREATURES_PER_SPECIES);

  const deck = withRng(state, (rng) => shuffle(createDeck(), rng));
  // Avec la pioche, aucune carte n'est écartée : la pioche cachée suffit à masquer l'information.
  const { hand, discard } = state.variant.drawPile ? { hand: DRAW_HAND, discard: 0 } : DEAL[n];
  state.players.forEach((p, i) => {
    p.hand = sortHand(deck.slice(i * hand, (i + 1) * hand));
    p.creatures = emptyBySpecies(0);
  });
  state.discard = deck.slice(n * hand, n * hand + discard);
  state.drawPile = state.variant.drawPile ? deck.slice(n * hand) : [];
  state.phase = 'play';
  state.log.push({ type: 'roundStart', round: state.round, firstPlayer: state.firstPlayer });
  return state;
}

export function sortHand(hand) {
  return hand.slice().sort((a, b) =>
    SPECIES.indexOf(a.species) - SPECIES.indexOf(b.species) || a.value - b.value);
}

export function nextRound(prev) {
  if (prev.phase !== 'roundEnd') throw new Error('La manche en cours n\'est pas terminée.');
  return startRound(prev);
}

// --- Actions d'un tour -----------------------------------------------------

export function playCard(prev, cardId) {
  if (prev.phase !== 'play') throw new Error('Ce n\'est pas le moment de jouer une carte.');
  const state = structuredClone(prev);
  const player = state.players[state.current];
  const index = player.hand.findIndex((c) => c.id === cardId);
  if (index < 0) throw new Error('Cette carte n\'est pas dans la main du joueur.');

  const [card] = player.hand.splice(index, 1);
  state.piles[card.species].push(card);
  state.log.push({ type: 'play', player: player.id, card });

  if (state.piles[card.species].length >= PILE_LIMIT) {
    // 6e carte : fin immédiate, sans prise de créature.
    return endRound(state, card.species);
  }
  if (menagerieCount(state) === 0) {
    state.log.push({ type: 'take', player: player.id, species: null });
    return endTurn(state);
  }
  state.phase = 'take';
  return state;
}

export function takeCreature(prev, species) {
  if (prev.phase !== 'take') throw new Error('Ce n\'est pas le moment de prendre une créature.');
  if (!SPECIES.includes(species)) throw new Error(`Espèce inconnue : ${species}`);
  if (prev.menagerie[species] <= 0) throw new Error('Il ne reste plus de créature de cette espèce.');
  const state = structuredClone(prev);
  const player = state.players[state.current];
  state.menagerie[species] -= 1;
  player.creatures[species] += 1;
  state.log.push({ type: 'take', player: player.id, species });
  return endTurn(state);
}

// Fin du tour : le joueur pioche s'il reste des cartes dans la pioche, puis la main passe.
// L'événement « draw » ne dit pas quelle carte a été piochée : le journal est public.
function endTurn(state) {
  const player = state.players[state.current];
  if (state.drawPile.length) {
    player.hand = sortHand([...player.hand, state.drawPile.shift()]);
    state.log.push({ type: 'draw', player: player.id, left: state.drawPile.length });
  }
  return advanceTurn(state);
}

function advanceTurn(state) {
  const n = state.players.length;
  for (let step = 1; step <= n; step++) {
    const next = (state.current + step) % n;
    if (state.players[next].hand.length > 0) {
      state.current = next;
      state.phase = 'play';
      return state;
    }
  }
  // Plus personne n'a de carte (impossible : jouer les 30 Édits pose forcément un 6e) : on clôt la manche.
  return endRound(state, null);
}

// --- Décompte --------------------------------------------------------------

export function scoreCreatures(creatures, values) {
  const details = {};
  let total = 0;
  for (const s of SPECIES) {
    const count = creatures[s] || 0;
    const points = count * values[s];
    details[s] = { count, value: values[s], points };
    total += points;
  }
  return { details, total };
}

export function potentialScore(state, playerIndex) {
  return scoreCreatures(state.players[playerIndex].creatures, speciesValues(state)).total;
}

function endRound(state, triggerSpecies) {
  const values = speciesValues(state);
  const scores = state.players.map((p) => {
    const { details, total } = scoreCreatures(p.creatures, values);
    p.score += total;
    return { player: p.id, details, total, cumulative: p.score };
  });
  state.roundResults.push({ round: state.round, trigger: triggerSpecies, values, scores });
  state.log.push({ type: 'roundEnd', round: state.round, trigger: triggerSpecies });
  state.phase = state.round + 1 >= state.numRounds ? 'gameOver' : 'roundEnd';
  if (state.phase === 'gameOver') state.log.push({ type: 'gameOver', winners: winners(state) });
  return state;
}

export function winners(state) {
  const best = Math.max(...state.players.map((p) => p.score));
  return state.players.filter((p) => p.score === best).map((p) => p.id);
}

export function ranking(state) {
  return state.players
    .map((p) => ({ player: p.id, name: p.name, score: p.score }))
    .sort((a, b) => b.score - a.score);
}

// --- Vue d'un joueur (ce qu'il a le droit de voir) -------------------------
// Ni les mains adverses, ni le contenu de la pioche, ni les cartes écartées : seulement leur nombre.

export function playerView(state, playerIndex) {
  return {
    me: playerIndex,
    hand: state.players[playerIndex].hand.map((c) => ({ ...c })),
    piles: Object.fromEntries(SPECIES.map((s) => [s, state.piles[s].map((c) => ({ ...c }))])),
    menagerie: { ...state.menagerie },
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      creatures: { ...p.creatures },
      handCount: p.hand.length,
      score: p.score,
    })),
    drawCount: state.drawPile.length,
    round: state.round,
    numRounds: state.numRounds,
    current: state.current,
    phase: state.phase,
  };
}
