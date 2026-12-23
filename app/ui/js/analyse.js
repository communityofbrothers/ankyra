/* Stow: duplicates, clutter, sorting plans and the space map. Pure logic: nothing here changes a file. */
(() => {
const S = globalThis.Stow;
const { DAY } = S;

/* ---- Duplicates ---- */
const DUP_MIN = 10000;   // files under 10 KB are skipped: nothing to gain
/* Files that share an exact size could be the same. Everything else can't be, so it never gets read. */
const dupOk = (index, r, { projects, everywhere } = {}) => (everywhere || S.yours(r.p, index.home)) && (projects || !index.inProject(r.p));
function dupCandidates(index, opts) {
  const by = new Map(), seen = new Map(); let cloud = 0, odd = 0, elsewhere = 0;
  for (const r of index.all()) {
    if (r.t !== "f" || r.s < DUP_MIN) continue;
    if (!dupOk(index, r, opts)) { elsewhere++; continue; } if (r.p.includes("\n")) { odd++; continue; }
    if (r.cloud) { cloud++; continue; }            // reading it would download it
    let a = by.get(r.s), ids = seen.get(r.s); if (!a) { by.set(r.s, a = []); seen.set(r.s, ids = new Set()); }
    const id = r.ino; if (!ids.has(id)) { ids.add(id); a.push(r); } // two names for one file on disk: no space to win back
  }
  const groups = [...by.values()].filter((a) => a.length > 1);
  const files = groups.flat().sort((a, b) => b.s - a.s);
  return { files, bytes: files.reduce((t, r) => t + r.s, 0), cloud, odd, elsewhere, looked: [...by.values()].reduce((t, a) => t + a.length, 0) };
}
const COPYISH = /(?:\bcopy(?: \d+)?|\(\d+\)|\s\d{1,2}|[-_ ]copy|[-_]\d{1,2})$/i;
function keepScore(r, home) {
  const rel = r.p.slice(home.length + 1), top = rel.split("/")[0], depth = rel.split("/").length;
  let sc = 0; const why = [];
  if (top === "Downloads") sc -= 40; else if (top === "Desktop") sc -= 25; else if (["Documents", "Pictures", "Movies", "Music"].includes(top)) { sc += 20; }
  if (/\b(old|backup|bak|temp|tmp|archive)\b/i.test(r.d.slice(home.length))) sc -= 12;
  if (COPYISH.test(S.stemOf(r.n))) sc -= 30;
  sc += Math.min(depth, 5) * 2;       // filed away beats loose
  return sc;
}
function makeGroup(files, home, id) {
  const list = files.map((r) => ({ r, sc: keepScore(r, home) })).sort((a, b) => b.sc - a.sc || (a.r.b || a.r.m) - (b.r.b || b.r.m) || a.r.p.length - b.r.p.length || a.r.p.localeCompare(b.r.p));
  const [k, ...rest] = list, kt = k.r.p.slice(home.length + 1).split("/")[0];
  let why = "it's the oldest copy";
  if (rest.every((x) => COPYISH.test(S.stemOf(x.r.n))) && !COPYISH.test(S.stemOf(k.r.n))) why = "it has the original name";
  else if (rest.every((x) => /^(Downloads|Desktop)$/.test(x.r.p.slice(home.length + 1).split("/")[0])) && !/^(Downloads|Desktop)$/.test(kt)) why = "it's already filed away";
  else if (k.sc > rest[0].sc) why = "it's in the better place";
  return { id, size: k.r.s, keep: k.r.p, why, files: list.map((x) => x.r), waste: k.r.s * rest.length };
}
function dupGroups(index, hashes, home) {
  const by = new Map();
  for (const [p, h] of hashes) { const r = index.get(p); if (!r) continue; const key = r.s + ":" + h; let a = by.get(key); if (!a) by.set(key, a = []); a.push(r); }
  return [...by].filter(([, a]) => a.length > 1).map(([key, a]) => makeGroup(a, home, key)).sort((a, b) => b.waste - a.waste);
}

/* ---- Clutter ---- */
/* Is the app from this installer already in Applications? Compares names once versions and words such as "installer" or "arm64" are gone. Only a clear match counts. */
const NOISE = /^(?:v?\d+[a-z]?|mac\w*|osx\w*|darwin\w*|arm|arm64|aarch64|x64|x86|amd64|intel|apple|silicon|m\d|universal\d?|installers?|install|setup|full|latest|release|stable|beta|final|for|app|dmg|pkg|web|online|offline|en|gb|intl|signed|download|build)$/, SAME = { vscode: "visualstudiocode", msoffice: "microsoftword", microsoftoffice: "microsoftword", office: "microsoftword" };
const words = (s) => S.fold(s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Za-z])(\d+(?:\.\d+)+)/g, "$1 $2")).split(/[^a-z0-9\u00c0-\uffff]+/).filter((w) => w && !NOISE.test(w));
function installedAs(name, apps) {
  const w = words(S.stemOf(name)), j = SAME[w.join("")] || w.join(""); if (!j) return "";
  for (const a of apps) if (words(a).join("") === j) return a;
  return "";
}
/* An app whose name only starts the same way. It could be the same one or a different one, so it's mentioned and never counted as proof. */
function likeApp(name, apps) { const w = words(S.stemOf(name)), j = w.join(""); if (j.length >= 4) for (const a of apps) { const x = words(a); if (x.length > w.length && w.every((v, i) => v === x[i])) return a; } return ""; }
const SHOT = /^(screenshot|screen shot|screen recording|cleanshot|simulator screen)/i;
function clutter(index, home, now = Date.now(), apps = null) {
  const dl = home + "/Downloads", desk = home + "/Desktop", used = new Set(), kids = index.children();
  const groups = [
    { id: "installers", title: "Installers you may have finished with", note: "An app with the same name is in Applications. Check it's the one you meant before you bin these.", items: [] },
    { id: "partial", title: "Unfinished downloads", note: "Downloads that stopped partway. They can't be opened.", items: [] },
    { id: "unzipped", title: "Zips you may have opened", note: "Each has a folder of the same name beside it. Look inside before you bin the zip, because only the names have been compared.", items: [] },
    { id: "shots", title: "Old screenshots", note: "Screenshots and recordings from more than 30 days ago.", items: [] },
    { id: "stale", title: "Forgotten downloads", note: "Loose in Downloads and not changed for over six months.", items: [] },
    { id: "empty", title: "Empty folders", note: "Nothing inside them at all.", items: [] },
    { id: "zero", title: "Blank files", note: "Files with a name but no contents.", items: [] },
    { id: "check", title: "Installers to check first", note: "Stow can't see these in Applications, so you may not have installed them yet.", items: [] },
  ];
  const G = Object.fromEntries(groups.map((g) => [g.id, g]));
  const put = (g, r, why, near) => { if (!used.has(r.p)) { used.add(r.p); G[g].items.push(near ? { r, why, near } : { r, why }); } };      // near: the thing that has to still be there when it's binned
  const may = (r) => S.yours(r.p, home) && !index.inProject(r.p) && !S.mayTouch(r.p, home);      // the slow check, so only for likely clutter
  const docs = home + "/Documents";
  for (const r of index.all()) {
    if (r.t === "l" || r.t === "d" || r.cloud) continue;
    const e = S.extOf(r.n), partial = /^(crdownload|part|partial|download|opdownload)$/.test(e), shot = (r.k === "image" || r.k === "video") && SHOT.test(r.n), old = r.d === dl && now - Math.max(r.m, r.b) > 182 * DAY;
    if (!partial && !shot && !old && r.k !== "installer" && r.k !== "archive" && !(r.t === "f" && r.s === 0)) continue;
    if (!may(r)) continue;
    const last = Math.max(r.m, r.b), age = now - last, loose = S.within(r.p, dl) || S.within(r.p, desk);
    if (partial) { if (age > DAY) put("partial", r, `Stopped ${S.ago(last, now)}`); continue; }
    if (/^(dmg|pkg|mpkg|xip)$/.test(e) && loose) { if (age > 2 * DAY) { const a = apps && installedAs(r.n, apps), got = `Downloaded ${S.ago(r.b || r.m, now)}`; if (a) put("installers", r, `“${a}” is in Applications. ${got}`); else put("check", r, apps && likeApp(r.n, apps) ? `“${likeApp(r.n, apps)}” is in Applications, but it may be a different app. ${got}` : /^m?pkg$/.test(e) ? `This kind doesn't always leave an app behind. ${got}` : `Not in Applications. ${got}`); } continue; }
    if (r.k === "archive") {
      const stem = S.fold(S.stemOf(r.n).replace(/\.tar$/i, "")), twin = (kids.get(r.d) || []).find((x) => x.p !== r.p && (x.t === "d" || x.t === "k") && (x.q === stem || S.fold(S.stemOf(x.n)) === stem) && !(x.t === "d" && (kids.get(x.p) || []).length === 0));
      if (twin) { put("unzipped", r, `The folder “${S.show(twin.n)}” is beside it`, twin.p); continue; }
    }
    if (shot) { if (now - (r.b || r.m) > 30 * DAY) put("shots", r, `Taken ${S.ago(r.b || r.m, now)}`); continue; }
    if (r.t === "f" && r.s === 0) { if (loose || S.within(r.p, docs)) put("zero", r, "0 bytes"); continue; }
    if (old) put("stale", r, `Last changed ${S.ago(last, now)}`);
  }
  // Empty folders: nothing below them but other empty folders. Only the topmost is listed. Checked again on the disk before showing.
  const memo = new Map();
  const empty = (d) => { if (memo.has(d)) return memo.get(d); memo.set(d, false); const c = kids.get(d) || [], v = c.every((x) => x.t === "d" && empty(x.p)); memo.set(d, v); return v; };
  for (const r of index.folders()) {
    if (!empty(r.p) || !S.yours(r.p, home) || S.mayTouch(r.p, home) || index.projects.has(r.p) || index.inProject(r.p) || S.DEV_DIRS.includes(r.n)) continue;
    const up = index.get(r.d); if (up && !S.mayTouch(up.p, home) && empty(up.p)) continue;
    if (now - Math.max(r.m, r.b) > DAY) put("empty", r, `Made ${S.ago(r.b || r.m, now)}`);
  }
  for (const g of groups) { g.items.sort((a, b) => b.r.s - a.r.s || a.r.m - b.r.m); g.bytes = g.items.reduce((t, x) => t + x.r.s, 0); }
  return groups.filter((g) => g.items.length);
}

