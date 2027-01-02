// What Atlas's messages say. Templates only: no network, no AI.
// Run: node --experimental-strip-types tests/messages.cjs

const assert = require('node:assert/strict');
const path = require('node:path');

const tests = [];
const test = (name, run) => tests.push({ name, run });
let remind;

const notice = (kind, extra = {}) => ({ user_id: 'u', kind, ref: '2026-12-28', task_id: 't1', title: 'Write the report',
  step: 'Open the document and type the title.', today: null, ...extra });
const on = (title, at = null, must = false) => ({ title, at, must });
const said = (kind, extra, names = true) => remind.words(notice(kind, extra), names);
const QUIET = 'Last one for now. I’ll be quiet until you’re back.';

test('The morning note: the first task, its first small step, then what else is on today', () => {
  assert.deepEqual(said('morning', { today: [on('Write the report'), on('Gym', '18:00', true), on('Email Sam')] }),
    { title: 'Morning. First: Write the report', body: 'Start: Open the document and type the title.\nAlso today: Gym at 18:00, Email Sam.' });
  assert.deepEqual(said('morning', { today: [on('Write the report')] }),
    { title: 'Morning. First: Write the report', body: 'Start: Open the document and type the title.' });
});

test('A long day is not read out: two more by name, then only what has to happen today is counted', () => {
  const today = [on('Write the report'), on('Gym', '18:00', true), on('Email Sam'), on('Pay rent', null, true), on('Water the plants'), on('Call mum', '20:00', true)];
  assert.equal(said('morning', { today }).body.split('\n')[1], 'Also today: Gym at 18:00, Email Sam, and 2 more.');
  assert.equal(said('morning', { today: today.filter((task) => !task.must || task.at === '18:00') }).body.split('\n')[1],
    'Also today: Gym at 18:00, Email Sam.');
});

test('Only timed things today: the note leads with the time; no step is made up', () => {
  assert.deepEqual(said('morning', { title: 'Gym', step: null, today: [on('Gym', '18:00', true)] }), { title: 'Morning. First: Gym', body: 'At 18:00.' });
  assert.deepEqual(said('morning', { title: 'Gym', step: null, today: [on('Gym')] }), { title: 'Morning. First: Gym', body: 'Tap to talk to me.' });
  assert.deepEqual(said('morning', { title: 'Call mum', step: 'Call mum', today: null }), { title: 'Morning. First: Call mum', body: 'Tap to talk to me.' });
});

test('The nudge gives the first small step, and the last one still does, then says it is the last', () => {
  assert.deepEqual(said('nudge'), { title: 'Still open: Write the report', body: 'Two minutes. Start: Open the document and type the title.' });
  assert.deepEqual(said('nudge', { step: null }), { title: 'Still open: Write the report', body: 'Two minutes is a start.' });
  assert.equal(said('nudge', { ref: '2026-12-28|last' }).body, `Two minutes. Start: Open the document and type the title.\n${QUIET}`);
  assert.equal(said('morning', { ref: '2026-12-28|last', today: [on('Write the report')] }).body, `Start: Open the document and type the title.\n${QUIET}`);
});

test('A reminder, the timer and Monday, briefly', () => {
  assert.deepEqual(said('at'), { title: 'Write the report', body: 'Time. Start: Open the document and type the title.' });
  assert.deepEqual(said('at', { step: null }), { title: 'Write the report', body: 'Time. You asked me to remind you.' });
  assert.deepEqual(said('timer'), { title: 'Time’s up', body: 'Open the document and type the title. Done, or a few more minutes?' });
  assert.deepEqual(said('monday'), { title: 'New week. First: Write the report', body: 'Start: Open the document and type the title.' });
});

test('With task names hidden, no message carries a task, a step or a time', () => {
  for (const kind of ['at', 'morning', 'nudge', 'timer', 'monday']) {
    const message = said(kind, { today: [on('Write the report'), on('Gym', '18:00', true)] }, false);
    assert.equal(message.title, 'Atlas');
    assert.doesNotMatch(message.body, /report|document|Gym|18:00/, kind);
    assert.match(message.body, /^[^\n]{8,45}$/, kind);
  }
  assert.equal(said('nudge', { ref: '2026-12-28|last' }, false).body, `Two minutes? I’ve got your first step.\n${QUIET}`);
});

test('No blame, no urgency, nothing made up, and short enough for a lock screen', () => {
  const long = 'Write the very long report about everything that happened '.repeat(4);
  for (const kind of ['at', 'morning', 'nudge', 'timer', 'monday']) {
    for (const names of [true, false]) {
      const { title, body } = said(kind, { ref: '2026-12-28|last', title: long, step: long, today: [on(long), on(long), on(long), on(long, null, true)] }, names);
      assert.doesNotMatch(`${title} ${body}`, /haven’t|have not|still haven|missed|overdue|late|urgent|hurry|must|should|again\?|[\u0021]/i, `${kind} ${names}`);
      assert.ok(title.length <= 100 && body.length <= 320, `${kind}: ${title.length}, ${body.length}`);
    }
  }
});

test('A tap on his morning note or nudge asks to talk; a reminder or the timer opens its task', () => {
  for (const [kind, query] of [['morning', 'talk'], ['nudge', 'talk'], ['monday', 'talk'], ['at', 'task'], ['timer', 'task']]) {
    const sent = remind.message(notice(kind), true);
    assert.equal(sent.web_push, 8030);
    assert.equal(sent.notification.navigate, `https://rosyrayofficial-cyber.github.io/momentum/?${query}=t1`, kind);
    assert.deepEqual({ title: sent.notification.title, body: sent.notification.body }, remind.words(notice(kind), true));
  }
});

test('Nothing is sent to any AI to write a message', () => {
  const source = require('node:fs').readFileSync(path.join(__dirname, '..', 'supabase', 'functions', 'remind', 'index.ts'), 'utf8');
  assert.doesNotMatch(source, /generativelanguage|anthropic|openai|gemini|functions\/v1\/shrink/i);
});

(async () => {
  globalThis.Deno = { env: { get: () => '' }, serve: () => {} };
  remind = await import(path.join(__dirname, '..', 'supabase', 'functions', 'remind', 'index.ts'));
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
