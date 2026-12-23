/* Stow: starting up, reading files, and joining the screens to the actions. */
(() => {
const S = globalThis.Stow, { h, icon, btn, ib, toast } = S, $ = (i) => document.getElementById(i);
const NAV = [["home", "home", "Home"], ["files", "files", "Files"], ["find", "find", "Find"], ["sort", "sort", "Sort"], ["dups", "dups", "Duplicates"], ["clutter", "clutter", "Clutter"], ["space", "space", "Big files"], ["bin", "bin", "Bin"], ["history", "history", "History"], ["settings", "settings", "Settings"]];
const A = S.app = {
  be: null, index: new S.Index("/"), history: [], drives: [], images: new Map(), apps: null, disk: null, scan: { on: false, n: 0, rate: 0, guess: 0 }, dup: { on: false, done: false, groups: [], n: 0, total: 0, b: 0, bytes: 0, cloud: 0 }, marks: new Map(), hashes: new Map(), clutter: [], busy: null, q: "", sample: null, need: false, acts: [], jobs: new Set(), devs: new Map(), unread: [], stuck: false,
  binOpen: false, settings: { rules: [], pins: [], drives: [], recent: [], spare: [], ignore: [], projects: false, everywhere: false, cloud: true, grid: false, sort: "n", dir: 1, ids: {} },
  short(p) { const H = A.be.home; if (p === H) return "Home"; if (A.be.cloud && S.within(p, A.be.cloud)) return "iCloud Drive" + p.slice(A.be.cloud.length).replace(/\//g, " / "); if (S.within(p, H)) return p.slice(H.length + 1).replace(/\//g, " / "); return p === "/" ? "Your Mac" : p.replace(/^\/Volumes\//, "").replace(/^\//, "").replace(/\//g, " / "); },
  changed() { return A.keep(); },
  /* Saves your settings and History. If it can't, you're told, and nothing else is changed until it can. */
  async keep() {
    if (!A.be || !A.ready) return true;
    try { await A.be.save({ v: 1, settings: A.settings, history: A.history }); A.stuck = false; return true; }
    catch (e) { if (!A.stuck) toast(`Stow couldn't save its History. ${S.sayError(e)} It won't change any more files until it can.`, { bad: true, label: "Try again", fn: () => A.keep().then((ok) => ok && toast("Saved.")) }); A.stuck = true; return false; }
  },
  /* What you did last, since Stow was opened. Command-Z only ever looks here, so it can't reach back and undo something older. */
  did(x) { A.acts.push(x); if (A.acts.length > 60) A.acts.shift(); },
  opened(j) { A.jobs.add(j.id); }, closed(j) { A.jobs.delete(j.id); if (j.h && j.kind !== "undo") A.did({ h: j.h }); },
  async undoLast() {
    while (A.acts.length && A.acts.at(-1).h && A.acts.at(-1).h.undone) A.acts.pop(); const x = A.acts.at(-1), log = { label: "Open History", fn: () => A.go("history") };
    if (!x) return void toast(A.history.length ? "There's nothing to undo since Stow was opened. Older jobs are in History." : "There's nothing to undo yet.", A.history.length ? log : {});
    if (x.no) return void toast(x.no, x.go || {}); if (x.h.kind === "install") return void toast("Stow can't undo an install. The app is in Applications."); if (x.h.kind === "bin" && !A.binOpen) return void toast("The last thing you did was bin something. You can put it back from the Bin.", { label: "Open the Bin", fn: A.openBin }); return A.undo(x.h);
  },
  /* A folder was moved or renamed, so your pins, recent places and rules follow it */
  moved(from, to) {
    const f = (p) => (S.within(p, from) ? to + p.slice(from.length) : p), s = A.settings, H = A.be.home + "/"; let ch = false; for (const k of ["pins", "recent", "spare"]) { const n = s[k].map(f); if (n.some((p, i) => p !== s[k][i])) { s[k] = [...new Set(n)]; ch = true; } }
    for (const r of s.rules) { const n = f(H + r.to); if (n !== H + r.to && n.startsWith(H)) { r.to = n.slice(H.length); ch = true; } } if (A.cwd) A.cwd = f(A.cwd); if (A.sdir) A.sdir = f(A.sdir); if (A.sorting) A.sorting.dir = f(A.sorting.dir); for (const k of ["trail", "ahead"]) if (A[k]) A[k] = A[k].map(f); if (ch) A.keep();
  },
  /* ---- Drives. Each is known by its own number, because two can share a name ---- */
  vol: (p) => (/^\/Volumes\/[^/]+/.exec(p) || [""])[0],
  drive(p) { const v = A.vol(p); return v ? A.drives.find((d) => d.p === v) : null; },
  here(p) { const v = A.vol(p); if (!v) return true; const d = A.drive(p), want = A.settings.ids[v]; return !!d && (!want || !d.id || want === d.id); },
  know(p) { const d = A.drive(p); if (d && d.id) A.settings.ids[d.p] = d.id; },
  /* Can't be changed: a drive or disk image that's only for reading. Things there can be copied out. */
  locked(p) { const d = A.drive(p); return d && d.rw !== undefined ? !d.rw : A.images.has(A.vol(p)); },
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
  roots() { return [A.be.home, A.be.cloud && A.settings.cloud !== false && A.be.cloud, ...A.settings.drives.filter((p) => A.drives.some((d) => d.p === p) && A.here(p))].filter(Boolean); },
  async rescan() {
    if (A.stopScan) A.stopScan.abort(); const stop = (A.stopScan = new AbortController()), began = Date.now(), fresh = new S.Index(A.be.home), first = !A.index.size; if (first) A.index = fresh;
    A.scan = { on: true, n: 0, rate: 0, guess: A.index.size }; A.emit("scan"); let mark = performance.now(), seen = 0;
    clearInterval(A.nudge); A.scan.heard = Date.now(); A.nudge = setInterval(() => { if (!A.scan.on) return clearInterval(A.nudge); const quiet = Date.now() - A.scan.heard > 4000; if (quiet !== !!A.scan.quiet) { A.scan.quiet = quiet; A.emit("scan"); } }, 1000);
    try {
      const unread = await A.be.scan(A.roots(), (r) => { if (stop.signal.aborted) return; fresh.addAll(r); A.scan.n += r.length; A.scan.heard = Date.now(); const t = performance.now(); if (t - mark > 400) { A.scan.rate = (A.scan.n - seen) / (t - mark) * 1000; seen = A.scan.n; mark = t; } A.emit("scan"); }, stop.signal);
      A.unread = (unread || []).filter((d) => !A.vol(d) || A.here(d)); if (!first && A.unread.length) for (const r of A.index.all()) if (!fresh.get(r.p) && A.unread.some((d) => S.within(r.p, d))) fresh.add(r);      // couldn't be read isn't the same as gone
      for (const x of [...A.history].reverse()) if ((x.till || x.at) >= began) for (const i of x.items) if (x.kind === "bin") { if (!i.back && fresh.get(i.from)) fresh.remove(i.from); } else if (x.kind === "install" || x.kind === "copy" || i.kept) continue; else if (!x.undone && !i.un) { if (fresh.get(i.from)) fresh.move(i.from, i.to); } else if (fresh.get(i.to) && !fresh.get(i.from)) fresh.move(i.to, i.from);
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
    A.dup = { on: true, done: false, groups: [], n: c.files.length - todo.length, total: c.files.length, b: c.bytes - todo.reduce((t, r) => t + r.s, 0), bytes: c.bytes, cloud: c.cloud, odd: c.odd, elsewhere: c.elsewhere, looked: c.looked, bad: 0 }; A.emit("dups");
    try { await A.be.hash(todo, (r, x) => { if (x) A.hashes.set(A.hk(r), x); else A.dup.bad++; A.dup.n++; A.dup.b += r.s; A.emit("dups"); }, A.stopDup.signal); A.dup.done = !A.stopDup.signal.aborted; }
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
  /* One job at a time. If it takes more than a moment, a message shows how far it's got, with a Stop button that stays until it ends. */
  async work(busy, n, fn, verb = "Working") {
    if (A.working) { toast("Stow is still finishing the last job."); return null; } if (A.stuck && !await A.keep()) { toast("Nothing was changed, because Stow can't save its History just now.", { bad: true }); return null; }
    A.working = true; A.busy = busy; const stop = new AbortController(); let t = null, text = n > 1 ? `${verb} 1 of ${S.num(n)}` : verb, part = ""; const show = () => { if (t) t.firstChild.textContent = text + part; };
    const soon = setTimeout(() => { t = toast(text + part, { stay: true, label: "Stop", fn: () => { stop.abort(); text = "Stopping"; part = ""; show(); if (A.be.halt) for (const j of A.jobs) A.be.halt(j); } }); }, n > 25 ? 0 : 700); A.part = (v) => { if (stop.signal.aborted) return; part = v.total ? `, ${Math.min(99, Math.floor(100 * v.done / v.total))}%` : ""; show(); };
    try { return await fn((i, k) => { if (stop.signal.aborted) return; text = `${verb} ${S.num(Math.min(i + 1, k))} of ${S.num(k)}`; part = ""; show(); }, stop.signal); } finally { clearTimeout(soon); t && t.remove(); A.part = null; A.working = false; A.busy = null; A.disk = await A.be.disk().catch(() => A.disk); A.after(); }
  },
  /* If a name was taken, the file got a number. This says so. */
  renamed(done) { const x = done.filter((i) => S.basename(i.to) !== S.basename(i.from)); return !x.length ? "" : x.length === 1 ? `“${S.show(S.basename(x[0].from))}” is now “${S.show(S.basename(x[0].to))}”, because that name was taken.` : `${S.plural(x.length, "item")} got a number, because their names were taken. The new names are in History.`; },
  async doBin(items, label, busy) { const r = await A.work(busy || "clutter", items.length, (s, sig) => A.ops.bin(items, label, s, sig), "Binning"); if (!r) return; if (r.done.length) toast(`${r.stopped ? "Stopped. " : ""}${S.plural(r.done.length, "item")} in the Bin${r.bytes ? `, ${S.size(r.bytes)}` : ""}`, A.binOpen && r.entry ? { label: "Undo", fn: () => A.undo(r.entry) } : { label: "Open the Bin", fn: A.openBin }); if (r.failed.length) toast(A.why(r.failed), { bad: true }); return r; },
  async doMove(jobs, label, busy) {
    const r = await A.work(busy || "files", jobs.length, (s, sig) => A.ops.move(jobs, label, s, sig), "Moving"); if (!r) return; const across = r.done.some((i) => i.across && !i.kept), new_ = A.renamed(r.done);
    if (r.done.length) toast([r.stopped && "Stopped partway.", r.entry.label + (across || new_ ? "." : ""), new_, across && "It was copied and checked first. The original is in the Bin."].filter(Boolean).join(" "), { label: "Undo", fn: () => A.undo(r.entry) }); else if (r.stopped) toast("Stopped. Nothing was moved.");
    if (r.failed.length) toast(A.why(r.failed), { bad: true }); return r;
  },
  async bin(rs) {
    if (!rs.length) return; if (rs.some((r) => A.locked(r.p))) return void toast("That drive can only be read, so nothing on it can be binned.", { bad: true }); let n = 0, unsure = false; const one = rs.length === 1;
    for (const r of rs) if (r.t === "d") { if (A.be.inside) { const c = await A.be.inside(r.p).catch(() => ({ n: 0, bad: true })); n += c.n; unsure = unsure || c.bad; } else { for (const x of A.index.files()) if (S.within(x.p, r.p)) n++; unsure = true; } }
    const inside = !n && !unsure ? "" : unsure ? (n ? `At least ${S.plural(n, "file")} inside will go with ${one ? "it" : "them"}. Stow couldn't see everything.` : "Stow couldn't check what's inside, so look first if you're not sure.") : `${S.plural(n, "file")} inside will go with ${one ? "it" : "them"}, hidden ones included.`;
    if ((inside || rs.length > 10) && !await S.ask({ title: one ? `Move “${S.show(rs[0].n)}” to the Bin?` : `Move ${S.plural(rs.length, "item")} to the Bin?`, body: inside || "You can put them back while they're still in the Bin.", yes: "Move to Bin", danger: true })) return; await A.doBin(rs.map((r) => ({ p: r.p })));
  },
  used(d) { A.know(d); A.settings.recent = [d, ...A.settings.recent.filter((x) => x !== d)].slice(0, 8); A.keep(); },
  async moveTo(ps) { if (!ps.length) return; if (ps.some(A.locked)) return void toast("That drive can only be read, so things on it can be copied but not moved.", { bad: true }); const d = await A.pickFolder(ps.length === 1 ? `Move “${S.show(S.basename(ps[0]))}” to…` : `Move ${S.plural(ps.length, "item")} to…`); if (!d) return; A.used(d); await A.doMove(ps.map((from) => ({ from, dir: d })), `Moved ${ps.length === 1 ? `“${S.show(S.basename(ps[0]))}”` : S.plural(ps.length, "item")} to ${A.short(d)}`); },
  /* The whole name can be changed, ending included. A different ending is checked with you first, because another app may then open the file. */
  async rename(r) {
    const was = S.show(r.n), e = r.t === "d" ? "" : S.extOf(r.n); let sure = ""; if (A.locked(r.p)) return void toast("That drive can only be read, so names on it can't be changed.", { bad: true });
    const v = await S.prompt({ title: "Rename", value: was, stem: e ? was.length - e.length - 1 : was.length, yes: "Rename", check: async (t) => {
      t = t.trim(); const n = S.extOf(t); if (r.t === "k" && n !== e) return `This is an app or a document made of many parts, so it has to keep its .${e} ending.`; if (r.t === "d" && S.isPackage(t)) return `A folder ending in .${n} would stop being a folder, so choose another name.`;
      if (r.t === "f" && n !== e && sure !== t) { sure = t; return e && n ? `This changes the ending from .${e} to .${n}, so a different app may open it. Choose Rename again if that's what you want.` : n ? `This gives it the ending .${n}. Choose Rename again if that's what you want.` : `Without .${e} your Mac may not know how to open it. Choose Rename again if that's what you want.`; }
      try { await A.ops.rename(r.p, t === was ? was : t); return ""; } catch (x) { return S.sayError(x); }
    } }); if (v != null) A.after();
  },
  async newFolder(dir) { let p; await S.prompt({ title: "New folder", note: "Inside " + A.short(dir), yes: "Make it", check: async (t) => { try { p = await A.ops.folder(dir, t); return ""; } catch (x) { return x.message; } } }); if (p) { A.did({ no: `The last thing you did was make the folder “${S.show(S.basename(p))}”. If you don't want it, move it to the Bin.` }); A.emit("files"); } },
  async open(r) { if (r.t === "d" || (A.be.own && r.t === "k" && S.INSIDE.includes(S.extOf(r.n)))) return A.at === "files" ? A.view.openDir(r.p) : A.go("files", { dir: r.p }); if (A.be.own && r.t === "f" && S.isPacked(r.n)) return A.unpack(r.p); if (A.be.own && r.t === "f" && S.isImage(r.n)) return A.mount(r.p); try { if (A.be.own && r.t === "l") await A.follow(r); else await A.be.open(r.p); } catch (e) { toast(S.sayError(e), { bad: true }); } },
  /* Several at once: files open, each in its own app. Folders, zips and disk images each need Stow's attention, so those wait to be opened one at a time. */
  async openAll(rs) {
    if (rs.length < 2) return rs[0] && A.open(rs[0]); const fs = rs.filter((r) => r.t !== "d" && !(r.t === "f" && (S.isPacked(r.n) || S.isImage(r.n)))), rest = rs.length - fs.length; if (fs.length > 10 && !await S.ask({ title: `Open ${S.num(fs.length)} files?`, body: "Each one opens in its own app.", yes: "Open them" })) return;
    const bad = []; for (const r of fs) try { if (A.be.own && r.t === "l") await A.follow(r); else await A.be.open(r.p); } catch (e) { bad.push({ p: r.p, why: S.sayError(e) }); }
    if (bad.length) toast(bad.length === 1 ? `“${S.basename(bad[0].p)}” didn't open. ${bad[0].why}` : `${S.plural(bad.length, "file")} didn't open. ${bad[0].why}`, { bad: true }); if (rest) toast(`${S.plural(rest, "folder, zip or disk image", "folders, zips or disk images")} left. Open ${rest === 1 ? "it on its own" : "those one at a time"}.`);
  },
  look(r) { if (!r) return; Promise.resolve(A.be.look(r.p)).catch((e) => toast(S.sayError(e), { bad: true })); },
  reveal(r) { Promise.resolve(A.be.reveal(r.p)).catch((e) => toast(S.sayError(e), { bad: true })); },
  openBin() { if (A.be.own) return A.go("bin"); Promise.resolve(A.be.openBin()).catch((e) => toast(S.sayError(e), { bad: true })); },
  async undo(x) { const r = await A.work("files", x.items.length, () => A.ops.undo(x), "Undoing"); if (!r) return; if (r.locked) return A.go("bin"); if (x.kind === "bin" && r.done.length) A.readIn([...new Set(r.done.map((i) => S.dirname(i.back)))]); if (r.done.length) toast(x.kind === "copy" ? `Undone: ${S.plural(r.done.length, "copy", "copies")} moved to the Bin` : `Undone: ${S.plural(r.done.length, "item")} put back`); if (r.failed.length) toast(A.why(r.failed), { bad: true }); if (A.at === "history" || A.at === "bin") A.view.enter(); },
  fileMenu(x, y, rs) {
    const one = rs.length === 1 && rs[0], own = A.be.own, ps = rs.map((r) => r.p), free = rs.some((r) => !S.mayTouch(r.p, A.be.home) && !A.locked(r.p)); if (!rs.length) return A.at === "files" && !S.mayTouch(A.cwd, A.be.home, true) && !A.locked(A.cwd) && S.menu(x, y, [{ icon: "folderplus", label: "New folder", fn: () => A.newFolder(A.cwd) }]);
    const packed = one && one.t === "f" && S.isPacked(one.n);
    S.menu(x, y, [{ icon: own && packed ? "unpack" : "open", label: one ? (own && packed ? "Unpack" : "Open") : `Open ${S.num(rs.length)}`, fn: () => A.openAll(rs) }, own && one && S.isApp(one) && one.d !== "/Applications" && { icon: "install", label: "Move to Applications", fn: () => A.install(one.p) }, one && { icon: "eye", label: "Quick look", key: "Space", fn: () => A.look(one) }, one && A.at !== "files" && { icon: "files", label: "Go to its folder", fn: () => A.go("files", { dir: one.d, show: one.p }) }, one && { icon: "drive", label: "Show in Finder", fn: () => A.reveal(one) }, own && "-", own && { icon: "airdrop", label: "AirDrop…", fn: () => A.airdrop(ps) }, own && { icon: "share", label: "Share…", fn: () => A.share(ps, x, y) }, (free || own) && "-", free && { icon: "move", label: "Move to…", fn: () => A.moveTo(ps) }, own && { icon: "copy", label: "Copy to…", fn: () => A.copyTo(ps) }, one && free && { icon: "rename", label: "Rename", key: "Return", fn: () => A.rename(one) }, one && one.t === "d" && { icon: "pin", label: "Pin to the side", fn: () => { if (!A.settings.pins.includes(one.p)) A.settings.pins.push(one.p); A.know(one.p); A.keep(); A.emit("files"); } }, free && "-", free && { icon: "bin", label: "Move to Bin", key: "⌘⌫", bad: true, fn: () => A.bin(rs) }]);
  },
  /* ---- Dragging ---- */
  /* A drag ends when macOS says so, or when the mouse is next seen moving on its own. The second one matters if the row you picked up has scrolled away, because macOS then has nothing to tell. */
  startDrag(ps, over) {
    if (A.endDrag) A.endDrag(); const began = Date.now(); A.drag = ps; const off = (e) => { if (e && /^(mouse|pointer)/.test(e.type) && Date.now() - began < 120) return; if (A.drag === ps) A.drag = null; A.endDrag = null; for (const k of ["dragend", "mousemove", "pointerdown", "keyup"]) removeEventListener(k, off, true); over && over(); }; for (const k of ["dragend", "mousemove", "pointerdown", "keyup"]) addEventListener(k, off, true); A.endDrag = off; A.onDrives(ps);
  },
  /* Which drive each place is on. It's asked for as you drag, and until the answer comes the address decides. */
  async onDrives(ps) { const l = ps.filter((p) => !A.devs.has(p)); if (!l.length || !A.be.where) return; l.forEach((p) => A.devs.set(p, undefined)); const v = await A.be.where(l).catch(() => []); l.forEach((p, i) => A.devs.set(p, v[i] ? v[i].dev : undefined)); clearTimeout(A.devSoon); A.devSoon = setTimeout(() => A.devs.clear(), 20000); },
  /* As in Finder: on the same drive a drag moves, to another drive it copies. Hold Option to copy, or Command to move. */
  dragDoes(e, ps, to) { if (ps.some(A.locked)) return "copy"; if (e.altKey) return A.be.own ? "copy" : "move"; if (e.metaKey) return "move"; const t = A.devs.get(to); return ps.every((p) => { const d = A.devs.get(p); return d !== undefined && t !== undefined ? d === t : A.vol(p) === A.vol(to); }) || !A.be.own ? "move" : "copy"; },
  dropOn(el, find) {
    let lit = null; const off = () => { if (lit) { lit.classList.remove("drop"); lit.removeAttribute("data-do"); } lit = null; };
    el.addEventListener("dragover", (e) => {
      if (!A.drag) return; const t = find(e); off(); if (!t) return; if (t.air) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = "copy"; lit = t.el; lit.classList.add("drop"); lit.dataset.do = "Send"; return; }
      A.onDrives([t.p]); const does = A.dragDoes(e, A.drag, t.p); if ((does === "move" && A.drag.every((p) => S.dirname(p) === t.p)) || S.mayTouch(t.p, A.be.home, true) || A.locked(t.p) || A.drag.some((p) => S.within(t.p, p))) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = does; lit = t.el; lit.classList.add("drop"); lit.dataset.do = does === "copy" ? "Copy" : "Move";
    });
    el.addEventListener("dragleave", off); el.addEventListener("drop", (e) => {
      if (!A.drag) return; const t = find(e); off(); if (!t) return; e.preventDefault(); e.stopPropagation(); const ps = A.drag, k = { altKey: e.altKey, metaKey: e.metaKey }; if (A.endDrag) A.endDrag(); A.drag = null; if (t.air) return void A.airdrop(ps);
      const act = () => { const does = A.dragDoes(k, ps, t.p); if (S.mayTouch(t.p, A.be.home, true) || A.locked(t.p) || (does === "move" && ps.every((p) => S.dirname(p) === t.p))) return; if (does === "copy") return void A.copyTo(ps, t.p); A.used(t.p); A.doMove(ps.map((from) => ({ from, dir: t.p })), `Moved ${ps.length === 1 ? `“${S.show(S.basename(ps[0]))}”` : S.plural(ps.length, "item")} to ${A.short(t.p)}`); };
      if (!A.be.where || [...ps, t.p].every((p) => A.devs.get(p) !== undefined)) act(); else { A.devs.clear(); A.onDrives([...ps, t.p]).then(act); }
    });
  },
  /* Type a few letters of a folder's name, press Return */
  async pickFolder(title, { fresh = true, homeOnly = false } = {}) {
    const x = await S.dialog((close) => {
      const i = h("input", { type: "text", placeholder: "Type a folder's name", "aria-label": "Folder", autocomplete: "off", spellcheck: "false" }), list = h("div.pick", { role: "listbox" }); let rows = [], at = 0; const H = A.be.home;
      const draw = () => {
        const t = i.value.trim(), q = S.bare(t), ok = (p) => p !== H && !S.mayTouch(p, H, true) && A.here(p) && !A.locked(p) && (!homeOnly || (S.within(p, H) && S.fold(p.slice(H.length + 1).split("/")[0]) !== "library")), drives = homeOnly ? [] : A.drives.map((d) => d.p).filter((p) => !t || S.bare(S.basename(p)).includes(q)), mine = A.settings.pins.filter((p) => !t || S.bare(S.basename(p)).includes(q));
        let ps = t ? [...drives, ...mine, ...S.findFolders(A.index, t).map((r) => r.p)] : [...A.settings.recent, ...A.settings.pins, ...["Documents", "Desktop", "Downloads", "Pictures", "Movies", "Music"].map((n) => H + "/" + n), ...drives, ...S.findFolders(A.index, "", 30).map((r) => r.p)];
        ps = [...new Set(ps)].filter(ok).slice(0, 40); rows = ps.map((p) => ({ p })); if (t && fresh) { const rel = S.cleanRel(t); if (rel) { const top = A.index.canon(H + "/" + rel.split("/")[0]), p = A.index.canon(H + "/" + (rel.includes("/") && A.index.get(top) ? rel : "Documents/" + rel)); if (!S.mayTouch(p, H, true) && !A.index.get(p)) rows.push({ p, make: true }); } }
        const where = (r) => { const v = A.vol(r.p); return r.make ? `New folder in ${A.short(S.dirname(r.p))}, on your Mac` : r.p === v ? "A drive, at /Volumes" : v ? `On the drive “${S.basename(v)}”` : A.short(S.dirname(r.p)); };
        at = Math.min(at, Math.max(0, rows.length - 1)); list.replaceChildren(...rows.map((r, j) => h("button", { type: "button", role: "option", "aria-selected": String(j === at), class: j === at ? "on" : "", onclick: () => close(r) }, icon(r.make ? "folderplus" : r.p === A.vol(r.p) ? "drive" : "files", 18), h("span", h("b", S.show(S.basename(r.p))), h("small", where(r))))), !rows.length && h("p.note", "No folder like that.") || ""); const on = list.children[at]; on && on.scrollIntoView && on.scrollIntoView({ block: "nearest" });
      };
      i.addEventListener("input", () => { at = 0; draw(); }); i.addEventListener("keydown", (e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = Math.max(0, Math.min(rows.length - 1, at + (e.key === "ArrowDown" ? 1 : -1))); draw(); } else if (e.key === "Enter") { e.preventDefault(); if (rows[at] && !e.repeat) close(rows[at]); } });
      draw(); return h("div.dlg-in", h("h2", title), i, list, h("div.dlg-row", btn("Cancel", null, () => close(null))));
    });
    if (!x) return null; const p = x.p; if (x.make || A.be.demo || !A.be.exists) return p; if (!A.here(p)) { toast("That drive isn't connected any more.", { bad: true }); return null; }
    if (await A.be.exists(p).catch(() => true)) return p; if (A.vol(p) === p) { toast("That drive isn't connected any more.", { bad: true }); return null; }      // it was there when Stow last looked, so ask before making it again
    return await S.ask({ title: `“${S.show(S.basename(p))}” isn't there any more`, body: "It may have been moved, renamed or binned outside Stow. Make a new folder with that name?", yes: "Make it again" }) ? p : null;
  },
  /* ---- AirDrop and sharing. macOS's own windows do the sending, and nothing goes until you choose who to send it to ---- */
  async airdrop(ps) {
    if (!ps || !ps.length) return void A.airHelp(); const what = ps.length === 1 ? `“${S.show(S.basename(ps[0]))}”` : S.plural(ps.length, "item"); if (A.airing) toast("Opening AirDrop again."); A.airing = true;
    try { const r = await A.be.airdrop(ps); if (r === "sent") toast(`Sent ${what} with AirDrop`); else if (r === "off") toast("AirDrop isn't ready. Check that Wi-Fi and Bluetooth are both on.", { label: "Try the Share menu", fn: () => A.share(ps) }); else if (r === "failed") toast(`AirDrop didn't send ${what}. Check the other device is unlocked and nearby, then try again.`, { bad: true, label: "Try again", fn: () => A.airdrop(ps) }); }
    catch (e) { toast(S.sayError(e), { bad: true, label: "Try the Share menu", fn: () => A.share(ps) }); } finally { A.airing = false; }
  },
  async share(ps, x, y) { try { await A.be.share(ps, x, y); } catch (e) { toast(S.sayError(e), { bad: true }); } },
  airHelp() {
    S.dialog((close) => h("div.dlg-in", h("h2", "AirDrop"), h("p", "Drag files onto AirDrop at the side, or choose some and press AirDrop. macOS then shows who's nearby, and nothing is sent until you pick someone."), h("p", "Files other people send you usually land in Downloads. To let someone find this Mac, open macOS's own AirDrop window, which belongs to Finder."), h("div.dlg-row", btn("Open the AirDrop window", null, () => { close(); Promise.resolve(A.be.airWindow()).catch((e) => toast(S.sayError(e), { bad: true })); }), btn("Done", null, () => close(), "go"))));
  },
  async allow() { try { const r = await A.desktop.permissions.request(["full-access"]); if (r["full-access"] === "granted") return start(new S.Mac(A.desktop)); if (r["full-access"] === "denied") { toast("Stow can't see your files yet. Turn on its access to carry on.", { label: "Open permissions", fn: () => A.desktop.permissions.manage().then(A.allow, () => {}), bad: true }); } else toast("Claude can't give Stow access right now. Check you're signed in to the Claude app, then try again.", { bad: true }); } catch (e) { toast(S.sayError(e), { bad: true }); } },
};
/* If Stow was stopped partway through a job, what it had already done is added to History, so it can still be seen and undone */
A.recover = async () => {
  const jobs = A.be.left ? await A.be.left() : []; if (!jobs.length) return; let n = 0;
  for (const j of jobs) {
    if (j.kind !== "bin") { const b = j.items.filter((i) => !i.to); if (b.length) { j.items = j.items.filter((i) => i.to); n += b.length; A.history.push({ id: j.job + "b", at: j.at, kind: "bin", label: `Moved ${S.plural(b.length, "item")} to the Bin, before Stow stopped`, items: b }); } }
    const have = A.history.find((h) => h.id === j.job), key = (i) => i.from + "|" + (i.to || ""); if (have) { const k = new Set(have.items.map(key)), more = j.items.filter((i) => !k.has(key(i))); have.items.push(...more); n += more.length; }
    else if (j.items.length) { n += j.items.length; A.history.push({ id: j.job, at: j.at, kind: j.kind === "undo" ? "move" : j.kind, label: `${j.kind === "undo" ? "Part of an undo" : j.label || "A job"}, before Stow stopped`, items: j.items }); }
    if (j.copied.length && !have) { n += j.copied.length; A.history.push({ id: j.job + "c", at: j.at, kind: "copy", label: `Copied ${S.plural(j.copied.length, "item")}, before Stow stopped`, items: j.copied }); }
  }
  A.history.sort((a, b) => b.at - a.at); if (await A.keep()) for (const j of jobs) await A.be.finish(j.job); if (n) toast("Stow was stopped partway through a job last time. What it had done is in History.", { label: "Open History", fn: () => A.go("history") });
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
    const k = S.keys(e), inp = /^(INPUT|TEXTAREA)$/.test(e.target.tagName); if (document.querySelector("dialog[open]")) return;
    if (!$("menu").hidden && e.key === "Escape") { $("menu").hidden = true; return; } if (!inp && A.view && A.view.key && A.view.key(e)) return; const go = (f) => { e.preventDefault(); if (!e.repeat) f(); };      // holding a key down never repeats anything that changes a file
    if (k === "cmd+f") { e.preventDefault(); q.focus(); q.select(); } else if (k === "cmd+z" && !inp) go(() => A.undoLast()); else if (/^cmd\+[1-8]$/.test(k)) go(() => A.go(NAV[e.key - 1][0])); else if (k === "cmd+,") go(() => A.go("settings")); else if (k === "cmd+shift+n" && A.at === "files") go(() => A.newFolder(A.cwd)); else if (k === "cmd+shift+m" && A.cur && A.cur.seen) go(() => A.moveTo(A.cur.chosen().map((r) => r.p))); else if (k === "escape" && A.at !== "home" && !inp) A.go("home"); else if (k === "escape" && inp) e.target.blur();
  });
  addEventListener("focus", () => { if (A.ready && A.at === "files") A.emit("files"); if (A.ready && !A.be.demo && !A.scan.on && !A.working && Date.now() - (A.fresh || 0) > (A.live ? 36e5 : 9e5)) A.rescan(); });
}
/* Saved settings are checked piece by piece, so a damaged file can't stop Stow opening */
function tidy(o) {
  const T = (v) => typeof v === "string", s = (o && typeof o.settings === "object" && o.settings) || {}, list = (v, ok) => (Array.isArray(v) ? v.filter(ok) : []);
  for (const k of ["pins", "drives", "recent", "spare", "ignore"]) A.settings[k] = list(s[k], T); A.settings.rules = list(s.rules, (r) => r && T(r.has) && T(r.to) && S.cleanRel(r.to) === r.to);
  for (const k of ["projects", "everywhere", "cloud", "grid"]) if (typeof s[k] === "boolean") A.settings[k] = s[k]; if (["n", "m", "s", "k"].includes(s.sort)) A.settings.sort = s.sort; A.settings.dir = s.dir === -1 ? -1 : 1; A.settings.ids = {}; if (s.ids && typeof s.ids === "object") for (const [k, v] of Object.entries(s.ids)) if (k.startsWith("/Volumes/") && T(v)) A.settings.ids[k] = v;
  A.history = list(o && o.history, (h) => h && T(h.id) && T(h.kind) && T(h.label) && Number.isFinite(h.at) && Array.isArray(h.items) && h.items.every((i) => i && T(i.from) && (h.kind === "bin" || T(i.to))));
}
async function start(be) {
  A.ready = false; if (A.stopScan) A.stopScan.abort(); A.be = be; A.need = false; A.index = new S.Index(be.home || "/"); A.dup = { ...A.dup, on: false, done: false, groups: [] }; A.hashes.clear(); A.marks.clear(); A.clutter = []; A.history = []; A.cwd = ""; A.sdir = ""; A.sorting = null; A.trail = []; A.ahead = []; A.acts = []; A.jobs.clear(); A.devs.clear(); A.stuck = false; A.unread = []; A.wet = new Set(); A.images.clear(); A.heardFrom = null; A.live = false;
  try { await be.start(); } catch (e) { toast("Stow couldn't start: " + S.sayError(e), { bad: true }); throw e; }
  A.index = new S.Index(be.home); tidy(await be.load());
  A.ready = true; await A.recover().catch(() => {}); A.drives = await be.drives().catch(() => []); A.disk = await be.disk().catch(() => null); A.go("home");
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
  A.desktop = mac; A.solo = true; document.documentElement.classList.add("is-app"); mac.on("live", (v) => A.heard(v)); mac.on("came", () => A.arrive()); mac.on("job", (v) => A.part && A.part(v));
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
