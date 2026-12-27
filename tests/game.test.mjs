import test from 'node:test';
import assert from 'node:assert/strict';
import * as g from '../js/game.js';

const pot = (s) => g.potAfter(g.parseRolls(s));
const apply = (game, patch) => {
  assert.ok(patch, 'move was refused');
  const out = structuredClone(game);
  for (const [path, value] of Object.entries(patch)) {
    const keys = path.split('/'); const last = keys.pop();
    let o = out; for (const k of keys) o = o[k] ??= {};
    if (value === null) delete o[last]; else o[last] = value;
  }
  return out;
};
const start = (total = 2) => ({ host: 'a', status: 'playing', total, round: 1,
  players: { a: { name: 'A', from: 1, at: 1 }, b: { name: 'B', from: 1, at: 2 } } });
const rolls = (game, ...vs) => vs.reduce((x, v) => apply(x, g.roll(x, v)), game);
const score = (game, uid) => g.view(game).players.find((p) => p.uid === uid).total;

test('scoring', () => {
  assert.equal(pot('8,7,5'), 83);
  assert.equal(pot('7,7,7'), 210);
  assert.equal(pot('2,12,5,D'), 38);
  assert.equal(pot('8,7,5,D,6'), 172);
  assert.equal(pot('8,7,5,7'), 0);
});
test('buttons change after roll three', () => {
  for (const n of [0, 1, 2]) { assert.ok(!g.canRoll('D', n)); assert.ok(g.canRoll(2, n)); assert.ok(g.canRoll(12, n)); assert.ok(!g.isKiller(7, n)); }
  assert.ok(g.canRoll('D', 3)); assert.ok(!g.canRoll(2, 3)); assert.ok(!g.canRoll(12, 3)); assert.ok(g.isKiller(7, 3));
  for (const bad of [1, 13, 'x', 2.5]) assert.ok(!g.canRoll(bad, 0));
});
test('a 7 keeps banked points and gives the rest nothing', () => {
  let x = rolls(start(), 8, 7, 5);
  x = apply(x, g.bank(x, 'b'));
  x = rolls(x, 'D', 7);
  assert.equal(score(x, 'b'), 83); assert.equal(score(x, 'a'), 0);
  assert.equal(g.bank(x, 'a'), null); assert.equal(g.roll(x, 5), null);
});
test('round ends when all bank; totals carry over; game ends', () => {
  let x = rolls(start(), 8);
  assert.equal(g.next(x), null);
  x = apply(x, g.bank(x, 'a')); x = apply(x, g.bank(x, 'b'));
  assert.ok(g.view(x).allBanked);
  x = apply(x, g.next(x)); x = rolls(x, 5); x = apply(x, g.bank(x, 'a'));
  assert.equal(score(x, 'a'), 13);
  x = rolls(x, 5, 5, 7); x = apply(x, g.next(x));
  assert.equal(x.status, 'over');
  x = apply(x, g.again(x)); assert.equal(score(x, 'a'), 0); assert.equal(x.round, 1);
});
test('undo removes only banks made on the undone roll', () => {
  let x = rolls(start(), 8); x = apply(x, g.bank(x, 'a'));
  x = rolls(x, 9); x = apply(x, g.bank(x, 'b')); x = apply(x, g.undo(x));
  assert.equal(score(x, 'a'), 8); assert.equal(score(x, 'b'), 0); assert.ok(g.view(x).live);
});
test('undo revives a killed round and steps back a round', () => {
  let x = rolls(start(), 8, 8, 8, 7); assert.ok(g.view(x).dead);
  const y = apply(x, g.undo(x)); assert.equal(g.view(y).pot, 24); assert.ok(g.view(y).live);
  x = apply(x, g.next(x)); x = apply(x, g.undo(x)); assert.equal(x.round, 1);
});
test('someone joining mid-round waits for the next one', () => {
  const x = rolls(start(), 8);
  x.players.c = { name: 'C', from: g.joinRound(x), at: 3 };
  assert.equal(x.players.c.from, 2); assert.equal(g.bank(x, 'c'), null);
});
test('one phone can manage four extra players, each with their own score', () => {
  let x = start();
  for (let i = 1; i <= 4; i++) { const id = g.extraSlot(x, 'a'); assert.equal(id, 'a_' + i); x.players[id] = { name: 'K' + i, from: 1, at: 9 }; }
  assert.equal(g.extraSlot(x, 'a'), null); assert.equal(g.extraSlot(x, 'b'), 'b_1');
  x = rolls(x, 8); x = apply(x, g.bank(x, 'a_1')); x = rolls(x, 9); x = apply(x, g.bank(x, 'a'));
  assert.deepEqual(['a', 'a_1', 'a_2'].map((id) => score(x, id)), [17, 8, 0]);
  assert.ok(g.view(x).live);
  for (const id of ['a_2', 'a_3', 'a_4', 'b']) x = apply(x, g.bank(x, id));
  assert.ok(g.view(x).allBanked);
});
test('removing players', () => {
  const x = start(); x.players.a_1 = { name: 'K', from: 1 };
  assert.deepEqual(g.removal(x, 'a_1'), { 'players/a_1': null });
  assert.deepEqual(g.removal(x, 'a'), { 'players/a': null, 'players/a_1': null });
});
test('a new extra does not inherit points from a removed one', () => {
  let x = start(); x.players.a_1 = { name: 'K', from: 1 };
  x = rolls(x, 8); x = apply(x, g.bank(x, 'a_1')); x = apply(x, g.removal(x, 'a_1'));
  x.players[g.extraSlot(x, 'a')] = { name: 'New', from: g.joinRound(x) };
  assert.equal(score(x, 'a_1'), 0); assert.equal(g.view(x).players.find((p) => p.uid === 'a_1').banked, false);
  x = rolls(x, 5, 5, 7); x = apply(x, g.next(x)); x = rolls(x, 6); x = apply(x, g.bank(x, 'a_1'));
  assert.equal(score(x, 'a_1'), 6);
});
const digital = () => ({ ...start(), dice: 'digital', players: { a: { name: 'A', from: 1, at: 1 }, b: { name: 'B', from: 1, at: 2 }, b_1: { name: 'Kid', from: 1, at: 3 } } });
const throwDice = (game, ...pairs) => pairs.reduce((x, [d1, d2]) => apply(x, g.rollDice(x, g.view(x).turn, d1, d2)), game);
test('digital dice score themselves', () => {
  let x = throwDice(digital(), [4, 4], [3, 4], [1, 1]); // doubles count at face value on the first three
  assert.equal(g.view(x).pot, 80); assert.deepEqual(g.view(x).dice, [1, 1]);
  x = throwDice(x, [1, 1]); assert.equal(g.view(x).pot, 160);
  x = throwDice(x, [6, 5]); assert.equal(g.view(x).pot, 171);
  x = throwDice(x, [2, 5]); assert.ok(g.view(x).dead); assert.equal(g.view(x).turn, null);
});
test('digital turns go around, skip banked players and carry into the next round', () => {
  let x = digital(); const turn = () => g.view(x).turn;
  assert.equal(turn(), 'a'); assert.equal(g.rollDice(x, 'b', 1, 2), null);
  x = throwDice(x, [1, 2]); assert.equal(turn(), 'b');
  x = apply(x, g.bank(x, 'b')); assert.equal(turn(), 'b_1');
  x = throwDice(x, [1, 2]); assert.equal(turn(), 'a');
  x = apply(x, g.bank(x, 'a')); assert.equal(turn(), 'b_1');
  x = throwDice(x, [1, 2]); assert.equal(turn(), 'b_1'); // the last one in keeps rolling
  x = apply(x, g.bank(x, 'b_1')); assert.equal(turn(), null);
  x = apply(x, g.next(x)); assert.equal(turn(), 'a');
  delete x.players.a; assert.equal(turn(), 'b');
});
test('each kind of game only accepts its own kind of roll', () => {
  assert.equal(g.roll(digital(), 8), null); assert.equal(g.undo(throwDice(digital(), [1, 2])), null);
  assert.equal(g.rollDice(start(), 'a', 1, 2), null); assert.equal(g.view(start()).turn, null);
});
