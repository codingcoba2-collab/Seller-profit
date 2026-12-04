import React, { useState, useEffect } from 'react';
import { StorageService } from '../services/storage';
import { registerSubViewBackHandler } from '../services/navigation';
import {
  Employee,
  UserRole,
  SalaryType,
  IncentiveType,
  CurrentUser,
  IncentiveConfig,
  TierCalculationMode,
  AssistenExtraJobMode,
  RoleSalaryIncentiveConfig,
} from '../types';
import {
  formatRupiah,
  roleLabels,
  assistenExtraJobModeLabels,
} from '../utils/formatters';
import { resolveSortirComponentRates } from '../utils/incentiveCalculator';
import { CommaNumberInput } from '../components/CommaNumberInput';
import {
  Users,
  Trash2,
  Edit3,
  CheckCircle2,
  ArrowLeft,
  UserPlus,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Lock,
  Eye,
  EyeOff,
  Store,
  X,
  KeyRound,
  Settings,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Check,
  RefreshCw,
} from 'lucide-react';
import { ConfirmModal, ConfirmActionType } from '../components/ConfirmModal';
import { SoundFx } from '../services/soundFx';
import { ThemedSelect } from '../components/ThemedSelect';

interface RoleManagementViewProps {
  currentUser: CurrentUser;
  onBackToDashboard: () => void;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const ALL_ROLES: UserRole[] = [
  'host',
  'admin_toko',
  'sortir',
  'steam',
  'bongkar_ball',
  'assisten',
  'training',
  'manager',
  'investor',
  'owner',
];

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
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

function formatIncentiveSummary(role: UserRole, cfg?: IncentiveConfig): string {
  if (!cfg) return 'Tanpa Insentif';

  if (role === 'host') {
    if (cfg.type === 'none' && !cfg.hasSeparateBundlingSatuan) return 'Tanpa Insentif';
    let base = '';
    if (cfg.hasSeparateBundlingSatuan) {
      const sUnit =
        cfg.satuanIncentiveType === 'per_package_sold'
          ? 'paket'
          : cfg.satuanIncentiveType === 'percentage'
            ? '%'
            : 'pcs';
      const bUnit =
        cfg.bundlingIncentiveType === 'per_pcs_sold'
          ? 'pcs'
          : cfg.bundlingIncentiveType === 'percentage'
            ? '%'
            : 'paket';
      const sVal =
        cfg.satuanIncentiveType === 'percentage'
          ? `${cfg.satuanRate || 0}%`
          : formatRupiah(cfg.satuanRate || cfg.rate || 0);
      const bVal =
        cfg.bundlingIncentiveType === 'percentage'
          ? `${cfg.bundlingRate || 0}%`
          : formatRupiah(cfg.bundlingRate || cfg.rate || 0);
      base = `Satuan ${sVal}/${sUnit} • Bundling ${bVal}/${bUnit}`;
    } else if (cfg.type === 'fixed_amount') {
      base = `Flat ${formatRupiah(cfg.rate || 0)}`;
    } else {
      base = `${formatRupiah(cfg.rate || 0)} / ${cfg.type === 'per_package_sold' ? 'paket' : 'pcs'}`;
    }
    if (cfg.hasTierRule) {
      base += ` + Tier ≥${cfg.tierThresholdPackages || 15} pkt`;
    }
    return base;
  }

  if (role === 'admin_toko') {
    if (cfg.type === 'none') return 'Tanpa Insentif';
    let base =
      cfg.type === 'fixed_amount'
        ? `Flat ${formatRupiah(cfg.rate || 0)}`
        : `${formatRupiah(cfg.rate || 0)} / ${cfg.type === 'per_pcs_sold' ? 'pcs' : 'paket'}`;
    if (cfg.hasTierRule) {
      base += ` + Tier ≥${cfg.tierThresholdPackages || 15} pkt`;
    }
    return base;
  }

  if (role === 'sortir') {
    if (cfg.type === 'none') return 'Tanpa Insentif';
    if (cfg.type === 'fixed_amount') return `Flat ${formatRupiah(cfg.rate || 0)}`;
    const { ukurRate, sortirRate, setUpRate, totalRate, hasComponentRates } =
      resolveSortirComponentRates(cfg);
    if (hasComponentRates) {
      return `Ukur ${formatRupiah(ukurRate)} • Sortir ${formatRupiah(sortirRate)} • Set Up ${formatRupiah(setUpRate)} (Total ${formatRupiah(totalRate)}/pcs)`;
    }
    return `${formatRupiah(cfg.rate || 0)} / pcs layak`;
  }

  if (role === 'steam') {
    if (cfg.type === 'none') return 'Tanpa Insentif';
    if (cfg.type === 'fixed_amount') return `Flat ${formatRupiah(cfg.rate || 0)}`;
    return `${formatRupiah(cfg.rate || 0)} / pcs layak`;
  }

  if (role === 'bongkar_ball') {
    if (cfg.type === 'none') return 'Tanpa Insentif';
    if (cfg.type === 'fixed_amount') return `Flat ${formatRupiah(cfg.rate || 0)}`;
    return `${formatRupiah(cfg.rate || 0)} / input ball`;
  }

  if (role === 'assisten') {
    const parts: string[] = [];
    if (cfg.type === 'per_ball_pcs') {
      parts.push(`${formatRupiah(cfg.rate || 0)} / pcs isi`);
    } else if (cfg.type === 'fixed_amount') {
      parts.push(`Flat ${formatRupiah(cfg.rate || 0)}`);
    }
    if (cfg.hasExtraJob) {
      const mode = cfg.extraJobMode || 'fixed_amount';
      if (mode === 'fixed_amount') {
        parts.push(`Extra Job ${formatRupiah(cfg.extraJobFixedRate || 0)}`);
      } else if (mode === 'per_item_count') {
        parts.push(`Extra Job ${formatRupiah(cfg.extraJobPerItemRate || 0)}/pcs`);
      } else {
        parts.push(`Extra Job Nominal Owner`);
      }
    }
    return parts.length > 0 ? parts.join(' + ') : 'Tanpa Insentif';
  }

  if (role === 'training') {
    if (cfg.type === 'none') return 'Tanpa Insentif';
    if (cfg.type === 'fixed_amount') return `Flat ${formatRupiah(cfg.rate || 0)} (ke Trainer)`;
    const unit =
      cfg.type === 'per_training_session'
        ? 'sesi'
        : cfg.type === 'per_pcs_sold'
          ? 'pcs live'
          : cfg.type === 'per_package_sold'
            ? 'paket'
            : cfg.type === 'per_bongkar_ball_input'
              ? 'input ball'
              : 'pcs sortir/steam';
    return `${formatRupiah(cfg.rate || 0)} / ${unit} (ke Trainer)`;
  }

  if (cfg.type === 'fixed_amount' && (cfg.rate || 0) > 0) {
    return `Flat ${formatRupiah(cfg.rate || 0)}`;
  }

  return 'Tanpa Insentif';
}

export const RoleManagementView: React.FC<RoleManagementViewProps> = ({
  currentUser,
  onNotify,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'form' | 'role_config'>('list');
  const [listTab, setListTab] = useState<'employees' | 'role_settings'>('employees');
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [roleConfigs, setRoleConfigs] = useState<Record<UserRole, RoleSalaryIncentiveConfig>>(() =>
    StorageService.getRoleConfigs(currentUser.storeId)
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [initialUsername, setInitialUsername] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

  // Role Preset Editor State
  const [editingRole, setEditingRole] = useState<UserRole>('host');
  const [roleDraftSalaryType, setRoleDraftSalaryType] = useState<SalaryType>('hourly');
  const [roleDraftSalaryRate, setRoleDraftSalaryRate] = useState<number>(35000);
  const [roleDraftIncentive, setRoleDraftIncentive] = useState<IncentiveConfig>({
    type: 'none',
    rate: 0,
    description: '',
  });
  const [syncRoleToExistingEmployees, setSyncRoleToExistingEmployees] = useState<boolean>(true);

  useEffect(() => {
    if (viewMode === 'form' || viewMode === 'role_config') {
      registerSubViewBackHandler(() => {
        if (viewMode === 'role_config') {
          setListTab('role_settings');
        }
        setEditingId(null);
        setViewMode('list');
        return true;
      });
    } else {
      registerSubViewBackHandler(null);
    }
    return () => registerSubViewBackHandler(null);
  }, [viewMode]);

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

  // Employee Form State
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isChangingPasswordInForm, setIsChangingPasswordInForm] = useState(false);
  const [newPasswordInForm, setNewPasswordInForm] = useState('');
  const [selectedRoles, setSelectedRoles] = useState<UserRole[]>(['host']);
  const [baseSalaryRole, setBaseSalaryRole] = useState<UserRole>('host');
  const [useCustomOverride, setUseCustomOverride] = useState<boolean>(false);
  const [showAdvancedPanel, setShowAdvancedPanel] = useState<boolean>(false);
  const [salaryType, setSalaryType] = useState<SalaryType>('hourly');
  const [salaryRate, setSalaryRate] = useState<number>(35000);
  const [trainingTraineeNames, setTrainingTraineeNames] = useState<string[]>(['']);
  const [trainingTrainerId, setTrainingTrainerId] = useState('');
  const [trainingTrainerName, setTrainingTrainerName] = useState('');

  // Modal Buatkan Password Baru untuk Pegawai
  const [resetModalEmp, setResetModalEmp] = useState<Employee | null>(null);
  const [resetModalNewPass, setResetModalNewPass] = useState('');
  const [showResetModalPass, setShowResetModalPass] = useState(false);

  // Per-employee Incentive Map (used when useCustomOverride is enabled, synced from roleConfigs otherwise)
  const [incentiveMap, setIncentiveMap] = useState<{ [key in UserRole]?: IncentiveConfig }>({});

  // Multi-Role Sales Bonus Rule State
  const [multiRoleActive, setMultiRoleActive] = useState(false);
  const [multiRoleThreshold, setMultiRoleThreshold] = useState<number>(100);
  const [multiRoleBenefitType, setMultiRoleBenefitType] = useState<
    'bonus_per_package' | 'bonus_per_pcs' | 'hourly_rate_override' | 'fixed_amount'
  >('bonus_per_package');
  const [multiRoleBenefitValue, setMultiRoleBenefitValue] = useState<number>(500);
  const [multiRoleDesc, setMultiRoleDesc] = useState(
    'Bonus tambahan rangkap role saat capai target penjualan'
  );

  // Monthly Omzet Bonus Rule State
  const [monthlyBonusActive, setMonthlyBonusActive] = useState(false);
  const [monthlyTargetOmzet, setMonthlyTargetOmzet] = useState<number>(100000000);
  const [monthlyBonusType, setMonthlyBonusType] = useState<
    'percentage' | 'percentage_laba_bersih' | 'fixed'
  >('percentage');
  const [monthlyBonusValue, setMonthlyBonusValue] = useState<number>(1.0);
  const [monthlyBonusDesc, setMonthlyBonusDesc] = useState('Bonus pencapaian omzet bulanan toko');

  const loadData = () => {
    const list = StorageService.getEmployees(currentUser.storeId);
    setEmployees(list);
    const configs = StorageService.getRoleConfigs(currentUser.storeId);
    setRoleConfigs(configs);
  };

  useEffect(() => {
    loadData();
    const unsub = StorageService.subscribe((key) => {
      if (
        key === 'employees' ||
        key === 'stores_and_employees' ||
        key === 'stores' ||
        key === 'all'
      ) {
        loadData();
      }
    });
    return () => unsub();
  }, [currentUser.storeId]);

  const buildIncentiveMapFromRoleConfigs = (
    cfgs: Record<UserRole, RoleSalaryIncentiveConfig>
  ): { [key in UserRole]?: IncentiveConfig } => {
    const map: { [key in UserRole]?: IncentiveConfig } = {};
    ALL_ROLES.forEach((r) => {
      map[r] = JSON.parse(JSON.stringify(cfgs[r].incentiveConfig));
    });
    return map;
  };

  const applyRolePresetsToFormState = (roles: UserRole[], preferredBase?: UserRole) => {
    const resolved = StorageService.resolveEmployeeCompensationFromRoles(
      currentUser.storeId,
      roles,
      preferredBase
    );
    setBaseSalaryRole(resolved.baseSalaryRole);
    setSalaryType(resolved.salaryType);
    setSalaryRate(resolved.salaryRate);
    setIncentiveMap((prev) => ({
      ...buildIncentiveMapFromRoleConfigs(roleConfigs),
      ...prev,
      ...resolved.incentiveConfigs,
    }));
  };

  const toggleRole = (role: UserRole) => {
    let nextRoles: UserRole[];
    if (selectedRoles.includes(role)) {
      if (selectedRoles.length === 1) return;
      nextRoles = selectedRoles.filter((r) => r !== role);
    } else {
      nextRoles = [...selectedRoles, role];
    }
    setSelectedRoles(nextRoles);

    const nextBase = nextRoles.includes(baseSalaryRole) ? baseSalaryRole : nextRoles[0];
    setBaseSalaryRole(nextBase);

    if (!useCustomOverride) {
      applyRolePresetsToFormState(nextRoles, nextBase);
    }
  };

  const handleSelectBaseSalaryRole = (role: UserRole) => {
    setBaseSalaryRole(role);
    if (!useCustomOverride) {
      const rc = roleConfigs[role];
      if (rc) {
        setSalaryType(rc.salaryType);
        setSalaryRate(rc.salaryRate);
      }
    }
  };

  const handleOpenRoleConfig = (role: UserRole) => {
    const currentCfg = roleConfigs[role] || StorageService.getRoleConfigs(currentUser.storeId)[role];
    setEditingRole(role);
    setRoleDraftSalaryType(currentCfg.salaryType);
    setRoleDraftSalaryRate(currentCfg.salaryRate);
    setRoleDraftIncentive(JSON.parse(JSON.stringify(currentCfg.incentiveConfig)));
    setSyncRoleToExistingEmployees(true);
    setViewMode('role_config');
  };

  const handleSaveRoleConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const affectedCount = employees.filter(
      (emp) => emp.roles?.includes(editingRole) && !emp.useCustomSalaryOverride
    ).length;

    const executeSaveRole = () => {
      setConfirmModal((prev) => ({ ...prev, isOpen: false }));
      try {
        const cleanConfig: RoleSalaryIncentiveConfig = {
          role: editingRole,
          salaryType: roleDraftSalaryType,
          salaryRate: Number(roleDraftSalaryRate) || 0,
          incentiveConfig: sanitizeIncentiveConfig(editingRole, roleDraftIncentive),
        };
        const synced = StorageService.saveRoleConfig(currentUser.storeId, editingRole, cleanConfig, {
          syncExistingEmployees: syncRoleToExistingEmployees,
        });
        loadData();
        SoundFx.playSuccessSound();
        if (syncRoleToExistingEmployees && synced > 0) {
          onNotify(
            `Settingan role ${roleLabels[editingRole]} disimpan & diperbarui ke ${synced} pegawai!`,
            'success'
          );
        } else {
          onNotify(`Settingan gaji & insentif role ${roleLabels[editingRole]} berhasil disimpan!`, 'success');
        }
        setListTab('role_settings');
        setViewMode('list');
      } catch (err: any) {
        onNotify('Gagal menyimpan settingan role: ' + (err?.message || 'Terjadi gangguan.'), 'error');
      }
    };

    setConfirmModal({
      isOpen: true,
      title: `Simpan Settingan Role ${roleLabels[editingRole]}`,
      message:
        syncRoleToExistingEmployees && affectedCount > 0
          ? `Simpan tarif gaji pokok (${formatRupiah(roleDraftSalaryRate)} / ${roleDraftSalaryType === 'hourly' ? 'Jam' : 'Hari'}) & insentif role ${roleLabels[editingRole]}? Perubahan ini juga akan diterapkan ke ${affectedCount} pegawai dengan role ini.`
          : `Simpan tarif gaji pokok (${formatRupiah(roleDraftSalaryRate)} / ${roleDraftSalaryType === 'hourly' ? 'Jam' : 'Hari'}) & insentif untuk role ${roleLabels[editingRole]}?`,
      type: 'save',
      confirmText: 'Ya, Simpan Settingan Role',
      onConfirm: executeSaveRole,
    });
  };

  const sanitizeIncentiveConfig = (r: UserRole, cfg: IncentiveConfig): IncentiveConfig => {
    const hasSeparate = Boolean(cfg.hasSeparateBundlingSatuan);
    const fallbackRate = Number(cfg.rate) || 0;
    const sRate = hasSeparate ? Number(cfg.satuanRate) || fallbackRate : fallbackRate;
    const bRate = hasSeparate ? Number(cfg.bundlingRate) || fallbackRate : fallbackRate;
    const sType = hasSeparate
      ? cfg.satuanIncentiveType || 'per_pcs_sold'
      : cfg.type === 'per_package_sold'
        ? 'per_package_sold'
        : 'per_pcs_sold';
    const bType = hasSeparate
      ? cfg.bundlingIncentiveType || 'per_package_sold'
      : cfg.type === 'per_pcs_sold'
        ? 'per_pcs_sold'
        : 'per_package_sold';

    const configObj: IncentiveConfig = {
      type: cfg.type,
      rate: cfg.type === 'none' ? 0 : hasSeparate ? sRate : fallbackRate,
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

    if (r === 'sortir') {
      const rates = resolveSortirComponentRates(cfg);
      configObj.sortirUkurRate = rates.ukurRate;
      configObj.sortirSortirRate = rates.sortirRate;
      configObj.sortirSetUpRate = rates.setUpRate;
      if (cfg.type === 'per_ball_pcs') {
        configObj.rate = rates.totalRate;
      }
    }

    return configObj;
  };

  const handleEmployeeIncentiveChange = (
    role: UserRole,
    type: IncentiveType,
    rate?: number,
    description?: string,
    hasTierRule?: boolean,
    tierThresholdPackages?: number,
    tierRate?: number,
    tierCalculationMode?: TierCalculationMode,
    tierRateBundling?: number,
    tierRateSatuan?: number
  ) => {
    setIncentiveMap((prev) => {
      const cur = prev[role] || roleConfigs[role]?.incentiveConfig || { type: 'none', rate: 0, description: '' };
      const effectiveBundling =
        tierRateBundling !== undefined
          ? tierRateBundling
          : tierRate !== undefined
            ? tierRate
            : cur.tierRateBundling || cur.tierRate || 3000;
      const effectiveSatuan =
        tierRateSatuan !== undefined
          ? tierRateSatuan
          : cur.tierRateSatuan || (cur.tierRate ? Math.round(cur.tierRate / 2) : 1500);

      return {
        ...prev,
        [role]: {
          ...cur,
          type,
          rate: rate !== undefined ? rate : cur.rate,
          description: description !== undefined ? description : cur.description,
          hasTierRule: hasTierRule !== undefined ? hasTierRule : cur.hasTierRule,
          tierThresholdPackages:
            tierThresholdPackages !== undefined
              ? tierThresholdPackages
              : cur.tierThresholdPackages || 15,
          tierRate: effectiveBundling,
          tierRateBundling: effectiveBundling,
          tierRateSatuan: effectiveSatuan,
          tierCalculationMode:
            tierCalculationMode !== undefined
              ? tierCalculationMode
              : cur.tierCalculationMode || 'excess_only',
        },
      };
    });
  };

  const resetForm = () => {
    const latestConfigs = StorageService.getRoleConfigs(currentUser.storeId);
    setRoleConfigs(latestConfigs);
    setEditingId(null);
    setInitialUsername('');
    setName('');
    setUsername('');
    setPassword('');
    const defaultRoles: UserRole[] = ['host'];
    setSelectedRoles(defaultRoles);
    setBaseSalaryRole('host');
    setUseCustomOverride(false);
    setShowAdvancedPanel(false);

    const resolved = StorageService.resolveEmployeeCompensationFromRoles(
      currentUser.storeId,
      defaultRoles,
      'host'
    );
    setSalaryType(resolved.salaryType);
    setSalaryRate(resolved.salaryRate);
    setIncentiveMap(buildIncentiveMapFromRoleConfigs(latestConfigs));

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
    setIsChangingPasswordInForm(false);
    setNewPasswordInForm('');
  };

  const handleEdit = (emp: Employee) => {
    const latestConfigs = StorageService.getRoleConfigs(currentUser.storeId);
    setRoleConfigs(latestConfigs);
    setEditingId(emp.id);
    setInitialUsername(emp.username || '');
    setName(emp.name);
    setUsername(emp.username);
    setPassword('');
    setIsChangingPasswordInForm(false);
    setNewPasswordInForm('');
    const empRoles = emp.roles?.length ? emp.roles : (['host'] as UserRole[]);
    setSelectedRoles(empRoles);
    const resolvedBaseRole =
      emp.baseSalaryRole && empRoles.includes(emp.baseSalaryRole) ? emp.baseSalaryRole : empRoles[0];
    setBaseSalaryRole(resolvedBaseRole);

    const hasOverride = Boolean(emp.useCustomSalaryOverride);
    setUseCustomOverride(hasOverride);
    setShowAdvancedPanel(
      hasOverride || Boolean(emp.multiRoleSalesRule?.active) || Boolean(emp.monthlyOmzetBonusRule?.active)
    );
    setSalaryType(emp.salaryType);
    setSalaryRate(emp.salaryRate);

    const savedNames =
      emp.trainingTraineeNames && emp.trainingTraineeNames.length > 0
        ? emp.trainingTraineeNames
        : emp.trainingTraineeName
          ? emp.trainingTraineeName
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [''];
    setTrainingTraineeNames(savedNames.length > 0 ? savedNames : ['']);
    setTrainingTrainerId(emp.trainingTrainerId || '');
    setTrainingTrainerName(emp.trainingTrainerName || '');

    const baseMap = buildIncentiveMapFromRoleConfigs(latestConfigs);
    setIncentiveMap({
      ...baseMap,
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
        setConfirmModal((prev) => ({ ...prev, isOpen: false }));
        setEmployees((prev) => prev.filter((e) => e.id !== id));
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
    if (!name.trim() || !username.trim()) {
      onNotify('Nama dan Username wajib diisi!', 'error');
      return;
    }
    if (selectedRoles.length === 0) {
      onNotify('Pilih minimal 1 role jabatan untuk pegawai!', 'error');
      return;
    }

    const cleanUsername = username.toLowerCase().replace(/\s+/g, '');
    const availability = await StorageService.checkUsernameAvailabilityAsync(
      cleanUsername,
      editingId || undefined
    );
    if (availability.isTaken) {
      onNotify(
        availability.reason ||
          `Username "${cleanUsername}" sudah digunakan, silakan gunakan username lain!`,
        'error'
      );
      return;
    }

    // Resolve salary & incentive either from Role Settings (default) or Custom Override
    let finalSalaryType: SalaryType = salaryType;
    let finalSalaryRate: number = salaryRate;
    let finalBaseRole: UserRole = selectedRoles.includes(baseSalaryRole)
      ? baseSalaryRole
      : selectedRoles[0];
    const formattedIncentiveConfigs: { [key in UserRole]?: IncentiveConfig } = {};

    if (!useCustomOverride) {
      const resolved = StorageService.resolveEmployeeCompensationFromRoles(
        currentUser.storeId,
        selectedRoles,
        finalBaseRole
      );
      finalBaseRole = resolved.baseSalaryRole;
      finalSalaryType = resolved.salaryType;
      finalSalaryRate = resolved.salaryRate;
      selectedRoles.forEach((r) => {
        const rcCfg = resolved.incentiveConfigs[r] || { type: 'none', rate: 0, description: '' };
        formattedIncentiveConfigs[r] = sanitizeIncentiveConfig(r, rcCfg);
      });
    } else {
      selectedRoles.forEach((r) => {
        const cfg = incentiveMap[r] || roleConfigs[r]?.incentiveConfig || { type: 'none', rate: 0, description: '' };
        formattedIncentiveConfigs[r] = sanitizeIncentiveConfig(r, cfg);
      });
    }

    let finalPassword = password.trim() || '123';
    if (editingId) {
      const existingEmp = employees.find((em) => em.id === editingId);
      if (isChangingPasswordInForm && newPasswordInForm.trim()) {
        finalPassword = newPasswordInForm.trim();
      } else {
        finalPassword = existingEmp?.password || '123';
      }
    }

    const cleanTraineeList: string[] = Array.from(
      new Set<string>(trainingTraineeNames.map((s) => s.trim()).filter(Boolean))
    );

    const empData: Employee = {
      id: editingId || 'emp-' + Date.now(),
      storeId: currentUser.storeId,
      name: name.trim(),
      username: cleanUsername,
      password: finalPassword,
      roles: selectedRoles,
      baseSalaryRole: finalBaseRole,
      useCustomSalaryOverride: useCustomOverride,
      salaryType: finalSalaryType,
      salaryRate: finalSalaryRate,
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
      setConfirmModal((prev) => ({ ...prev, isOpen: false }));
      try {
        StorageService.addOrUpdateEmployee(empData);
        if (editingId) {
          onNotify('Perubahan data pegawai berhasil disimpan!', 'success');
        } else {
          onNotify('Pegawai baru berhasil didaftarkan sesuai settingan role!', 'success');
        }

        loadData();
        resetForm();
        setViewMode('list');
      } catch (err: any) {
        console.error('Error saving employee:', err);
        onNotify(
          'Gagal menyimpan data pegawai: ' + (err?.message || 'Terjadi gangguan sistem.'),
          'error'
        );
      }
    };

    setConfirmModal({
      isOpen: true,
      title: editingId ? 'Konfirmasi Simpan Perubahan Pegawai' : 'Konfirmasi Daftarkan Pegawai Baru',
      message: editingId
        ? `Apakah Anda yakin ingin menyimpan perubahan data pegawai "${name}"?`
        : `Daftarkan pegawai baru "${name}" (@${cleanUsername}) dengan role ${selectedRoles
            .map((r) => roleLabels[r])
            .join(', ')} (Gaji ${formatRupiah(finalSalaryRate)} / ${
            finalSalaryType === 'hourly' ? 'Jam' : 'Hari'
          })?`,
      type: editingId ? 'edit' : 'create',
      confirmText: editingId ? 'Ya, Simpan Perubahan' : 'Ya, Daftarkan Pegawai',
      onConfirm: executeSave,
    });
  };

  const filteredEmployees = employees.filter((emp) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return emp.name.toLowerCase().includes(q) || emp.username.toLowerCase().includes(q);
  });

  // Shared Incentive Editor Renderer (for Role Settings view and Optional Employee Override)
  const renderRoleIncentiveEditor = (
    role: UserRole,
    config: IncentiveConfig,
    onChangeConfig: (updater: (prev: IncentiveConfig) => IncentiveConfig) => void
  ) => {
    const isHostOrAdmin = role === 'host' || role === 'admin_toko';

    return (
      <div className="space-y-4">
        {role === 'training' && (
          <div className="p-3 rounded-xl bg-orange-500/10 border border-orange-500/30 text-[11px] text-orange-200 leading-relaxed">
            🎓 <strong>Aturan Insentif Training:</strong> Seluruh insentif dari akun/sesi Training
            (termasuk komisi jual/sortir/steam jika akun training bertugas) otomatis{' '}
            <strong>masuk ke gaji Trainer</strong>, bukan ke calon pegawai. Calon pegawai hanya menerima
            Gaji Pokok.
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-bold text-zinc-400 mb-1">Tipe Insentif</label>
            <ThemedSelect
              value={config.type}
              onChange={(val) =>
                onChangeConfig((prev) => ({
                  ...prev,
                  type: val as IncentiveType,
                }))
              }
              title="Pilih Tipe Insentif"
              color="cyan"
              options={[
                { value: 'none', label: 'Tanpa Insentif' },
                ...(role === 'host'
                  ? [
                      { value: 'per_pcs_sold', label: 'Per Pcs Terjual Live' },
                      { value: 'per_package_sold', label: 'Per Paket Terjual' },
                    ]
                  : []),
                ...(role === 'admin_toko'
                  ? [
                      { value: 'per_package_sold', label: 'Per Paket Dicatat & Packing' },
                      { value: 'per_pcs_sold', label: 'Per Pcs Dicatat' },
                    ]
                  : []),
                ...(role === 'sortir'
                  ? [{ value: 'per_ball_pcs', label: 'Per Pcs Layak Jual (Ukur, Sortir, Set Up)' }]
                  : []),
                ...(role === 'steam'
                  ? [{ value: 'per_ball_pcs', label: 'Per Pcs Layak Jual (Reject Tidak Dihitung)' }]
                  : []),
                ...(role === 'bongkar_ball'
                  ? [{ value: 'per_bongkar_ball_input', label: 'Per Setiap Input Bongkar Ball' }]
                  : []),
                ...(role === 'assisten'
                  ? [{ value: 'per_ball_pcs', label: 'Per Pcs Isi Barang (Sortir / Bongkar / Steam)' }]
                  : []),
                ...(role === 'training'
                  ? [
                      { value: 'per_training_session', label: 'Per Sesi / Calon Hadir (Masuk ke Trainer)' },
                      { value: 'per_pcs_sold', label: 'Per Pcs Terjual Live (Masuk ke Trainer)' },
                      { value: 'per_package_sold', label: 'Per Paket Terjual (Masuk ke Trainer)' },
                      { value: 'per_ball_pcs', label: 'Per Pcs Sortir / Steam Layak Jual (Masuk ke Trainer)' },
                      { value: 'per_bongkar_ball_input', label: 'Per Setiap Input Bongkar Ball (Masuk ke Trainer)' },
                    ]
                  : []),
                {
                  value: 'fixed_amount',
                  label:
                    role === 'training'
                      ? 'Nominal Tetap (Flat) — Masuk ke Trainer'
                      : 'Nominal Tetap (Flat)',
                },
              ]}
              className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/10 text-white font-semibold"
            />
          </div>

          {config.type !== 'none' &&
            !(role === 'host' && config.hasSeparateBundlingSatuan) &&
            !(role === 'sortir' && config.type === 'per_ball_pcs') && (
            <div>
              <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                {config.type === 'fixed_amount'
                  ? role === 'training'
                    ? 'Nominal Insentif Trainer Flat (Rp)'
                    : 'Nominal Komisi Flat (Rp)'
                  : role === 'host'
                    ? config.type === 'per_pcs_sold'
                      ? 'Tarif Komisi Dasar per Pcs Live (Rp)'
                      : 'Tarif Komisi Dasar per Paket Live (Rp)'
                    : role === 'admin_toko'
                      ? config.type === 'per_package_sold'
                        ? 'Tarif per Paket Packing (Rp)'
                        : 'Tarif per Pcs Dicatat (Rp)'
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
                onChange={(val) =>
                  onChangeConfig((prev) => ({
                    ...prev,
                    rate: val,
                  }))
                }
                className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/10 text-white font-bold focus:border-[#25F4EE]"
              />
            </div>
          )}
        </div>

        {/* 3 Opsi Tarif Per Pcs Khusus Role Sortir: Ukur, Sortir, Set Up */}
        {role === 'sortir' && config.type === 'per_ball_pcs' && (() => {
          const { ukurRate, sortirRate, setUpRate, totalRate } = resolveSortirComponentRates(config);
          return (
            <div className="p-3.5 rounded-2xl bg-[#161823] border border-teal-500/30 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-black text-teal-300 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-teal-400" />
                  <span>Tarif Per Pcs Rincian Sortir (Ukur, Sortir, Set Up)</span>
                </div>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-teal-500/15 text-teal-200 border border-teal-500/30">
                  Total Semuanya: {formatRupiah(totalRate)} / pcs
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                    1. Tarif Ukur (Rp / pcs)
                  </label>
                  <CommaNumberInput
                    value={ukurRate}
                    onChange={(val) =>
                      onChangeConfig((prev) => {
                        const cur = resolveSortirComponentRates(prev);
                        const nextUkur = Math.max(0, Number(val) || 0);
                        return {
                          ...prev,
                          sortirUkurRate: nextUkur,
                          sortirSortirRate: cur.sortirRate,
                          sortirSetUpRate: cur.setUpRate,
                          rate: nextUkur + cur.sortirRate + cur.setUpRate,
                        };
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-teal-500/30 text-teal-200 font-bold focus:border-teal-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                    2. Tarif Sortir (Rp / pcs)
                  </label>
                  <CommaNumberInput
                    value={sortirRate}
                    onChange={(val) =>
                      onChangeConfig((prev) => {
                        const cur = resolveSortirComponentRates(prev);
                        const nextSortir = Math.max(0, Number(val) || 0);
                        return {
                          ...prev,
                          sortirUkurRate: cur.ukurRate,
                          sortirSortirRate: nextSortir,
                          sortirSetUpRate: cur.setUpRate,
                          rate: cur.ukurRate + nextSortir + cur.setUpRate,
                        };
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-teal-500/30 text-teal-200 font-bold focus:border-teal-400"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                    3. Tarif Set Up (Rp / pcs)
                  </label>
                  <CommaNumberInput
                    value={setUpRate}
                    onChange={(val) =>
                      onChangeConfig((prev) => {
                        const cur = resolveSortirComponentRates(prev);
                        const nextSetUp = Math.max(0, Number(val) || 0);
                        return {
                          ...prev,
                          sortirUkurRate: cur.ukurRate,
                          sortirSortirRate: cur.sortirRate,
                          sortirSetUpRate: nextSetUp,
                          rate: cur.ukurRate + cur.sortirRate + nextSetUp,
                        };
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-teal-500/30 text-teal-200 font-bold focus:border-teal-400"
                  />
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-[#0b0c10] border border-white/10 text-[10.5px] text-zinc-300 space-y-1">
                <div className="font-bold text-zinc-400">
                  Preview Tarif Otomatis Berdasarkan Pilihan Pengukuran / Sortir:
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  <span>
                    Ukur Saja: <strong className="text-teal-300">{formatRupiah(ukurRate)}/pcs</strong>
                  </span>
                  <span>
                    Sortir Saja: <strong className="text-teal-300">{formatRupiah(sortirRate)}/pcs</strong>
                  </span>
                  <span>
                    Tanpa Ukur: <strong className="text-teal-300">{formatRupiah(sortirRate + setUpRate)}/pcs</strong>
                  </span>
                  <span>
                    Tanpa Sortir: <strong className="text-teal-300">{formatRupiah(ukurRate + setUpRate)}/pcs</strong>
                  </span>
                  <span>
                    Semuanya: <strong className="text-emerald-300">{formatRupiah(totalRate)}/pcs</strong>
                  </span>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Opsi Extra Job Khusus Role Assisten */}
        {role === 'assisten' && (
          <div className="pt-3 border-t border-white/5 space-y-3">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={Boolean(config.hasExtraJob)}
                onChange={(e) => {
                  const checked = e.target.checked;
                  onChangeConfig((prev) => ({
                    ...prev,
                    hasExtraJob: checked,
                    extraJobMode: prev.extraJobMode || 'fixed_amount',
                    extraJobFixedRate: prev.extraJobFixedRate ?? 50000,
                    extraJobPerItemRate: prev.extraJobPerItemRate ?? 150,
                    extraJobManualItemCount: prev.extraJobManualItemCount ?? 0,
                    extraJobOwnerAmount: prev.extraJobOwnerAmount ?? 0,
                    extraJobDescription: prev.extraJobDescription || '',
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
                    {(
                      [
                        {
                          value: 'fixed_amount',
                          label: 'Nominal Tetap',
                          hint: 'Nominal tetap per periode / shift',
                        },
                        {
                          value: 'per_item_count',
                          label: 'Berdasarkan Isi Barang',
                          hint: 'Tarif × jumlah pcs isi barang',
                        },
                        {
                          value: 'owner_custom',
                          label: 'Ketik Nominal Owner',
                          hint: 'Nominal ditentukan langsung Owner',
                        },
                      ] as { value: AssistenExtraJobMode; label: string; hint: string }[]
                    ).map((opt) => {
                      const active = (config.extraJobMode || 'fixed_amount') === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            onChangeConfig((prev) => ({
                              ...prev,
                              hasExtraJob: true,
                              extraJobMode: opt.value,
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
                        onChange={(val) =>
                          onChangeConfig((prev) => ({ ...prev, extraJobFixedRate: val }))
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
                        onChange={(e) =>
                          onChangeConfig((prev) => ({
                            ...prev,
                            extraJobDescription: e.target.value,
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
                        onChange={(val) =>
                          onChangeConfig((prev) => ({ ...prev, extraJobPerItemRate: val }))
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
                        onChange={(e) =>
                          onChangeConfig((prev) => ({
                            ...prev,
                            extraJobManualItemCount: Number(e.target.value) || 0,
                          }))
                        }
                        className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        Catatan Tugas Extra Job (Opsional)
                      </label>
                      <input
                        type="text"
                        value={config.extraJobDescription || ''}
                        onChange={(e) =>
                          onChangeConfig((prev) => ({
                            ...prev,
                            extraJobDescription: e.target.value,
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
                        onChange={(val) =>
                          onChangeConfig((prev) => ({ ...prev, extraJobOwnerAmount: val }))
                        }
                        className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-sky-500/30 text-sky-200 font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        Keterangan Extra Job (Opsional)
                      </label>
                      <input
                        type="text"
                        value={config.extraJobDescription || ''}
                        onChange={(e) =>
                          onChangeConfig((prev) => ({
                            ...prev,
                            extraJobDescription: e.target.value,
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
                onChange={(e) => {
                  const checked = e.target.checked;
                  onChangeConfig((prev) => ({
                    ...prev,
                    hasSeparateBundlingSatuan: checked,
                    satuanRate: prev.satuanRate || 1000,
                    satuanIncentiveType: prev.satuanIncentiveType || 'per_pcs_sold',
                    bundlingRate: prev.bundlingRate || 2500,
                    bundlingIncentiveType: prev.bundlingIncentiveType || 'per_package_sold',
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
                    <ThemedSelect
                      value={config.bundlingIncentiveType || 'per_package_sold'}
                      onChange={(val) =>
                        onChangeConfig((prev) => ({
                          ...prev,
                          bundlingIncentiveType: val as 'per_package_sold' | 'per_pcs_sold' | 'percentage',
                        }))
                      }
                      title="Basis Hitungan Bundling"
                      color="amber"
                      options={[
                        { value: 'per_package_sold', label: 'Per Paket Bundling' },
                        { value: 'per_pcs_sold', label: 'Per Pcs Bundling' },
                        { value: 'percentage', label: 'Persentase Omzet (%)' },
                      ]}
                      className="w-full px-3 py-1.5 text-[11px] rounded-lg bg-[#161823] border border-white/10 text-white"
                    />
                    <CommaNumberInput
                      value={config.bundlingRate || 2500}
                      onChange={(val) =>
                        onChangeConfig((prev) => ({ ...prev, bundlingRate: val }))
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl bg-[#161823] border border-white/10 text-amber-300 font-bold focus:border-[#25F4EE]"
                    />
                  </div>

                  {/* Satuan */}
                  <div className="p-3 rounded-xl bg-[#0b0c10] border border-white/5 space-y-2">
                    <span className="text-xs font-bold text-[#25F4EE]">🏷️ Insentif Satuan</span>
                    <ThemedSelect
                      value={config.satuanIncentiveType || 'per_pcs_sold'}
                      onChange={(val) =>
                        onChangeConfig((prev) => ({
                          ...prev,
                          satuanIncentiveType: val as 'per_pcs_sold' | 'per_package_sold' | 'percentage',
                        }))
                      }
                      title="Basis Hitungan Satuan"
                      color="cyan"
                      options={[
                        { value: 'per_pcs_sold', label: 'Per Pcs Satuan' },
                        { value: 'per_package_sold', label: 'Per Paket Satuan' },
                        { value: 'percentage', label: 'Persentase Omzet (%)' },
                      ]}
                      className="w-full px-3 py-1.5 text-[11px] rounded-lg bg-[#161823] border border-white/10 text-white"
                    />
                    <CommaNumberInput
                      value={config.satuanRate || 1000}
                      onChange={(val) =>
                        onChangeConfig((prev) => ({ ...prev, satuanRate: val }))
                      }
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
                onChange={(e) =>
                  onChangeConfig((prev) => ({
                    ...prev,
                    hasTierRule: e.target.checked,
                    tierThresholdPackages: prev.tierThresholdPackages || 15,
                    tierRateBundling: prev.tierRateBundling || prev.tierRate || 3000,
                    tierRateSatuan: prev.tierRateSatuan || 1500,
                    tierCalculationMode: prev.tierCalculationMode || 'excess_only',
                  }))
                }
                className="w-4 h-4 rounded accent-[#25F4EE]"
              />
              <span className="text-xs font-bold text-[#25F4EE] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#25F4EE]" />
                Aktifkan Skema Insentif Berjenjang (Tier Target Penjualan)
              </span>
            </label>

            {config.hasTierRule && (
              <div className="p-3.5 rounded-xl bg-[#161823] border border-[#25F4EE]/30 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                      Target Minimal (Paket)
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={config.tierThresholdPackages || 15}
                      onChange={(e) =>
                        onChangeConfig((prev) => ({
                          ...prev,
                          tierThresholdPackages: Number(e.target.value) || 0,
                        }))
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white font-bold"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                      Mode Hitungan Tier
                    </label>
                    <ThemedSelect
                      value={config.tierCalculationMode || 'excess_only'}
                      onChange={(val) =>
                        onChangeConfig((prev) => ({
                          ...prev,
                          tierCalculationMode: val as TierCalculationMode,
                        }))
                      }
                      title="Mode Hitungan Tier"
                      color="cyan"
                      options={[
                        { value: 'excess_only', label: 'Kelebihan Paket Saja' },
                        { value: 'all_units', label: 'Semua Unit Jika Tercapai' },
                      ]}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-amber-300 mb-1">
                      {role === 'host' ? 'Tier Bundling (Rp)' : 'Tarif Tier (Rp)'}
                    </label>
                    <CommaNumberInput
                      value={config.tierRateBundling || config.tierRate || 3000}
                      onChange={(val) =>
                        onChangeConfig((prev) => ({
                          ...prev,
                          tierRate: val,
                          tierRateBundling: val,
                        }))
                      }
                      className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-amber-300 font-bold"
                    />
                  </div>

                  {role === 'host' && (
                    <div>
                      <label className="block text-[11px] font-bold text-[#25F4EE] mb-1">
                        Tier Satuan (Rp)
                      </label>
                      <CommaNumberInput
                        value={config.tierRateSatuan || 1500}
                        onChange={(val) =>
                          onChangeConfig((prev) => ({
                            ...prev,
                            tierRateSatuan: val,
                          }))
                        }
                        className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-[#25F4EE] font-bold"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // Resolved compensation preview for currently selected roles (when not overridden)
  const resolvedPreview = StorageService.resolveEmployeeCompensationFromRoles(
    currentUser.storeId,
    selectedRoles,
    baseSalaryRole
  );
  const effectiveSalaryType = useCustomOverride ? salaryType : resolvedPreview.salaryType;
  const effectiveSalaryRate = useCustomOverride ? salaryRate : resolvedPreview.salaryRate;
  const effectiveBaseRole = resolvedPreview.baseSalaryRole;

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 py-3 sm:py-4 space-y-3.5 sm:space-y-4 text-white font-sans">
      {/* 1. HALAMAN UTAMA (DAFTAR PEGAWAI & SETTING ROLE) */}
      {viewMode === 'list' && (
        <div className="space-y-3.5">
          {/* Top Mode Tabs: Daftar Pegawai vs Setting Gaji & Insentif Role */}
          <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-[#161823] border border-white/10">
            <button
              type="button"
              id="tab-daftar-pegawai"
              onClick={() => setListTab('employees')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black transition cursor-pointer ${
                listTab === 'employees'
                  ? 'bg-[#25F4EE] text-black shadow-md shadow-[#25F4EE]/20'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Users className="w-4 h-4 shrink-0" />
              <span className="truncate">Daftar Pegawai ({employees.length})</span>
            </button>
            <button
              type="button"
              id="tab-setting-role"
              onClick={() => setListTab('role_settings')}
              className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-black transition cursor-pointer ${
                listTab === 'role_settings'
                  ? 'bg-[#FE2C55] text-white shadow-md shadow-[#FE2C55]/25'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <Settings className="w-4 h-4 shrink-0" />
              <span className="truncate">Setting Gaji &amp; Insentif Role</span>
            </button>
          </div>

          {/* TAB 1: DAFTAR PEGAWAI */}
          {listTab === 'employees' && (
            <div className="space-y-3.5">
              {/* Info banner connecting Role Settings -> Tambah Pegawai */}
              <div className="p-3.5 rounded-2xl bg-[#161823] border border-[#25F4EE]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-[#25F4EE]/15 border border-[#25F4EE]/30 flex items-center justify-center text-[#25F4EE] shrink-0 mt-0.5">
                    <SlidersHorizontal className="w-4 h-4" />
                  </div>
                  <div className="text-xs leading-relaxed">
                    <div className="font-black text-white">
                      Gaji &amp; Insentif Mengikuti Settingan Role
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Atur gaji pokok &amp; insentif setiap role terlebih dahulu, lalu saat tambah pegawai cukup pilih role saja.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setListTab('role_settings')}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-[#25F4EE] text-xs font-bold transition cursor-pointer shrink-0"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>Atur Gaji &amp; Insentif Role</span>
                </button>
              </div>

              {/* Search & + Pegawai Baru Bar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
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
                    {filteredEmployees.map((emp) => (
                      <div
                        key={emp.id}
                        className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-white/5 transition"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-black text-white">{emp.name}</span>
                            <span className="text-xs text-zinc-300 font-mono bg-[#0b0c10] px-2.5 py-1 rounded-lg border border-white/10 flex items-center gap-1.5">
                              <span className="text-zinc-500 font-sans text-[10px]">Username:</span>
                              <strong className="text-[#25F4EE]">@{emp.username}</strong>
                            </span>
                            <span className="text-[10px] text-zinc-400 bg-white/5 px-2 py-0.5 rounded-md border border-white/10 flex items-center gap-1">
                              <ShieldCheck className="w-3 h-3 text-emerald-400" />
                              <span>Password Dirahasiakan</span>
                            </span>
                            {emp.useCustomSalaryOverride && (
                              <span className="text-[10px] text-amber-300 bg-amber-500/10 px-2 py-0.5 rounded-md border border-amber-500/30 font-bold">
                                Custom Tarif
                              </span>
                            )}
                          </div>

                          {/* Role Badges */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {emp.roles.map((r) => (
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
                                  <>
                                    🏷️ Satuan:{' '}
                                    {formatRupiah(
                                      emp.incentiveConfigs.host.satuanRate ||
                                        emp.incentiveConfigs.host.rate
                                    )}{' '}
                                    • 📦 Bundling:{' '}
                                    {formatRupiah(
                                      emp.incentiveConfigs.host.bundlingRate ||
                                        emp.incentiveConfigs.host.rate
                                    )}
                                  </>
                                ) : (
                                  <>
                                    Tarif Live: {formatRupiah(emp.incentiveConfigs.host.rate)} /{' '}
                                    {emp.incentiveConfigs.host.type === 'per_package_sold'
                                      ? 'Paket'
                                      : 'Pcs'}
                                  </>
                                )}
                              </span>
                            )}

                            {emp.roles.includes('bongkar_ball') &&
                              emp.incentiveConfigs?.bongkar_ball &&
                              emp.incentiveConfigs.bongkar_ball.type !== 'none' && (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-violet-500/15 text-violet-300 border border-violet-500/30">
                                  {emp.incentiveConfigs.bongkar_ball.type === 'fixed_amount'
                                    ? `Bongkar Ball Flat: ${formatRupiah(emp.incentiveConfigs.bongkar_ball.rate)}`
                                    : `Bongkar Ball: ${formatRupiah(emp.incentiveConfigs.bongkar_ball.rate)} / Input`}
                                </span>
                              )}

                            {emp.roles.includes('sortir') &&
                              emp.incentiveConfigs?.sortir &&
                              emp.incentiveConfigs.sortir.type !== 'none' && (
                                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-teal-500/15 text-teal-300 border border-teal-500/30">
                                  Sortir: {formatIncentiveSummary('sortir', emp.incentiveConfigs.sortir)}
                                </span>
                              )}

                            {Object.values(emp.incentiveConfigs || {}).some((c) =>
                              Boolean((c as IncentiveConfig)?.hasTierRule)
                            ) && (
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

                            {emp.roles.includes('assisten') &&
                              emp.incentiveConfigs?.assisten?.hasExtraJob && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-500/15 text-sky-300 border border-sky-500/30">
                                  💼 Extra Job (
                                  {
                                    assistenExtraJobModeLabels[
                                      emp.incentiveConfigs.assisten.extraJobMode || 'fixed_amount'
                                    ]
                                  }
                                  )
                                  {emp.incentiveConfigs.assisten.extraJobMode === 'fixed_amount' &&
                                  (emp.incentiveConfigs.assisten.extraJobFixedRate || 0) > 0
                                    ? `: ${formatRupiah(emp.incentiveConfigs.assisten.extraJobFixedRate)}`
                                    : emp.incentiveConfigs.assisten.extraJobMode === 'per_item_count' &&
                                        (emp.incentiveConfigs.assisten.extraJobPerItemRate || 0) > 0
                                      ? `: ${formatRupiah(emp.incentiveConfigs.assisten.extraJobPerItemRate)}/pcs`
                                      : emp.incentiveConfigs.assisten.extraJobMode === 'owner_custom' &&
                                          (emp.incentiveConfigs.assisten.extraJobOwnerAmount || 0) > 0
                                        ? `: ${formatRupiah(emp.incentiveConfigs.assisten.extraJobOwnerAmount)}`
                                        : ''}
                                </span>
                              )}

                            {emp.roles.includes('training') &&
                              (emp.trainingTraineeNames?.length ||
                                emp.trainingTraineeName ||
                                emp.trainingTrainerName) && (
                                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-orange-500/15 text-orange-300 border border-orange-500/30">
                                  🎓{' '}
                                  {emp.trainingTraineeNames?.length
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
                            {!emp.useCustomSalaryOverride && emp.roles.length > 1 ? (
                              <span>
                                Gaji Pokok:{' '}
                                <strong className="text-[#25F4EE]">Fleksibel sesuai role kehadiran</strong>{' '}
                                <span className="text-zinc-300">
                                  ({emp.roles
                                    .map((r) => {
                                      const rc = roleConfigs[r];
                                      return `${roleLabels[r] || r}: ${formatRupiah(rc?.salaryRate || 0)}/${rc?.salaryType === 'hourly' ? 'Jam' : 'Hari'}`;
                                    })
                                    .join(' • ')})
                                </span>
                              </span>
                            ) : (
                              <span>
                                Gaji Pokok:{' '}
                                <strong className="text-zinc-200">
                                  {formatRupiah(emp.salaryRate)}
                                </strong>{' '}
                                / {emp.salaryType === 'hourly' ? 'Jam' : 'Hari'}
                              </span>
                            )}
                            {emp.multiRoleSalesRule?.active && (
                              <span>
                                Target Rangkap: ≥ {emp.multiRoleSalesRule.thresholdPackages} paket
                              </span>
                            )}
                            {emp.monthlyOmzetBonusRule?.active && (
                              <span>
                                Target Omzet: {formatRupiah(emp.monthlyOmzetBonusRule.targetOmzet)}
                              </span>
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

          {/* TAB 2: SETTING GAJI & INSENTIF PER ROLE */}
          {listTab === 'role_settings' && (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#161823] border border-[#FE2C55]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-black text-white flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-[#FE2C55]" />
                    <span>Master Setting Gaji Pokok &amp; Insentif per Role</span>
                  </h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    Tentukan tarif gaji pokok dan aturan insentif untuk masing-masing role. Saat menambah pegawai baru, Anda tinggal memilih role dan seluruh tarif akan terisi otomatis.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setViewMode('form');
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-[#25F4EE] text-black font-extrabold text-xs shadow-md shadow-[#25F4EE]/20 hover:bg-[#25F4EE]/90 transition cursor-pointer shrink-0"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>+ Tambah Pegawai</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {ALL_ROLES.map((role) => {
                  const cfg = roleConfigs[role];
                  const isConfigured = StorageService.hasCustomRoleConfig(currentUser.storeId, role);
                  const empCount = employees.filter((em) => em.roles?.includes(role)).length;
                  const incentiveSummary = formatIncentiveSummary(role, cfg?.incentiveConfig);

                  return (
                    <div
                      key={role}
                      id={`role-preset-card-${role}`}
                      onClick={() => handleOpenRoleConfig(role)}
                      className="group p-4 sm:p-5 rounded-2xl bg-[#161823] hover:bg-[#1c1f2e] border border-white/10 hover:border-[#25F4EE]/50 transition cursor-pointer flex flex-col justify-between gap-3.5 shadow-lg"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-black text-white group-hover:text-[#25F4EE] transition-colors">
                              {roleLabels[role]}
                            </span>
                            {isConfigured ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                                Disetting Owner
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/5 text-zinc-400 border border-white/10">
                                Default Sistem
                              </span>
                            )}
                          </div>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#0b0c10] text-zinc-300 border border-white/10 shrink-0">
                            {empCount} Pegawai
                          </span>
                        </div>

                        <p className="text-[11px] text-zinc-400 leading-relaxed">
                          {ROLE_DESCRIPTIONS[role]}
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2 p-3 rounded-xl bg-[#0b0c10] border border-white/10">
                        <div>
                          <div className="text-[10px] text-zinc-500 font-semibold">Gaji Pokok</div>
                          <div className="text-xs font-black text-emerald-400 mt-0.5">
                            {formatRupiah(cfg?.salaryRate || 0)}{' '}
                            <span className="text-[10px] font-semibold text-zinc-400">
                              / {cfg?.salaryType === 'hourly' ? 'Jam' : 'Hari'}
                            </span>
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-zinc-500 font-semibold">Insentif / Komisi</div>
                          <div className="text-xs font-bold text-[#25F4EE] mt-0.5 line-clamp-2">
                            {incentiveSummary}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-1 text-xs">
                        <span className="text-[11px] text-zinc-500">
                          {cfg?.updatedAt ? 'Tersinkronisasi ke Cloud' : 'Klik untuk ubah tarif'}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[#25F4EE] font-bold group-hover:translate-x-0.5 transition-transform">
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Atur Gaji &amp; Insentif</span>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. HALAMAN EDITOR SETTING GAJI & INSENTIF ROLE */}
      {viewMode === 'role_config' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSaveRoleConfig}
            className="bg-[#161823] p-5 sm:p-7 rounded-3xl border border-white/10 shadow-2xl space-y-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-1 rounded-lg bg-[#FE2C55]/15 text-[#FE2C55] border border-[#FE2C55]/30 text-xs font-black">
                    {roleLabels[editingRole]}
                  </span>
                  <h3 className="text-sm sm:text-base font-black text-white">
                    Setting Gaji Pokok &amp; Insentif Role
                  </h3>
                </div>
                <p className="text-xs text-zinc-400 mt-1">{ROLE_DESCRIPTIONS[editingRole]}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setListTab('role_settings');
                  setViewMode('list');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-zinc-300 cursor-pointer self-start"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Kembali</span>
              </button>
            </div>

            {/* Gaji Pokok Role */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-3">
              <h4 className="text-xs font-bold text-[#25F4EE] flex items-center gap-1.5">
                <span>💵 Gaji Pokok Default Role {roleLabels[editingRole]}</span>
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Tipe Hitungan Gaji Pokok
                  </label>
                  <ThemedSelect
                    value={roleDraftSalaryType}
                    onChange={(val) => setRoleDraftSalaryType(val as SalaryType)}
                    title="Pilih Tipe Hitungan Gaji Pokok"
                    color="cyan"
                    options={[
                      { value: 'hourly', label: 'Per Jam (Cocok untuk Host Live)' },
                      { value: 'daily', label: 'Per Hari / Shift (Cocok untuk Admin / Sortir / Steam)' },
                    ]}
                    className="w-full px-3 py-2.5 text-xs rounded-xl bg-[#161823] border border-white/10 text-white font-semibold"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    Nominal Gaji Pokok (Rp) / {roleDraftSalaryType === 'hourly' ? 'Jam' : 'Hari'}
                  </label>
                  <CommaNumberInput
                    value={roleDraftSalaryRate}
                    onChange={setRoleDraftSalaryRate}
                    className="w-full px-3 py-2.5 text-xs rounded-xl bg-[#161823] border border-white/10 text-white font-bold focus:border-[#25F4EE]"
                  />
                </div>
              </div>
            </div>

            {/* Insentif Role */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[#0b0c10] border border-white/10 space-y-4">
              <div className="flex items-center justify-between border-b border-white/5 pb-2.5">
                <span className="text-xs font-black text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#25F4EE]" />
                  <span>Aturan Insentif / Komisi Role {roleLabels[editingRole]}</span>
                </span>
              </div>

              {renderRoleIncentiveEditor(editingRole, roleDraftIncentive, (updater) =>
                setRoleDraftIncentive((prev) => updater(prev))
              )}
            </div>

            {/* Sync Toggle to existing employees */}
            <div className="p-4 rounded-2xl bg-[#25F4EE]/5 border border-[#25F4EE]/25">
              <label className="flex items-start gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={syncRoleToExistingEmployees}
                  onChange={(e) => setSyncRoleToExistingEmployees(e.target.checked)}
                  className="w-4 h-4 mt-0.5 rounded accent-[#25F4EE]"
                />
                <div className="space-y-0.5">
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5 text-[#25F4EE]" />
                    <span>Terapkan perubahan ini ke pegawai yang sudah memakai role {roleLabels[editingRole]}</span>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Pegawai dengan role ini (yang tidak memakai penyesuaian khusus) akan langsung diperbarui gaji pokok &amp; insentifnya (
                    {
                      employees.filter(
                        (em) => em.roles?.includes(editingRole) && !em.useCustomSalaryOverride
                      ).length
                    }{' '}
                    pegawai).
                  </p>
                </div>
              </label>
            </div>

            <div className="flex items-center justify-between pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setListTab('role_settings');
                  setViewMode('list');
                }}
                className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-zinc-300 transition cursor-pointer"
              >
                Batal
              </button>
              <button
                id="btn-save-role-config"
                type="submit"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-[#25F4EE] text-black text-xs font-black shadow-lg shadow-[#25F4EE]/20 hover:bg-[#25F4EE]/90 active:scale-95 transition cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Simpan Settingan Role</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 3. HALAMAN FORM PEGAWAI (SIMPEL: DATA AKUN + PILIH ROLE) */}
      {viewMode === 'form' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSubmit}
            className="bg-[#161823] p-5 sm:p-7 rounded-3xl border border-white/10 shadow-2xl space-y-6"
          >
            {/* Header Form */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3.5">
              <div>
                <h3 className="text-sm sm:text-base font-black text-white">
                  {editingId ? 'Edit Data Pegawai' : 'Tambah Pegawai Baru'}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Isi data akun lalu pilih role — gaji pokok &amp; insentif otomatis mengikuti settingan role.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setListTab('role_settings');
                  setViewMode('list');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/15 text-[#25F4EE] text-xs font-bold transition cursor-pointer self-start"
              >
                <Settings className="w-3.5 h-3.5" />
                <span>Setting Gaji &amp; Insentif Role</span>
              </button>
            </div>

            {/* BAGIAN 1: DATA AKUN & KREDENSIAL LOGIN */}
            <div className="space-y-3">
              <div className="text-xs font-black text-[#25F4EE] uppercase tracking-wider">
                1. Data Akun &amp; Login Pegawai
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
                    onChange={(e) => setName(e.target.value)}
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
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="siti_host"
                    className={`w-full px-3.5 py-2.5 text-xs rounded-xl bg-[#0b0c10] border text-white focus:border-[#25F4EE] ${
                      username.trim() &&
                      (!editingId ||
                        username.trim().toLowerCase().replace(/\s+/g, '') !==
                          initialUsername.trim().toLowerCase().replace(/\s+/g, '')) &&
                      StorageService.isUsernameTaken(
                        username.toLowerCase().replace(/\s+/g, ''),
                        editingId || undefined
                      )
                        ? 'border-[#FE2C55]'
                        : 'border-white/10'
                    }`}
                  />
                  {username.trim() &&
                    (!editingId ||
                      username.trim().toLowerCase().replace(/\s+/g, '') !==
                        initialUsername.trim().toLowerCase().replace(/\s+/g, '')) &&
                    StorageService.isUsernameTaken(
                      username.toLowerCase().replace(/\s+/g, ''),
                      editingId || undefined
                    ) && (
                      <p className="text-[#FE2C55] text-[11px] font-bold mt-1 flex items-center gap-1">
                        <span>⚠️</span>
                        <span>Username sudah terdaftar di sistem, silakan pilih yang lain</span>
                      </p>
                    )}
                  {username.trim() &&
                    (!editingId ||
                      username.trim().toLowerCase().replace(/\s+/g, '') !==
                        initialUsername.trim().toLowerCase().replace(/\s+/g, '')) &&
                    !StorageService.isUsernameTaken(
                      username.toLowerCase().replace(/\s+/g, ''),
                      editingId || undefined
                    ) && (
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
                    <div className="p-2.5 rounded-xl bg-[#0b0c10] border border-white/10 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 text-zinc-300 text-xs font-mono">
                        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                        <span className="tracking-widest">••••••</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setIsChangingPasswordInForm(!isChangingPasswordInForm);
                          if (!isChangingPasswordInForm) setNewPasswordInForm('');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <KeyRound className="w-3 h-3 text-amber-400" />
                        <span>{isChangingPasswordInForm ? 'Batal' : 'Password Baru'}</span>
                      </button>
                    </div>

                    {isChangingPasswordInForm && (
                      <input
                        type="text"
                        value={newPasswordInForm}
                        onChange={(e) => setNewPasswordInForm(e.target.value)}
                        placeholder="Ketik password baru (min. 3 karakter)"
                        className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-amber-500/40 text-white font-mono focus:border-amber-400"
                      />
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
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="123"
                      className="w-full px-3.5 py-2.5 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white font-mono focus:border-[#25F4EE]"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* BAGIAN 2: PILIH ROLE PEGAWAI (OTOMATIS MEMBAWA GAJI & INSENTIF) */}
            <div className="space-y-3 pt-2 border-t border-white/10">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div className="text-xs font-black text-[#25F4EE] uppercase tracking-wider">
                  2. Pilih Role Pegawai (Bisa Rangkap Jabatan)
                </div>
                <span className="text-[11px] text-zinc-400">
                  Klik role untuk memilih — tarif gaji &amp; insentif tampil otomatis
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {ALL_ROLES.map((role) => {
                  const isChecked = selectedRoles.includes(role);
                  const rc = roleConfigs[role];
                  const incSummary = formatIncentiveSummary(role, rc?.incentiveConfig);

                  return (
                    <div
                      key={role}
                      onClick={() => toggleRole(role)}
                      className={`p-3.5 rounded-2xl border cursor-pointer transition select-none flex flex-col justify-between gap-2.5 ${
                        isChecked
                          ? 'bg-[#25F4EE]/10 border-[#25F4EE] text-white shadow-md shadow-[#25F4EE]/10'
                          : 'bg-[#0b0c10] border-white/10 text-zinc-400 hover:border-white/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-black text-sm text-white">{roleLabels[role]}</span>
                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                            isChecked
                              ? 'bg-[#25F4EE] text-black'
                              : 'border border-white/20 text-transparent'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                        </div>
                      </div>

                      <p className="text-[11px] leading-relaxed text-zinc-400 line-clamp-2">
                        {ROLE_DESCRIPTIONS[role]}
                      </p>

                      <div className="pt-2 border-t border-white/10 flex flex-col gap-1 text-[11px]">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-zinc-500">Gaji Pokok:</span>
                          <span className="font-bold text-emerald-400">
                            {formatRupiah(rc?.salaryRate || 0)} /{' '}
                            {rc?.salaryType === 'hourly' ? 'Jam' : 'Hari'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-zinc-500 shrink-0">Insentif:</span>
                          <span className="font-semibold text-[#25F4EE] text-right truncate">
                            {incSummary}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Pengaturan Khusus Role Training (hanya muncul jika role training dipilih) */}
              {selectedRoles.includes('training') && (
                <div className="p-4 sm:p-5 rounded-2xl bg-orange-500/10 border border-orange-500/30 space-y-3">
                  <div>
                    <h4 className="text-xs font-black text-orange-300">
                      🎓 Pengaturan Default Role Training (Opsional)
                    </h4>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      Otomatis terisi saat mencatat presensi role Training. Bisa diubah per shift saat presensi.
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
                              onChange={(e) =>
                                setTrainingTraineeNames((prev) =>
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
                                  setTrainingTraineeNames((prev) =>
                                    prev.filter((_, i) => i !== idx)
                                  )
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
                        onClick={() => setTrainingTraineeNames((prev) => [...prev, ''])}
                        className="w-full py-2 px-3 rounded-xl border border-dashed border-orange-400/60 bg-orange-500/10 hover:bg-orange-500/20 text-orange-300 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Tambah Nama Calon Pegawai</span>
                      </button>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                        Atas Nama Siapa yang Trainingnya (Trainer — Penerima Insentif)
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
                                : employees.find(
                                    (em) =>
                                      em.id !== editingId && em.name === trainingTrainerName
                                  )?.id || (trainingTrainerName ? '__manual__' : '')
                          }
                          onChange={(e) => {
                            const v = e.target.value;
                            if (v === '__owner__') {
                              setTrainingTrainerId(currentUser.id);
                              setTrainingTrainerName(currentUser.name);
                            } else if (v === '__manual__' || v === '') {
                              setTrainingTrainerId('');
                              setTrainingTrainerName('');
                            } else {
                              const foundTrainer = employees.find((em) => em.id === v);
                              setTrainingTrainerId(v);
                              setTrainingTrainerName(foundTrainer?.name || '');
                            }
                          }}
                          className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/15 text-white focus:border-orange-400"
                        >
                          <option value="">-- Pilih Trainer / Ketik Manual --</option>
                          <option value="__owner__">{currentUser.name} (Owner / Akun Aktif)</option>
                          {employees
                            .filter((em) => em.id !== editingId && em.name !== currentUser.name)
                            .map((em) => (
                              <option key={em.id} value={em.id}>
                                {em.name} ({em.roles.map((r) => roleLabels[r] || r).join(', ')})
                              </option>
                            ))}
                          <option value="__manual__">Ketik Nama Trainer Manual...</option>
                        </select>
                        <input
                          type="text"
                          value={trainingTrainerName}
                          onChange={(e) => {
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

            {/* BAGIAN 3: RINGKASAN OTOMATIS GAJI & INSENTIF DARI ROLE */}
            <div className="p-4 sm:p-5 rounded-2xl bg-[#0b0c10] border border-emerald-500/30 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <h4 className="text-xs font-black text-white">
                    Ringkasan Gaji &amp; Insentif Otomatis{' '}
                    <span className="text-emerald-400">
                      ({useCustomOverride ? 'Penyesuaian Khusus' : 'Mengikuti Settingan Role'})
                    </span>
                  </h4>
                </div>
                {selectedRoles.length > 1 && !useCustomOverride && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-zinc-400 shrink-0">Acuan Gaji Pokok:</span>
                    <select
                      value={effectiveBaseRole}
                      onChange={(e) => handleSelectBaseSalaryRole(e.target.value as UserRole)}
                      className="px-2.5 py-1 text-xs rounded-lg bg-[#161823] border border-white/15 text-[#25F4EE] font-bold"
                    >
                      {selectedRoles.map((r) => (
                        <option key={r} value={r}>
                          {roleLabels[r]} ({formatRupiah(roleConfigs[r]?.salaryRate || 0)}/
                          {roleConfigs[r]?.salaryType === 'hourly' ? 'Jam' : 'Hari'})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-xl bg-[#161823] border border-white/10 space-y-1.5">
                  <div className="text-[10px] text-zinc-400 font-semibold">
                    {!useCustomOverride && selectedRoles.length > 1
                      ? 'Gaji Pokok (Fleksibel per Role Kehadiran)'
                      : 'Gaji Pokok Pegawai'}
                  </div>
                  {!useCustomOverride && selectedRoles.length > 1 ? (
                    <div className="space-y-1">
                      {selectedRoles.map((r) => {
                        const rc = roleConfigs[r];
                        return (
                          <div key={r} className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-zinc-300 font-bold">{roleLabels[r]}:</span>
                            <span className="text-emerald-400 font-black">
                              {formatRupiah(rc?.salaryRate || 0)} / {rc?.salaryType === 'hourly' ? 'Jam' : 'Hari'}
                            </span>
                          </div>
                        );
                      })}
                      <p className="text-[10px] text-zinc-400 pt-1 border-t border-white/5">
                        Saat absen sebagai {selectedRoles.map((r) => roleLabels[r]).join(' / ')}, gaji pokok otomatis mengikuti tarif role tersebut.
                      </p>
                    </div>
                  ) : (
                    <div className="text-sm font-black text-emerald-400 mt-0.5">
                      {formatRupiah(effectiveSalaryRate)}{' '}
                      <span className="text-xs font-semibold text-zinc-300">
                        / {effectiveSalaryType === 'hourly' ? 'Jam' : 'Hari (Shift)'}
                      </span>
                    </div>
                  )}
                </div>
                <div className="p-3 rounded-xl bg-[#161823] border border-white/10 space-y-1">
                  <div className="text-[10px] text-zinc-400 font-semibold">
                    Insentif Aktif ({selectedRoles.length} Role)
                  </div>
                  <div className="space-y-1">
                    {selectedRoles.map((r) => {
                      const activeCfg = useCustomOverride
                        ? incentiveMap[r]
                        : roleConfigs[r]?.incentiveConfig;
                      return (
                        <div key={r} className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="text-zinc-300 font-bold">{roleLabels[r]}:</span>
                          <span className="text-[#25F4EE] font-semibold text-right">
                            {formatIncentiveSummary(r, activeCfg)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* OPSI LANJUTAN OPSIONAL (COLLAPSIBLE) */}
            <div className="rounded-2xl border border-white/10 bg-[#0b0c10] overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAdvancedPanel((prev) => !prev)}
                className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold text-zinc-300 hover:bg-white/5 transition cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
                  <span>Opsi Lanjutan &amp; Bonus Target Khusus Pegawai (Opsional)</span>
                </span>
                {showAdvancedPanel ? (
                  <ChevronUp className="w-4 h-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-zinc-400" />
                )}
              </button>

              {showAdvancedPanel && (
                <div className="p-4 sm:p-5 border-t border-white/10 space-y-5">
                  {/* Toggle Override Khusus Pegawai */}
                  <div className="p-3.5 rounded-xl bg-[#161823] border border-white/10 space-y-3">
                    <label className="flex items-start gap-2.5 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={useCustomOverride}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setUseCustomOverride(checked);
                          if (!checked) {
                            applyRolePresetsToFormState(selectedRoles, baseSalaryRole);
                          }
                        }}
                        className="w-4 h-4 mt-0.5 rounded accent-amber-400"
                      />
                      <div>
                        <div className="text-xs font-bold text-amber-300">
                          Sesuaikan Gaji &amp; Insentif Khusus Pegawai Ini (Override Settingan Role)
                        </div>
                        <p className="text-[11px] text-zinc-400">
                          Biarkan nonaktif agar pegawai selalu mengikuti tarif standar dari Setting Gaji &amp; Insentif Role.
                        </p>
                      </div>
                    </label>

                    {useCustomOverride && (
                      <div className="space-y-4 pt-3 border-t border-white/10">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                              Tipe Gaji Pokok Khusus
                            </label>
                            <ThemedSelect
                              value={salaryType}
                              onChange={(val) => setSalaryType(val as SalaryType)}
                              title="Tipe Gaji Pokok"
                              color="cyan"
                              options={[
                                { value: 'hourly', label: 'Per Jam' },
                                { value: 'daily', label: 'Per Hari / Shift' },
                              ]}
                              className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white font-semibold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                              Nominal Gaji Pokok Khusus (Rp)
                            </label>
                            <CommaNumberInput
                              value={salaryRate}
                              onChange={setSalaryRate}
                              className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white font-bold"
                            />
                          </div>
                        </div>

                        {selectedRoles.map((role) => {
                          const cfg =
                            incentiveMap[role] ||
                            roleConfigs[role]?.incentiveConfig || {
                              type: 'none',
                              rate: 0,
                              description: '',
                            };
                          return (
                            <div
                              key={role}
                              className="p-3.5 rounded-xl bg-[#0b0c10] border border-white/10 space-y-3"
                            >
                              <div className="text-xs font-black text-[#25F4EE]">
                                Custom Insentif: {roleLabels[role]}
                              </div>
                              {renderRoleIncentiveEditor(role, cfg, (updater) =>
                                setIncentiveMap((prev) => ({
                                  ...prev,
                                  [role]: updater(
                                    prev[role] ||
                                      roleConfigs[role]?.incentiveConfig || {
                                        type: 'none',
                                        rate: 0,
                                        description: '',
                                      }
                                  ),
                                }))
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Bonus Rangkap Role */}
                  {selectedRoles.length > 1 && (
                    <div className="p-4 rounded-2xl bg-[#161823] border border-purple-500/30 space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-black text-white flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[10px]">
                            Multi-Role
                          </span>
                          <span>Bonus Rangkap Role Penjualan Paket</span>
                        </h4>
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={multiRoleActive}
                            onChange={(e) => setMultiRoleActive(e.target.checked)}
                            className="w-4 h-4 rounded accent-purple-400"
                          />
                          <span className="text-xs font-bold text-purple-300">
                            {multiRoleActive ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </label>
                      </div>

                      {multiRoleActive && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                          <div>
                            <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                              Target Paket
                            </label>
                            <input
                              type="number"
                              min="1"
                              value={multiRoleThreshold}
                              onChange={(e) => setMultiRoleThreshold(Number(e.target.value))}
                              className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-white font-bold"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                              Nominal Benefit (Rp)
                            </label>
                            <CommaNumberInput
                              value={multiRoleBenefitValue}
                              onChange={setMultiRoleBenefitValue}
                              className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-purple-300 font-bold"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Bonus Omzet Bulanan */}
                  <div className="p-4 rounded-2xl bg-[#161823] border border-amber-500/30 space-y-3">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-black text-white flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">
                          Monthly Target
                        </span>
                        <span>Bonus Pencapaian Target Omzet Bulanan</span>
                      </h4>
                      <label className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={monthlyBonusActive}
                          onChange={(e) => setMonthlyBonusActive(e.target.checked)}
                          className="w-4 h-4 rounded accent-amber-400"
                        />
                        <span className="text-xs font-bold text-amber-300">
                          {monthlyBonusActive ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </label>
                    </div>

                    {monthlyBonusActive && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                        <div>
                          <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                            Target Omzet (Rp)
                          </label>
                          <CommaNumberInput
                            value={monthlyTargetOmzet}
                            onChange={setMonthlyTargetOmzet}
                            className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-amber-300 font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                            Persentase Bonus (%)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            value={monthlyBonusValue}
                            onChange={(e) =>
                              setMonthlyBonusValue(parseFloat(e.target.value) || 0)
                            }
                            className="w-full px-3 py-2 text-xs rounded-xl bg-[#0b0c10] border border-white/10 text-amber-300 font-bold"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center justify-between pt-4 border-t border-white/10">
              <button
                type="button"
                onClick={handleCancelEdit}
                className="px-3.5 py-2 rounded-xl bg-[#FE2C55]/15 hover:bg-[#FE2C55]/25 border border-[#FE2C55]/30 text-[#FE2C55] transition cursor-pointer flex items-center gap-1.5 text-xs font-bold"
              >
                <ArrowLeft className="w-4 h-4 text-[#FE2C55] stroke-[2.5]" />
                <span>Batal</span>
              </button>

              <button
                id="btn-submit-employee"
                type="submit"
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-[#FE2C55] text-white text-xs font-black shadow-lg shadow-[#FE2C55]/30 hover:bg-[#FE2C55]/90 active:scale-98 transition cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {editingId ? 'Simpan Perubahan Pegawai' : 'Daftarkan Pegawai Sekarang'}
                </span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Buatkan Password Baru untuk Pegawai */}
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
                  onNotify(
                    `Password baru untuk pegawai @${resetModalEmp.username} (${resetModalEmp.name}) berhasil disimpan!`,
                    'success'
                  );
                  setResetModalEmp(null);
                } catch (err: any) {
                  onNotify(
                    'Gagal mengubah password: ' + (err?.message || 'Kesalahan sistem'),
                    'error'
                  );
                }
              }}
              className="space-y-4"
            >
              <div className="p-3.5 rounded-xl bg-white/5 border border-white/10 text-xs text-zinc-300 space-y-2">
                <div className="flex items-center gap-2">
                  <Store className="w-4 h-4 text-[#25F4EE]" />
                  <span>
                    Nama Toko: <strong className="text-white">{currentUser.storeName}</strong>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>
                    Pegawai: <strong className="text-white">{resetModalEmp.name}</strong> • Username:{' '}
                    <strong className="text-[#25F4EE]">@{resetModalEmp.username}</strong>
                  </span>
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
                    onChange={(e) => setResetModalNewPass(e.target.value)}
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

      {/* Confirmation Modal */}
      <ConfirmModal
        isOpen={confirmModal.isOpen}
        title={confirmModal.title}
        message={confirmModal.message}
        type={confirmModal.type}
        confirmText={confirmModal.confirmText}
        onConfirm={confirmModal.onConfirm}
        onCancel={() => setConfirmModal((prev) => ({ ...prev, isOpen: false }))}
      />
    </div>
  );
};
