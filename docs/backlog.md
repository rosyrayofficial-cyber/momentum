# For later

The version 25 redesign removed several of the screens and files named below (steps editor, close
sheet, Insights). Items about them no longer apply.

## Must be fixed before people pay

- Sign-ups are open, so anyone with the link can use the AI (150 a day each). Don't post the link on X yet.

## Found while building Atlas and reminders (29 December 2026), not fixed

- A help chat on a task finished on another phone loses the message; deleted there, it shows a blank
  title (js/help.js).
- A task deleted on one phone can show as finished on another if the first closes within 10 s (js/store.js).
- Screen readers: the talking screen focuses an empty heading; focus is lost after Undo and the
  celebration; chat messages have no speaker names; some answers are announced twice.
- Reminders were never tried on a real iPhone. Apple accepted the connection from the server, not yet a delivery.

## Ideas from the design review, for the owner to decide (29 December 2026)

- On writing tasks, make "Write it with me" the main orange button on Home.
- "I did this step" on Home, without starting a timer.
- Keep finished drafts in the Finished log instead of removing them.

Found by reviewers on 27 December 2026. The owner asked to park these. "Read" means found by reading
the code, not reproduced. Nothing here is fixed yet.

## Likely bugs
Checked on 1 January 2027: 2, 3 and 4 are fixed (release 37), and the files named in 1, 5 and 6 are gone.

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

## From version 38 (1 January 2027), not fixed yet

- Without the AI, "book the dentist, ship the landing page by Friday" stays one task: "ship" is not
  in the word list in `js/tasklist.js` (checked). The ad uses this sentence.
- "Investor call Wednesday at 15:00" also puts the 15:00 reminder on the preparation task, due the
  day before (reported by the critic, not re-checked).
- Drafts are mostly blanks: the critic counted 9 to 13 for the preview's example.

## From the psychologist review (release 43), not fixed

- Without the AI, date words stay in the title: after "move everything to next week", a task can
  read "… by Friday" beside a new due date.

## From the tester run on version 44 (2 January 2027)

A critical first-time user on a simulated phone, not a real one. Parked until the owner asks.

1. **Bug: a reminder can look set and never arrive.** In a browser tab, "Remind me" shows "Reminder
   today 15:16" though nothing can ring there. Say so on the row, or don't take the time.
2. Help and talking ask for sign-in although the intro says "No account needed". A typed list there
   then offers "Hear it again".
3. "Call the dentist tomorrow" lands on today when signed out: days in plain words are not read.
4. The Home Screen instructions don't say that tasks don't move across until you sign in.
5. Turning reminders on from the Home Screen app can go in a circle; the main button says "Sign in"
   to a newcomer.
6. One small first task is celebrated as "That's your day".
7. "Keep it for later" leaves the task on Home as today's one.
8. With one task, Home's round buttons sit to the left.

