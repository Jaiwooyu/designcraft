import React from 'react';
import ReactDOM from 'react-dom/client';
import RootLayout from './layout';
import './globals.css';
import './theme.css';
import './workspace.css';
import './controls.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RootLayout />
  </React.StrictMode>,
);
