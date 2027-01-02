# Atlas

A phone-first web app (called Momentum until 29 December 2026): **Atlas**, one AI persona that helps
ambitious people get things done and reminds them of their tasks. One rule: at every moment the user
sees one next step, small and physical, reachable with one thumb. The repository, the web address and
the names of the data stored on phones still say `momentum`; renaming those would lose people's tasks.

## The goal (owner, 29 December 2026): every change must serve it

An AI productivity buddy for ambitious people who want to get things done: it uses every tool it has to
get the person's task finished. Marketed on X. Sold as a monthly subscription. No free tier and no free trial: people pay before they
use it (the owner pointed to the Socialite app as the kind of thing they mean).

Before building anything, ask: does it help someone finish a task, or help them pay for and keep
using that? If neither, don't build it. This wins over everything below where they clash.

**Ask the owner before every design or product choice.** Offer options and wait for the answer.
(Unless the owner says not to ask for now: then make small choices and list them afterwards.)

The brief is `docs/BRIEF.md`, the add-on is `docs/ADD-ON.md` and wins over the brief. The owner's
feedback below wins over both. Choices already approved are at the end of `docs/plan.md`.
Stop after each part of the add-on so the owner can try it on a phone.

## Owner's feedback from testing on a phone (overrides the original brief)

- Everything you can tap has a visible outline. Items and sections are clearly separated.
  Don't rely on space alone, even though the brief asked for no borders.
  One exception the owner asked for (2 January 2027): the small X on the talking list is just an X,
  with no circle round it. Also (2 January 2027): what shouldn't pull the eye (Skip on the first
  screens) is underlined words, not a button.
- Label things in plain words ("Task", "Next step") and say what a button does. No "Park" wording.
- "Bare bones" was a complaint. New screens need visible structure.

## Owner's later choices

- **Look** (29 December 2026): white, black, dark orange; no doodles or drawings (first called
  Daylight, replaced on 2 January 2027 by the look below). Rules in `docs/DESIGN.md`.
- **Helper, not judge.** Never make anyone feel like a procrastinator. Simple and clear.
- **Atlas is the app** (29 December 2026): Atlas speaks on Home above the next step, with a "Tell
  Atlas" box and a microphone on Home and Tasks (at the top since the 2 January 2027 look). Bottom bar: Home, Tasks, You.
  No date, no Focus tab, no coach screen, plan, badges or "how did it go?" questions.
- **Atlas's character:** the straight talker: very brief and direct, like a chief of staff ("Open a
  new email." "Done. Next one." "Write one line. Fix it later."). No small talk, never shaming.
- **Icon:** Atlas's face, the glowing orange circle on black. No eyes, no mascot.
- **Reminders:** at the times the person says ("call mum at 5") or picks with **Remind me** on a task;
  an optional morning message, off unless picked, offered with **Skip** when reminders are switched on;
  since release 44 (2 January 2027, the owner asked for "kind of like Duolingo" and left the how to
  Claude) one message at 18:00 about a task still open when nothing was started, ticked or finished that
  day, silent after three with no answer. It replaced the 15:00 nudge. Reminders are offered once,
  after the first finished task. Task names show on the lock screen (can be switched off).
  Since release 48 (the owner asked for Atlas to be "like your secretary"; the how was left to Claude):
  the morning note says what is on today; tapping the morning, 18:00 or Monday message opens Atlas
  listening; after three days with no answer the morning note stops too; and a time that can't ring
  says so instead of calling itself a reminder.
- **Log, no sharing:** finished tasks are kept with time and steps; nothing to post or share.
- **Talking:** hands-free, a light screen with a soft orange light (was black until 2 January 2027); a button still ends a turn. Say your
  tasks to it, or talk inside a help chat.
- **Help me with this:** a chat that does the task with you. It asks one question first, on Home and
  the timer, type or talk, reads aloud only when you talked, sends straight away, one chat per task
  (removed when the task is done or deleted).
- **Paywall:** pay right after onboarding, no free tier or trial. Not built; price not chosen.
- **First visit:** a short onboarding with one real task.
- The step chain ("Done, next step") was approved, with a small moment per step, a celebration per
  task and sounds (`docs/reward-system.md`; its mountain art went with "Celestial").
- One look only. No dark theme (black is only the finished card).
- **Review fixes** (31 December 2026, table at the end of `docs/plan.md`): Revolut's layout and motion
  (light grey page, white cards, thin grey outlines, round buttons); a gentle streak with two
  forgiven rest days a week and no loss messages; no sharing; built for everybody, founders first;
  new messages (timer finished, check back, one Monday message after 3 quiet days); big drafts ask up
  to three things first; €7.99 a month or €59 a year, nothing charged yet; promise: "I only look at
  your tasks if you ask me to fix a problem".
