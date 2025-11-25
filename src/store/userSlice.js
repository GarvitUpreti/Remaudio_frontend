// store/userSlice.js
import { createSlice } from "@reduxjs/toolkit";

const initialState = {
  user: {
    id: -1,
    name: "Guest",
    email: "guest@example.com",
    // Add any other default fields your app expects
  },
  isAuthenticated: false,
  isGuest: true, // ✅ New flag to track guest mode
};

const userSlice = createSlice({
  name: "user",
  initialState,
  reducers: {
    setUser: (state, action) => {
      state.user = action.payload;
      state.isAuthenticated = true;
      state.isGuest = false; // ✅ Not a guest anymore
    },

    authenticated(state) {
      state.isAuthenticated = true;
      state.isGuest = false; // ✅ Not a guest anymore
    },

    updateUser: (state, action) => {
      state.user = { ...state.user, ...action.payload };
    },
    
    logout: (state) => {
      // ✅ Reset to guest mode instead of null
      state.user = {
        id: -1,
        name: "Guest",
        email: "guest@example.com",
      };
      state.isAuthenticated = false;
      state.isGuest = true;
    },

    // ✅ New action to switch to guest mode without logout
    setGuestMode: (state) => {
      state.user = {
        id: -1,
        name: "Guest",
        email: "guest@example.com",
      };
      state.isAuthenticated = false;
      state.isGuest = true;
    },
  },
});

export const { setUser, updateUser, logout, authenticated, setGuestMode } = userSlice.actions;
export default userSlice.reducer;