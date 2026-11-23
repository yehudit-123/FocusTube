import React, { useEffect, useState } from 'react';
import {
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router-dom';
import { User, ContentItem } from './types';
import { api, getStoredToken, isNotFoundError, removeStoredToken, setStoredUser } from './services/api';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { Logo } from './components/Logo';
import { RegistrationPrompt } from './components/RegistrationPrompt';
import { VerificationBanner } from './components/VerificationBanner';
import { VerificationModal } from './components/VerificationModal';
import { LoginView } from './views/LoginView';
import { RegisterView } from './views/RegisterView';
import { LibraryView } from './views/LibraryView';
import { MyVideosView } from './views/MyVideosView';
import { WatchView } from './views/WatchView';
import { HistoryView } from './views/HistoryView';
import { ClassesView } from './views/ClassesView';
import { ProfileModal } from './views/ProfileModal';
import { NotFoundView, useTrackPreviousPath } from './views/NotFoundView';
import { PrivacyView } from './views/PrivacyView';
import { TermsView } from './views/TermsView';
import { ForgotPasswordView } from './views/ForgotPasswordView';
import { ResetPasswordView } from './views/ResetPasswordView';
import { QuizView } from './views/QuizView';
import { AccessibilityWidget } from './components/AccessibilityWidget';

interface AppProps {
  currentUser: User | null;
  onLogout: () => void;
  onUserUpdated: (user: User) => void;
  onAccountDeleted: () => void;
}

interface RouteState {
  from?: {
    pathname?: string;
  };
}

interface WatchRouteState {
  item?: ContentItem;
}

const getReturnPath = (state: unknown): string => {
  const path = (state as RouteState | null)?.from?.pathname;
  return path && path !== '/login' && path !== '/register' ? path : '/library';
};

const LoadingScreen = () => (
  <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center text-slate-400 gap-5" role="status" aria-live="polite">
    <Logo size={96} className="loading-eye text-white" animated />
    <p className="text-sm">טוען את FocusTube...</p>
  </div>
);

function ProtectedRoute({ currentUser }: { currentUser: User | null }) {
  const location = useLocation();
  const navigate = useNavigate();

  if (!currentUser || !getStoredToken()) {
    return (
      <RegistrationPrompt
        onRegister={() => navigate('/register', { state: { from: location } })}
        onClose={() => navigate('/library', { replace: true })}
      />
    );
  }

  return <Outlet />;
}

interface AppLayoutProps extends AppProps {
  onLogin: () => void;
  onRegister: () => void;
}

function AppLayout({
  currentUser,
  onLogout,
  onUserUpdated,
  onAccountDeleted,
  onLogin,
  onRegister,
}: AppLayoutProps) {
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);

  const handleVerified = (updatedUser: User) => {
    onUserUpdated(updatedUser);
    setIsVerifyModalOpen(false);
  };

  return (
    <div className="flex-1 bg-slate-950 text-slate-100 flex flex-col">
      <Navbar
        user={currentUser}
        onLogout={onLogout}
        onOpenProfile={() => setIsProfileModalOpen(true)}
        onLogin={onLogin}
        onRegister={onRegister}
      />
      {currentUser && !currentUser.email_verified && (
        <VerificationBanner onVerifyClick={() => setIsVerifyModalOpen(true)} />
      )}
      <main id="main-content" className="flex-1" tabIndex={-1}>
        <Outlet />
      </main>
      {currentUser && (
        <ProfileModal
          isOpen={isProfileModalOpen}
          user={currentUser}
          onClose={() => setIsProfileModalOpen(false)}
          onUserUpdated={onUserUpdated}
          onAccountDeleted={onAccountDeleted}
          onOpenVerification={() => setIsVerifyModalOpen(true)}
        />
      )}
      {currentUser && isVerifyModalOpen && (
        <VerificationModal
          user={currentUser}
          onClose={() => setIsVerifyModalOpen(false)}
          onVerified={handleVerified}
        />
      )}
    </div>
  );
}

function ClassesPage({ currentUser, onWatchVideo }: {
  currentUser: User;
  onWatchVideo: (item: ContentItem) => void;
}) {
  return <ClassesView currentUserId={currentUser.id} onWatchVideo={onWatchVideo} />;
}

