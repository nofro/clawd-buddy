// Clawd as rectangles, one list per moment. Adapted from Token Optimizer's SVG poses (see
// NOTICE.md): same grid (18 wide, feet at y = 11), same keyframes, evaluated here because the
// spot he stands in draws boxes only.
import type { Hat, Mood, Pose, Tint } from './shapes.ts'

export type Rect = { x: number; y: number; w: number; h: number; color: string; alpha?: number }
type Point = [x: number, y: number]
type Loop = { dur: number; begin?: number; keyTimes?: number[]; ease?: boolean }

const SKIN = '#d97757'
const SKIN_SHADE = '#bd674c'
const SKIN_LIGHT = '#e39a82'
const EYE = '#2a1a12'
const BLUSH = '#f4a58a'
const INK = '#f3f1ea'
const PLATE = '#4a4844'
const LAPTOP = '#4a4844'
const SPARK = '#f5c451'
const PAPER = '#ffffff'
const PAPER_INK = '#1f1e1d'
const GRAY = '#c9c5ba'
const BAD = '#f0685f'
const COLD = '#7db4ee'
const HARD_HAT = '#f2b51d'
const FEET: Point = [8.5, 11]

/** A looping keyframe track's value at `t` seconds; before it begins, its first value. */
export function track(values: number[], t: number, o: Loop): number {
  const n = values.length - 1
  const times = o.keyTimes ?? values.map((_, i) => i / n)
  const local = t - (o.begin ?? 0)
  if (local < 0) return values[0]!
  const p = (local % o.dur) / o.dur
  for (let i = 0; i < n; i++) {
    const from = times[i]!
    const to = times[i + 1]!
    if (p > to) continue
    const raw = to > from ? (p - from) / (to - from) : 1
    const k = o.ease === false ? raw : raw * raw * (3 - 2 * raw)
    return values[i]! + (values[i + 1]! - values[i]!) * k
  }
  return values[n]!
}

export const rect = (x: number, y: number, w: number, h: number, color: string, alpha?: number): Rect =>
  alpha === undefined ? { x, y, w, h, color } : { x, y, w, h, color, alpha }
export const move = (list: Rect[], dx: number, dy: number): Rect[] => list.map(r => ({ ...r, x: r.x + dx, y: r.y + dy }))
export const fade = (list: Rect[], alpha: number): Rect[] =>
  alpha <= 0.04 ? [] : list.map(r => ({ ...r, alpha: (r.alpha ?? 1) * Math.min(1, alpha) }))
export const scale = (list: Rect[], sx: number, sy: number, [cx, cy]: Point): Rect[] =>
  list.map(r => ({ ...r, x: cx + (r.x - cx) * sx, y: cy + (r.y - cy) * sy, w: r.w * sx, h: r.h * sy }))
/** Turns each piece's centre and keeps the piece upright: a sway in pixels. */
export function turn(list: Rect[], degrees: number, [cx, cy]: Point): Rect[] {
  const a = (degrees * Math.PI) / 180
  return list.map(r => {
    const dx = r.x + r.w / 2 - cx
    const dy = r.y + r.h / 2 - cy
    return { ...r, x: cx + dx * Math.cos(a) - dy * Math.sin(a) - r.w / 2, y: cy + dx * Math.sin(a) + dy * Math.cos(a) - r.h / 2 }
  })
}

/** A line of any slope, stamped in squares. */
export function line(points: Point[], width: number, color: string): Rect[] {
  const out: Rect[] = []
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1]!
    const [x1, y1] = points[i]!
    if (x0 === x1 || y0 === y1) {
      out.push(rect(Math.min(x0, x1) - width / 2, Math.min(y0, y1) - width / 2, Math.abs(x1 - x0) + width, Math.abs(y1 - y0) + width, color))
      continue
    }
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / (width * 0.6)))
    for (let s = 0; s <= steps; s++) {
      out.push(rect(x0 + ((x1 - x0) * s) / steps - width / 2, y0 + ((y1 - y0) * s) / steps - width / 2, width, width, color))
    }
  }
  return out
}

