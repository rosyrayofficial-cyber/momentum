// Reminders on this phone: asking for permission, and telling the server where to send them.
// Each message is encrypted for this phone, so Apple and Google deliver it without reading it.

import * as cloud from './cloud.js?v=48';
import * as store from './store.js?v=48';
import { VAPID_PUBLIC_KEY } from './config.js?v=48';

const isIphone = /iPhone|iPad/.test(navigator.userAgent);
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// { morning: '08:00' or null, nudge, names, timer, monday }, or null while reminders are off.
export const settings = () => store.prefs.get('reminders');

// 'on', 'off' (can be switched on), or why it can't be.
export function pushState() {
  if (!cloud.isSetUp) return 'none';
  if (isIphone && !installed()) return 'install';         // an iPhone only allows it from the Home Screen
  if (!cloud.account()) return 'signed_out';
  if (!supported()) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return settings() && Notification.permission === 'granted' ? 'on' : 'off';
}

const serverKey = () => Uint8Array.from(atob(VAPID_PUBLIC_KEY.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function subscription(create) {
  const registration = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) => { setTimeout(() => reject(new Error('no worker')), 8_000); }),
  ]);
  return (await registration.pushManager.getSubscription())
    ?? (create ? registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: serverKey() }) : null);
}

async function save(next) {
  const { endpoint, keys } = (await subscription(true)).toJSON();
  await cloud.call('rpc/save_push', { body: {
    p_endpoint: endpoint, p_key: keys.p256dh, p_auth: keys.auth, p_show: next.names,
    p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Etc/Universal', p_morning: next.morning, p_nudge: next.nudge,
    p_timer: next.timer ?? null, p_monday: next.monday ?? null,       // null: the server keeps what it has
  } });
  store.prefs.set('reminders', next);
}

// Must be called straight from a tap: the phone only asks for permission then.
export async function turnOn() {
  if (await Notification.requestPermission() !== 'granted') return false;
  await save({ morning: null, nudge: true, names: true, ...settings() });
  return true;
}

export const change = (changes) => save({ ...settings(), ...changes });

export async function turnOff() {
  if (!settings()) return;                     // never on: nothing to take away, nothing to wait for
  store.prefs.set('reminders', null);
  if (!supported()) return;
  try {
    const current = await subscription(false);
    if (!current) return;
    if (cloud.account()) await cloud.call(`push_subscriptions?endpoint=eq.${encodeURIComponent(current.endpoint)}`, { method: 'DELETE' }).catch(() => {});
    await current.unsubscribe();
  } catch { /* the server drops an address that stops answering */ }
}

// Each launch tells the server this phone's address and time zone again, in case either changed.
export async function refreshPush() {
  if (!settings() || !cloud.account() || !navigator.onLine || !supported()) return;
  if (Notification.permission !== 'granted') { store.prefs.set('reminders', null); return; }
  await save(settings()).catch(() => {});
}
