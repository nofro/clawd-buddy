// What /clawd can change, and the plain rules behind the calendar hats, usage label and test spotting.
import type { Hat, Settings, Size, Tint, Usage } from './shapes.ts'

export const DEFAULTS: Settings = {
  showQuality: true, side: 'left', stats: 'beside', size: 'medium', sign: true, stroll: true, tricks: true, alert: true, sound: false,
  limits: true, usage: true, actions: true, pad: true, glasses: false, hat: 'auto', color: 'orange',
}
export const SIZES: readonly Size[] = ['small', 'medium', 'large']
export const HATS: readonly (Hat | 'auto')[] = ['auto', 'none', 'santa', 'pumpkin', 'party', 'wizard']
export const TINTS: readonly Tint[] = ['orange', 'blue', 'purple', 'neon', 'green', 'pink', 'gold', 'gray']

type Switch = 'showQuality' | 'sign' | 'stroll' | 'tricks' | 'alert' | 'sound' | 'limits' | 'usage' | 'actions' | 'pad' | 'glasses'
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
  actions: { key: 'actions', label: 'Hard hat, globe and party popper' },
  pad: { key: 'pad', label: 'Room under the last message' },
  glasses: { key: 'glasses', label: 'Sunglasses' },
}

/** Saved settings with anything missing or unknown put back to its default. */
export function settingsFrom(saved: Partial<Settings> | undefined): Settings {
  const next = { ...DEFAULTS }
  for (const { key } of Object.values(SWITCHES)) if (typeof saved?.[key] === 'boolean') next[key] = saved[key]!
  if (saved?.side === 'right') next.side = 'right'
  if (saved?.stats === 'right') next.stats = 'right'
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

const LIMIT_NAMES: Record<string, string> = { five_hour: '5h', seven_day: 'week', spend_limit: 'spend' }
/** The fullest usage limit at or past `near` percent, as he shows it. */
export function limitLabel(limits: readonly { kind: string; percentUsed: number }[], near: number): string | null {
  const top = [...limits].sort((a, b) => b.percentUsed - a.percentUsed)[0]
  if (top === undefined || top.percentUsed < near) return null
  return `${LIMIT_NAMES[top.kind] ?? 'limit'} ${Math.floor(top.percentUsed)}%`
}

/** Every limit he can show, in a fixed order: the 5-hour one, the week, then a spend limit. */
export function usageOf(limits: readonly { kind: string; percentUsed: number }[]): Usage[] {
  return Object.entries(LIMIT_NAMES).flatMap(([kind, label]) => {
    const found = limits.find(l => l.kind === kind)
    return found === undefined ? [] : [{ label, percent: Math.floor(found.percentUsed) }]
  })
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
