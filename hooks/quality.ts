// The rating: how full the context is, read as how well a long chat still holds together.
const CURVE: [fill: number, score: number][] = [
  [0, 100], [10, 91], [25, 77], [50, 55], [60, 36], [70, 18], [80, 9], [100, 0],
]

export function scoreOf(tokens: number | undefined, window: number): number | null {
  if (tokens === undefined || !(window > 0)) return null
  const fill = Math.min(100, Math.max(0, (tokens / window) * 100))
  for (let i = 1; i < CURVE.length; i++) {
    const [x0, y0] = CURVE[i - 1]!
    const [x1, y1] = CURVE[i]!
    if (fill <= x1) return Math.round(y0 + ((fill - x0) / (x1 - x0)) * (y1 - y0))
  }
  return 0
}

export function gradeOf(score: number): 'S' | 'A' | 'B' | 'C' | 'D' | 'F' {
  if (score >= 90) return 'S'
  if (score >= 80) return 'A'
  if (score >= 70) return 'B'
  if (score >= 55) return 'C'
  if (score >= 40) return 'D'
  return 'F'
}

export function gradeColor(score: number): string {
  if (score >= 70) return '#2f9e55'
  if (score >= 40) return '#c98a1b'
  return '#d6453d'
}
