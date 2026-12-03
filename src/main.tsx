import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import './styles.css';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { AuthProvider } from './auth';
import { queryClient } from './query';

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    if (window.confirm('Versi baru Nada tersedia. Muat ulang sekarang?')) {
      void updateSW(true);
    }
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>,
);
