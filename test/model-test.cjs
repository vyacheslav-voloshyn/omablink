// Self-check for the widget's pure math: node test/model-test.cjs
const assert = require("assert")
const Model = require("../Model.js")

// Clamping is the guard against a hand-edited shell.json: 0 minutes would
// fire a break every tick, a negative one never.
assert.strictEqual(Model.clampNumber(20, 20, 1, 240), 20)
assert.strictEqual(Model.clampNumber(0, 20, 1, 240), 1)
assert.strictEqual(Model.clampNumber(-5, 20, 1, 240), 1)
assert.strictEqual(Model.clampNumber(9999, 20, 1, 240), 240)
assert.strictEqual(Model.clampNumber("30", 20, 1, 240), 30)
assert.strictEqual(Model.clampNumber("nonsense", 20, 1, 240), 20)
assert.strictEqual(Model.clampNumber(null, 20, 1, 240), 20)

assert.strictEqual(Model.boolSetting(false, true), false)
assert.strictEqual(Model.boolSetting("false", true), false)
assert.strictEqual(Model.boolSetting(undefined, true), true)
assert.strictEqual(Model.boolSetting("yes", false), false)

assert.strictEqual(Model.stepValue(20, 5, 1, 1, 180), 25)
assert.strictEqual(Model.stepValue(20, 5, -1, 1, 180), 15)
assert.strictEqual(Model.stepValue(23, 5, 1, 1, 180), 25)
assert.strictEqual(Model.stepValue(23, 5, -1, 1, 180), 20)
assert.strictEqual(Model.stepValue(5, 5, -1, 1, 180), 1)
assert.strictEqual(Model.stepValue(180, 5, 1, 1, 180), 180)

assert.strictEqual(Model.tierTip("micro", 0, 5), "Find something at least six metres away")
assert.strictEqual(Model.tierTip("micro", 5, 5), "Let your focus soften on it")
assert.strictEqual(Model.tierTip("micro", 20, 5), "Find something at least six metres away")
assert.strictEqual(Model.tierTip("unknown", 0, 5), Model.tierTip("micro", 0, 5))

// Labels round up, so the bar never shows "0m" while a minute is still left.
assert.strictEqual(Model.formatRemaining(45), "45s")
assert.strictEqual(Model.formatRemaining(59), "59s")
assert.strictEqual(Model.formatRemaining(60), "1m")
assert.strictEqual(Model.formatRemaining(61), "2m")
assert.strictEqual(Model.formatRemaining(1200), "20m")
assert.strictEqual(Model.formatRemaining(3600), "1h")
assert.strictEqual(Model.formatRemaining(3900), "1h 5m")
assert.strictEqual(Model.formatRemaining(-5), "0s")

const allHolds = {
  pauseOnFullscreen: true, pauseOnMedia: true, pauseOnMicrophone: true,
  pauseOnVideo: true, pauseOnMeeting: true, pauseOnCalendar: true,
  meetingPattern: "Google Meet|Zoom Meeting"
}
const holds = (facts, config) => Model.holdReasons(Object.assign({ windows: [], captures: [], events: [], now: 0 }, facts), config || allHolds)
const win = (extra) => Object.assign({ title: "", cls: "", visible: true, fullscreen: 0, inhibitingIdle: false }, extra)

