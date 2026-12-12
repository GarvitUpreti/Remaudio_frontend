import { createSlice } from '@reduxjs/toolkit';

const authSlice = createSlice({
  name: 'auth',
  initialState: {
    // Persisted (see store/index.js) so a reload doesn't log the user out when the access token expires.
    refreshToken: localStorage.getItem('refreshToken'),
    isRefreshing: false,
  },
  reducers: {
    setRefreshToken: (state, action) => {
      state.refreshToken = action.payload;
    },
    clearRefreshToken: (state) => {
      state.refreshToken = null;
    },
    setRefreshing: (state, action) => {
      state.isRefreshing = action.payload;
    },
  },
});

export const { setRefreshToken, clearRefreshToken, setRefreshing } = authSlice.actions;
export default authSlice.reducer;