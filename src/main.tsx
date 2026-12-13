import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import './styles/index.css';
import { installEmojiGuard } from './lib/noEmoji';
import { installErrorReporting } from './lib/errorReporting';
import { AppErrorBoundary } from './components/ErrorReport';

installErrorReporting();
installEmojiGuard();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
);
