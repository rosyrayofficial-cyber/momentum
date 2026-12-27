// Stored template steps. No AI and no network, so these always work.
// Rules for a step: seven words or fewer, starts with a verb, physical, under five minutes.

const DESK = 'Stand up and open the laptop.';
const AWAY = 'Stand up and go where it happens.';
const PHONE = 'Pick up your phone.';

// English and Dutch words. The first pattern that matches the title wins, so order matters:
// what you do (cancel, return, send) comes before what it is about (gym, shoes, report).
const TEMPLATES = [
  { match: /\b(cancel|unsubscribe|opzeggen|afzeggen|annuleren)\b/i, step: 'Search the company name on your phone.', minutes: 2, wayIn: PHONE },
  { match: /\b(return (the |my )?(parcel|package|shoes|order|item)|.+ return|terugsturen|retour(neren)?)\b/i, step: 'Put the item by the door.', minutes: 2, wayIn: AWAY },
  { match: /\b(e-?mails?|mailen|repl(y|ies)|inbox|messages?|text (back|mum|mom|dad)|appen|berichtje?|beantwoorden|reageren)\b|^text\b/i, step: 'Open the message and type “Hi”.', minutes: 2, wayIn: PHONE },
  { match: /\b(appointment|dentist|doctor|reservation|afspraak|huisarts|tandarts|dokter)\b/i, step: 'Search the clinic name on your phone.', minutes: 3, wayIn: PHONE },
  { match: /\b(call|phone|ring|\w*bellen|opbellen)\b/i, step: 'Open your contacts and find them.', minutes: 2, wayIn: PHONE },
  { match: /\b(presentation|slides?|deck|powerpoint|keynote|presentatie)\b/i, step: 'Open the slides and type one title.', minutes: 3, wayIn: DESK },
  { match: /\b(cv|resume|résumé)\b/i, step: 'Open your old CV.', minutes: 2, wayIn: DESK },
  { match: /\b(send|submit|upload|hand in|inleveren|versturen|opsturen|indienen)\b/i, step: 'Find the file you need to send.', minutes: 3, wayIn: DESK },
  { match: /\b(book|reserve|boeken|reserveren)\b(?! (report|review|chapter))(?!$)/i, step: 'Open the booking app or website.', minutes: 2, wayIn: PHONE },
  { match: /\b(passport|paspoort)\b/i, step: 'Take out your old passport.', minutes: 3, wayIn: AWAY },
  { match: /\b(apply|application|form|register|sign up|aanvragen|inschrijven|formulier)\b/i, step: 'Open the form and type your name.', minutes: 3, wayIn: DESK },
  { match: /\b(tax(es)?|receipts?|expenses|administration|paperwork|belasting\w*|administratie)\b/i, step: 'Put one paper on the table.', minutes: 2, wayIn: AWAY },
  { match: /\b(pay|bills?|invoices?|betalen|rekening(en)?|factuur)\b/i, step: 'Open the bill and find the amount.', minutes: 3, wayIn: DESK },
  { match: /\b(study|learn|exams?|revise|revision|homework|test|course|leren|huiswerk|tentamen|toets|studeren)\b/i, step: 'Open your notes to the first page.', minutes: 2, wayIn: AWAY },
  { match: /\b(write|essay|report|draft|document|paper|blog|thesis|article|letter|schrijven|scriptie|verslag|sollicitatie\w*|brief|werkstuk)\b/i, step: 'Open the document and type the title.', minutes: 3, wayIn: DESK },
  { match: /\b(read|book|chapter|lezen|boek|hoofdstuk)\b/i, step: 'Open it and read one paragraph.', minutes: 3, wayIn: AWAY },
  { match: /\b(code|coding|bug|app|website|program|programming|programmeren)\b/i, step: 'Open the project and run it once.', minutes: 4, wayIn: DESK },
  { match: /\b(printer)\b/i, step: 'Turn the printer off and on.', minutes: 2, wayIn: AWAY },
  { match: /\b(dishes|washing up|dishwasher|afwas\w*|vaatwasser)\b/i, step: 'Wash one plate.', minutes: 2, wayIn: AWAY },
  { match: /\b(laundry|washing|clothes|ironing|was (doen|draaien|ophangen|vouwen)|wasje|wasgoed|strijken)\b/i, step: 'Put one armful in the machine.', minutes: 3, wayIn: AWAY },
  { match: /\b(bin|trash|rubbish|garbage|vuilnis|afval)\b/i, step: 'Tie up the bin bag.', minutes: 2, wayIn: AWAY },
  { match: /\b(plants?|planten)\b/i, step: 'Fill a glass with water.', minutes: 2, wayIn: AWAY },
  { match: /\b(make (the |my )?bed|bed opmaken)\b/i, step: 'Pull the duvet up.', minutes: 2, wayIn: AWAY },
  { match: /\b(dog|hond)\b/i, step: 'Clip the lead on the dog.', minutes: 2, wayIn: AWAY },
  { match: /\b(clean|tidy|declutter|vacuum|organi[sz]e|room|kitchen|bathroom|garage|desk|schoonmaken|opruimen|stofzuigen|kamer|keuken|badkamer)\b/i, step: 'Put away the five nearest things.', minutes: 4, wayIn: AWAY },
  { match: /\b(gym|run|running|exercise|work ?out|training|walk|yoga|sporten|hardlopen|wandelen|fitness)\b/i, step: 'Put your shoes on.', minutes: 2, wayIn: AWAY },
  { match: /\b(groceries|boodschappen)\b/i, step: 'Open the fridge and look inside.', minutes: 2, wayIn: AWAY },
  { match: /\b(order|bestellen)\b/i, step: 'Open the shop on your phone.', minutes: 1, wayIn: PHONE },
  { match: /\b(shop|shopping|buy|kopen)\b/i, step: 'Write down the first thing to buy.', minutes: 1, wayIn: AWAY },
  { match: /\b(cook|dinner|lunch|meal|koken|eten maken)\b/i, step: 'Put one ingredient on the counter.', minutes: 1, wayIn: AWAY },
  { match: /\b(pack|packing|suitcase|moving|inpakken|koffer|verhuizen)\b/i, step: 'Put the open bag on the bed.', minutes: 2, wayIn: AWAY },
  { match: /\b(repair|fix|build|paint|assemble|repareren|fiets|schilderen|klussen)\b/i, step: 'Put the tools on the table.', minutes: 3, wayIn: AWAY },
  { match: /\b(plan|ideas?|think|decide|prepare|brainstorm|project|nadenken|voorbereiden|plannen)\b/i, step: 'Write three bullet points.', minutes: 4, wayIn: DESK },
];
const FALLBACK = { step: 'Get out one thing you need.', minutes: 2, wayIn: AWAY };

