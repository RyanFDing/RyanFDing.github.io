// figure.js: Mugen-based swordsman for canvas 2D. Every function is pure in t.
// Loops: run 2 cycles, walk 4 cycles, stand 12 s.
// Units: the body is authored in "u", 1060 u from ground to hair top; y is down, the ground is y = 0.
// Sprint keys follow Muybridge, Animal Locomotion plate 61 (1887, Wellcome Collection, public domain).
const { sin, cos, PI, hypot, atan2, acos, floor, round, max, min, abs, sqrt } = Math;
const TAU = PI * 2, D = PI / 180, FULL = 1060;
const lerp = (a, b, k) => a + (b - a) * k;
const clamp = (v, a = 0, b = 1) => max(a, min(b, v));
const mod1 = v => v - floor(v);

// ---------- palettes ----------
const cel = {
  ink: '#120d12', line: '#120d12', rim: '#ffd9a8', hatch: '#120d12',
  skin: '#cf9563', skinS: '#8f5a3d', skinF: '#8f5a3d', skinFS: '#6d4230',
  red: '#b5262b', redS: '#74131f', redF: '#74131f', redL: '#ec6a4e', lining: '#1d1722', liningL: '#3a2d40',
  shirt: '#d9d3cf', shirtS: '#948da0', shorts: '#44424f', shortsS: '#292733', shortsF: '#292733', shortsFS: '#1c1a24', shortsL: '#7d7a8c',
  hair: '#231d29', hairS: '#120d16', hairL: '#6b6076', wood: '#8a5a35', woodS: '#4e2f1e', woodF: '#4e2f1e',
  scab: '#5b2032', scabS: '#36111f', scabL: '#a34f5c', brass: '#d6a546', grip: '#e6dfd2', gripS: '#a29a9a',
  acc: 'rgba(26,6,34,0.45)', patch: '#8f4a44', band: '#2f63b4', cord: '#2f7f8c', ochre: '#c79a4b', eye: '#f4efe6', iris: '#4a3a3a', bead: '#5cc7e0', stalk: '#8d9a4a', trim: '#b5262b',
};
const tone = (dark, mid, light, pale, spot) => ({
  ink: dark, line: dark, fine: dark, hatch: dark, acc: 'rgba(8,8,24,0.4)', patch: mid, rim: pale, skin: light, skinS: mid, skinF: mid, skinFS: mid,
  shirt: pale, shirtS: light, shorts: mid, shortsS: dark, shortsF: dark, shortsFS: dark, shortsL: light,
  lining: dark, liningL: mid, hair: dark, hairS: dark, hairL: mid, wood: mid, woodS: dark, woodF: dark,
  scab: mid, scabS: dark, scabL: light, brass: light, grip: pale, gripS: light, band: dark, cord: mid, ochre: light,
  eye: pale, iris: dark, bead: pale, stalk: dark, ...spot,
});
const allOf = (fill, line) => Object.fromEntries(Object.keys(cel).map(k => [k, ['line', 'rim', 'hatch', 'trim', 'stalk'].includes(k) ? line : fill]));
cel.fine = cel.line;
export const PALETTES = {
  cel,
  blue: tone('#0b1b36', '#2f4f78', '#7d9cbb', '#dfe8ea', { red: '#c5302c', redS: '#7f1a24', redF: '#7f1a24', redL: '#f07a5a', trim: '#c5302c' }),
  sepia: tone('#24160d', '#6d4a2c', '#b98f5c', '#ecd9ae', { red: '#8a4526', redS: '#532613', redF: '#532613', redL: '#cf8a55', trim: '#b98f5c' }),
  dusk: { ...allOf('#1b0b10', '#e2552f'), fine: null, acc: null, rim: null, redL: null, shortsL: null, scabL: null, trim: '#1b0b10', stalk: '#1b0b10', flat: true },
  ink: { ...allOf('#0a0506', '#ee1c25'), fine: null, acc: null, rim: null, redL: null, shortsL: null, scabL: null, trim: '#0a0506', stalk: '#0a0506', flat: true },
};

// ---------- drawing primitives ----------
// A shape is a list of [x, y, b]; b bows the edge that arrives at the point (positive = outward when clockwise).
function trace(c, p) {
  const n = p.length;
  c.moveTo(p[0][0], p[0][1]);
  for (let i = 1; i <= n; i++) {
    const q = p[i % n], b = q[2];
    if (b) { const a = p[i - 1]; c.quadraticCurveTo((a[0] + q[0]) / 2 + (q[1] - a[1]) * b * 2, (a[1] + q[1]) / 2 - (q[0] - a[0]) * b * 2, q[0], q[1]); }
    else c.lineTo(q[0], q[1]);
  }
  c.closePath();
}
const fill = (c, p, col) => { if (!col) return; c.fillStyle = col; c.beginPath(); trace(c, p); c.fill(); };
// Ink silhouette: every vertex pushed out along its normal, heavier on the shadow side (down and back).
// Seeded swell per vertex and per edge, so the line thickens, thins and breaks like a brush; it is redrawn about 8 times a second.
const HASH = Array.from({ length: 256 }, (_, i) => mod1(sin(i * 127.1 + 11.7) * 43758.5453));
let boil = 0;                                                        // set from t at the start of every draw
function inked(p, w) {
  const n = p.length; let area = 0;
  for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const s = area > 0 ? 1 : -1, out = new Array(n);
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], b = p[i], d = p[(i + 1) % n];
    let ux = b[0] - a[0], uy = b[1] - a[1], vx = d[0] - b[0], vy = d[1] - b[1];
    const ul = hypot(ux, uy) || 1, vl = hypot(vx, vy) || 1;
    let nx = (uy / ul + vy / vl) * s, ny = -(ux / ul + vx / vl) * s; const nl = hypot(nx, ny);
    if (nl < 0.35 && (ux * vy - uy * vx) * s > 0) { nx = ux / ul - vx / vl; ny = uy / ul - vy / vl; const k = hypot(nx, ny) || 1; nx = nx / k * 1.8; ny = ny / k * 1.8; }   // sharp tip: extend along it
    else { const m = min(1.8, 2 / (nl || 1), nl * 5.2) / (nl || 1); nx *= m; ny *= m; }
    const g = HASH[(i * 7 + n * 13) & 255], g2 = HASH[(i * 11 + n * 5 + boil * 31) & 255];
    const t = w * (0.12 + 1.05 * g + 0.22 * g2 + 0.75 * max(0, -nx * 0.55 + ny * 0.8));
    out[i] = [b[0] + nx * t, b[1] + ny * t, (b[2] || 0) + clamp((ul - 14) / 20) * w * (g * 2 - 1.15 + 0.35 * g2) / ul * s];
  }
  return out;
}
const LW = 3.1;
const part = (c, p, C, col, w = LW) => { fill(c, inked(p, w), C.ink); fill(c, p, col); };
const inside = (c, p, fn) => { c.save(); c.beginPath(); trace(c, p); c.clip(); fn(); c.restore(); };
// Volume: call inside a clip. Lit rim on the edges that face the sun (up and to the right), accent shadow on the opposite edge.
function lit(c, p, rim, rw, acc, aw) {
  const band = (col, dx, dy) => { if (!col) return; c.fillStyle = col; c.beginPath(); c.rect(p[0][0] - 900, p[0][1] - 900, 1800, 1800); trace(c, p.map(q => q[2] ? [q[0] + dx, q[1] + dy, q[2]] : [q[0] + dx, q[1] + dy])); c.fill('evenodd'); };
  band(acc, aw * 0.8, -aw * 0.6); band(rim, -rw * 0.8, rw * 0.6);
}
// Tapered ink strokes: [x0,y0,x1,y1,bow,width,fat]; fat = 1 starts thick, 0 tapers at both ends.
function strokes(c, list, col, F) {
  if (!col) return;
  c.fillStyle = col; c.beginPath();
  for (const l of list) {
    const a = F ? F(l[0], l[1]) : l, b = F ? F(l[2], l[3]) : [l[2], l[3]];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = hypot(dx, dy) || 1, nx = dy / L, ny = -dx / L;
    const w = (l[5] ?? 3) , mx = (a[0] + b[0]) / 2 + nx * L * (l[4] || 0) * 2, my = (a[1] + b[1]) / 2 + ny * L * (l[4] || 0) * 2, e = l[6] ? w / 2 : 0;
    c.moveTo(a[0] + nx * e, a[1] + ny * e);
    c.quadraticCurveTo(mx + nx * w, my + ny * w, b[0], b[1]);
    c.quadraticCurveTo(mx - nx * w * (l[6] ? 0.2 : 1), my - ny * w * (l[6] ? 0.2 : 1), a[0] - nx * e, a[1] - ny * e);
  }
  c.fill();
}
const map = (F, p) => p.map(q => { const r = F(q[0], q[1]); return q[2] ? [r[0], r[1], q[2]] : r; });
// Limb frame: angle 0 hangs down, positive swings forward; (along, front).
const bone = (o, a, L = 1, W = 1) => { const s = sin(a), k = cos(a); return (l, f) => [o[0] + s * l * L + k * f * W, o[1] + k * l * L - s * f * W]; };
function hatch(c, F, a0, b0, a1, b1, n, da, db, col, w = 1.3) {
  const l = []; for (let i = 0; i < n; i++) { const k = i / (n - 1), j = 0.75 + 0.25 * sin(i * 5.3); l.push([lerp(a0, a1, k), lerp(b0, b1, k), lerp(a0, a1, k) + da * j, lerp(b0, b1, k) + db * j, 0, w, 1]); }
  strokes(c, l, col, F);
}

