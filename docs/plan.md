# Plan

Written alongside milestone 1, for review afterwards.

## Design: three directions

**1. The cut card (chosen).** One index card with a cut corner on a cool desk. Desk `#E4E9EB` / `#23292D`, card `#F8F8F5` / `#353634`, ink `#1C2327` / `#E9EAE6`, soft ink `#505B61` / `#B0B8BA`, hairline `#B9C2C6` / `#596266`, signal orange `#D65E00` / `#F59331`. Besley with Hanken Grotesk.

```
 Sunday 27 December      =o
+-----------------------.
|                        \
|                         |
|  Write the report       |   Besley
|  for biology            |
|                         |
|  Open the document      |   Hanken Grotesk, bold
|  and type the title.    |
|  About 3 min            |
|                         |
| [        Start        ] |   the only orange
| I'm frozen  Not this one|
+-------------------------+
      Now        Tasks
```

**2. The desk drawer.** The card hangs from the top edge with a tab carrying the size. Slate `#DDE3E6` / `#1F262B`, card `#F5F6F2` / `#30363A`, ink `#182026` / `#E6E9E8`, marigold `#C77800` / `#F2B233`. Bitter with Archivo.

```
  .-----------.
 _| About 3 min |___________
|  Write the report         |
|  for biology              |
|  Open the document...     |
|___________________________|

 [          Start          ]
 I'm frozen     Not this one
      Now         Tasks
```

**3. The bare step.** No card at all: the step fills the screen as one huge line. Fog `#E8ECEC` / `#262B2E`, ink `#20272A` / `#EDEEEA`, soft ink `#566064` / `#AEB6B8`, orange `#D65E00` / `#F59331`. Newsreader with Work Sans.

```
 Write the report

 Open the
 document and
 type the title.

 [          Start          ]
 I'm frozen     Not this one
      Now         Tasks
```

**Review.** Direction 2 put the size before the step in reading order, and its marigold needed to go brown to be readable in light mode. Direction 3 looked like any large-type app and lost the card, the one memorable thing. In direction 1, the first dark card was slightly green, so it was warmed. The first orange was only 2.7:1 against the desk, so it was deepened to pass 3:1. The size "chip" became plain text to avoid another rounded box.

**Why direction 1.** A single physical card says "this is the only thing to deal with" without explaining it. The cut corner makes it recognisable while everything else stays quiet.

## Choices made where the brief was open or contradicted itself

| Topic | Choice |
| --- | --- |
| Session length | Always 25 minutes |
| "I'm frozen" step | Temporary. The real first step returns after the session |
| Fourth tap on "I'm frozen" | Shows the last line. A fifth tap starts again |
| Only one card | "Not this one" says "This is the only card right now." because "Swapped" would be untrue |
| Shrink off | The title itself is the step |
| Parked section | Holds parked thoughts and parked tasks |
| Week tab | Hidden until milestone 5, so no tab leads nowhere |
| Settings | Keep screen awake, export and delete now. The rest in milestone 4 |
| Save failure | "Couldn't save on this phone. Try again." The brief's line promises syncing, which doesn't exist yet |
| Sounds | Will be off until turned on. Sections 4, 8 and 15 disagree |

## Data model changes

- `tasks.queue_at` decides the order. The open task with the lowest value is the card, so the "active" status isn't needed.
- `tasks.frozen_step` holds the temporary step.
- `sessions.step` records which step was shown, so you can later see which steps work.
- `field_times` on every record stores when each field last changed. "Last write wins per field" needs it.
- `actual_minutes` is stored to one decimal.
- **To decide in milestone 2:** section 3 links each task to a reason the user wrote, but no screen asks for one and there's no field for it. Suggestion: an optional `why` field.
- **To decide in milestone 2:** `daily_summary` can be worked out from `sessions`. Storing it separately risks the two disagreeing.

## After the first phone test

The owner found it bare and hard to read, and disliked Park. This overrides section 9 of the brief ("no decorative borders").

- Everything you can tap now has an outline. Tasks are separate boxes. Sections have a line.
- The card labels **Task** and **Next step**, with a line between them.
- "Park it" is now **Save a thought**. A task's "Park" is now **Set aside**. The two are listed separately, as **Saved thoughts** and **Set aside**.
- Tasks show **On your card now**, and others have a **Do this one** button.

## Milestone 2 choices

| Topic | Choice |
| --- | --- |
| Sign-in | Email and password. Supabase's free email only reaches the project team, so codes and links wouldn't reach testers |
| Accounts | Optional. The app works without one |
| Sync | Every 5 seconds while open, and right after a change |
| Conflicts | The database keeps the newest change to each field (`merge_fields` in `schema.sql`) |
| Sign out | Removes the copy on that phone |
| Delete my data | Removes the account and its rows. Other phones keep their own copy |
| `daily_summary` | Not stored. Week will work it out from sessions |
| `why` field | Still open |

## Milestone 3 choices

