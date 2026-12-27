// The rules of Bank. No screen or network code in here, so it can be tested alone.
export const SAFE_ROLLS = 3; // a 7 is worth 70 on these rolls; afterwards it ends the round
export const MAX_NAME = 16;
export const MAX_EXTRAS = 4; // players without a phone, managed from someone else's

// Extra players are stored under their manager's id plus _1 to _4.
export const managerOf = (uid) => uid.replace(/_[1-4]$/, '');
export const isExtra = (uid) => managerOf(uid) !== uid;

/** The next unused id for an extra player, or null if this phone is full. */
export function extraSlot(game, uid) {
  for (let i = 1; i <= MAX_EXTRAS; i++) if (!game.players?.[`${uid}_${i}`]) return `${uid}_${i}`;
  return null;
}

/** Changes that remove a player. Removing a manager also removes the players on their phone. */
export function removal(game, uid) {
  return Object.fromEntries(Object.keys(game.players || {})
    .filter((id) => id === uid || managerOf(id) === uid).map((id) => [`players/${id}`, null]));
}

export const parseRolls = (s) => (s ? s.split(',') : []);

/** Is this button allowed for the next roll? `count` is how many rolls have happened. */
export function canRoll(value, count) {
  const safe = count < SAFE_ROLLS;
  if (value === 'D') return !safe;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 2 || n > 12) return false;
  return safe || (n !== 2 && n !== 12); // 2 and 12 are always doubles
}

export const isKiller = (value, count) => count >= SAFE_ROLLS && String(value) === '7';

/** Pot after the first `n` rolls. A 7 after the safe rolls empties it. */
export function potAfter(rolls, n = rolls.length) {
  let pot = 0;
  for (let i = 0; i < Math.min(n, rolls.length); i++) {
    const v = rolls[i];
    if (isKiller(v, i)) return 0;
    if (v === 'D') pot *= 2;
    else pot += v === '7' ? 70 : Number(v);
  }
  return pot;
}

/** Everything the screens need, worked out from the stored game. */
export function view(game) {
  const round = game.round || 1;
  const current = game.rounds?.['r' + round] || { rolls: '', n: 0, dead: false };
  const rolls = parseRolls(current.rolls);
  const banks = game.banks?.['r' + round] || {};

  const players = Object.entries(game.players || {}).map(([uid, p]) => {
    let total = 0;
    // An extra's id can be reused after they're removed, so ignore banks from before they joined.
    for (let r = isExtra(uid) ? p.from : 1; r <= round; r++) {
      const n = game.banks?.['r' + r]?.[uid];
      if (n) total += potAfter(parseRolls(game.rounds?.['r' + r]?.rolls), n);
    }
    const waiting = p.from > round; // joined mid-round, plays from the next one
    const banked = !waiting && Boolean(banks[uid]);
    return {
      uid, name: p.name, at: p.at || 0, total, banked,
      gain: banked ? potAfter(rolls, banks[uid]) : 0,
      waiting,
    };
  }).sort((a, b) => b.total - a.total || a.at - b.at);
  for (const p of players) p.rank = 1 + players.filter((q) => q.total > p.total).length;

  const active = players.filter((p) => !p.waiting);
  const digital = game.dice === 'digital';
  const allBanked = rolls.length > 0 && active.length > 0 && active.every((p) => p.banked);
  const live = game.status === 'playing' && !current.dead && !allBanked;
  return {
    digital, by: current.by || null, dice: current.d1 ? [current.d1, current.d2] : null,
    turn: digital && live ? whoseTurn(active, current.by || game.rounds?.['r' + (round - 1)]?.by) : null,
    round, rolls, players, pot: potAfter(rolls), dead: Boolean(current.dead), allBanked,
    live,
    lastRound: round >= game.total,
  };
}

/** Digital dice go around in the order people joined, skipping anyone who has banked. */
function whoseTurn(active, last) {
  const order = [...active].sort((a, b) => a.at - b.at || (a.uid < b.uid ? -1 : 1));
  const from = order.findIndex((p) => p.uid === last);
  for (let i = 1; i <= order.length; i++) {
    const p = order[(from + i) % order.length];
    if (!p.banked) return p.uid;
  }
  return null;
}

// Each function below returns the changes to save, or null if the move isn't allowed.

const roundData = (rolls) => ({
  rolls: rolls.join(','), n: rolls.length,
  dead: rolls.length > 0 && isKiller(rolls.at(-1), rolls.length - 1),
});

const dropBanksFrom = (game, round, n) => Object.fromEntries(
  Object.entries(game.banks?.['r' + round] || {})
    .filter(([, at]) => at >= n)
    .map(([uid]) => [`banks/r${round}/${uid}`, null]));

export function roll(game, value) {
  const v = view(game);
  if (v.digital || !v.live || !canRoll(value, v.rolls.length)) return null;
  const rolls = [...v.rolls, String(value)];
  return { [`rounds/r${v.round}`]: roundData(rolls), ...dropBanksFrom(game, v.round, rolls.length) };
}

/** A digital roll by `uid`, whose turn it must be. The value is worked out from the two dice. */
export function rollDice(game, uid, d1, d2) {
  const v = view(game);
  if (!v.turn || v.turn !== uid) return null;
  const value = d1 === d2 && v.rolls.length >= SAFE_ROLLS ? 'D' : String(d1 + d2);
  return { [`rounds/r${v.round}`]: { ...roundData([...v.rolls, value]), d1, d2, by: uid } };
}

/** Takes back the last roll and any banks made on it, or goes back a round if nothing was rolled. */
export function undo(game) {
  const v = view(game);
  if (v.digital) return null; // no do-overs with digital dice
  if (game.status === 'over') return { status: 'playing' };
  if (game.status !== 'playing') return null;
  if (!v.rolls.length) return v.round > 1 ? { round: v.round - 1 } : null;
  return {
    [`rounds/r${v.round}`]: roundData(v.rolls.slice(0, -1)),
    ...dropBanksFrom(game, v.round, v.rolls.length),
  };
}

export function bank(game, uid) {
  const v = view(game);
  const me = v.players.find((p) => p.uid === uid);
  if (!v.live || !v.rolls.length || !me || me.banked || me.waiting) return null;
  return { [`banks/r${v.round}/${uid}`]: v.rolls.length };
}

export function unbank(game, uid) {
  const v = view(game);
  if (game.status !== 'playing' || v.dead) return null;
  return { [`banks/r${v.round}/${uid}`]: null };
}

export function next(game) {
  const v = view(game);
  if (game.status !== 'playing' || v.live) return null;
  return v.lastRound ? { status: 'over' } : { round: v.round + 1 };
}

export function again(game) {
  const patch = { status: 'playing', round: 1, rounds: null, banks: null };
  for (const uid of Object.keys(game.players || {})) patch[`players/${uid}/from`] = 1;
  return patch;
}

/** The first round a new player can take part in. */
export function joinRound(game) {
  const v = view(game);
  return game.status === 'playing' && v.rolls.length ? v.round + 1 : v.round;
}

export const cleanName = (s) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
