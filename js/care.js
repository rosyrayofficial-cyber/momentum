// Words that can mean someone is in danger. This app is not the help they need, so it stops
// talking about tasks and says where help is. Matched on the phone and never sent anywhere.

// Phrases about the person, not the topic: people study and work on these words too.
const CRISIS = [
  /\b(want(ed|ing)?|wanna|going|gonna|plan(ning)?|wish) (to )?(die\b(?! (of|from|if|when|laughing))|end it all|end my life)/i,
  /\bkill(ing)? myself\b(?! (laughing|working|trying))/i,
  /\b((want(ing)?|going|gonna) (to )?(hurt|cut|harm)|hurting|harming|cutting) myself\b(?! (some|a) )/i,
  /\b(i[’']?m|i am|i feel|feeling|i[’']ve been|i have been|i keep)( \w+){0,2}? (suicidal|self[- ]?harm(ing)?)\b/i,
  /\b(having|i have|i[’']ve got|my) suicidal (thoughts|feelings)\b/i,
  /\b(commit(ting)?|attempt(ing)?|thinking (about|of)|consider(ing)?) suicide\b/i,
  /^[\s\p{P}]*(suicide|suicidal( thoughts| feelings)?|self[- ]?harm(ing)?|zelfmoord|zelfdoding|自杀)[\s\p{P}]*$/iu,
  /\bend(ing)? (my (own )?life|it all)\b/i,
  /\b(don[’']?t|do not|no longer) want to (live\b(?! (with|there|near|at|in (a|this (house|flat|city|mess|room|apartment|town|place|country))))|be alive|be here\b(?! (at|for|in|on|today|tonight|tomorrow|when|long))|exist|wake up\b(?! (early|at|before|so|for|in)))/i,
  /\b(better off (dead|without me)|no reason to live|life is not worth living)\b|\bcan[’']?t go on(?=\s*($|[.!,]|any ?more|like this))/i,
  /\b(wish|want) (i was|i were|to be) dead\b/i,
  /\bik wil (dood\b|niet meer leven|sterven|er niet meer zijn)|\bik (ben|voel me) su[iï]cidaal\b|zelfmoordgedachten|zelfmoord plegen|denk\w* aan zelfmoord|\beinde (aan|van) (mijn|m[’']n) leven\b/i,
  /\bmezelf ((iets|wat) aandoen|pijn doen|snijden|van kant maken)\b/i,
  /想死(?![你他她它我])|想自杀|要自杀|不想活|活不下去|自残|轻生/,
];

export const inCrisis = (text) => CRISIS.some((pattern) => pattern.test(text));

export const CARE = 'I’m really glad you said that. It matters far more than any task. Please talk to someone now: a person you trust, or a doctor. If you might hurt yourself, call your local emergency number. Netherlands: 113 or 0800-0113. China: 12356. United States: 988. Other countries: findahelpline.com.';

export const openHelplines = () => window.open('https://findahelpline.com', '_blank', 'noopener');

// The same words inside a sheet, with a button to the list of helplines.
export function showCare(box) {
  const words = document.createElement('p');
  words.textContent = CARE;
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.textContent = 'Find a helpline';
  button.addEventListener('click', openHelplines);
  box.replaceChildren(words, button);
  box.hidden = false;
}
