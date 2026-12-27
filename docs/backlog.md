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

## AI step quality (fix ready, not applied)
The prompt's own examples get copied ("After breakfast", "one tax letter"), minutes are almost always 5,
cues are invented (they are never shown), and a step can be the whole task ("Write a polite email").
Fix: new examples that don't match tests/live-ai.cjs; one visible movement, at most 7 words;
minutes 1 to 3; cue only if the person typed it; reject vague openings, whole-job verbs without a
small piece, and a step that repeats the title; retry once asking for a smaller movement.
tests/sync.cjs expects an invented cue to be saved, so update it with the fix.
