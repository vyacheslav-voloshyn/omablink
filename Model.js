// Pure timer and formatting math for the Look Away widget. Kept free of Qt
// types so it can run under node (test/model-test.cjs); the QML owns timers,
// windows and the pause detectors.

// Settings come from a hand-edited shell.json entry, so every number is
// clamped rather than trusted: a zero work interval would fire a break every
// tick, and a negative one would never fire at all.
function clampNumber(value, fallback, min, max) {
  // null, undefined and "" are "not set", not zero: Number(null) is 0, which
  // would silently clamp to the minimum instead of using the default.
  if (value === null || value === undefined || value === "") return fallback
  var number = Number(value)
  if (!isFinite(number)) return fallback
  return Math.min(max, Math.max(min, Math.round(number)))
}

// One press of a schedule stepper. Snaps to the step grid first, so a
// hand-edited 23 goes to 20 or 25 rather than 18 or 28.
function stepValue(value, step, direction, min, max) {
  var snapped = direction > 0
    ? Math.floor(value / step) * step + step
    : Math.ceil(value / step) * step - step
  return Math.max(min, Math.min(max, snapped))
}

function boolSetting(value, fallback) {
  if (value === true || value === false) return value
  if (value === "true") return true
  if (value === "false") return false
  return fallback
}

// Bar labels are read at a glance, so only the largest unit that still says
// something useful is shown.
function formatRemaining(seconds) {
  var total = Math.max(0, Math.round(Number(seconds) || 0))
  if (total < 60) return total + "s"
  var minutes = Math.ceil(total / 60)
  if (minutes < 60) return minutes + "m"
  var hours = Math.floor(minutes / 60)
  var rest = minutes % 60
  return rest === 0 ? hours + "h" : hours + "h " + rest + "m"
}

// ---------------------------------------------------------------------------
// Holds: reasons a due break waits instead of covering the screen.
//
// The QML gathers plain facts from Hyprland, PipeWire and the calendar cache;
// deciding what they mean lives here so it runs under node.
//
//   facts.windows   [{ title, cls, visible, fullscreen, inhibitingIdle }]
//   facts.captures  [{ audio, video, fromSink }] — active capture links only
//   facts.events    calendar events, see calendarMeetingNow
//   facts.now       epoch milliseconds
// ---------------------------------------------------------------------------

function windowMatches(pattern, window) {
  if (!pattern) return false
  var re
  try {
    re = new RegExp(pattern, "i")
  } catch (error) {
    return false
  }
  return re.test(window.title || "") || re.test(window.cls || "")
}

// A meeting is a timed, busy event with someone to meet: a join link or other
// attendees. Focus blocks and all-day markers are busy too, but nobody is on
// the other end, so the eyes still get their break. An invitation you declined
// stays on the calendar and must not hold anything.
function calendarMeetingNow(events, now) {
  var list = events || []
  for (var i = 0; i < list.length; i++) {
    var event = list[i]
    if (!event || event.allDay || event.busy === false || event.status === "cancelled") continue
    var start = Date.parse(event.start)
    var end = Date.parse(event.end)
    if (!(start <= now && now < end)) continue
    var attendees = Array.isArray(event.attendees) ? event.attendees : []
    if (!event.joinUrl && attendees.length < 2) continue
    var self = String(event.accountLabel || "").toLowerCase()
    var declined = false
    for (var j = 0; j < attendees.length; j++)
      if (self !== "" && String(attendees[j].email || "").toLowerCase() === self
          && attendees[j].status === "declined") declined = true
    if (!declined) return true
  }
  return false
}

// Dictation pastes its text a few seconds after the recording stops; a break
// that opens in that gap takes the paste. The hold outlasts the capture.
var MIC_TAIL_MS = 15000

// Capturing a sink's monitor is a visualiser or an effects chain, not a call.
function micCapturing(captures) {
  var list = captures || []
  for (var i = 0; i < list.length; i++) if (list[i].audio && !list[i].fromSink) return true
  return false
}

// When the microphone was last seen recording, carried between samples.
function micSeenAt(captures, now, previous) {
  return micCapturing(captures) ? now : (previous || 0)
}

