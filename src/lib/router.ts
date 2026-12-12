import { useEffect, useState } from 'react'

export type Route = 'home' | 'translate' | 'learn' | 'record' | 'import'
const ROUTES: Route[] = ['home', 'translate', 'learn', 'record', 'import']

function parse(): { route: Route; param: string | null } {
  const [path, query] = location.hash.replace(/^#\/?/, '').split('?')
  const route = (ROUTES as string[]).includes(path) ? (path as Route) : 'home'
  const param = new URLSearchParams(query ?? '').get('sign')
  return { route, param }
}

/** Tiny hash router so the site works on any static host without server config. */
export function useRoute() {
  const [state, setState] = useState(parse)
  useEffect(() => {
    const onHash = () => {
      setState(parse())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  return state
}

export function href(route: Route, sign?: string) {
  if (route === 'home') return '#/'
  return `#/${route}${sign ? `?sign=${encodeURIComponent(sign)}` : ''}`
}
