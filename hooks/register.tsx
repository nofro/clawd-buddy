// Clawd Buddy: he stands on the message box, acts out what Claude is doing, and compacts on a click.
import { ACTS } from './idle.ts'
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionUsage } from 'claude-code'

import { DEBOUNCE_MS, initialPose, reducePose, type PoseEvent, type PoseState } from './pose.ts'
import { scoreOf } from './quality.ts'
import { cacheFrom, chillOf, DEFAULTS, HATS, SIZES, SWITCHES, TINTS, hasPassedTests, helpText, holidayHat, isSoonCold, limitLabel, LONG_CHAT, metersOf, settingsFrom, stillValid, usageOf, type Cache } from './options.ts'
import type { BuddyProps, Extras, Health, Mood, Pose, Settings, Size } from './shapes.ts'

const COMMAND = 'clawd'
const SETTINGS_KEY = 'settings'
const USAGE_KEY = 'usage'
const CHIME = 'sounds/done.wav'
const COMMAND_PLUGIN = 'clawd-buddy'
const SCALES: Record<Size, number> = { small: 1, medium: 1.6, large: 2.2 }
const PAD_ROWS: Record<Size, number> = { small: 0.5, medium: 1.5, large: 3 }
/** What the job-specific poses fall back to when they are switched off. */
const PLAIN: Partial<Record<Pose, Pose>> = { web: 'read', run: 'type', party: 'done' }
/** A turn this long gets the wave and the chime. */
const LONG_TASK_MS = 60_000
/** A rating this low, or a usage limit this near, and he starts to sweat. */
const WORRY_BELOW = 70
const LIMIT_NEAR = 90
/** Rows his highest jump takes at scale 1; his region also reaches a little into the box to find its edge. */
const JUMP_ROWS = 3.5
const OVERLAP_ROWS = 1

const poseAtom = atom({ plugin: 'clawd-buddy', key: 'pose' } as const, null)
const healthAtom = atom({ plugin: 'clawd-buddy', key: 'health' } as const, { score: null, limit: null, usage: [] })
const extrasAtom = atom({ plugin: 'clawd-buddy', key: 'extras' } as const, { holiday: 'none', alert: null, padId: null })
const settingsAtom = atom({ plugin: 'clawd-buddy', key: 'settings' } as const, DEFAULTS)

let live: PoseState | null = null
let shown = ''
let isSettling = false
let isCompacting = false
let isShowingUsage = false
let isWarming = false
/** Until when a click keeps the cache warm. The transcript does not show that, and Claude's own figure may not. */
let warmUntil = 0
/** By himself he keeps a chat warm this often after each of its replies, and all chats together this often a day. */
const AUTO_PER_BREAK = 2
const AUTO_PER_DAY = 8
const AUTO_KEY = 'warmed'
/** Minutes before the end at which he does, and how full a usage limit may be at most. */
const AUTO_AT = 2
const AUTO_BELOW = 90
let autoLeft = AUTO_PER_BREAK
let isTicking = false
/** The app takes his drawing down when it is slow to answer, as on a computer at full load, and soon gives up on it.
 *  He sits out a while, longer each time in a row, and is then drawn afresh. */
const REST_MS = 5_000
const REST_MOST_MS = 60_000
const CALM_MS = 5 * 60_000
let falls = 0
/** Whether he may be down: looked up once after a reload, then known. */
let isDown = true
let lastFall = 0
const keyOf = (life: number | undefined) => (life ? `clawd-${life}` : 'clawd')
let keptUsage = ''
let hasToldSilence = false
let turnStarted = 0
/** The cache and the chat's length as last measured. */
let cached: { cache: Cache | undefined; tokens: number } | null = null
/** What the transcript said of the cache, for as long as Claude itself says nothing; a look that finds none is tried a few times. */
let lastReply: ReturnType<typeof cacheFrom> = null
let looks = 0
const TAILS = [512 * 1024, 4 * 1024 * 1024]

