import {
  AttendanceRecord,
  Employee,
  ReturnRecord,
  SalesRecord,
  SteamSortirRecord,
  StoreAccount,
} from '../types';
import { getTodayString } from './formatters';
import { isSaleAdminMatchedToEmployee, resolveSaleHostCount } from './incentiveCalculator';
import {
  getInvalidAttendanceIdsForSalary,
  getUnverifiedAttendanceIdsForSalary,
} from './attendanceAudit';

export type PerformanceGrade = 'A+' | 'A' | 'B' | 'C' | 'D';

export interface PerformanceTargets {
  hostHoursPerMonth: number; // 130 jam (Nilai B)
  hostPcsPerMonth: number; // 1300 pcs (Nilai B)
  hostOmzetPerMonth: number; // 65.000 (Nilai B)
  adminMaxReturnPct: number; // 10% (Nilai B)
  adminHoursPerMonth: number; // 130 jam (Nilai B)
  steamPcsPerMonth: number; // 2800 pcs (Nilai B)
  ukurPcsPerMonth: number; // 2800 pcs (Nilai B)
  steamDaysPerMonth: number; // 11 hari (Nilai B)
}

export const DEFAULT_PERFORMANCE_TARGETS: PerformanceTargets = {
  hostHoursPerMonth: 130,
  hostPcsPerMonth: 1300,
  hostOmzetPerMonth: 65000,
  adminMaxReturnPct: 10,
  adminHoursPerMonth: 130,
  steamPcsPerMonth: 2800,
  ukurPcsPerMonth: 2800,
  steamDaysPerMonth: 11,
};

export interface KpiMetricResult {
  key: string;
  label: string;
  unit: string;
  direction: 'higher_better' | 'lower_better';
  rawActual: number;
  monthlyActual: number;
  targetBMonthly: number;
  proratedTargetB: number;
  score: number;
  grade: PerformanceGrade;
  note?: string;
}

export interface RoleIndexResult {
  role: 'host' | 'admin_toko' | 'steam' | 'other';
  roleLabel: string;
  score: number;
  grade: PerformanceGrade;
  metrics: KpiMetricResult[];
}

export interface EmployeePerformanceResult {
  emp: Employee;
  registeredDate: string;
  effectiveStartDate: string;
  daysActive: number;
  monthsActive: number;
  isPartialMonth: boolean;
  roleIndices: RoleIndexResult[];
  overallScore: number;
  overallGrade: PerformanceGrade;
  totalShifts: number;
  totalHours: number;
  totalDays: number;
  totalPcs: number;
  totalOmzet: number;
  totalPackages: number;
  hostLiveHours: number;
  salesPerHour: number;
  steamPcs: number;
  ukurPcs: number;
  returnRatePct: number;
  isHost: boolean;
  isAdmin: boolean;
  isSteam: boolean;
}

export interface OverallStorePerformanceResult {
  overallScore: number;
  overallGrade: PerformanceGrade;
  hostAvgScore: number | null;
  adminAvgScore: number | null;
  steamAvgScore: number | null;
  hostCount: number;
  adminCount: number;
  steamCount: number;
  totalEvaluated: number;
  gradeCounts: Record<PerformanceGrade, number>;
  employees: EmployeePerformanceResult[];
}

const TARGETS_STORAGE_PREFIX = 'seller_profit_perf_targets_';

