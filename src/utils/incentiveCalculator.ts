import {
  AttendanceRecord,
  Employee,
  IncentiveConfig,
  RoleSalaryIncentiveConfig,
  SalesRecord,
  SortirWorkScope,
  SteamSortirRecord,
  UserRole,
} from '../types';
import { formatDateIndo, formatNumber, formatRupiah, roleLabels } from './formatters';

export const SORTIR_SCOPE_FLAGS: Record<
  SortirWorkScope,
  { ukur: boolean; sortir: boolean; setUp: boolean; label: string }
> = {
  ukur_saja: { ukur: true, sortir: false, setUp: false, label: 'Ukur Saja' },
  sortir_saja: { ukur: false, sortir: true, setUp: false, label: 'Sortir Saja' },
  tanpa_ukur: { ukur: false, sortir: true, setUp: true, label: 'Tanpa Ukur' },
  tanpa_sortir: { ukur: true, sortir: false, setUp: true, label: 'Tanpa Sortir' },
  semuanya: { ukur: true, sortir: true, setUp: true, label: 'Semuanya' },
};

export function resolveSortirScopeFlags(scope?: SortirWorkScope) {
  if (!scope || !SORTIR_SCOPE_FLAGS[scope]) return SORTIR_SCOPE_FLAGS.semuanya;
  return SORTIR_SCOPE_FLAGS[scope];
}

export function resolveSortirComponentRates(config?: IncentiveConfig): {
  ukurRate: number;
  sortirRate: number;
  setUpRate: number;
  totalRate: number;
  hasComponentRates: boolean;
} {
  if (!config) {
    return { ukurRate: 0, sortirRate: 0, setUpRate: 0, totalRate: 0, hasComponentRates: false };
  }
  const hasComponentRates =
    config.sortirUkurRate !== undefined ||
    config.sortirSortirRate !== undefined ||
    config.sortirSetUpRate !== undefined;
  const ukurRate = Math.max(0, Number(config.sortirUkurRate) || 0);
  const sortirRate = hasComponentRates
    ? Math.max(0, Number(config.sortirSortirRate) || 0)
    : Math.max(0, Number(config.rate) || 0);
  const setUpRate = Math.max(0, Number(config.sortirSetUpRate) || 0);
  return {
    ukurRate,
    sortirRate,
    setUpRate,
    totalRate: ukurRate + sortirRate + setUpRate,
    hasComponentRates,
  };
}

export function resolveEffectiveSortirRateForScope(
  config: IncentiveConfig | undefined,
  scope?: SortirWorkScope
): {
  effectiveRate: number;
  activeComponentsDesc: string;
  scopeLabel: string;
} {
  const rates = resolveSortirComponentRates(config);
  const resolvedScope: SortirWorkScope = scope && SORTIR_SCOPE_FLAGS[scope] ? scope : 'semuanya';
  const flags = SORTIR_SCOPE_FLAGS[resolvedScope];

  if (!rates.hasComponentRates) {
    const legacyRate = Math.max(0, Number(config?.rate) || 0);
    return {
      effectiveRate: legacyRate,
      activeComponentsDesc: formatRupiah(legacyRate),
      scopeLabel: flags.label,
    };
  }

  let effectiveRate = 0;
  const parts: string[] = [];
  if (flags.ukur) {
    effectiveRate += rates.ukurRate;
    parts.push(`Ukur ${formatRupiah(rates.ukurRate)}`);
  }
  if (flags.sortir) {
    effectiveRate += rates.sortirRate;
    parts.push(`Sortir ${formatRupiah(rates.sortirRate)}`);
  }
  if (flags.setUp) {
    effectiveRate += rates.setUpRate;
    parts.push(`Set Up ${formatRupiah(rates.setUpRate)}`);
  }

  return {
    effectiveRate,
    activeComponentsDesc:
      parts.length > 1
        ? `${parts.join(' + ')} = ${formatRupiah(effectiveRate)}/pcs`
        : `${parts[0] || formatRupiah(effectiveRate)}/pcs`,
    scopeLabel: flags.label,
  };
}

export function calculateSortirWorkerIncentive(
  emp: Employee,
  config: IncentiveConfig | undefined,
  workerLogs: SteamSortirRecord[],
  _empAttendance: AttendanceRecord[] = [],
  options?: { requireActivityForFixed?: boolean; hasAnyActivity?: boolean }
): {
  totalAmount: number;
  lines: { desc: string; amount: number; scope: SortirWorkScope }[];
  totalPcsWorked: number;
} {
  if (!config || config.type === 'none') {
    return { totalAmount: 0, lines: [], totalPcsWorked: 0 };
  }

  const empNameLower = (emp.name || '').trim().toLowerCase();
  const matchedLogs = workerLogs.filter((log) => {
    const isMatchRole = log.processType === 'sortir' || log.processType === 'sortir_dan_steam';
    const isMatchEmp =
      log.employeeIds?.includes(emp.id) ||
      (empNameLower.length > 0 &&
        log.employeeNames?.some((en) => (en || '').toLowerCase().includes(empNameLower)));
    return isMatchRole && isMatchEmp;
  });

  const totalPcsWorked = matchedLogs.reduce((acc, l) => {
    const pcsLayak =
      l.pcsLayakJual !== undefined
        ? l.pcsLayakJual
        : Math.max(0, (l.pcsTotal || 0) - (l.pcsReject || 0));
    return acc + pcsLayak;
  }, 0);

  if (config.type === 'fixed_amount') {
    if (!options?.requireActivityForFixed || options?.hasAnyActivity) {
      const fixedAmt = Math.max(0, Number(config.rate) || 0);
      return {
        totalAmount: fixedAmt,
        lines: [
          {
            desc: `Insentif Tetap ${roleLabels.sortir || 'Sortir'} (Masuk HPP)`,
            amount: fixedAmt,
            scope: 'semuanya',
          },
        ],
        totalPcsWorked,
      };
    }
    return { totalAmount: 0, lines: [], totalPcsWorked };
  }

  if (config.type !== 'per_ball_pcs') {
    return { totalAmount: 0, lines: [], totalPcsWorked };
  }

  // Kumpulkan pcs layak jual berdasarkan sortirScope langsung pada tiap record Pengukuran/Sortir
  const pcsByScope = new Map<SortirWorkScope, number>();
  matchedLogs.forEach((log) => {
    const pcsLayak =
      log.pcsLayakJual !== undefined
        ? log.pcsLayakJual
        : Math.max(0, (log.pcsTotal || 0) - (log.pcsReject || 0));
    if (pcsLayak <= 0) return;

    const sc: SortirWorkScope =
      log.sortirScope && SORTIR_SCOPE_FLAGS[log.sortirScope] ? log.sortirScope : 'semuanya';
    pcsByScope.set(sc, (pcsByScope.get(sc) || 0) + pcsLayak);
  });

  const lines: { desc: string; amount: number; scope: SortirWorkScope }[] = [];
  let totalAmount = 0;

  pcsByScope.forEach((pcs, scope) => {
    const info = resolveEffectiveSortirRateForScope(config, scope);
    const amt = Math.round(pcs * info.effectiveRate);
    totalAmount += amt;
    if (amt > 0 || pcs > 0) {
      lines.push({
        scope,
        amount: amt,
        desc: `${formatDecimalQty(pcs)} pcs layak jual (${roleLabels.sortir || 'Sortir'} • ${info.scopeLabel}: ${info.activeComponentsDesc}) (Masuk HPP)`,
      });
    }
  });

  return {
    totalAmount,
    lines,
    totalPcsWorked,
  };
}

export interface SingleSaleIncentiveResult {
  totalIncentive: number;
  satuanIncentive: number;
  bundlingIncentive: number;
  satuanPcs: number;
  satuanPkgs: number;
  satuanOmzet: number;
  bundlingPcs: number;
  bundlingPkgs: number;
  bundlingOmzet: number;
  satuanRateUsed: number;
  bundlingRateUsed: number;
  satuanType: string;
  bundlingType: string;
  isTierApplied: boolean;
  desc: string;
}

export function formatDecimalQty(val: number): string {
  const rounded = Math.round((val || 0) * 100) / 100;
  if (Number.isInteger(rounded)) {
    return rounded.toLocaleString('id-ID');
  }
  return rounded.toLocaleString('id-ID', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 2,
  });
}

export function resolveSaleHostCount(
  sale: Partial<SalesRecord>,
  allEmployees?: Employee[]
): number {
  const dedupNames: string[] = [];
  const seenNameLower = new Set<string>();
  (sale.hostNames || []).forEach((n) => {
    const clean = (n || '').trim();
    const low = clean.toLowerCase();
    if (!clean || low === 'host' || seenNameLower.has(low)) return;
    seenNameLower.add(low);
    dedupNames.push(clean);
  });

  const uniqueIds = Array.from(
    new Set((sale.hostIds || []).map((id) => (id || '').trim()).filter(Boolean))
  );

  if (allEmployees && allEmployees.length > 0) {
    const empMap = new Map(allEmployees.map((e) => [e.id, e]));
    const matchedIds = uniqueIds.filter((id) => empMap.has(id));
    if (matchedIds.length > 0 || dedupNames.length > 0) {
      return Math.max(1, matchedIds.length, dedupNames.length);
    }
  }

  if (dedupNames.length > 0 && uniqueIds.length > 0) {
    return Math.max(1, Math.min(uniqueIds.length, dedupNames.length));
  }

  return Math.max(1, uniqueIds.length || dedupNames.length || 1);
}

/**
 * Menghitung insentif Host untuk satu transaksi / sesi live secara presisi
 * Mengikuti konfigurasi pegawai di menu Pendaftaran Pegawai:
 * - Opsi Satuan: menggunakan satuanRate atau config.rate
 * - Opsi Bundling: menggunakan bundlingRate atau config.rate
 * - Opsi Campuran: menghitung porsi Satuan dan Bundling masing-masing
 * - Opsi Tier Rule: bila tercapai, menggunakan tierRateSatuan / tierRateBundling
 */
export function resolveSaleTrainingMentor(
  sale: Partial<SalesRecord>,
  trainingEmp: Employee,
  allEmployees: Employee[]
): {
  hasExplicitMentor: boolean;
  trainerEmp: Employee | null;
  trainerName: string;
  isExternal: boolean;
} {
  const empNameLower = (trainingEmp.name || '').trim().toLowerCase();
  const byHost = sale.trainingMentorsByHost?.[trainingEmp.id];
  const mId = (byHost?.mentorId ?? sale.trainingMentorId ?? '').trim();
  const mName = (byHost?.mentorName ?? sale.trainingMentorName ?? '').trim();
  const hasExplicitMentor = Boolean(mId || mName);

  if (!hasExplicitMentor) {
    return { hasExplicitMentor: false, trainerEmp: null, trainerName: '', isExternal: false };
  }

  const trainerEmp = findTrainerEmployeeForTraining(allEmployees, trainingEmp, mId, mName);
  const resolvedName = (trainerEmp?.name || mName).trim();
  const isExternal = Boolean(
    (mId && mId !== trainingEmp.id) ||
      (resolvedName && resolvedName.toLowerCase() !== empNameLower)
  );

  return {
    hasExplicitMentor: true,
    trainerEmp,
    trainerName: isExternal ? resolvedName : '',
    isExternal,
  };
}

