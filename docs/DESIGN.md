# Design rules

The look is **Smooth** (2 January 2027, `preview/looks/smooth/`): calm and fluid the way Revolut is,
in white, near-black and dark orange. A dark orange sky on Home, white cards and round buttons; the
talking screen and the timer are light and grow out of the button you tap. Home stays as it is in the
preview.

## In use

- Colours live in [`css/tokens.css`](../css/tokens.css). Nothing else defines one.
- One look. No dark theme: the finished-task card is the only black block. The talking screen was
  black until 2 January 2027 and is light now.
- **Dark orange is for the thing to do next.** Everything you can tap has a visible outline. The
  bottom bar floats as a rounded pill and is only the pill: the screen runs on behind it, and so does
  Undo, which floats just above it (2 January 2027; with very large text the bar takes its own place).
- **Home**, top to bottom: Tell Atlas and the microphone; a short line from Atlas; the step number and
  the next step in large words, with one piece of bar per step; the task (opens it); three round
  actions: Done, Help me, 5 min; Make it smaller and Not now as underlined words; one folded row for
  the rest of today (the next time first, and how many more). Opening it shows up to three other
  tasks, steps done this week and days in a row. On an iPhone 17e everything down to the folded row
  shows without scrolling (a test checks this).
- A screen's scrolling part fades over a finger's width only, never over what is being read.
- **Tasks:** a To do / Done switch, one outlined card per task with its round badge. The task pop-up
  has no Save button: changes are kept when it closes.
- **You:** the week at the top (opens Your week), then the settings.
- Every task has a small round picture that fits it (a plate for washing up, a book for studying).
  Atlas picks it when it writes the list; otherwise the words do (`js/icons.js`). It shows on Home,
  in the timer, on Tasks, in the talking list and on the first visit.
- No doodles, drawings, mascots, adverts or rewards badges.
- **One font everywhere:** Onest. Headlines sit a little closer together; never spread-out capitals.
- Values (spacing, corners, type) come from the token file; `tests/design.cjs` fails otherwise.
- Bottom bar: **Home, Tasks, You**. It hides on the timer, in a help chat, while talking, on Your
  week and on the first visit.
- A finished task is kept under Your week and under Tasks, Done, with its time, steps and last draft.
  Nothing is posted or shared.

## The timer

- The ring empties, the time shows as minutes and seconds, and it is read out in words.
- The time is Atlas's guess for the step (2 to 25 minutes; 5 when there is none), shown on Home as
  "about 10 min". Every next step starts a full ring. A length picked under You wins; "Fit step" is
  the setting to start with. At the end: "Done, or 5 more?".
- Three round buttons and no more: **Pause**, **Done** (the big one, does the step) and **Help me**.
  A whole task is ticked off on Tasks; that ends its timer.
- The arrow at the top puts it away and **it keeps running**: its ring and time stay on the button on
  Home, and a tap brings it back. **Stop** ends it. **Pause** holds the time, also if the app closes.
- The phone's Back does the same as the arrow. Done, Not now and Make it smaller end it for that
  step.

## Stuck, later and behind

- **Make today finite:** the count under "Up today" is out of three, or more only when more is timed,
  due or picked. After three: "That's today. Stop, or pull one forward." Things due a week or more
  ahead wait, unless picked or started.
- **Not now** offers **When?** beside Undo, which opens the time sheet as "When, then?".
- At the smallest step the button reads **Still stuck?** and asks what is in the way: Don't know how
  (help chat), Don't want to (two minutes, then stop), Not today (a time), Not needed (delete, with
  Undo). After a warm-up step: "You're in. Now this one."
- **Fresh start:** once, after three days or more away with three or more due dates gone by: "What
  matters now?", three tasks, and **Clear old dates** with Undo. Reminders and repeats stay.
- Under a draft in the help chat: **Done, next step**, and a quieter Mark task done.
- Never: points, badges, streak-loss warnings or more nudges.

## First visit

- The first page is Home's night sky with Atlas's light and an example that plays itself. Skip is a
  small button, not a sentence.
- Dates and times are read from what is typed there, and two things become two tasks.
- "What's First?" has a picture on each example, and a microphone that works **once** without an
  account (the server also caps it per connection and per day).

## Movement

- The talking screen and the timer open as a circle from the button that was tapped, the light or the
  ring flies out of it, and they fold back the same way (about half a second).
- Nothing moves when the phone asks for less motion.

## Days in a row

A day counts after one done step, a finished task or a five-minute timer. It ends at 03:00. Two
rest days a week (Monday to Sunday) are forgiven. A longer gap starts again without a word. Nothing
ever says a day was missed; the card shows from two days and can be switched off under You.

`tests/design.cjs` checks contrast, that values come from the token file, the one font and the
wording. It runs first in `npm test`.

## Words

Atlas is a helper. Ask what the person wants done; never suggest they are a procrastinator,
lazy, late or behind. Plain words, no exclamation marks.

## Talking and helping

- **Talk:** hands-free. It notices when you stop, answers aloud and listens again until closed. A
  button still ends your turn by hand. Without sign-in or a microphone, you type.
- **Help me with this** (Home and timer): a chat that asks one question if something is missing,
  otherwise writes the thing. Type or talk. It reads aloud only when you talked, never a draft.
  The chat is kept on the phone per task and removed when the task is done or deleted.

## Moments

- **A step done:** one clean orange ring from the Done button or the timer, and the next step
  slides in. It never blocks a tap, and Undo is offered.
- **A task finished:** a full screen with a black card: the task, time, steps and done today, one
  button. Undo afterwards.
- **The finish that closes the day** (nothing left for today, or three done and the rest can wait):
  "That’s your day.", a warm light that blooms once, a longer chord. Once a day.

## Sound

Sound effects start on, music off. The short sounds are Google's own app sounds (Material Design Sound
Resources, CC BY 4.0), one for each moment: a step (and halfway), a finished task, the day's last
task, the timer starting and the timer running out (Stop is silent since release 45). The owner turned down the vibraphone set and the 30
rising ones and asked Claude to pick something fitting that other apps use; Signal uses sounds from
this set. [`tools/chimes.py`](../tools/chimes.py) builds them; credit is under You and in
[`public/sounds/CREDITS.txt`](../public/sounds/CREDITS.txt). No sound picker in the app.
[`preview/sounds/`](../preview/sounds/index.html) plays them beside the ones turned down. The quiet
music is still made by [`tools/sounds.py`](../tools/sounds.py).

## Buzz

On unless switched off ("Buzz when I finish"). Android: one short buzz for a step, two for a task,
three for the one that closes the day. An iPhone gives a web page no way to do that: the buttons that
finish something carry an unseen switch, whose own tick is felt under the finger. It is one light
tick, and a later iOS could take it away. It has not been checked on a real phone.
