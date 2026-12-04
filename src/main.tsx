import '@fontsource-variable/fraunces';
import '@fontsource-variable/space-grotesk';
import '@fontsource/space-mono/400.css';
import '@fontsource/space-mono/700.css';
import './styles.css';
import ReactDOM from 'react-dom/client';
import { QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { AuthProvider } from './auth';
import { I18nProvider } from './i18n';
import { queryClient } from './query';
import { applyTheme, readTheme } from './theme';

applyTheme(readTheme());

registerSW({
  immediate: true,
  onRegisterError(error) {
    console.warn('Service worker gagal didaftarkan', error);
  },
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <BrowserRouter>
      <I18nProvider>
        <AuthProvider>
          <App />
        </AuthProvider>
      </I18nProvider>
    </BrowserRouter>
  </QueryClientProvider>,
);
