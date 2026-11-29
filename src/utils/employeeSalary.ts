import {
  AttendanceRecord,
  CashflowRecord,
  CurrentUser,
  Employee,
  SalesRecord,
  SteamSortirRecord,
  UserRole,
} from '../types';
import { StorageService } from '../services/storage';
import { formatRupiah, roleLabels } from './formatters';
import { calculateHostPeriodIncentives } from './incentiveCalculator';

export interface EmployeeSalaryBreakdownItem {
  role: UserRole | 'multi_role' | 'monthly_bonus';
  desc: string;
  amount: number;
}

export interface MonthlyCarryoverEntry {
  month: string; // YYYY-MM
  earned: number;
  paid: number;
  carryoverIn: number;
  unpaidEnd: number;
}

export interface TraineeSalaryBreakdown {
  traineeName: string;
  isUntagged?: boolean;
  trainerNames: string[];
  attendanceCount: number;
  totalHours: number;
  totalDays: number;
  totalBaseSalary: number;
  totalIncentive: number;
  currentPeriodSalary: number;
  previousUnpaidCarryover: number;
  carryoverBreakdown: MonthlyCarryoverEntry[];
  totalGrandSalary: number;
  totalPaid: number;
  totalGajiPaid: number;
  totalKasbon: number;
  hasKasbon: boolean;
  remainingUnpaid: number;
  paymentStatus: 'paid' | 'partial' | 'unpaid' | 'kasbon_exceeded';
  payments: CashflowRecord[];
  attendanceRecords: AttendanceRecord[];
}

export interface EmployeeSalarySummary {
  employee: Employee;
  totalBaseSalary: number;
  totalHours: number;
  totalDays: number;
  totalIncentive: number;
  currentPeriodSalary: number;
  previousUnpaidCarryover: number;
  carryoverBreakdown: MonthlyCarryoverEntry[];
  totalGrandSalary: number;
  attendanceCount: number;
  attendanceRecords: AttendanceRecord[];
  incentiveBreakdowns: EmployeeSalaryBreakdownItem[];
  traineeBreakdowns: TraineeSalaryBreakdown[];
  totalPaid: number;
  totalGajiPaid: number;
  totalKasbon: number;
  hasKasbon: boolean;
  remainingUnpaid: number;
  paymentStatus: 'paid' | 'partial' | 'unpaid' | 'kasbon_exceeded';
  payments: CashflowRecord[];
}

export function resolveCurrentEmployeeProfile(currentUser: CurrentUser): Employee {
  const empList = StorageService.getEmployees(currentUser.storeId);
  const found = empList.find(
    (e) =>
      e.id === currentUser.id ||
      e.username.toLowerCase() === currentUser.username.toLowerCase() ||
      e.name.toLowerCase() === currentUser.name.toLowerCase()
  );
  if (found) return found;
  if (currentUser.employeeProfile) return currentUser.employeeProfile;
  return {
    id: currentUser.id,
    storeId: currentUser.storeId,
    name: currentUser.name,
    username: currentUser.username,
    roles: currentUser.roles || ['host'],
    salaryType: 'hourly',
    salaryRate: 0,
    incentiveConfigs: {},
    isActive: true,
    createdAt: new Date().toISOString(),
  };
}