assert.deepStrictEqual(holds({}), [])
// Hidden windows play to nobody; the meeting pattern still matches them,
// because the call usually sits behind whatever is being discussed.
assert.deepStrictEqual(holds({ windows: [win({ visible: false, fullscreen: 1, inhibitingIdle: true })] }), [])
assert.deepStrictEqual(holds({ windows: [win({ visible: false, title: "Google Meet" })] }), ["meeting"])
assert.deepStrictEqual(holds({ windows: [win({ fullscreen: 2, inhibitingIdle: true })] }), ["fullscreen", "media"])
// A broken user regex disables the check instead of throwing every tick.
assert.deepStrictEqual(holds({ windows: [win({ title: "x" })] }, Object.assign({}, allHolds, { meetingPattern: "(" })), [])
// Recording a sink's monitor (cava, EasyEffects) is not a call.
assert.deepStrictEqual(holds({ captures: [{ audio: true, video: false, fromSink: true }] }), [])
assert.deepStrictEqual(holds({ captures: [{ audio: true, video: false, fromSink: false }] }), ["microphone"])
assert.deepStrictEqual(holds({ captures: [{ audio: false, video: true, fromSink: false }] }), ["video"])
// Dictation pastes a few seconds after the recording stops, so the hold
// outlasts the capture by 15 s.
const mic = [{ audio: true, video: false, fromSink: false }]
assert.strictEqual(Model.micSeenAt(mic, 50000, 1000), 50000)
assert.strictEqual(Model.micSeenAt([], 50000, 1000), 1000)
assert.strictEqual(Model.micSeenAt([{ audio: true, video: false, fromSink: true }], 50000, 0), 0)
assert.deepStrictEqual(holds({ captures: mic, micSeenAt: 100000, now: 100000 }), ["microphone"])
assert.deepStrictEqual(holds({ micSeenAt: 100000, now: 114000 }), ["microphone"])
assert.deepStrictEqual(holds({ micSeenAt: 100000, now: 115000 }), [])
assert.deepStrictEqual(holds({ micSeenAt: 0, now: 5000 }), [])
// A wall clock set back must not hold the microphone until it catches up.
assert.deepStrictEqual(holds({ micSeenAt: 100000, now: 40000 }), [])
assert.deepStrictEqual(holds({ micSeenAt: 100000, now: 114000 }, Object.assign({}, allHolds, { pauseOnMicrophone: false })), [])
// Every check obeys its switch.
assert.deepStrictEqual(holds({ windows: [win({ fullscreen: 1, inhibitingIdle: true, title: "Google Meet" })],
  captures: [{ audio: true, video: true, fromSink: false }] }, {}), [])

const at = (iso) => Date.parse(iso)
const meeting = (extra) => Object.assign({
  start: "2026-11-13T09:00:00Z", end: "2026-11-13T09:30:00Z", allDay: false, busy: true, status: "",
  joinUrl: "https://meet.example/abc", accountLabel: "me@example.com",
  attendees: [{ email: "me@example.com", status: "accepted" }, { email: "you@example.com", status: "accepted" }]
}, extra)

assert.strictEqual(Model.calendarMeetingNow([meeting()], at("2026-11-13T09:10:00Z")), true)
// Start inclusive, end exclusive: a back-to-back meeting does not overlap.
assert.strictEqual(Model.calendarMeetingNow([meeting()], at("2026-11-13T09:00:00Z")), true)
assert.strictEqual(Model.calendarMeetingNow([meeting()], at("2026-11-13T09:30:00Z")), false)
assert.strictEqual(Model.calendarMeetingNow([meeting({ allDay: true })], at("2026-11-13T09:10:00Z")), false)
assert.strictEqual(Model.calendarMeetingNow([meeting({ busy: false })], at("2026-11-13T09:10:00Z")), false)
assert.strictEqual(Model.calendarMeetingNow([meeting({ status: "cancelled" })], at("2026-11-13T09:10:00Z")), false)
// A focus block: busy, but no link and nobody else.
assert.strictEqual(Model.calendarMeetingNow([meeting({ joinUrl: "", attendees: [] })], at("2026-11-13T09:10:00Z")), false)
// An in-person meeting has attendees but no link.
assert.strictEqual(Model.calendarMeetingNow([meeting({ joinUrl: "" })], at("2026-11-13T09:10:00Z")), true)
assert.strictEqual(Model.calendarMeetingNow([meeting({
  attendees: [{ email: "ME@example.com", status: "declined" }, { email: "you@example.com", status: "accepted" }]
})], at("2026-11-13T09:10:00Z")), false)
assert.strictEqual(Model.calendarMeetingNow(null, at("2026-11-13T09:10:00Z")), false)
assert.deepStrictEqual(holds({ events: [meeting()], now: at("2026-11-13T09:10:00Z") }), ["calendar"])

// Idle input during a call or a video is watching, not resting; fullscreen
// alone is not, because the screensaver is a fullscreen window.
assert.strictEqual(Model.isWatching(["media"]), true)
assert.strictEqual(Model.isWatching(["fullscreen"]), false)
assert.strictEqual(Model.isWatching([]), false)

