# Panel redesign and a switchable eye break

## Why

After 1.7.0 the panel has 8 stat tiles, 6 steppers, a preset row and 12
switches. The user finds it raw and cluttered: a break's switch sits far from
its numbers, a disabled break still shows its stepper, and the holds take most
of the height. The goal is a modern, calm panel that a new user understands at
a glance and that stays fast for daily use. Every setting stays in the panel.

Mockups (approved): canvas https://claude.ai/artifact/E3dHKEH5qKKR57wfFkUrNC,
artboard "A · Rows" for the whole panel and "1 · Icon tiles, values as pills"
for the BREAKS block. The "next hour" strip was tried and dropped.

## Goals

- Layout, top to bottom: hero (title, status), preset row, BREAKS, TODAY,
  WAIT WHILE chips, BAR chips, action row, footer.
- BREAKS: one row per break (Eye break, Stand up, Lock screen, Blink hint).
  Columns: icon tile, name with a one-line hint, EVERY pill, FOR pill
  (eye and stand-up only). Column headers EVERY / FOR sit above the pills.
- The icon tile is the on/off switch for all four breaks, the eye included.
  On: accent-tinted tile, accent icon. Off: empty tile, dim icon crossed out,
  the row dimmed and outlined, its pills dim but still showing the value.
  No ToggleSwitch in this block.
- Pills: equal width, number bold plus unit dim at one font size, tabular
  figures. Click or hover shows ‹ › inside the pill at the same width; the
  mouse wheel over a pill steps the value. Steps and ranges as today.
  A length of 60 s or more shows in minutes (`3 min`), stepping stays in the
  stored unit.
- TODAY: line 1 eye breaks, stand-ups, locks, screen time; line 2 postponed,
  waited for a hold (deferred), skipped, blink hints, each only when non-zero.
- WAIT WHILE: the 7 hold switches as chips (selected = on): "on a call",
  "camera or screen share", "in a meeting window", "calendar meeting",
  "a video plays", "fullscreen", "away". BAR: chips "eye icon", "animate".
- User-facing "Long break" becomes "Stand up" (panel, bar label, tooltip,
  action button). Settings keys keep their names.
- The panel still fits a screen without scrolling.

## Switchable eye break

- New key `eyeEnabled`, default true, part of every preset (all presets
  turn it on) and of `Model.PRESET_KEYS`.
- Slots keep coming every `workMinutes` when the eye break is off; a slot
  whose tier would be the eye break passes silently (no overlay, no heads-up,
  no stat), and its clock restarts as if the break had happened. Stand-up and
  lock still take slots, so the rhythm stays even.
- Bar countdown, tooltip and heads-up name the next break that will actually
  show. With eye, stand-up and lock all off the bar shows `off` and
  `status` says so; blink hints keep their own clock.
- The "Eye break" action and IPC `breakNow` still start an eye break by hand.

## Non-goals

- No change to holds logic, stats storage, overlay look, blink hint look.
- No weekly stats view.

## Anti-goals

- No setting becomes reachable only through shell.json that is in the panel
  today.
- Turning the eye break off must not fire a stand-up or lock off-slot or
  early.

## Approaches

1. Restyle the existing Panel.qml in place with small local components
   (chosen): keeps the host wiring (`settingChanged`, `presetRequested`,
   `actionRequested`) and qs.Ui pieces (`Button` for presets, chips and
   actions; `PanelHero`, `PanelSectionHeader`, `KeyboardPanel`).
2. A separate settings window: rejected, the popover is how every Omarchy
   panel works.
3. Collapsible sections or tabs: rejected in review of mockups B and D;
   the user wants everything visible.

## Left to the builder

- Icons: Nerd Font glyphs available in `Style.font.family`
  (JetBrainsMono Nerd Font) or the existing `EyeGlyph` for the eye; pick
  glyphs that read as eye, standing person, lock, blink.
- Exact sizes and spacing within the Omarchy panel look; hint texts.
