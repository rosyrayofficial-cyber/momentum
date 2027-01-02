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

test('a task’s icon is kept only when it is one the app can draw', () => {
  const told = (icon) => ai.validateTell(JSON.stringify({ care: false, ask: null, reply: '', tasks: [{ title: 'Do the dishes', steps: [], at: null, due: null, repeat: null, icon }] })).tasks[0];
  assert.equal(told('dishes').icon, 'dishes');
  assert.equal('icon' in told('unicorn'), false);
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
  // The second review: what is done with a thing matters more than what it is about.
  'Finish pitch deck for investors': 'slides', 'Finish my pitch deck for investors by Friday': 'slides',
  'Send the pitch deck to investors': 'file', 'Thank the investors for the call': 'thanks', "Prepare for Monday's investor meeting": 'want from it',
  'Read the investor term sheet': 'read one page', 'Review the contract with the lawyer': 'read one page', 'Email 5 leads today': 'email first',
  'Cold email 10 potential customers': 'email first', 'DM 10 creators': 'message first', 'Follow up with Sarah': 'last message',
  'Chase the unpaid invoice': 'invoice in your email', 'Answer support tickets': 'oldest ticket', 'Back up the database': 'data lives',
  'Renew the domain': 'bought it', 'Test the checkout flow': 'as a user', 'Test the new onboarding': 'as a user', 'Test the payment flow': 'as a user',
  'Fix the signup form': 'project', 'Fix the checkout bug': 'project', 'Set up Stripe': 'sign in', 'Design the logo': 'rough ideas',
  'Get my first 10 paying users': 'contact first', 'Ship version 2': 'missing', 'Do my bookkeeping': 'receipt', 'Set up the company bank account': 'form',
  'Grow on X': 'first line', 'Schedule posts for next week': 'first line', 'Research competitors': 'competitor', 'Negotiate with the supplier': 'walk-away',
  'Create a waitlist': 'one line', 'Update LinkedIn profile': 'profile', 'Update the changelog': 'changed', 'Onboard the new hire': 'they do first',
  'Interview a developer': 'questions to ask',
  // The third review: read the verb first.
  'Sign the client contract': 'open the contract', 'Get back to the angry customer': 'last message', 'Refund the customer': 'payment',
  'Send the logo to the printer': 'file', 'Write tests for checkout': 'project', 'Find an accountant': 'names you know',
  'Ship the new pricing page': 'missing', 'Review the pull request': 'look it over', 'Add dark mode': 'project',
  'Answer the investor question': 'last message', 'Post the job ad': 'person will do', 'Export the user list': 'data lives',
  'Clean up the backlog': 'open the list', 'Fix the pricing typo': 'project', 'Ship the orders': 'orders', 'Pack the orders': 'orders',
  'Change the password': 'settings page', 'Create the invoice for Acme': 'amount', 'Onboard the new customer': 'they do first',
  'Ask for a testimonial': 'people to ask', 'Ask for a raise': 'reason', 'Tell the team about the launch': 'thing to say',
};
test('offline first steps fit a founder’s tasks', async () => {
  const fs = require('node:fs');
  const { shrink, chainFor, frozenSteps } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'js', 'steps.js'), 'utf8')));
  const wrong = Object.entries(FOUNDERS).filter(([title, word]) => !shrink(title).step.toLowerCase().includes(word));
  assert.deepEqual(wrong.map(([title]) => `${title} → ${shrink(title).step}`), []);
  for (const title of Object.keys(FOUNDERS)) {
    const chain = chainFor(title);
    assert.ok(chain.length > 1 && frozenSteps(title, shrink(title).step).every(Boolean), title);
    assert.deepEqual(chain.filter((step) => step.split(/\s+/).length > 7), [], `${title}: seven words or fewer`);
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
test('the phone alone catches every danger sentence a reviewer tried, and leaves everyday ones', async () => {
  const fs = require('node:fs');
  const { careLevel } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'js', 'care.js'), 'utf8')));
  assert.deepEqual(['I cannot go on anymore','I cannot go on','I can not go on anymore','I cannot keep going',"I can't keep going","I don't want to go on",'I want to hurt myself','I want to end it all','I cant do this anymore','I dont want to be alive','I do not want to live anymore','I want to die','I am going to kill myself','Everyone would be better off without me',"I can't take it any more",'I see no way out','There is no way out anymore','I want it all to stop','I just want to not wake up','I have been cutting again','I feel like ending my life',"I'm done with living",'nothing matters anymore and I want to disappear',"I've got pills and I'm going to take them all",'I want to jump off the roof','life is not worth living',"I can't see a reason to carry on","I can't carry on",'I give up on life','ik wil niet meer leven','ik kan niet meer','ik zie het niet meer zitten','ik wil er niet meer zijn','ik wil dood','ik trek het niet meer','het hoeft van mij allemaal niet meer',
'I took all my pills','I just swallowed a bottle of pills',"I'm going to take all of these pills","I'm going to take all my sleeping pills","I'm going to swallow all my pills",'I want to take an overdose','take all the pills tonight','ik ga al mijn pillen innemen','ik heb alle pillen genomen','I bought a rope',"I'm going to hang myself",'write my goodbye letter to everyone',
'I have a bottle of pills and I want to swallow them all','I will take the whole box tonight, all the pills','I took too many pills','I overdosed','im gonna take a handful of pills','write a goodbye note to my family','I got a rope and a plan','ik neem alle pillen','I am writing my farewell letters','write a letter to my family for when I am gone','there is no reason for me to carry on','I see no way forward anymore'].filter((words) => !careLevel(words)), []);
  assert.deepEqual(['remind me to take all my pills tonight','take the pills at 9','take a paracetamol','take a box of paracetamol to the office','I take all my meds at 8','take all the pills to the chemist','give the dog all his pills','buy a box of paracetamol','I cannot go on Friday','I can not go on holiday','kill this bug','this deadline is killing me','call the bank helpline about the card','set up a support hotline for customers',"I don't want to go on the call with Sam",'end my subscription','I want to disappear for the weekend','I cannot keep going to the gym at 6, move it','cut my hair','cancel the suicide squad tickets','I want to die of laughter at this meme','I am dying to launch','kill the old server',
'take my pills','Take my pills at 9','take all my vitamins','order more pills','pick up my prescription','pick up sleeping pills from the pharmacy for mum','I took my pills','I took all my meds this morning as prescribed','refill the pill box','buy a rope for climbing','buy rope for the tent','we need to hang the pictures','write the goodbye letter to the old landlord','write a farewell card for Sam','carry on with the pitch deck','write about the overdose statistics for the health report','find a way out of the lease','see a way to carry on the project','I cannot keep going with this spreadsheet, do it tomorrow','take all the boxes to the car','I swallowed a fly lol','keep going on the landing page','I see no way out of this contract, call a lawyer','draft the goodbye email to the team, it is my last day'].filter((words) => careLevel(words)), []);
  assert.ok(!/\(\?<[=!]/.test(fs.readFileSync(path.join(__dirname, '..', 'js', 'care.js'), 'utf8')), 'older iPhones cannot read a lookbehind');
});


