export type AuthMode = 'login' | 'register';

export interface User {
  id: string;
  name: string;
  email: string;
  role?: string;
  createdAt?: string;
}

export interface LoginPayload {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
}

export interface RegisterFormValues extends RegisterPayload {
  confirmPassword: string;
  acceptTerms: boolean;
}

export interface AuthResponse {
  user: User;
  accessToken: string;
}

export interface ApiErrorPayload {
  message?: string;
  code?: string;
  retryAfterSeconds?: number;
  errors?: Record<string, string | string[]>;
}

export interface UpdateProfilePayload {
  name?: string;
  currentPassword?: string;
  newPassword?: string;
}

export interface ProfileFormValues {
  name: string;
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
}

export interface AuthSessionInfo {
  id: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export interface HealthStatus {
  ok: boolean;
  status: string;
  db: string;
  serverTime: string;
}

export type ValidationErrors<T> = Partial<Record<keyof T, string>>;