export const disc = (cx: number, cy: number, r: number, color: string): Rect[] => [
  rect(cx - r, cy - r * 0.6, r * 2, r * 1.2, color),
  rect(cx - r * 0.6, cy - r, r * 1.2, r * 2, color),
]
const star = (cx: number, cy: number, r: number, color: string): Rect[] => [
  rect(cx - r, cy - r * 0.18, r * 2, r * 0.36, color),
  rect(cx - r * 0.18, cy - r, r * 0.36, r * 2, color),
  rect(cx - r * 0.42, cy - r * 0.42, r * 0.84, r * 0.84, color),
]

function eyes(pose: Pose, mood: Mood, t: number): Rect[] {
  const h = mood === 'calm' ? 1.6 : 2
  const drawn = ((): Rect[] => {
    switch (pose) {
      case 'done':
      case 'party':
      case 'wave':
        return [...line([[5.9, 6.5], [6.5, 5.6], [7.1, 6.5]], 0.5, EYE), ...line([[9.9, 6.5], [10.5, 5.6], [11.1, 6.5]], 0.5, EYE)]
      case 'compact':
        return [...line([[5.8, 5.6], [7, 6.2], [5.8, 6.8]], 0.5, EYE), ...line([[11.2, 5.6], [10, 6.2], [11.2, 6.8]], 0.5, EYE)]
      case 'lift':
        return [rect(5.8, 5.9, 1.4, 0.6, EYE), rect(9.8, 5.9, 1.4, 0.6, EYE)]
      case 'sleep':
        return [rect(5.7, 6.1, 1.6, 0.5, EYE), rect(9.7, 6.1, 1.6, 0.5, EYE)]
      case 'wake':
        return [rect(6, 5.9, 1, 0.8, EYE), rect(10, 5.9, 1, 0.8, EYE)]
      case 'error':
        return [6.5, 10.5].flatMap(x => [...line([[x - 0.65, 5.5], [x + 0.65, 6.8]], 0.42, EYE), ...line([[x + 0.65, 5.5], [x - 0.65, 6.8]], 0.42, EYE)])
      case 'stop':
        return [5.8, 9.8].flatMap(x => [rect(x, 5, 1.3, 2.3, EYE), rect(x, 5, 0.5, 0.5, '#ffffff', 0.9)])
      default: {
        const open = [6, 10].flatMap(x => [rect(x, 5.2, 1, h, EYE), rect(x, 5.2, 0.4, 0.4, '#ffffff', 0.9)])
        const blink = track([1, 1, 0.1, 1], t, { dur: 5.2, keyTimes: [0, 0.93, 0.96, 1], ease: false })
        return scale(open, 1, blink, [8.5, 6.2])
      }
    }
  })()
  if (pose === 'think') return move(drawn, 0.5, -0.45)
  if (pose === 'write') return move(drawn, 0.2, 0.5)
  if (pose === 'type') return move(drawn, track([-0.5, 0.5, -0.5], t, { dur: 2.6 }), 0.55)
  if (pose === 'idle') return move(drawn, track([0, 0, -0.6, -0.6, 0.6, 0.6, 0, 0], t, { dur: 7, keyTimes: [0, 0.7, 0.74, 0.8, 0.85, 0.91, 0.95, 1] }), 0)
  return drawn
}

/** One hammer blow: up slowly, down fast, a small bounce. `HIT` is when it lands, in seconds. */
const BLOW = 0.95
const HIT = BLOW * 0.66
const METAL: Point = [16.5, 7.9]

