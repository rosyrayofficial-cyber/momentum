# Build: "Procrastination Killer" (working name), phone-first

You are building a personal productivity app for phones. It gets one person started on work they already want to do. Most procrastination is not a lack of motivation. The person wants to do the task, can't start it, and usually finishes well once started. This app is for that gap.

## 0. The standard

This is a phone app. Every decision is checked on a phone, held in one hand, in bad light, at a moment when the user is already reluctant. If a flow needs two hands, a keyboard, or a long read, it is wrong. Build the version you would want to open at 7:40 in the morning when you don't want to start.

Read this whole brief before writing any code. Then follow the process in section 15.

## 1. The one problem

Starting is the hard part. The user finishes one task well, then freezes when facing the next one, because they can't see the next step. Every decision must serve this rule:

**At every moment, the user sees exactly one next step. It is small, physical, and obvious, and it is reachable with one thumb.**

Good steps: "Open the document and type the title." "Put the phone in the other room." "Write three bullet points."
Bad steps: "Work on the report." "Prepare the presentation." "Think about the project."

## 2. Who it's for and what platform

- First user: the builder. Then 5 to 10 testers who say they procrastinate, ideally with different patterns.
- Primary platform: a web app installed to the phone's home screen (a PWA). Works in a normal browser tab too, but that is secondary.
- Targets: iPhone on iOS 16.4 or later, and Android on current Chrome and the version before it.
- Portrait only. The builder's own phone is the first test device. Then one iPhone and one Android.
- Design for the "can't start" pattern first. Other patterns (last-minute thrill seeking, anxiety-driven avoidance, indecision) can come later as settings.

## 3. Theory the features must serve

Temporal motivation theory (Steel and König) describes motivation roughly as expectancy times value, divided by impulsiveness times delay. Every feature must name the lever it moves:

- Expectancy ("I can do this"): tiny first steps, visible progress, quick wins.
- Value ("this matters"): link each task to a reason the user wrote.
- Impulsiveness ("I get pulled away"): the park-it list, optional distraction blocking, optional temptation bundling.
- Delay ("the payoff is far away"): short sessions, near-term deadlines, immediate feedback when a session ends.

## 4. Evidence tiers (be honest in the UI copy and the README)

- Strong: implementation intentions ("When [cue], I will [step] in [place]"). A meta-analysis of 94 studies found a medium-to-large effect on goal attainment. This goes in the core flow.
- Moderate: writing down a specific plan for an intrusive thought reduces its pull. Temptation bundling helps, though its gains faded over time in the original study. Both are built in as described below.
- Thin: gamification, colour, sound, vibration, music. Gamification effects are small on average, and most colour and sound claims come from popular articles and small studies. Keep all of these optional, off or low by default, user-controlled, and logged so we can learn whether they help this user.
- Never claim in the UI that a colour, sound, or reward boosts productivity.

## 5. Screens (phone)

Use exactly these screens. Do not add others without asking.

**Now (home).** Opens on the card.
- Top: the date, small. A settings icon in the top corner. Nothing else.
- Centre: one card. The task title in the display serif, then the next step in large type, one line, eight words at most. A small size chip such as "About 3 min".
- Bottom third (thumb zone): a full-width "Start" button in the accent colour. Beneath it, two quiet text buttons: "I'm frozen" on the left and "Not this one" on the right.
- Bottom bar: "Now", "Tasks", "Week". Thumb-reachable on both phone sizes.
- Empty state: "Nothing on the card. Add one thing you've been avoiding." with an "Add" button.

**Focus (full screen).** Opened by Start.
- The step text sits in the top third, read-only.
- A thin ring at centre shows time remaining. No big numbers. Show the remaining minutes as small text under the ring.
- Bottom left: "Park it" (opens the park sheet). Bottom right: "Done for now" (opens the close sheet).
- No bottom bar. The screen stays awake if the user allows it.
- The back gesture or button during focus opens "End this session?" and does not end it silently.

**Close sheet.** A bottom sheet, opened by "Done for now" or when the timer ends.
- Title: "How did it go?"
- Three large rows: "Finished", "Some progress", "Got stuck".
- "Got stuck" opens five rows: "I don't know the next step", "It's too big", "I'm not in the mood", "Something interrupted me", "Something else".
- After any choice, show "Next up:" with the next card and its first step, so the user is never left with an empty screen.

