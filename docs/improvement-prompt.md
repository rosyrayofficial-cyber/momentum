# Improvement prompt: fix what the lazy users found

Made from six "lazy user" reviews and six expert reviews of version momentum-23. This is the one
prompt that is carried out. Where the experts disagreed, the choice is already made here.

## Rules for this round

- Read `CLAUDE.md`, `docs/BRIEF.md` and `docs/ADD-ON.md` first. They still hold.
- Fix flaws. Don't add features; the list at the end waits for the owner.
- Plain words. Every button says what it does. Keep outlines and the Celestial look.
- All JavaScript stays under 80 KB compressed. No build step. No new libraries.
- Every fix gets a test that would have failed before it. Run design, acceptance and sync tests.
  Say what was not tested on a real phone.

## P0: safety and lost data

1. **Crisis words.** Replace `js/care.js` with the reviewed version (English, Dutch, Chinese;
   a calm message in the language typed; a Call button for the phone's country). Use it everywhere
   words are typed: new task, saved thought, coach, any step (typed or edited), an answer to the
   AI's question, plan, treat. Never save it, never send it, never quote saved text back without
   checking it first. The AI prompts for steps and plans also get the safety instruction.
2. **Editing steps must not wipe them.** The editor shows the whole list the person sees, and
   keeps it when they add, tick or remove one. Undo restores exactly that list, in the same task.
3. **Deleted stays deleted.** An old Undo must not bring back data after "Delete my data",
   "Start over" or "Sign out".
4. **Never claim a deletion that didn't happen.** After signing out, deleting says it only
   removed this phone's copy, and how to delete the account too.

## P1: honest and calm

5. **Ending a session.** Closing the "How did it go?" sheet ends the session; a timer is never
   left running unseen. "End this session?" keeps a way back. After the timer, "I finished this
   step" sits beside "I finished the whole task".
6. **Count only real starts.** A session counts when a step or task got done, or at least a
   minute was spent. No "of 3" target: "1 start today", and the
   ring fills. A streak shows only if it is switched on.
7. **Keep what was chosen.** A smaller step stays on the card after Stop. Writing your own step
   replaces the current one and keeps the rest of the list. "There's more to do" never turns the
   task's name into a step.
8. **Steps that make sense.** No "Do that bit. Do that one too." No "Fill in the rest". A tax
   return is not "send a file". Smaller versions of later steps name a real action. The timer
   label says "timer"; a smaller step starts 2 minutes.
9. **Coach.** Answer feelings, passwords, dates, fear, tiredness and "which first" before
   anything else. Never offer "Make it a task" for a feeling or a question. Don't repeat the same
   reply twice. Say plainly when it can't help.
10. **Less pressure after finishing.** After a task: "Finished. Rest if you like." with
    "I'm done for now" first and "Start the next one" second.
11. **Typing is never lost or ignored.** An unfinished new task is still there when the sheet is
    opened again. An empty field says what to type. The Focus screen's timer choice applies to
    that start only.
12. **Privacy in plain words**, matching what really happens.
13. **Screen and large text.** Steps screen: smaller mountain, no empty bar, current step in view.
    Large text: the step and its buttons stay reachable.

## P2: small things

"Back" from the steps screen returns where you came from; a task that already exists is said so;
"At" only before times in a plan; headings can't be selected by accident; Today's plan doesn't
repeat a title as its step; "Carry on" is "Continue"; "Keep screen awake" is "Keep the screen
on"; "Sync between phones" is "Use on more than one phone".

## Waiting for the owner (not built)

1. An "I didn't start" answer.
2. Tapping a task's name opens its steps.
3. Rename or reorder tasks and steps; a list of finished tasks.
4. Longer Undo.
5. "Make it smaller" on the Focus screen; a "Need help now?" link.
6. Your name or contact as the person who runs the app.
7. One "Use AI" switch.
8. Fold the Extras settings away; hide step text on tasks that aren't on Home.
9. Send the coach's earlier messages to the AI (the brief forbids history).
10. A larger step library (every kind of task, honest minutes per step). It needs the 80 KB
    limit raised.