async function feed($: EngineInterface, event: PoseEvent): Promise<void> {
  try {
    const now = await $.clock.now()
    live ??= (await read($, poseAtom)) ?? initialPose(now)
    live = reducePose(live, event, now)
    const next = live
    const signature = JSON.stringify([next.pose, next.working, next.sub, next.agents, next.permissions, next.questions, next.compacting, next.cold, next.until])
    if (signature !== shown) {
      shown = signature
      await update($, poseAtom, () => next)
    }
    // A pose waiting out the debounce settles on a tick of its own.
    if (next.rawSub !== next.sub && !isSettling) {
      isSettling = true
      $.clock.after(DEBOUNCE_MS, () => {
        isSettling = false
        void feed($, { type: 'tick', now: 0 })
      })
    }
  } catch {
    // Clawd never breaks the work he is watching.
  }
}

async function closeAsks($: EngineInterface): Promise<void> {
  for (let i = live?.permissions ?? 0; i > 0; i--) await feed($, { type: 'permission-closed' })
}

function healthOf(usage: Pick<SessionUsage, 'context' | 'rateLimits'>): Health {
  return {
    score: scoreOf(usage.context.tokens, usage.context.window),
    limit: limitLabel(usage.rateLimits, LIMIT_NEAR),
    usage: usageOf(usage.rateLimits),
  }
}

/** In a reopened chat Claude says nothing of the cache until its first reply. Its last one, in the transcript, tells
 *  when the cache ran out. The file's own date does not: opening the chat changes it. */
async function readLastReply($: EngineInterface): Promise<ReturnType<typeof cacheFrom>> {
  const now = await $.clock.now()
  if (lastReply?.cache.expiresAt !== undefined) return { ...lastReply, cache: { ...lastReply.cache, isWarm: lastReply.cache.expiresAt > now } }
  if (looks >= 5) return null
  looks += 1
  try {
    const { transcriptPath } = await $.session.info()
    if (!transcriptPath) return null
    const { size } = await $.fs.stat(transcriptPath)
    for (const tail of TAILS) {
      const offset = Math.max(0, size - tail)
      lastReply = cacheFrom(await $.fs.read(transcriptPath, { offset, length: size - offset }), now)
      if (lastReply !== null || offset === 0) break
    }
  } catch {
    // No transcript yet: a new chat.
  }
  return lastReply
}

/** Claude reports the limits only once a session has had a reply, so the last ones seen, in any chat, stand in until then. */
async function setUsage($: EngineInterface, usage: Pick<SessionUsage, 'context' | 'rateLimits' | 'promptCache'>): Promise<void> {
  const past = usage.promptCache === undefined ? await readLastReply($) : null
  const known = usage.promptCache ?? past?.cache
  const cache = known !== undefined && warmUntil > Math.max(await $.clock.now(), known.expiresAt ?? 0) ? { ...known, isWarm: true, expiresAt: warmUntil } : known
  cached = { cache, tokens: usage.context.tokens ?? past?.tokens ?? 0 }
  const isCold = cache !== undefined && !cache.isWarm
  if (isCold !== (live?.cold ?? false)) await feed($, { type: 'cache-cold-changed', cold: isCold })
  let rateLimits = usage.rateLimits
  try {
    const now = await $.clock.now()
    if (rateLimits.length === 0) rateLimits = stillValid(await $.store.get(USAGE_KEY), now)
    else if (JSON.stringify(rateLimits) !== keptUsage) {
      keptUsage = JSON.stringify(rateLimits)
      await $.store.set(USAGE_KEY, { at: now, limits: rateLimits.map(({ kind, percentUsed, resetsAt }) => ({ kind, percentUsed, ...(resetsAt === undefined ? {} : { resetsAt }) })) })
    }
  } catch {
    // Nothing kept: he shows what there is.
  }
  // One that has reset since the last reply says nothing any more.
  const now = await $.clock.now()
  rateLimits = rateLimits.filter(l => !(Date.parse(l.resetsAt ?? '') <= now))
  await setHealth($, healthOf({ ...usage, rateLimits }))
}

async function setHealth($: EngineInterface, next: Health): Promise<void> {
  const now = await read($, healthAtom)
  if (now.score !== next.score || now.limit !== next.limit || JSON.stringify(now.usage) !== JSON.stringify(next.usage)) await update($, healthAtom, () => next)
}