// ---------- wind ----------
// All frequencies are whole numbers per loop, so the cloth closes with the loop.
const flutter = (E, s, seed) =>
  0.6 * sin(TAU * (E.n1 * E.T - 0.95 * s) + seed * 2.4) + 0.38 * sin(TAU * (E.n2 * E.T - 1.7 * s) + seed * 4.1) + 0.24 * sin(TAU * E.n3 * E.T + seed * 1.3);
// A strip of cloth from root, heading ang (0 = +x, 90 = down), whipping more toward the free end.
function chain(E, root, ang, len, n, amp, seed, sag = 0) {
  const p = [root]; let [x, y] = root; const st = len / n;
  for (let i = 1; i <= n; i++) {
    const s = i / n, a = (ang + sag * s + amp * (0.25 + 0.75 * s) * flutter(E, s, seed) + E.bob * 7 * sin(TAU * (E.step - 0.35 * s))) * D;
    x += cos(a) * st; y += sin(a) * st; p.push([x, y]);
  }
  return p;
}
// Cloth sheet from several chains: outline with a ragged, angular hem.
function sheet(chains, E, seed, cut = 14) {
  const top = chains[0], bot = chains[chains.length - 1], p = top.map((q, i) => i ? [q[0], q[1], 0.035 * (i % 2 ? 1 : -1)] : q);
  for (let i = 1; i < chains.length; i++) {
    const a = chains[i - 1].at(-1), ch = chains[i], b = ch.at(-1), q = ch.at(-2);
    const k = 0.45 + 0.12 * sin(seed + i * 2.1);
    const at = (u, d) => [lerp(a[0], b[0], u) + (q[0] - b[0]) * d / 100, lerp(a[1], b[1], u) + (q[1] - b[1]) * d / 100];
    if (i % 2) p.push(at(0.14, 10), at(0.2, 2), at(0.27, cut * 0.8));   // torn threads and a nick
    p.push(at(k, cut), at(k + 0.12, cut * 0.35), at(k + 0.17, cut * 0.9), b);
  }
  for (let i = bot.length - 2; i >= 0; i--) p.push([bot[i][0], bot[i][1], 0.03 * (i % 2 ? 1 : -1)]);
  return p;
}

// ---------- gait ----------
const LEG = 1.12, THIGH = 240 * LEG, SHIN = 235 * LEG, UP = 57, ARM = 0.88, SLIM = 0.78, SPINE = 1.07, P1 = atan2(27, 42);
// Ankle position while the wooden sandal rolls over its front tooth, then its toe edge, on fixed ground.
function ankleFor(xc, p) {
  if (p < 0) return [xc - 94 + 24 * cos(p) + 80 * sin(p), 24 * sin(p) - 80 * cos(p)];   // landing on the heel tooth
  if (p <= P1) return [xc - 70 * cos(p) + 80 * sin(p), -70 * sin(p) - 80 * cos(p)];
  const tx = xc + 42 * cos(P1) + 27 * sin(P1);
  return [tx - 112 * cos(p) + 53 * sin(p), -112 * sin(p) - 53 * cos(p)];
}
function ik(hip, a) {
  const dx = a[0] - hip[0], dy = a[1] - hip[1], d = min(hypot(dx, dy), THIGH + SHIN - 1);
  const th = atan2(dx, dy) + acos((THIGH ** 2 + d * d - SHIN ** 2) / (2 * THIGH * d));
  return [th / D, 180 - acos((THIGH ** 2 + SHIN ** 2 - d * d) / (2 * THIGH * SHIN)) / D];
}
// Periodic cubic through hand-written keys [phase, ...values].
function cyc(keys, ph) {
  const n = keys.length; ph = mod1(ph); let i = n - 1;
  while (i > 0 && keys[i][0] > ph) i--;
  const g = j => { const k = keys[((j % n) + n) % n]; return [k[0] + floor(j / n), k]; };
  const [t0, a] = g(i - 1), [t1, b] = g(i), [t2, c] = g(i + 1), [t3, d] = g(i + 2), h = t2 - t1, u = (ph - t1) / h;
  const h00 = 2 * u ** 3 - 3 * u * u + 1, h10 = u ** 3 - 2 * u * u + u, h01 = 1 - h00, h11 = u ** 3 - u * u, out = [];
  for (let k = 1; k < b.length; k++) out.push(h00 * b[k] + h10 * h * (c[k] - a[k]) / (t2 - t0) + h01 * c[k] + h11 * h * (d[k] - b[k]) / (t3 - t1));
  return out;
}
const RUN = {
  stance: 0.3, V: 1900, x0: 222,
  pitch: [[0, 0], [0.09, 0], [0.17, 14], [0.235, 38], [0.3, 62]],
  hip: [[0, 512], [0.26, 494], [0.58, 516], [0.82, 556]],           // per step (half cycle)
swing: [[0.373, -28, 42, 28], [0.455, -12, 90, 25], [0.545, 20, 120, 15], [0.627, 44, 124, 5], [0.709, 66, 108, 0], [0.782, 72, 84, 2], [0.855, 63, 48, 22], [0.927, 45, 20, 28]],
  swingF: [[0.373, -31, 45, 28], [0.455, -13, 97, 25], [0.545, 22, 130, 15], [0.627, 53, 134, 5], [0.709, 78, 93, 0], [0.782, 86, 72, 2], [0.855, 75, 41, 22], [0.927, 54, 17, 28]],
  arm: [[0, -52, 40], [0.12, -16, 32], [0.24, 24, 46], [0.36, 42, 78], [0.50, 22, 90], [0.62, -20, 74], [0.74, -60, 52], [0.88, -74, 46]],
  armF: [[0, -10, 84], [0.2, 8, 96], [0.45, 26, 104], [0.7, 2, 88], [0.86, -16, 78]],
  hipX: 22, roll: 15,
};
const WALK = {
  stance: 0.6, V: 730, x0: 262,
  pitch: [[0, -7], [0.08, 0], [0.4, 0], [0.5, 16], [0.6, 40]],
  hip: [[0, 527], [0.18, 522], [0.55, 541], [0.8, 535]],
  swing: [[0.66, -12, 52, 14], [0.74, 12, 62, 8], [0.82, 28, 48, 2], [0.91, 34, 20, 4]],
  arm: [[0, -36, 12], [0.25, -8, 8], [0.5, 27, 24], [0.75, 4, 34]],
  hipX: 14, roll: 8,
};
const ramp = (k, x) => { let i = 0; while (i < k.length - 2 && k[i + 1][0] < x) i++; const u = clamp((x - k[i][0]) / (k[i + 1][0] - k[i][0])); return lerp(k[i][1], k[i + 1][1], u * u * (3 - 2 * u) * 0.5 + u * 0.5); };
const hipAt = (G, ph) => [G.hipX * cos(TAU * (ph - 0.88)), -cyc(G.hip, mod1(ph * 2))[0] - UP - G.roll * cos(TAU * (ph - 0.14))];
function stanceLeg(G, ph) {
  const p = ramp(G.pitch, ph), [th, fl] = ik(hipAt(G, ph), ankleFor(G.x0 - G.V * ph, p * D));
  return [th, fl, p + th - fl];                                     // third value: foot angle relative to the shin
}
const RUNF = { ...RUN, swing: RUN.swingF, arm: RUN.armF };            // the far side has its own kick and its own arm
for (const G of [RUN, RUNF, WALK]) {                                      // swing keys joined to exact ground contact at both ends
  const s = G.stance; G.keys = [0, s * 0.33, s * 0.66, s].map(p => [p, ...stanceLeg(G, p)]).concat(G.swing);
}
const legAt = (G, ph) => { ph = mod1(ph); const [th, fl, pf] = ph <= G.stance ? stanceLeg(G, ph) : cyc(G.keys, ph); return { th: th * D, fl: max(2, fl) * D, pitch: (pf - th + fl) * D }; };

export const strideLength = (h, gait = 'run') => (gait === 'walk' ? WALK : RUN).V * h / FULL;
// Each strike: phase in the cycle, time in s, x of the sandal's front tooth as it lands, and when/where it leaves (h = 1 gives fractions of the height).
export const footContacts = (cycle = 0.5, h = 1, gait = 'run') => {
  const G = gait === 'walk' ? WALK : RUN;
  return [['near', 0], ['far', 0.5]].map(([foot, phase]) => ({ foot, phase, time: phase * cycle, x: G.x0 * h / FULL, offPhase: mod1(phase + G.stance), offX: (G.x0 - G.V * G.stance) * h / FULL }));
};

