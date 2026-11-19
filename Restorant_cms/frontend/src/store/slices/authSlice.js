import { getUserBusinessScope } from "../../hooks/useBusinessScope.js";
import { createSlice } from "@reduxjs/toolkit";
import { isSuperAdminUser } from "../../utils/roles.js";

// Clears every persisted auth/session key so no stale state survives logout.
export const clearStoredSession = () => {
  try {
    ["user", "token", "accessToken", "activeBusiness"].forEach((k) => localStorage.removeItem(k));
    sessionStorage.clear();
  } catch {
    /* storage unavailable */
  }
};

const initialUser =localStorage.getItem("user")
  ? JSON.parse(localStorage.getItem("user"))
  : null;
const initialToken = localStorage.getItem("token") || null;

const initialState = {
  user: initialUser,
  token: initialToken,
  isAuthenticated: !!initialToken,
  loading: false,
};

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    loginSuccess: (state, action) => {
      const u = action.payload.user;
      state.user = u;
      state.token = action.payload.token;
      state.isAuthenticated = true;
      state.loading = false;
      localStorage.setItem("user", JSON.stringify(u));
      localStorage.setItem("token", action.payload.token);
      localStorage.setItem("accessToken", action.payload.token);

      const assigned = getUserBusinessScope(u);
      if (!isSuperAdminUser(u)) {
        if (assigned && assigned !== "both") {
          localStorage.setItem("activeBusiness", assigned);
        }
      }
    },
    setUser: (state, action) => {
      const u = action.payload;
      state.user = u;
      state.isAuthenticated = true;
      localStorage.setItem("user", JSON.stringify(u));

      const assigned = getUserBusinessScope(u);
      if (!isSuperAdminUser(u)) {
        if (assigned && assigned !== "both") {
          localStorage.setItem("activeBusiness", assigned);
        }
      }
    },
    logoutUser: (state) => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.loading = false;
      clearStoredSession();
    },
    setLoading: (state, action) => {
      state.loading = action.payload;
    },
  },
});

export const { loginSuccess, setUser, logoutUser, setLoading } = authSlice.actions;
export default authSlice.reducer;
