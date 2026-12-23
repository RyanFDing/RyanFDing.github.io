// Experience, Research and Contact as drawn film: one clip per chapter, kept on the film clock. A clip that fails to load leaves the older drawn scene showing.
import { onStall } from "./reel.js";
export function createScenes(box, names, back = 0, store) {   // names[i] = scene/<name>.mp4 for chapter i, null = none; the last one plays through once, then repeats from second `back`
  const N = names.length - 1, begun = {}, v = names.map((n) => { if (!n) return null; const e = document.createElement("video"); e.muted = e.playsInline = true; e.hidden = true; e.setAttribute("aria-hidden", "true"); box.append(e); return e; });
  const drop = (i) => { v[i]?.remove(); v[i] = null; };
  const load = (i) => { if (!v[i] || begun[i]) return; begun[i] = true; v[i].preload = "auto"; v[i].ext = store.q.ext; v[i].src = store.take("scene/" + names[i]); if (!v[i].src.startsWith("blob:")) v[i].poster = `scene/${names[i]}.avif`; };   // the whole film if it is here, else streamed, so it starts at once; jumping to a second then needs a host that serves byte ranges (GitHub Pages does)
  v.forEach((e, i) => { if (!e) return; e.addEventListener("error", () => { if (e.ext === ".mp4") return drop(i); store.broke(); begun[i] = false; e.hidden ? store.want("scene/" + names[i]) : load(i); }); onStall(e, () => { if (e.hidden || e.src.includes("/lite/")) return; store.q.dir = "lite/"; e.src = store.path("scene/" + names[i]); }); });   // run() puts it back on the clock
  store.on((k) => { const i = names.findIndex((n) => n && k === "scene/" + n); if (i >= 0) load(i); }); let tried = 0;
  return { el: v, get loading() { return v.some((e) => e && !e.hidden && e.networkState === 2); }, has: (i) => !!v[i], run(i, t, playing) {
    v.forEach((e, j) => { if (e && j !== i && !e.hidden) { e.pause(); e.hidden = true; if (begun[j] && !e.src.startsWith("blob:")) { e.removeAttribute("src"); e.load(); begun[j] = false; store.want("scene/" + names[j]); } } });   // a streamed film lets go of the line when it leaves the screen
    const e = v[i]; box.hidden = !e; if (!e) return; if (box.dataset.s !== names[i]) box.dataset.s = names[i]; load(i); e.hidden = false; if (!e.readyState) return;
    const D = e.duration, want = t < D ? t : i === N ? back + ((t - D) % (D - back)) : D - 0.05;
    if (i === N && playing && e.ended) e.currentTime = back; else if (!e.seeking && Math.abs(e.currentTime - want) > 0.4 && !(i === N && playing && t > D)) e.currentTime = want;
    if (playing && e.paused && (!e.ended || i === N) && performance.now() - tried > 300) { tried = performance.now(); e.play().catch(() => {}); } else if (!playing && !e.paused) e.pause(); } };
}
