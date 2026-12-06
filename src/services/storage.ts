import { 
  StoreAccount, 
  Employee, 
  BallInventory, 
  AttendanceRecord, 
  SalesRecord, 
  ReturnRecord, 
  AdsCoinDeposit, 
  CashflowRecord,
  CurrentUser,
  SteamSortirRecord,
  BallDataRecord,
  ChannelFeeConfig,
  PersonalBudgetAllocation,
  PersonalExpenseRecord,
  PersonalBudgetCategory,
  ChatMessage,
  StoreAnnouncement,
  TagihanRecord,
  TagihanPaymentHistory,
  StoreShiftSchedule,
  ShiftSwapRequest,
  ScheduleNotification,
  LiveAlarmSettings,
  ShiftOperationalHours,
  ShiftWeekNumber,
  ShiftSwapStatus,
  ShiftSlotPosition,
  ShiftPeriodKey,
  WeekDayKey,
  StoreAlarmAudio,
  UserRole,
  RoleSalaryIncentiveConfig,
  IncentiveConfig,
  SalesRewardConfig,
  SalesRewardClaim,
  InputLayoutFormatKey,
  InputFormatLayoutConfig
} from '../types';
import { getDefaultSalesRewardConfig, normalizeSalesRewardConfig } from '../utils/salesReward';
import { createEmptyInputLayout, normalizeInputLayout } from '../utils/inputLayout';
import {
  SHIFT_SCHEDULE_SCHEMA_VERSION,
  createDefaultShiftSchedule,
  createDefaultShiftSlots,
  clearAllShiftSlots,
  DEFAULT_ALARM_SETTINGS,
  DEFAULT_OPERATIONAL_HOURS,
  getNextShiftOccurrenceDate,
  formatShortIndonesianDate,
  formatSlotShortLabel,
} from '../utils/shiftSchedule';
import { 
  db, 
  collection, 
  doc, 
  setDoc, 
  getDoc, 
  getDocs, 
  deleteDoc, 
  onSnapshot, 
  query, 
  where,
  type Unsubscribe 
} from './firebase';
import { FirestoreTelemetry } from './firestoreTelemetry';
import { formatNumber, getTodayString, evaluateBallQuality } from '../utils/formatters';
import { evaluateStoreIncentivesForPeriod, calculateSortirWorkerIncentive } from '../utils/incentiveCalculator';
import {
  getInvalidAttendanceIdsForSalary,
  getUnverifiedAttendanceIdsForSalary,
  getAttendanceOwnerVerificationStatus,
} from '../utils/attendanceAudit';

const STORAGE_KEYS = {
  STORES: 'shopee_lr_stores',
  CURRENT_USER: 'shopee_lr_current_user',
  EMPLOYEES: 'shopee_lr_employees',
  INVENTORY: 'shopee_lr_inventory',
  ATTENDANCE: 'shopee_lr_attendance',
  SALES: 'shopee_lr_sales',
  RETURNS: 'shopee_lr_returns',
  ADS_COINS: 'shopee_lr_adscoins',
  CASHFLOW: 'shopee_lr_cashflow',
  STEAM_SORTIR: 'shopee_lr_steamsortir',
  BALL_DATA: 'shopee_lr_ball_data',
  PERSONAL_BUDGET: 'seller_profit_personal_budget',
  PERSONAL_EXPENSES: 'seller_profit_personal_expenses',
  CHAT_MESSAGES: 'seller_profit_chat_messages',
  ANNOUNCEMENTS: 'seller_profit_announcements',
  USER_PROFILES: 'seller_profit_user_profiles',
  TAGIHAN: 'seller_profit_tagihan',
  DELETED_EMPLOYEES: 'seller_profit_deleted_employee_ids',
  DELETED_SALES: 'seller_profit_deleted_sales_ids',
  PENDING_SALE_ADDS: 'seller_profit_pending_sale_adds',
  PENDING_SALE_UPDATES: 'seller_profit_pending_sale_updates',
  PENDING_SALE_DELETES: 'seller_profit_pending_sale_deletes',
  SYNCED_SALES: 'seller_profit_synced_sale_ids',
  CASHFLOW_DEMO_SEEDED_PREFIX: 'seller_profit_cashflow_demo_seeded_',
  DELETED_CHAT_PREFIX: 'seller_profit_deleted_chat_ids_',
  SHIFT_SCHEDULES: 'seller_profit_shift_schedules',
  SHIFT_SWAP_REQUESTS: 'seller_profit_shift_swap_requests',
  SCHEDULE_NOTIFICATIONS: 'seller_profit_schedule_notifications',
  ALARM_AUDIO: 'seller_profit_alarm_audio',
  SALES_REWARDS: 'seller_profit_sales_rewards',
};

export type ManagedCollection =
  | 'stores'
  | 'employees'
  | 'inventory_balls'
  | 'attendance'
  | 'sales'
  | 'returns'
  | 'ads_coins'
  | 'cashflow'
  | 'steam_sortir'
  | 'ball_data'
  | 'tagihan'
  | 'announcements'
  | 'personal_expenses'
  | 'shift_schedules'
  | 'shift_swap_requests'
  | 'schedule_notifications'
  | 'alarm_audio'
  | 'sales_rewards';

interface ManagedCollectionConfig {
  storageKey: string;
  notifyEvent: string;
  deletedKey: string;
  pendingAddsKey: string;
  pendingUpdatesKey: string;
  pendingDeletesKey: string;
  syncedIdsKey: string;
  cloudSyncedFlagKey: string;
}

const MANAGED_COLLECTION_CONFIG: Record<ManagedCollection, ManagedCollectionConfig> = {
  stores: {
    storageKey: STORAGE_KEYS.STORES,
    notifyEvent: 'stores',
    deletedKey: 'seller_profit_deleted_map_stores',
    pendingAddsKey: 'seller_profit_pending_adds_stores',
    pendingUpdatesKey: 'seller_profit_pending_updates_stores',
    pendingDeletesKey: 'seller_profit_pending_deletes_stores',
    syncedIdsKey: 'seller_profit_synced_ids_stores',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_stores',
  },
  employees: {
    storageKey: STORAGE_KEYS.EMPLOYEES,
    notifyEvent: 'employees',
    deletedKey: 'seller_profit_deleted_map_employees',
    pendingAddsKey: 'seller_profit_pending_adds_employees',
    pendingUpdatesKey: 'seller_profit_pending_updates_employees',
    pendingDeletesKey: 'seller_profit_pending_deletes_employees',
    syncedIdsKey: 'seller_profit_synced_ids_employees',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_employees',
  },
  inventory_balls: {
    storageKey: STORAGE_KEYS.INVENTORY,
    notifyEvent: 'inventory',
    deletedKey: 'seller_profit_deleted_map_inventory_balls',
    pendingAddsKey: 'seller_profit_pending_adds_inventory_balls',
    pendingUpdatesKey: 'seller_profit_pending_updates_inventory_balls',
    pendingDeletesKey: 'seller_profit_pending_deletes_inventory_balls',
    syncedIdsKey: 'seller_profit_synced_ids_inventory_balls',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_inventory_balls',
  },
  attendance: {
    storageKey: STORAGE_KEYS.ATTENDANCE,
    notifyEvent: 'attendance',
    deletedKey: 'seller_profit_deleted_map_attendance',
    pendingAddsKey: 'seller_profit_pending_adds_attendance',
    pendingUpdatesKey: 'seller_profit_pending_updates_attendance',
    pendingDeletesKey: 'seller_profit_pending_deletes_attendance',
    syncedIdsKey: 'seller_profit_synced_ids_attendance',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_attendance',
  },
  sales: {
    storageKey: STORAGE_KEYS.SALES,
    notifyEvent: 'sales',
    deletedKey: STORAGE_KEYS.DELETED_SALES,
    pendingAddsKey: STORAGE_KEYS.PENDING_SALE_ADDS,
    pendingUpdatesKey: STORAGE_KEYS.PENDING_SALE_UPDATES,
    pendingDeletesKey: STORAGE_KEYS.PENDING_SALE_DELETES,
    syncedIdsKey: STORAGE_KEYS.SYNCED_SALES,
    cloudSyncedFlagKey: 'seller_profit_cloud_init_sales',
  },
  returns: {
    storageKey: STORAGE_KEYS.RETURNS,
    notifyEvent: 'returns',
    deletedKey: 'seller_profit_deleted_map_returns',
    pendingAddsKey: 'seller_profit_pending_adds_returns',
    pendingUpdatesKey: 'seller_profit_pending_updates_returns',
    pendingDeletesKey: 'seller_profit_pending_deletes_returns',
    syncedIdsKey: 'seller_profit_synced_ids_returns',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_returns',
  },
  ads_coins: {
    storageKey: STORAGE_KEYS.ADS_COINS,
    notifyEvent: 'ads_coins',
    deletedKey: 'seller_profit_deleted_map_ads_coins',
    pendingAddsKey: 'seller_profit_pending_adds_ads_coins',
    pendingUpdatesKey: 'seller_profit_pending_updates_ads_coins',
    pendingDeletesKey: 'seller_profit_pending_deletes_ads_coins',
    syncedIdsKey: 'seller_profit_synced_ids_ads_coins',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_ads_coins',
  },
  cashflow: {
    storageKey: STORAGE_KEYS.CASHFLOW,
    notifyEvent: 'cashflow',
    deletedKey: 'seller_profit_deleted_map_cashflow',
    pendingAddsKey: 'seller_profit_pending_adds_cashflow',
    pendingUpdatesKey: 'seller_profit_pending_updates_cashflow',
    pendingDeletesKey: 'seller_profit_pending_deletes_cashflow',
    syncedIdsKey: 'seller_profit_synced_ids_cashflow',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_cashflow',
  },
  steam_sortir: {
    storageKey: STORAGE_KEYS.STEAM_SORTIR,
    notifyEvent: 'steam_sortir',
    deletedKey: 'seller_profit_deleted_map_steam_sortir',
    pendingAddsKey: 'seller_profit_pending_adds_steam_sortir',
    pendingUpdatesKey: 'seller_profit_pending_updates_steam_sortir',
    pendingDeletesKey: 'seller_profit_pending_deletes_steam_sortir',
    syncedIdsKey: 'seller_profit_synced_ids_steam_sortir',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_steam_sortir',
  },
  ball_data: {
    storageKey: STORAGE_KEYS.BALL_DATA,
    notifyEvent: 'ball_data',
    deletedKey: 'seller_profit_deleted_map_ball_data',
    pendingAddsKey: 'seller_profit_pending_adds_ball_data',
    pendingUpdatesKey: 'seller_profit_pending_updates_ball_data',
    pendingDeletesKey: 'seller_profit_pending_deletes_ball_data',
    syncedIdsKey: 'seller_profit_synced_ids_ball_data',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_ball_data',
  },
  tagihan: {
    storageKey: STORAGE_KEYS.TAGIHAN,
    notifyEvent: 'tagihan',
    deletedKey: 'seller_profit_deleted_map_tagihan',
    pendingAddsKey: 'seller_profit_pending_adds_tagihan',
    pendingUpdatesKey: 'seller_profit_pending_updates_tagihan',
    pendingDeletesKey: 'seller_profit_pending_deletes_tagihan',
    syncedIdsKey: 'seller_profit_synced_ids_tagihan',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_tagihan',
  },
  announcements: {
    storageKey: STORAGE_KEYS.ANNOUNCEMENTS,
    notifyEvent: 'announcements',
    deletedKey: 'seller_profit_deleted_map_announcements',
    pendingAddsKey: 'seller_profit_pending_adds_announcements',
    pendingUpdatesKey: 'seller_profit_pending_updates_announcements',
    pendingDeletesKey: 'seller_profit_pending_deletes_announcements',
    syncedIdsKey: 'seller_profit_synced_ids_announcements',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_announcements',
  },
  personal_expenses: {
    storageKey: STORAGE_KEYS.PERSONAL_EXPENSES,
    notifyEvent: 'personal_expenses',
    deletedKey: 'seller_profit_deleted_map_personal_expenses',
    pendingAddsKey: 'seller_profit_pending_adds_personal_expenses',
    pendingUpdatesKey: 'seller_profit_pending_updates_personal_expenses',
    pendingDeletesKey: 'seller_profit_pending_deletes_personal_expenses',
    syncedIdsKey: 'seller_profit_synced_ids_personal_expenses',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_personal_expenses',
  },
  shift_schedules: {
    storageKey: STORAGE_KEYS.SHIFT_SCHEDULES,
    notifyEvent: 'shift_schedules',
    deletedKey: 'seller_profit_deleted_map_shift_schedules',
    pendingAddsKey: 'seller_profit_pending_adds_shift_schedules',
    pendingUpdatesKey: 'seller_profit_pending_updates_shift_schedules',
    pendingDeletesKey: 'seller_profit_pending_deletes_shift_schedules',
    syncedIdsKey: 'seller_profit_synced_ids_shift_schedules',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_shift_schedules',
  },
  shift_swap_requests: {
    storageKey: STORAGE_KEYS.SHIFT_SWAP_REQUESTS,
    notifyEvent: 'shift_swap_requests',
    deletedKey: 'seller_profit_deleted_map_shift_swap_requests',
    pendingAddsKey: 'seller_profit_pending_adds_shift_swap_requests',
    pendingUpdatesKey: 'seller_profit_pending_updates_shift_swap_requests',
    pendingDeletesKey: 'seller_profit_pending_deletes_shift_swap_requests',
    syncedIdsKey: 'seller_profit_synced_ids_shift_swap_requests',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_shift_swap_requests',
  },
  schedule_notifications: {
    storageKey: STORAGE_KEYS.SCHEDULE_NOTIFICATIONS,
    notifyEvent: 'schedule_notifications',
    deletedKey: 'seller_profit_deleted_map_schedule_notifications',
    pendingAddsKey: 'seller_profit_pending_adds_schedule_notifications',
    pendingUpdatesKey: 'seller_profit_pending_updates_schedule_notifications',
    pendingDeletesKey: 'seller_profit_pending_deletes_schedule_notifications',
    syncedIdsKey: 'seller_profit_synced_ids_schedule_notifications',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_schedule_notifications',
  },
  alarm_audio: {
    storageKey: STORAGE_KEYS.ALARM_AUDIO,
    notifyEvent: 'alarm_audio',
    deletedKey: 'seller_profit_deleted_map_alarm_audio',
    pendingAddsKey: 'seller_profit_pending_adds_alarm_audio',
    pendingUpdatesKey: 'seller_profit_pending_updates_alarm_audio',
    pendingDeletesKey: 'seller_profit_pending_deletes_alarm_audio',
    syncedIdsKey: 'seller_profit_synced_ids_alarm_audio',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_alarm_audio',
  },
  sales_rewards: {
    storageKey: STORAGE_KEYS.SALES_REWARDS,
    notifyEvent: 'sales_rewards',
    deletedKey: 'seller_profit_deleted_map_sales_rewards',
    pendingAddsKey: 'seller_profit_pending_adds_sales_rewards',
    pendingUpdatesKey: 'seller_profit_pending_updates_sales_rewards',
    pendingDeletesKey: 'seller_profit_pending_deletes_sales_rewards',
    syncedIdsKey: 'seller_profit_synced_ids_sales_rewards',
    cloudSyncedFlagKey: 'seller_profit_cloud_init_sales_rewards',
  },
};

export const DEFAULT_CHANNEL_FEES: ChannelFeeConfig[] = [
  { id: 'ch-shopee', channel: 'shopee', name: 'Shopee', adminPercentage: 8.5, serviceFeePerOrder: 1250, isActive: true },
  { id: 'ch-tiktok', channel: 'tiktok', name: 'TikTok', adminPercentage: 7.5, serviceFeePerOrder: 2000, isActive: true },
  { id: 'ch-tokopedia', channel: 'tokopedia', name: 'Tokopedia', adminPercentage: 6.5, serviceFeePerOrder: 1000, isActive: true },
  { id: 'ch-offline', channel: 'offline', name: 'Offline', adminPercentage: 0, serviceFeePerOrder: 0, isActive: true },
  { id: 'ch-whatsapp', channel: 'whatsapp', name: 'WhatsApp', adminPercentage: 0, serviceFeePerOrder: 0, isActive: true },
  { id: 'ch-lainnya', channel: 'lainnya', name: 'Lainnya', adminPercentage: 6.0, serviceFeePerOrder: 1000, isActive: true },
];

