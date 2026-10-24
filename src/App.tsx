import { Navigate, Route, Routes } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import { ProtectedLayout } from './features/auth/ProtectedLayout'

const LoginPage = lazy(() =>
  import('./features/auth/LoginPage').then(({ LoginPage }) => ({ default: LoginPage })),
)
const DashboardPage = lazy(() =>
  import('./features/dashboard/DashboardPage').then(({ DashboardPage }) => ({ default: DashboardPage })),
)
const SessionsPage = lazy(() =>
  import('./features/sessions/SessionsPage').then(({ SessionsPage }) => ({ default: SessionsPage })),
)
const SessionFormPage = lazy(() =>
  import('./features/sessions/SessionFormPage').then(({ SessionFormPage }) => ({ default: SessionFormPage })),
)
const RoutinesPage = lazy(() =>
  import('./features/routines/RoutinesPage').then(({ RoutinesPage }) => ({ default: RoutinesPage })),
)
const RoutineFormPage = lazy(() =>
  import('./features/routines/RoutineFormPage').then(({ RoutineFormPage }) => ({ default: RoutineFormPage })),
)

function App() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedLayout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/sessions" element={<SessionsPage />} />
          <Route path="/sessions/new" element={<SessionFormPage />} />
          <Route path="/sessions/:id/edit" element={<SessionFormPage />} />
          <Route path="/routines" element={<RoutinesPage />} />
          <Route path="/routines/new" element={<RoutineFormPage />} />
          <Route path="/routines/:id/edit" element={<RoutineFormPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export default App
