/* Stow: what it does on its own, without Finder. Unpacking, disk images, installing apps, the Bin, and keeping up as files change. */
(() => {
const S = globalThis.Stow, { toast } = S, pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const PACKED = "zip tar tgz tbz tbz2 txz taz gz bz2 xz zst 7z rar cpio cbz cbr".split(" "), IMAGES = ["dmg", "iso"], INSIDE = "framework bundle plugin component vst vst3 kext lrdata".split(" ");
const isPacked = (n) => PACKED.includes(S.extOf(n)), isImage = (n) => IMAGES.includes(S.extOf(n)), isApp = (r) => r.t === "k" && S.extOf(r.n) === "app";
Object.assign(S, { isPacked, isImage, isApp, INSIDE });
const APPS = "/Applications", macOpens = (A, id, p) => ({ label: "Let macOS open it", fn: () => A.be.openIn(id, p).catch((e) => toast(S.sayError(e), { bad: true })), bad: true });

S.own = (A) => ({
  /* ---- Unpacking ---- */
  async unpack(p) {
    const n = S.basename(p), dir = S.dirname(p); let pass = "";
    for (;;) {
      const stop = new AbortController(), t = toast(`Unpacking “${n}”`, { label: "Stop", fn: () => stop.abort(), stay: true });
      try {
        const r = await A.be.unpack(p, pass, stop.signal), name = S.basename(r.to), at = S.dirname(r.to); t.remove(); A.did({ no: `The last thing you did was unpack “${n}”. If you don't want “${name}”, move it to the Bin.` }); await A.readIn([at]);
        if (A.at === "files" && A.cwd === at) A.go("files", { dir: at, show: r.to });
        toast(`Unpacked “${name}”${at === dir ? "" : " into " + A.short(at)}`, r.folder ? { label: "Open it", fn: () => A.go("files", { dir: r.to }) } : { label: "Show it", fn: () => A.go("files", { dir: at, show: r.to }) }); return r.to;
      } catch (e) {
        t.remove(); const m = e.message; if (/^STOPPED/.test(m)) return void toast("Stopped. Nothing was unpacked.");
        if (/^PASSWORD/.test(m)) { pass = await S.prompt({ title: `Password for “${n}”`, note: S.sayError(e), yes: "Unpack", label: "Password", secret: true, check: (v) => (v ? "" : "Type the password.") }); if (pass) continue; return; }
        return void toast(`“${n}” wasn't unpacked. ${S.sayError(e)}`, /^FALLBACK/.test(m) ? macOpens(A, "com.apple.archiveutility", p) : { bad: true });
      }
    }
  },
  /* ---- Copying ---- */
  /* Each copy is made out of sight, checked against the original, then moved into place under a name nobody has */
  async copyTo(ps, dir) {
    if (!ps.length) return; const one = ps.length === 1, what = one ? `“${S.show(S.basename(ps[0]))}”` : S.plural(ps.length, "item"), d = dir || await A.pickFolder(`Copy ${what} to…`); if (!d) return; A.used(d);
    const r = await A.work("files", ps.length, async (step, sig) => {
      const done = [], failed = [], job = await A.ops.open("copy", `Copied ${what} to ${A.short(d)}`); let stopped = false;
      for (const [i, p] of ps.entries()) { if (sig.aborted) { stopped = true; break; } try { const x = await A.be.copyOne(p, d, job.id), it = { from: p, to: x.to, ...(x.id ? { id: x.id } : {}) }; done.push(it); A.ops.add(job, it); } catch (e) { if (/^STOPPED/.test(e.message)) { stopped = true; break; } failed.push({ p, why: S.sayError(e) }); } step(i + 1, ps.length); }
      return { done, failed, stopped, entry: await A.ops.close(job, done.length === ps.length ? "" : `Copied ${S.plural(done.length, "item")} to ${A.short(d)}`) };
    }, "Copying"); if (!r) return; await A.readIn([d]);
    if (r.done.length) toast([r.stopped && "Stopped partway.", `${r.entry.label}.`, A.renamed(r.done)].filter(Boolean).join(" "), { label: "Show it", fn: () => A.go("files", { dir: d, show: r.done.map((x) => x.to) }) }); else if (r.stopped) toast("Stopped. Nothing was copied."); if (r.failed.length) toast(r.failed.length === 1 ? `“${S.show(S.basename(r.failed[0].p))}” wasn't copied. ${r.failed[0].why}` : `${S.plural(r.failed.length, "item")} weren't copied. ${r.failed[0].why}`, { bad: true }); return r;
  },
  /* Is this inside an open disk image? Things there can be copied out but not changed. */
  inImage(p) { const v = /^\/Volumes\/[^/]+/.exec(p); return !!v && A.images.has(v[0]); },
  /* ---- Disk images and drives ---- */
  async mount(p) {
    const n = S.basename(p), t = toast(`Opening “${n}”`, { stay: true });
    try { const r = await A.be.mount(p); t.remove(); A.drives = await A.be.drives(); A.images.set(r.dir, p); A.go("files", { dir: r.dir }); return r.dir; }
    catch (e) { t.remove(); toast(`“${n}” didn't open. ${S.sayError(e)}`, /^FALLBACK/.test(e.message) ? macOpens(A, "com.apple.DiskImageMounter", p) : { bad: true }); }
  },
  async eject(dir, quiet) {
    if (A.at === "files" && S.within(A.cwd, dir)) { A.trail = (A.trail || []).filter((p) => !S.within(p, dir)); A.go("files", { dir: A.images.has(dir) ? S.dirname(A.images.get(dir)) : A.be.home }); await pause(150); }
    try { await A.be.eject(dir); A.images.delete(dir); if (!quiet) toast(`Ejected “${S.basename(dir)}”`); return true; } catch (e) { toast(S.sayError(e), { bad: true }); return false; } finally { A.drives = await A.be.drives().catch(() => A.drives); A.emit("files"); }
  },
  async install(p) {
    if (A.working) return void toast("Stow is still finishing the last job."); const n = S.stemOf(S.basename(p)); let t = toast(`Installing “${n}”`, { stay: true }), r;
    try {
      if (A.stuck && !await A.keep()) return; A.working = true; r = await A.be.install(p, "");
      for (let again = false; r.exists; again = true) { t.remove(); const same = r.have && r.have === r.next; if (!await S.ask({ title: `Replace “${n}”?`, body: [r.have && r.next ? (same ? `You already have this version, ${r.have}.` : `You have version ${r.have}. This one is version ${r.next}.`) : "You already have an app with that name.", "The one you have goes to the Bin once the new one is in place."].concat(again ? ["The app in Applications changed while Stow was working, so it's asking you again."] : []), yes: "Replace" })) return; t = toast(`Installing “${n}”`, { stay: true }); r = await A.be.install(p, r.id); }
      A.did({ h: A.ops.record("install", `Installed “${n}”`, [{ from: p, to: r.to }]) }); if (r.kept) toast(`The app you had before couldn't go to the Bin, so it's in ${A.short(S.dirname(r.kept))}.`);
    } catch (e) { return void toast(S.sayError(e), /App Management/.test(e.message) ? { label: "Open settings", fn: () => A.be.pane("apps"), bad: true } : { bad: true }); } finally { t.remove(); A.working = false; }
    if (r.self) { toast("Stow is updated. Reopening it now."); setTimeout(() => A.be.reopen(), 1500); return r; }
    A.apps = await A.be.apps().catch(() => A.apps); if (!r.dir) await A.readIn([S.dirname(p)]); A.recheck();
    if (r.image && await S.ask({ title: `“${n}” is installed`, body: "It's in Applications, so its installer isn't needed any more. Eject the disk image and move the installer to the Bin?", yes: "Tidy up", no: "Leave them" })) { if (await A.eject(r.dir, true) && !S.mayTouch(r.image, A.be.home)) await A.doBin([{ p: r.image }], `Binned the installer for “${n}”`, "clutter"); }
    toast(`“${n}” is in Applications`, { label: "Open it", fn: () => A.be.open(r.to).catch((e) => toast(S.sayError(e), { bad: true })) }); return r;
  },

  /* ---- Keeping up with changes ---- */
  /* Compares what a folder holds now with Stow's list, and puts the list right. Gives back folders that are new and still need reading. */
  /* names: what each folder holds, read a second way. Something only counts as gone if both ways agree; null means the folder couldn't be read, so nothing is taken off the list. */
  diff(found, whole = new Set(), names = null) {
    const ix = A.index, kids = ix.children(), gone = [], adds = [], fresh = [], packs = []; let ch = false;
    for (const [dir, rows] of found) {
      const now = new Map(); for (const r of rows) { if (r.n === ".git" && !ix.projects.has(dir)) { ix.mark(dir); ch = true; } if (!r.n.startsWith(".") && r.n !== "Icon\r" && r.p !== A.be.home + "/Library") now.set(r.p, r); }
      const sure = names ? names.get(dir) : undefined; if (sure !== null) for (const o of kids.get(dir) || []) if (!now.has(o.p) && !(sure && sure.has(o.n))) gone.push(o.p);
      for (const r of now.values()) { const o = ix.get(r.p); if (!o || o.t !== r.t || (r.t === "d" && (whole.has(r.p) || (o.ino && r.ino && o.ino !== r.ino)))) {      // a folder that was swapped for another of the same name is read afresh
          if (o) gone.push(o.p); adds.push(r); if (r.t === "d") fresh.push(r.p); else if (r.t === "k") packs.push(r.p); } else if (o.m !== r.m || o.ino !== r.ino || (r.t === "f" && o.s !== r.s) || o.cloud !== r.cloud) { if (r.t === "d") { o.m = r.m; o.ino = r.ino; } else { adds.push(r.t === "k" ? { ...r, s: o.s } : r); if (r.t === "k") packs.push(r.p); } } }
    }
    if (gone.length) { ix.drop(gone); ch = true; } if (adds.length) { this.addKnown(ix, adds.sort((a, b) => a.p.length - b.p.length)); ch = true; } if (ch) ix.version++; const F = new Set(fresh.filter((p) => ix.get(p))), inside = (p) => { for (let d = S.dirname(p); d.length > 1; d = S.dirname(d)) if (F.has(d)) return true; return false; }; return { ch, fresh: [...F].filter((p) => !inside(p)), packs };
  },
  /* Folders are read one after another, so one can be moved away between its own reading and its parent's. Something is only listed if the folder it's in is listed too. */
  addKnown(ix, rows) { const roots = new Set(A.roots()); for (const r of rows) if (ix.get(r.d) || roots.has(r.d)) ix.add(r); ix.version++; },
  /* Reads folders that have changed. Waits its turn while Stow is reading everything or moving files. */
  readIn(dirs, whole = []) {
    A.wet = A.wet || new Set(); dirs.forEach((d) => A.wet.add(d)); A.whole = A.whole || new Set(); whole.forEach((d) => A.whole.add(d)); if (A.drying) return A.drying; if (!A.wet.size) return Promise.resolve();
    return A.drying = (async () => {
      await null;      // so "finished" can never be marked before "started"
      try {
        while (A.wet.size) {
          while (A.scan.on || A.working || A.drag) await pause(200);
          const roots = new Set(A.roots()), known = (d) => roots.has(d) || A.index.get(d), batch = new Set(); for (let d of [...A.wet].slice(0, 100)) { A.wet.delete(d); while (d.length > 1 && !known(d)) d = S.dirname(d); if (d.length > 1) batch.add(d); } if (!batch.size) continue;
          const ix = A.index, found = await A.be.listMany([...batch]), lost = [], names = new Map();
          for (const d of batch) { const n = A.be.names ? await A.be.names(d).catch(() => null) : null; if (!found.get(d)) { if (await A.be.exists(d).catch(() => true)) found.set(d, []); else if (!roots.has(d) && (!A.vol || !A.vol(d) || A.here(d))) { lost.push(d); continue; } } names.set(d, n); }
          if (A.scan.on || A.working || ix !== A.index) { batch.forEach((d) => A.wet.add(d)); continue; }      // something else changed the list meanwhile, so look again
          const mine = new Set([...A.whole].filter((p) => found.has(S.dirname(p)))); mine.forEach((p) => A.whole.delete(p)); if (!A.wet.size) A.whole.clear(); const r = A.diff(found, mine, names); if (lost.length) { ix.drop(lost); r.ch = true; }
          if (r.fresh.length) await A.be.scanPart(r.fresh, (x) => { if (ix === A.index) A.addKnown(ix, x.filter((y) => !ix.get(y.p))); });
          if (r.packs.length) A.be.sizes(r.packs).then((m) => { for (const [p, s] of m) { const x = A.index.get(p); if (x) x.s = s; } A.index.version++; A.emit("scan"); }).catch(() => {});
          if (r.ch) { A.regroup(); A.soon(); A.emit("files"); }
        }
      } catch (e) { console.warn("Stow couldn't read a change: " + e.message); } finally { A.drying = null; }
    })();
  },
  async heard({ dirs, whole = [], all, drives }) {
    if (!A.ready || A.need) return;
    if (drives) {
      const tag = (d) => d.p + "|" + (d.id || ""), was = A.drives, now = await A.be.drives().catch(() => was); A.drives = now; const had = new Set(was.map(tag)), has = new Set(now.map(tag)), gone = was.filter((d) => !has.has(tag(d))).map((d) => d.p), came = now.filter((d) => !had.has(tag(d)));
      if (gone.length) { A.index.drop(gone); for (const p of gone) A.images.delete(p); A.heardFrom = null; const v = /^\/Volumes\/[^/]+/.exec(A.cwd || ""); if (v && gone.includes(v[0])) { A.trail = (A.trail || []).filter((p) => !S.within(p, v[0])); A.ahead = []; if (A.at === "files") A.go("files", { dir: A.be.home }); else A.cwd = ""; } if (A.regroup && A.settings) { A.regroup(); A.soon(); } }      // what was on it can't be acted on until it's back and has been read again
      if (gone.length || came.length) { if (A.settings && A.settings.drives.some((p) => came.some((d) => d.p === p) && A.here(p))) A.rescan(); else if (A.settings) A.listen(); A.emit("files"); }
    }
    if (all) { clearTimeout(A.allSoon); A.allSoon = setTimeout(() => { if (!A.scan.on && !A.working) A.rescan(); else A.heard({ dirs: [], all: true }); }, Math.max(1500, 30000 - (Date.now() - (A.fresh || 0)))); return; }
    if (dirs.length) A.readIn(dirs, whole);
  },
  /* Watching starts once everything has been read, and again if you add or remove a drive or iCloud */
  async listen() { const more = A.roots().filter((p) => p !== A.be.home), key = more.join("\n"); if (!A.be.own || A.heardFrom === key) return; A.heardFrom = key; A.live = await A.be.watch(more).catch(() => 0) > 0; },

  /* ---- Folders and files other apps ask to see ---- */
  async arrive() {
    if (!A.ready || A.need || !A.be.own) return; const all = await A.be.came(), xs = all.filter((x) => !x.gone); if (!all.length) return; if (!xs.length) return void toast("That isn't there any more.", { bad: true });
    const f = xs[0], n = S.basename(f.p); if (f.dir && !S.isPackage(n)) return A.go("files", { dir: f.p }); const dir = S.dirname(f.p); A.go("files", { dir, show: xs.map((x) => x.p).filter((p) => S.dirname(p) === dir) });
    if (xs.length === 1 && isPacked(n)) toast(`“${n}” is packed up.`, { label: "Unpack it", fn: () => A.unpack(f.p) }); else if (xs.length === 1 && isImage(n)) toast(`“${n}” is a disk image.`, { label: "Open it", fn: () => A.mount(f.p) });
  },
  async lookInBin() { const b = await A.be.binned().catch(() => ({ locked: true, items: [] })); A.binOpen = !b.locked; return b; },
  /* A shortcut goes to the thing it points at */
  async follow(r) { const x = await A.be.real(r.p).catch(() => null); if (!x) return void toast("What this shortcut points to isn't there any more.", { bad: true }); if (x.dir && !S.isPackage(x.p)) return A.go("files", { dir: x.p }); return A.be.open(x.p); },
});
})();
