// Clawd Buddy: he stands on the message box, acts out what Claude is doing, and compacts on a click.
import { ACTS } from './idle.ts'
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, SessionUsage } from 'claude-code'

import { DEBOUNCE_MS, initialPose, reducePose, type PoseEvent, type PoseState } from './pose.ts'
import { scoreOf } from './quality.ts'
import { DEFAULTS, HATS, SIZES, SWITCHES, TINTS, hasPassedTests, holidayHat, limitLabel, settingsFrom, stillValid, usageOf } from './options.ts'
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
let isTicking = false
let keptUsage = ''
let hasToldSilence = false
let turnStarted = 0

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

/** Claude reports the limits only once a session has had a reply, so the last ones seen, in any chat, stand in until then. */
async function setUsage($: EngineInterface, usage: Pick<SessionUsage, 'context' | 'rateLimits'>): Promise<void> {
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
  await setHealth($, healthOf({ ...usage, rateLimits }))
}

async function setHealth($: EngineInterface, next: Health): Promise<void> {
  const now = await read($, healthAtom)
  if (now.score !== next.score || now.limit !== next.limit || JSON.stringify(now.usage) !== JSON.stringify(next.usage)) await update($, healthAtom, () => next)
}

/** Rating, limits and whether the cache went cold, from the engine's own figures. */
async function measure($: EngineInterface): Promise<void> {
  try {
    await setExtras($, { holiday: holidayHat(await $.clock.now()) })
    const usage = await $.session.usage()
    await setUsage($, usage)
    const isCold = usage.promptCache !== undefined && !usage.promptCache.isWarm
    if (isCold !== (live?.cold ?? false)) await feed($, { type: 'cache-cold-changed', cold: isCold })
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

function startTicking($: EngineInterface): void {
  if (isTicking) return
  isTicking = true
  let seconds = 0
  $.clock.every(1000, () => {
    seconds += 1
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

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    await $.command.register({
      name: COMMAND,
      description: 'Clawd: his size, side, hat, color and what he does',
      argumentHint: '[hat | color | sign | stroll | tricks | play | alert | sound | usage | limits | actions | pad | glasses | quality | small | medium | large | left | right | stats]',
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
    if (word === 'left' || word === 'right') {
      await saveSettings($, { side: word })
      return { text: `Clawd now stands on the ${word}.` }
    }
    const size = SIZES.find(v => v === word)
    if (size !== undefined) {
      await saveSettings($, { size })
      return { text: `Clawd is now ${size}.` }
    }
    if (word === 'stats') {
      const stats = value === 'right' ? 'right' : value === 'beside' || value === 'left' ? 'beside' : settings.stats === 'right' ? 'beside' : 'right'
      await saveSettings($, { stats })
      return { text: stats === 'right' ? 'His stats now stand at the right end of the message box. Type /clawd stats beside to put them back.' : 'His stats now stand beside him. Type /clawd stats right to move them.' }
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
    return { text: ['Click Clawd to compact the chat.', ...lines, `/clawd hat <${HATS.join(' | ')}> (${settings.hat})`, `/clawd color <${TINTS.join(' | ')}> (${settings.color})`, `/clawd play <${ACTS.join(' | ')}>`, '/clawd small, medium or large', '/clawd left or right', `/clawd stats right or beside (${settings.stats})`].join('\n') }
  })

  on('turn.start', async ($, e, next) => {
    turnStarted = await $.clock.now()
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

  on('ui.message', { element: 'clawd' }, async ($, e, next) => {
    if (typeof (e.data as { seen?: unknown } | null)?.seen === 'number') {
      await setExtras($, { alert: null })
      return next(e)
    }
    // Off the message itself: a compaction outlasts what a hook may take.
    $.clock.after(0, () => void compact($))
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
    const pose = stored?.pose ?? 'idle'
    const limit = health.limit ?? null
    const isWorried = health.score !== null && health.score < WORRY_BELOW
    const mood: Mood = limit !== null ? 'panic' : isWorried ? 'worried' : 'calm'
    const scale = SCALES[settings.size]
    const data: BuddyProps = {
      pose: settings.actions ? pose : PLAIN[pose] ?? pose,
      mood,
      score: settings.showQuality ? health.score : null,
      side: settings.side,
      stats: settings.stats,
      scale,
      hasSign: settings.sign && isWorried && (pose === 'idle' || pose === 'cold'),
      limit: settings.limits && !settings.usage ? limit : null,
      usage: settings.usage ? health.usage ?? [] : [],
      canStroll: settings.stroll,
      hasTricks: settings.tricks,
      play: extras.play ?? null,
      hat: settings.hat === 'auto' ? extras.holiday : settings.hat,
      hasGlasses: settings.glasses,
      color: settings.color,
      alert: settings.alert ? extras.alert : null,
    }
    const { Box, Client } = $.ui.resolve(e)
    // A cell of no width, so nothing gives up room; from it a strip floats back over the box's top edge.
    const reach = e.props.floatColumns + 4
    return (
      <Box>
        <Box position="absolute" anchor="above" bottom={-OVERLAP_ROWS} left={-reach} width={reach} height={Math.max(4, Math.ceil(JUMP_ROWS * scale)) + OVERLAP_ROWS}>
          <Client key="clawd" module="./clawd.tsx" props={data} width="100%" height="100%" />
        </Box>
      </Box>
    )
  })
}
