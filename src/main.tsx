import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { prepararInstalacao } from './lib/instalar';
import './index.css';

prepararInstalacao();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
