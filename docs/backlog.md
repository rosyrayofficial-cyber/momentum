# For later

The version 25 redesign removed several of the screens and files named below (steps editor, close
sheet, Insights). Items about them no longer apply.

## Must be fixed before people pay (found 29 December 2026)

- Deleting an account also deletes its AI usage rows, so someone can reset the daily limit by
  making a new account. The 500-a-day total is shared by everyone (supabase/schema.sql).
- Sign-ups are open, so anyone with the link can use the AI. Don't post the link on X yet.

## Found while building Atlas and reminders (29 December 2026), not fixed

- A help chat on a task finished on another phone loses the message; deleted there, it shows a blank
  title (js/help.js).
- A task deleted on one phone can show as finished on another if the first closes within 10 s (js/store.js).
- The "signed out" note on Tasks goes to Home's hidden note (js/app.js).
- An update that reloads the app wipes half-typed words.
- The timer keeps running for a task finished on another phone (js/focus.js).
- At the daily AI limit the help chat still offers "Try again" (js/help.js).
- Screen readers: the talking screen focuses an empty heading; focus is lost after Undo and the
  celebration; chat messages have no speaker names; some answers are announced twice.
- Reminders don't repeat: "every day at 8" sets one reminder.
- Reminders were never tried on a real iPhone. Apple accepted the connection from the server, not yet a delivery.
- The speech-to-text model (gpt-4o-mini-transcribe) is reported to end 26 February 2027. Check and replace.

## Ideas from the design review, for the owner to decide (29 December 2026)

- On writing tasks, make "Write it with me" the main orange button on Home.
- "I did this step" on Home, without starting a timer.
- Keep finished drafts in the Finished log instead of removing them.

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
- Two sheets stand between a new user and Start.
- The install notice pushes the card down.
- A tiny frozen step still gets a full-length timer.

## Phone and accessibility
- Larger system text makes the next step smaller (css/app.css:267,354). Measured.
- Large text hides the time estimate and timer length (css/app.css:271). Measured.
- Screen reader announcements are likely lost when a sheet is open (js/close.js, js/substeps.js).
- Keep screen awake may not work in home screen apps before iOS 18.4.
- Android Back may skip "End this session?" after reopening mid-session.
- A new version only loads when the app is backgrounded on Now.
- Week's "Add a task" button sits high on the screen.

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
- "Add my own task" opens a second screen; the box could sit on the first one.
- "Save a thought" is off by default; two testers wanted it on.
- Schoolwork steps don't ask which subject or topic (the AI can, when signed in).

## Asked of the owner, waiting (from the version 20 testers)

- There is no way to finish a task without starting the timer. A "Done" choice under "More" would do
  it, but it would be a new feature, so it waits for your yes.
