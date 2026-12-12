import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { getHandLandmarker, getPoseLandmarker } from './vision'
import type { WorkerIn, WorkerOut } from './tracker.worker'
import { FINGERTIPS, HAND_CONNECTIONS, type Frame, type Pt } from './types'

export type CameraStatus = 'off' | 'starting' | 'on' | 'denied' | 'unavailable'

/** Webcam on/off. Starts by itself when the browser already has camera permission. */
export function useCamera(videoRef: RefObject<HTMLVideoElement | null>) {
  const [status, setStatus] = useState<CameraStatus>('off')
  const streamRef = useRef<MediaStream | null>(null)

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setStatus('unavailable')
      return
    }
    setStatus('starting')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      })
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = stream
      const v = videoRef.current
      if (v) {
        v.srcObject = stream
        await v.play().catch(() => {})
      }
      setStatus('on')
    } catch (e) {
      const name = e instanceof DOMException ? e.name : ''
      setStatus(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable')
    }
  }, [videoRef])

  const stop = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    if (videoRef.current) videoRef.current.srcObject = null
    setStatus('off')
  }, [videoRef])

  useEffect(() => {
    let cancelled = false
    navigator.permissions
      ?.query({ name: 'camera' as PermissionName })
      .then((p) => {
        if (!cancelled && p.state === 'granted') start()
      })
      .catch(() => {})
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
  }, [start])

  return { status, start, stop }
}

export type TrackerStatus = 'idle' | 'loading' | 'ready' | 'error'

let frameIds = 0
let workerPromise: Promise<Worker> | null = null

/** One shared tracking worker for the whole app; it loads the models once. */
export function getTrackerWorker(withPose: boolean): Promise<Worker> {
  if (typeof Worker === 'undefined' || typeof createImageBitmap === 'undefined') return Promise.reject(new Error('no workers'))
  workerPromise ??= new Promise<Worker>((resolve, reject) => {
    const w = new Worker(new URL('./tracker.worker.ts', import.meta.url), { type: 'module' })
    const fail = (why: unknown) => {
      clearTimeout(timer)
      w.terminate()
      reject(why)
    }
    const timer = setTimeout(() => fail(new Error('tracker worker timed out')), 60000)
    w.onmessage = (e: MessageEvent<WorkerOut>) => {
      if (e.data.type === 'ready') {
        clearTimeout(timer)
        resolve(w)
      } else if (e.data.type === 'error') fail(new Error(e.data.message))
    }
    w.onerror = (e) => fail(e)
    w.postMessage({ type: 'init', pose: withPose } satisfies WorkerIn)
  })
  workerPromise.catch(() => {
    workerPromise = Promise.reject(new Error('tracker worker unavailable'))
    workerPromise.catch(() => {})
  })
  return workerPromise
}

const toPts = (lms: { x: number; y: number; z: number }[]): Pt[] => lms.map((p) => [p.x, p.y, p.z])

/**
 * Runs MediaPipe on every new video frame, draws the hand skeleton on the canvas and
 * hands each frame to onFrame. Pose (shoulders, arms, face) is only tracked when asked,
 * because it is only needed to record the stick-figure animation.
 */
