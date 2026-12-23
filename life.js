// Everything alive in the film that is not the sky or the figure: ground, grass, wind, dust, trees, bridge, fish, birds.
// Every function is a pure function of time, so pause and scrub just work. All drawing is canvas 2D in CSS px.
const TAU = Math.PI * 2, { sin, cos, abs, min, max, floor, hypot, PI } = Math;
export const rngOf = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const H = Float32Array.from({ length: 4096 }, rngOf(99)), h = (i) => H[((i % 4096) + 4096) & 4095];
const mod = (a, b) => ((a % b) + b) % b, clamp = (v, a = 0, b = 1) => max(a, min(b, v)), mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
// moving gust fronts, 0..1; they travel left with the wind
export const gust = (x, t, w = 1) => { const a = sin(x * 0.0052 + t * 2.1 * w), b = sin(x * 0.0113 + t * 3.2 * w + 1.3), c = sin(x * 0.0019 + t * 0.9 * w + 4); return clamp(0.5 + 0.27 * a + 0.13 * b + 0.22 * c); };

const poly = (c, pts) => { c.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) c.lineTo(pts[i][0], pts[i][1]); c.closePath(); };
const fillP = (c, col, ...ps) => { c.fillStyle = col; c.beginPath(); for (const p of ps) poly(c, p); c.fill(); };
// tapered brush stroke with a ragged edge
function brush(c, pts, ws, seed = 0, rag = 0.12) {
  const L = [], R = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[max(0, i - 1)], b = pts[min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], d = hypot(dx, dy) || 1;
    const u = (i / (n - 1)) * (ws.length - 1), k = floor(u), w = mix(ws[k], ws[min(ws.length - 1, k + 1)], u - k) / 2;
    const w1 = w * (1 + (h(seed + i * 2) - 0.5) * 2 * rag), w2 = w * (1 + (h(seed + i * 2 + 1) - 0.5) * 2 * rag);
    L.push([pts[i][0] - (dy / d) * w1, pts[i][1] + (dx / d) * w1]); R.push([pts[i][0] + (dy / d) * w2, pts[i][1] - (dx / d) * w2]);
  }
  poly(c, L.concat(R.reverse()));
}
const curve = (P, n = 6) => { const o = []; for (let i = 0; i < P.length - 1; i++) { const a = P[max(0, i - 1)], b = P[i], d = P[i + 1], e = P[min(P.length - 1, i + 2)]; for (let j = 0; j < n; j++) { const t = j / n, t2 = t * t, t3 = t2 * t; o.push([0, 1].map((k) => 0.5 * (2 * b[k] + (d[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * d[k] - e[k]) * t2 + (3 * b[k] - a[k] - 3 * d[k] + e[k]) * t3))); } } o.push(P.at(-1)); return o; };
const ink = (c, col, pts, ws, seed, rag) => { c.fillStyle = col; c.beginPath(); brush(c, pts, ws, seed, rag); c.fill(); };
const line = (x0, y0, x1, y1, n = 10, sag = 0) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [mix(x0, x1, t), mix(y0, y1, t) + sag * 4 * t * (1 - t)]; });
function layer(w, hh, dpr, draw) { const c = new OffscreenCanvas(Math.ceil(w * dpr), Math.ceil(hh * dpr)), x = c.getContext("2d"); x.scale(dpr, dpr); draw(x, w, hh); return { c, w, h: hh }; }
// horizontally tiling layer: contents are drawn at -w, 0 and +w so nothing is cut at the seam
const tile = (w, hh, dpr, draw) => layer(w, hh, dpr, (x) => { for (const o of [-w, 0, w]) { x.save(); x.translate(o, 0); draw(x, w, hh); x.restore(); } });
function scrollTile(c, T, vw, pos, y, a = 1) { c.globalAlpha = a; for (let x = -mod(pos, T.w); x < vw; x += T.w) c.drawImage(T.c, x, y, T.w, T.h); c.globalAlpha = 1; }
const per = (W, base, ts) => (x) => base + ts.reduce((s, [a, k, p]) => s + a * sin((TAU * k * x) / W + p), 0);

// ---------- grass: thousands of blades, bending as gust fronts pass; blades under a front catch the light ----------
export function grass(c, t, o) {
  const { vw, n, y, hgt, w, cols, seed = 0, scroll = 0, wind = 1, lean = 0.35, x0 = -80, x1 = vw + 80 } = o, W = x1 - x0;
  const B = cols.map(() => new Path2D()), PL = o.plume && new Path2D();
  for (let i = 0; i < n; i++) {
    const wx = mod(h(seed + i) * W + (i / n) * W - scroll, W), x = x0 + wx, r = h(seed + i + 777), g = gust(x + scroll * 0.25, t + r * 0.12, wind);
    const y0 = typeof y === "function" ? y(x) + h(seed + i + 55) * (o.spread ?? 10) : y + h(seed + i + 55) * (o.spread ?? 10);
    const hh = hgt * (0.45 + 0.75 * r) * (o.shape ? o.shape(x) : 1); if (hh < 2) continue;
    const flut = 0.07 * sin(t * (4.5 + 3 * r) + i), b = clamp(lean + 0.75 * g * wind * 0.8 + flut, -0.2, 1.25), tx = x - sin(b) * hh, ty = y0 - cos(b) * hh, mx = x - sin(b * 0.35) * hh * 0.55, my = y0 - cos(b * 0.35) * hh * 0.58, ww = w * (0.6 + 0.7 * r);
    const p = B[g > 0.72 && cols.length > 2 ? 2 + (i % (cols.length - 2)) : i % min(2, cols.length)];
    p.moveTo(x, y0 + 4); p.quadraticCurveTo(mx - ww * 0.62, my, tx, ty); p.quadraticCurveTo(mx + ww * 0.62, my, x, y0 + 4);
    if (o.ears && r > (PL ? 0.88 : 0.84)) { const q = b + 0.3, L = hh * 0.4, P = PL || p; for (let k = 0; k < 9; k++) { const f = k / 9, ax = mix(mx, tx, 0.62 + 0.38 * f), ay = mix(my, ty, 0.62 + 0.38 * f), e = q + 0.42 * (1 - f) + 0.08 * sin(t * 4.5 + i + k), l = L * (0.5 + 0.4 * f + 0.15 * sin(k * 1.7)), dx = -sin(e) * l, dy = -cos(e) * l; P.moveTo(ax, ay); P.quadraticCurveTo(ax + dx * 0.45, ay + dy * 0.75 - ww * 0.22, ax + dx, ay + dy * 0.8); P.quadraticCurveTo(ax + dx * 0.5, ay + dy * 0.6 + ww * 0.25, ax, ay + ww * 0.2); } } // silky fan of strands
  }
  B.forEach((p, i) => { c.fillStyle = cols[i]; c.fill(p); }); if (PL) { c.fillStyle = o.plume; c.fill(PL); }
}

// ---------- wind you can see ----------
export function windLines(c, t, o) {
  const { vw, vh, n, speed, col, seed = 0, y0 = 0, y1 = 0.8, thick = 3.2 } = o; c.fillStyle = col;
  for (let i = 0; i < n; i++) {
    const r = h(seed + i * 3), r2 = h(seed + i * 3 + 1), len = vw * (0.22 + 0.5 * r), span = vw + len * 2 + vw * r2 * 0.9, v = speed * (0.75 + 0.6 * r2), run = t * v + r * span * 7, lap = floor(run / span);
    const hx = vw + len * 0.2 - mod(run, span), by = vh * mix(y0, y1, h(seed + i * 17 + lap * 31)), amp = 6 + 20 * h(i + lap * 7), curl = h(i * 5 + lap * 11) > 0.62, k = 0.0065 + 0.004 * r, pts = [];
    if (hx + len < -80 || hx > vw + 80) continue;
    for (let j = 0; j <= 22; j++) { const u = j / 22, x = hx + u * len; pts.push([x, by + sin(x * k + t * 2 + i) * amp * (0.4 + u)]); }
    if (curl) { const [cx, cy] = pts[0], R = 13 + 15 * r, head = []; for (let j = 0; j <= 14; j++) { const a = -PI / 2 - (j / 14) * PI * 1.75, q = R * (1 - (j / 14) * 0.55); head.push([cx + cos(a) * q, cy - R - sin(a) * q]); } // the head rolls up into a hook
      pts.unshift(...head.reverse()); }
    c.globalAlpha = 0.35 + 0.35 * r2; c.beginPath(); brush(c, pts, [0.4, thick * (0.7 + r), thick * 0.8, 0.3], seed + i, 0.1); c.fill();
  }
  c.globalAlpha = 1;
}
// grit: every grain is a streak as long as it travels in one drawing
export function grit(c, t, o) {
  const { vw, n, speed, y0, y1, cols, seed = 0, size = 2, streak = 0.03 } = o;
  const B = cols.map(() => new Path2D());
  for (let i = 0; i < n; i++) {
    const r = h(seed + i), r2 = h(seed + i + 1500), v = speed * (0.6 + 0.9 * r2), span = vw + 300, x = vw + 150 - mod(t * v + r * span * 13, span), lift = h(seed + i + 700) ** 2;
    const y = mix(y1, y0, lift) + sin(t * (5 + 6 * r) + i) * (4 + 16 * r2), l = v * streak * (0.6 + r), s = size * (0.4 + 1.1 * r2 * r2) , dy = cos(t * (5 + 6 * r) + i) * 3;
    const p = B[i % cols.length]; p.moveTo(x - s, y); p.lineTo(x, y - s * 0.6); p.lineTo(x + l, y + dy); p.lineTo(x, y + s * 0.6); p.closePath();
  }
  B.forEach((p, i) => { c.fillStyle = cols[i]; c.fill(p); });
}
// leaves and petals tumbling in the wind
export function leaves(c, t, o) {
  const { vw, vh, n, speed, cols, size = 9, seed = 0, y0 = 0.05, y1 = 0.95, fall = 0.12 } = o;
  for (let i = 0; i < n; i++) {
    const r = h(seed + i * 2), r2 = h(seed + i * 2 + 1), v = speed * (0.55 + 0.8 * r), span = vw + 200, run = t * v + r2 * span * 9, lap = floor(run / span), u = mod(run, span) / span, x = vw + 100 - u * span;
    const y = vh * (mix(y0, y1, h(i + lap * 13)) + fall * (u - 0.5)) + sin(u * 14 + i) * 26, a = t * (5 + 8 * r) + i, s = size * (0.6 + 0.9 * r2), f = cos(a * 1.3), ca = cos(a), sa = sin(a);
    const P = (px, py) => [x + (px * ca - py * f * sa) * s, y + (px * sa + py * f * ca) * s];
    c.fillStyle = cols[i % cols.length]; c.beginPath(); c.moveTo(...P(-1, 0)); c.quadraticCurveTo(...P(-0.1, -0.75), ...P(1.1, 0)); c.quadraticCurveTo(...P(-0.1, 0.75), ...P(-1, 0)); c.fill();
  }
}
// cel dust: hard two-tone puffs that boil, tear and stream back
function puff(c, x, y, r, age, seed, a, b) {
  const k = 7, hole = ss(0.45, 1, age);
  for (const [col, ox, oy, q] of [[b, r * 0.1, r * 0.13, 1], [a, 0, 0, 0.9]]) { c.fillStyle = col; c.beginPath();
    for (let i = 0; i < k; i++) { const an = (i / k) * TAU + h(seed + i) * 0.8 + age * 1.6, d = r * (0.5 + 0.35 * h(seed + i + 9)), rr = r * q * (0.52 + 0.3 * h(seed + i + 20)) * (1 - hole * (0.55 + 0.5 * h(seed + i + 31))); if (rr < 0.6) continue; const px = x + ox + cos(an) * d * 1.35, py = y + oy + sin(an) * d * 0.72; c.moveTo(px + rr, py); c.arc(px, py, rr, 0, TAU); }
    c.fill(); }
}
export function footDust(c, t, o) {                             // contacts: [{phase, x}] in units of the run cycle
  const { x, y, hgt, cycle, contacts, speed, a, b } = o, life = 0.95;
  for (const f of contacts) { const last = floor(t / cycle - f.phase);
    for (let k = last; k > last - life / cycle - 1; k--) { const born = (k + f.phase) * cycle, age = (t - born) / life; if (age < 0 || age > 1) continue; const s = k * 37 + floor(f.phase * 100);
      const push = 1 - (1 - age) ** 1.7;
      for (let j = 0; j < 4; j++) puff(c, x + f.x - push * speed * life * (0.42 + 0.2 * j * h(s + j)) - j * hgt * 0.03, y - hgt * (0.02 + push * 0.15 * h(s + j + 3)) - j * 2, hgt * (0.02 + 0.05 * push * (0.6 + h(s + j + 5))), age, s + j * 11, a, b);
      c.fillStyle = a; c.beginPath(); for (let j = 0; j < 12; j++) { const vx = -(0.25 + h(s + j + 60)) * speed * 0.9, vy = -hgt * (0.4 + 1.1 * h(s + j + 80)), tt = age * life, px = x + f.x + vx * tt, py = min(y, y + vy * tt + hgt * 2.1 * tt * tt), q = hgt * 0.0042 * (1 + h(s + j)); c.moveTo(px - q, py); c.lineTo(px + q * 0.4, py - q); c.lineTo(px + q * 3.6, py - q * 0.2); c.lineTo(px + q * 0.6, py + q * 0.8); c.closePath(); } c.fill(); // kicked stones
    } }
}
export function dustSheet(c, t, o) {                             // low rolling dust racing along the road
  const { vw, y, hgt, speed, col, seed = 0 } = o; c.fillStyle = col;
  for (let i = 0; i < 6; i++) { const w = vw * (0.3 + 0.4 * h(seed + i)), span = vw + w * 2, x = vw + w - mod(t * speed * (0.75 + 0.4 * h(seed + i + 9)) + h(seed + i + 4) * span * 5, span), q = hgt * (0.5 + 0.8 * h(seed + i + 2)); c.beginPath(); c.moveTo(x + w, y);
    for (let j = 0; j <= 16; j++) { const u = 1 - j / 16; c.lineTo(x + u * w - q * 0.5 * sin(u * 9 + t * 6 + i), y - q * sin(PI * u) ** 0.8 * (0.62 + 0.38 * sin(u * 17 + t * 9 + i * 2))); } c.lineTo(x, y); c.closePath(); c.fill(); }
}