export function calculateHostIncentiveForSale(
  sale: Partial<SalesRecord>,
  employee: Employee,
  options?: { isTierAchieved?: boolean; employees?: Employee[]; trainerEmp?: Employee | null }
): SingleSaleIncentiveResult {
  const hostCfg = employee.incentiveConfigs?.host;
  const trainingCfg = employee.roles?.includes('training') ? employee.incentiveConfigs?.training : undefined;
  const trainerEmp = options?.trainerEmp;
  const trainerTrainingCfg = trainerEmp?.incentiveConfigs?.training;
  const trainerHostCfg = trainerEmp?.incentiveConfigs?.host;

  const isHostActive = Boolean(hostCfg && (hostCfg.type !== 'none' || hostCfg.hasSeparateBundlingSatuan));
  const isTrainingSalesActive = Boolean(
    trainingCfg &&
      (trainingCfg.type === 'per_pcs_sold' ||
        trainingCfg.type === 'per_package_sold' ||
        trainingCfg.type === 'fixed_amount')
  );
  const isTrainerTrainingSalesActive = Boolean(
    trainerTrainingCfg &&
      (trainerTrainingCfg.type === 'per_pcs_sold' ||
        trainerTrainingCfg.type === 'per_package_sold' ||
        trainerTrainingCfg.type === 'fixed_amount')
  );
  const isTrainerHostActive = Boolean(
    trainerHostCfg && (trainerHostCfg.type !== 'none' || trainerHostCfg.hasSeparateBundlingSatuan)
  );

  const config = isHostActive
    ? hostCfg
    : isTrainingSalesActive
      ? trainingCfg
      : employee.roles?.includes('training') && trainerEmp
        ? isTrainerTrainingSalesActive
          ? trainerTrainingCfg
          : isTrainerHostActive
            ? trainerHostCfg
            : hostCfg
        : hostCfg;
  
  const emptyResult: SingleSaleIncentiveResult = {
    totalIncentive: 0,
    satuanIncentive: 0,
    bundlingIncentive: 0,
    satuanPcs: 0,
    satuanPkgs: 0,
    satuanOmzet: 0,
    bundlingPcs: 0,
    bundlingPkgs: 0,
    bundlingOmzet: 0,
    satuanRateUsed: 0,
    bundlingRateUsed: 0,
    satuanType: 'per_pcs_sold',
    bundlingType: 'per_package_sold',
    isTierApplied: false,
    desc: 'Tanpa insentif host',
  };

  if (!config || (config.type === 'none' && !config.hasSeparateBundlingSatuan)) {
    return emptyResult;
  }

  if (config.type === 'fixed_amount' && !config.hasSeparateBundlingSatuan) {
    const fixedAmt = Math.round(config.rate || 0);
    return {
      ...emptyResult,
      totalIncentive: fixedAmt,
      desc: `Nominal Flat ${formatRupiah(fixedAmt)}`,
    };
  }

  // Hitung pembagian jika ada lebih dari 1 host bertugas bersamaan
  const hostCount = resolveSaleHostCount(sale, options?.employees);

  const totalPcs = (sale.pcsSold || 0) / hostCount;
  const totalPkgs = (sale.packagesSold || 0) / hostCount;
  const totalOmzet = (sale.omzet || 0) / hostCount;

  const saleFormat = sale.saleFormat || 'satuan';

  let sPcs = 0;
  let sPkgs = 0;
  let sOmzet = 0;
  let bPcs = 0;
  let bPkgs = 0;
  let bOmzet = 0;

  if (saleFormat === 'bundling') {
    bPcs = totalPcs;
    bPkgs = totalPkgs;
    bOmzet = totalOmzet;
  } else if (saleFormat === 'campuran') {
    const rawSPcs = (sale.satuanPcs || 0) / hostCount;
    const rawSPkgs = (sale.satuanPackages || 0) / hostCount;
    const rawSOmzet = (sale.satuanOmzet || 0) / hostCount;
    const rawBPcs = (sale.bundlingPcs || 0) / hostCount;
    const rawBPkgs = (sale.bundlingPackages || 0) / hostCount;
    const rawBOmzet = (sale.bundlingOmzet || 0) / hostCount;

    const hasExplicitBreakdown =
      rawSPcs > 0 || rawSPkgs > 0 || rawSOmzet > 0 ||
      rawBPcs > 0 || rawBPkgs > 0 || rawBOmzet > 0;

    if (!hasExplicitBreakdown && (totalPcs > 0 || totalPkgs > 0 || totalOmzet > 0)) {
      sPcs = totalPcs;
      sPkgs = totalPkgs;
      sOmzet = totalOmzet;
    } else {
      sPcs = rawSPcs;
      sPkgs = rawSPkgs;
      bPcs = rawBPcs;
      bPkgs = rawBPkgs;
      if (rawSOmzet > 0 || rawBOmzet > 0) {
        sOmzet = rawSOmzet;
        bOmzet = rawBOmzet;
      } else if (totalOmzet > 0) {
        const sumPkgs = sPkgs + bPkgs;
        const sumPcs = sPcs + bPcs;
        const ratio = sumPkgs > 0 ? sPkgs / sumPkgs : (sumPcs > 0 ? sPcs / sumPcs : 0);
        sOmzet = totalOmzet * ratio;
        bOmzet = Math.max(0, totalOmzet - sOmzet);
      }
    }
  } else {
    // Default 'satuan'
    sPcs = totalPcs;
    sPkgs = totalPkgs;
    sOmzet = totalOmzet;
  }

  // Evaluasi Tier
  const threshold = config.tierThresholdPackages || 0;
  const isTierAchieved = options?.isTierAchieved ?? (Boolean(config.hasTierRule && threshold > 0 && totalPkgs >= threshold));

  // 1. Tentukan Tarif Satuan
  // Prioritaskan satuanRate bila ada, jika tidak pakai config.rate
  const baseSatuanRate = config.satuanRate !== undefined && config.satuanRate > 0
    ? config.satuanRate
    : (config.rate || 0);
  const tierSatuanRate = config.tierRateSatuan || config.tierRate || baseSatuanRate;
  const effectiveSatuanRate = isTierAchieved ? tierSatuanRate : baseSatuanRate;
  const satuanType = config.satuanIncentiveType || (config.type === 'per_package_sold' ? 'per_package_sold' : 'per_pcs_sold');

  // 2. Tentukan Tarif Bundling
  // Prioritaskan bundlingRate bila ada, jika tidak pakai config.rate
  const baseBundlingRate = config.bundlingRate !== undefined && config.bundlingRate > 0
    ? config.bundlingRate
    : (config.rate || 0);
  const tierBundlingRate = config.tierRateBundling || config.tierRate || baseBundlingRate;
  const effectiveBundlingRate = isTierAchieved ? tierBundlingRate : baseBundlingRate;
  const bundlingType = config.bundlingIncentiveType || (config.type === 'per_pcs_sold' ? 'per_pcs_sold' : 'per_package_sold');

  // 3. Hitung Insentif Satuan
  let satuanIncentive = 0;
  if (sPcs > 0 || sPkgs > 0 || sOmzet > 0) {
    if (satuanType === 'per_pcs_sold') {
      satuanIncentive = Math.round(sPcs * effectiveSatuanRate);
    } else if (satuanType === 'per_package_sold') {
      satuanIncentive = Math.round(sPkgs * effectiveSatuanRate);
    } else if (satuanType === 'percentage') {
      satuanIncentive = Math.round((sOmzet * effectiveSatuanRate) / 100);
    } else {
      satuanIncentive = Math.round(sPcs * effectiveSatuanRate);
    }
  }

  // 4. Hitung Insentif Bundling
  let bundlingIncentive = 0;
  if (bPcs > 0 || bPkgs > 0 || bOmzet > 0) {
    if (bundlingType === 'per_package_sold') {
      bundlingIncentive = Math.round(bPkgs * effectiveBundlingRate);
    } else if (bundlingType === 'per_pcs_sold') {
      bundlingIncentive = Math.round(bPcs * effectiveBundlingRate);
    } else if (bundlingType === 'percentage') {
      bundlingIncentive = Math.round((bOmzet * effectiveBundlingRate) / 100);
    } else {
      bundlingIncentive = Math.round(bPkgs * effectiveBundlingRate);
    }
  }

  const totalIncentive = satuanIncentive + bundlingIncentive;

  // Deskripsi ringkas
  const descs: string[] = [];
  if (satuanIncentive > 0) {
    const unitLabel = satuanType === 'per_pcs_sold' ? 'pcs' : (satuanType === 'per_package_sold' ? 'paket' : '% omzet');
    const qty = satuanType === 'per_pcs_sold' ? sPcs : sPkgs;
    descs.push(`Satuan: ${qty.toFixed(0)} ${unitLabel} @ ${formatRupiah(effectiveSatuanRate)}`);
  }
  if (bundlingIncentive > 0) {
    const unitLabel = bundlingType === 'per_package_sold' ? 'paket' : (bundlingType === 'per_pcs_sold' ? 'pcs' : '% omzet');
    const qty = bundlingType === 'per_package_sold' ? bPkgs : bPcs;
    descs.push(`Bundling: ${qty.toFixed(0)} ${unitLabel} @ ${formatRupiah(effectiveBundlingRate)}`);
  }
  if (isTierAchieved) {
    descs.push('(Target Tier Tercapai)');
  }

  return {
    totalIncentive,
    satuanIncentive,
    bundlingIncentive,
    satuanPcs: sPcs,
    satuanPkgs: sPkgs,
    satuanOmzet: sOmzet,
    bundlingPcs: bPcs,
    bundlingPkgs: bPkgs,
    bundlingOmzet: bOmzet,
    satuanRateUsed: effectiveSatuanRate,
    bundlingRateUsed: effectiveBundlingRate,
    satuanType,
    bundlingType,
    isTierApplied: isTierAchieved,
    desc: descs.join(' • ') || 'Insentif Live Rp 0',
  };
}

/**
 * Menghitung akumulasi insentif Host selama satu periode kerja (misal harian/mingguan/bulanan)
 * dengan memperhitungkan Tier Rule akumulasi paket jika diaktifkan.
 */
