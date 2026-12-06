import React, { useState, useEffect } from 'react';
import { StorageService } from '../services/storage';
import { registerSubViewBackHandler } from '../services/navigation';
import { AssistenExtraJobMode, AttendanceRecord, CurrentUser, Employee, SteamSortirRecord, UserRole } from '../types';
import { formatDateIndo, getTodayString, roleLabels, roleBadgeColors, formatAttendanceRole, formatTrainingSummary, formatExtraJobSummary, formatRupiah } from '../utils/formatters';
import { evaluateAttendanceVerificationForSave, getAttendanceOwnerVerificationStatus } from '../utils/attendanceAudit';
import { CommaNumberInput } from '../components/CommaNumberInput';
import { 
  CalendarCheck, 
  Trash2, 
  Clock, 
  CheckCircle2, 
  UserCheck, 
  Edit3, 
  ArrowLeft, 
  Search,
  Layers,
  Sparkles,
  ArrowRight,
  ClipboardList,
  Plus,
  PlusCircle,
  ChevronRight,
  Users,
  Calendar,
  ChevronDown,
  X,
  XCircle,
  ShieldQuestion,
} from 'lucide-react';
import { ConfirmModal, ConfirmActionType } from '../components/ConfirmModal';
import { MarqueeText } from '../components/MarqueeText';
import { ThemedSelect } from '../components/ThemedSelect';
import { FuturisticEmployeeCard } from '../components/FuturisticEmployeeCard';
import { NeonCorners } from '../components/NeonCorners';
import {
  CustomLayoutFieldsDetails,
  CustomLayoutFieldsInputs,
  EditLayoutButton,
  InputLayoutEditorModal,
  isFieldVisible,
  useStoreInputLayout,
} from '../components/InputLayoutManager';
import {
  sanitizeCustomFieldValues,
  validateRequiredCustomFields,
} from '../utils/inputLayout';

function formatScreenshotDate(dateStr: string): string {
  if (!dateStr) return '-';
  try {
    const parts = dateStr.slice(0, 10).split('-');
    if (parts.length === 3) {
      const year = parts[0];
      const monthIdx = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
      const monthName = months[monthIdx] || parts[1];
      return `${day} ${monthName} ${year}`;
    }
    return dateStr;
  } catch {
    return dateStr;
  }
}