function holdReasons(facts, config) {
  var reasons = []
  var windows = facts.windows || []
  var captures = facts.captures || []
  var add = function (reason) { if (reasons.indexOf(reason) === -1) reasons.push(reason) }

  for (var i = 0; i < windows.length; i++) {
    var w = windows[i]
    // A window on a hidden workspace plays to nobody.
    if (!w.visible) continue
    if (config.pauseOnFullscreen && w.fullscreen) add("fullscreen")
    // Players ask the compositor not to blank the screen while a video runs;
    // that request is the "someone is watching" signal.
    if (config.pauseOnMedia && w.inhibitingIdle) add("media")
  }
  if (config.pauseOnMeeting)
    for (var k = 0; k < windows.length; k++)
      if (windowMatches(config.meetingPattern, windows[k])) add("meeting")

  var micAt = Number(facts.micSeenAt) || 0
  if (config.pauseOnMicrophone
      && (micCapturing(captures) || (micAt > 0 && facts.now >= micAt && facts.now - micAt < MIC_TAIL_MS))) add("microphone")
  for (var c = 0; c < captures.length; c++)
    if (config.pauseOnVideo && captures[c].video) add("video")

  if (config.pauseOnCalendar && calendarMeetingNow(facts.events, facts.now)) add("calendar")
  return reasons
}

// Holds that mean someone is looking at the screen without touching it. Idle
// input under them is not an absence, and must not count as a rested break.
// Fullscreen alone is not one: the lock screen's screensaver is fullscreen.
var WATCHING = ["media", "microphone", "video", "meeting", "calendar"]

function isWatching(reasons) {
  var list = reasons || []
  for (var i = 0; i < list.length; i++) if (WATCHING.indexOf(list[i]) !== -1) return true
  return false
}

// One word for the bar, strongest reason first: a meeting usually also holds
// the microphone and plays video, and "meeting" is the one that explains it.
var BAR_WORDS = [
  ["calendar", "meeting"], ["meeting", "meeting"], ["microphone", "call"],
  ["video", "camera"], ["media", "video"], ["fullscreen", "fullscreen"]
]

function holdWord(reasons, typing) {
  var list = reasons || []
  for (var i = 0; i < BAR_WORDS.length; i++)
    if (list.indexOf(BAR_WORDS[i][0]) !== -1) return BAR_WORDS[i][1]
  return typing ? "typing" : ""
}

var REASON_LABELS = {
  fullscreen: "fullscreen window",
  media: "video playing",
  microphone: "call in progress",
  video: "camera or screen share",
  meeting: "meeting window open",
  calendar: "meeting in calendar"
}

function pauseReasonText(reasons) {
  var list = reasons || []
  var labels = []
  for (var i = 0; i < list.length; i++)
    if (REASON_LABELS[list[i]]) labels.push(REASON_LABELS[list[i]])
  return labels.join(", ")
}

// The status line under a hold. While nothing is due, the hold only stands
// to hold the next break, so the countdown leads; once a break is due and
// waits, the countdown is gone and the reason is the news.
function holdStatus(label, seconds, reasons, waiting) {
  var held = pauseReasonText(reasons)
  if (waiting) return label + " waiting" + (held !== "" ? ": " + held : " for a pause in typing")
  var next = label + " in " + formatRemaining(seconds)
  return held !== "" ? next + " — held while: " + held : next
}

if (typeof module !== "undefined") {
  module.exports = {
    clampNumber: clampNumber,
    boolSetting: boolSetting,
    stepValue: stepValue,
    formatRemaining: formatRemaining,
    calendarMeetingNow: calendarMeetingNow,
    micSeenAt: micSeenAt,
    holdReasons: holdReasons,
    isWatching: isWatching,
    holdWord: holdWord,
    pauseReasonText: pauseReasonText,
    holdStatus: holdStatus
  }
}

// ---------------------------------------------------------------------------
// Multi-tier schedule.
//
// Each tier keeps "seconds since it last completed": the 20-second eye break,
// a longer stand-up break and a screen lock. Breaks only come at eye-break
// slots, every workMinutes; a lock or long break whose own period has passed
// is pending and takes the place of the next eye break. Tiers that do not
// divide each other would otherwise land minutes apart. The blink hint runs
// on its own clock in the widget.
//
// The eye break can be switched off. Slots keep coming every workMinutes so
// the stand-up and the lock keep their rhythm; a slot that would have been an
// eye break passes silently and restarts the eye clock.
// ---------------------------------------------------------------------------