export function calculateHostPeriodIncentives(
  sales: SalesRecord[],
  employee: Employee,
  allEmployees?: Employee[],
  overrideConfig?: IncentiveConfig
): {
  totalIncentive: number;
  breakdown: { desc: string; amount: number }[];
  totalSatuanIncentive: number;
  totalBundlingIncentive: number;
  totalPackages: number;
  totalPcs: number;
  isTierAchieved: boolean;
} {
  const config = overrideConfig || employee.incentiveConfigs?.host;
  if (!config || (config.type === 'none' && !config.hasSeparateBundlingSatuan)) {
    return {
      totalIncentive: 0,
      breakdown: [],
      totalSatuanIncentive: 0,
      totalBundlingIncentive: 0,
      totalPackages: 0,
      totalPcs: 0,
      isTierAchieved: false,
    };
  }

  // Filter sales di mana pegawai ini bertugas sebagai host
  const empNameLower = (employee.name || '').trim().toLowerCase();
  const mySales = sales.filter(s =>
    s.hostIds?.includes(employee.id) ||
    (empNameLower.length > 0 && s.hostNames?.some(hn => (hn || '').trim().toLowerCase() === empNameLower))
  );

  let totalPackages = 0;
  let totalPcs = 0;

  let hostSatuanPcs = 0;
  let hostSatuanPkgs = 0;
  let hostSatuanOmzet = 0;
  let hostBundlingPcs = 0;
  let hostBundlingPkgs = 0;
  let hostBundlingOmzet = 0;

  mySales.forEach(s => {
    const hostCount = resolveSaleHostCount(s, allEmployees);

    const pcs = (s.pcsSold || 0) / hostCount;
    const pkgs = (s.packagesSold || 0) / hostCount;
    const omzet = (s.omzet || 0) / hostCount;

    totalPackages += pkgs;
    totalPcs += pcs;

    const fmt = s.saleFormat || 'satuan';
    if (fmt === 'bundling') {
      hostBundlingPcs += pcs;
      hostBundlingPkgs += pkgs;
      hostBundlingOmzet += omzet;
    } else if (fmt === 'campuran') {
      const rawSPcs = (s.satuanPcs || 0) / hostCount;
      const rawSPkgs = (s.satuanPackages || 0) / hostCount;
      const rawSOmzet = (s.satuanOmzet || 0) / hostCount;
      const rawBPcs = (s.bundlingPcs || 0) / hostCount;
      const rawBPkgs = (s.bundlingPackages || 0) / hostCount;
      const rawBOmzet = (s.bundlingOmzet || 0) / hostCount;

      const hasExplicitBreakdown =
        rawSPcs > 0 || rawSPkgs > 0 || rawSOmzet > 0 ||
        rawBPcs > 0 || rawBPkgs > 0 || rawBOmzet > 0;

      if (!hasExplicitBreakdown && (pcs > 0 || pkgs > 0 || omzet > 0)) {
        hostSatuanPcs += pcs;
        hostSatuanPkgs += pkgs;
        hostSatuanOmzet += omzet;
      } else {
        hostSatuanPcs += rawSPcs;
        hostSatuanPkgs += rawSPkgs;
        hostBundlingPcs += rawBPcs;
        hostBundlingPkgs += rawBPkgs;
        if (rawSOmzet > 0 || rawBOmzet > 0) {
          hostSatuanOmzet += rawSOmzet;
          hostBundlingOmzet += rawBOmzet;
        } else if (omzet > 0) {
          const sumPkgs = rawSPkgs + rawBPkgs;
          const sumPcs = rawSPcs + rawBPcs;
          const ratio = sumPkgs > 0 ? rawSPkgs / sumPkgs : (sumPcs > 0 ? rawSPcs / sumPcs : 0);
          const derivedSatuanOmzet = omzet * ratio;
          hostSatuanOmzet += derivedSatuanOmzet;
          hostBundlingOmzet += Math.max(0, omzet - derivedSatuanOmzet);
        }
      }
    } else {
      // Satuan
      hostSatuanPcs += pcs;
      hostSatuanPkgs += pkgs;
      hostSatuanOmzet += omzet;
    }
  });

  const threshold = config.tierThresholdPackages || 0;
  const isTierAchieved = Boolean(config.hasTierRule && threshold > 0 && totalPackages >= threshold);
  const tierMode = config.tierCalculationMode || 'excess_only';

  const breakdown: { desc: string; amount: number }[] = [];

  // 1. Hitung Insentif Satuan
  const satuanRate = config.satuanRate !== undefined && config.satuanRate > 0
    ? config.satuanRate
    : (config.rate || 0);
  const satuanTierRate = config.tierRateSatuan || config.tierRate || satuanRate;
  const satuanType = config.satuanIncentiveType || (config.type === 'per_package_sold' ? 'per_package_sold' : 'per_pcs_sold');

  let satuanAmount = 0;

  if (hostSatuanPcs > 0 || hostSatuanPkgs > 0 || hostSatuanOmzet > 0) {
    if (satuanType === 'per_pcs_sold') {
      if (isTierAchieved && tierMode === 'excess_only') {
        const excessRatio = totalPackages > 0 ? Math.max(0, totalPackages - threshold) / totalPackages : 0;
        const excessPcs = Math.round(hostSatuanPcs * excessRatio);
        const basePcs = Math.max(0, hostSatuanPcs - excessPcs);
        satuanAmount = Math.round((basePcs * satuanRate) + (excessPcs * satuanTierRate));
        breakdown.push({
          desc: `🏷️ Penjualan Satuan (${formatDecimalQty(basePcs)} pcs x ${formatRupiah(satuanRate)} + ${formatDecimalQty(excessPcs)} pcs tier x ${formatRupiah(satuanTierRate)})`,
          amount: satuanAmount,
        });
      } else if (isTierAchieved && tierMode === 'all_units') {
        satuanAmount = Math.round(hostSatuanPcs * satuanTierRate);
        breakdown.push({
          desc: `✨ Penjualan Satuan Target Tier (≥ ${threshold} paket): ${formatDecimalQty(hostSatuanPcs)} pcs x ${formatRupiah(satuanTierRate)}`,
          amount: satuanAmount,
        });
      } else {
        satuanAmount = Math.round(hostSatuanPcs * satuanRate);
        breakdown.push({
          desc: `🏷️ Penjualan Satuan Live: ${formatDecimalQty(hostSatuanPcs)} pcs x ${formatRupiah(satuanRate)}`,
          amount: satuanAmount,
        });
      }
    } else if (satuanType === 'per_package_sold') {
      if (isTierAchieved && tierMode === 'excess_only') {
        const excessRatio = totalPackages > 0 ? Math.max(0, totalPackages - threshold) / totalPackages : 0;
        const excessPkgs = Math.round(hostSatuanPkgs * excessRatio);
        const basePkgs = Math.max(0, hostSatuanPkgs - excessPkgs);
        satuanAmount = Math.round((basePkgs * satuanRate) + (excessPkgs * satuanTierRate));
        breakdown.push({
          desc: `🏷️ Penjualan Satuan (${formatDecimalQty(basePkgs)} paket x ${formatRupiah(satuanRate)} + ${formatDecimalQty(excessPkgs)} paket tier x ${formatRupiah(satuanTierRate)})`,
          amount: satuanAmount,
        });
      } else if (isTierAchieved && tierMode === 'all_units') {
        satuanAmount = Math.round(hostSatuanPkgs * satuanTierRate);
        breakdown.push({
          desc: `✨ Penjualan Satuan Target Tier (≥ ${threshold} paket): ${formatDecimalQty(hostSatuanPkgs)} paket x ${formatRupiah(satuanTierRate)}`,
          amount: satuanAmount,
        });
      } else {
        satuanAmount = Math.round(hostSatuanPkgs * satuanRate);
        breakdown.push({
          desc: `🏷️ Penjualan Satuan Live: ${formatDecimalQty(hostSatuanPkgs)} paket x ${formatRupiah(satuanRate)}`,
          amount: satuanAmount,
        });
      }
    } else if (satuanType === 'percentage') {
      satuanAmount = Math.round((hostSatuanOmzet * satuanRate) / 100);
      breakdown.push({
        desc: `🏷️ Penjualan Satuan (${satuanRate}% dari omzet ${formatRupiah(hostSatuanOmzet)})`,
        amount: satuanAmount,
      });
    }
  }

  // 2. Hitung Insentif Bundling
  const bundlingRate = config.bundlingRate !== undefined && config.bundlingRate > 0
    ? config.bundlingRate
    : (config.rate || 0);
  const bundlingTierRate = config.tierRateBundling || config.tierRate || bundlingRate;
  const bundlingType = config.bundlingIncentiveType || (config.type === 'per_pcs_sold' ? 'per_pcs_sold' : 'per_package_sold');

  let bundlingAmount = 0;

  if (hostBundlingPcs > 0 || hostBundlingPkgs > 0 || hostBundlingOmzet > 0) {
    if (bundlingType === 'per_package_sold') {
      if (isTierAchieved && tierMode === 'excess_only') {
        const excessRatio = totalPackages > 0 ? Math.max(0, totalPackages - threshold) / totalPackages : 0;
        const excessPkgs = Math.round(hostBundlingPkgs * excessRatio);
        const basePkgs = Math.max(0, hostBundlingPkgs - excessPkgs);
        bundlingAmount = Math.round((basePkgs * bundlingRate) + (excessPkgs * bundlingTierRate));
        breakdown.push({
          desc: `📦 Penjualan Bundling (${formatDecimalQty(basePkgs)} paket x ${formatRupiah(bundlingRate)} + ${formatDecimalQty(excessPkgs)} paket tier x ${formatRupiah(bundlingTierRate)})`,
          amount: bundlingAmount,
        });
      } else if (isTierAchieved && tierMode === 'all_units') {
        bundlingAmount = Math.round(hostBundlingPkgs * bundlingTierRate);
        breakdown.push({
          desc: `✨ Penjualan Bundling Target Tier (≥ ${threshold} paket): ${formatDecimalQty(hostBundlingPkgs)} paket x ${formatRupiah(bundlingTierRate)}`,
          amount: bundlingAmount,
        });
      } else {
        bundlingAmount = Math.round(hostBundlingPkgs * bundlingRate);
        breakdown.push({
          desc: `📦 Penjualan Bundling Live: ${formatDecimalQty(hostBundlingPkgs)} paket x ${formatRupiah(bundlingRate)}`,
          amount: bundlingAmount,
        });
      }
    } else if (bundlingType === 'per_pcs_sold') {
      if (isTierAchieved && tierMode === 'excess_only') {
        const excessRatio = totalPackages > 0 ? Math.max(0, totalPackages - threshold) / totalPackages : 0;
        const excessPcs = Math.round(hostBundlingPcs * excessRatio);
        const basePcs = Math.max(0, hostBundlingPcs - excessPcs);
        bundlingAmount = Math.round((basePcs * bundlingRate) + (excessPcs * bundlingTierRate));
        breakdown.push({
          desc: `📦 Penjualan Bundling (${formatDecimalQty(basePcs)} pcs x ${formatRupiah(bundlingRate)} + ${formatDecimalQty(excessPcs)} pcs tier x ${formatRupiah(bundlingTierRate)})`,
          amount: bundlingAmount,
        });
      } else if (isTierAchieved && tierMode === 'all_units') {
        bundlingAmount = Math.round(hostBundlingPcs * bundlingTierRate);
        breakdown.push({
          desc: `✨ Penjualan Bundling Target Tier (≥ ${threshold} paket): ${formatDecimalQty(hostBundlingPcs)} pcs x ${formatRupiah(bundlingTierRate)}`,
          amount: bundlingAmount,
        });
      } else {
        bundlingAmount = Math.round(hostBundlingPcs * bundlingRate);
        breakdown.push({
          desc: `📦 Penjualan Bundling Live: ${formatDecimalQty(hostBundlingPcs)} pcs x ${formatRupiah(bundlingRate)}`,
          amount: bundlingAmount,
        });
      }
    } else if (bundlingType === 'percentage') {
      bundlingAmount = Math.round((hostBundlingOmzet * bundlingRate) / 100);
      breakdown.push({
        desc: `📦 Penjualan Bundling (${bundlingRate}% dari omzet ${formatRupiah(hostBundlingOmzet)})`,
        amount: bundlingAmount,
      });
    }
  }

  // Jika tidak ada penjualan sama sekali atau jenis fixed amount
  if (config.type === 'fixed_amount') {
    const fixedAmt = config.rate || 0;
    return {
      totalIncentive: fixedAmt,
      breakdown: [{ desc: `Nominal Flat Insentif Host`, amount: fixedAmt }],
      totalSatuanIncentive: 0,
      totalBundlingIncentive: 0,
      totalPackages,
      totalPcs,
      isTierAchieved,
    };
  }

  const totalIncentive = satuanAmount + bundlingAmount;

  return {
    totalIncentive,
    breakdown,
    totalSatuanIncentive: satuanAmount,
    totalBundlingIncentive: bundlingAmount,
    totalPackages,
    totalPcs,
    isTierAchieved,
  };
}

