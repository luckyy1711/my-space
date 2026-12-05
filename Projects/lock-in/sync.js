/* LOCK-IN cross-device sync
   A private vault key is shared between devices once. Supabase stores the state
   in one JSON document so the existing app data model remains unchanged.
*/
(function () {
  'use strict';

  var SUPABASE_URL = 'https://neadherlqwnqafiwalov.supabase.co';
  var SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VA8wWt0-R6IFPPPYfW0Bdg_LS0NYrl4';
  var TABLE = 'myspace_sync';
  var APP_ID = 'lock-in';
  var KEY_STORAGE = 'myspace_sync_v2_vault_key';
  var MERGED_PREFIX = 'myspace_sync_v2_merged_lock-in_';
  var LOCAL_MODIFIED_KEY = 'myspace_sync_v2_local_modified_lock-in';
  var LEGACY_KEY_STORAGE = 'lockin_2027_sync_vault_key_v1';
  var LEGACY_TABLE = 'lockin_sync_legacy';

  var syncKey = null;
  var syncReady = false;
  var syncBusy = false;
  var syncPending = false;
  var applyingRemote = false;
  var saveTimer = null;
  var retryTimer = null;
  var pollTimer = null;
  var lastCloudUpdatedAt = null;

  function el(id) { return document.getElementById(id); }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function normalizeState(value) {
    var s = value && typeof value === 'object' ? clone(value) : {};
    if (!Array.isArray(s.habits)) s.habits = [];
    if (!s.logs || typeof s.logs !== 'object' || Array.isArray(s.logs)) s.logs = {};
    if (!Array.isArray(s.goals)) s.goals = [];
    if (!Array.isArray(s.journal)) s.journal = [];
    if (typeof s.quoteIndex !== 'number') s.quoteIndex = 0;
    if (s.theme !== 'light' && s.theme !== 'dark') s.theme = 'dark';
    return s;
  }

  function setStatus(mode, detail) {
    var label = mode;
    var badgeLabel = el('autosave-label');
    var cardStatus = el('sync-card-status');
    var cardDetail = el('sync-card-detail');
    var dot = el('autosave-status-dot');

    if (badgeLabel) badgeLabel.textContent = label;
    if (cardStatus) cardStatus.textContent = label;
    if (cardDetail) cardDetail.textContent = detail || '';

    if (dot) {
      dot.className = 'w-1.5 h-1.5 rounded-full ' +
        (mode === 'SYNCED' ? 'bg-emerald-500' :
        mode === 'SAVING' || mode === 'CONNECTING' ? 'bg-amber-400' :
        mode === 'ERROR' || mode === 'OFFLINE' ? 'bg-red-500' :
        'bg-light-on-surface-variant dark:bg-dark-on-surface-variant');
    }
  }

  function updateModalMessage(message, isError) {
    var msg = el('sync-modal-message');
    if (!msg) return;
    msg.textContent = message;
    msg.className = 'mt-3 text-sm ' + (isError ? 'text-red-400' : 'text-light-on-surface-variant dark:text-dark-on-surface-variant');
  }

  function apiUrl(path) {
    return SUPABASE_URL + '/rest/v1/' + path;
  }

  async function api(path, options) {
    options = options || {};
    var headers = {
      'apikey': SUPABASE_PUBLISHABLE_KEY
    };
    if (syncKey) {
      headers['x-sync-vault'] = syncKey;
      headers['x-sync-app'] = APP_ID;
    }
    if (options.body !== undefined) headers['Content-Type'] = 'application/json';
    if (options.prefer) headers['Prefer'] = options.prefer;

    var response = await fetch(apiUrl(path), {
      method: options.method || 'GET',
      headers: headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: 'no-store'
    });

    var raw = await response.text();
    if (!response.ok) {
      var message = raw || ('Supabase request failed (' + response.status + ').');
      try {
        var parsed = JSON.parse(raw);
        message = parsed.message || parsed.details || message;
      } catch (ignore) {}
      throw new Error(message);
    }
    if (!raw) return null;
    return JSON.parse(raw);
  }

  async function readCloud() {
    var rows = await api(
      TABLE + '?select=state,updated_at&app_id=eq.' + encodeURIComponent(APP_ID) +
      '&vault_id=eq.' + encodeURIComponent(syncKey)
    );
    return Array.isArray(rows) && rows.length ? rows[0] : null;
  }

  async function writeCloud(state) {
    var rows = await api(TABLE + '?on_conflict=app_id,vault_id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=representation',
      body: { app_id: APP_ID, vault_id: syncKey, state: normalizeState(state) }
    });
    if (Array.isArray(rows) && rows.length) return rows[0];
    var confirmed = await readCloud();
    if (!confirmed) throw new Error('Supabase did not confirm the save.');
    return confirmed;
  }

  async function readLegacyCloud(legacyKey) {
    if (!legacyKey) return null;
    var response = await fetch(apiUrl(
      LEGACY_TABLE + '?select=state,updated_at&vault_id=eq.' + encodeURIComponent(legacyKey)
    ), {
      method: 'GET',
      headers: { 'apikey': SUPABASE_PUBLISHABLE_KEY, 'x-lockin-vault': legacyKey },
      cache: 'no-store'
    });
    var raw = await response.text();
    if (!response.ok) throw new Error(raw || 'Could not read the previous LOCK-IN sync vault.');
    var rows = raw ? JSON.parse(raw) : [];
    return Array.isArray(rows) && rows.length ? rows[0] : null;
  }

  async function deleteLegacyCloud(legacyKey) {
    if (!legacyKey) return;
    var response = await fetch(apiUrl(
      LEGACY_TABLE + '?vault_id=eq.' + encodeURIComponent(legacyKey)
    ), {
      method: 'DELETE',
      headers: { 'apikey': SUPABASE_PUBLISHABLE_KEY, 'x-lockin-vault': legacyKey },
      cache: 'no-store'
    });
    if (!response.ok) {
      var raw = await response.text();
      throw new Error(raw || 'Could not retire the previous LOCK-IN sync record.');
    }
  }

  async function safeLegacyRows(path) {
    try {
      var rows = await api(path);
      return Array.isArray(rows) ? rows : [];
    } catch (error) {
      console.warn('LOCK-IN legacy data import skipped:', error.message);
      return [];
    }
  }

  function localDatePlus(days) {
    var d = new Date();
    d.setDate(d.getDate() + days);
    var year = d.getFullYear();
    var month = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return year + '-' + month + '-' + day;
  }

  async function readLegacyState() {
    var result = {
      habits: [],
      logs: {},
      goals: [],
      journal: [],
      quoteIndex: 0,
      theme: 'dark'
    };

    var rows = await Promise.all([
      safeLegacyRows('habits?select=id,name,position&order=position.asc'),
      safeLegacyRows('habit_logs?select=habit_id,log_date,done'),
      safeLegacyRows('goals?select=id,title,target,progress'),
      safeLegacyRows('journal?select=log_date,body')
    ]);

    rows[0].forEach(function (habit) {
      if (!habit || !habit.id || !habit.name) return;
      result.habits.push({
        id: String(habit.id),
        title: String(habit.name),
        category: 'Discipline'
      });
    });

    rows[1].forEach(function (entry) {
      if (!entry || !entry.log_date) return;
      var date = String(entry.log_date).slice(0, 10);
      if (!result.logs[date]) {
        result.logs[date] = {
          completedIds: [],
          reflection: { wentWell: '', improve: '', gratitude: '', priority: '', mood: '' }
        };
      }
      if (entry.done && entry.habit_id) {
        result.logs[date].completedIds.push(String(entry.habit_id));
      }
    });

    rows[2].forEach(function (goal) {
      if (!goal || !goal.title) return;
      result.goals.push({
        id: goal.id ? String(goal.id) : ('legacy-goal-' + result.goals.length),
        title: String(goal.title),
        deadline: goal.target ? String(goal.target) : localDatePlus(30),
        progress: Math.max(0, Math.min(100, Number(goal.progress) || 0))
      });
    });

    rows[3].forEach(function (entry) {
      if (!entry || !entry.log_date || !entry.body) return;
      var date = String(entry.log_date).slice(0, 10);
      result.journal.push({
        id: 'legacy-journal-' + date,
        date: date,
        title: 'Daily reflection',
        body: String(entry.body)
      });
    });

    return result;
  }

  function mergeStates(localValue, cloudValue) {
    var local = normalizeState(localValue);
    var merged = normalizeState(cloudValue);
    var idMap = {};

    merged.habits.forEach(function (habit) {
      if (habit && habit.id != null) idMap[String(habit.id)] = String(habit.id);
    });

    local.habits.forEach(function (habit) {
      if (!habit || !habit.title) return;
      var byId = merged.habits.find(function (item) {
        return item && String(item.id) === String(habit.id);
      });
      var byTitle = merged.habits.find(function (item) {
        return item && String(item.title || '').trim().toLowerCase() === String(habit.title).trim().toLowerCase();
      });
      var match = byId || byTitle;
      if (match) {
        idMap[String(habit.id)] = String(match.id);
        if (!match.category && habit.category) match.category = habit.category;
        if (!match.title) match.title = habit.title;
      } else {
        var copy = clone(habit);
        merged.habits.push(copy);
        idMap[String(habit.id)] = String(copy.id);
      }
    });

    Object.keys(local.logs).forEach(function (date) {
      var localLog = local.logs[date] || {};
      if (!merged.logs[date]) {
        merged.logs[date] = clone(localLog);
        merged.logs[date].completedIds = (merged.logs[date].completedIds || []).map(function (id) {
          return idMap[String(id)] || String(id);
        });
        return;
      }

      var cloudLog = merged.logs[date];
      cloudLog.completedIds = Array.from(new Set(
        (cloudLog.completedIds || []).concat(localLog.completedIds || []).map(function (id) {
          return idMap[String(id)] || String(id);
        })
      ));
      cloudLog.reflection = cloudLog.reflection || {};
      var localReflection = localLog.reflection || {};
      Object.keys(localReflection).forEach(function (key) {
        if (localReflection[key]) cloudLog.reflection[key] = localReflection[key];
      });
    });

    local.goals.forEach(function (goal) {
      if (!goal || !goal.title) return;
      var match = merged.goals.find(function (item) {
        return item && (
          String(item.id) === String(goal.id) ||
          String(item.title || '').trim().toLowerCase() === String(goal.title).trim().toLowerCase()
        );
      });
      if (!match) merged.goals.push(clone(goal));
      else if (Number(goal.progress) > Number(match.progress)) match.progress = Number(goal.progress);
    });

    local.journal.forEach(function (entry) {
      if (!entry || !entry.body) return;
      var match = merged.journal.find(function (item) {
        return item && (
          String(item.id) === String(entry.id) ||
          (String(item.date) === String(entry.date) &&
           String(item.title || '').trim().toLowerCase() === String(entry.title || '').trim().toLowerCase() &&
           String(item.body || '') === String(entry.body || ''))
        );
      });
      if (!match) merged.journal.push(clone(entry));
    });

    if (typeof local.quoteIndex === 'number') merged.quoteIndex = local.quoteIndex;
    if (local.theme) merged.theme = local.theme;
    return normalizeState(merged);
  }

  function applyState(nextState) {
    applyingRemote = true;
    try {
      window.LOCKIN_APP.setState(normalizeState(nextState));
    } finally {
      applyingRemote = false;
    }
  }

  async function deriveVaultId(password) {
    password = String(password || '');
    if (password.trim().length < 12) {
      throw new Error('Use a password or passphrase with at least 12 characters.');
    }
    if (!window.crypto || !window.crypto.subtle || !window.TextEncoder) {
      throw new Error('Secure password-based sync needs a modern browser on HTTPS. Open this page in Safari or Chrome.');
    }

    var material = await window.crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits']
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

  function validVaultId(key) {
    return /^[a-f0-9]{64}$/.test(String(key || ''));
  }

  function timestampValue(value) {
    var parsed = value ? Date.parse(value) : 0;
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function applyCloudRow(row) {
    applyState(row.state);
    lastCloudUpdatedAt = row.updated_at || new Date().toISOString();
    localStorage.setItem(LOCAL_MODIFIED_KEY, lastCloudUpdatedAt);
  }

  function startPolling() {
    if (pollTimer) window.clearInterval(pollTimer);
    pollTimer = window.setInterval(syncFromCloud, 6000);
  }

  async function connectVault(password, mode) {
    var key = await deriveVaultId(password);
    return connectVaultWithId(key, mode);
  }

  async function connectVaultWithId(key, mode) {
    key = String(key || '').trim();
    if (!validVaultId(key)) throw new Error('This device has an invalid saved vault credential.');

    syncKey = key;
    syncReady = false;
    setStatus('CONNECTING', 'Connecting this device to your shared password vault…');

    var remote = await readCloud();
    var currentState = normalizeState(window.LOCKIN_APP.getState());
    var localModifiedAt = localStorage.getItem(LOCAL_MODIFIED_KEY);
    var legacyKey = localStorage.getItem(LEGACY_KEY_STORAGE);
    var legacyRow = null;

    // The first new-password connection imports the former generated-key vault.
    // The legacy row is deleted only after the new row has been saved successfully.
    if (legacyKey) {
      try {
        legacyRow = await readLegacyCloud(legacyKey);
      } catch (legacyError) {
        console.warn('LOCK-IN legacy cloud migration is pending:', legacyError);
        // Never retire the old record unless it was read successfully.
        throw new Error('Your previous cloud data could not be safely read yet. Nothing was deleted. Check your connection and retry.');
      }
    }

    if (mode === 'create') {
      if (remote) throw new Error('A vault already exists for this password. Choose CONNECT EXISTING instead.');
      var seed = legacyRow ? legacyRow.state : await readLegacyState();
      var initialState = mergeStates(currentState, seed);
      var created = await writeCloud(initialState);
      applyCloudRow({ state: initialState, updated_at: created.updated_at });
    } else {
      if (!remote) {
        throw new Error('No vault was found for that password. On the device with your current data, choose CREATE NEW VAULT first.');
      }

      var baseState = normalizeState(remote.state);
      if (legacyRow) baseState = mergeStates(legacyRow.state, baseState);
      var wasMerged = localStorage.getItem(MERGED_PREFIX + key) === '1';
      var hasNewLocalEdits = timestampValue(localModifiedAt) > timestampValue(remote.updated_at);

      if (!wasMerged || hasNewLocalEdits || legacyRow) {
        var combined = mergeStates(currentState, baseState);
        var saved = await writeCloud(combined);
        applyCloudRow({ state: combined, updated_at: saved.updated_at });
      } else {
        applyCloudRow(remote);
      }
    }

    // Retire legacy credentials and the old cloud row only after the new save succeeds.
    if (legacyKey) {
      try {
        await deleteLegacyCloud(legacyKey);
        localStorage.removeItem(LEGACY_KEY_STORAGE);
        localStorage.removeItem('lockin_2027_sync_merged_v1_' + legacyKey);
      } catch (cleanupError) {
        console.warn('LOCK-IN legacy cleanup will retry later:', cleanupError);
      }
    }

    localStorage.setItem(KEY_STORAGE, key);
    localStorage.setItem(MERGED_PREFIX + key, '1');
    if (lastCloudUpdatedAt) localStorage.setItem(LOCAL_MODIFIED_KEY, lastCloudUpdatedAt);
    syncReady = true;
    syncPending = false;
    startPolling();
    setStatus('SYNCED', 'This device is connected. Changes sync automatically while LOCK-IN is open.');
    return true;
  }

  function scheduleSave() {
    if (!syncReady || !syncKey) return;
    syncPending = true;
    setStatus('SAVING', 'Saving your latest changes to your LOCK-IN vault…');
    if (saveTimer) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(pushLocalState, 650);
  }

  async function pushLocalState() {
    if (!syncReady || !syncKey || syncBusy) return;
    syncBusy = true;
    try {
      var latest = await readCloud();
      if (!latest) throw new Error('Your cloud vault could not be found. Local data is still saved on this device.');
      if (timestampValue(latest.updated_at) > timestampValue(lastCloudUpdatedAt)) {
        var combined = mergeStates(window.LOCKIN_APP.getState(), latest.state);
        applyState(combined);
      }

      var saved = await writeCloud(window.LOCKIN_APP.getState());
      lastCloudUpdatedAt = saved.updated_at || new Date().toISOString();
      localStorage.setItem(LOCAL_MODIFIED_KEY, lastCloudUpdatedAt);
      syncPending = false;
      setStatus('SYNCED', 'Last synced at ' + new Date(lastCloudUpdatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.');
    } catch (error) {
      console.error('LOCK-IN sync save failed:', error);
      syncPending = true;
      setStatus('OFFLINE', 'Changes are saved on this device. Cloud sync will retry when the connection returns.');
      if (retryTimer) window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(pushLocalState, 10000);
    } finally {
      syncBusy = false;
    }
  }

  async function syncFromCloud() {
    if (!syncReady || !syncKey || syncBusy || syncPending || document.hidden) return;
    try {
      var remote = await readCloud();
      if (!remote) return;
      if (timestampValue(remote.updated_at) > timestampValue(lastCloudUpdatedAt)) {
        applyCloudRow(remote);
        setStatus('SYNCED', 'Updated from your other device at ' +
          new Date(remote.updated_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '.');
      }
    } catch (error) {
      console.warn('LOCK-IN cloud refresh failed:', error.message);
      setStatus('OFFLINE', 'Cloud unavailable. Your local copy is safe; sync will resume automatically.');
    }
  }

  function openSyncModal() {
    var modal = el('sync-modal');
    if (!modal) return;
    var password = el('sync-password-input');
    var confirmation = el('sync-password-confirm');
    if (password) password.value = '';
    if (confirmation) confirmation.value = '';
    modal.classList.remove('hidden');
    document.body.classList.add('overflow-hidden');
    updateModalMessage(
      localStorage.getItem(KEY_STORAGE)
        ? 'This device already remembers its derived vault credential. Use the same password on your other devices.'
        : 'Choose one strong password on your main device. Enter that exact password on every other device.',
      false
    );
  }

  function closeSyncModal() {
    var modal = el('sync-modal');
    if (modal) modal.classList.add('hidden');
    document.body.classList.remove('overflow-hidden');
  }

  function buildModal() {
    if (el('sync-modal')) return;
    var modal = document.createElement('div');
    modal.id = 'sync-modal';
    modal.className = 'hidden fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm p-4 flex items-center justify-center';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'sync-modal-title');
    modal.innerHTML =
      '<div class="w-full max-w-lg rounded-xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface shadow-2xl p-5 sm:p-7">' +
        '<div class="flex items-start justify-between gap-4">' +
          '<div><p class="font-label text-[10px] tracking-[0.2em] uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">MY SPACE // DEVICE LINK</p>' +
          '<h2 id="sync-modal-title" class="font-headline text-2xl mt-2">Sync your devices</h2></div>' +
          '<button id="sync-close-btn" type="button" class="w-9 h-9 rounded-full border border-light-outline-variant dark:border-dark-outline-variant">✕</button>' +
        '</div>' +
        '<p class="font-body text-sm leading-6 mt-4 text-light-on-surface-variant dark:text-dark-on-surface-variant">Use one password for LOCK-IN and PAINTROOM. No generated key, account, or sign-in is needed.</p>' +
        '<label for="sync-password-input" class="block mt-5 mb-2 font-label text-[10px] tracking-widest uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">Your sync password</label>' +
        '<input id="sync-password-input" type="password" minlength="12" autocomplete="new-password" class="w-full rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 font-mono text-sm" placeholder="At least 12 characters">' +
        '<label for="sync-password-confirm" class="block mt-4 mb-2 font-label text-[10px] tracking-widest uppercase text-light-on-surface-variant dark:text-dark-on-surface-variant">Confirm password (when creating)</label>' +
        '<input id="sync-password-confirm" type="password" minlength="12" autocomplete="new-password" class="w-full rounded-md border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-low p-3 font-mono text-sm" placeholder="Re-enter the same password">' +
        '<div class="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-4">' +
          '<button id="sync-create-btn" type="button" class="rounded-full px-4 py-3 bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary font-label text-xs tracking-wider uppercase">Create new vault</button>' +
          '<button id="sync-join-btn" type="button" class="rounded-full px-4 py-3 border border-light-outline-variant dark:border-dark-outline-variant font-label text-xs tracking-wider uppercase">Connect existing</button>' +
        '</div>' +
        '<p id="sync-modal-message" class="mt-3 text-sm text-light-on-surface-variant dark:text-dark-on-surface-variant" aria-live="polite"></p>' +
        '<p class="mt-4 pt-4 border-t border-light-outline-variant dark:border-dark-outline-variant text-xs leading-5 text-light-on-surface-variant dark:text-dark-on-surface-variant">The password is processed on this device and is not sent to Supabase. A derived credential is saved on this device so it reconnects automatically. Cloud data is not end-to-end encrypted, so use a unique, strong passphrase and keep it private.</p>' +
      '</div>';
    document.body.appendChild(modal);

    el('sync-close-btn').addEventListener('click', closeSyncModal);
    modal.addEventListener('click', function (event) {
      if (event.target === modal) closeSyncModal();
    });

    el('sync-create-btn').addEventListener('click', async function () {
      var button = el('sync-create-btn');
      var password = el('sync-password-input').value;
      var confirmation = el('sync-password-confirm').value;
      button.disabled = true;
      try {
        if (password !== confirmation) throw new Error('The two password fields do not match.');
        await connectVault(password, 'create');
        updateModalMessage('Password vault created. This device is synced. On your other device, enter the same password and choose CONNECT EXISTING.', false);
      } catch (error) {
        syncReady = false;
        setStatus('ERROR', error.message);
        updateModalMessage(error.message, true);
      } finally {
        button.disabled = false;
      }
    });

    el('sync-join-btn').addEventListener('click', async function () {
      var button = el('sync-join-btn');
      var password = el('sync-password-input').value;
      button.disabled = true;
      try {
        await connectVault(password, 'join');
        updateModalMessage('Connected. Your LOCK-IN data will now sync with your other devices.', false);
        window.setTimeout(closeSyncModal, 900);
      } catch (error) {
        syncReady = false;
        setStatus('ERROR', error.message);
        updateModalMessage(error.message, true);
      } finally {
        button.disabled = false;
      }
    });

    el('sync-password-input').addEventListener('keydown', function (event) {
      if (event.key === 'Enter') el('sync-join-btn').click();
    });
  }

  function init() {
    buildModal();

    var openButton = el('sync-open-btn');
    if (openButton) openButton.addEventListener('click', openSyncModal);
    var badge = el('autosave-badge');
    if (badge) badge.addEventListener('click', openSyncModal);

    window.addEventListener('lockin:local-save', function () {
      if (applyingRemote) return;
      localStorage.setItem(LOCAL_MODIFIED_KEY, new Date().toISOString());
      if (syncReady) scheduleSave();
      else if (syncKey) syncPending = true;
    });

    window.addEventListener('focus', syncFromCloud);
    window.addEventListener('online', function () {
      if (syncKey && !syncReady) {
        connectVaultWithId(syncKey, 'join').catch(function (error) {
          setStatus('OFFLINE', 'Could not reconnect: ' + error.message + ' Your local data remains available.');
        });
      } else if (syncPending) scheduleSave();
      else syncFromCloud();
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) {
        if (syncPending) scheduleSave();
        else syncFromCloud();
      }
    });

    var savedKey = localStorage.getItem(KEY_STORAGE);
    if (savedKey && validVaultId(savedKey)) {
      syncKey = savedKey;
      connectVaultWithId(savedKey, 'join').catch(function (error) {
        syncReady = false;
        setStatus('OFFLINE', 'Could not connect: ' + error.message + ' Your local data remains available. Open Configure Sync to retry.');
      });
    } else {
      setStatus('LOCAL', 'This device is saving locally. Set one password to sync LOCK-IN and PAINTROOM.');
    }
  }

  if (window.LOCKIN_APP && window.LOCKIN_APP.getState && window.LOCKIN_APP.setState) {
    init();
  } else {
    console.error('LOCK-IN sync could not start: app bridge was not found.');
    setStatus('ERROR', 'Sync could not start. Refresh the page.');
  }
})();