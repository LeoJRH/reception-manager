# AGENTS.md — 书签管理器

**Chrome Extension (Manifest V3)** · no build step · no tests · no CI

## Quick start

- Load unpacked in `chrome://extensions` → select `bookmark-manager/`
- No `npm install`, no bundler, no dev server — it's static HTML/CSS/JS

## Structure

```
bookmark-manager/
  manifest.json      — MV3, chrome_url_overrides: newtab, permissions: bookmarks + storage, host: <all_urls>
  background.js      — service worker: action.onClicked → chrome.tabs.create
  popup.html          — new tab page entry point (~100 lines)
  popup.js            — all logic (~1810 lines, monolithic, vanilla JS)
  popup.css           — all styles (~830 lines, clean minimal design)
  icons/              — icon16/48/128.png
```

## Architecture notes

- **Single-file monolith**: `popup.js` uses global variables (`globalBookmarkTree`, `selectedIds`, `starredIds`, etc.), no modules/imports — any new feature must follow this pattern
- **No background service worker** despite being MV3 — the extension only runs when the popup is open
- **Chinese-only UI** — all labels, toasts, and prompts in Simplified Chinese; no i18n infrastructure
- **UI state lives in the DOM** — no virtual DOM or template engine; imperative DOM manipulation via `innerHTML`, `createElement`, `classList`

## Key quirks

- **Link checker is unreliable**: `fetch(url, { mode: 'no-cors' })` cannot read HTTP status codes — it only detects network-level failures (DNS, timeout, connection refused). Valid 404 pages won't be flagged.
- **`<all_urls>` permission** is used only by the link checker — triggers "read browsing history" warning on install for no benefit (the extension never reads page content).
- **`storage` permission** used to persist `starredIds` and `darkMode` via `chrome.storage.local` — the only cross-session state.
- **No error handling** on `chrome.bookmarks.*` callbacks — assume success.
- **Undo** stores previous `parentId`/`index` in closure-captured local variables — lost when popup closes.
- **Search matches title + URL content**: `filterBySearch` concatenates `dataset.title` and `dataset.url` for each tile; matched terms are wrapped in `<mark>` for highlighting.
- **Special views**: `isStarredView` & `isRecentView` booleans toggle between normal tree, star-only, and recent-only render modes. Mutually exclusive.
- **View toggle**: Default `#app` has `list-view` class (list layout); clicking view toggle adds/removes `card-view` class (card grid).
- **Dark mode**: Manual toggle stored in `chrome.storage.local`, overrides `prefers-color-scheme`.
- **Shortcuts panel**: `?` key or topbar `?` button opens a modal listing all keyboard shortcuts.
- **Favicon cache**: `faviconCache` Map stores generated favicon HTML keyed by hostname to avoid re-fetching on re-render.
- **Auto-cleanup**: Deleting the last item in a folder triggers `chrome.bookmarks.removeTree` on the empty parent.
- **Sticky header**: `scroll` listener adds `.scrolled` class to `<header>` when `scrollY > 40`, reducing padding.

## What NOT to do

- Do not add npm/node/build dependencies — the extension must remain loadable as-is
- Do not add TypeScript — stick to vanilla `<script>` in popup.html
- Do not create new files unless unavoidable — all logic goes in `popup.js`, styles in `popup.css`
- Do not add rarity/achievement/game systems — the app should feel like a tool, not a game
