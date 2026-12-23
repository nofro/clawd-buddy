// What Clawd gets up to when left alone: small acts in his corner, and bigger ones along the message box.
// Each is drawn on his own grid (see frame.ts), facing right; the drawing mirrors it for the right-hand corner.
import { disc, dye, fade, GLASSES, hatOf, line, move, rect, scale, track, turn } from './frame.ts'
import type { Rect } from './frame.ts'
import type { Act, Hat, Tint } from './shapes.ts'

const SKIN = '#d97757'
const EYE = '#2a1a12'
const GOLD = '#f5c451'
const RED = '#f0685f'
const BLUE = '#5aa9e6'
const GREEN = '#59b368'
const PINK = '#c77dff'
const CREAM = '#f3f1ea'
const WHITE = '#ffffff'
const DUST = '#cfc4e6'
const TAU = 2 * Math.PI

const clamp = (v: number, low = 0, high = 1) => Math.max(low, Math.min(high, v))
/** From 0 to 1 as `t` goes from `a` to `b`, easing at both ends. */
const ramp = (t: number, a: number, b: number) => {
  const p = clamp((t - a) / (b - a))
  return p * p * (3 - 2 * p)
}
const mix = (a: number, b: number, p: number) => a + (b - a) * p
/** A hop starting at `a`: 0 to 1 and back. */
const hop = (t: number, a: number, length: number) => {
  const u = (t - a) / length
  return u > 0 && u < 1 ? 4 * u * (1 - u) : 0
}

type Eyes = 'open' | 'happy' | 'shut' | 'flat' | 'wide'
type Stance = {
  left?: number; right?: number; leftLength?: number; rightLength?: number
  eyes?: Eyes; look?: [number, number]; step?: number | null; mouth?: Rect[]; hasLegs?: boolean; isBareheaded?: boolean
}
export type Scene = { far: number; hat: Hat; hasGlasses: boolean }

function eyesOf(eyes: Eyes, t: number): Rect[] {
  switch (eyes) {
    case 'open': return scale([6, 10].flatMap(x => [rect(x, 5.2, 1, 1.6, EYE), rect(x, 5.2, 0.4, 0.4, WHITE)]), 1, t % 4 > 3.85 ? 0.15 : 1, [8.5, 6])
    case 'happy': return [5.9, 9.9].flatMap(x => line([[x, 6.5], [x + 0.6, 5.6], [x + 1.2, 6.5]], 0.5, EYE))
    case 'shut': return [rect(5.7, 6.1, 1.6, 0.5, EYE), rect(9.7, 6.1, 1.6, 0.5, EYE)]
    case 'flat': return [5.8, 9.8].flatMap(x => [rect(x, 5.5, 1.4, 0.5, EYE), rect(x + 0.4, 6, 0.9, 0.7, EYE)])
    case 'wide': return [5.8, 9.8].flatMap(x => [rect(x, 5, 1.3, 2.2, EYE), rect(x, 5, 0.5, 0.5, WHITE)])
  }
}

/** Clawd himself, with the arms and the look the moment asks for. */
function clawd(scene: Scene, t: number, s: Stance = {}): Rect[] {
  const step = (i: number) => (s.step == null ? 0 : Math.max(0, Math.sin(s.step * 11 + (i % 2) * Math.PI)) * 0.8)
  return [
    rect(2.9, s.left ?? 6, 1.3, s.leftLength ?? 1.2, SKIN), rect(12.8, s.right ?? 6, 1.3, s.rightLength ?? 1.2, SKIN),
    ...(s.hasLegs === false ? [] : [4.5, 6.5, 9.5, 11.5].map((x, i) => rect(x, 8.8, 1, 2.2 - step(i), SKIN))),
    rect(4, 4, 9, 5, SKIN), rect(4, 8.2, 9, 0.8, '#bd674c'), rect(4.6, 4.4, 2.4, 0.45, '#e39a82'),
    rect(4.9, 7.25, 1.1, 0.5, '#f4a58a'), rect(11, 7.25, 1.1, 0.5, '#f4a58a'),
    ...move(eyesOf(s.eyes ?? 'open', t), ...(s.look ?? [0, 0])), ...(s.mouth ?? []),
    ...(scene.hasGlasses ? GLASSES : []), ...(s.isBareheaded ? [] : hatOf(scene.hat)),
  ]
}

