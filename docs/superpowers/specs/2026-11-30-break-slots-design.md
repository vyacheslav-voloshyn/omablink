# Lock and long break take the next eye-break slot

## Why

Each tier runs its own timer, so tiers that do not divide each other land close
together. With eye 30 min and lock 45 min the breaks come at 30, 45, 75, 90,
120, 135: a lock 15 minutes after an eye break. The user wants an even rhythm,
"one break, one lock".

## Goals

- Breaks only ever come at eye-break slots, every `workMinutes`.
- A lock (or long break) whose period has passed is pending, and turns the next
  eye break into itself. Eye 30 / lock 45 gives eye 30, lock 60, eye 90, lock 120.
- Bar countdown, tooltip and heads-up name the tier that the next slot will be.

## Non-goals

- No new settings. `lockMinutes` / `longMinutes` keep their names and now mean
  "not sooner than"; the panel labels stay.
- No change to holds, idle credit, typing wait or blink hints.
- The long tier stays in the plugin. The user turns it off in their own
  config (`longEnabled: false`) because for them the lock is the stand-up break.

## Anti-goals

- A pending lock must never be lost or downgraded to an eye break by a hold
  deferral or a postpone.
- No break may fire off-slot.

## Approaches

1. **Upgrade the next eye-break slot** (picked). Higher tiers never fire alone;
   when the eye break is due, the highest pending tier replaces it. Even rhythm;
   the lock can come up to one eye period later than `lockMinutes`.
2. Minimum gap between any two breaks. Works for any values but the rhythm stays
   uneven and it needs one more setting.
3. Change the user's lock to 60 min. No code, but any pair of values that do
   not divide each other brings the problem back.

## Design

- `Model.dueTier(elapsed, settings)`: returns "" until `elapsed.micro >=
  workMinutes*60`; then the first enabled tier of `lock`, `long` whose elapsed
  has reached its period, else `micro`.
- `Model.secondsToNext`: seconds to the next slot, i.e. eye-period remaining.
  The tier that slot will be is `dueTier` evaluated at the slot.
- Hold deferral (`requestBreak`) and postpone (`postponeBreak`) move the slot:
  they set `elapsed.micro` to `period - 60` / `period - postponeSeconds` and
  leave higher tiers untouched, so they stay pending.
- `tiersResetBy` unchanged: a lock resets all, a long break resets long and eye.
- Bar tooltip and panel header say what comes next ("Lock in 10m", "Eye break in
  10m"); heads-up notification already names the tier via `dueTier`.
- README: schedule table and "A longer break resets the shorter timers" line
  describe the slot rule.
- Tests in `test/model-test.cjs` for `dueTier` (pending lock waits for the slot,
  lock beats long, disabled tiers skipped), `secondsToNext`, and the deferral /
  postpone keeping a pending lock.

## Same change: warning after a hold, rest after an absence

**Heads-up after a hold.** Today a break deferred by a hold fires 0-60 s after
the hold ends, with no notification, because `requestBreak` marks the heads-up
as sent. When holds go from non-empty to empty while a break is deferred
(`deferReason !== ""`), set `elapsed.micro` to `period - max(headsUpSeconds, 60)`
and clear `headsUpFor` and `deferReason`: the normal heads-up then fires and
the break follows a full minute later.

**Rest after an absence.** Today coming back from away resets only the eye
timer, so a pending lock fires minutes after lunch. On return, reset every
enabled tier whose rest fits in the absence: eye if away >= `breakSeconds`,
long and lock if away >= `longSeconds` (the stand-up length). Pure function in
`Model.js` (`tiersRestedBy(awaySeconds, settings)`), replacing
`idleCreditsBreak`. The absence also counts wall-clock gaps between ticks
(suspend freezes the timer): a tick that arrives more than a few seconds late
adds the gap to the away time.

Later, separate change (user's idea): on return, ask "Did you rest?" and
take "yes" after 10 s without an answer, instead of crediting silently.

## Left to the builder

- Exact wording of the tooltip and panel header.
- Whether to expose the next tier in the `status` IPC output (cheap, useful).
