import type {
  LoginPayload,
  ProfileFormValues,
  RegisterFormValues,
  ValidationErrors,
} from '../types/auth';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export interface PasswordStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: string;
}

export interface PasswordRequirementItem {
  id: 'length' | 'upper' | 'digit' | 'bonus';
  label: string;
  met: boolean;
  optional?: boolean;
}

/**
 * Evaluates password rules for interactive checklist feedback in registration/profile forms.
 */
export function getPasswordRequirements(password: string): PasswordRequirementItem[] {
  return [
    {
      id: 'length',
      label: 'Minimum 8 znaków',
      met: password.length >= 8,
    },
    {
      id: 'upper',
      label: 'Co najmniej 1 wielka litera (A–Z)',
      met: /[A-Z]/.test(password),
    },
    {
      id: 'digit',
      label: 'Co najmniej 1 cyfra (0–9)',
      met: /\d/.test(password),
    },
    {
      id: 'bonus',
      label: 'Znak specjalny lub 12+ znaków',
      met: /[^A-Za-z0-9]/.test(password) || password.length >= 12,
      optional: true,
    },
  ];
}

/**
 * Generates a strong password meeting all policy requirements.
 */
export function generateStrongPassword(length = 14): string {
  const safeLen = Math.max(10, Math.min(32, length));
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const digits = '23456789';
  const symbols = '!@#$%^&*-_+=';
  const all = lower + upper + digits + symbols;

  const randomIndex = (max: number): number => {
    const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
    if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      cryptoObj.getRandomValues(buf);
      return buf[0] % max;
    }
    return Math.floor(Math.random() * max);
  };

  const chars = [
    lower[randomIndex(lower.length)],
    upper[randomIndex(upper.length)],
    digits[randomIndex(digits.length)],
    symbols[randomIndex(symbols.length)],
  ];

  while (chars.length < safeLen) {
    chars.push(all[randomIndex(all.length)]);
  }

  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}

/**
 * Validates login form fields and returns localized error messages per field.
 */
export function validateLogin(
  values: LoginPayload,
): ValidationErrors<LoginPayload> {
  const errors: ValidationErrors<LoginPayload> = {};
  const email = values.email.trim();

  if (!email) {
    errors.email = 'Adres e-mail jest wymagany.';
  } else if (!EMAIL_REGEX.test(email)) {
    errors.email = 'Podaj poprawny adres e-mail.';
  }

  if (!values.password) {
    errors.password = 'Hasło jest wymagane.';
  } else if (values.password.length < 6) {
    errors.password = 'Hasło musi mieć co najmniej 6 znaków.';
  }

  return errors;
}

/**
 * Validates registration form fields including password rules and confirmation.
 */
export function validateRegister(
  values: RegisterFormValues,
): ValidationErrors<RegisterFormValues> {
  const errors: ValidationErrors<RegisterFormValues> = {};
  const name = values.name.trim();
  const email = values.email.trim();

  if (!name) {
    errors.name = 'Imię lub nazwa użytkownika jest wymagana.';
  } else if (name.length < 2) {
    errors.name = 'Nazwa musi mieć co najmniej 2 znaki.';
  } else if (name.length > 60) {
    errors.name = 'Nazwa może mieć maksymalnie 60 znaków.';
  }

  if (!email) {
    errors.email = 'Adres e-mail jest wymagany.';
  } else if (!EMAIL_REGEX.test(email)) {
    errors.email = 'Podaj poprawny adres e-mail.';
  }

  if (!values.password) {
    errors.password = 'Hasło jest wymagane.';
  } else if (values.password.length < 8) {
    errors.password = 'Hasło musi mieć co najmniej 8 znaków.';
  } else if (values.password.length > 128) {
    errors.password = 'Hasło może mieć maksymalnie 128 znaków.';
  } else if (!/[A-Z]/.test(values.password) || !/\d/.test(values.password)) {
    errors.password =
      'Hasło musi zawierać co najmniej jedną wielką literę oraz jedną cyfrę.';
  }

  if (!values.confirmPassword) {
    errors.confirmPassword = 'Potwierdź swoje hasło.';
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = 'Hasła nie są identyczne.';
  }

  if (!values.acceptTerms) {
    errors.acceptTerms = 'Musisz zaakceptować regulamin, aby utworzyć konto.';
  }

  return errors;
}

/**
 * Validates account profile & optional password change form fields.
 */
export function validateProfileUpdate(
  values: ProfileFormValues,
): ValidationErrors<ProfileFormValues> {
  const errors: ValidationErrors<ProfileFormValues> = {};
  const name = values.name.trim();

  if (!name) {
    errors.name = 'Nazwa użytkownika jest wymagana.';
  } else if (name.length < 2) {
    errors.name = 'Nazwa musi mieć co najmniej 2 znaki.';
  } else if (name.length > 60) {
    errors.name = 'Nazwa może mieć maksymalnie 60 znaków.';
  }

  if (values.newPassword) {
    if (!values.currentPassword) {
      errors.currentPassword = 'Podaj obecne hasło, aby ustawić nowe.';
    }
    if (values.newPassword.length < 8) {
      errors.newPassword = 'Nowe hasło musi mieć co najmniej 8 znaków.';
    } else if (values.newPassword.length > 128) {
      errors.newPassword = 'Nowe hasło może mieć maksymalnie 128 znaków.';
    } else if (!/[A-Z]/.test(values.newPassword) || !/\d/.test(values.newPassword)) {
      errors.newPassword =
        'Nowe hasło musi zawierać co najmniej jedną wielką literę oraz jedną cyfrę.';
    }
    if (!values.confirmNewPassword) {
      errors.confirmNewPassword = 'Potwierdź nowe hasło.';
    } else if (values.confirmNewPassword !== values.newPassword) {
      errors.confirmNewPassword = 'Nowe hasła nie są identyczne.';
    }
  }

  return errors;
}

/**
 * Computes a 0-4 password strength score for UI feedback.
 */
export function getPasswordStrength(password: string): PasswordStrength {
  if (!password) {
    return { score: 0, label: 'Brak hasła' };
  }

  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password) || password.length >= 12) score += 1;

  const clamped = Math.min(4, Math.max(1, score)) as 1 | 2 | 3 | 4;
  const labels: Record<1 | 2 | 3 | 4, string> = {
    1: 'Słabe',
    2: 'Średnie',
    3: 'Dobre',
    4: 'Silne',
  };

  return { score: clamped, label: labels[clamped] };
}

/**
 * Returns true when at least one validation error message is present.
 */
export function hasValidationErrors<T extends object>(
  errors: ValidationErrors<T>,
): boolean {
  return Object.values(errors).some(Boolean);
}
