// Point d'entrée : écran d'accueil puis déroulement de la partie
// (tours des humains et des IA, écrans de transition).

import { createGame, playCard, takeCreature, nextRound, playerView, defaultDrawPile, MIN_PLAYERS, MAX_PLAYERS, MIN_ROUNDS, MAX_ROUNDS } from './game.js';
import { chooseCard, chooseCreature, generateAiNames } from './ai.js';
import { TIMING } from './config.js';
import * as ui from './ui.js';
import * as audio from './audio.js';

// --------------------------------------------------------------------------
// Accueil : nombre de participants, type de chaque place, noms
// --------------------------------------------------------------------------

// drawPile suit le nombre de joueurs tant que l'utilisateur n'y a pas touché.
const setup = { mode: 'solo', seats: [], rounds: 3, drawPile: true, drawPileTouched: false };

function defaultHumanName(i) { return `Collectionneur ${i + 1}`; }

function freshAiName(i) {
  const taken = setup.seats.filter((_, k) => k !== i).map((s) => s.name);
  return generateAiNames(1, Math.random, taken)[0];
}

function setPlayerCount(n) {
  n = Math.max(MIN_PLAYERS, Math.min(MAX_PLAYERS, n));
  while (setup.seats.length < n) {
    const i = setup.seats.length;
    const type = setup.mode === 'hotseat' || (setup.mode === 'solo' && i === 0) ? 'human' : 'ai';
    setup.seats.push({ type, name: type === 'human' ? defaultHumanName(i) : freshAiName(i), edited: false });
  }
  setup.seats.length = n;
  if (!setup.drawPileTouched) setup.drawPile = defaultDrawPile(n);
  if (setup.mode === 'custom' && !setup.seats.some((s) => s.type === 'human')) setup.seats[0].type = 'human';
}

function setSeatType(i, type) {
  const seat = setup.seats[i];
  if (seat.type === type) return;
  seat.type = type;
  if (!seat.edited) seat.name = type === 'human' ? defaultHumanName(i) : freshAiName(i);
}

function applyMode(mode) {
  setup.mode = mode;
  if (mode === 'solo') setup.seats.forEach((_, i) => setSeatType(i, i === 0 ? 'human' : 'ai'));
  if (mode === 'hotseat') setup.seats.forEach((_, i) => setSeatType(i, 'human'));
}

function refreshHome() {
  ui.renderHome(setup, {
    onName: (i, name) => { setup.seats[i].name = name; setup.seats[i].edited = name.trim() !== ''; },
    onType: (i, type) => {
      setSeatType(i, type);
      const humans = setup.seats.filter((s) => s.type === 'human').length;
      if (humans === setup.seats.length) setup.mode = 'hotseat';
      else if (humans === 1 && setup.seats[0].type === 'human') setup.mode = 'solo';
      else setup.mode = 'custom';
      audio.select();
      refreshHome();
    },
  });
}

function initHome() {
  setPlayerCount(3);
  document.querySelectorAll('#player-count button').forEach((b) => b.addEventListener('click', () => {
    audio.select();
    setPlayerCount(Number(b.dataset.n));
    refreshHome();
  }));
  document.querySelectorAll('#mode button').forEach((b) => b.addEventListener('click', () => {
    audio.select();
    applyMode(b.dataset.mode);
    refreshHome();
  }));
  const stepRounds = (d) => {
    setup.rounds = Math.max(MIN_ROUNDS, Math.min(MAX_ROUNDS, setup.rounds + d));
    audio.select();
    refreshHome();
  };
  document.querySelector('#rounds-minus').addEventListener('click', () => stepRounds(-1));
  document.querySelector('#rounds-plus').addEventListener('click', () => stepRounds(1));
  document.querySelector('#opt-draw').addEventListener('change', (e) => {
    audio.select();
    setup.drawPile = e.target.checked;
    setup.drawPileTouched = true;
    refreshHome();
  });
  document.querySelector('#btn-start').addEventListener('click', () => { audio.unlock(); startGame(); });
  refreshHome();
}

// --------------------------------------------------------------------------
// Déroulement de la partie
// --------------------------------------------------------------------------

let state = null;
let session = 0;          // incrémenté à chaque nouvelle partie pour stopper les boucles en cours
let viewer = null;        // joueur humain dont la main est affichée
let waitingHuman = false; // vrai quand le jeu attend un clic de l'humain
let busy = false;

const humans = () => state.players.filter((p) => p.type === 'human');
const multiHuman = () => humans().length > 1;

function players() {
  return setup.seats.map((s, i) => ({
    name: s.name.trim() || (s.type === 'human' ? defaultHumanName(i) : freshAiName(i)),
    type: s.type,
  }));
}

function startGame(list = players(), { drawPile = setup.drawPile, rounds = setup.rounds } = {}) {
  session++;
  state = createGame(list, { drawPile, rounds });
  viewer = null;
  ui.resetGameView();
  ui.showScreen('screen-game');
  ui.closeOverlay('overlay-final');
  runTurns(session);
}

function draw(extra = {}) {
  ui.render(state, { viewer, canPlay: false, canTake: false, ...extra });
}

