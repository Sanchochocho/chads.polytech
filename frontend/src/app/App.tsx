import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './AuthContext';
import { Layout } from '../components/Layout';
import { HomePage } from '../pages/HomePage';
import { LoginPage } from '../pages/LoginPage';
import { RegisterPage } from '../pages/RegisterPage';
import { LeaderboardPage } from '../pages/LeaderboardPage';
import { ProfilePage } from '../pages/ProfilePage';
import { NewBattlePage } from '../pages/NewBattlePage';
import { BattlePage } from '../pages/BattlePage';
import { ResultPage } from '../pages/ResultPage';
import { LoadingScreen } from '../components/ui';

function AppRoutes() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  return <Layout>
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/register" element={user ? <Navigate to="/" replace /> : <RegisterPage />} />
      <Route path="/leaderboard" element={<LeaderboardPage />} />
      <Route path="/profile/:id" element={<ProfilePage />} />
      <Route path="/battles/new" element={user ? <NewBattlePage /> : <Navigate to="/login" replace />} />
      <Route path="/battles/:id" element={user ? <BattlePage /> : <Navigate to="/login" replace />} />
      <Route path="/battles/:id/result" element={user ? <ResultPage /> : <Navigate to="/login" replace />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  </Layout>;
}
export default function App() {
  return <AuthProvider><BrowserRouter><AppRoutes /></BrowserRouter></AuthProvider>;
}
