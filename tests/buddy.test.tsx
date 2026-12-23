import { expect, mock, test } from 'claude-code/testing'

import { findEdge, isClear, rippleAt, rollAt, rollTime, walkAt } from '../hooks/clawd.tsx'
import { clawdFrame } from '../hooks/frame.ts'
import { ACTS, BIG, CORNER, nextAct, trickFrame, trickTime } from '../hooks/idle.ts'
import { hasPassedTests, holidayHat, limitLabel, stillValid } from '../hooks/options.ts'
import { gradeOf, scoreOf } from '../hooks/quality.ts'

const SPOT = {
  plugin: 'clawd-buddy', component: 'BesidePrompt', requestId: 'site:beside-prompt', surface: 'desktop',
  props: { maxColumns: 8, floatRows: 14, floatColumns: 110, isWorking: false, view: {} },
} as const
const usage = (tokens: number) => ({ value: { startedAt: 0, context: { tokens, window: 1_000_000 }, rateLimits: [] } })

function world(on: any, tokens = 110_000, store = {}) {
  const ran: string[] = []
  const toasts: string[] = []
  const clock = mock.clock(on, { now: 1_000_000 })
  // Strolls only, unless a test asks for tricks.
  mock.store(on, { settings: { tricks: false }, ...store })
  on('session.usage', () => usage(tokens))
  on('command.register', () => ({ value: { command: 'clawd' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('turn.start', (_: unknown, e: any) => ({ turnId: e.turnId }))
  on('ui.toast', (_: unknown, e: any) => { toasts.push(e.text); return { value: undefined } })
  const placed: string[] = []
  const played: string[] = []
  on('ui.place', (_: unknown, e: any) => { placed.push(e.id); return { value: { isPlaced: true, requestId: e.id } } })
  on('audio.play', (_: unknown, e: any) => { played.push(JSON.stringify(e)); return { value: undefined } })
  on('session.info', () => ({ value: { platform: 'macos' } }))
  on('turn.complete', () => ({ text: 'ok' }))
  on('command.run', { command: 'compact' }, () => { ran.push('compact'); return { text: 'Compacted' } })
  return { ran, toasts, clock, placed, played }
}
const start = ($: any) => $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
const handed = async ($: any) => {
  const ui = await $.ui.mount(SPOT)
  const client = await ui.find({ type: 'Client' })
  await ui.unmount()
  return client?.props.props
}

test('he is drawn with a rating, and /clawd quality hides it for good', async ($, on) => {
  world(on)
  await start($)
  expect(await handed($)).toMatchObject({ pose: 'wake', mood: 'calm', score: 90, side: 'left' })
  await $.command.run({ command: 'clawd', args: 'quality' } as any)
  expect((await handed($)).score).toBe(null)
  await $.command.run({ command: 'clawd', args: 'quality on' } as any)
  expect((await handed($)).score).toBe(90)
  await $.command.run({ command: 'clawd', args: 'right' } as any)
  expect((await handed($)).side).toBe('right')
})

test('he starts at medium and /clawd large makes him bigger', async ($, on) => {
  world(on)
  await start($)
  expect((await handed($)).scale).toBe(1.6)
  await $.command.run({ command: 'clawd', args: 'large' } as any)
  expect((await handed($)).scale).toBe(2.2)
})

test('a saved choice comes back in the next session', async ($, on) => {
  world(on, 110_000, { settings: { showQuality: false, side: 'right' } })
  await start($)
  expect(await handed($)).toMatchObject({ score: null, side: 'right' })
})

/** Lays his region out as the app does: a box edge five rows down, starting 12 columns in. */
const laidOut = async ($: any) => {
  const ui = await $.ui.mount(SPOT)
  await ui.resize({ columns: 114, rows: 6, in: 'clawd' })
  await ui.setBeneath([{ kind: 'interface', x: 12, y: 5, columns: 98, rows: 1 }], { in: 'clawd' })
  return ui
}

test('a click on him compacts', async ($, on) => {
  const { ran, clock } = world(on)
  await start($)
  const ui = await laidOut($)
  await ui.pointer({ type: 'move', x: 17, y: 4 })
  expect(ran).toEqual([])
  await ui.pointer({ type: 'down', x: 17, y: 4, button: 'right' })
  await clock.settle()
  expect(ran).toEqual([])
  await ui.pointer({ type: 'down', x: 17, y: 4, button: 'left' })
  await clock.settle()
  expect(ran).toEqual(['compact'])
  await ui.unmount()
})

test('a click while Claude works does not compact', async ($, on) => {
  const { ran, toasts, clock } = world(on)
  await start($)
  await ($ as any).turn.start({ turnId: 't', model: 'm' })
  const ui = await laidOut($)
  await ui.pointer({ type: 'down', x: 17, y: 4, button: 'left' })
  await clock.settle()
  expect(ran).toEqual([])
  expect(toasts).toHaveLength(1)
  await ui.unmount()
})

test('he stands on the edge at the left, badge beside him, and moves on', async ($, on) => {
  world(on)
  await start($)
  const ui = await laidOut($)
  const boxes = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props).filter((b: any) => b.position === 'absolute' && b.backgroundColor === '#d97757')
  const feet = Math.max(...boxes.map((b: any) => b.top + b.height))
  expect(Math.abs(feet - 5) < 0.3, `feet at ${feet}`).toBe(true)
  expect(boxes.every((b: any) => b.left >= 12 && b.left < 28)).toBe(true)
  expect(await ui.find({ type: 'Text', text: /^S$/, in: 'clawd' })).toBeDefined()
  const before = JSON.stringify(await ui.findAll({ type: 'Box', in: 'clawd' }))
  await ui.advance(480)
  expect(JSON.stringify(await ui.findAll({ type: 'Box', in: 'clawd' })) === before).toBe(false)
  await ui.pointer({ type: 'enter', x: 17, y: 4 })
  expect(await ui.find({ type: 'Text', text: /Compact/, in: 'clawd' })).toBeDefined()
  await ui.unmount()
})

test('he sweats when the context is nearly full', async ($, on) => {
  world(on, 700_000)
  await start($)
  expect(await handed($)).toMatchObject({ mood: 'worried', score: 18 })
})

test('the rating falls as the context fills', async () => {
  const scores = [0, 10, 25, 50, 75, 100].map(p => scoreOf(p * 10_000, 1_000_000)!)
  expect(scores).toEqual([...scores].sort((a, b) => b - a))
  expect(scores.map(gradeOf).join('')).toBe('SSBCFF')
  expect(scoreOf(undefined, 1_000_000)).toBe(null)
})

test('he finds the message box, not the strips past the pane or the chat text', async () => {
  const edge = findEdge({ columns: 114, rows: 6, beneath: [
    { kind: 'interface', x: 0, y: 0, columns: 4, rows: 6 },
    { kind: 'conversation', x: 12, y: 1, columns: 90, rows: 5 },
    { kind: 'interface', x: 12, y: 4.9, columns: 98, rows: 1.1 },
  ] })
  expect(edge).toEqual({ x: 12, y: 4.9, columns: 98 })
})

test('every pose draws within bounds at every moment', async () => {
  for (const pose of ['wake', 'idle', 'think', 'read', 'type', 'lift', 'ask', 'write', 'compact', 'done', 'stop', 'error', 'cold', 'sleep', 'web', 'run', 'party', 'wave'] as const) {
    for (let t = 0; t < 7; t += 0.19) {
      for (const r of clawdFrame(pose, 'worried', t, { hat: 'wizard', hasGlasses: true, color: 'neon', isWalking: true })) {
        expect([r.x, r.y, r.w, r.h].every(Number.isFinite) && r.w >= 0 && r.h >= 0, `${pose} ${t}`).toBe(true)
        expect(r.y > -5 && r.y + r.h < 14 && r.x > -2 && r.x + r.w < 20, `${pose} at ${t}: ${JSON.stringify(r)}`).toBe(true)
      }
    }
  }
})

const say = ($: any, args: string) => $.command.run({ command: 'clawd', args } as any)
const endTurn = ($: any) => $.turn.complete({ turnId: 't', reason: 'answer', answer: 'ok', durationMs: 1000 })

test('every switch turns off and on, and is kept', async ($, on) => {
  world(on)
  await start($)
  for (const word of ['quality', 'sign', 'stroll', 'tricks', 'alert', 'sound', 'usage', 'limits', 'actions', 'pad', 'glasses']) {
    expect((await say($, `${word} off`)).text).toContain(': off')
    expect((await say($, `${word}`)).text).toContain(': on')
  }
  await say($, 'hat wizard')
  await say($, 'color neon')
  expect(await handed($)).toMatchObject({ hat: 'wizard', color: 'neon', hasGlasses: true })
  expect((await say($, 'color plaid')).text).toContain('Pick a color')
  expect((await handed($)).color).toBe('neon')
})

test('he holds up the sign once the rating is a C, unless told not to', async ($, on) => {
  const { clock } = world(on, 400_000)
  await start($)
  await clock.advance(5000)
  expect(await handed($)).toMatchObject({ pose: 'idle', hasSign: true })
  const ui = await laidOut($)
  const letters = (await ui.findAll({ type: 'Box', in: 'clawd' })).filter((b: any) => b.props.height === 1.3)
  expect(letters).toHaveLength(13)
  for (const letter of 'Compactme?') expect(await ui.find({ type: 'Text', text: new RegExp(`^${letter === '?' ? '\\?' : letter}$`), in: 'clawd' }), letter).toBeDefined()
  await ui.unmount()
  await say($, 'sign off')
  expect((await handed($)).hasSign).toBe(false)
})

test('a long task leaves a wave until somebody is back; a short one does not', async ($, on) => {
  const { clock, played } = world(on)
  await start($)
  await say($, 'sound on')
  await clock.settle()
  const before = played.length
  await ($ as any).turn.start({ turnId: 't', model: 'm' })
  await clock.advance(5000)
  await endTurn($)
  expect((await handed($)).alert).toBe(null)
  await ($ as any).turn.start({ turnId: 't', model: 'm' })
  await clock.advance(61_000)
  const ui = await laidOut($)
  await ui.setWindowFocused(false)
  await endTurn($)
  await ui.advance(400)
  await clock.settle()
  expect(played.length).toBe(before + 1)
  expect(await ui.find({ type: 'Text', text: /Done!/, in: 'clawd' })).toBeDefined()
  await ui.setWindowFocused(true)
  await ui.advance(4000)
  await clock.settle()
  expect(await ui.find({ type: 'Text', text: /Done!/, in: 'clawd' })).toBeUndefined()
  await ui.unmount()
  expect((await handed($)).alert).toBe(null)
})

test('the blank row stands under the last message only while Claude is idle', async ($, on) => {
  const { clock, placed } = world(on)
  await start($)
  await clock.advance(600)
  expect(placed).toHaveLength(1)
  const height = async (id: string) => {
    const ui = await $.ui.mount({ plugin: 'clawd-buddy', component: 'Placed', requestId: id, surface: 'desktop', props: { id, plugin: 'clawd-buddy' } } as any)
    const box = await ui.find({ type: 'Box' })
    await ui.unmount()
    // Without a color the app folds the row away; with a visible one Clawd takes it for text.
    if (box) expect(box.props.backgroundColor).toBe('#00000000')
    return box?.props.backgroundColor ? box.props.height : undefined
  }
  expect(await height(placed[0]!)).toBe(1.5)
  await ($ as any).turn.start({ turnId: 't', model: 'm' })
  expect(await height(placed[0]!)).toBeUndefined()
  await clock.advance(3000)
  await endTurn($)
  await clock.advance(600)
  expect(placed).toHaveLength(2)
  expect(await height(placed[0]!)).toBeUndefined()
  expect(await height(placed[1]!)).toBe(1.5)
  await say($, 'pad off')
  await clock.settle()
  expect(await height(placed[1]!)).toBeUndefined()
})

test('with his hat off, his working poses stay under the status line', async () => {
  for (const pose of ['think', 'read', 'type', 'write', 'run', 'web'] as const)
    for (let t = 0; t < 6; t += 0.08)
      for (const r of clawdFrame(pose, 'calm', t)) expect(r.y > 2.4, `${pose} at ${t}: ${JSON.stringify(r)}`).toBe(true)
})

test('his hammer lands on the metal, and sparks fly only then', async () => {
  const at = (t: number) => clawdFrame('run', 'calm', t)
  const lowest = (t: number) => Math.max(...at(t).filter(r => r.color === '#e4e8ef').map(r => r.y + r.h))
  const swing = Array.from({ length: 95 }, (_, i) => lowest(i / 100))
  expect(Math.abs(Math.max(...swing) - 7.95) < 0.35, `${Math.max(...swing)}`).toBe(true)
  expect(Math.min(...swing) < 5.5).toBe(true)
  expect(at(0.7).length > at(0.4).length + 5).toBe(true)
  // Clear of the rating, which starts just past his grid.
  for (let t = 0; t < 3; t += 0.03) for (const r of at(t)) expect(r.x + r.w <= 18.6, JSON.stringify(r)).toBe(true)
})

test('/clawd stats right lines his stats up with the right end of the box, out of his way', async ($, on) => {
  const { clock } = world(on, 110_000, { usage: { at: 1_000_000, limits: [{ kind: 'five_hour', percentUsed: 26 }, { kind: 'seven_day', percentUsed: 64 }] } })
  await start($)
  await clock.advance(5000)
  expect((await say($, 'stats right')).text).toContain('right end')
  const ui = await laidOut($)
  const look = async () => {
    const boxes = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props)
    return { him: Math.max(...boxes.filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left + b.width)), label: boxes.find((b: any) => b.position === 'absolute' && b.flexDirection === 'row') }
  }
  const home = await look()
  // The box ends at 110 and his arm starts 3.32 in from its left; "64%" is followed by three empty cells of its own.
  expect(Math.abs(home.label.left + home.label.width - 3 - (110 - 3.32)) < 0.01, `${home.label.left} + ${home.label.width}`).toBe(true)
  let far = home.him
  for (let i = 0; i < 560; i++) {
    await ui.advance(80)
    if (i % 5 !== 0) continue
    const now = await look()
    expect(now.label.left).toBe(home.label.left)
    far = Math.max(far, now.him)
  }
  expect(far > home.him + 20 && far <= home.label.left + 0.5, `${far} against ${home.label.left}`).toBe(true)
  // The word for a click stays by him.
  for (let i = 0; i < 300 && (await look()).him > home.him + 0.5; i++) await ui.advance(80)
  await ui.pointer({ type: 'enter', x: 17, y: 4 } as any)
  expect(await ui.find({ type: 'Text', text: /^Compact$/, in: 'clawd' })).toBeDefined()
  expect((await look()).label.left).toBe(home.label.left)
  await ui.unmount()
  expect((await say($, 'stats')).text).toContain('beside him')
  expect((await handed($)).stats).toBe('beside')
})

test('usage stands beside the rating, and the warning takes over when it is hidden', async ($, on) => {
  const clock = mock.clock(on, { now: 1_000_000 })
  mock.store(on, {})
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: 110_000, window: 1_000_000 }, rateLimits: [{ kind: 'seven_day', percentUsed: 42.8 }, { kind: 'five_hour', percentUsed: 92 }] } }))
  on('command.register', () => ({ value: { command: 'clawd' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('ui.place', (_: unknown, e: any) => ({ value: { isPlaced: true, requestId: e.id } }))
  await start($)
  await clock.settle()
  expect(await handed($)).toMatchObject({ usage: [{ label: '5h', percent: 92 }, { label: 'week', percent: 42 }], limit: null, mood: 'panic' })
  const ui = await laidOut($)
  for (const text of [/^5h$/, /^92%$/, /^week$/, /^42%$/]) expect(await ui.find({ type: 'Text', text, in: 'clawd' }), String(text)).toBeDefined()
  await ui.unmount()
  await say($, 'usage off')
  expect(await handed($)).toMatchObject({ usage: [], limit: '5h 92%' })
})

test('he strolls over his own text, which stays put, and out at its far side', async ($, on) => {
  const { clock } = world(on, 110_000, { usage: { at: 1_000_000, limits: [{ kind: 'five_hour', percentUsed: 26 }, { kind: 'seven_day', percentUsed: 64 }] } })
  await start($)
  await clock.advance(5000)
  const ui = await laidOut($)
  const look = async () => {
    const boxes = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props)
    const label = boxes.findIndex((b: any) => b.position === 'absolute' && b.flexDirection === 'row')
    const body = boxes.findIndex((b: any) => b.backgroundColor === '#d97757')
    return { him: Math.min(...boxes.filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left)), label: boxes[label], isInFront: body > label }
  }
  const home = await look()
  let far = home.him
  for (let i = 0; i < 660; i++) {
    await ui.advance(80)
    if (i % 5 !== 0) continue
    const now = await look()
    expect(now.label.left).toBe(home.label.left)
    expect(now.isInFront).toBe(true)
    far = Math.max(far, now.him)
  }
  expect(far >= home.label.left + home.label.width, `${far} against ${home.label.left + home.label.width}`).toBe(true)
  await ui.unmount()
})

