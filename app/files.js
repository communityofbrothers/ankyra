/* Everything that changes one of your files is done here, for the screens and for the parts beside this one.
   The rules: never take the place of anything, never call a job done until it's been checked, and write down each step before and after,
   so a crash, a full drive or a pulled-out one can't leave a change nobody knows about. */
const fs = require("fs"), fp = fs.promises, path = require("path"), tools = require("./tools"), { run, there, free, put, settle, keyOf, sameKey, inside, alike, unmoved, sameBytes } = tools, { idOf } = require("./bin");
const HID = /\/\.stow-(?:unpack|copy|install)-[a-z0-9]{6,}$/, tag = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8), driveOf = (p) => (/^\/Volumes\/[^/]+/.exec(p) || [""])[0];
const plain = (e) => { const c = e.code || "", m = String(e.message || e); if (c === "ENOSPC" || /no space/i.test(m)) return new Error("The drive is full."); if (/^E(PERM|ACCES)$/.test(c) || /denied|not permitted/i.test(m)) return new Error("macOS didn't allow it."); if (c === "EROFS") return new Error("That drive can only be read."); return e; };

module.exports = ({ S, HOME, DATA, touch, str, trash, tell = () => {} }) => {
  /* ---- What Stow may change ----
     The address is checked as it's written, then again as it really is, in case a folder on the way is a shortcut into somewhere private. */
  let trueHome = ""; const LIB = HOME + "/Library";
  async function real(p) {
    trueHome = trueHome || await fp.realpath(HOME).catch(() => HOME); let d = path.dirname(p), r = ""; const tail = [path.basename(p)];
    while (!r) { try { r = await fp.realpath(d); } catch (e) { if (d === "/" || !/^ENO(ENT|TDIR)$/.test(e.code)) throw e; tail.unshift(path.basename(d)); d = path.dirname(d); } }
    if (S.within(r, trueHome)) r = HOME + r.slice(trueHome.length); return path.join(r, ...tail);
  }
  async function guard(p, target) { touch(p, target); const q = await real(p); if (q !== p) { const bad = S.mayTouch(q, HOME, target); if (bad) throw new Error("EPERM: " + bad); } return p; }

  /* ---- Hidden part-copies that still have to be cleared up ----
     Each is written down before it's made, with which drive it's on. If that drive is away, the note waits until it's back. */
  const LEFT = path.join(DATA, "unfinished.json"), OLD = path.join(DATA, "unpacking.json"), now = new Set(), ids = new Map(); let left = null, line = Promise.resolve();
  async function volId(mount) {      // two drives can share a name, so each is known by its own number
    const s = await fp.stat(mount), k = mount + s.dev; if (!ids.has(k)) ids.set(k, (async () => { const r = await run("/usr/sbin/diskutil", ["info", "-plist", mount]).catch(() => ({ out: "" })); return tools.plist(r.out, "VolumeUUID")[0] || "made " + Math.round(s.birthtimeMs || s.ctimeMs); })()); return ids.get(k);
  }
  const readLeft = async () => { if (left) return left; const l = []; try { l.push(...JSON.parse(await fp.readFile(LEFT, "utf8"))); } catch {} try { l.push(...JSON.parse(await fp.readFile(OLD, "utf8")).map((p) => ({ p, vol: driveOf(p), id: "" }))); } catch {} return left = l.filter((x) => x && typeof x.p === "string" && HID.test(x.p) && !x.p.includes("..")); };
  const inTurn = (f) => (line = line.then(f, f)), keepLeft = async () => { if (!left.length) { await fp.rm(LEFT, { force: true }); } else { await fp.mkdir(DATA, { recursive: true }); await fp.writeFile(LEFT + ".new", JSON.stringify(left)); await fp.rename(LEFT + ".new", LEFT); } await fp.rm(OLD, { force: true }); };
  const pend = {
    add: async (p) => { const vol = driveOf(p), id = vol ? await volId(vol).catch(() => "") : ""; now.add(p); await inTurn(async () => { (await readLeft()).push({ p, vol, id }); await keepLeft(); }).catch((e) => { now.delete(p); throw plain(e); }); },
    clear: async (p) => { await fp.rm(p, { recursive: true, force: true }).catch(() => {}); now.delete(p); const gone = !driveOf(p) || await there(driveOf(p)).catch(() => false) ? !await there(p).catch(() => true) : false; if (gone) await inTurn(async () => { left = (await readLeft()).filter((x) => x.p !== p); await keepLeft(); }).catch(() => {}); },
    sweep: () => inTurn(async () => {
      const stay = []; for (const x of await readLeft()) { if (now.has(x.p)) { stay.push(x); continue; } try { if (x.vol && (!await there(x.vol) || (x.id && await volId(x.vol) !== x.id))) { stay.push(x); continue; } await fp.rm(x.p, { recursive: true, force: true }); if (await there(x.p)) stay.push(x); } catch { stay.push(x); } }
      left = stay; await keepLeft();
    }).catch(() => {}),
  };

  /* ---- A running record ----
     A line before each change and another after it. The screens keep the tidy History; this is what puts it right if Stow stops halfway. */
  const LOG = path.join(DATA, "steps.log"); let live = new Map(), logs = Promise.resolve();
  const jot = (o) => { const f = async () => { if (!live.has(o.job)) live.set(o.job, []); live.get(o.job).push(o); await fp.mkdir(DATA, { recursive: true }); await fp.appendFile(LOG, JSON.stringify(o) + "\n"); }; return (logs = logs.then(f, f)); };
  const before = (o) => (o.job ? jot(o).catch(() => { throw new Error("Stow couldn't write this down in its record first, so it was left alone. Your Mac may be out of room."); }) : null), after = (o) => (o.job ? jot(o).catch(() => {}) : null);
  const log = {
    begin: async (job, kind, label) => { await before({ job, begin: kind, label: String(label || ""), at: Date.now() }); },
    end: (job) => { const f = async () => { live.delete(job); const l = [...live.values()].flat(); await fp.writeFile(LOG + ".new", l.map((o) => JSON.stringify(o) + "\n").join("")); await fp.rename(LOG + ".new", LOG); }; return (logs = logs.then(f, f)).catch(() => {}); },
    /* Jobs from last time that never reached History, with what really happened to each file */
    left: async () => {
      const jobs = new Map(); let t = ""; try { t = await fp.readFile(LOG, "utf8"); } catch { return []; }
      for (const l of t.split("\n")) { let o; try { o = JSON.parse(l); } catch { continue; } if (!o || !o.job || live.has(o.job)) continue; let j = jobs.get(o.job); if (!j) jobs.set(o.job, j = { job: o.job, kind: "", label: "", at: 0, steps: new Map() }); if (o.begin) { j.kind = o.begin; j.label = o.label; j.at = o.at; } else if (o.n) j.steps.set(o.n, { ...j.steps.get(o.n), ...o }); }
      const out = []; for (const j of jobs.values()) {
        const items = [], copied = []; for (const x of j.steps.values()) { if (x.off) continue; try {
          if (x.op === "bin") { if (x.done || !await there(x.from)) items.push({ from: x.from, s: x.s || 0, ...(x.id ? { id: x.id } : {}) }); continue; }
          const at = await fp.lstat(x.to).catch(() => null), mine = at && (x.id ? sameKey(x.id, keyOf(at)) : x.op === "copy" ? false : x.was && sameKey(x.was, keyOf(at))); if (!mine) continue; const i = { from: x.from, to: x.to, id: keyOf(at) }; if (x.op === "copy" || await there(x.from)) copied.push(i); else items.push(i);
        } catch {} }
        out.push({ job: j.job, kind: j.kind || "move", label: j.label, at: j.at || Date.now(), items, copied });
      } return out;
    },
  };

  /* ---- Copying ---- */
  const jobs = new Map(); let count = 0; const quiet = [];
  const start = (job) => { const c = new AbortController(), k = Symbol(); jobs.set(k, { job, c }); count++; return { signal: c.signal, end: () => { jobs.delete(k); count--; if (!count) quiet.splice(0).forEach((f) => f()); } }; };
  /* Makes a hidden copy in the folder it's going to, and checks it against the original. Nothing shows until the caller moves it into place. */
  async function hidden(from, dir, signal, job, full) {
    const was = await inside(from, signal), tmp = path.join(dir, ".stow-copy-" + tag()), here = await fp.stat(dir), clone = here.dev === (await fp.lstat(from)).dev, twice = full ? 2 : 1; const d = await fp.statfs(dir).catch(() => null);
    if (d && !clone && was.bytes > d.bavail * d.bsize) throw new Error(`It needs ${S.size(was.bytes)}, and there isn't that much room left.`); await pend.add(tmp); let seen = 0, t = null; const say = (n) => tell("job", { job, p: from, done: n, total: was.bytes * twice });
    try {
      if (job && was.bytes > 5e7) t = setInterval(async () => { const s = await inside(tmp).catch(() => null); if (s && t) say(Math.min(s.bytes, was.bytes)); }, 700);
      let r = clone ? await run("/bin/cp", ["-Rpc", from, tmp], { signal }) : { code: 1 }; if (r.code) { if (clone) await fp.rm(tmp, { recursive: true, force: true }); r = await run("/bin/cp", ["-Rp", from, tmp], { signal }); }
      clearInterval(t); t = null; if (r.code) throw r.err ? plain(new Error(/no space|denied|not permitted/i.test(r.err) ? r.err : "It couldn't be copied.")) : new Error("It couldn't be copied.");
      const got = await inside(tmp, signal); if (!alike(was, got)) throw new Error("The copy didn't match, so it was thrown away.");
      if (full) for (const [k, x] of was.all) if (x.t === "f" && !await sameBytes(x.p, got.all.get(k).p, signal, (n) => { seen += n; if (seen > 5e7) say(was.bytes + seen); })) throw new Error("The copy didn't match, so it was thrown away.");
      if (!unmoved(was, await inside(from, signal))) throw new Error("It changed while Stow was copying it, so it was left alone."); return { tmp, was };
    } catch (e) { clearInterval(t); t = null; await pend.clear(tmp); throw plain(e); }
  }
  const nth = () => tag();
  /* A copy, in a folder of your choice */
  async function copy(job, from, dir) {
    str(from); await guard(dir, true); const s = await fp.lstat(from), d = s.isDirectory(); if (d && S.within(S.fold(dir), S.fold(from))) throw new Error("a folder can't be copied into itself"); const w = start(job), n = nth(); let tmp = "";
    try { await before({ job, n, op: "copy", from, to: "" }); ({ tmp } = await hidden(from, dir, w.signal, job)); const id = keyOf(await fp.lstat(tmp)), to = await settle(S, tmp, dir, path.basename(from), d && !S.isPackage(from)); await after({ job, n, op: "copy", from, to, id, done: 1 }); return { to, id }; }
    catch (e) { await after({ job, n, off: 1 }); throw plain(e); } finally { if (tmp) await pend.clear(tmp); w.end(); }
  }
  /* A move. On the same drive it's only a new address. To another drive it's a checked copy, and then the original goes to the Bin, so it can still be brought back. */
  async function move(job, from, to) {
    await guard(from); await guard(path.dirname(str(to)), true); touch(to); const s = await fp.lstat(from), n = nth(), was = keyOf(s), w = start(job); let tmp = "";
    try {
      const across = (await fp.stat(path.dirname(to))).dev !== s.dev; await before({ job, n, op: "move", from, to, was });
      if (!across) { try { await put(from, to); const id = keyOf(await fp.lstat(to)); await after({ job, n, id, done: 1 }); return { to, id }; } catch (e) { if (e.code !== "EXDEV") throw e; } }
      if (await there(to)) throw new Error(tools.TAKEN); const h = await hidden(from, path.dirname(to), w.signal, job, true); tmp = h.tmp; const id = keyOf(await fp.lstat(tmp)); await put(tmp, to); await after({ job, n, id });
      let kept = ""; try { if (!unmoved(h.was, await inside(from))) kept = "It was changed just now, so the original stayed too."; else { await trash(from); if (await there(from)) kept = "The original stayed too, because it couldn't go to the Bin."; } } catch { kept = "The original stayed too, because it couldn't go to the Bin."; }
      await after({ job, n, done: 1 }); return { to, id, across: true, kept };
    } catch (e) { await after({ job, n, off: 1 }); throw plain(e); } finally { if (tmp) await pend.clear(tmp); w.end(); }
  }
  async function bin(job, p, size) {
    await guard(p); const s = await fp.lstat(p), id = idOf(s), n = nth(), w = start(job); try { await before({ job, n, op: "bin", from: p, s: +size || 0, id }); await trash(p); if (await there(p) && (await fp.lstat(p)).ino === s.ino) throw new Error("macOS couldn't move it to the Bin."); await after({ job, n, done: 1 }); return { id }; } catch (e) { await after({ job, n, off: 1 }); throw plain(e); } finally { w.end(); }
  }
  /* What's really inside a folder, hidden things included. "bad" means some of it couldn't be read, so the count isn't the whole story. */
  async function count_(p) { let n = 0, bad = false; const till = Date.now() + 2500, walk = async (d) => { let es; try { es = await fp.readdir(d, { withFileTypes: true }); } catch { bad = true; return; } for (const e of es) { if (n > 50000 || Date.now() > till) { bad = true; return; } if (e.isDirectory()) await walk(path.join(d, e.name)); else if (e.name !== ".DS_Store" && e.name !== ".localized") n++; } }; await walk(str(p)); return { n, bad }; }
  const stop = (job) => { for (const x of jobs.values()) if (!job || x.job === job) x.c.abort(); };
  return { guard, pend, log, copy, move, bin, count: count_, keyOf: async (p) => keyOf(await fp.lstat(str(p))), stop, start, busy: () => count > 0, idle: () => (count ? new Promise((ok) => quiet.push(ok)) : Promise.resolve()), volId, plain };
};
module.exports.driveOf = driveOf; module.exports.tag = tag;
