// Stored template steps. No AI and no network, so these always work.
// Rules for a step: seven words or fewer, starts with a verb, physical, under five minutes.

const DESK = 'Stand up and open the laptop.';
const AWAY = 'Stand up and go where it happens.';
const PHONE = 'Pick up your phone.';

// English and Dutch words. The first pattern that matches the title wins, so order matters:
// what you do (cancel, return, send) comes before what it is about (gym, shoes, report).
const TEMPLATES = [
  { match: /\b(cancel|unsubscribe|opzeggen|afzeggen|annuleren)\b/i, step: 'Search the company name on your phone.', minutes: 2, wayIn: PHONE },
  { match: /\b(return (the |my )?(parcel|package|shoes|order|item)|terugsturen|retour(neren)?)\b/i, step: 'Put the item by the door.', minutes: 2, wayIn: AWAY },
  { match: /\b(whats ?apps?|appjes?|sms|repl(y|ies)|inbox|messages?|answer (the |my )?e?-?mails?|text (back|mum|mom|dad)|appen|berichtje?|beantwoorden|reageren)\b|^text\b/i, step: 'Open the message and type “Hi”.', minutes: 2, wayIn: PHONE },
  { match: /\b(e-?mail(en)?|mail(en)?)\b/i, step: 'Start a new email.', minutes: 1, wayIn: PHONE },
  { match: /\b(appointment|dentist|doctor|reservation|afspraak|huisarts|tandarts|dokter)\b/i, step: 'Search the clinic name on your phone.', minutes: 3, wayIn: PHONE },
  { match: /\b(call|\w*bellen)\b|^(phone|ring)\b/i, step: 'Open your contacts and find them.', minutes: 2, wayIn: PHONE },
  // --- new, after the call template ---
  { match: /^(?!.*\b(buy|order|kopen)\b).*\b(paint(ing)?|schilderen|verven)\b/i, step: 'Get the paint and brush.', minutes: 2, wayIn: AWAY },
  { match: /\b(sort|organi[sz]e|delete|edit|uitzoeken)\b.*\b(photos?|foto'?s)\b|^(photos|foto'?s)$/i, step: 'Open your photo app.', minutes: 2, wayIn: PHONE },
  { match: /\b(raise|opslag)\b/i, step: 'Write down one reason.', minutes: 2, wayIn: DESK },
  { match: /\breturn tickets?\b/i, step: 'Open the booking app or website.', minutes: 2, wayIn: PHONE },
  { match: /\b(library books?|boeken terug\w*)\b/i, step: 'Put the books by the door.', minutes: 2, wayIn: AWAY },
  { match: /\b(pick up (the |my |a )?(parcel|package)|(pakje|pakketje|pakket) (op)?halen)\b/i, step: 'Find the pickup code.', minutes: 2, wayIn: PHONE },
  { match: /\breturn\b.*\b(parcel|package|shoes|order|item)\b|\b(terugbrengen|terugsturen)\b|\b(shoes|parcel|package|item) return\b/i, step: 'Put the item by the door.', minutes: 2, wayIn: AWAY },
  { match: /\b(print)\b(?!er)/i, step: 'Open the file you want printed.', minutes: 2, wayIn: DESK },
  { match: /\b(post (the |a |my )?(letter|card)|(brief|kaart) posten)\b/i, step: 'Put the letter by the door.', minutes: 2, wayIn: AWAY },
  { match: /\b(tickets?|kaartjes?)\b|^boek (een|de) |\bbook (a |the )?(table|flight)\b/i, step: 'Open the booking app or website.', minutes: 2, wayIn: PHONE },
  { match: /\bbook club\b/i, step: 'Open it and read one paragraph.', minutes: 3, wayIn: AWAY },
  { match: /\b(buy|kopen|koop)\b/i, step: 'Write down the first thing to buy.', minutes: 1, wayIn: AWAY },
  { match: /\b(rekening openen|open (a |an )?(bank )?account)\b/i, step: 'Open the form and type your name.', minutes: 3, wayIn: DESK },
  { match: /\b(check (my |the )?(bank )?(account|balance)|saldo)\b|^pay rent$|\bhuur betalen\b/i, step: 'Open your banking app.', minutes: 2, wayIn: PHONE },
  { match: /\b(phone|water|gas) bill\b/i, step: 'Open the bill and find the amount.', minutes: 3, wayIn: DESK },
  { match: /\bcharge (my |the )?(phone|laptop)\b|\b(telefoon|laptop) opladen\b/i, step: 'Pick up the charger.', minutes: 1, wayIn: AWAY },
  { match: /\b(ophalen (van )?medicijnen|medicijnen (op)?halen|pick ?up (my )?(meds|prescription))\b/i, step: 'Find your identity card.', minutes: 2, wayIn: AWAY },
  { match: /^(?!.*\b(order|buy|bestel|kopen)\b).*\b(meds|medication|pills|medicijnen|pillen)\b/i, step: 'Fill a glass for your pills.', minutes: 1, wayIn: AWAY },
  { match: /\b(shower|douchen)\b/i, step: 'Grab a clean towel.', minutes: 1, wayIn: AWAY },
  { match: /\b(go to bed|naar bed|slapen)\b/i, step: 'Plug your phone in across the room.', minutes: 1, wayIn: AWAY },
  { match: /\b(wash (the |my )?car|auto wassen|ramen (lappen|wassen)|(clean|wash) (the )?windows)\b/i, step: 'Fill a bucket with warm water.', minutes: 3, wayIn: AWAY },
  { match: /\b(litter|kattenbak)\b/i, step: 'Get the scoop and a bag.', minutes: 2, wayIn: AWAY },
  { match: /\b(feed (the )?(cat|fish|rabbit)|kat (eten geven|voeren))\b/i, step: 'Pick up the food bowl.', minutes: 1, wayIn: AWAY },
  { match: /\b(walk (the |my )?dog|hond uitlaten)\b/i, step: 'Pick up the dog lead.', minutes: 2, wayIn: AWAY },
  { match: /^(?!.*\b(fix|repair)\b).*\b(mow|lawn|gras ?maaien)\b/i, step: 'Get the mower out.', minutes: 3, wayIn: AWAY },
  { match: /\b(vacuum|hoover|stofzuigen)\b/i, step: 'Get the vacuum cleaner out.', minutes: 2, wayIn: AWAY },
  { match: /\b((was )?(op)?vouwen|fold (the )?(laundry|washing|clothes))\b/i, step: 'Put the clean washing on the bed.', minutes: 2, wayIn: AWAY },
  { match: /\b(ironing|strijken)\b/i, step: 'Set up the ironing board.', minutes: 2, wayIn: AWAY },
  { match: /^(?!.*\b(fix|repair)\b).*\b(freezer|fridge|vriezer|koelkast)\b/i, step: 'Take one thing out of it.', minutes: 3, wayIn: AWAY },
  { match: /\b(haircut|cut my hair|hairdresser|barber|kapper)\b/i, step: 'Search the hairdresser on your phone.', minutes: 2, wayIn: PHONE },
  { match: /\b(driving licen[cs]e|rijbewijs)\b/i, step: 'Take out your licence.', minutes: 2, wayIn: AWAY },
  { match: /\b(sign (the |a )?contract|contract (onder)?tekenen)\b/i, step: 'Open the contract.', minutes: 3, wayIn: DESK },
  { match: /\b(insurance|verzekering)\b/i, step: 'Find your insurance papers.', minutes: 3, wayIn: AWAY },
  { match: /\b(mot|apk)\b/i, step: 'Search a garage on your phone.', minutes: 2, wayIn: PHONE },
  { match: /\b(back ?up|(install|software) updates?|update (my |the )?(phone|laptop))\b/i, step: 'Plug in the device.', minutes: 2, wayIn: DESK },
  { match: /\b(sell|verkopen|marktplaats)\b/i, step: 'Take one photo of it.', minutes: 2, wayIn: AWAY },
  { match: /\b(meditat\w+|mediteren)\b/i, step: 'Sit down and close your eyes.', minutes: 2, wayIn: AWAY },
  { match: /\b(guitar|piano|violin|gitaar)\b/i, step: 'Pick up your instrument.', minutes: 2, wayIn: AWAY },
  { match: /\b(presentation|slides?|deck|powerpoint|keynote|presentatie)\b/i, step: 'Open the slides and type one title.', minutes: 3, wayIn: DESK },
  { match: /\b(cv|resume|résumé)\b/i, step: 'Open your old CV.', minutes: 2, wayIn: DESK },
  { match: /\b(send|submit|upload|hand in|inleveren|versturen|opsturen|indienen)\b/i, step: 'Find the file you need to send.', minutes: 3, wayIn: DESK },
  { match: /\b(book|reserve|boeken|reserveren)\b(?! (report|review|chapter))(?!$)/i, step: 'Open the booking app or website.', minutes: 2, wayIn: PHONE },
  { match: /\b(passport|paspoort)\b/i, step: 'Take out your old passport.', minutes: 3, wayIn: AWAY },
  { match: /\b(apply|application|form|register|sign up|aanvragen|inschrijven|formulier)\b/i, step: 'Open the form and type your name.', minutes: 3, wayIn: DESK },
  { match: /\b(tax(es)?( returns?)?|belasting\w*)\b/i, step: 'Open your tax website.', minutes: 2, wayIn: DESK },
  { match: /\b(receipts?|expenses|administration|paperwork|administratie)\b/i, step: 'Put one paper on the table.', minutes: 2, wayIn: AWAY },
  { match: /\b(pay|bills?|invoices?|betalen|rekening(en)?|factuur)\b/i, step: 'Open the bill and find the amount.', minutes: 3, wayIn: DESK },
  { match: /\b(study|learn|exams?|revise|revision|homework|test|course|leren|huiswerk|tentamen|toets|studeren)\b/i, step: 'Open your notes to the first page.', minutes: 2, wayIn: AWAY },
  { match: /\b(write|essay|report|draft|document|paper|blog|thesis|article|letter|schrijven|scriptie|verslag|sollicit\w*|brief|werkstuk)\b/i, step: 'Open the document and type the title.', minutes: 3, wayIn: DESK },
  { match: /\b(read|book|chapter|lezen|boek|hoofdstuk)\b/i, step: 'Open it and read one paragraph.', minutes: 3, wayIn: AWAY },
  { match: /\b(code|coding|bug|app|website|program|programming|programmeren)\b/i, step: 'Open the project and run it once.', minutes: 4, wayIn: DESK },
  { match: /\b(printer)\b/i, step: 'Turn the printer off and on.', minutes: 2, wayIn: AWAY },
  { match: /\b(dishes|washing up|dishwasher|afwas\w*|vaatwasser)\b/i, step: 'Wash one plate.', minutes: 2, wayIn: AWAY },
  { match: /\b(laundry|washing|clothes|was (doen|draaien|ophangen)|wasje|wasgoed)\b/i, step: 'Put one armful in the machine.', minutes: 3, wayIn: AWAY },
  { match: /\b(bins?|trash|rubbish|garbage|vuilnis|afval)\b/i, step: 'Tie up the bin bag.', minutes: 2, wayIn: AWAY },
  { match: /\b(plants?|planten)\b/i, step: 'Fill a glass with water.', minutes: 2, wayIn: AWAY },
  { match: /\b(make (the |my )?bed|bed opmaken)\b/i, step: 'Pull the duvet up.', minutes: 2, wayIn: AWAY },
  { match: /\b(dog|hond)\b/i, step: 'Clip the lead on the dog.', minutes: 2, wayIn: AWAY },
  { match: /\b(clean|tidy|declutter|vacuum|organi[sz]e|room|kitchen|bathroom|garage|desk|schoonmaken|opruimen|stofzuigen|kamer|keuken|badkamer)\b/i, step: 'Put away the five nearest things.', minutes: 4, wayIn: AWAY },
  { match: /\b(gym|work ?out|training|fitness|sporten)\b/i, step: 'Put your gym clothes on.', minutes: 3, wayIn: AWAY },
  { match: /\b(gym|run|running|exercise|work ?out|training|walk|yoga|sporten|hardlopen|wandelen|fitness)\b/i, step: 'Put your shoes on.', minutes: 2, wayIn: AWAY },
  { match: /\b(groceries|boodschappen)\b/i, step: 'Open the fridge and look inside.', minutes: 2, wayIn: AWAY },
  { match: /\b(order|bestellen)\b/i, step: 'Open the shop on your phone.', minutes: 1, wayIn: PHONE },
  { match: /\b(shop|shopping|buy|kopen)\b/i, step: 'Write down the first thing to buy.', minutes: 1, wayIn: AWAY },
  { match: /\b(cook|dinner|lunch|meal(?! plan)|koken|eten maken)\b/i, step: 'Put one ingredient on the counter.', minutes: 1, wayIn: AWAY },
  { match: /\b(pack|packing|suitcase|moving|inpakken|koffer|verhuizen)\b/i, step: 'Put the open bag on the bed.', minutes: 2, wayIn: AWAY },
  { match: /\b(repair|fix|build|paint|assemble|repareren|band plakken|fiets|schilderen|klussen)\b/i, step: 'Put the tools on the table.', minutes: 3, wayIn: AWAY },
  { match: /\b(maths?|wiskunde|biology|bio|chemistry|physics|coursework)\b/i, step: 'Open your notes to the first page.', minutes: 2, wayIn: AWAY },
  { match: /\b(plan|ideas?|think|decide|prepare|brainstorm|project|nadenken|voorbereiden|plannen)\b/i, step: 'Write three bullet points.', minutes: 4, wayIn: DESK },
];
const FALLBACK = { step: 'Write down the very first bit.', minutes: 1, wayIn: AWAY };

