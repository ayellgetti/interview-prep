import { Route, Routes } from 'react-router-dom';
import { AdminLayout } from './components/layout';
import { LoginPage } from './pages/login';
import { OverviewPage } from './pages/overview';
import { UsersPage } from './pages/users';

export function App() {
  return (
    <Routes>
      <Route path="login" element={<LoginPage />} />
      <Route element={<AdminLayout />}>
        <Route index element={<OverviewPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="*" element={<p>Page not found.</p>} />
      </Route>
    </Routes>
  );
}
