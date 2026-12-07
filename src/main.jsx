import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import './index.css'
import { DEMO, supabase } from './lib/supabase'
import { DataProvider } from './lib/data'
import Layout from './components/Layout'
import Login from './pages/Login'
import Build from './pages/Build'
import Results from './pages/Results'
import Lookup from './pages/Lookup'
import Backtest from './pages/Backtest'
import Stock from './pages/Stock'
import Status from './pages/Status'
import Learn from './pages/Learn'
import Portfolio from './pages/Portfolio'
import Prospects from './pages/Prospects'
import EtfFinder from './pages/EtfFinder'
import MarketToday from './pages/MarketToday'
import { initLang } from './lib/i18n'
import { LangKey } from './components/LangSwitch'

const arrivedToSetPassword = /type=(invite|recovery)/.test(window.location.hash)

function App() {
  const [session, setSession] = useState(undefined)
  const [setPw, setSetPw] = useState(arrivedToSetPassword)

  useEffect(() => {
    if (DEMO) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      setSession(s)
      if (event === 'PASSWORD_RECOVERY') setSetPw(true)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  if (!DEMO) {
    if (session === undefined) return null
    if (!session) return <Login />
    if (setPw) return <Login mode="setpw" onDone={() => { setSetPw(false); history.replaceState(null, '', '/') }} />
  }

  return (
    <DataProvider>
      <LangKey>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Build />} />
            <Route path="results" element={<Results />} />
            <Route path="lookup" element={<Lookup />} />
            <Route path="portfolio" element={<Portfolio />} />
            <Route path="prospects" element={<Prospects />} />
            <Route path="etfs" element={<EtfFinder />} />
            <Route path="market" element={<MarketToday />} />
            <Route path="backtest" element={<Backtest />} />
            <Route path="stock/:symbol" element={<Stock />} />
            <Route path="status" element={<Status />} />
            <Route path="learn" element={<Learn />} />
            <Route path="*" element={<Build />} />
          </Route>
        </Routes>
      </BrowserRouter>
      </LangKey>
    </DataProvider>
  )
}

initLang().finally(() => createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>))
