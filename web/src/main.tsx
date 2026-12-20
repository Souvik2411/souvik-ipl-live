import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from './App';
import { ToastProvider } from './components/Toasts';
import { ApiRequestError, isUnauthorized } from './lib/api';
import { qk, setSession } from './lib/queries';
import { installAudioUnlock } from './lib/sound';
import './index.css';

const queryClient: QueryClient = new QueryClient({
  // Session expired or revoked: any 401 from a data query sends the user back to login.
  queryCache: new QueryCache({
    onError: (err, query) => {
      if (isUnauthorized(err) && query.queryKey[0] !== qk.me[0]) setSession(queryClient, null);
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000, // real-time pushes keep data fresh; avoid needless refetches
      refetchOnWindowFocus: true,
      // Don't hammer the API on 4xx (auth, validation); retry network blips and 5xx.
      retry: (count, err) => count < 2 && !(err instanceof ApiRequestError && err.status >= 400 && err.status < 500),
    },
  },
});

// Browsers only allow sound after a click/key press on the page: unlock it on the first one.
installAudioUnlock();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <ToastProvider>
          <App />
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
