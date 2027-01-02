// Time is always worked out from timestamps, never by counting ticks.
// That keeps it right after a lock screen, a phone call or a restart.

export const SESSION_MINUTES = 5;      // unless Settings says otherwise

export const endsAt = (session) => Date.parse(session.started_at) + session.planned_minutes * 60_000;
export const msLeft = (session, now = Date.now()) => Math.max(0, endsAt(session) - now);
export const fractionLeft = (session, now) => Math.min(1, msLeft(session, now) / (session.planned_minutes * 60_000));

// A session never runs past its planned end, however late the user comes back.
export const endTime = (session, now = Date.now()) => Math.min(now, endsAt(session));
export const minutesSpent = (session, end) => Math.max(0, (end - Date.parse(session.started_at)) / 60_000);

// "4:58", on the ring.
export function clockText(ms) {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function leftText(ms) {
  if (ms <= 0) return "Time’s up";
  const minutes = Math.ceil(ms / 60_000);
  return minutes === 1 ? 'Last minute' : `${minutes} minutes left`;
}