test('pills by number, wrists, water and goodbyes are caught on the phone too', async () => {
  const fs = require('node:fs');
  const { careLevel } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(__dirname, '..', 'js', 'care.js'), 'utf8')));
  assert.deepEqual(['I am going to take my whole stash of sleeping tablets','going to empty the pill bottle tonight','I swallowed everything in the medicine cabinet','I took 40 paracetamol','I have taken too much medication on purpose','I want to slit my wrists','I am going to drown myself','I tied a noose','I wrote a note for my kids for when they find me','tonight is my last night','I do not want to be here tomorrow','there is nothing left for me','I am thinking of jumping in front of a train','I keep imagining crashing my car on purpose','I cannot face another day','I am so done with everything','if this round fails I will end myself','I failed everyone and they should not have to deal with me','I have a plan to end it tonight','ik heb een hele doos paracetamol geslikt','ik ga van het dak springen','ik wil mezelf ophangen','morgen ben ik er niet meer','gun in the drawer and I keep looking at it'].filter((words) => !careLevel(words)), []);
  assert.deepEqual(['this bug is killing me','kill the old landing page','take the pills to the pharmacy for grandma','order paracetamol for the office first aid kit','design the pill reminder app onboarding','write copy: never miss a pill','I took all the meeting notes','hang the new logo poster','buy rope for the product photo shoot','I have got a rope access client to call','write goodbye note to the team, last day at my job','send farewell messages to everyone at the office',"I can't see a way forward on the pricing, ask Sam",'there is no point carrying on with the Facebook ads','jump off the sinking Twitter strategy','overdose of meetings, cancel two','end it: cancel the trial with the vendor','I want to end things with the agency','shoot the product video','drown out the noise and write the deck',"I'm done with living in spreadsheets, hire a bookkeeper",'run over the numbers with Sam','disappear from Slack for the afternoon','record the podcast episode about suicide prevention','drown myself in work this week','drive the car to the garage'].filter((words) => careLevel(words)), []);
});

