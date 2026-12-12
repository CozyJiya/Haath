import type { HandLandmarker } from '@mediapipe/tasks-vision'
import { SignClassifier } from './classifier'
import { mirrorFrame, round, toFeatures } from './features'
import type { Frame, Pt, SignData } from './types'
import { VOCABULARY } from '../data/vocabulary'

/*
 * Turns a folder of labelled sign photos (one sub-folder per sign, e.g. "A", "B", "1") into a
 * Haath sign pack, and measures accuracy on photos the classifier never saw.
 */

const IMAGE_EXT = /\.(jpe?g|png|webp|bmp)$/i

/** Folder name → Haath sign id: "A" → letter-a, "7" → number-7, "Thank you" → thank-you. */
export function signIdForFolder(name: string): string | null {
  // INCLUDE names folders like "55. Thank you": drop the number in front
  const f = name.trim().toLowerCase().replace(/^\d+\.\s+/, '')
  if (/^[a-z]$/.test(f)) return `letter-${f}`
  if (/^[0-9]$/.test(f)) return `number-${f}`
  const slug = f.replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
  return VOCABULARY.find((s) => s.id === slug || s.en.toLowerCase() === f)?.id ?? null
}

export interface ScannedFolder {
  folder: string
  signId: string | null
  files: File[]
}

/** Groups picked files by the folder they sit in. */
export function scanFiles(files: FileList | File[]): ScannedFolder[] {
  const groups = new Map<string, File[]>()
  for (const file of Array.from(files)) {
    if (!IMAGE_EXT.test(file.name)) continue
    const parts = (file.webkitRelativePath || file.name).split('/')
    const folder = parts.length > 1 ? parts[parts.length - 2] : '(no folder)'
    if (!groups.has(folder)) groups.set(folder, [])
    groups.get(folder)!.push(file)
  }
  return [...groups.entries()]
    .map(([folder, fs]) => ({ folder, signId: signIdForFolder(folder), files: fs }))
    .sort((a, b) => a.folder.localeCompare(b.folder, undefined, { numeric: true }))
}

