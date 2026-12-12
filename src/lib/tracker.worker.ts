/// <reference lib="webworker" />
/*
 * Runs MediaPipe hand and body tracking off the main thread. Tracking a frame takes ~60–120 ms
 * on an ordinary laptop; doing that on the page's own thread froze everything else for that
 * long, so the Learn animation stuttered. Here it runs in the background instead.
 */
import { FilesetResolver, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision'
import { HAND_MODEL, POSE_MODEL, WASM_URL } from './vision'

type Pts = [number, number, number][]
export type WorkerIn =
  | { type: 'init'; pose: boolean }
  | { type: 'frame'; id: number; bitmap: ImageBitmap; ts: number; pose: boolean }
export type WorkerOut =
  | { type: 'ready' }
  | { type: 'error'; message: string }
  | { type: 'result'; id: number; hands: { pts: Pts; label: string }[]; pose?: Pts | null }

let hand: HandLandmarker | null = null
let pose: PoseLandmarker | null = null
let posePending: Promise<void> | null = null
let fileset: ReturnType<typeof FilesetResolver.forVisionTasks> | null = null

const post = (m: WorkerOut) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m)

let engine: unknown = null
const g = self as unknown as { ModuleFactory?: unknown }

/** Each model start uses up MediaPipe's engine global, so put it back before every attempt. */
async function withGpuFallback<T>(make: (delegate: 'GPU' | 'CPU') => Promise<T>): Promise<T> {
  try {
    if (engine) g.ModuleFactory = engine
    return await make('GPU')
  } catch {
    if (engine) g.ModuleFactory = engine
    return make('CPU')
  }
}

async function ensurePose() {
  if (pose) return
  posePending ??= (async () => {
    const fs = await fileset!
    pose = await withGpuFallback((delegate) =>
      PoseLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: POSE_MODEL, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
      }),
    )
  })()
  await posePending
}

/**
 * MediaPipe loads its engine with importScripts(), which module workers don't have; its
 * fallback, import(), doesn't create the global it then looks for. So load the engine script
 * ourselves, as a plain script in the worker's global scope, before the first model starts.
 */
async function loadFileset() {
  const fs = await FilesetResolver.forVisionTasks(WASM_URL)
  if (!engine) {
    const code = await fetch(fs.wasmLoaderPath).then((r) => {
      if (!r.ok) throw new Error(`engine download failed (${r.status})`)
      return r.text()
    })
    // Indirect eval runs it at global scope, like a classic <script>
    ;(0, eval)(`${code}\n;self.ModuleFactory = self.ModuleFactory || ModuleFactory;`)
    engine = g.ModuleFactory
  }
  return fs
}

const toPts = (lms: { x: number; y: number; z: number }[]): Pts => lms.map((p) => [p.x, p.y, p.z])

self.onmessage = async (e: MessageEvent<WorkerIn>) => {
  const m = e.data
  if (m.type === 'init') {
    try {
      fileset ??= loadFileset()
      const fs = await fileset
      hand ??= await withGpuFallback((delegate) =>
        HandLandmarker.createFromOptions(fs, {
          baseOptions: { modelAssetPath: HAND_MODEL, delegate },
          runningMode: 'VIDEO',
          numHands: 2,
          minHandDetectionConfidence: 0.5,
          minHandPresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        }),
      )
      if (m.pose) await ensurePose()
      post({ type: 'ready' })
    } catch (err) {
      post({ type: 'error', message: String((err as Error)?.message ?? err) })
    }
    return
  }
  if (m.type === 'frame') {
    try {
      if (!hand) throw new Error('not ready')
      const hr = hand.detectForVideo(m.bitmap, m.ts)
      const hands = hr.landmarks.map((lm, i) => ({ pts: toPts(lm), label: hr.handedness[i]?.[0]?.categoryName ?? '' }))
      let p: Pts | null | undefined
      if (m.pose) {
        if (!pose) await ensurePose()
        const lm = pose!.detectForVideo(m.bitmap, m.ts).landmarks[0]
        p = lm ? toPts(lm.slice(0, 25)) : null
      }
      post({ type: 'result', id: m.id, hands, pose: p })
    } catch (err) {
      post({ type: 'error', message: String((err as Error)?.message ?? err) })
    } finally {
      m.bitmap.close()
    }
  }
}
