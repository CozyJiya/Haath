import { canonical } from './features'
import type { SignData } from './types'

export interface Prediction {
  /** Best sign id, or null when nothing recorded looks close enough. */
  label: string | null
  /** Share of the neighbours' vote the best sign got (0..1). */
  confidence: number
  /** Vote share per sign id. */
  scores: Map<string, number>
  /** When nothing was close enough: the sign that came closest anyway. */
  nearest?: string
}

const SLOT = 64
const twoHands = (v: ArrayLike<number>) => v[SLOT - 1] > 0 && v[2 * SLOT - 1] > 0
const TILTS = [-24, -12, 12, 24]
const MAX_PER_SIGN = 120
/** How far past the normal limit a sign still counts when all close matches agree on it. */
const SOFT_GATE = 1.5

/**
 * An evenly spread subset of at most n items, taken in pairs: imported photos are stored as
 * [photo, its mirror image], and both halves should stay.
 */
function thin<T>(xs: T[], n: number): T[] {
  if (xs.length <= n) return xs
  const pairs = Math.floor(xs.length / 2)
  const want = Math.floor(n / 2)
  const out: T[] = []
  for (let i = 0; i < want; i++) {
    const k = Math.floor((i * pairs) / want) * 2
    out.push(xs[k], xs[k + 1])
  }
  return out
}

/** The same handshape tilted in the picture by `deg` degrees (both hands, around their wrists). */
function tilt(v: number[], deg: number, only?: 'first'): number[] {
  const a = (deg * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  const o = v.slice()
  for (const off of only ? [0] : [0, SLOT]) {
    for (let j = 0; j < 21; j++) {
      const x = v[off + j * 3]
      const y = v[off + j * 3 + 1]
      o[off + j * 3] = x * c - y * s
      o[off + j * 3 + 1] = x * s + y * c
    }
  }
  if (only) return o
  o[2 * SLOT] = v[2 * SLOT] * c - v[2 * SLOT + 1] * s
  o[2 * SLOT + 1] = v[2 * SLOT] * s + v[2 * SLOT + 1] * c
  return o
}

const EMPTY: Prediction = { label: null, confidence: 0, scores: new Map() }

/**
 * k-nearest-neighbours over recorded landmark vectors. It needs no training step, so a sign
 * recorded on the Record page is recognised straight away.
 */
export class SignClassifier {
  private vectors: Float32Array[] = []
  private labels: string[] = []
  /** How far a frame may be from the nearest sample and still count: [one hand, two hands]. */
  private gates: [number, number] = [Infinity, Infinity]
  readonly k = 7

  constructor(signs: Iterable<SignData>) {
    const originals: Float32Array[] = []
    const originalLabels: string[] = []
    for (const s of signs) {
      // Photos next to each other in a dataset are near-copies: a spread-out subset is enough,
      // and leaves room for the tilted copies below
      const keep = thin(s.samples, MAX_PER_SIGN)
      for (const v of keep) {
        const c = canonical(v)
        originals.push(Float32Array.from(c))
        originalLabels.push(s.id)
        // Real people hold their hands at slightly different angles than the dataset signer:
        // learn each handshape tilted a little either way too
        const two = twoHands(c)
        for (const deg of TILTS) {
          this.vectors.push(Float32Array.from(canonical(tilt(c, deg))))
          this.labels.push(s.id)
          // Two-hand signs: also each hand tilted its own way (people rarely mirror perfectly)
          if (two && Math.abs(deg) < 20) {
            this.vectors.push(Float32Array.from(canonical(tilt(c, deg, 'first'))))
            this.labels.push(s.id)
          }
        }
      }
    }
    this.vectors.push(...originals)
    this.labels.push(...originalLabels)
    this.gates = this.calibrate(originals)
  }

  get size() {
    return this.vectors.length
  }

  get signCount() {
    return new Set(this.labels).size
  }

  private static dist(a: ArrayLike<number>, b: Float32Array) {
    let sum = 0
    for (let i = 0; i < b.length; i++) {
      const d = a[i] - b[i]
      sum += d * d
    }
    return Math.sqrt(sum)
  }

  /**
   * Reject frames far from every sample: 3x the typical distance between a photo and its
   * nearest other photo. Two-hand signs have twice the numbers, so they get their own limit.
   */
  private calibrate(vs: Float32Array[]): [number, number] {
    const gate = (group: Float32Array[], floor: number) => {
      const n = group.length
      if (n < 20) return Infinity
      const step = Math.max(1, Math.floor(n / 150))
      const nearest: number[] = []
      for (let i = 0; i < n; i += step) {
        let best = Infinity
        for (let j = 0; j < n; j++) {
          // skip the photos right next to this one: they're near-duplicates
          if (Math.abs(i - j) <= 3) continue
          const d = SignClassifier.dist(group[i], group[j])
          if (d < best) best = d
        }
        if (best < Infinity) nearest.push(best)
      }
      nearest.sort((a, b) => a - b)
      const median = nearest[Math.floor(nearest.length / 2)] ?? 1
      return Math.max(3 * median, floor)
    }
    return [gate(vs.filter((v) => !twoHands(v)), 1.8), gate(vs.filter(twoHands), 3.0)]
  }

  get maxDistance() {
    return this.gates
  }

  predict(v: number[]): Prediction {
    const n = this.vectors.length
    if (!n) return EMPTY
    const k = Math.min(this.k, n)
    const best: { d: number; i: number }[] = []
    for (let i = 0; i < n; i++) {
      const d = SignClassifier.dist(v, this.vectors[i])
      if (best.length < k || d < best[best.length - 1].d) {
        best.push({ d, i })
        best.sort((a, b) => a.d - b.d)
        if (best.length > k) best.pop()
      }
    }
    const gate = this.gates[twoHands(v) ? 1 : 0]
    let stretch = 1
    if (best[0].d > gate) {
      // A bit further than usual (a different person's hands), but every close match agrees:
      // still accept it, with less confidence. Anything further, or mixed, stays "not sure".
      const same = best.every((b) => this.labels[b.i] === this.labels[best[0].i])
      if (!same || best[0].d > gate * SOFT_GATE) return { ...EMPTY, nearest: this.labels[best[0].i] }
      stretch = 1 - ((best[0].d - gate) / (gate * (SOFT_GATE - 1))) * 0.35
    }

    const scores = new Map<string, number>()
    let total = 0
    for (const { d, i } of best) {
      const w = 1 / (d + 0.05)
      total += w
      scores.set(this.labels[i], (scores.get(this.labels[i]) ?? 0) + w)
    }
    let label: string | null = null
    let top = 0
    for (const [l, w] of scores) {
      scores.set(l, w / total)
      if (w > top) {
        top = w
        label = l
      }
    }
    return { label, confidence: (top / total) * stretch, scores }
  }
}
