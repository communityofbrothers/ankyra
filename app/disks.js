/* Disk images and drives: opening, ejecting, and putting an app into Applications. */
const fs = require("fs"), fp = fs.promises, path = require("path"), { run, there, noteOf, passNote, plist } = require("./tools");
const APPS = "/Applications", NOAPPS = "macOS didn't let Stow change Applications. You can allow it in System Settings, under Privacy & Security, App Management.";
module.exports = ({ S, HOME, touch, str, trash, me }) => {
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
  async function eject(dir) {
    drive(dir); const img = (await images()).find((i) => i.dirs.includes(dir)), r = img ? await run("/usr/bin/hdiutil", ["detach", dir]) : await run("/usr/sbin/diskutil", ["eject", dir]);
    if (r.code) throw new Error(/busy|dissented|in use/i.test(r.err + r.out) ? "Something on it is still in use. Close it, then try again." : "It couldn't be ejected just now."); return { image: img ? img.path : "" };
  }
  const list = async (dir, deep) => { const out = []; for (const e of await fp.readdir(dir, { withFileTypes: true }).catch(() => [])) { const p = path.join(dir, e.name); if (e.name.startsWith(".")) continue; if (e.name.endsWith(".app")) out.push({ name: e.name.slice(0, -4), p }); else if (deep && e.isDirectory()) out.push(...await list(p, false)); } return out; };
  const apps = async () => [...await list(APPS, true), ...await list(HOME + "/Applications", true)];
  const version = async (p) => { const r = await run("/usr/bin/plutil", ["-extract", "CFBundleShortVersionString", "raw", "-o", "-", p + "/Contents/Info.plist"]); return r.code ? "" : r.out.trim(); };
  /* From a disk image the app is copied; from your own folders it's moved. An older one goes to the Bin first, never written over. */
  async function install(from, replace) {
    str(from); const name = path.basename(from), to = path.join(APPS, name), vol = /^\/Volumes\/[^/]+/.exec(from); if (!/^[^.].*\.app$/.test(name) || /\.app\//.test(from)) throw new Error("That isn't an app."); if (!(await fp.lstat(from)).isDirectory()) throw new Error("That isn't an app."); if (!vol) touch(from); if (path.dirname(from) === APPS) throw new Error("It's already in Applications.");
    const self = me() === to; let own = "";
    if (await there(to)) {
      if (!replace) return { exists: true, have: await version(to), next: await version(from) };
      if (!self && (await run("/bin/ps", ["-axo", "comm="])).out.split("\n").some((x) => x.startsWith(to + "/"))) throw new Error(`${name.slice(0, -4)} is open. Quit it first, then try again.`);
      if (self) { const d = /designated => (.+)/.exec((r => r.out + r.err)(await run("/usr/bin/codesign", ["-d", "-r-", to]))); own = d && /certificate/.test(d[1]) ? d[1].trim() : ""; if (own && (await run("/usr/bin/codesign", ["--verify", "--deep", "--strict", "-R=" + own, from])).code) throw new Error("This copy of Stow wasn't made by the same person as yours, so it was left alone."); }
    }
    const img = vol && (await images()).find((i) => i.dirs.includes(vol[0])), tmp = path.join(APPS, ".stow-install-" + Date.now().toString(36)), mid = path.join(tmp, name); let moved = false;
    try {
      await fp.mkdir(tmp);
      if (vol) { const r = await run("/usr/bin/ditto", [from, mid]); if (r.code) throw new Error(/no space/i.test(r.err) ? "The drive is full." : "It couldn't be copied. " + (r.err.split("\n")[0] || "")); if (!own) await passNote(mid, img ? await noteOf(img.path) : await noteOf(from)); else await run("/usr/bin/xattr", ["-dr", "com.apple.quarantine", mid]); }   // Stow itself has just been checked against its own signature
      else { await fp.rename(from, mid); moved = true; }
      if (await there(to)) { await trash(to).catch(() => {}); if (await there(to)) throw Object.assign(new Error(NOAPPS), { code: "" }); }
      await fp.rename(mid, to); return { to, self, image: img ? img.path : "", dir: vol ? vol[0] : "" };
    } catch (e) { if (moved && !await there(from) && await there(mid)) await fp.rename(mid, from).catch(() => {}); if (/^E(PERM|ACCES)$/.test(e.code || "")) throw new Error(NOAPPS); throw e; }
    finally { await (await there(mid).catch(() => true) && !vol ? fp.rmdir(tmp) : fp.rm(tmp, { recursive: true, force: true })).catch(() => {}); }
  }
  return { open, eject, apps, install };
};
