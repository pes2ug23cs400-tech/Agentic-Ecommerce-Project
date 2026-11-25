import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { refreshSession, setAccessToken, setSessionLostHandler } from "../api/client.js";
import { userApi } from "../api/index.js";

const AuthContext = createContext(null);
// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);

  // On first load try to resume the session through the httpOnly refresh cookie.
  useEffect(() => {
    let alive = true;
    refreshSession()
      .then((d) => alive && setUser(d.user))
      .catch(() => {})
      .finally(() => alive && setBooting(false));
    setSessionLostHandler(() => setUser(null));
    return () => {
      alive = false;
    };
  }, []);

  const login = useCallback(async (email, password) => {
    const d = await userApi.login({ email, password });
    setAccessToken(d.accessToken);
    setUser(d.user);
    return d.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await userApi.logout();
    } catch {
      /* cookie is cleared server-side on a best-effort basis */
    }
    setAccessToken(null);
    setUser(null);
  }, []);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, setUser, booting, login, logout, clearSession, isAdmin: user?.role === "admin" }),
    [user, booting, login, logout, clearSession]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
