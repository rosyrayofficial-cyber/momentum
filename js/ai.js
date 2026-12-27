// Asking for a first step. This never throws: without the AI, the stored steps take over.

import * as cloud from './cloud.js';

export const aiState = () => (!cloud.isSetUp ? 'none' : !cloud.account() ? 'signed_out' : 'ready');

// Gives { step, minutes, cue }, { question } or { failed: true }.
export async function suggest(title, notes = '', done = []) {
  if (!navigator.onLine) return { failed: true };
  try {
    const data = await cloud.invoke('shrink', { title, notes, ...(done.length && { done }) });
    if (data?.step || data?.question) return data;
  } catch { /* offline, rate limited, not set up: all mean "use the stored step" */ }
  return { failed: true };
}
