import type { Frame, Pt } from '../lib/types'
import { AvatarBody, SHOULDER_L, SHOULDER_R } from './Avatar'
import { HandShape, type V } from './hand'

/*
 * Plays a real recorded sign (a dataset video or a webcam take, with body tracking) on the
 * avatar. Each frame is mapped onto the avatar's body using the signer's shoulders, so the
 * arms, elbows and hands move exactly as the signer's did and land in the same place on the
 * body. Frames are smoothed and blended in between, so playback is fluid at any frame rate.
 */

interface Side {
  elbow: V
  wrist: V
  hand: V[] | null
}
interface Step {
  t: number
  L: Side
  R: Side
}
export interface Motion {
  steps: Step[]
  duration: number
}

const AV_CENTRE: V = [(SHOULDER_L[0] + SHOULDER_R[0]) / 2, SHOULDER_L[1]]
const AV_WIDTH = SHOULDER_R[0] - SHOULDER_L[0]
const HAND_ZOOM = 1.2 // hands drawn a touch larger than life so the handshape reads clearly

export function prepareMotion(frames: Frame[]): Motion | null {
  const withBody = frames.filter((f) => f.pose?.[11] && f.pose[12] && f.pose[13] && f.pose[14] && f.pose[15] && f.pose[16])
  if (withBody.length < frames.length * 0.6 || withBody.length < 4) return null
  const raw: Step[] = []
  let last: Step | null = null
  for (const f of frames) {
    if (!f.pose?.[11] || !f.pose[12]) {
      if (last) raw.push({ ...last, t: f.t })
      continue
    }
    const a = f.aspect ?? 1
    const p = f.pose
    // Mirrored so the learner copies like a mirror; the signer's left side shows on the left
    const flat = (q: Pt): V => [(1 - q[0]) * a, q[1]]
    const sl = flat(p[11])
    const sr = flat(p[12])
    const c: V = [(sl[0] + sr[0]) / 2, (sl[1] + sr[1]) / 2]
    const s = AV_WIDTH / (Math.hypot(sl[0] - sr[0], sl[1] - sr[1]) || 1)
    const map = (q: Pt): V => {
      const [x, y] = flat(q)
      return [(x - c[0]) * s + AV_CENTRE[0], (y - c[1]) * s + AV_CENTRE[1]]
    }
    // Give each tracked hand to the arm whose wrist it is closest to
    const hands = [f.left, f.right].filter(Boolean) as Pt[][]
    const side = (elbowI: number, wristI: number): Side => {
      const poseWrist = map(p[wristI])
      let hand: V[] | null = null
      let best = AV_WIDTH * 0.45
      for (const h of hands) {
        const w = map(h[0])
        const d = Math.hypot(w[0] - poseWrist[0], w[1] - poseWrist[1])
        if (d < best) {
          best = d
          const pts = h.map(map)
          hand = pts.map(([x, y]) => [pts[0][0] + (x - pts[0][0]) * HAND_ZOOM, pts[0][1] + (y - pts[0][1]) * HAND_ZOOM] as V)
        }
      }
      return { elbow: map(p[elbowI]), wrist: hand ? hand[0] : poseWrist, hand }
    }
    last = { t: f.t, L: side(13, 15), R: side(14, 16) }
    raw.push(last)
  }
  if (raw.length < 2) return null
  fillHandGaps(raw, 'L')
  fillHandGaps(raw, 'R')
  const steps = raw.map((_, i) => smoothStep(raw, i))
  return { steps, duration: steps[steps.length - 1].t }
}

/**
 * Tracking often loses a hand for a few frames while it moves fast (motion blur). Fill the gap
 * by blending the handshape seen before into the one seen after, placed at the arm's wrist,
 * so the hand changes shape smoothly instead of holding one shape and then snapping.
 */
