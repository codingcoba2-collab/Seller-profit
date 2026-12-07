import { SalesRewardClaim } from '../types';
import { formatDateIndo, formatNumber, formatRupiah } from './formatters';

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number = 3
): string[] {
  const words = (text || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return ['-'];

  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(word);
        current = '';
      }
      if (lines.length === maxLines) {
        break;
      }
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) {
    let last = lines[maxLines - 1];
    while (last.length > 3 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[maxLines - 1] = `${last}…`;
  }

  return lines;
}

function drawStarIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  color: string
) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawFlameAlertIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - size);
  ctx.bezierCurveTo(
    cx + size * 0.85,
    cy - size * 0.2,
    cx + size * 0.8,
    cy + size * 0.75,
    cx,
    cy + size * 0.9
  );
  ctx.bezierCurveTo(
    cx - size * 0.8,
    cy + size * 0.75,
    cx - size * 0.85,
    cy - size * 0.2,
    cx,
    cy - size
  );
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy + size * 0.22, size * 0.28, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
}

export async function generateRouletteResultCardImage(params: {
  claim: SalesRewardClaim & { isTrial?: boolean };
  storeName: string;
}): Promise<{ dataUrl: string; blob: Blob; fileName: string }> {
  const { claim, storeName } = params;
  const isPunish = claim.outcomeMode === 'punishment';
  const isTrial = Boolean(claim.isTrial);

  const width = 1080;
  const height = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas context tidak tersedia');
  }

  // 1. Bright Gradient Backdrop
  const bgGrad = ctx.createLinearGradient(0, 0, width, height);
  if (isPunish) {
    bgGrad.addColorStop(0, '#fff1f2');
    bgGrad.addColorStop(0.5, '#ffe4e6');
    bgGrad.addColorStop(1, '#ffedd5');
  } else {
    bgGrad.addColorStop(0, '#fffbeb');
    bgGrad.addColorStop(0.5, '#fef3c7');
    bgGrad.addColorStop(1, '#e0f2fe');
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // Decorative background circles
  ctx.save();
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = isPunish ? '#fda4af' : '#fcd34d';
  ctx.beginPath();
  ctx.arc(110, 120, 180, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = isPunish ? '#fdba74' : '#7dd3fc';
  ctx.beginPath();
  ctx.arc(width - 90, height - 110, 210, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Main Elevated White Card
  const cardX = 64;
  const cardY = 64;
  const cardW = width - 128;
  const cardH = height - 128;

  ctx.save();
  ctx.shadowColor = isPunish ? 'rgba(225, 29, 72, 0.16)' : 'rgba(245, 158, 11, 0.18)';
  ctx.shadowBlur = 42;
  ctx.shadowOffsetY = 16;
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 44);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 44);
  ctx.strokeStyle = isPunish ? '#fecdd3' : '#fde68a';
  ctx.lineWidth = 4;
  ctx.stroke();

  // 3. Top Header Banner inside Card
  const bannerH = 220;
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, bannerH, 44);
  ctx.clip();
  const headerGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + bannerH);
  if (isPunish) {
    headerGrad.addColorStop(0, '#e11d48');
    headerGrad.addColorStop(1, '#f97316');
  } else {
    headerGrad.addColorStop(0, '#f59e0b');
    headerGrad.addColorStop(1, '#ea580c');
  }
  ctx.fillStyle = headerGrad;
  ctx.fillRect(cardX, cardY, cardW, bannerH);

  // Subtle decorative arcs on banner
  ctx.globalAlpha = 0.14;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cardX + cardW - 60, cardY + 30, 140, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cardX + 90, cardY + bannerH, 100, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Banner Texts
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '800 28px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText((storeName || 'SELLER PROFIT').toUpperCase(), width / 2, cardY + 72);

  ctx.font = '900 44px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    isPunish ? 'HASIL ROULETTE PUNISHMENT' : 'HASIL ROULETTE REWARD',
    width / 2,
    cardY + 132
  );

  ctx.font = '700 24px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillText(
    `${formatDateIndo(claim.date)}${isTrial ? '  •  MODE TRIAL' : ''}`,
    width / 2,
    cardY + 178
  );

  // 4. Center Emblem Circle
  const emblemCy = cardY + bannerH + 92;
  ctx.save();
  ctx.beginPath();
  ctx.arc(width / 2, emblemCy, 58, 0, Math.PI * 2);
  ctx.fillStyle = isPunish ? '#ffe4e6' : '#fef3c7';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = isPunish ? '#fda4af' : '#fcd34d';
  ctx.stroke();
  ctx.restore();

  if (isPunish) {
    drawFlameAlertIcon(ctx, width / 2, emblemCy, 32, '#e11d48');
  } else {
    drawStarIcon(ctx, width / 2, emblemCy, 34, 15, '#f59e0b');
  }

  // 5. Prize / Punishment Headline
  ctx.fillStyle = '#0f172a';
  ctx.textAlign = 'center';
  ctx.font = '900 50px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const prizeLines = wrapCanvasText(ctx, claim.prizeLabel, cardW - 140, 3);
  let textY = emblemCy + 115;
  prizeLines.forEach((line) => {
    ctx.fillText(line, width / 2, textY);
    textY += 62;
  });

  // 6. Highlighted Nominal / Category Pill
  const pillText =
    claim.calculatedAmount > 0
      ? `${isPunish ? 'Denda / Potongan' : 'Nominal Hadiah'}: ${formatRupiah(claim.calculatedAmount)}`
      : isPunish
      ? 'Tugas / Tantangan Punishment'
      : 'Hadiah Non-Tunai';

  ctx.font = '800 28px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const pillW = Math.min(cardW - 120, ctx.measureText(pillText).width + 72);
  const pillH = 60;
  const pillX = (width - pillW) / 2;
  const pillY = textY + 4;

  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 20);
  ctx.fillStyle = isPunish
    ? '#ffe4e6'
    : claim.calculatedAmount > 0
    ? '#d1fae5'
    : '#fef3c7';
  ctx.fill();
  ctx.strokeStyle = isPunish
    ? '#fda4af'
    : claim.calculatedAmount > 0
    ? '#6ee7b7'
    : '#fcd34d';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = isPunish
    ? '#be123c'
    : claim.calculatedAmount > 0
    ? '#047857'
    : '#b45309';
  ctx.fillText(pillText, width / 2, pillY + 40);

  // 7. Details Info Grid Card
  const boxX = cardX + 56;
  const boxY = pillY + 96;
  const boxW = cardW - 112;
  const boxH = 340;

  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 28);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 2;
  ctx.stroke();

  const rows: { label: string; value: string; accent?: string }[] = [
    {
      label: isPunish ? 'Pegawai / Host' : 'Penerima Hadiah',
      value: claim.employeeName || '-',
      accent: '#0f172a',
    },
    {
      label: 'Sesi / Channel',
      value: claim.saleChannelName || 'Penjualan',
    },
    {
      label: 'Capaian Penjualan',
      value: `${formatNumber(claim.pcsSold)} Pcs  •  ${formatRupiah(claim.sessionOmzet)}`,
      accent: isPunish ? '#be123c' : '#0369a1',
    },
    {
      label: isPunish ? 'Batas Berlaku' : 'Target Berlaku',
      value: claim.targetSummary || '-',
    },
  ];

  let rowY = boxY + 58;
  rows.forEach((row, idx) => {
    ctx.textAlign = 'left';
    ctx.font = '700 22px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#64748b';
    ctx.fillText(row.label, boxX + 36, rowY);

    ctx.textAlign = 'right';
    ctx.font = '800 24px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = row.accent || '#1e293b';
    const maxValW = boxW - 310;
    let displayVal = row.value;
    while (displayVal.length > 4 && ctx.measureText(displayVal).width > maxValW) {
      displayVal = `${displayVal.slice(0, -2)}…`;
    }
    ctx.fillText(displayVal, boxX + boxW - 36, rowY);

    if (idx < rows.length - 1) {
      ctx.beginPath();
      ctx.moveTo(boxX + 32, rowY + 26);
      ctx.lineTo(boxX + boxW - 32, rowY + 26);
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    rowY += 76;
  });

  // 8. Footer Status & Timestamp
  const footerY = cardY + cardH - 58;
  const statusLabel = isTrial
    ? 'SIMULASI TRIAL OWNER'
    : claim.status === 'delivered'
    ? isPunish
      ? 'STATUS: SUDAH DIJALANKAN'
      : 'STATUS: SUDAH DIBERIKAN'
    : isPunish
    ? 'STATUS: MENUNGGU DIJALANKAN'
    : 'STATUS: MENUNGGU DIBERIKAN';

  let timeText = '';
  try {
    const dt = new Date(claim.createdAt || Date.now());
    timeText = dt.toLocaleString('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    timeText = formatDateIndo(claim.date);
  }

  ctx.textAlign = 'left';
  ctx.font = '800 20px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillStyle = isPunish ? '#e11d48' : '#059669';
  ctx.fillText(statusLabel, boxX, footerY);

  ctx.textAlign = 'right';
  ctx.font = '600 20px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillStyle = '#94a3b8';
  ctx.fillText(timeText, boxX + boxW, footerY);

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => {
      if (b) resolve(b);
      else reject(new Error('Gagal membuat file gambar PNG'));
    }, 'image/png');
  });

  const safeEmp = (claim.employeeName || 'tim')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const safeDate = (claim.date || 'hari-ini').replace(/[^0-9-]/g, '');
  const fileName = `hasil-roulette-${isPunish ? 'punishment' : 'reward'}-${safeEmp}-${safeDate}.png`;

  return { dataUrl, blob, fileName };
}
