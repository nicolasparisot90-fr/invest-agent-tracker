import express from "express";
import cors from "cors";

type Candle = { date: number; close: number; high: number; low: number; volume: number };

const app = express();
app.use(cors());
app.use(express.json());

const watchlist = [
  { name: "Microsoft", symbol: "MSFT", sector: "Technologie" },
  { name: "Schneider Electric", symbol: "SU.PA", sector: "Industrie" },
  { name: "Vertiv", symbol: "VRT", sector: "Infrastructure IA" },
  { name: "Alphabet", symbol: "GOOGL", sector: "Technologie" },
  { name: "Nvidia", symbol: "NVDA", sector: "Semi-conducteurs" },
  { name: "Broadcom", symbol: "AVGO", sector: "Semi-conducteurs" },
  { name: "Taiwan Semiconductor", symbol: "TSM", sector: "Semi-conducteurs" },
  { name: "MP Materials", symbol: "MP", sector: "Matieres premieres" }
];

const cache = new Map<string, { expires: number; value: unknown }>();

async function yahooChart(symbol: string, range = "1y"): Promise<{ candles: Candle[]; meta: Record<string, unknown> }> {
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`;
  const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 InvestAgentTracker/1.0" } });
  if (!response.ok) throw new Error(`Cotations indisponibles (${response.status})`);
  const json = await response.json() as any;
  const result = json?.chart?.result?.[0];
  if (!result) throw new Error(json?.chart?.error?.description || "Symbole introuvable");
  const quotes = result.indicators?.quote?.[0] || {};
  const candles = (result.timestamp || []).flatMap((timestamp: number, index: number) => {
    const close = quotes.close?.[index];
    const high = quotes.high?.[index];
    const low = quotes.low?.[index];
    const volume = quotes.volume?.[index];
    return typeof close === "number" ? [{ date: timestamp * 1000, close, high: high ?? close, low: low ?? close, volume: volume ?? 0 }] : [];
  });
  return { candles, meta: result.meta || {} };
}

async function yahooFundamentals(symbol: string) {
  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodeURIComponent(symbol)}?modules=summaryDetail,defaultKeyStatistics,financialData`;
  try {
    const response = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 InvestAgentTracker/1.0" } });
    if (!response.ok) return null;
    const json = await response.json() as any;
    const r = json?.quoteSummary?.result?.[0];
    if (!r) return null;
    const val = (obj: any) => obj?.raw ?? null;
    return {
      pe: val(r.summaryDetail?.trailingPE),
      forwardPe: val(r.summaryDetail?.forwardPE),
      revenueGrowth: val(r.financialData?.revenueGrowth),
      epsGrowth: val(r.defaultKeyStatistics?.earningsGrowth),
      freeCashFlow: val(r.financialData?.freeCashflow),
      debt: val(r.financialData?.totalDebt),
      cash: val(r.financialData?.totalCash),
      roe: val(r.financialData?.returnOnEquity),
      operatingMargin: val(r.financialData?.operatingMargins)
    };
  } catch {
    return null;
  }
}

function sma(values: number[], period: number) {
  return values.length < period ? null : values.slice(-period).reduce((a, b) => a + b, 0) / period;
}

function ema(values: number[], period: number) {
  if (!values.length) return null;
  const multiplier = 2 / (period + 1);
  let result = values[0];
  for (let i = 1; i < values.length; i++) result = values[i] * multiplier + result * (1 - multiplier);
  return result;
}

function rsi(values: number[], period = 14) {
  if (values.length <= period) return null;
  let gains = 0;
  let losses = 0;
  for (let i = values.length - period; i < values.length; i++) {
    const change = values[i] - values[i - 1];
    if (change >= 0) gains += change;
    else losses -= change;
  }
  if (losses === 0) return 100;
  const rs = gains / losses;
  return 100 - (100 / (1 + rs));
}

function atr(candles: Candle[], period = 14) {
  if (candles.length <= period) return null;
  const trs: number[] = [];
  for (let i = candles.length - period; i < candles.length; i++) {
    const c = candles[i];
    const previous = candles[i - 1].close;
    trs.push(Math.max(c.high - c.low, Math.abs(c.high - previous), Math.abs(c.low - previous)));
  }
  return trs.reduce((a, b) => a + b, 0) / trs.length;
}

function performance(candles: Candle[], tradingDays: number) {
  if (candles.length <= tradingDays) return null;
  const old = candles[candles.length - tradingDays - 1].close;
  return old ? (candles[candles.length - 1].close / old - 1) * 100 : null;
}

function round(value: number | null, digits = 2) {
  return value === null ? null : Number(value.toFixed(digits));
}

app.get("/api/watchlist", (_req, res) => res.json(watchlist));

