import { LibraryProvider } from './lib/library'
import { useRoute } from './lib/router'
import Home from './pages/Home'
import Import from './pages/Import'
import Learn from './pages/Learn'
import Record from './pages/Record'
import Translate from './pages/Translate'

export default function App() {
  const { route: asked, param } = useRoute()
  // Record and Import are tools for adding sign data. They only exist when running Haath
  // locally (npm run dev); the published website shows Home, Translate and Learn.
  const route = !import.meta.env.DEV && (asked === 'record' || asked === 'import') ? 'home' : asked
  return (
    <LibraryProvider>
      {route === 'home' && <Home />}
      {route === 'translate' && <Translate />}
      {route === 'learn' && <Learn key={param ?? ''} initialSign={param} />}
      {import.meta.env.DEV && route === 'record' && <Record key={param ?? ''} initialSign={param} />}
      {import.meta.env.DEV && route === 'import' && <Import />}
    </LibraryProvider>
  )
}
