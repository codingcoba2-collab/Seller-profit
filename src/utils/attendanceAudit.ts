import { AttendanceRecord, CurrentUser, Employee, SalesRecord, SteamSortirRecord, UserRole } from '../types';
import { formatAttendanceRole, getTodayString } from './formatters';
import { isOwnEmployeeRecord } from './employeePermissions';

export interface InvalidAttendanceItem {
  key: string;
  attendanceId: string;
  date: string; // YYYY-MM-DD
  employeeId: string;
  employeeName: string;
  traineeName?: string;
  roleLabel: string;
  salaryType: 'hourly' | 'daily';
  hoursWorked: number;
  isToday: boolean;
}

export interface AssistenOverlapResult {
  hasConflict: boolean;
  conflictTypes: string[]; // 'steam' | 'pengukuran'
  otherRoleLabels: string[];
  reason: string;
  matchedWorkerDirectly: boolean;
}

export interface PendingAssistenVerificationItem {
  key: string;
  attendanceId: string;
  attendanceRecord: AttendanceRecord;
  date: string;
  employeeId: string;
  employeeName: string;
  roleLabel: string;
  roles: string[];
  otherRoleLabels: string[];
  conflictTypes: string[];
  reason: string;
  salaryType: 'hourly' | 'daily';
  hoursWorked: number;
  notes?: string;
  matchedWorkerDirectly: boolean;
}

interface RawInvalidAttendanceEntry {
  att: AttendanceRecord;
  attDate: string;
  matchedEmp?: Employee;
  dedupKey: string;
}

const SALES_LINKED_ROLES = new Set<string>(['host', 'admin_toko', 'training']);
const STEAM_OR_UKUR_PROCESS_TYPES = new Set<string>(['steam', 'sortir', 'sortir_dan_steam']);

export function parseAttendanceRoles(att: AttendanceRecord, emp?: Employee): string[] {
  const fromExecuted = Array.isArray(att.rolesExecuted)
    ? att.rolesExecuted.map((r) => String(r).trim().toLowerCase()).filter(Boolean)
    : [];
  if (fromExecuted.length > 0) return Array.from(new Set(fromExecuted));

  const fromRoleStr = (att.role || '')
    .split(',')
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);
  if (fromRoleStr.length > 0) return Array.from(new Set(fromRoleStr));

  if (emp && Array.isArray(emp.roles) && emp.roles.length > 0) {
    return Array.from(new Set(emp.roles.map((r) => String(r).trim().toLowerCase()).filter(Boolean)));
  }
  return [];
}

function isEmployeePresentInSale(
  sale: SalesRecord,
  candidateIds: Set<string>,
  candidateNamesLower: Set<string>
): boolean {
  const saleIds: string[] = [
    ...(sale.hostIds || []),
    ...(sale.adminIds || []),
    sale.adminId || '',
    sale.recordedById || '',
  ]
    .map((id) => (id || '').trim())
    .filter(Boolean);

  for (const id of saleIds) {
    if (candidateIds.has(id)) return true;
  }

  const saleNamesLower: string[] = [
    ...(sale.hostNames || []),
    ...(sale.adminNames || []),
    sale.adminName || '',
    sale.recordedBy || '',
  ]
    .map((name) => (name || '').trim().toLowerCase())
    .filter(Boolean);

  for (const name of saleNamesLower) {
    if (candidateNamesLower.has(name)) return true;
  }

  return false;
}

function isEmployeeInSteamSortirRecord(
  log: SteamSortirRecord,
  candidateIds: Set<string>,
  candidateNamesLower: Set<string>
): boolean {
  const ids = [...(log.employeeIds || []), log.recordedById || '']
    .map((id) => (id || '').trim())
    .filter(Boolean);
  for (const id of ids) {
    if (candidateIds.has(id)) return true;
  }

  const names = [...(log.employeeNames || []), log.recordedBy || '']
    .map((name) => (name || '').trim().toLowerCase())
    .filter(Boolean);
  for (const name of names) {
    if (candidateNamesLower.has(name)) return true;
  }

  return false;
}

function isOwnerRecordedAttendance(att: AttendanceRecord, employees: Employee[]): boolean {
  if (att.recordedById && att.recordedById.toLowerCase().startsWith('owner-')) {
    return true;
  }
  if (att.recordedById) {
    const recorder = employees.find((e) => e.id === att.recordedById);
    if (recorder && recorder.roles?.includes('owner')) return true;
  }
  return false;
}

