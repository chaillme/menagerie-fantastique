// Affichage, animations et interactions. Ne contient aucune règle du jeu :
// il lit l'état fourni par game.js et signale les clics à main.js.

import { SPECIES, PILE_LIMIT, DEAL, MIN_ROUNDS, MAX_ROUNDS, pileValue, potentialScore, ranking, winners } from './game.js';
import { THEME, SPECIES_THEME, TIMING, fallbackSvg, fallbackBackSvg } from './config.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const EASE = 'cubic-bezier(0.22, 0.8, 0.3, 1)';
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// --------------------------------------------------------------------------
// Images et éléments de base
// --------------------------------------------------------------------------

export function initImages() {
  // Fond : si plateau.png manque, le dégradé de cuir défini en CSS reste visible.
  const probe = new Image();
  // URL absolue : sinon la variable CSS serait résolue depuis le dossier css/.
  const boardUrl = new URL(THEME.board, document.baseURI).href;
  probe.onload = () => document.documentElement.style.setProperty('--board-img', `url("${boardUrl}")`);
  probe.src = boardUrl;

  // Toute image manquante est remplacée par un SVG de secours.
  document.addEventListener('error', (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || img.dataset.failed) return;
    img.dataset.failed = '1';
    img.classList.add('fallback');
    img.src = img.dataset.fallback === 'back' ? fallbackBackSvg() : fallbackSvg(img.dataset.fallback);
  }, true);

  $$('img[data-fallback="back"]').forEach((img) => { img.src = THEME.cardBack; });
}

function speciesVars(s) {
  const t = SPECIES_THEME[s];
  return `--sp:${t.color};--sp-light:${t.light};--glow:${t.glow};--fx:${t.focus.x};--fy:${t.focus.y};--zoom:${t.zoom}`;
}

function cardHtml(card, { tag = 'div', attrs = '', width } = {}) {
  const t = SPECIES_THEME[card.species];
  const w = width ? `;--w:${width}px` : '';
  return `<${tag} class="card" data-id="${card.id}" data-species="${card.species}" style="${speciesVars(card.species)}${w}" ${attrs}
    aria-label="Édit ${t.name} ${card.value}">
    <div class="card-frame"><img src="${t.image}" data-fallback="${card.species}" alt="" draggable="false"></div>
    <div class="card-medal">${card.value}</div>
    <div class="card-name">${t.name}</div>
  </${tag}>`;
}

function backHtml(width) {
  const w = width ? ` style="--w:${width}px"` : '';
  return `<div class="card card-back"${w}><img src="${THEME.cardBack}" data-fallback="back" alt="" draggable="false"></div>`;
}

function tokenHtml(s, { tag = 'span', attrs = '' } = {}) {
  const t = SPECIES_THEME[s];
  return `<${tag} class="token" style="${speciesVars(s)}" ${attrs}><img src="${t.image}" data-fallback="${s}" alt="" draggable="false"></${tag}>`;
}

const article = (s) => (SPECIES_THEME[s].feminine ? 'une' : 'un');
const spanSp = (s, text) => `<span class="sp" style="${speciesVars(s)}">${text}</span>`;

// --------------------------------------------------------------------------
// Écran d'accueil
// --------------------------------------------------------------------------

export function showScreen(id) {
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
}