// A call in a meeting window also holds the mic and plays video; the bar
// names the meeting.
assert.strictEqual(Model.holdWord(["media", "microphone", "meeting"], false), "meeting")
assert.strictEqual(Model.holdWord(["media", "microphone"], false), "call")
assert.strictEqual(Model.holdWord(["fullscreen", "media"], true), "video")
assert.strictEqual(Model.holdWord([], true), "typing")
assert.strictEqual(Model.holdWord([], false), "")

assert.strictEqual(Model.pauseReasonText(["microphone"]), "call in progress")
assert.strictEqual(Model.pauseReasonText(["meeting"]), "meeting window open")
assert.strictEqual(Model.pauseReasonText(["fullscreen", "video"]), "fullscreen window, camera or screen share")
assert.strictEqual(Model.pauseReasonText([]), "")

// A hold with nothing due holds the next break; a due break waits.
assert.strictEqual(Model.holdStatus("Eye break", 1560, ["fullscreen"], false),
  "Eye break in 26m — held while: fullscreen window")
assert.strictEqual(Model.holdStatus("Lock", 30, ["microphone"], true), "Lock waiting: call in progress")
assert.strictEqual(Model.holdStatus("Eye break", 0, [], true), "Eye break waiting for a pause in typing")
assert.strictEqual(Model.holdStatus("Eye break", 1560, [], false), "Eye break in 26m")

console.log("model-test: ok")

// --- schedule ---------------------------------------------------------------

const settings = {
  workMinutes: 20, breakSeconds: 20,
  longMinutes: 240, longSeconds: 120, longEnabled: true,
  lockMinutes: 45, lockCountdownSeconds: 30, lockEnabled: true
}

assert.strictEqual(Model.dueTier({ micro: 0, long: 0, lock: 0 }, settings), "")
assert.strictEqual(Model.dueTier({ micro: 1200, long: 0, lock: 0 }, settings), "micro")

// Breaks only come at eye-break slots. A lock or long break whose time has
// passed waits for the next slot and takes its place, strongest first.
assert.strictEqual(Model.dueTier({ micro: 1199, long: 0, lock: 2700 }, settings), "")
assert.strictEqual(Model.dueTier({ micro: 1200, long: 0, lock: 2700 }, settings), "lock")
assert.strictEqual(Model.dueTier({ micro: 1200, long: 14400, lock: 2700 }, settings), "lock")
assert.strictEqual(Model.dueTier({ micro: 1200, long: 14400, lock: 0 }, settings), "long")

// A disabled tier never comes due, however long it has been.
const noLock = Object.assign({}, settings, { lockEnabled: false })
assert.strictEqual(Model.dueTier({ micro: 0, long: 0, lock: 99999 }, noLock), "")
assert.strictEqual(Model.dueTier({ micro: 1200, long: 0, lock: 99999 }, noLock), "micro")

// A lock shorter than the eye period still waits for the slot.
const shortLock = Object.assign({}, settings, { lockMinutes: 10 })
assert.strictEqual(Model.dueTier({ micro: 600, long: 0, lock: 600 }, shortLock), "")
assert.strictEqual(Model.dueTier({ micro: 1200, long: 0, lock: 1200 }, shortLock), "lock")

assert.deepStrictEqual(Model.tiersResetBy("micro"), ["micro"])
assert.deepStrictEqual(Model.tiersResetBy("long"), ["long", "micro"])
assert.deepStrictEqual(Model.tiersResetBy("lock"), ["lock", "long", "micro"])

// The heads-up named the eye break; the lock that came due during the typing
// wait takes the next slot instead of this one.
assert.strictEqual(Model.firingTier("lock", "micro", settings), "micro")
assert.strictEqual(Model.firingTier("lock", "lock", settings), "lock")
assert.strictEqual(Model.firingTier("lock", "", settings), "lock")
assert.strictEqual(Model.firingTier("micro", "lock", settings), "micro")
assert.strictEqual(Model.firingTier("micro", "long", Object.assign({}, settings, { longEnabled: false })), "micro")