/**
 * Mendeteksi apakah kehadiran dengan role 'assisten' diinput pada tanggal/waktu yang sama
 * dengan aktivitas Steam atau Pengukuran (Sortir/Ukur).
 */
export function detectAssistenSteamUkurOverlap(params: {
  attendanceRecord: AttendanceRecord;
  allAttendance: AttendanceRecord[];
  steamSortirLogs: SteamSortirRecord[];
  employees: Employee[];
}): AssistenOverlapResult {
  const { attendanceRecord, allAttendance, steamSortirLogs, employees } = params;

  const attDate = (attendanceRecord.date || '').slice(0, 10);
  if (!attDate) {
    return { hasConflict: false, conflictTypes: [], otherRoleLabels: [], reason: '', matchedWorkerDirectly: false };
  }

  const attNameLower = (attendanceRecord.employeeName || '').trim().toLowerCase();
  const matchedEmp = employees.find(
    (e) =>
      e.id === attendanceRecord.employeeId ||
      (attNameLower && (e.name || '').trim().toLowerCase() === attNameLower)
  );

  const attRoles = parseAttendanceRoles(attendanceRecord, matchedEmp);
  if (!attRoles.includes('assisten')) {
    return { hasConflict: false, conflictTypes: [], otherRoleLabels: [], reason: '', matchedWorkerDirectly: false };
  }

  const candidateIds = new Set<string>();
  if (attendanceRecord.employeeId) candidateIds.add(attendanceRecord.employeeId.trim());
  if (matchedEmp?.id) candidateIds.add(matchedEmp.id.trim());

  const candidateNamesLower = new Set<string>();
  if (attNameLower) candidateNamesLower.add(attNameLower);
  if (matchedEmp?.name) candidateNamesLower.add(matchedEmp.name.trim().toLowerCase());
  if (matchedEmp?.username) candidateNamesLower.add(matchedEmp.username.trim().toLowerCase());

  const conflictTypeSet = new Set<string>();
  const otherRoleSet = new Set<string>();
  let matchedWorkerDirectly = false;

  // 1. Cek kombinasi role langsung pada catatan kehadiran yang sama
  if (attRoles.includes('steam')) {
    conflictTypeSet.add('steam');
    otherRoleSet.add('Steam');
    matchedWorkerDirectly = true;
  }
  if (attRoles.includes('sortir')) {
    conflictTypeSet.add('pengukuran');
    otherRoleSet.add('Pengukuran / Sortir');
    matchedWorkerDirectly = true;
  }

  // 2. Cek kehadiran lain milik pegawai yang sama pada tanggal yang sama dengan role steam/sortir
  for (const other of allAttendance) {
    if (!other || other.id === attendanceRecord.id) continue;
    if (other.ownerVerificationStatus === 'rejected') continue;
    if ((other.date || '').slice(0, 10) !== attDate) continue;

    const otherId = (other.employeeId || '').trim();
    const otherNameLow = (other.employeeName || '').trim().toLowerCase();
    const sameEmployee =
      (otherId && candidateIds.has(otherId)) ||
      (otherNameLow && candidateNamesLower.has(otherNameLow));
    if (!sameEmployee) continue;

    const otherRoles = parseAttendanceRoles(other, matchedEmp);
    if (otherRoles.includes('steam')) {
      conflictTypeSet.add('steam');
      otherRoleSet.add('Steam');
      matchedWorkerDirectly = true;
    }
    if (otherRoles.includes('sortir')) {
      conflictTypeSet.add('pengukuran');
      otherRoleSet.add('Pengukuran / Sortir');
      matchedWorkerDirectly = true;
    }
  }

  // 3. Cek log Steam atau Pengukuran/Sortir pada tanggal yang sama di toko
  const matchingSteamUkurLogs = steamSortirLogs.filter(
    (log) =>
      log &&
      (log.date || '').slice(0, 10) === attDate &&
      STEAM_OR_UKUR_PROCESS_TYPES.has(log.processType)
  );

  for (const log of matchingSteamUkurLogs) {
    if (isEmployeeInSteamSortirRecord(log, candidateIds, candidateNamesLower)) {
      matchedWorkerDirectly = true;
    }
    if (log.processType === 'steam') {
      conflictTypeSet.add('steam');
      otherRoleSet.add('Steam');
    } else if (log.processType === 'sortir') {
      conflictTypeSet.add('pengukuran');
      otherRoleSet.add('Pengukuran / Sortir');
    } else if (log.processType === 'sortir_dan_steam') {
      conflictTypeSet.add('steam');
      conflictTypeSet.add('pengukuran');
      otherRoleSet.add('Steam');
      otherRoleSet.add('Pengukuran / Sortir');
    }
  }

  if (conflictTypeSet.size === 0) {
    return { hasConflict: false, conflictTypes: [], otherRoleLabels: [], reason: '', matchedWorkerDirectly: false };
  }

  // Sertakan juga role lain yang tercatat pada attendanceRecord selain 'assisten'
  for (const r of attRoles) {
    if (r === 'assisten' || r === 'steam' || r === 'sortir') continue;
    otherRoleSet.add(formatAttendanceRole(r));
  }

  const conflictTypes = Array.from(conflictTypeSet);
  const otherRoleLabels = Array.from(otherRoleSet);
  const labelText = otherRoleLabels.join(' & ');

  let reason = '';
  if (matchedWorkerDirectly && matchingSteamUkurLogs.length > 0) {
    reason = `Pegawai masuk sebagai Assisten dan juga tercatat pada aktivitas ${labelText} pada tanggal yang sama.`;
  } else if (matchingSteamUkurLogs.length > 0) {
    reason = `Kehadiran Assisten diinput bersamaan dengan waktu pengerjaan ${labelText} (${matchingSteamUkurLogs.length} catatan) pada tanggal yang sama.`;
  } else {
    reason = `Kehadiran Assisten diinput bersamaan dengan role ${labelText} pada tanggal yang sama.`;
  }

  return {
    hasConflict: true,
    conflictTypes,
    otherRoleLabels,
    reason,
    matchedWorkerDirectly,
  };
}