export function renderHome(setup, handlers) {
  $$('#player-count button').forEach((b) => b.setAttribute('aria-checked', String(Number(b.dataset.n) === setup.seats.length)));
  $$('#mode button').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.mode === setup.mode)));
  const n = setup.seats.length;
  $('#rounds-value').textContent = setup.rounds;
  $('#rounds-minus').disabled = setup.rounds <= MIN_ROUNDS;
  $('#rounds-plus').disabled = setup.rounds >= MAX_ROUNDS;
  $('#rounds-hint').textContent = setup.rounds === 1
    ? 'Une seule manche, tout se joue d\'un coup.'
    : setup.rounds % n === 0
      ? `Chacun ouvrira ${setup.rounds / n === 1 ? 'une manche' : `${setup.rounds / n} manches`}.`
      : 'Le premier joueur change à chaque manche.';
  $('#opt-draw').checked = setup.drawPile;
  $('#opt-draw-hint').textContent = setup.drawPile
    ? `5 Édits en main, ${30 - n * 5} en pioche : on pioche après chaque capture.`
    : n <= 3
      ? `Distribution complète (${DEAL[n].hand} Édits chacun) : les mains adverses se devinent.`
      : `Distribution classique : ${DEAL[n].hand} Édits chacun${DEAL[n].discard ? `, ${DEAL[n].discard} écartés` : ''}.`;
  const list = $('#seats');
  list.innerHTML = setup.seats.map((seat, i) => `
    <li class="seat" style="animation-delay:${i * 40}ms">
      <span class="seat-num">${i + 1}</span>
      <input type="text" maxlength="28" value="${escapeHtml(seat.name)}" data-i="${i}" aria-label="Nom du participant ${i + 1}">
      <div class="segmented" role="radiogroup" aria-label="Type du participant ${i + 1}">
        <button type="button" data-i="${i}" data-type="human" aria-checked="${seat.type === 'human'}">Humain</button>
        <button type="button" data-i="${i}" data-type="ai" aria-checked="${seat.type === 'ai'}">IA</button>
      </div>
    </li>`).join('');
  $$('input', list).forEach((input) => input.addEventListener('input', () => handlers.onName(Number(input.dataset.i), input.value)));
  $$('button[data-type]', list).forEach((b) => b.addEventListener('click', () => handlers.onType(Number(b.dataset.i), b.dataset.type)));
}

// --------------------------------------------------------------------------
// Rendu de la partie
// --------------------------------------------------------------------------

let handlers = { onCard: () => {}, onCreature: () => {} };
let journal = { length: 0, lastPlay: null, lastTurn: null };
let lastHandKey = '';
let lastValues = {};

export function bindGame(h) {
  handlers = h;
  $('#hand').addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (card && $('#hand').classList.contains('playable')) handlers.onCard(card.dataset.id, card);
  });
  $('#hand').addEventListener('keydown', (e) => {
    const card = e.target.closest('.card');
    if (card && (e.key === 'Enter' || e.key === ' ') && $('#hand').classList.contains('playable')) {
      e.preventDefault();
      handlers.onCard(card.dataset.id, card);
    }
  });
  $('#menagerie').addEventListener('click', (e) => {
    const group = e.target.closest('.species-group');
    if (group && !group.classList.contains('empty') && $('#menagerie').classList.contains('selectable')) {
      handlers.onCreature(group.dataset.species);
    }
  });
  $('#btn-journal').addEventListener('click', () => $('#journal').classList.toggle('open'));
}

export function resetGameView() {
  journal = { length: 0, lastPlay: null, lastTurn: null };
  lastHandKey = '';
  lastValues = {};
  $('#journal-list').innerHTML = '';
}

/**
 * ctx : { viewer, canPlay, canTake, drawing, incoming }
 *   viewer : index du joueur dont la main est affichée, ou null (main cachée).
 *   drawing : joueur dont la carte piochée est en vol ; incoming : id de cette carte si elle est visible.
 */
export function render(state, ctx) {
  renderRoundInfo(state);
  renderPlayers(state, ctx);
  renderPiles(state);
  renderMenagerie(state, ctx);
  renderHand(state, ctx);
  renderPrompt(state, ctx);
  renderJournal(state);
}

function renderRoundInfo(state) {
  const first = state.players[state.firstPlayer];
  $('#round-info').innerHTML = `Manche <strong>${state.round + 1}</strong> / ${state.numRounds}
    <span class="sep">·</span> Ouvre la manche : ${escapeHtml(first.name)}`;
}

