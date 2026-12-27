# Momentum

A phone app for people who want to do the task but can't start it. It shows one card with one small next step.

This is **milestone 1**. Everything runs and stays on the phone. There are no accounts, no AI and no server yet.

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

## Updating the app

When a new version is published, open the app once while online, close it fully, then open it again.

If you change any file yourself, also raise `VERSION` at the top of `sw.js`. Otherwise phones keep the old copy.

## Known limits

- **It can't alert you while the phone is locked.** Phones pause web apps in the background. The time is correct as soon as you come back. Push notifications could help later, but delivery is never guaranteed.
- **Your tasks are only on this phone.** Deleting the app deletes them. Settings has an export button.
- **First steps come from a fixed list** that looks for English words in the title. Other titles get a general step that you can change.

## What the evidence says

- **Strong:** "When X, I will do Y in place Z" plans. A meta-analysis of 94 studies found a medium-to-large effect on reaching goals. The data model has room for these. The app doesn't use them yet.
- **Moderate:** writing down an intrusive thought with a specific plan reduces its pull. "Park it" is based on this, but it only saves the thought, so expect less.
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
| `js/ui.js` | Screens, sheets, back button, keyboard |
| `js/now.js`, `focus.js`, `close.js`, `capture.js`, `stepsheet.js`, `tasks.js`, `settings.js`, `install.js` | One part of the app each |
| `sw.js` | Makes the app open with no signal |
| `tests/acceptance.cjs` | Browser tests: `npm install`, then `npm test` |

More: [plan and design](docs/plan.md), [phone checklist](docs/phone-checklist.md).

Fonts: Besley and Hanken Grotesk, both under the SIL Open Font License (see `fonts/`).