/**
 * Menetapkan status verifikasi Owner saat data kehadiran disimpan.
 */
export function evaluateAttendanceVerificationForSave(params: {
  record: AttendanceRecord;
  isOwnerActor: boolean;
  actorName: string;
  allAttendance: AttendanceRecord[];
  steamSortirLogs: SteamSortirRecord[];
  employees: Employee[];
}): {
  record: AttendanceRecord;
  requiresOwnerVerification: boolean;
  overlap: AssistenOverlapResult;
} {
  const { record, isOwnerActor, actorName, allAttendance, steamSortirLogs, employees } = params;

  const overlap = detectAssistenSteamUkurOverlap({
    attendanceRecord: record,
    allAttendance,
    steamSortirLogs,
    employees,
  });

  if (isOwnerActor) {
    const attRoles = parseAttendanceRoles(record);
    const shouldMarkApproved =
      attRoles.includes('assisten') ||
      record.ownerVerificationStatus === 'pending' ||
      record.ownerVerificationStatus === 'approved' ||
      overlap.hasConflict;

    const cleanRecord: AttendanceRecord = {
      ...record,
      ...(shouldMarkApproved
        ? {
            ownerVerificationStatus: 'approved' as const,
            ownerVerifiedAt: new Date().toISOString(),
            ownerVerifiedBy: actorName || 'Owner',
          }
        : {}),
    };
    if (!shouldMarkApproved) {
      delete cleanRecord.ownerVerificationStatus;
    }
    delete cleanRecord.ownerVerificationReason;
    delete cleanRecord.ownerVerificationConflictTypes;

    return {
      record: cleanRecord,
      requiresOwnerVerification: false,
      overlap,
    };
  }

  if (overlap.hasConflict) {
    const pendingRecord: AttendanceRecord = {
      ...record,
      ownerVerificationStatus: 'pending',
      ownerVerificationReason: overlap.reason,
      ownerVerificationConflictTypes: overlap.conflictTypes,
    };
    delete pendingRecord.ownerVerifiedAt;
    delete pendingRecord.ownerVerifiedBy;

    return {
      record: pendingRecord,
      requiresOwnerVerification: true,
      overlap,
    };
  }

  const clearedRecord: AttendanceRecord = { ...record };
  delete clearedRecord.ownerVerificationStatus;
  delete clearedRecord.ownerVerificationReason;
  delete clearedRecord.ownerVerificationConflictTypes;
  delete clearedRecord.ownerVerifiedAt;
  delete clearedRecord.ownerVerifiedBy;

  return {
    record: clearedRecord,
    requiresOwnerVerification: false,
    overlap,
  };
}