/** Seeded shuffle, so the same folder always gives the same train/test split. */
export function shuffled<T>(items: T[], seed = 42): T[] {
  const a = items.slice()
  let s = seed
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

let pad: HTMLCanvasElement | null = null

/**
 * Finds the hands in one photo. Tightly cropped photos often fail, because the detector
 * expects some space around a hand, so a failed photo is tried again with a border added.
 */
export async function readHands(landmarker: HandLandmarker, file: File): Promise<Frame | null> {
  const img = await createImageBitmap(file)
  try {
    const { width: w, height: h } = img
    const toFrame = (r: ReturnType<HandLandmarker['detect']>, map: (p: { x: number; y: number; z: number }) => Pt) => {
      if (!r.landmarks.length) return null
      const f: Frame = { t: 0, aspect: w / h }
      r.landmarks.forEach((lm, i) => {
        let side: 'left' | 'right' = r.handedness[i]?.[0]?.categoryName === 'Left' ? 'left' : 'right'
        if (f[side]) side = side === 'left' ? 'right' : 'left'
        f[side] = lm.map(map)
      })
      return f
    }

    const direct = toFrame(landmarker.detect(img), (p) => [p.x, p.y, p.z])
    if (direct) return direct

    const side = Math.round(Math.max(w, h) * 1.8)
    const offX = (side - w) / 2
    const offY = (side - h) / 2
    pad ??= document.createElement('canvas')
    pad.width = side
    pad.height = side
    const ctx = pad.getContext('2d')!
    ctx.fillStyle = '#808080'
    ctx.fillRect(0, 0, side, side)
    ctx.drawImage(img, offX, offY)
    // Map landmarks from the padded square back to the original photo's coordinates.
    return toFrame(landmarker.detect(pad), (p) => [(p.x * side - offX) / w, (p.y * side - offY) / h, (p.z * side) / w])
  } finally {
    img.close()
  }
}

export interface Item {
  signId: string
  frame: Frame
  /** Held out to measure accuracy. */
  test: boolean
}

export interface SignReport {
  signId: string
  photos: number
  handsFound: number
  tested: number
  correct: number
}

export interface Report {
  perSign: SignReport[]
  photos: number
  handsFound: number
  tested: number
  correct: number
  confusions: { actual: string; predicted: string; count: number }[]
}

/** Vectors for a set of frames, plus mirrored copies so either hand works. */
function vectors(frames: Frame[]) {
  return frames.flatMap((f) => [toFeatures(f).map(round), toFeatures(mirrorFrame(f)).map(round)])
}

/** Train on the training photos, then predict every test photo. */
export async function evaluate(
  items: Item[],
  photosPerSign: Map<string, number>,
  onProgress: (done: number, total: number) => void,
): Promise<Report> {
  const bySign = new Map<string, Item[]>()
  for (const it of items) {
    if (!bySign.has(it.signId)) bySign.set(it.signId, [])
    bySign.get(it.signId)!.push(it)
  }
  const train: SignData[] = [...bySign.entries()].map(([id, its]) => ({
    id,
    samples: vectors(its.filter((i) => !i.test).map((i) => i.frame)),
    takes: 0,
    updatedAt: 0,
  }))
  const clf = new SignClassifier(train)
  const tests = items.filter((i) => i.test)
  const stats = new Map<string, SignReport>()
  for (const [id, n] of photosPerSign) {
    stats.set(id, { signId: id, photos: n, handsFound: bySign.get(id)?.length ?? 0, tested: 0, correct: 0 })
  }
  const confusions = new Map<string, number>()
  for (let i = 0; i < tests.length; i++) {
    const t = tests[i]
    const p = clf.predict(toFeatures(t.frame))
    const s = stats.get(t.signId)!
    s.tested++
    if (p.label === t.signId) s.correct++
    else {
      const key = `${t.signId}>${p.label ?? 'none'}`
      confusions.set(key, (confusions.get(key) ?? 0) + 1)
    }
    if (i % 40 === 0) {
      onProgress(i, tests.length)
      await new Promise((r) => setTimeout(r))
    }
  }
  const perSign = [...stats.values()]
  const sum = (k: keyof SignReport) => perSign.reduce((a, s) => a + (s[k] as number), 0)
  return {
    perSign,
    photos: sum('photos'),
    handsFound: sum('handsFound'),
    tested: sum('tested'),
    correct: sum('correct'),
    confusions: [...confusions.entries()]
      .map(([k, count]) => {
        const [actual, predicted] = k.split('>')
        return { actual, predicted, count }
      })
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
  }
}

/** The final signs use every photo (training and test). The teaching picture for each sign is
 *  the photo closest to that sign's average hand shape. */
export function buildSigns(items: Item[]): SignData[] {
  const bySign = new Map<string, Frame[]>()
  for (const it of items) {
    if (!bySign.has(it.signId)) bySign.set(it.signId, [])
    bySign.get(it.signId)!.push(it.frame)
  }
  return [...bySign.entries()].map(([id, frames]) => {
    const feats = frames.map(toFeatures)
    const mean = feats[0].map((_, d) => feats.reduce((a, v) => a + v[d], 0) / feats.length)
    let best = 0
    let bestD = Infinity
    feats.forEach((v, i) => {
      const d = v.reduce((a, x, k) => a + (x - mean[k]) ** 2, 0)
      if (d < bestD) {
        bestD = d
        best = i
      }
    })
    const rep = frames[best]
    const roundPts = (h?: Pt[]) => h?.map((p) => p.map(round) as Pt)
    return {
      id,
      samples: vectors(frames),
      takes: frames.length,
      demo: { aspect: rep.aspect ?? 1, frames: [{ t: 0, left: roundPts(rep.left), right: roundPts(rep.right) }] },
      updatedAt: Date.now(),
    }
  })
}
