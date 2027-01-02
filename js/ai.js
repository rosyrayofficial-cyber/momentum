// Asking for a first step. This never throws: without the AI, the stored steps take over.

import * as cloud from './cloud.js?v=39';
import { nowStamp } from './when.js?v=39';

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

// A smaller piece of a step that is too big to face. '' when the AI can't give one just now.
export async function smallerPiece(title, step) {
  if (!navigator.onLine) return '';
  try {
    return (await cloud.invoke('shrink', { title, smaller: step }, 6_000))?.step ?? '';
  } catch {
    return '';
  }
}

// Today's requests are used up: when they come back, if the server said.
const limitOf = (error) => (error.status === 429 ? error.data?.retry_at ?? true : false);

// What was said or typed, as tasks and a short answer. Gives { text, tasks, ask, reply, audio },
// { care: true } or { failed: true }. `ask` is 'next' or 'list' for a question about your own list,
// `limit` says today's requests are used up.
export async function talk(body) {
  if (!navigator.onLine) return { failed: true };
  try {
    const data = await cloud.invoke('shrink', { v: 2, mode: 'voice', now: nowStamp(), ...body }, 45_000);
    if (data?.care || data?.failed || Array.isArray(data?.tasks)) return data;
  } catch (error) {
    return { failed: true, limit: limitOf(error) };
  }
  return { failed: true };
}

// One message in the chat about a task. Gives { reply, draft, heard, audio }, { care: true } or
// { failed: true }. `heard` is what a recording said, '' if nothing could be made out.
export async function helpWith(body) {
  if (!navigator.onLine) return { failed: true };
  try {
    const data = await cloud.invoke('shrink', { v: 2, mode: 'help', ...body }, 70_000);
    if (data?.care || data?.reply || data?.draft || typeof data?.heard === 'string') return data;
  } catch (error) {
    return { failed: true, limit: limitOf(error) };
  }
  return { failed: true };
}

// One line read aloud in Atlas's voice, as mp3 in base64. null when it can't be: the phone's own
// voice reads it instead.
export async function sayAloud(text) {
  if (!navigator.onLine) return null;
  try {
    return (await cloud.invoke('shrink', { v: 2, mode: 'say', text }, 15_000))?.audio ?? null;
  } catch {
    return null;
  }
}
