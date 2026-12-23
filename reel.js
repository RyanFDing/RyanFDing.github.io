// The title fight: drawn phrases in one fixed order, because the wounds only ever build. After the last one the two most battered phrases repeat, so nobody heals. Two players take turns, so a cut never waits for loading.
export function createReel(box, names, q = { dir: "" }) {
  const url = (n) => `reel/${q.dir}${n}.mp4`, v = [0, 1].map(() => { const e = document.createElement("video"); e.muted = e.playsInline = true; e.preload = "auto"; e.setAttribute("aria-hidden", "true"); box.append(e); return e; });
  let bad = 0, next = 0, cur = 0, on = false, tried = 0; const log = [names[0]];
  const deal = () => { next = next + 1 < names.length ? next + 1 : names.length - 2; return names[next]; };
  const load = (e, n) => { e.src = url(n); e.load(); log.push(n); };
  const play = (e) => e.play().catch(() => {});               // a phone in low-power mode refuses; the poster stays and run() asks again once a second
  v[0].src = url(names[0]); v[0].style.zIndex = 1; load(v[1], deal());
  v.forEach((e, i) => {
    e.addEventListener("ended", () => { if (i !== cur) return; const n = v[1 - i]; cur = 1 - i; play(n); const show = () => { n.style.zIndex = 1; e.style.zIndex = 0; load(e, deal()); }; n.requestVideoFrameCallback ? n.requestVideoFrameCallback(show) : n.addEventListener("playing", show, { once: true }); });
    e.addEventListener("waiting", () => { if (i === cur && e.currentTime > 0.1 && e.duration - e.currentTime > 0.2) q.dir = "lite/"; });
    e.addEventListener("error", () => { if (e.src && ++bad < 6) setTimeout(() => { load(e, deal()); if (i === cur && on) play(e); }, 400 * bad); });   // a missing file is skipped, a dead network leaves the poster
  });
  return { log, get el() { return v[cur]; }, run(want) { if (want === on && (!want || !v[cur].paused || v[cur].ended || performance.now() - tried < 1000)) return; on = want; tried = performance.now(); want ? play(v[cur]) : v[cur].pause(); } };
}
