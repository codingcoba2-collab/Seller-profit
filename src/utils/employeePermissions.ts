import { CurrentUser, Employee, UserRole } from '../types';
import { resolveCurrentEmployeeProfile } from './employeeSalary';

export type EmployeeModuleTab =
  | 'kehadiran'
  | 'penjualan'
  | 'stok'
  | 'steam'
  | 'bongkar_ball'
  | 'sortir'
  | 'pengukuran';

export interface EmployeeModulePermissions {
  isOwner: boolean;
  isAdmin: boolean;
  isHost: boolean;
  isAssisten: boolean;
  isTraining: boolean;
  canViewAllData: boolean;
  canViewSalesData: boolean;
  canInputAttendance: boolean;
  canEditAttendance: boolean;
  canOnlySelfAttendance: boolean;
  canInputSales: boolean;
  canEditSales: boolean;
  canInputStock: boolean;
  canEditStock: boolean;
  canInputSteam: boolean;
  canEditSteam: boolean;
  canInputBongkarBall: boolean;
  canEditBongkarBall: boolean;
  canInputSortir: boolean;
  canEditSortir: boolean;
  canInputMeasurement: boolean;
  canEditMeasurement: boolean;
  allowedInputTabs: EmployeeModuleTab[];
  allowedDataTabs: EmployeeModuleTab[];
}

export function getEmployeePermissions(currentUser: CurrentUser): EmployeeModulePermissions {
  const empProfile = resolveCurrentEmployeeProfile(currentUser);
  const roles: UserRole[] =
    currentUser.roles && currentUser.roles.length > 0
      ? currentUser.roles
      : empProfile.roles || [];

  const isOwner = Boolean(currentUser.isOwner || roles.includes('owner'));
  const isManager = roles.includes('manager');
  const isAdmin = roles.includes('admin_toko');
  const isHost = roles.includes('host');
  const isAssisten = roles.includes('assisten');
  const isTraining = roles.includes('training');
  const isProduction =
    roles.includes('sortir') ||
    roles.includes('steam') ||
    roles.includes('bongkar_ball') ||
    isAssisten;
  const isTrainingRestricted = isTraining && !isOwner && !isManager;

  // Aturan akses data:
  // - Owner: bisa akses semua fitur lengkap termasuk Data Stok & Sortir
  // - Admin, Host & Training: bisa akses data penjualan (+ data kehadiran sendiri)
  // - Selain Owner: fitur stok & sortir dihapus (tidak tampil)
  const canViewAllData = isOwner;
  const canViewSalesData = isOwner || isAdmin || isHost || isTraining;

  const canInputAttendance = true;
  const canEditAttendance = true;
  const canOnlySelfAttendance = !isOwner;

  const canInputSales = !isTrainingRestricted && (isOwner || isManager || isAdmin);
  const canEditSales = canInputSales;

  // Stok & Sortir khusus untuk Owner saja (fitur lengkap)
  const canInputStock = isOwner;
  const canEditStock = isOwner;

  const canInputSteam = !isTrainingRestricted && (isOwner || isManager || isProduction);
  const canEditSteam = canInputSteam;

  const canInputBongkarBall = !isTrainingRestricted && (isOwner || isManager || isProduction);
  const canEditBongkarBall = canInputBongkarBall;

  const canInputSortir = isOwner;
  const canEditSortir = isOwner;

  const canInputMeasurement = !isTrainingRestricted && (isOwner || isManager || isProduction);
  const canEditMeasurement = canInputMeasurement;

  const allowedInputTabs: EmployeeModuleTab[] = ['kehadiran'];
  if (canInputSales) allowedInputTabs.push('penjualan');
  if (canInputStock) allowedInputTabs.push('stok');
  if (canInputSteam) allowedInputTabs.push('steam');
  if (canInputBongkarBall) allowedInputTabs.push('bongkar_ball');
  if (canInputSortir) allowedInputTabs.push('sortir');
  if (canInputMeasurement) allowedInputTabs.push('pengukuran');

  const allowedDataTabs: EmployeeModuleTab[] = ['kehadiran'];
  if (canViewSalesData) allowedDataTabs.push('penjualan');
  if (isOwner) allowedDataTabs.push('stok');
  if (!isTrainingRestricted && (isOwner || isProduction)) {
    allowedDataTabs.push('steam', 'bongkar_ball');
    if (isOwner) allowedDataTabs.push('sortir');
    allowedDataTabs.push('pengukuran');
  }

  return {
    isOwner,
    isAdmin,
    isHost,
    isAssisten,
    isTraining,
    canViewAllData,
    canViewSalesData,
    canInputAttendance,
    canEditAttendance,
    canOnlySelfAttendance,
    canInputSales,
    canEditSales,
    canInputStock,
    canEditStock,
    canInputSteam,
    canEditSteam,
    canInputBongkarBall,
    canEditBongkarBall,
    canInputSortir,
    canEditSortir,
    canInputMeasurement,
    canEditMeasurement,
    allowedInputTabs,
    allowedDataTabs,
  };
}

export function isOwnEmployeeRecord(
  currentUser: CurrentUser,
  myEmp: Employee,
  recordEmployeeId?: string,
  recordEmployeeName?: string
): boolean {
  if (recordEmployeeId && (recordEmployeeId === currentUser.id || recordEmployeeId === myEmp.id)) {
    return true;
  }
  const normalizedTarget = (recordEmployeeName || '').trim().toLowerCase();
  if (!normalizedTarget) return false;
  return (
    normalizedTarget === (currentUser.name || '').trim().toLowerCase() ||
    normalizedTarget === (myEmp.name || '').trim().toLowerCase()
  );
}

export function isRecordInputtedByUser(
  currentUser: CurrentUser,
  myEmp: Employee,
  record: {
    recordedById?: string;
    recordedBy?: string;
    employeeId?: string;
    employeeName?: string;
  },
  allowOwnEmployeeFallback = false
): boolean {
  if (
    allowOwnEmployeeFallback &&
    isOwnEmployeeRecord(currentUser, myEmp, record.employeeId, record.employeeName)
  ) {
    return true;
  }

  if (record.recordedById) {
    return record.recordedById === currentUser.id || record.recordedById === myEmp.id;
  }

  const candidateNames = [
    currentUser.name,
    currentUser.username,
    myEmp.name,
    myEmp.username,
  ]
    .filter(Boolean)
    .map((n) => n.trim().toLowerCase());

  if (record.recordedBy && record.recordedBy.trim()) {
    const recName = record.recordedBy.trim().toLowerCase();
    return candidateNames.includes(recName);
  }

  return false;
}
