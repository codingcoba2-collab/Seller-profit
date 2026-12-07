import {
  CurrentUser,
  SalesRecord,
  SalesRewardClaim,
  SalesRewardConfig,
  SalesRewardOutcomeMode,
  SalesRewardPrizeOption,
  SalesRewardTargetType,
  SalesRewardType,
  SalesRewardZoneStatus,
} from '../types';
import { formatNumber, formatRupiah } from './formatters';

export const DEFAULT_SALES_REWARD_PRIZES: SalesRewardPrizeOption[] = [
  {
    id: 'prize-gaji-10',
    label: '10% penghasilan hari ini (gaji)',
    rewardType: 'salary_percent',
    value: 10,
    chancePercent: 10,
    isActive: true,
    color: '#3b82f6',
    order: 1,
  },
  {
    id: 'prize-gaji-5',
    label: '5% penghasilan hari ini (gaji)',
    rewardType: 'salary_percent',
    value: 5,
    chancePercent: 20,
    isActive: true,
    color: '#06b6d4',
    order: 2,
  },
  {
    id: 'prize-mie-ayam',
    label: '1 mangkok mie ayam',
    rewardType: 'item_reward',
    value: 0,
    chancePercent: 12,
    isActive: true,
    color: '#f59e0b',
    order: 3,
  },
  {
    id: 'prize-cash-2000',
    label: 'Rp 2.000',
    rewardType: 'fixed_cash',
    value: 2000,
    chancePercent: 30,
    isActive: true,
    color: '#10b981',
    order: 4,
  },
  {
    id: 'prize-cash-3000',
    label: 'Rp 3.000',
    rewardType: 'fixed_cash',
    value: 3000,
    chancePercent: 25,
    isActive: true,
    color: '#14b8a6',
    order: 5,
  },
  {
    id: 'prize-omzet-1',
    label: '1% dari omzet',
    rewardType: 'session_omzet_percent',
    value: 1,
    chancePercent: 1,
    isActive: true,
    color: '#8b5cf6',
    order: 6,
  },
  {
    id: 'prize-cash-20000',
    label: 'Rp 20.000',
    rewardType: 'fixed_cash',
    value: 20000,
    chancePercent: 1,
    isActive: true,
    color: '#ec4899',
    order: 7,
  },
  {
    id: 'prize-cash-50000',
    label: 'Rp 50.000',
    rewardType: 'fixed_cash',
    value: 50000,
    chancePercent: 0.3,
    isActive: true,
    color: '#f97316',
    order: 8,
  },
  {
    id: 'prize-cash-75000',
    label: 'Rp 75.000',
    rewardType: 'fixed_cash',
    value: 75000,
    chancePercent: 0.15,
    isActive: true,
    color: '#ef4444',
    order: 9,
  },
  {
    id: 'prize-omzet-hari-4',
    label: '4% omzet hari ini',
    rewardType: 'daily_omzet_percent',
    value: 4,
    chancePercent: 0.05,
    isActive: true,
    color: '#eab308',
    order: 10,
  },
];

export const DEFAULT_SALES_PUNISHMENTS: SalesRewardPrizeOption[] = [
  {
    id: 'punish-studio-clean',
    label: 'Beresin & Rapikan Studio Live',
    rewardType: 'punishment_task',
    value: 0,
    chancePercent: 25,
    isActive: true,
    color: '#f43f5e',
    order: 1,
  },
  {
    id: 'punish-extra-content',
    label: 'Buat 3 Konten Video Tambahan',
    rewardType: 'punishment_task',
    value: 0,
    chancePercent: 20,
    isActive: true,
    color: '#ef4444',
    order: 2,
  },
  {
    id: 'punish-extra-live',
    label: 'Tambah Durasi Live 30 Menit',
    rewardType: 'punishment_extra_shift',
    value: 0,
    chancePercent: 20,
    isActive: true,
    color: '#f97316',
    order: 3,
  },
  {
    id: 'punish-squat-15',
    label: 'Push Up / Squat 15x',
    rewardType: 'punishment_task',
    value: 0,
    chancePercent: 15,
    isActive: true,
    color: '#ec4899',
    order: 4,
  },
  {
    id: 'punish-traktir-snack',
    label: 'Traktir Es Teh / Snack Tim',
    rewardType: 'item_reward',
    value: 10000,
    chancePercent: 12,
    isActive: true,
    color: '#e11d48',
    order: 5,
  },
  {
    id: 'punish-denda-10k',
    label: 'Potongan / Denda Rp 10.000',
    rewardType: 'punishment_cash_cut',
    value: 10000,
    chancePercent: 8,
    isActive: true,
    color: '#be123c',
    order: 6,
  },
];

