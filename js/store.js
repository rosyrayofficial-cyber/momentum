// The app's state. Screens read it from memory, so changes show at once.
// Every change is also written to IndexedDB in the background.

import * as db from './db.js?v=46';
import { byNext, picked, previousOf, restsUntilDue, timeHasCome, waitsForLater } from './core.js?v=46';
import { appDay, dayStart } from './days.js?v=46';
import { nextTime } from './when.js?v=46';

export { waitsForLater };


const tables = { tasks: [], sessions: [], parked_thoughts: [] };
let onSaveError = () => {};
let onChange = () => {};

// Reads the phone's copy. Records already in memory are updated in place, so screens
// that are holding one keep working.
export async function load() {
  for (const name of db.STORES) {
    const held = new Map(tables[name].map((record) => [record.id, record]));
    for (const fresh of await db.getAll(name)) {
      const record = held.get(fresh.id);
      if (!record) tables[name].push(fresh);
      else if (fresh.updated_at >= record.updated_at) Object.assign(record, fresh);
    }
  }
  // If the phone lost its copy but still thinks it is up to date, fetch everything again.
  if (!hasData()) prefs.set('syncedUpTo', null);
}

// The app can be open twice (a browser tab and the home screen icon). Each tells the
// others what it did, so an old copy never overwrites a newer one.
const others = 'BroadcastChannel' in globalThis ? new BroadcastChannel('momentum') : null;
const tell = (message) => others?.postMessage(message);

export function whenOtherTabChanges(changed) {
  let soon = null;
  if (!others) return;
  others.onmessage = ({ data }) => {
    if (data === 'cleared') { location.reload(); return; }
    clearTimeout(soon);
    soon = setTimeout(() => load().then(changed).catch(() => {}), 100);
  };
}
export function whenSaveFails(callback) { onSaveError = callback; }
export function whenChanged(callback) { onChange = callback; }

// ---------- Small preferences (localStorage) ----------

export const prefs = {
  get(key, fallback = null) {
    try { return JSON.parse(localStorage.getItem(`momentum.${key}`)) ?? fallback; } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(`momentum.${key}`, JSON.stringify(value)); } catch { /* the default is used next time */ }
  },
};

function deviceId() {
  let id = prefs.get('deviceId');
  if (!id) prefs.set('deviceId', id = crypto.randomUUID());
  return id;
}

// ---------- Creating and changing records ----------

// field_times records when each field last changed, for "last write wins, per field".
// dirty marks a record that hasn't reached the account yet.
function change(table, record, fields) {
  if (!tables[table].includes(record)) return record;    // deleted or signed out since: it stays gone
  const now = new Date().toISOString();
  for (const [name, value] of Object.entries(fields)) {
    if (record[name] === value) continue;
    record[name] = value;
    // Never earlier than the change being replaced, even if another phone's clock runs fast.
    const before = Date.parse(record.field_times[name] ?? 0) || 0;
    record.field_times[name] = before >= Date.parse(now) ? new Date(before + 1).toISOString() : now;
  }
  record.updated_at = now;
  record.dirty = true;
  save(table, record);
  onChange();
  return record;
}

const save = (table, record) => db.put(table, record).then(() => tell('data')).catch(() => onSaveError());

let lastMade = 0;          // several made at once (a spoken list) must keep their order

function create(table, fields, id = crypto.randomUUID()) {
  lastMade = Math.max(Date.now(), lastMade + 1);
  const record = {
    id,
    created_at: new Date(lastMade).toISOString(),
    device_id: deviceId(),
    field_times: {},
  };
  tables[table].push(record);
  return change(table, record, fields);
}

// ---------- Tasks ----------

// "Not now": a task steps back behind the others until tomorrow, until you pick it, or until a
// time of its own comes round again. Kept on this phone only.
const putOff = () => {
  const kept = prefs.get('later');
  return kept?.day === appDay() ? kept.tasks : {};
};
const HALF_HOUR = 30 * 60_000;

// The card on Home is simply the first of these. core.js says what "first" means.
export function openTasks() {
  const later = putOff();
  const aside = (task) => {
    const since = later[task.id];
    return since && !(timeHasCome(task) && Date.parse(task.remind_at) - HALF_HOUR > since) ? since : 0;
  };
  return tables.tasks.filter((task) => task.status === 'open').sort(byNext).sort((a, b) => aside(a) - aside(b));
}

