import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useDispatch, useSelector } from "react-redux";
import axios from "axios";
import { logout, setUser, setGuestMode } from "./store/userSlice";
import { setPlaylists } from "./store/playlistSlice";
import { setSongs } from "./store/songSlice";
import { clearRefreshToken } from "./store/authSlice";
import { store } from "./store";
import { useHostMultiplay } from './hooks/useHostMultiplay';
import { useFollowerMultiplay } from './hooks/useFollowerMultiplay';

// Components
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import MusicPlayer from './components/MusicPlayer';
import Home from './pages/Home';
import Songs from './pages/Songs';
import Playlists from './pages/Playlists';
import Upload from './pages/Upload';
import DeveloperNote from './pages/DeveloperNote';
import Auth3 from './pages/Auth3';
import LoadingScreen from './components/LoadingScreen';
import UserProfile from './pages/UserProfile';
import Multiplay from './pages/Multiplay';
import GuestBanner from './components/GuestBanner';

import tokenManager from './utils/tokenManager';

const MultiplayProvider = ({ children }) => {
  useHostMultiplay();
  useFollowerMultiplay();
  return children;
};

const App = () => {
  const dispatch = useDispatch();
  const { isAuthenticated, isGuest } = useSelector((state) => state.user);
  const [loading, setLoading] = useState(true);
  const [showAuth, setShowAuth] = useState(false);
  const [authTrigger, setAuthTrigger] = useState(0); // ✅ NEW: Trigger re-fetch
  const API_URL = import.meta.env.VITE_BACKEND_URL;

  // ✅ Setup token manager on app load
  useEffect(() => {
    tokenManager.setStore(store);
    tokenManager.setupInterceptor(dispatch);
  }, [dispatch]);

  // ✅ Session restoration logic with authTrigger dependency
  useEffect(() => {
    const token = localStorage.getItem("accessToken");
    const userEmail = localStorage.getItem("userEmail");

    if (!token || !userEmail) {
      // ✅ Set guest mode instead of showing auth immediately
      dispatch(setGuestMode());
      dispatch(clearRefreshToken());
      setTimeout(() => setLoading(false), 500);
      return;
    }

    const restoreSession = async () => {
      try {
        setLoading(true);
        const userRes = await axios.get(`${API_URL}/user/email/${userEmail}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const userId = userRes.data.id;
        localStorage.setItem("userId", userId);

        const [songsRes, playlistsRes] = await Promise.all([
          axios.get(`${API_URL}/songs/user/${userId}`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
          axios.get(`${API_URL}/playlists/user/${userId}`, {
            headers: { Authorization: `Bearer ${token}` },
          }),
        ]);

        dispatch(setUser(userRes.data));
        dispatch(setSongs(songsRes.data));
        dispatch(setPlaylists(playlistsRes.data));
      } catch (err) {
        console.error("❌ Failed to restore session:", err);
        if (err.response?.status !== 401) {
          dispatch(setGuestMode());
          dispatch(clearRefreshToken());
        }
      } finally {
        setTimeout(() => setLoading(false), 800);
      }
    };

    restoreSession();
  }, [dispatch, API_URL, authTrigger]); // ✅ Added authTrigger dependency

  // ✅ NEW: Handle auth close - triggers session restoration
  const handleAuthClose = () => {
    setShowAuth(false);
    // Trigger session restoration
    setAuthTrigger((prev) => prev + 1);
  };

  if (loading) {
    return <LoadingScreen />;
  }

  // ✅ Show auth modal when requested
  if (showAuth) {
    return <Auth3 onClose={handleAuthClose} />;
  }

  return (
    <div className="h-screen bg-gray-900 text-white flex flex-col">
      <MultiplayProvider>
        {/* ✅ Show guest banner when in guest mode */}
        {isGuest && <GuestBanner onLogin={() => setShowAuth(true)} />}
        <MainLayout onShowAuth={() => setShowAuth(true)} />
      </MultiplayProvider>
    </div>
  );
};

const MainLayout = ({ onShowAuth }) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const { currentSong } = useSelector((state) => state.music);

  const closeSidebarOnMobile = () => {
    if (window.innerWidth < 768) {
      setIsSidebarOpen(false);
    }
  };

  return (
    <>
      <Header
        isSidebarOpen={isSidebarOpen}
        setIsSidebarOpen={setIsSidebarOpen}
        onShowAuth={onShowAuth}
        // ✅ Pass auth handler
      />
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 z-40 md:hidden"
          onClick={() => setIsSidebarOpen(false)}
        ></div>
      )}
      <div className="flex flex-1 overflow-hidden">
        <Sidebar
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          onShowAuth={onShowAuth}
          // ✅ Pass auth handler
        />
        <main
          className={`flex-1 bg-gray-800 overflow-y-auto transition-all duration-300 ${
            currentSong ? "pb-20 sm:pb-24 md:pb-20" : "pb-4"
          }`}
          onClick={closeSidebarOnMobile}
        >
          <div className="min-h-full">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/songs" element={<Songs />} />
              <Route path="/playlists" element={<Playlists />} />
              <Route path="/upload" element={<Upload />} />
              <Route path="/developer" element={<DeveloperNote />} />
              <Route path="/userProfile" element={<UserProfile onShowAuth={onShowAuth} />} />
              <Route path="/multiplay" element={<Multiplay />} />
              <Route path="*" element={<Navigate to="/" />} />
            </Routes>
          </div>
        </main>
      </div>
      <MusicPlayer />
    </>
  );
};

export default App;