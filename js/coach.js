// The coach. The four buttons are answered on the phone, from your own tasks. Anything typed
// goes to the AI if you're signed in, and is matched to one of the four if not.
// The conversation is not saved: it is gone when the app is closed.

import { $, defineScreen, el, show } from './ui.js';
import * as store from './store.js';
import { asClause, frozenSteps } from './steps.js';
import { aiState, ask } from './ai.js';
import { startFocus } from './focus.js';
import { openSteps } from './breakdown.js';
import { openCapture } from './capture.js';
import { callLink, careMessage, inCrisis, openHelplines } from './care.js';

const HELLO = 'Hello. Tell me what’s in the way, or tap one of these.';
const messages = [{ text: HELLO }];

// What typed words are about, when there's no AI to read them. The first match wins. Each has
// a reply, or names one of the four buttons; "tiny" adds one very small thing to do.
const INTENTS = [
  [/i feel (awful|terrible|empty|sad)|wrong with me|hate myself|voel me (rot|slecht)/i, 'That sounds really heavy. You don’t owe anyone a task right now. If this feeling stays, tell someone you trust.'],
  [/password|wachtwoord|log ?in/i, 'That blocks lots of people. Only this: tap “Forgot password” on the login page.'],
  [/deadline|\bdue\b|when is|wanneer/i, 'I can’t see dates or rules, so I won’t guess. Look on the letter or website for the date.'],
  [/which (one|subject)|do first|urgent|waar begin/i, 'Start with whatever has the nearest date. Not sure? Then start with the one on Home.'],
  [/panic|scared|anxious|nervous|stress|paniek|\bbang\b/i, 'That makes sense, this feels big right now. Breathe out slowly once.', 'tiny'],
  [/tired|exhausted|\bmoe\b/i, 'Tired is a fair reason.', 'tiny'],
  [/not in the mood|bored|geen zin/i, 'You don’t have to feel like it.', 'tiny'],
  [/behind|too late|missed|achter/i, 'Late things can usually still be done, a piece at a time.', 'tiny'],
  [/too big|huge|overwhelm|so much|too much|te groot|teveel/i, 'big'],
  [/what now|what next|what should|wat nu/i, 'next'],
  [/start|stuck|can[’']?t\b|how do|motivat|procrastinat|lazy|beginnen|\bvast\b|help/i, 'start'],
];

function say(text, action, mine = false, call = null) {
  const message = { text, action, mine, call };
  messages.push(message);
  draw();
  return message;
}

function draw() {
  $('chat').replaceChildren(...messages.map(({ text, action, mine, call }) => {
    const item = el('li', mine ? 'mine' : '');
    item.append(el('span', 'visually-hidden', mine ? 'You: ' : 'Coach: '), el('p', '', text));
    if (call) item.append(call);
    if (action) {
      const button = el('button', 'secondary', action[0]);
      button.type = 'button';
      button.addEventListener('click', action[1]);
      item.append(button);
    }
    return item;
  }));
  $('chat-scroll').scrollTop = $('chat-scroll').scrollHeight;
}

// A button in an old message must not act on a task that has since gone.
function ifStillOpen(task, use) {
  return () => {
    const fresh = store.openTasks().find((other) => other.id === task.id);
    if (fresh) use(fresh);
    else say('That one isn’t on your list anymore.', ['What now?', () => reply('next')]);
  };
}
const startCurrent = () => (store.currentTask() ? startFocus(store.currentTask()) : openCapture());

// The open task that takes the least to begin.
const easiest = () => [...store.openTasks()].sort((a, b) => (a.size_estimate ?? 3) - (b.size_estimate ?? 3))[0];

// Words that could mean danger are never quoted back, even from an old saved step.
const care = (words) => say(careMessage(words), ['Find a helpline', openHelplines], false, callLink(words));

let rung = 0;          // each tiny thing offered is a different one from the last
function tinyThing(task, opening) {
  const steps = frozenSteps(task.title, store.usualStep(task));
  const tiny = steps[rung++ % steps.length];
  return say(`${opening} Only this: ${asClause(tiny)}`, ['Start 2 minutes', ifStillOpen(task, (fresh) => {
    store.updateTask(fresh, { frozen_step: tiny });
    startFocus(fresh, 2);
  })]);
}

function reply(kind) {
  const task = store.currentTask();
  if (!task) return say('Nothing is waiting right now. What’s on your mind?', ['Add a task', () => openCapture()]);
  const quoted = `${task.title}\n${store.stepOf(task)}`;
  if (inCrisis(quoted)) return care(quoted);
  if (kind === 'start') return tinyThing(task, 'That happens. Let’s make it smaller.');
  if (kind === 'next') {
    return say(`For “${task.title}”, the next thing is to ${asClause(store.stepOf(task))}`, ['Start focusing', ifStillOpen(task, (fresh) => startFocus(fresh))]);
  }
  if (kind === 'big') {
    return say('A big thing is only small steps in a row. Here it is, piece by piece.', ['See the steps', ifStillOpen(task, openSteps)]);
  }
  const one = easiest();
  return say(`That happens, and nothing is lost. For today, “${one.title}” is enough. The rest can wait.`, ['Make that the one', ifStillOpen(one, (fresh) => {
    store.makeCurrent(fresh);
    show('now');
  })]);
}

async function send(event) {
  event.preventDefault();
  const text = $('coach-input').value.trim();
  if (!text) { $('coach-input').focus(); return; }
  $('coach-input').value = '';
  say(text, null, true);
  if (inCrisis(text)) { care(text); return; }      // never sent

  if (aiState() === 'ready' && navigator.onLine) {
    const waiting = say('Thinking…');
    const task = store.currentTask();
    const answer = await ask(text, task?.title ?? '');
    messages.splice(messages.indexOf(waiting), 1);
    if (answer) {
      say(answer, task ? ['Start focusing', startCurrent] : ['Add a task', () => openCapture()]);
      return;
    }
  }
  const [, words, then] = INTENTS.find(([pattern]) => pattern.test(text)) ?? [];
  const task = store.currentTask();
  if (then === 'tiny' && task) tinyThing(task, words);
  else if (words === 'start' || words === 'big' || words === 'next') reply(words);
  else if (words) say(words);
  else {
    // Something that reads like a question or a feeling is never turned into a task.
    const chat = /\?|^(i|how|why|what|when|is|can|do)\b/i.test(text);
    say('I can’t answer that here. I can help you start, choose a task, or make a step smaller.',
      chat ? null : ['Make it a task', () => openCapture({ title: text })]);
  }
}

function render() {
  $('coach-privacy').textContent = aiState() === 'ready'
    ? 'What you type, and your current task’s title, go to an AI service through Vercel.'
    : 'Answers are made on your phone. Nothing is sent.';
  draw();
}

export function setUpCoach() {
  defineScreen('coach', render);
  $('coach-back').addEventListener('click', () => show('now'));
  $('coach-form').addEventListener('submit', send);
  for (const button of document.querySelectorAll('[data-ask]')) {
    button.addEventListener('click', () => {
      say(button.textContent, null, true);
      reply(button.dataset.ask);
    });
  }
}