export const DEFAULT_ROLE_CONFIGS: Record<UserRole, RoleSalaryIncentiveConfig> = {
  owner: {
    role: 'owner',
    salaryType: 'daily',
    salaryRate: 250000,
    incentiveConfig: { type: 'none', rate: 0, description: 'Tanpa insentif tambahan' },
  },
  manager: {
    role: 'manager',
    salaryType: 'daily',
    salaryRate: 150000,
    incentiveConfig: { type: 'none', rate: 0, description: 'Tanpa insentif tambahan' },
  },
  investor: {
    role: 'investor',
    salaryType: 'daily',
    salaryRate: 0,
    incentiveConfig: { type: 'none', rate: 0, description: 'Akses pantau & bagi hasil investor' },
  },
  host: {
    role: 'host',
    salaryType: 'hourly',
    salaryRate: 35000,
    incentiveConfig: {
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
  },
  admin_toko: {
    role: 'admin_toko',
    salaryType: 'daily',
    salaryRate: 80000,
    incentiveConfig: {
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
  },
  sortir: {
    role: 'sortir',
    salaryType: 'daily',
    salaryRate: 120000,
    incentiveConfig: {
      type: 'per_ball_pcs',
      rate: 150,
      sortirUkurRate: 0,
      sortirSortirRate: 150,
      sortirSetUpRate: 0,
      description: 'Insentif per pcs sortir (Ukur, Sortir, Set Up)',
    },
  },
  steam: {
    role: 'steam',
    salaryType: 'daily',
    salaryRate: 110000,
    incentiveConfig: { type: 'per_ball_pcs', rate: 200, description: 'Insentif per pcs steam' },
  },
  bongkar_ball: {
    role: 'bongkar_ball',
    salaryType: 'daily',
    salaryRate: 100000,
    incentiveConfig: { type: 'per_bongkar_ball_input', rate: 10000, description: 'Insentif per input bongkar ball' },
  },
  assisten: {
    role: 'assisten',
    salaryType: 'daily',
    salaryRate: 90000,
    incentiveConfig: {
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
  },
  training: {
    role: 'training',
    salaryType: 'daily',
    salaryRate: 50000,
    incentiveConfig: { type: 'none', rate: 0, description: 'Insentif / honor pendampingan training' },
  },
};

// Default initial dummy data for realistic store demonstration
const DEFAULT_STORE: StoreAccount = {
  id: 'store-shopee-01',
  storeName: 'Fashion Thrift & Apparel Official',
  ownerUsername: 'owner',
  ownerPassword: '123',
  createdAt: new Date().toISOString(),
  settings: {
    adminPromoName: 'Marketplace Live Cashback Ekstra 8.5%',
    adminPromoPercentage: 8.5,
    serviceFeePerOrder: 1250,
    returnMechanism: 'detail',
    estimateReturnPercentage: 3.0,
    channelFees: DEFAULT_CHANNEL_FEES,
  }
};

const DEFAULT_EMPLOYEES: Employee[] = [
  {
    id: 'emp-1',
    storeId: 'store-shopee-01',
    name: 'Siti Rahma',
    username: 'siti_host',
    password: '123',
    roles: ['host', 'admin_toko'],
    salaryType: 'hourly',
    salaryRate: 35000,
    incentiveConfigs: {
      host: { 
        type: 'per_pcs_sold', 
        rate: 1000, 
        description: 'Rp 1.000 per pcs terjual saat live',
        hasSeparateBundlingSatuan: true,
        satuanRate: 1000,
        satuanIncentiveType: 'per_pcs_sold',
        bundlingRate: 2500,
        bundlingIncentiveType: 'per_package_sold',
        hasTierRule: true,
        tierThresholdPackages: 15,
        tierRate: 3000,
        tierRateBundling: 3000,
        tierRateSatuan: 1500,
        tierCalculationMode: 'excess_only',
      },
      admin_toko: { 
        type: 'per_package_sold', 
        rate: 500, 
        description: 'Rp 500 per paket diproses',
        hasTierRule: true,
        tierThresholdPackages: 15,
        tierRate: 1500,
        tierRateBundling: 1500,
        tierRateSatuan: 1000,
        tierCalculationMode: 'excess_only',
      },
    },
    isActive: true,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'emp-2',
    storeId: 'store-shopee-01',
    name: 'Budi Santoso',
    username: 'budi_sortir',
    password: '123',
    roles: ['sortir'],
    salaryType: 'daily',
    salaryRate: 120000,
    incentiveConfigs: {
      sortir: { type: 'per_ball_pcs', rate: 150, description: 'Rp 150 per pcs sortir' },
    },
    isActive: true,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'emp-3',
    storeId: 'store-shopee-01',
    name: 'Dina Steam',
    username: 'dina_steam',
    password: '123',
    roles: ['steam'],
    salaryType: 'daily',
    salaryRate: 110000,
    incentiveConfigs: {
      steam: { type: 'per_ball_pcs', rate: 200, description: 'Rp 200 per pcs steam' },
    },
    isActive: true,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'emp-4',
    storeId: 'store-shopee-01',
    name: 'Owner Toko (Bambang)',
    username: 'owner',
    password: '123',
    roles: ['owner'],
    salaryType: 'daily',
    salaryRate: 250000,
    incentiveConfigs: {
      owner: { type: 'profit_percentage', rate: 0, description: 'Owner Profit' },
    },
    isActive: true,
    createdAt: new Date().toISOString(),
  }
];

const DEFAULT_INVENTORY: BallInventory[] = [
  {
    id: 'ball-01',
    storeId: 'store-shopee-01',
    date: new Date(Date.now() - 86400000 * 2).toISOString().slice(0, 10),
    ballType: 'Ball Knit Import Korea Grade A',
    weightKg: 50,
    pcsKepala: 115,
    pcsBadan: 175,
    pcsKaki: 60,
    ballQuality: 'sangat_bagus',
    modalPrice: 6500000,
    pcsCount: 350,
    shippingCost: 250000,
    steamCost: 150000,
    sortirCost: 100000,
    hppPerPcs: Math.round((6500000 + 250000 + 150000 + 100000) / 350),
    returnMechanism: 'detail',
    estimateReturnPercentage: 3.0,
    createdAt: new Date().toISOString(),
  },
  {
    id: 'ball-02',
    storeId: 'store-shopee-01',
    date: new Date(Date.now() - 86400000 * 1).toISOString().slice(0, 10),
    ballType: 'Ball Cardigan & Blouse Japan',
    weightKg: 45,
    pcsKepala: 85,
    pcsBadan: 155,
    pcsKaki: 60,
    ballQuality: 'bagus',
    modalPrice: 5500000,
    pcsCount: 300,
    shippingCost: 200000,
    steamCost: 150000,
    sortirCost: 100000,
    hppPerPcs: Math.round((5500000 + 200000 + 150000 + 100000) / 300),
    returnMechanism: 'detail',
    estimateReturnPercentage: 3.0,
    createdAt: new Date().toISOString(),
  }
];

const DEFAULT_BALL_DATA: BallDataRecord[] = [
  {
    id: 'ball-data-01',
    storeId: 'store-shopee-01',
    date: new Date(Date.now() - 86400000 * 2).toISOString().slice(0, 10),
    ballName: 'Ball Knit Import Korea Grade A',
    weightKg: 50,
    pcsTotal: 350,
    pcsKepala: 115,
    pcsBadan: 175,
    pcsKaki: 60,
    qualityGrade: 'sangat_bagus',
    inventoryBallId: 'ball-01',
    notes: 'Kepala > 100 pcs & total isi > 270 pcs (Sangat Bagus)',
    recordedBy: 'Owner Toko (Bambang)',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    id: 'ball-data-02',
    storeId: 'store-shopee-01',
    date: new Date(Date.now() - 86400000 * 1).toISOString().slice(0, 10),
    ballName: 'Ball Cardigan & Blouse Japan',
    weightKg: 45,
    pcsTotal: 300,
    pcsKepala: 85,
    pcsBadan: 155,
    pcsKaki: 60,
    qualityGrade: 'bagus',
    inventoryBallId: 'ball-02',
    notes: 'Kepala 71-100 pcs & total isi > 270 pcs (Bagus)',
    recordedBy: 'Owner Toko (Bambang)',
    createdAt: new Date(Date.now() - 86400000 * 1).toISOString(),
  },
  {
    id: 'ball-data-03',
    storeId: 'store-shopee-01',
    date: new Date(Date.now() - 86400000 * 4).toISOString().slice(0, 10),
    ballName: 'Ball Crewneck & Hoodie Vintage #03',
    weightKg: 45,
    pcsTotal: 255,
    pcsKepala: 82,
    pcsBadan: 118,
    pcsKaki: 55,
    qualityGrade: 'biasa',
    notes: 'Kepala 71-100 pcs & isi ≤ 270 pcs (Biasa)',
    recordedBy: 'Owner Toko (Bambang)',
    createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
  },
  {
    id: 'ball-data-04',
    storeId: 'store-shopee-01',
    date: new Date(Date.now() - 86400000 * 6).toISOString().slice(0, 10),
    ballName: 'Ball Kaos Oblong Mix Seri #04',
    weightKg: 40,
    pcsTotal: 235,
    pcsKepala: 55,
    pcsBadan: 110,
    pcsKaki: 70,
    qualityGrade: 'jelek',
    notes: 'Kepala ≤ 70 pcs & isi < 250 pcs (Jelek)',
    recordedBy: 'Owner Toko (Bambang)',
    createdAt: new Date(Date.now() - 86400000 * 6).toISOString(),
  }
];

const DEFAULT_ADS_COIN: AdsCoinDeposit[] = [
  {
    id: 'adscoin-1',
    storeId: 'store-shopee-01',
    date: new Date(Date.now() - 86400000 * 3).toISOString().slice(0, 10),
    adsAmount: 1500000,
    coinAmount: 500000,
    notes: 'Topup awal Marketplace Ads & Koin Cashback Live',
    createdAt: new Date().toISOString(),
  }
];

const DEFAULT_SALES: SalesRecord[] = [
  {
    id: 'sale-demo-1',
    storeId: 'store-shopee-01',
    date: new Date().toISOString().slice(0, 10),
    salesType: 'live',
    salesChannel: 'tiktok_live',
    channelName: 'TikTok Live',
    category: 'pakaian_jadi',
    saleFormat: 'bundling',
    bundlingPcs: 60,
    bundlingPackages: 30,
    bundlingOmzet: 3600000,
    satuanPcs: 0,
    satuanPackages: 0,
    satuanOmzet: 0,
    hostIds: ['emp-1'],
    hostNames: ['Siti Rahma'],
    adminIds: ['emp-1'],
    adminNames: ['Siti Rahma'],
    adminId: 'emp-1',
    adminName: 'Siti Rahma',
    omzet: 3600000,
    pcsSold: 60,
    packagesSold: 30,
    hoursWorked: 4,
    coinUsed: 50000,
    adsUsed: 100000,
    notes: 'Sesi Siang Live Promo Bundling Knitwear',
    recordedBy: 'Owner Toko (Bambang)',
    createdAt: new Date().toISOString(),
  },
  {
    id: 'sale-demo-2',
    storeId: 'store-shopee-01',
    date: new Date(Date.now() - 86400000 * 1).toISOString().slice(0, 10),
    salesType: 'live',
    salesChannel: 'shopee_live',
    channelName: 'Shopee Live',
    category: 'hijab_muslim',
    saleFormat: 'satuan',
    satuanPcs: 45,
    satuanPackages: 35,
    satuanOmzet: 2800000,
    bundlingPcs: 0,
    bundlingPackages: 0,
    bundlingOmzet: 0,
    hostIds: ['emp-1'],
    hostNames: ['Siti Rahma'],
    adminIds: ['emp-1'],
    adminNames: ['Siti Rahma'],
    adminId: 'emp-1',
    adminName: 'Siti Rahma',
    omzet: 2800000,
    pcsSold: 45,
    packagesSold: 35,
    hoursWorked: 3.5,
    coinUsed: 40000,
    adsUsed: 80000,
    notes: 'Live Malam Flash Sale Satuan Blouse & Hijab',
    recordedBy: 'Owner Toko (Bambang)',
    createdAt: new Date(Date.now() - 86400000 * 1).toISOString(),
  },
  {
    id: 'sale-demo-3',
    storeId: 'store-shopee-01',
    date: new Date(Date.now() - 86400000 * 2).toISOString().slice(0, 10),
    salesType: 'live',
    salesChannel: 'tiktok_live',
    channelName: 'TikTok Live',
    category: 'thrift_vintage',
    saleFormat: 'campuran',
    satuanPcs: 25,
    satuanPackages: 20,
    satuanOmzet: 1500000,
    bundlingPcs: 40,
    bundlingPackages: 20,
    bundlingOmzet: 2500000,
    hostIds: ['emp-1'],
    hostNames: ['Siti Rahma'],
    adminIds: ['emp-1'],
    adminNames: ['Siti Rahma'],
    adminId: 'emp-1',
    adminName: 'Siti Rahma',
    omzet: 4000000,
    pcsSold: 65,
    packagesSold: 40,
    hoursWorked: 4.5,
    coinUsed: 60000,
    adsUsed: 120000,
    notes: 'Live Thrift Spesial Campuran Satuan & Paket',
    recordedBy: 'Owner Toko (Bambang)',
    createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
  },
  {
    id: 'sale-demo-4',
    storeId: 'store-shopee-01',
    date: new Date(Date.now() - 86400000 * 3).toISOString().slice(0, 10),
    salesType: 'non_live',
    salesChannel: 'shopee_reguler',
    channelName: 'Shopee Reguler',
    category: 'pakaian_jadi',
    omzet: 2200000,
    pcsSold: 32,
    packagesSold: 28,
    adsUsed: 50000,
    coinUsed: 0,
    paymentMethod: 'shopeepay',
    notes: 'Order Masuk Reguler Marketplace',
    recordedBy: 'Owner Toko (Bambang)',
    createdAt: new Date(Date.now() - 86400000 * 3).toISOString(),
  },
  {
    id: 'sale-demo-5',
    storeId: 'store-shopee-01',
    date: new Date(Date.now() - 86400000 * 4).toISOString().slice(0, 10),
    salesType: 'non_live',
    salesChannel: 'offline_store',
    channelName: 'Toko Offline',
    category: 'pakaian_jadi',
    omzet: 3500000,
    pcsSold: 48,
    packagesSold: 30,
    adsUsed: 0,
    coinUsed: 0,
    paymentMethod: 'cash',
    notes: 'Penjualan Pengunjung Toko Fisik Weekend',
    recordedBy: 'Owner Toko (Bambang)',
    createdAt: new Date(Date.now() - 86400000 * 4).toISOString(),
  }
];

type SyncListener = (collectionName: string) => void;

export class StorageService {
  private static listeners: Set<SyncListener> = new Set();
  private static activeUnsubscribes: Unsubscribe[] = [];
  private static isSyncing = false;
  private static lastSyncTime = 0;

  public static subscribe(listener: SyncListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private static inMemoryCache: Map<string, string> = new Map();
  private static dirtyMemoryKeys: Set<string> = new Set();

  public static safeGetItem(key: string): string | null {
    if (this.dirtyMemoryKeys.has(key) && this.inMemoryCache.has(key)) {
      return this.inMemoryCache.get(key) || null;
    }
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const val = localStorage.getItem(key);
        if (val !== null) {
          this.inMemoryCache.set(key, val);
          return val;
        }
      }
    } catch (e) {
      console.warn(`safeGetItem reading localStorage notice for ${key}:`, e);
    }
    return this.inMemoryCache.get(key) || null;
  }

  public static safeSetItem(key: string, value: string): void {
    this.inMemoryCache.set(key, value);
    if (typeof window === 'undefined' || !window.localStorage) return;

    try {
      localStorage.setItem(key, value);
      this.dirtyMemoryKeys.delete(key);
    } catch (e: any) {
      console.warn(`localStorage.setItem error for key ${key}, executing cleanup & recovery:`, e);
      try {
        // Sanitize cashflow images if quota exceeded
        const cashRaw = localStorage.getItem(STORAGE_KEYS.CASHFLOW);
        if (cashRaw) {
          try {
            const list: CashflowRecord[] = JSON.parse(cashRaw);
            let cleaned = false;
            list.forEach(item => {
              if (item.proofImageUrl && item.proofImageUrl.length > 50000) {
                item.proofImageUrl = item.proofImageUrl.slice(0, 100) + '...';
                cleaned = true;
              }
            });
            if (cleaned) {
              localStorage.setItem(STORAGE_KEYS.CASHFLOW, JSON.stringify(list));
            }
          } catch {}
        }
        localStorage.setItem(key, value);
        this.dirtyMemoryKeys.delete(key);
      } catch (e2) {
        this.dirtyMemoryKeys.add(key);
        console.warn(`localStorage quota still exceeded for ${key}. Kept safely in in-memory cache.`);
      }
    }
  }

  public static safeRemoveItem(key: string): void {
    this.inMemoryCache.delete(key);
    this.dirtyMemoryKeys.delete(key);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.removeItem(key);
      }
    } catch (e) {
      console.warn(`safeRemoveItem notice for ${key}:`, e);
    }
  }

  private static pendingNotifyTimer: any = null;
  private static pendingCollections: Set<string> = new Set<string>();

  private static notifyListeners(collectionName: string) {
    this.pendingCollections.add(collectionName);
    if (this.pendingNotifyTimer) return;
    this.pendingNotifyTimer = setTimeout(() => {
      this.pendingNotifyTimer = null;
      const collections = Array.from(this.pendingCollections);
      this.pendingCollections.clear();
      collections.forEach(col => {
        this.listeners.forEach(fn => {
          try {
            fn(col);
          } catch (err) {
            console.error('Error in sync listener:', err);
          }
        });

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('seller_profit_data_updated', {
            detail: { collectionName: col, timestamp: Date.now() }
          }));
        }
      });
    }, 40);
  }

  // Helper to remove any undefined fields before sending to Firestore
  public static cleanForFirestore<T>(data: T): T {
    if (data === undefined || data === null) return data;
    return JSON.parse(JSON.stringify(data));
  }

  // Helper to merge cloud and local lists without losing newer local edits
  private static mergeLists<T extends { id: string; updatedAt?: string; createdAt?: string }>(cloudItems: T[], localItems: T[]): T[] {
    const map = new Map<string, T>();
    // Seed with local items
    (localItems || []).forEach(item => {
      if (item && item.id) {
        map.set(item.id, item);
      }
    });
    // Cloud items overwrite unless local item has a strictly newer updatedAt
    (cloudItems || []).forEach(item => {
      if (item && item.id) {
        const existing = map.get(item.id);
        if (existing) {
          const localUpdated = existing.updatedAt ? Date.parse(existing.updatedAt) || 0 : 0;
          const cloudUpdated = item.updatedAt ? Date.parse(item.updatedAt) || 0 : 0;
          if (localUpdated > cloudUpdated) {
            return;
          }
        }
        map.set(item.id, item);
      }
    });
    return Array.from(map.values());
  }

  public static getDeletedEmployeeIds(): Set<string> {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.DELETED_EMPLOYEES);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return new Set(arr);
      }
    } catch {}
    return new Set<string>();
  }

  public static recordDeletedEmployeeId(id: string, username?: string): void {
    try {
      const set = this.getDeletedEmployeeIds();
      if (id) set.add(id);
      if (username) set.add(username.toLowerCase().trim().replace(/\s+/g, ''));
      this.safeSetItem(STORAGE_KEYS.DELETED_EMPLOYEES, JSON.stringify(Array.from(set)));
    } catch {}
  }

  public static clearDeletedEmployeeId(id: string, username?: string): void {
    try {
      const set = this.getDeletedEmployeeIds();
      if (id) set.delete(id);
      if (username) set.delete(username.toLowerCase().trim().replace(/\s+/g, ''));
      this.safeSetItem(STORAGE_KEYS.DELETED_EMPLOYEES, JSON.stringify(Array.from(set)));
    } catch {}
  }

  private static collectionOpQueues: Map<string, Promise<void>> = new Map();
  private static activeCloudOps: Set<string> = new Set();
  private static onlineFlushRegistered = false;

  private static isNetworkOnline(): boolean {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  public static getRecordTimestampMs(item?: { deletedAt?: string; updatedAt?: string; createdAt?: string } | null): number {
    if (!item) return 0;
    const raw = item.deletedAt || item.updatedAt || item.createdAt || '';
    if (!raw) return 0;
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private static getSaleTimestampMs(sale?: Partial<SalesRecord> | null): number {
    return this.getRecordTimestampMs(sale);
  }

  public static hasCloudSyncedOnce(col: ManagedCollection): boolean {
    try {
      return this.safeGetItem(MANAGED_COLLECTION_CONFIG[col].cloudSyncedFlagKey) === '1';
    } catch {
      return false;
    }
  }

  private static markCloudSyncedOnce(col: ManagedCollection): void {
    try {
      this.safeSetItem(MANAGED_COLLECTION_CONFIG[col].cloudSyncedFlagKey, '1');
    } catch {}
  }

  private static getDeletedMap(col: ManagedCollection): Record<string, string> {
    try {
      const raw = this.safeGetItem(MANAGED_COLLECTION_CONFIG[col].deletedKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const migrated: Record<string, string> = {};
          parsed.forEach(id => {
            if (typeof id === 'string' && id) migrated[id] = '';
          });
          return migrated;
        }
        if (parsed && typeof parsed === 'object') {
          return parsed as Record<string, string>;
        }
      }
    } catch {}
    return {};
  }

  private static saveDeletedMap(col: ManagedCollection, map: Record<string, string>): void {
    this.safeSetItem(MANAGED_COLLECTION_CONFIG[col].deletedKey, JSON.stringify(map));
  }

  public static getDeletedRecordIds(col: ManagedCollection): Set<string> {
    return new Set<string>(Object.keys(this.getDeletedMap(col)));
  }

  public static isRecordDeleted(col: ManagedCollection, id: string): boolean {
    if (!id) return false;
    const map = this.getDeletedMap(col);
    const pendingDeletes = this.getPendingDeletesMap(col);
    return map[id] !== undefined || pendingDeletes[id] !== undefined;
  }

  public static recordDeletedRecordId(col: ManagedCollection, id: string, deletedAt?: string): void {
    try {
      if (!id) return;
      const map = this.getDeletedMap(col);
      const prevTs = map[id] ? Date.parse(map[id]) || 0 : 0;
      const nextIso = deletedAt || new Date(Math.max(Date.now(), prevTs + 1)).toISOString();
      map[id] = nextIso;
      this.saveDeletedMap(col, map);
    } catch {}
  }

  public static clearDeletedRecordId(col: ManagedCollection, id: string): void {
    try {
      if (!id) return;
      const map = this.getDeletedMap(col);
      if (id in map) {
        delete map[id];
        this.saveDeletedMap(col, map);
      }
    } catch {}
  }

  private static getPendingAddsSet(col: ManagedCollection): Set<string> {
    try {
      const raw = this.safeGetItem(MANAGED_COLLECTION_CONFIG[col].pendingAddsKey);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return new Set(arr.filter((x): x is string => typeof x === 'string' && Boolean(x)));
      }
    } catch {}
    return new Set<string>();
  }

  private static savePendingAddsSet(col: ManagedCollection, set: Set<string>): void {
    this.safeSetItem(MANAGED_COLLECTION_CONFIG[col].pendingAddsKey, JSON.stringify(Array.from(set)));
  }

  private static getPendingUpdatesMap<T = any>(col: ManagedCollection): Record<string, T> {
    try {
      const raw = this.safeGetItem(MANAGED_COLLECTION_CONFIG[col].pendingUpdatesKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, T>;
        }
      }
    } catch {}
    return {};
  }

  private static savePendingUpdatesMap<T = any>(col: ManagedCollection, map: Record<string, T>): void {
    this.safeSetItem(MANAGED_COLLECTION_CONFIG[col].pendingUpdatesKey, JSON.stringify(map));
  }

  private static getPendingDeletesMap(col: ManagedCollection): Record<string, string> {
    try {
      const raw = this.safeGetItem(MANAGED_COLLECTION_CONFIG[col].pendingDeletesKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, string>;
        }
      }
    } catch {}
    return {};
  }

  private static savePendingDeletesMap(col: ManagedCollection, map: Record<string, string>): void {
    this.safeSetItem(MANAGED_COLLECTION_CONFIG[col].pendingDeletesKey, JSON.stringify(map));
  }

  private static getSyncedIdsSet(col: ManagedCollection): Set<string> {
    try {
      const raw = this.safeGetItem(MANAGED_COLLECTION_CONFIG[col].syncedIdsKey);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return new Set(arr.filter((x): x is string => typeof x === 'string' && Boolean(x)));
      }
    } catch {}
    return new Set<string>();
  }

  private static saveSyncedIdsSet(col: ManagedCollection, set: Set<string>): void {
    this.safeSetItem(MANAGED_COLLECTION_CONFIG[col].syncedIdsKey, JSON.stringify(Array.from(set)));
  }

  public static getDeletedSaleIds(): Set<string> {
    return this.getDeletedRecordIds('sales');
  }

  public static recordDeletedSaleId(id: string, deletedAt?: string): void {
    this.recordDeletedRecordId('sales', id, deletedAt);
  }

  public static clearDeletedSaleId(id: string): void {
    this.clearDeletedRecordId('sales', id);
  }

  private static enqueueCollectionOp(col: string, id: string, op: () => Promise<void>): Promise<void> {
    const opKey = `${col}:${id}`;
    const prev = this.collectionOpQueues.get(opKey) || Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(async () => {
        this.activeCloudOps.add(opKey);
        try {
          await op();
        } finally {
          this.activeCloudOps.delete(opKey);
        }
      });
    this.collectionOpQueues.set(opKey, next);
    next.finally(() => {
      if (this.collectionOpQueues.get(opKey) === next) {
        this.collectionOpQueues.delete(opKey);
      }
    });
    return next;
  }

  private static async purgeMismatchedDocsInCloud(col: string, docId: string, keepCanonicalDoc: boolean = false): Promise<boolean> {
    if (!db) return false;
    try {
      const dupSnap = await getDocs(query(collection(db, col), where('id', '==', docId)));
      let deletedAny = false;
      for (const docItem of dupSnap.docs) {
        if (!keepCanonicalDoc || docItem.id !== docId) {
          await deleteDoc(docItem.ref);
          deletedAny = true;
        }
      }
      if (deletedAny) {
        FirestoreTelemetry.recordDeletes(dupSnap.docs.length, col, `Bersihkan duplikat ${col} (${docId})`);
      }
      return true;
    } catch {
      return false;
    }
  }

  private static syncRecordToCloud<T extends { id: string; updatedAt?: string; createdAt?: string }>(
    col: ManagedCollection,
    record: T,
    merge: boolean = false
  ): Promise<void> {
    if (!db || !record?.id) return Promise.resolve();
    return this.enqueueCollectionOp(col, record.id, async () => {
      const pendingDeletes = this.getPendingDeletesMap(col);
      const deletedMap = this.getDeletedMap(col);
      if (pendingDeletes[record.id] !== undefined || deletedMap[record.id] !== undefined) {
        return;
      }

      const pendingUpdates = this.getPendingUpdatesMap<T>(col);
      const latestPending = pendingUpdates[record.id];
      const targetRecord =
        latestPending && this.getRecordTimestampMs(latestPending) >= this.getRecordTimestampMs(record)
          ? latestPending
          : record;

      const ok = await this.syncToCloud(col, targetRecord.id, targetRecord, merge);
      if (ok) {
        await this.purgeMismatchedDocsInCloud(col, targetRecord.id, true);

        const adds = this.getPendingAddsSet(col);
        if (adds.delete(targetRecord.id)) {
          this.savePendingAddsSet(col, adds);
        }

        const curUpdates = this.getPendingUpdatesMap<T>(col);
        const stillPending = curUpdates[targetRecord.id];
        if (stillPending && this.getRecordTimestampMs(stillPending) <= this.getRecordTimestampMs(targetRecord)) {
          delete curUpdates[targetRecord.id];
          this.savePendingUpdatesMap(col, curUpdates);
        }

        const synced = this.getSyncedIdsSet(col);
        if (!synced.has(targetRecord.id)) {
          synced.add(targetRecord.id);
          this.saveSyncedIdsSet(col, synced);
        }
      }
    });
  }

  private static deleteRecordInCloud(
    col: ManagedCollection,
    id: string,
    extraCleanup?: () => Promise<void>
  ): Promise<void> {
    if (!db || !id) return Promise.resolve();
    return this.enqueueCollectionOp(col, id, async () => {
      const deletedOk = await this.deleteFromCloud(col, id);
      const purgeDupOk = await this.purgeMismatchedDocsInCloud(col, id, false);
      if (extraCleanup) {
        await extraCleanup().catch(() => {});
      }
      if (deletedOk && purgeDupOk) {
        const curPendingDeletes = this.getPendingDeletesMap(col);
        if (id in curPendingDeletes) {
          delete curPendingDeletes[id];
          this.savePendingDeletesMap(col, curPendingDeletes);
        }
      }
    });
  }

  private static upsertLocalRecord<T extends { id: string; updatedAt?: string; createdAt?: string; isDeleted?: boolean; deletedAt?: string }>(
    col: ManagedCollection,
    record: T,
    options?: { isNew?: boolean; extraClean?: (list: T[]) => T[] }
  ): T {
    const cfg = MANAGED_COLLECTION_CONFIG[col];
    this.clearDeletedRecordId(col, record.id);
    const pendingDeletes = this.getPendingDeletesMap(col);
    if (record.id in pendingDeletes) {
      delete pendingDeletes[record.id];
      this.savePendingDeletesMap(col, pendingDeletes);
    }

    const raw = this.safeGetItem(cfg.storageKey);
    let all: T[] = [];
    try {
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) all = parsed;
    } catch {
      all = [];
    }

    const idx = all.findIndex(item => item && item.id === record.id);
    const prevRecord = idx !== -1 ? all[idx] : undefined;
    const pendingUpdates = this.getPendingUpdatesMap<T>(col);
    const prevPending = pendingUpdates[record.id];

    const prevMaxTs = Math.max(
      this.getRecordTimestampMs(prevRecord),
      this.getRecordTimestampMs(prevPending),
      this.getRecordTimestampMs(record)
    );
    const nowIso = new Date().toISOString();
    const nextUpdatedAt = options?.isNew
      ? (record.updatedAt || nowIso)
      : new Date(Math.max(Date.now(), prevMaxTs + 1)).toISOString();

    const stamped: T = {
      ...record,
      createdAt: record.createdAt || prevRecord?.createdAt || nextUpdatedAt,
      updatedAt: nextUpdatedAt,
    };
    if ('isDeleted' in stamped) delete (stamped as any).isDeleted;
    if ('deletedAt' in stamped) delete (stamped as any).deletedAt;

    const deletedIds = this.getDeletedRecordIds(col);
    all = all.filter(item => item && item.id && item.id !== stamped.id && !(item as any).isDeleted && !deletedIds.has(item.id));
    if (idx !== -1 && !options?.isNew) {
      all.splice(Math.min(idx, all.length), 0, stamped);
    } else {
      all.unshift(stamped);
    }
    if (options?.extraClean) {
      all = options.extraClean(all);
    }

    this.safeSetItem(cfg.storageKey, JSON.stringify(all));

    if (options?.isNew || idx === -1) {
      const adds = this.getPendingAddsSet(col);
      adds.add(stamped.id);
      this.savePendingAddsSet(col, adds);
    }

    pendingUpdates[stamped.id] = stamped;
    this.savePendingUpdatesMap(col, pendingUpdates);

    this.syncRecordToCloud(col, stamped, false);
    this.notifyListeners(cfg.notifyEvent);
    return stamped;
  }

  private static deleteLocalAndCloudRecord<T extends { id: string; updatedAt?: string; createdAt?: string }>(
    col: ManagedCollection,
    id: string,
    extraTombstoneIds?: string[],
    extraCleanup?: () => Promise<void>
  ): T | undefined {
    const cfg = MANAGED_COLLECTION_CONFIG[col];
    const raw = this.safeGetItem(cfg.storageKey);
    let all: T[] = [];
    try {
      const parsed = raw ? JSON.parse(raw) : [];
      if (Array.isArray(parsed)) all = parsed;
    } catch {
      all = [];
    }

    const target = all.find(item => item && item.id === id);
    const prevDeletedMap = this.getDeletedMap(col);
    const prevTs = Math.max(
      prevDeletedMap[id] ? Date.parse(prevDeletedMap[id]) || 0 : 0,
      this.getRecordTimestampMs(target)
    );
    const deletedAt = new Date(Math.max(Date.now(), prevTs + 1)).toISOString();

    this.recordDeletedRecordId(col, id, deletedAt);
    (extraTombstoneIds || []).forEach(extraId => {
      if (extraId) this.recordDeletedRecordId(col, extraId, deletedAt);
    });

    const pendingAdds = this.getPendingAddsSet(col);
    if (pendingAdds.delete(id)) {
      this.savePendingAddsSet(col, pendingAdds);
    }

    const pendingUpdates = this.getPendingUpdatesMap<T>(col);
    if (id in pendingUpdates) {
      delete pendingUpdates[id];
      this.savePendingUpdatesMap(col, pendingUpdates);
    }

    const pendingDeletes = this.getPendingDeletesMap(col);
    pendingDeletes[id] = deletedAt;
    this.savePendingDeletesMap(col, pendingDeletes);

    const synced = this.getSyncedIdsSet(col);
    if (synced.delete(id)) {
      this.saveSyncedIdsSet(col, synced);
    }

    all = all.filter(item => item && item.id !== id);
    this.safeSetItem(cfg.storageKey, JSON.stringify(all));
    this.notifyListeners(cfg.notifyEvent);

    this.deleteRecordInCloud(col, id, extraCleanup);
    return target;
  }

  public static reconcileCollectionWithCloud<T extends { id: string; updatedAt?: string; createdAt?: string; isDeleted?: boolean; deletedAt?: string }>(
    col: ManagedCollection,
    cloudDocs: Array<{ docId: string; ref?: any; data: T }>,
    options: {
      isServerConfirmed: boolean;
      skipCloudCatchup?: boolean;
      extraFilter?: (item: T) => boolean;
      postProcess?: (list: T[]) => T[];
      isExtraDeleted?: (item: T) => boolean;
    }
  ): T[] {
    const cfg = MANAGED_COLLECTION_CONFIG[col];
    const deletedMap = this.getDeletedMap(col);
    const pendingAdds = this.getPendingAddsSet(col);
    const pendingUpdates = this.getPendingUpdatesMap<T>(col);
    const pendingDeletes = this.getPendingDeletesMap(col);
    const syncedIds = this.getSyncedIdsSet(col);
    const hadSyncedBefore = this.hasCloudSyncedOnce(col);

    let deletedChanged = false;
    let pendingAddsChanged = false;
    let pendingUpdatesChanged = false;
    let pendingDeletesChanged = false;
    let syncedChanged = false;

    const rawLocal = this.safeGetItem(cfg.storageKey);
    let localItems: T[] = [];
    try {
      const parsed = rawLocal ? JSON.parse(rawLocal) : [];
      if (Array.isArray(parsed)) localItems = parsed;
    } catch {
      localItems = [];
    }

    const cloudById = new Map<string, { docId: string; ref?: any; data: T }>();
    const redundantRefs: any[] = [];

    (cloudDocs || []).forEach(entry => {
      if (!entry || !entry.data) return;
      const resolvedId = entry.data.id || entry.docId;
      if (!resolvedId) return;
      const normalized: T = entry.data.id ? entry.data : ({ ...entry.data, id: resolvedId } as T);
      const existing = cloudById.get(resolvedId);
      if (!existing) {
        cloudById.set(resolvedId, { docId: entry.docId, ref: entry.ref, data: normalized });
      } else {
        const existingTs = this.getRecordTimestampMs(existing.data);
        const candidateTs = this.getRecordTimestampMs(normalized);
        const candidateWins =
          candidateTs > existingTs ||
          (candidateTs === existingTs &&
            ((Boolean(normalized.isDeleted) && !existing.data.isDeleted) ||
              (Boolean(normalized.isDeleted) === Boolean(existing.data.isDeleted) && entry.docId === resolvedId && existing.docId !== resolvedId)));
        if (candidateWins) {
          if (existing.docId !== resolvedId && existing.ref) redundantRefs.push(existing.ref);
          cloudById.set(resolvedId, { docId: entry.docId, ref: entry.ref, data: normalized });
        } else {
          if (entry.docId !== resolvedId && entry.ref) redundantRefs.push(entry.ref);
        }
      }
    });

    if (redundantRefs.length > 0 && !options.skipCloudCatchup && db) {
      redundantRefs.forEach(ref => {
        deleteDoc(ref).catch(() => {});
      });
    }

    const activeCloudMap = new Map<string, T>();
    const toPushToCloud = new Map<string, T>();
    const toDeleteInCloud = new Set<string>();

    cloudById.forEach(({ docId, ref, data }, id) => {
      const cloudTs = this.getRecordTimestampMs(data);
      const pendingEdit = pendingUpdates[id];
      const pendingAddActive = pendingAdds.has(id);

      // Purge any legacy soft-deleted cloud documents permanently from Firestore
      if (data.isDeleted || options.isExtraDeleted?.(data)) {
        const deletedAtIso = data.deletedAt || data.updatedAt || new Date().toISOString();
        const deletedTs = Date.parse(deletedAtIso) || cloudTs;
        const localPendingTs = Math.max(
          pendingEdit ? this.getRecordTimestampMs(pendingEdit) : 0,
          pendingAddActive ? this.getRecordTimestampMs(localItems.find(item => item.id === id)) : 0
        );

        if (localPendingTs > deletedTs && pendingEdit && !options.isExtraDeleted?.(data)) {
          activeCloudMap.set(id, pendingEdit);
          toPushToCloud.set(id, pendingEdit);
        } else {
          if (deletedMap[id] === undefined || (Date.parse(deletedMap[id] || '') || 0) < deletedTs) {
            deletedMap[id] = deletedAtIso;
            deletedChanged = true;
          }
          if (id in pendingDeletes) {
            delete pendingDeletes[id];
            pendingDeletesChanged = true;
          }
          if (id in pendingUpdates) {
            delete pendingUpdates[id];
            pendingUpdatesChanged = true;
          }
          if (pendingAdds.delete(id)) {
            pendingAddsChanged = true;
          }
          if (syncedIds.delete(id)) {
            syncedChanged = true;
          }
          toDeleteInCloud.add(id);
          if (docId !== id && ref && !options.skipCloudCatchup && db) {
            deleteDoc(ref).catch(() => {});
          }
        }
        return;
      }

      const isLocallyDeleted = deletedMap[id] !== undefined || pendingDeletes[id] !== undefined;
      if (isLocallyDeleted) {
        toDeleteInCloud.add(id);
        if (docId !== id && ref && !options.skipCloudCatchup && db) {
          deleteDoc(ref).catch(() => {});
        }
        return;
      }

      if (!syncedIds.has(id)) {
        syncedIds.add(id);
        syncedChanged = true;
      }

      if (pendingAddActive) {
        pendingAdds.delete(id);
        pendingAddsChanged = true;
      }

      if (pendingEdit) {
        const pendingTs = this.getRecordTimestampMs(pendingEdit);
        if (cloudTs >= pendingTs) {
          delete pendingUpdates[id];
          pendingUpdatesChanged = true;
          activeCloudMap.set(id, data);
        } else {
          activeCloudMap.set(id, pendingEdit);
          toPushToCloud.set(id, pendingEdit);
        }
      } else {
        activeCloudMap.set(id, data);
      }

      if (docId !== id && !options.skipCloudCatchup && db) {
        toPushToCloud.set(id, activeCloudMap.get(id)!);
      }
    });

    const mergedMap = new Map<string, T>();
    activeCloudMap.forEach((item, id) => {
      mergedMap.set(id, item);
    });

    localItems.forEach(localItem => {
      if (!localItem || !localItem.id) return;
      const id = localItem.id;
      if (
        localItem.isDeleted ||
        deletedMap[id] !== undefined ||
        pendingDeletes[id] !== undefined ||
        options.isExtraDeleted?.(localItem)
      ) {
        return;
      }

      const cloudItem = activeCloudMap.get(id);
      if (cloudItem) {
        const localTs = this.getRecordTimestampMs(localItem);
        const cloudTs = this.getRecordTimestampMs(cloudItem);
        if (localTs > cloudTs) {
          mergedMap.set(id, localItem);
          toPushToCloud.set(id, localItem);
        }
        return;
      }

      // Present locally, absent in Cloud
      if (pendingAdds.has(id) || pendingUpdates[id]) {
        const itemToKeep = pendingUpdates[id] || localItem;
        mergedMap.set(id, itemToKeep);
        toPushToCloud.set(id, itemToKeep);
      } else if (!options.isServerConfirmed) {
        mergedMap.set(id, localItem);
      } else {
        // Server confirmed it is NOT in Cloud and not a pending local add/update -> permanently deleted remotely
        if (syncedIds.delete(id)) {
          syncedChanged = true;
        }
        if (hadSyncedBefore || syncedIds.size > 0 || cloudById.size > 0 || this.hasCloudSyncedOnce('stores')) {
          deletedMap[id] = new Date().toISOString();
          deletedChanged = true;
        }
      }
    });

    Object.values(pendingUpdates).forEach(pendingRec => {
      if (
        pendingRec &&
        pendingRec.id &&
        !pendingRec.isDeleted &&
        deletedMap[pendingRec.id] === undefined &&
        pendingDeletes[pendingRec.id] === undefined &&
        !options.isExtraDeleted?.(pendingRec) &&
        !mergedMap.has(pendingRec.id)
      ) {
        mergedMap.set(pendingRec.id, pendingRec);
        toPushToCloud.set(pendingRec.id, pendingRec);
      }
    });

    Object.keys(pendingDeletes).forEach(id => {
      toDeleteInCloud.add(id);
    });

    let result = Array.from(mergedMap.values()).filter(
      item =>
        item &&
        item.id &&
        !item.isDeleted &&
        deletedMap[item.id] === undefined &&
        pendingDeletes[item.id] === undefined &&
        !options.isExtraDeleted?.(item) &&
        (!options.extraFilter || options.extraFilter(item))
    );

    if (options.postProcess) {
      result = options.postProcess(result);
    }

    if (deletedChanged) this.saveDeletedMap(col, deletedMap);
    if (pendingAddsChanged) this.savePendingAddsSet(col, pendingAdds);
    if (pendingUpdatesChanged) this.savePendingUpdatesMap(col, pendingUpdates);
    if (pendingDeletesChanged) this.savePendingDeletesMap(col, pendingDeletes);
    if (syncedChanged) this.saveSyncedIdsSet(col, syncedIds);
    if (options.isServerConfirmed) {
      this.markCloudSyncedOnce(col);
    }
    this.safeSetItem(cfg.storageKey, JSON.stringify(result));

    if (!options.skipCloudCatchup && db) {
      toDeleteInCloud.forEach(id => {
        if (!this.activeCloudOps.has(`${col}:${id}`)) {
          this.deleteRecordInCloud(col, id);
        }
      });
      toPushToCloud.forEach((record, id) => {
        if (!this.activeCloudOps.has(`${col}:${id}`)) {
          this.syncRecordToCloud(col, record, false);
        }
      });
    }

    return result;
  }

  public static reconcileSalesWithCloud(
    cloudDocs: Array<{ docId: string; ref?: any; data: SalesRecord }>,
    options: { isServerConfirmed: boolean; skipCloudCatchup?: boolean }
  ): SalesRecord[] {
    return this.reconcileCollectionWithCloud<SalesRecord>('sales', cloudDocs, options);
  }

  public static async flushPendingCloudOps(): Promise<void> {
    if (!db || !this.isNetworkOnline()) return;
    const collections = Object.keys(MANAGED_COLLECTION_CONFIG) as ManagedCollection[];
    for (const col of collections) {
      const pendingDeletes = this.getPendingDeletesMap(col);
      for (const id of Object.keys(pendingDeletes)) {
        if (!this.activeCloudOps.has(`${col}:${id}`)) {
          await this.deleteRecordInCloud(col, id);
        }
      }

      const pendingUpdates = this.getPendingUpdatesMap<any>(col);
      const pendingAdds = this.getPendingAddsSet(col);
      const rawLocal = this.safeGetItem(MANAGED_COLLECTION_CONFIG[col].storageKey);
      let localList: any[] = [];
      try {
        const parsed = rawLocal ? JSON.parse(rawLocal) : [];
        if (Array.isArray(parsed)) localList = parsed;
      } catch {}

      const toPush = new Map<string, any>();
      Object.values(pendingUpdates).forEach(rec => {
        if (rec?.id && !this.isRecordDeleted(col, rec.id)) toPush.set(rec.id, rec);
      });
      pendingAdds.forEach(id => {
        if (!toPush.has(id) && !this.isRecordDeleted(col, id)) {
          const found = localList.find(item => item?.id === id);
          if (found) toPush.set(id, found);
        }
      });

      for (const [id, rec] of toPush.entries()) {
        if (!this.activeCloudOps.has(`${col}:${id}`)) {
          await this.syncRecordToCloud(col, rec, false);
        }
      }
    }
  }

  public static deduplicateEmployees(list: Employee[]): Employee[] {
    const map = new Map<string, Employee>();
    (list || []).forEach(emp => {
      if (!emp || !emp.id) return;
      const cleanUsername = emp.username ? emp.username.trim().toLowerCase().replace(/\s+/g, '') : '';
      // Key by storeId + username if present to prevent multiple copies of same employee in one store
      const key = cleanUsername ? `${emp.storeId || ''}__${cleanUsername}` : emp.id;
      if (!map.has(key)) {
        map.set(key, emp);
      } else {
        const existing = map.get(key)!;
        // Keep the one with newer createdAt or more fields
        const time1 = existing.createdAt ? new Date(existing.createdAt).getTime() : 0;
        const time2 = emp.createdAt ? new Date(emp.createdAt).getTime() : 0;
        if (time2 >= time1) {
          map.set(key, emp);
        }
      }
    });
    return Array.from(map.values());
  }

  // Sync a single record to cloud firestore safely without undefined errors
  public static async syncToCloud(collectionName: string, docId: string, data: any, merge: boolean = true): Promise<boolean> {
    if (!db) return false;
    try {
      const cleanData = this.cleanForFirestore(data);
      await setDoc(doc(db, collectionName, docId), cleanData, { merge });
      FirestoreTelemetry.recordWrites(1, collectionName, `Tulis ${collectionName} (${docId})`);
      return true;
    } catch (e) {
      console.warn(`Cloud sync write notice for ${collectionName}/${docId}:`, e);
      return false;
    }
  }

  // Delete a record from cloud firestore
  public static async deleteFromCloud(collectionName: string, docId: string): Promise<boolean> {
    if (!db) return false;
    try {
      await deleteDoc(doc(db, collectionName, docId));
      FirestoreTelemetry.recordDeletes(1, collectionName, `Hapus ${collectionName} (${docId})`);
      return true;
    } catch (e) {
      console.warn(`Cloud sync delete notice for ${collectionName}/${docId}:`, e);
      return false;
    }
  }

  private static isEmployeeExtraDeleted(emp: Employee): boolean {
    if (!emp || !emp.id) return false;
    const deletedIds = this.getDeletedEmployeeIds();
    const cleanUser = emp.username?.trim().toLowerCase().replace(/\s+/g, '');
    return deletedIds.has(emp.id) || (Boolean(cleanUser) && deletedIds.has(cleanUser));
  }

  private static async syncManagedCollectionFromCloud<T extends { id: string; updatedAt?: string; createdAt?: string; isDeleted?: boolean; deletedAt?: string }>(
    col: ManagedCollection,
    description: string,
    options?: {
      isExtraDeleted?: (item: T) => boolean;
      postProcess?: (list: T[]) => T[];
    }
  ): Promise<void> {
    if (!db) return;
    const snap = await getDocs(collection(db, col));
    FirestoreTelemetry.recordReads(snap.size || 1, col, description);
    const cloudDocs: Array<{ docId: string; ref: any; data: T }> = [];
    snap.forEach(d => {
      cloudDocs.push({
        docId: d.id,
        ref: d.ref,
        data: d.data() as T,
      });
    });
    const isServerConfirmed = !snap.metadata?.fromCache && this.isNetworkOnline();
    this.reconcileCollectionWithCloud<T>(col, cloudDocs, {
      isServerConfirmed,
      isExtraDeleted: options?.isExtraDeleted,
      postProcess: options?.postProcess,
    });
  }

  /**
   * Fast targeted cloud pull for shift swaps & schedules when mobile app resumes/focuses
   */
  public static async syncShiftSwapsFromCloud(): Promise<boolean> {
    if (!db || !this.isNetworkOnline()) return false;
    try {
      this.flushPendingCloudOps().catch(() => {});
      await Promise.race([
        Promise.all([
          this.syncManagedCollectionFromCloud<ShiftSwapRequest>(
            'shift_swap_requests',
            'Sinkronisasi cepat tukar jadwal'
          ),
          this.syncManagedCollectionFromCloud<StoreShiftSchedule>(
            'shift_schedules',
            'Sinkronisasi cepat jadwal shift'
          ),
        ]),
        new Promise<void>((resolve) => setTimeout(resolve, 6000)),
      ]);
      this.notifyListeners('shift_swap_requests');
      this.notifyListeners('shift_schedules');
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Fetch all stores and employees from Firestore with reconciliation
   * and permanent deletion enforcement.
   */
  public static async syncStoresAndEmployeesFromCloud(): Promise<boolean> {
    if (!db) return false;
    try {
      this.flushPendingCloudOps().catch(() => {});

      const withTimeout = <T,>(promise: Promise<T>, label: string): Promise<T> =>
        Promise.race([
          promise,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error(`${label} timeout`)), 5000)
          ),
        ]);

      // 1. Sync Stores
      const storesSnap = await withTimeout(getDocs(collection(db, 'stores')), 'stores');
      FirestoreTelemetry.recordReads(storesSnap.size || 1, 'stores', 'Sinkronisasi daftar toko');
      const storesServerConfirmed = !storesSnap.metadata?.fromCache && this.isNetworkOnline();

      if (storesSnap.empty && storesServerConfirmed && !this.hasCloudSyncedOnce('stores')) {
        const localStores = this.getStores().filter(st => !this.isRecordDeleted('stores', st.id));
        for (const st of localStores) {
          await this.syncRecordToCloud('stores', st, false);
        }
        this.markCloudSyncedOnce('stores');
      } else {
        const cloudStoreDocs: Array<{ docId: string; ref: any; data: StoreAccount }> = [];
        storesSnap.forEach(d => {
          cloudStoreDocs.push({ docId: d.id, ref: d.ref, data: d.data() as StoreAccount });
        });
        this.reconcileCollectionWithCloud<StoreAccount>('stores', cloudStoreDocs, {
          isServerConfirmed: storesServerConfirmed,
        });
      }

      // 2. Sync Employees
      const empSnap = await withTimeout(getDocs(collection(db, 'employees')), 'employees');
      FirestoreTelemetry.recordReads(empSnap.size || 1, 'employees', 'Sinkronisasi daftar pegawai');
      const empServerConfirmed = !empSnap.metadata?.fromCache && this.isNetworkOnline();

      if (empSnap.empty && storesSnap.empty && empServerConfirmed && !this.hasCloudSyncedOnce('employees')) {
        const validLocal = this.getAllEmployeesRaw().filter(emp => !this.isEmployeeExtraDeleted(emp) && !this.isRecordDeleted('employees', emp.id));
        for (const emp of validLocal) {
          await this.syncRecordToCloud('employees', emp, false);
        }
        this.markCloudSyncedOnce('employees');
      } else {
        const cloudEmpDocs: Array<{ docId: string; ref: any; data: Employee }> = [];
        empSnap.forEach(d => {
          cloudEmpDocs.push({ docId: d.id, ref: d.ref, data: d.data() as Employee });
        });
        this.reconcileCollectionWithCloud<Employee>('employees', cloudEmpDocs, {
          isServerConfirmed: empServerConfirmed,
          isExtraDeleted: (emp) => this.isEmployeeExtraDeleted(emp),
          postProcess: (list) => this.deduplicateEmployees(list),
        });
      }

      this.notifyListeners('stores_and_employees');
      this.notifyListeners('employees');
      this.notifyListeners('stores');
      return true;
    } catch (err) {
      console.warn('Sync stores & employees notice:', err);
      return false;
    }
  }

  /**
   * Comprehensive fetch for all store collections with tombstone & permanent cloud delete reconciliation
   */
  public static async syncAllFromCloud(storeId?: string): Promise<boolean> {
    if (!db) return false;
    this.isSyncing = true;
    try {
      await this.flushPendingCloudOps();
      await this.syncStoresAndEmployeesFromCloud();

      const currentStoreId = storeId || this.getCurrentUser()?.storeId;
      if (currentStoreId) {
        await this.syncManagedCollectionFromCloud<BallInventory>('inventory_balls', 'Sinkronisasi modal stok HPP');
        await this.syncManagedCollectionFromCloud<AttendanceRecord>('attendance', 'Sinkronisasi kehadiran shift');
        await this.syncManagedCollectionFromCloud<SalesRecord>('sales', 'Sinkronisasi transaksi penjualan');
        await this.syncManagedCollectionFromCloud<ReturnRecord>('returns', 'Sinkronisasi data retur');
        await this.syncManagedCollectionFromCloud<AdsCoinDeposit>('ads_coins', 'Sinkronisasi deposit iklan & koin');
        await this.syncManagedCollectionFromCloud<CashflowRecord>('cashflow', 'Sinkronisasi arus kas');
        await this.syncManagedCollectionFromCloud<SteamSortirRecord>('steam_sortir', 'Sinkronisasi sortir & steam');
        await this.syncManagedCollectionFromCloud<BallDataRecord>('ball_data', 'Sinkronisasi daftar ball');
        await this.syncManagedCollectionFromCloud<TagihanRecord>('tagihan', 'Sinkronisasi catatan tagihan');
        await this.syncManagedCollectionFromCloud<StoreAnnouncement>('announcements', 'Sinkronisasi pengumuman toko');
        await this.syncManagedCollectionFromCloud<PersonalExpenseRecord>('personal_expenses', 'Sinkronisasi keuangan pribadi');
        await this.syncManagedCollectionFromCloud<StoreShiftSchedule>('shift_schedules', 'Sinkronisasi jadwal shift pegawai');
        await this.syncManagedCollectionFromCloud<ShiftSwapRequest>('shift_swap_requests', 'Sinkronisasi tukar jadwal shift');
        await this.syncManagedCollectionFromCloud<ScheduleNotification>('schedule_notifications', 'Sinkronisasi riwayat notifikasi jadwal');
        await this.syncManagedCollectionFromCloud<StoreAlarmAudio>('alarm_audio', 'Sinkronisasi suara alarm custom');
        await this.syncManagedCollectionFromCloud<SalesRewardClaim>('sales_rewards', 'Sinkronisasi hadiah penjualan > 50 pcs');

        // Sync personal budget allocation for active store
        try {
          const budgetSnap = await getDoc(doc(db, 'personal_budget', currentStoreId));
          FirestoreTelemetry.recordReads(1, 'personal_budget', 'Sinkronisasi alokasi keuangan pribadi');
          if (budgetSnap.exists()) {
            const data = budgetSnap.data();
            if (data) {
              this.safeSetItem(`${STORAGE_KEYS.PERSONAL_BUDGET}_${currentStoreId}`, JSON.stringify(data));
              this.notifyListeners('personal_budget');
            }
          }
        } catch {}

        this.notifyListeners('all');
      }

      this.lastSyncTime = Date.now();
      return true;
    } catch (err) {
      console.warn('Comprehensive cloud sync notice:', err);
      return false;
    } finally {
      this.isSyncing = false;
    }
  }

  private static attachManagedRealtimeListener<T extends { id: string; updatedAt?: string; createdAt?: string; isDeleted?: boolean; deletedAt?: string }>(
    col: ManagedCollection,
    description: string,
    options?: {
      isExtraDeleted?: (item: T) => boolean;
      postProcess?: (list: T[]) => T[];
      extraNotifyEvents?: string[];
    }
  ): void {
    if (!db) return;
    const unsub = onSnapshot(collection(db, col), (snapshot) => {
      const changes = snapshot.docChanges().length;
      if (changes > 0) FirestoreTelemetry.recordReads(changes, col, description);
      const cloudDocs: Array<{ docId: string; ref: any; data: T }> = [];
      snapshot.forEach(docSnap => {
        cloudDocs.push({
          docId: docSnap.id,
          ref: docSnap.ref,
          data: docSnap.data() as T,
        });
      });
      this.reconcileCollectionWithCloud<T>(col, cloudDocs, {
        isServerConfirmed: !snapshot.metadata.fromCache && this.isNetworkOnline(),
        isExtraDeleted: options?.isExtraDeleted,
        postProcess: options?.postProcess,
      });
      this.notifyListeners(MANAGED_COLLECTION_CONFIG[col].notifyEvent);
      (options?.extraNotifyEvents || []).forEach(ev => this.notifyListeners(ev));
    }, (err) => console.warn(`Realtime ${col} listener notice:`, err));
    this.activeUnsubscribes.push(unsub);
  }

  /**
   * Set up real-time Firebase Firestore listeners (onSnapshot)
   * Automatically reconciles creates, edits, and permanent deletions across devices.
   */
  public static startRealtimeSync(storeId?: string): () => void {
    if (!db) return () => {};

    // Clear existing listeners to prevent duplicates
    this.stopRealtimeSync();

    if (typeof window !== 'undefined' && !this.onlineFlushRegistered) {
      this.onlineFlushRegistered = true;
      window.addEventListener('online', () => {
        this.flushPendingCloudOps().catch(() => {});
      });
    }

    try {
      this.flushPendingCloudOps().catch(() => {});

      this.attachManagedRealtimeListener<StoreAccount>('stores', 'Pembaruan realtime Toko', {
        extraNotifyEvents: ['stores_and_employees'],
      });
      this.attachManagedRealtimeListener<Employee>('employees', 'Pembaruan realtime Pegawai', {
        isExtraDeleted: (emp) => this.isEmployeeExtraDeleted(emp),
        postProcess: (list) => this.deduplicateEmployees(list),
        extraNotifyEvents: ['stores_and_employees'],
      });
      this.attachManagedRealtimeListener<SalesRecord>('sales', 'Pembaruan realtime Penjualan', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<BallInventory>('inventory_balls', 'Pembaruan realtime Stok HPP', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<AttendanceRecord>('attendance', 'Pembaruan realtime Kehadiran', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<ReturnRecord>('returns', 'Pembaruan realtime Retur', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<AdsCoinDeposit>('ads_coins', 'Pembaruan realtime Iklan & Koin', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<CashflowRecord>('cashflow', 'Pembaruan realtime Arus Kas', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<SteamSortirRecord>('steam_sortir', 'Pembaruan realtime Steam & Sortir', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<BallDataRecord>('ball_data', 'Pembaruan realtime Daftar Ball', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<TagihanRecord>('tagihan', 'Pembaruan realtime Tagihan', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<StoreAnnouncement>('announcements', 'Pembaruan realtime Pengumuman');
      this.attachManagedRealtimeListener<PersonalExpenseRecord>('personal_expenses', 'Pembaruan realtime Keuangan Pribadi', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<StoreShiftSchedule>('shift_schedules', 'Pembaruan realtime Jadwal Shift', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<ShiftSwapRequest>('shift_swap_requests', 'Pembaruan realtime Tukar Jadwal', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<ScheduleNotification>('schedule_notifications', 'Pembaruan realtime Notifikasi Jadwal', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<StoreAlarmAudio>('alarm_audio', 'Pembaruan realtime Suara Alarm Custom', {
        extraNotifyEvents: ['all'],
      });
      this.attachManagedRealtimeListener<SalesRewardClaim>('sales_rewards', 'Pembaruan realtime Hadiah Penjualan', {
        extraNotifyEvents: ['all'],
      });

      const targetStoreId = storeId || this.getCurrentUser()?.storeId;
      if (targetStoreId) {
        const unsubBudget = onSnapshot(doc(db, 'personal_budget', targetStoreId), (docSnap) => {
          if (docSnap.exists()) {
            FirestoreTelemetry.recordReads(1, 'personal_budget', 'Pembaruan realtime Alokasi Keuangan');
            this.safeSetItem(`${STORAGE_KEYS.PERSONAL_BUDGET}_${targetStoreId}`, JSON.stringify(docSnap.data()));
            this.notifyListeners('personal_budget');
          }
        }, (err) => console.warn('Realtime personal_budget listener notice:', err));
        this.activeUnsubscribes.push(unsubBudget);
      }
    } catch (err) {
      console.warn('Setup realtime sync listeners notice:', err);
    }

    return () => this.stopRealtimeSync();
  }

  public static stopRealtimeSync() {
    this.activeUnsubscribes.forEach(unsub => {
      try {
        unsub();
      } catch (e) {
        // ignore
      }
    });
    this.activeUnsubscribes = [];
  }

  // STORES
  static getStores(): StoreAccount[] {
    const raw = this.safeGetItem(STORAGE_KEYS.STORES);
    const deletedIds = this.getDeletedRecordIds('stores');
    if (raw === null) {
      if (this.hasCloudSyncedOnce('stores')) {
        return [];
      }
      const initial = [DEFAULT_STORE].filter(s => !deletedIds.has(s.id));
      this.safeSetItem(STORAGE_KEYS.STORES, JSON.stringify(initial));
      return initial;
    }
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(s => s && s.id && !deletedIds.has(s.id));
      }
      return [];
    } catch {
      return [];
    }
  }

  static saveStores(stores: StoreAccount[]) {
    const deletedIds = this.getDeletedRecordIds('stores');
    const clean = (stores || []).filter(st => st && st.id && !deletedIds.has(st.id));
    this.safeSetItem(STORAGE_KEYS.STORES, JSON.stringify(clean));
    clean.forEach(st => {
      this.upsertLocalRecord('stores', st, { isNew: false });
    });
    this.notifyListeners('stores');
  }

  static updateStore(updatedStore: StoreAccount) {
    this.upsertLocalRecord('stores', updatedStore, { isNew: false });

    // Also update owner employee password if username matches
    const employees = this.getEmployees(updatedStore.id);
    const ownerEmp = employees.find(e => e.roles.includes('owner') || e.username === updatedStore.ownerUsername);
    if (ownerEmp) {
      ownerEmp.password = updatedStore.ownerPassword;
      ownerEmp.username = updatedStore.ownerUsername;
      if (updatedStore.storeName) {
        ownerEmp.name = 'Owner ' + updatedStore.storeName;
      }
      this.addOrUpdateEmployee(ownerEmp);
    }
  }

  static async deleteStore(storeId: string): Promise<void> {
    this.deleteLocalAndCloudRecord<StoreAccount>('stores', storeId, undefined, async () => {
      if (!db) return;
      // Purge store's personal budget
      await this.deleteFromCloud('personal_budget', storeId).catch(() => {});

      // Purge store's chat messages subcollection
      try {
        const chatSnap = await getDocs(collection(db, 'stores', storeId, 'chat_messages'));
        await Promise.all(chatSnap.docs.map(d => deleteDoc(d.ref).catch(() => {})));
      } catch {}

      // Purge all store-scoped records across collections in Firestore
      const storeScopedCols: ManagedCollection[] = [
        'employees',
        'inventory_balls',
        'attendance',
        'sales',
        'returns',
        'ads_coins',
        'cashflow',
        'steam_sortir',
        'ball_data',
        'tagihan',
        'announcements',
        'personal_expenses',
        'shift_schedules',
        'shift_swap_requests',
        'schedule_notifications',
        'alarm_audio',
      ];
      for (const col of storeScopedCols) {
        try {
          const snap = await getDocs(query(collection(db, col), where('storeId', '==', storeId)));
          await Promise.all(snap.docs.map(d => deleteDoc(d.ref).catch(() => {})));
        } catch {}
      }
    });

    // Clean up local store-scoped records and tombstones immediately
    const storeScopedCols: ManagedCollection[] = [
      'employees',
      'inventory_balls',
      'attendance',
      'sales',
      'returns',
      'ads_coins',
      'cashflow',
      'steam_sortir',
      'ball_data',
      'tagihan',
      'announcements',
      'personal_expenses',
      'shift_schedules',
      'shift_swap_requests',
      'schedule_notifications',
      'alarm_audio',
      'sales_rewards',
    ];
    storeScopedCols.forEach(col => {
      const cfg = MANAGED_COLLECTION_CONFIG[col];
      try {
        const raw = this.safeGetItem(cfg.storageKey);
        if (!raw) return;
        const list = JSON.parse(raw);
        if (!Array.isArray(list)) return;
        const remaining: any[] = [];
        list.forEach((item: any) => {
          if (item?.storeId === storeId) {
            if (item?.id) this.recordDeletedRecordId(col, item.id);
          } else {
            remaining.push(item);
          }
        });
        this.safeSetItem(cfg.storageKey, JSON.stringify(remaining));
        this.notifyListeners(cfg.notifyEvent);
      } catch {}
    });
    this.safeRemoveItem(`${STORAGE_KEYS.PERSONAL_BUDGET}_${storeId}`);
    this.safeRemoveItem(`${STORAGE_KEYS.CHAT_MESSAGES}_${storeId}`);
    this.safeRemoveItem(`${STORAGE_KEYS.CASHFLOW_DEMO_SEEDED_PREFIX}${storeId}`);
  }

  static getStoreById(storeId: string): StoreAccount | null {
    const stores = this.getStores();
    return stores.find(s => s.id === storeId) || null;
  }

  static updateStoreSettings(storeId: string, settings: Partial<StoreAccount['settings']>) {
    const stores = this.getStores();
    const idx = stores.findIndex(s => s.id === storeId);
    if (idx !== -1) {
      stores[idx].settings = { ...stores[idx].settings, ...settings };
      this.saveStores(stores);
    }
  }

  static getChannelFees(storeId: string): ChannelFeeConfig[] {
    const store = this.getStoreById(storeId);
    if (store?.settings?.channelFees && store.settings.channelFees.length > 0) {
      return store.settings.channelFees.map(cf => {
        let cleanName = cf.name;
        if (cleanName.includes('(Live & Reguler)') || cleanName.toLowerCase().includes('shopee live')) {
          cleanName = 'Shopee';
        } else if (cleanName.includes('Shop & Live') || cleanName.toLowerCase().includes('tiktok live')) {
          cleanName = 'TikTok';
        } else if (cleanName.includes('Toko Offline') || cleanName.toLowerCase().includes('offline store') || cleanName.toLowerCase().includes('toko fisik')) {
          cleanName = 'Offline';
        } else if (cleanName.includes('WhatsApp / Chat')) {
          cleanName = 'WhatsApp';
        } else if (cleanName.toLowerCase().includes('lazada, dll')) {
          cleanName = 'Lainnya';
        }
        return {
          ...cf,
          name: cleanName,
        };
      });
    }
    return DEFAULT_CHANNEL_FEES;
  }

  static saveChannelFees(storeId: string, channelFees: ChannelFeeConfig[]) {
    this.updateStoreSettings(storeId, { channelFees });
  }

  static getInputLayout(storeId: string, format: InputLayoutFormatKey): InputFormatLayoutConfig {
    const store = this.getStoreById(storeId);
    const raw = store?.settings?.inputLayouts?.[format];
    return raw ? normalizeInputLayout(raw) : createEmptyInputLayout();
  }

  static saveInputLayout(
    storeId: string,
    format: InputLayoutFormatKey,
    layout: InputFormatLayoutConfig,
    updatedBy?: string
  ): InputFormatLayoutConfig {
    const store = this.getStoreById(storeId);
    const normalized = normalizeInputLayout({
      ...layout,
      updatedAt: new Date().toISOString(),
      ...(updatedBy ? { updatedBy } : {}),
    });
    const nextInputLayouts: Partial<Record<InputLayoutFormatKey, InputFormatLayoutConfig>> = {
      ...(store?.settings?.inputLayouts || {}),
      [format]: normalized,
    };
    this.updateStoreSettings(storeId, { inputLayouts: nextInputLayouts });
    return normalized;
  }

  static getRoleConfigs(storeId: string): Record<UserRole, RoleSalaryIncentiveConfig> {
    const store = this.getStoreById(storeId);
    const saved = store?.settings?.roleConfigs || {};
    const result = {} as Record<UserRole, RoleSalaryIncentiveConfig>;
    (Object.keys(DEFAULT_ROLE_CONFIGS) as UserRole[]).forEach((role) => {
      const def = DEFAULT_ROLE_CONFIGS[role];
      const custom = saved[role];
      const mergedInc: IncentiveConfig = {
        ...def.incentiveConfig,
        ...(custom?.incentiveConfig || {}),
      };
      if (role === 'bongkar_ball' && mergedInc.type === 'per_ball_pcs') {
        mergedInc.type = 'per_bongkar_ball_input';
      }
      result[role] = {
        role,
        salaryType: custom?.salaryType === 'hourly' || custom?.salaryType === 'daily' ? custom.salaryType : def.salaryType,
        salaryRate: custom?.salaryRate !== undefined ? Number(custom.salaryRate) || 0 : def.salaryRate,
        incentiveConfig: mergedInc,
        updatedAt: custom?.updatedAt,
      };
    });
    return result;
  }

  static hasCustomRoleConfig(storeId: string, role: UserRole): boolean {
    const store = this.getStoreById(storeId);
    return Boolean(store?.settings?.roleConfigs?.[role]);
  }

  static resolveCompensationForRoles(
    storeId: string,
    roles: UserRole[],
    emp?: Employee
  ): {
    salaryType: 'hourly' | 'daily';
    salaryRate: number;
    appliedRole: UserRole | null;
    source: 'custom_override' | 'role_setting' | 'employee_fallback';
  } {
    if (emp?.useCustomSalaryOverride) {
      return {
        salaryType: emp.salaryType || 'hourly',
        salaryRate: emp.salaryRate || 0,
        appliedRole: emp.baseSalaryRole || roles[0] || emp.roles?.[0] || null,
        source: 'custom_override',
      };
    }

    const roleConfigs = this.getRoleConfigs(storeId);
    const validRoles = roles.filter((r): r is UserRole => Boolean(DEFAULT_ROLE_CONFIGS[r]));

    if (validRoles.length === 0) {
      if (emp) {
        return {
          salaryType: emp.salaryType || 'hourly',
          salaryRate: emp.salaryRate || 0,
          appliedRole: emp.baseSalaryRole || emp.roles?.[0] || null,
          source: 'employee_fallback',
        };
      }
      return {
        salaryType: 'hourly',
        salaryRate: 0,
        appliedRole: null,
        source: 'role_setting',
      };
    }

    const candidates = validRoles.map((r) => {
      const hasCustom = this.hasCustomRoleConfig(storeId, r);
      const rc = roleConfigs[r] || DEFAULT_ROLE_CONFIGS[r];
      if (hasCustom) {
        return {
          role: r,
          salaryType: rc.salaryType,
          salaryRate: rc.salaryRate,
          source: 'role_setting' as const,
        };
      }
      if (emp && emp.salaryRate !== undefined && emp.roles?.includes(r)) {
        return {
          role: r,
          salaryType: emp.salaryType || rc.salaryType,
          salaryRate: emp.salaryRate || 0,
          source: 'employee_fallback' as const,
        };
      }
      return {
        role: r,
        salaryType: rc.salaryType,
        salaryRate: rc.salaryRate,
        source: 'role_setting' as const,
      };
    });

    if (candidates.length === 1) {
      const only = candidates[0];
      return {
        salaryType: only.salaryType,
        salaryRate: only.salaryRate,
        appliedRole: only.role,
        source: only.source,
      };
    }

    // Multi-role in a single attendance record: pick highest rate, breaking ties by baseSalaryRole or order
    let best = candidates[0];
    for (let i = 1; i < candidates.length; i++) {
      const cur = candidates[i];
      if (cur.salaryRate > best.salaryRate) {
        best = cur;
      } else if (cur.salaryRate === best.salaryRate && emp?.baseSalaryRole === cur.role) {
        best = cur;
      }
    }

    return {
      salaryType: best.salaryType,
      salaryRate: best.salaryRate,
      appliedRole: best.role,
      source: best.source,
    };
  }

  static resolveAttendanceCompensation(
    storeId: string,
    att: Partial<AttendanceRecord>,
    emp?: Employee
  ): {
    salaryType: 'hourly' | 'daily';
    salaryRate: number;
    appliedRole: UserRole | null;
    shiftCost: number;
  } {
    const rawRoles: string[] =
      att.rolesExecuted && att.rolesExecuted.length > 0
        ? att.rolesExecuted
        : (att.role || '')
            .split(',')
            .map((r) => r.trim())
            .filter(Boolean);
    const validRoles = rawRoles.filter((r): r is UserRole => Boolean(DEFAULT_ROLE_CONFIGS[r as UserRole]));

    let resolvedType: 'hourly' | 'daily' = att.salaryType === 'daily' ? 'daily' : 'hourly';
    let resolvedRate = 0;
    let appliedRole: UserRole | null =
      att.appliedSalaryRole && DEFAULT_ROLE_CONFIGS[att.appliedSalaryRole]
        ? att.appliedSalaryRole
        : validRoles[0] || emp?.baseSalaryRole || emp?.roles?.[0] || null;

    if (emp?.useCustomSalaryOverride) {
      resolvedType = emp.salaryType || 'hourly';
      resolvedRate = emp.salaryRate || 0;
      appliedRole = emp.baseSalaryRole || validRoles[0] || emp.roles?.[0] || null;
    } else if (validRoles.length > 0) {
      const roleConfigs = this.getRoleConfigs(storeId);
      const candidates = validRoles.map((r) => {
        const hasCustom = this.hasCustomRoleConfig(storeId, r);
        const rc = roleConfigs[r] || DEFAULT_ROLE_CONFIGS[r];
        if (hasCustom) {
          return {
            role: r,
            salaryType: rc.salaryType,
            salaryRate: rc.salaryRate,
          };
        }
        if (
          att.salaryRate !== undefined &&
          att.salaryRate !== null &&
          (!att.appliedSalaryRole || att.appliedSalaryRole === r || validRoles.length === 1)
        ) {
          return {
            role: r,
            salaryType: att.salaryType === 'daily' || att.salaryType === 'hourly' ? att.salaryType : rc.salaryType,
            salaryRate: Number(att.salaryRate) || 0,
          };
        }
        if (emp && emp.salaryRate !== undefined && emp.roles?.includes(r)) {
          return {
            role: r,
            salaryType: emp.salaryType || rc.salaryType,
            salaryRate: emp.salaryRate || 0,
          };
        }
        return {
          role: r,
          salaryType: rc.salaryType,
          salaryRate: rc.salaryRate,
        };
      });

      let best = candidates[0];
      for (let i = 1; i < candidates.length; i++) {
        const cur = candidates[i];
        if (cur.salaryRate > best.salaryRate) {
          best = cur;
        } else if (
          cur.salaryRate === best.salaryRate &&
          (att.appliedSalaryRole === cur.role || emp?.baseSalaryRole === cur.role)
        ) {
          best = cur;
        }
      }
      resolvedType = best.salaryType;
      resolvedRate = best.salaryRate;
      appliedRole = best.role;
    } else if (att.salaryRate !== undefined && att.salaryRate !== null) {
      resolvedType = att.salaryType === 'daily' ? 'daily' : 'hourly';
      resolvedRate = Number(att.salaryRate) || 0;
    } else if (emp) {
      resolvedType = emp.salaryType || att.salaryType || 'hourly';
      resolvedRate = emp.salaryRate || 0;
    }

    const hrs = att.hoursWorked || 0;
    const shiftCost = resolvedType === 'hourly' ? Math.round(hrs * resolvedRate) : resolvedRate;

    return {
      salaryType: resolvedType,
      salaryRate: resolvedRate,
      appliedRole,
      shiftCost,
    };
  }

  static resolveEmployeeCompensationFromRoles(
    storeId: string,
    roles: UserRole[],
    preferredBaseRole?: UserRole
  ): {
    baseSalaryRole: UserRole;
    salaryType: 'hourly' | 'daily';
    salaryRate: number;
    incentiveConfigs: { [key in UserRole]?: IncentiveConfig };
  } {
    const roleConfigs = this.getRoleConfigs(storeId);
    const safeRoles: UserRole[] = roles.length > 0 ? roles : ['host'];
    const baseRole = preferredBaseRole && safeRoles.includes(preferredBaseRole)
      ? preferredBaseRole
      : safeRoles[0];
    const baseCfg = roleConfigs[baseRole] || DEFAULT_ROLE_CONFIGS.host;

    const incentiveConfigs: { [key in UserRole]?: IncentiveConfig } = {};
    safeRoles.forEach((r) => {
      const rc = roleConfigs[r] || DEFAULT_ROLE_CONFIGS[r];
      if (rc) {
        incentiveConfigs[r] = JSON.parse(JSON.stringify(rc.incentiveConfig));
      }
    });

    return {
      baseSalaryRole: baseRole,
      salaryType: baseCfg.salaryType,
      salaryRate: baseCfg.salaryRate,
      incentiveConfigs,
    };
  }

  static saveRoleConfig(
    storeId: string,
    role: UserRole,
    config: RoleSalaryIncentiveConfig,
    options?: { syncExistingEmployees?: boolean }
  ): number {
    const currentMap = this.getRoleConfigs(storeId);
    const store = this.getStoreById(storeId);
    const existingSaved = store?.settings?.roleConfigs || {};
    const stampedConfig: RoleSalaryIncentiveConfig = {
      ...config,
      role,
      salaryRate: Number(config.salaryRate) || 0,
      updatedAt: new Date().toISOString(),
    };

    const nextRoleConfigs: Partial<Record<UserRole, RoleSalaryIncentiveConfig>> = {
      ...currentMap,
      ...existingSaved,
      [role]: stampedConfig,
    };

    this.updateStoreSettings(storeId, { roleConfigs: nextRoleConfigs });

    let syncedCount = 0;
    if (options?.syncExistingEmployees) {
      const storeEmployees = this.getEmployees(storeId);
      storeEmployees.forEach((emp) => {
        if (!emp.roles?.includes(role) || emp.useCustomSalaryOverride) return;

        const isPrimarySalaryRole =
          emp.baseSalaryRole === role ||
          (!emp.baseSalaryRole && emp.roles[0] === role) ||
          emp.roles.length === 1;

        const updatedEmp: Employee = {
          ...emp,
          ...(isPrimarySalaryRole
            ? {
                baseSalaryRole: role,
                salaryType: stampedConfig.salaryType,
                salaryRate: stampedConfig.salaryRate,
              }
            : {}),
          incentiveConfigs: {
            ...(emp.incentiveConfigs || {}),
            [role]: JSON.parse(JSON.stringify(stampedConfig.incentiveConfig)),
          },
        };
        this.addOrUpdateEmployee(updatedEmp);
        syncedCount += 1;
      });
    }

    return syncedCount;
  }

  static normalizeChannelKey(channelStr?: string): string {
    if (!channelStr) return 'lainnya';
    const c = channelStr.toLowerCase().trim();
    if (c.includes('shopee')) return 'shopee';
    if (c.includes('tiktok')) return 'tiktok';
    if (c.includes('tokopedia') || c.includes('tokped')) return 'tokopedia';
    if (c.includes('offline') || c.includes('butik') || c.includes('toko fisik') || c.includes('store')) return 'offline';
    if (c.includes('whatsapp') || c.includes('wa')) return 'whatsapp';
    if (c.includes('instagram') || c.includes('ig') || c.includes('dm')) return 'instagram';
    if (c.includes('website') || c.includes('web')) return 'website';
    return c;
  }

  static getCleanChannelName(channelStr?: string): string {
    const key = this.normalizeChannelKey(channelStr);
    switch (key) {
      case 'shopee': return 'Shopee';
      case 'tiktok': return 'TikTok';
      case 'tokopedia': return 'Tokopedia';
      case 'offline': return 'Offline';
      case 'whatsapp': return 'WhatsApp';
      case 'instagram': return 'Instagram';
      case 'website': return 'Website';
      default: return 'Lainnya';
    }
  }

  static getFeeForChannel(storeId: string, channelKeyOrName?: string): {
    adminPercentage: number;
    serviceFeePerOrder: number;
    channelKey: string;
    channelName: string;
  } {
    const store = this.getStoreById(storeId);
    const fees = this.getChannelFees(storeId);
    const normKey = this.normalizeChannelKey(channelKeyOrName);
    const cleanName = this.getCleanChannelName(channelKeyOrName);

    // Find configured channel fee
    const matched = fees.find(cf => {
      if (!cf.isActive) return false;
      const cfKey = this.normalizeChannelKey(cf.channel);
      const cfNameKey = this.normalizeChannelKey(cf.name);
      return cfKey === normKey || cfNameKey === normKey;
    });

    if (matched) {
      return {
        adminPercentage: Number(matched.adminPercentage) || 0,
        serviceFeePerOrder: Number(matched.serviceFeePerOrder) || 0,
        channelKey: normKey,
        channelName: matched.name || cleanName,
      };
    }

    // Zero fee for offline or direct chat channels by default if not set
    if (normKey === 'offline' || normKey === 'whatsapp') {
      return {
        adminPercentage: 0,
        serviceFeePerOrder: 0,
        channelKey: normKey,
        channelName: cleanName,
      };
    }

    // Default to store settings
    return {
      adminPercentage: store?.settings?.adminPromoPercentage ?? 8.5,
      serviceFeePerOrder: store?.settings?.serviceFeePerOrder ?? 1250,
      channelKey: normKey,
      channelName: cleanName,
    };
  }

  static calculateSalesAdminFees(storeId: string, sales: SalesRecord[]): {
    totalAdminFee: number;
    totalServiceFee: number;
    channelBreakdown: Record<string, {
      name: string;
      channelKey: string;
      omzet: number;
      pcs: number;
      packages: number;
      adminPercentage: number;
      serviceFeePerOrder: number;
      adminFee: number;
      serviceFee: number;
    }>;
  } {
    let totalAdminFee = 0;
    let totalServiceFee = 0;
    const channelBreakdown: Record<string, {
      name: string;
      channelKey: string;
      omzet: number;
      pcs: number;
      packages: number;
      adminPercentage: number;
      serviceFeePerOrder: number;
      adminFee: number;
      serviceFee: number;
    }> = {};

    sales.forEach(sale => {
      const channelIdent = sale.salesChannel || sale.channelName;
      const feeInfo = this.getFeeForChannel(storeId, channelIdent);
      const saleOmzet = sale.omzet || 0;
      const salePackages = sale.packagesSold || 0;
      const salePcs = sale.pcsSold || 0;

      const adminFee = Math.round(((feeInfo.adminPercentage || 0) / 100) * saleOmzet);
      const serviceFee = salePackages * (feeInfo.serviceFeePerOrder || 0);

      totalAdminFee += adminFee;
      totalServiceFee += serviceFee;

      const key = feeInfo.channelKey;
      if (!channelBreakdown[key]) {
        channelBreakdown[key] = {
          name: feeInfo.channelName,
          channelKey: key,
          omzet: 0,
          pcs: 0,
          packages: 0,
          adminPercentage: feeInfo.adminPercentage,
          serviceFeePerOrder: feeInfo.serviceFeePerOrder,
          adminFee: 0,
          serviceFee: 0,
        };
      }

      channelBreakdown[key].omzet += saleOmzet;
      channelBreakdown[key].pcs += salePcs;
      channelBreakdown[key].packages += salePackages;
      channelBreakdown[key].adminFee += adminFee;
      channelBreakdown[key].serviceFee += serviceFee;
    });

    return {
      totalAdminFee,
      totalServiceFee,
      channelBreakdown,
    };
  }

  // CURRENT USER
  static getCurrentUser(): CurrentUser | null {
    const raw = this.safeGetItem(STORAGE_KEYS.CURRENT_USER);
    return raw ? JSON.parse(raw) : null;
  }

  static setCurrentUser(user: CurrentUser | null) {
    if (user) {
      this.safeSetItem(STORAGE_KEYS.CURRENT_USER, JSON.stringify(user));
    } else {
      this.safeRemoveItem(STORAGE_KEYS.CURRENT_USER);
    }
  }

  static updateUserProfile(updates: Partial<CurrentUser>): CurrentUser | null {
    const current = this.getCurrentUser();
    if (!current) return null;
    const updatedUser: CurrentUser = { ...current, ...updates };
    this.setCurrentUser(updatedUser);

    try {
      // If this user is an employee, update only that employee cleanly
      if (!current.isOwner) {
        const allEmployees = this.getAllEmployeesRaw();
        const empIdx = allEmployees.findIndex(e => e.id === current.id || (e.storeId === current.storeId && e.username === current.username));
        if (empIdx !== -1) {
          const updatedEmp: Employee = {
            ...allEmployees[empIdx],
            name: updates.name || allEmployees[empIdx].name,
            avatarUrl: updates.avatarUrl !== undefined ? updates.avatarUrl : allEmployees[empIdx].avatarUrl,
            whatsapp: updates.whatsapp !== undefined ? updates.whatsapp : allEmployees[empIdx].whatsapp,
            bio: updates.bio !== undefined ? updates.bio : allEmployees[empIdx].bio,
          };
          this.addOrUpdateEmployee(updatedEmp);
        }
      } else {
        // If owner, persist owner profile in user profiles cache & sync
        const rawProfiles = this.safeGetItem(STORAGE_KEYS.USER_PROFILES);
        const profiles = rawProfiles ? JSON.parse(rawProfiles) : {};
        profiles[current.id] = { ...profiles[current.id], ...updates };
        this.safeSetItem(STORAGE_KEYS.USER_PROFILES, JSON.stringify(profiles));
        const store = this.getStoreById(current.storeId);
        if (store && !this.isRecordDeleted('stores', current.storeId)) {
          this.syncRecordToCloud('stores', {
            ...store,
            ownerProfile: updates,
            updatedAt: new Date().toISOString(),
          });
        }
      }
    } catch (err) {
      console.warn('Update user profile notice:', err);
    }

    this.notifyListeners('user_profile');
    return updatedUser;
  }

  // ANNOUNCEMENTS (Pengumuman Toko / Live Info)
  static getAnnouncements(storeId: string): StoreAnnouncement[] {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.ANNOUNCEMENTS);
      if (!raw) {
        return [];
      }
      const deletedIds = this.getDeletedRecordIds('announcements');
      const all: StoreAnnouncement[] = JSON.parse(raw);
      return Array.isArray(all)
        ? all.filter(a => a && a.storeId === storeId && !a.id.startsWith('ann-default-') && !deletedIds.has(a.id))
        : [];
    } catch {
      return [];
    }
  }

  static saveAnnouncements(announcements: StoreAnnouncement[]) {
    const storeId = this.getCurrentUser()?.storeId;
    const deletedIds = this.getDeletedRecordIds('announcements');
    const cleanInput = announcements.filter(a => a && a.id && !deletedIds.has(a.id));
    const raw = this.safeGetItem(STORAGE_KEYS.ANNOUNCEMENTS);
    let all: StoreAnnouncement[] = raw ? JSON.parse(raw) : [];
    if (storeId) {
      all = all.filter(a => a && a.storeId !== storeId && !deletedIds.has(a.id)).concat(cleanInput);
    } else {
      all = cleanInput;
    }
    this.safeSetItem(STORAGE_KEYS.ANNOUNCEMENTS, JSON.stringify(all));
    cleanInput.forEach(a => this.syncRecordToCloud('announcements', a));
    this.notifyListeners('announcements');
  }

  static addOrUpdateAnnouncement(item: StoreAnnouncement) {
    this.upsertLocalRecord<StoreAnnouncement>('announcements', item);
  }

  static deleteAnnouncement(id: string, _storeId?: string) {
    return this.deleteLocalAndCloudRecord('announcements', id);
  }

  static getActiveAnnouncements(storeId: string): StoreAnnouncement[] {
    return this.getAnnouncements(storeId).filter(a => a.isActive);
  }

  // EMPLOYEES
  private static getAllEmployeesRaw(): Employee[] {
    const raw = this.safeGetItem(STORAGE_KEYS.EMPLOYEES);
    const deletedIds = this.getDeletedEmployeeIds();
    const genericDeletedIds = this.getDeletedRecordIds('employees');
    genericDeletedIds.forEach(id => deletedIds.add(id));
    let all: Employee[] = [];

    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw);
        all = Array.isArray(parsed) ? parsed : [];
      } catch {
        all = [];
      }
    } else if (!this.hasCloudSyncedOnce('employees')) {
      // First boot default demo data only before cloud sync has completed
      all = DEFAULT_EMPLOYEES.filter(e => !deletedIds.has(e.id));
      this.safeSetItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(all));
    } else {
      all = [];
    }

    // Filter out any tombstoned deleted employees
    all = all.filter(e => {
      if (!e || !e.id) return false;
      const cleanUser = e.username?.trim().toLowerCase().replace(/\s+/g, '');
      return !deletedIds.has(e.id) && !(cleanUser && deletedIds.has(cleanUser));
    });

    // Deduplicate employees to prevent 1 employee appearing multiple times
    all = this.deduplicateEmployees(all);

    let hasMigration = false;
    all = all.map(emp => {
      if (emp.roles?.includes('host') && emp.incentiveConfigs?.host) {
        const hostCfg = emp.incentiveConfigs.host;
        if (hostCfg.satuanRate === undefined || hostCfg.bundlingRate === undefined) {
          hasMigration = true;
          return {
            ...emp,
            incentiveConfigs: {
              ...emp.incentiveConfigs,
              host: {
                ...hostCfg,
                hasSeparateBundlingSatuan: hostCfg.hasSeparateBundlingSatuan ?? true,
                satuanRate: hostCfg.satuanRate ?? hostCfg.rate ?? 1000,
                satuanIncentiveType: hostCfg.satuanIncentiveType ?? (hostCfg.type === 'per_package_sold' ? 'per_package_sold' : 'per_pcs_sold'),
                bundlingRate: hostCfg.bundlingRate ?? hostCfg.rate ?? 2500,
                bundlingIncentiveType: hostCfg.bundlingIncentiveType ?? 'per_package_sold',
                tierRateSatuan: hostCfg.tierRateSatuan ?? hostCfg.tierRate ?? 1500,
                tierRateBundling: hostCfg.tierRateBundling ?? hostCfg.tierRate ?? 3000,
              }
            }
          };
        }
      }
      return emp;
    });

    if (hasMigration) {
      this.safeSetItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(all));
    }
    return all;
  }

  static getEmployees(storeId: string): Employee[] {
    const all = this.getAllEmployeesRaw();
    const deletedIds = this.getDeletedEmployeeIds();
    const genericDeletedIds = this.getDeletedRecordIds('employees');
    genericDeletedIds.forEach(id => deletedIds.add(id));
    const filtered = all.filter(e => {
      if (e.storeId !== storeId) return false;
      const cleanUser = e.username?.trim().toLowerCase().replace(/\s+/g, '');
      return !deletedIds.has(e.id) && !(cleanUser && deletedIds.has(cleanUser));
    });
    return this.deduplicateEmployees(filtered);
  }

  static saveEmployees(employees: Employee[]) {
    const deletedIds = this.getDeletedEmployeeIds();
    const genericDeletedIds = this.getDeletedRecordIds('employees');
    genericDeletedIds.forEach(id => deletedIds.add(id));

    const cleanList = this.deduplicateEmployees(
      employees.filter(e => {
        if (!e || !e.id) return false;
        const cleanUser = e.username?.trim().toLowerCase().replace(/\s+/g, '');
        return !deletedIds.has(e.id) && !(cleanUser && deletedIds.has(cleanUser));
      })
    );

    this.safeSetItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(cleanList));
    cleanList.forEach(emp => this.syncRecordToCloud('employees', emp));
    this.notifyListeners('employees');
    this.notifyListeners('stores_and_employees');
  }

  static addOrUpdateEmployee(emp: Employee) {
    const raw = this.safeGetItem(STORAGE_KEYS.EMPLOYEES);
    let all: Employee[] = raw ? JSON.parse(raw) : [];
    const cleanUser = emp.username?.trim().toLowerCase().replace(/\s+/g, '');

    // Clear tombstones if explicitly creating/re-registering
    this.clearDeletedEmployeeId(emp.id, cleanUser);
    this.clearDeletedRecordId('employees', emp.id);

    // Look up by ID or by (storeId + username) to prevent duplicate entries
    const idx = all.findIndex(e =>
      e.id === emp.id ||
      (cleanUser && e.storeId === emp.storeId && e.username?.trim().toLowerCase().replace(/\s+/g, '') === cleanUser)
    );

    const existing = idx !== -1 ? all[idx] : undefined;
    const resolvedId = existing ? existing.id : emp.id;
    const nowIso = new Date().toISOString();
    const stampedEmp: Employee = {
      ...emp,
      id: resolvedId,
      createdAt: emp.createdAt || existing?.createdAt || nowIso,
      updatedAt: new Date(Math.max(Date.now(), (existing ? this.getRecordTimestampMs(existing) : 0) + 1)).toISOString(),
    };

    if (idx !== -1) {
      all[idx] = stampedEmp;
    } else {
      all.push(stampedEmp);
    }

    const deduped = this.deduplicateEmployees(all);
    this.safeSetItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(deduped));

    const adds = this.getPendingAddsSet('employees');
    if (idx === -1) {
      adds.add(stampedEmp.id);
      this.savePendingAddsSet('employees', adds);
    }
    const updates = this.getPendingUpdatesMap<Employee>('employees');
    updates[stampedEmp.id] = stampedEmp;
    this.savePendingUpdatesMap('employees', updates);

    const pendingDeletes = this.getPendingDeletesMap('employees');
    if (stampedEmp.id in pendingDeletes) {
      delete pendingDeletes[stampedEmp.id];
      this.savePendingDeletesMap('employees', pendingDeletes);
    }

    this.syncRecordToCloud('employees', stampedEmp);
    this.notifyListeners('employees');
    this.notifyListeners('stores_and_employees');
  }

  static async deleteEmployee(id: string): Promise<boolean> {
    const raw = this.safeGetItem(STORAGE_KEYS.EMPLOYEES);
    let all: Employee[] = raw ? JSON.parse(raw) : [];
    const target = all.find(e => e.id === id);
    const targetUsername = target?.username?.trim().toLowerCase().replace(/\s+/g, '');
    const targetStoreId = target?.storeId;
    const deletedAt = new Date().toISOString();

    // 1. Record tombstone immediately in both employee & managed collection tombstones
    this.recordDeletedEmployeeId(id, targetUsername);

    // Capture and tombstone any local duplicate IDs sharing the same storeId + username
    const duplicateLocalIds: string[] = [];
    all = all.filter(e => {
      if (!e || !e.id) return false;
      if (e.id === id) return false;
      const u = e.username?.trim().toLowerCase().replace(/\s+/g, '');
      if (targetUsername && targetStoreId && e.storeId === targetStoreId && u === targetUsername) {
        duplicateLocalIds.push(e.id);
        this.recordDeletedRecordId('employees', e.id, deletedAt);
        return false;
      }
      return true;
    });

    const deduped = this.deduplicateEmployees(all);
    this.safeSetItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(deduped));
    this.notifyListeners('employees');
    this.notifyListeners('stores_and_employees');

    // 2. Delete primary ID + duplicates permanently from Firestore with offline retry support
    await this.deleteLocalAndCloudRecord('employees', id, duplicateLocalIds, async () => {
      for (const dupId of duplicateLocalIds) {
        await this.deleteRecordInCloud('employees', dupId);
      }
      if (db && targetUsername && targetStoreId) {
        const q = query(
          collection(db, 'employees'),
          where('storeId', '==', targetStoreId),
          where('username', '==', targetUsername)
        );
        const snap = await getDocs(q);
        for (const docSnap of snap.docs) {
          await deleteDoc(doc(db, 'employees', docSnap.id));
        }
      }
    });

    return true;
  }

  // INVENTORY (BALL MODAL & STOK)
  static getInventory(storeId: string): BallInventory[] {
    const raw = this.safeGetItem(STORAGE_KEYS.INVENTORY);
    const deletedIds = this.getDeletedRecordIds('inventory_balls');
    let all: BallInventory[] = [];
    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw);
        all = Array.isArray(parsed) ? parsed : [];
      } catch {
        all = [];
      }
    } else if (!this.hasCloudSyncedOnce('inventory_balls')) {
      all = DEFAULT_INVENTORY.filter(i => !deletedIds.has(i.id));
      this.safeSetItem(STORAGE_KEYS.INVENTORY, JSON.stringify(all));
    }
    return all.filter(i => i && i.storeId === storeId && !deletedIds.has(i.id));
  }

  static saveInventory(list: BallInventory[]) {
    const deletedIds = this.getDeletedRecordIds('inventory_balls');
    const clean = list.filter(i => i && i.id && !deletedIds.has(i.id));
    this.safeSetItem(STORAGE_KEYS.INVENTORY, JSON.stringify(clean));
    clean.forEach(inv => {
      this.syncRecordToCloud('inventory_balls', inv);
      this.syncInventoryModalToCashflow(inv);
    });
    this.notifyListeners('inventory');
  }

  static addInventory(inv: BallInventory) {
    this.upsertLocalRecord<BallInventory>('inventory_balls', inv);
    this.syncInventoryModalToCashflow(inv);
  }

  static updateInventory(inv: BallInventory) {
    this.upsertLocalRecord<BallInventory>('inventory_balls', inv);
    this.syncInventoryModalToCashflow(inv);
  }

  static deleteInventory(id: string): boolean {
    this.deleteLocalAndCloudRecord('inventory_balls', id);
    this.removeInventoryModalFromCashflow(id);
    return true;
  }

  // ATTENDANCE
  static getAttendance(storeId: string): AttendanceRecord[] {
    const raw = this.safeGetItem(STORAGE_KEYS.ATTENDANCE);
    if (!raw) return [];
    try {
      const deletedIds = this.getDeletedRecordIds('attendance');
      const all: AttendanceRecord[] = JSON.parse(raw);
      return Array.isArray(all)
        ? all.filter(a => a && a.storeId === storeId && !deletedIds.has(a.id))
        : [];
    } catch {
      return [];
    }
  }

  static reconcilePendingAssistenVerifications(storeId: string, targetDate?: string): number {
    if (!storeId) return 0;
    const allAttendance = this.getAttendance(storeId);
    const steamSortirLogs = this.getSteamSortir(storeId);
    const employees = this.getEmployees(storeId);
    const normTargetDate = targetDate ? targetDate.slice(0, 10) : '';
    let updatedCount = 0;

    for (const att of allAttendance) {
      if (!att || !att.id) continue;
      if (att.ownerVerificationStatus) continue; // Do not overwrite pending/approved/rejected
      if (normTargetDate && (att.date || '').slice(0, 10) !== normTargetDate) continue;

      const verification = getAttendanceOwnerVerificationStatus({
        att,
        allAttendance,
        steamSortirLogs,
        employees,
      });

      if (verification.status === 'pending') {
        const updatedAtt: AttendanceRecord = {
          ...att,
          ownerVerificationStatus: 'pending',
          ownerVerificationReason: verification.reason,
          ownerVerificationConflictTypes: verification.conflictTypes,
        };
        this.upsertLocalRecord<AttendanceRecord>('attendance', updatedAtt);
        updatedCount++;
      }
    }
    return updatedCount;
  }

  static addAttendance(att: AttendanceRecord): boolean {
    const ok = Boolean(this.upsertLocalRecord<AttendanceRecord>('attendance', att));
    if (ok) {
      this.reconcilePendingAssistenVerifications(att.storeId, att.date);
    }
    return ok;
  }

  static updateAttendance(att: AttendanceRecord): boolean {
    const ok = Boolean(this.upsertLocalRecord<AttendanceRecord>('attendance', att));
    if (ok) {
      this.reconcilePendingAssistenVerifications(att.storeId, att.date);
    }
    return ok;
  }

  static deleteAttendance(id: string): boolean {
    this.deleteLocalAndCloudRecord('attendance', id);
    return true;
  }

  // SALES
  static getSales(storeId: string): SalesRecord[] {
    const raw = this.safeGetItem(STORAGE_KEYS.SALES);
    if (!raw) return [];
    try {
      const all: SalesRecord[] = JSON.parse(raw);
      if (!Array.isArray(all)) return [];
      const deletedIds = this.getDeletedRecordIds('sales');
      return all.filter(s => s && s.storeId === storeId && !s.isDeleted && !deletedIds.has(s.id));
    } catch {
      return [];
    }
  }

  static addSale(sale: SalesRecord): boolean {
    const cleanSale: SalesRecord = { ...sale, isDeleted: false };
    delete cleanSale.deletedAt;
    return Boolean(this.upsertLocalRecord<SalesRecord>('sales', cleanSale));
  }

  static updateSale(sale: SalesRecord): boolean {
    const cleanSale: SalesRecord = { ...sale, isDeleted: false };
    delete cleanSale.deletedAt;
    return Boolean(this.upsertLocalRecord<SalesRecord>('sales', cleanSale));
  }

  static deleteSale(id: string): boolean {
    this.deleteLocalAndCloudRecord('sales', id);
    return true;
  }

  static async deleteAllSales(storeId: string): Promise<boolean> {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.SALES);
      let all: SalesRecord[] = raw ? JSON.parse(raw) : [];
      const toDelete = all.filter(s => s && s.storeId === storeId);
      const deletedAt = new Date().toISOString();

      const pendingAdds = this.getPendingAddsSet('sales');
      const pendingUpdates = this.getPendingUpdatesMap<SalesRecord>('sales');
      const pendingDeletes = this.getPendingDeletesMap('sales');
      const synced = this.getSyncedIdsSet('sales');

      const idsToDelete = new Set<string>();
      toDelete.forEach(item => {
        if (!item?.id) return;
        idsToDelete.add(item.id);
        this.recordDeletedRecordId('sales', item.id, deletedAt);
        pendingAdds.delete(item.id);
        delete pendingUpdates[item.id];
        pendingDeletes[item.id] = deletedAt;
        synced.delete(item.id);
      });

      all = all.filter(s => s && s.storeId !== storeId);
      this.safeSetItem(STORAGE_KEYS.SALES, JSON.stringify(all));
      this.savePendingAddsSet('sales', pendingAdds);
      this.savePendingUpdatesMap('sales', pendingUpdates);
      this.savePendingDeletesMap('sales', pendingDeletes);
      this.saveSyncedIdsSet('sales', synced);

      // Query cloud to capture any store sales not yet in local list & permanently delete them
      const directCloudDocIds: string[] = [];
      if (db) {
        try {
          const snap = await getDocs(query(collection(db, 'sales'), where('storeId', '==', storeId)));
          snap.docs.forEach(docItem => {
            const data = docItem.data() as SalesRecord;
            const resolvedId = data?.id || docItem.id;
            directCloudDocIds.push(docItem.id);
            if (resolvedId) {
              idsToDelete.add(resolvedId);
              this.recordDeletedRecordId('sales', resolvedId, deletedAt);
              pendingAdds.delete(resolvedId);
              delete pendingUpdates[resolvedId];
              pendingDeletes[resolvedId] = deletedAt;
              synced.delete(resolvedId);
            }
          });
          this.savePendingAddsSet('sales', pendingAdds);
          this.savePendingUpdatesMap('sales', pendingUpdates);
          this.savePendingDeletesMap('sales', pendingDeletes);
          this.saveSyncedIdsSet('sales', synced);
        } catch (cloudErr) {
          console.warn('Cloud batch query notice:', cloudErr);
        }
      }

      if (db && directCloudDocIds.length > 0) {
        for (const docId of directCloudDocIds) {
          try {
            await deleteDoc(doc(db, 'sales', docId));
          } catch (err) {
            console.warn(`Failed direct sales doc delete ${docId}:`, err);
          }
        }
      }

      for (const id of idsToDelete) {
        await this.deleteRecordInCloud('sales', id);
      }

      this.notifyListeners('sales');
      return true;
    } catch (e) {
      console.error('Error in deleteAllSales:', e);
      return false;
    }
  }

  // RETURNS
  static getReturns(storeId: string): ReturnRecord[] {
    const raw = this.safeGetItem(STORAGE_KEYS.RETURNS);
    if (!raw) return [];
    try {
      const deletedIds = this.getDeletedRecordIds('returns');
      const all: ReturnRecord[] = JSON.parse(raw);
      return Array.isArray(all)
        ? all.filter(r => r && r.storeId === storeId && !deletedIds.has(r.id))
        : [];
    } catch {
      return [];
    }
  }

  static addReturn(ret: ReturnRecord): boolean {
    return Boolean(this.upsertLocalRecord<ReturnRecord>('returns', ret));
  }

  static updateReturn(ret: ReturnRecord): boolean {
    return Boolean(this.upsertLocalRecord<ReturnRecord>('returns', ret));
  }

  static deleteReturn(id: string): boolean {
    this.deleteLocalAndCloudRecord('returns', id);
    return true;
  }

  // Helper to sync Ads & Coin deposits to Cashflow Outflow (biaya top up iklan masuk ke pengeluaran kas riil)
  private static syncAdsDepositToCashflow(item: AdsCoinDeposit) {
    try {
      const adsCost = item.adsPaymentCost !== undefined
        ? item.adsPaymentCost
        : (item.adsAmount > 0 ? (item.adsAmount + Math.round(item.adsAmount * 0.1) + 1000) : 0);
      const totalAmount = adsCost + (item.coinAmount || 0);
      const cashflowId = `cf-topup-${item.id}`;
      const legacyId = `cashflow-topup-${item.id}`;
      const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
      const all: CashflowRecord[] = raw ? JSON.parse(raw) : [];

      if (totalAmount > 0) {
        if (this.isRecordDeleted('cashflow', cashflowId) || this.isRecordDeleted('cashflow', legacyId)) {
          return;
        }
        const parts: string[] = [];
        if ((item.adsAmount || 0) > 0) {
          parts.push(`Saldo Iklan Rp ${formatNumber(item.adsAmount)} (Bayar Rp ${formatNumber(adsCost)})`);
        }
        if ((item.coinAmount || 0) > 0) {
          parts.push(`Koin Rp ${formatNumber(item.coinAmount)}`);
        }
        const desc = `Top-Up Saldo Iklan & Promosi (${parts.join(', ')})${item.notes ? ` - ${item.notes}` : ''}`.trim();

        const existing = all.find(c => c && (c.id === cashflowId || c.id === legacyId));
        const cfRecord: CashflowRecord = {
          id: existing ? existing.id : cashflowId,
          storeId: item.storeId,
          date: item.date,
          type: 'outflow',
          amount: totalAmount,
          category: 'topup_iklan',
          description: desc,
          recordedBy: 'Sistem Top-Up Saldo',
          createdAt: existing?.createdAt || item.createdAt || new Date().toISOString(),
        };

        this.upsertLocalRecord<CashflowRecord>('cashflow', cfRecord);
      } else {
        const existing = all.find(c => c && (c.id === cashflowId || c.id === legacyId));
        if (existing) {
          this.deleteLocalAndCloudRecord('cashflow', existing.id);
        }
      }
    } catch (e) {
      console.error('Error in syncAdsDepositToCashflow:', e);
    }
  }

  private static removeAdsDepositFromCashflow(adDepositId: string) {
    try {
      const cashflowId = `cf-topup-${adDepositId}`;
      const legacyId = `cashflow-topup-${adDepositId}`;
      const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
      const all: CashflowRecord[] = raw ? JSON.parse(raw) : [];
      const hasLegacy = all.some(c => c && c.id === legacyId);
      this.deleteLocalAndCloudRecord('cashflow', cashflowId);
      if (hasLegacy) {
        this.deleteLocalAndCloudRecord('cashflow', legacyId);
      }
    } catch (e) {
      console.error('Error in removeAdsDepositFromCashflow:', e);
    }
  }

  // Helper to automatically sync Modal Ball / Stok, Ongkir, and Steam to Cashflow Outflow (Pengeluaran)
  public static syncInventoryModalToCashflow(inv: BallInventory) {
    try {
      const modalAmount = inv.modalPrice || 0;
      const shippingAmount = inv.shippingCost || 0;
      const steamAmount = inv.steamCost || 0;

      const cashflowModalId = `cf-modal-${inv.id}`;
      const legacyModalId = `cashflow-ball-${inv.id}`;
      const cashflowOngkirId = `cf-ongkir-${inv.id}`;
      const cashflowSteamId = `cf-steam-${inv.id}`;

      const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
      const all: CashflowRecord[] = raw ? JSON.parse(raw) : [];

      // 1. Sync Modal Stok / Ball
      if (modalAmount > 0) {
        if (!this.isRecordDeleted('cashflow', cashflowModalId) && !this.isRecordDeleted('cashflow', legacyModalId)) {
          const desc = `Modal Ball - ${inv.ballType}${inv.pcsCount ? ` (${formatNumber(inv.pcsCount)} pcs)` : ''}${inv.notes ? ` - ${inv.notes}` : ''}`.trim();
          const existing = all.find(c => c && (c.id === cashflowModalId || c.id === legacyModalId));
          if (!existing || existing.amount !== modalAmount || existing.description !== desc || existing.date !== inv.date) {
            this.upsertLocalRecord<CashflowRecord>('cashflow', {
              id: existing ? existing.id : cashflowModalId,
              storeId: inv.storeId,
              date: inv.date,
              type: 'outflow',
              amount: modalAmount,
              category: 'modal_ball',
              description: desc,
              recordedBy: 'Sistem Modal Stok',
              createdAt: existing?.createdAt || inv.createdAt || new Date().toISOString(),
            });
          }
        }
      } else {
        const existing = all.find(c => c && (c.id === cashflowModalId || c.id === legacyModalId));
        if (existing) {
          this.deleteLocalAndCloudRecord('cashflow', existing.id);
        }
      }

      // 2. Sync Ongkir Stok / Ekspedisi
      if (shippingAmount > 0) {
        if (!this.isRecordDeleted('cashflow', cashflowOngkirId)) {
          const desc = `Ongkos Kirim Stok / Ekspedisi - ${inv.ballType}`;
          const existing = all.find(c => c && c.id === cashflowOngkirId);
          if (!existing || existing.amount !== shippingAmount || existing.description !== desc || existing.date !== inv.date) {
            this.upsertLocalRecord<CashflowRecord>('cashflow', {
              id: cashflowOngkirId,
              storeId: inv.storeId,
              date: inv.date,
              type: 'outflow',
              amount: shippingAmount,
              category: 'ongkir',
              description: desc,
              recordedBy: 'Sistem Modal Stok',
              createdAt: existing?.createdAt || inv.createdAt || new Date().toISOString(),
            });
          }
        }
      } else if (all.some(c => c && c.id === cashflowOngkirId)) {
        this.deleteLocalAndCloudRecord('cashflow', cashflowOngkirId);
      }

      // 3. Sync Biaya Steam & Finishing Stok
      if (steamAmount > 0) {
        if (!this.isRecordDeleted('cashflow', cashflowSteamId)) {
          const desc = `Biaya Steam & Finishing Stok - ${inv.ballType}`;
          const existing = all.find(c => c && c.id === cashflowSteamId);
          if (!existing || existing.amount !== steamAmount || existing.description !== desc || existing.date !== inv.date) {
            this.upsertLocalRecord<CashflowRecord>('cashflow', {
              id: cashflowSteamId,
              storeId: inv.storeId,
              date: inv.date,
              type: 'outflow',
              amount: steamAmount,
              category: 'operasional',
              description: desc,
              recordedBy: 'Sistem Modal Stok',
              createdAt: existing?.createdAt || inv.createdAt || new Date().toISOString(),
            });
          }
        }
      } else if (all.some(c => c && c.id === cashflowSteamId)) {
        this.deleteLocalAndCloudRecord('cashflow', cashflowSteamId);
      }
    } catch (e) {
      console.error('Error in syncInventoryModalToCashflow:', e);
    }
  }

  public static removeInventoryModalFromCashflow(inventoryId: string) {
    try {
      const cashflowModalId = `cf-modal-${inventoryId}`;
      const legacyModalId = `cashflow-ball-${inventoryId}`;
      const cashflowOngkirId = `cf-ongkir-${inventoryId}`;
      const cashflowSteamId = `cf-steam-${inventoryId}`;

      const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
      const all: CashflowRecord[] = raw ? JSON.parse(raw) : [];
      const hasLegacy = all.some(c => c && c.id === legacyModalId);

      this.deleteLocalAndCloudRecord('cashflow', cashflowModalId);
      this.deleteLocalAndCloudRecord('cashflow', cashflowOngkirId);
      this.deleteLocalAndCloudRecord('cashflow', cashflowSteamId);
      if (hasLegacy) {
        this.deleteLocalAndCloudRecord('cashflow', legacyModalId);
      }
    } catch (e) {
      console.error('Error in removeInventoryModalFromCashflow:', e);
    }
  }

  // ADS & COINS
  static getAdsCoins(storeId: string): AdsCoinDeposit[] {
    const raw = this.safeGetItem(STORAGE_KEYS.ADS_COINS);
    const deletedIds = this.getDeletedRecordIds('ads_coins');
    let all: AdsCoinDeposit[] = [];
    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw);
        all = Array.isArray(parsed) ? parsed : [];
      } catch {
        all = [];
      }
    } else if (!this.hasCloudSyncedOnce('ads_coins')) {
      all = DEFAULT_ADS_COIN.filter(a => !deletedIds.has(a.id));
      this.safeSetItem(STORAGE_KEYS.ADS_COINS, JSON.stringify(all));
    }
    return all.filter(a => a && a.storeId === storeId && !deletedIds.has(a.id));
  }

  static saveAdsCoins(list: AdsCoinDeposit[]) {
    try {
      const deletedIds = this.getDeletedRecordIds('ads_coins');
      const clean = list.filter(item => item && item.id && !deletedIds.has(item.id));
      this.safeSetItem(STORAGE_KEYS.ADS_COINS, JSON.stringify(clean));
      clean.forEach(item => {
        this.syncRecordToCloud('ads_coins', item);
        this.syncAdsDepositToCashflow(item);
      });
      this.notifyListeners('ads_coins');
      return true;
    } catch (e) {
      console.error('Error in saveAdsCoins:', e);
      return false;
    }
  }

  static addAdsCoin(item: AdsCoinDeposit): boolean {
    const saved = this.upsertLocalRecord<AdsCoinDeposit>('ads_coins', item);
    if (saved) {
      this.syncAdsDepositToCashflow(saved);
    }
    return Boolean(saved);
  }

  static updateAdsCoin(item: AdsCoinDeposit): boolean {
    const saved = this.upsertLocalRecord<AdsCoinDeposit>('ads_coins', item);
    if (saved) {
      this.syncAdsDepositToCashflow(saved);
    }
    return Boolean(saved);
  }

  static deleteAdsCoin(id: string): boolean {
    this.deleteLocalAndCloudRecord('ads_coins', id);
    this.removeAdsDepositFromCashflow(id);
    return true;
  }

  static hasCashflowDemoSeeded(storeId: string): boolean {
    if (!storeId) return true;
    return this.safeGetItem(`${STORAGE_KEYS.CASHFLOW_DEMO_SEEDED_PREFIX}${storeId}`) === '1';
  }

  static markCashflowDemoSeeded(storeId: string): void {
    if (!storeId) return;
    this.safeSetItem(`${STORAGE_KEYS.CASHFLOW_DEMO_SEEDED_PREFIX}${storeId}`, '1');
  }

  // CASHFLOW
  static getCashflow(storeId: string): CashflowRecord[] {
    const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
    const deletedIds = this.getDeletedRecordIds('cashflow');
    let all: CashflowRecord[] = [];
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        all = Array.isArray(parsed) ? parsed : [];
      } catch {
        all = [];
      }
    }

    // Backfill linked ads/inventory cashflows strictly before cloud sync has completed and never resurrect tombstoned IDs
    if (!this.hasCloudSyncedOnce('cashflow')) {
      try {
        const deposits = this.getAdsCoins(storeId);
        let modified = false;
        for (const dep of deposits) {
          const adsCost = dep.adsPaymentCost !== undefined
            ? dep.adsPaymentCost
            : (dep.adsAmount > 0 ? (dep.adsAmount + Math.round(dep.adsAmount * 0.1) + 1000) : 0);
          const total = adsCost + (dep.coinAmount || 0);
          if (total > 0) {
            const cfId = `cf-topup-${dep.id}`;
            const legacyId = `cashflow-topup-${dep.id}`;
            if (deletedIds.has(cfId) || deletedIds.has(legacyId)) continue;
            const hasRecord = all.some(c => c && (c.id === cfId || c.id === legacyId));
            if (!hasRecord) {
              const parts: string[] = [];
              if ((dep.adsAmount || 0) > 0) parts.push(`Iklan Rp ${formatNumber(dep.adsAmount)}`);
              if ((dep.coinAmount || 0) > 0) parts.push(`Koin Rp ${formatNumber(dep.coinAmount)}`);
              const desc = `Top-Up Saldo Iklan & Promosi (${parts.join(', ')})${dep.notes ? ` - ${dep.notes}` : ''}`.trim();
              all.unshift({
                id: cfId,
                storeId: dep.storeId,
                date: dep.date,
                type: 'outflow',
                amount: total,
                category: 'topup_iklan',
                description: desc,
                recordedBy: 'Sistem Top-Up Saldo',
                createdAt: dep.createdAt || new Date().toISOString(),
              });
              modified = true;
            }
          }
        }

        const inventory = this.getInventory(storeId);
        for (const inv of inventory) {
          const modalAmount = inv.modalPrice || 0;
          const cfModalId = `cf-modal-${inv.id}`;
          const legacyModalId = `cashflow-ball-${inv.id}`;
          if (modalAmount > 0 && !deletedIds.has(cfModalId) && !deletedIds.has(legacyModalId)) {
            const exists = all.some(c => c && (c.id === cfModalId || c.id === legacyModalId));
            if (!exists) {
              const desc = `Modal Ball - ${inv.ballType}${inv.pcsCount ? ` (${formatNumber(inv.pcsCount)} pcs)` : ''}${inv.notes ? ` - ${inv.notes}` : ''}`.trim();
              all.unshift({
                id: cfModalId,
                storeId: inv.storeId,
                date: inv.date,
                type: 'outflow',
                amount: modalAmount,
                category: 'modal_ball',
                description: desc,
                recordedBy: 'Sistem Modal Stok',
                createdAt: inv.createdAt || new Date().toISOString(),
              });
              modified = true;
            }
          }

          const shippingAmount = inv.shippingCost || 0;
          const cfOngkirId = `cf-ongkir-${inv.id}`;
          if (shippingAmount > 0 && !deletedIds.has(cfOngkirId)) {
            const exists = all.some(c => c && c.id === cfOngkirId);
            if (!exists) {
              all.unshift({
                id: cfOngkirId,
                storeId: inv.storeId,
                date: inv.date,
                type: 'outflow',
                amount: shippingAmount,
                category: 'ongkir',
                description: `Ongkos Kirim Stok / Ekspedisi - ${inv.ballType}`,
                recordedBy: 'Sistem Modal Stok',
                createdAt: inv.createdAt || new Date().toISOString(),
              });
              modified = true;
            }
          }

          const steamAmount = inv.steamCost || 0;
          const cfSteamId = `cf-steam-${inv.id}`;
          if (steamAmount > 0 && !deletedIds.has(cfSteamId)) {
            const exists = all.some(c => c && c.id === cfSteamId);
            if (!exists) {
              all.unshift({
                id: cfSteamId,
                storeId: inv.storeId,
                date: inv.date,
                type: 'outflow',
                amount: steamAmount,
                category: 'operasional',
                description: `Biaya Steam & Finishing Stok - ${inv.ballType}`,
                recordedBy: 'Sistem Modal Stok',
                createdAt: inv.createdAt || new Date().toISOString(),
              });
              modified = true;
            }
          }
        }

        if (modified) {
          this.safeSetItem(STORAGE_KEYS.CASHFLOW, JSON.stringify(all));
        }
      } catch (e) {
        console.error('Error syncing deposits or modal into getCashflow:', e);
      }
    }

    const getInputTime = (item: CashflowRecord) => {
      if (item.createdAt) {
        const t = new Date(item.createdAt).getTime();
        if (!isNaN(t) && t > 0) return t;
      }
      if (item.id) {
        const m = item.id.match(/\d{10,}/);
        if (m) {
          const num = parseInt(m[0], 10);
          if (!isNaN(num) && num > 1000000000) return num;
        }
      }
      if (item.date) {
        const t = new Date(item.date).getTime();
        if (!isNaN(t) && t > 0) return t;
      }
      return 0;
    };

    return all
      .filter(c => c && c.storeId === storeId && !deletedIds.has(c.id))
      .sort((a, b) => getInputTime(b) - getInputTime(a));
  }

  static addCashflow(c: CashflowRecord): boolean {
    const stamped: CashflowRecord = {
      ...c,
      createdAt: c.createdAt || new Date().toISOString(),
    };
    const saved = this.upsertLocalRecord<CashflowRecord>('cashflow', stamped);
    if (saved && stamped.type === 'outflow' && stamped.category === 'konsumsi_pribadi') {
      this.syncKonsumsiPribadiToPersonalAllocation(stamped.storeId);
    }
    return Boolean(saved);
  }

  static updateCashflow(c: CashflowRecord): boolean {
    const saved = this.upsertLocalRecord<CashflowRecord>('cashflow', c);
    if (saved) {
      this.syncKonsumsiPribadiToPersonalAllocation(c.storeId);
    }
    return Boolean(saved);
  }

  static deleteCashflow(id: string): boolean {
    const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
    let target: CashflowRecord | undefined;
    try {
      const all: CashflowRecord[] = raw ? JSON.parse(raw) : [];
      target = all.find(c => c && c.id === id);
    } catch {
      target = undefined;
    }

    this.deleteLocalAndCloudRecord('cashflow', id);
    if (target) {
      this.syncKonsumsiPribadiToPersonalAllocation(target.storeId);
    }
    return true;
  }

  // Helper untuk sinkronisasi konsumsi pribadi dari cashflow ke alokasi total keuangan pribadi
  static syncKonsumsiPribadiToPersonalAllocation(storeId: string) {
    const totalKonsumsi = this.getTotalKonsumsiPribadi(storeId);
    const alloc = this.getPersonalBudgetAllocation(storeId);
    if (totalKonsumsi > 0 || !alloc.totalIncome) {
      alloc.totalIncome = totalKonsumsi;
      alloc.updatedAt = new Date().toISOString();
      this.savePersonalBudgetAllocation(storeId, alloc);
    }
  }

  static getTotalKonsumsiPribadi(storeId: string, filterDateFn?: (date: string) => boolean): number {
    const cashflows = this.getCashflow(storeId);
    const filtered = cashflows.filter(c =>
      c.type === 'outflow' &&
      c.category === 'konsumsi_pribadi' &&
      (!filterDateFn || filterDateFn(c.date))
    );
    return filtered.reduce((sum, c) => sum + (c.amount || 0), 0);
  }

  static cleanupLegacyPriveExpenses(_storeId: string) {
    const raw = this.safeGetItem(STORAGE_KEYS.PERSONAL_EXPENSES);
    if (!raw) return;
    try {
      const all: PersonalExpenseRecord[] = JSON.parse(raw);
      const removed = all.filter(e => e && (e.id.startsWith('pexp-cf-') || (e as any).sourceCashflowId));
      removed.forEach(e => {
        this.deletePersonalExpense(e.id);
      });
    } catch {
      // ignore
    }
  }

  // ==========================================
  // TAGIHAN & DANA TALANG STORAGE METHODS
  // ==========================================
  static getTagihan(storeId: string): TagihanRecord[] {
    const raw = this.safeGetItem(STORAGE_KEYS.TAGIHAN);
    const deletedIds = this.getDeletedRecordIds('tagihan');
    let all: TagihanRecord[] = [];
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        all = Array.isArray(parsed) ? parsed : [];
      } catch {
        all = [];
      }
    }

    // Auto-sync kasbon from cashflow strictly before cloud sync has completed and skip tombstoned records
    if (!this.hasCloudSyncedOnce('tagihan')) {
      try {
        const cashflow = this.getCashflow(storeId);
        const kasbonCashflows = cashflow.filter(c =>
          c.type === 'outflow' &&
          (c.category === 'gaji_pegawai' || c.category === 'gaji') &&
          c.paymentType === 'kasbon'
        );
        let updated = false;
        kasbonCashflows.forEach(cf => {
          const autoId = `tagihan-cf-${cf.id}`;
          if (deletedIds.has(autoId) || deletedIds.has(`src:${cf.id}`)) return;
          const exists = all.some(t => t && (t.sourceRefId === cf.id || t.id === autoId));
          if (!exists) {
            const newTagihan: TagihanRecord = {
              id: autoId,
              storeId: cf.storeId,
              date: cf.date,
              type: 'kasbon',
              title: `Kasbon - ${cf.employeeName || 'Pegawai'}`,
              employeeId: cf.employeeId,
              employeeName: cf.employeeName,
              initialAmount: cf.amount,
              currentBalance: cf.amount,
              status: 'unpaid',
              notes: cf.description,
              proofImageUrl: cf.proofImageUrl,
              sourceRefId: cf.id,
              createdAt: cf.createdAt || new Date().toISOString(),
            };
            all.unshift(newTagihan);
            updated = true;
          }
        });
        if (updated) {
          this.safeSetItem(STORAGE_KEYS.TAGIHAN, JSON.stringify(all));
        }
      } catch (e) {
        console.error('Error auto-syncing kasbon to tagihan:', e);
      }
    }

    return all.filter(t => t && t.storeId === storeId && !deletedIds.has(t.id));
  }

  static saveTagihan(list: TagihanRecord[]): void {
    const deletedIds = this.getDeletedRecordIds('tagihan');
    const clean = list.filter(t => t && t.id && !deletedIds.has(t.id));
    this.safeSetItem(STORAGE_KEYS.TAGIHAN, JSON.stringify(clean));
    clean.forEach(t => this.syncRecordToCloud('tagihan', t));
    this.notifyListeners('tagihan');
  }

  static addTagihan(record: TagihanRecord): void {
    this.upsertLocalRecord<TagihanRecord>('tagihan', record);
  }

  static updateTagihan(record: TagihanRecord): void {
    this.upsertLocalRecord<TagihanRecord>('tagihan', record);
  }

  static deleteTagihan(id: string): void {
    const raw = this.safeGetItem(STORAGE_KEYS.TAGIHAN);
    let target: TagihanRecord | undefined;
    try {
      const all: TagihanRecord[] = raw ? JSON.parse(raw) : [];
      target = all.find(t => t && t.id === id);
    } catch {
      target = undefined;
    }

    if (target?.sourceRefId) {
      this.recordDeletedRecordId('tagihan', `src:${target.sourceRefId}`);
      this.recordDeletedRecordId('tagihan', `tagihan-cf-${target.sourceRefId}`);
    }
    this.deleteLocalAndCloudRecord('tagihan', id);
  }

  // 2. Ketika ada kasbon uang masuk ke tagihan (+)
  static createKasbonRecord(params: {
    storeId: string;
    date: string;
    amount: number;
    employeeId: string;
    employeeName: string;
    trainingTraineeName?: string;
    notes?: string;
    proofImageUrl?: string;
    recordToCashflow?: boolean;
    sourceRefId?: string;
  }): { tagihan: TagihanRecord; cashflow?: CashflowRecord } {
    const timestamp = Date.now();
    const id = `kb-${timestamp}`;
    const displayLabel = params.trainingTraineeName
      ? `${params.trainingTraineeName} (${params.employeeName})`
      : params.employeeName;

    let cfRecord: CashflowRecord | undefined;
    if (params.recordToCashflow !== false) {
      cfRecord = {
        id: `cf-${id}`,
        storeId: params.storeId,
        date: params.date,
        type: 'outflow',
        amount: params.amount,
        category: 'gaji_pegawai',
        paymentType: 'kasbon',
        description: `Kasbon - ${displayLabel}${params.notes ? ` (${params.notes})` : ''}`,
        employeeId: params.employeeId,
        employeeName: params.employeeName,
        ...(params.trainingTraineeName ? { trainingTraineeName: params.trainingTraineeName } : {}),
        periodMonth: params.date.slice(0, 7),
        proofImageUrl: params.proofImageUrl,
        createdAt: new Date().toISOString(),
      };
      this.addCashflow(cfRecord);
    }

    const tagihanRecord: TagihanRecord = {
      id: `tagihan-${id}`,
      storeId: params.storeId,
      date: params.date,
      type: 'kasbon',
      title: `Kasbon - ${displayLabel}`,
      employeeId: params.employeeId,
      employeeName: params.employeeName,
      initialAmount: params.amount,
      currentBalance: params.amount,
      status: 'unpaid',
      notes: params.notes,
      proofImageUrl: params.proofImageUrl,
      sourceRefId: cfRecord?.id || params.sourceRefId,
      createdAt: new Date().toISOString(),
    };
    this.addTagihan(tagihanRecord);

    return { tagihan: tagihanRecord, cashflow: cfRecord };
  }

  // 3. Ketika ada dana talang (+) masuk ke riwayat dan (-) ke tagihan
  static createDanaTalangRecord(params: {
    storeId: string;
    date: string;
    amount: number;
    title: string;
    notes?: string;
    proofImageUrl?: string;
  }): { tagihan: TagihanRecord; cashflow: CashflowRecord } {
    const id = `dt-${Date.now()}`;

    // (+) masuk ke riwayat kas (Inflow)
    const cfRecord: CashflowRecord = {
      id: `cf-${id}`,
      storeId: params.storeId,
      date: params.date,
      type: 'inflow', // (+) uang masuk ke kas
      amount: params.amount,
      category: 'dana_talang',
      description: `Dana Talang Masuk - ${params.title || 'Operasional'}${params.notes ? ` (${params.notes})` : ''}`,
      proofImageUrl: params.proofImageUrl,
      createdAt: new Date().toISOString(),
    };
    this.addCashflow(cfRecord);

    // (-) ke tagihan (kewajiban talangan perusahaan)
    const tagihanRecord: TagihanRecord = {
      id: `tagihan-${id}`,
      storeId: params.storeId,
      date: params.date,
      type: 'dana_talang',
      title: params.title || 'Dana Talang Operasional',
      initialAmount: params.amount,
      currentBalance: -params.amount, // (-) saldo tagihan
      status: 'unpaid',
      notes: params.notes,
      proofImageUrl: params.proofImageUrl,
      sourceRefId: cfRecord.id,
      createdAt: new Date().toISOString(),
    };
    this.addTagihan(tagihanRecord);

    return { tagihan: tagihanRecord, cashflow: cfRecord };
  }

  // 5. Ketika bayar kasbon (+) ke riwayat pengeluaran dan (-) ke tagihan
  static payKasbonRecord(tagihanId: string, params: {
    date: string;
    amount: number;
    notes?: string;
    proofImageUrl?: string;
  }): { tagihan: TagihanRecord; cashflow: CashflowRecord } {
    const raw = this.safeGetItem(STORAGE_KEYS.TAGIHAN);
    let all: TagihanRecord[] = raw ? JSON.parse(raw) : [];
    const item = all.find(t => t.id === tagihanId);
    if (!item) throw new Error('Tagihan kasbon tidak ditemukan');

    const paymentId = `pay-kb-${Date.now()}`;
    // (+) ke riwayat pengeluaran kas
    const cfRecord: CashflowRecord = {
      id: `cf-${paymentId}`,
      storeId: item.storeId,
      date: params.date,
      type: 'outflow',
      amount: params.amount,
      category: 'gaji_pegawai',
      paymentType: 'kasbon',
      description: `Pembayaran Kasbon - ${item.employeeName || item.title}${params.notes ? ` (${params.notes})` : ''}`,
      employeeId: item.employeeId,
      employeeName: item.employeeName,
      proofImageUrl: params.proofImageUrl,
      createdAt: new Date().toISOString(),
    };
    this.addCashflow(cfRecord);

    // (-) ke tagihan (mengurangi saldo tagihan kasbon)
    const newBalance = Math.max(0, item.currentBalance - params.amount);
    const historyItem: TagihanPaymentHistory = {
      id: paymentId,
      date: params.date,
      amount: params.amount,
      type: 'bayar_kasbon',
      notes: params.notes,
      cashflowId: cfRecord.id,
      createdAt: new Date().toISOString(),
    };

    item.currentBalance = newBalance;
    item.status = newBalance <= 0 ? 'paid' : 'partial';
    item.updatedAt = new Date().toISOString();
    if (newBalance <= 0) item.settledAt = new Date().toISOString();
    item.history = [...(item.history || []), historyItem];

    this.updateTagihan(item);
    return { tagihan: item, cashflow: cfRecord };
  }

  // 6. Ketika gajian masuk (+) kasbon ke pengeluaran masuk (-) total gajian dan masukan (-) kasbon
  static processSalaryPaymentWithKasbon(params: {
    storeId: string;
    date: string;
    employeeId: string;
    employeeName: string;
    trainingTraineeName?: string;
    totalGajian: number; // total hak gaji kotor
    kasbonDeduction: number; // kasbon yang dipotong
    periodMonth?: string;
    notes?: string;
    proofImageUrl?: string;
  }): { gajiOutflow: CashflowRecord; kasbonAdjustment?: CashflowRecord } {
    const timestamp = Date.now();
    const displayLabel = params.trainingTraineeName
      ? `${params.trainingTraineeName} (${params.employeeName})`
      : params.employeeName;

    // Masuk (-) total gajian ke pengeluaran
    const gajiOutflow: CashflowRecord = {
      id: `cf-gaji-${timestamp}`,
      storeId: params.storeId,
      date: params.date,
      type: 'outflow', // (-) pengeluaran gaji
      amount: params.totalGajian,
      category: 'gaji_pegawai',
      paymentType: 'gaji_insentif',
      description: `Gaji Pegawai - ${displayLabel}${params.notes ? ` (${params.notes})` : ''}`,
      employeeId: params.employeeId,
      employeeName: params.employeeName,
      ...(params.trainingTraineeName ? { trainingTraineeName: params.trainingTraineeName } : {}),
      periodMonth: params.periodMonth || params.date.slice(0, 7),
      proofImageUrl: params.proofImageUrl,
      createdAt: new Date().toISOString(),
    };
    this.addCashflow(gajiOutflow);

    let kasbonAdjustment: CashflowRecord | undefined;
    // Masuk (+) kasbon ke pengeluaran (kredit potongan kasbon)
    if (params.kasbonDeduction > 0) {
      kasbonAdjustment = {
        id: `cf-kasbon-potong-${timestamp}`,
        storeId: params.storeId,
        date: params.date,
        type: 'inflow', // (+) penyesuaian kasbon
        amount: params.kasbonDeduction,
        category: 'gaji_pegawai',
        description: `Potongan Pelunasan Kasbon Gaji - ${displayLabel}`,
        employeeId: params.employeeId,
        employeeName: params.employeeName,
        ...(params.trainingTraineeName ? { trainingTraineeName: params.trainingTraineeName } : {}),
        periodMonth: params.periodMonth || params.date.slice(0, 7),
        createdAt: new Date().toISOString(),
      };
      this.addCashflow(kasbonAdjustment);

      // Dan masukkan (-) kasbon ke tagihan
      this.settleKasbonForEmployee(params.storeId, params.employeeId, params.kasbonDeduction, gajiOutflow.id);
    }

    return { gajiOutflow, kasbonAdjustment };
  }

  static settleKasbonForEmployee(storeId: string, employeeId: string, deductAmount: number, sourceRefId?: string): void {
    const raw = this.safeGetItem(STORAGE_KEYS.TAGIHAN);
    let all: TagihanRecord[] = raw ? JSON.parse(raw) : [];
    let remainingToDeduct = deductAmount;

    // Filter kasbon aktif untuk pegawai ini (dari yang terlama)
    const empKasbons = all.filter(t => 
      t.storeId === storeId && 
      t.type === 'kasbon' && 
      (t.employeeId === employeeId || (!t.employeeId && t.title.toLowerCase().includes(employeeId.toLowerCase()))) &&
      t.currentBalance > 0
    ).sort((a, b) => a.date.localeCompare(b.date));

    for (const item of empKasbons) {
      if (remainingToDeduct <= 0) break;
      const deduction = Math.min(item.currentBalance, remainingToDeduct);
      item.currentBalance -= deduction;
      remainingToDeduct -= deduction;
      item.status = item.currentBalance <= 0 ? 'paid' : 'partial';
      item.updatedAt = new Date().toISOString();
      if (item.currentBalance <= 0) item.settledAt = new Date().toISOString();

      const historyItem: TagihanPaymentHistory = {
        id: `potong-gaji-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        date: getTodayString(),
        amount: deduction,
        type: 'potong_gaji',
        notes: `Dipotong otomatis saat gajian`,
        cashflowId: sourceRefId,
        createdAt: new Date().toISOString(),
      };
      item.history = [...(item.history || []), historyItem];
    }

    this.safeSetItem(STORAGE_KEYS.TAGIHAN, JSON.stringify(all));
    all.forEach(t => this.syncToCloud('tagihan', t.id, t));
    this.notifyListeners('tagihan');
  }

  // 7. Ketika perusahaan bayar dana talang (-) jumlah dana talang dan di tagihan (+) jumlah dana talang yang dibayarkan
  static payDanaTalangRecord(tagihanId: string, params: {
    date: string;
    amount: number;
    notes?: string;
    proofImageUrl?: string;
  }): { tagihan: TagihanRecord; cashflow: CashflowRecord } {
    const raw = this.safeGetItem(STORAGE_KEYS.TAGIHAN);
    let all: TagihanRecord[] = raw ? JSON.parse(raw) : [];
    const item = all.find(t => t.id === tagihanId);
    if (!item) throw new Error('Tagihan dana talang tidak ditemukan');

    const paymentId = `pay-dt-${Date.now()}`;
    // (-) jumlah dana talang keluar dari kas perusahaan (Outflow)
    const cfRecord: CashflowRecord = {
      id: `cf-${paymentId}`,
      storeId: item.storeId,
      date: params.date,
      type: 'outflow', // (-) kas keluar karena perusahaan bayar dana talang
      amount: params.amount,
      category: 'dana_talang',
      description: `Perusahaan Bayar Dana Talang - ${item.title}${params.notes ? ` (${params.notes})` : ''}`,
      proofImageUrl: params.proofImageUrl,
      createdAt: new Date().toISOString(),
    };
    this.addCashflow(cfRecord);

    // Di tagihan (+) jumlah dana talang yang dibayarkan (mengurangi saldo negatif mendekati 0)
    const newBalance = Math.min(0, item.currentBalance + params.amount);
    const historyItem: TagihanPaymentHistory = {
      id: paymentId,
      date: params.date,
      amount: params.amount,
      type: 'bayar_dana_talang',
      notes: params.notes,
      cashflowId: cfRecord.id,
      createdAt: new Date().toISOString(),
    };

    item.currentBalance = newBalance;
    item.status = newBalance >= 0 ? 'paid' : 'partial';
    item.updatedAt = new Date().toISOString();
    if (newBalance >= 0) item.settledAt = new Date().toISOString();
    item.history = [...(item.history || []), historyItem];

    this.updateTagihan(item);
    return { tagihan: item, cashflow: cfRecord };
  }

  // 8. General UTANG & PIUTANG handlers: Piutang, Kasbon Pegawai, Utang Supplier, Pinjaman
  static createUtangPiutangRecord(params: {
    storeId: string;
    date: string;
    type: 'piutang' | 'kasbon' | 'utang_supplier' | 'pinjaman' | 'dana_talang';
    title: string;
    initialAmount: number;
    contactName?: string;
    employeeId?: string;
    employeeName?: string;
    customerName?: string;
    supplierName?: string;
    lenderName?: string;
    dueDate?: string;
    notes?: string;
    proofImageUrl?: string;
    recordToCashflow?: boolean;
  }): { tagihan: TagihanRecord; cashflow?: CashflowRecord } {
    const timestamp = Date.now();
    const id = `up-${timestamp}`;
    let cfRecord: CashflowRecord | undefined;

    if (params.recordToCashflow) {
      if (params.type === 'piutang') {
        cfRecord = {
          id: `cf-${id}`,
          storeId: params.storeId,
          date: params.date,
          type: 'outflow',
          amount: params.initialAmount,
          category: 'operasional',
          description: `Pemberian Piutang - ${params.contactName || params.title}${params.notes ? ` (${params.notes})` : ''}`,
          proofImageUrl: params.proofImageUrl,
          createdAt: new Date().toISOString(),
        };
        this.addCashflow(cfRecord);
      } else if (params.type === 'kasbon') {
        cfRecord = {
          id: `cf-${id}`,
          storeId: params.storeId,
          date: params.date,
          type: 'outflow',
          amount: params.initialAmount,
          category: 'gaji_pegawai',
          paymentType: 'kasbon',
          description: `Kasbon Pegawai - ${params.employeeName || params.contactName || 'Pegawai'}${params.notes ? ` (${params.notes})` : ''}`,
          employeeId: params.employeeId,
          employeeName: params.employeeName,
          proofImageUrl: params.proofImageUrl,
          createdAt: new Date().toISOString(),
        };
        this.addCashflow(cfRecord);
      } else if (params.type === 'pinjaman' || params.type === 'dana_talang') {
        cfRecord = {
          id: `cf-${id}`,
          storeId: params.storeId,
          date: params.date,
          type: 'inflow',
          amount: params.initialAmount,
          category: 'pinjaman_diterima',
          pillar: 'pendanaan',
          description: `Penerimaan Pinjaman - ${params.contactName || params.title}${params.notes ? ` (${params.notes})` : ''}`,
          proofImageUrl: params.proofImageUrl,
          createdAt: new Date().toISOString(),
        };
        this.addCashflow(cfRecord);
      }
    }

    const tagihanRecord: TagihanRecord = {
      id: `tagihan-${id}`,
      storeId: params.storeId,
      date: params.date,
      type: params.type,
      title: params.title,
      employeeId: params.employeeId,
      employeeName: params.employeeName,
      contactName: params.contactName,
      customerName: params.customerName,
      supplierName: params.supplierName,
      lenderName: params.lenderName,
      initialAmount: params.initialAmount,
      currentBalance: params.initialAmount,
      status: 'unpaid',
      dueDate: params.dueDate,
      notes: params.notes,
      proofImageUrl: params.proofImageUrl,
      sourceRefId: cfRecord?.id,
      createdAt: new Date().toISOString(),
    };

    this.addTagihan(tagihanRecord);
    return { tagihan: tagihanRecord, cashflow: cfRecord };
  }

  static payUtangPiutangRecord(tagihanId: string, params: {
    date: string;
    amount: number;
    notes?: string;
    proofImageUrl?: string;
    recordToCashflow?: boolean;
  }): { tagihan: TagihanRecord; cashflow?: CashflowRecord } {
    const raw = this.safeGetItem(STORAGE_KEYS.TAGIHAN);
    let all: TagihanRecord[] = raw ? JSON.parse(raw) : [];
    const item = all.find(t => t.id === tagihanId);
    if (!item) throw new Error('Catatan utang / piutang tidak ditemukan');

    const paymentId = `pay-up-${Date.now()}`;
    let cfRecord: CashflowRecord | undefined;

    if (params.recordToCashflow !== false) {
      if (item.type === 'piutang') {
        cfRecord = {
          id: `cf-${paymentId}`,
          storeId: item.storeId,
          date: params.date,
          type: 'inflow',
          amount: params.amount,
          category: 'operasional',
          description: `Pelunasan Piutang - ${item.contactName || item.customerName || item.title}${params.notes ? ` (${params.notes})` : ''}`,
          proofImageUrl: params.proofImageUrl,
          createdAt: new Date().toISOString(),
        };
        this.addCashflow(cfRecord);
      } else if (item.type === 'kasbon') {
        cfRecord = {
          id: `cf-${paymentId}`,
          storeId: item.storeId,
          date: params.date,
          type: 'inflow',
          amount: params.amount,
          category: 'gaji_pegawai',
          paymentType: 'kasbon',
          description: `Pengembalian Kasbon - ${item.employeeName || item.contactName || item.title}${params.notes ? ` (${params.notes})` : ''}`,
          proofImageUrl: params.proofImageUrl,
          createdAt: new Date().toISOString(),
        };
        this.addCashflow(cfRecord);
      } else if (item.type === 'utang_supplier') {
        cfRecord = {
          id: `cf-${paymentId}`,
          storeId: item.storeId,
          date: params.date,
          type: 'outflow',
          amount: params.amount,
          category: 'modal_ball',
          description: `Pembayaran Utang Supplier - ${item.contactName || item.supplierName || item.title}${params.notes ? ` (${params.notes})` : ''}`,
          proofImageUrl: params.proofImageUrl,
          createdAt: new Date().toISOString(),
        };
        this.addCashflow(cfRecord);
      } else if (item.type === 'pinjaman' || item.type === 'dana_talang') {
        cfRecord = {
          id: `cf-${paymentId}`,
          storeId: item.storeId,
          date: params.date,
          type: 'outflow',
          amount: params.amount,
          category: 'bayar_pokok_pinjaman',
          pillar: 'pendanaan',
          description: `Pembayaran Pokok Pinjaman - ${item.contactName || item.lenderName || item.title}${params.notes ? ` (${params.notes})` : ''}`,
          proofImageUrl: params.proofImageUrl,
          createdAt: new Date().toISOString(),
        };
        this.addCashflow(cfRecord);
      }
    }

    const currentBal = Math.abs(item.currentBalance);
    const newBalance = Math.max(0, currentBal - params.amount);
    const historyItem: TagihanPaymentHistory = {
      id: paymentId,
      date: params.date,
      amount: params.amount,
      type: `bayar_${item.type}`,
      notes: params.notes,
      cashflowId: cfRecord?.id,
      createdAt: new Date().toISOString(),
    };

    item.currentBalance = item.type === 'dana_talang' ? -newBalance : newBalance;
    item.status = newBalance <= 0 ? 'paid' : 'partial';
    item.updatedAt = new Date().toISOString();
    if (newBalance <= 0) item.settledAt = new Date().toISOString();
    item.history = [...(item.history || []), historyItem];

    this.updateTagihan(item);
    return { tagihan: item, cashflow: cfRecord };
  }

  // PERSONAL FINANCE & CASHFLOW (Arus Keuangan Pribadi)
  static getPersonalBudgetAllocation(storeId: string): PersonalBudgetAllocation {
    const totalKonsumsi = this.getTotalKonsumsiPribadi(storeId);
    const raw = this.safeGetItem(`${STORAGE_KEYS.PERSONAL_BUDGET}_${storeId}`);
    let alloc: PersonalBudgetAllocation = {
      totalIncome: totalKonsumsi > 0 ? totalKonsumsi : 0,
      sehariHariPercent: 50,
      utangPercent: 20,
      tabunganPercent: 15,
      investasiTokoPercent: 15,
      updatedAt: new Date().toISOString(),
    };
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        alloc = { ...alloc, ...parsed };
      } catch (e) {
        // fallback
      }
    }
    // Jika user belum pernah mengatur totalIncome namun terdapat konsumsi pribadi di arus kas
    if ((!alloc.totalIncome || alloc.totalIncome === 0) && totalKonsumsi > 0) {
      alloc.totalIncome = totalKonsumsi;
    }
    return alloc;
  }

  static savePersonalBudgetAllocation(storeId: string, allocation: PersonalBudgetAllocation) {
    this.safeSetItem(`${STORAGE_KEYS.PERSONAL_BUDGET}_${storeId}`, JSON.stringify(allocation));
    this.syncToCloud('personal_budget', storeId, { ...allocation, storeId });
    this.notifyListeners('personal_budget');
  }

  static getPersonalExpenses(storeId: string): PersonalExpenseRecord[] {
    const raw = this.safeGetItem(STORAGE_KEYS.PERSONAL_EXPENSES);
    if (!raw) return [];
    try {
      const deletedIds = this.getDeletedRecordIds('personal_expenses');
      const all: PersonalExpenseRecord[] = JSON.parse(raw);
      return Array.isArray(all)
        ? all.filter(e => e && e.storeId === storeId && !deletedIds.has(e.id))
        : [];
    } catch {
      return [];
    }
  }

  static savePersonalExpenses(list: PersonalExpenseRecord[]) {
    const deletedIds = this.getDeletedRecordIds('personal_expenses');
    const clean = list.filter(item => item && item.id && !deletedIds.has(item.id));
    this.safeSetItem(STORAGE_KEYS.PERSONAL_EXPENSES, JSON.stringify(clean));
    clean.forEach(item => this.syncRecordToCloud('personal_expenses', item));
    this.notifyListeners('personal_expenses');
  }

  static addPersonalExpense(item: PersonalExpenseRecord) {
    this.upsertLocalRecord<PersonalExpenseRecord>('personal_expenses', item);
  }

  static updatePersonalExpense(item: PersonalExpenseRecord) {
    this.upsertLocalRecord<PersonalExpenseRecord>('personal_expenses', item);
  }

  static deletePersonalExpense(id: string) {
    this.deleteLocalAndCloudRecord('personal_expenses', id);
  }

  static calculatePersonalFinance(storeId: string, filterDateFn?: (date: string) => boolean) {
    const allocation = this.getPersonalBudgetAllocation(storeId);
    let expenses = this.getPersonalExpenses(storeId);
    if (filterDateFn) {
      expenses = expenses.filter(e => filterDateFn(e.date));
    }

    const filteredIncome = this.getTotalKonsumsiPribadi(storeId, filterDateFn);
    const totalIncome = filteredIncome > 0 ? filteredIncome : (allocation.totalIncome || 0);

    // Alokasi Saldo per Pos
    const alokasiSehariHari = Math.round((allocation.sehariHariPercent / 100) * totalIncome);
    const alokasiUtang = Math.round((allocation.utangPercent / 100) * totalIncome);
    const alokasiTabungan = Math.round((allocation.tabunganPercent / 100) * totalIncome);
    const alokasiInvestasi = Math.round((allocation.investasiTokoPercent / 100) * totalIncome);

    // Pengeluaran per Pos (ditotalkan otomatis saat ada pengeluaran di bagian cashflow & arus kas untuk pengeluaran pribadi)
    const expSehariHari = expenses
      .filter(e => e.category === 'sehari_hari')
      .reduce((acc, curr) => acc + (curr.amount || 0), 0);
    const expUtang = expenses
      .filter(e => e.category === 'utang')
      .reduce((acc, curr) => acc + (curr.amount || 0), 0);
    const expTabungan = expenses
      .filter(e => e.category === 'tabungan')
      .reduce((acc, curr) => acc + (curr.amount || 0), 0);
    const expInvestasi = expenses
      .filter(e => e.category === 'investasi_toko')
      .reduce((acc, curr) => acc + (curr.amount || 0), 0);

    const totalExpense = expSehariHari + expUtang + expTabungan + expInvestasi;

    return {
      allocation,
      totalIncome,
      totalExpense,
      totalRemaining: totalIncome - totalExpense,
      summary: {
        sehari_hari: {
          name: 'Sehari-hari',
          percent: allocation.sehariHariPercent,
          allocation: alokasiSehariHari,
          expense: expSehariHari,
          remaining: alokasiSehariHari - expSehariHari,
        },
        utang: {
          name: 'Utang / Kewajiban',
          percent: allocation.utangPercent,
          allocation: alokasiUtang,
          expense: expUtang,
          remaining: alokasiUtang - expUtang,
        },
        tabungan: {
          name: 'Tabungan Pribadi',
          percent: allocation.tabunganPercent,
          allocation: alokasiTabungan,
          expense: expTabungan,
          remaining: alokasiTabungan - expTabungan,
        },
        investasi_toko: {
          name: 'Investasi & Pengembangan Toko',
          percent: allocation.investasiTokoPercent,
          allocation: alokasiInvestasi,
          expense: expInvestasi,
          remaining: alokasiInvestasi - expInvestasi,
        },
      }
    };
  }

  // STEAM & SORTIR RECORDS
  static getSteamSortir(storeId: string): SteamSortirRecord[] {
    const raw = this.safeGetItem(STORAGE_KEYS.STEAM_SORTIR);
    if (!raw) return [];
    try {
      const deletedIds = this.getDeletedRecordIds('steam_sortir');
      const all: SteamSortirRecord[] = JSON.parse(raw);
      return Array.isArray(all)
        ? all.filter(s => s && s.storeId === storeId && !deletedIds.has(s.id))
        : [];
    } catch {
      return [];
    }
  }

  static saveSteamSortir(list: SteamSortirRecord[]) {
    const deletedIds = this.getDeletedRecordIds('steam_sortir');
    const clean = list.filter(item => item && item.id && !deletedIds.has(item.id));
    this.safeSetItem(STORAGE_KEYS.STEAM_SORTIR, JSON.stringify(clean));
    clean.forEach(item => this.syncRecordToCloud('steam_sortir', item));
    this.notifyListeners('steam_sortir');
  }

  static addSteamSortir(item: SteamSortirRecord) {
    this.upsertLocalRecord<SteamSortirRecord>('steam_sortir', item);
    this.syncSortirToBallData(item);
    if (
      item.processType === 'steam' ||
      item.processType === 'sortir' ||
      item.processType === 'sortir_dan_steam'
    ) {
      this.reconcilePendingAssistenVerifications(item.storeId, item.date);
    }
  }

  static updateSteamSortir(item: SteamSortirRecord) {
    this.upsertLocalRecord<SteamSortirRecord>('steam_sortir', item);
    this.syncSortirToBallData(item);
    if (
      item.processType === 'steam' ||
      item.processType === 'sortir' ||
      item.processType === 'sortir_dan_steam'
    ) {
      this.reconcilePendingAssistenVerifications(item.storeId, item.date);
    }
  }

  static deleteSteamSortir(id: string) {
    this.deleteLocalAndCloudRecord('steam_sortir', id);

    // Record tombstone & permanently delete any linked ball_data records from local and cloud
    this.recordDeletedRecordId('ball_data', `sortir:${id}`);
    this.recordDeletedRecordId('ball_data', `ball-${id}`);
    const rawBall = this.safeGetItem(STORAGE_KEYS.BALL_DATA);
    if (rawBall) {
      try {
        const allBalls: BallDataRecord[] = JSON.parse(rawBall);
        const linked = allBalls.filter(b => b && (b.sortirRecordId === id || b.id === `ball-${id}`));
        linked.forEach(b => {
          this.deleteBallData(b.id);
        });
      } catch {
        // ignore
      }
    }
  }

  // DAFTAR BALL (BALL QUALITY & CLASS DATA - OTOMATIS DARI SORTIR & QC)
  static getBallData(storeId: string): BallDataRecord[] {
    const raw = this.safeGetItem(STORAGE_KEYS.BALL_DATA);
    const deletedIds = this.getDeletedRecordIds('ball_data');
    let all: BallDataRecord[] = [];
    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw);
        all = Array.isArray(parsed) ? parsed : [];
      } catch {
        all = [];
      }
    } else if (!this.hasCloudSyncedOnce('ball_data')) {
      all = DEFAULT_BALL_DATA.filter(b => !deletedIds.has(b.id));
      this.safeSetItem(STORAGE_KEYS.BALL_DATA, JSON.stringify(all));
    }

    // Backfill sortir -> ball_data strictly before cloud sync completes and never resurrect tombstoned items
    if (!this.hasCloudSyncedOnce('ball_data')) {
      const sortirRecords = this.getSteamSortir(storeId);
      let hasNewSync = false;
      sortirRecords.forEach(item => {
        if (!item.ballName) return;
        const autoId = `ball-${item.id}`;
        if (deletedIds.has(autoId) || deletedIds.has(`sortir:${item.id}`)) return;
        const pcsKepala = item.pcsKepala || 0;
        const pcsBadan = item.pcsBadan || 0;
        const pcsKaki = item.pcsKaki || 0;
        const sumClass = pcsKepala + pcsBadan + pcsKaki;
        const pcsTotal = sumClass > 0 ? sumClass : (item.pcsTotal || item.totalPcsProcessed || 0);
        if (pcsTotal <= 0 && sumClass <= 0) return;

        const qualityGrade = evaluateBallQuality(pcsKepala, pcsTotal);
        const existingIdx = all.findIndex(
          b => b && b.storeId === item.storeId && (
            b.sortirRecordId === item.id ||
            (item.inventoryBallId && b.inventoryBallId === item.inventoryBallId) ||
            b.ballName.trim().toLowerCase() === item.ballName!.trim().toLowerCase()
          )
        );

        if (existingIdx === -1) {
          all.unshift({
            id: autoId,
            storeId: item.storeId,
            date: item.date,
            ballName: item.ballName.trim(),
            weightKg: item.ballWeightKg || 45,
            pcsTotal,
            pcsKepala,
            pcsBadan,
            pcsKaki,
            qualityGrade,
            inventoryBallId: item.inventoryBallId || item.ballInventoryId,
            sortirRecordId: item.id,
            notes: item.notes || '',
            recordedBy: item.recordedBy,
            createdAt: item.createdAt,
          });
          hasNewSync = true;
        }
      });

      if (hasNewSync) {
        this.safeSetItem(STORAGE_KEYS.BALL_DATA, JSON.stringify(all));
      }
    }

    return all
      .filter(b => b && b.storeId === storeId && !deletedIds.has(b.id))
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  static saveBallData(list: BallDataRecord[]) {
    const deletedIds = this.getDeletedRecordIds('ball_data');
    const clean = list.filter(item => item && item.id && !deletedIds.has(item.id));
    this.safeSetItem(STORAGE_KEYS.BALL_DATA, JSON.stringify(clean));
    clean.forEach(item => this.syncRecordToCloud('ball_data', item));
    this.notifyListeners('ball_data');
  }

  static addOrUpdateBallData(item: BallDataRecord) {
    const computedQuality = evaluateBallQuality(item.pcsKepala, item.pcsTotal);
    const updatedItem: BallDataRecord = {
      ...item,
      qualityGrade: computedQuality,
    };
    this.upsertLocalRecord<BallDataRecord>('ball_data', updatedItem);
  }

  static deleteBallData(id: string) {
    const raw = this.safeGetItem(STORAGE_KEYS.BALL_DATA);
    let target: BallDataRecord | undefined;
    try {
      const all: BallDataRecord[] = raw ? JSON.parse(raw) : [];
      target = all.find(b => b && b.id === id);
    } catch {
      target = undefined;
    }

    if (target?.sortirRecordId) {
      this.recordDeletedRecordId('ball_data', `sortir:${target.sortirRecordId}`);
      this.recordDeletedRecordId('ball_data', `ball-${target.sortirRecordId}`);
    }
    this.deleteLocalAndCloudRecord('ball_data', id);
  }

  private static syncSortirToBallData(item: SteamSortirRecord) {
    if (!item.ballName) return;
    if (this.isRecordDeleted('ball_data', `sortir:${item.id}`) || this.isRecordDeleted('ball_data', `ball-${item.id}`)) {
      return;
    }

    const raw = this.safeGetItem(STORAGE_KEYS.BALL_DATA);
    const all: BallDataRecord[] = raw ? JSON.parse(raw) : [];

    const pcsKepala = item.pcsKepala || 0;
    const pcsBadan = item.pcsBadan || 0;
    const pcsKaki = item.pcsKaki || 0;
    const sumClass = pcsKepala + pcsBadan + pcsKaki;
    const pcsTotal = sumClass > 0 ? sumClass : (item.pcsTotal || item.totalPcsProcessed || 0);
    if (pcsTotal <= 0 && sumClass <= 0) return;

    const qualityGrade = evaluateBallQuality(pcsKepala, pcsTotal);

    const existing = all.find(
      b => b && b.storeId === item.storeId && (
        b.sortirRecordId === item.id ||
        (item.inventoryBallId && b.inventoryBallId === item.inventoryBallId) ||
        b.ballName.trim().toLowerCase() === item.ballName!.trim().toLowerCase()
      )
    );

    const resolvedId = existing ? existing.id : `ball-${item.id}`;
    if (this.isRecordDeleted('ball_data', resolvedId)) return;

    const ballRecord: BallDataRecord = {
      id: resolvedId,
      storeId: item.storeId,
      date: item.date,
      ballName: item.ballName.trim(),
      weightKg: item.ballWeightKg || existing?.weightKg || 45,
      pcsTotal,
      pcsKepala,
      pcsBadan,
      pcsKaki,
      qualityGrade,
      inventoryBallId: item.inventoryBallId || item.ballInventoryId || existing?.inventoryBallId,
      sortirRecordId: item.id,
      notes: item.notes || existing?.notes || '',
      ...(item.customFields || existing?.customFields
        ? { customFields: item.customFields || existing?.customFields }
        : {}),
      recordedBy: item.recordedBy,
      createdAt: existing?.createdAt || item.createdAt,
    };

    this.upsertLocalRecord<BallDataRecord>('ball_data', ballRecord);
  }

  // CALCULATIONS & BALANCES
  static calculateStock(storeId: string): { 
    totalPcsIn: number; 
    totalPcsReject: number;
    totalPcsLayakJual: number;
    totalPcsSold: number; 
    remainingStock: number;
  } {
    const inventory = this.getInventory(storeId);
    const steamSortir = this.getSteamSortir(storeId);
    const sales = this.getSales(storeId);

    // Total pcs awal yang dibeli / masuk dari ball inventory
    const totalPcsAwal = inventory.reduce((acc, curr) => acc + (curr.pcsCount || 0), 0);
    
    // Total pcs reject dari seluruh riwayat pengerjaan sortir & steam
    const totalPcsReject = steamSortir.reduce((acc, curr) => acc + (curr.pcsReject || 0), 0);
    
    // Stok masuk tersedia murni dari barang yang LAYAK JUAL (reject tidak dianggap/diabaikan)
    const totalPcsLayakJual = Math.max(0, totalPcsAwal - totalPcsReject);
    
    // Total pcs yang telah terjual
    const totalPcsSold = sales.reduce((acc, curr) => acc + (curr.pcsSold || 0), 0);

    return {
      totalPcsIn: totalPcsLayakJual, // Stok masuk efektif layak jual
      totalPcsReject,
      totalPcsLayakJual,
      totalPcsSold,
      remainingStock: totalPcsLayakJual - totalPcsSold,
    };
  }

  static calculateHPP(storeId: string, filterDateFn?: (date: string) => boolean): {
    totalModalBeli: number;
    totalOngkir: number;
    totalBiayaSteam: number;
    totalBiayaSortir: number;
    totalBiayaSortirKehadiran: number;
    totalBiayaSteamKehadiran: number;
    totalInsentifSortir: number;
    totalInsentifSteam: number;
    totalBiayaModalDanJasa: number;
    totalPcs: number;
    weightedAverageHpp: number;
  } {
    let inventory = this.getInventory(storeId);
    let steamSortirLogs = this.getSteamSortir(storeId);
    let attendance = this.getAttendance(storeId);
    const employees = this.getEmployees(storeId);

    if (filterDateFn) {
      inventory = inventory.filter(i => filterDateFn(i.date));
      steamSortirLogs = steamSortirLogs.filter(s => filterDateFn(s.date));
      attendance = attendance.filter(a => filterDateFn(a.date));
    }

    const totalModalBeli = inventory.reduce((acc, i) => acc + (i.modalPrice || 0), 0);
    const totalOngkir = inventory.reduce((acc, i) => acc + (i.shippingCost || 0), 0);
    
    const inventorySteamCost = inventory.reduce((acc, i) => acc + (i.steamCost || 0), 0);
    const inventorySortirCost = inventory.reduce((acc, i) => acc + (i.sortirCost || 0), 0);
    
    const logsSteamCost = steamSortirLogs
      .filter(l => l.processType === 'steam' || l.processType === 'sortir_dan_steam')
      .reduce((acc, l) => acc + (l.totalCost || 0), 0);
    const logsSortirCost = steamSortirLogs
      .filter(l => l.processType === 'sortir' || l.processType === 'sortir_dan_steam' || l.processType === 'bongkar_ball')
      .reduce((acc, l) => acc + (l.totalCost || 0), 0);

    // Hitung biaya kehadiran pekerja role sortir, steam & bongkar ball sebagai penambah HPP Final
    let totalBiayaSortirKehadiran = 0;
    let totalBiayaSteamKehadiran = 0;

    attendance.forEach(att => {
      const emp = employees.find(e => e.id === att.employeeId || e.name?.toLowerCase() === att.employeeName?.toLowerCase());
      if (!emp) return;

      const comp = this.resolveAttendanceCompensation(storeId, att, emp);
      const shiftCost = comp.shiftCost;

      const attRoleStr = (att.role || '').toLowerCase();
      const rolesExec = (att.rolesExecuted || []).map(r => r.toLowerCase());

      const isSortir = attRoleStr.includes('sortir') || 
                       attRoleStr.includes('bongkar_ball') ||
                       rolesExec.includes('sortir') || 
                       rolesExec.includes('bongkar_ball') ||
                       (emp.roles.length === 1 && (emp.roles[0] === 'sortir' || emp.roles[0] === 'bongkar_ball')) ||
                       (!att.role && (emp.roles.includes('sortir') || emp.roles.includes('bongkar_ball')));

      const isSteam = attRoleStr.includes('steam') || 
                      rolesExec.includes('steam') || 
                      (emp.roles.length === 1 && emp.roles[0] === 'steam') ||
                      (!att.role && emp.roles.includes('steam'));

      if (isSortir && isSteam) {
        totalBiayaSortirKehadiran += Math.round(shiftCost / 2);
        totalBiayaSteamKehadiran += Math.round(shiftCost / 2);
      } else if (isSortir) {
        totalBiayaSortirKehadiran += shiftCost;
      } else if (isSteam) {
        totalBiayaSteamKehadiran += shiftCost;
      }
    });

    // Hitung biaya Insentif tim sortir, steam & bongkar ball sebagai komponen penambah HPP Final (HANYA DARI BARANG LAYAK JUAL)
    let totalInsentifSortir = 0;
    let totalInsentifSteam = 0;

    const storeRoleConfigs = this.getRoleConfigs(storeId);
    employees.forEach(emp => {
      const empNameLower = (emp.name || '').trim().toLowerCase();
      const empAttendance = attendance.filter(
        a => a.employeeId === emp.id || (empNameLower.length > 0 && a.employeeName?.trim().toLowerCase() === empNameLower)
      );
      const hasSortirAttendance = empAttendance.some(
        a => (a.role || '').toLowerCase().includes('sortir') || Boolean(a.rolesExecuted?.includes('sortir'))
      );
      const hasSortirLog = steamSortirLogs.some(log => {
        const isMatchRole = log.processType === 'sortir' || log.processType === 'sortir_dan_steam';
        const isMatchEmp =
          log.employeeIds?.includes(emp.id) ||
          (empNameLower.length > 0 && log.employeeNames?.some(en => en.trim().toLowerCase() === empNameLower));
        return isMatchRole && isMatchEmp;
      });

      if (emp.roles.includes('sortir') || hasSortirAttendance || hasSortirLog) {
        const config = emp.incentiveConfigs?.sortir || storeRoleConfigs.sortir?.incentiveConfig;
        const sortirRes = calculateSortirWorkerIncentive(emp, config, steamSortirLogs, empAttendance);
        totalInsentifSortir += sortirRes.totalAmount;
      }

      const bongkarWorkerLogs = steamSortirLogs.filter(log => {
        const isMatchRole = log.processType === 'bongkar_ball';
        const isMatchEmp =
          log.employeeIds?.includes(emp.id) ||
          (empNameLower.length > 0 && log.employeeNames?.some(en => en.trim().toLowerCase() === empNameLower));
        return isMatchRole && isMatchEmp;
      });

      if (emp.roles.includes('bongkar_ball') || bongkarWorkerLogs.length > 0) {
        const config = emp.incentiveConfigs?.bongkar_ball || storeRoleConfigs.bongkar_ball?.incentiveConfig;
        if (config && config.type !== 'none') {
          if (config.type === 'per_bongkar_ball_input' || config.type === 'per_ball_pcs') {
            totalInsentifSortir += bongkarWorkerLogs.length * (config.rate || 0);
          } else if (config.type === 'fixed_amount') {
            totalInsentifSortir += (config.rate || 0);
          }
        }
      }

      if (emp.roles.includes('steam')) {
        const config = emp.incentiveConfigs?.steam;
        if (config && config.type !== 'none') {
          const workerLogs = steamSortirLogs.filter(log => {
            const isMatchRole = log.processType === 'steam' || log.processType === 'sortir_dan_steam';
            const isMatchEmp = log.employeeIds?.includes(emp.id) || 
              log.employeeNames?.some(en => en.toLowerCase().includes(emp.name.toLowerCase()));
            return isMatchRole && isMatchEmp;
          });
          // Hanya hitung pcs yang layak jual (reject tidak dihitung)
          const totalPcsWorked = workerLogs.reduce((acc, l) => {
            const pcsLayak = l.pcsLayakJual !== undefined ? l.pcsLayakJual : Math.max(0, (l.pcsTotal || 0) - (l.pcsReject || 0));
            return acc + pcsLayak;
          }, 0);

          if (config.type === 'per_ball_pcs') {
            totalInsentifSteam += totalPcsWorked * (config.rate || 0);
          } else if (config.type === 'fixed_amount') {
            totalInsentifSteam += (config.rate || 0);
          }
        }
      }
    });

    const totalBiayaSteam = inventorySteamCost + logsSteamCost + totalBiayaSteamKehadiran + totalInsentifSteam;
    const totalBiayaSortir = inventorySortirCost + logsSortirCost + totalBiayaSortirKehadiran + totalInsentifSortir;

    const totalBiayaModalDanJasa = totalModalBeli + totalOngkir + totalBiayaSteam + totalBiayaSortir;
    
    // Total pcs efektif yang layak jual (jika ada reject, dibagi atas barang layak jual yang bisa menghasilkan omzet)
    const totalPcsAwal = inventory.reduce((acc, i) => acc + (i.pcsCount || 0), 0);
    const totalReject = steamSortirLogs.reduce((acc, s) => acc + (s.pcsReject || 0), 0);
    const totalPcsLayak = Math.max(0, totalPcsAwal - totalReject);
    const effectivePcs = totalPcsLayak > 0 ? totalPcsLayak : totalPcsAwal;

    const weightedAverageHpp = effectivePcs > 0 ? Math.round(totalBiayaModalDanJasa / effectivePcs) : 0;

    return {
      totalModalBeli,
      totalOngkir,
      totalBiayaSteam,
      totalBiayaSortir,
      totalBiayaSortirKehadiran,
      totalBiayaSteamKehadiran,
      totalInsentifSortir,
      totalInsentifSteam,
      totalBiayaModalDanJasa,
      totalPcs: effectivePcs,
      weightedAverageHpp,
    };
  }

  static calculateStorePayroll(storeId: string, filterDateFn?: (date: string) => boolean) {
    const employees = this.getEmployees(storeId);
    const fullAttendance = this.getAttendance(storeId);
    const fullSales = this.getSales(storeId);
    let attendance = fullAttendance;
    let sales = fullSales;
    const fullSteamSortirLogs = this.getSteamSortir(storeId);
    let steamSortirLogs = fullSteamSortirLogs;

    const invalidAttIdSet = getInvalidAttendanceIdsForSalary({
      attendance: fullAttendance,
      sales: fullSales,
      employees,
    });
    const unverifiedSets = getUnverifiedAttendanceIdsForSalary({
      attendance: fullAttendance,
      steamSortirLogs: fullSteamSortirLogs,
      employees,
    });

    if (filterDateFn) {
      attendance = attendance.filter(a => filterDateFn(a.date));
      sales = sales.filter(s => filterDateFn(s.date));
      steamSortirLogs = steamSortirLogs.filter(s => filterDateFn(s.date));
    }

    const validAttendance = attendance.filter(
      a => !invalidAttIdSet.has(a.id) && !unverifiedSets.excludedIds.has(a.id)
    );

    const totalStoreOmzet = sales.reduce((acc, s) => acc + (s.omzet || 0), 0);
    const totalStorePackages = sales.reduce((acc, s) => acc + (s.packagesSold || 0), 0);
    const totalStorePcs = sales.reduce((acc, s) => acc + (s.pcsSold || 0), 0);

    const incentiveResultMap = evaluateStoreIncentivesForPeriod(
      employees,
      validAttendance,
      sales,
      steamSortirLogs,
      {
        requireActivityForFixedAndStoreBonus: false,
        roleConfigs: this.getRoleConfigs(storeId),
      }
    );

    // Initial pass for employee base salary, incentives, and multi-role bonus
    const employeeDrafts = employees.map(emp => {
      const empAttendance = validAttendance.filter(a => a.employeeId === emp.id || a.employeeName?.toLowerCase() === emp.name.toLowerCase());
      
      let operationalBaseSalary = 0;
      let hppLaborSalary = 0;
      let hoursWorked = 0;
      let daysPresent = 0;

      empAttendance.forEach(att => {
        const comp = this.resolveAttendanceCompensation(storeId, att, emp);
        const isHourly = comp.salaryType === 'hourly';
        const shiftCost = comp.shiftCost;

        if (isHourly) {
          hoursWorked += (att.hoursWorked || 0);
        } else {
          daysPresent += 1;
        }

        const attRoleStr = (att.role || '').toLowerCase();
        const rolesExec = (att.rolesExecuted || []).map(r => r.toLowerCase());
        const isSortirOrSteam = attRoleStr.includes('sortir') || 
                                attRoleStr.includes('steam') || 
                                attRoleStr.includes('bongkar_ball') ||
                                rolesExec.includes('sortir') || 
                                rolesExec.includes('steam') ||
                                rolesExec.includes('bongkar_ball') ||
                                (!att.role && emp.roles.every(r => r === 'sortir' || r === 'steam' || r === 'bongkar_ball'));

        if (isSortirOrSteam) {
          hppLaborSalary += shiftCost;
        } else {
          operationalBaseSalary += shiftCost;
        }
      });

      const incRes = incentiveResultMap.get(emp.id);

      return {
        employee: emp,
        operationalBaseSalary,
        hppLaborSalary,
        baseSalary: operationalBaseSalary,
        hoursWorked,
        daysPresent,
        incentiveBreakdowns: incRes ? [...incRes.incentiveBreakdowns] : [],
        totalIncentives: incRes?.totalIncentives || 0,
        operationalIncentives: incRes?.operationalIncentives || 0,
        hppSortirSteamIncentives: incRes?.hppSortirSteamIncentives || 0,
        multiRoleBonus: incRes?.multiRoleBonus || 0,
        multiRoleBonusDesc: incRes?.multiRoleBonusDesc || '',
        transferredOutToTrainer: Boolean(incRes?.transferredOutToTrainer),
        primaryTrainerEmployeeIds: incRes?.primaryTrainerEmployeeIds || [],
      };
    });

    // Calculate Store Net Profit before monthly bonus for 'percentage_laba_bersih' evaluation
    const subtotalOperBaseSalary = employeeDrafts.reduce((acc, e) => acc + e.operationalBaseSalary, 0);
    const subtotalOperIncentives = employeeDrafts.reduce((acc, e) => acc + e.operationalIncentives, 0);
    const subtotalMultiRoleBonus = employeeDrafts.reduce((acc, e) => acc + e.multiRoleBonus, 0);

    const hppData = this.calculateHPP(storeId, filterDateFn);
    const avgHpp = hppData.weightedAverageHpp > 0 ? hppData.weightedAverageHpp : 20000;
    const modalTerjual = totalStorePcs * avgHpp;
    const store = this.getStoreById(storeId);
    
    // Per-channel dynamic admin and service fees calculation
    const { totalAdminFee, totalServiceFee } = this.calculateSalesAdminFees(storeId, sales);
    const totalAds = sales.reduce((acc, s) => acc + (s.adsUsed || 0), 0);
    const totalCoin = sales.reduce((acc, s) => acc + (s.coinUsed || 0), 0);
    const allReturns = this.getReturns(storeId).filter(r => !filterDateFn || filterDateFn(r.date));
    const returnAmount = store?.settings?.returnMechanism === 'estimate' 
      ? Math.round(((store?.settings?.estimateReturnPercentage ?? 3) / 100) * totalStoreOmzet)
      : allReturns.reduce((acc, r) => acc + (r.totalAmount || 0), 0);
    const labaKotor = totalStoreOmzet - modalTerjual - totalAdminFee - totalServiceFee - totalAds - totalCoin - returnAmount;
    const allCashflows = this.getCashflow(storeId).filter(c => !filterDateFn || filterDateFn(c.date));
    const pengeluaranKas = allCashflows.filter(c => c.type === 'outflow').reduce((acc, c) => acc + c.amount, 0);
    const estimatedStoreNetProfit = Math.max(0, labaKotor - pengeluaranKas - (subtotalOperBaseSalary + subtotalOperIncentives + subtotalMultiRoleBonus));

    // Calculate Monthly Omzet Bonus (if training account has trainer, redirect bonus to trainer)
    const transferredMonthlyBonusByTrainer = new Map<string, { amount: number; descs: string[] }>();
    const rawMonthlyBonuses = new Map<string, { amount: number; desc: string }>();

    employeeDrafts.forEach(draft => {
      const emp = draft.employee;
      if (!emp.monthlyOmzetBonusRule?.active) return;
      const rule = emp.monthlyOmzetBonusRule;
      if (totalStoreOmzet < (rule.targetOmzet || 0)) return;

      let monthlyOmzetBonus = 0;
      let monthlyOmzetBonusDesc = '';
      if (rule.bonusType === 'percentage') {
        monthlyOmzetBonus = Math.round(((rule.bonusValue || 0) / 100) * totalStoreOmzet);
        monthlyOmzetBonusDesc = `Bonus Target Omzet Toko (${rule.bonusValue}% dari Omzet Rp ${totalStoreOmzet.toLocaleString('id-ID')})`;
      } else if (rule.bonusType === 'percentage_laba_bersih') {
        monthlyOmzetBonus = Math.round(((rule.bonusValue || 0) / 100) * estimatedStoreNetProfit);
        monthlyOmzetBonusDesc = `Bonus Target Omzet (${rule.bonusValue}% dari Laba Bersih Toko Rp ${estimatedStoreNetProfit.toLocaleString('id-ID')})`;
      } else {
        monthlyOmzetBonus = rule.bonusValue || 0;
        monthlyOmzetBonusDesc = `Bonus Target Omzet Bulanan (Tembus Target)`;
      }

      if (monthlyOmzetBonus <= 0) return;

      if (draft.transferredOutToTrainer) {
        const targetTrainerIds = draft.primaryTrainerEmployeeIds;
        if (targetTrainerIds.length > 0) {
          const share = Math.round(monthlyOmzetBonus / targetTrainerIds.length);
          targetTrainerIds.forEach(tid => {
            const cur = transferredMonthlyBonusByTrainer.get(tid) || { amount: 0, descs: [] };
            cur.amount += share;
            cur.descs.push(`🎓 Trainer via ${emp.name}: ${monthlyOmzetBonusDesc}`);
            transferredMonthlyBonusByTrainer.set(tid, cur);
          });
        }
      } else {
        rawMonthlyBonuses.set(emp.id, { amount: monthlyOmzetBonus, desc: monthlyOmzetBonusDesc });
      }
    });

    const employeeSalaries = employeeDrafts.map(draft => {
      const emp = draft.employee;
      const ownBonus = rawMonthlyBonuses.get(emp.id);
      const trainerBonus = transferredMonthlyBonusByTrainer.get(emp.id);

      const monthlyOmzetBonus = (ownBonus?.amount || 0) + (trainerBonus?.amount || 0);
      const descParts = [ownBonus?.desc, ...(trainerBonus?.descs || [])].filter(Boolean);
      const monthlyOmzetBonusDesc = descParts.join(' • ');

      // Total take home pay includes full earnings: base + hpp labor + all incentives + bonuses
      const totalTakeHomePay = draft.operationalBaseSalary + draft.hppLaborSalary + draft.totalIncentives + draft.multiRoleBonus + monthlyOmzetBonus;

      return {
        employee: emp,
        operationalBaseSalary: draft.operationalBaseSalary,
        hppLaborSalary: draft.hppLaborSalary,
        baseSalary: draft.operationalBaseSalary, // Beban gaji operasional toko (Sortir/Steam masuk HPP Final)
        hoursWorked: draft.hoursWorked,
        daysPresent: draft.daysPresent,
        incentiveBreakdowns: draft.incentiveBreakdowns,
        totalIncentives: draft.totalIncentives,
        operationalIncentives: draft.operationalIncentives,
        hppSortirSteamIncentives: draft.hppSortirSteamIncentives,
        multiRoleBonus: draft.multiRoleBonus,
        multiRoleBonusDesc: draft.multiRoleBonusDesc,
        monthlyOmzetBonus,
        monthlyOmzetBonusDesc,
        totalTakeHomePay,
      };
    });

    const totalBaseSalary = employeeSalaries.reduce((acc, e) => acc + e.operationalBaseSalary, 0);
    const totalHppLaborSalary = employeeSalaries.reduce((acc, e) => acc + e.hppLaborSalary, 0);
    const totalOperationalIncentives = employeeSalaries.reduce((acc, e) => acc + e.operationalIncentives, 0);
    const totalSortirSteamIncentives = employeeSalaries.reduce((acc, e) => acc + e.hppSortirSteamIncentives, 0);
    const totalIncentives = employeeSalaries.reduce((acc, e) => acc + e.totalIncentives, 0);
    const totalMultiRoleBonus = employeeSalaries.reduce((acc, e) => acc + e.multiRoleBonus, 0);
    const totalMonthlyBonus = employeeSalaries.reduce((acc, e) => acc + e.monthlyOmzetBonus, 0);
    
    // Total Beban Gaji Operasional Toko (tanpa upah & insentif sortir/steam karena sudah masuk modal HPP barang)
    const totalOperationalSalary = totalBaseSalary + totalOperationalIncentives + totalMultiRoleBonus + totalMonthlyBonus;
    const totalPayroll = totalOperationalSalary; // Digunakan di Laba Bersih
    const totalAllEmployeePayout = totalOperationalSalary + totalHppLaborSalary + totalSortirSteamIncentives; // Total dana keluar untuk gaji

    return {
      employeeSalaries,
      totalBaseSalary,
      totalHppLaborSalary,
      totalOperationalIncentives,
      totalSortirSteamIncentives,
      totalIncentives,
      totalMultiRoleBonus,
      totalMonthlyBonus,
      totalOperationalSalary,
      totalPayroll,
      totalAllEmployeePayout,
    };
  }

  /**
   * Helper to retrieve salary payment records and remaining unpaid balance for an employee
   */
  static getEmployeeSalaryPaymentSummary(
    storeId: string, 
    employeeId: string, 
    totalGrandSalary: number,
    filterDateFn?: (date: string) => boolean
  ): {
    totalPaid: number;
    totalGajiPaid: number;
    totalKasbon: number;
    hasKasbon: boolean;
    remainingUnpaid: number;
    status: 'paid' | 'partial' | 'unpaid' | 'kasbon_exceeded';
    payments: CashflowRecord[];
    paymentRecords: CashflowRecord[];
  } {
    let cashflows = this.getCashflow(storeId);
    if (filterDateFn) {
      cashflows = cashflows.filter(c => filterDateFn(c.date));
    }

    const paymentRecords = cashflows.filter(c => 
      c.type === 'outflow' && 
      (c.category === 'gaji' || c.category === 'gaji_pegawai' || c.category === 'kasbon') &&
      (c.employeeId === employeeId || (!c.employeeId && c.description?.toLowerCase().includes(employeeId.toLowerCase())))
    );

    const isKasbonRecord = (c: CashflowRecord) => 
      c.paymentType === 'kasbon' || 
      (c.description && c.description.toLowerCase().includes('kasbon'));

    const totalKasbon = paymentRecords
      .filter(c => isKasbonRecord(c))
      .reduce((acc, c) => acc + (c.amount || 0), 0);

    const totalGajiPaid = paymentRecords
      .filter(c => !isKasbonRecord(c))
      .reduce((acc, c) => acc + (c.amount || 0), 0);

    const totalPaid = totalGajiPaid + totalKasbon;
    // Sisa belum dibayar / sisa gaji bersih: jika kasbon/pembayaran melebihi hak gaji, nilai menjadi minus
    const remainingUnpaid = totalGrandSalary - totalPaid;
    const hasKasbon = totalKasbon > 0;

    let status: 'paid' | 'partial' | 'unpaid' | 'kasbon_exceeded' = 'unpaid';
    if (remainingUnpaid < 0) {
      status = 'kasbon_exceeded';
    } else if (remainingUnpaid === 0 && (totalGrandSalary > 0 || totalPaid > 0)) {
      status = 'paid';
    } else if (totalPaid > 0) {
      status = 'partial';
    } else {
      status = 'unpaid';
    }

    return {
      totalPaid,
      totalGajiPaid,
      totalKasbon,
      hasKasbon,
      remainingUnpaid,
      status,
      payments: paymentRecords,
      paymentRecords,
    };
  }

  /**
   * Perhitungan Sisa Balik Modal (Return on Investment / Break Even Point Toko)
   * Sesuai ketentuan:
   * 1. Net Profit = Uang Kas - Biaya Operasional
   * 2. Balik Modal = Uang Kas - Modal Masuk / Suntikan
   */
  static calculateReturnOnInvestment(storeId: string, filterFn?: (date: string) => boolean): {
    totalModalInvestasi: number;
    modalSumber: 'pengaturan' | 'stok_ball' | 'suntikan_kas';
    totalUangKas: number;
    totalBiayaOperasional: number;
    totalOmzetKotor: number;
    totalNetProfit: number;
    sisaBalikModal: number;
    surplusProfit: number;
    progressPercentage: number;
    isBreakEven: boolean;
    totalPcsTerjual: number;
    totalPaketTerjual: number;
    averageHpp: number;
  } {
    const store = this.getStoreById(storeId);
    const inventory = this.getInventory(storeId);
    const sales = this.getSales(storeId);
    const returns = this.getReturns(storeId);
    const cashflows = this.getCashflow(storeId);

    const activeCashflows = filterFn ? cashflows.filter(c => filterFn(c.date)) : cashflows;
    const activeSales = filterFn ? sales.filter(s => filterFn(s.date)) : sales;

    // 1. Total Modal Masuk / Suntikan
    const modalSuntikanCashflow = activeCashflows
      .filter(c => c.type === 'inflow' && (c.category === 'modal_awal' || c.category === 'suntikan_modal' || c.pillar === 'pendanaan'))
      .reduce((acc, c) => acc + (c.amount || 0), 0);

    const allModalSuntikanCashflow = cashflows
      .filter(c => c.type === 'inflow' && (c.category === 'modal_awal' || c.category === 'suntikan_modal' || c.pillar === 'pendanaan'))
      .reduce((acc, c) => acc + (c.amount || 0), 0);

    const totalModalDariStok = inventory.reduce((acc, i) => {
      return acc + (i.modalPrice || 0) + (i.shippingCost || 0) + (i.steamCost || 0) + (i.sortirCost || 0);
    }, 0);

    const manualCapital = store?.settings?.initialCapitalInvested;
    const hasManualCapital = typeof manualCapital === 'number' && manualCapital > 0;

    let totalModalInvestasi = 0;
    let modalSumber: 'pengaturan' | 'stok_ball' | 'suntikan_kas' = 'stok_ball';

    if (modalSuntikanCashflow > 0) {
      totalModalInvestasi = modalSuntikanCashflow;
      modalSumber = 'suntikan_kas';
    } else if (allModalSuntikanCashflow > 0) {
      totalModalInvestasi = allModalSuntikanCashflow;
      modalSumber = 'suntikan_kas';
    } else if (hasManualCapital) {
      totalModalInvestasi = manualCapital;
      modalSumber = 'pengaturan';
    } else {
      totalModalInvestasi = totalModalDariStok;
      modalSumber = 'stok_ball';
    }

    // 2. Akumulasi Penjualan & Uang Kas
    const totalOmzetKotor = activeSales.reduce((acc, s) => acc + (s.omzet || 0), 0);
    const totalPcsTerjual = activeSales.reduce((acc, s) => acc + (s.pcsSold || 0), 0);
    const totalPaketTerjual = activeSales.reduce((acc, s) => acc + (s.packagesSold || 0), 0);

    const hppData = this.calculateHPP(storeId, filterFn);
    const averageHpp = hppData.weightedAverageHpp > 0 ? hppData.weightedAverageHpp : 20000;

    // Saldo Kas (Uang Kas riil toko dari Ringkasan Cashflow: Kas Masuk - Kas Keluar)
    const totalKasMasuk = activeCashflows
      .filter(c => c.type === 'inflow')
      .reduce((acc, c) => acc + (c.amount || 0), 0);
    const totalKasKeluar = activeCashflows
      .filter(c => c.type === 'outflow')
      .reduce((acc, c) => acc + (c.amount || 0), 0);
    const saldoKas = totalKasMasuk - totalKasKeluar;

    // Jika user mencatat cashflow, gunakan Saldo Kas riil (Kas Masuk - Kas Keluar)
    // Jika belum ada transaksi cashflow sama sekali, gunakan omzet penjualan sebagai fallback
    const totalUangKas = activeCashflows.length > 0 ? saldoKas : totalOmzetKotor;

    // 3. Biaya Operasional Kas (seluruh pengeluaran operasional toko)
    const totalBiayaOperasional = activeCashflows
      .filter(c => c.type === 'outflow' && c.category !== 'konsumsi_pribadi' && c.category !== 'prive')
      .reduce((acc, c) => acc + (c.amount || 0), 0);

    // 4. Net Profit = Uang Kas - Biaya Operasional
    const totalNetProfit = totalUangKas - totalBiayaOperasional;

    // 5. Balik Modal = Uang Kas - Modal Masuk/Suntikan
    const sisaBalikModal = Math.max(0, totalModalInvestasi - totalUangKas);
    const surplusProfit = Math.max(0, totalUangKas - totalModalInvestasi);
    const progressPercentage = totalModalInvestasi > 0 
      ? Math.min(100, Math.max(0, Math.round((totalUangKas / totalModalInvestasi) * 100)))
      : (totalUangKas >= 0 ? 100 : 0);
    const isBreakEven = totalModalInvestasi > 0 ? totalUangKas >= totalModalInvestasi : true;

    return {
      totalModalInvestasi,
      modalSumber,
      totalUangKas,
      totalBiayaOperasional,
      totalOmzetKotor,
      totalNetProfit,
      sisaBalikModal,
      surplusProfit,
      progressPercentage,
      isBreakEven,
      totalPcsTerjual,
      totalPaketTerjual,
      averageHpp,
    };
  }

  /**
   * Validation helpers for duplicate usernames and store names
   */
  static isUsernameTaken(username: string, excludeEmployeeId?: string, excludeStoreId?: string): boolean {
    const cleanUsername = username.trim().toLowerCase().replace(/\s+/g, '');
    if (!cleanUsername) return false;

    // Check across all stores' owner usernames
    const stores = this.getStores();
    const isOwnerTaken = stores.some(s => {
      const ownerClean = s.ownerUsername.trim().toLowerCase().replace(/\s+/g, '');
      if (ownerClean !== cleanUsername) return false;
      // If we are editing a store owner account, allow retaining their own username
      if (excludeStoreId && s.id === excludeStoreId && !excludeEmployeeId) {
        return false;
      }
      return true;
    });
    if (isOwnerTaken) return true;

    // Check across all employees in all stores
    const allEmployees = this.getAllEmployeesRaw();
    const isEmpTaken = allEmployees.some(e => 
      e.id !== excludeEmployeeId && 
      e.username.trim().toLowerCase().replace(/\s+/g, '') === cleanUsername
    );

    return isEmpTaken;
  }

  /**
   * Asynchronous validation helper that also checks Firestore directly
   * to guarantee no cross-device duplicate username registrations can happen.
   */
  static async checkUsernameAvailabilityAsync(
    username: string, 
    excludeEmployeeId?: string, 
    excludeStoreId?: string
  ): Promise<{ isTaken: boolean; reason?: string }> {
    const cleanUsername = username.trim().toLowerCase().replace(/\s+/g, '');
    if (!cleanUsername) {
      return { isTaken: false };
    }

    // 1. Check local cache
    if (this.isUsernameTaken(cleanUsername, excludeEmployeeId, excludeStoreId)) {
      return { 
        isTaken: true, 
        reason: `Username "${cleanUsername}" sudah digunakan di sistem.` 
      };
    }

    // 2. Query Firestore live collections to detect freshly created usernames on other devices
    if (db) {
      try {
        // Query employees collection
        const empQuery = query(collection(db, 'employees'), where('username', '==', cleanUsername));
        const empSnap = await getDocs(empQuery);
        const hasOtherEmp = empSnap.docs.some(d => d.id !== excludeEmployeeId);
        if (hasOtherEmp) {
          return { 
            isTaken: true, 
            reason: `Username "${cleanUsername}" sudah terdaftar pada akun pegawai lain di Cloud.` 
          };
        }

        // Query stores collection
        const storeQuery = query(collection(db, 'stores'), where('ownerUsername', '==', cleanUsername));
        const storeSnap = await getDocs(storeQuery);
        const hasOtherOwner = storeSnap.docs.some(d => {
          if (excludeStoreId && d.id === excludeStoreId && !excludeEmployeeId) {
            return false;
          }
          return true;
        });
        if (hasOtherOwner) {
          return { 
            isTaken: true, 
            reason: `Username "${cleanUsername}" sudah digunakan sebagai akun Owner Toko di Cloud.` 
          };
        }
      } catch (err) {
        console.warn('Live cloud username availability check notice:', err);
      }
    }

    return { isTaken: false };
  }

  static isStoreNameTaken(storeName: string, excludeStoreId?: string): boolean {
    const cleanName = storeName.trim().toLowerCase();
    if (!cleanName) return false;

    const stores = this.getStores();
    return stores.some(s => 
      s.id !== excludeStoreId && 
      s.storeName.trim().toLowerCase() === cleanName
    );
  }

  static calculateAdsAndCoins(storeId: string): {
    totalAdsTopup: number;
    totalCoinTopup: number;
    totalAdsUsed: number;
    totalCoinUsed: number;
    remainingAds: number;
    remainingCoin: number;
  } {
    const deposits = this.getAdsCoins(storeId);
    const sales = this.getSales(storeId);

    const totalAdsTopup = deposits.reduce((acc, curr) => acc + (curr.adsAmount || 0), 0);
    const totalCoinTopup = deposits.reduce((acc, curr) => acc + (curr.coinAmount || 0), 0);

    const totalAdsUsed = sales.reduce((acc, curr) => acc + (curr.adsUsed || 0), 0);
    const totalCoinUsed = sales.reduce((acc, curr) => acc + (curr.coinUsed || 0), 0);

    return {
      totalAdsTopup,
      totalCoinTopup,
      totalAdsUsed,
      totalCoinUsed,
      remainingAds: totalAdsTopup - totalAdsUsed,
      remainingCoin: totalCoinTopup - totalCoinUsed,
    };
  }

  // ==========================================
  // REAL-TIME OPTIMIZED LIVE CHAT TIM TOKO
  // ==========================================
  private static getDeletedChatIds(storeId: string): Set<string> {
    try {
      const raw = this.safeGetItem(`${STORAGE_KEYS.DELETED_CHAT_PREFIX}${storeId}`);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? new Set(parsed) : new Set();
    } catch {
      return new Set();
    }
  }

  private static recordDeletedChatIds(storeId: string, ids: string[]): void {
    if (!storeId || ids.length === 0) return;
    try {
      const set = this.getDeletedChatIds(storeId);
      ids.forEach(id => {
        if (id) set.add(id);
      });
      this.safeSetItem(`${STORAGE_KEYS.DELETED_CHAT_PREFIX}${storeId}`, JSON.stringify(Array.from(set)));
    } catch {}
  }

  static getChatMessages(storeId: string): ChatMessage[] {
    const deletedIds = this.getDeletedChatIds(storeId);
    try {
      const data = this.safeGetItem(`${STORAGE_KEYS.CHAT_MESSAGES}_${storeId}`);
      if (data) {
        const parsed: ChatMessage[] = JSON.parse(data);
        if (Array.isArray(parsed)) {
          return parsed.filter(m => m && !deletedIds.has(m.id));
        }
      }
    } catch {}

    // Initial default greeting only if not previously deleted
    if (deletedIds.has('msg-welcome-sys')) {
      return [];
    }
    return [
      {
        id: 'msg-welcome-sys',
        storeId,
        senderId: 'system-bot',
        senderName: 'Seller Robot AI',
        senderRole: 'Sistem',
        text: 'Selamat datang di Live Chat Toko! Ruang koordinasi real-time untuk Owner, Host Live, Admin Toko, Steam, & Sortir.',
        timestamp: Date.now() - 3600000,
        tag: 'umum',
      },
    ];
  }

  static saveChatMessagesLocally(storeId: string, messages: ChatMessage[]): void {
    try {
      const deletedIds = this.getDeletedChatIds(storeId);
      const clean = messages.filter(m => m && !deletedIds.has(m.id));
      // Keep strictly maximum 80 messages to keep memory and storage feather-light
      const capped = clean.slice(-80);
      this.safeSetItem(`${STORAGE_KEYS.CHAT_MESSAGES}_${storeId}`, JSON.stringify(capped));
    } catch {}
  }

  static async sendChatMessage(
    storeId: string,
    messageData: {
      senderId: string;
      senderName: string;
      senderRole: string;
      text: string;
      tag?: 'umum' | 'urgent' | 'live' | 'shift';
      recipientId?: string;
      recipientName?: string;
      recipientRole?: string;
    }
  ): Promise<ChatMessage> {
    const newMsg: ChatMessage = {
      id: `chat_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      storeId,
      senderId: messageData.senderId,
      senderName: messageData.senderName,
      senderRole: messageData.senderRole,
      text: messageData.text.trim(),
      timestamp: Date.now(),
      tag: messageData.tag || 'umum',
      recipientId: messageData.recipientId,
      recipientName: messageData.recipientName,
      recipientRole: messageData.recipientRole,
    };

    // 1. Optimistic instant local save for 0ms UI latency
    const current = this.getChatMessages(storeId);
    const updated = [...current, newMsg].slice(-80);
    this.saveChatMessagesLocally(storeId, updated);

    // 2. Sync to Firestore in background if available
    if (db) {
      try {
        const chatRef = doc(db, 'stores', storeId, 'chat_messages', newMsg.id);
        await setDoc(chatRef, newMsg);
      } catch (err) {
        console.warn('Firestore chat message sync skipped (running offline/local mode):', err);
      }
    }

    return newMsg;
  }

  static subscribeChatMessages(
    storeId: string,
    onMessages: (messages: ChatMessage[]) => void
  ): () => void {
    // Return initial local data immediately
    const initial = this.getChatMessages(storeId);
    onMessages(initial);

    // Cross-tab broadcast listener via storage event
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === `${STORAGE_KEYS.CHAT_MESSAGES}_${storeId}`) {
        try {
          if (e.newValue) {
            const deletedIds = this.getDeletedChatIds(storeId);
            const parsed: ChatMessage[] = JSON.parse(e.newValue);
            onMessages(Array.isArray(parsed) ? parsed.filter(m => m && !deletedIds.has(m.id)) : []);
          }
        } catch {}
      }
    };
    window.addEventListener('storage', handleStorageChange);

    // If Firestore is available, attach live onSnapshot listener with lean query
    let firestoreUnsub: (() => void) | null = null;
    if (db) {
      try {
        const colRef = collection(db, 'stores', storeId, 'chat_messages');
        firestoreUnsub = onSnapshot(
          colRef,
          (snapshot) => {
            const isServerConfirmed = !snapshot.metadata.fromCache && this.isNetworkOnline();
            const deletedIds = this.getDeletedChatIds(storeId);
            const remoteMsgs: ChatMessage[] = [];

            snapshot.forEach((docSnap) => {
              const data = docSnap.data() as ChatMessage;
              const resolvedId = data?.id || docSnap.id;
              if (resolvedId && deletedIds.has(resolvedId)) {
                deleteDoc(docSnap.ref).catch(() => {});
                return;
              }
              if (data && data.text) {
                remoteMsgs.push({ ...data, id: resolvedId });
              }
            });

            if (remoteMsgs.length > 0) {
              remoteMsgs.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
              const capped = remoteMsgs.slice(-80);
              this.saveChatMessagesLocally(storeId, capped);
              onMessages(capped);
            } else if (isServerConfirmed) {
              // Server confirmed there are zero non-deleted chat docs in cloud
              const localWelcome = this.getChatMessages(storeId).filter(m => m.id === 'msg-welcome-sys');
              this.saveChatMessagesLocally(storeId, localWelcome);
              onMessages(localWelcome);
            }
          },
          (err) => {
            console.warn('Firestore chat onSnapshot note:', err);
          }
        );
      } catch (err) {
        console.warn('Firestore live chat listener fallback to local:', err);
      }
    }

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      if (firestoreUnsub) {
        firestoreUnsub();
      }
    };
  }

  static async deleteChatMessages(storeId: string, messageIds: string[]): Promise<void> {
    if (!storeId || messageIds.length === 0) return;
    const idSet = new Set(messageIds);
    this.recordDeletedChatIds(storeId, messageIds);

    const remaining = this.getChatMessages(storeId).filter(m => !idSet.has(m.id));
    this.saveChatMessagesLocally(storeId, remaining);

    if (db) {
      const firestoreDb = db;
      await Promise.all(
        messageIds.map(id =>
          deleteDoc(doc(firestoreDb, 'stores', storeId, 'chat_messages', id)).catch(() => {})
        )
      );
    }
  }

  static async clearChatMessages(storeId: string): Promise<void> {
    const existingLocalIds = this.getChatMessages(storeId)
      .map(m => m.id)
      .filter(id => id !== 'msg-welcome-sys');
    if (existingLocalIds.length > 0) {
      this.recordDeletedChatIds(storeId, existingLocalIds);
    }

    const welcome: ChatMessage[] = [
      {
        id: 'msg-welcome-sys',
        storeId,
        senderId: 'system-bot',
        senderName: 'Seller Robot AI',
        senderRole: 'Sistem',
        text: 'Riwayat obrolan telah dibersihkan oleh Owner.',
        timestamp: Date.now(),
        tag: 'umum',
      },
    ];
    this.saveChatMessagesLocally(storeId, welcome);

    if (db) {
      try {
        const colRef = collection(db, 'stores', storeId, 'chat_messages');
        const snap = await getDocs(colRef);
        const cloudIds = snap.docs.map(d => {
          const data = d.data() as ChatMessage;
          return data?.id || d.id;
        });
        this.recordDeletedChatIds(storeId, cloudIds);
        await Promise.all(snap.docs.map(d => deleteDoc(d.ref).catch(() => {})));
      } catch {}
    }
  }

  // ==================== JADWAL SHIFT, TUKAR JADWAL & RIWAYAT NOTIFIKASI ====================

  private static migratedEmptySchedulesSet: Set<string> = new Set();

  static getShiftSchedule(storeId: string): StoreShiftSchedule {
    const fallback = createDefaultShiftSchedule(storeId);
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.SHIFT_SCHEDULES);
      if (!raw) return fallback;
      const deletedIds = this.getDeletedRecordIds('shift_schedules');
      const all: StoreShiftSchedule[] = JSON.parse(raw);
      if (!Array.isArray(all)) return fallback;
      const found = all.find(
        (s) => s && (s.storeId === storeId || s.id === storeId) && !deletedIds.has(s.id)
      );
      if (!found) return fallback;

      const needsEmptyResetMigration = !found.schemaVersion || found.schemaVersion < SHIFT_SCHEDULE_SCHEMA_VERSION;
      const resolvedSlots = needsEmptyResetMigration
        ? createDefaultShiftSlots()
        : Array.isArray(found.slots) && found.slots.length > 0
        ? found.slots
        : fallback.slots;

      const normalized: StoreShiftSchedule = {
        ...fallback,
        ...found,
        id: found.id || storeId,
        storeId,
        schemaVersion: SHIFT_SCHEDULE_SCHEMA_VERSION,
        operationalHours: {
          pagi: { ...DEFAULT_OPERATIONAL_HOURS.pagi, ...(found.operationalHours?.pagi || {}) },
          siang: { ...DEFAULT_OPERATIONAL_HOURS.siang, ...(found.operationalHours?.siang || {}) },
          malam: { ...DEFAULT_OPERATIONAL_HOURS.malam, ...(found.operationalHours?.malam || {}) },
        },
        alarmSettings: {
          ...DEFAULT_ALARM_SETTINGS,
          ...(found.alarmSettings || {}),
          enabled: true, // Alarm sebelum live otomatis aktif dan tidak bisa dinonaktifkan
          alarmShifts:
            Array.isArray(found.alarmSettings?.alarmShifts) && found.alarmSettings.alarmShifts.length > 0
              ? found.alarmSettings.alarmShifts
              : [...DEFAULT_ALARM_SETTINGS.alarmShifts],
        },
        slots: resolvedSlots,
      };

      if (needsEmptyResetMigration && !this.migratedEmptySchedulesSet.has(storeId)) {
        this.migratedEmptySchedulesSet.add(storeId);
        setTimeout(() => {
          try {
            this.saveShiftSchedule(normalized);
          } catch {}
        }, 0);
      }

      return normalized;
    } catch {
      return fallback;
    }
  }

  static saveShiftSchedule(schedule: StoreShiftSchedule): StoreShiftSchedule {
    const nowIso = new Date().toISOString();
    const record: StoreShiftSchedule = {
      ...schedule,
      id: schedule.id || schedule.storeId,
      schemaVersion: SHIFT_SCHEDULE_SCHEMA_VERSION,
      alarmSettings: {
        ...DEFAULT_ALARM_SETTINGS,
        ...(schedule.alarmSettings || {}),
        enabled: true,
      },
      updatedAt: nowIso,
      createdAt: schedule.createdAt || nowIso,
    };
    return this.upsertLocalRecord<StoreShiftSchedule>('shift_schedules', record);
  }

  static updateLiveAlarmSettings(
    storeId: string,
    updates: {
      alarmSettings: LiveAlarmSettings;
      operationalHours?: ShiftOperationalHours;
      activeWeekMode?: 'auto' | 'manual';
      selectedWeek?: ShiftWeekNumber;
      cycleStartDate?: string;
    },
    actorName: string
  ): StoreShiftSchedule {
    const current = this.getShiftSchedule(storeId);
    const next: StoreShiftSchedule = {
      ...current,
      schemaVersion: SHIFT_SCHEDULE_SCHEMA_VERSION,
      alarmSettings: { ...updates.alarmSettings, enabled: true },
      operationalHours: updates.operationalHours ? { ...updates.operationalHours } : current.operationalHours,
      activeWeekMode: updates.activeWeekMode ?? current.activeWeekMode,
      selectedWeek: updates.selectedWeek ?? current.selectedWeek,
      cycleStartDate: updates.cycleStartDate ?? current.cycleStartDate,
      updatedBy: actorName,
      updatedAt: new Date().toISOString(),
    };
    const saved = this.saveShiftSchedule(next);

    this.addScheduleNotification({
      storeId,
      type: 'alarm_setting_updated',
      title: 'Pengaturan Alarm & Jadwal Diperbarui Owner',
      message: `${actorName} mengatur alarm live aktif ${saved.alarmSettings.minutesBeforeLive} menit sebelum sesi dimulai.`,
      actorName,
    });

    return saved;
  }

  static clearShiftSchedule(storeId: string, actorName: string): StoreShiftSchedule {
    const current = this.getShiftSchedule(storeId);
    const next: StoreShiftSchedule = {
      ...current,
      schemaVersion: SHIFT_SCHEDULE_SCHEMA_VERSION,
      slots: clearAllShiftSlots(current.slots),
      updatedBy: actorName,
      updatedAt: new Date().toISOString(),
    };
    const saved = this.saveShiftSchedule(next);

    this.addScheduleNotification({
      storeId,
      type: 'schedule_updated',
      title: 'Semua Jadwal Shift Dikosongkan Owner',
      message: `${actorName} menghapus semua jadwal shift untuk diinput ulang.`,
      actorName,
    });

    return saved;
  }

  static getAlarmAudio(storeId: string): StoreAlarmAudio | null {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.ALARM_AUDIO);
      if (!raw) return null;
      const deletedIds = this.getDeletedRecordIds('alarm_audio');
      const all: StoreAlarmAudio[] = JSON.parse(raw);
      if (!Array.isArray(all)) return null;
      const found = all.find(
        (a) => a && (a.storeId === storeId || a.id === storeId) && !deletedIds.has(a.id)
      );
      return found || null;
    } catch {
      return null;
    }
  }

  static saveAlarmAudio(
    storeId: string,
    payload: {
      audioDataUrl: string;
      audioName: string;
      mimeType?: string;
      durationSec?: number;
    },
    actorName: string
  ): StoreAlarmAudio {
    const nowIso = new Date().toISOString();
    const existing = this.getAlarmAudio(storeId);
    const record: StoreAlarmAudio = {
      id: storeId,
      storeId,
      audioDataUrl: payload.audioDataUrl,
      audioName: payload.audioName,
      mimeType: payload.mimeType,
      durationSec: payload.durationSec,
      updatedBy: actorName,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };
    const saved = this.upsertLocalRecord<StoreAlarmAudio>('alarm_audio', record, { isNew: !existing });

    // Sync alarmSettings mode & name on shift schedule
    const curSched = this.getShiftSchedule(storeId);
    this.saveShiftSchedule({
      ...curSched,
      alarmSettings: {
        ...curSched.alarmSettings,
        alarmSoundMode: 'custom',
        customAudioName: payload.audioName,
        updatedBy: actorName,
        updatedAt: nowIso,
      },
      updatedBy: actorName,
    });

    this.addScheduleNotification({
      storeId,
      type: 'alarm_setting_updated',
      title: 'Suara Alarm Custom Diperbarui Owner',
      message: `${actorName} memasang suara alarm khusus "${payload.audioName}".`,
      actorName,
    });

    return saved;
  }

  static deleteAlarmAudio(storeId: string, actorName: string): void {
    const existing = this.getAlarmAudio(storeId);
    if (existing) {
      this.deleteLocalAndCloudRecord<StoreAlarmAudio>('alarm_audio', existing.id);
    }
    const curSched = this.getShiftSchedule(storeId);
    if (curSched.alarmSettings.alarmSoundMode === 'custom' || curSched.alarmSettings.customAudioName) {
      this.saveShiftSchedule({
        ...curSched,
        alarmSettings: {
          ...curSched.alarmSettings,
          alarmSoundMode: 'default',
          customAudioName: '',
          updatedBy: actorName,
          updatedAt: new Date().toISOString(),
        },
        updatedBy: actorName,
      });
    }
  }

  static getShiftSwapRequests(storeId: string): ShiftSwapRequest[] {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.SHIFT_SWAP_REQUESTS);
      if (!raw) return [];
      const deletedIds = this.getDeletedRecordIds('shift_swap_requests');
      const all: ShiftSwapRequest[] = JSON.parse(raw);
      if (!Array.isArray(all)) return [];
      return all
        .filter((r) => r && r.storeId === storeId && !deletedIds.has(r.id))
        .sort((a, b) => Date.parse(b.createdAt || b.updatedAt || '') - Date.parse(a.createdAt || a.updatedAt || ''));
    } catch {
      return [];
    }
  }

  static createShiftSwapRequest(input: {
    storeId: string;
    swapType: 'swap_slot' | 'takeover_slot';
    fromWeek: ShiftWeekNumber;
    fromDay: WeekDayKey;
    fromShift: ShiftPeriodKey;
    fromPosition: ShiftSlotPosition;
    fromStaffName: string;
    fromEmployeeId?: string;
    fromRoleLabel?: string;
    toWeek?: ShiftWeekNumber;
    toDay?: WeekDayKey;
    toShift?: ShiftPeriodKey;
    toPosition?: ShiftSlotPosition;
    toStaffName: string;
    toEmployeeId?: string;
    toRoleLabel?: string;
    approverStaffName?: string;
    approverEmployeeId?: string;
    effectiveDate?: string;
    toEffectiveDate?: string;
    reason?: string;
    requestedByUserId: string;
    requestedByName: string;
    ruleWarnings?: string[];
  }): ShiftSwapRequest {
    const nowIso = new Date().toISOString();
    const id = `swap-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const curSched = this.getShiftSchedule(input.storeId);
    const fallbackEffDate =
      input.effectiveDate ||
      getNextShiftOccurrenceDate(curSched, input.fromWeek, input.fromDay, input.fromShift);
    const fallbackToEffDate =
      input.swapType === 'swap_slot' && input.toWeek && input.toDay && input.toShift
        ? input.toEffectiveDate ||
          getNextShiftOccurrenceDate(curSched, input.toWeek, input.toDay, input.toShift)
        : undefined;
    const expiresAfterDate =
      fallbackToEffDate && fallbackToEffDate > fallbackEffDate ? fallbackToEffDate : fallbackEffDate;

    const approverStaffName = input.approverStaffName || input.toStaffName;
    const approverEmployeeId = input.approverEmployeeId || input.toEmployeeId;

    const record: ShiftSwapRequest = {
      id,
      storeId: input.storeId,
      status: 'pending',
      swapType: input.swapType,
      isTemporary: true,
      effectiveDate: fallbackEffDate,
      toEffectiveDate: fallbackToEffDate,
      expiresAfterDate,
      fromWeek: input.fromWeek,
      fromDay: input.fromDay,
      fromShift: input.fromShift,
      fromPosition: input.fromPosition,
      fromStaffName: input.fromStaffName,
      fromEmployeeId: input.fromEmployeeId,
      fromRoleLabel: input.fromRoleLabel,
      toWeek: input.toWeek,
      toDay: input.toDay,
      toShift: input.toShift,
      toPosition: input.toPosition,
      toStaffName: input.toStaffName,
      toEmployeeId: input.toEmployeeId,
      toRoleLabel: input.toRoleLabel,
      approverStaffName,
      approverEmployeeId,
      reason: input.reason?.trim() || '',
      requestedByUserId: input.requestedByUserId,
      requestedByName: input.requestedByName,
      ruleWarnings: input.ruleWarnings || [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const saved = this.upsertLocalRecord<ShiftSwapRequest>('shift_swap_requests', record, { isNew: true });

    const fromLabel = formatSlotShortLabel(input.fromWeek, input.fromDay, input.fromShift, input.fromRoleLabel);
    const toLabel =
      input.swapType === 'swap_slot' && input.toWeek && input.toDay && input.toShift
        ? formatSlotShortLabel(input.toWeek, input.toDay, input.toShift, input.toRoleLabel)
        : `menggantikan shift ${fromLabel}`;
    const prettyFromDate = formatShortIndonesianDate(fallbackEffDate, true);
    const prettyToDate = fallbackToEffDate ? formatShortIndonesianDate(fallbackToEffDate, true) : '';
    const tempDateNote =
      prettyToDate && fallbackToEffDate !== fallbackEffDate
        ? `sesi ${prettyFromDate} ⇄ ${prettyToDate}`
        : `sesi ${prettyFromDate}`;
    const isCoverOffer =
      input.swapType === 'takeover_slot' &&
      ((approverEmployeeId && approverEmployeeId === input.fromEmployeeId) ||
        approverStaffName === input.fromStaffName);

    this.addScheduleNotification({
      storeId: input.storeId,
      type: 'swap_request',
      title: `Permintaan Tukar Jadwal dari ${input.requestedByName || input.fromStaffName}`,
      message:
        input.swapType === 'swap_slot'
          ? `${input.fromStaffName} mengajukan tukar jadwal (${tempDateNote}) dengan ${input.toStaffName} (${toLabel}). Menunggu konfirmasi ${approverStaffName}.`
          : isCoverOffer
          ? `${input.requestedByName || input.toStaffName} mengajukan untuk menggantikan jadwal ${approverStaffName} (${tempDateNote}). Menunggu konfirmasi ${approverStaffName}.`
          : `${input.fromStaffName} meminta ${input.toStaffName} menggantikan (${tempDateNote}). Menunggu konfirmasi ${approverStaffName}.`,
      actorName: input.requestedByName,
      targetStaffName: approverStaffName,
      targetEmployeeId: approverEmployeeId,
      relatedSwapId: saved.id,
      week: input.fromWeek,
      day: input.fromDay,
      shift: input.fromShift,
    });

    return saved;
  }

  static respondToShiftSwapRequest(input: {
    storeId: string;
    swapId: string;
    status: Exclude<ShiftSwapStatus, 'pending'>;
    responderUserId: string;
    responderName: string;
    responseNote?: string;
  }): { request: ShiftSwapRequest | null; schedule?: StoreShiftSchedule } {
    const existing = this.getShiftSwapRequests(input.storeId).find((r) => r.id === input.swapId);
    if (!existing) return { request: null };

    const nowIso = new Date().toISOString();
    const curSched = this.getShiftSchedule(input.storeId);
    const effDate =
      existing.effectiveDate ||
      getNextShiftOccurrenceDate(curSched, existing.fromWeek, existing.fromDay, existing.fromShift);
    const toEffDate =
      existing.swapType === 'swap_slot' && existing.toWeek && existing.toDay && existing.toShift
        ? existing.toEffectiveDate ||
          getNextShiftOccurrenceDate(curSched, existing.toWeek, existing.toDay, existing.toShift)
        : existing.toEffectiveDate;
    const expDate =
      existing.expiresAfterDate ||
      (toEffDate && toEffDate > effDate ? toEffDate : effDate);

    const updatedReq: ShiftSwapRequest = {
      ...existing,
      isTemporary: true,
      effectiveDate: effDate,
      toEffectiveDate: toEffDate,
      expiresAfterDate: expDate,
      status: input.status,
      respondedByUserId: input.responderUserId,
      respondedByName: input.responderName,
      respondedAt: nowIso,
      responseNote: input.responseNote?.trim() || '',
      updatedAt: nowIso,
    };

    const savedReq = this.upsertLocalRecord<ShiftSwapRequest>('shift_swap_requests', updatedReq, { isNew: false });

    const fromLabel = formatSlotShortLabel(
      existing.fromWeek,
      existing.fromDay,
      existing.fromShift,
      existing.fromRoleLabel
    );
    const requesterEmpId =
      existing.requestedByUserId && !existing.requestedByUserId.startsWith('owner-')
        ? existing.requestedByUserId
        : existing.fromEmployeeId;
    const approverName = existing.approverStaffName || existing.toStaffName;

    if (input.status === 'approved') {
      const prettyFrom = formatShortIndonesianDate(effDate, true);
      const prettyTo = toEffDate ? formatShortIndonesianDate(toEffDate, true) : '';
      const dateInfo =
        prettyTo && toEffDate !== effDate
          ? `${prettyFrom} ⇄ ${prettyTo}`
          : prettyFrom;

      this.addScheduleNotification({
        storeId: input.storeId,
        type: 'swap_approved',
        title: `Tukar Jadwal Disetujui (${existing.fromStaffName} ⇄ ${existing.toStaffName})`,
        message: `${input.responderName} menyetujui tukar jadwal (${dateInfo}). Jadwal berubah sementara dan otomatis kembali ke asli setelah sesi selesai.`,
        actorName: input.responderName,
        targetStaffName: existing.requestedByName || existing.fromStaffName,
        targetEmployeeId: requesterEmpId,
        relatedSwapId: savedReq.id,
        week: existing.fromWeek,
        day: existing.fromDay,
        shift: existing.fromShift,
      });
    } else if (input.status === 'rejected') {
      this.addScheduleNotification({
        storeId: input.storeId,
        type: 'swap_rejected',
        title: `Tukar Jadwal Ditolak oleh ${input.responderName}`,
        message: `${input.responderName} menolak pengajuan tukar jadwal ${fromLabel}${
          input.responseNote?.trim() ? ` (Catatan: ${input.responseNote.trim()})` : ''
        }.`,
        actorName: input.responderName,
        targetStaffName: existing.requestedByName || existing.fromStaffName,
        targetEmployeeId: requesterEmpId,
        relatedSwapId: savedReq.id,
        week: existing.fromWeek,
        day: existing.fromDay,
        shift: existing.fromShift,
      });
    } else if (input.status === 'cancelled') {
      this.addScheduleNotification({
        storeId: input.storeId,
        type: 'swap_cancelled',
        title: `Tukar Jadwal Sementara Dibatalkan`,
        message: `${input.responderName} membatalkan tukar jadwal sementara ${fromLabel} dengan ${approverName}.`,
        actorName: input.responderName,
        targetStaffName: approverName,
        targetEmployeeId: existing.approverEmployeeId || existing.toEmployeeId,
        relatedSwapId: savedReq.id,
        week: existing.fromWeek,
        day: existing.fromDay,
        shift: existing.fromShift,
      });
    }

    return { request: savedReq, schedule: curSched };
  }

  static getScheduleNotifications(storeId: string): ScheduleNotification[] {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.SCHEDULE_NOTIFICATIONS);
      if (!raw) return [];
      const deletedIds = this.getDeletedRecordIds('schedule_notifications');
      const all: ScheduleNotification[] = JSON.parse(raw);
      if (!Array.isArray(all)) return [];
      return all
        .filter((n) => n && n.storeId === storeId && !deletedIds.has(n.id))
        .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
    } catch {
      return [];
    }
  }

  static addScheduleNotification(
    input: Omit<ScheduleNotification, 'id' | 'createdAt' | 'updatedAt' | 'readBy'> & { id?: string }
  ): ScheduleNotification {
    const existingList = this.getScheduleNotifications(input.storeId);
    if (input.alarmKey) {
      const dup = existingList.find((n) => n.alarmKey === input.alarmKey);
      if (dup) return dup;
    }

    const nowIso = new Date().toISOString();
    const record: ScheduleNotification = {
      ...input,
      id: input.id || `sched-notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      readBy: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    return this.upsertLocalRecord<ScheduleNotification>('schedule_notifications', record, { isNew: true });
  }

  static markScheduleNotificationRead(storeId: string, notifId: string, userKey: string): void {
    const list = this.getScheduleNotifications(storeId);
    const target = list.find((n) => n.id === notifId);
    if (!target) return;
    const readSet = new Set(target.readBy || []);
    if (readSet.has(userKey)) return;
    readSet.add(userKey);
    this.upsertLocalRecord<ScheduleNotification>(
      'schedule_notifications',
      {
        ...target,
        readBy: Array.from(readSet),
        updatedAt: new Date().toISOString(),
      },
      { isNew: false }
    );
  }

  static markAllScheduleNotificationsRead(storeId: string, userKey: string): void {
    const list = this.getScheduleNotifications(storeId);
    const nowIso = new Date().toISOString();
    list.forEach((n) => {
      const readSet = new Set(n.readBy || []);
      if (!readSet.has(userKey)) {
        readSet.add(userKey);
        this.upsertLocalRecord<ScheduleNotification>(
          'schedule_notifications',
          {
            ...n,
            readBy: Array.from(readSet),
            updatedAt: nowIso,
          },
          { isNew: false }
        );
      }
    });
  }

  static deleteScheduleNotification(storeId: string, notifId: string): void {
    const target = this.getScheduleNotifications(storeId).find((n) => n.id === notifId);
    if (!target) return;
    this.deleteLocalAndCloudRecord<ScheduleNotification>('schedule_notifications', notifId);
  }

  // =========================================================================
  // HADIAH MILESTONE PENJUALAN (> 50 PCS) - KHUSUS OWNER
  // =========================================================================

  static getSalesRewardConfig(storeId: string): SalesRewardConfig {
    const store = this.getStoreById(storeId);
    if (!store?.settings?.salesRewardConfig) {
      return getDefaultSalesRewardConfig();
    }
    return normalizeSalesRewardConfig(store.settings.salesRewardConfig);
  }

  static saveSalesRewardConfig(storeId: string, config: SalesRewardConfig, actorName?: string): SalesRewardConfig {
    const normalized = normalizeSalesRewardConfig({
      ...config,
      updatedAt: new Date().toISOString(),
      updatedBy: actorName || config.updatedBy || 'Owner',
    });
    this.updateStoreSettings(storeId, { salesRewardConfig: normalized });
    return normalized;
  }

  static getSalesRewards(storeId: string): SalesRewardClaim[] {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.SALES_REWARDS);
      if (!raw) return [];
      const deletedIds = this.getDeletedRecordIds('sales_rewards');
      const all: SalesRewardClaim[] = JSON.parse(raw);
      if (!Array.isArray(all)) return [];
      return all
        .filter((r) => r && r.storeId === storeId && !r.isDeleted && !deletedIds.has(r.id))
        .sort((a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || ''));
    } catch {
      return [];
    }
  }

  static addSalesReward(claim: SalesRewardClaim): SalesRewardClaim {
    const nowIso = new Date().toISOString();
    const record: SalesRewardClaim = {
      ...claim,
      isDeleted: false,
      createdAt: claim.createdAt || nowIso,
      updatedAt: nowIso,
    };
    return this.upsertLocalRecord<SalesRewardClaim>('sales_rewards', record, { isNew: true });
  }

  static updateSalesReward(claim: SalesRewardClaim): SalesRewardClaim {
    const record: SalesRewardClaim = {
      ...claim,
      isDeleted: false,
      updatedAt: new Date().toISOString(),
    };
    return this.upsertLocalRecord<SalesRewardClaim>('sales_rewards', record, { isNew: false });
  }

  static deleteSalesReward(id: string): boolean {
    this.deleteLocalAndCloudRecord<SalesRewardClaim>('sales_rewards', id);
    return true;
  }
}