export type RewardOnlyType =
  | 'salary_percent'
  | 'session_omzet_percent'
  | 'daily_omzet_percent'
  | 'fixed_cash'
  | 'item_reward';

export type PunishmentOnlyType =
  | 'punishment_task'
  | 'punishment_extra_shift'
  | 'punishment_cash_cut'
  | 'item_reward';

export const REWARD_TYPE_LABELS: Record<RewardOnlyType, string> = {
  salary_percent: '% Penghasilan Hari Ini (Gaji)',
  session_omzet_percent: '% Dari Omzet Sesi',
  daily_omzet_percent: '% Omzet Hari Ini',
  fixed_cash: 'Nominal Uang Tunai (Rp)',
  item_reward: 'Hadiah Barang / Konsumsi',
};

export const PUNISHMENT_TYPE_LABELS: Record<PunishmentOnlyType, string> = {
  punishment_task: 'Tugas / Tantangan',
  punishment_extra_shift: 'Tambahan Tugas / Durasi Live',
  punishment_cash_cut: 'Potongan / Denda Nominal (Rp)',
  item_reward: 'Traktir / Barang',
};

export const TARGET_TYPE_LABELS: Record<SalesRewardTargetType, string> = {
  pcs: 'Pcs Terjual (> Target Pcs)',
  omzet: 'Omzet Sesi (>= Target Omzet)',
  pcs_or_omzet: 'Pcs Terjual ATAU Omzet Sesi',
  pcs_and_omzet: 'Pcs Terjual DAN Omzet Sesi',
};

export const PUNISHMENT_TARGET_TYPE_LABELS: Record<SalesRewardTargetType, string> = {
  pcs: 'Pcs Terjual (< Batas Pcs)',
  omzet: 'Omzet Sesi (< Batas Omzet)',
  pcs_or_omzet: 'Pcs (< Batas) ATAU Omzet (< Batas)',
  pcs_and_omzet: 'Pcs (< Batas) DAN Omzet (< Batas)',
};

export function getDefaultSalesRewardConfig(): SalesRewardConfig {
  return {
    enabled: true,
    targetType: 'pcs',
    minPcsExclusive: 50,
    minOmzetTarget: 2000000,
    punishmentEnabled: true,
    punishmentTargetType: 'pcs',
    maxPcsForPunishment: 30,
    maxOmzetForPunishment: 1000000,
    lockedForNonOwner: true,
    prizes: DEFAULT_SALES_REWARD_PRIZES.map((p) => ({ ...p })),
    punishments: DEFAULT_SALES_PUNISHMENTS.map((p) => ({ ...p })),
  };
}

function normalizeOptionList(
  rawList: SalesRewardPrizeOption[] | undefined,
  fallbackList: SalesRewardPrizeOption[],
  prefix: string,
  defaultLabelPrefix: string,
  fallbackRewardType: SalesRewardType
): SalesRewardPrizeOption[] {
  const source = Array.isArray(rawList) && rawList.length > 0 ? rawList : fallbackList;
  return source
    .map((p, idx) => ({
      id: p.id || `${prefix}-${idx + 1}`,
      label: (p.label || '').trim() || `${defaultLabelPrefix} ${idx + 1}`,
      rewardType: p.rewardType || fallbackRewardType,
      value: Number.isFinite(Number(p.value)) ? Math.max(0, Number(p.value)) : 0,
      chancePercent: Number.isFinite(Number(p.chancePercent)) ? Math.max(0, Number(p.chancePercent)) : 0,
      isActive: p.isActive !== false,
      color: p.color || fallbackList[idx % fallbackList.length].color,
      order: Number.isFinite(Number(p.order)) ? Number(p.order) : idx + 1,
    }))
    .sort((a, b) => a.order - b.order);
}

