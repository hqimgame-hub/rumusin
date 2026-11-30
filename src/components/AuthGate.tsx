import { useState } from 'react';
import {
  Moon,
  Sun,
  ArrowRight,
  ArrowLeft,
  Calculator,
  FolderKanban,
  History,
  Cloud,
  MailCheck,
  RefreshCw,
  Eye,
  EyeOff,
  Check,
  Circle,
} from 'lucide-react';
import { useFirebase } from '../context/FirebaseContext';
import { evaluateExpression } from '../lib/mathEngine';
import { BLUEPRINT_LIMITS } from '../types/calculator';

type AuthMode = 'login' | 'signup' | 'reset';

export function AuthGate() {
  const {
    user,
    isEmailVerified,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    resendVerificationEmail,
    refreshEmailVerification,
    clearAuthFeedback,
    signOutUser,
    authBusy,
    authError,
    authNotice,
    theme,
    setTheme,
  } = useFirebase();

  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [previewMass, setPreviewMass] = useState('12');
  const [previewVelocity, setPreviewVelocity] = useState('15');

  const passwordRules = {
    minLength: password.length >= 8,
    hasUpper: /[A-Z]/.test(password),
    hasDigit: /[0-9]/.test(password),
    hasSymbol: /[^A-Za-z0-9\s]/.test(password),
  };
  const passwordValid =
    passwordRules.minLength &&
    passwordRules.hasUpper &&
    passwordRules.hasDigit &&
    passwordRules.hasSymbol;
  const passwordsMatch =
    confirmPassword.length > 0 && password === confirmPassword;

  const mNum = Number(previewMass);
  const vNum = Number(previewVelocity);
  const previewResult =
    Number.isFinite(mNum) && Number.isFinite(vNum) && previewMass !== '' && previewVelocity !== ''
      ? evaluateExpression('0.5 * m * v^2', { m: mNum, v: vNum }, 'deg')
      : { ok: false, formatted: '—' };

  const switchMode = (nextMode: AuthMode) => {
    setAuthMode(nextMode);
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setShowConfirmPassword(false);
    clearAuthFeedback();
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await signInWithEmail(email, password);
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await signUpWithEmail(displayName, email, password, confirmPassword);
  };

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendPasswordReset(email);
  };

  const waitingVerification = Boolean(user && !isEmailVerified);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#07090E] text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-6 border-b border-slate-200 dark:border-slate-800">
        <span className="text-xl sm:text-lg font-display font-bold tracking-tight whitespace-nowrap shrink-0">
          Rumusin
        </span>

        <nav className="hidden sm:flex items-center gap-6 text-sm text-slate-600 dark:text-slate-400">
          <a
            href="#fitur"
            className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            Kemampuan
          </a>
          <a
            href="#pratinjau"
            className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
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

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12 lg:py-16 space-y-12 lg:space-y-16">
        {/* Hero + Auth Card Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          <div className="lg:col-span-7 space-y-5">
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
              Rancang persamaan matematika maupun fisika Anda sendiri, cari variabel mana saja
              secara bolak-balik, dan simpan riwayat perhitungan secara real-time di berbagai
              perangkat menggunakan email pribadi atau akun Google Anda.
            </p>
          </div>

          {/* Auth Card */}
          <div className="lg:col-span-5 bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
            {waitingVerification ? (
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className="p-2.5 rounded-lg bg-sky-50 dark:bg-sky-950/50 text-sky-600 dark:text-sky-400 shrink-0">
                    <MailCheck className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                      Verifikasi Email Anda
                    </h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                      Kami telah mengirimkan tautan verifikasi ke{' '}
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-200 break-all">
                        {user?.email}
                      </span>
                      . Klik tautan tersebut lalu tekan tombol konfirmasi di bawah.
                    </p>
                  </div>
                </div>

                {authNotice && (
                  <p
                    className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-700 dark:text-emerald-300"
                    role="status"
                  >
                    {authNotice}
                  </p>
                )}

                {authError && (
                  <p
                    className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300"
                    role="alert"
                  >
                    {authError}
                  </p>
                )}

                <div className="space-y-2.5 pt-1">
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void refreshEmailVerification()}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm sm:text-base font-medium transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-4 h-4 ${authBusy ? 'animate-spin' : ''}`} />
                    <span>{authBusy ? 'Memeriksa status...' : 'Saya Sudah Verifikasi'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void resendVerificationEmail()}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#07090E] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-sm font-medium transition-colors cursor-pointer"
                  >
                    <span>Kirim Ulang Email Verifikasi</span>
                  </button>

                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void signOutUser()}
                    className="w-full min-h-[40px] py-2 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 transition-colors cursor-pointer"
                  >
                    Keluar &amp; Gunakan Akun Lain
                  </button>
                </div>
              </div>
            ) : (
              <>
                {authMode === 'reset' ? (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={() => switchMode('login')}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Kembali ke Masuk</span>
                      </button>
                      <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100 pt-1">
                        Atur Ulang Kata Sandi
                      </h2>
                      <p className="text-sm text-slate-600 dark:text-slate-400">
                        Masukkan email terdaftar Anda untuk menerima tautan pemulihan kata sandi.
                      </p>
                    </div>

                    <form onSubmit={(e) => void handleResetSubmit(e)} className="space-y-3.5">
                      <label className="block space-y-1.5">
                        <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                          Alamat Email
                        </span>
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          placeholder="nama@email.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
                        />
                      </label>

                      {authNotice && (
                        <p
                          className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-700 dark:text-emerald-300"
                          role="status"
                        >
                          {authNotice}
                        </p>
                      )}

                      {authError && (
                        <p
                          className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300"
                          role="alert"
                        >
                          {authError}
                        </p>
                      )}

                      <button
                        type="submit"
                        disabled={authBusy}
                        className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-medium text-sm sm:text-base transition-colors cursor-pointer"
                      >
                        <span>{authBusy ? 'Mengirim...' : 'Kirim Tautan Reset'}</span>
                        <ArrowRight className="w-4 h-4 shrink-0" />
                      </button>
                    </form>
                  </div>
                ) : (
                  <>
                    {/* Segmented Masuk / Daftar Switcher */}
                    <div
                      className="grid grid-cols-2 p-1 rounded-lg bg-slate-100 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800"
                      role="tablist"
                      aria-label="Pilih metode akun"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={authMode === 'login'}
                        onClick={() => switchMode('login')}
                        className={`min-h-[40px] py-2 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                          authMode === 'login'
                            ? 'bg-white dark:bg-[#161E2E] text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        Masuk
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={authMode === 'signup'}
                        onClick={() => switchMode('signup')}
                        className={`min-h-[40px] py-2 rounded-md text-sm font-medium transition-colors cursor-pointer ${
                          authMode === 'signup'
                            ? 'bg-white dark:bg-[#161E2E] text-slate-900 dark:text-slate-100 shadow-xs'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        Daftar
                      </button>
                    </div>

                    {authMode === 'login' ? (
                      <form onSubmit={(e) => void handleLoginSubmit(e)} className="space-y-3.5">
                        <label className="block space-y-1.5">
                          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                            Email
                          </span>
                          <input
                            type="email"
                            required
                            autoComplete="email"
                            placeholder="nama@email.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
                          />
                        </label>

                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <label
                              htmlFor="login-password"
                              className="text-sm font-medium text-slate-700 dark:text-slate-300"
                            >
                              Kata Sandi
                            </label>
                            <button
                              type="button"
                              onClick={() => switchMode('reset')}
                              className="text-xs sm:text-sm text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              Lupa kata sandi?
                            </button>
                          </div>
                          <div className="relative">
                            <input
                              id="login-password"
                              type={showPassword ? 'text' : 'password'}
                              required
                              autoComplete="current-password"
                              placeholder="Masukkan kata sandi"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              className="w-full pl-3.5 pr-11 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                              className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>

                        {authNotice && (
                          <p
                            className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-700 dark:text-emerald-300"
                            role="status"
                          >
                            {authNotice}
                          </p>
                        )}

                        {authError && (
                          <p
                            className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300"
                            role="alert"
                          >
                            {authError}
                          </p>
                        )}

                        <button
                          type="submit"
                          disabled={authBusy}
                          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-medium text-sm sm:text-base transition-colors cursor-pointer"
                        >
                          <span>{authBusy ? 'Memproses...' : 'Masuk dengan Email'}</span>
                          <ArrowRight className="w-4 h-4 shrink-0" />
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={(e) => void handleSignupSubmit(e)} className="space-y-3.5">
                        <label className="block space-y-1.5">
                          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                            Nama Lengkap
                          </span>
                          <input
                            type="text"
                            required
                            maxLength={BLUEPRINT_LIMITS.DISPLAY_NAME_MAX}
                            autoComplete="name"
                            placeholder="Contoh: Budi Santoso"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
                          />
                        </label>

                        <label className="block space-y-1.5">
                          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">
                            Email
                          </span>
                          <input
                            type="email"
                            required
                            maxLength={BLUEPRINT_LIMITS.EMAIL_MAX}
                            autoComplete="email"
                            placeholder="nama@email.com"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
                          />
                        </label>

                        <div className="space-y-2">
                          <label
                            htmlFor="signup-password"
                            className="text-sm font-medium text-slate-700 dark:text-slate-300 block"
                          >
                            Kata Sandi
                          </label>
                          <div className="relative">
                            <input
                              id="signup-password"
                              type={showPassword ? 'text' : 'password'}
                              required
                              minLength={8}
                              autoComplete="new-password"
                              placeholder="Min. 8 karakter, huruf besar, angka & simbol"
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              className="w-full pl-3.5 pr-11 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                              className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>

                          {/* Live Password Requirements */}
                          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 pt-0.5 text-xs">
                            {(
                              [
                                { ok: passwordRules.minLength, label: 'Min. 8 karakter' },
                                { ok: passwordRules.hasUpper, label: 'Huruf besar (A–Z)' },
                                { ok: passwordRules.hasDigit, label: 'Angka (0–9)' },
                                { ok: passwordRules.hasSymbol, label: 'Simbol (!@#$...)' },
                              ] as const
                            ).map((rule) => (
                              <div
                                key={rule.label}
                                className={`flex items-center gap-1.5 ${
                                  rule.ok
                                    ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                    : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {rule.ok ? (
                                  <Check className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <Circle className="w-3 h-3 shrink-0 opacity-60" />
                                )}
                                <span>{rule.label}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="signup-confirm-password"
                            className="text-sm font-medium text-slate-700 dark:text-slate-300 block"
                          >
                            Konfirmasi Kata Sandi
                          </label>
                          <div className="relative">
                            <input
                              id="signup-confirm-password"
                              type={showConfirmPassword ? 'text' : 'password'}
                              required
                              minLength={8}
                              autoComplete="new-password"
                              placeholder="Ulangi kata sandi di atas"
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              className="w-full pl-3.5 pr-11 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07090E] text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
                            />
                            <button
                              type="button"
                              onClick={() => setShowConfirmPassword((v) => !v)}
                              aria-label={
                                showConfirmPassword
                                  ? 'Sembunyikan konfirmasi kata sandi'
                                  : 'Lihat konfirmasi kata sandi'
                              }
                              className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                              {showConfirmPassword ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>

                          {confirmPassword.length > 0 ? (
                            <p
                              className={`text-xs ${
                                passwordsMatch
                                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                                  : 'text-rose-600 dark:text-rose-400'
                              }`}
                            >
                              {passwordsMatch ? 'Kata sandi cocok.' : 'Kata sandi belum cocok.'}
                            </p>
                          ) : (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              Tautan verifikasi akan dikirim ke email Anda setelah mendaftar.
                            </p>
                          )}
                        </div>

                        {authNotice && (
                          <p
                            className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-sm text-emerald-700 dark:text-emerald-300"
                            role="status"
                          >
                            {authNotice}
                          </p>
                        )}

                        {authError && (
                          <p
                            className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 text-sm text-rose-700 dark:text-rose-300"
                            role="alert"
                          >
                            {authError}
                          </p>
                        )}

                        <button
                          type="submit"
                          disabled={authBusy || !passwordValid || !passwordsMatch}
                          className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-medium text-sm sm:text-base transition-colors cursor-pointer"
                        >
                          <span>{authBusy ? 'Mendaftarkan...' : 'Daftar Akun Baru'}</span>
                          <ArrowRight className="w-4 h-4 shrink-0" />
                        </button>
                      </form>
                    )}

                    <div className="relative flex items-center py-0.5">
                      <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                      <span className="shrink-0 mx-3 text-xs text-slate-500 dark:text-slate-400">
                        atau
                      </span>
                      <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                    </div>

                    <button
                      type="button"
                      onClick={() => void signInWithGoogle()}
                      disabled={authBusy}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-3 px-5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#07090E] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 text-slate-800 dark:text-slate-100 font-medium text-sm sm:text-base transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                        <path
                          fill="currentColor"
                          d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                        />
                      </svg>
                      <span>Lanjutkan dengan Google</span>
                    </button>
                  </>
                )}
              </>
            )}
          </div>
        </section>

        {/* Capabilities + Live Interactive Formula Preview */}
        <section className="pt-10 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div id="fitur" className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="flex items-start gap-3">
              <Calculator className="w-4 h-4 text-sky-600 dark:text-sky-400 mt-1 shrink-0" />
              <div>
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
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
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                  Pembuat Rumus &amp; Kategori
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Deteksi variabel otomatis dari persamaan Fisika &amp; Matematika Anda secara bolak-balik.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <History className="w-4 h-4 text-sky-600 dark:text-sky-400 mt-1 shrink-0" />
              <div>
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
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
                <h2 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100">
                  Sinkronisasi Cloud Real-time
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Seluruh rumus, kategori, preferensi mode gelap, dan riwayat tersimpan aman di akun Anda.
                </p>
              </div>
            </div>
          </div>

          <div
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
          </div>
        </section>
      </main>

      <footer className="w-full border-t border-slate-200 dark:border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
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
