# Presets and a marketplace listing that says what Omablink does

## Why

A new user from plugins.omarchy.org opens the panel and meets 6 steppers and 12
switches, and the defaults lock the screen every 45 min with no skip. They need
a sensible schedule in one click. Existing users get a quick way to switch
modes. Every setting stays adjustable.

The listing description is generic, and the catalog still serves 1.4.0 (the
last verified snapshot, without `preview.png`). What sets Omablink apart,
holding breaks for calls, meetings, typing and dictation and keeping an even
rhythm, is not in the listing.

## Goals

- Three presets on top of the panel; one click writes the whole schedule.
- Defaults are the `Hourly` preset.
- The panel shows which preset the current settings match, or `custom`.
- `omarchy-shell amsi.omablink preset <name>` for keybindings.
- A manifest description that names the holds and the even rhythm.
- After the release, a verify request so the catalog serves the new version.

## Non-goals

- Blink reminder redesign (separate session).
- Removing the long-break tier: `Hourly` uses it as the stand-up break.
- User-defined presets.

## Anti-goals

- Applying a preset must not start a break at once (same rule as any settings
  change).
- A preset must not touch holds, the bar icon or the lengths set once in
  shell.json (lock countdown, postpone, idle, heads-up, pause, blink length).
- No second source of truth: no stored `preset` key.

## Presets

| Name | Eye | Long (stand up) | Lock | Blink |
|---|---|---|---|---|
| `20-20-20` | 20 min / 20 s | off | off | 10 min |
| `Hourly` (default) | 20 min / 20 s | 60 min / 180 s | off | 10 min |
| `Lock` | 30 min / 30 s | off | 45 min | 10 min |

Grounds: 20-20-20 is the AAO rule; `Hourly` follows OSHA ("every hour, a
five-minute break from computer tasks") and HSE (5 to 10 min every hour),
shortened to 3 min at the user's choice, skippable with `Esc`. `Lock` is the
user's own mode. No body gives a blink-reminder interval; 10 min is our call.

A preset sets these 9 keys: `workMinutes`, `breakSeconds`, `longEnabled`,
`longMinutes`, `longSeconds`, `lockEnabled`, `lockMinutes`, `blinkEnabled`,
`blinkMinutes`. Values of a disabled tier are written too, so applying is a
plain overwrite.

## Approaches

1. **Presets as data in Model.js (chosen).** The list lives in Model.js; the
   widget's and the panel's defaults come from `Hourly`, replacing the two
   copies of the defaults that exist today. The match is computed from current
   settings. A click writes all keys in one shell.json update.
2. Stored `preset` key resolved at load. Rejected: two sources of truth; every
   stepper would have to clear it and manual shell.json edits would fight it.
3. Presets that also set holds. Rejected: holds describe the environment, not
   the break regimen; switching mode must not drop the call hold.

## Design

- **Model.js:** `PRESETS` (name plus the 9 values), `DEFAULTS` derived from
  `Hourly`, `matchPreset(settings)` returning a name or `""`. Matching compares
  the enabled flags, and interval and length only for enabled tiers, so a
  disabled lock at 50 min still matches `20-20-20`.
- **BarWidget.qml:** `config` fallbacks read `Model.DEFAULTS`;
  `persistSettings(map)` writes several keys in one `updateEntryInline`
  (`persistSetting` becomes its one-key case); IPC `preset(name)` returns `ok`
  or an error naming the valid presets.
- **Panel.qml:** a PRESETS row above SCHEDULE: one button per preset, the
  matching one highlighted, `custom` shown when none match. Panel `defaults`
  is replaced by `Model.DEFAULTS`. The panel must still fit a screen without
  scrolling.
- **Migration:** users who never changed a key move from lock 45 min, long
  4 h / 2 min, blink 5 min to `Hourly`. Release notes say so and name the
  `Lock` preset as the way back.
- **manifest.json `description`** (catalog limit 500 chars):
  "Eye breaks that wait for you: they hold during calls, meetings, typing and
  dictation, then keep an even rhythm. 20-20-20 eye rest, hourly stand-up,
  optional screen lock, blink hints, one-click presets, daily stats."
- **Docs:** README Reminders table (new defaults), Settings (presets, keys
  table defaults), Command line (`preset`).
- **Tests:** `test/model-test.cjs` covers `matchPreset` (exact match, disabled
  tier ignored, `custom`) and that `DEFAULTS` equals `Hourly`.
- **Release:** 1.7.0, then a `verify-plugin` issue in
  `omacom/omarchy-plugin-marketplace` with the new HEAD SHA, shown to the
  user before it is filed.

## Left to the builder

- Button styling and the exact `custom` placement, within the existing panel
  look.
- Whether IPC `preset` matches names case-insensitively.
