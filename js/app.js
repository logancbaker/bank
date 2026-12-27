import * as g from './game.js?v=5';
import { openStore } from './store.js';
import qrcode from './qrcode.js';
import * as fx from './fx.js?v=5';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

let store, code = null, game = null, stopWatching = () => {}, lastHtml = '', lastSpoken = '';
const ui = { manage: false, joined: false, rolling: false, rollAt: 0 };
const TUMBLE = 1100, PAUSE = 2000; // milliseconds the dice tumble, then the time everyone gets to bank before the next roll
let shown = null; // what was on screen last, so changes can be animated

// ---------- small helpers ----------
const keeper = () => (game.dice === 'digital' ? 'host' : 'score keeper');
const isMine = (uid) => g.managerOf(uid) === store.uid;
/** Everyone managed on this phone, its owner first. */
const mineOf = (v) => v.players.filter((p) => isMine(p.uid)).sort((a, b) => (a.uid < b.uid ? -1 : 1));
/** The small label after a name: you, yours, or whose phone they're on. */
function tag(p) {
  if (p.uid === store.uid) return ' <small>you</small>';
  if (!g.isExtra(p.uid)) return p.uid === game.host ? ` <small>${keeper()}</small>` : '';
  if (isMine(p.uid)) return ' <small>on your phone</small>';
  const manager = game.players[g.managerOf(p.uid)];
  return ` <small>with ${manager ? esc(manager.name) : keeper()}</small>`;
}
const removeButton = (p) => `<button class="small quiet" data-do="remove" data-uid="${p.uid}" aria-label="Remove ${esc(p.name)}">Remove</button>`;
const canRemove = (p, host) => p.uid !== store.uid && (host || isMine(p.uid));
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 3500);
}
function say(text) {
  if (text !== lastSpoken) $('say').textContent = lastSpoken = text;
}
const joinLink = () => `${location.origin}${location.pathname}?g=${code}`;
const qrCache = {};
function qr() {
  const link = joinLink();
  if (!qrCache[link]) {
    const q = qrcode(0, 'M');
    q.addData(link); q.make();
    qrCache[link] = q.createSvgTag({ scalable: true, margin: 8 });
  }
  return `<div class="qr" role="img" aria-label="QR code to join game ${code}">${qrCache[link]}</div>`;
}
let lock;
async function keepAwake() {
  if (game?.status !== 'playing' || document.hidden || (lock && !lock.released)) return;
  lock = await navigator.wakeLock?.request('screen').catch(() => null);
}
document.addEventListener('visibilitychange', keepAwake);

// ---------- installing and coming back ----------
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isApple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installPrompt = null; // Android and desktop Chrome hand us this when the app can be installed
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; if (store) render(); });
addEventListener('appinstalled', () => { installPrompt = null; if (store) render(); });
navigator.serviceWorker?.register('sw.js').catch((e) => console.warn('No offline support:', e));

function installCard() {
  if (installed() || !(installPrompt || isApple)) return '';
  return `<section class="card"><h2>Get the app</h2>${installPrompt
    ? '<p class="hint">Add Bank to your phone and open it like any other app.</p><button class="secondary" data-do="install">Install Bank</button>'
    : '<p class="hint">In Safari, tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Bank opens like any other app.</p>'}</section>`;
}

// Phones often close apps in the background, so remember the game and return to it.
const KEEP = 12 * 3600e3;
const saved = {
  set() { try { localStorage.bankGame = JSON.stringify({ code, at: Date.now() }); } catch { /* private browsing */ } },
  clear() { try { localStorage.removeItem('bankGame'); } catch { /* private browsing */ } },
  get() { try { const s = JSON.parse(localStorage.bankGame); return Date.now() - s.at < KEEP ? s.code : null; } catch { return null; } },
};
const inGame = () => Boolean(game?.host) && (game.host === store.uid || Boolean(game.players?.[store.uid]));

