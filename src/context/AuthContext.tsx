import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { AxiosError } from 'axios';
import { reachGoal } from '../lib/metrika';
import { rememberSignIn } from '../auth/signedInBefore';
import {
  api,
  AUTH_UNAUTHORIZED_EVENT,
  SIGNED_OUT_REASON_KEY,
  AuthUnauthorizedDetail,
} from '../services/apiClient';
import { fetchAchievements, syncListeningTime } from '../services/achievementServices';
import {
  getTotalListeningSeconds,
  setTotalListeningSeconds,
  clearListeningTime,
} from '../hooks/useListeningTimer';
import {
  hasGuestProgress,
  buildGuestMigrationPayload,
  clearGuestProgress,
} from '../services/guestProgress';
import { migrateGuestProgress } from '../services/guestProgressServices';
import { clearGuestExperience } from '../modules/experience/guestExperience';
import {
  User,
  AuthError,
  AuthResult,
  AuthContextValue,
  AuthProviderProps,
  LoginRequest,
  SignUpRequest,
  LegalConsent,
  AuthResponse,
  DeviceLimitError,
  TokenValidationResponse,
  ResetPasswordRequest,
  ResetPasswordConfirmRequest,
  ResetPasswordResult,
  PhoneVerificationRequired,
  ResendCodeResult
} from '../types/Auth';
import { LEGAL_VERSION } from '../config/legal';

const AuthContext = createContext<AuthContextValue | undefined>(undefined);


export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

/**
 * Normalises an axios failure into an AuthError, preserving the machine-readable
 * bits a 429 carries so the form can render a localized "too many attempts"
 * message with a real countdown instead of the server's English string.
 */
const toAuthError = (error: unknown, fallback: string): AuthError => {
  const axiosError = error as AxiosError<{
    message?: string;
    code?: string;
    retryAfterSeconds?: number;
  }>;
  const data = axiosError.response?.data;

  if (axiosError.response?.status === 429) {
    const headerRetry = Number(axiosError.response.headers?.['retry-after']);
    return {
      message: data?.message ?? 'Too many requests. Please try again later.',
      code: 'RATE_LIMITED',
      retryAfterSeconds:
        data?.retryAfterSeconds ?? (Number.isFinite(headerRetry) ? headerRetry : undefined),
    };
  }

  return { message: data?.message || fallback, code: data?.code };
};

/**
 * Pulls the device list out of a 409 DEVICE_LIMIT_REACHED, or null for any
 * other failure.
 *
 * The shape is validated rather than cast: without a ticket and at least one
 * device there is nothing the picker could offer, so falling back to the plain
 * error message beats rendering an empty chooser the user cannot act on.
 */
const toDeviceLimit = (error: unknown): DeviceLimitError | null => {
  const axiosError = error as AxiosError<{
    code?: string;
    message?: string;
    ticket?: string;
    devices?: DeviceLimitError['devices'];
  }>;
  const data = axiosError.response?.data;

  if (axiosError.response?.status !== 409 || data?.code !== 'DEVICE_LIMIT_REACHED') {
    return null;
  }
  if (!data.ticket || !Array.isArray(data.devices) || data.devices.length === 0) {
    return null;
  }

  return {
    ticket: data.ticket,
    devices: data.devices,
    message: data.message ?? 'Too many devices are signed in to this account.',
  };
};

const toPhoneVerification = (error: unknown): PhoneVerificationRequired | undefined => {
  const data = (error as AxiosError<{ code?: string; ticket?: string; phoneNumber?: string }>).response?.data;
  return data?.code === 'PHONE_VERIFICATION_REQUIRED' && data.ticket
    ? { ticket: data.ticket, phoneNumber: data.phoneNumber ?? '' }
    : undefined;
};

