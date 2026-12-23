/* Stow as its own Mac app. This side holds the real access to files; the screens can only ask it for a short, fixed list of things. */
const { app, BrowserWindow, Menu, ipcMain, shell, session, nativeTheme, nativeImage } = require("electron");
const { spawn } = require("child_process"), fs = require("fs"), fp = fs.promises, os = require("os"), path = require("path");
for (const f of ["util", "index", "mac"]) require(path.join(__dirname, "ui/js", f + ".js"));     // the same safety rules the screens use
const S = globalThis.Stow, HOME = app.getPath("home").replace(/\/$/, ""), DATA = path.join(HOME, "Library/Application Support/Stow");
app.setPath("userData", path.join(DATA, "Window"));
let win = null; const kids = new Map(), OK = path.join(DATA, "allowed");
const allowed = () => fs.existsSync(OK);
const err = (e) => { throw new Error(/^[A-Z_]+: /.test(e.message) ? e.message : (e.code || "EIO") + ": " + e.message); };
const need = (yes, why) => { if (!yes) throw new Error("EPERM: " + why); };
const str = (p) => { need(typeof p === "string" && p.startsWith("/") && !p.includes("\0") && !p.split("/").includes(".."), "not a proper location"); return p; };
const own = (p) => S.within(str(p), DATA);                                                         // Stow's own folder: its list, settings and previews
const touch = (p, target) => { const bad = S.mayTouch(str(p), HOME, target); need(!bad, bad); return p; };
const st = (s) => ({ size: s.size, mtimeMs: s.mtimeMs, isFile: s.isFile(), isDirectory: s.isDirectory(), isSymbolicLink: s.isSymbolicLink() });

