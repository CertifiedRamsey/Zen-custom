// zen-custom extras for Zen Easel (about:easel).
//
// Written for zen-custom. Easel itself is trashshii007/zen-easel, which has no licence,
// so none of its code is copied here: install/easel.ps1 downloads Easel at the pinned
// commit, puts this file in its modules folder and adds one line to its loader
// (page/easel-boot.js) so this runs after Easel's own modules. Everything below works by
// wrapping methods of Easel's classes. Each wrap checks that the method still exists and
// is skipped (with a console note) if an Easel update renamed it, so Easel keeps working.
//
// What it adds:
// - Text: dragging a CORNER of a text box (the heading too) scales the lettering, so it
//   can be made smaller or bigger. The left/right edge handles still change only the
//   wrap width. Alt+corner keeps Easel's old wrap-only behaviour. Ctrl+Shift+, and
//   Ctrl+Shift+. shrink and grow the selected text. Two smaller sizes ("Small", "Tiny")
//   join the size list.
// - New boards: the heading size (or no heading) and whether a board starts as an
//   infinite canvas are settings.
// - Toolbar: drag its grip to move it to any edge (bottom, top, left, right, corners);
//   the chevron (or the \ key) folds it away; right-click it or press the gear for
//   settings: show, hide and reorder tools, extra buttons (hand, undo, redo, zoom to
//   fit, export), size.
// - Backups: a copy of each board is kept as you work, and "Restore an earlier version"
//   brings one back.
//
// Settings live in about:config under zen-custom.easel.*; they are read each time they
// are used, so changes apply straight away.

"use strict";

