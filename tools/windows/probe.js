(() => {
  if (window.__imeProbe) { window.__imeProbe.reset(); return "reset"; }
  const t0 = performance.now();
  const log = [];
  const ts = () => +(performance.now() - t0).toFixed(1);
  const tgt = (e) => { const el = e.target; return el ? (el.tagName || "") + (el === document.activeElement ? "*" : "") : ""; };
  const rec = (e) => {
    const r = { t: ts(), type: e.type, target: tgt(e) };
    if ("key" in e) { r.key = e.key; r.code = e.code; r.keyCode = e.keyCode; r.isComposing = e.isComposing; r.shift = e.shiftKey; r.repeat = e.repeat; }
    if ("data" in e) r.data = e.data;
    if ("inputType" in e) r.inputType = e.inputType;
    if (e.type.startsWith("mouse") || e.type.startsWith("pointer")) { r.button = e.button; }
    r.defaultPrevented = e.defaultPrevented;
    log.push(r);
  };
  const types = ["compositionstart","compositionupdate","compositionend","keydown","keyup","beforeinput","input","pointerdown","pointerup","mousedown","mouseup","focusin","focusout"];
  for (const ty of types) window.addEventListener(ty, rec, true);
  // bubble-phase pass to record defaultPrevented after React handlers run
  for (const ty of ["keydown"]) window.addEventListener(ty, (e) => log.push({ t: ts(), type: ty + ":after-react", key: e.key, keyCode: e.keyCode, isComposing: e.isComposing, defaultPrevented: e.defaultPrevented }), false);
  const of = window.fetch;
  window.fetch = function (input, init) {
    try {
      const url = typeof input === "string" ? input : input.url;
      if (/ipc\.localhost|^ipc:/.test(url)) {
        const cmd = decodeURIComponent(url.split("/").pop());
        if (!/log|plugin:|event/.test(cmd)) log.push({ t: ts(), type: "ipc", cmd });
      }
    } catch {}
    return of.apply(this, arguments);
  };
  // watch edit textarea presence
  let had = !!document.querySelector("textarea.resize-none.min-h-16");
  new MutationObserver(() => {
    const has = !!document.querySelector("textarea.resize-none.min-h-16");
    if (has !== had) { log.push({ t: ts(), type: has ? "edit-editor-open" : "edit-editor-closed" }); had = has; }
  }).observe(document.body, { childList: true, subtree: true });
  window.__imeProbe = { log, reset() { log.length = 0; log.push({ t: ts(), type: "reset" }); }, dump() { return JSON.stringify(log, null, 0); } };
  return "installed";
})();
