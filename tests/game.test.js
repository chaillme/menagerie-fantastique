import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SPECIES, DEAL, DRAW_HAND, createGame, playCard, takeCreature, nextRound, pileValue,
  scoreCreatures, potentialScore, winners, playerView, createRng, menagerieCount,
} from '../js/game.js';
import { chooseCard, chooseCreature, generateAiNames } from '../js/ai.js';

const names = (n) => Array.from({ length: n }, (_, i) => ({ name: `J${i + 1}`, type: 'ai' }));

// Construit un état de manche contrôlé : mains choisies, piles vides, pioche choisie (vide par défaut).
function rigged(n, hands, drawPile = []) {
  const state = createGame(names(n), { seed: 1 });
  state.players.forEach((p, i) => { p.hand = hands[i] ?? []; });
  state.drawPile = drawPile;
  return state;
}
const card = (species, value) => ({ id: `${species}-${value}`, species, value });

test('distribution classique selon le nombre de joueurs', () => {
  for (const n of [2, 3, 4, 5]) {
    const g = createGame(names(n), { seed: n, drawPile: false });
    assert.equal(g.drawPile.length, 0);
    for (const p of g.players) assert.equal(p.hand.length, DEAL[n].hand, `${n} joueurs`);
    assert.equal(g.discard.length, DEAL[n].discard);
    const all = [...g.players.flatMap((p) => p.hand), ...g.discard].map((c) => c.id);
    assert.equal(new Set(all).size, all.length, 'aucune carte en double');
    assert.equal(all.length, 30);
  }
  assert.deepEqual([2, 3, 4, 5].map((n) => DEAL[n].hand), [15, 10, 7, 6]);
  assert.equal(DEAL[4].discard, 2);
});

test('distribution avec pioche : 5 cartes chacun, le reste en pioche', () => {
  for (const n of [2, 3, 4, 5]) {
    const g = createGame(names(n), { seed: n, drawPile: true });
    for (const p of g.players) assert.equal(p.hand.length, DRAW_HAND, `${n} joueurs`);
    assert.equal(g.drawPile.length, 30 - n * DRAW_HAND);
    assert.equal(g.discard.length, 0, 'aucune carte écartée avec la pioche');
    const all = [...g.players.flatMap((p) => p.hand), ...g.drawPile].map((c) => c.id);
    assert.equal(new Set(all).size, 30, 'les 30 cartes, sans doublon');
  }
  assert.equal(createGame(names(2), { seed: 1 }).drawPile.length, 20);
  assert.equal(createGame(names(3), { seed: 1 }).drawPile.length, 15);
});

test('variante pioche active par défaut à 2-3 joueurs seulement', () => {
  assert.deepEqual([2, 3, 4, 5].map((n) => createGame(names(n), { seed: 1 }).variant.drawPile), [true, true, false, false]);
  assert.equal(createGame(names(4), { seed: 1 }).players[0].hand.length, 7);
  assert.equal(createGame(names(2), { seed: 1, drawPile: false }).players[0].hand.length, 15);
});

test('pioche : on pioche après avoir pris sa créature, et la pioche se transmet d\'une manche à l\'autre', () => {
  let g = rigged(2, [[card('dragon', 2)], [card('griffon', 4)]], [card('kraken', 5), card('phenix', 1)]);
  g = playCard(g, 'dragon-2');
  assert.equal(g.players[0].hand.length, 0, 'pas de pioche avant la capture');
  assert.equal(g.drawPile.length, 2);
  g = takeCreature(g, 'licorne');
  assert.deepEqual(g.players[0].hand.map((c) => c.id), ['kraken-5']);
  assert.equal(g.drawPile.length, 1);
  assert.deepEqual(g.log.at(-1), { type: 'draw', player: 0, left: 1 }, 'le journal ne révèle pas la carte');
  assert.equal(g.current, 1);

  // Nouvelle manche : nouvelle pioche complète.
  const next = createGame(names(3), { seed: 4 });
  next.phase = 'roundEnd';
  const r2 = nextRound(next);
  assert.equal(r2.drawPile.length, 15);
  assert.ok(r2.players.every((p) => p.hand.length === DRAW_HAND));
});

test('pioche : la carte est triée dans la main', () => {
  let g = rigged(2, [[card('dragon', 2), card('kraken', 3)], [card('griffon', 4)]], [card('griffon', 0)]);
  g = playCard(g, 'dragon-2');
  g = takeCreature(g, 'dragon');
  assert.deepEqual(g.players[0].hand.map((c) => c.id), ['griffon-0', 'kraken-3']);
});