// ---------- body parts ----------
const windPush = (E, p, base, amt, seed) => { const k = clamp(0.5 - (p[0] - base[0]) / 110) * amt * E.wind; return [p[0] - k * (1 + 0.45 * flutter(E, 0.7, seed)), p[1] + k * (0.1 + 0.4 * flutter(E, 0.9, seed + 1))]; };

function leg(c, C, E, hip, L, far) {
  const T = bone(hip, L.th, LEG), kn = T(240, 0), S = bone(kn, L.th - L.fl, LEG), an = S(235, 0), sd = far ? 7 : 3;
  const g = [cos(L.pitch), sin(L.pitch)], F = (a, b) => [an[0] + g[0] * a - g[1] * b, an[1] + g[1] * a + g[0] * b];
  const skin = far ? C.skinF : C.skin, skinS = far ? C.skinFS : C.skinS, wood = far ? C.woodF : C.wood;
  // sandal
  for (const x of [-24, 50]) part(c, map(F, [[x, 50], [x + 20, 50], [x + 20, 80], [x + 2, 80]]), C, far ? C.woodF : C.woodS, 2.4);
  part(c, map(F, [[-44, 40], [112, 40], [112, 53], [-42, 54]]), C, wood, 2.4);
  fill(c, map(F, [[-44, 40], [112, 40], [112, 43], [-44, 43.5]]), far ? null : C.brass);
  strokes(c, [[-36, 49, 60, 48, 0, 1.4], [-10, 45, 100, 45, 0, 1], [30, 42, 44, 52, 0, 1.6], [84, 41, 78, 50, 0.1, 1.8], [-30, 54, -22, 48, 0, 3, 1], [104, 53, 99, 47, 0, 3.4, 1], [54, 58, 62, 70, 0, 1.2], [-20, 56, -14, 74, 0, 1.2]], C.fine, F);
  // calf
  const calf = map(S, [[10, 24], [44, 25, 0.03], [120, 17, -0.02], [200, 13], [236, 19], [238, -18], [205, -15], [168, -17], [122, -36, 0.05], [78, -48, 0.06], [38, -40, 0.04], [10, -28]]);
  part(c, calf, C, skin);
  inside(c, calf, () => {
    fill(c, map(S, [[0, -4], [60, -20], [96, -12], [150, -10], [205, -5], [244, -4], [244, -60], [0, -70]]), skinS);
    fill(c, map(S, [[40, 40], [86, 30], [72, -6], [92, -30], [80, -60], [40, -60]]), C.acc);
    fill(c, map(S, [[96, -30], [128, -24], [170, -12], [176, -30], [100, -60]]), C.acc);
    lit(c, calf, far ? C.skin : C.rim, far ? 3 : 4.5);
    for (const a of [186, 201]) fill(c, map(S, [[a, 24], [a + 8, 24], [a + 8, -24], [a, -24]]), C.band);
  });
  strokes(c, [[70, -22, 140, -16, 0.06, 2, 1], [40, 12, 92, 8, -0.04, 1.6], [222, 3, 232, -5, 0.2, 1.8]], C.fine, S);
  // foot
  const foot = map(F, [[17, -16], [36, 6, -0.05], [70, 19], [94, 24], [106, 30, 0.12], [104, 40], [-22, 40], [-34, 31, 0.15], [-27, 12], [-19, -14]]);
  part(c, foot, C, skin);
  inside(c, foot, () => { fill(c, map(F, [[-40, -20], [-8, -10], [2, 18], [40, 32], [108, 35], [108, 44], [-40, 44]]), skinS); lit(c, foot, far ? null : C.rim, 3.5, C.acc, 5); });
  strokes(c, [[92, 25, 84, 34, 0.1, 1.8, 1], [82, 22, 74, 32, 0.1, 1.6, 1], [100, 33, 105, 33, 0, 1.4], [22, 4, 56, 21, -0.06, 1.3]], C.fine, F);
  strokes(c, [[70, 18, 80, 40, -0.05, 4.5, 1], [68, 18, 22, 40, 0.12, 4.5, 1]], (far ? C.redS : C.red), F);
  // baggy shorts to below the knee
  const hb = windPush(E, S(62, -58), kn, 40, sd), hm = windPush(E, S(76, -12), kn, 16, sd + 1), kb = windPush(E, S(6, -58), kn, 18, sd + 2);
  const sh = [T(-52, 40), T(-20, 52), [...T(80, 54), 0.04], [...T(180, 46), 0.02], [...T(226, 50), 0.05], [...S(14, 48), 0.2], [...S(68, 40), 0.08], hm, hb, [...kb, -0.04], [...T(168, -46), 0.02], [...T(80, -58), 0.03], [...T(0, -60), 0.05], T(-55, -44)];
  part(c, sh, C, far ? C.shortsF : C.shorts);
  const hemLine = k => [S(68 - 13 * k, 50 + k), [lerp(hm[0], S(20, -14)[0], 0.25 * k), lerp(hm[1], S(20, -14)[1], 0.25 * k)], [lerp(hb[0], kb[0], 0.22 * k), lerp(hb[1], kb[1], 0.22 * k)]];
  inside(c, sh, () => {
    fill(c, map(T, [[-60, -20], [40, -34], [120, -22], [186, -36], [214, -8], [250, 6], [250, -110], [-60, -110]]), far ? C.shortsFS : C.shortsS);
    fill(c, map(S, [[-20, 8], [24, -6], [46, 12], [90, 0], [90, -130], [-20, -130]]), far ? C.shortsFS : C.shortsS);
    fill(c, map(T, [[-60, 60], [10, 60], [34, 10], [20, -80], [-60, -80]]), C.acc);
    fill(c, map(S, [[26, -22], [48, -30], [90, -20], [90, -130], [30, -80]]), C.acc);
    fill(c, [T(-20, 60), T(80, 60), T(180, 52), T(236, 60), S(22, 60), S(70, 56), S(70, 45), S(22, 45), T(230, 44), T(180, 40), T(80, 47), T(-20, 46)], far ? null : C.shortsL);
    const a = hemLine(1), b = hemLine(0.25);                         // red stitched trim
    c.fillStyle = far ? C.redS : C.trim; c.beginPath();
    for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) { const u = i / 3 + 0.04, v = u + 0.22, q = (h, k) => [lerp(h[j][0], h[j + 1][0], k), lerp(h[j][1], h[j + 1][1], k)]; trace(c, [q(a, u), q(a, v), q(b, v), q(b, u)]); }
    c.fill();
  });
  const bend = clamp(L.fl / 1.6);
  inside(c, sh, () => {
  strokes(c, [[236, 50, 206, 4, 0.08, 4, 1], [228, 56, 176, 26, 0.06, 3, 1], [-10, 30, 90, 8, -0.05, 3], [30, -60, 130, -20, 0.06, 3.4, 1], [150, -62, 214, -22, -0.06, 3.4, 1]], C.fine, T);
  strokes(c, [[4, 46, 52, 18, 0.05, 2.6, 1], [2, -20 - 30 * bend, 56, -34, -0.05, 3, 1]], C.fine, S);
  if (!far && !C.flat) hatch(c, T, 60, -46, 110, -34, 8, 18, 16, C.hatch);
  });
  if (!far && C.flat) legInk(c, C, T, S, F);
}

