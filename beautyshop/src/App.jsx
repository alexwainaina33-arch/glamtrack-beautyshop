import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import { Toaster } from 'react-hot-toast'
import { AuthProvider, useAuth } from './context/AuthContext'
import Layout from './components/Layout'
import LoginPage from './pages/LoginPage'
import TutorialPage from './pages/TutorialPage'
import PricingPage from './pages/PricingPage'
import DashboardPage from './pages/DashboardPage'
import POSPage from './pages/POSPage'
import ProductsPage from './pages/ProductsPage'
import InventoryPage from './pages/InventoryPage'
import SalesPage from './pages/SalesPage'
import ExpensesPage from './pages/ExpensesPage'
import CustomersPage from './pages/CustomersPage'
import SuppliersPage from './pages/SuppliersPage'
import AnalyticsPage from './pages/AnalyticsPage'
import BarcodeLabelsPage from './pages/BarcodeLabelsPage'
import ReconciliationPage from './pages/ReconciliationPage'
import SettingsPage from './pages/SettingsPage'
import AppointmentsPage from './pages/AppointmentsPage'
import StaffPage from './pages/StaffPage'
import ReviewsPage from './pages/ReviewsPage'
import GalleryPage from './pages/GalleryPage'
import PaymentSuccessPage from './pages/PaymentSuccessPage'
import BookingPage from './pages/BookingPage'
import ShopPage from './pages/ShopPage'
import ReceiptPublicPage from './pages/ReceiptPublicPage'
import NotFoundPage from './pages/NotFoundPage'
import InstallBanner from './components/InstallBanner'
import RoleGuard from './components/RoleGuard'
import PlanGuard from './components/PlanGuard'
import ProfilePage from './pages/ProfilePage'
const ReportsPage = lazy(() => import('./pages/ReportsPage'))

function LandingRedirect() {
  window.location.replace('/landing.html')
  return null
}

function RoleBasedRedirect() {
  const { role, loading, needsShop } = useAuth()

  if (loading) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'100vh' }}>
      <div className="spinner" />
    </div>
  )

  // A confirmed account without a shop needs to reach
  // the dashboard where the existing shop setup wizard lives.
  if (needsShop) {
    return <Navigate to="/app/dashboard" replace />
  }

  if (role === null) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'100vh' }}>
      <div className="spinner" />
    </div>
  )

  return <Navigate to={role === 'cashier' ? '/app/pos' : '/app/dashboard'} replace />
}

function Protected({ children }) {
  const { admin, loading, shopLoadError, loadShop } = useAuth()

  if (loading) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'100vh', background:'#fdf5f7' }}>
      <div style={{ textAlign:'center' }}>
        <div className="spinner" style={{ margin:'0 auto 16px' }} />
        <p style={{ fontFamily:'Playfair Display,serif', color:'#8b2550', fontSize:20 }}>SalesTrack</p>
        <p style={{ color:'#777', fontSize:13 }}>Verifying your shop...</p>
      </div>
    </div>
  )

  if (!admin) return <Navigate to="/login" replace />

  if (shopLoadError) return (
    <div style={{
      minHeight:'100vh',
      display:'flex',
      alignItems:'center',
      justifyContent:'center',
      padding:24,
      background:'#fdf5f7',
      fontFamily:'Arial,sans-serif',
    }}>
      <div style={{
        width:'100%',
        maxWidth:440,
        padding:32,
        borderRadius:16,
        background:'#fff',
        boxShadow:'0 8px 32px rgba(0,0,0,0.08)',
        textAlign:'center',
      }}>
        <div style={{ fontSize:36, marginBottom:12 }}>⚠️</div>

        <h2 style={{
          margin:'0 0 12px',
          color:'#8b2550',
          fontFamily:'Playfair Display,serif',
          fontSize:24,
        }}>
          Unable to verify your shop
        </h2>

        <p style={{
          color:'#666',
          fontSize:14,
          lineHeight:1.6,
          margin:'0 0 12px',
        }}>
          We could not confirm your shop details. Your business data has not
          been changed. Please check your internet connection and try again.
        </p>

        <p style={{
          color:'#999',
          fontSize:12,
          lineHeight:1.5,
          margin:'0 0 22px',
          overflowWrap:'anywhere',
        }}>
          {shopLoadError}
        </p>

        <button
          type="button"
          onClick={() => loadShop(admin.id)}
          style={{
            width:'100%',
            border:0,
            borderRadius:9,
            padding:'13px 20px',
            background:'#8b2550',
            color:'#fff',
            fontSize:15,
            fontWeight:600,
            cursor:'pointer',
          }}
        >
          Retry verification
        </button>

        <p style={{ color:'#aaa', fontSize:11, margin:'16px 0 0' }}>
          If the problem continues, contact SalesTrack support.
        </p>
      </div>
    </div>
  )

  return children
}

