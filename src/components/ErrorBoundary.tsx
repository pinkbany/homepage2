import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application error:', error, info);
  }

  private handleReload = () => {
    this.setState({ hasError: false });
    window.location.reload();
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#e2fbf2] px-6 py-12 text-black">
          <div className="flex max-w-md flex-col items-center gap-5 rounded-[2rem] border-[3px] border-black bg-white p-8 text-center shadow-[8px_8px_0px_0px_#000000]">
            <h1 className="text-2xl font-black">화면을 불러오는 중 문제가 생겼어요</h1>
            <p className="text-base font-semibold text-neutral-700">
              잠시 후 다시 시도하거나 페이지를 새로고침해 주세요.
            </p>
            <button
              type="button"
              onClick={this.handleReload}
              className="min-h-11 cursor-pointer rounded-2xl border-[3px] border-black bg-[#ffe135] px-6 py-2.5 text-base font-black text-black shadow-[4px_4px_0px_0px_#000000]"
            >
              새로고침하기
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
