import QtQuick
import Quickshell
import Quickshell.Wayland
import qs.Commons
import qs.Ui

// "Did you rest?" after an absence: the blink hint's corner card, with two
// answers. Reading without touching anything looks like being away, so the
// rest is asked for instead of credited silently.
//
// It takes clicks but never the keyboard: it appears the moment you are back,
// usually mid-keystroke, and a focused card would eat the typing.
PanelWindow {
  id: card

  property bool shown: false
  property int secondsLeft: 0

  signal rested()
  signal notRested()

  property real appear: shown ? 1 : 0
  Behavior on appear {
    NumberAnimation { duration: Style.duration(card.shown ? 180 : 120); easing.type: Easing.OutCubic }
  }

  visible: shown || appear > 0.001

  anchors { top: true; right: true }
  margins { top: Style.space(12); right: Style.space(12) }
  implicitWidth: body.width
  implicitHeight: body.height
  color: "transparent"
  WlrLayershell.namespace: "omarchy-omablink-rest"
  WlrLayershell.layer: WlrLayer.Overlay
  WlrLayershell.keyboardFocus: WlrKeyboardFocus.None
  exclusionMode: ExclusionMode.Normal

  Rectangle {
    id: body
    width: content.implicitWidth + Style.spacing.panelPadding * 2
    height: content.implicitHeight + Style.spacing.panelPadding * 1.6
    radius: Style.cornerRadius
    color: Color.popups.background
    border.width: 1
    border.color: Qt.rgba(Color.popups.border.r, Color.popups.border.g, Color.popups.border.b, 0.6)
    opacity: card.appear
    transform: Translate { x: (1 - card.appear) * Style.space(24) }

    Column {
      id: content
      anchors.centerIn: parent
      spacing: Style.space(10)

      Row {
        spacing: Style.space(12)

        EyeGlyph {
          anchors.verticalCenter: parent.verticalCenter
          width: Style.space(30)
          height: Style.space(30)
          openness: 0.45
          lineColor: Color.popups.text
          irisColor: Color.accent
        }

        Column {
          anchors.verticalCenter: parent.verticalCenter
          spacing: Style.space(1)

          Text {
            textFormat: Text.PlainText
            text: "Did you rest?"
            color: Color.popups.text
            font.family: Style.font.family
            font.pixelSize: Style.font.title
            font.bold: true
          }
          Text {
            textFormat: Text.PlainText
            text: "Counts as rested in " + Math.max(0, card.secondsLeft) + " s"
            color: Qt.rgba(Color.popups.text.r, Color.popups.text.g, Color.popups.text.b, 0.6)
            font.family: Style.font.family
            font.pixelSize: Style.font.caption
          }
        }
      }

      Row {
        spacing: Style.spacing.sm

        Button {
          text: "Rested"
          bordered: true
          selected: true
          foreground: Color.popups.text
          onClicked: card.rested()
        }
        Button {
          text: "Not rested"
          bordered: true
          foreground: Color.popups.text
          onClicked: card.notRested()
        }
      }
    }
  }
}
