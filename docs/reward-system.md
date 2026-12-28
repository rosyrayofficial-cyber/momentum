# The owner's reward system request (27 December 2026)

> Superseded on looks by [DESIGN.md](DESIGN.md) (28 December 2026). The moments per step and per task
> and the sounds remain.

Asked for in their words, below. They added: "just remove dark mode, just pick one style and ace it",
and, with a mock-up picture, "make it feel like this, only the design part it is". Where this clashes
with the brief or the add-on, it is newer and wins.

---

```text
MOMENTUM — CELESTIAL PROGRESSION & REWARD SYSTEM

I want to implement a beautiful, immersive reward and progression system into Momentum.

This is a core feature of the app and should receive exceptional visual attention.

CREATIVE DIRECTION

The inspiration is a Chinese celestial paradise.

Imagine floating mountains, traditional temples, soft ivory clouds, flowing white silk ribbons, champagne-gold light and delicate particles.

The experience should feel magical, peaceful, emotional and incredibly satisfying.

It must NOT look like a childish game or typical gamification system.

FEATURE 1: TASK COMPLETION ANIMATION

Whenever a user completes a task:

1. Animate the task card gently shrinking and fading.
2. Create a small champagne-gold glow.
3. Release subtle floating particles.
4. Animate a beautiful completion ring.
5. Play a delicate original chime sound.
6. Display an encouraging message such as “Beautifully done.”

Animation duration: approximately 1–1.5 seconds.

Make the animation smooth, elegant and premium.

FEATURE 2: CELESTIAL MOUNTAIN PROGRESSION

This is the signature feature of Momentum.

Create a beautiful interactive mountain landscape inspired by traditional Chinese celestial paintings.

The landscape should include:

* Floating mountain peaks.
* Distant traditional Chinese temples.
* Soft white clouds.
* Atmospheric mist.
* Subtle golden sunlight.
* Flowing white silk ribbons.
* Delicate floating particles.

The user’s progress through a goal should be represented by a glowing ribbon travelling upwards along the mountain.

Progress mechanics

* Every completed task advances the user’s position.
* The ribbon should follow a custom curved SVG path.
* Animate the ribbon using SVG stroke-dasharray and stroke-dashoffset.
* Add a subtle golden glow to the ribbon.
* The environment should gradually become brighter as progress increases.
* The temple at the summit represents completion of the goal.

The progress must be connected to actual task completion data, not random animation.

FEATURE 3: GOAL COMPLETION CELEBRATION

When all tasks belonging to a goal are completed:

Create an exceptional full-screen celebration.

Animation sequence:

1. Briefly dim the interface.
2. The white ribbon begins flowing upwards.
3. The ribbon travels towards the mountain summit.
4. Golden particles follow its movement.
5. The clouds gently part.
6. The temple at the summit illuminates.
7. A warm golden light spreads across the landscape.
8. A beautiful celestial sound plays.
9. Display the message:

“You made it.”

“Every small step brought you here.”

Add a button to continue.

The celebration should feel meaningful and rewarding without being excessively flashy.

FEATURE 4: SOUND DESIGN

Create a dedicated sound system.

Include original or properly licensed sound effects:

* task_complete.mp3
* focus_start.mp3
* focus_complete.mp3
* goal_complete.mp3
* milestone.mp3

Sound direction:

* Delicate Chinese-inspired wind chimes.
* Soft glass-like bells.
* Gentle ambient wind.
* Warm resonating tones.
* Subtle traditional flute textures.

The full goal completion sound should have a beautiful layered crescendo.

Allow users to independently enable or disable:

* Sound effects.
* Ambient music.

Respect device mute settings where possible.

FEATURE 5: TECHNICAL IMPLEMENTATION

First inspect the existing codebase and identify the current framework.

Build this as reusable components.

Suggested components:

* TaskCompletionAnimation
* CelestialMountain
* FlowingRibbon
* FloatingParticles
* GoalCompletionCelebration
* MomentumSoundManager

Technical preferences:

* Use Framer Motion if the project already supports it.
* Use SVG for the flowing ribbon and custom animation paths.
* Use CSS for atmospheric gradients and subtle effects.
* Use Lottie or Rive where they materially improve complex animations.
* Keep image assets separate from animation layers.
* Preload important visual assets.
* Optimise animations for mobile performance.
* Avoid unnecessary re-renders.

FEATURE 6: ACCESSIBILITY

* Add a reduced-motion mode.
* Allow users to disable celebrations.
* Keep sounds optional.
* Never block the user’s ability to continue working.
* Ensure text remains readable over artwork.

FINAL REQUIREMENT

Do not create a basic prototype with placeholder animations.

Implement a polished, working experience connected to actual user progress.

The result should feel like a unique premium productivity experience, not a generic task manager.

Prioritise visual quality, animation fluidity and emotional satisfaction.
```
