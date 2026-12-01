import { Route, Routes } from 'react-router';
import { AppShell } from './components/AppShell.jsx';
import Home from './pages/Home.jsx';
import Menu from './pages/Menu.jsx';
import Contact from './pages/Contact.jsx';
import Faq from './pages/Faq.jsx';
import ComingSoon from './pages/ComingSoon.jsx';
import Order from './pages/Order.jsx';
import Thanks from './pages/Thanks.jsx';
import NotFound from './pages/NotFound.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Home />} />
        <Route path="menu" element={<Menu />} />
        <Route path="order" element={<Order />} />
        <Route path="order/thanks" element={<Thanks />} />
        <Route path="track" element={<ComingSoon title="Track / change order" />} />
        <Route path="contact" element={<Contact />} />
        <Route path="faq" element={<Faq />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