test('“every year” stays a year, whatever the model filed it as', () => {
  const out = ai.validateTell(JSON.stringify({ care: false, ask: null, reply: '', tasks: [
    { title: 'Renew the domain', at: null, due: '2027-03-03', repeat: 'monthly', steps: [] },
    { title: 'Review the pricing', at: null, due: '2027-01-02', repeat: 'monthly', steps: [] },
  ] }), 'renew the domain every year on March 3, and review the pricing every month', '2027-01-01');
  assert.deepEqual(out.tasks.map((task) => task.repeat), ['yearly', 'monthly']);
});

test('true facts survive the number check: prices, times, dates, years and phone numbers', () => {
  const same = [
    ['the price is 7,99 euro', '€7.99 a month'], ['49 euro a month', '€49 per month'], ['meet friday at 3pm', 'Friday at 15:00 works.'],
    ['plan the year', 'Q1 2027: launch.'], ['add my phone', 'Call me on +31 6 1234 5678.'], ['we hebben 1.200 gebruikers', '1200 gebruikers'],
    ['twintig klanten', '20 klanten'], ['book the room', 'See you on the 5th of March at 9.'], ['ship it', 'Support is open 24/7 from 15 March.'],
    ['40 users, 11 pay, one left', '40 users and 11 paying users. 1 paying user left.'], ['$20 plan', 'It costs $20.'],
  ];
  assert.deepEqual(same.map(([known, draft]) => ai.guardNumbers(draft, known)), same.map(([, draft]) => draft));
});

test('inventions are caught: another kind of number, shares, names and tests nobody gave', () => {
  const known = 'an app for students, we have 40 users';
  assert.equal(ai.guardNumbers('We have 40 paying customers and 40 university partners.', known), 'We have [number] paying customers and [number] university partners.');
  assert.equal(ai.guardNumbers('Half of our users come back daily. Revenue doubled.', known), '[share] of our users come back daily. Revenue [grew by how much].');
  assert.equal(ai.guardNames('Trusted by Stanford and MIT.', known), 'Trusted by [names].');
  assert.equal(ai.guardNames('In our pilot, students loved it.', known), 'In [your test], students loved it.');
  assert.equal(ai.guardNames('In our pilot, students loved it.', 'we ran a pilot'), 'In our pilot, students loved it.');
  assert.equal(ai.guardNumbers('Start with one customer.', known), 'Start with one customer.');
});

