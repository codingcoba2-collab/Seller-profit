import React, { useState, useMemo, useEffect } from 'react';
import { StorageService } from '../../services/storage';
import {
  AttendanceRecord,
  BallInventory,
  CurrentUser,
  Employee,
  SalesChannel,
  SalesRecord,
  SteamSortirRecord,
} from '../../types';
import {
  ballQualityMeta,
  evaluateBallQuality,
  formatAttendanceRole,
  formatDateIndo,
  formatExtraJobSummary,
  formatNumber,
  formatRupiah,
  formatSortirScopeSummary,
  formatTrainingSummary,
  getTodayString,
  inventoryUnitLabels,
  salesChannelLabels,
} from '../../utils/formatters';
import { EmployeeConfirmModal } from './EmployeeConfirmModal';
import { resolveCurrentEmployeeProfile } from '../../utils/employeeSalary';
import { getAttendanceOwnerVerificationStatus } from '../../utils/attendanceAudit';
import { formatDecimalQty, resolveSaleHostCount } from '../../utils/incentiveCalculator';
import {
  EmployeeModuleTab,
  getEmployeePermissions,
  isOwnEmployeeRecord,
  isRecordInputtedByUser,
} from '../../utils/employeePermissions';
import {
  CustomLayoutFieldsDetails,
  useStoreInputLayout,
} from '../../components/InputLayoutManager';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';

export type EmployeeDataSubTab = EmployeeModuleTab;

interface EmployeeDataViewsProps {
  activeSubTab: EmployeeDataSubTab;
  onChangeSubTab?: (tab: EmployeeDataSubTab) => void;
  currentUser: CurrentUser;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
  onGoToInput: (tab: EmployeeDataSubTab) => void;
  onEditAttendance: (att: AttendanceRecord) => void;
  onEditSale: (sale: SalesRecord) => void;
  onEditInventory?: (ball: BallInventory) => void;
  onEditMeasurement: (rec: SteamSortirRecord) => void;
  theme?: 'light' | 'dark';
}

const DATA_TITLES: Record<EmployeeDataSubTab, string> = {
  kehadiran: 'Data Kehadiran',
  penjualan: 'Data Omzet & Pcs Terjual',
  stok: 'Data Stok & Modal Ball',
  steam: 'Data Pengerjaan Steam',
  bongkar_ball: 'Data Bongkar Ball',
  pengukuran: 'Data Total Barang Diukur',
};

const DATA_TAB_LABELS: Record<EmployeeDataSubTab, string> = {
  kehadiran: 'Kehadiran',
  penjualan: 'Data Penjualan',
  stok: 'Stok Ball',
  steam: 'Steam',
  bongkar_ball: 'Bongkar Ball',
  pengukuran: 'Pengukuran',
};

const formatShortDate = (dateStr: string) => {
  if (!dateStr) return '-';
  const parts = dateStr.slice(0, 10).split('-');
  if (parts.length !== 3) return dateStr;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const idx = parseInt(parts[1], 10) - 1;
  return `${parseInt(parts[2], 10)} ${months[idx] || parts[1]} '${parts[0].slice(-2)}`;
};

const formatMonthLabel = (ym: string) => {
  if (!ym || !ym.includes('-')) return ym;
  const [y, m] = ym.split('-');
  const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  return `${months[parseInt(m, 10) - 1] || m} ${y}`;
};