/* Programs the screens may run, and with what. Anything else is refused. */
const SH = new Set(Object.values(S.SCRIPTS));
const RUN = {
  "/bin/sh": (a) => a[0] === "-c" && SH.has(a[1]), "/usr/bin/stat": (a) => a[0] === "-n", "/bin/df": () => true, "/bin/cat": (a) => a.length === 1 && own(a[0]), "/usr/bin/du": (a) => a[0] === "-sk",
  "/usr/bin/open": (a) => (a.length === 1 || (a.length === 2 && a[0] === "-R") || (a.length === 3 && a[0] === "-b" && ["com.apple.finder", "com.apple.archiveutility", "com.apple.DiskImageMounter"].includes(a[1]))) && !!str(a[a.length - 1]),
  "/usr/bin/qlmanage": (a) => a[0] === "-p" || (a[0] === "-t" && own(a[4])), "/sbin/md5": (a) => a[0] === "-r" || a[0] === "-q", "/usr/bin/cmp": (a) => a[0] === "-s" && a.length === 3, "/usr/bin/mdfind": (a) => a[0] === "-0" && a[1] === "-onlyin",
};
const API = {
  os: { info: async () => ({ platform: process.platform, homedir: HOME, version: app.getVersion(), release: process.platform === "darwin" ? process.getSystemVersion() : "" }), platform: async () => process.platform },
  permissions: { state: async () => (allowed() ? "granted" : "prompt"), request: async () => { await fp.mkdir(DATA, { recursive: true }); await fp.writeFile(OK, new Date().toISOString()); return { "full-access": "granted" }; } },
  fs: {
    mkdir: async (p) => { if (!own(p)) await files.guard(p, true); await fp.mkdir(p, { recursive: true }); }, rename: async (a, b) => { await files.move("", a, b); },
    lstat: async (p) => st(await fp.lstat(str(p))), exists: async (p) => fp.lstat(str(p)).then(() => true, () => false),
    readdir: async (p) => (await fp.readdir(str(p), { withFileTypes: true })).map((e) => ({ name: e.name, isFile: e.isFile(), isDirectory: e.isDirectory(), isSymbolicLink: e.isSymbolicLink() })),
    readFile: async (p, e) => { need(own(p), "only Stow's own files"); return fp.readFile(p, e === "base64" ? "base64" : "utf8"); },
    writeFile: async (p, d) => { need(own(p), "only Stow's own files"); await fp.mkdir(DATA, { recursive: true }); await fp.writeFile(p + ".new", d); await fp.rename(p + ".new", p); },   // written beside, then swapped in, so a crash can't spoil it
    rm: async (p) => { need(S.within(str(p), DATA + "/Previews") && p !== DATA + "/Previews", "only Stow's own previews"); await fp.rm(p, { recursive: true, force: true }); },
  },
  shell: { trashItem: async (p) => files.bin("", p) },
};
/* ---- The parts that let Stow work without Finder ---- */
const tell = (k, v) => { if (win && !win.isDestroyed()) win.webContents.send("news", k, v); }, tools = require("./tools"), kit = { S, HOME, DATA, touch, str, tell, win: () => (win && !win.isDestroyed() ? win : null), trash: (p) => shell.trashItem(p), me: () => app.getPath("exe").replace(/\/Contents\/MacOS\/[^/]+$/, "") };
const files = (kit.files = require("./files")(kit)), archive = require("./archive")(kit), disks = require("./disks")(kit), theBin = require("./bin")(kit), viewer = require("./viewer")(kit), share = require("./share")(kit);
const live = require("./live")({ S, HOME, send: (v) => tell("live", v), active: () => !!win && !win.isDestroyed() && win.isFocused() });
const PANES = { full: "Privacy_AllFiles", apps: "Privacy_AppBundles", files: "Privacy_FilesAndFolders" };
API.fs.real = async (p) => { const r = await fp.realpath(str(p)); return { p: r, dir: (await fp.stat(r)).isDirectory() }; };
API.fs.copy = async (p, dir) => (await files.copy("", p, dir)).to;
/* Which drive each place is on, so dragging can copy to another drive and move on the same one */
API.fs.where = async (ps) => { need(Array.isArray(ps) && ps.length <= 2000, "not a list"); return Promise.all(ps.map(async (p) => { const s = await fp.stat(str(p)).catch(() => null); return s ? { dev: s.dev, dir: s.isDirectory(), rw: s.isDirectory() ? await fp.access(p, fs.constants.W_OK).then(() => true, () => false) : false } : null; })); };
/* Every change to your files, by name. files.js holds the rules. */
const J = (v) => (typeof v === "string" && /^[\w-]{1,40}$/.test(v) ? v : "");
API.work = { begin: (j, kind, label) => files.log.begin(J(j), String(kind), label), end: (j) => files.log.end(J(j)), left: () => files.log.left(), move: (j, a, b) => files.move(J(j), a, b), copy: (j, p, dir) => files.copy(J(j), p, dir), bin: (j, p, size) => files.bin(J(j), p, size), stop: async (j) => { need(J(j), "which job?"); files.stop(j); }, inside: (p) => files.count(p), key: (p) => files.keyOf(p) };
API.share = { menu: share.menu, airdrop: share.airdrop, ready: share.ready, window: async () => { await tools.run("/usr/bin/open", ["/System/Library/CoreServices/Finder.app/Contents/Applications/AirDrop.app"]); } };
/* Quick Look and small pictures, both from macOS itself */
API.view = {
  look: async (p) => { await fp.lstat(str(p)); if (!win || typeof win.previewFile !== "function") return false; win.previewFile(p, S.show(S.basename(p))); return true; },
  thumb: async (p, n) => { if (!nativeImage || !nativeImage.createThumbnailFromPath) return null; const z = Math.min(1024, Math.max(64, +n || 320)), i = await nativeImage.createThumbnailFromPath(str(p), { width: z, height: z }).catch(() => null); return i && !i.isEmpty() ? i.toDataURL() : null; },
};
API.archive = { open: async (id, p, pass) => archive.api.open(String(id), p, typeof pass === "string" ? pass : ""), stop: async (id) => archive.api.stop(String(id)) };
API.disks = { open: disks.open, eject: disks.eject, apps: disks.apps, list: async () => { const l = await disks.list(); files.pend.sweep(); return l; }, install: async (p, ok) => disks.install(p, typeof ok === "string" ? ok : "") };
API.bin = { list: theBin.list, restore: theBin.restore };
API.viewer = { state: viewer.state, set: async (what, on) => { need(app.isPackaged || process.platform !== "darwin", "only the finished app"); return viewer.set(String(what), on === true); } };
API.live = { start: async (more) => { const l = Array.isArray(more) ? more : []; l.forEach((p) => { str(p); need(p.startsWith("/Volumes/") || S.within(p, HOME + "/Library/Mobile Documents"), "not one of your folders"); }); return live.start(l); }, stop: async () => live.stop() };
API.app = { settings: async (w) => { need(Object.hasOwn(PANES, w), "unknown page"); await shell.openExternal("x-apple.systempreferences:com.apple.preference.security?" + PANES[w]); }, reopen: async () => { app.relaunch(); app.quit(); } };
/* Folders and files other apps ask Stow to show. They wait here until the screens are ready for them. */
let came = [], cameSoon = null;
API.came = { take: async () => { const out = []; for (const p of came.splice(0)) { const s = await fp.stat(p).catch(() => null); out.push({ p, dir: !!s && s.isDirectory(), gone: !s }); } return out; } };
app.on("open-file", (e, p) => { e.preventDefault(); if (typeof p === "string" && p.startsWith("/")) came.push(p.length > 1 ? p.replace(/\/+$/, "") : p); clearTimeout(cameSoon); cameSoon = setTimeout(() => { if (!app.isReady()) return; if (!win) return open(); if (win.isMinimized()) win.restore(); win.show(); app.focus({ steal: true }); tell("came"); }, 80); });
const mine = (e) => win && !win.isDestroyed() && e.sender === win.webContents && e.senderFrame === win.webContents.mainFrame;
ipcMain.handle("call", async (e, m, f, a) => { try { need(mine(e), "not Stow's window"); need(Object.hasOwn(API, m) && Object.hasOwn(API[m], f), "unknown request"); if (m !== "permissions" && !(m === "os" && f === "platform")) need(allowed(), "not allowed yet"); return { v: await API[m][f](...a) }; } catch (x) { try { err(x); } catch (y) { return { e: y.message }; } } });
ipcMain.on("spawn", (e, id, cmd, args) => {
  const send = (t, v) => { if (win && !win.isDestroyed()) win.webContents.send("ev", id, t, v); };
  try { need(mine(e) && allowed(), "not allowed yet"); need(Array.isArray(args) && args.every((x) => typeof x === "string") && Object.hasOwn(RUN, cmd) && RUN[cmd](args), "Stow doesn't run that"); } catch (x) { return send("error", x.message); }
  const c = spawn(cmd, args, { detached: true, stdio: ["ignore", "pipe", "pipe"] }); kids.set(id, c); c.stdout.setEncoding("utf8"); c.stderr.setEncoding("utf8");
  c.stdout.on("data", (v) => send("out", v)); c.stderr.on("data", (v) => send("err", v)); c.on("error", (x) => { kids.delete(id); send("error", (x.code || "EIO") + ": " + x.message); }); c.on("close", (code) => { kids.delete(id); send("close", code); });
});
const stop = (c) => { try { process.kill(-c.pid, "SIGTERM"); } catch { try { c.kill(); } catch {} } };    // the whole group, so nothing is left reading in the background
ipcMain.on("kill", (e, id) => { const c = kids.get(id); if (c) stop(c); });
const stopAll = () => { for (const c of kids.values()) stop(c); kids.clear(); live.stop(); archive.stopAll(); files.stop(); share.stop(); };
/* Quitting waits for a copy or an install to stop cleanly, so nothing is left half-done. It never waits for more than ten seconds. */
let leaving = false; const quit = (e) => { if (leaving || !files.busy()) { stopAll(); tools.shutMover(); return; } if (e && e.preventDefault) e.preventDefault(); stopAll(); Promise.race([files.idle(), new Promise((ok) => setTimeout(ok, 10000))]).then(() => { leaving = true; app.quit(); }); };

