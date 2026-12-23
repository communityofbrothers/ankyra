/* Disk images and drives: opening, ejecting, and putting an app into Applications. */
const fs = require("fs"), fp = fs.promises, path = require("path"), { run, there, put, keyOf, sameKey, inside, alike, noteOf, passNote, plist } = require("./tools");
const APPS = "/Applications", NOAPPS = "macOS didn't let Stow change Applications. You can allow it in System Settings, under Privacy & Security, App Management.";
module.exports = ({ S, HOME, touch, str, trash, me, files }) => {
  const drive = (p) => { if (!/^\/Volumes\/[^/]+$/.test(str(p))) throw new Error("That isn't a drive."); return p; };
  /* Every open disk image: [{path, dirs}] */
  async function images() { const x = await run("/usr/bin/hdiutil", ["info", "-plist"]); if (x.code) return []; const j = await run("/usr/bin/plutil", ["-convert", "json", "-o", "-", "-"], { input: x.out }); try { return JSON.parse(j.out).images.map((i) => ({ path: i["image-path"], dirs: (i["system-entities"] || []).map((e) => e["mount-point"]).filter(Boolean) })); } catch { return []; } }
  async function open(src) {
    str(src); const was = (await images()).find((i) => i.path === src && i.dirs.length); if (was) return { dir: was.dirs[0] };
    if (/encrypted: YES/i.test((await run("/usr/bin/hdiutil", ["isencrypted", src])).out)) throw new Error("FALLBACK: It has a password, so macOS needs to ask you for it.");
    const info = await run("/usr/bin/hdiutil", ["imageinfo", "-plist", src]); if (info.code) throw new Error("FALLBACK: It may be damaged, or not finished downloading.");
    if (/<key>Software License Agreement<\/key>\s*<true\/>/.test(info.out)) throw new Error("FALLBACK: It has a licence to read first, so macOS needs to show you that.");
    const r = await run("/usr/bin/hdiutil", ["attach", "-nobrowse", "-noautoopen", "-plist", src]), dirs = plist(r.out, "mount-point"); if (r.code || !dirs.length) throw new Error("FALLBACK: It may be damaged, or not finished downloading.");
    return { dir: dirs[0] };
  }
  /* Every drive that's connected: whether it can be changed, how full it is, and a number of its own, because two can share a name */
  async function list_() {
    const how = new Map(); const m = await run("/sbin/mount", []).catch(() => ({ out: "" })); for (const l of m.out.split("\n")) { const x = /^.+? on (\/Volumes\/.+?) \((.*)\)$/.exec(l); if (x) how.set(x[1], x[2].split(", ")); }
    const out = []; for (const e of await fp.readdir("/Volumes", { withFileTypes: true }).catch(() => [])) {
      if (!e.isDirectory() || e.name.startsWith(".")) continue; const p = "/Volumes/" + e.name, h = how.get(p), s = await fp.stat(p).catch(() => null); if (!s) continue; const f = await fp.statfs(p).catch(() => null), open = h ? !h.includes("read-only") : await fp.access(p, fs.constants.W_OK).then(() => true, (x) => x.code !== "EROFS");
      out.push({ name: e.name, p, id: await files.volId(p).catch(() => ""), dev: s.dev, rw: open, net: !!h && !h.includes("local"), total: f ? f.blocks * f.bsize : 0, free: f ? f.bavail * f.bsize : 0 });
    } return out;
  }
  async function eject(dir) {
    drive(dir); const img = (await images()).find((i) => i.dirs.includes(dir)), net = !img && ((await list_()).find((d) => d.p === dir) || {}).net; let r = img ? await run("/usr/bin/hdiutil", ["detach", dir]) : net ? await run("/sbin/umount", [dir]) : await run("/usr/sbin/diskutil", ["eject", dir]);      // a shared folder on another computer is disconnected, not ejected
    if (r.code && net) r = await run("/usr/sbin/diskutil", ["unmount", dir]); if (r.code) throw new Error(/busy|dissented|in use/i.test(r.err + r.out) ? "Something on it is still in use. Close it, then try again." : "It couldn't be ejected just now."); return { image: img ? img.path : "" };
  }
  const list = async (dir, deep) => { const out = []; for (const e of await fp.readdir(dir, { withFileTypes: true }).catch(() => [])) { const p = path.join(dir, e.name); if (e.name.startsWith(".")) continue; if (e.name.endsWith(".app")) out.push({ name: e.name.slice(0, -4), p }); else if (deep && e.isDirectory()) out.push(...await list(p, false)); } return out; };
  const apps = async () => [...await list(APPS, true), ...await list(HOME + "/Applications", true)];
  const version = async (p) => { const r = await run("/usr/bin/plutil", ["-extract", "CFBundleShortVersionString", "raw", "-o", "-", p + "/Contents/Info.plist"]); return r.code ? "" : r.out.trim(); };
  /* From a disk image the app is copied; from your own folders it's moved. "ok" is the very app you agreed to replace: if a different one is there by then, Stow asks again.
     The old one is set aside first and only goes to the Bin once the new one is in place, so there's always an app there. */
  async function install(from, ok = "") {
    str(from); const name = path.basename(from), to = path.join(APPS, name), vol = /^\/Volumes\/[^/]+/.exec(from); if (!/^[^.].*\.app$/.test(name) || /\.app\//.test(from)) throw new Error("That isn't an app."); if (!(await fp.lstat(from)).isDirectory()) throw new Error("That isn't an app."); if (!vol) touch(from); if (path.dirname(from) === APPS) throw new Error("It's already in Applications.");
    const self = me() === to, there_ = async () => { const s = await fp.lstat(to).catch((e) => { if (e.code === "ENOENT") return null; throw e; }); return s ? keyOf(s) : ""; }, tell = async (id) => ({ exists: true, id, have: await version(to), next: await version(from) }); let own = "", had = await there_();
    if (had) {
      if (!ok || !sameKey(ok, had)) return tell(had);
      if (!self && (await run("/bin/ps", ["-axo", "comm="])).out.split("\n").some((x) => x.startsWith(to + "/"))) throw new Error(`${name.slice(0, -4)} is open. Quit it first, then try again.`);
      if (self) { const d = /designated => (.+)/.exec((r => r.out + r.err)(await run("/usr/bin/codesign", ["-d", "-r-", to]))); own = d && /certificate/.test(d[1]) ? d[1].trim() : ""; if (own && (await run("/usr/bin/codesign", ["--verify", "--deep", "--strict", "-R=" + own, from])).code) throw new Error("This copy of Stow wasn't made by the same person as yours, so it was left alone."); }
    }
    const img = vol && (await images()).find((i) => i.dirs.includes(vol[0])), tmp = path.join(APPS, ".stow-install-" + Date.now().toString(36)), mid = path.join(tmp, name), aside = path.join(tmp, "before"), old = path.join(aside, name), w = files.start("install"); let moved = false, set = false, done = false;
    try {
      await fp.mkdir(tmp); await fp.mkdir(aside);
      if (vol) { const r = await run("/usr/bin/ditto", [from, mid], { signal: w.signal }); if (r.code) throw new Error(/no space/i.test(r.err) ? "The drive is full." : "It couldn't be copied. " + (r.err.split("\n")[0] || "")); if (!alike(await inside(from), await inside(mid))) throw new Error("The copy didn't match, so it wasn't installed."); if (!own) await passNote(mid, img ? await noteOf(img.path) : await noteOf(from)); }
      else { if ((await fp.lstat(from)).dev === (await fp.lstat(tmp)).dev) await put(from, mid); else throw new Error("Copy it to a folder on your Mac first, then try again."); moved = true; }
      if (own) await run("/usr/bin/xattr", ["-dr", "com.apple.quarantine", mid]);      // Stow itself has just been checked against its own signature
      const at = await there_(); if (at && (!had || !sameKey(at, had))) { return await tell(at); }      // an app arrived, or was updated, while this was going on
      if (at) { await put(to, old); set = true; if (!sameKey(keyOf(await fp.lstat(old)), had)) throw new Error("The app you have was changed just now, so it was left alone."); }
      await put(mid, to); done = true; let kept = "";
      if (set) { await trash(old).catch(() => {}); if (await there(old)) { kept = path.join(HOME, "Downloads", name.slice(0, -4) + " (before) " + Date.now().toString(36) + ".app"); await put(old, kept).catch(() => { kept = old; }); } set = false; }
      return { to, self, image: img ? img.path : "", dir: vol ? vol[0] : "", kept };
    } catch (e) {
      if (/^E(PERM|ACCES)$/.test(e.code || "")) throw new Error(NOAPPS); if (/^TAKEN/.test(e.message)) throw new Error("An app with that name arrived just now, so nothing was replaced. Try again."); throw files.plain(e);
    } finally {
      if (set && !done && !await there(to).catch(() => true)) await put(old, to).catch(() => {});      // the new one didn't go in, so the old one goes straight back
      if (moved && !done && !await there(from).catch(() => true) && await there(mid)) await put(mid, from).catch(() => {});
      const inUse = await there(old).catch(() => true) || (!vol && await there(mid).catch(() => true)); if (!inUse) await fp.rm(tmp, { recursive: true, force: true }).catch(() => {}); w.end();
    }
  }
  return { open, eject, apps, install, list: list_ };
};
