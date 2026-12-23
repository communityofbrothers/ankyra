/* Stow: the Bin, on its own screen. You can look through it and put things back. Nothing can be deleted from here. */
(() => {
const S = globalThis.Stow, { h, icon, fileIcon, btn, ib } = S;
S.views.bin = (A) => {
  const body = h("div.scroll"), foot = h("div.selbar.keep", { hidden: true }), el = h("div.stack", body, foot), sel = new Set(); let data = null, show = 100, my = 0, find = "", putting = false;
  /* Where each thing was: Stow's own record first, then Finder's note */
  const whence = (x) => { for (const k of A.history) if (k.kind === "bin") for (const i of k.items) if (i.id === x.id && !i.back) return i.from; return x.from; };
  async function load() { const n = ++my; const b = await A.lookInBin(); if (n !== my) return; b.items.forEach((x) => { x.was = whence(x); x.d = x.was ? S.dirname(x.was) : ""; }); data = b; for (const p of sel) if (!b.items.some((x) => x.p === p)) sel.delete(p); paint(); }
  async function back(xs) {
    if (putting) return; putting = true;
    try {
      let dir = ""; const lost = xs.filter((x) => !x.was || S.mayTouch(x.was, A.be.home)); if (lost.length) { dir = await A.pickFolder(lost.length === 1 ? `Where should “${lost[0].n}” go?` : `Where should these ${S.num(lost.length)} go?`); if (!dir) return; }
      const done = [], failed = []; await A.work("files", xs.length, async (step) => { for (const [i, x] of xs.entries()) { const to = lost.includes(x) ? S.join(dir, x.n) : x.was; try { done.push(await A.be.restore(x.p, to)); for (const k of A.history) if (k.kind === "bin") { const it = k.items.find((v) => v.id === x.id && !v.back); if (it) { it.back = done[done.length - 1]; if (k.items.every((v) => v.back)) k.undone = true; } } } catch (e) { failed.push({ p: x.p, why: S.sayError(e) }); } step(i + 1, xs.length); } });
      A.keep(); sel.clear(); await A.readIn([...new Set(done.map(S.dirname))]);
      if (done.length) S.toast(done.length === 1 ? `“${S.basename(done[0])}” is back in ${A.short(S.dirname(done[0]))}` : `${S.plural(done.length, "item")} put back`, done.length === 1 ? { label: "Show it", fn: () => A.go("files", { dir: S.dirname(done[0]), show: done[0] }) } : {}); if (failed.length) S.toast(A.why(failed), { bad: true });
    } finally { putting = false; await load(); }
  }
  const ask = () => h("div.hero", h("div.ring.plain", icon("bin", 56)), h("h2", "The Bin needs your say-so"), h("p", "macOS keeps the Bin private until you switch on Full Disk Access for Stow. It's a one-off."), h("ol.steps3", h("li", "Open System Settings with the button below."), h("li", "Switch on ", h("b", "Stow"), " in the list. If it isn't there, press + and choose Stow from Applications."), h("li", "Choose Quit & Reopen when macOS asks.")), h("div.peek-row", btn("Open System Settings", "open", () => A.be.pane("full").catch((e) => S.toast(S.sayError(e), { bad: true })), "go big"), btn("Check again", "refresh", () => load())), h("p.dim", "Already switched on? Take Stow out of the list with −, add it again with +, then reopen Stow."));
  function paint() {
    if (!data) { body.replaceChildren(h("p.note", "Looking in the Bin")); foot.hidden = true; return; } const all = data.items, top = body.scrollTop;
    if (data.locked) { body.replaceChildren(ask()); foot.hidden = true; A.sub(""); return; } const bytes = all.reduce((t, x) => t + x.s, 0); A.sub(all.length ? `${S.plural(all.length, "item")}, ${S.size(bytes)}` : "");
    if (!all.length) { body.replaceChildren(h("div.hero", h("div.ring.plain", icon("check", 56)), h("h2", "The Bin is empty"), h("p", "Anything you bin will wait here until you empty it."))); foot.hidden = true; return; }
    const hits = find ? all.filter((x) => S.fold(x.n).includes(find)) : all, old = body.querySelector("input"), keep = old && document.activeElement === old;
    const i = old || h("input.binfind", { type: "text", placeholder: "Find in the Bin", "aria-label": "Find in the Bin", autocomplete: "off", spellcheck: "false" }); if (!old) i.addEventListener("input", () => { find = S.fold(i.value.trim()); show = 100; paint(); });
    const row = (x) => { const on = sel.has(x.p); return h("div.crow", { title: x.n }, h("button.tick", { type: "button", role: "checkbox", "aria-checked": String(on), "aria-label": x.n, class: on ? "on" : "", onclick: () => { on ? sel.delete(x.p) : sel.add(x.p); paint(); } }, on ? icon("check", 16) : null), fileIcon(x), h("span.cp", h("b", x.n), h("span", `${x.was ? "Was in " + A.short(x.d) : "Stow can't tell where this was"}. Binned ${S.ago(x.at)}`)), h("span.cd", S.size(x.s)), x.t === "f" && ib("Quick look", "eye", () => A.look(x)), btn("Put back", "undo", () => back([x]), "small")); };
    body.replaceChildren(h("p.lead", "Everything in the Bin, newest first. To empty it for good, right-click the Bin in your Dock and choose Empty Bin. Stow never deletes anything itself."), i, h("section.grp.open", h("div.rows", hits.length ? hits.slice(0, show).map(row) : h("p.note", "Nothing in the Bin has a name like that."), hits.length > show && h("div.more", btn(`Show ${S.num(Math.min(200, hits.length - show))} more`, null, () => { show += 200; paint(); })))));
    if (keep) i.focus(); body.scrollTop = top; const c = all.filter((x) => sel.has(x.p)); foot.hidden = !c.length; if (c.length) foot.replaceChildren(h("div.selinfo", h("b", S.plural(c.length, "item")), h("span", S.size(c.reduce((t, x) => t + x.s, 0)))), btn("Untick all", null, () => { sel.clear(); paint(); }, "wide"), btn(`Put back ${S.num(c.length)}`, "undo", () => back(c), "go"));
  }
  const focus = () => { if (!putting) load(); }; addEventListener("focus", focus);
  return { el, title: "Bin", enter: () => { paint(); load(); }, update: () => {}, leave: () => { my++; removeEventListener("focus", focus); } };
};
})();
