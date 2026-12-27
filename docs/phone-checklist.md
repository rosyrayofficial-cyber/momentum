# Check on a real phone

None of these have been run on a real phone. The browser tests cover most of the logic, but not how
iOS behaves. Tick what works and write down what doesn't.

**First, get the new version:** open the app, wait about ten seconds, switch to another app and back.
**Profile** should say **Version 23** at the bottom. The home-screen icon stays the old one. Removing
and adding the app again would show the new icon, but it deletes the tasks saved on the phone, so
export or sign in first.

## The new look

- [ ] **Home.** The mountain sits behind the greeting; everything is easy to read, also outdoors.
- [ ] **Start a task** with "Study for my final exams". The temple and ribbon show on its steps.
- [ ] **A step done.** Tap "Done, next step": ring, sparks, chime, "Beautifully done.", then the
      ribbon moves up the little mountain. It should feel smooth, not stuttery.
- [ ] **A task finished.** The ribbon climbs to the temple, the clouds part, "You made it." and
      Continue. Tap the picture halfway: it jumps to the end.
- [ ] **Sounds.** With the silent switch off you hear chimes. With it on you hear nothing.
- [ ] **Music.** Profile → Background music. It plays softly and loops without a click. It stops when
      you switch away.
- [ ] **Reduce motion.** Profile → Reduce motion (or iOS Settings → Accessibility → Motion). Nothing
      moves.
- [ ] **Celebrations off.** Profile → Celebrations. Steps and tasks finish quietly.
- [ ] **Battery.** After ten minutes on Home the phone isn't warm.

## Basics

- [ ] **Cold start.** Open from the home-screen icon. The card appears within 1.5 seconds.
- [ ] **One hand.** Reach Add, Start focusing, Make it smaller, Not this one, Done, next step and Stop
      with your thumb.
- [ ] **No signal.** Airplane mode on. Open the app, start, finish. Turn airplane mode off: changes
      reach the other phone.
- [ ] **Lock screen.** Start, lock, unlock at minute 3 of 5. It says 2 minutes left.
- [ ] **Phone call** during a session. The time is still right after it.
- [ ] **Make it smaller** a few times: smaller steps, then the last line.
- [ ] **Keyboard.** Add a task: the keyboard opens by itself and the save button stays above it.
- [ ] **Largest text.** iOS Settings → Accessibility → Larger Text. Open the app again: nothing
      overlaps.
- [ ] **VoiceOver** reads the step before Start.
- [ ] **Swipe back from the left edge** during a session. It asks "End this session?"
- [ ] **Screen stays on** during a session without touching it.
- [ ] **Undo.** "Not this one", finishing a task and Delete can each be undone in time.
- [ ] **Vibration** (Android only): one short buzz at start and end.

## With an account

- [ ] **Two phones**, one account. A change on one shows on the other within 10 seconds.
- [ ] **AI steps.** Add "Clean the kitchen" while signed in: an AI suggestion appears.
- [ ] **Sign in.** The keyboard doesn't cover the Sign in button.