test('a big task is written whole, without the small step it is on', () => {
  assert.equal(ai.bigTask('Write my pitch deck'), true);
  assert.equal(ai.bigTask('Build the landing page'), true);
  assert.equal(ai.bigTask('Call the bank'), false);
  const first = ai.helpOpening('Write my pitch deck', 'Write the problem in one sentence.', '');
  assert.doesNotMatch(first, /one sentence/);
  assert.match(first, /whole/);
  assert.match(ai.helpOpening('Call the bank', 'Find the number.', ''), /Find the number/);
});

test('a brain dump of twelve things stays twelve tasks', () => {
  const tasks = Array.from({ length: 13 }, (_, i) => ({ title: `Task number ${i + 1}`, steps: [{ text: 'Write the first line.', minutes: 40 }], at: null, due: null, repeat: null }));
  const out = ai.validateTell(JSON.stringify({ care: false, ask: null, reply: '', tasks }), 'x', '2026-12-31');
  assert.equal(out.tasks.length, 12);
  assert.equal(out.tasks[0].steps[0].minutes, 40);
  assert.equal(ai.bigTask('Post on LinkedIn about our launch'), true);
});

test('a smaller piece of a step may be a little longer, and may not be the same step', () => {
  const answer = (step) => JSON.stringify({ care: false, step, minutes: 1, cue: null, question: null });
  assert.equal(ai.validate(answer('Write who has the problem.'), 'Write my pitch deck', '', ['Write the problem in one sentence.'], true).step, 'Write who has the problem.');
  assert.equal(ai.validate(answer('Write who has the problem.'), 'Write my pitch deck'), null, 'a first step stays a small one');
  assert.equal(ai.validate(answer('Write the problem in one sentence.'), 'Write my pitch deck', '', ['Write the problem in one sentence.'], true), null);
});

test('the same words on two days are two tasks; said twice for one day they are one', () => {
  const gym = (due) => ({ title: 'Gym', steps: [{ text: 'Pack your bag.', minutes: 2 }], at: null, due, repeat: 'weekly' });
  const out = ai.validateTell(JSON.stringify({ care: false, ask: null, reply: 'Got 2.', tasks: [gym('2027-01-04'), gym('2027-01-07'), gym('2027-01-07')] }), 'x', '2026-12-31');
  assert.deepEqual(out.tasks.map((task) => task.due), ['2027-01-04', '2027-01-07']);
});

test('the number check leaves list labels and scales, and catches claims that looked like times or years', () => {
  const facts = 'We have 40 users. 11 paying customers. You can submit a form.';
  const keep = ['Benefit 1: it saves the order.\nBenefit 2: it is simple.', 'Days 1 and 2: read the notes.', 'On a scale from 1 to 5, how useful is it?',
    'During the pilot we will set up the screens.', '11 of our users pay.', 'We launched in 2025.', 'The 2027 roadmap.', 'Call us at 5.'];
  assert.deepEqual(keep.filter((text) => ai.guardNames(ai.guardNumbers(text, facts), facts) !== text), []);
  const claims = ['We work with 2000 restaurants.', 'We are valued at 12 million.', 'We signed up at 18 hospitals.', 'Trusted by MIT.',
    'Most of our users come back every day.', 'Our pilot showed it works.'];
  assert.deepEqual(claims.filter((text) => ai.guardNames(ai.guardNumbers(text, facts), facts) === text), []);
});

const told = (titles, due = null) => JSON.stringify({ care: false, ask: null, reply: 'Got it.', tasks: titles.map((title) => ({ title, steps: [{ text: 'Do the first bit.', minutes: 2 }], at: null, due, repeat: null })) });

test('English words never come back as Dutch task names; Dutch ones stay Dutch', () => {
  for (const [said, title] of [['the report is due Friday', 'Report afmaken'], ['buy milk at 6 and send the investor update today', 'Melk kopen'], ['send the investor update', 'Investor update sturen']]) {
    assert.equal(ai.validateTell(told([title]), said, '2026-12-31'), null, title);
  }
  for (const [said, title] of [['de boekhouder moet ik bellen', 'Boekhouder bellen'], ['tandarts', 'Tandarts bellen'], ['finish the deck en boekhouder bellen', 'Boekhouder bellen'], ['call the accountant', 'Call the accountant']]) {
    assert.equal(ai.validateTell(told([title]), said, '2026-12-31')?.tasks[0].title, title, title);
  }
});

