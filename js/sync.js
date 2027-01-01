// Keeping the phone and the account the same. The phone always saves first;
// this sends changes up and brings other devices' changes down.

import * as cloud from './cloud.js?v=36';
import * as store from './store.js?v=36';

const EVERY = 5_000;            // other devices see a change within 10 seconds
const OVERLAP = 15_000;         // look a little further back, in case a save landed late
const BATCH = 200;              // rows per request, so a big first upload doesn't time out

const COMMON = ['id', 'created_at', 'updated_at', 'device_id', 'field_times'];
export const COLUMNS = {
  tasks: [...COMMON, 'title', 'notes', 'deadline', 'priority', 'status', 'first_step',
    'size_estimate', 'frozen_step', 'cue', 'if_then_plan', 'frozen_count', 'queue_at', 'substeps', 'want', 'remind_at', 'repeat_rule'],
  sessions: [...COMMON, 'task_id', 'step', 'started_at', 'ended_at', 'planned_minutes', 'actual_minutes',
    'outcome', 'stuck_reason', 'parked_count', 'cue_used', 'sound_on', 'vibration_on', 'streak_setting',
    'theme', 'time_of_day', 'device_type', 'seen_end'],
  parked_thoughts: [...COMMON, 'session_id', 'text', 'resolved_as'],
};

let listeners = { changed: () => {}, state: () => {} };
let state = 'idle';             // idle, ok, offline, error, signed_out
let running = null;
let again = false;
let generation = 0;             // goes up when the data is cleared, so late replies are ignored
let soon = null;
let resetting = false;          // nothing is sent while everything is being cleared

export const syncState = () => state;

// Everything the status line is allowed to say comes from here.
export const syncInfo = () => ({
  signedIn: Boolean(cloud.account()),
  online: navigator.onLine,
  state,
  waiting: store.hasUnsynced(),
  lastSynced: store.prefs.get('lastSynced'),
});

function setState(next) {
  state = next;
  listeners.state(next, store.hasUnsynced());
}

// A request the server refused because of what was in it. Sending it again won't help.
const rejected = (error) => error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status);

const upsert = (table, rows) => cloud.call(`${table}?on_conflict=id`, {
  body: rows,
  headers: { prefer: 'resolution=merge-duplicates,return=minimal' },
});

// Gives false if the server refused any row.
async function push(userId) {
  let allTaken = true;
  for (const [table, columns] of Object.entries(COLUMNS)) {
    const waiting = store.unsynced(table).map((record) => ({
      record,
      version: record.updated_at,
      row: { user_id: userId, ...Object.fromEntries(columns.map((name) => [name, record[name] ?? null])) },
    }));
    for (let from = 0; from < waiting.length; from += BATCH) {
      const sent = waiting.slice(from, from + BATCH);
      try {
        await upsert(table, sent.map((item) => item.row));
        for (const item of sent) store.markSynced(table, item.record, item.version);
      } catch (error) {
        if (!rejected(error)) throw error;
        // One bad row must not hold back all the others, so send them one at a time.
        for (const item of sent) {
          try {
            await upsert(table, [item.row]);
            store.markSynced(table, item.record, item.version);
          } catch (single) {
            if (!rejected(single)) throw single;
            allTaken = false;
          }
        }
      }
    }
  }
  return allTaken;
}

async function pull(started) {
  const since = store.prefs.get('syncedUpTo') ?? '1970-01-01T00:00:00Z';
  const data = await cloud.call('rpc/changes_since', { body: { since } });
  if (started !== generation) return;
  let changed = false;
  const saves = [];
  for (const [table, columns] of Object.entries(COLUMNS)) {
    for (const row of data[table]) {
      const result = store.applyRemote(table, row, columns);
      changed ||= result.changed;
      saves.push(result.saved);
    }
  }
  await Promise.all(saves);      // only move the marker once it's safely on the phone
  if (started !== generation) return;
  store.prefs.set('syncedUpTo', new Date(Date.parse(data.now) - OVERLAP).toISOString());
  if (changed) listeners.changed();
}

async function cycle() {
  const user = cloud.account();
  if (!user) return;
  const started = generation;
  try {
    const allTaken = await push(user.id);
    if (started !== generation) return;
    await pull(started);
    if (started !== generation) return;
    if (allTaken) store.prefs.set('lastSynced', Date.now());
    setState(allTaken ? 'ok' : 'error');
  } catch (error) {
    if (started !== generation) return;
    setState(error.status === 0 ? 'offline' : error.code === 'signed_out' ? 'signed_out' : 'error');
  }
}

export function syncNow() {
  if (resetting || !cloud.isSetUp || !cloud.account()) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      await cycle();
    } while (again);
  })().finally(() => { running = null; });
  return running;
}

// ---------- Account actions ----------

export async function signIn(email, password, { create = false } = {}) {
  await (create ? cloud.signUp : cloud.signIn)(email, password);
  const user = cloud.account();
  const owner = store.prefs.get('owner');
  // Never mix one person's tasks into another person's account.
  if (owner && owner !== user.id && store.hasData()) {
    await cloud.signOut();
    throw new cloud.CloudError(409, 'other_account');
  }
  generation++;
  store.prefs.set('owner', user.id);
  store.prefs.set('hadAccount', true);      // kept after signing out, so deleting can say the truth
  store.prefs.set('syncedUpTo', null);
  store.markAllUnsynced();        // includes everything added before there was an account
  syncNow();
}

// The phone is cleared straight away. Telling the server can take as long as it likes,
// and anything still in flight is ignored because the generation has moved on.
export async function signOut() {
  generation++;
  again = false;
  state = 'idle';
  cloud.signOut();
  await store.clearData();
}

// Empties the phone and, when signed in, the account's tasks, but keeps the account.
export async function startOver() {
  resetting = true;
  try {
    if (cloud.isSetUp && cloud.account()) {
      await running;            // nothing half-sent may land after the delete
      // "id is not null" means every row, and the database only lets you reach your own.
      for (const table of Object.keys(COLUMNS)) await cloud.call(`${table}?id=not.is.null`, { method: 'DELETE' });
    }
    generation++;
    again = false;
    await store.startOver();
  } finally {
    resetting = false;
  }
}

export async function deleteEverything() {
  if (cloud.isSetUp && cloud.account()) {
    await cloud.call('rpc/delete_account');     // throws if offline, and then nothing is deleted
    generation++;
    again = false;
    state = 'idle';
    store.prefs.set('auth', null);
  }
  await store.deleteAll();
}

// ---------- When to sync ----------

export function startSync(callbacks) {
  listeners = callbacks;
  if (!cloud.isSetUp) return;
  const visible = () => document.visibilityState === 'visible';
  // Not on top of a round still going: on a slow line that would keep it going for ever,
  // and signing out waits for it.
  setInterval(() => { if (visible() && navigator.onLine && !running) syncNow(); }, EVERY);
  window.addEventListener('online', syncNow);
  document.addEventListener('visibilitychange', syncNow);
  store.whenChanged(() => {
    clearTimeout(soon);
    soon = setTimeout(syncNow, 500);
  });
  syncNow();
}
