import React, { useState, useEffect } from 'react';
import { StorageService } from '../services/storage';
import { registerSubViewBackHandler } from '../services/navigation';
import { Employee, UserRole, SalaryType, IncentiveType, CurrentUser, IncentiveConfig, TierCalculationMode, AssistenExtraJobMode } from '../types';
import { formatRupiah, formatNumber, roleLabels, roleBadgeColors, assistenExtraJobModeLabels } from '../utils/formatters';
import { CommaNumberInput } from '../components/CommaNumberInput';
import { 
  Users, 
  Trash2, 
  Edit3, 
  Check, 
  KeyRound, 
  CheckCircle2, 
  ArrowLeft, 
  ArrowRight, 
  ChevronRight, 
  UserPlus, 
  Plus,
  Search, 
  ShieldCheck, 
  Sparkles,
  Lock,
  Eye,
  EyeOff,
  Store,
  X
} from 'lucide-react';
import { ConfirmModal, ConfirmActionType } from '../components/ConfirmModal';
import { SoundFx } from '../services/soundFx';
import { ThemedSelect } from '../components/ThemedSelect';

interface RoleManagementViewProps {
  currentUser: CurrentUser;
  onBackToDashboard: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const ALL_ROLES: UserRole[] = ['owner', 'manager', 'investor', 'host', 'admin_toko', 'sortir', 'steam', 'bongkar_ball', 'assisten', 'training'];

export const RoleManagementView: React.FC<RoleManagementViewProps> = ({
  currentUser,
  onBackToDashboard,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'form'>('list');
  const [formStep, setFormStep] = useState<number>(1);

  useEffect(() => {
    if (viewMode === 'form') {
      registerSubViewBackHandler(() => {
        setEditingId(null);
        setFormStep(1);
        setViewMode('list');
        return true;
      });
    } else {
      registerSubViewBackHandler(null);
    }
    return () => registerSubViewBackHandler(null);
  }, [viewMode]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [initialUsername, setInitialUsername] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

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

  // Form State
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isChangingPasswordInForm, setIsChangingPasswordInForm] = useState(false);
  const [newPasswordInForm, setNewPasswordInForm] = useState('');
  const [selectedRoles, setSelectedRoles] = useState<UserRole[]>(['host']);
  const [salaryType, setSalaryType] = useState<SalaryType>('hourly');
  const [salaryRate, setSalaryRate] = useState<number>(30000);
  const [trainingTraineeNames, setTrainingTraineeNames] = useState<string[]>(['']);
  const [trainingTrainerId, setTrainingTrainerId] = useState('');
  const [trainingTrainerName, setTrainingTrainerName] = useState('');

  // Modal Buatkan Password Baru untuk Pegawai (saat pegawai minta password baru)
  const [resetModalEmp, setResetModalEmp] = useState<Employee | null>(null);
  const [resetModalNewPass, setResetModalNewPass] = useState('');
  const [showResetModalPass, setShowResetModalPass] = useState(false);

  // Incentive configs mapped per role with Tier and Bundling/Satuan support
  const [incentiveMap, setIncentiveMap] = useState<{
    [key in UserRole]?: {
      type: IncentiveType;
      rate: number;
      description: string;
      hasTierRule?: boolean;
      tierThresholdPackages?: number;
      tierRate?: number;
      tierRateBundling?: number;
      tierRateSatuan?: number;
      tierCalculationMode?: TierCalculationMode;
      hasSeparateBundlingSatuan?: boolean;
      satuanRate?: number;
      satuanIncentiveType?: 'per_pcs_sold' | 'per_package_sold' | 'percentage';
      bundlingRate?: number;
      bundlingIncentiveType?: 'per_package_sold' | 'per_pcs_sold' | 'percentage';
      hasExtraJob?: boolean;
      extraJobMode?: AssistenExtraJobMode;
      extraJobFixedRate?: number;
      extraJobPerItemRate?: number;
      extraJobManualItemCount?: number;
      extraJobOwnerAmount?: number;
      extraJobDescription?: string;
    }
  }>({
    host: { 
      type: 'per_pcs_sold', 
      rate: 1000, 
      description: 'Insentif per pcs terjual', 
      hasTierRule: false, 
      tierThresholdPackages: 15, 
      tierRate: 3000,
      tierRateBundling: 3000,
      tierRateSatuan: 1500,
      tierCalculationMode: 'excess_only',
      hasSeparateBundlingSatuan: false,
      satuanRate: 1000,
      satuanIncentiveType: 'per_pcs_sold',
      bundlingRate: 2500,
      bundlingIncentiveType: 'per_package_sold',
    },
    admin_toko: { 
      type: 'per_package_sold', 
      rate: 500, 
      description: 'Insentif per paket', 
      hasTierRule: false, 
      tierThresholdPackages: 15, 
      tierRate: 1500,
      tierRateBundling: 1500,
      tierRateSatuan: 1000,
      tierCalculationMode: 'excess_only' 
    },
    sortir: { type: 'per_ball_pcs', rate: 150, description: 'Insentif per pcs sortir' },
    steam: { type: 'per_ball_pcs', rate: 200, description: 'Insentif per pcs steam' },
    bongkar_ball: { type: 'per_bongkar_ball_input', rate: 10000, description: 'Insentif per input bongkar ball' },
    assisten: {
      type: 'none',
      rate: 0,
      description: 'Pendukung operasional / assisten + opsi Extra Job',
      hasExtraJob: false,
      extraJobMode: 'fixed_amount',
      extraJobFixedRate: 50000,
      extraJobPerItemRate: 150,
      extraJobManualItemCount: 0,
      extraJobOwnerAmount: 0,
      extraJobDescription: '',
    },
    training: { type: 'none', rate: 0, description: 'Insentif / honor pendampingan training' },
    owner: { type: 'none', rate: 0, description: 'Tanpa insentif tambahan' },
  });

  // Multi-Role Sales Bonus Rule State (Requirement 2 & 8)
  const [multiRoleActive, setMultiRoleActive] = useState(false);
  const [multiRoleThreshold, setMultiRoleThreshold] = useState<number>(100);
  const [multiRoleBenefitType, setMultiRoleBenefitType] = useState<'bonus_per_package' | 'bonus_per_pcs' | 'hourly_rate_override' | 'fixed_amount'>('bonus_per_package');
  const [multiRoleBenefitValue, setMultiRoleBenefitValue] = useState<number>(500);
  const [multiRoleDesc, setMultiRoleDesc] = useState('Bonus tambahan rangkap role saat capai target penjualan');

  // Monthly Omzet Bonus Rule State (Requirement 4 & 9)
  const [monthlyBonusActive, setMonthlyBonusActive] = useState(false);
  const [monthlyTargetOmzet, setMonthlyTargetOmzet] = useState<number>(100000000);
  const [monthlyBonusType, setMonthlyBonusType] = useState<'percentage' | 'percentage_laba_bersih' | 'fixed'>('percentage');
  const [monthlyBonusValue, setMonthlyBonusValue] = useState<number>(1.0);
  const [monthlyBonusDesc, setMonthlyBonusDesc] = useState('Bonus pencapaian omzet bulanan toko');

  const loadData = () => {
    const list = StorageService.getEmployees(currentUser.storeId);
    setEmployees(list);
  };

  useEffect(() => {
    loadData();
    const unsub = StorageService.subscribe((key) => {
      if (key === 'employees' || key === 'stores_and_employees' || key === 'all') {
        loadData();
      }
    });
    return () => unsub();
  }, [currentUser.storeId]);

  const toggleRole = (role: UserRole) => {
    if (selectedRoles.includes(role)) {
      if (selectedRoles.length === 1) return; // at least 1 role
      setSelectedRoles(selectedRoles.filter(r => r !== role));
    } else {
      setSelectedRoles([...selectedRoles, role]);
    }
  };

  const handleIncentiveChange = (
    role: UserRole,
    type: IncentiveType,
    rate?: number,
    description?: string,
    hasTierRule?: boolean,
    tierThresholdPackages?: number,
    tierRate?: number,
    tierCalculationMode?: TierCalculationMode,
    tierRateBundling?: number,
    tierRateSatuan?: number,
  ) => {
    setIncentiveMap(prev => {
      const cur = prev[role] || { type: 'none', rate: 0, description: '' };
      const effectiveBundling = tierRateBundling !== undefined 
        ? tierRateBundling 
        : (tierRate !== undefined ? tierRate : (cur.tierRateBundling || cur.tierRate || 3000));
      const effectiveSatuan = tierRateSatuan !== undefined 
        ? tierRateSatuan 
        : (cur.tierRateSatuan || (cur.tierRate ? Math.round(cur.tierRate / 2) : 1500));

      return {
        ...prev,
        [role]: {
          ...cur,
          type,
          rate: rate !== undefined ? rate : cur.rate,
          description: description !== undefined ? description : cur.description,
          hasTierRule: hasTierRule !== undefined ? hasTierRule : cur.hasTierRule,
          tierThresholdPackages: tierThresholdPackages !== undefined ? tierThresholdPackages : (cur.tierThresholdPackages || 15),
          tierRate: effectiveBundling,
          tierRateBundling: effectiveBundling,
          tierRateSatuan: effectiveSatuan,
          tierCalculationMode: tierCalculationMode !== undefined ? tierCalculationMode : (cur.tierCalculationMode || 'excess_only'),
        }
      };
    });
  };

  const resetForm = () => {
    setEditingId(null);
    setInitialUsername('');
    setName('');
    setUsername('');
    setPassword('');
    setSelectedRoles(['host']);
    setSalaryType('hourly');
    setSalaryRate(30000);
    setIncentiveMap({
      host: { 
        type: 'per_pcs_sold', 
        rate: 1000, 
        description: 'Insentif per pcs terjual', 
        hasTierRule: false, 
        tierThresholdPackages: 15, 
        tierRate: 3000, 
        tierRateBundling: 3000,
        tierRateSatuan: 1500,
        tierCalculationMode: 'excess_only' 
      },
      admin_toko: { 
        type: 'per_package_sold', 
        rate: 500, 
        description: 'Insentif per paket', 
        hasTierRule: false, 
        tierThresholdPackages: 15, 
        tierRate: 1500, 
        tierRateBundling: 1500,
        tierRateSatuan: 1000,
        tierCalculationMode: 'excess_only' 
      },
      sortir: { type: 'per_ball_pcs', rate: 150, description: 'Insentif per pcs sortir' },
      steam: { type: 'per_ball_pcs', rate: 200, description: 'Insentif per pcs steam' },
      bongkar_ball: { type: 'per_bongkar_ball_input', rate: 10000, description: 'Insentif per input bongkar ball' },
      assisten: {
        type: 'none',
        rate: 0,
        description: 'Pendukung operasional / assisten + opsi Extra Job',
        hasExtraJob: false,
        extraJobMode: 'fixed_amount',
        extraJobFixedRate: 50000,
        extraJobPerItemRate: 150,
        extraJobManualItemCount: 0,
        extraJobOwnerAmount: 0,
        extraJobDescription: '',
      },
      training: { type: 'none', rate: 0, description: 'Insentif / honor pendampingan training' },
      owner: { type: 'none', rate: 0, description: 'Tanpa insentif tambahan' },
    });
    setTrainingTraineeNames(['']);
    setTrainingTrainerId('');
    setTrainingTrainerName('');
    setMultiRoleActive(false);
    setMultiRoleThreshold(100);
    setMultiRoleBenefitType('bonus_per_package');
    setMultiRoleBenefitValue(500);
    setMultiRoleDesc('Bonus tambahan rangkap role saat capai target penjualan');
    setMonthlyBonusActive(false);
    setMonthlyTargetOmzet(100000000);
    setMonthlyBonusType('percentage');
    setMonthlyBonusValue(1.0);
    setMonthlyBonusDesc('Bonus pencapaian omzet bulanan toko');
    setEditingId(null);
    setFormStep(1);
    setIsChangingPasswordInForm(false);
    setNewPasswordInForm('');
  };

  const handleEdit = (emp: Employee) => {
    setEditingId(emp.id);
    setInitialUsername(emp.username || '');
    setName(emp.name);
    setUsername(emp.username);
    setPassword(''); // Dirahasiakan: Owner tidak dapat melihat password pegawai
    setIsChangingPasswordInForm(false);
    setNewPasswordInForm('');
    setSelectedRoles(emp.roles);
    setSalaryType(emp.salaryType);
    setSalaryRate(emp.salaryRate);
    const savedNames =
      emp.trainingTraineeNames && emp.trainingTraineeNames.length > 0
        ? emp.trainingTraineeNames
        : emp.trainingTraineeName
          ? emp.trainingTraineeName.split(',').map(s => s.trim()).filter(Boolean)
          : [''];
    setTrainingTraineeNames(savedNames.length > 0 ? savedNames : ['']);
    setTrainingTrainerId(emp.trainingTrainerId || '');
    setTrainingTrainerName(emp.trainingTrainerName || '');
    setIncentiveMap({
      host: {
        type: 'per_pcs_sold',
        rate: 1000,
        description: 'Insentif per pcs terjual',
        hasTierRule: false,
        tierThresholdPackages: 15,
        tierRate: 3000,
        tierRateBundling: 3000,
        tierRateSatuan: 1500,
        tierCalculationMode: 'excess_only',
        hasSeparateBundlingSatuan: false,
        satuanRate: 1000,
        satuanIncentiveType: 'per_pcs_sold',
        bundlingRate: 2500,
        bundlingIncentiveType: 'per_package_sold',
      },
      admin_toko: {
        type: 'per_package_sold',
        rate: 500,
        description: 'Insentif per paket',
        hasTierRule: false,
        tierThresholdPackages: 15,
        tierRate: 1500,
        tierRateBundling: 1500,
        tierRateSatuan: 1000,
        tierCalculationMode: 'excess_only',
      },
      sortir: { type: 'per_ball_pcs', rate: 150, description: 'Insentif per pcs sortir' },
      steam: { type: 'per_ball_pcs', rate: 200, description: 'Insentif per pcs steam' },
      bongkar_ball: { type: 'per_bongkar_ball_input', rate: 10000, description: 'Insentif per input bongkar ball' },
      assisten: {
        type: 'none',
        rate: 0,
        description: 'Pendukung operasional / assisten + opsi Extra Job',
        hasExtraJob: false,
        extraJobMode: 'fixed_amount',
        extraJobFixedRate: 50000,
        extraJobPerItemRate: 150,
        extraJobManualItemCount: 0,
        extraJobOwnerAmount: 0,
        extraJobDescription: '',
      },
      training: { type: 'none', rate: 0, description: 'Insentif / honor pendampingan training' },
      owner: { type: 'none', rate: 0, description: 'Tanpa insentif tambahan' },
      ...(emp.incentiveConfigs || {}),
      ...(emp.incentiveConfigs?.bongkar_ball
        ? {
            bongkar_ball: {
              ...emp.incentiveConfigs.bongkar_ball,
              type:
                emp.incentiveConfigs.bongkar_ball.type === 'per_ball_pcs'
                  ? 'per_bongkar_ball_input'
                  : emp.incentiveConfigs.bongkar_ball.type,
            },
          }
        : {}),
    });

    if (emp.multiRoleSalesRule) {
      setMultiRoleActive(emp.multiRoleSalesRule.active);
      setMultiRoleThreshold(emp.multiRoleSalesRule.thresholdPackages || 100);
      setMultiRoleBenefitType((emp.multiRoleSalesRule.benefitType as any) || 'bonus_per_package');
      setMultiRoleBenefitValue(emp.multiRoleSalesRule.benefitValue || 500);
      setMultiRoleDesc(emp.multiRoleSalesRule.description || 'Bonus rangkap role penjualan paket');
    } else {
      setMultiRoleActive(false);
    }

    if (emp.monthlyOmzetBonusRule) {
      setMonthlyBonusActive(emp.monthlyOmzetBonusRule.active);
      setMonthlyTargetOmzet(emp.monthlyOmzetBonusRule.targetOmzet || 100000000);
      setMonthlyBonusType(emp.monthlyOmzetBonusRule.bonusType || 'percentage');
      setMonthlyBonusValue(emp.monthlyOmzetBonusRule.bonusValue || 1.0);
      setMonthlyBonusDesc(emp.monthlyOmzetBonusRule.description || 'Bonus pencapaian omzet bulanan');
    } else {
      setMonthlyBonusActive(false);
    }

    setFormStep(1);
    setViewMode('form');
  };

  const handleCancelEdit = () => {
    resetForm();
    setViewMode('list');
  };

  const handleDelete = (id: string, empName?: string) => {
    setConfirmModal({
      isOpen: true,
      title: 'Konfirmasi Hapus Data Pegawai',
      message: `Apakah Anda yakin ingin menghapus data pegawai ${empName ? `"${empName}"` : 'ini'}? Tindakan ini tidak dapat dibatalkan.`,
      type: 'delete',
      confirmText: 'Ya, Hapus Pegawai',
      onConfirm: async () => {
        setConfirmModal(prev => ({ ...prev, isOpen: false }));
        setEmployees(prev => prev.filter(e => e.id !== id));
        await StorageService.deleteEmployee(id);
        loadData();
        onNotify('Data pegawai berhasil dihapus.', 'info');
        if (editingId === id) {
          handleCancelEdit();
        }
      },
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name || !username) {
      onNotify('Nama dan Username wajib diisi!', 'error');
      return;
    }

    const cleanUsername = username.toLowerCase().replace(/\s+/g, '');
    const availability = await StorageService.checkUsernameAvailabilityAsync(cleanUsername, editingId || undefined);
    if (availability.isTaken) {
      onNotify(availability.reason || `Username "${cleanUsername}" sudah digunakan, silakan gunakan username lain!`, 'error');
      return;
    }

    const formattedIncentiveConfigs: { [key in UserRole]?: IncentiveConfig } = {};
    selectedRoles.forEach(r => {
      const cfg = incentiveMap[r] || { type: 'none', rate: 0, description: '' };
      const hasSeparate = Boolean(cfg.hasSeparateBundlingSatuan);
      const fallbackRate = Number(cfg.rate) || 0;
      const sRate = hasSeparate ? (Number(cfg.satuanRate) || fallbackRate) : fallbackRate;
      const bRate = hasSeparate ? (Number(cfg.bundlingRate) || fallbackRate) : fallbackRate;
      const sType = hasSeparate ? (cfg.satuanIncentiveType || 'per_pcs_sold') : (cfg.type === 'per_package_sold' ? 'per_package_sold' : 'per_pcs_sold');
      const bType = hasSeparate ? (cfg.bundlingIncentiveType || 'per_package_sold') : (cfg.type === 'per_pcs_sold' ? 'per_pcs_sold' : 'per_package_sold');

      const configObj: IncentiveConfig = {
        type: cfg.type,
        rate: cfg.type === 'none' ? 0 : (hasSeparate ? sRate : fallbackRate),
        description: cfg.description || '',
        hasTierRule: Boolean(cfg.hasTierRule),
        tierCalculationMode: cfg.tierCalculationMode || 'excess_only',
      };

      if (cfg.hasTierRule) {
        configObj.tierThresholdPackages = Number(cfg.tierThresholdPackages) || 0;
        configObj.tierRate = Number(cfg.tierRateBundling || cfg.tierRate || bRate) || 0;
        configObj.tierRateBundling = Number(cfg.tierRateBundling || cfg.tierRate || bRate) || 0;
        configObj.tierRateSatuan = Number(cfg.tierRateSatuan || sRate) || 0;
      }

      if (r === 'host') {
        configObj.hasSeparateBundlingSatuan = hasSeparate;
        configObj.satuanRate = sRate;
        configObj.satuanIncentiveType = sType;
        configObj.bundlingRate = bRate;
        configObj.bundlingIncentiveType = bType;
      }

      if (r === 'assisten') {
        configObj.hasExtraJob = Boolean(cfg.hasExtraJob);
        if (cfg.hasExtraJob) {
          configObj.extraJobMode = cfg.extraJobMode || 'fixed_amount';
          configObj.extraJobFixedRate = Number(cfg.extraJobFixedRate) || 0;
          configObj.extraJobPerItemRate = Number(cfg.extraJobPerItemRate) || 0;
          configObj.extraJobManualItemCount = Number(cfg.extraJobManualItemCount) || 0;
          configObj.extraJobOwnerAmount = Number(cfg.extraJobOwnerAmount) || 0;
          configObj.extraJobDescription = (cfg.extraJobDescription || '').trim();
        }
      }

      formattedIncentiveConfigs[r] = configObj;
    });

    let finalPassword = password.trim() || '123';
    if (editingId) {
      const existingEmp = employees.find(e => e.id === editingId);
      if (isChangingPasswordInForm && newPasswordInForm.trim()) {
        finalPassword = newPasswordInForm.trim();
      } else {
        finalPassword = existingEmp?.password || '123';
      }
    }

    const cleanTraineeList: string[] = Array.from(
      new Set<string>(trainingTraineeNames.map(s => s.trim()).filter(Boolean))
    );

    const empData: Employee = {
      id: editingId || 'emp-' + Date.now(),
      storeId: currentUser.storeId,
      name: name.trim(),
      username: cleanUsername,
      password: finalPassword,
      roles: selectedRoles,
      salaryType,
      salaryRate,
      isActive: true,
      ...(selectedRoles.includes('training') && cleanTraineeList.length > 0
        ? {
            trainingTraineeName: cleanTraineeList.join(', '),
            trainingTraineeNames: cleanTraineeList,
          }
        : {}),
      ...(selectedRoles.includes('training') && trainingTrainerName.trim()
        ? {
            trainingTrainerName: trainingTrainerName.trim(),
            ...(trainingTrainerId ? { trainingTrainerId } : {}),
          }
        : {}),
      incentiveConfigs: formattedIncentiveConfigs,
      multiRoleSalesRule: {
        active: multiRoleActive,
        thresholdPackages: multiRoleThreshold,
        benefitType: multiRoleBenefitType,
        benefitValue: multiRoleBenefitValue,
        description: multiRoleDesc,
      },
      monthlyOmzetBonusRule: {
        active: monthlyBonusActive,
        targetOmzet: monthlyTargetOmzet,
        bonusType: monthlyBonusType,
        bonusValue: monthlyBonusValue,
        description: monthlyBonusDesc,
      },
      createdAt: new Date().toISOString(),
    };

    const executeSave = () => {
      setConfirmModal(prev => ({ ...prev, isOpen: false }));
      try {
        StorageService.addOrUpdateEmployee(empData);
        if (editingId) {
          onNotify('Perubahan data pegawai berhasil disimpan!', 'success');
        } else {
          onNotify('Pegawai baru berhasil didaftarkan!', 'success');
        }

        loadData();
        resetForm();
        setViewMode('list');
      } catch (err: any) {
        console.error('Error saving employee:', err);
        onNotify('Gagal menyimpan data pegawai: ' + (err?.message || 'Terjadi gangguan sistem.'), 'error');
      }
    };

    setConfirmModal({
      isOpen: true,
      title: editingId ? 'Konfirmasi Simpan Perubahan Pegawai' : 'Konfirmasi Daftarkan Pegawai Baru',
      message: editingId
        ? `Apakah Anda yakin ingin menyimpan perubahan data pegawai "${name}"?`
        : `Apakah Anda yakin ingin mendaftarkan pegawai baru "${name}" dengan username @${cleanUsername}?`,
      type: editingId ? 'edit' : 'create',
      confirmText: editingId ? 'Ya, Simpan Perubahan' : 'Ya, Daftarkan Pegawai',
      onConfirm: executeSave,
    });
  };

  const handleNextStep = async () => {
    if (formStep === 1) {
      if (!name.trim()) {
        onNotify('Nama lengkap wajib diisi!', 'error');
        return;
      }
      if (!username.trim()) {
        onNotify('Username login wajib diisi!', 'error');
        return;
      }
      const cleanUsername = username.toLowerCase().replace(/\s+/g, '');
      const availability = await StorageService.checkUsernameAvailabilityAsync(cleanUsername, editingId || undefined);
      if (availability.isTaken) {
        onNotify(availability.reason || `Username "${cleanUsername}" sudah digunakan, silakan gunakan username lain!`, 'error');
        return;
      }
      setFormStep(2);
    } else if (formStep === 2) {
      if (selectedRoles.length === 0) {
        onNotify('Pilih minimal 1 role jabatan untuk pegawai!', 'error');
        return;
      }
      setFormStep(3);
    } else if (formStep === 3) {
      setFormStep(4);
    }
  };

  const handlePrevStep = () => {
    if (formStep > 1) {
      setFormStep(prev => prev - 1);
    }
  };

  const filteredEmployees = employees.filter(emp => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return emp.name.toLowerCase().includes(q) || emp.username.toLowerCase().includes(q);
  });

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 py-3 sm:py-4 space-y-3.5 sm:space-y-4 text-white font-sans">
      {/* 1. HALAMAN DAFTAR PEGAWAI (OUTPUT) */}
      {viewMode === 'list' && (
        <div className="space-y-3.5">
          {/* Compact Action & Search Bar (Replaces bulky redundant header card) */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Cari berdasarkan nama atau username..."
                className="w-full pl-10 pr-4 py-2 text-xs rounded-xl bg-[#161823] border border-white/10 text-white placeholder-zinc-500 focus:border-[#25F4EE] transition"
              />
            </div>
            <div className="flex items-center justify-between sm:justify-end gap-3">
              <div className="text-xs font-bold text-zinc-400">
                Total: <strong className="text-white">{filteredEmployees.length} Pegawai</strong>
              </div>
              <button
                id="btn-open-register-employee"
                onClick={() => {
                  resetForm();
                  setViewMode('form');
                  setFormStep(1);
                }}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#25F4EE] text-black font-extrabold text-xs shadow-md shadow-[#25F4EE]/20 hover:bg-[#25F4EE]/90 transition cursor-pointer active:scale-95 shrink-0"
              >
                <UserPlus className="w-4 h-4" />
                <span>+ Pegawai Baru</span>
              </button>
            </div>
          </div>

          {/* Daftar Kartu Pegawai */}
          <div className="bg-[#161823] rounded-3xl border border-white/10 shadow-xl overflow-hidden">
            {filteredEmployees.length > 0 ? (
              <div className="divide-y divide-white/5">
                {filteredEmployees.map(emp => (
                  <div key={emp.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/5 transition">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-black text-white">
                          {emp.name}
                        </span>
                        <span className="text-xs text-zinc-300 font-mono bg-[#0b0c10] px-2.5 py-1 rounded-lg border border-white/10 flex items-center gap-1.5">
                          <span className="text-zinc-500 font-sans text-[10px]">Username:</span>
                          <strong className="text-[#25F4EE]">@{emp.username}</strong>
                        </span>
                        <span className="text-[10px] text-zinc-400 bg-white/5 px-2 py-0.5 rounded-md border border-white/10 flex items-center gap-1">
                          <ShieldCheck className="w-3 h-3 text-emerald-400" />
                          <span>Password Dirahasiakan</span>
                        </span>
                      </div>

                      {/* Role Badges */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {emp.roles.map(r => (
                          <span
                            key={r}
                            className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#0b0c10] text-[#25F4EE] border border-[#25F4EE]/30"
                          >
                            {roleLabels[r]}
                          </span>
                        ))}

                        {emp.roles.includes('host') && emp.incentiveConfigs?.host && (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FE2C55]/10 text-[#FE2C55] border border-[#FE2C55]/30">
                            {emp.incentiveConfigs.host.hasSeparateBundlingSatuan ? (
                              <>🏷️ Satuan: {formatRupiah(emp.incentiveConfigs.host.satuanRate || emp.incentiveConfigs.host.rate)} • 📦 Bundling: {formatRupiah(emp.incentiveConfigs.host.bundlingRate || emp.incentiveConfigs.host.rate)}</>
                            ) : (
                              <>Tarif Live: {formatRupiah(emp.incentiveConfigs.host.rate)} / {emp.incentiveConfigs.host.type === 'per_package_sold' ? 'Paket' : 'Pcs'}</>
                            )}
                          </span>
                        )}

                        {emp.roles.includes('bongkar_ball') && emp.incentiveConfigs?.bongkar_ball && emp.incentiveConfigs.bongkar_ball.type !== 'none' && (
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-violet-500/15 text-violet-300 border border-violet-500/30">
                            {emp.incentiveConfigs.bongkar_ball.type === 'fixed_amount'
                              ? `Bongkar Ball Flat: ${formatRupiah(emp.incentiveConfigs.bongkar_ball.rate)}`
                              : `Bongkar Ball: ${formatRupiah(emp.incentiveConfigs.bongkar_ball.rate)} / Input`}
                          </span>
                        )}

                        {Object.values(emp.incentiveConfigs || {}).some(c => Boolean((c as IncentiveConfig)?.hasTierRule)) && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#25F4EE]/10 text-[#25F4EE] border border-[#25F4EE]/40">
                            ✨ Tier Target Aktif
                          </span>
                        )}

                        {emp.multiRoleSalesRule?.active && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/40">
                            🎁 Bonus Rangkap Role
                          </span>
                        )}

                        {emp.monthlyOmzetBonusRule?.active && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
                            🏆 Target Omzet Toko
                          </span>
                        )}

                        {emp.roles.includes('assisten') && emp.incentiveConfigs?.assisten?.hasExtraJob && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                            💼 Extra Job ({assistenExtraJobModeLabels[emp.incentiveConfigs.assisten.extraJobMode || 'fixed_amount']})
                            {emp.incentiveConfigs.assisten.extraJobMode === 'fixed_amount' && (emp.incentiveConfigs.assisten.extraJobFixedRate || 0) > 0
                              ? `: ${formatRupiah(emp.incentiveConfigs.assisten.extraJobFixedRate)}`
                              : emp.incentiveConfigs.assisten.extraJobMode === 'per_item_count' && (emp.incentiveConfigs.assisten.extraJobPerItemRate || 0) > 0
                                ? `: ${formatRupiah(emp.incentiveConfigs.assisten.extraJobPerItemRate)}/pcs`
                                : emp.incentiveConfigs.assisten.extraJobMode === 'owner_custom' && (emp.incentiveConfigs.assisten.extraJobOwnerAmount || 0) > 0
                                  ? `: ${formatRupiah(emp.incentiveConfigs.assisten.extraJobOwnerAmount)}`
                                  : ''}
                          </span>
                        )}

                        {emp.roles.includes('training') && (emp.trainingTraineeNames?.length || emp.trainingTraineeName || emp.trainingTrainerName) && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-500/15 text-orange-300 border border-orange-500/30">
                            🎓 {emp.trainingTraineeNames?.length
                              ? `Calon: ${emp.trainingTraineeNames.join(', ')}`
                              : emp.trainingTraineeName
                                ? `Calon: ${emp.trainingTraineeName}`
                                : 'Training'}
                            {emp.trainingTrainerName ? ` • a.n. ${emp.trainingTrainerName}` : ''}
                          </span>
                        )}
                      </div>

                      {/* Detail Ringkas */}
                      <div className="text-xs text-zinc-400 flex flex-wrap items-center gap-x-4 gap-y-1">
                        <span>Gaji Pokok: <strong className="text-zinc-200">{formatRupiah(emp.salaryRate)}</strong> / {emp.salaryType === 'hourly' ? 'Jam' : emp.salaryType === 'daily' ? 'Hari' : 'Bulan'}</span>
                        {emp.multiRoleSalesRule?.active && (
                          <span>Target Rangkap: $\ge$ {emp.multiRoleSalesRule.thresholdPackages} paket</span>
                        )}
                        {emp.monthlyOmzetBonusRule?.active && (
                          <span>Target Omzet: {formatRupiah(emp.monthlyOmzetBonusRule.targetOmzet)}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end sm:self-center">
                      <button
                        onClick={() => {
                          setResetModalEmp(emp);
                          setResetModalNewPass('');
                          setShowResetModalPass(false);
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 border border-amber-500/30 transition text-xs font-bold cursor-pointer"
                        title="Buatkan password baru untuk pegawai saat pegawai lupa password"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                        <span>Password Baru</span>
                      </button>
                      <button
                        onClick={() => handleEdit(emp)}
                        className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#25F4EE]/10 text-[#25F4EE] hover:bg-[#25F4EE]/20 transition text-xs font-bold cursor-pointer"
                        title="Edit Pegawai"
                      >
                        <Edit3 className="w-4 h-4" />
                        <span>Edit</span>
                      </button>
                      <button
                        onClick={() => handleDelete(emp.id, emp.name)}
                        className="p-2 rounded-xl bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 transition cursor-pointer"
                        title="Hapus Pegawai"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center py-12 text-zinc-500 text-xs">
                Belum ada data pegawai yang cocok dengan pencarian.
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. HALAMAN FORM WIZARD (INPUT / EDIT) */}
      {viewMode === 'form' && (
        <div className="space-y-4">
          {/* Form Container */}
          <form onSubmit={handleSubmit} className="bg-[#161823] p-5 sm:p-7 rounded-3xl border border-white/10 shadow-2xl space-y-6">
            {/* TAHAP 1: DATA IDENTITAS & AKUN */}
            {formStep === 1 && (
              <div className="space-y-5">
                <div className="border-b border-white/10 pb-3">
                  <h3 className="text-sm font-black text-white">
                    Data Akun &amp; Kredensial Login Pegawai
                  </h3>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1">
                      Nama Lengkap <span className="text-[#FE2C55]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="Contoh: Siti Rahma"
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white focus:border-[#25F4EE]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1">
                      Username Login <span className="text-[#FE2C55]">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={e => setUsername(e.target.value)}
                      placeholder="siti_host"
                      className={`w-full px-3.5 py-2.5 text-xs rounded-xl bg-[#0b0c10] border text-white focus:border-[#25F4EE] ${
                        username.trim() &&
                        (!editingId || username.trim().toLowerCase().replace(/\s+/g, '') !== initialUsername.trim().toLowerCase().replace(/\s+/g, '')) &&
                        StorageService.isUsernameTaken(username.toLowerCase().replace(/\s+/g, ''), editingId || undefined)
                          ? 'border-[#FE2C55]'
                          : 'border-white/10'
                      }`}
                    />
                    {username.trim() &&
                      (!editingId || username.trim().toLowerCase().replace(/\s+/g, '') !== initialUsername.trim().toLowerCase().replace(/\s+/g, '')) &&
                      StorageService.isUsernameTaken(username.toLowerCase().replace(/\s+/g, ''), editingId || undefined) && (
                      <p className="text-[#FE2C55] text-[11px] font-bold mt-1 flex items-center gap-1">
                        <span>⚠️</span>
                        <span>Username sudah terdaftar di sistem, silakan pilih yang lain</span>
                      </p>
                    )}
                    {username.trim() &&
                      (!editingId || username.trim().toLowerCase().replace(/\s+/g, '') !== initialUsername.trim().toLowerCase().replace(/\s+/g, '')) &&
                      !StorageService.isUsernameTaken(username.toLowerCase().replace(/\s+/g, ''), editingId || undefined) && (
                      <p className="text-emerald-400 text-[11px] font-bold mt-1 flex items-center gap-1">
                        <span>✓</span>
                        <span>Username tersedia</span>
                      </p>
                    )}
                  </div>

                  {editingId ? (
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-zinc-300">
                        Password Login Pegawai
                      </label>
                      <div className="p-3.5 rounded-xl bg-[#0b0c10] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-zinc-300 text-xs font-mono">
                            <ShieldCheck className="w-4 h-4 text-emerald-400" />
                            <span className="tracking-widest">••••••••</span>
                            <span className="text-[11px] text-zinc-400 font-sans">(Dirahasiakan)</span>
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-1">
                            Owner hanya dapat melihat <strong>Nama Toko</strong> dan <strong>Username</strong> pegawai demi privasi keamanan.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setIsChangingPasswordInForm(!isChangingPasswordInForm);
                            if (!isChangingPasswordInForm) setNewPasswordInForm('');
                          }}
                          className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-amber-400" />
                          <span>{isChangingPasswordInForm ? 'Batal Buat Password' : 'Buatkan Password Baru'}</span>
                        </button>
                      </div>

                      {isChangingPasswordInForm && (
                        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 space-y-2">
                          <label className="block text-[11px] font-bold text-amber-300">
                            Password Baru untuk Pegawai <span className="text-[#FE2C55]">*</span>
                          </label>
                          <input
                            type="text"
                            value={newPasswordInForm}
                            onChange={e => setNewPasswordInForm(e.target.value)}
                            placeholder="Ketik password baru (minimal 3 karakter)"
                            className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-[#0b0c10] border border-amber-500/40 text-white font-mono focus:border-amber-400"
                          />
                          <p className="text-[10px] text-zinc-400">
                            Jika pegawai lupa password, Anda dapat membuatkan password baru di sini lalu memberitahukannya kepada pegawai.
                          </p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">
                        Password Login Awal <span className="text-[#FE2C55]">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        placeholder="123"
                        className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white font-mono focus:border-[#25F4EE]"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAHAP 2: ROLE & HAK AKSES */}
            {formStep === 2 && (
              <div className="space-y-5">
                <div className="border-b border-white/10 pb-3">
                  <h3 className="text-sm font-black text-white">
                    Pilih Hak Akses Role Pegawai
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">Satu pegawai dapat memegang lebih dari satu role (bisa rangkap jabatan).</p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {ALL_ROLES.map(role => {
                    const isChecked = selectedRoles.includes(role);
                    const descriptions: { [key in UserRole]: string } = {
                      owner: 'Akses penuh seluruh data finansial, modal, dan konfigurasi sistem',
                      manager: 'Operasional toko, manajemen stok, transaksi, presensi & laporan laba',
                      investor: 'Akses pantau performa finansial: dashboard, laba rugi, cashflow & bagi hasil (read-only)',
                      host: 'Mencatat sesi live streaming, penjualan per sesi, dan komisi live',
                      admin_toko: 'Pencatatan pesanan harian, status packing, dan operasional toko',
                      sortir: 'Pencatatan sortir ball pakaian baru dan grading kualitas',
                      steam: 'Pencatatan proses steam, finishing pakaian, dan kelayakan jual',
                      bongkar_ball: 'Pembongkaran ball baru, pengecekan berat, isi pcs awal, dan sortir awal',
                      assisten: 'Asisten operasional (bongkar, sortir, bantu live) dengan opsi Extra Job fleksibel',
                      training: 'Masa pelatihan / pendampingan calon pegawai baru beserta nama trainer penanggung jawab',
                    };

                    return (
                      <div
                        key={role}
                        onClick={() => toggleRole(role)}
                        className={`p-4 rounded-2xl border cursor-pointer transition select-none flex flex-col justify-between gap-3 ${
                          isChecked
                            ? 'bg-[#25F4EE]/10 border-[#25F4EE] text-white shadow-md shadow-[#25F4EE]/10'
                            : 'bg-[#0b0c10] border-white/10 text-zinc-400 hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="capitalize font-black text-sm text-white">
                            {roleLabels[role]}
                          </span>
                          <div className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-black ${
                            isChecked ? 'bg-[#25F4EE] text-black' : 'border border-white/20 text-transparent'
                          }`}>
                            ✓
                          </div>
                        </div>
                        <p className="text-[11px] leading-relaxed text-zinc-400">
                          {descriptions[role]}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {selectedRoles.includes('training') && (
                  <div className="p-4 sm:p-5 rounded-2xl bg-orange-500/10 border border-orange-500/30 space-y-3">
                    <div>
                      <h4 className="text-xs font-black text-orange-300">
                        🎓 Pengaturan Default Role Training (Opsional)
                      </h4>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Akan otomatis terisi saat mencatat presensi role Training dan muncul di rincian. Bisa diubah per shift saat presensi.
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                      <div className="space-y-2">
                        <label className="block text-[11px] font-bold text-zinc-300">
                          Nama Calon Pegawai yang Ditraining
                        </label>
                        <div className="space-y-2">
                          {trainingTraineeNames.map((tName, idx) => (
                            <div key={idx} className="flex items-center gap-2">
                              <input
                                type="text"
                                value={tName}
                                onChange={e =>
                                  setTrainingTraineeNames(prev =>
                                    prev.map((v, i) => (i === idx ? e.target.value : v))
                                  )
                                }
                                placeholder={`Nama calon pegawai ke-${idx + 1} (misal: Rina)`}
                                className="flex-1 min-w-0 px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/15 text-white focus:border-orange-400"
                              />
                              {trainingTraineeNames.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setTrainingTraineeNames(prev => prev.filter((_, i) => i !== idx))
                                  }
                                  className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 cursor-pointer shrink-0"
                                  title="Hapus baris calon pegawai"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                        <button
                          type="button"
                          onClick={() => setTrainingTraineeNames(prev => [...prev, ''])}
                          className="w-full py-2 px-3 rounded-xl border border-dashed border-orange-400/60 bg-orange-500/10 hover:bg-orange-500/20 text-orange-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Tambah Nama Calon Pegawai</span>
                        </button>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                          Atas Nama Siapa yang Trainingnya (Trainer / Pendamping — Penerima Insentif)
                        </label>
                        <div className="space-y-1.5">
                          <select
                            value={
                              trainingTrainerId
                                ? trainingTrainerId === currentUser.id
                                  ? '__owner__'
                                  : trainingTrainerId
                                : trainingTrainerName === currentUser.name
                                  ? '__owner__'
                                  : employees.find(em => em.id !== editingId && em.name === trainingTrainerName)?.id ||
                                    (trainingTrainerName ? '__manual__' : '')
                            }
                            onChange={e => {
                              const v = e.target.value;
                              if (v === '__owner__') {
                                setTrainingTrainerId(currentUser.id);
                                setTrainingTrainerName(currentUser.name);
                              } else if (v === '__manual__' || v === '') {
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
                              .filter(em => em.id !== editingId && em.name !== currentUser.name)
                              .map(em => (
                                <option key={em.id} value={em.id}>
                                  {em.name} ({em.roles.map(r => roleLabels[r] || r).join(', ')})
                                </option>
                              ))}
                            <option value="__manual__">Ketik Nama Trainer Manual...</option>
                          </select>
                          <input
                            type="text"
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
              </div>
            )}

            {/* TAHAP 3: GAJI POKOK & INSENTIF PER ROLE */}
            {formStep === 3 && (
              <div className="space-y-6">
                <div className="border-b border-white/10 pb-3">
                  <h3 className="text-sm font-black text-white">
                    Pengaturan Gaji Pokok &amp; Insentif Role
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">Tentukan skema gaji pokok dan komisi per pcs / paket untuk role yang telah dipilih.</p>
                </div>

                {/* Pengaturan Gaji Pokok */}
                <div className="p-4 sm:p-5 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-3">
                  <h4 className="text-xs font-bold text-[#25F4EE] flex items-center gap-1.5">
                    <span>💵 Skema Gaji Pokok</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">
                        Tipe Hitungan Gaji Pokok
                      </label>
                      <ThemedSelect
                        value={salaryType}
                        onChange={val => setSalaryType(val as SalaryType)}
                        title="Pilih Tipe Hitungan Gaji Pokok"
                        color="cyan"
                        options={[
                          { value: 'hourly', label: 'Per Jam (Cocok untuk Host Live)' },
                          { value: 'daily', label: 'Per Hari / Shift (Cocok untuk Admin / Sortir / Steam)' },
                          { value: 'monthly', label: 'Bulanan (Gaji Tetap)' },
                        ]}
                        className="w-full px-3 py-2.5 text-xs rounded-xl bg-[#161823] border border-white/10 text-white font-semibold"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">
                        Nominal Gaji Pokok (Rp)
                      </label>
                      <CommaNumberInput
                        value={salaryRate}
                        onChange={setSalaryRate}
                        className="w-full px-3 py-2.5 text-xs rounded-xl bg-[#161823] border border-white/10 text-white font-bold focus:border-[#25F4EE]"
                      />
                    </div>
                  </div>
                </div>

                {/* Pengaturan Insentif Per Role */}
                <div className="space-y-4">
                  <h4 className="text-xs font-bold text-zinc-300 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#25F4EE]" />
                    <span>Insentif / Komisi untuk Role yang Dipilih:</span>
                  </h4>

                  {selectedRoles.map(role => {
                    const config = incentiveMap[role] || { type: 'none', rate: 0, description: '' };
                    const isHostOrAdmin = role === 'host' || role === 'admin_toko';

                    return (
                      <div key={role} className="p-4 sm:p-5 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-4">
                        <div className="flex items-center justify-between border-b border-white/5 pb-2.5">
                          <span className="text-xs font-black text-white flex items-center gap-2">
                            <span>Insentif Role:</span>
                            <span className="text-[#25F4EE] bg-[#25F4EE]/10 px-2 py-0.5 rounded-lg border border-[#25F4EE]/30">
                              {roleLabels[role]}
                            </span>
                          </span>
                        </div>

                        {role === 'training' && (
                          <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/30 text-[11px] text-orange-200 leading-relaxed">
                            🎓 <strong>Aturan Insentif Training:</strong> Seluruh insentif dari akun/sesi Training (termasuk komisi jual/sortir/steam jika akun training bertugas) otomatis <strong>masuk ke gaji Trainer</strong> ({trainingTrainerName.trim() || 'pendamping yang dipilih saat presensi'}), bukan ke calon pegawai. Calon pegawai hanya menerima Gaji Pokok.
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                              Tipe Insentif
                            </label>
                            <ThemedSelect
                              value={config.type}
                              onChange={val => handleIncentiveChange(role, val as IncentiveType)}
                              title="Pilih Tipe Insentif"
                              color="cyan"
                              options={[
                                { value: 'none', label: 'Tanpa Insentif' },
                                ...(role === 'host' ? [
                                  { value: 'per_pcs_sold', label: 'Per Pcs Terjual Live' },
                                  { value: 'per_package_sold', label: 'Per Paket Terjual' },
                                ] : []),
                                ...(role === 'admin_toko' ? [
                                  { value: 'per_package_sold', label: 'Per Paket Dicatat & Packing' },
                                  { value: 'per_pcs_sold', label: 'Per Pcs Dicatat' },
                                ] : []),
                                ...((role === 'sortir' || role === 'steam') ? [
                                  { value: 'per_ball_pcs', label: 'Per Pcs Layak Jual (Reject Tidak Dihitung)' },
                                ] : []),
                                ...(role === 'bongkar_ball' ? [
                                  { value: 'per_bongkar_ball_input', label: 'Per Setiap Input Bongkar Ball' },
                                ] : []),
                                ...(role === 'assisten' ? [
                                  { value: 'per_ball_pcs', label: 'Per Pcs Isi Barang (Sortir / Bongkar / Steam)' },
                                ] : []),
                                ...(role === 'training' ? [
                                  { value: 'per_training_session', label: 'Per Sesi / Calon Hadir (Masuk ke Trainer)' },
                                  { value: 'per_pcs_sold', label: 'Per Pcs Terjual Live (Masuk ke Trainer)' },
                                  { value: 'per_package_sold', label: 'Per Paket Terjual (Masuk ke Trainer)' },
                                  { value: 'per_ball_pcs', label: 'Per Pcs Sortir / Steam Layak Jual (Masuk ke Trainer)' },
                                  { value: 'per_bongkar_ball_input', label: 'Per Setiap Input Bongkar Ball (Masuk ke Trainer)' },
                                ] : []),
                                { value: 'fixed_amount', label: role === 'training' ? 'Nominal Tetap (Flat) — Masuk ke Trainer' : 'Nominal Tetap (Flat)' },
                              ]}
                              className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/10 text-white font-semibold"
                            />
                          </div>

                          {config.type !== 'none' && !(role === 'host' && config.hasSeparateBundlingSatuan) && (
                            <div>
                              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                {config.type === 'fixed_amount'
                                  ? role === 'training'
                                    ? 'Nominal Insentif Trainer Flat (Rp)'
                                    : 'Nominal Komisi Flat (Rp)'
                                  : role === 'host'
                                    ? (config.type === 'per_pcs_sold' ? 'Tarif Komisi Dasar per Pcs Live (Rp)' : 'Tarif Komisi Dasar per Paket Live (Rp)')
                                    : role === 'admin_toko'
                                      ? (config.type === 'per_package_sold' ? 'Tarif per Paket Packing (Rp)' : 'Tarif per Pcs Dicatat (Rp)')
                                      : role === 'bongkar_ball'
                                        ? 'Tarif Komisi per Input Bongkar Ball (Rp)'
                                        : role === 'assisten'
                                          ? 'Tarif Dasar per Pcs Isi Barang (Rp)'
                                          : role === 'training'
                                            ? config.type === 'per_training_session'
                                              ? 'Tarif Trainer per Sesi / Calon Hadir (Rp)'
                                              : config.type === 'per_pcs_sold'
                                                ? 'Tarif Trainer per Pcs Terjual (Rp)'
                                                : config.type === 'per_package_sold'
                                                  ? 'Tarif Trainer per Paket Terjual (Rp)'
                                                  : config.type === 'per_bongkar_ball_input'
                                                    ? 'Tarif Trainer per Input Bongkar Ball (Rp)'
                                                    : 'Tarif Trainer per Pcs Sortir/Steam (Rp)'
                                            : 'Tarif Komisi (Rp)'}
                              </label>
                              <CommaNumberInput
                                value={config.rate}
                                onChange={val => handleIncentiveChange(role, config.type, val)}
                                className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/10 text-white font-bold focus:border-[#25F4EE]"
                              />
                            </div>
                          )}
                        </div>

                        {/* Opsi Extra Job Khusus Role Assisten */}
                        {role === 'assisten' && (
                          <div className="pt-3 border-t border-white/5 space-y-3">
                            <label className="flex items-center gap-2 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={Boolean(config.hasExtraJob)}
                                onChange={e => {
                                  const checked = e.target.checked;
                                  setIncentiveMap(prev => ({
                                    ...prev,
                                    assisten: {
                                      ...(prev.assisten || { type: 'none', rate: 0, description: '' }),
                                      hasExtraJob: checked,
                                      extraJobMode: prev.assisten?.extraJobMode || 'fixed_amount',
                                      extraJobFixedRate: prev.assisten?.extraJobFixedRate ?? 50000,
                                      extraJobPerItemRate: prev.assisten?.extraJobPerItemRate ?? 150,
                                      extraJobManualItemCount: prev.assisten?.extraJobManualItemCount ?? 0,
                                      extraJobOwnerAmount: prev.assisten?.extraJobOwnerAmount ?? 0,
                                      extraJobDescription: prev.assisten?.extraJobDescription || '',
                                    },
                                  }));
                                }}
                                className="w-4 h-4 rounded accent-sky-400"
                              />
                              <span className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                                Aktifkan Opsi Extra Job (Role Assisten)
                              </span>
                            </label>

                            {config.hasExtraJob && (
                              <div className="p-3.5 rounded-2xl bg-[#161823] border border-sky-500/30 space-y-3">
                                <div>
                                  <label className="block text-[11px] font-bold text-zinc-300 mb-2">
                                    Pilih Metode Hitungan Extra Job
                                  </label>
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                    {([
                                      { value: 'fixed_amount', label: 'Nominal Tetap', hint: 'Nominal tetap per periode / shift' },
                                      { value: 'per_item_count', label: 'Berdasarkan Isi Barang', hint: 'Tarif × jumlah pcs isi barang' },
                                      { value: 'owner_custom', label: 'Ketik Nominal Owner', hint: 'Nominal ditentukan langsung Owner' },
                                    ] as { value: AssistenExtraJobMode; label: string; hint: string }[]).map(opt => {
                                      const active = (config.extraJobMode || 'fixed_amount') === opt.value;
                                      return (
                                        <button
                                          key={opt.value}
                                          type="button"
                                          onClick={() =>
                                            setIncentiveMap(prev => ({
                                              ...prev,
                                              assisten: {
                                                ...(prev.assisten || { type: 'none', rate: 0, description: '' }),
                                                hasExtraJob: true,
                                                extraJobMode: opt.value,
                                              },
                                            }))
                                          }
                                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                                            active
                                              ? 'bg-sky-500/15 border-sky-400 text-white'
                                              : 'bg-[#0b0c10] border-white/10 text-zinc-400 hover:border-white/25'
                                          }`}
                                        >
                                          <div className="text-xs font-bold">{opt.label}</div>
                                          <div className="text-[10px] text-zinc-400 mt-0.5">{opt.hint}</div>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>

                                {(config.extraJobMode || 'fixed_amount') === 'fixed_amount' && (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                      <label className="block text-[11px] font-bold text-sky-300 mb-1">
                                        Nominal Tetap Extra Job (Rp)
                                      </label>
                                      <CommaNumberInput
                                        value={config.extraJobFixedRate || 0}
                                        onChange={val =>
                                          setIncentiveMap(prev => ({
                                            ...prev,
                                            assisten: {
                                              ...(prev.assisten || { type: 'none', rate: 0, description: '' }),
                                              extraJobFixedRate: val,
                                            },
                                          }))
                                        }
                                        className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-sky-500/30 text-sky-200 font-bold"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                        Catatan Tugas Extra Job (Opsional)
                                      </label>
                                      <input
                                        type="text"
                                        value={config.extraJobDescription || ''}
                                        onChange={e =>
                                          setIncentiveMap(prev => ({
                                            ...prev,
                                            assisten: {
                                              ...(prev.assisten || { type: 'none', rate: 0, description: '' }),
                                              extraJobDescription: e.target.value,
                                            },
                                          }))
                                        }
                                        placeholder="Contoh: Bantu beres gudang & packing"
                                        className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white"
                                      />
                                    </div>
                                  </div>
                                )}

                                {config.extraJobMode === 'per_item_count' && (
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                    <div>
                                      <label className="block text-[11px] font-bold text-sky-300 mb-1">
                                        Tarif per Pcs Isi Barang (Rp)
                                      </label>
                                      <CommaNumberInput
                                        value={config.extraJobPerItemRate || 0}
                                        onChange={val =>
                                          setIncentiveMap(prev => ({
                                            ...prev,
                                            assisten: {
                                              ...(prev.assisten || { type: 'none', rate: 0, description: '' }),
                                              extraJobPerItemRate: val,
                                            },
                                          }))
                                        }
                                        className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-sky-500/30 text-sky-200 font-bold"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                                        Isi Barang Manual Tambahan (Pcs, Opsional)
                                      </label>
                                      <input
                                        type="number"
                                        min="0"
                                        value={config.extraJobManualItemCount || 0}
                                        onChange={e =>
                                          setIncentiveMap(prev => ({
                                            ...prev,
                                            assisten: {
                                              ...(prev.assisten || { type: 'none', rate: 0, description: '' }),
                                              extraJobManualItemCount: Number(e.target.value) || 0,
                                            },
                                          }))
                                        }
                                        className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white font-bold"
                                      />
                                      <p className="text-[10px] text-zinc-500 mt-1">
                                        Otomatis menjumlahkan isi barang dari catatan Bongkar/Sortir/Steam + manual ini.
                                      </p>
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                        Catatan Tugas Extra Job (Opsional)
                                      </label>
                                      <input
                                        type="text"
                                        value={config.extraJobDescription || ''}
                                        onChange={e =>
                                          setIncentiveMap(prev => ({
                                            ...prev,
                                            assisten: {
                                              ...(prev.assisten || { type: 'none', rate: 0, description: '' }),
                                              extraJobDescription: e.target.value,
                                            },
                                          }))
                                        }
                                        placeholder="Contoh: Cek isi barang ball"
                                        className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white"
                                      />
                                    </div>
                                  </div>
                                )}

                                {config.extraJobMode === 'owner_custom' && (
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <div>
                                      <label className="block text-[11px] font-bold text-sky-300 mb-1">
                                        Ketik Nominal Extra Job Ditentukan Owner (Rp)
                                      </label>
                                      <CommaNumberInput
                                        value={config.extraJobOwnerAmount || 0}
                                        onChange={val =>
                                          setIncentiveMap(prev => ({
                                            ...prev,
                                            assisten: {
                                              ...(prev.assisten || { type: 'none', rate: 0, description: '' }),
                                              extraJobOwnerAmount: val,
                                            },
                                          }))
                                        }
                                        className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-sky-500/30 text-sky-200 font-bold"
                                      />
                                      <p className="text-[10px] text-zinc-500 mt-1">
                                        Nominal ini juga dapat langsung diketik/ubah Owner saat presensi atau di Rincian Gaji.
                                      </p>
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                                        Keterangan Extra Job (Opsional)
                                      </label>
                                      <input
                                        type="text"
                                        value={config.extraJobDescription || ''}
                                        onChange={e =>
                                          setIncentiveMap(prev => ({
                                            ...prev,
                                            assisten: {
                                              ...(prev.assisten || { type: 'none', rate: 0, description: '' }),
                                              extraJobDescription: e.target.value,
                                            },
                                          }))
                                        }
                                        placeholder="Contoh: Tambahan lembur event / tugas khusus"
                                        className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white"
                                      />
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Pengaturan Terpisah Satuan & Bundling untuk Host */}
                        {role === 'host' && (
                          <div className="pt-3 border-t border-white/5 space-y-3">
                            <label className="flex items-center gap-2 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={Boolean(config.hasSeparateBundlingSatuan)}
                                onChange={e => {
                                  const checked = e.target.checked;
                                  setIncentiveMap(prev => ({
                                    ...prev,
                                    host: {
                                      ...(prev.host || { type: 'per_pcs_sold', rate: 1000, description: '' }),
                                      hasSeparateBundlingSatuan: checked,
                                      satuanRate: prev.host?.satuanRate || 1000,
                                      satuanIncentiveType: prev.host?.satuanIncentiveType || 'per_pcs_sold',
                                      bundlingRate: prev.host?.bundlingRate || 2500,
                                      bundlingIncentiveType: prev.host?.bundlingIncentiveType || 'per_package_sold',
                                    }
                                  }));
                                }}
                                className="w-4 h-4 rounded accent-[#25F4EE]"
                              />
                              <span className="text-xs font-bold text-[#25F4EE] flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5 text-[#25F4EE]" />
                                Pisahkan Perhitungan Insentif Penjualan Satuan &amp; Bundling
                              </span>
                            </label>

                            {config.hasSeparateBundlingSatuan && (
                              <div className="p-3.5 rounded-2xl bg-[#161823] border border-[#25F4EE]/30 space-y-3">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  {/* Bundling */}
                                  <div className="p-3 rounded-xl bg-[#0b0c10] border border-white/5 space-y-2">
                                    <span className="text-xs font-bold text-amber-300">📦 Insentif Bundling</span>
                                    <CommaNumberInput
                                      value={config.bundlingRate || 2500}
                                      onChange={val => {
                                        setIncentiveMap(prev => ({
                                          ...prev,
                                          host: {
                                            ...prev.host!,
                                            bundlingRate: val,
                                          }
                                        }));
                                      }}
                                      className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/10 text-amber-300 font-bold focus:border-[#25F4EE]"
                                    />
                                  </div>

                                  {/* Satuan */}
                                  <div className="p-3 rounded-xl bg-[#0b0c10] border border-white/5 space-y-2">
                                    <span className="text-xs font-bold text-[#25F4EE]">🏷️ Insentif Satuan</span>
                                    <CommaNumberInput
                                      value={config.satuanRate || 1000}
                                      onChange={val => {
                                        setIncentiveMap(prev => ({
                                          ...prev,
                                          host: {
                                            ...prev.host!,
                                            satuanRate: val,
                                          }
                                        }));
                                      }}
                                      className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/10 text-[#25F4EE] font-bold focus:border-[#25F4EE]"
                                    />
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {/* Tier Rule */}
                        {config.type !== 'none' && isHostOrAdmin && (
                          <div className="pt-3 border-t border-white/5 space-y-3">
                            <label className="flex items-center gap-2 cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={Boolean(config.hasTierRule)}
                                onChange={e => handleIncentiveChange(role, config.type, undefined, undefined, e.target.checked)}
                                className="w-4 h-4 rounded accent-[#25F4EE]"
                              />
                              <span className="text-xs font-bold text-[#25F4EE] flex items-center gap-1.5">
                                <Sparkles className="w-3.5 h-3.5 text-[#25F4EE]" />
                                Aktifkan Skema Insentif Berjenjang (Tier Target Penjualan)
                              </span>
                            </label>

                            {config.hasTierRule && (
                              <div className="p-3.5 rounded-xl bg-[#161823] border border-[#25F4EE]/30 space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                  <div>
                                    <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                                      Target Minimal (Paket)
                                    </label>
                                    <input
                                      type="number"
                                      min="1"
                                      value={config.tierThresholdPackages || 15}
                                      onChange={e => handleIncentiveChange(role, config.type, undefined, undefined, true, Number(e.target.value))}
                                      className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white font-bold"
                                    />
                                  </div>

                                  <div>
                                    <label className="block text-[11px] font-bold text-amber-300 mb-1">
                                      Tier Bundling (Rp)
                                    </label>
                                    <CommaNumberInput
                                      value={config.tierRateBundling || config.tierRate || 3000}
                                      onChange={val => handleIncentiveChange(role, config.type, undefined, undefined, true, undefined, undefined, undefined, val, undefined)}
                                      className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-amber-300 font-bold"
                                    />
                                  </div>

                                  <div>
                                    <label className="block text-[11px] font-bold text-[#25F4EE] mb-1">
                                      Tier Satuan (Rp)
                                    </label>
                                    <CommaNumberInput
                                      value={config.tierRateSatuan || 1500}
                                      onChange={val => handleIncentiveChange(role, config.type, undefined, undefined, true, undefined, undefined, undefined, undefined, val)}
                                      className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-[#25F4EE] font-bold"
                                    />
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TAHAP 4: BONUS TARGET & KONFIRMASI SIMPAN */}
            {formStep === 4 && (
              <div className="space-y-6">
                <div className="border-b border-white/10 pb-3">
                  <h3 className="text-sm font-black text-white">
                    Bonus Target Tambahan &amp; Konfirmasi Simpan
                  </h3>
                  <p className="text-xs text-zinc-400 mt-1">Aturan bonus tambahan pencapaian target toko dan ringkasan data sebelum disimpan.</p>
                </div>

                {/* Bonus Rangkap Role */}
                {selectedRoles.length > 1 && (
                  <div className="p-4 sm:p-5 rounded-2xl bg-[#0b0c10] border border-purple-500/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black text-white flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px]">Multi-Role</span>
                        <span>Bonus Rangkap Role Penjualan Paket</span>
                      </h4>
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={multiRoleActive}
                          onChange={e => setMultiRoleActive(e.target.checked)}
                          className="w-4 h-4 rounded accent-purple-400"
                        />
                        <span className="text-xs font-bold text-purple-300">{multiRoleActive ? 'Aktif' : 'Nonaktif'}</span>
                      </label>
                    </div>

                    {multiRoleActive && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                        <div>
                          <label className="block text-[11px] font-bold text-zinc-300 mb-1">Target Paket</label>
                          <input
                            type="number"
                            min="1"
                            value={multiRoleThreshold}
                            onChange={e => setMultiRoleThreshold(Number(e.target.value))}
                            className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/10 text-white font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-zinc-300 mb-1">Nominal Benefit (Rp)</label>
                          <CommaNumberInput
                            value={multiRoleBenefitValue}
                            onChange={setMultiRoleBenefitValue}
                            className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/10 text-purple-300 font-bold"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Bonus Omzet Bulanan */}
                <div className="p-4 sm:p-5 rounded-2xl bg-[#0b0c10] border border-amber-500/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black text-white flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">Monthly Target</span>
                      <span>Bonus Pencapaian Target Omzet Bulanan</span>
                    </h4>
                    <label className="flex items-center gap-2 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={monthlyBonusActive}
                        onChange={e => setMonthlyBonusActive(e.target.checked)}
                        className="w-4 h-4 rounded accent-amber-400"
                      />
                      <span className="text-xs font-bold text-amber-300">{monthlyBonusActive ? 'Aktif' : 'Nonaktif'}</span>
                    </label>
                  </div>

                  {monthlyBonusActive && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-300 mb-1">Target Omzet (Rp)</label>
                        <CommaNumberInput
                          value={monthlyTargetOmzet}
                          onChange={setMonthlyTargetOmzet}
                          className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/10 text-amber-300 font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-300 mb-1">Persentase Bonus (%)</label>
                        <input
                          type="number"
                          step="0.1"
                          value={monthlyBonusValue}
                          onChange={e => setMonthlyBonusValue(parseFloat(e.target.value) || 0)}
                          className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/10 text-amber-300 font-bold"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Ringkasan Konfirmasi */}
                <div className="p-4 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-2 text-xs">
                  <div className="text-zinc-400 font-bold mb-1">📋 Ringkasan Data Pegawai:</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-zinc-300">
                    <div>Nama: <strong className="text-white block">{name || '-'}</strong></div>
                    <div>Username: <strong className="text-[#25F4EE] block font-mono">@{username || '-'}</strong></div>
                    <div>Role: <strong className="text-white block">{selectedRoles.map(r => roleLabels[r]).join(', ') || '-'}</strong></div>
                    <div>Gaji Pokok: <strong className="text-emerald-400 block">{formatRupiah(salaryRate)}</strong></div>
                  </div>
                </div>
              </div>
            )}

            {/* Stepper Navigation Buttons */}
            <div className="flex items-center justify-between pt-4 border-t border-white/10">
              {formStep > 1 ? (
                <button
                  type="button"
                  onClick={handlePrevStep}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-zinc-200 transition cursor-pointer"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Tahap Sebelumnya</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleCancelEdit}
                  className="px-3 py-1.5 rounded-xl bg-[#FE2C55]/15 hover:bg-[#FE2C55]/25 border border-[#FE2C55]/30 text-[#FE2C55] transition cursor-pointer flex items-center gap-1.5 text-xs font-bold"
                  title="Kembali ke Daftar"
                  aria-label="Kembali ke Daftar"
                >
                  <ArrowLeft className="w-4 h-4 text-[#FE2C55] stroke-[2.5]" />
                  <span>Batal</span>
                </button>
              )}

              {formStep < 4 ? (
                <button
                  type="button"
                  onClick={handleNextStep}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-2xl bg-[#25F4EE] text-black text-xs font-black shadow-lg shadow-[#25F4EE]/20 hover:bg-[#25F4EE]/90 transition cursor-pointer"
                >
                  <span>Selanjutnya</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  id="btn-submit-employee"
                  type="submit"
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-[#FE2C55] text-white text-xs font-black shadow-lg shadow-[#FE2C55]/30 hover:bg-[#FE2C55]/90 active:scale-98 transition cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{editingId ? 'Simpan Perubahan Pegawai' : 'Daftarkan Pegawai Sekarang'}</span>
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {/* Modal Buatkan Password Baru untuk Pegawai (saat pegawai lupa password) */}
      {resetModalEmp && (
        <div className="fixed inset-0 z-[9990] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="holographic-modal relative w-full max-w-md p-6 sm:p-7 shadow-2xl text-white font-sans">
            <div className="hologram-corner-tl" />
            <div className="hologram-corner-tr" />
            <div className="hologram-corner-bl" />
            <div className="hologram-corner-br" />

            <button
              type="button"
              onClick={() => setResetModalEmp(null)}
              className="absolute top-5 right-5 p-2 rounded-full bg-white/5 hover:bg-white/10 text-zinc-400 hover:text-white transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="flex items-center gap-3 mb-5 border-b border-white/10 pb-4">
              <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shadow-inner">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-black text-white flex items-center gap-2">
                  <span>Buat Password Baru</span>
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-bold">
                    Permintaan Pegawai
                  </span>
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Pegawai lupa password dan meminta password baru
                </p>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!resetModalNewPass.trim() || resetModalNewPass.length < 3) {
                  onNotify('Password baru minimal 3 karakter.', 'error');
                  return;
                }
                try {
                  const updatedEmp: Employee = {
                    ...resetModalEmp,
                    password: resetModalNewPass.trim(),
                  };
                  StorageService.addOrUpdateEmployee(updatedEmp);
                  loadData();
                  SoundFx.playSuccessSound();
                  onNotify(`Password baru untuk pegawai @${resetModalEmp.username} (${resetModalEmp.name}) berhasil disimpan!`, 'success');
                  setResetModalEmp(null);
                } catch (err: any) {
                  onNotify('Gagal mengubah password: ' + (err?.message || 'Kesalahan sistem'), 'error');
                }
              }}
              className="space-y-4"
            >
              <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 text-xs text-zinc-300 space-y-2">
                <div className="flex items-center gap-2">
                  <Store className="w-4 h-4 text-[#25F4EE]" />
                  <span>Nama Toko: <strong className="text-white">{currentUser.storeName}</strong></span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>Pegawai: <strong className="text-white">{resetModalEmp.name}</strong> • Username: <strong className="text-[#25F4EE]">@{resetModalEmp.username}</strong></span>
                </div>
                <p className="text-[11px] text-zinc-400 pt-1 border-t border-white/5">
                  🔒 Password lama pegawai dirahasiakan demi privasi. Buatkan password baru di bawah ini lalu sampaikan kepada pegawai yang bersangkutan.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-300 mb-1">
                  Password Baru untuk Pegawai <span className="text-[#FE2C55]">*</span>
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-500">
                    <Lock className="w-4 h-4" />
                  </div>
                  <input
                    type={showResetModalPass ? 'text' : 'password'}
                    required
                    value={resetModalNewPass}
                    onChange={e => setResetModalNewPass(e.target.value)}
                    placeholder="Minimal 3 karakter"
                    className="w-full pl-9 pr-10 py-2.5 text-xs rounded-xl bg-[#0b0c10] border border-white/15 text-white placeholder-zinc-500 focus:border-amber-400 transition"
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={() => setShowResetModalPass(!showResetModalPass)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-zinc-400 hover:text-white cursor-pointer"
                  >
                    {showResetModalPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetModalEmp(null)}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-zinc-400 hover:text-white bg-white/5 hover:bg-white/10 border border-white/10 transition cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-black text-black bg-amber-400 hover:bg-amber-300 shadow-md shadow-amber-400/20 active:scale-95 transition cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Simpan Password Baru</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal for CRUD Pegawai */}
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        type={confirmModal.type}
        confirmText={confirmModal.confirmText}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal(prev => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
};