// Gives a way to bring it back.
export function notNow(task) {
  const tasks = putOff();
  const after = Math.max(Date.now(), ...Object.values(tasks).map((time) => time + 1));
  prefs.set('later', { day: appDay(), tasks: { ...tasks, [task.id]: after } });
  return () => prefs.set('later', { day: appDay(), tasks });
}
export const parkedTasks = () => tables.tasks.filter((task) => task.status === 'parked');
export const currentTask = () => openTasks().find((task) => !restsUntilDue(task)) ?? null;

// A repeating task that wasn't done comes round again: on its next day, its time is that day's.
export function rollRepeats(now = Date.now()) {
  const start = dayStart(now);
  for (const task of tables.tasks) {
    if (task.status !== 'open' || !task.repeat_rule || !(Date.parse(task.remind_at) < start)) continue;
    const turn = nextTime(task.remind_at, task.repeat_rule, new Date(start - 1));
    if (turn.getTime() < start + 86_400_000) change('tasks', task, { remind_at: turn.toISOString() });
  }
}
export const findTask = (id) => tables.tasks.find((task) => task.id === id) ?? null;

export function addTask(title) {
  navigator.storage?.persist?.().catch(() => {});   // ask the phone not to clear our data
  return create('tasks', {
    title, notes: '', deadline: null, priority: 0, status: 'open',
    first_step: null, size_estimate: null, frozen_step: null,
    cue: null, if_then_plan: null, frozen_count: 0, queue_at: Date.now(), substeps: null, want: null, remind_at: null,
    repeat_rule: null,
  });
}
export const updateTask = (task, fields) => change('tasks', task, fields);

// An id worked out from another one, so two phones that finish the same repeating task make the
// same next one instead of two.
function idAfter(id) {
  let hex = '';
  for (let seed = 1; seed <= 4; seed++) {
    let hash = 2166136261 ^ seed;
    for (const letter of `${seed}:${id}`) hash = Math.imul(hash ^ letter.charCodeAt(0), 16777619);
    hex += (hash >>> 0).toString(16).padStart(8, '0');
  }
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

// A finished task that repeats comes back, ready for its next time. Gives a way to take that back.
export function repeatTask(task, now = new Date()) {
  if (!task.repeat_rule || !task.title) return () => {};
  const id = idAfter(task.id);
  const existing = findTask(id);
  if (existing?.title) return () => {};          // already made, here or on another phone
  const at = task.remind_at ? nextTime(task.remind_at, task.repeat_rule, now) : null;
  const dueDay = task.deadline ?? (at ? null : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59));
  const steps = task.substeps?.map((step) => ({ ...step, done: false })) ?? null;
  const fields = {
    title: task.title, notes: task.notes ?? '', status: 'open', priority: 0, frozen_step: null, frozen_count: 0,
    substeps: steps, first_step: steps?.[0]?.text ?? task.first_step, size_estimate: steps?.[0]?.minutes ?? task.size_estimate,
    remind_at: at?.toISOString() ?? null, deadline: dueDay ? nextTime(dueDay, task.repeat_rule, now).toISOString() : null,
    repeat_rule: task.repeat_rule, cue: null, if_then_plan: null, want: null, queue_at: Date.now(),
  };
  const next = existing ? change('tasks', existing, fields) : create('tasks', { ...fields }, id);
  return () => change('tasks', next, { status: 'done', ...ERASED.tasks });
}

// Makes a change and gives back a function that undoes exactly that change.
function reversibly(table, record, fields) {
  const before = previousOf(record, fields);
  change(table, record, fields);
  return () => change(table, record, before);
}

export const makeCurrent = (task) => {
  const { [task.id]: aside, ...others } = putOff();
  if (aside) prefs.set('later', { day: appDay(), tasks: others });
  if (currentTask() !== task) updateTask(task, picked(openTasks()));
};

// ---------- Deleting ----------

// A delete only hides the thing at first. When the chance to undo has passed, its words
// are erased. The empty row stays, so the other phone hears about it too.
const ERASED = {
  tasks: { title: '', notes: '', first_step: null, frozen_step: null, size_estimate: null, cue: null, if_then_plan: null, substeps: null, want: null },
  parked_thoughts: { text: '' },
};

function softDelete(table, record, fields) {
  const undo = reversibly(table, record, fields);
  const due = Date.now() + 10_000;
  prefs.set('purge', [...prefs.get('purge', []), { table, id: record.id, due }]);
  return () => {
    prefs.set('purge', prefs.get('purge', []).filter((item) => item.id !== record.id));
    undo();
  };
}
export const deleteTask = (task) => softDelete('tasks', task, { status: 'done' });

