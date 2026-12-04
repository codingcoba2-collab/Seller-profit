import React, { useMemo, useState, useEffect } from 'react';
import { StorageService } from '../../services/storage';
import {
  AttendanceRecord,
  CurrentUser,
  Employee,
  SalesRecord,
  SteamSortirRecord,
} from '../../types';
import {
  calculateSingleEmployeeSalary,
  resolveCurrentEmployeeProfile,
} from '../../utils/employeeSalary';
import { resolveSaleHostCount } from '../../utils/incentiveCalculator';
import {
  formatAttendanceRole,
  formatDateIndo,
  formatExtraJobSummary,
  formatNumber,
  formatRupiah,
  formatTrainingSummary,
  getTodayString,
  roleLabels,
} from '../../utils/formatters';
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  GraduationCap,
  Receipt,
  Users,
  Wallet,
  X,
} from 'lucide-react';

interface EmployeeGajiViewProps {
  currentUser: CurrentUser;
}

const formatMonthLabel = (ym: string) => {
  if (!ym || !ym.includes('-')) return ym;
  const [y, m] = ym.split('-');
  const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  return `${months[parseInt(m, 10) - 1] || m} ${y}`;
};

const formatWorkedSummary = (hours: number, days: number) => {
  const parts: string[] = [];
  if (hours > 0) parts.push(`${hours} jam`);
  if (days > 0) parts.push(`${days} hari`);
  return parts.length > 0 ? parts.join(' + ') : '0 jam';
};