// All covered, clear only past a short line, and lines coming and going as they do in a scroll.
for (const lines of [[96], [20], [96, 0, 30, 0, 96, 60, 0]]) test(`scrolling the chat while he is out never makes him or his text jump: ${lines}`, async ($, on) => {
  const { clock } = world(on, 110_000, { usage: { at: 1_000_000, limits: [{ kind: 'five_hour', percentUsed: 26 }, { kind: 'seven_day', percentUsed: 64 }] } })
  await start($)
  await clock.advance(5000)
  const box = { kind: 'interface' as const, x: 12, y: 5, columns: 98, rows: 1 }
  const look = async (ui: any) => {
    const boxes = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props)
    return {
      him: Math.min(...boxes.filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left)),
      text: boxes.find((b: any) => b.position === 'absolute' && b.flexDirection === 'row').left,
    }
  }
  const ui = await laidOut($)
  let was = await look(ui)
  const home = was.him
  let isOut = false
  for (let i = 0, since = 0; i < 1300; i++) {
    await ui.advance(80)
    const now = await look(ui)
    expect(Math.abs(now.him - was.him) < 3, `him ${was.him} to ${now.him} at ${i} of ${lines}`).toBe(true)
    expect(Math.abs(now.text - was.text) < 3.1, `text ${was.text} to ${now.text} at ${i} of ${lines}`).toBe(true)
    was = now
    isOut ||= now.him > home + 15
    if (isOut && since++ % 6 === 0) {
      const columns = lines[Math.floor(since / 6) % lines.length]!
      await ui.setBeneath(columns === 0 ? [box] : [box, { kind: 'conversation', x: 13, y: 2, columns, rows: 1.5 }], { in: 'clawd' })
    }
  }
  expect(isOut).toBe(true)
  await ui.setBeneath([box], { in: 'clawd' })
  for (let i = 0; i < 700 && (await look(ui)).him > home + 1; i++) await ui.advance(80)
  expect((await look(ui)).him <= home + 1).toBe(true)
  await ui.unmount()
})

