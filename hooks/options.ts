// What /clawd can change, and the plain rules behind the calendar hats, usage label and test spotting.
import type { Meter, Hat, Settings, Size, Tint, Usage } from './shapes.ts'

export const DEFAULTS: Settings = {
  showQuality: true, size: 'medium', sign: true, stroll: true, tricks: true, alert: true, sound: true,
  limits: true, usage: true, chill: true, warm: false, actions: true, pad: true, glasses: false, hat: 'none', color: 'orange',
}
export const SIZES: readonly Size[] = ['small', 'medium', 'large']
export const HATS: readonly (Hat | 'auto')[] = ['auto', 'none', 'santa', 'pumpkin', 'party', 'wizard']
export const TINTS: readonly Tint[] = ['orange', 'blue', 'purple', 'neon', 'green', 'pink', 'gold', 'gray']

type Switch = 'showQuality' | 'sign' | 'stroll' | 'tricks' | 'alert' | 'sound' | 'limits' | 'usage' | 'chill' | 'warm' | 'actions' | 'pad' | 'glasses'
/** Each on/off word, what it changes and how it is described. */
export const SWITCHES: Record<string, { key: Switch; label: string }> = {
  quality: { key: 'showQuality', label: 'Quality rating' },
  sign: { key: 'sign', label: '"Compact me?" sign' },
  stroll: { key: 'stroll', label: 'Strolling' },
  tricks: { key: 'tricks', label: 'Juggling, fishing and other tricks when idle' },
  alert: { key: 'alert', label: 'Wave when a long task ends' },
  sound: { key: 'sound', label: 'Chime when a long task ends' },
  usage: { key: 'usage', label: '5-hour and weekly usage' },
  limits: { key: 'limits', label: 'Usage limit warning at 90%' },
  cold: { key: 'chill', label: 'How long a long chat stays warm, and "Cold" once it is not' },
  warm: { key: 'warm', label: 'Keeping a long chat warm by himself, for up to 2 more hours' },
  actions: { key: 'actions', label: 'Hard hat, globe and party popper' },
  pad: { key: 'pad', label: 'Room under the last message' },
  glasses: { key: 'glasses', label: 'Sunglasses' },
}

/** Saved settings with anything missing or unknown put back to its default. */
export function settingsFrom(saved: Partial<Settings> | undefined): Settings {
  const next = { ...DEFAULTS }
  for (const { key } of Object.values(SWITCHES)) if (typeof saved?.[key] === 'boolean') next[key] = saved[key]!
  next.size = SIZES.find(v => v === saved?.size) ?? next.size
  next.hat = HATS.find(v => v === saved?.hat) ?? next.hat
  next.color = TINTS.find(v => v === saved?.color) ?? next.color
  return next
}

/** The hat the calendar asks for: party at New Year, a pumpkin late in October, Santa in December. */
export function holidayHat(now: number): Hat {
  const date = new Date(now)
  const month = date.getMonth() + 1
  const day = date.getDate()
  if ((month === 12 && day === 31) || (month === 1 && day === 1)) return 'party'
  if (month === 12) return 'santa'
  if (month === 10 && day >= 15) return 'pumpkin'
  return 'none'
}

const MINUTE_MS = 60_000
const LIMIT_NAMES: Record<string, string> = { five_hour: '5h', seven_day: 'week', spend_limit: 'spend' }
/** The fullest usage limit at or past `near` percent, as he shows it. */
export function limitLabel(limits: readonly { kind: string; percentUsed: number }[], near: number): string | null {
  const top = [...limits].sort((a, b) => b.percentUsed - a.percentUsed)[0]
  if (top === undefined || top.percentUsed < near) return null
  return `${LIMIT_NAMES[top.kind] ?? 'limit'} ${Math.floor(top.percentUsed)}%`
}

