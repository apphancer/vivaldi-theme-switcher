# Vivaldi Workspace Theme Switcher

Automatically switches the Vivaldi browser UI theme whenever you change workspace — whether via Quick Commands, clicking a tab in another workspace, a keyboard shortcut, or any other method.

There is an excellent video tutorial on how to map themes to workspaces using Quick Commands:
[How to Play with Workspaces and Custom Icons in Vivaldi](https://vivaldi.com/blog/how-to/pawel-shows-you-how-to-play-with-workspaces-and-custom-icons-in-vivaldi/)

However, the built-in theme switching only fires when a workspace is changed by directly triggering Quick Commands. It breaks down when the workspace switches through any other action — such as selecting a tab from the tab list (⇧⌘A), using Quick Commands to jump to a tab, or Workspace Rules. This solution works regardless of how the workspace changes.
## Requirements

- macOS with Vivaldi installed at `/Applications/Vivaldi.app`
- `jq` for the ID discovery helper (`brew install jq`)

> **Linux / Windows:** `custom.js` is platform-agnostic and will work without modification. Only the shell scripts need adapting — the Vivaldi resources path differs (`~/.config/vivaldi/` on Linux; `%LOCALAPPDATA%\Vivaldi\Application\` on Windows), and `install-vivaldi-mods.sh` uses macOS `sed -i ''` syntax. Contributions welcome.

## Setup

### 1. Find your workspace and theme IDs

Run the discovery helper:

```bash
./list-vivaldi-ids.sh
```

This prints every profile's workspaces and user themes with their IDs, plus a ready-to-paste `mappings.json` starter.

### 2. Create your mappings file

```bash
cp mappings.example.json mappings.json
```

Edit `mappings.json` and replace the placeholder values with your actual IDs:

```json
{
  "1778745466091": { "themeId": "f01d1816-08cd-4cb1-8b54-56e2fffee28d" },
  "1778745418339": { "themeId": "a7ae4f64-d601-4e98-918e-2cec7ea81307" }
}
```

Keys are workspace IDs (numbers). Values accept either `themeId` (UUID) or `themeName` (string) — IDs are more reliable since names can change.

Workspaces without a mapping are ignored — you don't have to map every workspace.

### 3. Install

```bash
./install-vivaldi-mods.sh
```

Then restart Vivaldi.

## After a Vivaldi update

Vivaldi updates wipe the versioned app bundle, removing the patch to `main.html`. Re-run the install script:

```bash
./install-vivaldi-mods.sh
```

`custom.js` and `mappings.json` live outside the app bundle in this repo, so they are never lost.

## How it works

Vivaldi's UI is split across two documents:

- **`window.html`** — the visible browser window
- **`main.html`** — an invisible host document where Vivaldi's React app (`bundle.js`) actually runs

`custom.js` is injected into `main.html`. On startup it:

1. Pushes a no-op chunk onto `webpackChunkgapp_browser_react` to capture webpack's internal `__webpack_require__` function
2. Scans the module factory registry (`req.m`) by stringifying each factory and searching for unique source-code signatures to locate Vivaldi's workspace store and theme controller — no module IDs are hardcoded, so this survives Vivaldi updates that renumber modules
3. Subscribes directly to the workspace store (`workspaceStore.addListener`)
4. On each workspace change, looks up the mapping and calls Vivaldi's own internal `setThemeByNameWithFallback(name)` — the same code path used by the built-in theme switcher


## Debugging

Open DevTools on Vivaldi's UI process: go to `vivaldi://inspect/#apps`, find the `main.html` entry, click **inspect**. Watch for `[WTS]` log lines:

```
[WTS] Mappings loaded: ...
[WTS] Found theme controller in module 2699
[WTS] Found workspace store in module 53454
[WTS] Subscribed to workspace store
[WTS] Ready
[WTS] Workspace changed: 1778745466091 Dev Projects
[WTS] Theme set: Dev (f01d1816-08cd-4cb1-8b54-56e2fffee28d)
```

A `window.__wts` object is exposed for live inspection:

```js
__wts.mappings         // loaded mappings
__wts.userThemes       // known user themes
__wts.workspaceStore   // Vivaldi's workspace store instance
__wts.themeController  // Vivaldi's theme controller
__wts.apply({ themeId: "..." })  // trigger a switch manually
```