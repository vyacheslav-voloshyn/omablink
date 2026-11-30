# Break Slots Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lock and long breaks take the next eye-break slot; a break deferred by a hold gets a heads-up when the hold ends; an absence rests every tier it is long enough for.

**Architecture:** Schedule decisions stay pure in `Model.js` and are tested under node; `BarWidget.qml` only feeds facts in and applies the returned elapsed maps.

**Tech Stack:** Quickshell QML, plain ES5 `Model.js`, node `assert` tests.

**Spec:** `docs/superpowers/specs/2026-11-30-break-slots-design.md`

## Global Constraints

- No new settings; `lockMinutes` / `longMinutes` mean "not sooner than".
- `Model.js` stays ES5 (QML `.pragma library` style: `var`, `function`, no arrow functions).
- Tests: `node test/model-test.cjs` prints `model-test: ok` and `schedule + stats: ok`.
- Comments describe the code as it is; no history in comments.
- Commits: Conventional Commits, no Co-Authored-By trailer.

## Review Focus

1. `lockMinutes` shorter than `workMinutes` (lock 20, eye 30): the lock fires at the 30-min slot, never off-slot.
2. A pending lock deferred by a hold, then the hold ends: it still fires as a lock, not an eye break.
3. A long break postponed with Space: it comes back as a long break at the moved slot.
4. Lock disabled while its clock is past its period: eye breaks stay eye breaks.
5. A suspend of an hour: on resume the eye and lock timers are rested, no break fires on the first tick.

---

### Task 1: Slot rule

**Files:**
- Modify: `Model.js` (`dueTier`, `secondsToNext`, add `nextTier`, `slotIn`)
- Modify: `BarWidget.qml` (`requestBreak` ~164, `postponeBreak` ~274, `statusText` ~102)
- Modify: `README.md` (schedule table note, "A longer break resets the shorter timers" line ~38)
- Test: `test/model-test.cjs` (schedule section ~115-146)

**Interfaces:**
- Produces: `dueTier(elapsed, settings) -> "" | "micro" | "long" | "lock"`; `secondsToNext(elapsed, settings) -> int` (seconds to the next eye slot); `nextTier(elapsed, settings) -> "micro" | "long" | "lock"` (what the next slot will be); `slotIn(elapsed, settings, seconds) -> elapsed` (copy with `micro = max(0, workMinutes*60 - seconds)`, other tiers untouched).

- [ ] **Step 1: Rewrite the schedule tests** (settings fixture: work 20, lock 45, long 240)

```js
assert.strictEqual(Model.dueTier({ micro: 1199, long: 0, lock: 2700 }, settings), "")      // pending lock waits for the slot
assert.strictEqual(Model.dueTier({ micro: 1200, long: 0, lock: 2700 }, settings), "lock")
assert.strictEqual(Model.dueTier({ micro: 1200, long: 14400, lock: 2700 }, settings), "lock")
assert.strictEqual(Model.dueTier({ micro: 1200, long: 14400, lock: 0 }, settings), "long")
assert.strictEqual(Model.dueTier({ micro: 1200, long: 0, lock: 99999 }, noLock), "micro")
const shortLock = Object.assign({}, settings, { lockMinutes: 10 })
assert.strictEqual(Model.dueTier({ micro: 600, long: 0, lock: 600 }, shortLock), "")
assert.strictEqual(Model.dueTier({ micro: 1200, long: 0, lock: 1200 }, shortLock), "lock")
assert.strictEqual(Model.secondsToNext({ micro: 1190, long: 0, lock: 2695 }, settings), 10)
assert.strictEqual(Model.nextTier({ micro: 0, long: 0, lock: 0 }, settings), "micro")
assert.strictEqual(Model.nextTier({ micro: 0, long: 0, lock: 1500 }, settings), "lock")    // 1500+1200 >= 2700
assert.strictEqual(Model.nextTier({ micro: 0, long: 0, lock: 1499 }, settings), "micro")
assert.deepStrictEqual(Model.slotIn({ micro: 1250, long: 5, lock: 2800 }, settings, 60), { micro: 1140, long: 5, lock: 2800 })
assert.strictEqual(Model.dueTier(Model.slotIn({ micro: 1250, long: 0, lock: 2800 }, settings, 60), settings), "")
```

Delete the old "label counts down to whichever tier arrives first" assertion (`lock: 2695` → 5).

- [ ] **Step 2: Run `node test/model-test.cjs`** — expect an AssertionError on the first new `dueTier` line.

- [ ] **Step 3: Implement in `Model.js`**
  - `dueTier`: `""` while `elapsed.micro < tierPeriod("micro")`; else first enabled of `lock`, `long` whose elapsed reached its period; else `"micro"`.
  - `secondsToNext`: `max(0, tierPeriod("micro") - elapsed.micro)`.
  - `nextTier`: `dueTier` of every tier advanced by `secondsToNext`, falling back to `"micro"`.
  - `slotIn` as in Interfaces; returns a new object.
  - Update the `TIERS` / `tiersResetBy` comments to describe the slot rule.

- [ ] **Step 4: Run `node test/model-test.cjs`** — expect both ok lines.

