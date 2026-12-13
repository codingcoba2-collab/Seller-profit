export type UserRole = 'owner' | 'manager' | 'investor' | 'host' | 'admin_toko' | 'sortir' | 'steam' | 'bongkar_ball' | 'assisten' | 'training';

export type SalaryType = 'hourly' | 'daily';

export type AssistenExtraJobMode = 'fixed_amount' | 'per_item_count' | 'owner_custom';

export type IncentiveType = 
  | 'none'
  | 'per_pcs_sold'         // per isi terjual
  | 'per_package_sold'     // per paket terjual
  | 'per_ball_pcs'         // per isi ball
  | 'per_bongkar_ball_input' // per setiap input bongkar ball
  | 'per_training_session' // per sesi / calon training
  | 'fixed_amount'         // ditentukan langsung oleh owner
  | 'profit_percentage';   // persentase laba owner

export type TierCalculationMode = 'excess_only' | 'all_units';

export type SaleFormat = 'satuan' | 'bundling' | 'campuran';

export type SortirWorkScope =
  | 'ukur_saja'
  | 'sortir_saja'
  | 'tanpa_ukur'
  | 'tanpa_sortir'
  | 'semuanya';

export interface IncentiveConfig {
  type: IncentiveType;
  rate: number; // nominal rupiah or percentage (0-100)
  description?: string;
  // Req: Logika tier if penjualan diatas sekian paket insentif berubah
  hasTierRule?: boolean;
  tierThresholdPackages?: number; // threshold target paket penjualan (misal 15 paket)
  tierRate?: number; // tarif insentif berjenjang default / bundling (misal 3000)
  tierRateBundling?: number; // tarif insentif berjenjang (Bundling) (Rp)
  tierRateSatuan?: number; // tarif insentif berjenjang (Satuan) (Rp)
  tierCalculationMode?: TierCalculationMode; // 'excess_only' (hanya kelebihan selisih paket > target) vs 'all_units' (semua paket jika capai target)
  // Req 4: Pengaturan Insentif Terpisah Penjualan Satuan & Bundling untuk Host Live
  hasSeparateBundlingSatuan?: boolean;
  satuanRate?: number; // misal Rp 1.000 per pcs satuan atau per paket satuan
  satuanIncentiveType?: 'per_pcs_sold' | 'per_package_sold' | 'percentage';
  bundlingRate?: number; // misal Rp 2.500 per paket bundling atau per pcs
  bundlingIncentiveType?: 'per_package_sold' | 'per_pcs_sold' | 'percentage';
  // Opsi Extra Job khusus Role Assisten
  hasExtraJob?: boolean;
  extraJobMode?: AssistenExtraJobMode;
  extraJobFixedRate?: number;
  extraJobPerItemRate?: number;
  extraJobManualItemCount?: number;
  extraJobOwnerAmount?: number;
  extraJobDescription?: string;
  // Opsi 3 komponen per-pcs khusus Role Sortir (Ukur, Sortir, Set Up)
  sortirUkurRate?: number;
  sortirSortirRate?: number;
  sortirSetUpRate?: number;
}

// Req 8: Logika if rangkap role dan penjualan diatas sekian paket gaji per jam/per bulan/bonus per paket/pcs berubah
export interface MultiRoleSalesRule {
  active: boolean;
  thresholdPackages: number; // target paket penjualan
  benefitType: 'hourly_rate_override' | 'fixed_monthly_override' | 'bonus_per_package' | 'bonus_per_pcs' | 'fixed_amount';
  benefitValue: number; // nominal pasti rupiah
  description?: string;
}

// Req 9: Logika if omzet mencapai sekian bonus akhir bulan didapat (persentase omzet, persentase laba bersih toko, atau nominal pasti)
export interface MonthlyOmzetBonusRule {
  active: boolean;
  targetOmzet: number; // target minimal omzet
  bonusType: 'percentage' | 'percentage_laba_bersih' | 'fixed'; // persentase omzet kotor, persentase laba bersih toko, atau nominal pasti
  bonusValue: number; // persen (misal: 2% atau 5%) atau rupiah (misal: 1000000)
  description?: string;
}

