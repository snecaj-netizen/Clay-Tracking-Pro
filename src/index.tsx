
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { UIProvider } from '../contexts/UIContext';
import { LanguageProvider } from '../contexts/LanguageContext';
import GlobalSelectMenu from '../components/GlobalSelectMenu';

// Attach HttpOnly cookie credentials and CSRF defense header on same-origin /api requests
if (typeof window !== 'undefined' && typeof window.fetch === 'function') {
  try {
    const fetchDesc = Object.getOwnPropertyDescriptor(window, 'fetch');
    if (!fetchDesc || fetchDesc.configurable || fetchDesc.writable) {
      const originalFetch = window.fetch.bind(window);
      const wrappedFetch: typeof window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
        const urlStr = typeof input === 'string' ? input : (input instanceof URL ? input.toString() : input.url);
        const isApiRequest = urlStr.startsWith('/api/') || urlStr.startsWith(window.location.origin + '/api/');
        if (!isApiRequest) {
          return originalFetch(input, init);
        }

        const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
        if (!headers.has('X-Requested-With')) {
          headers.set('X-Requested-With', 'fetch');
        }
        const authHeader = headers.get('Authorization');
        if (authHeader) {
          const tokenPart = authHeader.replace(/^Bearer\s+/i, '').trim();
          if (!tokenPart || tokenPart === 'null' || tokenPart === 'undefined' || tokenPart === 'session') {
            headers.delete('Authorization');
          }
        }

        return originalFetch(input, {
          ...init,
          headers,
          credentials: 'include',
        });
      };

      if (fetchDesc && !fetchDesc.configurable && fetchDesc.writable) {
        (window as any).fetch = wrappedFetch;
      } else {
        Object.defineProperty(window, 'fetch', {
          value: wrappedFetch,
          configurable: true,
          writable: true,
        });
      }
    }
  } catch (err) {
    console.warn('Could not wrap window.fetch; falling back to native fetch:', err);
  }
}

// Forcefully unregister any leftover service workers to prevent block/stale cache issues in development
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    for (const registration of registrations) {
      registration.unregister().then((success) => {
        if (success) {
          console.log('Cleared service worker cache registration:', registration);
        }
      });
    }
  }).catch((err) => {
    console.error('SW registration error:', err);
  });
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <UIProvider>
      <LanguageProvider>
        <App />
        <GlobalSelectMenu />
      </LanguageProvider>
    </UIProvider>
  </React.StrictMode>
);
