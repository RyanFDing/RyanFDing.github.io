// The title fight: drawn phrases in one fixed order, because the wounds only ever build. After the last one the two most battered phrases repeat, so nobody heals. Two players take turns, so a cut never waits for loading.
// Browsers report stalls of a millisecond too. fn runs only for one a person can see: stuck with no picture to show for a quarter of a second (or a second and a half at the start or after a jump).
export function onStall(e, fn) { e.addEventListener("waiting", () => { const t = e.currentTime, src = e.src; setTimeout(() => { if (!e.paused && e.src === src && e.currentTime === t && e.readyState < 3) fn(t); }, t > 0.1 && !e.seeking ? 250 : 1500); }); }
export function createReel(box, names, q = { dir: "" }) {
  const url = (n) => `reel/${q.dir}${n}.mp4`, v = [0, 1].map(() => { const e = document.createElement("video"); e.muted = e.playsInline = true; e.preload = "auto"; e.setAttribute("aria-hidden", "true"); box.append(e); return e; });
  let bad = 0, next = 0, cur = 0, on = false, tried = 0; const log = [names[0]];
  const deal = () => { next = next + 1 < names.length ? next + 1 : names.length - 2; return names[next]; };
  const load = (e, n) => { e.src = url(n); e.load(); log.push(n); };
  const play = (e) => e.play().catch(() => {});               // a phone in low-power mode refuses; the poster stays and run() asks again once a second
  const swap = (i) => { if (i !== cur) return; const e = v[i], n = v[1 - i]; cur = 1 - i; play(n); const show = () => { n.style.zIndex = 1; e.style.zIndex = 0; load(e, deal()); watch(1 - i); }; n.requestVideoFrameCallback ? n.requestVideoFrameCallback(show) : n.addEventListener("playing", show, { once: true }); };
  const watch = (i) => v[i].requestVideoFrameCallback?.((_, m) => { if (i === cur) v[i].duration - m.mediaTime < 0.05 ? swap(i) : watch(i); });   // the next clip starts a moment early, so the last picture is never held; "ended" still catches it where this is missing
  v[0].src = url(names[0]); v[0].style.zIndex = 1; load(v[1], deal()); watch(0);
  v.forEach((e, i) => {
    e.addEventListener("ended", () => swap(i));
    onStall(e, (t) => {                                       // the line is too slow for the big files: go on from the same moment with the small ones, now and for the rest of the visit
      if (i !== cur || e.src.includes("/lite/")) return; q.dir = "lite/";
      for (const x of v) if (x === e || x.readyState < 4) x.src = x.src.replace("reel/", "reel/lite/");
      e.addEventListener("loadedmetadata", () => { e.currentTime = t; }, { once: true }); if (on) play(e);
    });
    e.addEventListener("error", () => { if (e.src && ++bad < 6) setTimeout(() => { load(e, deal()); if (i === cur && on) play(e); }, 400 * bad); });   // a missing file is skipped, a dead network leaves the poster
  });
  return { log, get el() { return v[cur]; }, get loading() { return v.some((e) => e.networkState === 2); }, run(want) { if (want === on && (!want || !v[cur].paused || v[cur].ended || performance.now() - tried < 1000)) return; on = want; tried = performance.now(); want ? play(v[cur]) : v[cur].pause(); } };
}
