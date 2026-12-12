import { Component, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { AlertTriangle } from "lucide-react";

type Props = { children: ReactNode };
type State = { hasError: boolean; message: string | null };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message };
  }

  componentDidCatch(error: Error) {
    console.error("[error-boundary] Render error caught:", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-background px-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-2xl">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10">
              <AlertTriangle className="h-6 w-6 text-destructive" />
            </div>
            <h1 className="mb-2 text-xl font-bold">Something went wrong</h1>
            <p className="mb-6 text-sm text-muted-foreground">
              Ahbee Studio hit an unexpected error. Your data is safe — try reloading the page.
            </p>
            {this.state.message && (
              <p className="mb-6 break-words rounded-lg bg-muted p-3 text-left font-mono text-xs text-muted-foreground">
                {this.state.message}
              </p>
            )}
            <Button onClick={() => window.location.reload()} className="w-full">
              Reload page
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