function renderPlayers(state, ctx) {
  const playing = state.phase === 'play' || state.phase === 'take';
  $('#players').innerHTML = state.players.map((p, i) => {
    // Pendant le vol de la carte piochée, elle n'est pas encore arrivée dans la main.
    const count = p.hand.length - (ctx.drawing === i ? 1 : 0);
    const showBacks = i !== ctx.viewer && count > 0;
    const fan = showBacks
      ? `<div class="player-backs">${Array.from({ length: Math.min(count, 3) }, () =>
        `<span class="back"><img src="${THEME.cardBack}" data-fallback="back" alt=""></span>`).join('')}<span class="count">${count}</span></div>`
      : '';
    const minis = SPECIES.map((s) => `
      <span class="mini ${p.creatures[s] ? 'has' : ''}" data-species="${s}" title="${SPECIES_THEME[s].plural} : ${p.creatures[s]}">
        ${tokenHtml(s)}${p.creatures[s]}
      </span>`).join('');
    const classes = ['player', playing && i === state.current ? 'current' : '', showBacks ? 'has-backs' : ''].join(' ');
    return `<div class="${classes}" data-id="${i}">
      <div class="player-head">
        <span class="player-name">${escapeHtml(p.name)}</span>
        <span class="player-badge">${p.type === 'ai' ? 'IA' : 'Humain'}</span>
      </div>
      <div class="player-scores">
        <span>Manche <b>${potentialScore(state, i)}</b></span>
        ${fan}
        <span>Total <b>${p.score}</b></span>
      </div>
      <div class="player-creatures">${minis}</div>
    </div>`;
  }).join('');
}

function renderPiles(state) {
  const container = $('#piles');
  if (!container.children.length) {
    container.innerHTML = SPECIES.map((s) => `
      <div class="pile" data-species="${s}" style="${speciesVars(s)}">
        <div class="pile-label">${SPECIES_THEME[s].plural}</div>
        <div class="pile-stack"><div class="pile-slot">${SPECIES_THEME[s].icon}</div></div>
        <div class="pile-value"></div>
        <div class="pile-count"></div>
      </div>`).join('') + `
      <div class="draw-pile" hidden>
        <div class="pile-label">Pioche</div>
        <div class="draw-stack"></div>
        <div class="pile-value draw-count"></div>
        <div class="draw-caption"></div>
      </div>`;
  }
  renderDrawPile(state);
  for (const s of SPECIES) {
    const pile = state.piles[s];
    const el = $(`.pile[data-species="${s}"]`, container);
    const stack = $('.pile-stack', el);
    $$('.card', stack).forEach((c) => c.remove());
    // On montre les deux dernières cartes : la précédente dépasse légèrement.
    pile.slice(-2).forEach((card, k, arr) => {
      stack.insertAdjacentHTML('beforeend', cardHtml(card));
      const node = stack.lastElementChild;
      if (arr.length === 2 && k === 0) {
        node.classList.add('under');
        node.style.transform = 'translate(-4px, -5px) rotate(-4deg)';
      } else {
        node.style.transform = `rotate(${((pile.length * 37) % 7) - 3}deg)`;
      }
    });
    const value = pileValue(pile);
    const valueEl = $('.pile-value', el);
    valueEl.innerHTML = `${value}<small>po</small>`;
    valueEl.classList.toggle('zero', pile.length === 0);
    valueEl.title = `Valeur actuelle des ${SPECIES_THEME[s].plural} : ${value} pièce${value > 1 ? 's' : ''} d'or`;
    $('.pile-count', el).innerHTML = Array.from({ length: PILE_LIMIT }, (_, i) =>
      `<i class="pip ${i < pile.length ? 'on' : ''}"></i>`).join('') + `<span>${pile.length}/${PILE_LIMIT}</span>`;
    el.classList.toggle('danger', pile.length === PILE_LIMIT - 1);
    el.classList.toggle('full', pile.length >= PILE_LIMIT);

    if (lastValues[s] !== undefined && lastValues[s] !== pile.length) {
      valueEl.classList.remove('pulse');
      void valueEl.offsetWidth;
      valueEl.classList.add('pulse');
    }
    lastValues[s] = pile.length;
  }
}

