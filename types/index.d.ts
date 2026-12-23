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
  size: Size
  /** The "Compact me?" sign. */
  sign: boolean
  stroll: boolean
  /** The wave after a long task. */
  alert: boolean
  sound: boolean
  /** The warning at 90%, for when the usage itself is hidden. */
  limits: boolean
  /** How much of each usage limit is gone, beside the rating. */
  usage: boolean
  /** Hard hat, globe and party popper. */
  actions: boolean
  /** Room kept free under the last message. */
  pad: boolean
  glasses: boolean
  hat: Hat | 'auto'
  color: Tint
}
export type Usage = { label: string; percent: number }
export type Health = { usage: readonly Usage[];  score: number | null; /** The nearest usage limit once it is close, such as "5h 92%". */ limit: string | null }
/** What the calendar puts on his head, the unseen finished task and the blank row now in use. */
export type Extras = { holiday: Hat; alert: number | null; padId: string | null }

declare module 'claude-code' {
  interface PluginState {
    'clawd-buddy': { pose: StoredPose | null; health: Health; settings: Settings; extras: Extras }
  }
}
