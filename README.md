# Glow Doubles

A phone web app for Monday glow doubles. Players scan a QR code, type their name and they're in. No accounts and nothing to install.

- **Join:** QR code, link or 4-letter code, then a name and "I'm in the ace pot".
- **Teams:** after the disc flip, the organizer taps the two names that flipped together. Each team saves right away. There's a random draw for anyone left and a team of one for an odd player.
- **Cards:** one tap makes cards of 2 (or 3 or 4) teams. You pick each card's start hole, and you can move teams between cards.
- **Scoring:** best shot doubles, one score per team per hole. Any phone on a card can score the card. Scores save on the phone first and send when there's signal, so nothing is lost in a dead spot.
- **Board:** live standings against par, with how many holes each team has played.
- **Money:** $5 entry and $1 ace pot by default. 1st place takes the entry pot. A switch lets 2nd place get their entries back. If nobody aces, the next round's ace pot starts with the leftover automatically (you can change it).
- **Layouts:** for each course you can make a layout on a map. Pick a hole, tap the map where the tee pad is, then where the basket is. The app shows the distance, and you can set the hole's label (like "4A") and par. Standing on the tee or the basket, you can also use "where I'm standing" to place it by GPS. Drag a pin to fix it. "Play these holes twice" adds a second loop that uses the same tees and baskets, and "Same spots as" copies a hole's tee and basket from another layout on that course, so shared holes only get placed once. Layouts are saved per course, and the next round there starts with the layout's holes, pars and labels already filled in.
- **Editing layouts:** a course's screen lists its layouts, each with an **Edit** button. In the editor you can move or re-place any tee or basket, change labels and pars, add, delete or move holes earlier or later, rename the layout, **Save as a copy** to start a new one from it, or **Delete layout**. Each round keeps its own copy of the layout from the day it started, so editing or deleting a layout never changes rounds already played.
- **Look:** dark glow theme with neon edges and big buttons, made for night use with no bright white screens. In a round, a glass tab bar at the bottom switches between Players, Teams, Cards, Score, Board and Money, and you can also swipe sideways between them.
- **Courses:** 18 courses around Knoxville are loaded from DiscGolfAPI. Pars weren't in that data, so every hole starts at par 3 until you fix them; the app remembers pars per course. Town of Louisville isn't in that data, so add it with "Course not listed? Add it" on the first round there.

Course data supplied by DiscGolfAPI (their licence asks that this credit stays visible; the app shows it in the footer).

Map pictures: the aerial view is public-domain imagery from the U.S. Geological Survey (The National Map), and the plain map is from OpenStreetMap, whose tile rules ask for light use and a visible credit. Both credits show on the map.

## Setup (about 20 minutes, once)

You need Node.js 18 or newer on your computer.

1. **Make a Supabase project.** At supabase.com, create a new project (the free plan is enough).
2. **Create the database.** In the project, open **SQL Editor**, paste all of `supabase/migrations/001_glow_doubles.sql`, and press **Run**. Then do the same with `supabase/migrations/002_seed_courses.sql`, and then `003_plumb_creek_layout.sql`, which adds four Plumb Creek layouts to try the layout creator with: Main (9 holes, par 27), Main 18 Holes (Main played twice, par 54), Regular 9 Safari 9 (18 holes, par 60) and Alternate (9 holes, par 30). Their tee and basket spots are blank until you place them. Last, run `004_roster.sql`, which saves players between rounds and adds the leaderboard. Then run `005_upcoming_rounds.sql`, which lets rounds have a start time and show on everyone's home screen, `006_leave_cancel.sql`, which lets players leave a round and the organizer cancel one, and `007_admin_pin.sql`, which adds your admin PIN. If you set up before these existed, just run whichever of 004 to 007 you haven't.
3. **Connect the app.** In Supabase, open **Project Settings > API** and copy the **Project URL** and the **anon public** key (newer dashboards call it the publishable key). In this folder, copy `.env.example` to `.env.local` and paste the two values in.
4. **Try it on your computer.**
   ```
   npm install
   npm test
   npm run dev
   ```
   Open the address it prints (add `--host` to `npm run dev` to open it from your phone on the same Wi-Fi).