**Park sheet.** A bottom sheet with one text field, auto-focused, and a "Park it" button. After saving: "Parked. Back to the task." Parked thoughts appear on the Tasks screen, under "Parked", where each can become a task, be dropped, or stay parked.

**Capture sheet.** One text field, auto-focused. A "Shrink it" toggle, on by default. After shrinking, show the proposed first step in an editable field with "Use this" and "Write my own" buttons. The Save button must stay above the keyboard.

**Tasks.** A plain list. Each row shows the title and its first step. Tapping a row makes it the card on Now. Open tasks and Parked are separate sections. Each row has a visible "Park" button, so nothing relies on swiping.

**Week.** A list of the last seven days with how many sessions finished each day. No charts that create pressure. On Mondays, one prompt: "What's next week's first step?"

**Settings.** Sounds (start, end, both off, with a separate volume setting). Vibration (Android only; on iPhone it reads "Not available on iPhone"). Theme (system, light, dark). Keep screen awake during focus (on by default). Streak (off by default). Reminder time (off by default). Export and delete my data.

## 6. Interaction rules

- Tap targets are at least 48 by 48 CSS pixels, with at least 8 pixels between them.
- Every primary action sits in the bottom 40 percent of the screen.
- No hover states. A pressed state appears within 100 milliseconds of touch.
- Bottom sheets close on a visible close control and on a downward swipe. Every action also has a button, so nothing depends on a gesture.
- Use safe-area insets (env(safe-area-inset-*)) and 100dvh, not 100vh.
- Input text is at least 16 pixels, so iPhone Safari doesn't zoom on focus.
- When the keyboard is open, the primary action stays visible above it (use visualViewport).
- The system back action closes an open sheet first. Only then does it navigate. During a focus session it asks before ending.
- Disable pull-to-refresh on Now (overscroll-behavior: contain).
- Optimistic UI: the card changes at once, and the save happens in the background.
- Errors are rare and quiet: one small line near the bottom of the card, never a modal.

## 7. Phone engineering rules (non-negotiable)

- Timer: store an end timestamp and compute the remaining time from the current time on every tick. Never count intervals, because background tabs throttle them. On return to the foreground, recompute and redraw the ring.
- Screen wake lock: request it when a focus session starts, re-request it when the app returns to the foreground, and fall back silently if it is denied or unsupported. Show a one-line hint in Settings, once.
- Finish alert: show it visually first. A sound plays only if the audio was unlocked by the user's first tap on Start. The iPhone ringer switch may silence web audio, so never depend on sound.
- Vibration: feature-detect navigator.vibrate and use it on Android only. Never make the app depend on it.
- Notifications: ask for permission only after a user tap, and explain why first. On iPhone, notifications work only from the home-screen app. Reminders are best-effort, so the in-app reminder must also work whenever the app is opened. Never claim guaranteed delivery.
- iPhone install guidance: iOS has no install prompt API. Show a one-time dismissible card with the steps (Share, then Add to Home Screen). Don't show it more than once a week.
- Android: use the install prompt when the browser offers it, after the user has finished a session.
- Offline first: the service worker caches the app shell. Capture, park, "I'm frozen", and the stored template steps work with no signal. Writes go to IndexedDB and sync when online. Conflicts: last write wins per field, using device timestamps.
- Storage: IndexedDB for tasks and sessions. localStorage only for small preferences.
- Low battery mode and airplane mode must not break the timer.

## 8. Sound, vibration, and colour: three channels

Every important event has a visual signal, which is always shown. Sound and vibration are added only when the user has enabled them. The events are: session start, session end, card finished, and "I'm frozen" used.

- Sound: one short, soft start chime, and one end chime made of two notes. Nothing else makes a sound. Defaults are low volume, with both on. The user can turn off each one.
- Vibration: Android only, one short pulse at start and end, never repeated.
- Colour: two themes, light and dark. Both are deliberate (not tinted black, not default greys). Colour is never the only signal, so every status also has text or shape. The themes must pass WCAG AA contrast.
- Motion: sheets slide in over 200 to 250 milliseconds with an ease-out curve. Nothing animates on load. Reduced motion removes all sliding and uses a simple fade or nothing.