// The steps that follow each first step, so the chain carries on without the AI.
const THEN = {
  "Search the company name on your phone.": ["Open their account or help page.", "Find the cancel button or address.", "Send the cancellation.", "Save the confirmation email."],
  "Put the item by the door.": ["Find the return instructions.", "Pack the item.", "Stick the label on.", "Take it to the drop-off point."],
  "Open the message and type “Hi”.": ["Write one sentence that answers it.", "Read it once.", "Press send."],
  "Search the clinic name on your phone.": ["Open your calendar.", "Pick two times that suit you.", "Call them or book online.", "Put the appointment in your calendar."],
  "Open your contacts and find them.": ["Note the one thing to say.", "Press call.", "Write down what you agreed."],
  "Open the slides and type one title.": ["Type three slide titles.", "Write one line on each slide.", "Add one picture or number.", "Read it through once."],
  "Open your old CV.": ["Change the date and contact details.", "Add your latest job or course.", "Fix one line that reads badly.", "Save the new version."],
  "Find the file you need to send.": ["Open it and check it once.", "Attach it or upload it.", "Press send."],
  "Open the booking app or website.": ["Pick the date.", "Choose one option.", "Fill in your details.", "Press book."],
  "Take out your old passport.": ["Check the expiry date.", "Open the renewal page.", "Fill in the first part.", "Book the appointment."],
  "Open the form and type your name.": ["Fill in your address.", "Fill in the next section.", "Check it once.", "Press submit."],
  "Put one paper on the table.": ["Sort five papers into one pile.", "Open the website or spreadsheet.", "Enter the first amount.", "Enter the rest of the pile."],
  "Open the bill and find the amount.": ["Open your banking app.", "Type the amount and reference.", "Press pay."],
  "Open your notes to the first page.": ["Read one page.", "Close the notes and say three things.", "Write down what you forgot.", "Do one practice question."],
  "Open the document and type the title.": ["Write three bullet points.", "Turn one bullet into a sentence.", "Add two more sentences.", "Do the next bullet."],
  "Open it and read one paragraph.": ["Read one page.", "Read one more page.", "Mark where you stopped."],
  "Open the project and run it once.": ["Write down the one thing to change.", "Find the file for it.", "Make one small change.", "Run it again."],
  "Turn the printer off and on.": ["Check the paper tray.", "Print one test page."],
  "Wash one plate.": ["Wash the cups.", "Wash the rest of the plates.", "Wash the pans.", "Wipe the counter."],
  "Put one armful in the machine.": ["Add soap and press start.", "Set a timer for the wash.", "Hang it up or use the dryer.", "Fold it and put it away."],
  "Tie up the bin bag.": ["Take it outside.", "Put a new bag in."],
  "Fill a glass with water.": ["Water the first plant.", "Water the others.", "Put the glass back."],
  "Pull the duvet up.": ["Straighten the pillows."],
  "Clip the lead on the dog.": ["Put your shoes on.", "Pick up your keys.", "Walk out the door.", "Walk to the end of the street."],
  "Put away the five nearest things.": ["Throw away any rubbish.", "Take the cups to the kitchen.", "Clear one surface.", "Put away five more things."],
  "Put your shoes on.": ["Fill a water bottle.", "Pick up your keys and phone.", "Step out of the front door.", "Get to where you’ll exercise.", "Do two easy minutes.", "Do your first real exercise."],
  "Open the fridge and look inside.": ["Write down three things you need.", "Take a bag and your wallet.", "Go to the shop.", "Buy what’s on the list."],
  "Open the shop on your phone.": ["Find the thing you need.", "Put it in the basket.", "Pay for it."],
  "Write down the first thing to buy.": ["Add the rest to the list.", "Take your wallet and a bag.", "Go to the shop.", "Buy what’s on the list."],
  "Put one ingredient on the counter.": ["Get out the other ingredients.", "Put a pan on the stove.", "Cut the first ingredient.", "Cook it.", "Put it on a plate."],
  "Put the open bag on the bed.": ["Put in underwear and socks.", "Put in clothes for each day.", "Pack your toothbrush and charger.", "Close the bag."],
  "Put the tools on the table.": ["Look at what’s wrong.", "Do the first small fix.", "Test if it works.", "Put the tools away."],
  "Write three bullet points.": ["Pick the most important one.", "Write the first thing to do.", "Do that thing for two minutes."],
  "Get out one thing you need.": ["Clear a bit of space.", "Do it for two minutes.", "Do one more part."],
};

const templateFor = (title) => TEMPLATES.find((template) => template.match.test(title)) ?? FALLBACK;

export function shrink(title) {
  const { step, minutes } = templateFor(title);
  return { step, minutes };
}

// The whole chain for a task, first step included.
export function chainFor(title) {
  const { step } = templateFor(title);
  return [step, ...THEN[step]];
}

// The steps behind "I'm frozen". Each one is smaller than the last.
export function frozenSteps(title) {
  const { wayIn } = templateFor(title);
  return [wayIn, wayIn === PHONE ? 'Sit up.' : 'Stand up.', 'Put both feet on the floor.'];
}

// One size smaller than the step that didn't work.
export function smallerStep(title, currentStep) {
  const steps = frozenSteps(title);
  return steps[Math.min(steps.indexOf(currentStep) + 1, steps.length - 1)];
}

// "Stand up…" becomes "stand up…" so it can follow "Try this instead:".
export const asClause = (step) => step.charAt(0).toLowerCase() + step.slice(1);