// Red interior lines for the near limbs in the flat ink look.
function legInk(c, C, T, S, F) {
  strokes(c, [[-30, 44, 96, 46, 0.03, 4.5], [96, 46, 226, 46, -0.03, 5.5], [226, 44, 176, 12, 0.08, 4, 1], [120, 8, 210, -18, 0.06, 3.4], [-20, 14, 70, -4, -0.05, 3]], C.line, T);
  strokes(c, [[6, 42, 50, 10, 0.06, 3.4, 1], [30, -8, 62, -34, 0.05, 3], [80, 13, 226, 9, -0.02, 2.6], [96, -22, 170, -10, 0.05, 2.2], [192, 13, 193, -13, 0.04, 2], [206, 12, 207, -13, 0.04, 2]], C.line, S);
  strokes(c, [[60, -52, 66, 44, 0.02, 2.4]], C.line, S);
  strokes(c, [[70, 17, 80, 38, 0, 3], [68, 17, 24, 38, 0.1, 3], [-40, 42, 108, 42, 0, 2], [22, -6, 60, 13, -0.06, 2]], C.line, F);
  hatch(c, T, 70, -40, 190, -32, 20, 14, 18, C.hatch, 1.4);
}
const FIST = [[122, 16], [134, 22], [150, 27, 0.05], [166, 25], [176, 13], [177, -6], [170, -20], [152, -25], [138, -20], [122, -15]];
const HAND = [[122, 15], [138, 20], [152, 28, 0.05], [172, 29], [176, 22], [163, 15], [181, 16], [196, 10, 0.05], [198, -3], [190, -13, 0.05], [170, -21], [148, -21], [122, -15]];
function arm(c, C, E, sh, A, far) {
  const U = bone(sh, A.a, ARM, SLIM), el = U(150, 0), W = bone(el, A.a + A.fl, ARM, SLIM), skin = far ? C.skinF : C.skin, skinS = far ? C.skinFS : C.skinS, sd = far ? 12 : 9;
  const up = map(U, [[20, 30], [84, 34, 0.05], [146, 22], [160, -18], [84, -28, 0.03], [20, -34]]);
  part(c, up, C, skin);
  inside(c, up, () => fill(c, map(U, [[0, -2], [90, -8], [170, 0], [170, -60], [0, -60]]), skinS));
  const fore = map(W, [[-8, 21], [34, 29, 0.05], [84, 21], [126, 15], [126, -14], [70, -20], [22, -29, 0.03], [-14, -22]]);
  part(c, fore, C, skin);
  inside(c, fore, () => {
    fill(c, map(W, [[-20, 0], [30, -10], [60, -2], [130, -3], [130, -50], [-20, -50]]), skinS);
    fill(c, map(W, [[-20, 40], [6, 34], [16, 4], [4, -40], [-20, -40]]), C.acc);
    lit(c, fore, far ? C.skin : C.rim, far ? 3 : 4.5, C.acc, 5);
    for (const a of [88, 104]) fill(c, map(W, [[a, 30], [a + 9, 30], [a + 9, -30], [a, -30]]), C.band);
  });
  strokes(c, [[12, 14, 66, 6, -0.05, 2.2, 1], [30, -12, 78, -6, 0.05, 1.8], [-6, -14, 6, -4, 0.2, 2.4]], C.fine, W);
  const hd = map(W, A.open ? HAND : FIST); part(c, hd, C, skin, 2.7);
  inside(c, hd, () => { fill(c, map(W, [[110, 0], [150, -8], [168, -4], [215, -4], [215, -40], [110, -40]]), skinS); lit(c, hd, far ? null : C.rim, 3.5, C.acc, 4); });
  strokes(c, A.open ? [[163, 15, 144, 8, 0.1, 2.4, 1], [197, 4, 170, 4, 0.06, 2.2, 1], [194, -7, 168, -7, 0.06, 2, 1], [181, -17, 162, -15, 0.06, 1.8, 1], [172, 28, 164, 23, 0, 1.4]]
    : [[177, 6, 158, 4, 0.05, 2.4, 1], [176, -6, 158, -6, 0.05, 2.2, 1], [170, -17, 156, -15, 0.05, 2, 1], [172, 17, 150, 10, -0.1, 3, 1], [150, 10, 144, 20, 0.15, 2]], C.fine, W);
  if (C.flat && !far) strokes(c, [[4, 20, 80, 17, 0.05, 3.4], [80, 17, 124, 12, 0, 2.2], [90, 17, 91, -16, 0.04, 2], [105, 15, 106, -15, 0.04, 2], [176, 12, 152, 5, 0.05, 2.4, 1], [175, 0, 154, -4, 0.05, 2.2, 1], [170, -12, 154, -13, 0.05, 2, 1]], C.line, W);
  // wide sleeve
  const O = U(142, 0), a = windPush(E, U(134, 56), O, 62, sd), b = windPush(E, U(142, -58), O, 62, sd + 2), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dir = [sin(A.a), cos(A.a)];
  const lip = [m[0] + dir[0] * 13, m[1] + dir[1] * 13], back = [m[0] - dir[0] * 16, m[1] - dir[1] * 16];
  const hole = [a, lip, b, back];
  const sl = [U(-34, -16), [...U(-26, 24), 0.06], [...U(30, 47), 0.06], [...a, -0.05], lip, b, [...U(60, -56), -0.06], [...U(4, -50), 0.06]];
  return { sleeve() {
    part(c, sl, C, far ? C.redF : C.red);
    inside(c, sl, () => {
      fill(c, map(U, [[-50, -14], [30, -26], [76, -4], [100, -26], [130, 10], [180, 14], [180, -170], [-50, -170]]), far ? C.lining : C.redS);
      fill(c, map(U, [[60, -90], [84, -30], [112, -40], [150, -6], [170, -100]]), C.acc);
      if (!far) fill(c, map(U, [[4, 16], [36, 30], [60, 22], [30, 12]]), C.redL);   // sun on the crown of the shoulder
      lit(c, sl, far ? null : C.redL, 6, C.acc, 9);
    });
    if (!far && !C.flat) {                                          // stitched patch
      const pt = map(U, [[84, 2], [116, 6], [118, 34], [88, 36]]); part(c, pt, C, C.patch, 1.6);
      strokes(c, [[88, 0, 88, 7, 0, 1.6], [98, 1, 98, 8, 0, 1.6], [108, 2, 108, 9, 0, 1.6], [113, 14, 121, 14, 0, 1.6], [113, 25, 121, 25, 0, 1.6], [92, 31, 92, 39, 0, 1.6], [103, 30, 103, 38, 0, 1.6], [81, 12, 89, 12, 0, 1.6], [82, 24, 90, 24, 0, 1.6]], C.brass, U);
    }
    strokes(c, [[-8, 10, 70, 26, 0.06, 3.2, 1], [6, -18, 96, -6, -0.05, 3.6, 1], [40, -44, 110, -30, 0.05, 3, 1], [128, 40, 92, 20, 0.05, 2.6, 1]], C.fine, U);
    if (!far && !C.flat) hatch(c, U, 20, -40, 58, -36, 7, 16, 14, C.hatch);
    if (C.flat && !far) {                                           // the reference's look: long red folds and slanted hatching on black
      strokes(c, [[-24, 18, 70, 34, 0.07, 6], [70, 34, 134, 42, -0.05, 6.5], [70, 34, 118, 16, 0.05, 4, 1], [-28, -8, 66, -36, 0.05, 3], [66, -36, 132, -44, -0.05, 5]], C.line, U);
      hatch(c, U, 52, -46, 132, -62, 24, 10, 22, C.hatch, 1.5);
    }
    fill(c, hole, C.lining); strokes(c, [[...a, ...back, 0.04, 2.4], [...back, ...b, 0.04, 2.4]], C.fine);
  } };
}

// ---------- head ----------
// Profile, ear hole at 0,0, facing +x. Hair spikes in polar form round the skull: [tip angle, tip radius, notch angle, notch radius].
const HC = [-14, -46], HS = 0.92;
const SPIKES = [[80, 86, 87, 74], [96, 106, 100, 88], [106, 99, 112, 84], [122, 116, 126, 97], [132, 106, 138, 88], [149, 121, 153, 101], [158, 108, 164, 90], [173, 116, 177, 100], [183, 109, 188, 91], [202, 127, 206, 104], [210, 112, 216, 94], [227, 120, 231, 103],
  [237, 109, 243, 92], [253, 125, 257, 104], [262, 112, 268, 95], [279, 121, 283, 103], [289, 108, 294, 92], [305, 119, 309, 99], [314, 110, 320, 88], [329, 124, 334, 92], [341, 114, 347, 84], [352, 102, 357, 66]];
