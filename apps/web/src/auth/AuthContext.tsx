import { API_ROUTES, type AuthTokensResponse, type AuthUserProfile } from '@kottravai/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { apiRequest, registerTokenProvider } from '../api/client.ts';
import { AuthContext, type AuthContextValue } from './auth-context.ts';

interface AuthState {
  user: AuthUserProfile | null;
  accessToken: string | null;
  refreshToken: string | null;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState>({
    user: null,
    accessToken: null,
    refreshToken: null,
  });
  const authRef = useRef(auth);
  useEffect(() => {
    authRef.current = auth;
  }, [auth]);

  const handleSessionExpired = useCallback(() => {
    setAuth({ user: null, accessToken: null, refreshToken: null });
  }, []);

  const handleTokensRefreshed = useCallback((tokens: AuthTokensResponse) => {
    setAuth({
      user: tokens.user,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    });
  }, []);

  useEffect(() => {
    registerTokenProvider(() => ({
      accessToken: authRef.current.accessToken,
      refreshToken: authRef.current.refreshToken,
      onTokensRefreshed: handleTokensRefreshed,
      onSessionExpired: handleSessionExpired,
    }));
  }, [handleSessionExpired, handleTokensRefreshed]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiRequest<AuthTokensResponse>(
      API_ROUTES.authLogin,
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
      false,
    );
    setAuth({
      user: res.data.user,
      accessToken: res.data.accessToken,
      refreshToken: res.data.refreshToken,
    });
  }, []);

  const logout = useCallback(async () => {
    const currentRefresh = authRef.current.refreshToken;
    setAuth({ user: null, accessToken: null, refreshToken: null });
    if (currentRefresh) {
      try {
        await apiRequest<{ loggedOut: boolean }>(
          API_ROUTES.authLogout,
          {
            method: 'POST',
            body: JSON.stringify({ refreshToken: currentRefresh }),
          },
          false,
        );
      } catch {
        // Session already cleared locally
      }
    }
  }, []);

  const hasPermission = useCallback(
    (permission: string) => {
      return auth.user?.permissions.includes(permission) ?? false;
    },
    [auth.user],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user: auth.user,
      isAuthenticated: auth.user !== null && auth.accessToken !== null,
      login,
      logout,
      hasPermission,
    }),
    [auth.accessToken, auth.user, hasPermission, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
