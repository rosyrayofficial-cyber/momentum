// Reading a time out of plain words, English or Dutch: "call mum at 5", "in 20 minutes",
// "herinner me morgen om 9 aan de was". All on the phone, so it works without the AI.

import { splitTasks, VERBS } from './tasklist.js?v=49';
import { locale } from './words.js?v=49';

const DAYS = ['sunday|zondag', 'monday|maandag', 'tuesday|dinsdag', 'wednesday|woensdag', 'thursday|donderdag', 'friday|vrijdag', 'saturday|zaterdag'];
const NUMBERS = { a: 1, an: 1, een: 1, one: 1, two: 2, twee: 2, three: 3, drie: 3, four: 4, vier: 4, five: 5, vijf: 5, ten: 10, tien: 10, fifteen: 15, vijftien: 15, twenty: 20, twintig: 20, thirty: 30, dertig: 30 };
const ASKED = /\b(?:(?:please\s+)?remind me|set (?:a |an )?reminder|herinner me(?:\s+eraan|\s+er aan)?|zet (?:een )?herinnering)\b(?:\s+(?:to|about|that|of|for|aan|dat|voor)\b)?/i;
// A bare "at 5" is a time only if nothing that could be counted follows: not "look at 5 flats".
const AFTER = String.raw`(?=\s*(?:$|[,.;:\u0021?)]|(?:to|and|about|with|today|tonight|tomorrow|this|in the|on|please|sharp|then|so|vandaag|vanavond|vanmiddag|morgen|om|en|voor|${VERBS}|${DAYS.join('|')})\b))`;
const HOUR = String.raw`\b(?:at|om)\s+([01]?\d|2[0-3])(?:\.([0-5]\d))?`;
const hourOnly = (f) => ({ hour: Number(f[1]), minute: Number(f[2] ?? 0) });

const RELATIVE = [
  [/\b(?:in|over)\s+(?:half an hour|een half uur|a half hour)\b/i, () => 30],
  [/\bover\s+een kwartier\b/i, () => 15],
  [/\b(?:in|over)\s+(\d{1,3}|an?|een|one|two|twee|three|drie|four|vier|five|vijf|ten|tien|fifteen|vijftien|twenty|twintig|thirty|dertig)\s+(minutes?|mins?|minuten|minuut|hours?|hrs?|uur|uren)\b/i,
    (found) => (NUMBERS[found[1].toLowerCase()] ?? Number(found[1])) * (/^(h|u)/i.test(found[2]) ? 60 : 1)],
];

