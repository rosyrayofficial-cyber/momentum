// The app's state. Screens read it from memory, so changes show at once.
// Every change is also written to IndexedDB in the background.

import * as db from './db.js';

const tables = { tasks: [], sessions: [], parked_thoughts: [] };
let onSaveError = () => {};

export async function load() {
  for (const name of db.STORES) tables[name] = await db.getAll(name);
}
export function whenSaveFails(callback) { onSaveError = callback; }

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

// field_times records when each field last changed on this device.
// Milestone 2 needs it for "last write wins, per field".
function change(table, record, fields) {
  const now = new Date().toISOString();
  for (const [name, value] of Object.entries(fields)) {
    if (record[name] === value) continue;
    record[name] = value;
    record.field_times[name] = now;
  }
  record.updated_at = now;
  db.put(table, record).catch(() => onSaveError());
  return record;
}

function create(table, fields) {
  const record = {
    id: crypto.randomUUID(),
    user_id: null,                  // filled in once there are accounts
    created_at: new Date().toISOString(),
    device_id: deviceId(),
    field_times: {},
  };
  tables[table].push(record);
  return change(table, record, fields);
}

// ---------- Tasks ----------

// The card on Now is simply the open task with the lowest queue_at.
export const openTasks = () => tables.tasks
  .filter((task) => task.status === 'open')
  .sort((a, b) => a.queue_at - b.queue_at);
export const parkedTasks = () => tables.tasks.filter((task) => task.status === 'parked');
export const currentTask = () => openTasks()[0] ?? null;
export const findTask = (id) => tables.tasks.find((task) => task.id === id) ?? null;

const lastPlace = () => Math.max(0, ...openTasks().map((task) => task.queue_at)) + 1;
const firstPlace = () => Math.min(1, ...openTasks().map((task) => task.queue_at)) - 1;

export function addTask(title) {
  navigator.storage?.persist?.().catch(() => {});   // ask the phone not to clear our data
  return create('tasks', {
    title, notes: '', deadline: null, priority: 0, status: 'open',
    first_step: null, size_estimate: null, frozen_step: null,
    cue: null, if_then_plan: null, frozen_count: 0, queue_at: lastPlace(),
  });
}
export const updateTask = (task, fields) => change('tasks', task, fields);
export const makeCurrent = (task) => updateTask(task, { status: 'open', queue_at: firstPlace() });
export const sendToBack = (task) => updateTask(task, { queue_at: lastPlace() });
export const parkTask = (task) => updateTask(task, { status: 'parked' });
export const reopenTask = (task) => updateTask(task, { status: 'open', queue_at: lastPlace() });

// The one next step to show. A step chosen while frozen is a temporary way in,
// so it covers the real first step until the next session ends.
export const stepOf = (task) => task.frozen_step ?? task.first_step ?? task.title;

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
    cue_used: null,
    sound_on: false,
    vibration_on: false,
    streak_setting: false,
    theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light',
    time_of_day: hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening',
    device_type: /iPhone|iPad/.test(navigator.userAgent) ? 'iphone' : /Android/.test(navigator.userAgent) ? 'android' : 'other',
  });
}
export const updateSession = (session, fields) => change('sessions', session, fields);

// A session with no end is still running, even if the app was closed in between.
export const runningSession = () => tables.sessions
  .filter((session) => !session.ended_at)
  .sort((a, b) => b.started_at.localeCompare(a.started_at))[0] ?? null;

// ---------- Parked thoughts ----------

export const parkedThoughts = () => tables.parked_thoughts.filter((thought) => thought.resolved_as === 'pending');
export function parkThought(text, session) {
  create('parked_thoughts', { text, session_id: session?.id ?? null, resolved_as: 'pending' });
  if (session) updateSession(session, { parked_count: session.parked_count + 1 });
}
export const resolveThought = (thought, as) => change('parked_thoughts', thought, { resolved_as: as });

// ---------- Export and delete ----------

export const exportAll = () => ({ app: 'Momentum', exported_at: new Date().toISOString(), ...tables });

export async function deleteAll() {
  await db.clearAll();
  for (const name of db.STORES) tables[name] = [];
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('momentum.')) localStorage.removeItem(key);
  }
}
