import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  authService,
  guestModeStorage,
  rememberedEmailStorage,
  subscribeUnauthorized,
  tokenStorage,
} from '../services/authService';
import type {
  LoginPayload,
  RegisterPayload,
  UpdateProfilePayload,
  User,
} from '../types/auth';

const GUEST_USER: User = {
  id: 'local-guest',
  name: 'Gość Studio',
  email: 'lokalnie@excalicanvas',
  role: 'guest',
};

interface AuthContextValue {
  user: User | null;
  accessToken: string | null;
  isAuthenticated: boolean;
  isGuest: boolean;
  hasWorkspaceAccess: boolean;
  isInitializing: boolean;
  login: (payload: LoginPayload) => Promise<User>;
  register: (payload: RegisterPayload) => Promise<User>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<User>;
  deleteAccount: (currentPassword: string) => Promise<void>;
  enterGuestMode: () => void;
  exitGuestMode: () => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(() =>
    tokenStorage.getToken(),
  );
  const [isGuest, setIsGuest] = useState<boolean>(
    () => !tokenStorage.getToken() && guestModeStorage.isActive(),
  );
  const [isInitializing, setIsInitializing] = useState<boolean>(
    () => tokenStorage.getToken() !== null,
  );

  useEffect(() => {
    if (!accessToken || user) {
      setIsInitializing(false);
      return;
    }

    const controller = new AbortController();

    authService
      .getCurrentUser(accessToken, controller.signal)
      .then((currentUser) => {
        setUser(currentUser);
        setIsGuest(false);
        guestModeStorage.setActive(false);
      })
      .catch((error) => {
        if (error instanceof DOMException && error.name === 'AbortError') {
          return;
        }
        tokenStorage.clearToken();
        setAccessToken(null);
        setUser(null);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setIsInitializing(false);
        }
      });

    return () => controller.abort();
  }, [accessToken, user]);

  useEffect(() => {
    return subscribeUnauthorized(() => {
      setAccessToken(null);
      setUser(null);
      setIsGuest(false);
      guestModeStorage.setActive(false);
      setIsInitializing(false);
    });
  }, []);

  const login = useCallback(async (payload: LoginPayload): Promise<User> => {
    const response = await authService.login(payload);
    const remember = payload.rememberMe ?? true;
    tokenStorage.setToken(response.accessToken, remember);
    if (remember) {
      rememberedEmailStorage.setLastEmail(response.user.email);
    }
    guestModeStorage.setActive(false);
    setIsGuest(false);
    setAccessToken(response.accessToken);
    setUser(response.user);
    return response.user;
  }, []);

  const register = useCallback(
    async (payload: RegisterPayload): Promise<User> => {
      const response = await authService.register(payload);
      tokenStorage.setToken(response.accessToken, true);
      rememberedEmailStorage.setLastEmail(response.user.email);
      guestModeStorage.setActive(false);
      setIsGuest(false);
      setAccessToken(response.accessToken);
      setUser(response.user);
      return response.user;
    },
    [],
  );

  const updateProfile = useCallback(
    async (payload: UpdateProfilePayload): Promise<User> => {
      if (!accessToken) {
        throw new Error('Brak aktywnej sesji.');
      }
      const updatedUser = await authService.updateProfile(accessToken, payload);
      setUser(updatedUser);
      return updatedUser;
    },
    [accessToken],
  );

  const deleteAccount = useCallback(
    async (currentPassword: string): Promise<void> => {
      if (!accessToken) {
        throw new Error('Brak aktywnej sesji.');
      }
      await authService.deleteAccount(accessToken, currentPassword);
      tokenStorage.clearToken();
      guestModeStorage.setActive(false);
      setAccessToken(null);
      setUser(null);
      setIsGuest(false);
    },
    [accessToken],
  );

  const enterGuestMode = useCallback(() => {
    tokenStorage.clearToken();
    guestModeStorage.setActive(true);
    setAccessToken(null);
    setUser(null);
    setIsGuest(true);
    setIsInitializing(false);
  }, []);

  const exitGuestMode = useCallback(() => {
    guestModeStorage.setActive(false);
    setIsGuest(false);
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    const currentToken = accessToken;
    try {
      if (currentToken) {
        await authService.logout(currentToken);
      }
    } catch {
      // Clear local session even if the backend logout request fails.
    } finally {
      tokenStorage.clearToken();
      guestModeStorage.setActive(false);
      setAccessToken(null);
      setUser(null);
      setIsGuest(false);
    }
  }, [accessToken]);

  const effectiveUser = useMemo(() => {
    if (user) return user;
    return isGuest ? GUEST_USER : null;
  }, [user, isGuest]);

  const isAuthenticated = user !== null && accessToken !== null;

  const value = useMemo<AuthContextValue>(
    () => ({
      user: effectiveUser,
      accessToken,
      isAuthenticated,
      isGuest,
      hasWorkspaceAccess: isAuthenticated || isGuest,
      isInitializing,
      login,
      register,
      updateProfile,
      deleteAccount,
      enterGuestMode,
      exitGuestMode,
      logout,
    }),
    [
      effectiveUser,
      accessToken,
      isAuthenticated,
      isGuest,
      isInitializing,
      login,
      register,
      updateProfile,
      deleteAccount,
      enterGuestMode,
      exitGuestMode,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth musi być użyty wewnątrz AuthProvider.');
  }
  return context;
}
