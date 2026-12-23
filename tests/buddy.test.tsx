import { expect, mock, test } from 'claude-code/testing'

import { findEdge, isClear, rippleAt, walkAt } from '../hooks/clawd.tsx'
import { clawdFrame } from '../hooks/frame.ts'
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
  mock.store(on, store)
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
  for (const word of ['quality', 'sign', 'stroll', 'alert', 'sound', 'usage', 'limits', 'actions', 'pad', 'glasses']) {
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

test('he steps aside for text in his corner', async ($, on) => {
  world(on)
  await start($)
  const ui = await laidOut($)
  const leftmost = async () => Math.min(...(await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props).filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left))
  const home = await leftmost()
  await ui.setBeneath([{ kind: 'interface', x: 12, y: 5, columns: 98, rows: 1 }, { kind: 'conversation', x: 12, y: 3, columns: 30, rows: 1 }], { in: 'clawd' })
  for (let i = 0; i < 60; i++) await ui.advance(80)
  expect((await leftmost()) >= 42, `at ${await leftmost()}`).toBe(true)
  await ui.setBeneath([{ kind: 'interface', x: 12, y: 5, columns: 98, rows: 1 }], { in: 'clawd' })
  for (let i = 0; i < 60; i++) await ui.advance(80)
  expect(Math.abs((await leftmost()) - home) < 1, `home ${home}, at ${await leftmost()}`).toBe(true)
  await ui.unmount()
})

test('the brim of text just touching his hat moves him too', async ($, on) => {
  world(on)
  await start($)
  await say($, 'hat santa')
  const ui = await laidOut($)
  // As in the app: the words end 3.6 rows above the box, his hat reaches 4.2.
  await ui.setBeneath([{ kind: 'interface', x: 12, y: 5, columns: 98, rows: 1 }, { kind: 'conversation', x: 14, y: 0.6, columns: 24, rows: 0.8 }], { in: 'clawd' })
  for (let i = 0; i < 60; i++) await ui.advance(80)
  const lefts = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props).filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left)
  expect(Math.min(...lefts) >= 37, `at ${Math.min(...lefts)}`).toBe(true)
  await ui.unmount()
})

test('text that grows into him moves him again, and a little growth does not', async ($, on) => {
  world(on)
  await start($)
  const ui = await laidOut($)
  const settle = async (columns: number) => {
    await ui.setBeneath([{ kind: 'interface', x: 12, y: 5, columns: 98, rows: 1 }, { kind: 'conversation', x: 14, y: 2, columns, rows: 0.9 }], { in: 'clawd' })
    for (let i = 0; i < 60; i++) await ui.advance(80)
    return Math.min(...(await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props).filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left))
  }
  const first = await settle(20)
  expect(first >= 34, `at ${first}`).toBe(true)
  expect(Math.abs((await settle(24)) - first) < 1).toBe(true)
  expect((await settle(45)) >= 59).toBe(true)
  await ui.unmount()
})

test('a counter that never stands still does not hold him in place', async ($, on) => {
  world(on)
  await start($)
  const ui = await laidOut($)
  const leftmost = async () => Math.min(...(await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props).filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left))
  for (let i = 0; i < 40; i++) {
    await ui.setBeneath([{ kind: 'interface', x: 12, y: 5, columns: 98, rows: 1 }, { kind: 'conversation', x: 14, y: 2, columns: 24 + (i % 3) * 1.3, rows: 0.9 }], { in: 'clawd' })
    await ui.advance(80)
  }
  expect((await leftmost()) >= 40, `at ${await leftmost()}`).toBe(true)
  await ui.unmount()
})

test('with his hat off, his working poses stay under the status line', async () => {
  for (const pose of ['think', 'read', 'type', 'write', 'run', 'web'] as const)
    for (let t = 0; t < 6; t += 0.08)
      for (const r of clawdFrame(pose, 'calm', t)) expect(r.y > 2.4, `${pose} at ${t}: ${JSON.stringify(r)}`).toBe(true)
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

test('his text stays on the same side of him wherever he goes', async ($, on) => {
  mock.clock(on, { now: 1_000_000 })
  mock.store(on, {})
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: 110_000, window: 1_000_000 }, rateLimits: [{ kind: 'five_hour', percentUsed: 19 }, { kind: 'seven_day', percentUsed: 63 }] } }))
  on('command.register', () => ({ value: { command: 'clawd' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('ui.place', (_: unknown, e: any) => ({ value: { isPlaced: true, requestId: e.id } }))
  await start($)
  const ui = await laidOut($)
  const look = async () => {
    const boxes = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props)
    const label = boxes.find((b: any) => b.position === 'absolute' && b.flexDirection === 'row')
    return { him: Math.min(...boxes.filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left)), label }
  }
  const home = await look()
  for (const columns of [20, 35, 50, 65]) {
    await ui.setBeneath([{ kind: 'interface', x: 12, y: 5, columns: 98, rows: 1 }, { kind: 'conversation', x: 14, y: 2, columns, rows: 0.9 }], { in: 'clawd' })
    for (let i = 0; i < 60; i++) await ui.advance(80)
    const now = await look()
    expect(now.him > home.him + 10).toBe(true)
    expect(Math.abs((now.label.left - now.him) - (home.label.left - home.him)) < 1.5, `at ${columns}: ${now.him} and ${now.label.left}`).toBe(true)
    expect(now.label.left + now.label.width <= 110.5, `at ${columns} it ends at ${now.label.left + now.label.width}`).toBe(true)
  }
  await ui.unmount()
})

test('with nowhere clear he goes home and does not stay stuck', async ($, on) => {
  world(on)
  await start($)
  const ui = await laidOut($)
  const leftmost = async () => Math.min(...(await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props).filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left))
  const home = await leftmost()
  const under = async (columns: number) => {
    await ui.setBeneath([{ kind: 'interface', x: 12, y: 5, columns: 98, rows: 1 }, { kind: 'conversation', x: 12, y: 2, columns, rows: 1.5 }], { in: 'clawd' })
    for (let i = 0; i < 70; i++) await ui.advance(80)
    return leftmost()
  }
  expect((await under(40)) > home + 30).toBe(true)
  expect(Math.abs((await under(98)) - home) < 1).toBe(true)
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
