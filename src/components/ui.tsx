import type { ReactNode, RefObject } from 'react'
import { Camera, Hand, Moon, Sun } from 'lucide-react'
import { href, type Route } from '../lib/router'
import { useTheme } from '../lib/theme'
import type { CameraStatus, TrackerStatus } from '../lib/camera'

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <a href={href('home')} className="flex items-center gap-2.5 text-ink no-underline" aria-label="Haath home">
      <span className="flex size-11 items-center justify-center rounded-full bg-accent text-on-accent">
        <Hand size={22} strokeWidth={2.2} aria-hidden />
      </span>
      {!compact && <span className="font-serif text-[26px] font-bold tracking-tight">Haath</span>}
    </a>
  )
}

export function ThemeToggle({ className = '' }: { className?: string }) {
  const { theme, toggle } = useTheme()
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Switch to day mode' : 'Switch to night mode'}
      title={dark ? 'Day mode' : 'Night mode'}
      className={`flex size-11 items-center justify-center rounded-full border border-line-strong text-ink transition-colors hover:bg-surface-2 ${className}`}
    >
      {dark ? <Sun size={20} aria-hidden /> : <Moon size={20} aria-hidden />}
    </button>
  )
}

const NAV: { route: Route; label: string }[] = [
  { route: 'translate', label: 'Translate' },
  { route: 'learn', label: 'Learn' },
]

export function SiteHeader({ active, right }: { active?: Route; right?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-3 rounded-full border border-line bg-surface py-2 pr-2 pl-2 sm:pl-3">
      <Logo />
      <nav aria-label="Main" className="order-3 flex w-full justify-center gap-1 rounded-full bg-surface-2 p-1 sm:order-none sm:w-auto">
        {NAV.map((n) => (
          <a
            key={n.route}
            href={href(n.route)}
            aria-current={active === n.route ? 'page' : undefined}
            className={`flex min-h-11 items-center rounded-full px-5 text-[15px] font-bold no-underline transition-colors ${
              active === n.route ? 'bg-primary text-on-primary' : 'text-ink hover:bg-surface'
            }`}
          >
            {n.label}
          </a>
        ))}
      </nav>
      <div className="flex items-center gap-2">
        {right}
        <ThemeToggle />
      </div>
    </header>
  )
}

/** The mirrored webcam picture with the hand skeleton drawn on top. */
export function CameraView({
  videoRef,
  canvasRef,
  className = '',
  children,
}: {
  videoRef: RefObject<HTMLVideoElement | null>
  canvasRef: RefObject<HTMLCanvasElement | null>
  className?: string
  children?: ReactNode
}) {
  return (
    <div className={`relative overflow-hidden bg-cam ${className}`}>
      <video ref={videoRef} playsInline muted className="absolute inset-0 size-full -scale-x-100 object-cover" />
      <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 size-full -scale-x-100 object-cover" />
      {children}
    </div>
  )
}

/** What to show over the camera box while the camera or the hand tracker isn't running yet. */
export function CameraGate({
  camera,
  tracker,
  onStart,
  title = 'Turn on your camera',
}: {
  camera: CameraStatus
  tracker: TrackerStatus
  onStart: () => void
  title?: string
}) {
  let body: ReactNode = null
  if (camera === 'off' || camera === 'starting') {
    body = (
      <>
        <p className="font-serif text-2xl font-bold">{title}</p>
        <p className="max-w-xs text-[15px] text-ink-soft">Your video stays on this device. Nothing is uploaded.</p>
        <button
          type="button"
          onClick={onStart}
          disabled={camera === 'starting'}
          className="mt-1 flex min-h-13 items-center gap-2 rounded-full bg-accent px-7 text-[17px] font-bold text-on-accent disabled:opacity-70"
        >
          <Camera size={20} aria-hidden />
          {camera === 'starting' ? 'Starting…' : 'Turn on camera'}
        </button>
      </>
    )
  } else if (camera === 'denied') {
    body = (
      <>
        <p className="font-serif text-2xl font-bold">Camera is blocked</p>
        <p className="max-w-xs text-[15px] text-ink-soft">
          Allow camera access in your browser's address bar, then try again.
        </p>
        <button type="button" onClick={onStart} className="mt-1 min-h-12 rounded-full bg-accent px-6 font-bold text-on-accent">
          Try again
        </button>
      </>
    )
  } else if (camera === 'unavailable') {
    body = (
      <>
        <p className="font-serif text-2xl font-bold">No camera found</p>
        <p className="max-w-xs text-[15px] text-ink-soft">Plug in a webcam, or open Haath on a phone or laptop with one.</p>
      </>
    )
  } else if (tracker === 'loading') {
    body = <p className="text-[16px] font-bold">Loading hand tracking…</p>
  } else if (tracker === 'error') {
    body = (
      <>
        <p className="font-serif text-2xl font-bold">Hand tracking didn't load</p>
        <p className="max-w-xs text-[15px] text-ink-soft">Check your internet connection and reload the page.</p>
      </>
    )
  }
  if (!body) return null
  return (
    <div className="absolute inset-0 flex items-center justify-center p-4">
      <div className="flex max-w-sm flex-col items-center gap-3 rounded-[28px] bg-surface px-8 py-7 text-center text-ink shadow-xl">
        {body}
      </div>
    </div>
  )
}
