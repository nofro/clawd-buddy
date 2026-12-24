import { expect, mock, test } from 'claude-code/testing'

import { findEdge, isClear, rippleAt, rollAt, rollTime, walkAt } from '../hooks/clawd.tsx'
import { clawdFrame } from '../hooks/frame.ts'
import { ACTS, BIG, CORNER, nextAct, trickFrame, trickTime } from '../hooks/idle.ts'
import { cacheFrom, chillOf, helpText, hasPassedTests, holidayHat, isSoonCold, limitLabel, metersOf, stillValid } from '../hooks/options.ts'
import { gradeOf, scoreOf } from '../hooks/quality.ts'

const SPOT = {
  plugin: 'clawd-buddy', component: 'BesidePrompt', requestId: 'site:beside-prompt', surface: 'desktop',
  props: { maxColumns: 8, floatRows: 14, floatColumns: 110, isWorking: false, view: {} },
} as const
const usage = (tokens: number) => ({ value: { startedAt: 0, context: { tokens, window: 1_000_000 }, rateLimits: [] } })

function world(on: any, tokens = 110_000, store = {}, measured: () => any = () => usage(tokens), { now = 1_000_000, transcript = '' } = {}) {
  const ran: string[] = []
  const toasts: string[] = []
  const clock = mock.clock(on, { now })
  // Strolls only, unless a test asks for tricks.
  mock.store(on, { settings: { tricks: false }, ...store })
  on('session.usage', measured)
  on('command.register', () => ({ value: { command: 'clawd' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('turn.start', (_: unknown, e: any) => ({ turnId: e.turnId }))
  on('ui.toast', (_: unknown, e: any) => { toasts.push(e.text); return { value: undefined } })
  const placed: string[] = []
  const played: string[] = []
  on('ui.place', (_: unknown, e: any) => { placed.push(e.id); return { value: { isPlaced: true, requestId: e.id } } })
  on('audio.play', (_: unknown, e: any) => { played.push(JSON.stringify(e)); return { value: undefined } })
  on('session.info', () => ({ value: { platform: 'macos', transcriptPath: transcript && '/t.jsonl' } }))
  on('fs.stat', () => ({ value: { kind: 'file', size: transcript.length, mtimeMs: now, isLink: false } }))
  on('fs.read', () => ({ value: transcript }))
  on('turn.complete', () => ({ text: 'ok' }))
  on('command.run', { command: 'compact' }, () => { ran.push('compact'); return { text: 'Compacted' } })
  on('command.run', { command: 'usage' }, () => { ran.push('usage'); return { text: 'Usage' } })
  const box = { text: '', cursor: 0 }
  on('prompt.read', () => ({ value: { ...box } }))
  on('prompt.fill', (_: unknown, e: any) => { box.text = e.text; return { isFilled: true } })
  return { ran, toasts, clock, placed, played, box }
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
  expect(await handed($)).toMatchObject({ pose: 'wake', mood: 'calm', score: 90 })
  await $.command.run({ command: 'clawd', args: 'quality' } as any)
  expect((await handed($)).score).toBe(null)
  await $.command.run({ command: 'clawd', args: 'quality on' } as any)
  expect((await handed($)).score).toBe(90)
})

test('he starts at medium and /clawd large makes him bigger', async ($, on) => {
  world(on)
  await start($)
  expect((await handed($)).scale).toBe(1.6)
  await $.command.run({ command: 'clawd', args: 'large' } as any)
  expect((await handed($)).scale).toBe(2.2)
})

test('new to him: stats at the far end, the chime on and no hat; old choices of side are let go', async ($, on) => {
  world(on, 110_000, { settings: { tricks: false, stats: 'beside', side: 'right' } })
  await start($)
  expect(await handed($)).toMatchObject({ scale: 1.6, hat: 'none', color: 'orange' })
  for (const gone of ['stats', 'side']) expect(await handed($)).not.toHaveProperty(gone)
  expect((await $.command.run({ command: 'clawd', args: '' } as any)).text).toMatch(/clawd sound: .*\(on\)/)
})

test('a saved choice comes back in the next session', async ($, on) => {
  world(on, 110_000, { settings: { showQuality: false, color: 'blue' } })
  await start($)
  expect(await handed($)).toMatchObject({ score: null, color: 'blue' })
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

const LIMITS = { usage: { at: 1_000_000, limits: [{ kind: 'five_hour', percentUsed: 26 }, { kind: 'seven_day', percentUsed: 64 }] } }
/** The middle of the 5-hour figure's name, wherever it is drawn. */
const figureAt = async (ui: any) => {
  const pad = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props).find((b: any) => b.height === 1.4 && b.backgroundColor === '#00000003')
  return { x: Math.floor(pad.left + 1), end: Math.floor(pad.left + pad.width - 2), y: 4 }
}

for (const [name, settings] of [
  ['at the far end', {}], ['without a rating', { showQuality: false }],
] as const) {
  test(`a click on his usage ${name} puts /usage in the message box, and on him still compacts`, async ($, on) => {
    const { ran, clock, box } = world(on, 110_000, { ...LIMITS, settings: { tricks: false, ...settings } })
    await start($)
    const ui = await laidOut($)
    const { x, end, y } = await figureAt(ui)
    await ui.pointer({ type: 'enter', x: 0, y: 0 } as any)
    for (const at of [x, end]) {
      await ui.pointer({ type: 'move', x: at, y })
      await ui.pointer({ type: 'down', x: at, y, button: 'left' })
      await clock.settle()
      expect(box.text).toBe('/usage')
      box.text = ''
    }
    expect(ran).toEqual([])
    const hint = () => ui.find({ type: 'Text', text: /^Click, then Enter: \/usage$/, in: 'clawd' })
    expect(await hint()).toBeDefined()
    const over = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props).find((b: any) => b.backgroundColor === '#2f6fd0')
    expect(over.left >= 12 && over.left + over.width <= 110 && over.top >= 0, `${over.left} ${over.top}`).toBe(true)
    await ui.pointer({ type: 'move', x: 20, y })
    expect(await hint()).toBe(undefined)
    await ui.pointer({ type: 'down', x: 20, y, button: 'left' })
    await clock.settle()
    expect(ran).toEqual(['compact'])
    // Never over what somebody is writing.
    box.text = 'my draft'
    await ui.pointer({ type: 'down', x, y, button: 'left' })
    await clock.settle()
    expect(box.text).toBe('my draft')
    expect(ran).toEqual(['compact', 'usage'])
    await ui.unmount()
  })
}

const reply = (at: number, more = {}) => JSON.stringify({ type: 'assistant', timestamp: new Date(at).toISOString(), message: { usage: { input_tokens: 2, cache_read_input_tokens: 90_000, cache_creation_input_tokens: 500, cache_creation: { ephemeral_1h_input_tokens: 500, ephemeral_5m_input_tokens: 0 } } }, ...more })

for (const [name, age, pose, chill] of [['cold', 90, 'cold', 0], ['still warm', 10, 'idle', 50], ['nearly cold', 57, 'idle', 3]] as const) {
  test(`a reopened chat whose cache is ${name} shows it before Claude's first reply`, async ($, on) => {
    const file = `cut off"}\n${reply(100_000_000 - age * 60_000)}\n{"type":"cost-state"}\n`
    const { clock } = world(on, 110_000, {}, undefined, { now: 100_000_000, transcript: file })
    await start($)
    await clock.advance(5000)
    expect(await handed($)).toMatchObject({ pose, chill })
  })
}

test('the newest real reply tells when the cache ran out', () => {
  const rows = [reply(1_000_000), reply(5_000_000, { isSidechain: true }), reply(6_000_000, { message: { usage: { input_tokens: 0 } } })].join('\n')
  expect(cacheFrom(rows, 2_000_000)).toMatchObject({ cache: { isWarm: true, expiresAt: 4_600_000, ttl: '1h' }, tokens: 90_502 })
  expect(cacheFrom(rows, 4_700_000)!.cache.isWarm).toBe(false)
  expect(cacheFrom('{"type":"user"}', 0)).toBe(null)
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

test('he counts down how long the chat is warm, warns in the last five minutes, then shivers', async ($, on) => {
  const MINUTE = 60_000
  const expiresAt = 1_000_000 + 10 * MINUTE
  let now = 1_000_000
  const { clock, ran } = world(on, 110_000, {}, () => ({ value: { startedAt: 0, context: { tokens: 110_000, window: 1_000_000 }, rateLimits: [], promptCache: { isWarm: now < expiresAt, expiresAt, ttl: '1h' } } }) as any)
  const pass = async (ms: number) => { now += ms; await clock.advance(ms) }
  await start($)
  await pass(4 * MINUTE)
  expect(await handed($)).toMatchObject({ chill: 6, isSoon: false })
  const warm = await laidOut($)
  expect(await warm.find({ type: 'Text', text: /^☀ Warm 6m$/, in: 'clawd' })).toBeDefined()
  await warm.pointer({ type: 'move', ...(await chillAt(warm)) })
  expect(await warm.find({ type: 'Text', text: /^Warm :: messages cost less for 6 more min$/, in: 'clawd' })).toBeDefined()
  await warm.unmount()
  expect((await say($, 'help')).text).toContain('This chat is WARM for 6 more min')
  await pass(MINUTE + 1000)
  expect((await handed($)).chill).toBe(5)
  await say($, 'cold off')
  expect((await handed($)).chill).toBe(null)
  await say($, 'cold on')
  const ui = await laidOut($)
  expect(await ui.find({ type: 'Text', text: /^❄ Cold in 5m$/, in: 'clawd' })).toBeDefined()
  await ui.unmount()
  await pass(4 * MINUTE)
  expect((await handed($)).chill).toBe(1)
  await pass(MINUTE)
  expect(await handed($)).toMatchObject({ chill: 0, pose: 'cold' })
  const shivering = await laidOut($)
  expect(await shivering.find({ type: 'Text', text: /^❄ Cold$/, in: 'clawd' })).toBeDefined()
  await shivering.unmount()
  expect(ran).toEqual([])
})

/** Where the word on the cache is drawn. */
const chillAt = async (ui: any) => {
  const pad = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props).find((b: any) => b.backgroundColor === '#00000004')
  return { x: Math.floor(pad.left + 2), y: 4 }
}
for (const [name, answer, chill, toast] of [
  ['keeps the chat warm for an hour', { isAnswered: true, text: 'OK', usage: { input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 90_000, cache_creation_input_tokens: 0 } }, 60, 'another hour'],
  ['says so when the cache was not there', { isAnswered: true, text: 'OK', usage: { input_tokens: 90_000, output_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } }, 3, 'did not keep'],
  ['says so in a chat with no reply yet', { isAnswered: false, reason: 'nothing-to-fork' }, 3, 'only after a reply'],
] as const) {
  test(`a click on the countdown ${name}`, async ($, on) => {
    const { clock, ran, toasts } = world(on, 110_000, LIMITS, undefined, { now: 100_000_000, transcript: reply(100_000_000 - 57 * 60_000) })
    let forks = 0
    on('model.fork', () => { forks += 1; return { value: answer } as any })
    await start($)
    await clock.advance(5000)
    const ui = await laidOut($)
    const at = await chillAt(ui)
    await ui.pointer({ type: 'move', ...at })
    expect(await ui.find({ type: 'Text', text: /click here to add time$/, in: 'clawd' })).toBeDefined()
    expect(forks).toBe(0)
    await ui.pointer({ type: 'down', ...at, button: 'left' })
    await clock.settle()
    await clock.advance(1000)
    expect(forks).toBe(1)
    expect(toasts.at(-1)).toContain(toast)
    await ui.unmount()
    expect((await handed($)).chill).toBe(chill)
    if (chill === 60) {
      await clock.advance(50 * 60_000)
      expect((await handed($)).pose === 'cold').toBe(false)
      await clock.advance(11 * 60_000)
      expect(await handed($)).toMatchObject({ pose: 'cold', chill: 0 })
    }
    expect(ran).toEqual([])
  })
}

const KEPT = { isAnswered: true, text: 'OK', usage: { input_tokens: 10, output_tokens: 1, cache_read_input_tokens: 90_000, cache_creation_input_tokens: 0 } }
const HOUR = 60 * 60_000
for (const [name, settings, store, answer, forks, warmHours] of [
  ['does nothing unless switched on', {}, {}, KEPT, 0, 0],
  ['keeps it warm twice, then lets it go cold', { warm: true }, {}, KEPT, 2, 2],
  ['stops after one that did not work', { warm: true }, {}, { isAnswered: false, reason: 'nothing-to-fork' }, 1, 0],
  ["stops once the day's share is gone", { warm: true }, { warmed: Array(8).fill(99_000_000) }, KEPT, 0, 0],
  ['holds back near a usage limit', { warm: true }, { usage: { at: 100_000_000, limits: [{ kind: 'seven_day', percentUsed: 93 }] } }, KEPT, 0, 0],
] as const) {
  test(`left alone, he ${name}`, async ($, on) => {
    const { clock } = world(on, 110_000, { settings: { tricks: false, ...settings }, ...store }, undefined, { now: 100_000_000, transcript: reply(100_000_000 - 50 * 60_000) })
    let asked = 0
    on('model.fork', () => { asked += 1; return { value: answer } as any })
    await start($)
    await clock.advance(9 * 60_000)
    if (warmHours > 0) {
      await clock.advance(warmHours * HOUR - 10 * 60_000)
      expect((await handed($)).pose === 'cold').toBe(false)
    }
    await clock.advance(HOUR)
    expect(asked).toBe(forks)
    expect((await handed($)).pose).toBe('cold')
  })
}

test('a try that sent nothing does not count against the day', async ($, on) => {
  const clock = mock.clock(on, { now: 100_000_000 })
  const kept: Record<string, any> = { settings: { tricks: false, warm: true }, warmed: [99_000_000] }
  const saved: number[] = []
  on('store.get', (_: unknown, e: any) => ({ value: kept[e.key] }))
  on('store.set', (_: unknown, e: any) => { kept[e.key] = e.value; if (e.key === 'warmed') saved.push(e.value.length); return { value: undefined } })
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: 110_000, window: 1_000_000 }, rateLimits: [], promptCache: { isWarm: true, expiresAt: 100_000_000 + 10 * 60_000, ttl: '1h' } } }) as any)
  on('command.register', () => ({ value: { command: 'clawd' } }) as any)
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('model.fork', () => ({ value: { isAnswered: false, reason: 'nothing-to-fork' } }) as any)
  await start($)
  await clock.advance(9 * 60_000)
  expect(saved).toEqual([2, 1])
})