function evaluatePeriodEarnings(
  storeId: string,
  emp: Employee,
  allAttendance: AttendanceRecord[],
  allSales: SalesRecord[],
  steamSortirLogs: SteamSortirRecord[],
  filterByPeriod: (dateStr: string) => boolean,
  requireActivityForFixedAndStoreBonus: boolean
) {
  const empNameLower = (emp.name || '').trim().toLowerCase();

  const empAttendance = allAttendance.filter(
    (a) =>
      (a.employeeId === emp.id || a.employeeName?.trim().toLowerCase() === empNameLower) &&
      filterByPeriod(a.date)
  );

  let totalBaseSalary = 0;
  let totalHours = 0;
  let totalDays = 0;

  empAttendance.forEach((att) => {
    if (att.salaryType === 'hourly') {
      const hrs = att.hoursWorked || 0;
      totalHours += hrs;
      totalBaseSalary += hrs * (emp.salaryRate || 0);
    } else {
      totalDays += 1;
      totalBaseSalary += emp.salaryRate || 0;
    }
  });

  let totalIncentive = 0;
  const incentiveBreakdowns: EmployeeSalaryBreakdownItem[] = [];

  const filteredSales = allSales.filter((s) => filterByPeriod(s.date));
  const totalStoreOmzet = filteredSales.reduce((acc, s) => acc + (s.omzet || 0), 0);
  const totalStorePackages = filteredSales.reduce((acc, s) => acc + (s.packagesSold || 0), 0);
  const totalStorePcs = filteredSales.reduce((acc, s) => acc + (s.pcsSold || 0), 0);

  let empTotalPackages = 0;
  let empTotalPcs = 0;
  let hasEmployeeSalesOrLogs = false;

  const hasSalesMatch = filteredSales.some(
    (s) =>
      s.hostIds?.includes(emp.id) ||
      s.hostNames?.some((hn) => hn.toLowerCase().includes(empNameLower)) ||
      s.adminIds?.includes(emp.id) ||
      s.adminId === emp.id ||
      s.adminNames?.some((an) => an.toLowerCase().includes(empNameLower)) ||
      (s.adminName && s.adminName.toLowerCase().includes(empNameLower))
  );

  const hasSortirSteamMatch = steamSortirLogs.some(
    (log) =>
      filterByPeriod(log.date) &&
      (log.employeeIds?.includes(emp.id) ||
        log.employeeNames?.some((en) => en.toLowerCase().includes(empNameLower)))
  );

  if (hasSalesMatch || hasSortirSteamMatch) {
    hasEmployeeSalesOrLogs = true;
  }

  const hasAnyEmployeeActivity = empAttendance.length > 0 || hasEmployeeSalesOrLogs;

  if (requireActivityForFixedAndStoreBonus && !hasAnyEmployeeActivity) {
    return {
      empAttendance,
      totalBaseSalary: 0,
      totalHours: 0,
      totalDays: 0,
      totalIncentive: 0,
      incentiveBreakdowns: [],
      earnedTotal: 0,
    };
  }

  emp.roles.forEach((role) => {
    const config = emp.incentiveConfigs?.[role];
    if (!config || config.type === 'none') return;

    if (role === 'host') {
      const hostResult = calculateHostPeriodIncentives(filteredSales, emp);
      empTotalPackages += hostResult.totalPackages;
      empTotalPcs += hostResult.totalPcs;
      totalIncentive += hostResult.totalIncentive;
      hostResult.breakdown.forEach((b) => {
        incentiveBreakdowns.push({
          role: 'host',
          desc: b.desc,
          amount: b.amount,
        });
      });
    } else if (role === 'admin_toko') {
      const adminSales = filteredSales.filter(
        (s) =>
          s.adminIds?.includes(emp.id) ||
          s.adminId === emp.id ||
          s.adminNames?.some((an) => an.toLowerCase().includes(empNameLower)) ||
          (s.adminName && s.adminName.toLowerCase().includes(empNameLower))
      );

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
        totalIncentive += amount;
        incentiveBreakdowns.push({ role: 'admin_toko', desc, amount });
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
        totalIncentive += amount;
        incentiveBreakdowns.push({ role: 'admin_toko', desc, amount });
      } else if (config.type === 'fixed_amount') {
        const amount = effectiveRate;
        totalIncentive += amount;
        incentiveBreakdowns.push({
          role: 'admin_toko',
          desc: isTierAchieved
            ? `Target Tier Tercapai: Insentif Admin Flat ${formatRupiah(effectiveRate)}`
            : 'Insentif Tetap Admin Toko',
          amount,
        });
      }
    } else if (role === 'sortir' || role === 'steam' || role === 'bongkar_ball') {
      const workerLogs = steamSortirLogs.filter((log) => {
        const isMatchRole =
          role === 'bongkar_ball'
            ? log.processType === 'bongkar_ball'
            : log.processType === role || log.processType === 'sortir_dan_steam';
        const isMatchEmp =
          log.employeeIds?.includes(emp.id) ||
          log.employeeNames?.some((en) => en.toLowerCase().includes(empNameLower));
        return isMatchRole && isMatchEmp && filterByPeriod(log.date);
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
        totalIncentive += amount;
        incentiveBreakdowns.push({
          role,
          desc: `${totalPcsWorked} pcs layak jual (${roleLabels[role] || role}) x ${formatRupiah(config.rate)}`,
          amount,
        });
      } else if (config.type === 'fixed_amount') {
        const amount = config.rate || 0;
        totalIncentive += amount;
        incentiveBreakdowns.push({
          role,
          desc: `Insentif Tetap ${roleLabels[role] || role}`,
          amount,
        });
      }
    } else if (config.type === 'fixed_amount') {
      const amount = config.rate || 0;
      totalIncentive += amount;
      incentiveBreakdowns.push({
        role,
        desc: `Insentif Tetap ${roleLabels[role] || role}`,
        amount,
      });
    }
  });

  // Bonus Rangkap Role
  if (emp.roles.length > 1 && emp.multiRoleSalesRule?.active) {
    const rule = emp.multiRoleSalesRule;
    const evaluatedPackages = empTotalPackages > 0 ? empTotalPackages : totalStorePackages;
    const evaluatedPcs = empTotalPcs > 0 ? empTotalPcs : totalStorePcs;

    if (evaluatedPackages >= (rule.thresholdPackages || 0)) {
      let bonusAmount = 0;
      let bonusLabel = '';

      if (rule.benefitType === 'bonus_per_package') {
        bonusAmount = evaluatedPackages * (rule.benefitValue || 0);
        bonusLabel = `Bonus Rangkap Role (${evaluatedPackages} paket x ${formatRupiah(rule.benefitValue)})`;
      } else if (rule.benefitType === 'bonus_per_pcs') {
        bonusAmount = evaluatedPcs * (rule.benefitValue || 0);
        bonusLabel = `Bonus Rangkap Role (${evaluatedPcs} pcs x ${formatRupiah(rule.benefitValue)})`;
      } else if (rule.benefitType === 'hourly_rate_override') {
        bonusAmount = totalHours * (rule.benefitValue || 0);
        bonusLabel = `Kenaikan Gaji Pokok Rangkap Role (${totalHours} jam x ${formatRupiah(rule.benefitValue)})`;
      } else {
        bonusAmount = rule.benefitValue || 0;
        bonusLabel = `Bonus Tetap Rangkap Role (Tembus ${rule.thresholdPackages} paket)`;
      }

      if (bonusAmount > 0) {
        totalIncentive += bonusAmount;
        incentiveBreakdowns.push({
          role: 'multi_role',
          desc: `${bonusLabel} (Target ≥ ${rule.thresholdPackages} paket)`,
          amount: bonusAmount,
        });
      }
    }
  }

  // Bonus Bulanan Target Omzet Toko
  if (emp.monthlyOmzetBonusRule?.active) {
    const omzetRule = emp.monthlyOmzetBonusRule;
    if (totalStoreOmzet >= (omzetRule.targetOmzet || 0)) {
      let omzetBonusAmount = 0;
      let bonusDescText = '';
      if (omzetRule.bonusType === 'percentage') {
        omzetBonusAmount = Math.round(((omzetRule.bonusValue || 0) / 100) * totalStoreOmzet);
        bonusDescText = `Bonus Capai Target Omzet Toko (${omzetRule.bonusValue}% dari Omzet ${formatRupiah(totalStoreOmzet)})`;
      } else if (omzetRule.bonusType === 'percentage_laba_bersih') {
        const payrollSummary = StorageService.calculateStorePayroll(storeId, filterByPeriod);
        const employeePayroll = payrollSummary.employeeSalaries.find((e) => e.employee.id === emp.id);
        omzetBonusAmount = employeePayroll?.monthlyOmzetBonus || 0;
        bonusDescText =
          employeePayroll?.monthlyOmzetBonusDesc ||
          `Bonus Capai Target Omzet Toko (${omzetRule.bonusValue}% dari Laba Bersih)`;
      } else {
        omzetBonusAmount = omzetRule.bonusValue || 0;
        bonusDescText = `Bonus Capai Target Omzet Toko (Flat ${formatRupiah(omzetBonusAmount)})`;
      }

      if (omzetBonusAmount > 0) {
        totalIncentive += omzetBonusAmount;
        incentiveBreakdowns.push({
          role: 'monthly_bonus',
          desc: bonusDescText,
          amount: omzetBonusAmount,
        });
      }
    }
  }

  return {
    empAttendance,
    totalBaseSalary,
    totalHours,
    totalDays,
    totalIncentive,
    incentiveBreakdowns,
    earnedTotal: totalBaseSalary + totalIncentive,
  };
}

