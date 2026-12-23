// Stands in for the Mac: real files on disk, real BSD commands, a pretend Bin
const { spawn } = require("child_process"), fs = require("fs"), fp = fs.promises, path = require("path");
const MAC = process.platform === "darwin", B = "/home/claude/bsd/bin/", map = (s) => MAC ? s : s.replace(/\/usr\/bin\/(find|xargs|stat|tee|cmp)\b/g, B + "$1").replace(/\/sbin\/md5\b/g, B + "md5").replace(/(^|\s|\n)\/bin\/mv\b/g, "$1" + B + "mv");
/* CI=1: behaves like a Mac's disk, where "Report" and "report" are one name */
const fold = (x) => x.normalize("NFC").toLowerCase(), ci = !process.env.CI_DISK ? (p) => p : (p) => { let cur = ""; for (const s of p.split("/").filter(Boolean)) { let hit = s; if (!fs.existsSync(cur + "/" + s)) try { hit = fs.readdirSync(cur || "/").find((e) => fold(e) === fold(s)) || s; } catch {} cur += "/" + hit; } return cur; };
const mv = (a, b) => { a = ci(a); const to = ci(path.dirname(b)) + "/" + path.basename(b), old = ci(b); return old !== a && old !== to && fs.existsSync(old) ? fp.rename(a, old) : fp.rename(a, to); };
module.exports = (home, bin) => { const log = []; const err = (e) => { throw new Error((e.code || "EIO") + ": " + e.message); };
  const st = (s) => ({ size: s.size, mtimeMs: s.mtimeMs, isFile: s.isFile(), isDirectory: s.isDirectory(), isSymbolicLink: s.isSymbolicLink() });
  return { log, desktop: {
    os: { info: async () => ({ homedir: home }), platform: async () => "darwin" },
    fs: { mkdir: (p, o) => fp.mkdir(ci(p), o).then(() => {}, err), rename: (a, b) => { log.push(["rename", a, b]); return a.includes("XDEV") ? Promise.reject(new Error("EXDEV: cross-device")) : mv(a, b).catch(err); }, lstat: (p) => fp.lstat(ci(p)).then(st, err), exists: async (p) => fs.existsSync(ci(p)), readdir: (p) => p === "/Volumes" ? Promise.resolve([]) : fp.readdir(ci(p), { withFileTypes: true }).then((a) => a.map((e) => ({ name: e.name, isFile: e.isFile(), isDirectory: e.isDirectory(), isSymbolicLink: e.isSymbolicLink() })), err), readFile: (p, e) => fp.readFile(p, e).catch(err), writeFile: (p, d) => fp.writeFile(p, d).catch(err), rm: (p, o) => fp.rm(p, o).catch(err) },
    shell: { trashItem: async (p) => { log.push(["trash", p]); let t = path.join(bin, path.basename(p)); while (fs.existsSync(t)) t += "~"; await fp.rename(ci(p), t).catch(err); } },
    childProcess: { spawn(cmd, args) { cmd = map(cmd); args = args.map((a, i) => (args[0] === "-c" && i === 1 ? map(a) : a === args[args.length - 1] && args.length < 3 ? a : !MAC && a.includes("%HT") ? a.replace("%f", "0") : a)); log.push(["spawn", cmd]);
      if (/qlmanage|mdfind|\/open$/.test(cmd)) { cmd = "/bin/true"; args = []; }
      const p = spawn(cmd, args); p.stdout.setEncoding("utf8"); p.stderr.setEncoding("utf8"); return { stdout: p.stdout, stderr: p.stderr, on: (e, f) => p.on(e, f), kill: async () => p.kill() }; } } } }; };
module.exports.ci = ci;
module.exports.key = async (p) => { try { const s = fs.lstatSync(ci(p)); return s.ino + ":" + s.birthtimeMs; } catch { return ""; } };