export function purge(id) {
  const chats = prefs.get('help', {});        // a deleted task's chat goes with it
  if (id in chats) {
    delete chats[id];
    prefs.set('help', chats);
  }
  const queue = prefs.get('purge', []);
  const item = queue.find((entry) => entry.id === id);
  if (!item) return;
  prefs.set('purge', queue.filter((entry) => entry !== item));
  const record = tables[item.table].find((entry) => entry.id === id);
  if (!record) return;
  change(item.table, record, ERASED[item.table]);
  if (item.table !== 'tasks') return;
  for (const session of tables.sessions.filter((entry) => entry.task_id === id)) change('sessions', session, { step: '' });
}

// For deletes that were still waiting when the app was closed.
export function purgeWaiting() {
  for (const { id, due } of prefs.get('purge', [])) setTimeout(() => purge(id), Math.max(0, due - Date.now()));
}

// The one next step to show. A step chosen while frozen is a temporary way in,
// so it covers the real first step until the next session ends.
// The first step not yet ticked off, if the task has steps and they're switched on.
export const openSubstep = (task) => (prefs.get('substeps', true) ? task.substeps?.find((step) => !step.done) ?? null : null);
export const usualStep = (task) => openSubstep(task)?.text ?? task.first_step ?? task.title;
export const stepOf = (task) => task.frozen_step ?? usualStep(task);

// Once every step is ticked, what's left is to look it over. Never back to step one.
export const FINISH_STEP = 'Check that it’s finished.';

// Tasks finished since a moment. A deleted task also reads as done, so those are left out.
export function finishedSince(time) {
  const deleted = new Set(prefs.get('purge', []).map((item) => item.id));
  return tables.tasks.filter((task) => task.status === 'done' && task.title && !deleted.has(task.id)
    && Date.parse(task.field_times.status) >= time);
}

// Time on a task's timers, in minutes, and how many of its steps were ticked off.
export const minutesOn = (id) => tables.sessions.filter((session) => session.task_id === id)
  .reduce((sum, session) => sum + (session.actual_minutes ?? 0), 0);
export const stepsTicked = (task) => (task.substeps ?? []).filter((step) => step.done).length;

// ---------- Today ----------

export const ENOUGH = 3;               // three things done is a good day
const tonight = () => dayStart() + 86_400_000;
export const mustToday = (task) => task.priority > 0 || Date.parse(task.deadline) < tonight() || Date.parse(task.remind_at) < tonight();
export const forToday = (task) => !(Date.parse(task.remind_at) >= tonight()) && !(task.repeat_rule && Date.parse(task.deadline) >= tonight())
  // Due in weeks is not today's business, unless you picked it or started on it.
  && (task.priority > 0 || task.substeps?.some((step) => step.done) || !(Date.parse(task.deadline) >= tonight() + 6 * 86_400_000));

// Nothing more has to happen today: nothing is left, or enough is done and the rest can wait.
export function dayIsDone() {
  const left = openTasks().filter(forToday);
  return !left.length || (finishedSince(dayStart()).length >= ENOUGH && !left.some(mustToday));
}

// ---------- Sessions ----------

export function startSession(task, minutes) {
  const hour = new Date().getHours();
  return create('sessions', {
    task_id: task.id,
    step: stepOf(task),
    started_at: new Date().toISOString(),
    ended_at: null,
    planned_minutes: minutes,
    actual_minutes: null,
    outcome: null,
    stuck_reason: null,
    parked_count: 0,
    cue_used: task.if_then_plan,
    sound_on: prefs.get('effects', !(prefs.get('startSound') === false && prefs.get('endSound') === false)) || prefs.get('music', false),
    vibration_on: prefs.get('vibrate', false) && /Android/.test(navigator.userAgent),
    streak_setting: false,
    theme: 'light',
    time_of_day: hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening',
    device_type: /iPhone|iPad/.test(navigator.userAgent) ? 'iphone' : /Android/.test(navigator.userAgent) ? 'android' : 'other',
  });
}
export const updateSession = (session, fields) => change('sessions', session, fields);
export const endedSessions = () => tables.sessions.filter((session) => session.ended_at);
// A real start: something got done, or at least a minute was spent. A tap on Start and
// straight back out again isn't counted as anything.
export const counted = (session) => session.outcome === 'finished' || session.outcome === 'progressed' || session.actual_minutes >= 1;
export const countedSessions = () => endedSessions().filter(counted);

