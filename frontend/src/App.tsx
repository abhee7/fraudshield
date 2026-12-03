import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Skeleton } from '@/components/ui'
import { HealthContext } from '@/hooks/healthContext'
import { useHealth } from '@/hooks/useHealth'
import AppLayout from '@/layouts/AppLayout'
import NotFoundPage from '@/pages/NotFoundPage'

// Route-level code splitting keeps the initial bundle small.
const DashboardPage = lazy(() => import('@/pages/DashboardPage'))
const DetectPage = lazy(() => import('@/pages/DetectPage'))
const TransactionsPage = lazy(() => import('@/pages/TransactionsPage'))
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage'))
const ModelsPage = lazy(() => import('@/pages/ModelsPage'))
const AboutPage = lazy(() => import('@/pages/AboutPage'))
// Dev-only living style guide; tree-shaken from production builds.
const DesignSystemPage = import.meta.env.DEV ? lazy(() => import('@/pages/DesignSystemPage')) : null

function PageFallback() {
  return (
    <div className="space-y-4" aria-busy="true">
      <Skeleton className="h-10 w-64" />
      <Skeleton className="h-40" />
      <Skeleton className="h-72" />
      <span className="sr-only">Loading page…</span>
    </div>
  )
}

const page = (node: ReactNode) => <Suspense fallback={<PageFallback />}>{node}</Suspense>

export default function App() {
  // GET /api/health, polled every 30 s; drives the header StatusPill and page-level callouts.
  const health = useHealth(30_000)

  return (
    <HealthContext.Provider value={health}>
      <BrowserRouter>
        <Routes>
          <Route
            element={
              <AppLayout online={health.online} modelLoaded={health.modelLoaded} modelName={health.health?.model_name} />
            }
          >
            <Route index element={page(<DashboardPage />)} />
            <Route path="detect" element={page(<DetectPage />)} />
            <Route path="transactions" element={page(<TransactionsPage />)} />
            <Route path="analytics" element={page(<AnalyticsPage />)} />
            <Route path="models" element={page(<ModelsPage />)} />
            <Route path="about" element={page(<AboutPage />)} />
            {DesignSystemPage ? <Route path="design" element={page(<DesignSystemPage />)} /> : null}
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </HealthContext.Provider>
  )
}
