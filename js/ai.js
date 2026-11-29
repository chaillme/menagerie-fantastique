// Décisions des IA. Elles ne reçoivent qu'une vue filtrée (game.playerView) :
// leur main, les piles, la Ménagerie, les créatures visibles de chacun et le
// nombre de cartes en pioche — jamais le contenu de la pioche ni les mains adverses.

import { SPECIES, CARD_VALUES, PILE_LIMIT, pileValue, scoreCreatures } from './game.js';
import { AI_NAMES } from './config.js';

function analyse(view) {
  const me = view.players[view.me];
  const others = view.players.filter((p) => p.id !== view.me);
  const values = Object.fromEntries(SPECIES.map((s) => [s, pileValue(view.piles[s])]));
  const lengths = Object.fromEntries(SPECIES.map((s) => [s, view.piles[s].length]));
  const mine = me.creatures;
  const oppMax = Object.fromEntries(SPECIES.map((s) => [s, Math.max(0, ...others.map((p) => p.creatures[s]))]));
  const oppSum = Object.fromEntries(SPECIES.map((s) => [s, others.reduce((t, p) => t + p.creatures[s], 0)]));
  const bestInHand = Object.fromEntries(SPECIES.map((s) => [s, -1]));
  for (const c of view.hand) bestInHand[c.species] = Math.max(bestInHand[c.species], c.value);
  // Cartes encore invisibles pour moi (mains adverses ou pioche) : tout sauf les piles et ma main.
  const seen = new Set([...view.hand, ...SPECIES.flatMap((s) => view.piles[s])].map((c) => c.id));
  const unseenHigher = Object.fromEntries(SPECIES.map((s) =>
    [s, CARD_VALUES.filter((v) => v > values[s] && !seen.has(`${s}-${v}`)).length]));
  return { me, others, values, lengths, mine, oppMax, oppSum, bestInHand, unseenHigher };
}

// Écart de score entre moi et le meilleur adversaire si la manche s'arrêtait avec ces valeurs.
function margin(view, values) {
  const mine = scoreCreatures(view.players[view.me].creatures, values).total;
  const best = Math.max(...view.players
    .filter((p) => p.id !== view.me)
    .map((p) => scoreCreatures(p.creatures, values).total));
  return mine - best;
}

function creatureWorth(a, s) {
  // Valeur attendue d'une créature : valeur actuelle, relevée si j'ai en main une carte plus haute.
  const v = a.values[s];
  const hope = Math.max(0, a.bestInHand[s] - v);
  const stability = a.lengths[s] / PILE_LIMIT;        // une pile longue bouge moins
  // Des Édits plus hauts restent cachés : la valeur peut encore monter (ou être rabaissée).
  const drift = a.unseenHigher[s] * (1 - stability) * 0.1;
  return v + hope * 0.7 + drift + (a.lengths[s] === 0 ? 0.8 : 0) - (1 - stability) * 0.3;
}

export function chooseCard(view, rng = Math.random) {
  const a = analyse(view);
  let best = null;

  for (const card of view.hand) {
    const s = card.species;
    const delta = card.value - a.values[s];
    let score;

    if (a.lengths[s] === PILE_LIMIT - 1) {
      // Cette carte clôt la manche : seulement si cela m'avantage.
      const values = { ...a.values, [s]: card.value };
      const m = margin(view, values);
      score = m > 0 ? 50 + m : -50 + m;
    } else {
      // Carte haute là où je suis fort, carte basse là où les adversaires dominent.
      const lead = a.mine[s] - (a.oppMax[s] * 0.7 + a.oppSum[s] * 0.3);
      score = lead * delta;

      // Je pourrai prendre une créature juste après : bonus si cette carte rend une espèce attrayante.
      const values = { ...a.values, [s]: card.value };
      const takeAfter = Math.max(...SPECIES.map((t) => (view.menagerie[t] > 0 ? values[t] : 0)));
      score += takeAfter * 0.35;

      // Garder ses grosses cartes pour plus tard, quand la pile est encore courte.
      score -= card.value * (1 - a.lengths[s] / PILE_LIMIT) * 0.25;

      // Éviter d'amener une pile à 5/6 si un adversaire risque d'en profiter.
      if (a.lengths[s] === PILE_LIMIT - 2) {
        const m = margin(view, values);
        if (m < 0) score -= 2 + Math.min(6, -m) * 0.3;
      }
    }
    score += rng() * 0.6;
    if (!best || score > best.score) best = { card, score };
  }
  return best.card.id;
}

export function chooseCreature(view, rng = Math.random) {
  const a = analyse(view);
  let best = null;
  for (const s of SPECIES) {
    if (view.menagerie[s] <= 0) continue;
    let score = creatureWorth(a, s);
    // Prendre une créature qu'un adversaire convoite lui retire une option.
    score += a.oppMax[s] > a.mine[s] ? 0.2 : 0;
    score += rng() * 0.5;
    if (!best || score > best.score) best = { s, score };
  }
  return best ? best.s : null;
}

// Noms fantasy uniques, ex. « Morgana la Sombre », « Aldric le Gris ».
export function generateAiNames(count, rng = Math.random, taken = []) {
  const names = [];
  const used = new Set(taken.map((n) => n.toLowerCase()));
  const usedParts = new Set(taken.flatMap((n) => [n.split(' ')[0], n.split(' ').slice(1).join(' ')]));
  let guard = 0;
  while (names.length < count && guard++ < 500) {
    const pool = rng() < 0.5 ? AI_NAMES.feminine : AI_NAMES.masculine;
    const first = pool.first[Math.floor(rng() * pool.first.length)];
    const epithet = pool.epithets[Math.floor(rng() * pool.epithets.length)];
    const name = `${first} ${epithet}`;
    const strict = guard < 300; // on tolère une épithète répétée seulement en dernier recours
    if (usedParts.has(first) || (strict && usedParts.has(epithet)) || used.has(name.toLowerCase())) continue;
    usedParts.add(first);
    usedParts.add(epithet);
    used.add(name.toLowerCase());
    names.push(name);
  }
  return names;
}
