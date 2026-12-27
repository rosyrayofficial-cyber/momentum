# Add-on to docs/BRIEF.md: engine, design, and tricks

Read docs/BRIEF.md first. This add-on builds on it. Everything in the base brief still applies: the phone-first rules, the four-layer architecture, the Supabase and AI contract, the process, and the acceptance tests. Where this add-on conflicts with the base brief, this add-on wins.

## 0. The rule

At every moment, the user sees exactly one next step, small, physical, obvious, and reachable with one thumb. A feature earns its place only if it lowers the cost of starting, lowers the cost of deciding what to do next, or lowers the fear of getting it wrong. If it adds pressure, cut it.

## 1. Engine features (build first, in this order)

A1. One next step on screen.
- Now shows exactly one card: the next task by priority, then deadline, then creation time. The selection rule lives in the core.
- The card shows the title, the step, a size chip, and the if-then plan if one exists.
- Actions on Now: Start, "I'm frozen", "Not this one", and the bottom bar. Nothing else.
- Test: with 20 open tasks, Now shows one card and three actions.

A2. Specific steps and feedback.
- The core validator rejects empty steps and steps over eight words. It warns, without blocking, on vague openers such as "work on", "prepare", "think about", "look into", "deal with", and "handle". The warning offers "Keep it anyway" and "Make it smaller".
- After each session, the close sheet shows one feedback line from fixed templates, never from AI. Example: "You worked for 25 minutes and finished the step." No praise words, no exclamation marks, no emoji.
- Test: every template renders, and every vague-opener warning fires.

A3. Thumb zone and large targets.
- Primary actions sit in the bottom 40 percent of the viewport.
- Targets are at least 44 by 44 points on iPhone and 48 by 48 CSS pixels on the web, with 8 pixels between targets.
- Test: an automated layout check at 390 by 844 and 430 by 932 viewports.

A4. Visible status.
- Now shows one status line: "Saved on this phone", "Synced just now", "Synced 5 min ago", or "Offline. Saved on this phone; will sync later".
- The focus timer always shows its state as text: running, paused, or ended.
- The status comes from the sync adapter. It is never guessed.

A5. Reversible actions.
- "Not this one" shows "Swapped. Undo" for 5 seconds.
- Finishing shows "Done. Undo" for 10 seconds. Undo restores the previous task state and removes the session outcome.
- Deleting is a soft delete with "Deleted. Undo" for 10 seconds, then a purge.
- Test: each undo restores the exact previous state, checked in the core.

A6. If-then plan at capture.
- Save asks: "When will you do the first step?" Three choices: "At a set time", "After something I already do", "In a place", each with a short text field.
- The plan saves as one line and appears on the card in small text. It is optional. Skipping it never blocks saving.

A7. Resume.
- Parked and interrupted tasks appear under "Resume" at the top of Tasks.
- Resume makes the task the card on Now.
- A session ended as "Got stuck: something interrupted me" moves its task to Resume automatically.
- Test: an interrupted session appears under Resume, and Resume starts a new session with the same step.

## 2. Design system

Full values are in docs/DESIGN.md. Use these rules, and check every screen against them.

- Spacing values: 4, 8, 12, 16, 24, 32, and 48 pixels only.
- Type sizes: 14, 16, 20, 28, and 34 pixels only. Two or three per screen at most. Task title: display serif. Body: plain grotesque. Line height 1.5 for body, 1.2 for headings. Weights 400 and 600 only.
- Colour: one nine-step neutral ramp per theme, slightly tinted toward the accent hue. One accent, used only on the Start button and the timer ring. Build the ramp in HSL or OKLCH.
- Contrast: 4.5:1 for text, 3:1 for icons, outlines, and focus rings. Verify with an automated check, and fail the build on violations.
- Depth: no drop shadows. Separate surfaces with space and a hairline border.
- Radii: 0 for the card and sheets, 12 pixels for buttons.
- "I'm frozen" and "Not this one" are quiet text buttons, never loud or red.
- Avoid: cream with terracotta, near-black with acid green, grids of rounded cards with shadows, gradients, all-caps labels, arrow glyphs on buttons, numbered markers without a real sequence, purple, the generic Inter-only look, and fade-and-slide animations on every section.
- Before writing code, produce a design plan with two or three directions, a nine-step ramp in light and dark for each, and an ASCII wireframe of Now. Pick one, and explain it in two sentences.

