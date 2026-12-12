import { useEffect, useMemo, useRef, useState } from 'react'
import type { Frame, Pt } from '../lib/types'
import { AVATAR_VIEWBOX } from './Avatar'
import { HANDS_LOOP_MS, HandsFrame, handsViewBox, prepareHands } from './HandsOnly'
import { MotionFrame, prepareMotion } from './AvatarMotion'
import { FINGERS, HandShape } from './hand'

interface Demo {
  aspect: number
  frames: Frame[]
}

interface Props {
  demo?: Demo
  playing?: boolean
  speed?: number
  /** Changing this number restarts the animation from the beginning. */
  restartKey?: number
  label: string
  className?: string
}

const PAUSE_AT_END_MS = 700

/**
 * Plays a sign. A recorded sign (many frames, with body tracking) plays back as a stick
 * figure; a sign learned from a single photo is performed by the avatar, which adds the body,
 * arms and motion. Both are mirrored so the learner can copy them like a mirror.
 */
export function StickFigure({ demo, playing = true, speed = 1, restartKey = 0, label, className }: Props) {
  const still = demo?.frames.length === 1
  // Letters and numbers (one photo): just the hands, animated into the handshape
  const avatarSign = useMemo(() => (demo && still ? prepareHands(demo.frames[0], demo.aspect) : null), [demo, still])
  // A real recording with body tracking plays on the avatar with its true movement
  const motion = useMemo(() => (demo && !still ? prepareMotion(demo.frames) : null), [demo, still])
  const [index, setIndex] = useState(0)
  const [time, setTime] = useState(0)
  const clock = useRef(0)

  useEffect(() => {
    clock.current = 0
    setIndex(0)
    setTime(0)
  }, [demo, restartKey])

  useEffect(() => {
    if (!demo || !playing) return
    if (!avatarSign && demo.frames.length < 2) return
    const frames = demo.frames
    const end = avatarSign ? HANDS_LOOP_MS : motion ? motion.duration + PAUSE_AT_END_MS : frames[frames.length - 1].t + PAUSE_AT_END_MS
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      clock.current += (now - last) * speed
      last = now
      if (clock.current > end) clock.current = 0
      if (avatarSign || motion) {
        setTime(Math.min(clock.current, motion ? motion.duration : Infinity))
      } else {
        let i = 0
        while (i + 1 < frames.length && frames[i + 1].t <= clock.current) i++
        setIndex((prev) => (prev === i ? prev : i))
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [demo, avatarSign, motion, playing, speed])

  const box = useMemo(() => (demo && !avatarSign && !motion ? boundsOf(demo) : null), [demo, avatarSign, motion])

  if (demo && avatarSign) {
    return (
      <svg viewBox={handsViewBox(avatarSign)} role="img" aria-label={label} className={className}>
        {/* Paused: show the finished handshape */}
        <HandsFrame sign={avatarSign} time={time} final={!playing} />
      </svg>
    )
  }
  if (demo && motion) {
    return (
      <svg viewBox={AVATAR_VIEWBOX} role="img" aria-label={label} className={className}>
        <MotionFrame motion={motion} time={time} />
      </svg>
    )
  }
  if (!demo || !box) return <IdleFigure label={label} className={className} />
  const frame = demo.frames[Math.min(index, demo.frames.length - 1)]
  return (
    <svg viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`} role="img" aria-label={label} className={className}>
      <FigureFrame frame={frame} aspect={demo.aspect} unit={box.unit} />
    </svg>
  )
}

/** Small colour key so learners can tell which line is which finger. */
export function FingerKey({ className = '' }: { className?: string }) {
  return (
    <ul className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[13px] font-bold ${className}`} aria-label="Finger colours">
      {FINGERS.map((f) => (
        <li key={f.name} className="flex items-center gap-1.5">
          <span className="size-3 rounded-full" style={{ background: f.color }} aria-hidden />
          {f.name}
        </li>
      ))}
    </ul>
  )
}

// ---- Recorded signs (webcam takes with body tracking) -----------------------------------

/** Mirror x and stretch it by the video's aspect ratio so proportions look right. */
const px = (p: Pt, aspect: number): [number, number] => [(1 - p[0]) * aspect, p[1]]

function boundsOf(demo: Demo) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const add = (p: Pt) => {
    const [x, y] = px(p, demo.aspect)
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  for (const f of demo.frames) {
    f.left?.forEach(add)
    f.right?.forEach(add)
    // Head top, shoulders, elbows and wrists (hips are often out of shot)
    f.pose?.slice(0, 17).forEach(add)
  }
  if (!Number.isFinite(minX)) return null
  if (demo.frames.some((f) => f.pose)) maxY = Math.min(Math.max(maxY, minY + 0.2), 1.05)
  const size = Math.max(maxX - minX, maxY - minY)
  const pad = size * 0.14
  const unit = size / 100
  return { x: minX - pad, y: minY - pad - unit * 14, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 + unit * 14, unit }
}

function FigureFrame({ frame, aspect, unit }: { frame: Frame; aspect: number; unit: number }) {
  const P = (p: Pt) => px(p, aspect)
  const line = (a: [number, number], b: [number, number]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`
  const pose = frame.pose
  const hands = [frame.left, frame.right].filter(Boolean) as Pt[][]
  const parts: string[] = []
  let head: { cx: number; cy: number; r: number; eyes: [number, number][]; mouth: string } | null = null

  if (pose && pose[11] && pose[12]) {
    const ls = P(pose[11])
    const rs = P(pose[12])
    const shoulderW = Math.hypot(ls[0] - rs[0], ls[1] - rs[1])
    const nose = P(pose[0])
    const earW = pose[7] && pose[8] ? Math.hypot(P(pose[7])[0] - P(pose[8])[0], P(pose[7])[1] - P(pose[8])[1]) : 0
    const r = Math.max(earW * 0.7, shoulderW * 0.27)
    head = {
      cx: nose[0],
      cy: nose[1] - r * 0.2,
      r,
      eyes: [P(pose[2]), P(pose[5])],
      mouth: line(P(pose[9]), P(pose[10])),
    }
    const mid: [number, number] = [(ls[0] + rs[0]) / 2, (ls[1] + rs[1]) / 2]
    parts.push(line([mid[0], head.cy + r * 1.15], mid), line(ls, rs))
    // Torso: down to the hips when visible, else a short trunk
    const drop = shoulderW * 1.25
    const lh: [number, number] = pose[23] && pose[23][1] < 1.1 ? P(pose[23]) : [ls[0] - shoulderW * 0.08, ls[1] + drop]
    const rh: [number, number] = pose[24] && pose[24][1] < 1.1 ? P(pose[24]) : [rs[0] + shoulderW * 0.08, rs[1] + drop]
    parts.push(line(ls, lh), line(rs, rh), line(lh, rh))
    // Arms end at the tracked hand's wrist when there is one nearby
    for (const [s, e, w] of [
      [11, 13, 15],
      [12, 14, 16],
    ] as const) {
      if (!pose[e] || !pose[w]) continue
      const elbow = P(pose[e])
      let wrist = P(pose[w])
      for (const h of hands) {
        const hw = P(h[0])
        if (Math.hypot(hw[0] - wrist[0], hw[1] - wrist[1]) < shoulderW * 0.5) wrist = hw
      }
      parts.push(line(P(pose[s]), elbow), line(elbow, wrist))
    }
  }

  return (
    <g strokeLinecap="round" strokeLinejoin="round" fill="none">
      {head && (
        <g stroke="var(--figure-head)" strokeWidth={unit * 1.3}>
          <ellipse cx={head.cx} cy={head.cy} rx={head.r} ry={head.r * 1.2} />
          {head.eyes.map(([x, y], i) => (
            <circle key={i} cx={x} cy={y} r={unit * 0.9} fill="var(--figure-head)" stroke="none" />
          ))}
          <path d={head.mouth} />
        </g>
      )}
      <path d={parts.join('')} stroke="var(--figure-body)" strokeWidth={unit * 2.2} />
      {hands.map((h, i) => (
        <HandShape key={i} pts={h.map(P)} width={unit * 1.7} />
      ))}
    </g>
  )
}

/** Shown when a sign has no recording yet. */
function IdleFigure({ label, className }: { label: string; className?: string }) {
  return (
    <svg viewBox="0 0 500 420" role="img" aria-label={label} className={className}>
      <g fill="none" strokeLinecap="round" strokeLinejoin="round" opacity="0.45">
        <g stroke="var(--figure-head)" strokeWidth="6">
          <ellipse cx="250" cy="92" rx="46" ry="56" />
          <path d="M232 80h8M260 80h8M238 114c8 6 16 6 24 0" />
        </g>
        <path
          d="M250 148v24M140 182h220M140 182 165 410M360 182 335 410M140 182 120 300 150 400M360 182 380 300 350 400"
          stroke="var(--figure-body)"
          strokeWidth="9"
        />
      </g>
    </svg>
  )
}