/* ---- Sorting a messy folder ---- */
const looseIn = (index, dir) => (index.children().get(dir) || []).filter((r) => r.t === "f" || r.t === "k").sort((a, b) => b.m - a.m);
/* Apps and photo, music or video libraries are never part of a plan, even if a rule matches their name. "Move to…" is there if you really want to. */
const sortable = (r) => r.k !== "app" && r.k !== "library";
const MAIN_FOR = { image: "Pictures", video: "Movies", audio: "Music", doc: "Documents" };
function ruleFor(r, rules) { return rules.find((x) => x.has && x.to && S.fold(x.has).split(",").map((w) => w.trim()).filter(Boolean).some((w) => r.q.includes(w))); }
/* how: "kind" | "year" | "main" | "rules". Gives [{r, to: folder path, why}] */
function sortPlan(index, dir, how, rules, home) {
  const out = [];
  for (const r of looseIn(index, dir)) {
    if (S.mayTouch(r.p, home) || !sortable(r)) continue;
    const rule = ruleFor(r, rules); let to = "", why = "";
    if (rule) { to = S.join(home, rule.to); why = `Your rule: name has “${rule.has}”`; }
    else if (how === "rules") continue;
    else {
      const K = S.KINDS[r.k];
      if (how === "main") to = MAIN_FOR[r.k] ? S.join(home, MAIN_FOR[r.k]) : S.join(home + "/Documents", K.folder);
      else to = S.join(dir, K.folder) + (how === "year" ? "/" + new Date(r.m || r.b).getFullYear() : "");
      why = K.label;
    }
    if (to !== r.d) out.push({ r, to, why });
  }
  return out;
}
function groupPlan(plan) {
  const m = new Map();
  for (const x of plan) { let g = m.get(x.to); if (!g) m.set(x.to, g = { to: x.to, items: [], bytes: 0 }); g.items.push(x); g.bytes += x.r.s; }
  return [...m.values()].sort((a, b) => b.items.length - a.items.length || a.to.localeCompare(b.to));
}
/* Good places for one file: a rule, where similar names already live, the usual folder for its kind, and recent choices */
function placesFor(index, r, rules, recent, home) {
  const out = [], add = (p, why) => { if (p && p !== r.d && out.length < 6 && !out.some((x) => x.p === p)) out.push({ p, why }); };
  const rule = ruleFor(r, rules); if (rule) add(S.join(home, rule.to), "Your rule");
  const words = S.fold(S.stemOf(r.n)).split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !/^\d+$/.test(w) && !/^(copy|final|draft|image|screenshot|screen|document|scan|download|file)$/.test(w));
  if (words.length) {
    const score = new Map();
    for (const x of index.all()) {
      if (x.p === r.p || x.d === r.d || index.inProject(x.p)) continue;
      let n = 0; for (const w of words) if (x.q.includes(w)) n += w.length;
      if (!n) continue;
      const key = x.t === "d" ? x.p : x.d; score.set(key, (score.get(key) || 0) + n * (x.t === "d" ? 4 : 1));
    }
    [...score].filter(([p]) => !S.within(p, home + "/Downloads") && p !== home).sort((a, b) => b[1] - a[1]).slice(0, 3).forEach(([p]) => add(p, "Similar names are here"));
  }
  add(MAIN_FOR[r.k] ? S.join(home, MAIN_FOR[r.k]) : S.join(home + "/Documents", (S.KINDS[r.k] || S.KINDS.other).folder), "Usual place for " + (S.KINDS[r.k] || S.KINDS.other).label.toLowerCase());
  recent.forEach((p) => add(p, "Used recently"));
  return out;
}

