// Talking to Supabase: signing in, and sending requests as the signed-in person.
// Plain fetch, so there's no library to download.

import { SUPABASE_KEY, SUPABASE_URL } from './config.js?v=48';
import { prefs } from './store.js?v=48';

export const isSetUp = Boolean(SUPABASE_URL && SUPABASE_KEY);
export const account = () => prefs.get('auth')?.user ?? null;

export class CloudError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;       // 0 means no connection
    this.code = code;
  }
}

async function request(path, { method = 'POST', body, token, headers, timeout = 15_000 } = {}) {
  let response;
  try {
    response = await fetch(SUPABASE_URL + path, {
      method,
      headers: {
        apikey: SUPABASE_KEY,
        'content-type': 'application/json',
        ...(token && { authorization: `Bearer ${token}` }),
        ...headers,
      },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(timeout),
    });
  } catch {
    throw new CloudError(0, 'offline');
  }
  let data = null;
  try { data = await response.json(); } catch { /* some replies are empty */ }
  if (!response.ok) {
    throw Object.assign(new CloudError(response.status, data?.error_code ?? data?.code, data?.msg ?? data?.message), { data });
  }
  return data;
}

function keep(data) {
  prefs.set('auth', {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: Date.now() + data.expires_in * 1000,
    user: { id: data.user.id, email: data.user.email },
  });
}

// The first visit's one free try of the microphone: no account, only the recording is sent.
export const tryVoice = (body) => request('/functions/v1/shrink', { body: { mode: 'try', ...body }, timeout: 30_000 });

export async function signIn(email, password) {
  keep(await request('/auth/v1/token?grant_type=password', { body: { email, password } }));
}

export async function signUp(email, password) {
  const data = await request('/auth/v1/signup', { body: { email, password } });
  // No token means the project still asks people to confirm by email.
  if (!data.access_token) throw new CloudError(400, 'confirm_email_on');
  keep(data);
}

export async function signOut() {
  const auth = prefs.get('auth');
  prefs.set('auth', null);
  if (auth) await request('/auth/v1/logout?scope=local', { token: auth.access_token }).catch(() => {});
}

// Access tokens last an hour. Only one refresh runs at a time.
let refreshing = null;

async function refresh() {
  refreshing ??= (async () => {
    const auth = prefs.get('auth');
    if (!auth) throw new CloudError(401, 'signed_out');
    // Signing out, or in again, while this is on its way must not be undone by the answer.
    const still = () => prefs.get('auth')?.refresh_token === auth.refresh_token;
    try {
      const data = await request('/auth/v1/token?grant_type=refresh_token', { body: { refresh_token: auth.refresh_token } });
      if (!prefs.get('auth')) throw new CloudError(401, 'signed_out');
      if (still()) keep(data);
    } catch (error) {
      if (![400, 401, 403].includes(error.status)) throw error;      // try again later
      if (still()) prefs.set('auth', null);
      throw new CloudError(401, 'signed_out');
    }
  })().finally(() => { refreshing = null; });
  return refreshing;
}

async function token() {
  if (!prefs.get('auth')) throw new CloudError(401, 'signed_out');
  if (prefs.get('auth').expires_at - Date.now() < 60_000) await refresh();
  return prefs.get('auth').access_token;
}

// A request made as the signed-in person.
async function asUser(path, options = {}) {
  try {
    return await request(path, { ...options, token: await token() });
  } catch (error) {
    if (error.status !== 401 || error.code === 'signed_out') throw error;
    await refresh();
    return request(path, { ...options, token: await token() });
  }
}

export const call = (path, options) => asUser(`/rest/v1/${path}`, options);                 // the database
export const invoke = (name, body, timeout = 10_000) => asUser(`/functions/v1/${name}`, { body, timeout });   // a server function