function renderDrawPile(state) {
  const el = $('#piles .draw-pile');
  el.hidden = !state.variant.drawPile;
  if (el.hidden) return;
  const n = state.drawPile.length;
  const stack = $('.draw-stack', el);
  // Quelques dos empilés suffisent à donner l'épaisseur du paquet.
  const layers = n ? Math.min(4, Math.ceil(n / 5)) : 0;
  stack.innerHTML = layers
    ? Array.from({ length: layers }, (_, i) => `<div class="draw-layer" style="--i:${i}">${backHtml()}</div>`).join('')
    : '<div class="pile-slot">∅</div>';
  const count = $('.draw-count', el);
  if (count.dataset.n !== undefined && Number(count.dataset.n) !== n) {
    count.classList.remove('pulse');
    void count.offsetWidth;
    count.classList.add('pulse');
  }
  count.dataset.n = n;
  count.textContent = n;
  count.classList.toggle('zero', n === 0);
  $('.draw-caption', el).textContent = n ? `Édit${n > 1 ? 's' : ''} restant${n > 1 ? 's' : ''}` : 'Pioche épuisée';
  el.classList.toggle('empty', n === 0);
  el.title = n ? `${n} Édit${n > 1 ? 's' : ''} dans la pioche` : 'La pioche est vide : on continue avec les cartes en main.';
}

function renderMenagerie(state, ctx) {
  const m = $('#menagerie');
  m.classList.toggle('selectable', Boolean(ctx.canTake));
  m.innerHTML = SPECIES.map((s) => {
    const n = state.menagerie[s];
    const tokens = Array.from({ length: n }, () => tokenHtml(s)).join('');
    return `<div class="species-group ${n ? '' : 'empty'}" data-species="${s}" style="${speciesVars(s)}"
      ${ctx.canTake && n ? `role="button" tabindex="0" aria-label="Capturer ${article(s)} ${SPECIES_THEME[s].name}"` : ''}>
      <div class="species-tokens">${tokens}</div>
      <div class="label"><b>${SPECIES_THEME[s].plural}</b> × ${n}</div>
    </div>`;
  }).join('');
  if (ctx.canTake) {
    $$('.species-group[tabindex]', m).forEach((g) => g.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handlers.onCreature(g.dataset.species); }
    }));
  }
}

function renderHand(state, ctx) {
  const hand = $('#hand');
  const owner = $('#hand-owner');
  hand.classList.toggle('playable', Boolean(ctx.canPlay));
  if (ctx.viewer == null) {
    const current = state.players[state.current];
    owner.textContent = '';
    hand.innerHTML = `<p class="hand-empty">${state.players.every((p) => p.type === 'ai')
      ? 'Les IA se disputent la Ménagerie…'
      : `Les grimoires restent fermés pendant que ${escapeHtml(current.name)} joue.`}</p>`;
    lastHandKey = '';
    return;
  }
  const player = state.players[ctx.viewer];
  owner.textContent = `Grimoire de ${player.name}`;
  if (!player.hand.length) {
    hand.innerHTML = '<p class="hand-empty">Votre main est vide.</p>';
    return;
  }
  const key = `${state.round}:${ctx.viewer}`;
  const deal = key !== lastHandKey;
  lastHandKey = key;
  hand.classList.toggle('no-deal', !deal);
  hand.innerHTML = player.hand.map((c) => cardHtml(c, { attrs: `tabindex="${ctx.canPlay ? 0 : -1}" role="button"` })).join('');
  if (ctx.incoming) $(`.card[data-id="${ctx.incoming}"]`, hand)?.classList.add('incoming');
  layoutHand(deal);
}

