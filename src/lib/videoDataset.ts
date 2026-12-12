import type { HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision'
import type { Frame, Pt } from './types'

/*
 * Reads a sign video (e.g. from INCLUDE) into Haath frames: hands and upper body, a set number
 * of times per second, with the same MediaPipe models the site uses on the webcam.
 */

const toPts = (lms: { x: number; y: number; z: number }[]): Pt[] => lms.map((p) => [p.x, p.y, p.z])

function once(target: HTMLVideoElement, event: string) {
  return new Promise<void>((resolve, reject) => {
    const ok = () => {
      target.removeEventListener('error', bad)
      resolve()
    }
    const bad = () => {
      target.removeEventListener(event, ok)
      reject(new Error('video failed'))
    }
    target.addEventListener(event, ok, { once: true })
    target.addEventListener('error', bad, { once: true })
  })
}

export async function readVideo(
  src: string,
  hand: HandLandmarker,
  pose: PoseLandmarker,
  fps = 15,
  maxWidth = 960,
): Promise<Frame[]> {
  const video = document.createElement('video')
  video.muted = true
  video.preload = 'auto'
  video.playsInline = true
  video.src = src
  await once(video, 'loadeddata')
  const scale = Math.min(1, maxWidth / video.videoWidth)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(video.videoWidth * scale)
  canvas.height = Math.round(video.videoHeight * scale)
  const ctx = canvas.getContext('2d', { willReadFrequently: false })!
  const aspect = canvas.width / canvas.height
  const frames: Frame[] = []
  try {
    for (let t = 0; t < video.duration; t += 1 / fps) {
      video.currentTime = t
      await once(video, 'seeked')
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
      const frame: Frame = { t: Math.round(t * 1000), aspect }
      const hr = hand.detect(canvas)
      hr.landmarks.forEach((lm, i) => {
        let side: 'left' | 'right' = hr.handedness[i]?.[0]?.categoryName === 'Left' ? 'left' : 'right'
        if (frame[side]) side = side === 'left' ? 'right' : 'left'
        frame[side] = toPts(lm)
      })
      const p = pose.detect(canvas).landmarks[0]
      if (p) frame.pose = toPts(p.slice(0, 25))
      frames.push(frame)
    }
  } finally {
    video.removeAttribute('src')
    video.load()
  }
  return frames
}