// ---------- screens ----------
const brand = `<header class="brand"><img src="icon.svg" alt="" width="44" height="44"><h1>Bank</h1></header>`;

const homeScreen = () => `${brand}
  <form data-form="code" class="card">
    <h2>Join a game</h2>
    <label for="code">Game code</label>
    <input id="code" name="code" class="code-input" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" placeholder="0000" title="The 4-digit game code" required>
    <button class="primary">Join</button>
  </form>
  <form data-form="create" class="card">
    <h2>Start a game</h2>
    <p class="hint">You'll run the game, and everyone else joins with a code.</p>
    <label for="name">Your name</label>
    <input id="name" name="name" maxlength="${g.MAX_NAME}" autocomplete="given-name" required>
    <fieldset><legend>Dice</legend><div class="segments two">
      <label><input type="radio" name="dice" value="physical" checked><span><b>Physical</b><small>You enter each roll</small></span></label>
      <label><input type="radio" name="dice" value="digital"><span><b>Digital</b><small>Everyone takes turns</small></span></label>
    </div></fieldset>
    <fieldset><legend>Rounds</legend><div class="segments">
      ${[10, 15, 20].map((n) => `<label><input type="radio" name="total" value="${n}" ${n === 10 ? 'checked' : ''}><span>${n}</span></label>`).join('')}
    </div></fieldset>
    <label class="check"><input type="checkbox" name="playing" checked> I'm playing too</label>
    <button class="secondary">Start a game</button>
  </form>${installCard()}`;

const joinScreen = () => `${brand}
  <form data-form="join" class="card">
    <h2>Join game ${code}</h2>
    <label for="name">Your name</label>
    <input id="name" name="name" maxlength="${g.MAX_NAME}" autocomplete="given-name" required autofocus>
    <button class="primary">Join game</button>
  </form>
  <button class="link" data-do="home">Use a different code</button>`;

const missingScreen = () => `${brand}
  <section class="card"><h2>Game ${esc(code)} wasn't found</h2>
  <p>Check the code with the score keeper and try again.</p>
  <button class="primary" data-do="home">Enter another code</button></section>`;

const invite = () => `<section class="card invite">
  ${qr()}
  <div><p class="hint">Scan to join, or enter code</p><p class="big-code">${code}</p>
  <button class="secondary small" data-do="share">Share link</button></div></section>`;

function addPlayer() {
  const left = g.MAX_EXTRAS - Object.keys(game.players || {}).filter((id) => g.isExtra(id) && isMine(id)).length;
  return `<section class="card"><h2>Add a player to your phone</h2>
    ${left ? `<form data-form="extra" class="add"><p class="hint">For kids or anyone without a phone. You'll bank for them. You can add ${left}${left < g.MAX_EXTRAS ? ' more' : ''}.</p>
      <label for="extra" class="sr">Player's name</label>
      <input id="extra" name="name" maxlength="${g.MAX_NAME}" autocomplete="off" placeholder="Player's name" required>
      <button class="secondary">Add</button></form>`
      : `<p class="hint">You've added ${g.MAX_EXTRAS} players, the most one phone can manage.</p>`}</section>`;
}

function lobbyScreen(v, host) {
  const list = v.players.map((p) => `<li><span class="who">${esc(p.name)}${tag(p)}</span>
    ${canRemove(p, host) ? removeButton(p) : ''}</li>`).join('');
  return `${brand}${invite()}
  <section class="card"><h2>${plural(v.players.length, 'player')}</h2>
    <ul class="people">${list || '<li class="hint">Nobody has joined yet.</li>'}</ul></section>
  ${addPlayer()}
  ${v.digital ? '<p class="hint center">Digital dice: take turns rolling, right on your phones.</p>' : ''}
  ${host ? `<button class="primary" data-do="start" ${v.players.length ? '' : 'disabled'}>Start ${game.total} rounds</button><button class="link" data-do="exit">Exit to home</button>`
    : `<p class="hint center">Waiting for the ${keeper()} to start.</p><button class="link" data-do="leave">Leave game</button>`}`;
}