export function getAttendanceOwnerVerificationStatus(params: {
  att: AttendanceRecord;
  allAttendance: AttendanceRecord[];
  steamSortirLogs: SteamSortirRecord[];
  employees: Employee[];
}): {
  status: 'normal' | 'pending' | 'approved' | 'rejected';
  reason?: string;
  conflictTypes: string[];
  otherRoleLabels: string[];
  matchedWorkerDirectly: boolean;
} {
  const { att, allAttendance, steamSortirLogs, employees } = params;

  if (att.ownerVerificationStatus === 'approved') {
    return {
      status: 'approved',
      reason: att.ownerVerificationReason,
      conflictTypes: att.ownerVerificationConflictTypes || [],
      otherRoleLabels: [],
      matchedWorkerDirectly: false,
    };
  }

  if (att.ownerVerificationStatus === 'rejected') {
    return {
      status: 'rejected',
      reason: att.ownerVerificationReason || 'Kehadiran ditolak oleh Owner.',
      conflictTypes: att.ownerVerificationConflictTypes || [],
      otherRoleLabels: [],
      matchedWorkerDirectly: false,
    };
  }

  const overlap = detectAssistenSteamUkurOverlap({
    attendanceRecord: att,
    allAttendance,
    steamSortirLogs,
    employees,
  });

  if (att.ownerVerificationStatus === 'pending') {
    const fallbackLabels =
      overlap.otherRoleLabels.length > 0
        ? overlap.otherRoleLabels
        : (att.ownerVerificationConflictTypes || []).map((t) =>
            t === 'steam' ? 'Steam' : t === 'pengukuran' ? 'Pengukuran / Sortir' : t
          );
    return {
      status: 'pending',
      reason: att.ownerVerificationReason || overlap.reason || 'Menunggu verifikasi Owner.',
      conflictTypes:
        overlap.conflictTypes.length > 0
          ? overlap.conflictTypes
          : att.ownerVerificationConflictTypes || [],
      otherRoleLabels: fallbackLabels,
      matchedWorkerDirectly: overlap.matchedWorkerDirectly,
    };
  }

  if (!isOwnerRecordedAttendance(att, employees) && overlap.hasConflict) {
    return {
      status: 'pending',
      reason: overlap.reason,
      conflictTypes: overlap.conflictTypes,
      otherRoleLabels: overlap.otherRoleLabels,
      matchedWorkerDirectly: overlap.matchedWorkerDirectly,
    };
  }

  return {
    status: 'normal',
    conflictTypes: [],
    otherRoleLabels: [],
    matchedWorkerDirectly: false,
  };
}

/**
 * Mengembalikan Set ID catatan kehadiran yang gajinya belum/tidak boleh dihitung
 * karena masih menunggu verifikasi Owner atau ditolak Owner.
 */
export function getUnverifiedAttendanceIdsForSalary(params: {
  attendance: AttendanceRecord[];
  steamSortirLogs: SteamSortirRecord[];
  employees: Employee[];
}): {
  pendingIds: Set<string>;
  rejectedIds: Set<string>;
  excludedIds: Set<string>;
} {
  const { attendance, steamSortirLogs, employees } = params;
  const pendingIds = new Set<string>();
  const rejectedIds = new Set<string>();
  const excludedIds = new Set<string>();

  for (const att of attendance) {
    if (!att || !att.id) continue;
    const verification = getAttendanceOwnerVerificationStatus({
      att,
      allAttendance: attendance,
      steamSortirLogs,
      employees,
    });
    if (verification.status === 'pending') {
      pendingIds.add(att.id);
      excludedIds.add(att.id);
    } else if (verification.status === 'rejected') {
      rejectedIds.add(att.id);
      excludedIds.add(att.id);
    }
  }

  return { pendingIds, rejectedIds, excludedIds };
}

/**
 * Mengembalikan daftar kehadiran Assisten yang menunggu verifikasi Owner.
 */
