# LOCK IN — 2027

LOCK IN is published inside MY SPACE at:

`https://luckyy1711.github.io/my-space/Projects/lock-in/`

## Cross-device sync

LOCK IN keeps a local browser copy and can sync the full app state through Supabase. No email account or password is required.

1. **Start on the device that already has your data** (usually your phone). Open LOCK IN, go to **System → Configure Sync**, then choose **Create new vault**.
2. Copy the generated **Vault sync key**. Keep it private.
3. On the other device, open the same LOCK IN URL, go to **System → Configure Sync**, paste the key, and choose **Join existing**.
4. Once both devices are paired, changes sync automatically while the page is open. The app checks for updates every few seconds and keeps a local copy for offline use.

The first pairing merges the two devices' existing local data. Existing Supabase LOCK IN records are also imported when the first vault is created. The old `habits`, `habit_logs`, `goals`, and `journal` tables are left intact.

## Sync key and data

The key is stored in each paired browser and sent in a custom request header. Supabase Row Level Security only allows a request whose key matches the vault row. Anyone who obtains the sync key can read or change that vault, so do not post it publicly. Cloud data is not end-to-end encrypted.

Use **System → Export JSON Backup** for an extra backup. The sync key is not included in the export.

## Files

- `index.html` — LOCK IN interface and app logic
- `sync.js` — Supabase cross-device sync and device-pairing UI
