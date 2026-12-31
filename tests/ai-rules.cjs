// The rules the server applies to what the AI says, tested without any AI or network.
// Run: node --experimental-strip-types tests/ai-rules.cjs

const assert = require('node:assert/strict');
const path = require('node:path');

const tests = [];
const test = (name, run) => tests.push({ name, run });
let ai;

test('a number nobody gave is put in brackets', () => {
  const known = 'Task: Finish my pitch deck\nit is an app for students, we have 40 users';
  const out = ai.guardNumbers('We have 85% weekly retention, 15% conversion and 3 university partnerships. NPS 35.', known);
  assert.equal(out, 'We have [number]% weekly retention, [number]% conversion and [number] university partnerships. NPS [number].');
});

test('their own numbers stay, with the same kind', () => {
  const known = 'we have 40 users and charge €5';
  assert.equal(ai.guardNumbers('40 users pay €5 a month.', known), '40 users pay €5 a month.');
  // "40 users" says nothing about 40%.
  assert.equal(ai.guardNumbers('Retention is 40%.', known), 'Retention is [number]%.');
  assert.equal(ai.guardNumbers('Price: €9.99', known), 'Price: [price]');
});

test('numbering and suggested amounts of work are kept readable', () => {
  const draft = 'Slide 1: Problem\nSlide 2: Solution\n1. Read your notes for 25 minutes.\n2. Do 10 practice questions.\n- Day 3: review';
  assert.equal(ai.guardNumbers(draft, 'exam'),
    'Slide 1: Problem\nSlide 2: Solution\n1. Read your notes for [25] minutes.\n2. Do [10] practice questions.\n- Day 3: review');
});

test('spelled-out claims are caught, and brackets are left alone', () => {
  assert.equal(ai.guardNumbers('We work with three universities and [12] schools.', 'students'),
    'We work with [number] universities and [12] schools.');
});

test('names nobody gave are not used in a greeting or a sign-off', () => {
  assert.equal(ai.guardNames('Hi John,\n\nDo you have time?\n\nBest,\nAlex', 'Task: cold email'),
    'Hi [name],\n\nDo you have time?\n\nBest,\n[your name]');
  assert.equal(ai.guardNames('Hi Sam,\n\nThanks for this.', 'Reply to Sam'), 'Hi Sam,\n\nThanks for this.');
  assert.equal(ai.guardNames('Hi there,\n\nHello.', 'x'), 'Hi there,\n\nHello.');
});

test('a task list keeps real steps, deadlines and repeats, and drops bad ones', () => {
  const answer = JSON.stringify({ care: false, ask: null, reply: 'Got 1!', tasks: [{ title: 'write the investor update.',
    steps: [{ text: 'Write last week’s biggest win', minutes: 5 }, { text: 'Open Notion.', minutes: 2 }, { text: 'Think about it.', minutes: 2 },
      { text: 'Send it.', minutes: 99 }], at: '2027-01-04T09:00', due: '2020-01-01', repeat: 'weekly' }] });
  const out = ai.validateTell(answer, 'write the investor update every Monday at 9', '2026-12-31');
  assert.equal(out.reply, 'Got 1.');
  const [task] = out.tasks;
  assert.equal(task.title, 'Write the investor update');
  assert.deepEqual(task.steps, [{ text: 'Write last week’s biggest win.', minutes: 5 }, { text: 'Send it.', minutes: 5 }]);
  assert.equal(task.step, 'Write last week’s biggest win.');
  assert.equal(task.repeat, 'weekly');
  assert.equal(task.due, null);          // a day already past is not a deadline
});

test('a plan cut down to one step is only a first step, and a one-step errand stays whole', () => {
  const told = (steps) => ai.validateTell(JSON.stringify({ care: false, ask: null, reply: '', tasks: [{ title: 'Write the report', steps, at: null, due: null, repeat: null }] })).tasks[0];
  const cut = told([{ text: 'Write the first line.', minutes: 3 }, { text: 'Work on the rest.', minutes: 9 }]);
  assert.deepEqual([cut.steps, cut.step], [[], 'Write the first line.']);
  assert.equal(told([{ text: 'Write the first line.', minutes: 3 }]).steps.length, 1);
});

test('inside a plan, reviewing is real work, and the last step may name the task', () => {
  const out = ai.validateTell(JSON.stringify({ care: false, ask: null, reply: '', tasks: [{ title: 'Go to the gym', at: null, due: null, repeat: null,
    steps: [{ text: 'Review last week’s plan.', minutes: 3 }, { text: 'Think about it.', minutes: 3 }, { text: 'Go to the gym.', minutes: 15 }] }] })).tasks[0];
  assert.deepEqual(out.steps.map((step) => step.text), ['Review last week’s plan.', 'Go to the gym.']);
});

