// Week: the last seven days, earned badges, and what seems to work.

import { $, defineScreen, el } from './ui.js';
import * as store from './store.js';
import { openCapture } from './capture.js';
import { BADGES, ENOUGH, lastSevenDays, whatWorks } from './records.js';

const dayName = (date, back) => (back === 0 ? 'Today' : back === 1 ? 'Yesterday'
  : date.toLocaleDateString('en-GB', { weekday: 'long' }));
const sessionsText = (count) => (count === 0 ? 'No sessions' : count === 1 ? '1 session' : `${count} sessions`);

function render() {
  const sessions = store.doneSessions();

  const asking = store.prefs.get('weekly', true) && new Date().getDay() === store.prefs.get('weeklyDay', 1);
  $('weekly').hidden = !asking;

  // Only today and the days with something in them: a column of empty days reads as failure.
  const days = lastSevenDays(sessions).map((day, back) => ({ ...day, back })).filter((day) => day.count || !day.back);
  $('day-list').replaceChildren(...days.map(({ date, count, back }) => {
    const row = el('li', count ? '' : 'quiet-day');
    row.append(el('span', 'day-name', dayName(date, back)), el('span', 'day-count', sessionsText(count)));
    return row;
  }));

  const badges = BADGES.filter((badge) => store.prefs.get(`badge-${badge.id}`, true) && badge.earned(sessions));
  $('badge-section').hidden = !store.prefs.get('badges', true) || !badges.length;
  $('badge-list').replaceChildren(...badges.map((badge) => el('li', 'badge', badge.name)));

  $('review-section').hidden = !store.prefs.get('review', true);
  const lines = whatWorks(sessions);
  $('review-list').replaceChildren(...lines.map((line) => el('li', 'finding', line)));
  $('review-note').textContent = lines.length
    ? 'This is only your own record, and some of it may be chance.'
    : sessions.length < ENOUGH
      ? `There isn’t enough to compare yet. It takes ${ENOUGH} sessions.`
      : 'Nothing stands out so far.';
}

export function setUpWeek() {
  defineScreen('week', render);
  $('weekly-add').addEventListener('click', () => openCapture());
}
