/* eslint-disable react-refresh/only-export-components -- a context module exports its context, provider and hook together */
import { createContext, useContext } from "react";
import { usePermissions } from "../hooks/usePermissions.js";

// null outside <AuthProvider>: useAuth() then falls back to the real permissions (never an
// "allow everything" default)
export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const permData = usePermissions();

  return (
    <AuthContext.Provider value={permData}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  // Hooks are always called in the same order (rules-of-hooks); the provider value wins when present
  const context = useContext(AuthContext);
  const fallback = usePermissions();
  return context || fallback;
}

export default AuthContext;