export function loadPerformanceTargets(storeId: string): PerformanceTargets {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_PERFORMANCE_TARGETS };
    }
    const raw = window.localStorage.getItem(`${TARGETS_STORAGE_PREFIX}${storeId}`);
    if (!raw) return { ...DEFAULT_PERFORMANCE_TARGETS };
    const parsed = JSON.parse(raw);
    return {
      hostHoursPerMonth: Number(parsed.hostHoursPerMonth) > 0 ? Number(parsed.hostHoursPerMonth) : DEFAULT_PERFORMANCE_TARGETS.hostHoursPerMonth,
      hostPcsPerMonth: Number(parsed.hostPcsPerMonth) > 0 ? Number(parsed.hostPcsPerMonth) : DEFAULT_PERFORMANCE_TARGETS.hostPcsPerMonth,
      hostOmzetPerMonth: Number(parsed.hostOmzetPerMonth) > 0 ? Number(parsed.hostOmzetPerMonth) : DEFAULT_PERFORMANCE_TARGETS.hostOmzetPerMonth,
      adminMaxReturnPct: Number(parsed.adminMaxReturnPct) > 0 ? Number(parsed.adminMaxReturnPct) : DEFAULT_PERFORMANCE_TARGETS.adminMaxReturnPct,
      adminHoursPerMonth: Number(parsed.adminHoursPerMonth) > 0 ? Number(parsed.adminHoursPerMonth) : DEFAULT_PERFORMANCE_TARGETS.adminHoursPerMonth,
      steamPcsPerMonth: Number(parsed.steamPcsPerMonth) > 0 ? Number(parsed.steamPcsPerMonth) : DEFAULT_PERFORMANCE_TARGETS.steamPcsPerMonth,
      ukurPcsPerMonth: Number(parsed.ukurPcsPerMonth) > 0 ? Number(parsed.ukurPcsPerMonth) : DEFAULT_PERFORMANCE_TARGETS.ukurPcsPerMonth,
      steamDaysPerMonth: Number(parsed.steamDaysPerMonth) > 0 ? Number(parsed.steamDaysPerMonth) : DEFAULT_PERFORMANCE_TARGETS.steamDaysPerMonth,
    };
  } catch {
    return { ...DEFAULT_PERFORMANCE_TARGETS };
  }
}

export function savePerformanceTargets(storeId: string, targets: PerformanceTargets): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(`${TARGETS_STORAGE_PREFIX}${storeId}`, JSON.stringify(targets));
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Konversi skor (0-100) ke Grade standar A+, A, B, C, D.
 * - A+ : 90 - 100
 * - A  : 80 - 89
 * - B  : 70 - 79 (Nilai standar tepat di target B = 75)
 * - C  : 60 - 69
 * - D  : < 60
 */
export function scoreToGrade(score: number): PerformanceGrade {
  if (score >= 90) return 'A+';
  if (score >= 80) return 'A';
  if (score >= 70) return 'B';
  if (score >= 60) return 'C';
  return 'D';
}

/**
 * Rumus indeks umum untuk metrik "semakin tinggi semakin baik":
 * Ketika capaian == Target B (rasio 1.0), nilai = 75 (tengah rentang B: 70-79).
 * - Rasio >= 1.20 (>= 120% dari B) -> >= 90 (A+)
 * - Rasio 1.07 - 1.19 -> 80 - 89 (A)
 * - Rasio 0.94 - 1.06 -> 70 - 79 (B)
 * - Rasio 0.80 - 0.93 -> 60 - 69 (C)
 * - Rasio < 0.80 -> < 60 (D)
 */
export function calculateHigherBetterIndex(monthlyActual: number, targetB: number): number {
  if (targetB <= 0) return 0;
  if (monthlyActual <= 0) return 0;
  const score = Math.round((monthlyActual / targetB) * 75);
  return Math.max(0, Math.min(100, score));
}

/**
 * Rumus indeks umum untuk metrik "semakin rendah semakin baik" (contoh: Return <= 10% = Nilai B):
 * - Return == 0% -> 100 (A+)
 * - Return <= 4% -> >= 90 (A+)
 * - Return 5% - 8% -> 80 - 88 (A)
 * - Return == 10% (batas B) -> 75 (B)
 * - Return > 10% (misal 11% - 12.5%) -> 60 - 68 (C)
 * - Return > 12.5% -> < 60 (D)
 */
