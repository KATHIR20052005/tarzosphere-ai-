import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles/global.css';
import './styles/navbar.css';
import './styles/product.css';
import './styles/cart.css';
import './styles/responsive.css';
import './styles/ai.css';
import './styles/compare.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
