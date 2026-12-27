// Animations only. Nothing here changes the game, and all of it is skipped for people who prefer reduced motion.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const CHARGE = 450, BURST = 1500; // milliseconds: shake first, then fly apart
const rand = (a, b) => a + Math.random() * (b - a);

let stopExplosion = () => {};
let countFrame;

export function stop() {
  stopExplosion();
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

/** The unbanked pot shakes, swells and blows apart, then BUST slams in. */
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
  const sparks = Array.from({ length: 70 }, () => {
    const a = rand(0, Math.PI * 2), s = rand(150, 780);
    return { vx: Math.cos(a) * s, vy: Math.sin(a) * s - 160, r: rand(1.5, 4.5), color: ['#ffd34d', '#ff8a2b', '#ff4b3a', '#fff'][Math.floor(rand(0, 4))] };
  });

  const canvas = document.createElement('canvas');
  canvas.className = 'fx'; canvas.setAttribute('aria-hidden', 'true');
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  const cx = box.left + w / 2, cy = box.top + h / 2;
  let frame, begin;
  stopExplosion = () => { cancelAnimationFrame(frame); canvas.remove(); stopExplosion = () => {}; };

  const draw = (now) => {
    begin ??= now;
    const t = now - begin;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    if (t < CHARGE) {
      const k = t / CHARGE, shake = 2 + k * 9;
      ctx.translate(cx + rand(-shake, shake), cy + rand(-shake, shake));
      ctx.scale(1 + k * k * 0.3, 1 + k * k * 0.3);
      ctx.drawImage(image, -w / 2, -h / 2, w, h);
    } else if (t < CHARGE + BURST) {
      const s = (t - CHARGE) / 1000, k = (t - CHARGE) / BURST;
      const drag = (1 - Math.exp(-2.2 * s)) / 2.2, fall = 720 * s * s;
      const ring = Math.min(1, s / 0.45);
      if (ring < 1) {
        ctx.globalAlpha = 1 - ring; ctx.lineWidth = 14 * (1 - ring); ctx.strokeStyle = '#ffd34d';
        ctx.beginPath(); ctx.arc(cx, cy, 20 + ring * 230, 0, 7); ctx.stroke();
      }
      ctx.globalAlpha = Math.min(1, (1 - k) * 2);
      for (const p of sparks) {
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(cx + p.vx * drag, cy + p.vy * drag + fall * 0.6, p.r * (1 - k * 0.6), 0, 7); ctx.fill();
      }
      for (const p of shards) {
        ctx.save();
        ctx.translate(box.left + p.x + p.vx * drag * 1.5, box.top + p.y + p.vy * drag * 1.5 + fall);
        ctx.rotate(p.spin * s); ctx.scale(1.3, 1.3);
        ctx.beginPath(); p.tri.forEach(([x, y]) => ctx.lineTo(x - p.x, y - p.y)); ctx.clip();
        ctx.drawImage(image, -p.x, -p.y, w, h);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    } else return stopExplosion();
    frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);
}

/** A 7 landed but this player's points are already locked in. */
export function safe() {
  stop();
  replay(document.querySelector('.pot'), 'phew');
}

/** The pot counts up to its new value. */
export function rolled(from, to, doubled) {
  stop();
  const number = document.querySelector('.pot-number');
  if (!number || calm()) return;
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

export function banked() {
  replay(document.querySelector('.banked-note'), 'stamp');
}
