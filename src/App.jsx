import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useAuth } from './hooks/useAuth'
import Login  from './pages/Login'
import Painel from './pages/Painel'
import Assinar from './pages/Assinar'

function RotaProtegida({ children }) {
  const { user, loading } = useAuth()
  if (loading) return null
  return user ? children : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login"          element={<Login />} />
        <Route path="/assinar/:token" element={<Assinar />} />
        <Route path="/painel"         element={<RotaProtegida><Painel /></RotaProtegida>} />
        <Route path="*"               element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  )
}