- **Looks first** (1 January 2027): build how the finished app looks (`preview/`, example content,
  nothing connected). Safety checks, security, privacy and server work are parked until the owner says.
- **Chosen on 1 January 2027:** one real AI draft before paying; the yearly plan selected by default;
  after cancelling, people can still read and export their tasks; sign-in with email and password only.
  A money-back promise is not decided: don't show one. The new Home card and task cards are approved.
- **Requests become briefs** (31 December 2026): turn each thing the owner says into a written brief,
  like one for a sub-agent (goal, what to build, rules, done when), show it to them, then build from it.
- **Colleagues, not orders** (1 January 2027): work with the owner like a colleague. Give your honest
  opinion, show rough versions early, and ask what they think while you keep working. They bring the
  taste; Claude builds.
- **No generic AI look** (1 and 2 January 2027): the owner rejected the first design and then all three
  new looks (poster, instrument, map) as still looking AI-made, the fonts most of all. Never use the
  fonts Claude usually picks: Inter, Roboto, Arial, system fonts, Space Grotesk, IBM Plex, JetBrains
  Mono, Fira Code, Bricolage Grotesque, Fraunces, Playfair Display, Satoshi, Clash Display, Newsreader,
  Instrument Serif, DM Sans, Manrope, Outfit, Geist, Sora, Syne, Plus Jakarta Sans. Also avoid cream
  paper with terracotta, monospace labels, tracked capitals and middle dots. Asked for instead: smooth,
  like Revolut. Looking things up,
  using a sub-agent and using free fonts are all welcome for design work.
- **The look is chosen** (2 January 2027): `preview/looks/smooth/` (Onest). "It really looks
  beautiful", keep it. The talking screen went from black to
  all brown to half and half before the owner picked the light one ("the white one still looks the
  best"). Talking and the timer are light and grow out of the button you tap; Home stays exactly as it
  is. In the real app since release 39 (2 January 2027); rules in `docs/DESIGN.md`. Later that day,
  with a list on it, Home felt too full: since release 46 it shows less at once (same look). Since
  release 46 too, the owner asked for the bottom bar to be only its pill, the screen behind it.
- **Chinese** (2 January 2027, the owner asked): the app can be switched under You. The code stays in
  English; `js/zh.js` lays Chinese over the page. A new sentence on screen needs its Chinese there, and a
  new built-in step in `js/zh-steps.js` (a test checks the steps). Reminder messages are still English.
- **"Hey Atlas"** (2 January 2027, the owner asked): a switch under You, off at first. While Atlas is
  open on Home, Tasks or You, the browser's speech recognition waits for the two words, then the
  talking screen opens listening. A closed app can't hear. Untested on a real iPhone, where it may only
  work in Safari.
- **Less on Home** (2 January 2027, the owner asked): once a step is done that day, Atlas says nothing
  above the step; "Make it smaller" and "Not now" are two soft pills, not underlined words; the week
  counts tasks finished, never steps.
- **From Tiimo** (2 January 2027, the owner liked both): each step shows Atlas's guess ("about 2
  min"); the timer fits the step and its ring stays on Home. No full day view. The ring on Home (with
  pause) is in the real app, and since release 43 so are the guesses and the timer that fits them.
- With every change, give the owner the app link: <https://rosyrayofficial-cyber.github.io/momentum/>.
- Bugs and flaws found by review are parked in `docs/backlog.md` until the owner asks.

## Claude's own input, kept as a guideline

The owner asked for this on 31 December 2026: follow it where possible. It guides how the owner's
choices are built; it doesn't replace them.

- Atlas should feel calm, honest and useful: a sharp friend who picks the right task, not something
  that nags people to keep opening it.
- Never make up facts about the person: no numbers, dates, deadlines, names or results they didn't
  give.
- People come back every day to what really helps them. When a hook and real help pull apart, choose
  the help. No guilt, no fake urgency.

## Working here

- Server: Supabase functions `shrink` (all AI) and `remind` (web push, run each minute by
  `supabase/reminders-cron.sql`). The VAPID keys and `REMIND_SECRET` are secrets there, never in the
  repository; only the public VAPID key is in `js/config.js`. Run `supabase/schema.sql` before
  publishing an app change that needs it. New tables need their own `grant` to `service_role`.

- Commit straight to `main`.
- Whenever an app file changes: `python3 tools/version.py N` (the next number), and list new files in
  `sw.js`. It numbers every code and style address; without that an iPhone can show an empty page.
- `docs/review-fixes.md` lists every problem from the 31 December review and where each stands.
  Keep it true.
- `npm test`, `npm run test:sync` (needs Postgres and PostgREST), and `npm run test:safari` before
  publishing (needs `webkit2gtk-driver` and `xvfb`): updating is only safe if this passes.
- Never say a test passed on a real phone unless the owner ran it.
