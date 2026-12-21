import { BrowserRouter, Routes, Route } from 'react-router-dom'
import { AuthProvider } from '@/contexts/AuthContext'
import { Layout } from '@/components/layout/Layout'
import { Dashboard2 } from '@/pages/Dashboard2'
import { Dashboard } from '@/pages/Dashboard'
import { Explorer } from '@/pages/Explorer'
import { YieldCurve } from '@/pages/YieldCurve'
import { Chat } from '@/pages/Chat'
import { Calculator } from '@/pages/Calculator'
import { CurveComparison } from '@/pages/CurveComparison'
import { Alerts } from '@/pages/Alerts'

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* New single-page terminal layout — no shared Layout/Navbar shell. */}
          <Route index element={<Dashboard2 />} />
          <Route path='calculator' element={<Calculator />} />
          <Route path='curve' element={<CurveComparison />} />
          <Route path='alerts' element={<Alerts />} />

          {/* Old multi-page routes, kept temporarily for comparison during
              the redesign rollout — remove in a follow-up PR. */}
          <Route element={<Layout />}>
            <Route path='dashboard' element={<Dashboard />} />
            <Route path='explorer' element={<Explorer />} />
            <Route path='yield-curve' element={<YieldCurve />} />
            <Route path='chat' element={<Chat />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
