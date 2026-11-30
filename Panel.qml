import QtQuick
import Quickshell
import qs.Commons
import qs.Ui
import "Model.js" as Model

// The widget's popover: the schedule, today's numbers, the hold conditions.
//
// Omarchy stores a bar widget's `settingsForm` in the plugin metadata but
// never renders it, so there is no host settings dialog to hook into — this
// panel is the settings window. It holds the settings people change; the
// lengths set once (lock countdown, postpone, idle, heads-up, pause) stay in
// shell.json and `set`.
//
// Laid out to stay under a screen height without scrolling: one row per break
// (its icon tile is its switch, its values are pills) and the holds and bar
// options are wrapping chips, because the stock Toggle row is 54px tall and
// a dozen of them overran the card.
//
// It owns no state: values come from the host widget and every edit leaves
// through settingChanged, so shell.json stays the single source of truth.
Panel {
  id: root
  moduleName: "amsi.omablink"
  manageIpc: false

  property var anchorItem: null
  property var hostWidget: null
  readonly property var barIdentity: hostWidget || root

  property var day: Model.emptyDay("")
  property string statusText: ""
  property bool paused: false
  readonly property int pauseSeconds: Model.clampNumber(setting("pauseMinutes", 60), 60, 5, 480) * 60

  signal settingChanged(string key, var value)
  signal presetRequested(string name)
  signal actionRequested(string action)

  // The widget's own fallbacks, so a key shell.json never stored shows the
  // value the timers actually use.
  readonly property var defaults: Model.DEFAULTS
  readonly property string preset: Model.matchPreset(root.settings)

  // The popup's text colour, not the bar's: `barForeground` is the colour of
  // text on the bar itself, which on a light bar is dark — and the popup
  // card is dark whatever the bar does.
  readonly property color foreground: bar ? bar.foreground : Color.foreground
  readonly property color dim: Qt.rgba(foreground.r, foreground.g, foreground.b, 0.6)
  readonly property string fontFamily: bar ? bar.fontFamily : Style.font.family

  // The bar collapses its center section 120ms after the pointer leaves it
  // (Bar.qml centerSectionRevealTimer), which pulls the button this panel is
  // anchored to out from under it — the popup then closes on its own a moment
  // after opening. Every first-party center panel suppresses that collapse
  // while it is up.
  function setCenterHoverRevealSuppressed(value) {
    if (root.bar && typeof root.bar.setCenterHoverRevealSuppressed === "function")
      root.bar.setCenterHoverRevealSuppressed(value)
    else if (root.bar && "centerHoverRevealSuppressed" in root.bar)
      root.bar.centerHoverRevealSuppressed = value
  }

  // Deferred so a panel taking over from another one wins the shared flag.
  function open() {
    root.controller.show()
    Qt.callLater(function () {
      if (root.opened) root.setCenterHoverRevealSuppressed(true)
    })
  }

  function close() {
    root.setCenterHoverRevealSuppressed(false)
    root.controller.hide()
  }

  function toggle() {
    if (root.opened) root.close()
    else root.open()
  }

  readonly property real rowPadding: Style.spacing.lg
  readonly property real slotGap: Style.spacing.xl
  readonly property real pillWidth: Style.space(84)

  // A length of a minute or more reads in minutes; the stored unit stays
  // seconds, so stepping is unaffected.
  function valueParts(value, unit) {
    if (unit !== "s" || value < 60) return { number: String(value), unit: unit }
    var rest = value % 60
    return { number: Math.floor(value / 60) + (rest === 0 ? "" : ":" + (rest < 10 ? "0" : "") + rest), unit: "min" }
  }

  function numberSetting(name) {
    var fallback = root.defaults[name]
    return Model.clampNumber(setting(name, fallback), fallback, 1, 100000)
  }

  KeyboardPanel {
    id: panel
    anchorItem: root.anchorItem
    owner: root.barIdentity
    bar: root.bar
    open: root.opened
    centerOnBar: true
    focusTarget: keyCatcher
    // KeyboardPanel's own helpers: they add the card's vertical inset and
    // clamp to what actually fits on screen.
    contentWidth: panel.fittedContentWidth(Style.space(460))
    contentHeight: panel.fittedContentHeight(layout.implicitHeight)

    PanelKeyCatcher {
      id: keyCatcher
      anchors.fill: parent
      onCloseRequested: root.close()
    }

    Column {
      id: layout
      width: parent.width
      spacing: Style.spacing.md

      PanelHero {
        width: parent.width
        title: "Omablink"
        meta: root.statusText
        foreground: root.foreground
        fontFamily: root.fontFamily
        iconComponent: Component {
          EyeGlyph {
            width: Style.font.display
            height: Style.font.display
            openness: root.paused ? 0 : 1
            lineColor: root.foreground
            irisColor: Color.accent
          }
        }
      }

      Row {
        id: presetRow
        width: parent.width
        spacing: Style.spacing.sm

        Repeater {
          model: Model.PRESETS

          Button {
            required property var modelData
            width: (presetRow.width - presetRow.spacing * (Model.PRESETS.length - 1)) / Model.PRESETS.length
            text: modelData.name
            bordered: true
            selected: root.preset === modelData.name
            foreground: root.foreground
            fontFamily: root.fontFamily
            onClicked: root.presetRequested(modelData.name)
          }
        }
      }

      // --- breaks -----------------------------------------------------------

      Column {
        width: parent.width
        spacing: Style.spacing.md

        Item {
          width: parent.width
          height: columnTitle.implicitHeight

          PanelSectionHeader {
            id: columnTitle
            anchors.left: parent.left
            anchors.leftMargin: root.rowPadding
            text: root.preset === "" ? "BREAKS · CUSTOM" : "BREAKS"
            foreground: root.foreground
            fontFamily: root.fontFamily
          }

          Row {
            anchors.right: parent.right
            anchors.rightMargin: root.rowPadding
            spacing: root.slotGap

            Repeater {
              model: ["EVERY", "FOR"]

              PanelSectionHeader {
                required property string modelData
                width: root.pillWidth
                horizontalAlignment: Text.AlignHCenter
                text: modelData
                foreground: root.foreground
                fontFamily: root.fontFamily
              }
            }
          }
        }

        // The icon tile is the switch. A break that is off keeps its numbers,
        // dimmed, so turning it back on starts from what was set.
        Repeater {
          model: [
            { key: "eyeEnabled", icon: "eye", name: "Eye break", hint: "look into the distance",
              every: { key: "workMinutes", unit: "min", from: 1, to: 180, step: 5 },
              length: { key: "breakSeconds", unit: "s", from: 5, to: 300, step: 5 } },
            { key: "longEnabled", icon: "person", name: "Stand up", hint: "walk, stretch · Esc skips",
              every: { key: "longMinutes", unit: "min", from: 15, to: 600, step: 15 },
              length: { key: "longSeconds", unit: "s", from: 30, to: 900, step: 15 } },
            { key: "lockEnabled", icon: "lock", name: "Lock screen", hint: "a hard stop, no skip",
              every: { key: "lockMinutes", unit: "min", from: 10, to: 600, step: 5 }, length: null },
            { key: "blinkEnabled", icon: "blink", name: "Blink hint", hint: "a quiet nudge in the corner",
              every: { key: "blinkMinutes", unit: "min", from: 1, to: 120, step: 1 }, length: null }
          ]

          Rectangle {
            id: breakRow
            required property var modelData
            readonly property bool fallback: root.defaults[modelData.key] === true
            readonly property bool on: Model.boolSetting(root.setting(modelData.key, fallback), fallback)
            readonly property color iconColor: on ? Color.accent : root.dim

            width: layout.width
            height: Style.space(36) + root.rowPadding * 2
            radius: Style.cornerRadius
            color: on ? Style.normalFillFor(root.foreground, Color.accent) : "transparent"
            border.width: on ? 0 : 1
            border.color: Style.normalBorderFor(root.foreground, Color.accent)

            Rectangle {
              id: tile
              anchors.left: parent.left
              anchors.leftMargin: root.rowPadding
              anchors.verticalCenter: parent.verticalCenter
              width: Style.space(36)
              height: width
              radius: Style.cornerRadius
              color: tileMouse.containsMouse ? Style.hoverFillFor(root.foreground, Color.accent)
                : breakRow.on ? Style.selectedFillFor(root.foreground, Color.accent) : "transparent"
              border.width: 1
              border.color: breakRow.on ? Style.selectedBorderFor(root.foreground, Color.accent)
                : Style.normalBorderFor(root.foreground, Color.accent)

              Behavior on color { ColorAnimation { duration: Style.duration(120) } }

              EyeGlyph {
                anchors.centerIn: parent
                visible: breakRow.modelData.icon === "eye"
                width: Math.round(parent.width * 0.55)
                height: width
                lineColor: breakRow.iconColor
                irisColor: breakRow.iconColor
              }

              Canvas {
                id: glyph
                anchors.centerIn: parent
                visible: breakRow.modelData.icon !== "eye"
                width: Math.round(parent.width * 0.55)
                height: width
                antialiasing: true
                property color stroke: breakRow.iconColor
                onStrokeChanged: requestPaint()
                onWidthChanged: requestPaint()

                // Drawn on a 24-unit grid, like the eye beside it.
                onPaint: {
                  var ctx = getContext("2d")
                  ctx.reset()
                  ctx.scale(width / 24, height / 24)
                  ctx.strokeStyle = stroke
                  ctx.lineWidth = 1.8
                  ctx.lineCap = "round"
                  ctx.beginPath()
                  var icon = breakRow.modelData.icon
                  if (icon === "person") {
                    ctx.arc(12, 4.5, 2, 0, 2 * Math.PI)
                    ctx.moveTo(12, 7.5); ctx.lineTo(12, 14.5)
                    ctx.moveTo(12, 14.5); ctx.lineTo(9, 20.5)
                    ctx.moveTo(12, 14.5); ctx.lineTo(15, 20.5)
                    ctx.moveTo(7, 10.5); ctx.lineTo(12, 9); ctx.lineTo(17, 10.5)
                  } else if (icon === "lock") {
                    ctx.roundedRect(5, 11, 14, 9, 2, 2)
                    ctx.moveTo(8, 11); ctx.lineTo(8, 8)
                    ctx.arc(12, 8, 4, Math.PI, 0)
                    ctx.lineTo(16, 11)
                  } else {
                    ctx.moveTo(3, 12); ctx.bezierCurveTo(7, 16, 17, 16, 21, 12)
                    ctx.moveTo(6, 15.5); ctx.lineTo(4.5, 17.5)
                    ctx.moveTo(12, 16.5); ctx.lineTo(12, 19)
                    ctx.moveTo(18, 15.5); ctx.lineTo(19.5, 17.5)
                  }
                  ctx.stroke()
                }
              }

              Rectangle {
                anchors.centerIn: parent
                visible: !breakRow.on
                width: parent.width - Style.space(14)
                height: 2
                rotation: -35
                color: root.dim
              }

              MouseArea {
                id: tileMouse
                anchors.fill: parent
                hoverEnabled: true
                cursorShape: Qt.PointingHandCursor
                onClicked: root.settingChanged(breakRow.modelData.key, !breakRow.on)
              }
            }

            Column {
              anchors.left: tile.right
              anchors.leftMargin: root.slotGap
              anchors.right: pills.left
              anchors.rightMargin: root.slotGap
              anchors.verticalCenter: parent.verticalCenter
              spacing: Style.space(2)

              Text {
                width: parent.width
                textFormat: Text.PlainText
                text: breakRow.modelData.name
                color: breakRow.on ? root.foreground : root.dim
                font.family: root.fontFamily
                font.pixelSize: Style.font.body
                font.bold: true
                elide: Text.ElideRight
              }
              Text {
                width: parent.width
                textFormat: Text.PlainText
                text: breakRow.modelData.hint
                color: root.dim
                font.family: root.fontFamily
                font.pixelSize: Style.font.caption
                elide: Text.ElideRight
              }
            }

            Row {
              id: pills
              anchors.right: parent.right
              anchors.rightMargin: root.rowPadding
              anchors.verticalCenter: parent.verticalCenter
              spacing: root.slotGap

              Repeater {
                model: [breakRow.modelData.every, breakRow.modelData.length]

                Item {
                  id: slot
                  required property var modelData
                  readonly property bool present: modelData !== null && modelData !== undefined
                  readonly property int value: present ? root.numberSetting(modelData.key) : 0
                  readonly property var parts: root.valueParts(value, present ? modelData.unit : "")
                  readonly property bool hot: pillMouse.containsMouse
                  // A notch is 120; a touchpad sends many small deltas, which
                  // add up to a step instead of each writing shell.json.
                  property real wheelDelta: 0

                  width: root.pillWidth
                  height: Style.spacing.controlHeight

                  function stepBy(direction) {
                    if (!present) return
                    var next = Model.stepValue(value, modelData.step, direction, modelData.from, modelData.to)
                    if (next !== value) root.settingChanged(modelData.key, next)
                  }

                  Rectangle {
                    anchors.fill: parent
                    visible: slot.present
                    radius: Style.cornerRadius
                    color: slot.hot ? Style.hoverFillFor(root.foreground, Color.accent)
                      : breakRow.on ? Style.normalFillFor(root.foreground, Color.accent) : "transparent"
                    border.width: 1
                    border.color: slot.hot ? Style.hoverBorderFor(root.foreground, Color.accent)
                      : Style.normalBorderFor(root.foreground, Color.accent)

                    Behavior on color { ColorAnimation { duration: Style.duration(120) } }

                    Row {
                      anchors.centerIn: parent
                      spacing: Style.space(4)

                      Text {
                        textFormat: Text.PlainText
                        text: slot.parts.number
                        color: slot.hot ? Color.accent : breakRow.on ? root.foreground : root.dim
                        font.family: root.fontFamily
                        font.pixelSize: Style.font.body
                        font.bold: true
                        font.features: { "tnum": 1 }
                      }
                      Text {
                        textFormat: Text.PlainText
                        text: slot.parts.unit
                        color: root.dim
                        font.family: root.fontFamily
                        font.pixelSize: Style.font.body
                      }
                    }

                    Repeater {
                      model: [{ text: "‹", direction: -1 }, { text: "›", direction: 1 }]

                      Text {
                        required property var modelData
                        anchors.verticalCenter: parent.verticalCenter
                        anchors.left: modelData.direction < 0 ? parent.left : undefined
                        anchors.right: modelData.direction > 0 ? parent.right : undefined
                        anchors.leftMargin: Style.spacing.md
                        anchors.rightMargin: Style.spacing.md
                        visible: slot.hot
                        textFormat: Text.PlainText
                        text: modelData.text
                        color: Color.accent
                        font.family: root.fontFamily
                        font.pixelSize: Style.font.heading
                      }
                    }

                    MouseArea {
                      id: pillMouse
                      anchors.fill: parent
                      enabled: slot.present
                      hoverEnabled: true
                      cursorShape: Qt.PointingHandCursor
                      onClicked: function (mouse) {
                        if (mouse.x < width / 3) slot.stepBy(-1)
                        else if (mouse.x > width * 2 / 3) slot.stepBy(1)
                      }
                      onWheel: function (wheel) {
                        if (wheel.angleDelta.y === 0) {
                          wheel.accepted = false
                          return
                        }
                        slot.wheelDelta += wheel.angleDelta.y
                        if (Math.abs(slot.wheelDelta) >= 120) {
                          slot.stepBy(slot.wheelDelta > 0 ? 1 : -1)
                          slot.wheelDelta = 0
                        }
                        wheel.accepted = true
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }

      PanelSeparator { width: parent.width }

      // --- today ------------------------------------------------------------

      PanelSectionHeader {
        width: parent.width
        text: "TODAY"
        foreground: root.foreground
        fontFamily: root.fontFamily
      }

      Flow {
        width: parent.width
        spacing: Style.spacing.huge

        Repeater {
          model: [
            { label: "eye breaks", value: String(root.day.micro) },
            { label: "stand-ups", value: String(root.day.long) },
            { label: "locks", value: String(root.day.locks) },
            { label: "screen time", value: Model.formatDuration(root.day.screenSeconds) }
          ]

          Item {
            required property var modelData
            width: figure.width + Style.space(5) + figureLabel.width
            height: figure.height

            Text {
              id: figure
              textFormat: Text.PlainText
              text: modelData.value
              color: root.foreground
              font.family: root.fontFamily
              font.pixelSize: Style.font.heading
              font.bold: true
            }
            Text {
              id: figureLabel
              anchors.left: figure.right
              anchors.leftMargin: Style.space(5)
              anchors.baseline: figure.baseline
              textFormat: Text.PlainText
              text: modelData.label
              color: root.dim
              font.family: root.fontFamily
              font.pixelSize: Style.font.bodySmall
            }
          }
        }
      }

      Text {
        width: parent.width
        visible: text !== ""
        textFormat: Text.PlainText
        wrapMode: Text.WordWrap
        color: root.dim
        font.family: root.fontFamily
        font.pixelSize: Style.font.bodySmall
        text: {
          var parts = []
          var counts = [
            [root.day.postponed, " postponed"], [root.day.deferred, " waited for a hold"],
            [root.day.skipped, " skipped"], [root.day.blinks, " blink hints"]
          ]
          for (var i = 0; i < counts.length; i++)
            if (counts[i][0] > 0) parts.push(counts[i][0] + counts[i][1])
          return parts.join(" · ")
        }
      }

      PanelSeparator { width: parent.width }

      // --- holds and bar ----------------------------------------------------

      PanelSectionHeader {
        width: parent.width
        text: "WAIT WHILE"
        foreground: root.foreground
        fontFamily: root.fontFamily
      }

      Flow {
        width: parent.width
        spacing: Style.spacing.lg

        Repeater {
          model: [
            { key: "pauseOnMicrophone", label: "on a call" },
            { key: "pauseOnVideo", label: "camera or screen share" },
            { key: "pauseOnMeeting", label: "in a meeting window" },
            { key: "pauseOnCalendar", label: "calendar meeting" },
            { key: "pauseOnMedia", label: "a video plays" },
            { key: "pauseOnFullscreen", label: "fullscreen" },
            { key: "pauseOnIdle", label: "away" }
          ]

          Button {
            required property var modelData
            readonly property bool on: Model.boolSetting(root.setting(modelData.key, true), true)
            text: (on ? "✓ " : "") + modelData.label
            bordered: true
            selected: on
            foreground: root.foreground
            fontFamily: root.fontFamily
            onClicked: root.settingChanged(modelData.key, !on)
          }
        }
      }

      Row {
        spacing: Style.spacing.lg

        PanelSectionHeader {
          anchors.verticalCenter: parent.verticalCenter
          text: "BAR"
          foreground: root.foreground
          fontFamily: root.fontFamily
        }

        Repeater {
          model: [
            { key: "barIcon", label: "eye icon" },
            { key: "barIconAnimated", label: "animate" }
          ]

          Button {
            required property var modelData
            readonly property bool on: Model.boolSetting(root.setting(modelData.key, true), true)
            text: (on ? "✓ " : "") + modelData.label
            bordered: true
            selected: on
            foreground: root.foreground
            fontFamily: root.fontFamily
            onClicked: root.settingChanged(modelData.key, !on)
          }
        }
      }

      PanelSeparator { width: parent.width }

      Row {
        id: actionRow
        width: parent.width
        spacing: Style.spacing.sm

        Repeater {
          model: [
            { action: "breakNow", label: "Eye break" },
            { action: "longNow", label: "Stand up" },
            { action: "togglePause", label: root.paused ? "Resume" : "Pause " + Model.formatRemaining(root.pauseSeconds) }
          ]

          Button {
            required property var modelData
            width: (actionRow.width - actionRow.spacing * 2) / 3
            text: modelData.label
            bordered: true
            selected: modelData.action === "togglePause" && root.paused
            foreground: root.foreground
            fontFamily: root.fontFamily
            onClicked: {
              root.actionRequested(modelData.action)
              if (modelData.action !== "togglePause") root.close()
            }
          }
        }
      }

      // --- footer -----------------------------------------------------------

      Row {
        anchors.horizontalCenter: parent.horizontalCenter
        spacing: Style.spacing.sm

        Text {
          textFormat: Text.PlainText
          text: "omablink ·"
          color: root.dim
          font.family: root.fontFamily
          font.pixelSize: Style.font.caption
        }

        Text {
          textFormat: Text.PlainText
          text: "sponsor"
          color: sponsorMouse.containsMouse ? Color.accent : root.dim
          font.family: root.fontFamily
          font.pixelSize: Style.font.caption
          font.underline: sponsorMouse.containsMouse

          MouseArea {
            id: sponsorMouse
            anchors.fill: parent
            hoverEnabled: true
            cursorShape: Qt.PointingHandCursor
            onClicked: {
              root.actionRequested("sponsor")
              root.close()
            }
          }
        }
      }
    }
  }
}
