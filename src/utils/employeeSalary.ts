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
import { formatRupiah } from './formatters';
import {
  evaluateStoreIncentivesForPeriod,
  findTrainerEmployeeForTraining,
} from './incentiveCalculator';
import {
  getInvalidAttendanceIdsForSalary,
  getUnverifiedAttendanceIdsForSalary,
} from './attendanceAudit';

export interface EmployeeSalaryBreakdownItem {
  role: UserRole | 'multi_role' | 'monthly_bonus' | 'trainer';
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
  settledPreviousCarryover?: number;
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
  invalidAttendanceIds: string[];
  pendingVerificationAttendanceIds: string[];
  rejectedAttendanceIds: string[];
}

export interface EmployeeSalarySummary {
  employee: Employee;
  totalBaseSalary: number;
  totalHours: number;
  totalDays: number;
  totalIncentive: number;
  currentPeriodSalary: number;
  previousUnpaidCarryover: number;
  settledPreviousCarryover?: number;
  carryoverBreakdown: MonthlyCarryoverEntry[];
  totalGrandSalary: number;
  attendanceCount: number;
  attendanceRecords: AttendanceRecord[];
  invalidAttendanceIds: string[];
  pendingVerificationAttendanceIds: string[];
  rejectedAttendanceIds: string[];
  incentiveBreakdowns: EmployeeSalaryBreakdownItem[];
  traineeBreakdowns: TraineeSalaryBreakdown[];
  transferredOutToTrainer?: boolean;
  transferredTrainerNames?: string[];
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

  const storeEmployees = StorageService.getEmployees(storeId);
  const employeesPool = storeEmployees.some((e) => e.id === emp.id)
    ? storeEmployees
    : [emp, ...storeEmployees];

  const invalidAttIdSet = getInvalidAttendanceIdsForSalary({
    attendance: allAttendance,
    sales: allSales,
    employees: employeesPool,
  });

  const unverifiedSets = getUnverifiedAttendanceIdsForSalary({
    attendance: allAttendance,
    steamSortirLogs,
    employees: employeesPool,
  });

  const periodAttendance = allAttendance.filter((a) => filterByPeriod(a.date));
  const validPeriodAttendance = periodAttendance.filter(
    (a) => !invalidAttIdSet.has(a.id) && !unverifiedSets.excludedIds.has(a.id)
  );
  const empAttendance = periodAttendance.filter(
    (a) => a.employeeId === emp.id || a.employeeName?.trim().toLowerCase() === empNameLower
  );
  const validEmpAttendance = empAttendance.filter(
    (a) => !invalidAttIdSet.has(a.id) && !unverifiedSets.excludedIds.has(a.id)
  );
  const invalidAttendanceIds = empAttendance
    .filter((a) => invalidAttIdSet.has(a.id))
    .map((a) => a.id);
  const pendingVerificationAttendanceIds = empAttendance
    .filter((a) => unverifiedSets.pendingIds.has(a.id))
    .map((a) => a.id);
  const rejectedAttendanceIds = empAttendance
    .filter((a) => unverifiedSets.rejectedIds.has(a.id))
    .map((a) => a.id);

  let totalBaseSalary = 0;
  let totalHours = 0;
  let totalDays = 0;

  validEmpAttendance.forEach((att) => {
    const comp = StorageService.resolveAttendanceCompensation(storeId, att, emp);
    if (comp.salaryType === 'hourly') {
      totalHours += att.hoursWorked || 0;
    } else {
      totalDays += 1;
    }
    totalBaseSalary += comp.shiftCost;
  });

  const periodSales = allSales.filter((s) => filterByPeriod(s.date));
  const periodSteamSortir = steamSortirLogs.filter((l) => filterByPeriod(l.date));
  const totalStoreOmzet = periodSales.reduce((acc, s) => acc + (s.omzet || 0), 0);

