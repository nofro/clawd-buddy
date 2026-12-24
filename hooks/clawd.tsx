// The drawing: finds the message box's edge under its own region, stands Clawd on it, plays the
// pose and reports a click. Runs in the app's drawing frame, with no `$`.
import type { ClientSurface } from 'claude-code'

import type { Rect } from './frame.ts'
import { BIG, CORNER, FARTHEST, isTrick, LEAST, nextAct, trickFrame, trickTime } from './idle.ts'
import type { Act } from './shapes.ts'
import { ballFrame, clawdFrame, colorOf, dustFrame, handShift, pressed, topOf } from './frame.ts'
import { gradeColor, gradeOf } from './quality.ts'
import type { BuddyProps, Meter } from './shapes.ts'

/** What the pointer is on: his usage figures, the word on the cache, or him and everything else. */
type Target = 'clawd' | 'usage' | 'chill'
type Local = { tick: number; hover: Target | null }

const TICK_MS = 80
/** At scale 1 a unit of his grid is about 4 px: half a character across, a quarter of a line down. */
const UNIT_COLUMN = 0.5
const UNIT_ROW = 0.25
const FEET = 11
/** How far in from the box's rounded corner he stands. */
const INSET = 1
/** Cells between two of his figures; within one there is a single cell. */
const APART = 2.5
/** How long the rating is, in columns: badge, gap, number of two digits, and the gap after it. */
const RATING = 6 + APART
/** Cells between him and his text: half a one, and the width of the grade's box, for his anvil. */
const GAP = 3.5
/** What a click on his figures does, shown over them while the pointer is there. */
const HINT = 'Click, then Enter: /usage'
/** What the word on the cache means for the person and what to do about it, a line each. */
function chillHint(chill: number, isLong: boolean, isSoon: boolean): string[] {
  if (!isSoon) return [`Warm :: messages cost less for ${chill} more min`, 'Staying here :: nothing to do', 'Away for longer than that :: click here to add time']
  if (chill > 0) return ['Cold soon :: your next message will cost more', 'Finished with this chat :: do nothing', 'Coming back to it :: click here to add time']
  if (!isLong) return ['Cold :: this chat is short', 'Nothing to do :: send messages as normal']
  return ['Cold :: your next message costs more', 'Sending 1 or 2 messages :: send as normal', 'Sending a lot more :: click Clawd first']
}
const HINT_ROW = 1.05
/** The word on the cache: "☀ Warm 52m", near the end "❄ Cold in 5m", then "❄ Cold"; "☀ 52m" or "❄ 5m" where there is little room. The snowflake takes two cells and the sun one and a half. */
const CHILL_GAP = APART
const chillText = (chill: number, isSoon: boolean, isFull: boolean) => (!isSoon ? `☀ ${isFull ? 'Warm ' : ''}${chill}m` : chill === 0 ? '❄ Cold' : isFull ? `❄ Cold in ${chill}m` : `❄ ${chill}m`)
const chillWidth = (text: string) => text.length + (text.startsWith('☀') ? 0.5 : 1) + CHILL_GAP
/** A usage meter: name, bar, percent, for the 5-hour one the time until it resets, and the gap before the next. */
const BAR = 4
const leftOf = (u: Meter, hasTime: boolean) => (hasTime && u.label === '5h' ? u.left ?? null : null)
const percentWidth = (u: Meter, hasTime: boolean) => (leftOf(u, hasTime) === null ? 4 : `${u.percent}%`.length + 1)
const meterWidth = (u: Meter, hasBar: boolean, hasTime: boolean) => u.label.length + 1 + (hasBar ? BAR + 1 : 0) + percentWidth(u, hasTime) + (leftOf(u, hasTime) === null ? APART - 1 : leftOf(u, hasTime)!.length + APART)
const meterColor = (percent: number) => (percent >= 90 ? '#f0685f' : percent >= 75 ? '#e0a030' : '#2f9e55')
/** Poses calm enough for half the frames. */
const CALM = new Set(['idle', 'sleep', 'read', 'think', 'web'])