## 3. Research-backed tricks to add

Each one is specified here. Optional features are off by default.

- Implementation intentions: captured at A6, shown on the card.
- Two-minute start: after 10 minutes on screen with no Start, offer "Try the two-minute version" as one quiet button.
- Park it: during focus, saves a thought to a list without leaving the session. At the end, parked thoughts can become tasks, be dropped, or stay parked.
- I'm frozen: one tap replaces the step with a physical action under 30 seconds, from stored templates. No typing. Logged as a count, never as a failure. After the last template: "That's the smallest one. Try it now."
- Visible sub-steps: a task can have sub-steps the user ticks off. Show remaining steps plainly. Never inflate progress.
- Specific feedback after each session (A2). No points or coins.
- Choice: the user picks their cue, sound, theme, and which badges to show.
- Milestone badges for the user's own achievements only: first finished task, tenth session, first full week.
- Streak (experimental, off by default): counts days with at least one focus session, allows one free skip per week, never uses loss copy. Restart copy: "Starting again today is enough."
- Weekly fresh-start prompt on Mondays, or the user's chosen day: "What's next week's first step?"
- Temptation bundling (optional, off by default): one enjoyable "want" attached to a task, offered only during that task's session.
- Personal review page (milestone 5): shows which conditions go with finished sessions, using the user's own data. Wording: "what seems to work for you," never "proven."
- Reminders at the user's chosen cue time. Off by default.

## 4. Do not build

- Points, coins, leaderboards, comparisons with other users.
- Open-task counters, overdue badges, "N tasks waiting," or any red status.
- Endowed or pre-filled progress.
- Ending ceremonies or animations designed to create a peak.
- Scarcity, urgency, countdowns, social proof, confirmshaming.
- Forced continuity, hard-to-cancel flows, roach-motel patterns.
- Notifications the user didn't schedule. Infinite scroll.
- Unpredictable rewards, loot boxes, random bonuses.
- Open-task anxiety as a mechanism. The Zeigarnik memory effect is unreliable, so only the Resume feature is built.
- The word "dopamine" anywhere in the app, code comments, or README.

If you think something here would help, write the reason in the pull request and wait for my approval.

## 5. Copy additions (strings file)

- Empty Now: "Nothing on the card. Add one thing you've been avoiding."
- I'm frozen: "Try this instead: stand up and open the laptop." Buttons: "Use this", "Write my own".
- Not this one: "Swapped. Undo"
- Done: "Done. Undo". Next: "Next up:"
- Park: "Parked. Back to the task."
- Restart after a broken streak: "Starting again today is enough."
- Style: sentence case, plain verbs, no guilt, no blame, no "failed".

## 6. Added acceptance tests

- A1 through A7, each with the test listed above.
- Design check: every spacing, type, and colour value comes from the token file. Report any value off the scales.
- Contrast check passes in light and dark themes.
- Copy lint passes: no all-caps copy, no exclamation marks, no "failed" or "error" in user-facing text, no "overdue" or "you're behind".
- Layout check (A3) passes at both viewport sizes.
- Do-not-build check: a reviewer confirms no feature from section 4 exists in the code.

## 7. Process for this add-on

1. Confirm you've read docs/BRIEF.md and this add-on. List any conflicts you found, and how you resolved them, then wait for my approval.
2. Build A1 through A7 as milestone 1's engine, with their tests, and report which tests passed and which were not run.
3. Produce the design plan, then implement the design rules.
4. Add the tricks in section 3, one at a time, each behind its switch and tested.
5. Stop after each part for my review on a real phone.

Keep the code readable. Ask before adding anything not listed here.