async function runTurns(id) {
  while (id === session) {
    if (state.phase === 'roundEnd' || state.phase === 'gameOver') {
      draw();
      await ui.wait(900);
      if (id !== session) return;
      audio.chime();
      await ui.showRoundEnd(state);
      if (id !== session) return;
      if (state.phase === 'gameOver') {
        ui.showFinal(state);
        audio.fanfare();
        return;
      }
      state = nextRound(state);
      if (multiHuman()) viewer = null;
      continue;
    }

    const current = state.players[state.current];
    if (current.type === 'ai') {
      if (multiHuman()) viewer = null;
      else viewer = humans().length === 1 ? humans()[0].id : null;
      draw();
      await ui.wait(TIMING.aiDelay);
      if (id !== session) return;
      await doPlay(chooseCard(playerView(state, state.current)));
      if (id !== session) return;
      if (state.phase === 'take') {
        await ui.wait(TIMING.aiDelay * 0.8);
        if (id !== session) return;
        await doTake(chooseCreature(playerView(state, state.current)));
      }
      continue;
    }

    // Tour d'un humain.
    if (viewer !== state.current) {
      if (multiHuman()) {
        viewer = null;
        draw();
        await ui.showPass(current.name);
        if (id !== session) return;
      }
      viewer = state.current;
    }
    await humanTurn(id);
  }
}

// Attend que l'humain joue une carte puis prenne une créature.
function humanTurn(id) {
  return new Promise((resolve) => {
    const step = () => {
      if (id !== session) return resolve();
      if (state.phase === 'play') draw({ canPlay: true });
      else if (state.phase === 'take') draw({ canTake: true });
      else return resolve();
      waitingHuman = { resolve: () => (state.phase === 'take' ? step() : resolve()), id };
    };
    step();
  });
}

async function onCard(cardId) {
  if (!waitingHuman || busy || state.phase !== 'play') return;
  const w = waitingHuman;
  waitingHuman = false;
  await doPlay(cardId);
  if (w.id === session) w.resolve();
}

async function onCreature(species) {
  if (!waitingHuman || busy || state.phase !== 'take') return;
  const w = waitingHuman;
  waitingHuman = false;
  await doTake(species);
  if (w.id === session) w.resolve();
}

async function doPlay(cardId) {
  busy = true;
  const id = session;
  const player = state.current;
  const card = state.players[player].hand.find((c) => c.id === cardId);
  draw();
  const next = playCard(state, cardId);
  await ui.animatePlay(state, player, card, viewer);
  if (id !== session) { busy = false; return; }
  const prev = state;
  state = next;
  draw();
  audio.cardPlaced();
  ui.sparkleOnPile(card.species);
  // Ménagerie vide : pas de capture, mais on pioche quand même.
  await revealDraw(prev, player, id);
  busy = false;
}

async function doTake(species) {
  busy = true;
  const id = session;
  const player = state.current;
  const next = takeCreature(state, species);
  draw();
  await ui.animateTake(species, player);
  if (id !== session) { busy = false; return; }
  const prev = state;
  state = next;
  audio.coin();
  draw();
  await revealDraw(prev, player, id);
  busy = false;
}

// Si le joueur vient de piocher, la carte glisse de la pioche vers sa main.
async function revealDraw(prev, player, id) {
  if (!state.log.slice(prev.log.length).some((e) => e.type === 'draw')) return;
  const known = new Set(prev.players[player].hand.map((c) => c.id));
  const card = state.players[player].hand.find((c) => !known.has(c.id));
  const visible = viewer === player;
  draw({ drawing: player, incoming: visible ? card.id : null });
  audio.cardDrawn();
  await ui.animateDraw(card, player, visible);
  if (id !== session) return;
  draw();
}

// --------------------------------------------------------------------------
// Boutons généraux
// --------------------------------------------------------------------------

function initControls() {
  const mute = document.querySelector('#btn-mute');
  const syncMute = () => {
    mute.textContent = audio.isMuted() ? '🔇' : '🔊';
    mute.setAttribute('aria-label', audio.isMuted() ? 'Rétablir le son' : 'Couper le son');
  };
  mute.addEventListener('click', () => { audio.setMuted(!audio.isMuted()); syncMute(); });
  syncMute();

  const openRules = () => ui.openOverlay('overlay-rules');
  document.querySelector('#btn-rules').addEventListener('click', openRules);
  document.querySelector('#btn-rules-ingame').addEventListener('click', openRules);

  document.querySelectorAll('.overlay [data-close]').forEach((b) =>
    b.addEventListener('click', () => { b.closest('.overlay').hidden = true; }));
  document.querySelector('#overlay-rules').addEventListener('click', (e) => {
    if (e.target.id === 'overlay-rules') ui.closeOverlay('overlay-rules');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { ui.closeOverlay('overlay-rules'); ui.closeOverlay('overlay-quit'); }
  });

  // Retour au menu de lancement : confirmation seulement si une partie est en cours.
  const backToMenu = () => {
    session++;
    waitingHuman = false;
    busy = false;
    ['overlay-quit', 'overlay-pass', 'overlay-round', 'overlay-final', 'overlay-rules'].forEach(ui.closeOverlay);
    ui.showScreen('screen-home');
    refreshHome();
  };
  document.querySelector('#btn-quit').addEventListener('click', () => {
    if (!state || state.phase === 'gameOver') backToMenu();
    else ui.openOverlay('overlay-quit');
  });
  document.querySelector('#btn-quit-confirm').addEventListener('click', backToMenu);
  document.querySelector('#btn-new-game').addEventListener('click', backToMenu);
  document.querySelector('#btn-replay').addEventListener('click', () => {
    startGame(state.players.map((p) => ({ name: p.name, type: p.type })), { drawPile: state.variant.drawPile, rounds: state.numRounds });
  });
}

ui.initImages();
ui.initResultsPeek();
ui.bindGame({ onCard, onCreature });
initControls();
initHome();
