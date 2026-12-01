import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import App from './App.jsx';
import { ShopDataProvider } from './context/ShopData.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ShopDataProvider>
        <App />
      </ShopDataProvider>
    </BrowserRouter>
  </StrictMode>
);
