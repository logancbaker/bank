// Plays through the running dev server's API to check live updates and the bank-versus-7 race.
import assert from 'node:assert/strict';
import * as g from '../js/game.js';
const base = 'http://localhost:' + (process.env.PORT || 5173) + '/__dev/';
const call = async (a, b) => { const r = await fetch(base + a, { method: 'POST', body: JSON.stringify(b) }); return r.ok ? r.json() : 'denied'; };
const code = String(1000 + Math.floor(Math.random() * 9000)), ts = { '.sv': 'timestamp' };
const get = () => call('get', { code });
const upd = (uid, patch) => call('update', { uid, code, patch });
assert.notEqual(await call('set', { uid: 'h', code, value: { host: 'h', createdAt: ts, status: 'lobby', total: 2, round: 1 } }), 'denied');
const names = ['Ann', 'Bo', 'Cy', 'Di', 'Ed', 'Flo'];
await Promise.all(names.map((name) => upd(name, { [`players/${name}`]: { name, from: 1, at: ts } })));
await upd('h', { status: 'playing' });
for (let round = 1; round <= 2; round++) {
  for (const v of [8, 7, 5]) assert.notEqual(await upd('h', g.roll(await get(), v)), 'denied');
  let now = await get();
  assert.notEqual(await upd('Ann', g.bank(now, 'Ann')), 'denied');
  const late = g.bank(now, 'Bo');
  assert.notEqual(await upd('h', g.roll(await get(), 7)), 'denied');
  assert.equal(await upd('Bo', late), 'denied');
  assert.notEqual(await upd('h', g.undo(await get())), 'denied');
  await Promise.all(names.slice(1).map(async (n) => upd(n, g.bank(await get(), n))));
  now = await get();
  assert.ok(g.view(now).allBanked);
  assert.notEqual(await upd('h', g.next(now)), 'denied');
}
const end = await get();
assert.equal(end.status, 'over');
assert.deepEqual(g.view(end).players.map((p) => p.total), names.map(() => 166));
assert.notEqual(await upd('h', g.again(end)), 'denied');
assert.equal(g.view(await get()).players[0].total, 0);
console.log('Played a full 6-player game: OK');
