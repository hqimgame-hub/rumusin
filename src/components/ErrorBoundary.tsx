import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Terjadi kesalahan pada aplikasi.',
    };
  }

  override componentDidCatch(error: Error) {
    console.error('Uncaught application error:', error);
  }

  override render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      if (friendlyMessage.includes('Missing or insufficient permissions')) {
        friendlyMessage =
          'Akses ke data cloud ditolak oleh aturan keamanan. Pastikan akun Google Anda sudah terverifikasi dan coba muat ulang.';
      } else if (friendlyMessage.includes('Quota exceeded')) {
        friendlyMessage =
          'Kuota harian basis data tercapai. Kuota akan direset keesokan harinya.';
      } else if (
        friendlyMessage.includes('the client is offline') ||
        friendlyMessage.includes('unavailable')
      ) {
        friendlyMessage =
          'Koneksi ke server cloud terputus sementara. Periksa koneksi internet Anda lalu muat ulang.';
      }

      return (
        <div className="min-h-screen bg-slate-50 dark:bg-[#07090E] text-slate-900 dark:text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-3 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h1 className="text-lg font-semibold">Terjadi Gangguan Sinkronisasi</h1>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
