import {
  CurrentUser,
  Employee,
  LiveAlarmSettings,
  ShiftAssignmentSlot,
  ShiftOperationalHours,
  ShiftPeriodKey,
  ShiftSlotPosition,
  ShiftSwapRequest,
  ShiftWeekNumber,
  StoreShiftSchedule,
  WeekDayKey,
} from '../types';

export const SHIFT_SCHEDULE_SCHEMA_VERSION = 2;

export const WEEK_DAYS_ORDER: WeekDayKey[] = [
  'senin',
  'selasa',
  'rabu',
  'kamis',
  'jumat',
  'sabtu',
  'minggu',
];

export const WEEK_DAY_LABELS: Record<WeekDayKey, string> = {
  senin: 'Senin',
  selasa: 'Selasa',
  rabu: 'Rabu',
  kamis: 'Kamis',
  jumat: 'Jumat',
  sabtu: 'Sabtu',
  minggu: 'Minggu',
};

export const SHIFT_PERIODS_ORDER: ShiftPeriodKey[] = ['pagi', 'siang', 'malam'];

export const DEFAULT_OPERATIONAL_HOURS: ShiftOperationalHours = {
  pagi: { start: '06:00', end: '12:00', label: 'Pagi' },
  siang: { start: '12:00', end: '18:00', label: 'Siang' },
  malam: { start: '18:00', end: '00:00', label: 'Malam' },
};

export const DEFAULT_ALARM_SETTINGS: LiveAlarmSettings = {
  enabled: true,
  minutesBeforeLive: 15,
  soundEnabled: true,
  voiceAnnouncementEnabled: true,
  alarmSoundMode: 'default',
  customAudioName: '',
  alarmShifts: ['pagi', 'siang', 'malam'],
};

export const DEFAULT_ROSTER_STAFF_NAMES: string[] = [];

export const SCHEDULE_RULES_LIST: string[] = [
  'Jadwal Host dan Admin diinput oleh Owner dari daftar pegawai/host yang sudah terdaftar di toko.',
  'Alarm sebelum live otomatis aktif (tidak dapat dinonaktifkan) dan hanya muncul di HP petugas yang akan memulai jadwal.',
  'Setiap pegawai maksimal bertugas 1 shift per hari agar tidak bentrok (pengecualian berlaku untuk Owner dan pegawai bernama shellyafany).',
  'Tukar jadwal hanya berlaku satu kali pada sesi yang diajukan dan otomatis kembali ke jadwal asli setelah sesi selesai.',
];

function makeEmptySlot(
  week: ShiftWeekNumber,
  day: WeekDayKey,
  shift: ShiftPeriodKey
): ShiftAssignmentSlot {
  return {
    id: `w${week}-${day}-${shift}`,
    week,
    day,
    shift,
    isLibur: false,
    primaryStaffName: '',
    primaryRoleLabel: '',
    adminStaffName: '',
    noAdminNote: '',
  };
}

export function createDefaultShiftSlots(): ShiftAssignmentSlot[] {
  const slots: ShiftAssignmentSlot[] = [];
  for (const week of [1, 2] as ShiftWeekNumber[]) {
    for (const day of WEEK_DAYS_ORDER) {
      for (const shift of SHIFT_PERIODS_ORDER) {
        slots.push(makeEmptySlot(week, day, shift));
      }
    }
  }
  return slots;
}

export function clearAllShiftSlots(slots: ShiftAssignmentSlot[]): ShiftAssignmentSlot[] {
  const template = createDefaultShiftSlots();
  if (!slots || slots.length === 0) return template;
  return template.map((empty) => ({ ...empty }));
}

export function hasAnyAssignedSchedule(slots?: ShiftAssignmentSlot[]): boolean {
  return Boolean(
    (slots || []).some(
      (s) => Boolean(s.primaryStaffName?.trim()) || Boolean(s.adminStaffName?.trim()) || Boolean(s.isLibur)
    )
  );
}