export const AuthProvider: React.FC<AuthProviderProps> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (token) {
      checkTokenValidity();
    } else {
      setLoading(false);
    }
  }, []);

  // For the greeting on /login (auth/signedInBefore.ts).
  useEffect(() => {
    if (user) rememberSignIn();
  }, [user]);

  // Everything signOut does locally, minus the server round-trips. The forced
  // path below reuses this but must NOT call /api/logout — that request would
  // fail with the same already-rejected token.
  const clearLocalSession = useCallback((): void => {
    localStorage.removeItem('token');
    localStorage.removeItem('progressData');
    localStorage.removeItem('progressCacheTime');
    // signOut has always missed this one: migrateGuestProgressIfAny clears it
    // but signOut didn't, so the next account signing in on this browser could
    // paint the previous account's cached dashboard before its fetch landed.
    sessionStorage.removeItem('dashboardData');
    // Prevent this account's local total from bleeding into whichever account
    // signs in next on this browser.
    clearListeningTime();
    // Note the deliberate omission: the "device:id" key (services/deviceId.ts)
    // is NOT cleared. It identifies the browser, not the session — wiping it
    // would hand this browser a new identity on every sign-out, so one shared
    // family computer would burn through the account's device slots.
    setUser(null);
  }, []);

  // Forced logout, driven by the response interceptor in services/apiClient.ts.
  //
  // No navigation happens here and none is needed: setUser(null) re-renders
  // every ProtectedRoute, which hits its own <Navigate to="/login" replace />.
  // That matters because AuthProvider sits outside <Router> and so cannot
  // useNavigate. Routes a guest may view simply degrade to guest mode, which is
  // the correct outcome. The only thing that has to cross the boundary is the
  // reason, handed to Login.tsx as a one-shot sessionStorage flag.
  useEffect(() => {
    const onUnauthorized = (event: Event): void => {
      const reason =
        (event as CustomEvent<AuthUnauthorizedDetail>).detail?.reason ?? 'expired';
      sessionStorage.setItem(SIGNED_OUT_REASON_KEY, reason);
      // Deliberately no listening-time flush: that call needs the very token
      // the server just rejected, so it would fail and re-enter this handler.
      clearLocalSession();
    };

    window.addEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(AUTH_UNAUTHORIZED_EVENT, onUnauthorized);
  }, [clearLocalSession]);

  // The local listening-time counter is a single global localStorage key,
  // shared by whichever account is currently signed in on this browser. Seed
  // it from the server's authoritative total on every login/signup so a
  // previous account's leftover count (or a stale value from an abnormal
  // session end) never bleeds into the newly signed-in user's stats.
  const seedListeningTimeFromServer = async (token: string): Promise<void> => {
    try {
      const { stats } = await fetchAchievements(token);
      // max(): keep guest time and seconds heard before this response landed.
      setTotalListeningSeconds(Math.max(getTotalListeningSeconds(), stats.listeningSeconds ?? 0));
    } catch (error) {
      console.error('Failed to seed listening time on login:', error);
    }
  };

  // A guest who tried the free trial levels before signing up (or before
  // logging into an existing account) has their level/quiz/vocab progress
  // sitting in localStorage — fold it into the account here so they never
  // have to redo the trial. Fire-and-forget: a migration failure must never
  // block the sign-in/sign-up flow itself, and nothing is lost since the
  // local copy is only cleared once the server confirms it was applied.
  const migrateGuestProgressIfAny = async (token: string): Promise<void> => {
    if (!hasGuestProgress()) return;
    try {
      await migrateGuestProgress(token, buildGuestMigrationPayload());
      clearGuestProgress();
      clearGuestExperience();
      // Avoid the fire-and-forget progress prefetch below caching stale
      // pre-migration data under the same keys Dashboard/List read from.
      localStorage.removeItem('progressData');
      localStorage.removeItem('progressCacheTime');
      sessionStorage.removeItem('dashboardData');
      // ProgressContext already ran its one-time post-login fetch before this
      // migration finished, so its in-memory cache is now stale — tell it to
      // refetch (List.tsx/LevelProgress.tsx read from that cache and would
      // otherwise never see the migrated progress for the rest of the session).
      window.dispatchEvent(new Event('guest-progress-migrated'));
    } catch (error) {
      console.error('Failed to migrate guest progress:', error);
    }
  };

  const checkTokenValidity = async (): Promise<void> => {
    try {
      // Only a 401/403 means the session is dead. Timeouts, offline and 5xx say
      // nothing about the token, so it stays put and the next load recovers.
      const retryDelaysMs = [500, 1500];
      for (let attempt = 0; ; attempt++) {
        try {
          // No skipAuthRedirect: a 401 here genuinely IS a dead session, and
          // letting the interceptor fire keeps the teardown in one place.
          const response = await api.get<TokenValidationResponse>('/api/validate-token');
          setUser(response.data.user);
          return;
        } catch (error) {
          const status = (error as AxiosError).response?.status;
          if (status === 401 || status === 403) {
            console.error('Token validation failed:', error);
            localStorage.removeItem('token');
            return;
          }
          if (attempt >= retryDelaysMs.length) {
            console.error('Token validation failed, keeping the token:', error);
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const signIn = async (username: string, password: string): Promise<AuthResult> => {
    try {
      const requestData: LoginRequest = {
        usernameOrEmail: username,
        password
      };
      
      // skipAuthRedirect: a 401 here means "wrong password", not "your session
      // died" — without the flag a failed login attempt would sign out a user
      // who is already logged in in another tab.
      const response = await api.post<AuthResponse>('/api/login', requestData, {
        skipAuthRedirect: true,
      });

      const { token, user } = response.data;
      if (!token || !user) throw new Error('Login response was incomplete');
      localStorage.setItem('token', token);
      setUser(user);
      seedListeningTimeFromServer(token);

    // Prefetch progress data immediately after successful login
      setTimeout(async () => {
        try {
          // We can't use useProgress here directly, but we can make the API call.
          // The token was written to localStorage above, so apiClient's request
          // interceptor attaches it — no manual header needed.
          const [easyResponse, mediumResponse, hardResponse] = await Promise.all([
            api.get('/api/progress/easy'),
            api.get('/api/progress/medium'),
            api.get('/api/progress/hard'),
          ]);

          const progressData = {
            easy: { ...easyResponse.data, loading: false },
            medium: { ...mediumResponse.data, loading: false },
            hard: { ...hardResponse.data, loading: false },
            initialLoad: false,
          };

          // Cache the data
          localStorage.setItem('progressData', JSON.stringify(progressData));
          localStorage.setItem('progressCacheTime', Date.now().toString());
        } catch (error) {
          console.error('Failed to prefetch progress:', error);
        }
      }, 0);

      migrateGuestProgressIfAny(token);

      return { user, error: null };
    } catch (error) {
      // A 409 means the password was right but every device slot is taken.
      // `error` is populated too, so the sign-in still reads as failed to any
      // caller that doesn't know about the picker.
      const deviceLimit = toDeviceLimit(error);
      const phoneVerification = toPhoneVerification(error);
      const authError = toAuthError(error, 'Login failed');
      return phoneVerification
        ? { user: null, error: authError, phoneVerification }
        : deviceLimit
          ? { user: null, error: authError, deviceLimit }
          : { user: null, error: authError };
    }
  };

  const signUp = async (
    username: string,
    phoneNumber: string,
    email: string,
    password: string,
    consent: LegalConsent,
  ): Promise<AuthResult> => {
    try {
      const requestData: SignUpRequest = {
        username,
        phoneNumber,
        email: email || undefined,
        password,
        // The server rejects the request unless both are true — the form's
        // disabled submit button is a courtesy, not the gate.
        acceptedTerms: consent.acceptedTerms,
        acceptedDataConsent: consent.acceptedDataConsent,
        legalVersion: LEGAL_VERSION,
      };
      
      const response = await api.post<AuthResponse>('/api/signup', requestData, {
        skipAuthRedirect: true,
      });

      const { token, user } = response.data;
      if (!token || !user) {
        return {
          user: null,
          error: { message: 'Phone verification required', code: 'PHONE_VERIFICATION_REQUIRED' },
          phoneVerification: { ticket: response.data.ticket!, phoneNumber: response.data.phoneNumber ?? '' },
        };
      }
      localStorage.setItem('token', token);
      setUser(user);
      seedListeningTimeFromServer(token);

      // Also prefetch on signup
      setTimeout(async () => {
        try {
          const [easyResponse, mediumResponse, hardResponse] = await Promise.all([
            api.get('/api/progress/easy'),
            api.get('/api/progress/medium'),
            api.get('/api/progress/hard'),
          ]);

          const progressData = {
            easy: { ...easyResponse.data, loading: false },
            medium: { ...mediumResponse.data, loading: false },
            hard: { ...hardResponse.data, loading: false },
            initialLoad: false,
          };

          localStorage.setItem('progressData', JSON.stringify(progressData));
          localStorage.setItem('progressCacheTime', Date.now().toString());
        } catch (error) {
          console.error('Failed to prefetch progress:', error);
        }
      }, 0);

      migrateGuestProgressIfAny(token);

      reachGoal('signup_done');
      return { user, error: null };
    } catch (error) {
      return { user: null, error: toAuthError(error, 'Registration failed') };
    }
  };

  // Staging's "sign in as a tester" buttons. The server makes a brand-new
  // temporary account and answers with the same { token, user } as login, so
  // from here on the tester is an ordinary signed-in user. No guest-progress
  // migration: whatever this browser did before belongs to nobody in particular.
  const signInAsTester = async (preset: 'fresh' | 'unlocked'): Promise<AuthResult> => {
    try {
      const response = await api.post<AuthResponse>('/api/guest-login', { preset }, { skipAuthRedirect: true });
      const { token, user } = response.data;
      if (!token || !user) throw new Error('Tester login response was incomplete');
      localStorage.removeItem('progressData');
      localStorage.removeItem('progressCacheTime');
      localStorage.setItem('token', token);
      setUser(user);
      seedListeningTimeFromServer(token);
      return { user, error: null };
    } catch (error) {
      return { user: null, error: toAuthError(error, 'Tester login failed') };
    }
  };

  const verifyPhone = async (ticket: string, code: string): Promise<AuthResult> => {
    try {
      const response = await api.post<AuthResponse>('/api/verify-phone', { ticket, code }, { skipAuthRedirect: true });
      const { token, user } = response.data;
      if (!token || !user) throw new Error('Verification response was incomplete');
      localStorage.setItem('token', token);
      setUser(user);
      seedListeningTimeFromServer(token);
      migrateGuestProgressIfAny(token);
      return { user, error: null };
    } catch (error) {
      // A correct code can still be refused for want of a device slot. The
      // verification itself stuck on the server, so surfacing the picker here
      // lets the user free a slot and finish — the alternative was a bare
      // "Verification failed" on a code that was in fact right.
      const deviceLimit = toDeviceLimit(error);
      const authError = toAuthError(error, 'Verification failed');
      return deviceLimit
        ? { user: null, error: authError, deviceLimit }
        : { user: null, error: authError };
    }
  };

  const resendPhoneCode = async (ticket: string): Promise<ResendCodeResult> => {
    try {
      const response = await api.post<{ cooldown?: boolean }>(
        '/api/resend-phone-code',
        { ticket },
        { skipAuthRedirect: true }
      );
      // The server answers 200 with cooldown:true when it declined to spend a
      // second message — the existing code still works, so this is not an error.
      return { error: null, cooldown: response.data?.cooldown === true };
    } catch (error) {
      return { error: toAuthError(error, 'Could not send the verification SMS'), cooldown: false };
    }
  };

  const startPhoneVerification = async (usernameOrEmail: string, password: string, phoneNumber: string): Promise<AuthResult> => {
    try {
      const response = await api.post<AuthResponse>('/api/start-phone-verification', { usernameOrEmail, password, phoneNumber }, { skipAuthRedirect: true });
      return {
        user: null,
        error: { message: 'Phone verification required', code: 'PHONE_VERIFICATION_REQUIRED' },
        phoneVerification: { ticket: response.data.ticket!, phoneNumber: response.data.phoneNumber ?? '' },
      };
    } catch (error) {
      return { user: null, error: toAuthError(error, 'Could not send the verification SMS') };
    }
  };

  const signOut = async (): Promise<void> => {
    const token = localStorage.getItem('token');
    if (token) {
      // Flush the final unsynced seconds before wiping the counter below —
      // independent of the /api/logout call so a logout-endpoint failure
      // can't also swallow this user's last few minutes of listening time.
      // Best-effort: capped at 3 s so signing out offline doesn't look hung.
      await Promise.race([
        syncListeningTime(token, getTotalListeningSeconds()).catch((error) => {
          console.error('Failed to flush listening time on logout:', error);
        }),
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ]);
      try {
        // skipAuthRedirect: if the token is already dead this 401s, and
        // firing the forced-logout path from inside a deliberate logout would
        // be redundant at best and re-entrant at worst.
        await api.post('/api/logout', {}, { skipAuthRedirect: true });
      } catch (error) {
        console.error('Logout error:', error);
      }
    }
    clearLocalSession();
  };

  const requestPasswordReset = async (email: string): Promise<ResetPasswordResult> => {
    try {
      const requestData: ResetPasswordRequest = { email };

      // skipAuth: unauthenticated by definition — no point leaking a bearer
      // token to an endpoint that ignores it.
      await api.post('/api/request-reset', requestData, { skipAuth: true });

      return { success: true, error: null };
    } catch (error) {
      return { success: false, error: toAuthError(error, 'Failed to send reset email') };
    }
  };

  const confirmPasswordReset = async (token: string, newPassword: string): Promise<ResetPasswordResult> => {
    try {
      const requestData: ResetPasswordConfirmRequest = { token, newPassword };

      await api.post('/api/reset', requestData, { skipAuth: true });

      return { success: true, error: null };
    } catch (error) {
      return { success: false, error: toAuthError(error, 'Failed to reset password') };
    }
  };

  // For fields the server has just confirmed through another endpoint — the
  // /welcome flow's answers and finish — so the gate sees them without a
  // round trip through validate-token. Never used to invent a signed-in user.
  const updateUser = useCallback((patch: Partial<User>): void => {
    setUser((current) => (current ? { ...current, ...patch } : current));
  }, []);

  const value: AuthContextValue = {
    user,
    loading,
    signIn,
    signUp,
    verifyPhone,
    resendPhoneCode,
    startPhoneVerification,
    signOut,
    signInAsTester,
    updateUser,
    requestPasswordReset,
    confirmPasswordReset
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