function layoutHand(deal) {
  const hand = $('#hand');
  const cards = $$('.card', hand);
  if (!cards.length) return;
  const w = cards[0].offsetWidth;
  const n = cards.length;
  const available = hand.parentElement.clientWidth - 40;
  const gap = 6;
  const overlap = n > 1 && n * (w + gap) > available ? -((n * w - available) / (n - 1)) : gap;
  hand.style.setProperty('--overlap', `${Math.min(gap, overlap)}px`);
  const mid = (n - 1) / 2;
  const spread = Math.min(4, 36 / n);
  cards.forEach((c, i) => {
    const d = i - mid;
    c.style.setProperty('--rot', `${d * spread}deg`);
    c.style.setProperty('--arc', `${Math.abs(d) ** 2 * (spread * 0.18)}px`);
    c.style.setProperty('--delay', deal ? `${i * 35}ms` : '0ms');
    if (!deal) c.style.animation = 'none';
  });
}

window.addEventListener('resize', () => layoutHand(false));

function renderPrompt(state, ctx) {
  const p = state.players[state.current];
  const name = `<strong>${escapeHtml(p.name)}</strong>`;
  let text = '';
  if (ctx.drawing != null) {
    text = `<strong>${escapeHtml(state.players[ctx.drawing].name)}</strong> pioche un Édit.`;
  } else if (state.phase === 'play') {
    text = ctx.canPlay ? `${name}, publiez un Édit : choisissez une carte de votre grimoire.` : `${name} consulte ses Édits…`;
  } else if (state.phase === 'take') {
    text = ctx.canTake ? `${name}, capturez une créature dans la Ménagerie.` : `${name} choisit une créature…`;
  } else if (state.phase === 'roundEnd' || state.phase === 'gameOver') {
    text = 'La manche est close : la Guilde procède au décompte.';
  }
  $('#prompt').innerHTML = text;
}

function renderJournal(state) {
  const list = $('#journal-list');
  if (state.log.length < journal.length) { list.innerHTML = ''; journal = { length: 0, lastPlay: null, lastTurn: null }; }
  const name = (i) => `<span class="who">${escapeHtml(state.players[i].name)}</span>`;
  for (let k = journal.length; k < state.log.length; k++) {
    const e = state.log[k];
    if (e.type === 'roundStart') {
      prepend(list, `Manche ${e.round + 1} — ${escapeHtml(state.players[e.firstPlayer].name)} ouvre la foire`, 'round');
    } else if (e.type === 'play') {
      const t = SPECIES_THEME[e.card.species];
      journal.lastPlay = journal.lastTurn = prepend(list, `${name(e.player)} publie un Édit ${spanSp(e.card.species, `${t.name} ${e.card.value}`)}`);
    } else if (e.type === 'take' && journal.lastPlay) {
      journal.lastPlay.insertAdjacentHTML('beforeend', e.species
        ? ` et capture ${article(e.species)} ${spanSp(e.species, SPECIES_THEME[e.species].name)}.`
        : ', mais la Ménagerie est vide.');
      journal.lastPlay = null;
    } else if (e.type === 'draw' && journal.lastTurn) {
      journal.lastTurn.insertAdjacentHTML('beforeend', ` <span class="drew">Pioche un Édit${e.left ? '' : ' — la pioche est vide'}.</span>`);
      journal.lastTurn = null;
    } else if (e.type === 'roundEnd' && journal.lastPlay) {
      journal.lastPlay.insertAdjacentHTML('beforeend', e.trigger
        ? ` — c'est le sixième : la manche ${e.round + 1} est close !`
        : ' — la manche est close.');
      journal.lastPlay = null;
    } else if (e.type === 'gameOver') {
      const names = e.winners.map((i) => state.players[i].name).join(' et ');
      prepend(list, `${escapeHtml(names)} — ${THEME.winnerTitle}`, 'round');
    }
  }
  journal.length = state.log.length;
}

function prepend(list, html, cls = '') {
  const li = document.createElement('li');
  if (cls) li.className = cls;
  li.innerHTML = html;
  list.prepend(li);
  while (list.children.length > 120) list.lastElementChild.remove();
  return li;
}

