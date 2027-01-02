// Atlas's reminders. The database calls this once a minute (supabase/reminders-cron.sql). It asks
// which messages are due (claim_notices in schema.sql, which makes sure each goes once), encrypts
// them and hands them to the phone's push service. Only the database may call it.

import { encrypt, vapid } from './webpush.ts';

const APP = 'https://rosyrayofficial-cyber.github.io/momentum/';

type Notice = { user_id: string; kind: 'at' | 'morning' | 'nudge' | 'timer' | 'monday'; ref: string; task_id: string; title: string; step: string | null };
type Phone = { endpoint: string; user_id: string; p256dh: string; auth: string; show_names: boolean };

const short = (text: string, most: number) => (text.length > most ? `${text.slice(0, most - 1)}…` : text);

// The straight talker: what to do, and the first move. Without task names, nothing about the task.
const GOING_QUIET = 'Last one for now. I’ll be quiet until you’re back.';

export function words(notice: Notice, names: boolean) {
  const last = notice.kind === 'nudge' && notice.ref.endsWith('|last');       // the third with no answer
  const title = short(notice.title, 80);
  const step = notice.step && notice.step !== notice.title ? short(notice.step, 120) : '';
  if (!names) {
    const quiet = { at: 'Your reminder.', morning: 'Morning. Your first step is ready.', nudge: 'One thing is still open.',
      timer: 'Time’s up.', monday: 'New week. Your first step is ready.' };
    return { title: 'Atlas', body: last ? GOING_QUIET : quiet[notice.kind] };
  }
  if (notice.kind === 'morning') return { title: `Morning. First: ${title}`, body: step || 'Open Atlas to start.' };
  if (notice.kind === 'monday') return { title: `New week. First: ${title}`, body: step || 'Open Atlas to start.' };
  if (notice.kind === 'timer') return { title: 'Time’s up', body: `${step ? `${step} ` : ''}Done, or a few more minutes?` };
  if (notice.kind === 'nudge') return { title: `Still open: ${title}`, body: last ? GOING_QUIET : step ? `Two minutes is a start: ${step}` : 'Two minutes is a start.' };
  return { title, body: step ? `Start: ${step}` : 'Now.' };
}

export async function handle(request: Request): Promise<Response> {
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const secret = Deno.env.get('REMIND_SECRET');
  if (request.method !== 'POST' || !secret || request.headers.get('x-cron-secret') !== secret) return reply(401, { error: 'not_allowed' });
  const publicKey = Deno.env.get('VAPID_PUBLIC_KEY');
  const privateKey = Deno.env.get('VAPID_PRIVATE_KEY');
  if (!publicKey || !privateKey) return reply(503, { error: 'not_set_up' });

  const base = Deno.env.get('SUPABASE_URL')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const database = (path: string, init: RequestInit = {}) => fetch(`${base}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: service, authorization: `Bearer ${service}`, 'content-type': 'application/json' },
  });

  const claimed = await database('rpc/claim_notices', { method: 'POST', body: '{}' });
  if (!claimed.ok) return reply(503, { error: 'database', status: claimed.status });
  const due = await claimed.json() as Notice[];
  if (!due.length) return reply(200, { due: 0 });

  // Gives a claim back, so the next minute tries again.
  const release = (notice: Notice) =>
    database(`notices?user_id=eq.${notice.user_id}&kind=eq.${notice.kind}&ref=eq.${encodeURIComponent(notice.ref)}`, { method: 'DELETE' });

  const people = [...new Set(due.map((notice) => notice.user_id))];
  const found = await database(`push_subscriptions?select=endpoint,user_id,p256dh,auth,show_names&user_id=in.(${people.join(',')})`);
  if (!found.ok) {
    await Promise.all(due.map(release));
    return reply(503, { error: 'database', status: found.status });
  }
  const phones = await found.json() as Phone[];

  // Only the kind of message and the push service's answer are reported, never any words.
  const results: { kind: string; status: number; reason?: string }[] = [];
  await Promise.all(due.map(async (notice) => {
    let delivered = false;
    let retry = false;
    for (const phone of phones.filter((entry) => entry.user_id === notice.user_id)) {
      const { title, body } = words(notice, phone.show_names);
      // The "declarative" shape: newer iPhones show it themselves, older ones leave it to sw.js.
      const message = { web_push: 8030, notification: { title, body, navigate: `${APP}?task=${notice.task_id}` } };
      let status = 0;
      let reason: string | undefined;
      try {
        const sent = await fetch(phone.endpoint, {
          method: 'POST',
          signal: AbortSignal.timeout(8_000),
          headers: {
            authorization: await vapid(phone.endpoint, APP, publicKey, privateKey),
            'content-encoding': 'aes128gcm',
            'content-type': 'application/octet-stream',
            ttl: '3600',
            urgency: 'high',
          },
          body: await encrypt(new TextEncoder().encode(JSON.stringify(message)), phone.p256dh, phone.auth),
        });
        status = sent.status;
        if (!sent.ok) reason = (await sent.text()).slice(0, 100);          // the push service's own word for it
      } catch { /* no connection to the push service, or a key that can't be read */ }
      results.push({ kind: notice.kind, status, ...(reason && { reason }) });
      if (status >= 200 && status < 300) delivered = true;
      else if (status === 404 || status === 410) await database(`push_subscriptions?endpoint=eq.${encodeURIComponent(phone.endpoint)}`, { method: 'DELETE' });
      else if (!status || status === 429 || status >= 500) retry = true;
    }
    if (!delivered && retry) await release(notice);          // a passing problem
  }));
  return reply(200, { due: due.length, results });
}

Deno.serve(handle);