/** Never above his head, where the chat's status line is. */
function hammer(t: number): Rect[] {
  const angle = (track([92, 92, 18, 18, 92, 80, 92], t, { dur: BLOW, keyTimes: [0, 0.06, 0.42, 0.52, 0.66, 0.78, 1] }) * Math.PI) / 180
  const [ax, ay] = [Math.sin(angle), -Math.cos(angle)]
  const from: Point = [13.5, 6.4]
  const at = (along: number, across: number): Point => [from[0] + ax * along - ay * across, from[1] + ay * along + ax * across]
  return [
    ...line([at(-0.5, 0), at(3.2, 0)], 0.55, '#a87547'), ...line([at(-0.5, 0), at(0.5, 0)], 0.6, '#6f4a28'),
    ...line([at(3, -1.05), at(3, 0.6)], 1.1, '#8f96a3'), ...line([at(3.25, -0.9), at(3.25, 0.5)], 0.35, '#c3c9d4'),
    ...line([at(2.75, 0.75), at(3.25, 0.75)], 1.1, '#e4e8ef'),
  ]
}

/** The anvil, the glowing piece on it, and what flies off at each blow. */
function anvil(t: number): Rect[] {
  const age = t < HIT ? BLOW : (t - HIT) % BLOW
  const heat = Math.max(0, 1 - age / 0.5)
  const [x, y] = METAL
  const sparks = Array.from({ length: 11 }, (_, i) => {
    const life = 0.3 + (i % 4) * 0.07
    if (age >= life) return []
    const side = i % 2 === 0 ? 1 : -1
    const vx = side > 0 ? 2.4 + ((i * 5) % 7) * 0.25 : -(4 + ((i * 5) % 7) * 1.1)
    const vy = -(4 + ((i * 3) % 5) * 2.6)
    const size = 0.5 - 0.25 * (age / life)
    const color = age < life * 0.3 ? '#fff6d0' : age < life * 0.65 ? SPARK : '#f07f2e'
    return fade([rect(x + vx * age - size / 2, y + vy * age + 22 * age * age - size / 2, size, size, color)], 1.5 - 1.2 * (age / life))
  })
  return [
    rect(14.3, 8.4, 4, 0.95, '#5b616e'), rect(13.8, 8.55, 0.6, 0.45, '#5b616e'), rect(14.3, 8.4, 4, 0.25, '#8b92a1'),
    rect(15.4, 9.3, 1.9, 0.9, '#474c57'), rect(14.7, 10.15, 3.3, 0.85, '#383c46'),
    rect(x - 0.95, y + 0.05, 1.9, 0.5, heat > 0.5 ? '#ffc65c' : '#f07f2e'), rect(x - 0.6, y + 0.12, 1.2, 0.2, heat > 0.2 ? '#fff0c0' : '#ffb14d'),
    ...(age < 0.1 ? fade(star(x, y, 1.5, '#fff0c0'), 1 - age / 0.14) : []), ...sparks.flat(),
  ]
}

function arms(pose: Pose, t: number): Rect[] {
  const l = (y: number, h = 1.2) => rect(2.9, y, 1.3, h, SKIN)
  const r = (y: number, h = 1.2) => rect(12.8, y, 1.3, h, SKIN)
  switch (pose) {
    case 'think': return [l(6), r(4.7)]
    case 'type': {
      const key = (begin: number) => track([0, 0.9, 0], t, { dur: 0.26, begin, ease: false })
      return [l(7 + key(0)), r(7 + key(0.13))]
    }
    case 'done': return [l(4.3), r(4.3)]
    case 'party': return [l(4.3), r(5)]
    case 'web': return [l(6), r(6.6)]
    case 'wave': return [l(6), ...turn([r(2, 3.6)], track([-16, 16, -16], t, { dur: 0.6 }), [13.45, 5.4])]
    case 'run': return [l(6), r(6), ...hammer(t)]
    case 'lift': {
      const s = track([1, 1, 1.75, 1.75, 1], t, { dur: 1.7, keyTimes: [0, 0.12, 0.45, 0.62, 1] })
      return scale([l(3.5, 3.7), r(3.5, 3.7)], 1, s, [8.5, 7.2])
    }
    case 'write': return [l(7.6), r(7.6)]
    case 'read': return [l(6), r(7.2)]
    case 'stop': return [l(2.4, 2.8), r(2.4, 2.8)]
    case 'wake': return [l(1.6, 3.6), r(1.6, 3.6)]
    case 'compact': return [l(4.6), r(4.6)]
    case 'ask': {
      const sign = [
        rect(12.6, -1.5, 3.9, 2.9, PAPER),
        ...line([[13.95, -0.6], [14.3, -0.95], [14.9, -0.95], [15.15, -0.5], [14.58, 0.05], [14.58, 0.4]], 0.36, PAPER_INK),
        rect(14.4, 0.8, 0.36, 0.36, PAPER_INK),
      ]
      return [l(6), ...turn([r(1.8, 3.4), ...sign], track([-8, 8, -8], t, { dur: 1.8 }), [13.45, 5.2])]
    }
    default: return [l(6), r(6)]
  }
}