// --------------------------------------------------------------------------
// Animations
// --------------------------------------------------------------------------

function fly({ from, to, front, back = null, spin = 0, duration = TIMING.flight }) {
  const fx = $('#fx');
  const el = document.createElement('div');
  el.className = 'flyer';
  el.style.width = `${to.width}px`;
  el.style.height = `${to.height}px`;
  el.innerHTML = `<div class="face front">${front}</div>${back ? `<div class="face back">${back}</div>` : ''}`;
  fx.appendChild(el);

  const s0 = from.width / to.width;
  const x0 = from.left + from.width / 2 - to.width / 2;
  const y0 = from.top + from.height / 2 - to.height / 2;
  const x1 = to.left;
  const y1 = to.top;
  const mx = (x0 + x1) / 2;
  const my = Math.min(y0, y1) - 40;
  const flip = back ? 180 : 0;
  const frames = [
    { transform: `translate(${x0}px, ${y0}px) scale(${s0}) rotate(${spin}deg) rotateY(${flip}deg)` },
    { transform: `translate(${mx}px, ${my}px) scale(${Math.max(s0, 1) * 1.18}) rotate(${spin / 2}deg) rotateY(${flip / 2}deg)`, offset: 0.5 },
    { transform: `translate(${x1}px, ${y1}px) scale(1) rotate(0deg) rotateY(0deg)` },
  ];
  const ms = reducedMotion() ? 1 : duration;
  const anim = el.animate(frames, { duration: ms, easing: EASE, fill: 'forwards' });
  // Délai de garde : un onglet en arrière-plan peut geler l'animation, le jeu doit avancer quand même.
  return Promise.race([anim.finished.catch(() => {}), wait(ms + 150)]).then(() => el.remove());
}

export async function animatePlay(state, playerIndex, card, viewer) {
  const pileStack = $(`.pile[data-species="${card.species}"] .pile-stack`);
  if (!pileStack) return;
  const to = pileStack.getBoundingClientRect();
  const handCard = playerIndex === viewer ? $(`#hand .card[data-id="${card.id}"]`) : null;
  let from;
  if (handCard) {
    from = handCard.getBoundingClientRect();
    handCard.classList.add('leaving');
  } else {
    const panel = $(`.player[data-id="${playerIndex}"]`);
    const source = panel && ($('.player-backs', panel) || panel);
    from = source ? source.getBoundingClientRect() : { left: innerWidth / 2, top: innerHeight, width: 40, height: 56 };
    from = { left: from.left, top: from.top, width: Math.max(28, from.height * 0.72), height: Math.max(40, from.height) };
  }
  const front = cardHtml(card, { width: to.width });
  await fly({
    from, to, front,
    back: handCard ? null : backHtml(to.width),
    spin: handCard ? -200 : -30,
  });
}

export async function animateTake(species, playerIndex) {
  const group = $(`#menagerie .species-group[data-species="${species}"] .token:last-child`);
  const target = $(`.player[data-id="${playerIndex}"] .mini[data-species="${species}"] .token`);
  if (!group || !target) return;
  const from = group.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  group.style.visibility = 'hidden';
  await fly({ from, to, front: tokenHtml(species), spin: 0, duration: TIMING.flight * 0.9 });
  sparkle(target, SPECIES_THEME[species].light, 8);
}

