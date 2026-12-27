// Stored template steps. No AI and no network, so these always work.
// Rules for a step: seven words or fewer, starts with a verb, physical, under five minutes.

const DESK = 'Stand up and open the laptop.';
const AWAY = 'Stand up and go where it happens.';

// The first pattern that matches the title wins, so the order matters.
const TEMPLATES = [
  { match: /\b(e-?mails?|repl(y|ies)|inbox|messages?|text back)\b/i, step: 'Open one message and type the greeting.', minutes: 2, wayIn: DESK },
  { match: /\b(call|phone|ring)\b/i, step: 'Find the number and type it in.', minutes: 2, wayIn: AWAY },
  { match: /\b(appointment|dentist|doctor|reservation)\b|^book\b/i, step: 'Find the phone number or booking page.', minutes: 3, wayIn: DESK },
  { match: /\b(presentation|slides?|deck|powerpoint|keynote)\b/i, step: 'Open the slides and type one title.', minutes: 3, wayIn: DESK },
  { match: /\b(apply|application|form|cv|resume|register|sign up)\b/i, step: 'Open the form and type your name.', minutes: 3, wayIn: DESK },
  { match: /\b(tax(es)?|receipts?|expenses|administration|paperwork)\b/i, step: 'Put one paper on the table.', minutes: 2, wayIn: AWAY },
  { match: /\b(pay|bills?|invoices?|bank)\b/i, step: 'Open the bill and find the amount.', minutes: 3, wayIn: DESK },
  { match: /\b(study|learn|exams?|revise|revision|homework|test|course)\b/i, step: 'Open your notes to the first page.', minutes: 2, wayIn: AWAY },
  { match: /\b(write|essay|report|draft|document|paper|blog|thesis|article|letter)\b/i, step: 'Open the document and type the title.', minutes: 3, wayIn: DESK },
  { match: /\b(read|book|chapter)\b/i, step: 'Open it and read one paragraph.', minutes: 3, wayIn: AWAY },
  { match: /\b(code|coding|bug|app|website|program|programming)\b/i, step: 'Open the project and run it once.', minutes: 4, wayIn: DESK },
  { match: /\b(dishes|washing up|dishwasher)\b/i, step: 'Wash one plate.', minutes: 2, wayIn: AWAY },
  { match: /\b(laundry|washing|clothes|ironing)\b/i, step: 'Put one armful in the machine.', minutes: 3, wayIn: AWAY },
  { match: /\b(clean|tidy|declutter|vacuum|organi[sz]e|room|kitchen|bathroom|garage|desk)\b/i, step: 'Put away the five nearest things.', minutes: 4, wayIn: AWAY },
  { match: /\b(gym|run|running|exercise|work ?out|training|walk|yoga)\b/i, step: 'Put your shoes on.', minutes: 2, wayIn: AWAY },
  { match: /\b(shop|shopping|groceries|buy|order)\b/i, step: 'Write down the first thing to buy.', minutes: 1, wayIn: AWAY },
  { match: /\b(cook|dinner|lunch|meal)\b/i, step: 'Put one ingredient on the counter.', minutes: 1, wayIn: AWAY },
  { match: /\b(pack|packing|suitcase|moving)\b/i, step: 'Put the open bag on the bed.', minutes: 2, wayIn: AWAY },
  { match: /\b(repair|fix|build|paint|assemble)\b/i, step: 'Put the tools on the table.', minutes: 3, wayIn: AWAY },
  { match: /\b(plan|ideas?|think|decide|prepare|brainstorm|project)\b/i, step: 'Write three bullet points.', minutes: 4, wayIn: DESK },
];
const FALLBACK = { step: 'Get out one thing you need.', minutes: 2, wayIn: DESK };

const templateFor = (title) => TEMPLATES.find((template) => template.match.test(title)) ?? FALLBACK;

export function shrink(title) {
  const { step, minutes } = templateFor(title);
  return { step, minutes };
}

// The steps behind "I'm frozen". Each one is smaller than the last.
export const frozenSteps = (title) => [
  templateFor(title).wayIn,
  "Sit or stand where you’ll do it.",
  'Put both feet on the floor.',
];

// One size smaller than the step that didn't work.
export function smallerStep(title, currentStep) {
  const steps = frozenSteps(title);
  return steps[Math.min(steps.indexOf(currentStep) + 1, steps.length - 1)];
}

// "Stand up…" becomes "stand up…" so it can follow "Try this instead:".
export const asClause = (step) => step.charAt(0).toLowerCase() + step.slice(1);
