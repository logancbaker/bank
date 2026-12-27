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