assert.strictEqual(Model.leadSeconds({ headsUpSeconds: 90 }), 90)
assert.strictEqual(Model.leadSeconds({ headsUpSeconds: 0 }), 60)

// A settings change never brings a break on sooner than the heads-up.
const withHeadsUp = Object.assign({}, settings, { headsUpSeconds: 60 })
const settle = (elapsed, change) => Model.settleSchedule(elapsed, withHeadsUp, Object.assign({}, withHeadsUp, change))
// Switching the lock on after it was off for hours: its clock starts from
// zero, so the next slot stays an eye break instead of a lock a minute away.
const relock = Model.settleSchedule({ micro: 1170, long: 0, lock: 5000 }, noLock, withHeadsUp)
assert.deepStrictEqual(relock, { elapsed: { micro: 1170, long: 0, lock: 0 }, warn: false })
assert.strictEqual(Model.nextTier(relock.elapsed, withHeadsUp), "micro")
assert.deepStrictEqual(Model.settleSchedule({ micro: 100, long: 0, lock: 5000 }, noLock, withHeadsUp),
  { elapsed: { micro: 100, long: 0, lock: 0 }, warn: false })
// The same for a preset that turns the stand-up on after a long day.
const hourly = Object.assign({}, Model.PRESETS[1].settings, { headsUpSeconds: 60 })
const eyesOnly = Object.assign({}, Model.PRESETS[0].settings, { headsUpSeconds: 60 })
assert.strictEqual(Model.settleSchedule({ micro: 1170, long: 28800, lock: 28800 }, eyesOnly, hourly).elapsed.long, 0)
// A tier that stays on keeps its clock.
assert.strictEqual(Model.settleSchedule({ micro: 100, long: 0, lock: 900 }, withHeadsUp,
  Object.assign({}, withHeadsUp, { lockMinutes: 50 })).elapsed.lock, 900)
// Stepping the interval below the time already elapsed.
assert.deepStrictEqual(settle({ micro: 1000, long: 10, lock: 1000 }, { workMinutes: 15 }),
  { elapsed: { micro: 840, long: 10, lock: 1000 }, warn: true })
assert.strictEqual(Model.dueTier(settle({ micro: 1000, long: 10, lock: 1000 }, { workMinutes: 15 }).elapsed,
  Object.assign({}, withHeadsUp, { workMinutes: 15 })), "")
// Lowering the lock inside the last minute turns the slot into a lock.
assert.deepStrictEqual(settle({ micro: 1170, long: 0, lock: 1170 }, { lockMinutes: 20 }).elapsed,
  { micro: 1140, long: 0, lock: 1170 })
// An unrelated change inside the last minute moves nothing and keeps the heads-up.
assert.deepStrictEqual(settle({ micro: 1170, long: 0, lock: 100 }, { blinkMinutes: 3 }),
  { elapsed: { micro: 1170, long: 0, lock: 100 }, warn: false })
// A longer interval needs a new heads-up later, but nothing moves.
assert.deepStrictEqual(settle({ micro: 1170, long: 0, lock: 100 }, { workMinutes: 30 }),
  { elapsed: { micro: 1170, long: 0, lock: 100 }, warn: true })

assert.strictEqual(Model.tierDuration("micro", settings), 20)
assert.strictEqual(Model.tierDuration("long", settings), 120)

// An absence rests every enabled tier whose break fits in it: the eye break
// after breakSeconds, the long break and the lock after a stand-up's length.
assert.deepStrictEqual(Model.tiersRestedBy(19, settings), [])
assert.deepStrictEqual(Model.tiersRestedBy(20, settings), ["micro"])
assert.deepStrictEqual(Model.tiersRestedBy(119, settings), ["micro"])
assert.deepStrictEqual(Model.tiersRestedBy(120, settings), ["micro", "long", "lock"])
assert.deepStrictEqual(Model.tiersRestedBy(120, noLock), ["micro", "long"])
const longEyeBreak = Object.assign({}, settings, { breakSeconds: 300, longSeconds: 60 })
assert.deepStrictEqual(Model.tiersRestedBy(60, longEyeBreak), ["micro", "long", "lock"])
assert.deepStrictEqual(Model.tiersRestedBy(60, Object.assign({}, longEyeBreak, { longEnabled: false, lockEnabled: false })), [])

