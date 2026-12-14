import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      const friendly = this.state.error.message;

      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F3F4F6] px-4 text-[#1C1F26]">
          <div className="w-full max-w-md rounded-2xl border border-[#E2E5EC] bg-white p-6 shadow-sm">
            <p className="text-xs font-semibold text-[#6B47E9]">VeloRent</p>
            <h1 className="font-display mt-1 text-xl font-extrabold">
              Something interrupted your session
            </h1>
            <p className="mt-2 break-words text-sm text-[#5B606B]">{friendly}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ error: null });
                window.location.reload();
              }}
              className="mt-5 h-10 rounded-lg bg-[#6B47E9] px-5 text-sm font-semibold text-white hover:bg-[#5935D6] cursor-pointer"
            >
              Reload VeloRent
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