/** How this phone's players stand in the current round. */
function group(v) {
  const active = mineOf(v).filter((p) => !p.waiting);
  const banked = active.filter((p) => p.banked);
  const all = active.length > 0 && banked.length === active.length;
  const solo = active.length === 1 ? active[0] : null;
  const name = solo && (solo.uid === store.uid ? 'You' : esc(solo.name));
  let text = '';
  if (solo) text = solo.banked ? `${name} banked ${solo.gain}` : v.dead ? `${name} got nothing` : '';
  else if (active.length) text = all ? `All ${active.length} banked` : v.dead && !banked.length ? 'Nobody banked' : `${banked.length} of ${active.length} banked`;
  return { all, text };
}

const nameOf = (v, uid) => v.players.find((p) => p.uid === uid)?.name;
/** "Rolled", or who rolled it when the game knows. */
function roller(v) {
  const name = v.digital && nameOf(v, v.by);
  return !name ? 'Rolled' : v.by === store.uid ? 'You rolled' : `${esc(name)} rolled`;
}
const turnText = (v) => (v.turn === store.uid ? 'Your turn' : `${esc(nameOf(v, v.turn))}'s turn`);

const PIPS = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const die = (value) => `<div class="die"><div class="cube" style="transform:${fx.facing(value)}">${[1, 2, 3, 4, 5, 6].map((face) =>
  `<div class="face f${face}">${PIPS[face].map((at) => `<i style="grid-area:${Math.ceil(at / 3)}/${(at - 1) % 3 + 1}"></i>`).join('')}</div>`).join('')}</div></div>`;

/** The digital dice, whose turn it is, and the Roll button on that player's phone. */
function diceTray(v, host) {
  if (!v.digital) return '';
  const [a, b] = v.dice || [6, 5];
  const wait = v.rolls.length > 0 && Date.now() < ui.rollAt;
  let action = '';
  if (v.turn && isMine(v.turn)) {
    const name = v.turn === store.uid ? '' : ` for ${esc(nameOf(v, v.turn))}`;
    action = `<button class="roll ${wait ? 'wait' : ''}" data-do="dice" ${wait || ui.rolling ? 'disabled' : ''}>${wait ? 'Time to bank…' : `Roll${name}`}</button>`;
  } else if (v.turn && host) action = `<button class="link" data-do="dice" ${wait || ui.rolling ? 'disabled' : ''}>Roll for ${esc(nameOf(v, v.turn))}</button>`;
  return `<section class="tray"><div class="dice" role="img" aria-label="${v.dice ? `Dice show ${a} and ${b}` : 'Dice'}">${die(a)}${die(b)}</div>
    ${v.turn ? `<p class="turn">${turnText(v)}</p>` : ''}${action}</section>`;
}

function potPanel(v) {
  const mine = group(v);
  const n = v.rolls.length;
  const last = v.rolls.at(-1);
  const lastText = last === undefined ? 'Waiting for the first roll' : last === 'D' ? 'Doubles! Pot doubled' : last === '7' && !v.dead ? `${roller(v)} 7 for 70` : `${roller(v)} ${last}`;
  let tone = n < g.SAFE_ROLLS ? 'safe' : 'risky', number = v.pot, note = lastText, label = 'In the pot';
  let risk = n < g.SAFE_ROLLS ? `${plural(g.SAFE_ROLLS - n, 'safe roll')} left` : 'A 7 ends the round';
  if (v.dead) [tone, label, note, risk] = ['dead', 'Round over', v.digital ? `${roller(v)} a 7` : 'A 7 was rolled', mine.text];
  else if (v.allBanked) [tone, note, risk] = ['banked', 'Everyone banked', 'Round over'];
  else if (mine.all) [tone, risk] = ['banked', mine.text];
  const chips = v.rolls.map((r, i) => `<li class="${g.isKiller(r, i) ? 'kill' : r === 'D' ? 'dbl' : ''}">${r === 'D' ? '×2' : r}</li>`).join('');
  say(`Round ${v.round}. ${note}. ${v.dead ? '' : `Pot ${number}.`} ${risk}${v.turn ? `. ${turnText(v)}` : ''}`);
  return `<section class="pot ${tone}">
    <p class="pot-top"><span>Round ${v.round} of ${game.total}</span><span>${n ? `Roll ${n}` : ''}</span></p>
    <p class="pot-label">${label}</p>
    <p class="pot-number">${v.dead ? 'BUST' : number}</p>
    <p class="pot-top"><strong>${note}</strong><span>${risk}</span></p>
    <ol class="chips" aria-label="Rolls this round">${chips}</ol></section>`;
}