export interface RoleSalaryIncentiveConfig {
  role: UserRole;
  salaryType: SalaryType;
  salaryRate: number;
  incentiveConfig: IncentiveConfig;
  updatedAt?: string;
}

export interface Employee {
  id: string;
  storeId: string;
  name: string;
  username: string;
  password?: string;
  roles: UserRole[]; // Can have multiple roles (rangkap role)
  salaryType: SalaryType; // per jam or per hari
  salaryRate: number; // nominal gaji per jam atau per hari
  baseSalaryRole?: UserRole; // Role acuan untuk gaji pokok jika rangkap role
  useCustomSalaryOverride?: boolean; // Jika true, menggunakan penyesuaian gaji/insentif khusus pegawai
  // Profile enhancements
  avatarUrl?: string;
  whatsapp?: string;
  bio?: string;
  // For double roles, incentive config per role
  incentiveConfigs: {
    [key in UserRole]?: IncentiveConfig;
  };
  // Req 8 & Req 9 rules
  multiRoleSalesRule?: MultiRoleSalesRule;
  monthlyOmzetBonusRule?: MonthlyOmzetBonusRule;
  // Default info jika pegawai bertipe role training
  trainingTraineeName?: string;
  trainingTraineeNames?: string[];
  trainingTrainerId?: string;
  trainingTrainerName?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface ChannelFeeConfig {
  id: string;
  channel: string; // 'shopee' | 'tiktok' | 'tokopedia' | 'offline' | 'whatsapp' | 'lainnya'
  name: string; // e.g. 'Shopee Live & Marketplace', 'TikTok Shop', 'Toko Offline / Fisik'
  adminPercentage: number; // e.g. 8.5
  serviceFeePerOrder: number; // e.g. 1250
  isActive: boolean;
  notes?: string;
}

export interface StoreAccount {
  id: string;
  storeName: string;
  ownerUsername: string;
  ownerPassword?: string;
  isPasswordChangedByOwner?: boolean;
  passwordLastChangedAt?: string;
  createdAt: string;
  settings: {
    adminPromoPercentage: number; // e.g. 8.5
    adminPromoName: string;
    serviceFeePerOrder: number; // e.g. 1250
    returnMechanism: 'estimate' | 'detail';
    estimateReturnPercentage: number; // e.g. 5
    averagePackingCost?: number; // e.g. 1500
    initialCapitalInvested?: number; // Target total modal investasi awal toko
    channelFees?: ChannelFeeConfig[];
    roleConfigs?: Partial<Record<UserRole, RoleSalaryIncentiveConfig>>;
    salesRewardConfig?: SalesRewardConfig;
    inputLayouts?: Partial<Record<InputLayoutFormatKey, InputFormatLayoutConfig>>;
    reportHppStartBallId?: string; // ID ball awal untuk perhitungan HPP laporan WA
    reportHppStartDate?: string;   // Tanggal (YYYY-MM-DD) ball awal laporan WA
  };
}

export type FashionCategory = 
  | 'semua_fashion'
  | 'thrift_vintage'
  | 'pakaian_jadi'
  | 'hijab_muslim'
  | 'kaos_distro'
  | 'kemeja_celana'
  | 'sepatu_sandal'
  | 'tas_dompet'
  | 'aksesoris'
  | 'custom_jahit'
  | 'umum_fashion';

export type InventoryUnitType = 
  | 'ball_karung'
  | 'grosir_seri'
  | 'lusin'
  | 'kodi'
  | 'satuan_pcs';

export type SalesType = 'live' | 'non_live';

export type SalesChannel = 
  | 'shopee'
  | 'tiktok'
  | 'tokopedia'
  | 'offline'
  | 'whatsapp'
  | 'instagram'
  | 'website'
  | 'lainnya'
  | 'tiktok_live'
  | 'shopee_live'
  | 'tokopedia_live'
  | 'instagram_live'
  | 'shopee_reguler'
  | 'tiktok_shop_reguler'
  | 'tokopedia_reguler'
  | 'offline_store'
  | 'whatsapp_order'
  | 'dm_instagram';

export type PaymentMethod = 'transfer' | 'qris' | 'cash' | 'cod' | 'marketplace_balance' | 'lainnya';

export type ThemeMode = 'dark' | 'light';

export type ThemePalette = 'arcteryx' | 'neon' | 'emerald' | 'violet' | 'coral' | 'ocean' | 'minimalist';

export interface ThemeConfig {
  mode: ThemeMode;
  palette: ThemePalette;
}

export interface AIEmployeeEvaluation {
  employeeId: string;
  employeeName: string;
  overallScore: number;
  performanceGrade: string;
  efficiencyRating: {
    productivity: number;
    salesContribution: number;
    discipline: number;
    qualityControl: number;
  };
  summary: string;
  strengths: string[];
  areasForImprovement: string[];
  actionableRecommendations: string[];
  suggestedShiftStrategy: string;
  evaluatedAt?: string;
}

export interface BallInventory {
  id: string;
  storeId: string;
  date: string;
  ballType: string; // nama stok / kode / nama ball / seri
  weightKg?: number; // berat ball dalam kg (misal 45, 50, 100)
  pcsKepala?: number; // jumlah pcs kategori kelas Kepala
  pcsBadan?: number; // jumlah pcs kategori kelas Badan
  pcsKaki?: number; // jumlah pcs kategori kelas Kaki
  ballQuality?: BallQualityGrade; // 'sangat_bagus' | 'bagus' | 'biasa' | 'jelek'
  category?: FashionCategory; // Kategori fashion (Thrift, Baju Baru, Hijab, Distro, dll.)
  unitType?: InventoryUnitType; // Ball karung, Lusin, Seri, Satuan, dll.
  sizes?: string[]; // Pilihan ukuran e.g. ['S', 'M', 'L', 'XL']
  sizeBreakdown?: { [size: string]: number }; // e.g. { S: 50, M: 100, L: 100, XL: 50 }
  modalPrice: number;
  pcsCount: number; // isi pcs total
  pcsTotal?: number; // alias for pcsCount
  shippingCost: number; // ongkir
  steamCost: number; // biaya steam / finishing
  sortirCost: number; // biaya sortir / QC
  hppPerPcs: number; // (modal + ongkir + steam + sortir) / pcs
  returnMechanism: 'estimate' | 'detail';
  estimateReturnPercentage: number;
  notes?: string;
  customFields?: Record<string, string | number>;
  recordedById?: string;
  recordedBy?: string;
  createdAt: string;
}

export type OwnerVerificationStatus = 'pending' | 'approved' | 'rejected';

export interface AttendanceRecord {
  id: string;
  storeId: string;
  date: string;
  employeeId: string;
  employeeName: string;
  role: UserRole | string; // Can be single role or combined roles like 'host,admin_toko' or 'steam,sortir'
  rolesExecuted?: UserRole[];
  salaryType: SalaryType;
  salaryRate?: number; // Tarif gaji pokok yang berlaku sesuai role pada kehadiran ini
  appliedSalaryRole?: UserRole; // Role acuan tarif gaji pokok pada kehadiran ini
  hoursWorked: number; // if hourly, e.g. 4.5 hours; if daily: 1 shift
  trainingTraineeName?: string; // Nama calon pegawai yang ditraining
  trainingTraineeNames?: string[]; // Daftar nama calon pegawai jika lebih dari 1
  trainingTrainerId?: string; // ID penanggung jawab / trainer (atas nama siapa)
  trainingTrainerName?: string; // Nama penanggung jawab / trainer (atas nama siapa yang trainingnya)
  // Opsi Extra Job khusus Role Assisten pada shift kehadiran
  extraJobEnabled?: boolean;
  extraJobMode?: AssistenExtraJobMode;
  extraJobFixedAmount?: number;
  extraJobPerItemRate?: number;
  extraJobItemCount?: number;
  extraJobManualAmount?: number;
  extraJobNote?: string;
  // Verifikasi Owner jika role Assisten masuk bersamaan dengan aktivitas Steam / Pengukuran
  ownerVerificationStatus?: OwnerVerificationStatus;
  ownerVerificationReason?: string;
  ownerVerificationConflictTypes?: string[];
  ownerVerifiedAt?: string;
  ownerVerifiedBy?: string;
  updatedAt?: string;
  notes?: string;
  customFields?: Record<string, string | number>;
  recordedById?: string;
  recordedBy?: string;
  createdAt: string;
}

export interface SalesRecord {
  id: string;
  storeId: string;
  date: string;
  salesType?: SalesType; // 'live' vs 'non_live'
  salesChannel?: SalesChannel | string; // 'shopee_live', 'tiktok_live', 'offline_store', 'shopee_reguler', 'whatsapp_order', etc.
  channelName?: string; // Display channel label e.g. "Shopee Reguler", "Toko Offline", "WhatsApp"
  category?: FashionCategory | string; // Fashion category e.g. 'pakaian_jadi', 'hijab_muslim', 'thrift_vintage'
  saleFormat?: SaleFormat; // 'satuan' | 'bundling' | 'campuran'
  satuanPcs?: number; // Pcs dari penjualan satuan
  satuanPackages?: number; // Paket / order satuan
  satuanOmzet?: number; // Omzet dari penjualan satuan
  bundlingPcs?: number; // Pcs total dari bundling (misal 1 paket isi 3 pcs)
  bundlingPackages?: number; // Jumlah paket bundling
  bundlingOmzet?: number; // Omzet dari bundling
  selectedSizes?: string[]; // Ukuran produk yang terjual: ['S', 'M', 'L', 'XL']
  sizeBreakdown?: { [size: string]: number };
  sizeNotes?: string;
  hostIds?: string[];
  hostNames?: string[];
  trainingMentorId?: string; // ID Mentor/Trainer penanggung jawab penjualan role training
  trainingMentorName?: string; // Nama Mentor/Trainer penanggung jawab penjualan role training
  trainingMentorsByHost?: {
    [empId: string]: {
      mentorId?: string;
      mentorName: string;
    };
  }; // Mapping mentor per pegawai training bila terdapat >1 akun training di 1 transaksi
  adminIds?: string[]; // ID admin toko / kasir
  adminNames?: string[]; // Nama admin toko / kasir
  adminId?: string; // single fallback
  adminName?: string; // single fallback
  omzet: number;
  pcsSold: number; // jumlah pcs terjual (total)
  packagesSold: number; // jumlah paket / order terjual (total)
  hoursWorked?: number; // jam durasi live (jika live)
  coinUsed?: number; // koin live / voucher diskon toko
  adsUsed?: number; // iklan marketplace live / ads non-live
  paymentMethod?: PaymentMethod | string;
  notes?: string; // Catatan invoice / pesanan pelanggan
  customFields?: Record<string, string | number>;
  recordedById?: string;
  recordedBy: string;
  createdAt: string;
  updatedAt?: string;
  isDeleted?: boolean;
  deletedAt?: string;
}

export interface ReturnRecord {
  id: string;
  storeId: string;
  date: string;
  packageCount: number;
  totalAmount: number;
  reason?: string;
  customFields?: Record<string, string | number>;
  recordedBy: string;
  createdAt: string;
}

export interface AdsCoinDeposit {
  id: string;
  storeId: string;
  date: string;
  adsAmount: number; // Saldo iklan tetap yang diinput (bisa dipakai belanja iklan di Shopee/TikTok)
  adsPaymentCost?: number; // Total kas keluar yang dibayar (+10% PPN & biaya transaksi Rp 1.000)
  coinAmount: number;
  notes?: string;
  customFields?: Record<string, string | number>;
  createdAt: string;
}

export type CashflowPillar = 'operasional' | 'investasi' | 'pendanaan';

export interface CashflowRecord {
  id: string;
  storeId: string;
  date: string;
  type: 'inflow' | 'outflow'; // saldo ditarik (inflow) / pengeluaran (outflow)
  amount: number;
  description: string;
  category: 
    | 'penarikan_marketplace' 
    | 'penarikan_shopee' 
    | 'modal_ball'
    | 'ongkir'
    | 'topup_iklan'
    | 'gaji' 
    | 'gaji_pegawai' 
    | 'operasional' 
    | 'packing' 
    | 'makan_minum' 
    | 'listrik_wifi' 
    | 'sewa_tempat' 
    | 'investasi_aset' // Pembelian barang jangka panjang / aset toko
    | 'modal_awal' // Modal / Setoran Modal Awal
    | 'suntikan_modal' // Tambahan Modal (owner / investor)
    | 'pinjaman_diterima' // Pinjaman Diterima (Pihak Ketiga / Bank)
    | 'bayar_pokok_pinjaman' // Pembayaran Pokok Pinjaman
    | 'konsumsi_pribadi' // Pengeluaran Konsumsi Pribadi (Prive Pemilik)
    | 'prive' // Prive Pemilik
    | 'kasbon' // Kasbon pegawai
    | 'dana_talang' // Dana Talang
    | 'lainnya';
  pillar?: CashflowPillar; // Pos Arus Kas: 'operasional' | 'investasi' | 'pendanaan'
  employeeId?: string; // ID pegawai jika kategori gaji_pegawai
  employeeName?: string; // Nama pegawai jika kategori gaji_pegawai
  trainingTraineeName?: string; // Nama calon pegawai training jika dibayar spesifik per calon
  periodMonth?: string; // Periode bulan gaji (misal: "2026-09" atau "September 2026")
  paymentType?: 'gaji_insentif' | 'kasbon'; // Opsi pembayaran gaji & insentif vs kasbon
  proofImageUrl?: string; // Foto bukti transfer / struk pembayaran gaji (base64)
  personalBudgetCategory?: PersonalBudgetCategory; // Optional: kategori pos pribadi ('sehari_hari', 'utang', dll)
  customSaldo?: number; // Saldo snapshot khusus demo / catatan kas
  customFields?: Record<string, string | number>;
  recordedBy?: string;
  createdAt: string;
}

// UTANG & PIUTANG MODEL (Tagihan, Kasbon Pegawai, Utang Supplier, Pinjaman)
export type UtangPiutangType = 'piutang' | 'kasbon' | 'utang_supplier' | 'pinjaman' | 'dana_talang';

export interface TagihanPaymentHistory {
  id: string;
  date: string;
  amount: number;
  type: 'bayar_kasbon' | 'potong_gaji' | 'bayar_dana_talang' | 'bayar_utang' | 'terima_piutang' | 'bayar_pinjaman' | string;
  notes?: string;
  cashflowId?: string;
  createdAt: string;
}

export interface TagihanRecord {
  id: string;
  storeId: string;
  date: string;
  type: UtangPiutangType; // Piutang | Kasbon Pegawai | Utang Supplier | Pinjaman / Dana Talang
  title: string;
  employeeId?: string;
  employeeName?: string;
  contactName?: string; // Nama debitur/kreditur/pihak terkait
  customerName?: string;
  supplierName?: string;
  lenderName?: string;
  initialAmount: number; // Nominal awal tagihan/utang/piutang
  currentBalance: number; // Sisa saldo yang belum dibayar/diterima
  status: 'unpaid' | 'partial' | 'paid';
  dueDate?: string; // Tanggal jatuh tempo
  notes?: string;
  proofImageUrl?: string;
  sourceRefId?: string;
  createdAt: string;
  updatedAt?: string;
  settledAt?: string;
  history?: TagihanPaymentHistory[];
}

// ARUS KEUANGAN PRIBADI
export type PersonalBudgetCategory = 'sehari_hari' | 'utang' | 'tabungan' | 'investasi_toko';

export interface PersonalBudgetAllocation {
  totalIncome: number; // Uang pribadi masuk misal Rp 1.000.000
  sehariHariPercent: number; // misal 50%
  utangPercent: number; // misal 20%
  tabunganPercent: number; // misal 15%
  investasiTokoPercent: number; // misal 15%
  updatedAt?: string;
}

export interface PersonalExpenseRecord {
  id: string;
  storeId: string;
  date: string;
  category: PersonalBudgetCategory;
  amount: number;
  description: string;
  sourceCashflowId?: string; // Jika otomatis disinkronkan dari kas konsumsi pribadi
  customFields?: Record<string, string | number>;
  createdAt: string;
}

export interface CurrentUser {
  id: string;
  storeId: string;
  storeName: string;
  name: string;
  username: string;
  isOwner: boolean;
  roles: UserRole[];
  employeeProfile?: Employee;
  isGuest?: boolean;
  avatarUrl?: string;
  whatsapp?: string;
  bio?: string;
}

export interface StoreAnnouncement {
  id: string;
  storeId: string;
  title: string;
  content: string;
  authorName: string;
  priority: 'normal' | 'penting' | 'urgent';
  isActive: boolean;
  date: string;
  createdAt: string;
}

export type BallQualityGrade = 'sangat_bagus' | 'bagus' | 'biasa' | 'jelek';

export interface BallDataRecord {
  id: string;
  storeId: string;
  date: string;
  ballName: string;
  weightKg: number; // berat ball dalam kg
  pcsTotal: number; // total isi barang dalam ball
  pcsKepala: number; // jumlah pcs kelas Kepala
  pcsBadan: number; // jumlah pcs kelas Badan
  pcsKaki: number; // jumlah pcs kelas Kaki
  quality?: BallQualityGrade; // 'sangat_bagus' | 'bagus' | 'biasa' | 'jelek'
  qualityGrade?: BallQualityGrade;
  inventoryBallId?: string;
  sortirRecordId?: string;
  notes?: string;
  customFields?: Record<string, string | number>;
  recordedBy?: string;
  sourceInventoryId?: string;
  sourceSortirId?: string;
  createdAt: string;
}

export type ViewState = 
  | 'login'
  | 'dashboard'
  | 'category_persiapan'
  | 'category_penjualan'
  | 'category_keuangan'
  | 'category_informasi'
  | 'role_management'   // Persiapan: Manajemen Pegawai & Role
  | 'modal_stok'        // Persiapan: Modal & Stok (HPP)
  | 'steam_sortir'      // Persiapan: Sortir, QC dan Finishing
  | 'daftar_ball'       // Persiapan: Daftar Ball (Nama Ball, Berat Ball, Kualitas Ball)
  | 'admin_shopee'      // Persiapan: Biaya Admin Marketplace
  | 'iklan_koin'        // Persiapan: Saldo Biaya Iklan & Koin Live
  | 'topup_saldo_input' // Topup Saldo Form Input
  | 'topup_saldo_riwayat' // Topup Saldo Riwayat
  | 'kehadiran'         // Penjualan: Presensi & Kehadiran Shift
  | 'penjualan'         // Penjualan: Data Penjualan (Live & Non-Live)
  | 'statistik'         // Penjualan: Statistik & Analisis Penjualan
  | 'return'            // Penjualan: Data Return & Paket Return
  | 'laba_rugi'         // Penjualan: Laporan & Laba Rugi Sesi
  | 'index_performa'    // Penjualan: Index Performa & Efektivitas AI
  | 'gaji'              // Keuangan: Slip Gaji & Insentif
  | 'cashflow'          // Keuangan: Cashflow & Arus Kas
  | 'laba_bersih'       // Keuangan: Laporan Laba Bersih Toko
  | 'keuangan_pribadi' // Keuangan: Cashflow & Keuangan Pribadi
  | 'kalkulasi_paket'  // Penjualan / AI: Kalkulasi Harga & Paket Terjual
  | 'jadwal_shift'     // Penjualan / Operasional: Jadwal Shift Minggu 1 & 2, Alarm Live & Tukar Jadwal
  | 'live_chat'        // Informasi: Live Chat Tim Real-Time
  | 'pengumuman';      // Informasi: Pengumuman Penting Owner (Live Info)

export type ShiftPeriodKey = 'pagi' | 'siang' | 'malam';

export type WeekDayKey = 'senin' | 'selasa' | 'rabu' | 'kamis' | 'jumat' | 'sabtu' | 'minggu';

export type ShiftWeekNumber = 1 | 2;

export type ShiftSlotPosition = 'primary' | 'admin';

export interface ShiftTimeRange {
  start: string; // HH:mm e.g. '06:00'
  end: string;   // HH:mm e.g. '12:00'
  label: string; // 'Pagi' | 'Siang' | 'Malam'
}

export interface ShiftOperationalHours {
  pagi: ShiftTimeRange;
  siang: ShiftTimeRange;
  malam: ShiftTimeRange;
}

export type AlarmSoundMode = 'default' | 'bell' | 'custom';

export interface LiveAlarmSettings {
  enabled: boolean;
  minutesBeforeLive: number; // Menit sebelum jam mulai shift/live
  soundEnabled: boolean;
  voiceAnnouncementEnabled: boolean;
  alarmSoundMode?: AlarmSoundMode;
  customAudioName?: string;
  alarmShifts: ShiftPeriodKey[];
  updatedBy?: string;
  updatedAt?: string;
}

export interface StoreAlarmAudio {
  id: string; // storeId
  storeId: string;
  audioDataUrl: string;
  audioName: string;
  mimeType?: string;
  durationSec?: number;
  updatedBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ShiftAssignmentSlot {
  id: string; // e.g. 'w1-senin-pagi'
  week: ShiftWeekNumber;
  day: WeekDayKey;
  shift: ShiftPeriodKey;
  isLibur?: boolean;
  primaryStaffName: string; // Nama petugas yang diinput Owner
  primaryEmployeeId?: string;
  primaryRoleLabel: string; // 'Shift Pagi' | 'Host' | 'Libur' | dll
  adminStaffName?: string; // Opsional admin shift
  adminEmployeeId?: string;
  noAdminNote?: string;
}

export interface StoreShiftSchedule {
  id: string; // storeId
  storeId: string;
  schemaVersion?: number;
  activeWeekMode: 'auto' | 'manual';
  selectedWeek: ShiftWeekNumber;
  cycleStartDate: string; // YYYY-MM-DD (Senin awal siklus)
  operationalHours: ShiftOperationalHours;
  alarmSettings: LiveAlarmSettings;
  slots: ShiftAssignmentSlot[];
  updatedBy?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type ShiftSwapStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface ShiftSwapRequest {
  id: string;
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
  reason?: string;
  isTemporary?: boolean;
  effectiveDate?: string; // YYYY-MM-DD (tanggal berlaku tukar shift asal)
  toEffectiveDate?: string; // YYYY-MM-DD (tanggal berlaku tukar shift tujuan)
  expiresAfterDate?: string; // YYYY-MM-DD (otomatis kembali ke jadwal asli setelah tanggal ini lewat)
  status: ShiftSwapStatus;
  ruleWarnings?: string[];
  requestedByUserId: string;
  requestedByName: string;
  approverStaffName?: string;
  approverEmployeeId?: string;
  respondedByUserId?: string;
  respondedByName?: string;
  responseNote?: string;
  respondedAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export type ScheduleNotificationType =
  | 'live_alarm'
  | 'swap_request'
  | 'swap_approved'
  | 'swap_rejected'
  | 'swap_cancelled'
  | 'alarm_setting_updated'
  | 'schedule_updated';

export interface ScheduleNotification {
  id: string;
  storeId: string;
  type: ScheduleNotificationType;
  title: string;
  message: string;
  targetStaffName?: string; // 'all', 'owner', or specific staff name
  targetEmployeeId?: string;
  actorName?: string;
  relatedSwapId?: string;
  shiftDate?: string;
  shiftPeriod?: ShiftPeriodKey;
  week?: ShiftWeekNumber;
  day?: WeekDayKey;
  shift?: ShiftPeriodKey;
  alarmKey?: string;
  readBy?: string[];
  isReadByIds?: string[];
  createdAt: string;
  updatedAt?: string;
}

export interface ChatMessage {
  id: string;
  storeId: string;
  senderId: string;
  senderName: string;
  senderRole: string;
  text: string;
  timestamp: number;
  tag?: 'umum' | 'urgent' | 'live' | 'shift';
  recipientId?: string; // Optional: specific employee or 'owner' for 1-on-1 personal chat
  recipientName?: string;
  recipientRole?: string;
}

export interface SteamSortirRecord {
  id: string;
  storeId: string;
  date: string;
  ballInventoryId?: string;
  inventoryBallId?: string;
  ballName: string;
  weightKg?: number; // Berat ball (kg)
  ballWeightKg?: number;
  totalPcsProcessed?: number;
  recordedById?: string;
  recordedBy?: string;
  sortirRecordId?: string;
  processType: 'sortir' | 'steam' | 'bongkar_ball' | 'sortir_dan_steam';
  sortirScope?: SortirWorkScope;
  employeeIds: string[];
  employeeNames: string[];
  pcsTotal: number;
  pcsLayakJual: number;
  pcsReject: number;
  pcsKepala?: number; // Kategori kelas Kepala
  pcsBadan?: number; // Kategori kelas Badan
  pcsKaki?: number; // Kategori kelas Kaki
  ballQuality?: BallQualityGrade; // Klasifikasi kualitas ball
  costPerPcs?: number; // Optional: jasa per pcs dihapus dari form, upah melalui absensi
  totalCost?: number;
  status: 'proses' | 'selesai';
  notes?: string;
  customFields?: Record<string, string | number>;
  createdAt: string;
}

export type ActiveTab = ViewState;

export type PeriodFilter = 'daily' | 'weekly' | 'monthly' | 'all';

export type SalesRewardType =
  | 'salary_percent'
  | 'session_omzet_percent'
  | 'daily_omzet_percent'
  | 'fixed_cash'
  | 'item_reward'
  | 'punishment_task'
  | 'punishment_extra_shift'
  | 'punishment_cash_cut';

export type SalesRewardTargetType = 'pcs' | 'omzet' | 'pcs_or_omzet' | 'pcs_and_omzet';

export type SalesRewardOutcomeMode = 'reward' | 'punishment';

export type SalesRewardZoneStatus = 'reward' | 'neutral' | 'punishment';

export interface SalesRewardPrizeOption {
  id: string;
  label: string;
  rewardType: SalesRewardType;
  value: number;
  chancePercent: number;
  isActive: boolean;
  color?: string;
  order: number;
}

export interface SalesRewardConfig {
  enabled: boolean;
  targetType: SalesRewardTargetType;
  minPcsExclusive: number;
  minOmzetTarget: number;
  punishmentEnabled: boolean;
  punishmentTargetType: SalesRewardTargetType;
  maxPcsForPunishment: number;
  maxOmzetForPunishment: number;
  lockedForNonOwner: boolean;
  prizes: SalesRewardPrizeOption[];
  punishments: SalesRewardPrizeOption[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface SalesRewardClaim {
  id: string;
  storeId: string;
  date: string;
  saleId?: string;
  saleChannelName?: string;
  employeeId?: string;
  employeeName: string;
  pcsSold: number;
  sessionOmzet: number;
  dailyOmzet: number;
  dailySalaryBase: number;
  outcomeMode?: SalesRewardOutcomeMode;
  targetMet?: boolean;
  targetSummary?: string;
  prizeId: string;
  prizeLabel: string;
  rewardType: SalesRewardType;
  rewardValue: number;
  chancePercent: number;
  calculatedAmount: number;
  status: 'pending' | 'delivered';
  notes?: string;
  spunById?: string;
  spunByName: string;
  createdAt: string;
  updatedAt?: string;
  isDeleted?: boolean;
  deletedAt?: string;
}

export type InputLayoutFormatKey =
  | 'kehadiran'
  | 'penjualan'
  | 'stok'
  | 'steam'
  | 'bongkar_ball'
  | 'pengukuran'
  | 'daftar_ball'
  | 'retur'
  | 'cashflow'
  | 'topup_iklan'
  | 'keuangan_pribadi';

export type CustomInputFieldType =
  | 'text'
  | 'number'
  | 'rupiah'
  | 'date'
  | 'textarea'
  | 'select';

export interface CustomInputFieldDef {
  id: string;
  label: string;
  type: CustomInputFieldType;
  required?: boolean;
  placeholder?: string;
  options?: string[];
}

export interface InputFormatLayoutConfig {
  hiddenFieldKeys: string[];
  customFields: CustomInputFieldDef[];
  updatedAt?: string;
  updatedBy?: string;
}




