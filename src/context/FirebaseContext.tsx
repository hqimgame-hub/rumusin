import React, { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  BLUEPRINT_LIMITS,
  type AdminUserCounts,
  type AdminUserDetails,
  type AngleUnit,
  type CalculationHistoryItem,
  type CustomFormula,
  type FormulaCategory,
  type FormulaVariable,
  type HistoryInputEntry,
  type ThemeMode,
  type UserProfile,
} from '../types/calculator';
import { STARTER_CATEGORIES, STARTER_FORMULAS } from '../data/starterFormulas';

export const ADMIN_EMAIL = 'hqim.game@gmail.com';

interface FirebaseContextValue {
  user: User | null;
  isEmailVerified: boolean;
  isAdmin: boolean;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  authNotice: string | null;
  profile: UserProfile | null;
  categories: FormulaCategory[];
  formulas: CustomFormula[];
  history: CalculationHistoryItem[];
  dataLoading: boolean;
  theme: ThemeMode;
  angleUnit: AngleUnit;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    displayName: string,
    email: string,
    password: string,
    confirmPassword: string
  ) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  resendVerificationEmail: () => Promise<boolean>;
  refreshEmailVerification: () => Promise<boolean>;
  clearAuthFeedback: () => void;
  signOutUser: () => Promise<void>;
  setTheme: (next: ThemeMode) => Promise<void>;
  setAngleUnit: (next: AngleUnit) => Promise<void>;
  createCategory: (name: string, description: string) => Promise<string>;
  updateCategory: (categoryId: string, name: string, description: string) => Promise<void>;
  deleteCategory: (categoryId: string) => Promise<void>;
  createFormula: (input: {
    categoryId: string;
    name: string;
    expression: string;
    description: string;
    resultUnit: string;
    variables: FormulaVariable[];
    isPinned?: boolean;
  }) => Promise<string>;
  updateFormula: (
    formulaId: string,
    input: {
      categoryId: string;
      name: string;
      expression: string;
      description: string;
      resultUnit: string;
      variables: FormulaVariable[];
      isPinned: boolean;
    }
  ) => Promise<void>;
  togglePinFormula: (formulaId: string, isPinned: boolean) => Promise<void>;
  deleteFormula: (formulaId: string) => Promise<void>;
  addHistoryEntry: (entry: {
    sourceType: 'scientific' | 'formula';
    formulaId?: string;
    formulaName?: string;
    categoryName?: string;
    expression: string;
    inputs?: HistoryInputEntry[];
    result: string;
    resultUnit?: string;
    angleUnit: AngleUnit;
  }) => Promise<void>;
  deleteHistoryEntry: (historyId: string) => Promise<void>;
  clearAllHistory: () => Promise<void>;
  resetToStarterData: () => Promise<void>;
  subscribeAdminUsers: (onUsers: (users: UserProfile[]) => void) => () => void;
  fetchAdminUserCounts: (targetUserId: string) => Promise<AdminUserCounts>;
  fetchAdminUserDetails: (targetUserId: string) => Promise<AdminUserDetails>;
}

const FirebaseContext = createContext<FirebaseContextValue | null>(null);

const THEME_STORAGE_KEY = 'kalibra_theme';
const ANGLE_STORAGE_KEY = 'kalibra_angle_unit';

function getInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      return 'dark';
    }
  } catch {
    // ignore storage access issues
  }
  return 'light';
}

function getInitialAngleUnit(): AngleUnit {
  try {
    const saved = localStorage.getItem(ANGLE_STORAGE_KEY);
    if (saved === 'deg' || saved === 'rad') return saved;
  } catch {
    // ignore
  }
  return 'deg';
}

function clampString(val: string, maxLen: number): string {
  return val.trim().slice(0, maxLen);
}

function sanitizeVariables(vars: FormulaVariable[]): FormulaVariable[] {
  return vars.slice(0, BLUEPRINT_LIMITS.VARIABLES_MAX).map((v) => ({
    name: String(v.name || '').trim().slice(0, 40),
    label: String(v.label || v.name || '').trim().slice(0, 80),
    unit: String(v.unit || '').trim().slice(0, 24),
    defaultValue: String(v.defaultValue ?? '').trim().slice(0, 40),
  }));
}

function sanitizeHistoryInputs(inputs: HistoryInputEntry[] = []): HistoryInputEntry[] {
  return inputs.slice(0, BLUEPRINT_LIMITS.VARIABLES_MAX).map((item) => ({
    name: String(item.name || '').trim().slice(0, 40),
    label: String(item.label || item.name || '').trim().slice(0, 80),
    value: String(item.value ?? '').trim().slice(0, 60),
    unit: String(item.unit || '').trim().slice(0, 24),
  }));
}