## 9. Visual direction (phone)

The user will delete anything that looks like the default AI style. Avoid all of the following: cream background with terracotta or clay accent; near-black background with acid green or vermilion accent; a grid of identical rounded cards with soft grey shadows; gradient washes; all-caps eyebrow labels; "A · B · C" meta lines; "WORD — fragment" labels; "→" on buttons or links; numbered 01/02/03 markers unless the content really is a sequence; purple; the generic Inter-only look; fade-and-slide-up animation on every section; rounded boxes around everything.

Use this direction, and challenge it if you find something better:

**"A single index card on a quiet desk."**
- The card is the page, not a box on a page. A flat sheet with a single hairline edge, no shadow, and a slightly warmer tone than the background.
- Background: a cool off-white in light mode, a cool graphite in dark mode. Text is a near-black in light mode and a soft off-white in dark mode. Neither is pure black or pure white.
- One accent colour, used only for the Start button and the ring's fill. Pick a warm, specific tone (for example a deep signal orange or a marigold), and check it against both backgrounds.
- Type: one display serif for the task title (28 to 34 pixels), one plain grotesque for everything else (16 to 17 pixels for body). Set a clear type scale, and respect the user's Dynamic Type setting up to 200 percent without breaking the layout.
- Structure: no decorative borders. Use space and type weight to separate things.
- The "I'm frozen" and "Not this one" buttons are quiet text actions. Never make them loud or red.
- The one memorable element is the card. Spend your boldness there and keep everything else disciplined.

Before writing code, produce a short design plan:
1. Two or three distinct directions. Each has 4 to 6 named hex colours (light and dark), the type pairing, and an ASCII wireframe of the Now screen at phone size.
2. Review each against the banned list above and against this brief. Say what you changed and why.
3. Pick one, and explain in two sentences why it fits this app.

## 10. Copy (use these strings or better ones that match the tone)

- Empty Now: "Nothing on the card. Add one thing you've been avoiding."
- Start: "Start"
- I'm frozen: "Try this instead: stand up and open the laptop." Buttons: "Use this" and "Write my own". Repeat taps cycle through the template steps. After the last one: "That's the smallest one. Try it now."
- Not this one: "Swapped. Nothing lost."
- Session end: "Session done. 25 minutes." No praise words, no emoji.
- After finishing: "Done. Next up:"
- Park: "Parked. Back to the task."
- Save failure: "Couldn't save. It's on this phone and will sync when you're online."
- Streak restart (only if the streak is on): "Starting again today is enough." Never use loss copy.

Sentence case. Plain verbs. Active voice. Buttons name the action.

## 11. Technical requirements

- Frontend: static files for GitHub Pages. Plain HTML, CSS, and JavaScript, or a small framework if the builder agrees. Keep it readable.
- PWA: a web app manifest (standalone, portrait, theme colours for both themes, icons at 192 and 512 pixels, a maskable 512 icon, and an apple-touch-icon at 180 pixels). A service worker that caches the shell and uses network-first for data.
- Backend: Supabase for Postgres, authentication, and row-level security. Each user can read and write only their own rows.
- AI: never call a provider from the browser. Every AI request goes through a Supabase Edge Function, so the API key never reaches the public repo or the phone.
- Provider: one small module behind the function. The default is Groq with a small, fast model. Make the provider and model configurable. Anthropic and Gemini must be easy to swap in later. Check the provider's current limits and data policy on its console before release, because the free tier changes.
- Rate limits: handle 429 and network errors quietly. When AI is unavailable, fall back to manual entry with a plain message. Never block capture on the AI. "I'm frozen" must work with no AI at all, using stored template steps.
- AI output must be JSON, validated on the server. Reject and fall back on malformed output.
- The AI's job is narrow: given a task title, optional notes, and an optional deadline, return a first step, a size estimate, and an optional cue. The first step is under 8 words, starts with a verb, is physical or concrete, and takes under 5 minutes. If the task is too vague to shrink, return one short clarifying question instead.
- Send only the task text needed for the request. Never send other tasks, account details, or history.
- Tell the user in the app, in plain words, where their text goes and how to delete their data.
- Performance budgets: initial JavaScript under 80 KB compressed. First contentful paint under 1.5 seconds on a mid-range Android phone on 4G. Lighthouse mobile performance at 90 or above, with 95 as the target.

