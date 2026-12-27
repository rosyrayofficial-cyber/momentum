# Momentum

A phone app for people who want to do the task but can't start it. It shows one card with one small next step. *Less overwhelm. More momentum.*

Five tabs:

- **Home:** a greeting, today's ring, one next step with **Start focusing**, today's plan and a way to the coach.
- **Tasks:** everything you've added, parked thoughts and tasks you set aside. **More** holds the steps, set aside and delete.
- **Focus:** pick 5, 10 or 25 minutes and start.
- **Insights:** this week's focus minutes, sessions, finished tasks, your day streak, badges and what seems to work for you.
- **Profile:** sign in to sync, sound and motion, export, delete.

Each finished step moves a golden ribbon further up a painted mountain, with a small chime. Finishing a
whole task is celebrated at the temple on top. Both can be switched off.

Adding a task breaks it into small steps. It works fully on the phone, syncs between phones when you sign in, and uses AI for steps and coaching once that is set up.

If someone types words about wanting to die or hurting themselves (English, Dutch or Chinese), the app
makes no task and sends nothing. It shows helpline numbers instead. It can miss things; it is not a
safety tool.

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
5. Close Safari and open Momentum from the home screen.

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
6. Already done for your project. For a different project, put them between the quotes in `js/config.js`, raise the number in both `sw.js` and `js/version.js`, and wait two minutes before opening the app.

Both values are safe to publish. **Never** share or commit the **secret** key (`sb_secret_…`) or the **service_role** key.

Then, on the phone: **Profile** (bottom right) > **Sign in** > type an email and a password > **Create account**. On a second phone, use **Sign in** with the same details.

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
8. Check it: the function's address must end in `/shrink`. In the app, sign in and add the task "Clean the kitchen" with **Suggest a first step** on. After a moment you should see a box saying **AI suggests**.
9. Switch off **Allow new users to sign up** (**Authentication**, **Sign In / Providers**) once your testers have accounts, so strangers can't use up your AI allowance.

If you see "No AI suggestion this time", open the function's **Invocations** tab and look at the number on the latest line: **404** means the name isn't `shrink`, **401** means step 7, **503** means the secret or step 1 is missing, **502** means Groq refused (check the key).

Before real use, look at the data policy and your free limits on the Groq console. You can switch on **Zero Data Retention** under **Data Controls** there.

Settings you can change later with secrets: `AI_PROVIDER` and `AI_MODEL` (default `openai/gpt-oss-20b`). Each person gets at most 50 suggestions a day, and 500 for everyone together.

## Updating the app

When a new version is published, the app picks it up the next time you bring it to the front while online. **Profile** shows the version number at the bottom. If it hasn’t changed, close the app fully and open it again.

If you change any file yourself, also raise the number in `sw.js` and `js/version.js`. Otherwise phones keep the old copy.

## Known limits

- **It can't alert you while the phone is locked.** Phones pause web apps in the background. The time is correct as soon as you come back. Push notifications could help later, but delivery is never guaranteed.
- **Without signing in, your tasks are only on this phone.** Deleting the app deletes them. Profile has an export button.
- **Without the AI, first steps come from a fixed list** that looks for English and Dutch words in the title. The steps themselves are in English. That is what you get when signed out or offline.

## What the evidence says

- **Strong:** “When X, I will do Y in place Z” plans. A meta-analysis of 94 studies found a medium-to-large effect on reaching goals. The app can ask for one when you add a task (**Profile** → **Ask when I’ll do a new task**).
- **Moderate:** writing down an intrusive thought with a specific plan reduces its pull. "Save a thought" is based on this, but it only saves the thought, so expect less.
- **Thin:** sounds, colours, animations, badges and streaks. Sound effects start on (one switch turns them off); background music and streaks start off. Insights shows what has gone with progress in your own record, which is not proof.

## The code

Plain HTML, CSS and JavaScript. No build step.

| File | What it does |
| --- | --- |
| `index.html` | All screens and sheets |
| `css/app.css` | The look |
| `js/substeps.js` | Steps within a task, and the thing you enjoy that goes with it |
| `js/week.js`, `js/records.js` | The Insights screen, the streak and the badges, counted from your sessions |
| `js/breakdown.js`, `js/ready.js`, `js/coach.js` | The steps of a task, the Focus tab and the coach |
| `public/images/`, `public/sounds/`, `tools/` | The paintings, icons and sounds, and the scripts that make them ([artwork](docs/artwork.md)) |
| `css/tokens.css` | Every colour, spacing step and type size ([why](docs/DESIGN.md)) |
| `js/core.js` | The rules: which task is next, step checks, feedback and status wording |
| `js/undo.js`, `js/plan.js`, `js/stepcheck.js` | Undo, the if-then plan, checking a typed step |
| `js/care.js` | Words that may mean someone is in danger, and where to send them |
| `js/steps.js` | The stored first steps and the "I'm frozen" steps |
| `js/timer.js` | Time, always worked out from timestamps |
| `js/store.js`, `js/db.js` | Tasks and sessions, saved on the phone |
| `js/config.js` | Your Supabase address and publishable key |
| `js/cloud.js`, `js/sync.js`, `js/account.js` | Signing in and syncing |
| `supabase/schema.sql` | The database tables and privacy rules |
| `js/ai.js`, `supabase/functions/shrink/` | AI first steps, plans and coach. `provider.ts` picks the AI company |
| `js/ui.js` | Screens, sheets, back button, keyboard |
| `js/sound.js`, `js/habits.js` | Sounds and vibration, streak and reminder |
| `js/mountain.js`, `js/ribbon.js`, `js/route.js` | The mountain and the ribbon that climbs it |
| `js/completion.js`, `js/celebration.js`, `js/particles.js` | A finished step, a finished task, the sparks |
| `js/now.js`, `focus.js`, `close.js`, `capture.js`, `stepsheet.js`, `tasks.js`, `settings.js`, `install.js` | One part of the app each |
| `sw.js` | Makes the app open with no signal |
| `tests/acceptance.cjs` | Browser tests: `npm install`, then `npm test` |
| `tests/sync.cjs` | Sync and privacy tests: `npm run test:sync` |
| `tests/live-privacy.cjs` | Privacy check on your real project: `npm run test:live` |

More: [plan](docs/plan.md), [design](docs/DESIGN.md), [phone checklist](docs/phone-checklist.md).

Fonts: Cormorant Garamond and Hanken Grotesk, both under the SIL Open Font License (see `fonts/`).