// La carte quitte la pioche face cachée ; si la main du joueur est visible, elle se retourne en arrivant.
export async function animateDraw(card, playerIndex, visible) {
  const stack = $('#piles .draw-stack');
  if (!stack) return;
  const from = stack.getBoundingClientRect();
  let to;
  const target = visible ? $(`#hand .card[data-id="${card.id}"]`) : null;
  if (target) {
    to = target.getBoundingClientRect();
  } else {
    const panel = $(`.player[data-id="${playerIndex}"]`);
    const source = panel && ($('.player-backs', panel) || $('.player-scores', panel) || panel);
    if (!source) return;
    const r = source.getBoundingClientRect();
    const h = Math.max(40, r.height);
    to = { left: r.left + r.width / 2 - h * 0.36, top: r.top, width: h * 0.72, height: h };
  }
  await fly({
    from, to,
    front: target ? cardHtml(card, { width: to.width }) : backHtml(to.width),
    back: target ? backHtml(to.width) : null,
    spin: target ? 12 : 8,
    duration: TIMING.flight,
  });
  if (target) {
    target.classList.remove('incoming');
    sparkle(target, SPECIES_THEME[card.species].light, 10);
  }
}

export function sparkleOnPile(species) {
  const el = $(`.pile[data-species="${species}"] .pile-stack`);
  if (el) sparkle(el, SPECIES_THEME[species].light, 18);
}

export function sparkle(el, color, count = 14) {
  if (reducedMotion()) return;
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const fx = $('#fx');
  for (let i = 0; i < count; i++) {
    const s = document.createElement('i');
    s.className = 'spark';
    s.style.left = `${cx}px`;
    s.style.top = `${cy}px`;
    s.style.setProperty('--c', i % 3 === 0 ? '#ecd27a' : color);
    fx.appendChild(s);
    const angle = Math.random() * Math.PI * 2;
    const dist = 30 + Math.random() * Math.max(40, r.width * 0.7);
    const size = 0.6 + Math.random() * 1.2;
    s.animate([
      { transform: 'translate(-50%, -50%) scale(0)', opacity: 1 },
      { transform: `translate(calc(-50% + ${Math.cos(angle) * dist * 0.6}px), calc(-50% + ${Math.sin(angle) * dist * 0.6}px)) scale(${size})`, opacity: 1, offset: 0.4 },
      { transform: `translate(calc(-50% + ${Math.cos(angle) * dist}px), calc(-50% + ${Math.sin(angle) * dist + 12}px)) scale(0)`, opacity: 0 },
    ], { duration: 500 + Math.random() * 300, easing: 'ease-out' }).finished.then(() => s.remove());
  }
}

export function confetti(count = 160) {
  if (reducedMotion()) return;
  const layer = document.createElement('div');
  layer.className = 'fx-layer top';
  document.body.appendChild(layer);
  const golds = ['#ecd27a', '#c9a227', '#f6e7a8', '#8a6b14', '#fff1b8'];
  let longest = 0;
  for (let i = 0; i < count; i++) {
    const c = document.createElement('i');
    c.className = 'confetti';
    c.style.left = `${Math.random() * 100}vw`;
    c.style.background = `linear-gradient(135deg, #fff6cf, ${golds[i % golds.length]})`;
    if (i % 4 === 0) { c.style.borderRadius = '50%'; c.style.width = c.style.height = '8px'; }
    layer.appendChild(c);
    const duration = 2600 + Math.random() * 2200;
    const delay = Math.random() * 1400;
    longest = Math.max(longest, duration + delay);
    const drift = (Math.random() - 0.5) * 240;
    c.animate([
      { transform: 'translate(0, 0) rotate(0deg) rotateY(0deg)' },
      { transform: `translate(${drift}px, 110vh) rotate(${720 * (Math.random() > 0.5 ? 1 : -1)}deg) rotateY(${360 + Math.random() * 720}deg)` },
    ], { duration, delay, easing: 'cubic-bezier(0.25, 0.4, 0.5, 1)', fill: 'both' });
  }
  setTimeout(() => layer.remove(), longest + 200);
}

// --------------------------------------------------------------------------
// Superpositions
// --------------------------------------------------------------------------

export function openOverlay(id) { $(`#${id}`).hidden = false; }
export function closeOverlay(id) {
  $(`#${id}`).hidden = true;
  if (id === peekId) hidePeek();
}