test('a question about their list makes no task', () => {
  const out = ai.validateTell(JSON.stringify({ care: false, ask: 'next', reply: 'Do the pitch.', tasks: [] }), 'what first?', '2026-12-31');
  assert.deepEqual(out, { tasks: [], ask: 'next', reply: '' });
  assert.deepEqual(ai.validateTell(JSON.stringify({ care: true }), '', ''), { care: true });
});

// Review item 17: without the AI, a founder's task never gets a step about the wrong thing.
const FOUNDERS = {
  'Finish my pitch deck': 'slides', 'Practice my pitch': 'out loud', 'Write the investor update': 'biggest win',
  'Raise a seed round': 'investors', 'Email investors': 'email', 'Email 5 leads': 'email', 'Cold call 10 prospects': 'contacts',
  'Get my first 10 customers': 'people to contact', 'Talk to 5 users': 'people to ask', 'Run Facebook ads': 'ad is for',
  'Set up Google ads': 'ad is for', 'Post on LinkedIn about our launch': 'first line', 'Write a tweet thread': 'first line',
  'Send the newsletter': 'subject line', 'Build a landing page': 'one line', 'Update the website': 'one line',
  'Build the MVP': 'project', 'Fix the login bug': 'project', 'Ship the new feature': 'project', 'Launch on Product Hunt': 'goes out',
  'Prepare for the accelerator interview': 'questions', 'Hire a part time designer': 'person will do', 'Prepare the demo': 'to show',
  'Prepare for the board meeting': 'want from it', 'Set the pricing': 'charge now', 'Write the business plan': 'goal',
  'Check the ad spend': 'numbers', 'Send the invoice to Maria': 'amount', 'Do the VAT return': 'tax', 'Set goals for next quarter': 'goal',
  'Reply to Sam': 'message', 'Call the supplier': 'contacts', 'Apply to Y Combinator': 'form', 'Study for the exam': 'notes',
  'Cancel the old hosting': 'company', 'Buy a domain name': 'names', 'Record a product video': 'ten seconds',
  'Get fit': 'gym', 'Sort out the thing with Alex': 'first thing',
};
test('offline first steps fit a founder’s tasks', async () => {
  const fs = require('node:fs');
  const { shrink, chainFor, frozenSteps } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'js', 'steps.js'), 'utf8')));
  const wrong = Object.entries(FOUNDERS).filter(([title, word]) => !shrink(title).step.toLowerCase().includes(word));
  assert.deepEqual(wrong.map(([title]) => `${title} → ${shrink(title).step}`), []);
  for (const title of Object.keys(FOUNDERS)) {
    assert.ok(chainFor(title).length > 1 && frozenSteps(title, shrink(title).step).every(Boolean), title);
  }
});

test('older apps still get the old shape', () => {
  const out = ai.validateVoice(JSON.stringify({ care: false, tasks: [{ title: 'Buy milk', step: 'Put your shoes on.', minutes: 2 }], reply: 'Got it.' }));
  assert.deepEqual(out, { tasks: [{ title: 'Buy milk', step: 'Put your shoes on.', minutes: 2 }], reply: 'Got it.' });
});

test('words that someone is in danger are caught on the phone, and everyday ones are not', async () => {
  const fs = require('node:fs');
  const { careLevel } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'js', 'care.js'), 'utf8')));
  const danger = ['I cannot go on anymore', 'i can not go on', 'I can’t go on living like this', 'I can no longer go on',
    'I don’t want to go on', 'i do not want to go on anymore', 'I dont think i can go on', 'I can’t go on any longer'];
  assert.deepEqual(danger.filter((words) => careLevel(words) !== 'crisis'), []);
  const everyday = ['I cannot go on holiday this year', 'we can’t go on stage before 5', 'I don’t want to go on the call',
    'I can not only email but call', 'go on a run', 'i can no longer go on Tuesdays', 'don’t want to go on with this deck design'];
  assert.deepEqual(everyday.filter((words) => careLevel(words)), []);
});

(async () => {
  globalThis.Deno = { env: { get: () => '' }, serve: () => {} };
  ai = await import(path.join(__dirname, '..', 'supabase', 'functions', 'shrink', 'index.ts'));
  let failed = 0;
  for (const { name, run } of tests) {
    try {
      await run();
      console.log(`ok    ${name}`);
    } catch (error) {
      failed++;
      console.log(`FAIL  ${name}\n      ${error.message.split('\n').join('\n      ')}`);
    }
  }
  console.log(failed ? `${failed} failed` : `all ${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
