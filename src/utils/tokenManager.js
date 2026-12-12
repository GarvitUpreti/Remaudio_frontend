import axios from 'axios';
import { logout } from '../store/userSlice';
import { setRefreshing, setRefreshToken, clearRefreshToken } from '../store/authSlice';

const API_URL = import.meta.env.VITE_BACKEND_URL;

class TokenManager {
  constructor() {
    this.store = null; // set by App on load
    this.failedQueue = [];
    this.interceptorId = null;
  }

  setStore(store) {
    this.store = store;
  }

  // Forget every credential on this device (local only; see signOut for the server side).
  clearSession() {
    localStorage.removeItem('accessToken');
    localStorage.removeItem('userEmail');
    localStorage.removeItem('userId');
    this.store.dispatch(clearRefreshToken());
  }

  // Revoke the refresh token on the server, then clear the local session.
  async signOut() {
    const token = localStorage.getItem('accessToken');
    if (token) {
      // Best effort: if this fails, the session is still cleared locally.
      await axios
        .post(`${API_URL}/auth/logout`, null, { headers: { Authorization: `Bearer ${token}` } })
        .catch(() => {});
    }
    this.clearSession();
    this.store.dispatch(logout());
  }

  processQueue(error, token = null) {
    this.failedQueue.forEach(({ resolve, reject }) => (error ? reject(error) : resolve(token)));
    this.failedQueue = [];
  }

  async refreshToken() {
    try {
      const refreshToken = this.store.getState().auth.refreshToken;
      if (!refreshToken) {
        throw new Error('No refresh token available');
      }

      this.store.dispatch(setRefreshing(true));
      const response = await axios.post(`${API_URL}/auth/refresh`, { refresh_token: refreshToken });
      const { access_token, refresh_token: newRefreshToken } = response.data;

      localStorage.setItem('accessToken', access_token);
      if (newRefreshToken) {
        this.store.dispatch(setRefreshToken(newRefreshToken));
      }
      return access_token;
    } catch (error) {
      this.clearSession();
      throw error;
    } finally {
      this.store.dispatch(setRefreshing(false));
    }
  }

  // On a 401, refresh the access token once and retry; concurrent 401s wait for that refresh.
  setupInterceptor() {
    if (this.interceptorId !== null) return; // StrictMode runs effects twice

    this.interceptorId = axios.interceptors.response.use(
      (response) => response,
      async (error) => {
        const originalRequest = error.config;
        // A 401 from /auth/* means bad credentials, not an expired session.
        const isAuthCall = originalRequest?.url?.includes('/auth/');

        if (error.response?.status !== 401 || !originalRequest || originalRequest._retry || isAuthCall) {
          return Promise.reject(error);
        }

        if (this.store.getState().auth.isRefreshing) {
          return new Promise((resolve, reject) => {
            this.failedQueue.push({ resolve, reject });
          }).then((token) => {
            originalRequest.headers['Authorization'] = `Bearer ${token}`;
            return axios(originalRequest);
          });
        }

        originalRequest._retry = true;
        try {
          const newToken = await this.refreshToken();
          this.processQueue(null, newToken);
          originalRequest.headers['Authorization'] = `Bearer ${newToken}`;
          return axios(originalRequest);
        } catch (refreshError) {
          this.processQueue(refreshError, null);
          this.store.dispatch(logout());
          return Promise.reject(refreshError);
        }
      }
    );
  }
}

export default new TokenManager();
