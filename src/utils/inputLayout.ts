import {
  CustomInputFieldDef,
  InputFormatLayoutConfig,
  InputLayoutFormatKey,
} from '../types';

export interface BuiltInFieldMeta {
  key: string;
  label: string;
  description?: string;
}

export interface InputFormatMeta {
  key: InputLayoutFormatKey;
  title: string;
  description: string;
  builtInFields: BuiltInFieldMeta[];
}

export const INPUT_FORMAT_REGISTRY: Record<InputLayoutFormatKey, InputFormatMeta> = {
  kehadiran: {
    key: 'kehadiran',
    title: 'Format Input Kehadiran',
    description: 'Atur kolom pada form input presensi / kehadiran shift.',
    builtInFields: [
      { key: 'date', label: 'Tanggal Kehadiran' },
      { key: 'employee', label: 'Pegawai' },
      { key: 'roles', label: 'Role Pekerjaan Saat Hadir' },
      { key: 'hoursWorked', label: 'Durasi Kerja (Jam / Shift)' },
      { key: 'notes', label: 'Catatan Kehadiran' },
    ],
  },
  penjualan: {
    key: 'penjualan',
    title: 'Format Input Penjualan',
    description: 'Atur kolom pada form input penjualan (Live & Non-Live).',
    builtInFields: [
      { key: 'date', label: 'Tanggal Penjualan' },
      { key: 'salesType', label: 'Tipe Penjualan (Live / Non-Live)' },
      { key: 'channel', label: 'Channel / Platform' },
      { key: 'omzet', label: 'Total Omzet (Rp)' },
      { key: 'pcsSold', label: 'Jumlah Pcs Terjual' },
      { key: 'packagesSold', label: 'Jumlah Paket / Order' },
      { key: 'saleFormat', label: 'Format Penjualan (Satuan / Bundling / Campuran)' },
      { key: 'hoursWorked', label: 'Durasi Live (Jam)' },
      { key: 'hosts', label: 'Host Live Bertugas' },
      { key: 'admins', label: 'Admin Toko / Kasir' },
      { key: 'adsUsed', label: 'Biaya Iklan (Ads)' },
      { key: 'coinUsed', label: 'Koin Live' },
      { key: 'paymentMethod', label: 'Metode Pembayaran' },
      { key: 'category', label: 'Kategori Fashion' },
      { key: 'sizeBreakdown', label: 'Rincian Ukuran Terjual' },
      { key: 'notes', label: 'Catatan' },
    ],
  },
  stok: {
    key: 'stok',
    title: 'Format Input Stok & Modal Ball',
    description: 'Atur kolom pada form input data stok & modal ball.',
    builtInFields: [
      { key: 'date', label: 'Tanggal Masuk Stok' },
      { key: 'ballType', label: 'Nama / Kode Ball' },
      { key: 'unitType', label: 'Satuan Stok' },
      { key: 'category', label: 'Kategori Fashion' },
      { key: 'weightKg', label: 'Berat Ball (Kg)' },
      { key: 'pcsCount', label: 'Total Isi Barang (Pcs)' },
      { key: 'classBreakdown', label: 'Estimasi Rincian Kelas (Kepala / Badan / Kaki)' },
      { key: 'modalPrice', label: 'Harga Modal Ball' },
      { key: 'shippingCost', label: 'Biaya Ongkir' },
      { key: 'steamCost', label: 'Biaya Steam' },
      { key: 'sortirCost', label: 'Biaya Sortir' },
      { key: 'sizeBreakdown', label: 'Distribusi Ukuran & Return' },
      { key: 'notes', label: 'Catatan / Supplier' },
    ],
  },
  steam: {
    key: 'steam',
    title: 'Format Input Steam',
    description: 'Atur kolom pada form input steam & finishing.',
    builtInFields: [
      { key: 'date', label: 'Tanggal Steam' },
      { key: 'ballSource', label: 'Pilih dari Stok (Opsional)' },
      { key: 'ballName', label: 'Nama Barang / Ball' },
      { key: 'pcsTotal', label: 'Total Pcs Di-Steam' },
      { key: 'pcsReject', label: 'Barang Reject / Rusak' },
      { key: 'employees', label: 'Petugas Steam' },
      { key: 'notes', label: 'Catatan Steam' },
    ],
  },
  bongkar_ball: {
    key: 'bongkar_ball',
    title: 'Format Input Bongkar Ball',
    description: 'Atur kolom pada form input bongkar ball.',
    builtInFields: [
      { key: 'date', label: 'Tanggal Bongkar Ball' },
      { key: 'ballSource', label: 'Pilih dari Stok (Opsional)' },
      { key: 'ballName', label: 'Nama / Kode Ball' },
      { key: 'weightKg', label: 'Berat Ball (Kg)' },
      { key: 'classBreakdown', label: 'Rincian Kelas (Kepala / Badan / Kaki)' },
      { key: 'pcsTotal', label: 'Total Isi Hasil Bongkar (Pcs)' },
      { key: 'pcsReject', label: 'Reject / Rusak (Pcs)' },
      { key: 'employees', label: 'Petugas Bongkar Ball' },
      { key: 'notes', label: 'Catatan' },
    ],
  },
  pengukuran: {
    key: 'pengukuran',
    title: 'Format Input Pengukuran / Sortir',
    description: 'Atur kolom pada form input pengukuran, sortir & QC.',
    builtInFields: [
      { key: 'date', label: 'Tanggal Pengukuran' },
      { key: 'processType', label: 'Jenis Proses' },
      { key: 'sortirScope', label: 'Opsi Pekerjaan Sortir (Ukur / Sortir / Set Up)' },
      { key: 'weightKg', label: 'Berat Barang / Ball (Kg)' },
      { key: 'ballSource', label: 'Pilih dari Stok (Opsional)' },
      { key: 'ballName', label: 'Nama Barang / Ball' },
      { key: 'classBreakdown', label: 'Rincian Kelas (Kepala / Badan / Kaki)' },
      { key: 'pcsTotal', label: 'Total Barang Diukur (Pcs)' },
      { key: 'pcsReject', label: 'Barang Reject / Cacat (Pcs)' },
      { key: 'pcsLayakJual', label: 'Layak Jual (Pcs)' },
      { key: 'employees', label: 'Petugas Pengukur / Sortir' },
      { key: 'notes', label: 'Catatan' },
    ],
  },
  daftar_ball: {
    key: 'daftar_ball',
    title: 'Format Edit Daftar Ball',
    description: 'Atur kolom pada form edit evaluasi & kualitas ball.',
    builtInFields: [
      { key: 'date', label: 'Tanggal Pencatatan' },
      { key: 'ballName', label: 'Nama Ball' },
      { key: 'weightKg', label: 'Berat Ball (Kg)' },
      { key: 'pcsKepala', label: 'Kelas Kepala (Pcs)' },
      { key: 'pcsBadan', label: 'Kelas Badan (Pcs)' },
      { key: 'pcsKaki', label: 'Kelas Kaki (Pcs)' },
      { key: 'pcsTotal', label: 'Total Isi Ball (Pcs)' },
      { key: 'notes', label: 'Catatan Evaluasi Ball' },
    ],
  },
  retur: {
    key: 'retur',
    title: 'Format Input Paket Retur',
    description: 'Atur kolom pada form input retur pelanggan.',
    builtInFields: [
      { key: 'date', label: 'Tanggal Kedatangan Retur' },
      { key: 'packageCount', label: 'Jumlah Paket Retur' },
      { key: 'totalAmount', label: 'Estimasi Nominal Retur (Rp)' },
      { key: 'reason', label: 'Alasan / Keterangan Retur' },
    ],
  },
  cashflow: {
    key: 'cashflow',
    title: 'Format Input Cashflow / Buku Kas',
    description: 'Atur kolom pada form catat pemasukan & pengeluaran kas.',
    builtInFields: [
      { key: 'pillar', label: 'Pos Arus Kas (Operasional / Investasi / Pendanaan)' },
      { key: 'type', label: 'Tipe Transaksi (Masuk / Keluar)' },
      { key: 'date', label: 'Tanggal Transaksi' },
      { key: 'amount', label: 'Nominal Transaksi (Rp)' },
      { key: 'category', label: 'Kategori Transaksi' },
      { key: 'description', label: 'Keterangan / Deskripsi' },
      { key: 'employee', label: 'Pilih Pegawai (Jika Pembayaran Gaji)' },
      { key: 'proofImage', label: 'Foto Bukti / Struk' },
    ],
  },
  topup_iklan: {
    key: 'topup_iklan',
    title: 'Format Input Top-Up Saldo Iklan & Koin',
    description: 'Atur kolom pada form input isi saldo iklan & koin live.',
    builtInFields: [
      { key: 'date', label: 'Tanggal Pengisian' },
      { key: 'adsAmount', label: 'Saldo Iklan Masuk (Rp)' },
      { key: 'coinAmount', label: 'Koin Live Masuk (Rp)' },
      { key: 'notes', label: 'Catatan Top-Up' },
    ],
  },
  keuangan_pribadi: {
    key: 'keuangan_pribadi',
    title: 'Format Input Pengeluaran Pribadi',
    description: 'Atur kolom pada form input pengeluaran keuangan pribadi.',
    builtInFields: [
      { key: 'date', label: 'Tanggal Pengeluaran' },
      { key: 'category', label: 'Pos Pengeluaran Pribadi' },
      { key: 'amount', label: 'Nominal (Rp)' },
      { key: 'description', label: 'Keterangan Penggunaan' },
    ],
  },
};

