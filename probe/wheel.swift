// Turns the wheel, moves two fingers on the trackpad or holds a key, as the system would tell Safari of it.
//   wheel turn <x> <y> <notches> · wheel fingers <x> <y> <pixels> · wheel hold <key code> <times>
import CoreGraphics
import Foundation
let a = CommandLine.arguments
func nap(_ ms: UInt32) { usleep(ms * 1000) }
func move(_ x: Double, _ y: Double) {
  CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left)?.post(tap: .cghidEventTap); nap(80)
}
if a[1] == "turn" {
  move(Double(a[2])!, Double(a[3])!)
  let notches = Int32(a[4])!
  for _ in 0..<abs(notches) {
    CGEvent(scrollWheelEvent2Source: nil, units: .line, wheelCount: 1, wheel1: notches > 0 ? -4 : 4, wheel2: 0, wheel3: 0)?.post(tap: .cghidEventTap); nap(60)
  }
} else if a[1] == "fingers" {
  move(Double(a[2])!, Double(a[3])!)
  let total = Double(a[4])!, steps = 24
  func one(_ delta: Double, phase: Int64, momentum: Int64) {
    let e = CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: Int32(-delta), wheel2: 0, wheel3: 0)!
    e.setIntegerValueField(.scrollWheelEventIsContinuous, value: 1)
    e.setIntegerValueField(CGEventField(rawValue: 99)!, value: phase) // scrollWheelEventScrollPhase
    e.setIntegerValueField(CGEventField(rawValue: 123)!, value: momentum) // scrollWheelEventMomentumPhase
    e.post(tap: .cghidEventTap); nap(16)
  }
  one(total / Double(steps), phase: 1, momentum: 0)
  for _ in 1..<steps { one(total / Double(steps), phase: 2, momentum: 0) }
  one(0, phase: 4, momentum: 0)
  one(total / Double(steps), phase: 0, momentum: 1)
  for i in 1..<12 { one(total / Double(steps) * (1 - Double(i) / 12), phase: 0, momentum: 2) }
  one(0, phase: 0, momentum: 3)
} else if a[1] == "click" {
  let x = Double(a[2])!, y = Double(a[3])!, at = CGPoint(x: x, y: y)
  move(x, y)
  CGEvent(mouseEventSource: nil, mouseType: .leftMouseDown, mouseCursorPosition: at, mouseButton: .left)?.post(tap: .cghidEventTap); nap(70)
  CGEvent(mouseEventSource: nil, mouseType: .leftMouseUp, mouseCursorPosition: at, mouseButton: .left)?.post(tap: .cghidEventTap)
} else if a[1] == "drag" { // drag <x> <from> <to>
  let x = Double(a[2])!, from = Double(a[3])!, to = Double(a[4])!
  move(x, from)
  CGEvent(mouseEventSource: nil, mouseType: .leftMouseDown, mouseCursorPosition: CGPoint(x: x, y: from), mouseButton: .left)?.post(tap: .cghidEventTap); nap(60)
  for i in 1...20 { CGEvent(mouseEventSource: nil, mouseType: .leftMouseDragged, mouseCursorPosition: CGPoint(x: x, y: from + (to - from) * Double(i) / 20), mouseButton: .left)?.post(tap: .cghidEventTap); nap(14) }
  CGEvent(mouseEventSource: nil, mouseType: .leftMouseUp, mouseCursorPosition: CGPoint(x: x, y: to), mouseButton: .left)?.post(tap: .cghidEventTap)
} else {
  let key = CGKeyCode(a[2])!, times = Int(a[3])!
  for i in 0..<times {
    let e = CGEvent(keyboardEventSource: nil, virtualKey: key, keyDown: true)!
    if i > 0 { e.setIntegerValueField(.keyboardEventAutorepeat, value: 1) }
    e.post(tap: .cghidEventTap); nap(i == 0 ? 400 : 33)
  }
  CGEvent(keyboardEventSource: nil, virtualKey: key, keyDown: false)?.post(tap: .cghidEventTap)
}