function barbell(t: number): Rect[] {
  const y = track([0, 0, -2.7, -2.7, 0], t, { dur: 1.7, keyTimes: [0, 0.12, 0.45, 0.62, 1] })
  return move([
    rect(0.6, 3.1, 15.8, 0.55, GRAY),
    rect(0.9, 2, 0.9, 2.75, PLATE), rect(1.95, 2.45, 0.6, 1.85, PLATE),
    rect(15.2, 2, 0.9, 2.75, PLATE), rect(14.45, 2.45, 0.6, 1.85, PLATE),
  ], 0, y)
}

/** The whole body's motion, on his feet. */
function rig(list: Rect[], pose: Pose, mood: Mood, t: number): Rect[] {
  const by = (values: number[], o: Loop) => track(values, t, o)
  switch (pose) {
    case 'idle':
      return mood === 'panic'
        ? move(list, by([0, -0.3, 0.3, 0], { dur: 0.28, ease: false }), 0)
        : move(list, 0, by([0, -0.4, 0], { dur: 2.6 }))
    case 'think': return turn(list, by([-1.4, 1.4, -1.4], { dur: 3.6 }), FEET)
    case 'read': return turn(list, by([-1.4, 1.4, -1.4], { dur: 4 }), FEET)
    case 'error': return turn(list, by([-3, 3, -3], { dur: 1.2 }), FEET)
    case 'run': return move(list, 0, by([0.3, 0, 0, 0.4, 0.3], { dur: BLOW, keyTimes: [0, 0.42, 0.52, 0.68, 1] }))
    case 'web': return turn(list, by([-1.4, 1.4, -1.4], { dur: 3 }), FEET)
    case 'party':
    case 'wave': return move(list, 0, by([0, -1.4, 0, 0], { dur: 1, keyTimes: [0, 0.25, 0.5, 1] }))
    case 'type': return move(list, 0, by([0, 0.3, 0], { dur: 0.22, ease: false }))
    case 'write': return move(list, 0, by([0, 0.3, 0], { dur: 0.3, ease: false }))
    case 'ask': return move(list, 0, by([0, -0.4, 0], { dur: 1.2 }))
    case 'done': return move(list, 0, by([0, -1.9, 0, -0.7, 0, 0], { dur: 1.5, keyTimes: [0, 0.22, 0.44, 0.58, 0.72, 1] }))
    case 'stop': return move(list, 0, by([0, -1.2, 0, 0], { dur: 1.6, keyTimes: [0, 0.08, 0.2, 1] }))
    case 'cold': return move(list, by([0, -0.3, 0.3, 0], { dur: 0.18, ease: false }), 0)
    case 'lift': return scale(list, 1, by([0.95, 0.95, 1.03, 1.03, 0.95], { dur: 1.7, keyTimes: [0, 0.12, 0.45, 0.62, 1] }), FEET)
    case 'compact': return scale(list, by([1, 1.05, 1], { dur: 1.3 }), by([1, 0.84, 1], { dur: 1.3 }), FEET)
    case 'sleep': return scale(list, 1, by([1, 1.03, 1], { dur: 3 }), FEET)
    case 'wake': return scale(list, 1, by([1, 1.07, 1.07, 1], { dur: 2.4, keyTimes: [0, 0.35, 0.55, 1] }), FEET)
  }
}

