// The drawing: finds the message box's edge under its own region, stands Clawd on it, plays the
// pose and reports a click. Runs in the app's drawing frame, with no `$`.
import type { ClientSurface } from 'claude-code'

import { clawdFrame, colorOf, handShift, topOf } from './frame.ts'
import { gradeColor, gradeOf } from './quality.ts'
import type { BuddyProps, Usage } from './shapes.ts'

type Local = { tick: number; isHovered: boolean }

const TICK_MS = 80
/** At scale 1 a unit of his grid is about 4 px: half a character across, a quarter of a line down. */
const UNIT_COLUMN = 0.5
const UNIT_ROW = 0.25
const FEET = 11
/** How far in from the box's rounded corner he stands. */
const INSET = 1
/** How long the rating is, in columns: badge, gap, number. */
const RATING = 8
/** A usage meter: name, bar, percent and the gap before the next. */
const BAR = 4
const meterWidth = (u: Usage, hasBar: boolean) => u.label.length + 1 + (hasBar ? BAR + 1 : 0) + 4 + 2
const meterColor = (percent: number) => (percent >= 90 ? '#f0685f' : percent >= 75 ? '#e0a030' : '#2f9e55')
/** Poses calm enough for half the frames. */
const CALM = new Set(['idle', 'sleep', 'read', 'think', 'web'])

/** Seconds he rests in his corner before and between walks, and columns he walks a second. */
const REST = 25
const PACE = 5
/** Seconds he looks around at the far end. */
const LOOK = 4

let latest: BuddyProps | null = null
let shownPose = ''
let poseTick = 0
/** Seconds of idling that count towards a walk, and how far from his corner he may go. */
let idled = 0
let range = 0
/** Called away mid-walk: how far from his corner he still is. */
let away = 0
/** The finished task he waves about, whether anybody was away for it, and ticks since they came back. */
let seenAlert: number | null = null
let wasAway = false
let backTicks = 0

/** The top edge of the message box, or of whatever is stacked on it. */
export function findEdge(surface: Pick<ClientSurface<Local>, 'beneath' | 'columns' | 'rows'>): { x: number; y: number; columns: number } | null {
  let best: { x: number; y: number; columns: number } | null = null
  for (const b of surface.beneath) {
    if (b.kind !== 'interface' || b.y < 1 || b.y + b.rows < surface.rows - 0.5) continue
    if (best === null || b.columns > best.columns) best = { x: b.x, y: b.y, columns: b.columns }
  }
  return best
}

/** How far along his walk he is after `seconds` of idling: rest, out, look around, back. */
export function walkAt(seconds: number, reach: number): { offset: number; isWalking: boolean } {
  if (reach < 4) return { offset: 0, isWalking: false }
  const out = reach / PACE
  const pause = LOOK
  const at = seconds % (REST + out * 2 + pause)
  if (at < REST) return { offset: 0, isWalking: false }
  if (at < REST + out) return { offset: (at - REST) * PACE, isWalking: true }
  if (at < REST + out + pause) return { offset: reach, isWalking: false }
  return { offset: Math.max(0, reach - (at - REST - out - pause) * PACE), isWalking: true }
}

const SIGN = ' Compact me? '
/** How far down, in rows, the flag's column `i` hangs at `seconds`: still at the stick, freest at its far end. */
export function rippleAt(i: number, seconds: number, isStickLeft: boolean): number {
  const out = (isStickLeft ? i : SIGN.length - 1 - i) / (SIGN.length - 1)
  return Math.sin(seconds * 3.4 - out * 3.2) * 0.12 * out
}

/** The cloth's color at column `i`: lit where a fold faces the light, in shade where it turns away. */
export function clothAt(i: number, seconds: number, isStickLeft: boolean): string {
  const out = (isStickLeft ? i : SIGN.length - 1 - i) / (SIGN.length - 1)
  const shade = (0.5 - 0.5 * Math.cos(seconds * 3.4 - out * 6)) * (0.35 + 0.65 * out)
  const mix = (from: number, to: number) => Math.round(from + (to - from) * shade).toString(16).padStart(2, '0')
  return `#${mix(255, 196)}${mix(255, 188)}${mix(255, 214)}`
}