/** Seconds he rests in his corner before and between walks, and columns he walks a second. */
const REST = 25
const PACE = 5
/** Seconds he looks around at the far end. */
const LOOK = 4

let latest: BuddyProps | null = null
/** Where he and his usage figures were last drawn, for telling what a click is on. */
let body = { left: 0, right: 0 }
type Zone = { left: number; right: number; top: number }
let figures: Zone | null = null
let chillZone: Zone | null = null
/** He walks over his figures, and there the click is his. */
function targetAt(e: { x: number; y: number; fine?: { x: number; y: number } }): Target {
  const { x, y } = e.fine ?? { x: e.x + 0.5, y: e.y + 0.5 }
  const isIn = (zone: Zone | null) => zone !== null && x >= zone.left && x <= zone.right && y >= zone.top
  if (x >= body.left && x <= body.right) return 'clawd'
  return isIn(chillZone) ? 'chill' : isIn(figures) ? 'usage' : 'clawd'
}
let shownPose = ''
let poseTick = 0
/** Seconds of idling that count towards a walk, and how far from his corner he may go. */
let idled = 0
let range = 0
/** What he did lately, the last one the one he is at or was. */
let acts: Act[] = []
let turns = 1
/** The last act asked for by name that he has started or that is too old. */
let seenPlay: number | null = null
/** The act under way, or null at rest. */
const acting = (): Act | null => (idled >= REST ? acts.at(-1) ?? 'walk' : null)
/** Everything but a walk runs on a finer clock, and goes on under the pointer. */
const isFine = () => acting() !== null && acting() !== 'walk'
const gridColumn = () => UNIT_COLUMN * (latest?.scale ?? 1)
const sceneOf = (p: BuddyProps) => ({ far: Math.min(FARTHEST, range / gridColumn()), hat: p.hat, hasGlasses: p.hasGlasses })
/** How far from his corner the act has him. */
function outing(): number {
  const act = acting()
  if (act === 'roll') return rollAt(idled - REST, range, turns).offset
  if (isTrick(act ?? undefined) && latest !== null) return trickFrame(act!, idled - REST, sceneOf(latest)).x * gridColumn()
  return walkAt(idled, range).offset
}
const actTime = (act: Act) => (act === 'roll' ? rollTime(turns) : isTrick(act) ? trickTime(act) : (range / PACE) * 2 + LOOK)
/** What there is room and leave for. With his flag up his hands are full: he only walks. */
function choices(p: BuddyProps): Act[] {
  const moves: Act[] = !p.canStroll || range < 4 ? [] : p.hasSign ? ['walk'] : ['walk', 'roll']
  if (!p.hasTricks || p.hasSign) return moves
  return [...moves, ...CORNER, ...(p.canStroll && range >= LEAST * gridColumn() ? BIG : [])]
}
/** Called away mid-walk: how far from his corner he still is. */
let away = 0
/** The finished task he waves about, whether anybody was away for it, and ticks since they came back. */
let seenAlert: number | null = null
let wasAway = false
let backTicks = 0
/** Columns he stands out of his corner to leave the app's line there readable, and how many he should. */
let shift: number | null = null
let aside = 0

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

/** Seconds a roll's parts take: folding up or out, one turn, sitting dizzy, and collecting himself. */
const TUCK = 0.28
const TURN = 1.35
const DIZZY = 1.3
const SHAKE_OFF = 0.5
/** Columns one turn covers, more or less: he slides a little so that he always lands feet down. */
const turnsFor = (reach: number, scale: number) => Math.max(1, Math.round(reach / (2 * Math.PI * 4 * UNIT_COLUMN * scale)))
export const rollTime = (turns: number) => TUCK * 4 + TURN * turns * 2 + DIZZY + SHAKE_OFF

