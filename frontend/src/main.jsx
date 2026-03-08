import { StrictMode, useCallback, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import './dark-theme.css'
import LandingPage from './components/LandingPage.jsx'

function RootRouter() {
  const [path, setPath] = useState(window.location.pathname)

  useEffect(() => {
    const handlePopState = () => setPath(window.location.pathname)
    window.addEventListener('popstate', handlePopState)

    return () => window.removeEventListener('popstate', handlePopState)
  }, [])

  const navigateToApp = useCallback(() => {
    if (window.location.pathname !== '/app') {
      window.history.pushState({}, '', '/app')
      setPath('/app')
    }
  }, [])

  if (path === '/app') {
    return <App />
  }

  return <LandingPage onEnterApp={navigateToApp} />
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RootRouter />
  </StrictMode>,
)