/** How far his raised hand has moved at `t`, on his grid: what he holds up moves by the same. */
export function handShift(pose: Pose, mood: Mood, t: number): { x: number; y: number } {
  const hand = rect(13, 6, 1, 1, SKIN)
  const [moved] = rig([hand], pose, mood, t)
  return { x: moved!.x - hand.x, y: moved!.y - hand.y }
}

/** What he holds or what floats about him. */
function props(pose: Pose, t: number): Rect[] {
  switch (pose) {
    case 'think': {
      const dot = (x: number, y: number, r: number, begin: number) =>
        fade(disc(x, y, track([r * 0.55, r, r * 0.55], t, { dur: 1.5, begin }), GRAY), track([0.5, 1, 0.5], t, { dur: 1.5, begin }))
      return [...dot(14.5, 5.6, 0.38, 0), ...dot(15.6, 4.8, 0.55, 0.2), ...dot(17, 3.9, 0.8, 0.4)]
    }
    case 'type': {
      const code = (x: number, y: number, w: number, begin: number) =>
        t < begin ? [] : fade(
          [rect(x, y + track([0, -3.4], t, { dur: 1.5, begin, ease: false }), w, 0.4, INK)],
          track([0, 0.9, 0], t, { dur: 1.5, begin, keyTimes: [0, 0.25, 1], ease: false }))
      return [
        rect(5.1, 7.5, 6.8, 3.5, LAPTOP), ...disc(8.5, 9.2, 0.48, SKIN), rect(4.2, 10.75, 8.6, 0.6, LAPTOP),
        ...code(14.6, 6, 1.7, 0), ...code(14.9, 7, 1.1, 0.5), ...code(14.4, 8, 1.4, 1),
      ]
    }
    case 'web': {
      const shift = track([0, 3.2], t, { dur: 2.4, ease: false })
      const land = [[13.6, 4.7, 1.2, 0.8], [14.6, 6, 1.4, 0.9], [13.2, 7, 0.9, 0.6]].flatMap(([x, y, w, h]) => {
        const left = 13.1 + ((x! - 13.1 + shift) % 3.2)
        return [rect(left, y!, Math.min(w!, 16.7 - left), h!, '#59b368')]
      })
      return [...disc(15, 6.2, 2.2, '#3f8fe0'), ...land, rect(13.9, 4.5, 0.6, 0.5, '#ffffff', 0.6)]
    }
    case 'run': return anvil(t)
    case 'party': {
      const colors = ['#f0685f', SPARK, '#59b368', '#5aa9e6', '#c77dff']
      const bits = Array.from({ length: 14 }, (_, i) => {
        const p = ((t + i * 0.045) % 1.4) / 1.4
        const reach = 1.5 + (i % 5) * 0.9
        const x = 14.8 + (((i * 7) % 11) / 10 - 0.62) * reach * 2.4 * p
        const y = 3 - Math.sin(p * Math.PI * 0.8) * (2 + (i % 4) * 0.7) + p * p * 4
        return fade([rect(x, y, 0.55, 0.55, colors[i % 5]!)], 1.6 - p * 1.6)
      })
      return [...line([[13.9, 5.2], [14.6, 4.2]], 0.9, SPARK), ...line([[14.2, 3.7], [15.4, 4.3]], 0.6, '#c77dff'), ...bits.flat()]
    }
    case 'done':
      return [
        ...fade(star(1.6, 2.9, 1.5, SPARK), track([0.2, 1, 0.2], t, { dur: 1.1 })),
        ...fade(star(15.6, 1.2, 1.2, SPARK), track([0.2, 1, 0.2], t, { dur: 1.1, begin: 0.35 })),
      ]
    case 'write': {
      const ink = (x: number, y: number, w: number, begin: number) => {
        const grown = track([0, 1, 1], t, { dur: 1.8, begin, keyTimes: [0, 0.6, 1], ease: false })
        return grown < 0.03 ? [] : [rect(x, y, w * grown, 0.32, PAPER_INK)]
      }
      return [
        rect(4.4, 8.9, 8.2, 2.5, PAPER), ...ink(5.2, 9.6, 5.4, 0), ...ink(5.2, 10.45, 3.6, 0.9),
        ...move(line([[11.75, 7.4], [10.65, 9.5]], 0.55, SPARK), track([-4, 0, -4], t, { dur: 1.8 }), 0),
      ]
    }
    case 'read': {
      const ring = Array.from({ length: 13 }, (_, i): Point => {
        const a = (i / 12) * Math.PI * 2
        return [10.5 + 1.75 * Math.cos(a), 6.1 + 1.75 * Math.sin(a)]
      })
      return move(
        [rect(9.2, 4.8, 2.6, 2.6, '#ffffff', 0.35), ...ring.slice(1).map(([x, y]) => rect(x - 0.3, y - 0.3, 0.6, 0.6, INK)), ...line([[11.8, 7.4], [13.5, 9.1]], 0.6, INK)],
        track([-4, 0.3, -4], t, { dur: 4.4 }), 0)
    }
    case 'compact': {
      const arrow = (x: number) => [...line([[x, -1.2], [x, 0.9]], 0.4, INK), ...line([[x - 0.75, 0.25], [x, 1], [x + 0.75, 0.25]], 0.4, INK)]
      return move([...arrow(6), ...arrow(11)], 0, track([0, 1.1, 0], t, { dur: 1.3 }))
    }
    case 'stop':
      return [rect(8.15, -0.9, 0.75, 2.1, BAD), rect(8.15, 1.6, 0.75, 0.7, BAD)]
    case 'error': {
      const a = track([0, 360], t, { dur: 1.6, ease: false })
      return [[4.6, 3], [12.4, 3.9], [8.5, 1]].flatMap(([x, y]) => turn(star(x!, y!, 0.85, SPARK), a, [8.5, 2.6]))
    }
    case 'cold': {
      const flake = (x: number, y: number, begin: number) =>
        t < begin ? [] : fade(
          move([rect(x - 0.7, y - 0.15, 1.4, 0.3, COLD), rect(x - 0.15, y - 0.7, 0.3, 1.4, COLD)], 0, track([-1, 5], t, { dur: 2, begin, ease: false })),
          track([0, 1, 0], t, { dur: 2, begin, keyTimes: [0, 0.2, 1], ease: false }))
      return [...flake(2, 1.7, 0), ...flake(15.4, 0.7, 0.7), ...flake(12, -0.3, 1.3)]
    }
    case 'sleep': {
      const zed = (x: number, y: number, s: number, begin: number) =>
        t < begin ? [] : fade(
          move(line([[x, y], [x + s, y], [x, y + s], [x + s, y + s]], 0.32, INK),
            track([0, 0.8], t, { dur: 2.7, begin }), track([0, -2], t, { dur: 2.7, begin })),
          track([0, 1, 0], t, { dur: 2.7, begin, keyTimes: [0, 0.25, 1] }))
      return [...zed(13.6, 2.6, 1.1, 0), ...zed(14.7, 1.4, 1.3, 0.9), ...zed(15.8, 0.4, 1.5, 1.8)]
    }
    default: return []
  }
}

