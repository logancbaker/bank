// Animations only. Nothing here changes the game, and all of it is skipped for people who prefer reduced motion.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const CHARGE = 450; // milliseconds the pot shakes before it blows
const rand = (a, b) => a + Math.random() * (b - a);

const clamp = (x) => Math.min(1, Math.max(0, x));
/** 0 before `from`, 1 after `to`, smooth in between. */
const ease = (t, from, to) => { const k = clamp((t - from) / (to - from)); return k * k * (3 - 2 * k); };
const pop = (t, from, to) => { const k = clamp((t - from) / (to - from)) - 1; return 1 + 2.7 * k ** 3 + 1.7 * k * k; }; // overshoots a little

let stopScene = () => {};
let countFrame;

export function stop() {
  stopScene();
  cancelAnimationFrame(countFrame);
}

function replay(el, name) {
  if (!el) return;
  el.classList.remove(name);
  void el.offsetWidth; // restarts the CSS animation
  el.classList.add(name);
}

/** Cuts the drawn number into small triangles, dropping the empty ones. */
function shatter(image, w, h, dpr) {
  const size = 13, cols = Math.ceil(w / size), rows = Math.ceil(h / size);
  const { data } = image.getContext('2d').getImageData(0, 0, image.width, image.height);
  const inked = (x, y) => data[(Math.min(image.height - 1, Math.max(0, Math.round(y * dpr))) * image.width
    + Math.min(image.width - 1, Math.max(0, Math.round(x * dpr)))) * 4 + 3] > 0;
  const points = [];
  for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) points.push([c * size + rand(-4, 4), r * size + rand(-4, 4)]);
  const at = (r, c) => points[r * (cols + 1) + c];
  const shards = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const [a, b, d, e] = [at(r, c), at(r, c + 1), at(r + 1, c), at(r + 1, c + 1)];
    for (const tri of [[a, b, d], [b, e, d]]) {
      const x = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, y = (tri[0][1] + tri[1][1] + tri[2][1]) / 3;
      if (!inked(x, y) && !tri.some((p) => inked(...p))) continue;
      const angle = Math.atan2(y - h / 2, x - w / 2) + rand(-0.5, 0.5), speed = rand(120, 560);
      shards.push({ tri, x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 190, spin: rand(-9, 9) });
    }
  }
  return shards;
}

/** Runs draw(ctx, milliseconds) on a see-through layer over the page. Taps go straight through it. */
function scene(length, draw) {
  stopScene();
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const canvas = document.createElement('canvas');
  canvas.className = 'fx'; canvas.setAttribute('aria-hidden', 'true');
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  let frame, begin;
  stopScene = () => { cancelAnimationFrame(frame); canvas.remove(); stopScene = () => {}; };
  const tick = (now) => {
    begin ??= now;
    if (now - begin >= length) return stopScene();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    ctx.save(); draw(ctx, now - begin); ctx.restore();
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
}

// ---------- drawings ----------
function sprite(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w * 3; c.height = h * 3;
  const x = c.getContext('2d');
  x.scale(3, 3); x.textAlign = 'center'; x.textBaseline = 'middle';
  paint(x);
  return { image: c, w, h };
}
const disc = (x, cx, cy, r, color) => { x.fillStyle = color; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); };
let money;
const cash = () => money ||= {
  bill: sprite(46, 24, (x) => {
    x.fillStyle = '#2f8f57'; x.fillRect(0, 0, 46, 24);
    x.strokeStyle = '#c9f2d3'; x.lineWidth = 1.5; x.strokeRect(2.5, 2.5, 41, 19);
    disc(x, 23, 12, 7.5, '#c9f2d3');
    x.fillStyle = '#1d6b3d'; x.font = '800 12px system-ui'; x.fillText('$', 23, 12.5);
  }),
  coin: sprite(20, 20, (x) => {
    disc(x, 10, 10, 10, '#c98a12'); disc(x, 10, 10, 8.3, '#ffd34d');
    x.fillStyle = '#a86d06'; x.font = '800 12px system-ui'; x.fillText('$', 10, 10.5);
  }),
};

