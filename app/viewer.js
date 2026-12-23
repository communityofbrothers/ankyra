/* Letting Stow stand in for Finder, and putting it all back again. Two separate things:
   1. "Show in Finder" in other apps. macOS has a setting for which app that uses.
   2. The default app for zips, disk images and folders. macOS 26 asks you to agree to each one, and keeps folders for Finder. */
const fs = require("fs"), fp = fs.promises, path = require("path"), { run } = require("./tools");
const ID = "app.stow.personal", KEY = "NSFileViewer", D = "/usr/bin/defaults", TYPES = { zip: "public.zip-archive", dmg: "com.apple.disk-image-udif", folder: "public.folder" }, USUAL = { zip: "com.apple.archiveutility", dmg: "com.apple.DiskImageMounter", folder: "com.apple.finder" };
/* Fixed text run by macOS's own scripting tool. It reads the default app for a kind of file, or asks macOS to change it and waits for the answer. */
const SCRIPT = `function run(a) { ObjC.import("AppKit"); ObjC.import("UniformTypeIdentifiers"); const w = $.NSWorkspace.sharedWorkspace, T = (t) => $.UTType.typeWithIdentifier(t);
  const now = (t) => { const u = w.URLForApplicationToOpenContentType(T(t)); if (u.isNil()) return ""; const b = $.NSBundle.bundleWithURL(u); return b.isNil() || b.bundleIdentifier.isNil() ? "" : ObjC.unwrap(b.bundleIdentifier); };
  if (a[0] === "get") return JSON.stringify(a.slice(1).map(now));
  const u = w.URLForApplicationWithBundleIdentifier(a[1]); if (u.isNil()) return "missing"; if (now(a[2]) === a[1]) return "yes"; w.setDefaultApplicationAtURLToOpenContentTypeCompletionHandler(u, T(a[2]), $());
  for (let i = 0; i < +a[3] * 4; i++) { $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.25)); if (now(a[2]) === a[1]) return "yes"; } return "no"; }`;
const js = (...a) => run("/usr/bin/osascript", ["-l", "JavaScript", "-e", SCRIPT, ...a]);
module.exports = ({ DATA }) => {
  const FILE = path.join(DATA, "before.json"), shown = async () => { const r = await run(D, ["read", "-g", KEY]); return r.code ? "" : r.out.trim(); };
  const before = async () => { try { const o = JSON.parse(await fp.readFile(FILE, "utf8")); return o && typeof o === "object" ? o : {}; } catch { return {}; } }, save = (o) => fp.mkdir(DATA, { recursive: true }).then(() => fp.writeFile(FILE, JSON.stringify(o)));
  const state = async () => { const r = await js("get", ...Object.values(TYPES)); let l = []; try { l = JSON.parse(r.out); } catch {} return { show: await shown() === ID, ...Object.fromEntries(Object.keys(TYPES).map((k, i) => [k, l[i] === ID])), was: Object.fromEntries(Object.keys(TYPES).map((k, i) => [k, l[i] || ""])) }; };
  /* what: "show", "zip", "dmg" or "folder". The app used before is written down first, so turning this off brings it back. */
  async function set(what, on) {
    const b = await before();
    if (what === "show") { const v = await shown(); if (on && v !== ID) { b.show = v; await save(b); await run(D, ["write", "-g", KEY, "-string", ID]); } if (!on && v === ID) await run(D, b.show && b.show !== ID ? ["write", "-g", KEY, "-string", String(b.show)] : ["delete", "-g", KEY]); return state(); }
    if (!Object.hasOwn(TYPES, what)) throw new Error("Stow doesn't change that."); const s = await state(); if (on) { if (!s[what]) { b[what] = s.was[what]; await save(b); await js("set", ID, TYPES[what], what === "folder" ? "3" : "60"); } }
    else if (s[what]) { const r = await js("set", b[what] && b[what] !== ID ? String(b[what]) : USUAL[what], TYPES[what], "60"); if (r.out.trim() === "missing") await js("set", USUAL[what], TYPES[what], "60"); }
    return state();
  }
  return { state, set };
};
module.exports.ID = ID;
