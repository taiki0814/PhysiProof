import './index.css';
import './ui.css';
import './game-theme.css';
import React, { lazy, Suspense, useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { isAndroidApp } from './lib/androidApp';
import { hasNativeRunBridge } from './lib/nativeRun';
import { foregroundRequests } from './lib/foregroundRequests';
import { battleNotificationFromSearch } from './lib/battleNotificationNavigation';
import client from './lib/hc';
import AppIcon from './components/AppIcon';
import NativeNotificationsProvider from './components/NativeNotificationsProvider';

// Keep route code out of login/startup. Providers and the native run service
// remain outside Suspense so loading a page does not own their lifecycle.
const DevMenu = lazy(() => import('./pages/DevMenu'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RouteContributionPage = lazy(() => import('./pages/RouteContributionPage'));
const UniformCatalogPage = lazy(() => import('./pages/UniformCatalogPage'));
const AndroidLoginPage = lazy(() => import('./pages/AndroidLoginPage'));
const HealthCheck = lazy(() => import('./pages/HealthCheck'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));

const OnlineRequiredGate = ({ children }: { children: React.ReactNode }) => {
  const [isConnected, setIsConnected] = useState(false);
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    let disposed = false;
    const requests=foregroundRequests(()=>document.visibilityState!=='hidden');

    const checkConnection = async () => {
      if (disposed) return;
      const ticket=requests.begin();
      if(ticket===null)return;
      if (!navigator.onLine) {
        setIsConnected(false);
        setIsChecking(false);
        requests.end(ticket);
        return;
      }
      try {
        const response = await client.api.health.$get({}, {init:{signal:AbortSignal.timeout(10000)}});
        if(!requests.current(ticket))return;
        if (!response.ok) throw new Error('API unavailable');
        const uid = localStorage.getItem('physiproof_test_uid');
        const abandonedSessionId = uid ? localStorage.getItem(`physiproof_run_session_id_${uid}`) : null;
        if (uid && abandonedSessionId && localStorage.getItem(`physiproof_run_is_tracking_${uid}`) !== 'true') {
          await client.api.running.sessions[':id'].$delete({ param: { id: abandonedSessionId } }).catch(() => undefined);
          localStorage.removeItem(`physiproof_run_session_id_${uid}`);
        }
        if (!disposed && requests.current(ticket)) {
          setIsConnected(true);
          setIsChecking(false);
        }
      } catch {
        if (!disposed && requests.current(ticket)) {
          setIsConnected(false);
          setIsChecking(false);
        }
      } finally {
        requests.end(ticket);
      }
    };

    const handleOffline = () => {
      requests.invalidate();
      if(document.visibilityState==='hidden'&&hasNativeRunBridge())return;
      setIsConnected(false);
      setIsChecking(false);
      // The foreground service owns connectivity and invalidation for native runs.
      if(hasNativeRunBridge())return;
      const uid = localStorage.getItem('physiproof_test_uid');
      if (uid) {
        localStorage.removeItem(`physiproof_run_is_tracking_${uid}`);
        localStorage.removeItem(`physiproof_run_route_${uid}`);
        localStorage.removeItem(`physiproof_run_start_time_${uid}`);
        localStorage.removeItem(`physiproof_run_distance_${uid}`);
      }
    };
    const handleOnline = () => { void checkConnection(); };
    const visibilityChanged=()=>{requests.invalidate();if(document.visibilityState!=='hidden')void checkConnection();};

    void checkConnection();
    const interval = window.setInterval(() => { void checkConnection(); }, 30_000);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange',visibilityChanged);
    return () => {
      disposed = true;
      requests.invalidate();
      window.clearInterval(interval);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange',visibilityChanged);
    };
  }, []);

  if (isConnected) return <>{children}</>;
  return (
    <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: '2rem', boxSizing: 'border-box', background: '#070b12', color: '#fff', textAlign: 'center' }}>
      <div style={{ maxWidth: '420px' }}>
        <div style={{ fontSize: '2.5rem' }}><AppIcon name={isChecking ? 'globe' : 'offline'} /></div>
        <h1 style={{ fontSize: '1.2rem' }}>{isChecking ? 'オンライン接続を確認中…' : 'オンライン接続が必要です'}</h1>
        <p style={{ color: '#aab2c0', lineHeight: 1.7, fontSize: '0.9rem' }}>
          foopeは走行の記録と領域の更新にオンライン通信を使います。接続を確認してから再読み込みしてください。オフライン中の記録は保存・後送されません。
        </p>
        <button onClick={() => window.location.reload()} style={{ marginTop: '0.5rem', padding: '0.7rem 1.2rem', border: 0, borderRadius: '10px', background: '#00d4ff', color: '#001015', fontWeight: 800, cursor: 'pointer' }}>再読み込み</button>
      </div>
    </div>
  );
};