test('text over his corner never moves him, at rest or at work', async ($, on) => {
  const { clock } = world(on)
  await start($)
  await clock.advance(5000)
  const ui = await laidOut($)
  const leftmost = async () => Math.min(...(await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props).filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left))
  const home = await leftmost()
  const stays = async () => {
    for (let i = 0; i < 100; i++) {
      await ui.advance(80)
      expect(Math.abs((await leftmost()) - home) < 3).toBe(true)
    }
  }
  await ui.setBeneath([{ kind: 'interface', x: 12, y: 5, columns: 98, rows: 1 }, { kind: 'conversation', x: 14, y: 2, columns: 30, rows: 1.5 }], { in: 'clawd' })
  await stays()
  await ($ as any).turn.start({ turnId: 't', model: 'm' })
  await stays()
  await ui.unmount()
})

test('called to work mid-walk, he walks home without a jump', async ($, on) => {
  const { clock } = world(on)
  await start($)
  await clock.advance(5000)
  const ui = await laidOut($)
  const leftmost = async () => Math.min(...(await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props).filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left))
  const home = await leftmost()
  for (let i = 0; i < 600 && (await leftmost()) < home + 20; i++) await ui.advance(80)
  let was = await leftmost()
  expect(was >= home + 20).toBe(true)
  await ($ as any).turn.start({ turnId: 't', model: 'm' })
  for (let i = 0; i < 40; i++) {
    const now = await leftmost()
    expect(Math.abs(now - was) < 4, `${was} to ${now}`).toBe(true)
    was = now
    await ui.advance(80)
  }
  expect(Math.abs(was - home) < 3).toBe(true)
  await ui.unmount()
})