/** Money that arcs from around (x, y) to an opening at (tx, ty). Times are in milliseconds. */
function throwCash(count, { x, y, spread, tx, ty, room, start, first, last, high }) {
  return Array.from({ length: count }, (_, i) => ({
    art: i % 5 < 3 ? cash().bill : cash().coin,
    x0: x + rand(-50, 50), y0: y + rand(-15, 15),
    x1: tx + rand(-spread, spread), y1: Math.min(y, ty) - rand(high / 3, high),
    x2: tx + rand(-room, room), y2: ty + rand(-4, 6),
    start: start + (i / count) * (last - first) * 0.4, land: rand(first, last),
    turn: rand(-7, 7), flip: rand(5, 11), angle: rand(0, 6.3), size: rand(0.85, 1.15),
  }));
}
function drawPiece(ctx, p, x, y, scale, t) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(p.angle + p.turn * t / 1000);
  const tilt = Math.cos(p.flip * t / 1000); // turning over in the air
  ctx.scale(scale * p.size * (Math.abs(tilt) < 0.15 ? 0.15 : tilt), scale * p.size);
  ctx.drawImage(p.art.image, -p.art.w / 2, -p.art.h / 2, p.art.w, p.art.h);
  ctx.restore();
}
/** Draws a piece still in the air. `shrink` is its size on arrival. */
function drawFlying(ctx, p, t, shrink) {
  if (t < p.start || t >= p.land) return;
  const k = ((t - p.start) / (p.land - p.start)) ** 1.15, q = 1 - k;
  drawPiece(ctx, p, q * q * p.x0 + 2 * q * k * p.x1 + k * k * p.x2, q * q * p.y0 + 2 * q * k * p.y1 + k * k * p.y2,
    Math.min(1, 0.4 + k * 4) * (1 - (1 - shrink) * k ** 3), t);
}

/** Darkens the bottom of the page so the scene stands out in light and dark mode. */
function dim(ctx, amount) {
  const g = ctx.createLinearGradient(0, innerHeight - 330, 0, innerHeight);
  g.addColorStop(0, 'rgba(8,14,12,0)'); g.addColorStop(0.5, `rgba(8,14,12,${0.72 * amount})`); g.addColorStop(1, `rgba(8,14,12,${0.85 * amount})`);
  ctx.fillStyle = g; ctx.fillRect(0, innerHeight - 330, innerWidth, 330);
}
function fillStroke(ctx, fill, stroke = '#7f97a3', width = 2) {
  ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke();
}

// The toilet's (0, 0) is the middle of the bowl opening. Money is drawn between the back and the front.
function toiletBack(ctx, flush, spin) {
  ctx.beginPath(); ctx.roundRect(-74, -112, 148, 104, 12); fillStroke(ctx, '#e6eef1');
  ctx.beginPath(); ctx.roundRect(-80, -122, 160, 17, 8); fillStroke(ctx, '#fff');
  ctx.save(); ctx.translate(-62, -88); ctx.rotate(flush * 0.75);
  ctx.beginPath(); ctx.roundRect(-4, -4, 27, 8, 4); fillStroke(ctx, '#ffd34d', '#a86d06', 1.5); ctx.restore();
  ctx.beginPath(); ctx.roundRect(-50, -84, 100, 88, [48, 48, 10, 10]); fillStroke(ctx, '#fff');
  ctx.beginPath(); ctx.ellipse(0, 0, 68, 25, 0, 0, 7); fillStroke(ctx, '#fff');
  ctx.beginPath(); ctx.ellipse(0, 0, 52, 16, 0, 0, 7); fillStroke(ctx, '#4db5e6', '#2b86b3');
  ctx.strokeStyle = '#d5f1ff'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  if (flush > 0) for (let i = 0; i < 4; i++) {
    const r = 1 - i * 0.23, a = spin * (1 + i * 0.3) + i * 1.7;
    ctx.beginPath(); ctx.ellipse(0, 1, 46 * r, 13 * r, 0, a, a + 2.4); ctx.stroke();
  }
  if (flush > 0) { ctx.beginPath(); ctx.ellipse(0, 1, 11 * flush, 4 * flush, 0, 0, 7); ctx.fillStyle = '#123e54'; ctx.fill(); }
}
function toiletFront(ctx) {
  ctx.beginPath();
  ctx.moveTo(-68, 0); ctx.lineTo(-52, 0); ctx.ellipse(0, 0, 52, 16, 0, Math.PI, 0, true); ctx.lineTo(68, 0);
  ctx.bezierCurveTo(66, 48, 38, 46, 40, 92); ctx.lineTo(-40, 92); ctx.bezierCurveTo(-38, 46, -66, 48, -68, 0);
  fillStroke(ctx, '#fff');
  ctx.beginPath(); ctx.ellipse(0, 0, 68, 25, 0, 0, Math.PI); ctx.stroke();
}