// Strongest first: when several tiers are pending at a slot, the lock wins,
// because it covers the eye rest anyway. Order matters and is the whole point
// of this list.
var TIERS = ["lock", "long", "micro"]

function tierPeriod(kind, settings) {
  if (kind === "lock") return settings.lockMinutes * 60
  if (kind === "long") return settings.longMinutes * 60
  return settings.workMinutes * 60
}

function tierEnabled(kind, settings) {
  if (kind === "lock") return settings.lockEnabled === true
  if (kind === "long") return settings.longEnabled === true
  return settings.eyeEnabled !== false
}

// Which break is due, given seconds elapsed per tier. "" means none: the eye
// slot has not come yet, whatever the other tiers say.
function dueTier(elapsed, settings) {
  if ((elapsed.micro || 0) < tierPeriod("micro", settings)) return ""
  for (var i = 0; i < TIERS.length; i++) {
    var kind = TIERS[i]
    if (!tierEnabled(kind, settings)) continue
    if ((elapsed[kind] || 0) >= tierPeriod(kind, settings)) return kind
  }
  return "micro"
}

// A slot that would be an eye break while the eye break is off: nothing is
// shown, and the eye clock starts over as if the break had happened.
function passesSilently(due, settings) {
  return due === "micro" && !tierEnabled("micro", settings)
}

// What the next slot will be, judged by every clock as it will stand then.
function nextTier(elapsed, settings) {
  var ahead = secondsToNext(elapsed, settings)
  return dueTier({
    micro: (elapsed.micro || 0) + ahead,
    long: (elapsed.long || 0) + ahead,
    lock: (elapsed.lock || 0) + ahead
  }, settings)
}

// The next break that will actually show and the seconds until it. With the
// eye break on that is the next slot. With it off, slots pass silently until
// one finds the stand-up or the lock pending; kind is "" when no break is on.
function nextBreak(elapsed, settings) {
  var ahead = secondsToNext(elapsed, settings)
  if (tierEnabled("micro", settings)) return { kind: nextTier(elapsed, settings), seconds: ahead }
  var slot = tierPeriod("micro", settings)
  var best = { kind: "", seconds: Infinity }
  for (var i = 0; i < TIERS.length; i++) {
    var kind = TIERS[i]
    if (!tierEnabled(kind, settings)) continue
    var missing = tierPeriod(kind, settings) - (elapsed[kind] || 0) - ahead
    var seconds = ahead + (missing > 0 ? Math.ceil(missing / slot) * slot : 0)
    if (seconds < best.seconds) best = { kind: kind, seconds: seconds }
  }
  return best
}

// A copy of `elapsed` whose next slot comes in `seconds`. Only the eye clock
// moves, so a lock or long break that is pending stays pending. `kind`, when
// given, is made pending too: a long break started by hand has not reached
// its period, and postponing it must not turn it into an eye break.
function slotIn(elapsed, settings, seconds, kind) {
  var next = {
    micro: Math.max(0, tierPeriod("micro", settings) - seconds),
    long: elapsed.long || 0,
    lock: elapsed.lock || 0
  }
  if (kind === "long" || kind === "lock")
    next[kind] = Math.max(next[kind], tierPeriod(kind, settings))
  return next
}

// A longer rest also satisfies the shorter ones: standing up for two minutes
// rested the eyes, and a lock rested everything. Without this the overlay
// would reappear seconds after a long break.
function tiersResetBy(kind) {
  if (kind === "lock") return ["lock", "long", "micro"]
  if (kind === "long") return ["long", "micro"]
  return ["micro"]
}

// An absence already was the break for every tier whose rest fits in it, so
// it counts instead of queueing one for the moment you sit back down: the
// eye break after breakSeconds, the long break and the lock after a
// stand-up's length. A stand-up rests the eyes too, even when the eye break
// is set longer than the stand-up.
function tiersRestedBy(awaySeconds, settings) {
  var away = Math.round(Number(awaySeconds) || 0)
  var longer = []
  if (away >= settings.longSeconds) {
    if (tierEnabled("long", settings)) longer.push("long")
    if (tierEnabled("lock", settings)) longer.push("lock")
  }
  var eyeRested = tierEnabled("micro", settings) && away >= settings.breakSeconds
  var rested = eyeRested || longer.length > 0 ? ["micro"] : []
  return rested.concat(longer)
}

