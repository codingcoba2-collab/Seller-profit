import React, { useState, useEffect } from 'react';
import { CurrentUser, StoreAnnouncement } from '../types';
import { StorageService } from '../services/storage';
import { formatRupiah, formatNumber, formatDateIndo, getTodayString } from '../utils/formatters';
import {
  InvalidAttendanceItem,
  PendingAssistenVerificationItem,
  findInvalidAttendanceWithoutSales,
  findPendingAssistenVerifications,
} from '../utils/attendanceAudit';
import { CATEGORIES, RoutePath } from '../services/navigation';
import {
  TrendingUp,
  Coins,
  Megaphone,
  Package,
  Layers,
  Flame,
  CheckCircle2,
  ShieldAlert,
  AlertTriangle,
  ArrowRight,
  BellRing,
  ShieldQuestion,
} from 'lucide-react';
import { ThemeSelectorModal } from '../components/ThemeSelectorModal';
import { RunningTextBanner } from '../components/RunningTextBanner';
import { NeonCorners } from '../components/NeonCorners';
import { MarqueeText } from '../components/MarqueeText';

interface DashboardViewProps {
  currentUser: CurrentUser;
  onNavigate: (route: RoutePath) => void;
  onOpenInstallGuide: () => void;
  onOpenInvalidAttendanceModal?: () => void;
  onOpenAssistenVerificationModal?: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  currentUser,
  onNavigate,
  onOpenInstallGuide,
  onOpenInvalidAttendanceModal,
  onOpenAssistenVerificationModal,
  onNotify,
}) => {
  const store = StorageService.getStoreById(currentUser.storeId);
  const [stockInfo, setStockInfo] = useState(() => StorageService.calculateStock(currentUser.storeId));
  const [adsCoinInfo, setAdsCoinInfo] = useState(() => StorageService.calculateAdsAndCoins(currentUser.storeId));
  const [hppInfo, setHppInfo] = useState(() => StorageService.calculateHPP(currentUser.storeId));
  const [salesList, setSalesList] = useState(() => StorageService.getSales(currentUser.storeId));
  const [invalidAttendanceItems, setInvalidAttendanceItems] = useState<InvalidAttendanceItem[]>(() =>
    findInvalidAttendanceWithoutSales({
      todayStr: getTodayString(),
      attendance: StorageService.getAttendance(currentUser.storeId),
      sales: StorageService.getSales(currentUser.storeId),
      employees: StorageService.getEmployees(currentUser.storeId),
      currentUser,
    })
  );
  const [pendingAssistenItems, setPendingAssistenItems] = useState<PendingAssistenVerificationItem[]>(() =>
    currentUser.isOwner
      ? findPendingAssistenVerifications({
          attendance: StorageService.getAttendance(currentUser.storeId),
          steamSortirLogs: StorageService.getSteamSortir(currentUser.storeId),
          employees: StorageService.getEmployees(currentUser.storeId),
        })
      : []
  );

  const [showThemeModal, setShowThemeModal] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  // Today stats
  const todayStr = getTodayString();
  const todaySales = salesList.filter((s) => s.date === todayStr);
  const todayOmzet = todaySales.reduce((acc, curr) => acc + (curr.omzet || 0), 0);
  const todayPcs = todaySales.reduce((acc, curr) => acc + (curr.pcsSold || 0), 0);
  const todayPackages = todaySales.reduce((acc, curr) => acc + (curr.packagesSold || 0), 0);

  const handleManualSync = async () => {
    setIsSyncing(true);
    try {
      const ok = await StorageService.syncAllFromCloud(currentUser.storeId);
      if (ok) {
        onNotify?.('Data berhasil disinkronkan dengan Cloud Firestore.', 'success');
      } else {
        onNotify?.('Koneksi sinkronisasi lokal aktif.', 'info');
      }
    } catch {
      onNotify?.('Gagal menyinkronkan data cloud.', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  const [announcements, setAnnouncements] = useState<StoreAnnouncement[]>(() =>
    StorageService.getActiveAnnouncements(currentUser.storeId)
  );

  useEffect(() => {
    const refreshAll = () => {
      setStockInfo(StorageService.calculateStock(currentUser.storeId));
      setAdsCoinInfo(StorageService.calculateAdsAndCoins(currentUser.storeId));
      setHppInfo(StorageService.calculateHPP(currentUser.storeId));
      const latestSales = StorageService.getSales(currentUser.storeId);
      setSalesList(latestSales);
      setAnnouncements(StorageService.getActiveAnnouncements(currentUser.storeId));
      const latestAtt = StorageService.getAttendance(currentUser.storeId);
      const latestEmps = StorageService.getEmployees(currentUser.storeId);
      const latestSteam = StorageService.getSteamSortir(currentUser.storeId);
      setInvalidAttendanceItems(
        findInvalidAttendanceWithoutSales({
          todayStr: getTodayString(),
          attendance: latestAtt,
          sales: latestSales,
          employees: latestEmps,
          currentUser,
        })
      );
      if (currentUser.isOwner) {
        setPendingAssistenItems(
          findPendingAssistenVerifications({
            attendance: latestAtt,
            steamSortirLogs: latestSteam,
            employees: latestEmps,
          })
        );
      } else {
        setPendingAssistenItems([]);
      }
    };

    refreshAll();
    const unsub = StorageService.subscribe(() => {
      refreshAll();
    });
    return () => unsub();
  }, [currentUser]);

  // Running text ticker items: strictly contains only whatever is typed by the Owner (no default dummy metrics)
  const runningMessages = announcements.length > 0
    ? announcements.map((a) => `${a.title ? `${a.title}: ` : ''}${a.content}`)
    : [
        currentUser.isOwner
          ? 'Live Info belum diisi. Ketuk di sini atau buka menu Informasi > Pengumuman untuk menulis pesan teks berjalan toko Anda.'
          : 'Belum ada pesan Live Info aktif dari Owner toko.'
      ];

  return (
    <div className="max-w-7xl mx-auto px-3 sm:px-6 md:px-8 py-4 sm:py-6 space-y-5 text-white font-sans overflow-x-hidden">
      {/* 1. Tulisan Berjalan (Running Marquee Banner Ticker) */}
      <div 
        onClick={() => onNavigate('/informasi/pengumuman')}
        className="cursor-pointer active:scale-[0.99] transition-transform"
        title="Klik untuk membuka menu Pengumuman Toko (Live Info)"
      >
        <RunningTextBanner messages={runningMessages} speed={20} iconType="volume" badgeText="LIVE INFO" />
      </div>

      {/* 1.4. NOTIFIKASI BERANDA OWNER: VERIFIKASI KEHADIRAN ASSISTEN (OVERLAP STEAM / PENGUKURAN) */}
      {currentUser.isOwner && pendingAssistenItems.length > 0 && (
        <div
          id="owner-beranda-assisten-verification-alert"
          className="rounded-2xl border-2 border-amber-400/80 bg-gradient-to-br from-amber-950/95 via-[#251806] to-orange-950/95 p-4 sm:p-5 shadow-[0_0_30px_rgba(245,158,11,0.3)] space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/25 border border-amber-400/50 flex items-center justify-center shrink-0">
                <BellRing className="w-5 h-5 text-amber-300 animate-pulse" />
              </div>
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-amber-500 text-slate-950 text-[10px] font-black uppercase tracking-wider">
                  <ShieldQuestion className="w-3 h-3" />
                  Menunggu Verifikasi Owner
                </div>
                <h2 className="text-sm sm:text-base font-black text-white">
                  {pendingAssistenItems.length} Kehadiran Assisten Bersamaan dengan Steam / Pengukuran
                </h2>
                <p className="text-xs text-amber-100/90 leading-relaxed">
                  Konfirmasi apakah pada hari tersebut pegawai memang benar bekerja sebagai <strong>Assisten dan role lain</strong>. Gaji ditahan sementara sampai diverifikasi.
                </p>
              </div>
            </div>

            {onOpenAssistenVerificationModal && (
              <button
                type="button"
                onClick={onOpenAssistenVerificationModal}
                className="shrink-0 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black shadow-md shadow-amber-500/30 transition cursor-pointer"
              >
                Verifikasi Sekarang
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {pendingAssistenItems.slice(0, 6).map((item) => (
              <div
                key={item.key}
                className="rounded-xl bg-amber-900/35 border border-amber-400/40 px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-white truncate">{item.employeeName}</div>
                  <div className="text-[11px] text-amber-200/90 truncate">
                    {formatDateIndo(item.date)} • Assisten + {item.otherRoleLabels.join(' & ') || 'Steam/Ukur'}
                  </div>
                </div>
                <span className="shrink-0 px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-extrabold">
                  Pending
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('/penjualan/kehadiran')}
              className="px-3 py-1.5 rounded-xl bg-amber-950/80 hover:bg-amber-900 border border-amber-400/50 text-xs font-bold text-amber-200 inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              Cek Data Kehadiran
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 1.5. NOTIFIKASI MERAH BERANDA OWNER: KEHADIRAN TIDAK SAH (AUDIT TANGGAL 29) */}
      {invalidAttendanceItems.length > 0 && (
        <div
          id="owner-beranda-invalid-attendance-alert"
          className="rounded-2xl border-2 border-red-500 bg-gradient-to-br from-red-950/95 via-[#2a0912] to-rose-950/95 p-4 sm:p-5 shadow-[0_0_30px_rgba(239,68,68,0.35)] space-y-3"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-600/30 border border-red-400/50 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5 text-red-400 animate-pulse" />
              </div>
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-black uppercase tracking-wider">
                  <AlertTriangle className="w-3 h-3" />
                  Audit Tanggal 29 • Kehadiran Tidak Sah
                </div>
                <h2 className="text-sm sm:text-base font-black text-white">
                  {invalidAttendanceItems.length} Data Kehadiran Belum Ada di Penjualan (Gaji Tidak Dihitung)
                </h2>
                <p className="text-xs text-red-200/90 leading-relaxed">
                  Gaji kehadiran pegawai berikut tidak dihitung (Rp 0) sampai transaksi penjualan di tanggal tersebut diinput dengan namanya.
                </p>
              </div>
            </div>

            {onOpenInvalidAttendanceModal && (
              <button
                type="button"
                onClick={onOpenInvalidAttendanceModal}
                className="shrink-0 px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black shadow-md shadow-red-600/30 transition cursor-pointer"
              >
                Lihat Pop Up
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {invalidAttendanceItems.slice(0, 6).map((item) => (
              <div
                key={item.key}
                className="rounded-xl bg-red-900/40 border border-red-500/40 px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-white truncate">{item.employeeName}</div>
                  <div className="text-[11px] text-red-200/85 truncate">
                    {formatDateIndo(item.date)} • {item.roleLabel}
                  </div>
                </div>
                <span className="shrink-0 px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">
                  Rp 0
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onNavigate('/penjualan/kehadiran')}
              className="px-3 py-1.5 rounded-xl bg-red-950/80 hover:bg-red-900 border border-red-500/50 text-xs font-bold text-red-200 inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              Cek Kehadiran
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/penjualan/transaksi')}
              className="px-3 py-1.5 rounded-xl bg-red-950/80 hover:bg-red-900 border border-red-500/50 text-xs font-bold text-red-200 inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              Cek / Input Penjualan
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* 2. METRIK UTAMA DASHBOARD */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3.5">
        {/* Card 1: Omzet Hari Ini - Variasi Kabel Samping Magenta */}
        <div 
          id="card-stat-omzet-hari-ini"
          onClick={() => onNavigate('/penjualan/transaksi')}
          className="spatial-card relative p-3.5 sm:p-4 rounded-2xl hover:border-[#FE2C55]/40 transition-all cursor-pointer shadow-md flex flex-col justify-between gap-2.5 active:scale-[0.99] group overflow-hidden"
        >
          <NeonCorners variant="side-left" color="magenta" />
          <div className="flex items-center justify-between gap-1 relative z-10 w-full overflow-hidden">
            <MarqueeText
              text="Omzet Hari Ini"
              className="text-xs text-zinc-400 font-bold group-hover:text-white transition-colors"
            />
            <div className="w-6 h-6 rounded-lg bg-[#FE2C55]/10 border border-[#FE2C55]/20 flex items-center justify-center text-[#FE2C55] shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="relative z-10 w-full overflow-hidden">
            <div className="text-lg sm:text-xl font-black text-[#FE2C55] tracking-tight truncate">
              {formatRupiah(todayOmzet)}
            </div>
            <MarqueeText
              text={`${formatNumber(todayPcs)} pcs (${formatNumber(todayPackages)} paket)`}
              speed={16}
              className="text-[11px] text-zinc-400 mt-0.5"
            />
          </div>
        </div>

        {/* Card 2: HPP - Variasi Kabel Samping Cyan */}
        <div 
          id="card-stat-hpp"
          onClick={() => onNavigate('/persiapan/modal-stok')}
          className="spatial-card relative p-3.5 sm:p-4 rounded-2xl hover:border-[#25F4EE]/40 transition-all cursor-pointer shadow-md flex flex-col justify-between gap-2.5 active:scale-[0.99] group overflow-hidden"
        >
          <NeonCorners variant="side-left" color="cyan" />
          <div className="flex items-center justify-between gap-1 relative z-10 w-full overflow-hidden">
            <MarqueeText
              text="HPP (Harga Pokok)"
              className="text-xs text-zinc-400 font-bold group-hover:text-white transition-colors"
            />
            <div className="w-6 h-6 rounded-lg bg-[#25F4EE]/10 border border-[#25F4EE]/20 flex items-center justify-center text-[#25F4EE] shrink-0">
              <Layers className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="relative z-10 w-full overflow-hidden">
            <div className="text-lg sm:text-xl font-black text-white tracking-tight truncate">
              {formatRupiah(hppInfo.weightedAverageHpp)}
            </div>
            <MarqueeText
              text="Rata-rata modal per pcs"
              speed={16}
              className="text-[11px] text-zinc-400 mt-0.5"
            />
          </div>
        </div>

        {/* Card 3: Sisa Stok - Variasi Kabel Samping Emerald */}
        <div 
          id="card-stat-sisa-stok"
          onClick={() => onNavigate('/persiapan/modal-stok')}
          className="spatial-card relative p-3.5 sm:p-4 rounded-2xl hover:border-emerald-500/40 transition-all cursor-pointer shadow-md flex flex-col justify-between gap-2.5 active:scale-[0.99] group col-span-2 md:col-span-1 overflow-hidden"
        >
          <NeonCorners variant="side-left" color="emerald" />
          <div className="flex items-center justify-between gap-1 relative z-10 w-full overflow-hidden">
            <MarqueeText
              text="Sisa Stok Barang"
              className="text-xs text-zinc-400 font-bold group-hover:text-white transition-colors"
            />
            <div className="w-6 h-6 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
              <Package className="w-3.5 h-3.5" />
            </div>
          </div>
          <div className="relative z-10 w-full overflow-hidden">
            <div className="text-lg sm:text-xl font-black text-white tracking-tight truncate">
              {formatNumber(stockInfo.remainingStock)} <span className="text-xs font-normal text-zinc-400">pcs</span>
            </div>
            <MarqueeText
              text={`Terjual: ${formatNumber(stockInfo.totalPcsSold)} pcs`}
              speed={16}
              className="text-[11px] text-zinc-400 mt-0.5"
            />
          </div>
        </div>
      </div>

      {/* 3. MENU UTAMA: TAMPILKAN 4 KATEGORI UTAMA (PERSIAPAN, PENJUALAN, KEUANGAN, INFORMASI) */}
      <div className="pt-1">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
          {CATEGORIES.map((cat) => {
            const CatIcon = cat.icon;

            return (
              <div
                key={cat.key}
                id={`card-main-menu-${cat.key}`}
                onClick={() => onNavigate(cat.path)}
                className={`spatial-card relative group p-4 sm:p-4.5 rounded-2xl border transition-all duration-200 cursor-pointer shadow-lg active:scale-[0.99] flex flex-col justify-between gap-3.5 overflow-hidden ${cat.hoverBorder} ${cat.borderAccent}`}
              >
                <NeonCorners 
                  variant={cat.key === 'persiapan' ? 'corner-top-left' : 'side-left'} 
                  color={cat.key === 'persiapan' ? 'cyan' : cat.key === 'penjualan' ? 'magenta' : cat.key === 'informasi' ? 'cyan' : 'emerald'} 
                />
                <div className="flex items-center gap-3 relative z-10">
                  <div
                    className={`w-11 h-11 rounded-xl flex items-center justify-center bg-[#0b0c10] border border-white/10 ${cat.iconColor} shrink-0 shadow-inner group-hover:scale-105 transition-transform`}
                  >
                    <CatIcon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1 w-full overflow-hidden">
                    <MarqueeText
                      text={cat.title}
                      className="text-sm sm:text-base font-black text-white group-hover:text-[#25F4EE] transition-colors leading-tight"
                    />
                    <MarqueeText
                      text={cat.description}
                      speed={20}
                      className="text-xs text-zinc-400 mt-1 leading-relaxed"
                    />
                  </div>
                </div>

                <div className="pt-2.5 border-t border-white/5 flex items-center justify-between text-xs">
                  <span className="text-zinc-500 font-semibold group-hover:text-zinc-400 transition-colors">
                    {cat.items.length} Sub-Menu
                  </span>
                  <span className="font-bold text-[#25F4EE] group-hover:translate-x-0.5 transition-transform">
                    Buka →
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Theme Selector Modal */}
      <ThemeSelectorModal
        isOpen={showThemeModal}
        onClose={() => setShowThemeModal(false)}
        onNotify={onNotify || (() => {})}
      />
    </div>
  );
};