function standings(v, host) {
  const rows = v.players.map((p) => {
    let status = p.waiting ? 'joins next round' : p.banked ? `banked +${p.gain}` : v.dead ? 'no points' : 'still in';
    if (game.status === 'over') status = '';
    let button = '';
    if (host && game.status === 'playing' && !p.waiting && p.uid !== store.uid) {
      if (p.banked && !v.dead) button = `<button class="small quiet" data-do="unbank" data-uid="${p.uid}" aria-label="Undo bank for ${esc(p.name)}">Undo</button>`;
      else if (v.live && v.rolls.length && !isMine(p.uid)) button = `<button class="small quiet" data-do="bank" data-uid="${p.uid}" aria-label="Bank for ${esc(p.name)}">Bank</button>`;
    }
    if (ui.manage && canRemove(p, host)) button = removeButton(p);
    return `<li class="${isMine(p.uid) ? 'me' : ''} ${p.banked ? 'is-banked' : ''}">
      <span class="rank">${p.rank}</span><span class="who">${esc(p.name)}${tag(p)}<em>${status}</em></span>
      <span class="total">${p.total}</span>${button}</li>`;
  }).join('');
  return `<section class="card"><h2>Standings</h2><ol class="table">${rows}</ol></section>`;
}

function keypad(v) {
  const n = v.rolls.length;
  const key = (value) => {
    const kill = g.isKiller(value, n);
    const label = value === 'D' ? '<b>Double</b><small>' + (n < g.SAFE_ROLLS ? 'from roll 4' : `makes ${v.pot * 2}`) + '</small>'
      : value === 7 ? `<b>7</b><small>${kill ? 'ends round' : '+70'}</small>` : `<b>${value}</b>`;
    return `<button class="key ${kill ? 'kill' : value === 'D' ? 'dbl' : ''}" data-do="roll" data-value="${value}" ${g.canRoll(value, n) ? '' : 'disabled'}>${label}</button>`;
  };
  return `<section class="keypad" aria-label="Enter roll ${n + 1}">${[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 'D'].map(key).join('')}</section>`;
}

function bankButtons(v) {
  const mine = mineOf(v);
  if (!mine.length || !v.live) return '';
  if (mine.length > 1) return `<div class="bank-grid" role="group" aria-label="Bank for your players">${mine.map((p) => {
    const name = `<span>${esc(p.name)}</span>`;
    if (p.waiting) return `<p class="bank-one waiting">${name}<b>From round ${v.round + 1}</b></p>`;
    if (p.banked) return `<p class="bank-one done" data-note="${p.uid}">${name}<b>Banked ${p.gain}</b></p>`;
    return `<button class="bank-one" data-do="bank" data-uid="${p.uid}" ${v.rolls.length ? '' : 'disabled'}>${name}<b>Bank ${v.rolls.length ? v.pot : ''}</b></button>`;
  }).join('')}</div>`;
  const me = mine[0];
  const who = me.uid === store.uid ? '' : `${esc(me.name)}: `;
  if (me.waiting) return `<p class="hint center">${who || 'You\'re '}in from round ${v.round + 1}.</p>`;
  if (me.banked) return `<p class="banked-note" data-note="${me.uid}">${who}Banked ${me.gain}</p>`;
  return `<button class="bank" data-do="bank" data-uid="${me.uid}" ${v.rolls.length ? '' : 'disabled'}>${who}Bank ${v.rolls.length ? v.pot : ''}</button>`;
}