const TINTS: Record<Tint, [skin: string, shade: string, light: string, blush: string]> = {
  orange: [SKIN, SKIN_SHADE, SKIN_LIGHT, BLUSH],
  blue: ['#4f8fe8', '#3a72c4', '#8bb6f2', '#a9c9f7'],
  purple: ['#9a6be0', '#7c50bd', '#bd9bf0', '#d3b8f7'],
  neon: ['#c638ff', '#8f1fd0', '#ec9bff', '#ff8be8'],
  green: ['#56b36a', '#3f9152', '#8fd39d', '#b4e6bd'],
  pink: ['#ec7fb0', '#cc5f91', '#f7b1d0', '#ffcfe3'],
  gold: ['#e3ad36', '#bd8b20', '#f3cf79', '#f8dfa3'],
  gray: ['#9a9a9f', '#7a7a80', '#c0c0c5', '#d6d6da'],
}
const TINTED = [SKIN, SKIN_SHADE, SKIN_LIGHT, BLUSH]

export function hatOf(hat: Hat | 'hard'): Rect[] {
  switch (hat) {
    case 'hard':
      return [rect(5, 3, 7, 1.1, HARD_HAT), rect(8, 2.9, 1, 1.1, '#ffd76a'), rect(3.6, 3.9, 9.8, 0.65, '#d99a0f')]
    case 'santa':
      return [rect(5, 2.4, 7, 1.2, '#d63a3a'), rect(6.2, 1.4, 5.4, 1, '#d63a3a'), rect(8, 0.6, 4.4, 0.9, '#d63a3a'), rect(11.6, 1, 1.1, 1, '#c02f2f'), rect(4.4, 3.3, 8.2, 1, '#ffffff'), rect(11.6, 1.8, 1.4, 1.3, '#ffffff')]
    case 'pumpkin':
      return [rect(5.4, 1.7, 6.2, 2.3, '#ef8a24'), rect(6.2, 1.3, 4.6, 3, '#ef8a24'), rect(7, 1.4, 0.4, 2.7, '#c96c12'), rect(9.6, 1.4, 0.4, 2.7, '#c96c12'), rect(8.1, 0.4, 0.9, 1.1, '#4d8f45')]
    case 'party':
      return [rect(6.3, 3.1, 4.4, 1, '#5aa9e6'), rect(7, 2.2, 3, 0.9, SPARK), rect(7.6, 1.3, 1.8, 0.9, '#f0685f'), rect(8.1, 0.5, 0.8, 0.8, '#5aa9e6'), rect(7.9, -0.3, 1.2, 0.9, '#ffffff')]
    case 'wizard':
      return [rect(3.2, 3.3, 10.6, 0.9, '#3b2a86'), rect(5.4, 2.4, 6.2, 0.9, '#4d38ad'), rect(6.2, 1.4, 4.6, 1, '#4d38ad'), rect(7, 0.4, 3.2, 1, '#4d38ad'), rect(7.8, -0.6, 2.2, 1, '#4d38ad'), rect(8.9, -1.2, 1.6, 0.7, '#4d38ad'), ...star(8, 2.2, 0.8, SPARK)]
    case 'none': return []
  }
}
/** How high he reaches on his grid: the top of his hat, or of his head. */
export const topOf = (hat: Hat, pose: Pose): number => Math.min(4, ...hatOf(pose === 'run' ? 'hard' : hat).map(r => r.y))
export const GLASSES = [rect(5, 5, 3, 1.9, '#15151a'), rect(9, 5, 3, 1.9, '#15151a'), rect(4, 5, 9, 0.5, '#15151a'), rect(5.4, 5.4, 0.8, 0.4, '#ffffff', 0.55), rect(9.4, 5.4, 0.8, 0.4, '#ffffff', 0.55)]