export const EmployeeGajiView: React.FC<EmployeeGajiViewProps> = ({ currentUser }) => {
  const storeId = currentUser.storeId;
  const todayStr = getTodayString();

  const [period, setPeriod] = useState<'monthly' | 'daily' | 'weekly' | 'all' | 'specific_month'>('monthly');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => todayStr.slice(0, 7));
  const [attendance, setAttendance] = useState<AttendanceRecord[]>(() => StorageService.getAttendance(storeId));
  const [sales, setSales] = useState<SalesRecord[]>(() => StorageService.getSales(storeId));
  const [measurements, setMeasurements] = useState<SteamSortirRecord[]>(() => StorageService.getSteamSortir(storeId));
  const [storeEmployees, setStoreEmployees] = useState<Employee[]>(() => StorageService.getEmployees(storeId));
  const [refreshTick, setRefreshTick] = useState(0);
  const [previewProof, setPreviewProof] = useState<string | null>(null);
  const [selectedTrainee, setSelectedTrainee] = useState<string>('all');

  useEffect(() => {
    const refresh = () => {
      setAttendance(StorageService.getAttendance(storeId));
      setSales(StorageService.getSales(storeId));
      setMeasurements(StorageService.getSteamSortir(storeId));
      setStoreEmployees(StorageService.getEmployees(storeId));
      setRefreshTick((t) => t + 1);
    };
    const unsub = StorageService.subscribe(refresh);
    return () => unsub();
  }, [storeId]);

  const employee = useMemo(() => resolveCurrentEmployeeProfile(currentUser), [currentUser, refreshTick]);

  const shiftMonth = (delta: number) => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const salary = useMemo(() => {
    const filterFn = (recDate: string) => {
      if (period === 'all') return true;
      if (!recDate) return false;
      if (period === 'daily') return recDate === todayStr;
      if (period === 'weekly') {
        const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
        return recDate >= weekAgo && recDate <= todayStr;
      }
      if (period === 'monthly') return recDate.startsWith(todayStr.slice(0, 7));
      if (period === 'specific_month') return recDate.startsWith(selectedMonth);
      return true;
    };

    const targetMonth =
      period === 'monthly'
        ? todayStr.slice(0, 7)
        : period === 'specific_month'
        ? selectedMonth
        : undefined;

    return calculateSingleEmployeeSalary(storeId, employee, attendance, sales, measurements, filterFn, {
      targetMonth,
    });
  }, [storeId, employee, attendance, sales, measurements, period, selectedMonth, todayStr, refreshTick]);

  const hasNamedTrainees = useMemo(
    () => salary.traineeBreakdowns.some((t) => !t.isUntagged),
    [salary.traineeBreakdowns]
  );

  const activeTrainee = useMemo(() => {
    if (selectedTrainee === 'all') return null;
    return salary.traineeBreakdowns.find((t) => t.traineeName === selectedTrainee) || null;
  }, [selectedTrainee, salary.traineeBreakdowns]);

  useEffect(() => {
    if (selectedTrainee !== 'all' && !activeTrainee) {
      setSelectedTrainee('all');
    }
  }, [selectedTrainee, activeTrainee]);

  const displaySummary = activeTrainee || salary;
  const invalidAttSet = useMemo(
    () => new Set(displaySummary.invalidAttendanceIds || []),
    [displaySummary.invalidAttendanceIds]
  );
  const pendingAttSet = useMemo(
    () => new Set(displaySummary.pendingVerificationAttendanceIds || []),
    [displaySummary.pendingVerificationAttendanceIds]
  );
  const rejectedAttSet = useMemo(
    () => new Set(displaySummary.rejectedAttendanceIds || []),
    [displaySummary.rejectedAttendanceIds]
  );

  const getPcsSoldForAttendance = (att: AttendanceRecord): number => {
    const attDate = (att.date || '').slice(0, 10);
    if (!attDate) return 0;

    const daySales = sales.filter((s) => (s.date || '').slice(0, 10) === attDate);
    if (daySales.length === 0) return 0;

    const empNameLower = (employee.name || '').trim().toLowerCase();
    const matchedSales = daySales.filter((s) => {
      const matchHost =
        s.hostIds?.includes(employee.id) ||
        s.hostNames?.some((hn) => hn.trim().toLowerCase() === empNameLower);
      const matchAdmin =
        s.adminIds?.includes(employee.id) ||
        s.adminId === employee.id ||
        s.adminNames?.some((an) => an.trim().toLowerCase() === empNameLower) ||
        (s.adminName && s.adminName.trim().toLowerCase() === empNameLower);
      return Boolean(matchHost || matchAdmin);
    });

    if (matchedSales.length > 0) {
      return Math.round(
        matchedSales.reduce((sum, s) => {
          const isHostMatch =
            s.hostIds?.includes(employee.id) ||
            s.hostNames?.some((hn) => hn.trim().toLowerCase() === empNameLower);
          const hostCount = isHostMatch ? resolveSaleHostCount(s, storeEmployees) : 1;
          return sum + (s.pcsSold || 0) / hostCount;
        }, 0)
      );
    }

    const hasNoTaggedHosts = daySales.every(
      (s) => (!s.hostIds || s.hostIds.length === 0) && (!s.hostNames || s.hostNames.length === 0)
    );
    if (att.role !== 'host' || hasNoTaggedHosts) {
      return daySales.reduce((sum, s) => sum + (s.pcsSold || 0), 0);
    }

    return 0;
  };

  const sortedAttendanceRecords = useMemo(
    () => [...displaySummary.attendanceRecords].sort((a, b) => b.date.localeCompare(a.date)),
    [displaySummary.attendanceRecords]
  );

  const statusMeta = {
    paid: { label: 'Sudah Lunas', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    partial: { label: 'Dibayar Sebagian', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
    unpaid: { label: 'Belum Dibayar', cls: 'bg-slate-100 text-slate-700 border-slate-200' },
    kasbon_exceeded: { label: 'Kasbon Melebihi Gaji', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  }[displaySummary.paymentStatus];

  return (
    <div className="space-y-5">
      {/* Period Selector Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          {[
            { key: 'monthly', label: 'Bulan Ini' },
            { key: 'daily', label: 'Hari Ini' },
            { key: 'weekly', label: '7 Hari' },
            { key: 'all', label: 'Semua' },
            { key: 'specific_month', label: 'Pilih Bulan' },
          ].map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setPeriod(opt.key as any)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                period === opt.key
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {period === 'specific_month' && (
          <div className="flex items-center gap-1 border border-slate-200 rounded-lg px-2 py-1 bg-slate-50">
            <button
              type="button"
              onClick={() => shiftMonth(-1)}
              className="p-0.5 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
              className="text-xs font-semibold border-none bg-transparent !border-0 !shadow-none px-1 py-0.5"
            />
            <button
              type="button"
              onClick={() => shiftMonth(1)}
              className="p-0.5 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Per-Trainee Filter & List when Training Account has Calon Pegawai */}
      {hasNamedTrainees && (
        <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <GraduationCap className="w-4 h-4 text-orange-600" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Rincian Gaji Sesuai Nama Calon Pegawai
                </h3>
                <p className="text-[11px] text-slate-500">
                  Klik nama calon pegawai untuk melihat slip gaji &amp; riwayat masing-masing
                </p>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-orange-700 bg-orange-50 border border-orange-200 px-2.5 py-1 rounded-lg">
              {salary.traineeBreakdowns.filter((t) => !t.isUntagged).length} Calon Pegawai
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedTrainee('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                selectedTrainee === 'all'
                  ? 'bg-orange-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Semua ({formatRupiah(salary.totalGrandSalary)})
            </button>
            {salary.traineeBreakdowns.map((t) => (
              <button
                key={t.traineeName}
                type="button"
                onClick={() => setSelectedTrainee(t.traineeName)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  selectedTrainee === t.traineeName
                    ? 'bg-orange-600 text-white'
                    : 'bg-orange-50 text-orange-800 border border-orange-200 hover:bg-orange-100'
                }`}
              >
                {t.traineeName} · {formatRupiah(t.totalGrandSalary)}
              </button>
            ))}
          </div>

          {selectedTrainee === 'all' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {salary.traineeBreakdowns.map((t) => (
                <button
                  key={t.traineeName}
                  type="button"
                  onClick={() => setSelectedTrainee(t.traineeName)}
                  className="text-left p-3.5 rounded-xl border border-slate-200 hover:border-orange-400 hover:bg-orange-50/40 transition-colors cursor-pointer space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 truncate">
                      {t.traineeName}
                    </span>
                    <span className="text-xs font-extrabold text-blue-600 font-mono-num shrink-0">
                      {formatRupiah(t.totalGrandSalary)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      {t.attendanceCount} shift · {formatWorkedSummary(t.totalHours, t.totalDays)}
                      {t.trainerNames.length > 0 ? ` · a.n. ${t.trainerNames.join(', ')}` : ''}
                    </span>
                    <span
                      className={`font-semibold font-mono-num ${
                        t.remainingUnpaid > 0 ? 'text-amber-700' : 'text-emerald-600'
                      }`}
                    >
                      {t.remainingUnpaid > 0
                        ? `Sisa ${formatRupiah(t.remainingUnpaid)}`
                        : 'Lunas'}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Total Salary Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div>
            <div className="text-xs font-medium text-slate-500">
              {activeTrainee
                ? `Total Gaji ${activeTrainee.traineeName} (Calon Pegawai)`
                : 'Total Gaji Akun Ini'}{' '}
              · {period === 'specific_month' ? formatMonthLabel(selectedMonth) : period === 'monthly' ? formatMonthLabel(todayStr.slice(0, 7)) : period === 'daily' ? 'Hari Ini' : period === 'weekly' ? '7 Hari Terakhir' : 'Semua Periode'}
            </div>
            <div className="text-3xl sm:text-4xl font-extrabold text-slate-900 font-mono-num tracking-tight mt-1">
              {formatRupiah(displaySummary.totalGrandSalary)}
            </div>
            {activeTrainee && activeTrainee.trainerNames.length > 0 && (
              <div className="text-[11px] font-semibold text-orange-700 mt-1">
                Trainer: {activeTrainee.trainerNames.join(', ')}
              </div>
            )}
            {displaySummary.previousUnpaidCarryover > 0 && (
              <div className="text-[11px] font-semibold text-amber-700 mt-1">
                Gaji Periode Ini: {formatRupiah(displaySummary.currentPeriodSalary)} + Sisa Bulan Lalu: {formatRupiah(displaySummary.previousUnpaidCarryover)}
              </div>
            )}
          </div>

          <div className={`px-3 py-1.5 rounded-lg border text-xs font-semibold self-start sm:self-center ${statusMeta.cls}`}>
            {statusMeta.label}
          </div>
        </div>

        {displaySummary.previousUnpaidCarryover > 0 && (
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5 text-xs">
            <div className="flex items-center justify-between gap-2 font-bold text-amber-900">
              <span>Akumulasi Sisa Gaji Bulan Lalu (Belum Terbayar)</span>
              <span className="font-mono-num text-amber-700">+ {formatRupiah(displaySummary.previousUnpaidCarryover)}</span>
            </div>
            {displaySummary.carryoverBreakdown.length > 0 && (
              <div className="space-y-0.5 text-[11px] text-amber-800">
                {displaySummary.carryoverBreakdown.map((c) => (
                  <div key={c.month} className="flex items-center justify-between gap-2">
                    <span>
                      • {formatMonthLabel(c.month)} (Hak {formatRupiah(c.earned)} - Bayar {formatRupiah(c.paid)})
                    </span>
                    <span className="font-semibold font-mono-num">sisa {formatRupiah(c.unpaidEnd)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {pendingAttSet.size > 0 && (
          <div className="mb-3 rounded-xl bg-amber-50 border border-amber-300 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-amber-800">
                {pendingAttSet.size} Kehadiran Assisten Menunggu Verifikasi Owner (Rp 0 sementara):
              </span>{' '}
              Kehadiran diinput bersamaan dengan aktivitas Steam/Pengukuran. Gaji akan otomatis dihitung setelah Owner mengonfirmasi role Anda pada hari tersebut.
            </div>
          </div>
        )}

        {rejectedAttSet.size > 0 && (
          <div className="mb-3 rounded-xl bg-rose-50 border border-rose-300 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-900">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-rose-800">
                {rejectedAttSet.size} Kehadiran Ditolak Owner (Rp 0):
              </span>{' '}
              Kehadiran tersebut tidak disetujui saat verifikasi Owner sehingga tidak dihitung ke gaji.
            </div>
          </div>
        )}

        {invalidAttSet.size > 0 && (
          <div className="mb-4 rounded-xl bg-red-50 border border-red-300 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-red-800">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-red-700">
                {invalidAttSet.size} Kehadiran Tidak Sah (Rp 0) — Audit Tanggal 29:
              </span>{' '}
              Gaji pokok kehadiran tidak dihitung karena nama Anda belum terinput pada data Penjualan di tanggal tersebut. Setelah data penjualan di tanggal itu diinput, gaji kehadiran akan otomatis terhitung.
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div>
            <div className="text-[11px] font-medium text-slate-500">Gaji Pokok</div>
            <div className="text-base sm:text-lg font-bold text-slate-900 font-mono-num mt-0.5">
              {formatRupiah(displaySummary.totalBaseSalary)}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {(() => {
                const validAtts = displaySummary.attendanceRecords.filter(
                  (att) => !invalidAttSet.has(att.id) && !pendingAttSet.has(att.id) && !rejectedAttSet.has(att.id)
                );
                if (validAtts.length === 0) {
                  return employee.salaryType === 'hourly'
                    ? `${displaySummary.totalHours} jam x ${formatRupiah(employee.salaryRate)}`
                    : `${displaySummary.totalDays} hari x ${formatRupiah(employee.salaryRate)}`;
                }
                const grouped = new Map<string, { roleName: string; salaryType: 'hourly' | 'daily'; salaryRate: number; qty: number }>();
                validAtts.forEach((att) => {
                  const comp = StorageService.resolveAttendanceCompensation(storeId, att, employee);
                  const roleName = comp.appliedRole ? (roleLabels[comp.appliedRole] || comp.appliedRole) : formatAttendanceRole(att.role);
                  const key = `${roleName}__${comp.salaryType}__${comp.salaryRate}`;
                  const prev = grouped.get(key) || { roleName, salaryType: comp.salaryType, salaryRate: comp.salaryRate, qty: 0 };
                  prev.qty += comp.salaryType === 'hourly' ? (att.hoursWorked || 0) : 1;
                  grouped.set(key, prev);
                });
                const entries = Array.from(grouped.values());
                if (entries.length === 1) {
                  const only = entries[0];
                  return only.salaryType === 'hourly'
                    ? `${only.qty} jam x ${formatRupiah(only.salaryRate)}`
                    : `${only.qty} hari x ${formatRupiah(only.salaryRate)}`;
                }
                return entries
                  .map((e) => `${e.roleName}: ${e.qty} ${e.salaryType === 'hourly' ? 'jm' : 'hr'} × ${formatRupiah(e.salaryRate)}`)
                  .join(' · ');
              })()}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-slate-500">Insentif &amp; Bonus</div>
            <div className="text-base sm:text-lg font-bold text-blue-600 font-mono-num mt-0.5">
              {formatRupiah(displaySummary.totalIncentive)}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {activeTrainee
                ? activeTrainee.trainerNames.length > 0
                  ? `Masuk ke Trainer (${activeTrainee.trainerNames.join(', ')})`
                  : 'Masuk ke Trainer'
                : salary.transferredOutToTrainer
                  ? `Masuk ke Trainer: ${salary.transferredTrainerNames?.join(', ') || 'Pendamping'}`
                  : `${salary.incentiveBreakdowns.length} komponen komisi`}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-slate-500">Sudah Dibayar / Kasbon</div>
            <div className="text-base sm:text-lg font-bold text-amber-600 font-mono-num mt-0.5">
              {formatRupiah(displaySummary.totalPaid)}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              {displaySummary.hasKasbon ? `Termasuk kasbon ${formatRupiah(displaySummary.totalKasbon)}` : `${displaySummary.payments.length} transaksi`}
            </div>
          </div>

          <div>
            <div className="text-[11px] font-medium text-slate-500">Sisa Gaji Diterima</div>
            <div
              className={`text-base sm:text-lg font-bold font-mono-num mt-0.5 ${
                displaySummary.remainingUnpaid < 0 ? 'text-rose-600' : 'text-emerald-600'
              }`}
            >
              {formatRupiah(displaySummary.remainingUnpaid)}
            </div>
            <div className="text-[11px] text-slate-400 mt-0.5">
              Saldo hak gaji bersih
            </div>
          </div>
        </div>
      </div>

      {/* Rincian Insentif & Kehadiran */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Rincian Insentif */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Receipt className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-bold text-slate-900">Rincian Insentif &amp; Bonus</h3>
          </div>

          {(activeTrainee ? [] : salary.incentiveBreakdowns).length === 0 ? (
            (activeTrainee || salary.transferredOutToTrainer) ? (
              <div className="p-3 rounded-xl bg-orange-50 border border-orange-200 text-xs text-orange-800 text-center">
                Insentif dari tugas Training otomatis masuk ke gaji Trainer
                {(activeTrainee?.trainerNames.length
                  ? ` (${activeTrainee.trainerNames.join(', ')})`
                  : salary.transferredTrainerNames?.length
                    ? ` (${salary.transferredTrainerNames.join(', ')})`
                    : '')}
                .
              </div>
            ) : (
              <p className="text-xs text-slate-400 py-4 text-center">
                Belum ada insentif atau bonus yang tercatat pada periode ini.
              </p>
            )
          ) : (
            <div className="divide-y divide-slate-100">
              {salary.incentiveBreakdowns.map((item, idx) => (
                <div key={idx} className="py-2.5 flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-900">
                      {roleLabels[item.role] || item.role}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">{item.desc}</div>
                  </div>
                  <div className="text-xs font-bold text-emerald-600 font-mono-num whitespace-nowrap">
                    {formatRupiah(item.amount)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Rincian Kehadiran */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 pr-3 sm:pr-5">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-slate-900">
                Riwayat Kehadiran {activeTrainee ? `(${activeTrainee.traineeName} · ${displaySummary.attendanceCount})` : `(${displaySummary.attendanceCount})`}
              </h3>
            </div>
            <span className="text-xs font-semibold text-slate-500 font-mono-num">
              {formatRupiah(displaySummary.totalBaseSalary)}
            </span>
          </div>

          {sortedAttendanceRecords.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">
              Belum ada absensi kehadiran pada periode ini.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
              {sortedAttendanceRecords.map((att) => {
                const pcsSold = getPcsSoldForAttendance(att);
                const trainingInfo = formatTrainingSummary(att);
                const isInvalidAtt = invalidAttSet.has(att.id);
                const isPendingAtt = pendingAttSet.has(att.id);
                const isRejectedAtt = rejectedAttSet.has(att.id);
                const isExcluded = isInvalidAtt || isPendingAtt || isRejectedAtt;
                return (
                  <div
                    key={att.id}
                    className={`py-2.5 pr-4 sm:pr-6 flex items-center justify-between gap-3 text-xs ${
                      isInvalidAtt || isRejectedAtt
                        ? 'bg-red-50/90 border border-red-200 rounded-xl px-3 my-1'
                        : isPendingAtt
                        ? 'bg-amber-50/90 border border-amber-200 rounded-xl px-3 my-1'
                        : ''
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`font-semibold truncate ${
                            isInvalidAtt || isRejectedAtt
                              ? 'text-red-800'
                              : isPendingAtt
                              ? 'text-amber-900'
                              : 'text-slate-900'
                          }`}
                        >
                          {formatDateIndo(att.date)}
                        </span>
                        {isPendingAtt && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold">
                            Menunggu Verifikasi Owner · Rp 0
                          </span>
                        )}
                        {isRejectedAtt && (
                          <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold">
                            Ditolak Owner · Rp 0
                          </span>
                        )}
                        {isInvalidAtt && !isPendingAtt && !isRejectedAtt && (
                          <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">
                            Tidak Sah · Rp 0
                          </span>
                        )}
                      </div>
                      <div
                        className={`text-[11px] ${
                          isInvalidAtt || isRejectedAtt
                            ? 'text-red-600'
                            : isPendingAtt
                            ? 'text-amber-800'
                            : 'text-slate-500'
                        }`}
                      >
                        {formatAttendanceRole(att.role)}
                        {isPendingAtt
                          ? ' • Menunggu konfirmasi Assisten + Steam/Ukur'
                          : isRejectedAtt
                          ? ' • Ditolak oleh Owner'
                          : isInvalidAtt
                          ? ' • Belum ada nama di Penjualan'
                          : ''}
                      </div>
                      {trainingInfo && (
                        <div className="text-[11px] text-orange-700 font-semibold truncate mt-0.5">
                          {trainingInfo}
                        </div>
                      )}
                      {formatExtraJobSummary(att) && (
                        <div className="text-[11px] text-sky-700 font-semibold truncate mt-0.5">
                          {formatExtraJobSummary(att)}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-4 sm:gap-6 shrink-0">
                      <div className="text-right font-mono-num">
                        <div className={`font-semibold whitespace-nowrap ${isExcluded ? 'text-slate-400' : 'text-blue-600'}`}>
                          {formatNumber(pcsSold)} pcs
                        </div>
                        <div className="text-[10px] text-slate-400">Terjual</div>
                      </div>
                      {(() => {
                        const attComp = StorageService.resolveAttendanceCompensation(storeId, att, employee);
                        return (
                          <div className="text-right font-mono-num min-w-[72px] pr-1 sm:pr-2">
                            <div
                              className={`font-semibold whitespace-nowrap ${
                                isInvalidAtt || isRejectedAtt
                                  ? 'text-red-600 line-through'
                                  : isPendingAtt
                                  ? 'text-amber-700'
                                  : 'text-slate-700'
                              }`}
                            >
                              {attComp.salaryType === 'hourly' ? `${att.hoursWorked} jam` : '1 shift'}
                              {!isExcluded && ` · ${formatRupiah(attComp.shiftCost)}`}
                            </div>
                            <div
                              className={`text-[10px] ${
                                isInvalidAtt || isRejectedAtt
                                  ? 'text-red-500 font-semibold'
                                  : isPendingAtt
                                  ? 'text-amber-700 font-semibold'
                                  : 'text-slate-400'
                              }`}
                            >
                              {isPendingAtt
                                ? 'Ditahan'
                                : isExcluded
                                  ? 'Tidak Dihitung'
                                  : `${formatRupiah(attComp.salaryRate)}/${attComp.salaryType === 'hourly' ? 'jam' : 'hari'}`}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Riwayat Pembayaran / Kasbon */}
      {displaySummary.payments.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Wallet className="w-4 h-4 text-emerald-600" />
            <h3 className="text-sm font-bold text-slate-900">
              Riwayat Pembayaran &amp; Kasbon {activeTrainee ? `· ${activeTrainee.traineeName}` : ''}
            </h3>
          </div>
          {(displaySummary.settledPreviousCarryover || 0) > 0 && (
            <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-800">
              Sebesar <strong>{formatRupiah(displaySummary.settledPreviousCarryover || 0)}</strong> dari pembayaran periode ini telah melunasi sisa gaji bulan sebelumnya.
            </div>
          )}
          <div className="divide-y divide-slate-100">
            {displaySummary.payments.map((pay) => (
              <div key={pay.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-900">{pay.description}</div>
                  <div className="text-[11px] text-slate-500">{formatDateIndo(pay.date)}</div>
                </div>
                <div className="flex items-center gap-2.5">
                  {pay.proofImageUrl && (
                    <button
                      type="button"
                      onClick={() => setPreviewProof(pay.proofImageUrl || null)}
                      className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                    >
                      Lihat Bukti
                    </button>
                  )}
                  <span className="font-bold text-emerald-600 font-mono-num">
                    {formatRupiah(pay.amount)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {previewProof && (
        <div
          onClick={() => setPreviewProof(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-[2px]"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl p-3 max-w-md w-full space-y-3 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900">Bukti Pembayaran</span>
              <button
                type="button"
                onClick={() => setPreviewProof(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewProof}
              alt="Bukti pembayaran"
              className="w-full rounded-xl object-contain max-h-[70vh]"
              referrerPolicy="no-referrer"
            />
          </div>
        </div>
      )}
    </div>
  );
};