// エラー境界（簡易版）
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean, error: any }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: any) {
    return { hasError: true, error };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '2rem', color: 'red', backgroundColor: '#000', minHeight: '100vh' }}>
          <h1>Something went wrong.</h1>
          <pre>{this.state.error?.toString()}</pre>
          <button onClick={() => { localStorage.clear(); window.location.href = '/'; }}>Clear Cache & Restart</button>
        </div>
      );
    }
    return this.props.children;
  }
}

const AuthGuard = ({ children }: { children: React.ReactNode }) => {
  const location = useLocation();
  const user = localStorage.getItem('physiproof_user');
  if (!user || !localStorage.getItem('physiproof_access_token')) {
    const battleId = battleNotificationFromSearch(location.search);
    return <Navigate to={battleId ? `/login?battle_invitation=${battleId}` : '/login'} replace />;
  }
  return <>{children}</>;
};

const AdminGuard = ({ children }: { children: React.ReactNode }) => {
  const user = localStorage.getItem('physiproof_user');
  if (!user || !localStorage.getItem('physiproof_access_token')) {
    return <Navigate to="/login" replace />;
  }
  try {
    const parsed = JSON.parse(user);
    if (parsed.role !== 'admin') {
      return <Navigate to="/dashboard" replace />;
    }
  } catch (e) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

const Root = () => {
  const user = localStorage.getItem('physiproof_user');
  if (!user || !localStorage.getItem('physiproof_access_token')) {
    return <Navigate to="/login" replace />;
  }
  try {
    const parsed = JSON.parse(user);
    if (parsed.role === 'admin') {
      return <Navigate to="/admin" replace />;
    }
  } catch (e) {
    // ignore
  }
  return <Navigate to="/dashboard" replace />;
};

function SessionNotice() {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    const show = () => setExpired(true), hide = () => setExpired(false);
    const changed = (e: StorageEvent) => { if (e.key === 'physiproof_access_token' && e.newValue) setExpired(false); };
    window.addEventListener('physiproof-session-expired', show);
    window.addEventListener('physiproof-session-restored', hide);
    window.addEventListener('storage', changed);
    return () => { window.removeEventListener('physiproof-session-expired', show); window.removeEventListener('physiproof-session-restored', hide); window.removeEventListener('storage', changed); };
  }, []);
  return expired ? <div role="alert" style={{ position:'fixed', top:8, left:8, right:8, zIndex:5000, padding:14, borderRadius:12, background:'#5b2639', color:'#fff', boxShadow:'0 4px 24px #0008' }}>
    ログインの有効期限が切れています。<a href="/login" target={isAndroidApp() ? undefined : '_blank'} rel="noopener noreferrer" style={{ color:'#bff440', display:'inline-block', padding:8 }}>{isAndroidApp() ? 'ログイン画面を開く' : '編集中の画面はそのまま、別タブで再ログイン'}</a>してください。
  </div> : null;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <NativeNotificationsProvider>
      <BrowserRouter>
        <SessionNotice />
        <OnlineRequiredGate>
          <Suspense fallback={<div role="status" style={{ minHeight:'100vh', display:'grid', placeItems:'center', background:'#070b12', color:'#fff' }}>画面を読み込み中…</div>}>
          <Routes>
            <Route path="/" element={<Root />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/contribute-route" element={<RouteContributionPage />} />
            <Route path="/uniform-catalog" element={<UniformCatalogPage />} />
            <Route path="/app-login" element={<AndroidLoginPage />} />
            <Route path="/dashboard" element={<AuthGuard><Dashboard /></AuthGuard>} />
            <Route path="/admin" element={<AdminGuard><AdminDashboard /></AdminGuard>} />
            <Route path="/dev-menu" element={<DevMenu />} />
            <Route path="/health-check" element={<HealthCheck />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
        </OnlineRequiredGate>
      </BrowserRouter>
      </NativeNotificationsProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
