import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'react-hot-toast'
import { AppProvider } from './state/AppContext.jsx'
import { useApp } from './state/useApp.js'
import {
  AccountTypePage,
  LandingPage,
  LegalPlaceholderPage,
  OnboardingPage,
  PublicBrowsePage,
  PublicListingDetailPage,
  RegisterPage,
  SignInPage,
} from './pages/PublicPages.jsx'
import { WorkspaceGuard } from './components/Workspace.jsx'
import {
  BrowsePage,
  FavoritesPage,
  ListingDetailPage,
  OrderDetailPage,
  OrdersPage,
  ReservationPage,
  ReservationSuccessPage,
  ShopperHomePage,
  ShopperImpactPage,
  ShopperProfilePage,
} from './pages/ShopperPages.jsx'
import {
  AdminPlaceholderPage,
  ListingFormPage,
  ShopDashboardPage,
  ShopImpactPage,
  ShopListingsPage,
  ShopOrdersPage,
  ShopProfilePage,
} from './pages/ShopPages.jsx'
import './App.css'

function App() {
  return (
    <BrowserRouter>
      <AppProvider>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/browse" element={<PublicBrowsePage />} />
          <Route path="/listing/:listingId" element={<PublicListingDetailPage />} />
          <Route path="/reserve/:listingId" element={<ReservationGuard />} />
          <Route path="/legal/:document" element={<LegalPlaceholderPage />} />
          <Route path="/get-started" element={<AccountTypePage />} />
          <Route path="/sign-in" element={<SignInPage />} />
          <Route path="/register/:role" element={<RegisterPage />} />
          <Route path="/onboarding/:role" element={<OnboardingPage />} />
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
          <Route path="/admin" element={<AdminPlaceholderPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Toaster position="top-center" toastOptions={{ duration: 2800 }} />
      </AppProvider>
    </BrowserRouter>
  )
}

function ReservationGuard() {
  const { user } = useApp()
  if (!user) return <Navigate to="/sign-in?role=shopper" replace />
  if (user.role !== 'shopper') return <Navigate to="/shop" replace />
  return <ReservationPage />
}

export default App
