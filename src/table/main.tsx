import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../design/tokens.css';
import '../design/base.css';
import '../design/components.css';
import './table.css';
import { TableApp } from './TableApp';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TableApp onExit={() => { location.href = '/#/cards'; }} />
  </StrictMode>,
);