## 12. Data model (starting point)

- tasks: id, user_id, title, notes, deadline, priority, status (open, active, done, parked), first_step, size_estimate, cue, if_then_plan, frozen_count, created_at, updated_at, device_id
- sessions: id, user_id, task_id, started_at, ended_at, planned_minutes, actual_minutes, outcome (finished, progressed, stuck, interrupted), stuck_reason, cue_used, sound_on, vibration_on, theme, streak_setting, time_of_day, parked_count, device_type
- parked_thoughts: id, user_id, session_id, text, created_at, resolved_as (task, dropped, pending)
- daily_summary: user_id, date, sessions_completed, minutes_focused
- ai_requests: id, user_id, kind, provider, model, latency_ms, status (no task text)

Log the cue, sound, vibration, theme, and streak settings on every session, and log device type, so we can later see what works for whom.

## 13. Accessibility

- VoiceOver and TalkBack labels on every control. Focus order follows the visual order.
- A live region announces the start and end of focus sessions.
- Text scales to 200 percent without clipping.
- Contrast at WCAG AA or better in both themes.
- Reduced motion fully respected.
- Sound and vibration can be turned off, and nothing depends on them.
- No information is conveyed by colour alone.

## 14. Acceptance tests: imagine it working, then prove it

Walk through these scenarios on a real phone before calling a milestone done. If you can't run a real phone, say which tests were not run.

1. 7:40 cold start from the home-screen icon. The card appears within 1.5 seconds with its last state. No spinner stays on screen for more than 300 milliseconds.
2. One-handed use on a 6.1-inch iPhone and a 6.7-inch Android. Every primary action is reachable with the right thumb.
3. Start on a train with no signal. Park three thoughts, finish the session, and close it. Everything works offline and syncs later.
4. The phone locks at minute 12 of a 25-minute session. On unlock, the ring shows the correct 13 minutes remaining. The finish alert appears if permitted. No time is double-counted.
5. A phone call at minute 8. The session continues by timestamp. The close sheet offers "Got stuck: something interrupted me."
6. Tap "I'm frozen" four times in a row. Each tap changes the step until the last one, then the copy in section 10 appears.
7. Open the keyboard on Capture. The Save button stays visible.
8. Largest text size. The card doesn't overflow, and buttons reflow without overlapping.
9. VoiceOver reads the step, then Start, in that order.
10. Reduced motion on. No sliding animations.
11. Dark mode. Contrast passes AA on every text and control.
12. Airplane mode and low-power mode. The timer stays correct.
13. Back gesture during a focus session. The app asks before ending.
14. Two devices. An edit on one appears on the other within 10 seconds. A conflict resolves by the rule in section 7.
15. First install on iPhone. The one-time guide appears once. On Android, the install prompt appears only after a finished session.

## 15. Process

Work in this order and stop at each checkpoint:

1. Ask me up to five clarifying questions, in plain text. Wait for my answers before writing code. Good questions include: the name, the default AI provider, whether I want a build step, which phone I'll test on first, and which milestone to start.
2. Produce: the design plan from section 9, the data model with any changes you recommend, the milestone plan, and a list of the acceptance tests each milestone must pass.
3. Build milestone 1 only: local-only capture, shrink (with manual fallback), the "I'm frozen" action with template steps, the Now screen, Focus, the close sheet, park, offline storage, and the timer by timestamp. No accounts yet. Stop and show me how to install it on my phone.
4. Milestone 2: Supabase authentication and sync, with row-level security tested for cross-user access.
5. Milestone 3: AI shrinking through the Edge Function, with validation, fallbacks, and error handling.
6. Milestone 4: the optional features (sounds, vibration on Android, themes, streak, reminders), all off by default.
7. Milestone 5: the Week screen, the Monday prompt, and the personal review page, with honest wording.

After each milestone, report two lists: the acceptance tests that passed on a real device, and the ones that were not run. Never mark a test as passed unless you ran it.

For every setup step (creating the Supabase project, setting environment variables, deploying the Edge Function, enabling GitHub Pages, installing the app on a phone), write the steps as if I've never done it before, because I haven't.

Keep the code readable. Don't add features outside this brief without asking. When unsure, choose the simpler option and say what you chose.