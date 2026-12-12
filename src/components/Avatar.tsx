import type { Frame, Pt } from '../lib/types'
import { HandShape, type V } from './hand'

/**
 * A signing avatar for signs learned from a single photo. The photo only has the handshape,
 * so the avatar supplies the rest: a body with a face, arms that reach from the shoulders
 * (two-bone IK, so the elbows bend naturally), and motion. The arms rise from the sides,
 * the fingers bend joint by joint into the shape, it holds, then lowers again.
 * Shown mirrored, so the learner can copy it like a mirror.
 */

// ---- Body layout (SVG units) ---------------------------------------------------------
export const AVATAR_VIEWBOX = '20 0 360 400'
export const SHOULDER_L: V = [130, 180]
export const SHOULDER_R: V = [270, 180]
const UPPER_ARM = 86
const FOREARM = 80
const PALM_LEN = 44 // wrist → middle knuckle, drawn a little large so handshapes read clearly
const REST_L: V = [118, 338]
const REST_R: V = [282, 338]

// ---- Timing ------------------------------------------------------------------------------
export const AVATAR_LOOP_MS = 4400
const smooth = (x: number) => x * x * x * (x * (x * 6 - 15) + 10) // smootherstep: no jerk at either end
const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
/** 0 = arms resting, 1 = signing. Rest, rise, hold, lower. */
function armProgress(t: number) {
  if (t < 450) return 0
  if (t < 1600) return smooth((t - 450) / 1150)
  if (t < 3500) return 1
  return 1 - smooth(clamp01((t - 3500) / 900))
}

// ---- Hands as joint angles ----------------------------------------------------------------
// Each hand is stored as wrist position + hand direction + the bend at every joint. Blending
// bends (not positions) keeps finger bones the same length, so fingers curl instead of squashing.
export const PARENT = [-1, 0, 1, 2, 3, 0, 5, 6, 7, 0, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19]
export interface HandPose {
  wrist: V
  rot: number
  bend: number[]
  len: number[]
}
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const angle = (a: V, b: V) => Math.atan2(b[1] - a[1], b[0] - a[0])
const lerp = (a: number, b: number, k: number) => a + (b - a) * k

export function toPose(p: V[]): HandPose {
  const rot = angle(p[0], p[9])
  const abs: number[] = [rot]
  const bend = [0]
  const len = [0]
  for (let c = 1; c < 21; c++) {
    abs[c] = angle(p[PARENT[c]], p[c])
    bend[c] = wrap(abs[c] - (PARENT[c] === 0 ? rot : abs[PARENT[c]]))
    len[c] = Math.hypot(p[c][0] - p[PARENT[c]][0], p[c][1] - p[PARENT[c]][1])
  }
  return { wrist: p[0], rot, bend, len }
}

export function fromPose(h: HandPose): V[] {
  const out: V[] = [h.wrist]
  const abs: number[] = [h.rot]
  for (let c = 1; c < 21; c++) {
    const parent = PARENT[c]
    abs[c] = (parent === 0 ? h.rot : abs[parent]) + h.bend[c]
    out[c] = [out[parent][0] + h.len[c] * Math.cos(abs[c]), out[parent][1] + h.len[c] * Math.sin(abs[c])]
  }
  return out
}

// A relaxed, slightly curled hand pointing along its direction. Bends are mirrored per side
// so the thumb faces the body.
const RELAX_BEND = [0, -0.8, 0.2, 0.15, 0.1, -0.2, 0.12, 0.12, 0.08, 0, 0.12, 0.12, 0.08, 0.18, 0.12, 0.12, 0.08, 0.36, 0.12, 0.12, 0.08]
export const RELAX_LEN = [0, 0.3, 0.3, 0.25, 0.22, 0.94, 0.4, 0.25, 0.2, 1, 0.45, 0.28, 0.22, 0.94, 0.42, 0.26, 0.2, 0.86, 0.32, 0.2, 0.18]
function relaxedHand(wrist: V, side: 1 | -1): HandPose {
  return { wrist, rot: Math.PI / 2, bend: RELAX_BEND.map((b) => b * side), len: RELAX_LEN.map((l) => l * PALM_LEN) }
}

