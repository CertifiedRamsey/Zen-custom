// ==UserScript==
// @name           zen-custom: Easel keys
// @description    Ctrl+Shift+E opens Zen Easel; Ctrl+Shift+Alt+E starts a new board.
// @include        main
// ==/UserScript==
//
// Zen Easel (its own Sine mod, which install.ps1 adds) tells you in the
// Library to press Ctrl+Shift+E, but doesn't set that key up. This does:
//   Ctrl+Shift+E      go to the board that's open, or open your last one
//   Ctrl+Shift+Alt+E  a new, blank board
// It takes Ctrl+Shift+E from Firefox's Network tool for web developers,
// which F12 > Network still opens. Switch off with zen-custom.easel-keys =
// false (read on each key press, no restart). Does nothing until Easel runs.
//
// Light on memory and CPU: one key listener, nothing else.

(() => {
  "use strict";

  // Sine can run a script twice in the same window.
  const loadedMark = "zc-loaded-easelKeys";
  if (document.documentElement.hasAttribute(loadedMark)) return;
  document.documentElement.setAttribute(loadedMark, "");

  const PREF = "zen-custom.easel-keys";

  // Capture phase on the window, so a page (or Firefox's own key) can't take
  // it first. The same key press can come back from the page; it's ignored then.
  let lastStamp = 0;
  window.addEventListener("keydown", e => {
    if (e.code !== "KeyE" || !e.ctrlKey || !e.shiftKey || e.metaKey || e.getModifierState("AltGraph")) return;
    const easel = window.gZenEaselHost;
    if (!easel || !Services.prefs.getBoolPref(PREF, true)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat || e.timeStamp === lastStamp) return;
    lastStamp = e.timeStamp;
    try {
      if (e.altKey) {
        Promise.resolve(easel.createEasel()).catch(err => console.error("[zen-custom easel keys] Couldn't make a new board:", err));
      } else {
        easel.openEasel();
      }
    } catch (err) {
      console.error("[zen-custom easel keys] Couldn't open Easel:", err);
    }
  }, true);
})();