| Topic | Choice |
| --- | --- |
| Model | Groq `openai/gpt-oss-20b`, named by Groq as the replacement for the retired small model |
| Who gets AI | Signed-in people only, so strangers can't spend the key |
| Limit | 50 a day per person, counted from `ai_requests`, which holds no task text |
| Speed | The stored step shows at once. The AI's answer replaces it if you haven't touched it |
| Vague task | One question. Your answer is saved in the task's notes |
| Cue | Saved with the task, not shown yet |

## Which lever each feature moves

- **Expectancy:** the small first step, "I'm frozen", "Got stuck"
- **Impulsiveness:** "Park it", full-screen focus
- **Delay:** 25-minute sessions, the result straight after
- **Value:** nothing yet (see `why` above)

## Milestones and the tests each must pass

| Milestone | Contents | Acceptance tests |
| --- | --- | --- |
| 1 | Capture, shrink, frozen, Now, Focus, close, park, offline, timer | 1 to 13 and 15, without syncing in 3 |
| 2 | Supabase accounts and sync, with row-level security | 14, syncing in 3, cross-user access refused |
| 3 | AI shrinking through an Edge Function | 3 and 6 again with AI on, off and rate-limited |
| 4 | Sounds, vibration, themes, streak, reminders | 4, 10 and 11 again, and nothing depends on sound |
| 5 | Week, the Monday prompt, the review page | 2, 8, 9 and 11 on the new screens |

## Add-on: choices the owner approved

[ADD-ON.md](ADD-ON.md) builds on [BRIEF.md](BRIEF.md). Where they clashed:

| Clash | Choice |
| --- | --- |
| The add-on mentions four layers that the brief doesn't have | Same app. The rules live in `js/core.js`, with no screen or storage |
| Quiet text buttons and "Park" wording | The phone feedback wins: outlines stay, and it's "Save a thought" |
| `docs/DESIGN.md` doesn't exist | Section 2 of the add-on is the design values |
| Only three actions on Now | Settings moved to the bottom bar, the reminder is plain text. The install guide shows only until installed |
| No counters | Removed the "1 task is set aside" line |
| No way to set priority or deadline | Oldest first. "Do this one" and "Resume" raise priority, "Not this one" lowers it |
| "Paused" timer state | There's no pause. The timer says running or ended |
| No way to delete a task | Added. After 10 seconds the words are erased; an empty row stays so other phones hear about it |
| Fixed sizes and large phone text | Sizes apply at the normal setting and grow with the phone's |
| "Pick your sound" | On, off and volume. Still only two chimes |
| Badges and a review page without new screens | Both go on the Week screen |
| "Write it in the pull request" | Work goes straight to `main`, so questions are asked in chat |
| The add-on mentions a strings file | There isn't one. The copy check reads the page and the scripts |
| Section 2 wants quiet text buttons | They keep their outlines, as above |

Levers: the plan (A6) moves delay and impulsiveness. Undo (A5) and the step check (A2) move expectancy.

Built since: the design rules and the section 3 extras that need no database change, each with a
switch in Settings. Choices made along the way:

| Open point | Choice |
| --- | --- |
| "First full week" badge | Seven days with a session, not necessarily in a row, so a gap costs nothing |
| Streak's free skip | One missed day per calendar week |
| The weekly question | On the Week screen only, so Now keeps its three actions |
| "Which conditions go with finished sessions" | Time of day, plan or no plan, sound. Counts only, from 10 sessions on |

Sub-steps and the enjoyable pairing came last, with two new columns (`substeps`, `want`). Both are set from a task's row in Tasks.

## The reward system (27 December 2026)

The owner asked for it ([their words](reward-system.md)). Choices made along the way, not yet
approved:

