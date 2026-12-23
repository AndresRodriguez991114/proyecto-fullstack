import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
// Tema (claro/oscuro) y estilos globales compartidos por todas las páginas
import './Paginas/styles.css';
import App from './App';
import { aplicarTemaInicial } from './tema';
import reportWebVitals from './reportWebVitals';

// Antes de pintar, para que no parpadee el tema equivocado
aplicarTemaInicial();

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
