import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/layout';
import { RequireAuth } from './components/guards';
import { DashboardPage } from './pages/dashboard';
import { LandingPage } from './pages/landing';
import { LoginPage } from './pages/login';
import { ForgotPasswordPage, ResetPasswordPage } from './pages/password';
import { ProfilePage } from './pages/profile';
import { RegisterPage } from './pages/register';
import { VerifyEmailPage } from './pages/verify-email';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<LandingPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="register" element={<RegisterPage />} />
        <Route path="forgot-password" element={<ForgotPasswordPage />} />
        <Route path="reset-password" element={<ResetPasswordPage />} />
        <Route path="verify-email" element={<VerifyEmailPage />} />
        <Route element={<RequireAuth />}>
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
        <Route path="*" element={<p>Page not found.</p>} />
      </Route>
    </Routes>
  );
}