function playScreen(v, host) {
  const canUndo = v.rolls.length || v.round > 1;
  const controls = !host ? '' : `
    ${v.live ? (v.digital ? '' : keypad(v)) : `<button class="primary" data-do="next">${v.lastRound ? 'See final results' : `Start round ${v.round + 1}`}</button>`}`;
  const wait = !host && !v.live ? `<p class="hint center">Waiting for the ${keeper()} to continue.</p>` : '';
  return `${potPanel(v)}${diceTray(v, host)}${controls}${wait}
    <div class="actions ${host && !v.digital ? 'host' : ''}">${bankButtons(v)}
    ${host && !v.digital ? `<button class="undo" data-do="undo" ${canUndo ? '' : 'disabled'}>Undo ${v.rolls.length || !canUndo ? 'roll' : 'new round'}</button>` : ''}</div>
    ${standings(v, host)}
    ${ui.manage ? addPlayer() + invite() : ''}
    <button class="link" data-do="manage">${ui.manage ? 'Done' : host ? 'Add, invite or remove players' : 'Add or invite players'}</button>
    ${host ? '<button class="link" data-do="exit">Exit to home</button>' : '<button class="link" data-do="leave">Leave game</button>'}`;
}

function overScreen(v, host) {
  const names = v.players.filter((p) => p.rank === 1).map((p) => esc(p.name));
  const title = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)} tie!` : `${names[0] || 'Nobody'} wins!`;
  return `<section class="pot safe"><p class="pot-label">Final result</p><p class="winner">${title}</p>
    <p>${v.players[0]?.total ?? 0} points after ${plural(game.total, 'round')}</p></section>
    ${standings(v, host)}
    ${host ? `<button class="primary" data-do="again">Play again</button>${v.digital ? '' : '<button class="link" data-do="undo">Go back to the last round</button>'}`
      : `<p class="hint center">The ${keeper()} can start another game.</p>`}
    <button class="link" data-do="home">Exit to home</button>`;
}

/** Plays an animation only for changes seen live, never on a refresh or an undo. */
function animate(before, now) {
  if (before && now && before.round === now.round && before.n <= now.n) {
    const fresh = now.banked.filter((uid) => !before.banked.includes(uid));
    if (fresh.length) fx.banked(fresh, mineOf(g.view(game)).find((p) => p.uid === fresh[0]).gain);
    if (now.dead && !before.dead) return now.allBanked ? fx.safe() : fx.explode(before.pot);
    if (now.n === before.n + 1) return fx.rolled(before.pot, now.pot, now.last === 'D');
    if (now.n === before.n) return;
  }
  fx.stop();
}

/** When a new digital roll arrives, the dice tumble on the old screen before the result is shown. */
let tumbling = null;
function startTumble() {
  if (!shown || game?.dice !== 'digital' || game.status !== 'playing') return false;
  const v = g.view(game);
  if (v.round !== shown.round || v.rolls.length !== shown.n + 1 || !v.dice || !fx.tumble(v.dice, TUMBLE)) return false;
  // Hold the buttons too, so nobody banks a pot they haven't seen yet.
  document.querySelectorAll('[data-do="bank"], [data-do="unbank"], [data-do="dice"]').forEach((b) => { b.disabled = true; });
  const turn = document.querySelector('.turn');
  if (turn) turn.textContent = v.by === store.uid ? 'You rolled…' : `${nameOf(v, v.by)} rolled…`;
  tumbling = setTimeout(() => { tumbling = null; render(true); }, TUMBLE);
  return true;
}
function stopTumble() { clearTimeout(tumbling); tumbling = null; }

function render(landed = false) {
  if (tumbling || (!landed && startTumble())) return;
  let html, now = null;
  if (!code) html = homeScreen();
  else if (game === undefined) html = '<p class="loading">Loading…</p>';
  else if (!game?.host) html = missingScreen();
  else {
    const v = g.view(game);
    const host = game.host === store.uid;
    const me = v.players.find((p) => p.uid === store.uid);
    if (me) ui.joined = true;
    if (!me && !host) {
      if (ui.joined) toast('You are no longer in this game.');
      ui.joined = false;
      html = joinScreen();
    } else if (game.status === 'lobby') html = lobbyScreen(v, host);
    else if (game.status === 'over') html = overScreen(v, host);
    else {
      if (v.digital && shown?.round === v.round && v.rolls.length > shown.n) {
        ui.rollAt = Date.now() + PAUSE;
        setTimeout(() => render(), PAUSE + 20);
      }
      html = playScreen(v, host);
      now = { round: v.round, n: v.rolls.length, last: v.rolls.at(-1), pot: v.pot, dead: v.dead, allBanked: group(v).all, banked: mineOf(v).filter((p) => p.banked).map((p) => p.uid) };
    }
    keepAwake();
  }
  if (html === lastHtml) return;
  const f = document.activeElement?.dataset || {};
  const typing = $('extra') && { value: $('extra').value, focused: document.activeElement === $('extra') };
  $('app').innerHTML = lastHtml = html;
  if (typing && $('extra')) { // a roll arriving mid-word shouldn't wipe what's being typed
    $('extra').value = typing.value;
    if (typing.focused) $('extra').focus({ preventScroll: true });
  }
  if (f.do) [...document.querySelectorAll(`[data-do="${f.do}"]`)]
    .find((b) => b.dataset.value === f.value && b.dataset.uid === f.uid)?.focus({ preventScroll: true });
  animate(shown, now);
  shown = now;
}

// ---------- moving between games ----------
function open(newCode, resuming = false) {
  stopWatching();
  code = newCode; game = newCode ? undefined : null;
  ui.manage = ui.joined = false;
  shown = null; ui.rollAt = 0; stopTumble(); fx.stop();
  history.replaceState(null, '', code ? `?g=${code}` : location.pathname);
  stopWatching = code ? store.watch(code, (data) => {
    game = data;
    if (inGame()) saved.set();
    else if (resuming) return open(null); // that game is gone, or this phone was removed from it
    resuming = false;
    render();
  },
    () => { toast('Lost access to the game. Refresh to try again.'); }) : () => {};
  render();
  scrollTo(0, 0);
}

async function save(patch, failed = 'That didn\'t save. Try again.') {
  if (!patch) return;
  try { await store.update(code, patch); } catch (e) { console.warn(e); toast(failed); }
}

const player = (name, from) => ({ name, from, at: store.timestamp });

async function createGame(form) {
  const name = g.cleanName(form.get('name'));
  if (!name) return toast('Enter your name.');
  const fresh = { host: store.uid, createdAt: store.timestamp, status: 'lobby', total: Number(form.get('total')), round: 1, dice: form.get('dice') };
  if (form.get('playing')) fresh.players = { [store.uid]: player(name, 1) };
  for (let i = 0; i < 12; i++) {
    const tryCode = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
    const old = await store.get(tryCode);
    if (old && old.createdAt > Date.now() - 25 * 3600e3) continue; // still in use
    await store.create(tryCode, fresh);
    return open(tryCode);
  }
  toast('No free game codes right now. Try again.');
}

const nameTaken = (name) => Object.values(game.players || {}).some((p) => p.name.toLowerCase() === name.toLowerCase());

const forms = {
  code: (form) => open(form.get('code')),
  create: createGame,
  join: (form) => {
    const name = g.cleanName(form.get('name'));
    if (!name) return toast('Enter your name.');
    if (nameTaken(name)) return toast('Someone is already using that name.');
    return save({ [`players/${store.uid}`]: player(name, g.joinRound(game)) }, 'Couldn\'t join. Try again.');
  },
  extra: (form) => {
    const name = g.cleanName(form.get('name'));
    const slot = g.extraSlot(game, store.uid);
    if (!name || !slot) return toast(name ? 'Your phone is full.' : 'Enter a name.');
    if (nameTaken(name)) return toast('Someone is already using that name.');
    $('extra').value = '';
    return save({ [`players/${slot}`]: player(name, g.joinRound(game)) }, `Couldn't add ${name}. Try again.`);
  },
};

