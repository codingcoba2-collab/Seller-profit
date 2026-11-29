import { AttendanceRecord, CurrentUser, Employee, SalesRecord, UserRole } from '../types';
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

interface RawInvalidAttendanceEntry {
  att: AttendanceRecord;
  attDate: string;
  matchedEmp?: Employee;
  dedupKey: string;
}

const SALES_LINKED_ROLES = new Set<string>(['host', 'admin_toko', 'training']);

function parseAttendanceRoles(att: AttendanceRecord, emp?: Employee): string[] {
  const fromExecuted = Array.isArray(att.rolesExecuted)
    ? att.rolesExecuted.map((r) => String(r).trim().toLowerCase()).filter(Boolean)
    : [];
  if (fromExecuted.length > 0) return fromExecuted;

  const fromRoleStr = (att.role || '')
    .split(',')
    .map((r) => r.trim().toLowerCase())
    .filter(Boolean);
  if (fromRoleStr.length > 0) return fromRoleStr;

  if (emp && Array.isArray(emp.roles) && emp.roles.length > 0) {
    return emp.roles.map((r) => String(r).trim().toLowerCase()).filter(Boolean);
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