// Coming back, the rest is asked for unless the machine was asleep.
// Only when a tier it rests is a third through its period: after a lock
// every clock is near zero and there is nothing to credit.
const eye30 = Object.assign({}, settings, { workMinutes: 30 })
const all = (seconds) => ({ micro: seconds, long: seconds, lock: seconds })
assert.deepStrictEqual(Model.restOnReturn(10, false, eye30, all(900)), { tiers: [], ask: false })
assert.deepStrictEqual(Model.restOnReturn(600, false, eye30, all(180)), { tiers: [], ask: false })
assert.deepStrictEqual(Model.restOnReturn(30, false, eye30, { micro: 900, long: 900, lock: 900 }), { tiers: ["micro"], ask: true })
assert.deepStrictEqual(Model.restOnReturn(30, false, eye30, { micro: 599, long: 0, lock: 0 }), { tiers: [], ask: false })
assert.deepStrictEqual(Model.restOnReturn(600, false, eye30, { micro: 60, long: 60, lock: 2700 }),
  { tiers: ["micro", "long", "lock"], ask: true })
assert.deepStrictEqual(Model.restOnReturn(600, true, eye30, all(900)), { tiers: ["micro", "long", "lock"], ask: false })
assert.deepStrictEqual(Model.restOnReturn(600, true, eye30, all(180)), { tiers: [], ask: false })

// The label counts down to the next slot, and names what that slot will be.
assert.strictEqual(Model.secondsToNext({ micro: 0, long: 0, lock: 0 }, settings), 1200)
assert.strictEqual(Model.secondsToNext({ micro: 1190, long: 0, lock: 2695 }, settings), 10)
assert.strictEqual(Model.secondsToNext({ micro: 9999, long: 0, lock: 0 }, settings), 0)
assert.strictEqual(Model.nextTier({ micro: 0, long: 0, lock: 0 }, settings), "micro")
assert.strictEqual(Model.nextTier({ micro: 0, long: 0, lock: 1500 }, settings), "lock")
assert.strictEqual(Model.nextTier({ micro: 0, long: 0, lock: 1499 }, settings), "micro")
assert.strictEqual(Model.nextLabel("micro"), "Eye break")
assert.strictEqual(Model.nextLabel("long"), "Stand up")
assert.strictEqual(Model.nextLabel("lock"), "Lock")

// Deferring or postponing moves the slot and leaves a pending lock pending.
assert.deepStrictEqual(Model.slotIn({ micro: 1250, long: 5, lock: 2800 }, settings, 60), { micro: 1140, long: 5, lock: 2800 })
assert.strictEqual(Model.dueTier(Model.slotIn({ micro: 1250, long: 0, lock: 2800 }, settings, 60), settings), "")
assert.strictEqual(Model.nextTier(Model.slotIn({ micro: 1250, long: 0, lock: 2800 }, settings, 60), settings), "lock")
assert.strictEqual(Model.nextTier(Model.slotIn({ micro: 1250, long: 14400, lock: 0 }, settings, 300), settings), "long")
assert.strictEqual(Model.slotIn({ micro: 10, long: 0, lock: 0 }, settings, 5000).micro, 0)
// A long break started by hand and postponed comes back as a long break,
// though its own clock has not reached its period.
assert.strictEqual(Model.nextTier(Model.slotIn({ micro: 500, long: 100, lock: 0 }, settings, 300, "long"), settings), "long")
assert.deepStrictEqual(Model.slotIn({ micro: 500, long: 100, lock: 0 }, settings, 300, "micro"), { micro: 900, long: 100, lock: 0 })

