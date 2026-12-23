/* Sharing. macOS does all of it: Stow only says which files. Nothing leaves the Mac until you pick a person or a device in macOS's own window. */
const fs = require("fs"), fp = fs.promises, { run } = require("./tools");
/* Fixed text for macOS's scripting tool. "can" asks whether AirDrop is ready. "send" opens AirDrop with the files, and waits until you've sent them or closed it. */
const AIR = `function run(a) { ObjC.import("AppKit"); const app = $.NSApplication.sharedApplication, say = (t) => $.NSFileHandle.fileHandleWithStandardOutput.writeData($(t + "\\n").dataUsingEncoding(4));
  const s = $.NSSharingService.sharingServiceNamed("com.apple.share.AirDrop.send"), l = $.NSMutableArray.alloc.init; a.slice(1).forEach((p) => l.addObject($.NSURL.fileURLWithPath(p)));
  if (s.isNil() || (a.length > 1 && !s.canPerformWithItems(l))) return "off"; if (a[0] !== "send") return "yes"; let end = "";
  const stop = (t) => { if (!end) { end = t; say(t); app.terminate(null); } };
  ObjC.registerSubclass({ name: "StowSends", protocols: ["NSSharingServiceDelegate"], methods: {
    "sharingService:didShareItems:": { types: ["void", ["id", "id"]], implementation: () => stop("sent") },
    "sharingService:didFailToShareItems:error:": { types: ["void", ["id", "id", "id"]], implementation: (x, i, e) => stop(Number(e.code) === 3072 ? "closed" : "failed") } } });
  const d = $.StowSends.alloc.init; s.delegate = d; app.setActivationPolicy(1); app.activateIgnoringOtherApps(true); s.performWithItems(l); app.run; return end || "closed"; }`;
const js = (o, ...a) => run("/usr/bin/osascript", ["-l", "JavaScript", "-e", AIR, ...a], o);
module.exports = ({ str, win }) => {
  let sending = null;
  const real = async (ps) => { if (!Array.isArray(ps) || !ps.length) throw new Error("Choose something to share first."); if (ps.length > 500) throw new Error("That's too many at once. Put them in a folder and share that."); for (const p of ps) { str(p); await fp.lstat(p).catch(() => { throw new Error("One of those files isn't there any more."); }); } return ps.slice(); };
  /* macOS's own Share menu, with AirDrop, Mail, Messages and whatever else is switched on */
  async function menu(ps, x, y) {
    const { ShareMenu } = require("electron"), filePaths = await real(ps), w = win(); if (!ShareMenu) throw new Error("Sharing needs a Mac."); const at = Number.isFinite(x) && Number.isFinite(y) ? { x: Math.round(x), y: Math.round(y) } : {};
    new ShareMenu({ filePaths }).popup({ ...(w ? { window: w, browserWindow: w } : {}), ...at }); return true;
  }
  /* Straight to AirDrop. Gives back "sent", "closed", "failed", or "off" when macOS says it isn't ready. macOS answers "sent" even when its window is just closed,
     so the screens don't repeat it as news: macOS's own window shows what really happened. */
  async function airdrop(ps) {
    const l = await real(ps); if (sending) { sending.abort(); sending = null; } const me = (sending = new AbortController());
    try { const r = await js({ signal: me.signal }, "send", ...l), t = r.out.trim().split("\n").pop(); return ["sent", "closed", "failed", "off"].includes(t) ? t : r.code ? "off" : "closed"; } catch (e) { if (/^STOPPED/.test(e.message)) return "closed"; throw e; } finally { if (sending === me) sending = null; }
  }
  return { menu, airdrop, ready: async () => (await js({}, "can").catch(() => ({ out: "" }))).out.trim() === "yes", stop: () => { if (sending) sending.abort(); sending = null; } };
};
module.exports.AIR = AIR;