export function calculateLowerBetterIndex(actualPct: number, maxTargetBPct: number): number {
  if (maxTargetBPct <= 0) return 0;
  const pct = Math.max(0, actualPct);
  if (pct <= maxTargetBPct) {
    const score = Math.round(75 + ((maxTargetBPct - pct) / maxTargetBPct) * 25);
    return Math.max(75, Math.min(100, score));
  }
  const score = Math.round((maxTargetBPct / pct) * 75);
  return Math.max(0, Math.min(74, score));
}

function normalizeDateStr(raw?: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const m = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  const parsed = new Date(raw);
  if (!isNaN(parsed.getTime())) {
    const y = parsed.getFullYear();
    const mo = String(parsed.getMonth() + 1).padStart(2, '0');
    const d = String(parsed.getDate()).padStart(2, '0');
    return `${y}-${mo}-${d}`;
  }
  return null;
}

function diffDaysInclusive(startDateStr: string, endDateStr: string): number {
  const s = new Date(`${startDateStr}T00:00:00`);
  const e = new Date(`${endDateStr}T00:00:00`);
  if (isNaN(s.getTime()) || isNaN(e.getTime())) return 1;
  const diff = Math.floor((e.getTime() - s.getTime()) / 86400000) + 1;
  return Math.max(1, diff);
}

