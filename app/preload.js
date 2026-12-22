/* The only bridge between the screens and the Mac */
const { contextBridge, ipcRenderer } = require("electron"); const L = new Map(); let n = 0;
ipcRenderer.on("ev", (_, id, t, v) => { const l = L.get(id); if (!l) return; for (const f of l[t] || []) f(t === "error" ? new Error(v) : v); if (t === "close" || t === "error") L.delete(id); });
const call = (m, f) => async (...a) => { const r = await ipcRenderer.invoke("call", m, f, a); if (r.e) throw new Error(r.e); return r.v; }, mod = (m, fs) => Object.fromEntries(fs.map((f) => [f, call(m, f)]));
contextBridge.exposeInMainWorld("stowMac", {
  os: mod("os", ["info", "platform"]), permissions: mod("permissions", ["state", "request"]), fs: mod("fs", ["mkdir", "rename", "lstat", "exists", "readdir", "readFile", "writeFile", "rm"]), shell: mod("shell", ["trashItem"]),
  childProcess: { spawn(cmd, args) { const id = ++n, l = {}, on = (k, f) => { (l[k] = l[k] || []).push(f); }; L.set(id, l); ipcRenderer.send("spawn", id, cmd, args); return { stdout: { on: (_, f) => on("out", f) }, stderr: { on: (_, f) => on("err", f) }, on: (e, f) => on(e, f), kill: async () => ipcRenderer.send("kill", id) }; } },
});
