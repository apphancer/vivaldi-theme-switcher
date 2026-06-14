// Workspace -> Theme Switcher (WTS)
//
// Loaded from main.html (the invisible host document where bundle.js runs).
//
// HOW IT WORKS
// ------------
// 1. Harvest `__webpack_require__` by pushing a no-op chunk onto
//    `webpackChunkgapp_browser_react`.
// 2. Vivaldi modules are registered but lazily instantiated. We scan the
//    module *factory registry* (`req.m`) by stringifying each factory and
//    searching for unique source-code signatures of the target modules.
// 3. Call `req(id)` to force-instantiate the matched modules, then read
//    the Z (or ZP) export -- the workspace store instance and the theme
//    controller object.
// 4. Subscribe to the workspace store; on every change, look up the
//    mapping for the new active workspace and call
//    `setThemeByNameWithFallback(themeName)`.
//
// Module IDs are never hardcoded -- everything is located by source-code
// signature, which is stable across builds (the underlying function names
// are part of Vivaldi's source and not minified).
//
// mappings.json format:
//   { "<workspaceId>": { "themeId": "<uuid>" }, ... }
// `themeName` is also accepted instead of `themeId`.

(function () {
  const MAPPINGS_URL = "mappings.json";
  const TAG = "[WTS]";

  // Unique source-code signatures present in exactly one module each.
  // Verified against bundle.js for Vivaldi 8.0.4033.34.
  const SIG_THEME = "setThemeByNameWithFallback";
  const SIG_WORKSPACE_STORE = "getActiveWorkspaceId(e){return this.getState().activeWorkspaces.get";

  let mappings = {};
  let userThemes = [];
  let systemThemes = [];
  let workspaceStore = null;     // store instance
  let themeController = null;    // theme controller object
  let lastWorkspaceId = null;

  // ---------- webpack harvest ----------
  function harvestWebpackRequire() {
    return new Promise((resolve, reject) => {
      const chunk = window.webpackChunkgapp_browser_react;
      if (!chunk || typeof chunk.push !== "function") {
        return reject(new Error("webpackChunkgapp_browser_react not available"));
      }
      try {
        chunk.push([
          [Symbol("wts-harvest")],
          {},
          (req) => resolve(req),
        ]);
      } catch (e) {
        reject(e);
      }
    });
  }

  // Find module IDs by searching their factory function source for a
  // unique signature string. Returns array of matching IDs.
  function findModuleIdsBySignature(req, signature) {
    const out = [];
    const factories = req.m;
    if (!factories) return out;
    for (const id in factories) {
      const fn = factories[id];
      if (typeof fn !== "function") continue;
      // Function.prototype.toString returns the source as a string. For
      // minified bundled code, the body contains all original identifiers
      // that weren't renamed (class method names, string literals).
      let src;
      try { src = Function.prototype.toString.call(fn); }
      catch (_) { continue; }
      if (src.indexOf(signature) !== -1) out.push(id);
    }
    return out;
  }

  function pickExport(mod) {
    const exp = mod && mod.exports;
    if (!exp) return null;
    // Vivaldi's convention: stores export `Z`, action-objects sometimes
    // export `ZP` instead. Prefer Z.
    return exp.Z || exp.ZP || exp.default || exp;
  }

  function resolveModules(req) {
    // Theme controller
    if (!themeController) {
      const ids = findModuleIdsBySignature(req, SIG_THEME);
      for (const id of ids) {
        try {
          const mod = req(id);
          const ctrl = mod && (mod.Z || mod.ZP || mod);
          if (ctrl && typeof ctrl.setThemeByNameWithFallback === "function") {
            themeController = ctrl;
            console.log(TAG, "Found theme controller in module", id);
            break;
          }
        } catch (e) {
          console.warn(TAG, "req(", id, ") for theme threw:", e);
        }
      }
    }
    // Workspace store
    if (!workspaceStore) {
      const ids = findModuleIdsBySignature(req, SIG_WORKSPACE_STORE);
      for (const id of ids) {
        try {
          const mod = req(id);
          const store = mod && (mod.Z || mod.ZP || mod);
          if (
            store &&
            typeof store.getActiveWorkspaceId === "function" &&
            typeof store.addListener === "function"
          ) {
            workspaceStore = store;
            console.log(TAG, "Found workspace store in module", id);
            break;
          }
        } catch (e) {
          console.warn(TAG, "req(", id, ") for workspace threw:", e);
        }
      }
    }
    return !!(themeController && workspaceStore);
  }

  // ---------- mapping & themes ----------
  async function loadMappings() {
    const res = await fetch(MAPPINGS_URL);
    mappings = await res.json();
    console.log(TAG, "Mappings loaded:", mappings);
  }

  function refreshThemeLists() {
    return new Promise((resolve) => {
      let pending = 2;
      const done = () => { if (--pending === 0) resolve(); };
      vivaldi.prefs.get("vivaldi.themes.user", (v) => {
        userThemes = (v && v.value !== undefined ? v.value : v) || [];
        done();
      });
      vivaldi.prefs.get("vivaldi.themes.system", (v) => {
        systemThemes = (v && v.value !== undefined ? v.value : v) || [];
        done();
      });
    });
  }

  function findThemeById(id) {
    return (
      userThemes.find((t) => t.id === id) ||
      systemThemes.find((t) => t.id === id)
    );
  }
  function findThemeByName(name) {
    return (
      userThemes.find((t) => t.name === name) ||
      systemThemes.find((t) => t.name === name)
    );
  }

  // ---------- theme switching ----------
  function applyTheme(mapping) {
    if (!mapping) return;
    let theme = mapping.themeId ? findThemeById(mapping.themeId) : null;
    if (!theme && mapping.themeName) theme = findThemeByName(mapping.themeName);
    if (!theme) {
      console.warn(TAG, "Theme not found:", mapping);
      return;
    }
    try {
      themeController.setThemeByNameWithFallback(theme.name);
      console.log(TAG, "Theme set:", theme.name, `(${theme.id})`);
    } catch (e) {
      console.error(TAG, "setThemeByNameWithFallback threw:", e);
    }
  }

  // ---------- workspace tracking ----------
  function getCurrentActiveWorkspaceId() {
    try {
      // getActiveWorkspaces() returns Map<workspaceId, windowId>.
      // For single window this is fine; for multi-window we just take
      // any entry (the listener fires per change anyway).
      const m = workspaceStore.getActiveWorkspaces?.();
      if (m && m.size > 0) return m.keys().next().value;
    } catch (e) {
      console.warn(TAG, "getActiveWorkspaces error:", e);
    }
    return null;
  }

  function onWorkspaceStoreChanged() {
    const wsId = getCurrentActiveWorkspaceId();
    if (wsId == null) return;
    const key = String(wsId);
    if (key === lastWorkspaceId) return;
    lastWorkspaceId = key;
    const ws = workspaceStore.getWorkspaceById?.(wsId);
    console.log(TAG, "Workspace changed:", key, ws?.name);
    const mapping = mappings[key];
    if (!mapping) {
      console.log(TAG, "No mapping for workspace:", key);
      return;
    }
    applyTheme(mapping);
  }

  // ---------- init ----------
  async function init() {
    try { await loadMappings(); }
    catch (e) { console.error(TAG, "Failed to load mappings.json:", e); return; }

    let req;
    try { req = await harvestWebpackRequire(); }
    catch (e) { console.error(TAG, "Webpack harvest failed:", e); return; }
    console.log(TAG, "Harvested __webpack_require__; factories:",
      req.m ? Object.keys(req.m).length : "n/a",
      "cached:", req.c ? Object.keys(req.c).length : "n/a");

    // Resolve modules. Bundle.js executes synchronously before us, so
    // all factories are registered. We do this once -- no polling needed.
    if (!resolveModules(req)) {
      console.error(
        TAG,
        "Module resolution failed.",
        "theme:", !!themeController,
        "workspace:", !!workspaceStore
      );
      // Expose req for manual inspection from DevTools.
      window.__wts_req = req;
      return;
    }

    await refreshThemeLists();
    if (vivaldi.prefs.onChanged?.addListener) {
      vivaldi.prefs.onChanged.addListener((change) => {
        if (
          change &&
          (change.path === "vivaldi.themes.user" ||
            change.path === "vivaldi.themes.system")
        ) {
          refreshThemeLists();
        }
      });
    }

    workspaceStore.addListener(onWorkspaceStoreChanged);
    console.log(TAG, "Subscribed to workspace store");

    // Apply once for the current state.
    onWorkspaceStoreChanged();
    console.log(TAG, "Ready");

    // Expose for diagnostics.
    window.__wts = {
      req, workspaceStore, themeController,
      mappings, userThemes, systemThemes,
      apply: applyTheme,
    };
  }

  function waitForVivaldi() {
    if (typeof vivaldi !== "undefined" && vivaldi.prefs) {
      init();
    } else {
      setTimeout(waitForVivaldi, 100);
    }
  }
  waitForVivaldi();
})();