// Coming back from an absence: which tiers it rested, and whether to ask.
// Reading without touching anything looks the same as being away, so the
// rest is asked for. A suspend leaves no doubt: nobody reads a sleeping
// screen. A rest is only worth crediting once some tier it covers is a third
// through its period; right after a lock every clock is near zero, and the
// question after the unlock would gain nothing.
function restOnReturn(awaySeconds, suspended, settings, elapsed) {
  var tiers = tiersRestedBy(awaySeconds, settings)
  var worth = false
  for (var i = 0; i < tiers.length; i++)
    if (tierEnabled(tiers[i], settings) && (elapsed[tiers[i]] || 0) * 3 >= tierPeriod(tiers[i], settings)) worth = true
  if (!worth) return { tiers: [], ask: false }
  return { tiers: tiers, ask: !suspended }
}

// The least warning a break gets once something else moved it: the end of a
// hold, a settings change. A heads-up turned off still leaves a minute.
function leadSeconds(settings) {
  return Math.max(Number(settings.headsUpSeconds) || 0, 60)
}

// A settings change must not bring a break on at once. When the next slot
// moved or changed tier and now comes sooner than the lead, it is put one
// lead away. `warn` says a heads-up already sent no longer fits the slot.
//
// A tier switched on starts its clock from zero. Its clock kept running while
// it was off, so after a long day a one-click preset would otherwise bring a
// lock, which cannot be skipped, a minute after the click.
function settleSchedule(elapsed, before, after) {
  var next = { micro: elapsed.micro || 0, long: elapsed.long || 0, lock: elapsed.lock || 0 }
  var tiers = ["long", "lock"]
  for (var i = 0; i < tiers.length; i++)
    if (!tierEnabled(tiers[i], before) && tierEnabled(tiers[i], after)) next[tiers[i]] = 0
  var was = nextBreak(elapsed, before)
  var now = nextBreak(next, after)
  var nowIn = now.seconds
  var changed = nowIn !== was.seconds || was.kind !== now.kind
  if (changed && nowIn < leadSeconds(after)) next = slotIn(next, after, leadSeconds(after))
  return { elapsed: next, warn: changed }
}

// The tier a slot fires as. Every clock keeps running through the typing
// wait and the hold retries, so a lock can come due after the heads-up named
// an eye break; the slot keeps the named tier and the lock takes the next.
function firingTier(due, named, settings) {
  if (!named || !tierEnabled(named, settings)) return due
  return TIERS.indexOf(named) > TIERS.indexOf(due) ? named : due
}

function tierDuration(kind, settings) {
  if (kind === "long") return settings.longSeconds
  if (kind === "lock") return settings.lockCountdownSeconds
  return settings.breakSeconds
}

var TIER_TITLES = {
  micro: "Look far away",
  long: "Stand up",
  lock: "Locking the screen"
}

// What to do with the break, one line at a time. The eye-break lines are the
// 20-20-20 exercise itself: refocus far, then relax the muscles that hold the
// near focus.
var TIER_TIPS = {
  micro: [
    "Find something at least six metres away",
    "Let your focus soften on it",
    "Blink slowly, a few times",
    "Relax your jaw and shoulders"
  ],
  long: [
    "Get up from the chair",
    "Roll your shoulders back, slowly",
    "Walk to the window, or refill your water",
    "Look outside, as far as you can see"
  ],
  lock: [
    "Save what you are working on",
    "Stand up and step away",
    "The screen locks when the line runs out"
  ]
}

function tierTitle(kind) {
  return TIER_TITLES[kind] || TIER_TITLES.micro
}

// Names for the coming slot in the bar tooltip and the panel header.
var NEXT_LABELS = {
  micro: "Eye break",
  long: "Stand up",
  lock: "Lock"
}

function nextLabel(kind) {
  return NEXT_LABELS[kind] || NEXT_LABELS.micro
}

