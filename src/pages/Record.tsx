import { useCallback, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Circle, Download, FolderOpen, Trash2, Upload } from 'lucide-react'
import { CameraGate, CameraView, SiteHeader } from '../components/ui'
import { StickFigure } from '../components/StickFigure'
import { useCamera, useTracker } from '../lib/camera'
import { hasHands, round, toFeatures } from '../lib/features'
import { useLibrary } from '../lib/library'
import { href } from '../lib/router'
import { CATEGORIES, VOCABULARY, getSign, type CategoryId } from '../data/vocabulary'
import type { Frame, Pt } from '../lib/types'

const TAKE_MS = 3000
const COUNTDOWN = 3
/** A take needs at least this many frames with hands in them to be useful. */
const MIN_SAMPLES = 15

type Phase = { kind: 'idle' } | { kind: 'countdown'; n: number } | { kind: 'recording'; started: number }
type Demo = { aspect: number; frames: Frame[] }

const roundPts = (pts?: Pt[]) => pts?.map((p) => p.map(round) as Pt)

export default function Record({ initialSign }: { initialSign: string | null }) {
  const library = useLibrary()
  const initial = initialSign ? getSign(initialSign) : undefined
  const [category, setCategory] = useState<CategoryId>(initial?.category ?? 'greetings')
  const [signId, setSignId] = useState(initial?.id ?? 'namaste')
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [elapsed, setElapsed] = useState(0)
  const [message, setMessage] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null)
  const [lastTake, setLastTake] = useState<Demo | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const camera = useCamera(videoRef)
  const take = useRef<{ start: number; frames: Frame[]; samples: number[][] } | null>(null)

  const sign = getSign(signId)!
  const data = library.signs.get(signId)
  const recordedCount = VOCABULARY.filter((s) => library.signs.get(s.id)?.samples.length).length

  const onFrame = useCallback((f: Frame) => {
    const t = take.current
    if (!t) return
    const now = performance.now()
    t.frames.push({ t: Math.round(now - t.start), left: roundPts(f.left), right: roundPts(f.right), pose: roundPts(f.pose) })
    if (hasHands(f)) t.samples.push(toFeatures(f).map(round))
  }, [])
  const tracker = useTracker({ videoRef, canvasRef, active: camera.status === 'on', withPose: true, onFrame })
  const ready = camera.status === 'on' && tracker === 'ready'

  // Countdown, then a fixed-length take.
  useEffect(() => {
    if (phase.kind === 'countdown') {
      const t = setTimeout(() => {
        if (phase.n > 1) setPhase({ kind: 'countdown', n: phase.n - 1 })
        else {
          take.current = { start: performance.now(), frames: [], samples: [] }
          setPhase({ kind: 'recording', started: performance.now() })
        }
      }, 800)
      return () => clearTimeout(t)
    }
    if (phase.kind === 'recording') {
      let raf = 0
      const tick = () => {
        const e = performance.now() - phase.started
        setElapsed(Math.min(e, TAKE_MS))
        if (e < TAKE_MS) raf = requestAnimationFrame(tick)
        else finish()
      }
      raf = requestAnimationFrame(tick)
      return () => cancelAnimationFrame(raf)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  const finish = async () => {
    const t = take.current
    take.current = null
    setPhase({ kind: 'idle' })
    setElapsed(0)
    if (!t || t.samples.length < MIN_SAMPLES) {
      setMessage({ tone: 'warn', text: "Haath couldn't see your hands clearly. Move back a little, check the light, and try again." })
      return
    }
    const v = videoRef.current
    const demo: Demo = { aspect: v && v.videoHeight ? v.videoWidth / v.videoHeight : 16 / 9, frames: t.frames }
    const hadDemo = Boolean(data?.demo)
    await library.addTake(signId, t.samples, demo)
    setLastTake(demo)
    setMessage({
      tone: 'ok',
      text: hadDemo
        ? `Take saved (${t.samples.length} frames). Haath now knows “${sign.en}” a little better.`
        : `Take saved (${t.samples.length} frames). It's also the teaching animation for “${sign.en}”.`,
    })
  }

  useEffect(() => {
    setMessage(null)
    setLastTake(null)
  }, [signId])

  const startTake = () => {
    setMessage(null)
    setPhase({ kind: 'countdown', n: COUNTDOWN })
  }

  const exportPack = () => {
    const blob = new Blob([JSON.stringify(library.exportPack())], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'haath-signs.json'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const importPack = async (file: File) => {
    try {
      const n = await library.importPack(JSON.parse(await file.text()))
      setMessage({ tone: 'ok', text: `Imported ${n} signs.` })
    } catch (e) {
      setMessage({ tone: 'warn', text: e instanceof Error ? e.message : 'That file could not be read.' })
    }
  }

  const busy = phase.kind !== 'idle'

  return (
    <div className="flex min-h-dvh flex-col gap-5 bg-bg p-3 sm:p-5">
      <SiteHeader active="record" />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-[clamp(32px,4vw,46px)] leading-tight font-bold">Teach Haath a sign</h1>
            <p className="mt-1 max-w-xl text-[17px] text-ink-soft">
              Pick a sign, press record and sign it for 3 seconds. Record each sign 3–5 times, a little differently each
              time, so Haath recognises it for everyone.
            </p>
          </div>
          <p className="rounded-full bg-surface-2 px-4 py-2 text-[15px] font-bold">
            {recordedCount} of {VOCABULARY.length} signs recorded
          </p>
        </div>

        <p className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4 text-[15px]">
          <AlertTriangle size={20} className="mt-0.5 shrink-0 text-heading-accent" aria-hidden />
          <span>
            <strong>Only record signs you know are correct Indian Sign Language.</strong> Learners copy these recordings,
            so ask a Deaf signer or ISL teacher to record them, or to check yours.
          </span>
        </p>

        <section className="flex flex-wrap gap-5">
          <CameraView
            videoRef={videoRef}
            canvasRef={canvasRef}
            className="aspect-[4/3] min-w-0 flex-[1.4_1_440px] self-start rounded-[28px] border-[6px] border-[#8EA1AE]"
          >
            <CameraGate camera={camera.status} tracker={tracker} onStart={camera.start} title="Turn on your camera to record" />
            {ready && (
              <span className="absolute top-4 left-4 rounded-full bg-surface px-3.5 py-2 text-sm font-bold text-ink">
                Keep your face, shoulders and both hands in view
              </span>
            )}
            {phase.kind === 'countdown' && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/30" aria-live="assertive">
                <span className="font-serif text-[140px] leading-none font-bold text-[#FAFBFC]">{phase.n}</span>
              </div>
            )}
            {phase.kind === 'recording' && (
              <div className="absolute inset-x-4 bottom-4 flex items-center gap-3 rounded-full bg-surface px-4 py-2.5" aria-live="assertive">
                <Circle size={14} className="animate-pulse fill-[#C0392B] text-[#C0392B]" aria-hidden />
                <span className="font-bold">Recording “{sign.en}”</span>
                <span className="block h-2 flex-1 overflow-hidden rounded-full bg-line">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${(elapsed / TAKE_MS) * 100}%` }} />
                </span>
              </div>
            )}
          </CameraView>

          <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-4">
            <div className="rounded-[28px] border border-line bg-surface p-5">
              <p className="text-sm font-bold tracking-wider text-heading-accent uppercase">Now recording</p>
              <p className="font-serif text-4xl font-bold">{sign.en}</p>
              {sign.hi !== sign.en && (
                <p lang="hi" className="text-xl text-ink-soft">
                  {sign.hi}
                </p>
              )}
              <p className="mt-2 text-[15px] text-ink-soft">
                {data ? `${data.takes} take${data.takes === 1 ? '' : 's'} · ${data.samples.length} frames learned` : 'Not recorded yet'}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={startTake}
                  disabled={!ready || busy}
                  className="flex min-h-13 items-center gap-2 rounded-full bg-accent px-6 text-[17px] font-bold text-on-accent disabled:opacity-50"
                >
                  <Circle size={16} fill="currentColor" aria-hidden />
                  {busy ? 'Recording…' : data ? 'Record another take' : 'Record a take'}
                </button>
                {data && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (confirm(`Delete everything recorded for “${sign.en}”? This can't be undone.`)) library.removeSign(signId)
                    }}
                    className="flex min-h-13 items-center gap-2 rounded-full border border-line-strong px-5 font-bold text-ink disabled:opacity-50"
                  >
                    <Trash2 size={18} aria-hidden />
                    Delete
                  </button>
                )}
              </div>
              {message && (
                <p
                  role="status"
                  className={`mt-4 rounded-2xl p-3 text-[15px] ${message.tone === 'ok' ? 'bg-primary text-on-primary' : 'bg-surface-2 text-ink'}`}
                >
                  {message.text}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-3 rounded-[28px] bg-surface-2 p-5">
              <p className="font-serif text-xl font-bold">Teaching animation</p>
              <div className="aspect-[5/4] w-full overflow-hidden rounded-2xl bg-surface">
                <StickFigure demo={data?.demo} label={`Teaching animation for ${sign.en}`} className="size-full" />
              </div>
              {lastTake && data?.demo !== lastTake && (
                <button
                  type="button"
                  onClick={() => library.setDemo(signId, lastTake)}
                  className="min-h-11 rounded-full border border-line-strong bg-surface px-4 font-bold text-ink"
                >
                  Use my last take as the animation
                </button>
              )}
              {data?.demo && (
                <a href={href('learn', signId)} className="text-center font-bold">
                  Practise it on the Learn page
                </a>
              )}
            </div>
          </div>
        </section>

        <section aria-labelledby="pick-sign" className="flex flex-col gap-3 rounded-[28px] border border-line bg-surface p-5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="pick-sign" className="mr-3 font-serif text-[22px] font-bold">
              Pick a sign
            </h2>
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={category === c.id}
                onClick={() => setCategory(c.id)}
                className={`min-h-11 rounded-full px-4 text-[15px] font-bold ${
                  category === c.id ? 'bg-primary text-on-primary' : 'border border-line-strong text-ink hover:bg-surface-2'
                }`}
              >
                {c.name}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {VOCABULARY.filter((s) => s.category === category).map((s) => {
              const n = library.signs.get(s.id)?.takes ?? 0
              const current = s.id === signId
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={busy}
                  aria-current={current || undefined}
                  onClick={() => setSignId(s.id)}
                  className={`flex min-h-12 items-center gap-2 rounded-2xl px-4 text-[16px] font-bold ${
                    current ? 'bg-accent text-on-accent' : 'border border-line bg-bg text-ink hover:bg-surface-2'
                  }`}
                >
                  {s.en}
                  {n > 0 && (
                    <span className={`rounded-full px-2 py-0.5 text-xs ${current ? 'bg-on-accent/15' : 'bg-primary text-on-primary'}`}>
                      {n}×
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </section>

        <section className="flex flex-wrap items-center justify-between gap-3 rounded-[28px] bg-surface-2 p-5">
          <div className="max-w-xl">
            <h2 className="font-serif text-[22px] font-bold">Sign pack</h2>
            <p className="text-[15px] text-ink-soft">
              Recordings are saved in this browser. Download them as a sign pack to back them up, share them, or put them in
              the site's <code>public/signs/pack.json</code> so every visitor gets them.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportPack}
              disabled={!library.signs.size}
              className="flex min-h-12 items-center gap-2 rounded-full bg-primary px-5 font-bold text-on-primary disabled:opacity-50"
            >
              <Download size={18} aria-hidden />
              Download pack
            </button>
            <a
              href={href('import')}
              className="flex min-h-12 items-center gap-2 rounded-full border border-line-strong bg-surface px-5 font-bold text-ink no-underline"
            >
              <FolderOpen size={18} aria-hidden />
              Import a dataset
            </a>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex min-h-12 items-center gap-2 rounded-full border border-line-strong bg-surface px-5 font-bold text-ink"
            >
              <Upload size={18} aria-hidden />
              Import pack
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) importPack(f)
                e.target.value = ''
              }}
            />
          </div>
        </section>
      </div>
    </div>
  )
}
