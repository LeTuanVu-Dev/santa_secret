import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled UI error', error.message, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="night-sky flex min-h-dvh items-center justify-center p-6 text-center">
        <div className="glass max-w-md rounded-2xl p-8">
          <h1 className="text-2xl font-semibold text-cream-50">Something went wrong</h1>
          <p className="mt-3 text-sm text-cream-200">
            The page hit an unexpected error. Please reload — your Secret Santa match is safe and will not change.
          </p>
          <button
            className="mt-6 rounded-xl bg-gold-400 px-5 py-2.5 font-semibold text-pine-950"
            onClick={() => window.location.reload()}
          >
            Reload page
          </button>
        </div>
      </main>
    );
  }
}