test('the word on the cache stands before his stats', async ($, on) => {
  const { clock, box, ran } = world(on, 110_000, LIMITS, undefined, { now: 100_000_000, transcript: reply(100_000_000 - 90 * 60_000) })
  await start($)
  await clock.advance(5000)
  const ui = await laidOut($)
  const boxes = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props)
  const cold = boxes.find((b: any) => b.backgroundColor === '#00000004')
  const figures = boxes.find((b: any) => b.height === 1.4 && b.backgroundColor === '#00000003')
  expect(cold.left < figures.left).toBe(true)
  // Clear of the grade, which starts a rating's width before the figures.
  expect(figures.left - 8.5 - (cold.left + cold.width) >= 1).toBe(true)
  // The figures, now last, still take the click.
  box.text = ''
  await ui.pointer({ type: 'down', x: Math.floor(figures.left + figures.width - 2), y: 4, button: 'left' })
  await clock.settle()
  expect(box.text).toBe('/usage')
  await ui.pointer({ type: 'move', x: Math.floor(cold.left + 2), y: 4 })
  expect(await ui.find({ type: 'Text', text: /click Clawd first$/, in: 'clawd' })).toBeDefined()
  await ui.unmount()
  expect(ran).toEqual([])
})

test('/clawd help says what to do in this chat, first of all', async ($, on) => {
  const { clock } = world(on, 110_000, LIMITS, undefined, { now: 100_000_000, transcript: reply(100_000_000 - 90 * 60_000) })
  await start($)
  await clock.advance(5000)
  expect((await say($, 'help')).text).toContain('Right now: This chat is COLD. If you will send 1 or 2 messages, send them as normal.')
  expect(helpText(0, false)).toContain('Nothing to do')
  expect(helpText(3, true)).toContain('cold in 3 min')
  expect(helpText(null, true)).toContain('This chat is fine')
})