/* ---- Space map: squarified treemap ---- */
function treemap(items, x, y, w, h) {
  const total = items.reduce((t, i) => t + i.s, 0), out = []; if (!total || w <= 0 || h <= 0) return out;
  const nodes = items.filter((i) => i.s > 0).sort((a, b) => b.s - a.s).map((i) => ({ i, a: i.s / total * w * h }));
  let row = [];
  const worst = (r, side) => { const s = r.reduce((t, n) => t + n.a, 0); return Math.max(...r.map((n) => Math.max(side * side * n.a / (s * s), s * s / (side * side * n.a)))); };
  const lay = (r) => {
    const s = r.reduce((t, n) => t + n.a, 0);
    if (w >= h) { const cw = s / h; let yy = y; for (const n of r) { const ch = n.a / cw; out.push({ ...n.i, x, y: yy, w: cw, h: ch }); yy += ch; } x += cw; w -= cw; }
    else { const rh = s / w; let xx = x; for (const n of r) { const cw = n.a / rh; out.push({ ...n.i, x: xx, y, w: cw, h: rh }); xx += cw; } y += rh; h -= rh; }
  };
  for (const n of nodes) { const side = Math.min(w, h); if (row.length && worst([...row, n], side) > worst(row, side)) { lay(row); row = [n]; } else row.push(n); }
  if (row.length) lay(row);
  return out;
}
function spaceIn(index, dir, max = 40) {
  const st = index.stats(), kids = index.children().get(dir) || [];
  const items = kids.filter((r) => r.t !== "l" && !r.cloud).map((r) => ({ r, name: r.n, s: r.t === "d" ? st.folders.get(r.p) || 0 : r.s })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
  const top = items.slice(0, max), rest = items.slice(max);
  if (rest.length) top.push({ r: null, name: `${S.num(rest.length)} smaller items`, s: rest.reduce((t, x) => t + x.s, 0) });
  return top;
}
const biggest = (index, n = 200) => [...index.files()].filter((r) => !r.cloud && r.s > 0 && !index.inProject(r.p)).sort((a, b) => b.s - a.s).slice(0, n);

Object.assign(S, { sortable, likeApp, DUP_MIN, dupOk, dupCandidates, makeGroup, dupGroups, clutter, installedAs, looseIn, sortPlan, groupPlan, placesFor, treemap, spaceIn, biggest });
})();