/** What of these shows above the edge of the message box. */
const aboveEdge = (list: Rect[]): Rect[] => list.filter(r => r.y < 11).map(r => ({ ...r, h: Math.min(r.h, 11 - r.y) }))

const ring = (x: number, y: number, r: number, color: string, alpha?: number): Rect[] => {
  const n = Math.max(8, Math.round(r * 9))
  return Array.from({ length: n }, (_, i) => rect(x + r * Math.cos((i / n) * TAU) - 0.17, y + r * Math.sin((i / n) * TAU) - 0.17, 0.34, 0.34, color, alpha))
}

/** One moment: how far out he is, what is behind him, he, and what is in front. */
type Moment = { x?: number; back?: Rect[]; body: Rect[]; front?: Rect[] }
type Trick = { seconds: number; isBig: boolean; draw: (t: number, scene: Scene) => Moment }

const TRICKS: Record<Exclude<Act, 'walk' | 'roll'>, Trick> = {
  juggle: {
    seconds: 8, isBig: false,
    draw(t, scene) {
      const DROP = 6
      const ball = (i: number, color: string): Rect[] => {
        const p = (t / 1.5 + i / 3) % 1
        const f = (p * 2) % 1
        const isGoing = p < 0.5
        return disc(isGoing ? mix(3.4, 13.6, f) : mix(13.6, 3.4, f), 4.6 - (isGoing ? 5.6 : 6.6) * 4 * f * (1 - f), 0.75, color)
      }
      if (t < DROP) return {
        body: clawd(scene, t, { left: 5 + 0.7 * Math.sin(t * TAU * 2), right: 5 - 0.7 * Math.sin(t * TAU * 2), look: [0.5 * Math.sin((t * TAU) / 1.5), -0.4] }),
        front: [...ball(0, RED), ...ball(1, BLUE), ...ball(2, GREEN)],
      }
      const u = t - DROP
      const height = u < 0.4 ? mix(3, 10.2, (u / 0.4) ** 2) : 10.2 - 2.4 * Math.abs(Math.sin(((u - 0.4) * Math.PI) / 0.45)) * Math.max(0, 1 - (u - 0.4) / 1.1)
      return {
        body: clawd(scene, t, { eyes: u < 0.7 ? 'wide' : 'flat', look: u < 1.5 ? [0.5, 0.4] : [0, 0] }),
        front: [...disc(3.4, 5.6, 0.75, BLUE), ...disc(13.7, 5.6, 0.75, GREEN), ...disc(14.8 + Math.min(u, 1.4) * 2, height, 0.75, RED)],
      }
    },
  },
  coffee: {
    seconds: 8, isBig: false,
    draw(at, scene) {
      const t = at % 4
      const sip = ramp(t, 1, 1.5) - ramp(t, 2.5, 3)
      const [x, y] = [mix(14.6, 9.6, sip), mix(5.1, 5.8, sip)]
      const steam = sip > 0.3 ? [] : [0, 1, 2].flatMap(i => {
        const q = (t / 2 + i / 3) % 1
        return fade([rect(x - 0.8 + i * 0.6 + 0.35 * Math.sin(q * 9 + i), y - 0.5 - q * 3, 0.4, 0.7, WHITE)], 0.7 * Math.sin(q * Math.PI))
      })
      return {
        body: [...clawd(scene, t, { right: mix(6, 6.6, sip), eyes: sip > 0.5 ? 'shut' : t > 3 ? 'happy' : 'open' }), ...(sip > 0.2 ? line([[13.2, 7.2], [x + 1.4, y + 1.4]], 1.1, SKIN) : [])],
        front: [
          rect(x - 1.1, y, 2.3, 2.3, CREAM), rect(x - 1.1, y, 2.3, 0.45, '#6b4226'), rect(x - 1.1, y + 1.2, 2.3, 0.4, BLUE),
          rect(x + 1.2, y + 0.5, 0.75, 0.35, CREAM), rect(x + 1.6, y + 0.5, 0.35, 1.2, CREAM), rect(x + 1.2, y + 1.4, 0.75, 0.35, CREAM), ...steam,
        ],
      }
    },
  },
  dance: {
    seconds: 8, isBig: false,
    draw(t, scene) {
      const sway = Math.sin((t * TAU) / 2)
      const shift = (list: Rect[]) => move(list, sway * 0.9, -Math.abs(Math.sin((t * Math.PI) / 0.5)) * 0.7)
      const isLeftUp = sway > 0
      const notes = [GOLD, BLUE, GREEN, RED].flatMap((color, i) => {
        const q = (t / 2 + i / 4) % 1
        const x = 8.5 + (i % 2 ? 1 : -1) * (6.2 + q * 1.6) + 0.4 * Math.sin(q * 8)
        const y = 3.6 - q * 5.2
        return fade([rect(x, y, 0.35, 1.7, color), rect(x - 0.55, y + 1.3, 0.9, 0.65, color), rect(x, y, 0.95, 0.35, color), rect(x + 0.7, y, 0.3, 0.7, color)], 1.6 * Math.sin(q * Math.PI))
      })
      const band = '#3a3d47'
      return {
        // His hat would sit on the headphones.
        body: shift(clawd(scene, t, { left: isLeftUp ? 3.2 : 6.2, right: isLeftUp ? 6.2 : 3.2, leftLength: isLeftUp ? 2.6 : 1.2, rightLength: isLeftUp ? 1.2 : 2.6, eyes: 'happy', isBareheaded: true })),
        front: [...shift([rect(4.2, 3.1, 8.6, 0.6, band), rect(3.6, 3.4, 0.7, 2, band), rect(12.7, 3.4, 0.7, 2, band), rect(3.1, 4.9, 1.3, 2.2, PINK), rect(12.6, 4.9, 1.3, 2.2, PINK)]), ...notes],
      }
    },
  },
  yoyo: {
    seconds: 8, isBig: false,
    draw(t, scene) {
      const hand: [number, number] = [13.9, 6.6]
      let [x, y] = [hand[0], 7.1]
      if (t < 4 || t >= 6.5) y = t >= 7.5 ? 7.1 : 7.1 + 3 * Math.sin(((t < 4 ? t : t - 2.5) % 1) * Math.PI)
      else {
        // Twice round.
        const reach = Math.max(0.5, 3.4 * ramp(t, 4, 4.35) - 2.9 * ramp(t, 6.1, 6.5))
        const angle = Math.PI / 2 + TAU * ramp(t, 4.3, 6.2) * 2
        ;[x, y] = [hand[0] + reach * Math.cos(angle), hand[1] + reach * Math.sin(angle)]
      }
      return {
        body: clawd(scene, t, { right: 6 + (t < 4 ? 0.35 * Math.sin(t * TAU) : 0), look: [0.5, clamp((y - 7) / 6, -0.5, 0.5)], eyes: t > 6.6 && t < 7.6 ? 'happy' : 'open' }),
        front: [...line([hand, [x, y]], 0.16, CREAM), ...disc(x, y, 0.95, RED), ...turn([rect(x - 0.65, y - 0.17, 1.3, 0.34, '#ffd0cc')], t * 1026, [x, y]), ...disc(x, y, 0.3, GOLD)],
      }
    },
  },
  bubbles: {
    seconds: 10.4, isBig: false,
    draw(t, scene) {
      const bubbles = [1.1, 0.8, 1.35, 0.95].flatMap((size, i) => {
        const u = (t - 0.3 - i * 2) / 3.6
        if (u <= 0 || u > 1.06) return []
        const x = 14.8 + 0.8 * Math.sin(u * 7 + i) + u * 1.2 * (i % 2 ? -3 : 1)
        const y = 4 - ramp(u, 0.12, 1.3) * 7.2
        if (u > 1) return Array.from({ length: 6 }, (_, j) => rect(x + 1.5 * Math.cos((j * TAU) / 6) - 0.15, y + 1.5 * Math.sin((j * TAU) / 6) - 0.15, 0.32, 0.32, WHITE))
        const r = size * ramp(u, 0, 0.2)
        return [...fade(disc(x, y, r * 0.95, '#9fd8ff'), 0.2), ...ring(x, y, r, '#bfe6ff', 0.9), rect(x - r * 0.55, y - r * 0.55, 0.4, 0.4, WHITE)]
      })
      const isBlowing = t < 8 && t % 2 > 0.3 && t % 2 < 1
      return {
        body: clawd(scene, t, { right: 6.4, eyes: isBlowing ? 'shut' : 'open', look: isBlowing ? [0, 0] : [0.4, -0.5], mouth: isBlowing ? [rect(8.1, 7, 0.8, 0.8, EYE)] : [] }),
        front: [...line([[13.6, 7], [14.4, 5]], 0.35, PINK), ...ring(14.7, 4.1, 0.8, PINK), ...bubbles],
      }
    },
  },
  stretch: {
    seconds: 4, isBig: false,
    draw(t, scene) {
      const p = ramp(t, 0.6, 1.5) - ramp(t, 2.6, 3)
      const tremble = p > 0.95 ? track([0, 0.1, 0], t, { dur: 0.3 }) : 0
      const reach = { left: mix(6, 1.4, p), right: mix(6, 1.4, p), leftLength: mix(1.2, 4, p), rightLength: mix(1.2, 4, p) }
      const yawn = p > 0.4 ? [rect(8.5 - 0.8 * p, 6.9, 1.6 * p, 1.2 * p, EYE), rect(8.5 - 0.4 * p, 7.6, 0.8 * p, 0.4 * p, RED)] : []
      const settle = 0.12 * (ramp(t, 2.8, 3.05) - ramp(t, 3.05, 3.4))
      return { body: scale(clawd(scene, t, { ...reach, eyes: p > 0.25 ? 'shut' : t > 3 ? 'happy' : 'open', mouth: yawn }), 1 - 0.07 * p + tremble * 0.2, 1 + 0.2 * p + tremble - settle, [8.5, 11]) }
    },
  },
  skateboard: {
    seconds: 9.6, isBig: true,
    draw(t, scene) {
      const x = scene.far * (ramp(t, 0.6, 4.2) - ramp(t, 5.2, 8.8))
      const direction = t < 5 ? 1 : -1
      const isRiding = (t > 0.6 && t < 4.2) || (t > 5.2 && t < 8.8)
      const height = hop(t, 2, 0.8) + hop(t, 6.6, 0.8)
      const tilt = height > 0 ? direction * -16 * Math.cos((Math.PI * (t - (t < 5 ? 2 : 6.6))) / 0.8) : 0
      const board = turn([
        ...(tilt === 0 ? [rect(4, 9.7, 9, 0.55, GREEN), rect(3, 9.4, 1.1, 0.55, GREEN), rect(12.9, 9.4, 1.1, 0.55, GREEN)] : Array.from({ length: 22 }, (_, i) => rect(3 + i * 0.5, i < 2 || i > 19 ? 9.4 : 9.7, 0.5, 0.55, GREEN))),
        ...disc(5, 10.55, 0.5, CREAM), ...disc(12, 10.55, 0.5, CREAM),
      ], tilt, [8.5, 10])
      const arms = height > 0 ? { left: 3.8, right: 3.8, leftLength: 2, rightLength: 2 } : { left: 5.4, right: 5.4 }
      const wind = isRiding && height === 0 ? [0, 1, 2].map(i => rect(8.5 - direction * (7 + ((t * 9 + i * 3) % 5)), 4.5 + i * 2.2, 1.8, 0.25, DUST, 0.6)) : []
      const on = 1.35 * (ramp(t, 0.1, 0.5) - ramp(t, 9, 9.4))
      return {
        x, back: [...move(board, x, -height * 3.1), ...move(wind, x, 0)],
        body: move(clawd(scene, t, { ...arms, eyes: height > 0 ? 'happy' : 'open', look: [isRiding ? direction * 0.5 : 0, 0] }), x, -height * 3.1 - on),
      }
    },
  },
  butterfly: {
    seconds: 9.6, isBig: true,
    draw(t, scene) {
      const reach = Math.max(4, scene.far - 4)
      const x = reach * (ramp(t, 0.8, 4.4) - ramp(t, 6.4, 9.4))
      const isRunning = (t > 0.8 && t < 4.4) || (t > 6.4 && t < 9.4)
      const leap = (hop(t, 4.5, 0.55) + hop(t, 5.2, 0.55)) * 2.8
      const away = ramp(t, 5.6, 7.2)
      const left = reach * ramp(5.6, 0.8, 4.4) + 17
      const bx = t < 5.6 ? x + 17 + 2 * Math.sin(t * 2.2) : left + 2 * Math.sin(5.6 * 2.2) + away * 16
      const by = t < 5.6 ? 2.6 + 1.7 * Math.sin(t * 3.1) - (leap > 0 ? 2.4 : 0) : mix(2.6 + 1.7 * Math.sin(5.6 * 3.1), -3, away)
      const wing = 0.35 + 0.65 * Math.abs(Math.sin(t * 13))
      const butterfly = [
        rect(bx - 0.17, by - 0.8, 0.34, 1.9, EYE), rect(bx - 0.17 - 1.6 * wing, by - 1.2, 1.6 * wing, 1.3, '#ffb03a'), rect(bx + 0.17, by - 1.2, 1.6 * wing, 1.3, '#ffb03a'),
        rect(bx - 0.17 - 1.1 * wing, by + 0.1, 1.1 * wing, 1, RED), rect(bx + 0.17, by + 0.1, 1.1 * wing, 1, RED),
      ]
      const isLeaping = leap > 0
      return {
        x,
        body: move(clawd(scene, t, {
          left: isLeaping ? 3 : 6, right: isLeaping ? 2.6 : isRunning ? 5 : 6, leftLength: isLeaping ? 2.4 : 1.2, rightLength: isLeaping ? 2.8 : 1.2,
          eyes: t > 5.9 && t < 6.4 ? 'flat' : 'open', look: [t < 5.9 ? 0.6 : -0.6, t < 5.9 ? -0.5 : 0], step: isRunning ? t : null,
        }), x, -leap),
        front: fade(butterfly, 1.5 - 1.5 * away),
      }
    },
  },
  fishing: {
    seconds: 9.4, isBig: true,
    draw(t, scene) {
      const isBite = t > 3.6 && t < 4.4
      const reel = ramp(t, 4.4, 5.6)
      const toss = ramp(t, 7.4, 8.2)
      const tip: [number, number] = [isBite ? 20.6 : 21, -0.6 + (isBite ? 1.4 : reel > 0 && toss <= 0 ? 0.9 : 0) + (t < 0.7 ? -2.5 * Math.sin((t / 0.7) * Math.PI) : 0)]
      const hook: [number, number] = [tip[0] + (reel > 0.95 ? 0.9 * Math.sin(t * 3.3) : 0), mix(11.2, tip[1] + 4.5, reel)]
      const string = line([tip, toss > 0 ? [tip[0], tip[1] + 2] : [hook[0], hook[1] + (isBite ? 0.5 * Math.sin(t * 40) : 0)]], 0.14, CREAM)
      const dip = 0.25 * Math.sin(t * 3) + (isBite ? 0.7 : 0)
      const float = reel > 0 ? [] : [rect(tip[0] - 0.45, 10 + dip, 0.9, 0.55, RED), rect(tip[0] - 0.45, 10.5 + dip, 0.9, 0.4, WHITE)]
      const ripples = t < 0.6 || reel > 0 ? [] : [0, 0.5].map(from => {
        const q = (t * 0.8 + from) % 1
        const w = isBite ? 2 : 1
        return rect(tip[0] - 1 - q * 2 * w, 10.85, 2 + q * 4 * w, 0.28, '#7db4ee', 0.9 * (1 - q))
      })
      // Reeled in: an old boot, which he looks at and throws away.
      const [bx, by] = [hook[0] + toss * 9, hook[1] - 12 * toss * (1 - toss) + toss * 8]
      const drips = toss > 0 ? [] : [0, 1.5].map((from, i) => rect(bx - 0.4 + i * 1.8, by + 3.9 + ((t * 5 + from) % 3), 0.35, 0.6, '#7db4ee'))
      const boot = reel < 0.02 ? [] : fade(aboveEdge([
        rect(bx - 0.9, by, 1.7, 2.6, '#7a5230'), rect(bx - 0.9, by + 2.2, 3.2, 1.3, '#7a5230'), rect(bx - 0.9, by + 3.4, 3.2, 0.4, '#3b2413'),
        rect(bx - 1.1, by - 0.1, 2.1, 0.5, '#9a6b3f'), rect(bx + 0.2, by + 0.9, 0.6, 0.25, GOLD), rect(bx + 0.2, by + 1.6, 0.6, 0.25, GOLD), ...drips,
      ]), 1.3 - toss * 1.3)
      const sit = 1.6 * (ramp(t, 0, 0.3) - ramp(t, 9.1, 9.4))
      // His legs hang over the edge of the message box.
      const legs = [4.5, 6.5, 9.5, 11.5].map((x, i) => rect(x, 8.6 + sit, 1, 2.4 + 0.3 * Math.sin(t * 2.4 + i) * (sit / 1.6), SKIN))
      return {
        back: ripples,
        body: [...move(clawd(scene, t, { hasLegs: false, right: 6 - reel * 0.6, eyes: isBite ? 'wide' : reel > 0.95 && t < 8.4 ? 'flat' : 'open', look: [t < 8.3 ? 0.6 : 0, isBite ? 0 : 0.2] }), 0, sit), ...legs],
        front: [...line([[13.4, 8], tip], 0.42, '#a87547'), rect(13.9, 7.1, 1, 1, '#c9c5ba'), ...string, ...float, ...boot, ...(isBite ? [rect(8.1, -1.4, 0.9, 2.4, GOLD), rect(8.1, 1.5, 0.9, 0.8, GOLD)] : [])],
      }
    },
  },
  plane: {
    seconds: 10, isBig: true,
    draw(t, scene) {
      const land = scene.far + 2
      const u = clamp((t - 1) / 3)
      const loop = clamp((u - 0.35) / 0.3)
      const hasIt = t > 6.9
      const isRunning = (t > 4.2 && t < 6.4) || (t > 7.2 && t < 9.4)
      const x = (land - 12) * (ramp(t, 4.2, 6.4) - ramp(t, 7.2, 9.4))
      const flown = u < 0.35 ? u * 1.1 : u < 0.65 ? 0.385 + 0.1 * loop : 0.485 + (u - 0.65) * 1.47
      let [px, py] = [mix(15.5, land + 4, flown) + 2.6 * Math.sin(loop * TAU), Math.min(10, mix(4.6, 10, u < 0.65 ? u * 0.2 : 0.13 + (u - 0.65) * 2.48)) - 2.6 * (1 - Math.cos(loop * TAU))]
      if (t < 1) [px, py] = [mix(14.5, 12.5, ramp(t, 0.3, 0.7)) + (t > 0.8 ? 15 * (t - 0.8) : 0), 4.6]
      if (hasIt) [px, py] = [x + 15, 4.8]
      let plane = [
        rect(-2.4, -1.3, 1.3, 0.45, WHITE), rect(-2.2, -0.85, 2.5, 0.45, WHITE), rect(-2, -0.4, 3.7, 0.4, WHITE),
        rect(-1.8, 0, 4.6, 0.35, '#dfe6f2'), rect(-1.3, 0.35, 2.4, 0.4, '#a9b6cf'), rect(-1, 0.75, 1, 0.35, '#a9b6cf'),
      ]
      // By quarter turns through the loop, which leave its strips whole; nose first towards home.
      const quarters = t < 1 || hasIt ? 0 : Math.round(loop * 4) % 4
      for (let i = 0; i < quarters; i++) plane = plane.map(r => ({ ...r, x: r.y, y: -r.x - r.w, w: r.h, h: r.w }))
      if (hasIt && t < 9.5) plane = plane.map(r => ({ ...r, x: -r.x - r.w }))
      const isPicking = t > 6.4 && t < 6.9
      return {
        x,
        body: move(clawd(scene, t, {
          right: t < 1 ? 5 : hasIt ? 4.9 : isPicking ? 8.6 : 6, eyes: t > 9.4 ? 'happy' : 'open', step: isRunning ? t : null,
          look: t < 4.2 ? [0.6, clamp((py - 6) / 8, -0.5, 0.5)] : [isRunning ? (t < 7 ? 0.5 : -0.5) : 0, isPicking ? 0.5 : 0],
        }), x, 0),
        front: move(plane, px, py),
      }
    },
  },
  jetpack: {
    seconds: 10, isBig: true,
    draw(t, scene) {
      const lift = ramp(t, 0.6, 1.5) - ramp(t, 8.2, 8.9)
      const x = scene.far * (ramp(t, 1.3, 4.5) - ramp(t, 5, 8.1))
      const y = -lift * (2.9 + 0.4 * Math.sin(t * 3))
      const direction = t < 4.75 ? 1 : -1
      const isOn = t > 0.35 && t < 8.85
      const isFlying = (t > 1.6 && t < 4.3) || (t > 5.3 && t < 7.9)
      const wobble = t > 8.9 && t < 9.6 ? 3 * Math.sin((t - 8.9) * 22) * (1 - (t - 8.9) / 0.7) : 0
      const place = (list: Rect[]) => move(turn(list, (isFlying ? direction * 3 : 0) + wobble, [8.5, 11]), x, y)
      const flames = !isOn ? [] : [2.2, 13.6].flatMap(q => {
        const f = 0.6 + 0.4 * Math.abs(Math.sin(t * 31 + q))
        return [rect(q, 8.5, 1.2, 2.4 * f, '#f07f2e'), rect(q + 0.2, 8.5, 0.8, 1.6 * f, GOLD), rect(q + 0.4, 8.5, 0.4, 0.8 * f, '#fff6d0')]
      })
      const packs = [2.1, 13.5].flatMap(q => [rect(q, 4.3, 1.4, 3.6, '#8f96a3'), rect(q, 4.3, 0.4, 3.6, '#c3c9d4'), rect(q + 0.2, 3.6, 1, 0.7, RED), rect(q + 0.1, 7.9, 1.2, 0.6, '#474c57')])
      const smoke = !isOn ? [] : Array.from({ length: 8 }, (_, i) => {
        const p = (t * 1.6 + i / 8) % 1
        return rect((i % 2 ? 14.2 : 2.8) - direction * p * 3 * (lift > 0.9 ? 1 : 0) + ((i % 3) - 1) * p * 1.6 - 0.4, 10.6 + p * (lift > 0.5 ? 2 : 0.2) - 0.4, 0.6 + 0.8 * p, 0.6 + 0.8 * p, DUST, 0.55 * (1 - p))
      })
      return {
        x, back: [...move(smoke, x, y), ...place([...flames, ...packs])],
        body: place(clawd(scene, t, { left: 6.2, right: 6.2, eyes: lift > 0.6 ? 'happy' : t > 8.9 && t < 9.6 ? 'wide' : 'open' })),
      }
    },
  },
}

