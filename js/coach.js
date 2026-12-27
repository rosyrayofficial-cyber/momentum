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

const HELLO = 'Hello. Tell me what’s in the way, or tap one of these.';
const messages = [{ text: HELLO }];

// What typed words are asking for, when there's no AI to read them.
const KINDS = [
  ['behind', /behind|too late|missed|too much|achter/i],
  ['big', /too big|huge|overwhelm|so much|te groot|teveel/i],
  ['next', /what now|what next|what should|which one|wat nu/i],
  ['start', /start|stuck|can.?t|motivat|procrastinat|tired|lazy|beginnen|vast/i],
];

function say(text, action, mine = false) {
  const message = { text, action, mine };
  messages.push(message);
  draw();
  return message;
}

function draw() {
  $('chat').replaceChildren(...messages.map(({ text, action, mine }) => {
    const item = el('li', mine ? 'mine' : '');
    item.append(el('span', 'visually-hidden', mine ? 'You: ' : 'Coach: '), el('p', '', text));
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

// The open task that takes the least to begin.
const easiest = () => [...store.openTasks()].sort((a, b) => (a.size_estimate ?? 3) - (b.size_estimate ?? 3))[0];

function reply(kind) {
  const task = store.currentTask();
  if (!task) return say('Nothing is waiting right now. What’s on your mind?', ['Add a task', () => openCapture()]);
  if (kind === 'start') {
    const tiny = frozenSteps(task.title, store.usualStep(task))[0];
    // A step with no smaller version of its own is cut down by time instead.
    const own = !tiny.startsWith('Do just');
    const text = own ? `Let’s make it smaller. Only this: ${asClause(tiny)}`
      : `Let’s make it smaller. Only ten seconds of this: “${store.stepOf(task)}” Then you may stop.`;
    return say(text, ['Start 2 minutes', () => {
      if (own) store.updateTask(task, { frozen_step: tiny });
      startFocus(task, 2);
    }]);
  }
  if (kind === 'next') {
    return say(`For “${task.title}”, the next thing is to ${asClause(store.stepOf(task))}`, ['Start focusing', () => startFocus(task)]);
  }
  if (kind === 'big') {
    return say('A big thing is only small steps in a row. Here it is, piece by piece.', ['See the steps', () => openSteps(task)]);
  }
  const one = easiest();
  return say(`That happens, and nothing is lost. For today, “${one.title}” is enough. The rest can wait.`, ['Make that the one', () => {
    store.makeCurrent(one);
    show('now');
  }]);
}

async function send(event) {
  event.preventDefault();
  const text = $('coach-input').value.trim();
  if (!text) { $('coach-input').focus(); return; }
  $('coach-input').value = '';
  say(text, null, true);
  const kind = KINDS.find(([, words]) => words.test(text))?.[0];

  if (aiState() === 'ready' && navigator.onLine) {
    const waiting = say('Thinking…');
    const task = store.currentTask();
    const answer = await ask(text, task?.title ?? '');
    messages.splice(messages.indexOf(waiting), 1);
    if (answer) {
      say(answer, task ? ['Start focusing', () => startFocus(store.currentTask())] : ['Add a task', () => openCapture()]);
      return;
    }
  }
  if (kind) reply(kind);
  else say('I can help you begin, choose, shrink or catch up. Or keep this as a task.', ['Make it a task', () => openCapture({ title: text })]);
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