/**
 * Menghitung akumulasi sisa gaji yang belum terbayarkan dari bulan-bulan sebelumnya (< targetMonth).
 * Setiap bulan dihitung berurutan:
 *   sisaAkhirBulan = max(0, carryoverMasuk + hakGajiBulanIni - totalTerbayarBulanIni)
 * sehingga sisa gaji yang belum lunas terus terbawa ke bulan-bulan selanjutnya sampai terbayar.
 */
export function calculatePreviousMonthsUnpaidCarryover(
  storeId: string,
  emp: Employee,
  allAttendance: AttendanceRecord[],
  allSales: SalesRecord[],
  steamSortirLogs: SteamSortirRecord[],
  targetMonth: string
): { previousUnpaidCarryover: number; carryoverBreakdown: MonthlyCarryoverEntry[] } {
  if (!targetMonth || !/^\d{4}-\d{2}$/.test(targetMonth)) {
    return { previousUnpaidCarryover: 0, carryoverBreakdown: [] };
  }

  const empNameLower = (emp.name || '').trim().toLowerCase();
  const allCashflows = StorageService.getCashflow(storeId);
  const monthSet = new Set<string>();

  const addValidMonth = (dateStr?: string) => {
    if (!dateStr || dateStr.length < 7) return;
    const ym = dateStr.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym) && ym < targetMonth) {
      monthSet.add(ym);
    }
  };

  allAttendance.forEach((a) => {
    if (a.employeeId === emp.id || a.employeeName?.trim().toLowerCase() === empNameLower) {
      addValidMonth(a.date);
    }
  });

  allSales.forEach((s) => {
    const isMatched =
      s.hostIds?.includes(emp.id) ||
      s.hostNames?.some((hn) => hn.toLowerCase().includes(empNameLower)) ||
      s.adminIds?.includes(emp.id) ||
      s.adminId === emp.id ||
      s.adminNames?.some((an) => an.toLowerCase().includes(empNameLower)) ||
      (s.adminName && s.adminName.toLowerCase().includes(empNameLower));
    if (isMatched) {
      addValidMonth(s.date);
    }
  });

  steamSortirLogs.forEach((l) => {
    if (
      l.employeeIds?.includes(emp.id) ||
      l.employeeNames?.some((en) => en.toLowerCase().includes(empNameLower))
    ) {
      addValidMonth(l.date);
    }
  });

  allCashflows.forEach((c) => {
    if (
      c.type === 'outflow' &&
      (c.category === 'gaji' || c.category === 'gaji_pegawai' || c.category === 'kasbon') &&
      (c.employeeId === emp.id || (!c.employeeId && c.description?.toLowerCase().includes(emp.id.toLowerCase())))
    ) {
      addValidMonth(c.date);
    }
  });

  const sortedMonths = Array.from(monthSet).sort((a, b) => a.localeCompare(b));
  if (sortedMonths.length === 0) {
    return { previousUnpaidCarryover: 0, carryoverBreakdown: [] };
  }

  let runningCarryover = 0;
  const history: MonthlyCarryoverEntry[] = [];

  sortedMonths.forEach((ym) => {
    const monthFilter = (d: string) => Boolean(d && d.slice(0, 7) === ym);
    const { earnedTotal } = evaluatePeriodEarnings(
      storeId,
      emp,
      allAttendance,
      allSales,
      steamSortirLogs,
      monthFilter,
      true
    );

    const paymentSummary = StorageService.getEmployeeSalaryPaymentSummary(
      storeId,
      emp.id,
      0,
      monthFilter
    );
    const paid = paymentSummary.totalPaid;
    const unpaidEnd = Math.max(0, runningCarryover + earnedTotal - paid);

    if (earnedTotal > 0 || paid > 0 || runningCarryover > 0) {
      history.push({
        month: ym,
        earned: earnedTotal,
        paid,
        carryoverIn: runningCarryover,
        unpaidEnd,
      });
    }

    runningCarryover = unpaidEnd;
  });

  if (runningCarryover <= 0) {
    return { previousUnpaidCarryover: 0, carryoverBreakdown: [] };
  }

  // Ambil hanya rangkaian bulan sejak sisa terakhir kali 0 agar rinciannya relevan
  let lastSettledIdx = -1;
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].unpaidEnd === 0) {
      lastSettledIdx = i;
      break;
    }
  }
  const activeChain = history.slice(lastSettledIdx + 1);

  return {
    previousUnpaidCarryover: runningCarryover,
    carryoverBreakdown: activeChain,
  };
}

