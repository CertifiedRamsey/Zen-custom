// zen-custom defaults. The installer adds any of these your profile doesn't
// have yet to its prefs.js, so what you change in about:config stays changed.
// Flip any of these in about:config to turn a feature on or off live.
// (The installer puts this first one in your profile's user.js instead,
// since Zen ignores userChrome.css without it.)
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);

// Thato's requests
user_pref("zen-custom.soft-tiles", true);
user_pref("zen-custom.top-bar", true);
user_pref("zen-custom.folder-icon", true);
user_pref("zen-custom.tight-footer", true);
user_pref("zen-custom.square-tiles", true);
user_pref("zen-custom.essentials-3-cols", true);
user_pref("zen-custom.container-dot", true);
user_pref("zen-custom.hide-container-bar", true);
user_pref("zen-custom.smooth-topbar", true);
user_pref("zen-custom.steady-sidebar", true);
user_pref("zen-custom.ctrl-tab", true);
user_pref("zen-custom.ctrl-tab.delay", 200);
user_pref("zen-custom.ctrl-tab.recent-order", false);
user_pref("zen-custom.tab-monitor", true);
user_pref("zen-custom.folder-style-picker", true);
user_pref("zen-custom.pdf-night", true);
user_pref("zen-custom.pdf-night.on", false);
user_pref("zen-custom.pdf-night.strength", 90);
// Zen setting: new tabs (Ctrl+T, +) open at the bottom of the space.
// Also moves the + New Tab button to the bottom.
user_pref("zen.view.show-newtab-button-top", false);

// Extras, off until wanted
user_pref("zen-custom.compact-tabs", false);
user_pref("zen-custom.hover-close", false);
user_pref("zen-custom.floating-urlbar", false);
user_pref("zen-custom.clean-toolbar", false);
user_pref("zen-custom.clean-newtab", false);

// JS features (run through Sine, see js/README.md)
user_pref("zen-custom.routes-helper", true);
user_pref("zen-custom.space-keys", true);
user_pref("zen-custom.space-keys.flash", true);
user_pref("zen-custom.space-keys.badges", true);
user_pref("zen-custom.space-keys.send", true);
user_pref("zen-custom.private-space", true);
user_pref("zen-custom.private-space.unload-hours", 2);
user_pref("zen-custom.shortcut-guide", true);
user_pref("zen-custom.container-emoji", true);
user_pref("zen-custom.update-warning", true);
user_pref("zen-custom.update-warning.zen-custom.hours", 120);
user_pref("zen-custom.update-warning.zen.hours", 12);
user_pref("zen-custom.update-warning.sine.hours", 24);
user_pref("zen-custom.memory-guard", true);
user_pref("zen-custom.memory-guard.sleep-mb", 1000);
user_pref("zen-custom.memory-guard.idle-min", 10);
user_pref("zen-custom.essentials-guest", true);
user_pref("zen-custom.fake-terminal", true);
user_pref("zen-custom.sign-in", true);
user_pref("zen-custom.sign-in.hints", true);
user_pref("zen-custom.easel-keys", true);
user_pref("zen-custom.easel-keys.double-ms", 350);