function AppRoutes() {
  return (
    <Routes>
      {/* Root → landing page */}
      <Route path="/" element={<LandingRedirect />} />

      {/* Public — no auth needed */}
      <Route path="/login"           element={<LoginPage />} />
      <Route path="/tutorial"        element={<TutorialPage />} />
      <Route path="/pricing"         element={<PricingPage />} />
      <Route path="/payment-success" element={<PaymentSuccessPage />} />

      {/* Protected app */}
      <Route path="/app" element={<Protected><Layout /></Protected>}>
        <Route index element={<RoleBasedRedirect />} />
        <Route path="dashboard"    element={<DashboardPage />} />
        <Route path="pos"          element={<POSPage />} />
        <Route path="products"     element={<ProductsPage />} />
        <Route
  path="inventory"
  element={
    <RoleGuard allow={['owner','manager','cashier','viewer']}>
      <InventoryPage />
    </RoleGuard>
  }
/>
        <Route path="sales"        element={<SalesPage />} />
        <Route path="expenses"     element={<RoleGuard allow={['owner','manager']}><ExpensesPage /></RoleGuard>} />
        <Route path="reports"      element={<RoleGuard allow={['owner','manager','viewer']}><Suspense fallback={<div style={{ display:'flex', justifyContent:'center', padding:48 }}><div className="spinner" /></div>}><ReportsPage /></Suspense></RoleGuard>} />
        <Route path="customers"    element={<CustomersPage />} />
        <Route path="suppliers"    element={<RoleGuard allow={['owner','manager']}><SuppliersPage /></RoleGuard>} />
        <Route path="analytics"    element={<RoleGuard allow={['owner','manager','viewer']}><PlanGuard requiredPlan="growth"><AnalyticsPage /></PlanGuard></RoleGuard>} />
        <Route path="labels"       element={<RoleGuard allow={['owner','manager']}><BarcodeLabelsPage /></RoleGuard>} />
        <Route path="reconcile"    element={<RoleGuard allow={['owner','manager']}><ReconciliationPage /></RoleGuard>} />
        <Route path="settings"     element={<RoleGuard allow={['owner']}><SettingsPage /></RoleGuard>} />
        <Route path="appointments" element={<PlanGuard requiredPlan="growth"><AppointmentsPage /></PlanGuard>} />
         <Route path="staff"        element={<RoleGuard allow={['owner','manager']}><PlanGuard requiredPlan="growth"><StaffPage /></PlanGuard></RoleGuard>} />
        <Route path="reviews"      element={<RoleGuard allow={['owner','manager']}><ReviewsPage /></RoleGuard>} />
        <Route path="gallery"      element={<RoleGuard allow={['owner','manager']}><GalleryPage /></RoleGuard>} />
        <Route path="profile"      element={<ProfilePage />} />
      </Route>

      {/* Public booking page — no auth */}
      <Route path="/book/:slug"     element={<BookingPage />} />

      {/* Public shop page — full catalogue */}
      <Route path="/shop/:slug"     element={<ShopPage />} />

      {/* Public digital receipt — accessed via share_token */}
      <Route path="/receipt/:token" element={<ReceiptPublicPage />} />

      {/* 404 */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
        <Toaster
          position="top-right"
          toastOptions={{
            style:{ fontFamily:'Nunito,sans-serif', fontSize:14, borderRadius:12 },
            success:{ iconTheme:{ primary:'#c8456a', secondary:'#fff' } }
          }}
        />
        <InstallBanner />
      </AuthProvider>
    </BrowserRouter>
  )
}