function headDraw(c, C, E, o, ang, X) {
  const s = sin(ang) * HS, k = cos(ang) * HS, H = (x, y) => [o[0] + k * x - s * y, o[1] + s * x + k * y];
  const wv = [-k / HS, s / HS], hw = E.wind * E.wind;                                  // wind (toward -x) in head space
  const blow = (x, y, q, b) => {                                     // the further from the skull, the more it streams
    const r = hypot(x - HC[0], y - HC[1]), w = clamp((r - 58) / 60, 0, 1.4), f = flutter(E, w, q), g = hw * w * (0.7 + 0.5 * w) * (38 + 52 * HASH[floor(q * 41) & 255]) * (1 - 0.72 * clamp((x + 30) / 110));   // some locks stream further than others
    return H(x + wv[0] * g * (1 + 0.28 * f) + wv[1] * f * 9 * w * E.gust, y + wv[1] * g * (1 + 0.28 * f) + f * 11 * w * E.gust + w * 4 * hw) .concat(b || 0);
  };
  // hair mass
  const hair = []; SPIKES.forEach(([ta, tr, na, nr], i) => {
    const pt = (a, r) => [HC[0] + cos(a * D) * r, HC[1] + sin(a * D) * r];
    hair.push(blow(...pt(ta, tr), i * 0.37, 0.09), blow(...pt(na, nr), i * 0.37 + 0.2, -0.09));
  });
  hair.push(H(44, -50), H(0, 0), H(-14, 30));
  part(c, hair, C, C.hair, 3.4);
  inside(c, hair, () => lit(c, hair, C.hairL, 4));
  // neck is drawn by the caller between hair and face
  X.neck(H);
  const face = map(H, [[26, -72], [46, -54, 0.06], [54, -34, 0.05], [57.5, -20, 0.03], [53.5, -11], [75, 12, -0.02], [71.5, 17], [60.5, 19.5], [62, 26, -0.05], [65.5, 29.5], [60, 32], [63.5, 36, 0.1], [58, 42, -0.1], [62, 50], [57, 59, 0.08], [45, 61], [12, 42], [2, 20], [-12, 10], [-40, -10], [-40, -60]]);
  part(c, face, C, C.skin, 2.8);
  inside(c, face, () => {
    fill(c, map(H, [[0, -80], [52, -56], [47, -40], [36, -36], [31, -22], [24, -30], [16, 2], [20, 16], [40, 17], [45, 24], [38, 40], [47, 62], [0, 60], [-50, 0]]), C.skinS);
    fill(c, map(H, [[56, -4], [70, 14], [61, 20], [57, 14]]), C.skinS);
    fill(c, map(H, [[-6, -60], [30, -66], [34, -46], [24, -36], [14, -8], [12, 24], [30, 50], [47, 64], [0, 60], [-40, 0]]), C.acc);
    lit(c, face, C.rim, 3.2);
  });
  // eye and brow
  const lid = X.blink;
  const eye = map(H, [[33, -4], [44, -9 + 5 * lid], [51, -8.5 + 6 * lid], [49.5, -1.5], [41, -0.5]]);
  fill(c, eye, C.eye);
  if (lid < 0.7) inside(c, eye, () => fill(c, map(H, [[43.5, -10], [50.5, -10], [49.5, 0], [44, 0]]), C.iris));
  if (lid < 0.5 && !C.flat) { fill(c, map(H, [[46, -8], [49.6, -8], [49, -2.5], [46.4, -2.5]]), C.line); fill(c, map(H, [[44.6, -7.4], [46.4, -7.4], [46.2, -5.6], [44.8, -5.6]]), C.eye); }
  if (!C.flat) fill(c, map(H, [[29, -4], [37, -8.5 + 3 * lid], [46, -11.5 + 6 * lid], [53, -9.5 + 6 * lid], [50, -7.5 + 6 * lid], [44, -8 + 6 * lid], [36, -4.5 + 3 * lid]]), C.line);
  if (!C.flat) fill(c, map(H, [[25, -21], [39, -22.5], [57.5, -14], [55, -10.5], [39, -17], [30, -17]]), C.line);
  strokes(c, [[36, 1, 48, 0.5, -0.12, 1.4], [38, 6, 47, 5, -0.12, 1.2], [60, 31.5, 45, 34, -0.06, 2.4, 1], [45, 34, 42, 38, 0.1, 1.6], [64, 18, 60, 15, 0.3, 2], [57, 41, 50, 42, 0, 1.4],
    [54, -14, 52, -20, 0, 1.6], [30, 14, 40, 20, 0.05, 1.8, 1], [16, 40, 40, 57, 0.02, 1.2], [48, 50, 50, 54, 0, 1.2], [52, 51, 54, 55, 0, 1.2], [44, 53, 46, 57, 0, 1.2], [55, 47, 57, 50, 0, 1]], C.fine, H);
  // ear and rings
  const ear = map(H, [[-7, -12], [2, -18, 0.08], [11, -14, 0.08], [10, -2], [4, 9], [-2, 12], [-7, 3]]);
  part(c, ear, C, C.skin, 2); strokes(c, [[-3, -9, 7, -11, 0.15, 2, 1], [7, -10, 2, 4, 0.12, 2]], C.fine, H);
  const bead = H(1, 17), sw = 0.35 * E.wind + 0.2 * flutter(E, 0.3, 5); c.lineWidth = 2; c.strokeStyle = C.brass; c.beginPath(); c.arc(bead[0] - 2 * sw, bead[1] - 1, 5, 0, TAU); c.stroke();
  c.fillStyle = C.bead; c.beginPath(); c.arc(bead[0] - 8 * sw, bead[1] + 6, 4, 0, TAU); c.fill();
  if (C.flat) strokes(c, [[-7, -8, 2, -19, 0.12, 2.6], [2, -19, 11, -10, 0.12, 2.4], [11, -10, 1, 13, 0.1, 2.4], [6, -10, 0, 4, 0.12, 2]], C.line, H);
  // front hair over the temple
  const b = (x, y, q, z) => { const f = flutter(E, 0.5, q) * 3 * E.gust, g = hw * 16; return H(x + wv[0] * (g + f), y + wv[1] * g + f * 0.6 - g * 0.3).concat(z || 0); };
  const front = [H(52, -62), b(57, -38, 1, 0.06), H(45, -46), b(44, -24, 2, 0.07), H(34, -42), b(28, -12, 3, 0.07), H(21, -30), b(15, 10, 4, 0.05), H(9, -20), H(-8, -16), b(-9, 14, 5), H(-16, 0), b(-20, 34, 6), H(-30, 10), b(-40, 36, 7), H(-60, 0), H(-70, -60), H(-40, -112), H(20, -110)];
  fill(c, front, C.hair);
  // strands: dark interior ink plus a few hard highlights
  const st = (a, r0, r1, w, q, bow = 0.08) => { const p = blow(HC[0] + cos(a * D) * r0, HC[1] + sin(a * D) * r0, q), z = blow(HC[0] + cos((a - 5) * D) * r1, HC[1] + sin((a - 5) * D) * r1, q); return [...p.slice(0, 2), ...z.slice(0, 2), bow, w, 1]; };
  strokes(c, [140, 162, 183, 203, 222, 241, 262, 283, 304].map((a, i) => st(a, 92, 52 + (i % 3) * 8, 4.2, i * 0.4)), C.hairS);
  inside(c, hair, () => { strokes(c, [[212, 96, 60, 3], [219, 90, 66, 2.2], [251, 94, 58, 3.2], [258, 88, 62, 2.2], [290, 88, 54, 3], [297, 80, 58, 2], [172, 94, 66, 2.6], [325, 72, 46, 2.4]].map(([a, r, q, w], i) => st(a, r, q, w, i * 0.6, 0.1)), C.hairL); });
  if (C.flat) hatch(c, H, -30, 8, -12, 26, 7, 14, -10, C.hatch, 1.6);
  // stalk of grass
  const m = H(60, 32), pts = chain(E, m, X.stalkAng, X.stalkLen, 6, 5 + 9 * E.wind, 3.3, X.stalkSag);
  c.fillStyle = C.stalk; c.beginPath();
  const lft = [], rgt = []; pts.forEach((p, i) => { const q = pts[min(i + 1, 6)], r = pts[max(i - 1, 0)], L = hypot(q[0] - r[0], q[1] - r[1]) || 1, w = 1.7; lft.push([p[0] + (q[1] - r[1]) / L * w, p[1] - (q[0] - r[0]) / L * w]); rgt.unshift([p[0] - (q[1] - r[1]) / L * w, p[1] + (q[0] - r[0]) / L * w]); });
  trace(c, lft.concat(rgt)); c.fill();
  for (const [i, da, l, q] of [[6, 14, 46, 1], [5, 66, 44, 2], [4, 84, 30, 3]]) {
    const p = pts[i], a = (atan2(p[1] - pts[i - 1][1], p[0] - pts[i - 1][0]) / D + da * (1 - 0.8 * E.wind) + 10 * flutter(E, 0.8, q)) * D, e = [p[0] + cos(a) * l, p[1] + sin(a) * l];
    fill(c, [p, [...e, 0.13], [...p, 0.13]], C.stalk);
  }
}

