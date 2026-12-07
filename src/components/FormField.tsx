import {
  useState,
  type InputHTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from 'react';

interface FormFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  isPassword?: boolean;
  leftIcon?: ReactNode;
  labelAction?: ReactNode;
}

export function FormField({
  id,
  label,
  error,
  hint,
  isPassword = false,
  leftIcon,
  labelAction,
  type = 'text',
  className = '',
  onKeyDown,
  onKeyUp,
  onBlur,
  ...props
}: FormFieldProps) {
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);

  const resolvedType = isPassword ? (showPassword ? 'text' : 'password') : type;
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const capsId = `${id}-caps`;

  const describedBy =
    [
      error ? errorId : null,
      hint ? hintId : null,
      isPassword && capsLockOn ? capsId : null,
    ]
      .filter(Boolean)
      .join(' ') || undefined;

  const updateCapsLockState = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!isPassword) return;
    if (typeof e.getModifierState === 'function') {
      setCapsLockOn(e.getModifierState('CapsLock'));
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="block text-xs font-semibold tracking-wide text-slate-300"
        >
          {label}
        </label>
        {labelAction}
      </div>

      <div className="group relative">
        {leftIcon && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-500 transition-colors group-focus-within:text-indigo-400"
          >
            {leftIcon}
          </span>
        )}

        <input
          id={id}
          type={resolvedType}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          onKeyDown={(e) => {
            updateCapsLockState(e);
            onKeyDown?.(e);
          }}
          onKeyUp={(e) => {
            updateCapsLockState(e);
            onKeyUp?.(e);
          }}
          onBlur={(e) => {
            setCapsLockOn(false);
            onBlur?.(e);
          }}
          className={[
            'w-full rounded-xl border bg-[#0b0c14]/90 py-2.5 text-sm text-slate-100',
            leftIcon ? 'pl-9' : 'pl-3.5',
            isPassword ? 'pr-16' : 'pr-3.5',
            'placeholder:text-slate-500 transition-all duration-150 outline-none',
            'focus:ring-4',
            error
              ? 'border-rose-500/75 focus:border-rose-400 focus:ring-rose-500/20'
              : 'border-white/10 hover:border-white/20 focus:border-indigo-400 focus:bg-[#0e101c] focus:ring-indigo-500/20',
            className,
          ]
            .filter(Boolean)
            .join(' ')}
          {...props}
        />

        {isPassword && (
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute inset-y-0 right-2 my-auto inline-flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-semibold text-slate-400 transition-colors hover:bg-white/10 hover:text-slate-100"
            aria-label={showPassword ? 'Ukryj hasło' : 'Pokaż hasło'}
          >
            {showPassword ? 'Ukryj' : 'Pokaż'}
          </button>
        )}
      </div>

      {isPassword && capsLockOn && (
        <p
          id={capsId}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300"
        >
          <span aria-hidden="true">⇪</span>
          Caps Lock jest włączony
        </p>
      )}

      {hint && !error && (
        <p id={hintId} className="text-[11px] text-slate-400">
          {hint}
        </p>
      )}

      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-rose-400">
          {error}
        </p>
      )}
    </div>
  );
}
