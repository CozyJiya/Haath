import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Check, Pause, Play, RotateCcw } from 'lucide-react'
import { CameraGate, CameraView, SiteHeader } from '../components/ui'
import { FingerKey, StickFigure } from '../components/StickFigure'
import { useCamera, useTracker } from '../lib/camera'
import { hasHands, toFeatures } from '../lib/features'
import { useLibrary } from '../lib/library'
import { SegmentWatcher } from '../lib/segments'
import { toSequence } from '../lib/sequence'
import { CATEGORIES, VOCABULARY, getSign, type CategoryId } from '../data/vocabulary'
import type { Frame } from '../lib/types'

/** Frames in a row the learner's sign must match before it counts (about half a second). */
const HOLD_FRAMES = 14
const MIN_CONFIDENCE = 0.6

export default function Learn({ initialSign }: { initialSign: string | null }) {
  const library = useLibrary()
  /** Signs done correctly during this visit (ticked in the list; nothing is saved). */
  const [gotIt, setGotIt] = useState<Set<string>>(() => new Set())
  const initial = initialSign ? getSign(initialSign) : undefined
  const [category, setCategory] = useState<CategoryId>(initial?.category ?? 'greetings')
  const [signId, setSignId] = useState<string>(initial?.id ?? 'namaste')
  const [playing, setPlaying] = useState(true)
  const [slow, setSlow] = useState(false)
  const [restart, setRestart] = useState(0)
  const [match, setMatch] = useState(0)
  const [correct, setCorrect] = useState(false)
  const [struggling, setStruggling] = useState(false)

  const sign = getSign(signId)!
  const data = library.signs.get(signId)
  /** Moving signs (from videos) are checked as a whole movement, not frame by frame. */
  const moving = Boolean(data?.sequences?.length)
  const canCheck = Boolean(data?.samples.length) || moving
  const [watching, setWatching] = useState(false)
  // Only signs Haath has learned are offered, so learners never land on an empty lesson.
  const known = useCallback((id: string) => Boolean(library.signs.get(id)?.demo), [library.signs])
  const categories = useMemo(() => CATEGORIES.filter((c) => VOCABULARY.some((s) => s.category === c.id && known(s.id))), [known])
  const words = useMemo(() => VOCABULARY.filter((s) => s.category === category && known(s.id)), [category, known])

  // When the library finishes loading, open on the first recorded sign unless one was asked for.
  const picked = useRef(Boolean(initial))
  useEffect(() => {
    if (picked.current || !library.ready) return
    picked.current = true
    const first = VOCABULARY.find((s) => library.signs.get(s.id)?.demo)
    if (first) {
      setCategory(first.category)
      setSignId(first.id)
    }
  }, [library.ready, library.signs])

  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const camera = useCamera(videoRef)
  const st = useRef({ hold: 0, ema: 0, lastUi: 0, tries: 0, done: false })

  useEffect(() => {
    st.current = { hold: 0, ema: 0, lastUi: 0, tries: 0, done: false }
    setWatching(false)
    setMatch(0)
    setCorrect(false)
    setStruggling(false)
  }, [signId])

  const { classifier, sequencer } = library
  const succeed = useCallback(() => {
    st.current.done = true
    setMatch(1)
    setCorrect(true)
    setWatching(false)
    setGotIt((g) => new Set(g).add(signId))
  }, [signId])

  // Moving signs: watch from when the hands come up until they go down, then judge it whole
  const watcher = useMemo(
    () =>
      new SegmentWatcher((seg) => {
        const v = toSequence(seg)
        const p = v ? sequencer.predict(v) : null
        if (p?.label === signId && p.confidence >= MIN_CONFIDENCE) succeed()
        else {
          st.current.tries += 60
          setMatch(p ? (p.label === signId ? 0.5 : 0.15) : 0)
          setStruggling(true)
        }
      }),
    [sequencer, signId, succeed],
  )

  const onFrame = useCallback(
    (f: Frame) => {
      const s = st.current
      if (s.done || !canCheck) return
      if (moving) {
        const was = watcher.watching
        watcher.push(f)
        if (watcher.watching !== was) setWatching(watcher.watching)
        if (watcher.watching) {
          const now = performance.now()
          if (now - s.lastUi > 120) {
            s.lastUi = now
            setMatch(Math.min(0.9, watcher.length / 40))
          }
        }
        return
      }
      let score = 0
      if (hasHands(f)) {
        s.tries++
        const p = classifier.predict(toFeatures(f))
        score = p.scores.get(signId) ?? 0
        s.hold = p.label === signId && p.confidence >= MIN_CONFIDENCE ? s.hold + 1 : 0
      } else {
        s.hold = 0
      }
      s.ema = s.ema * 0.8 + score * 0.2
      if (s.hold >= HOLD_FRAMES) {
        succeed()
        return
      }
      const now = performance.now()
      if (now - s.lastUi > 120) {
        s.lastUi = now
        setMatch(s.ema)
        setStruggling(s.tries > 150) // ~5 s of signing without a match
      }
    },
    [classifier, signId, canCheck, moving, watcher, succeed],
  )
  const tracker = useTracker({ videoRef, canvasRef, active: camera.status === 'on', withPose: true, onFrame })

  const goTo = (id: string) => {
    setSignId(id)
    setRestart((r) => r + 1)
    setPlaying(true)
  }
  const next = () => {
    const i = words.findIndex((w) => w.id === signId)
    const after = words.slice(i + 1).find((w) => library.signs.get(w.id)?.demo) ?? words[(i + 1) % words.length]
    goTo(after.id)
  }

  return (
    <div className="flex min-h-dvh flex-col gap-4 bg-bg p-3 sm:p-5">
      <SiteHeader active="learn" />
      <h1 className="sr-only">Learn Indian Sign Language</h1>

      <section className="grid flex-1 grid-cols-1 gap-4 sm:grid-cols-2">
        {/* Your turn */}
        <CameraView
          videoRef={videoRef}
          canvasRef={canvasRef}
          className="min-h-[380px] min-w-0 rounded-[28px] border-[6px] border-[#8EA1AE]"
        >
          <CameraGate camera={camera.status} tracker={tracker} onStart={camera.start} title="Turn on your camera to practise" />
          <span className="absolute top-4 left-4 rounded-full bg-surface px-3.5 py-2 text-sm font-bold text-primary">Your turn</span>
          {camera.status === 'on' && tracker === 'ready' && canCheck && (
            <span className="absolute top-4 right-4 flex items-center gap-2.5 rounded-full bg-surface px-3.5 py-2 text-sm font-bold text-ink">
              Match
              <span className="block h-2 w-24 overflow-hidden rounded-full bg-line" aria-hidden>
                <span className="block h-full rounded-full bg-primary transition-[width]" style={{ width: `${Math.round(match * 100)}%` }} />
              </span>
              {Math.round(match * 100)}%
            </span>
          )}
          <div aria-live="polite" className="absolute inset-x-4 bottom-4">
            {correct ? (
              <div className="flex flex-wrap items-center gap-3 rounded-[20px] bg-[#27363F] p-3 pl-4 text-[#EEF0F4]">
                <span className="flex size-10 items-center justify-center rounded-full bg-beige text-[#27363F]">
                  <Check size={22} strokeWidth={3} aria-hidden />
                </span>
                <span className="flex-1 text-[17px]">
                  <strong className="font-serif text-[22px]">Correct!</strong>&nbsp; You signed “{sign.en}”.
                </span>
                <button type="button" onClick={next} className="min-h-11 rounded-full bg-accent px-5 font-bold text-on-accent">
                  Next sign
                </button>
              </div>
            ) : camera.status === 'on' && tracker === 'ready' && !canCheck ? (
              <p className="rounded-[20px] bg-surface p-3 text-center text-[15px] text-ink">
                Haath can't check this sign yet.
              </p>
            ) : struggling ? (
              <p className="rounded-[20px] bg-surface p-3 text-center text-[15px] text-ink">
                {moving
                  ? 'Not quite. Watch the figure on slow, then do the whole movement and lower your hands.'
                  : 'Keep going! Watch the figure again on slow, and copy the hand shape.'}
              </p>
            ) : moving && camera.status === 'on' && tracker === 'ready' ? (
              <p className="rounded-[20px] bg-surface p-3 text-center text-[15px] text-ink">
                {watching ? 'Watching… lower your hands when you finish.' : 'Raise your hands, do the sign, then lower them.'}
              </p>
            ) : null}
          </div>
        </CameraView>

        {/* Watch */}
        <div className="relative flex min-h-[380px] min-w-0 flex-col overflow-hidden rounded-[28px] bg-surface-2">
          <span className="absolute top-4 left-4 rounded-full bg-surface px-3.5 py-2 text-sm font-bold text-[#6B212C] dark:text-beige">
            Watch
          </span>
          <div className="px-24 pt-4 text-center">
            <p className="font-serif text-[clamp(28px,3vw,40px)] leading-tight font-bold">{sign.en}</p>
            {sign.hi !== sign.en && (
              <p lang="hi" className="text-xl font-medium text-ink-soft">
                {sign.hi}
              </p>
            )}
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-4">
            <StickFigure
              key={signId}
              demo={data?.demo}
              playing={playing}
              speed={slow ? 0.6 : 1}
              restartKey={restart}
              label={`Stick figure showing the sign for ${sign.en}`}
              className="h-full max-h-[440px] w-full"
            />
            {!library.ready && <p className="absolute text-[15px] font-medium text-ink-soft">Loading signs…</p>}
            {library.ready && !data?.demo && (
              <div className="absolute inset-0 flex items-center justify-center p-6">
                <div className="max-w-xs rounded-3xl bg-surface p-5 text-center shadow-lg">
                  <p className="font-serif text-xl font-bold">Coming soon</p>
                  <p className="mt-1 text-[15px] text-ink-soft">Haath hasn't learned this sign yet. Pick another one below.</p>
                </div>
              </div>
            )}
          </div>
          {data?.demo && <FingerKey className="px-4 pt-1" />}
          <div className="flex justify-center gap-2.5 pt-2 pb-4">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              disabled={!data?.demo}
              aria-label={playing ? 'Pause' : 'Play'}
              className="flex size-13 items-center justify-center rounded-full bg-primary text-on-primary disabled:opacity-40"
            >
              {playing ? <Pause size={20} fill="currentColor" aria-hidden /> : <Play size={20} fill="currentColor" aria-hidden />}
            </button>
            <button
              type="button"
              onClick={() => {
                setRestart((r) => r + 1)
                setPlaying(true)
              }}
              disabled={!data?.demo}
              aria-label="Replay"
              className="flex size-13 items-center justify-center rounded-full border border-line-strong bg-surface text-ink disabled:opacity-40"
            >
              <RotateCcw size={20} aria-hidden />
            </button>
            <div className="flex gap-1 rounded-full bg-surface p-1" role="group" aria-label="Speed">
              {[true, false].map((s) => (
                <button
                  key={String(s)}
                  type="button"
                  aria-pressed={slow === s}
                  onClick={() => setSlow(s)}
                  className={`min-h-11 rounded-full px-4 text-[15px] font-bold ${slow === s ? 'bg-ink text-bg' : 'text-ink'}`}
                >
                  {s ? 'Slow' : 'Normal'}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* What to learn */}
      <section aria-labelledby="what-to-learn" className="flex flex-col gap-3.5 rounded-[28px] border border-line bg-surface px-5 pt-4 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="what-to-learn" className="mr-3 font-serif text-[22px] font-bold">
            What to learn
          </h2>
          {categories.map((c) => (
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
        <div className="flex gap-3 overflow-x-auto pb-1">
          {words.map((w) => {
            const current = w.id === signId
            const learned = gotIt.has(w.id)
            return (
              <button
                key={w.id}
                type="button"
                aria-current={current || undefined}
                onClick={() => goTo(w.id)}
                className={`flex min-h-20 shrink-0 flex-col items-start justify-center gap-0.5 rounded-[18px] px-4 text-left ${
                  w.kind === 'word' ? 'w-40' : 'w-20 items-center'
                } ${
                  current
                    ? 'bg-accent text-on-accent ring-3 ring-accent ring-offset-3 ring-offset-surface'
                    : learned
                      ? 'bg-primary text-on-primary'
                      : 'border border-line bg-bg text-ink'
                }`}
              >
                <span className="flex items-center gap-1.5 text-[17px] font-bold">
                  {learned && !current && <Check size={16} strokeWidth={3} aria-label="Learned" />}
                  {w.en}
                </span>
                {w.kind === 'word' && (
                  <span lang="hi" className="text-[15px]">
                    {w.hi}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
