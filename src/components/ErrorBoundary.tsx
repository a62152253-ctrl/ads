import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
  title?: string;
  resetKey?: string;
  onBackHome?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Wystąpił nieoczekiwany błąd renderowania.',
    };
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (typeof console !== 'undefined' && typeof console.error === 'function') {
      console.error('[ExcaliStudio ErrorBoundary]', error, info.componentStack);
    }
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="flex min-h-screen items-center justify-center bg-[#080910] px-4 text-slate-100"
      >
        <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-[#101322] p-6 shadow-2xl">
          <div className="flex items-center gap-2.5 text-rose-400">
            <span className="text-xl" aria-hidden="true">
              ⚠
            </span>
            <h2 className="text-base font-bold">
              {this.props.title ?? 'Coś poszło nie tak w tym widoku'}
            </h2>
          </div>
          <p className="mt-2 rounded-xl border border-white/10 bg-black/30 px-3 py-2 font-mono text-xs text-slate-300 break-words">
            {this.state.message}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={this.handleReset}
              className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-indigo-500"
            >
              Spróbuj ponownie
            </button>
            {this.props.onBackHome && (
              <button
                type="button"
                onClick={() => {
                  this.handleReset();
                  this.props.onBackHome?.();
                }}
                className="rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/10"
              >
                Wróć do Home
              </button>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="ml-auto rounded-xl border border-white/10 px-3 py-2 text-xs text-slate-400 transition hover:text-slate-200"
            >
              Odśwież stronę
            </button>
          </div>
        </div>
      </div>
    );
  }
}