/** The countdown to a cold cache. While Claude works every request warms it again, so there is none. */
async function countDown($: EngineInterface): Promise<void> {
  try {
    const now = await $.clock.now()
    // Run out: he starts to shiver now, not at the next look.
    if (!live?.working && !live?.cold && cached?.cache?.expiresAt !== undefined && cached.cache.isWarm && cached.cache.expiresAt <= now) await measure($)
    const chill = live?.working || cached === null ? null : live?.cold ? 0 : chillOf(cached.cache, cached.tokens, now)
    await setExtras($, { minute: Math.floor(now / 60_000) * 60_000, chill, isSoon: isSoonCold(chill, cached?.cache?.ttl), isLong: (cached?.tokens ?? 0) >= LONG_CHAT })
    if (chill !== null && chill > 0 && chill <= AUTO_AT && autoLeft > 0 && !isWarming && await mayWarm($, now)) await keepWarm($, true)
  } catch {
    // The next second tries again.
  }
}

/** Rating, limits and whether the cache went cold, from the engine's own figures. */
async function measure($: EngineInterface): Promise<void> {
  try {
    await setExtras($, { holiday: holidayHat(await $.clock.now()) })
    await setUsage($, await $.session.usage())
  } catch {
    // The next look tries again.
  }
}

async function loadSettings($: EngineInterface): Promise<void> {
  try {
    const next = settingsFrom((await $.store.get(SETTINGS_KEY)) as Partial<Settings> | undefined)
    if (JSON.stringify(settingsFrom(await read($, settingsAtom))) !== JSON.stringify(next)) await update($, settingsAtom, () => next)
  } catch {
    // Unreadable settings leave the ones in force.
  }
}

const isBusy = (tasks: readonly { status: string }[]) => tasks.some(task => task.status === 'running' || task.status === 'pending')

async function setExtras($: EngineInterface, change: Partial<Extras>): Promise<void> {
  try {
    const now = await read($, extrasAtom)
    if (Object.entries(change).some(([key, value]) => now[key as keyof Extras] !== value)) await update($, extrasAtom, was => ({ ...was, ...change }))
  } catch {
    // Trimmings: he does without.
  }
}

/** A blank row after the last message, so it ends above him. Each one stands where it was put, so
 *  every turn gets a new one and the old ones draw nothing. */
async function placePad($: EngineInterface): Promise<void> {
  try {
    if (live?.working || !(await read($, settingsAtom)).pad) return
    const padId = `pad-${await $.clock.now()}`
    await setExtras($, { padId })
    await $.ui.place({ id: padId })
  } catch {
    // No room then; the chat is as it was.
  }
}

async function saveSettings($: EngineInterface, change: Partial<Settings>): Promise<void> {
  const next = { ...settingsFrom(await read($, settingsAtom)), ...change }
  await $.store.set(SETTINGS_KEY, next)
  await update($, settingsAtom, () => next)
}

/** Rested: a key of its own makes the app start his drawing anew. Read off the state, so a reload meanwhile does not strand him. */
async function getUp($: EngineInterface): Promise<void> {
  if (!isDown) return
  try {
    const { restUntil, life } = await read($, extrasAtom)
    if (typeof restUntil !== 'number') isDown = false
    else if (restUntil <= await $.clock.now()) await setExtras($, { restUntil: null, life: (life ?? 0) + 1 })
  } catch {
    // The next second tries again.
  }
}

function startTicking($: EngineInterface): void {
  if (isTicking) return
  isTicking = true
  let seconds = 0
  $.clock.every(1000, () => {
    seconds += 1
    void countDown($)
    void getUp($)
    // By the second only while a short pose plays out; otherwise a look every half minute.
    const isPlaying = live !== null && ['done', 'stop', 'error', 'wake', 'party'].includes(live.pose)
    if (isPlaying || seconds % 30 === 0) void feed($, { type: 'tick', now: 0 })
    if (seconds % 30 === 0) {
      void measure($)
      void loadSettings($)
    }
  })
}

/** Off the hook that asks, which need not wait out the sound. */
function chime($: EngineInterface): void {
  $.clock.after(0, () => void playChime($))
}

