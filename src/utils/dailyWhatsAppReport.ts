import {
  AttendanceRecord,
  BallInventory,
  Employee,
  RoleSalaryIncentiveConfig,
  SalesRecord,
  ShiftAssignmentSlot,
  ShiftOperationalHours,
  ShiftPeriodKey,
  ShiftSwapRequest,
  SteamSortirRecord,
  StoreShiftSchedule,
  UserRole,
} from '../types';
import { StorageService } from '../services/storage';
import { formatNumber, formatRupiah } from './formatters';
import {
  DEFAULT_OPERATIONAL_HOURS,
  SHIFT_PERIODS_ORDER,
  getEffectiveSlotsForDate,
  parseTimeToMinutes,
} from './shiftSchedule';
import {
  getInvalidAttendanceIdsForSalary,
  getUnverifiedAttendanceIdsForSalary,
} from './attendanceAudit';
import { evaluateStoreIncentivesForPeriod } from './incentiveCalculator';

export const OWNER_WA_GROUP_LINK =
  'https://chat.whatsapp.com/IEBseBuKXSo9oo5GxOELLV?s=cl&p=a&iam=2';

export const BALL_HPP_START_DATE = '2026-11-26';

export interface DailyReportSessionItem {
  id: string;
  shiftKey: ShiftPeriodKey | 'non_live' | 'umum';
  shiftShortLabel: string;
  shiftLabel: string;
  channelLabel: string;
  durationHours: number;
  hosts: string[];
  admins: string[];
  omzet: number;
  pcsSold: number;
  packagesSold: number;
  hppPenjualan: number;
  adsUsed: number;
  coinUsed: number;
  adsAndCoin: number;
  returnAmount: number;
  adminFee: number;
  serviceFee: number;
  gajiPokok: number;
  incentiveHostAdmin: number;
  modalHpp: number;
  profit: number;
  createdAt?: string;
}

export interface DailyWhatsAppReportSummary {
  dateStr: string;
  formattedDate: string;
  monthPrefix: string;
  monthLabel: string;
  storeName: string;
  ownerName: string;
  shiftSummaryText: string;
  totalDurationHours: number;
  durationText: string;
  hosts: string[];
  hostText: string;
  admins: string[];
  adminText: string;
  totalOmzet: number;
  totalPcsSold: number;
  totalPackagesSold: number;
  totalHppPenjualan: number;
  totalAdsUsed: number;
  totalCoinUsed: number;
  totalAdsAndCoin: number;
  isEstimateReturn: boolean;
  estimateReturnPct: number;
  dailyReturnAmount: number;
  dailyAdminFee: number;
  dailyServiceFee: number;
  dailyGajiPokok: number;
  dailyIncentiveHostAdmin: number;
  dailyModalHpp: number;
  dailyProfit: number;
  hppBalStartDate: string;
  hppBalStartBallId: string;
  hppBalPerPcs: number;
  hppBalCount: number;
  hppBalTotalPcs: number;
  monthlyOmzet: number;
  monthlyPcsSold: number;
  monthlyPackagesSold: number;
  monthlyHppPenjualan: number;
  monthlyAdsUsed: number;
  monthlyCoinUsed: number;
  monthlyAdsAndCoin: number;
  monthlyReturnAmount: number;
  monthlyAdminFee: number;
  monthlyServiceFee: number;
  monthlyGajiPokok: number;
  monthlyIncentiveHostAdmin: number;
  monthlyModalHpp: number;
  monthlyProfit: number;
  sessions: DailyReportSessionItem[];
}

export function parseLocalDateStart(dateStr: string): Date {
  const parts = (dateStr || '').split('-').map((n) => parseInt(n, 10));
  if (parts.length === 3 && parts[0] && parts[1] && parts[2]) {
    return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
  }
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
}

