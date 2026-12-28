import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { DemoApp } from './DemoApp';
import './index.css';
import { IS_DEMO } from './lib/demo';

const el = document.getElementById('root');
if (!el) throw new Error('#root not found');

createRoot(el).render(
  <StrictMode>
    {IS_DEMO ? <DemoApp /> : <App />}
  </StrictMode>,
);