interface KehadiranViewProps {
  currentUser: CurrentUser;
  onBackToDashboard: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

type KehadiranViewMode = 'menu' | 'input' | 'output';

export const KehadiranView: React.FC<KehadiranViewProps> = ({
  currentUser,
  onBackToDashboard,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<KehadiranViewMode>('menu');
  const [inputStep, setInputStep] = useState<number>(1);
  const [attendanceList, setAttendanceList] = useState<AttendanceRecord[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [steamSortirLogs, setSteamSortirLogs] = useState<SteamSortirRecord[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [, setRoleConfigTick] = useState(0);

  // Confirmation Modal State
  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    type?: ConfirmActionType;
    confirmText?: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    type: 'save',
    onConfirm: () => {},
  });

  // Filter states
  const [periodFilter, setPeriodFilter] = useState<'all' | 'today' | 'weekly' | 'monthly' | 'specific' | 'range'>('all');
  const [specificDate, setSpecificDate] = useState(getTodayString());
  const [startDate, setStartDate] = useState(getTodayString());
  const [endDate, setEndDate] = useState(getTodayString());
  const [isPeriodDropdownOpen, setIsPeriodDropdownOpen] = useState(false);
  const [roleFilter, setRoleFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDetailAtt, setSelectedDetailAtt] = useState<AttendanceRecord | null>(null);

  // Form states
  const [date, setDate] = useState(getTodayString());
  const [selectedEmpId, setSelectedEmpId] = useState('');
  const [selectedRole, setSelectedRole] = useState<string>('host');
  const [selectedRolesList, setSelectedRolesList] = useState<UserRole[]>([]);
  const [hoursWorked, setHoursWorked] = useState<number>(4);
  const [notes, setNotes] = useState('');
  const [trainingTrainees, setTrainingTrainees] = useState<{ name: string; hours: number }[]>([
    { name: '', hours: 4 },
  ]);
  const [trainingTrainerId, setTrainingTrainerId] = useState('');
  const [trainingTrainerName, setTrainingTrainerName] = useState('');
  const [extraJobEnabled, setExtraJobEnabled] = useState(false);
  const [extraJobMode, setExtraJobMode] = useState<AssistenExtraJobMode>('fixed_amount');
  const [extraJobFixedAmount, setExtraJobFixedAmount] = useState<number>(50000);
  const [extraJobPerItemRate, setExtraJobPerItemRate] = useState<number>(150);
  const [extraJobItemCount, setExtraJobItemCount] = useState<number>(0);
  const [extraJobManualAmount, setExtraJobManualAmount] = useState<number>(0);
  const [extraJobNote, setExtraJobNote] = useState('');
  const [kehadiranLayout, setKehadiranLayout] = useStoreInputLayout(currentUser.storeId, 'kehadiran');
  const [isLayoutEditorOpen, setIsLayoutEditorOpen] = useState(false);
  const [customFields, setCustomFields] = useState<Record<string, string | number>>({});

  const isOwnerUser = Boolean(currentUser.isOwner || currentUser.roles?.includes('owner'));

  const syncAssistenExtraJobDefaults = (emp?: Employee) => {
    const cfg = emp?.incentiveConfigs?.assisten;
    setExtraJobEnabled(Boolean(isOwnerUser && cfg?.hasExtraJob));
    setExtraJobMode(cfg?.extraJobMode || 'fixed_amount');
    setExtraJobFixedAmount(cfg?.extraJobFixedRate ?? 50000);
    setExtraJobPerItemRate(cfg?.extraJobPerItemRate ?? 150);
    setExtraJobItemCount(cfg?.extraJobManualItemCount ?? 0);
    setExtraJobManualAmount(cfg?.extraJobOwnerAmount ?? 0);
    setExtraJobNote(cfg?.extraJobDescription || '');
  };

  const loadData = () => {
    const attList = StorageService.getAttendance(currentUser.storeId);
    setAttendanceList(attList);

    const empList = StorageService.getEmployees(currentUser.storeId);
    setEmployees(empList);

    const steamList = StorageService.getSteamSortir(currentUser.storeId);
    setSteamSortirLogs(steamList);
    setRoleConfigTick(t => t + 1);

    if (empList.length > 0 && !selectedEmpId) {
      const matched = empList.find(e => e.id === currentUser.id) || empList[0];
      setSelectedEmpId(matched.id);
      setSelectedRole(matched.roles.join(','));
      setSelectedRolesList(matched.roles);
      const initComp = StorageService.resolveCompensationForRoles(currentUser.storeId, matched.roles, matched);
      const baseHrs = initComp.salaryType === 'hourly' ? 4 : 1;
      setHoursWorked(baseHrs);
      if (matched.roles.includes('training')) {
        const firstDefault =
          matched.trainingTraineeNames?.[0] || matched.trainingTraineeName || '';
        setTrainingTrainees([{ name: firstDefault, hours: baseHrs }]);
        setTrainingTrainerName(matched.trainingTrainerName || '');
        setTrainingTrainerId(matched.trainingTrainerId || '');
      }
      if (matched.roles.includes('assisten')) {
        syncAssistenExtraJobDefaults(matched);
      }
    }
  };

  useEffect(() => {
    if (viewMode !== 'menu') {
      registerSubViewBackHandler(() => {
        setEditingId(null);
        setInputStep(1);
        setViewMode('menu');
        return true;
      });
    } else {
      registerSubViewBackHandler(null);
    }
    return () => registerSubViewBackHandler(null);
  }, [viewMode]);

  useEffect(() => {
    loadData();
    const unsub = StorageService.subscribe((collectionName) => {
      if (
        collectionName === 'attendance' ||
        collectionName === 'employees' ||
        collectionName === 'steam_sortir' ||
        collectionName === 'stores' ||
        collectionName === 'stores_and_employees' ||
        collectionName === 'all'
      ) {
        loadData();
      }
    });
    return () => unsub();
  }, [currentUser.storeId]);

  const currentEmp = employees.find(e => e.id === selectedEmpId);
  const resolvedAttComp = currentEmp
    ? StorageService.resolveCompensationForRoles(currentUser.storeId, selectedRolesList, currentEmp)
    : null;

  const handleEmpChange = (empId: string) => {
    setSelectedEmpId(empId);
    const emp = employees.find(e => e.id === empId);
    if (emp) {
      setSelectedRole(emp.roles.join(','));
      setSelectedRolesList(emp.roles);
      const initComp = StorageService.resolveCompensationForRoles(currentUser.storeId, emp.roles, emp);
      const baseHrs = initComp.salaryType === 'hourly' ? 4 : 1;
      setHoursWorked(baseHrs);
      if (emp.roles.includes('training')) {
        const firstDefault =
          emp.trainingTraineeNames?.[0] || emp.trainingTraineeName || '';
        setTrainingTrainees([{ name: firstDefault, hours: baseHrs }]);
        setTrainingTrainerName(emp.trainingTrainerName || '');
        setTrainingTrainerId(emp.trainingTrainerId || '');
      } else {
        setTrainingTrainees([{ name: '', hours: baseHrs }]);
        setTrainingTrainerName('');
        setTrainingTrainerId('');
      }
      if (emp.roles.includes('assisten')) {
        syncAssistenExtraJobDefaults(emp);
      } else {
        setExtraJobEnabled(false);
        setExtraJobNote('');
      }
    }
  };

  const handleToggleRoleCheckbox = (role: UserRole) => {
    let nextRoles: UserRole[];
    if (selectedRolesList.includes(role)) {
      if (selectedRolesList.length === 1) {
        onNotify('Minimal satu role harus dipilih!', 'info');
        return;
      }
      nextRoles = selectedRolesList.filter(r => r !== role);
    } else {
      nextRoles = [...selectedRolesList, role];
      if (role === 'training' && currentEmp) {
        const hasAnyName = trainingTrainees.some(t => t.name.trim() !== '');
        const firstDefault =
          currentEmp.trainingTraineeNames?.[0] || currentEmp.trainingTraineeName || '';
        if (!hasAnyName && firstDefault) {
          setTrainingTrainees([{ name: firstDefault, hours: hoursWorked || 4 }]);
        }
        if (!trainingTrainerName) {
          setTrainingTrainerName(currentEmp.trainingTrainerName || '');
          if (currentEmp.trainingTrainerId) {
            setTrainingTrainerId(currentEmp.trainingTrainerId);
          }
        }
      }
    }
    setSelectedRolesList(nextRoles);
    setSelectedRole(nextRoles.join(','));
    if (!editingId && currentEmp) {
      const nextComp = StorageService.resolveCompensationForRoles(currentUser.storeId, nextRoles, currentEmp);
      if (nextComp.salaryType === 'hourly' && hoursWorked <= 1) {
        setHoursWorked(4);
      }
    }
  };

  const handleAddTraineeRow = () => {
    setTrainingTrainees(prev => [...prev, { name: '', hours: hoursWorked || 4 }]);
  };

  const handleUpdateTraineeRow = (idx: number, patch: Partial<{ name: string; hours: number }>) => {
    setTrainingTrainees(prev => prev.map((item, i) => (i === idx ? { ...item, ...patch } : item)));
  };

  const handleRemoveTraineeRow = (idx: number) => {
    setTrainingTrainees(prev => (prev.length <= 1 ? prev : prev.filter((_, i) => i !== idx)));
  };

  const handleQuickPickTrainee = (pickName: string) => {
    setTrainingTrainees(prev => {
      const emptyIdx = prev.findIndex(item => !item.name.trim());
      if (emptyIdx !== -1) {
        return prev.map((item, i) => (i === emptyIdx ? { ...item, name: pickName } : item));
      }
      if (prev.some(item => item.name.trim().toLowerCase() === pickName.toLowerCase())) {
        return prev;
      }
      return [...prev, { name: pickName, hours: hoursWorked || 4 }];
    });
  };

  const handleStartEdit = (att: AttendanceRecord) => {
    setEditingId(att.id);
    setDate(att.date);
    setSelectedEmpId(att.employeeId);
    setSelectedRole(att.role);
    const splitRoles = (att.role || '').split(',').map(r => r.trim()).filter(Boolean) as UserRole[];
    setSelectedRolesList(splitRoles.length > 0 ? splitRoles : ['host']);
    const editHrs = att.hoursWorked || (att.salaryType === 'hourly' ? 4 : 1);
    setHoursWorked(editHrs);
    setNotes(att.notes || '');
    const editNames =
      att.trainingTraineeNames && att.trainingTraineeNames.length > 0
        ? att.trainingTraineeNames
        : att.trainingTraineeName
          ? [att.trainingTraineeName]
          : [''];
    setTrainingTrainees(editNames.map(n => ({ name: n, hours: editHrs })));
    setTrainingTrainerId(att.trainingTrainerId || '');
    setTrainingTrainerName(att.trainingTrainerName || '');
    const empCfg = employees.find(e => e.id === att.employeeId)?.incentiveConfigs?.assisten;
    setExtraJobEnabled(Boolean(att.extraJobEnabled));
    setExtraJobMode(att.extraJobMode || empCfg?.extraJobMode || 'fixed_amount');
    setExtraJobFixedAmount(att.extraJobFixedAmount ?? empCfg?.extraJobFixedRate ?? 50000);
    setExtraJobPerItemRate(att.extraJobPerItemRate ?? empCfg?.extraJobPerItemRate ?? 150);
    setExtraJobItemCount(att.extraJobItemCount ?? 0);
    setExtraJobManualAmount(att.extraJobManualAmount ?? empCfg?.extraJobOwnerAmount ?? 0);
    setExtraJobNote(att.extraJobNote || '');
    setCustomFields(att.customFields || {});
    setInputStep(1);
    setViewMode('input');
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setDate(getTodayString());
    setNotes('');
    setTrainingTrainees([{ name: '', hours: 4 }]);
    setTrainingTrainerId(currentEmp?.roles.includes('training') ? currentEmp.trainingTrainerId || '' : '');
    setTrainingTrainerName(currentEmp?.roles.includes('training') ? currentEmp.trainingTrainerName || '' : '');
    if (currentEmp?.roles.includes('assisten')) {
      syncAssistenExtraJobDefaults(currentEmp);
    } else {
      setExtraJobEnabled(false);
      setExtraJobNote('');
    }
    setCustomFields({});
    setInputStep(1);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmp = currentEmp || (isFieldVisible(kehadiranLayout, 'employee') ? undefined : employees[0]);
    if (!targetEmp) {
      onNotify('Pilih pegawai terlebih dahulu!', 'error');
      return;
    }

    const customFieldError = validateRequiredCustomFields(kehadiranLayout, customFields);
    if (customFieldError) {
      onNotify(customFieldError, 'error');
      return;
    }
    const sanitizedCustom = sanitizeCustomFieldValues(kehadiranLayout, customFields);

    const isTraining = selectedRolesList.includes('training');
    const cleanTrainees = trainingTrainees
      .map(t => ({ name: t.name.trim(), hours: Math.max(0.5, t.hours || hoursWorked || 1) }))
      .filter(t => t.name !== '');

    if (isTraining && cleanTrainees.length === 0) {
      onNotify('Minimal satu nama calon pegawai yang ditraining wajib diisi!', 'error');
      return;
    }
    if (isTraining && !trainingTrainerName.trim()) {
      onNotify('Atas nama trainer yang melatih wajib diisi!', 'error');
      return;
    }

    const finalRoleStr = selectedRolesList.length > 0 ? selectedRolesList.join(',') : selectedRole;
    const baseTimestamp = Date.now();
    const editingOrig = editingId ? attendanceList.find(a => a.id === editingId) : undefined;

    const isAssistenExtraJob = isOwnerUser && selectedRolesList.includes('assisten') && extraJobEnabled;
    const extraJobFields: Partial<AttendanceRecord> = isOwnerUser
      ? isAssistenExtraJob
        ? {
            extraJobEnabled: true,
            extraJobMode,
            ...(extraJobMode === 'fixed_amount' ? { extraJobFixedAmount: Number(extraJobFixedAmount) || 0 } : {}),
            ...(extraJobMode === 'per_item_count'
              ? {
                  extraJobPerItemRate: Number(extraJobPerItemRate) || 0,
                  extraJobItemCount: Number(extraJobItemCount) || 0,
                }
              : {}),
            ...(extraJobMode === 'owner_custom' ? { extraJobManualAmount: Number(extraJobManualAmount) || 0 } : {}),
            ...(extraJobNote.trim() ? { extraJobNote: extraJobNote.trim() } : {}),
          }
        : { extraJobEnabled: false }
      : editingOrig
        ? {
            extraJobEnabled: Boolean(editingOrig.extraJobEnabled),
            ...(editingOrig.extraJobMode ? { extraJobMode: editingOrig.extraJobMode } : {}),
            ...(editingOrig.extraJobFixedAmount !== undefined ? { extraJobFixedAmount: editingOrig.extraJobFixedAmount } : {}),
            ...(editingOrig.extraJobPerItemRate !== undefined ? { extraJobPerItemRate: editingOrig.extraJobPerItemRate } : {}),
            ...(editingOrig.extraJobItemCount !== undefined ? { extraJobItemCount: editingOrig.extraJobItemCount } : {}),
            ...(editingOrig.extraJobManualAmount !== undefined ? { extraJobManualAmount: editingOrig.extraJobManualAmount } : {}),
            ...(editingOrig.extraJobNote ? { extraJobNote: editingOrig.extraJobNote } : {}),
          }
        : { extraJobEnabled: false };

    const resolvedComp = StorageService.resolveCompensationForRoles(
      currentUser.storeId,
      selectedRolesList,
      targetEmp
    );

    const rawRecordsToSave: AttendanceRecord[] = isTraining
      ? cleanTrainees.map((trainee, idx) => ({
          id:
            editingId && idx === 0
              ? editingId
              : `att-${baseTimestamp}${cleanTrainees.length > 1 ? `-${idx}` : ''}`,
          storeId: currentUser.storeId,
          date,
          employeeId: targetEmp.id,
          employeeName: targetEmp.name,
          role: finalRoleStr,
          rolesExecuted: selectedRolesList,
          salaryType: resolvedComp.salaryType,
          salaryRate: resolvedComp.salaryRate,
          ...(resolvedComp.appliedRole ? { appliedSalaryRole: resolvedComp.appliedRole } : {}),
          hoursWorked:
            resolvedComp.salaryType === 'hourly'
              ? cleanTrainees.length > 1
                ? trainee.hours
                : Math.max(0.5, hoursWorked || 1)
              : 1,
          notes,
          recordedById: editingOrig?.recordedById || currentUser.id,
          recordedBy: editingOrig?.recordedBy || currentUser.name,
          trainingTraineeName: trainee.name,
          trainingTrainerName: trainingTrainerName.trim(),
          ...(trainingTrainerId ? { trainingTrainerId } : {}),
          ...extraJobFields,
          ...(sanitizedCustom ? { customFields: sanitizedCustom } : {}),
          createdAt:
            editingId && idx === 0 && editingOrig
              ? editingOrig.createdAt
              : new Date(baseTimestamp + idx).toISOString(),
        }))
      : [
          {
            id: editingId || 'att-' + baseTimestamp,
            storeId: currentUser.storeId,
            date,
            employeeId: targetEmp.id,
            employeeName: targetEmp.name,
            role: finalRoleStr,
            rolesExecuted: selectedRolesList,
            salaryType: resolvedComp.salaryType,
            salaryRate: resolvedComp.salaryRate,
            ...(resolvedComp.appliedRole ? { appliedSalaryRole: resolvedComp.appliedRole } : {}),
            hoursWorked: resolvedComp.salaryType === 'hourly' ? (hoursWorked || 0) : 1,
            notes,
            recordedById: editingOrig?.recordedById || currentUser.id,
            recordedBy: editingOrig?.recordedBy || currentUser.name,
            ...extraJobFields,
            ...(sanitizedCustom ? { customFields: sanitizedCustom } : {}),
            createdAt: editingId && editingOrig ? editingOrig.createdAt : new Date().toISOString(),
          },
        ];

    let anyNeedsVerification = false;
    let verificationNoticeReason = '';
    const recordsToSave: AttendanceRecord[] = rawRecordsToSave.map((rec) => {
      const evaluated = evaluateAttendanceVerificationForSave({
        record: rec,
        isOwnerActor: isOwnerUser,
        actorName: currentUser.name || currentUser.username || 'Owner',
        allAttendance: attendanceList,
        steamSortirLogs,
        employees,
      });
      if (evaluated.requiresOwnerVerification) {
        anyNeedsVerification = true;
        verificationNoticeReason = evaluated.overlap.reason;
      }
      return evaluated.record;
    });

    const summaryNames = isTraining ? cleanTrainees.map(t => t.name).join(', ') : targetEmp.name;

    const executeSave = () => {
      setConfirmModal(prev => ({ ...prev, isOpen: false }));
      try {
        if (editingId) {
          StorageService.updateAttendance(recordsToSave[0]);
          for (let i = 1; i < recordsToSave.length; i++) {
            StorageService.addAttendance(recordsToSave[i]);
          }
          onNotify(
            anyNeedsVerification
              ? 'Perubahan disimpan & menunggu verifikasi Owner (overlap Assisten dengan Steam/Pengukuran).'
              : 'Perubahan data kehadiran berhasil disimpan!',
            anyNeedsVerification ? 'info' : 'success'
          );
        } else {
          recordsToSave.forEach(rec => StorageService.addAttendance(rec));
          onNotify(
            anyNeedsVerification
              ? 'Kehadiran dicatat & menunggu verifikasi Owner karena bersamaan dengan aktivitas Steam/Pengukuran.'
              : recordsToSave.length > 1
                ? `${recordsToSave.length} presensi calon pegawai berhasil dicatat!`
                : 'Presensi kehadiran berhasil dicatat!',
            anyNeedsVerification ? 'info' : 'success'
          );
        }

        loadData();
        handleCancelEdit();
        setViewMode('output');
      } catch (err: any) {
        console.error('Error saving attendance:', err);
        onNotify('Gagal menyimpan presensi kehadiran: ' + (err?.message || 'Terjadi kesalahan sistem.'), 'error');
      }
    };

    const baseConfirmMsg = editingId
      ? `Apakah Anda yakin ingin menyimpan perubahan presensi untuk ${isTraining ? summaryNames : targetEmp.name}?`
      : isTraining && cleanTrainees.length > 1
        ? `Catat presensi untuk ${cleanTrainees.length} calon pegawai (${summaryNames}) pada tanggal ${date}? Masing-masing akan terhitung sesuai nama calon pegawai di slip gaji.`
        : `Apakah Anda yakin ingin mencatat presensi untuk ${isTraining ? `${summaryNames} (via ${targetEmp.name})` : targetEmp.name} pada tanggal ${date}?`;

    setConfirmModal({
      isOpen: true,
      title: editingId ? 'Konfirmasi Simpan Perubahan Presensi' : 'Konfirmasi Simpan Presensi',
      message: anyNeedsVerification
        ? `${baseConfirmMsg}\n\nCatatan: ${verificationNoticeReason}`
        : baseConfirmMsg,
      type: editingId ? 'edit' : 'create',
      confirmText: editingId ? 'Ya, Simpan Perubahan' : 'Ya, Catat Presensi',
      onConfirm: executeSave,
    });
  };

  const handleDelete = (id: string, empName?: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Konfirmasi Hapus Presensi',
      message: `Apakah Anda yakin ingin menghapus data presensi ${empName ? `"${empName}"` : 'ini'}?`,
      type: 'delete',
      confirmText: 'Ya, Hapus Data',
      onConfirm: () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
        StorageService.deleteAttendance(id);
        loadData();
        onNotify('Data kehadiran berhasil dihapus.', 'info');
        if (editingId === id) {
          handleCancelEdit();
        }
      },
    });
  };

  // Filter & sort list by date desc
  const filteredList = attendanceList
    .filter(a => {
      // Role filter
      if (roleFilter !== 'all') {
        const lowerRole = (a.role || '').toLowerCase();
        if (!lowerRole.includes(roleFilter.toLowerCase())) return false;
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        if (
          !a.employeeName.toLowerCase().includes(q) &&
          !(a.notes || '').toLowerCase().includes(q) &&
          !(a.trainingTraineeName || '').toLowerCase().includes(q) &&
          !(a.trainingTrainerName || '').toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      if (periodFilter === 'today') return a.date === getTodayString();
      if (periodFilter === 'specific') return a.date === specificDate;
      if (periodFilter === 'range') return a.date >= startDate && a.date <= endDate;
      if (periodFilter === 'weekly') {
        const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
        return a.date >= weekAgo && a.date <= getTodayString();
      }
      if (periodFilter === 'monthly') return a.date.startsWith(getTodayString().slice(0, 7));

      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const todayCount = attendanceList.filter(a => a.date === getTodayString()).length;

  // ================= 1. MENU HUB STATE (2 Pilihan Grid) =================
  return (
    <>
      {viewMode === 'menu' && (
        <div className="max-w-7xl mx-auto px-4 py-5 space-y-4 text-white font-sans">
          {/* Header Bar */}
          <div className="spatial-card relative overflow-hidden flex items-center justify-between p-3.5 rounded-2xl bg-[#161823] border border-white/10 shadow-lg">
            <NeonCorners variant="side-left" color="cyan" size="sm" />
            <div className="flex items-center gap-3 relative z-10">
              <div className="w-8 h-8 rounded-xl bg-[#25F4EE]/10 border border-[#25F4EE]/30 flex items-center justify-center text-[#25F4EE] shrink-0">
                <CalendarCheck className="w-4 h-4" />
              </div>
              <span className="text-sm font-black text-white">Presensi &amp; Kehadiran</span>
            </div>

            <div className="text-right text-xs text-zinc-400 relative z-10">
              Shift Hari Ini: <strong className="text-[#25F4EE]">{todayCount} Pegawai</strong>
            </div>
          </div>

          {/* Ringkasan Ringkas */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="p-3 rounded-xl bg-[#161823] border border-white/10">
              <div className="text-[10px] text-zinc-400 font-semibold">Total Presensi Tercatat</div>
              <div className="text-sm sm:text-base font-black text-white">{attendanceList.length} shift</div>
            </div>
            <div className="p-3 rounded-xl bg-[#161823] border border-white/10">
              <div className="text-[10px] text-zinc-400 font-semibold">Presensi Hari Ini</div>
              <div className="text-sm sm:text-base font-black text-[#25F4EE]">{todayCount} shift</div>
            </div>
            <div className="p-3 rounded-xl bg-[#161823] border border-white/10 col-span-2 sm:col-span-1">
              <div className="text-[10px] text-zinc-400 font-semibold">Total Anggota Tim</div>
              <div className="text-sm sm:text-base font-black text-amber-300">{employees.length} orang</div>
            </div>
          </div>

          {/* Grid Kecil 2 Kesamping: Input vs Output */}
          <div className="space-y-2">
            <div className="text-xs font-bold text-zinc-400 px-1 uppercase tracking-wider">
              Pilih Aksi:
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
              {/* Card 1: Form Input Presensi */}
              <div
                id="menu-card-input-kehadiran"
                onClick={() => {
                  handleCancelEdit();
                  setInputStep(1);
                  setViewMode('input');
                }}
                className="spatial-card relative overflow-hidden group p-3.5 sm:p-4 rounded-2xl bg-[#161823] hover:bg-[#1c1f2e] border border-white/10 hover:border-[#25F4EE]/60 hover:shadow-[0_0_20px_rgba(37,244,238,0.22)] transition cursor-pointer flex items-center justify-between gap-2.5 shadow-md active:scale-98"
              >
                <NeonCorners variant="side-left" color="cyan" size="sm" />
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 relative z-10">
                  <div className="w-10 h-10 rounded-xl bg-[#0b0c10] border border-[#25F4EE]/30 flex items-center justify-center text-[#25F4EE] shrink-0 group-hover:scale-105 transition-transform">
                    <PlusCircle className="w-5 h-5" />
                  </div>
                  <h3 className="text-xs sm:text-sm font-black text-white group-hover:text-[#25F4EE] transition-colors leading-tight truncate">
                    Form Presensi Kehadiran
                  </h3>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-[#25F4EE] group-hover:translate-x-0.5 transition-all shrink-0 relative z-10" />
              </div>

              {/* Card 2: Laporan & Riwayat */}
              <div
                id="menu-card-output-kehadiran"
                onClick={() => setViewMode('output')}
                className="spatial-card relative overflow-hidden group p-3.5 sm:p-4 rounded-2xl bg-[#161823] hover:bg-[#1c1f2e] border border-white/10 hover:border-[#FE2C55]/60 hover:shadow-[0_0_20px_rgba(254,44,85,0.22)] transition cursor-pointer flex items-center justify-between gap-2.5 shadow-md active:scale-98"
              >
                <NeonCorners variant="side-left" color="magenta" size="sm" />
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 relative z-10">
                  <div className="w-10 h-10 rounded-xl bg-[#0b0c10] border border-[#FE2C55]/30 flex items-center justify-center text-[#FE2C55] shrink-0 group-hover:scale-105 transition-transform">
                    <ClipboardList className="w-5 h-5" />
                  </div>
                  <h3 className="text-xs sm:text-sm font-black text-white group-hover:text-[#FE2C55] transition-colors leading-tight truncate">
                    Riwayat Presensi Tim
                  </h3>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-[#FE2C55] group-hover:translate-x-0.5 transition-all shrink-0 relative z-10" />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================= 2. INPUT FORM STATE (Wizard 2 Tahap, Tanpa Tab) ================= */}
      {viewMode === 'input' && (
        <div className="max-w-3xl mx-auto px-3 sm:px-4 py-3 sm:py-4 space-y-3.5 sm:space-y-4 text-white font-sans">
          {/* Compact Form Header */}
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              id="btn-back-menu-kehadiran"
              type="button"
              onClick={() => {
                handleCancelEdit();
                setViewMode('menu');
              }}
              className="text-xs text-zinc-400 hover:text-[#FE2C55] transition flex items-center gap-1.5 font-bold cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Batal / Kembali ke Menu</span>
            </button>

            <div className="flex items-center gap-2">
              <EditLayoutButton
                isOwner={currentUser.isOwner}
                onClick={() => setIsLayoutEditorOpen(true)}
                theme="dark"
              />
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[#25F4EE]/10 text-[#25F4EE] border border-[#25F4EE]/20">
                Tahap {inputStep} dari 2
              </span>
            </div>
          </div>

          {/* Stepper Header Pills */}
          <div className="grid grid-cols-2 gap-2 bg-[#161823] p-2.5 rounded-2xl border border-white/10 text-xs">
            <button
              type="button"
              onClick={() => setInputStep(1)}
              className={`p-2 rounded-xl text-center font-bold transition flex items-center justify-center gap-2 ${
                inputStep === 1
                  ? 'bg-[#25F4EE]/10 border border-[#25F4EE] text-[#25F4EE]'
                  : 'bg-[#0b0c10] border border-white/5 text-zinc-400'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px]">1</span>
              <span className="hidden sm:inline">Tanggal &amp; Pegawai</span>
              <span className="sm:hidden">Pegawai</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!isFieldVisible(kehadiranLayout, 'employee') || currentEmp) setInputStep(2);
              }}
              className={`p-2 rounded-xl text-center font-bold transition flex items-center justify-center gap-2 ${
                inputStep === 2
                  ? 'bg-[#25F4EE]/10 border border-[#25F4EE] text-[#25F4EE]'
                  : 'bg-[#0b0c10] border border-white/5 text-zinc-400'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white/10 flex items-center justify-center text-[10px]">2</span>
              <span className="hidden sm:inline">Role &amp; Jam Shift</span>
              <span className="sm:hidden">Jam Shift</span>
            </button>
          </div>

          {/* Form Container */}
          <form onSubmit={handleSubmit} className="spatial-card relative overflow-hidden bg-[#161823] p-5 sm:p-6 rounded-3xl border border-white/15 shadow-2xl space-y-5">
            <NeonCorners variant="side-left" color="cyan" size="md" />
            <NeonCorners variant="side-right" color="magenta" size="sm" />
            <div className="relative z-10 space-y-5">
            {/* TAHAP 1: Tanggal & Pegawai */}
            {inputStep === 1 && (
              <div className="space-y-4">
                <div className="border-b border-white/10 pb-2">
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <CalendarCheck className="w-4 h-4 text-[#25F4EE]" />
                    <span>Tahap 1: Pilih Tanggal &amp; Anggota Tim</span>
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">Tentukan tanggal shift dan pegawai yang bertugas.</p>
                </div>

                {isFieldVisible(kehadiranLayout, 'date') && (
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Tanggal Presensi <span className="text-[#FE2C55]">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={e => setDate(e.target.value)}
                    className="w-full sm:w-1/2 px-3 py-2.5 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white font-semibold focus:border-[#25F4EE]"
                  />
                </div>
                )}

                {isFieldVisible(kehadiranLayout, 'employee') && (
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-[#25F4EE]" />
                      <span>Pilih Kartu Pegawai Bertugas <span className="text-[#FE2C55]">*</span></span>
                    </label>
                    <span className="text-[11px] text-zinc-400">
                      {selectedEmpId ? '✓ Pegawai Terpilih' : 'Pilih kartu di bawah'}
                    </span>
                  </div>

                  {/* Grid Card Kecil Nama Pegawai: 2 ke samping, sisanya ke bawah */}
                  <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                    {employees.map(emp => {
                      const isSelected = selectedEmpId === emp.id;
                      return (
                        <FuturisticEmployeeCard
                          key={emp.id}
                          id={`card-kehadiran-emp-${emp.id}`}
                          name={emp.name}
                          username={emp.username}
                          roleLabel={emp.roles.map(r => roleLabels[r] || r).join(', ')}
                          isSelected={isSelected}
                          color="cyan"
                          variant="selectable"
                          onClick={() => handleEmpChange(emp.id)}
                        />
                      );
                    })}
                  </div>
                </div>
                )}

                {currentEmp && (
                  <div className="p-3 rounded-xl bg-[#0b0c10] border border-white/5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="text-zinc-400">Skema Gaji: </span>
                      <strong className="text-[#25F4EE]">
                        {currentEmp.useCustomSalaryOverride
                          ? `Khusus (${formatRupiah(currentEmp.salaryRate)}/${currentEmp.salaryType === 'hourly' ? 'Jam' : 'Hari'})`
                          : 'Fleksibel sesuai Role Kehadiran'}
                      </strong>
                    </div>
                    <div className="text-zinc-400">
                      Peran Terdaftar: <strong className="text-white">{currentEmp.roles.map(r => roleLabels[r] || r).join(', ')}</strong>
                    </div>
                  </div>
                )}

                <div className="pt-3 flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      if (isFieldVisible(kehadiranLayout, 'employee') && !currentEmp) {
                        onNotify('Pilih pegawai terlebih dahulu!', 'error');
                        return;
                      }
                      setInputStep(2);
                    }}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-[#25F4EE] text-black font-extrabold text-xs shadow-md shadow-[#25F4EE]/20 hover:bg-[#25F4EE]/90 transition cursor-pointer"
                  >
                    <span>Tahap Selanjutnya: Role &amp; Jam Kerja</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* TAHAP 2: Role Penugasan & Jam Shift */}
            {inputStep === 2 && (
              <div className="space-y-4">
                <div className="border-b border-white/10 pb-2">
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#25F4EE]" />
                    <span>Tahap 2: Role Penugasan &amp; Jam Shift</span>
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">Pilih peran yang dijalankan hari ini dan durasi jam kerja.</p>
                </div>

                {currentEmp && isFieldVisible(kehadiranLayout, 'roles') && (
                  <div className="p-3.5 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                        <Layers className="w-4 h-4 text-[#25F4EE]" />
                        <span>Role yang Dijalankan Hari Ini:</span>
                      </label>
                      {currentEmp.roles.length > 1 && (
                        <span className="text-[10px] font-bold text-purple-300 bg-purple-500/20 px-2 py-0.5 rounded-md border border-purple-500/30">
                          ✨ Rangkap Role ({currentEmp.roles.length})
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {Array.from(
                        new Set<UserRole>([
                          'host',
                          'admin_toko',
                          'sortir',
                          'steam',
                          'bongkar_ball',
                          'assisten',
                          'training',
                          ...(currentEmp.roles || []),
                        ])
                      ).map(roleKey => {
                        const isRegistered = currentEmp.roles.includes(roleKey);
                        const isChecked = selectedRolesList.includes(roleKey);
                        const roleComp = StorageService.resolveCompensationForRoles(
                          currentUser.storeId,
                          [roleKey],
                          currentEmp
                        );
                        return (
                          <label
                            key={roleKey}
                            className={`flex items-start gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition ${
                              isChecked
                                ? 'bg-[#25F4EE]/10 border-[#25F4EE] text-white font-bold'
                                : 'bg-[#161823] border-white/5 text-zinc-400 hover:text-white'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleRoleCheckbox(roleKey)}
                              className="rounded accent-[#25F4EE] cursor-pointer mt-0.5"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="truncate">{roleLabels[roleKey] || roleKey}</span>
                                {isRegistered && <span className="text-[9px] text-[#25F4EE] shrink-0">★</span>}
                              </div>
                              <div className={`text-[10px] font-semibold mt-0.5 ${isChecked ? 'text-emerald-300' : 'text-zinc-500'}`}>
                                {formatRupiah(roleComp.salaryRate)} / {roleComp.salaryType === 'hourly' ? 'Jam' : 'Hari'}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    {resolvedAttComp && (
                      <div className="p-2.5 rounded-xl bg-[#161823] border border-emerald-500/30 flex flex-col gap-1 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-zinc-300">
                            Tarif Gaji Kehadiran Ini
                            {resolvedAttComp.appliedRole ? ` (${roleLabels[resolvedAttComp.appliedRole] || resolvedAttComp.appliedRole})` : ''}:{' '}
                            <strong className="text-emerald-400">
                              {formatRupiah(resolvedAttComp.salaryRate)} / {resolvedAttComp.salaryType === 'hourly' ? 'Jam' : 'Hari'}
                            </strong>
                          </span>
                          <span className="text-[#25F4EE] font-black">
                            Estimasi Pokok:{' '}
                            {formatRupiah(
                              resolvedAttComp.salaryType === 'hourly'
                                ? Math.round((hoursWorked || 0) * resolvedAttComp.salaryRate)
                                : resolvedAttComp.salaryRate
                            )}
                          </span>
                        </div>
                        {selectedRolesList.length > 1 && (
                          <div className="text-[10px] text-amber-300/90">
                            &gt;1 role dicentang dalam 1 shift memakai tarif tertinggi. Jika ganti role di jam berbeda (misal Host lalu Admin), input sebagai 2 shift terpisah.
                          </div>
                        )}
                      </div>
                    )}

                    {selectedRolesList.includes('training') && (
                      <div className="mt-3 p-3.5 rounded-2xl bg-orange-500/10 border border-orange-500/30 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="text-xs font-black text-orange-300 flex items-center gap-1.5">
                            <span>🎓 Data Sesi Training (1 Akun Bisa Banyak Calon)</span>
                          </div>
                          {trainingTrainees.length > 1 && (
                            <span className="text-[10px] font-bold text-orange-300 bg-orange-500/20 px-2 py-0.5 rounded-md border border-orange-500/30">
                              {trainingTrainees.length} Calon Pegawai
                            </span>
                          )}
                        </div>

                        {currentEmp.trainingTraineeNames && currentEmp.trainingTraineeNames.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[10px] text-zinc-400">Pilih cepat:</span>
                            {currentEmp.trainingTraineeNames.map(savedName => (
                              <button
                                key={savedName}
                                type="button"
                                onClick={() => handleQuickPickTrainee(savedName)}
                                className="px-2 py-1 rounded-lg bg-[#0b0c10] border border-orange-500/30 hover:border-orange-400 text-[10.5px] font-bold text-orange-300 cursor-pointer transition"
                              >
                                + {savedName}
                              </button>
                            ))}
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                          <div className="space-y-2">
                            <label className="block text-[11px] font-bold text-zinc-300">
                              Nama Calon Pegawai yang Ditraining <span className="text-[#FE2C55]">*</span>
                            </label>
                            <div className="space-y-2">
                              {trainingTrainees.map((entry, idx) => (
                                <div key={idx} className="flex items-center gap-2">
                                  <input
                                    type="text"
                                    required={idx === 0}
                                    value={entry.name}
                                    onChange={e => handleUpdateTraineeRow(idx, { name: e.target.value })}
                                    placeholder={`Calon pegawai ke-${idx + 1} (misal: Rina)`}
                                    className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/15 text-white focus:border-orange-400"
                                  />
                                  {trainingTrainees.length > 1 && resolvedAttComp?.salaryType === 'hourly' && (
                                    <div className="flex items-center gap-1 shrink-0">
                                      <input
                                        type="number"
                                        step="0.5"
                                        min="0.5"
                                        max="24"
                                        value={entry.hours}
                                        onChange={e =>
                                          handleUpdateTraineeRow(idx, {
                                            hours: parseFloat(e.target.value) || 0,
                                          })
                                        }
                                        className="w-14 px-2 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/15 text-white font-semibold text-center focus:border-orange-400"
                                      />
                                      <span className="text-[10px] text-zinc-400">jam</span>
                                    </div>
                                  )}
                                  {trainingTrainees.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveTraineeRow(idx)}
                                      className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 cursor-pointer shrink-0"
                                      title="Hapus calon pegawai"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              ))}
                            </div>

                            {/* Tombol + tepat di bawah Nama Calon Pegawai */}
                            <button
                              type="button"
                              onClick={handleAddTraineeRow}
                              className="w-full py-2 px-3 rounded-xl border border-dashed border-orange-400/60 bg-orange-500/10 hover:bg-orange-500/20 text-orange-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                            >
                              <Plus className="w-4 h-4" />
                              <span>Tambah Nama Calon Pegawai</span>
                            </button>
                          </div>

                          <div>
                            <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                              Atas Nama Siapa yang Trainingnya (Trainer / Pendamping) <span className="text-[#FE2C55]">*</span>
                            </label>
                            <div className="space-y-1.5">
                              <select
                                value={
                                  trainingTrainerId
                                    ? trainingTrainerId
                                    : trainingTrainerName === currentUser.name
                                      ? '__owner__'
                                      : trainingTrainerName
                                        ? '__manual__'
                                        : ''
                                }
                                onChange={e => {
                                  const v = e.target.value;
                                  if (v === '__owner__') {
                                    setTrainingTrainerId(currentUser.id);
                                    setTrainingTrainerName(currentUser.name);
                                  } else if (v === '__manual__') {
                                    setTrainingTrainerId('');
                                    setTrainingTrainerName('');
                                  } else if (v === '') {
                                    setTrainingTrainerId('');
                                    setTrainingTrainerName('');
                                  } else {
                                    const foundTrainer = employees.find(em => em.id === v);
                                    setTrainingTrainerId(v);
                                    setTrainingTrainerName(foundTrainer?.name || '');
                                  }
                                }}
                                className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/15 text-white focus:border-orange-400"
                              >
                                <option value="">-- Pilih Trainer / Ketik Manual --</option>
                                <option value="__owner__">{currentUser.name} (Owner / Akun Aktif)</option>
                                {employees
                                  .filter(em => em.id !== currentEmp?.id && em.name !== currentUser.name)
                                  .map(em => (
                                    <option key={em.id} value={em.id}>
                                      {em.name} ({em.roles.map(r => roleLabels[r] || r).join(', ')})
                                    </option>
                                  ))}
                                <option value="__manual__">Ketik Nama Manual...</option>
                              </select>
                              <input
                                type="text"
                                required
                                value={trainingTrainerName}
                                onChange={e => {
                                  setTrainingTrainerId('');
                                  setTrainingTrainerName(e.target.value);
                                }}
                                placeholder="Nama trainer / penanggung jawab training"
                                className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/15 text-white focus:border-orange-400"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {isOwnerUser && selectedRolesList.includes('assisten') && (
                      <div className="mt-3 p-3.5 rounded-2xl bg-sky-500/10 border border-sky-500/30 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-2 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={extraJobEnabled}
                              onChange={e => setExtraJobEnabled(e.target.checked)}
                              className="w-4 h-4 rounded accent-sky-400"
                            />
                            <span className="text-xs font-black text-sky-300">
                              💼 Aktifkan Extra Job (Role Assisten)
                            </span>
                          </label>
                          {extraJobEnabled && (
                            <span className="text-[10px] font-bold text-sky-200 bg-sky-500/20 px-2 py-0.5 rounded-md border border-sky-400/30">
                              {extraJobMode === 'fixed_amount'
                                ? formatRupiah(extraJobFixedAmount)
                                : extraJobMode === 'per_item_count'
                                  ? `${extraJobItemCount > 0 ? formatRupiah(extraJobItemCount * extraJobPerItemRate) : `${formatRupiah(extraJobPerItemRate)}/pcs`}`
                                  : formatRupiah(extraJobManualAmount)}
                            </span>
                          )}
                        </div>

                        {extraJobEnabled && (
                          <div className="space-y-3">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              {([
                                { value: 'fixed_amount', label: 'Nominal Tetap' },
                                { value: 'per_item_count', label: 'Berdasarkan Isi Barang' },
                                { value: 'owner_custom', label: 'Ketik Nominal Owner' },
                              ] as { value: AssistenExtraJobMode; label: string }[]).map(opt => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => setExtraJobMode(opt.value)}
                                  className={`px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                                    extraJobMode === opt.value
                                      ? 'bg-sky-500/20 border-sky-400 text-white'
                                      : 'bg-[#0b0c10] border-white/10 text-zinc-400 hover:border-white/25'
                                  }`}
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>

                            {extraJobMode === 'fixed_amount' && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                                    Nominal Tetap Extra Job (Rp)
                                  </label>
                                  <CommaNumberInput
                                    value={extraJobFixedAmount}
                                    onChange={setExtraJobFixedAmount}
                                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-sky-500/30 text-white font-bold"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                                    Catatan Extra Job (Opsional)
                                  </label>
                                  <input
                                    type="text"
                                    value={extraJobNote}
                                    onChange={e => setExtraJobNote(e.target.value)}
                                    placeholder="Misal: Bantu bongkar & beres stok"
                                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/15 text-white"
                                  />
                                </div>
                              </div>
                            )}

                            {extraJobMode === 'per_item_count' && (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                                    Tarif per Pcs Isi Barang (Rp)
                                  </label>
                                  <CommaNumberInput
                                    value={extraJobPerItemRate}
                                    onChange={setExtraJobPerItemRate}
                                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-sky-500/30 text-white font-bold"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                                    Jumlah Isi Barang (Pcs)
                                  </label>
                                  <input
                                    type="number"
                                    min="0"
                                    value={extraJobItemCount}
                                    onChange={e => setExtraJobItemCount(Number(e.target.value) || 0)}
                                    placeholder="0 = ikut data sortir/steam"
                                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/15 text-white font-bold"
                                  />
                                  <p className="text-[10px] text-zinc-400 mt-0.5">
                                    Isi 0 jika mengikuti isi barang di menu Sortir/Steam tanggal ini.
                                  </p>
                                </div>
                                <div>
                                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                                    Catatan Extra Job (Opsional)
                                  </label>
                                  <input
                                    type="text"
                                    value={extraJobNote}
                                    onChange={e => setExtraJobNote(e.target.value)}
                                    placeholder="Misal: Hitung isi barang ball"
                                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/15 text-white"
                                  />
                                </div>
                              </div>
                            )}

                            {extraJobMode === 'owner_custom' && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                                    Nominal Ditentukan Owner (Rp)
                                  </label>
                                  <CommaNumberInput
                                    value={extraJobManualAmount}
                                    onChange={setExtraJobManualAmount}
                                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-sky-500/30 text-white font-bold"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                                    Keterangan Extra Job (Opsional)
                                  </label>
                                  <input
                                    type="text"
                                    value={extraJobNote}
                                    onChange={e => setExtraJobNote(e.target.value)}
                                    placeholder="Misal: Tambahan lembur khusus"
                                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/15 text-white"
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

                {(isFieldVisible(kehadiranLayout, 'hoursWorked') || isFieldVisible(kehadiranLayout, 'notes')) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {isFieldVisible(kehadiranLayout, 'hoursWorked') && (
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1">
                      {resolvedAttComp?.salaryType === 'daily'
                        ? 'Hitungan Shift (Harian)'
                        : selectedRolesList.includes('training') && trainingTrainees.length > 1
                          ? 'Durasi Default (Jam / Calon)'
                          : 'Durasi Kerja (Jam)'}
                    </label>
                    {resolvedAttComp?.salaryType === 'daily' ? (
                      <div className="w-full px-3 py-2.5 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-[#25F4EE] font-bold">
                        1 Shift Harian ({formatRupiah(resolvedAttComp.salaryRate)})
                      </div>
                    ) : (
                      <div className="relative">
                        <input
                          type="number"
                          step="0.5"
                          min="0.5"
                          max="24"
                          value={hoursWorked}
                          onChange={e => {
                            const nextHrs = parseFloat(e.target.value) || 0;
                            setHoursWorked(nextHrs);
                            if (trainingTrainees.length === 1) {
                              setTrainingTrainees([{ ...trainingTrainees[0], hours: nextHrs }]);
                            }
                          }}
                          className="w-full px-3 py-2.5 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white font-semibold focus:border-[#25F4EE]"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-500">jam</span>
                      </div>
                    )}
                  </div>
                  )}

                  {isFieldVisible(kehadiranLayout, 'notes') && (
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1">
                      Catatan Shift / Pekerjaan (Opsional)
                    </label>
                    <input
                      type="text"
                      value={notes}
                      onChange={e => setNotes(e.target.value)}
                      placeholder="Misal: Live siang 13:00 - 17:00 & sortir"
                      className="w-full px-3 py-2.5 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white focus:border-[#25F4EE]"
                    />
                  </div>
                  )}
                </div>
                )}

                <CustomLayoutFieldsInputs
                  layout={kehadiranLayout}
                  values={customFields}
                  onChange={setCustomFields}
                  theme="dark"
                />

                <div className="pt-3 flex items-center justify-between border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setInputStep(1)}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-zinc-200 transition cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Tahap Sebelumnya</span>
                  </button>

                  <button
                    id="btn-submit-attendance"
                    type="submit"
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-[#FE2C55] text-white text-xs font-black shadow-lg shadow-[#FE2C55]/30 hover:bg-[#FE2C55]/90 transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{editingId ? 'Simpan Perubahan' : 'Simpan Presensi'}</span>
                  </button>
                </div>
              </div>
            )}
            </div>
          </form>
        </div>
      )}

      {/* ================= 3. OUTPUT & LAPORAN STATE (STANDARDIZED SEPERTI CATATAN KAS) ================= */}
      {viewMode === 'output' && (() => {
        const periodLabelMap: Record<string, string> = {
          all: 'Semua Periode',
          today: 'Hari Ini',
          weekly: '7 Hari Terakhir',
          monthly: 'Bulan Ini',
          specific: 'Pilih Tanggal',
          range: 'Rentang Tanggal',
        };

        const totalHours = filteredList.reduce((acc, curr) => acc + (curr.hoursWorked || 0), 0);
        const uniqueEmployees = new Set(filteredList.map(a => a.employeeId || a.employeeName)).size;

        return (
          <div className="w-full min-h-screen bg-[#060b14] text-white">
            <div className="max-w-7xl mx-auto px-2 xs:px-3 sm:px-6 py-3 sm:py-6 space-y-3 sm:space-y-4">
              {/* Header Bar */}
              <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#142239]">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <button
                    id="btn-back-menu-from-output-kehadiran"
                    type="button"
                    onClick={() => setViewMode('menu')}
                    className="p-1.5 sm:p-2 rounded-xl bg-[#0c1527] border border-[#162544] hover:bg-[#142239] text-slate-300 hover:text-white transition cursor-pointer shrink-0"
                    title="Kembali ke Menu Presensi"
                  >
                    <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" />
                  </button>
                  <div className="min-w-0">
                    <h1 className="text-sm xs:text-base sm:text-xl font-black text-white tracking-tight flex items-center gap-1.5 truncate">
                      Riwayat Presensi Pegawai
                    </h1>
                    <p className="text-[9px] xs:text-[10px] sm:text-xs text-slate-400 truncate">
                      Histori absensi kehadiran, shift kerja, dan jam kerja pegawai
                    </p>
                  </div>
                </div>

                <button
                  id="btn-open-form-from-output-kehadiran"
                  type="button"
                  onClick={() => {
                    handleCancelEdit();
                    setInputStep(1);
                    setViewMode('input');
                  }}
                  className="px-3.5 py-1.5 sm:px-5 sm:py-2.5 rounded-full bg-[#00f2fe] hover:bg-[#19e6f1] active:scale-95 text-[#050811] font-extrabold text-[10px] sm:text-xs md:text-sm flex items-center gap-1.5 sm:gap-2 shadow-[0_0_20px_rgba(0,242,254,0.35)] transition cursor-pointer shrink-0"
                >
                  <PlusCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#050811] stroke-[2.5]" />
                  <span>+ Presensi Baru</span>
                </button>
              </div>

              {/* =========================================================================
                  TOP SUMMARY CARDS (SELALU 3 KOLOM SESUAI GAMBAR)
                  ========================================================================= */}
              <div className="bg-[#0a1220] border border-[#142239] rounded-2xl p-1.5 xs:p-2 sm:p-4 shadow-xl">
                <div className="grid grid-cols-3 divide-x divide-[#142239]">
                  {/* 1. Total Shift Hadir */}
                  <div className="flex flex-col justify-center px-0.5 xs:px-1 sm:px-3 min-w-0">
                    <div className="flex items-center gap-1 sm:gap-1.5">
                      <div className="w-3 h-3 xs:w-3.5 xs:h-3.5 sm:w-4.5 sm:h-4.5 rounded-full bg-[#00e676]/10 border border-[#00e676] text-[#00e676] flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-1.5 h-1.5 xs:w-2 xs:h-2 sm:w-2.5 sm:h-2.5 stroke-[2.5]" />
                      </div>
                      <span className="text-[7px] xs:text-[7.5px] sm:text-[10px] md:text-xs font-semibold text-slate-200 whitespace-nowrap truncate">
                        Total Hadir
                      </span>
                    </div>
                    <div className="text-[#00e676] font-black text-[8px] xs:text-[9px] sm:text-sm md:text-lg tracking-tight mt-0.5 whitespace-nowrap tabular-nums truncate">
                      {filteredList.length} Shift
                    </div>
                  </div>

                  {/* 2. Total Jam Kerja */}
                  <div className="flex flex-col justify-center px-0.5 xs:px-1 sm:px-3 min-w-0">
                    <div className="flex items-center gap-1 sm:gap-1.5">
                      <div className="w-3 h-3 xs:w-3.5 xs:h-3.5 sm:w-4.5 sm:h-4.5 rounded-full bg-[#00f2fe]/10 border border-[#00f2fe] text-[#00f2fe] flex items-center justify-center shrink-0">
                        <Clock className="w-1.5 h-1.5 xs:w-2 xs:h-2 sm:w-2.5 sm:h-2.5 stroke-[2.5]" />
                      </div>
                      <span className="text-[7px] xs:text-[7.5px] sm:text-[10px] md:text-xs font-semibold text-slate-200 whitespace-nowrap truncate">
                        Total Jam
                      </span>
                    </div>
                    <div className="text-[#00f2fe] font-black text-[8px] xs:text-[9px] sm:text-sm md:text-lg tracking-tight mt-0.5 whitespace-nowrap tabular-nums truncate">
                      {totalHours} Jam
                    </div>
                  </div>

                  {/* 3. Pegawai Aktif */}
                  <div className="flex flex-col justify-center px-0.5 xs:px-1 sm:px-3 min-w-0">
                    <div className="flex items-center gap-1 sm:gap-1.5">
                      <div className="w-3 h-3 xs:w-3.5 xs:h-3.5 sm:w-4.5 sm:h-4.5 text-[#00d2ff] flex items-center justify-center shrink-0">
                        <Users className="w-2 h-2 xs:w-2.5 xs:h-2.5 sm:w-3.5 sm:h-3.5 stroke-[2.2]" />
                      </div>
                      <span className="text-[7px] xs:text-[7.5px] sm:text-[10px] md:text-xs font-semibold text-slate-200 whitespace-nowrap truncate">
                        Pegawai Aktif
                      </span>
                    </div>
                    <div className="text-[#00d2ff] font-black text-[8px] xs:text-[9px] sm:text-sm md:text-lg tracking-tight mt-0.5 whitespace-nowrap tabular-nums truncate">
                      {uniqueEmployees} Orang
                    </div>
                  </div>
                </div>
              </div>

              {/* Filter Pills */}
              <div className="flex items-center gap-1.5 sm:gap-2.5 overflow-x-auto pb-0.5 scrollbar-none">
                {[
                  { key: 'all', label: 'Semua' },
                  { key: 'host', label: 'Host Live' },
                  { key: 'sortir', label: 'Sortir' },
                  { key: 'steam', label: 'Steam' },
                  { key: 'bongkar_ball', label: 'Bongkar Ball' },
                  { key: 'admin', label: 'Admin Toko' },
                  { key: 'assisten', label: 'Assisten' },
                  { key: 'training', label: 'Training' },
                ].map(f => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setRoleFilter(f.key)}
                    className={`px-3.5 sm:px-5 py-1 sm:py-1.5 rounded-full text-[10px] sm:text-xs font-bold transition cursor-pointer shrink-0 ${
                      roleFilter === f.key
                        ? 'bg-[#00f2fe] text-black shadow-lg shadow-cyan-500/25'
                        : 'bg-[#0c1527] border border-[#162544] text-[#94a3b8] hover:text-white hover:bg-[#122038]'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Second Row: Periode Dropdown & Search Input (Sebaris pas layar) */}
              <div className="flex items-center gap-1.5 sm:gap-2.5">
                {/* Periode Picker Dropdown Pill */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsPeriodDropdownOpen(!isPeriodDropdownOpen)}
                    className="bg-[#0a1322] border border-[#162544] hover:border-cyan-500/40 rounded-xl px-2 sm:px-3 py-1 sm:py-1.5 flex items-center justify-between gap-1.5 sm:gap-2.5 cursor-pointer transition text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <Calendar className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#00e5ff] shrink-0" />
                      <div>
                        <span className="text-[7.5px] sm:text-[8.5px] text-slate-400 font-medium block leading-none">Periode</span>
                        <span className="text-[9px] sm:text-[11px] text-white font-semibold block leading-tight mt-0.5 whitespace-nowrap">
                          {periodLabelMap[periodFilter] || 'Semua Periode'}
                        </span>
                      </div>
                    </div>
                    <ChevronDown className={`w-2.5 h-2.5 text-slate-400 transition-transform ${isPeriodDropdownOpen ? 'rotate-180 text-cyan-400' : ''}`} />
                  </button>

                  {isPeriodDropdownOpen && (
                    <div className="absolute left-0 top-full mt-2 z-50 w-52 sm:w-56 rounded-2xl bg-[#0d1627] border border-[#1b2b48] shadow-2xl p-2 space-y-1 animate-in fade-in zoom-in-95">
                      {[
                        { key: 'all', label: 'Semua Periode' },
                        { key: 'today', label: 'Hari Ini' },
                        { key: 'weekly', label: '7 Hari Terakhir' },
                        { key: 'monthly', label: 'Bulan Ini' },
                        { key: 'specific', label: '📅 Pilih Tanggal' },
                        { key: 'range', label: '📅 Rentang Tanggal' },
                      ].map(opt => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            setPeriodFilter(opt.key as any);
                            setIsPeriodDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer flex items-center justify-between ${
                            periodFilter === opt.key
                              ? 'bg-[#00f2fe]/15 text-[#00f2fe] border border-[#00f2fe]/30'
                              : 'text-slate-300 hover:bg-white/5'
                          }`}
                        >
                          <span>{opt.label}</span>
                          {periodFilter === opt.key && <CheckCircle2 className="w-3.5 h-3.5 text-[#00f2fe]" />}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Specific Date input if selected */}
                {periodFilter === 'specific' && (
                  <input
                    type="date"
                    value={specificDate}
                    onChange={e => setSpecificDate(e.target.value)}
                    className="px-2 py-1 text-xs rounded-xl bg-[#0a1322] border border-[#162544] text-white outline-none focus:border-cyan-400"
                  />
                )}

                {/* Date Range inputs if selected */}
                {periodFilter === 'range' && (
                  <div className="flex items-center gap-1 text-[10px]">
                    <input
                      type="date"
                      value={startDate}
                      onChange={e => setStartDate(e.target.value)}
                      className="px-1.5 py-1 text-[10px] rounded-lg bg-[#0a1322] border border-[#162544] text-white outline-none"
                    />
                    <span className="text-slate-500">-</span>
                    <input
                      type="date"
                      value={endDate}
                      onChange={e => setEndDate(e.target.value)}
                      className="px-1.5 py-1 text-[10px] rounded-lg bg-[#0a1322] border border-[#162544] text-white outline-none"
                    />
                  </div>
                )}

                {/* Search Box */}
                <div className="bg-[#0a1322] border border-[#162544] hover:border-cyan-500/40 rounded-xl px-2 sm:px-3 py-1 sm:py-1.5 flex items-center gap-1.5 flex-1 min-w-0 transition">
                  <Search className="w-3 h-3 text-slate-400 shrink-0" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    placeholder="Cari nama pegawai / shift..."
                    className="w-full bg-transparent text-white placeholder-slate-500 text-[10px] sm:text-xs focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="p-0.5 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Table Container (LEBAR PAS KE LAYAR 100% PERSIS SEPERTI GAMBAR) */}
              <div className="bg-[#09111e]/95 border border-[#14233c] rounded-2xl overflow-hidden shadow-2xl w-full">
                <table className="w-full text-left border-collapse table-fixed">
                  <thead>
                    <tr className="border-b border-[#14233c] text-slate-300 font-semibold text-[6.5px] xs:text-[7.5px] sm:text-[9.5px] md:text-xs bg-[#0a1220]">
                      <th className="py-1.5 sm:py-2.5 px-0.5 xs:px-1 sm:px-2 text-left w-[15%] whitespace-nowrap">Tanggal</th>
                      <th className="py-1.5 sm:py-2.5 px-0.5 xs:px-1 sm:px-2 text-left w-[35%] whitespace-nowrap">Keterangan</th>
                      <th className="py-1.5 sm:py-2.5 px-0.5 xs:px-1 sm:px-2 text-left w-[16.5%] whitespace-nowrap">Jam Shift</th>
                      <th className="py-1.5 sm:py-2.5 px-0.5 xs:px-1 sm:px-2 text-left w-[16.5%] whitespace-nowrap">Tipe Gaji</th>
                      <th className="py-1.5 sm:py-2.5 px-0.5 xs:px-1 sm:px-2 text-right w-[17%] whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#132038]">
                    {filteredList.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500 text-xs">
                          Belum ada catatan presensi pada filter ini.
                        </td>
                      </tr>
                    ) : (
                      filteredList.map(att => {
                        const iconBg = 'bg-[#062c2f] border border-[#0d6e6f] text-[#00f2fe]';
                        const firstChar = (att.employeeName || 'P').charAt(0).toUpperCase();
                        const trainingInfo = formatTrainingSummary(att);
                        const extraJobInfo = formatExtraJobSummary(att);
                        const verification = getAttendanceOwnerVerificationStatus({
                          att,
                          allAttendance: attendanceList,
                          steamSortirLogs,
                          employees,
                        });

                        return (
                          <tr
                            key={att.id}
                            onClick={() => setSelectedDetailAtt(att)}
                            className="border-b border-[#132038] last:border-b-0 hover:bg-[#0e1c36] transition cursor-pointer group"
                            title="Klik untuk melihat detail presensi pegawai"
                          >
                            {/* Tanggal */}
                            <td className="py-1 xs:py-1.5 sm:py-2 px-0.5 xs:px-1 sm:px-2 text-[6.5px] xs:text-[7px] sm:text-[8.5px] md:text-xs font-medium text-slate-300 whitespace-nowrap">
                              <span>{formatScreenshotDate(att.date)}</span>
                            </td>

                            {/* Keterangan: Icon + Employee Name + Role Badge */}
                            <td className="py-1 xs:py-1.5 sm:py-2 px-0.5 xs:px-1 sm:px-2">
                              <div className="flex items-center gap-1 xs:gap-1.5 sm:gap-2 min-w-0">
                                <div className={`w-3 h-3 xs:w-3.5 xs:h-3.5 sm:w-5 sm:h-5 rounded-full flex items-center justify-center shrink-0 shadow-sm font-bold text-[7px] xs:text-[8px] sm:text-xs ${iconBg}`}>
                                  {firstChar}
                                </div>
                                <div className="min-w-0 flex-1">
                                  <span className="text-[7px] xs:text-[7.5px] sm:text-[9.5px] md:text-xs font-bold text-white block leading-tight truncate group-hover:text-cyan-300 transition">
                                    {att.employeeName}
                                  </span>
                                  <span className="inline-block mt-0.5 text-[5.5px] xs:text-[6px] sm:text-[7px] font-semibold px-0.5 xs:px-1 py-[0.5px] rounded border bg-[#0d213b] text-[#38bdf8] border-[#1a4275] leading-none whitespace-nowrap">
                                    {att.role ? att.role.split(',').map(r => roleLabels[r.trim() as UserRole] || r).join(', ') : 'Host Live'}
                                  </span>
                                  {trainingInfo && (
                                    <span className="block mt-0.5 text-[6px] xs:text-[6.5px] sm:text-[8px] text-orange-300 font-semibold truncate">
                                      🎓 {trainingInfo}
                                    </span>
                                  )}
                                  {extraJobInfo && (
                                    <span className="block mt-0.5 text-[6px] xs:text-[6.5px] sm:text-[8px] text-sky-300 font-semibold truncate">
                                      💼 {extraJobInfo}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>

                            {/* Jam Shift */}
                            <td className="py-1 xs:py-1.5 sm:py-2 px-0.5 xs:px-1 sm:px-2 text-left">
                              {(() => {
                                const rowEmp = employees.find(em => em.id === att.employeeId);
                                const comp = StorageService.resolveAttendanceCompensation(currentUser.storeId, att, rowEmp);
                                return (
                                  <span className="text-[#00f2fe] font-bold text-[6.5px] xs:text-[7px] sm:text-[8.5px] md:text-xs whitespace-nowrap tabular-nums block">
                                    {comp.salaryType === 'hourly' ? `${att.hoursWorked} Jam` : '1 Shift'}
                                  </span>
                                );
                              })()}
                            </td>

                            {/* Tipe Gaji */}
                            <td className="py-1 xs:py-1.5 sm:py-2 px-0.5 xs:px-1 sm:px-2 text-left">
                              {(() => {
                                const rowEmp = employees.find(em => em.id === att.employeeId);
                                const comp = StorageService.resolveAttendanceCompensation(currentUser.storeId, att, rowEmp);
                                return (
                                  <div className="min-w-0">
                                    <span className="text-slate-300 text-[6.5px] xs:text-[7px] sm:text-[8.5px] md:text-xs block truncate">
                                      {comp.salaryType === 'hourly' ? 'Per Jam' : 'Harian'}
                                    </span>
                                    <span className="text-emerald-400 text-[5.5px] xs:text-[6px] sm:text-[7.5px] font-bold block truncate">
                                      {formatRupiah(comp.salaryRate)}/{comp.salaryType === 'hourly' ? 'jm' : 'hr'}
                                    </span>
                                  </div>
                                );
                              })()}
                            </td>

                            {/* Status */}
                            <td className="py-1 xs:py-1.5 sm:py-2 px-0.5 xs:px-1 sm:px-2 text-right">
                              {verification.status === 'pending' ? (
                                <span className="text-amber-300 font-extrabold text-[6px] xs:text-[6.5px] sm:text-[8px] md:text-[11px] whitespace-nowrap block">
                                  Verifikasi
                                </span>
                              ) : verification.status === 'rejected' ? (
                                <span className="text-rose-400 font-extrabold text-[6px] xs:text-[6.5px] sm:text-[8px] md:text-[11px] whitespace-nowrap block">
                                  Ditolak
                                </span>
                              ) : verification.status === 'approved' ? (
                                <span className="text-cyan-300 font-extrabold text-[6px] xs:text-[6.5px] sm:text-[8px] md:text-[11px] whitespace-nowrap block">
                                  Terverifikasi
                                </span>
                              ) : (
                                <span className="text-[#00e676] font-extrabold text-[6.5px] xs:text-[7px] sm:text-[8.5px] md:text-xs whitespace-nowrap tabular-nums block">
                                  Hadir
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Detail Modal */}
            {selectedDetailAtt && (() => {
              const detailVerification = getAttendanceOwnerVerificationStatus({
                att: selectedDetailAtt,
                allAttendance: attendanceList,
                steamSortirLogs,
                employees,
              });

              const handleQuickOwnerDecision = (decision: 'approved' | 'rejected') => {
                const updated: AttendanceRecord = {
                  ...selectedDetailAtt,
                  ownerVerificationStatus: decision,
                  ownerVerificationReason:
                    decision === 'rejected'
                      ? 'Ditolak oleh Owner saat verifikasi kehadiran Assisten.'
                      : selectedDetailAtt.ownerVerificationReason,
                  ownerVerifiedAt: new Date().toISOString(),
                  ownerVerifiedBy: currentUser.name || currentUser.username || 'Owner',
                };
                StorageService.updateAttendance(updated);
                loadData();
                setSelectedDetailAtt(updated);
                onNotify(
                  decision === 'approved'
                    ? `Kehadiran ${selectedDetailAtt.employeeName} disetujui oleh Owner.`
                    : `Kehadiran ${selectedDetailAtt.employeeName} ditolak oleh Owner (Rp 0).`,
                  decision === 'approved' ? 'success' : 'info'
                );
              };

              return (
                <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-in fade-in">
                  <div className="bg-[#0a1220] border border-[#1b2b48] rounded-3xl max-w-md w-full p-4 sm:p-5 shadow-2xl space-y-4">
                    {/* Header Modal */}
                    <div className="flex items-center justify-between border-b border-[#14233c] pb-3">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-[#00e676]/10 border border-[#00e676] flex items-center justify-center text-[#00e676]">
                          <UserCheck className="w-4 h-4" />
                        </div>
                        <div>
                          <h3 className="text-sm sm:text-base font-black text-white">Detail Presensi Shift</h3>
                          <p className="text-[10px] text-slate-400">{formatDateIndo(selectedDetailAtt.date)}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedDetailAtt(null)}
                        className="p-1 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Jam Kerja Card */}
                    {(() => {
                      const detailEmp = employees.find(em => em.id === selectedDetailAtt.employeeId);
                      const detailComp = StorageService.resolveAttendanceCompensation(currentUser.storeId, selectedDetailAtt, detailEmp);
                      return (
                        <div className="p-3 rounded-2xl bg-[#060b14] border border-[#142239] text-center space-y-1">
                          <span className="text-[10px] text-slate-400 uppercase tracking-wider font-semibold">Total Durasi &amp; Gaji Pokok Shift</span>
                          <div className="text-xl sm:text-2xl font-black text-[#00f2fe] tabular-nums">
                            {detailComp.salaryType === 'hourly' ? `${selectedDetailAtt.hoursWorked} Jam Kerja` : '1 Shift Harian'}
                          </div>
                          <div className="text-xs font-bold text-emerald-400">
                            {formatRupiah(detailComp.salaryRate)} / {detailComp.salaryType === 'hourly' ? 'Jam' : 'Hari'} · Total Pokok {formatRupiah(detailComp.shiftCost)}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Status Verifikasi Owner Banner */}
                    {detailVerification.status === 'pending' && (
                      <div className="p-3 rounded-2xl bg-amber-950/60 border border-amber-400/50 space-y-2">
                        <div className="flex items-center gap-1.5 text-amber-300 font-bold text-xs">
                          <ShieldQuestion className="w-4 h-4 shrink-0" />
                          <span>Menunggu Verifikasi Owner</span>
                        </div>
                        <p className="text-[11px] text-amber-100/90 leading-relaxed">
                          {detailVerification.reason}
                        </p>
                        {isOwnerUser && (
                          <div className="flex items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleQuickOwnerDecision('approved')}
                              className="flex-1 py-1.5 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Benar, Setujui</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickOwnerDecision('rejected')}
                              className="flex-1 py-1.5 px-2.5 rounded-xl bg-rose-600/80 hover:bg-rose-500 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Tolak</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {detailVerification.status === 'rejected' && (
                      <div className="p-3 rounded-2xl bg-rose-950/60 border border-rose-500/50 space-y-2">
                        <div className="flex items-center gap-1.5 text-rose-300 font-bold text-xs">
                          <XCircle className="w-4 h-4 shrink-0" />
                          <span>Ditolak Owner (Gaji Rp 0)</span>
                        </div>
                        <p className="text-[11px] text-rose-100/90">{detailVerification.reason}</p>
                        {isOwnerUser && (
                          <button
                            type="button"
                            onClick={() => handleQuickOwnerDecision('approved')}
                            className="w-full py-1.5 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Ubah Menjadi Disetujui</span>
                          </button>
                        )}
                      </div>
                    )}

                    {detailVerification.status === 'approved' && (
                      <div className="px-3 py-2 rounded-xl bg-emerald-950/40 border border-emerald-500/35 text-[11px] text-emerald-300 font-semibold flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Diverifikasi Owner{selectedDetailAtt.ownerVerifiedBy ? ` (${selectedDetailAtt.ownerVerifiedBy})` : ''}
                        </span>
                      </div>
                    )}

                    {/* Metadata Rows */}
                    <div className="space-y-2 text-xs divide-y divide-[#14233c]">
                      <div className="flex justify-between items-center pt-2">
                        <span className="text-slate-400">Nama Pegawai:</span>
                        <span className="font-bold text-white">{selectedDetailAtt.employeeName}</span>
                      </div>

                      <div className="flex justify-between items-center pt-2">
                        <span className="text-slate-400">Role Pekerjaan:</span>
                        <span className="font-semibold text-cyan-300">
                          {selectedDetailAtt.role ? selectedDetailAtt.role.split(',').map(r => roleLabels[r.trim() as UserRole] || r).join(', ') : 'Host Live'}
                        </span>
                      </div>

                      {((selectedDetailAtt.role || '').toLowerCase().includes('training') ||
                        selectedDetailAtt.trainingTraineeName ||
                        selectedDetailAtt.trainingTrainerName) && (
                        <>
                          <div className="flex justify-between items-center pt-2">
                            <span className="text-orange-300">Calon Pegawai Ditraining:</span>
                            <span className="font-bold text-white">
                              {selectedDetailAtt.trainingTraineeName || '-'}
                            </span>
                          </div>
                          <div className="flex justify-between items-center pt-2">
                            <span className="text-orange-300">Atas Nama Trainer:</span>
                            <span className="font-bold text-orange-200">
                              {selectedDetailAtt.trainingTrainerName || '-'}
                            </span>
                          </div>
                        </>
                      )}

                      {selectedDetailAtt.extraJobEnabled && (
                        <div className="flex justify-between items-center pt-2 gap-3">
                          <span className="text-sky-300">Extra Job Assisten:</span>
                          <span className="font-bold text-sky-200 text-right">
                            {formatExtraJobSummary(selectedDetailAtt) || 'Aktif'}
                          </span>
                        </div>
                      )}

                      <div className="flex justify-between items-center pt-2">
                        <span className="text-slate-400">Skema Penggajian:</span>
                        <span className="font-semibold text-white">
                          {(() => {
                            const detailEmp = employees.find(em => em.id === selectedDetailAtt.employeeId);
                            const detailComp = StorageService.resolveAttendanceCompensation(currentUser.storeId, selectedDetailAtt, detailEmp);
                            return `${detailComp.salaryType === 'hourly' ? 'Per Jam' : 'Harian / Shift'} (${formatRupiah(detailComp.salaryRate)})`;
                          })()}
                        </span>
                      </div>

                      {selectedDetailAtt.notes && (
                        <div className="pt-2">
                          <span className="text-slate-400 block mb-1">Catatan Shift:</span>
                          <p className="text-white bg-[#060b14] p-2.5 rounded-xl border border-[#142239] text-[11px] leading-relaxed">
                            {selectedDetailAtt.notes}
                          </p>
                        </div>
                      )}
                    </div>

                    <CustomLayoutFieldsDetails
                      layout={kehadiranLayout}
                      customFields={selectedDetailAtt.customFields}
                      theme="dark"
                    />

                    {/* Action Buttons */}
                    <div className="flex items-center gap-2 pt-2 border-t border-[#14233c]">
                      <button
                        type="button"
                        onClick={() => {
                          const item = selectedDetailAtt;
                          handleDelete(item.id, `${item.employeeName} (${formatDateIndo(item.date)})`);
                          setSelectedDetailAtt(null);
                        }}
                        className="flex-1 py-2.5 px-3 rounded-xl bg-white/5 hover:bg-rose-500/20 text-[#ff3366] font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const item = selectedDetailAtt;
                          setSelectedDetailAtt(null);
                          handleStartEdit(item);
                        }}
                        className="flex-1 py-2.5 px-3 rounded-xl bg-white/5 hover:bg-cyan-500/20 text-[#00f2fe] font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedDetailAtt(null)}
                        className="flex-1 py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs transition cursor-pointer"
                      >
                        Tutup
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        );
      })()}

      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        type={confirmModal.type}
        confirmText={confirmModal.confirmText}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
      />

      {currentUser.isOwner && (
        <InputLayoutEditorModal
          isOpen={isLayoutEditorOpen}
          onClose={() => setIsLayoutEditorOpen(false)}
          formatKey="kehadiran"
          storeId={currentUser.storeId}
          actorName={currentUser.name || currentUser.username || 'Owner'}
          onSaved={(nextLayout) => setKehadiranLayout(nextLayout)}
          onNotify={onNotify}
        />
      )}
    </>
  );
};