export function evaluateStorePerformanceIndex(params: {
  employees: Employee[];
  attendance: AttendanceRecord[];
  sales: SalesRecord[];
  returns: ReturnRecord[];
  steamSortir: SteamSortirRecord[];
  store?: StoreAccount;
  targets?: PerformanceTargets;
  todayStr?: string;
}): OverallStorePerformanceResult {
  const {
    employees,
    attendance,
    sales,
    returns,
    steamSortir,
    store,
    targets = DEFAULT_PERFORMANCE_TARGETS,
  } = params;

  const todayStr = (params.todayStr || getTodayString()).slice(0, 10);
  const storeRegDate = normalizeDateStr(store?.createdAt) || todayStr;
  const invalidAttIds = getInvalidAttendanceIdsForSalary({
    todayStr,
    attendance,
    sales,
    employees,
  });
  const unverifiedAttSets = getUnverifiedAttendanceIdsForSalary({
    attendance,
    steamSortirLogs: steamSortir,
    employees,
  });

  const empResults: EmployeePerformanceResult[] = employees.map((emp) => {
    const empNameLower = (emp.name || '').trim().toLowerCase();
    const empRegDate = normalizeDateStr(emp.createdAt) || storeRegDate || todayStr;

    const rawAtt = attendance.filter(
      (a) =>
        (a.employeeId === emp.id ||
          (empNameLower.length > 0 && (a.employeeName || '').trim().toLowerCase() === empNameLower)) &&
        !invalidAttIds.has(a.id) &&
        !unverifiedAttSets.excludedIds.has(a.id)
    );

    const hostSales = sales.filter(
      (s) =>
        s.hostIds?.includes(emp.id) ||
        (empNameLower.length > 0 &&
          s.hostNames?.some((hn) => (hn || '').trim().toLowerCase() === empNameLower))
    );

    const adminSales = sales.filter((s) => isSaleAdminMatchedToEmployee(s, emp));

    const empSteamSortir = steamSortir.filter(
      (l) =>
        l.employeeIds?.includes(emp.id) ||
        (empNameLower.length > 0 &&
          l.employeeNames?.some((en) => (en || '').trim().toLowerCase() === empNameLower))
    );

    // Cari tanggal paling awal antara tanggal akun didaftarkan vs aktivitas tercatat
    const activityDates: string[] = [];
    rawAtt.forEach((a) => {
      const d = normalizeDateStr(a.date);
      if (d && d <= todayStr) activityDates.push(d);
    });
    hostSales.forEach((s) => {
      const d = normalizeDateStr(s.date);
      if (d && d <= todayStr) activityDates.push(d);
    });
    adminSales.forEach((s) => {
      const d = normalizeDateStr(s.date);
      if (d && d <= todayStr) activityDates.push(d);
    });
    empSteamSortir.forEach((l) => {
      const d = normalizeDateStr(l.date);
      if (d && d <= todayStr) activityDates.push(d);
    });

    let effectiveStartDate = empRegDate <= todayStr ? empRegDate : todayStr;
    if (!normalizeDateStr(emp.createdAt) && activityDates.length > 0) {
      const earliestAct = activityDates.reduce((min, d) => (d < min ? d : min), activityDates[0]);
      if (earliestAct < effectiveStartDate) {
        effectiveStartDate = earliestAct;
      }
    }

    const daysActive = diffDaysInclusive(effectiveStartDate, todayStr);
    const monthsActive = Math.max(1 / 30, daysActive / 30);
    const isPartialMonth = daysActive < 30;

    // Filter catatan pada rentang tanggal efektif s.d. hari ini
    const inPeriod = (dateRaw?: string) => {
      const d = normalizeDateStr(dateRaw);
      if (!d) return false;
      return d >= effectiveStartDate && d <= todayStr;
    };

    const periodAtt = rawAtt.filter((a) => inPeriod(a.date));
    const periodHostSales = hostSales.filter((s) => inPeriod(s.date));
    const periodAdminSales = adminSales.filter((s) => inPeriod(s.date));
    const periodSteamSortir = empSteamSortir.filter((l) => inPeriod(l.date));
    const periodStoreSales = sales.filter((s) => inPeriod(s.date));
    const periodStoreReturns = returns.filter((r) => inPeriod(r.date));

    // Hitung kehadiran (jam & hari)
    const totalShifts = periodAtt.length;
    const totalHours = periodAtt.reduce((sum, a) => {
      if (a.salaryType === 'daily') {
        const h = a.hoursWorked && a.hoursWorked > 1 ? a.hoursWorked : 8;
        return sum + h;
      }
      return sum + (a.hoursWorked || 0);
    }, 0);

    const distinctAttDates = new Set(
      periodAtt.map((a) => normalizeDateStr(a.date)).filter(Boolean) as string[]
    );
    const totalDays = distinctAttDates.size;

    // Hitung penjualan Host (proporsi split jika co-host)
    let totalPcs = 0;
    let totalOmzet = 0;
    let totalPackages = 0;
    let hostLiveHours = 0;

    periodHostSales.forEach((s) => {
      const hostCount = resolveSaleHostCount(s, employees);
      totalPcs += (s.pcsSold || 0) / hostCount;
      totalOmzet += (s.omzet || 0) / hostCount;
      totalPackages += (s.packagesSold || 0) / hostCount;
      hostLiveHours += s.hoursWorked || 0;
    });

    totalPcs = Math.round(totalPcs * 100) / 100;
    totalOmzet = Math.round(totalOmzet);
    totalPackages = Math.round(totalPackages * 100) / 100;
    const salesPerHour = hostLiveHours > 0 ? Math.round(totalOmzet / hostLiveHours) : 0;

    // Hitung Steam & Ukur (Sortir/Pengukuran) pcs
    const steamPcs = periodSteamSortir
      .filter((l) => l.processType === 'steam' || l.processType === 'sortir_dan_steam')
      .reduce((sum, l) => sum + (l.pcsTotal ?? l.totalPcsProcessed ?? l.pcsLayakJual ?? 0), 0);

    const ukurPcs = periodSteamSortir
      .filter((l) => l.processType === 'sortir' || l.processType === 'sortir_dan_steam')
      .reduce((sum, l) => sum + (l.pcsTotal ?? l.totalPcsProcessed ?? l.pcsLayakJual ?? 0), 0);

    // Hitung persentase Return untuk Admin
    const returnSourceSales = periodAdminSales.length > 0 ? periodAdminSales : periodStoreSales;
    const adminSoldPackages = returnSourceSales.reduce((sum, s) => sum + (s.packagesSold || 0), 0);
    const adminSoldOmzet = returnSourceSales.reduce((sum, s) => sum + (s.omzet || 0), 0);
    const totalReturnPackages = periodStoreReturns.reduce((sum, r) => sum + (r.packageCount || 0), 0);
    const totalReturnNominal = periodStoreReturns.reduce((sum, r) => sum + (r.totalAmount || 0), 0);

    let returnRatePct = 0;
    if (periodStoreReturns.length > 0) {
      if (adminSoldPackages > 0) {
        returnRatePct = (totalReturnPackages / adminSoldPackages) * 100;
      } else if (adminSoldOmzet > 0) {
        returnRatePct = (totalReturnNominal / adminSoldOmzet) * 100;
      } else {
        returnRatePct = 100;
      }
    } else if (store?.settings?.returnMechanism === 'estimate') {
      returnRatePct = store.settings.estimateReturnPercentage || 0;
    }
    returnRatePct = Math.round(returnRatePct * 100) / 100;

    // Normalisasi rata-rata bulanan (pro-rata berdasarkan jumlah hari sejak terdaftar)
    const monthlyHours = totalHours / monthsActive;
    const monthlyDays = totalDays / monthsActive;
    const monthlyPcs = totalPcs / monthsActive;
    const monthlyOmzet = totalOmzet / monthsActive;
    const monthlySteamPcs = steamPcs / monthsActive;
    const monthlyUkurPcs = ukurPcs / monthsActive;

    const roleIndices: RoleIndexResult[] = [];
    const roles = emp.roles || [];
    const isHost = roles.includes('host');
    const isAdmin = roles.includes('admin_toko');
    const isSteam = roles.includes('steam') || roles.includes('sortir');

    // 1. HOST
    if (isHost) {
      const mHoursScore = calculateHigherBetterIndex(monthlyHours, targets.hostHoursPerMonth);
      const mPcsScore = calculateHigherBetterIndex(monthlyPcs, targets.hostPcsPerMonth);
      const mOmzetScore = calculateHigherBetterIndex(monthlyOmzet, targets.hostOmzetPerMonth);

      const hostMetrics: KpiMetricResult[] = [
        {
          key: 'host_kehadiran',
          label: 'Kehadiran',
          unit: 'jam',
          direction: 'higher_better',
          rawActual: Math.round(totalHours * 100) / 100,
          monthlyActual: Math.round(monthlyHours * 10) / 10,
          targetBMonthly: targets.hostHoursPerMonth,
          proratedTargetB: Math.round(targets.hostHoursPerMonth * monthsActive * 10) / 10,
          score: mHoursScore,
          grade: scoreToGrade(mHoursScore),
        },
        {
          key: 'host_penjualan',
          label: 'Penjualan',
          unit: 'pcs',
          direction: 'higher_better',
          rawActual: totalPcs,
          monthlyActual: Math.round(monthlyPcs),
          targetBMonthly: targets.hostPcsPerMonth,
          proratedTargetB: Math.round(targets.hostPcsPerMonth * monthsActive),
          score: mPcsScore,
          grade: scoreToGrade(mPcsScore),
        },
        {
          key: 'host_omzet',
          label: 'Omzet',
          unit: 'Rp',
          direction: 'higher_better',
          rawActual: totalOmzet,
          monthlyActual: Math.round(monthlyOmzet),
          targetBMonthly: targets.hostOmzetPerMonth,
          proratedTargetB: Math.round(targets.hostOmzetPerMonth * monthsActive),
          score: mOmzetScore,
          grade: scoreToGrade(mOmzetScore),
        },
      ];

      const hostScore = Math.round(
        hostMetrics.reduce((acc, m) => acc + m.score, 0) / hostMetrics.length
      );
      roleIndices.push({
        role: 'host',
        roleLabel: 'Host Live',
        score: hostScore,
        grade: scoreToGrade(hostScore),
        metrics: hostMetrics,
      });
    }

    // 2. ADMIN
    if (isAdmin) {
      const mReturnScore = calculateLowerBetterIndex(returnRatePct, targets.adminMaxReturnPct);
      const mHoursScore = calculateHigherBetterIndex(monthlyHours, targets.adminHoursPerMonth);

      const adminMetrics: KpiMetricResult[] = [
        {
          key: 'admin_return',
          label: 'Tingkat Return',
          unit: '%',
          direction: 'lower_better',
          rawActual: returnRatePct,
          monthlyActual: returnRatePct,
          targetBMonthly: targets.adminMaxReturnPct,
          proratedTargetB: targets.adminMaxReturnPct,
          score: mReturnScore,
          grade: scoreToGrade(mReturnScore),
          note:
            periodStoreReturns.length > 0
              ? `${totalReturnPackages} retur / ${adminSoldPackages || 0} paket`
              : store?.settings?.returnMechanism === 'estimate'
              ? 'Mode estimasi retur toko'
              : '0 paket retur tercatat',
        },
        {
          key: 'admin_kehadiran',
          label: 'Kehadiran',
          unit: 'jam',
          direction: 'higher_better',
          rawActual: Math.round(totalHours * 100) / 100,
          monthlyActual: Math.round(monthlyHours * 10) / 10,
          targetBMonthly: targets.adminHoursPerMonth,
          proratedTargetB: Math.round(targets.adminHoursPerMonth * monthsActive * 10) / 10,
          score: mHoursScore,
          grade: scoreToGrade(mHoursScore),
        },
      ];

      const adminScore = Math.round(
        adminMetrics.reduce((acc, m) => acc + m.score, 0) / adminMetrics.length
      );
      roleIndices.push({
        role: 'admin_toko',
        roleLabel: 'Admin Toko',
        score: adminScore,
        grade: scoreToGrade(adminScore),
        metrics: adminMetrics,
      });
    }

    // 3. STEAM (& Sortir/Ukur)
    if (isSteam) {
      const hasSteamRole = roles.includes('steam');
      const steamMetrics: KpiMetricResult[] = [];

      if (hasSteamRole || steamPcs > 0) {
        const mSteamScore = calculateHigherBetterIndex(monthlySteamPcs, targets.steamPcsPerMonth);
        steamMetrics.push({
          key: 'steam_pcs',
          label: 'Steam',
          unit: 'pcs',
          direction: 'higher_better',
          rawActual: steamPcs,
          monthlyActual: Math.round(monthlySteamPcs),
          targetBMonthly: targets.steamPcsPerMonth,
          proratedTargetB: Math.round(targets.steamPcsPerMonth * monthsActive),
          score: mSteamScore,
          grade: scoreToGrade(mSteamScore),
        });
      }

      const mUkurScore = calculateHigherBetterIndex(monthlyUkurPcs, targets.ukurPcsPerMonth);
      steamMetrics.push({
        key: 'steam_ukur',
        label: 'Ukur / Sortir',
        unit: 'pcs',
        direction: 'higher_better',
        rawActual: ukurPcs,
        monthlyActual: Math.round(monthlyUkurPcs),
        targetBMonthly: targets.ukurPcsPerMonth,
        proratedTargetB: Math.round(targets.ukurPcsPerMonth * monthsActive),
        score: mUkurScore,
        grade: scoreToGrade(mUkurScore),
      });

      const mDaysScore = calculateHigherBetterIndex(monthlyDays, targets.steamDaysPerMonth);
      steamMetrics.push({
        key: 'steam_kehadiran',
        label: 'Kehadiran',
        unit: 'hari',
        direction: 'higher_better',
        rawActual: totalDays,
        monthlyActual: Math.round(monthlyDays * 10) / 10,
        targetBMonthly: targets.steamDaysPerMonth,
        proratedTargetB: Math.round(targets.steamDaysPerMonth * monthsActive * 10) / 10,
        score: mDaysScore,
        grade: scoreToGrade(mDaysScore),
      });

      const steamScore = Math.round(
        steamMetrics.reduce((acc, m) => acc + m.score, 0) / steamMetrics.length
      );
      roleIndices.push({
        role: 'steam',
        roleLabel: hasSteamRole ? 'Steam & Ukur' : 'Sortir & Ukur',
        score: steamScore,
        grade: scoreToGrade(steamScore),
        metrics: steamMetrics,
      });
    }

    // Fallback role lainnya (misal owner/bongkar_ball/training)
    if (roleIndices.length === 0) {
      const usesDays = emp.salaryType === 'daily';
      const targetB = usesDays ? targets.steamDaysPerMonth : targets.hostHoursPerMonth;
      const monthlyVal = usesDays ? monthlyDays : monthlyHours;
      const rawVal = usesDays ? totalDays : Math.round(totalHours * 100) / 100;
      const attScore = calculateHigherBetterIndex(monthlyVal, targetB);

      roleIndices.push({
        role: 'other',
        roleLabel: 'Operasional Umum',
        score: attScore,
        grade: scoreToGrade(attScore),
        metrics: [
          {
            key: 'general_kehadiran',
            label: 'Kehadiran',
            unit: usesDays ? 'hari' : 'jam',
            direction: 'higher_better',
            rawActual: rawVal,
            monthlyActual: Math.round(monthlyVal * 10) / 10,
            targetBMonthly: targetB,
            proratedTargetB: Math.round(targetB * monthsActive * 10) / 10,
            score: attScore,
            grade: scoreToGrade(attScore),
          },
        ],
      });
    }

    const overallScore = Math.round(
      roleIndices.reduce((acc, r) => acc + r.score, 0) / roleIndices.length
    );

    return {
      emp,
      registeredDate: empRegDate,
      effectiveStartDate,
      daysActive,
      monthsActive: Math.round(monthsActive * 100) / 100,
      isPartialMonth,
      roleIndices,
      overallScore,
      overallGrade: scoreToGrade(overallScore),
      totalShifts,
      totalHours: Math.round(totalHours * 100) / 100,
      totalDays,
      totalPcs,
      totalOmzet,
      totalPackages,
      hostLiveHours,
      salesPerHour,
      steamPcs,
      ukurPcs,
      returnRatePct,
      isHost,
      isAdmin,
      isSteam,
    };
  });

  empResults.sort((a, b) => b.overallScore - a.overallScore);

  const hostRoleScores: number[] = [];
  const adminRoleScores: number[] = [];
  const steamRoleScores: number[] = [];

  empResults.forEach((res) => {
    res.roleIndices.forEach((ri) => {
      if (ri.role === 'host') hostRoleScores.push(ri.score);
      else if (ri.role === 'admin_toko') adminRoleScores.push(ri.score);
      else if (ri.role === 'steam') steamRoleScores.push(ri.score);
    });
  });

  const avgOrNull = (arr: number[]) =>
    arr.length > 0 ? Math.round(arr.reduce((a, b) => a + b, 0) / arr.length) : null;

  const overallScore =
    empResults.length > 0
      ? Math.round(empResults.reduce((acc, r) => acc + r.overallScore, 0) / empResults.length)
      : 0;

  const gradeCounts: Record<PerformanceGrade, number> = {
    'A+': 0,
    A: 0,
    B: 0,
    C: 0,
    D: 0,
  };
  empResults.forEach((r) => {
    gradeCounts[r.overallGrade] = (gradeCounts[r.overallGrade] || 0) + 1;
  });

  return {
    overallScore,
    overallGrade: scoreToGrade(overallScore),
    hostAvgScore: avgOrNull(hostRoleScores),
    adminAvgScore: avgOrNull(adminRoleScores),
    steamAvgScore: avgOrNull(steamRoleScores),
    hostCount: hostRoleScores.length,
    adminCount: adminRoleScores.length,
    steamCount: steamRoleScores.length,
    totalEvaluated: empResults.length,
    gradeCounts,
    employees: empResults,
  };
}
