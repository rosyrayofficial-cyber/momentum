// Turns a spoken or typed ramble into separate tasks, on the phone itself. Used when
// there's no AI to ask. It splits only where it is fairly sure a new task starts.

export const VERBS = 'answer|ask|book|bring|buy|call|cancel|change|check|clean|clear|cook|do|draft|empty|email|fill|find|finish|fix|fold|get|go|hand|hang|make|mail|message|order|organise|organize|pack|pay|phone|pick|plan|post|practise|practice|prepare|print|read|remind|renew|reply|return|review|revise|send|sort|start|study|submit|take|text|tidy|update|vacuum|wash|water|work|write';
const BREAKS = new RegExp([
  '[\\n;!?。；！？，]+',                                            // Chinese has its own marks
  '\\.(?:\\s+|$)',                                                     // not the dot in "sam@school.nl"
  '(?:,\\s*|\\s+)(?:and\\s+then|and\\s+also|then|also)\\s+',
  `(?:,\\s*(?:and\\s+)?|\\s+and\\s+)(?=(?:${VERBS})\\b)`,
  `,\\s*(?=i\\s+(?:also\\s+)?(?:need|have|want|should|must)\\b)`,
  `\\s+and\\s+(?=i\\s+(?:also\\s+|really\\s+)?(?:need|want|should|must|have\\s+to|have\\s+got\\s+to|got\\s+to|gotta)\\b)`,   // "and I need to…", not "and I have not started"
].join('|'), 'i');
const ABBREVIATION = /\b(dr|mr|mrs|ms|prof|st|vs|etc|approx|dhr|mevr|ing|ir)\.(?=\s+\S)/gi;
const FILLER = /^(?:and|then|also|so|okay|ok|um+|uh+|please|well|maybe|oh|i\s+(?:also\s+|really\s+)?(?:need|have|want|got|should|must)(?:\s+to|\s+have\s+to)?|i(?:'|’)?ve\s+got\s+to|i\s+gotta|i(?:'|’)?ll\s+have\s+to)\b[\s,]*/i;

export function splitTasks(text) {
  const tasks = [];
  // The full stop in "Dr. Smith" or "J. Smith" doesn't end a task.
  const kept = String(text).replace(ABBREVIATION, '$1\u0001');
  for (let part of kept.split(BREAKS)) {
    part = (part ?? '').replaceAll('\u0001', '.').trim();
    for (let before = ''; before !== part;) { before = part; part = part.replace(FILLER, '').trim(); }
    part = part.replace(/[\s,.:]+$/, '').slice(0, 120);
    if (part.length < 2) continue;
    const title = part[0].toUpperCase() + part.slice(1);
    if (!tasks.some((other) => other.toLowerCase() === title.toLowerCase())) tasks.push(title);
  }
  return tasks.slice(0, 10);
}