export interface StoreIncentiveBreakdownLine {
  role: UserRole | 'multi_role' | 'monthly_bonus' | 'trainer';
  desc: string;
  amount: number;
  isHppIncentive?: boolean;
}

export interface EmployeePeriodIncentiveResult {
  totalIncentives: number;
  operationalIncentives: number;
  hppSortirSteamIncentives: number;
  multiRoleBonus: number;
  multiRoleBonusDesc: string;
  incentiveBreakdowns: StoreIncentiveBreakdownLine[];
  empTotalPackages: number;
  empTotalPcs: number;
  transferredOutToTrainer: boolean;
  transferredTrainerNames: string[];
  primaryTrainerEmployeeIds: string[];
}

interface TrainerBucket {
  trainerEmp: Employee | null;
  trainerName: string;
  key: string;
  weight: number;
  trainees: string[];
}

function extractAttendanceTrainees(att: AttendanceRecord): string[] {
  const fromArr = (att.trainingTraineeNames || []).map((n) => n.trim()).filter(Boolean);
  if (fromArr.length > 0) return fromArr;
  const single = (att.trainingTraineeName || '').trim();
  return single ? [single] : [];
}

export function findTrainerEmployeeForTraining(
  allEmployees: Employee[],
  trainingEmp: Employee,
  trainerId?: string,
  trainerName?: string
): Employee | null {
  const cleanId = (trainerId || '').trim();
  if (cleanId && cleanId !== trainingEmp.id) {
    const byId = allEmployees.find((e) => e.id === cleanId);
    if (byId && byId.id !== trainingEmp.id) return byId;
  }

  const cleanName = (trainerName || '').trim().toLowerCase();
  if (cleanName && cleanName !== (trainingEmp.name || '').trim().toLowerCase()) {
    const byName = allEmployees.find(
      (e) =>
        e.id !== trainingEmp.id &&
        ((e.name || '').trim().toLowerCase() === cleanName ||
          (e.username || '').trim().toLowerCase() === cleanName)
    );
    if (byName) return byName;
  }

  return null;
}

export function resolveTrainingAccountTrainerDisplay(
  allEmployees: Employee[],
  attendanceList: AttendanceRecord[],
  trainingEmp: Employee,
  targetDate?: string,
  saleOverride?: Partial<SalesRecord>
): { trainerEmp: Employee | null; trainerName: string; isExternal: boolean } {
  if (saleOverride) {
    const saleMentor = resolveSaleTrainingMentor(saleOverride, trainingEmp, allEmployees);
    if (saleMentor.hasExplicitMentor && saleMentor.isExternal) {
      return {
        trainerEmp: saleMentor.trainerEmp,
        trainerName: saleMentor.trainerName,
        isExternal: true,
      };
    }
  }

  const empNameLower = (trainingEmp.name || '').trim().toLowerCase();
  const matchedAtts = attendanceList
    .filter(
      (a) =>
        (a.employeeId === trainingEmp.id ||
          (a.employeeName || '').trim().toLowerCase() === empNameLower) &&
        Boolean((a.trainingTrainerName || '').trim() || (a.trainingTrainerId || '').trim())
    )
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const sameDateAtt = targetDate
    ? matchedAtts.find((a) => (a.date || '').slice(0, 10) === targetDate.slice(0, 10))
    : undefined;
  const chosenAtt = sameDateAtt || matchedAtts[0];

  const tId = chosenAtt?.trainingTrainerId || trainingEmp.trainingTrainerId;
  const tName = (chosenAtt?.trainingTrainerName || trainingEmp.trainingTrainerName || '').trim();
  const trainerEmp = findTrainerEmployeeForTraining(allEmployees, trainingEmp, tId, tName);
  const resolvedName = trainerEmp?.name || tName;
  const isExternal = Boolean(
    (tId && tId !== trainingEmp.id) ||
      (resolvedName && resolvedName.toLowerCase() !== empNameLower)
  );
  return {
    trainerEmp,
    trainerName: isExternal ? resolvedName : '',
    isExternal,
  };
}

function isSaleMatchedToEmployee(s: SalesRecord, emp: Employee): boolean {
  const empNameLower = (emp.name || '').trim().toLowerCase();
  return Boolean(
    s.hostIds?.includes(emp.id) ||
      (empNameLower.length > 0 && s.hostNames?.some((hn) => (hn || '').trim().toLowerCase() === empNameLower)) ||
      s.adminIds?.includes(emp.id) ||
      s.adminId === emp.id ||
      (empNameLower.length > 0 && s.adminNames?.some((an) => (an || '').trim().toLowerCase() === empNameLower)) ||
      (empNameLower.length > 0 && s.adminName && s.adminName.trim().toLowerCase() === empNameLower)
  );
}

function isSaleHostMatchedToEmployee(s: SalesRecord, emp: Employee): boolean {
  const empNameLower = (emp.name || '').trim().toLowerCase();
  return Boolean(
    s.hostIds?.includes(emp.id) ||
      (empNameLower.length > 0 && s.hostNames?.some((hn) => (hn || '').trim().toLowerCase() === empNameLower))
  );
}

export function isSaleAdminMatchedToEmployee(s: SalesRecord, emp: Employee): boolean {
  const empNameLower = (emp.name || '').trim().toLowerCase();
  return Boolean(
    s.adminIds?.includes(emp.id) ||
      s.adminId === emp.id ||
      (empNameLower.length > 0 && s.adminNames?.some((an) => (an || '').trim().toLowerCase() === empNameLower)) ||
      (empNameLower.length > 0 && s.adminName && s.adminName.trim().toLowerCase() === empNameLower)
  );
}