function blendHand(a: HandPose, b: HandPose, kArm: number, kFingers: number, outward: number): HandPose {
  // The wrist travels on a gentle outward arc rather than a straight line
  const arc = Math.sin(Math.PI * kArm) * 14 * outward
  return {
    wrist: [lerp(a.wrist[0], b.wrist[0], kArm) + arc, lerp(a.wrist[1], b.wrist[1], kArm)],
    rot: a.rot + wrap(b.rot - a.rot) * kArm,
    bend: a.bend.map((x, i) => x + wrap(b.bend[i] - x) * kFingers),
    len: a.len.map((x, i) => lerp(x, b.len[i], kFingers)),
  }
}

/**
 * Where the elbow goes. With the arm stretched (resting at the sides) it's a two-bone IK
 * solve. With the hands up at the chest, a real forearm points toward the viewer and looks
 * short from the front, so the elbow hangs down by the body and the forearm is drawn
 * foreshortened. The two are blended by how far the wrist is from the shoulder.
 */
function elbow(shoulder: V, wrist: V, outward: 1 | -1): V {
  const dx = wrist[0] - shoulder[0]
  const dy = wrist[1] - shoulder[1]
  const d = Math.hypot(dx, dy) || 1
  const total = UPPER_ARM + FOREARM
  // IK solve
  const reach = Math.min(Math.max(d, Math.abs(UPPER_ARM - FOREARM) + 1), total - 0.5)
  const a = (UPPER_ARM ** 2 - FOREARM ** 2 + reach ** 2) / (2 * reach)
  const h = Math.sqrt(Math.max(0, UPPER_ARM ** 2 - a ** 2))
  const ux = dx / d
  const uy = dy / d
  const bx = shoulder[0] + ux * a
  const by = shoulder[1] + uy * a
  const c1: V = [bx - uy * h, by + ux * h]
  const c2: V = [bx + uy * h, by - ux * h]
  const score = (c: V) => c[0] * outward * 0.35 + c[1]
  const ik = score(c1) >= score(c2) ? c1 : c2
  // Hanging elbow: mostly straight down, leaning a little toward the hand
  const down = Math.PI / 2 - outward * 0.32
  const dir = down + wrap(Math.atan2(dy, dx) - down) * 0.3
  const hang: V = [shoulder[0] + Math.cos(dir) * UPPER_ARM, shoulder[1] + Math.sin(dir) * UPPER_ARM]
  const w = clamp01((d - total * 0.62) / (total * 0.3))
  return [lerp(hang[0], ik[0], w), lerp(hang[1], ik[1], w)]
}

// ---- Placing the photo's hands in front of the body ----------------------------------------
export interface AvatarSign {
  left?: HandPose // the hand on the viewer's left, held by the left-hand shoulder
  right?: HandPose
}

/** Map the photo's hands to signing space at chest height, scaled to the body. */
export function prepareSign(frame: Frame, aspect: number): AvatarSign {
  const flat = (p: Pt): V => [(1 - p[0]) * aspect, p[1]] // mirrored
  const hands = ([frame.left, frame.right].filter(Boolean) as Pt[][]).map((h) => h.map(flat))
  if (!hands.length) return {}
  const palms = hands.map((h) => Math.hypot(h[9][0] - h[0][0], h[9][1] - h[0][1]))
  const s = PALM_LEN / Math.max(...palms, 1e-3)
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const h of hands)
    for (const [x, y] of h) {
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
    }
  const target: V = hands.length === 2 ? [200, 262] : [228, 258]
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const placed = hands.map((h) => toPose(h.map(([x, y]) => [(x - cx) * s + target[0], (y - cy) * s + target[1]] as V)))
  placed.sort((a, b) => a.wrist[0] - b.wrist[0])
  if (placed.length === 2) return { left: placed[0], right: placed[1] }
  return placed[0].wrist[0] < 200 - 20 ? { left: placed[0] } : { right: placed[0] }
}

