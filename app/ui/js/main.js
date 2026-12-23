/* Stow: starting up, reading files, and joining the screens to the actions. */
(() => {
const S = globalThis.Stow, { h, icon, btn, ib, toast } = S, $ = (i) => document.getElementById(i);
const NAV = [["home", "home", "Home"], ["files", "files", "Files"], ["find", "find", "Find"], ["sort", "sort", "Sort"], ["dups", "dups", "Duplicates"], ["clutter", "clutter", "Clutter"], ["space", "space", "Big files"], ["bin", "bin", "Bin"], ["history", "history", "History"], ["settings", "settings", "Settings"]];
const A = S.app = {
  be: null, index: new S.Index("/"), history: [], drives: [], images: new Map(), apps: null, disk: null, scan: { on: false, n: 0, rate: 0, guess: 0 }, dup: { on: false, done: false, groups: [], n: 0, total: 0, b: 0, bytes: 0, cloud: 0 }, marks: new Map(), hashes: new Map(), clutter: [], busy: null, q: "", sample: null, need: false,
  binOpen: false, settings: { rules: [], pins: [], drives: [], recent: [], spare: [], ignore: [], projects: false, everywhere: false, cloud: true, grid: false, sort: "n" },
  short(p) { const H = A.be.home; if (p === H) return "Home"; if (A.be.cloud && S.within(p, A.be.cloud)) return "iCloud Drive" + p.slice(A.be.cloud.length).replace(/\//g, " / "); if (S.within(p, H)) return p.slice(H.length + 1).replace(/\//g, " / "); return p === "/" ? "Your Mac" : p.replace(/^\/Volumes\//, "").replace(/^\//, "").replace(/\//g, " / "); },
  changed() { A.keep(); },
  keep() { if (A.be && A.ready) A.be.save({ v: 1, settings: A.settings, history: A.history }); },
  sub(t) { $("sub").textContent = t; },

  /* ---- Moving between screens ---- */
  go(id, arg) {
    if (id === "files" && A.at === "files" && arg && arg.dir && !arg.show) return A.view.openDir(arg.dir);
    if (A.view) A.view.leave(); A.cur = null; A.at = id; A.sub(""); const v = A.view = S.views[id](A, arg), el = $("view");
    el.replaceChildren(v.el); el.dataset.v = id; $("title").textContent = v.title; document.querySelectorAll("#rail button").forEach((b) => (b.dataset.v === id ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
    if (id !== "find" && A.q) { A.q = ""; $("q").value = ""; } v.update && id === "home" && v.update(); v.enter && v.enter();
  },
  emit(why) { A.due = why === "files" || A.due === "files" ? "files" : why; if (A.tock) return; A.tock = setTimeout(() => { A.tock = 0; const w = A.due; A.due = ""; if (A.view) { const t = performance.now(); A.view.update(w); A.cost = performance.now() - t; } status(); }, A.scan.on ? Math.max(260, (A.cost || 0) * 8) : 30); },
  query(t) { $("q").value = t; A.q = t; if (A.at !== "find") A.go("find"); else A.view.search(); },
  focusSearch() { const q = $("q"); if (document.activeElement !== q && !matchMedia("(pointer:coarse)").matches) q.focus(); },

  /* ---- Reading files ---- */
  roots() { return [A.be.home, A.be.cloud && A.settings.cloud !== false && A.be.cloud, ...A.settings.drives.filter((p) => A.drives.some((d) => d.p === p))].filter(Boolean); },
  async rescan() {
    if (A.stopScan) A.stopScan.abort(); const stop = (A.stopScan = new AbortController()), began = Date.now(), fresh = new S.Index(A.be.home), first = !A.index.size; if (first) A.index = fresh;
    A.scan = { on: true, n: 0, rate: 0, guess: A.index.size }; A.emit("scan"); let mark = performance.now(), seen = 0;
    clearInterval(A.nudge); A.scan.heard = Date.now(); A.nudge = setInterval(() => { if (!A.scan.on) return clearInterval(A.nudge); const quiet = Date.now() - A.scan.heard > 4000; if (quiet !== !!A.scan.quiet) { A.scan.quiet = quiet; A.emit("scan"); } }, 1000);
    try {
      await A.be.scan(A.roots(), (r) => { if (stop.signal.aborted) return; fresh.addAll(r); A.scan.n += r.length; A.scan.heard = Date.now(); const t = performance.now(); if (t - mark > 400) { A.scan.rate = (A.scan.n - seen) / (t - mark) * 1000; seen = A.scan.n; mark = t; } A.emit("scan"); }, stop.signal);
      for (const x of [...A.history].reverse()) if (x.at >= began) for (const i of x.items) if (x.kind === "bin") { if (!i.back && fresh.get(i.from)) fresh.remove(i.from); } else if (x.kind === "install" || x.kind === "copy") continue; else if (!x.undone) { if (fresh.get(i.from)) fresh.move(i.from, i.to); } else if (fresh.get(i.to) && !fresh.get(i.from)) fresh.move(i.to, i.from);
      if (!first) { for (const r of A.index.all()) if (r.t === "k" && r.s) { const n = fresh.get(r.p); if (n) n.s = r.s; } A.index = fresh; }
      A.scan.on = false; A.fresh = Date.now(); A.disk = await A.be.disk().catch(() => A.disk); A.apps = await A.be.apps().catch(() => A.apps); A.regroup(); await A.recheck(); A.emit("files"); if (A.listen) A.listen(); if (!A.index.size) toast("Stow couldn't read anything. Check that it's allowed in System Settings, under Privacy & Security, Files & Folders.", { bad: true });
      const packs = [...A.index.all()].filter((r) => r.t === "k" && !/photoslibrary$/.test(r.n) && !r.s).map((r) => r.p); if (packs.length) A.be.sizes(packs).then((m) => { for (const [p, s] of m) { const r = A.index.get(p); if (r) r.s = s; } A.index.version++; A.emit("scan"); }).catch(() => {});
    } catch (e) { if (e.name !== "AbortError") { A.scan.on = false; toast("Reading stopped: " + S.sayError(e), { bad: true }); A.emit("scan"); } }
  },
  /* Keeps the list right for the folder on screen, in case something else on the Mac changed it */
  sync(dir, rows) {
    if (A.scan.on || A.working || A.be.demo || (dir !== A.be.home && !A.index.get(dir))) return; const r = A.diff(new Map([[dir, rows]]));
    if (r.fresh.length) A.readIn(r.fresh.map((p) => S.dirname(p)).concat(r.fresh)); if (r.ch) { A.regroup(); A.soon(); }
  },
  /* After small steps, one after another, clutter is worked out once things go quiet */
  soon() { clearTimeout(A.sn); A.sn = setTimeout(() => A.recheck(), 900); },
  async recheck() {
    clearTimeout(A.sn);
    const my = (A.rc = (A.rc || 0) + 1), spare = new Set(A.settings.spare); let g = S.clutter(A.index, A.be.home, Date.now(), A.apps); const e = g.find((x) => x.id === "empty");
    if (e) { const ps = e.items.map((x) => x.r.p), ok = new Set(); for (let i = 0; i < ps.length; i += 200) (await A.be.reallyEmpty(ps.slice(i, i + 200)).catch(() => new Set())).forEach((p) => ok.add(p)); if (my !== A.rc) return; e.items = e.items.filter((x) => ok.has(x.r.p)); }
    for (const x of g) { x.items = x.items.filter((i) => !spare.has(i.r.p)); x.bytes = x.items.reduce((t, i) => t + i.r.s, 0); } A.clutter = g.filter((x) => x.items.length); A.emit("clutter");
  },

  /* ---- Duplicates ---- */
  hk: (r) => r.ino + "|" + r.s + "|" + r.m,
  async findDups() {
    if (A.dup.on) return; const c = S.dupCandidates(A.index, A.settings), todo = c.files.filter((r) => !A.hashes.get(A.hk(r))); A.stopDup = new AbortController();
    A.dup = { on: true, done: false, groups: [], n: c.files.length - todo.length, total: c.files.length, b: c.bytes - todo.reduce((t, r) => t + r.s, 0), bytes: c.bytes, cloud: c.cloud }; A.emit("dups");
    try { await A.be.hash(todo, (r, x) => { if (x) A.hashes.set(A.hk(r), x); A.dup.n++; A.dup.b += r.s; A.emit("dups"); }, A.stopDup.signal); A.dup.done = !A.stopDup.signal.aborted; }
    catch (e) { if (e.name !== "AbortError") toast("Checking stopped: " + S.sayError(e), { bad: true }); }
    A.dup.on = false; A.regroup(); A.emit("dups");
  },
  stopDups() { if (A.stopDup) A.stopDup.abort(); },
  regroup() {
    if (!A.dup.done) return; const m = new Map(), inos = new Set(), skip = new Set(A.settings.ignore);
    for (const r of A.index.all()) { if (r.t !== "f" || r.s < S.DUP_MIN) continue; const x = A.hashes.get(A.hk(r)); if (!x || inos.has(r.ino) || !S.dupOk(A.index, r, A.settings)) continue; inos.add(r.ino); m.set(r.p, x); }
    A.dup.groups = S.dupGroups(A.index, m, A.be.home).filter((g) => !skip.has(g.id));
  },

  /* ---- Actions ---- */
  after() { A.regroup(); A.recheck(); A.emit("files"); },
  why(f) { return f.length === 1 ? `“${S.basename(f[0].p)}” stayed. ${f[0].why}` : `${S.plural(f.length, "item")} stayed. ${f[0].why}`; },
  async work(busy, n, fn) { if (A.working) { toast("Stow is still finishing the last job."); return null; } A.working = true; A.busy = busy; const t = n > 25 ? toast("Starting", { long: 6e5 }) : null; try { return await fn((i, k) => { if (t) t.firstChild.textContent = `${S.num(i)} of ${S.num(k)}`; }); } finally { t && t.remove(); A.working = false; A.busy = null; A.disk = await A.be.disk().catch(() => A.disk); A.after(); } },
  async doBin(items, label, busy) { const r = await A.work(busy || "clutter", items.length, (s) => A.ops.bin(items, label, s)); if (!r) return; if (r.done.length) toast(`${S.plural(r.done.length, "item")} in the Bin${r.bytes ? `, ${S.size(r.bytes)}` : ""}`, A.binOpen && r.entry ? { label: "Undo", fn: () => A.undo(r.entry) } : { label: "Open the Bin", fn: A.openBin }); if (r.failed.length) toast(A.why(r.failed), { bad: true }); return r; },
  async doMove(jobs, label, busy) { const r = await A.work(busy || "files", jobs.length, (s) => A.ops.move(jobs, label, s)); if (!r) return; if (r.done.length) toast(r.entry.label, { label: "Undo", fn: () => A.undo(r.entry) }); if (r.failed.length) toast(A.why(r.failed), { bad: true }); return r; },
  async bin(rs) { if (!rs.length) return; const inside = rs.filter((r) => r.t === "d").reduce((t, r) => { let n = 0; for (const x of A.index.files()) if (S.within(x.p, r.p)) n++; return t + n; }, 0); if ((inside || rs.length > 10) && !await S.ask({ title: rs.length === 1 ? `Move “${rs[0].n}” to the Bin?` : `Move ${S.plural(rs.length, "item")} to the Bin?`, body: inside ? `${S.plural(inside, "file")} inside will go with ${rs.length === 1 ? "it" : "them"}.` : "You can put them back until you empty the Bin.", yes: "Move to Bin", danger: true })) return; await A.doBin(rs.map((r) => ({ p: r.p }))); },
  used(d) { A.settings.recent = [d, ...A.settings.recent.filter((x) => x !== d)].slice(0, 8); A.keep(); },
  async moveTo(ps) { if (!ps.length) return; const d = await A.pickFolder(ps.length === 1 ? `Move “${S.basename(ps[0])}” to…` : `Move ${S.plural(ps.length, "item")} to…`); if (!d) return; A.used(d); await A.doMove(ps.map((from) => ({ from, dir: d })), `Moved ${ps.length === 1 ? `“${S.basename(ps[0])}”` : S.plural(ps.length, "item")} to ${A.short(d)}`); },
  async rename(r) { const e = r.t === "d" ? "" : S.extOf(r.n), v = await S.prompt({ title: "Rename", value: e ? S.stemOf(r.n) : r.n, note: e ? `It stays a .${r.n.slice(-e.length)} file.` : "", yes: "Rename", check: async (t) => { try { await A.ops.rename(r.p, e ? t + "." + r.n.slice(-e.length) : t); return ""; } catch (x) { return x.message; } } }); if (v != null) { A.after(); } },
  async newFolder(dir) { let p; await S.prompt({ title: "New folder", note: "Inside " + A.short(dir), yes: "Make it", check: async (t) => { try { p = await A.ops.folder(dir, t); return ""; } catch (x) { return x.message; } } }); if (p) A.emit("files"); },
  async open(r) { if (r.t === "d" || (A.be.own && r.t === "k" && S.INSIDE.includes(S.extOf(r.n)))) return A.at === "files" ? A.view.openDir(r.p) : A.go("files", { dir: r.p }); if (A.be.own && r.t === "f" && S.isPacked(r.n)) return A.unpack(r.p); if (A.be.own && r.t === "f" && S.isImage(r.n)) return A.mount(r.p); try { if (A.be.own && r.t === "l") await A.follow(r); else await A.be.open(r.p); } catch (e) { toast(S.sayError(e), { bad: true }); } },
  look(r) { if (r.t !== "f") return; Promise.resolve(A.be.look(r.p)).catch((e) => toast(S.sayError(e), { bad: true })); },
  reveal(r) { Promise.resolve(A.be.reveal(r.p)).catch((e) => toast(S.sayError(e), { bad: true })); },
  openBin() { if (A.be.own) return A.go("bin"); Promise.resolve(A.be.openBin()).catch((e) => toast(S.sayError(e), { bad: true })); },
  async undo(x) { const r = await A.work("files", x.items.length, () => A.ops.undo(x)); if (!r) return; if (r.locked) return A.go("bin"); if (x.kind === "bin" && r.done.length) A.readIn([...new Set(r.done.map((i) => S.dirname(i.back)))]); if (r.done.length) toast(`Undone: ${S.plural(r.done.length, "item")} put back`); if (r.failed.length) toast(A.why(r.failed), { bad: true }); if (A.at === "history" || A.at === "bin") A.view.enter(); },
  fileMenu(x, y, rs) {
    const one = rs.length === 1 && rs[0], own = A.be.own, free = rs.some((r) => !S.mayTouch(r.p, A.be.home) && !(own && A.inImage(r.p))); if (!rs.length) return A.at === "files" && !S.mayTouch(A.cwd, A.be.home, true) && !(own && A.inImage(A.cwd)) && S.menu(x, y, [{ icon: "folderplus", label: "New folder", fn: () => A.newFolder(A.cwd) }]);
    S.menu(x, y, [one && { icon: own && one.t === "f" && S.isPacked(one.n) ? "unpack" : "open", label: own && one.t === "f" && S.isPacked(one.n) ? "Unpack" : "Open", fn: () => A.open(one) }, own && one && S.isApp(one) && one.d !== "/Applications" && { icon: "install", label: "Move to Applications", fn: () => A.install(one.p) }, one && one.t === "f" && { icon: "eye", label: "Quick look", key: "Space", fn: () => A.look(one) }, one && A.at !== "files" && { icon: "files", label: "Go to its folder", fn: () => A.go("files", { dir: one.d, show: one.p }) }, one && { icon: "drive", label: "Show in Finder", fn: () => A.reveal(one) }, (free || own) && "-", free && { icon: "move", label: "Move to…", fn: () => A.moveTo(rs.map((r) => r.p)) }, own && { icon: "copy", label: "Copy to…", fn: () => A.copyTo(rs.map((r) => r.p)) }, one && free && { icon: "rename", label: "Rename", key: "Return", fn: () => A.rename(one) }, one && one.t === "d" && { icon: "pin", label: "Pin to the side", fn: () => { if (!A.settings.pins.includes(one.p)) A.settings.pins.push(one.p); A.keep(); A.emit("files"); } }, free && "-", free && { icon: "bin", label: "Move to Bin", key: "⌘⌫", bad: true, fn: () => A.bin(rs) }]);
  },
  dropOn(el, find) {
    let lit = null; const off = () => { if (lit) lit.classList.remove("drop"); lit = null; };
    el.addEventListener("dragover", (e) => { if (!A.drag) return; const t = find(e); off(); if (!t || A.drag.every((p) => S.dirname(p) === t.p) || S.mayTouch(t.p, A.be.home, true) || (A.be.own && (A.inImage(t.p) || A.drag.some(A.inImage)))) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "move"; lit = t.el; lit.classList.add("drop"); });
    el.addEventListener("dragleave", off); el.addEventListener("drop", (e) => { if (!A.drag) return; const t = find(e); off(); if (!t) return; e.preventDefault(); e.stopPropagation(); const ps = A.drag; A.drag = null; if (ps.every((p) => S.dirname(p) === t.p)) return; A.used(t.p); A.doMove(ps.map((from) => ({ from, dir: t.p })), `Moved ${ps.length === 1 ? `“${S.basename(ps[0])}”` : S.plural(ps.length, "item")} to ${A.short(t.p)}`); });
  },
  /* Type a few letters of a folder's name, press Return */
  pickFolder(title, { fresh = true, homeOnly = false } = {}) {
    return S.dialog((close) => {
      const i = h("input", { type: "text", placeholder: "Type a folder's name", "aria-label": "Folder", autocomplete: "off", spellcheck: "false" }), list = h("div.pick", { role: "listbox" }); let rows = [], at = 0; const H = A.be.home;
      const draw = () => {
        const t = i.value.trim(), ok = (p) => p !== H && !S.mayTouch(p, H, true) && (!homeOnly || (S.within(p, H) && !S.within(p, H + "/Library"))); let ps = t ? S.findFolders(A.index, t).map((r) => r.p) : [...A.settings.recent, ...A.settings.pins, ...["Documents", "Desktop", "Downloads", "Pictures", "Movies", "Music"].map((n) => H + "/" + n), ...S.findFolders(A.index, "", 30).map((r) => r.p)];
        ps = [...new Set(ps)].filter(ok).slice(0, 40); rows = ps.map((p) => ({ p })); if (t && fresh) { const rel = S.cleanRel(t); if (rel) { const top = A.index.canon(H + "/" + rel.split("/")[0]), p = A.index.canon(H + "/" + (rel.includes("/") && A.index.get(top) ? rel : "Documents/" + rel)); if (!S.mayTouch(p, H, true) && !A.index.get(p)) rows.push({ p, make: true }); } }
        at = Math.min(at, Math.max(0, rows.length - 1)); list.replaceChildren(...rows.map((r, j) => h("button", { type: "button", role: "option", "aria-selected": String(j === at), class: j === at ? "on" : "", onclick: () => close(r.p) }, icon(r.make ? "folderplus" : "files", 18), h("span", h("b", S.basename(r.p)), h("small", r.make ? "New folder in " + A.short(S.dirname(r.p)) : A.short(S.dirname(r.p)))))), !rows.length && h("p.note", "No folder like that.") || ""); const on = list.children[at]; on && on.scrollIntoView && on.scrollIntoView({ block: "nearest" });
      };
      i.addEventListener("input", () => { at = 0; draw(); }); i.addEventListener("keydown", (e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = Math.max(0, Math.min(rows.length - 1, at + (e.key === "ArrowDown" ? 1 : -1))); draw(); } else if (e.key === "Enter") { e.preventDefault(); if (rows[at]) close(rows[at].p); } });
      draw(); return h("div.dlg-in", h("h2", title), i, list, h("div.dlg-row", btn("Cancel", null, () => close(null))));
    });
  },
  async allow() { try { const r = await A.desktop.permissions.request(["full-access"]); if (r["full-access"] === "granted") return start(new S.Mac(A.desktop)); if (r["full-access"] === "denied") { toast("Stow can't see your files yet. Turn on its access to carry on.", { label: "Open permissions", fn: () => A.desktop.permissions.manage().then(A.allow, () => {}), bad: true }); } else toast("Claude can't give Stow access right now. Check you're signed in to the Claude app, then try again.", { bad: true }); } catch (e) { toast(S.sayError(e), { bad: true }); } },
};
Object.assign(A, S.own(A)); A.ops = new S.Ops(A);

function status() { const s = A.scan, el = $("status"); el.className = s.on || A.dup.on ? "hot" : ""; el.lastChild.textContent = s.on ? `Reading: ${S.num(s.n)}` : A.dup.on ? "Comparing" : A.need ? "Waiting for you" : "Up to date"; }
function shell() {
  $("rail").append(...NAV.map(([id, ic, t]) => h("button", { type: "button", "data-v": id, class: "n-" + id, onclick: () => A.go(id) }, icon(ic, 22), h("span", t))));
  const q = h("input#q", { type: "search", placeholder: "Find anything", "aria-label": "Find anything", autocomplete: "off", spellcheck: "false" }); let w;
  q.addEventListener("input", () => { A.q = q.value; clearTimeout(w); w = setTimeout(() => { if (A.at !== "find") { if (A.q.trim()) { const v = A.q; A.go("find"); A.q = q.value = v; A.view.search(); q.focus(); } } else A.view.search(); }, A.index.size > 60000 ? 160 : 60); });
  q.addEventListener("keydown", (e) => { if (e.key === "ArrowDown" && A.cur) { e.preventDefault(); A.cur.v.el.focus(); A.cur.pick(0); } });
  $("bar").append(h("div.ttl", h("h1#title", "Stow"), h("span#sub")), h("label.search", icon("find", 18), q), h("button#status", { type: "button", title: "Read everything again", onclick: () => { if (!A.need && !A.scan.on) A.rescan(); } }, icon("refresh", 16), h("span", "Starting")));
  addEventListener("keydown", (e) => {
    const cmd = e.metaKey || e.ctrlKey, inp = /^(INPUT|TEXTAREA)$/.test(e.target.tagName); if (document.querySelector("dialog[open]")) return;
    if (!$("menu").hidden && e.key === "Escape") { $("menu").hidden = true; return; } if (!inp && A.view && A.view.key && A.view.key(e)) return;
    if (cmd && e.key === "f") { e.preventDefault(); q.focus(); q.select(); } else if (cmd && e.key === "z" && !e.shiftKey && !inp) { const x = A.history.find((v) => v.kind !== "install" && v.kind !== "copy" && (v.kind !== "bin" || A.binOpen) && !v.undone); if (x) { e.preventDefault(); A.undo(x); } } else if (cmd && /^[1-8]$/.test(e.key)) { e.preventDefault(); A.go(NAV[e.key - 1][0]); } else if (cmd && e.key === ",") { e.preventDefault(); A.go("settings"); } else if (cmd && e.shiftKey && e.key.toLowerCase() === "n" && A.at === "files") { e.preventDefault(); A.newFolder(A.cwd); } else if (cmd && e.shiftKey && e.key.toLowerCase() === "m" && A.cur) { e.preventDefault(); A.moveTo(A.cur.chosen().map((r) => r.p)); } else if (e.key === "Escape" && A.at !== "home" && !inp) A.go("home"); else if (e.key === "Escape" && inp) e.target.blur();
  });
  addEventListener("focus", () => { if (A.ready && A.at === "files") A.emit("files"); if (A.ready && !A.be.demo && !A.scan.on && !A.working && Date.now() - (A.fresh || 0) > (A.live ? 36e5 : 9e5)) A.rescan(); });
}
/* Saved settings are checked piece by piece, so a damaged file can't stop Stow opening */
function tidy(o) {
  const T = (v) => typeof v === "string", s = (o && typeof o.settings === "object" && o.settings) || {}, list = (v, ok) => (Array.isArray(v) ? v.filter(ok) : []);
  for (const k of ["pins", "drives", "recent", "spare", "ignore"]) A.settings[k] = list(s[k], T); A.settings.rules = list(s.rules, (r) => r && T(r.has) && T(r.to) && S.cleanRel(r.to) === r.to);
  for (const k of ["projects", "everywhere", "cloud", "grid"]) if (typeof s[k] === "boolean") A.settings[k] = s[k]; if (["n", "m", "s", "k"].includes(s.sort)) A.settings.sort = s.sort;
  A.history = list(o && o.history, (h) => h && T(h.id) && T(h.kind) && T(h.label) && Number.isFinite(h.at) && Array.isArray(h.items) && h.items.every((i) => i && T(i.from) && (h.kind === "bin" || T(i.to))));
}
async function start(be) {
  A.ready = false; if (A.stopScan) A.stopScan.abort(); A.be = be; A.need = false; A.index = new S.Index(be.home || "/"); A.dup = { ...A.dup, on: false, done: false, groups: [] }; A.hashes.clear(); A.marks.clear(); A.clutter = []; A.history = []; A.cwd = ""; A.sdir = ""; A.sorting = null; A.trail = []; A.wet = new Set(); A.images.clear(); A.heardFrom = null; A.live = false;
  try { await be.start(); } catch (e) { toast("Stow couldn't start: " + S.sayError(e), { bad: true }); throw e; }
  A.index = new S.Index(be.home); tidy(await be.load());
  A.ready = true; A.drives = await be.drives().catch(() => []); A.disk = await be.disk().catch(() => null); A.go("home");
  if (!be.demo) await be.cached((r) => { A.index.addAll(r); A.emit("scan"); }).catch(() => {}); await A.arrive(); await A.rescan(); if (be.own) A.lookInBin();
}
function banner(desktop) {
  const b = h("div#demo", h("span", h("b", "These are sample files. "), "Install Stow on your Mac to use your own.")); $("bar").after(b);
  const inst = desktop && desktop.install; if (!inst) { b.append(h("span.how", "In the Claude app on your Mac, open this and choose Install as app from its menu.")); return b; }
  inst.state().then((s) => { if (s === "unavailable") return b.append(h("span.how", "In the Claude app on your Mac, open this and choose Install as app from its menu.")); const go = btn(s === "installed" ? "Open Stow" : "Install as app", "open", () => inst[s === "installed" ? "open" : "request"]().then((r) => { if (r === "installed" && s !== "installed") toast("Installing. Open Stow from your apps when it's ready."); if (r === "failed" || r === "unavailable") toast("That didn't work. Try Install as app from this page's menu.", { bad: true }); }, (e) => toast(S.sayError(e), { bad: true })), "go small"); b.append(go); }, () => {}); return b;
}
/* The app's own icon: the dial, small */
function appIcon() {
  const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d"), T = Math.PI * 2; x.beginPath(); x.roundRect(20, 20, 216, 216, 50); x.clip(); let g = x.createLinearGradient(0, 20, 0, 236); g.addColorStop(0, "#142a72"); g.addColorStop(1, "#050a22"); x.fillStyle = g; x.fillRect(0, 0, 256, 256); x.translate(128, 128); const arc = (r, a, b, w, s) => { x.beginPath(); x.arc(0, 0, r, a, b); x.lineWidth = w; x.strokeStyle = s; x.stroke(); };
  arc(84, 0, T, 2.500, "rgba(207,224,255,.6)"); [["#8f8cff", 0, .36], ["#6fb3ff", .38, .62], ["#ffb02e", .64, .78], ["#7fdca0", .80, .98]].forEach(([s, a, b]) => arc(67, a * T - 1.57, b * T - 1.57, 15, s)); for (let i = 0; i < 48; i++) { const a = i / 48 * T; x.strokeStyle = "rgba(207,224,255,.75)"; x.lineWidth = 2; x.beginPath(); x.moveTo(Math.cos(a) * 46, Math.sin(a) * 46); x.lineTo(Math.cos(a) * 53, Math.sin(a) * 53); x.stroke(); }
  g = x.createRadialGradient(0, 0, 0, 0, 0, 42); g.addColorStop(0, "#fff"); g.addColorStop(.3, "#a9c9ff"); g.addColorStop(1, "rgba(60,110,240,0)"); x.fillStyle = g; x.beginPath(); x.arc(0, 0, 42, 0, T); x.fill(); return c.toDataURL("image/png");
}
async function real(desktop) {
  A.desktop = desktop; document.documentElement.classList.add("is-app"); $("demo") && $("demo").remove(); desktop.app.dock.setIcon(appIcon()).catch(() => {});
  const plat = await desktop.os.platform().catch(() => ""); if (plat !== "darwin") { start(new S.Demo()); banner(null).firstChild.lastChild.textContent = "Stow works with your own files only on a Mac."; return; }
  await desktop.window.setOptions({ titleBarStyle: "hiddenInset", dragHeight: 34, width: 1320, height: 880, minWidth: 940, minHeight: 640, backgroundColor: "#040718" }).catch(() => {});
  if (window.claude.use) claude.use("sample").then((s) => { A.sample = s; if (A.at === "sort") A.emit("sort"); }, () => {});
  const st = await desktop.permissions.state("full-access").catch(() => "unavailable"); if (st === "granted") return start(new S.Mac(desktop));
  wait();
}
/* Stow running as its own Mac app, without Claude */
async function solo(mac) {
  A.desktop = mac; A.solo = true; document.documentElement.classList.add("is-app"); mac.on("live", (v) => A.heard(v)); mac.on("came", () => A.arrive());
  if (await mac.permissions.state().catch(() => "") === "granted") return start(new S.Mac(mac)); wait();
}
function wait() { A.be = Object.assign(new S.Demo(), { demo: false }); A.be.fs.clear(); A.index = new S.Index(A.be.home); A.need = true; A.go("home"); status(); }
async function boot() {
  shell(); if (window.stowMac) return solo(window.stowMac); A.be = new S.Demo(); A.index = new S.Index(A.be.home); let desktop, late = false; const use = window.claude && claude.use ? claude.use("desktop").catch(() => null) : Promise.resolve(null);
  desktop = await Promise.race([use, new Promise((ok) => setTimeout(() => { late = true; ok(null); }, 2500))]);
  if (desktop && desktop.fs) return real(desktop); const b = banner(desktop); start(new S.Demo()); if (late) use.then((d) => { if (d && d.fs) real(d); else if (d && d.install) { b.remove(); banner(d); } });
}
S.boot = boot; boot();
})();
