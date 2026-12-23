// The title fight: drawn phrases in one fixed order, because the wounds only ever build. After the last one the two most battered phrases repeat, so nobody heals. Two players take turns, so a cut never waits for loading.
// Browsers report stalls of a millisecond too. fn runs only for one a person can see: stuck with no picture to show for a quarter of a second (or a second and a half at the start or after a jump).
export function onStall(e, fn) { e.addEventListener("waiting", () => { const t = e.currentTime, src = e.src; setTimeout(() => { if (!e.paused && e.src === src && e.currentTime === t && e.readyState < 3) fn(t); }, t > 0.1 && !e.seeking ? 250 : 1500); }); }
// Fetches films whole, one after another. A <video> that streams a big file stops reading halfway but keeps the line open, and that starves every other film; a finished download cannot.
export function createStore(q, order, ready = () => true) {
  const got = {}, left = [...order], heard = [], t0 = performance.now(); let now = null; q.ext ??= ".mp4";   // for ten minutes after an update a cached older page can load this newer file
  const path = (k) => k.replace("/", "/" + q.dir) + q.ext;
  const step = async () => {
    const k = left[0]; if (!k || (!ready() && performance.now() - t0 < 25000)) return void setTimeout(step, 200);
    now = { k, stop: new AbortController() }; let taken = false; const ext = q.ext;
    try { const a = await fetch(path(k), { signal: now.stop.signal }); if (!a.ok) throw 0; const b = await a.blob(); if (ext === q.ext) got[k] = URL.createObjectURL(b); } catch (e) { taken = e?.name === "AbortError"; }
    now = null; if (ext !== q.ext) return void step(); if (left[0] === k) left.shift(); if (!taken) heard.forEach((f) => f(k)); step();
  };
  setTimeout(step, 300);
  return { q, path, on: (f) => heard.push(f),
    broke() { if (q.ext === ".mp4") return; q.ext = ".mp4"; for (const k in got) { left.push(k); delete got[k]; } },   // the device said it plays the smaller files and does not, or one is missing: back to the ones everything plays
    want: (k) => { if (!got[k] && !left.includes(k)) left.push(k); },
    take(k) { if (got[k]) return got[k]; const i = left.indexOf(k); if (i >= 0) left.splice(i, 1); if (now?.k === k) now.stop.abort(); return path(k); } };   // not here yet: stream it, and do not download it twice
}
export function createReel(box, names, store, first, done = () => {}) {   // first = the <video> that is already fetching names[0]; done runs once it no longer needs the line
  if (!first) { first = document.createElement("video"); first.muted = first.playsInline = true; first.preload = "auto"; first.src = store.path("reel/" + names[0]); }
  const q = store.q, url = (n) => store.take("reel/" + n), v = [first, document.createElement("video")]; v[1].muted = v[1].playsInline = true; v[1].preload = "auto"; for (const e of v) { e.setAttribute("aria-hidden", "true"); box.append(e); }
  let bad = 0, next = 0, cur = 0, on = false, tried = 0; const log = [names[0]];
  const deal = () => { next = next + 1 < names.length ? next + 1 : names.length - 2; return names[next]; };
  const load = (e, n) => { fill(e, n); log.push(n); };
  const fill = (e, n) => { e.n = n; e.ext = q.ext; e.src = url(n); e.load(); };
  const play = (e) => e.play().catch(() => {});               // a phone in low-power mode refuses; the poster stays and run() asks again once a second
  const swap = (i) => { if (i !== cur) return; const e = v[i], n = v[1 - i]; cur = 1 - i; play(n); const show = () => { n.style.zIndex = 1; e.style.zIndex = 0; load(e, deal()); watch(1 - i); }; n.requestVideoFrameCallback ? n.requestVideoFrameCallback(show) : n.addEventListener("playing", show, { once: true }); };
  const watch = (i) => v[i].requestVideoFrameCallback?.((_, m) => { if (i === cur) v[i].duration - m.mediaTime < 0.05 ? swap(i) : watch(i); });   // the next clip starts a moment early, so the last picture is never held; "ended" still catches it where this is missing
  // The second clip waits until the first is fully here (or nearly over), so the opening gets the whole line to itself. Meanwhile the first shows how fast this line is: too slow to keep ahead of the picture, or too slow for the big films that follow, and the small ones take over at once, before anything sticks.
  let since = 0, had = 0; const lite = (e) => e.src.includes("/lite/"), smaller = (e, t) => { q.dir = "lite/"; e.src = store.path("reel/" + e.n); if (t) e.addEventListener("loadedmetadata", () => { e.currentTime = t; }, { once: true }); if (on) play(e); };
  const second = () => {
    const e = v[0], b = e.buffered, end = b.length ? b.end(b.length - 1) : 0, t = performance.now();
    if (end > e.duration - 0.1 || e.duration - e.currentTime < 0.7) {
      if (end < e.duration - 0.1 || (since && !lite(e) && !document.hidden && end - had < 1.4 * (t - since) / 1000)) q.dir = "lite/"; done(); return load(v[1], deal()); }
    if (end && !since) { since = t; had = end; } else if (since && t - since > 400 && !lite(e) && end - had < 0.8 * (t - since) / 1000) smaller(e, e.currentTime);
    if (bad < 6) setTimeout(second, 50); };
  v[0].n = names[0]; v[0].ext = q.ext; v[0].style.zIndex = 1; watch(0);
  v.forEach((e, i) => {
    e.addEventListener("ended", () => swap(i));
    onStall(e, (t) => {                                       // the line is too slow for the big files: go on from the same moment with the small ones, now and for the rest of the visit
      if (i !== cur || lite(e)) return; q.dir = "lite/";
      for (const x of v) if (x === e) smaller(e, t); else if (x.src && !x.src.startsWith("blob:") && !lite(x) && x.readyState < 4) x.src = store.path("reel/" + x.n);
    });
    e.addEventListener("error", () => { if (e.src && e.ext !== ".mp4") { store.broke(); fill(e, e.n); if (i === cur && on) play(e); } else if (e.src && ++bad < 6) setTimeout(() => { load(e, deal()); if (i === cur && on) play(e); }, 400 * bad); });   // a missing file is skipped, a dead network leaves the poster
  });
  if (v[0].error) v[0].dispatchEvent(new Event("error")); second();   // it may have failed before anyone was listening
  return { log, get el() { return v[cur]; }, get loading() { return !v[1].src || v.some((e) => e.networkState === 2); }, run(want) { if (want === on && (!want || !v[cur].paused || v[cur].ended || performance.now() - tried < 1000)) return; on = want; tried = performance.now(); want ? play(v[cur]) : v[cur].pause(); } };
}
