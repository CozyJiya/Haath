import type { SignData } from './types'

// Recorded signs can be several MB, more than localStorage allows, so they live in IndexedDB.
const DB_NAME = 'haath'
const STORE = 'signs'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode)
    const req = run(t.objectStore(STORE))
    t.oncomplete = () => {
      db.close()
      resolve(req.result)
    }
    t.onerror = () => {
      db.close()
      reject(t.error)
    }
  })
}

export const loadAll = () => tx<SignData[]>('readonly', (s) => s.getAll())
export const saveSign = (sign: SignData) => tx('readwrite', (s) => s.put(sign))
export const deleteSign = (id: string) => tx('readwrite', (s) => s.delete(id))
