import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface EstadoBoundary {
  erro: string | null;
}

class ErrorBoundary extends Component<{ children: ReactNode }, EstadoBoundary> {
  state: EstadoBoundary = { erro: null };

  static getDerivedStateFromError(error: Error): EstadoBoundary {
    return { erro: error?.message || String(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[App ErrorBoundary]', error, info.componentStack);
  }

  render(): ReactNode {
    if (this.state.erro) {
      return (
        <div className="flex h-full w-full items-center justify-center bg-[#0d141b] p-6 text-slate-100">
          <div className="max-w-md rounded-lg border border-red-400/30 bg-[#141f2a] p-5 shadow-xl">
            <h1 className="text-base font-semibold text-red-200">Erro ao carregar o jogo</h1>
            <p className="mt-2 break-words font-mono text-xs text-slate-300">{this.state.erro}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 rounded bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/30"
            >
              Recarregar página
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
