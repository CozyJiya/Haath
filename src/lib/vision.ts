import { FilesetResolver, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision'

// The WASM runtime and model files are fetched from public CDNs the first time a camera page opens.
// Pin the WASM to the installed package version so the JS and WASM always match.
export const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.35/wasm'
export const HAND_MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
export const POSE_MODEL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

let filesetPromise: ReturnType<typeof FilesetResolver.forVisionTasks> | null = null
let handPromise: Promise<HandLandmarker> | null = null
let posePromise: Promise<PoseLandmarker> | null = null

function fileset() {
  filesetPromise ??= FilesetResolver.forVisionTasks(WASM_URL)
  return filesetPromise
}

async function withGpuFallback<T>(make: (delegate: 'GPU' | 'CPU') => Promise<T>): Promise<T> {
  try {
    return await make('GPU')
  } catch {
    return make('CPU')
  }
}

export function getHandLandmarker() {
  handPromise ??= fileset().then((fs) =>
    withGpuFallback((delegate) =>
      HandLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      }),
    ),
  )
  handPromise.catch(() => (handPromise = null))
  return handPromise
}

let imagePromise: Promise<HandLandmarker> | null = null

/** A separate hand landmarker for single photos (dataset import). It accepts weaker
 *  detections, because dataset photos are often small and tightly cropped. */
export function getImageHandLandmarker() {
  imagePromise ??= fileset().then((fs) =>
    withGpuFallback((delegate) =>
      HandLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate },
        runningMode: 'IMAGE',
        numHands: 2,
        minHandDetectionConfidence: 0.3,
        minHandPresenceConfidence: 0.3,
      }),
    ),
  )
  imagePromise.catch(() => (imagePromise = null))
  return imagePromise
}

export function getPoseLandmarker() {
  posePromise ??= fileset().then((fs) =>
    withGpuFallback((delegate) =>
      PoseLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: POSE_MODEL, delegate },
        runningMode: 'VIDEO',
        numPoses: 1,
      }),
    ),
  )
  posePromise.catch(() => (posePromise = null))
  return posePromise
}

let imagePosePromise: Promise<PoseLandmarker> | null = null

/** Pose landmarker for single frames pulled out of dataset videos. */
export function getImagePoseLandmarker() {
  imagePosePromise ??= fileset().then((fs) =>
    withGpuFallback((delegate) =>
      PoseLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: POSE_MODEL, delegate },
        runningMode: 'IMAGE',
        numPoses: 1,
      }),
    ),
  )
  imagePosePromise.catch(() => (imagePosePromise = null))
  return imagePosePromise
}