for (const size of ['small', 'medium', 'large'] as const) {
  test(`the note over "Cold" fits above the box when he is ${size}`, async ($, on) => {
    const { clock } = world(on, 110_000, { ...LIMITS, settings: { tricks: false, size } }, undefined, { now: 100_000_000, transcript: reply(100_000_000 - 90 * 60_000) })
    await start($)
    await clock.advance(5000)
    const rows = { small: 5, medium: 7, large: 9 }[size]
    const ui = await $.ui.mount(SPOT)
    await ui.resize({ columns: 114, rows, in: 'clawd' })
    await ui.setBeneath([{ kind: 'interface', x: 12, y: rows - 1, columns: 98, rows: 1 }], { in: 'clawd' })
    const at = await chillAt(ui)
    await ui.pointer({ type: 'move', x: at.x, y: rows - 2 })
    const note = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props).find((b: any) => b.backgroundColor === '#2f6fd0')
    expect(note.top >= 0 && note.left >= 12 && note.left + note.width <= 110, `${note.top} ${note.left}`).toBe(true)
    expect(await ui.find({ type: 'Text', text: /click Clawd first$/, in: 'clawd' })).toBeDefined()
    await ui.unmount()
  })
}

test('once cold, a click on the word spends nothing', async ($, on) => {
  const { clock, ran, toasts } = world(on, 110_000, LIMITS, undefined, { now: 100_000_000, transcript: reply(100_000_000 - 90 * 60_000) })
  let forks = 0
  on('model.fork', () => { forks += 1; return { value: { isAnswered: false, reason: 'nothing-to-fork' } } as any })
  await start($)
  await clock.advance(5000)
  const ui = await laidOut($)
  const at = await chillAt(ui)
  await ui.pointer({ type: 'move', ...at })
  expect(await ui.find({ type: 'Text', text: /click Clawd first$/, in: 'clawd' })).toBeDefined()
  await ui.pointer({ type: 'down', ...at, button: 'left' })
  await clock.settle()
  expect(forks).toBe(0)
  expect(ran).toEqual([])
  expect(toasts.at(-1)).toContain('already cold')
  await ui.unmount()
})

