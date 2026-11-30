import React from 'react';
import ReactDOM from 'react-dom/client';
import { AppProviders } from './app/providers';
import { AppRouter } from './app/router';
import './styles/index.css';
import { OnlineStatus } from './components/ui/OnlineStatus';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppProviders>
      <OnlineStatus />
      <AppRouter />
    </AppProviders>
  </React.StrictMode>
);
