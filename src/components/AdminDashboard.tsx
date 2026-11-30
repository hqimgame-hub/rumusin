import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { ADMIN_EMAIL, useFirebase } from '../context/FirebaseContext';
import type {
  AdminUserCounts,
  AdminUserDetails,
  UserProfile,
} from '../types/calculator';

type UserFilter = 'all' | 'recent_7d' | 'active_today' | 'dark_mode';
type DetailTab = 'formulas' | 'categories' | 'history';

function getMillis(ts?: { toMillis?: () => number } | null): number {
  if (ts && typeof ts.toMillis === 'function') {
    return ts.toMillis();
  }
  return 0;
}

function formatDateTime(ts?: { toDate?: () => Date } | null): string {
  if (!ts || typeof ts.toDate !== 'function') return '—';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(ts.toDate());
}

function formatRelative(ts?: { toMillis?: () => number } | null): string {
  const ms = getMillis(ts);
  if (!ms) return '—';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Baru saja';
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay} hari lalu`;
  return formatDateTime(ts as { toDate?: () => Date });
}

function csvEscape(val: string | number | boolean): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function AdminDashboard() {
  const {
    isAdmin,
    subscribeAdminUsers,
    fetchAdminUserCounts,
    fetchAdminUserDetails,
  } = useFirebase();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [countsByUid, setCountsByUid] = useState<Record<string, AdminUserCounts>>({});
  const [loadingCounts, setLoadingCounts] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<UserFilter>('all');
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('formulas');
  const [details, setDetails] = useState<AdminUserDetails | null>(null);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [copiedUid, setCopiedUid] = useState<string | null>(null);

  // Real-time subscription to registered users (admin-only)
  useEffect(() => {
    if (!isAdmin) return;
    setLoadingUsers(true);
    const unsubscribe = subscribeAdminUsers((list) => {
      setUsers(list);
      setLoadingUsers(false);
    });
    return () => unsubscribe();
  }, [isAdmin, subscribeAdminUsers]);

  // Fetch per-user counts whenever user list updates
  const loadCounts = useCallback(
    async (userList: UserProfile[]) => {
      if (!isAdmin || userList.length === 0) return;
      setLoadingCounts(true);
      try {
        const entries = await Promise.all(
          userList.map(async (u) => {
            try {
              const c = await fetchAdminUserCounts(u.uid);
              return [u.uid, c] as const;
            } catch {
              return [
                u.uid,
                { categoriesCount: 0, formulasCount: 0, historyCount: 0 },
              ] as const;
            }
          })
        );
        setCountsByUid(Object.fromEntries(entries));
      } finally {
        setLoadingCounts(false);
      }
    },
    [isAdmin, fetchAdminUserCounts]
  );

  useEffect(() => {
    if (users.length > 0) {
      void loadCounts(users);
    }
  }, [users, loadCounts]);

  // Auto-select first user if none selected
  useEffect(() => {
    if (!selectedUid && users.length > 0) {
      setSelectedUid(users[0].uid);
    } else if (selectedUid && users.length > 0 && !users.some((u) => u.uid === selectedUid)) {
      setSelectedUid(users[0].uid);
    }
  }, [selectedUid, users]);

  // Load details for selected user
  useEffect(() => {
    if (!isAdmin || !selectedUid) {
      setDetails(null);
      return;
    }
    let cancelled = false;
    setLoadingDetails(true);
    void fetchAdminUserDetails(selectedUid)
      .then((res) => {
        if (!cancelled) {
          setDetails(res);
          setCountsByUid((prev) => ({
            ...prev,
            [selectedUid]: {
              categoriesCount: res.categories.length,
              formulasCount: res.formulas.length,
              historyCount: res.history.length,
            },
          }));
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingDetails(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin, selectedUid, fetchAdminUserDetails]);

  const metrics = useMemo(() => {
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const oneDayMs = 24 * 60 * 60 * 1000;

    let new7d = 0;
    let active24h = 0;
    let darkCount = 0;
    let lightCount = 0;
    let degCount = 0;
    let radCount = 0;
    let seededCount = 0;
    let totalFormulas = 0;
    let totalCategories = 0;
    let totalHistory = 0;

    for (const u of users) {
      const createdMs = getMillis(u.createdAt);
      const updatedMs = getMillis(u.updatedAt);
      if (createdMs && now - createdMs <= sevenDaysMs) new7d += 1;
      if (updatedMs && now - updatedMs <= oneDayMs) active24h += 1;
      if (u.theme === 'dark') darkCount += 1;
      else lightCount += 1;
      if (u.angleUnit === 'rad') radCount += 1;
      else degCount += 1;
      if (u.hasSeeded) seededCount += 1;

      const c = countsByUid[u.uid];
      if (c) {
        totalCategories += c.categoriesCount;
        totalFormulas += c.formulasCount;
        totalHistory += c.historyCount;
      }
    }

    return {
      totalUsers: users.length,
      new7d,
      active24h,
      darkCount,
      lightCount,
      degCount,
      radCount,
      seededCount,
      totalFormulas,
      totalCategories,
      totalHistory,
    };
  }, [users, countsByUid]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const now = Date.now();
    const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
    const oneDayMs = 24 * 60 * 60 * 1000;

    return users.filter((u) => {
      if (filterMode === 'recent_7d') {
        const cMs = getMillis(u.createdAt);
        if (!cMs || now - cMs > sevenDaysMs) return false;
      } else if (filterMode === 'active_today') {
        const uMs = getMillis(u.updatedAt);
        if (!uMs || now - uMs > oneDayMs) return false;
      } else if (filterMode === 'dark_mode') {
        if (u.theme !== 'dark') return false;
      }

      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q)
      );
    });
  }, [users, searchQuery, filterMode]);

  const selectedUser = useMemo(
    () => users.find((u) => u.uid === selectedUid) ?? null,
    [users, selectedUid]
  );

  const handleCopyUid = async (uid: string) => {
    try {
      await navigator.clipboard.writeText(uid);
      setCopiedUid(uid);
      setTimeout(() => setCopiedUid(null), 1600);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'UID',
      'Nama',
      'Email',
      'Tema',
      'Satuan Sudut',
      'Status Rumus Awal',
      'Jumlah Kategori',
      'Jumlah Rumus',
      'Jumlah Riwayat',
      'Tanggal Daftar',
      'Terakhir Aktif',
    ];
    const rows = filteredUsers.map((u) => {
      const counts = countsByUid[u.uid] ?? {
        categoriesCount: 0,
        formulasCount: 0,
        historyCount: 0,
      };
      return [
        csvEscape(u.uid),
        csvEscape(u.displayName),
        csvEscape(u.email),
        csvEscape(u.theme),
        csvEscape(u.angleUnit.toUpperCase()),
        csvEscape(u.hasSeeded ? 'Aktif' : 'Belum'),
        csvEscape(counts.categoriesCount),
        csvEscape(counts.formulasCount),
        csvEscape(counts.historyCount),
        csvEscape(formatDateTime(u.createdAt)),
        csvEscape(formatDateTime(u.updatedAt)),
      ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `pengguna-rumusin-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (!isAdmin) {
    return null;
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
            <span>Konsol Administrator</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono break-all">{ADMIN_EMAIL}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900 dark:text-slate-50">
            Pengguna &amp; Aktivitas Aplikasi
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={loadingCounts || users.length === 0}
            onClick={() => void loadCounts(users)}
            className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-4 h-4 ${loadingCounts ? 'animate-spin' : ''}`} />
            <span>Segarkan Statistik</span>
          </button>

          <button
            type="button"
            disabled={filteredUsers.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Ekspor CSV</span>
          </button>
        </div>
      </div>

      {/* 4-Column Executive KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Total Pengguna Terdaftar
          </span>
          <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-50 tabular-nums">
            {loadingUsers ? '—' : metrics.totalUsers}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.seededCount} akun siap pakai
          </div>
        </div>

        <div className="bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Pendaftar 7 Hari Terakhir
          </span>
          <div className="text-2xl font-mono font-bold text-sky-600 dark:text-sky-400 tabular-nums">
            {loadingUsers ? '—' : metrics.new7d}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.active24h} aktif dalam 24 jam
          </div>
        </div>

        <div className="bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Total Rumus Tersimpan
          </span>
          <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-50 tabular-nums">
            {loadingUsers ? '—' : metrics.totalFormulas}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {metrics.totalCategories} total kategori
          </div>
        </div>

        <div className="bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-1.5">
          <span className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Riwayat &amp; Preferensi
          </span>
          <div className="text-2xl font-mono font-bold text-slate-900 dark:text-slate-50 tabular-nums">
            {loadingUsers ? '—' : metrics.totalHistory}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums flex flex-wrap items-center gap-1.5">
            <span>{metrics.darkCount} Gelap</span>
            <span aria-hidden="true">·</span>
            <span>{metrics.lightCount} Terang</span>
            <span aria-hidden="true">·</span>
            <span>{metrics.degCount} DEG / {metrics.radCount} RAD</span>
          </div>
        </div>
      </section>

      {/* Toolbar: Search & Segmented Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            placeholder="Cari nama, email, atau UID pengguna..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F141F] text-base sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40 focus:border-sky-500"
          />
        </div>

        <div
          className="inline-flex items-center p-1 rounded-lg bg-slate-100 dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 max-w-full overflow-x-auto"
          role="group"
          aria-label="Filter pengguna"
        >
          {(
            [
              { id: 'all', label: 'Semua' },
              { id: 'recent_7d', label: 'Baru (7 Hari)' },
              { id: 'active_today', label: 'Aktif 24 Jam' },
              { id: 'dark_mode', label: 'Mode Gelap' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1.5 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                filterMode === tab.id
                  ? 'bg-white dark:bg-[#161E2E] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: Users Table + Detail Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Users Table */}
        <section className="xl:col-span-7 bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100">
                Daftar Akun Pengguna
              </h2>
            </div>
            <span className="text-xs sm:text-sm font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {filteredUsers.length} akun
            </span>
          </div>

          {loadingUsers ? (
            <div className="p-10 flex items-center justify-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-sky-600 dark:text-sky-400" />
              <span>Memuat data pengguna...</span>
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              Tidak ada pengguna yang cocok dengan filter atau pencarian.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#07090E]/60 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3 px-4">Pengguna</th>
                    <th className="py-3 px-3 whitespace-nowrap">Terdaftar</th>
                    <th className="py-3 px-3 whitespace-nowrap">Aktif</th>
                    <th className="py-3 px-3 whitespace-nowrap">Preferensi</th>
                    <th className="py-3 px-4 text-right whitespace-nowrap">Kat / Rms / Rwy</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs sm:text-sm">
                  {filteredUsers.map((u) => {
                    const isSelected = u.uid === selectedUid;
                    const counts = countsByUid[u.uid];
                    const isAdminAccount = u.email.toLowerCase() === ADMIN_EMAIL;

                    return (
                      <tr
                        key={u.uid}
                        onClick={() => setSelectedUid(u.uid)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-sky-50/80 dark:bg-sky-950/30'
                            : 'hover:bg-slate-50 dark:hover:bg-[#131A29]/60'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3 min-w-[200px]">
                            {u.photoURL ? (
                              <img
                                src={u.photoURL}
                                alt={u.displayName}
                                referrerPolicy="no-referrer"
                                className="w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 object-cover shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold flex items-center justify-center shrink-0">
                                {(u.displayName || u.email || 'U').charAt(0).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-medium text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                                <span className="truncate">{u.displayName || 'Tanpa Nama'}</span>
                                {isAdminAccount && (
                                  <span className="text-xs font-normal text-sky-600 dark:text-sky-400 shrink-0">
                                    · Admin
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-500 dark:text-slate-400 truncate font-mono">
                                {u.email}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap font-mono text-xs tabular-nums">
                          {formatDateTime(u.createdAt)}
                        </td>
                        <td className="py-3 px-3 text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {formatRelative(u.updatedAt)}
                        </td>
                        <td className="py-3 px-3 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          <span>{u.theme === 'dark' ? 'Gelap' : 'Terang'}</span>
                          <span aria-hidden="true" className="mx-1 text-slate-400">·</span>
                          <span className="font-mono uppercase">{u.angleUnit}</span>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                          {counts
                            ? `${counts.categoriesCount} / ${counts.formulasCount} / ${counts.historyCount}`
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right Detail Inspector */}
        <aside className="xl:col-span-5 bg-white dark:bg-[#0F141F] border border-slate-200 dark:border-slate-800 rounded-xl p-4 sm:p-5 space-y-5">
          {!selectedUser ? (
            <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
              Pilih salah satu akun pengguna di tabel untuk melihat detail rumus, kategori, dan riwayat perhitungannya.
            </div>
          ) : (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {selectedUser.photoURL ? (
                    <img
                      src={selectedUser.photoURL}
                      alt={selectedUser.displayName}
                      referrerPolicy="no-referrer"
                      className="w-10 h-10 rounded-full border border-slate-200 dark:border-slate-700 object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-semibold flex items-center justify-center shrink-0">
                      {(selectedUser.displayName || selectedUser.email).charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {selectedUser.displayName || 'Tanpa Nama'}
                    </h2>
                    <p className="text-xs sm:text-sm font-mono text-slate-500 dark:text-slate-400 truncate">
                      {selectedUser.email}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleCopyUid(selectedUser.uid)}
                  title="Salin UID pengguna"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-mono text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
                >
                  {copiedUid === selectedUser.uid ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>UID</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 text-xs sm:text-sm">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Tanggal Daftar</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                    {formatDateTime(selectedUser.createdAt)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Terakhir Aktif</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200 tabular-nums">
                    {formatDateTime(selectedUser.updatedAt)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Preferensi</span>
                  <span className="text-slate-800 dark:text-slate-200">
                    {selectedUser.theme === 'dark' ? 'Mode Gelap' : 'Mode Terang'} ·{' '}
                    <span className="font-mono uppercase">{selectedUser.angleUnit}</span>
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">UID Akun</span>
                  <span className="font-mono text-slate-800 dark:text-slate-200 truncate block">
                    {selectedUser.uid}
                  </span>
                </div>
              </div>

              {/* Detail Tabs */}
              <div
                className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-[#07090E] border border-slate-200 dark:border-slate-800 overflow-x-auto"
                role="tablist"
              >
                {(
                  [
                    {
                      id: 'formulas',
                      label: `Rumus (${details?.formulas.length ?? countsByUid[selectedUser.uid]?.formulasCount ?? 0})`,
                    },
                    {
                      id: 'categories',
                      label: `Kategori (${details?.categories.length ?? countsByUid[selectedUser.uid]?.categoriesCount ?? 0})`,
                    },
                    {
                      id: 'history',
                      label: `Riwayat (${details?.history.length ?? countsByUid[selectedUser.uid]?.historyCount ?? 0})`,
                    },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={detailTab === tab.id}
                    onClick={() => setDetailTab(tab.id)}
                    className={`flex-1 px-2.5 py-2 rounded-md text-xs sm:text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      detailTab === tab.id
                        ? 'bg-white dark:bg-[#161E2E] text-sky-600 dark:text-sky-400 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {loadingDetails ? (
                <div className="py-10 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-4 h-4 animate-spin text-sky-600 dark:text-sky-400" />
                  <span>Memuat detail aktivitas pengguna...</span>
                </div>
              ) : !details ? null : detailTab === 'formulas' ? (
                details.formulas.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    Pengguna belum memiliki rumus tersimpan.
                  </p>
                ) : (
                  <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {details.formulas.map((f) => (
                      <div key={f.id} className="p-3.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {f.name}
                          </span>
                          <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0 tabular-nums">
                            {f.variables.length} var
                          </span>
                        </div>
                        <div className="font-mono text-xs sm:text-sm text-sky-700 dark:text-sky-300 truncate">
                          {f.expression}
                        </div>
                      </div>
                    ))}
                  </div>
                )
              ) : detailTab === 'categories' ? (
                details.categories.length === 0 ? (
                  <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                    Pengguna belum memiliki kategori.
                  </p>
                ) : (
                  <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                    {details.categories.map((c) => (
                      <div key={c.id} className="p-3.5 space-y-0.5">
                        <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {c.name}
                        </div>
                        {c.description && (
                          <div className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                            {c.description}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )
              ) : details.history.length === 0 ? (
                <p className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  Pengguna belum memiliki catatan riwayat perhitungan.
                </p>
              ) : (
                <div className="max-h-[340px] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg">
                  {details.history.map((h) => (
                    <div key={h.id} className="p-3.5 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span>
                          {h.sourceType === 'formula'
                            ? h.formulaName || 'Rumus Kustom'
                            : 'Kalkulator Saintifik'}
                        </span>
                        <span className="font-mono tabular-nums">{formatRelative(h.createdAt)}</span>
                      </div>
                      <div className="font-mono text-xs sm:text-sm text-slate-800 dark:text-slate-200 truncate">
                        {h.expression}
                      </div>
                      <div className="font-mono text-sm font-semibold text-sky-600 dark:text-sky-400 tabular-nums">
                        {h.result.includes('=') ? h.result : `= ${h.result}`}
                        {h.resultUnit ? ` ${h.resultUnit}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
