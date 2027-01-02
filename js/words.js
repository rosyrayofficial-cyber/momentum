// The app is written in English. Another language is laid over the finished page (zh.js), so the
// code never has to think about it. What is chosen under You is read here, before anything is drawn.

// Nothing is imported here: the store needs this file, so this file can't need the store.
function chosen() {
  try { return JSON.parse(localStorage.getItem('momentum.lang')); } catch { return null; }
}
export const lang = chosen() ?? 'en';
export const locale = () => (lang === 'zh' ? 'zh-CN' : 'en-GB');     // for day and month names
export let translated = (text) => text;                              // a sentence on its way to being spoken
export const useWords = (translate) => { translated = translate; };
