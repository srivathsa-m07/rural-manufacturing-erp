import { Component, type ErrorInfo, type ReactNode } from 'react';
import { IconAlertTriangle } from './Icons.tsx';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering error occurred.',
    };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: null });
  };

  override render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="error-boundary-card" role="alert">
          <div className="error-boundary-icon">
            <IconAlertTriangle size={24} />
          </div>
          <h2>{this.props.fallbackTitle ?? 'Something went wrong in this module'}</h2>
          <p className="muted">
            {this.state.errorMessage ?? 'Please try reloading this section or refreshing the page.'}
          </p>
          <div style={{ display: 'flex', gap: '0.65rem', marginTop: '1rem' }}>
            <button type="button" className="btn" onClick={this.handleReset}>
              Retry Module
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                window.location.reload();
              }}
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
