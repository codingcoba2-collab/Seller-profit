import {
  AttendanceRecord,
  Employee,
  SalesRecord,
  ShiftAssignmentSlot,
  ShiftOperationalHours,
  ShiftPeriodKey,
  ShiftSwapRequest,
  StoreShiftSchedule,
} from '../types';
import { StorageService } from '../services/storage';
import { formatNumber, formatRupiah } from './formatters';
import {
  DEFAULT_OPERATIONAL_HOURS,
  SHIFT_PERIODS_ORDER,
  getEffectiveSlotsForDate,
  parseTimeToMinutes,
} from './shiftSchedule';

export const OWNER_WA_GROUP_LINK =
  'https://chat.whatsapp.com/IEBseBuKXSo9oo5GxOELLV?s=cl&p=a&iam=2';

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
  createdAt?: string;
}

export interface DailyWhatsAppReportSummary {
  dateStr: string;
  formattedDate: string;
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

function calcSlotDurationHours(
  slot: ShiftAssignmentSlot,
  hoursMap: ShiftOperationalHours
): number {
  const cfg = hoursMap[slot.shift] || DEFAULT_OPERATIONAL_HOURS[slot.shift];
  const startMin = parseTimeToMinutes(cfg.start, false);
  let endMin = parseTimeToMinutes(cfg.end, true);
  if (endMin <= startMin) endMin += 24 * 60;
  return Math.max(0, Math.round(((endMin - startMin) / 60) * 10) / 10);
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
}): DailyWhatsAppReportSummary {
  const { storeId, storeName, ownerName, dateStr } = params;

  const allSales = StorageService.getSales(storeId);
  const allAttendance = StorageService.getAttendance(storeId);
  const employees = StorageService.getEmployees(storeId);
  const schedule: StoreShiftSchedule = StorageService.getShiftSchedule(storeId);
  const swapRequests: ShiftSwapRequest[] = StorageService.getShiftSwapRequests(storeId);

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

  const daySales = allSales.filter((s) => !s.isDeleted && s.date === dateStr);
  const dayAttendance = allAttendance.filter((a) => a.date === dateStr);

  // Group sales by shift key aligned with the app schedule on dateStr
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

  const sessions: DailyReportSessionItem[] = Array.from(salesByShift.values())
    .map((group) => {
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

      const omzet = groupSales.reduce((acc, s) => acc + (s.omzet || 0), 0);
      const pcsSold = groupSales.reduce((acc, s) => acc + (s.pcsSold || 0), 0);
      const packagesSold = groupSales.reduce((acc, s) => acc + (s.packagesSold || 0), 0);
      const adsUsed = groupSales.reduce((acc, s) => acc + (s.adsUsed || 0), 0);
      const coinUsed = groupSales.reduce((acc, s) => acc + (s.coinUsed || 0), 0);

      let durationHours = groupSales.reduce((acc, s) => acc + (s.hoursWorked || 0), 0);
      if (durationHours <= 0 && scheduledSlot && daySales.length === 0) {
        durationHours = calcSlotDurationHours(scheduledSlot, hoursMap);
      }

      return {
        id: `shift-${group.shiftKey}`,
        shiftKey: group.shiftKey,
        shiftShortLabel: group.shiftShortLabel,
        shiftLabel: group.shiftLabel,
        channelLabel,
        durationHours,
        hosts,
        admins,
        omzet,
        pcsSold,
        packagesSold,
        hppPenjualan: calculateSalesHppPerPcs(omzet, pcsSold),
        adsUsed,
        coinUsed,
        adsAndCoin: adsUsed + coinUsed,
        createdAt: groupSales[0]?.createdAt,
      };
    })
    .sort((a, b) => (SHIFT_ORDER[a.shiftKey] || 9) - (SHIFT_ORDER[b.shiftKey] || 9));

  const totalOmzet = daySales.reduce((acc, s) => acc + (s.omzet || 0), 0);
  const totalPcsSold = daySales.reduce((acc, s) => acc + (s.pcsSold || 0), 0);
  const totalPackagesSold = daySales.reduce((acc, s) => acc + (s.packagesSold || 0), 0);
  const totalHppPenjualan = calculateSalesHppPerPcs(totalOmzet, totalPcsSold);
  const totalAdsUsed = daySales.reduce((acc, s) => acc + (s.adsUsed || 0), 0);
  const totalCoinUsed = daySales.reduce((acc, s) => acc + (s.coinUsed || 0), 0);
  const totalAdsAndCoin = totalAdsUsed + totalCoinUsed;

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
  const hostsFromSales = uniqueCleanNames(
    daySales.flatMap((s) => s.hostNames || [])
  );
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

  // Duration calculation (Sales hoursWorked -> Attendance host/admin hours -> Schedule slot hours)
  let totalDurationHours = daySales.reduce((acc, s) => acc + (s.hoursWorked || 0), 0);
  if (totalDurationHours <= 0) {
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
      .reduce((acc, att) => acc + (att.hoursWorked || 0), 0);
  }
  if (totalDurationHours <= 0 && activeAssignedSlots.length > 0 && daySales.length === 0) {
    totalDurationHours = activeAssignedSlots.reduce(
      (acc, slot) => acc + calcSlotDurationHours(slot, hoursMap),
      0
    );
  }

  return {
    dateStr,
    formattedDate: formatFullDateIndo(dateStr),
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
    sessions,
  };
}