const actions = {
  home: () => { saved.clear(); open(null); },
  exit: () => { if (confirm(`Exit to home? The game stays open. Enter code ${code} on this device to come back.`)) actions.home(); },
  install: async () => { const p = installPrompt; installPrompt = null; await p.prompt(); render(); },
  manage: () => { ui.manage = !ui.manage; render(); },
  start: () => save({ status: 'playing' }),
  roll: (d) => save(g.roll(game, d.value)),
  dice: async () => {
    const { turn } = g.view(game);
    if (ui.rolling || !turn) return;
    if (!isMine(turn) && !confirm(`Roll for ${game.players[turn].name}?`)) return;
    ui.rolling = true;
    await save(g.rollDice(game, turn, fx.randomDie(), fx.randomDie()), 'That roll didn\'t count. Try again.');
    ui.rolling = false;
    render();
  },
  undo: () => save(g.undo(game)),
  next: () => save(g.next(game)),
  again: () => save(g.again(game)),
  bank: (d) => save(g.bank(game, d.uid), 'Too late! The next roll was already in.'),
  unbank: (d) => save(g.unbank(game, d.uid)),
  remove: (d) => {
    const patch = g.removal(game, d.uid);
    const others = Object.keys(patch).length - 1;
    if (confirm(`Remove ${game.players[d.uid].name}${others ? ` and the ${plural(others, 'player')} on their phone` : ''} from the game?`)) return save(patch);
  },
  leave: async () => {
    const patch = g.removal(game, store.uid);
    if (!confirm(Object.keys(patch).length > 1 ? 'Leave this game? The players on your phone will leave too.' : 'Leave this game?')) return;
    ui.joined = false;
    await save(patch);
    actions.home();
  },
  share: async () => {
    const url = joinLink();
    if (navigator.share) return navigator.share({ title: 'Join my Bank game', url }).catch(() => {});
    try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch { prompt('Copy this link:', url); }
  },
};

