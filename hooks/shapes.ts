import type { Hat, Play, Pose, Tint, Usage } from '../types'

export type { Act, Extras, Hat, Health, Play, Pose, Settings, Size, Tint, Usage } from '../types'

/** How healthy the session looks: Clawd's eyes and sweat drop. */
export type Mood = 'calm' | 'worried' | 'panic'

/** A usage limit as drawn: how long until it resets, such as "2h 14m", and that in full for the note over it. */
export type Meter = Usage & { left?: string; note?: string }

/** What the hooks hand the drawing. */
export type BuddyProps = {
  pose: Pose
  mood: Mood
  /** The rating's score, or null to draw none. */
  score: number | null
  /** How many times his smallest size he is drawn. */
  scale: number
  hasSign: boolean
  limit: string | null
  usage: readonly Meter[]
  /** Minutes until the cache goes cold, 0 when it is, or null to say nothing. */
  chill: number | null
  /** Whether that is near, so he warns of the cold and no longer speaks of warm. */
  isSoon: boolean
  /** Whether the chat is long enough for a cold cache to matter. */
  isLong: boolean
  canStroll: boolean
  hasTricks: boolean
  play: Play | null
  hat: Hat
  hasGlasses: boolean
  color: Tint
  /** Set while a long task's end has not been seen yet. */
  alert: number | null
  /** The app's line on background work fills his corner: he stands by his figures meanwhile. */
  isAside: boolean
}