// [pattern, which day, part of day]
const WHEN = [
  [/\b(?:the day after tomorrow|overmorgen)\b/i, 2, null],
  [/\b(?:tomorrow morning|morgenochtend|morgen ?vroeg)\b/i, 1, 'morning'],
  [/\b(?:tomorrow afternoon|morgenmiddag)\b/i, 1, 'afternoon'],
  [/\b(?:tomorrow (?:evening|night)|morgenavond)\b/i, 1, 'evening'],
  [/\b(?:this morning|vanochtend|vanmorgen|in the morning|'s ochtends|'s morgens)\b/i, null, 'morning'],
  [/\b(?:this afternoon|vanmiddag|in the afternoon|'s middags)\b/i, null, 'afternoon'],
  [/\b(?:this evening|in the evening|'s avonds)\b/i, null, 'evening'],
  [/\b(?:tonight|vanavond)\b/i, 0, 'night'],
  [/\b(?:today|vandaag)\b/i, 0, null],
  [/\b(?:tomorrow|morgen)\b/i, 1, null],
];
const WEEKDAY = new RegExp(String.raw`\b(?:(?:on|next|this|op|aanstaande|volgende)\s+)?(${DAYS.join('|')})\b`, 'i');
const PART_HOUR = { morning: 9, afternoon: 14, evening: 18, night: 20 };

// [pattern, gives {hour, minute, half} from what it found]
const CLOCK = [
  [/\bom half (\d{1,2})(?:\s+uur)?\b/i, (f) => ({ hour: Number(f[1]) - 1, minute: 30 })],
  [/\bom kwart (over|voor) (\d{1,2})(?:\s+uur)?\b/i, (f) => (f[1].toLowerCase() === 'over' ? { hour: Number(f[2]), minute: 15 } : { hour: Number(f[2]) - 1, minute: 45 })],
  [/(?:\b(?:at|om)\s+)?\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/i, (f) => ({ hour: Number(f[1]), minute: Number(f[2] ?? 0), half: f[3].toLowerCase() })],
  [/(?:\b(?:at|om)\s+)?\b([01]?\d|2[0-3]):([0-5]\d)(?:\s*uur\b)?/i, (f) => ({ hour: Number(f[1]), minute: Number(f[2]), exact: f[1].startsWith('0') })],
  [new RegExp(String.raw`${HOUR}\s*(?:uur|o['’]?clock)(?![\p{L}\d])`, 'iu'), hourOnly],
  [new RegExp(HOUR + AFTER, 'i'), hourOnly],
  [/\b(?:at noon|om 12 uur ’s middags)\b/i, () => ({ hour: 12, minute: 0, exact: true })],
];

// After "remind me" or a day, any "at 5" is a time: "vanavond om 8 sporten".
const LOOSE = [[new RegExp(String.raw`${HOUR}(?![\d:])`, 'i'), hourOnly]];

// "5 p.m." must not read as the end of a sentence.
const tidy = (text) => String(text).replace(/\b([ap])\.\s?m\.?/gi, '$1m');

function hoursFor({ hour, half, exact }, part) {
  if (half) return [(hour % 12) + (half === 'pm' ? 12 : 0)];
  if (exact || hour > 12 || hour === 0) return [hour];
  if (part) return [part === 'morning' || hour === 12 ? hour : hour + 12];
  // "At 5" is the next 5 o'clock that a person would mean: between seven and ten at night.
  const likely = [hour, hour + 12].filter((h) => h >= 7 && h <= 22);
  return likely.length ? likely : [hour];
}

const onDay = (now, days, hour, minute = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour, minute);

// Gives { at, text }: when to remind (or null), and the words without the time.
export function findTime(input, now = new Date(), repeats = false) {
  let text = tidy(input);
  const asked = ASKED.test(text);
  text = text.replace(ASKED, ' ');
  const cut = (found) => { text = `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}`; };
  const take = (list) => {
    for (const [pattern, ...rest] of list) {
      const found = pattern.exec(text);
      if (found) return { found, rest };
    }
    return null;
  };

  let at = null;
  const relative = take(RELATIVE);
  if (relative) {
    cut(relative.found);
    const minutes = relative.rest[0](relative.found);
    if (minutes > 0) at = new Date(Math.ceil((now.getTime() + minutes * 60_000) / 60_000) * 60_000);
  } else {
    const before = text;
    let day = null;
    let part = null;
    const named = take(WHEN);
    if (named) {
      cut(named.found);
      [day, part] = named.rest;
    }
    const weekday = WEEKDAY.exec(text);
    if (weekday) {
      cut(weekday);
      const wanted = DAYS.findIndex((names) => names.split('|').includes(weekday[1].toLowerCase()));
      day = (wanted - now.getDay() + 7) % 7;
    }
    const clock = take(asked || repeats || named || weekday ? [...CLOCK, ...LOOSE] : CLOCK);
    let time = null;
    if (clock) {
      cut(clock.found);
      time = clock.rest[0](clock.found);
      if (time.hour < 0 || time.hour > 23 || time.minute > 59) time = null;
    }
    if (time) {
      const hours = hoursFor(time, part).slice(0, repeats ? 1 : 2);
      const tries = day === null ? [0, 1] : [day];
      for (const offset of tries) {
        at = hours.map((hour) => onDay(now, offset, hour, time.minute)).find((date) => date > now) ?? null;
        if (at) break;
      }
      // Today's time has passed: the same weekday next week, or else tomorrow.
      at ??= onDay(now, weekday ? day + 7 : (day ?? 0) + 1, hours[0], time.minute);
    } else if (asked && (day !== null || part)) {
      // "Remind me tomorrow" means the morning.
      at = onDay(now, day ?? 0, PART_HOUR[part] ?? 9);
      if (at <= now) at = weekday ? onDay(now, day + 7, PART_HOUR[part] ?? 9) : new Date(Math.ceil((now.getTime() + 3_600_000) / 60_000) * 60_000);
    } else {
      text = before;                // a day alone ("hand it in Friday") stays part of the task
    }
  }

  text = text.replace(/\s+/g, ' ').replace(/\s+([,.;:!?])/g, '$1').trim();
  for (let was = ''; was !== text;) {
    was = text;
    text = text.replace(asked ? /^(?:[,.;:]|to\b|and\b|that\b|about\b|of\b|en\b|om te\b|aan\b|dat\b)\s*/i : /^(?:[,.;:]|to\b|and\b|that\b|en\b|om te\b)\s*/i, '')
      .replace(/(?:\s*[,.;:]|\s+(?:at|on|and|to|om|op|en))$/i, '').trim();
  }
  return { at, text };
}

// ---------- Deadlines and repeats ----------

const DUE = new RegExp(String.raw`\b(?:by|before|due(?:\s+on)?|no later than|voor|vóór|uiterlijk)\s+(?:next\s+|this\s+|volgende\s+|aanstaande\s+)?(today|tonight|tomorrow|vandaag|vanavond|morgen|${DAYS.join('|')})\b`, 'i');
// "by January 15", "before 15 March", "by the 15th", "uiterlijk 3 februari"
const MONTHS = ['jan(?:uary|uari)?', 'feb(?:ruary|ruari)?', 'mar(?:ch)?|maart|mrt', 'apr(?:il)?', 'may|mei', 'june?|juni', 'july?|juli',
  'aug(?:ust|ustus)?', 'sep(?:t|tember)?', 'oct(?:ober)?|okt(?:ober)?', 'nov(?:ember)?', 'dec(?:ember)?'];
const BY = String.raw`\b(?:by|before|due(?:\s+on)?|no later than|voor|vóór|uiterlijk)\s+`;
const NTH = String.raw`(\d{1,2})(?:st|nd|rd|th|e|ste|de)?`;
const DATES = [
  [new RegExp(`${BY}(?:the\\s+|de\\s+)?${NTH}\\s+(?:of\\s+)?(${MONTHS.join('|')})(?!\\p{L})`, 'iu'), (f) => [f[1], f[2]]],
  [new RegExp(`${BY}(${MONTHS.join('|')})\\s+(?:the\\s+)?${NTH}(?![\\p{L}\\d])`, 'iu'), (f) => [f[2], f[1]]],
  [new RegExp(String.raw`${BY}(?:the|de)\s+(\d{1,2})(?:st|nd|rd|th|e|ste|de)(?![\p{L}\d])`, 'iu'), (f) => [f[1], '']],
];
const monthNumber = (word) => MONTHS.findIndex((names) => new RegExp(`^(?:${names})$`, 'i').test(word));

// The next time that date comes round, or '' for one that never does.
function dayOfMonth(text, now) {
  for (const [pattern, read] of DATES) {
    const found = pattern.exec(text);
    if (!found) continue;
    const [day, name] = read(found);
    const month = name ? monthNumber(name) : now.getMonth();
    const on = (turn) => new Date(now.getFullYear() + (name ? turn : 0), month + (name ? 0 : turn), Number(day), 12);
    const date = [0, 1].map(on).find((each) => each.getDate() === Number(day) && dayKey(each) >= dayKey(now));
    return date ? dayKey(date) : '';
  }
  return '';
}

const EVERY = [
  [/\b(?:every\s+weekday|on\s+weekdays|elke\s+werkdag|op\s+werkdagen)\b/i, 'weekdays'],
  [/\b(?:every\s+day|daily|each\s+day|elke\s+dag|dagelijks)\b/i, 'daily'],
  [new RegExp(String.raw`\b(?:every|each|elke|iedere)\s+(${DAYS.join('|')})\b`, 'i'), 'weekly'],
  [/\b(?:every\s+week|weekly|each\s+week|elke\s+week|wekelijks)\b/i, 'weekly'],
  [/\b(?:every\s+month|monthly|each\s+month|elke\s+maand|maandelijks)\b/i, 'monthly'],
  [/\b(?:every\s+year|yearly|annually|each\s+year|elk\s+jaar|ieder\s+jaar|jaarlijks)\b/i, 'yearly'],
];
// "every year on March 3", "3 maart, elk jaar": the date it comes round on.
const YEAR_DATE = [
  [new RegExp(String.raw`\b(?:on\s+|op\s+)?(?:the\s+|de\s+)?${NTH}\s+(?:of\s+)?(${MONTHS.join('|')})(?!\p{L})`, 'iu'), (f) => [f[1], f[2]]],
  [new RegExp(String.raw`\b(?:on\s+|op\s+)?(${MONTHS.join('|')})\s+(?:the\s+)?${NTH}(?![\p{L}\d])`, 'iu'), (f) => [f[2], f[1]]],
];
function yearly(text, now) {
  for (const [pattern, read] of YEAR_DATE) {
    const found = pattern.exec(text);
    if (!found) continue;
    const [day, name] = read(found);
    const month = monthNumber(name);
    const on = [0, 1].map((turn) => new Date(now.getFullYear() + turn, month, Math.min(Number(day), lastDay(now.getFullYear() + turn, month)), 12))
      .find((date) => dayKey(date) >= dayKey(now));
    return { every: 'yearly', on: dayKey(on), text: without(text, found) };
  }
  return { every: 'yearly', on: null, text };          // no date was said, and none is made up
}
// "on the 1st of every month", "every month on the 25th", "elke maand op de 1e"
const MONTH_DAY = [
  /\b(?:on\s+)?(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)\s+(?:of\s+)?(?:every|each|the)\s+month\b/i,
  /\b(?:every|each)\s+month\s+on\s+(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?\b/i,
  /\b(?:elke|iedere)\s+maand\s+op\s+de\s+(\d{1,2})(?:e|ste|de)?\b|\bop\s+de\s+(\d{1,2})(?:e|ste|de)\s+van\s+(?:elke|iedere)\s+maand\b/i,
];
// "every Monday and Thursday": each day is its own task, so each comes round on its own.
const SEVERAL = new RegExp(String.raw`\b(every|each|elke|iedere)\s+((?:${DAYS.join('|')})(?:\s*(?:,|&|\+|and|en)\s*(?:(?:every|each|elke|iedere)\s+)?(?:${DAYS.join('|')}))+)\b`, 'i');
const eachDay = (part) => {
  const found = SEVERAL.exec(part);
  if (!found) return [part];
  return found[2].match(new RegExp(DAYS.join('|'), 'gi'))
    .map((day) => `${part.slice(0, found.index)}${found[1]} ${day}${part.slice(found.index + found[0].length)}`);
};

export const dayKey = (date) => `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
const dayNumber = (word) => DAYS.findIndex((names) => names.split('|').includes(word.toLowerCase()));

// "finish the pitch by Friday" is due on Friday. The words stay: only the day is read.
export function findDue(text, now = new Date()) {
  const found = DUE.exec(text);
  if (!found) return dayOfMonth(text, now) || null;
  const word = found[1].toLowerCase();
  const days = /^(today|tonight|vandaag|vanavond)$/.test(word) ? 0 : /^(tomorrow|morgen)$/.test(word) ? 1 : (dayNumber(word) - now.getDay() + 7) % 7;
  return dayKey(onDay(now, days, 12));
}

const without = (text, found) => `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}`.replace(/\s+/g, ' ').trim();

// "write the update every Monday": how often, and on which day it next happens.
export function findRepeat(text, now = new Date()) {
  for (const pattern of MONTH_DAY) {
    const found = pattern.exec(text);
    const day = Number(found?.[1] ?? found?.[2]);
    if (!found || day < 1 || day > 31) continue;
    const inMonth = (months) => new Date(now.getFullYear(), now.getMonth() + months, Math.min(day, lastDay(now.getFullYear(), now.getMonth() + months)), 12);
    const next = inMonth(dayKey(inMonth(0)) >= dayKey(now) ? 0 : 1);
    return { every: 'monthly', on: dayKey(next), text: without(text, found) };
  }
  for (const [pattern, every] of EVERY) {
    const found = pattern.exec(text);
    if (!found) continue;
    if (every === 'yearly') return yearly(without(text, found), now);
    const named = found[1] ? (dayNumber(found[1]) - now.getDay() + 7) % 7 : 0;
    const next = onDay(now, named, 12);
    while (every === 'weekdays' && [0, 6].includes(next.getDay())) next.setDate(next.getDate() + 1);
    return { every, on: dayKey(next), text: without(text, found) };
  }
  return null;
}

const lastDay = (year, month) => new Date(year, month + 1, 0).getDate();

// The time of the next one after `from`, the same time of day and, for a week, the same weekday.
export function nextTime(from, every, now = new Date()) {
  const next = new Date(from);
  // The last day of a month stays the last day; any other day stays that day, or the month's last.
  const day = next.getDate();
  const atEnd = day >= 28 && day === lastDay(next.getFullYear(), next.getMonth());
  do {
    if (every === 'yearly') {
      const month = next.getMonth();
      next.setDate(1);
      next.setFullYear(next.getFullYear() + 1);
      next.setDate(Math.min(day, lastDay(next.getFullYear(), month)));
    } else if (every === 'monthly') {
      next.setDate(1);
      next.setMonth(next.getMonth() + 1);
      const last = lastDay(next.getFullYear(), next.getMonth());
      next.setDate(atEnd ? last : Math.min(day, last));
    } else next.setDate(next.getDate() + (every === 'weekly' ? 7 : 1));
  } while (next <= now || (every === 'weekdays' && [0, 6].includes(next.getDay())));
  return next;
}

// What was typed or said as separate tasks, each with its time if it had one.
export function readTasks(input, now = new Date()) {
  const tasks = [];
  let waiting = null;               // "at 5, call mum": the time belongs to what follows
  for (const part of splitTasks(tidy(input)).flatMap(eachDay)) {
    const repeat = findRepeat(part, now);
    // "Every Monday at 9" is read as of Monday: next Monday at 9, not today or this evening.
    const from = repeat?.on && repeat.on !== dayKey(now) ? new Date(`${repeat.on}T00:00`) : now;
    let { at, text } = findTime(repeat ? repeat.text : part, from, Boolean(repeat));
    // A repeat's time is on its own day: "every Friday at 7", said after seven on a Friday, is next week's.
    if (at && repeat?.on && dayKey(at) !== repeat.on) at = new Date(`${repeat.on}T${two(at.getHours())}:${two(at.getMinutes())}`);
    if (at && repeat && at <= now) at = nextTime(at, repeat.every, now);
    if (text.length < 2) {
      if (at && tasks.length && !tasks.at(-1).at) tasks.at(-1).at = at;
      else waiting = at ?? waiting;
      continue;
    }
    tasks.push({
      title: text[0].toUpperCase() + text.slice(1), at: at ?? waiting,
      repeat: repeat?.every ?? null, due: findDue(text, now) ?? (repeat && !at ? repeat.on : null),
    });
    waiting = null;
  }
  return tasks;
}

// The AI's "YYYY-MM-DDTHH:mm", in the phone's own time. Past and far-off times are dropped.
export function fromStamp(stamp, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(stamp ?? '')) return null;
  const date = new Date(stamp);
  return date > now && date - now < 370 * 86_400_000 ? date : null;
}

const two = (n) => String(n).padStart(2, '0');
// The phone's time, for the AI to count from.
export const nowStamp = (now = new Date()) =>
  `${now.toLocaleDateString('en-GB', { weekday: 'long' })} ${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}T${two(now.getHours())}:${two(now.getMinutes())}`;

// "Due today", "Due tomorrow", "Due Fri", "Due 15 Jan", "Was due 3 Jan". Never a word of blame.
export function sayDue(value, now = new Date()) {
  const date = new Date(value);
  const days = Math.round((onDay(date, 0, 12) - onDay(now, 0, 12)) / 86_400_000);
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days > 1 && days < 7) return `Due ${date.toLocaleDateString(locale(), { weekday: 'short' })}`;
  const day = date.toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
  return days < 0 ? `Was due ${days === -1 ? 'yesterday' : day}` : `Due ${day}`;
}

export function sayRepeat(every, value) {
  if (every === 'weekly' && value) return `Every ${new Date(value).toLocaleDateString(locale(), { weekday: 'short' })}`;
  return { daily: 'Every day', weekdays: 'Every weekday', weekly: 'Every week', monthly: 'Every month', yearly: 'Every year' }[every] ?? '';
}

// "today 17:00", "tomorrow 09:00", "Friday 15:00", "12 Jan 09:00"
// "tomorrow", "Friday" or "5 Jan".
export function sayDay(value, now = new Date()) {
  const date = new Date(value);
  const days = Math.round((onDay(date, 0, 12) - onDay(now, 0, 12)) / 86_400_000);
  return days === 0 ? 'today' : days === 1 ? 'tomorrow'
    : days > 1 && days < 7 ? date.toLocaleDateString(locale(), { weekday: 'long' })
      : date.toLocaleDateString(locale(), { day: 'numeric', month: 'short' });
}

export function sayTime(value, now = new Date()) {
  const date = new Date(value);
  return `${sayDay(date, now)} ${date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
}

// "Due Fri" and "Every Mon", for the cards. '' when there is neither.
export const dueLine = (task) => [task.deadline && sayDue(task.deadline), task.repeat_rule && sayRepeat(task.repeat_rule, task.remind_at ?? task.deadline)]
  .filter(Boolean).join(', ');