// ---- Drawing -------------------------------------------------------------------------------
export function AvatarFrame({ sign, time, final }: { sign: AvatarSign; time: number; final?: boolean }) {
  const k = final ? 1 : armProgress(time)
  const kf = clamp01((k - 0.2) / 0.8) // fingers form a moment after the arm starts moving
  const breath = Math.sin((time / 3600) * Math.PI * 2) * 1.3
  const sL: V = [SHOULDER_L[0], SHOULDER_L[1] + breath]
  const sR: V = [SHOULDER_R[0], SHOULDER_R[1] + breath]

  const arm = (target: HandPose | undefined, shoulder: V, rest: V, side: 1 | -1) => {
    const relaxed = relaxedHand(rest, side)
    const hand = target ? blendHand(relaxed, target, k, kf, -side) : relaxed
    const pts = fromPose(hand)
    return { pts, elbow: elbow(shoulder, pts[0], side === 1 ? -1 : 1), shoulder }
  }
  const L = arm(sign.left, sL, REST_L, 1)
  const R = arm(sign.right, sR, REST_R, -1)
  const line = (a: V, b: V) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`

  return (
    <g strokeLinecap="round" strokeLinejoin="round" fill="none">
      <AvatarBody time={time} />
      {/* Arms, then hands on top */}
      {[L, R].map((a, i) => (
        <path key={i} d={`${line(a.shoulder, a.elbow)}${line(a.elbow, a.pts[0])}`} stroke="var(--figure-body)" strokeWidth={5} />
      ))}
      {[L, R].map((a, i) => (
        <HandShape key={i} pts={a.pts} width={3.4} />
      ))}
    </g>
  )
}



/** Head, face, neck, shoulders and torso, breathing gently. Arms and hands are drawn on top. */
/** A doodle cat: a wide, squishy head with thick simple lines, cool sunglasses and an ω mouth. */
function Head({ y }: { y: number }) {
  // Same colour and line weight as the body, so it reads as one stick figure
  const ink = 'var(--figure-body)'
  return (
    // Drawn big (1.4x) for a cute look, scaled around the chin so it stays on the neck
    <g transform={`translate(0 ${y}) translate(200 141) scale(1.4) translate(-200 -141)`} strokeLinecap="round" strokeLinejoin="round">
      {/* Head and little ears in one wobbly outline */}
      <path
        d="M160 118C155 101 159 85 168 76L170 57L187 70C196 66.5 205 66.5 214 70L231 57L233 76C241 85 245 101 240 118C236 134 220 141 200 141C180 141 164 134 160 118Z"
        fill="none"
        stroke={ink}
        strokeWidth={3.57}
      />
      {/* Forehead stripes */}
      <path d="M194 76v7M200 74.5v8M206 76v7" stroke={ink} strokeWidth={1.86} opacity={0.5} />
      {/* Sunglasses */}
      <g fill={ink} stroke={ink} strokeWidth={1.79}>
        <path d="M171 96H195V103C195 108 191.5 111 186 111H180C174.5 111 171 108 171 103Z" />
        <path d="M205 96H229V103C229 108 225.5 111 220 111H214C208.5 111 205 108 205 103Z" />
        <path d="M195 98.5H205M171 97L163 94M229 97L237 94" fill="none" />
      </g>
      <path d="M176 100l3-3M181 101l4-4M210 100l3-3M215 101l4-4" stroke="var(--surface)" strokeWidth={1.43} />
      {/* ω mouth and short whiskers */}
      <path d="M193 119q3.5 5 7 0q3.5 5 7 0" fill="none" stroke={ink} strokeWidth={2.0} />
      <path d="M160 108H149M161 116L150 118M240 108H251M239 116L250 118" stroke={ink} strokeWidth={1.86} />
    </g>
  )
}

export function AvatarBody({ time }: { time: number }) {
  const breath = Math.sin((time / 3600) * Math.PI * 2) * 1.3
  const sL: V = [SHOULDER_L[0], SHOULDER_L[1] + breath]
  const sR: V = [SHOULDER_R[0], SHOULDER_R[1] + breath]
  const head = { cx: 200, cy: 98 + breath * 0.6 }
  const hipL: V = [164, 400]
  const hipR: V = [236, 400]
  const line = (a: V, b: V) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`
  return (
    <g strokeLinecap="round" strokeLinejoin="round" fill="none">
      {/* Neck and shoulders, then a slimmer torso drawn lighter so the arms stand out */}
      <path d={`${line([200, head.cy + 43], [200, sL[1]])}${line(sL, sR)}`} stroke="var(--figure-body)" strokeWidth={5} />
      <path
        d={`${line([sL[0] + 14, sL[1] + 2], hipL)}${line([sR[0] - 14, sR[1] + 2], hipR)}`}
        stroke="var(--figure-body)"
        strokeOpacity={0.45}
        strokeWidth={4}
      />
      <Head y={head.cy - 98} />
    </g>
  )
}