export function findPendingAssistenVerifications(params: {
  attendance: AttendanceRecord[];
  steamSortirLogs: SteamSortirRecord[];
  employees: Employee[];
}): PendingAssistenVerificationItem[] {
  const { attendance, steamSortirLogs, employees } = params;
  const items: PendingAssistenVerificationItem[] = [];

  for (const att of attendance) {
    if (!att || !att.id) continue;
    const verification = getAttendanceOwnerVerificationStatus({
      att,
      allAttendance: attendance,
      steamSortirLogs,
      employees,
    });
    if (verification.status !== 'pending') continue;

    const attNameLower = (att.employeeName || '').trim().toLowerCase();
    const matchedEmp = employees.find(
      (e) => e.id === att.employeeId || (attNameLower && (e.name || '').trim().toLowerCase() === attNameLower)
    );
    const roles = parseAttendanceRoles(att, matchedEmp);

    items.push({
      key: `${att.id}::${(att.date || '').slice(0, 10)}::${verification.conflictTypes.join(',')}`,
      attendanceId: att.id,
      attendanceRecord: att,
      date: (att.date || '').slice(0, 10),
      employeeId: att.employeeId || matchedEmp?.id || '',
      employeeName: att.employeeName || matchedEmp?.name || 'Pegawai',
      roleLabel: formatAttendanceRole(
        att.role || (att.rolesExecuted && att.rolesExecuted.join(',')) || undefined
      ),
      roles,
      otherRoleLabels: verification.otherRoleLabels,
      conflictTypes: verification.conflictTypes,
      reason: verification.reason || 'Kehadiran Assisten bersamaan dengan aktivitas Steam/Pengukuran.',
      salaryType: att.salaryType,
      hoursWorked: att.hoursWorked || 0,
      notes: att.notes,
      matchedWorkerDirectly: verification.matchedWorkerDirectly,
    });
  }

  items.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return a.employeeName.localeCompare(b.employeeName, 'id');
  });

  return items;
}

export function buildPendingVerificationSignature(items: PendingAssistenVerificationItem[]): string {
  return items
    .map((item) => item.key)
    .sort()
    .join('|');
}

export function isMonthlyAuditDay(todayStr: string = getTodayString()): boolean {
  const normalized = (todayStr || '').slice(0, 10);
  if (normalized.length < 10) return false;
  const dayNum = parseInt(normalized.slice(8, 10), 10);
  return dayNum === 29;
}

function scanInvalidAttendanceEntries(params: {
  todayStr?: string;
  attendance: AttendanceRecord[];
  sales: SalesRecord[];
  employees: Employee[];
}): RawInvalidAttendanceEntry[] {
  const { attendance, sales, employees } = params;
  const todayStr = (params.todayStr || getTodayString()).slice(0, 10);

  // Audit hanya aktif setiap tanggal 29
  if (!isMonthlyAuditDay(todayStr)) {
    return [];
  }

  const currentMonthPrefix = todayStr.slice(0, 7); // YYYY-MM

  const salesByDate = new Map<string, SalesRecord[]>();
  for (const sale of sales) {
    const saleDate = (sale.date || '').slice(0, 10);
    if (!saleDate) continue;
    const list = salesByDate.get(saleDate);
    if (list) {
      list.push(sale);
    } else {
      salesByDate.set(saleDate, [sale]);
    }
  }

  const empById = new Map<string, Employee>();
  const empByNameLower = new Map<string, Employee>();
  for (const emp of employees) {
    if (emp.id) empById.set(emp.id, emp);
    const low = (emp.name || '').trim().toLowerCase();
    if (low) empByNameLower.set(low, emp);
  }

  const results: RawInvalidAttendanceEntry[] = [];

  for (const att of attendance) {
    const attDate = (att.date || '').slice(0, 10);
    if (!attDate) continue;

    // Audit seluruh kehadiran pada bulan berjalan hingga tanggal 29
    if (!attDate.startsWith(currentMonthPrefix) || attDate > todayStr) {
      continue;
    }

    const hasWorked = att.salaryType === 'daily' || (att.hoursWorked || 0) > 0;
    if (!hasWorked) continue;

    const attNameLower = (att.employeeName || '').trim().toLowerCase();
    const matchedEmp =
      (att.employeeId ? empById.get(att.employeeId) : undefined) ||
      (attNameLower ? empByNameLower.get(attNameLower) : undefined);

    const attRoles = parseAttendanceRoles(att, matchedEmp);
    const isSalesLinked =
      attRoles.length === 0 || attRoles.some((r) => SALES_LINKED_ROLES.has(r));
    if (!isSalesLinked) continue;

    const candidateIds = new Set<string>();
    if (att.employeeId) candidateIds.add(att.employeeId.trim());
    if (matchedEmp?.id) candidateIds.add(matchedEmp.id.trim());

    const candidateNamesLower = new Set<string>();
    if (attNameLower) candidateNamesLower.add(attNameLower);
    if (matchedEmp?.name) candidateNamesLower.add(matchedEmp.name.trim().toLowerCase());
    if (matchedEmp?.username) candidateNamesLower.add(matchedEmp.username.trim().toLowerCase());
    if (att.trainingTraineeName) {
      const tr = att.trainingTraineeName.trim().toLowerCase();
      if (tr) candidateNamesLower.add(tr);
    }
    if (Array.isArray(att.trainingTraineeNames)) {
      att.trainingTraineeNames.forEach((n) => {
        const clean = (n || '').trim().toLowerCase();
        if (clean) candidateNamesLower.add(clean);
      });
    }

    if (candidateIds.size === 0 && candidateNamesLower.size === 0) continue;

    const daySales = salesByDate.get(attDate) || [];
    const hasMatchingSaleOnDate = daySales.some((sale) =>
      isEmployeePresentInSale(sale, candidateIds, candidateNamesLower)
    );

    if (!hasMatchingSaleOnDate) {
      const empIdentity = (att.employeeId || attNameLower || att.id).trim().toLowerCase();
      const traineeKey = (att.trainingTraineeName || '').trim().toLowerCase();
      const dedupKey = `${attDate}::${empIdentity}::${traineeKey}`;
      results.push({ att, attDate, matchedEmp, dedupKey });
    }
  }

  return results;
}