// low cloud lying between the layers of land, so near and far separate
function mist(c, t, w, y, hgt, rgb, a, speed, seed = 0) { for (let i = 0; i < 5; i++) { const L = w * (0.45 + 0.35 * h(seed + i)), x = w + L - mod(t * speed * (0.7 + 0.6 * h(seed + i + 5)) + h(seed + i + 9) * (w + 2 * L) * 3, w + 2 * L), yy = y + (h(seed + i + 3) - 0.5) * hgt, g = c.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(${rgb},${a})`); g.addColorStop(0.55, `rgba(${rgb},${a * 0.55})`); g.addColorStop(1, `rgba(${rgb},0)`); c.save(); c.translate(x, yy); c.scale(L * 0.75, hgt * (0.7 + 0.5 * h(seed + i + 7))); c.fillStyle = g; c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill(); c.restore(); } }
const shade = (c, w, y0, y1, a, b) => { const g = c.createLinearGradient(0, y0, 0, y1); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(0, min(y0, y1), w, abs(y1 - y0)); };
const glow = (c, x, y, r0, r1, a, b) => { const g = c.createRadialGradient(x, y, r0, x, y, r1); g.addColorStop(0, a); g.addColorStop(1, b); c.fillStyle = g; c.fillRect(x - r1, y - r1, r1 * 2, r1 * 2); };
const cast = (c, x, y, rx, ry, col) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill(); };
// wear: chips, scratches and moss that stick only to what is already painted
function wear(x, W, HH, n, cols, seed, s = 1) { x.save(); x.globalCompositeOperation = "source-atop"; cols.forEach((col, q) => { x.fillStyle = col; x.beginPath(); for (let i = 0; i < n; i++) { const cx = h(seed + q * 91 + floor(i / 5) * 3) * W + (h(seed + i * 2 + q) - 0.5) * 60 * s, cy = h(seed + q * 57 + floor(i / 5) * 7) * HH + (h(seed + i * 2 + 1 + q) - 0.5) * 60 * s, l = s * (1.5 + 8 * h(i + q) ** 3); poly(x, [[cx, cy], [cx + l * 0.3, cy - l * 0.6], [cx + l * 0.7, cy - l * 0.1], [cx + l * 0.5, cy + l * 0.7]]); } x.fill(); }); x.restore(); }
// aged paper over the whole frame: fibres, foxing, a water stain, two old folds, worn corners. Still, like the sheet it is printed on.
function agedPaper(w, hh, d) { return layer(w, hh, min(d, 1.5), (x) => { const g = x.createRadialGradient(w * 0.46, hh * 0.45, hh * 0.35, w * 0.5, hh * 0.5, w * 0.72); g.addColorStop(0, "rgba(120,84,40,0)"); g.addColorStop(1, "rgba(84,54,24,.34)"); x.fillStyle = g; x.fillRect(0, 0, w, hh);
  for (let i = 0; i < 26; i++) { const X = h(i + 1200) * w, Y = h(i + 1240) ** 0.7 * hh, r = 3 + 16 * h(i + 1280) ** 3, q = x.createRadialGradient(X, Y, 0, X, Y, r); q.addColorStop(0, "rgba(132,82,30,.26)"); q.addColorStop(1, "rgba(132,82,30,0)"); x.fillStyle = q; x.fillRect(X - r, Y - r, r * 2, r * 2); }
  x.strokeStyle = "rgba(110,72,30,.16)"; x.lineWidth = 2.2; x.beginPath(); for (let i = 0; i <= 60; i++) { const a = (i / 60) * TAU, q = hh * 0.17 * (1 + 0.12 * sin(a * 3 + 1) + 0.05 * sin(a * 8)); x.lineTo(w * 0.06 + cos(a) * q * 1.3, hh * 0.98 + sin(a) * q); } x.stroke();
  for (const [dark, off] of [["rgba(70,44,18,.17)", 0], ["rgba(255,250,232,.2)", 1.6]]) { x.strokeStyle = dark; x.lineWidth = 1.3; x.beginPath(); for (let i = 0; i <= 50; i++) x.lineTo(w * 0.335 + off + (h(i + 900) - 0.5) * 1.6, (i / 50) * hh); x.stroke(); x.beginPath(); for (let i = 0; i <= 70; i++) x.lineTo((i / 70) * w, hh * 0.585 + off + (h(i + 990) - 0.5) * 1.6); x.stroke(); }
  for (let i = 0; i < 70; i++) { const X = h(i + 1500) * w, Y = h(i + 1800) * hh, a = h(i + 2100) * TAU, l = 7 + 26 * h(i + 2400); x.strokeStyle = i % 2 ? "rgba(90,60,28,.13)" : "rgba(255,250,235,.2)"; x.lineWidth = 0.8; x.beginPath(); x.moveTo(X, Y); x.quadraticCurveTo(X + cos(a) * l, Y + sin(a) * l, X + cos(a + 0.8) * l * 1.5, Y + sin(a + 0.8) * l * 1.5); x.stroke(); } }); }

// ---------- birds ----------
export function birds(c, t, o) {
  const { x, y, n = 7, s = 10, col, seed = 0, beat = 1.6 } = o; c.fillStyle = col; c.beginPath();
  for (let i = 0; i < n; i++) { const k = i ? (i % 2 ? 1 : -1) * Math.ceil(i / 2) : 0, bx = x - abs(k) * s * -2.6 + sin(t * 0.9 + i) * s * 0.7, by = y + k * s * 1.5 + abs(k) * s * 0.3 + cos(t * 1.3 + i * 2) * s * 0.4, q = s * (0.8 + 0.4 * h(seed + i)), f = sin(t * TAU * beat * (0.85 + 0.3 * h(seed + i + 3)) + i * 1.7);
    c.moveTo(bx - q * 0.9, by); c.quadraticCurveTo(bx - q * 0.1, by - q * 0.35, bx + q * 0.1, by - q * 0.1); c.quadraticCurveTo(bx + q * 0.3, by - q * f * 1.0, bx + q * 1.1, by - q * f * 1.5); c.quadraticCurveTo(bx + q * 0.6, by - q * f * 0.5, bx + q * 0.5, by + q * 0.12); c.lineTo(bx + q * 1.0, by + q * 0.12); c.quadraticCurveTo(bx, by + q * 0.35, bx - q * 0.9, by);
    c.moveTo(bx + q * 0.1, by); c.quadraticCurveTo(bx - q * 0.1, by - q * f * 0.8, bx + q * 0.4, by - q * f * 1.35); c.lineTo(bx + q * 0.45, by); }
  c.fill();
}

// ---------- fish ----------
const KOI = [["#f7ead0", "#d8391c", "#23160d"], ["#d9411f", "#f7ead0", "#23160d"], ["#2a1a10", "#e8b25a", "#d8391c"], ["#f3d9a0", "#2a1a10", "#d8391c"], ["#e79a35", "#f7ead0", "#5a2a10"]];
export function koi(c, x, y, L, ang, ph, kind, o = {}) {       // seen from above; spine bends in a travelling wave, tail fan and fins trail
  const N = 18, K = KOI[kind % KOI.length], sp = [], sq = o.squash ?? 1; c.save(); c.translate(x, y); c.scale(1, sq); c.rotate(ang);
  for (let i = 0; i <= N; i++) { const s = i / N; sp.push([L * (0.5 - s), sin(ph - s * 5.2) * L * (0.012 + 0.1 * s * s)]); }
  const wid = (s) => L * 0.115 * (s < 0.25 ? Math.sqrt(s / 0.25) * 0.98 : (1 - (s - 0.25) / 0.84) ** 0.8), nrm = (i) => { const a = sp[max(0, i - 1)], b = sp[min(N, i + 1)], d = hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / d, (b[0] - a[0]) / d]; };
  const body = (g = 1) => { c.beginPath(); for (let i = 0; i <= N; i++) { const n = nrm(i), w = wid(i / N) * g; c.lineTo(sp[i][0] + n[0] * w, sp[i][1] + n[1] * w); } for (let i = N; i >= 0; i--) { const n = nrm(i), w = wid(i / N) * g; c.lineTo(sp[i][0] - n[0] * w, sp[i][1] - n[1] * w); } c.closePath(); };
  if (o.shadow) { c.save(); c.globalAlpha *= 0.3; c.translate(L * 0.08, L * 0.32); c.fillStyle = "#1c0e05"; body(1.15); c.fill(); c.restore(); }
  const T = sp[N], tw = sin(ph - 6.2) * L * 0.13;                                                  // tail
  c.fillStyle = K[0]; c.strokeStyle = K[2]; c.lineWidth = max(0.7, L * 0.012); c.lineJoin = "round";
  c.beginPath(); c.moveTo(T[0] + L * 0.05, T[1]); c.quadraticCurveTo(T[0] - L * 0.1, T[1] - L * 0.05, T[0] - L * 0.25, T[1] - L * 0.13 + tw); c.quadraticCurveTo(T[0] - L * 0.15, T[1] + tw * 0.6, T[0] - L * 0.23, T[1] + L * 0.12 + tw); c.quadraticCurveTo(T[0] - L * 0.08, T[1] + L * 0.05, T[0] + L * 0.05, T[1]); c.fill(); c.stroke();
  for (const sd of [-1, 1]) for (const [at, fl, wv] of [[5, 0.19, 0], [11, 0.1, 2]]) { const p = sp[at], n = nrm(at), q = 0.75 + 0.25 * sin(ph * 0.7 + wv + sd); c.beginPath(); c.moveTo(p[0] + L * 0.03, p[1] + n[1] * sd * wid(at / N) * 0.8); c.quadraticCurveTo(p[0] + L * 0.01, p[1] + n[1] * sd * L * fl * q * 1.1, p[0] - L * fl * 0.75, p[1] + n[1] * sd * L * fl * q * 1.15); c.quadraticCurveTo(p[0] - L * 0.07, p[1] + n[1] * sd * L * fl * 0.5, p[0] - L * 0.05, p[1] + n[1] * sd * wid(at / N) * 0.7); c.fill(); c.stroke(); }
  body(); c.fillStyle = K[0]; c.fill(); c.save(); c.clip(); c.fillStyle = K[1];                       // markings
  for (let j = 0; j < 4; j++) { const s = 0.06 + j * 0.24 + h(kind * 9 + j) * 0.08, p = sp[floor(s * N)]; c.beginPath(); for (let k = 0; k < 7; k++) { const a = (k / 7) * TAU, r = L * (0.05 + 0.06 * h(kind * 31 + j * 7 + k)); c.lineTo(p[0] + cos(a) * r * 1.4, p[1] + sin(a) * r + (h(kind + j) - 0.5) * L * 0.09); } c.fill(); }
  c.globalAlpha *= 0.22; c.fillStyle = K[2]; c.beginPath(); for (let i = 0; i <= N; i++) { const n = nrm(i); c.lineTo(sp[i][0] - n[0] * wid(i / N) * 0.35, sp[i][1] - n[1] * wid(i / N) * 0.35); } for (let i = N; i >= 0; i--) { const n = nrm(i); c.lineTo(sp[i][0] - n[0] * L * 0.2, sp[i][1] - n[1] * L * 0.2); } c.fill(); c.restore();
  body(); c.stroke(); c.beginPath(); for (let i = 4; i < N - 2; i++) c.lineTo(sp[i][0], sp[i][1]); c.stroke();
  c.fillStyle = K[2]; for (const sd of [-1, 1]) { c.beginPath(); c.arc(L * 0.41, sd * L * 0.055, L * 0.013, 0, TAU); c.fill(); }
  c.beginPath(); c.moveTo(L * 0.485, L * 0.02); c.lineTo(L * 0.53, L * 0.07); c.moveTo(L * 0.485, -L * 0.02); c.lineTo(L * 0.53, -L * 0.07); c.stroke(); c.restore();
}
function ring(c, x, y, r, a, col, w = 2) { if (a <= 0) return; c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = w; for (const [q, s, e] of [[1, 0.2, 2.6], [1, 3.4, 5.9], [0.62, 0.9, 3.9]]) { c.beginPath(); c.ellipse(x, y, r * q, r * q * 0.3, 0, s, e); c.stroke(); } c.globalAlpha = 1; }
function school(c, t, vw, vh, y0, k) {
  const n = 6;
  for (let i = 0; i < n; i++) { const d = h(i + 40), yy = mix(y0 + (vh - y0) * 0.16, vh * 0.985, (i + 0.5) / n), dep = (yy - y0) / (vh - y0), L = k * mix(52, 178, dep) * (0.8 + 0.4 * d), dir = h(i + 60) > 0.4 ? -1 : 1, v = vw * (0.035 + 0.05 * d) * (0.6 + dep), span = vw + L * 4;
    const at = (q) => { const run = q * v + d * span * 5 + sin(q * 0.8 + i) * v * 0.6, x = -L * 2 + mod(dir * run, span); return [x, yy + sin(q * (0.5 + 0.4 * d) + i * 2) * L * 0.4]; };
    const p = at(t), q = at(t + 0.08); let dx = q[0] - p[0]; if (abs(dx) > span / 2) dx -= Math.sign(dx) * span;
    c.globalAlpha = 0.92; koi(c, p[0], p[1], L, Math.atan2((q[1] - p[1]) / 0.55, dx), t * (7 + 4 * d) + i, i, { squash: 0.55, shadow: true });
    const w = mod(t * 0.45 + d * 3, 1); ring(c, p[0] + dir * L * 0.2, p[1] - L * 0.06, L * (0.15 + w * 0.65), (1 - w) * 0.5 * (i % 3 ? 0.5 : 1), "#fbecc4", 1.6); }
  c.globalAlpha = 1;
}
function leap(c, t, vw, vh, k) {                                // a koi jumps clear of the river
  const P = 4.4, lap = floor(t / P), u = (t - lap * P) / 1.25, x = vw * (0.1 + 0.42 * h(lap * 3 + 5)), y = vh * (0.78 + 0.1 * h(lap + 8)), L = k * 150, w = k * 210, up = k * 230;
  const drops = (cx, a) => { if (a < 0 || a > 1) return; c.fillStyle = "#fdf2d2"; c.beginPath(); for (let i = 0; i < 26; i++) { const an = -PI / 2 + (h(i + lap) - 0.5) * 2, v = k * (120 + 260 * h(i + 90)), tt = a * 0.95, px = cx + cos(an) * v * tt, py = min(y + 4, y + sin(an) * v * tt + k * 420 * tt * tt), r = k * (1.5 + 4.5 * h(i + 17)) * (1 - a * 0.7); c.moveTo(px + r, py); c.ellipse(px, py, r, r * 1.5, 0, 0, TAU); } c.fill(); ring(c, cx, y, k * (30 + 190 * a), 1 - a, "#fdf2d2", 3 * k); ring(c, cx, y, k * (10 + 120 * a), 1 - a, "#fdf2d2", 2 * k); };
  if (u < 1.05 && u > -0.05) { const s = clamp(u), px = x + w * s, py = y - up * 4 * s * (1 - s), ang = Math.atan2(-up * 4 * (1 - 2 * s), w); c.save(); c.beginPath(); c.rect(0, 0, vw, y + 6); c.clip(); koi(c, px, py, L, ang, t * 26, 1 + (lap % 2) * 4); c.restore(); }
  drops(x, (t - lap * P) / 0.95); drops(x + w, (t - lap * P - 1.2) / 0.95);
}

// ---------- scenery, drawn once into tiles ----------
function pineTree(x, X, Y, s, ink_, leaf, lit, seed) {          // leaning black pine with flat cloud pads
  ink(x, ink_, [[X, Y], [X - s * 0.06, Y - s * 0.3], [X + s * 0.08, Y - s * 0.55], [X - s * 0.04, Y - s * 0.95]], [s * 0.1, s * 0.07, s * 0.045, s * 0.015], seed, 0.3);
  [[-0.2, 0.95, 0.26], [0.22, 0.78, 0.3], [-0.3, 0.62, 0.32], [0.26, 0.48, 0.26]].forEach(([dx, dy, w], j) => { const cx = X + dx * s, cy = Y - dy * s; ink(x, ink_, [[X, cy + s * 0.1], [cx, cy + s * 0.02]], [s * 0.03, s * 0.01], seed + j);
    for (const [col, o, q, m] of [[ink_, 0.018, 1, 90], [leaf, -0.006, 0.93, 70], [lit, -0.03, 0.66, 44]]) { x.fillStyle = col; x.beginPath(); const R = w * s * q; for (let i = 0; i < 5; i++) { const ox = (i - 2) * R * 0.38, rr = R * (0.42 - 0.05 * abs(i - 2) + 0.08 * h(seed + j * 9 + i)); x.moveTo(cx + ox + rr, cy + o * s); x.ellipse(cx + ox, cy + o * s, rr, rr * 0.4, 0, PI, TAU); x.lineTo(cx + ox + rr, cy + o * s + s * 0.012); }
      for (let i = 0; i < m; i++) { const u = h(seed * 3 + j * 97 + i) * 2 - 1, bx = cx + u * R, top = cy + o * s - Math.sqrt(max(0, 1 - u * u)) * R * 0.36 * h(seed + i * 3 + j), a = -PI / 2 + u * 0.95 + (h(i + seed) - 0.5) * 0.7, l = s * (0.03 + 0.03 * h(i * 7 + j)); brush(x, [[bx, top + s * 0.012], [bx + cos(a) * l, top + sin(a) * l]], [s * 0.011, 0.4], i); } x.fill(); } });
}
function cedar(x, X, Y, s, a, b, seed) { for (const [col, q, o] of [[a, 1, 0], [b, 0.62, -0.05]]) { const L = [], R = []; for (let i = 0; i <= 9; i++) { const u = i / 9, w = s * 0.17 * q * u ** 0.8 * (i % 2 ? 1.2 : 0.72) * (0.85 + 0.3 * h(seed + i)); L.push([X - w + o * s, Y - s + u * s * 0.94]); R.push([X + w + o * s, Y - s + u * s * 0.94]); } fillP(x, col, L.concat(R.reverse())); } fillP(x, a, [[X - s * 0.02, Y - s * 0.1], [X + s * 0.02, Y - s * 0.1], [X + s * 0.025, Y], [X - s * 0.025, Y]]); }
function house(x, X, Y, s, C, seed) {                           // thatched farmhouse with lattice and hatching
  fillP(x, C.wall, [[X - s * 0.42, Y - s * 0.34], [X + s * 0.42, Y - s * 0.34], [X + s * 0.42, Y], [X - s * 0.42, Y]]); fillP(x, C.ink, [[X - s * 0.1, Y - s * 0.28], [X + s * 0.1, Y - s * 0.28], [X + s * 0.1, Y], [X - s * 0.1, Y]]);
  for (let i = -4; i <= 4; i++) if (abs(i) > 1) ink(x, C.ink, line(X + i * s * 0.1, Y - s * 0.34, X + i * s * 0.1, Y, 3), [s * 0.014], seed + i); ink(x, C.ink, line(X - s * 0.42, Y - s * 0.17, X + s * 0.42, Y - s * 0.17, 4), [s * 0.012], seed);
  fillP(x, C.ink, [[X - s * 0.6, Y - s * 0.3], [X - s * 0.3, Y - s * 0.78], [X + s * 0.32, Y - s * 0.79], [X + s * 0.61, Y - s * 0.29]]); fillP(x, C.roof, [[X - s * 0.54, Y - s * 0.35], [X - s * 0.28, Y - s * 0.75], [X + s * 0.3, Y - s * 0.76], [X + s * 0.55, Y - s * 0.34]]);
  x.fillStyle = C.ink; x.beginPath(); for (let i = 0; i < 24; i++) { const u = i / 23, bx = mix(X - s * 0.5, X + s * 0.52, u), l = s * (0.08 + 0.16 * h(seed + i)); brush(x, [[bx, Y - s * 0.36], [mix(bx, X, 0.25), Y - s * 0.36 - l]], [s * 0.014, 0.3], i); } x.fill(); ink(x, C.ink, line(X - s * 0.33, Y - s * 0.79, X + s * 0.35, Y - s * 0.8, 5), [s * 0.05], seed);
}
function torii(x, X, Y, s, red, ink_) { const L = (a, w, col) => ink(x, col, a, w, 5, 0.06); for (const [o, col] of [[s * 0.025, ink_], [0, red]]) { L([[X - s * 0.32 + o, Y + o], [X - s * 0.27 + o, Y - s * 0.95 + o]], [s * 0.085, s * 0.07], col); L([[X + s * 0.32 + o, Y + o], [X + s * 0.27 + o, Y - s * 0.95 + o]], [s * 0.085, s * 0.07], col); L(line(X - s * 0.42 + o, Y - s * 0.74 + o, X + s * 0.42 + o, Y - s * 0.74 + o, 4), [s * 0.06], col); L(line(X - s * 0.58 + o, Y - s * 1.03 + o, X + s * 0.58 + o, Y - s * 1.03 + o, 10, s * 0.05), [s * 0.09], col); } ink(x, ink_, line(X - s * 0.6, Y - s * 1.08, X + s * 0.6, Y - s * 1.08, 10, s * 0.05), [s * 0.05], 8); }
function farmer(x, X, Y, s, C, stoop) { const hx = X + (stoop ? s * 0.3 : s * 0.04), hy = Y - s * (stoop ? 0.5 : 0.86); ink(x, C.ink, [[X - s * 0.06, Y], [X, Y - s * 0.42]], [s * 0.1, s * 0.14], 1); ink(x, C.ink, [[X + s * 0.1, Y], [X, Y - s * 0.42]], [s * 0.09, s * 0.12], 2); ink(x, C.cloth, [[X, Y - s * 0.4], [hx, hy + s * 0.06]], [s * 0.24, s * 0.16], 3); ink(x, C.ink, [[hx, hy + s * 0.08], [hx + s * 0.18, hy + s * (stoop ? 0.42 : 0.3)]], [s * 0.07, s * 0.04], 4); fillP(x, C.hat, [[hx - s * 0.24, hy + s * 0.04], [hx, hy - s * 0.14], [hx + s * 0.24, hy + s * 0.04]]); ink(x, C.ink, line(hx - s * 0.24, hy + s * 0.045, hx + s * 0.24, hy + s * 0.045, 3), [s * 0.02], 5); }
function hills(x, W, HH, f, fill, inkc, lit, seed, w = 3) {
  const p = [], gr = x.createLinearGradient(0, HH * 0.1, 0, HH); let top = HH; for (let X = 0; X <= W; X += 8) { p.push([X, f(X)]); top = min(top, f(X)); } gr.addColorStop(clamp((top / HH - 0.1) / 0.9), inkc); gr.addColorStop(clamp((top / HH + 0.12) / 0.9 + 0.02), fill); gr.addColorStop(1, lit); fillP(x, gr, [[0, HH], ...p, [W, HH]]); // dark crest melting into valley haze, bokashi style
  x.save(); x.clip(); x.fillStyle = inkc; x.globalAlpha = 0.2; x.beginPath(); for (let X = 0; X <= W; X += 14) { const sl = f(X + 14) - f(X - 14); if (sl > 2) { const q = f(X); brush(x, [[X, q], [X + 16, q + HH * 0.14], [X + 10, q + HH * (0.2 + 0.2 * h(seed + X))]], [22, 26, 2], X, 0.3); } } x.fill(); x.restore(); // the side turned away from the sun
  x.fillStyle = lit; x.beginPath(); for (let i = 0; i < W / 26; i++) { const X = h(seed + i) * W, y = f(X), l = HH * (0.06 + 0.2 * h(seed + i + 300)); brush(x, [[X, y + 6], [X + l * 0.35, y + l * 0.6], [X + l * 0.5, y + l]], [1, 5, 0.4], i, 0.4); } x.fill(); // ridge strokes, print style
  ink(x, inkc, p, [w, w * 1.5, w * 0.7, w * 1.3, w], seed, 0.35);
}

// ---------- Berkeley, drawn from study photos: Sather Tower, Sather Gate, Doe Library ----------
const arch = (x, col, cx, base, w, hgt) => { x.fillStyle = col; x.beginPath(); x.moveTo(cx - w / 2, base); x.lineTo(cx - w / 2, base - hgt + w / 2); x.arc(cx, base - hgt + w / 2, w / 2, PI, 0); x.lineTo(cx + w / 2, base); x.fill(); };
function campanile(x, X, Y, H) {                                // light from the right: a wide lit face and a narrow shaded one
  const W = H * 0.118, P = (u, v) => [X + u * W, Y - v * H], q = (col, ...p) => fillP(x, col, p.map((a) => P(...a))), l = (col, a, b, w) => ink(x, col, line(...P(...a), ...P(...b), 8), [w, w * 1.4, w * 0.8], a[1] * 99, 0.2), e = H * 0.0022, inkc = "#431e27", lit = "#f1ead6", mid = "#f2cc96", sh = "#cb875a";
  const block = (hw, v0, v1, seam = -0.24) => { const s = seam * hw * 2; q(sh, [-hw, v0], [s, v0], [s, v1], [-hw, v1]); q(lit, [s, v0], [hw, v0], [hw, v1], [s, v1]); };
  block(0.5, 0, 0.71); q(mid, [-0.24, 0], [-0.06, 0], [-0.1, 0.71], [-0.24, 0.71]);
  for (let i = 0; i < 46; i++) { const v = 0.02 + i * 0.0148; l(i % 3 ? "rgba(196,134,92,.4)" : "rgba(196,134,92,.7)", [-0.24, v], [0.5, v], e * 0.7); }          // granite courses
  for (let i = 0; i < 11; i++) for (const u of [0.02, 0.24]) q(inkc, [u, 0.06 + i * 0.045], [u + 0.045, 0.06 + i * 0.045], [u + 0.045, 0.082 + i * 0.045], [u, 0.082 + i * 0.045]);
  block(0.55, 0.705, 0.722); block(0.5, 0.722, 0.835); l(inkc, [-0.55, 0.705], [0.55, 0.705], e * 1.4);
  for (const u of [-0.09, 0.13, 0.35]) { const [cx, by] = P(u, 0.737); arch(x, inkc, cx, by, W * 0.17, H * 0.082); arch(x, "#773a38", cx + W * 0.02, by, W * 0.08, H * 0.05); }           // belfry
  for (const u of [-0.42, -0.32]) { const [cx, by] = P(u, 0.737); arch(x, inkc, cx, by, W * 0.06, H * 0.08); }
  block(0.6, 0.835, 0.85); block(0.52, 0.85, 0.872); l(inkc, [-0.6, 0.835], [0.6, 0.835], e * 1.8); l(inkc, [-0.6, 0.85], [0.6, 0.85], e);
  for (const u of [-0.5, 0.5]) { q(u < 0 ? sh : lit, [u - 0.07, 0.85], [u + 0.07, 0.85], [u + 0.05, 0.893], [u, 0.915], [u - 0.05, 0.893]); l(inkc, [u - 0.07, 0.85], [u - 0.05, 0.895], e); }                      // corner obelisks
  q(sh, [-0.4, 0.872], [-0.16, 0.872], [-0.02, 0.972], [-0.06, 0.972]); q(lit, [-0.16, 0.872], [0.4, 0.872], [0.06, 0.972], [-0.02, 0.972]); q("#4f9a8f", [-0.05, 0.972], [0.05, 0.972], [0.04, 0.985], [0.008, 1.004], [-0.008, 1.004], [-0.04, 0.985]);
  for (const [a, b] of [[[-0.5, 0], [-0.5, 0.705]], [[0.5, 0], [0.5, 0.705]], [[-0.4, 0.872], [-0.05, 0.975]], [[0.4, 0.872], [0.05, 0.975]], [[-0.24, 0], [-0.24, 0.705]]]) l(inkc, a, b, e * 1.5);
  const [cx, cy] = P(0.13, 0.655), R = W * 0.27; x.fillStyle = "#fff6df"; x.beginPath(); x.arc(cx, cy, R, 0, TAU); x.fill(); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; ink(x, inkc, line(cx + cos(a) * R * 0.76, cy + sin(a) * R * 0.76, cx + cos(a) * R * 0.98, cy + sin(a) * R * 0.98, 2), [e * 1.3], i); }
  const [hh, mm] = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Los_Angeles", hour: "2-digit", minute: "2-digit" }).format(new Date()).split(":").map(Number);                                        // the clock tells the real time in Berkeley
  for (const [a, len, w] of [[(mm / 60) * TAU, 0.8, 1.6], [((hh % 12) + mm / 60) / 12 * TAU, 0.52, 2.4]]) ink(x, "#1f5a55", line(cx, cy, cx + sin(a) * R * len, cy - cos(a) * R * len, 3), [e * w * 1.3, e * w], 3);
}
function hall(x, X, Y, w, H, n, seed) {                         // Beaux-Arts hall: base, giant columns between tall windows, cornice, red tile roof
  const lit = "#f4d09c", sh = "#e5b17b", inkc = B.ink, R = (a, b, c, d, col) => fillP(x, col, [[X + a * w, Y - b * H], [X + c * w, Y - b * H], [X + c * w, Y - d * H], [X + a * w, Y - d * H]]);
  R(0, 0, 1, 0.78, lit); R(0, 0, 0.05, 0.78, sh); R(-0.01, 0, 1.01, 0.08, sh);
  for (let i = 0; i < n; i++) { const u = 0.07 + (i + 0.5) * (0.88 / n), g = 0.88 / n; R(u - g * 0.27, 0.3, u + g * 0.27, 0.68, "#d69664"); R(u - g * 0.27, 0.3, u - g * 0.08, 0.68, "#bf7853"); R(u - g * 0.2, 0.1, u + g * 0.2, 0.2, "#d69664"); R(u + g * 0.36, 0.26, u + g * 0.6, 0.7, "#e9ebe3"); R(u + g * 0.36, 0.26, u + g * 0.42, 0.7, sh); }
  R(-0.015, 0.78, 1.015, 0.86, "#f4f1e4"); ink(x, inkc, line(X - w * 0.015, Y - H * 0.78, X + w * 1.015, Y - H * 0.78), [H * 0.012], seed); ink(x, inkc, line(X, Y - H * 0.24, X + w, Y - H * 0.24), [H * 0.008], seed + 1);
  fillP(x, "#a8382c", [[X - w * 0.02, Y - H * 0.86], [X + w * 1.02, Y - H * 0.86], [X + w * 0.95, Y - H * 1.02], [X + w * 0.05, Y - H * 1.02]]); x.fillStyle = "#74232a"; x.beginPath(); for (let i = 0; i < w / 7; i++) { const u = h(seed + i), y = Y - H * (0.87 + 0.13 * h(seed + i + 50)); poly(x, [[X + w * mix(0.03, 0.96, u), y], [X + w * mix(0.03, 0.96, u) + H * 0.05, y], [X + w * mix(0.03, 0.96, u) + H * 0.05, y + H * 0.012], [X + w * mix(0.03, 0.96, u), y + H * 0.012]]); } x.fill();
  ink(x, inkc, line(X - w * 0.02, Y - H * 0.86, X + w * 1.02, Y - H * 0.86), [H * 0.014], seed + 2); ink(x, inkc, line(X + w * 0.05, Y - H * 1.02, X + w * 0.95, Y - H * 1.02), [H * 0.012], seed + 3);
}
function oak(x, X, Y, s, dark, leaf, lit, seed) {               // coast live oak: a low, wide, clumped crown on a leaning trunk
  ink(x, dark, curve([[X, Y], [X + s * 0.03, Y - s * 0.22], [X - s * 0.05, Y - s * 0.45], [X + s * 0.1, Y - s * 0.7]]), [s * 0.1, s * 0.06, s * 0.03], seed, 0.3); ink(x, dark, line(X, Y - s * 0.3, X + s * 0.3, Y - s * 0.58, 5), [s * 0.045, s * 0.015], seed); ink(x, dark, line(X, Y - s * 0.32, X - s * 0.3, Y - s * 0.55, 5), [s * 0.04, s * 0.015], seed + 1);
  for (const [col, q, ox, oy, n] of [[dark, 1, 0, 0, 230], [leaf, 0.86, 0.03, -0.035, 170], [lit, 0.6, 0.09, -0.1, 80]]) { x.fillStyle = col; x.beginPath(); for (let j = 0; j < 20; j++) { const a = j * 2.4 + h(seed + j), d = Math.sqrt((j + 0.5) / 20), cx = X + s * (ox + cos(a) * d * 0.5 * q), cy = Y - s * (0.74 - oy + sin(a) * d * 0.17 * q - 0.07 * (cos(a) * d) ** 2), rr = s * q * (0.075 + 0.055 * h(seed + j + 40)); x.moveTo(cx + rr, cy); x.arc(cx, cy, rr, 0, TAU);
      for (let i = 0; i < n / 9; i++) { const b = h(seed + j * 31 + i) * TAU, l = s * (0.008 + 0.014 * h(i + j)); brush(x, [[cx + cos(b) * rr * 0.9, cy + sin(b) * rr * 0.9], [cx + cos(b + 0.2) * (rr + l), cy + sin(b + 0.2) * (rr + l)]], [s * 0.022, s * 0.012, 0.4], i); } } x.fill(); }
}
function limbTree(x, X, Y, H, s, bark, leaf, lit, seed) {       // X, Y - H is the spot on the limb where he lands
  const tx = X + s * 0.34; ink(x, bark, curve([[tx + s * 0.1, Y + 6], [tx, Y - H * 0.5], [tx + s * 0.05, Y - H * 1.02], [tx - s * 0.02, Y - H - s * 0.5]]), [s * 0.17, s * 0.1, s * 0.075, s * 0.03], seed, 0.3);
  ink(x, bark, curve([[tx, Y - H * 0.86], [X + s * 0.14, Y - H + s * 0.035], [X, Y - H + s * 0.022], [X - s * 0.3, Y - H + s * 0.03], [X - s * 0.5, Y - H - s * 0.05]]), [s * 0.07, s * 0.05, s * 0.044, s * 0.03, s * 0.008], seed + 2, 0.15); ink(x, bark, line(tx, Y - H * 1.1, tx + s * 0.4, Y - H - s * 0.22, 5), [s * 0.05, s * 0.012], seed + 3);
  const blob = (cx, cy, R, m) => { x.fillStyle = leaf; x.beginPath(); x.ellipse(cx, cy, R * 0.92, R * 0.42, 0, 0, TAU); x.fill(); for (const [col, q, o] of [[leaf, 1, 0], [lit, 0.62, -0.16]]) { x.fillStyle = col; x.beginPath(); for (let j = 0; j < 9; j++) { const a = j * 2.4 + h(seed + m), d = Math.sqrt((j + 0.5) / 9), px = cx + cos(a) * d * R * q, py = cy + (sin(a) * d * 0.45 * q + o) * R, rr = R * q * (0.26 + 0.12 * h(seed + j + m)); x.moveTo(px + rr, py); x.arc(px, py, rr, 0, TAU); for (let i = 0; i < 16; i++) { const b = h(seed + j * 31 + i + m) * TAU; brush(x, [[px + cos(b) * rr * 0.9, py + sin(b) * rr * 0.9], [px + cos(b + 0.2) * rr * 1.22, py + sin(b + 0.2) * rr * 1.22]], [rr * 0.3, rr * 0.14, 0.4], i); } } x.fill(); } };
  blob(tx + s * 0.04, Y - H - s * 0.62, s * 0.4, 1); blob(tx + s * 0.42, Y - H - s * 0.3, s * 0.24, 5); blob(X - s * 0.54, Y - H - s * 0.06, s * 0.13, 9);
}
function lampPost(x, X, Y, s, dark) { ink(x, dark, line(X, Y, X, Y - s * 0.8, 6), [s * 0.05, s * 0.024, s * 0.028], 3); fillP(x, dark, [[X - s * 0.05, Y], [X + s * 0.05, Y], [X + s * 0.028, Y - s * 0.16], [X - s * 0.028, Y - s * 0.16]]); fillP(x, "#f2d27a", [[X - s * 0.034, Y - s * 0.8], [X + s * 0.034, Y - s * 0.8], [X + s * 0.056, Y - s * 0.93], [X - s * 0.056, Y - s * 0.93]]); fillP(x, dark, [[X - s * 0.07, Y - s * 0.93], [X + s * 0.07, Y - s * 0.93], [X, Y - s * 1.01]]); }
function satherGate(x, X, Y, s, k) {                            // granite piers with globes, green bronze arch and side gates
  const G = "#4f9a8f", GD = "#6e3536", GL = "#93cbb9", st = "#f7dcae", ss = "#dfa772", R = (a, b, c, d, col) => fillP(x, col, [[X + a * s, Y - b * s], [X + c * s, Y - b * s], [X + c * s, Y - d * s], [X + a * s, Y - d * s]]);
  const spring = 0.5, C = (r, a) => [X + cos(a) * s * r * 0.5, Y - s * (spring + sin(a) * r * 0.2)], band = (r0, r1, col) => fillP(x, col, [...Array.from({ length: 25 }, (_, i) => C(r1, (i / 24) * PI)), ...Array.from({ length: 25 }, (_, i) => C(r0, PI - (i / 24) * PI))]);
  for (const u of [-1, 1]) { R(u * 0.5 - (u > 0 ? 0.07 : 0), 0, u * 0.5 + (u > 0 ? 0 : 0.07), spring, GD); for (let i = 0; i < 9; i++) { x.strokeStyle = GL; x.lineWidth = 2.2 * k; x.beginPath(); x.arc(X + (u * 0.5 - u * 0.035) * s, Y - (0.04 + i * 0.053) * s, s * 0.019, 0, TAU); x.stroke(); }
    const a = u * 0.66, b = u * 0.98; for (const [q0, q1] of [[a, a + u * 0.05], [b - u * 0.05, b]]) R(min(q0, q1), 0, max(q0, q1), 0.42, G); R(min(a, b), 0.36, max(a, b), 0.45, G); for (let i = 0; i < 6; i++) { x.fillStyle = GD; x.beginPath(); x.arc(X + mix(a, b, (i + 0.5) / 6) * s, Y - 0.405 * s, s * 0.018, 0, TAU); x.fill(); } }
  band(1, 1.32, GD); band(1.05, 1.24, G); for (let i = 1; i < 24; i++) { const p = C(1.145, (i / 24) * PI); x.fillStyle = i % 2 ? GD : GL; x.beginPath(); x.arc(p[0], p[1], s * 0.0125, 0, TAU); x.fill(); }
  const top = Y - s * (spring + 1.3 * 0.2); for (const [q, col] of [[1, GD], [0.78, G]]) { x.fillStyle = col; x.beginPath(); for (let i = 0; i < 17; i++) { const a = PI * (i / 16), l = s * 0.105 * q * (0.8 + 0.35 * sin(a)); brush(x, [[X, top + s * 0.01], [X + cos(a) * l, top - sin(a) * l]], [s * 0.012, s * 0.028, s * 0.004], i); } x.fill(); } fillP(x, "#f2d27a", Array.from({ length: 10 }, (_, i) => { const a = -PI / 2 + (i / 10) * TAU, l = s * (i % 2 ? 0.015 : 0.038); return [X + cos(a) * l, top - s * 0.045 + sin(a) * l]; }));   // wreath and star
  for (const u of [-0.58, 0.58, -1.05, 1.05]) { const z = abs(u) > 1 ? 0.92 : 1; R(u - 0.075, 0, u + 0.075, 0.62 * z, st); R(u - 0.075, 0, u - 0.03, 0.62 * z, ss); R(u - 0.095, 0, u + 0.095, 0.06, ss); R(u - 0.095, 0.6 * z, u + 0.095, 0.65 * z, st); ink(x, B.ink, line(X + (u - 0.095) * s, Y - 0.6 * z * s, X + (u + 0.095) * s, Y - 0.6 * z * s, 4), [3 * k], 5); ink(x, B.ink, line(X + (u - 0.075) * s, Y, X + (u - 0.075) * s, Y - 0.6 * z * s, 8), [3.4 * k, 2 * k], u * 9, 0.3); for (let i = 1; i < 6; i++) ink(x, ss, line(X + (u - 0.03) * s, Y - i * 0.1 * s, X + (u + 0.075) * s, Y - i * 0.1 * s, 3), [1.6 * k], i);
    x.fillStyle = GD; x.beginPath(); x.arc(X + u * s, Y - (0.65 * z + 0.055) * s, s * 0.055, 0, TAU); x.fill(); x.fillStyle = "#e9dfae"; x.beginPath(); x.arc(X + (u + 0.012) * s, Y - (0.65 * z + 0.06) * s, s * 0.036, 0, TAU); x.fill(); fillP(x, GD, [[X + (u - 0.014) * s, Y - (0.65 * z + 0.105) * s], [X + (u + 0.014) * s, Y - (0.65 * z + 0.105) * s], [X + u * s, Y - (0.65 * z + 0.15) * s]]); }
}

const B = { white: "#fdecc8", pale: "#f2cc95", mid: "#d39160", mid2: "#a75b46", deep: "#652f33", ink: "#2b121b", red: "#d8361c" };
const S = { ink: "#2a170b", deep: "#5e3815", mid: "#a8712d", light: "#f4e3b5", red: "#b8351a" };

export function createLife() {
  let V = { w: 0, h: 0 }, T = {};
  function resize(w, hh, dpr) {
    V = { w, h: hh }; const d = min(dpr, 2), s = hh / 850, port = w / hh < 0.9;
    const Yg = hh * (port ? 0.86 : 0.83), k = port ? 0.72 : s; V.Yg = Yg; V.k = k; V.port = port;
    const Fw = 2200 * k, Fh = 330 * k;
    T.aged = agedPaper(w, hh, d); T.ridge = layer(w * 1.16, hh * 0.34, d, (x, W, HH) => { hills(x, W, HH, per(W, HH * 0.42, [[HH * 0.2, 1.2, 2.4], [HH * 0.1, 3.5, 0.6], [HH * 0.03, 11, 1]]), '#d98a4a', '#b5562c', '#f6d190', 14, 2); hills(x, W, HH, per(W, HH * 0.72, [[HH * 0.09, 1.7, 0.2], [HH * 0.05, 5, 1.6]]), '#a8502c', '#6b2414', '#e8a861', 44, 3); });
    T.far = tile(Fw, Fh, min(d, 1.5), (x, W, HH) => { hills(x, W, HH, per(W, HH * 0.36, [[HH * 0.15, 1, 0.6], [HH * 0.07, 3, 1.9], [HH * 0.02, 9, 2]]), B.mid, B.deep, B.pale, 3);
      const f = per(W, HH * 0.6, [[HH * 0.1, 2, 2.2], [HH * 0.05, 5, 0.3], [HH * 0.015, 17, 1]]); hills(x, W, HH, f, B.mid2, B.ink, B.mid, 60, 4); for (let i = 0; i < 26; i++) { const X = h(i + 505) * W, y = f(X) + HH * (0.08 + 0.2 * h(i + 540)), z = k * (9 + 8 * h(i + 560)); fillP(x, B.pale, [[X - z, y], [X + z, y], [X + z, y - z * 0.9], [X - z, y - z * 0.9]]); fillP(x, "#a8382c", [[X - z * 1.25, y - z * 0.85], [X + z * 1.25, y - z * 0.85], [X, y - z * 1.7]]); }
      for (let i = 0; i < 70; i++) { const X = h(i + 5) * W, y = f(X) + HH * (0.1 + 0.3 * h(i + 70)), z = HH * (0.05 + 0.05 * h(i + 200)); x.fillStyle = i % 3 ? B.deep : "#4e232b"; x.beginPath(); x.ellipse(X, y, z * 1.1, z * 0.7, 0, 0, TAU); x.fill(); }
      const cx = W * 0.3, cy = f(W * 0.3) + HH * 0.13, z = HH * 0.055; x.save(); x.translate(cx, cy); x.rotate(-0.12); x.lineCap = "butt"; x.strokeStyle = "#f0c14a"; x.lineWidth = z * 0.5; x.beginPath(); x.ellipse(0, 0, z * 0.85, z, 0, 0.75, TAU - 0.75); x.stroke(); x.restore(); });   // the Big C on Charter Hill
    // the tower gets its own layer so it can stay in the picture while the campus slides past
    T.tower = layer(190 * k, 560 * k, d, (x, W, HH) => { campanile(x, W / 2, HH, HH * 0.975); wear(x, W, HH, 120, ["#eaba82", "#d79866"], 31, k * 0.8); });
    // campus: lawns, halls with red tile roofs, redwoods and oaks
    const Mw = 3200 * k, Mh = 330 * k;
    T.mid = tile(Mw, Mh, d, (x, W, HH) => { const g = per(W, HH * 0.62, [[HH * 0.03, 2, 0.5], [HH * 0.012, 7, 1]]), p = []; for (let i = 0; i < 44; i++) cedar(x, W * h(i + 811), HH * 0.66, HH * (0.3 + 0.3 * h(i + 860)), B.deep, "#84433c", i);
      hall(x, W * 0.05, HH * 0.68, 620 * k, 176 * k, 13, 7); hall(x, W * 0.36, HH * 0.67, 380 * k, 128 * k, 9, 27); hall(x, W * 0.62, HH * 0.68, 520 * k, 160 * k, 11, 47);
      for (let X = 0; X <= W; X += 10) p.push([X, g(X)]); fillP(x, B.mid2, [[0, HH], ...p, [W, HH]]); x.fillStyle = "#bc7552"; x.beginPath(); for (let j = 0; j < 40; j++) { const X = h(j + 950) * W, y = HH * (0.68 + 0.26 * h(j + 990)); brush(x, line(X, y, X + k * (120 + 260 * h(j)), y + 3, 5), [0.5, 7 * k, 0.5], j, 0.3); } x.fill();   // sun lying across the glade
      fillP(x, B.pale, [[W * 0.5, HH * 0.63], [W * 0.512, HH * 0.63], [W * 0.6, HH], [W * 0.54, HH]]); ink(x, B.ink, p, [2 * k, 4 * k, 2 * k], 3, 0.4);
      for (const [u, z, q] of [[0.27, 190, 3], [0.56, 170, 13], [0.83, 210, 23], [0.97, 150, 33]]) oak(x, W * u, HH * 0.86, z * k, B.ink, B.deep, "#924d40", q); for (const [u, z] of [[0.325, 190], [0.345, 150], [0.9, 180]]) cedar(x, W * u, HH * 0.85, z * k, B.ink, B.deep, u * 99);
      for (const u of [0.47, 0.66]) lampPost(x, W * u, HH * 0.84, 120 * k, B.ink); });
    // near: Sather Gate, big oaks and a lamp
    const Nw = 4600 * k, Nh = 640 * k;
    T.near = tile(Nw, Nh, min(d, 1.25), (x, W, HH) => { oak(x, W * 0.02, HH, HH * 0.52, B.ink, "#3b1a24", B.deep, 33); lampPost(x, W * 0.2, HH, 330 * k, B.ink); satherGate(x, W * 0.52, HH, 620 * k, k); oak(x, W * 0.76, HH, HH * 0.46, B.ink, "#3b1a24", B.deep, 51); lampPost(x, W * 0.9, HH, 330 * k, B.ink); wear(x, W, HH, 420, ["#652f33", "#914c40"], 71, k * 1.2); });
    T.limb = [230, 330, 420].map((H, i) => { const s = 430 * k, L = layer(s * 2, H * k + s * 1.2, min(d, 1.5), (x, W, HH) => limbTree(x, s * 0.75, HH - 4, H * k, s, "#5c2a30", "#8a4740", "#a15a46", 7 + i * 13)); L.ax = s * 0.75; L.H = H * k; return L; });
    { const H = 500 * k, W0 = 1100 * k; T.trunk = layer(300 * k, H + 250 * k, min(d, 1.5), (x, W, HH) => { ink(x, "#4b2129", line(118 * k, HH + 4, 118 * k, 0, 9), [118 * k, 100 * k, 84 * k, 8 * k], 61, 0.12); ink(x, "#4b2129", line(120 * k, HH - 210 * k, 262 * k, HH - 330 * k, 6), [34 * k, 10 * k], 64);
        x.strokeStyle = "#6d3338"; x.lineCap = "round"; for (let i = 0; i < 16; i++) { x.lineWidth = (2 + 3 * h(i + 5)) * k; const a = (78 + 72 * h(i)) * k, b = HH * (0.1 + 0.85 * h(i + 20)); x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + 6 * k, b + 30 * k, a, b + (50 + 70 * h(i + 40)) * k); x.stroke(); } }); T.trunk.ax = 70 * k; T.trunk.H = H;
      T.canopy = layer(W0, 520 * k, min(d, 1.5), (x, W, HH) => { for (const [col, q, dy] of [["#6f3638", 1, 0], ["#8a4740", 0.72, -50]]) { x.fillStyle = col; x.beginPath(); for (let i = 0; i < 24; i++) { const u = (i % 12) / 11, rr = (62 + 56 * h(i + 3)) * k * q, px = W * (0.13 + 0.74 * u), py = HH * 0.5 + (h(i + 40) - 0.5) * HH * 0.42 * sin(PI * (0.15 + 0.7 * u)) + dy * k; x.moveTo(px + rr, py); x.arc(px, py, rr, 0, TAU); for (let j = 0; j < 9; j++) { const b = h(i * 17 + j) * TAU; brush(x, [[px + cos(b) * rr * 0.9, py + sin(b) * rr * 0.9], [px + cos(b + 0.2) * rr * 1.2, py + sin(b + 0.2) * rr * 1.2]], [rr * 0.3, rr * 0.14, 0.4], j); } } x.fill(); } }); T.canopy.ax = W0 * 0.46; }
    T.fg = layer(360 * k, Yg / 0.72 + 260 * k, 1, (x, W, HH) => { ink(x, "#260f17", line(180 * k, HH + 4, 165 * k, -10, 8), [150 * k, 118 * k, 108 * k, 120 * k], 81, 0.14); ink(x, "#260f17", line(170 * k, HH * 0.36, 350 * k, HH * 0.2, 6), [44 * k, 12 * k], 83); ink(x, "#260f17", line(170 * k, HH * 0.2, 10 * k, HH * 0.08, 6), [36 * k, 8 * k], 85); });   // plain dark shapes close to the camera
    T.lampS = layer(120 * k, 300 * k, min(d, 1.5), (x, W, HH) => lampPost(x, W / 2, HH, HH * 0.97, "#5c2a30")); T.lampS.ax = 60 * k; T.lampS.H = 286 * k;
    { const s = 560 * k; T.gateS = layer(s * 2.5, s * 1.0, min(d, 1.5), (x, W, HH) => satherGate(x, W / 2, HH, s, k)); T.gateS.ax = s * 1.25; T.gateS.H = s * 0.86; }
    // road
    const Rw = 1500 * k, Rh = hh - Yg + 24; T.road = tile(Rw, Rh, d, (x, W, HH) => { fillP(x, B.pale, [[0, 6], [W, 6], [W, HH], [0, HH]]); x.fillStyle = '#eabb83'; x.beginPath(); for (let j = 0; j < 90; j++) { const X = h(j + 900) * W, y = 12 + h(j + 950) * HH * 0.55; brush(x, line(X, y, X + k * (40 + 240 * h(j + 3)), y, 5), [0.4, k * (2 + 5 * h(j + 8)), 0.4], j, 0.3); } x.fill(); x.fillStyle = '#f5d5a4'; x.beginPath(); for (let j = 0; j < 40; j++) { const X = h(j + 400) * W, y = 12 + h(j + 450) * HH * 0.5; brush(x, line(X, y, X + k * (60 + 200 * h(j)), y, 4), [0.4, 4 * k, 0.4], j, 0.3); } x.fill(); x.fillStyle = '#dfa772'; for (let j = 0; j < 46; j++) { const X = h(j + 20) * W, y = 14 + h(j + 30) * HH * 0.5, r = k * (2 + 5 * h(j + 2)); x.beginPath(); x.ellipse(X, y, r * 1.7, r, 0, 0, TAU); x.fill(); } ink(x, B.ink, line(0, 6, W, 6, 90), [4 * k], 3, 0.6); });
    // river: far bank with a village, and the long bridge
    T.bank = layer(w * 1.15, hh * 0.34, d, (x, W, HH) => { hills(x, W, HH, per(W, HH * 0.35, [[HH * 0.18, 1.5, 0.5], [HH * 0.09, 4, 1.5], [HH * 0.03, 11, 0.1]]), "#c28d42", S.deep, "#dcae60", 5); hills(x, W, HH, per(W, HH * 0.72, [[HH * 0.06, 2, 2], [HH * 0.03, 7, 0.5]]), S.mid, S.ink, "#c28d42", 80, 4); const C = { wall: "#eac982", roof: S.deep, ink: S.ink }; for (const [u, z] of [[0.08, 70], [0.13, 92], [0.19, 64], [0.55, 74], [0.6, 96], [0.9, 80]]) house(x, W * u, HH * 0.97, z * k, C, z); for (let i = 0; i < 34; i++) cedar(x, W * (0.24 + 0.28 * h(i + 3)), HH * (0.9 + 0.08 * h(i)), k * (60 + 60 * h(i + 90)), S.ink, S.deep, i); pineTree(x, W * 0.78, HH, 150 * k, S.ink, "#4a3412", S.mid, 4); });
    const Bw = max(w * 1.5, 1500 * k), Bh = 330 * k; V.deck = (u) => 74 * k - 40 * k * sin(PI * u);
    T.bridge = layer(Bw, Bh, d, (x, W) => { const n = 90, D = (o) => Array.from({ length: n + 1 }, (_, i) => [(i / n) * W, V.deck(i / n) + o]); for (let i = 0; i <= 13; i++) { const u = i / 13, X = u * W, y = V.deck(u); for (const q of [-13, 13]) ink(x, q < 0 ? S.deep : S.ink, line(X + q * k, y, X + q * 1.7 * k, Bh, 9), [15 * k, 19 * k], i * 7 + q, 0.16); ink(x, S.ink, line(X - 30 * k, y + 70 * k, X + 30 * k, y + 70 * k, 3), [10 * k], i); ink(x, S.ink, line(X - 34 * k, y + 160 * k, X + 34 * k, y + 160 * k, 3), [9 * k], i); if (i < 13) { ink(x, S.ink, line(X, y + 28 * k, X + W / 13, V.deck((i + 1) / 13) + 150 * k, 8), [6 * k], i); ink(x, S.ink, line(X + W / 13, V.deck((i + 1) / 13) + 28 * k, X, y + 150 * k, 8), [6 * k], i + 40); } }
      ink(x, S.ink, D(8 * k), [30 * k], 1, 0.08); ink(x, S.mid, D(0), [7 * k], 2, 0.25); for (let i = 0; i < 130; i++) { const u = i / 130; ink(x, S.deep, line(u * W, V.deck(u) + 5 * k, u * W, V.deck(u) + 20 * k, 2), [2 * k], i); }
      for (let i = 0; i < 260; i++) { const u = h(i + 40), X = floor(u * 14) / 13 * W + (h(i + 3) - 0.5) * 34 * k, y = Bh * (0.35 + 0.6 * h(i + 90)); ink(x, i % 2 ? '#7a4d1f' : '#170b04', line(X, y, X + 2 * k, y + k * (12 + 50 * h(i)), 3), [0.4, 1.8 * k, 0.4], i); }                             // grain
      wear(x, W, Bh, 420, ['#6d6a2a', '#8a8436', '#8f5f2a'], 11, k * 1.1); const m = [5.5 / 13 * W, V.deck(0.42)]; fillP(x, '#c99b55', [[m[0] - 34 * k, m[1] - 5 * k], [m[0] + 38 * k, m[1] - 8 * k], [m[0] + 40 * k, m[1] + 18 * k], [m[0] - 32 * k, m[1] + 21 * k]]); for (const q of [-24, 28]) { x.fillStyle = S.ink; x.beginPath(); x.arc(m[0] + q * k, m[1] + 6 * k, 2.4 * k, 0, TAU); x.fill(); }   // one new plank among the old
      for (let j = 0; j < 5; j++) ink(x, '#d9b77a', line(8 / 13 * W - 26 * k, V.deck(8 / 13) + (84 + j * 6) * k, 8 / 13 * W + 24 * k, V.deck(8 / 13) + (81 + j * 6) * k, 4, 3 * k), [3.4 * k], j); });  // a split post, bound with rope
    T.rail = layer(Bw, 130 * k, d, (x, W) => { const y = (u) => V.deck(u) + 4 * k, D = (o) => Array.from({ length: 91 }, (_, i) => [(i / 90) * W, y(i / 90) + o]); x.translate(0, 0); for (let i = 0; i <= 44; i++) { const u = i / 44, tilt = (h(i + 8) - 0.5) * 9 * k; if (i === 9 || i === 26) continue; ink(x, S.ink, line(u * W, y(u), u * W + tilt, y(u) - 38 * k, 3), [6 * k], i); if (i % 11 === 0) fillP(x, S.ink, [[u * W - 7 * k, y(u) - 40 * k], [u * W, y(u) - 54 * k], [u * W + 7 * k, y(u) - 40 * k]]); } ink(x, S.ink, D(-36 * k), [8 * k], 3, 0.24); ink(x, S.ink, D(-18 * k), [4 * k], 5, 0.1); }); V.Bw = Bw; V.Bh = Bh;
  }

  const actor = (F, fn, c, t, x, y, o) => { c.save(); c.translate(x, y); try { F[fn](c, t, o); } catch (e) { console.warn(e); } c.restore(); };   // feet on (x, y)
  // ---------- SHOT 1: the hill in front of the sun ----------
  const hillY = (x) => V.h * 0.86 - V.h * 0.075 * Math.exp(-(((x - V.figX) / (V.w * 0.27)) ** 2)) + 7 * sin(x / 90) + (x < V.w * 0.35 ? (V.w * 0.35 - x) * 0.07 : 0);
  function title(c, t, F, fight, duel0 = 0) {
    const { w, h: hh, k } = V, w2 = 1; V.figX = w * (V.port ? 0.74 : 0.66);
    birds(c, t, { x: w * 1.1 - mod(t * w * 0.055, w * 1.4), y: hh * 0.24, n: 5, s: 12 * k, col: "#15110e", seed: 3 });
    const drift = sin(t * 0.16); glow(c, V.figX, hh * 0.5, hh * 0.3, hh * 0.85, "rgba(255,150,70,.3)", "rgba(255,170,90,0)");
    c.drawImage(T.ridge.c, -w * 0.08 + drift * w * 0.012, hh * 0.86 - T.ridge.h + 24 * k, T.ridge.w, T.ridge.h); mist(c, t, w, hh * 0.79, 66 * k, "253,232,180", 0.8, w * 0.045, 21);
    windLines(c, t, { vw: w, vh: hh, n: 2, speed: w * 0.8, col: "#fff4d2", seed: 11, y0: 0.35, y1: 0.8, thick: 2.4 });
    grass(c, t, { vw: w, n: floor(w / 7), y: (x) => hillY(x) + 6, hgt: 74 * k, w: 5 * k, cols: ["#6b2414", "#8d2f17", "#c04a22"], seed: 40, wind: w2, lean: 0.1 });
    if (fight) { const o = { w, h: hh, figH: hh * (V.port ? 0.27 : 0.47), x0: w * (V.port ? 0.1 : 0.42), x1: w * (V.port ? 0.95 : 0.93), ground: (x) => hillY(x) + 8, ink: true }; c.save(); try { fight.draw(c, t + duel0, o); } catch (e) { console.warn(e); } c.restore(); }
    else if (F) actor(F, "drawStand", c, t, V.figX, hillY(V.figX) + 8, { h: hh * (V.port ? 0.42 : 0.66), mode: "ink" });
    c.fillStyle = "#15110e"; c.beginPath(); c.moveTo(-10, hh + 10); for (let x = -10; x <= w + 10; x += 14) c.lineTo(x, hillY(x) + 10); c.lineTo(w + 10, hh + 10); c.fill();
    grass(c, t, { vw: w, n: floor(w / 4), y: (x) => hillY(x) + 14, hgt: 58 * k, w: 5 * k, cols: ["#15110e", "#15110e", "#3a2015"], seed: 70, wind: w2, lean: 0.12, spread: 26, ears: 1, plume: "#ffdf9c" });
    grass(c, t, { vw: w, n: floor(w / 7), y: (x) => hillY(x) + 84 * k, hgt: 72 * k, w: 7 * k, cols: ["#0d0a08", "#1a110c", "#3a1a10"], seed: 170, wind: w2, lean: 0.15, spread: 50 });
    shade(c, w, hh * 0.8, hh, 'rgba(8,5,4,0)', 'rgba(8,5,4,.85)');
    leaves(c, t, { vw: w, vh: hh, n: 9, speed: w * 0.34, cols: ["#c9371a", "#15110e", "#e8652f"], size: 8 * k, seed: 5 });
    grit(c, t, { vw: w, n: 18, speed: w * 0.6, y0: hh * 0.45, y1: hh * 0.92, cols: ["#fff1c4", "#c9371a"], size: 1.8, streak: 0.018, seed: 6 });
  }

  // ---------- the route: he lands, the camera catches him, he goes again ----------
  // [arrive, stay, screen x on arrival, screen x on leaving (null = he holds still and the camera carries him back), stands on, how he gets to the next spot]
  const ROUTE = [[0, 1.05, -0.14, 0.5, "g", "leap"], [1.7, 0.34, 0.62, null, 0, "flip"], [2.75, 0.75, 0.58, null, "climb", "star"], [4.05, 0.75, 0.3, 0.17, "g", "dash"], [5.3, 0.45, 0.62, 0.54, "g", "leap"], [6.4, 0.6, 0.6, null, "lamp", "tuck"],
    [7.7, 0.9, 0.2, 0.42, "g", "leap"], [9.2, 0.34, 0.58, null, 1, "leap"], [10.2, 0.34, 0.46, null, 0, "flip"], [11.3, 0.5, 0.3, 0.5, "g", "leap"], [12.45, 0.6, 0.6, null, "gate", "flip"], [13.85, 0.5, 0.3, 0.56, "slide", "none"], [14.35, 0.85, 0.56, 0.42, "g", "leap"],
    [15.8, 0.78, 0.6, null, "climb", "flip"], [17.25, 0.2, 0.44, null, 2, "star"], [18.1, 2, 0.5, 1.2, "g", "none"]];
  const STEP = 5.6;                                             // full leg cycles for each screen width of ground he covers, so a burst is a blur and a jog is not
  const SPLIT = 8.62, MERGE = 11.25, CLONES = [[[7.7, 0.9, 0.2, 0.42, "g", "star"], [9.32, 0.3, 0.24, null, 2, "flip"], [10.4, 0.25, 0.27, null, 2, "leap"], [11.3, 0.5, 0.3, 0.5, "g", "none"]], [[7.7, 0.9, 0.2, 0.42, "g", "dash"], [9.0, 0.9, 0.36, 0.62, "g", "flip"], [10.75, 0.2, 0.5, null, 0, "leap"], [11.3, 0.5, 0.3, 0.5, "g", "none"]]];
  function solve(L, t, F, o) {                                  // where he is and how he holds himself at time t, for one list of stops
    const { w, k, figH, stride, cycle, v } = o, U = figH / 1060, Hof = (q) => q === "g" || q === "slide" ? 0 : q === "lamp" ? T.lampS.H : q === "gate" ? T.gateS.H : q === "climb" ? T.trunk.H : T.limb[q].H, sx = (q) => (o.port ? 0.1 + q * 1.2 : q) * w;
    const out = (n) => n[3] === null ? sx(n[2]) - v * n[1] : sx(n[3]), held = (n) => n[4] !== "g" && n[4] !== "slide";
    const runAt = (x, tt, sp) => {      // ninja run: chest low and steady, arms trailing, a slow sway up top, and legs on their own much faster beat
      const d = (x + v * tt) / (w * (o.port ? 1.7 : 1)), up = F.runPose(d * 1.3, { cycle, sway: 1.7 - 0.6 * sp }), lg = F.runPose(d * STEP * cycle, { cycle, sway: 1 }), P = F.armsBack(up, 0.72 + 0.28 * sp);
      return { ...P, hip: [P.hip[0], mix(P.hip[1], lg.hip[1], 0.35)], hipN: lg.hipN, hipF: lg.hipF, legN: lg.legN, legF: lg.legF }; };
    const stand = (n, tt) => { const a = tt - n[0], u = clamp(a / n[1]), x = n[3] === null ? sx(n[2]) - v * a : mix(sx(n[2]), sx(n[3]), L.indexOf(n) % 2 ? 1 - (1 - u) ** 1.7 : u ** 1.35); if (n[4] === "slide") return { x, y: 0, P: F.MOVES.slide };
      if (n[4] === "climb") return { x, y: T.trunk.H * mix(0.14, 1, u), wall: -1.22, P: runAt(0, tt * 2.6, 1) };   // straight up the trunk
      if (held(n)) { const dip = Math.exp(-a * 9), up = ss(0.55, 1, u); let P = F.mixPose(F.MOVES.perch, F.MOVES.crouch, max(dip * 0.9, 0.7 * up)); P = { ...P, lean: P.lean + 0.06 * sin(tt * 3.1), curl: P.curl + 0.07 * sin(tt * 3.1 - 0.9) }; return { x, y: Hof(n[4]), P }; }
      const R = runAt(x, tt, clamp(((sx(n[3]) - sx(n[2])) / n[1] / w + 0.02) * 6)), pr = L[L.indexOf(n) - 1]; return { x, y: 0, g: 1, P: pr?.[4] === "slide" ? F.mixPose(F.MOVES.slide, R, ss(0, 0.3, a)) : R }; };   // up out of the slide
    let i = 0; while (i < L.length - 1 && L[i + 1][0] <= t) i++;
    const n = L[i], m = L[i + 1]; if (!m || t <= n[0] + n[1]) return { ...stand(n, t), i };
    const t0 = n[0] + n[1], T1 = m[0] - t0, u = clamp((t - t0) / T1), A = stand(n, t0), B = stand(m, m[0]), kind = n[5], y0 = A.y, y1 = B.y, M = F.MOVES;
    if (kind === "dash") { const e = ss(0, 1, u); return { x: mix(A.x, B.x, e), y: 0, g: 1, dash: sin(PI * u), i, P: ((q) => { const R = runAt(mix(A.x, B.x, e), t, 1), L2 = { hipN: R.hipN, hipF: R.hipF, legN: R.legN, legF: R.legF }; return { ...F.mixPose(R, { ...M.dash, ...L2 }, q), ...L2 }; })(ss(0, 0.25, u) * (1 - ss(0.72, 1, u))) }; }
    const arc = figH * (0.1 + 0.42 * T1 * T1 + (kind === "flip" || kind === "tuck" ? 0.16 : 0)), y = mix(y0, y1, u) + 4 * arc * u * (1 - u), mid = { leap: M.sail, flip: M.tuck, tuck: M.tuck, star: M.star }[kind] || M.sail;
    let P = F.mixPose(A.P, M.launch, ss(0, 0.16, u)); P = F.mixPose(P, mid, ss(0.14, 0.42, u)); P = F.mixPose(P, M.reach, ss(0.58, 0.86, u)); P = F.mixPose(P, B.P, ss(0.86, 1, u));
    return { x: mix(A.x, B.x, u), y, air: 1, i, P, wall: (A.wall || 0) * (1 - ss(0, 0.4, u)) + (B.wall || 0) * ss(0.55, 1, u), rot: kind === "flip" ? TAU * ss(0.14, 0.86, u) : kind === "tuck" ? -TAU * ss(0.12, 0.88, u) : 0.12 * sin(PI * u) };
  }
  const _route = { ROUTE, CLONES, solve, T };                   // for the test scripts
  function parkour(c, t, F, o) {
    _route.o = o;
    const { w, k, Yg, figH, v, stride } = o, t1 = t - 9.5, gy = Yg + 16 * k, D = F.PALETTES?.dusk, sx = (q) => (o.port ? 0.1 + q * 1.2 : q) * w, split = t1 > SPLIT && t1 < MERGE;
    const prop = (n) => { const S = n[4] === "lamp" ? T.lampS : n[4] === "gate" ? T.gateS : n[4] === "climb" ? T.trunk : typeof n[4] === "number" ? T.limb[n[4]] : null; if (!S) return; const x = sx(n[2]) - v * (t1 - n[0]); if (x > w + S.w * 3 || x < -S.w * 3) return; c.drawImage(S.c, x - S.ax, gy - S.h + 4, S.w, S.h); if (S === T.trunk) { const C = T.canopy; c.drawImage(C.c, x - C.ax, gy - S.H - C.h * 0.82, C.w, C.h); } };
    for (const L of split ? [ROUTE, ...CLONES] : [ROUTE]) { const S = solve(L, t1, F, o); glow(c, S.x, gy - S.y - figH * 0.5, 0, figH, "rgba(255,226,164,.5)", "rgba(255,214,150,0)"); }   // behind the trees, so they stay solid
    for (const n of ROUTE) if (n[4] === "gate") prop(n); for (const L of CLONES) L.forEach((n, i) => i % 2 || prop(n)); const front = (n, i) => n[4] !== "gate" && typeof n[4] === "number" && i % 2 === 1; ROUTE.forEach((n, i) => { if (n[4] !== "gate" && !front(n, i)) prop(n); });
    const puff = (x, y, a, s, seed, col) => { if (a <= 0 || a >= 1) return; c.fillStyle = col; c.globalAlpha = 0.96 * (1 - ss(0.45, 1, a)); c.beginPath(); for (let i = 0; i < 9; i++) { const b = h(seed + i) * TAU, d = s * (0.25 + 0.75 * h(seed + i + 9)) * a ** 0.45, rr = s * (0.16 + 0.2 * h(seed + i + 20)) * (1 - 0.55 * a); const px = x + cos(b) * d, py = y + sin(b) * d * 0.7 - a * s * 0.2; c.moveTo(px + rr, py); c.arc(px, py, rr, 0, TAU); } c.fill(); c.globalAlpha = 1; };
    const one = (L, seed) => {
      const at = (q) => solve(L, q, F, o), S = at(t1), put = (S, a, q) => { c.save(); c.globalAlpha = a; c.translate(S.x, gy - S.y); c.rotate(S.wall || 0); try { F.drawPose(c, S.P, { h: figH, rot: S.rot, clock: q + 9.5, mode: "ink", pal: D }); } catch (e) { console.warn(e); } c.restore(); };
      L.forEach((n, i) => { const g = n[4] === "g" || n[4] === "slide"; for (const [q, big] of [[n[0], 1], [n[0] + n[1], 0.8]]) if (q > 0) { const e = at(q + (big === 1 ? 0 : -0.001)); puff(e.x - v * (t1 - q) - figH * 0.05, gy - e.y - 4, (t1 - q) / (g ? 0.7 : 0.4), figH * (g ? 0.3 : 0.13) * big, i * 40 + seed, g ? "#f7d9ab" : "#b8694c"); } });
      if (S.g) for (let i = 0; i < 4; i++) { const xw = S.x + v * t1, sl = (w * (o.port ? 1.7 : 1)) / STEP / 2, d = mod(xw, sl) + i * sl, q = xw - d; puff(q - v * t1 - figH * 0.1, gy - 3, d / (sl * 4), figH * 0.13, floor(q / 50) + seed, "#f7d9ab"); }
      const hi = clamp(S.y / (figH * 1.6)); cast(c, S.x - figH * 0.04, gy + 3 * k, figH * mix(0.27, 0.12, hi), figH * 0.026, `rgba(46,18,26,${0.55 - 0.4 * hi})`);
      if (S.dash > 0.02) for (let i = 5; i > 0; i--) put(at(t1 - i * 0.028), 0.09 * S.dash * (6 - i), t1 - i * 0.028);          // the blur he leaves behind
      if (S.dash > 0.02) { c.fillStyle = "#1b0b10"; c.globalAlpha = 0.7 * S.dash; c.beginPath(); for (let i = 0; i < 9; i++) { const y = gy - figH * (0.12 + 0.8 * h(i + 3)), L2 = figH * (0.7 + 1.1 * h(i + 30)) * S.dash; brush(c, [[S.x - figH * 0.1, y], [S.x - figH * 0.1 - L2, y + 3]], [figH * 0.012, 0.4], i); } c.fill(); c.globalAlpha = 1; }
      if (S.g || S.wall < -1.2) for (const [d, a] of [[0.034, 0.16], [0.017, 0.3]]) put(at(t1 - d), a, t1 - d);          // legs smear, the steady chest does not
      put(S, 1, t1); return S;
    };
    if (split) CLONES.forEach((L, i) => one(L, 700 + i * 90)); one(ROUTE, 300);
    // what he passes behind: some of the trees, and the crown of any trunk he climbs
    for (const L of CLONES) L.forEach((n, i) => { if (i % 2) prop(n); }); ROUTE.forEach((n, i) => { if (front(n, i)) prop(n); if (n[4] === "climb") { const x = sx(n[2]) - v * (t1 - n[0]), C = T.canopy; if (x < w + C.w && x > -C.w) { c.globalAlpha = 0.45; c.drawImage(C.c, x - C.ax, gy - T.trunk.H - C.h * 0.82, C.w, C.h); c.globalAlpha = 1; } } });   // a thin layer in front; the solid crown is behind him
    for (const q of [0.95, 5.0, 7.7, 11.9, 14.9]) { const x = w * 0.42 - v * 2.1 * (t1 - q), C = T.fg; if (x < w + C.w && x > -C.w) c.drawImage(C.c, x - C.w / 2, gy + 150 * k - C.h, C.w, C.h); }   // whips past between him and the camera
    for (const [q, n] of [[SPLIT, 3], [MERGE, 3]]) if (t1 > q && t1 < q + 0.7) for (let i = 0; i < n; i++) { const e = solve(i ? CLONES[i - 1] : ROUTE, q, F, o); puff(e.x - v * (t1 - q) * 0.4 + (i - 1) * figH * 0.12, gy - e.y - figH * 0.45, (t1 - q) / 0.65, figH * 0.62, 60 + i * 30, i ? "#fdecc8" : "#f7d9ab"); }          // the clone cloud
  }

  // ---------- SHOT 2: locked camera, everything else flies ----------
  function run(c, t0, F) {
    const { k, Yg, port } = V, z = port ? 0.8 : 0.72, w = V.w / z, hh = Yg + (V.h - Yg) / z, t = t0, surge = gust(0, t0 * 0.35); c.save(); c.translate(0, Yg * (1 - z)); c.scale(z, z); // the pace itself surges
    const figH = V.h * (port ? 0.25 : 0.33) / z, cycle = 0.76, stride = F?.strideLength ? F.strideLength(figH) : figH * 1.8, v = w * (port ? 0.58 : 0.34) /* the camera's pace: he outruns it, then lets it catch him */, vf = v * 1.9, pos = t * v;
    scrollTile(c, T.far, w, pos * 0.014, Yg - T.far.h - 118 * k);
    { const q = 1.22, tw = T.tower.w * q, th = T.tower.h * q; c.drawImage(T.tower.c, w * (port ? 0.3 : 0.5) - tw / 2 - (t - 9.5) * 7 * k, Yg - 150 * k - th * 0.93, tw, th); }
    mist(c, t, w, Yg - 215 * k, 46 * k, '253,218,164', 0.85, v * 0.09, 5);
    birds(c, t, { x: w * 1.2 - mod(t * w * 0.16, w * 1.7), y: hh * 0.3, n: 5, s: 13 * k, col: B.ink, seed: 9, beat: 2.2 });
    scrollTile(c, T.mid, w, pos * 0.04, Yg - T.mid.h + 26 * k);
    grass(c, t, { vw: w, n: floor(w / 2.6), y: Yg - 8, hgt: 74 * k, w: 5 * k, cols: [B.mid2, '#965041', '#b76e4e', B.mid2], seed: 210, scroll: pos * 0.32, wind: 1, lean: 0.35, spread: 14 });
    shade(c, w, Yg - 120 * k, Yg + 4, 'rgba(46,18,26,0)', 'rgba(46,18,26,.34)');
        scrollTile(c, T.road, w, pos, Yg - 6); 
    dustSheet(c, t, { vw: w, y: Yg + 10 * k, hgt: 30 * k * (1 + surge), speed: v * 0.8, col: "rgba(255,236,200,.4)", seed: 3 });
    if (F?.runPose) parkour(c, t, F, { w, k, Yg, figH, cycle, stride, v, port });
    shade(c, w, Yg + 30 * k, hh, 'rgba(46,18,26,0)', 'rgba(46,18,26,.7)');
    grit(c, t, { vw: w, n: port ? 40 : 80, speed: vf, y0: hh * 0.3, y1: Yg + 30 * k, cols: ['rgba(255,236,200,.6)', 'rgba(255,236,200,.42)'], size: 1.9 * k, streak: 0.028, seed: 12 });
    c.fillStyle = '#381822'; c.beginPath(); c.moveTo(-10, hh + 10); for (let x = -10; x <= w + 12; x += 12) c.lineTo(x, Yg + (36 + 5 * sin((x + pos * 0.45) / 97) + 3 * sin((x + pos * 0.45) / 41)) * k); c.lineTo(w + 12, hh + 10); c.fill(); // dark verge: the near grass moves over its own tone, not over the pale road
    grass(c, t, { vw: w, n: floor(w / 2.2), y: Yg + 74 * k, hgt: 62 * k, w: 8 * k, cols: [B.ink, "#381822", "#53252d", "#431e27"], seed: 500, scroll: pos * 0.45, wind: 1, lean: 0.45, spread: 70, ears: 1, plume: "#7e3f3a" });
    leaves(c, t, { vw: w, vh: hh, n: port ? 8 : 15, speed: vf * 0.5, cols: [B.white, B.red, B.mid2, B.white], size: 11 * k, seed: 21 });
    windLines(c, t, { vw: w, vh: hh, n: 11, speed: vf * 0.85, col: B.white, seed: 30, y0: 0.04, y1: 0.86, thick: 4.4 * k });
    c.restore();
  }

  // ---------- SHOT 3: the river ----------
  function river(c, t, F, u) {
    const { w, h: hh, k, port } = V, hz = hh * 0.52, pan = ss(0, 1, u); V.hz = hz;
    c.drawImage(T.bank.c, -pan * w * 0.1, hz - T.bank.h + 6, T.bank.w, T.bank.h);
    ink(c, S.ink, line(-10, hz + 2, w + 10, hz + 2, 60), [7 * k], 9, 0.6); c.globalAlpha = 0.28; for (let i = 0; i < 9; i++) c.drawImage(T.bank.c, 0, T.bank.c.height * (1 - (i + 1) / 14), T.bank.c.width, T.bank.c.height / 14, -pan * w * 0.1 + sin(t * 2.3 + i * 1.7) * 6 * k, hz + 6 + i * T.bank.h / 14, T.bank.w, T.bank.h / 14 + 1); c.globalAlpha = 1;
    birds(c, t, { x: w * 1.1 - mod(t * w * 0.06, w * 1.5), y: hh * 0.17, n: 4, s: 11 * k, col: S.ink, seed: 13 });
    const X0 = -(V.Bw - w) * mix(0.2, 0.75, pan), Y0 = hz - 116 * k, uF = clamp((mix(0.17, 0.43, pan) * w - X0) / V.Bw);
    c.save(); c.globalAlpha = 0.3; c.translate(X0, hz + 330 * k); c.scale(1, -0.72); for (let i = 0; i < 12; i++) { const sy = (i / 12) * V.Bh; c.drawImage(T.bridge.c, 0, (sy / V.Bh) * T.bridge.c.height, T.bridge.c.width, T.bridge.c.height / 12, sin(t * 2.6 + i * 1.4) * 7 * k, sy, V.Bw, V.Bh / 12 + 1); } c.restore(); // broken reflection
    c.fillStyle = 'rgba(74,52,18,.5)'; c.beginPath(); for (let i = 0; i < 14; i++) { const x = w * h(i + 300), y = mix(hz + 90 * k, hh + 10, h(i + 350)), l = k * (50 + 120 * h(i + 390)); brush(c, Array.from({ length: 9 }, (_, j) => [x - (j / 8) * l, y + sin(t * 2.4 - j * 0.8 + i) * j * 1.3 * k]), [6 * k, 7 * k, 0.5], i, 0.05); } c.fill();
    mist(c, t, w, hz - 6 * k, 38 * k, '250,226,170', 0.75, w * 0.02, 31); shade(c, w, hh * 0.72, hh, 'rgba(42,20,8,0)', 'rgba(42,20,8,.45)');
    school(c, t, w, hh, hz + 90 * k, port ? 0.7 : k);
    c.drawImage(T.bridge.c, X0, Y0, V.Bw, V.Bh);
    for (let i = 0; i <= 13; i++) { const px = X0 + (i / 13) * V.Bw, py = Y0 + V.Bh - 4, a = mod(t * 0.8 + h(i), 1); ring(c, px, py, k * (20 + 34 * a), (1 - a) * 0.8, S.light, 2); }
    if (F) actor(F, "drawWalk", c, t, X0 + uF * V.Bw, Y0 + V.deck(uF) - 2, { h: 168 * k, mode: "cel", pal: F.PALETTES?.sepia });
    c.drawImage(T.rail.c, X0, Y0, V.Bw, T.rail.h);
    for (let i = 0; i < 5; i++) { const x = w * (0.46 + 0.52 * h(i + 730)) + sin(t * 0.7 + i) * 5, y = hh * (0.88 + 0.11 * h(i + 760)), q = k * (24 + 26 * h(i + 790)), a = 0.4 + i + 0.05 * sin(t + i); for (const [col, o] of [[S.ink, 3 * k], ['#7c7a2c', 0]]) { c.fillStyle = col; c.beginPath(); c.moveTo(x, y + o); c.ellipse(x, y + o, q, q * 0.42, 0, a, a + 5.7); c.fill(); } c.strokeStyle = S.ink; c.lineWidth = 1.2; c.beginPath(); for (let j = 1; j < 7; j++) { c.moveTo(x, y); c.lineTo(x + cos(a + j * 0.8) * q * 0.85, y + sin(a + j * 0.8) * q * 0.36); } c.stroke(); }
    leap(c, t, w, hh, port ? 0.65 : k);
    for (let i = 0; i < 7; i++) { const r = h(i + 600), yy = mix(hz + 60 * k, hh, h(i + 640)), x = mod(r * w * 3 - t * (30 + 60 * h(i + 610)) * k, w + 60) - 30, s = k * (6 + 9 * r); c.save(); c.translate(x, yy + sin(t * 2 + i) * 2); c.scale(1, 0.5); c.rotate(t * 0.5 + i); c.fillStyle = i % 3 ? S.red : "#e58a2b"; c.beginPath(); for (let j = 0; j < 10; j++) { const a = (j / 10) * TAU, q = j % 2 ? s * 0.42 : s; c.lineTo(cos(a) * q, sin(a) * q); } c.fill(); c.restore(); } // maple leaves afloat
    // near bank with reeds, a heron, dragonflies
    const bank = (x) => hh * 0.97 + max(0, x - w * 0.24) * 0.32 - 12 * sin(x / 160); c.fillStyle = S.ink; c.beginPath(); c.moveTo(-10, hh + 10); for (let x = -10; x < w * 0.5; x += 16) c.lineTo(x, bank(x)); c.lineTo(w * 0.5, hh + 10); c.fill();
    ring(c, w * 0.415, hh * 0.9, k * (26 + 30 * mod(t * 0.6, 1)), 0.8 * (1 - mod(t * 0.6, 1)), S.light, 2); heron(c, t, w * 0.41, hh * 0.9, 150 * k);
    grass(c, t, { vw: w, n: 240, x0: -40, x1: w * 0.42, y: (x) => bank(x) + 12, hgt: 175 * k, w: 7 * k, cols: [S.ink, "#3d2210", S.mid], seed: 820, wind: 0.8, lean: 0.05, spread: 20, ears: 1, plume: "#f3dca4", shape: (x) => 1.1 - 0.8 * ss(0, w * 0.4, x) + 0.25 * sin(x / 40) });
    for (let i = 0; i < 1; i++) { const q = t * 0.8 + i * 9, x = w * (0.16 + 0.1 * i) + sin(q * 1.3) * 90 * k + sin(q * 3.1) * 30 * k, y = hh * 0.66 + cos(q * 1.7) * 60 * k; dragonfly(c, x, y, 20 * k, t, i); }
    leaves(c, t, { vw: w, vh: hh, n: 7, speed: w * 0.2, cols: [S.red, "#e58a2b", S.deep], size: 9 * k, seed: 31, fall: 0.35 });
    windLines(c, t, { vw: w, vh: hh, n: 2, speed: w * 0.6, col: "#fff2cd", seed: 44, y0: 0.05, y1: 0.6, thick: 2.4 });
  }
  function heron(c, t, x, y, s) {                                // grey heron: long folded back, S neck, dagger bill, brow stripe; now and then it strikes
    const m = mod(t / 6.5, 1), look = ss(0.42, 0.47, m) - ss(0.56, 0.72, m), bob = sin(t * 1.4) * s * 0.006, I = S.ink, G = "#b79a62", D = "#7d6335", hx = x + s * (0.27 + 0.2 * look), hy = y - s * (0.98 - 0.78 * look) + bob, P = (u, v) => [x + s * u, y - s * v + bob];
    if (look > 0.7) ring(c, hx + s * 0.2, y, s * 0.2, 0.9, S.light, 2);
    ink(c, I, [[x - s * 0.02, y], [x - s * 0.06, y - s * 0.25], [x + s * 0.0, y - s * 0.5]], [s * 0.02, s * 0.03, s * 0.05], 1, 0.04); ink(c, I, [[x + s * 0.1, y], [x + s * 0.05, y - s * 0.25], [x + s * 0.05, y - s * 0.5]], [s * 0.02, s * 0.03, s * 0.05], 2, 0.04);
    const neck = curve([P(0.1, 0.6), P(0.24, 0.66 - 0.1 * look), P(0.13 + 0.12 * look, 0.82 - 0.3 * look), [hx - s * 0.02, hy]], 8); ink(c, I, neck, [s * 0.17, s * 0.1, s * 0.075, s * 0.075], 3, 0.02); ink(c, S.light, neck, [s * 0.145, s * 0.075, s * 0.05, s * 0.05], 3, 0.02); c.fillStyle = I; c.beginPath(); for (let i = 5; i < neck.length - 5; i += 3) brush(c, [[neck[i][0] + s * 0.012, neck[i][1]], [neck[i + 2][0] + s * 0.012, neck[i + 2][1]]], [s * 0.004, s * 0.012, 0.4], i); c.fill();
    const back = curve([P(0.18, 0.66), P(0.02, 0.71), P(-0.22, 0.6), P(-0.46, 0.42), P(-0.36, 0.42), P(-0.12, 0.42), P(0.1, 0.46), P(0.2, 0.56), P(0.18, 0.66)], 6); c.fillStyle = I; c.beginPath(); poly(c, back.map(([a, b]) => [x + (a - x) * 1.05, y - s * 0.56 + (b - (y - s * 0.56)) * 1.09])); c.fill(); fillP(c, G, back); fillP(c, D, curve([P(0.08, 0.56), P(-0.16, 0.5), P(-0.45, 0.42), P(-0.2, 0.42), P(0.06, 0.46), P(0.08, 0.56)], 5));
    c.fillStyle = I; c.beginPath(); for (let i = 0; i < 7; i++) brush(c, curve([P(0.08 - i * 0.045, 0.65 - i * 0.018), P(-0.08 - i * 0.04, 0.58 - i * 0.02), P(-0.26 - i * 0.025, 0.46 - i * 0.006)], 5), [0.4, s * 0.008, 0.4], i); for (let i = 0; i < 4; i++) brush(c, curve([P(0.2, 0.58 - i * 0.02), P(0.17 + 0.01 * sin(t * 4 + i), 0.48 - i * 0.02), P(0.12 + 0.03 * sin(t * 4 + i), 0.38 - i * 0.01)], 4), [s * 0.012, s * 0.008, 0.3], i); c.fill(); fillP(c, I, [P(-0.34, 0.5), P(-0.58, 0.36), P(-0.4, 0.4)]);
    c.save(); c.translate(hx, hy); c.rotate(0.05 + 0.75 * look); const h2 = (a) => a.map(([u, v]) => [u * s, v * s]); fillP(c, I, h2([[-0.06, -0.035], [0.02, -0.055], [0.08, -0.03], [0.08, 0.025], [0, 0.04], [-0.06, 0.02]])); fillP(c, S.light, h2([[-0.045, -0.02], [0.02, -0.042], [0.07, -0.02], [0.07, 0.015], [0, 0.028], [-0.045, 0.012]])); fillP(c, I, h2([[0.045, -0.03], [-0.02, -0.04], [-0.2, 0.03 + 0.02 * sin(t * 5)], [-0.05, -0.012]])); fillP(c, I, h2([[0.065, -0.032], [0.31, 0.01], [0.065, 0.028]])); fillP(c, "#e08a2a", h2([[0.075, -0.02], [0.27, 0.007], [0.075, 0.016]])); c.fillStyle = I; c.beginPath(); c.arc(s * 0.045, -s * 0.012, s * 0.009, 0, TAU); c.fill(); c.restore();
  }
  function dragonfly(c, x, y, s, t, i) { c.save(); c.translate(x, y); c.rotate(0.3 * sin(t * 2 + i)); ink(c, S.red, [[s, 0], [-s * 1.1, s * 0.12]], [s * 0.22, s * 0.1], i); c.fillStyle = "rgba(255,246,214,.75)"; c.beginPath(); for (const [dx, a] of [[0.45, -1], [0.2, -0.7], [0.45, 1], [0.2, 0.7]]) { const f = a * (0.8 + 0.2 * sin(t * 9 + i)); c.moveTo(dx * s, 0); c.quadraticCurveTo(dx * s - s * 0.5, f * s * 1.4, dx * s - s * 0.1, f * s * 1.5); c.quadraticCurveTo(dx * s + s * 0.2, f * s * 0.8, dx * s, 0); } c.fill(); c.restore(); }

  // ---------- SHOT 4: ink, the hawk, and he keeps running ----------
  const BR = [[-0.06, 0.86], [0.09, 0.77], [0.24, 0.735], [0.35, 0.68], [0.47, 0.655], [0.56, 0.665]], SUB = [[[0.24, 0.735], [0.3, 0.82], [0.38, 0.86]], [[0.35, 0.68], [0.38, 0.58], [0.44, 0.545]], [[0.09, 0.77], [0.13, 0.66], [0.2, 0.61]]], TIPS = [[0.44, 0.545], [0.38, 0.86], [0.19, 0.745], [0.55, 0.663], [0.2, 0.61]];
  function inkShot(c, t, F, tf) {
    const { w, h: hh, k, port } = V, I = "#141210", go = tf - 50, sway = (x) => (x * 9 * k + 3 * k) * (gust(0, t * 0.7) - 0.5) * 1.6 + sin(t * 2.2) * x * 5 * k, M = ([a, b]) => [a * w, b * hh * (port ? 0.72 : 1) + sway(max(0, a))];
    const fx = w * 0.77, fy = hh * 0.3; c.fillStyle = I; c.beginPath(); for (let i = 0; i < 26; i++) { const a = h(i + 30) * TAU, pulse = 0.5 + 0.5 * sin(t * 0.8 + h(i + 200) * TAU), R1 = w * (0.36 + 0.26 * h(i + 99) + 0.16 * pulse), R0 = w * 1.1, q = (1 - pulse * 0.8) * (1 + 7 * h(i + 60)) * k, X0 = fx + cos(a) * R0, Y0 = fy + sin(a) * R0 * 0.7; c.moveTo(X0 - sin(a) * q, Y0 + cos(a) * q); c.lineTo(fx + cos(a) * R1, fy + sin(a) * R1 * 0.7); c.lineTo(X0 + sin(a) * q, Y0 - cos(a) * q); } c.fill();
    // the road below, and him still running on it
    const ry = hh * 0.95, figH = hh * (port ? 0.185 : 0.245), v = figH * 2.36 /* his own pace, so his feet grip */, pos = t * v; c.fillStyle = I; c.beginPath(); c.moveTo(-10, hh + 10); for (let x = -10; x <= w + 12; x += 12) c.lineTo(x, ry + 6 * sin((x + pos * 0.8) / 130) * 0.6 + 2); c.lineTo(w + 12, hh + 10); c.fill();
    const rx = w * (port ? 0.8 : 0.4); footDust(c, t, { x: rx, y: ry + 3, hgt: figH, cycle: 0.76, contacts: F?.footContacts ? F.footContacts(0.76).map((f) => ({ phase: f.phase, x: (f.x ?? 0) * (abs(f.x ?? 0) < 3 ? figH : 1) })) : [{ phase: 0, x: 0 }, { phase: 0.5, x: 0 }], speed: v * 0.6, a: "#f3f0e9", b: "#77716a" });
    if (F) actor(F, "drawRun", c, t, rx, ry + 4, { h: figH, cycle: 0.76, sway: 2, mode: "ink", pal: F.PALETTES?.ink });
    grass(c, t, { vw: w, n: floor(w / 3), y: ry + 12, hgt: 46 * k, w: 5 * k, cols: [I, "#1f1c19", "#2b2723"], seed: 900, scroll: pos, wind: 1, lean: 0.35, spread: 18 });
    const bough = (pts, ws, sd) => { const p = pts.map(M), q = []; for (let i = 0; i < p.length - 1; i++) for (let j = 0; j < 9; j++) q.push([mix(p[i][0], p[i + 1][0], j / 9), mix(p[i][1], p[i + 1][1], j / 9)]); q.push(p.at(-1)); ink(c, I, q, ws.map((z) => z * k), sd, 0.22); c.fillStyle = "#f3f0e9"; c.beginPath(); for (let i = 3; i < q.length - 4; i += 5) brush(c, [[q[i][0], q[i][1] - ws[0] * k * 0.12], [q[i + 3][0], q[i + 3][1] - ws[0] * k * 0.1]], [0.4, 2.2 * k, 0.4], i); c.fill(); };
    SUB.forEach((s, i) => bough(s, [26, 15, 5], i * 40)); bough(BR, [84, 62, 46, 32, 18, 9], 7);
    c.fillStyle = I; c.beginPath(); TIPS.forEach((p, j) => { const [x, y] = M(p); for (let i = 0; i < 46; i++) { const a = -PI + (h(j * 50 + i) - 0.15) * PI * 1.25 + 0.16 * sin(t * (5 + 4 * h(i)) + i) - 0.25 * gust(x, t), l = k * (34 + 54 * h(i + j * 9)); brush(c, [[x, y], [x + cos(a) * l * 0.5, y + sin(a) * l * 0.5 - 3], [x + cos(a) * l, y + sin(a) * l]], [3.4 * k, 2.4 * k, 0.3], i); } }); c.fill();
    hawk(c, t, go, M([0.5, 0.655]), 150 * k, w, hh);
    leaves(c, t, { vw: w, vh: hh, n: 10, speed: w * 0.45, cols: [I, "#d8361c", I], size: 9 * k, seed: 61 });
    windLines(c, t, { vw: w, vh: hh, n: 3, speed: w * 1.1, col: I, seed: 64, y0: 0.05, y1: 0.7, thick: 2.6 * k });
    grit(c, t, { vw: w, n: 26, speed: v * 1.6, y0: hh * 0.55, y1: ry, cols: [I], size: 1.8, streak: 0.02, seed: 65 });
  }
  function hawk(c, t, go, [px, py], s, w, hh) {
    const I = "#141210", P = "#f3f0e9"; let x = px, y = py, sc = 1, a = -0.55 + 0.03 * sin(t * 1.3), f = null;
    if (go > 0) { const u = clamp(go / 5); x = mix(px, w * 0.77, ss(0, 1, u)) + w * 0.1 * sin(t * 0.5) * ss(0.7, 1, u); y = mix(py, hh * 0.27, 1 - (1 - u) ** 1.6) + hh * 0.05 * cos(t * 0.7) * ss(0.7, 1, u); sc = mix(1, 0.85, u); a = -0.35 * (1 - u); f = go < 5 ? sin(go * TAU * 1.9) : 0.25 + 0.2 * sin(t * 1.4) + 0.6 * max(0, sin(t * 0.8)) * sin(t * TAU * 1.6); }
    c.save(); c.translate(x, y - (f === null ? s * 0.3 : 0)); c.scale(sc, sc); c.rotate(a);
    const wing = (sd, col) => {                                  // arm lifts first, the hand follows a beat later
      const lag = go < 5 ? sin(go * TAU * 1.9 - 0.7) : f, wr = [s * (0.3 - 0.06 * abs(f)), -s * 0.62 * f * sd - s * 0.06], hd = [wr[0] - s * 0.12, wr[1] - s * 0.5 * lag * sd], p = [[s * 0.2, -s * 0.08], [s * 0.3, -s * 0.3 * f * sd - s * 0.08], wr], N = 7, tips = [];
      for (let i = 0; i < N; i++) { const u = i / (N - 1), tx = mix(hd[0] + s * 0.02, wr[0] - s * 0.5, u), ty = mix(hd[1] - s * 0.3 * lag * sd, wr[1] - s * 0.12 * lag * sd, u ** 1.3), rx = mix(wr[0], wr[0] - s * 0.3, u), ry = mix(wr[1] - s * 0.18 * lag * sd, wr[1] + s * 0.05 * sd * lag, u); tips.push([rx, ry, tx, ty]); p.push([mix(rx, tx, 0.55) + s * 0.022, mix(ry, ty, 0.55)], [tx, ty], [mix(rx, tx, 0.5) - s * 0.03, mix(ry, ty, 0.5)]); }
      for (let i = 0; i < 6; i++) { const u = i / 5; p.push([mix(wr[0] - s * 0.42, -s * 0.3, u), mix(wr[1] + s * 0.04, -s * 0.02, u) + (i % 2 ? s * 0.035 : 0)]); } fillP(c, col, p);
      c.fillStyle = P; c.beginPath(); for (const q of tips) brush(c, [[q[0], q[1]], [mix(q[0], q[2], 0.8), mix(q[1], q[3], 0.8)]], [0.4, s * 0.009, 0.3], 1); for (let i = 0; i < 8; i++) { const u = i / 8; brush(c, [[mix(wr[0] - s * 0.1, s * 0.1, u), mix(wr[1], -s * 0.05, u)], [mix(wr[0] - s * 0.33, -s * 0.22, u), mix(wr[1] + s * 0.02, -s * 0.03, u)]], [0.4, s * 0.012, 0.3], i); } c.fill(); fillP(c, P, [[wr[0] - s * 0.05, wr[1] - s * 0.02], [wr[0] - s * 0.2, wr[1] - s * 0.05 * lag * sd], [wr[0] - s * 0.24, wr[1] + s * 0.04], [wr[0] - s * 0.1, wr[1] + s * 0.05]]); };
    if (f !== null) wing(0.8, "#4a453e");
    const tw = 0.03 * sin(t * 2.6); fillP(c, I, [[s * 0.52, -s * 0.1], [s * 0.45, -s * 0.165], [s * 0.34, -s * 0.17], [s * 0.2, -s * 0.14], [-s * 0.05, -s * 0.11], [-s * 0.34, -s * 0.03], [-s * 0.82, -s * (0.1 + tw)], [-s * 0.72, -s * tw], [-s * 0.84, s * (0.1 - tw)], [-s * 0.34, s * 0.06], [s * 0.05, s * 0.1], [s * 0.27, s * 0.04], [s * 0.4, -s * 0.04], [s * 0.47, -s * 0.06]]);
    c.fillStyle = P; c.beginPath(); for (let i = 0; i < 14; i++) brush(c, [[s * (0.26 - 0.045 * i), s * (0.03 - 0.03 * (i % 3))], [s * (0.2 - 0.045 * i), s * (0.045 - 0.03 * (i % 3))]], [s * 0.012, 0.4], i); for (let i = 0; i < 4; i++) brush(c, line(-s * 0.38, s * (0.0 + 0.012 * i), -s * 0.78, s * (-0.06 + 0.045 * i - tw), 4), [0.4, s * 0.008, 0.4], i); if (f === null) for (let i = 0; i < 6; i++) brush(c, line(s * (0.14 - i * 0.03), -s * 0.09 + i * s * 0.022, -s * (0.5 + i * 0.02), -s * 0.03 + i * s * 0.014, 5), [0.4, s * 0.013, 0.4], i); c.fill();
    c.fillStyle = "#d8361c"; c.beginPath(); c.arc(s * 0.43, -s * 0.115, s * 0.016, 0, TAU); c.fill(); fillP(c, "#d8361c", [[s * 0.5, -s * 0.125], [s * 0.565, -s * 0.1], [s * 0.57, -s * 0.05], [s * 0.545, -s * 0.07], [s * 0.5, -s * 0.07]]);
    if (f !== null) wing(1, I); c.restore();
  }
  const paper = (c) => { c.globalCompositeOperation = 'multiply'; c.drawImage(T.aged.c, 0, 0, V.w, V.h); c.globalCompositeOperation = 'source-over'; };
  return { _route, resize, title, run, river, ink: inkShot, paper, get V() { return V; } };
}
