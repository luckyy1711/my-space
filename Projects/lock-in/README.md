# LOCK IN — 2027

LOCK IN is published inside MY SPACE at:

`https://luckyy1711.github.io/my-space/Projects/lock-in/`

## Cross-device sync

LOCK IN uses the shared MySpace password vault. No email account, sign-in, or generated sync key is required.

1. On the device that currently has your data, open LOCK IN and go to **System → Configure Sync**.
2. Choose **Create new vault**, enter a password/passphrase of at least 12 characters, and confirm it.
3. On your other device, open the same URL, go to **System → Configure Sync**, enter the exact same password, and choose **Connect existing**.
4. Repeat that password in PAINTROOM to access its separate cloud data space. Both apps use one password, but their records are isolated by app namespace.

A derived credential is stored in that browser's local storage so it reconnects automatically. The actual password is never stored or sent to Supabase. Use a unique, strong passphrase and keep it private. Cloud JSON data is not end-to-end encrypted.

The first new-password connection imports the previous generated-key LOCK-IN cloud document into the new vault, merges it with local data, and then removes the previous sync record. Existing local browser data is not cleared. The old `habits`, `habit_logs`, `goals`, and `journal` tables are left intact.

Use **System → Export JSON Backup** for an extra backup. The derived sync credential is not included in the export.

## Files

- `index.html` — LOCK IN interface and app logic
- `sync.js` — password-based Supabase sync and device-pairing UI