export function normalizeSalesRewardConfig(raw?: Partial<SalesRewardConfig> | null): SalesRewardConfig {
  const def = getDefaultSalesRewardConfig();
  if (!raw) return def;

  const validTargets: SalesRewardTargetType[] = ['pcs', 'omzet', 'pcs_or_omzet', 'pcs_and_omzet'];
  const targetType: SalesRewardTargetType = validTargets.includes(raw.targetType as SalesRewardTargetType)
    ? (raw.targetType as SalesRewardTargetType)
    : 'pcs';
  const punishmentTargetType: SalesRewardTargetType = validTargets.includes(
    raw.punishmentTargetType as SalesRewardTargetType
  )
    ? (raw.punishmentTargetType as SalesRewardTargetType)
    : 'pcs';

  const minPcsExclusive =
    Number.isFinite(Number(raw.minPcsExclusive)) && Number(raw.minPcsExclusive) >= 0
      ? Math.floor(Number(raw.minPcsExclusive))
      : 50;

  const minOmzetTarget =
    Number.isFinite(Number(raw.minOmzetTarget)) && Number(raw.minOmzetTarget) >= 0
      ? Math.round(Number(raw.minOmzetTarget))
      : 2000000;

  const defaultPunishPcs = Math.min(30, minPcsExclusive);
  const maxPcsForPunishment =
    Number.isFinite(Number(raw.maxPcsForPunishment)) && Number(raw.maxPcsForPunishment) >= 0
      ? Math.floor(Number(raw.maxPcsForPunishment))
      : defaultPunishPcs;

  const maxOmzetForPunishment =
    Number.isFinite(Number(raw.maxOmzetForPunishment)) && Number(raw.maxOmzetForPunishment) >= 0
      ? Math.round(Number(raw.maxOmzetForPunishment))
      : 1000000;

  return {
    enabled: raw.enabled !== false,
    targetType,
    minPcsExclusive,
    minOmzetTarget,
    punishmentEnabled: raw.punishmentEnabled !== false,
    punishmentTargetType,
    maxPcsForPunishment,
    maxOmzetForPunishment,
    lockedForNonOwner: raw.lockedForNonOwner !== false,
    prizes: normalizeOptionList(raw.prizes, def.prizes, 'prize', 'Hadiah', 'fixed_cash'),
    punishments: normalizeOptionList(
      raw.punishments,
      def.punishments,
      'punish',
      'Punishment',
      'punishment_task'
    ),
    updatedAt: raw.updatedAt,
    updatedBy: raw.updatedBy,
  };
}

export function isUserOwnerForSalesReward(user?: CurrentUser | null): boolean {
  return Boolean(user && (user.isOwner || user.roles?.includes('owner')));
}

export function getTotalActiveChancePercent(prizes: SalesRewardPrizeOption[]): number {
  const total = prizes
    .filter((p) => p.isActive && Number(p.chancePercent) > 0)
    .reduce((acc, p) => acc + Number(p.chancePercent || 0), 0);
  return Math.round(total * 10000) / 10000;
}

function getSecureUnitRandom(): number {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint32Array(1);
    window.crypto.getRandomValues(arr);
    return arr[0] / 4294967296;
  }
  return Math.random();
}

export function drawWeightedSalesReward(
  prizes: SalesRewardPrizeOption[]
): { prize: SalesRewardPrizeOption; totalWeight: number; roll: number } | null {
  const active = prizes.filter((p) => p.isActive && Number(p.chancePercent) > 0);
  if (active.length === 0) return null;

  const totalWeight = active.reduce((sum, p) => sum + Number(p.chancePercent || 0), 0);
  if (totalWeight <= 0) return null;

  const roll = getSecureUnitRandom() * totalWeight;
  let cumulative = 0;

  for (const prize of active) {
    cumulative += Number(prize.chancePercent || 0);
    if (roll <= cumulative) {
      return { prize, totalWeight, roll };
    }
  }

  return { prize: active[active.length - 1], totalWeight, roll };
}