// The bag's (0, 0) is the middle of its mouth. `tied` goes from 0 (open) to 1 (cinched shut).
function bagBack(ctx, tied) {
  ctx.beginPath(); ctx.ellipse(0, 0, 36 - 20 * tied, 10 - 5 * tied, 0, 0, 7); fillStroke(ctx, '#4a2f12', '#5d3c17');
}
function bagFront(ctx, tied) {
  const mouth = 36 - 20 * tied, neck = 30 - 19 * tied;
  ctx.beginPath();
  ctx.moveTo(-mouth, 0); ctx.ellipse(0, 0, mouth, 10 - 5 * tied, 0, Math.PI, 0, true);
  ctx.lineTo(neck, 22); ctx.bezierCurveTo(74, 44, 82, 122, 46, 126);
  ctx.lineTo(-46, 126); ctx.bezierCurveTo(-82, 122, -74, 44, -neck, 22); ctx.closePath();
  fillStroke(ctx, '#c68b45', '#5d3c17', 3);
  ctx.beginPath(); ctx.roundRect(-neck - 3, 17, neck * 2 + 6, 9, 4); fillStroke(ctx, '#ffd34d', '#5d3c17', 2);
  ctx.fillStyle = '#5d3c17'; ctx.font = '800 54px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('$', 0, 80);
}