- [ ] **Step 5: Wire `BarWidget.qml`**
  - `requestBreak` deferral: `root.elapsed = Model.slotIn(root.elapsed, root.config, 60)` instead of touching `elapsed[kind]`.
  - `postponeBreak`: `root.elapsed = Model.slotIn(root.elapsed, root.config, root.config.postponeSeconds)`.
  - `statusText` idle line: `Model.tierTitle`-style label of `Model.nextTier(elapsed, config)` + " in " + remaining: "Eye break in 10m", "Long break in 10m", "Lock in 10m" (add a `NEXT_LABELS` map in `Model.js` with `nextLabel(kind)`, tested with one assert per tier). The holding line ends "— <label> in <remaining>".

- [ ] **Step 6: README** — schedule section: "Lock and long breaks take the place of the next eye break once their time has passed, so breaks keep an even rhythm." Replace "A longer break resets the shorter timers." with that plus "A lock resets every timer."

- [ ] **Step 7: Commit** `feat(schedule): fire lock and long breaks in the next eye-break slot`

### Task 2: Heads-up when a hold ends

**Files:**
- Modify: `BarWidget.qml` (`refreshHolds` ~215, `requestBreak` ~164)

**Interfaces:**
- Consumes: `Model.slotIn` (Task 1).

- [ ] **Step 1: Implement** in `refreshHolds`: when `next` is empty, `root.holds` was not, and `root.deferReason !== ""`: `root.elapsed = Model.slotIn(root.elapsed, root.config, Math.max(root.config.headsUpSeconds, 60))`, `root.headsUpFor = ""`, `root.deferReason = ""`. Keep `headsUpFor = kind` in `requestBreak` (it stops a heads-up during the hold).

- [ ] **Step 2: Verify live** (after Task 4 deploy, or in a scratch copy): `omarchy-shell amsi.omablink set workMinutes 1`, run `pw-record /dev/null` until `status` says "Waiting: call in progress", stop it. Expect a notification "<tier> in 1m" and the break ~60 s later. Restore `set workMinutes 30`.

- [ ] **Step 3: Commit** `fix(holds): warn before a deferred break once the hold ends`

### Task 3: Rest after an absence

**Files:**
- Modify: `Model.js` (replace `idleCreditsBreak` with `tiersRestedBy`)
- Modify: `BarWidget.qml` (tick handler ~410-440, new `lastTickMs` property)
- Modify: `README.md` ("Being away longer than a break counts as the break" ~80)
- Test: `test/model-test.cjs` (replace lines 42-44)

**Interfaces:**
- Produces: `tiersRestedBy(awaySeconds, settings) -> array` of tier names, subset of `["micro", "long", "lock"]`, enabled tiers only.

- [ ] **Step 1: Tests**

```js
assert.deepStrictEqual(Model.tiersRestedBy(19, settings), [])
assert.deepStrictEqual(Model.tiersRestedBy(20, settings), ["micro"])
assert.deepStrictEqual(Model.tiersRestedBy(119, settings), ["micro"])
assert.deepStrictEqual(Model.tiersRestedBy(120, settings), ["micro", "long", "lock"])
assert.deepStrictEqual(Model.tiersRestedBy(120, noLock), ["micro", "long"])
```

- [ ] **Step 2: Run tests** — expect `TypeError: Model.tiersRestedBy is not a function`.

- [ ] **Step 3: Implement** `tiersRestedBy`: `micro` if `awaySeconds >= breakSeconds`; `long` (if enabled) and `lock` (if enabled) if `awaySeconds >= longSeconds`. Remove `idleCreditsBreak`.

- [ ] **Step 4: Run tests** — both ok lines.

- [ ] **Step 5: Wire the tick handler**
  - Add `property real lastTickMs: 0`. At the top of the non-breaking path: `var gap = lastTickMs > 0 ? (Date.now() - lastTickMs) / 1000 - 1 : 0`; `lastTickMs = Date.now()`; if `gap > 5` add `Math.round(gap)` to `idleTicks`. Also set `lastTickMs` on the breaking path so a break is not read as a gap.
  - Return branch: `var rested = Model.tiersRestedBy(root.idleTicks, root.config)`; reset each listed tier to 0 in one new elapsed object; clear `headsUpFor` when anything was reset; `return` if anything was reset (as today).

- [ ] **Step 6: README** — "Being away long enough counts as the break: eye breaks after `breakSeconds`, lock and long breaks after `longSeconds`. A suspend counts as being away."

- [ ] **Step 7: Commit** `feat(away): let an absence rest every tier it is long enough for`

### Task 4: Release and deploy

- [ ] **Step 1:** Bump `manifest.json` to `1.5.0`; commit `chore: release 1.5.0`.
- [ ] **Step 2:** Copy `BarWidget.qml`, `Model.js`, `Panel.qml`, `README.md`, `manifest.json` into `~/.config/omarchy/plugins/amsi.omablink/`; check `/run/user/1000/quickshell/by-id/*/log.log` of the running shell for omablink errors.
- [ ] **Step 3:** `omarchy-shell amsi.omablink set longEnabled false`; `omarchy-shell amsi.omablink status` shows "long off" and "Eye break in …" or "Lock in …".