test('pioche vide : on continue avec les cartes en main', () => {
  let g = rigged(2, [[card('dragon', 2), card('dragon', 3)], [card('griffon', 4), card('griffon', 1)]], [card('phenix', 0)]);
  g = playCard(g, 'dragon-2'); g = takeCreature(g, 'dragon');
  assert.equal(g.drawPile.length, 0);
  assert.equal(g.players[0].hand.length, 2);
  g = playCard(g, 'griffon-4'); g = takeCreature(g, 'griffon');
  assert.equal(g.players[1].hand.length, 1, 'pioche vide : rien à piocher');
  assert.equal(g.log.at(-1).type, 'take');
  assert.equal(g.phase, 'play');
  assert.equal(g.current, 0);
});

test('pioche et Ménagerie vide : on pioche quand même', () => {
  let g = rigged(2, [[card('dragon', 2)], [card('griffon', 4)]], [card('kraken', 1)]);
  for (const s of SPECIES) g.menagerie[s] = 0;
  g = playCard(g, 'dragon-2');
  assert.deepEqual(g.players[0].hand.map((c) => c.id), ['kraken-1']);
  assert.equal(g.current, 1);
});

test('fin de manche avec pioche : la 6e carte clôt la manche, sans capture ni pioche', () => {
  let g = rigged(2, [
    [card('licorne', 0), card('licorne', 2), card('licorne', 4)],
    [card('licorne', 1), card('licorne', 3), card('licorne', 5)],
  ], [card('dragon', 0), card('dragon', 1), card('dragon', 2), card('dragon', 3), card('dragon', 4), card('dragon', 5), card('kraken', 0)]);
  const order = ['licorne-0', 'licorne-1', 'licorne-2', 'licorne-3', 'licorne-4'];
  for (const id of order) { g = playCard(g, id); g = takeCreature(g, 'licorne'); }
  assert.equal(g.drawPile.length, 2, 'cinq cartes piochées');
  const hand = g.players[1].hand.map((c) => c.id);
  g = playCard(g, 'licorne-5');
  assert.equal(g.phase, 'roundEnd');
  assert.equal(g.drawPile.length, 2, 'pas de pioche après la 6e carte');
  assert.deepEqual(g.players[1].hand.map((c) => c.id), hand.filter((id) => id !== 'licorne-5'));
  assert.equal(g.roundResults[0].trigger, 'licorne');
  assert.deepEqual(g.roundResults[0].scores.map((s) => s.total), [15, 10]);
});

test('nombre de joueurs invalide refusé', () => {
  assert.throws(() => createGame(names(1)));
  assert.throws(() => createGame(names(6)));
});

test('valeur de la pile après chaque carte posée', () => {
  let g = rigged(2, [
    [card('dragon', 3), card('dragon', 0), card('dragon', 5)],
    [card('dragon', 1), card('dragon', 4), card('griffon', 2)],
  ]);
  assert.equal(pileValue(g.piles.dragon), 0, 'pile vide = 0');
  const sequence = [['dragon-3', 3], ['dragon-1', 1], ['dragon-0', 0], ['dragon-4', 4], ['dragon-5', 5]];
  for (const [id, expected] of sequence) {
    g = playCard(g, id);
    assert.equal(pileValue(g.piles.dragon), expected);
    g = takeCreature(g, 'kraken');
  }
  assert.equal(g.piles.dragon.length, 5);
});

test("l'état d'origine n'est jamais modifié", () => {
  const g = createGame(names(3), { seed: 7 });
  const snapshot = JSON.stringify(g);
  playCard(g, g.players[g.current].hand[0].id);
  assert.equal(JSON.stringify(g), snapshot);
});

test('fin de manche immédiate à la 6e carte, sans prise de créature', () => {
  let g = rigged(2, [
    [card('licorne', 0), card('licorne', 2), card('licorne', 4), card('dragon', 1)],
    [card('licorne', 1), card('licorne', 3), card('licorne', 5), card('dragon', 2)],
  ]);
  const order = ['licorne-0', 'licorne-1', 'licorne-2', 'licorne-3', 'licorne-4'];
  for (const id of order) { g = playCard(g, id); g = takeCreature(g, 'licorne'); }
  assert.equal(g.current, 1);
  const before = g.players.map((p) => ({ ...p.creatures }));
  const menagerieBefore = menagerieCount(g);
  g = playCard(g, 'licorne-5');
  assert.equal(g.phase, 'roundEnd');
  assert.deepEqual(g.players.map((p) => p.creatures), before, 'aucune créature prise');
  assert.equal(menagerieCount(g), menagerieBefore);
  assert.throws(() => takeCreature(g, 'dragon'));
  assert.equal(g.roundResults.length, 1);
  assert.equal(g.roundResults[0].trigger, 'licorne');
  // J1 : 3 licornes × 5 = 15 ; J2 : 2 licornes × 5 = 10.
  assert.deepEqual(g.roundResults[0].scores.map((s) => s.total), [15, 10]);
});

