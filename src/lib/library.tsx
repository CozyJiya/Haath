import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { SignClassifier } from './classifier'
import { SequenceClassifier } from './sequence'
import { deleteSign, loadAll, saveSign } from './db'
import type { Frame, SignData, SignPack } from './types'

/** Most samples kept per sign; older takes drop off first. */
const MAX_SAMPLES = 600

interface Library {
  ready: boolean
  signs: Map<string, SignData>
  classifier: SignClassifier
  /** Recognises moving signs as a whole (greetings and other words learned from videos). */
  sequencer: SequenceClassifier
  addTake: (id: string, samples: number[][], demo: { aspect: number; frames: Frame[] }) => Promise<void>
  setDemo: (id: string, demo: { aspect: number; frames: Frame[] }) => Promise<void>
  removeSign: (id: string) => Promise<void>
  exportPack: () => SignPack
  importPack: (pack: unknown) => Promise<number>
}

const Ctx = createContext<Library | null>(null)

function isPack(p: unknown): p is SignPack {
  return (
    typeof p === 'object' &&
    p !== null &&
    (p as SignPack).format === 'haath-sign-pack' &&
    Array.isArray((p as SignPack).signs)
  )
}

/**
 * Holds every recorded sign. On first load it also reads /signs/pack.json, so a sign pack
 * recorded by an ISL signer can ship with the site; anything recorded in this browser wins.
 */
export function LibraryProvider({ children }: { children: ReactNode }) {
  const [signs, setSigns] = useState<Map<string, SignData>>(new Map())
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const merged = new Map<string, SignData>()
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}signs/pack.json`)
        if (res.ok) {
          const pack: unknown = await res.json()
          if (isPack(pack)) for (const s of pack.signs) merged.set(s.id, s)
        }
      } catch {
        /* no bundled pack: fine */
      }
      try {
        for (const s of await loadAll()) merged.set(s.id, s)
      } catch {
        /* IndexedDB blocked (some private modes): recordings won't persist */
      }
      if (!cancelled) {
        setSigns(merged)
        setReady(true)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const put = useCallback(async (sign: SignData) => {
    setSigns((m) => new Map(m).set(sign.id, sign))
    try {
      await saveSign(sign)
    } catch {
      /* keep in memory for this visit */
    }
  }, [])

  const addTake = useCallback<Library['addTake']>(
    async (id, samples, demo) => {
      const prev = signs.get(id)
      await put({
        id,
        samples: [...(prev?.samples ?? []), ...samples].slice(-MAX_SAMPLES),
        takes: (prev?.takes ?? 0) + 1,
        demo: prev?.demo ?? demo,
        updatedAt: Date.now(),
      })
    },
    [signs, put],
  )

  const setDemo = useCallback<Library['setDemo']>(
    async (id, demo) => {
      const prev = signs.get(id)
      if (prev) await put({ ...prev, demo, updatedAt: Date.now() })
    },
    [signs, put],
  )

  const removeSign = useCallback(async (id: string) => {
    setSigns((m) => {
      const next = new Map(m)
      next.delete(id)
      return next
    })
    try {
      await deleteSign(id)
    } catch {
      /* nothing stored */
    }
  }, [])

  const exportPack = useCallback(
    (): SignPack => ({ format: 'haath-sign-pack', version: 1, signs: [...signs.values()] }),
    [signs],
  )

  const importPack = useCallback(
    async (pack: unknown) => {
      if (!isPack(pack)) throw new Error('This file is not a Haath sign pack.')
      for (const s of pack.signs) await put(s)
      return pack.signs.length
    },
    [put],
  )

  const classifier = useMemo(() => new SignClassifier(signs.values()), [signs])
  const sequencer = useMemo(() => new SequenceClassifier(signs.values()), [signs])

  const value = useMemo(
    () => ({ ready, signs, classifier, sequencer, addTake, setDemo, removeSign, exportPack, importPack }),
    [ready, signs, classifier, sequencer, addTake, setDemo, removeSign, exportPack, importPack],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useLibrary() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useLibrary must be used inside LibraryProvider')
  return v
}