// The steps that follow each first step, so the chain carries on without the AI.
const THEN = {
  "Start a new email.": ["Type who it’s for.", "Write one line: what you need.", "Add anything they must know.", "Press send."],
  "Put your gym clothes on.": ["Put your shoes on.", "Fill a water bottle.", "Pick up your keys and phone.", "Go to where you’ll exercise.", "Do two easy minutes.", "Do your first real exercise."],
  "Open your tax website.": ["Log in.", "Find what it asks for.", "Get one document it needs.", "Fill in one section.", "Fill in the rest.", "Check it and send it."],
  "Get the paint and brush.": ["Open the tin.", "Paint one strip.", "Paint the next strip.", "Wash the brush."],
  "Open your photo app.": ["Delete five bad ones.", "Make one album.", "Move ten photos into it."],
  "Write down one reason.": ["Write two more reasons.", "Write the amount you want.", "Ask for a meeting."],
  "Find the pickup code.": ["Put on your shoes.", "Walk to the pickup point.", "Show the code."],
  "Put the books by the door.": ["Put them in a bag.", "Put on your shoes.", "Take them back."],
  "Open the file you want printed.": ["Press print.", "Take the pages from the printer."],
  "Put the letter by the door.": ["Stick a stamp on it.", "Put on your shoes.", "Drop it in the postbox."],
  "Open your banking app.": ["Check the balance.", "Do the one payment or check.", "Close the app."],
  "Pick up the charger.": ["Plug it in."],
  "Find your identity card.": ["Put on your shoes.", "Walk to the pharmacy.", "Ask for your prescription."],
  "Fill a glass for your pills.": ["Take out today’s dose.", "Swallow it.", "Put the box back."],
  "Grab a clean towel.": ["Turn on the water.", "Step in.", "Wash, then dry off."],
  "Plug your phone in across the room.": ["Brush your teeth.", "Turn off the light.", "Lie down."],
  "Fill a bucket with warm water.": ["Add a splash of soap.", "Wash one side.", "Wash the rest.", "Empty the bucket."],
  "Get the scoop and a bag.": ["Scoop out the clumps.", "Top up the litter.", "Bin the bag.", "Wash your hands."],
  "Pick up the food bowl.": ["Fill it with food.", "Put it down.", "Refresh the water."],
  "Pick up the dog lead.": ["Put on your shoes.", "Pick up your keys.", "Clip the lead on.", "Walk to the corner."],
  "Get the mower out.": ["Pick up sticks and toys.", "Start the mower.", "Mow one strip.", "Mow the rest."],
  "Get the vacuum cleaner out.": ["Plug it in.", "Vacuum one room.", "Vacuum the next room.", "Put it away."],
  "Put the clean washing on the bed.": ["Fold one thing.", "Fold five more.", "Put one pile away."],
  "Set up the ironing board.": ["Plug in the iron.", "Iron one thing.", "Iron the next one.", "Unplug the iron."],
  "Take one thing out of it.": ["Take out the rest.", "Throw away old food.", "Wipe one shelf.", "Put the food back."],
  "Search the hairdresser on your phone.": ["Open your calendar.", "Pick two times.", "Call or book online."],
  "Take out your licence.": ["Check the expiry date.", "Open the renewal page.", "Fill in the first part.", "Pay the fee."],
  "Open the contract.": ["Read the first page.", "Read the rest.", "Sign it.", "Send it back."],
  "Find your insurance papers.": ["Find the renewal date.", "Open the insurer’s website.", "Make the one change."],
  "Search a garage on your phone.": ["Pick two times.", "Call or book online.", "Put it in your calendar."],
  "Plug in the device.": ["Connect to Wi-Fi.", "Press start.", "Check it finished."],
  "Take one photo of it.": ["Take two more photos.", "Type one line about it.", "Pick a price.", "Post the ad."],
  "Sit down and close your eyes.": ["Breathe out slowly.", "Count ten breaths."],
  "Pick up your instrument.": ["Tune it.", "Play one scale.", "Play one song."],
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
  "Write down the very first bit.": ["Get what you need for that.", "Do that bit.", "Write down the next bit.", "Do that one too."],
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

// Smaller ways into the first step of each kind of task.
const SMALL = {
  "Start a new email.": ["Open your mail app.", "Pick up your phone."],
  "Put your gym clothes on.": ["Get your gym clothes out.", "Open the drawer they’re in."],
  "Search the company name on your phone.": ["Pick up your phone.", "Unlock your phone."],
  "Put the item by the door.": ["Pick up the item.", "Look for the item."],
  "Open the message and type “Hi”.": ["Open the message. Just read it.", "Pick up your phone."],
  "Search the clinic name on your phone.": ["Open your search app.", "Pick up your phone."],
  "Open your contacts and find them.": ["Open your contacts.", "Pick up your phone."],
  "Get the paint and brush.": ["Get only the brush.", "Look for the paint."],
  "Open your photo app.": ["Find the photo app icon.", "Pick up your phone."],
  "Write down one reason.": ["Write only the word “Raise”.", "Open a blank note."],
  "Put one paper on the table.": ["Touch the pile of papers.", "Find where the papers are."],
  "Open the booking app or website.": ["Unlock your phone.", "Pick up your phone."],
  "Put the books by the door.": ["Pick up one book.", "Look for one book."],
  "Find the pickup code.": ["Open your email.", "Pick up your phone."],
  "Open the file you want printed.": ["Open the folder it’s in.", "Sit down at the computer."],
  "Put the letter by the door.": ["Pick up the letter.", "Look for the letter."],
  "Open it and read one paragraph.": ["Read just one sentence.", "Put it on your lap."],
  "Write down the first thing to buy.": ["Open a blank note.", "Pick up your phone."],
  "Open the form and type your name.": ["Just open the form.", "Sit down at the computer."],
  "Open your banking app.": ["Find the bank app icon.", "Pick up your phone."],
  "Open the bill and find the amount.": ["Just open the bill.", "Look for the bill."],
  "Pick up the charger.": ["Look for the charger.", "Stand up."],
  "Find your identity card.": ["Pick up your wallet.", "Look for your wallet."],
  "Fill a glass for your pills.": ["Pick up a glass.", "Walk to the tap."],
  "Grab a clean towel.": ["Walk to the bathroom.", "Stand up."],
  "Plug your phone in across the room.": ["Find your charger.", "Sit up."],
  "Fill a bucket with warm water.": ["Get out the bucket.", "Look for the bucket."],
  "Get the scoop and a bag.": ["Pick up the scoop.", "Walk to the litter box."],
  "Pick up the food bowl.": ["Walk to the food bowl.", "Stand up."],
  "Pick up the dog lead.": ["Walk to where the lead is.", "Stand up."],
  "Get the mower out.": ["Open the shed door.", "Put your shoes on."],
  "Get the vacuum cleaner out.": ["Walk to the vacuum cleaner.", "Stand up."],
  "Put the clean washing on the bed.": ["Pick up one piece.", "Walk to the washing."],
  "Set up the ironing board.": ["Get out the iron.", "Walk to the ironing board."],
  "Take one thing out of it.": ["Open its door.", "Stand up."],
  "Search the hairdresser on your phone.": ["Open your search app.", "Pick up your phone."],
  "Take out your licence.": ["Pick up your wallet.", "Look for your wallet."],
  "Open the contract.": ["Find the contract file.", "Pick up your phone."],
  "Find your insurance papers.": ["Open your email.", "Pick up your phone."],
  "Search a garage on your phone.": ["Open your map app.", "Pick up your phone."],
  "Plug in the device.": ["Find the charger.", "Pick up the device."],
  "Take one photo of it.": ["Put it on the table.", "Pick up your phone."],
  "Sit down and close your eyes.": ["Just sit down.", "Breathe out once."],
  "Pick up your instrument.": ["Walk over to it.", "Look at it."],
  "Open the slides and type one title.": ["Just open the slides.", "Open the laptop."],
  "Open your old CV.": ["Open the folder it’s in.", "Open the laptop."],
  "Find the file you need to send.": ["Open your files.", "Open the laptop."],
  "Take out your old passport.": ["Open the drawer it’s in.", "Stand up."],
  "Open your notes to the first page.": ["Put your notes on the table.", "Find your notes."],
  "Open the document and type the title.": ["Just open the document.", "Open the laptop."],
  "Open the project and run it once.": ["Just open the project.", "Open the laptop."],
  "Turn the printer off and on.": ["Walk to the printer.", "Stand up."],
  "Wash one plate.": ["Turn on the tap.", "Walk to the sink."],
  "Put one armful in the machine.": ["Pick up one piece of clothing.", "Stand up."],
  "Tie up the bin bag.": ["Walk to the bin.", "Stand up."],
  "Fill a glass with water.": ["Pick up a glass.", "Stand up."],
  "Pull the duvet up.": ["Grab the corner of the duvet.", "Walk to the bed."],
  "Clip the lead on the dog.": ["Pick up the lead.", "Stand up."],
  "Put away the five nearest things.": ["Put away one thing.", "Pick up one thing."],
  "Put your shoes on.": ["Put one shoe by your foot.", "Look for your shoes."],
  "Open the fridge and look inside.": ["Walk to the fridge.", "Stand up."],
  "Open the shop on your phone.": ["Unlock your phone.", "Pick up your phone."],
  "Put one ingredient on the counter.": ["Open the fridge.", "Walk to the kitchen."],
  "Put the open bag on the bed.": ["Find your bag.", "Stand up."],
  "Put the tools on the table.": ["Pick up one tool.", "Look for the tools."],
  "Write three bullet points.": ["Write just one word.", "Open a blank note."],
  "Write down the very first bit.": ["Write just one word.", "Open a blank note."],
  "Open your tax website.": ["Just open your browser.", "Open the laptop."],
};
// For any step further down a chain.
const TINIER = ['Do just ten seconds of it.', 'Only get ready to do it.'];
const LAST = 'Just look at it for ten seconds.';

// The steps behind "Make it smaller". Each one is smaller than the last,
// and all of them are about the step the person is actually on.
export function frozenSteps(title, currentStep) {
  const first = templateFor(title).step;
  return [...(!currentStep || currentStep === first ? SMALL[first] : TINIER), LAST];
}

// One size smaller than the step that didn't work. `base` is the step it started from.
export function smallerStep(title, currentStep, base) {
  const steps = frozenSteps(title, base);
  return steps[Math.min(steps.indexOf(currentStep) + 1, steps.length - 1)];
}

// "Stand up…" becomes "stand up…" so it can follow "Try this instead:".
export const asClause = (step) => step.charAt(0).toLowerCase() + step.slice(1);
