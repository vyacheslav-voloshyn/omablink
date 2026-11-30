# Omablink

A screen-break timer for the [Omarchy](https://omarchy.org) bar: look away,
stand up, blink — and it waits while you are on a call.

![Omablink break screen: the desktop drifts into fog, counts down, and comes back sharp](assets/demo.gif)

## Install

```bash
omarchy plugin add https://github.com/vyacheslav-voloshyn/omablink.git --enable
```

A countdown appears in the bar ![Bar widget](assets/bar.png). **Click** it for
stats and settings, **right-click** for a break now, **middle-click** to pause
for an hour.
Tested on Omarchy 4.5. Nothing to install beyond Omarchy itself: it reads
Hyprland and PipeWire through the shell's own Quickshell services and calls
`notify-send`, which Omarchy ships.

To remove it: `omarchy plugin remove amsi.omablink`, then `omarchy restart shell`.
Its settings live only in the widget's entry in `~/.config/omarchy/shell.json`,
and its daily stats in `~/.local/state/omarchy/omablink.json`.

## Reminders

| Reminder | Default | Skip |
|---|---|---|
| Eye break, fullscreen | every 20 min, 20 s | hold `Esc` |
| Stand up | at the first eye break after 60 min, 3 min | hold `Esc` |
| Screen lock, after a countdown | off (the `Lock` preset: first eye break after 45 min) | no |
| Blink hint, a corner card ![Blink hint](assets/blink.png) | every 10 min, not during a hold | goes by itself |

During a break your screen drifts out of focus into fog that breathes on a
six-second cycle, with a tip on what to do; when it ends, the fog clears and
the screen comes back sharp. Keys go to the break while it is up and return to
your app as soon as it fades out.

The lock countdown is a small card over your live desktop: clicks and keys go
to your apps, so you can save your work. The screen darkens over the last few
seconds, then locks. The lock switches the keyboard to the first `kb_layout`
entry so the password can be typed, and switches the main keyboard back after
the unlock (this uses `jq`).

A stand-up or lock takes the place of the next eye break once its time has
passed, so breaks keep an even rhythm: with eye breaks every 30 min and a lock
every 45 min, the lock comes at 60 min, 120 min, and so on.

Hold `Space` to postpone a break by 5 min. A notification comes a minute
before each break and names it. A stand-up also resets the eye timer; a
lock resets every timer. The blink hint's clock starts over after each break.

A pause lasts `pauseMinutes` (an hour) and ends by itself; resume earlier with
another middle-click. The bar says `paused` and the tooltip says when it ends.

Changing a setting never starts a break at once. If the change brings the
next break closer than the heads-up time (at least a minute), the break moves
out to that and gets its heads-up. A stand-up or lock you switch on, by hand or
with a preset, counts from that moment.

## Settings

Three presets sit at the top of the panel, and one click sets the whole
schedule. They change only the schedule; holds and the bar icon stay as they
are.

| Preset | Eye break | Stand up | Screen lock | Blink hint |
|---|---|---|---|---|
| `20-20-20` | every 20 min, 20 s | off | off | every 10 min |
| `Hourly` (default) | every 20 min, 20 s | every 60 min, 3 min | off | every 10 min |
| `Lock` | every 30 min, 30 s | off | every 45 min | every 10 min |

`20-20-20` is the eye rule of the American Academy of Ophthalmology. `Hourly`
follows OSHA and the UK HSE, who suggest a short break from the screen every
hour. Change any value afterwards and the panel says `custom`.

Below the presets the panel has one row per break: eye break, stand up, lock
screen and blink hint. The icon tile at the left of a row is its switch: lit
means on, crossed out means off, and a break that is off keeps its numbers,
dimmed. The two pills hold how often the break comes (`EVERY`) and how long it
lasts (`FOR`, eye break and stand up only). Hover a pill for `‹ ›`, click an
arrow or scroll the wheel over it to change the value. Lengths of a minute or
more read in minutes. Today's numbers follow, then the hold conditions as chips
(`WAIT WHILE`, a ticked chip is on) and the two bar options (`BAR`). The
buttons at the bottom start an eye break or a stand-up now and pause the timers.

The eye break can be switched off. Slots keep coming every `workMinutes`, so a
stand-up or lock keeps its even rhythm; a slot that would have been an eye break
passes silently and the eye clock starts over. The bar, the tooltip and the
heads-up name the next break that will actually show. With eye break, stand-up
and lock all off, the bar says `off`. Blink hints keep their own clock, and
`breakNow` and the panel's Eye break button still start an eye break by hand.

The lengths you set once (lock
countdown, postpone, idle, heads-up, pause, blink hint length) and the meeting
pattern and calendar file are set in the widget's entry in
`~/.config/omarchy/shell.json`, or with `set` (see Command line). The panel
writes to the same entry.

![Settings panel](assets/panel.png)

<details>
<summary>All keys</summary>

| Key | Default | Meaning |
|---|---|---|
| `eyeEnabled`, `workMinutes` / `breakSeconds` | true, 20 / 20 | Eye break on or off, interval / length; `workMinutes` is also the slot spacing |
| `longEnabled`, `longMinutes` / `longSeconds` | true, 60 / 180 | Stand up |
| `lockEnabled`, `lockMinutes`, `lockCountdownSeconds` | false, 45, 30 | Screen lock |
| `blinkEnabled`, `blinkMinutes` / `blinkHintSeconds` | true, 10 / 2 | Blink hint |
| `barIcon`, `barIconAnimated` | true, true | Eye beside the countdown; it blinks with each hint and every 10 s in the last minute |
| `headsUpSeconds` | 60 | Notice before a break, 0 = off |
| `postponeMinutes` | 5 | What a postpone adds |
| `idleMinutes` | 3 | Away time that stops the timers |
| `pauseMinutes` | 60 | How long a pause lasts, 5 to 480 |
| `pauseOnFullscreen`, `pauseOnMedia`, `pauseOnMicrophone`, `pauseOnVideo`, `pauseOnMeeting`, `pauseOnCalendar`, `pauseOnIdle` | true | Hold conditions, see below |
| `meetingPattern` | Meet, Zoom, Teams, Webex, Jitsi, huddle | Regex over window titles and classes |
| `calendarFile` | `~/.cache/omarchy-google-calendar/events.json` | Calendar events to hold for, see below |

</details>

## Holds

A break that comes due at a bad moment waits a minute at a time instead of
being dropped. It waits while:

- a visible window is fullscreen, or plays a video (the player asks Hyprland
  not to blank the screen);
- an app records the microphone, and for 15 s after, so dictation can finish
  pasting; or a camera or screen share runs through PipeWire; recording a
  speaker's monitor (cava, EasyEffects) does not count;
- a window matches `meetingPattern`, or the calendar has a meeting now;
- you are typing or moving the mouse: the break waits for five quiet seconds,
  at most half a minute;
- you are away.

When a hold ends after a break waited for it, the notification comes then and
the break one heads-up period later, at least a minute. A hold that comes and
goes sends that notification once per break.

While a hold is on, the bar dims, half-shuts the eye and names it in place of
the countdown — `meeting`, `call`, `camera`, `video`, `fullscreen` or
`typing`. The tooltip keeps the countdown and says what will hold the break
("Eye break in 26m — held while: fullscreen window"); once the break is due
and waits, it says so ("Eye break waiting: call in progress").

## Back from away

An absence can be the break: eye breaks after `breakSeconds`, stand-up and lock
after `longSeconds`. Sitting still while reading looks the same as
being away, so when you come back a card in the corner asks **Did you rest?**
**Rested** counts the absence as the breaks it fits, **Not rested** keeps the
timers where they were, and no answer within 10 s counts as rested. The
timers wait while the card is up. A suspend counts as rested without asking.
An absence only counts once a break it covers is at least a third of its
interval away from the last one, so nothing asks after an unlock that just
followed a lock.
Sitting still through a video or a call is watching, not away.

### Calendar

A meeting is a timed, busy event with a join link or other attendees that you
have not declined. Omarchy's Google Calendar plugin writes the default
`calendarFile`; any other source can write the same shape:

```json
{ "events": [ {
  "start": "2026-11-13T09:00:00Z", "end": "2026-11-13T09:30:00Z",
  "allDay": false, "busy": true, "status": "", "joinUrl": "https://…",
  "accountLabel": "you@example.com",
  "attendees": [ { "email": "you@example.com", "status": "accepted" } ]
} ] }
```

`accountLabel` names you among the attendees. The file is re-read whenever it
changes.

## Command line

```
omarchy-shell amsi.omablink status | stats | panel
omarchy-shell amsi.omablink pause | resume | toggle | skip | blink
omarchy-shell amsi.omablink breakNow | longNow | lockNow     # eye break, stand up, lock
omarchy-shell amsi.omablink set <key> <value>     # e.g. set workMinutes 25
omarchy-shell amsi.omablink preset <name>         # 20-20-20, Hourly or Lock
```

Bind any of them in `~/.config/hypr/bindings.lua`.

## Troubleshooting

- **Breaks feel too frequent:** `status` shows the settings actually in use.
- **Breaks never come:** the tooltip says what holds them; a too-broad
  `meetingPattern` holds them forever.
- **Lock rejects the password:** the lock screen needs PAM; check
  `omarchy-shell lock status`.
- **Code changes don't apply:** run `omarchy restart shell`.

Statistics for the last 30 days are kept in `~/.local/state/omarchy/omablink.json`.
Tests: `node test/model-test.cjs`.

[Sponsor](https://github.com/sponsors/vyacheslav-voloshyn) · MIT
