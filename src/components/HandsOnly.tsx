import type { Frame, Pt } from '../lib/types'
import { PARENT, RELAX_LEN, fromPose, toPose, wrap, type HandPose } from './Avatar'
import { FINGERS, HandShape, type V } from './hand'

/*
 * Letters and numbers are handshapes, learned from single photos. They're shown as just the
 * hands, large, moving like a person's: they start relaxed and a little lower, glide into
 * place while the fingers close one after another (thumb first, little finger last), hold
 * with a slight natural sway, then relax again. Fingers bend at their joints, so bones never
 * stretch. Mirrored, so the learner can copy it like a mirror.
 */

const PALM = 100 // palm length (wrist → middle knuckle) in SVG units
export const HANDS_LOOP_MS = 3400

const smooth = (x: number) => {
  const c = Math.min(1, Math.max(0, x))
  return c * c * c * (c * (c * 6 - 15) + 10)
}
const lerp = (a: number, b: number, k: number) => a + (b - a) * k

// Which finger each joint belongs to, and how late that finger starts moving
const FINGER_OF = Array.from({ length: 21 }, (_, j) => FINGERS.findIndex((f) => (f.chain as readonly number[]).includes(j)))
const STAGGER = [0, 0.05, 0.09, 0.13, 0.17]

interface HandAnim {
  sign: HandPose
  start: HandPose
  phase: number // so the two hands don't sway in perfect sync
}
export interface HandsSign {
  hands: HandAnim[]
  box: { x: number; y: number; w: number; h: number }
}

/** The same hand, relaxed: fingers loosely open, tilted outward, a little lower. */
function relaxed(sign: HandPose, side: number): HandPose {
  const palm = sign.len[9] || PALM
  return {
    wrist: [sign.wrist[0] + side * palm * 0.4, sign.wrist[1] + palm * 0.6],
    rot: sign.rot + (side || 1) * 0.22,
    // Keep the palm's own shape; let the finger joints mostly straighten (thumb a bit less)
    bend: sign.bend.map((b, c) => (PARENT[c] === 0 ? b * 0.9 : FINGER_OF[c] === 0 ? b * 0.4 : b * 0.15 + 0.08 * Math.sign(b))),
    // A finger seen end-on in the photo looks short; open, it shows its real length
    len: sign.len.map((l, c) => (PARENT[c] === 0 ? l : Math.max(l, RELAX_LEN[c] * palm))),
  }
}

export function prepareHands(frame: Frame, aspect: number): HandsSign | null {
  const flat = (p: Pt): V => [(1 - p[0]) * aspect, p[1]]
  const raw = ([frame.left, frame.right].filter(Boolean) as Pt[][]).map((h) => h.map(flat))
  if (!raw.length) return null
  const d = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1])
  // Palm size, robust to a palm seen edge-on
  const palm = Math.max(...raw.map((h) => Math.max(d(h[0], h[9]), d(h[0], h[5]), d(h[5], h[17]) * 1.25)))
  const s = PALM / (palm || 1)
  const scaled = raw.map((h) => h.map(([x, y]) => [x * s, y * s] as V))
  const cx = scaled.reduce((a, h) => a + h[0][0], 0) / scaled.length
  const hands = scaled.map((pts, i) => {
    const sign = toPose(pts)
    const side = scaled.length > 1 ? Math.sign(pts[0][0] - cx) || (i ? 1 : -1) : 0
    return { sign, start: relaxed(sign, side), phase: i * 1.7 }
  })
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const h of hands)
    for (const p of [...fromPose(h.sign), ...fromPose(h.start)]) {
      minX = Math.min(minX, p[0])
      maxX = Math.max(maxX, p[0])
      minY = Math.min(minY, p[1])
      maxY = Math.max(maxY, p[1])
    }
  const pad = PALM * 0.28
  const w = maxX - minX + pad * 2
  const h = maxY - minY + pad * 2
  const size = Math.max(w, h * 1.15) // keep a pleasant, roughly square frame
  return {
    hands,
    box: { x: (minX + maxX) / 2 - size / 2, y: (minY + maxY) / 2 - (size / 1.15) / 2, w: size, h: size / 1.15 },
  }
}

/** Overall progress (0 relaxed → 1 signing) and the time inside the current movement. */
function timeline(t: number): { k: number; u: number; closing: boolean } {
  // rest 0.2 s → into the sign 0.75 s → hold 1.55 s → relax 0.65 s → rest
  if (t < 200) return { k: 0, u: 0, closing: true }
  if (t < 950) return { k: smooth((t - 200) / 750), u: (t - 200) / 750, closing: true }
  if (t < 2500) return { k: 1, u: 1, closing: true }
  const u = Math.min(1, (t - 2500) / 650)
  return { k: 1 - smooth(u), u, closing: false }
}

function poseAt(a: HandAnim, t: number, final: boolean): HandPose {
  const { k, u, closing } = final ? { k: 1, u: 1, closing: true } : timeline(t)
  const { sign, start } = a
  // Fingers close one after another once the hand is on its way, and open in reverse order
  const fingerK = (c: number) => {
    if (final) return 1
    const f = FINGER_OF[c]
    const delay = f < 0 ? 0 : closing ? STAGGER[f] : STAGGER[4 - f]
    const v = smooth((u - 0.12 - delay) / 0.62)
    return closing ? v : 1 - v
  }
  // Real hands are never perfectly still: a slow, slight sway. Whole cycles per loop, so the
  // loop restarts without a jump.
  const sway = final ? 0 : 1
  const sx = Math.sin((t / (HANDS_LOOP_MS / 2)) * Math.PI * 2 + a.phase) * 2.2 * sway
  const sy = Math.sin((t / HANDS_LOOP_MS) * Math.PI * 2 + a.phase) * 1.8 * sway
  const sr = Math.sin((t / (HANDS_LOOP_MS / 3)) * Math.PI * 2 + a.phase) * 0.018 * sway
  return {
    wrist: [lerp(start.wrist[0], sign.wrist[0], k) + sx, lerp(start.wrist[1], sign.wrist[1], k) + sy],
    rot: start.rot + wrap(sign.rot - start.rot) * k + sr,
    bend: start.bend.map((b, c) => b + wrap(sign.bend[c] - b) * fingerK(c)),
    len: start.len.map((l, c) => lerp(l, sign.len[c], fingerK(c))),
  }
}

export function HandsFrame({ sign, time, final }: { sign: HandsSign; time: number; final?: boolean }) {
  return (
    <g strokeLinecap="round" strokeLinejoin="round" fill="none">
      {sign.hands.map((h, i) => {
        const pose = poseAt(h, time, Boolean(final))
        const pts = fromPose(pose)
        // A faint forearm behind the wrist, so the hand isn't floating
        const back = pose.rot + Math.PI
        const arm: V = [pts[0][0] + Math.cos(back) * PALM * 1.3, pts[0][1] + Math.sin(back) * PALM * 1.3]
        return (
          <g key={i}>
            <path
              d={`M${pts[0][0]} ${pts[0][1]}L${arm[0]} ${arm[1]}`}
              stroke="var(--figure-body)"
              strokeOpacity={0.16}
              strokeWidth={PALM * 0.34}
            />
            <HandShape pts={pts} width={PALM * 0.075} flesh />
          </g>
        )
      })}
    </g>
  )
}

export const handsViewBox = (s: HandsSign) => `${s.box.x} ${s.box.y} ${s.box.w} ${s.box.h}`