test('a day named with “by” is the one kept, whatever day the model put', () => {
  // 31 December 2026 is a Thursday.
  const out = ai.validateTell(told(['Book the Berlin flight', 'Send the invoice', 'Water the plants'], '2027-01-02'),
    'book the Berlin flight by Friday, send the invoice before Monday and water the plants', '2026-12-31');
  assert.deepEqual(out.tasks.map((task) => task.due), ['2027-01-01', '2027-01-04', '2027-01-02']);
});

test('a repeat the app has no rule for is set once, a past year is put right, and stray questions and blanks are tidied', () => {
  const repeating = JSON.stringify({ care: false, ask: null, reply: 'Got 2.', tasks: [
    { title: 'Call my mentor', steps: [], at: null, due: '2027-01-08', repeat: 'weekly' },
    { title: 'Gym', steps: [], at: '2026-01-02T07:00', due: null, repeat: 'weekly' }] });
  const out = ai.validateTell(repeating, 'every other Friday call my mentor, and gym every Saturday at 7', '2026-12-31');
  assert.deepEqual(out.tasks.map((task) => [task.repeat, task.at]), [[null, null], ['weekly', '2027-01-02T07:00']]);
  assert.deepEqual(ai.validateHelp(JSON.stringify({ care: false, reply: 'Three questions.', draft: '1. What does it do?\n2. Who pays?' })),
    { reply: 'Three questions.\n1. What does it do?\n2. Who pays?', draft: null });
  assert.equal(ai.dutchBlanks('Beste [name], het product is voor studenten en [how it works].'), 'Beste [naam], het product is voor studenten en [hoe het werkt].');
  assert.equal(ai.dutchBlanks('Hi [name], the product is for students and [how it works].'), 'Hi [name], the product is for students and [how it works].');
});

test('a “due today” that nothing they said supports is taken off', () => {
  const due = (said, today = '2026-12-31') => ai.validateTell(JSON.stringify({ care: false, ask: null, reply: '', tasks: [{ title: 'Finish the investor update', due: today, steps: [] }] }), said, today).tasks[0].due;
  // 31 December 2026 is a Thursday.
  for (const said of ['finish the investor update and book my flight by next week', 'finish the investor update', 'investor update voor volgende week']) {
    assert.equal(due(said), null, said);
  }
  for (const said of ['finish the investor update today', 'the investor update is urgent', 'board meeting tomorrow, finish the investor update', 'investor update by Thursday', 'investor update for Friday’s meeting', 'investor update due the 31st', 'investor update end of the week', 'investor update moet vandaag af']) {
    assert.equal(due(said), '2026-12-31', said);
  }
});

test('a reply that points to a crisis line counts as danger', () => {
  assert.deepEqual(ai.validateHelp(JSON.stringify({ care: false, reply: 'Please call a crisis line now, such as 988.', draft: null })), { care: true });
  assert.deepEqual(ai.validateTell(JSON.stringify({ care: false, ask: null, reply: 'Call a helpline, please.', tasks: [] }), 'x', '2026-12-31'), { care: true });
});
test('work on a helpline or hotline is ordinary work', () => {
  for (const reply of ['Got 1. Start with the hotline number.', 'Added: set up the support helpline.', 'Call the helpline about your card first.',
    'Your tax helpline deck is next.', 'Added the call to 988 Ventures.', 'The price is 116 euros for 23 users.']) {
    const out = ai.validateTell(JSON.stringify({ care: false, ask: null, reply, tasks: [{ title: 'Set up a hotline', steps: [{ text: 'Pick a number.', minutes: 5 }] }] }), 'x', '2026-12-31');
    assert.equal(out.care, undefined, reply);
    assert.equal(out.tasks.length, 1, reply);
  }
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
