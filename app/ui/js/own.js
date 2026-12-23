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
      const stop = new AbortController(), t = toast(`Unpacking “${n}”`, { label: "Stop", fn: () => stop.abort(), long: 864e5 });
      try {
        const r = await A.be.unpack(p, pass, stop.signal), name = S.basename(r.to), at = S.dirname(r.to); t.remove(); await A.readIn([at]);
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
  async copyTo(ps) {
    if (!ps.length) return; const d = await A.pickFolder(ps.length === 1 ? `Copy “${S.basename(ps[0])}” to…` : `Copy ${S.plural(ps.length, "item")} to…`); if (!d) return; A.used(d); const done = [], failed = [];
    const t = toast(ps.length === 1 ? `Copying “${S.basename(ps[0])}”` : "Copying", { long: 864e5 }); try { await A.work("files", ps.length, async (step) => { for (const [i, p] of ps.entries()) { if (ps.length > 1) t.firstChild.textContent = `Copying ${S.num(i + 1)} of ${S.num(ps.length)}`; try { const to = await A.be.copy(p, d); done.push({ from: p, to }); } catch (e) { failed.push({ p, why: S.sayError(e) }); } } }); } finally { t.remove(); }
    A.ops.record("copy", `Copied ${done.length === 1 ? `“${S.basename(done[0].from)}”` : S.plural(done.length, "item")} to ${A.short(d)}`, done); await A.readIn([d]);
    if (done.length) toast(`Copied to ${A.short(d)}`, { label: "Show it", fn: () => A.go("files", { dir: d, show: done.map((x) => x.to) }) }); if (failed.length) toast(A.why(failed), { bad: true });
  },
  /* Is this inside an open disk image? Things there can be copied out but not changed. */
  inImage(p) { const v = /^\/Volumes\/[^/]+/.exec(p); return !!v && A.images.has(v[0]); },
  /* ---- Disk images and drives ---- */
  async mount(p) {
    const n = S.basename(p), t = toast(`Opening “${n}”`, { long: 864e5 });
    try { const r = await A.be.mount(p); t.remove(); A.drives = await A.be.drives(); A.images.set(r.dir, p); A.go("files", { dir: r.dir }); return r.dir; }
    catch (e) { t.remove(); toast(`“${n}” didn't open. ${S.sayError(e)}`, /^FALLBACK/.test(e.message) ? macOpens(A, "com.apple.DiskImageMounter", p) : { bad: true }); }
  },
  async eject(dir, quiet) {
    if (A.at === "files" && S.within(A.cwd, dir)) { A.trail = (A.trail || []).filter((p) => !S.within(p, dir)); A.go("files", { dir: A.images.has(dir) ? S.dirname(A.images.get(dir)) : A.be.home }); await pause(150); }
    try { await A.be.eject(dir); A.images.delete(dir); if (!quiet) toast(`Ejected “${S.basename(dir)}”`); return true; } catch (e) { toast(S.sayError(e), { bad: true }); return false; } finally { A.drives = await A.be.drives().catch(() => A.drives); A.emit("files"); }
  },
  async install(p) {
    if (A.working) return void toast("Stow is still finishing the last job."); const n = S.stemOf(S.basename(p)); let t = toast(`Installing “${n}”`, { long: 864e5 }), r;
    try {
      A.working = true; r = await A.be.install(p, false);
      if (r.exists) { t.remove(); const same = r.have && r.have === r.next; if (!await S.ask({ title: `Replace “${n}”?`, body: [r.have && r.next ? (same ? `You already have this version, ${r.have}.` : `You have version ${r.have}. This one is version ${r.next}.`) : "You already have an app with that name.", "The one you have goes to the Bin first, so you can get it back."], yes: "Replace" })) return; t = toast(`Installing “${n}”`, { long: 864e5 }); r = await A.be.install(p, true); }
      A.ops.record("install", `Installed “${n}”`, [{ from: p, to: r.to }]);
    } catch (e) { return void toast(S.sayError(e), /App Management/.test(e.message) ? { label: "Open settings", fn: () => A.be.pane("apps"), bad: true } : { bad: true }); } finally { t.remove(); A.working = false; }
    if (r.self) { toast("Stow is updated. Reopening it now."); setTimeout(() => A.be.reopen(), 1500); return r; }
    A.apps = await A.be.apps().catch(() => A.apps); if (!r.dir) await A.readIn([S.dirname(p)]); A.recheck();
    if (r.image && await S.ask({ title: `“${n}” is installed`, body: "It's in Applications, so its installer isn't needed any more. Eject the disk image and move the installer to the Bin?", yes: "Tidy up", no: "Leave them" })) { if (await A.eject(r.dir, true) && !S.mayTouch(r.image, A.be.home)) await A.doBin([{ p: r.image }], `Binned the installer for “${n}”`, "clutter"); }
    toast(`“${n}” is in Applications`, { label: "Open it", fn: () => A.be.open(r.to).catch((e) => toast(S.sayError(e), { bad: true })) }); return r;
  },

  /* ---- Keeping up with changes ---- */
  /* Compares what a folder holds now with Stow's list, and puts the list right. Gives back folders that are new and still need reading. */
  diff(found, whole = new Set()) {
    const ix = A.index, kids = ix.children(), gone = [], adds = [], fresh = [], packs = []; let ch = false;
    for (const [dir, rows] of found) {
      const now = new Map(); for (const r of rows) { if (r.n === ".git" && !ix.projects.has(dir)) { ix.mark(dir); ch = true; } if (!r.n.startsWith(".") && r.n !== "Icon\r" && r.p !== A.be.home + "/Library") now.set(r.p, r); }
      for (const o of kids.get(dir) || []) if (!now.has(o.p)) gone.push(o.p);
      for (const r of now.values()) { const o = ix.get(r.p); if (!o || o.t !== r.t || (r.t === "d" && (whole.has(r.p) || (o.ino && r.ino && o.ino !== r.ino)))) {      // a folder that was swapped for another of the same name is read afresh
          if (o) gone.push(o.p); adds.push(r); if (r.t === "d") fresh.push(r.p); else if (r.t === "k") packs.push(r.p); } else if (o.m !== r.m || o.ino !== r.ino || (r.t === "f" && o.s !== r.s) || o.cloud !== r.cloud) { if (r.t === "d") { o.m = r.m; o.ino = r.ino; } else { adds.push(r.t === "k" ? { ...r, s: o.s } : r); if (r.t === "k") packs.push(r.p); } } }
    }
    if (gone.length) { ix.drop(gone); ch = true; } if (adds.length) { adds.forEach((r) => ix.add(r)); ch = true; } if (ch) ix.version++; const F = new Set(fresh), inside = (p) => { for (let d = S.dirname(p); d.length > 1; d = S.dirname(d)) if (F.has(d)) return true; return false; }; return { ch, fresh: fresh.filter((p) => !inside(p)), packs };
  },
  /* Reads folders that have changed. Waits its turn while Stow is reading everything or moving files. */
  readIn(dirs, whole = []) {
    A.wet = A.wet || new Set(); dirs.forEach((d) => A.wet.add(d)); A.whole = A.whole || new Set(); whole.forEach((d) => A.whole.add(d)); if (A.drying) return A.drying; if (!A.wet.size) return Promise.resolve();
    return A.drying = (async () => {
      await null;      // so "finished" can never be marked before "started"
      try {
        while (A.wet.size) {
          while (A.scan.on || A.working || A.drag) await pause(200);
          const roots = new Set(A.roots()), known = (d) => roots.has(d) || A.index.get(d), batch = new Set(); for (let d of [...A.wet].slice(0, 100)) { A.wet.delete(d); while (d.length > 1 && !known(d)) d = S.dirname(d); if (d.length > 1) batch.add(d); } if (!batch.size) continue;
          const ix = A.index, found = await A.be.listMany([...batch]), lost = []; for (const d of batch) if (!found.get(d)) { if (await A.be.exists(d).catch(() => true)) found.set(d, []); else if (!roots.has(d)) lost.push(d); }
          if (A.scan.on || A.working || ix !== A.index) { batch.forEach((d) => A.wet.add(d)); continue; }      // something else changed the list meanwhile, so look again
          const mine = new Set([...A.whole].filter((p) => found.has(S.dirname(p)))); mine.forEach((p) => A.whole.delete(p)); if (!A.wet.size) A.whole.clear(); const r = A.diff(found, mine); if (lost.length) { ix.drop(lost); r.ch = true; }
          if (r.fresh.length) await A.be.scanPart(r.fresh, (x) => { if (ix === A.index) ix.addAll(x.filter((y) => !ix.get(y.p))); });
          if (r.packs.length) A.be.sizes(r.packs).then((m) => { for (const [p, s] of m) { const x = A.index.get(p); if (x) x.s = s; } A.index.version++; A.emit("scan"); }).catch(() => {});
          if (r.ch) { A.regroup(); A.soon(); A.emit("files"); }
        }
      } catch (e) { console.warn("Stow couldn't read a change: " + e.message); } finally { A.drying = null; }
    })();
  },
  async heard({ dirs, whole = [], all, drives }) {
    if (!A.ready || A.need) return;
    if (drives) { const was = A.drives.map((d) => d.p).join(); A.drives = await A.be.drives().catch(() => A.drives); if (was !== A.drives.map((d) => d.p).join()) { for (const d of A.images.keys()) if (!A.drives.some((x) => x.p === d)) A.images.delete(d); const v = /^\/Volumes\/[^/]+/.exec(A.cwd || ""); if (v && !A.drives.some((d) => d.p === v[0])) { A.trail = []; if (A.at === "files") A.go("files", { dir: A.be.home }); else A.cwd = ""; } A.emit("files"); } }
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
