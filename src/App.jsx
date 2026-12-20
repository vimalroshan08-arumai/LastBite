import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AppProvider } from './state/AppContext.jsx'
import { useApp } from './state/useApp.js'
import {
  AccountTypePage,
  ForgotPasswordPage,
  LandingPage,
  LegalPlaceholderPage,
  OnboardingPage,
  PublicBrowsePage,
  PublicListingDetailPage,
  RegisterPage,
  ResetPasswordPage,
  SignInPage,
} from './pages/PublicPages.jsx'
import { WorkspaceGuard } from './components/Workspace.jsx'
import { AssistantWidget } from './components/AssistantWidget.jsx'
import { PwaInstallBanner } from './pwa/PwaInstall.jsx'
import './App.css'

const AdminDashboardPage = lazy(() => import('./pages/AdminPage.jsx').then(({ AdminDashboardPage }) => ({ default: AdminDashboardPage })))
const loadShopperPages = () => import('./pages/ShopperPages.jsx')
const loadShopPages = () => import('./pages/ShopPages.jsx')
const lazyPage = (loadModule, exportName) => lazy(() => loadModule().then((module) => ({ default: module[exportName] })))
const BrowsePage = lazyPage(loadShopperPages, 'BrowsePage')
const FavoritesPage = lazyPage(loadShopperPages, 'FavoritesPage')
const ListingDetailPage = lazyPage(loadShopperPages, 'ListingDetailPage')
const OrderDetailPage = lazyPage(loadShopperPages, 'OrderDetailPage')
const OrdersPage = lazyPage(loadShopperPages, 'OrdersPage')
const ReservationPage = lazyPage(loadShopperPages, 'ReservationPage')
const ReservationSuccessPage = lazyPage(loadShopperPages, 'ReservationSuccessPage')
const ShopperHomePage = lazyPage(loadShopperPages, 'ShopperHomePage')
const ShopperImpactPage = lazyPage(loadShopperPages, 'ShopperImpactPage')
const ShopperProfilePage = lazyPage(loadShopperPages, 'ShopperProfilePage')
const ListingFormPage = lazyPage(loadShopPages, 'ListingFormPage')
const ShopDashboardPage = lazyPage(loadShopPages, 'ShopDashboardPage')
const ShopImpactPage = lazyPage(loadShopPages, 'ShopImpactPage')
const ShopListingsPage = lazyPage(loadShopPages, 'ShopListingsPage')
const ShopOrdersPage = lazyPage(loadShopPages, 'ShopOrdersPage')
const ShopProfilePage = lazyPage(loadShopPages, 'ShopProfilePage')

function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <Suspense fallback={<div className="chart-loading" role="status" aria-live="polite">Loading page…</div>}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/browse" element={<PublicBrowsePage />} />
            <Route path="/listing/:listingId" element={<PublicListingDetailPage />} />
            <Route path="/reserve/:listingId" element={<ReservationGuard />} />
            <Route path="/legal/:document" element={<LegalPlaceholderPage />} />
            <Route path="/get-started" element={<AccountTypePage />} />
            <Route path="/login" element={<Navigate to="/sign-in" replace />} />
            <Route path="/signin" element={<Navigate to="/sign-in" replace />} />
            <Route path="/signup" element={<Navigate to="/get-started" replace />} />
            <Route path="/register" element={<Navigate to="/register/shopper" replace />} />
            <Route path="/sign-in" element={<SignInPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/register/:role" element={<RegisterPage />} />
            <Route path="/onboarding/:role" element={<OnboardingGuard />} />
            <Route path="/shopper" element={<WorkspaceGuard role="shopper" />}>
              <Route index element={<ShopperHomePage />} />
              <Route path="browse" element={<BrowsePage />} />
              <Route path="listing/:listingId" element={<ListingDetailPage />} />
              <Route path="reserve/:listingId" element={<ReservationPage />} />
              <Route path="reservation-success" element={<ReservationSuccessPage />} />
              <Route path="orders" element={<OrdersPage />} />
              <Route path="orders/:orderId" element={<OrderDetailPage />} />
              <Route path="favorites" element={<FavoritesPage />} />
              <Route path="impact" element={<ShopperImpactPage />} />
              <Route path="profile" element={<ShopperProfilePage />} />
            </Route>
            <Route path="/shop" element={<WorkspaceGuard role="shop" />}>
              <Route index element={<ShopDashboardPage />} />
              <Route path="listings" element={<ShopListingsPage />} />
              <Route path="listings/new" element={<ListingFormPage />} />
              <Route path="orders" element={<ShopOrdersPage />} />
              <Route path="impact" element={<ShopImpactPage />} />
              <Route path="profile" element={<ShopProfilePage />} />
            </Route>
            <Route path="/admin" element={<AdminGuard />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <ApiErrorBanner />
        <PwaInstallBanner />
        <AssistantWidget />
        <Toaster position="top-center" toastOptions={{ duration: 2800 }} />
      </AppProvider>
    </BrowserRouter>
  )
}

function ApiErrorBanner() {
  const { apiError, ready } = useApp()
  const { pathname } = useLocation()
  const pageShowsServiceError = pathname === '/' || pathname === '/browse' || pathname === '/shopper/browse'
  if (!ready || !apiError || pageShowsServiceError) return null
  return <div className="api-error-banner" role="alert">LastBite could not load current service data: {apiError}</div>
}

function ReservationGuard() {
  const { user, ready, workspaceLoading } = useApp()
  const location = useLocation()
  if (!ready || workspaceLoading) return <div className="chart-loading">Connecting to LastBite…</div>
  if (!user) return <Navigate to="/sign-in?role=shopper" replace state={{ from: location.pathname }} />
  if (user.role !== 'shopper') return <Navigate to="/shop" replace />
  return <ReservationPage />
}

function AdminGuard() {
  const { user, ready, workspaceLoading } = useApp()
  const location = useLocation()
  if (!ready || workspaceLoading) return <div className="chart-loading">Connecting to LastBite…</div>
  if (!user) return <Navigate to="/sign-in?role=admin" replace state={{ from: location.pathname }} />
  if (user.role !== 'admin') return <Navigate to={user.role === 'shop' ? '/shop' : '/shopper'} replace />
  return (
    <Suspense fallback={<div className="chart-loading" role="status">Loading admin workspace…</div>}>
      <AdminDashboardPage />
    </Suspense>
  )
}

function OnboardingGuard() {
  const { role } = useParams()
  const { user, ready, workspaceLoading } = useApp()
  const expectedRole = role === 'shop' ? 'shop' : 'shopper'
  if (!ready || workspaceLoading) return <div className="chart-loading">Connecting to LastBite…</div>
  if (!user) return <Navigate to={`/sign-in?role=${expectedRole}`} replace />
  if (user.role !== expectedRole) return <Navigate to={user.role === 'shop' ? '/shop' : '/shopper'} replace />
  return <OnboardingPage />
}

export default App
