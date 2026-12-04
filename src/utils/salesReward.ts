import {
  CurrentUser,
  SalesRecord,
  SalesRewardClaim,
  SalesRewardConfig,
  SalesRewardPrizeOption,
  SalesRewardType,
} from '../types';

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

export const REWARD_TYPE_LABELS: Record<SalesRewardType, string> = {
  salary_percent: '% Penghasilan Hari Ini (Gaji)',
  session_omzet_percent: '% Dari Omzet Sesi',
  daily_omzet_percent: '% Omzet Hari Ini',
  fixed_cash: 'Nominal Uang Tunai (Rp)',
  item_reward: 'Hadiah Barang / Konsumsi',
};

export function getDefaultSalesRewardConfig(): SalesRewardConfig {
  return {
    enabled: true,
    minPcsExclusive: 50,
    lockedForNonOwner: true,
    prizes: DEFAULT_SALES_REWARD_PRIZES.map((p) => ({ ...p })),
  };
}

export function normalizeSalesRewardConfig(raw?: Partial<SalesRewardConfig> | null): SalesRewardConfig {
  const def = getDefaultSalesRewardConfig();
  if (!raw) return def;

  const rawPrizes = Array.isArray(raw.prizes) && raw.prizes.length > 0 ? raw.prizes : def.prizes;
  const normalizedPrizes: SalesRewardPrizeOption[] = rawPrizes
    .map((p, idx) => ({
      id: p.id || `prize-${idx + 1}`,
      label: (p.label || '').trim() || `Hadiah ${idx + 1}`,
      rewardType: p.rewardType || 'fixed_cash',
      value: Number.isFinite(Number(p.value)) ? Math.max(0, Number(p.value)) : 0,
      chancePercent: Number.isFinite(Number(p.chancePercent)) ? Math.max(0, Number(p.chancePercent)) : 0,
      isActive: p.isActive !== false,
      color: p.color || DEFAULT_SALES_REWARD_PRIZES[idx % DEFAULT_SALES_REWARD_PRIZES.length].color,
      order: Number.isFinite(Number(p.order)) ? Number(p.order) : idx + 1,
    }))
    .sort((a, b) => a.order - b.order);

  return {
    enabled: raw.enabled !== false,
    minPcsExclusive:
      Number.isFinite(Number(raw.minPcsExclusive)) && Number(raw.minPcsExclusive) >= 0
        ? Math.floor(Number(raw.minPcsExclusive))
        : 50,
    lockedForNonOwner: raw.lockedForNonOwner !== false,
    prizes: normalizedPrizes,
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
      return Math.round(val);
    case 'item_reward':
      return Math.round(val);
    default:
      return 0;
  }
}

export function isSaleEligibleForReward(
  sale: Pick<SalesRecord, 'pcsSold'>,
  minPcsExclusive: number = 50
): boolean {
  return Number(sale.pcsSold || 0) > Number(minPcsExclusive || 50);
}

export function getUnclaimedEligibleSales(
  sales: SalesRecord[],
  claims: SalesRewardClaim[],
  minPcsExclusive: number = 50
): SalesRecord[] {
  const claimedSaleIds = new Set(claims.map((c) => c.saleId).filter((id): id is string => Boolean(id)));
  return sales
    .filter((s) => !s.isDeleted && isSaleEligibleForReward(s, minPcsExclusive) && !claimedSaleIds.has(s.id))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export function formatChancePercent(chance: number): string {
  const rounded = Math.round(Number(chance || 0) * 10000) / 10000;
  return `${rounded}%`;
}