app.get("/api/analysis/:symbol", async (req, res) => {
  const symbol = String(req.params.symbol).toUpperCase();
  const key = `analysis:${symbol}`;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return res.json(cached.value);

  try {
    const [{ candles, meta }, fundamentals] = await Promise.all([yahooChart(symbol, "1y"), yahooFundamentals(symbol)]);
    if (candles.length < 50) throw new Error("Historique insuffisant pour l'analyse");
    const closes = candles.map(c => c.close);
    const current = closes.at(-1)!;
    const mm20 = sma(closes, 20);
    const mm50 = sma(closes, 50);
    const mm200 = sma(closes, 200);
    const rsi14 = rsi(closes, 14);
    const ema12 = ema(closes, 12);
    const ema26 = ema(closes, 26);
    const macd = ema12 !== null && ema26 !== null ? ema12 - ema26 : null;
    const std = sma(closes.map((_, i) => {
      const window = closes.slice(Math.max(0, i - 19), i + 1);
      const mean = window.reduce((a, b) => a + b, 0) / window.length;
      return Math.sqrt(window.reduce((a, b) => a + (b - mean) ** 2, 0) / window.length);
    }), 20);
    const latestStd = closes.length >= 20
      ? (() => { const w = closes.slice(-20); const m = w.reduce((a, b) => a + b, 0) / 20; return Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / 20); })()
      : null;
    const bollingerUpper = mm20 !== null && latestStd !== null ? mm20 + 2 * latestStd : null;
    const bollingerLower = mm20 !== null && latestStd !== null ? mm20 - 2 * latestStd : null;
    const atr14 = atr(candles, 14);
    const volumes = candles.map(c => c.volume);
    const volume = volumes.at(-1) || 0;
    const volume20 = sma(volumes, 20);
    const recent = candles.slice(-30);
    const support = recent.length ? Math.min(...recent.map(c => c.low)) : current;
    const resistance = recent.length ? Math.max(...recent.map(c => c.high)) : current;

    let trend = "Consolidation";
    if (mm50 && mm200 && mm50 > mm200 && current > mm50) trend = "Tendance haussiere";
    else if (mm50 && mm200 && mm50 < mm200 && current < mm50) trend = "Tendance baissiere";

    const momentumScore = rsi14 === null ? 5 : rsi14 >= 55 && rsi14 <= 70 ? 16 : rsi14 > 70 ? 9 : rsi14 < 30 ? 12 : 12;
    const trendScore = trend === "Tendance haussiere" ? 23 : trend === "Consolidation" ? 12 : 5;
    const volumeScore = volume20 ? volume > volume20 * 1.15 ? 9 : volume > volume20 ? 7 : 4 : 5;
    const valuationScore = fundamentals?.pe != null ? fundamentals.pe > 0 && fundamentals.pe < 30 ? 8 : fundamentals.pe >= 30 && fundamentals.pe < 50 ? 5 : 3 : 5;
    const fundamentalScore = fundamentals?.roe != null || fundamentals?.operatingMargin != null ? 14 : 7;
    const macroScore = 8;
    const total = trendScore + momentumScore + volumeScore + valuationScore + fundamentalScore + macroScore;

    const buyZoneLow = atr14 ? current - atr14 * 0.5 : current * 0.97;
    const buyZoneHigh = atr14 ? current - atr14 * 0.15 : current * 0.99;
    const stop = atr14 ? current - 1.8 * atr14 : current * 0.92;
    const target1 = atr14 ? current + 1.8 * atr14 : current * 1.08;
    const target2 = atr14 ? current + 3.2 * atr14 : current * 1.16;
    const risk = Math.max(current - stop, 0);
    const reward = target1 - current;
    const riskReward = risk > 0 ? reward / risk : 0;

    let decision = "SURVEILLANCE";
    if (total >= 80 && riskReward >= 1.5) decision = "ACHAT";
    else if (total >= 65 && riskReward >= 1.5) decision = "SURVEILLANCE";
    else if (trend === "Tendance baissiere") decision = "SURVEILLANCE";

    const payload = {
      symbol,
      name: watchlist.find(w => w.symbol === symbol)?.name || String(meta.longName || symbol),
      date: new Date(candles.at(-1)!.date).toISOString().slice(0, 10),
      currency: meta.currency || "N/A",
      current: round(current),
      trend,
      mm20: round(mm20), mm50: round(mm50), mm200: round(mm200),
      rsi: round(rsi14),
      macd: round(macd),
      bollinger: { upper: round(bollingerUpper), lower: round(bollingerLower) },
      atr: round(atr14),
      volume,
      volume20: round(volume20),
      support: round(support),
      resistance: round(resistance),
      performance: { fiveDays: round(performance(candles, 5)), oneMonth: round(performance(candles, 21)), threeMonths: round(performance(candles, 63)), sixMonths: round(performance(candles, 126)) },
      fundamental: fundamentals,
      scores: { trend: trendScore, momentum: momentumScore, volume: volumeScore, fundamental: fundamentalScore, valuation: valuationScore, macro: macroScore, global: total },
      buyZone: [round(buyZoneLow), round(buyZoneHigh)],
      stop: round(stop),
      target1: round(target1),
      target2: round(target2),
      riskReward: round(riskReward),
      decision,
      reasons: [
        trend,
        rsi14 !== null && rsi14 > 70 ? "RSI en zone de surachat" : rsi14 !== null && rsi14 < 30 ? "RSI en zone de survente" : "RSI sans signal extrême",
        volume20 && volume > volume20 * 1.15 ? "Volume confirme le mouvement" : "Volume non confirmateur",
        riskReward >= 1.5 ? "Rapport rendement/risque compatible" : "Rapport rendement/risque insuffisant"
      ]
    };
    cache.set(key, { expires: Date.now() + 5 * 60 * 1000, value: payload });
    res.json(payload);
  } catch (error: any) {
    res.status(502).json({ error: error.message || "Erreur fournisseur de marche" });
  }
});

app.get("/api/market", async (_req, res) => {
  try {
    const symbols = ["^GSPC", "^NDX", "^VIX", "EURUSD=X"];
    const results = await Promise.all(symbols.map(async symbol => {
      const { candles, meta } = await yahooChart(symbol, "1mo");
      const closes = candles.map(c => c.close);
      const current = closes.at(-1) ?? null;
      const previous = closes.at(-2) ?? null;
      return { symbol, current: round(current), change: current && previous ? round((current / previous - 1) * 100) : null, currency: meta.currency || null };
    }));
    res.json(results);
  } catch (error: any) {
    res.status(502).json({ error: error.message || "Contexte macro indisponible" });
  }
});

app.listen(3001, () => console.log("API Invest Agent Tracker: http://localhost:3001"));