// ---------- scenes ----------
/** The unbanked pot blows up into cash, which falls into a toilet and is flushed. */
export function explode(pot) {
  stop();
  const panel = document.querySelector('.pot'), number = document.querySelector('.pot-number');
  if (!panel || calm()) return;
  panel.scrollIntoView({ block: 'nearest' });
  navigator.vibrate?.([40, 40, 40, 40, 40, 200, 180]);

  // Measure before adding the class: its animation scales the number.
  const box = number.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
  panel.classList.add('boom');
  const w = box.width, h = box.height;
  const image = document.createElement('canvas');
  image.width = w * dpr; image.height = h * dpr;
  const ink = image.getContext('2d', { willReadFrequently: true });
  const css = getComputedStyle(number);
  ink.scale(dpr, dpr);
  ink.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
  ink.fillStyle = '#fff'; ink.textAlign = 'center'; ink.textBaseline = 'middle';
  ink.fillText(pot, w / 2, h / 2, w);
  const shards = shatter(image, w, h, dpr);

  const cx = box.left + w / 2, cy = box.top + h / 2, bowl = innerHeight - 100;
  const FLUSH = 2450, GONE = 3500, END = 4000;
  const pieces = throwCash(46, { x: cx, y: cy, spread: Math.min(230, innerWidth * 0.55), tx: cx, ty: bowl, room: 34, start: CHARGE, first: 1250, last: 2250, high: 190 });
  for (const p of pieces) { p.start = CHARGE; p.around = rand(0, 6.3); p.out = rand(0.25, 0.8); }

  scene(END, (ctx, t) => {
    const there = ease(t, 350, 800) - ease(t, GONE + 100, END);
    if (there > 0) dim(ctx, there);
    if (t < CHARGE) {
      const k = t / CHARGE, shake = 2 + k * 9;
      ctx.translate(cx + rand(-shake, shake), cy + rand(-shake, shake));
      ctx.scale(1 + k * k * 0.3, 1 + k * k * 0.3);
      ctx.drawImage(image, -w / 2, -h / 2, w, h);
      return;
    }
    const flush = ease(t, FLUSH, FLUSH + 180) - ease(t, GONE - 150, GONE);
    const spin = ((t - FLUSH) / 1000) ** 2 * 9 + (t - FLUSH) / 160;
    const rattle = flush * 1.6, top = bowl + (1 - there) * 260;
    ctx.save(); ctx.translate(cx + rand(-rattle, rattle), top);
    toiletBack(ctx, flush, spin);
    for (const p of pieces) { // floating, then circling the drain
      if (t < p.land || t > GONE) continue;
      const drain = 1 - ease(t, FLUSH + 150, GONE - 200), a = p.around + (t > FLUSH ? spin : 0);
      if (drain <= 0.02) continue;
      drawPiece(ctx, { ...p, flip: 0 }, Math.cos(a) * 44 * p.out * drain, 1 + Math.sin(a) * 12 * p.out * drain, 0.55 * (0.25 + drain * 0.75), t > FLUSH ? t : p.land);
    }
    ctx.restore();
    for (const p of pieces) drawFlying(ctx, p, t, 0.55);
    ctx.save(); ctx.translate(cx, top);
    for (const p of pieces) { // splashes
      const s = (t - p.land) / 380;
      if (s < 0 || s > 1) continue;
      for (const side of [-1, 0.2, 1]) disc(ctx, p.x2 - cx + side * 26 * s, -38 * s + 46 * s * s, 3.2 * (1 - s), '#8fdcff');
    }
    toiletFront(ctx);
    ctx.restore();

    const s = (t - CHARGE) / 1000, k = s / 1.3;
    if (k >= 1) return;
    const drag = (1 - Math.exp(-2.2 * s)) / 2.2, fall = 720 * s * s, ring = Math.min(1, s / 0.45);
    if (ring < 1) {
      ctx.globalAlpha = 1 - ring; ctx.lineWidth = 14 * (1 - ring); ctx.strokeStyle = '#ffd34d';
      ctx.beginPath(); ctx.arc(cx, cy, 20 + ring * 230, 0, 7); ctx.stroke();
    }
    ctx.globalAlpha = Math.min(1, (1 - k) * 2);
    for (const p of shards) {
      ctx.save();
      ctx.translate(box.left + p.x + p.vx * drag * 1.5, box.top + p.y + p.vy * drag * 1.5 + fall);
      ctx.rotate(p.spin * s); ctx.scale(1.3, 1.3);
      ctx.beginPath(); p.tri.forEach(([x, y]) => ctx.lineTo(x - p.x, y - p.y)); ctx.clip();
      ctx.drawImage(image, -p.x, -p.y, w, h);
      ctx.restore();
    }
  });
}