export function calculateRewardRupiahAmount(
  prize: Pick<SalesRewardPrizeOption, 'rewardType' | 'value'>,
  context: {
    dailySalaryBase: number;
    sessionOmzet: number;
    dailyOmzet: number;
  }
): number {
  const val = Math.max(0, Number(prize.value || 0));
  switch (prize.rewardType) {
    case 'salary_percent':
      return Math.round((val / 100) * Math.max(0, context.dailySalaryBase || 0));
    case 'session_omzet_percent':
      return Math.round((val / 100) * Math.max(0, context.sessionOmzet || 0));
    case 'daily_omzet_percent':
      return Math.round((val / 100) * Math.max(0, context.dailyOmzet || 0));
    case 'fixed_cash':
    case 'item_reward':
    case 'punishment_cash_cut':
      return Math.round(val);
    case 'punishment_task':
    case 'punishment_extra_shift':
      return 0;
    default:
      return 0;
  }
}

export function formatSalesRewardTargetLabel(config: SalesRewardConfig): string {
  const pcsThreshold = Math.max(0, Number(config.minPcsExclusive ?? 50));
  const omzetThreshold = Math.max(0, Number(config.minOmzetTarget ?? 0));
  switch (config.targetType) {
    case 'omzet':
      return `Omzet >= ${formatRupiah(omzetThreshold)}`;
    case 'pcs_or_omzet':
      return `> ${formatNumber(pcsThreshold)} Pcs atau >= ${formatRupiah(omzetThreshold)}`;
    case 'pcs_and_omzet':
      return `> ${formatNumber(pcsThreshold)} Pcs & >= ${formatRupiah(omzetThreshold)}`;
    case 'pcs':
    default:
      return `> ${formatNumber(pcsThreshold)} Pcs`;
  }
}

export function formatPunishmentThresholdLabel(config: SalesRewardConfig): string {
  if (!config.punishmentEnabled) return 'Punishment Nonaktif';
  const pcsThreshold = Math.max(0, Number(config.maxPcsForPunishment ?? 30));
  const omzetThreshold = Math.max(0, Number(config.maxOmzetForPunishment ?? 0));
  switch (config.punishmentTargetType) {
    case 'omzet':
      return `Omzet < ${formatRupiah(omzetThreshold)}`;
    case 'pcs_or_omzet':
      return `< ${formatNumber(pcsThreshold)} Pcs atau < ${formatRupiah(omzetThreshold)}`;
    case 'pcs_and_omzet':
      return `< ${formatNumber(pcsThreshold)} Pcs & < ${formatRupiah(omzetThreshold)}`;
    case 'pcs':
    default:
      return `< ${formatNumber(pcsThreshold)} Pcs`;
  }
}

