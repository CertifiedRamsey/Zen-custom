// ==UserScript==
// @name           zen-custom: Easel keys
// @description    Ctrl+Shift+E opens Zen Easel; Ctrl+Shift+E E starts a new board.
// @include        main
// ==/UserScript==
//
// Zen Easel (its own Sine mod, which install.ps1 adds) tells you in the
// Library to press Ctrl+Shift+E, but doesn't set that key up. This does:
//   Ctrl+Shift+E     go to the board that's open, or open your last one
//   Ctrl+Shift+E E   (keep Ctrl+Shift held, tap E twice) a new, blank board
// A single tap waits a moment (zen-custom.easel-keys.double-ms, 350) to see
// whether a second one follows; holding E down doesn't count as a second tap.
// It takes Ctrl+Shift+E from Firefox's Network tool for web developers,
// which F12 > Network still opens. Switch off with zen-custom.easel-keys =
// false (read on each key press, no restart). Does nothing until Easel runs.
//
// Light on memory and CPU: one key listener and, for a moment after a tap,
// one timer.

(() => {
  "use strict";

  // Sine can run a script twice in the same window.
  const loadedMark = "zc-loaded-easelKeys";
  if (document.documentElement.hasAttribute(loadedMark)) return;
  document.documentElement.setAttribute(loadedMark, "");

  const PREF = "zen-custom.easel-keys";
  const DOUBLE_MS = "zen-custom.easel-keys.double-ms";

  const run = (what, fn) => {
    try {
      Promise.resolve(fn()).catch(err => console.error(`[zen-custom easel keys] Couldn't ${what}:`, err));
    } catch (err) {
      console.error(`[zen-custom easel keys] Couldn't ${what}:`, err);
    }
  };

  let pending = null; // timer of a first tap that may still get its second
  let lastStamp = 0;

  // Capture phase on the window, so a page (or Firefox's own key) can't take
  // it first. The same key press can come back from the page; it's ignored then.
  window.addEventListener("keydown", e => {
    if (e.code !== "KeyE" || !e.ctrlKey || !e.shiftKey || e.altKey || e.metaKey || e.getModifierState("AltGraph")) return;
    const easel = window.gZenEaselHost;
    if (!easel || !Services.prefs.getBoolPref(PREF, true)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat || e.timeStamp === lastStamp) return; // held down, or the page's copy
    lastStamp = e.timeStamp;

    if (pending) {
      clearTimeout(pending);
      pending = null;
      run("make a new board", () => easel.createEasel());
      return;
    }
    const wait = Math.min(Math.max(Services.prefs.getIntPref(DOUBLE_MS, 350), 150), 1000);
    pending = setTimeout(() => {
      pending = null;
      run("open Easel", () => easel.openEasel());
    }, wait);
  }, true);

  window.addEventListener("unload", () => clearTimeout(pending), { once: true });
})();
