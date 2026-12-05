# PAINTROOM

This folder is reserved for the PAINTROOM drawing studio. The drawing app ZIP has not been uploaded to this folder yet; keep its original files and assets when adding it.

The entry page should be named `index.html` and sit directly in this folder:

```
Projects/
└── paintroom/
    ├── index.html
    ├── styles.css
    ├── app.js
    ├── storage.js
    ├── sync.js
    └── assets/
```

Extract the ZIP first, then upload every file and folder inside it. Do not upload only `index.html`; its CSS, JavaScript, and assets are required. Keep paths relative so GitHub Pages works from this subdirectory.

## Shared password sync

`sync.js` is ready to use the same MySpace password vault as LOCK IN. The database namespace is separate (`paintroom`), so PAINTROOM drawings do not overwrite LOCK-IN habits, journal entries, or goals.

Add this script after the PAINTROOM app's own scripts, near the end of `index.html`:

```html
<script src="./sync.js"></script>
```

Before the sync script loads, the app must expose a bridge on `window.PAINTROOM_APP`:

- `exportSyncState()` — return the complete drawing/gallery state as JSON-safe data. This may be async.
- `importSyncState(state)` — restore that state to the local app/IndexedDB. This may be async.
- `mergeSyncStates(localState, remoteState)` — recommended for conflict-aware merging, especially for gallery documents with stable IDs and update timestamps.

After a drawing or gallery change is committed to local storage, dispatch:

```js
window.dispatchEvent(new Event("paintroom:local-save"));
```

The adapter also accepts synchronous `getState()` / `setState(state)` as a simpler bridge. Binary image/blob data must be serialized by the app bridge into JSON-safe content before it is passed to sync.

Use the same password (at least 12 characters) in LOCK IN and PAINTROOM. The password is processed locally; only its PBKDF2-derived credential is sent to Supabase. Cloud JSON is not end-to-end encrypted. A browser that already unlocked the shared vault on this same site can reuse the saved derived credential automatically.

**Important:** the sync adapter is in place, but the actual PAINTROOM drawing app is not present yet, so its UI and state bridge cannot be connected or tested until the ZIP/source files are uploaded.
