// Checks who is allowed to change what, using the same rules file that goes into Firebase.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import targaryen from 'targaryen';

const rules = JSON.parse(readFileSync(new URL('../database.rules.json', import.meta.url)));
const now = Date.now();
const game = (extra = {}) => ({ host: 'h', createdAt: now, status: 'playing', total: 10, round: 1,
  players: { h: { name: 'H', from: 1 }, p: { name: 'P', from: 1 }, late: { name: 'L', from: 2 } },
  rounds: { r1: { rolls: '8,7', n: 2, dead: false } }, ...extra });
const as = (uid, data = game()) => targaryen.database(rules, { games: { 1234: data } }, now).as(uid && { uid });
const write = (uid, path, value, data) => as(uid, data).write('games/' + path, value, undefined, now).allowed;
const yes = (v) => assert.equal(v, true), no = (v) => assert.equal(v, false);

test('reading needs sign-in and a code', () => {
  yes(as('x').read('games/1234').allowed); no(as(null).read('games/1234').allowed); no(as('x').read('games').allowed);
});
test('creating games', () => {
  yes(write('x', '5555', game({ host: 'x' }))); no(write('x', '5555', game()));
  no(write('x', 'abc', game({ host: 'x' }))); no(write('x', '1234', game({ host: 'x' })));
  yes(write('x', '1234', game({ host: 'x' }), game({ createdAt: now - 9e7 })));
});
test('only the score keeper changes rolls', () => {
  yes(write('h', '1234/rounds/r1', { rolls: '8,7,5', n: 3, dead: false }));
  no(write('p', '1234/rounds/r1', { rolls: '8,7,5', n: 3, dead: false })); no(write('p', '1234/round', 2));
});
test('banking', () => {
  yes(write('p', '1234/banks/r1/p', 2));
  no(write('p', '1234/banks/r1/p', 1)); no(write('p', '1234/banks/r1/p', 3)); // a new roll landed first
  no(write('p', '1234/banks/r1/h', 2)); no(write('p', '1234/banks/r2/p', 2));
  no(write('late', '1234/banks/r1/late', 2)); no(write('stranger', '1234/banks/r1/stranger', 2));
  no(write('p', '1234/banks/r1/p', 4, game({ rounds: { r1: { rolls: '8,7,5,7', n: 4, dead: true } } })));
  no(write('p', '1234/banks/r1/p', 2, game({ banks: { r1: { p: 1 } } })));
  no(write('p', '1234/banks/r1/p', null, game({ banks: { r1: { p: 1 } } })));
  yes(write('h', '1234/banks/r1/p', 2)); // score keeper can bank for someone
});
test('joining and leaving', () => {
  yes(write('n', '1234/players/n', { name: 'New', from: 1, at: 1 }));
  no(write('n', '1234/players/z', { name: 'New', from: 1 })); no(write('n', '1234/players/n', { name: '', from: 1 }));
  no(write('n', '1234/players/n', { name: 'x'.repeat(17), from: 1 })); no(write('n', '9999/players/n', { name: 'New', from: 1 }));
  no(write('late', '1234/players/late', { name: 'L', from: 1 }));
  yes(write('p', '1234/players/p', null)); no(write('p', '1234/players/h', null));
});
test('extra players belong to the phone that added them, four at most', () => {
  const kid = { name: 'Kid', from: 1, at: 1 };
  for (const i of [1, 2, 3, 4]) yes(write('p', `1234/players/p_${i}`, kid));
  for (const id of ['p_5', 'p_0', 'p_11', 'p_', 'h_1']) no(write('p', `1234/players/${id}`, kid));
  const withKid = game(); withKid.players.p_1 = kid; withKid.players.p_2 = { ...kid, from: 2 };
  yes(write('p', '1234/banks/r1/p_1', 2, withKid)); no(write('p', '1234/banks/r1/p_1', 1, withKid));
  no(write('p', '1234/banks/r1/p_2', 2, withKid)); no(write('p', '1234/banks/r1/p_3', 2, withKid));
  no(write('late', '1234/banks/r1/p_1', 2, withKid)); no(write('late', '1234/players/p_1', null, withKid));
  yes(write('p', '1234/players/p_1', null, withKid));
  yes(as('p', withKid).update('games/1234', { 'players/p': null, 'players/p_1': null }, now).allowed);
});
test('digital rolls must come from a player still in and match their dice', () => {
  const d = (extra) => game({ dice: 'digital', rounds: { r1: { rolls: '8,7,5', n: 3, dead: false, d1: 1, d2: 4, by: 'h' } }, ...extra });
  const r = (o) => ({ rolls: '8,7,5,9', n: 4, dead: false, d1: 4, d2: 5, by: 'p', ...o });
  const at = '1234/rounds/r1';
  yes(write('p', at, r(), d()));
  yes(write('p', at, r({ rolls: '8,7,5,D', d1: 4, d2: 4 }), d()));
  yes(write('p', at, r({ rolls: '8,7,5,7', d1: 3, d2: 4, dead: true }), d()));
  yes(write('p', at, { rolls: '7', n: 1, dead: false, d1: 3, d2: 4, by: 'p' }, d({ rounds: null })));
  yes(write('p', at, { rolls: '8', n: 1, dead: false, d1: 4, d2: 4, by: 'p' }, d({ rounds: null })));
  for (const bad of [{ rolls: '8,7,5,11' }, { rolls: '12,7,5,9' }, { rolls: '8,7,5,8', d1: 4, d2: 4 }, { n: 5 }, { d1: 9, d2: 0 }, { d1: 4.5, d2: 4.5 },
    { rolls: '8,7,5,7', d1: 3, d2: 4 }, { dead: true }, { by: 'h' }, { by: 'late' }]) no(write('p', at, r(bad), d()));
  no(write('p', at, r(), game())); // physical games: score keeper only
  no(write('p', at, r(), d({ banks: { r1: { p: 3 } } }))); no(write('p', at, null, d()));
  no(write('late', at, r({ by: 'late' }), d())); no(write('stranger', at, r({ by: 'stranger' }), d()));
  no(write('p', at, r({ n: 5, rolls: '8,7,5,7,9' }), d({ rounds: { r1: { rolls: '8,7,5,7', n: 4, dead: true } } })));
  no(write('p', '1234/rounds/r2', r({ n: 1, rolls: '9' }), d())); yes(write('h', at, r(), d()));
});