export type Roll = { offset: number; turned: number; stage: 'folding' | 'ball' | 'dizzy' | 'standing'; amount: number; direction: 1 | -1 }
/** Where a roll is `seconds` after he set off: out as a ball, dizzy at the far end, and back. */
export function rollAt(seconds: number, reach: number, turns: number): Roll {
  const smooth = (p: number) => p * p * (3 - 2 * p)
  let at = Math.max(0, seconds)
  const part = (length: number): number | null => {
    if (at < length) return at / length
    at -= length
    return null
  }
  for (const direction of [1, -1] as const) {
    const from = direction === 1 ? 0 : 1
    const spot = (done: number) => ({ offset: Math.abs(from - done) * reach, turned: direction * done * turns * 2 * Math.PI, direction })
    let p = part(TUCK)
    if (p !== null) return { ...spot(0), stage: 'folding', amount: p }
    p = part(TURN * turns)
    if (p !== null) return { ...spot(smooth(p)), stage: 'ball', amount: p }
    p = part(TUCK)
    if (p !== null) return { ...spot(1), stage: 'folding', amount: 1 - p }
    if (direction === -1) break
    if (part(DIZZY) !== null) return { ...spot(1), stage: 'dizzy', amount: at }
    if (part(SHAKE_OFF) !== null) return { ...spot(1), stage: 'standing', amount: at }
  }
  return { offset: 0, turned: 0, stage: 'standing', amount: 0, direction: -1 }
}

const SIGN = ' Compact me? '
/** How far down, in rows, the flag's column `i` hangs at `seconds`: still at the stick, freest at its far end. */
export function rippleAt(i: number, seconds: number): number {
  const out = i / (SIGN.length - 1)
  return Math.sin(seconds * 3.4 - out * 3.2) * 0.12 * out
}

