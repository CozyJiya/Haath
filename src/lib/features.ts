import type { Frame, Pt } from './types'

/*
 * Turns a frame's hand landmarks into a fixed-length vector the classifier can compare.
 * Many ISL signs (most of the alphabet) use both hands, so there is one slot per hand.
 * Each hand is measured from its own wrist and scaled by its palm size, so the vector
 * doesn't change when you move closer to the camera or to another spot in the frame.
 *
 * MediaPipe gives x as a fraction of the image width and y of its height. Multiplying x
 * (and z, which uses the same scale as x) by width/height puts both on one scale, so a
 * square dataset photo and a 16:9 webcam frame describe the same hand the same way.
 */

const HAND_DIMS = 21 * 3
export const FEATURE_LENGTH = 2 * (HAND_DIMS + 1) + 2

const Z_WEIGHT = 0.5 // MediaPipe depth is noisy: count it half
const PRESENCE_WEIGHT = 3 // a missing hand should look very different from a present one
const BETWEEN_WEIGHT = 0.5

const flat = (p: Pt, a: number): Pt => [p[0] * a, p[1], p[2] * a]
const palmSize = (h: Pt[]) => Math.hypot(h[0][0] - h[9][0], h[0][1] - h[9][1]) || 1e-6

function handVector(hand: Pt[] | undefined, out: number[]) {
  if (!hand) {
    for (let i = 0; i < HAND_DIMS; i++) out.push(0)
    out.push(0)
    return
  }
  const [wx, wy, wz] = hand[0]
  const s = palmSize(hand)
  for (const [x, y, z] of hand) out.push((x - wx) / s, (y - wy) / s, ((z - wz) / s) * Z_WEIGHT)
  out.push(PRESENCE_WEIGHT)
}

export function hasHands(f: Frame) {
  return Boolean(f.left || f.right)
}

/**
 * Put the hands in their slots by where they are on screen, not by the tracker's left/right
 * guess: when hands touch or cross (A, M, N…) that guess often swaps, which made those letters
 * unrecognisable. Two hands: the one further left in the image goes first. One hand: first slot.
 */
function bySide(f: Frame): Frame {
  const hands = [f.left, f.right].filter(Boolean) as Pt[][]
  if (hands.length === 2) {
    const [a, b] = hands[0][0][0] <= hands[1][0][0] ? hands : [hands[1], hands[0]]
    return { ...f, left: a, right: b }
  }
  return { ...f, left: hands[0], right: undefined }
}

const SLOT = HAND_DIMS + 1

/** Re-order a feature vector saved before hands were slotted by position (same rule as bySide). */
export function canonical(v: number[]): number[] {
  const first = v[SLOT - 1] > 0
  const second = v[2 * SLOT - 1] > 0
  if (first && second && v[2 * SLOT] < 0)
    return [...v.slice(SLOT, 2 * SLOT), ...v.slice(0, SLOT), -v[2 * SLOT], -v[2 * SLOT + 1]]
  if (!first && second) return [...v.slice(SLOT, 2 * SLOT), ...v.slice(0, SLOT), 0, 0]
  return v
}

/** Handshape features for one frame (letters, numbers). */
export function toFeatures(f: Frame): number[] {
  return rawFeatures(bySide(f))
}

/** Features with the hands left in the slots they're already in (moving signs place them). */
export function rawFeatures(f: Frame): number[] {
  const a = f.aspect ?? 1
  const left = f.left?.map((p) => flat(p, a))
  const right = f.right?.map((p) => flat(p, a))
  const v: number[] = []
  handVector(left, v)
  handVector(right, v)
  if (left && right) {
    const s = (palmSize(left) + palmSize(right)) / 2
    v.push(((right[0][0] - left[0][0]) / s) * BETWEEN_WEIGHT, ((right[0][1] - left[0][1]) / s) * BETWEEN_WEIGHT)
  } else {
    v.push(0, 0)
  }
  return v
}

/** The same frame seen in a mirror: left and right hands swap. Used to make dataset photos
 *  work whichever hand the signer used and whether or not the photo was mirrored. */
export function mirrorFrame(f: Frame): Frame {
  const flip = (h?: Pt[]) => h?.map(([x, y, z]) => [1 - x, y, -z] as Pt)
  return { ...f, left: flip(f.right), right: flip(f.left) }
}

export const round = (n: number) => Math.round(n * 1e4) / 1e4
