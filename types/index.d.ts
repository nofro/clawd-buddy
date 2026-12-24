export type Pose =
  | 'wake' | 'idle' | 'think' | 'read' | 'type' | 'lift' | 'ask'
  | 'write' | 'compact' | 'done' | 'stop' | 'error' | 'cold' | 'sleep'
  | 'web' | 'run' | 'party' | 'wave'
export type Working = 'think' | 'read' | 'type' | 'write' | 'lift' | 'web' | 'run'

/** Where the pose logic stands (hooks/pose.ts). */
export type StoredPose = {
  pose: Pose
  since: number
  now: number
  working: boolean
  rawSub: Working | null
  rawSince: number
  sub: Working | null
  agents: Readonly<Record<string, boolean>>
  permissions: number
  questions: number
  compacting: boolean
  cold: boolean
  lastActivity: number
  until: Readonly<Record<'wake' | 'done' | 'stop' | 'error' | 'party', number>>
}
export type Side = 'left' | 'right'
export type Size = 'small' | 'medium' | 'large'
export type Hat = 'none' | 'santa' | 'pumpkin' | 'party' | 'wizard'
export type Tint = 'orange' | 'blue' | 'purple' | 'neon' | 'green' | 'pink' | 'gold' | 'gray'
export type Settings = {
  showQuality: boolean
  side: Side
  /** Where the rating and usage stand: beside him, or at the right end of the message box. */
  stats: 'beside' | 'right'
  size: Size
  /** The "Compact me?" sign. */
  sign: boolean
  stroll: boolean
  /** Juggling, fishing and the rest, between strolls. */
  tricks: boolean
  /** The wave after a long task. */
  alert: boolean
  sound: boolean
  /** The warning at 90%, for when the usage itself is hidden. */
  limits: boolean
  /** How much of each usage limit is gone, beside the rating. */
  usage: boolean
  /** Hard hat, globe and party popper. */
  actions: boolean
  /** The minutes left before Claude's cache of a long chat goes cold, and the word once it is. */
  chill: boolean
  /** Keeps a long chat's cache warm by himself, within limits; off unless asked for, as it spends usage. */
  warm: boolean
  /** Room kept free under the last message. */
  pad: boolean
  glasses: boolean
  hat: Hat | 'auto'
  color: Tint
}
/** What he may do when left alone. */
export type Act =
  | 'walk' | 'roll'
  | 'juggle' | 'coffee' | 'dance' | 'yoyo' | 'bubbles' | 'stretch'
  | 'skateboard' | 'butterfly' | 'fishing' | 'plane' | 'jetpack'
/** An act asked for by name, and when. */
export type Play = { act: Act; at: number }
export type Usage = { label: string; percent: number }
export type Health = { usage: readonly Usage[];  score: number | null; /** The nearest usage limit once it is close, such as "5h 92%". */ limit: string | null }
/** What the calendar puts on his head, the unseen finished task the blank row now in use, and the act last asked for. */
export type Extras = { holiday: Hat; alert: number | null; padId: string | null; play?: Play | null; /** Minutes until the cache goes cold, once that is near and the chat long; 0 when it is cold. */ chill?: number | null; /** Whether the chat is long enough for that to matter. */ isLong?: boolean }

declare module 'claude-code' {
  interface PluginState {
    'clawd-buddy': { pose: StoredPose | null; health: Health; settings: Settings; extras: Extras }
  }
}