/** The cloth's color at column `i`: lit where a fold faces the light, in shade where it turns away. */
export function clothAt(i: number, seconds: number): string {
  const out = i / (SIGN.length - 1)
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

function begin(act: Act): void {
  acts = [...acts.slice(-3), act]
  idled = REST
  turns = turnsFor(range, latest?.scale ?? 1)
}

export default function Clawd(props: BuddyProps, surface: ClientSurface<Local>) {
  const { Box, Text } = surface.elements
  latest = props
  if (props.alert !== null && props.alert !== seenAlert && !surface.isWindowFocused) wasAway = true
  if (surface.state === undefined) {
    // Asked for before he was drawn here: not again.
    seenPlay = props.play?.at ?? null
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
      const hover = surface.state?.hover ?? null
      const isHovered = hover !== null
      const isFree = latest !== null && latest.pose === 'idle' && latest.mood !== 'panic' && away === 0 && !latest.isAside && aside === 0 && (shift ?? 0) === 0
      const asked = latest !== null && latest.play !== null && latest.play.at !== seenPlay ? latest.play : null
      let isMoving = away > 0
      away = Math.max(0, away - 2)
      if (shift !== null && shift !== aside) {
        shift += Math.max(-2, Math.min(2, aside - shift))
        isMoving = true
      }
      if (!isFree || (asked !== null && acting() !== null)) {
        // Called away: he walks home from where he is, not in one jump.
        if (idled > 0) away = outing()
        idled = 0
      } else if (asked !== null) {
        seenPlay = asked.at
        begin(asked.act)
        // Asked for by name, he does it even where there is little room.
        range = Math.max(range, LEAST * gridColumn())
      } else if (acting() === null) {
        idled += TICK_MS / 1000
        if (idled >= REST) {
          const next = nextAct(acts, choices(latest!), Math.random())
          // Nothing he may do: he stays at rest and looks again at the next tick.
          if (next === null) idled = REST - TICK_MS / 1000
          else begin(next)
        }
      } else {
        if (!isFine() && !isHovered) idled += TICK_MS / 1000
        // Each rest counts from nought, so a new act always starts in his corner.
        if (idled >= REST + actTime(acting()!)) idled = 0
      }
      if (away > 0 || isFine() || (isFree && walkAt(idled, range).isWalking)) isMoving = true
      if (!isMoving && latest !== null && !latest.hasSign && CALM.has(latest.pose) && tick % 2 === 1) return
      surface.setState({ hover, tick })
    })
    surface.every(TICK_MS / 2, () => {
      if (!isFine() || away > 0 || surface.isMotionReduced || latest?.pose !== 'idle') return
      idled += TICK_MS / 2000
      surface.setState({ tick, hover: surface.state?.hover ?? null })
    })
    surface.onPointer(e => {
      if (e.type === 'leave') surface.setState({ tick, hover: null })
      if ((e.type === 'enter' || e.type === 'move') && targetAt(e) !== surface.state?.hover) surface.setState({ tick, hover: targetAt(e) })
      if (e.type === 'down' && (e.button ?? 'left') === 'left') surface.post({ press: targetAt(e) })
    })
    surface.setState({ tick: 0, hover: null })
  }
  const { tick, hover } = surface.state ?? { tick: 0, hover: null }
  const isHovered = hover !== null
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
  const home = edge.x + INSET
  const row = (y: number) => edge.y - (FEET - y) * ROW

  // The app paints an unseen strip along the foot of the chat, wider than the message box. Chat text never is.
  const under = surface.beneath.filter(b => !(b.x < edge.x - 1 && b.x + b.columns > edge.x + edge.columns + 1))

  // Out from his corner, as far as there is no text in the way.
  const area: Area = { top: row(topOf(props.hat, pose) - 0.5), bottom: edge.y - 0.1, width: 13 * COLUMN }
  const at = (offset: number) => home + offset + 2.5 * COLUMN

  // Over his figures the hint says what a click does, and they stay put under the pointer.
  const say = hover === 'usage' || hover === 'chill' ? null : isHovered && pose !== 'compact' ? 'Compact' : isWaving ? 'Done!' : null
  // His figures stand at the far end of the box, out of his way; short of room they drop the time, the bars, then the usage.
  const room = edge.x + edge.columns - (home + WIDTH + GAP)
  const ratingWidth = props.score !== null ? RATING : 0
  const limitWidth = props.limit === null ? 0 : props.limit.length + 1
  const metersWidth = (hasBars: boolean, hasTime = false) => props.usage.reduce((sum, u) => sum + meterWidth(u, hasBars, hasTime), 0)
  // The time only where the whole word on the cache fits as well.
  const hasTime = ratingWidth + metersWidth(true, true) + (props.chill === null ? 0 : chillWidth(chillText(props.chill, props.isSoon, true))) <= room
  const hasBars = ratingWidth + metersWidth(true) <= room
  const meters = ratingWidth + metersWidth(hasBars) <= room ? props.usage : []
  const figuresWidth = ratingWidth + limitWidth + (meters.length > 0 ? metersWidth(hasBars, hasTime) : 0)
  const chillLabel = props.chill === null ? null : [chillText(props.chill, props.isSoon, true), chillText(props.chill, props.isSoon, false)].find(text => figuresWidth + chillWidth(text) <= room) ?? null
  const chill = chillLabel === null ? null : props.chill
  const labelWidth = figuresWidth + (chillLabel === null ? 0 : chillWidth(chillLabel))
  // Cells the last figure leaves empty after it, so that its own edge meets the end of the box.
  // At the far end the word on the cache comes first, so the figures stay at the end of the box.
  const lead = chillLabel !== null ? chillWidth(chillLabel) : 0
  const spare = figuresWidth === 0 ? CHILL_GAP : props.limit !== null ? 1 : meters.length > 0 ? leftOf(meters.at(-1)!, hasTime) !== null ? APART : 3 + APART - `${meters.at(-1)!.percent}%`.length : RATING - 4 - `${props.score ?? ''}`.length
  // As far in from the right end as his arm is from the left one.
  const labelLeft = edge.x + edge.columns - INSET - 2.9 * COLUMN - labelWidth + spare
  // Next to his figures at the far end; his flag stays over the box.
  const flagReach = 14.2 * COLUMN + SIGN.length + 0.4 * props.scale
  // Never from under the pointer.
  if (!isHovered || shift === null) aside = !props.isAside ? 0 : Math.max(0, Math.min(labelLeft - GAP - WIDTH - home, props.hasSign ? edge.columns - INSET * 2 - flagReach : Infinity))
  if (shift === null || surface.isMotionReduced) shift = aside

  // From where the figures start without a word before them, so a word that pushes them along takes no click from them.
  const figuresLeft = labelLeft + lead + (props.score === null ? 0 : RATING)
  figures = meters.length === 0 && props.limit === null ? null : { left: figuresLeft, right: labelLeft + lead + figuresWidth, top: edge.y - 1.5 }
  chillZone = chill === null ? null : { left: labelLeft, right: labelLeft + lead, top: edge.y - 1.5 }
  const pointed = hover === 'usage' ? figures : hover === 'chill' ? chillZone : null
  const allLines = hover === 'usage' || chill === null ? [...meters.flatMap(u => u.note ?? []), HINT] : chillHint(chill, props.isLong, props.isSoon)
  // Short of height it keeps what is up and what to click.
  const hint = pointed !== null && allLines.length * HINT_ROW + 0.25 > pointed.top ? [...new Set([allLines[0]!, allLines.at(-1)!])] : allLines
  const hintWidth = Math.max(...hint.map(line => line.length)) + 2
  const hintHeight = hint.length * HINT_ROW + 0.15

  // His flag reaches out ahead of him: it stays over the message box, and off text it does not cover already.
  const flagTop = edge.y - Math.max(3.2, 7 * ROW + 1.3)
  const flagArea: Area = { top: flagTop, bottom: flagTop + 1.3, width: SIGN.length + 0.4 * props.scale }
  const flagAt = (offset: number) => home + offset + 14.2 * COLUMN
  const isFlagFree = !props.hasSign || !isClear(under, flagAt(0), flagArea)
  // Over his own text and out at its far side, so he never stops on top of it.
  const pastText = labelWidth === 0 ? 0 : WIDTH + GAP + labelWidth
  // With his text at the far end he turns round before it, unless that leaves him no room to speak of.
  const gap = labelLeft - home - WIDTH
  const turnBack = labelWidth > 0 && gap >= LEAST * COLUMN ? gap : Math.max(40, pastText)
  const strollEnd = Math.min(edge.columns - WIDTH - INSET * 2, turnBack, props.hasSign ? edge.columns - INSET * 2 - 14.2 * COLUMN - flagArea.width : Infinity)
  let clear = 0
  while (clear + 1 <= strollEnd && isClear(under, at(clear + 1), area) && (isFlagFree || isClear(under, flagAt(clear + 1), flagArea))) clear += 1
  // Once he has set off he keeps to his route: chat text scrolling past must not cut it short under him.
  if (idled < REST) range = clear

  // By the walk itself, not by his pose: a pose that changes mid-walk leaves him where he is until the next tick.
  const isOut = away === 0 && !surface.isMotionReduced
  const act = isOut ? acting() : null
  const roll = act === 'roll' ? rollAt(idled - REST, range, turns) : null
  const trick = act !== null && isTrick(act) ? trickFrame(act, idled - REST, sceneOf(props), props.color) : null
  const walk = trick !== null ? { offset: trick.x * COLUMN, isWalking: false } : roll !== null ? { offset: roll.offset, isWalking: false } : isOut ? walkAt(idled, range) : { offset: 0, isWalking: false }
  const isWalking = (walk.isWalking && !isHovered) || away > 0 || shift !== aside
  const left = home + shift + (surface.isMotionReduced ? 0 : away + walk.offset)
  body = { left: left + 2.5 * COLUMN, right: left + 14.5 * COLUMN }
  // Under reduced motion he holds a still frame, one with every prop showing.
  const seconds = surface.isMotionReduced ? 0.6 : (Math.max(0, tick - poseTick) * TICK_MS) / 1000
  // Put down while he does something he was asked for.
  const hasSign = props.hasSign && trick === null && roll === null
  const hand = handShift(pose, props.mood, seconds)
  const stick = 0.4 * props.scale
  const stickLeft = left + (14.2 + hand.x) * COLUMN
  // The cloth hangs from the stick's far side.
  const signLeft = stickLeft + stick
  const signTop = flagTop + hand.y * ROW
  const outfit = { hat: props.hat, hasGlasses: props.hasGlasses, color: props.color, isWalking }

  const drawn = ((): Rect[] => {
    if (trick !== null && pose === 'idle') return trick.rects
    if (roll === null || pose !== 'idle') return clawdFrame(pose, props.mood, seconds, outfit)
    if (roll.stage === 'ball') return [...(roll.amount > 0.08 && roll.amount < 0.9 ? dustFrame(roll.amount * TURN * turns, roll.direction) : []), ...ballFrame(roll.turned, 1, props.color)]
    if (roll.stage === 'folding') return roll.amount < 0.5 ? pressed(clawdFrame('idle', props.mood, 0, outfit), roll.amount * 2) : ballFrame(0, 0.6 + 0.4 * roll.amount, props.color)
    return clawdFrame(roll.stage === 'dizzy' ? 'error' : 'idle', props.mood, roll.amount, outfit)
  })()

  const chillWord = chillLabel === null ? null : <Box width={chillWidth(chillLabel)} height={1}><Text bold color={props.isSoon ? '#4d9be6' : '#f0a04b'}>{chillLabel}</Text></Box>

  return (
    <Box width="100%" height="100%">
      {say !== null ? (
        <Box position="absolute" left={aside > 0 ? left - say.length - 0.5 : left + WIDTH + 0.5} top={edge.y - 1.3} width={RATING} height={1}><Text bold color="text">{say}</Text></Box>
      ) : null}
      {/* All but invisible, so the gaps between his figures take a click too. */}
      {figures === null ? null : <Box position="absolute" left={figures.left} top={figures.top} width={figures.right - figures.left} height={1.4} backgroundColor={hover === 'usage' ? '#8a8a8a50' : '#00000003'} />}
      {chillZone === null ? null : <Box position="absolute" left={chillZone.left - 0.5} top={chillZone.top} width={chillZone.right - chillZone.left - CHILL_GAP + 1} height={1.4} backgroundColor={hover === 'chill' ? '#8a8a8a50' : '#00000004'} />}
      {labelWidth === 0 ? null : (
        <Box position="absolute" left={labelLeft} top={edge.y - 1.3} width={labelWidth} height={1} flexDirection="row">
          {chillWord}
          {props.score === null ? null : (
            <Box width={RATING} height={1} flexDirection="row">
              <Box width={3} height={1} justifyContent="center" backgroundColor={gradeColor(props.score)}>
                <Text bold color="#ffffff">{gradeOf(props.score)}</Text>
              </Box>
              <Text bold color="text">{` ${props.score}`}</Text>
            </Box>
          )}
          {meters.map(u => (
            <Box width={meterWidth(u, hasBars, hasTime)} height={1} flexDirection="row" alignItems="center">
              <Box width={u.label.length + 1} height={1}><Text color="text">{u.label}</Text></Box>
              {hasBars ? <Box width={BAR} height={0.35} backgroundColor="#ffffff40">
                <Box width={(BAR * Math.min(100, Math.max(0, u.percent))) / 100} height={0.35} backgroundColor={meterColor(u.percent)} />
              </Box> : null}
              <Box width={percentWidth(u, hasTime) + (hasBars ? 1 : 0)} height={1} paddingLeft={hasBars ? 1 : 0}><Text bold color={u.percent >= 75 ? meterColor(u.percent) : 'text'}>{`${u.percent}%`}</Text></Box>
              {/* Its box takes in the gap after it, and its space does not break: a hair too narrow, the app would put the minutes on a second line. */}
              {leftOf(u, hasTime) === null ? null : <Box width={leftOf(u, hasTime)!.length + APART} height={1}><Text color="text">{leftOf(u, hasTime)!.replaceAll(' ', '\u00a0')}</Text></Box>}
            </Box>
          ))}
          {props.limit === null ? null : <Box width={limitWidth} height={1}><Text bold color="#f0685f">{props.limit}</Text></Box>}
        </Box>
      )}
      {/* An all but invisible pad, so the gaps between his legs and arms take a click too. */}
      <Box position="absolute" left={left + 2.5 * COLUMN} top={row(3)} width={12 * COLUMN} height={8 * ROW} backgroundColor="#00000003" />
      {hasSign ? [
        <Box position="absolute" left={stickLeft} top={signTop - 0.1} width={stick} height={Math.max(0.2, row(7 + hand.y) - signTop + 0.1)} backgroundColor="#6f4a28" />,
        <Box position="absolute" left={stickLeft} top={signTop - 0.1} width={stick * 0.65} height={Math.max(0.2, row(7 + hand.y) - signTop + 0.1)} backgroundColor="#a87547" />,
        <Box position="absolute" left={stickLeft + stick * 0.15} top={signTop - 0.1} width={stick * 0.2} height={Math.max(0.2, row(7 + hand.y) - signTop + 0.1)} backgroundColor="#d3a06d" />,
        <Box position="absolute" left={stickLeft - stick * 0.25} top={signTop - 0.35} width={stick * 1.5} height={0.3} backgroundColor="#d9a02c" />,
        <Box position="absolute" left={stickLeft} top={signTop - 0.32} width={stick * 0.5} height={0.12} backgroundColor="#ffe08a" />,
      ] : null}
      {drawn.map(r => (
        <Box position="absolute" left={left + r.x * COLUMN} top={row(r.y)} width={r.w * COLUMN} height={r.h * ROW} backgroundColor={colorOf(r)} />
      ))}
      {hasSign ? (
        [...SIGN].flatMap((letter, i) => {
          const at = surface.isMotionReduced ? 0 : seconds
          const top = signTop + (surface.isMotionReduced ? 0 : rippleAt(i, seconds))
          // A hair wider than its letter, so no gap shows between two columns of the flag.
          const width = i === SIGN.length - 1 ? 1 : 1.08
          return [
            <Box position="absolute" left={signLeft + i} top={top + 0.1} width={width} height={1.32} backgroundColor="#8d83a6" />,
            <Box position="absolute" left={signLeft + i} top={top} width={width} height={1.3} justifyContent="center" alignItems="center" backgroundColor={clothAt(i, at)}>
              {letter === ' ' ? null : <Text bold color="#1f1e1d">{letter}</Text>}
            </Box>,
          ]
        })
      ) : null}
      {pointed === null ? null : (
        <Box position="absolute" left={Math.max(edge.x, Math.min(pointed.left, edge.x + edge.columns - hintWidth))} top={pointed.top - 0.1 - hintHeight} width={hintWidth} height={hintHeight} flexDirection="column" justifyContent="center" paddingLeft={1} backgroundColor="#2f6fd0">
          {hint.map((line, i) => <Box height={HINT_ROW}><Text bold={i === 0} color="#ffffff">{line}</Text></Box>)}
        </Box>
      )}
    </Box>
  )
}