/** Cash flies from the pot into a money bag, which is tied shut and shows the amount. */
function bagIt(amount) {
  const number = document.querySelector('.pot-number');
  if (!number || calm()) return;
  const box = number.getBoundingClientRect();
  const cx = box.left + box.width / 2, cy = Math.max(-30, box.top + box.height / 2), mouth = innerHeight - 165;
  const TIE = 1250, LEAVE = 2050, END = 2350;
  const pieces = throwCash(24, { x: cx, y: cy, spread: Math.min(150, innerWidth * 0.36), tx: cx, ty: mouth + 8, room: 14, start: 120, first: 550, last: 1150, high: 70 });
  scene(END, (ctx, t) => {
    const there = pop(t, 0, 320) - ease(t, LEAVE, END), tied = ease(t, TIE, TIE + 160);
    dim(ctx, clamp(there) * 0.3); // light, because other players may still need their Bank buttons
    const landed = pieces.filter((p) => t >= p.land);
    const thump = landed.reduce((sum, p) => sum + Math.max(0, 1 - (t - p.land) / 130), 0);
    const hop = Math.sin(clamp((t - TIE) / 320) * Math.PI) * 16;
    const full = 0.8 + 0.2 * landed.length / pieces.length, squash = Math.min(0.09, thump * 0.035);
    const place = (part) => {
      ctx.save(); ctx.translate(cx, innerHeight - 24 + (1 - there) * 220 - hop);
      ctx.scale(full * (1 + squash), full * (1 - squash)); ctx.translate(0, -126);
      part(ctx, tied); ctx.restore();
    };
    place(bagBack);
    for (const p of pieces) drawFlying(ctx, p, t, 0.6);
    place(bagFront);
    if (t > TIE) {
      const size = pop(t, TIE, TIE + 260), y = mouth - 38 + (1 - there) * 220;
      ctx.translate(cx, y - hop); ctx.scale(size, size);
      ctx.font = '800 46px ui-rounded, system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round'; ctx.lineWidth = 9; ctx.strokeStyle = '#14231d'; ctx.strokeText(`+${amount}`, 0, 0);
      ctx.fillStyle = '#ffd34d'; ctx.fillText(`+${amount}`, 0, 0);
    }
  });
}

// ---------- dice ----------
/** A fair 1 to 6. */
export function randomDie() {
  const byte = new Uint8Array(1);
  do crypto.getRandomValues(byte); while (byte[0] >= 252); // 252 is a multiple of 6, so every side is equally likely
  return byte[0] % 6 + 1;
}
const TURN = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };
/** The rotation that brings a face to the front, after some whole spins. */
export const facing = (value, x = 0, y = 0) => `rotateX(${TURN[value][0] + 360 * x}deg) rotateY(${TURN[value][1] + 360 * y}deg)`;

/** Rolls the dice on screen to `values`. Returns false if there's nothing to animate. */
export function tumble(values, time) {
  const cubes = document.querySelectorAll('.cube');
  if (cubes.length !== 2 || calm()) return false;
  navigator.vibrate?.([20, 60, 20, 60, 30]);
  cubes.forEach((cube, i) => {
    cube.style.transition = `transform ${time - 120 + i * 90}ms cubic-bezier(.15, .6, .25, 1)`;
    cube.style.transform = facing(values[i], i ? -2 : 2, i ? 3 : -2);
    cube.parentElement.animate([{ transform: 'none' }, { transform: 'translateY(-34px) scale(1.12)', offset: 0.3 }, { transform: 'none', offset: 0.65 },
      { transform: 'translateY(-9px)', offset: 0.78 }, { transform: 'none' }], { duration: time - 100, easing: 'ease-in-out' });
  });
  return true;
}

/** A 7 landed but this player's points are already locked in. */
export function safe() {
  replay(document.querySelector('.pot'), 'phew');
}

/** The pot counts up to its new value. */
export function rolled(from, to, doubled) {
  cancelAnimationFrame(countFrame); // a money bag still on screen gets to finish
  const number = document.querySelector('.pot-number');
  if (!number || calm() || document.hidden) return; // hidden pages don't animate, so show the final number
  replay(number, doubled ? 'doubled' : 'bump');
  const start = performance.now(), time = doubled ? 550 : 320;
  number.textContent = from;
  const step = (now) => {
    const k = Math.min(1, Math.max(0, (now - start) / time));
    number.textContent = Math.round(from + (to - from) * (1 - (1 - k) ** 3));
    if (k < 1) countFrame = requestAnimationFrame(step);
  };
  countFrame = requestAnimationFrame(step);
}

export function banked(uids, amount) {
  bagIt(amount);
  for (const uid of uids) replay(document.querySelector(`[data-note="${uid}"]`), 'stamp');
}