function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: "appMenu" }, { label: "File", submenu: [{ role: "close" }] }, { role: "editMenu" }, { label: "View", submenu: [{ role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }, { type: "separator" }, { role: "togglefullscreen" }] }, { role: "windowMenu" }]));
}
const place = path.join(DATA, "window.json");
function open() {
  let b = {}; try { b = JSON.parse(fs.readFileSync(place, "utf8")); } catch {} const n = (v, d) => (Number.isFinite(v) ? Math.round(v) : d);
  const { screen } = require("electron"), area = screen.getDisplayMatching({ x: n(b.x, 0), y: n(b.y, 0), width: n(b.width, 1320), height: n(b.height, 880) }).workArea, on = Number.isFinite(b.x) && b.x < area.x + area.width - 100 && b.x + n(b.width, 0) > area.x + 100 && b.y >= area.y - 5 && b.y < area.y + area.height - 80;
  win = new BrowserWindow({ width: Math.min(n(b.width, 1320), area.width), height: Math.min(n(b.height, 880), area.height), ...(on ? { x: n(b.x), y: n(b.y) } : {}), minWidth: 940, minHeight: 640, show: false, title: "Stow", backgroundColor: "#040718", titleBarStyle: "hiddenInset", trafficLightPosition: { x: 14, y: 10 }, webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false, devTools: !app.isPackaged } });
  const w = win.webContents; w.setWindowOpenHandler(() => ({ action: "deny" })); w.on("will-navigate", (e) => e.preventDefault()); w.on("did-start-navigation", (d) => { if (d.isMainFrame && !d.isSameDocument) stopAll(); });
  w.on("render-process-gone", (_, d) => { stopAll(); if (d.reason !== "clean-exit" && win && !win.isDestroyed()) setTimeout(() => win && win.reload(), 400); });
  win.once("ready-to-show", () => win.show()); let t; const save = () => { clearTimeout(t); t = setTimeout(() => { if (win && !win.isDestroyed() && !win.isFullScreen() && !win.isMinimized()) fp.mkdir(DATA, { recursive: true }).then(() => fp.writeFile(place, JSON.stringify(win.getNormalBounds()))).catch(() => {}); }, 400); }; win.on("resize", save); win.on("move", save); win.on("focus", () => live.flush()); win.on("closed", () => { win = null; stopAll(); });
  win.loadFile(path.join(__dirname, "ui/index.html"));
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => { nativeTheme.themeSource = "dark"; session.defaultSession.setPermissionRequestHandler((_, __, cb) => cb(false)); session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(file|data|blob|devtools|chrome-extension):/.test(d.url) })); fp.rm(DATA + "/Previews", { recursive: true, force: true }).catch(() => {}); fp.rm(DATA + "/index", { force: true }).catch(() => {}); archive.sweep(); files.pend.sweep(); menu(); open(); app.on("activate", () => { if (!win) open(); }); });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); }); app.on("before-quit", quit);
}
