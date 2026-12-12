import { mirrorFrame, rawFeatures, round } from './features'
import type { Frame, Pt } from './types'

/*
 * Moving signs ("thank you", "good night") can't be told apart from one frame: the meaning is
 * in how the hands move and where they are on the body. So a whole sign is turned into one
 * vector: the part where hands are visible is stretched or squeezed to STEPS moments, and at
 * each moment we take the handshape features plus where each wrist is relative to the body.
 * Signs are then matched by nearest neighbours over these vectors, like the letters are.
 */

export const STEPS = 12
const BODY_WEIGHT = 1.5
export const STEP_LENGTH = 130 + 4

/** A wrist this many shoulder widths below the shoulders or lower counts as resting. */
export const RAISED = 1.1

/** Shoulder width in image-height units (aspect-corrected), or 0 without a body. */
export function shoulderWidth(f: Frame): number {
  const p = f.pose
  if (!p || !p[11] || !p[12]) return 0
  return Math.hypot((p[11][0] - p[12][0]) * (f.aspect ?? 1), p[11][1] - p[12][1])
}

/** True when at least one hand is up in signing space (or visible at all, without a body). */
export function handsRaised(f: Frame): boolean {
  const s = slotHands(f)
  return Boolean(s.left || s.right)
}

/** Wrist positions relative to the shoulders, in shoulder widths (0 when unknown). */
function bodyPosition(f: Frame): number[] {
  const p = f.pose
  const a = f.aspect ?? 1
  if (!p || !p[11] || !p[12]) return [0, 0, 0, 0]
  const cx = ((p[11][0] + p[12][0]) / 2) * a
  const cy = (p[11][1] + p[12][1]) / 2
  const w = Math.hypot((p[11][0] - p[12][0]) * a, p[11][1] - p[12][1]) || 1
  const rel = (h?: Pt[]) => (h ? [((h[0][0] * a - cx) / w) * BODY_WEIGHT, ((h[0][1] - cy) / w) * BODY_WEIGHT] : [0, 0])
  return [...rel(f.left), ...rel(f.right)]
}

/** Mirror a whole frame, body included, so a left-handed version of each sign is learned too. */
export function mirrorFull(f: Frame): Frame {
  return { ...mirrorFrame(f), pose: f.pose?.map(([x, y, z]) => [1 - x, y, -z] as Pt) }
}

/**
 * The tracker's left/right labels flicker from frame to frame, which scrambles a moving sign.
 * Put hands in slots by where they are instead: the one on the image's left goes first. With
 * one hand, its side of the body decides.
 */
export function slotHands(f: Frame): Frame {
  const p = f.pose
  const body = p && p[11] && p[12]
  // A hand resting low (in the lap, at the side) isn't part of the sign: drop it. On a webcam
  // it's usually out of view anyway, so this makes dataset videos and live video match.
  const raised = (h: Pt[]) => !body || h[0][1] < (p[11][1] + p[12][1]) / 2 + RAISED * shoulderWidth(f)
  const hands = ([f.left, f.right].filter(Boolean) as Pt[][]).filter(raised)
  if (!hands.length) return { ...f, left: undefined, right: undefined }
  const centre = body ? (p[11][0] + p[12][0]) / 2 : 0.5
  if (hands.length === 2) {
    const [a, b] = hands[0][0][0] <= hands[1][0][0] ? hands : [hands[1], hands[0]]
    return { ...f, left: a, right: b }
  }
  return hands[0][0][0] < centre ? { ...f, left: hands[0], right: undefined } : { ...f, left: undefined, right: hands[0] }
}

/** The stretch of a recording where at least one hand is visible. */
export function activePart(frames: Frame[]): Frame[] {
  const has = (f: Frame) => Boolean(f.left || f.right)
  const first = frames.findIndex(has)
  if (first < 0) return []
  let last = frames.length - 1
  while (!has(frames[last])) last--
  return frames.slice(first, last + 1)
}

/** One vector for a whole sign, or null if the hands were hardly seen. */
export function toSequence(frames: Frame[]): number[] | null {
  const part = activePart(frames.map(slotHands))
  const withHands = part.filter((f) => f.left || f.right)
  if (withHands.length < 4) return null
  const out: number[] = []
  for (let s = 0; s < STEPS; s++) {
    const target = (s / (STEPS - 1)) * (part.length - 1)
    // Nearest frame to this moment that has a hand in it
    let best = withHands[0]
    let bestGap = Infinity
    for (let i = 0; i < part.length; i++) {
      if (!(part[i].left || part[i].right)) continue
      const gap = Math.abs(i - target)
      if (gap < bestGap) {
        bestGap = gap
        best = part[i]
      }
    }
    out.push(...rawFeatures(best), ...bodyPosition(best))
  }
  return out.map(round)
}

export interface SequencePrediction {
  label: string | null
  confidence: number
  distance: number
}

/** Nearest neighbours over whole-sign vectors. */
export class SequenceClassifier {
  private vectors: Float32Array[] = []
  private labels: string[] = []
  maxDistance = Infinity
  readonly k = 3

  constructor(signs: Iterable<{ id: string; sequences?: number[][] }>) {
    for (const s of signs)
      for (const v of s.sequences ?? []) {
        this.vectors.push(Float32Array.from(v))
        this.labels.push(s.id)
      }
    this.maxDistance = this.calibrate()
  }

  get size() {
    return this.vectors.length
  }

  private static dist(a: ArrayLike<number>, b: Float32Array) {
    let sum = 0
    for (let i = 0; i < b.length; i++) {
      const d = a[i] - b[i]
      sum += d * d
    }
    return Math.sqrt(sum)
  }

  /** Reject a sign further than 2.5x the usual distance between two takes of the same sign. */
  private calibrate() {
    const near: number[] = []
    for (let i = 0; i < this.vectors.length; i++) {
      let best = Infinity
      for (let j = 0; j < this.vectors.length; j++) {
        if (i === j || this.labels[i] !== this.labels[j]) continue
        best = Math.min(best, SequenceClassifier.dist(this.vectors[i], this.vectors[j]))
      }
      if (Number.isFinite(best)) near.push(best)
    }
    if (near.length < 4) return Infinity
    near.sort((a, b) => a - b)
    return near[Math.floor(near.length / 2)] * 2.5
  }

  predict(v: ArrayLike<number>): SequencePrediction {
    if (!this.vectors.length) return { label: null, confidence: 0, distance: Infinity }
    const all = this.vectors.map((u, i) => ({ d: SequenceClassifier.dist(v, u), label: this.labels[i] }))
    all.sort((a, b) => a.d - b.d)
    const top = all.slice(0, this.k)
    const votes = new Map<string, number>()
    let total = 0
    for (const n of top) {
      const w = 1 / (n.d + 0.05)
      votes.set(n.label, (votes.get(n.label) ?? 0) + w)
      total += w
    }
    let label = top[0].label
    for (const [l, w] of votes) if (w > (votes.get(label) ?? 0)) label = l
    const confidence = (votes.get(label) ?? 0) / total
    if (all[0].d > this.maxDistance) return { label: null, confidence, distance: all[0].d }
    return { label, confidence, distance: all[0].d }
  }
}