function sword(c, C, E, top, ang) {                                   // top = pommel, ang = direction toward the tip
  const F = (a, b) => [top[0] + cos(ang) * a - sin(ang) * b, top[1] + sin(ang) * a + cos(ang) * b];
  const sc = map(F, [[118, -11], [300, -12, 0.02], [470, 4, 0.03], [474, 24], [300, 11, -0.03], [118, 11]]);
  part(c, sc, C, C.scab);
  inside(c, sc, () => { fill(c, map(F, [[118, 2], [300, 1], [480, 16], [480, 40], [118, 40]]), C.scabS); fill(c, map(F, [[126, -8], [300, -9], [440, -1], [440, -4], [300, -12], [126, -11]]), C.scabL); });
  strokes(c, [[204, -6, 240, -3, 0, 2], [216, -1, 262, 2, 0, 1.4], [330, -4, 352, 4, 0, 2.2], [356, -2, 402, 6, 0, 1.6], [388, 6, 400, 14, 0, 2], [282, -9, 292, 6, 0, 1.4]], C.scabL, F);
  part(c, map(F, [[448, 1], [472, 4], [476, 25], [450, 22]]), C, C.brass, 2);
  for (const a of [150, 176]) part(c, map(F, [[a, -13], [a + 9, -13], [a + 9, 13], [a, 13]]), C, C.brass, 1.6);
  part(c, map(F, [[14, -9], [112, -10], [112, 10], [14, 9]]), C, C.grip);
  inside(c, map(F, [[14, -9], [112, -10], [112, 10], [14, 9]]), () => { fill(c, map(F, [[10, 3], [120, 3], [120, 20], [10, 20]]), C.gripS); });
  strokes(c, [0, 1, 2, 3, 4].flatMap(i => [[22 + i * 18, -9, 38 + i * 18, 9, 0, 1.8], [38 + i * 18, -9, 22 + i * 18, 9, 0, 1.8]]), C.line, F);
  if (!C.flat) { const lo = chain(E, F(104, -10), 178 - 60 * (1 - E.wind), 44, 4, 26, 4.4); strokes(c, [[...lo[0], ...lo[2], 0.06, 2.6, 1], [...lo[2], ...lo[4], -0.08, 2]], C.grip); fill(c, map(F, [[58, -10], [70, -10], [66, 2], [56, 0]]), C.gripS); }
  part(c, map(F, [[110, -21], [120, -19], [120, 19], [110, 21]]), C, C.brass, 2.4);
  part(c, map(F, [[-14, 0], [2, -14, 0.1], [16, -11], [16, 11], [2, 14]]), C, C.brass, 2.4);
  if (C.flat) strokes(c, [[20, -9, 110, -9, 0, 1.6], [124, -11, 300, -12, 0.01, 1.8], [110, -20, 110, 20, 0, 2], [160, -12, 160, 12, 0, 2]], C.line, F);
  return F;
}

