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
  TagihanPaymentHistory
} from '../types';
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
import { evaluateStoreIncentivesForPeriod } from '../utils/incentiveCalculator';
import { getInvalidAttendanceIdsForSalary } from '../utils/attendanceAudit';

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
};

export const DEFAULT_CHANNEL_FEES: ChannelFeeConfig[] = [
  { id: 'ch-shopee', channel: 'shopee', name: 'Shopee', adminPercentage: 8.5, serviceFeePerOrder: 1250, isActive: true },
  { id: 'ch-tiktok', channel: 'tiktok', name: 'TikTok', adminPercentage: 7.5, serviceFeePerOrder: 2000, isActive: true },
  { id: 'ch-tokopedia', channel: 'tokopedia', name: 'Tokopedia', adminPercentage: 6.5, serviceFeePerOrder: 1000, isActive: true },
  { id: 'ch-offline', channel: 'offline', name: 'Offline', adminPercentage: 0, serviceFeePerOrder: 0, isActive: true },
  { id: 'ch-whatsapp', channel: 'whatsapp', name: 'WhatsApp', adminPercentage: 0, serviceFeePerOrder: 0, isActive: true },
  { id: 'ch-lainnya', channel: 'lainnya', name: 'Lainnya', adminPercentage: 6.0, serviceFeePerOrder: 1000, isActive: true },
];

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

  private static saleWriteQueues: Map<string, Promise<void>> = new Map();
  private static activeSaleCloudOps: Set<string> = new Set();

  private static getSaleTimestampMs(sale?: Partial<SalesRecord> | null): number {
    if (!sale) return 0;
    const raw = sale.deletedAt || sale.updatedAt || sale.createdAt || '';
    if (!raw) return 0;
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  private static getDeletedSaleMap(): Record<string, string> {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.DELETED_SALES);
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

  private static saveDeletedSaleMap(map: Record<string, string>): void {
    this.safeSetItem(STORAGE_KEYS.DELETED_SALES, JSON.stringify(map));
  }

  public static getDeletedSaleIds(): Set<string> {
    return new Set<string>(Object.keys(this.getDeletedSaleMap()));
  }

  public static recordDeletedSaleId(id: string, deletedAt?: string): void {
    try {
      if (!id) return;
      const map = this.getDeletedSaleMap();
      const prevTs = map[id] ? Date.parse(map[id]) || 0 : 0;
      const nextIso = deletedAt || new Date(Math.max(Date.now(), prevTs + 1)).toISOString();
      map[id] = nextIso;
      this.saveDeletedSaleMap(map);
    } catch {}
  }

  public static clearDeletedSaleId(id: string): void {
    try {
      if (!id) return;
      const map = this.getDeletedSaleMap();
      if (id in map) {
        delete map[id];
        this.saveDeletedSaleMap(map);
      }
    } catch {}
  }

  private static getPendingSaleAdds(): Set<string> {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.PENDING_SALE_ADDS);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return new Set(arr.filter((x): x is string => typeof x === 'string' && Boolean(x)));
      }
    } catch {}
    return new Set<string>();
  }

  private static savePendingSaleAdds(set: Set<string>): void {
    this.safeSetItem(STORAGE_KEYS.PENDING_SALE_ADDS, JSON.stringify(Array.from(set)));
  }

  private static getPendingSaleUpdates(): Record<string, SalesRecord> {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.PENDING_SALE_UPDATES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, SalesRecord>;
        }
      }
    } catch {}
    return {};
  }

  private static savePendingSaleUpdates(map: Record<string, SalesRecord>): void {
    this.safeSetItem(STORAGE_KEYS.PENDING_SALE_UPDATES, JSON.stringify(map));
  }

  private static getPendingSaleDeletes(): Record<string, string> {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.PENDING_SALE_DELETES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, string>;
        }
      }
    } catch {}
    return {};
  }

  private static savePendingSaleDeletes(map: Record<string, string>): void {
    this.safeSetItem(STORAGE_KEYS.PENDING_SALE_DELETES, JSON.stringify(map));
  }

  private static getSyncedSaleIds(): Set<string> {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.SYNCED_SALES);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) return new Set(arr.filter((x): x is string => typeof x === 'string' && Boolean(x)));
      }
    } catch {}
    return new Set<string>();
  }

  private static saveSyncedSaleIds(set: Set<string>): void {
    this.safeSetItem(STORAGE_KEYS.SYNCED_SALES, JSON.stringify(Array.from(set)));
  }

  private static enqueueSaleCloudOp(saleId: string, op: () => Promise<void>): Promise<void> {
    const prev = this.saleWriteQueues.get(saleId) || Promise.resolve();
    const next = prev
      .catch(() => {})
      .then(async () => {
        this.activeSaleCloudOps.add(saleId);
        try {
          await op();
        } finally {
          this.activeSaleCloudOps.delete(saleId);
        }
      });
    this.saleWriteQueues.set(saleId, next);
    next.finally(() => {
      if (this.saleWriteQueues.get(saleId) === next) {
        this.saleWriteQueues.delete(saleId);
      }
    });
    return next;
  }

  private static async purgeMismatchedSaleDocs(saleId: string): Promise<void> {
    if (!db) return;
    try {
      const dupSnap = await getDocs(query(collection(db, 'sales'), where('id', '==', saleId)));
      for (const docItem of dupSnap.docs) {
        if (docItem.id !== saleId) {
          await deleteDoc(docItem.ref).catch(() => {});
        }
      }
    } catch {
      // ignore query cleanup failure
    }
  }

  private static syncSaleToCloud(sale: SalesRecord): Promise<void> {
    if (!db) return Promise.resolve();
    return this.enqueueSaleCloudOp(sale.id, async () => {
      // Never overwrite if a delete happened after this edit was queued
      const pendingDeletes = this.getPendingSaleDeletes();
      const deletedMap = this.getDeletedSaleMap();
      if (pendingDeletes[sale.id] !== undefined || deletedMap[sale.id] !== undefined) {
        return;
      }

      const pendingUpdates = this.getPendingSaleUpdates();
      const latestPending = pendingUpdates[sale.id];
      const targetSale =
        latestPending && this.getSaleTimestampMs(latestPending) >= this.getSaleTimestampMs(sale)
          ? latestPending
          : sale;

      const ok = await this.syncToCloud('sales', targetSale.id, targetSale, false);
      if (ok) {
        await this.purgeMismatchedSaleDocs(targetSale.id);

        const adds = this.getPendingSaleAdds();
        if (adds.has(targetSale.id)) {
          adds.delete(targetSale.id);
          this.savePendingSaleAdds(adds);
        }

        const curUpdates = this.getPendingSaleUpdates();
        const stillPending = curUpdates[targetSale.id];
        if (stillPending && this.getSaleTimestampMs(stillPending) <= this.getSaleTimestampMs(targetSale)) {
          delete curUpdates[targetSale.id];
          this.savePendingSaleUpdates(curUpdates);
        }

        const synced = this.getSyncedSaleIds();
        if (!synced.has(targetSale.id)) {
          synced.add(targetSale.id);
          this.saveSyncedSaleIds(synced);
        }
      }
    });
  }

  private static syncSaleDeletionToCloud(id: string, storeId?: string, deletedAt?: string): Promise<void> {
    if (!db) return Promise.resolve();
    return this.enqueueSaleCloudOp(id, async () => {
      const deletedMap = this.getDeletedSaleMap();
      const resolvedDeletedAt = deletedAt || deletedMap[id] || new Date().toISOString();
      const tombstone: SalesRecord = {
        id,
        storeId: storeId || this.getCurrentUser()?.storeId || '',
        date: '',
        omzet: 0,
        pcsSold: 0,
        packagesSold: 0,
        recordedBy: '',
        createdAt: resolvedDeletedAt,
        updatedAt: resolvedDeletedAt,
        deletedAt: resolvedDeletedAt,
        isDeleted: true,
      };

      const ok = await this.syncToCloud('sales', id, tombstone, false);
      if (ok) {
        await this.purgeMismatchedSaleDocs(id);

        const curPendingDeletes = this.getPendingSaleDeletes();
        if (id in curPendingDeletes) {
          delete curPendingDeletes[id];
          this.savePendingSaleDeletes(curPendingDeletes);
        }
      }
    });
  }

  /**
   * Reconciles cloud sales documents with local sales, tombstones, and pending mutations.
   * Ensures local edits are never overwritten by stale cloud state and deleted records never resurrect.
   */
  public static reconcileSalesWithCloud(
    cloudDocs: Array<{ docId: string; ref?: any; data: SalesRecord }>,
    options: { isServerConfirmed: boolean; skipCloudCatchup?: boolean }
  ): SalesRecord[] {
    const deletedMap = this.getDeletedSaleMap();
    const pendingAdds = this.getPendingSaleAdds();
    const pendingUpdates = this.getPendingSaleUpdates();
    const pendingDeletes = this.getPendingSaleDeletes();
    const syncedIds = this.getSyncedSaleIds();

    let deletedChanged = false;
    let pendingAddsChanged = false;
    let pendingUpdatesChanged = false;
    let pendingDeletesChanged = false;
    let syncedChanged = false;

    const rawLocal = this.safeGetItem(STORAGE_KEYS.SALES);
    let localSales: SalesRecord[] = [];
    try {
      const parsed = rawLocal ? JSON.parse(rawLocal) : [];
      if (Array.isArray(parsed)) localSales = parsed;
    } catch {
      localSales = [];
    }

    // 1. Deduplicate cloud docs by resolved sale.id (handles any mismatched Firestore docSnap.id)
    const cloudById = new Map<string, { docId: string; ref?: any; data: SalesRecord }>();
    const redundantRefs: any[] = [];

    (cloudDocs || []).forEach(entry => {
      if (!entry || !entry.data) return;
      const resolvedId = entry.data.id || entry.docId;
      if (!resolvedId) return;
      const normalized: SalesRecord = entry.data.id ? entry.data : { ...entry.data, id: resolvedId };
      const existing = cloudById.get(resolvedId);
      if (!existing) {
        cloudById.set(resolvedId, { docId: entry.docId, ref: entry.ref, data: normalized });
      } else {
        const existingTs = this.getSaleTimestampMs(existing.data);
        const candidateTs = this.getSaleTimestampMs(normalized);
        const candidateWins =
          candidateTs > existingTs ||
          (candidateTs === existingTs &&
            ((normalized.isDeleted && !existing.data.isDeleted) ||
              (normalized.isDeleted === existing.data.isDeleted && entry.docId === resolvedId && existing.docId !== resolvedId)));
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

    const activeCloudMap = new Map<string, SalesRecord>();
    const toPushToCloud = new Map<string, SalesRecord>();
    const toDeleteInCloud = new Map<string, { storeId?: string; deletedAt?: string }>();

    cloudById.forEach(({ docId, data }, id) => {
      const cloudTs = this.getSaleTimestampMs(data);
      const pendingEdit = pendingUpdates[id];
      const pendingAddActive = pendingAdds.has(id);

      if (data.isDeleted) {
        const deletedAtIso = data.deletedAt || data.updatedAt || new Date().toISOString();
        const deletedTs = Date.parse(deletedAtIso) || cloudTs;
        const localPendingTs = Math.max(
          pendingEdit ? this.getSaleTimestampMs(pendingEdit) : 0,
          pendingAddActive ? this.getSaleTimestampMs(localSales.find(s => s.id === id)) : 0
        );

        if (localPendingTs > deletedTs && pendingEdit) {
          // Local re-write happened strictly after cloud deletion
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
          if (pendingAdds.has(id)) {
            pendingAdds.delete(id);
            pendingAddsChanged = true;
          }
          if (syncedIds.delete(id)) {
            syncedChanged = true;
          }
          // Clean up duplicate doc if docId !== id
          if (docId !== id && !options.skipCloudCatchup && db) {
            const ref = cloudById.get(id)?.ref;
            if (ref) deleteDoc(ref).catch(() => {});
          }
        }
        return;
      }

      // Cloud document is active (not marked isDeleted)
      const isLocallyDeleted = deletedMap[id] !== undefined || pendingDeletes[id] !== undefined;
      if (isLocallyDeleted) {
        toDeleteInCloud.set(id, {
          storeId: data.storeId,
          deletedAt: pendingDeletes[id] || deletedMap[id] || new Date().toISOString(),
        });
        return;
      }

      if (!syncedIds.has(id)) {
        syncedIds.add(id);
        syncedChanged = true;
      }

      if (pendingAddActive && cloudTs >= 0) {
        pendingAdds.delete(id);
        pendingAddsChanged = true;
      }

      if (pendingEdit) {
        const pendingTs = this.getSaleTimestampMs(pendingEdit);
        if (cloudTs >= pendingTs) {
          // Cloud already caught up to (or ahead of) our pending edit
          delete pendingUpdates[id];
          pendingUpdatesChanged = true;
          activeCloudMap.set(id, data);
        } else {
          // Pending local edit is newer than stale cloud snapshot -> keep pending edit & ensure push
          activeCloudMap.set(id, pendingEdit);
          toPushToCloud.set(id, pendingEdit);
        }
      } else {
        activeCloudMap.set(id, data);
      }

      // Normalize legacy mismatched Firestore doc ID into canonical sales/{id}
      if (docId !== id && !options.skipCloudCatchup && db) {
        toPushToCloud.set(id, activeCloudMap.get(id)!);
      }
    });

    const mergedMap = new Map<string, SalesRecord>();

    // Seed with reconciled cloud / pending-over-cloud items first
    activeCloudMap.forEach((item, id) => {
      mergedMap.set(id, item);
    });

    // Reconcile local items
    localSales.forEach(localItem => {
      if (!localItem || !localItem.id) return;
      const id = localItem.id;
      if (localItem.isDeleted || deletedMap[id] !== undefined || pendingDeletes[id] !== undefined) {
        return;
      }

      const cloudItem = activeCloudMap.get(id);
      if (cloudItem) {
        const localTs = this.getSaleTimestampMs(localItem);
        const cloudTs = this.getSaleTimestampMs(cloudItem);
        if (localTs > cloudTs) {
          mergedMap.set(id, localItem);
          toPushToCloud.set(id, localItem);
        }
        return;
      }

      // Item is in localSales, NOT in cloudById (neither active nor soft-deleted tombstone)
      if (pendingAdds.has(id) || pendingUpdates[id]) {
        const itemToKeep = pendingUpdates[id] || localItem;
        mergedMap.set(id, itemToKeep);
        toPushToCloud.set(id, itemToKeep);
      } else if (options.isServerConfirmed && syncedIds.has(id)) {
        // Was previously synced with cloud, now absent from server snapshot -> deleted remotely
        syncedIds.delete(id);
        syncedChanged = true;
        deletedMap[id] = new Date().toISOString();
        deletedChanged = true;
      } else if (!options.isServerConfirmed) {
        // Cache-only snapshot: preserve local record until server confirms
        mergedMap.set(id, localItem);
      } else {
        // Legacy local-only item created prior to SYNCED_SALES tracking: upload once
        mergedMap.set(id, localItem);
        pendingAdds.add(id);
        pendingAddsChanged = true;
        toPushToCloud.set(id, localItem);
      }
    });

    // Ensure any pending updates/adds missing from localSales are still preserved
    Object.values(pendingUpdates).forEach(pendingRec => {
      if (
        pendingRec &&
        pendingRec.id &&
        !pendingRec.isDeleted &&
        deletedMap[pendingRec.id] === undefined &&
        pendingDeletes[pendingRec.id] === undefined &&
        !mergedMap.has(pendingRec.id)
      ) {
        mergedMap.set(pendingRec.id, pendingRec);
        toPushToCloud.set(pendingRec.id, pendingRec);
      }
    });

    // Ensure any pending deletes not seen in cloud still get pushed to cloud
    Object.entries(pendingDeletes).forEach(([id, delAt]) => {
      if (!toDeleteInCloud.has(id)) {
        toDeleteInCloud.set(id, { deletedAt: delAt });
      }
    });

    const result = Array.from(mergedMap.values()).filter(
      s => s && s.id && !s.isDeleted && deletedMap[s.id] === undefined && pendingDeletes[s.id] === undefined
    );

    if (deletedChanged) this.saveDeletedSaleMap(deletedMap);
    if (pendingAddsChanged) this.savePendingSaleAdds(pendingAdds);
    if (pendingUpdatesChanged) this.savePendingSaleUpdates(pendingUpdates);
    if (pendingDeletesChanged) this.savePendingSaleDeletes(pendingDeletes);
    if (syncedChanged) this.saveSyncedSaleIds(syncedIds);
    this.safeSetItem(STORAGE_KEYS.SALES, JSON.stringify(result));

    if (!options.skipCloudCatchup && db) {
      toDeleteInCloud.forEach((meta, id) => {
        if (!this.activeSaleCloudOps.has(id)) {
          this.syncSaleDeletionToCloud(id, meta.storeId, meta.deletedAt);
        }
      });
      toPushToCloud.forEach((sale, id) => {
        if (!this.activeSaleCloudOps.has(id)) {
          this.syncSaleToCloud(sale);
        }
      });
    }

    return result;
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

  /**
   * Fetch all stores and employees from Firestore with smart merging
   * so newly registered stores/employees from any phone persist and are available.
   */
  public static async syncStoresAndEmployeesFromCloud(): Promise<boolean> {
    if (!db) return false;
    try {
      // 1. Sync Stores
      const storesSnap = await getDocs(collection(db, 'stores'));
      FirestoreTelemetry.recordReads(storesSnap.size || 1, 'stores', 'Sinkronisasi daftar toko');
      const localStores = this.getStores();
      if (!storesSnap.empty) {
        const cloudStores: StoreAccount[] = [];
        storesSnap.forEach(d => {
          cloudStores.push(d.data() as StoreAccount);
        });
        const mergedStores = this.mergeLists(cloudStores, localStores);
        this.safeSetItem(STORAGE_KEYS.STORES, JSON.stringify(mergedStores));
        // Push any local stores missing in cloud
        localStores.forEach(st => {
          if (!cloudStores.some(c => c.id === st.id)) {
            this.syncToCloud('stores', st.id, st);
          }
        });
      } else {
        // Seed local stores to Firestore if cloud empty
        for (const st of localStores) {
          await this.syncToCloud('stores', st.id, st);
        }
      }

      // 2. Sync Employees (with strict tombstone respect and deduplication)
      const empSnap = await getDocs(collection(db, 'employees'));
      FirestoreTelemetry.recordReads(empSnap.size || 1, 'employees', 'Sinkronisasi daftar pegawai');
      const localEmps = this.getAllEmployeesRaw();
      const deletedIds = this.getDeletedEmployeeIds();

      if (!empSnap.empty) {
        const cloudEmployees: Employee[] = [];
        empSnap.forEach(d => {
          const emp = d.data() as Employee;
          if (emp && emp.id) {
            const cleanUser = emp.username?.trim().toLowerCase().replace(/\s+/g, '');
            // If this employee was marked deleted locally, purge it from Firestore
            if (deletedIds.has(emp.id) || (cleanUser && deletedIds.has(cleanUser))) {
              this.deleteFromCloud('employees', d.id);
            } else {
              cloudEmployees.push(emp);
            }
          }
        });

        const dedupedCloud = this.deduplicateEmployees(cloudEmployees);
        const filteredLocal = this.deduplicateEmployees(
          localEmps.filter(e => !deletedIds.has(e.id) && !deletedIds.has(e.username?.trim().toLowerCase().replace(/\s+/g, '')))
        );

        // Merge without resurrecting deleted items
        const mergedEmps = this.deduplicateEmployees(this.mergeLists(dedupedCloud, filteredLocal));
        this.safeSetItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(mergedEmps));

        // Push local employees missing in cloud ONLY if they are not in deletedIds
        mergedEmps.forEach(emp => {
          const cleanUser = emp.username?.trim().toLowerCase().replace(/\s+/g, '');
          const isDeleted = deletedIds.has(emp.id) || (cleanUser && deletedIds.has(cleanUser));
          if (!isDeleted && !dedupedCloud.some(c => c.id === emp.id)) {
            this.syncToCloud('employees', emp.id, emp);
          }
        });
      } else {
        // Seed local employees to Firestore if empty, filtering out deleted ones
        const validLocal = localEmps.filter(e => {
          const cleanUser = e.username?.trim().toLowerCase().replace(/\s+/g, '');
          return !deletedIds.has(e.id) && !(cleanUser && deletedIds.has(cleanUser));
        });
        for (const emp of validLocal) {
          await this.syncToCloud('employees', emp.id, emp);
        }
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
   * Comprehensive fetch for all store collections with smart merging
   */
  public static async syncAllFromCloud(storeId?: string): Promise<boolean> {
    if (!db) return false;
    this.isSyncing = true;
    try {
      await this.syncStoresAndEmployeesFromCloud();

      const currentStoreId = storeId || this.getCurrentUser()?.storeId;
      if (currentStoreId) {
        // 1. Sync inventory
        const invSnap = await getDocs(collection(db, 'inventory_balls'));
        FirestoreTelemetry.recordReads(invSnap.size || 1, 'inventory_balls', 'Sinkronisasi modal stok HPP');
        const localInvRaw = this.safeGetItem(STORAGE_KEYS.INVENTORY);
        const localInv: BallInventory[] = localInvRaw ? JSON.parse(localInvRaw) : DEFAULT_INVENTORY;
        if (!invSnap.empty) {
          const cloudInv: BallInventory[] = [];
          invSnap.forEach(d => cloudInv.push(d.data() as BallInventory));
          const merged = this.mergeLists(cloudInv, localInv);
          this.safeSetItem(STORAGE_KEYS.INVENTORY, JSON.stringify(merged));
          localInv.forEach(i => {
            if (!cloudInv.some(c => c.id === i.id)) {
              this.syncToCloud('inventory_balls', i.id, i);
            }
          });
        } else if (localInv.length > 0) {
          localInv.forEach(i => this.syncToCloud('inventory_balls', i.id, i));
        }

        // 2. Sync attendance
        const attSnap = await getDocs(collection(db, 'attendance'));
        FirestoreTelemetry.recordReads(attSnap.size || 1, 'attendance', 'Sinkronisasi kehadiran shift');
        const localAttRaw = this.safeGetItem(STORAGE_KEYS.ATTENDANCE);
        const localAtt: AttendanceRecord[] = localAttRaw ? JSON.parse(localAttRaw) : [];
        if (!attSnap.empty) {
          const cloudAtt: AttendanceRecord[] = [];
          attSnap.forEach(d => cloudAtt.push(d.data() as AttendanceRecord));
          const merged = this.mergeLists(cloudAtt, localAtt);
          this.safeSetItem(STORAGE_KEYS.ATTENDANCE, JSON.stringify(merged));
          localAtt.forEach(a => {
            if (!cloudAtt.some(c => c.id === a.id)) {
              this.syncToCloud('attendance', a.id, a);
            }
          });
        }

        // 3. Sync sales (timestamp-aware conflict resolution + tombstone enforcement)
        const salesSnap = await getDocs(collection(db, 'sales'));
        FirestoreTelemetry.recordReads(salesSnap.size || 1, 'sales', 'Sinkronisasi transaksi penjualan');
        const cloudSaleDocs: Array<{ docId: string; ref: any; data: SalesRecord }> = [];
        salesSnap.forEach(d => {
          cloudSaleDocs.push({
            docId: d.id,
            ref: d.ref,
            data: d.data() as SalesRecord,
          });
        });
        this.reconcileSalesWithCloud(cloudSaleDocs, { isServerConfirmed: true });

        // 4. Sync returns
        const returnsSnap = await getDocs(collection(db, 'returns'));
        FirestoreTelemetry.recordReads(returnsSnap.size || 1, 'returns', 'Sinkronisasi data retur');
        const localRetRaw = this.safeGetItem(STORAGE_KEYS.RETURNS);
        const localRet: ReturnRecord[] = localRetRaw ? JSON.parse(localRetRaw) : [];
        if (!returnsSnap.empty) {
          const cloudRet: ReturnRecord[] = [];
          returnsSnap.forEach(d => cloudRet.push(d.data() as ReturnRecord));
          const merged = this.mergeLists(cloudRet, localRet);
          this.safeSetItem(STORAGE_KEYS.RETURNS, JSON.stringify(merged));
          localRet.forEach(r => {
            if (!cloudRet.some(c => c.id === r.id)) {
              this.syncToCloud('returns', r.id, r);
            }
          });
        }

        // 5. Sync ads & coins
        const adsSnap = await getDocs(collection(db, 'ads_coins'));
        FirestoreTelemetry.recordReads(adsSnap.size || 1, 'ads_coins', 'Sinkronisasi deposit iklan & koin');
        const localAdsRaw = this.safeGetItem(STORAGE_KEYS.ADS_COINS);
        const localAds: AdsCoinDeposit[] = localAdsRaw ? JSON.parse(localAdsRaw) : [];
        if (!adsSnap.empty) {
          const cloudAds: AdsCoinDeposit[] = [];
          adsSnap.forEach(d => cloudAds.push(d.data() as AdsCoinDeposit));
          const merged = this.mergeLists(cloudAds, localAds);
          this.safeSetItem(STORAGE_KEYS.ADS_COINS, JSON.stringify(merged));
          localAds.forEach(a => {
            if (!cloudAds.some(c => c.id === a.id)) {
              this.syncToCloud('ads_coins', a.id, a);
            }
          });
        }

        // 6. Sync cashflow
        const cashflowSnap = await getDocs(collection(db, 'cashflow'));
        FirestoreTelemetry.recordReads(cashflowSnap.size || 1, 'cashflow', 'Sinkronisasi arus kas');
        const localCashRaw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
        const localCash: CashflowRecord[] = localCashRaw ? JSON.parse(localCashRaw) : [];
        if (!cashflowSnap.empty) {
          const cloudCash: CashflowRecord[] = [];
          cashflowSnap.forEach(d => cloudCash.push(d.data() as CashflowRecord));
          const merged = this.mergeLists(cloudCash, localCash);
          this.safeSetItem(STORAGE_KEYS.CASHFLOW, JSON.stringify(merged));
          localCash.forEach(c => {
            if (!cloudCash.some(cloud => cloud.id === c.id)) {
              this.syncToCloud('cashflow', c.id, c);
            }
          });
        }

        // 7. Sync steam sortir
        const steamSnap = await getDocs(collection(db, 'steam_sortir'));
        FirestoreTelemetry.recordReads(steamSnap.size || 1, 'steam_sortir', 'Sinkronisasi sortir & steam');
        const localSteamRaw = this.safeGetItem(STORAGE_KEYS.STEAM_SORTIR);
        const localSteam: SteamSortirRecord[] = localSteamRaw ? JSON.parse(localSteamRaw) : [];
        if (!steamSnap.empty) {
          const cloudSteam: SteamSortirRecord[] = [];
          steamSnap.forEach(d => cloudSteam.push(d.data() as SteamSortirRecord));
          const merged = this.mergeLists(cloudSteam, localSteam);
          this.safeSetItem(STORAGE_KEYS.STEAM_SORTIR, JSON.stringify(merged));
          localSteam.forEach(s => {
            if (!cloudSteam.some(c => c.id === s.id)) {
              this.syncToCloud('steam_sortir', s.id, s);
            }
          });
        }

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

  /**
   * Set up real-time Firebase Firestore listeners (onSnapshot)
   * This automatically receives real-time updates when any device creates or changes data.
   */
  public static startRealtimeSync(storeId?: string): () => void {
    if (!db) return () => {};

    // Clear existing listeners to prevent duplicates
    this.stopRealtimeSync();

    try {
      // 1. Realtime listener for Stores
      const unsubStores = onSnapshot(collection(db, 'stores'), (snapshot) => {
        const changes = snapshot.docChanges().length;
        if (changes > 0) FirestoreTelemetry.recordReads(changes, 'stores', 'Pembaruan realtime Toko');
        const cloudStores: StoreAccount[] = [];
        snapshot.forEach(docSnap => cloudStores.push(docSnap.data() as StoreAccount));
        const localStores = this.getStores();
        const merged = this.mergeLists(cloudStores, localStores);
        this.safeSetItem(STORAGE_KEYS.STORES, JSON.stringify(merged));
        this.notifyListeners('stores');
        this.notifyListeners('stores_and_employees');
      }, (err) => console.warn('Realtime stores listener notice:', err));
      this.activeUnsubscribes.push(unsubStores);

      // 2. Realtime listener for Employees (filtered by tombstones & deduplicated)
      const unsubEmployees = onSnapshot(collection(db, 'employees'), (snapshot) => {
        const changes = snapshot.docChanges().length;
        if (changes > 0) FirestoreTelemetry.recordReads(changes, 'employees', 'Pembaruan realtime Pegawai');
        const cloudEmps: Employee[] = [];
        const deletedIds = this.getDeletedEmployeeIds();

        snapshot.forEach(docSnap => {
          const emp = docSnap.data() as Employee;
          if (emp && emp.id) {
            const cleanUser = emp.username?.trim().toLowerCase().replace(/\s+/g, '');
            if (deletedIds.has(emp.id) || (cleanUser && deletedIds.has(cleanUser))) {
              this.deleteFromCloud('employees', docSnap.id);
            } else {
              cloudEmps.push(emp);
            }
          }
        });

        const deduped = this.deduplicateEmployees(cloudEmps);
        this.safeSetItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(deduped));
        this.notifyListeners('employees');
        this.notifyListeners('stores_and_employees');
      }, (err) => console.warn('Realtime employees listener notice:', err));
      this.activeUnsubscribes.push(unsubEmployees);

      // 3. Realtime listener for Sales
      const unsubSales = onSnapshot(collection(db, 'sales'), (snapshot) => {
        const changes = snapshot.docChanges().length;
        if (changes > 0) FirestoreTelemetry.recordReads(changes, 'sales', 'Pembaruan realtime Penjualan');
        const cloudSaleDocs: Array<{ docId: string; ref: any; data: SalesRecord }> = [];
        snapshot.forEach(docSnap => {
          cloudSaleDocs.push({
            docId: docSnap.id,
            ref: docSnap.ref,
            data: docSnap.data() as SalesRecord,
          });
        });
        this.reconcileSalesWithCloud(cloudSaleDocs, {
          isServerConfirmed: !snapshot.metadata.fromCache,
        });
        this.notifyListeners('sales');
        this.notifyListeners('all');
      }, (err) => console.warn('Realtime sales listener notice:', err));
      this.activeUnsubscribes.push(unsubSales);

      // 4. Realtime listener for Inventory
      const unsubInventory = onSnapshot(collection(db, 'inventory_balls'), (snapshot) => {
        const changes = snapshot.docChanges().length;
        if (changes > 0) FirestoreTelemetry.recordReads(changes, 'inventory_balls', 'Pembaruan realtime Stok HPP');
        const cloudInv: BallInventory[] = [];
        snapshot.forEach(docSnap => cloudInv.push(docSnap.data() as BallInventory));
        const localRaw = this.safeGetItem(STORAGE_KEYS.INVENTORY);
        const localInv: BallInventory[] = localRaw ? JSON.parse(localRaw) : [];
        const merged = this.mergeLists(cloudInv, localInv);
        this.safeSetItem(STORAGE_KEYS.INVENTORY, JSON.stringify(merged));
        this.notifyListeners('inventory');
        this.notifyListeners('all');
      }, (err) => console.warn('Realtime inventory listener notice:', err));
      this.activeUnsubscribes.push(unsubInventory);

      // 5. Realtime listener for Attendance
      const unsubAttendance = onSnapshot(collection(db, 'attendance'), (snapshot) => {
        const changes = snapshot.docChanges().length;
        if (changes > 0) FirestoreTelemetry.recordReads(changes, 'attendance', 'Pembaruan realtime Kehadiran');
        const cloudAtt: AttendanceRecord[] = [];
        snapshot.forEach(docSnap => cloudAtt.push(docSnap.data() as AttendanceRecord));
        const localRaw = this.safeGetItem(STORAGE_KEYS.ATTENDANCE);
        const localAtt: AttendanceRecord[] = localRaw ? JSON.parse(localRaw) : [];
        const merged = this.mergeLists(cloudAtt, localAtt);
        this.safeSetItem(STORAGE_KEYS.ATTENDANCE, JSON.stringify(merged));
        this.notifyListeners('attendance');
        this.notifyListeners('all');
      }, (err) => console.warn('Realtime attendance listener notice:', err));
      this.activeUnsubscribes.push(unsubAttendance);

      // 6. Realtime listener for Returns
      const unsubReturns = onSnapshot(collection(db, 'returns'), (snapshot) => {
        const changes = snapshot.docChanges().length;
        if (changes > 0) FirestoreTelemetry.recordReads(changes, 'returns', 'Pembaruan realtime Retur');
        const cloudRet: ReturnRecord[] = [];
        snapshot.forEach(docSnap => cloudRet.push(docSnap.data() as ReturnRecord));
        const localRaw = this.safeGetItem(STORAGE_KEYS.RETURNS);
        const localRet: ReturnRecord[] = localRaw ? JSON.parse(localRaw) : [];
        const merged = this.mergeLists(cloudRet, localRet);
        this.safeSetItem(STORAGE_KEYS.RETURNS, JSON.stringify(merged));
        this.notifyListeners('returns');
        this.notifyListeners('all');
      }, (err) => console.warn('Realtime returns listener notice:', err));
      this.activeUnsubscribes.push(unsubReturns);

      // 7. Realtime listener for Ads & Coins
      const unsubAds = onSnapshot(collection(db, 'ads_coins'), (snapshot) => {
        const changes = snapshot.docChanges().length;
        if (changes > 0) FirestoreTelemetry.recordReads(changes, 'ads_coins', 'Pembaruan realtime Iklan & Koin');
        const cloudAds: AdsCoinDeposit[] = [];
        snapshot.forEach(docSnap => cloudAds.push(docSnap.data() as AdsCoinDeposit));
        const localRaw = this.safeGetItem(STORAGE_KEYS.ADS_COINS);
        const localAds: AdsCoinDeposit[] = localRaw ? JSON.parse(localRaw) : [];
        const merged = this.mergeLists(cloudAds, localAds);
        this.safeSetItem(STORAGE_KEYS.ADS_COINS, JSON.stringify(merged));
        this.notifyListeners('ads_coins');
        this.notifyListeners('all');
      }, (err) => console.warn('Realtime ads_coins listener notice:', err));
      this.activeUnsubscribes.push(unsubAds);

      // 8. Realtime listener for Cashflow
      const unsubCashflow = onSnapshot(collection(db, 'cashflow'), (snapshot) => {
        const changes = snapshot.docChanges().length;
        if (changes > 0) FirestoreTelemetry.recordReads(changes, 'cashflow', 'Pembaruan realtime Arus Kas');
        const cloudCash: CashflowRecord[] = [];
        snapshot.forEach(docSnap => cloudCash.push(docSnap.data() as CashflowRecord));
        const localRaw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
        const localCash: CashflowRecord[] = localRaw ? JSON.parse(localRaw) : [];
        const merged = this.mergeLists(cloudCash, localCash);
        this.safeSetItem(STORAGE_KEYS.CASHFLOW, JSON.stringify(merged));
        this.notifyListeners('cashflow');
        this.notifyListeners('all');
      }, (err) => console.warn('Realtime cashflow listener notice:', err));
      this.activeUnsubscribes.push(unsubCashflow);

      // 9. Realtime listener for Steam & Sortir
      const unsubSteam = onSnapshot(collection(db, 'steam_sortir'), (snapshot) => {
        const changes = snapshot.docChanges().length;
        if (changes > 0) FirestoreTelemetry.recordReads(changes, 'steam_sortir', 'Pembaruan realtime Steam & Sortir');
        const cloudSteam: SteamSortirRecord[] = [];
        snapshot.forEach(docSnap => cloudSteam.push(docSnap.data() as SteamSortirRecord));
        const localRaw = this.safeGetItem(STORAGE_KEYS.STEAM_SORTIR);
        const localSteam: SteamSortirRecord[] = localRaw ? JSON.parse(localRaw) : [];
        const merged = this.mergeLists(cloudSteam, localSteam);
        this.safeSetItem(STORAGE_KEYS.STEAM_SORTIR, JSON.stringify(merged));
        this.notifyListeners('steam_sortir');
        this.notifyListeners('all');
      }, (err) => console.warn('Realtime steam_sortir listener notice:', err));
      this.activeUnsubscribes.push(unsubSteam);

      // 10. Realtime listener for Announcements
      const unsubAnnounce = onSnapshot(collection(db, 'announcements'), (snapshot) => {
        const changes = snapshot.docChanges().length;
        if (changes > 0) FirestoreTelemetry.recordReads(changes, 'announcements', 'Pembaruan realtime Pengumuman');
        const cloudAnn: StoreAnnouncement[] = [];
        snapshot.forEach(docSnap => cloudAnn.push(docSnap.data() as StoreAnnouncement));
        const localRaw = this.safeGetItem(STORAGE_KEYS.ANNOUNCEMENTS);
        const localAnn: StoreAnnouncement[] = localRaw ? JSON.parse(localRaw) : [];
        const merged = this.mergeLists(cloudAnn, localAnn);
        this.safeSetItem(STORAGE_KEYS.ANNOUNCEMENTS, JSON.stringify(merged));
        this.notifyListeners('announcements');
      }, (err) => console.warn('Realtime announcements listener notice:', err));
      this.activeUnsubscribes.push(unsubAnnounce);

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
    if (!raw) {
      this.saveStores([DEFAULT_STORE]);
      return [DEFAULT_STORE];
    }
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : [DEFAULT_STORE];
    } catch {
      return [DEFAULT_STORE];
    }
  }

  static saveStores(stores: StoreAccount[]) {
    this.safeSetItem(STORAGE_KEYS.STORES, JSON.stringify(stores));
    stores.forEach(st => this.syncToCloud('stores', st.id, st));
    this.notifyListeners('stores');
  }

  static updateStore(updatedStore: StoreAccount) {
    const stores = this.getStores();
    const idx = stores.findIndex(s => s.id === updatedStore.id);
    if (idx !== -1) {
      stores[idx] = updatedStore;
    } else {
      stores.push(updatedStore);
    }
    this.saveStores(stores);
    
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

  static deleteStore(storeId: string) {
    const stores = this.getStores().filter(s => s.id !== storeId);
    this.saveStores(stores);
    this.deleteFromCloud('stores', storeId);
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
      // If this user is an employee, update in employees list
      if (!current.isOwner) {
        const employees = this.getEmployees(current.storeId);
        const empIdx = employees.findIndex(e => e.id === current.id || e.username === current.username);
        if (empIdx !== -1) {
          employees[empIdx] = {
            ...employees[empIdx],
            name: updates.name || employees[empIdx].name,
            avatarUrl: updates.avatarUrl !== undefined ? updates.avatarUrl : employees[empIdx].avatarUrl,
            whatsapp: updates.whatsapp !== undefined ? updates.whatsapp : employees[empIdx].whatsapp,
            bio: updates.bio !== undefined ? updates.bio : employees[empIdx].bio,
          };
          this.saveEmployees(employees);
        }
      } else {
        // If owner, persist owner profile in user profiles cache & sync
        const rawProfiles = this.safeGetItem(STORAGE_KEYS.USER_PROFILES);
        const profiles = rawProfiles ? JSON.parse(rawProfiles) : {};
        profiles[current.id] = { ...profiles[current.id], ...updates };
        this.safeSetItem(STORAGE_KEYS.USER_PROFILES, JSON.stringify(profiles));
        this.syncToCloud('stores', current.storeId, {
          ...this.getStoreById(current.storeId),
          ownerProfile: updates,
        });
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
      const all: StoreAnnouncement[] = JSON.parse(raw);
      // Filter out any previous mock defaults and return only store announcements created by owner
      return all.filter(a => a.storeId === storeId && !a.id.startsWith('ann-default-'));
    } catch {
      return [];
    }
  }

  static saveAnnouncements(announcements: StoreAnnouncement[]) {
    const storeId = this.getCurrentUser()?.storeId;
    const raw = this.safeGetItem(STORAGE_KEYS.ANNOUNCEMENTS);
    let all: StoreAnnouncement[] = raw ? JSON.parse(raw) : [];
    if (storeId) {
      all = all.filter(a => a.storeId !== storeId).concat(announcements);
    } else {
      all = announcements;
    }
    this.safeSetItem(STORAGE_KEYS.ANNOUNCEMENTS, JSON.stringify(all));
    announcements.forEach(a => this.syncToCloud('announcements', a.id, a));
    this.notifyListeners('announcements');
  }

  static addOrUpdateAnnouncement(item: StoreAnnouncement) {
    const list = this.getAnnouncements(item.storeId);
    const idx = list.findIndex(a => a.id === item.id);
    if (idx !== -1) {
      list[idx] = item;
    } else {
      list.unshift(item);
    }
    this.saveAnnouncements(list);
  }

  static deleteAnnouncement(id: string, storeId: string) {
    const list = this.getAnnouncements(storeId).filter(a => a.id !== id);
    this.saveAnnouncements(list);
    this.deleteFromCloud('announcements', id);
  }

  static getActiveAnnouncements(storeId: string): StoreAnnouncement[] {
    return this.getAnnouncements(storeId).filter(a => a.isActive);
  }

  // EMPLOYEES
  private static getAllEmployeesRaw(): Employee[] {
    const raw = this.safeGetItem(STORAGE_KEYS.EMPLOYEES);
    const deletedIds = this.getDeletedEmployeeIds();
    let all: Employee[] = [];

    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw);
        all = Array.isArray(parsed) ? parsed : [];
      } catch {
        all = [];
      }
    } else {
      // First boot default demo data
      all = DEFAULT_EMPLOYEES.filter(e => !deletedIds.has(e.id));
      this.safeSetItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(all));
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
    const filtered = all.filter(e => {
      if (e.storeId !== storeId) return false;
      const cleanUser = e.username?.trim().toLowerCase().replace(/\s+/g, '');
      return !deletedIds.has(e.id) && !(cleanUser && deletedIds.has(cleanUser));
    });
    return this.deduplicateEmployees(filtered);
  }

  static saveEmployees(employees: Employee[]) {
    const deletedIds = this.getDeletedEmployeeIds();
    const cleanList = this.deduplicateEmployees(
      employees.filter(e => {
        if (!e || !e.id) return false;
        const cleanUser = e.username?.trim().toLowerCase().replace(/\s+/g, '');
        return !deletedIds.has(e.id) && !(cleanUser && deletedIds.has(cleanUser));
      })
    );

    this.safeSetItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(cleanList));
    cleanList.forEach(emp => this.syncToCloud('employees', emp.id, emp));
    this.notifyListeners('employees');
    this.notifyListeners('stores_and_employees');
  }

  static addOrUpdateEmployee(emp: Employee) {
    const raw = this.safeGetItem(STORAGE_KEYS.EMPLOYEES);
    let all: Employee[] = raw ? JSON.parse(raw) : [];
    const cleanUser = emp.username?.trim().toLowerCase().replace(/\s+/g, '');

    // Clear tombstone if re-registering
    this.clearDeletedEmployeeId(emp.id, cleanUser);

    // Look up by ID or by (storeId + username) to prevent duplicate entries
    const idx = all.findIndex(e => 
      e.id === emp.id || 
      (cleanUser && e.storeId === emp.storeId && e.username?.trim().toLowerCase().replace(/\s+/g, '') === cleanUser)
    );

    if (idx !== -1) {
      // Retain the existing ID to avoid generating multiple docs in Firestore
      emp.id = all[idx].id;
      all[idx] = emp;
    } else {
      all.push(emp);
    }

    const deduped = this.deduplicateEmployees(all);
    this.safeSetItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(deduped));
    this.syncToCloud('employees', emp.id, emp);
    this.notifyListeners('employees');
    this.notifyListeners('stores_and_employees');
  }

  static async deleteEmployee(id: string): Promise<boolean> {
    const raw = this.safeGetItem(STORAGE_KEYS.EMPLOYEES);
    let all: Employee[] = raw ? JSON.parse(raw) : [];
    const target = all.find(e => e.id === id);
    const targetUsername = target?.username?.trim().toLowerCase().replace(/\s+/g, '');
    const targetStoreId = target?.storeId;

    // 1. Record tombstone immediately so neither onSnapshot nor syncFromCloud will resurrect it
    this.recordDeletedEmployeeId(id, targetUsername);

    // 2. Filter local list by ID and matching username in this store
    all = all.filter(e => {
      if (e.id === id) return false;
      const u = e.username?.trim().toLowerCase().replace(/\s+/g, '');
      if (targetUsername && targetStoreId && e.storeId === targetStoreId && u === targetUsername) {
        return false;
      }
      return true;
    });

    const deduped = this.deduplicateEmployees(all);
    this.safeSetItem(STORAGE_KEYS.EMPLOYEES, JSON.stringify(deduped));
    this.notifyListeners('employees');
    this.notifyListeners('stores_and_employees');

    // 3. Delete from Firestore cloud
    await this.deleteFromCloud('employees', id);

    // 4. Also delete any duplicate docs in Firestore that shared this username & storeId
    if (db && targetUsername && targetStoreId) {
      try {
        const q = query(
          collection(db, 'employees'), 
          where('storeId', '==', targetStoreId),
          where('username', '==', targetUsername)
        );
        const snap = await getDocs(q);
        for (const docSnap of snap.docs) {
          await deleteDoc(doc(db, 'employees', docSnap.id));
        }
      } catch (err) {
        console.warn('Delete duplicate employee cloud records notice:', err);
      }
    }

    return true;
  }

  // INVENTORY (BALL MODAL & STOK)
  static getInventory(storeId: string): BallInventory[] {
    const raw = this.safeGetItem(STORAGE_KEYS.INVENTORY);
    let all: BallInventory[] = raw ? JSON.parse(raw) : DEFAULT_INVENTORY;
    if (!raw) {
      this.saveInventory(all);
    }
    return all.filter(i => i.storeId === storeId);
  }

  static saveInventory(list: BallInventory[]) {
    this.safeSetItem(STORAGE_KEYS.INVENTORY, JSON.stringify(list));
    list.forEach(inv => {
      this.syncToCloud('inventory_balls', inv.id, inv);
      this.syncInventoryModalToCashflow(inv);
    });
    this.notifyListeners('inventory');
  }

  static addInventory(inv: BallInventory) {
    const raw = this.safeGetItem(STORAGE_KEYS.INVENTORY);
    let all: BallInventory[] = raw ? JSON.parse(raw) : DEFAULT_INVENTORY;
    all.unshift(inv);
    this.saveInventory(all);
    this.syncToCloud('inventory_balls', inv.id, inv);
    this.syncInventoryModalToCashflow(inv);
  }

  static updateInventory(inv: BallInventory) {
    const raw = this.safeGetItem(STORAGE_KEYS.INVENTORY);
    let all: BallInventory[] = raw ? JSON.parse(raw) : [];
    const idx = all.findIndex(i => i.id === inv.id);
    if (idx !== -1) {
      all[idx] = inv;
    } else {
      all.unshift(inv);
    }
    this.saveInventory(all);
    this.syncToCloud('inventory_balls', inv.id, inv);
    this.syncInventoryModalToCashflow(inv);
  }

  static deleteInventory(id: string) {
    const raw = this.safeGetItem(STORAGE_KEYS.INVENTORY);
    let all: BallInventory[] = raw ? JSON.parse(raw) : [];
    all = all.filter(i => i.id !== id);
    this.saveInventory(all);
    this.deleteFromCloud('inventory_balls', id);
    this.removeInventoryModalFromCashflow(id);
  }

  // ATTENDANCE
  static getAttendance(storeId: string): AttendanceRecord[] {
    const raw = this.safeGetItem(STORAGE_KEYS.ATTENDANCE);
    const all: AttendanceRecord[] = raw ? JSON.parse(raw) : [];
    return all.filter(a => a.storeId === storeId);
  }

  static addAttendance(att: AttendanceRecord) {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.ATTENDANCE);
      let all: AttendanceRecord[] = raw ? JSON.parse(raw) : [];
      all.unshift(att);
      this.safeSetItem(STORAGE_KEYS.ATTENDANCE, JSON.stringify(all));
      this.syncToCloud('attendance', att.id, att);
      this.notifyListeners('attendance');
      return true;
    } catch (e) {
      console.error('Error in addAttendance:', e);
      return false;
    }
  }

  static updateAttendance(att: AttendanceRecord) {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.ATTENDANCE);
      let all: AttendanceRecord[] = raw ? JSON.parse(raw) : [];
      const idx = all.findIndex(a => a.id === att.id);
      if (idx !== -1) {
        all[idx] = att;
      } else {
        all.unshift(att);
      }
      this.safeSetItem(STORAGE_KEYS.ATTENDANCE, JSON.stringify(all));
      this.syncToCloud('attendance', att.id, att);
      this.notifyListeners('attendance');
      return true;
    } catch (e) {
      console.error('Error in updateAttendance:', e);
      return false;
    }
  }

  static deleteAttendance(id: string) {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.ATTENDANCE);
      let all: AttendanceRecord[] = raw ? JSON.parse(raw) : [];
      all = all.filter(a => a.id !== id);
      this.safeSetItem(STORAGE_KEYS.ATTENDANCE, JSON.stringify(all));
      this.deleteFromCloud('attendance', id);
      this.notifyListeners('attendance');
      return true;
    } catch (e) {
      console.error('Error in deleteAttendance:', e);
      return false;
    }
  }

  // SALES
  static getSales(storeId: string): SalesRecord[] {
    const raw = this.safeGetItem(STORAGE_KEYS.SALES);
    if (!raw) return [];
    try {
      const all: SalesRecord[] = JSON.parse(raw);
      if (!Array.isArray(all)) return [];
      const deletedIds = this.getDeletedSaleIds();
      return all.filter(s => s && s.storeId === storeId && !s.isDeleted && !deletedIds.has(s.id));
    } catch {
      return [];
    }
  }

  static addSale(sale: SalesRecord) {
    try {
      this.clearDeletedSaleId(sale.id);
      const pendingDeletes = this.getPendingSaleDeletes();
      if (sale.id in pendingDeletes) {
        delete pendingDeletes[sale.id];
        this.savePendingSaleDeletes(pendingDeletes);
      }

      const nowIso = new Date().toISOString();
      const stampedSale: SalesRecord = {
        ...sale,
        createdAt: sale.createdAt || nowIso,
        updatedAt: sale.updatedAt || nowIso,
        isDeleted: false,
      };
      delete stampedSale.deletedAt;

      const raw = this.safeGetItem(STORAGE_KEYS.SALES);
      let all: SalesRecord[] = raw ? JSON.parse(raw) : [];
      const deletedIds = this.getDeletedSaleIds();
      all = all.filter(s => s && s.id !== stampedSale.id && !s.isDeleted && !deletedIds.has(s.id));
      all.unshift(stampedSale);
      this.safeSetItem(STORAGE_KEYS.SALES, JSON.stringify(all));

      const adds = this.getPendingSaleAdds();
      adds.add(stampedSale.id);
      this.savePendingSaleAdds(adds);

      const updates = this.getPendingSaleUpdates();
      updates[stampedSale.id] = stampedSale;
      this.savePendingSaleUpdates(updates);

      this.syncSaleToCloud(stampedSale);
      this.notifyListeners('sales');
      return true;
    } catch (e) {
      console.error('Error in addSale:', e);
      return false;
    }
  }

  static updateSale(sale: SalesRecord) {
    try {
      this.clearDeletedSaleId(sale.id);
      const pendingDeletes = this.getPendingSaleDeletes();
      if (sale.id in pendingDeletes) {
        delete pendingDeletes[sale.id];
        this.savePendingSaleDeletes(pendingDeletes);
      }

      const raw = this.safeGetItem(STORAGE_KEYS.SALES);
      let all: SalesRecord[] = raw ? JSON.parse(raw) : [];
      const idx = all.findIndex(s => s && s.id === sale.id);
      const prevRecord = idx !== -1 ? all[idx] : undefined;
      const pendingUpdates = this.getPendingSaleUpdates();
      const prevPending = pendingUpdates[sale.id];

      const prevMaxTs = Math.max(
        this.getSaleTimestampMs(prevRecord),
        this.getSaleTimestampMs(prevPending),
        this.getSaleTimestampMs(sale)
      );
      const nextUpdatedAt = new Date(Math.max(Date.now(), prevMaxTs + 1)).toISOString();

      const stampedSale: SalesRecord = {
        ...sale,
        createdAt: sale.createdAt || prevRecord?.createdAt || nextUpdatedAt,
        updatedAt: nextUpdatedAt,
        isDeleted: false,
      };
      delete stampedSale.deletedAt;

      if (idx !== -1) {
        all[idx] = stampedSale;
      } else {
        all.unshift(stampedSale);
      }
      this.safeSetItem(STORAGE_KEYS.SALES, JSON.stringify(all));

      pendingUpdates[stampedSale.id] = stampedSale;
      this.savePendingSaleUpdates(pendingUpdates);

      this.syncSaleToCloud(stampedSale);
      this.notifyListeners('sales');
      return true;
    } catch (e) {
      console.error('Error in updateSale:', e);
      return false;
    }
  }

  static deleteSale(id: string) {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.SALES);
      let all: SalesRecord[] = raw ? JSON.parse(raw) : [];
      const target = all.find(s => s && s.id === id);

      const prevDeletedMap = this.getDeletedSaleMap();
      const prevTs = Math.max(
        prevDeletedMap[id] ? Date.parse(prevDeletedMap[id]) || 0 : 0,
        this.getSaleTimestampMs(target)
      );
      const deletedAt = new Date(Math.max(Date.now(), prevTs + 1)).toISOString();

      this.recordDeletedSaleId(id, deletedAt);

      const pendingAdds = this.getPendingSaleAdds();
      if (pendingAdds.delete(id)) {
        this.savePendingSaleAdds(pendingAdds);
      }

      const pendingUpdates = this.getPendingSaleUpdates();
      if (id in pendingUpdates) {
        delete pendingUpdates[id];
        this.savePendingSaleUpdates(pendingUpdates);
      }

      const pendingDeletes = this.getPendingSaleDeletes();
      pendingDeletes[id] = deletedAt;
      this.savePendingSaleDeletes(pendingDeletes);

      const synced = this.getSyncedSaleIds();
      if (synced.delete(id)) {
        this.saveSyncedSaleIds(synced);
      }

      all = all.filter(s => s && s.id !== id);
      this.safeSetItem(STORAGE_KEYS.SALES, JSON.stringify(all));

      this.syncSaleDeletionToCloud(id, target?.storeId, deletedAt);
      this.notifyListeners('sales');
      return true;
    } catch (e) {
      console.error('Error in deleteSale:', e);
      return false;
    }
  }

  static async deleteAllSales(storeId: string): Promise<boolean> {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.SALES);
      let all: SalesRecord[] = raw ? JSON.parse(raw) : [];
      const toDelete = all.filter(s => s && s.storeId === storeId);
      const deletedAt = new Date().toISOString();

      const pendingAdds = this.getPendingSaleAdds();
      const pendingUpdates = this.getPendingSaleUpdates();
      const pendingDeletes = this.getPendingSaleDeletes();
      const synced = this.getSyncedSaleIds();

      const idsToDelete = new Set<string>();
      toDelete.forEach(item => {
        if (!item?.id) return;
        idsToDelete.add(item.id);
        this.recordDeletedSaleId(item.id, deletedAt);
        pendingAdds.delete(item.id);
        delete pendingUpdates[item.id];
        pendingDeletes[item.id] = deletedAt;
        synced.delete(item.id);
      });

      all = all.filter(s => s && s.storeId !== storeId);
      this.safeSetItem(STORAGE_KEYS.SALES, JSON.stringify(all));
      this.savePendingSaleAdds(pendingAdds);
      this.savePendingSaleUpdates(pendingUpdates);
      this.savePendingSaleDeletes(pendingDeletes);
      this.saveSyncedSaleIds(synced);

      // Query cloud to capture any store sales not yet in local list
      if (db) {
        try {
          const snap = await getDocs(query(collection(db, 'sales'), where('storeId', '==', storeId)));
          snap.docs.forEach(docItem => {
            const data = docItem.data() as SalesRecord;
            const resolvedId = data?.id || docItem.id;
            if (resolvedId) {
              idsToDelete.add(resolvedId);
              this.recordDeletedSaleId(resolvedId, deletedAt);
              pendingDeletes[resolvedId] = deletedAt;
            }
          });
          this.savePendingSaleDeletes(pendingDeletes);
        } catch (cloudErr) {
          console.warn('Cloud batch query notice:', cloudErr);
        }
      }

      for (const id of idsToDelete) {
        await this.syncSaleDeletionToCloud(id, storeId, deletedAt);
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
    const all: ReturnRecord[] = raw ? JSON.parse(raw) : [];
    return all.filter(r => r.storeId === storeId);
  }

  static addReturn(ret: ReturnRecord) {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.RETURNS);
      let all: ReturnRecord[] = raw ? JSON.parse(raw) : [];
      all.unshift(ret);
      this.safeSetItem(STORAGE_KEYS.RETURNS, JSON.stringify(all));
      this.syncToCloud('returns', ret.id, ret);
      this.notifyListeners('returns');
      return true;
    } catch (e) {
      console.error('Error in addReturn:', e);
      return false;
    }
  }

  static updateReturn(ret: ReturnRecord) {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.RETURNS);
      let all: ReturnRecord[] = raw ? JSON.parse(raw) : [];
      const idx = all.findIndex(r => r.id === ret.id);
      if (idx !== -1) {
        all[idx] = ret;
      } else {
        all.unshift(ret);
      }
      this.safeSetItem(STORAGE_KEYS.RETURNS, JSON.stringify(all));
      this.syncToCloud('returns', ret.id, ret);
      this.notifyListeners('returns');
      return true;
    } catch (e) {
      console.error('Error in updateReturn:', e);
      return false;
    }
  }

  static deleteReturn(id: string) {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.RETURNS);
      let all: ReturnRecord[] = raw ? JSON.parse(raw) : [];
      all = all.filter(r => r.id !== id);
      this.safeSetItem(STORAGE_KEYS.RETURNS, JSON.stringify(all));
      this.deleteFromCloud('returns', id);
      this.notifyListeners('returns');
      return true;
    } catch (e) {
      console.error('Error in deleteReturn:', e);
      return false;
    }
  }

  // Helper to sync Ads & Coin deposits to Cashflow Outflow (biaya top up iklan masuk ke pengeluaran kas riil)
  private static syncAdsDepositToCashflow(item: AdsCoinDeposit) {
    try {
      // Saldo iklan murni yang bisa dipakai belanja adalah item.adsAmount (yang diinput user)
      // Sedangkan uang kas yang keluar adalah adsPaymentCost (adsAmount + 10% + 1000)
      const adsCost = item.adsPaymentCost !== undefined 
        ? item.adsPaymentCost 
        : (item.adsAmount > 0 ? (item.adsAmount + Math.round(item.adsAmount * 0.1) + 1000) : 0);
      const totalAmount = adsCost + (item.coinAmount || 0);
      const cashflowId = `cf-topup-${item.id}`;
      const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
      let all: CashflowRecord[] = raw ? JSON.parse(raw) : [];

      if (totalAmount > 0) {
        const parts: string[] = [];
        if ((item.adsAmount || 0) > 0) {
          parts.push(`Saldo Iklan Rp ${formatNumber(item.adsAmount)} (Bayar Rp ${formatNumber(adsCost)})`);
        }
        if ((item.coinAmount || 0) > 0) {
          parts.push(`Koin Rp ${formatNumber(item.coinAmount)}`);
        }
        const desc = `Top-Up Saldo Iklan & Promosi (${parts.join(', ')})${item.notes ? ` - ${item.notes}` : ''}`.trim();

        const existingIdx = all.findIndex(c => c.id === cashflowId || c.id === `cashflow-topup-${item.id}`);
        const cfRecord: CashflowRecord = {
          id: existingIdx !== -1 ? all[existingIdx].id : cashflowId,
          storeId: item.storeId,
          date: item.date,
          type: 'outflow',
          amount: totalAmount,
          category: 'topup_iklan',
          description: desc,
          recordedBy: 'Sistem Top-Up Saldo',
          createdAt: item.createdAt || new Date().toISOString(),
        };

        if (existingIdx !== -1) {
          all[existingIdx] = cfRecord;
        } else {
          all.unshift(cfRecord);
        }
        this.safeSetItem(STORAGE_KEYS.CASHFLOW, JSON.stringify(all));
        this.syncToCloud('cashflow', cfRecord.id, cfRecord);
        this.notifyListeners('cashflow');
      } else {
        const nextAll = all.filter(c => c.id !== cashflowId && c.id !== `cashflow-topup-${item.id}`);
        if (nextAll.length !== all.length) {
          this.safeSetItem(STORAGE_KEYS.CASHFLOW, JSON.stringify(nextAll));
          this.deleteFromCloud('cashflow', cashflowId);
          this.notifyListeners('cashflow');
        }
      }
    } catch (e) {
      console.error('Error in syncAdsDepositToCashflow:', e);
    }
  }

  private static removeAdsDepositFromCashflow(adDepositId: string) {
    try {
      const cashflowId = `cf-topup-${adDepositId}`;
      const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
      let all: CashflowRecord[] = raw ? JSON.parse(raw) : [];
      const filtered = all.filter(c => c.id !== cashflowId && c.id !== `cashflow-topup-${adDepositId}`);
      if (filtered.length !== all.length) {
        this.safeSetItem(STORAGE_KEYS.CASHFLOW, JSON.stringify(filtered));
        this.deleteFromCloud('cashflow', cashflowId);
        this.notifyListeners('cashflow');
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
      const cashflowOngkirId = `cf-ongkir-${inv.id}`;
      const cashflowSteamId = `cf-steam-${inv.id}`;

      const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
      let all: CashflowRecord[] = raw ? JSON.parse(raw) : [];
      let hasChanges = false;

      // 1. Sync Modal Stok / Ball
      if (modalAmount > 0) {
        const desc = `Modal Ball - ${inv.ballType}${inv.pcsCount ? ` (${formatNumber(inv.pcsCount)} pcs)` : ''}${inv.notes ? ` - ${inv.notes}` : ''}`.trim();
        const existingIdx = all.findIndex(c => c.id === cashflowModalId || c.id === `cashflow-ball-${inv.id}`);
        const cfRecord: CashflowRecord = {
          id: existingIdx !== -1 ? all[existingIdx].id : cashflowModalId,
          storeId: inv.storeId,
          date: inv.date,
          type: 'outflow',
          amount: modalAmount,
          category: 'modal_ball',
          description: desc,
          recordedBy: 'Sistem Modal Stok',
          createdAt: inv.createdAt || new Date().toISOString(),
        };

        if (existingIdx !== -1) {
          all[existingIdx] = cfRecord;
        } else {
          all.unshift(cfRecord);
        }
        this.syncToCloud('cashflow', cfRecord.id, cfRecord);
        hasChanges = true;
      } else {
        const nextAll = all.filter(c => c.id !== cashflowModalId && c.id !== `cashflow-ball-${inv.id}`);
        if (nextAll.length !== all.length) {
          all = nextAll;
          this.deleteFromCloud('cashflow', cashflowModalId);
          hasChanges = true;
        }
      }

      // 2. Sync Ongkir Stok / Ekspedisi (Point 4: otomatis masuk ke riwayat pengeluaran)
      if (shippingAmount > 0) {
        const desc = `Ongkos Kirim Stok / Ekspedisi - ${inv.ballType}`;
        const existingIdx = all.findIndex(c => c.id === cashflowOngkirId);
        const cfRecord: CashflowRecord = {
          id: existingIdx !== -1 ? all[existingIdx].id : cashflowOngkirId,
          storeId: inv.storeId,
          date: inv.date,
          type: 'outflow',
          amount: shippingAmount,
          category: 'ongkir',
          description: desc,
          recordedBy: 'Sistem Modal Stok',
          createdAt: inv.createdAt || new Date().toISOString(),
        };

        if (existingIdx !== -1) {
          all[existingIdx] = cfRecord;
        } else {
          all.unshift(cfRecord);
        }
        this.syncToCloud('cashflow', cfRecord.id, cfRecord);
        hasChanges = true;
      } else {
        const nextAll = all.filter(c => c.id !== cashflowOngkirId);
        if (nextAll.length !== all.length) {
          all = nextAll;
          this.deleteFromCloud('cashflow', cashflowOngkirId);
          hasChanges = true;
        }
      }

      // 3. Sync Biaya Steam & Finishing Stok (Point 4: otomatis masuk ke riwayat pengeluaran)
      if (steamAmount > 0) {
        const desc = `Biaya Steam & Finishing Stok - ${inv.ballType}`;
        const existingIdx = all.findIndex(c => c.id === cashflowSteamId);
        const cfRecord: CashflowRecord = {
          id: existingIdx !== -1 ? all[existingIdx].id : cashflowSteamId,
          storeId: inv.storeId,
          date: inv.date,
          type: 'outflow',
          amount: steamAmount,
          category: 'operasional',
          description: desc,
          recordedBy: 'Sistem Modal Stok',
          createdAt: inv.createdAt || new Date().toISOString(),
        };

        if (existingIdx !== -1) {
          all[existingIdx] = cfRecord;
        } else {
          all.unshift(cfRecord);
        }
        this.syncToCloud('cashflow', cfRecord.id, cfRecord);
        hasChanges = true;
      } else {
        const nextAll = all.filter(c => c.id !== cashflowSteamId);
        if (nextAll.length !== all.length) {
          all = nextAll;
          this.deleteFromCloud('cashflow', cashflowSteamId);
          hasChanges = true;
        }
      }

      if (hasChanges) {
        this.safeSetItem(STORAGE_KEYS.CASHFLOW, JSON.stringify(all));
        this.notifyListeners('cashflow');
      }
    } catch (e) {
      console.error('Error in syncInventoryModalToCashflow:', e);
    }
  }

  public static removeInventoryModalFromCashflow(inventoryId: string) {
    try {
      const cashflowModalId = `cf-modal-${inventoryId}`;
      const cashflowOngkirId = `cf-ongkir-${inventoryId}`;
      const cashflowSteamId = `cf-steam-${inventoryId}`;

      const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
      let all: CashflowRecord[] = raw ? JSON.parse(raw) : [];
      const filtered = all.filter(c => 
        c.id !== cashflowModalId && 
        c.id !== `cashflow-ball-${inventoryId}` &&
        c.id !== cashflowOngkirId &&
        c.id !== cashflowSteamId
      );
      if (filtered.length !== all.length) {
        this.safeSetItem(STORAGE_KEYS.CASHFLOW, JSON.stringify(filtered));
        this.deleteFromCloud('cashflow', cashflowModalId);
        this.deleteFromCloud('cashflow', cashflowOngkirId);
        this.deleteFromCloud('cashflow', cashflowSteamId);
        this.notifyListeners('cashflow');
      }
    } catch (e) {
      console.error('Error in removeInventoryModalFromCashflow:', e);
    }
  }

  // ADS & COINS
  static getAdsCoins(storeId: string): AdsCoinDeposit[] {
    const raw = this.safeGetItem(STORAGE_KEYS.ADS_COINS);
    let all: AdsCoinDeposit[] = raw ? JSON.parse(raw) : DEFAULT_ADS_COIN;
    if (!raw) {
      this.saveAdsCoins(all);
    }
    return all.filter(a => a.storeId === storeId);
  }

  static saveAdsCoins(list: AdsCoinDeposit[]) {
    try {
      this.safeSetItem(STORAGE_KEYS.ADS_COINS, JSON.stringify(list));
      list.forEach(item => {
        this.syncToCloud('ads_coins', item.id, item);
        this.syncAdsDepositToCashflow(item);
      });
      this.notifyListeners('ads_coins');
      return true;
    } catch (e) {
      console.error('Error in saveAdsCoins:', e);
      return false;
    }
  }

  static addAdsCoin(item: AdsCoinDeposit) {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.ADS_COINS);
      let all: AdsCoinDeposit[] = raw ? JSON.parse(raw) : DEFAULT_ADS_COIN;
      all.unshift(item);
      this.safeSetItem(STORAGE_KEYS.ADS_COINS, JSON.stringify(all));
      this.syncToCloud('ads_coins', item.id, item);
      this.syncAdsDepositToCashflow(item);
      this.notifyListeners('ads_coins');
      return true;
    } catch (e) {
      console.error('Error in addAdsCoin:', e);
      return false;
    }
  }

  static deleteAdsCoin(id: string) {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.ADS_COINS);
      let all: AdsCoinDeposit[] = raw ? JSON.parse(raw) : [];
      all = all.filter(a => a.id !== id);
      this.safeSetItem(STORAGE_KEYS.ADS_COINS, JSON.stringify(all));
      this.deleteFromCloud('ads_coins', id);
      this.removeAdsDepositFromCashflow(id);
      this.notifyListeners('ads_coins');
      return true;
    } catch (e) {
      console.error('Error in deleteAdsCoin:', e);
      return false;
    }
  }

  // CASHFLOW
  static getCashflow(storeId: string): CashflowRecord[] {
    const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
    let all: CashflowRecord[] = raw ? JSON.parse(raw) : [];
    
    // Pastikan semua top-up iklan & koin juga tersinkronisasi ke cashflow pengeluaran toko ini
    try {
      const deposits = this.getAdsCoins(storeId);
      let modified = false;
      for (const dep of deposits) {
        const total = (dep.adsAmount || 0) + (dep.coinAmount || 0);
        if (total > 0) {
          const cfId = `cf-topup-${dep.id}`;
          const hasRecord = all.some(c => c.id === cfId || c.id === `cashflow-topup-${dep.id}`);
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

      // Pastikan semua modal ball, ongkir ekspedisi, dan steam otomatis masuk ke cashflow pengeluaran toko ini
      const inventory = this.getInventory(storeId);
      for (const inv of inventory) {
        // 1. Sync Modal Price
        const modalAmount = inv.modalPrice || 0;
        const cfModalId = `cf-modal-${inv.id}`;
        if (modalAmount > 0) {
          const existingIdx = all.findIndex(c => c.id === cfModalId || c.id === `cashflow-ball-${inv.id}`);
          const desc = `Modal Ball - ${inv.ballType}${inv.pcsCount ? ` (${formatNumber(inv.pcsCount)} pcs)` : ''}${inv.notes ? ` - ${inv.notes}` : ''}`.trim();

          if (existingIdx !== -1) {
            if (all[existingIdx].type !== 'outflow' || all[existingIdx].amount !== modalAmount || all[existingIdx].category !== 'modal_ball') {
              all[existingIdx].type = 'outflow';
              all[existingIdx].amount = modalAmount;
              all[existingIdx].category = 'modal_ball';
              all[existingIdx].description = desc;
              this.syncToCloud('cashflow', all[existingIdx].id, all[existingIdx]);
              modified = true;
            }
          } else {
            const newRecord: CashflowRecord = {
              id: cfModalId,
              storeId: inv.storeId,
              date: inv.date,
              type: 'outflow',
              amount: modalAmount,
              category: 'modal_ball',
              description: desc,
              recordedBy: 'Sistem Modal Stok',
              createdAt: inv.createdAt || new Date().toISOString(),
            };
            all.unshift(newRecord);
            this.syncToCloud('cashflow', newRecord.id, newRecord);
            modified = true;
          }
        }

        // 2. Sync Ongkos Kirim Stok / Ekspedisi
        const shippingAmount = inv.shippingCost || 0;
        const cfOngkirId = `cf-ongkir-${inv.id}`;
        if (shippingAmount > 0) {
          const existingOngkirIdx = all.findIndex(c => c.id === cfOngkirId);
          const ongkirDesc = `Ongkos Kirim Stok / Ekspedisi - ${inv.ballType}`;
          if (existingOngkirIdx !== -1) {
            if (all[existingOngkirIdx].type !== 'outflow' || all[existingOngkirIdx].amount !== shippingAmount || all[existingOngkirIdx].category !== 'ongkir') {
              all[existingOngkirIdx].type = 'outflow';
              all[existingOngkirIdx].amount = shippingAmount;
              all[existingOngkirIdx].category = 'ongkir';
              all[existingOngkirIdx].description = ongkirDesc;
              this.syncToCloud('cashflow', all[existingOngkirIdx].id, all[existingOngkirIdx]);
              modified = true;
            }
          } else {
            const newOngkirRecord: CashflowRecord = {
              id: cfOngkirId,
              storeId: inv.storeId,
              date: inv.date,
              type: 'outflow',
              amount: shippingAmount,
              category: 'ongkir',
              description: ongkirDesc,
              recordedBy: 'Sistem Modal Stok',
              createdAt: inv.createdAt || new Date().toISOString(),
            };
            all.unshift(newOngkirRecord);
            this.syncToCloud('cashflow', newOngkirRecord.id, newOngkirRecord);
            modified = true;
          }
        }

        // 3. Sync Steam & Finishing Stok
        const steamAmount = inv.steamCost || 0;
        const cfSteamId = `cf-steam-${inv.id}`;
        if (steamAmount > 0) {
          const existingSteamIdx = all.findIndex(c => c.id === cfSteamId);
          const steamDesc = `Biaya Steam & Finishing Stok - ${inv.ballType}`;
          if (existingSteamIdx !== -1) {
            if (all[existingSteamIdx].type !== 'outflow' || all[existingSteamIdx].amount !== steamAmount) {
              all[existingSteamIdx].type = 'outflow';
              all[existingSteamIdx].amount = steamAmount;
              all[existingSteamIdx].category = 'operasional';
              all[existingSteamIdx].description = steamDesc;
              this.syncToCloud('cashflow', all[existingSteamIdx].id, all[existingSteamIdx]);
              modified = true;
            }
          } else {
            const newSteamRecord: CashflowRecord = {
              id: cfSteamId,
              storeId: inv.storeId,
              date: inv.date,
              type: 'outflow',
              amount: steamAmount,
              category: 'operasional',
              description: steamDesc,
              recordedBy: 'Sistem Modal Stok',
              createdAt: inv.createdAt || new Date().toISOString(),
            };
            all.unshift(newSteamRecord);
            this.syncToCloud('cashflow', newSteamRecord.id, newSteamRecord);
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
      .filter(c => c.storeId === storeId)
      .sort((a, b) => getInputTime(b) - getInputTime(a));
  }

  static addCashflow(c: CashflowRecord) {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
      let all: CashflowRecord[] = raw ? JSON.parse(raw) : [];
      if (!c.createdAt) {
        c.createdAt = new Date().toISOString();
      }
      all.unshift(c);
      this.safeSetItem(STORAGE_KEYS.CASHFLOW, JSON.stringify(all));
      this.syncToCloud('cashflow', c.id, c);
      this.notifyListeners('cashflow');

      // Otomatis sinkronkan konsumsi pribadi kas toko ke total alokasi keuangan pribadi owner
      if (c.type === 'outflow' && c.category === 'konsumsi_pribadi') {
        this.syncKonsumsiPribadiToPersonalAllocation(c.storeId);
      }
      return true;
    } catch (e) {
      console.error('Error in addCashflow:', e);
      return false;
    }
  }

  static updateCashflow(c: CashflowRecord) {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
      let all: CashflowRecord[] = raw ? JSON.parse(raw) : [];
      const idx = all.findIndex(item => item.id === c.id);
      if (idx !== -1) {
        all[idx] = c;
        this.safeSetItem(STORAGE_KEYS.CASHFLOW, JSON.stringify(all));
        this.syncToCloud('cashflow', c.id, c);
        this.notifyListeners('cashflow');

        // Update sinkronisasi konsumsi pribadi ke alokasi keuangan pribadi
        this.syncKonsumsiPribadiToPersonalAllocation(c.storeId);
      }
      return true;
    } catch (e) {
      console.error('Error in updateCashflow:', e);
      return false;
    }
  }

  static deleteCashflow(id: string) {
    try {
      const raw = this.safeGetItem(STORAGE_KEYS.CASHFLOW);
      let all: CashflowRecord[] = raw ? JSON.parse(raw) : [];
      const target = all.find(c => c.id === id);
      all = all.filter(c => c.id !== id);
      this.safeSetItem(STORAGE_KEYS.CASHFLOW, JSON.stringify(all));
      this.deleteFromCloud('cashflow', id);
      this.notifyListeners('cashflow');

      if (target) {
        this.syncKonsumsiPribadiToPersonalAllocation(target.storeId);
      }
      return true;
    } catch (e) {
      console.error('Error in deleteCashflow:', e);
      return false;
    }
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

  static cleanupLegacyPriveExpenses(storeId: string) {
    const raw = this.safeGetItem(STORAGE_KEYS.PERSONAL_EXPENSES);
    if (!raw) return;
    try {
      const all: PersonalExpenseRecord[] = JSON.parse(raw);
      const filtered = all.filter(e => !(e.id.startsWith('pexp-cf-') || (e as any).sourceCashflowId));
      if (filtered.length !== all.length) {
        this.savePersonalExpenses(filtered);
      }
    } catch {
      // ignore
    }
  }

  // ==========================================
  // TAGIHAN & DANA TALANG STORAGE METHODS
  // ==========================================
  static getTagihan(storeId: string): TagihanRecord[] {
    const raw = this.safeGetItem(STORAGE_KEYS.TAGIHAN);
    let all: TagihanRecord[] = raw ? JSON.parse(raw) : [];

    // Auto-sync kasbon from cashflow to tagihan if not already present
    try {
      const cashflow = this.getCashflow(storeId);
      const kasbonCashflows = cashflow.filter(c => 
        c.type === 'outflow' && 
        (c.category === 'gaji_pegawai' || c.category === 'gaji') && 
        c.paymentType === 'kasbon'
      );
      let updated = false;
      kasbonCashflows.forEach(cf => {
        const exists = all.some(t => t.sourceRefId === cf.id || t.id === `tagihan-cf-${cf.id}`);
        if (!exists) {
          const newTagihan: TagihanRecord = {
            id: `tagihan-cf-${cf.id}`,
            storeId: cf.storeId,
            date: cf.date,
            type: 'kasbon',
            title: `Kasbon - ${cf.employeeName || 'Pegawai'}`,
            employeeId: cf.employeeId,
            employeeName: cf.employeeName,
            initialAmount: cf.amount,
            currentBalance: cf.amount, // (+) Masuk ke tagihan (+)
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

    return all.filter(t => t.storeId === storeId);
  }

  static saveTagihan(list: TagihanRecord[]): void {
    this.safeSetItem(STORAGE_KEYS.TAGIHAN, JSON.stringify(list));
    list.forEach(t => this.syncToCloud('tagihan', t.id, t));
    this.notifyListeners('tagihan');
  }

  static addTagihan(record: TagihanRecord): void {
    const raw = this.safeGetItem(STORAGE_KEYS.TAGIHAN);
    let all: TagihanRecord[] = raw ? JSON.parse(raw) : [];
    all.unshift(record);
    this.safeSetItem(STORAGE_KEYS.TAGIHAN, JSON.stringify(all));
    this.syncToCloud('tagihan', record.id, record);
    this.notifyListeners('tagihan');
  }

  static updateTagihan(record: TagihanRecord): void {
    const raw = this.safeGetItem(STORAGE_KEYS.TAGIHAN);
    let all: TagihanRecord[] = raw ? JSON.parse(raw) : [];
    const idx = all.findIndex(t => t.id === record.id);
    if (idx !== -1) {
      all[idx] = record;
    } else {
      all.unshift(record);
    }
    this.safeSetItem(STORAGE_KEYS.TAGIHAN, JSON.stringify(all));
    this.syncToCloud('tagihan', record.id, record);
    this.notifyListeners('tagihan');
  }

  static deleteTagihan(id: string): void {
    const raw = this.safeGetItem(STORAGE_KEYS.TAGIHAN);
    let all: TagihanRecord[] = raw ? JSON.parse(raw) : [];
    all = all.filter(t => t.id !== id);
    this.safeSetItem(STORAGE_KEYS.TAGIHAN, JSON.stringify(all));
    this.deleteFromCloud('tagihan', id);
    this.notifyListeners('tagihan');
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
      currentBalance: params.amount, // (+) masuk ke tagihan (+)
      status: 'unpaid',
      notes: params.notes,
      proofImageUrl: params.proofImageUrl,
      sourceRefId: cfRecord?.id,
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
    const all: PersonalExpenseRecord[] = raw ? JSON.parse(raw) : [];
    return all.filter(e => e.storeId === storeId);
  }

  static savePersonalExpenses(list: PersonalExpenseRecord[]) {
    this.safeSetItem(STORAGE_KEYS.PERSONAL_EXPENSES, JSON.stringify(list));
    this.notifyListeners('personal_expenses');
  }

  static addPersonalExpense(item: PersonalExpenseRecord) {
    const raw = this.safeGetItem(STORAGE_KEYS.PERSONAL_EXPENSES);
    let all: PersonalExpenseRecord[] = raw ? JSON.parse(raw) : [];
    all.unshift(item);
    this.safeSetItem(STORAGE_KEYS.PERSONAL_EXPENSES, JSON.stringify(all));
    this.syncToCloud('personal_expenses', item.id, item);
    this.notifyListeners('personal_expenses');
  }

  static updatePersonalExpense(item: PersonalExpenseRecord) {
    const raw = this.safeGetItem(STORAGE_KEYS.PERSONAL_EXPENSES);
    let all: PersonalExpenseRecord[] = raw ? JSON.parse(raw) : [];
    const idx = all.findIndex(e => e.id === item.id);
    if (idx !== -1) {
      all[idx] = item;
      this.safeSetItem(STORAGE_KEYS.PERSONAL_EXPENSES, JSON.stringify(all));
      this.syncToCloud('personal_expenses', item.id, item);
      this.notifyListeners('personal_expenses');
    }
  }

  static deletePersonalExpense(id: string) {
    const raw = this.safeGetItem(STORAGE_KEYS.PERSONAL_EXPENSES);
    let all: PersonalExpenseRecord[] = raw ? JSON.parse(raw) : [];
    all = all.filter(e => e.id !== id);
    this.safeSetItem(STORAGE_KEYS.PERSONAL_EXPENSES, JSON.stringify(all));
    this.deleteFromCloud('personal_expenses', id);
    this.notifyListeners('personal_expenses');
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
    const all: SteamSortirRecord[] = raw ? JSON.parse(raw) : [];
    return all.filter(s => s.storeId === storeId);
  }

  static saveSteamSortir(list: SteamSortirRecord[]) {
    this.safeSetItem(STORAGE_KEYS.STEAM_SORTIR, JSON.stringify(list));
    list.forEach(item => this.syncToCloud('steam_sortir', item.id, item));
    this.notifyListeners('steam_sortir');
  }

  static addSteamSortir(item: SteamSortirRecord) {
    const raw = this.safeGetItem(STORAGE_KEYS.STEAM_SORTIR);
    let all: SteamSortirRecord[] = raw ? JSON.parse(raw) : [];
    all.unshift(item);
    this.saveSteamSortir(all);
    this.syncSortirToBallData(item);
  }

  static updateSteamSortir(item: SteamSortirRecord) {
    const raw = this.safeGetItem(STORAGE_KEYS.STEAM_SORTIR);
    let all: SteamSortirRecord[] = raw ? JSON.parse(raw) : [];
    const idx = all.findIndex(s => s.id === item.id);
    if (idx !== -1) {
      all[idx] = item;
      this.saveSteamSortir(all);
      this.syncSortirToBallData(item);
    }
  }

  static deleteSteamSortir(id: string) {
    const raw = this.safeGetItem(STORAGE_KEYS.STEAM_SORTIR);
    let all: SteamSortirRecord[] = raw ? JSON.parse(raw) : [];
    all = all.filter(s => s.id !== id);
    this.saveSteamSortir(all);
    this.deleteFromCloud('steam_sortir', id);

    // Hapus juga data ball otomatis yang berasal dari sortir record ini
    const rawBall = this.safeGetItem(STORAGE_KEYS.BALL_DATA);
    if (rawBall) {
      const allBalls: BallDataRecord[] = JSON.parse(rawBall);
      const filteredBalls = allBalls.filter(b => b.sortirRecordId !== id);
      if (filteredBalls.length !== allBalls.length) {
        this.saveBallData(filteredBalls);
      }
    }
  }

  // DAFTAR BALL (BALL QUALITY & CLASS DATA - OTOMATIS DARI SORTIR & QC)
  static getBallData(storeId: string): BallDataRecord[] {
    const raw = this.safeGetItem(STORAGE_KEYS.BALL_DATA);
    let all: BallDataRecord[] = raw ? JSON.parse(raw) : DEFAULT_BALL_DATA;
    if (!raw) {
      this.safeSetItem(STORAGE_KEYS.BALL_DATA, JSON.stringify(all));
    }

    // Pastikan seluruh catatan Sortir & QC toko ini otomatis tersinkron ke Daftar Ball
    const sortirRecords = this.getSteamSortir(storeId);
    let hasNewSync = false;
    sortirRecords.forEach(item => {
      if (!item.ballName) return;
      const pcsKepala = item.pcsKepala || 0;
      const pcsBadan = item.pcsBadan || 0;
      const pcsKaki = item.pcsKaki || 0;
      const sumClass = pcsKepala + pcsBadan + pcsKaki;
      const pcsTotal = sumClass > 0 ? sumClass : (item.pcsTotal || item.totalPcsProcessed || 0);
      if (pcsTotal <= 0 && sumClass <= 0) return;

      const qualityGrade = evaluateBallQuality(pcsKepala, pcsTotal);
      const existingIdx = all.findIndex(
        b => b.storeId === item.storeId && (
          b.sortirRecordId === item.id ||
          (item.inventoryBallId && b.inventoryBallId === item.inventoryBallId) ||
          b.ballName.trim().toLowerCase() === item.ballName!.trim().toLowerCase()
        )
      );

      if (existingIdx === -1) {
        all.unshift({
          id: `ball-${item.id}`,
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

    return all
      .filter(b => b.storeId === storeId)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }

  static saveBallData(list: BallDataRecord[]) {
    this.safeSetItem(STORAGE_KEYS.BALL_DATA, JSON.stringify(list));
    list.forEach(item => this.syncToCloud('ball_data', item.id, item));
    this.notifyListeners('ball_data');
  }

  static addOrUpdateBallData(item: BallDataRecord) {
    const raw = this.safeGetItem(STORAGE_KEYS.BALL_DATA);
    let all: BallDataRecord[] = raw ? JSON.parse(raw) : DEFAULT_BALL_DATA;
    const computedQuality = evaluateBallQuality(item.pcsKepala, item.pcsTotal);
    const updatedItem: BallDataRecord = {
      ...item,
      qualityGrade: computedQuality,
    };
    const idx = all.findIndex(b => b.id === updatedItem.id);
    if (idx !== -1) {
      all[idx] = updatedItem;
    } else {
      all.unshift(updatedItem);
    }
    this.saveBallData(all);
  }

  static deleteBallData(id: string) {
    const raw = this.safeGetItem(STORAGE_KEYS.BALL_DATA);
    let all: BallDataRecord[] = raw ? JSON.parse(raw) : DEFAULT_BALL_DATA;
    all = all.filter(b => b.id !== id);
    this.saveBallData(all);
    this.deleteFromCloud('ball_data', id);
  }

  private static syncSortirToBallData(item: SteamSortirRecord) {
    if (!item.ballName) return;

    const raw = this.safeGetItem(STORAGE_KEYS.BALL_DATA);
    let all: BallDataRecord[] = raw ? JSON.parse(raw) : DEFAULT_BALL_DATA;

    const pcsKepala = item.pcsKepala || 0;
    const pcsBadan = item.pcsBadan || 0;
    const pcsKaki = item.pcsKaki || 0;
    const sumClass = pcsKepala + pcsBadan + pcsKaki;
    const pcsTotal = sumClass > 0 ? sumClass : (item.pcsTotal || item.totalPcsProcessed || 0);
    if (pcsTotal <= 0 && sumClass <= 0) return;

    const qualityGrade = evaluateBallQuality(pcsKepala, pcsTotal);

    const existingIdx = all.findIndex(
      b => b.storeId === item.storeId && (
        b.sortirRecordId === item.id ||
        (item.inventoryBallId && b.inventoryBallId === item.inventoryBallId) ||
        b.ballName.trim().toLowerCase() === item.ballName!.trim().toLowerCase()
      )
    );

    const ballRecord: BallDataRecord = {
      id: existingIdx !== -1 ? all[existingIdx].id : `ball-${Date.now()}`,
      storeId: item.storeId,
      date: item.date,
      ballName: item.ballName.trim(),
      weightKg: item.ballWeightKg || (existingIdx !== -1 ? all[existingIdx].weightKg : 45),
      pcsTotal,
      pcsKepala,
      pcsBadan,
      pcsKaki,
      qualityGrade,
      inventoryBallId: item.inventoryBallId || item.ballInventoryId || (existingIdx !== -1 ? all[existingIdx].inventoryBallId : undefined),
      sortirRecordId: item.id,
      notes: item.notes || (existingIdx !== -1 ? all[existingIdx].notes : ''),
      recordedBy: item.recordedBy,
      createdAt: existingIdx !== -1 ? all[existingIdx].createdAt : item.createdAt,
    };

    if (existingIdx !== -1) {
      all[existingIdx] = ballRecord;
    } else {
      all.unshift(ballRecord);
    }
    this.saveBallData(all);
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

      const salaryRate = emp.salaryRate || 0;
      const hoursWorked = att.hoursWorked || 0;
      const shiftCost = att.salaryType === 'hourly' || emp.salaryType === 'hourly'
        ? hoursWorked * salaryRate
        : salaryRate;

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

    employees.forEach(emp => {
      if (emp.roles.includes('sortir')) {
        const config = emp.incentiveConfigs?.sortir;
        if (config && config.type !== 'none') {
          const workerLogs = steamSortirLogs.filter(log => {
            const isMatchRole = log.processType === 'sortir' || log.processType === 'sortir_dan_steam';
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
            totalInsentifSortir += totalPcsWorked * (config.rate || 0);
          } else if (config.type === 'fixed_amount') {
            totalInsentifSortir += (config.rate || 0);
          }
        }
      }

      if (emp.roles.includes('bongkar_ball')) {
        const config = emp.incentiveConfigs?.bongkar_ball;
        if (config && config.type !== 'none') {
          const workerLogs = steamSortirLogs.filter(log => {
            const isMatchRole = log.processType === 'bongkar_ball';
            const isMatchEmp = log.employeeIds?.includes(emp.id) || 
              log.employeeNames?.some(en => en.toLowerCase().includes(emp.name.toLowerCase()));
            return isMatchRole && isMatchEmp;
          });
          const totalPcsWorked = workerLogs.reduce((acc, l) => {
            const pcsLayak = l.pcsLayakJual !== undefined ? l.pcsLayakJual : Math.max(0, (l.pcsTotal || 0) - (l.pcsReject || 0));
            return acc + pcsLayak;
          }, 0);

          if (config.type === 'per_ball_pcs') {
            totalInsentifSortir += totalPcsWorked * (config.rate || 0);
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
    let steamSortirLogs = this.getSteamSortir(storeId);

    const invalidAttIdSet = getInvalidAttendanceIdsForSalary({
      attendance: fullAttendance,
      sales: fullSales,
      employees,
    });

    if (filterDateFn) {
      attendance = attendance.filter(a => filterDateFn(a.date));
      sales = sales.filter(s => filterDateFn(s.date));
      steamSortirLogs = steamSortirLogs.filter(s => filterDateFn(s.date));
    }

    const validAttendance = attendance.filter(a => !invalidAttIdSet.has(a.id));

    const totalStoreOmzet = sales.reduce((acc, s) => acc + (s.omzet || 0), 0);
    const totalStorePackages = sales.reduce((acc, s) => acc + (s.packagesSold || 0), 0);
    const totalStorePcs = sales.reduce((acc, s) => acc + (s.pcsSold || 0), 0);

    const incentiveResultMap = evaluateStoreIncentivesForPeriod(
      employees,
      validAttendance,
      sales,
      steamSortirLogs,
      { requireActivityForFixedAndStoreBonus: false }
    );

    // Initial pass for employee base salary, incentives, and multi-role bonus
    const employeeDrafts = employees.map(emp => {
      const empAttendance = validAttendance.filter(a => a.employeeId === emp.id || a.employeeName?.toLowerCase() === emp.name.toLowerCase());
      
      let operationalBaseSalary = 0;
      let hppLaborSalary = 0;
      let hoursWorked = 0;
      let daysPresent = 0;

      empAttendance.forEach(att => {
        const isHourly = att.salaryType === 'hourly' || emp.salaryType === 'hourly';
        const shiftCost = isHourly ? (att.hoursWorked || 0) * (emp.salaryRate || 0) : (emp.salaryRate || 0);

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
  static getChatMessages(storeId: string): ChatMessage[] {
    try {
      const data = this.safeGetItem(`${STORAGE_KEYS.CHAT_MESSAGES}_${storeId}`);
      if (data) {
        return JSON.parse(data);
      }
    } catch {}

    // Initial default greeting to keep chat active and welcoming
    const initialWelcome: ChatMessage[] = [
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
    return initialWelcome;
  }

  static saveChatMessagesLocally(storeId: string, messages: ChatMessage[]): void {
    try {
      // Keep strictly maximum 80 messages to keep memory and storage feather-light
      const capped = messages.slice(-80);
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
            onMessages(JSON.parse(e.newValue));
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
            if (!snapshot.empty) {
              const remoteMsgs: ChatMessage[] = [];
              snapshot.forEach((docSnap) => {
                const data = docSnap.data() as ChatMessage;
                if (data && data.text) {
                  remoteMsgs.push(data);
                }
              });

              if (remoteMsgs.length > 0) {
                // Sort by timestamp ascending
                remoteMsgs.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
                const capped = remoteMsgs.slice(-80);
                this.saveChatMessagesLocally(storeId, capped);
                onMessages(capped);
              }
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

  static async clearChatMessages(storeId: string): Promise<void> {
    const welcome = [
      {
        id: 'msg-welcome-sys',
        storeId,
        senderId: 'system-bot',
        senderName: 'Seller Robot AI',
        senderRole: 'Sistem',
        text: 'Riwayat obrolan telah dibersihkan oleh Owner.',
        timestamp: Date.now(),
        tag: 'umum' as const,
      },
    ];
    this.saveChatMessagesLocally(storeId, welcome);

    if (db) {
      try {
        const colRef = collection(db, 'stores', storeId, 'chat_messages');
        const snap = await getDocs(colRef);
        snap.forEach(async (d) => {
          await deleteDoc(d.ref).catch(() => {});
        });
      } catch {}
    }
  }
}
