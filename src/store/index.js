// store/index.js
import { configureStore } from "@reduxjs/toolkit";
import userReducer from "./userSlice";
import playlistReducer from "./playlistSlice";
import songReducer from "./songSlice";
import musicReducer from "./musicSlice";
import authReducer from './authSlice';

export const store = configureStore({
  reducer: {
    music: musicReducer,
    user: userReducer,
    playlists: playlistReducer,
    songs: songReducer,
    auth: authReducer,
  },
});

// Keep the refresh token in localStorage in step with Redux.
// ponytail: same XSS exposure as the access token already in localStorage; an httpOnly cookie is the upgrade.
let savedRefreshToken = store.getState().auth.refreshToken;
store.subscribe(() => {
  const token = store.getState().auth.refreshToken;
  if (token === savedRefreshToken) return;
  savedRefreshToken = token;
  if (token) localStorage.setItem('refreshToken', token);
  else localStorage.removeItem('refreshToken');
});