function extractTraineeNamesFromAttendance(att: AttendanceRecord): string[] {
  const fromArray = (att.trainingTraineeNames || []).map((n) => n.trim()).filter(Boolean);
  if (fromArray.length > 0) return fromArray;
  const single = (att.trainingTraineeName || '').trim();
  if (!single) return [];
  return [single];
}

function doesPaymentMatchTrainee(cf: CashflowRecord, traineeKey: string): boolean {
  const explicit = (cf.trainingTraineeName || '').trim().toLowerCase();
  if (explicit) return explicit === traineeKey;
  const desc = (cf.description || '').toLowerCase();
  return (
    desc.includes(`- ${traineeKey} (`) ||
    desc.includes(`- ${traineeKey}`) ||
    desc.includes(`[${traineeKey}]`)
  );
}

function buildTraineeBreakdowns(
  storeId: string,
  emp: Employee,
  allAttendance: AttendanceRecord[],
  filterByPeriod: (dateStr: string) => boolean,
  targetMonth?: string
): TraineeSalaryBreakdown[] {
  const empNameLower = (emp.name || '').trim().toLowerCase();
  const empAttendanceAll = allAttendance.filter(
    (a) => a.employeeId === emp.id || a.employeeName?.trim().toLowerCase() === empNameLower
  );

  const allCashflows = StorageService.getCashflow(storeId);
  const empCashflowsAll = allCashflows.filter(
    (c) =>
      c.type === 'outflow' &&
      (c.category === 'gaji' || c.category === 'gaji_pegawai' || c.category === 'kasbon') &&
      (c.employeeId === emp.id || (!c.employeeId && c.description?.toLowerCase().includes(emp.id.toLowerCase())))
  );

  const displayNameByKey = new Map<string, string>();
  let hasAnyNamedTrainee = false;
  let hasUntaggedAttendance = false;

  empAttendanceAll.forEach((att) => {
    const names = extractTraineeNamesFromAttendance(att);
    if (names.length > 0) {
      hasAnyNamedTrainee = true;
      names.forEach((n) => {
        const key = n.toLowerCase();
        if (!displayNameByKey.has(key)) displayNameByKey.set(key, n);
      });
    } else if (filterByPeriod(att.date)) {
      hasUntaggedAttendance = true;
    }
  });

  empCashflowsAll.forEach((cf) => {
    const explicit = (cf.trainingTraineeName || '').trim();
    if (explicit) {
      hasAnyNamedTrainee = true;
      const key = explicit.toLowerCase();
      if (!displayNameByKey.has(key)) displayNameByKey.set(key, explicit);
    }
  });

  if (!hasAnyNamedTrainee) {
    return [];
  }

  const keysToEvaluate = Array.from(displayNameByKey.keys());
  if (hasUntaggedAttendance) {
    keysToEvaluate.push('__untagged__');
  }

  const isKasbonRecord = (c: CashflowRecord) =>
    c.paymentType === 'kasbon' || (c.description && c.description.toLowerCase().includes('kasbon'));

  const evalAttendanceSlice = (records: AttendanceRecord[], traineeKey: string) => {
    let baseSalary = 0;
    let totalHours = 0;
    let totalDays = 0;
    const matchedRecords: AttendanceRecord[] = [];
    const trainerSet = new Set<string>();

    records.forEach((att) => {
      const names = extractTraineeNamesFromAttendance(att);
      if (traineeKey === '__untagged__') {
        if (names.length > 0) return;
        matchedRecords.push(att);
        if (att.salaryType === 'hourly') {
          const hrs = att.hoursWorked || 0;
          totalHours += hrs;
          baseSalary += hrs * (emp.salaryRate || 0);
        } else {
          totalDays += 1;
          baseSalary += emp.salaryRate || 0;
        }
        return;
      }

      const matchCount = names.filter((n) => n.toLowerCase() === traineeKey).length;
      if (matchCount === 0) return;
      const share = matchCount / names.length;
      matchedRecords.push(att);
      if (att.trainingTrainerName?.trim()) {
        trainerSet.add(att.trainingTrainerName.trim());
      }
      if (att.salaryType === 'hourly') {
        const hrs = (att.hoursWorked || 0) * share;
        totalHours += hrs;
        baseSalary += Math.round(hrs * (emp.salaryRate || 0));
      } else {
        totalDays += share;
        baseSalary += Math.round((emp.salaryRate || 0) * share);
      }
    });

    return {
      matchedRecords,
      baseSalary,
      totalHours: Math.round(totalHours * 100) / 100,
      totalDays: Math.round(totalDays * 100) / 100,
      trainerNames: Array.from(trainerSet),
    };
  };

  const results: TraineeSalaryBreakdown[] = [];

  keysToEvaluate.forEach((key) => {
    const isUntagged = key === '__untagged__';
    const displayName = isUntagged ? 'Umum / Tanpa Nama Calon' : displayNameByKey.get(key) || key;

    const periodAtt = empAttendanceAll.filter((a) => filterByPeriod(a.date));
    const slice = evalAttendanceSlice(periodAtt, key);

    // Carryover per trainee for targetMonth
    let previousUnpaidCarryover = 0;
    let carryoverBreakdown: MonthlyCarryoverEntry[] = [];

    if (targetMonth && /^\d{4}-\d{2}$/.test(targetMonth) && !isUntagged) {
      const pastMonthSet = new Set<string>();
      empAttendanceAll.forEach((a) => {
        if (!a.date || a.date.length < 7) return;
        const ym = a.date.slice(0, 7);
        if (ym < targetMonth && extractTraineeNamesFromAttendance(a).some((n) => n.toLowerCase() === key)) {
          pastMonthSet.add(ym);
        }
      });
      empCashflowsAll.forEach((c) => {
        if (!c.date || c.date.length < 7) return;
        const ym = c.date.slice(0, 7);
        if (ym < targetMonth && doesPaymentMatchTrainee(c, key)) {
          pastMonthSet.add(ym);
        }
      });

      const sortedPastMonths = Array.from(pastMonthSet).sort((a, b) => a.localeCompare(b));
      let running = 0;
      const history: MonthlyCarryoverEntry[] = [];

      sortedPastMonths.forEach((ym) => {
        const mAtt = empAttendanceAll.filter((a) => a.date && a.date.slice(0, 7) === ym);
        const mSlice = evalAttendanceSlice(mAtt, key);
        const mEarned = mSlice.baseSalary;
        const mPaid = empCashflowsAll
          .filter((c) => c.date && c.date.slice(0, 7) === ym && doesPaymentMatchTrainee(c, key))
          .reduce((acc, c) => acc + (c.amount || 0), 0);
        const unpaidEnd = Math.max(0, running + mEarned - mPaid);
        if (mEarned > 0 || mPaid > 0 || running > 0) {
          history.push({
            month: ym,
            earned: mEarned,
            paid: mPaid,
            carryoverIn: running,
            unpaidEnd,
          });
        }
        running = unpaidEnd;
      });

      if (running > 0) {
        let lastSettledIdx = -1;
        for (let i = history.length - 1; i >= 0; i--) {
          if (history[i].unpaidEnd === 0) {
            lastSettledIdx = i;
            break;
          }
        }
        previousUnpaidCarryover = running;
        carryoverBreakdown = history.slice(lastSettledIdx + 1);
      }
    }

    const periodPayments = empCashflowsAll.filter((c) => {
      if (!filterByPeriod(c.date)) return false;
      if (isUntagged) return !(c.trainingTraineeName || '').trim();
      return doesPaymentMatchTrainee(c, key);
    });

    // Skip trainees with zero activity in current period and zero carryover and zero payments
    if (
      slice.matchedRecords.length === 0 &&
      previousUnpaidCarryover === 0 &&
      periodPayments.length === 0
    ) {
      return;
    }

    const totalKasbon = periodPayments
      .filter((c) => isKasbonRecord(c))
      .reduce((acc, c) => acc + (c.amount || 0), 0);
    const totalGajiPaid = periodPayments
      .filter((c) => !isKasbonRecord(c))
      .reduce((acc, c) => acc + (c.amount || 0), 0);
    const totalPaid = totalGajiPaid + totalKasbon;
    const currentPeriodSalary = slice.baseSalary;
    const totalGrandSalary = currentPeriodSalary + previousUnpaidCarryover;
    const remainingUnpaid = totalGrandSalary - totalPaid;

    let paymentStatus: 'paid' | 'partial' | 'unpaid' | 'kasbon_exceeded' = 'unpaid';
    if (remainingUnpaid < 0) paymentStatus = 'kasbon_exceeded';
    else if (remainingUnpaid === 0 && (totalGrandSalary > 0 || totalPaid > 0)) paymentStatus = 'paid';
    else if (totalPaid > 0) paymentStatus = 'partial';

    results.push({
      traineeName: displayName,
      isUntagged,
      trainerNames: slice.trainerNames,
      attendanceCount: slice.matchedRecords.length,
      totalHours: slice.totalHours,
      totalDays: slice.totalDays,
      totalBaseSalary: slice.baseSalary,
      totalIncentive: 0,
      currentPeriodSalary,
      previousUnpaidCarryover,
      carryoverBreakdown,
      totalGrandSalary,
      totalPaid,
      totalGajiPaid,
      totalKasbon,
      hasKasbon: totalKasbon > 0,
      remainingUnpaid,
      paymentStatus,
      payments: periodPayments,
      attendanceRecords: slice.matchedRecords,
    });
  });

  return results.sort((a, b) => {
    if (Boolean(a.isUntagged) !== Boolean(b.isUntagged)) return a.isUntagged ? 1 : -1;
    return a.traineeName.localeCompare(b.traineeName);
  });
}

