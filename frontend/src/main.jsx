/*
 * Punto de entrada del frontend: monta la aplicación en el HTML inicial.
 * Prepara la navegación y la autenticación compartidas por las pantallas.
 */

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import 'bootstrap/dist/css/bootstrap.min.css';
import 'bootstrap-icons/font/bootstrap-icons.css';
import 'bootstrap/dist/js/bootstrap.bundle.min.js';
import './Theme.css';


import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';

// Monta React en el contenedor de index.html; el router comparte las URL y AuthProvider la sesión.
// StrictMode ayuda a detectar problemas durante el desarrollo.
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