export function createEmptyInputLayout(): InputFormatLayoutConfig {
  return {
    hiddenFieldKeys: [],
    customFields: [],
  };
}

export function normalizeInputLayout(raw?: Partial<InputFormatLayoutConfig> | null): InputFormatLayoutConfig {
  const hiddenFieldKeys = Array.isArray(raw?.hiddenFieldKeys)
    ? Array.from(new Set(raw.hiddenFieldKeys.filter((k): k is string => typeof k === 'string' && k.trim() !== '')))
    : [];
  const customFields: CustomInputFieldDef[] = Array.isArray(raw?.customFields)
    ? raw.customFields
        .filter((f): f is CustomInputFieldDef => Boolean(f && typeof f.id === 'string' && typeof f.label === 'string' && f.label.trim() !== ''))
        .map((f) => ({
          id: f.id,
          label: f.label.trim(),
          type: f.type || 'text',
          required: Boolean(f.required),
          ...(f.placeholder ? { placeholder: f.placeholder } : {}),
          ...(Array.isArray(f.options) && f.options.length > 0 ? { options: f.options.filter(Boolean) } : {}),
        }))
    : [];
  return {
    hiddenFieldKeys,
    customFields,
    ...(raw?.updatedAt ? { updatedAt: raw.updatedAt } : {}),
    ...(raw?.updatedBy ? { updatedBy: raw.updatedBy } : {}),
  };
}

