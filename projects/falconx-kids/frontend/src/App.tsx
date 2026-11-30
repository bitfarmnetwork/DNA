import { Routes, Route, useLocation } from 'react-router-dom';
import Nav from './components/Nav';
import Footer from './components/Footer';
import ScrollToTop from './scroll';
import Home from './pages/Home';
import Catalog from './pages/Catalog';
import ProductDetail from './pages/ProductDetail';
import Cart from './pages/Cart';
import Checkout from './pages/Checkout';
import Payment from './pages/Payment';
import OrderStatus from './pages/OrderStatus';
import Themes from './pages/Themes';
import HowItWorks from './pages/HowItWorks';
import Faq from './pages/Faq';
import Policy from './pages/Policy';
import NotFound from './pages/NotFound';
import AdminApp from './admin/AdminApp';

export default function App() {
  const { pathname } = useLocation();
  const onAdmin = pathname.startsWith('/admin');

  return (
    <div className={onAdmin ? 'min-h-screen bg-plum-950' : 'flex min-h-screen flex-col'}>
      <ScrollToTop />
      {!onAdmin && <Nav />}
      <main className="flex-1">
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/katalog" element={<Catalog />} />
          <Route path="/produk/:slug" element={<ProductDetail />} />
          <Route path="/cart" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/bayar/:orderId" element={<Payment />} />
          <Route path="/pesanan/:orderId" element={<OrderStatus />} />
          <Route path="/tema" element={<Themes />} />
          <Route path="/cara-beli" element={<HowItWorks />} />
          <Route path="/faq" element={<Faq />} />
          <Route path="/polisi-privasi" element={<Policy kind="privacy" />} />
          <Route path="/polisi-bayaran" element={<Policy kind="payment" />} />
          <Route path="/admin" element={<AdminApp />} />
          <Route path="/admin/:section" element={<AdminApp />} />
          <Route path="/admin/:section/:id" element={<AdminApp />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      {!onAdmin && <Footer />}
    </div>
  );
}