test('after a restart he shows the last usage seen until Claude reports it again', async ($, on) => {
  const hour = 3_600_000
  world(on, 110_000, { usage: { at: 900_000, limits: [
    { kind: 'five_hour', percentUsed: 19, resetsAt: new Date(1_000_000 + hour).toISOString() }, { kind: 'seven_day', percentUsed: 63 },
  ] } })
  await start($)
  expect((await handed($)).usage).toEqual([{ label: '5h', percent: 19 }, { label: 'week', percent: 63 }])
})

test('usage seen now is kept, and a limit that has reset since is not shown', async ($, on) => {
  let kept: any
  mock.clock(on, { now: 1_000_000 })
  on('store.get', () => ({ value: undefined }))
  on('store.set', (_: unknown, e: any) => { if (e.key === 'usage') kept = e.value; return { value: undefined } })
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: 1, window: 1_000_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 19, resetsAt: new Date(2_000_000).toISOString() }] } }))
  on('command.register', () => ({ value: { command: 'clawd' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  await start($)
  expect(kept.limits).toHaveLength(1)
  expect(stillValid(kept, 1_500_000)).toHaveLength(1)
  expect(stillValid(kept, 2_500_000)).toHaveLength(0)
  expect(stillValid('junk', 0)).toEqual([])
})

test('on Windows the chime is played by Windows', async ($, on) => {
  const ran: string[][] = []
  const clock = mock.clock(on, { now: 1_000_000 })
  mock.store(on, {})
  on('session.usage', () => usage(1))
  on('session.info', () => ({ value: { platform: 'windows' } }) as any)
  on('process.run', (_: unknown, e: any) => { ran.push([...e.argv]); return { value: { exitCode: 0, stdout: '', stderr: '' } } as any })
  on('command.register', () => ({ value: { command: 'clawd' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  await start($)
  await say($, 'sound on')
  await clock.settle()
  expect(ran).toHaveLength(1)
  expect(ran[0]![0]).toBe('powershell.exe')
  expect(ran[0]!.at(-1)).toContain('sounds/done.wav')
  await say($, 'sound off')
  await clock.settle()
  expect(ran).toHaveLength(1)
})

test('his sign bobs with him', async ($, on) => {
  const { clock } = world(on, 400_000)
  await start($)
  await clock.advance(5000)
  const ui = await laidOut($)
  const gaps: number[] = []
  const tops: number[] = []
  for (let i = 0; i < 30; i++) {
    await ui.advance(80)
    const boxes = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props)
    const sign = boxes.find((b: any) => b.height === 1.3)
    const body = boxes.find((b: any) => b.backgroundColor === '#d97757' && b.width > 7)
    tops.push(sign.top)
    gaps.push(body.top - sign.top)
  }
  expect(Math.max(...tops) - Math.min(...tops) > 0.1).toBe(true)
  expect(Math.max(...gaps) - Math.min(...gaps) < 0.001).toBe(true)
  await ui.unmount()
})

test('his flag ripples from the stick outwards', async () => {
  const swing = (i: number, isStickLeft: boolean) => Math.max(...Array.from({ length: 40 }, (_, k) => Math.abs(rippleAt(i, k * 0.08, isStickLeft))))
  expect(swing(0, true)).toBe(0)
  expect(swing(12, true) > swing(4, true)).toBe(true)
  expect(swing(12, false)).toBe(0)
  // Neighbouring letters never step apart enough to tear the flag.
  for (let t = 0; t < 3; t += 0.08) for (let i = 1; i < 13; i++) expect(Math.abs(rippleAt(i, t, true) - rippleAt(i - 1, t, true)) < 0.2).toBe(true)
})

test('he strolls with his flag, and it goes with him', async ($, on) => {
  const { clock } = world(on, 400_000)
  await start($)
  await clock.advance(5000)
  const ui = await laidOut($)
  const spots = async () => {
    const boxes = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props)
    return {
      him: Math.min(...boxes.filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left)),
      flag: Math.min(...boxes.filter((b: any) => b.height === 1.3).map((b: any) => b.left)),
    }
  }
  const home = await spots()
  let far = home
  for (let i = 0; i < 640; i++) {
    await ui.advance(80)
    if (i % 5 !== 0) continue
    const now = await spots()
    expect(Math.abs(now.flag - now.him - (home.flag - home.him)) < 1.5).toBe(true)
    if (now.him > far.him) far = now
  }
  expect(far.him > home.him + 20).toBe(true)
  expect(far.flag + 13 <= 110).toBe(true)
  await ui.unmount()
})

test('the unseen strip at the foot of the chat does not keep him home', async ($, on) => {
  const { clock } = world(on)
  await start($)
  await clock.advance(5000)
  const ui = await $.ui.mount(SPOT)
  await ui.resize({ columns: 184, rows: 7, in: 'clawd' })
  // As measured in the desktop app.
  const seen = [
    { kind: 'interface' as const, x: 0, y: 0, columns: 38.5, rows: 7 }, { kind: 'interface' as const, x: 75.2, y: 6, columns: 107.5, rows: 1 },
    { kind: 'conversation' as const, x: 71.8, y: 4, columns: 112.2, rows: 2 },
  ]
  const leftmost = async () => Math.min(...(await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props).filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left))
  await ui.setBeneath(seen, { in: 'clawd' })
  const home = await leftmost()
  let far = home
  for (let i = 0; i < 480; i++) {
    await ui.advance(80)
    if (i % 5 === 0) far = Math.max(far, await leftmost())
  }
  expect(far > home + 20).toBe(true)
  await ui.unmount()
})

test('a roll goes out, sits dizzy, and comes home feet down', async () => {
  const total = rollTime(2)
  expect(rollAt(0, 40, 2)).toMatchObject({ offset: 0, stage: 'folding' })
  expect(rollAt(1.6, 40, 2).stage).toBe('ball')
  expect(rollAt(3.5, 40, 2)).toMatchObject({ offset: 40, stage: 'dizzy' })
  expect(rollAt(total - 0.01, 40, 2)).toMatchObject({ offset: 0, stage: 'folding' })
  expect(rollAt(total + 1, 40, 2).offset).toBe(0)
  for (let t = 0; t < total; t += 0.04) {
    const [now, next] = [rollAt(t, 40, 2), rollAt(t + 0.04, 40, 2)]
    expect(Math.abs(next.offset - now.offset) < 1.6, `at ${t}`).toBe(true)
    if (now.stage === 'ball' && next.stage === 'folding') expect(Math.abs(Math.sin(next.turned)) < 0.001).toBe(true)
  }
})

test('left alone he both walks and rolls, and always ends up at home', async ($, on) => {
  const { clock } = world(on)
  await start($)
  await clock.advance(5000)
  const ui = await laidOut($)
  const look = async () => {
    const boxes = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props)
    const skin = boxes.filter((b: any) => b.backgroundColor === '#d97757')
    // As a ball he is many short strips; on his feet, few.
    return { him: Math.min(...skin.map((b: any) => b.left)), isBall: skin.length > 18, count: boxes.length }
  }
  const home = (await look()).him
  let was = home
  let hasRolled = false
  let hasWalked = false
  for (let i = 0; i < 2100; i++) {
    await ui.advance(80)
    const now = await look()
    expect(Math.abs(now.him - was) < 5, `${was} to ${now.him}`).toBe(true)
    expect(now.count < 160, `${now.count} boxes`).toBe(true)
    was = now.him
    if (now.him > home + 15) now.isBall ? hasRolled = true : hasWalked = true
  }
  expect([hasRolled, hasWalked]).toEqual([true, true])
  await ui.unmount()
})

test('every trick starts and ends at home, stays in bounds and never jumps', async () => {
  for (const act of [...CORNER, ...BIG]) for (const far of [20, 44]) {
    const seconds = trickTime(act)
    const at = (t: number) => trickFrame(act, t, { far, hat: 'santa', hasGlasses: true }, 'neon')
    expect([at(0).x, at(seconds).x].every(x => Math.abs(x) < 0.01), act).toBe(true)
    for (let t = 0; t < seconds; t += 0.08) {
      const { x, rects } = at(t)
      expect(Math.abs(at(t + 0.08).x - x) < 3.2, `${act} jumps at ${t}`).toBe(true)
      expect(rects.length > 10 && rects.length < 140, `${act}: ${rects.length}`).toBe(true)
      // Above y = -4 the desktop app cuts him off.
      const stray = rects.find(r => !(r.y > -4.2 && r.y + r.h < 13.5 && r.x + x > -4 && r.x + x + r.w < far + 36 && r.w > 0 && r.h > 0))
      expect(stray, `${act} at ${t}`).toBe(undefined)
    }
  }
})

test('acts are picked at random, none he did lately, and big ones less often', async () => {
  const count: Record<string, number> = {}
  let before: typeof ACTS[number][] = []
  for (let i = 0; i < 4000; i++) {
    const act = nextAct(before, ACTS, ((i * 7919) % 4001) / 4001)!
    expect(before.slice(-4).includes(act)).toBe(false)
    before = [...before, act].slice(-4)
    count[act] = (count[act] ?? 0) + 1
  }
  expect(Object.keys(count)).toHaveLength(ACTS.length)
  const mean = (list: readonly string[]) => list.reduce((sum, act) => sum + count[act]!, 0) / list.length
  expect(mean(BIG) < mean(CORNER)).toBe(true)
  expect(nextAct(['walk'], ['walk'], 0.5)).toBe('walk')
  expect(nextAct([], [], 0.5)).toBe(null)
})

test('/clawd play has him do one at once, at either side, and he ends at home', async ($, on) => {
  const { clock } = world(on, 110_000, { settings: { tricks: true } })
  await start($)
  await clock.advance(5000)
  expect((await say($, 'play chess')).text).toContain('Pick something')
  for (const side of ['left', 'right']) {
    await say($, side)
    const ui = await laidOut($)
    const boxes = async () => (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props)
    const middle = async () => {
      const skin = (await boxes()).filter((b: any) => b.backgroundColor === '#d97757')
      return (Math.min(...skin.map((b: any) => b.left)) + Math.max(...skin.map((b: any) => b.left + b.width))) / 2
    }
    await ui.advance(400)
    const home = await middle()
    await say($, 'play fishing')
    for (let i = 0; i < 25; i++) await ui.advance(80)
    expect((await boxes()).some((b: any) => b.backgroundColor === '#a87547')).toBe(true)
    // Asked for something else half-way, he turns to that.
    await say($, 'play skateboard')
    let furthest = 0
    for (let i = 0; i < 80; i++) {
      await ui.advance(80)
      furthest = Math.max(furthest, Math.abs((await middle()) - home))
    }
    expect(furthest > 25, `${side}: ${furthest}`).toBe(true)
    for (let i = 0; i < 60; i++) await ui.advance(80)
    expect(Math.abs((await middle()) - home) < 1).toBe(true)
    expect((await boxes()).some((b: any) => b.backgroundColor === '#59b368')).toBe(false)
    await ui.unmount()
  }
})

test('a walk starts and ends in his corner', async () => {
  expect(walkAt(10, 30)).toEqual({ offset: 0, isWalking: false })
  expect(walkAt(28, 30)).toEqual({ offset: 15, isWalking: true })
  expect(walkAt(33, 30)).toEqual({ offset: 30, isWalking: false })
  expect(walkAt(41.5, 30).offset < 1).toBe(true)
  expect(walkAt(28, 2).offset).toBe(0)
  expect(isClear([{ kind: 'conversation', x: 0, y: 0, columns: 9, rows: 3 }], 4, { top: 2, bottom: 5, width: 9 })).toBe(false)
})

test('hats, limits and test runs are read right', async () => {
  const at = (month: number, day: number) => holidayHat(new Date(2026, month - 1, day, 12).getTime())
  expect([at(12, 23), at(12, 31), at(1, 1), at(10, 31), at(6, 1)]).toEqual(['santa', 'party', 'party', 'pumpkin', 'none'])
  expect(limitLabel([{ kind: 'five_hour', percentUsed: 92.4 }, { kind: 'seven_day', percentUsed: 40 }], 90)).toBe('5h 92%')
  expect(limitLabel([{ kind: 'five_hour', percentUsed: 50 }], 90)).toBe(null)
  expect(hasPassedTests('npm test', 'Tests: 12 passed, 0 failed')).toBe(true)
  expect(hasPassedTests('npm test', '3 passed, 1 failed')).toBe(false)
  expect(hasPassedTests('pytest', '===== 8 passed in 0.2s =====')).toBe(true)
  expect(hasPassedTests('ls', '8 passed')).toBe(false)
})

test('a passing test run sets off the party popper', async ($, on) => {
  world(on)
  on('tool.call', () => ({ result: { stdout: ' 10 pass\n 0 fail', stderr: '' } }))
  await start($)
  await ($ as any).turn.start({ turnId: 't', model: 'm' })
  await ($ as any).tool.call({ tool: 'Bash', command: 'bun test' })
  expect((await handed($)).pose).toBe('party')
  await say($, 'actions off')
  expect((await handed($)).pose).toBe('done')
})
