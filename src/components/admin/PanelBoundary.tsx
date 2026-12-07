import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from '@/lib/monitoring';
import { captureError } from '@/lib/sentry';

/** One admin panel that breaks shows a note instead of taking the whole admin page with it */
export default class PanelBoundary extends Component<{ name: string; children: ReactNode }, { failed: string | null }> {
  state = { failed: null as string | null };

  static getDerivedStateFromError(error: Error) {
    return { failed: error.message || 'okänt fel' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    reportError(error, `admin ${this.props.name}${info.componentStack?.split('\n').slice(0, 3).join(' ') ?? ''}`);
    captureError(error, info.componentStack ?? undefined);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm">
        <p className="font-medium">{this.props.name} kunde inte visas.</p>
        <p className="mt-1 text-muted-foreground">Resten av sidan fungerar. Fel: {this.state.failed}</p>
      </div>
    );
  }
}
