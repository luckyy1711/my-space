# PAINTROOM

PAINTROOM is the Paint-style drawing studio published inside MY SPACE:

`https://luckyy1711.github.io/my-space/Projects/paintroom/`

The app is currently a single `index.html` containing its interface, storage layer, and controller, plus `sync.js` for cloud synchronization.

## Shared password sync

PAINTROOM uses the same MySpace password as LOCK-IN, but stores drawings in a separate `paintroom` namespace. Your habits, reflections, goals, and journal are not mixed with drawings.

1. On the device with the drawings you want to keep, open PAINTROOM.
2. Click the **LOCAL / SYNCED** control in the bottom-right corner.
3. Choose **Create vault**, enter a password/passphrase of at least 12 characters, and confirm it.
4. On your other device, open PAINTROOM and enter the exact same password, then choose **Connect existing**.
5. Use the same password in LOCK-IN. Once a device has saved the derived credential, both apps on that same site can reuse it.

The password is processed locally with PBKDF2; the password itself is not sent to Supabase or stored by the app. A derived credential is stored in that browser for automatic reconnect. Cloud data is JSON and is **not end-to-end encrypted**, so use a unique, strong passphrase and keep it private.

## What syncs

The sync bridge exports complete drawing documents (metadata plus PNG data URLs), imports newer cloud versions into IndexedDB, and keeps timestamped deletion records so a deleted drawing is removed on your other devices too. Cloud records are stored per drawing rather than as one giant gallery payload.

The app continues saving locally when offline. Cloud sync resumes when the connection returns and the page is open.

## Technical notes

- `index.html` — UI, PaintroomStorage (IndexedDB), and app controller
- `sync.js` — shared password vault UI and per-drawing Supabase sync
- Supabase namespace: `paintroom`
- The database access policy checks both `x-sync-app` and `x-sync-vault`, keeping PAINTROOM records separate from LOCK-IN.
