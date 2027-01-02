# Atlas

A phone helper that gets things done with you. Tell it what needs doing, and it shows one small next step.

- **Home:** one step, with why it's first. Four buttons: **Done**, **Help me**, a short timer and **Not now**.
  **Make it smaller** sits under the step. Below: today's tasks and, from the second day, your days in a row
  (two rest days a week are forgiven). Type to Atlas in the box, or tap the circle and talk. Say a day
  ("by Friday") or a repeat ("every Monday") and it keeps them. Ask "what should I do first?" and it
  answers from your list.
- **Help me:** drafts and plans the task with you. It uses only facts you gave it and puts
  [brackets] where one is missing.
- **Your week** (top right of Home): steps done, time on the timer, what you finished (with the drafts
  Atlas wrote), and **Monday's first thing**.
- **Tasks:** your list, grouped by today, later and no date. The circle ticks one off; tap a task to
  rename it, give it a day, **Do this one**, **Remind me** or **Delete**.
- **You:** reminders, timer length, sounds, days in a row, sign-in and your data.

**Reminders:** say "call mum at 5" (or "herinner me morgen om 9"), or tap a task and use **Remind me**.
On an iPhone they need the Home Screen app, an account, and **Turn on reminders**. Where they can't
arrive, the task says **Noted for**, not **Reminder**. A morning note with today's tasks and the first
small step is optional. At 18:00, if nothing was started, ticked or finished that day, one message gives
that step. Tapping either opens Atlas ready to talk. After three days with no answer both stop until
you're back. The messages are fixed sentences filled in from your list; no AI writes them.

Talking, help with a task and the AI's lists need sign-in and a connection. Without them, type.

If someone types or says words about wanting to die or hurting themselves (English, Dutch or Chinese), the
app makes no task and shows helpline numbers instead. Typed words are checked on the phone and not sent.
It can miss things; it is not a safety tool.

## Put it on your iPhone

You do part A once, then part B on the phone.

### A. Turn on GitHub Pages (this gives the app a web address)

1. Sign in to github.com and open <https://github.com/rosyrayofficial-cyber/momentum/settings/pages>. If that works, go to step 4.
2. Otherwise, open the repository and tap **Settings** in the row of tabs at the top of the repository. On a phone it may be behind the "…" at the end of that row.
3. In the menu, find **Pages** under "Code and automation".
4. Under "Build and deployment", set **Source** to **Deploy from a branch**.
5. Set **Branch** to **main**, leave the folder on **/ (root)**, and press **Save**.
6. Wait about two minutes, then reload the page. The address appears at the top: <https://rosyrayofficial-cyber.github.io/momentum/>.

### B. Install it

1. Open that address in **Safari** on the iPhone.
2. Tap **Share** (a square with an arrow pointing up). If you don't see it, tap the **three dots** first.
3. Scroll down and tap **Add to Home Screen**. If it isn't in the list, tap **More** or **View More**.
4. If you see a switch called **Open as Web App**, leave it on. Tap **Add**.
5. Close Safari and open Atlas from the home screen.

Do this before adding tasks. Safari and the home-screen app keep separate storage, so tasks don't move across.

To find your iOS version: **Settings > General > About > iOS Version**.

## Turn on sync (Supabase)

You do this once. It is free and takes about ten minutes. A computer makes the copying easier.

