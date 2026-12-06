import React, { useState, useEffect, useMemo } from 'react';
import { StorageService } from '../../services/storage';
import {
  AssistenExtraJobMode,
  AttendanceRecord,
  BallInventory,
  CurrentUser,
  Employee,
  InputLayoutFormatKey,
  InventoryUnitType,
  SaleFormat,
  SalesChannel,
  SalesRecord,
  SalesType,
  SortirWorkScope,
  SteamSortirRecord,
  UserRole,
} from '../../types';
import {
  ballQualityMeta,
  evaluateBallQuality,
  formatDateIndo,
  formatNumber,
  formatRupiah,
  getTodayString,
  inventoryUnitLabels,
  roleLabels,
  SORTIR_WORK_SCOPE_OPTIONS,
} from '../../utils/formatters';
import { CommaNumberInput } from '../../components/CommaNumberInput';
import { EmployeeConfirmModal } from './EmployeeConfirmModal';
import { resolveCurrentEmployeeProfile } from '../../utils/employeeSalary';
import {
  resolveEffectiveSortirRateForScope,
  resolveTrainingAccountTrainerDisplay,
} from '../../utils/incentiveCalculator';
import { evaluateAttendanceVerificationForSave } from '../../utils/attendanceAudit';
import {
  EmployeeModuleTab,
  getEmployeePermissions,
  isOwnEmployeeRecord,
} from '../../utils/employeePermissions';
import {
  CustomLayoutFieldsInputs,
  EditLayoutButton,
  InputLayoutEditorModal,
  isFieldVisible,
  useStoreInputLayout,
} from '../../components/InputLayoutManager';
import {
  sanitizeCustomFieldValues,
  validateRequiredCustomFields,
} from '../../utils/inputLayout';
import {
  CalendarCheck,
  CheckCircle2,
  Flame,
  Layers,
  Package,
  PackageOpen,
  Plus,
  Ruler,
  Trash2,
  TrendingUp,
} from 'lucide-react';

export type EmployeeInputSubTab = EmployeeModuleTab;

interface EmployeeInputViewsProps {
  activeSubTab: EmployeeInputSubTab;
  onChangeSubTab: (tab: EmployeeInputSubTab) => void;
  currentUser: CurrentUser;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onDoneNavigateToData: (dataTab: EmployeeInputSubTab) => void;
  editingAttendance?: AttendanceRecord | null;
  editingSale?: SalesRecord | null;
  editingInventory?: BallInventory | null;
  editingMeasurement?: SteamSortirRecord | null;
  onClearEditing: () => void;
  theme?: 'light' | 'dark';
}

const INPUT_TABS: { key: EmployeeInputSubTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'kehadiran', label: 'Kehadiran', icon: CalendarCheck },
  { key: 'penjualan', label: 'Penjualan', icon: TrendingUp },
  { key: 'stok', label: 'Stok / Modal', icon: Package },
  { key: 'steam', label: 'Steam', icon: Flame },
  { key: 'bongkar_ball', label: 'Bongkar Ball', icon: PackageOpen },
  { key: 'pengukuran', label: 'Pengukuran', icon: Ruler },
];

const ALL_WORK_ROLES: UserRole[] = ['host', 'admin_toko', 'sortir', 'steam', 'bongkar_ball', 'assisten', 'training'];