function computeEmployeeSingleSliceRoleIncentives(
  emp: Employee,
  empSales: SalesRecord[],
  empSortirLogs: SteamSortirRecord[],
  totalStorePackages: number,
  totalStorePcs: number,
  empHoursWorked: number,
  hasAnyActivity: boolean,
  requireActivityForFixed: boolean,
  excludedRoles: UserRole[] = [],
  allEmployees?: Employee[],
  empAttendance: AttendanceRecord[] = [],
  roleConfigs?: Partial<Record<UserRole, RoleSalaryIncentiveConfig>>
): {
  lines: StoreIncentiveBreakdownLine[];
  empTotalPackages: number;
  empTotalPcs: number;
  multiRoleBonus: number;
  multiRoleBonusDesc: string;
} {
  const lines: StoreIncentiveBreakdownLine[] = [];
  let empTotalPackages = 0;
  let empTotalPcs = 0;
  const empNameLower = (emp.name || '').trim().toLowerCase();
  let assistenExtraJobProcessed = false;

  const evaluateAssistenExtraJobs = (config?: IncentiveConfig) => {
    assistenExtraJobProcessed = true;
    const extraJobAtts = empAttendance.filter((a) => Boolean(a.extraJobEnabled));

    if (extraJobAtts.length > 0) {
      extraJobAtts.forEach((att) => {
        const mode = att.extraJobMode || config?.extraJobMode || 'fixed_amount';
        const noteText = (att.extraJobNote || config?.extraJobDescription || '').trim();
        const noteSuffix = noteText ? ` — ${noteText}` : '';
        const dateSuffix = att.date ? ` (${formatDateIndo(att.date)})` : '';

        if (mode === 'fixed_amount') {
          const amt = att.extraJobFixedAmount ?? config?.extraJobFixedRate ?? 0;
          if (amt > 0) {
            lines.push({
              role: 'assisten',
              desc: `Extra Job Assisten (Nominal Tetap)${dateSuffix}${noteSuffix}`,
              amount: amt,
              isHppIncentive: false,
            });
          }
        } else if (mode === 'per_item_count') {
          const rate = att.extraJobPerItemRate ?? config?.extraJobPerItemRate ?? 0;
          const dateKey = (att.date || '').slice(0, 10);
          const sameDayLogs = dateKey
            ? empSortirLogs.filter((l) => (l.date || '').slice(0, 10) === dateKey)
            : [];
          const sameDayPcs = sameDayLogs.reduce(
            (sum, l) => sum + (l.pcsTotal || l.totalPcsProcessed || l.pcsLayakJual || 0),
            0
          );
          const qty =
            att.extraJobItemCount !== undefined && att.extraJobItemCount > 0
              ? att.extraJobItemCount
              : sameDayPcs;
          const amt = Math.round(qty * rate);
          if (amt > 0 || qty > 0) {
            lines.push({
              role: 'assisten',
              desc: `Extra Job Assisten (Isi Barang: ${formatNumber(qty)} pcs × ${formatRupiah(rate)})${dateSuffix}${noteSuffix}`,
              amount: amt,
              isHppIncentive: false,
            });
          }
        } else if (mode === 'owner_custom') {
          const amt = att.extraJobManualAmount ?? config?.extraJobOwnerAmount ?? 0;
          if (amt > 0) {
            lines.push({
              role: 'assisten',
              desc: `Extra Job Assisten (Nominal Owner)${dateSuffix}${noteSuffix}`,
              amount: amt,
              isHppIncentive: false,
            });
          }
        }
      });
      return;
    }

    if (config?.hasExtraJob) {
      const mode = config.extraJobMode || 'fixed_amount';
      const noteText = (config.extraJobDescription || '').trim();
      const noteSuffix = noteText ? ` — ${noteText}` : '';

      if (mode === 'fixed_amount') {
        const amt = config.extraJobFixedRate || 0;
        if (amt > 0 && (!requireActivityForFixed || hasAnyActivity)) {
          lines.push({
            role: 'assisten',
            desc: `Extra Job Assisten (Nominal Tetap)${noteSuffix}`,
            amount: amt,
            isHppIncentive: false,
          });
        }
      } else if (mode === 'per_item_count') {
        const rate = config.extraJobPerItemRate || 0;
        const pcsFromLogs = empSortirLogs.reduce(
          (sum, l) => sum + (l.pcsTotal || l.totalPcsProcessed || l.pcsLayakJual || 0),
          0
        );
        const manualQty = config.extraJobManualItemCount || 0;
        const totalQty = pcsFromLogs + manualQty;
        const amt = Math.round(totalQty * rate);
        if (amt > 0 || totalQty > 0) {
          lines.push({
            role: 'assisten',
            desc: `Extra Job Assisten (Isi Barang: ${formatNumber(totalQty)} pcs × ${formatRupiah(rate)})${noteSuffix}`,
            amount: amt,
            isHppIncentive: false,
          });
        }
      } else if (mode === 'owner_custom') {
        const amt = config.extraJobOwnerAmount || 0;
        if (amt > 0 && (!requireActivityForFixed || hasAnyActivity)) {
          lines.push({
            role: 'assisten',
            desc: `Extra Job Assisten (Nominal Ditentukan Owner)${noteSuffix}`,
            amount: amt,
            isHppIncentive: false,
          });
        }
      }
    }
  };

  emp.roles.forEach((role) => {
    if (excludedRoles.includes(role)) return;
    const config = emp.incentiveConfigs?.[role] || roleConfigs?.[role]?.incentiveConfig;
    if (role !== 'assisten' && (!config || config.type === 'none')) return;

    if (role === 'host') {
      const hostRes = calculateHostPeriodIncentives(empSales, emp, allEmployees);
      empTotalPackages += hostRes.totalPackages;
      empTotalPcs += hostRes.totalPcs;
      hostRes.breakdown.forEach((b) => {
        lines.push({
          role: 'host',
          desc: b.desc,
          amount: b.amount,
          isHppIncentive: false,
        });
      });
    } else if (role === 'admin_toko') {
      const adminSales = empSales.filter((s) => isSaleAdminMatchedToEmployee(s, emp));
      const adminPkgs = adminSales.reduce((acc, s) => acc + (s.packagesSold || 0), 0);
      const adminPcs = adminSales.reduce((acc, s) => acc + (s.pcsSold || 0), 0);
      empTotalPackages += adminPkgs;
      empTotalPcs += adminPcs;

      const threshold = config.tierThresholdPackages || 0;
      const isTierAchieved = Boolean(config.hasTierRule && threshold > 0 && adminPkgs >= threshold);
      const tierMode = config.tierCalculationMode || 'excess_only';
      const effectiveRate = isTierAchieved && config.tierRate ? config.tierRate : config.rate || 0;

      if (config.type === 'per_package_sold') {
        let amount = 0;
        let desc = '';
        if (isTierAchieved && tierMode === 'excess_only') {
          const basePkgs = Math.min(adminPkgs, threshold);
          const excessPkgs = Math.max(0, adminPkgs - threshold);
          amount = basePkgs * (config.rate || 0) + excessPkgs * (config.tierRate || 0);
          desc = `Tier Progresif (Target ${threshold} paket): ${basePkgs} paket dasar x ${formatRupiah(config.rate)} + ${excessPkgs} paket selisih x ${formatRupiah(config.tierRate)}`;
        } else if (isTierAchieved && tierMode === 'all_units') {
          amount = adminPkgs * effectiveRate;
          desc = `Target Tier Tercapai (≥ ${threshold} paket): ${adminPkgs} paket x ${formatRupiah(effectiveRate)}`;
        } else {
          amount = adminPkgs * (config.rate || 0);
          desc = `${adminPkgs} paket dicatat x ${formatRupiah(config.rate)}`;
        }
        if (amount > 0 || adminPkgs > 0) {
          lines.push({ role: 'admin_toko', desc, amount, isHppIncentive: false });
        }
      } else if (config.type === 'per_pcs_sold') {
        let amount = 0;
        let desc = '';
        if (isTierAchieved && tierMode === 'excess_only') {
          const excessRatio = adminPkgs > 0 ? Math.max(0, adminPkgs - threshold) / adminPkgs : 0;
          const excessPcs = Math.round(adminPcs * excessRatio);
          const basePcs = Math.max(0, adminPcs - excessPcs);
          amount = basePcs * (config.rate || 0) + excessPcs * (config.tierRate || 0);
          desc = `Tier Progresif (Target ${threshold} paket): ${basePcs} pcs dasar x ${formatRupiah(config.rate)} + ${excessPcs} pcs selisih x ${formatRupiah(config.tierRate)}`;
        } else if (isTierAchieved && tierMode === 'all_units') {
          amount = adminPcs * effectiveRate;
          desc = `Target Tier Tercapai (≥ ${threshold} paket): ${adminPcs} pcs x ${formatRupiah(effectiveRate)}`;
        } else {
          amount = adminPcs * (config.rate || 0);
          desc = `${adminPcs} pcs dicatat x ${formatRupiah(config.rate)}`;
        }
        if (amount > 0 || adminPcs > 0) {
          lines.push({ role: 'admin_toko', desc, amount, isHppIncentive: false });
        }
      } else if (config.type === 'fixed_amount') {
        if (!requireActivityForFixed || hasAnyActivity) {
          lines.push({
            role: 'admin_toko',
            desc: isTierAchieved
              ? `Target Tier Tercapai: Insentif Admin Flat ${formatRupiah(effectiveRate)}`
              : 'Insentif Tetap Admin Toko',
            amount: effectiveRate,
            isHppIncentive: false,
          });
        }
      }
    } else if (role === 'bongkar_ball') {
      const workerLogs = empSortirLogs.filter((log) => log.processType === 'bongkar_ball');
      const inputCount = workerLogs.length;

      if (config.type === 'per_bongkar_ball_input' || config.type === 'per_ball_pcs') {
        const amount = inputCount * (config.rate || 0);
        if (amount > 0 || inputCount > 0) {
          lines.push({
            role: 'bongkar_ball',
            desc: `${inputCount} input bongkar ball x ${formatRupiah(config.rate)} (Masuk HPP)`,
            amount,
            isHppIncentive: true,
          });
        }
      } else if (config.type === 'fixed_amount') {
        if (!requireActivityForFixed || hasAnyActivity) {
          lines.push({
            role: 'bongkar_ball',
            desc: `Insentif Tetap ${roleLabels.bongkar_ball || 'Bongkar Ball'} (Masuk HPP)`,
            amount: config.rate || 0,
            isHppIncentive: true,
          });
        }
      }
    } else if (role === 'sortir') {
      const effectiveSortirConfig = config || roleConfigs?.sortir?.incentiveConfig;
      const sortirRes = calculateSortirWorkerIncentive(
        emp,
        effectiveSortirConfig,
        empSortirLogs,
        empAttendance,
        {
          requireActivityForFixed: requireActivityForFixed,
          hasAnyActivity: hasAnyActivity,
        }
      );
      sortirRes.lines.forEach((sLine) => {
        lines.push({
          role: 'sortir',
          desc: sLine.desc,
          amount: sLine.amount,
          isHppIncentive: true,
        });
      });
    } else if (role === 'steam') {
      const workerLogs = empSortirLogs.filter((log) => {
        const isMatchRole = log.processType === 'steam' || log.processType === 'sortir_dan_steam';
        const isMatchEmp =
          log.employeeIds?.includes(emp.id) ||
          log.employeeNames?.some((en) => en.toLowerCase().includes(empNameLower));
        return isMatchRole && isMatchEmp;
      });

      const totalPcsWorked = workerLogs.reduce((acc, l) => {
        const pcsLayak =
          l.pcsLayakJual !== undefined
            ? l.pcsLayakJual
            : Math.max(0, (l.pcsTotal || 0) - (l.pcsReject || 0));
        return acc + pcsLayak;
      }, 0);

      if (config.type === 'per_ball_pcs') {
        const amount = totalPcsWorked * (config.rate || 0);
        if (amount > 0 || totalPcsWorked > 0) {
          lines.push({
            role: 'steam',
            desc: `${totalPcsWorked} pcs layak jual (${roleLabels.steam || 'Steam'}) x ${formatRupiah(config.rate)} (Masuk HPP)`,
            amount,
            isHppIncentive: true,
          });
        }
      } else if (config.type === 'fixed_amount') {
        if (!requireActivityForFixed || hasAnyActivity) {
          lines.push({
            role: 'steam',
            desc: `Insentif Tetap ${roleLabels.steam || 'Steam'} (Masuk HPP)`,
            amount: config.rate || 0,
            isHppIncentive: true,
          });
        }
      }
    } else if (role === 'assisten') {
      if (config && config.type === 'per_ball_pcs') {
        const totalIsiPcs = empSortirLogs.reduce(
          (acc, l) => acc + (l.pcsTotal || l.totalPcsProcessed || l.pcsLayakJual || 0),
          0
        );
        const amount = Math.round(totalIsiPcs * (config.rate || 0));
        if (amount > 0 || totalIsiPcs > 0) {
          lines.push({
            role: 'assisten',
            desc: `Insentif Assisten (${formatNumber(totalIsiPcs)} pcs isi barang × ${formatRupiah(config.rate)})`,
            amount,
            isHppIncentive: false,
          });
        }
      } else if (config && config.type === 'fixed_amount') {
        if (!requireActivityForFixed || hasAnyActivity) {
          lines.push({
            role: 'assisten',
            desc: `Insentif Tetap Assisten`,
            amount: config.rate || 0,
            isHppIncentive: false,
          });
        }
      }

      evaluateAssistenExtraJobs(config);
    } else if (config && config.type === 'fixed_amount') {
      if (!requireActivityForFixed || hasAnyActivity) {
        lines.push({
          role,
          desc: `Insentif Tetap ${roleLabels[role] || role}`,
          amount: config.rate || 0,
          isHppIncentive: false,
        });
      }
    }
  });

  if (
    !assistenExtraJobProcessed &&
    !excludedRoles.includes('assisten') &&
    empAttendance.some((a) => Boolean(a.extraJobEnabled))
  ) {
    evaluateAssistenExtraJobs(emp.incentiveConfigs?.assisten);
  }

  // Jika pegawai non-sortir mencatat kehadiran/data pengukuran sortir, hitung insentif sortirnya dari config role sortir
  const hasSortirAttendance = empAttendance.some(
    (a) => (a.role || '').toLowerCase().includes('sortir') || Boolean(a.rolesExecuted?.includes('sortir'))
  );
  const hasSortirLogs = empSortirLogs.some(
    (l) => l.processType === 'sortir' || l.processType === 'sortir_dan_steam'
  );
  if (
    !emp.roles.includes('sortir') &&
    !excludedRoles.includes('sortir') &&
    (hasSortirAttendance || hasSortirLogs)
  ) {
    const fallbackSortirCfg = emp.incentiveConfigs?.sortir || roleConfigs?.sortir?.incentiveConfig;
    const extraSortirRes = calculateSortirWorkerIncentive(
      emp,
      fallbackSortirCfg,
      empSortirLogs,
      empAttendance,
      {
        requireActivityForFixed: requireActivityForFixed,
        hasAnyActivity: hasAnyActivity,
      }
    );
    extraSortirRes.lines.forEach((sLine) => {
      lines.push({
        role: 'sortir',
        desc: sLine.desc,
        amount: sLine.amount,
        isHppIncentive: true,
      });
    });
  }

  // Insentif Bongkar Ball diambil langsung dari Data Bongkar Ball untuk pegawai non-role bongkar_ball yang terlibat
  const extraBongkarBallLogs = empSortirLogs.filter((l) => l.processType === 'bongkar_ball');
  if (
    !emp.roles.includes('bongkar_ball') &&
    !excludedRoles.includes('bongkar_ball') &&
    extraBongkarBallLogs.length > 0
  ) {
    const fallbackBongkarCfg =
      emp.incentiveConfigs?.bongkar_ball || roleConfigs?.bongkar_ball?.incentiveConfig;
    if (fallbackBongkarCfg && fallbackBongkarCfg.type !== 'none') {
      if (
        fallbackBongkarCfg.type === 'per_bongkar_ball_input' ||
        fallbackBongkarCfg.type === 'per_ball_pcs'
      ) {
        const amount = extraBongkarBallLogs.length * (fallbackBongkarCfg.rate || 0);
        if (amount > 0 || extraBongkarBallLogs.length > 0) {
          lines.push({
            role: 'bongkar_ball',
            desc: `${extraBongkarBallLogs.length} input bongkar ball x ${formatRupiah(fallbackBongkarCfg.rate)} (Masuk HPP)`,
            amount,
            isHppIncentive: true,
          });
        }
      } else if (fallbackBongkarCfg.type === 'fixed_amount') {
        lines.push({
          role: 'bongkar_ball',
          desc: `Insentif Tetap ${roleLabels.bongkar_ball || 'Bongkar Ball'} (Masuk HPP)`,
          amount: fallbackBongkarCfg.rate || 0,
          isHppIncentive: true,
        });
      }
    }
  }

  // Bonus Rangkap Role
  let multiRoleBonus = 0;
  let multiRoleBonusDesc = '';
  if (emp.roles.length > 1 && emp.multiRoleSalesRule?.active) {
    const rule = emp.multiRoleSalesRule;
    const evaluatedPackages = empTotalPackages > 0 ? empTotalPackages : totalStorePackages;
    const evaluatedPcs = empTotalPcs > 0 ? empTotalPcs : totalStorePcs;

    if (evaluatedPackages >= (rule.thresholdPackages || 0)) {
      if (rule.benefitType === 'bonus_per_package') {
        multiRoleBonus = evaluatedPackages * (rule.benefitValue || 0);
        multiRoleBonusDesc = `Bonus Rangkap Role (${evaluatedPackages} paket x ${formatRupiah(rule.benefitValue)})`;
      } else if (rule.benefitType === 'bonus_per_pcs') {
        multiRoleBonus = evaluatedPcs * (rule.benefitValue || 0);
        multiRoleBonusDesc = `Bonus Rangkap Role (${evaluatedPcs} pcs x ${formatRupiah(rule.benefitValue)})`;
      } else if (rule.benefitType === 'hourly_rate_override') {
        multiRoleBonus = empHoursWorked * (rule.benefitValue || 0);
        multiRoleBonusDesc = `Kenaikan Gaji Pokok Rangkap Role (${empHoursWorked} jam x ${formatRupiah(rule.benefitValue)})`;
      } else {
        multiRoleBonus = rule.benefitValue || 0;
        multiRoleBonusDesc = `Bonus Tetap Rangkap Role (Tembus ${rule.thresholdPackages} paket)`;
      }
    }
  }

  return {
    lines,
    empTotalPackages,
    empTotalPcs,
    multiRoleBonus,
    multiRoleBonusDesc,
  };
}