export function evaluateSalesRewardTarget(
  metrics: { pcsSold?: number; omzet?: number },
  config: SalesRewardConfig
): {
  isTargetMet: boolean;
  punishmentTriggered: boolean;
  zone: SalesRewardZoneStatus;
  mode: SalesRewardOutcomeMode;
  pcsMet: boolean;
  omzetMet: boolean;
  summaryText: string;
  punishmentSummaryText: string;
} {
  const pcs = Number(metrics.pcsSold || 0);
  const omzet = Number(metrics.omzet || 0);

  // 1. Evaluate Reward Threshold
  const rewardPcsThreshold = Math.max(0, Number(config.minPcsExclusive ?? 50));
  const rewardOmzetThreshold = Math.max(0, Number(config.minOmzetTarget ?? 0));

  const pcsMet = pcs > rewardPcsThreshold;
  const omzetMet = omzet >= rewardOmzetThreshold;

  let isTargetMet = pcsMet;
  switch (config.targetType) {
    case 'omzet':
      isTargetMet = omzetMet;
      break;
    case 'pcs_or_omzet':
      isTargetMet = pcsMet || omzetMet;
      break;
    case 'pcs_and_omzet':
      isTargetMet = pcsMet && omzetMet;
      break;
    case 'pcs':
    default:
      isTargetMet = pcsMet;
      break;
  }

  // 2. Evaluate Separate Punishment Threshold (only if reward target is NOT met)
  const punishPcsThreshold = Math.max(0, Number(config.maxPcsForPunishment ?? 30));
  const punishOmzetThreshold = Math.max(0, Number(config.maxOmzetForPunishment ?? 0));
  const pcsBelowPunish = pcs < punishPcsThreshold;
  const omzetBelowPunish = omzet < punishOmzetThreshold;

  let punishmentTriggered = false;
  if (!isTargetMet && config.punishmentEnabled) {
    switch (config.punishmentTargetType) {
      case 'omzet':
        punishmentTriggered = omzetBelowPunish;
        break;
      case 'pcs_or_omzet':
        punishmentTriggered = pcsBelowPunish || omzetBelowPunish;
        break;
      case 'pcs_and_omzet':
        punishmentTriggered = pcsBelowPunish && omzetBelowPunish;
        break;
      case 'pcs':
      default:
        punishmentTriggered = pcsBelowPunish;
        break;
    }
  }

  const zone: SalesRewardZoneStatus = isTargetMet
    ? 'reward'
    : punishmentTriggered
    ? 'punishment'
    : 'neutral';

  return {
    isTargetMet,
    punishmentTriggered,
    zone,
    mode: zone === 'punishment' ? 'punishment' : 'reward',
    pcsMet,
    omzetMet,
    summaryText: formatSalesRewardTargetLabel(config),
    punishmentSummaryText: formatPunishmentThresholdLabel(config),
  };
}

export const SALES_ROULETTE_EFFECTIVE_DATE = '2026-12-07';

export function isDateEligibleForRouletteSpin(dateStr?: string): boolean {
  const normalized = (dateStr || '').trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return false;
  return normalized >= SALES_ROULETTE_EFFECTIVE_DATE;
}

export function isSaleEligibleForReward(
  sale: Pick<SalesRecord, 'pcsSold' | 'omzet'>,
  configOrMinPcs: SalesRewardConfig | number = 50
): boolean {
  if (typeof configOrMinPcs === 'number') {
    return Number(sale.pcsSold || 0) > Number(configOrMinPcs || 50);
  }
  return evaluateSalesRewardTarget({ pcsSold: sale.pcsSold, omzet: sale.omzet }, configOrMinPcs)
    .isTargetMet;
}

export function getUnclaimedEligibleSales(
  sales: SalesRecord[],
  claims: SalesRewardClaim[],
  configOrMinPcs: SalesRewardConfig | number = 50
): SalesRecord[] {
  const claimedSaleIds = new Set(claims.map((c) => c.saleId).filter((id): id is string => Boolean(id)));
  return sales
    .filter(
      (s) =>
        !s.isDeleted &&
        isDateEligibleForRouletteSpin(s.date) &&
        isSaleEligibleForReward(s, configOrMinPcs) &&
        !claimedSaleIds.has(s.id)
    )
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export function getUnclaimedSalesForRoulette(
  sales: SalesRecord[],
  claims: SalesRewardClaim[],
  config?: SalesRewardConfig
): SalesRecord[] {
  const claimedSaleIds = new Set(claims.map((c) => c.saleId).filter((id): id is string => Boolean(id)));
  return sales
    .filter((s) => {
      if (s.isDeleted || !isDateEligibleForRouletteSpin(s.date) || claimedSaleIdHas(claimedSaleIds, s.id)) {
        return false;
      }
      if (!config) return true;
      return evaluateSalesRewardTarget({ pcsSold: s.pcsSold, omzet: s.omzet }, config).zone !== 'neutral';
    })
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
}

function claimedSaleIdHas(set: Set<string>, id: string): boolean {
  return set.has(id);
}

export function formatChancePercent(chance: number): string {
  const rounded = Math.round(Number(chance || 0) * 10000) / 10000;
  return `${rounded}%`;
}