function fillHandGaps(steps: Step[], key: 'L' | 'R', maxGap = 8) {
  const seen = steps.map((s, i) => (s[key].hand ? i : -1)).filter((i) => i >= 0)
  if (!seen.length) return
  const relative = (h: V[]) => h.map(([x, y]) => [x - h[0][0], y - h[0][1]] as V)
  for (let i = 0; i < steps.length; i++) {
    if (steps[i][key].hand) continue
    const before = [...seen].reverse().find((j) => j < i)
    const after = seen.find((j) => j > i)
    if ((before === undefined || i - before > maxGap) && (after === undefined || after - i > maxGap)) continue
    let shape: V[]
    if (before !== undefined && after !== undefined) {
      const k = (i - before) / (after - before)
      const a = relative(steps[before][key].hand!)
      const b = relative(steps[after][key].hand!)
      shape = a.map((p, j) => lerpV(p, b[j], k))
    } else {
      shape = relative(steps[(before ?? after)!][key].hand!)
    }
    const w = steps[i][key].wrist
    steps[i] = { ...steps[i], [key]: { ...steps[i][key], hand: shape.map(([x, y]) => [x + w[0], y + w[1]] as V) } }
  }
}

const avg = (vs: V[]): V => [vs.reduce((a, v) => a + v[0], 0) / vs.length, vs.reduce((a, v) => a + v[1], 0) / vs.length]

/** Average each point with its neighbours in time (1-2-1), which removes tracking jitter. */
function smoothStep(steps: Step[], i: number): Step {
  const near = [steps[i - 1], steps[i], steps[i], steps[i + 1]].filter(Boolean)
  const side = (key: 'L' | 'R'): Side => {
    const sides = near.map((s) => s[key])
    const withHand = sides.filter((s) => s.hand)
    const hand =
      steps[i][key].hand && withHand.length
        ? steps[i][key].hand!.map((_, j) => avg(withHand.map((s) => s.hand![j])))
        : steps[i][key].hand
    return { elbow: avg(sides.map((s) => s.elbow)), wrist: hand ? hand[0] : avg(sides.map((s) => s.wrist)), hand }
  }
  return { t: steps[i].t, L: side('L'), R: side('R') }
}

const lerpV = (a: V, b: V, k: number): V => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]

function sideAt(a: Side, b: Side, k: number): Side {
  const hand = a.hand && b.hand ? a.hand.map((p, j) => lerpV(p, b.hand![j], k)) : k < 0.5 ? a.hand : b.hand
  return { elbow: lerpV(a.elbow, b.elbow, k), wrist: hand ? hand[0] : lerpV(a.wrist, b.wrist, k), hand }
}

/** Hands resting low (in the lap, at the frame's edge) fade out; they fade in as they rise. */
const restFade = (wristY: number) => Math.min(1, Math.max(0, (392 - wristY) / 50))

export function MotionFrame({ motion, time }: { motion: Motion; time: number }) {
  const { steps } = motion
  let i = 0
  while (i + 1 < steps.length && steps[i + 1].t <= time) i++
  const a = steps[i]
  const b = steps[Math.min(i + 1, steps.length - 1)]
  const k = b.t > a.t ? Math.min(1, Math.max(0, (time - a.t) / (b.t - a.t))) : 0
  const L = sideAt(a.L, b.L, k)
  const R = sideAt(a.R, b.R, k)
  const line = (p: V, q: V) => `M${p[0]} ${p[1]}L${q[0]} ${q[1]}`
  return (
    <g strokeLinecap="round" strokeLinejoin="round" fill="none">
      <AvatarBody time={time} />
      {[
        [SHOULDER_L, L],
        [SHOULDER_R, R],
      ].map(([sh, s], n) => (
        <path
          key={n}
          d={`${line(sh as V, (s as Side).elbow)}${line((s as Side).elbow, (s as Side).wrist)}`}
          stroke="var(--figure-body)"
          strokeWidth={5}
        />
      ))}
      {[L, R].map((s, n) =>
        s.hand ? <HandShape key={n} pts={s.hand} width={3.2} opacity={restFade(s.wrist[1])} /> : null,
      )}
    </g>
  )
}
