import { Navigate, Route, Routes } from 'react-router-dom';
import { RequireAuth } from './auth';
import { AppShell } from './components/AppShell';
import { IosInstallPrompt } from './components/IosInstallPrompt';
import { RemoteModal } from './components/RemoteModal';
import { Toaster } from './components/Toaster';
import { PlayerController } from './player/PlayerController';
import { JamProvider } from './jam/JamProvider';
import { RemoteProvider } from './remote/RemoteProvider';
import { useI18n } from './i18n';
import { AlbumPage } from './pages/AlbumPage';
import { ArtistPage } from './pages/ArtistPage';
import { CarPage } from './pages/CarPage';
import { DownloadsPage } from './pages/DownloadsPage';
import { HomePage } from './pages/HomePage';
import { JamPage } from './pages/JamPage';
import { LibraryPage } from './pages/LibraryPage';
import { LikedPage } from './pages/LikedPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { PlaylistPage } from './pages/PlaylistPage';
import { ProfilePage } from './pages/ProfilePage';
import { SearchPage } from './pages/SearchPage';
import { SettingsPage } from './pages/SettingsPage';
import { StatsPage } from './pages/StatsPage';
import { TvPage } from './pages/TvPage';
import { WrappedPage } from './pages/WrappedPage';

export default function App() {
  const { locale } = useI18n();
  return (
    <>
      <Routes key={locale}>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/car"
          element={
            <RequireAuth>
              <CarPage />
            </RequireAuth>
          }
        />
        <Route
          path="/tv"
          element={
            <RequireAuth>
              <TvPage />
            </RequireAuth>
          }
        />
        <Route
          path="/wrapped"
          element={
            <RequireAuth>
              <WrappedPage />
            </RequireAuth>
          }
        />
        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route index element={<HomePage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/library" element={<LibraryPage />} />
          <Route path="/album/:id" element={<AlbumPage />} />
          <Route path="/artist/:id" element={<ArtistPage />} />
          <Route path="/playlist/:id" element={<PlaylistPage />} />
          <Route path="/u/:username" element={<ProfilePage />} />
          <Route path="/liked" element={<LikedPage />} />
          <Route path="/liked/:userId" element={<LikedPage />} />
          <Route path="/downloads" element={<DownloadsPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/jam" element={<JamPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <PlayerController />
      <RemoteProvider />
      <JamProvider />
      <RemoteModal />
      <IosInstallPrompt />
      <Toaster />
    </>
  );
}
