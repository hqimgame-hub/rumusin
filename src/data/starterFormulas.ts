import type { FormulaVariable } from '../types/calculator';

export interface StarterCategorySeed {
  key: string;
  name: string;
  description: string;
}

export interface StarterFormulaSeed {
  categoryKey: string;
  name: string;
  expression: string;
  description: string;
  resultUnit: string;
  isPinned: boolean;
  variables: FormulaVariable[];
}

export const STARTER_CATEGORIES: StarterCategorySeed[] = [
  {
    key: 'physics',
    name: 'Fisika',
    description: 'Persamaan gerak, energi, gaya, dan hukum dasar fisika.',
  },
  {
    key: 'math',
    name: 'Matematika',
    description: 'Geometri, aljabar, trigonometri, dan perhitungan matematis.',
  },
];

export const STARTER_FORMULAS: StarterFormulaSeed[] = [
  {
    categoryKey: 'physics',
    name: 'Hukum II Newton',
    expression: 'F = m * a',
    description: 'Hubungan gaya, massa, dan percepatan; dapat digunakan untuk mencari F, m, atau a.',
    resultUnit: 'N',
    isPinned: true,
    variables: [
      { name: 'F', label: 'Gaya', unit: 'N', defaultValue: '24' },
      { name: 'm', label: 'Massa benda', unit: 'kg', defaultValue: '6' },
      { name: 'a', label: 'Percepatan', unit: 'm/s²', defaultValue: '4' },
    ],
  },
  {
    categoryKey: 'physics',
    name: 'Energi Kinetik',
    expression: 'Ek = 0.5 * m * v^2',
    description: 'Menghitung energi kinetik, massa, atau kecepatan benda yang bergerak.',
    resultUnit: 'J',
    isPinned: true,
    variables: [
      { name: 'Ek', label: 'Energi kinetik', unit: 'J', defaultValue: '1350' },
      { name: 'm', label: 'Massa benda', unit: 'kg', defaultValue: '12' },
      { name: 'v', label: 'Kecepatan', unit: 'm/s', defaultValue: '15' },
    ],
  },
  {
    categoryKey: 'physics',
    name: 'Jarak Tempuh Gerak Peluru',
    expression: 'R = (v0^2 * sin(2 * theta)) / g',
    description: 'Persamaan jarak mendatar proyektil; dapat mencari R, v0, theta, atau g.',
    resultUnit: 'm',
    isPinned: true,
    variables: [
      { name: 'R', label: 'Jarak tempuh', unit: 'm', defaultValue: '141.25' },
      { name: 'v0', label: 'Kecepatan awal', unit: 'm/s', defaultValue: '40' },
      { name: 'theta', label: 'Sudut elevasi', unit: '°', defaultValue: '30' },
      { name: 'g', label: 'Percepatan gravitasi', unit: 'm/s²', defaultValue: '9.81' },
    ],
  },
  {
    categoryKey: 'math',
    name: 'Teorema Pythagoras',
    expression: 'c = sqrt(a^2 + b^2)',
    description: 'Hubungan sisi miring dan sisi siku-siku; bisa mencari c, a, maupun b.',
    resultUnit: 'cm',
    isPinned: true,
    variables: [
      { name: 'c', label: 'Sisi miring', unit: 'cm', defaultValue: '5' },
      { name: 'a', label: 'Sisi alas', unit: 'cm', defaultValue: '3' },
      { name: 'b', label: 'Sisi tegak', unit: 'cm', defaultValue: '4' },
    ],
  },
  {
    categoryKey: 'math',
    name: 'Volume Tabung',
    expression: 'V = pi * r^2 * h',
    description: 'Menghitung volume, jari-jari alas, atau tinggi tabung.',
    resultUnit: 'cm³',
    isPinned: false,
    variables: [
      { name: 'V', label: 'Volume tabung', unit: 'cm³', defaultValue: '3078.76' },
      { name: 'r', label: 'Jari-jari alas', unit: 'cm', defaultValue: '7' },
      { name: 'h', label: 'Tinggi tabung', unit: 'cm', defaultValue: '20' },
    ],
  },
  {
    categoryKey: 'math',
    name: 'Luas Lingkaran',
    expression: 'L = pi * r^2',
    description: 'Menghitung luas lingkaran atau mencari jari-jari dari luas yang diketahui.',
    resultUnit: 'cm²',
    isPinned: false,
    variables: [
      { name: 'L', label: 'Luas lingkaran', unit: 'cm²', defaultValue: '153.94' },
      { name: 'r', label: 'Jari-jari', unit: 'cm', defaultValue: '7' },
    ],
  },
];
