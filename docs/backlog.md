# For later

Found by reviewers on 27 December 2026. The owner asked to park these. "Read" means found by reading
the code, not reproduced. Nothing here is fixed yet.

## Likely bugs (all read, not reproduced)
1. Steps "Undo" can overwrite another task's steps (js/substeps.js:12,33).
2. "Undo" after sign out or delete everything writes the old record back (js/store.js:65-76,276).
3. A token refresh in flight at sign out can sign the phone back in (js/cloud.js:63-81).
4. If storage takes over 3 s to open, a running timer is not resumed and pending deletes stay (js/app.js:41-55).
5. A second open copy can erase a session's outcome (js/close.js:67-70).
6. Time worked is lost if the outcome is chosen over an hour after the planned end (js/close.js:48,81).

## First-use problems
- "Do my tax return" gets "Put the item by the door." (the "return" pattern in js/steps.js).
- "About 2 min" sits above "25-minute timer", which makes starting look expensive.
- Two sheets stand between a new user and Start.
- The install notice pushes the card down.
- "I'm frozen" shows four buttons and no Start; a tiny frozen step still gets 25 minutes.
- "You worked for under a minute and then got stuck" reads as blame (js/core.js feedbackLine).
- Week shows "No sessions" for every empty day.
- Task rows have too many buttons.

## Phone and accessibility
- Larger system text makes the next step smaller (css/app.css:267,354). Measured.
- Large text hides the time estimate and timer length (css/app.css:271). Measured.
- Screen reader announcements are likely lost when a sheet is open (js/close.js, js/substeps.js).
- Keep screen awake may not work in home screen apps before iOS 18.4.
- Android Back may skip "End this session?" after reopening mid-session.
- A new version only loads when the app is backgrounded on Now.
- Week's "Add it" button sits high on the screen.

## AI step quality (applied with the step chain)
The stricter instructions and checks are in. Still seen: the AI sometimes guesses details, such as
a US tax form for "Do my taxes".

## From the version 17 critics, not fixed yet

- Focus jumps to the top of the page after saving a task or step, Undo, and removing a step.
- "Step added", "Deleted" and "Dropped" are not read out while a sheet is open.
- Submitting an empty task, step, thought or email shows no message.
- At 200% text the focus step shrinks to 20px.
- Stopping and being stuck can take three sheets.

## From the version 18 critics, not fixed yet

- No "later" or "tomorrow" for a task (see docs/ideas.md, idea 2).
- Tasks > Steps is blank until you add your own; it doesn't list the built-in chain.
- "Add it" opens a second screen; the box could sit on the first one.
- "Save a thought" is off by default; two testers wanted it on.
- Schoolwork steps don't ask which subject or topic (the AI can, when signed in).