export function useTracker(opts: {
  videoRef: RefObject<HTMLVideoElement | null>
  canvasRef: RefObject<HTMLCanvasElement | null>
  active: boolean
  withPose?: boolean
  onFrame?: (f: Frame) => void
}) {
  const { videoRef, canvasRef, active, withPose = false } = opts
  const [status, setStatus] = useState<TrackerStatus>('idle')
  const onFrame = useRef(opts.onFrame)
  onFrame.current = opts.onFrame

  useEffect(() => {
    if (!active) {
      setStatus('idle')
      return
    }
    let raf = 0
    let cancelled = false
    let lastTime = -1
    let poseTick = 0
    let lastPose: Pt[] | undefined
    let worker: Worker | null = null
    setStatus('loading')

    /** Turn the tracker's hands (and maybe body) into a frame, draw it, pass it on. */
    const deliver = (v: HTMLVideoElement, hands: { pts: Pt[]; label: string }[], pose: Pt[] | null | undefined) => {
      const frame: Frame = { t: 0, aspect: v.videoWidth / v.videoHeight }
      for (const h of hands) {
        let side: 'left' | 'right' = h.label === 'Left' ? 'left' : 'right'
        if (frame[side]) side = side === 'left' ? 'right' : 'left'
        frame[side] = h.pts
      }
      // Pose (shoulders, arms) is as slow as hand tracking but moves slowly, so it's checked
      // every 3rd frame and reused in between.
      if (pose !== undefined) lastPose = pose ?? undefined
      if (lastPose) frame.pose = lastPose
      drawOverlay(canvasRef.current, v, frame)
      onFrame.current?.(frame)
    }
    const newFrame = () => {
      const v = videoRef.current
      if (!v || v.readyState < 2 || v.currentTime === lastTime) return null
      lastTime = v.currentTime
      return v
    }

    // Preferred: track in a background worker, so the page (and the Learn animation) stays smooth
    const runInWorker = (w: Worker) => {
      worker = w
      setStatus('ready')
      let waitingFor = 0
      w.onmessage = (e: MessageEvent<WorkerOut>) => {
        const m = e.data
        if (m.type === 'error') waitingFor = 0
        if (m.type !== 'result' || m.id !== waitingFor || cancelled) return
        waitingFor = 0
        const v = videoRef.current
        if (v) deliver(v, m.hands, m.pose)
      }
      const loop = () => {
        raf = requestAnimationFrame(loop)
        if (waitingFor) return // still working on the last frame
        const v = newFrame()
        if (!v) return
        const id = ++frameIds
        waitingFor = id
        const pose = withPose && poseTick++ % 3 === 0
        createImageBitmap(v)
          .then((bitmap) => {
            if (cancelled) return bitmap.close()
            w.postMessage({ type: 'frame', id, bitmap, ts: performance.now(), pose } satisfies WorkerIn, [bitmap])
          })
          .catch(() => {
            if (waitingFor === id) waitingFor = 0
          })
      }
      loop()
    }

    // Backup: track on the page itself (older browsers, or if the worker can't start)
    const runHere = () =>
      Promise.all([getHandLandmarker(), withPose ? getPoseLandmarker() : Promise.resolve(null)]).then(([hand, pose]) => {
        if (cancelled) return
        setStatus('ready')
        const loop = () => {
          raf = requestAnimationFrame(loop)
          const v = newFrame()
          if (!v) return
          const ts = performance.now()
          const hr = hand.detectForVideo(v, ts)
          const hands = hr.landmarks.map((lm, i) => ({ pts: toPts(lm), label: hr.handedness[i]?.[0]?.categoryName ?? '' }))
          let p: Pt[] | null | undefined
          if (pose && poseTick++ % 3 === 0) {
            const lm = pose.detectForVideo(v, ts).landmarks[0]
            p = lm ? toPts(lm.slice(0, 25)) : null
          }
          deliver(v, hands, p)
        }
        loop()
      })

    getTrackerWorker(withPose)
      .then((w) => {
        if (!cancelled) runInWorker(w)
      })
      .catch(() => (cancelled ? undefined : runHere()))
      .catch(() => {
        if (!cancelled) setStatus('error')
      })

    return () => {
      cancelled = true
      cancelAnimationFrame(raf)
      if (worker) worker.onmessage = null
      const c = canvasRef.current
      c?.getContext('2d')?.clearRect(0, 0, c.width, c.height)
    }
  }, [active, withPose, videoRef, canvasRef])

  return status
}

const POSE_LINES: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24],
]

function drawOverlay(c: HTMLCanvasElement | null, v: HTMLVideoElement, f: Frame) {
  if (!c) return
  const w = v.videoWidth
  const h = v.videoHeight
  if (c.width !== w) c.width = w
  if (c.height !== h) c.height = h
  const ctx = c.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, w, h)
  const unit = Math.max(2, w / 320)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (f.pose) {
    ctx.strokeStyle = 'rgba(142, 161, 174, 0.85)'
    ctx.lineWidth = unit * 1.6
    for (const [a, b] of POSE_LINES) {
      const p = f.pose[a]
      const q = f.pose[b]
      if (!p || !q) continue
      ctx.beginPath()
      ctx.moveTo(p[0] * w, p[1] * h)
      ctx.lineTo(q[0] * w, q[1] * h)
      ctx.stroke()
    }
  }

  for (const hand of [f.left, f.right]) {
    if (!hand) continue
    ctx.strokeStyle = '#D98A95'
    ctx.lineWidth = unit * 1.4
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.beginPath()
      ctx.moveTo(hand[a][0] * w, hand[a][1] * h)
      ctx.lineTo(hand[b][0] * w, hand[b][1] * h)
      ctx.stroke()
    }
    hand.forEach(([x, y], i) => {
      const tip = FINGERTIPS.includes(i)
      ctx.fillStyle = tip ? '#DCE0E8' : '#FAFBFC'
      ctx.beginPath()
      ctx.arc(x * w, y * h, unit * (tip ? 1.7 : 1.15), 0, Math.PI * 2)
      ctx.fill()
    })
  }
}