| Open point | Choice |
| --- | --- |
| The add-on says no ceremonies | The newer request wins; **Profile → Celebrations** turns them off |
| What is a "goal"? | A task you added; its "tasks" are the steps of it |
| Sounds on or off at first? | Effects on (the request's chime), background music off. Anyone who had turned both old sounds off stays silent |
| "Every completed task advances" | Each finished step moves the ribbon by its share of the steps |
| Framer Motion, Lottie, Rive | None: the app has no framework, so CSS and SVG animations |

## Atlas (29 December 2026), approved by the owner

| Question | Choice |
| --- | --- |
| Name | Atlas |
| Icon | The glowing orange circle on black |
| Character | Straight talker: very short and direct |
| First screen | Atlas leads Home |
| Reminders | At set times, plus a morning message and nudges |
| Morning message | Off by default; everyone is offered it and can skip |
| Task names on the lock screen | Shown |
| Nudge | Once, after 2 days untouched, at 15:00 |
| Setting a time by hand | A button on each task |


## Fixing the review (31 December 2026), approved by the owner

The review is a list of 58 problems (`docs/review-fixes.md` tracks each one).

| Question | Choice |
| --- | --- |
| Who it is for | Everybody; examples and marketing speak to founders and side hustlers first |
| Look | Revolut's layout and motion: light grey page, white cards, thin grey outlines, round buttons. White, black, dark orange. No dark theme |
| Daily hook | Whatever has the best evidence of bringing people back. No guilt or fake urgency |
| Paywall | Pay first, as before: no free trial, visitors see examples |
| Streak | Gentle: two rest days a week are forgiven by themselves, no loss messages, can be switched off |
| Sharing | None |
| New messages | Timer finished, check back after sending something, one Monday message after 3 quiet days |
| AI model | Test Claude Haiku 5.5 (same price as the current one) and use whichever does better |
| Big drafts | Ask up to three things in one short message, then write |
| Price (nothing is charged yet) | €7.99 a month or €59 a year |
| Privacy | "I only look at your tasks if you ask me to fix a problem." The owner has to keep that |


## The smooth look (2 January 2027), approved by the owner

| Question | Choice |
| --- | --- |
| Look | `preview/looks/smooth/`: Onest font, dark orange sky on Home, white cards and round buttons |
| Talking screen and timer | Light, growing out of the button that was tapped |
| Home | As in the preview |
| From Tiimo | A step time guess (preview only so far) and the timer ring on Home |
| Putting it in the real app | Yes (release 39) |

## Release 42 (2 January 2027), from the owner's phone

The owner asked for each of these. "Make it wow" and "something simpler" left the how to Claude:

| Asked | Done |
| --- | --- |
| A wow first screen, a smaller "Skip" | Night sky, Atlas's light, an example that plays itself; a small Skip |
| Icons on the examples, a microphone to try once | Done; one try per phone, capped on the server too |
| Smaller time, fewer buttons on the timer | Pause, Done, Help me. "Whole task done" removed: tick it on Tasks |
| Glow behind Close when talking | It fades up to the top edge |
| "Everything is due today" | Changes the whole list, with Undo (English and Dutch) |
| Fitting icons, picked by the AI | One of 31 pictures per task |

## Release 43 (2 January 2027), from a review by a psychologist sub-agent

The owner asked for a psychologist to review how everything works, and for what it said to be built.
All seven ideas were built; the small choices inside them are Claude's:

| Found | Done |
| --- | --- |
| A task without a plan asked "finished?" after one step | It walks the stored steps and is planned once, when signed in (one AI request, title only) |
| The first visit didn't read dates or split two things | It does |
| Nothing asked "when?" as a task was put off | "When?" beside Undo |
| The timer ignored the step, and time ran over into the next one | It fits the step; a full ring each step |
| No way out at the smallest step | "Still stuck?" |
| "Up today" had no end | Counted out of three; then "That's today" |
| Old dates piled up after days away | A fresh start, once |
| Help could only finish the whole task | "Done, next step" under a draft |

## Release 44 (2 January 2027): sounds, buzz, reminders

Asked: the psychologist's ideas where they help without scaring people away (release 43), a buzz and a
nice real sound when something is finished, and reminders "kind of like Duolingo". "Please do implement
that" after a voice call is read as the two ideas mentioned there: examples on an empty Home, and a
small celebration after the day's last task. The small choices are Claude's:

| Choice | Made |
| --- | --- |
| Which sound | Vibraphone, replaced in release 45 by Google’s own sounds |
| Buzz | On unless switched off; on an iPhone only the light tick under the finger |
| The daily reminder | 18:00, only if nothing was done that day; replaces the 15:00 two-day nudge |
| Not scaring people off | No streak threats; after three with no answer, quiet until they're back |
| When reminders are offered | Once, after the first finished task |
| "The day is done" | Nothing left for today, or three done and the rest can wait; once a day |
| Examples on an empty Home | Whenever there is nothing, except after finishing things that day |

## Release 45 (2 January 2027): Google's sounds, say it and it changes, room for the list

Asked: "download someone that's fitting and other apps are already using... you just pick one"; "if I
say something, that could change in the app"; "a little X" instead of Remove; shrink the glow so more
of the list shows and make the empty Home friendlier ("get started with that"). The small choices are
Claude's:

| Choice | Made |
| --- | --- |
| Which sounds | Google Material Design: confirm-up for a step, a hero celebration for a task and a longer one for the day |
| What can be said | "Everything's due today", "the email is due Friday", "the second one is due tomorrow"; only tasks already there change |
| Who reads it | The phone, not the AI: the list is not sent anywhere |
| Seeing the change | Only the cards that changed light up; with no list showing, the changed tasks appear |
| The glow | Moves beside Close once there is a list: four tasks show where two and a half did |
| Empty Home | "Good morning / afternoon / evening." above the question |
| The X | Just an X, no circle (the owner's ask; the one exception to outlines) |
| "Hey Atlas" | An iPhone can't let a web app listen for a name. An address ending in `?talk` opens it already listening; the owner hooks Siri to it with a shortcut |
| From the tester | Stop no longer plays the finish sound; a sideways swipe no longer slides the timer. The other eight are in `docs/backlog.md` |