export function calculateSingleEmployeeSalary(
  storeId: string,
  emp: Employee,
  allAttendance: AttendanceRecord[],
  allSales: SalesRecord[],
  steamSortirLogs: SteamSortirRecord[],
  filterByPeriod: (dateStr: string) => boolean,
  options?: { targetMonth?: string }
): EmployeeSalarySummary {
  const periodResult = evaluatePeriodEarnings(
    storeId,
    emp,
    allAttendance,
    allSales,
    steamSortirLogs,
    filterByPeriod,
    false
  );

  const { previousUnpaidCarryover, carryoverBreakdown } = options?.targetMonth
    ? calculatePreviousMonthsUnpaidCarryover(
        storeId,
        emp,
        allAttendance,
        allSales,
        steamSortirLogs,
        options.targetMonth
      )
    : { previousUnpaidCarryover: 0, carryoverBreakdown: [] };

  const currentPeriodSalary = periodResult.earnedTotal;
  const totalGrandSalary = currentPeriodSalary + previousUnpaidCarryover;

  const paymentSummary = StorageService.getEmployeeSalaryPaymentSummary(
    storeId,
    emp.id,
    totalGrandSalary,
    filterByPeriod
  );

  const traineeBreakdowns = buildTraineeBreakdowns(
    storeId,
    emp,
    allAttendance,
    filterByPeriod,
    options?.targetMonth
  );

  return {
    employee: emp,
    totalBaseSalary: periodResult.totalBaseSalary,
    totalHours: periodResult.totalHours,
    totalDays: periodResult.totalDays,
    totalIncentive: periodResult.totalIncentive,
    currentPeriodSalary,
    previousUnpaidCarryover,
    carryoverBreakdown,
    totalGrandSalary,
    attendanceCount: periodResult.empAttendance.length,
    attendanceRecords: periodResult.empAttendance,
    incentiveBreakdowns: periodResult.incentiveBreakdowns,
    traineeBreakdowns,
    totalPaid: paymentSummary.totalPaid,
    totalGajiPaid: paymentSummary.totalGajiPaid,
    totalKasbon: paymentSummary.totalKasbon,
    hasKasbon: paymentSummary.hasKasbon,
    remainingUnpaid: paymentSummary.remainingUnpaid,
    paymentStatus: paymentSummary.status,
    payments: paymentSummary.payments,
  };
}
