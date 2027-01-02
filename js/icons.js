// The small picture beside a task. Atlas picks it when it writes your list; otherwise the words do.

import { el, icon } from './ui.js?v=48';
import { prefs } from './store.js?v=48';

// Each picture and its colour ('' is green). The same names as ICONS in the AI service.
const COLOURS = {
  mail: 'warm', call: 'rose', chat: 'rose', people: 'violet', pen: '', doc: '', slides: 'warm', chart: 'blue', book: 'blue',
  web: 'blue', code: 'blue', money: '', cart: 'warm', sparkle: 'violet', dishes: 'blue', shirt: 'violet', food: 'warm',
  sport: 'rose', health: 'rose', car: 'blue', plane: 'blue', home: '', tool: 'warm', leaf: '', paw: 'warm', gift: 'rose',
  idea: 'warm', calendar: 'violet', box: 'warm', camera: 'violet', music: 'violet',
};

// English and Dutch. The first that fits wins, so the particular comes before the general.
const WORDS = [
  ['dishes', 'dish(es|washer)?|vaat(was)?|afwas(sen)?'],
  ['shirt', 'laundry|iron(ing)?|clothes|was doen|wasmachine|strijken'],
  ['sparkle', 'clean(ing)?|tidy|vacuum|mop|declutter|organi[sz]e|schoonmaken|opruimen|stofzuigen|dweilen|poetsen'],
  ['slides', 'pitch|deck|slides?|presentation|presentatie|keynote'],
  ['book', 'study|studying|learn|revise|exam|homework|essay|thesis|lecture|school|chapter|read|studeren|leren|tentamen|toets|huiswerk|lezen'],
  ['money', 'invoices?|pay|tax(es)?|budget|bank|factuur|betalen|belasting|geld|boekhouding|rekening'],
  ['mail', 'e-?mails?|mail(en)?|reply|inbox|newsletter|send|sturen'],
  ['chat', 'text|message|whatsapp|dm|slack|sms|bericht|appen'],
  ['call', 'call|phone|ring|bel|bellen'],
  ['health', 'dentist|doctor|medicine|meds|pills|pharmacy|physio|tandarts|dokter|huisarts|apotheek'],
  ['people', 'meet(ing)?|appointment|interview|lunch with|coffee with|afspraak|vergadering|gesprek'],
  ['sport', 'gym|run(ning)?|walk|workout|training|sport(en)?|yoga|swim|hardlopen|wandelen|zwemmen'],
  ['paw', 'dog|cat|vet|pet|hond|kat|dierenarts'],
  ['food', 'cook|dinner|lunch|breakfast|meal|bake|koken|eten|maaltijd'],
  ['gift', 'gift|present|birthday|cadeau|verjaardag'],
  ['cart', 'buy|shop(ping)?|groceries|order|kopen|boodschappen|bestellen'],
  ['plane', 'flights?|trip|holiday|vacation|passport|travel|vlucht|reis|vakantie|paspoort'],
  ['car', 'car|drive|garage|parking|bike|auto|rijbewijs|fiets(en)?'],
  ['leaf', 'plants?|garden|tuin'],
  ['tool', 'fix|repair|install|assemble|repareren|monteren'],
  ['code', 'code|bug|deploy|api|github|feature|server'],
  ['web', 'site|website|page|web|online|landing|app|google|search'],
  ['box', 'package|parcel|ship|post|return|pakket|retour'],
  ['camera', 'photos?|video|film|foto'],
  ['music', 'music|song|guitar|piano|muziek'],
  ['idea', 'idea|brainstorm|idee'],
  ['chart', 'metrics|numbers|analytics|dashboard|cijfers|investor update'],
  ['doc', 'report|document|proposal|contract|letter|application|cv|resume|verslag|brief|sollicitatie|rapport'],
  ['home', 'house|rent|landlord|huis|huur|verhuurder'],
  ['calendar', 'book|plan|schedule|reserve|boeken|plannen|inplannen'],
].map(([name, words]) => [name, new RegExp(String.raw`(?<!\p{L})(?:${words})(?!\p{L})`, 'iu')]);

export function rememberIcon(id, name) {
  if (!Object.hasOwn(COLOURS, name)) return;
  const all = { ...prefs.get('icons', {}), [id]: name };
  const ids = Object.keys(all);
  for (const old of ids.slice(0, Math.max(0, ids.length - 300))) delete all[old];
  prefs.set('icons', all);
}

export const iconName = (task) => prefs.get('icons', {})[task.id] ?? WORDS.find(([, words]) => words.test(task.title))?.[0] ?? 'pen';

// The round badge: the picture on its colour. `small` is the size inside a pill or a line of text.
export function badge(task, small = false) {
  const name = iconName(task);
  const node = el('span', ['badge', COLOURS[name], small && 'small-badge'].filter(Boolean).join(' '));
  node.setAttribute('aria-hidden', 'true');
  node.append(icon(`i-${name === 'call' ? 'phone' : name}`));
  return node;
}
