import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { WishlistProvider } from './context/WishlistContext';
import { CompareProvider } from './context/CompareContext';
import ErrorBoundary from './components/ErrorBoundary';
import ProtectedRoute from './components/ProtectedRoute';
import SeoManager from './components/SeoManager';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import MobileBottomNav from './components/MobileBottomNav';
import Toast from './components/Toast';
import AiChatWidget from './components/AiChatWidget';
import CompareBar from './components/CompareBar';
import CompareModal from './components/CompareModal';
import Home from './pages/Home';

const Products = lazy(() => import('./pages/Products'));
const ProductDetails = lazy(() => import('./pages/ProductDetails'));
const Cart = lazy(() => import('./pages/Cart'));
const Wishlist = lazy(() => import('./pages/Wishlist'));
const Checkout = lazy(() => import('./pages/Checkout'));
const OrderSuccess = lazy(() => import('./pages/OrderSuccess'));
const PaymentFailed = lazy(() => import('./pages/PaymentFailed'));
const About = lazy(() => import('./pages/About'));
const Contact = lazy(() => import('./pages/Contact'));
const Login = lazy(() => import('./pages/Login'));
const Logout = lazy(() => import('./pages/Logout'));
const Profile = lazy(() => import('./pages/Profile'));
const Orders = lazy(() => import('./pages/Orders'));
const OrderDetails = lazy(() => import('./pages/OrderDetails'));
const TrackOrder = lazy(() => import('./pages/TrackOrder'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const PolicyPage = lazy(() => import('./pages/PolicyPage'));
const NotFound = lazy(() => import('./pages/NotFound'));

function PageLoader() {
  return (
    <div className="page-loader" role="status" aria-live="polite">
      <span className="page-loader-spinner" aria-hidden="true" />
      <span>Loading page...</span>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ErrorBoundary>
        <ToastProvider>
          <AuthProvider>
            <CartProvider>
              <WishlistProvider>
                <CompareProvider>
                  <div className="app-shell">
                    <a href="#main-content" className="skip-to-content">
                      Skip to main content
                    </a>
                    <SeoManager />
                    <Navbar />
                    <main id="main-content" className="main-content" tabIndex={-1}>
                      <Suspense fallback={<PageLoader />}>
                        <Routes>
                          <Route path="/" element={<Home />} />
                          <Route path="/products" element={<Products />} />
                          <Route path="/category/:slug" element={<Products />} />
                          <Route path="/search" element={<Products />} />
                          <Route path="/products/:id" element={<ProductDetails />} />
                          <Route path="/cart" element={<Cart />} />
                          <Route path="/wishlist" element={<Wishlist />} />
                          <Route path="/login" element={<Login initialMode="login" />} />
                          <Route path="/signup" element={<Login initialMode="signup" />} />
                          <Route path="/forgot-password" element={<Login initialMode="forgot" />} />
                          <Route path="/logout" element={<Logout />} />
                          <Route
                            path="/checkout"
                            element={
                              <ProtectedRoute>
                                <Checkout />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/order-success"
                            element={
                              <ProtectedRoute>
                                <OrderSuccess />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/payment-failed"
                            element={
                              <ProtectedRoute>
                                <PaymentFailed />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/profile"
                            element={
                              <ProtectedRoute>
                                <Profile />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/orders"
                            element={
                              <ProtectedRoute>
                                <Orders />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/orders/:orderId"
                            element={
                              <ProtectedRoute>
                                <OrderDetails />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/track-order"
                            element={
                              <ProtectedRoute>
                                <TrackOrder />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/track-order/:orderId"
                            element={
                              <ProtectedRoute>
                                <TrackOrder />
                              </ProtectedRoute>
                            }
                          />
                          <Route
                            path="/admin"
                            element={
                              <ProtectedRoute adminOnly>
                                <AdminDashboard />
                              </ProtectedRoute>
                            }
                          />
                          <Route path="/about" element={<About />} />
                          <Route path="/contact" element={<Contact />} />
                          <Route path="/privacy-policy" element={<PolicyPage type="privacy" />} />
                          <Route path="/terms-and-conditions" element={<PolicyPage type="terms" />} />
                          <Route path="/shipping-policy" element={<PolicyPage type="shipping" />} />
                          <Route path="/refund-policy" element={<PolicyPage type="refund" />} />
                          <Route path="/returns" element={<PolicyPage type="returns" />} />
                          <Route path="*" element={<NotFound />} />
                        </Routes>
                      </Suspense>
                    </main>
                    <Footer />
                    <MobileBottomNav />
                    <CompareBar />
                    <CompareModal />
                    <AiChatWidget />
                    <Toast />
                  </div>
                </CompareProvider>
              </WishlistProvider>
            </CartProvider>
          </AuthProvider>
        </ToastProvider>
      </ErrorBoundary>
    </BrowserRouter>
  );
}
