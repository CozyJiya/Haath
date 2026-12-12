/** One landmark in normalized image coordinates (x, y in 0..1, z relative depth). */
export type Pt = [number, number, number]

/** Everything the camera saw in one video frame. Hands are keyed by MediaPipe's handedness label. */
export interface Frame {
  /** Milliseconds since the start of a recording (0 for live frames). */
  t: number
  left?: Pt[]
  right?: Pt[]
  /** Upper-body pose landmarks 0..24 (only captured on the Record page). */
  pose?: Pt[]
  /** Width / height of the image the landmarks came from (live and imported frames). */
  aspect?: number
}

/** What the site has learned about one sign. */
export interface SignData {
  id: string
  /** Feature vectors, one per video frame of every recorded take. */
  samples: number[][]
  takes: number
  /** Moving signs: one whole-sign vector per recording (see lib/sequence.ts). */
  sequences?: number[][]
  /** One take kept as the stick-figure teaching animation. */
  demo?: { aspect: number; frames: Frame[] }
  updatedAt: number
}

export interface SignPack {
  format: 'haath-sign-pack'
  version: 1
  signs: SignData[]
}

export const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
]
export const FINGERTIPS = [4, 8, 12, 16, 20]