$('app').addEventListener('click', (e) => {
  const button = e.target.closest('[data-do]');
  if (button) actions[button.dataset.do](button.dataset);
});
$('app').addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = e.target.querySelector('button');
  button.disabled = true;
  try { await forms[e.target.dataset.form](new FormData(e.target)); }
  catch (err) { console.error(err); toast('Something went wrong. Check your connection and try again.'); }
  button.disabled = false;
});

// ---------- start ----------
try {
  store = await openStore();
  let wasOnline = false, timer;
  store.onConnection((on) => {
    clearTimeout(timer);
    if (on) { wasOnline = true; $('offline').hidden = true; }
    else timer = setTimeout(() => { $('offline').hidden = false; }, wasOnline ? 1500 : 6000);
  });
  const fromLink = new URLSearchParams(location.search).get('g');
  if (/^\d{4}$/.test(fromLink || '')) open(fromLink);
  else open(saved.get(), true);
} catch (e) {
  console.error(e);
  $('app').innerHTML = `${brand}<section class="card"><h2>${e.message === 'NOT_CONFIGURED' ? 'Almost ready' : 'Couldn\'t connect'}</h2>
    <p>${e.message === 'NOT_CONFIGURED' ? 'This site still needs its Firebase settings. See README.md, step 1.' : 'Check your internet connection, then refresh the page.'}</p></section>`;
}
