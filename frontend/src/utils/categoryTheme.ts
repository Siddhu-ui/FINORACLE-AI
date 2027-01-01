import type React from 'react';
import {
  Briefcase,
  Building2,
  Car,
  CreditCard,
  Film,
  GraduationCap,
  HeartPulse,
  Home,
  MoreHorizontal,
  PiggyBank,
  Plane,
  ShoppingBag,
  ShoppingCart,
  TrendingUp,
  Utensils,
  Wallet,
  Zap,
} from 'lucide-react';

export interface CategoryMeta {
  color: string;
  softBg: string;
  icon: React.ElementType;
  bucket: 'essential' | 'discretionary' | 'investment';
}

/**
 * Single source of truth for category colors, icons, and budget buckets across
 * Dashboard, Budgets, Transactions, Insights, and Reports.
 */
const CATEGORY_META_MAP: Record<string, CategoryMeta> = {
  housing: {
    color: '#172B4D',
    softBg: 'rgba(23, 43, 77, 0.10)',
    icon: Home,
    bucket: 'essential',
  },
  food: {
    color: '#159B72',
    softBg: 'rgba(21, 155, 114, 0.12)',
    icon: Utensils,
    bucket: 'discretionary',
  },
  groceries: {
    color: '#0D7A59',
    softBg: 'rgba(13, 122, 89, 0.12)',
    icon: ShoppingCart,
    bucket: 'essential',
  },
  transportation: {
    color: '#2563EB',
    softBg: 'rgba(37, 99, 235, 0.10)',
    icon: Car,
    bucket: 'essential',
  },
  utilities: {
    color: '#0284C7',
    softBg: 'rgba(2, 132, 199, 0.10)',
    icon: Zap,
    bucket: 'essential',
  },
  healthcare: {
    color: '#DC2626',
    softBg: 'rgba(220, 38, 38, 0.10)',
    icon: HeartPulse,
    bucket: 'essential',
  },
  education: {
    color: '#4F46E5',
    softBg: 'rgba(79, 70, 229, 0.10)',
    icon: GraduationCap,
    bucket: 'essential',
  },
  entertainment: {
    color: '#7C3AED',
    softBg: 'rgba(124, 58, 237, 0.10)',
    icon: Film,
    bucket: 'discretionary',
  },
  shopping: {
    color: '#D97706',
    softBg: 'rgba(217, 119, 6, 0.11)',
    icon: ShoppingBag,
    bucket: 'discretionary',
  },
  travel: {
    color: '#0891B2',
    softBg: 'rgba(8, 145, 178, 0.10)',
    icon: Plane,
    bucket: 'discretionary',
  },
  investments: {
    color: '#059669',
    softBg: 'rgba(5, 150, 105, 0.12)',
    icon: TrendingUp,
    bucket: 'investment',
  },
  savings: {
    color: '#10B981',
    softBg: 'rgba(16, 185, 129, 0.12)',
    icon: PiggyBank,
    bucket: 'investment',
  },
  salary: {
    color: '#159B72',
    softBg: 'rgba(21, 155, 114, 0.12)',
    icon: Briefcase,
    bucket: 'investment',
  },
  business: {
    color: '#0D7A59',
    softBg: 'rgba(13, 122, 89, 0.12)',
    icon: Building2,
    bucket: 'investment',
  },
  freelance: {
    color: '#059669',
    softBg: 'rgba(5, 150, 105, 0.12)',
    icon: Wallet,
    bucket: 'investment',
  },
  other: {
    color: '#64748B',
    softBg: 'rgba(100, 116, 139, 0.12)',
    icon: MoreHorizontal,
    bucket: 'discretionary',
  },
};

const FALLBACK_COLORS = [
  '#159B72',
  '#172B4D',
  '#0D7A59',
  '#2563EB',
  '#D97706',
  '#7C3AED',
  '#0891B2',
  '#64748B',
];

export function getCategoryMeta(category: string): CategoryMeta {
  const key = (category || '').trim().toLowerCase();
  if (CATEGORY_META_MAP[key]) return CATEGORY_META_MAP[key];

  // Partial alias matching
  if (key.includes('food') || key.includes('dining') || key.includes('cafe')) return CATEGORY_META_MAP.food;
  if (key.includes('grocer')) return CATEGORY_META_MAP.groceries;
  if (key.includes('rent') || key.includes('house') || key.includes('hostel')) return CATEGORY_META_MAP.housing;
  if (key.includes('transport') || key.includes('fuel') || key.includes('commute')) return CATEGORY_META_MAP.transportation;
  if (key.includes('util') || key.includes('bill') || key.includes('internet')) return CATEGORY_META_MAP.utilities;
  if (key.includes('health') || key.includes('med')) return CATEGORY_META_MAP.healthcare;
  if (key.includes('edu') || key.includes('tuition') || key.includes('college')) return CATEGORY_META_MAP.education;
  if (key.includes('entertain') || key.includes('movie')) return CATEGORY_META_MAP.entertainment;
  if (key.includes('shop') || key.includes('cloth')) return CATEGORY_META_MAP.shopping;
  if (key.includes('invest') || key.includes('sip') || key.includes('mutual')) return CATEGORY_META_MAP.investments;
  if (key.includes('save') || key.includes('saving')) return CATEGORY_META_MAP.savings;

  // Deterministic hash fallback color
  let hash = 0;
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  const color = FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
  return {
    color,
    softBg: 'rgba(100, 116, 139, 0.10)',
    icon: CreditCard,
    bucket: 'discretionary',
  };
}

export function getConsistentCategoryColor(category: string): string {
  return getCategoryMeta(category).color;
}
