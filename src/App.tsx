import { useState, useEffect, lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

// Code-split pages: each loads on demand, so the initial bundle stays small
const Index = lazy(() => import("./pages/Index"));
const NotFound = lazy(() => import("./pages/NotFound"));
const AuthPage = lazy(() => import("./components/AuthPage"));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const RoomPage = lazy(() => import('./pages/RoomPage'));
const PropertyPage = lazy(() => import('./pages/PropertyPage'));
const HustlerPage = lazy(() => import('./pages/HustlerPage'));
const ManagerPage = lazy(() => import('./pages/ManagerPage'));
const LandingPage = lazy(() => import('./pages/LandingPage'));
import { LANDING_PAGES } from './lib/landingPages';

// Shown while a lazily-loaded page chunk downloads
const PageLoader = () => (
  <div className="min-h-screen flex items-center justify-center bg-gray-50">
    <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-kisu-green" aria-label="Loading" />
  </div>
);

const queryClient = new QueryClient();

const App = () => {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [user, setUser] = useState<any>(null);
  const [viewMode, setViewMode] = useState<'admin' | 'user'>('user'); // Track view mode

  // Check for existing user session on app load
  useEffect(() => {
    const currentUser = localStorage.getItem('currentUser');
    if (currentUser) {
      const userData = JSON.parse(currentUser);
      setIsAuthenticated(true);
      setUser(userData);
      // Set initial view mode based on user type
      setViewMode(userData?.type === 'admin' ? 'admin' : 'user');
    }
  }, []);

  const handleLogin = (userData?: any) => {
    setIsAuthenticated(true);

    // Fall back to the persisted session when a caller does not pass the user
    let resolvedUser = userData;
    if (!resolvedUser) {
      try {
        const stored = localStorage.getItem('currentUser');
        resolvedUser = stored ? JSON.parse(stored) : null;
      } catch {
        resolvedUser = null;
      }
    }

    if (resolvedUser) {
      setUser(resolvedUser);
      // Set initial view mode based on user type
      setViewMode(resolvedUser?.type === 'admin' ? 'admin' : 'user');
    }
  };

  const handleLogout = () => {
    setIsAuthenticated(false);
    setUser(null);
    setViewMode('user');
    localStorage.removeItem('currentUser');
  };

  const handleViewModeChange = (mode: 'admin' | 'user') => {
    setViewMode(mode);
  };

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route
              path="/"
              element={
                isAuthenticated && viewMode === 'admin' ? (
                  <Navigate to="/admin" replace />
                ) : (
                  <Index onLogout={handleLogout} onViewModeChange={handleViewModeChange} user={user} />
                )
              }
            />
            <Route
              path="/login"
              element={
                isAuthenticated ? (
                  <Navigate to={viewMode === 'admin' ? '/admin' : '/'} replace />
                ) : (
                  <AuthPage onLogin={handleLogin} />
                )
              }
            />
            <Route path="/room/:roomId" element={<RoomPage />} />
            <Route path="/property/:slug" element={<PropertyPage />} />
            <Route path="/u/:username" element={<HustlerPage />} />
            <Route path="/manager/:username" element={<ManagerPage />} />
            {/* Keyword landing pages, e.g. /bedsitters-for-rent-in-kisii */}
            {LANDING_PAGES.map((page) => (
              <Route key={page.slug} path={`/${page.slug}`} element={<LandingPage slug={page.slug} />} />
            ))}
            <Route
              path="/admin"
              element={
                isAuthenticated && user?.type === 'admin' ? (
                  <AdminDashboard onLogout={handleLogout} onViewModeChange={handleViewModeChange} />
                ) : isAuthenticated ? (
                  <Navigate to="/" replace />
                ) : (
                  <Navigate to="/" replace />
                )
              }
            />
            {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