async function playChime($: EngineInterface): Promise<void> {
  try {
    const { platform } = await $.session.info()
    if (platform !== 'windows') return await $.audio.play({ asset: CHIME }, { gain: 0.6 })
    // The engine has no player on Windows, so Windows plays the file itself.
    const file = `${$.plugin.root}/${CHIME}`.replaceAll("'", "''")
    const ran = await $.process.run(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference = 'Stop'; (New-Object System.Media.SoundPlayer '${file}').PlaySync()`], { timeoutMs: 15_000 })
    if (ran.exitCode !== 0) throw new Error(ran.stderr)
  } catch {
    if (!hasToldSilence) $.ui.toast('Clawd could not play his chime on this computer.')
    hasToldSilence = true
  }
}

async function compact($: EngineInterface): Promise<void> {
  if (isCompacting || live?.compacting) return
  if (live?.working) {
    $.ui.toast('Clawd will compact once Claude has finished. Click him again then.')
    return
  }
  isCompacting = true
  try {
    // The command as if typed: it says for itself when there is too little to compact.
    const landed = await $.command.run({ command: 'compact' })
    if (landed?.text && /not enough|error|fail/i.test(landed.text)) $.ui.toast(landed.text)
  } catch (error) {
    $.ui.toast(`Could not compact: ${error instanceof Error ? error.message.split('\n')[0] : 'unknown reason'}`)
  } finally {
    isCompacting = false
  }
}

/** Puts /usage in the message box: the app draws its full card only for a command the person sends, and a run from
 *  here gets the short text. That text still does where there is no box to fill or somebody is writing in it. */
async function showUsage($: EngineInterface): Promise<void> {
  if (isShowingUsage) return
  isShowingUsage = true
  try {
    const { text } = await $.prompt.read()
    if (text.trim() === '' || text.trim() === '/usage') {
      const { isFilled, refusal } = await $.prompt.fill({ text: '/usage' })
      if (isFilled || refusal === 'unanswered') return
    }
    if (live?.working) $.ui.toast('Your usage will show once Claude has finished.')
    await $.command.run({ command: 'usage' })
  } catch (error) {
    $.ui.toast(`Could not show your usage: ${error instanceof Error ? error.message.split('\n')[0] : 'unknown reason'}`)
  } finally {
    isShowingUsage = false
  }
}

/** Whether he may spend usage unasked: switched on, a cache of an hour, no limit nearly full, and some of the day's share left, which this takes one of. */
async function mayWarm($: EngineInterface, now: number): Promise<boolean> {
  if (cached?.cache?.ttl !== '1h' || !settingsFrom(await read($, settingsAtom)).warm) return false
  if (((await read($, healthAtom)).usage ?? []).some(u => u.percent >= AUTO_BELOW)) return false
  const kept = await $.store.get(AUTO_KEY)
  const today = (Array.isArray(kept) ? kept : []).filter((at): at is number => typeof at === 'number' && now - at < 86_400_000)
  if (today.length >= AUTO_PER_DAY) return false
  autoLeft -= 1
  await $.store.set(AUTO_KEY, [...today, now])
  return true
}

/** One small question over the chat as Claude last read it: reading the cache starts its time afresh. */
async function keepWarm($: EngineInterface, isAuto = false): Promise<void> {
  if (isWarming || live?.working) return
  if (live?.cold) {
    $.ui.toast('Too late to add time: this chat is already cold. If you will send 1 or 2 messages, send them as normal. If you will send a lot more, click Clawd first to compact it.')
    return
  }
  isWarming = true
  let isKept = false
  // By himself he speaks up only when it worked.
  const say = (text: string) => { if (!isAuto) $.ui.toast(text) }
  try {
    const at = await $.clock.now()
    const lasts = cached?.cache?.ttl === '5m' ? 5 : 60
    say('Clawd is keeping the chat warm...')
    // No effort named: on some models another one than the chat's would write the whole cache again.
    const reply = await $.model.fork({ prompt: 'Reply with only: OK. Do not think it over.' })
    if (!reply.isAnswered && reply.reason === 'nothing-to-fork') {
      // Nothing was sent, so nothing of the day's share is gone.
      const kept = isAuto ? await $.store.get(AUTO_KEY) : null
      if (Array.isArray(kept)) await $.store.set(AUTO_KEY, kept.slice(0, -1))
      say('Clawd can keep this chat warm only after a reply since it was opened. Send a message instead.')
      return
    }
    const used = 'usage' in reply ? reply.usage : undefined
    isKept = used !== undefined && used.cache_read_input_tokens > used.input_tokens + used.cache_creation_input_tokens
    if (!isKept) {
      say('That did not keep the chat warm. Send a message or compact instead.')
      return
    }
    warmUntil = at + lasts * 60_000
    await measure($)
    await countDown($)
    $.ui.toast(isAuto ? 'Clawd kept this chat warm for another hour.' : `The chat stays warm for another ${lasts === 60 ? 'hour' : '5 minutes'}.`)
  } catch (error) {
    say(`Could not keep the chat warm: ${error instanceof Error ? error.message.split('\n')[0] : 'unknown reason'}`)
  } finally {
    isWarming = false
    // Once it has failed he does not go on spending on this chat.
    if (isAuto && !isKept) autoLeft = 0
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await $.command.register({
      name: COMMAND,
      description: 'Clawd: his size, hat, color and what he does',
      argumentHint: '[help | hat | color | sign | stroll | tricks | play | alert | sound | usage | cold | warm | limits | actions | pad | glasses | quality | small | medium | large]',
      immediate: true,
    })
    await loadSettings($)
    await feed($, { type: 'session-start' })
    await measure($)
    startTicking($)
    $.clock.after(500, () => void placePad($))
    return result
  })

  on('command.run', { command: COMMAND }, async ($, e) => {
    const [word = '', value = ''] = e.args.trim().toLowerCase().split(/\s+/)
    const settings = settingsFrom(await read($, settingsAtom))
    const flip = Object.hasOwn(SWITCHES, word) ? SWITCHES[word] : undefined
    if (flip !== undefined) {
      const isOn = value === 'on' ? true : value === 'off' ? false : !settings[flip.key]
      await saveSettings($, { [flip.key]: isOn })
      if (flip.key === 'pad') $.clock.after(0, () => void (isOn ? placePad($) : setExtras($, { padId: null })))
      if (flip.key === 'sound' && isOn) chime($)
      return { text: `${flip.label}: ${isOn ? 'on' : 'off'}. Type /clawd ${word} to switch it back.` }
    }
    if (word === 'help') {
      const { chill, isLong, isSoon } = await read($, extrasAtom)
      return { text: helpText(chill ?? null, isLong ?? false, isSoon ?? true) }
    }
    const size = SIZES.find(v => v === word)
    if (size !== undefined) {
      await saveSettings($, { size })
      return { text: `Clawd is now ${size}.` }
    }
    if (word === 'hat') {
      const hat = HATS.find(v => v === (value === 'off' ? 'none' : value))
      if (hat === undefined) return { text: `Pick a hat: ${HATS.join(', ')}. "auto" follows the holidays.` }
      await saveSettings($, { hat })
      return { text: hat === 'auto' ? 'Clawd dresses for the holidays.' : hat === 'none' ? 'Hat off.' : `Clawd puts on the ${hat} hat.` }
    }
    if (word === 'play') {
      const act = ACTS.find(v => v === value)
      if (act === undefined) return { text: `Pick something: ${ACTS.join(', ')}.` }
      const last = (await read($, extrasAtom)).play?.at ?? 0
      await setExtras($, { play: { act, at: Math.max(await $.clock.now(), last + 1) } })
      return { text: `Clawd's next act: ${act}. He starts as soon as he is free.` }
    }
    if (word === 'color') {
      const color = TINTS.find(v => v === value)
      if (color === undefined) return { text: `Pick a color: ${TINTS.join(', ')}.` }
      await saveSettings($, { color })
      return { text: `Clawd is now ${color}.` }
    }
    const lines = Object.entries(SWITCHES).map(([name, { key, label }]) => `/clawd ${name}: ${label} (${settings[key] ? 'on' : 'off'})`)
    return { text: ['Click Clawd to compact the chat, or his usage figures and press Enter for the full usage card.', '/clawd help: what "Cold" means and what to do', ...lines, `/clawd hat <${HATS.join(' | ')}> (${settings.hat})`, `/clawd color <${TINTS.join(' | ')}> (${settings.color})`, `/clawd play <${ACTS.join(' | ')}>`, '/clawd small, medium or large'].join('\n') }
  })

  on('turn.start', async ($, e, next) => {
    turnStarted = await $.clock.now()
    autoLeft = AUTO_PER_BREAK
    await setExtras($, { alert: null })
    await feed($, { type: 'turn-start' })
    await feed($, { type: 'working-changed', working: true })
    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    const stream = next(e)
    if (e.agentId !== undefined) return yield* stream
    let last = ''
    for (;;) {
      const step = await stream.next()
      if (step.done) return step.value
      const { kind } = step.value
      if ((kind === 'thinking' || kind === 'text') && kind !== last) await feed($, { type: kind })
      last = kind
      yield step.value
    }
  })

  on('tool.call', async ($, e, next) => {
    const agent = e.agentId === undefined ? {} : { agentId: e.agentId }
    const isAsking = e.tool === 'AskUserQuestion' && e.agentId === undefined
    await closeAsks($)
    await feed($, { type: 'tool-call', tool: String(e.tool), ...agent })
    if (isAsking) await feed($, { type: 'question-open' })
    try {
      const done = await next(e)
      if (e.agentId === undefined && (e.tool === 'Bash' || e.tool === 'PowerShell') && done.deny === undefined && !done.isError) {
        const { command } = e as { command?: unknown }
        if (hasPassedTests(String(command ?? ''), JSON.stringify(done.result ?? '').slice(-20_000))) await feed($, { type: 'tests-passed' })
      }
      return done
    } finally {
      if (isAsking) await feed($, { type: 'question-closed' })
      await closeAsks($)
      await feed($, { type: 'tool-done', ...agent })
    }
  })

  on('agent.spawn', async ($, e, next) => {
    const result = await next(e)
    if (result.agentId) await feed($, { type: 'agent-spawn', agentId: result.agentId, background: e.background })
    return result
  })

  on('classic.PermissionRequest', async ($, e, next) => {
    await feed($, { type: 'permission-open' })
    return next(e)
  })

  on('session.compact', async ($, e, next) => {
    if (e.trigger === 'precompute' || e.agentId !== undefined) return next(e)
    await feed($, { type: 'compact-start' })
    warmUntil = 0
    try {
      const result = await next(e)
      const after = 'tokensAfter' in result ? result.tokensAfter : undefined
      if (typeof after === 'number') {
        const usage = await $.session.usage().catch(() => null)
        if (usage) await setUsage($, { ...usage, context: { ...usage.context, tokens: after } })
      }
      return result
    } finally {
      await feed($, { type: 'compact-end' })
    }
  })

  on('session.measure', async ($, e, next) => {
    await setUsage($, e).catch(() => undefined)
    return next(e)
  })

  // While background work runs on, the app writes a line about it under his blank row, right where he stands.
  on('classic.Stop', async ($, e, next) => {
    if (e.background_tasks !== undefined) await setExtras($, { isBusy: isBusy(e.background_tasks) })
    return next(e)
  })

  on('classic.SubagentStop', async ($, e, next) => {
    if (e.background_tasks !== undefined) await setExtras($, { isBusy: isBusy(e.background_tasks.filter(task => task.id !== e.agent_id)) })
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    try {
      return await next(e)
    } finally {
      await feed($, { type: 'working-changed', working: e.agentId === undefined ? false : (live?.working ?? false) })
      await feed($, { type: 'turn-complete', reason: e.reason, ...(e.agentId === undefined ? {} : { agentId: e.agentId }) })
      if (e.agentId === undefined) {
        const now = await $.clock.now()
        const settings = settingsFrom(await read($, settingsAtom))
        if (turnStarted > 0 && now - turnStarted >= LONG_TASK_MS && e.reason !== 'aborted') {
          if (settings.alert) await setExtras($, { alert: now })
          if (settings.sound) chime($)
        }
        // Once the reply itself has landed, so the row comes after it.
        $.clock.after(400, () => void placePad($))
      }
    }
  })

  on('ui.fault', { component: 'BesidePrompt' }, async ($, e, next) => {
    const now = await $.clock.now()
    const { restUntil, life } = await read($, extrasAtom)
    // One already gone says nothing about the one drawn now.
    if (typeof restUntil !== 'number' && e.element === keyOf(life)) {
      falls = now - lastFall > CALM_MS ? 0 : falls + 1
      lastFall = now
      isDown = true
      await setExtras($, { restUntil: now + Math.min(REST_MOST_MS, REST_MS * 2 ** falls) })
    }
    return next(e)
  })

  on('ui.message', async ($, e, next) => {
    if (!e.element.startsWith('clawd')) return next(e)
    if (typeof (e.data as { seen?: unknown } | null)?.seen === 'number') {
      await setExtras($, { alert: null })
      return next(e)
    }
    // Off the message itself: a compaction outlasts what a hook may take.
    const press = (e.data as { press?: unknown } | null)?.press
    $.clock.after(0, () => void (press === 'usage' ? showUsage($) : press === 'chill' ? keepWarm($) : compact($)))
    return next(e)
  })

  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    if (e.props.plugin !== COMMAND_PLUGIN || !e.props.id.startsWith('pad-')) return next(e)
    const { padId } = await read($, extrasAtom)
    const settings = settingsFrom(await read($, settingsAtom))
    const pose = await read($, poseAtom)
    // Old rows, and the newest while Claude works, take no room.
    if (e.surface !== 'desktop' || !settings.pad || e.props.id !== padId || pose?.working) return next(e)
    const { Box } = $.ui.resolve(e)
    // The app folds away a row that draws nothing; a background keeps it standing. It has to be fully
    // clear: any tint at all counts as chat content, and Clawd would step around his own blank row.
    return <Box width="100%" height={PAD_ROWS[settings.size]} backgroundColor="#00000000" />
  })

  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || e.props.floatColumns < 24) return next(e)
    const stored = await read($, poseAtom)
    const health = await read($, healthAtom)
    const settings = settingsFrom(await read($, settingsAtom))
    const extras = await read($, extrasAtom)
    if (typeof extras.restUntil === 'number') return next(e)
    const pose = stored?.pose ?? 'idle'
    const limit = health.limit ?? null
    const isWorried = health.score !== null && health.score < WORRY_BELOW
    const mood: Mood = limit !== null ? 'panic' : isWorried ? 'worried' : 'calm'
    const scale = SCALES[settings.size]
    const data: BuddyProps = {
      pose: settings.actions ? pose : PLAIN[pose] ?? pose,
      mood,
      score: settings.showQuality ? health.score : null,
      scale,
      hasSign: settings.sign && isWorried && (pose === 'idle' || pose === 'cold'),
      limit: settings.limits && !settings.usage ? limit : null,
      usage: settings.usage ? metersOf(health.usage ?? [], extras.minute) : [],
      chill: settings.chill ? extras.chill ?? null : null,
      isSoon: extras.isSoon ?? true,
      isLong: extras.isLong ?? false,
      canStroll: settings.stroll,
      hasTricks: settings.tricks,
      play: extras.play ?? null,
      hat: settings.hat === 'auto' ? extras.holiday : settings.hat,
      hasGlasses: settings.glasses,
      color: settings.color,
      alert: settings.alert ? extras.alert : null,
      isAside: (extras.isBusy ?? false) && !stored?.working,
    }
    const { Box, Client } = $.ui.resolve(e)
    // A cell of no width, so nothing gives up room; from it a strip floats back over the box's top edge.
    const reach = e.props.floatColumns + 4
    return (
      <Box>
        <Box position="absolute" anchor="above" bottom={-OVERLAP_ROWS} left={-reach} width={reach} height={Math.max(4, Math.ceil(JUMP_ROWS * scale)) + OVERLAP_ROWS}>
          <Client key={keyOf(extras.life)} module="./clawd.tsx" props={data} width="100%" height="100%" />
        </Box>
      </Box>
    )
  })
}