// ---------- whole figure ----------
function body(c, C, E, P) {
  const hip = P.hip, ln = P.lean, dir = a => [sin(a), -cos(a)], d0 = dir(ln * 0.82), d1 = dir(ln * 1.12 + (P.curl || 0));
  const mid = [hip[0] + d0[0] * 136 * SPINE, hip[1] + d0[1] * 136 * SPINE], nk = [mid[0] + d1[0] * 150 * SPINE, mid[1] + d1[1] * 150 * SPINE];
  const T = (s, x) => {                                              // torso frame: s 0 hip to 1 neck, x forward
    const u = clamp(s), px = lerp(lerp(hip[0], mid[0], u), lerp(mid[0], nk[0], u), u), py = lerp(lerp(hip[1], mid[1], u), lerp(mid[1], nk[1], u), u);
    let tx = lerp(mid[0] - hip[0], nk[0] - mid[0], u), ty = lerp(mid[1] - hip[1], nk[1] - mid[1], u); const l = hypot(tx, ty), e = (s - u) * 286 * SPINE; tx /= l; ty /= l;
    return [px + tx * e - ty * x, py + ty * e + tx * x];
  };
  const y = sin(P.psi), w = E.wind, sr = P.shr || 0, shN = T(0.815 + sr, -88 * y - 4), shF = T(0.855 - sr, 88 * y + 6), fx = -34 * y;
  const bil = 4 + 13 * w + 5 * w * flutter(E, 0.4, 2);              // wind-filled back
  const tailA = lerp(92, 170, w), LT = lerp(225, 262, w), amp = 4 + 32 * w * w + 6 * w;

  // far side: sleeve and arm, back panel, sword, far leg
  const fa = arm(c, C, E, shF, P.armF, true); fa.sleeve();
  const bk = [T(0.5, -62 - bil), T(0.36, -60), T(0.2, -46), T(0.08, -20)];
  const farTail = sheet(bk.map((r, i) => chain(E, r, tailA + 7 - i * 5, LT * [1.34, 1.1, 1.04, 0.74][i], 7, amp, 6 + i * 0.22, 4)), E, 4, 24);
  part(c, farTail, C, C.lining);
  const sF = sword(c, C, E, [nk[0] + P.sword[0], nk[1] + P.sword[1]], (P.sword[2] + 2.2 * E.gust * flutter(E, 0.2, 8)) * D);
  leg(c, C, E, P.hipF, P.legF, true);
  leg(c, C, E, P.hipN, P.legN, false);
  // sash ends
  for (const [q, a, l] of [[1, -10, 210], [2.2, -24, 262]]) {
    const ch = chain(E, T(0.13, -48), tailA + a, l * (0.7 + 0.3 * w), 8, 26 * (0.3 + w), q, 10), n = ch.length, rb = ch.map((p, i) => [p[0], p[1] - lerp(8, 11, i / n)]).concat(ch.map((p, i) => [p[0] + (i === n - 1 ? -8 : 0), p[1] + lerp(6, 9, i / n)]).reverse());
    part(c, rb, C, C.cord, 2.4);
  }
  // shirt and chest
  const br = P.breath || 0;
  const chest = [T(1.02, -20), [...T(1.0, 34), 0], [...T(0.82, 62 + br * 4 + 10 * y), 0.07], [...T(0.6, 62 + br * 3 + 8 * y), 0.03], [...T(0.32, 46), 0.02], T(0.09, 50), T(0.09, -54), T(0.3, -46), T(0.7, -56)];
  part(c, chest, C, C.shirt);
  inside(c, chest, () => {
    fill(c, map(T, [[0.98, 0], [0.8, 26 + fx], [0.62, 34 + fx], [0.44, 26], [0.3, 34], [0.14, 20], [-0.1, 30], [-0.1, -90], [1, -90]]), C.shirtS);
    fill(c, map(T, [[1.0, 10], [0.8, 48 + fx], [0.55, 50 + fx], [0.3, 34 + fx * 0.6], [0.14, 14], [0.1, -80], [1.0, -80]]), C.acc);
    lit(c, chest, C.rim, 4);
  });
  const lace = 44 + fx * 0.5;
  strokes(c, [0.78, 0.68, 0.58, 0.48].flatMap(s => [[s, lace - 8, s - 0.05, lace + 8, 0, 2], [s - 0.05, lace - 8, s, lace + 8, 0, 2]]).concat([[0.86, lace, 0.38, lace - 6, 0.01, 1.8], [0.5, 60, 0.4, 28, 0.05, 2.4, 1], [0.34, 46, 0.26, 16, 0.05, 2.6, 1], [0.72, 62, 0.64, 40, -0.05, 2, 1]]), C.fine, T);
  part(c, map(T, [[0.2, 49], [0.1, 52], [0.09, -56], [0.2, -50]]), C, C.cord, 2.4);
  strokes(c, [[0.17, 48, 0.12, -10, 0.02, 2], [0.13, 50, 0.16, 0, 0.02, 1.6]], C.fine, T);
  // far collar
  part(c, map(T, [[1.12, -22], [1.1, 14], [1.0, 46], [0.84, 70 + 10 * y + br * 4], [0.6, 74 + 8 * y], [0.3, 62], [0.02, 66 - 6 * w], [-0.2 + 0.2 * w, 44 - 30 * w], [0.06, 48], [0.36, 48], [0.6, 60 + 8 * y], [0.84, 56 + 8 * y], [0.98, 26]]), C, C.redF, 2.6);
  // head, with the neck slotted between hair and face
  headDraw(c, C, E, [nk[0] + P.head[0], nk[1] + P.head[1]], P.head[2] * D, { blink: P.blink || 0, stalkAng: P.stalk[0], stalkSag: P.stalk[1], stalkLen: P.stalk[2], neck: H => {
    const n = [H(-34, -4), H(30, 40), [...H(24, 54), 0], [...T(0.98, 34), -0.04], T(0.9, 40), T(0.94, -30), [...T(1.06, -34), 0], [...H(-40, 24), -0.03]];
    part(c, n, C, C.skin);
    inside(c, n, () => { fill(c, [H(-60, -10), H(46, 44), H(18, 62), H(6, 74), T(1.0, 6), T(0.8, 0), T(0.8, -60), T(1.1, -60)], C.skinS); fill(c, [H(-60, -10), H(46, 40), H(26, 60), H(-2, 44), H(-14, 66), H(-60, 60)], C.acc); lit(c, n, C.rim, 3.5); });
    const a = H(-6, 24), b = T(0.98, 20), e = H(22, 58), f = T(1.02, 30); strokes(c, [[...a, ...b, -0.04, 3, 1], [...e, ...f, 0.08, 2.2]], C.fine);
    if (C.flat) { const m = H(-2, 52), q = H(-22, 30), r = T(1.06, -4); strokes(c, [[...H(-10, 22), ...m, 0.06, 2.6], [...m, ...b, -0.06, 3], [...q, ...r, 0.05, 2]], C.line); }
  } });
  // near half of the haori: body panel then tail
  const nTail = [T(0.42, -58 - bil * 0.9), T(0.3, -44), T(0.2, -20), T(0.14, 8 + fx * 0.4)];
  const tails = nTail.map((r, i) => chain(E, r, tailA + 4 - i * 6, LT * [1.2, 0.92, 1.0, 0.62][i], 7, amp, 1 + i * 0.24, 4));
  const tail = sheet(tails, E, 2, 22);
  part(c, tail, C, C.red);
  const mixAt = (i, j, k) => [lerp(tails[i][j][0], tails[i + 1][j][0], k), lerp(tails[i][j][1], tails[i + 1][j][1], k)];
  inside(c, tail, () => {
    fill(c, [mixAt(0, 0, 0.5), mixAt(0, 2, 0.75), mixAt(0, 3, 0.35), mixAt(0, 5, 0.6), mixAt(0, 7, 0.3), mixAt(1, 7, 0.4), mixAt(1, 5, 0.25), mixAt(1, 4, 0.5), mixAt(1, 2, 0.1)], C.redS);
    fill(c, [mixAt(1, 1, 0.8), mixAt(2, 3, 0.05), mixAt(2, 4, 0.4), mixAt(2, 6, 0.2), mixAt(2, 7, 0.5), [...tails[3][7]], [...tails[3][4]], [...tails[3][0]], mixAt(2, 0, 0.4)], C.redS);
    fill(c, [mixAt(0, 2, 0.95), mixAt(0, 4, 0.7), mixAt(0, 7, 0.75), mixAt(1, 7, 0.1), mixAt(1, 4, 0.02)], C.acc);
    fill(c, [mixAt(2, 0, 0.3), mixAt(2, 3, 0.45), mixAt(2, 5, 0.7), tails[3][7], tails[3][3], tails[3][0]], C.acc);
    lit(c, tail, C.redL, 6, C.acc, 8);
  });
  if (!C.flat) {
    const pl = [mixAt(1, 0, 0.6), [...mixAt(1, 2, 0.15), 0.03], [...mixAt(1, 5, 0.05), -0.03], mixAt(1, 7, -0.06), mixAt(1, 7, 0.4), [...mixAt(1, 5, 0.55), 0.03], [...mixAt(1, 3, 0.6), -0.03]];
    part(c, pl, C, C.red, 2.4);                                      // a pleat lying over the cloth behind it
    inside(c, pl, () => { fill(c, [mixAt(1, 1, 0.6), mixAt(1, 3, 0.36), mixAt(1, 5, 0.34), mixAt(1, 7, 0.2), mixAt(1, 7, 0.9), mixAt(1, 3, 0.9)], C.redS); lit(c, pl, C.redL, 4); });
    const cr = [mixAt(0, 5, -0.03), [...mixAt(0, 6, 0.3), 0.06], mixAt(0, 7, 0.62), tails[0][7], [...tails[0][6], 0.02]];
    part(c, cr, C, C.lining, 2.2); inside(c, cr, () => lit(c, cr, C.liningL, 5));   // corner turned over by the wind
    const pt = [mixAt(2, 4, 0.18), mixAt(2, 5, 0.14), mixAt(2, 5, 0.6), mixAt(2, 4, 0.62)]; part(c, pt, C, C.patch, 1.6);
    const sq = (a, b, m) => [0.15, 0.4, 0.65, 0.9].map(k => { const x = lerp(a[0], b[0], k), z = lerp(a[1], b[1], k), l = hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l * 4, ny = -(b[0] - a[0]) / l * 4; return [x - nx, z - ny, x + nx * m, z + ny * m, 0, 1.5]; });
    strokes(c, [...sq(pt[0], pt[1], 1), ...sq(pt[1], pt[2], 1), ...sq(pt[2], pt[3], 1), ...sq(pt[3], pt[0], 1)], C.brass);
  }
  for (const [i, l, q] of [[1, 46, 3], [2, 62, 5]]) { const h = chain(E, tails[i].at(-1), tailA + 8, l, 4, 34, q); strokes(c, [[...h[0], ...h[2], 0.07, 1.8, 1], [...h[2], ...h[4], -0.09, 1.3]], C.flat ? null : C.redS); }
  strokes(c, tails.slice(0, 3).flatMap((ch, i) => { const v = tails[i + 1], q = j => [lerp(ch[j][0], v[j][0], 0.4), lerp(ch[j][1], v[j][1], 0.4)]; return [[...q(0), ...q(3), 0.03, 4, 1], [...q(7), ...q(4), 0.04, 3.6, 1]]; }), C.line);
  const pn = [T(1.1, -36), [...T(1.08, -10), 0.05], T(1.0, 14 + fx * 0.3), [...T(0.8, 36 + fx), 0.02], [...T(0.55, 38 + fx), 0.02], [...T(0.3, 22 + fx * 0.6), 0], T(0.12, 8 + fx * 0.4), T(0.18, -24), T(0.3, -50), [...T(0.44, -62 - bil), 0], [...T(0.68, -66 - bil), 0.05], [...T(0.92, -46 - bil * 0.4), 0.05]];
  part(c, pn, C, C.red);
  inside(c, pn, () => {
    fill(c, map(T, [[1.02, -46], [0.8, -24], [0.62, -34], [0.5, 4], [0.34, -14], [0.1, 6], [0.05, -130], [0.95, -130]]), C.redS);
    fill(c, map(T, [[0.62, -90], [0.5, -40], [0.36, -34], [0.24, 0], [0.05, 10], [0.05, -130], [0.5, -130]]), C.acc);
    lit(c, pn, C.redL, 6);
    fill(c, map(T, [[1.1, -8], [1.0, 16 + fx * 0.3], [0.8, 40 + fx], [0.55, 42 + fx], [0.3, 26 + fx * 0.6], [0.3, 12 + fx * 0.6], [0.55, 27 + fx], [0.8, 25 + fx], [0.98, 2 + fx * 0.3]]), C.lining);
  });
  strokes(c, [[0.9, -40, 0.5, -20, 0.06, 4, 1], [0.76, -78, 0.4, -40, -0.05, 4, 1], [0.6, 24 + fx, 0.34, -10, 0.05, 3.4, 1], [0.24, 4, 0.36, -30, 0.05, 3, 1]], C.fine, T);
  hatch(c, T, 0.72, -70, 0.52, -66, 9, -0.05, 20, C.hatch);
  if (C.flat) {
    strokes(c, [[0.98, 48, 0.62, 66 + 8 * y, 0.05, 4], [0.62, 66 + 8 * y, 0.02, 56, 0.03, 5], [1.12, -34, 1.02, 12, 0.12, 2.6]], C.line, T);
    hatch(c, T, 0.97, 46, 0.7, 62, 12, -0.02, -17, C.hatch, 1.4);
    strokes(c, [0, 1, 2].flatMap(i => [[...mixAt(i, 1, 0.5), ...mixAt(i, 6, 0.3), 0.03, 6.5], [...mixAt(i, 7, 0.6), ...mixAt(i, 4, 0.8), 0.04, 4, 1]]), C.line);
  }
  if (C.flat) strokes(c, [[1.09, -8, 0.8, 38 + fx, 0.04, 2.4], [0.8, 38 + fx, 0.3, 24 + fx * 0.6, 0.02, 2.6]], C.line, T);
  // sword strap
  const st = [T(1.06, -46), T(1.05, -22), T(0.5, 36 + fx), T(0.44, 22 + fx)];
  if (!C.flat) { part(c, st, C, C.cord, 2); inside(c, st, () => { for (let i = 0; i < 5; i++) fill(c, [[lerp(st[0][0], st[3][0], i / 5), lerp(st[0][1], st[3][1], i / 5)], [lerp(st[1][0], st[2][0], i / 5 + 0.1), lerp(st[1][1], st[2][1], i / 5 + 0.1)], [lerp(st[0][0], st[3][0], i / 5 + 0.1), lerp(st[0][1], st[3][1], i / 5 + 0.1)]], C.ochre); }); }
  arm(c, C, E, shN, P.armN, false).sleeve();
}

// ---------- public drawing ----------
function setup(c, o, ticks, fn) { boil = ((floor(ticks / 3 + 1e-6) % 3) + 3) % 3; /* a third of the drawing rate, so the ink line breathes instead of buzzing */ c.save(); const k = (o.h || 600) / FULL; c.scale(k, k); c.lineJoin = 'miter'; fn(); c.restore(); }
const palOf = o => o.pal || (o.mode === 'ink' ? PALETTES.ink : PALETTES.cel);
const armAt = (G, ph) => { const [a, f] = cyc(G.arm, ph); return { a: a * D, fl: f * D }; };

// The body moves continuously by default; o.on = 1 or 2 holds it on 24 fps drawings, which read as lag beside a 60 fps scene.
export const poseTime = (t, o = {}) => { const cy = o.cycle || 0.5, on = o.on ?? 0; if (!on) return t; const n = max(4, round(cy * 24 / on)); return floor(t / cy * n + 1e-6) / n * cy; };

