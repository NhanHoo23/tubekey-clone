import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AppStateProvider } from './AppState';
import './styles/index.css';

createRoot(document.getElementById('root')).render(
  React.createElement(
    React.StrictMode,
    null,
    React.createElement(AppStateProvider, null, React.createElement(App, null))
  )
);
