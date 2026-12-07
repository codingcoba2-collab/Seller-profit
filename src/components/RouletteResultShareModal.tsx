import React, { useEffect, useState } from 'react';
import { SalesRewardClaim } from '../types';
import { OWNER_WA_GROUP_LINK } from '../utils/dailyWhatsAppReport';
import { generateRouletteResultCardImage } from '../utils/salesRewardImage';
import { formatDateIndo } from '../utils/formatters';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Image as ImageIcon,
  MessageCircle,
  Share2,
  X,
} from 'lucide-react';

interface RouletteResultShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  claim: (SalesRewardClaim & { isTrial?: boolean }) | null;
  storeName: string;
  onNotify: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const RouletteResultShareModal: React.FC<RouletteResultShareModalProps> = ({
  isOpen,
  onClose,
  claim,
  storeName,
  onNotify,
}) => {
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [imageBlob, setImageBlob] = useState<Blob | null>(null);
  const [fileName, setFileName] = useState<string>('hasil-roulette.png');
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [copiedImage, setCopiedImage] = useState<boolean>(false);

  useEffect(() => {
    if (!isOpen || !claim) return;
    let cancelled = false;
    setIsGenerating(true);
    setCopiedImage(false);

    generateRouletteResultCardImage({ claim, storeName })
      .then((res) => {
        if (cancelled) return;
        setImageDataUrl(res.dataUrl);
        setImageBlob(res.blob);
        setFileName(res.fileName);
      })
      .catch(() => {
        if (!cancelled) {
          onNotify('Gagal membuat gambar hasil roulette.', 'error');
        }
      })
      .finally(() => {
        if (!cancelled) setIsGenerating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, claim, storeName, onNotify]);

  if (!isOpen || !claim) return null;

  const isPunish = claim.outcomeMode === 'punishment';
  const shareCaption = `${isPunish ? 'Hasil Roulette Punishment' : 'Hasil Roulette Reward'} • ${claim.employeeName} (${formatDateIndo(claim.date)}): ${claim.prizeLabel}`;

  const tryCopyImageToClipboard = async (): Promise<boolean> => {
    if (!imageBlob) return false;
    try {
      if (
        typeof navigator !== 'undefined' &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === 'function' &&
        typeof ClipboardItem !== 'undefined'
      ) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': imageBlob }),
        ]);
        setCopiedImage(true);
        setTimeout(() => setCopiedImage(false), 2500);
        return true;
      }
    } catch {
      // ClipboardItem write may be blocked in some browsers
    }
    return false;
  };

  const triggerDownload = () => {
    if (!imageDataUrl) return;
    const link = document.createElement('a');
    link.href = imageDataUrl;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyPhoto = async () => {
    const ok = await tryCopyImageToClipboard();
    if (ok) {
      onNotify('Foto hasil roulette disalin! Tinggal Tempel (Paste) di Grup WhatsApp.', 'success');
    } else {
      triggerDownload();
      onNotify('Browser tidak mendukung salin gambar langsung. Foto otomatis diunduh.', 'info');
    }
  };

  const handleDownloadPhoto = () => {
    triggerDownload();
    onNotify('Foto hasil roulette berhasil diunduh.', 'success');
  };

  const handleNativeSharePhoto = async () => {
    if (!imageBlob) return;
    const file = new File([imageBlob], fileName, { type: 'image/png' });

    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] })
    ) {
      try {
        await navigator.share({
          files: [file],
          title: isPunish ? 'Hasil Roulette Punishment' : 'Hasil Roulette Reward',
          text: shareCaption,
        });
        onNotify('Foto hasil roulette siap dibagikan!', 'success');
        return;
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    // Fallback: copy image if supported + download PNG
    const copied = await tryCopyImageToClipboard();
    triggerDownload();
    onNotify(
      copied
        ? 'Foto disalin & diunduh! Buka Grup WA lalu tempel atau kirim fotonya.'
        : 'Foto berhasil diunduh! Buka Grup WA lalu kirim foto dari galeri/unduhan.',
      'info'
    );
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[9996] bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white border border-slate-200 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] text-slate-900"
      >
        {/* Header */}
        <div
          className={`px-4 sm:px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
            isPunish
              ? 'bg-gradient-to-r from-rose-50 to-orange-50 border-rose-200'
              : 'bg-gradient-to-r from-amber-50 to-sky-50 border-amber-200'
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white shadow-sm ${
                isPunish ? 'bg-rose-600' : 'bg-amber-500'
              }`}
            >
              <ImageIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                Bagikan Foto Hasil Roulette
              </h3>
              <p className="text-[11px] text-slate-600 truncate">
                Kirim gambar hasil ke Grup WhatsApp tim
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-white/80 hover:bg-white border border-slate-200 text-slate-500 hover:text-slate-900 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Image Preview */}
        <div className="p-4 sm:p-5 overflow-y-auto bg-slate-50 flex flex-col items-center gap-3">
          {isGenerating || !imageDataUrl ? (
            <div className="w-full aspect-[4/5] max-h-[380px] rounded-2xl border border-slate-200 bg-white flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <div className="w-7 h-7 rounded-full border-2 border-amber-200 border-t-amber-500 animate-spin" />
              <span>Membuat foto hasil roulette...</span>
            </div>
          ) : (
            <div className="w-full max-w-[330px] rounded-2xl overflow-hidden border border-slate-200 shadow-lg bg-white">
              <img
                src={imageDataUrl}
                alt={`Hasil Roulette ${claim.employeeName}`}
                className="w-full h-auto block"
              />
            </div>
          )}
          <p className="text-[11px] text-slate-500 text-center leading-relaxed max-w-sm">
            Tekan <strong>Bagikan Foto</strong> (Android/iOS) untuk kirim langsung ke WhatsApp, atau <strong>Salin / Simpan Foto</strong> lalu tempel di Grup WA.
          </p>
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-slate-200 bg-white space-y-2.5 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleNativeSharePhoto}
              disabled={isGenerating || !imageBlob}
              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-white text-xs font-extrabold shadow-md transition cursor-pointer disabled:opacity-50 ${
                isPunish
                  ? 'bg-gradient-to-r from-rose-600 to-orange-500 hover:from-rose-500 hover:to-orange-400'
                  : 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400'
              }`}
            >
              <Share2 className="w-4 h-4" />
              <span>Bagikan Foto Langsung</span>
            </button>

            <a
              href={OWNER_WA_GROUP_LINK}
              target="_blank"
              rel="noopener noreferrer"
              onClick={async () => {
                const copied = await tryCopyImageToClipboard();
                if (copied) {
                  onNotify(
                    'Foto sudah disalin! Tempel (Paste) gambar di Grup WhatsApp yang terbuka.',
                    'success'
                  );
                } else {
                  triggerDownload();
                  onNotify(
                    'Foto diunduh! Lampirkan foto tersebut di Grup WhatsApp yang terbuka.',
                    'info'
                  );
                }
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold shadow-md transition"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Buka Grup WA</span>
              <ExternalLink className="w-3.5 h-3.5 opacity-80" />
            </a>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleCopyPhoto}
              disabled={isGenerating || !imageBlob}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              {copiedImage ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Foto Tersalin!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Salin Foto</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleDownloadPhoto}
              disabled={isGenerating || !imageDataUrl}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 text-xs font-bold transition cursor-pointer disabled:opacity-50"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Simpan Foto (.PNG)</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