function WatchRoute({
  isAuthenticated,
  onRequireRegistration,
}: {
  isAuthenticated: boolean;
  onRequireRegistration: () => void;
}) {
  const { contentId } = useParams<{ contentId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [contentItem, setContentItem] = useState<ContentItem | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const routeItem = (location.state as WatchRouteState | null)?.item;

  useEffect(() => {
    let active = true;

    if (routeItem && routeItem.id === contentId) {
      setContentItem(routeItem);
      setError(null);
      return () => {
        active = false;
      };
    }

    setContentItem(null);
    setError(null);
    setNotFound(false);
    if (!contentId) {
      setError('לא צוין סרטון לצפייה');
      return () => {
        active = false;
      };
    }

    api.getContentItem(contentId)
      .then((item) => {
        if (active) setContentItem(item);
      })
      .catch((err: Error) => {
        if (!active) return;
        if (isNotFoundError(err)) setNotFound(true);
        else setError(err.message || 'לא ניתן לטעון את הסרטון');
      });

    return () => {
      active = false;
    };
  }, [contentId, routeItem]);

  if (notFound) return <NotFoundView />;

  if (error) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-5">
        <p role="alert" className="text-rose-300">{error}</p>
        <button
          onClick={() => navigate('/library')}
          className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium"
        >
          חזרה לספרייה
        </button>
      </div>
    );
  }

  if (!contentItem) {
    return (
      <div className="flex items-center justify-center py-24 text-slate-400" role="status">
        טוען סרטון...
      </div>
    );
  }

  return (
    <WatchView
      contentItem={contentItem}
      isAuthenticated={isAuthenticated}
      onRequireRegistration={onRequireRegistration}
      onSessionEnded={(sessionId) => {
        navigate(sessionId ? `/history/${encodeURIComponent(sessionId)}` : '/library');
      }}
    />
  );
}

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [pathname, setPathname] = useState(window.location.pathname);
  const navigate = useNavigate();
  const location = useLocation();
  useTrackPreviousPath();

  useEffect(() => {
    const handlePopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    let active = true;
    const initAuth = async () => {
      if (!getStoredToken()) {
        setIsAuthChecking(false);
        return;
      }

      try {
        const user = await api.getMe();
        if (active) {
          setCurrentUser(user);
          setStoredUser(user);
        }
      } catch {
        removeStoredToken();
        if (active) setCurrentUser(null);
      } finally {
        if (active) setIsAuthChecking(false);
      }
    };

    void initAuth();

    const handleUnauthorized = () => setCurrentUser(null);
    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => {
      active = false;
      window.removeEventListener('auth:unauthorized', handleUnauthorized);
    };
  }, []);

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch (error) {
      console.error('Failed to notify the server about logout:', error);
    }
    removeStoredToken();
    setCurrentUser(null);
    navigate('/login', { replace: true });
  };

  const navigateToLegal = (path: '/privacy' | '/terms') => {
    const currentState = window.history.state;
    const historyState = typeof currentState === 'object' && currentState !== null
      ? currentState
      : {};
    window.history.pushState({ ...historyState, focusTubeLegal: true }, '', path);
    setPathname(path);
  };

  const handleLegalBack = () => {
    const historyState = window.history.state as { focusTubeLegal?: boolean } | null;
    if (historyState?.focusTubeLegal) {
      window.history.back();
      return;
    }

    setPathname('/');
    navigate('/', { replace: true });
  };

  const isLegalPath = pathname === '/privacy' || pathname === '/terms';

  if (isAuthChecking && !isLegalPath) return <LoadingScreen />;

  if (isLegalPath) {
    const legalView = pathname === '/privacy'
      ? <PrivacyView onBack={handleLegalBack} onNavigate={navigateToLegal} />
      : <TermsView onBack={handleLegalBack} onNavigate={navigateToLegal} />;

    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col" dir="rtl">
        <main id="main-content" className="flex-1 flex flex-col" tabIndex={-1}>{legalView}</main>
        <Footer onNavigate={navigateToLegal} />
      </div>
    );
  }

  if (pathname === '/quiz') {
    if (!currentUser) {
      return <Navigate to="/login" replace />;
    }
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col" dir="rtl">
        <main id="main-content" className="flex-1" tabIndex={-1}><QuizView /></main>
        <Footer onNavigate={navigateToLegal} />
      </div>
    );
  }

  const handleStartWatch = (item: ContentItem) => {
    navigate(`/watch/${encodeURIComponent(item.id)}`, { state: { item } });
  };
  const handleRequireLogin = () => {
    navigate('/login', { state: { from: location } });
  };
  const handleRequireRegister = () => {
    navigate('/register', { state: { from: location } });
  };

  const getPublicElement = (view: 'login' | 'register') => {
    if (currentUser) {
      return <Navigate to={getReturnPath(location.state)} replace />;
    }

    if (view === 'login') {
      return (
        <LoginView
          onLoginSuccess={(user) => {
            setCurrentUser(user);
            navigate(getReturnPath(location.state), { replace: true });
          }}
          onNavigateToRegister={() => navigate('/register', { state: location.state })}
          onNavigateToForgotPassword={() => navigate('/forgot-password')}
          onNavigateToLegal={navigateToLegal}
        />
      );
    }

    return (
      <RegisterView
        onRegisterSuccess={(user) => {
          setCurrentUser(user);
          navigate(getReturnPath(location.state), { replace: true });
        }}
        onNavigateToLogin={() => navigate('/login', { state: location.state })}
        onNavigateToLegal={navigateToLegal}
      />
    );
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col" dir="rtl">
      <div className="flex-1 flex flex-col">
        <Routes>
          <Route path="/login" element={getPublicElement('login')} />
          <Route path="/register" element={getPublicElement('register')} />
          {/* Password reset: open whether signed in or not (no redirect, not protected). */}
          <Route
            path="/forgot-password"
            element={<ForgotPasswordView onNavigateToLogin={() => navigate('/login')} />}
          />
          <Route
            path="/reset-password"
            element={
              <ResetPasswordView
                onResetSuccess={(user) => {
                  setCurrentUser(user);
                  navigate('/library', { replace: true });
                }}
                onNavigateToForgotPassword={() => navigate('/forgot-password')}
              />
            }
          />
          <Route
            element={
              <AppLayout
                currentUser={currentUser}
                onLogout={handleLogout}
                onUserUpdated={setCurrentUser}
                onAccountDeleted={handleLogout}
                onLogin={handleRequireLogin}
                onRegister={handleRequireRegister}
              />
            }
          >
            <Route index element={<Navigate to="/library" replace />} />
            <Route
              path="library"
              element={
                <LibraryView
                  onWatchVideo={handleStartWatch}
                  isAuthenticated={Boolean(currentUser)}
                />
              }
            />
            <Route
              path="watch/:contentId"
              element={
                <WatchRoute
                  isAuthenticated={Boolean(currentUser)}
                  onRequireRegistration={handleRequireRegister}
                />
              }
            />
          </Route>
          <Route element={<ProtectedRoute currentUser={currentUser} />}>
            <Route
              element={
                <AppLayout
                  currentUser={currentUser}
                  onLogout={handleLogout}
                  onUserUpdated={setCurrentUser}
                  onAccountDeleted={handleLogout}
                  onLogin={handleRequireLogin}
                  onRegister={handleRequireRegister}
                />
              }
            >
              <Route path="my-videos" element={<MyVideosView onWatchVideo={handleStartWatch} />} />
              <Route path="classes">
                <Route index element={<ClassesPage currentUser={currentUser!} onWatchVideo={handleStartWatch} />} />
                <Route path=":classId" element={<ClassesPage currentUser={currentUser!} onWatchVideo={handleStartWatch} />} />
              </Route>
              <Route path="history" element={<HistoryView />} />
              <Route path="history/:sessionId" element={<HistoryView />} />
              <Route
                path="watch/:contentId"
                element={
                  <WatchRoute
                    isAuthenticated={Boolean(currentUser)}
                    onRequireRegistration={handleRequireRegister}
                  />
                }
              />
                            <Route path="quiz" element={<QuizView />} />
            </Route>
          </Route>
          <Route
            element={
              <AppLayout
                currentUser={currentUser}
                onLogout={handleLogout}
                onUserUpdated={setCurrentUser}
                onAccountDeleted={handleLogout}
                onLogin={handleRequireLogin}
                onRegister={handleRequireRegister}
              />
            }
          >
            <Route path="*" element={<NotFoundView />} />
          </Route>
        </Routes>
      </div>
      {location.pathname !== '/login' && location.pathname !== '/register' && (
        <Footer
          onNavigate={navigateToLegal}
          showSitemap={location.pathname === '/library'}
        />
      )}
      <AccessibilityWidget />
    </div>
  );
}