export function formatDailyWhatsAppReportMessage(
  summary: DailyWhatsAppReportSummary,
  options: { includeSessionDetails?: boolean } = {}
): string {
  const { includeSessionDetails = summary.sessions.length > 1 } = options;
  const hasMultipleShifts = summary.sessions.length > 1;

  const lines: string[] = [
    '📊 *LAPORAN HARIAN*',
    `🏪 *${summary.storeName}*`,
    `📅 Tanggal : ${summary.formattedDate}`,
    '',
  ];

  if (hasMultipleShifts) {
    lines.push('*RINGKASAN TOTAL*');
    lines.push(`Shift : ${summary.shiftSummaryText}`);
    lines.push(`Durasi : ${summary.durationText}`);
    lines.push(`Host : ${summary.hostText}`);
    lines.push(`Admin : ${summary.adminText}`);
    lines.push(`Omzet Total : ${formatRupiah(summary.totalOmzet)}`);
    lines.push(`Pcs Terjual : ${formatNumber(summary.totalPcsSold)} pcs`);
    lines.push(`HPP Total : ${formatRupiah(summary.totalHppPenjualan)}`);
    lines.push(`Iklan Harian : ${formatRupiah(summary.totalAdsUsed)}`);
    lines.push(`Koin Harian : ${formatRupiah(summary.totalCoinUsed)}`);
    lines.push(`Total Iklan & Koin : ${formatRupiah(summary.totalAdsAndCoin)}`);
  } else {
    lines.push(`Shift : ${summary.shiftSummaryText}`);
    lines.push(`Durasi : ${summary.durationText}`);
    lines.push(`Host : ${summary.hostText}`);
    lines.push(`Admin : ${summary.adminText}`);
    lines.push(`Omzet : ${formatRupiah(summary.totalOmzet)}`);
    lines.push(`Pcs Terjual : ${formatNumber(summary.totalPcsSold)} pcs`);
    lines.push(`HPP Penjualan : ${formatRupiah(summary.totalHppPenjualan)}`);
    lines.push(`Iklan : ${formatRupiah(summary.totalAdsUsed)}`);
    lines.push(`Koin : ${formatRupiah(summary.totalCoinUsed)}`);
    lines.push(`Total Iklan & Koin : ${formatRupiah(summary.totalAdsAndCoin)}`);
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
      lines.push(`HPP Penjualan : ${formatRupiah(s.hppPenjualan)}`);
      lines.push(`Iklan : ${formatRupiah(s.adsUsed)}`);
      lines.push(`Koin : ${formatRupiah(s.coinUsed)}`);
      lines.push(`Total Iklan & Koin : ${formatRupiah(s.adsAndCoin)}`);
    });
  }

  return lines.join('\n');
}
