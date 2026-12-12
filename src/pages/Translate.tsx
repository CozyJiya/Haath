import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Copy, Delete, Trash2, Video, VideoOff, Volume2, Space } from 'lucide-react'
import { CameraGate, CameraView, Logo, ThemeToggle } from '../components/ui'
import { useCamera, useTracker } from '../lib/camera'
import { hasHands, toFeatures } from '../lib/features'
import { useLibrary } from '../lib/library'
import { SegmentWatcher } from '../lib/segments'
import { toSequence } from '../lib/sequence'
import { href } from '../lib/router'
import { speak } from '../lib/speech'
import { getSign } from '../data/vocabulary'
import type { Frame } from '../lib/types'

/**
 * A letter is added once it has won most of the guesses over the last ~0.4 s. Counting by time
 * (not frames) keeps it quick on slower computers, and a majority vote means one wobbly frame
 * doesn't restart the wait.
 */
const HOLD_MS = 400
const MIN_SHARE = 0.65
const MIN_GUESSES = 3
const MIN_CONFIDENCE = 0.6
/**
 * Letters and numbers are held still. While the hands travel (a moving sign like "good night")
 * a passing open hand can look like "5", so letters only count if the hands moved less than
 * this many palm-lengths during the wait.
 */
const STILL = 0.4

/** Where the hands are (mean wrist, image units) and how big a palm looks. */
function handSpot(f: Frame) {
  const a = f.aspect ?? 1
  const hands = [f.left, f.right].filter(Boolean) as NonNullable<Frame['left']>[]
  let x = 0
  let y = 0
  let palm = 0
  for (const h of hands) {
    x += h[0][0] * a
    y += h[0][1]
    palm += Math.hypot((h[0][0] - h[9][0]) * a, h[0][1] - h[9][1])
  }
  const n = hands.length || 1
  return { x: x / n, y: y / n, palm: palm / n || 0.1, count: hands.length }
}
/** Time without hands before the same sign can be added again (e.g. the double L in "HELLO"). */
const RESET_MS = 350

type Lang = 'en' | 'hi'
const SPACE = ' '

/** Letters and digits join into words; word signs get spaces between them. */
export function tokensToText(tokens: string[], lang: Lang) {
  let out = ''
  let prevKind: string | null = null
  for (const t of tokens) {
    if (t === SPACE) {
      if (out && !out.endsWith(' ')) out += ' '
      prevKind = null
      continue
    }
    const s = getSign(t)
    if (!s) continue
    const text = lang === 'hi' ? s.hi : s.en
    const joins = s.kind !== 'word' && prevKind !== null && prevKind !== 'word'
    out += joins || !out || out.endsWith(' ') ? text : ` ${text}`
    prevKind = s.kind
  }
  return out
}