5. **Put it online.** The app is hosted on Firebase Hosting. `.github/workflows/deploy-firebase.yml` builds it and puts it live on every push to `main`. It needs, in the GitHub repo's **Settings > Secrets and variables > Actions**: secrets `FIREBASE_SERVICE_ACCOUNT` (a service account JSON key with the Firebase Hosting Admin and API Keys Viewer roles), `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, and a variable `FIREBASE_PROJECT_ID`. Until that variable exists the deploy is skipped. Any static host works, because the app needs no server of its own.
6. **Rebuild after changes.** Push to `main` and the site rebuilds by itself. For a change players should hear about, add an entry with the next number at the top of `src/updates.json`: open copies of the app then show a "New update" pop-up with those notes. If you change the Supabase keys, update the two secrets and rerun the workflow from the **Actions** tab.

## Running a Monday round

1. Tap **Start a new round**, pick the course, and pick its layout (or check the pars if it has none). Tap **Start round**.
2. Tap **QR code** on the **Players** tab. People join themselves; add anyone without a phone with "Add a player". Tap a name to mark them paid or move them in or out of the ace pot.
3. After the flip, open **Teams** and tap each pair.
4. Open **Cards**, pick teams per card, tap **Make cards**, then pick each card's start hole. Drag a team by its ⠿ handle to move it to another card. Everyone sees their card and start hole at the top of their screen.
5. Each card scores on the **Score** tab. Everyone can watch the **Board**.
6. Record any ace on the **Money** tab. When everyone's in, tap **Finish round**. That locks the scores.

**Organizer on another phone:** the Players tab has an organizer link. Opening it on any phone makes that phone an organizer for that round too. Save it somewhere in case your phone dies.

## Good to know

- **Saved players.** The first time someone joins on their phone, their name is saved and the phone remembers it, so next week it's one tap: "I'm in as Mike". Everyone who has played shows as a name to tap, and the organizer can tap a name to add someone without a phone.
- **Rounds on the home screen.** Start Monday's round any time before, with its date and start time. Every open round shows on everyone's home screen, soonest first, so players just tap it; the code still works too. Finished rounds drop off. Anyone with the app's link can see and join an open round, but only the organizer's phone can run it.
- **Leaving and cancelling.** A player can leave a round from the Players tab (their partner keeps the team). The organizer can cancel a round from the Players or Money tab, or by pressing and holding it on the home screen (anyone else needs the admin PIN there); it drops off the home screen and never counts toward the leaderboard or the ace pot carry-over, and "Bring it back" undoes it. Under Players, "Saved names" lets the organizer remove test names that have no finished rounds.
- **Past rounds.** A drop-down on the home screen lists every finished round with its winners (from the saved payouts), plus old rounds nobody finished.
- **Leaderboard.** The Leaders tab in any round (far right), and on the home screen without the Won figures. When the organizer taps Finish round, they settle any tie for 1st or 2nd (pick the playoff winner or split it) and the payouts are saved. Won is 1st and 2nd place money plus ace pots; Net is that minus entries and ace pot buy-ins. Reopening a round takes its payouts off until it's finished again.
- Anyone with the round's link can enter scores, so a lost card can be scored from another phone. Only the organizer's phone can change players, teams, cards, money and settings.
- Removing a player keeps their team. Splitting a team deletes that team's scores, and the app asks first.
- Ties for 1st are shown as tied; how you settle them is your call. With more than one ace, the split is your call too.
- Supabase pauses free projects after about a week with no activity. If you skip a week and the app won't load, press **Restore** on the project in Supabase.
- If you already ran `001_glow_doubles.sql` before this version, run it again. It's safe to re-run and adds what's new (a saved copy of the layout on each round, and deleting layouts).
- **Admin PIN:** after running 007, set your PIN in the SQL Editor with `select set_admin_pin('your-pin-here');` (at least 6 characters; run it again to change it). Keep it out of the code and GitHub. Then on any round you don't run, the Players tab has **Admin: take over this round**. Enter the PIN and that phone becomes the round's organizer, so you can cancel, fix or finish it. Anyone can still start rounds. After 10 wrong PINs in 15 minutes, it waits 15 minutes.
- `supabase/tests/smoke.sql`, `roster_smoke.sql`, `upcoming_smoke.sql`, `leave_cancel_smoke.sql` and `admin_pin_smoke.sql` are test scripts for a scratch database. Don't run them on your real project; they create test rounds.

## For developers

Vite + React + TypeScript, Supabase Postgres with row-level security. The app only reads tables directly; every change goes through the SQL functions in `001_glow_doubles.sql`, which check the organizer key where needed. `npm test` covers pairing, cards, standings, layout distances, payouts, the offline score queue, and that every database call matches a SQL function. To rebuild the course list from a newer DiscGolfAPI export: `python3 scripts/make_seed.py export.json supabase/migrations/002_seed_courses.sql`.