  const hasSalesMatch = periodSales.some(
    (s) =>
      s.hostIds?.includes(emp.id) ||
      s.hostNames?.some((hn) => hn.toLowerCase().includes(empNameLower)) ||
      s.adminIds?.includes(emp.id) ||
      s.adminId === emp.id ||
      s.adminNames?.some((an) => an.toLowerCase().includes(empNameLower)) ||
      (s.adminName && s.adminName.toLowerCase().includes(empNameLower))
  );

  const hasSortirSteamMatch = periodSteamSortir.some(
    (log) =>
      log.employeeIds?.includes(emp.id) ||
      log.employeeNames?.some((en) => en.toLowerCase().includes(empNameLower))
  );

  const hasAnyEmployeeActivity = validEmpAttendance.length > 0 || hasSalesMatch || hasSortirSteamMatch;

  const incentiveMap = evaluateStoreIncentivesForPeriod(
    employeesPool,
    validPeriodAttendance,
    periodSales,
    periodSteamSortir,
    {
      requireActivityForFixedAndStoreBonus,
      roleConfigs: StorageService.getRoleConfigs(storeId),
    }
  );

  const empIncRes = incentiveMap.get(emp.id);
  let totalIncentive = (empIncRes?.totalIncentives || 0) + (empIncRes?.multiRoleBonus || 0);
  const incentiveBreakdowns: EmployeeSalaryBreakdownItem[] = (
    empIncRes?.incentiveBreakdowns || []
  ).map((b) => ({
    role: b.role,
    desc: b.desc,
    amount: b.amount,
  }));

  // Bonus Bulanan Target Omzet Toko (milik sendiri jika tidak ditransfer ke Trainer)
  let cachedPayrollSummary: ReturnType<typeof StorageService.calculateStorePayroll> | null = null;
  const getPayrollSummary = () => {
    if (!cachedPayrollSummary) {
      cachedPayrollSummary = StorageService.calculateStorePayroll(storeId, filterByPeriod);
    }
    return cachedPayrollSummary;
  };