// The tip shown `elapsed` seconds into a break, changing every `period`
// seconds and wrapping round, so a long break cycles rather than running out.
function tierTip(kind, elapsed, period) {
  var tips = TIER_TIPS[kind] || TIER_TIPS.micro
  var step = Math.max(1, Math.round(Number(period) || 1))
  var index = Math.floor(Math.max(0, Number(elapsed) || 0) / step) % tips.length
  return tips[index]
}

// Seconds until the next slot, for the bar label.
function secondsToNext(elapsed, settings) {
  return Math.max(0, tierPeriod("micro", settings) - (elapsed.micro || 0))
}

// ---------------------------------------------------------------------------
// Daily statistics. One record per calendar day, kept in a small JSON file so
// the numbers survive a shell restart; the widget only ever touches today's.
// ---------------------------------------------------------------------------

var STAT_FIELDS = ["micro", "long", "locks", "skipped", "postponed", "deferred", "blinks", "screenSeconds"]

function dayKey(date) {
  var d = date || new Date()
  var month = d.getMonth() + 1
  var day = d.getDate()
  return d.getFullYear() + "-" + (month < 10 ? "0" : "") + month + "-" + (day < 10 ? "0" : "") + day
}

function emptyDay(key) {
  var day = { date: String(key || "") }
  for (var i = 0; i < STAT_FIELDS.length; i++) day[STAT_FIELDS[i]] = 0
  return day
}

// Anything the file is missing (an older version wrote fewer fields, a hand
// edit dropped one) reads as zero rather than as undefined arithmetic.
function normalizeDay(raw, key) {
  var day = emptyDay(key)
  if (!raw || typeof raw !== "object") return day
  for (var i = 0; i < STAT_FIELDS.length; i++) {
    var field = STAT_FIELDS[i]
    var value = Number(raw[field])
    day[field] = isFinite(value) && value > 0 ? Math.round(value) : 0
  }
  day.date = String(raw.date || key || "")
  return day
}

function bumpDay(day, field, amount) {
  var next = normalizeDay(day, day ? day.date : "")
  if (STAT_FIELDS.indexOf(field) === -1) return next
  next[field] += amount === undefined ? 1 : Math.round(Number(amount) || 0)
  if (next[field] < 0) next[field] = 0
  return next
}

// History is capped: this is a habit tracker, not a time series, and an
// unbounded file would be read on every shell start forever.
function mergeHistory(history, day, limit) {
  var max = limit === undefined ? 30 : limit
  var list = []
  var source = Array.isArray(history) ? history : []
  for (var i = 0; i < source.length; i++) {
    var entry = normalizeDay(source[i], source[i] ? source[i].date : "")
    if (entry.date !== "" && entry.date !== day.date) list.push(entry)
  }
  list.push(normalizeDay(day, day.date))
  list.sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0 })
  return list.slice(Math.max(0, list.length - max))
}

// Rounded to the minute before splitting, so 1h 59m 30s reads "2h 00m".
function formatDuration(seconds) {
  var total = Math.round(Math.max(0, Number(seconds) || 0) / 60)
  var hours = Math.floor(total / 60)
  var minutes = total % 60
  if (hours === 0) return minutes + "m"
  return hours + "h " + (minutes < 10 ? "0" : "") + minutes + "m"
}

// "14:05" in local time, for "paused until".
function clockTime(epochMs) {
  var d = new Date(epochMs)
  var h = d.getHours()
  var m = d.getMinutes()
  return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m
}

// ---------------------------------------------------------------------------
// Presets.
//
// A preset is a whole break schedule. The current one is derived from the
// settings, never stored, so a hand edit or a stepper simply turns it into
// "custom". Holds, the bar icon and the lengths set once in shell.json are
// not part of any preset: they describe the desk, not the regimen.
//
// 20-20-20 is the AAO eye rule. Hourly follows OSHA and HSE (a short break
// from the screen every hour), with 3 minutes instead of 5 because the stand-up
// is a fullscreen break. Disabled tiers keep valid numbers so turning one on
// by hand starts from something sensible.
// ---------------------------------------------------------------------------

var PRESET_KEYS = ["eyeEnabled", "workMinutes", "breakSeconds", "longEnabled", "longMinutes", "longSeconds",
                   "lockEnabled", "lockMinutes", "blinkEnabled", "blinkMinutes"]