(function () {
    if (window.ZenCustomEasel) return;

    const LOG = "[zen-custom easel]";
    const P = "zen-custom.easel.";
    // Master switch: false = plain Easel (reload the board's tab).
    try { if (!Services.prefs.getBoolPref(P + "extras", true)) return; } catch { }

    /* ------------------------------------------------------------------ prefs */

    const pref = {
        bool(name, def) { try { return Services.prefs.getBoolPref(P + name, def); } catch { return def; } },
        int(name, def) { try { return Services.prefs.getIntPref(P + name, def); } catch { return def; } },
        str(name, def) { try { return Services.prefs.getStringPref(P + name, def); } catch { return def; } },
        set(name, value) {
            try {
                if (typeof value === "boolean") Services.prefs.setBoolPref(P + name, value);
                else if (typeof value === "number") Services.prefs.setIntPref(P + name, value);
                else Services.prefs.setStringPref(P + name, String(value));
            } catch (e) { console.warn(LOG, "could not save", name, e); }
        },
        reset(name) { try { Services.prefs.clearUserPref(P + name); } catch { } }
    };

    const DOCKS = ["bottom-left", "bottom", "bottom-right", "left", "right", "top-left", "top", "top-right"];
    const SIZES = ["compact", "normal", "large"];
    // Easel's own tools, in its order, plus ours. "hand" is a mode; the rest are buttons.
    const BUILTIN = ["pointer", "image", "text", "ellipse", "rectangle", "triangle", "line", "arrow", "pen"];
    const EXTRAS = {
        hand: { label: "Hand (pan)", title: "Hand: drag to move around (H)", key: "KeyH" },
        undo: { label: "Undo", title: "Undo (Ctrl+Z)" },
        redo: { label: "Redo", title: "Redo (Ctrl+Y)" },
        fit: { label: "Zoom to fit", title: "Zoom to fit (Ctrl+1)" },
        export: { label: "Export PNG", title: "Export as PNG (Ctrl+Shift+S)" }
    };
    const LABELS = {
        pointer: "Select", image: "File", text: "Text", ellipse: "Ellipse", rectangle: "Rectangle",
        triangle: "Triangle", line: "Line", arrow: "Arrow", pen: "Pen"
    };
    const DEFAULT_ITEMS = ["pointer", "hand", ...BUILTIN.slice(1)];
    const ALL_ITEMS = [...BUILTIN, ...Object.keys(EXTRAS)];

    const ICONS = {
        hand: '<path d="M8.5 12.5 V6.2 a1.4 1.4 0 0 1 2.8 0 V11 M11.3 10.5 V4.9 a1.4 1.4 0 0 1 2.8 0 V11 M14.1 10.8 V6.4 a1.4 1.4 0 0 1 2.8 0 V14 c0 3.6 -2.4 6 -5.8 6 c-2.4 0 -3.8 -1.1 -5 -3 L4.4 13.4 a1.4 1.4 0 0 1 2.3 -1.6 L8.5 14" fill="none" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>',
        undo: '<path d="M9 7 L4.5 11.5 L9 16 M5 11.5 H14.5 a5 5 0 0 1 0 10 H11" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
        redo: '<path d="M15 7 L19.5 11.5 L15 16 M19 11.5 H9.5 a5 5 0 0 0 0 10 H13" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
        fit: '<path d="M4 9 V4 H9 M15 4 H20 V9 M20 15 V20 H15 M9 20 H4 V15" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
        export: '<path d="M12 4 V15 M7.5 10.5 L12 15 L16.5 10.5 M5 19.5 H19" fill="none" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
        grip: '<circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/>',
        fold: '<path d="M8 10 L12 14 L16 10" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
        gear: '<path d="M4 7 H11 M15 7 H20 M4 17 H7 M11 17 H20" fill="none" stroke-width="1.8" stroke-linecap="round"/><circle cx="13" cy="7" r="2.2" fill="none" stroke-width="1.8"/><circle cx="9" cy="17" r="2.2" fill="none" stroke-width="1.8"/>'
    };

    function readItems() {
        const raw = pref.str("toolbar-items", "");
        if (!raw) return DEFAULT_ITEMS.slice();
        try {
            const list = JSON.parse(raw);
            if (!Array.isArray(list)) throw new Error("not a list");
            const clean = [...new Set(list.filter(id => ALL_ITEMS.includes(id)))];
            // Select can never be hidden: without it nothing on the board can be picked up.
            if (!clean.includes("pointer")) clean.unshift("pointer");
            return clean;
        } catch (e) {
            console.warn(LOG, "zen-custom.easel.toolbar-items is not a valid list, using the default", e);
            return DEFAULT_ITEMS.slice();
        }
    }

    /* ------------------------------------------------------------- wrapping */

    const skipped = [];
    // Wraps proto[name]. `make(original)` returns the replacement. Missing method = skip.
    function wrap(proto, name, make) {
        if (!proto || typeof proto[name] !== "function") {
            skipped.push(name);
            return false;
        }
        const original = proto[name];
        proto[name] = make(original);
        return true;
    }
    // A wrap must never break Easel: any error in our part is logged and Easel's own
    // behaviour carries on.
    function safe(fn, what) {
        try { return fn(); } catch (e) { console.error(LOG, what, e); return undefined; }
    }

    const Objects = window.ZenEaselObjects;
    const Canvas = window.ZenEaselCanvas;
    const Tools = window.ZenEaselTools;
    if (!Objects || !Canvas || !Tools) {
        console.error(LOG, "Easel's modules are not loaded; extras are off");
        return;
    }

    /* ------------------------------------------------------- text sizes (1) */

    // Two sizes below Body. Easel's list is exported and read live by the size menu.
    safe(() => {
        const styles = Objects.TEXT_STYLES;
        const byKey = Objects.TEXT_STYLE_BY_KEY;
        if (!Array.isArray(styles) || !(byKey instanceof Map)) { skipped.push("TEXT_STYLES"); return; }
        for (const extra of [{ key: "small", label: "Small", size: 22 }, { key: "tiny", label: "Tiny", size: 16 }]) {
            if (byKey.has(extra.key)) continue;
            styles.unshift(extra);
            byKey.set(extra.key, extra);
        }
        styles.sort((a, b) => a.size - b.size);
    }, "adding text sizes");

    const MIN_FONT = 6;
    const MAX_FONT = 2000;
    const clampFont = size => Math.min(MAX_FONT, Math.max(MIN_FONT, Math.round(size * 10) / 10));

    /* ---------------------------------------------- text resize from corners */

    wrap(Canvas.prototype, "_updateResize", original => function (drag, world, e) {
        original.call(this, drag, world, e);
        safe(() => {
            const handle = drag.handle || "";
            const corner = (handle.includes("w") || handle.includes("e")) &&
                (handle.includes("n") || handle.includes("s"));
            if (!corner || (e && e.altKey) || !pref.bool("text-corner-scales", true)) return;

            const box = drag.box;
            const single = drag.originals.length === 1;
            for (const original of drag.originals) {
                if (original.type !== "text") continue;
                const obj = this._byId(original.id);
                if (!obj) continue;
                // Easel has already set the new width from the pointer; the lettering
                // follows it in proportion, so the box keeps its shape.
                const scale = Math.max(obj.w, 1) / Math.max(original.w, 1);
                const size = clampFont(original.text.fontSize * scale);
                const used = size / original.text.fontSize;
                obj.text.fontSize = size;
                obj.w = Math.max(original.w * used, 1);
                obj.h = this.renderer.measureTextHeight(obj);
                if (single) {
                    // Pin the corner opposite the one being dragged.
                    obj.x = handle.includes("w") ? original.x + original.w - obj.w : original.x;
                    obj.y = handle.includes("n") ? original.y + original.h - obj.h : original.y;
                }
                // In a group, Easel has already placed it the same way as the shapes.
            }
            this.renderer.invalidateInkCache?.();
            this._paint();
        }, "scaling text");
    });

    // Ctrl+Shift+, / . : smaller / bigger text, for the selection or the box being typed in.
    function stepText(canvas, direction) {
        const ids = [...canvas.selection].filter(id => canvas._byId(id)?.type === "text");
        const editing = canvas.host.textEditor?.isEditing ? canvas.host.textEditor.editing : null;
        if (!ids.length && editing) ids.push(editing);
        if (!ids.length) return false;
        const first = canvas._byId(ids[0]);
        const size = clampFont(first.text.fontSize * (direction > 0 ? 1.15 : 1 / 1.15));
        canvas.setSelectionText({ fontSize: size });
        if (canvas.host.tools) canvas.host.tools.fontSize = size;
        canvas.host.textControls?.sync?.();
        return true;
    }

    /* ------------------------------------------------------------ new boards */

    wrap(Canvas.prototype, "setDocument", original => function (doc) {
        safe(() => {
            // A board that has never been opened: no objects and no heading decision yet.
            const brandNew = doc && Array.isArray(doc.objects) && doc.objects.length === 0 &&
                doc.titleObjectId === undefined;
            if (!brandNew) return;
            if (pref.bool("start-infinite", true)) {
                doc.canvasMode = "infinite";
                // The store compares against how the board was born to decide whether an
                // untouched board can be thrown away on close; keep that working.
                const born = this.host.store && this.host.store._pristine;
                if (born && typeof born === "object") born.canvasMode = "infinite";
            }
        }, "new board mode");
        return original.call(this, doc);
    });

    // Easel throws away a board nobody has touched (only the untitled heading on it) and
    // never saves it. Resizing, moving or restyling that heading counts as a touch, so
    // the change is kept. Snapshot taken when the heading is made.
    const bornHeading = new WeakMap();

    wrap(Canvas.prototype, "_ensureTitleHeading", original => function (doc) {
        const style = pref.str("heading", "h1");
        if (style === "none") {
            // "" = decided, no heading. Easel only adds one while the id is undefined.
            doc.titleObjectId = "";
            return;
        }
        original.call(this, doc);
        safe(() => {
            const heading = doc.objects.find(o => o.id === doc.titleObjectId);
            const wanted = Objects.TEXT_STYLE_BY_KEY.get(style);
            if (!heading || !wanted || heading.text.fontSize === wanted.size) return;
            const centre = heading.x + heading.w / 2;
            const scale = wanted.size / heading.text.fontSize;
            heading.text.fontSize = wanted.size;
            heading.w = Math.round(heading.w * Math.min(1, Math.max(scale, 0.5)));
            heading.x = Math.round(centre - heading.w / 2);
            heading.h = this.renderer.measureTextHeight(heading);
        }, "heading size");
        safe(() => {
            const heading = doc.objects.find(o => o.id === doc.titleObjectId);
            if (heading) bornHeading.set(doc, JSON.stringify(heading));
        }, "heading snapshot");
    });

    /* ------------------------------------------------------------- hand tool */

    wrap(Canvas.prototype, "_onPointerDown", original => function (e) {
        const hand = this.host.tools?.active === "hand" && e.button === 0;
        if (!hand) return original.call(this, e);
        const held = this._spaceHeld;
        this._spaceHeld = true;   // Easel's own Space+drag pan
        try { return original.call(this, e); } finally { this._spaceHeld = held; }
    });

    /* -------------------------------------------------------------- keyboard */

    wrap(Canvas.prototype, "handleKeyDown", original => function (e) {
        const mine = safe(() => {
            if (!this.doc) return false;
            const editing = this.host.textEditor?.isEditing;
            const target = e.composedPath ? e.composedPath()[0] : null;
            const name = target?.localName?.toLowerCase() || "";
            const inField = ["input", "textarea", "select"].includes(name);
            if (e.ctrlKey && e.shiftKey && !e.altKey && (e.code === "Comma" || e.code === "Period")) {
                if (inField && !editing) return false;
                return stepText(this, e.code === "Period" ? 1 : -1);
            }
            if (editing || inField || e.ctrlKey || e.altKey || e.metaKey) return false;
            if (e.code === "Backslash" && !e.shiftKey) {
                ZC.setCollapsed(this.host, !pref.bool("toolbar-collapsed", false));
                return true;
            }
            if (e.code === "KeyH" && !e.shiftKey && name !== "button") {
                this.host.tools?.setActive("hand");
                return true;
            }
            return false;
        }, "keys");
        return mine ? true : original.call(this, e);
    });

    /* --------------------------------------------------------------- toolbar */

    wrap(Tools.prototype, "setActive", original => function (id) {
        if (id === "hand") {
            this.active = "hand";
            this._syncActive();
            this.host.viewport.focus({ preventScroll: true });
            return;
        }
        return original.call(this, id);
    });

    wrap(Tools.prototype, "render", original => function () {
        original.call(this);
        safe(() => ZC.decorate(this), "toolbar");
    });

    // Popups (colour and stroke) open away from the edge the toolbar sits on.
    wrap(Tools.prototype, "_showPopup", original => function (anchor, children) {
        original.call(this, anchor, children);
        safe(() => ZC.placePopup(this), "popup position");
    });

    // Our entries in the board's right-click menu.
    wrap(Tools.prototype, "showContextMenu", original => function (screenPoint, hit, worldPoint) {
        original.call(this, screenPoint, hit, worldPoint);
        safe(() => ZC.extendMenu(this, hit), "menu");
    });

    const ZC = {
        icon(tools, name) { return tools._icon(ICONS[name]); },

        decorate(tools) {
            const host = tools.host;
            if (!host._zcKeys) {
                // Easel's text editor stops its keys from reaching the board, so the
                // size keys are caught first, here, while typing.
                host._zcKeys = true;
                host.shadowRoot.addEventListener("keydown", e => {
                    if (!(e.ctrlKey && e.shiftKey && !e.altKey && (e.code === "Comma" || e.code === "Period"))) return;
                    if (!host.textEditor?.isEditing || !host.canvas) return;
                    if (safe(() => stepText(host.canvas, e.code === "Period" ? 1 : -1), "text size keys")) {
                        e.preventDefault();
                        e.stopPropagation();
                    }
                }, true);
            }
            const bar = tools.root;
            ZC.injectStyle(host);
            bar.classList.add("zc-toolbar");
            const group = bar.querySelector(".easel-tool-group");
            if (!group) return;

            // Our buttons, made once per render.
            for (const [id, spec] of Object.entries(EXTRAS)) {
                if (tools._buttons.has(id)) continue;
                const button = tools.el("button", {
                    className: "easel-tool zc-tool",
                    type: "button",
                    title: spec.title,
                    dataset: { tool: id },
                    onclick: () => ZC.runExtra(tools, id)
                }, [ZC.icon(tools, id)]);
                // Only the hand is a mode, so only it joins the "which tool is on" set.
                if (id === "hand") tools._buttons.set(id, button);
                else (tools._zcExtras ||= new Map()).set(id, button);
            }

            // Order and visibility.
            const items = readItems();
            const all = new Map([...tools._buttons, ...(tools._zcExtras || [])]);
            for (const button of all.values()) button.remove();
            for (const id of items) { const b = all.get(id); if (b) group.appendChild(b); }

            // Grip at the start, fold and gear at the end.
            bar.querySelector(".zc-grip")?.remove();
            bar.querySelector(".zc-end")?.remove();
            const grip = tools.el("div", { className: "zc-grip", title: "Drag to move the toolbar" }, [ZC.icon(tools, "grip")]);
            bar.prepend(grip);
            const fold = tools.el("button", {
                className: "easel-tool zc-fold", type: "button", title: "Fold the toolbar away (\\)",
                onclick: e => { e.stopPropagation(); ZC.setCollapsed(host, !pref.bool("toolbar-collapsed", false)); }
            }, [ZC.icon(tools, "fold")]);
            const gear = tools.el("button", {
                className: "easel-tool zc-gear", type: "button", title: "Easel settings",
                onclick: e => { e.stopPropagation(); ZC.toggleSettings(tools, gear); }
            }, [ZC.icon(tools, "gear")]);
            bar.append(tools.el("div", { className: "zc-end" }, [gear, fold]));

            ZC.dragToMove(tools, grip);
            if (!bar._zcMenu) {
                bar._zcMenu = true;
                bar.addEventListener("contextmenu", e => {
                    e.preventDefault();
                    e.stopPropagation();
                    ZC.toggleSettings(tools, gear, true);
                });
                // A folded toolbar opens again on a click anywhere on it.
                bar.addEventListener("click", e => {
                    if (bar.classList.contains("is-collapsed") && !e.target.closest(".zc-grip")) {
                        e.stopPropagation();
                        ZC.setCollapsed(host, false);
                    }
                }, true);
            }
            ZC.applyLayout(host);
            tools._syncActive();
        },

        runExtra(tools, id) {
            const canvas = tools.host.canvas;
            if (id === "hand") return tools.setActive(tools.active === "hand" ? "pointer" : "hand");
            if (id === "undo") canvas.undo();
            else if (id === "redo") canvas.redo();
            else if (id === "fit") canvas.zoomToFit();
            else if (id === "export") tools._export("png");
            tools.host.viewport.focus({ preventScroll: true });
        },

        applyLayout(host) {
            const bar = host.toolbar;
            if (!bar) return;
            let dock = pref.str("toolbar-dock", "bottom-left");
            if (!DOCKS.includes(dock)) dock = "bottom-left";
            let size = pref.str("toolbar-size", "normal");
            if (!SIZES.includes(size)) size = "normal";
            bar.dataset.zcDock = dock;
            bar.dataset.zcSize = size;
            bar.classList.toggle("is-vertical", dock === "left" || dock === "right");
            bar.classList.toggle("is-collapsed", pref.bool("toolbar-collapsed", false));
            // The topbar can be hidden by Easel's own pref; top docks sit under it if not.
            const topbar = host.topbar;
            const offset = topbar && !host.topbarHidden ? topbar.offsetHeight : 0;
            bar.style.setProperty("--zc-top", `${offset + 14}px`);
            host.chromeChanged?.();
        },

        setCollapsed(host, collapsed) {
            pref.set("toolbar-collapsed", !!collapsed);
            host.tools?.closePopup?.();
            ZC.closeSettings(host);
            ZC.applyLayout(host);
        },

        // Drag the grip; let go near an edge or corner and the toolbar settles there.
        dragToMove(tools, grip) {
            const host = tools.host;
            grip.addEventListener("pointerdown", e => {
                if (e.button !== 0) return;
                e.preventDefault();
                e.stopPropagation();
                const bar = tools.root;
                const area = host.viewport.getBoundingClientRect();
                const start = bar.getBoundingClientRect();
                const dx = e.clientX - start.left, dy = e.clientY - start.top;
                tools.closePopup?.();
                ZC.closeSettings(host);
                grip.setPointerCapture(e.pointerId);
                bar.classList.add("is-dragging");
                const hint = tools.el("div", { className: "zc-dock-hint" });
                host.shadowRoot.querySelector(".easel-root")?.appendChild(hint);
                let dock = bar.dataset.zcDock;

                const nearest = (x, y) => {
                    const fx = (x - area.left) / area.width, fy = (y - area.top) / area.height;
                    const col = fx < 0.33 ? "left" : fx > 0.67 ? "right" : "mid";
                    const row = fy < 0.33 ? "top" : fy > 0.67 ? "bottom" : "mid";
                    if (row === "mid") return col === "mid" ? dock : col;
                    if (col === "mid") return row;
                    return `${row}-${col}`;
                };
                const move = ev => {
                    bar.style.left = `${ev.clientX - dx - area.left}px`;
                    bar.style.top = `${ev.clientY - dy - area.top + (area.top - host.getBoundingClientRect().top)}px`;
                    bar.style.right = bar.style.bottom = "auto";
                    bar.style.translate = "none";
                    dock = nearest(ev.clientX, ev.clientY);
                    hint.dataset.zcDock = dock;
                    host.chromeChanged?.();
                };
                const up = () => {
                    grip.removeEventListener("pointermove", move);
                    grip.removeEventListener("pointerup", up);
                    grip.removeEventListener("pointercancel", up);
                    bar.classList.remove("is-dragging");
                    for (const k of ["left", "top", "right", "bottom", "translate"]) bar.style[k] = "";
                    hint.remove();
                    pref.set("toolbar-dock", dock);
                    ZC.applyLayout(host);
                    host.viewport.focus({ preventScroll: true });
                };
                grip.addEventListener("pointermove", move);
                grip.addEventListener("pointerup", up);
                grip.addEventListener("pointercancel", up);
            });
        },

        placePopup(tools) {
            const popup = tools._popup?.element;
            const bar = tools.root;
            if (!popup || !bar) return;
            const dock = bar.dataset.zcDock || "bottom-left";
            if (dock === "left" || dock === "right") {
                const anchor = tools._popup.anchor;
                const area = tools.host.viewport.getBoundingClientRect();
                popup.style.bottom = "auto";
                popup.style.left = dock === "left" ? `calc(100% + 10px)` : "auto";
                popup.style.right = dock === "right" ? `calc(100% + 10px)` : "auto";
                const barRect = bar.getBoundingClientRect();
                const h = popup.offsetHeight;
                let top = anchor.offsetTop;
                top = Math.min(top, area.bottom - 8 - barRect.top - h);
                top = Math.max(top, area.top + 8 - barRect.top);
                popup.style.top = `${top}px`;
            } else if (dock.startsWith("top")) {
                popup.style.bottom = "auto";
                popup.style.top = "calc(100% + 10px)";
            }
        },

        extendMenu(tools, hit) {
            const menu = tools._menu;
            if (!menu) return;
            const add = (label, action, hint) => {
                menu.appendChild(tools.el("button", {
                    className: "easel-menu-item", type: "button",
                    onclick: () => { tools.closeMenu(); action(); }
                }, [
                    tools.el("span", { className: "easel-menu-label", textContent: label }),
                    hint ? tools.el("span", { className: "easel-menu-hint", textContent: hint }) : null
                ]));
            };
            const canvas = tools.host.canvas;
            const texts = [...canvas.selection].filter(id => canvas._byId(id)?.type === "text");
            menu.appendChild(tools.el("div", { className: "easel-menu-separator" }));
            if (hit && hit.type === "text" && texts.length) {
                add("Smaller text", () => stepText(canvas, -1), "Ctrl+Shift+,");
                add("Bigger text", () => stepText(canvas, 1), "Ctrl+Shift+.");
            }
            if (!hit) {
                add("Restore an earlier version…", () => ZC.openSettings(tools, null, "backups"));
            }
            add("Easel settings…", () => ZC.openSettings(tools, null));
            // Keep it on screen after growing.
            const layer = tools.menuLayer.getBoundingClientRect();
            const rect = menu.getBoundingClientRect();
            if (rect.bottom > layer.bottom) {
                menu.style.top = `${Math.max(0, parseFloat(menu.style.top) - (rect.bottom - layer.bottom) - 4)}px`;
            }
            // Easel hid live web tiles under the menu at its old size; redo it.
            tools._suppressUnderMenu?.();
        },

        /* ------------------------------------------------------ settings panel */

        closeSettings(host) {
            const panel = host._zcSettings;
            if (!panel) return;
            panel.remove();
            host._zcSettings = null;
            host.shadowRoot.removeEventListener("pointerdown", host._zcOutside, true);
            host.chromeChanged?.();
        },

        toggleSettings(tools, anchor, keep) {
            if (tools.host._zcSettings && !keep) return ZC.closeSettings(tools.host);
            ZC.openSettings(tools, anchor);
        },

        openSettings(tools, anchor, focus) {
            const host = tools.host;
            ZC.closeSettings(host);
            tools.closePopup?.();
            const el = tools.el;
            const panel = el("div", { className: "easel-popup zc-settings" });
            host._zcSettings = panel;

            const section = (title, ...kids) => el("section", { className: "zc-section" },
                [el("h3", { textContent: title }), ...kids]);
            const choice = (options, current, onPick) => el("div", { className: "zc-choice" },
                options.map(([value, label]) => el("button", {
                    type: "button", className: value === current ? "is-on" : "", textContent: label,
                    onclick: () => { onPick(value); ZC.openSettings(tools, anchor, focus); }
                })));
            const toggle = (label, name, def, after) => {
                const input = el("input", { type: "checkbox" });
                input.checked = pref.bool(name, def);
                input.addEventListener("change", () => { pref.set(name, input.checked); after?.(); });
                return el("label", { className: "zc-row" }, [input, el("span", { textContent: label })]);
            };

            // Toolbar: where, how big, which tools in which order.
            const dockNames = { "top-left": "↖", top: "↑", "top-right": "↗", left: "←", right: "→", "bottom-left": "↙", bottom: "↓", "bottom-right": "↘" };
            const dock = pref.str("toolbar-dock", "bottom-left");
            const grid = el("div", { className: "zc-dock-grid" });
            for (const d of ["top-left", "top", "top-right", "left", null, "right", "bottom-left", "bottom", "bottom-right"]) {
                grid.appendChild(d ? el("button", {
                    type: "button", className: d === dock ? "is-on" : "", textContent: dockNames[d], title: d.replace("-", " "),
                    onclick: () => { pref.set("toolbar-dock", d); ZC.applyLayout(host); ZC.openSettings(tools, anchor, focus); }
                }) : el("span", { className: "zc-dock-centre", textContent: "Toolbar" }));
            }

            const items = readItems();
            const list = el("ol", { className: "zc-items" });
            const save = next => { pref.set("toolbar-items", JSON.stringify(next)); tools.render(); ZC.openSettings(tools, anchor, focus); };
            const ordered = [...items, ...ALL_ITEMS.filter(id => !items.includes(id))];
            ordered.forEach(id => {
                const on = items.includes(id);
                const box = el("input", { type: "checkbox" });
                box.checked = on;
                box.disabled = id === "pointer";
                box.addEventListener("change", () => {
                    save(box.checked ? [...items, id] : items.filter(x => x !== id));
                });
                const i = items.indexOf(id);
                const moveBy = d => {
                    const next = items.slice();
                    const j = i + d;
                    if (i < 0 || j < 0 || j >= next.length) return;
                    [next[i], next[j]] = [next[j], next[i]];
                    save(next);
                };
                const row = el("li", { className: on ? "" : "is-off", draggable: on ? "true" : "false", dataset: { id } }, [
                    box,
                    ZC.iconFor(tools, id),
                    el("span", { className: "zc-name", textContent: LABELS[id] || EXTRAS[id]?.label || id }),
                    el("button", { type: "button", className: "zc-mini", textContent: "↑", title: "Move up", disabled: !on || i === 0 ? "true" : undefined, onclick: () => moveBy(-1) }),
                    el("button", { type: "button", className: "zc-mini", textContent: "↓", title: "Move down", disabled: !on || i === items.length - 1 ? "true" : undefined, onclick: () => moveBy(1) })
                ]);
                // Drag a row onto another to reorder.
                row.addEventListener("dragstart", e => { e.dataTransfer.setData("text/zc-item", id); e.dataTransfer.effectAllowed = "move"; });
                row.addEventListener("dragover", e => { if (on) { e.preventDefault(); row.classList.add("is-over"); } });
                row.addEventListener("dragleave", () => row.classList.remove("is-over"));
                row.addEventListener("drop", e => {
                    e.preventDefault();
                    const from = e.dataTransfer.getData("text/zc-item");
                    if (!from || from === id || !items.includes(from)) return;
                    const next = items.filter(x => x !== from);
                    next.splice(next.indexOf(id), 0, from);
                    save(next);
                });
                list.appendChild(row);
            });

            const headingNow = pref.str("heading", "h1");
            const headingOptions = [["none", "None"], ...Objects.TEXT_STYLES.slice().reverse().map(s => [s.key, s.label])];

            panel.append(
                el("header", { className: "zc-head" }, [
                    el("strong", { textContent: "Easel settings" }),
                    el("button", { type: "button", className: "zc-mini", textContent: "✕", title: "Close", onclick: () => ZC.closeSettings(host) })
                ]),
                section("Toolbar position", grid,
                    el("p", { className: "zc-note", textContent: "Or drag the dots at the toolbar's start. \\ folds it away." })),
                section("Toolbar size", choice(SIZES.map(s => [s, s[0].toUpperCase() + s.slice(1)]), pref.str("toolbar-size", "normal"),
                    v => { pref.set("toolbar-size", v); ZC.applyLayout(host); })),
                section("Tools (tick to show, drag or arrows to reorder)", list),
                section("New boards",
                    toggle("Start as an infinite canvas", "start-infinite", true),
                    el("div", { className: "zc-row" }, [el("span", { textContent: "Heading size" })]),
                    choice(headingOptions, headingNow, v => pref.set("heading", v))),
                section("Text",
                    toggle("Corner handles scale the lettering (Alt = wrap only)", "text-corner-scales", true)),
                ZC.backupSection(tools),
                el("footer", { className: "zc-foot" }, [
                    el("button", {
                        type: "button", textContent: "Reset to defaults",
                        onclick: () => {
                            for (const n of ["toolbar-dock", "toolbar-size", "toolbar-items", "toolbar-collapsed", "heading", "start-infinite", "text-corner-scales", "backups"]) pref.reset(n);
                            tools.render();
                            ZC.openSettings(tools, anchor, focus);
                        }
                    })
                ])
            );

            host.shadowRoot.querySelector(".easel-root").appendChild(panel);
            ZC.positionSettings(host, panel);
            if (focus === "backups") panel.querySelector(".zc-backups")?.scrollIntoView({ block: "nearest" });

            host._zcOutside = e => {
                const path = e.composedPath();
                if (path.includes(panel) || path.some(n => n.classList?.contains?.("zc-gear"))) return;
                ZC.closeSettings(host);
            };
            host.shadowRoot.addEventListener("pointerdown", host._zcOutside, true);
            host.chromeChanged?.();
        },

        positionSettings(host, panel) {
            const area = host.viewport.getBoundingClientRect();
            const root = host.shadowRoot.querySelector(".easel-root").getBoundingClientRect();
            const bar = host.toolbar.getBoundingClientRect();
            const w = panel.offsetWidth, h = panel.offsetHeight;
            const dock = host.toolbar.dataset.zcDock || "bottom-left";
            let left, top;
            if (dock === "left") { left = bar.right + 10; top = bar.top + bar.height / 2 - h / 2; }
            else if (dock === "right") { left = bar.left - 10 - w; top = bar.top + bar.height / 2 - h / 2; }
            else if (dock.startsWith("top")) { left = bar.right - w; top = bar.bottom + 10; }
            else { left = bar.right - w; top = bar.top - 10 - h; }
            left = Math.min(Math.max(left, area.left + 8), area.right - 8 - w);
            top = Math.min(Math.max(top, area.top + 8), area.bottom - 8 - h);
            panel.style.left = `${left - root.left}px`;
            panel.style.top = `${top - root.top}px`;
        },

        iconFor(tools, id) {
            if (ICONS[id]) return ZC.icon(tools, id);
            const b = tools._buttons.get(id);
            const svg = b && b.querySelector("svg");
            return svg ? svg.cloneNode(true) : tools.el("span");
        },

        /* ------------------------------------------------------------- styles */

        injectStyle(host) {
            if (host.shadowRoot.querySelector("link.zc-style")) return;
            const link = document.createElement("link");
            link.rel = "stylesheet";
            link.className = "zc-style";
            link.href = "chrome://sine/content/zen-easel/modules/zen-custom-easel.css";
            host.shadowRoot.appendChild(link);
        }
    };

    /* --------------------------------------------------------------- backups */

    // A copy of the board file, taken from disk (what Easel last saved), at most every
    // `backup-minutes` while you work, keeping the newest `backups` per board.
    // Folder: <easel storage>\zen-custom-backups\<board id>\<time>.json
    const SAFE_ID = /^[A-Za-z0-9-]+$/;
    const SAFE_ASSET = /^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/;
    const BACKUP_NAME = /^\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d(-[a-z-]+)?\.json$/;
    // The fields Easel's own sweep counts as files a board uses (canvas _assetsOf).
    const assetsOf = doc => {
        const names = new Set();
        for (const obj of Array.isArray(doc?.objects) ? doc.objects : []) {
            for (const n of [obj?.image?.asset, obj?.media?.asset, obj?.file?.asset, obj?.webcard?.asset, obj?.webBrowser?.poster]) {
                if (typeof n === "string" && SAFE_ASSET.test(n) && !n.includes("..")) names.add(n);
            }
        }
        return names;
    };

    const Backups = {
        store() {
            try {
                return ChromeUtils.importESModule("chrome://sine/content/zen-easel/background/store.sys.mjs").EaselStore;
            } catch (e) { console.error(LOG, "store unavailable", e); return null; }
        },
        _under(...parts) {
            const store = Backups.store();
            return store ? PathUtils.join(store.root, ...parts) : null;
        },
        dir(id) { return SAFE_ID.test(id || "") ? Backups._under("zen-custom-backups", id) : null; },
        // Pictures and files the copies use. Easel deletes a board's files once the open
        // board stops naming them, so a copy of the JSON alone could come back without
        // its pictures. Asset names are unique ids, so one pool per board serves every copy.
        pool(id) { return SAFE_ID.test(id || "") ? Backups._under("zen-custom-backups", id, "assets") : null; },
        assetDir(id) { return SAFE_ID.test(id || "") ? Backups._under("assets", id) : null; },
        boardFile(id) { return SAFE_ID.test(id || "") ? Backups._under("easels", `${id}.json`) : null; },
        stamp(date = new Date()) {
            const p = n => String(n).padStart(2, "0");
            return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}_${p(date.getHours())}-${p(date.getMinutes())}-${p(date.getSeconds())}`;
        },
        async list(id) {
            const dir = Backups.dir(id);
            if (!dir || !(await IOUtils.exists(dir))) return [];
            const names = (await IOUtils.getChildren(dir)).map(p => PathUtils.filename(p)).filter(n => BACKUP_NAME.test(n));
            return names.sort().reverse();
        },
        // Copies the board as Easel last saved it. `force` ignores the "keep" setting
        // (the safety copy before a restore); `protect` is never pruned.
        async take(id, { tag = "", force = false, protect = null } = {}) {
            const keep = pref.int("backups", 20);
            if (keep <= 0 && !force) return null;
            const from = Backups.boardFile(id), dir = Backups.dir(id), pool = Backups.pool(id), assets = Backups.assetDir(id);
            if (!from || !dir || !(await IOUtils.exists(from))) return null;
            // Read once, so the copy is one consistent version even if Easel is saving.
            const bytes = await IOUtils.read(from);
            const doc = JSON.parse(new TextDecoder().decode(bytes));
            if (!doc || !Array.isArray(doc.objects)) return null;
            await IOUtils.makeDirectory(pool, { ignoreExisting: true, createAncestors: true });
            for (const name of assetsOf(doc)) {
                const target = PathUtils.join(pool, name);
                if (await IOUtils.exists(target)) continue;
                const source = PathUtils.join(assets, name);
                if (await IOUtils.exists(source)) await IOUtils.copy(source, target).catch(e => console.warn(LOG, "backup skipped a file", name, e));
            }
            const base = `${Backups.stamp()}${tag ? "-" + tag : ""}`;
            let name = `${base}.json`;
            for (let n = 0; n < 20 && await IOUtils.exists(PathUtils.join(dir, name)); n++) name = `${base}-${"bcdefghijklmnopqrstu"[n]}.json`;
            await IOUtils.write(PathUtils.join(dir, name), bytes, { tmpPath: PathUtils.join(dir, name + ".tmp") });
            await Backups.prune(id, Math.max(keep, 1), [name, protect]);
            return name;
        },
        async prune(id, keep, protect = []) {
            const dir = Backups.dir(id), pool = Backups.pool(id);
            const all = await Backups.list(id);
            const kept = [];
            for (const n of all) {
                if (kept.length < keep || protect.includes(n)) kept.push(n);
                else await IOUtils.remove(PathUtils.join(dir, n), { ignoreAbsent: true }).catch(() => { });
            }
            // Files no kept copy uses any more.
            const used = new Set();
            for (const n of kept) {
                try { for (const a of assetsOf(await IOUtils.readJSON(PathUtils.join(dir, n)))) used.add(a); } catch { }
            }
            if (!(await IOUtils.exists(pool))) return;
            for (const p of await IOUtils.getChildren(pool)) {
                if (!used.has(PathUtils.filename(p))) await IOUtils.remove(p, { ignoreAbsent: true }).catch(() => { });
            }
        },
        // Called on every save; does real work at most once per interval per board.
        _last: new Map(),
        maybe(host) {
            const id = host.store?.current?.id;
            if (!id || host.store?.isPristine?.()) return;
            const every = Math.max(1, pref.int("backup-minutes", 10)) * 60000;
            const last = Backups._last.get(id) || 0;
            if (Date.now() - last < every) return;
            Backups._last.set(id, Date.now());
            // After Easel's own write has landed, so the copy is of the latest save.
            window.setTimeout(() => {
                Promise.resolve(host.store.flush?.()).catch(() => { }).then(() => Backups.take(id))
                    .catch(e => console.error(LOG, "backup failed", e));
            }, 1500);
        },
        async restore(host, name) {
            const store = host.store;
            const id = store?.current?.id;
            const dir = Backups.dir(id), file = Backups.boardFile(id), pool = Backups.pool(id), assets = Backups.assetDir(id);
            if (!dir || !file || !BACKUP_NAME.test(name)) throw new Error("bad backup name");
            // Read and check the copy before anything is touched.
            const bytes = await IOUtils.read(PathUtils.join(dir, name));
            const raw = JSON.parse(new TextDecoder().decode(bytes));
            if (!raw || !Array.isArray(raw.objects)) throw new Error("that backup is not a board");
            if (raw.id && raw.id !== id) throw new Error("that backup belongs to another board");
            await store.flush?.();
            // A safety copy of how the board is now, whatever the "keep" setting says.
            const safety = await Backups.take(id, { tag: "before-restore", force: true, protect: name });
            if (!safety) throw new Error("could not keep a copy of the board as it is now");
            // Put back any picture or file the copy uses that Easel has since deleted.
            await IOUtils.makeDirectory(assets, { ignoreExisting: true, createAncestors: true });
            for (const a of assetsOf(raw)) {
                const target = PathUtils.join(assets, a), source = PathUtils.join(pool, a);
                if (!(await IOUtils.exists(target)) && (await IOUtils.exists(source))) await IOUtils.copy(source, target);
            }
            host.freezeWrites ? host.freezeWrites() : store.freezeWrites();
            try {
                await IOUtils.write(file, bytes, { tmpPath: `${file}.tmp` });
                await host.reloadFromDisk();
                if (store._frozen || store.current?.id !== id) throw new Error("the board did not reload");
            } catch (e) {
                // Never leave the board unable to save.
                store._frozen = false;
                store.markDirty?.();
                try { host.live?.foreground?.(); } catch { }
                throw e;
            }
            store.markDirty?.();
            return true;
        },
        reveal(id) {
            const dir = Backups.dir(id);
            if (!dir) return;
            try {
                const f = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
                f.initWithPath(dir);
                if (f.exists()) f.reveal(); else f.parent?.reveal();
            } catch (e) { console.error(LOG, "could not open the folder", e); }
        }
    };

    ZC.backupSection = function (tools) {
        const host = tools.host;
        const el = tools.el;
        const id = host.store?.current?.id;
        const list = el("ul", { className: "zc-backup-list" }, [el("li", { className: "zc-note", textContent: "Looking…" })]);
        const keepInput = el("input", { type: "number", min: "0", max: "200", value: String(pref.int("backups", 20)) });
        keepInput.addEventListener("change", () => pref.set("backups", Math.max(0, Math.min(200, parseInt(keepInput.value, 10) || 0))));
        const pretty = n => {
            const m = n.match(/^(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)(?:-([a-z-]+))?/);
            if (!m) return n;
            const d = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
            return d.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) +
                (m[7] === "before-restore" ? " (before a restore)" : "");
        };
        const settle = () => {
            if (host._zcSettings && host._zcSettings.contains(list)) { ZC.positionSettings(host, host._zcSettings); host.chromeChanged?.(); }
        };
        Backups.list(id).then(names => {
            list.replaceChildren();
            window.requestAnimationFrame(settle);
            if (!names.length) {
                list.appendChild(el("li", { className: "zc-note", textContent: "No copies of this board yet. One is made a little while after you start changing it." }));
                return;
            }
            for (const name of names) {
                list.appendChild(el("li", {}, [
                    el("span", { textContent: pretty(name) }),
                    el("button", {
                        type: "button", className: "zc-mini zc-restore", textContent: "Restore",
                        onclick: async () => {
                            if (!Services.prompt.confirm(window, "Restore this board?",
                                `Put the board back to how it was on ${pretty(name)}? A copy of how it is now is kept first, so you can undo this from the same list.`)) return;
                            try {
                                await Backups.restore(host, name);
                                ZC.closeSettings(host);
                                host.toast?.("Board restored");
                            } catch (e) {
                                console.error(LOG, "restore failed", e);
                                host.toast?.("Could not restore that copy");
                            }
                        }
                    })
                ]));
            }
        }).catch(e => { console.error(LOG, e); list.replaceChildren(el("li", { className: "zc-note", textContent: "Could not read the copies." })); });

        return el("section", { className: "zc-section zc-backups" }, [
            el("h3", { textContent: "Backups of this board" }),
            el("label", { className: "zc-row" }, [el("span", { textContent: "Keep the newest" }), keepInput, el("span", { textContent: "copies (0 = off)" })]),
            list,
            el("div", { className: "zc-row" }, [
                el("button", { type: "button", textContent: "Back up now", onclick: async () => { await host.store.flush?.(); await Backups.take(id, { force: true }); ZC.openSettings(tools, null, "backups"); } }),
                el("button", { type: "button", textContent: "Open backups folder", onclick: () => Backups.reveal(id) })
            ])
        ]);
    };

    const Store = window.ZenEaselStore;
    if (Store) {
        wrap(Store.prototype, "isPristine", original => function () {
            const pristine = original.apply(this, arguments);
            if (!pristine) return false;
            const doc = this._doc;
            const born = doc && bornHeading.get(doc);
            if (!born || !doc.objects.length) return pristine;
            const now = doc.objects.find(o => o.id === doc.titleObjectId);
            return !now || JSON.stringify(now) === born;
        });
        wrap(Store.prototype, "markDirty", original => function () {
            const out = original.apply(this, arguments);
            safe(() => { if (this.host) Backups.maybe(this.host); }, "backup");
            return out;
        });
    }

    window.ZenCustomEasel = { ZC, Backups, pref, skipped };
    if (skipped.length) {
        console.warn(LOG, "an Easel update changed these, so the matching extras are off:", skipped.join(", "));
    }
})();