  if (
    !empIncRes?.transferredOutToTrainer &&
    emp.monthlyOmzetBonusRule?.active &&
    (!requireActivityForFixedAndStoreBonus || hasAnyEmployeeActivity)
  ) {
    const omzetRule = emp.monthlyOmzetBonusRule;
    if (totalStoreOmzet >= (omzetRule.targetOmzet || 0)) {
      let omzetBonusAmount = 0;
      let bonusDescText = '';
      if (omzetRule.bonusType === 'percentage') {
        omzetBonusAmount = Math.round(((omzetRule.bonusValue || 0) / 100) * totalStoreOmzet);
        bonusDescText = `Bonus Capai Target Omzet Toko (${omzetRule.bonusValue}% dari Omzet ${formatRupiah(totalStoreOmzet)})`;
      } else if (omzetRule.bonusType === 'percentage_laba_bersih') {
        const payrollSummary = getPayrollSummary();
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

  // Bonus Omzet Bulanan yang ditransfer dari akun Training ke Trainer ini
  employeesPool.forEach((otherEmp) => {
    if (otherEmp.id === emp.id) return;
    const otherRes = incentiveMap.get(otherEmp.id);
    if (!otherRes?.transferredOutToTrainer) return;
    if (!otherRes.primaryTrainerEmployeeIds.includes(emp.id)) return;
    if (!otherEmp.monthlyOmzetBonusRule?.active) return;

    const omzetRule = otherEmp.monthlyOmzetBonusRule;
    if (totalStoreOmzet < (omzetRule.targetOmzet || 0)) return;

    let rawBonus = 0;
    let descText = '';
    if (omzetRule.bonusType === 'percentage') {
      rawBonus = Math.round(((omzetRule.bonusValue || 0) / 100) * totalStoreOmzet);
      descText = `Bonus Target Omzet Toko (${omzetRule.bonusValue}% dari Omzet ${formatRupiah(totalStoreOmzet)})`;
    } else if (omzetRule.bonusType === 'percentage_laba_bersih') {
      const payrollSummary = getPayrollSummary();
      const trainerPayroll = payrollSummary.employeeSalaries.find((e) => e.employee.id === emp.id);
      const alreadyCreditedOwn = incentiveBreakdowns
        .filter((b) => b.role === 'monthly_bonus')
        .reduce((sum, b) => sum + b.amount, 0);
      rawBonus = Math.max(0, (trainerPayroll?.monthlyOmzetBonus || 0) - alreadyCreditedOwn);
      descText =
        trainerPayroll?.monthlyOmzetBonusDesc ||
        `Bonus Target Omzet (${omzetRule.bonusValue}% dari Laba Bersih)`;
    } else {
      rawBonus = omzetRule.bonusValue || 0;
      descText = `Bonus Target Omzet Toko (Flat ${formatRupiah(rawBonus)})`;
    }

    const share =
      omzetRule.bonusType === 'percentage_laba_bersih'
        ? rawBonus
        : Math.round(rawBonus / Math.max(1, otherRes.primaryTrainerEmployeeIds.length));

    if (share > 0) {
      totalIncentive += share;
      incentiveBreakdowns.push({
        role: 'trainer',
        desc: `🎓 Trainer via ${otherEmp.name}: ${descText}`,
        amount: share,
      });
    }
  });

  if (
    requireActivityForFixedAndStoreBonus &&
    !hasAnyEmployeeActivity &&
    totalIncentive === 0
  ) {
    return {
      empAttendance,
      validAttendanceCount: validEmpAttendance.length,
      invalidAttendanceIds,
      pendingVerificationAttendanceIds,
      rejectedAttendanceIds,
      totalBaseSalary: 0,
      totalHours: 0,
      totalDays: 0,
      totalIncentive: 0,
      incentiveBreakdowns: [],
      transferredOutToTrainer: Boolean(empIncRes?.transferredOutToTrainer),
      transferredTrainerNames: empIncRes?.transferredTrainerNames || [],
      earnedTotal: 0,
    };
  }

  return {
    empAttendance,
    validAttendanceCount: validEmpAttendance.length,
    invalidAttendanceIds,
    pendingVerificationAttendanceIds,
    rejectedAttendanceIds,
    totalBaseSalary,
    totalHours,
    totalDays,
    totalIncentive,
    incentiveBreakdowns,
    transferredOutToTrainer: Boolean(empIncRes?.transferredOutToTrainer),
    transferredTrainerNames: empIncRes?.transferredTrainerNames || [],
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
  const empUsernameLower = (emp.username || '').trim().toLowerCase();
  const allCashflows = StorageService.getCashflow(storeId);
  const storeEmployees = StorageService.getEmployees(storeId);
  const monthSet = new Set<string>();

  const addValidMonth = (dateStr?: string) => {
    if (!dateStr || dateStr.length < 7) return;
    const ym = dateStr.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym) && ym < targetMonth) {
      monthSet.add(ym);
    }
  };

  // Identifikasi akun training yang default trainer-nya adalah emp
  const linkedTrainingEmpIds = new Set<string>();
  const linkedTrainingEmpNames = new Set<string>();
  storeEmployees.forEach((other) => {
    if (other.id === emp.id || !other.roles.includes('training')) return;
    const matchedTrainer = findTrainerEmployeeForTraining(
      storeEmployees,
      other,
      other.trainingTrainerId,
      other.trainingTrainerName
    );
    if (
      matchedTrainer?.id === emp.id ||
      other.trainingTrainerId === emp.id ||
      (other.trainingTrainerName &&
        (other.trainingTrainerName.trim().toLowerCase() === empNameLower ||
          other.trainingTrainerName.trim().toLowerCase() === empUsernameLower))
    ) {
      linkedTrainingEmpIds.add(other.id);
      if (other.name) linkedTrainingEmpNames.add(other.name.trim().toLowerCase());
    }
  });

  allAttendance.forEach((a) => {
    const aEmpNameLower = (a.employeeName || '').trim().toLowerCase();
    const isDirect = a.employeeId === emp.id || aEmpNameLower === empNameLower;
    const isTrainerOnAtt =
      a.trainingTrainerId === emp.id ||
      (a.trainingTrainerName &&
        (a.trainingTrainerName.trim().toLowerCase() === empNameLower ||
          a.trainingTrainerName.trim().toLowerCase() === empUsernameLower));
    const isLinkedTrainingAtt =
      linkedTrainingEmpIds.has(a.employeeId) || linkedTrainingEmpNames.has(aEmpNameLower);
    if (isDirect || isTrainerOnAtt || isLinkedTrainingAtt) {
      addValidMonth(a.date);
    }
  });

  allSales.forEach((s) => {
    const isDirectMentorOnSale =
      s.trainingMentorId === emp.id ||
      (empNameLower.length > 0 &&
        (s.trainingMentorName || '').trim().toLowerCase() === empNameLower) ||
      Boolean(
        s.trainingMentorsByHost &&
          Object.values(s.trainingMentorsByHost).some(
            (m) =>
              m?.mentorId === emp.id ||
              (empNameLower.length > 0 &&
                (m?.mentorName || '').trim().toLowerCase() === empNameLower)
          )
      );
    const isMatched =
      isDirectMentorOnSale ||
      s.hostIds?.includes(emp.id) ||
      s.hostNames?.some((hn) => hn.toLowerCase().includes(empNameLower)) ||
      s.adminIds?.includes(emp.id) ||
      s.adminId === emp.id ||
      s.adminNames?.some((an) => an.toLowerCase().includes(empNameLower)) ||
      (s.adminName && s.adminName.toLowerCase().includes(empNameLower)) ||
      s.hostIds?.some((hid) => linkedTrainingEmpIds.has(hid)) ||
      s.hostNames?.some((hn) => linkedTrainingEmpNames.has(hn.trim().toLowerCase())) ||
      s.adminIds?.some((aid) => linkedTrainingEmpIds.has(aid)) ||
      (s.adminId && linkedTrainingEmpIds.has(s.adminId));
    if (isMatched) {
      addValidMonth(s.date);
    }
  });

  steamSortirLogs.forEach((l) => {
    if (
      l.employeeIds?.includes(emp.id) ||
      l.employeeNames?.some((en) => en.toLowerCase().includes(empNameLower)) ||
      l.employeeIds?.some((eid) => linkedTrainingEmpIds.has(eid)) ||
      l.employeeNames?.some((en) => linkedTrainingEmpNames.has(en.trim().toLowerCase()))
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

  const unpaidBuckets: MonthlyCarryoverEntry[] = [];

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
    const carryoverBefore = unpaidBuckets.reduce((sum, b) => sum + b.unpaidEnd, 0);

    if (earnedTotal > 0) {
      unpaidBuckets.push({
        month: ym,
        earned: earnedTotal,
        paid: 0,
        carryoverIn: carryoverBefore,
        unpaidEnd: earnedTotal,
      });
    }

    let toApply = Math.max(0, paid);
    for (const bucket of unpaidBuckets) {
      if (toApply <= 0) break;
      if (bucket.unpaidEnd <= 0) continue;
      const applied = Math.min(bucket.unpaidEnd, toApply);
      bucket.paid += applied;
      bucket.unpaidEnd -= applied;
      toApply -= applied;
    }
  });

  const activeChain = unpaidBuckets.filter((b) => b.unpaidEnd > 0);
  const runningCarryover = activeChain.reduce((sum, b) => sum + b.unpaidEnd, 0);

  if (runningCarryover <= 0) {
    return { previousUnpaidCarryover: 0, carryoverBreakdown: [] };
  }

  return {
    previousUnpaidCarryover: runningCarryover,
    carryoverBreakdown: activeChain,
  };
}

export interface CarryoverSettlementResult {
  previousUnpaidCarryover: number;
  carryoverBreakdown: MonthlyCarryoverEntry[];
  settledPreviousCarryover: number;
  remainingGajiPaid: number;
}

/**
 * Mengalokasikan pembayaran gaji di periode berjalan (FIFO dari bulan tertua)
 * untuk melunasi sisa gaji bulan sebelumnya terlebih dahulu.
 * Bulan yang sudah lunas otomatis tidak ditampilkan, dan bulan yang terbayar sebagian
 * hanya menyisakan nominal yang masih belum terbayar.
 */
export function applyGajiPaymentToCarryoverFIFO(
  breakdown: MonthlyCarryoverEntry[],
  gajiPaidInPeriod: number
): CarryoverSettlementResult {
  let toApply = Math.max(0, gajiPaidInPeriod);
  let settledPreviousCarryover = 0;

  const updated: MonthlyCarryoverEntry[] = [];
  for (const entry of breakdown) {
    const unpaidBefore = Math.max(0, entry.unpaidEnd);
    if (unpaidBefore <= 0) continue;

    const applied = Math.min(unpaidBefore, toApply);
    toApply -= applied;
    settledPreviousCarryover += applied;

    const remaining = unpaidBefore - applied;
    if (remaining > 0) {
      updated.push({
        ...entry,
        paid: entry.paid + applied,
        unpaidEnd: remaining,
      });
    }
  }

  const previousUnpaidCarryover = updated.reduce((sum, item) => sum + item.unpaidEnd, 0);

  return {
    previousUnpaidCarryover,
    carryoverBreakdown: updated,
    settledPreviousCarryover,
    remainingGajiPaid: Math.max(0, gajiPaidInPeriod - settledPreviousCarryover),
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
  allSales: SalesRecord[],
  steamSortirLogs: SteamSortirRecord[],
  filterByPeriod: (dateStr: string) => boolean,
  targetMonth?: string
): TraineeSalaryBreakdown[] {
  const empNameLower = (emp.name || '').trim().toLowerCase();
  const empAttendanceAll = allAttendance.filter(
    (a) => a.employeeId === emp.id || a.employeeName?.trim().toLowerCase() === empNameLower
  );
  const storeEmployees = StorageService.getEmployees(storeId);
  const employeesPool = storeEmployees.some((e) => e.id === emp.id)
    ? storeEmployees
    : [emp, ...storeEmployees];
  const invalidAttIdSet = getInvalidAttendanceIdsForSalary({
    attendance: allAttendance,
    sales: allSales,
    employees: employeesPool,
  });
  const unverifiedSets = getUnverifiedAttendanceIdsForSalary({
    attendance: allAttendance,
    steamSortirLogs,
    employees: employeesPool,
  });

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
    let validCount = 0;
    const matchedRecords: AttendanceRecord[] = [];
    const invalidIds: string[] = [];
    const pendingIds: string[] = [];
    const rejectedIds: string[] = [];
    const trainerSet = new Set<string>();

    records.forEach((att) => {
      const names = extractTraineeNamesFromAttendance(att);
      const isInvalid = invalidAttIdSet.has(att.id);
      const isPending = unverifiedSets.pendingIds.has(att.id);
      const isRejected = unverifiedSets.rejectedIds.has(att.id);
      const isExcluded = isInvalid || isPending || isRejected;
      if (traineeKey === '__untagged__') {
        if (names.length > 0) return;
        matchedRecords.push(att);
        if (isInvalid) invalidIds.push(att.id);
        if (isPending) pendingIds.push(att.id);
        if (isRejected) rejectedIds.push(att.id);
        if (isExcluded) return;
        validCount += 1;
        const comp = StorageService.resolveAttendanceCompensation(storeId, att, emp);
        if (comp.salaryType === 'hourly') {
          totalHours += att.hoursWorked || 0;
        } else {
          totalDays += 1;
        }
        baseSalary += comp.shiftCost;
        return;
      }

      const matchCount = names.filter((n) => n.toLowerCase() === traineeKey).length;
      if (matchCount === 0) return;
      const share = matchCount / names.length;
      matchedRecords.push(att);
      if (att.trainingTrainerName?.trim()) {
        trainerSet.add(att.trainingTrainerName.trim());
      }
      if (isInvalid) invalidIds.push(att.id);
      if (isPending) pendingIds.push(att.id);
      if (isRejected) rejectedIds.push(att.id);
      if (isExcluded) return;
      validCount += 1;
      const comp = StorageService.resolveAttendanceCompensation(storeId, att, emp);
      if (comp.salaryType === 'hourly') {
        const hrs = (att.hoursWorked || 0) * share;
        totalHours += hrs;
        baseSalary += Math.round(hrs * comp.salaryRate);
      } else {
        totalDays += share;
        baseSalary += Math.round(comp.salaryRate * share);
      }
    });

    return {
      matchedRecords,
      validCount,
      invalidIds,
      pendingIds,
      rejectedIds,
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

    // Carryover per trainee for targetMonth (FIFO buckets across prior months)
    let rawPreviousUnpaidCarryover = 0;
    let rawCarryoverBreakdown: MonthlyCarryoverEntry[] = [];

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
      const unpaidBuckets: MonthlyCarryoverEntry[] = [];

      sortedPastMonths.forEach((ym) => {
        const mAtt = empAttendanceAll.filter((a) => a.date && a.date.slice(0, 7) === ym);
        const mSlice = evalAttendanceSlice(mAtt, key);
        const mEarned = mSlice.baseSalary;
        const mPaid = empCashflowsAll
          .filter((c) => c.date && c.date.slice(0, 7) === ym && doesPaymentMatchTrainee(c, key))
          .reduce((acc, c) => acc + (c.amount || 0), 0);
        const carryoverBefore = unpaidBuckets.reduce((sum, b) => sum + b.unpaidEnd, 0);

        if (mEarned > 0) {
          unpaidBuckets.push({
            month: ym,
            earned: mEarned,
            paid: 0,
            carryoverIn: carryoverBefore,
            unpaidEnd: mEarned,
          });
        }

        let toApply = Math.max(0, mPaid);
        for (const bucket of unpaidBuckets) {
          if (toApply <= 0) break;
          if (bucket.unpaidEnd <= 0) continue;
          const applied = Math.min(bucket.unpaidEnd, toApply);
          bucket.paid += applied;
          bucket.unpaidEnd -= applied;
          toApply -= applied;
        }
      });

      rawCarryoverBreakdown = unpaidBuckets.filter((b) => b.unpaidEnd > 0);
      rawPreviousUnpaidCarryover = rawCarryoverBreakdown.reduce((sum, b) => sum + b.unpaidEnd, 0);
    }

    const periodPayments = empCashflowsAll.filter((c) => {
      if (!filterByPeriod(c.date)) return false;
      if (isUntagged) return !(c.trainingTraineeName || '').trim();
      return doesPaymentMatchTrainee(c, key);
    });

    // Skip trainees with zero activity in current period and zero carryover and zero payments
    if (
      slice.matchedRecords.length === 0 &&
      rawPreviousUnpaidCarryover === 0 &&
      periodPayments.length === 0
    ) {
      return;
    }

    const totalKasbon = periodPayments
      .filter((c) => isKasbonRecord(c))
      .reduce((acc, c) => acc + (c.amount || 0), 0);
    const rawTotalGajiPaid = periodPayments
      .filter((c) => !isKasbonRecord(c))
      .reduce((acc, c) => acc + (c.amount || 0), 0);

    const settlement = applyGajiPaymentToCarryoverFIFO(rawCarryoverBreakdown, rawTotalGajiPaid);
    const previousUnpaidCarryover = settlement.previousUnpaidCarryover;
    const carryoverBreakdown = settlement.carryoverBreakdown;
    const settledPreviousCarryover = settlement.settledPreviousCarryover;
    const totalGajiPaid = settlement.remainingGajiPaid;

    const totalPaid = totalGajiPaid + totalKasbon;
    const currentPeriodSalary = slice.baseSalary;
    const totalGrandSalary = currentPeriodSalary + previousUnpaidCarryover;
    const remainingUnpaid = totalGrandSalary - totalPaid;

    let paymentStatus: 'paid' | 'partial' | 'unpaid' | 'kasbon_exceeded' = 'unpaid';
    if (remainingUnpaid < 0) paymentStatus = 'kasbon_exceeded';
    else if (
      remainingUnpaid === 0 &&
      (totalGrandSalary > 0 || totalPaid > 0 || settledPreviousCarryover > 0)
    )
      paymentStatus = 'paid';
    else if (totalPaid > 0) paymentStatus = 'partial';

    results.push({
      traineeName: displayName,
      isUntagged,
      trainerNames: slice.trainerNames,
      attendanceCount: slice.validCount,
      totalHours: slice.totalHours,
      totalDays: slice.totalDays,
      totalBaseSalary: slice.baseSalary,
      totalIncentive: 0,
      currentPeriodSalary,
      previousUnpaidCarryover,
      settledPreviousCarryover,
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
      invalidAttendanceIds: slice.invalidIds,
      pendingVerificationAttendanceIds: slice.pendingIds,
      rejectedAttendanceIds: slice.rejectedIds,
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

  const rawCarryover = options?.targetMonth
    ? calculatePreviousMonthsUnpaidCarryover(
        storeId,
        emp,
        allAttendance,
        allSales,
        steamSortirLogs,
        options.targetMonth
      )
    : { previousUnpaidCarryover: 0, carryoverBreakdown: [] };

  const rawPaymentSummary = StorageService.getEmployeeSalaryPaymentSummary(
    storeId,
    emp.id,
    0,
    filterByPeriod
  );

  const settlement = applyGajiPaymentToCarryoverFIFO(
    rawCarryover.carryoverBreakdown,
    rawPaymentSummary.totalGajiPaid
  );

  const previousUnpaidCarryover = settlement.previousUnpaidCarryover;
  const carryoverBreakdown = settlement.carryoverBreakdown;
  const settledPreviousCarryover = settlement.settledPreviousCarryover;
  const totalGajiPaid = settlement.remainingGajiPaid;
  const totalKasbon = rawPaymentSummary.totalKasbon;
  const totalPaid = totalGajiPaid + totalKasbon;
  const hasKasbon = rawPaymentSummary.hasKasbon;

  const currentPeriodSalary = periodResult.earnedTotal;
  const totalGrandSalary = currentPeriodSalary + previousUnpaidCarryover;
  const remainingUnpaid = totalGrandSalary - totalPaid;

  let paymentStatus: 'paid' | 'partial' | 'unpaid' | 'kasbon_exceeded' = 'unpaid';
  if (remainingUnpaid < 0) {
    paymentStatus = 'kasbon_exceeded';
  } else if (
    remainingUnpaid === 0 &&
    (totalGrandSalary > 0 || totalPaid > 0 || settledPreviousCarryover > 0)
  ) {
    paymentStatus = 'paid';
  } else if (totalPaid > 0) {
    paymentStatus = 'partial';
  }

  const traineeBreakdowns = buildTraineeBreakdowns(
    storeId,
    emp,
    allAttendance,
    allSales,
    steamSortirLogs,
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
    settledPreviousCarryover,
    carryoverBreakdown,
    totalGrandSalary,
    attendanceCount: periodResult.validAttendanceCount,
    attendanceRecords: periodResult.empAttendance,
    invalidAttendanceIds: periodResult.invalidAttendanceIds,
    pendingVerificationAttendanceIds: periodResult.pendingVerificationAttendanceIds,
    rejectedAttendanceIds: periodResult.rejectedAttendanceIds,
    incentiveBreakdowns: periodResult.incentiveBreakdowns,
    traineeBreakdowns,
    transferredOutToTrainer: periodResult.transferredOutToTrainer,
    transferredTrainerNames: periodResult.transferredTrainerNames,
    totalPaid,
    totalGajiPaid,
    totalKasbon,
    hasKasbon,
    remainingUnpaid,
    paymentStatus,
    payments: rawPaymentSummary.payments,
  };
}