function getTimestampMillis(ts?: { toMillis?: () => number } | null): number {
  if (ts && typeof ts.toMillis === 'function') {
    return ts.toMillis();
  }
  return Date.now();
}

function mapAuthErrorMessage(err: unknown, fallback: string): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'Email ini sudah terdaftar. Silakan masuk atau gunakan email lain.';
    case 'auth/invalid-email':
      return 'Format alamat email tidak valid.';
    case 'auth/weak-password':
      return 'Kata sandi terlalu lemah. Gunakan minimal 6 karakter.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Email atau kata sandi salah.';
    case 'auth/user-disabled':
      return 'Akun ini telah dinonaktifkan.';
    case 'auth/too-many-requests':
      return 'Terlalu banyak percobaan. Tunggu beberapa saat lalu coba lagi.';
    case 'auth/operation-not-allowed':
      return 'Login Email & Kata Sandi belum diaktifkan di Firebase Console.';
    case 'auth/network-request-failed':
      return 'Koneksi jaringan bermasalah. Periksa internet Anda lalu coba lagi.';
    case 'auth/popup-closed-by-user':
      return 'Jendela login Google ditutup sebelum selesai.';
    case 'auth/popup-blocked':
      return 'Pop-up login diblokir oleh peramban. Izinkan pop-up lalu coba lagi.';
    default:
      return fallback;
  }
}

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isEmailVerified, setIsEmailVerified] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [categories, setCategories] = useState<FormulaCategory[]>([]);
  const [formulas, setFormulas] = useState<CustomFormula[]>([]);
  const [history, setHistory] = useState<CalculationHistoryItem[]>([]);
  const [dataLoading, setDataLoading] = useState(false);

  const [theme, setThemeState] = useState<ThemeMode>(getInitialTheme);
  const [angleUnit, setAngleUnitState] = useState<AngleUnit>(getInitialAngleUnit);
  const [categoriesSnapReady, setCategoriesSnapReady] = useState(false);
  const [formulasSnapReady, setFormulasSnapReady] = useState(false);
  const migratingRef = useRef(false);

  // Apply .dark class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(ANGLE_STORAGE_KEY, angleUnit);
    } catch {
      // ignore
    }
  }, [angleUnit]);

  // Ensure user profile exists and seed starter formulas once
  const ensureProfileAndSeed = useCallback(
    async (firebaseUser: User) => {
      const userPath = `users/${firebaseUser.uid}`;
      const userRef = doc(db, 'users', firebaseUser.uid);

      let snap;
      try {
        snap = await getDoc(userRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, userPath);
      }

      if (!snap.exists()) {
        const initialProfile = {
          uid: firebaseUser.uid,
          displayName: clampString(
            firebaseUser.displayName || 'Pengguna Rumusin',
            BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
          ),
          email: clampString(
            firebaseUser.email || 'user@example.com',
            BLUEPRINT_LIMITS.EMAIL_MAX
          ),
          photoURL: clampString(firebaseUser.photoURL || '', BLUEPRINT_LIMITS.PHOTO_URL_MAX),
          theme,
          angleUnit,
          hasSeeded: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        try {
          await setDoc(userRef, initialProfile);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, userPath);
        }

        // Seed starter categories and formulas atomically
        const batch = writeBatch(db);
        const categoryIdByKey: Record<string, string> = {};

        for (const cat of STARTER_CATEGORIES) {
          const catRef = doc(collection(db, 'users', firebaseUser.uid, 'categories'));
          categoryIdByKey[cat.key] = catRef.id;
          batch.set(catRef, {
            ownerId: firebaseUser.uid,
            name: clampString(cat.name, BLUEPRINT_LIMITS.CATEGORY_NAME_MAX),
            description: clampString(cat.description, BLUEPRINT_LIMITS.CATEGORY_DESC_MAX),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        for (const f of STARTER_FORMULAS) {
          const formulaRef = doc(collection(db, 'users', firebaseUser.uid, 'formulas'));
          const categoryId = categoryIdByKey[f.categoryKey];
          batch.set(formulaRef, {
            ownerId: firebaseUser.uid,
            categoryId,
            name: clampString(f.name, BLUEPRINT_LIMITS.FORMULA_NAME_MAX),
            expression: clampString(f.expression, BLUEPRINT_LIMITS.FORMULA_EXPR_MAX),
            description: clampString(f.description, BLUEPRINT_LIMITS.FORMULA_DESC_MAX),
            resultUnit: clampString(f.resultUnit, BLUEPRINT_LIMITS.RESULT_UNIT_MAX),
            variables: sanitizeVariables(f.variables),
            isPinned: f.isPinned,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        batch.update(userRef, {
          hasSeeded: true,
          updatedAt: serverTimestamp(),
        });

        try {
          await batch.commit();
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/seed`);
        }
      } else {
        // Refresh login activity timestamp and sync Google profile fields
        try {
          await updateDoc(userRef, {
            displayName: clampString(
              firebaseUser.displayName || 'Pengguna Rumusin',
              BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
            ),
            email: clampString(
              firebaseUser.email || 'user@example.com',
              BLUEPRINT_LIMITS.EMAIL_MAX
            ),
            photoURL: clampString(firebaseUser.photoURL || '', BLUEPRINT_LIMITS.PHOTO_URL_MAX),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, userPath);
        }
      }
    },
    [angleUnit, theme]
  );

  // Auth listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setIsEmailVerified(Boolean(firebaseUser?.emailVerified));
      setAuthReady(true);
      if (!firebaseUser) {
        setProfile(null);
        setCategories([]);
        setFormulas([]);
        setHistory([]);
        setDataLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);

  // Firestore real-time subscriptions when authenticated and verified
  useEffect(() => {
    if (!authReady || !user || !isEmailVerified) {
      setDataLoading(false);
      return;
    }

    let cancelled = false;
    setDataLoading(true);
    setCategoriesSnapReady(false);
    setFormulasSnapReady(false);
    migratingRef.current = false;

    const userPath = `users/${user.uid}`;
    const categoriesPath = `users/${user.uid}/categories`;
    const formulasPath = `users/${user.uid}/formulas`;
    const historyPath = `users/${user.uid}/history`;

    let unsubProfile: (() => void) | undefined;
    let unsubCategories: (() => void) | undefined;
    let unsubFormulas: (() => void) | undefined;
    let unsubHistory: (() => void) | undefined;

    void (async () => {
      try {
        await ensureProfileAndSeed(user);
      } catch (err) {
        console.error('Error initializing profile:', err);
      }
      if (cancelled) return;

      unsubProfile = onSnapshot(
        doc(db, 'users', user.uid),
        (snapshot) => {
          if (snapshot.exists()) {
            const data = snapshot.data() as UserProfile;
            setProfile(data);
            if (data.theme === 'dark' || data.theme === 'light') {
              setThemeState(data.theme);
            }
            if (data.angleUnit === 'deg' || data.angleUnit === 'rad') {
              setAngleUnitState(data.angleUnit);
            }
          }
          setDataLoading(false);
        },
        (error) => {
          handleFirestoreError(error, OperationType.GET, userPath);
        }
      );

      unsubCategories = onSnapshot(
        query(
          collection(db, 'users', user.uid, 'categories'),
          where('ownerId', '==', user.uid)
        ),
        (snapshot) => {
          const list: FormulaCategory[] = snapshot.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<FormulaCategory, 'id'>),
            }))
            .sort(
              (a, b) =>
                getTimestampMillis(a.createdAt) - getTimestampMillis(b.createdAt)
            );
          setCategories(list);
          setCategoriesSnapReady(true);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, categoriesPath);
        }
      );

      unsubFormulas = onSnapshot(
        query(
          collection(db, 'users', user.uid, 'formulas'),
          where('ownerId', '==', user.uid)
        ),
        (snapshot) => {
          const list: CustomFormula[] = snapshot.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<CustomFormula, 'id'>),
            }))
            .sort(
              (a, b) =>
                getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt)
            );
          setFormulas(list);
          setFormulasSnapReady(true);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, formulasPath);
        }
      );

      unsubHistory = onSnapshot(
        query(
          collection(db, 'users', user.uid, 'history'),
          where('ownerId', '==', user.uid)
        ),
        (snapshot) => {
          const list: CalculationHistoryItem[] = snapshot.docs
            .map((d) => ({
              id: d.id,
              ...(d.data() as Omit<CalculationHistoryItem, 'id'>),
            }))
            .sort(
              (a, b) =>
                getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
            )
            .slice(0, 100);
          setHistory(list);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, historyPath);
        }
      );
    })();

    return () => {
      cancelled = true;
      unsubProfile?.();
      unsubCategories?.();
      unsubFormulas?.();
      unsubHistory?.();
    };
  }, [authReady, user, isEmailVerified, ensureProfileAndSeed]);

  // One-time safe migration for existing accounts: keep only Fisika & Matematika and upgrade starter equations
  useEffect(() => {
    if (!authReady || !user || !isEmailVerified || !categoriesSnapReady || !formulasSnapReady) return;
    if (migratingRef.current) return;

    const migrationKey = `kalibra_v3_eq_migrated_${user.uid}`;
    try {
      if (localStorage.getItem(migrationKey) === '1') return;
    } catch {
      // ignore storage issues
    }

    const LEGACY_REMOVED_STARTER_FORMULAS = new Set([
      'Bunga Majemuk',
      'Margin Keuntungan',
      'Hukum Gas Ideal',
    ]);
    const STARTER_BY_NAME = new Map(STARTER_FORMULAS.map((f) => [f.name, f]));

    const hasNonPhysicsMathCategory = categories.some(
      (c) => c.name !== 'Fisika' && c.name !== 'Matematika'
    );
    const missingFisika = !categories.some((c) => c.name === 'Fisika');
    const missingMath = !categories.some((c) => c.name === 'Matematika');
    const hasLegacyStarterFormula = formulas.some(
      (f) =>
        LEGACY_REMOVED_STARTER_FORMULAS.has(f.name) ||
        (STARTER_BY_NAME.has(f.name) && !f.expression.includes('='))
    );
    const missingStarterFormula = STARTER_FORMULAS.some(
      (sf) => !formulas.some((f) => f.name === sf.name)
    );

    if (
      !hasNonPhysicsMathCategory &&
      !missingFisika &&
      !missingMath &&
      !hasLegacyStarterFormula &&
      !missingStarterFormula
    ) {
      try {
        localStorage.setItem(migrationKey, '1');
      } catch {
        // ignore
      }
      return;
    }

    migratingRef.current = true;
    void (async () => {
      try {
        let physicsCatId = categories.find((c) => c.name === 'Fisika')?.id;
        let mathCatId = categories.find((c) => c.name === 'Matematika')?.id;

        if (!physicsCatId) {
          const seedCat = STARTER_CATEGORIES.find((c) => c.key === 'physics')!;
          const catRef = doc(collection(db, 'users', user.uid, 'categories'));
          await setDoc(catRef, {
            ownerId: user.uid,
            name: seedCat.name,
            description: seedCat.description,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          physicsCatId = catRef.id;
        }

        if (!mathCatId) {
          const seedCat = STARTER_CATEGORIES.find((c) => c.key === 'math')!;
          const catRef = doc(collection(db, 'users', user.uid, 'categories'));
          await setDoc(catRef, {
            ownerId: user.uid,
            name: seedCat.name,
            description: seedCat.description,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          mathCatId = catRef.id;
        }

        const catIdByKey: Record<string, string> = {
          physics: physicsCatId,
          math: mathCatId,
        };

        const batch = writeBatch(db);
        const keptStarterNames = new Set<string>();

        for (const f of formulas) {
          if (LEGACY_REMOVED_STARTER_FORMULAS.has(f.name)) {
            batch.delete(doc(db, 'users', user.uid, 'formulas', f.id));
            continue;
          }

          const starterMatch = STARTER_BY_NAME.get(f.name);
          if (starterMatch) {
            keptStarterNames.add(f.name);
            const targetCatId = catIdByKey[starterMatch.categoryKey];
            if (!f.expression.includes('=') || f.categoryId !== targetCatId) {
              batch.update(doc(db, 'users', user.uid, 'formulas', f.id), {
                categoryId: targetCatId,
                name: clampString(starterMatch.name, BLUEPRINT_LIMITS.FORMULA_NAME_MAX),
                expression: clampString(starterMatch.expression, BLUEPRINT_LIMITS.FORMULA_EXPR_MAX),
                description: clampString(starterMatch.description, BLUEPRINT_LIMITS.FORMULA_DESC_MAX),
                resultUnit: clampString(starterMatch.resultUnit, BLUEPRINT_LIMITS.RESULT_UNIT_MAX),
                variables: sanitizeVariables(starterMatch.variables),
                isPinned: starterMatch.isPinned,
                updatedAt: serverTimestamp(),
              });
            }
          } else if (f.categoryId !== physicsCatId && f.categoryId !== mathCatId) {
            // Reassign any user-created custom formula from removed categories to Matematika
            batch.update(doc(db, 'users', user.uid, 'formulas', f.id), {
              categoryId: mathCatId,
              name: f.name,
              expression: f.expression,
              description: f.description,
              resultUnit: f.resultUnit,
              variables: sanitizeVariables(f.variables),
              isPinned: f.isPinned,
              updatedAt: serverTimestamp(),
            });
          }
        }

        for (const sf of STARTER_FORMULAS) {
          if (!keptStarterNames.has(sf.name)) {
            const formulaRef = doc(collection(db, 'users', user.uid, 'formulas'));
            batch.set(formulaRef, {
              ownerId: user.uid,
              categoryId: catIdByKey[sf.categoryKey],
              name: clampString(sf.name, BLUEPRINT_LIMITS.FORMULA_NAME_MAX),
              expression: clampString(sf.expression, BLUEPRINT_LIMITS.FORMULA_EXPR_MAX),
              description: clampString(sf.description, BLUEPRINT_LIMITS.FORMULA_DESC_MAX),
              resultUnit: clampString(sf.resultUnit, BLUEPRINT_LIMITS.RESULT_UNIT_MAX),
              variables: sanitizeVariables(sf.variables),
              isPinned: sf.isPinned,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        for (const c of categories) {
          if (c.name !== 'Fisika' && c.name !== 'Matematika') {
            batch.delete(doc(db, 'users', user.uid, 'categories', c.id));
          }
        }

        await batch.commit();
        try {
          localStorage.setItem(migrationKey, '1');
        } catch {
          // ignore
        }
      } catch (err) {
        console.error('Migration error:', err);
      } finally {
        migratingRef.current = false;
      }
    })();
  }, [authReady, user, categoriesSnapReady, formulasSnapReady, categories, formulas]);

  const clearAuthFeedback = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err, 'Gagal masuk dengan akun Google. Silakan coba lagi.'));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setAuthError('Email dan kata sandi wajib diisi.');
      return;
    }

    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const cred = await signInWithEmailAndPassword(auth, cleanEmail, password);
      if (!cred.user.emailVerified) {
        setIsEmailVerified(false);
        setAuthNotice(
          'Email Anda belum diverifikasi. Silakan klik tautan verifikasi di kotak masuk email Anda.'
        );
      } else {
        setIsEmailVerified(true);
      }
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err, 'Gagal masuk dengan email dan kata sandi.'));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (
      displayName: string,
      email: string,
      password: string,
      confirmPassword: string
    ) => {
      const cleanName = clampString(displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX);
      const cleanEmail = email.trim();
      if (!cleanName) {
        setAuthError('Nama lengkap wajib diisi.');
        return;
      }
      if (!cleanEmail) {
        setAuthError('Alamat email wajib diisi.');
        return;
      }
      if (password.length < 8) {
        setAuthError('Kata sandi minimal 8 karakter.');
        return;
      }
      if (!/[A-Z]/.test(password)) {
        setAuthError('Kata sandi harus mengandung minimal 1 huruf besar (A–Z).');
        return;
      }
      if (!/[0-9]/.test(password)) {
        setAuthError('Kata sandi harus mengandung minimal 1 angka (0–9).');
        return;
      }
      if (!/[^A-Za-z0-9\s]/.test(password)) {
        setAuthError('Kata sandi harus mengandung minimal 1 simbol atau tanda baca (mis. !@#$).');
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('Konfirmasi kata sandi tidak cocok.');
        return;
      }

      setAuthBusy(true);
      setAuthError(null);
      setAuthNotice(null);
      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
        await updateProfile(cred.user, { displayName: cleanName });
        await sendEmailVerification(cred.user);
        setIsEmailVerified(false);
        setAuthNotice(
          `Tautan verifikasi telah dikirim ke ${cleanEmail}. Periksa kotak masuk atau folder spam Anda.`
        );
      } catch (err) {
        setAuthError(mapAuthErrorMessage(err, 'Gagal mendaftarkan akun baru. Silakan coba lagi.'));
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const sendPasswordReset = useCallback(async (email: string): Promise<boolean> => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setAuthError('Masukkan alamat email Anda terlebih dahulu.');
      return false;
    }

    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setAuthNotice(
        `Tautan atur ulang kata sandi telah dikirim ke ${cleanEmail}. Periksa kotak masuk atau folder spam Anda.`
      );
      return true;
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err, 'Gagal mengirim email reset kata sandi.'));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const resendVerificationEmail = useCallback(async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) return false;

    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendEmailVerification(current);
      setAuthNotice(
        `Email verifikasi baru telah dikirim ke ${current.email}. Periksa kotak masuk atau folder spam Anda.`
      );
      return true;
    } catch (err) {
      setAuthError(
        mapAuthErrorMessage(
          err,
          'Gagal mengirim ulang email verifikasi. Tunggu beberapa saat lalu coba lagi.'
        )
      );
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const refreshEmailVerification = useCallback(async (): Promise<boolean> => {
    const current = auth.currentUser;
    if (!current) return false;

    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await reload(current);
      await current.getIdToken(true);
      const verified = Boolean(auth.currentUser?.emailVerified);
      setIsEmailVerified(verified);
      setUser(auth.currentUser);
      if (!verified) {
        setAuthError(
          'Email masih belum terverifikasi. Pastikan Anda sudah menekan tautan di email lalu coba lagi.'
        );
      }
      return verified;
    } catch (err) {
      setAuthError(mapAuthErrorMessage(err, 'Gagal memeriksa status verifikasi email.'));
      return false;
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    setAuthNotice(null);
    setIsEmailVerified(false);
    await signOut(auth);
  }, []);

  const setTheme = useCallback(
    async (next: ThemeMode) => {
      setThemeState(next);
      if (!user) return;
      const path = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          theme: next,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const setAngleUnit = useCallback(
    async (next: AngleUnit) => {
      setAngleUnitState(next);
      if (!user) return;
      const path = `users/${user.uid}`;
      try {
        await updateDoc(doc(db, 'users', user.uid), {
          angleUnit: next,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const createCategory = useCallback(
    async (name: string, description: string): Promise<string> => {
      if (!user) throw new Error('User not authenticated');
      const cleanName = clampString(name, BLUEPRINT_LIMITS.CATEGORY_NAME_MAX);
      if (!cleanName) throw new Error('Nama kategori wajib diisi.');

      const ref = doc(collection(db, 'users', user.uid, 'categories'));
      const path = `users/${user.uid}/categories/${ref.id}`;
      try {
        await setDoc(ref, {
          ownerId: user.uid,
          name: cleanName,
          description: clampString(description, BLUEPRINT_LIMITS.CATEGORY_DESC_MAX),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return ref.id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user]
  );

  const updateCategory = useCallback(
    async (categoryId: string, name: string, description: string) => {
      if (!user) return;
      const cleanName = clampString(name, BLUEPRINT_LIMITS.CATEGORY_NAME_MAX);
      if (!cleanName) throw new Error('Nama kategori wajib diisi.');

      const path = `users/${user.uid}/categories/${categoryId}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'categories', categoryId), {
          name: cleanName,
          description: clampString(description, BLUEPRINT_LIMITS.CATEGORY_DESC_MAX),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const deleteCategory = useCallback(
    async (categoryId: string) => {
      if (!user) return;
      const path = `users/${user.uid}/categories/${categoryId}`;
      const batch = writeBatch(db);
      const dependentFormulas = formulas.filter((f) => f.categoryId === categoryId);
      for (const f of dependentFormulas) {
        batch.delete(doc(db, 'users', user.uid, 'formulas', f.id));
      }
      batch.delete(doc(db, 'users', user.uid, 'categories', categoryId));

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user, formulas]
  );

  const createFormula = useCallback(
    async (input: {
      categoryId: string;
      name: string;
      expression: string;
      description: string;
      resultUnit: string;
      variables: FormulaVariable[];
      isPinned?: boolean;
    }): Promise<string> => {
      if (!user) throw new Error('User not authenticated');
      const cleanName = clampString(input.name, BLUEPRINT_LIMITS.FORMULA_NAME_MAX);
      const cleanExpr = clampString(input.expression, BLUEPRINT_LIMITS.FORMULA_EXPR_MAX);
      if (!cleanName || !cleanExpr) {
        throw new Error('Nama dan ekspresi rumus wajib diisi.');
      }

      const ref = doc(collection(db, 'users', user.uid, 'formulas'));
      const path = `users/${user.uid}/formulas/${ref.id}`;
      try {
        await setDoc(ref, {
          ownerId: user.uid,
          categoryId: input.categoryId,
          name: cleanName,
          expression: cleanExpr,
          description: clampString(input.description, BLUEPRINT_LIMITS.FORMULA_DESC_MAX),
          resultUnit: clampString(input.resultUnit, BLUEPRINT_LIMITS.RESULT_UNIT_MAX),
          variables: sanitizeVariables(input.variables),
          isPinned: Boolean(input.isPinned),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        return ref.id;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user]
  );

  const updateFormula = useCallback(
    async (
      formulaId: string,
      input: {
        categoryId: string;
        name: string;
        expression: string;
        description: string;
        resultUnit: string;
        variables: FormulaVariable[];
        isPinned: boolean;
      }
    ) => {
      if (!user) return;
      const cleanName = clampString(input.name, BLUEPRINT_LIMITS.FORMULA_NAME_MAX);
      const cleanExpr = clampString(input.expression, BLUEPRINT_LIMITS.FORMULA_EXPR_MAX);
      if (!cleanName || !cleanExpr) {
        throw new Error('Nama dan ekspresi rumus wajib diisi.');
      }

      const path = `users/${user.uid}/formulas/${formulaId}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'formulas', formulaId), {
          categoryId: input.categoryId,
          name: cleanName,
          expression: cleanExpr,
          description: clampString(input.description, BLUEPRINT_LIMITS.FORMULA_DESC_MAX),
          resultUnit: clampString(input.resultUnit, BLUEPRINT_LIMITS.RESULT_UNIT_MAX),
          variables: sanitizeVariables(input.variables),
          isPinned: Boolean(input.isPinned),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const togglePinFormula = useCallback(
    async (formulaId: string, isPinned: boolean) => {
      if (!user) return;
      const path = `users/${user.uid}/formulas/${formulaId}`;
      try {
        await updateDoc(doc(db, 'users', user.uid, 'formulas', formulaId), {
          isPinned,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const deleteFormula = useCallback(
    async (formulaId: string) => {
      if (!user) return;
      const path = `users/${user.uid}/formulas/${formulaId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'formulas', formulaId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  const addHistoryEntry = useCallback(
    async (entry: {
      sourceType: 'scientific' | 'formula';
      formulaId?: string;
      formulaName?: string;
      categoryName?: string;
      expression: string;
      inputs?: HistoryInputEntry[];
      result: string;
      resultUnit?: string;
      angleUnit: AngleUnit;
    }) => {
      if (!user) return;
      const cleanExpr = clampString(entry.expression, BLUEPRINT_LIMITS.FORMULA_EXPR_MAX);
      const cleanResult = clampString(entry.result, BLUEPRINT_LIMITS.HISTORY_RESULT_MAX);
      if (!cleanExpr || !cleanResult) return;

      const ref = doc(collection(db, 'users', user.uid, 'history'));
      const path = `users/${user.uid}/history/${ref.id}`;
      try {
        await setDoc(ref, {
          ownerId: user.uid,
          sourceType: entry.sourceType,
          formulaId: clampString(entry.formulaId || '', BLUEPRINT_LIMITS.ID_MAX),
          formulaName: clampString(entry.formulaName || '', BLUEPRINT_LIMITS.FORMULA_NAME_MAX),
          categoryName: clampString(entry.categoryName || '', BLUEPRINT_LIMITS.CATEGORY_NAME_MAX),
          expression: cleanExpr,
          inputs: sanitizeHistoryInputs(entry.inputs),
          result: cleanResult,
          resultUnit: clampString(entry.resultUnit || '', BLUEPRINT_LIMITS.RESULT_UNIT_MAX),
          angleUnit: entry.angleUnit,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path);
      }
    },
    [user]
  );

  const deleteHistoryEntry = useCallback(
    async (historyId: string) => {
      if (!user) return;
      const path = `users/${user.uid}/history/${historyId}`;
      try {
        await deleteDoc(doc(db, 'users', user.uid, 'history', historyId));
      } catch (err) {
        handleFirestoreError(err, OperationType.DELETE, path);
      }
    },
    [user]
  );

  const clearAllHistory = useCallback(async () => {
    if (!user || history.length === 0) return;
    const path = `users/${user.uid}/history`;
    const batch = writeBatch(db);
    for (const item of history) {
      batch.delete(doc(db, 'users', user.uid, 'history', item.id));
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }, [user, history]);

  const resetToStarterData = useCallback(async () => {
    if (!user) return;
    const path = `users/${user.uid}/reset`;
    const batch = writeBatch(db);

    for (const f of formulas) {
      batch.delete(doc(db, 'users', user.uid, 'formulas', f.id));
    }
    for (const c of categories) {
      batch.delete(doc(db, 'users', user.uid, 'categories', c.id));
    }

    const categoryIdByKey: Record<string, string> = {};
    for (const cat of STARTER_CATEGORIES) {
      const catRef = doc(collection(db, 'users', user.uid, 'categories'));
      categoryIdByKey[cat.key] = catRef.id;
      batch.set(catRef, {
        ownerId: user.uid,
        name: clampString(cat.name, BLUEPRINT_LIMITS.CATEGORY_NAME_MAX),
        description: clampString(cat.description, BLUEPRINT_LIMITS.CATEGORY_DESC_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    for (const f of STARTER_FORMULAS) {
      const formulaRef = doc(collection(db, 'users', user.uid, 'formulas'));
      const categoryId = categoryIdByKey[f.categoryKey];
      batch.set(formulaRef, {
        ownerId: user.uid,
        categoryId,
        name: clampString(f.name, BLUEPRINT_LIMITS.FORMULA_NAME_MAX),
        expression: clampString(f.expression, BLUEPRINT_LIMITS.FORMULA_EXPR_MAX),
        description: clampString(f.description, BLUEPRINT_LIMITS.FORMULA_DESC_MAX),
        resultUnit: clampString(f.resultUnit, BLUEPRINT_LIMITS.RESULT_UNIT_MAX),
        variables: sanitizeVariables(f.variables),
        isPinned: f.isPinned,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }, [user, formulas, categories]);

  const isAdmin = Boolean(
    user &&
      isEmailVerified &&
      user.email?.trim().toLowerCase() === ADMIN_EMAIL
  );

  const subscribeAdminUsers = useCallback(
    (onUsers: (users: UserProfile[]) => void): (() => void) => {
      if (!isAdmin) {
        onUsers([]);
        return () => {};
      }
      const usersQuery = query(collection(db, 'users'), where('uid', '!=', ''));
      return onSnapshot(
        usersQuery,
        (snapshot) => {
          const list: UserProfile[] = snapshot.docs
            .map((d) => d.data() as UserProfile)
            .sort(
              (a, b) =>
                getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
            );
          onUsers(list);
        },
        (error) => {
          handleFirestoreError(error, OperationType.LIST, 'users');
        }
      );
    },
    [isAdmin]
  );

  const fetchAdminUserCounts = useCallback(
    async (targetUserId: string): Promise<AdminUserCounts> => {
      if (!isAdmin) throw new Error('Akses ditolak: khusus admin.');

      const catQ = query(
        collection(db, 'users', targetUserId, 'categories'),
        where('ownerId', '==', targetUserId)
      );
      const formQ = query(
        collection(db, 'users', targetUserId, 'formulas'),
        where('ownerId', '==', targetUserId)
      );
      const histQ = query(
        collection(db, 'users', targetUserId, 'history'),
        where('ownerId', '==', targetUserId)
      );

      try {
        const [catSnap, formSnap, histSnap] = await Promise.all([
          getCountFromServer(catQ),
          getCountFromServer(formQ),
          getCountFromServer(histQ),
        ]);
        return {
          categoriesCount: catSnap.data().count,
          formulasCount: formSnap.data().count,
          historyCount: histSnap.data().count,
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `users/${targetUserId}/counts`);
      }
    },
    [isAdmin]
  );

  const fetchAdminUserDetails = useCallback(
    async (targetUserId: string): Promise<AdminUserDetails> => {
      if (!isAdmin) throw new Error('Akses ditolak: khusus admin.');

      const catQ = query(
        collection(db, 'users', targetUserId, 'categories'),
        where('ownerId', '==', targetUserId)
      );
      const formQ = query(
        collection(db, 'users', targetUserId, 'formulas'),
        where('ownerId', '==', targetUserId)
      );
      const histQ = query(
        collection(db, 'users', targetUserId, 'history'),
        where('ownerId', '==', targetUserId)
      );

      try {
        const [catSnap, formSnap, histSnap] = await Promise.all([
          getDocs(catQ),
          getDocs(formQ),
          getDocs(histQ),
        ]);

        const categoriesList: FormulaCategory[] = catSnap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<FormulaCategory, 'id'>),
          }))
          .sort(
            (a, b) =>
              getTimestampMillis(a.createdAt) - getTimestampMillis(b.createdAt)
          );

        const formulasList: CustomFormula[] = formSnap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CustomFormula, 'id'>),
          }))
          .sort(
            (a, b) =>
              getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt)
          );

        const historyList: CalculationHistoryItem[] = histSnap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CalculationHistoryItem, 'id'>),
          }))
          .sort(
            (a, b) =>
              getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt)
          )
          .slice(0, 50);

        return {
          categories: categoriesList,
          formulas: formulasList,
          history: historyList,
        };
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, `users/${targetUserId}/details`);
      }
    },
    [isAdmin]
  );

  return (
    <FirebaseContext.Provider
      value={{
        user,
        isEmailVerified,
        isAdmin,
        authReady,
        authBusy,
        authError,
        authNotice,
        profile,
        categories,
        formulas,
        history,
        dataLoading,
        theme,
        angleUnit,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        refreshEmailVerification,
        clearAuthFeedback,
        signOutUser,
        setTheme,
        setAngleUnit,
        createCategory,
        updateCategory,
        deleteCategory,
        createFormula,
        updateFormula,
        togglePinFormula,
        deleteFormula,
        addHistoryEntry,
        deleteHistoryEntry,
        clearAllHistory,
        resetToStarterData,
        subscribeAdminUsers,
        fetchAdminUserCounts,
        fetchAdminUserDetails,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebase(): FirebaseContextValue {
  const ctx = useContext(FirebaseContext);
  if (!ctx) {
    throw new Error('useFirebase must be used inside FirebaseProvider');
  }
  return ctx;
}