var PRESETS = [
  { name: "20-20-20", settings: {
    eyeEnabled: true, workMinutes: 20, breakSeconds: 20, longEnabled: false, longMinutes: 240, longSeconds: 120,
    lockEnabled: false, lockMinutes: 45, blinkEnabled: true, blinkMinutes: 10 } },
  { name: "Hourly", settings: {
    eyeEnabled: true, workMinutes: 20, breakSeconds: 20, longEnabled: true, longMinutes: 60, longSeconds: 180,
    lockEnabled: false, lockMinutes: 45, blinkEnabled: true, blinkMinutes: 10 } },
  { name: "Lock", settings: {
    eyeEnabled: true, workMinutes: 30, breakSeconds: 30, longEnabled: false, longMinutes: 240, longSeconds: 120,
    lockEnabled: true, lockMinutes: 45, blinkEnabled: true, blinkMinutes: 10 } }
]

var DEFAULTS = PRESETS[1].settings

function presetNamed(name) {
  var wanted = String(name === undefined || name === null ? "" : name).trim().toLowerCase()
  for (var i = 0; i < PRESETS.length; i++)
    if (PRESETS[i].name.toLowerCase() === wanted) return PRESETS[i]
  return null
}

// Each key with the widget's own fallback, so an entry that never stored a
// key reads the same here as in the timers.
function schedulePart(settings) {
  var out = {}
  for (var i = 0; i < PRESET_KEYS.length; i++) {
    var key = PRESET_KEYS[i]
    var raw = settings ? settings[key] : undefined
    out[key] = typeof DEFAULTS[key] === "boolean"
      ? boolSetting(raw, DEFAULTS[key])
      : clampNumber(raw, DEFAULTS[key], 1, 100000)
  }
  return out
}

// The interval and length of a tier that is off do not change the schedule,
// so they do not decide the match either.
function sameSchedule(a, b) {
  if (a.workMinutes !== b.workMinutes || a.breakSeconds !== b.breakSeconds) return false
  if (a.eyeEnabled !== b.eyeEnabled || a.longEnabled !== b.longEnabled || a.lockEnabled !== b.lockEnabled
      || a.blinkEnabled !== b.blinkEnabled) return false
  if (a.longEnabled && (a.longMinutes !== b.longMinutes || a.longSeconds !== b.longSeconds)) return false
  if (a.lockEnabled && a.lockMinutes !== b.lockMinutes) return false
  if (a.blinkEnabled && a.blinkMinutes !== b.blinkMinutes) return false
  return true
}

function matchPreset(settings) {
  var current = schedulePart(settings)
  for (var i = 0; i < PRESETS.length; i++)
    if (sameSchedule(current, PRESETS[i].settings)) return PRESETS[i].name
  return ""
}

if (typeof module !== "undefined") {
  module.exports.TIERS = TIERS
  module.exports.PRESET_KEYS = PRESET_KEYS
  module.exports.PRESETS = PRESETS
  module.exports.DEFAULTS = DEFAULTS
  module.exports.presetNamed = presetNamed
  module.exports.matchPreset = matchPreset
  module.exports.tierPeriod = tierPeriod
  module.exports.tierEnabled = tierEnabled
  module.exports.dueTier = dueTier
  module.exports.tiersResetBy = tiersResetBy
  module.exports.tiersRestedBy = tiersRestedBy
  module.exports.restOnReturn = restOnReturn
  module.exports.leadSeconds = leadSeconds
  module.exports.firingTier = firingTier
  module.exports.settleSchedule = settleSchedule
  module.exports.tierDuration = tierDuration
  module.exports.tierTitle = tierTitle
  module.exports.tierTip = tierTip
  module.exports.nextLabel = nextLabel
  module.exports.secondsToNext = secondsToNext
  module.exports.nextTier = nextTier
  module.exports.nextBreak = nextBreak
  module.exports.passesSilently = passesSilently
  module.exports.slotIn = slotIn
  module.exports.dayKey = dayKey
  module.exports.emptyDay = emptyDay
  module.exports.normalizeDay = normalizeDay
  module.exports.bumpDay = bumpDay
  module.exports.mergeHistory = mergeHistory
  module.exports.formatDuration = formatDuration
  module.exports.clockTime = clockTime
}