/**
 * Mengembalikan Set ID catatan kehadiran yang tidak sah (tidak memiliki penginputan nama
 * di Penjualan pada tanggal yang sama), sehingga gajinya tidak dihitung (hanya teraudit setiap tanggal 29).
 */
export function getInvalidAttendanceIdsForSalary(params: {
  todayStr?: string;
  attendance: AttendanceRecord[];
  sales: SalesRecord[];
  employees: Employee[];
}): Set<string> {
  const entries = scanInvalidAttendanceEntries(params);
  const invalidIds = new Set<string>();
  for (const entry of entries) {
    if (entry.att.id) {
      invalidIds.add(entry.att.id);
    }
  }
  return invalidIds;
}

export function findInvalidAttendanceWithoutSales(params: {
  todayStr?: string;
  attendance: AttendanceRecord[];
  sales: SalesRecord[];
  employees: Employee[];
  currentUser: CurrentUser;
}): InvalidAttendanceItem[] {
  const { attendance, sales, employees, currentUser } = params;
  const todayStr = (params.todayStr || getTodayString()).slice(0, 10);

  if (!isMonthlyAuditDay(todayStr)) {
    return [];
  }

  const matchedUserEmp = employees.find(
    (e) =>
      e.id === currentUser.id ||
      e.username.toLowerCase() === (currentUser.username || '').toLowerCase() ||
      e.name.toLowerCase() === (currentUser.name || '').toLowerCase()
  );
  const myProfile: Employee = matchedUserEmp ||
    currentUser.employeeProfile || {
      id: currentUser.id,
      storeId: currentUser.storeId,
      name: currentUser.name,
      username: currentUser.username,
      roles: currentUser.roles || ['host'],
      salaryType: 'hourly',
      salaryRate: 0,
      incentiveConfigs: {},
      isActive: true,
      createdAt: '',
    };
  const userRoles: UserRole[] =
    currentUser.roles && currentUser.roles.length > 0
      ? currentUser.roles
      : myProfile.roles || [];

  const canAuditAllEmployees = Boolean(
    currentUser.isOwner ||
      userRoles.includes('owner') ||
      userRoles.includes('manager') ||
      userRoles.includes('admin_toko')
  );

  const rawEntries = scanInvalidAttendanceEntries({
    todayStr,
    attendance,
    sales,
    employees,
  });

  const seenKeys = new Set<string>();
  const violations: InvalidAttendanceItem[] = [];

  for (const { att, attDate, matchedEmp, dedupKey } of rawEntries) {
    if (!canAuditAllEmployees) {
      const isSelf = isOwnEmployeeRecord(
        currentUser,
        myProfile,
        att.employeeId,
        att.employeeName
      );
      if (!isSelf) continue;
    }

    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);

    violations.push({
      key: dedupKey,
      attendanceId: att.id,
      date: attDate,
      employeeId: att.employeeId || '',
      employeeName: att.employeeName || matchedEmp?.name || 'Pegawai',
      traineeName: att.trainingTraineeName || undefined,
      roleLabel: formatAttendanceRole(
        att.role || (att.rolesExecuted && att.rolesExecuted.join(',')) || undefined
      ),
      salaryType: att.salaryType,
      hoursWorked: att.hoursWorked || 0,
      isToday: attDate === todayStr,
    });
  }

  violations.sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return a.employeeName.localeCompare(b.employeeName, 'id');
  });

  return violations;
}

export function buildAuditSignature(items: InvalidAttendanceItem[]): string {
  return items
    .map((item) => item.key)
    .sort()
    .join('|');
}