export type Outfit = { hat?: Hat; hasGlasses?: boolean; color?: Tint; isWalking?: boolean }

/** Everything Clawd is made of `t` seconds into a pose, back to front. */
export function clawdFrame(pose: Pose, mood: Mood, t: number, outfit: Outfit = {}): Rect[] {
  const hat = hatOf(pose === 'run' ? 'hard' : outfit.hat ?? 'none')
  const step = (i: number) => (outfit.isWalking ? Math.max(0, Math.sin(t * 11 + (i % 2) * Math.PI)) * 0.8 : 0)
  const body = [
    ...[4.5, 6.5, 9.5, 11.5].map((x, i) => rect(x, 8.8, 1, 2.2 - step(i), SKIN)),
    rect(4, 4, 9, 5, SKIN), rect(4, 8.2, 9, 0.8, SKIN_SHADE), rect(4.6, 4.4, 2.4, 0.45, SKIN_LIGHT),
    rect(4.9, 7.25, 1.1, 0.5, BLUSH), rect(11, 7.25, 1.1, 0.5, BLUSH),
  ]
  const isSweating = mood !== 'calm' || pose === 'lift'
  const drop = isSweating
    ? fade(move([rect(13.15, 2.7, 0.5, 0.7, '#5aa9e6'), rect(12.8, 3.3, 1.2, 1.2, '#5aa9e6')], 0, track([0, 2.4], t, { dur: 1.8, ease: false })),
      track([0, 1, 0], t, { dur: 1.8, keyTimes: [0, 0.2, 1], ease: false }))
    : []
  const drawn = [
    ...rig([
      ...arms(pose, t), ...body,
      ...(pose === 'type' ? [rect(4, 6.4, 9, 1.1, '#ffffff', track([0.08, 0.22, 0.08], t, { dur: 2.2 }))] : []),
      ...(pose === 'cold' ? [rect(4, 4, 9, 5, COLD, 0.22)] : []),
      ...eyes(pose, mood, t), ...(outfit.hasGlasses ? GLASSES : []), ...hat, ...drop, ...(pose === 'lift' ? barbell(t) : []),
    ], pose, mood, t),
    ...props(pose, t),
  ]
  return dye(drawn, outfit.color)
}

