// Asking for a first step. This never throws: without the AI, the stored steps take over.

import * as cloud from './cloud.js';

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

// The steps that follow a first step. Gives [{ step, minutes }] or null.
export async function plan(title, notes, first) {
  if (!navigator.onLine) return null;
  try {
    const data = await cloud.invoke('shrink', { mode: 'plan', title, notes: notes ?? '', done: [first] }, 20_000);
    return Array.isArray(data?.steps) && data.steps.length ? data.steps : null;
  } catch { return null; }
}

// The coach's answer to what was typed, or null. Only those words and one title are sent.
export async function ask(message, title) {
  try {
    const data = await cloud.invoke('shrink', { mode: 'coach', message, title });
    return typeof data?.reply === 'string' ? data.reply : null;
  } catch { return null; }
}