test('no countdown for a short chat or a cache long gone, and a warning only near the end', () => {
  const cache = (minutes: number, ttl: '5m' | '1h' = '1h') => ({ expiresAt: minutes * 60_000, ttl })
  expect(chillOf(cache(3), 110_000, 0)).toBe(3)
  expect(chillOf(cache(3), 20_000, 0)).toBe(null)
  expect(chillOf(cache(0), 110_000, 0)).toBe(null)
  expect(chillOf(cache(60), 110_000, 0)).toBe(60)
  expect([isSoonCold(6, '1h'), isSoonCold(5, '1h'), isSoonCold(3, '5m'), isSoonCold(2, '5m'), isSoonCold(null, '1h')]).toEqual([false, true, false, true, false])
  expect(chillOf(cache(2, '5m'), 110_000, 0)).toBe(2)
  expect(chillOf(undefined, 110_000, 0)).toBe(null)
})

test('every switch turns off and on, and is kept', async ($, on) => {
  world(on)
  await start($)
  for (const word of ['quality', 'sign', 'stroll', 'tricks', 'alert', 'sound', 'usage', 'cold', 'warm', 'limits', 'actions', 'pad', 'glasses']) {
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

test('his stats line up with the right end of the box, out of his way', async ($, on) => {
  const { clock } = world(on, 110_000, { usage: { at: 1_000_000, limits: [{ kind: 'five_hour', percentUsed: 26 }, { kind: 'seven_day', percentUsed: 64 }] } })
  await start($)
  await clock.advance(5000)
  const ui = await laidOut($)
  const look = async () => {
    const boxes = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props)
    return { him: Math.max(...boxes.filter((b: any) => b.backgroundColor === '#d97757').map((b: any) => b.left + b.width)), label: boxes.find((b: any) => b.position === 'absolute' && b.flexDirection === 'row') }
  }
  const home = await look()
  // The box ends at 110 and his arm starts 3.32 in from its left; "64%" is followed by two and a half empty cells of its own.
  expect(Math.abs(home.label.left + home.label.width - 2.5 - (110 - 3.32)) < 0.01, `${home.label.left} + ${home.label.width}`).toBe(true)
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

for (const size of ['small', 'medium'] as const) {
  test(`${size}, he leaves his corner to the line on background work, and comes back`, async ($, on) => {
    const { clock } = world(on, 110_000, { ...LIMITS, settings: { tricks: false, size } })
    on('classic.Stop', () => ({}))
    on('classic.SubagentStop', () => ({}))
    await start($)
    await clock.advance(5000)
    const ui = await laidOut($)
    const look = async () => {
      const boxes = (await ui.findAll({ type: 'Box', in: 'clawd' })).map((b: any) => b.props)
      const him = boxes.filter((b: any) => b.backgroundColor === '#d97757')
      return { left: Math.min(...him.map((b: any) => b.left)), right: Math.max(...him.map((b: any) => b.left + b.width)), label: boxes.find((b: any) => b.position === 'absolute' && b.flexDirection === 'row') }
    }
    const settled = async () => {
      let was = (await look()).left
      for (let i = 0; i < 80; i++) {
        await ui.advance(80)
        const { left } = await look()
        expect(Math.abs(left - was) < 4, `from ${was} to ${left}`).toBe(true)
        was = left
      }
      return look()
    }
    const home = await look()
    const stop = (tasks: unknown[]) => ($ as any).classic.Stop({ hook_event_name: 'Stop', stop_hook_active: false, background_tasks: tasks })
    await stop([{ id: 'a', type: 'subagent', status: 'running', description: '' }, { id: 'b', type: 'monitor', status: 'running', description: '' }])
    const out = await settled()
    expect(out.left > 50 && out.right <= out.label.left && out.label.left + out.label.width <= 111, JSON.stringify([out.left, out.right, out.label.left, out.label.width])).toBe(true)
    // He stays put there: no strolls over the line, and chat text scrolling past moves nothing.
    await ui.setBeneath([{ kind: 'interface', x: 12, y: 5, columns: 98, rows: 1 }, { kind: 'conversation', x: 14, y: 2, columns: 90, rows: 1.5 }], { in: 'clawd' })
    for (let i = 0; i < 300; i++) await ui.advance(80)
    expect(Math.abs((await look()).left - out.left) < 1).toBe(true)
    // One of the two done: the line still stands.
    const done = (id: string, tasks: unknown[]) => ($ as any).classic.SubagentStop({ hook_event_name: 'SubagentStop', stop_hook_active: false, agent_id: id, agent_transcript_path: '', agent_type: '', background_tasks: tasks })
    await done('a', [{ id: 'a', type: 'subagent', status: 'running', description: '' }, { id: 'b', type: 'monitor', status: 'running', description: '' }])
    expect((await ui.find({ type: 'Client' })).props.props.isAside).toBe(true)
    // At work the app's own row stands higher, so his corner is his again.
    await ($ as any).turn.start({ turnId: 't', model: 'm' })
    expect((await ui.find({ type: 'Client' })).props.props.isAside).toBe(false)
    await stop([])
    const back = await settled()
    expect(Math.abs(back.left - home.left) < 3, `${back.left} against ${home.left}`).toBe(true)
    expect((await ui.find({ type: 'Client' })).props.props.isAside).toBe(false)
    await ui.unmount()
  })
}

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
  expect((await handed($)).usage).toMatchObject([{ label: '5h', percent: 19 }, { label: 'week', percent: 63 }])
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

test('the time until a limit resets, short and in full', () => {
  const now = new Date(2026, 11, 24, 14, 16).getTime()
  const at = (...when: [number, number, number, number?]) => new Date(2026, 11, ...when).getTime()
  const shown = (label: string, resetsAt: number) => metersOf([{ label, percent: 1, resetsAt }], now)[0]!
  expect(shown('5h', at(24, 16, 30))).toMatchObject({ left: '2h 14m', note: '5h resets in 2h 14m, at 4:30 PM' })
  expect(shown('5h', at(24, 14, 59, 59)).note).toBe('5h resets in 44m, at 3:00 PM')
  expect(shown('5h', at(25, 0, 5)).note).toBe('5h resets in 9h 49m, at 12:05 AM')
  expect(shown('week', at(26, 18, 0)).note).toBe('Week resets in 2d 3h, Sat 6:00 PM')
  expect(shown('5h', now)).not.toHaveProperty('left')
  expect(metersOf([{ label: '5h', percent: 1 }], now)).toEqual([{ label: '5h', percent: 1 }])
})

for (const [columns, isShown] of [[98, true], [60, false]] as const) {
  test(`his row ${isShown ? 'shows' : 'drops'} the time until the 5h reset in a box ${columns} wide, and the note has both`, async ($, on) => {
    const now = 1666 * 60_000
    const iso = (minutes: number) => new Date(now + minutes * 60_000).toISOString()
    const limits = [{ kind: 'five_hour', percentUsed: 33, resetsAt: iso(134) }, { kind: 'seven_day', percentUsed: 76, resetsAt: iso(3060) }]
    const { clock } = world(on, 110_000, {}, () => ({ value: { startedAt: 0, context: { tokens: 110_000, window: 1_000_000 }, rateLimits: limits } }) as any, { now })
    await start($)
    await clock.advance(1000)
    const ui = await $.ui.mount(SPOT)
    await ui.resize({ columns: 114, rows: 8, in: 'clawd' })
    await ui.setBeneath([{ kind: 'interface', x: 12, y: 7, columns, rows: 1 }], { in: 'clawd' })
    const text = (pattern: RegExp) => ui.find({ type: 'Text', text: pattern, in: 'clawd' })
    expect((await text(/^2h\u00a014m$/)) !== undefined).toBe(isShown)
    expect(await text(/^33%$/)).toBeDefined()
    // Room to spare, or the app wraps it.
    if (isShown) expect((await ui.findAll({ type: 'Box', in: 'clawd' })).some((b: any) => b.props.width === '2h 14m'.length + 2.5 && b.props.height === 1)).toBe(true)
    await ui.pointer({ type: 'move', x: (await figureAt(ui)).x, y: 6 })
    expect(await text(/^5h resets in 2h 14m, at /)).toBeDefined()
    expect(await text(/^Week resets in 2d 3h, /)).toBeDefined()
    expect(await text(/^Click, then Enter/)).toBeDefined()
    await ui.unmount()
    // The minutes go by without a word from Claude, and once reset the old figure is gone.
    await clock.advance(60_000)
    expect((await handed($)).usage[0].left).toBe('2h 13m')
    await clock.advance(134 * 60_000)
    expect((await handed($)).usage.map((u: any) => u.label)).toEqual(['week'])
  })
}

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
  const swing = (i: number) => Math.max(...Array.from({ length: 40 }, (_, k) => Math.abs(rippleAt(i, k * 0.08))))
  expect(swing(0)).toBe(0)
  expect(swing(12) > swing(4)).toBe(true)
  // Neighbouring letters never step apart enough to tear the flag.
  for (let t = 0; t < 3; t += 0.08) for (let i = 1; i < 13; i++) expect(Math.abs(rippleAt(i, t) - rippleAt(i - 1, t)) < 0.2).toBe(true)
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

test('/clawd play has him do one at once, and he ends at home', async ($, on) => {
  const { clock } = world(on, 110_000, { settings: { tricks: true } })
  await start($)
  await clock.advance(5000)
  expect((await say($, 'play chess')).text).toContain('Pick something')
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
  expect(furthest > 25, `${furthest}`).toBe(true)
  for (let i = 0; i < 60; i++) await ui.advance(80)
  expect(Math.abs((await middle()) - home) < 1).toBe(true)
  expect((await boxes()).some((b: any) => b.backgroundColor === '#59b368')).toBe(false)
  await ui.unmount()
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