/** Every limit he can show, in a fixed order: the 5-hour one, the week, then a spend limit. */
export function usageOf(limits: readonly { kind: string; percentUsed: number; resetsAt?: string }[]): Usage[] {
  return Object.entries(LIMIT_NAMES).flatMap(([kind, label]) => {
    const found = limits.find(l => l.kind === kind)
    if (found === undefined) return []
    const resetsAt = Date.parse(found.resetsAt ?? '')
    return [{ label, percent: Math.floor(found.percentUsed), ...(Number.isFinite(resetsAt) ? { resetsAt } : {}) }]
  })
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
/** Each limit with the time until it resets, as of `now`; without it where that is unknown or past. */
export function metersOf(usage: readonly Usage[], now: number | undefined): Meter[] {
  return usage.map(u => {
    if (u.resetsAt === undefined || now === undefined) return u
    const minutes = Math.round((u.resetsAt - now) / MINUTE_MS)
    if (minutes < 1) return u
    const hours = Math.floor(minutes / 60)
    const left = hours >= 24 ? `${Math.floor(hours / 24)}d ${hours % 24}h` : hours > 0 ? `${hours}h ${minutes % 60}m` : `${minutes}m`
    const date = new Date(Math.round(u.resetsAt / MINUTE_MS) * MINUTE_MS)
    const time = `${date.getHours() % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')} ${date.getHours() < 12 ? 'AM' : 'PM'}`
    const name = u.label === '5h' ? u.label : u.label[0]!.toUpperCase() + u.label.slice(1)
    return { ...u, left, note: `${name} resets in ${left}, ${hours >= 24 ? `${DAYS[date.getDay()]} ` : 'at '}${time}` }
  })
}

/** A chat this long costs enough to read afresh to be worth a warning. */
export const LONG_CHAT = 50_000
/** Whole minutes until the cache of a long chat goes cold, or null when there is nothing to count. */
export function chillOf(cache: { expiresAt?: number | undefined; ttl: '5m' | '1h' } | undefined, tokens: number, now: number): number | null {
  if (cache?.expiresAt === undefined || tokens < LONG_CHAT) return null
  const minutes = Math.ceil((cache.expiresAt - now) / MINUTE_MS)
  return minutes >= 1 ? minutes : null
}
/** Whether that is near: the last five minutes, or the last two of a cache that lives only five. */
export const isSoonCold = (chill: number | null, ttl: '5m' | '1h' | undefined): boolean => chill !== null && chill <= (ttl === '5m' ? 2 : 5)

export type Cache = { isWarm: boolean; expiresAt?: number | undefined; ttl: '5m' | '1h' }
/** The cache as the newest reply in the end of a transcript left it, and how much Claude read for that reply. */
export function cacheFrom(transcript: string, now: number): { cache: Cache; tokens: number } | null {
  for (const line of transcript.split('\n').reverse()) {
    if (!line.includes('"type":"assistant"')) continue
    try {
      const row = JSON.parse(line) as { type?: string; isSidechain?: boolean; timestamp?: string; message?: { usage?: Record<string, unknown> } }
      const usage = row.message?.usage
      const at = Date.parse(row.timestamp ?? '')
      if (row.type !== 'assistant' || row.isSidechain || usage === undefined || !Number.isFinite(at)) continue
      const count = (value: unknown) => (typeof value === 'number' ? value : 0)
      const tokens = count(usage.input_tokens) + count(usage.cache_read_input_tokens) + count(usage.cache_creation_input_tokens)
      // A reply the app wrote itself, such as an error, read nothing.
      if (tokens === 0) continue
      const kept = (usage.cache_creation ?? {}) as Record<string, unknown>
      const ttl = count(kept.ephemeral_5m_input_tokens) > 0 && count(kept.ephemeral_1h_input_tokens) === 0 ? '5m' : '1h'
      const expiresAt = at + (ttl === '5m' ? 5 : 60) * MINUTE_MS
      return { cache: { isWarm: expiresAt > now, expiresAt, ttl }, tokens }
    } catch {
      // The first line may be cut, and is no reply then.
    }
  }
  return null
}

const COLD_WORDS = 'Claude keeps a copy of your chat ready for about an hour after each reply. While it is there, the chat is warm and messages are cheap. Once it is gone, the chat is cold: your next message uses more of your limit, once, and then it is warm again. Nothing in the chat is lost.'
/** The cold cache in plain words, starting with what to do in this chat now. */
export function helpText(chill: number | null, isLong: boolean, isSoon = true): string {
  const now = chill === 0
    ? isLong
      ? 'This chat is COLD. If you will send 1 or 2 messages, send them as normal. If you will send a lot more, click Clawd first to compact the chat. For a new topic, start a new chat.'
      : 'This chat is COLD, but short. Nothing to do: send messages as normal.'
    : chill !== null && !isSoon
      ? `This chat is WARM for ${chill} more min. Nothing to do: send messages as normal. If you will be away for longer than that, click the countdown before it runs out.`
    : chill !== null
      ? `This chat goes cold in ${chill} min. If you are coming back to it, click the countdown to add time. If you are finished with it, do nothing.`
      : 'This chat is fine. Nothing to do.'
  return [`Right now: ${now}`, '', `What cold means: ${COLD_WORDS}`, '', 'Good to know: adding time only works before a chat goes cold, never after. /clawd warm lets Clawd add the time for you.'].join('\n')
}

export type Reading = { kind: string; percentUsed: number; resetsAt?: string }
const WINDOW_MS: Record<string, number> = { five_hour: 5 * 3_600_000, seven_day: 7 * 86_400_000 }
/** What of a kept reading still holds at `now`: a limit that has reset since says nothing any more. */
export function stillValid(kept: unknown, now: number): Reading[] {
  const { at, limits } = (kept ?? {}) as { at?: unknown; limits?: unknown }
  if (typeof at !== 'number' || !Array.isArray(limits)) return []
  return (limits as Partial<Reading>[]).flatMap(l => {
    if (typeof l?.kind !== 'string' || typeof l.percentUsed !== 'number') return []
    const reset = typeof l.resetsAt === 'string' ? Date.parse(l.resetsAt) : NaN
    const ends = Number.isFinite(reset) ? reset : at + (WINDOW_MS[l.kind] ?? 86_400_000)
    return ends > now ? [l as Reading] : []
  })
}

const TEST_COMMAND = /\b(test|tests|vitest|jest|pytest|unittest|mocha|rspec|phpunit|ctest|playwright)\b/i
/** Whether a finished command was a test run in which something passed and nothing failed. */
export function hasPassedTests(command: string, output: string): boolean {
  if (!TEST_COMMAND.test(command)) return false
  if (/\b[1-9]\d* (?:tests? )?(?:fail|failed|failing|failures?|errors?)\b|\b(?:failed|failures|errors)[:=] ?[1-9]/i.test(output)) return false
  return /\b[1-9]\d* (?:tests? )?(?:pass|passed|passing)\b|test result: ok|\bpass(?:ed)?:? [1-9]|Ran \d+ tests?[^]*\bOK\b/i.test(output)
}