1. Go to <https://supabase.com>, press **Start your project**, and sign in with GitHub.
2. Press **New project**. Name it `momentum`. Press **Generate a password** and save that password somewhere safe. Pick the region nearest you and the **Free** plan. Press **Create new project** and wait about two minutes.
3. In the left menu, open **SQL Editor**. Open [schema.sql](https://raw.githubusercontent.com/rosyrayofficial-cyber/momentum/main/supabase/schema.sql), select all of it, copy, and paste it into the editor. Press **Run**. If it warns about "destructive operations", that is the lines that let you run it again safely: confirm. You should see **Success**.
4. In the left menu, open **Authentication**, then **Sign In / Providers**, then **Email**. Turn **Confirm email** off and save. Without this, nobody except you could create an account, because Supabase's free email only reaches your own team.
5. Find two values:
   - **Project URL**, like `https://abcdefgh.supabase.co`. Press **Connect** at the top of the project.
   - **Publishable key**, starting `sb_publishable_`. Open **Project Settings**, then **API Keys**.
6. Already done for your project. For a different project, put them between the quotes in `js/config.js`, run `python3 tools/version.py 32` (the next number), and wait two minutes before opening the app.

Both values are safe to publish. **Never** share or commit the **secret** key (`sb_secret_…`) or the **service_role** key.

Then, on the phone: **You** (bottom right) > **Sign in** > type an email and a password > **Create account**. On a second phone, use **Sign in** with the same details.

Good to know:
- **There is no password reset yet.** Save the password.
- You can see every tester's tasks in your Supabase dashboard. Tell them.
- Once your testers have accounts, switch off **Allow new users to sign up** (same **Sign In / Providers** page), so strangers can't use your database.
- A free project can pause after about a week without use. Open the dashboard and press **Restore**.

## Turn on AI first steps

**Your project uses Vercel AI Gateway instead of Groq**, because Groq refused access. The database and function are ready. What's left:

- In Vercel, open **AI Gateway**, then **API Keys**, and create a key. Give it a monthly budget of $1. Vercel also needs a payment card on the account before it answers, even for the free credit.
- In Supabase, open **Edge Functions**, then **Secrets**, and add the key with the name `AI_GATEWAY_API_KEY`. (`AI_PROVIDER` is already set to `vercel`.)

For a different project, do all of them after sync is set up. It takes about ten minutes, easiest on a computer.

1. **Update the database.** In Supabase, open **SQL Editor**, paste all of [schema.sql](https://raw.githubusercontent.com/rosyrayofficial-cyber/momentum/main/supabase/schema.sql) again and press **Run**. It is safe to run twice.
2. **Get a Groq key.** Go to <https://console.groq.com>, sign in, open **API Keys**, press **Create API Key**, name it `momentum` and copy it. You only see it once. Don't paste it into chat, the app or GitHub.
3. **Give the key to Supabase.** In your project, open **Edge Functions**, then **Secrets**. Add the name `GROQ_API_KEY` with your key as the value, and press **Save**.
4. **Create the function.** Open **Edge Functions**, press **Deploy a new function**, then **Via Editor**. Name it exactly `shrink`.
5. Replace the contents of `index.ts` with [this file](https://raw.githubusercontent.com/rosyrayofficial-cyber/momentum/main/supabase/functions/shrink/index.ts).
6. Add a second file named `provider.ts` and paste in [this file](https://raw.githubusercontent.com/rosyrayofficial-cyber/momentum/main/supabase/functions/shrink/provider.ts).
7. Press **Deploy function**. Then open the function's settings and turn **Verify JWT** (it may say "with legacy secret") **off**. The function checks who is signed in itself.
8. Check it: the function's address must end in `/shrink`. In the app, sign in and add the task "Clean the kitchen". The step on Home should change to one about your kitchen.
9. Switch off **Allow new users to sign up** (**Authentication**, **Sign In / Providers**) once your testers have accounts, so strangers can't use up your AI allowance.

If steps never change, or talking says it couldn’t hear, open the function's **Invocations** tab and look at the number on the latest line: **404** means the name isn't `shrink`, **401** means step 7, **503** means the secret or step 1 is missing, **502** means Groq refused (check the key).

Talking also needs the `AI_GATEWAY_API_KEY` secret (Vercel), whichever company makes the steps.

Before real use, look at the data policy and limits of the AI company you use.

Settings you can change later with secrets: `AI_PROVIDER` and `AI_MODEL` (default with Vercel: `anthropic/claude-haiku-5.5`; with Groq: `openai/gpt-oss-20b`). Each person gets at most 150 AI requests a day. A ceiling of 20,000 a day for everyone together only stops a runaway: the real money limit is the budget on your AI key.

## Updating the app

When a new version is published, the app picks it up the next time you bring it to the front while online. **You** shows the version number at the bottom. If it hasn’t changed, close the app fully and open it again.

If you change any file yourself, run `python3 tools/version.py 32` (the next number). It puts the number in `sw.js`, `js/version.js` and every code address. Otherwise phones keep the old copy, or mix old and new.

## Known limits

- **It can't alert you while the phone is locked.** Phones pause web apps in the background. The time is correct as soon as you come back. Push notifications could help later, but delivery is never guaranteed.
- **Without signing in, your tasks are only on this phone.** Deleting the app deletes them. **You** has an export button.
- **Without the AI, first steps come from a fixed list** that looks for English and Dutch words in the title. The steps themselves are in English. That is what you get when signed out or offline.

## Privacy

Without an account, everything stays on the phone, except one recording if you tap the microphone on the
first visit: it is written down and not kept (a scrambled form of your address is held for two days so the
free try can be capped). With an account, tasks sync through Supabase. What you
tell Atlas, a task's name and steps, and what you write in a help chat go to an AI service through Vercel
(the answers come from Anthropic's Claude; recordings are written down by a Mistral model). Atlas doesn't
keep recordings, and help chats stay on the phone. See **You → Your data**.

## The code

Plain HTML, CSS and JavaScript. No build step.

| File | What it does |
| --- | --- |
| `index.html` | All screens, sheets and doodles |
| `css/tokens.css`, `css/app.css` | The look ([rules](docs/DESIGN.md)) |
| `js/intro.js`, `now.js`, `focus.js`, `tasks.js`, `settings.js`, `week.js`, `voice.js`, `capture.js` | One part of the app each |
| `js/days.js`, `js/streak.js`, `js/finish.js` | When a day starts (03:00), days in a row, the "finished?" question |
| `js/core.js`, `js/steps.js`, `js/chain.js`, `js/tasklist.js` | The rules: order, stored first steps, the step chain, splitting a ramble into tasks |
| `js/care.js` | Words that may mean someone is in danger, and where to send them |
| `js/store.js`, `js/db.js`, `js/cloud.js`, `js/sync.js`, `js/account.js` | Saving, signing in, syncing |
| `js/ai.js`, `supabase/functions/shrink/` | AI first steps and talking. `provider.ts` picks the AI company |
| `js/sound.js`, `public/sounds/`, `tools/chimes.py`, `tools/sounds.py` | Sounds and the voice. The short sounds are Google’s Material Design sounds (CC BY 4.0) |
| `sw.js` | Makes the app open with no signal |
| `tests/` | `npm test`, `npm run test:sync`, `npm run test:safari`, `npm run test:ai`, `npm run test:live` |

Font: Onest, under the SIL Open Font License (see `fonts/`).