test('Ménagerie vide : le joueur ne prend rien et le tour passe', () => {
  let g = rigged(2, [[card('dragon', 2), card('dragon', 3)], [card('griffon', 4)]]);
  for (const s of SPECIES) g.menagerie[s] = 0;
  g = playCard(g, 'dragon-2');
  assert.equal(g.phase, 'play');
  assert.equal(g.current, 1);
  assert.equal(g.log.at(-1).type, 'take');
  assert.equal(g.log.at(-1).species, null);
  assert.deepEqual(g.players[0].creatures, { dragon: 0, griffon: 0, licorne: 0, kraken: 0, phenix: 0 });
});

test("impossible de prendre une espèce épuisée ou de jouer une carte qu'on n'a pas", () => {
  let g = rigged(2, [[card('dragon', 2)], [card('griffon', 4)]]);
  assert.throws(() => playCard(g, 'griffon-4'));
  g = playCard(g, 'dragon-2');
  g.menagerie.kraken = 0;
  assert.throws(() => takeCreature(g, 'kraken'));
  assert.throws(() => playCard(g, 'dragon-2'), 'on doit d\'abord prendre une créature');
});

test('décompte, y compris une espèce à 0', () => {
  const values = { dragon: 4, griffon: 0, licorne: 2, kraken: 5, phenix: 0 };
  const { details, total } = scoreCreatures({ dragon: 2, griffon: 3, licorne: 1, kraken: 0, phenix: 4 }, values);
  assert.equal(total, 8 + 0 + 2 + 0 + 0);
  assert.equal(details.griffon.points, 0);
  assert.equal(details.dragon.points, 8);

  // Une espèce sans carte jouée vaut 0.
  let g = rigged(2, [[card('dragon', 3), card('dragon', 4)], [card('kraken', 2)]]);
  g = playCard(g, 'dragon-3');
  g = takeCreature(g, 'phenix');
  assert.equal(potentialScore(g, 0), 0, 'phénix sans carte = 0');
  g = playCard(g, 'kraken-2');
  g = takeCreature(g, 'dragon');
  assert.equal(potentialScore(g, 1), 3);
});

test('nombre de manches, rotation du premier joueur et cumul des scores', () => {
  for (const n of [2, 3, 4, 5]) {
    let g = createGame(names(n), { seed: 100 + n });
    assert.equal(g.numRounds, n);
    const firsts = [];
    let total = Array(n).fill(0);
    while (true) {
      firsts.push(g.firstPlayer);
      assert.equal(g.current, g.firstPlayer);
      while (g.phase === 'play' || g.phase === 'take') {
        const view = playerView(g, g.current);
        g = g.phase === 'play' ? playCard(g, chooseCard(view)) : takeCreature(g, chooseCreature(view));
      }
      g.roundResults.at(-1).scores.forEach((s, i) => { total[i] += s.total; });
      if (g.phase === 'gameOver') break;
      g = nextRound(g);
    }
    assert.equal(g.roundResults.length, n);
    assert.deepEqual(firsts, Array.from({ length: n }, (_, i) => i));
    assert.deepEqual(g.players.map((p) => p.score), total);
    assert.throws(() => nextRound(g));
  }
});

test('nombre de manches choisi : rotation qui continue au-delà du nombre de joueurs', () => {
  let g = createGame(names(2), { seed: 11, rounds: 5 });
  assert.equal(g.numRounds, 5);
  const firsts = [];
  while (true) {
    firsts.push(g.firstPlayer);
    while (g.phase === 'play' || g.phase === 'take') {
      const view = playerView(g, g.current);
      g = g.phase === 'play' ? playCard(g, chooseCard(view)) : takeCreature(g, chooseCreature(view));
    }
    if (g.phase === 'gameOver') break;
    g = nextRound(g);
  }
  assert.equal(g.roundResults.length, 5);
  assert.deepEqual(firsts, [0, 1, 0, 1, 0]);

  const once = createGame(names(4), { seed: 2, rounds: 1 });
  assert.equal(once.numRounds, 1);
  assert.throws(() => createGame(names(3), { rounds: 0 }));
  assert.throws(() => createGame(names(3), { rounds: 11 }));
  assert.throws(() => createGame(names(3), { rounds: 2.5 }));
});

test('vainqueurs : égalité partagée', () => {
  const g = createGame(names(3), { seed: 3 });
  g.players[0].score = 40; g.players[1].score = 52; g.players[2].score = 52;
  assert.deepEqual(winners(g), [1, 2]);
});