// The eye break can be off. Slots keep their rhythm, an eye slot passes
// silently, and the stand-up and lock still only come at slots.
const eyeOff = Object.assign({}, settings, { eyeEnabled: false, longMinutes: 50, lockEnabled: false })
const idle = { micro: 0, long: 0, lock: 0 }
assert.strictEqual(Model.passesSilently(Model.dueTier({ micro: 1200, long: 0, lock: 0 }, eyeOff), eyeOff), true)
assert.strictEqual(Model.passesSilently(Model.dueTier({ micro: 1200, long: 0, lock: 0 }, settings), settings), false)
assert.strictEqual(Model.passesSilently(Model.dueTier({ micro: 1200, long: 3000, lock: 0 }, eyeOff), eyeOff), false)
assert.strictEqual(Model.dueTier({ micro: 1200, long: 3000, lock: 0 }, eyeOff), "long")
// The pass restarts the eye clock, so the next slot is a full interval away.
assert.strictEqual(Model.secondsToNext({ micro: 0, long: 1200, lock: 0 }, eyeOff), 1200)
// A 50 min stand-up lands on the 60 min slot, never at 50 min.
assert.deepStrictEqual(Model.nextBreak(idle, eyeOff), { kind: "long", seconds: 3600 })
assert.deepStrictEqual(Model.nextBreak({ micro: 600, long: 600, lock: 0 }, eyeOff), { kind: "long", seconds: 3000 })
assert.deepStrictEqual(Model.nextBreak({ micro: 0, long: 3000, lock: 0 }, eyeOff), { kind: "long", seconds: 1200 })
// Lock wins a shared slot; an earlier stand-up slot beats a later lock.
assert.deepStrictEqual(Model.nextBreak(idle, Object.assign({}, eyeOff, { lockEnabled: true, lockMinutes: 60 })), { kind: "lock", seconds: 3600 })
assert.deepStrictEqual(Model.nextBreak(idle, Object.assign({}, eyeOff, { lockEnabled: true, lockMinutes: 90 })), { kind: "long", seconds: 3600 })
// Eye break on: the next slot, as before.
assert.deepStrictEqual(Model.nextBreak({ micro: 0, long: 0, lock: 1500 }, settings), { kind: "lock", seconds: 1200 })
// Eye, stand-up and lock all off: no next break.
const allOff = Object.assign({}, settings, { eyeEnabled: false, longEnabled: false, lockEnabled: false })
assert.deepStrictEqual(Model.nextBreak(idle, allOff), { kind: "", seconds: Infinity })
// Switching the eye off moves the next break to the stand-up without bringing it closer.
assert.deepStrictEqual(Model.settleSchedule({ micro: 100, long: 0, lock: 0 }, Object.assign({}, eyeOff, { eyeEnabled: true }), eyeOff).warn, true)
// A rest is not worth asking about for a tier that is off, however far its clock has run.
assert.deepStrictEqual(Model.restOnReturn(300, false, eyeOff, { micro: 500, long: 30, lock: 0 }), { tiers: [], ask: false })
assert.deepStrictEqual(Model.restOnReturn(300, false, eyeOff, { micro: 0, long: 1500, lock: 0 }), { tiers: ["micro", "long"], ask: true })
// An absence shorter than a stand-up rests nothing when the eye break is off.
assert.deepStrictEqual(Model.tiersRestedBy(60, eyeOff), [])
assert.deepStrictEqual(Model.tiersRestedBy(120, eyeOff), ["micro", "long"])

// --- statistics -------------------------------------------------------------

assert.strictEqual(Model.dayKey(new Date(2026, 8, 10)), "2026-09-10")
assert.strictEqual(Model.dayKey(new Date(2026, 0, 5)), "2026-01-05")

const fresh = Model.emptyDay("2026-09-10")
assert.strictEqual(fresh.micro, 0)
assert.strictEqual(fresh.screenSeconds, 0)

// A record written by an older version, or hand-edited, must not poison the
// arithmetic with undefined or negatives.
const partial = Model.normalizeDay({ date: "2026-09-10", micro: 4, screenSeconds: -20 }, "2026-09-10")
assert.strictEqual(partial.micro, 4)
assert.strictEqual(partial.long, 0)
assert.strictEqual(partial.screenSeconds, 0)

let day = Model.bumpDay(fresh, "micro")
day = Model.bumpDay(day, "micro")
day = Model.bumpDay(day, "screenSeconds", 60)
day = Model.bumpDay(day, "unknownField")
assert.strictEqual(day.micro, 2)
assert.strictEqual(day.screenSeconds, 60)
assert.strictEqual(day.unknownField, undefined)