export default function Translate() {
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const camera = useCamera(videoRef)
  const library = useLibrary()
  const [lang, setLang] = useState<Lang>('en')
  const [tokens, setTokens] = useState<string[]>([])
  const [live, setLive] = useState<{ label: string | null; confidence: number; hands: number; nearest?: string } | null>(null)
  const [copied, setCopied] = useState(false)

  const st = useRef({
    guesses: [] as { t: number; label: string | null; x: number; y: number; palm: number; count: number }[],
    lastAdded: null as string | null,
    handsGoneAt: 0,
    lastUi: 0,
  })
  const classifier = library.classifier
  const sequencer = library.sequencer
  const tokensRef = useRef<string[]>([])
  tokensRef.current = tokens
  /** How many tokens there were when the current movement started. */
  const segStart = useRef(0)

  // Moving signs (greetings…) are judged whole: from when the hands come up until they go down.
  // If one is recognised, it replaces any letters that flickered in while it was being signed.
  const watcher = useMemo(
    () =>
      new SegmentWatcher((seg) => {
        if (!sequencer.size) return
        const v = toSequence(seg)
        const p = v ? sequencer.predict(v) : null
        if (!p?.label || p.confidence < MIN_CONFIDENCE) return
        const start = segStart.current
        // Several letters during the movement means someone was fingerspelling: keep the letters
        if (tokensRef.current.length - start >= 2) return
        const word = p.label
        setTokens((t) => [...t.slice(0, start), word])
        setLive({ label: word, confidence: p.confidence, hands: 2 })
      }),
    [sequencer],
  )

  const onFrame = useCallback(
    (f: Frame) => {
      const s = st.current
      const now = performance.now()
      const was = watcher.watching
      watcher.push(f)
      if (watcher.watching && !was) segStart.current = tokensRef.current.length
      if (!hasHands(f)) {
        s.guesses = []
        s.handsGoneAt ||= now
        if (now - s.handsGoneAt >= RESET_MS) s.lastAdded = null
        if (now - s.lastUi > 120) {
          s.lastUi = now
          setLive(null)
        }
        return
      }
      s.handsGoneAt = 0
      const p = classifier.predict(toFeatures(f))
      s.guesses.push({ t: now, label: p.label && p.confidence >= MIN_CONFIDENCE ? p.label : null, ...handSpot(f) })
      while (s.guesses.length && now - s.guesses[0].t > HOLD_MS) s.guesses.shift()
      // Wait until the window is (almost) full, then add the clear winner
      const span = s.guesses.length ? now - s.guesses[0].t : 0
      if (s.guesses.length >= MIN_GUESSES && span >= HOLD_MS * 0.75) {
        const votes = new Map<string, number>()
        for (const g of s.guesses) if (g.label) votes.set(g.label, (votes.get(g.label) ?? 0) + 1)
        let winner: string | null = null
        let most = 0
        for (const [l, n] of votes)
          if (n > most) {
            most = n
            winner = l
          }
        const latest = s.guesses[s.guesses.length - 1]
        const still = s.guesses.every(
          (g) => g.count === latest.count && Math.hypot(g.x - latest.x, g.y - latest.y) < STILL * latest.palm,
        )
        if (winner && still && most / s.guesses.length >= MIN_SHARE && winner !== s.lastAdded) {
          const added = winner
          s.lastAdded = added
          s.guesses = []
          setTokens((t) => [...t, added])
        }
      }
      if (now - s.lastUi > 120) {
        s.lastUi = now
        setLive({
          label: p.label,
          confidence: p.confidence,
          hands: (f.left ? 1 : 0) + (f.right ? 1 : 0),
          nearest: p.label ? undefined : p.nearest,
        })
      }
    },
    [classifier, watcher],
  )

  const tracker = useTracker({ videoRef, canvasRef, active: camera.status === 'on', withPose: true, onFrame })

  const english = tokensToText(tokens, 'en')
  const hindi = tokensToText(tokens, 'hi')
  const primary = lang === 'en' ? english : hindi
  const secondary = lang === 'en' ? hindi : english
  const liveSign = live?.label ? getSign(live.label) : null
  const nearSign = live?.nearest ? getSign(live.nearest) : null
  const noSigns = library.ready && classifier.size === 0 && sequencer.size === 0

  useEffect(() => {
    if (!copied) return
    const t = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(t)
  }, [copied])

  const dockBtn =
    'flex min-h-12 min-w-12 shrink-0 items-center justify-center gap-2 rounded-full px-3 text-[15px] font-bold text-ink transition-colors hover:bg-surface-2 disabled:opacity-40 sm:px-5'

  return (
    <main className="relative h-dvh min-h-[560px] overflow-hidden bg-cam text-ink">
      <h1 className="sr-only">Translate Indian Sign Language</h1>
      <div className="absolute inset-0">
        <CameraView videoRef={videoRef} canvasRef={canvasRef} className="size-full">
          <CameraGate camera={camera.status} tracker={tracker} onStart={camera.start} title="Turn on your camera to translate" />
        </CameraView>
      </div>

      {/* Top bar */}
      <div className="absolute inset-x-3 top-3 flex flex-wrap items-center justify-between gap-2 sm:inset-x-5 sm:top-5">
        <div className="flex items-center gap-2 rounded-full bg-surface py-1.5 pr-4 pl-1.5">
          <Logo />
          <span className="hidden rounded-full bg-primary px-2.5 py-1 text-[13px] font-bold text-on-primary sm:inline">
            Indian Sign Language
          </span>
        </div>

        {camera.status === 'on' && tracker === 'ready' && (
          <div
            aria-live="polite"
            className="order-3 flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 text-[15px] font-bold text-primary sm:order-none"
          >
            <span className="size-2.5 rounded-full bg-primary" aria-hidden />
            {liveSign ? (
              <>
                Seeing: <span className="font-serif text-xl text-ink">{liveSign.en}</span>
                <span className="font-medium text-ink-soft">{Math.round(live!.confidence * 100)}%</span>
              </>
            ) : live?.hands ? (
              // Not sure: say what it can see, so it's clear what to adjust
              <span className="font-medium text-ink-soft">
                {live.hands === 1 ? '1 hand' : '2 hands'} seen · not sure
                {nearSign && <> (closest: {nearSign.en})</>}
              </span>
            ) : (
              <span className="text-ink-soft">Show a sign…</span>
            )}
          </div>
        )}

        <div className="flex items-center gap-2">
          <div className="flex gap-1 rounded-full bg-surface p-1" role="group" aria-label="Subtitle language">
            {(['en', 'hi'] as const).map((l) => (
              <button
                key={l}
                type="button"
                lang={l}
                aria-pressed={lang === l}
                onClick={() => setLang(l)}
                className={`min-h-10 rounded-full px-4 text-sm font-bold ${lang === l ? 'bg-ink text-bg' : 'text-ink'}`}
              >
                {l === 'en' ? 'English' : 'हिंदी'}
              </button>
            ))}
          </div>
          <div className="rounded-full bg-surface">
            <ThemeToggle className="border-0" />
          </div>
          {camera.status === 'on' && (
            <button
              type="button"
              onClick={camera.stop}
              aria-label="Turn off camera"
              className="flex size-11 items-center justify-center rounded-full bg-surface text-ink"
            >
              <VideoOff size={20} aria-hidden />
            </button>
          )}
          {camera.status === 'off' && (
            <button
              type="button"
              onClick={camera.start}
              aria-label="Turn on camera"
              className="flex size-11 items-center justify-center rounded-full bg-surface text-ink"
            >
              <Video size={20} aria-hidden />
            </button>
          )}
        </div>
      </div>

      {noSigns && camera.status === 'on' && (
        <div className="absolute top-24 left-1/2 w-[min(560px,calc(100%-24px))] -translate-x-1/2 rounded-3xl bg-surface p-5 text-center shadow-xl">
          <p className="font-serif text-xl font-bold">Haath couldn't load its signs</p>
          <p className="mt-1 text-[15px] text-ink-soft">Check your internet connection, then refresh the page.</p>
        </div>
      )}

      {/* Subtitles */}
      <div
        aria-live="polite"
        className="absolute bottom-28 left-1/2 flex w-[min(960px,calc(100%-24px))] -translate-x-1/2 flex-col items-center gap-2 text-center"
      >
        {primary ? (
          <>
            <p lang={lang} className="rounded-xl bg-black/75 px-5 py-2 text-[clamp(24px,3.4vw,40px)] leading-tight font-bold text-[#FAFBFC]">
              {primary}
              <span className="ml-1.5 inline-block h-[0.85em] w-1 translate-y-[0.1em] animate-pulse rounded bg-accent" aria-hidden />
            </p>
            {secondary !== primary && (
              <p lang={lang === 'en' ? 'hi' : 'en'} className="rounded-lg bg-black/75 px-4 py-1.5 text-[clamp(17px,2vw,24px)] font-medium text-beige">
                {secondary}
              </p>
            )}
          </>
        ) : (
          camera.status === 'on' &&
          tracker === 'ready' &&
          !noSigns && (
            <p className="rounded-xl bg-black/60 px-5 py-2 text-lg font-medium text-[#FAFBFC]">
              Your signs will appear here as subtitles
            </p>
          )
        )}
      </div>

      {/* Bottom dock */}
      <nav
        aria-label="Translation controls"
        className="absolute bottom-4 left-1/2 flex max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-full bg-surface p-1.5 shadow-2xl sm:bottom-6"
      >
        <button type="button" className={dockBtn} disabled={!primary} onClick={() => speak(primary, lang)} aria-label="Speak">
          <Volume2 size={20} aria-hidden />
          <span className="hidden sm:inline">Speak</span>
        </button>
        <button
          type="button"
          className={dockBtn}
          disabled={!primary}
          aria-label={copied ? 'Copied' : 'Copy'}
          onClick={() => navigator.clipboard?.writeText(primary).then(() => setCopied(true))}
        >
          <Copy size={18} aria-hidden />
          <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
        </button>
        <button type="button" className={`${dockBtn} hidden md:flex`} disabled={!tokens.length} onClick={() => setTokens((t) => [...t, SPACE])}>
          <Space size={18} aria-hidden />
          Space
        </button>
        <button type="button" className={dockBtn} disabled={!tokens.length} onClick={() => setTokens((t) => t.slice(0, -1))} aria-label="Delete last sign">
          <Delete size={18} aria-hidden />
          <span className="hidden sm:inline">Delete</span>
        </button>
        <button type="button" className={dockBtn} disabled={!tokens.length} onClick={() => setTokens([])} aria-label="Clear all">
          <Trash2 size={18} aria-hidden />
          <span className="hidden sm:inline">Clear</span>
        </button>
        <a
          href={href('learn')}
          className="ml-1 flex min-h-13 items-center gap-2 rounded-full bg-accent px-6 text-[17px] font-bold whitespace-nowrap text-on-accent no-underline"
        >
          <BookOpen size={20} aria-hidden />
          Learn
        </a>
      </nav>
    </main>
  )
}