test("la vue d'un joueur ne révèle ni les mains adverses, ni l'écart, ni la pioche", () => {
  const g = createGame(names(4), { seed: 9 });
  const v = playerView(g, 2);
  assert.equal(v.hand.length, 7);
  assert.ok(v.players.every((p) => !('hand' in p)));
  assert.ok(!('discard' in v));
  assert.ok(!('drawPile' in v));
  assert.equal(v.players[0].handCount, 7);

  const d = playerView(createGame(names(2), { seed: 9 }), 0);
  assert.equal(d.drawCount, 20);
  const visible = [...d.hand, ...SPECIES.flatMap((s) => d.piles[s])].length;
  assert.equal(JSON.stringify(d).match(/"species"/g).length, visible, 'aucune autre carte dans la vue');
});

test("l'IA décide pareil quel que soit le contenu caché (pioche, mains adverses)", () => {
  for (let seed = 0; seed < 40; seed++) {
    let g = createGame(names(3), { seed });
    // Quelques tours pour varier les piles.
    for (let k = 0; k < 4; k++) {
      g = playCard(g, chooseCard(playerView(g, g.current), createRng(k)));
      g = takeCreature(g, chooseCreature(playerView(g, g.current), createRng(k)));
    }
    // Même vue publique, contenu caché permuté.
    const hidden = [...g.drawPile, ...g.players.filter((p) => p.id !== g.current).flatMap((p) => p.hand)];
    const swapped = structuredClone(g);
    const mixed = hidden.slice().reverse();
    swapped.drawPile = mixed.splice(0, g.drawPile.length);
    swapped.players.forEach((p) => { if (p.id !== g.current) p.hand = mixed.splice(0, p.hand.length); });
    const a = playerView(g, g.current);
    const b = playerView(swapped, g.current);
    assert.deepEqual(a, b, 'la vue est identique');
    assert.equal(chooseCard(a, createRng(seed)), chooseCard(b, createRng(seed)));
  }
});

test('noms des IA uniques', () => {
  const list = generateAiNames(4, createRng(5));
  assert.equal(list.length, 4);
  assert.equal(new Set(list).size, 4);
});

function simulate(n, drawPile, rng, games = 200) {
  const stats = { rounds: 0, emptyMenagerie: 0, draws: 0 };
  for (let i = 0; i < games; i++) {
    let g = createGame(names(n), { seed: 1000 * n + i, drawPile });
    let guard = 0;
    while (g.phase !== 'gameOver') {
      assert.ok(guard++ < 1000, `partie ${i} : boucle infinie`);
      if (g.phase === 'roundEnd') { g = nextRound(g); continue; }
      const view = playerView(g, g.current);
      if (g.phase === 'play') {
        const id = chooseCard(view, rng);
        assert.ok(view.hand.some((c) => c.id === id), 'carte choisie dans la main');
        g = playCard(g, id);
      } else {
        const s = chooseCreature(view, rng);
        assert.ok(g.menagerie[s] > 0, 'créature disponible');
        g = takeCreature(g, s);
      }
      const creatures = g.players.reduce((t, p) => t + SPECIES.reduce((u, s) => u + p.creatures[s], 0), 0);
      assert.equal(creatures + menagerieCount(g), 30, 'les 30 créatures sont conservées');
      if (g.phase === 'play' || g.phase === 'take') {
        const cards = g.players.reduce((t, p) => t + p.hand.length, 0) + g.drawPile.length + g.discard.length
          + SPECIES.reduce((t, s) => t + g.piles[s].length, 0);
        assert.equal(cards, 30, 'les 30 Édits sont conservés');
      }
      if (menagerieCount(g) === 0) stats.emptyMenagerie++;
    }
    assert.equal(g.roundResults.length, n);
    for (const r of g.roundResults) assert.ok(r.trigger, 'chaque manche se termine par une 6e carte');
    assert.ok(winners(g).length >= 1);
    stats.rounds += g.roundResults.length;
    stats.draws += g.log.filter((e) => e.type === 'draw').length;
  }
  assert.equal(stats.emptyMenagerie, 0, 'la Ménagerie ne se vide jamais en partie réelle');
  if (drawPile) assert.ok(stats.draws > 0, 'des cartes ont été piochées');
  else assert.equal(stats.draws, 0);
}

for (const n of [2, 3, 4, 5]) {
  const mode = n <= 3 ? 'avec pioche (défaut)' : 'classique (défaut)';
  test(`200 parties complètes entre IA à ${n} joueurs, ${mode}`, () => simulate(n, n <= 3, createRng(2026 + n)));
}
for (const n of [2, 3, 4, 5]) {
  const mode = n <= 3 ? 'classique' : 'avec pioche';
  test(`50 parties complètes entre IA à ${n} joueurs, ${mode}`, () => simulate(n, n > 3, createRng(3026 + n), 50));
}
