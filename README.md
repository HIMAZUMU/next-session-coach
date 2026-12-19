# Next Session Coach for Hevy

Your last Hevy sessions, turned into one clear proposal for the next one —
with a single small target and the evidence behind it.

Built for the [Hevy Labs](https://developers.hevy.com/labs) competition.

## What it does

1. **Connect Hevy** via OAuth. Tokens stay on the server; the browser only
   holds a session cookie.
2. **Read your recent history** and detect your recurring session patterns
   (e.g. "Full Body A" / "Full Body B").
3. **Propose the next session**: the pattern you have gone longest without,
   with one small target on the main lift — same weight, one more total rep
   than last time. If your reps dipped last time, the target is simply to
   match, not beat.
4. **Show its reasoning**: last session, gap in days, previous numbers.
   No black box.
5. **Rest is a legitimate answer.** If you trained today or yesterday, the
   coach says so and names what comes next when you are ready. Skipping is
   never treated as a debt.
6. **Write back only on approval.** Approving saves the proposal as a Hevy
   routine (`modify-routine`). Nothing is ever changed without that click.

## Scopes used

`read-workout`, `read-routine`, `modify-routine`, `read-exercise`

## Run locally

```bash
npm install
HEVY_CLIENT_ID=... HEVY_CLIENT_SECRET=... BASE_URL=http://localhost:3000 npm start
```

Register an OAuth app at https://developers.hevy.com/apps and set its
redirect URI to `$BASE_URL/oauth/callback`.

## Stack

Node.js + Express, no database. Session tokens are kept in server memory
for the competition build.
