import type { Timestamp } from 'firebase/firestore';

export type ThemeMode = 'light' | 'dark';
export type AngleUnit = 'deg' | 'rad';
export type AppView = 'calculator' | 'runner' | 'library' | 'history' | 'admin';

export interface AdminUserCounts {
  categoriesCount: number;
  formulasCount: number;
  historyCount: number;
}

export interface AdminUserDetails {
  categories: FormulaCategory[];
  formulas: CustomFormula[];
  history: CalculationHistoryItem[];
}

// Synchronized verbatim with firebase-blueprint.json boundaries
export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  DISPLAY_NAME_MAX: 120,
  EMAIL_MAX: 200,
  PHOTO_URL_MAX: 500,
  CATEGORY_NAME_MIN: 1,
  CATEGORY_NAME_MAX: 60,
  CATEGORY_DESC_MAX: 200,
  FORMULA_NAME_MIN: 1,
  FORMULA_NAME_MAX: 100,
  FORMULA_EXPR_MIN: 1,
  FORMULA_EXPR_MAX: 500,
  FORMULA_DESC_MAX: 400,
  RESULT_UNIT_MAX: 32,
  VARIABLES_MAX: 20,
  HISTORY_RESULT_MAX: 120,
} as const;

export interface FormulaVariable {
  name: string;
  label: string;
  unit: string;
  defaultValue: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
  theme: ThemeMode;
  angleUnit: AngleUnit;
  hasSeeded: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface FormulaCategory {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CustomFormula {
  id: string;
  ownerId: string;
  categoryId: string;
  name: string;
  expression: string;
  description: string;
  resultUnit: string;
  variables: FormulaVariable[];
  isPinned: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface HistoryInputEntry {
  name: string;
  label?: string;
  value: string;
  unit?: string;
}

export interface CalculationHistoryItem {
  id: string;
  ownerId: string;
  sourceType: 'scientific' | 'formula';
  formulaId: string;
  formulaName: string;
  categoryName: string;
  expression: string;
  inputs: HistoryInputEntry[];
  result: string;
  resultUnit: string;
  angleUnit: AngleUnit;
  createdAt?: Timestamp;
}