// Today's record replaces the stored one for the same date instead of
// appending a second row for it.
const history = Model.mergeHistory(
  [{ date: "2026-09-08", micro: 1 }, { date: "2026-09-10", micro: 1 }],
  Model.bumpDay(Model.emptyDay("2026-09-10"), "micro", 7)
)
assert.strictEqual(history.length, 2)
assert.strictEqual(history[1].date, "2026-09-10")
assert.strictEqual(history[1].micro, 7)

const capped = Model.mergeHistory(
  Array.from({ length: 40 }, (_, i) => ({ date: "2026-08-" + String(i + 1).padStart(2, "0"), micro: i })),
  Model.emptyDay("2026-09-10"),
  30
)
assert.strictEqual(capped.length, 30)
assert.strictEqual(capped[capped.length - 1].date, "2026-09-10")

assert.strictEqual(Model.formatDuration(0), "0m")
assert.strictEqual(Model.formatDuration(90), "2m")
assert.strictEqual(Model.formatDuration(3600), "1h 00m")
assert.strictEqual(Model.formatDuration(7 * 3600 + 25 * 60), "7h 25m")
assert.strictEqual(Model.formatDuration(7140), "1h 59m")
assert.strictEqual(Model.formatDuration(7170), "2h 00m")
assert.strictEqual(Model.formatDuration(3570), "1h 00m")

assert.strictEqual(Model.clockTime(new Date(2026, 10, 30, 14, 5).getTime()), "14:05")
assert.strictEqual(Model.clockTime(new Date(2026, 10, 30, 9, 30).getTime()), "09:30")

console.log("schedule + stats: ok")

// Presets: an empty shell.json entry is the default preset, values typed in
// through `set` arrive as strings, and a disabled tier's numbers do not count.
const preset = (name) => Model.PRESETS.find((p) => p.name === name).settings
assert.deepStrictEqual(Model.PRESETS.map((p) => p.name), ["20-20-20", "Hourly", "Lock"])
assert.deepStrictEqual(Model.DEFAULTS, preset("Hourly"))
for (const p of Model.PRESETS) assert.deepStrictEqual(Object.keys(p.settings).sort(), Model.PRESET_KEYS.slice().sort())
assert.strictEqual(Model.matchPreset({}), "Hourly")
assert.strictEqual(Model.matchPreset(preset("Lock")), "Lock")
assert.strictEqual(Model.matchPreset(preset("20-20-20")), "20-20-20")
assert.strictEqual(Model.matchPreset(Object.assign({}, preset("20-20-20"), { lockMinutes: 50 })), "20-20-20")
assert.strictEqual(Model.matchPreset(Object.assign({}, preset("Hourly"), { workMinutes: 25 })), "")
assert.strictEqual(Model.matchPreset(Object.assign({}, preset("Hourly"), { workMinutes: "20", lockEnabled: "false" })), "Hourly")
assert.strictEqual(Model.matchPreset({ lockEnabled: true }), "")
assert.strictEqual(Model.matchPreset({ workMinutes: 30, breakSeconds: 30, longEnabled: false, lockEnabled: true }), "Lock")
// The eye break is part of every preset; a key never stored reads as on.
assert.strictEqual(Model.PRESET_KEYS.includes("eyeEnabled"), true)
for (const p of Model.PRESETS) assert.strictEqual(p.settings.eyeEnabled, true)
assert.strictEqual(Model.matchPreset(Object.assign({}, preset("Hourly"), { eyeEnabled: undefined })), "Hourly")
assert.strictEqual(Model.matchPreset(Object.assign({}, preset("Hourly"), { eyeEnabled: false })), "")
assert.strictEqual(Model.matchPreset(Object.assign({}, preset("20-20-20"), { eyeEnabled: "false" })), "")
assert.strictEqual(Model.presetNamed("hourly").name, "Hourly")
assert.strictEqual(Model.presetNamed(" LOCK ").name, "Lock")
assert.strictEqual(Model.presetNamed("x"), null)
assert.strictEqual(Model.presetNamed(undefined), null)
console.log("presets: ok")