type Area = { top: number; bottom: number; width: number }

/** Whether no chat text lies where he would stand with his left side at `x`. */
export function isClear(beneath: ClientSurface<Local>['beneath'], x: number, area: Area): boolean {
  return !beneath.some(b =>
    b.kind === 'conversation' && b.x < x + area.width && b.x + b.columns > x &&
    Math.min(b.y + b.rows, area.bottom) - Math.max(b.y, area.top) > 0.05)
}

export default function Clawd(props: BuddyProps, surface: ClientSurface<Local>) {
  const { Box, Text } = surface.elements
  latest = props
  if (props.alert !== null && props.alert !== seenAlert && !surface.isWindowFocused) wasAway = true
  if (surface.state === undefined) {
    let tick = 0
    surface.every(TICK_MS, () => {
      tick += 1
      if (latest !== null && latest.alert !== null && latest.alert !== seenAlert) {
        if (!surface.isWindowFocused) {
          wasAway = true
          backTicks = 0
        } else if (!wasAway || ++backTicks > 25) {
          // Seen: at once by someone who was here all along, else after a last wave hello.
          seenAlert = latest.alert
          wasAway = false
          backTicks = 0
          surface.post({ seen: seenAlert })
        }
      }
      if (surface.isMotionReduced) return
      const isHovered = surface.state?.isHovered ?? false
      const mayWalk = latest?.pose === 'idle' && latest.canStroll && latest.mood !== 'panic' && away === 0
      let isMoving = away > 0
      away = Math.max(0, away - 2)
      if (!mayWalk) {
        // Called away mid-walk: he walks home from there, not in one jump.
        if (idled > 0) away = walkAt(idled, range).offset
        idled = 0
      } else if (!isHovered) {
        idled += TICK_MS / 1000
        // Each rest counts from nought and lasts while there is no room, so a new route always starts in his corner.
        if (range < 4) idled = Math.min(idled, REST - 1)
        else if (idled >= REST + (range / PACE) * 2 + LOOK) idled = 0
      }
      if (away > 0 || (mayWalk && walkAt(idled, range).isWalking)) isMoving = true
      if (!isMoving && latest !== null && !latest.hasSign && CALM.has(latest.pose) && tick % 2 === 1) return
      surface.setState({ isHovered, tick })
    })
    surface.onPointer(e => {
      if (e.type === 'enter') surface.setState({ tick, isHovered: true })
      if (e.type === 'leave') surface.setState({ tick, isHovered: false })
      if (e.type === 'down' && (e.button ?? 'left') === 'left') surface.post({ press: 'clawd' })
    })
    surface.setState({ tick: 0, isHovered: false })
  }
  const { tick, isHovered } = surface.state ?? { tick: 0, isHovered: false }
  const isWaving = props.alert !== null && props.alert !== seenAlert && wasAway && props.pose !== 'ask'
  const pose = isWaving ? 'wave' : props.pose
  if (shownPose !== pose) {
    shownPose = pose
    poseTick = tick
  }

  const edge = findEdge(surface)
  // Not laid out yet: hold the room, draw nothing.
  if (edge === null) return <Box width="100%" height="100%" />

  const COLUMN = UNIT_COLUMN * props.scale
  const ROW = UNIT_ROW * props.scale
  const WIDTH = 18 * COLUMN
  const isLeft = props.side === 'left'
  const home = isLeft ? edge.x + INSET : edge.x + edge.columns - INSET - WIDTH
  const row = (y: number) => edge.y - (FEET - y) * ROW

  // The app paints an unseen strip along the foot of the chat, wider than the message box. Chat text never is.
  const under = surface.beneath.filter(b => !(b.x < edge.x - 1 && b.x + b.columns > edge.x + edge.columns + 1))

  // Out from his corner, as far as there is no text in the way.
  const area: Area = { top: row(topOf(props.hat, pose) - 0.5), bottom: edge.y - 0.1, width: 13 * COLUMN }
  const at = (offset: number) => home + (isLeft ? offset : -offset) + 2.5 * COLUMN

  const say = isHovered && pose !== 'compact' ? 'Compact' : isWaving ? 'Done!' : null
  // His text stays in his corner while he strolls over it; short of room it drops the bars, then the usage.
  const room = isLeft ? edge.x + edge.columns - (home + WIDTH + 0.5) : home - 0.5 - edge.x
  const ratingWidth = say !== null || props.score !== null ? RATING : 0
  const limitWidth = props.limit === null ? 0 : props.limit.length + 1
  const metersWidth = (hasBars: boolean) => props.usage.reduce((sum, u) => sum + meterWidth(u, hasBars), 0)
  const hasBars = ratingWidth + metersWidth(true) <= room
  const meters = ratingWidth + metersWidth(hasBars) <= room ? props.usage : []
  const labelWidth = ratingWidth + limitWidth + (meters.length > 0 ? metersWidth(hasBars) : 0)
  const labelLeft = isLeft ? home + WIDTH + 0.5 : home - labelWidth - 0.5

  // His flag reaches out ahead of him: it stays over the message box, and off text it does not cover already.
  const flagTop = edge.y - Math.max(3.2, 7 * ROW + 1.3)
  const flagArea: Area = { top: flagTop, bottom: flagTop + 1.3, width: SIGN.length + 0.4 * props.scale }
  const flagAt = (offset: number) => isLeft ? home + offset + 14.2 * COLUMN : home - offset + 2.8 * COLUMN - flagArea.width
  const isFlagFree = !props.hasSign || !isClear(under, flagAt(0), flagArea)
  // Over his own text and out at its far side, so he never stops on top of it.
  const pastText = labelWidth === 0 ? 0 : WIDTH + labelWidth
  const strollEnd = Math.min(edge.columns - WIDTH - INSET * 2, Math.max(40, pastText), props.hasSign ? edge.columns - INSET * 2 - 14.2 * COLUMN - flagArea.width : Infinity)
  let clear = 0
  while (clear + 1 <= strollEnd && isClear(under, at(clear + 1), area) && (isFlagFree || isClear(under, flagAt(clear + 1), flagArea))) clear += 1
  // Once he has set off he keeps to his route: chat text scrolling past must not cut it short under him.
  if (idled < REST) range = clear

  // By the walk itself, not by his pose: a pose that changes mid-walk leaves him where he is until the next tick.
  const walk = away === 0 && !surface.isMotionReduced ? walkAt(idled, range) : { offset: 0, isWalking: false }
  const isWalking = (walk.isWalking && !isHovered) || away > 0
  const left = home + (isLeft ? 1 : -1) * (surface.isMotionReduced ? 0 : away + walk.offset)
  // Under reduced motion he holds a still frame, one with every prop showing.
  const seconds = surface.isMotionReduced ? 0.6 : (Math.max(0, tick - poseTick) * TICK_MS) / 1000
  const signWidth = SIGN.length
  const hand = handShift(pose, props.mood, seconds)
  const stick = 0.4 * props.scale
  const stickLeft = left + ((isLeft ? 14.2 : 2.8) + hand.x) * COLUMN - (isLeft ? 0 : stick)
  // The cloth hangs from the stick's far side.
  const signLeft = isLeft ? stickLeft + stick : stickLeft - signWidth
  const signTop = flagTop + hand.y * ROW
  const outfit = { hat: props.hat, hasGlasses: props.hasGlasses, color: props.color, isWalking }

  return (
    <Box width="100%" height="100%">
      {labelWidth === 0 ? null : (
        <Box position="absolute" left={labelLeft} top={edge.y - 1.3} width={labelWidth} height={1} flexDirection="row">
          {say !== null ? (
            <Box width={RATING} height={1}><Text bold color="text">{say}</Text></Box>
          ) : props.score === null ? null : (
            <Box width={RATING} height={1} flexDirection="row">
              <Box width={3} height={1} justifyContent="center" backgroundColor={gradeColor(props.score)}>
                <Text bold color="#ffffff">{gradeOf(props.score)}</Text>
              </Box>
              <Text bold color="text">{` ${props.score}`}</Text>
            </Box>
          )}
          {meters.map(u => (
            <Box width={meterWidth(u, hasBars)} height={1} flexDirection="row" alignItems="center">
              <Box width={u.label.length + 1} height={1}><Text color="text">{u.label}</Text></Box>
              {hasBars ? <Box width={BAR} height={0.35} backgroundColor="#ffffff40">
                <Box width={(BAR * Math.min(100, Math.max(0, u.percent))) / 100} height={0.35} backgroundColor={meterColor(u.percent)} />
              </Box> : null}
              <Box width={hasBars ? 5 : 4} height={1} paddingLeft={hasBars ? 1 : 0}><Text bold color={u.percent >= 75 ? meterColor(u.percent) : 'text'}>{`${u.percent}%`}</Text></Box>
            </Box>
          ))}
          {props.limit === null ? null : <Text bold color="#f0685f">{props.limit}</Text>}
        </Box>
      )}
      {/* An all but invisible pad, so the gaps between his legs and arms take a click too. */}
      <Box position="absolute" left={left + 2.5 * COLUMN} top={row(3)} width={12 * COLUMN} height={8 * ROW} backgroundColor="#00000003" />
      {props.hasSign ? [
        <Box position="absolute" left={stickLeft} top={signTop - 0.1} width={stick} height={Math.max(0.2, row(7 + hand.y) - signTop + 0.1)} backgroundColor="#6f4a28" />,
        <Box position="absolute" left={stickLeft} top={signTop - 0.1} width={stick * 0.65} height={Math.max(0.2, row(7 + hand.y) - signTop + 0.1)} backgroundColor="#a87547" />,
        <Box position="absolute" left={stickLeft + stick * 0.15} top={signTop - 0.1} width={stick * 0.2} height={Math.max(0.2, row(7 + hand.y) - signTop + 0.1)} backgroundColor="#d3a06d" />,
        <Box position="absolute" left={stickLeft - stick * 0.25} top={signTop - 0.35} width={stick * 1.5} height={0.3} backgroundColor="#d9a02c" />,
        <Box position="absolute" left={stickLeft} top={signTop - 0.32} width={stick * 0.5} height={0.12} backgroundColor="#ffe08a" />,
      ] : null}
      {clawdFrame(pose, props.mood, seconds, outfit).map(r => (
        <Box position="absolute" left={left + r.x * COLUMN} top={row(r.y)} width={r.w * COLUMN} height={r.h * ROW} backgroundColor={colorOf(r)} />
      ))}
      {props.hasSign ? (
        [...SIGN].flatMap((letter, i) => {
          const at = surface.isMotionReduced ? 0 : seconds
          const top = signTop + (surface.isMotionReduced ? 0 : rippleAt(i, seconds, isLeft))
          // A hair wider than its letter, so no gap shows between two columns of the flag.
          const width = i === SIGN.length - 1 ? 1 : 1.08
          return [
            <Box position="absolute" left={signLeft + i} top={top + 0.1} width={width} height={1.32} backgroundColor="#8d83a6" />,
            <Box position="absolute" left={signLeft + i} top={top} width={width} height={1.3} justifyContent="center" alignItems="center" backgroundColor={clothAt(i, at, isLeft)}>
              {letter === ' ' ? null : <Text bold color="#1f1e1d">{letter}</Text>}
            </Box>,
          ]
        })
      ) : null}
    </Box>
  )
}
