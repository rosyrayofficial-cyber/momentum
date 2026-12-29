// Asking for a first step. This never throws: without the AI, the stored steps take over.

import * as cloud from './cloud.js?v=29';
import { nowStamp } from './when.js?v=29';

export const aiState = () => (!cloud.isSetUp ? 'none' : !cloud.account() ? 'signed_out' : 'ready');

// Gives { step, minutes, cue }, { question }, { care: true } or { failed: true }.
export async function suggest(title, notes = '', done = []) {
  if (!navigator.onLine) return { failed: true };
  try {
    const data = await cloud.invoke('shrink', { title, notes, ...(done.length && { done }) });
    if (data?.step || data?.question || data?.care) return data;
  } catch { /* offline, rate limited, not set up: all mean "use the stored step" */ }
  return { failed: true };
}

// What was said or typed, as tasks and a short answer. Gives { text, tasks, reply, audio },
// { care: true } or { failed: true }. `limit` says today's requests are used up.
export async function talk(body) {
  if (!navigator.onLine) return { failed: true };
  try {
    const data = await cloud.invoke('shrink', { mode: 'voice', now: nowStamp(), ...body }, 45_000);
    if (data?.care || data?.failed || Array.isArray(data?.tasks)) return data;
  } catch (error) {
    return { failed: true, limit: error.status === 429 };
  }
  return { failed: true };
}

// One message in the chat about a task. Gives { reply, draft, heard, audio }, { care: true } or
// { failed: true }. `heard` is what a recording said, '' if nothing could be made out.
export async function helpWith(body) {
  if (!navigator.onLine) return { failed: true };
  try {
    const data = await cloud.invoke('shrink', { mode: 'help', ...body }, 70_000);
    if (data?.care || data?.reply || data?.draft || typeof data?.heard === 'string') return data;
  } catch (error) {
    return { failed: true, limit: error.status === 429 };
  }
  return { failed: true };
}
