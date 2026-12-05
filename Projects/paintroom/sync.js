/* PAINTROOM cloud sync adapter
   Uses the shared MySpace password vault. The painting app supplies a JSON-safe
   export/import bridge so its IndexedDB documents can be serialized safely.
*/
(function () {
  'use strict';

  var SUPABASE_URL = 'https://neadherlqwnqafiwalov.supabase.co';
  var SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VA8wWt0-R6IFPPPYfW0Bdg_LS0NYrl4';
  var TABLE = 'myspace_sync_documents';
  var APP_ID = 'paintroom';
  var KEY_STORAGE = 'myspace_sync_v2_vault_key';

  var vaultId = null;
  var ready = false;
  var busy = false;
  var pending = false;
  var lastUpdatedAt = null;
  var saveTimer = null;
  var pollTimer = null;

  function bridge() {
    return window.PAINTROOM_APP || null;
  }

  function el(id) {
    return document.getElementById(id);
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function stamp(value) {
    if (!value || typeof value !== 'object') return 0;
    var meta = isObject(value.meta) ? value.meta : {};
    var raw = value.updatedAt || value.updated_at || value.modifiedAt || value.modified_at ||
      value.updated || value.modified || meta.updatedAt || meta.updated_at;
    var n = raw ? Date.parse(raw) : 0;
    return Number.isFinite(n) ? n : 0;
  }

  function mergeArray(local, remote) {
    var result = [];
    var positions = new Map();

    function add(item, source) {
      var key = isObject(item) && item.id != null ? 'id:' + String(item.id) :
        (isObject(item) && item.uuid != null ? 'uuid:' + String(item.uuid) :
        (isObject(item) && isObject(item.meta) && item.meta.id != null ? 'id:' + String(item.meta.id) : null));
      if (!key) {
        var serialized;
        try { serialized = JSON.stringify(item); } catch (ignore) { serialized = String(item); }
        if (!result.some(function (existing) {
          try { return JSON.stringify(existing) === serialized; } catch (ignore) { return existing === item; }
        })) result.push(clone(item));
        return;
      }

      if (!positions.has(key)) {
        positions.set(key, result.length);
        result.push(clone(item));
        return;
      }

      var index = positions.get(key);
      var previous = result[index];
      var newest = stamp(item) >= stamp(previous) ? item : previous;
      var oldest = newest === item ? previous : item;
      result[index] = isObject(newest) && isObject(oldest)
        ? Object.assign({}, clone(oldest), clone(newest))
        : clone(newest);
    }

    // Remote is inserted first; local-only documents are then retained.
    remote.forEach(function (item) { add(item, 'remote'); });
    local.forEach(function (item) { add(item, 'local'); });
    return result;
  }

  function mergeJson(local, remote) {
    if (Array.isArray(local) && Array.isArray(remote)) return mergeArray(local, remote);
    if (isObject(local) && isObject(remote)) {
      var result = {};
      var keys = new Set(Object.keys(remote).concat(Object.keys(local)));
      keys.forEach(function (key) {
        if (!(key in local)) result[key] = clone(remote[key]);
        else if (!(key in remote)) result[key] = clone(local[key]);
        else result[key] = mergeJson(local[key], remote[key]);
      });
      return result;
    }
    if (local === undefined) return clone(remote);
    if (remote === undefined) return clone(local);
    return clone(remote);
  }

  async function exportState() {
    var app = bridge();
    if (!app) throw new Error('PAINTROOM app bridge is not ready.');
    if (typeof app.exportSyncState === 'function') return await app.exportSyncState();
    if (typeof app.getState === 'function') return await app.getState();
    throw new Error('PAINTROOM must expose exportSyncState() or getState() before cloud sync can start.');
  }

  async function importState(state) {
    var app = bridge();
    if (!app) throw new Error('PAINTROOM app bridge is not ready.');
    if (typeof app.importSyncState === 'function') return await app.importSyncState(clone(state));
    if (typeof app.setState === 'function') return await app.setState(clone(state));
    throw new Error('PAINTROOM must expose importSyncState() or setState() before cloud sync can start.');
  }

  async function deriveVaultId(password) {
    password = String(password || '');
    if (password.trim().length < 12) throw new Error('Use a password or passphrase with at least 12 characters.');
    if (!window.crypto || !window.crypto.subtle || !window.TextEncoder) {
      throw new Error('Password sync requires a modern browser running this site over HTTPS.');
    }
    var material = await window.crypto.subtle.importKey(
      'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']
    );
    var bits = await window.crypto.subtle.deriveBits({
      name: 'PBKDF2',
      salt: new TextEncoder().encode('MYSPACE_SYNC_V2_SHARED_VAULT'),
      iterations: 310000,
      hash: 'SHA-256'
    }, material, 256);
    return Array.from(new Uint8Array(bits)).map(function (byte) {
      return byte.toString(16).padStart(2, '0');
    }).join('');
  }

  function apiUrl(path) {
    return SUPABASE_URL + '/rest/v1/' + path;
  }

  async function api(path, options) {
    options = options || {};
    var headers = {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      'x-sync-vault': vaultId,
      'x-sync-app': APP_ID
    };
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.prefer) headers.Prefer = options.prefer;
    var response = await fetch(apiUrl(path), {
      method: options.method || 'GET',
      headers: headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store'
    });
    var raw = await response.text();
    if (!response.ok) {
      var message = raw || 'Supabase sync request failed (' + response.status + ').';
      try {
        var parsed = JSON.parse(raw);
        message = parsed.message || parsed.details || message;
      } catch (ignore) {}
      throw new Error(message);
    }
    return raw ? JSON.parse(raw) : null;
  }

  async function readCloud() {
    var rows = await api(
      TABLE + '?select=state,updated_at,document_id&app_id=eq.' + APP_ID +
      '&vault_id=eq.' + encodeURIComponent(vaultId)
    );
    if (!Array.isArray(rows) || !rows.length) return null;

    var documents = rows
      .filter(function (row) { return row.document_id !== '__manifest__'; })
      .map(function (row) { return row.state; })
      .filter(function (doc) { return doc && doc.meta && doc.meta.id; });

    var latest = rows.reduce(function (value, row) {
      return timestamp(row.updated_at) > timestamp(value) ? row.updated_at : value;
    }, null);

    return {
      state: {
        app: 'PAINTROOM',
        namespace: 'paintroom',
        schemaVersion: 1,
        documents: documents
      },
      updated_at: latest
    };
  }

  async function writeCloud(state) {
    var documents = state && Array.isArray(state.documents) ? state.documents : [];
    var entries = documents.filter(function (doc) {
      return doc && doc.meta && typeof doc.meta.id === 'string' && doc.meta.id.length > 0;
    }).map(function (doc) {
      return { document_id: doc.meta.id, state: doc };
    });

    entries.push({
      document_id: '__manifest__',
      state: { app: 'PAINTROOM', namespace: 'paintroom', schemaVersion: 1, documentCount: documents.length }
    });

    var savedAt = new Date().toISOString();
    // One row per drawing keeps large canvases from making the whole gallery
    // exceed PostgREST's request-body limit.
    for (var offset = 0; offset < entries.length; offset += 5) {
      var batch = entries.slice(offset, offset + 5);
      await Promise.all(batch.map(function (entry) {
        return api(TABLE + '?on_conflict=app_id,vault_id,document_id', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates,return=minimal',
          body: {
            app_id: APP_ID,
            vault_id: vaultId,
            document_id: entry.document_id,
            state: entry.state,
            updated_at: savedAt
          }
        });
      }));
    }
    return { updated_at: savedAt };
  }

  function setStatus(label, detail) {
    var text = el('paintroom-sync-status');
    var detailNode = el('paintroom-sync-detail');
    var dot = el('paintroom-sync-dot');
    if (text) text.textContent = label;
    if (detailNode) detailNode.textContent = detail || '';
    if (dot) {
      dot.style.background = label === 'SYNCED' ? '#77b99b' :
        (label === 'SAVING' || label === 'CONNECTING' ? '#c5a66b' :
        (label === 'ERROR' || label === 'OFFLINE' ? '#d87878' : '#888'));
    }
    var button = el('paintroom-sync-open');
    if (button) button.setAttribute('aria-label', 'Cloud sync status: ' + label);
  }

  function updateMessage(message, isError) {
    var node = el('paintroom-sync-message');
    if (!node) return;
    node.textContent = message;
    node.style.color = isError ? '#e38b8b' : '#a6aaa7';
  }

  function timestamp(value) {
    var parsed = value ? Date.parse(value) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  }

  async function connectWithId(id, mode) {
    if (!/^[a-f0-9]{64}$/.test(String(id || ''))) throw new Error('Saved sync credential is invalid.');
    vaultId = id;
    ready = false;
    setStatus('CONNECTING', 'Connecting to your PAINTROOM vault…');

    var remote = await readCloud();
    if (mode === 'create') {
      if (remote) throw new Error('A PAINTROOM vault already exists for this password. Choose CONNECT EXISTING.');
      var local = await exportState();
      var saved = await writeCloud(local);
      await importState(local);
      lastUpdatedAt = saved.updated_at || new Date().toISOString();
    } else {
      if (!remote) throw new Error('No PAINTROOM vault was found for this password. Create it on the device with your drawings first.');
      var localState = await exportState();
      var merged = mergeJson(localState, remote.state);
      var localHasData = isObject(localState) && Object.keys(localState).length > 0;
      var remoteHasData = isObject(remote.state) && Object.keys(remote.state).length > 0;
      if (localHasData && remoteHasData) {
        var app = bridge();
        if (app && typeof app.mergeSyncStates === 'function') {
          merged = await app.mergeSyncStates(clone(localState), clone(remote.state));
        }
      }
      var savedRow = await writeCloud(merged);
      await importState(merged);
      lastUpdatedAt = savedRow.updated_at || remote.updated_at || new Date().toISOString();
    }

    localStorage.setItem(KEY_STORAGE, id);
    ready = true;
    pending = false;
    startPolling();
    setStatus('SYNCED', 'PAINTROOM is connected to your shared MySpace password vault.');
    return true;
  }

  async function connectWithPassword(password, mode) {
    var id = await deriveVaultId(password);
    return connectWithId(id, mode);
  }

  function scheduleSave() {
    if (!ready || !vaultId) return;
    pending = true;
    setStatus('SAVING', 'Saving your latest drawings and gallery changes…');
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(pushState, 750);
  }

  async function pushState() {
    if (!ready || !vaultId || busy) return;
    busy = true;
    try {
      var remote = await readCloud();
      var localState = await exportState();
      if (remote && timestamp(remote.updated_at) > timestamp(lastUpdatedAt)) {
        var merged = mergeJson(localState, remote.state);
        var app = bridge();
        if (app && typeof app.mergeSyncStates === 'function') {
          merged = await app.mergeSyncStates(clone(localState), clone(remote.state));
        }
        await importState(merged);
        localState = merged;
      }
      var saved = await writeCloud(localState);
      lastUpdatedAt = saved.updated_at || new Date().toISOString();
      pending = false;
      setStatus('SYNCED', 'Saved at ' + new Date(lastUpdatedAt).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) + '.');
    } catch (error) {
      pending = true;
      console.error('PAINTROOM sync save failed:', error);
      setStatus('OFFLINE', 'Your drawings remain saved locally. Cloud sync will retry when online.');
    } finally {
      busy = false;
    }
  }

  async function refreshFromCloud() {
    if (!ready || !vaultId || busy || pending || document.hidden) return;
    try {
      var remote = await readCloud();
      if (remote && timestamp(remote.updated_at) > timestamp(lastUpdatedAt)) {
        var localState = await exportState();
        var merged = mergeJson(localState, remote.state);
        var app = bridge();
        if (app && typeof app.mergeSyncStates === 'function') {
          merged = await app.mergeSyncStates(clone(localState), clone(remote.state));
        }
        await importState(merged);
        var saved = await writeCloud(merged);
        lastUpdatedAt = saved.updated_at || remote.updated_at;
        setStatus('SYNCED', 'Updated from your other device.');
      }
    } catch (error) {
      console.warn('PAINTROOM cloud refresh failed:', error);
      setStatus('OFFLINE', 'Cloud unavailable. Local artwork is still available.');
    }
  }

  function startPolling() {
    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(refreshFromCloud, 7000);
  }

  function closeModal() {
    var modal = el('paintroom-sync-modal');
    if (modal) modal.classList.add('hidden');
  }

  function openModal() {
    var modal = el('paintroom-sync-modal');
    if (!modal) return;
    el('paintroom-sync-password').value = '';
    el('paintroom-sync-confirm').value = '';
    modal.classList.remove('hidden');
    updateMessage(
      localStorage.getItem(KEY_STORAGE)
        ? 'This device already remembers the shared password credential. Use the same password on other devices.'
        : 'Use the same password you use for LOCK-IN. The password itself is never stored or sent.',
      false
    );
  }

  function buildUi() {
    if (el('paintroom-sync-modal')) return;
    var style = document.createElement('style');
    style.textContent = '#paintroom-sync-open{position:fixed;right:20px;bottom:20px;z-index:90;border:1px solid #343b38;background:#151918;color:#e7ece9;border-radius:999px;padding:11px 15px;font:11px/1.2 ui-monospace,monospace;letter-spacing:.12em;text-transform:uppercase;box-shadow:0 8px 32px #0006}#paintroom-sync-open:hover{background:#202725}#paintroom-sync-modal{position:fixed;inset:0;z-index:1000;background:#000b;backdrop-filter:blur(12px);display:flex;align-items:center;justify-content:center;padding:18px}#paintroom-sync-modal.hidden{display:none}#paintroom-sync-panel{width:min(460px,100%);background:#121615;border:1px solid #333d38;border-radius:14px;padding:24px;color:#e7ece9;font:14px/1.5 system-ui,sans-serif}#paintroom-sync-panel input{box-sizing:border-box;width:100%;background:#1b211f;border:1px solid #39433e;border-radius:7px;padding:12px;color:#fff;margin:7px 0 14px}#paintroom-sync-panel button.action{border:1px solid #414b46;border-radius:999px;padding:11px 14px;background:#e7ece9;color:#141a17;font:11px ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase}#paintroom-sync-panel button.secondary{background:transparent;color:#e7ece9}';
    document.head.appendChild(style);

    var button = document.createElement('button');
    button.id = 'paintroom-sync-open';
    button.type = 'button';
    button.innerHTML = '<span id="paintroom-sync-dot" style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#888;margin-right:8px"></span><span id="paintroom-sync-status">LOCAL</span>';
    button.addEventListener('click', openModal);
    document.body.appendChild(button);

    var modal = document.createElement('div');
    modal.id = 'paintroom-sync-modal';
    modal.className = 'hidden';
    modal.innerHTML =
      '<section id="paintroom-sync-panel" role="dialog" aria-modal="true" aria-labelledby="paintroom-sync-title">' +
        '<div style="display:flex;justify-content:space-between;align-items:start;gap:12px">' +
          '<div><div style="font:10px ui-monospace,monospace;letter-spacing:.2em;color:#9aa39e">MY SPACE / CLOUD LINK</div>' +
          '<h2 id="paintroom-sync-title" style="font-size:25px;margin:7px 0 0">Sync PAINTROOM</h2></div>' +
          '<button id="paintroom-sync-close" type="button" class="secondary" style="background:transparent;border:1px solid #39433e;color:#e7ece9;border-radius:50%;width:34px;height:34px">×</button>' +
        '</div>' +
        '<p style="color:#a6aaa7;margin:16px 0">Use the same password as LOCK-IN. Your gallery and drawings sync through a separate PAINTROOM data space.</p>' +
        '<label for="paintroom-sync-password">SYNC PASSWORD</label>' +
        '<input id="paintroom-sync-password" type="password" autocomplete="new-password" minlength="12" placeholder="At least 12 characters">' +
        '<label for="paintroom-sync-confirm">CONFIRM PASSWORD (CREATE ONLY)</label>' +
        '<input id="paintroom-sync-confirm" type="password" autocomplete="new-password" minlength="12" placeholder="Repeat the password to create">' +
        '<div style="display:flex;gap:9px;flex-wrap:wrap">' +
          '<button id="paintroom-sync-create" class="action" type="button">Create vault</button>' +
          '<button id="paintroom-sync-join" class="action secondary" type="button">Connect existing</button>' +
        '</div>' +
        '<p id="paintroom-sync-message" role="status" style="color:#a6aaa7;margin:14px 0 0"></p>' +
        '<p id="paintroom-sync-detail" style="color:#858e89;font-size:11px;margin:10px 0 0">A derived credential is kept on this device. Cloud artwork data is not end-to-end encrypted; use a unique, strong passphrase.</p>' +
      '</section>';
    document.body.appendChild(modal);

    el('paintroom-sync-close').addEventListener('click', closeModal);
    modal.addEventListener('click', function (event) {
      if (event.target === modal) closeModal();
    });

    el('paintroom-sync-create').addEventListener('click', async function () {
      var button = el('paintroom-sync-create');
      button.disabled = true;
      try {
        var password = el('paintroom-sync-password').value;
        if (password !== el('paintroom-sync-confirm').value) throw new Error('The password fields do not match.');
        await connectWithPassword(password, 'create');
        updateMessage('Vault created. Enter the same password on your other device and choose CONNECT EXISTING.', false);
      } catch (error) {
        setStatus('ERROR', error.message);
        updateMessage(error.message, true);
      } finally {
        button.disabled = false;
      }
    });

    el('paintroom-sync-join').addEventListener('click', async function () {
      var button = el('paintroom-sync-join');
      button.disabled = true;
      try {
        await connectWithPassword(el('paintroom-sync-password').value, 'join');
        updateMessage('Connected. Your PAINTROOM data will sync automatically.', false);
        setTimeout(closeModal, 900);
      } catch (error) {
        setStatus('ERROR', error.message);
        updateMessage(error.message, true);
      } finally {
        button.disabled = false;
      }
    });
  }

  function init() {
    if (!bridge()) {
      console.error('PAINTROOM sync: missing window.PAINTROOM_APP export/import bridge.');
      return;
    }
    buildUi();
    window.addEventListener('paintroom:local-save', scheduleSave);
    window.addEventListener('focus', refreshFromCloud);
    window.addEventListener('online', function () {
      if (pending) scheduleSave();
      else refreshFromCloud();
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        if (pending) scheduleSave();
        else refreshFromCloud();
      }
    });

    var saved = localStorage.getItem(KEY_STORAGE);
    if (saved && /^[a-f0-9]{64}$/.test(saved)) {
      connectWithId(saved, 'join').catch(function (error) {
        ready = false;
        setStatus('OFFLINE', 'Could not reconnect. Local artwork remains available.');
        console.warn('PAINTROOM sync connection failed:', error);
      });
    } else {
      setStatus('LOCAL', 'Artwork is saved on this device. Configure sync to link devices.');
    }
  }

  window.PAINTROOM_SYNC = {
    connect: connectWithPassword,
    refresh: refreshFromCloud,
    save: pushState,
    getStatus: function () { return { ready: ready, updatedAt: lastUpdatedAt, app: APP_ID }; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
