import { Route, Routes } from 'react-router';
import { AppShell } from './components/AppShell.jsx';
import Home from './pages/Home.jsx';
import Menu from './pages/Menu.jsx';
import Contact from './pages/Contact.jsx';
import Faq from './pages/Faq.jsx';
import Order from './pages/Order.jsx';
import Thanks from './pages/Thanks.jsx';
import Track from './pages/Track.jsx';
import Receipt from './pages/Receipt.jsx';
import AdminShell from './pages/admin/AdminShell.jsx';
import AdminLogin from './pages/admin/Login.jsx';
import AdminOrders from './pages/admin/Orders.jsx';
import AdminOrderDetail from './pages/admin/OrderDetail.jsx';
import AdminRequests from './pages/admin/Requests.jsx';
import AdminMenu from './pages/admin/MenuManager.jsx';
import AdminSettings from './pages/admin/Settings.jsx';
import AdminCustomers from './pages/admin/Customers.jsx';
import AdminMedia from './pages/admin/Media.jsx';
import NotFound from './pages/NotFound.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="admin/login" element={<AdminLogin />} />
      <Route path="admin" element={<AdminShell />}>
        <Route index element={<AdminOrders />} />
        <Route path="orders/:serial" element={<AdminOrderDetail />} />
        <Route path="requests" element={<AdminRequests />} />
        <Route path="menu" element={<AdminMenu />} />
        <Route path="settings" element={<AdminSettings />} />
        <Route path="customers" element={<AdminCustomers />} />
        <Route path="media" element={<AdminMedia />} />
      </Route>
      <Route element={<AppShell />}>
        <Route index element={<Home />} />
        <Route path="menu" element={<Menu />} />
        <Route path="order" element={<Order />} />
        <Route path="order/thanks" element={<Thanks />} />
        <Route path="track" element={<Track />} />
        <Route path="receipt/:serial" element={<Receipt />} />
        <Route path="contact" element={<Contact />} />
        <Route path="faq" element={<Faq />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
