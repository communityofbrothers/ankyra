/* Watches your folders, so Stow's screens change as your files do. It only passes on which folders changed; the screens then read just those. */
const fs = require("fs"), fp = fs.promises, path = require("path");
module.exports = ({ S, HOME, send, active }) => {
  let ws = [], dirs = new Set(), whole = new Set(), all = false, drives = false, t = null, last = 0, extra = [], tops = new Set(), run = 0;
  const flush = () => { clearTimeout(t); t = null; if (!dirs.size && !all && !drives) return; last = Date.now(); send({ dirs: all ? [] : [...dirs], whole: all ? [] : [...whole], all, drives }); dirs = new Set(); whole = new Set(); all = drives = false; };
  const soon = () => { if (!t) t = setTimeout(flush, active() ? Math.max(350, last + 900 - Date.now()) : 4000); };      // slower while Stow is in the background, to save the battery
  function hit(root, rel, kind) {
    if (rel == null) { all = true; return soon(); } const a = String(rel).split("/"), end = a.length - 1;
    for (let i = 0; i <= end; i++) { if (a[i].startsWith(".") && !(a[i] === ".git" && i === end)) return; if (i < end && (S.isPackage(a[i]) || S.DEV_DIRS.includes(a[i]))) return; }
    const at = path.join(root, ...a); dirs.add(path.dirname(at)); if (kind === "rename") whole.add(at);      // made, moved or removed: if it's a folder, everything inside may be different too
    if (dirs.size > 400) all = true; soon();
  }
  const watch = (dir, recursive, fn) => { try { const w = fs.watch(dir, { recursive, persistent: false }, (k, n) => fn(n, k)); w.on("error", () => { try { w.close(); } catch {} }); ws.push(w); return true; } catch { return false; } };
  const shut = () => { run++; ws.forEach((w) => { try { w.close(); } catch {} }); ws = []; }, stop = () => { shut(); clearTimeout(t); t = null; dirs.clear(); whole.clear(); all = drives = false; };
  /* Your Library and hidden folders are left out: they never stop changing, and Stow doesn't show them. */
  async function start(more = []) {
    shut(); const my = run, had = tops; extra = more; const es = await fp.readdir(HOME, { withFileTypes: true }).catch(() => []); if (my !== run) return 0; tops = new Set(es.filter((e) => e.isDirectory() && !e.name.startsWith(".") && e.name !== "Library" && !S.isPackage(e.name)).map((e) => e.name)); let n = 0;
    for (const d of tops) if (watch(path.join(HOME, d), true, (r, k) => hit(path.join(HOME, d), r, k))) n++;
    watch(HOME, false, (r) => { if (r == null || String(r).includes("/") || String(r) === "Library") return; hit(HOME, r); if (!String(r).startsWith(".") && !tops.has(String(r))) fp.lstat(path.join(HOME, String(r))).then((s) => { if (s.isDirectory() && my === run) start(extra); }, () => {}); });
    for (const d of more) if (watch(d, true, (r, k) => hit(d, r, k))) n++;
    watch("/Volumes", false, () => { drives = true; soon(); });
    if (had.size) { for (const d of tops) if (!had.has(d)) dirs.add(path.join(HOME, d)); dirs.add(HOME); soon(); } return n;      // a folder made in home a moment ago may already have things in it
  }
  return { start, stop, flush };
};