// A session with no end is still running, even if the app was closed in between.
// Only this phone's sessions count: one running on another phone must not take over here.
export const runningSession = () => tables.sessions
  .filter((session) => !session.ended_at && session.device_id === deviceId())
  .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))[0] ?? null;

// ---------- Syncing ----------

export const hasData = () => db.STORES.some((name) => tables[name].length > 0);
export const unsynced = (table) => tables[table].filter((record) => record.dirty);
export const hasUnsynced = () => db.STORES.some((name) => unsynced(name).length > 0);

export function markSynced(table, record, version) {
  if (record.updated_at !== version) return;      // changed again while it was being sent
  if (!tables[table].includes(record)) return;    // signed out or deleted meanwhile
  record.dirty = false;
  save(table, record);
}

export function markAllUnsynced() {
  for (const name of db.STORES) {
    for (const record of tables[name]) {
      record.dirty = true;
      save(name, record);
    }
  }
}

const TIMES = ['created_at', 'updated_at', 'started_at', 'ended_at', 'deadline', 'remind_at'];
const stamp = (time) => (time ? Date.parse(time) : 0);

// Takes in a record from the account. A field changed more recently here is kept.
export function applyRemote(table, row, columns) {
  let record = tables[table].find((item) => item.id === row.id);
  let changed = !record;
  if (!record) tables[table].push(record = { id: row.id, field_times: {}, dirty: false });

  for (const name of columns) {
    if (name === 'field_times' || name === 'updated_at') continue;
    const theirs = row.field_times?.[name];
    if (stamp(record.field_times[name]) > stamp(theirs)) continue;
    let value = row[name];
    if (value && TIMES.includes(name)) value = new Date(value).toISOString();     // one format everywhere
    if (record[name] !== value) {
      record[name] = value;
      changed = true;
    }
    if (theirs) record.field_times[name] = theirs;
  }
  if (stamp(row.updated_at) > stamp(record.updated_at)) record.updated_at = new Date(row.updated_at).toISOString();
  return { changed, saved: db.put(table, record).then(() => changed && tell('data')) };
}

// ---------- Export and delete ----------

// Help chats stay on this phone. Those of tasks that are done or deleted are removed, once
// Undo can no longer bring the task back.
const liveChats = () => Object.fromEntries(Object.entries(prefs.get('help', {}))
  .filter(([id]) => ['open', 'parked'].includes(findTask(id)?.status)));
export const pruneChats = () => prefs.set('help', liveChats());

// The last thing Atlas wrote for a finished task stays on this phone, so it can be read and copied
// again from the Finished list.
const DRAFTS = 30;
export const draftOf = (id) => prefs.get('drafts', {})[id] ?? '';
export function keepDraft(id) {
  const draft = [...(prefs.get('help', {})[id] ?? [])].reverse().find((message) => message.draft)?.draft;
  if (draft) prefs.set('drafts', Object.fromEntries([...Object.entries(prefs.get('drafts', {})).filter(([other]) => other !== id), [id, draft]].slice(-DRAFTS)));
}

export const exportAll = () => ({ app: 'Atlas', exported_at: new Date().toISOString(), ...tables, help_chats: liveChats(), kept_drafts: prefs.get('drafts', {}) });

// Removes the records but keeps this phone's settings. Used when signing out.
export async function clearData() {
  await db.clearAll();
  for (const name of db.STORES) tables[name] = [];
  prefs.set('owner', null);
  prefs.set('syncedUpTo', null);
  prefs.set('lastSynced', null);
  prefs.set('purge', []);
  prefs.set('help', {});
  prefs.set('drafts', {});
  prefs.set('later', null);
  prefs.set('days', []);
  prefs.set('best', 0);
  prefs.set('pendingTell', null);
  tell('cleared');
}

// A brand new start that stays signed in: the records and settings go, the account stays.
export async function startOver() {
  const kept = ['auth', 'owner', 'hadAccount', 'deviceId'].map((key) => [key, prefs.get(key)]);
  await deleteAll();
  for (const [key, value] of kept) if (value !== null) prefs.set(key, value);
}

export async function deleteAll() {
  await clearData();
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('momentum.')) localStorage.removeItem(key);
  }
}
