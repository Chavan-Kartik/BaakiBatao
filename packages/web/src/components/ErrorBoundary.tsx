import { Component, type ReactNode } from 'react';

/**
 * Without this, one error in one screen leaves a blank page. The rest of the
 * site stays usable, and the message says what is still safe.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-[520px] px-4 py-16 text-center">
        <h1 className="text-[18px] font-semibold tracking-[-0.03em]">This page stopped working</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-text-2">
          Your cases are still saved in this browser. Reload to try again. If you were using an old tab, reloading also
          gets the current version.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 h-10 rounded-full bg-ink px-5 text-[13px] font-medium text-paper"
        >
          Reload
        </button>
      </div>
    );
  }
}