/**
 * Menghitung seluruh insentif periode dengan aturan:
 * Seluruh insentif yang berasal dari peran/akun Training otomatis masuk ke gaji Trainer (pendamping),
 * bukan ke calon pegawai / akun training.
 */
export function evaluateStoreIncentivesForPeriod(
  allEmployees: Employee[],
  periodAttendance: AttendanceRecord[],
  periodSales: SalesRecord[],
  periodSteamSortirLogs: SteamSortirRecord[],
  options?: {
    requireActivityForFixedAndStoreBonus?: boolean;
    roleConfigs?: Partial<Record<UserRole, RoleSalaryIncentiveConfig>>;
  }
): Map<string, EmployeePeriodIncentiveResult> {
  const requireFixedActivity = Boolean(options?.requireActivityForFixedAndStoreBonus);
  const resultMap = new Map<string, EmployeePeriodIncentiveResult>();

  allEmployees.forEach((emp) => {
    resultMap.set(emp.id, {
      totalIncentives: 0,
      operationalIncentives: 0,
      hppSortirSteamIncentives: 0,
      multiRoleBonus: 0,
      multiRoleBonusDesc: '',
      incentiveBreakdowns: [],
      empTotalPackages: 0,
      empTotalPcs: 0,
      transferredOutToTrainer: false,
      transferredTrainerNames: [],
      primaryTrainerEmployeeIds: [],
    });
  });

  const totalStorePackages = periodSales.reduce((acc, s) => acc + (s.packagesSold || 0), 0);
  const totalStorePcs = periodSales.reduce((acc, s) => acc + (s.pcsSold || 0), 0);

  const creditToEmployee = (
    targetEmpId: string,
    line: StoreIncentiveBreakdownLine,
    asMultiRole = false
  ) => {
    const entry = resultMap.get(targetEmpId);
    if (!entry) return;
    if (asMultiRole) {
      entry.multiRoleBonus += line.amount;
      entry.multiRoleBonusDesc = entry.multiRoleBonusDesc
        ? `${entry.multiRoleBonusDesc} • ${line.desc}`
        : line.desc;
      entry.incentiveBreakdowns.push(line);
      return;
    }
    entry.incentiveBreakdowns.push(line);
    entry.totalIncentives += line.amount;
    if (line.isHppIncentive) {
      entry.hppSortirSteamIncentives += line.amount;
    } else {
      entry.operationalIncentives += line.amount;
    }
  };

  allEmployees.forEach((emp) => {
    const empNameLower = (emp.name || '').trim().toLowerCase();
    const empAttendance = periodAttendance.filter(
      (a) =>
        a.employeeId === emp.id ||
        (a.employeeName || '').trim().toLowerCase() === empNameLower
    );

    const empHoursWorked = empAttendance.reduce(
      (sum, a) => sum + (a.salaryType === 'hourly' ? a.hoursWorked || 0 : 0),
      0
    );

    const empSales = periodSales.filter((s) => isSaleMatchedToEmployee(s, emp));
    const empSortirLogs = periodSteamSortirLogs.filter(
      (l) =>
        l.employeeIds?.includes(emp.id) ||
        (empNameLower.length > 0 &&
          l.employeeNames?.some((en) => en.trim().toLowerCase() === empNameLower))
    );

    const hasAnyActivity =
      empAttendance.length > 0 || empSales.length > 0 || empSortirLogs.length > 0;

    const empTrainingAttendance = empAttendance.filter(
      (a) =>
        (a.role || '').toLowerCase().includes('training') ||
        a.rolesExecuted?.includes('training') ||
        Boolean((a.trainingTrainerName || '').trim()) ||
        Boolean((a.trainingTrainerId || '').trim()) ||
        extractAttendanceTrainees(a).length > 0
    );

    const isTrainingAccount = emp.roles.includes('training');

    // Bangun peta trainer per tanggal & akumulasi sesi periode untuk akun/sesi training ini
    const trainersByDate = new Map<string, TrainerBucket[]>();
    const periodTrainerMap = new Map<string, TrainerBucket>();

    empTrainingAttendance.forEach((att) => {
      const tEmp = findTrainerEmployeeForTraining(
        allEmployees,
        emp,
        att.trainingTrainerId,
        att.trainingTrainerName
      );
      const tName = (tEmp?.name || att.trainingTrainerName || '').trim();
      const isExt = Boolean(
        (att.trainingTrainerId && att.trainingTrainerId !== emp.id) ||
          (tName && tName.toLowerCase() !== empNameLower)
      );
      if (!isExt) return;

      const trainees = extractAttendanceTrainees(att);
      const sessionQty = Math.max(1, trainees.length);
      const key = tEmp ? `id:${tEmp.id}` : `name:${tName.toLowerCase()}`;

      const existingPeriod = periodTrainerMap.get(key) || {
        trainerEmp: tEmp,
        trainerName: tName || tEmp?.name || 'Trainer',
        key,
        weight: 0,
        trainees: [],
      };
      existingPeriod.weight += sessionQty;
      trainees.forEach((tn) => {
        if (!existingPeriod.trainees.includes(tn)) existingPeriod.trainees.push(tn);
      });
      periodTrainerMap.set(key, existingPeriod);

      const dKey = (att.date || '').slice(0, 10);
      if (dKey) {
        const list = trainersByDate.get(dKey) || [];
        const existingDateBucket = list.find((b) => b.key === key);
        if (existingDateBucket) {
          existingDateBucket.weight += sessionQty;
          trainees.forEach((tn) => {
            if (!existingDateBucket.trainees.includes(tn)) existingDateBucket.trainees.push(tn);
          });
        } else {
          list.push({
            trainerEmp: tEmp,
            trainerName: tName || tEmp?.name || 'Trainer',
            key,
            weight: sessionQty,
            trainees: [...trainees],
          });
        }
        trainersByDate.set(dKey, list);
      }
    });

    const defaultTrainerEmp = findTrainerEmployeeForTraining(
      allEmployees,
      emp,
      emp.trainingTrainerId,
      emp.trainingTrainerName
    );
    const defaultTrainerName = (defaultTrainerEmp?.name || emp.trainingTrainerName || '').trim();
    const hasDefaultExternalTrainer = Boolean(
      (emp.trainingTrainerId && emp.trainingTrainerId !== emp.id) ||
        (defaultTrainerName && defaultTrainerName.toLowerCase() !== empNameLower)
    );

    // Bangun peta mentor yang diset langsung di Data Penjualan untuk penjualan milik akun training ini
    const saleMentorBucketBySaleId = new Map<string, TrainerBucket>();
    empSales.forEach((s) => {
      const hasPerHostMentor = Boolean(s.trainingMentorsByHost?.[emp.id]);
      if (!isTrainingAccount && !hasPerHostMentor) return;
      const resolved = resolveSaleTrainingMentor(s, emp, allEmployees);
      if (!resolved.hasExplicitMentor || !resolved.isExternal) return;

      const tName = resolved.trainerName || resolved.trainerEmp?.name || 'Mentor';
      const key = resolved.trainerEmp
        ? `id:${resolved.trainerEmp.id}`
        : `name:${tName.toLowerCase()}`;

      const existingPeriod = periodTrainerMap.get(key) || {
        trainerEmp: resolved.trainerEmp,
        trainerName: tName,
        key,
        weight: 0,
        trainees: [],
      };
      existingPeriod.weight += 1;
      periodTrainerMap.set(key, existingPeriod);

      saleMentorBucketBySaleId.set(s.id, {
        trainerEmp: resolved.trainerEmp,
        trainerName: tName,
        key,
        weight: 1,
        trainees: existingPeriod.trainees,
      });
    });

    const hasSaleLevelMentor = saleMentorBucketBySaleId.size > 0;

    const periodTrainerBuckets: TrainerBucket[] =
      periodTrainerMap.size > 0
        ? Array.from(periodTrainerMap.values())
        : hasDefaultExternalTrainer
        ? [
            {
              trainerEmp: defaultTrainerEmp,
              trainerName: defaultTrainerName || defaultTrainerEmp?.name || 'Trainer',
              key: defaultTrainerEmp
                ? `id:${defaultTrainerEmp.id}`
                : `name:${defaultTrainerName.toLowerCase()}`,
              weight: 1,
              trainees: emp.trainingTraineeNames?.filter(Boolean) || (emp.trainingTraineeName ? [emp.trainingTraineeName] : []),
            },
          ]
        : [];

    const hasExternalTrainer = periodTrainerBuckets.length > 0;
    const getBucketsForDate = (dateStr?: string): TrainerBucket[] => {
      const dKey = (dateStr || '').slice(0, 10);
      const dateBuckets = dKey ? trainersByDate.get(dKey) : undefined;
      if (dateBuckets && dateBuckets.length > 0) return dateBuckets;
      return periodTrainerBuckets;
    };

    const getBucketsForSale = (s: SalesRecord): TrainerBucket[] => {
      const explicitSaleBucket = saleMentorBucketBySaleId.get(s.id);
      if (explicitSaleBucket) return [explicitSaleBucket];
      return getBucketsForDate(s.date);
    };

    const empResult = resultMap.get(emp.id)!;
    if ((isTrainingAccount || hasSaleLevelMentor) && hasExternalTrainer) {
      empResult.transferredOutToTrainer = true;
      empResult.transferredTrainerNames = Array.from(
        new Set(periodTrainerBuckets.map((b) => b.trainerName).filter(Boolean))
      );
      empResult.primaryTrainerEmployeeIds = Array.from(
        new Set(periodTrainerBuckets.map((b) => b.trainerEmp?.id).filter(Boolean) as string[])
      );
    }

    // ------------------------------------------------------------------
    // 1. EVALUASI INSENTIF KHUSUS ROLE 'training' -> MASUK KE TRAINER / MENTOR
    // ------------------------------------------------------------------
    const empTrainingCfg: IncentiveConfig | undefined = emp.incentiveConfigs?.training;
    const hasActiveTrainingCfgOnEmp = Boolean(
      empTrainingCfg && empTrainingCfg.type !== 'none' && (empTrainingCfg.rate || 0) > 0
    );
    let handledSalesViaTrainingCfg = false;
    const trainerIdsHandledByOwnTrainingCfg = new Set<string>();

    if ((isTrainingAccount || hasSaleLevelMentor) && hasActiveTrainingCfgOnEmp && empTrainingCfg) {
      const rate = empTrainingCfg.rate || 0;
      const tType = empTrainingCfg.type;

      if (tType === 'per_training_session') {
        empTrainingAttendance.forEach((att) => {
          const trainees = extractAttendanceTrainees(att);
          const qty = Math.max(1, trainees.length);
          const amt = Math.round(qty * rate);
          if (amt <= 0) return;

          const tEmp = findTrainerEmployeeForTraining(
            allEmployees,
            emp,
            att.trainingTrainerId,
            att.trainingTrainerName
          ) || defaultTrainerEmp;
          const traineeLabel = trainees.length > 0 ? trainees.join(', ') : emp.name;

          if (tEmp) {
            creditToEmployee(tEmp.id, {
              role: 'trainer',
              desc: `🎓 Pendampingan Training (${traineeLabel} via ${emp.name} • ${qty} sesi x ${formatRupiah(rate)})`,
              amount: amt,
              isHppIncentive: false,
            });
          }
        });
      } else if (tType === 'per_pcs_sold' || tType === 'per_package_sold') {
        handledSalesViaTrainingCfg = true;
        empSales.forEach((s) => {
          const isHost = isSaleHostMatchedToEmployee(s, emp);
          const shareCount = isHost ? resolveSaleHostCount(s, allEmployees) : 1;
          const units =
            tType === 'per_pcs_sold'
              ? (s.pcsSold || 0) / shareCount
              : (s.packagesSold || 0) / shareCount;
          const amt = Math.round(units * rate);
          if (amt <= 0) return;

          const buckets = getBucketsForSale(s);
          const totalW = buckets.reduce((sum, b) => sum + b.weight, 0) || 1;
          buckets.forEach((b) => {
            const part = Math.round(amt * (b.weight / totalW));
            if (b.trainerEmp && part > 0) {
              const tLabel = b.trainees.length > 0 ? ` (${b.trainees.join(', ')})` : '';
              creditToEmployee(b.trainerEmp.id, {
                role: 'trainer',
                desc: `🎓 Mentor Penjualan Training${tLabel} via ${emp.name}: ${formatDecimalQty(units * (b.weight / totalW))} ${tType === 'per_pcs_sold' ? 'pcs' : 'paket'} x ${formatRupiah(rate)}`,
                amount: part,
                isHppIncentive: false,
              });
            }
          });
        });
      } else if (tType === 'per_bongkar_ball_input') {
        empSortirLogs
          .filter((log) => log.processType === 'bongkar_ball')
          .forEach((log) => {
            const amt = Math.round(rate);
            if (amt <= 0) return;

            const buckets = getBucketsForDate(log.date);
            const totalW = buckets.reduce((sum, b) => sum + b.weight, 0) || 1;
            buckets.forEach((b) => {
              const part = Math.round(amt * (b.weight / totalW));
              if (b.trainerEmp && part > 0) {
                const tLabel = b.trainees.length > 0 ? ` (${b.trainees.join(', ')})` : '';
                creditToEmployee(b.trainerEmp.id, {
                  role: 'trainer',
                  desc: `🎓 Trainer Bongkar Ball Training${tLabel} via ${emp.name}: 1 input bongkar ball x ${formatRupiah(rate)} (Masuk HPP)`,
                  amount: part,
                  isHppIncentive: true,
                });
              }
            });
          });
      } else if (tType === 'per_ball_pcs') {
        empSortirLogs.forEach((log) => {
          const isBongkarBall = log.processType === 'bongkar_ball';
          const pcsLayak =
            log.pcsLayakJual !== undefined
              ? log.pcsLayakJual
              : Math.max(0, (log.pcsTotal || 0) - (log.pcsReject || 0));
          const amt = isBongkarBall ? Math.round(rate) : Math.round(pcsLayak * rate);
          if (amt <= 0) return;

          const buckets = getBucketsForDate(log.date);
          const totalW = buckets.reduce((sum, b) => sum + b.weight, 0) || 1;
          buckets.forEach((b) => {
            const part = Math.round(amt * (b.weight / totalW));
            if (b.trainerEmp && part > 0) {
              const tLabel = b.trainees.length > 0 ? ` (${b.trainees.join(', ')})` : '';
              creditToEmployee(b.trainerEmp.id, {
                role: 'trainer',
                desc: isBongkarBall
                  ? `🎓 Trainer Bongkar Ball Training${tLabel} via ${emp.name}: 1 input bongkar ball x ${formatRupiah(rate)} (Masuk HPP)`
                  : `🎓 Trainer Sortir/Steam Training${tLabel} via ${emp.name}: ${Math.round(pcsLayak * (b.weight / totalW))} pcs x ${formatRupiah(rate)} (Masuk HPP)`,
                amount: part,
                isHppIncentive: true,
              });
            }
          });
        });
      } else if (tType === 'fixed_amount') {
        handledSalesViaTrainingCfg = true;
        if (!requireFixedActivity || hasAnyActivity) {
          const totalW = periodTrainerBuckets.reduce((sum, b) => sum + b.weight, 0) || 1;
          periodTrainerBuckets.forEach((b) => {
            const part = Math.round(rate * (b.weight / totalW));
            if (b.trainerEmp && part > 0) {
              const tLabel = b.trainees.length > 0 ? ` (${b.trainees.join(', ')})` : '';
              creditToEmployee(b.trainerEmp.id, {
                role: 'trainer',
                desc: `🎓 Insentif Tetap Trainer Training${tLabel} via ${emp.name}`,
                amount: part,
                isHppIncentive: false,
              });
            }
          });
        }
      }
    } else if (empTrainingAttendance.length > 0) {
      // Fallback: apabila akun training tidak mengatur insentif role 'training',
      // cek apakah trainer memiliki tarif insentif role 'training' di profil trainer sendiri
      const fixedAwardedTrainers = new Set<string>();
      empTrainingAttendance.forEach((att) => {
        const tEmp = findTrainerEmployeeForTraining(
          allEmployees,
          emp,
          att.trainingTrainerId,
          att.trainingTrainerName
        );
        if (!tEmp) return;
        const trainerCfg = tEmp.incentiveConfigs?.training;
        if (!trainerCfg || trainerCfg.type === 'none' || (trainerCfg.rate || 0) <= 0) return;

        const trainees = extractAttendanceTrainees(att);
        const traineeLabel = trainees.length > 0 ? trainees.join(', ') : emp.name;

        if (trainerCfg.type === 'per_training_session') {
          const qty = Math.max(1, trainees.length);
          const amt = Math.round(qty * (trainerCfg.rate || 0));
          if (amt > 0) {
            creditToEmployee(tEmp.id, {
              role: 'trainer',
              desc: `🎓 Pendampingan Training (${traineeLabel} via ${emp.name} • ${qty} sesi x ${formatRupiah(trainerCfg.rate)})`,
              amount: amt,
              isHppIncentive: false,
            });
          }
        } else if (trainerCfg.type === 'fixed_amount' && !fixedAwardedTrainers.has(tEmp.id)) {
          fixedAwardedTrainers.add(tEmp.id);
          trainerIdsHandledByOwnTrainingCfg.add(tEmp.id);
          creditToEmployee(tEmp.id, {
            role: 'trainer',
            desc: `🎓 Insentif Tetap Trainer Training (${traineeLabel} via ${emp.name})`,
            amount: trainerCfg.rate || 0,
            isHppIncentive: false,
          });
        }
      });
    }

    // ------------------------------------------------------------------
    // 2. EVALUASI ROLE LAIN (Host / Admin / Sortir / Steam / Bongkar Ball / Multi-Role)
    //    Jika akun ini adalah akun Training & ada Trainer/Mentor, insentifnya masuk ke Trainer/Mentor!
    // ------------------------------------------------------------------
    if ((isTrainingAccount || hasSaleLevelMentor) && hasExternalTrainer) {
      const empHasOwnHostInc =
        emp.roles.includes('host') &&
        Boolean(
          emp.incentiveConfigs?.host &&
            (emp.incentiveConfigs.host.type !== 'none' || emp.incentiveConfigs.host.hasSeparateBundlingSatuan)
        );
      const empHasOwnAdminInc =
        emp.roles.includes('admin_toko') &&
        Boolean(emp.incentiveConfigs?.admin_toko && emp.incentiveConfigs.admin_toko.type !== 'none');

      // Jika hanya 1 trainer/mentor di periode ini dan tidak ada konflik mentor per penjualan, hitung penuh agar tier rule akurat
      const allSalesUseOnlyTrainer =
        periodTrainerBuckets.length === 1 &&
        empSales.every((s) => {
          const sb = getBucketsForSale(s)[0];
          return !sb || sb.key === periodTrainerBuckets[0].key;
        });

      if (periodTrainerBuckets.length === 1 && allSalesUseOnlyTrainer) {
        const onlyTrainer = periodTrainerBuckets[0];
        const sliced = computeEmployeeSingleSliceRoleIncentives(
          emp,
          empSales,
          empSortirLogs,
          totalStorePackages,
          totalStorePcs,
          empHoursWorked,
          hasAnyActivity,
          requireFixedActivity,
          ['training'],
          allEmployees,
          empAttendance,
          options?.roleConfigs
        );
        empResult.empTotalPackages += sliced.empTotalPackages;
        empResult.empTotalPcs += sliced.empTotalPcs;

        if (onlyTrainer.trainerEmp) {
          const tLabel = onlyTrainer.trainees.length > 0 ? ` (${onlyTrainer.trainees.join(', ')})` : '';
          sliced.lines.forEach((line) => {
            if (line.amount <= 0) return;
            creditToEmployee(onlyTrainer.trainerEmp!.id, {
              role: 'trainer',
              desc: `🎓 Mentor [${roleLabels[line.role] || line.role}]${tLabel} via ${emp.name}: ${line.desc}`,
              amount: line.amount,
              isHppIncentive: line.isHppIncentive,
            });
          });
          if (sliced.multiRoleBonus > 0) {
            creditToEmployee(
              onlyTrainer.trainerEmp.id,
              {
                role: 'trainer',
                desc: `🎓 Mentor${tLabel} via ${emp.name}: ${sliced.multiRoleBonusDesc}`,
                amount: sliced.multiRoleBonus,
                isHppIncentive: false,
              },
              true
            );
          }
        }
      } else {
        // Multi-mentor / multi-trainer pada periode yang sama -> distribusikan penjualan & sortir per penjualan/tanggal ke masing-masing mentor
        const salesByTrainerKey = new Map<string, { bucket: TrainerBucket; sales: SalesRecord[] }>();
        const logsByTrainerKey = new Map<string, { bucket: TrainerBucket; logs: SteamSortirRecord[] }>();

        empSales.forEach((s) => {
          const buckets = getBucketsForSale(s);
          const primary = buckets[0];
          if (!primary) return;
          const cur = salesByTrainerKey.get(primary.key) || { bucket: primary, sales: [] };
          cur.sales.push(s);
          salesByTrainerKey.set(primary.key, cur);
        });

        empSortirLogs.forEach((l) => {
          const buckets = getBucketsForDate(l.date);
          const primary = buckets[0];
          if (!primary) return;
          const cur = logsByTrainerKey.get(primary.key) || { bucket: primary, logs: [] };
          cur.logs.push(l);
          logsByTrainerKey.set(primary.key, cur);
        });

        const totalW = periodTrainerBuckets.reduce((sum, b) => sum + b.weight, 0) || 1;
        periodTrainerBuckets.forEach((b) => {
          const tSales = salesByTrainerKey.get(b.key)?.sales || [];
          const tLogs = logsByTrainerKey.get(b.key)?.logs || [];
          const sliced = computeEmployeeSingleSliceRoleIncentives(
            emp,
            tSales,
            tLogs,
            totalStorePackages,
            totalStorePcs,
            Math.round((empHoursWorked * b.weight / totalW) * 100) / 100,
            hasAnyActivity,
            requireFixedActivity,
            ['training'],
            allEmployees,
            empAttendance,
            options?.roleConfigs
          );
          empResult.empTotalPackages += sliced.empTotalPackages;
          empResult.empTotalPcs += sliced.empTotalPcs;

          if (b.trainerEmp) {
            const tLabel = b.trainees.length > 0 ? ` (${b.trainees.join(', ')})` : '';
            sliced.lines.forEach((line) => {
              if (line.amount <= 0) return;
              creditToEmployee(b.trainerEmp!.id, {
                role: 'trainer',
                desc: `🎓 Mentor [${roleLabels[line.role] || line.role}]${tLabel} via ${emp.name}: ${line.desc}`,
                amount: line.amount,
                isHppIncentive: line.isHppIncentive,
              });
            });
            if (sliced.multiRoleBonus > 0) {
              creditToEmployee(
                b.trainerEmp.id,
                {
                  role: 'trainer',
                  desc: `🎓 Mentor${tLabel} via ${emp.name}: ${sliced.multiRoleBonusDesc}`,
                  amount: sliced.multiRoleBonus,
                  isHppIncentive: false,
                },
                true
              );
            }
          }
        });
      }

      // ------------------------------------------------------------------
      // 3. FALLBACK INSENTIF PENJUALAN TRAINING -> MENTOR
      //    Bila akun training tidak memiliki tarif penjualan pada role 'training' maupun 'host'/'admin_toko',
      //    gunakan tarif penjualan milik Mentor (training per_pcs/per_package -> host/admin_toko mentor)
      //    agar mentor tetap mendapatkan insentif dari penjualan yang dilakukan role training.
      // ------------------------------------------------------------------
      if (!handledSalesViaTrainingCfg && empSales.length > 0) {
        const mentorSalesGroups = new Map<string, { bucket: TrainerBucket; sales: SalesRecord[] }>();
        empSales.forEach((s) => {
          const primary = getBucketsForSale(s)[0];
          if (!primary || !primary.trainerEmp) return;
          if (trainerIdsHandledByOwnTrainingCfg.has(primary.trainerEmp.id)) return;
          const cur = mentorSalesGroups.get(primary.key) || { bucket: primary, sales: [] };
          cur.sales.push(s);
          mentorSalesGroups.set(primary.key, cur);
        });

        mentorSalesGroups.forEach(({ bucket, sales: groupSales }) => {
          const mentorEmp = bucket.trainerEmp;
          if (!mentorEmp) return;
          const tLabel = bucket.trainees.length > 0 ? ` (${bucket.trainees.join(', ')})` : '';

          const hostGroupSales = !empHasOwnHostInc
            ? groupSales.filter((s) => isSaleHostMatchedToEmployee(s, emp))
            : [];
          const adminOnlyGroupSales = !empHasOwnAdminInc
            ? groupSales.filter(
                (s) => isSaleAdminMatchedToEmployee(s, emp) && !isSaleHostMatchedToEmployee(s, emp)
              )
            : [];

          if (hostGroupSales.length > 0) {
            const mTrainingCfg = mentorEmp.incentiveConfigs?.training;
            if (
              mTrainingCfg &&
              (mTrainingCfg.type === 'per_pcs_sold' || mTrainingCfg.type === 'per_package_sold') &&
              (mTrainingCfg.rate || 0) > 0
            ) {
              const rate = mTrainingCfg.rate || 0;
              hostGroupSales.forEach((s) => {
                const shareCount = resolveSaleHostCount(s, allEmployees);
                const units =
                  mTrainingCfg.type === 'per_pcs_sold'
                    ? (s.pcsSold || 0) / shareCount
                    : (s.packagesSold || 0) / shareCount;
                const amt = Math.round(units * rate);
                if (amt > 0) {
                  creditToEmployee(mentorEmp.id, {
                    role: 'trainer',
                    desc: `🎓 Mentor Penjualan Training${tLabel} via ${emp.name}: ${formatDecimalQty(units)} ${mTrainingCfg.type === 'per_pcs_sold' ? 'pcs' : 'paket'} x ${formatRupiah(rate)}`,
                    amount: amt,
                    isHppIncentive: false,
                  });
                }
              });
            } else {
              const mHostCfg = mentorEmp.incentiveConfigs?.host;
              if (mHostCfg && (mHostCfg.type !== 'none' || mHostCfg.hasSeparateBundlingSatuan)) {
                const proxyTraineeHost: Employee = {
                  ...emp,
                  incentiveConfigs: {
                    ...(emp.incentiveConfigs || {}),
                    host: mHostCfg,
                  },
                };
                const hostCalc = calculateHostPeriodIncentives(
                  hostGroupSales,
                  proxyTraineeHost,
                  allEmployees,
                  mHostCfg
                );
                hostCalc.breakdown.forEach((bLine) => {
                  if (bLine.amount <= 0) return;
                  creditToEmployee(mentorEmp.id, {
                    role: 'trainer',
                    desc: `🎓 Mentor Penjualan Training${tLabel} via ${emp.name}: ${bLine.desc}`,
                    amount: bLine.amount,
                    isHppIncentive: false,
                  });
                });
              }
            }
          }

          if (adminOnlyGroupSales.length > 0) {
            const mAdminCfg = mentorEmp.incentiveConfigs?.admin_toko;
            if (mAdminCfg && mAdminCfg.type !== 'none' && (mAdminCfg.rate || 0) > 0) {
              const adminPkgs = adminOnlyGroupSales.reduce((acc, s) => acc + (s.packagesSold || 0), 0);
              const adminPcs = adminOnlyGroupSales.reduce((acc, s) => acc + (s.pcsSold || 0), 0);
              if (mAdminCfg.type === 'per_package_sold' && adminPkgs > 0) {
                const amt = Math.round(adminPkgs * (mAdminCfg.rate || 0));
                if (amt > 0) {
                  creditToEmployee(mentorEmp.id, {
                    role: 'trainer',
                    desc: `🎓 Mentor Admin Training${tLabel} via ${emp.name}: ${adminPkgs} paket x ${formatRupiah(mAdminCfg.rate)}`,
                    amount: amt,
                    isHppIncentive: false,
                  });
                }
              } else if (mAdminCfg.type === 'per_pcs_sold' && adminPcs > 0) {
                const amt = Math.round(adminPcs * (mAdminCfg.rate || 0));
                if (amt > 0) {
                  creditToEmployee(mentorEmp.id, {
                    role: 'trainer',
                    desc: `🎓 Mentor Admin Training${tLabel} via ${emp.name}: ${adminPcs} pcs x ${formatRupiah(mAdminCfg.rate)}`,
                    amount: amt,
                    isHppIncentive: false,
                  });
                }
              }
            }
          }
        });
      }

      // Pastikan akun training / calon pegawai TIDAK menerima insentif sendiri
      return;
    }

    // Pegawai non-training (atau akun training tanpa trainer): hitung insentif normalnya sendiri
    // Catatan: role 'training' tetap tidak dikreditkan ke calon pegawai jika itu bukan penugasan mandiri
    const sliced = computeEmployeeSingleSliceRoleIncentives(
      emp,
      empSales,
      empSortirLogs,
      totalStorePackages,
      totalStorePcs,
      empHoursWorked,
      hasAnyActivity,
      requireFixedActivity,
      ['training'],
      allEmployees,
      empAttendance,
      options?.roleConfigs
    );

    empResult.empTotalPackages += sliced.empTotalPackages;
    empResult.empTotalPcs += sliced.empTotalPcs;

    sliced.lines.forEach((line) => {
      creditToEmployee(emp.id, line);
    });
    if (sliced.multiRoleBonus > 0) {
      creditToEmployee(
        emp.id,
        {
          role: 'multi_role',
          desc: sliced.multiRoleBonusDesc,
          amount: sliced.multiRoleBonus,
          isHppIncentive: false,
        },
        true
      );
    }
  });

  return resultMap;
}