function addDaysToYmd(ymd: string, deltaDays: number): string {
  const dt = parseLocalDateStart(ymd);
  dt.setDate(dt.getDate() + deltaDays);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function sortBallsChronologically(balls: BallInventory[]): BallInventory[] {
  return [...balls].sort((a, b) => {
    const da = (a.date || '').trim().slice(0, 10);
    const db = (b.date || '').trim().slice(0, 10);
    if (da !== db) return da.localeCompare(db);
    const ca = a.createdAt || '';
    const cb = b.createdAt || '';
    if (ca !== cb) return ca.localeCompare(cb);
    return (a.id || '').localeCompare(b.id || '');
  });
}

export function formatFullDateIndo(dateStr: string): string {
  if (!dateStr) return '-';
  try {
    const dt = parseLocalDateStart(dateStr);
    return new Intl.DateTimeFormat('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(dt);
  } catch {
    return dateStr;
  }
}

export function formatMonthYearIndo(dateStr: string): string {
  if (!dateStr) return '-';
  try {
    const dt = parseLocalDateStart(dateStr);
    return new Intl.DateTimeFormat('id-ID', {
      month: 'long',
      year: 'numeric',
    }).format(dt);
  } catch {
    return dateStr.slice(0, 7);
  }
}

export function formatDurationHours(hours: number): string {
  const safe = Math.max(0, Math.round((hours || 0) * 100) / 100);
  if (safe <= 0) return '-';
  const formatted = Number.isInteger(safe)
    ? String(safe)
    : safe.toFixed(1).replace('.', ',');
  return `${formatted} Jam`;
}

export function calculateSalesHppPerPcs(omzet: number, pcsSold: number): number {
  if (!pcsSold || pcsSold <= 0 || !omzet || omzet <= 0) return 0;
  return Math.round(omzet / pcsSold);
}

export function getLatestSalesDate(storeId: string): string | null {
  const sales = StorageService.getSales(storeId);
  let latest: string | null = null;
  sales.forEach((s) => {
    if (s.isDeleted) return;
    const d = (s.date || '').trim().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
    if (!latest || d > latest) {
      latest = d;
    }
  });
  return latest;
}

function uniqueCleanNames(names: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  names.forEach((raw) => {
    const cleaned = (raw || '').trim();
    if (!cleaned) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    result.push(cleaned);
  });
  return result;
}

function getShiftShortName(
  shiftKey: ShiftPeriodKey | 'non_live' | 'umum',
  hoursMap?: ShiftOperationalHours
): string {
  if (shiftKey === 'pagi' || shiftKey === 'siang' || shiftKey === 'malam') {
    const customLabel = hoursMap?.[shiftKey]?.label?.trim();
    if (customLabel) return customLabel;
    if (shiftKey === 'pagi') return 'Pagi';
    if (shiftKey === 'siang') return 'Siang';
    return 'Malam';
  }
  if (shiftKey === 'non_live') return 'Non-Live';
  return 'Umum';
}

function formatShiftSlotLabel(
  shiftKey: ShiftPeriodKey,
  hoursMap: ShiftOperationalHours
): string {
  const cfg = hoursMap[shiftKey] || DEFAULT_OPERATIONAL_HOURS[shiftKey];
  const shortName = getShiftShortName(shiftKey, hoursMap);
  const label = shortName.toLowerCase().startsWith('shift')
    ? shortName
    : `Shift ${shortName}`;
  if (cfg?.start && cfg?.end) {
    return `${label} (${cfg.start} - ${cfg.end})`;
  }
  return label;
}

function normalizeToken(val?: string | null): string {
  return (val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildStaffIdentifiers(
  ids: Array<string | undefined | null>,
  names: Array<string | undefined | null>,
  employees: Employee[]
): { idSet: Set<string>; nameSet: Set<string> } {
  const idSet = new Set<string>();
  const nameSet = new Set<string>();

  ids.forEach((rawId) => {
    const id = (rawId || '').trim();
    if (!id) return;
    idSet.add(id);
    const emp = employees.find((e) => e.id === id);
    if (emp) {
      const n = normalizeToken(emp.name);
      const u = normalizeToken(emp.username);
      if (n) nameSet.add(n);
      if (u) nameSet.add(u);
    }
  });

  names.forEach((rawName) => {
    const n = normalizeToken(rawName);
    if (!n) return;
    nameSet.add(n);
    const emp = employees.find(
      (e) => normalizeToken(e.name) === n || normalizeToken(e.username) === n
    );
    if (emp) {
      idSet.add(emp.id);
      const en = normalizeToken(emp.name);
      const eu = normalizeToken(emp.username);
      if (en) nameSet.add(en);
      if (eu) nameSet.add(eu);
    }
  });

  return { idSet, nameSet };
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function identifiersIntersect(
  a: { idSet: Set<string>; nameSet: Set<string> },
  b: { idSet: Set<string>; nameSet: Set<string> }
): boolean {
  for (const id of a.idSet) {
    if (b.idSet.has(id)) return true;
  }
  for (const name of a.nameSet) {
    if (b.nameSet.has(name)) return true;
  }
  // Fallback whole-word boundary check for labels like "Rani (Training)"
  for (const nameA of a.nameSet) {
    if (nameA.length < 3) continue;
    for (const nameB of b.nameSet) {
      if (nameB.length < 3) continue;
      const reB = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(nameB)}(?:$|[^a-z0-9])`, 'i');
      const reA = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(nameA)}(?:$|[^a-z0-9])`, 'i');
      if (reB.test(nameA) || reA.test(nameB)) {
        return true;
      }
    }
  }
  return false;
}

function matchesSlotHost(
  slot: ShiftAssignmentSlot,
  staffIds: Array<string | undefined | null>,
  staffNames: Array<string | undefined | null>,
  employees: Employee[]
): boolean {
  const slotHost = buildStaffIdentifiers(
    [slot.primaryEmployeeId],
    [slot.primaryStaffName],
    employees
  );
  if (slotHost.idSet.size === 0 && slotHost.nameSet.size === 0) return false;
  const target = buildStaffIdentifiers(staffIds, staffNames, employees);
  return identifiersIntersect(slotHost, target);
}

function matchesSlotAdmin(
  slot: ShiftAssignmentSlot,
  staffIds: Array<string | undefined | null>,
  staffNames: Array<string | undefined | null>,
  employees: Employee[]
): boolean {
  const slotAdmin = buildStaffIdentifiers(
    [slot.adminEmployeeId],
    [slot.adminStaffName],
    employees
  );
  if (slotAdmin.idSet.size === 0 && slotAdmin.nameSet.size === 0) return false;
  const target = buildStaffIdentifiers(staffIds, staffNames, employees);
  return identifiersIntersect(slotAdmin, target);
}

function inferShiftFromCreatedAt(
  createdAt: string | undefined,
  hoursMap: ShiftOperationalHours,
  activeSlots: ShiftAssignmentSlot[]
): ShiftPeriodKey {
  const dt = createdAt ? new Date(createdAt) : null;
  if (!dt || Number.isNaN(dt.getTime())) {
    return activeSlots[0]?.shift || 'pagi';
  }
  const mins = dt.getHours() * 60 + dt.getMinutes();

  const candidateOrder: ShiftPeriodKey[] =
    activeSlots.length > 0
      ? activeSlots.map((s) => s.shift)
      : [...SHIFT_PERIODS_ORDER];

  for (const shiftKey of candidateOrder) {
    const cfg = hoursMap[shiftKey] || DEFAULT_OPERATIONAL_HOURS[shiftKey];
    const startMin = parseTimeToMinutes(cfg.start, false);
    const endMin = parseTimeToMinutes(cfg.end, true);
    if (endMin > startMin) {
      if (mins >= startMin && mins < endMin) return shiftKey;
    } else {
      // Overnight shift e.g. 18:00 - 02:00
      if (mins >= startMin || mins < endMin) return shiftKey;
    }
  }

  const pagiStart = parseTimeToMinutes(hoursMap.pagi?.start || '06:00', false);
  const pagiEnd = parseTimeToMinutes(hoursMap.pagi?.end || '12:00', true);
  const siangStart = parseTimeToMinutes(hoursMap.siang?.start || '12:00', false);
  const siangEnd = parseTimeToMinutes(hoursMap.siang?.end || '18:00', true);

  if (mins >= pagiStart && mins < pagiEnd) return 'pagi';
  if (mins >= siangStart && mins < siangEnd) return 'siang';
  return 'malam';
}

function resolveSaleShift(
  sale: SalesRecord,
  activeAssignedSlots: ShiftAssignmentSlot[],
  hoursMap: ShiftOperationalHours,
  employees: Employee[]
): {
  shiftKey: ShiftPeriodKey | 'non_live' | 'umum';
  shiftShortLabel: string;
  shiftLabel: string;
} {
  const buildShiftResult = (shiftKey: ShiftPeriodKey) => ({
    shiftKey,
    shiftShortLabel: getShiftShortName(shiftKey, hoursMap),
    shiftLabel: formatShiftSlotLabel(shiftKey, hoursMap),
  });

  const notesLower = (sale.notes || '').toLowerCase();

  // 1. Explicit "shift pagi/siang/malam" in notes
  for (const key of SHIFT_PERIODS_ORDER) {
    const explicitShiftRegex = new RegExp(`\\bshift\\s+${key}\\b`, 'i');
    if (explicitShiftRegex.test(notesLower)) {
      return buildShiftResult(key);
    }
  }

  const hostIds = sale.hostIds || [];
  const hostNames = sale.hostNames || [];
  const adminIds = [...(sale.adminIds || []), sale.adminId || ''].filter(Boolean);
  const adminNames = [...(sale.adminNames || []), sale.adminName || ''].filter(Boolean);

  // 2. Match HOST first against scheduled slot primaryStaff (never polluted by shared Admin!)
  const matchingHostSlots = activeAssignedSlots.filter((slot) =>
    matchesSlotHost(slot, hostIds, hostNames, employees)
  );

  if (matchingHostSlots.length === 1) {
    return buildShiftResult(matchingHostSlots[0].shift);
  }

  if (matchingHostSlots.length > 1) {
    // If same host works multiple shifts (e.g. shellyafany / Owner), check notes or Admin first
    for (const slot of matchingHostSlots) {
      const customLabel = (hoursMap[slot.shift]?.label || '').trim().toLowerCase();
      const keyRegex = new RegExp(`\\b${slot.shift}\\b`, 'i');
      if (keyRegex.test(notesLower) || (customLabel && notesLower.includes(customLabel))) {
        return buildShiftResult(slot.shift);
      }
    }
    const narrowedByAdmin = matchingHostSlots.filter((slot) =>
      matchesSlotAdmin(slot, adminIds, adminNames, employees)
    );
    if (narrowedByAdmin.length === 1) {
      return buildShiftResult(narrowedByAdmin[0].shift);
    }
    const pool = narrowedByAdmin.length > 0 ? narrowedByAdmin : matchingHostSlots;
    const inferred = inferShiftFromCreatedAt(sale.createdAt, hoursMap, pool);
    return buildShiftResult(inferred);
  }

  // 3. Fallback: try training mentor or recordedBy as host if hostIds/hostNames didn't match
  const mentorSlots = activeAssignedSlots.filter((slot) =>
    matchesSlotHost(
      slot,
      [sale.trainingMentorId, sale.recordedById],
      [sale.trainingMentorName, sale.recordedBy],
      employees
    )
  );
  if (mentorSlots.length === 1) {
    return buildShiftResult(mentorSlots[0].shift);
  }

  // 4. Fallback: shift keyword in notes
  for (const key of SHIFT_PERIODS_ORDER) {
    const customLabel = (hoursMap[key]?.label || '').trim().toLowerCase();
    const keyRegex = new RegExp(`\\b${key}\\b`, 'i');
    if (keyRegex.test(notesLower) || (customLabel && notesLower.includes(customLabel))) {
      return buildShiftResult(key);
    }
  }

  // 5. Fallback: match Admin ONLY if sale has no host match and exactly 1 scheduled slot matches
  if (hostIds.length === 0 && hostNames.length === 0) {
    const adminSlots = activeAssignedSlots.filter((slot) =>
      matchesSlotAdmin(slot, adminIds, adminNames, employees)
    );
    if (adminSlots.length === 1) {
      return buildShiftResult(adminSlots[0].shift);
    }
  }

  if (sale.salesType === 'non_live') {
    return {
      shiftKey: 'non_live',
      shiftShortLabel: 'Non-Live',
      shiftLabel: 'Non-Live / Reguler',
    };
  }

  const inferred = inferShiftFromCreatedAt(sale.createdAt, hoursMap, activeAssignedSlots);
  return buildShiftResult(inferred);
}

function getAttendanceRoleSet(att: AttendanceRecord, emp?: Employee): string[] {
  const raw = (att.role || '')
    .split(',')
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);
  const exec = (att.rolesExecuted || []).map((r) => String(r).toLowerCase());
  const combined = Array.from(new Set([...raw, ...exec]));
  if (combined.length > 0) return combined;
  return (emp?.roles || []).map((r) => String(r).toLowerCase());
}

function isSortirOrSteamAttendance(att: AttendanceRecord, emp?: Employee): boolean {
  const attRoleStr = (att.role || '').toLowerCase();
  const rolesExec = (att.rolesExecuted || []).map((r) => String(r).toLowerCase());
  return Boolean(
    attRoleStr.includes('sortir') ||
      attRoleStr.includes('steam') ||
      attRoleStr.includes('bongkar_ball') ||
      rolesExec.includes('sortir') ||
      rolesExec.includes('steam') ||
      rolesExec.includes('bongkar_ball') ||
      (!att.role &&
        emp &&
        emp.roles.length > 0 &&
        emp.roles.every((r) => r === 'sortir' || r === 'steam' || r === 'bongkar_ball'))
  );
}

function allocateAmountByWeights(totalAmount: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  if (totalAmount === 0) return new Array(n).fill(0);

  const safeWeights = weights.map((w) => Math.max(0, Number(w) || 0));
  let sumW = safeWeights.reduce((acc, w) => acc + w, 0);
  const effectiveWeights = sumW > 0 ? safeWeights : new Array(n).fill(1);
  if (sumW <= 0) sumW = n;

  const exacts = effectiveWeights.map((w) => (totalAmount * w) / sumW);
  const floors = exacts.map((v) => Math.trunc(v));
  const currentSum = floors.reduce((acc, v) => acc + v, 0);
  let remainder = totalAmount - currentSum;

  if (remainder !== 0) {
    const step = remainder > 0 ? 1 : -1;
    const order = exacts
      .map((val, idx) => ({ idx, frac: Math.abs(val - Math.trunc(val)), weight: effectiveWeights[idx] }))
      .sort((a, b) => {
        if (b.frac !== a.frac) return b.frac - a.frac;
        return b.weight - a.weight;
      });
    let cursor = 0;
    while (remainder !== 0 && order.length > 0) {
      const targetIdx = order[cursor % order.length].idx;
      floors[targetIdx] += step;
      remainder -= step;
      cursor += 1;
    }
  }

  return floors;
}

function computeHostAndAdminIncentives(params: {
  employees: Employee[];
  validPeriodAttendance: AttendanceRecord[];
  periodSales: SalesRecord[];
  periodSteamSortirLogs: SteamSortirRecord[];
  roleConfigs: Partial<Record<UserRole, RoleSalaryIncentiveConfig>>;
  requireActivityForFixed: boolean;
}): number {
  const {
    employees,
    validPeriodAttendance,
    periodSales,
    periodSteamSortirLogs,
    roleConfigs,
    requireActivityForFixed,
  } = params;

  const incentiveMap = evaluateStoreIncentivesForPeriod(
    employees,
    validPeriodAttendance,
    periodSales,
    periodSteamSortirLogs,
    {
      requireActivityForFixedAndStoreBonus: requireActivityForFixed,
      roleConfigs,
    }
  );

  let total = 0;
  incentiveMap.forEach((res) => {
    res.incentiveBreakdowns.forEach((line) => {
      if (
        line.role === 'host' ||
        line.role === 'admin_toko' ||
        (line.role === 'trainer' && !line.isHppIncentive)
      ) {
        total += line.amount || 0;
      }
    });
  });

  return Math.round(total);
}

function computeOperationalBaseSalaryEntries(params: {
  storeId: string;
  employees: Employee[];
  validAttendance: AttendanceRecord[];
}): Array<{ att: AttendanceRecord; emp: Employee; shiftCost: number }> {
  const { storeId, employees, validAttendance } = params;
  const entries: Array<{ att: AttendanceRecord; emp: Employee; shiftCost: number }> = [];
  const countedAttIds = new Set<string>();

  employees.forEach((emp) => {
    const empNameLower = (emp.name || '').trim().toLowerCase();
    const empAtts = validAttendance.filter(
      (a) =>
        a.employeeId === emp.id ||
        (empNameLower.length > 0 && (a.employeeName || '').trim().toLowerCase() === empNameLower)
    );
    empAtts.forEach((att) => {
      if (att.id && countedAttIds.has(att.id)) return;
      if (isSortirOrSteamAttendance(att, emp)) return;
      if (att.id) countedAttIds.add(att.id);
      const comp = StorageService.resolveAttendanceCompensation(storeId, att, emp);
      if (comp.shiftCost > 0) {
        entries.push({ att, emp, shiftCost: comp.shiftCost });
      }
    });
  });

  // Fallback for attendance records whose employee is no longer in active employees list
  validAttendance.forEach((att) => {
    if (att.id && countedAttIds.has(att.id)) return;
    if (isSortirOrSteamAttendance(att, undefined)) return;
    if (att.id) countedAttIds.add(att.id);
    const comp = StorageService.resolveAttendanceCompensation(storeId, att, undefined);
    if (comp.shiftCost > 0) {
      entries.push({
        att,
        emp: {
          id: att.employeeId || att.id,
          storeId,
          name: att.employeeName || 'Pegawai',
          username: '',
          roles: [],
          salaryType: comp.salaryType,
          salaryRate: comp.salaryRate,
          incentiveConfigs: {},
          isActive: true,
          createdAt: att.createdAt || '',
        },
        shiftCost: comp.shiftCost,
      });
    }
  });

  return entries;
}

const SHIFT_ORDER: Record<string, number> = {
  pagi: 1,
  siang: 2,
  malam: 3,
  non_live: 4,
  umum: 5,
};

export function buildDailyWhatsAppReportData(params: {
  storeId: string;
  storeName: string;
  ownerName: string;
  dateStr: string;
  startBallId?: string;
}): DailyWhatsAppReportSummary {
  const { storeId, storeName, ownerName, dateStr } = params;

  const store = StorageService.getStoreById(storeId);
  const allSales = StorageService.getSales(storeId).filter((s) => !s.isDeleted);
  const allAttendance = StorageService.getAttendance(storeId);
  const allSteamSortirLogs = StorageService.getSteamSortir(storeId);
  const allReturns = StorageService.getReturns(storeId);
  const allInventory = StorageService.getInventory(storeId);
  const employees = StorageService.getEmployees(storeId);
  const roleConfigs = StorageService.getRoleConfigs(storeId);
  const schedule: StoreShiftSchedule = StorageService.getShiftSchedule(storeId);
  const swapRequests: ShiftSwapRequest[] = StorageService.getShiftSwapRequests(storeId);

  const isEstimateReturn = store?.settings?.returnMechanism === 'estimate';
  const estimateReturnPct = store?.settings?.estimateReturnPercentage ?? 3.0;

  const invalidAttIdSet = getInvalidAttendanceIdsForSalary({
    attendance: allAttendance,
    sales: allSales,
    employees,
  });
  const unverifiedSets = getUnverifiedAttendanceIdsForSalary({
    attendance: allAttendance,
    steamSortirLogs: allSteamSortirLogs,
    employees,
  });
  const isValidAtt = (att: AttendanceRecord) =>
    !invalidAttIdSet.has(att.id) && !unverifiedSets.excludedIds.has(att.id);

  const hoursMap = schedule.operationalHours || DEFAULT_OPERATIONAL_HOURS;
  const targetDateStart = parseLocalDateStart(dateStr);
  const effectiveSlotsForDay = getEffectiveSlotsForDate(
    schedule,
    swapRequests,
    targetDateStart
  ).sort((a, b) => (SHIFT_ORDER[a.shift] || 9) - (SHIFT_ORDER[b.shift] || 9));

  const activeAssignedSlots = effectiveSlotsForDay.filter(
    (slot) =>
      !slot.isLibur &&
      (Boolean(slot.primaryStaffName?.trim()) || Boolean(slot.adminStaffName?.trim()))
  );
  const allSlotsLibur =
    effectiveSlotsForDay.length > 0 && effectiveSlotsForDay.every((s) => s.isLibur);

  const normalizedDateStr = (dateStr || '').trim().slice(0, 10);
  const monthPrefix = normalizedDateStr.slice(0, 7);
  const monthLabel = formatMonthYearIndo(normalizedDateStr);

  // Daily slices
  const daySales = allSales.filter(
    (s) => (s.date || '').trim().slice(0, 10) === normalizedDateStr
  );
  const dayAttendance = allAttendance.filter(
    (a) => (a.date || '').trim().slice(0, 10) === normalizedDateStr
  );
  const validDayAttendance = dayAttendance.filter(isValidAtt);
  const daySteamSortirLogs = allSteamSortirLogs.filter(
    (l) => (l.date || '').trim().slice(0, 10) === normalizedDateStr
  );
  const dayReturns = allReturns.filter(
    (r) => (r.date || '').trim().slice(0, 10) === normalizedDateStr
  );

  // Monthly slices (month-to-date: dari tanggal 1 bulan terkait s.d. normalizedDateStr)
  const isMonthToDate = (d?: string) => {
    const norm = (d || '').trim().slice(0, 10);
    return Boolean(norm && norm.slice(0, 7) === monthPrefix && norm <= normalizedDateStr);
  };
  const monthSales = allSales.filter((s) => isMonthToDate(s.date));
  const validMonthAttendance = allAttendance.filter(
    (a) => isMonthToDate(a.date) && isValidAtt(a)
  );
  const monthSteamSortirLogs = allSteamSortirLogs.filter((l) => isMonthToDate(l.date));
  const monthReturns = allReturns.filter((r) => isMonthToDate(r.date));

  // Tentukan ball awal perhitungan HPP (sesuai setting Owner, default mulai 26 Nov 2026)
  const chronologicalBalls = sortBallsChronologically(allInventory);
  const configuredStartBallId =
    params.startBallId !== undefined
      ? params.startBallId
      : store?.settings?.reportHppStartBallId || '';
  const selectedStartBall = configuredStartBallId
    ? chronologicalBalls.find((b) => b.id === configuredStartBallId)
    : undefined;
  const effectiveHppStartDate = selectedStartBall
    ? (selectedStartBall.date || '').trim().slice(0, 10) || BALL_HPP_START_DATE
    : (store?.settings?.reportHppStartDate || '').trim().slice(0, 10) || BALL_HPP_START_DATE;
  const startBallIdx = selectedStartBall
    ? chronologicalBalls.findIndex((b) => b.id === selectedStartBall.id)
    : -1;
  const includedBalls =
    startBallIdx >= 0
      ? chronologicalBalls.slice(startBallIdx)
      : chronologicalBalls.filter((b) => {
          const norm = (b.date || '').trim().slice(0, 10);
          return Boolean(norm && norm >= effectiveHppStartDate);
        });

  // HPP Moving Average terhitung mulai ball awal yang dipilih:
  // - Ball awal aktif sejak tanggal ball awal tersebut masuk (misal tgl 1: 8jt / 200 = 40rb)
  // - Setiap ball baru berikutnya yang masuk pada tanggal T baru dihitung pada tanggal T+1:
  //   HPP baru = ((sisa ball lama * HPP lama) + harga ball baru) / (sisa ball lama + pcs ball baru)
  const getBallTotalPcs = (b: BallInventory): number =>
    Math.max(0, Number(b.pcsCount ?? b.pcsTotal) || 0);

  const getBallTotalCost = (b: BallInventory): number => {
    const partsCost =
      (Number(b.modalPrice) || 0) +
      (Number(b.shippingCost) || 0) +
      (Number(b.steamCost) || 0) +
      (Number(b.sortirCost) || 0);
    if (partsCost > 0) return partsCost;
    const pcs = getBallTotalPcs(b);
    return pcs > 0 && b.hppPerPcs ? Math.round(Number(b.hppPerPcs) * pcs) : 0;
  };

  const firstBallDate =
    includedBalls.length > 0
      ? (includedBalls[0].date || '').trim().slice(0, 10) || effectiveHppStartDate
      : effectiveHppStartDate;

  const invByDate = new Map<string, BallInventory[]>();
  includedBalls.forEach((b) => {
    const norm = (b.date || '').trim().slice(0, 10);
    if (!norm || norm < firstBallDate) return;
    const arr = invByDate.get(norm) || [];
    arr.push(b);
    invByDate.set(norm, arr);
  });

  const salesPcsByDate = new Map<string, number>();
  allSales.forEach((s) => {
    const norm = (s.date || '').trim().slice(0, 10);
    if (!norm || norm < firstBallDate) return;
    salesPcsByDate.set(norm, (salesPcsByDate.get(norm) || 0) + (Number(s.pcsSold) || 0));
  });

  const hppByDate = new Map<string, number>();
  const remainingStockBeforeSalesByDate = new Map<string, number>();

  if (includedBalls.length > 0 && normalizedDateStr >= firstBallDate) {
    let remainingPcs = 0;
    let currentHpp = 0;
    let cursorDate = firstBallDate;

    while (cursorDate <= normalizedDateStr) {
      if (cursorDate === firstBallDate) {
        // Seed stok & HPP dari ball awal
        const initialBalls = invByDate.get(firstBallDate) || [];
        const initPcs = initialBalls.reduce((acc, b) => acc + getBallTotalPcs(b), 0);
        const initCost = initialBalls.reduce((acc, b) => acc + getBallTotalCost(b), 0);
        if (initPcs > 0) {
          currentHpp = Math.round(initCost / initPcs);
          remainingPcs = initPcs;
        }
      } else {
        const prevDate = addDaysToYmd(cursorDate, -1);
        if (prevDate > firstBallDate) {
          const prevBalls = invByDate.get(prevDate) || [];
          if (prevBalls.length > 0) {
            const addedPcs = prevBalls.reduce((acc, b) => acc + getBallTotalPcs(b), 0);
            const addedCost = prevBalls.reduce((acc, b) => acc + getBallTotalCost(b), 0);
            const denominator = remainingPcs + addedPcs;
            if (denominator > 0) {
              currentHpp = Math.round((remainingPcs * currentHpp + addedCost) / denominator);
            }
            remainingPcs = denominator;
          }
        }
      }

      hppByDate.set(cursorDate, currentHpp);
      remainingStockBeforeSalesByDate.set(cursorDate, remainingPcs);

      const soldOnCursor = Math.max(0, salesPcsByDate.get(cursorDate) || 0);
      remainingPcs = Math.max(0, remainingPcs - soldOnCursor);
      cursorDate = addDaysToYmd(cursorDate, 1);
    }
  }

  const getHppPerPcsForSaleDate = (saleDate: string): number => {
    const targetDate = (saleDate || '').trim().slice(0, 10);
    if (!targetDate || targetDate < firstBallDate) return 0;
    return hppByDate.get(targetDate) || 0;
  };

  const ballsActivatedOnReport =
    normalizedDateStr >= firstBallDate
      ? includedBalls.filter((b) => {
          const norm = (b.date || '').trim().slice(0, 10);
          return Boolean(
            norm && (norm === firstBallDate || (norm > firstBallDate && norm < normalizedDateStr))
          );
        })
      : [];
  const hppBalPerPcs = getHppPerPcsForSaleDate(normalizedDateStr);
  const hppBalCount = ballsActivatedOnReport.length;
  const hppBalTotalPcs = remainingStockBeforeSalesByDate.get(normalizedDateStr) || 0;

  // Group daily sales by shift key aligned with the app schedule on dateStr
  const salesByShift = new Map<
    ShiftPeriodKey | 'non_live' | 'umum',
    {
      shiftKey: ShiftPeriodKey | 'non_live' | 'umum';
      shiftShortLabel: string;
      shiftLabel: string;
      sales: SalesRecord[];
    }
  >();

  // Seed with scheduled active shifts on dateStr first
  activeAssignedSlots.forEach((slot) => {
    salesByShift.set(slot.shift, {
      shiftKey: slot.shift,
      shiftShortLabel: getShiftShortName(slot.shift, hoursMap),
      shiftLabel: formatShiftSlotLabel(slot.shift, hoursMap),
      sales: [],
    });
  });

  // Match each sale into its corresponding shift bucket by host name & schedule
  daySales.forEach((sale) => {
    const resolved = resolveSaleShift(sale, activeAssignedSlots, hoursMap, employees);
    const existing = salesByShift.get(resolved.shiftKey);
    if (existing) {
      existing.sales.push(sale);
    } else {
      salesByShift.set(resolved.shiftKey, {
        shiftKey: resolved.shiftKey,
        shiftShortLabel: resolved.shiftShortLabel,
        shiftLabel: resolved.shiftLabel,
        sales: [sale],
      });
    }
  });

  const sortedGroups = Array.from(salesByShift.values()).sort(
    (a, b) => (SHIFT_ORDER[a.shiftKey] || 9) - (SHIFT_ORDER[b.shiftKey] || 9)
  );

  // Daily totals
  const totalOmzet = daySales.reduce((acc, s) => acc + (Number(s.omzet) || 0), 0);
  const totalPcsSold = daySales.reduce((acc, s) => acc + (Number(s.pcsSold) || 0), 0);
  const totalPackagesSold = daySales.reduce((acc, s) => acc + (Number(s.packagesSold) || 0), 0);
  const totalHppPenjualan = calculateSalesHppPerPcs(totalOmzet, totalPcsSold);
  const totalAdsUsed = daySales.reduce((acc, s) => acc + (Number(s.adsUsed) || 0), 0);
  const totalCoinUsed = daySales.reduce((acc, s) => acc + (Number(s.coinUsed) || 0), 0);
  const totalAdsAndCoin = totalAdsUsed + totalCoinUsed;

  const dailyFees = StorageService.calculateSalesAdminFees(storeId, daySales);
  const dailyAdminFee = dailyFees.totalAdminFee;
  const dailyServiceFee = dailyFees.totalServiceFee;
  const dailyReturnAmount = isEstimateReturn
    ? Math.round((estimateReturnPct / 100) * totalOmzet)
    : dayReturns.reduce((acc, r) => acc + (Number(r.totalAmount) || 0), 0);

  const dayBaseSalaryEntries = computeOperationalBaseSalaryEntries({
    storeId,
    employees,
    validAttendance: validDayAttendance,
  });
  const dailyGajiPokok = dayBaseSalaryEntries.reduce((acc, e) => acc + e.shiftCost, 0);

  const dailyIncentiveHostAdmin = computeHostAndAdminIncentives({
    employees,
    validPeriodAttendance: validDayAttendance,
    periodSales: daySales,
    periodSteamSortirLogs: daySteamSortirLogs,
    roleConfigs,
    requireActivityForFixed: true,
  });

  const dailyModalHpp = totalPcsSold * hppBalPerPcs;

  const dailyProfit =
    totalOmzet -
    dailyReturnAmount -
    dailyAdminFee -
    dailyServiceFee -
    totalAdsAndCoin -
    dailyGajiPokok -
    dailyIncentiveHostAdmin -
    dailyModalHpp;

  // Build preliminary session metrics
  const sessionDrafts = sortedGroups.map((group) => {
    const scheduledSlot = activeAssignedSlots.find((s) => s.shift === group.shiftKey);
    const groupSales = group.sales;

    const channelNames = uniqueCleanNames(
      groupSales.map((sale) => {
        const cleanChannel = StorageService.getCleanChannelName(
          sale.salesChannel ||
            sale.channelName ||
            (sale.salesType === 'non_live' ? 'offline' : 'tiktok')
        );
        return sale.salesType === 'non_live'
          ? `${cleanChannel} Non-Live`
          : `${cleanChannel} Live`;
      })
    );
    const channelLabel = channelNames.join(', ');

    const hostsFromSales = uniqueCleanNames(groupSales.flatMap((s) => s.hostNames || []));
    const hosts =
      hostsFromSales.length > 0
        ? hostsFromSales
        : uniqueCleanNames([scheduledSlot?.primaryStaffName]);

    const adminsFromSales = uniqueCleanNames(
      groupSales.flatMap((s) => [...(s.adminNames || []), s.adminName])
    );
    const admins =
      adminsFromSales.length > 0
        ? adminsFromSales
        : uniqueCleanNames([scheduledSlot?.adminStaffName]);

    const omzet = groupSales.reduce((acc, s) => acc + (Number(s.omzet) || 0), 0);
    const pcsSold = groupSales.reduce((acc, s) => acc + (Number(s.pcsSold) || 0), 0);
    const packagesSold = groupSales.reduce((acc, s) => acc + (Number(s.packagesSold) || 0), 0);
    const adsUsed = groupSales.reduce((acc, s) => acc + (Number(s.adsUsed) || 0), 0);
    const coinUsed = groupSales.reduce((acc, s) => acc + (Number(s.coinUsed) || 0), 0);
    const durationHours = groupSales.reduce((acc, s) => acc + (Number(s.hoursWorked) || 0), 0);

    const groupFees = StorageService.calculateSalesAdminFees(storeId, groupSales);
    const rawShiftIncentive =
      groupSales.length > 0
        ? computeHostAndAdminIncentives({
            employees,
            validPeriodAttendance: validDayAttendance,
            periodSales: groupSales,
            periodSteamSortirLogs: [],
            roleConfigs,
            requireActivityForFixed: true,
          })
        : 0;

    return {
      group,
      scheduledSlot,
      channelLabel,
      hosts,
      admins,
      omzet,
      pcsSold,
      packagesSold,
      adsUsed,
      coinUsed,
      adsAndCoin: adsUsed + coinUsed,
      durationHours,
      adminFee: groupFees.totalAdminFee,
      serviceFee: groupFees.totalServiceFee,
      rawShiftIncentive,
      hostIdentifiers: buildStaffIdentifiers(
        [...groupSales.flatMap((s) => s.hostIds || []), scheduledSlot?.primaryEmployeeId],
        [...hosts, scheduledSlot?.primaryStaffName],
        employees
      ),
      adminIdentifiers: buildStaffIdentifiers(
        [
          ...groupSales.flatMap((s) => [...(s.adminIds || []), s.adminId || '']),
          scheduledSlot?.adminEmployeeId,
        ],
        [...admins, scheduledSlot?.adminStaffName],
        employees
      ),
      createdAt: groupSales[0]?.createdAt,
    };
  });

  // Allocate daily Return across shifts so shift returns sum strictly to dailyReturnAmount
  const shiftReturns: number[] = (() => {
    if (sessionDrafts.length === 0) return [];
    if (isEstimateReturn) {
      const rawEst = sessionDrafts.map((d) => Math.round((estimateReturnPct / 100) * d.omzet));
      const sumEst = rawEst.reduce((a, b) => a + b, 0);
      if (sumEst === dailyReturnAmount) return rawEst;
      return allocateAmountByWeights(
        dailyReturnAmount,
        sessionDrafts.map((d) => d.omzet)
      );
    }
    return allocateAmountByWeights(
      dailyReturnAmount,
      sessionDrafts.map((d) => (d.omzet > 0 ? d.omzet : d.pcsSold))
    );
  })();

  // Allocate daily Gaji Pokok across shifts matching attendance employee -> shift(s)
  const shiftGajiPokoks = new Array(sessionDrafts.length).fill(0);
  if (sessionDrafts.length > 0 && dayBaseSalaryEntries.length > 0) {
    dayBaseSalaryEntries.forEach(({ att, emp, shiftCost }) => {
      const attIdent = buildStaffIdentifiers([emp.id, att.employeeId], [emp.name, att.employeeName], employees);
      const attNotesLower = (att.notes || '').toLowerCase();

      let matchedIndices: number[] = [];

      // 1. Check explicit "shift pagi/siang/malam" in attendance notes
      for (let i = 0; i < sessionDrafts.length; i++) {
        const sk = sessionDrafts[i].group.shiftKey;
        if (sk === 'pagi' || sk === 'siang' || sk === 'malam') {
          const customLbl = (hoursMap[sk]?.label || '').trim().toLowerCase();
          const re = new RegExp(`\\bshift\\s+${sk}\\b`, 'i');
          if (re.test(attNotesLower) || (customLbl && attNotesLower.includes(customLbl))) {
            matchedIndices.push(i);
          }
        }
      }

      // 2. Match employee against each shift's Host / Admin
      if (matchedIndices.length === 0) {
        matchedIndices = sessionDrafts
          .map((d, idx) =>
            identifiersIntersect(attIdent, d.hostIdentifiers) ||
            identifiersIntersect(attIdent, d.adminIdentifiers)
              ? idx
              : -1
          )
          .filter((idx) => idx >= 0);
      }

      // 3. Fallback if still unmatched: for host/admin/training try createdAt time, else share across active shifts
      if (matchedIndices.length === 0) {
        const roles = getAttendanceRoleSet(att, emp);
        const isSalesRole =
          roles.includes('host') || roles.includes('admin_toko') || roles.includes('training');
        if (isSalesRole && att.createdAt) {
          const inferredKey = inferShiftFromCreatedAt(
            att.createdAt,
            hoursMap,
            activeAssignedSlots
          );
          const idxByInferred = sessionDrafts.findIndex((d) => d.group.shiftKey === inferredKey);
          if (idxByInferred >= 0) {
            matchedIndices = [idxByInferred];
          }
        }
      }

      if (matchedIndices.length === 0) {
        const activeIndices = sessionDrafts
          .map((d, idx) => (d.omzet > 0 || d.durationHours > 0 ? idx : -1))
          .filter((idx) => idx >= 0);
        matchedIndices =
          activeIndices.length > 0 ? activeIndices : sessionDrafts.map((_, idx) => idx);
      }

      if (matchedIndices.length === 1) {
        shiftGajiPokoks[matchedIndices[0]] += shiftCost;
      } else {
        const matchedDurations = matchedIndices.map((idx) => sessionDrafts[idx].durationHours);
        const hasDuration = matchedDurations.some((h) => h > 0);
        const matchedOmzets = matchedIndices.map((idx) => sessionDrafts[idx].omzet);
        const hasOmzet = matchedOmzets.some((o) => o > 0);
        const weights = hasDuration
          ? matchedDurations
          : hasOmzet
            ? matchedOmzets
            : matchedIndices.map(() => 1);
        const parts = allocateAmountByWeights(shiftCost, weights);
        matchedIndices.forEach((targetIdx, pos) => {
          shiftGajiPokoks[targetIdx] += parts[pos];
        });
      }
    });
  }

  // Allocate daily Insentif Host & Admin across shifts (exact when sum matches, reconciled otherwise)
  const shiftIncentives: number[] = (() => {
    if (sessionDrafts.length === 0) return [];
    const rawList = sessionDrafts.map((d) => d.rawShiftIncentive);
    const rawSum = rawList.reduce((acc, v) => acc + v, 0);
    if (rawSum === dailyIncentiveHostAdmin) {
      return rawList;
    }
    const fallbackWeights =
      rawSum > 0
        ? rawList
        : sessionDrafts.map((d) => (d.omzet > 0 ? d.omzet : d.pcsSold > 0 ? d.pcsSold : 1));
    return allocateAmountByWeights(dailyIncentiveHostAdmin, fallbackWeights);
  })();

  const sessions: DailyReportSessionItem[] = sessionDrafts.map((draft, idx) => {
    const returnAmount = shiftReturns[idx] || 0;
    const gajiPokok = shiftGajiPokoks[idx] || 0;
    const incentiveHostAdmin = shiftIncentives[idx] || 0;
    const modalHpp = draft.pcsSold * hppBalPerPcs;
    const profit =
      draft.omzet -
      returnAmount -
      draft.adminFee -
      draft.serviceFee -
      draft.adsAndCoin -
      gajiPokok -
      incentiveHostAdmin -
      modalHpp;

    return {
      id: `shift-${draft.group.shiftKey}`,
      shiftKey: draft.group.shiftKey,
      shiftShortLabel: draft.group.shiftShortLabel,
      shiftLabel: draft.group.shiftLabel,
      channelLabel: draft.channelLabel,
      durationHours: draft.durationHours,
      hosts: draft.hosts,
      admins: draft.admins,
      omzet: draft.omzet,
      pcsSold: draft.pcsSold,
      packagesSold: draft.packagesSold,
      hppPenjualan: calculateSalesHppPerPcs(draft.omzet, draft.pcsSold),
      adsUsed: draft.adsUsed,
      coinUsed: draft.coinUsed,
      adsAndCoin: draft.adsAndCoin,
      returnAmount,
      adminFee: draft.adminFee,
      serviceFee: draft.serviceFee,
      gajiPokok,
      incentiveHostAdmin,
      modalHpp,
      profit,
      createdAt: draft.createdAt,
    };
  });

  // Monthly totals
  const monthlyOmzet = monthSales.reduce((acc, s) => acc + (Number(s.omzet) || 0), 0);
  const monthlyPcsSold = monthSales.reduce((acc, s) => acc + (Number(s.pcsSold) || 0), 0);
  const monthlyPackagesSold = monthSales.reduce((acc, s) => acc + (Number(s.packagesSold) || 0), 0);
  const monthlyHppPenjualan = calculateSalesHppPerPcs(monthlyOmzet, monthlyPcsSold);
  const monthlyAdsUsed = monthSales.reduce((acc, s) => acc + (Number(s.adsUsed) || 0), 0);
  const monthlyCoinUsed = monthSales.reduce((acc, s) => acc + (Number(s.coinUsed) || 0), 0);
  const monthlyAdsAndCoin = monthlyAdsUsed + monthlyCoinUsed;

  const monthlyFees = StorageService.calculateSalesAdminFees(storeId, monthSales);
  const monthlyAdminFee = monthlyFees.totalAdminFee;
  const monthlyServiceFee = monthlyFees.totalServiceFee;
  const monthlyReturnAmount = isEstimateReturn
    ? Math.round((estimateReturnPct / 100) * monthlyOmzet)
    : monthReturns.reduce((acc, r) => acc + (Number(r.totalAmount) || 0), 0);

  const monthBaseSalaryEntries = computeOperationalBaseSalaryEntries({
    storeId,
    employees,
    validAttendance: validMonthAttendance,
  });
  const monthlyGajiPokok = monthBaseSalaryEntries.reduce((acc, e) => acc + e.shiftCost, 0);

  const monthlyIncentiveHostAdmin = computeHostAndAdminIncentives({
    employees,
    validPeriodAttendance: validMonthAttendance,
    periodSales: monthSales,
    periodSteamSortirLogs: monthSteamSortirLogs,
    roleConfigs,
    requireActivityForFixed: true,
  });

  const monthlyModalHpp = monthSales.reduce((acc, s) => {
    const saleDate = (s.date || '').trim().slice(0, 10);
    const pcs = Number(s.pcsSold) || 0;
    if (pcs <= 0 || !saleDate) return acc;
    return acc + pcs * getHppPerPcsForSaleDate(saleDate);
  }, 0);

  const monthlyProfit =
    monthlyOmzet -
    monthlyReturnAmount -
    monthlyAdminFee -
    monthlyServiceFee -
    monthlyAdsAndCoin -
    monthlyGajiPokok -
    monthlyIncentiveHostAdmin -
    monthlyModalHpp;

  // Shift Summary: prioritize the app's schedule on dateStr
  const scheduleShortShifts = uniqueCleanNames(
    activeAssignedSlots.map((slot) => getShiftShortName(slot.shift, hoursMap))
  );
  const sessionShortShifts = uniqueCleanNames(sessions.map((s) => s.shiftShortLabel));

  let shiftSummaryText = '-';
  if (activeAssignedSlots.length === 1 && sessions.length <= 1) {
    shiftSummaryText = formatShiftSlotLabel(activeAssignedSlots[0].shift, hoursMap);
  } else if (scheduleShortShifts.length > 0) {
    shiftSummaryText = scheduleShortShifts.join(', ');
  } else if (allSlotsLibur && daySales.length === 0) {
    shiftSummaryText = 'Libur';
  } else if (sessions.length === 1) {
    shiftSummaryText = sessions[0].shiftLabel;
  } else if (sessionShortShifts.length > 0) {
    shiftSummaryText = sessionShortShifts.join(', ');
  }

  // Hosts & Admins aggregation (Schedule + Sales + Attendance fallback)
  const hostsFromSales = uniqueCleanNames(daySales.flatMap((s) => s.hostNames || []));
  const hostsFromSchedule = uniqueCleanNames(
    activeAssignedSlots.map((slot) => slot.primaryStaffName)
  );
  let hosts =
    hostsFromSales.length > 0
      ? uniqueCleanNames([...hostsFromSchedule, ...hostsFromSales])
      : hostsFromSchedule;

  if (hosts.length === 0) {
    const hostFromAtt = dayAttendance
      .filter((att) => {
        const emp = employees.find((e) => e.id === att.employeeId);
        const roles = getAttendanceRoleSet(att, emp);
        return roles.includes('host') || roles.includes('training') || roles.includes('owner');
      })
      .map((att) => att.employeeName);
    hosts = uniqueCleanNames(hostFromAtt);
  }

  const adminsFromSales = uniqueCleanNames(
    daySales.flatMap((s) => [...(s.adminNames || []), s.adminName])
  );
  const adminsFromSchedule = uniqueCleanNames(
    activeAssignedSlots.map((slot) => slot.adminStaffName)
  );
  let admins =
    adminsFromSales.length > 0
      ? uniqueCleanNames([...adminsFromSchedule, ...adminsFromSales])
      : adminsFromSchedule;

  if (admins.length === 0) {
    const adminFromAtt = dayAttendance
      .filter((att) => {
        const emp = employees.find((e) => e.id === att.employeeId);
        const roles = getAttendanceRoleSet(att, emp);
        return roles.includes('admin_toko');
      })
      .map((att) => att.employeeName);
    admins = uniqueCleanNames(adminFromAtt);
  }

  // Duration calculation strictly from Sales hoursWorked (fallback to hourly attendance only if sales exist without hours)
  let totalDurationHours = daySales.reduce((acc, s) => acc + (Number(s.hoursWorked) || 0), 0);
  if (totalDurationHours <= 0 && daySales.length > 0) {
    totalDurationHours = dayAttendance
      .filter((att) => {
        const emp = employees.find((e) => e.id === att.employeeId);
        const roles = getAttendanceRoleSet(att, emp);
        return (
          att.salaryType === 'hourly' &&
          (roles.includes('host') ||
            roles.includes('admin_toko') ||
            roles.includes('training') ||
            roles.includes('owner'))
        );
      })
      .reduce((acc, att) => acc + (Number(att.hoursWorked) || 0), 0);
  }

  return {
    dateStr,
    formattedDate: formatFullDateIndo(dateStr),
    monthPrefix,
    monthLabel,
    storeName: storeName || 'Toko',
    ownerName: ownerName || 'Owner',
    shiftSummaryText,
    totalDurationHours,
    durationText: formatDurationHours(totalDurationHours),
    hosts,
    hostText: hosts.length > 0 ? hosts.join(', ') : '-',
    admins,
    adminText: admins.length > 0 ? admins.join(', ') : '-',
    totalOmzet,
    totalPcsSold,
    totalPackagesSold,
    totalHppPenjualan,
    totalAdsUsed,
    totalCoinUsed,
    totalAdsAndCoin,
    isEstimateReturn,
    estimateReturnPct,
    dailyReturnAmount,
    dailyAdminFee,
    dailyServiceFee,
    dailyGajiPokok,
    dailyIncentiveHostAdmin,
    dailyModalHpp,
    dailyProfit,
    hppBalStartDate: effectiveHppStartDate,
    hppBalStartBallId: selectedStartBall?.id || '',
    hppBalPerPcs,
    hppBalCount,
    hppBalTotalPcs,
    monthlyOmzet,
    monthlyPcsSold,
    monthlyPackagesSold,
    monthlyHppPenjualan,
    monthlyAdsUsed,
    monthlyCoinUsed,
    monthlyAdsAndCoin,
    monthlyReturnAmount,
    monthlyAdminFee,
    monthlyServiceFee,
    monthlyGajiPokok,
    monthlyIncentiveHostAdmin,
    monthlyModalHpp,
    monthlyProfit,
    sessions,
  };
}

export function formatDailyWhatsAppReportMessage(
  summary: DailyWhatsAppReportSummary,
  options: { includeSessionDetails?: boolean } = {}
): string {
  const { includeSessionDetails = summary.sessions.length > 1 } = options;
  const hasMultipleShifts = summary.sessions.length > 1;
  const returnLabel = summary.isEstimateReturn
    ? `Est. Return (${summary.estimateReturnPct}%)`
    : 'Return';

  const lines: string[] = [
    '📊 *LAPORAN HARIAN*',
    `🏪 *${summary.storeName}*`,
    `📅 Tanggal : ${summary.formattedDate}`,
    '',
    `*RINGKASAN BULAN INI (${summary.monthLabel})*`,
    `Total Omzet Bulan Ini : ${formatRupiah(summary.monthlyOmzet)}`,
    `Pcs Terjual Bulan Ini : ${formatNumber(summary.monthlyPcsSold)} pcs`,
    `${returnLabel} : ${formatRupiah(summary.monthlyReturnAmount)}`,
    `*Keuntungan Bulan Ini : ${formatRupiah(summary.monthlyProfit)}*`,
    '',
  ];

  if (hasMultipleShifts) {
    lines.push('*RINGKASAN HARIAN*');
    lines.push(`Shift : ${summary.shiftSummaryText}`);
    lines.push(`Durasi : ${summary.durationText}`);
    lines.push(`Host : ${summary.hostText}`);
    lines.push(`Admin : ${summary.adminText}`);
    lines.push(`Omzet Total : ${formatRupiah(summary.totalOmzet)}`);
    lines.push(`Pcs Terjual : ${formatNumber(summary.totalPcsSold)} pcs`);
    lines.push(`HPP : ${formatRupiah(summary.hppBalPerPcs)}/pcs`);
    lines.push(`Total Iklan & Koin : ${formatRupiah(summary.totalAdsAndCoin)}`);
    lines.push(`${returnLabel} : ${formatRupiah(summary.dailyReturnAmount)}`);
    lines.push(`*Keuntungan Harian : ${formatRupiah(summary.dailyProfit)}*`);
  } else {
    lines.push('*RINGKASAN HARIAN*');
    lines.push(`Shift : ${summary.shiftSummaryText}`);
    lines.push(`Durasi : ${summary.durationText}`);
    lines.push(`Host : ${summary.hostText}`);
    lines.push(`Admin : ${summary.adminText}`);
    lines.push(`Omzet : ${formatRupiah(summary.totalOmzet)}`);
    lines.push(`Pcs Terjual : ${formatNumber(summary.totalPcsSold)} pcs`);
    lines.push(`HPP : ${formatRupiah(summary.hppBalPerPcs)}/pcs`);
    lines.push(`Total Iklan & Koin : ${formatRupiah(summary.totalAdsAndCoin)}`);
    lines.push(`${returnLabel} : ${formatRupiah(summary.dailyReturnAmount)}`);
    if (summary.sessions.length === 1) {
      lines.push(
        `*Keuntungan Shift (${summary.sessions[0].shiftShortLabel}) : ${formatRupiah(summary.sessions[0].profit)}*`
      );
    }
    lines.push(`*Keuntungan Harian : ${formatRupiah(summary.dailyProfit)}*`);
  }

  if (includeSessionDetails && hasMultipleShifts) {
    lines.push('');
    lines.push('*RINCIAN PER SHIFT*');

    summary.sessions.forEach((s, idx) => {
      const titleSuffix = s.channelLabel ? ` (${s.channelLabel})` : '';
      lines.push('');
      lines.push(`*${idx + 1}. ${s.shiftLabel}${titleSuffix}*`);
      lines.push(`Durasi : ${formatDurationHours(s.durationHours)}`);
      lines.push(`Host : ${s.hosts.join(', ') || '-'}`);
      lines.push(`Admin : ${s.admins.join(', ') || '-'}`);
      lines.push(`Omzet : ${formatRupiah(s.omzet)}`);
      lines.push(`Pcs Terjual : ${formatNumber(s.pcsSold)} pcs`);
      lines.push(`Total Iklan & Koin : ${formatRupiah(s.adsAndCoin)}`);
      lines.push(`${returnLabel} : ${formatRupiah(s.returnAmount)}`);
      lines.push(`*Keuntungan Shift : ${formatRupiah(s.profit)}*`);
    });
  }

  return lines.join('\n');
}
