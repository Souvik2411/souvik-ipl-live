import { lazy, Suspense, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import type { UserDTO } from '@ipl/shared';
import { useMe } from './lib/queries';
import { AdminConsole } from './pages/AdminConsole';
import { AuthPage } from './pages/AuthPage';
import { Dashboard } from './pages/Dashboard';

// Dev-only design review page; tree-shaken out of production builds.
const CrestGallery = import.meta.env.DEV ? lazy(() => import('./dev/CrestGallery')) : null;

function FullPageSpinner() {
  return (
    <div className="flex min-h-dvh items-center justify-center" role="status" aria-label="Loading">
      <span className="h-8 w-8 animate-spin rounded-full border-4 border-line border-t-brand" />
    </div>
  );
}

/** Renders `children(user)` for a signed-in user, otherwise redirects. */
function Protected({ children, admin = false }: { children: (user: UserDTO) => ReactNode; admin?: boolean }) {
  const me = useMe();
  if (me.isPending) return <FullPageSpinner />;
  if (me.isError) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-6 text-center">
        <p>
          Can't reach the server.{' '}
          <button className="font-bold text-brand underline" onClick={() => me.refetch()}>
            Try again
          </button>
        </p>
      </div>
    );
  }
  if (!me.data) return <Navigate to={admin ? '/admin/login' : '/login'} replace />;
  if (admin && me.data.role !== 'admin') return <Navigate to="/admin/login" replace />;
  return <>{children(me.data)}</>;
}

/** Login/register pages bounce signed-in users to where they belong. */
function GuestOnly({ children, admin = false }: { children: ReactNode; admin?: boolean }) {
  const me = useMe();
  if (me.isPending) return <FullPageSpinner />;
  if (me.data && (!admin || me.data.role === 'admin')) return <Navigate to={admin ? '/admin' : '/'} replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Protected>{(user) => <Dashboard user={user} />}</Protected>} />
      <Route path="/login" element={<GuestOnly><AuthPage mode="login" /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><AuthPage mode="register" /></GuestOnly>} />
      <Route path="/admin" element={<Protected admin>{(user) => <AdminConsole user={user} />}</Protected>} />
      <Route path="/admin/login" element={<GuestOnly admin><AuthPage mode="admin" /></GuestOnly>} />
      {CrestGallery && <Route path="/dev/crests" element={<Suspense><CrestGallery /></Suspense>} />}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