export const CORNER = Object.entries(TRICKS).flatMap(([name, trick]) => (trick.isBig ? [] : [name as Act]))
export const BIG = Object.entries(TRICKS).flatMap(([name, trick]) => (trick.isBig ? [name as Act] : []))
export const ACTS: readonly Act[] = ['walk', 'roll', ...CORNER, ...BIG]
/** How far out, on his grid, a big one goes at most, and the least room it needs. */
export const FARTHEST = 44
export const LEAST = 20

export const isTrick = (act: Act | undefined): act is Exclude<Act, 'walk' | 'roll'> => act !== undefined && act in TRICKS
export const trickTime = (act: Act): number => (isTrick(act) ? TRICKS[act].seconds : 0)

/** An act `t` seconds in: how far he is from his corner, and everything drawn, measured from there. */
export function trickFrame(act: Act, t: number, scene: Scene, color?: Tint): { x: number; rects: Rect[] } {
  if (!isTrick(act)) return { x: 0, rects: [] }
  const { seconds, draw } = TRICKS[act]
  const { x = 0, back = [], body, front = [] } = draw(clamp(t, 0, seconds), scene)
  // What he plays with comes and goes softly.
  const shown = clamp(Math.min(t, seconds - t) / 0.25)
  return { x, rects: dye(move([...fade(back, shown), ...body, ...fade(front, shown)], -x, 0).filter(r => r.w > 0 && r.h > 0), color) }
}

/** How often each kind comes up against the others. */
const weightOf = (act: Act) => (act === 'walk' || act === 'roll' ? 3 : CORNER.includes(act) ? 2 : 1)
/** What he does next: at random, big ones less often, and nothing he did lately. */
export function nextAct(before: readonly Act[], options: readonly Act[], chance: number): Act | null {
  const lately = Math.min(4, options.length - 1)
  const recent = lately > 0 ? before.slice(-lately) : []
  const pool = options.filter(act => !recent.includes(act))
  let left = chance * pool.reduce((sum, act) => sum + weightOf(act), 0)
  for (const act of pool) {
    left -= weightOf(act)
    if (left < 0) return act
  }
  return pool.at(-1) ?? null
}