// Tableaux de fin de manche / de partie : un clic en dehors de la carte (ou Échap) les masque
// pour revoir le plateau ; le bouton « Revoir les scores » les rouvre.
let peekId = null;

function hidePeek() {
  peekId = null;
  $('#btn-results-peek').hidden = true;
}

function peekAway(id) {
  const overlay = $(`#${id}`);
  if (overlay.hidden) return;
  overlay.hidden = true;
  peekId = id;
  $('#btn-results-peek').hidden = false;
}

export function initResultsPeek() {
  for (const id of ['overlay-round', 'overlay-final']) {
    $(`#${id}`).addEventListener('click', (e) => { if (e.target.id === id) peekAway(id); });
  }
  $('#btn-results-peek').addEventListener('click', () => {
    const id = peekId;
    hidePeek();
    if (id) openOverlay(id);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    for (const id of ['overlay-round', 'overlay-final']) peekAway(id);
  });
}

function waitClick(button) {
  return new Promise((resolve) => button.addEventListener('click', resolve, { once: true }));
}

export async function showPass(name) {
  $('#pass-name').textContent = name;
  openOverlay('overlay-pass');
  $('#btn-pass').focus();
  await waitClick($('#btn-pass'));
  closeOverlay('overlay-pass');
}

export async function showRoundEnd(state) {
  const result = state.roundResults.at(-1);
  const last = state.phase === 'gameOver';
  $('#round-title').textContent = `Fin de la manche ${result.round + 1}`;
  $('#round-trigger').innerHTML = result.trigger
    ? `Le sixième Édit ${spanSp(result.trigger, SPECIES_THEME[result.trigger].name)} vient d'être publié : la Guilde fait les comptes.`
    : 'Les Édits sont épuisés : la Guilde fait les comptes.';
  const bestTotal = Math.max(...result.scores.map((s) => s.total));
  const head = `<thead><tr><th></th>${SPECIES.map((s) => `
      <th class="sp-head" style="${speciesVars(s)}">${tokenHtml(s)}${SPECIES_THEME[s].name}<span class="v">${result.values[s]} po</span></th>`).join('')}
      <th>Manche</th><th>Total</th></tr></thead>`;
  const rows = result.scores.map((sc) => {
    const p = state.players[sc.player];
    const cells = SPECIES.map((s) => {
      const d = sc.details[s];
      return d.count
        ? `<td><span class="pts">${d.points}</span><span class="calc">${d.count} × ${d.value}</span></td>`
        : '<td class="none">—</td>';
    }).join('');
    return `<tr class="${sc.total === bestTotal ? 'best' : ''}"><th>${escapeHtml(p.name)}</th>${cells}
      <td class="total">${sc.total}</td><td class="cumul">${sc.cumulative}</td></tr>`;
  }).join('');
  $('#round-table').innerHTML = head + `<tbody>${rows}</tbody>`;
  const btn = $('#btn-next-round');
  btn.textContent = last ? 'Proclamer le Grand Maître' : 'Manche suivante';
  openOverlay('overlay-round');
  btn.focus();
  await waitClick(btn);
  closeOverlay('overlay-round');
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

export function showFinal(state) {
  const win = winners(state).map((i) => state.players[i].name);
  $('#final-winner').textContent = win.join(' & ');
  $('#final-title').textContent = win.length > 1
    ? `ex æquo, Grands Maîtres de la Ménagerie`
    : THEME.winnerTitle;
  const rows = ranking(state);
  let rank = 0;
  $('#ranking').innerHTML = rows.map((r, i) => {
    if (i === 0 || r.score < rows[i - 1].score) rank = i;
    return `<li class="${rank === 0 ? 'first' : ''}" style="animation-delay:${200 + i * 120}ms">
      <span class="rank">${ROMAN[rank]}</span>
      <span class="name">${escapeHtml(r.name)}</span>
      <span class="score">${r.score} po</span></li>`;
  }).join('');
  openOverlay('overlay-final');
  confetti();
}

export { wait };