export const EmployeeInputViews: React.FC<EmployeeInputViewsProps> = ({
  activeSubTab,
  onChangeSubTab,
  currentUser,
  onNotify,
  onDoneNavigateToData,
  editingAttendance,
  editingSale,
  editingInventory,
  editingMeasurement,
  onClearEditing,
  theme = 'light',
}) => {
  const isDark = theme === 'dark';
  const storeId = currentUser.storeId;
  const [employees, setEmployees] = useState<Employee[]>(() => StorageService.getEmployees(storeId));
  const [inventoryList, setInventoryList] = useState<BallInventory[]>(() => StorageService.getInventory(storeId));

  useEffect(() => {
    const refresh = () => {
      setEmployees(StorageService.getEmployees(storeId));
      setInventoryList(StorageService.getInventory(storeId));
    };
    const unsub = StorageService.subscribe(refresh);
    return () => unsub();
  }, [storeId]);

  const [confirmState, setConfirmState] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const [editLayoutFormat, setEditLayoutFormat] = useState<InputLayoutFormatKey | null>(null);
  const [attLayout] = useStoreInputLayout(storeId, 'kehadiran');
  const [saleLayout] = useStoreInputLayout(storeId, 'penjualan');
  const [stokLayout] = useStoreInputLayout(storeId, 'stok');
  const [steamLayout] = useStoreInputLayout(storeId, 'steam');
  const [bbLayout] = useStoreInputLayout(storeId, 'bongkar_ball');
  const [measLayout] = useStoreInputLayout(storeId, 'pengukuran');

  const [attCustomFields, setAttCustomFields] = useState<Record<string, string | number>>({});
  const [saleCustomFields, setSaleCustomFields] = useState<Record<string, string | number>>({});
  const [stokCustomFields, setStokCustomFields] = useState<Record<string, string | number>>({});
  const [steamCustomFields, setSteamCustomFields] = useState<Record<string, string | number>>({});
  const [bbCustomFields, setBbCustomFields] = useState<Record<string, string | number>>({});
  const [measCustomFields, setMeasCustomFields] = useState<Record<string, string | number>>({});

  const permissions = getEmployeePermissions(currentUser);
  const myEmployee = resolveCurrentEmployeeProfile(currentUser);
  const myWorkRoles = myEmployee.roles?.filter((r) => ALL_WORK_ROLES.includes(r));
  const allowedWorkRolesForSelf =
    myWorkRoles && myWorkRoles.length > 0 ? myWorkRoles : ['host' as UserRole];

  useEffect(() => {
    if (!permissions.allowedInputTabs.includes(activeSubTab)) {
      onChangeSubTab('kehadiran');
    }
  }, [activeSubTab, permissions.allowedInputTabs, onChangeSubTab]);

  // =========================================================================
  // 1. KEHADIRAN STATE (Aturan: Pegawai selain Owner hanya input diri sendiri)
  // =========================================================================
  const defaultEmp = permissions.canOnlySelfAttendance
    ? myEmployee
    : employees.find(
        (e) => e.id === currentUser.id || e.username.toLowerCase() === currentUser.username.toLowerCase()
      ) || myEmployee;

  const [attDate, setAttDate] = useState(getTodayString());
  const [attEmpId, setAttEmpId] = useState(defaultEmp?.id || currentUser.id);
  const [attRoles, setAttRoles] = useState<UserRole[]>(allowedWorkRolesForSelf);
  const [attHours, setAttHours] = useState<number>(() => {
    const initComp = StorageService.resolveCompensationForRoles(storeId, allowedWorkRolesForSelf, defaultEmp);
    return initComp.salaryType === 'hourly' ? 4 : 1;
  });
  const [attNotes, setAttNotes] = useState('');
  const [attTrainingTrainees, setAttTrainingTrainees] = useState<{ name: string; hours: number }[]>(() => {
    const initialList = defaultEmp?.roles?.includes('training')
      ? defaultEmp.trainingTraineeNames && defaultEmp.trainingTraineeNames.length > 0
        ? defaultEmp.trainingTraineeNames
        : defaultEmp.trainingTraineeName
          ? [defaultEmp.trainingTraineeName]
          : ['']
      : [''];
    const initComp = StorageService.resolveCompensationForRoles(storeId, allowedWorkRolesForSelf, defaultEmp);
    const baseHrs = initComp.salaryType === 'hourly' ? 4 : 1;
    return initialList.slice(0, 1).map((n) => ({ name: n, hours: baseHrs }));
  });
  const [attTrainingTrainerId, setAttTrainingTrainerId] = useState(
    defaultEmp?.roles?.includes('training') ? defaultEmp.trainingTrainerId || '' : ''
  );
  const [attTrainingTrainerName, setAttTrainingTrainerName] = useState(
    defaultEmp?.roles?.includes('training') ? defaultEmp.trainingTrainerName || '' : ''
  );
  const [attExtraJobEnabled, setAttExtraJobEnabled] = useState<boolean>(
    Boolean(permissions.isOwner && defaultEmp?.roles?.includes('assisten') && defaultEmp?.incentiveConfigs?.assisten?.hasExtraJob)
  );
  const [attExtraJobMode, setAttExtraJobMode] = useState<AssistenExtraJobMode>(
    defaultEmp?.incentiveConfigs?.assisten?.extraJobMode || 'fixed_amount'
  );
  const [attExtraJobFixedAmount, setAttExtraJobFixedAmount] = useState<number>(
    defaultEmp?.incentiveConfigs?.assisten?.extraJobFixedRate ?? 50000
  );
  const [attExtraJobPerItemRate, setAttExtraJobPerItemRate] = useState<number>(
    defaultEmp?.incentiveConfigs?.assisten?.extraJobPerItemRate ?? 150
  );
  const [attExtraJobItemCount, setAttExtraJobItemCount] = useState<number>(
    defaultEmp?.incentiveConfigs?.assisten?.extraJobManualItemCount ?? 0
  );
  const [attExtraJobManualAmount, setAttExtraJobManualAmount] = useState<number>(
    defaultEmp?.incentiveConfigs?.assisten?.extraJobOwnerAmount ?? 0
  );
  const [attExtraJobNote, setAttExtraJobNote] = useState<string>(
    defaultEmp?.incentiveConfigs?.assisten?.extraJobDescription || ''
  );

  const syncEmpExtraJobDefaults = (emp?: Employee) => {
    const cfg = emp?.incentiveConfigs?.assisten;
    setAttExtraJobEnabled(Boolean(permissions.isOwner && cfg?.hasExtraJob));
    setAttExtraJobMode(cfg?.extraJobMode || 'fixed_amount');
    setAttExtraJobFixedAmount(cfg?.extraJobFixedRate ?? 50000);
    setAttExtraJobPerItemRate(cfg?.extraJobPerItemRate ?? 150);
    setAttExtraJobItemCount(cfg?.extraJobManualItemCount ?? 0);
    setAttExtraJobManualAmount(cfg?.extraJobOwnerAmount ?? 0);
    setAttExtraJobNote(cfg?.extraJobDescription || '');
  };

  useEffect(() => {
    if (permissions.canOnlySelfAttendance) {
      setAttEmpId(myEmployee.id);
    }
  }, [permissions.canOnlySelfAttendance, myEmployee.id]);

  useEffect(() => {
    if (editingAttendance) {
      if (
        permissions.canOnlySelfAttendance &&
        !isOwnEmployeeRecord(
          currentUser,
          myEmployee,
          editingAttendance.employeeId,
          editingAttendance.employeeName
        )
      ) {
        onNotify('Anda hanya dapat mengubah data kehadiran milik Anda sendiri.', 'error');
        onClearEditing();
        return;
      }
      setAttDate(editingAttendance.date || getTodayString());
      setAttEmpId(
        permissions.canOnlySelfAttendance ? myEmployee.id : editingAttendance.employeeId
      );
      const parsedRoles = (editingAttendance.role || '')
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean) as UserRole[];
      const selfSelectableRoles = Array.from(
        new Set([...allowedWorkRolesForSelf, 'bongkar_ball' as UserRole, 'training' as UserRole])
      );
      const validParsed = permissions.canOnlySelfAttendance
        ? parsedRoles.filter((r) => selfSelectableRoles.includes(r))
        : parsedRoles;
      setAttRoles(validParsed.length > 0 ? validParsed : allowedWorkRolesForSelf);
      const editHrs = editingAttendance.hoursWorked || 4;
      setAttHours(editHrs);
      setAttNotes(editingAttendance.notes || '');
      const editNames =
        editingAttendance.trainingTraineeNames && editingAttendance.trainingTraineeNames.length > 0
          ? editingAttendance.trainingTraineeNames
          : editingAttendance.trainingTraineeName
            ? [editingAttendance.trainingTraineeName]
            : [''];
      setAttTrainingTrainees(editNames.map((n) => ({ name: n, hours: editHrs })));
      setAttTrainingTrainerId(editingAttendance.trainingTrainerId || '');
      setAttTrainingTrainerName(editingAttendance.trainingTrainerName || '');
      const empCfg = employees.find((e) => e.id === editingAttendance.employeeId)?.incentiveConfigs?.assisten;
      setAttExtraJobEnabled(Boolean(editingAttendance.extraJobEnabled));
      setAttExtraJobMode(editingAttendance.extraJobMode || empCfg?.extraJobMode || 'fixed_amount');
      setAttExtraJobFixedAmount(editingAttendance.extraJobFixedAmount ?? empCfg?.extraJobFixedRate ?? 50000);
      setAttExtraJobPerItemRate(editingAttendance.extraJobPerItemRate ?? empCfg?.extraJobPerItemRate ?? 150);
      setAttExtraJobItemCount(editingAttendance.extraJobItemCount ?? 0);
      setAttExtraJobManualAmount(editingAttendance.extraJobManualAmount ?? empCfg?.extraJobOwnerAmount ?? 0);
      setAttExtraJobNote(editingAttendance.extraJobNote || '');
      setAttCustomFields(editingAttendance.customFields || {});
    }
  }, [editingAttendance]);

  const selectedAttEmp = permissions.canOnlySelfAttendance
    ? myEmployee
    : employees.find((e) => e.id === attEmpId) || defaultEmp;

  const resolvedAttComp = StorageService.resolveCompensationForRoles(
    storeId,
    attRoles,
    selectedAttEmp
  );

  const handleToggleAttRole = (role: UserRole) => {
    const selfSelectableRoles = Array.from(
      new Set([...allowedWorkRolesForSelf, 'bongkar_ball' as UserRole, 'training' as UserRole])
    );
    if (permissions.canOnlySelfAttendance && !selfSelectableRoles.includes(role)) {
      return;
    }
    let nextRoles: UserRole[];
    if (attRoles.includes(role)) {
      if (attRoles.length <= 1) {
        onNotify('Minimal satu role pekerjaan harus dipilih.', 'info');
        return;
      }
      nextRoles = attRoles.filter((r) => r !== role);
    } else {
      nextRoles = [...attRoles, role];
      if (role === 'training') {
        const hasAnyName = attTrainingTrainees.some((t) => t.name.trim() !== '');
        if (!hasAnyName) {
          const defaultName =
            selectedAttEmp?.trainingTraineeNames?.[0] || selectedAttEmp?.trainingTraineeName || '';
          if (defaultName) {
            setAttTrainingTrainees([{ name: defaultName, hours: attHours || 4 }]);
          }
        }
        if (!attTrainingTrainerName) {
          setAttTrainingTrainerName(selectedAttEmp?.trainingTrainerName || '');
          if (selectedAttEmp?.trainingTrainerId) {
            setAttTrainingTrainerId(selectedAttEmp.trainingTrainerId);
          }
        }
      }
    }
    setAttRoles(nextRoles);
    if (!editingAttendance) {
      const nextComp = StorageService.resolveCompensationForRoles(storeId, nextRoles, selectedAttEmp);
      if (nextComp.salaryType === 'hourly' && attHours <= 1) {
        setAttHours(4);
      }
    }
  };

  const handleAddTraineeRow = () => {
    setAttTrainingTrainees((prev) => [...prev, { name: '', hours: attHours || 4 }]);
  };

  const handleUpdateTraineeRow = (idx: number, patch: Partial<{ name: string; hours: number }>) => {
    setAttTrainingTrainees((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, ...patch } : item))
    );
  };

  const handleRemoveTraineeRow = (idx: number) => {
    setAttTrainingTrainees((prev) => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const handleQuickPickTrainee = (pickName: string) => {
    setAttTrainingTrainees((prev) => {
      const emptyIdx = prev.findIndex((item) => !item.name.trim());
      if (emptyIdx !== -1) {
        return prev.map((item, i) => (i === emptyIdx ? { ...item, name: pickName } : item));
      }
      if (prev.some((item) => item.name.trim().toLowerCase() === pickName.toLowerCase())) {
        return prev;
      }
      return [...prev, { name: pickName, hours: attHours || 4 }];
    });
  };

  const handleSaveAttendance = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      editingAttendance &&
      permissions.canOnlySelfAttendance &&
      !isOwnEmployeeRecord(
        currentUser,
        myEmployee,
        editingAttendance.employeeId,
        editingAttendance.employeeName
      )
    ) {
      onNotify('Kehadiran hanya dapat diubah untuk diri sendiri.', 'error');
      return;
    }

    const isTraining = attRoles.includes('training');
    const cleanTrainees = attTrainingTrainees
      .map((t) => ({ name: t.name.trim(), hours: Math.max(0.5, t.hours || attHours || 1) }))
      .filter((t) => t.name !== '');

    if (isTraining && cleanTrainees.length === 0) {
      onNotify('Minimal satu nama calon pegawai yang ditraining wajib diisi.', 'error');
      return;
    }
    if (isTraining && !attTrainingTrainerName.trim()) {
      onNotify('Atas nama trainer yang melatih wajib diisi.', 'error');
      return;
    }
    const cfAttErr = validateRequiredCustomFields(attLayout, attCustomFields);
    if (cfAttErr) {
      onNotify(cfAttErr, 'error');
      return;
    }
    const cleanAttCustomFields = sanitizeCustomFieldValues(attLayout, attCustomFields);

    const targetEmp = permissions.canOnlySelfAttendance ? myEmployee : selectedAttEmp;
    const empName = targetEmp?.name || currentUser.name;
    const resolvedComp = StorageService.resolveCompensationForRoles(storeId, attRoles, targetEmp);
    const empSalaryType = resolvedComp.salaryType;
    const baseTimestamp = Date.now();

    const isAssistenExtraJob = permissions.isOwner && attRoles.includes('assisten') && attExtraJobEnabled;
    const extraJobFields: Partial<AttendanceRecord> = permissions.isOwner
      ? isAssistenExtraJob
        ? {
            extraJobEnabled: true,
            extraJobMode: attExtraJobMode,
            ...(attExtraJobMode === 'fixed_amount' ? { extraJobFixedAmount: Number(attExtraJobFixedAmount) || 0 } : {}),
            ...(attExtraJobMode === 'per_item_count'
              ? {
                  extraJobPerItemRate: Number(attExtraJobPerItemRate) || 0,
                  extraJobItemCount: Number(attExtraJobItemCount) || 0,
                }
              : {}),
            ...(attExtraJobMode === 'owner_custom' ? { extraJobManualAmount: Number(attExtraJobManualAmount) || 0 } : {}),
            ...(attExtraJobNote.trim() ? { extraJobNote: attExtraJobNote.trim() } : {}),
          }
        : { extraJobEnabled: false }
      : editingAttendance
        ? {
            extraJobEnabled: Boolean(editingAttendance.extraJobEnabled),
            ...(editingAttendance.extraJobMode ? { extraJobMode: editingAttendance.extraJobMode } : {}),
            ...(editingAttendance.extraJobFixedAmount !== undefined ? { extraJobFixedAmount: editingAttendance.extraJobFixedAmount } : {}),
            ...(editingAttendance.extraJobPerItemRate !== undefined ? { extraJobPerItemRate: editingAttendance.extraJobPerItemRate } : {}),
            ...(editingAttendance.extraJobItemCount !== undefined ? { extraJobItemCount: editingAttendance.extraJobItemCount } : {}),
            ...(editingAttendance.extraJobManualAmount !== undefined ? { extraJobManualAmount: editingAttendance.extraJobManualAmount } : {}),
            ...(editingAttendance.extraJobNote ? { extraJobNote: editingAttendance.extraJobNote } : {}),
          }
        : { extraJobEnabled: false };

    const rawRecordsToSave: AttendanceRecord[] = isTraining
      ? cleanTrainees.map((trainee, idx) => ({
          id:
            editingAttendance && idx === 0
              ? editingAttendance.id
              : `att-${baseTimestamp}${cleanTrainees.length > 1 ? `-${idx}` : ''}`,
          storeId,
          date: attDate,
          employeeId: targetEmp?.id || currentUser.id,
          employeeName: empName,
          role: attRoles.join(','),
          rolesExecuted: attRoles,
          salaryType: empSalaryType,
          salaryRate: resolvedComp.salaryRate,
          ...(resolvedComp.appliedRole ? { appliedSalaryRole: resolvedComp.appliedRole } : {}),
          hoursWorked:
            empSalaryType === 'hourly'
              ? cleanTrainees.length > 1
                ? trainee.hours
                : Math.max(0.5, attHours || 1)
              : 1,
          notes: attNotes.trim(),
          recordedById: editingAttendance?.recordedById || currentUser.id,
          recordedBy: editingAttendance?.recordedBy || currentUser.name,
          trainingTraineeName: trainee.name,
          trainingTrainerName: attTrainingTrainerName.trim(),
          ...(attTrainingTrainerId ? { trainingTrainerId: attTrainingTrainerId } : {}),
          ...extraJobFields,
          ...(cleanAttCustomFields ? { customFields: cleanAttCustomFields } : {}),
          createdAt:
            editingAttendance && idx === 0
              ? editingAttendance.createdAt
              : new Date(baseTimestamp + idx).toISOString(),
        }))
      : [
          {
            id: editingAttendance ? editingAttendance.id : 'att-' + baseTimestamp,
            storeId,
            date: attDate,
            employeeId: targetEmp?.id || currentUser.id,
            employeeName: empName,
            role: attRoles.join(','),
            rolesExecuted: attRoles,
            salaryType: empSalaryType,
            salaryRate: resolvedComp.salaryRate,
            ...(resolvedComp.appliedRole ? { appliedSalaryRole: resolvedComp.appliedRole } : {}),
            hoursWorked: empSalaryType === 'hourly' ? Math.max(0.5, attHours || 1) : 1,
            notes: attNotes.trim(),
            recordedById: editingAttendance?.recordedById || currentUser.id,
            recordedBy: editingAttendance?.recordedBy || currentUser.name,
            ...extraJobFields,
            ...(cleanAttCustomFields ? { customFields: cleanAttCustomFields } : {}),
            createdAt: editingAttendance ? editingAttendance.createdAt : new Date().toISOString(),
          },
        ];

    const existingAttendance = StorageService.getAttendance(storeId);
    const existingSteamSortir = StorageService.getSteamSortir(storeId);
    let anyNeedsVerification = false;
    let verificationNoticeReason = '';

    const recordsToSave: AttendanceRecord[] = rawRecordsToSave.map((rec) => {
      const evaluated = evaluateAttendanceVerificationForSave({
        record: rec,
        isOwnerActor: permissions.isOwner,
        actorName: currentUser.name || currentUser.username || 'Owner',
        allAttendance: existingAttendance,
        steamSortirLogs: existingSteamSortir,
        employees,
      });
      if (evaluated.requiresOwnerVerification) {
        anyNeedsVerification = true;
        verificationNoticeReason = evaluated.overlap.reason;
      }
      return evaluated.record;
    });

    const summaryNames = isTraining ? cleanTrainees.map((t) => t.name).join(', ') : empName;
    const baseConfirmMessage =
      isTraining && cleanTrainees.length > 1
        ? `Catat kehadiran untuk ${cleanTrainees.length} calon pegawai (${summaryNames}) pada tanggal ${formatDateIndo(attDate)}? Masing-masing akan terhitung di tampilan gaji sesuai namanya.`
        : `${editingAttendance ? 'Perbarui' : 'Catat'} kehadiran untuk ${isTraining ? `${summaryNames} (via ${empName})` : empName} pada tanggal ${formatDateIndo(attDate)}?`;

    setConfirmState({
      isOpen: true,
      title: editingAttendance ? 'Simpan Perubahan Kehadiran' : 'Simpan Data Kehadiran',
      message: anyNeedsVerification
        ? `${baseConfirmMessage}\n\nCatatan: ${verificationNoticeReason} Kehadiran ini akan masuk dengan status Menunggu Verifikasi Owner hingga dikonfirmasi.`
        : baseConfirmMessage,
      onConfirm: () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        if (editingAttendance) {
          StorageService.updateAttendance(recordsToSave[0]);
          for (let i = 1; i < recordsToSave.length; i++) {
            StorageService.addAttendance(recordsToSave[i]);
          }
          onNotify(
            anyNeedsVerification
              ? 'Kehadiran diperbarui & menunggu verifikasi Owner (overlap Assisten dengan Steam/Pengukuran).'
              : 'Data kehadiran berhasil diperbarui.',
            anyNeedsVerification ? 'info' : 'success'
          );
        } else {
          recordsToSave.forEach((rec) => StorageService.addAttendance(rec));
          onNotify(
            anyNeedsVerification
              ? 'Kehadiran dicatat & menunggu verifikasi Owner karena bersamaan dengan aktivitas Steam/Pengukuran.'
              : recordsToSave.length > 1
                ? `${recordsToSave.length} data kehadiran calon pegawai berhasil dicatat.`
                : 'Kehadiran berhasil dicatat.',
            anyNeedsVerification ? 'info' : 'success'
          );
        }
        onClearEditing();
        setAttNotes('');
        setAttCustomFields({});
        setAttTrainingTrainees([{ name: '', hours: attHours || 4 }]);
        setAttTrainingTrainerId('');
        setAttTrainingTrainerName('');
        syncEmpExtraJobDefaults(targetEmp);
        onDoneNavigateToData('kehadiran');
      },
    });
  };

  // =========================================================================
  // 2. PENJUALAN STATE
  // =========================================================================
  const [saleDate, setSaleDate] = useState(getTodayString());
  const [saleType, setSaleType] = useState<SalesType>('live');
  const [saleChannel, setSaleChannel] = useState<SalesChannel>('tiktok');
  const [saleFormat, setSaleFormat] = useState<SaleFormat>('bundling');
  const [saleOmzet, setSaleOmzet] = useState<number>(0);
  const [salePcs, setSalePcs] = useState<number>(0);
  const [salePackages, setSalePackages] = useState<number>(0);
  const [saleSatuanPcs, setSaleSatuanPcs] = useState<number>(0);
  const [saleSatuanPackages, setSaleSatuanPackages] = useState<number>(0);
  const [saleBundlingPcs, setSaleBundlingPcs] = useState<number>(0);
  const [saleBundlingPackages, setSaleBundlingPackages] = useState<number>(0);
  const [saleHours, setSaleHours] = useState<number>(2);
  const [saleHostIds, setSaleHostIds] = useState<string[]>(
    currentUser.roles?.includes('host') ? [myEmployee.id || currentUser.id] : []
  );
  const [saleAdminIds, setSaleAdminIds] = useState<string[]>(
    currentUser.roles?.includes('admin_toko') ? [myEmployee.id || currentUser.id] : []
  );
  const [saleAds, setSaleAds] = useState<number>(0);
  const [saleCoin, setSaleCoin] = useState<number>(0);
  const [saleNotes, setSaleNotes] = useState('');
  const [saleTrainingMentorsByHost, setSaleTrainingMentorsByHost] = useState<{
    [empId: string]: { mentorId?: string; mentorName: string };
  }>({});

  const scaleSaleCampuran = (firstVal: number, secondVal: number, newTotal: number): [number, number] => {
    const safeTotal = Math.max(0, Math.round(newTotal || 0));
    if (safeTotal === 0) return [0, 0];
    const currentSum = Math.max(0, firstVal) + Math.max(0, secondVal);
    if (currentSum <= 0) {
      const firstHalf = Math.ceil(safeTotal / 2);
      return [firstHalf, Math.max(0, safeTotal - firstHalf)];
    }
    const nextFirst = Math.min(safeTotal, Math.max(0, Math.round((Math.max(0, firstVal) / currentSum) * safeTotal)));
    return [nextFirst, Math.max(0, safeTotal - nextFirst)];
  };

  const initializedSaleKeyRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (!editingSale) {
      initializedSaleKeyRef.current = null;
      setSaleTrainingMentorsByHost({});
      return;
    }

    const editKey = `${editingSale.id}:${editingSale.updatedAt || editingSale.createdAt || ''}`;
    if (initializedSaleKeyRef.current === editKey) {
      return;
    }
    initializedSaleKeyRef.current = editKey;

    setSaleDate(editingSale.date || getTodayString());
    setSaleType(editingSale.salesType === 'non_live' ? 'non_live' : 'live');
    const normChannel = StorageService.normalizeChannelKey(
      editingSale.salesChannel || editingSale.channelName || 'tiktok'
    );
    setSaleChannel((normChannel as SalesChannel) || 'tiktok');
    const nextFmt = editingSale.saleFormat || 'bundling';
    setSaleFormat(nextFmt);
    const nextPcs = editingSale.pcsSold || 0;
    const nextPkgs = editingSale.packagesSold || 0;
    setSaleOmzet(editingSale.omzet || 0);
    setSalePcs(nextPcs);
    setSalePackages(nextPkgs);

    let initSatPcs = editingSale.satuanPcs || 0;
    let initBundPcs = editingSale.bundlingPcs || 0;
    if (nextFmt === 'campuran' && initSatPcs + initBundPcs === 0 && nextPcs > 0) {
      [initSatPcs, initBundPcs] = scaleSaleCampuran(0, 0, nextPcs);
    }
    let initSatPkgs = editingSale.satuanPackages || 0;
    let initBundPkgs = editingSale.bundlingPackages || 0;
    if (nextFmt === 'campuran' && initSatPkgs + initBundPkgs === 0 && nextPkgs > 0) {
      [initSatPkgs, initBundPkgs] = scaleSaleCampuran(0, 0, nextPkgs);
    }
    setSaleSatuanPcs(initSatPcs);
    setSaleSatuanPackages(initSatPkgs);
    setSaleBundlingPcs(initBundPcs);
    setSaleBundlingPackages(initBundPkgs);

    setSaleHours(editingSale.hoursWorked || 2);
    const rawHostIds = Array.from(new Set<string>((editingSale.hostIds || []).filter((id): id is string => Boolean(id))));
    const validMatchedHostIds = employees.length > 0
      ? rawHostIds.filter((id) => employees.some((e) => e.id === id))
      : rawHostIds;
    const fallbackNameHostIds = (editingSale.hostNames || [])
      .map((name) => employees.find((e) => e.name.trim().toLowerCase() === (name || '').trim().toLowerCase())?.id)
      .filter((id): id is string => Boolean(id));
    const reconciledHostIds = Array.from(
      new Set<string>(validMatchedHostIds.length > 0 ? validMatchedHostIds : (fallbackNameHostIds.length > 0 ? fallbackNameHostIds : rawHostIds))
    );
    setSaleHostIds(reconciledHostIds);
    const reconciledAdminIds = Array.from(
      new Set<string>((editingSale.adminIds || (editingSale.adminId ? [editingSale.adminId] : [])).filter((id): id is string => Boolean(id)))
    );
    setSaleAdminIds(reconciledAdminIds);
    const restoredMentors: { [empId: string]: { mentorId?: string; mentorName: string } } = {};
    if (editingSale.trainingMentorsByHost) {
      (Object.entries(editingSale.trainingMentorsByHost) as [string, { mentorId?: string; mentorName?: string } | undefined][]).forEach(([empId, info]) => {
        if (info && (info.mentorName || info.mentorId)) {
          restoredMentors[empId] = {
            mentorId: info.mentorId,
            mentorName: info.mentorName || '',
          };
        }
      });
    }
    if (editingSale.trainingMentorName || editingSale.trainingMentorId) {
      Array.from(new Set([...reconciledHostIds, ...reconciledAdminIds])).forEach((pid) => {
        const emp = employees.find((e) => e.id === pid);
        if (emp?.roles?.includes('training') && !restoredMentors[pid]) {
          restoredMentors[pid] = {
            mentorId: editingSale.trainingMentorId,
            mentorName: editingSale.trainingMentorName || '',
          };
        }
      });
    }
    setSaleTrainingMentorsByHost(restoredMentors);
    setSaleAds(editingSale.adsUsed || 0);
    setSaleCoin(editingSale.coinUsed || 0);
    setSaleNotes(editingSale.notes || '');
    setSaleCustomFields(editingSale.customFields || {});
  }, [editingSale, employees]);

  const hostEmployees = employees.filter(
    (e) => e.roles?.includes('host') || e.roles?.includes('training')
  );
  const adminEmployees = employees.filter(
    (e) => e.roles?.includes('admin_toko') || e.roles?.includes('manager') || e.roles?.includes('training')
  );

  const activeSaleTrainingParticipants = useMemo(() => {
    const ids =
      saleType === 'non_live'
        ? saleAdminIds
        : Array.from(new Set([...saleHostIds, ...saleAdminIds]));
    return ids
      .map((id) => employees.find((e) => e.id === id))
      .filter((e): e is Employee => Boolean(e && e.roles?.includes('training')));
  }, [saleType, saleHostIds, saleAdminIds, employees]);

  useEffect(() => {
    if (activeSubTab !== 'penjualan') return;
    if (activeSaleTrainingParticipants.length === 0) return;

    const attendanceList = StorageService.getAttendance(storeId);
    setSaleTrainingMentorsByHost((prev) => {
      let changed = false;
      const next = { ...prev };
      activeSaleTrainingParticipants.forEach((emp) => {
        if (next[emp.id] !== undefined) return;
        const resolved = resolveTrainingAccountTrainerDisplay(employees, attendanceList, emp, saleDate);
        next[emp.id] = {
          mentorId: resolved.isExternal ? resolved.trainerEmp?.id : undefined,
          mentorName: resolved.isExternal ? resolved.trainerName : '',
        };
        changed = true;
      });
      return changed ? next : prev;
    });
  }, [activeSubTab, activeSaleTrainingParticipants, employees, storeId, saleDate]);

  const handleSaveSale = (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canInputSales) {
      onNotify('Hanya role Admin yang dapat menginput atau mengubah penjualan.', 'error');
      return;
    }
    if (isFieldVisible(saleLayout, 'omzet') && saleOmzet <= 0) {
      onNotify('Nominal omzet penjualan harus lebih dari Rp 0.', 'error');
      return;
    }
    if (isFieldVisible(saleLayout, 'pcsSold') && salePcs <= 0) {
      onNotify('Jumlah pcs terjual harus lebih dari 0.', 'error');
      return;
    }
    const cfSaleErr = validateRequiredCustomFields(saleLayout, saleCustomFields);
    if (cfSaleErr) {
      onNotify(cfSaleErr, 'error');
      return;
    }
    const cleanSaleCustomFields = sanitizeCustomFieldValues(saleLayout, saleCustomFields);

    const cleanLabel = StorageService.getCleanChannelName(saleChannel);
    const uniqueHostIds: string[] = Array.from(
      new Set<string>(
        saleHostIds.filter((id): id is string => Boolean(id) && (employees.length === 0 || employees.some((e) => e.id === id)))
      )
    );
    const uniqueAdminIds: string[] = Array.from(
      new Set<string>(saleAdminIds.filter((id): id is string => Boolean(id)))
    );
    const hostNames = uniqueHostIds
      .map((id) => employees.find((e) => e.id === id)?.name)
      .filter(Boolean) as string[];
    const adminNames = uniqueAdminIds
      .map((id) => employees.find((e) => e.id === id)?.name)
      .filter(Boolean) as string[];

    const effectivePackages = salePackages > 0 ? salePackages : salePcs;
    const effectiveFormat: SaleFormat = saleType === 'live' ? saleFormat : 'satuan';

    let finalSatuanPcs = 0;
    let finalSatuanPkgs = 0;
    let finalSatuanOmzet = 0;
    let finalBundlingPcs = 0;
    let finalBundlingPkgs = 0;
    let finalBundlingOmzet = 0;

    if (saleType === 'live') {
      if (effectiveFormat === 'satuan') {
        finalSatuanPcs = salePcs;
        finalSatuanPkgs = effectivePackages;
        finalSatuanOmzet = saleOmzet;
      } else if (effectiveFormat === 'bundling') {
        finalBundlingPcs = salePcs;
        finalBundlingPkgs = effectivePackages;
        finalBundlingOmzet = saleOmzet;
      } else {
        const [resSatPcs, resBundPcs] =
          saleSatuanPcs + saleBundlingPcs === salePcs
            ? [saleSatuanPcs, saleBundlingPcs]
            : scaleSaleCampuran(saleSatuanPcs, saleBundlingPcs, salePcs);
        const [resSatPkgs, resBundPkgs] =
          saleSatuanPackages + saleBundlingPackages === effectivePackages
            ? [saleSatuanPackages, saleBundlingPackages]
            : scaleSaleCampuran(saleSatuanPackages, saleBundlingPackages, effectivePackages);

        finalSatuanPcs = resSatPcs;
        finalBundlingPcs = resBundPcs;
        finalSatuanPkgs = resSatPkgs;
        finalBundlingPkgs = resBundPkgs;

        const sumPkgs = resSatPkgs + resBundPkgs;
        const sumPcs = resSatPcs + resBundPcs;
        const satuanRatio =
          sumPkgs > 0
            ? resSatPkgs / sumPkgs
            : sumPcs > 0
            ? resSatPcs / sumPcs
            : 0;
        finalSatuanOmzet = Math.round(satuanRatio * saleOmzet);
        finalBundlingOmzet = Math.max(0, saleOmzet - finalSatuanOmzet);
      }
    }

    const participantIdsForMentor =
      saleType === 'live'
        ? Array.from(new Set([...uniqueHostIds, ...uniqueAdminIds]))
        : uniqueAdminIds;
    const cleanMentorsByHost: { [empId: string]: { mentorId?: string; mentorName: string } } = {};
    let primaryMentorId: string | undefined;
    let primaryMentorName = '';
    participantIdsForMentor.forEach((pid) => {
      const emp = employees.find((item) => item.id === pid);
      if (!emp?.roles?.includes('training')) return;
      const entry = saleTrainingMentorsByHost[pid];
      const mName = (entry?.mentorName || '').trim();
      const mId = (entry?.mentorId || '').trim();
      if (!mName && !mId) return;
      const resolvedName =
        mName || employees.find((item) => item.id === mId)?.name || (mId === currentUser.id ? currentUser.name : '');
      if (!resolvedName) return;
      cleanMentorsByHost[pid] = {
        ...(mId ? { mentorId: mId } : {}),
        mentorName: resolvedName,
      };
      if (!primaryMentorName) {
        primaryMentorId = mId || undefined;
        primaryMentorName = resolvedName;
      }
    });
    const hasTrainingMentors = Object.keys(cleanMentorsByHost).length > 0;

    const record: SalesRecord = {
      id: editingSale ? editingSale.id : (saleType === 'live' ? 'sale-' : 'sale-nonlive-') + Date.now(),
      storeId,
      date: saleDate,
      salesType: saleType,
      salesChannel: saleChannel,
      channelName: cleanLabel,
      category: editingSale?.category || 'pakaian_jadi',
      saleFormat: effectiveFormat,
      satuanPcs: finalSatuanPcs,
      satuanPackages: finalSatuanPkgs,
      satuanOmzet: finalSatuanOmzet,
      bundlingPcs: finalBundlingPcs,
      bundlingPackages: finalBundlingPkgs,
      bundlingOmzet: finalBundlingOmzet,
      hostIds: saleType === 'live' ? uniqueHostIds : [],
      hostNames: saleType === 'live' ? hostNames : [],
      adminIds: uniqueAdminIds,
      adminNames,
      adminId: uniqueAdminIds[0] || '',
      adminName: adminNames[0] || '',
      ...(primaryMentorId ? { trainingMentorId: primaryMentorId } : {}),
      ...(primaryMentorName ? { trainingMentorName: primaryMentorName } : {}),
      ...(hasTrainingMentors ? { trainingMentorsByHost: cleanMentorsByHost } : {}),
      omzet: saleOmzet,
      pcsSold: salePcs,
      packagesSold: effectivePackages,
      hoursWorked: saleType === 'live' ? saleHours : 0,
      adsUsed: saleAds,
      coinUsed: saleType === 'live' ? saleCoin : 0,
      notes: saleNotes.trim(),
      ...(cleanSaleCustomFields ? { customFields: cleanSaleCustomFields } : {}),
      recordedById: editingSale?.recordedById || currentUser.id,
      recordedBy: editingSale?.recordedBy || currentUser.name,
      createdAt: editingSale ? editingSale.createdAt : new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    setConfirmState({
      isOpen: true,
      title: editingSale ? 'Simpan Perubahan Penjualan' : 'Simpan Data Penjualan',
      message: `${editingSale ? 'Perbarui' : 'Catat'} penjualan ${cleanLabel} senilai ${formatRupiah(saleOmzet)} (${formatNumber(salePcs)} pcs)?`,
      onConfirm: () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        if (editingSale) {
          StorageService.updateSale(record);
          onNotify('Data penjualan berhasil diperbarui.', 'success');
        } else {
          StorageService.addSale(record);
          onNotify('Data penjualan berhasil disimpan.', 'success');
        }
        onClearEditing();
        setSaleOmzet(0);
        setSalePcs(0);
        setSalePackages(0);
        setSaleSatuanPcs(0);
        setSaleSatuanPackages(0);
        setSaleBundlingPcs(0);
        setSaleBundlingPackages(0);
        setSaleAds(0);
        setSaleCoin(0);
        setSaleNotes('');
        setSaleCustomFields({});
        setSaleTrainingMentorsByHost({});
        onDoneNavigateToData('penjualan');
      },
    });
  };

  // =========================================================================
  // 3. STOK STATE (Input Stok / Modal Ball - Khusus Owner)
  // =========================================================================
  const [stokDate, setStokDate] = useState(getTodayString());
  const [stokBallType, setStokBallType] = useState('');
  const [stokWeightKg, setStokWeightKg] = useState<number>(45);
  const [stokUnitType, setStokUnitType] = useState<InventoryUnitType>('ball_karung');
  const [stokPcsCount, setStokPcsCount] = useState<number>(300);
  const [stokModalPrice, setStokModalPrice] = useState<number>(6000000);
  const [stokShippingCost, setStokShippingCost] = useState<number>(200000);
  const [stokSteamCost, setStokSteamCost] = useState<number>(0);
  const [stokSortirCost, setStokSortirCost] = useState<number>(0);
  const [stokKepala, setStokKepala] = useState<number>(0);
  const [stokBadan, setStokBadan] = useState<number>(0);
  const [stokKaki, setStokKaki] = useState<number>(0);
  const [stokNotes, setStokNotes] = useState('');

  useEffect(() => {
    if (editingInventory) {
      setStokDate(editingInventory.date || getTodayString());
      setStokBallType(editingInventory.ballType || '');
      setStokWeightKg(editingInventory.weightKg || 45);
      setStokUnitType(editingInventory.unitType || 'ball_karung');
      setStokPcsCount(editingInventory.pcsCount || editingInventory.pcsTotal || 0);
      setStokModalPrice(editingInventory.modalPrice || 0);
      setStokShippingCost(editingInventory.shippingCost || 0);
      setStokSteamCost(editingInventory.steamCost || 0);
      setStokSortirCost(editingInventory.sortirCost || 0);
      setStokKepala(editingInventory.pcsKepala || 0);
      setStokBadan(editingInventory.pcsBadan || 0);
      setStokKaki(editingInventory.pcsKaki || 0);
      setStokNotes(editingInventory.notes || '');
      setStokCustomFields(editingInventory.customFields || {});
    }
  }, [editingInventory]);

  const handleStokClassUpdate = (k: number, b: number, f: number) => {
    setStokKepala(k);
    setStokBadan(b);
    setStokKaki(f);
    const sum = k + b + f;
    if (sum > 0) setStokPcsCount(sum);
  };

  const stokTotalCost = (stokModalPrice || 0) + (stokShippingCost || 0) + (stokSteamCost || 0) + (stokSortirCost || 0);
  const stokHppPerPcs = stokPcsCount > 0 ? Math.round(stokTotalCost / stokPcsCount) : 0;

  const handleSaveStok = (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canInputStock) {
      onNotify('Hanya Owner yang dapat menginput atau mengubah data stok ball.', 'error');
      return;
    }
    const finalName =
      stokBallType.trim() || (!isFieldVisible(stokLayout, 'ballType') ? 'Stok Ball ' + formatDateIndo(stokDate) : '');
    if (isFieldVisible(stokLayout, 'ballType') && !finalName) {
      onNotify('Nama stok / kode ball wajib diisi.', 'error');
      return;
    }
    if (isFieldVisible(stokLayout, 'pcsCount') && stokPcsCount <= 0) {
      onNotify('Jumlah isi pcs stok harus lebih dari 0.', 'error');
      return;
    }
    const cfStokErr = validateRequiredCustomFields(stokLayout, stokCustomFields);
    if (cfStokErr) {
      onNotify(cfStokErr, 'error');
      return;
    }
    const cleanStokCustomFields = sanitizeCustomFieldValues(stokLayout, stokCustomFields);

    const record: BallInventory = {
      id: editingInventory ? editingInventory.id : 'ball-' + Date.now(),
      storeId,
      date: stokDate,
      ballType: finalName,
      weightKg: stokWeightKg || 45,
      unitType: stokUnitType,
      category: editingInventory?.category || 'pakaian_jadi',
      pcsCount: stokPcsCount,
      pcsTotal: stokPcsCount,
      pcsKepala: stokKepala || 0,
      pcsBadan: stokBadan || 0,
      pcsKaki: stokKaki || 0,
      ballQuality: evaluateBallQuality(stokKepala || 0, stokPcsCount),
      modalPrice: stokModalPrice || 0,
      shippingCost: stokShippingCost || 0,
      steamCost: stokSteamCost || 0,
      sortirCost: stokSortirCost || 0,
      hppPerPcs: stokHppPerPcs,
      returnMechanism: editingInventory?.returnMechanism || 'detail',
      estimateReturnPercentage: editingInventory?.estimateReturnPercentage ?? 3,
      notes: stokNotes.trim(),
      ...(cleanStokCustomFields ? { customFields: cleanStokCustomFields } : {}),
      recordedById: editingInventory?.recordedById || currentUser.id,
      recordedBy: editingInventory?.recordedBy || currentUser.name,
      createdAt: editingInventory ? editingInventory.createdAt : new Date().toISOString(),
    };

    setConfirmState({
      isOpen: true,
      title: editingInventory ? 'Simpan Perubahan Stok Ball' : 'Simpan Data Stok Ball',
      message: `${editingInventory ? 'Perbarui' : 'Simpan'} stok "${finalName}" sebanyak ${formatNumber(stokPcsCount)} pcs (HPP ${formatRupiah(stokHppPerPcs)}/pcs)?`,
      onConfirm: () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        if (editingInventory) {
          StorageService.updateInventory(record);
          onNotify('Data stok ball berhasil diperbarui.', 'success');
        } else {
          StorageService.addInventory(record);
          onNotify('Data stok ball berhasil disimpan.', 'success');
        }
        onClearEditing();
        setStokBallType('');
        setStokKepala(0);
        setStokBadan(0);
        setStokKaki(0);
        setStokNotes('');
        setStokCustomFields({});
        onDoneNavigateToData('stok');
      },
    });
  };

  // =========================================================================
  // 4. STEAM STATE (Input Steam & Finishing)
  // =========================================================================
  const defaultWorkerId = myEmployee.id || currentUser.id;
  const [steamDate, setSteamDate] = useState(getTodayString());
  const [steamInventoryId, setSteamInventoryId] = useState('');
  const [steamBallName, setSteamBallName] = useState('');
  const [steamTotal, setSteamTotal] = useState<number>(0);
  const [steamReject, setSteamReject] = useState<number>(0);
  const [steamEmpIds, setSteamEmpIds] = useState<string[]>([defaultWorkerId]);
  const [steamNotes, setSteamNotes] = useState('');

  useEffect(() => {
    if (editingMeasurement && editingMeasurement.processType === 'steam') {
      setSteamDate(editingMeasurement.date || getTodayString());
      setSteamInventoryId(editingMeasurement.ballInventoryId || editingMeasurement.inventoryBallId || '');
      setSteamBallName(editingMeasurement.ballName || '');
      setSteamTotal(editingMeasurement.pcsTotal || editingMeasurement.totalPcsProcessed || 0);
      setSteamReject(editingMeasurement.pcsReject || 0);
      setSteamEmpIds(
        editingMeasurement.employeeIds && editingMeasurement.employeeIds.length > 0
          ? editingMeasurement.employeeIds
          : [defaultWorkerId]
      );
      setSteamNotes(editingMeasurement.notes || '');
      setSteamCustomFields(editingMeasurement.customFields || {});
    }
  }, [editingMeasurement, defaultWorkerId]);

  const steamLayakJual = Math.max(0, (steamTotal || 0) - (steamReject || 0));

  const handleSaveSteam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canInputSteam) {
      onNotify('Anda tidak memiliki izin untuk menginput atau mengubah data steam.', 'error');
      return;
    }
    const matchedInv = permissions.isOwner ? inventoryList.find((inv) => inv.id === steamInventoryId) : undefined;
    const finalName =
      steamBallName.trim() ||
      matchedInv?.ballType ||
      (!isFieldVisible(steamLayout, 'ballName') ? 'Steam ' + formatDateIndo(steamDate) : '');
    if (isFieldVisible(steamLayout, 'ballName') && !finalName) {
      onNotify('Nama barang/ball yang di-steam wajib diisi.', 'error');
      return;
    }
    if (isFieldVisible(steamLayout, 'pcsTotal') && steamTotal <= 0) {
      onNotify('Total pcs yang di-steam harus lebih dari 0.', 'error');
      return;
    }
    const cfSteamErr = validateRequiredCustomFields(steamLayout, steamCustomFields);
    if (cfSteamErr) {
      onNotify(cfSteamErr, 'error');
      return;
    }
    const cleanSteamCustomFields = sanitizeCustomFieldValues(steamLayout, steamCustomFields);

    const empNames = steamEmpIds
      .map((id) => employees.find((emp) => emp.id === id)?.name)
      .filter(Boolean) as string[];

    const isEditingThis = editingMeasurement?.processType === 'steam';
    const record: SteamSortirRecord = {
      id: isEditingThis && editingMeasurement ? editingMeasurement.id : 'steam-' + Date.now(),
      storeId,
      date: steamDate,
      ballInventoryId: matchedInv?.id || (isEditingThis ? editingMeasurement?.ballInventoryId : undefined),
      inventoryBallId: matchedInv?.id || (isEditingThis ? editingMeasurement?.inventoryBallId : undefined),
      ballName: finalName,
      ballWeightKg: matchedInv?.weightKg || (isEditingThis && editingMeasurement?.ballWeightKg ? editingMeasurement.ballWeightKg : 45),
      processType: 'steam',
      employeeIds: steamEmpIds.length > 0 ? steamEmpIds : [defaultWorkerId],
      employeeNames: empNames.length > 0 ? empNames : [currentUser.name],
      pcsKepala: 0,
      pcsBadan: 0,
      pcsKaki: 0,
      pcsTotal: steamTotal,
      totalPcsProcessed: steamTotal,
      pcsLayakJual: steamLayakJual,
      pcsReject: steamReject || 0,
      costPerPcs: 0,
      totalCost: 0,
      status: 'selesai',
      notes: steamNotes.trim(),
      ...(cleanSteamCustomFields ? { customFields: cleanSteamCustomFields } : {}),
      recordedById: isEditingThis && editingMeasurement?.recordedById ? editingMeasurement.recordedById : currentUser.id,
      recordedBy: isEditingThis && editingMeasurement?.recordedBy ? editingMeasurement.recordedBy : currentUser.name,
      createdAt: isEditingThis && editingMeasurement ? editingMeasurement.createdAt : new Date().toISOString(),
    };

    setConfirmState({
      isOpen: true,
      title: isEditingThis ? 'Simpan Perubahan Steam' : 'Simpan Data Steam',
      message: `${isEditingThis ? 'Perbarui' : 'Simpan'} hasil steam "${finalName}" sebanyak ${formatNumber(steamTotal)} pcs (${formatNumber(steamLayakJual)} layak jual)?`,
      onConfirm: () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        if (isEditingThis) {
          StorageService.updateSteamSortir(record);
          onNotify('Data steam berhasil diperbarui.', 'success');
        } else {
          StorageService.addSteamSortir(record);
          onNotify('Data steam berhasil disimpan.', 'success');
        }
        onClearEditing();
        setSteamInventoryId('');
        setSteamBallName('');
        setSteamTotal(0);
        setSteamReject(0);
        setSteamNotes('');
        setSteamCustomFields({});
        onDoneNavigateToData('steam');
      },
    });
  };

  // =========================================================================
  // 5. BONGKAR BALL STATE (Input Bongkar Ball)
  // =========================================================================
  const [bbDate, setBbDate] = useState(getTodayString());
  const [bbInventoryId, setBbInventoryId] = useState('');
  const [bbBallName, setBbBallName] = useState('');
  const [bbWeightKg, setBbWeightKg] = useState<number>(45);
  const [bbKepala, setBbKepala] = useState<number>(0);
  const [bbBadan, setBbBadan] = useState<number>(0);
  const [bbKaki, setBbKaki] = useState<number>(0);
  const [bbTotal, setBbTotal] = useState<number>(0);
  const [bbReject, setBbReject] = useState<number>(0);
  const [bbEmpIds, setBbEmpIds] = useState<string[]>([defaultWorkerId]);
  const [bbNotes, setBbNotes] = useState('');

  useEffect(() => {
    if (editingMeasurement && editingMeasurement.processType === 'bongkar_ball') {
      setBbDate(editingMeasurement.date || getTodayString());
      setBbInventoryId(editingMeasurement.ballInventoryId || editingMeasurement.inventoryBallId || '');
      setBbBallName(editingMeasurement.ballName || '');
      setBbWeightKg(editingMeasurement.ballWeightKg || 45);
      setBbKepala(editingMeasurement.pcsKepala || 0);
      setBbBadan(editingMeasurement.pcsBadan || 0);
      setBbKaki(editingMeasurement.pcsKaki || 0);
      setBbTotal(editingMeasurement.pcsTotal || editingMeasurement.totalPcsProcessed || 0);
      setBbReject(editingMeasurement.pcsReject || 0);
      setBbEmpIds(
        editingMeasurement.employeeIds && editingMeasurement.employeeIds.length > 0
          ? editingMeasurement.employeeIds
          : [defaultWorkerId]
      );
      setBbNotes(editingMeasurement.notes || '');
      setBbCustomFields(editingMeasurement.customFields || {});
    }
  }, [editingMeasurement, defaultWorkerId]);

  const handleBbClassUpdate = (k: number, b: number, f: number) => {
    setBbKepala(k);
    setBbBadan(b);
    setBbKaki(f);
    const sum = k + b + f;
    if (sum > 0) setBbTotal(sum);
  };

  const bbLayakJual = Math.max(0, (bbTotal || 0) - (bbReject || 0));

  const handleSaveBongkarBall = (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canInputBongkarBall) {
      onNotify('Anda tidak memiliki izin untuk menginput atau mengubah data bongkar ball.', 'error');
      return;
    }
    const matchedInv = permissions.isOwner ? inventoryList.find((inv) => inv.id === bbInventoryId) : undefined;
    const finalName =
      bbBallName.trim() ||
      matchedInv?.ballType ||
      (!isFieldVisible(bbLayout, 'ballName') ? 'Bongkar Ball ' + formatDateIndo(bbDate) : '');
    if (isFieldVisible(bbLayout, 'ballName') && !finalName) {
      onNotify('Nama / kode ball yang dibongkar wajib diisi.', 'error');
      return;
    }
    if (isFieldVisible(bbLayout, 'pcsTotal') && bbTotal <= 0) {
      onNotify('Total isi hasil bongkar ball (pcs) harus lebih dari 0.', 'error');
      return;
    }
    const cfBbErr = validateRequiredCustomFields(bbLayout, bbCustomFields);
    if (cfBbErr) {
      onNotify(cfBbErr, 'error');
      return;
    }
    const cleanBbCustomFields = sanitizeCustomFieldValues(bbLayout, bbCustomFields);

    const empNames = bbEmpIds
      .map((id) => employees.find((emp) => emp.id === id)?.name)
      .filter(Boolean) as string[];

    const isEditingThis = editingMeasurement?.processType === 'bongkar_ball';
    const record: SteamSortirRecord = {
      id: isEditingThis && editingMeasurement ? editingMeasurement.id : 'bongkar-ball-' + Date.now(),
      storeId,
      date: bbDate,
      ballInventoryId: matchedInv?.id || (isEditingThis ? editingMeasurement?.ballInventoryId : undefined),
      inventoryBallId: matchedInv?.id || (isEditingThis ? editingMeasurement?.inventoryBallId : undefined),
      ballName: finalName,
      ballWeightKg: bbWeightKg || matchedInv?.weightKg || 45,
      processType: 'bongkar_ball',
      employeeIds: bbEmpIds.length > 0 ? bbEmpIds : [defaultWorkerId],
      employeeNames: empNames.length > 0 ? empNames : [currentUser.name],
      pcsKepala: bbKepala || 0,
      pcsBadan: bbBadan || 0,
      pcsKaki: bbKaki || 0,
      ballQuality: evaluateBallQuality(bbKepala || 0, bbTotal),
      pcsTotal: bbTotal,
      totalPcsProcessed: bbTotal,
      pcsLayakJual: bbLayakJual,
      pcsReject: bbReject || 0,
      costPerPcs: 0,
      totalCost: 0,
      status: 'selesai',
      notes: bbNotes.trim(),
      ...(cleanBbCustomFields ? { customFields: cleanBbCustomFields } : {}),
      recordedById: isEditingThis && editingMeasurement?.recordedById ? editingMeasurement.recordedById : currentUser.id,
      recordedBy: isEditingThis && editingMeasurement?.recordedBy ? editingMeasurement.recordedBy : currentUser.name,
      createdAt: isEditingThis && editingMeasurement ? editingMeasurement.createdAt : new Date().toISOString(),
    };

    setConfirmState({
      isOpen: true,
      title: isEditingThis ? 'Simpan Perubahan Bongkar Ball' : 'Simpan Data Bongkar Ball',
      message: `${isEditingThis ? 'Perbarui' : 'Simpan'} hasil bongkar "${finalName}" (${bbWeightKg || 45} kg) sebanyak ${formatNumber(bbTotal)} pcs?`,
      onConfirm: () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        if (isEditingThis) {
          StorageService.updateSteamSortir(record);
          onNotify('Data bongkar ball berhasil diperbarui.', 'success');
        } else {
          StorageService.addSteamSortir(record);
          onNotify('Data bongkar ball berhasil disimpan.', 'success');
        }
        onClearEditing();
        setBbInventoryId('');
        setBbBallName('');
        setBbKepala(0);
        setBbBadan(0);
        setBbKaki(0);
        setBbTotal(0);
        setBbReject(0);
        setBbNotes('');
        setBbCustomFields({});
        onDoneNavigateToData('bongkar_ball');
      },
    });
  };

  // =========================================================================
  // 6. PENGUKURAN STATE (QC, Ukur & Sortir Barang)
  // =========================================================================
  const [measDate, setMeasDate] = useState(getTodayString());
  const [measInventoryId, setMeasInventoryId] = useState('');
  const [measBallName, setMeasBallName] = useState('');
  const [measProcess, setMeasProcess] = useState<'steam' | 'bongkar_ball' | 'sortir' | 'sortir_dan_steam'>('sortir');
  const [measSortirScope, setMeasSortirScope] = useState<SortirWorkScope>('semuanya');
  const [measWeightKg, setMeasWeightKg] = useState<number>(45);
  const [measKepala, setMeasKepala] = useState<number>(0);
  const [measBadan, setMeasBadan] = useState<number>(0);
  const [measKaki, setMeasKaki] = useState<number>(0);
  const [measTotal, setMeasTotal] = useState<number>(0);
  const [measReject, setMeasReject] = useState<number>(0);
  const [measEmpIds, setMeasEmpIds] = useState<string[]>([defaultWorkerId]);
  const [measNotes, setMeasNotes] = useState('');

  useEffect(() => {
    if (editingMeasurement) {
      setMeasDate(editingMeasurement.date || getTodayString());
      setMeasInventoryId(editingMeasurement.ballInventoryId || editingMeasurement.inventoryBallId || '');
      setMeasBallName(editingMeasurement.ballName || '');
      const rawProc = editingMeasurement.processType;
      const mappedProcess: 'steam' | 'bongkar_ball' | 'sortir' | 'sortir_dan_steam' =
        rawProc === 'sortir' ||
        rawProc === 'sortir_dan_steam' ||
        rawProc === 'bongkar_ball' ||
        rawProc === 'steam'
          ? rawProc
          : 'sortir';
      setMeasProcess(mappedProcess);
      setMeasSortirScope(editingMeasurement.sortirScope || 'semuanya');
      setMeasWeightKg(editingMeasurement.ballWeightKg || 45);
      setMeasKepala(editingMeasurement.pcsKepala || 0);
      setMeasBadan(editingMeasurement.pcsBadan || 0);
      setMeasKaki(editingMeasurement.pcsKaki || 0);
      setMeasTotal(editingMeasurement.pcsTotal || editingMeasurement.totalPcsProcessed || 0);
      setMeasReject(editingMeasurement.pcsReject || 0);
      setMeasEmpIds(
        editingMeasurement.employeeIds && editingMeasurement.employeeIds.length > 0
          ? editingMeasurement.employeeIds
          : [defaultWorkerId]
      );
      setMeasNotes(editingMeasurement.notes || '');
      setMeasCustomFields(editingMeasurement.customFields || {});
    }
  }, [editingMeasurement, defaultWorkerId]);

  const handleClassUpdate = (k: number, b: number, f: number) => {
    setMeasKepala(k);
    setMeasBadan(b);
    setMeasKaki(f);
    const sum = k + b + f;
    if (sum > 0) setMeasTotal(sum);
  };

  const measLayakJual = Math.max(0, (measTotal || 0) - (measReject || 0));

  const handleSaveMeasurement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!permissions.canInputMeasurement) {
      onNotify('Hanya role Ukur / Admin / Owner yang dapat menginput atau mengubah pengukuran.', 'error');
      return;
    }
    const matchedInv = permissions.isOwner ? inventoryList.find((inv) => inv.id === measInventoryId) : undefined;
    const finalName =
      measBallName.trim() ||
      matchedInv?.ballType ||
      (!isFieldVisible(measLayout, 'ballName') ? 'Pengukuran ' + formatDateIndo(measDate) : '');
    if (isFieldVisible(measLayout, 'ballName') && !finalName) {
      onNotify('Nama barang/ball yang diukur wajib diisi.', 'error');
      return;
    }
    if (isFieldVisible(measLayout, 'pcsTotal') && measTotal <= 0) {
      onNotify('Total barang yang diukur (pcs) harus lebih dari 0.', 'error');
      return;
    }
    const cfMeasErr = validateRequiredCustomFields(measLayout, measCustomFields);
    if (cfMeasErr) {
      onNotify(cfMeasErr, 'error');
      return;
    }
    const cleanMeasCustomFields = sanitizeCustomFieldValues(measLayout, measCustomFields);

    const empNames = measEmpIds
      .map((id) => employees.find((e) => e.id === id)?.name)
      .filter(Boolean) as string[];

    const safeProcessType: 'steam' | 'bongkar_ball' | 'sortir' | 'sortir_dan_steam' = measProcess;

    const record: SteamSortirRecord = {
      id: editingMeasurement ? editingMeasurement.id : 'steam-ukur-' + Date.now(),
      storeId,
      date: measDate,
      ballInventoryId: matchedInv?.id || editingMeasurement?.ballInventoryId,
      inventoryBallId: matchedInv?.id || editingMeasurement?.inventoryBallId,
      ballName: finalName,
      ballWeightKg: measWeightKg || matchedInv?.weightKg || 45,
      processType: safeProcessType,
      ...(safeProcessType === 'sortir' || safeProcessType === 'sortir_dan_steam'
        ? { sortirScope: measSortirScope }
        : {}),
      employeeIds: measEmpIds.length > 0 ? measEmpIds : [defaultWorkerId],
      employeeNames: empNames.length > 0 ? empNames : [currentUser.name],
      pcsKepala: measKepala || 0,
      pcsBadan: measBadan || 0,
      pcsKaki: measKaki || 0,
      ballQuality: evaluateBallQuality(measKepala || 0, measTotal),
      pcsTotal: measTotal,
      totalPcsProcessed: measTotal,
      pcsLayakJual: measLayakJual,
      pcsReject: measReject || 0,
      costPerPcs: 0,
      totalCost: 0,
      status: 'selesai',
      notes: measNotes.trim(),
      ...(cleanMeasCustomFields ? { customFields: cleanMeasCustomFields } : {}),
      recordedById: editingMeasurement?.recordedById || currentUser.id,
      recordedBy: editingMeasurement?.recordedBy || currentUser.name,
      createdAt: editingMeasurement ? editingMeasurement.createdAt : new Date().toISOString(),
    };

    setConfirmState({
      isOpen: true,
      title: editingMeasurement ? 'Simpan Perubahan Pengukuran' : 'Simpan Data Pengukuran',
      message: `${editingMeasurement ? 'Perbarui' : 'Simpan'} hasil pengukuran "${finalName}" sebanyak ${formatNumber(measTotal)} pcs (${formatNumber(measLayakJual)} layak jual)?`,
      onConfirm: () => {
        setConfirmState((prev) => ({ ...prev, isOpen: false }));
        if (editingMeasurement) {
          StorageService.updateSteamSortir(record);
          onNotify('Data pengukuran barang berhasil diperbarui.', 'success');
        } else {
          StorageService.addSteamSortir(record);
          onNotify('Data pengukuran barang berhasil disimpan.', 'success');
        }
        onClearEditing();
        setMeasInventoryId('');
        setMeasBallName('');
        setMeasProcess('sortir');
        setMeasSortirScope('semuanya');
        setMeasKepala(0);
        setMeasBadan(0);
        setMeasKaki(0);
        setMeasTotal(0);
        setMeasReject(0);
        setMeasNotes('');
        setMeasCustomFields({});
        onDoneNavigateToData('pengukuran');
      },
    });
  };

  const visibleInputTabs = INPUT_TABS.filter((tab) =>
    permissions.allowedInputTabs.includes(tab.key)
  );
  const availableAttRoles = permissions.canOnlySelfAttendance
    ? Array.from(new Set([...allowedWorkRolesForSelf, 'bongkar_ball' as UserRole, 'training' as UserRole]))
    : ALL_WORK_ROLES;

  return (
    <div className="space-y-5">
      {/* Sub-navigation Segmented Tabs (Sesuai Izin Role) */}
      <div className={`flex items-center gap-1.5 p-1.5 border rounded-xl overflow-x-auto ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
        {visibleInputTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => {
                onClearEditing();
                onChangeSubTab(tab.key);
              }}
              className={`flex-1 min-w-[92px] flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-blue-600 text-white shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/80'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ===================================================================== */}
      {/* FORM 1: INPUT KEHADIRAN */}
      {/* ===================================================================== */}
      {activeSubTab === 'kehadiran' && (
        <form onSubmit={handleSaveAttendance} className={`border rounded-2xl p-5 sm:p-6 space-y-5 ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className={`flex items-center justify-between border-b pb-4 ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
            <div>
              <h2 className={`text-lg font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                {editingAttendance ? 'Edit Data Kehadiran' : 'Input Kehadiran'}
              </h2>
              <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {permissions.canOnlySelfAttendance
                  ? 'Presensi kehadiran hanya dapat dicatat untuk akun Anda sendiri'
                  : 'Catat absensi shift atau jam kerja untuk sinkronisasi perhitungan gaji'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <EditLayoutButton
                currentUser={currentUser}
                onClick={() => setEditLayoutFormat('kehadiran')}
                variant={isDark ? 'cyan' : 'light'}
              />
              {editingAttendance && (
                <button
                  type="button"
                  onClick={onClearEditing}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg border cursor-pointer ${isDark ? 'text-slate-300 hover:text-white border-slate-700 bg-slate-900' : 'text-slate-500 hover:text-slate-800 border-slate-200'}`}
                >
                  Batal Edit
                </button>
              )}
            </div>
          </div>

          {(isFieldVisible(attLayout, 'date') || isFieldVisible(attLayout, 'employee')) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isFieldVisible(attLayout, 'date') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Tanggal Kehadiran</label>
              <input
                type="date"
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'}`}
                required
              />
            </div>
            )}

            {isFieldVisible(attLayout, 'employee') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Pegawai</label>
              {permissions.canOnlySelfAttendance ? (
                <div className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold flex items-center justify-between gap-2 ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-200 bg-slate-50 text-slate-800'}`}>
                  <span className="truncate">{myEmployee.name || currentUser.name}</span>
                  <span className={`text-[11px] font-medium shrink-0 ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>Diri Sendiri</span>
                </div>
              ) : (
                <select
                  value={attEmpId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setAttEmpId(nextId);
                    const found = employees.find((x) => x.id === nextId);
                    if (found) {
                      const workRoles = found.roles.filter((r) => ALL_WORK_ROLES.includes(r));
                      const nextRoles = workRoles.length > 0 ? workRoles : attRoles;
                      if (workRoles.length > 0) setAttRoles(workRoles);
                      const nextComp = StorageService.resolveCompensationForRoles(storeId, nextRoles, found);
                      const nextBaseHrs = nextComp.salaryType === 'hourly' ? 4 : 1;
                      setAttHours(nextBaseHrs);
                      if (found.roles.includes('training')) {
                        const firstDefault =
                          found.trainingTraineeNames?.[0] || found.trainingTraineeName || '';
                        setAttTrainingTrainees([{ name: firstDefault, hours: nextBaseHrs }]);
                        setAttTrainingTrainerName(found.trainingTrainerName || '');
                        setAttTrainingTrainerId(found.trainingTrainerId || '');
                      } else {
                        setAttTrainingTrainees([{ name: '', hours: 4 }]);
                        setAttTrainingTrainerName('');
                        setAttTrainingTrainerId('');
                      }
                      if (found.roles.includes('assisten')) {
                        syncEmpExtraJobDefaults(found);
                      } else {
                        setAttExtraJobEnabled(false);
                        setAttExtraJobNote('');
                      }
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'}`}
                >
                  {employees.length === 0 ? (
                    <option value={currentUser.id}>{currentUser.name}</option>
                  ) : (
                    employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.name} ({emp.roles.map((r) => roleLabels[r] || r).join(', ')})
                      </option>
                    ))
                  )}
                </select>
              )}
            </div>
            )}
          </div>
          )}

          {isFieldVisible(attLayout, 'roles') && (
          <div>
            <label className={`block text-xs font-semibold mb-2 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Role Pekerjaan Saat Hadir</label>
            <div className={`grid ${availableAttRoles.length <= 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6'} gap-2`}>
              {availableAttRoles.map((r) => {
                const checked = attRoles.includes(r);
                const roleComp = StorageService.resolveCompensationForRoles(storeId, [r], selectedAttEmp);
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => handleToggleAttRole(r)}
                    className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer text-center flex flex-col items-center justify-center gap-0.5 ${
                      checked
                        ? isDark
                          ? 'bg-blue-950/60 border-blue-500 text-blue-300'
                          : 'bg-blue-50 border-blue-500 text-blue-700'
                        : isDark
                        ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <span>{roleLabels[r] || r}</span>
                    <span className={`text-[10px] font-medium ${checked ? (isDark ? 'text-emerald-300' : 'text-emerald-700') : (isDark ? 'text-slate-400' : 'text-slate-400')}`}>
                      {formatRupiah(roleComp.salaryRate)}/{roleComp.salaryType === 'hourly' ? 'jam' : 'hari'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className={`mt-2.5 p-2.5 rounded-xl border text-[11px] flex flex-col gap-1 ${isDark ? 'bg-emerald-950/25 border-emerald-800/60 text-emerald-200' : 'bg-emerald-50/70 border-emerald-200 text-emerald-900'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Tarif Gaji Pokok Kehadiran Ini
                  {resolvedAttComp.appliedRole ? ` (${roleLabels[resolvedAttComp.appliedRole] || resolvedAttComp.appliedRole})` : ''}:{' '}
                  <strong>
                    {formatRupiah(resolvedAttComp.salaryRate)} / {resolvedAttComp.salaryType === 'hourly' ? 'jam' : 'hari'}
                  </strong>
                </span>
                <strong className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>
                  Estimasi Pokok:{' '}
                  {formatRupiah(
                    resolvedAttComp.salaryType === 'hourly'
                      ? Math.round((attHours || 0) * resolvedAttComp.salaryRate)
                      : resolvedAttComp.salaryRate
                  )}
                </strong>
              </div>
              {attRoles.length > 1 && (
                <div className={`text-[10px] ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                  Lebih dari 1 role dipilih dalam 1 shift memakai tarif tertinggi. Jika pindah role di jam berbeda (misal Host lalu Admin), buat 2 input kehadiran terpisah.
                </div>
              )}
            </div>

            {attRoles.includes('training') && (
              <div className={`mt-3 p-4 rounded-xl border space-y-3 ${isDark ? 'bg-orange-950/25 border-orange-900/60' : 'bg-orange-50/80 border-orange-200'}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className={`text-xs font-bold ${isDark ? 'text-orange-300' : 'text-orange-800'}`}>
                    Data Sesi Training (Bisa Banyak Calon dalam 1 Akun)
                  </div>
                  {attTrainingTrainees.length > 1 && (
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${isDark ? 'text-orange-300 bg-orange-950/70' : 'text-orange-700 bg-orange-100'}`}>
                      {attTrainingTrainees.length} Calon Pegawai
                    </span>
                  )}
                </div>

                {selectedAttEmp?.trainingTraineeNames && selectedAttEmp.trainingTraineeNames.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Pilih cepat:</span>
                    {selectedAttEmp.trainingTraineeNames.map((savedName) => (
                      <button
                        key={savedName}
                        type="button"
                        onClick={() => handleQuickPickTrainee(savedName)}
                        className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-colors ${isDark ? 'bg-slate-900 border-orange-800 hover:border-orange-500 text-orange-300' : 'bg-white border-orange-200 hover:border-orange-400 text-orange-800'}`}
                      >
                        + {savedName}
                      </button>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                  <div className="space-y-2">
                    <label className={`block text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      Nama Calon Pegawai yang Ditraining <span className="text-rose-500">*</span>
                    </label>
                    <div className="space-y-2">
                      {attTrainingTrainees.map((entry, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                          <input
                            type="text"
                            required={idx === 0}
                            value={entry.name}
                            onChange={(e) => handleUpdateTraineeRow(idx, { name: e.target.value })}
                            placeholder={`Nama calon pegawai ke-${idx + 1} (misal: Rina)`}
                            className={`flex-1 min-w-0 px-3 py-2 rounded-xl border text-sm ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300 bg-white'}`}
                          />
                          {attTrainingTrainees.length > 1 && resolvedAttComp.salaryType !== 'daily' && (
                            <div className="flex items-center gap-1 shrink-0">
                              <input
                                type="number"
                                min={0.5}
                                max={24}
                                step={0.5}
                                value={entry.hours}
                                onChange={(e) =>
                                  handleUpdateTraineeRow(idx, {
                                    hours: parseFloat(e.target.value) || 0,
                                  })
                                }
                                title="Durasi jam kerja calon pegawai ini"
                                className={`w-16 px-2 py-2 rounded-xl border text-xs font-semibold font-mono-num text-center ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300 bg-white'}`}
                              />
                              <span className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>jam</span>
                            </div>
                          )}
                          {attTrainingTrainees.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveTraineeRow(idx)}
                              className={`p-2 rounded-xl border cursor-pointer shrink-0 ${isDark ? 'border-rose-800 bg-slate-900 hover:bg-rose-950/60 text-rose-400' : 'border-rose-200 bg-white hover:bg-rose-50 text-rose-600'}`}
                              title="Hapus baris calon pegawai"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Tombol + tepat di bawah Nama Calon Pegawai */}
                    <button
                      type="button"
                      onClick={handleAddTraineeRow}
                      className={`w-full py-2 px-3 rounded-xl border border-dashed text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${isDark ? 'border-orange-700 bg-slate-900/70 hover:bg-orange-950/40 text-orange-300' : 'border-orange-400 bg-white hover:bg-orange-100/70 text-orange-800'}`}
                    >
                      <Plus className="w-4 h-4" />
                      <span>Tambah Nama Calon Pegawai</span>
                    </button>
                  </div>

                  <div>
                    <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      Atas Nama Siapa yang Trainingnya (Trainer / Pendamping) <span className="text-rose-500">*</span>
                    </label>
                    <div className="space-y-1.5">
                      <select
                        value={
                          attTrainingTrainerId
                            ? attTrainingTrainerId
                            : attTrainingTrainerName === currentUser.name
                              ? '__owner__'
                              : attTrainingTrainerName
                                ? '__manual__'
                                : ''
                        }
                        onChange={(e) => {
                          const v = e.target.value;
                          if (v === '__owner__') {
                            setAttTrainingTrainerId(currentUser.id);
                            setAttTrainingTrainerName(currentUser.name);
                          } else if (v === '__manual__' || v === '') {
                            setAttTrainingTrainerId('');
                            setAttTrainingTrainerName('');
                          } else {
                            const foundTrainer = employees.find((em) => em.id === v);
                            setAttTrainingTrainerId(v);
                            setAttTrainingTrainerName(foundTrainer?.name || '');
                          }
                        }}
                        className={`w-full px-3 py-2 rounded-xl border text-xs font-medium ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300 bg-white'}`}
                      >
                        <option value="">-- Pilih Trainer / Ketik Manual --</option>
                        <option value="__owner__">{currentUser.name} (Akun Aktif)</option>
                        {employees
                          .filter((em) => em.id !== selectedAttEmp?.id && em.name !== currentUser.name)
                          .map((em) => (
                            <option key={em.id} value={em.id}>
                              {em.name} ({em.roles.map((r) => roleLabels[r] || r).join(', ')})
                            </option>
                          ))}
                        <option value="__manual__">Ketik Nama Manual...</option>
                      </select>
                      <input
                        type="text"
                        required
                        value={attTrainingTrainerName}
                        onChange={(e) => {
                          setAttTrainingTrainerId('');
                          setAttTrainingTrainerName(e.target.value);
                        }}
                        placeholder="Nama trainer / penanggung jawab training"
                        className={`w-full px-3 py-2 rounded-xl border text-sm ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300 bg-white'}`}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {permissions.isOwner && attRoles.includes('assisten') && (
              <div className={`mt-3 p-4 rounded-xl border space-y-3 ${isDark ? 'bg-sky-950/25 border-sky-900/60' : 'bg-sky-50/80 border-sky-200'}`}>
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={attExtraJobEnabled}
                      onChange={(e) => setAttExtraJobEnabled(e.target.checked)}
                      className="w-4 h-4 rounded accent-sky-600"
                    />
                    <span className={`text-xs font-bold ${isDark ? 'text-sky-300' : 'text-sky-900'}`}>
                      Opsi Extra Job (Role Assisten)
                    </span>
                  </label>
                  {attExtraJobEnabled && (
                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-md border ${isDark ? 'text-sky-300 bg-sky-950/70 border-sky-800' : 'text-sky-800 bg-sky-100 border-sky-200'}`}>
                      {attExtraJobMode === 'fixed_amount'
                        ? formatRupiah(attExtraJobFixedAmount)
                        : attExtraJobMode === 'per_item_count'
                          ? `${attExtraJobItemCount > 0 ? formatRupiah(attExtraJobItemCount * attExtraJobPerItemRate) : `${formatRupiah(attExtraJobPerItemRate)}/pcs`}`
                          : formatRupiah(attExtraJobManualAmount)}
                    </span>
                  )}
                </div>

                {attExtraJobEnabled && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {([
                        { value: 'fixed_amount', label: 'Nominal Tetap' },
                        { value: 'per_item_count', label: 'Berdasarkan Isi Barang' },
                        { value: 'owner_custom', label: 'Nominal Ditentukan Owner' },
                      ] as { value: AssistenExtraJobMode; label: string }[]).map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setAttExtraJobMode(opt.value)}
                          className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer ${
                            attExtraJobMode === opt.value
                              ? 'bg-sky-600 border-sky-600 text-white'
                              : isDark
                              ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                              : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    {attExtraJobMode === 'fixed_amount' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                            Nominal Tetap (Rp)
                          </label>
                          {permissions.isOwner ? (
                            <CommaNumberInput
                              value={attExtraJobFixedAmount}
                              onChange={setAttExtraJobFixedAmount}
                              className={`w-full px-3 py-2 rounded-xl border text-sm font-bold ${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : 'border-slate-300 bg-white text-slate-900'}`}
                            />
                          ) : (
                            <div className={`px-3 py-2 rounded-xl border text-sm font-bold ${isDark ? 'border-slate-700 bg-slate-900 text-slate-200' : 'border-slate-200 bg-slate-100 text-slate-800'}`}>
                              {formatRupiah(attExtraJobFixedAmount)}
                            </div>
                          )}
                        </div>
                        <div>
                          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                            Catatan Extra Job (Opsional)
                          </label>
                          <input
                            type="text"
                            value={attExtraJobNote}
                            onChange={(e) => setAttExtraJobNote(e.target.value)}
                            placeholder="Misal: Bantu beres stok / packing"
                            className={`w-full px-3 py-2 rounded-xl border text-sm ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300 bg-white'}`}
                          />
                        </div>
                      </div>
                    )}

                    {attExtraJobMode === 'per_item_count' && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                            Tarif / Pcs Isi Barang
                          </label>
                          {permissions.isOwner ? (
                            <CommaNumberInput
                              value={attExtraJobPerItemRate}
                              onChange={setAttExtraJobPerItemRate}
                              className={`w-full px-3 py-2 rounded-xl border text-sm font-bold ${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : 'border-slate-300 bg-white text-slate-900'}`}
                            />
                          ) : (
                            <div className={`px-3 py-2 rounded-xl border text-sm font-bold ${isDark ? 'border-slate-700 bg-slate-900 text-slate-200' : 'border-slate-200 bg-slate-100 text-slate-800'}`}>
                              {formatRupiah(attExtraJobPerItemRate)} / pcs
                            </div>
                          )}
                        </div>
                        <div>
                          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                            Jumlah Isi Barang (Pcs)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={attExtraJobItemCount}
                            onChange={(e) => setAttExtraJobItemCount(Number(e.target.value) || 0)}
                            placeholder="0 = ikut data steam/ukur"
                            className={`w-full px-3 py-2 rounded-xl border text-sm font-bold font-mono-num ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300 bg-white'}`}
                          />
                          <p className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                            Kosong/0 = mengikuti isi barang Steam/Bongkar tanggal ini.
                          </p>
                        </div>
                        <div>
                          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                            Catatan Extra Job (Opsional)
                          </label>
                          <input
                            type="text"
                            value={attExtraJobNote}
                            onChange={(e) => setAttExtraJobNote(e.target.value)}
                            placeholder="Misal: Cek isi barang ball"
                            className={`w-full px-3 py-2 rounded-xl border text-sm ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300 bg-white'}`}
                          />
                        </div>
                      </div>
                    )}

                    {attExtraJobMode === 'owner_custom' && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                            Nominal Ditentukan Owner (Rp)
                          </label>
                          {permissions.isOwner ? (
                            <CommaNumberInput
                              value={attExtraJobManualAmount}
                              onChange={setAttExtraJobManualAmount}
                              className={`w-full px-3 py-2 rounded-xl border text-sm font-bold ${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : 'border-slate-300 bg-white text-slate-900'}`}
                            />
                          ) : (
                            <div className={`px-3 py-2 rounded-xl border text-sm font-bold ${isDark ? 'border-slate-700 bg-slate-900 text-slate-200' : 'border-slate-200 bg-slate-100 text-slate-800'}`}>
                              {formatRupiah(attExtraJobManualAmount)}
                              <span className={`block text-[10px] font-normal ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                Nominal ini diisi / diubah oleh Owner di menu Role atau Gaji.
                              </span>
                            </div>
                          )}
                        </div>
                        <div>
                          <label className={`block text-xs font-semibold mb-1 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                            Keterangan Extra Job (Opsional)
                          </label>
                          <input
                            type="text"
                            value={attExtraJobNote}
                            onChange={(e) => setAttExtraJobNote(e.target.value)}
                            placeholder="Misal: Tugas tambahan khusus"
                            className={`w-full px-3 py-2 rounded-xl border text-sm ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300 bg-white'}`}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
          )}

          {(isFieldVisible(attLayout, 'hoursWorked') || isFieldVisible(attLayout, 'notes')) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isFieldVisible(attLayout, 'hoursWorked') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                {resolvedAttComp.salaryType === 'daily'
                  ? 'Jumlah Shift (Harian)'
                  : attRoles.includes('training') && attTrainingTrainees.length > 1
                    ? 'Durasi Default (Jam / Calon)'
                    : 'Durasi Kerja (Jam)'}
              </label>
              {resolvedAttComp.salaryType === 'daily' ? (
                <div className={`px-3.5 py-2.5 rounded-xl border text-sm font-semibold ${isDark ? 'bg-slate-900 border-slate-700 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                  1 Shift Harian ({formatRupiah(resolvedAttComp.salaryRate)})
                </div>
              ) : (
                <input
                  type="number"
                  min={0.5}
                  max={24}
                  step={0.5}
                  value={attHours}
                  onChange={(e) => {
                    const nextHrs = parseFloat(e.target.value) || 0;
                    setAttHours(nextHrs);
                    if (attTrainingTrainees.length === 1) {
                      setAttTrainingTrainees([{ ...attTrainingTrainees[0], hours: nextHrs }]);
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold font-mono-num ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'}`}
                  required
                />
              )}
            </div>
            )}

            {isFieldVisible(attLayout, 'notes') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Catatan (Opsional)</label>
              <input
                type="text"
                value={attNotes}
                onChange={(e) => setAttNotes(e.target.value)}
                placeholder="Misal: Shift pagi, lembur live"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'}`}
              />
            </div>
            )}
          </div>
          )}

          <CustomLayoutFieldsInputs
            layout={attLayout}
            values={attCustomFields}
            onChange={setAttCustomFields}
            theme={theme}
          />

          <div className={`flex items-center justify-end gap-3 pt-3 border-t ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
            <button
              type="button"
              onClick={() => onDoneNavigateToData('kehadiran')}
              className={`px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${isDark ? 'border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200' : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'}`}
            >
              Lihat Data Kehadiran
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{editingAttendance ? 'Simpan Perubahan' : 'Simpan Kehadiran'}</span>
            </button>
          </div>
        </form>
      )}

      {/* ===================================================================== */}
      {/* FORM 2: INPUT PENJUALAN */}
      {/* ===================================================================== */}
      {activeSubTab === 'penjualan' && (
        <form onSubmit={handleSaveSale} className={`border rounded-2xl p-5 sm:p-6 space-y-5 ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
          <div className={`flex items-center justify-between border-b pb-4 ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
            <div>
              <h2 className={`text-lg font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                {editingSale ? 'Edit Data Penjualan' : 'Input Penjualan'}
              </h2>
              <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Catat omzet, pcs terjual, dan channel penjualan secara langsung
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <EditLayoutButton
                currentUser={currentUser}
                onClick={() => setEditLayoutFormat('penjualan')}
                variant={isDark ? 'cyan' : 'light'}
              />
              {editingSale && (
                <button
                  type="button"
                  onClick={onClearEditing}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg border cursor-pointer ${isDark ? 'text-slate-300 hover:text-white border-slate-700 bg-slate-900' : 'text-slate-500 hover:text-slate-800 border-slate-200'}`}
                >
                  Batal Edit
                </button>
              )}
            </div>
          </div>

          {(isFieldVisible(saleLayout, 'date') || isFieldVisible(saleLayout, 'salesType') || isFieldVisible(saleLayout, 'channel')) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {isFieldVisible(saleLayout, 'date') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Tanggal</label>
              <input
                type="date"
                value={saleDate}
                onChange={(e) => setSaleDate(e.target.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'}`}
                required
              />
            </div>
            )}

            {isFieldVisible(saleLayout, 'salesType') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Tipe Penjualan</label>
              <div className={`grid grid-cols-2 gap-1.5 p-1 rounded-xl ${isDark ? 'bg-slate-900 border border-slate-800' : 'bg-slate-100'}`}>
                <button
                  type="button"
                  onClick={() => setSaleType('live')}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    saleType === 'live'
                      ? isDark
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white text-slate-900 shadow-xs'
                      : isDark
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-slate-600'
                  }`}
                >
                  Live Streaming
                </button>
                <button
                  type="button"
                  onClick={() => setSaleType('non_live')}
                  className={`py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    saleType === 'non_live'
                      ? isDark
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'bg-white text-slate-900 shadow-xs'
                      : isDark
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-slate-600'
                  }`}
                >
                  Non-Live / Toko
                </button>
              </div>
            </div>
            )}

            {isFieldVisible(saleLayout, 'channel') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Channel</label>
              <select
                value={saleChannel}
                onChange={(e) => setSaleChannel(e.target.value as SalesChannel)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'}`}
              >
                <option value="tiktok">TikTok</option>
                <option value="shopee">Shopee</option>
                <option value="tokopedia">Tokopedia</option>
                <option value="instagram">Instagram</option>
                <option value="whatsapp">WhatsApp</option>
                <option value="offline">Offline</option>
                <option value="lainnya">Lainnya</option>
              </select>
            </div>
            )}
          </div>
          )}

          {(isFieldVisible(saleLayout, 'omzet') || isFieldVisible(saleLayout, 'pcsSold') || isFieldVisible(saleLayout, 'packagesSold')) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {isFieldVisible(saleLayout, 'omzet') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Total Omzet (Rp)</label>
              <CommaNumberInput
                value={saleOmzet}
                onChange={setSaleOmzet}
                prefix="Rp"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
                required
              />
            </div>
            )}

            {isFieldVisible(saleLayout, 'pcsSold') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Jumlah Pcs Terjual</label>
              <CommaNumberInput
                value={salePcs}
                onChange={(val) => {
                  setSalePcs(val);
                  if (salePackages === 0) setSalePackages(val);
                  if (saleType === 'live' && saleFormat === 'campuran' && saleSatuanPcs + saleBundlingPcs !== val) {
                    const [nextSat, nextBund] = scaleSaleCampuran(saleSatuanPcs, saleBundlingPcs, val);
                    setSaleSatuanPcs(nextSat);
                    setSaleBundlingPcs(nextBund);
                  }
                }}
                suffix="pcs"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
                required
              />
            </div>
            )}

            {isFieldVisible(saleLayout, 'packagesSold') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Jumlah Paket / Order</label>
              <CommaNumberInput
                value={salePackages}
                onChange={(val) => {
                  setSalePackages(val);
                  if (saleType === 'live' && saleFormat === 'campuran' && saleSatuanPackages + saleBundlingPackages !== val) {
                    const [nextSat, nextBund] = scaleSaleCampuran(saleSatuanPackages, saleBundlingPackages, val);
                    setSaleSatuanPackages(nextSat);
                    setSaleBundlingPackages(nextBund);
                  }
                }}
                suffix="pkt"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
              />
            </div>
            )}
          </div>
          )}

          {saleType === 'live' && (isFieldVisible(saleLayout, 'saleFormat') || isFieldVisible(saleLayout, 'hoursWorked')) && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {isFieldVisible(saleLayout, 'saleFormat') && (
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Format Penjualan</label>
                  <select
                    value={saleFormat}
                    onChange={(e) => {
                      const nextFmt = e.target.value as SaleFormat;
                      setSaleFormat(nextFmt);
                      if (nextFmt === 'campuran') {
                        if (saleSatuanPcs === 0 && saleBundlingPcs === 0 && salePcs > 0) {
                          const [sP, bP] = scaleSaleCampuran(0, 0, salePcs);
                          setSaleSatuanPcs(sP);
                          setSaleBundlingPcs(bP);
                        }
                        if (saleSatuanPackages === 0 && saleBundlingPackages === 0 && salePackages > 0) {
                          const [sPk, bPk] = scaleSaleCampuran(0, 0, salePackages);
                          setSaleSatuanPackages(sPk);
                          setSaleBundlingPackages(bPk);
                        }
                      }
                    }}
                    className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'}`}
                  >
                    <option value="bundling">Bundling (Paket)</option>
                    <option value="satuan">Satuan (Pcs)</option>
                    <option value="campuran">Campuran</option>
                  </select>
                </div>
                )}
                {isFieldVisible(saleLayout, 'hoursWorked') && (
                <div>
                  <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Durasi Live (Jam)</label>
                  <div className="relative">
                    <input
                      type="number"
                      min={0.5}
                      max={24}
                      step={0.5}
                      value={saleHours}
                      onChange={(e) => setSaleHours(parseFloat(e.target.value) || 0)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold font-mono-num pr-12 ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'}`}
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs text-slate-400 font-medium">
                      jam
                    </span>
                  </div>
                </div>
                )}
              </div>

              {saleFormat === 'campuran' && (
                <div className={`grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border ${isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                  <div className="space-y-2">
                    <div className={`text-xs font-bold ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>Porsi Satuan</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={`block text-[11px] mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Pcs Satuan</label>
                        <CommaNumberInput
                          value={saleSatuanPcs}
                          onChange={(val) => {
                            setSaleSatuanPcs(val);
                            setSalePcs(val + saleBundlingPcs);
                          }}
                          suffix="pcs"
                          placeholder="0"
                          className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-xs !py-2 font-mono-num`}
                        />
                      </div>
                      <div>
                        <label className={`block text-[11px] mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Paket Satuan</label>
                        <CommaNumberInput
                          value={saleSatuanPackages}
                          onChange={(val) => {
                            setSaleSatuanPackages(val);
                            setSalePackages(val + saleBundlingPackages);
                          }}
                          suffix="pkt"
                          placeholder="0"
                          className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-xs !py-2 font-mono-num`}
                        />
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className={`text-xs font-bold ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>Porsi Bundling</div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={`block text-[11px] mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Pcs Bundling</label>
                        <CommaNumberInput
                          value={saleBundlingPcs}
                          onChange={(val) => {
                            setSaleBundlingPcs(val);
                            setSalePcs(saleSatuanPcs + val);
                          }}
                          suffix="pcs"
                          placeholder="0"
                          className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-xs !py-2 font-mono-num`}
                        />
                      </div>
                      <div>
                        <label className={`block text-[11px] mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Paket Bundling</label>
                        <CommaNumberInput
                          value={saleBundlingPackages}
                          onChange={(val) => {
                            setSaleBundlingPackages(val);
                            setSalePackages(saleSatuanPackages + val);
                          }}
                          suffix="pkt"
                          placeholder="0"
                          className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-xs !py-2 font-mono-num`}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Host & Admin chips */}
          {(isFieldVisible(saleLayout, 'hosts') || isFieldVisible(saleLayout, 'admins')) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {saleType === 'live' && isFieldVisible(saleLayout, 'hosts') && (
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Host Live Bertugas</label>
                <div className="flex flex-wrap gap-1.5">
                  {(hostEmployees.length > 0 ? hostEmployees : employees).map((emp) => {
                    const selected = saleHostIds.includes(emp.id);
                    return (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() =>
                          setSaleHostIds((prev) =>
                            prev.includes(emp.id) ? prev.filter((x) => x !== emp.id) : [...prev, emp.id]
                          )
                        }
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                          selected
                            ? isDark
                              ? 'bg-blue-950/60 border-blue-500 text-blue-300'
                              : 'bg-blue-50 border-blue-500 text-blue-700'
                            : isDark
                            ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {emp.name}
                        {emp.roles?.includes('training') ? ' (Training)' : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {isFieldVisible(saleLayout, 'admins') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Admin Toko / Kasir</label>
              <div className="flex flex-wrap gap-1.5">
                {(adminEmployees.length > 0 ? adminEmployees : employees).map((emp) => {
                  const selected = saleAdminIds.includes(emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() =>
                        setSaleAdminIds((prev) =>
                          prev.includes(emp.id) ? prev.filter((x) => x !== emp.id) : [...prev, emp.id]
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        selected
                          ? isDark
                            ? 'bg-blue-950/60 border-blue-500 text-blue-300'
                            : 'bg-blue-50 border-blue-500 text-blue-700'
                          : isDark
                          ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {emp.name}
                      {emp.roles?.includes('training') ? ' (Training)' : ''}
                    </button>
                  );
                })}
              </div>
            </div>
            )}
          </div>
          )}

          {activeSaleTrainingParticipants.length > 0 && (
            <div className={`p-4 rounded-xl border space-y-3 ${isDark ? 'bg-orange-950/25 border-orange-900/60' : 'bg-orange-50/80 border-orange-200'}`}>
              <div>
                <div className={`text-xs font-bold ${isDark ? 'text-orange-300' : 'text-orange-900'}`}>
                  🎓 Set Mentor untuk Role Training (Penerima Insentif Penjualan)
                </div>
                <p className={`text-[11px] mt-0.5 ${isDark ? 'text-orange-200/80' : 'text-orange-800'}`}>
                  Insentif penjualan yang dihasilkan oleh akun/pegawai training akan otomatis masuk ke gaji Mentor yang dipilih di bawah ini.
                </p>
              </div>
              <div className="space-y-2.5">
                {activeSaleTrainingParticipants.map((trainEmp) => {
                  const entry = saleTrainingMentorsByHost[trainEmp.id] || { mentorId: '', mentorName: '' };
                  const selectVal = entry.mentorId
                    ? entry.mentorId
                    : entry.mentorName === currentUser.name
                    ? '__owner__'
                    : entry.mentorName
                    ? '__manual__'
                    : '';
                  return (
                    <div
                      key={trainEmp.id}
                      className={`p-3 rounded-xl border space-y-2 ${isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-orange-200/80'}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`text-xs font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                          {trainEmp.name}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${isDark ? 'bg-orange-950/60 border-orange-800 text-orange-300' : 'bg-orange-100 border-orange-200 text-orange-800'}`}>
                          Role Training
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          value={selectVal}
                          onChange={(e) => {
                            const v = e.target.value;
                            if (v === '__owner__') {
                              setSaleTrainingMentorsByHost((prev) => ({
                                ...prev,
                                [trainEmp.id]: { mentorId: currentUser.id, mentorName: currentUser.name },
                              }));
                            } else if (v === '__manual__' || v === '') {
                              setSaleTrainingMentorsByHost((prev) => ({
                                ...prev,
                                [trainEmp.id]: { mentorId: '', mentorName: '' },
                              }));
                            } else {
                              const foundMentor = employees.find((em) => em.id === v);
                              setSaleTrainingMentorsByHost((prev) => ({
                                ...prev,
                                [trainEmp.id]: { mentorId: v, mentorName: foundMentor?.name || '' },
                              }));
                            }
                          }}
                          className={`w-full px-3 py-2 rounded-xl border text-xs font-medium ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300 bg-white text-slate-900'}`}
                        >
                          <option value="">-- Pilih Mentor Penerima Insentif --</option>
                          <option value="__owner__">{currentUser.name} (Akun Aktif)</option>
                          {employees
                            .filter((em) => em.id !== trainEmp.id && em.name !== currentUser.name)
                            .map((em) => (
                              <option key={em.id} value={em.id}>
                                {em.name} ({em.roles.map((r) => roleLabels[r] || r).join(', ')})
                              </option>
                            ))}
                          <option value="__manual__">Ketik Nama Manual...</option>
                        </select>
                        <input
                          type="text"
                          value={entry.mentorName}
                          onChange={(e) =>
                            setSaleTrainingMentorsByHost((prev) => ({
                              ...prev,
                              [trainEmp.id]: { mentorId: '', mentorName: e.target.value },
                            }))
                          }
                          placeholder="Nama mentor (jika tidak ada di daftar)"
                          className={`w-full px-3 py-2 rounded-xl border text-xs ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300 bg-white text-slate-900'}`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {(isFieldVisible(saleLayout, 'adsUsed') || (saleType === 'live' && isFieldVisible(saleLayout, 'coinUsed')) || isFieldVisible(saleLayout, 'notes')) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {isFieldVisible(saleLayout, 'adsUsed') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Biaya Iklan (Opsional)</label>
              <CommaNumberInput
                value={saleAds}
                onChange={setSaleAds}
                prefix="Rp"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
              />
            </div>
            )}

            {saleType === 'live' && isFieldVisible(saleLayout, 'coinUsed') && (
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Koin Live (Opsional)</label>
                <CommaNumberInput
                  value={saleCoin}
                  onChange={setSaleCoin}
                  prefix="Rp"
                  placeholder="0"
                  className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
                />
              </div>
            )}

            {isFieldVisible(saleLayout, 'notes') && (
            <div className={saleType === 'live' ? '' : 'sm:col-span-2'}>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Catatan (Opsional)</label>
              <input
                type="text"
                value={saleNotes}
                onChange={(e) => setSaleNotes(e.target.value)}
                placeholder="Keterangan sesi atau nomor resi"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'}`}
              />
            </div>
            )}
          </div>
          )}

          <CustomLayoutFieldsInputs
            layout={saleLayout}
            values={saleCustomFields}
            onChange={setSaleCustomFields}
            theme={theme}
          />

          <div className={`flex items-center justify-end gap-3 pt-3 border-t ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
            <button
              type="button"
              onClick={() => onDoneNavigateToData('penjualan')}
              className={`px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${isDark ? 'border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200' : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'}`}
            >
              Lihat Data Penjualan
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{editingSale ? 'Simpan Perubahan' : 'Simpan Penjualan'}</span>
            </button>
          </div>
        </form>
      )}

      {/* ===================================================================== */}
      {/* FORM 3: INPUT STOK / MODAL BALL (KHUSUS OWNER) */}
      {/* ===================================================================== */}
      {activeSubTab === 'stok' && permissions.canInputStock && (
        <form
          onSubmit={handleSaveStok}
          className={`border rounded-2xl p-5 sm:p-6 space-y-5 ${
            isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div className={`flex items-center justify-between border-b pb-4 ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
            <div>
              <h2 className={`text-lg font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                {editingInventory ? 'Edit Data Stok Ball' : 'Input Stok & Modal Ball Masuk'}
              </h2>
              <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Catat pembelian ball baru, ongkir, berat (kg), dan kalkulasi HPP per pcs otomatis
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <EditLayoutButton
                currentUser={currentUser}
                onClick={() => setEditLayoutFormat('stok')}
                variant={isDark ? 'cyan' : 'light'}
              />
              {editingInventory && (
                <button
                  type="button"
                  onClick={onClearEditing}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg border cursor-pointer ${
                    isDark
                      ? 'text-slate-300 hover:text-white border-slate-700 bg-slate-900'
                      : 'text-slate-500 hover:text-slate-800 border-slate-200'
                  }`}
                >
                  Batal Edit
                </button>
              )}
            </div>
          </div>

          {(isFieldVisible(stokLayout, 'date') || isFieldVisible(stokLayout, 'ballType') || isFieldVisible(stokLayout, 'unitType')) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {isFieldVisible(stokLayout, 'date') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Tanggal Masuk</label>
              <input
                type="date"
                value={stokDate}
                onChange={(e) => setStokDate(e.target.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
                required
              />
            </div>
            )}

            {isFieldVisible(stokLayout, 'ballType') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Nama / Kode Ball</label>
              <input
                type="text"
                value={stokBallType}
                onChange={(e) => setStokBallType(e.target.value)}
                placeholder="Misal: Ball Kemeja Flanel Korea #05"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
                required
              />
            </div>
            )}

            {isFieldVisible(stokLayout, 'unitType') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Satuan Stok</label>
              <select
                value={stokUnitType}
                onChange={(e) => setStokUnitType(e.target.value as InventoryUnitType)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
              >
                {Object.entries(inventoryUnitLabels).map(([val, lbl]) => (
                  <option key={val} value={val}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            )}
          </div>
          )}

          {(isFieldVisible(stokLayout, 'weightKg') || isFieldVisible(stokLayout, 'pcsCount')) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            {isFieldVisible(stokLayout, 'weightKg') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Berat Ball (Kg)</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={stokWeightKg}
                  onChange={(e) => setStokWeightKg(parseFloat(e.target.value) || 0)}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold font-mono-num ${
                    isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                  }`}
                />
                <div className="flex items-center gap-1 shrink-0">
                  {[40, 45, 50, 100].map((kg) => (
                    <button
                      key={kg}
                      type="button"
                      onClick={() => setStokWeightKg(kg)}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        stokWeightKg === kg
                          ? isDark
                            ? 'bg-blue-950/60 border-blue-500 text-blue-300'
                            : 'bg-blue-50 border-blue-500 text-blue-700'
                          : isDark
                          ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {kg}kg
                    </button>
                  ))}
                </div>
              </div>
            </div>
            )}

            {isFieldVisible(stokLayout, 'pcsCount') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Total Isi Barang (Pcs)</label>
              <CommaNumberInput
                value={stokPcsCount}
                onChange={setStokPcsCount}
                suffix="pcs"
                placeholder="300"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
                required
              />
            </div>
            )}
          </div>
          )}

          {isFieldVisible(stokLayout, 'classBreakdown') && (
          <div
            className={`p-4 rounded-xl border space-y-3 ${
              isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
              Estimasi Rincian Kelas Isi Ball (Opsional - Otomatis Menjumlah Total Isi)
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className={`block text-[11px] font-medium mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Kelas Kepala</label>
                <CommaNumberInput
                  value={stokKepala}
                  onChange={(v) => handleStokClassUpdate(v, stokBadan, stokKaki)}
                  suffix="pcs"
                  placeholder="0"
                  className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-xs !py-2 font-mono-num`}
                />
              </div>
              <div>
                <label className={`block text-[11px] font-medium mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Kelas Badan</label>
                <CommaNumberInput
                  value={stokBadan}
                  onChange={(v) => handleStokClassUpdate(stokKepala, v, stokKaki)}
                  suffix="pcs"
                  placeholder="0"
                  className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-xs !py-2 font-mono-num`}
                />
              </div>
              <div>
                <label className={`block text-[11px] font-medium mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Kelas Kaki</label>
                <CommaNumberInput
                  value={stokKaki}
                  onChange={(v) => handleStokClassUpdate(stokKepala, stokBadan, v)}
                  suffix="pcs"
                  placeholder="0"
                  className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-xs !py-2 font-mono-num`}
                />
              </div>
            </div>
          </div>
          )}

          {(isFieldVisible(stokLayout, 'modalPrice') || isFieldVisible(stokLayout, 'shippingCost') || isFieldVisible(stokLayout, 'steamCost') || isFieldVisible(stokLayout, 'sortirCost')) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {isFieldVisible(stokLayout, 'modalPrice') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Harga Modal Ball</label>
              <CommaNumberInput
                value={stokModalPrice}
                onChange={setStokModalPrice}
                prefix="Rp"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
              />
            </div>
            )}

            {isFieldVisible(stokLayout, 'shippingCost') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Biaya Ongkir</label>
              <CommaNumberInput
                value={stokShippingCost}
                onChange={setStokShippingCost}
                prefix="Rp"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
              />
            </div>
            )}

            {isFieldVisible(stokLayout, 'steamCost') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Biaya Steam (Opsional)</label>
              <CommaNumberInput
                value={stokSteamCost}
                onChange={setStokSteamCost}
                prefix="Rp"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
              />
            </div>
            )}

            {isFieldVisible(stokLayout, 'sortirCost') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Biaya Sortir (Opsional)</label>
              <CommaNumberInput
                value={stokSortirCost}
                onChange={setStokSortirCost}
                prefix="Rp"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
              />
            </div>
            )}
          </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
            <div className={`px-3.5 py-2.5 rounded-xl border ${isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
              <div className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Total Biaya Modal</div>
              <div className={`text-sm font-bold font-mono-num mt-0.5 ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                {formatRupiah(stokTotalCost)}
              </div>
            </div>

            <div className={`px-3.5 py-2.5 rounded-xl border ${isDark ? 'bg-emerald-950/40 border-emerald-800/70' : 'bg-emerald-50 border-emerald-200'}`}>
              <div className={`text-[11px] font-medium ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>HPP / Pcs (Otomatis)</div>
              <div className={`text-sm font-bold font-mono-num mt-0.5 ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                {formatRupiah(stokHppPerPcs)}
              </div>
            </div>

            {isFieldVisible(stokLayout, 'notes') && (
            <div>
              <input
                type="text"
                value={stokNotes}
                onChange={(e) => setStokNotes(e.target.value)}
                placeholder="Catatan supplier / nomor ball (opsional)"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
              />
            </div>
            )}
          </div>

          <CustomLayoutFieldsInputs
            layout={stokLayout}
            values={stokCustomFields}
            onChange={setStokCustomFields}
            theme={theme}
          />

          <div className={`flex items-center justify-end gap-3 pt-3 border-t ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
            <button
              type="button"
              onClick={() => onDoneNavigateToData('stok')}
              className={`px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              Lihat Data Stok
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{editingInventory ? 'Simpan Perubahan' : 'Simpan Stok Ball'}</span>
            </button>
          </div>
        </form>
      )}

      {/* ===================================================================== */}
      {/* FORM 4: INPUT STEAM */}
      {/* ===================================================================== */}
      {activeSubTab === 'steam' && (
        <form
          onSubmit={handleSaveSteam}
          className={`border rounded-2xl p-5 sm:p-6 space-y-5 ${
            isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div className={`flex items-center justify-between border-b pb-4 ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
            <div>
              <h2 className={`text-lg font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                {editingMeasurement?.processType === 'steam' ? 'Edit Data Steam' : 'Input Steam Barang'}
              </h2>
              <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Catat jumlah baju yang selesai di-steam, layak jual, dan reject
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <EditLayoutButton
                currentUser={currentUser}
                onClick={() => setEditLayoutFormat('steam')}
                variant={isDark ? 'cyan' : 'light'}
              />
              {editingMeasurement?.processType === 'steam' && (
                <button
                  type="button"
                  onClick={onClearEditing}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg border cursor-pointer ${
                    isDark
                      ? 'text-slate-300 hover:text-white border-slate-700 bg-slate-900'
                      : 'text-slate-500 hover:text-slate-800 border-slate-200'
                  }`}
                >
                  Batal Edit
                </button>
              )}
            </div>
          </div>

          {(isFieldVisible(steamLayout, 'date') || (permissions.isOwner && inventoryList.length > 0 && isFieldVisible(steamLayout, 'ballSource')) || isFieldVisible(steamLayout, 'ballName')) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isFieldVisible(steamLayout, 'date') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Tanggal Steam</label>
              <input
                type="date"
                value={steamDate}
                onChange={(e) => setSteamDate(e.target.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
                required
              />
            </div>
            )}

            {permissions.isOwner && inventoryList.length > 0 && isFieldVisible(steamLayout, 'ballSource') && (
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Pilih dari Stok (Opsional)</label>
                <select
                  value={steamInventoryId}
                  onChange={(e) => {
                    const invId = e.target.value;
                    setSteamInventoryId(invId);
                    const found = inventoryList.find((inv) => inv.id === invId);
                    if (found) setSteamBallName(found.ballType);
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                    isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                  }`}
                >
                  <option value="">-- Ketik Manual / Pilih Stok Ball --</option>
                  {inventoryList.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.ballType} ({formatNumber(inv.pcsCount || 0)} pcs)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {isFieldVisible(steamLayout, 'ballName') && (
            <div className={permissions.isOwner && inventoryList.length > 0 && isFieldVisible(steamLayout, 'ballSource') ? 'sm:col-span-2' : ''}>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Nama Barang / Ball</label>
              <input
                type="text"
                value={steamBallName}
                onChange={(e) => setSteamBallName(e.target.value)}
                placeholder="Misal: Ball Kemeja Flanel #04"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
                required
              />
            </div>
            )}
          </div>
          )}

          {(isFieldVisible(steamLayout, 'pcsTotal') || isFieldVisible(steamLayout, 'pcsReject')) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {isFieldVisible(steamLayout, 'pcsTotal') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Total Pcs Di-Steam</label>
              <CommaNumberInput
                value={steamTotal}
                onChange={setSteamTotal}
                suffix="pcs"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
                required
              />
            </div>
            )}

            {isFieldVisible(steamLayout, 'pcsReject') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Barang Reject / Rusak (Pcs)</label>
              <CommaNumberInput
                value={steamReject}
                onChange={setSteamReject}
                suffix="pcs"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
              />
            </div>
            )}

            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Layak Jual (Otomatis)</label>
              <div
                className={`px-3.5 py-2.5 rounded-xl border text-sm font-bold font-mono-num ${
                  isDark
                    ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                {formatNumber(steamLayakJual)} pcs
              </div>
            </div>
          </div>
          )}

          {(isFieldVisible(steamLayout, 'employees') || isFieldVisible(steamLayout, 'notes')) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isFieldVisible(steamLayout, 'employees') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Petugas Steam</label>
              <div className="flex flex-wrap gap-1.5">
                {employees.map((emp) => {
                  const selected = steamEmpIds.includes(emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() =>
                        setSteamEmpIds((prev) =>
                          prev.includes(emp.id) ? prev.filter((x) => x !== emp.id) : [...prev, emp.id]
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        selected
                          ? isDark
                            ? 'bg-blue-950/60 border-blue-500 text-blue-300'
                            : 'bg-blue-50 border-blue-500 text-blue-700'
                          : isDark
                          ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {emp.name}
                    </button>
                  );
                })}
              </div>
            </div>
            )}

            {isFieldVisible(steamLayout, 'notes') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Catatan Steam (Opsional)</label>
              <input
                type="text"
                value={steamNotes}
                onChange={(e) => setSteamNotes(e.target.value)}
                placeholder="Misal: Steam uap shift siang, rapih siap gantung"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
              />
            </div>
            )}
          </div>
          )}

          <CustomLayoutFieldsInputs
            layout={steamLayout}
            values={steamCustomFields}
            onChange={setSteamCustomFields}
            theme={theme}
          />

          <div className={`flex items-center justify-end gap-3 pt-3 border-t ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
            <button
              type="button"
              onClick={() => onDoneNavigateToData('steam')}
              className={`px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              Lihat Data Steam
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{editingMeasurement?.processType === 'steam' ? 'Simpan Perubahan' : 'Simpan Steam'}</span>
            </button>
          </div>
        </form>
      )}

      {/* ===================================================================== */}
      {/* FORM 5: INPUT BONGKAR BALL */}
      {/* ===================================================================== */}
      {activeSubTab === 'bongkar_ball' && (
        <form
          onSubmit={handleSaveBongkarBall}
          className={`border rounded-2xl p-5 sm:p-6 space-y-5 ${
            isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div className={`flex items-center justify-between border-b pb-4 ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
            <div>
              <h2 className={`text-lg font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                {editingMeasurement?.processType === 'bongkar_ball' ? 'Edit Data Bongkar Ball' : 'Input Bongkar Ball'}
              </h2>
              <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Catat pembongkaran ball karung, berat ball, dan total isi pcs hasil bongkar
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <EditLayoutButton
                currentUser={currentUser}
                onClick={() => setEditLayoutFormat('bongkar_ball')}
                variant={isDark ? 'cyan' : 'light'}
              />
              {editingMeasurement?.processType === 'bongkar_ball' && (
                <button
                  type="button"
                  onClick={onClearEditing}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg border cursor-pointer ${
                    isDark
                      ? 'text-slate-300 hover:text-white border-slate-700 bg-slate-900'
                      : 'text-slate-500 hover:text-slate-800 border-slate-200'
                  }`}
                >
                  Batal Edit
                </button>
              )}
            </div>
          </div>

          {(isFieldVisible(bbLayout, 'date') || (permissions.isOwner && inventoryList.length > 0 && isFieldVisible(bbLayout, 'ballSource')) || isFieldVisible(bbLayout, 'ballName')) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isFieldVisible(bbLayout, 'date') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Tanggal Bongkar Ball</label>
              <input
                type="date"
                value={bbDate}
                onChange={(e) => setBbDate(e.target.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
                required
              />
            </div>
            )}

            {permissions.isOwner && inventoryList.length > 0 && isFieldVisible(bbLayout, 'ballSource') && (
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Pilih dari Stok (Opsional)</label>
                <select
                  value={bbInventoryId}
                  onChange={(e) => {
                    const invId = e.target.value;
                    setBbInventoryId(invId);
                    const found = inventoryList.find((inv) => inv.id === invId);
                    if (found) {
                      setBbBallName(found.ballType);
                      if (found.weightKg) setBbWeightKg(found.weightKg);
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                    isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                  }`}
                >
                  <option value="">-- Ketik Manual / Pilih Stok Ball --</option>
                  {inventoryList.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.ballType} ({formatNumber(inv.pcsCount || 0)} pcs)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {isFieldVisible(bbLayout, 'ballName') && (
            <div className={permissions.isOwner && inventoryList.length > 0 && isFieldVisible(bbLayout, 'ballSource') ? 'sm:col-span-2' : ''}>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Nama / Kode Ball</label>
              <input
                type="text"
                value={bbBallName}
                onChange={(e) => setBbBallName(e.target.value)}
                placeholder="Misal: Ball Hoodie Korea #12"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
                required
              />
            </div>
            )}
          </div>
          )}

          {isFieldVisible(bbLayout, 'weightKg') && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Berat Ball (Kg)</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={bbWeightKg}
                  onChange={(e) => setBbWeightKg(parseFloat(e.target.value) || 0)}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold font-mono-num ${
                    isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                  }`}
                />
                <div className="flex items-center gap-1 shrink-0">
                  {[40, 45, 50, 100].map((kg) => (
                    <button
                      key={kg}
                      type="button"
                      onClick={() => setBbWeightKg(kg)}
                      className={`px-2.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        bbWeightKg === kg
                          ? isDark
                            ? 'bg-blue-950/60 border-blue-500 text-blue-300'
                            : 'bg-blue-50 border-blue-500 text-blue-700'
                          : isDark
                          ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {kg}kg
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div
              className={`text-xs border rounded-xl px-3.5 py-2.5 ${
                isDark
                  ? 'text-slate-400 bg-slate-900/70 border-slate-800'
                  : 'text-slate-500 bg-slate-50 border-slate-200'
              }`}
            >
              Rincian kelas di bawah bersifat opsional saat bongkar karung — isi jika langsung dipisahkan saat buka ball.
            </div>
          </div>
          )}

          {isFieldVisible(bbLayout, 'classBreakdown') && (
          <div
            className={`p-4 rounded-xl border space-y-3 ${
              isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
              Rincian Kelas Awal Hasil Bongkar (Opsional - Otomatis Menjumlah Total Isi)
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className={`block text-[11px] font-medium mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Kelas Kepala</label>
                <CommaNumberInput
                  value={bbKepala}
                  onChange={(v) => handleBbClassUpdate(v, bbBadan, bbKaki)}
                  suffix="pcs"
                  placeholder="0"
                  className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-xs !py-2 font-mono-num`}
                />
              </div>
              <div>
                <label className={`block text-[11px] font-medium mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Kelas Badan</label>
                <CommaNumberInput
                  value={bbBadan}
                  onChange={(v) => handleBbClassUpdate(bbKepala, v, bbKaki)}
                  suffix="pcs"
                  placeholder="0"
                  className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-xs !py-2 font-mono-num`}
                />
              </div>
              <div>
                <label className={`block text-[11px] font-medium mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Kelas Kaki</label>
                <CommaNumberInput
                  value={bbKaki}
                  onChange={(v) => handleBbClassUpdate(bbKepala, bbBadan, v)}
                  suffix="pcs"
                  placeholder="0"
                  className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-xs !py-2 font-mono-num`}
                />
              </div>
            </div>
          </div>
          )}

          {(isFieldVisible(bbLayout, 'pcsTotal') || isFieldVisible(bbLayout, 'pcsReject')) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {isFieldVisible(bbLayout, 'pcsTotal') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Total Isi Hasil Bongkar (Pcs)</label>
              <CommaNumberInput
                value={bbTotal}
                onChange={setBbTotal}
                suffix="pcs"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
                required
              />
            </div>
            )}

            {isFieldVisible(bbLayout, 'pcsReject') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Reject / Rusak (Pcs)</label>
              <CommaNumberInput
                value={bbReject}
                onChange={setBbReject}
                suffix="pcs"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
              />
            </div>
            )}

            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Layak Jual (Otomatis)</label>
              <div
                className={`px-3.5 py-2.5 rounded-xl border text-sm font-bold font-mono-num ${
                  isDark
                    ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                {formatNumber(bbLayakJual)} pcs
              </div>
            </div>
          </div>
          )}

          {(isFieldVisible(bbLayout, 'employees') || isFieldVisible(bbLayout, 'notes')) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isFieldVisible(bbLayout, 'employees') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Petugas Bongkar Ball</label>
              <div className="flex flex-wrap gap-1.5">
                {employees.map((emp) => {
                  const selected = bbEmpIds.includes(emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() =>
                        setBbEmpIds((prev) =>
                          prev.includes(emp.id) ? prev.filter((x) => x !== emp.id) : [...prev, emp.id]
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        selected
                          ? isDark
                            ? 'bg-blue-950/60 border-blue-500 text-blue-300'
                            : 'bg-blue-50 border-blue-500 text-blue-700'
                          : isDark
                          ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {emp.name}
                    </button>
                  );
                })}
              </div>
            </div>
            )}

            {isFieldVisible(bbLayout, 'notes') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Catatan (Opsional)</label>
              <input
                type="text"
                value={bbNotes}
                onChange={(e) => setBbNotes(e.target.value)}
                placeholder="Misal: Ball segel utuh, isi campur jaket & crewneck"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
              />
            </div>
            )}
          </div>
          )}

          <CustomLayoutFieldsInputs
            layout={bbLayout}
            values={bbCustomFields}
            onChange={setBbCustomFields}
            theme={theme}
          />

          <div className={`flex items-center justify-end gap-3 pt-3 border-t ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
            <button
              type="button"
              onClick={() => onDoneNavigateToData('bongkar_ball')}
              className={`px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              Lihat Data Bongkar Ball
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{editingMeasurement?.processType === 'bongkar_ball' ? 'Simpan Perubahan' : 'Simpan Bongkar Ball'}</span>
            </button>
          </div>
        </form>
      )}

      {/* ===================================================================== */}
      {/* FORM 6: INPUT PENGUKURAN */}
      {/* ===================================================================== */}
      {activeSubTab === 'pengukuran' && (
        <form
          onSubmit={handleSaveMeasurement}
          className={`border rounded-2xl p-5 sm:p-6 space-y-5 ${
            isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <div className={`flex items-center justify-between border-b pb-4 ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
            <div>
              <h2 className={`text-lg font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                {editingMeasurement ? 'Edit Data Pengukuran' : 'Input Pengukuran & Sortir Barang'}
              </h2>
              <p className={`text-xs mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                Catat barang yang diukur/sortir, rincian pekerjaan, kualitas, layak jual, dan reject
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <EditLayoutButton
                currentUser={currentUser}
                onClick={() => setEditLayoutFormat('pengukuran')}
                variant={isDark ? 'cyan' : 'light'}
              />
              {editingMeasurement && (
                <button
                  type="button"
                  onClick={onClearEditing}
                  className={`text-xs font-semibold px-3 py-1.5 rounded-lg border cursor-pointer ${
                    isDark
                      ? 'text-slate-300 hover:text-white border-slate-700 bg-slate-900'
                      : 'text-slate-500 hover:text-slate-800 border-slate-200'
                  }`}
                >
                  Batal Edit
                </button>
              )}
            </div>
          </div>

          {(isFieldVisible(measLayout, 'date') || isFieldVisible(measLayout, 'processType') || isFieldVisible(measLayout, 'weightKg')) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {isFieldVisible(measLayout, 'date') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Tanggal Pengukuran</label>
              <input
                type="date"
                value={measDate}
                onChange={(e) => setMeasDate(e.target.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
                required
              />
            </div>
            )}

            {isFieldVisible(measLayout, 'processType') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Jenis Proses</label>
              <select
                value={measProcess}
                onChange={(e) => setMeasProcess(e.target.value as 'steam' | 'bongkar_ball' | 'sortir' | 'sortir_dan_steam')}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
              >
                <option value="sortir">Pengukuran / Sortir (Ukur, Sortir, Set Up)</option>
                <option value="sortir_dan_steam">Sortir + Steam</option>
                {editingMeasurement?.processType === 'steam' && (
                  <option value="steam">Steam / Finishing (Data Lama)</option>
                )}
                {editingMeasurement?.processType === 'bongkar_ball' && (
                  <option value="bongkar_ball">Bongkar Ball (Data Lama)</option>
                )}
              </select>
            </div>
            )}

            {isFieldVisible(measLayout, 'weightKg') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Berat Barang / Ball (Kg)</label>
              <input
                type="number"
                min={0}
                step={0.5}
                value={measWeightKg}
                onChange={(e) => setMeasWeightKg(parseFloat(e.target.value) || 0)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-semibold font-mono-num ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
              />
            </div>
            )}
          </div>
          )}

          {isFieldVisible(measLayout, 'sortirScope') && (measProcess === 'sortir' || measProcess === 'sortir_dan_steam') && (() => {
            const storeSortirCfg = StorageService.getRoleConfigs(storeId).sortir?.incentiveConfig;
            const singleSelectedEmp = measEmpIds.length === 1 ? employees.find((e) => e.id === measEmpIds[0]) : undefined;
            const activeSortirCfg = singleSelectedEmp?.incentiveConfigs?.sortir || storeSortirCfg;
            const selectedScopeInfo = resolveEffectiveSortirRateForScope(activeSortirCfg, measSortirScope);
            return (
              <div className={`p-4 rounded-xl border space-y-2.5 ${isDark ? 'bg-teal-950/25 border-teal-800/70' : 'bg-teal-50/80 border-teal-200'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className={`text-xs font-bold flex items-center gap-1.5 ${isDark ? 'text-teal-300' : 'text-teal-900'}`}>
                    <Layers className="w-3.5 h-3.5" />
                    <span>Opsi Pekerjaan Pengukuran / Sortir</span>
                  </div>
                  {activeSortirCfg?.type === 'per_ball_pcs' && (
                    <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${isDark ? 'bg-slate-900 border-teal-700 text-teal-300' : 'bg-white border-teal-300 text-teal-800'}`}>
                      {selectedScopeInfo.scopeLabel}: {formatRupiah(selectedScopeInfo.effectiveRate)}/pcs
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {SORTIR_WORK_SCOPE_OPTIONS.map((opt) => {
                    const isSelected = measSortirScope === opt.value;
                    const optRate = resolveEffectiveSortirRateForScope(activeSortirCfg, opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setMeasSortirScope(opt.value)}
                        className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                          isSelected
                            ? isDark
                              ? 'bg-teal-600/30 border-teal-400 text-white'
                              : 'bg-teal-600 border-teal-600 text-white'
                            : isDark
                            ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="text-xs font-bold">{opt.label}</div>
                        <div className={`text-[10px] mt-0.5 ${isSelected ? (isDark ? 'text-teal-200' : 'text-teal-100') : (isDark ? 'text-slate-400' : 'text-slate-500')}`}>
                          {opt.componentsHint}
                        </div>
                        {activeSortirCfg?.type === 'per_ball_pcs' && (
                          <div className={`text-[10px] font-bold mt-1 ${isSelected ? 'text-white' : (isDark ? 'text-teal-400' : 'text-teal-700')}`}>
                            {formatRupiah(optRate.effectiveRate)}/pcs
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {((permissions.isOwner && inventoryList.length > 0 && isFieldVisible(measLayout, 'ballSource')) || isFieldVisible(measLayout, 'ballName')) && (
          <div className={permissions.isOwner && inventoryList.length > 0 && isFieldVisible(measLayout, 'ballSource') ? 'grid grid-cols-1 sm:grid-cols-2 gap-4' : ''}>
            {permissions.isOwner && inventoryList.length > 0 && isFieldVisible(measLayout, 'ballSource') && (
              <div>
                <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Pilih dari Stok (Opsional)</label>
                <select
                  value={measInventoryId}
                  onChange={(e) => {
                    const invId = e.target.value;
                    setMeasInventoryId(invId);
                    const found = inventoryList.find((inv) => inv.id === invId);
                    if (found) {
                      setMeasBallName(found.ballType);
                      if (found.weightKg) setMeasWeightKg(found.weightKg);
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                    isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                  }`}
                >
                  <option value="">-- Ketik Manual / Pilih Stok Ball --</option>
                  {inventoryList.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.ballType} ({formatNumber(inv.pcsCount || 0)} pcs)
                    </option>
                  ))}
                </select>
              </div>
            )}

            {isFieldVisible(measLayout, 'ballName') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Nama Barang / Ball</label>
              <input
                type="text"
                value={measBallName}
                onChange={(e) => setMeasBallName(e.target.value)}
                placeholder="Misal: Ball Kemeja Flanel #04"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-medium ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
                required
              />
            </div>
            )}
          </div>
          )}

          {/* Rincian Kelas Hasil Pengukuran */}
          {isFieldVisible(measLayout, 'classBreakdown') && (
          <div
            className={`p-4 rounded-xl border space-y-3 ${
              isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}
          >
            <div className={`text-xs font-semibold ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
              Rincian Kelas Barang (Opsional - Otomatis Menjumlah Total Diukur)
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className={`block text-[11px] font-medium mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Kelas Kepala</label>
                <CommaNumberInput
                  value={measKepala}
                  onChange={(v) => handleClassUpdate(v, measBadan, measKaki)}
                  suffix="pcs"
                  placeholder="0"
                  className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-xs !py-2 font-mono-num`}
                />
              </div>
              <div>
                <label className={`block text-[11px] font-medium mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Kelas Badan</label>
                <CommaNumberInput
                  value={measBadan}
                  onChange={(v) => handleClassUpdate(measKepala, v, measKaki)}
                  suffix="pcs"
                  placeholder="0"
                  className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-xs !py-2 font-mono-num`}
                />
              </div>
              <div>
                <label className={`block text-[11px] font-medium mb-1 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>Kelas Kaki</label>
                <CommaNumberInput
                  value={measKaki}
                  onChange={(v) => handleClassUpdate(measKepala, measBadan, v)}
                  suffix="pcs"
                  placeholder="0"
                  className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-xs !py-2 font-mono-num`}
                />
              </div>
            </div>
          </div>
          )}

          {(isFieldVisible(measLayout, 'pcsTotal') || isFieldVisible(measLayout, 'pcsReject') || isFieldVisible(measLayout, 'pcsLayakJual')) && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {isFieldVisible(measLayout, 'pcsTotal') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Total Barang Diukur (Pcs)</label>
              <CommaNumberInput
                value={measTotal}
                onChange={setMeasTotal}
                suffix="pcs"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
                required
              />
            </div>
            )}

            {isFieldVisible(measLayout, 'pcsReject') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Barang Reject / Cacat (Pcs)</label>
              <CommaNumberInput
                value={measReject}
                onChange={setMeasReject}
                suffix="pcs"
                placeholder="0"
                className={`${isDark ? '!bg-slate-900 !text-slate-100 !border-slate-700' : '!bg-white !text-slate-900 !border-slate-300'} !text-sm !py-2.5 font-mono-num`}
              />
            </div>
            )}

            {isFieldVisible(measLayout, 'pcsLayakJual') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Layak Jual (Otomatis)</label>
              <div
                className={`px-3.5 py-2.5 rounded-xl border text-sm font-bold font-mono-num ${
                  isDark
                    ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-300'
                    : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                }`}
              >
                {formatNumber(measLayakJual)} pcs
              </div>
            </div>
            )}
          </div>
          )}

          {(isFieldVisible(measLayout, 'employees') || isFieldVisible(measLayout, 'notes')) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {isFieldVisible(measLayout, 'employees') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Petugas Pengukur</label>
              <div className="flex flex-wrap gap-1.5">
                {employees.map((emp) => {
                  const selected = measEmpIds.includes(emp.id);
                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() =>
                        setMeasEmpIds((prev) =>
                          prev.includes(emp.id) ? prev.filter((x) => x !== emp.id) : [...prev, emp.id]
                        )
                      }
                      className={`px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                        selected
                          ? isDark
                            ? 'bg-blue-950/60 border-blue-500 text-blue-300'
                            : 'bg-blue-50 border-blue-500 text-blue-700'
                          : isDark
                          ? 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {emp.name}
                    </button>
                  );
                })}
              </div>
            </div>
            )}

            {isFieldVisible(measLayout, 'notes') && (
            <div>
              <label className={`block text-xs font-semibold mb-1.5 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>Catatan (Opsional)</label>
              <input
                type="text"
                value={measNotes}
                onChange={(e) => setMeasNotes(e.target.value)}
                placeholder="Catatan kualitas atau ukuran"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-300'
                }`}
              />
            </div>
            )}
          </div>
          )}

          <CustomLayoutFieldsInputs
            layout={measLayout}
            values={measCustomFields}
            onChange={setMeasCustomFields}
            theme={theme}
          />

          <div className={`flex items-center justify-end gap-3 pt-3 border-t ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
            <button
              type="button"
              onClick={() => onDoneNavigateToData('pengukuran')}
              className={`px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                isDark
                  ? 'border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200'
                  : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
              }`}
            >
              Lihat Data Pengukuran
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{editingMeasurement ? 'Simpan Perubahan' : 'Simpan Pengukuran'}</span>
            </button>
          </div>
        </form>
      )}

      {editLayoutFormat && (
        <InputLayoutEditorModal
          isOpen={Boolean(editLayoutFormat)}
          onClose={() => setEditLayoutFormat(null)}
          storeId={storeId}
          format={editLayoutFormat}
          currentUser={currentUser}
          theme={theme}
          onNotify={onNotify}
        />
      )}

      <EmployeeConfirmModal
        isOpen={confirmState.isOpen}
        title={confirmState.title}
        message={confirmState.message}
        onConfirm={confirmState.onConfirm}
        onCancel={() => setConfirmState((prev) => ({ ...prev, isOpen: false }))}
        theme={theme}
      />
    </div>
  );
};
