import { useState } from 'react';
import { Moon, Sun, ArrowRight, Calculator, FolderKanban, History, Cloud } from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { evaluateExpression } from '../lib/mathEngine';

export function AuthGate() {
  const { signInWithGoogle, authBusy, authError, theme, setTheme } = useFirebase();
  const [previewMass, setPreviewMass] = useState('12');
  const [previewVelocity, setPreviewVelocity] = useState('15');

  const mNum = Number(previewMass);
  const vNum = Number(previewVelocity);
  const previewResult =
    Number.isFinite(mNum) && Number.isFinite(vNum) && previewMass !== '' && previewVelocity !== ''
      ? evaluateExpression('0.5 * m * v^2', { m: mNum, v: vNum }, 'deg')
      : { ok: false, formatted: '—' };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#07090E] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-6 border-b border-slate-200 dark:border-slate-800">
        <span className="text-xl sm:text-lg font-display font-bold tracking-tight whitespace-nowrap shrink-0">
          Rumusin
        </span>

        <nav className="hidden sm:flex items-center gap-6 text-sm text-slate-600 dark:text-slate-400">
          <a href="#fitur" className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0">
            Kemampuan
          </a>
          <a href="#pratinjau" className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0">
            Rumus Kustom
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => void setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label={theme === 'dark' ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
            className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 lg:py-20 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
        <section className="lg:col-span-7 space-y-6">
          <p className="text-sm font-medium tracking-wide text-sky-600 dark:text-sky-400">
            Instrumen Komputasi Saintifik &amp; Pustaka Rumus Pribadi
          </p>

          <h1
            className="text-3xl sm:text-5xl font-display font-bold tracking-tight text-slate-900 dark:text-slate-50 leading-tight"
            style={{ textWrap: 'balance' }}
          >
            Hitung ekspresi saintifik kompleks dan simpan rumus kustom Anda di satu tempat.
          </h1>

          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed max-w-xl">
            Rancang rumus matematika Anda sendiri, kelompokkan berdasarkan kategori, dan masukkan
            angka kapan saja untuk mendapatkan hasil otomatis secara instan. Masuk dengan Google
            untuk menyinkronkan seluruh rumus dan riwayat perhitungan Anda secara real-time di
            berbagai perangkat.
          </p>

          <div className="pt-2 space-y-3">
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              disabled={authBusy}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3 px-6 py-3.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-medium text-sm sm:text-base transition-colors cursor-pointer whitespace-nowrap"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              <span>{authBusy ? 'Menghubungkan akun...' : 'Masuk dengan Google'}</span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>

            {authError && (
              <p className="text-sm text-rose-600 dark:text-rose-400" role="alert">
                {authError}
              </p>
            )}
          </div>

          <div id="fitur" className="pt-8 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="flex items-start gap-3">
              <Calculator className="w-4 h-4 text-sky-600 dark:text-sky-400 mt-1 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Evaluasi Saintifik Lengkap
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Trigonometri DEG/RAD, fungsi hiperbolik, logaritma, faktorial, dan konstanta ilmiah.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <FolderKanban className="w-4 h-4 text-sky-600 dark:text-sky-400 mt-1 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Pembuat Rumus &amp; Kategori
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Deteksi variabel otomatis dari ekspresi matematika Anda, lengkap dengan satuan dan kategori.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <History className="w-4 h-4 text-sky-600 dark:text-sky-400 mt-1 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Riwayat Perhitungan
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Telusuri kembali rumus dan angka yang pernah dihitung, lalu muat ulang dalam satu klik.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Cloud className="w-4 h-4 text-sky-600 dark:text-sky-400 mt-1 shrink-0" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Sinkronisasi Cloud Real-time
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Seluruh rumus, kategori, preferensi mode gelap, dan riwayat tersimpan aman di akun Google Anda.
                </p>
              </div>
            </div>
          </div>
        </section>

        <section
          id="pratinjau"
          className="lg:col-span-5 bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5"
        >
          <div className="space-y-1">
            <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <span>Contoh Rumus Kustom</span>
              <span aria-hidden="true">·</span>
              <span>Fisika</span>
            </div>
            <h2 className="text-lg sm:text-xl font-display font-semibold text-slate-900 dark:text-slate-100">
              Energi Kinetik
            </h2>
          </div>

          <div className="p-3.5 rounded-lg bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 font-mono text-sm sm:text-base text-slate-800 dark:text-slate-200">
            Ek = 0.5 * m * v^2
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400 block">
                Massa benda (m) · kg
              </span>
              <input
                type="number"
                value={previewMass}
                onChange={(e) => setPreviewMass(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] font-mono text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400 block">
                Kecepatan (v) · m/s
              </span>
              <input
                type="number"
                value={previewVelocity}
                onChange={(e) => setPreviewVelocity(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] font-mono text-base sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
              />
            </label>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-baseline justify-between gap-4">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Hasil Otomatis
            </span>
            <div className="text-right">
              <span className="text-base sm:text-lg font-mono font-semibold text-slate-500 dark:text-slate-400 mr-1.5">
                Ek =
              </span>
              <span className="text-2xl sm:text-3xl font-mono font-bold text-sky-600 dark:text-sky-400 tabular-nums">
                {previewResult.formatted}
              </span>
              <span className="text-sm font-mono text-slate-500 dark:text-slate-400 ml-1.5">
                J
              </span>
            </div>
          </div>
        </section>
      </main>

      <footer className="w-full border-t border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>Rumusin · Instrumen Komputasi Saintifik</span>
          <span>
            Dikembangkan oleh{' '}
            <span className="font-medium text-slate-700 dark:text-slate-300">
              MIDStudio
            </span>
          </span>
        </div>
      </footer>
    </div>
  );
}
