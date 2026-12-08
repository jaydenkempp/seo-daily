# SEO Daily

A daily technical SEO quiz for the team: 10 questions a day, an SEO news feed, streaks, XP and a shared leaderboard.

- **Play:** https://jaydenkempp.github.io/seo-daily/
- **Progress** saves in each player's browser (like Wordle), and is backed up to the leaderboard. Opening the quiz on a new device can pick it up again with a **player code** (see below).
- **Leaderboard** is stored in a Google Sheet via an Apps Script web app (`SHEET_URL` in `index.html`; the script is in `Code.gs`).
- **Reset everyone's progress:** in the Sheet's Apps Script editor, run `resetLeaderboard`.
- **News** is refreshed every Monday morning by a scheduled Claude task, which also flags any quiz question that week's news makes out of date (it reports them; it doesn't edit questions).

## Scoring

- Each daily set is 7 questions at your level (10 XP each) and 3 stretch questions from the level above (20 XP each): 130 XP max for everyone, every day.
- Practice gives no XP.
- Promotion: average 8/10 or better over your last 10 dailies moves you up a level. You can't move down within a season.
- **On leave:** "Freeze my streak 🧊" on the dashboard (any time, before or after that day's quiz) freezes the streak and pauses daily quizzes. "I'm back" unfreezes it, and the next daily adds to the streak as normal. The leaderboard shows 🧊 next to anyone on leave. *(Test copy only for now.)*

## Playing on more than one device

On the name screen, under **Play on more than one device**, each player sees a private player code. Copy it, open the quiz on the other device, paste it in and press **Link**. That device then plays as the same player, with the same XP, streak and level. Treat the code like a password: anyone with it can play as you.

## Leaderboard script (`Code.gs`)

The current version is **v3.1** (v3 plus a `leave` column for frozen streaks). It hides player codes from the public leaderboard (it sends a one-way hash instead) and rejects impossible scores (more than 130 XP per day, streaks longer than the season, dates in the future), and limits how fast new players can join.

After any change to `Code.gs`: paste the whole file into the Sheet's **Extensions → Apps Script**, save, then **Deploy → Manage deployments → ✏️ edit → Version: New version → Deploy**. The web app URL stays the same, so `SHEET_URL` doesn't change.

## Question bank

- Questions live in the `BANK` array. Each question's ID is its position in the array, and saved progress refers to those IDs, so **only add questions at the end** (just above `/*BANK_END*/`) or edit a question in place. Never delete or reorder.
- Keep the right answer about the same length as the wrong ones, and don't give the wrong answers all the "always / never / only" words. Players learn to spot those.

## Testing changes

- **Test copy:** https://jaydenkempp.github.io/seo-daily/test/ (`test/index.html`), with an orange TEST bar, its own saved progress, its own "Test scores" leaderboard tab, and "Skip to next day" / "Wipe test data" buttons. It isn't indexed by search engines.
- New changes go to `test/index.html` first. Once they're approved, **port the change into `index.html` by hand**. Don't copy the whole file over: the test copy also carries unreleased extras (such as new K-SO features) that aren't ready for the live quiz. Both files switch mode from their path, so the same code works in either place.
- Reset the test leaderboard: run `resetTestLeaderboard` in the Sheet's Apps Script editor.
