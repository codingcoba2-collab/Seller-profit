import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import dotenv from 'dotenv';
import { processAiCalculateBundle } from './server/pricingAi';

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '10mb' }));

  // Network health check endpoint for online-only connectivity verification
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', online: true, timestamp: Date.now(), time: new Date().toISOString() });
  });

  // Initialize Gemini client lazily/safely
  let genAI: GoogleGenAI | null = null;
  function getAI() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      const err: any = new Error('GEMINI_API_KEY belum dikonfigurasi. Silakan periksa panel Settings > Secrets.');
      err.status = 500;
      err.code = 'API_KEY_MISSING';
      throw err;
    }
    if (!genAI) {
      genAI = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });
    }
    return genAI;
  }

  // Cooldown cache to track model rate limits (429) and high-demand spikes (503)
  const modelCooldowns = new Map<string, number>();

  // Resilient JSON generator using approved Gemini models with optional responseSchema and exponential backoff
  async function generateJsonWithAi(
    prompt: string,
    systemInstruction?: string,
    schemaOrUnused?: Record<string, any> | number
  ) {
    const aiClient = getAI();
    const responseSchema =
      schemaOrUnused && typeof schemaOrUnused === 'object' ? schemaOrUnused : undefined;
    const candidateModels = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
    const now = Date.now();
    let lastError: any = null;

    for (const model of candidateModels) {
      const cooldownUntil = modelCooldowns.get(model) || 0;
      if (now < cooldownUntil) {
        continue;
      }

      const maxAttempts = 2;
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        try {
          const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error(`Timeout calling model ${model} after 25000ms`)), 25000)
          );

          const response: any = await Promise.race([
            aiClient.models.generateContent({
              model,
              contents: prompt,
              config: {
                ...(systemInstruction ? { systemInstruction } : {}),
                responseMimeType: 'application/json',
                ...(responseSchema ? { responseSchema } : {}),
              },
            }),
            timeoutPromise,
          ]);

          const rawText = (response?.text ?? '{}').trim();
          let cleanedText = rawText;
          if (cleanedText.includes('```')) {
            cleanedText = cleanedText.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
          }
          const sIdx = cleanedText.indexOf('{');
          const eIdx = cleanedText.lastIndexOf('}');
          if (sIdx !== -1 && eIdx !== -1) {
            cleanedText = cleanedText.substring(sIdx, eIdx + 1);
          }

          return JSON.parse(cleanedText);
        } catch (err: any) {
          lastError = err;
          const errMsg = err?.message || String(err);
          const isAuthError =
            errMsg.includes('PERMISSION_DENIED') ||
            errMsg.includes('API_KEY_INVALID') ||
            errMsg.includes('API key not valid') ||
            err?.status === 403;

          if (isAuthError) {
            throw err;
          }

          const isQuota =
            errMsg.includes('429') ||
            errMsg.includes('quota') ||
            errMsg.includes('RESOURCE_EXHAUSTED') ||
            err?.status === 429;
          const isDemand =
            errMsg.includes('503') ||
            errMsg.includes('high demand') ||
            errMsg.includes('UNAVAILABLE') ||
            err?.status === 503;

          if ((isQuota || isDemand) && attempt < maxAttempts - 1) {
            await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
            continue;
          }

          let cooldownDuration = 10000;
          if (isQuota) {
            const matchDelay = errMsg.match(/retry in (\d+(?:\.\d+)?)s/i);
            cooldownDuration = matchDelay ? Math.ceil(parseFloat(matchDelay[1]) * 1000) : 30000;
          }

          if (isQuota || isDemand) {
            modelCooldowns.set(model, Date.now() + cooldownDuration);
          }
          console.info(
            `[AI Service] Model ${model} failed (${isQuota ? '429 Quota' : isDemand ? '503 High Demand' : errMsg}).`
          );
          break;
        }
      }
    }
    throw lastError || new Error('Semua model AI sedang sibuk atau dalam cooldown. Coba lagi sesaat.');
  }

  // AI Employee Performance Evaluation endpoint
  app.post('/api/ai/evaluate-employee', async (req, res) => {
    try {
      const { employeeData, employee, metrics, storeContext } = req.body || {};

      // Normalize both { employeeData, storeContext } and { employee, metrics, storeContext } payloads
      const normalizedEmployee = employeeData
        ? { ...employeeData }
        : employee
          ? {
              id: employee.id,
              name: employee.name,
              roles: employee.roles,
              salaryType: employee.salaryType,
              ...(metrics || {}),
              totalHours: metrics?.totalHours ?? metrics?.totalHoursWorked ?? 0,
              totalPcs: metrics?.totalPcs ?? metrics?.totalPcsSold ?? 0,
            }
          : null;

      if (!normalizedEmployee || !normalizedEmployee.name) {
        return res.status(400).json({
          success: false,
          error: 'Data pegawai dibutuhkan untuk evaluasi AI',
        });
      }

      const evaluationSchema = {
        type: Type.OBJECT,
        properties: {
          employeeId: { type: Type.STRING },
          employeeName: { type: Type.STRING },
          overallScore: { type: Type.NUMBER },
          performanceGrade: { type: Type.STRING },
          efficiencyRating: {
            type: Type.OBJECT,
            properties: {
              productivity: { type: Type.NUMBER },
              salesContribution: { type: Type.NUMBER },
              discipline: { type: Type.NUMBER },
              qualityControl: { type: Type.NUMBER },
            },
            required: ['productivity', 'salesContribution', 'discipline', 'qualityControl'],
          },
          summary: { type: Type.STRING },
          strengths: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          areasForImprovement: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          actionableRecommendations: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          suggestedShiftStrategy: { type: Type.STRING },
        },
        required: [
          'employeeId',
          'employeeName',
          'overallScore',
          'performanceGrade',
          'efficiencyRating',
          'summary',
          'strengths',
          'areasForImprovement',
          'actionableRecommendations',
          'suggestedShiftStrategy',
        ],
      };

      const prompt = `Anda adalah seorang konsultan HR, Chief Operational Officer (COO), dan pakar efisiensi bisnis ritel & live fashion (Thrift, Baju Baru, Gamis/Muslim, Distro, Sepatu & Tas, Marketplace Live & Offline).

Tugas Anda adalah menilai efektivitas dan kinerja pegawai secara objektif, mendalam, konstruktif, dan memberikan insight terapan (actionable) untuk pemilik toko fashion.

DATA TOKO:
Nama Toko: ${storeContext?.storeName || 'Fashion Store'}
Total Penjualan Tercatat: ${storeContext?.totalSalesRecorded ?? 0}
Total Retur Tercatat: ${storeContext?.totalReturnsRecorded ?? 0}
Periode: ${storeContext?.period || 'Bulan Berjalan'}

DATA PEGAWAI:
${JSON.stringify(normalizedEmployee, null, 2)}

Berikan evaluasi akurat dalam Bahasa Indonesia sesuai skema JSON yang diminta:
- employeeId: "${normalizedEmployee.id || ''}"
- employeeName: "${normalizedEmployee.name || ''}"
- overallScore: angka 0-100
- performanceGrade: pilih salah satu ("Sangat Efektif (A+)" | "Efektif (A)" | "Cukup Baik (B)" | "Perlu Peningkatan (C)" | "Kritis / Perlu Evaluasi (D)")
- efficiencyRating: productivity, salesContribution, discipline, qualityControl (masing-masing angka 0-100)
- summary: ringkasan eksekutif 2-3 kalimat mengenai performa pegawai ini berdasarkan datanya
- strengths: 3 poin kekuatan utama pegawai
- areasForImprovement: 2-3 area spesifik yang perlu ditingkatkan
- actionableRecommendations: 3 rekomendasi konkret untuk pemilik toko
- suggestedShiftStrategy: saran waktu/shift penugasan optimal untuk pegawai ini`;

      const parsed = await generateJsonWithAi(prompt, undefined, evaluationSchema);
      const evaluationData = {
        employeeId: String(parsed?.employeeId || normalizedEmployee.id || ''),
        employeeName: String(parsed?.employeeName || normalizedEmployee.name || ''),
        overallScore: Number.isFinite(Number(parsed?.overallScore))
          ? Math.max(0, Math.min(100, Math.round(Number(parsed.overallScore))))
          : 0,
        performanceGrade: String(parsed?.performanceGrade || 'Cukup Baik (B)'),
        efficiencyRating: {
          productivity: Number(parsed?.efficiencyRating?.productivity ?? 0),
          salesContribution: Number(parsed?.efficiencyRating?.salesContribution ?? 0),
          discipline: Number(parsed?.efficiencyRating?.discipline ?? 0),
          qualityControl: Number(parsed?.efficiencyRating?.qualityControl ?? 0),
        },
        summary: String(parsed?.summary || ''),
        strengths: Array.isArray(parsed?.strengths) ? parsed.strengths.map(String) : [],
        areasForImprovement: Array.isArray(parsed?.areasForImprovement) ? parsed.areasForImprovement.map(String) : [],
        actionableRecommendations: Array.isArray(parsed?.actionableRecommendations) ? parsed.actionableRecommendations.map(String) : [],
        suggestedShiftStrategy: String(parsed?.suggestedShiftStrategy || ''),
        evaluatedAt: new Date().toISOString(),
      };

      return res.json({ success: true, data: evaluationData, isAiGenerated: true });
    } catch (error: any) {
      const errMsg = error?.message || String(error);
      let status = Number(error?.status) || 500;
      let clientMessage = 'Gagal menganalisis efektivitas pegawai dengan AI: ' + errMsg;

      if (
        error?.code === 'API_KEY_MISSING' ||
        errMsg.includes('GEMINI_API_KEY') ||
        errMsg.includes('PERMISSION_DENIED') ||
        errMsg.includes('API_KEY_INVALID') ||
        errMsg.includes('API key not valid') ||
        status === 403
      ) {
        status = status === 403 ? 403 : 500;
        clientMessage =
          'API key Gemini tidak valid atau belum dikonfigurasi. Silakan periksa API key di panel Settings > Secrets.';
      } else if (errMsg.includes('RESOURCE_EXHAUSTED') || errMsg.includes('429') || status === 429) {
        status = 429;
        clientMessage =
          'Kuota API Gemini sedang habis atau terkena batas sementara. Silakan coba lagi sebentar atau periksa API key di Settings > Secrets.';
      }

      console.info('[AI Evaluation Error]:', errMsg);
      return res.status(status).json({
        success: false,
        error: clientMessage,
      });
    }
  });



  // AI Bundling Price & Multi-Channel Pricing Consultant Endpoint
  app.post('/api/ai/calculate-bundle', async (req, res) => {
    try {
      const result = await processAiCalculateBundle(req.body, (prompt, sysInst, temp) =>
        generateJsonWithAi(prompt, sysInst, temp)
      );
      return res.json(result);
    } catch (error: any) {
      console.info('[AI Service] Process bundle completed with fallback calculation.');
      try {
        // Run fallback calculation directly without AI
        const fallbackResult = await processAiCalculateBundle(
          { ...req.body, userQuery: '' },
          async () => null
        );
        return res.json(fallbackResult);
      } catch (fbErr: any) {
        return res.status(500).json({
          success: false,
          error: 'Gagal memproses kalkulasi harga: ' + (fbErr?.message || fbErr)
        });
      }
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          const baseName = path.basename(filePath);
          if (
            baseName === 'index.html' ||
            baseName === 'version.json' ||
            baseName === 'sw.js' ||
            baseName === 'registerSW.js' ||
            baseName === 'manifest.webmanifest' ||
            baseName === 'manifest.json' ||
            baseName.startsWith('workbox-')
          ) {
            res.setHeader(
              'Cache-Control',
              'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0'
            );
            res.setHeader('Pragma', 'no-cache');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader(
        'Cache-Control',
        'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0'
      );
      res.setHeader('Pragma', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