export function getMondayOfDate(date: Date = new Date()): string {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0=Sun..6=Sat
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dt = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dt}`;
}

export function createDefaultShiftSchedule(storeId: string): StoreShiftSchedule {
  const nowIso = new Date().toISOString();
  return {
    id: storeId,
    storeId,
    schemaVersion: SHIFT_SCHEDULE_SCHEMA_VERSION,
    activeWeekMode: 'auto',
    selectedWeek: 1,
    cycleStartDate: getMondayOfDate(new Date()),
    operationalHours: {
      pagi: { ...DEFAULT_OPERATIONAL_HOURS.pagi },
      siang: { ...DEFAULT_OPERATIONAL_HOURS.siang },
      malam: { ...DEFAULT_OPERATIONAL_HOURS.malam },
    },
    alarmSettings: {
      ...DEFAULT_ALARM_SETTINGS,
      alarmShifts: [...DEFAULT_ALARM_SETTINGS.alarmShifts],
    },
    slots: createDefaultShiftSlots(),
    createdAt: nowIso,
    updatedAt: nowIso,
  };
}

export function getDayKeyFromDate(date: Date = new Date()): WeekDayKey {
  const dayIdx = date.getDay();
  switch (dayIdx) {
    case 1:
      return 'senin';
    case 2:
      return 'selasa';
    case 3:
      return 'rabu';
    case 4:
      return 'kamis';
    case 5:
      return 'jumat';
    case 6:
      return 'sabtu';
    default:
      return 'minggu';
  }
}

export function resolveActiveWeek(schedule: StoreShiftSchedule, date: Date = new Date()): ShiftWeekNumber {
  if (schedule.activeWeekMode === 'manual') {
    return schedule.selectedWeek === 2 ? 2 : 1;
  }
  const startStr = schedule.cycleStartDate || getMondayOfDate(date);
  const [sy, sm, sd] = startStr.split('-').map(Number);
  if (!sy || !sm || !sd) return 1;
  const startMonday = new Date(sy, sm - 1, sd);
  const currentMondayStr = getMondayOfDate(date);
  const [cy, cm, cd] = currentMondayStr.split('-').map(Number);
  const currentMonday = new Date(cy, cm - 1, cd);
  const diffDays = Math.round((currentMonday.getTime() - startMonday.getTime()) / (1000 * 60 * 60 * 24));
  const diffWeeks = Math.floor(diffDays / 7);
  return Math.abs(diffWeeks) % 2 === 1 ? 2 : 1;
}

export function parseTimeToMinutes(hhmm: string, isEnd = false): number {
  const parts = (hhmm || '').split(':').map((n) => parseInt(n, 10));
  if (parts.length < 2 || Number.isNaN(parts[0]) || Number.isNaN(parts[1])) {
    return isEnd ? 24 * 60 : 0;
  }
  const total = parts[0] * 60 + parts[1];
  if (isEnd && total === 0) return 24 * 60;
  return total;
}

export function formatMinutesAsClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(clamped / 3600);
  const m = Math.floor((clamped % 3600) / 60);
  const s = clamped % 60;
  if (h > 0) {
    return `${h}j ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}d`;
  }
  return `${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}d`;
}

export interface TriggeredLiveAlarmInfo {
  alarmKey: string; // YYYY-MM-DD_w1_siang
  dateStr: string;
  week: ShiftWeekNumber;
  day: WeekDayKey;
  shift: ShiftPeriodKey;
  slot: ShiftAssignmentSlot;
  startTime: string;
  endTime: string;
  minutesUntilStart: number;
  secondsUntilStart: number;
  isLiveStarted: boolean;
}

export function getLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getOccurrenceDateForWeekAndDay(
  schedule: StoreShiftSchedule,
  targetWeek: ShiftWeekNumber,
  targetDay: WeekDayKey,
  refDate: Date = new Date()
): string {
  const dayOffsetFromMonday = WEEK_DAYS_ORDER.indexOf(targetDay);
  const safeDayOffset = dayOffsetFromMonday >= 0 ? dayOffsetFromMonday : 0;
  const mondayStr = getMondayOfDate(refDate);
  const [my, mm, md] = mondayStr.split('-').map(Number);
  const currentWeek = resolveActiveWeek(schedule, refDate);
  const todayStr = getLocalDateString(refDate);

  // Start from current week's Monday
  let candidateMonday = new Date(my, mm - 1, md);
  if (schedule.activeWeekMode === 'manual') {
    const candidate = new Date(
      candidateMonday.getFullYear(),
      candidateMonday.getMonth(),
      candidateMonday.getDate() + safeDayOffset
    );
    const candStr = getLocalDateString(candidate);
    if (candStr < todayStr) {
      candidate.setDate(candidate.getDate() + 7);
    }
    return getLocalDateString(candidate);
  }

  if (currentWeek !== targetWeek) {
    candidateMonday = new Date(
      candidateMonday.getFullYear(),
      candidateMonday.getMonth(),
      candidateMonday.getDate() + 7
    );
  }
  const candidate = new Date(
    candidateMonday.getFullYear(),
    candidateMonday.getMonth(),
    candidateMonday.getDate() + safeDayOffset
  );
  const candStr = getLocalDateString(candidate);
  if (candStr < todayStr) {
    // Same week number next cycle (14 days later)
    candidate.setDate(candidate.getDate() + 14);
  }
  return getLocalDateString(candidate);
}

export function getCalendarDateForViewedWeekDay(
  schedule: StoreShiftSchedule,
  viewedWeek: ShiftWeekNumber,
  day: WeekDayKey,
  refDate: Date = new Date()
): string {
  const dayOffsetFromMonday = WEEK_DAYS_ORDER.indexOf(day);
  const safeDayOffset = dayOffsetFromMonday >= 0 ? dayOffsetFromMonday : 0;
  const mondayStr = getMondayOfDate(refDate);
  const [my, mm, md] = mondayStr.split('-').map(Number);
  const currentWeek = resolveActiveWeek(schedule, refDate);
  const offsetWeeks = schedule.activeWeekMode === 'manual' ? 0 : viewedWeek === currentWeek ? 0 : 1;
  const target = new Date(my, mm - 1, md + offsetWeeks * 7 + safeDayOffset);
  return getLocalDateString(target);
}

const SHORT_MONTHS_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

export function formatShortIndonesianDate(dateStr?: string, withDay = false): string {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const monthName = SHORT_MONTHS_ID[m - 1] || String(m);
  if (!withDay) {
    return `${d} ${monthName} ${y}`;
  }
  const dt = new Date(y, m - 1, d);
  const dayKey = getDayKeyFromDate(dt);
  return `${WEEK_DAY_LABELS[dayKey]}, ${d} ${monthName} ${y}`;
}

export function getSlotSessionEndMs(
  dateStr: string,
  shift: ShiftPeriodKey,
  operationalHours: ShiftOperationalHours = DEFAULT_OPERATIONAL_HOURS
): number {
  const [y, m, d] = (dateStr || '').split('-').map(Number);
  if (!y || !m || !d) return 0;
  const hrs = operationalHours?.[shift] || DEFAULT_OPERATIONAL_HOURS[shift];
  const startMin = parseTimeToMinutes(hrs.start, false);
  let endMin = parseTimeToMinutes(hrs.end, true);
  if (endMin <= startMin && endMin < 1440) {
    endMin += 1440;
  }
  return new Date(y, m - 1, d, 0, endMin, 0, 0).getTime();
}

export function getNextShiftOccurrenceDate(
  schedule: StoreShiftSchedule,
  targetWeek: ShiftWeekNumber,
  targetDay: WeekDayKey,
  targetShift: ShiftPeriodKey,
  refDate: Date = new Date()
): string {
  const candStr = getOccurrenceDateForWeekAndDay(schedule, targetWeek, targetDay, refDate);
  const todayStr = getLocalDateString(refDate);
  if (candStr !== todayStr) return candStr;

  const endMs = getSlotSessionEndMs(todayStr, targetShift, schedule.operationalHours);
  if (endMs > 0 && refDate.getTime() >= endMs) {
    const [y, m, d] = candStr.split('-').map(Number);
    const stepDays = schedule.activeWeekMode === 'manual' ? 7 : 14;
    const nextDate = new Date(y, m - 1, d + stepDays);
    return getLocalDateString(nextDate);
  }
  return candStr;
}

export function isSwapPartEnded(
  swap: ShiftSwapRequest,
  part: 'from' | 'to',
  refNow: Date = new Date(),
  operationalHours: ShiftOperationalHours = DEFAULT_OPERATIONAL_HOURS
): boolean {
  if (part === 'from') {
    const eff = swap.effectiveDate;
    if (!eff) return false;
    const endMs = getSlotSessionEndMs(eff, swap.fromShift, operationalHours);
    return endMs > 0 && refNow.getTime() >= endMs;
  }
  const eff = swap.toEffectiveDate || swap.effectiveDate;
  const shift = swap.toShift || swap.fromShift;
  if (!eff) return false;
  const endMs = getSlotSessionEndMs(eff, shift, operationalHours);
  return endMs > 0 && refNow.getTime() >= endMs;
}

export function isSwapExpired(
  swap: ShiftSwapRequest,
  refOrDateStr: Date | string = new Date(),
  operationalHours: ShiftOperationalHours = DEFAULT_OPERATIONAL_HOURS
): boolean {
  if (typeof refOrDateStr === 'string') {
    const exp = swap.expiresAfterDate || swap.toEffectiveDate || swap.effectiveDate;
    if (!exp) return false;
    return refOrDateStr > exp;
  }
  if (swap.swapType === 'swap_slot' && swap.toShift && swap.toEffectiveDate) {
    return (
      isSwapPartEnded(swap, 'from', refOrDateStr, operationalHours) &&
      isSwapPartEnded(swap, 'to', refOrDateStr, operationalHours)
    );
  }
  return isSwapPartEnded(swap, 'from', refOrDateStr, operationalHours);
}

export function isSwapCurrentlyActive(
  swap: ShiftSwapRequest,
  refOrDateStr: Date | string = new Date(),
  operationalHours: ShiftOperationalHours = DEFAULT_OPERATIONAL_HOURS
): boolean {
  return swap.status === 'approved' && !isSwapExpired(swap, refOrDateStr, operationalHours);
}

export function applyTemporarySwapsToSlot(
  baseSlot: ShiftAssignmentSlot,
  swapRequests: ShiftSwapRequest[],
  targetDateStr: string,
  options?: {
    now?: Date;
    operationalHours?: ShiftOperationalHours;
    allowUpcomingCycleInGrid?: boolean;
    nextOccurrenceDateStr?: string;
  }
): ShiftAssignmentSlot & {
  tempSwapInfo?: {
    swapId: string;
    primaryOriginalName?: string;
    adminOriginalName?: string;
    effectiveDate: string;
  };
} {
  if (!swapRequests || swapRequests.length === 0) return baseSlot;

  const refNow = options?.now || new Date();
  const hours = options?.operationalHours || DEFAULT_OPERATIONAL_HOURS;

  const approvedSwaps = swapRequests
    .filter((r) => r.status === 'approved' && (r.effectiveDate || r.toEffectiveDate))
    .sort(
      (a, b) =>
        Date.parse(a.respondedAt || a.createdAt || '') -
        Date.parse(b.respondedAt || b.createdAt || '')
    );

  let working: ShiftAssignmentSlot & {
    tempSwapInfo?: {
      swapId: string;
      primaryOriginalName?: string;
      adminOriginalName?: string;
      effectiveDate: string;
    };
  } = { ...baseSlot };

  for (const swap of approvedSwaps) {
    const matchesFromSlot =
      swap.fromWeek === baseSlot.week &&
      swap.fromDay === baseSlot.day &&
      swap.fromShift === baseSlot.shift;

    const matchesFromDate =
      swap.effectiveDate === targetDateStr ||
      Boolean(
        options?.allowUpcomingCycleInGrid &&
          options?.nextOccurrenceDateStr &&
          swap.effectiveDate === options.nextOccurrenceDateStr
      );

    const matchesFrom =
      matchesFromSlot && matchesFromDate && !isSwapPartEnded(swap, 'from', refNow, hours);

    const matchesToSlot =
      swap.swapType === 'swap_slot' &&
      swap.toWeek === baseSlot.week &&
      swap.toDay === baseSlot.day &&
      swap.toShift === baseSlot.shift;

    const matchesToDate =
      swap.toEffectiveDate === targetDateStr ||
      Boolean(
        options?.allowUpcomingCycleInGrid &&
          options?.nextOccurrenceDateStr &&
          swap.toEffectiveDate === options.nextOccurrenceDateStr
      );

    const matchesTo =
      matchesToSlot && matchesToDate && !isSwapPartEnded(swap, 'to', refNow, hours);

    if (!matchesFrom && !matchesTo) continue;

    if (matchesFrom) {
      const displayDate = swap.effectiveDate || targetDateStr;
      if (swap.fromPosition === 'admin') {
        const orig = working.adminStaffName;
        working.adminStaffName = swap.toStaffName;
        working.adminEmployeeId = swap.toEmployeeId;
        working.noAdminNote = '';
        working.tempSwapInfo = {
          swapId: swap.id,
          adminOriginalName: orig || swap.fromStaffName,
          effectiveDate: displayDate,
        };
      } else {
        const orig = working.primaryStaffName;
        working.isLibur = false;
        working.primaryStaffName = swap.toStaffName;
        working.primaryEmployeeId = swap.toEmployeeId;
        if (!working.primaryRoleLabel || working.primaryRoleLabel === 'Libur') {
          working.primaryRoleLabel = working.shift === 'pagi' ? 'Shift Pagi' : 'Host';
        }
        working.tempSwapInfo = {
          swapId: swap.id,
          primaryOriginalName: orig || swap.fromStaffName,
          effectiveDate: displayDate,
        };
      }
    } else if (matchesTo) {
      const displayDate = swap.toEffectiveDate || targetDateStr;
      const targetPos: ShiftSlotPosition = swap.toPosition || 'primary';
      if (targetPos === 'admin') {
        const orig = working.adminStaffName;
        working.adminStaffName = swap.fromStaffName;
        working.adminEmployeeId = swap.fromEmployeeId;
        working.noAdminNote = '';
        working.tempSwapInfo = {
          swapId: swap.id,
          adminOriginalName: orig || swap.toStaffName,
          effectiveDate: displayDate,
        };
      } else {
        const orig = working.primaryStaffName;
        working.isLibur = false;
        working.primaryStaffName = swap.fromStaffName;
        working.primaryEmployeeId = swap.fromEmployeeId;
        if (!working.primaryRoleLabel || working.primaryRoleLabel === 'Libur') {
          working.primaryRoleLabel = working.shift === 'pagi' ? 'Shift Pagi' : 'Host';
        }
        working.tempSwapInfo = {
          swapId: swap.id,
          primaryOriginalName: orig || swap.toStaffName,
          effectiveDate: displayDate,
        };
      }
    }
  }

  return working;
}

export function getEffectiveSlotsForDate(
  schedule: StoreShiftSchedule,
  swapRequests: ShiftSwapRequest[],
  date: Date = new Date()
): ShiftAssignmentSlot[] {
  const activeWeek = resolveActiveWeek(schedule, date);
  const dayKey = getDayKeyFromDate(date);
  const dateStr = getLocalDateString(date);
  return (schedule.slots || [])
    .filter((s) => s.week === activeWeek && s.day === dayKey)
    .map((slot) =>
      applyTemporarySwapsToSlot(slot, swapRequests, dateStr, {
        now: date,
        operationalHours: schedule.operationalHours,
      })
    );
}

export function isUserAssignedToSlot(
  user: CurrentUser | null | undefined,
  slot: ShiftAssignmentSlot | null | undefined
): boolean {
  if (!user || !slot || slot.isLibur) return false;
  const primaryMatch =
    Boolean(slot.primaryStaffName?.trim() || slot.primaryEmployeeId) &&
    doesUserMatchStaffName(user, slot.primaryStaffName, slot.primaryEmployeeId);
  const adminMatch =
    Boolean(slot.adminStaffName?.trim() || slot.adminEmployeeId) &&
    doesUserMatchStaffName(user, slot.adminStaffName, slot.adminEmployeeId);
  return primaryMatch || adminMatch;
}

export function findTriggeredLiveAlarm(
  schedule: StoreShiftSchedule,
  now: Date = new Date(),
  swapRequests: ShiftSwapRequest[] = [],
  targetUser?: CurrentUser | null
): TriggeredLiveAlarmInfo | null {
  // Alarm sebelum live selalu otomatis aktif dan tidak dapat dinonaktifkan
  const leadMinutes = Math.max(1, Math.min(180, Number(schedule?.alarmSettings?.minutesBeforeLive) || 15));
  const activeShifts = schedule?.alarmSettings?.alarmShifts?.length
    ? schedule.alarmSettings.alarmShifts
    : (['pagi', 'siang', 'malam'] as ShiftPeriodKey[]);

  const activeWeek = resolveActiveWeek(schedule, now);
  const dayKey = getDayKeyFromDate(now);
  const dateStr = getLocalDateString(now);

  const nowSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const nowMinutesFloat = nowSeconds / 60;

  const todaySlots = (schedule.slots || [])
    .filter((s) => s.week === activeWeek && s.day === dayKey)
    .map((s) =>
      applyTemporarySwapsToSlot(s, swapRequests, dateStr, {
        now,
        operationalHours: schedule.operationalHours,
      })
    )
    .filter((s) => !s.isLibur && Boolean(s.primaryStaffName?.trim()));

  for (const shift of SHIFT_PERIODS_ORDER) {
    if (!activeShifts.includes(shift)) continue;
    const slot = todaySlots.find((s) => s.shift === shift);
    if (!slot) continue;

    // Jika targetUser diberikan, alarm HANYA muncul pada akun/HP petugas (Host/Admin) yang memulai shift tersebut
    if (targetUser && !isUserAssignedToSlot(targetUser, slot)) {
      continue;
    }

    const hours = schedule.operationalHours?.[shift] || DEFAULT_OPERATIONAL_HOURS[shift];
    const startMinutes = parseTimeToMinutes(hours.start, false);
    const windowStart = startMinutes - leadMinutes;
    const windowEnd = startMinutes + 5;

    if (nowMinutesFloat >= windowStart && nowMinutesFloat <= windowEnd) {
      const secondsUntilStart = startMinutes * 60 - nowSeconds;
      const minutesUntilStart = Math.max(0, Math.ceil(secondsUntilStart / 60));
      return {
        alarmKey: `${dateStr}_w${activeWeek}_${shift}`,
        dateStr,
        week: activeWeek,
        day: dayKey,
        shift,
        slot,
        startTime: hours.start,
        endTime: hours.end,
        minutesUntilStart,
        secondsUntilStart,
        isLiveStarted: secondsUntilStart <= 0,
      };
    }
  }

  return null;
}

export interface NextShiftCountdownInfo {
  week: ShiftWeekNumber;
  day: WeekDayKey;
  shift: ShiftPeriodKey;
  slot: ShiftAssignmentSlot;
  startTime: string;
  endTime: string;
  secondsRemaining: number;
  isOngoing: boolean;
}

export function getNextScheduledShiftInfo(
  schedule: StoreShiftSchedule,
  now: Date = new Date(),
  swapRequests: ShiftSwapRequest[] = []
): NextShiftCountdownInfo | null {
  const activeWeek = resolveActiveWeek(schedule, now);
  const dayKey = getDayKeyFromDate(now);
  const todayDateStr = getLocalDateString(now);
  const nowSeconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();

  const todaySlots = (schedule.slots || [])
    .filter((s) => s.week === activeWeek && s.day === dayKey)
    .map((s) =>
      applyTemporarySwapsToSlot(s, swapRequests, todayDateStr, {
        now,
        operationalHours: schedule.operationalHours,
      })
    )
    .filter((s) => !s.isLibur && Boolean(s.primaryStaffName?.trim()));

  // 1. Check if a shift is currently ongoing today
  for (const shift of SHIFT_PERIODS_ORDER) {
    const slot = todaySlots.find((s) => s.shift === shift);
    if (!slot) continue;
    const hours = schedule.operationalHours?.[shift] || DEFAULT_OPERATIONAL_HOURS[shift];
    const startSec = parseTimeToMinutes(hours.start, false) * 60;
    const endSec = parseTimeToMinutes(hours.end, true) * 60;
    if (nowSeconds >= startSec && nowSeconds < endSec) {
      return {
        week: activeWeek,
        day: dayKey,
        shift,
        slot,
        startTime: hours.start,
        endTime: hours.end,
        secondsRemaining: endSec - nowSeconds,
        isOngoing: true,
      };
    }
  }

  // 2. Find upcoming shift today
  for (const shift of SHIFT_PERIODS_ORDER) {
    const slot = todaySlots.find((s) => s.shift === shift);
    if (!slot) continue;
    const hours = schedule.operationalHours?.[shift] || DEFAULT_OPERATIONAL_HOURS[shift];
    const startSec = parseTimeToMinutes(hours.start, false) * 60;
    if (nowSeconds < startSec) {
      return {
        week: activeWeek,
        day: dayKey,
        shift,
        slot,
        startTime: hours.start,
        endTime: hours.end,
        secondsRemaining: startSec - nowSeconds,
        isOngoing: false,
      };
    }
  }

  // 3. Look ahead up to 14 days for the next assigned shift
  for (let offset = 1; offset <= 14; offset++) {
    const future = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const futureWeek = resolveActiveWeek(schedule, future);
    const futureDayKey = getDayKeyFromDate(future);
    const futureDateStr = getLocalDateString(future);
    const futureSlots = (schedule.slots || [])
      .filter((s) => s.week === futureWeek && s.day === futureDayKey)
      .map((s) =>
        applyTemporarySwapsToSlot(s, swapRequests, futureDateStr, {
          now,
          operationalHours: schedule.operationalHours,
        })
      )
      .filter((s) => !s.isLibur && Boolean(s.primaryStaffName?.trim()));
    for (const shift of SHIFT_PERIODS_ORDER) {
      const slot = futureSlots.find((s) => s.shift === shift);
      if (!slot) continue;
      const hours = schedule.operationalHours?.[shift] || DEFAULT_OPERATIONAL_HOURS[shift];
      const startSec = parseTimeToMinutes(hours.start, false) * 60;
      return {
        week: futureWeek,
        day: futureDayKey,
        shift,
        slot,
        startTime: hours.start,
        endTime: hours.end,
        secondsRemaining: offset * 24 * 3600 - nowSeconds + startSec,
        isOngoing: false,
      };
    }
  }

  return null;
}

export function normalizeStaffToken(value?: string): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function doesUserMatchStaffName(
  user: CurrentUser | null | undefined,
  staffName?: string,
  employeeId?: string
): boolean {
  if (!user) return false;
  if (employeeId && (employeeId === user.id || employeeId === user.employeeProfile?.id)) {
    return true;
  }
  const target = normalizeStaffToken(staffName);
  if (!target) return false;

  const candidates = [
    user.name,
    user.username,
    user.employeeProfile?.name,
    user.employeeProfile?.username,
    ...(user.isOwner
      ? ['owner', user.storeName ? `owner ${user.storeName}` : '']
      : []),
  ]
    .map(normalizeStaffToken)
    .filter(Boolean);

  return candidates.some((cand) => cand === target);
}

export function isShellyafanyName(value?: string): boolean {
  const compact = normalizeStaffToken(value).replace(/\s+/g, '');
  return compact === 'shellyafany';
}

export function isScheduleConflictExemptStaff(params: {
  staffName?: string;
  employeeId?: string;
  employees?: Employee[];
  ownerUser?: CurrentUser | null;
}): boolean {
  const { staffName, employeeId, employees = [], ownerUser } = params;
  const nameToken = normalizeStaffToken(staffName);

  if (isShellyafanyName(staffName)) {
    return true;
  }

  const matchedEmp =
    (employeeId ? employees.find((e) => e.id === employeeId) : undefined) ||
    (nameToken
      ? employees.find(
          (e) =>
            normalizeStaffToken(e.name) === nameToken ||
            normalizeStaffToken(e.username) === nameToken
        )
      : undefined);

  if (matchedEmp) {
    if (matchedEmp.roles?.includes('owner')) return true;
    if (isShellyafanyName(matchedEmp.name) || isShellyafanyName(matchedEmp.username)) {
      return true;
    }
  }

  if (ownerUser && (ownerUser.isOwner || ownerUser.roles?.includes('owner'))) {
    if (doesUserMatchStaffName(ownerUser, staffName, employeeId)) {
      return true;
    }
  }

  if (nameToken === 'owner' || nameToken.startsWith('owner ')) {
    return true;
  }

  return false;
}

export interface RegisteredStaffChoice {
  name: string;
  employeeId: string;
  username?: string;
  roles: string[];
  isHost: boolean;
  isAdmin: boolean;
  isOwner: boolean;
}

export function getRegisteredStaffChoices(employees: Employee[]): RegisteredStaffChoice[] {
  const map = new Map<string, RegisteredStaffChoice>();
  (employees || []).forEach((emp) => {
    if (!emp?.id || !emp?.name || emp.isActive === false) return;
    const roles = Array.isArray(emp.roles) ? emp.roles : [];
    const isHost = roles.includes('host');
    const isAdmin = roles.includes('admin_toko');
    const isOwner = roles.includes('owner');
    map.set(emp.id, {
      name: emp.name.trim(),
      employeeId: emp.id,
      username: emp.username,
      roles,
      isHost,
      isAdmin,
      isOwner,
    });
  });
  return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export function resolveStaffChoices(employees: Employee[], _slots: ShiftAssignmentSlot[]): {
  name: string;
  employeeId?: string;
  roles?: string[];
}[] {
  return getRegisteredStaffChoices(employees).map((c) => ({
    name: c.name,
    employeeId: c.employeeId,
    roles: c.roles,
  }));
}

export function validateScheduleRulesForSlots(
  slots: ShiftAssignmentSlot[],
  options?: {
    employees?: Employee[];
    ownerUser?: CurrentUser | null;
  }
): string[] {
  const warnings: string[] = [];
  const employees = options?.employees || [];
  const ownerUser = options?.ownerUser || null;

  for (const week of [1, 2] as ShiftWeekNumber[]) {
    for (const day of WEEK_DAYS_ORDER) {
      const daySlots = slots.filter((s) => s.week === week && s.day === day);
      const assignedToday = new Map<string, { displayName: string; count: number }>();

      for (const slot of daySlots) {
        if (slot.isLibur) continue;
        const pName = normalizeStaffToken(slot.primaryStaffName);
        const aName = normalizeStaffToken(slot.adminStaffName);
        const pExempt = pName
          ? isScheduleConflictExemptStaff({
              staffName: slot.primaryStaffName,
              employeeId: slot.primaryEmployeeId,
              employees,
              ownerUser,
            })
          : false;
        const aExempt = aName
          ? isScheduleConflictExemptStaff({
              staffName: slot.adminStaffName,
              employeeId: slot.adminEmployeeId,
              employees,
              ownerUser,
            })
          : false;

        const samePersonInSlot =
          Boolean(pName && aName && pName === aName) ||
          Boolean(
            slot.primaryEmployeeId &&
              slot.adminEmployeeId &&
              slot.primaryEmployeeId === slot.adminEmployeeId
          );

        if (samePersonInSlot && !pExempt && !aExempt) {
          warnings.push(
            `Minggu ${week} ${WEEK_DAY_LABELS[day]} (${slot.shift}): ${slot.primaryStaffName} merangkap Host & Admin di sesi yang sama.`
          );
        }

        if (pName && !pExempt) {
          const prev = assignedToday.get(pName);
          assignedToday.set(pName, {
            displayName: prev?.displayName || slot.primaryStaffName.trim() || pName,
            count: (prev?.count || 0) + 1,
          });
        }
        if (aName && !samePersonInSlot && !aExempt) {
          const prev = assignedToday.get(aName);
          assignedToday.set(aName, {
            displayName: prev?.displayName || (slot.adminStaffName || '').trim() || aName,
            count: (prev?.count || 0) + 1,
          });
        }
      }

      assignedToday.forEach(({ displayName, count }) => {
        if (count > 1) {
          warnings.push(
            `Minggu ${week} ${WEEK_DAY_LABELS[day]}: ${displayName} terjadwal ${count}x dalam sehari (maks. 1 shift/hari).`
          );
        }
      });
    }
  }

  return Array.from(new Set(warnings));
}

export function applySwapToSlots(
  slots: ShiftAssignmentSlot[],
  swap: Pick<
    ShiftSwapRequest,
    | 'swapType'
    | 'fromWeek'
    | 'fromDay'
    | 'fromShift'
    | 'fromPosition'
    | 'fromStaffName'
    | 'fromEmployeeId'
    | 'toWeek'
    | 'toDay'
    | 'toShift'
    | 'toPosition'
    | 'toStaffName'
    | 'toEmployeeId'
  >
): ShiftAssignmentSlot[] {
  const cloned = slots.map((s) => ({ ...s }));
  const fromSlot = cloned.find(
    (s) => s.week === swap.fromWeek && s.day === swap.fromDay && s.shift === swap.fromShift
  );
  if (!fromSlot) return cloned;

  const setSlotPerson = (
    slot: ShiftAssignmentSlot,
    pos: ShiftSlotPosition,
    name: string,
    empId?: string
  ) => {
    if (pos === 'admin') {
      slot.adminStaffName = name;
      slot.adminEmployeeId = empId;
      slot.noAdminNote = '';
    } else {
      slot.isLibur = false;
      slot.primaryStaffName = name;
      slot.primaryEmployeeId = empId;
      if (!slot.primaryRoleLabel || slot.primaryRoleLabel === 'Libur') {
        slot.primaryRoleLabel = slot.shift === 'pagi' ? 'Shift Pagi' : 'Host';
      }
    }
  };

  if (swap.swapType === 'swap_slot' && swap.toWeek && swap.toDay && swap.toShift) {
    const toSlot = cloned.find(
      (s) => s.week === swap.toWeek && s.day === swap.toDay && s.shift === swap.toShift
    );
    if (toSlot) {
      const targetPos: ShiftSlotPosition = swap.toPosition || 'primary';
      const origFromName =
        swap.fromPosition === 'admin' ? fromSlot.adminStaffName || '' : fromSlot.primaryStaffName;
      const origFromEmpId =
        swap.fromPosition === 'admin' ? fromSlot.adminEmployeeId : fromSlot.primaryEmployeeId;

      const origToName =
        targetPos === 'admin' ? toSlot.adminStaffName || '' : toSlot.primaryStaffName;
      const origToEmpId =
        targetPos === 'admin' ? toSlot.adminEmployeeId : toSlot.primaryEmployeeId;

      setSlotPerson(fromSlot, swap.fromPosition, origToName || swap.toStaffName, origToEmpId || swap.toEmployeeId);
      setSlotPerson(toSlot, targetPos, origFromName || swap.fromStaffName, origFromEmpId || swap.fromEmployeeId);
      return cloned;
    }
  }

  setSlotPerson(fromSlot, swap.fromPosition, swap.toStaffName, swap.toEmployeeId);
  return cloned;
}

export function formatSlotShortLabel(
  week: ShiftWeekNumber,
  day: WeekDayKey,
  shift: ShiftPeriodKey,
  roleLabel?: string
): string {
  const shiftCap = shift === 'pagi' ? 'Pagi' : shift === 'siang' ? 'Siang' : 'Malam';
  const rolePart = roleLabel ? ` (${roleLabel})` : '';
  return `Minggu ${week} • ${WEEK_DAY_LABELS[day]} ${shiftCap}${rolePart}`;
}

export function getSwapApprover(
  swap: Pick<
    ShiftSwapRequest,
    | 'approverStaffName'
    | 'approverEmployeeId'
    | 'toStaffName'
    | 'toEmployeeId'
    | 'fromStaffName'
    | 'fromEmployeeId'
    | 'requestedByUserId'
    | 'requestedByName'
  >
): { staffName: string; employeeId?: string } {
  if (swap.approverStaffName || swap.approverEmployeeId) {
    return {
      staffName: swap.approverStaffName || swap.toStaffName,
      employeeId: swap.approverEmployeeId,
    };
  }
  const reqId = swap.requestedByUserId;
  const reqToken = normalizeStaffToken(swap.requestedByName);
  const matchesTo =
    (reqId && swap.toEmployeeId && reqId === swap.toEmployeeId) ||
    (reqToken && normalizeStaffToken(swap.toStaffName) === reqToken);
  if (matchesTo) {
    return {
      staffName: swap.fromStaffName,
      employeeId: swap.fromEmployeeId,
    };
  }
  return {
    staffName: swap.toStaffName,
    employeeId: swap.toEmployeeId,
  };
}

export function isSwapRequester(
  user: CurrentUser | null | undefined,
  swap: ShiftSwapRequest | null | undefined
): boolean {
  if (!user || !swap) return false;
  if (swap.requestedByUserId && swap.requestedByUserId === user.id) return true;
  if (
    swap.requestedByUserId &&
    user.employeeProfile?.id &&
    swap.requestedByUserId === user.employeeProfile.id
  ) {
    return true;
  }
  if (
    swap.requestedByName &&
    doesUserMatchStaffName(user, swap.requestedByName, swap.requestedByUserId)
  ) {
    return true;
  }
  return false;
}

export function canUserConfirmSwap(
  user: CurrentUser | null | undefined,
  swap: ShiftSwapRequest | null | undefined,
  employees?: Employee[]
): boolean {
  if (!user || !swap || swap.status !== 'pending') return false;
  // Pengaju tidak pernah boleh menyetujui/ACC pengajuannya sendiri
  if (isSwapRequester(user, swap)) return false;
  const approver = getSwapApprover(swap);
  if (doesUserMatchStaffName(user, approver.staffName, approver.employeeId)) {
    return true;
  }
  if (user.isOwner && employees && employees.length > 0) {
    const appNameToken = normalizeStaffToken(approver.staffName);
    const matchedOwnerEmp = employees.find(
      (emp) =>
        emp.roles?.includes('owner') &&
        ((approver.employeeId && emp.id === approver.employeeId) ||
          (appNameToken &&
            (normalizeStaffToken(emp.name) === appNameToken ||
              normalizeStaffToken(emp.username) === appNameToken)))
    );
    if (matchedOwnerEmp) return true;
  }
  return false;
}