export function dye(list: Rect[], color: Tint = 'orange'): Rect[] {
  const tint = TINTS[color]
  return list.map(r => (TINTED.includes(r.color) ? { ...r, color: tint[TINTED.indexOf(r.color)]! } : r))
}

/** The ball he rolls as: its radius on his grid, and the size of the squares it is made of. */
export const BALL = 4
const CELL = 0.5
const BALL_FACE = [
  rect(-2.9, -0.9, 0.5, 0.5, '#ffffff'), rect(1.4, -0.9, 0.5, 0.5, '#ffffff'), rect(-2.9, -0.9, 1.1, 1.5, EYE), rect(1.4, -0.9, 1.1, 1.5, EYE),
  rect(-3.2, 1.1, 1.1, 0.5, BLUSH), rect(2, 1.1, 1.1, 0.5, BLUSH), rect(-2.6, -2.9, 2.2, 0.5, SKIN_LIGHT),
]

/** Clawd tucked into a ball, turned by `angle`. Boxes stay upright, so each square looks up what the turn brings under it. */
export function ballFrame(angle: number, height: number, color?: Tint): Rect[] {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const colorAt = (x: number, y: number): string | null => {
    if (Math.hypot(x, y) > BALL) return null
    const part = BALL_FACE.find(f => x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h)
    if (part) return part.color
    return y > 2.3 && !(y > 2.9 && [-2, -0.6, 0.8, 2].some(foot => Math.abs(x - foot) < 0.35)) ? SKIN_SHADE : SKIN
  }
  const out: Rect[] = []
  for (let y = -BALL; y < BALL; y += CELL) {
    let last: Rect | null = null
    for (let x = -BALL; x < BALL; x += CELL) {
      const [cx, cy] = [x + CELL / 2, y + CELL / 2]
      const found = colorAt(cx * cos + cy * sin, cy * cos - cx * sin)
      if (found !== null && last?.color === found) last.w += CELL
      else if (found === null) last = null
      else out.push(last = rect(FEET[0] + x, FEET[1] - (BALL - y) * height, CELL, CELL * height, found))
    }
  }
  return dye(out, color)
}

/** Dust behind him as he rolls towards `direction`. */
export function dustFrame(t: number, direction: 1 | -1): Rect[] {
  return Array.from({ length: 5 }, (_, i) => {
    const p = (t * 2.2 + i / 5) % 1
    const size = 0.7 - 0.4 * p
    return rect(FEET[0] - direction * (2 + p * 4 + (i % 2)), 10.4 - p * (1 + (i % 3) * 0.6), size, size, '#cfc4e6', 0.7 * (1 - p))
  })
}

/** A frame pressed down onto his feet. */
export const pressed = (list: Rect[], amount: number): Rect[] => scale(list, 1 - 0.16 * amount, 1 - 0.3 * amount, FEET)

export function colorOf(r: Rect): string {
  if (r.alpha === undefined || r.alpha >= 0.995) return r.color
  return r.color + Math.round(Math.max(0, r.alpha) * 255).toString(16).padStart(2, '0')
}
