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

registerSW({
  immediate: true,
  onRegisterError(error) {
    console.warn('Service worker gagal didaftarkan', error);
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