const loose = (A, d) => ({ a: A.a + 13 * d * D, fl: max(6 * D, A.fl - 12 * d * D) });              // arms swing out with the sway instead of pumping
// The run as plain numbers, so other moves can blend out of it and back in.
export function runPose(t, o = {}) {
  const cy = o.cycle || 0.5, ph = poseTime(t, o) / cy, p = mod1(ph), pf = mod1(p + 0.47);      // the two steps are not evenly spaced
  // One wave climbs the body: feet, hips, waist, chest, shoulders, head, each catching it later. wv(1) is one side of him against the other,
  // wv(2) is the bounce of each step, dr is a slow drunken roll over four strides. o.sway scales the roll.
  const sw = (o.sway ?? 1) - 0.65, dr = (lag) => sw * (cos(TAU * (0.25 * ph - lag)) + 0.35 * cos(TAU * (0.5 * ph - lag * 1.6 + 0.2))), wv = (n, lag) => cos(TAU * (n * ph - lag));
  const [hx, hy1] = hipAt(RUN, p), [hx2, hy2] = hipAt(RUNF, pf);
  return {
    hip: [14 * dr(0) + 13 * wv(1, 0.12), (hy1 + hy2) / 2 + 5 * wv(1, 0.3)], hipN: [hx, hy1], hipF: [hx2, hy2 - 4],
    lean: (15 + 8 * dr(0.05) + 7 * wv(1, 0.2) + 4.5 * wv(2, 0.34)) * D, curl: (4 - 11 * dr(0.14) - 9 * wv(1, 0.36) + 6 * wv(2, 0.5)) * D,
    psi: (30 - 42 * wv(1, 0.33) + 8 * dr(0.18)) * D, shr: 0.03 * dr(0.2) + 0.07 * wv(1, 0.44) + 0.02 * wv(2, 0.55),
    legN: legAt(RUN, p), legF: legAt(RUNF, pf), armN: loose(armAt(RUN, p - 0.08), dr(0.24)), armF: loose(armAt(RUNF, pf - 0.12), 0.6 * dr(0.34)),
    head: [44 + 7 * dr(0.24) + 9 * wv(1, 0.5), -84 + 8 * wv(2, 0.6), -5 + 9 * dr(0.27) + 7 * wv(1, 0.55) + 3 * wv(2, 0.7)], sword: [-138 + 6 * dr(0.2), -138 + 8 * wv(2, 0.6), 108 + 7 * wv(1, 0.5)], stalk: [48, 95, 100],
  };
}
const runE = (t, cy) => ({ T: t / cy / 2, n1: 4, n2: 7, n3: 1, wind: 1, gust: 1, bob: 1.5, step: t / cy * 2 });
export function drawRun(ctx, t, o = {}) { const E = runE(t, o.cycle || 0.5); setup(ctx, o, E.T * 9, () => body(ctx, palOf(o), E, runPose(t, o))); }
// Any pose at (0, 0) = the ground under him, turned by rot about his hips. o.clock drives the cloth.
export function drawPose(ctx, P, o = {}) {
  const E = runE(o.clock || 0, 0.76); setup(ctx, o, E.T * 9, () => { const [x, y] = P.hip, py = y - 90; ctx.translate(x, py); ctx.rotate(o.rot || 0); ctx.translate(-x, -py); body(ctx, palOf(o), E, P); });
}
export const mixPose = (a, b, u) => typeof a === 'number' ? lerp(a, b, u) : Array.isArray(a) ? a.map((v, i) => mixPose(v, b[i], u)) : Object.fromEntries(Object.keys(a).map(k => [k, k in b ? mixPose(a[k], b[k], u) : a[k]]));
const L3 = ([th, fl, pitch]) => ({ th: th * D, fl: fl * D, pitch: pitch * D }), A2 = ([a, fl]) => ({ a: a * D, fl: fl * D });
const pose = (hy, lean, curl, psi, legN, legF, armN, armF, hd, x = 0) => ({ hip: [x, -hy], hipN: [x - 6, -hy], hipF: [x + 12, -hy - 4], lean: lean * D, curl: curl * D, psi: psi * D, shr: 0, legN: L3(legN), legF: L3(legF), armN: A2(armN), armF: A2(armF), head: [42, -84, hd], sword: [-138, -138, 108], stalk: [48, 95, 100] });
// angles in degrees: legs [thigh, knee, foot], arms [upper, elbow]; legs and arms never mirror each other
export const MOVES = {
  launch: pose(575, 34, 6, 6, [-46, 14, 58], [66, 104, 10], [-84, 12], [-62, 26], -10),
  sail: pose(560, 26, -8, 40, [72, 96, 8], [-52, 58, 62], [-104, 18], [48, 34], -8),
  star: pose(560, 4, -16, 58, [58, 34, -10], [-36, 72, 40], [-128, 26], [104, 22], -14),
  tuck: pose(500, 48, 34, 20, [112, 132, 14], [94, 118, 20], [46, 84], [24, 96], 18),
  reach: pose(545, 4, 10, 26, [44, 22, -12], [70, 78, 4], [-118, 24], [76, 26], 2),
  perch: pose(300, 38, -10, 34, [94, 128, 0], [62, 108, 0], [30, 26], [-58, 34], -18, -96),
  crouch: pose(232, 52, -4, 20, [104, 144, 0], [80, 128, 0], [24, 40], [-84, 20], -26, -92),
  slide: pose(330, -20, 14, 44, [82, 26, -18], [60, 122, 10], [-52, 20], [58, 46], 8, -60),
  dash: pose(520, 58, -8, 14, [-58, 18, 62], [78, 92, 6], [-92, 6], [-78, 12], -40),
};
export const armsBack = (P, u) => u <= 0 ? P : mixPose(P, { ...P, lean: P.lean + 20 * D, armN: A2([-86, 8]), armF: A2([-70, 14]), head: [P.head[0] + 6, P.head[1] + 8, P.head[2] - 12] }, u);   // the ninja run
export function drawWalk(ctx, t, o = {}) {
  const cy = o.cycle || 1.1, ph = poseTime(t, { ...o, cycle: cy, on: o.on ?? 0 }) / cy, p = mod1(ph), step = mod1(ph * 2);
  const E = { T: t / cy / 4, n1: 5, n2: 8, n3: 2, wind: 0.4, gust: 0.7, bob: 0.4, step: t / cy * 2 };
  const tw = cos(TAU * (p - 0.5)), [hx, hy] = hipAt(WALK, p), [hx2] = hipAt(WALK, p + 0.5);
  setup(ctx, o, E.T * 36, () => body(ctx, palOf(o), E, {
    hip: [0, hy], hipN: [hx, hy], hipF: [hx2, hy - 4], lean: (-5 + 3.6 * cos(TAU * (ph / 2 - 0.1)) + 2.4 * cos(TAU * (p - 0.2)) + 1.6 * cos(TAU * step)) * D, curl: (3 * cos(TAU * (p - 0.36)) - 5 * cos(TAU * (ph / 2 - 0.24))) * D, shr: 0.03 * cos(TAU * (p - 0.4)), psi: (24 - 26 * tw) * D,
    legN: legAt(WALK, p), legF: legAt(WALK, p + 0.5), armN: { ...armAt(WALK, p), open: 1 }, armF: { ...armAt(WALK, p + 0.5), open: 1 },
    head: [28 + 4 * cos(TAU * (p - 0.5)), -90 + 3 * cos(TAU * (step - 0.3)), -7 + 3 * cos(TAU * (p - 0.52))], sword: [-146, -96, 70], stalk: [-14, 46, 104],
  }));
}
const LOOP = 12;                                                     // stand loop in seconds
export function drawStand(ctx, t, o = {}) {
  const T = t / LOOP, u = mod1(T) * LOOP, br = sin(TAU * T * 3);
  const E = { T, n1: 9, n2: 14, n3: 4, wind: 0.42 + 0.12 * sin(TAU * T * 2) + 0.05 * sin(TAU * T * 5), gust: 0.8, bob: 0.12, step: T * 3 };
  const bl = max(...[3.1, 7.6, 7.95].map(b => clamp(1 - abs(u - b) / 0.09)));
  const N = ik([-4, -547 - UP - br], ankleFor(8, 0)), F = ik([12, -541 - UP - br], ankleFor(178, 0));
  const lg = a => ({ th: a[0] * D, fl: a[1] * D, pitch: 0 });
  setup(ctx, o, T * 96, () => body(ctx, palOf(o), E, {
    hip: [6, -546 - UP - br], hipN: [-4, -547 - UP - br], hipF: [12, -541 - UP - br], lean: (-6 + 0.5 * br) * D, psi: 20 * D, breath: br,
    legN: lg(N), legF: lg(F), armN: { a: (-24 + br) * D, fl: 62 * D, open: 0 }, armF: { a: -4 * D, fl: 16 * D, open: 1 },
    head: [28, -92 - 1.5 * br, -14 + 0.8 * br], blink: bl, sword: [-152, -96, 68], stalk: [-8, 58, 128],
  }));
}

// shared with fight.js
export { body, setup, bone, ik, cyc, chain, sheet, sword, part, inside, fill, strokes, flutter, FULL };
