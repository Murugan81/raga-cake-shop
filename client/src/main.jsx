import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App.jsx';
import { ShopDataProvider } from './context/ShopData.jsx';
import './index.css';

// Optional app install (PWA): register the service worker in production builds only.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ShopDataProvider>
        <App />
      </ShopDataProvider>
    </BrowserRouter>
  </StrictMode>
);