export const EmployeeDataViews: React.FC<EmployeeDataViewsProps> = ({
  activeSubTab,
  onChangeSubTab,
  currentUser,
  onNotify,
  onGoToInput,
  onEditAttendance,
  onEditSale,
  onEditInventory,
  onEditMeasurement,
  theme = 'light',
}) => {
  const isDark = theme === 'dark';
  const storeId = currentUser.storeId;
  const todayStr = getTodayString();
  const permissions = useMemo(() => getEmployeePermissions(currentUser), [currentUser]);
  const myEmployee = useMemo(() => resolveCurrentEmployeeProfile(currentUser), [currentUser]);

  useEffect(() => {
    if (!permissions.allowedDataTabs.includes(activeSubTab)) {
      onChangeSubTab?.(permissions.allowedDataTabs[0] || 'kehadiran');
    }
  }, [activeSubTab, permissions.allowedDataTabs, onChangeSubTab]);

  const [attendanceList, setAttendanceList] = useState<AttendanceRecord[]>(() => StorageService.getAttendance(storeId));
  const [salesList, setSalesList] = useState<SalesRecord[]>(() => StorageService.getSales(storeId));
  const [inventoryList, setInventoryList] = useState<BallInventory[]>(() => StorageService.getInventory(storeId));
  const [measurementList, setMeasurementList] = useState<SteamSortirRecord[]>(() => StorageService.getSteamSortir(storeId));
  const [employees, setEmployees] = useState<Employee[]>(() => StorageService.getEmployees(storeId));

  useEffect(() => {
    const refresh = () => {
      setAttendanceList(StorageService.getAttendance(storeId));
      setSalesList(StorageService.getSales(storeId));
      setInventoryList(StorageService.getInventory(storeId));
      setMeasurementList(StorageService.getSteamSortir(storeId));
      setEmployees(StorageService.getEmployees(storeId));
    };
    const unsub = StorageService.subscribe(refresh);
    return () => unsub();
  }, [storeId]);

  const [searchQuery, setSearchQuery] = useState('');
  const [periodFilter, setPeriodFilter] = useState<'all' | 'today' | 'weekly' | 'monthly' | 'specific_month'>('all');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => todayStr.slice(0, 7));
  const [showMonthlySales, setShowMonthlySales] = useState(false);

  const [detailAttendance, setDetailAttendance] = useState<AttendanceRecord | null>(null);
  const [detailSale, setDetailSale] = useState<SalesRecord | null>(null);
  const [detailInventory, setDetailInventory] = useState<BallInventory | null>(null);
  const [detailMeasurement, setDetailMeasurement] = useState<SteamSortirRecord | null>(null);

  const [attLayout] = useStoreInputLayout(storeId, 'kehadiran');
  const [saleLayout] = useStoreInputLayout(storeId, 'penjualan');
  const [stokLayout] = useStoreInputLayout(storeId, 'stok');
  const [steamLayout] = useStoreInputLayout(storeId, 'steam');
  const [bbLayout] = useStoreInputLayout(storeId, 'bongkar_ball');
  const [measLayout] = useStoreInputLayout(storeId, 'pengukuran');

  const [confirmDelete, setConfirmDelete] = useState<{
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

  const shiftMonth = (delta: number) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const matchPeriod = (dateStr: string) => {
    if (periodFilter === 'all') return true;
    if (!dateStr) return false;
    if (periodFilter === 'today') return dateStr === todayStr;
    if (periodFilter === 'weekly') {
      const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
      return dateStr >= weekAgo && dateStr <= todayStr;
    }
    if (periodFilter === 'monthly') return dateStr.startsWith(todayStr.slice(0, 7));
    if (periodFilter === 'specific_month') return dateStr.startsWith(selectedMonth);
    return true;
  };

  // =========================================================================
  // FILTERED DATASETS
  // =========================================================================
  const filteredAttendance = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return attendanceList
      .filter((a) => permissions.canViewAllData || isRecordInputtedByUser(currentUser, myEmployee, a, true))
      .filter((a) => matchPeriod(a.date))
      .filter(
        (a) =>
          !q ||
          a.employeeName.toLowerCase().includes(q) ||
          (a.notes || '').toLowerCase().includes(q) ||
          (a.trainingTraineeName || '').toLowerCase().includes(q) ||
          (a.trainingTrainerName || '').toLowerCase().includes(q)
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [attendanceList, permissions.canViewAllData, currentUser, myEmployee, searchQuery, periodFilter, selectedMonth, todayStr]);

  const attTotalHours = filteredAttendance.reduce((sum, a) => {
    const emp = employees.find((e) => e.id === a.employeeId) || myEmployee;
    const comp = StorageService.resolveAttendanceCompensation(storeId, a, emp);
    return sum + (comp.salaryType === 'hourly' ? a.hoursWorked || 0 : 0);
  }, 0);
  const attDailyShifts = filteredAttendance.filter((a) => {
    const emp = employees.find((e) => e.id === a.employeeId) || myEmployee;
    return StorageService.resolveAttendanceCompensation(storeId, a, emp).salaryType !== 'hourly';
  }).length;

  const filteredSales = useMemo(() => {
    if (!permissions.canViewSalesData) return [];
    const q = searchQuery.trim().toLowerCase();
    return salesList
      .filter((s) => matchPeriod(s.date))
      .filter((s) => {
        if (!q) return true;
        const ch = (s.channelName || s.salesChannel || '').toLowerCase();
        const mentorEntries = s.trainingMentorsByHost
          ? (Object.values(s.trainingMentorsByHost) as Array<{ mentorId?: string; mentorName?: string } | undefined>)
          : [];
        const mentorText = [
          s.trainingMentorName || '',
          ...mentorEntries.map((m) => m?.mentorName || ''),
        ]
          .join(' ')
          .toLowerCase();
        return (
          ch.includes(q) ||
          (s.notes || '').toLowerCase().includes(q) ||
          (s.hostNames || []).join(' ').toLowerCase().includes(q) ||
          (s.adminNames || []).join(' ').toLowerCase().includes(q) ||
          mentorText.includes(q)
        );
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [salesList, permissions.canViewSalesData, searchQuery, periodFilter, selectedMonth, todayStr]);

  const salesTotalOmzet = filteredSales.reduce((sum, s) => sum + (s.omzet || 0), 0);
  const salesTotalPcs = filteredSales.reduce((sum, s) => sum + (s.pcsSold || 0), 0);
  const salesTotalPackages = filteredSales.reduce((sum, s) => sum + (s.packagesSold || 0), 0);
  const salesHostShareInfo = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || filteredSales.length === 0) return { hasSplit: false, sharePcs: salesTotalPcs };
    const matchedByHost = filteredSales.some((s) =>
      (s.hostNames || []).some((hn) => (hn || '').toLowerCase().includes(q))
    );
    if (!matchedByHost) return { hasSplit: false, sharePcs: salesTotalPcs };
    let hasSplit = false;
    const sharePcs = filteredSales.reduce((sum, s) => {
      const hostCount = resolveSaleHostCount(s, employees);
      if (hostCount > 1) hasSplit = true;
      return sum + (s.pcsSold || 0) / hostCount;
    }, 0);
    return { hasSplit, sharePcs };
  }, [filteredSales, searchQuery, employees, salesTotalPcs]);

  const monthlySalesSummary = useMemo(() => {
    if (!permissions.canViewSalesData) return [];
    const map = new Map<string, { month: string; omzet: number; pcs: number; packages: number; count: number }>();
    salesList.forEach((s) => {
      const ym = s.date ? s.date.slice(0, 7) : '';
      if (!ym) return;
      const cur = map.get(ym) || { month: ym, omzet: 0, pcs: 0, packages: 0, count: 0 };
      cur.omzet += s.omzet || 0;
      cur.pcs += s.pcsSold || 0;
      cur.packages += s.packagesSold || 0;
      cur.count += 1;
      map.set(ym, cur);
    });
    return Array.from(map.values()).sort((a, b) => b.month.localeCompare(a.month));
  }, [salesList, permissions.canViewSalesData]);

  const filteredInventory = useMemo(() => {
    if (!permissions.isOwner) return [];
    const q = searchQuery.trim().toLowerCase();
    return inventoryList
      .filter((inv) => matchPeriod(inv.date))
      .filter(
        (inv) =>
          !q ||
          (inv.ballType || '').toLowerCase().includes(q) ||
          (inv.notes || '').toLowerCase().includes(q) ||
          (inventoryUnitLabels[inv.unitType || 'ball_karung'] || '').toLowerCase().includes(q)
      )
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  }, [inventoryList, permissions.isOwner, searchQuery, periodFilter, selectedMonth, todayStr]);

  const stockSummary = useMemo(
    () => (permissions.isOwner ? StorageService.calculateStock(storeId) : null),
    [permissions.isOwner, storeId, inventoryList, measurementList, salesList]
  );
  const stokTotalPcs = filteredInventory.reduce((sum, inv) => sum + (inv.pcsCount || inv.pcsTotal || 0), 0);
  const stokTotalModal = filteredInventory.reduce(
    (sum, inv) => sum + (inv.modalPrice || 0) + (inv.shippingCost || 0) + (inv.steamCost || 0) + (inv.sortirCost || 0),
    0
  );

  const filteredMeasurements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return measurementList
      .filter((m) => permissions.canViewAllData || isRecordInputtedByUser(currentUser, myEmployee, m, false))
      .filter((m) => {
        if (activeSubTab === 'steam') return m.processType === 'steam';
        if (activeSubTab === 'bongkar_ball') return m.processType === 'bongkar_ball';
        if (activeSubTab === 'pengukuran') return m.processType !== 'steam' && m.processType !== 'bongkar_ball';
        return true;
      })
      .filter((m) => matchPeriod(m.date))
      .filter(
        (m) =>
          !q ||
          (m.ballName || '').toLowerCase().includes(q) ||
          (m.notes || '').toLowerCase().includes(q) ||
          (m.employeeNames || []).join(' ').toLowerCase().includes(q)
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [measurementList, permissions.canViewAllData, permissions.isOwner, currentUser, myEmployee, activeSubTab, searchQuery, periodFilter, selectedMonth, todayStr]);

  const measTotalPcs = filteredMeasurements.reduce((sum, m) => sum + (m.pcsTotal || m.totalPcsProcessed || 0), 0);
  const measLayakPcs = filteredMeasurements.reduce((sum, m) => sum + (m.pcsLayakJual || 0), 0);
  const measRejectPcs = filteredMeasurements.reduce((sum, m) => sum + (m.pcsReject || 0), 0);

  return (
    <div className="space-y-4">
      {permissions.allowedDataTabs.length > 1 && onChangeSubTab && (
        <div className={`flex items-center gap-1.5 p-1.5 border rounded-xl overflow-x-auto ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
          {permissions.allowedDataTabs.map((tabKey) => {
            const active = activeSubTab === tabKey;
            return (
              <button
                key={tabKey}
                type="button"
                onClick={() => onChangeSubTab(tabKey)}
                className={`flex-1 min-w-[110px] px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white shadow-xs'
                    : isDark
                    ? 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/80'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {DATA_TAB_LABELS[tabKey]}
              </button>
            );
          })}
        </div>
      )}

      <div className="px-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className={`text-base sm:text-lg font-extrabold tracking-tight ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
          {DATA_TITLES[activeSubTab]}
        </h2>
        {!permissions.canViewAllData && (
          <span className={`text-[11px] font-semibold px-2.5 py-1 rounded-lg ${isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'}`}>
            {activeSubTab === 'penjualan'
              ? permissions.canEditSales
                ? 'Akses Data Penjualan Toko'
                : 'Akses Lihat Data Penjualan (Read-Only)'
              : 'Hanya Data Inputan Anda'}
          </span>
        )}
      </div>

      {/* Filter & Search Toolbar */}
      <div className={`border rounded-2xl p-3 sm:p-4 flex flex-wrap items-center gap-2.5 ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { key: 'all', label: 'Semua' },
            { key: 'today', label: 'Hari Ini' },
            { key: 'weekly', label: '7 Hari' },
            { key: 'monthly', label: 'Bulan Ini' },
            { key: 'specific_month', label: 'Pilih Bulan' },
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setPeriodFilter(opt.key as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                periodFilter === opt.key
                  ? isDark
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-900 text-white'
                  : isDark
                  ? 'bg-slate-900 text-slate-300 hover:text-white border border-slate-700'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {periodFilter === 'specific_month' && (
          <div className={`flex items-center gap-1 border rounded-lg px-2 py-1 ${isDark ? 'border-slate-700 bg-slate-900' : 'border-slate-200 bg-slate-50'}`}>
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className={`p-0.5 cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'}`}
              title="Bulan Sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
              className={`text-xs font-semibold border-none bg-transparent !border-0 !shadow-none px-1 py-0.5 ${isDark ? 'text-slate-100' : ''}`}
            />
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className={`p-0.5 cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'}`}
              title="Bulan Berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}

        <div className="relative flex-1 min-w-[180px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari data..."
            className={`w-full pl-8 pr-3 py-1.5 rounded-lg border text-xs ${isDark ? 'border-slate-700 bg-slate-900 text-slate-100' : 'border-slate-200'}`}
          />
        </div>

        {permissions.allowedInputTabs.includes(activeSubTab) && (
          <button
            type="button"
            onClick={() => onGoToInput(activeSubTab)}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Input Baru</span>
          </button>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: DATA KEHADIRAN */}
      {/* ===================================================================== */}
      {activeSubTab === 'kehadiran' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className={`border rounded-xl p-3.5 ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Total Kehadiran</div>
              <div className={`text-lg sm:text-xl font-bold font-mono-num mt-0.5 ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                {formatNumber(filteredAttendance.length)} sesi
              </div>
            </div>
            <div className={`border rounded-xl p-3.5 ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Total Jam Kerja</div>
              <div className={`text-lg sm:text-xl font-bold font-mono-num mt-0.5 ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                {attTotalHours} jam
              </div>
            </div>
            <div className={`border rounded-xl p-3.5 ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Shift Harian</div>
              <div className={`text-lg sm:text-xl font-bold font-mono-num mt-0.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                {formatNumber(attDailyShifts)} hari
              </div>
            </div>
          </div>

          <div className={`border rounded-2xl overflow-hidden ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
            <table className="w-full text-left border-collapse table-fixed">
              <thead>
                <tr className={`border-b text-[10px] sm:text-xs font-semibold ${isDark ? 'bg-slate-900/70 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                  <th className="py-2.5 px-2.5 w-[20%]">Tanggal</th>
                  <th className="py-2.5 px-2.5 w-[26%]">Pegawai</th>
                  <th className="py-2.5 px-2.5 w-[24%]">Role</th>
                  <th className="py-2.5 px-2.5 w-[15%]">Durasi</th>
                  <th className="py-2.5 px-2 text-center w-[15%]">Aksi</th>
                </tr>
              </thead>
              <tbody className={`divide-y text-[10px] sm:text-xs ${isDark ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
                {filteredAttendance.length === 0 ? (
                  <tr>
                    <td colSpan={5} className={`py-8 text-center ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                      Belum ada data kehadiran pada periode ini.
                    </td>
                  </tr>
                ) : (
                  filteredAttendance.map((att) => {
                    const canModifyAtt =
                      permissions.canEditAttendance &&
                      (!permissions.canOnlySelfAttendance ||
                        isOwnEmployeeRecord(currentUser, myEmployee, att.employeeId, att.employeeName));
                    const trainingInfo = formatTrainingSummary(att);
                    const verification = getAttendanceOwnerVerificationStatus({
                      att,
                      allAttendance: attendanceList,
                      steamSortirLogs: measurementList,
                      employees,
                    });
                    return (
                      <tr
                        key={att.id}
                        onClick={() => setDetailAttendance(att)}
                        className={`transition-colors cursor-pointer ${
                          verification.status === 'pending'
                            ? isDark
                              ? 'bg-amber-950/25 hover:bg-amber-950/40'
                              : 'bg-amber-50/60 hover:bg-amber-50'
                            : verification.status === 'rejected'
                            ? isDark
                              ? 'bg-rose-950/25 hover:bg-rose-950/40'
                              : 'bg-rose-50/60 hover:bg-rose-50'
                            : isDark
                            ? 'hover:bg-slate-800/50'
                            : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className={`py-2.5 px-2.5 whitespace-nowrap ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          {formatShortDate(att.date)}
                        </td>
                        <td className={`py-2.5 px-2.5 font-semibold truncate ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                          {att.employeeName}
                        </td>
                        <td className={`py-2.5 px-2.5 ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                          <div className="truncate font-medium">{formatAttendanceRole(att.role)}</div>
                          {verification.status === 'pending' && (
                            <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${isDark ? 'bg-amber-950/60 text-amber-300 border-amber-800' : 'bg-amber-100 text-amber-800 border-amber-300'}`}>
                              Menunggu Verifikasi Owner
                            </span>
                          )}
                          {verification.status === 'rejected' && (
                            <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${isDark ? 'bg-rose-950/60 text-rose-300 border-rose-800' : 'bg-rose-100 text-rose-800 border-rose-300'}`}>
                              Ditolak Owner
                            </span>
                          )}
                          {verification.status === 'approved' && (
                            <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded border text-[9.5px] font-bold ${isDark ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800' : 'bg-emerald-100 text-emerald-800 border-emerald-300'}`}>
                              Diverifikasi Owner
                            </span>
                          )}
                          {trainingInfo && (
                            <div className={`text-[10px] font-semibold truncate mt-0.5 ${isDark ? 'text-orange-300' : 'text-orange-700'}`}>
                              {trainingInfo}
                            </div>
                          )}
                          {formatExtraJobSummary(att) && (
                            <div className={`text-[10px] font-semibold truncate mt-0.5 ${isDark ? 'text-sky-300' : 'text-sky-700'}`}>
                              {formatExtraJobSummary(att)}
                            </div>
                          )}
                        </td>
                        <td className={`py-2.5 px-2.5 font-semibold font-mono-num whitespace-nowrap ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                          {StorageService.resolveAttendanceCompensation(
                            storeId,
                            att,
                            employees.find((e) => e.id === att.employeeId) || myEmployee
                          ).salaryType === 'hourly'
                            ? `${att.hoursWorked} jam`
                            : '1 shift'}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          {canModifyAtt ? (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onEditAttendance(att);
                                }}
                                className={`p-1.5 rounded-lg cursor-pointer ${isDark ? 'text-blue-400 hover:bg-blue-950/60' : 'text-blue-600 hover:bg-blue-50'}`}
                                title="Edit"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDelete({
                                    isOpen: true,
                                    title: 'Hapus Data Kehadiran',
                                    message: `Hapus absensi ${att.employeeName} tanggal ${formatDateIndo(att.date)}?`,
                                    onConfirm: () => {
                                      setConfirmDelete((p) => ({ ...p, isOpen: false }));
                                      StorageService.deleteAttendance(att.id);
                                      onNotify('Data kehadiran dihapus.', 'info');
                                    },
                                  });
                                }}
                                className={`p-1.5 rounded-lg cursor-pointer ${isDark ? 'text-rose-400 hover:bg-rose-950/60' : 'text-rose-600 hover:bg-rose-50'}`}
                                title="Hapus"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400">-</span>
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
      )}

      {/* ===================================================================== */}
      {/* TAB 2: DATA OMZET & PCS TERJUAL */}
      {/* ===================================================================== */}
      {activeSubTab === 'penjualan' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
            <div className={`col-span-2 sm:col-span-1 border rounded-xl p-3.5 sm:p-4 ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Total Omzet</div>
              <div className={`text-lg sm:text-xl font-bold font-mono-num mt-0.5 whitespace-nowrap ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                {formatRupiah(salesTotalOmzet)}
              </div>
            </div>
            <div className={`border rounded-xl p-3.5 sm:p-4 ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Pcs Terjual</div>
              <div className={`text-base sm:text-xl font-bold font-mono-num mt-0.5 whitespace-nowrap ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                {formatNumber(salesTotalPcs)} pcs
              </div>
              {salesHostShareInfo.hasSplit && salesHostShareInfo.sharePcs !== salesTotalPcs && (
                <div className={`text-[10px] font-semibold mt-1 ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                  Porsi host (bagi rata multi-host): {formatDecimalQty(salesHostShareInfo.sharePcs)} pcs
                </div>
              )}
            </div>
            <div className={`border rounded-xl p-3.5 sm:p-4 ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Total Paket</div>
              <div className={`text-base sm:text-xl font-bold font-mono-num mt-0.5 whitespace-nowrap ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                {formatNumber(salesTotalPackages)} pkt
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowMonthlySales((prev) => !prev)}
              className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                showMonthlySales
                  ? isDark
                    ? 'bg-blue-950/60 border-blue-700 text-blue-300'
                    : 'bg-blue-50 border-blue-300 text-blue-700'
                  : isDark
                  ? 'bg-[#131822] border-slate-800 text-slate-300 hover:bg-slate-800'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{showMonthlySales ? 'Tutup Rekap Per Bulan' : 'Lihat Rekap Per Bulan'}</span>
            </button>
          </div>

          {showMonthlySales && (
            <div className={`border rounded-2xl overflow-hidden ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className={`px-4 py-2.5 border-b text-xs font-bold ${isDark ? 'bg-slate-900/70 border-slate-800 text-slate-200' : 'bg-slate-50 border-slate-200 text-slate-700'}`}>
                Ringkasan Omzet &amp; Pcs Per Bulan (Ketuk bulan untuk memfilter)
              </div>
              <table className="w-full text-left border-collapse table-fixed">
                <thead>
                  <tr className={`border-b text-[10px] sm:text-xs font-semibold ${isDark ? 'border-slate-800 text-slate-400' : 'border-slate-200 text-slate-500'}`}>
                    <th className="py-2 px-3 w-[34%]">Bulan</th>
                    <th className="py-2 px-2 w-[16%]">Sesi</th>
                    <th className="py-2 px-2 w-[20%]">Pcs</th>
                    <th className="py-2 px-3 text-right w-[30%]">Omzet</th>
                  </tr>
                </thead>
                <tbody className={`divide-y text-[10px] sm:text-xs ${isDark ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
                  {monthlySalesSummary.map((row) => (
                    <tr
                      key={row.month}
                      onClick={() => {
                        setSelectedMonth(row.month);
                        setPeriodFilter('specific_month');
                      }}
                      className={`cursor-pointer ${isDark ? 'hover:bg-blue-950/30' : 'hover:bg-blue-50/50'}`}
                    >
                      <td className={`py-2 px-3 font-semibold truncate ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>{formatMonthLabel(row.month)}</td>
                      <td className={`py-2 px-2 font-mono-num ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>{row.count}x</td>
                      <td className={`py-2 px-2 font-semibold font-mono-num ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>{formatNumber(row.pcs)} pcs</td>
                      <td className={`py-2 px-3 text-right font-bold font-mono-num ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>{formatRupiah(row.omzet)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className={`border rounded-2xl overflow-hidden ${isDark ? 'bg-[#131822] border-slate-800' : 'bg-white border-slate-200'}`}>
            <table className="w-full text-left border-collapse table-fixed">
              <thead>
                <tr className={`border-b text-[9px] min-[375px]:text-[10px] sm:text-xs font-semibold ${isDark ? 'bg-slate-900/70 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                  <th className="py-2.5 px-1.5 sm:px-3 w-[17%]">Tanggal</th>
                  <th className="py-2.5 px-1.5 sm:px-3 w-[20%]">Nama Host</th>
                  <th className="py-2.5 px-1.5 sm:px-3 w-[13%]">Pcs</th>
                  <th className="py-2.5 px-1.5 sm:px-3 w-[13%]">Paket</th>
                  <th className="py-2.5 px-1.5 sm:px-3 w-[22%]">Omzet</th>
                  <th className="py-2.5 px-1 sm:px-2 text-center w-[15%]">Aksi</th>
                </tr>
              </thead>
              <tbody className={`divide-y text-[8.5px] min-[375px]:text-[9.5px] sm:text-xs ${isDark ? 'divide-slate-800/80' : 'divide-slate-100'}`}>
                {filteredSales.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={`py-8 text-center ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                      Belum ada riwayat penjualan pada periode ini.
                    </td>
                  </tr>
                ) : (
                  filteredSales.map((sale) => {
                    const cleanName = StorageService.getCleanChannelName(sale.salesChannel || sale.channelName);
                    const chLabel = salesChannelLabels[sale.salesChannel as SalesChannel]?.label || cleanName;
                    const resolvedHostNames =
                      sale.hostNames && sale.hostNames.length > 0
                        ? sale.hostNames
                        : (sale.hostIds || [])
                            .map((id) => employees.find((e) => e.id === id)?.name)
                            .filter(Boolean) as string[];
                    const hostCount = sale.salesType === 'non_live' ? 1 : resolveSaleHostCount(sale, employees);
                    const hostDisplay =
                      resolvedHostNames.length > 0
                        ? resolvedHostNames.join(', ')
                        : sale.salesType === 'non_live'
                        ? 'Non-Live'
                        : '-';
                    const mentorDisplay =
                      sale.trainingMentorsByHost && Object.keys(sale.trainingMentorsByHost).length > 0
                        ? Array.from(
                            new Set(
                              (Object.values(sale.trainingMentorsByHost) as Array<{ mentorId?: string; mentorName?: string } | undefined>)
                                .map((m) => m?.mentorName || '')
                                .filter(Boolean)
                            )
                          ).join(', ')
                        : sale.trainingMentorName || '';
                    return (
                      <tr
                        key={sale.id}
                        onClick={() => setDetailSale(sale)}
                        className={`cursor-pointer transition-colors ${isDark ? 'hover:bg-slate-800/50' : 'hover:bg-slate-50/80'}`}
                      >
                        <td className={`py-2 px-1.5 sm:px-3 whitespace-nowrap ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          {formatShortDate(sale.date)}
                        </td>
                        <td className={`py-2 px-1.5 sm:px-3 font-semibold truncate ${isDark ? 'text-slate-100' : 'text-slate-900'}`} title={hostDisplay}>
                          <div>{hostDisplay}</div>
                          {mentorDisplay && (
                            <div className={`text-[8px] font-semibold truncate ${isDark ? 'text-orange-300' : 'text-orange-700'}`}>
                              🎓 Mentor: {mentorDisplay}
                            </div>
                          )}
                          {hostCount > 1 && (
                            <div className={`text-[8px] font-semibold ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                              ÷{hostCount} host ({formatDecimalQty((sale.pcsSold || 0) / hostCount)} pcs/org)
                            </div>
                          )}
                        </td>
                        <td className={`py-2 px-1.5 sm:px-3 font-semibold font-mono-num whitespace-nowrap ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                          {formatNumber(sale.pcsSold)} pcs
                        </td>
                        <td className={`py-2 px-1.5 sm:px-3 font-mono-num whitespace-nowrap ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                          {formatNumber(sale.packagesSold)} pkt
                        </td>
                        <td className={`py-2 px-1.5 sm:px-3 font-bold font-mono-num whitespace-nowrap ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                          {formatRupiah(sale.omzet)}
                        </td>
                        <td className="py-2 px-1 sm:px-2 text-center">
                          {permissions.canEditSales ? (
                            <div className="flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onEditSale(sale);
                                }}
                                className={`p-1 sm:p-1.5 rounded-lg cursor-pointer ${isDark ? 'text-blue-400 hover:bg-blue-950/60' : 'text-blue-600 hover:bg-blue-50'}`}
                                title="Edit"
                              >
                                <Edit3 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setConfirmDelete({
                                    isOpen: true,
                                    title: 'Hapus Transaksi Penjualan',
                                    message: `Hapus penjualan ${chLabel} tanggal ${formatDateIndo(sale.date)} senilai ${formatRupiah(sale.omzet)}?`,
                                    onConfirm: () => {
                                      setConfirmDelete((p) => ({ ...p, isOpen: false }));
                                      StorageService.deleteSale(sale.id);
                                      setSalesList(StorageService.getSales(storeId));
                                      onNotify('Data penjualan dihapus.', 'info');
                                    },
                                  });
                                }}
                                className={`p-1 sm:p-1.5 rounded-lg cursor-pointer ${isDark ? 'text-rose-400 hover:bg-rose-950/60' : 'text-rose-600 hover:bg-rose-50'}`}
                                title="Hapus"
                              >
                                <Trash2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-400">-</span>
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
      )}

      {/* ===================================================================== */}
      {/* TAB 3: DATA STOK & MODAL BALL (KHUSUS OWNER) */}
      {/* ===================================================================== */}
      {activeSubTab === 'stok' && permissions.isOwner && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <div className={`border rounded-xl p-3.5 ${isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Sisa Stok Tersedia</div>
              <div className={`text-base sm:text-xl font-bold font-mono-num mt-0.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                {formatNumber(stockSummary?.remainingStock || 0)} pcs
              </div>
            </div>
            <div className={`border rounded-xl p-3.5 ${isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Stok Masuk (Filter)</div>
              <div className={`text-base sm:text-xl font-bold font-mono-num mt-0.5 ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                {formatNumber(stokTotalPcs)} pcs
              </div>
            </div>
            <div className={`border rounded-xl p-3.5 ${isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'}`}>
              <div className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Total Modal</div>
              <div className={`text-sm sm:text-lg font-bold font-mono-num mt-0.5 truncate ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                {formatRupiah(stokTotalModal)}
              </div>
            </div>
          </div>

          <div className={`px-3.5 py-2.5 rounded-xl border text-[11px] font-medium ${isDark ? 'bg-blue-950/25 border-blue-800/60 text-blue-200' : 'bg-blue-50 border-blue-200 text-blue-800'}`}>
            Stok fisik toko hanya bertambah dari input <span className="font-bold">Data Stok &amp; Modal Ball</span> ini. Data steam, bongkar ball, dan pengukuran tidak menambah jumlah stok.
          </div>

          <div className={`border rounded-2xl overflow-hidden ${isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'}`}>
            <table className="w-full text-left border-collapse table-fixed">
              <thead>
                <tr className={`border-b text-[10px] sm:text-xs font-semibold ${isDark ? 'bg-slate-900/80 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                  <th className="py-2.5 px-2.5 w-[18%]">Tanggal</th>
                  <th className="py-2.5 px-2.5 w-[32%]">Nama / Kode Ball</th>
                  <th className="py-2.5 px-2.5 w-[16%]">Isi</th>
                  <th className="py-2.5 px-2.5 w-[19%]">HPP / Pcs</th>
                  <th className="py-2.5 px-2 text-center w-[15%]">Aksi</th>
                </tr>
              </thead>
              <tbody className={`divide-y text-[10px] sm:text-xs ${isDark ? 'divide-slate-800' : 'divide-slate-100'}`}>
                {filteredInventory.length === 0 ? (
                  <tr>
                    <td colSpan={5} className={`py-8 text-center ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                      Belum ada data stok ball pada periode ini.
                    </td>
                  </tr>
                ) : (
                  filteredInventory.map((inv) => (
                    <tr
                      key={inv.id}
                      onClick={() => setDetailInventory(inv)}
                      className={`cursor-pointer transition-colors ${isDark ? 'hover:bg-slate-800/60' : 'hover:bg-slate-50/80'}`}
                    >
                      <td className={`py-2.5 px-2.5 whitespace-nowrap ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        {formatShortDate(inv.date)}
                      </td>
                      <td className="py-2.5 px-2.5">
                        <div className={`font-semibold truncate ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>{inv.ballType}</div>
                        <span className={`inline-block text-[9px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                          {inv.weightKg || 45} kg • {inventoryUnitLabels[inv.unitType || 'ball_karung'] || 'Ball'}
                        </span>
                      </td>
                      <td className={`py-2.5 px-2.5 font-bold font-mono-num whitespace-nowrap ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                        {formatNumber(inv.pcsCount || 0)} pcs
                      </td>
                      <td className={`py-2.5 px-2.5 font-bold font-mono-num whitespace-nowrap ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                        {formatRupiah(inv.hppPerPcs || 0)}
                      </td>
                      <td className="py-2.5 px-2 text-center">
                        {permissions.canEditStock ? (
                          <div className="flex items-center justify-center gap-1">
                            {onEditInventory && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onEditInventory(inv);
                                }}
                                className={`p-1.5 rounded-lg cursor-pointer ${isDark ? 'text-blue-400 hover:bg-blue-950/60' : 'text-blue-600 hover:bg-blue-50'}`}
                                title="Edit"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDelete({
                                  isOpen: true,
                                  title: 'Hapus Data Stok Ball',
                                  message: `Hapus data stok "${inv.ballType}" (${formatNumber(inv.pcsCount || 0)} pcs)?`,
                                  onConfirm: () => {
                                    setConfirmDelete((p) => ({ ...p, isOpen: false }));
                                    StorageService.deleteInventory(inv.id);
                                    onNotify('Data stok ball dihapus.', 'info');
                                  },
                                });
                              }}
                              className={`p-1.5 rounded-lg cursor-pointer ${isDark ? 'text-rose-400 hover:bg-rose-950/60' : 'text-rose-600 hover:bg-rose-50'}`}
                              title="Hapus"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className={`text-[10px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>-</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4-6: DATA STEAM, BONGKAR BALL & PENGUKURAN */}
      {/* ===================================================================== */}
      {(activeSubTab === 'steam' ||
        activeSubTab === 'bongkar_ball' ||
        activeSubTab === 'pengukuran') && (() => {
        const totalLabel =
          activeSubTab === 'steam'
            ? 'Total Di-Steam'
            : activeSubTab === 'bongkar_ball'
            ? 'Total Dibongkar'
            : 'Total Diukur';

        const emptyLabel =
          activeSubTab === 'steam'
            ? 'Belum ada data pengerjaan steam pada periode ini.'
            : activeSubTab === 'bongkar_ball'
            ? 'Belum ada data bongkar ball pada periode ini.'
            : 'Belum ada data pengukuran barang pada periode ini.';

        const canEditThisTab =
          activeSubTab === 'steam'
            ? permissions.canEditSteam
            : activeSubTab === 'bongkar_ball'
            ? permissions.canEditBongkarBall
            : permissions.canEditMeasurement;

        return (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <div className={`border rounded-xl p-3.5 ${isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'}`}>
                <div className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{totalLabel}</div>
                <div className={`text-base sm:text-xl font-bold font-mono-num mt-0.5 ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                  {formatNumber(measTotalPcs)} pcs
                </div>
              </div>
              <div className={`border rounded-xl p-3.5 ${isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'}`}>
                <div className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Layak Jual</div>
                <div className={`text-base sm:text-xl font-bold font-mono-num mt-0.5 ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                  {formatNumber(measLayakPcs)} pcs
                </div>
              </div>
              <div className={`border rounded-xl p-3.5 ${isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'}`}>
                <div className={`text-[11px] font-medium ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Reject</div>
                <div className={`text-base sm:text-xl font-bold font-mono-num mt-0.5 ${isDark ? 'text-rose-400' : 'text-rose-600'}`}>
                  {formatNumber(measRejectPcs)} pcs
                </div>
              </div>
            </div>

            <div className={`border rounded-2xl overflow-hidden ${isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'}`}>
              <table className="w-full text-left border-collapse table-fixed">
                <thead>
                  <tr className={`border-b text-[10px] sm:text-xs font-semibold ${isDark ? 'bg-slate-900/80 border-slate-800 text-slate-300' : 'bg-slate-50 border-slate-200 text-slate-600'}`}>
                    <th className="py-2.5 px-2.5 w-[20%]">Tanggal</th>
                    <th className="py-2.5 px-2.5 w-[30%]">Barang / Ball</th>
                    <th className="py-2.5 px-2.5 w-[18%]">Total Pcs</th>
                    <th className="py-2.5 px-2.5 w-[17%]">Layak</th>
                    <th className="py-2.5 px-2 text-center w-[15%]">Aksi</th>
                  </tr>
                </thead>
                <tbody className={`divide-y text-[10px] sm:text-xs ${isDark ? 'divide-slate-800' : 'divide-slate-100'}`}>
                  {filteredMeasurements.length === 0 ? (
                    <tr>
                      <td colSpan={5} className={`py-8 text-center ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
                        {emptyLabel}
                      </td>
                    </tr>
                  ) : (
                    filteredMeasurements.map((rec) => {
                      const processBadge =
                        rec.processType === 'steam'
                          ? 'Steam'
                          : rec.processType === 'bongkar_ball'
                          ? 'Bongkar Ball'
                          : rec.processType === 'sortir'
                          ? 'Sortir'
                          : rec.processType === 'sortir_dan_steam'
                          ? 'Sortir + Steam'
                          : 'Pengukuran';
                      return (
                        <tr
                          key={rec.id}
                          onClick={() => setDetailMeasurement(rec)}
                          className={`cursor-pointer transition-colors ${isDark ? 'hover:bg-slate-800/60' : 'hover:bg-slate-50/80'}`}
                        >
                          <td className={`py-2.5 px-2.5 whitespace-nowrap ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                            {formatShortDate(rec.date)}
                          </td>
                          <td className="py-2.5 px-2.5">
                            <div className={`font-semibold truncate ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>{rec.ballName}</div>
                            {activeSubTab === 'pengukuran' && (
                              <span className={`inline-block text-[9px] font-semibold ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                                {processBadge}
                              </span>
                            )}
                            {formatSortirScopeSummary(rec) && (
                              <div className={`text-[9.5px] font-semibold truncate ${isDark ? 'text-teal-300' : 'text-teal-700'}`}>
                                {formatSortirScopeSummary(rec)}
                              </div>
                            )}
                          </td>
                          <td className={`py-2.5 px-2.5 font-bold font-mono-num whitespace-nowrap ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                            {formatNumber(rec.pcsTotal || rec.totalPcsProcessed || 0)} pcs
                          </td>
                          <td className={`py-2.5 px-2.5 font-semibold font-mono-num whitespace-nowrap ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                            {formatNumber(rec.pcsLayakJual || 0)} pcs
                          </td>
                          <td className="py-2.5 px-2 text-center">
                            {canEditThisTab ? (
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEditMeasurement(rec);
                                  }}
                                  className={`p-1.5 rounded-lg cursor-pointer ${isDark ? 'text-blue-400 hover:bg-blue-950/60' : 'text-blue-600 hover:bg-blue-50'}`}
                                  title="Edit"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setConfirmDelete({
                                      isOpen: true,
                                      title: `Hapus Data ${processBadge}`,
                                      message: `Hapus data ${processBadge.toLowerCase()} "${rec.ballName}" (${formatNumber(rec.pcsTotal || 0)} pcs)?`,
                                      onConfirm: () => {
                                        setConfirmDelete((p) => ({ ...p, isOpen: false }));
                                        StorageService.deleteSteamSortir(rec.id);
                                        onNotify(`Data ${processBadge.toLowerCase()} dihapus.`, 'info');
                                      },
                                    });
                                  }}
                                  className={`p-1.5 rounded-lg cursor-pointer ${isDark ? 'text-rose-400 hover:bg-rose-950/60' : 'text-rose-600 hover:bg-rose-50'}`}
                                  title="Hapus"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <span className={`text-[10px] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>-</span>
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
        );
      })()}

      {/* DETAIL MODAL: KEHADIRAN */}
      {detailAttendance && (() => {
        const canModifyDetail =
          permissions.canEditAttendance &&
          (!permissions.canOnlySelfAttendance ||
            isOwnEmployeeRecord(currentUser, myEmployee, detailAttendance.employeeId, detailAttendance.employeeName));
        const isTrainingAtt =
          (detailAttendance.role || '').toLowerCase().includes('training') ||
          Boolean(detailAttendance.trainingTraineeName) ||
          Boolean(detailAttendance.trainingTrainerName);
        const detailVerification = getAttendanceOwnerVerificationStatus({
          att: detailAttendance,
          allAttendance: attendanceList,
          steamSortirLogs: measurementList,
          employees,
        });

        return (
          <div
            onClick={() => setDetailAttendance(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md border rounded-2xl shadow-xl overflow-hidden flex flex-col ${
                isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <div className={`px-5 py-4 border-b flex items-center justify-between ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
                <div>
                  <h3 className={`text-sm font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>Detail Kehadiran Shift</h3>
                  <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{formatDateIndo(detailAttendance.date)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailAttendance(null)}
                  className={`p-1.5 rounded-lg cursor-pointer ${
                    isDark ? 'text-slate-400 hover:text-slate-200 hover:bg-slate-800' : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-5 space-y-3 text-xs">
                {detailVerification.status === 'pending' && (
                  <div className={`p-3 rounded-xl border space-y-1 ${isDark ? 'bg-amber-950/40 border-amber-700/60 text-amber-200' : 'bg-amber-50 border-amber-300 text-amber-900'}`}>
                    <div className="font-bold">Menunggu Verifikasi Owner</div>
                    <p className="text-[11px] leading-relaxed">{detailVerification.reason}</p>
                  </div>
                )}
                {detailVerification.status === 'rejected' && (
                  <div className={`p-3 rounded-xl border space-y-1 ${isDark ? 'bg-rose-950/40 border-rose-700/60 text-rose-200' : 'bg-rose-50 border-rose-300 text-rose-900'}`}>
                    <div className="font-bold">Kehadiran Ditolak Owner (Rp 0)</div>
                    <p className="text-[11px] leading-relaxed">{detailVerification.reason}</p>
                  </div>
                )}
                {detailVerification.status === 'approved' && (
                  <div className={`p-2.5 rounded-xl border font-semibold ${isDark ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-300' : 'bg-emerald-50 border-emerald-200 text-emerald-800'}`}>
                    Diverifikasi Owner{detailAttendance.ownerVerifiedBy ? ` (${detailAttendance.ownerVerifiedBy})` : ''}
                  </div>
                )}

                <div className={`p-3.5 rounded-xl border flex items-center justify-between ${isDark ? 'bg-blue-950/40 border-blue-800/70' : 'bg-blue-50 border-blue-200'}`}>
                  <div>
                    <div className={`text-[10px] font-semibold uppercase ${isDark ? 'text-blue-300' : 'text-blue-700'}`}>Durasi Kerja</div>
                    <div className={`text-lg font-bold font-mono-num ${isDark ? 'text-blue-300' : 'text-blue-700'}`}>
                      {StorageService.resolveAttendanceCompensation(
                        storeId,
                        detailAttendance,
                        employees.find((e) => e.id === detailAttendance.employeeId) || myEmployee
                      ).salaryType === 'hourly'
                        ? `${detailAttendance.hoursWorked} jam`
                        : '1 shift harian'}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Pegawai</div>
                    <div className={`text-xs font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>{detailAttendance.employeeName}</div>
                  </div>
                </div>

                <div className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-100'}`}>
                  <div className="py-2 flex justify-between gap-3">
                    <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Role Pekerjaan</span>
                    <span className={`font-semibold text-right ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                      {formatAttendanceRole(detailAttendance.role)}
                    </span>
                  </div>

                  {isTrainingAtt && (
                    <>
                      <div className="py-2 flex justify-between gap-3">
                        <span className={`font-medium ${isDark ? 'text-orange-400' : 'text-orange-700'}`}>Calon Pegawai Ditraining</span>
                        <span className={`font-bold text-right ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                          {detailAttendance.trainingTraineeName || '-'}
                        </span>
                      </div>
                      <div className="py-2 flex justify-between gap-3">
                        <span className={`font-medium ${isDark ? 'text-orange-400' : 'text-orange-700'}`}>Atas Nama Trainer</span>
                        <span className={`font-bold text-right ${isDark ? 'text-orange-300' : 'text-orange-700'}`}>
                          {detailAttendance.trainingTrainerName || '-'}
                        </span>
                      </div>
                    </>
                  )}

                  {detailAttendance.extraJobEnabled && (
                    <div className="py-2 flex justify-between gap-3">
                      <span className={`font-medium ${isDark ? 'text-sky-400' : 'text-sky-700'}`}>Extra Job Assisten</span>
                      <span className={`font-bold text-right ${isDark ? 'text-sky-300' : 'text-sky-800'}`}>
                        {formatExtraJobSummary(detailAttendance) || 'Aktif'}
                      </span>
                    </div>
                  )}

                  {detailAttendance.notes && (
                    <div className="py-2">
                      <span className={`block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Catatan</span>
                      <p className={`p-2.5 rounded-lg border ${isDark ? 'text-slate-200 bg-slate-900 border-slate-800' : 'text-slate-800 bg-slate-50 border-slate-200'}`}>
                        {detailAttendance.notes}
                      </p>
                    </div>
                  )}
                </div>

                <CustomLayoutFieldsDetails
                  layout={attLayout}
                  customFields={detailAttendance.customFields}
                  theme={theme}
                />
              </div>

              <div className={`px-5 py-3.5 border-t flex items-center justify-between gap-2 ${isDark ? 'border-slate-800 bg-slate-900/70' : 'border-slate-100 bg-slate-50'}`}>
                <button
                  type="button"
                  onClick={() => setDetailAttendance(null)}
                  className={`px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                    isDark ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800' : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  Tutup
                </button>
                {canModifyDetail && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailAttendance;
                      setDetailAttendance(null);
                      onEditAttendance(target);
                    }}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Kehadiran</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* DETAIL MODAL: PENJUALAN */}
      {detailSale && (
        <div
          onClick={() => setDetailSale(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md max-h-[88vh] border rounded-2xl shadow-xl overflow-hidden flex flex-col ${
              isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className={`px-5 py-4 border-b flex items-center justify-between shrink-0 ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
              <div>
                <h3 className={`text-sm font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>Detail Transaksi Penjualan</h3>
                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{formatDateIndo(detailSale.date)}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailSale(null)}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  isDark ? 'text-slate-400 hover:text-slate-200 hover:bg-slate-800' : 'text-slate-400 hover:text-slate-700 hover:bg-slate-100'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3 text-xs overflow-y-auto flex-1">
              {(() => {
                const feeInfo = StorageService.getFeeForChannel(storeId, detailSale.salesChannel || detailSale.channelName);
                const adminCut = Math.round(((feeInfo.adminPercentage || 0) / 100) * (detailSale.omzet || 0));
                const serviceCut = (detailSale.packagesSold || 0) * (feeInfo.serviceFeePerOrder || 0);
                const sameDayOmzet = salesList
                  .filter((s) => s.date === detailSale.date)
                  .reduce((sum, s) => sum + (s.omzet || 0), 0);

                return (
                  <>
                    <div className={`p-3.5 rounded-xl border flex items-center justify-between ${isDark ? 'bg-emerald-950/40 border-emerald-800/70' : 'bg-emerald-50 border-emerald-200'}`}>
                      <div>
                        <div className={`text-[10px] font-semibold uppercase ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>Omzet Hari Itu</div>
                        <div className={`text-lg font-bold font-mono-num ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                          {formatRupiah(detailSale.omzet)}
                        </div>
                        {sameDayOmzet > detailSale.omzet && (
                          <div className={`text-[10px] ${isDark ? 'text-emerald-400' : 'text-emerald-600'}`}>
                            Total tanggal sama: {formatRupiah(sameDayOmzet)}
                          </div>
                        )}
                      </div>
                      <div className="text-right">
                        <div className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Channel</div>
                        <div className={`text-xs font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                          {StorageService.getCleanChannelName(detailSale.salesChannel || detailSale.channelName)}
                        </div>
                      </div>
                    </div>

                    <div className={`p-3 rounded-xl border space-y-1.5 ${isDark ? 'bg-slate-900/70 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                      <div className={`flex justify-between font-semibold ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                        <span>Biaya Channel ({feeInfo.channelName})</span>
                        <span>Admin {feeInfo.adminPercentage}%</span>
                      </div>
                      <div className={`flex justify-between ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        <span>Potongan Admin</span>
                        <span className={`font-mono-num ${isDark ? 'text-rose-400' : 'text-rose-600'}`}>- {formatRupiah(adminCut)}</span>
                      </div>
                      <div className={`flex justify-between ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        <span>Biaya Layanan</span>
                        <span className={`font-mono-num ${isDark ? 'text-rose-400' : 'text-rose-600'}`}>- {formatRupiah(serviceCut)}</span>
                      </div>
                    </div>
                  </>
                );
              })()}

              <div className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-100'}`}>
                <div className="py-2 flex justify-between">
                  <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Pcs Terjual</span>
                  <span className={`font-semibold font-mono-num ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>{formatNumber(detailSale.pcsSold)} pcs</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Paket / Order</span>
                  <span className={`font-semibold font-mono-num ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>{formatNumber(detailSale.packagesSold)} pkt</span>
                </div>
                {detailSale.salesType !== 'non_live' && (
                  <div className="py-2 flex justify-between">
                    <span className={`flex items-center gap-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                      <Clock className="w-3.5 h-3.5 text-slate-400" />
                      Durasi Live
                    </span>
                    <span className={`font-semibold font-mono-num ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                      {detailSale.hoursWorked ? `${detailSale.hoursWorked} jam` : '-'}
                    </span>
                  </div>
                )}
                {detailSale.hostNames && detailSale.hostNames.length > 0 && (() => {
                  const detailHostCount = resolveSaleHostCount(detailSale, employees);
                  return (
                    <div className="py-2 space-y-1">
                      <div className="flex justify-between">
                        <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Host Live</span>
                        <span className={`font-semibold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>{detailSale.hostNames.join(', ')}</span>
                      </div>
                      {detailHostCount > 1 && (
                        <div className={`flex justify-between text-[11px] ${isDark ? 'text-amber-300' : 'text-amber-700'}`}>
                          <span>Porsi per Host ({detailHostCount} host)</span>
                          <span className="font-semibold font-mono-num">
                            {formatDecimalQty((detailSale.pcsSold || 0) / detailHostCount)} pcs
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}
                {(detailSale.trainingMentorName ||
                  (detailSale.trainingMentorsByHost && Object.keys(detailSale.trainingMentorsByHost).length > 0)) && (
                  <div className="py-2 flex justify-between gap-2">
                    <span className={`font-medium ${isDark ? 'text-orange-400' : 'text-orange-700'}`}>🎓 Mentor Training</span>
                    <span className={`font-bold text-right ${isDark ? 'text-orange-300' : 'text-orange-700'}`}>
                      {detailSale.trainingMentorsByHost && Object.keys(detailSale.trainingMentorsByHost).length > 0
                        ? Array.from(
                            new Set(
                              (Object.values(detailSale.trainingMentorsByHost) as Array<{ mentorId?: string; mentorName?: string } | undefined>)
                                .map((m) => m?.mentorName || '')
                                .filter(Boolean)
                            )
                          ).join(', ')
                        : detailSale.trainingMentorName}
                    </span>
                  </div>
                )}
                {detailSale.notes && (
                  <div className="py-2">
                    <span className={`block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Catatan</span>
                    <p className={`p-2.5 rounded-lg border ${isDark ? 'text-slate-200 bg-slate-900 border-slate-800' : 'text-slate-800 bg-slate-50 border-slate-200'}`}>
                      {detailSale.notes}
                    </p>
                  </div>
                )}
              </div>

              <CustomLayoutFieldsDetails
                layout={saleLayout}
                customFields={detailSale.customFields}
                theme={theme}
              />
            </div>

            <div className={`px-5 py-3.5 border-t flex items-center justify-between gap-2 shrink-0 ${isDark ? 'border-slate-800 bg-slate-900/70' : 'border-slate-100 bg-slate-50'}`}>
              <button
                type="button"
                onClick={() => setDetailSale(null)}
                className={`px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800' : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                Tutup
              </button>
              {permissions.canEditSales && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailSale;
                    setDetailSale(null);
                    onEditSale(target);
                  }}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Penjualan</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DETAIL MODAL: PENGUKURAN */}
      {detailMeasurement && (
        <div
          onClick={() => setDetailMeasurement(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md border rounded-2xl shadow-xl overflow-hidden ${
              isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className={`px-5 py-4 border-b flex items-center justify-between ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
              <div>
                <h3 className={`text-sm font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>{detailMeasurement.ballName}</h3>
                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{formatDateIndo(detailMeasurement.date)}</p>
              </div>
              <button
                type="button"
                onClick={() => setDetailMeasurement(null)}
                className={`p-1.5 rounded-lg cursor-pointer ${isDark ? 'text-slate-400 hover:text-slate-200 hover:bg-slate-800' : 'text-slate-400 hover:text-slate-700'}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2.5 text-xs">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-slate-900 border-slate-800' : 'bg-slate-50 border-slate-200'}`}>
                  <div className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Diukur</div>
                  <div className={`text-sm font-bold font-mono-num ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                    {formatNumber(detailMeasurement.pcsTotal || 0)} pcs
                  </div>
                </div>
                <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-emerald-950/40 border-emerald-800/70' : 'bg-emerald-50 border-emerald-200'}`}>
                  <div className={`text-[10px] ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>Layak Jual</div>
                  <div className={`text-sm font-bold font-mono-num ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                    {formatNumber(detailMeasurement.pcsLayakJual || 0)} pcs
                  </div>
                </div>
                <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-rose-950/40 border-rose-800/70' : 'bg-rose-50 border-rose-200'}`}>
                  <div className={`text-[10px] ${isDark ? 'text-rose-300' : 'text-rose-700'}`}>Reject</div>
                  <div className={`text-sm font-bold font-mono-num ${isDark ? 'text-rose-300' : 'text-rose-700'}`}>
                    {formatNumber(detailMeasurement.pcsReject || 0)} pcs
                  </div>
                </div>
              </div>
              <div className={`divide-y pt-1 ${isDark ? 'divide-slate-800' : 'divide-slate-100'}`}>
                <div className="py-2 flex justify-between">
                  <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Jenis Proses</span>
                  <span className={`font-semibold ${isDark ? 'text-blue-400' : 'text-blue-600'}`}>
                    {detailMeasurement.processType === 'steam'
                      ? 'Steam'
                      : detailMeasurement.processType === 'bongkar_ball'
                      ? 'Bongkar Ball'
                      : detailMeasurement.processType === 'sortir'
                      ? 'Sortir'
                      : detailMeasurement.processType === 'sortir_dan_steam'
                      ? 'Sortir + Steam'
                      : 'Pengukuran'}
                  </span>
                </div>
                {formatSortirScopeSummary(detailMeasurement) && (
                  <div className="py-2 flex justify-between gap-3">
                    <span className={`font-medium ${isDark ? 'text-teal-400' : 'text-teal-700'}`}>Rincian Pekerjaan Sortir</span>
                    <span className={`font-bold text-right ${isDark ? 'text-teal-300' : 'text-teal-800'}`}>
                      {formatSortirScopeSummary(detailMeasurement)}
                    </span>
                  </div>
                )}
                <div className="py-2 flex justify-between">
                  <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Berat</span>
                  <span className={`font-semibold font-mono-num ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>{detailMeasurement.ballWeightKg || 45} kg</span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Kelas (Kepala / Badan / Kaki)</span>
                  <span className={`font-semibold font-mono-num ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                    {detailMeasurement.pcsKepala || 0} / {detailMeasurement.pcsBadan || 0} / {detailMeasurement.pcsKaki || 0}
                  </span>
                </div>
                <div className="py-2 flex justify-between">
                  <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Petugas</span>
                  <span className={`font-semibold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                    {(detailMeasurement.employeeNames || []).join(', ') || detailMeasurement.recordedBy || '-'}
                  </span>
                </div>
                {detailMeasurement.notes && (
                  <div className="py-2">
                    <span className={`block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Catatan</span>
                    <p className={`p-2 rounded-lg border ${isDark ? 'text-slate-200 bg-slate-900 border-slate-800' : 'text-slate-800 bg-slate-50 border-slate-200'}`}>
                      {detailMeasurement.notes}
                    </p>
                  </div>
                )}
              </div>
              <CustomLayoutFieldsDetails
                layout={
                  detailMeasurement.processType === 'steam'
                    ? steamLayout
                    : detailMeasurement.processType === 'bongkar_ball'
                    ? bbLayout
                    : measLayout
                }
                customFields={detailMeasurement.customFields}
                theme={theme}
              />
            </div>
            <div className={`px-5 py-3.5 border-t flex justify-between ${isDark ? 'border-slate-800 bg-slate-900/70' : 'border-slate-100 bg-slate-50'}`}>
              <button
                type="button"
                onClick={() => setDetailMeasurement(null)}
                className={`px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                  isDark ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800' : 'border-slate-200 bg-white text-slate-700'
                }`}
              >
                Tutup
              </button>
              {(detailMeasurement.processType === 'steam'
                ? permissions.canEditSteam
                : detailMeasurement.processType === 'bongkar_ball'
                ? permissions.canEditBongkarBall
                : permissions.canEditMeasurement) && (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailMeasurement;
                    setDetailMeasurement(null);
                    onEditMeasurement(target);
                  }}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Data</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DETAIL MODAL: STOK BALL (KHUSUS OWNER) */}
      {detailInventory && permissions.isOwner && (() => {
        const totalModalCost =
          (detailInventory.modalPrice || 0) +
          (detailInventory.shippingCost || 0) +
          (detailInventory.steamCost || 0) +
          (detailInventory.sortirCost || 0);
        const qGrade = detailInventory.ballQuality || evaluateBallQuality(detailInventory.pcsKepala || 0, detailInventory.pcsCount || 0);
        const qMeta = ballQualityMeta[qGrade];
        return (
          <div
            onClick={() => setDetailInventory(null)}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-[2px]"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-md border rounded-2xl shadow-xl overflow-hidden ${
                isDark ? 'bg-[#111827] border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <div className={`px-5 py-4 border-b flex items-center justify-between ${isDark ? 'border-slate-800' : 'border-slate-100'}`}>
                <div>
                  <h3 className={`text-sm font-bold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>{detailInventory.ballType}</h3>
                  <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>{formatDateIndo(detailInventory.date)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailInventory(null)}
                  className={`p-1.5 rounded-lg cursor-pointer ${isDark ? 'text-slate-400 hover:text-slate-200 hover:bg-slate-800' : 'text-slate-400 hover:text-slate-700'}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-5 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2.5">
                  <div className={`p-3 rounded-xl border ${isDark ? 'bg-blue-950/40 border-blue-800/70' : 'bg-blue-50 border-blue-200'}`}>
                    <div className={`text-[10px] ${isDark ? 'text-blue-300' : 'text-blue-700'}`}>Total Isi</div>
                    <div className={`text-base font-bold font-mono-num ${isDark ? 'text-blue-300' : 'text-blue-700'}`}>
                      {formatNumber(detailInventory.pcsCount || 0)} pcs
                    </div>
                  </div>
                  <div className={`p-3 rounded-xl border ${isDark ? 'bg-emerald-950/40 border-emerald-800/70' : 'bg-emerald-50 border-emerald-200'}`}>
                    <div className={`text-[10px] ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>HPP / Pcs</div>
                    <div className={`text-base font-bold font-mono-num ${isDark ? 'text-emerald-300' : 'text-emerald-700'}`}>
                      {formatRupiah(detailInventory.hppPerPcs || 0)}
                    </div>
                  </div>
                </div>
                <div className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-100'}`}>
                  <div className="py-2 flex justify-between">
                    <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Berat / Satuan</span>
                    <span className={`font-semibold ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                      {detailInventory.weightKg || 45} kg • {inventoryUnitLabels[detailInventory.unitType || 'ball_karung'] || 'Ball'}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between items-center">
                    <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Estimasi Kualitas</span>
                    <span className={`px-2 py-0.5 rounded-md border text-[10px] font-bold ${qMeta.badgeClass}`}>
                      {qMeta.label}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Total Biaya Modal</span>
                    <span className={`font-bold font-mono-num ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                      {formatRupiah(totalModalCost)}
                    </span>
                  </div>
                  <div className="py-2 flex justify-between">
                    <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>Kelas (Kepala / Badan / Kaki)</span>
                    <span className={`font-semibold font-mono-num ${isDark ? 'text-slate-100' : 'text-slate-900'}`}>
                      {detailInventory.pcsKepala || 0} / {detailInventory.pcsBadan || 0} / {detailInventory.pcsKaki || 0}
                    </span>
                  </div>
                  {detailInventory.notes && (
                    <div className="py-2">
                      <span className={`block mb-1 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>Catatan</span>
                      <p className={`p-2 rounded-lg border ${isDark ? 'text-slate-200 bg-slate-900 border-slate-800' : 'text-slate-800 bg-slate-50 border-slate-200'}`}>
                        {detailInventory.notes}
                      </p>
                    </div>
                  )}
                </div>
                <CustomLayoutFieldsDetails
                  layout={stokLayout}
                  customFields={detailInventory.customFields}
                  theme={theme}
                />
              </div>
              <div className={`px-5 py-3.5 border-t flex justify-between ${isDark ? 'border-slate-800 bg-slate-900/70' : 'border-slate-100 bg-slate-50'}`}>
                <button
                  type="button"
                  onClick={() => setDetailInventory(null)}
                  className={`px-3.5 py-2 rounded-lg border text-xs font-semibold cursor-pointer ${
                    isDark ? 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800' : 'border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  Tutup
                </button>
                {permissions.canEditStock && onEditInventory && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailInventory;
                      setDetailInventory(null);
                      onEditInventory(target);
                    }}
                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer flex items-center gap-1.5"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Stok Ball</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      <EmployeeConfirmModal
        isOpen={confirmDelete.isOpen}
        title={confirmDelete.title}
        message={confirmDelete.message}
        variant="danger"
        confirmLabel="Ya, Hapus"
        onConfirm={confirmDelete.onConfirm}
        onCancel={() => setConfirmDelete((p) => ({ ...p, isOpen: false }))}
        theme={theme}
      />
    </div>
  );
};