export function isFieldVisible(
  layout: InputFormatLayoutConfig | undefined | null,
  fieldKey: string
): boolean {
  if (!layout || !Array.isArray(layout.hiddenFieldKeys)) return true;
  return !layout.hiddenFieldKeys.includes(fieldKey);
}

export function getCustomFields(
  layout: InputFormatLayoutConfig | undefined | null
): CustomInputFieldDef[] {
  if (!layout || !Array.isArray(layout.customFields)) return [];
  return layout.customFields;
}

export function sanitizeCustomFieldValues(
  layout: InputFormatLayoutConfig | undefined | null,
  rawValues: Record<string, string | number>
): Record<string, string | number> | undefined {
  const defs = getCustomFields(layout);
  const allowedIds = new Set(defs.map((d) => d.id));
  const result: Record<string, string | number> = {};

  Object.entries(rawValues || {}).forEach(([key, val]) => {
    if (allowedIds.size > 0 && !allowedIds.has(key) && val === '') return;
    if (val === undefined || val === null) return;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      if (trimmed !== '') result[key] = trimmed;
    } else if (typeof val === 'number' && !Number.isNaN(val)) {
      result[key] = val;
    }
  });

  return Object.keys(result).length > 0 ? result : undefined;
}

export function validateRequiredCustomFields(
  layout: InputFormatLayoutConfig | undefined | null,
  values: Record<string, string | number>
): string | null {
  const defs = getCustomFields(layout);
  for (const field of defs) {
    if (!field.required) continue;
    const val = values?.[field.id];
    if (field.type === 'number' || field.type === 'rupiah') {
      if (val === undefined || val === null || val === '' || Number.isNaN(Number(val))) {
        return `Kolom "${field.label}" wajib diisi.`;
      }
    } else {
      if (val === undefined || val === null || String(val).trim() === '') {
        return `Kolom "${field.label}" wajib diisi.`;
      }
    }
  }
  return null;
}

export function getCustomFieldLabelMap(
  layout: InputFormatLayoutConfig | undefined | null
): Record<string, CustomInputFieldDef> {
  const map: Record<string, CustomInputFieldDef> = {};
  getCustomFields(layout).forEach((f) => {
    map[f.id] = f;
  });
  return map;
}
