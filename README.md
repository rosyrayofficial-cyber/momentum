# Momentum

A phone app for people who want to do the task but can't start it. It shows one card with one small next step.

This is **milestone 3**. It works fully on the phone, syncs between phones when you sign in, and can suggest first steps with AI once you set that up.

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
6. Put them between the quotes in `js/config.js`, and raise `VERSION` in `sw.js`. Or send them to Claude and it will do this.

Both values are safe to publish. **Never** share or commit the **secret** key (`sb_secret_…`) or the **service_role** key.

Then, on the phone: **Settings** (top right) > **Sign in** > type an email and a password > **Create account**. On a second phone, use **Sign in** with the same details.

Good to know:
- **There is no password reset yet.** Save the password.
- You can see every tester's tasks in your Supabase dashboard. Tell them.
- Once your testers have accounts, switch off **Allow new users to sign up** (same **Sign In / Providers** page), so strangers can't use your database.
- A free project can pause after about a week without use. Open the dashboard and press **Restore**.

## Turn on AI first steps

Do this after sync is set up. It takes about ten minutes, easiest on a computer.

1. **Update the database.** In Supabase, open **SQL Editor**, paste all of [schema.sql](https://raw.githubusercontent.com/rosyrayofficial-cyber/momentum/main/supabase/schema.sql) again and press **Run**. It is safe to run twice.
2. **Get a Groq key.** Go to <https://console.groq.com>, sign in, open **API Keys**, press **Create API Key**, name it `momentum` and copy it. You only see it once. Don't paste it into chat, the app or GitHub.
3. **Give the key to Supabase.** In your project, open **Edge Functions**, then **Secrets**. Add the name `GROQ_API_KEY` with your key as the value, and press **Save**.
4. **Create the function.** Open **Edge Functions**, press **Deploy a new function**, then **Via Editor**. Name it exactly `shrink`.
5. Replace the contents of `index.ts` with [this file](https://raw.githubusercontent.com/rosyrayofficial-cyber/momentum/main/supabase/functions/shrink/index.ts).
6. Add a second file named `provider.ts` and paste in [this file](https://raw.githubusercontent.com/rosyrayofficial-cyber/momentum/main/supabase/functions/shrink/provider.ts).
7. Press **Deploy function**. Leave **Verify JWT** on.
8. Check it: in the app, sign in, add a task with **Shrink it** on. You should see "Suggested by AI".

Before real use, look at the data policy and your free limits on the Groq console. You can switch on **Zero Data Retention** under **Data Controls** there.

Settings you can change later with secrets: `AI_PROVIDER` and `AI_MODEL` (default `openai/gpt-oss-20b`). Each person gets at most 50 suggestions a day.

## Updating the app

When a new version is published, open the app once while online, close it fully, then open it again.

If you change any file yourself, also raise `VERSION` at the top of `sw.js`. Otherwise phones keep the old copy.

## Known limits

- **It can't alert you while the phone is locked.** Phones pause web apps in the background. The time is correct as soon as you come back. Push notifications could help later, but delivery is never guaranteed.
- **Without signing in, your tasks are only on this phone.** Deleting the app deletes them. Settings has an export button.
- **Without the AI, first steps come from a fixed list** that looks for English words in the title. That is what you get when signed out or offline.

## What the evidence says

- **Strong:** "When X, I will do Y in place Z" plans. A meta-analysis of 94 studies found a medium-to-large effect on reaching goals. The data model has room for these. The app doesn't use them yet.
- **Moderate:** writing down an intrusive thought with a specific plan reduces its pull. "Save a thought" is based on this, but it only saves the thought, so expect less.
- **Thin:** sounds, colours, rewards and streaks. None are in this version. Later they'll be optional and logged, so you can see whether they help *you*.

## The code

Plain HTML, CSS and JavaScript. No build step.

| File | What it does |
| --- | --- |
| `index.html` | All screens and sheets |
| `css/app.css` | The look. Colours are at the top |
| `js/steps.js` | The stored first steps and the "I'm frozen" steps |
| `js/timer.js` | Time, always worked out from timestamps |
| `js/store.js`, `js/db.js` | Tasks and sessions, saved on the phone |
| `js/config.js` | Your Supabase address and publishable key |
| `js/cloud.js`, `js/sync.js`, `js/account.js` | Signing in and syncing |
| `supabase/schema.sql` | The database tables and privacy rules |
| `js/ai.js`, `supabase/functions/shrink/` | AI first steps. `provider.ts` picks the AI company |
| `js/ui.js` | Screens, sheets, back button, keyboard |
| `js/now.js`, `focus.js`, `close.js`, `capture.js`, `stepsheet.js`, `tasks.js`, `settings.js`, `install.js` | One part of the app each |
| `sw.js` | Makes the app open with no signal |
| `tests/acceptance.cjs` | Browser tests: `npm install`, then `npm test` |
| `tests/sync.cjs` | Sync and privacy tests: `npm run test:sync` |
| `tests/live-privacy.cjs` | Privacy check on your real project: `npm run test:live` |

More: [plan and design](docs/plan.md), [phone checklist](docs/phone-checklist.md).

Fonts: Besley and Hanken Grotesk, both under the SIL Open Font License (see `fonts/`).
