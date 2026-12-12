import { useRef, useState } from 'react'
import { Download, FolderOpen, Save, X } from 'lucide-react'
import { SiteHeader } from '../components/ui'
import { buildSigns, evaluate, readHands, scanFiles, shuffled, type Item, type Report, type ScannedFolder } from '../lib/dataset'
import { useLibrary } from '../lib/library'
import { href } from '../lib/router'
import { getImageHandLandmarker } from '../lib/vision'
import { getSign } from '../data/vocabulary'
import type { SignPack } from '../lib/types'

const PER_SIGN_OPTIONS = [100, 250, 500, 0] // 0 = all
const TEST_SHARE = 0.2

type Stage =
  | { kind: 'pick' }
  | { kind: 'scanned' }
  | { kind: 'reading'; done: number; total: number; current: string; started: number }
  | { kind: 'testing'; done: number; total: number }
  | { kind: 'done'; report: Report; items: Item[] }

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–')
const signName = (id: string) => getSign(id)?.en ?? id

export default function Import() {
  const library = useLibrary()
  const [folders, setFolders] = useState<ScannedFolder[]>([])
  const [perSign, setPerSign] = useState(250)
  const [stage, setStage] = useState<Stage>({ kind: 'pick' })
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const cancelled = useRef(false)

  const usable = folders.filter((f) => f.signId)
  const skipped = folders.filter((f) => !f.signId)
  const chosenCount = usable.reduce((a, f) => a + (perSign ? Math.min(perSign, f.files.length) : f.files.length), 0)

  const run = async () => {
    setError(null)
    setSaved(false)
    cancelled.current = false
    let landmarker
    try {
      landmarker = await getImageHandLandmarker()
    } catch {
      setError("Hand tracking didn't load. Check your internet connection and try again.")
      return
    }
    // Pick the photos for each sign and decide up front which ones are held out for testing.
    const plan = usable.flatMap((f) => {
      const files = shuffled(f.files)
      const take = perSign ? files.slice(0, perSign) : files
      const nTest = Math.max(1, Math.round(take.length * TEST_SHARE))
      return take.map((file, i) => ({ signId: f.signId!, file, test: i < nTest }))
    })
    const photosPerSign = new Map<string, number>()
    for (const p of plan) photosPerSign.set(p.signId, (photosPerSign.get(p.signId) ?? 0) + 1)

    const items: Item[] = []
    const started = performance.now()
    for (let i = 0; i < plan.length; i++) {
      if (cancelled.current) {
        setStage({ kind: 'scanned' })
        return
      }
      const p = plan[i]
      try {
        const frame = await readHands(landmarker, p.file)
        if (frame) items.push({ signId: p.signId, frame, test: p.test })
      } catch {
        /* unreadable image: skip it */
      }
      if (i % 5 === 0) setStage({ kind: 'reading', done: i + 1, total: plan.length, current: p.signId, started })
    }
    if (!items.length) {
      setError("Haath couldn't find hands in any of these photos.")
      setStage({ kind: 'scanned' })
      return
    }
    const report = await evaluate(items, photosPerSign, (done, total) => setStage({ kind: 'testing', done, total }))
    setStage({ kind: 'done', report, items })
  }

  const pack = (items: Item[]): SignPack => ({ format: 'haath-sign-pack', version: 1, signs: buildSigns(items) })

  const download = (items: Item[]) => {
    const blob = new Blob([JSON.stringify(pack(items))], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'pack.json'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const eta = (s: Extract<Stage, { kind: 'reading' }>) => {
    const perPhoto = (performance.now() - s.started) / s.done
    const secs = Math.round(((s.total - s.done) * perPhoto) / 1000)
    return secs > 90 ? `about ${Math.round(secs / 60)} min left` : `about ${secs} s left`
  }

  return (
    <div className="flex min-h-dvh flex-col gap-5 bg-bg p-3 sm:p-5">
      <SiteHeader active="record" />
      <main className="mx-auto flex w-full max-w-[1000px] flex-col gap-5">
        <div>
          <a href={href('record')} className="font-bold">
            ← Back to Record
          </a>
          <h1 className="mt-2 font-serif text-[clamp(32px,4vw,46px)] leading-tight font-bold">Import a dataset</h1>
          <p className="mt-1 max-w-2xl text-[17px] text-ink-soft">
            Teach Haath from a folder of photos with one sub-folder per sign (for example <code>A</code>, <code>B</code>,{' '}
            <code>1</code>, <code>Thank you</code>). Haath reads the hands in every photo, keeps 20% aside to test itself,
            and tells you how accurate it is.
          </p>
        </div>

        {/* 1. Pick */}
        <section className="flex flex-col gap-4 rounded-[28px] border border-line bg-surface p-6">
          <h2 className="font-serif text-2xl font-bold">1. Choose the dataset folder</h2>
          <label className="flex min-h-13 w-fit cursor-pointer items-center gap-2 rounded-full bg-primary px-6 text-[17px] font-bold text-on-primary">
            <FolderOpen size={20} aria-hidden />
            Choose folder
            <input
              type="file"
              multiple
              className="sr-only"
              disabled={stage.kind === 'reading' || stage.kind === 'testing'}
              {...{ webkitdirectory: '' }}
              onChange={(e) => {
                if (!e.target.files?.length) return
                setFolders(scanFiles(e.target.files))
                setStage({ kind: 'scanned' })
                setError(null)
                e.target.value = ''
              }}
            />
          </label>
          {stage.kind !== 'pick' && (
            <div className="flex flex-col gap-2 text-[15px]">
              <p>
                <strong>
                  Found {usable.reduce((a, f) => a + f.files.length, 0).toLocaleString()} photos for {usable.length} signs.
                </strong>
              </p>
              <p className="flex flex-wrap gap-1.5">
                {usable.map((f) => (
                  <span key={f.folder} className="rounded-lg bg-surface-2 px-2 py-0.5">
                    {signName(f.signId!)} <span className="text-ink-soft">· {f.files.length}</span>
                  </span>
                ))}
              </p>
              {skipped.length > 0 && (
                <p className="text-ink-soft">
                  Skipped {skipped.length} folder{skipped.length === 1 ? '' : 's'} that don't match a Haath sign:{' '}
                  {skipped.map((f) => f.folder).join(', ')}
                </p>
              )}
            </div>
          )}
        </section>

        {/* 2. Run */}
        {stage.kind !== 'pick' && usable.length > 0 && (
          <section className="flex flex-col gap-4 rounded-[28px] border border-line bg-surface p-6">
            <h2 className="font-serif text-2xl font-bold">2. Read the photos and test</h2>
            <fieldset className="flex flex-wrap items-center gap-2" disabled={stage.kind === 'reading' || stage.kind === 'testing'}>
              <legend className="mb-2 text-[15px] text-ink-soft">
                Photos to use per sign. More is more accurate, but slower.
              </legend>
              {PER_SIGN_OPTIONS.map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={perSign === n}
                  onClick={() => setPerSign(n)}
                  className={`min-h-11 rounded-full px-4 font-bold ${perSign === n ? 'bg-ink text-bg' : 'border border-line-strong'}`}
                >
                  {n || 'All'}
                </button>
              ))}
              <span className="ml-2 text-[15px] text-ink-soft">{chosenCount.toLocaleString()} photos in total</span>
            </fieldset>

            {stage.kind === 'reading' || stage.kind === 'testing' ? (
              <div className="flex flex-col gap-2" aria-live="polite">
                <div className="h-3 overflow-hidden rounded-full bg-surface-2">
                  <div
                    className="h-full rounded-full bg-accent transition-[width]"
                    style={{ width: `${(stage.done / stage.total) * 100}%` }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[15px]">
                  {stage.kind === 'reading' ? (
                    <span>
                      Reading photo {stage.done.toLocaleString()} of {stage.total.toLocaleString()} ({signName(stage.current)}) ·{' '}
                      {eta(stage)}
                    </span>
                  ) : (
                    <span>Testing on photos Haath hasn't seen…</span>
                  )}
                  {stage.kind === 'reading' && (
                    <button
                      type="button"
                      onClick={() => (cancelled.current = true)}
                      className="flex min-h-10 items-center gap-1 rounded-full border border-line-strong px-4 font-bold"
                    >
                      <X size={16} aria-hidden /> Cancel
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={run}
                className="min-h-13 w-fit rounded-full bg-accent px-7 text-[17px] font-bold text-on-accent"
              >
                {stage.kind === 'done' ? 'Run again' : 'Start'}
              </button>
            )}
            {error && <p className="rounded-2xl bg-surface-2 p-3">{error}</p>}
          </section>
        )}

        {/* 3. Results */}
        {stage.kind === 'done' && (
          <section className="flex flex-col gap-5 rounded-[28px] border border-line bg-surface p-6" aria-labelledby="results">
            <h2 id="results" className="font-serif text-2xl font-bold">
              3. Results
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-3xl bg-[#27363F] p-5 text-[#EEF0F4]">
                <p className="text-sm font-bold tracking-wider uppercase">Accuracy on unseen photos</p>
                <p className="font-serif text-6xl font-bold">{pct(stage.report.correct, stage.report.tested)}</p>
                <p className="text-[15px]">
                  {stage.report.correct.toLocaleString()} of {stage.report.tested.toLocaleString()} test photos right
                </p>
              </div>
              <div className="rounded-3xl bg-surface-2 p-5">
                <p className="text-sm font-bold tracking-wider uppercase">Hands found</p>
                <p className="font-serif text-6xl font-bold">{pct(stage.report.handsFound, stage.report.photos)}</p>
                <p className="text-[15px]">
                  in {stage.report.photos.toLocaleString()} photos. Photos without a hand found are left out.
                </p>
              </div>
            </div>

            {stage.report.confusions.length > 0 && (
              <div>
                <h3 className="mb-2 text-lg font-bold">Most often mixed up</h3>
                <ul className="flex flex-wrap gap-2">
                  {stage.report.confusions.map((c) => (
                    <li key={`${c.actual}-${c.predicted}`} className="rounded-xl bg-surface-2 px-3 py-1.5 text-[15px]">
                      <strong>{signName(c.actual)}</strong> read as{' '}
                      <strong>{c.predicted === 'none' ? 'nothing' : signName(c.predicted)}</strong> · {c.count}×
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-left text-[15px]">
                <thead>
                  <tr className="border-b border-line text-ink-soft">
                    <th className="py-2 pr-4 font-bold">Sign</th>
                    <th className="py-2 pr-4 font-bold">Photos</th>
                    <th className="py-2 pr-4 font-bold">Hands found</th>
                    <th className="py-2 font-bold">Accuracy</th>
                  </tr>
                </thead>
                <tbody>
                  {stage.report.perSign.map((s) => (
                    <tr key={s.signId} className="border-b border-line">
                      <td className="py-2 pr-4 font-bold">{signName(s.signId)}</td>
                      <td className="py-2 pr-4">{s.photos}</td>
                      <td className="py-2 pr-4">{pct(s.handsFound, s.photos)}</td>
                      <td className="py-2">{pct(s.correct, s.tested)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={saved}
                onClick={async () => {
                  await library.importPack(pack(stage.items))
                  setSaved(true)
                }}
                className="flex min-h-13 items-center gap-2 rounded-full bg-accent px-6 text-[17px] font-bold text-on-accent disabled:opacity-60"
              >
                <Save size={18} aria-hidden />
                {saved ? 'Saved to Haath' : 'Save these signs to Haath'}
              </button>
              <button
                type="button"
                onClick={() => download(stage.items)}
                className="flex min-h-13 items-center gap-2 rounded-full border border-line-strong px-6 text-[17px] font-bold"
              >
                <Download size={18} aria-hidden />
                Download pack.json
              </button>
            </div>
            <p className="text-[15px] text-ink-soft">
              Saving replaces anything already recorded for these signs. To ship them with the website, put the downloaded
              file at <code>public/signs/pack.json</code>.
            </p>
          </section>
        )}

        <p className="text-[14px] text-ink-soft">
          Using someone else's dataset? Check its licence and credit its creators. The alphabet dataset by Prathum Arikeri
          on Kaggle is CC BY-SA 4.0: credit it, and share packs made from it under the same licence.
        </p>
      </main>
    </div>
  )
}
