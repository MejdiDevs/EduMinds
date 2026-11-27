import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/outfit';
import '@fontsource-variable/inter';
import './design/tokens.css';
import './design/base.css';
import './design/components.css';
import './app/app.css';
import './design/native.css';
import './design/brand.css';
import './design/motion.css';
import { Shell } from './app/Shell';
import { registerServiceWorker } from './pwa/register';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Shell />
  </StrictMode>,
);
registerServiceWorker();
