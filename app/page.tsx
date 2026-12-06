"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from "react";
import {
  LayoutDashboard,
  BookOpen,
  History,
  PieChart as PieChartIcon,
  BarChart3,
  Wallet,
  Settings as SettingsIcon,
  RefreshCw,
  TrendingUp,
  TrendingDown,
  Plus,
  Search,
  Download,
  Edit3,
  Trash2,
  CheckCircle2,
  AlertCircle,
  X,
  ChevronLeft,
  ChevronRight,
  Menu,
  ArrowUpRight,
  ArrowDownRight,
  ShieldAlert,
  Activity,
  DollarSign,
  Coins,
  Sparkles,
  Check,
  Clock,
  Layers,
  Radio,
} from "lucide-react";
import {
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
} from "recharts";

// ============================================================================
// 1. TYPES & INTERFACES
// ============================================================================

type Currency = "USD" | "IDR";
type TradeType = "Spot" | "Futures";
type TradePosition = "Long" | "Short" | "Buy" | "Sell";
type TradeStatus = "Open" | "Closed";
type TabId =
  | "dashboard"
  | "journal"
  | "history"
  | "portfolio"
  | "analytics"
  | "capital"
  | "settings";

const AUTO_FEE_RATE = 0.0008; // 0.08% otomatis dari Order Value

interface Trade {
  id: string;
  pair: string;
  tradeType: TradeType;
  position: TradePosition;
  entryPrice: number;
  exitPrice: number | null;
  quantity: number;
  leverage: number;
  orderValue: number;
  fee: number;
  margin: number;
  stopLoss: number | null;
  takeProfit: number | null;
  openDate: string;
  closeDate: string | null;
  exchange: string;
  status: TradeStatus;
  notes: string;
}

interface CapitalLog {
  id: string;
  type: "initial" | "deposit" | "withdrawal";
  amountUSD: number;
  date: string;
  note: string;
}

interface AppSettings {
  defaultCurrency: Currency;
  startingCapitalUSD: number;
  preferredExchange: string;
  watchlist: string[];
  compactNumbers: boolean;
  showSecondaryCurrency: boolean;
}

interface ExchangeRateState {
  rate: number | null;
  lastUpdated: string | null;
  source: string;
  isOutdated: boolean;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

interface CryptoPriceInfo {
  price: number;
  change24h: number;
  direction?: "up" | "down" | "neutral";
}

interface CryptoMarketState {
  prices: Record<string, CryptoPriceInfo>;
  lastUpdated: string | null;
  source: string;
  isLiveStream: boolean;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

interface PnLCalculation {
  orderValue: number;
  exitOrderValue: number;
  grossPnL: number;
  fee: number;
  netPnL: number;
  roi: number;
  isUnrealized: boolean;
  marginUsed: number;
  currentPrice: number | null;
}

interface ToastMessage {
  id: number;
  message: string;
  type: "success" | "error" | "info";
}

interface AppContextType {
  trades: Trade[];
  addTrade: (tradeData: Omit<Trade, "id">) => void;
  updateTrade: (id: string, updatedData: Partial<Trade>) => void;
  deleteTrade: (id: string) => void;
  capitalLogs: CapitalLog[];
  addCapitalLog: (log: Omit<CapitalLog, "id">) => void;
  deleteCapitalLog: (id: string) => void;
  updateInitialCapital: (amountUSD: number) => void;
  settings: AppSettings;
  updateSettings: (newSettings: Partial<AppSettings>) => void;
  resetAllData: () => void;
  currency: Currency;
  setCurrency: React.Dispatch<React.SetStateAction<Currency>>;
  exchangeRate: ExchangeRateState;
  cryptoMarket: CryptoMarketState;
  formatMoney: (amountUSD: number, overrideCurr?: Currency | null) => string;
  formatSecondaryMoney: (amountUSD: number) => string | null;
  netCapitalUSD: number;
  totalDepositsUSD: number;
  totalWithdrawalsUSD: number;
  initialCapitalUSD: number;
  showToast: (message: string, type?: "success" | "error" | "info") => void;
}

// ============================================================================
// 2. FORMATTERS & CALCULATION HELPERS
// ============================================================================

const formatUSD = (value: number | null | undefined, compact = false): string => {
  if (value === null || value === undefined || isNaN(value)) return "$0.00";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (compact && abs >= 1_000_000) {
    return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  }
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return `${sign}$${formatted}`;
};

const formatCryptoPrice = (value: number | null | undefined): string => {
  if (value === null || value === undefined || isNaN(value)) return "$0.00";
  if (value === 0) return "$0.00";
  if (value < 0.01) {
    return `$${value.toFixed(6)}`;
  }
  if (value < 1) {
    return `$${value.toFixed(4)}`;
  }
  return formatUSD(value);
};

const formatIDR = (value: number | null | undefined, compact = false): string => {
  if (value === null || value === undefined || isNaN(value)) return "Rp0";
  const abs = Math.abs(Math.round(value));
  const sign = value < 0 ? "-" : "";
  if (compact && abs >= 1_000_000_000) {
    return `${sign}Rp${(abs / 1_000_000_000).toFixed(2)}M`;
  }
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}Rp${formatted}`;
};

const formatQty = (qty: number | null | undefined): string => {
  if (qty === null || qty === undefined || isNaN(qty)) return "0";
  return parseFloat(Number(qty).toFixed(8)).toString();
};

const formatDateID = (dateStr: string | null | undefined): string => {
  if (!dateStr) return "-";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
};

const formatTimeID = (isoStr: string | null | undefined): string => {
  if (!isoStr) return "-";
  try {
    const d = new Date(isoStr);
    return d.toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return "-";
  }
};

const extractBaseSymbol = (pair: string | null | undefined): string => {
  if (!pair) return "BTC";
  const upper = pair.toUpperCase().trim();
  const quotes = ["USDT", "USDC", "BUSD", "USD", "IDR", "BTC", "ETH"];
  for (const q of quotes) {
    if (upper.endsWith(q) && upper.length > q.length) {
      return upper.slice(0, -q.length);
    }
  }
  return upper;
};

const calculateTradePnL = (
  trade: Partial<Trade>,
  currentMarketPrice: number | null = null
): PnLCalculation => {
  const entry = Number(trade.entryPrice) || 0;
  const qty = Number(trade.quantity) || 0;
  const leverage =
    trade.tradeType === "Futures" ? Math.max(1, Number(trade.leverage) || 1) : 1;
  const isClosed = trade.status === "Closed";

  const rawOrderValue =
    Number(trade.orderValue) > 0 ? Number(trade.orderValue) : entry * qty;

  const marginUsed =
    Number(trade.margin) > 0
      ? Number(trade.margin)
      : trade.tradeType === "Futures"
      ? rawOrderValue / leverage
      : rawOrderValue;

  const effectiveOrderValue =
    rawOrderValue > 0
      ? rawOrderValue
      : trade.tradeType === "Futures"
      ? marginUsed * leverage
      : marginUsed;

  const autoFee = effectiveOrderValue * AUTO_FEE_RATE;

  const targetExit = isClosed
    ? Number(trade.exitPrice) || 0
    : currentMarketPrice !== null
    ? Number(currentMarketPrice)
    : null;

  const exitOrderValue =
    targetExit !== null && qty > 0
      ? targetExit * qty
      : targetExit !== null && entry > 0 && effectiveOrderValue > 0
      ? (targetExit / entry) * effectiveOrderValue
      : 0;

  if (targetExit === null || (entry <= 0 && marginUsed <= 0)) {
    return {
      orderValue: effectiveOrderValue,
      exitOrderValue: 0,
      grossPnL: 0,
      fee: autoFee,
      netPnL: isClosed ? -autoFee : 0,
      roi: 0,
      isUnrealized: !isClosed,
      marginUsed,
      currentPrice: currentMarketPrice,
    };
  }

  let grossPnL = 0;
  if (entry > 0 && qty > 0) {
    if (trade.tradeType === "Spot") {
      grossPnL =
        trade.position === "Sell"
          ? (entry - targetExit) * qty
          : (targetExit - entry) * qty;
    } else {
      if (trade.position === "Short" || trade.position === "Sell") {
        grossPnL = (entry - targetExit) * qty;
      } else {
        grossPnL = (targetExit - entry) * qty;
      }
    }
  } else if (entry > 0 && effectiveOrderValue > 0) {
    const pctMove = (targetExit - entry) / entry;
    const dir =
      trade.position === "Short" || trade.position === "Sell" ? -1 : 1;
    grossPnL = effectiveOrderValue * pctMove * dir;
  }

  const netPnL = grossPnL - autoFee;
  const roi = marginUsed > 0 ? (netPnL / marginUsed) * 100 : 0;

  return {
    orderValue: effectiveOrderValue,
    exitOrderValue,
    grossPnL,
    fee: autoFee,
    netPnL,
    roi,
    isUnrealized: !isClosed,
    marginUsed,
    currentPrice: currentMarketPrice,
  };
};

// ============================================================================
// 3. REAL-TIME API & WEBSOCKET SERVICES
// ============================================================================

const FX_CACHE_KEY = "rekapcrypto_fx_usd_idr_v1";

/**
 * Mengambil kurs USD/IDR dari Frankfurter API (dengan fallback ExchangeRate-API)
 * dan melakukan auto-refresh setiap 30 detik secara otomatis tanpa perlu klik manual.
 */
function useExchangeRate(): ExchangeRateState {
  const [rate, setRate] = useState<number | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [source, setSource] = useState<string>("Frankfurter API");
  const [isOutdated, setIsOutdated] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const cached = localStorage.getItem(FX_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.rate) {
          setRate(parsed.rate);
          setLastUpdated(parsed.lastUpdated);
          setSource(parsed.source || "Cache Lokal");
          setIsOutdated(true);
        }
      }
    } catch {
      // Ignore cache error
    }
  }, []);

  const fetchRate = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        "https://api.frankfurter.dev/v1/latest?base=USD&symbols=IDR",
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const idrRate = data?.rates?.IDR;
      if (!idrRate || typeof idrRate !== "number") {
        throw new Error("Format data kurs tidak valid");
      }

      const nowIso = new Date().toISOString();
      setRate(idrRate);
      setLastUpdated(nowIso);
      setSource("Frankfurter API");
      setIsOutdated(false);
      setError(null);

      localStorage.setItem(
        FX_CACHE_KEY,
        JSON.stringify({
          rate: idrRate,
          lastUpdated: nowIso,
          source: "Frankfurter API",
        })
      );
    } catch {
      try {
        const fallbackRes = await fetch("https://open.er-api.com/v6/latest/USD", {
          cache: "no-store",
        });
        if (!fallbackRes.ok) throw new Error("Fallback gagal");
        const fallbackData = await fallbackRes.json();
        const idrRate = fallbackData?.rates?.IDR;
        if (!idrRate || typeof idrRate !== "number") {
          throw new Error("Format fallback tidak valid");
        }

        const nowIso = new Date().toISOString();
        setRate(idrRate);
        setLastUpdated(nowIso);
        setSource("ExchangeRate-API");
        setIsOutdated(false);
        setError(null);

        localStorage.setItem(
          FX_CACHE_KEY,
          JSON.stringify({
            rate: idrRate,
            lastUpdated: nowIso,
            source: "ExchangeRate-API",
          })
        );
      } catch {
        setIsOutdated(true);
        setError("Gagal mengambil kurs live USD/IDR.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRate();
    // Auto-refresh setiap 30 detik (aman dari rate-limit API publik & selalu segar)
    const interval = setInterval(fetchRate, 30 * 1000);
    return () => clearInterval(interval);
  }, [fetchRate]);

  return {
    rate,
    lastUpdated,
    source,
    isOutdated,
    loading,
    error,
    refresh: fetchRate,
  };
}

const CRYPTO_CACHE_KEY = "rekapcrypto_market_prices_v1";

const COINGECKO_ID_MAP: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  BNB: "binancecoin",
  XRP: "ripple",
  AVAX: "avalanche-2",
  DOGE: "dogecoin",
  SUI: "sui",
  ADA: "cardano",
  LINK: "chainlink",
  TON: "the-open-network",
  ARB: "arbitrum",
  OP: "optimism",
  NEAR: "near",
  PEPE: "pepe",
};

/**
 * Mengambil harga awal dari Binance REST API lalu menghubungkan WebSocket
 * Real-Time Ticker (`wss://stream.binance.com:9443/stream`) agar harga kripto
 * bergerak otomatis setiap detik tanpa pernah terkena limit request HTTP.
 */
function useCryptoMarketData(
  watchlist: string[],
  openPairs: string[]
): CryptoMarketState {
  const [prices, setPrices] = useState<Record<string, CryptoPriceInfo>>({});
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [source, setSource] = useState<string>("Binance WebSocket");
  const [isLiveStream, setIsLiveStream] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  const trackedSymbols = useMemo(() => {
    return Array.from(
      new Set([
        "BTCUSDT",
        "ETHUSDT",
        "SOLUSDT",
        ...watchlist.map((s) => s.toUpperCase().trim()),
        ...openPairs.map((s) => s.toUpperCase().trim()),
      ])
    ).filter(Boolean);
  }, [watchlist, openPairs]);

  useEffect(() => {
    try {
      const cached = localStorage.getItem(CRYPTO_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (parsed?.prices) {
          setPrices(parsed.prices);
          setLastUpdated(parsed.lastUpdated);
        }
      }
    } catch {
      // Ignore cache error
    }
  }, []);

  const fetchInitialSnapshot = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const encoded = encodeURIComponent(JSON.stringify(trackedSymbols));
      const res = await fetch(
        `https://api.binance.com/api/v3/ticker/24hr?symbols=${encoded}`,
        { cache: "no-store" }
      );
      if (!res.ok) throw new Error(`Binance HTTP ${res.status}`);
      const data: Array<{
        symbol: string;
        lastPrice: string;
        priceChangePercent: string;
      }> = await res.json();

      const nextPrices: Record<string, CryptoPriceInfo> = {};
      data.forEach((item) => {
        nextPrices[item.symbol] = {
          price: parseFloat(item.lastPrice),
          change24h: parseFloat(item.priceChangePercent),
          direction: "neutral",
        };
      });

      const nowIso = new Date().toISOString();
      setPrices((prev) => {
        const merged = { ...prev, ...nextPrices };
        localStorage.setItem(
          CRYPTO_CACHE_KEY,
          JSON.stringify({ prices: merged, lastUpdated: nowIso })
        );
        return merged;
      });
      setLastUpdated(nowIso);
      setError(null);
    } catch {
      try {
        const baseSymbols = trackedSymbols.map((p) => extractBaseSymbol(p));
        const cgIds = baseSymbols
          .map((s) => COINGECKO_ID_MAP[s])
          .filter(Boolean)
          .join(",");

        const cgRes = await fetch(
          `https://api.coingecko.com/api/v3/simple/price?ids=${cgIds}&vs_currencies=usd&include_24hr_change=true`,
          { cache: "no-store" }
        );
        if (!cgRes.ok) throw new Error("CoinGecko gagal");
        const cgData: Record<string, { usd?: number; usd_24h_change?: number }> =
          await cgRes.json();

        const nextPrices: Record<string, CryptoPriceInfo> = {};
        trackedSymbols.forEach((pair) => {
          const base = extractBaseSymbol(pair);
          const cgId = COINGECKO_ID_MAP[base];
          if (cgId && cgData[cgId]) {
            nextPrices[pair] = {
              price: cgData[cgId].usd || 0,
              change24h: cgData[cgId].usd_24h_change || 0,
              direction: "neutral",
            };
          }
        });

        const nowIso = new Date().toISOString();
        setPrices((prev) => {
          const merged = { ...prev, ...nextPrices };
          localStorage.setItem(
            CRYPTO_CACHE_KEY,
            JSON.stringify({ prices: merged, lastUpdated: nowIso })
          );
          return merged;
        });
        setLastUpdated(nowIso);
        setSource("CoinGecko API");
        setError(null);
      } catch {
        setError("Gagal memperbarui harga pasar kripto live.");
      }
    } finally {
      setLoading(false);
    }
  }, [trackedSymbols]);

  // Real-time WebSocket Stream per detik
  useEffect(() => {
    fetchInitialSnapshot();

    if (typeof window === "undefined" || trackedSymbols.length === 0) return;

    const streams = trackedSymbols
      .map((sym) => `${sym.toLowerCase()}@miniTicker`)
      .join("/");
    const wsUrl = `wss://stream.binance.com:9443/stream?streams=${streams}`;

    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let fallbackPolling: ReturnType<typeof setInterval> | null = null;
    let isMounted = true;

    const connectWs = () => {
      try {
        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          if (!isMounted) return;
          setIsLiveStream(true);
          setSource("Binance Live Stream (1s)");
          setError(null);
        };

        ws.onmessage = (event) => {
          if (!isMounted) return;
          try {
            const payload = JSON.parse(event.data);
            const ticker = payload?.data;
            if (ticker?.s && ticker?.c) {
              const symbol = String(ticker.s).toUpperCase();
              const newPrice = parseFloat(ticker.c);
              const openPrice = parseFloat(ticker.o);
              const change24h =
                openPrice > 0
                  ? ((newPrice - openPrice) / openPrice) * 100
                  : 0;

              setPrices((prev) => {
                const oldPrice = prev[symbol]?.price ?? newPrice;
                const direction: "up" | "down" | "neutral" =
                  newPrice > oldPrice
                    ? "up"
                    : newPrice < oldPrice
                    ? "down"
                    : prev[symbol]?.direction || "neutral";

                return {
                  ...prev,
                  [symbol]: {
                    price: newPrice,
                    change24h,
                    direction,
                  },
                };
              });
              setLastUpdated(new Date().toISOString());
            }
          } catch {
            // Ignore malformed frame
          }
        };

        ws.onerror = () => {
          if (!isMounted) return;
          setIsLiveStream(false);
        };

        ws.onclose = () => {
          if (!isMounted) return;
          setIsLiveStream(false);
          reconnectTimer = setTimeout(connectWs, 3000);
        };
      } catch {
        setIsLiveStream(false);
        // Fallback polling setiap 5 detik jika WebSocket diblokir jaringan
        fallbackPolling = setInterval(fetchInitialSnapshot, 5000);
      }
    };

    connectWs();

    return () => {
      isMounted = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (fallbackPolling) clearInterval(fallbackPolling);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [trackedSymbols, fetchInitialSnapshot]);

  return {
    prices,
    lastUpdated,
    source,
    isLiveStream,
    loading,
    error,
    refresh: fetchInitialSnapshot,
  };
}

// ============================================================================
// 4. DEFAULT SEED DATA & MODULAR PERSISTENCE
// ============================================================================

const STORAGE_KEYS = {
  TRADES: "rekapcrypto_trades_v1",
  CAPITAL: "rekapcrypto_capital_v1",
  SETTINGS: "rekapcrypto_settings_v1",
};

const DEFAULT_SETTINGS: AppSettings = {
  defaultCurrency: "USD",
  startingCapitalUSD: 5000,
  preferredExchange: "Binance",
  watchlist: ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "SUIUSDT"],
  compactNumbers: false,
  showSecondaryCurrency: true,
};

const generateSeedData = (baseDate: Date) => {
  const daysAgo = (n: number): string => {
    const d = new Date(baseDate.getTime());
    d.setDate(d.getDate() - n);
    return d.toISOString().split("T")[0];
  };

  const makeTrade = (raw: Omit<Trade, "orderValue" | "fee">): Trade => {
    const ov = raw.entryPrice * raw.quantity;
    return {
      ...raw,
      orderValue: ov,
      fee: Number((ov * AUTO_FEE_RATE).toFixed(4)),
    };
  };

  const initialTrades: Trade[] = [
    makeTrade({
      id: "trd-101",
      pair: "BTCUSDT",
      tradeType: "Futures",
      position: "Long",
      entryPrice: 84200,
      exitPrice: 87450,
      quantity: 0.15,
      leverage: 10,
      margin: 1263,
      stopLoss: 82800,
      takeProfit: 88000,
      openDate: daysAgo(18),
      closeDate: daysAgo(16),
      exchange: "Binance",
      status: "Closed",
      notes: "Breakout resistance 4H dengan konfirmasi volume tinggi.",
    }),
    makeTrade({
      id: "trd-102",
      pair: "ETHUSDT",
      tradeType: "Spot",
      position: "Buy",
      entryPrice: 2850,
      exitPrice: 3120,
      quantity: 1.2,
      leverage: 1,
      margin: 3420,
      stopLoss: 2700,
      takeProfit: 3200,
      openDate: daysAgo(14),
      closeDate: daysAgo(11),
      exchange: "Tokocrypto",
      status: "Closed",
      notes: "Akumulasi swing spot di area demand harian.",
    }),
    makeTrade({
      id: "trd-103",
      pair: "SOLUSDT",
      tradeType: "Futures",
      position: "Short",
      entryPrice: 192.5,
      exitPrice: 198.2,
      quantity: 25,
      leverage: 5,
      margin: 962.5,
      stopLoss: 198.5,
      takeProfit: 178.0,
      openDate: daysAgo(9),
      closeDate: daysAgo(8),
      exchange: "Bybit",
      status: "Closed",
      notes: "Terkena Stop Loss karena momentum altcoin tiba-tiba menguat.",
    }),
    makeTrade({
      id: "trd-104",
      pair: "BNBUSDT",
      tradeType: "Futures",
      position: "Long",
      entryPrice: 615.0,
      exitPrice: 648.0,
      quantity: 8,
      leverage: 5,
      margin: 984,
      stopLoss: 598.0,
      takeProfit: 650.0,
      openDate: daysAgo(6),
      closeDate: daysAgo(4),
      exchange: "Binance",
      status: "Closed",
      notes: "Sentimen Launchpool baru mendorong kenaikan harga stabil.",
    }),
    makeTrade({
      id: "trd-105",
      pair: "SUIUSDT",
      tradeType: "Futures",
      position: "Long",
      entryPrice: 3.15,
      exitPrice: 3.58,
      quantity: 600,
      leverage: 5,
      margin: 378,
      stopLoss: 2.95,
      takeProfit: 3.6,
      openDate: daysAgo(3),
      closeDate: daysAgo(2),
      exchange: "Bybit",
      status: "Closed",
      notes: "Retest struktur market bullish pada timeframe 1H.",
    }),
    makeTrade({
      id: "trd-106",
      pair: "BTCUSDT",
      tradeType: "Futures",
      position: "Long",
      entryPrice: 88500,
      exitPrice: null,
      quantity: 0.08,
      leverage: 10,
      margin: 708,
      stopLoss: 86200,
      takeProfit: 93500,
      openDate: daysAgo(1),
      closeDate: null,
      exchange: "Binance",
      status: "Open",
      notes: "Posisi swing mengikuti tren utama mingguan.",
    }),
    makeTrade({
      id: "trd-107",
      pair: "SOLUSDT",
      tradeType: "Spot",
      position: "Buy",
      entryPrice: 175.0,
      exitPrice: null,
      quantity: 6,
      leverage: 1,
      margin: 1050,
      stopLoss: 160.0,
      takeProfit: 220.0,
      openDate: daysAgo(0),
      closeDate: null,
      exchange: "Indodax",
      status: "Open",
      notes: "Hold jangka menengah di dompet spot.",
    }),
  ];

  const initialCapitalLogs: CapitalLog[] = [
    {
      id: "cap-1",
      type: "initial",
      amountUSD: 5000,
      date: daysAgo(25),
      note: "Modal Awal Trading REKAPCRYPTO",
    },
    {
      id: "cap-2",
      type: "deposit",
      amountUSD: 1500,
      date: daysAgo(12),
      note: "Top-up Alokasi Portofolio Futures",
    },
    {
      id: "cap-3",
      type: "withdrawal",
      amountUSD: 500,
      date: daysAgo(5),
      note: "Penarikan Sebagian Profit ke Rekening Bank",
    },
  ];

  return {
    initialTrades,
    initialCapitalLogs,
    defaultSettings: DEFAULT_SETTINGS,
  };
};

const StorageRepository = {
  getTrades(clientNow: Date): Trade[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.TRADES);
      if (raw) return JSON.parse(raw);
    } catch {
      // Fallback
    }
    const seed = generateSeedData(clientNow);
    localStorage.setItem(STORAGE_KEYS.TRADES, JSON.stringify(seed.initialTrades));
    return seed.initialTrades;
  },
  saveTrades(trades: Trade[]): void {
    localStorage.setItem(STORAGE_KEYS.TRADES, JSON.stringify(trades));
  },
  getCapitalLogs(clientNow: Date): CapitalLog[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.CAPITAL);
      if (raw) return JSON.parse(raw);
    } catch {
      // Fallback
    }
    const seed = generateSeedData(clientNow);
    localStorage.setItem(
      STORAGE_KEYS.CAPITAL,
      JSON.stringify(seed.initialCapitalLogs)
    );
    return seed.initialCapitalLogs;
  },
  saveCapitalLogs(logs: CapitalLog[]): void {
    localStorage.setItem(STORAGE_KEYS.CAPITAL, JSON.stringify(logs));
  },
  getSettings(): AppSettings {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      // Fallback
    }
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(DEFAULT_SETTINGS));
    return DEFAULT_SETTINGS;
  },
  saveSettings(settings: AppSettings): void {
    localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(settings));
  },
};

// ============================================================================
// 5. GLOBAL CONTEXT PROVIDER
// ============================================================================

const AppContext = createContext<AppContextType | null>(null);

function AppProvider({ children }: { children: React.ReactNode }) {
  const [trades, setTrades] = useState<Trade[]>([]);
  const [capitalLogs, setCapitalLogs] = useState<CapitalLog[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [currency, setCurrency] = useState<Currency>("USD");
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [hydrated, setHydrated] = useState<boolean>(false);

  useEffect(() => {
    const clientNow = new Date();
    const loadedTrades = StorageRepository.getTrades(clientNow);
    const loadedCapital = StorageRepository.getCapitalLogs(clientNow);
    const loadedSettings = StorageRepository.getSettings();
    setTrades(loadedTrades);
    setCapitalLogs(loadedCapital);
    setSettings(loadedSettings);
    setCurrency(loadedSettings.defaultCurrency || "USD");
    setHydrated(true);
  }, []);

  const showToast = useCallback(
    (message: string, type: "success" | "error" | "info" = "success") => {
      setToast({ id: Date.now(), message, type });
      setTimeout(() => {
        setToast((prev) => (prev && prev.message === message ? null : prev));
      }, 3500);
    },
    []
  );

  const updateTrades = useCallback((updater: (prev: Trade[]) => Trade[]) => {
    setTrades((prev) => {
      const next = updater(prev);
      StorageRepository.saveTrades(next);
      return next;
    });
  }, []);

  const addTrade = useCallback(
    (tradeData: Omit<Trade, "id">) => {
      const newTrade: Trade = {
        ...tradeData,
        id: `trd-${Date.now()}`,
      };
      updateTrades((prev) => [newTrade, ...prev]);
      showToast("Transaksi trading berhasil disimpan!", "success");
    },
    [updateTrades, showToast]
  );

  const updateTrade = useCallback(
    (id: string, updatedData: Partial<Trade>) => {
      updateTrades((prev) =>
        prev.map((t) => (t.id === id ? { ...t, ...updatedData } : t))
      );
      showToast("Data transaksi berhasil diperbarui.", "success");
    },
    [updateTrades, showToast]
  );

  const deleteTrade = useCallback(
    (id: string) => {
      updateTrades((prev) => prev.filter((t) => t.id !== id));
      showToast("Transaksi berhasil dihapus.", "info");
    },
    [updateTrades, showToast]
  );

  const addCapitalLog = useCallback(
    (log: Omit<CapitalLog, "id">) => {
      setCapitalLogs((prev) => {
        const next: CapitalLog[] = [{ ...log, id: `cap-${Date.now()}` }, ...prev];
        StorageRepository.saveCapitalLogs(next);
        return next;
      });
      showToast(
        log.type === "deposit"
          ? "Deposit modal berhasil dicatat."
          : "Penarikan dana berhasil dicatat.",
        "success"
      );
    },
    [showToast]
  );

  const deleteCapitalLog = useCallback(
    (id: string) => {
      setCapitalLogs((prev) => {
        const next = prev.filter((l) => l.id !== id);
        StorageRepository.saveCapitalLogs(next);
        return next;
      });
      showToast("Catatan arus modal dihapus.", "info");
    },
    [showToast]
  );

  const updateInitialCapital = useCallback(
    (amountUSD: number) => {
      const todayIso = new Date().toISOString().split("T")[0];
      setCapitalLogs((prev) => {
        const hasInitial = prev.some((l) => l.type === "initial");
        const next: CapitalLog[] = hasInitial
          ? prev.map((l) =>
              l.type === "initial" ? { ...l, amountUSD: Number(amountUSD) } : l
            )
          : [
              {
                id: `cap-init-${Date.now()}`,
                type: "initial",
                amountUSD: Number(amountUSD),
                date: todayIso,
                note: "Modal Awal Trading",
              },
              ...prev,
            ];
        StorageRepository.saveCapitalLogs(next);
        return next;
      });
      setSettings((prev) => {
        const next = { ...prev, startingCapitalUSD: Number(amountUSD) };
        StorageRepository.saveSettings(next);
        return next;
      });
      showToast("Modal awal berhasil diperbarui.", "success");
    },
    [showToast]
  );

  const updateSettings = useCallback(
    (newSettings: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...newSettings };
        StorageRepository.saveSettings(next);
        if (newSettings.defaultCurrency) {
          setCurrency(newSettings.defaultCurrency);
        }
        return next;
      });
      showToast("Pengaturan berhasil disimpan.", "success");
    },
    [showToast]
  );

  const resetAllData = useCallback(() => {
    const seed = generateSeedData(new Date());
    StorageRepository.saveTrades(seed.initialTrades);
    StorageRepository.saveCapitalLogs(seed.initialCapitalLogs);
    StorageRepository.saveSettings(seed.defaultSettings);
    setTrades(seed.initialTrades);
    setCapitalLogs(seed.initialCapitalLogs);
    setSettings(seed.defaultSettings);
    setCurrency(seed.defaultSettings.defaultCurrency);
    showToast("Seluruh data dikembalikan ke contoh awal.", "info");
  }, [showToast]);

  const openPairs = useMemo(
    () => trades.filter((t) => t.status === "Open").map((t) => t.pair),
    [trades]
  );

  const exchangeRate = useExchangeRate();
  const cryptoMarket = useCryptoMarketData(settings.watchlist, openPairs);

  const formatMoney = useCallback(
    (amountUSD: number, overrideCurr: Currency | null = null): string => {
      const targetCurr = overrideCurr || currency;
      if (targetCurr === "USD") {
        return formatUSD(amountUSD, settings.compactNumbers);
      }
      if (!exchangeRate.rate) {
        return "Menunggu Kurs...";
      }
      return formatIDR(amountUSD * exchangeRate.rate, settings.compactNumbers);
    },
    [currency, exchangeRate.rate, settings.compactNumbers]
  );

  const formatSecondaryMoney = useCallback(
    (amountUSD: number): string | null => {
      if (!settings.showSecondaryCurrency) return null;
      if (currency === "USD") {
        return exchangeRate.rate
          ? formatIDR(amountUSD * exchangeRate.rate, settings.compactNumbers)
          : "Kurs IDR belum tersedia";
      }
      return formatUSD(amountUSD, settings.compactNumbers);
    },
    [
      currency,
      exchangeRate.rate,
      settings.compactNumbers,
      settings.showSecondaryCurrency,
    ]
  );

  const capitalMetrics = useMemo(() => {
    let initial = 0;
    let deposits = 0;
    let withdrawals = 0;
    capitalLogs.forEach((item) => {
      const amt = Number(item.amountUSD) || 0;
      if (item.type === "initial") initial += amt;
      else if (item.type === "deposit") deposits += amt;
      else if (item.type === "withdrawal") withdrawals += amt;
    });
    const netCapitalUSD = initial + deposits - withdrawals;
    return {
      initialCapitalUSD: initial,
      totalDepositsUSD: deposits,
      totalWithdrawalsUSD: withdrawals,
      netCapitalUSD,
    };
  }, [capitalLogs]);

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-[#080B12] text-slate-100 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#00E599] to-[#3B82F6] animate-pulse flex items-center justify-center">
            <Activity className="w-5 h-5 text-[#080B12]" />
          </div>
          <p className="text-sm text-slate-400 font-medium tracking-wide">
            Memuat Terminal REKAPCRYPTO...
          </p>
        </div>
      </div>
    );
  }

  return (
    <AppContext.Provider
      value={{
        trades,
        addTrade,
        updateTrade,
        deleteTrade,
        capitalLogs,
        addCapitalLog,
        deleteCapitalLog,
        updateInitialCapital,
        settings,
        updateSettings,
        resetAllData,
        currency,
        setCurrency,
        exchangeRate,
        cryptoMarket,
        formatMoney,
        formatSecondaryMoney,
        ...capitalMetrics,
        showToast,
      }}
    >
      {children}
      {toast && <ToastNotification toast={toast} onClose={() => setToast(null)} />}
    </AppContext.Provider>
  );
}

const useApp = (): AppContextType => {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp harus digunakan di dalam AppProvider");
  return ctx;
};

// ============================================================================
// 6. REUSABLE UI COMPONENTS
// ============================================================================

function ToastNotification({
  toast,
  onClose,
}: {
  toast: ToastMessage;
  onClose: () => void;
}) {
  const styles: Record<"success" | "error" | "info", string> = {
    success: "border-[#00E599]/40 bg-[#0D1A18]/95 text-[#00E599]",
    error: "border-rose-500/40 bg-[#1D1014]/95 text-rose-400",
    info: "border-[#3B82F6]/40 bg-[#0F172A]/95 text-[#60A5FA]",
  };
  return (
    <div
      className={`fixed bottom-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-xl border backdrop-blur-xl shadow-2xl transition-all duration-300 ${
        styles[toast.type] || styles.info
      }`}
    >
      {toast.type === "error" ? (
        <AlertCircle className="w-4 h-4 shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 shrink-0" />
      )}
      <span className="text-xs sm:text-sm font-medium text-slate-100">
        {toast.message}
      </span>
      <button onClick={onClose} className="text-slate-400 hover:text-white ml-1">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

function ConfirmModal({
  isOpen,
  title,
  message,
  confirmLabel = "Hapus",
  onConfirm,
  onCancel,
}: {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#111827] border border-slate-800 p-6 shadow-2xl">
        <div className="flex items-center gap-3 text-rose-400 mb-3">
          <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <h3 className="text-base font-semibold text-white">{title}</h3>
        </div>
        <p className="text-sm text-slate-400 leading-relaxed mb-6">{message}</p>
        <div className="flex items-center justify-end gap-3">
          <button
            onClick={onCancel}
            className="px-4 py-2 rounded-xl text-xs font-medium text-slate-300 bg-slate-800/80 hover:bg-slate-800 border border-slate-700 transition"
          >
            Batal
          </button>
          <button
            onClick={onConfirm}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 shadow-lg shadow-rose-600/20 transition"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  title,
  primaryValue,
  secondaryValue,
  badgeText,
  badgePositive,
  icon: Icon,
  accent = "emerald",
}: {
  title: string;
  primaryValue: string;
  secondaryValue?: string | null;
  badgeText?: string;
  badgePositive?: boolean;
  icon: React.ComponentType<{ className?: string }>;
  accent?: "emerald" | "purple" | "blue" | "rose";
}) {
  const accentMap: Record<"emerald" | "purple" | "blue" | "rose", string> = {
    emerald:
      "from-[#00E599]/15 to-transparent text-[#00E599] border-[#00E599]/20",
    purple:
      "from-[#8B5CF6]/15 to-transparent text-[#A78BFA] border-[#8B5CF6]/20",
    blue: "from-[#3B82F6]/15 to-transparent text-[#60A5FA] border-[#3B82F6]/20",
    rose: "from-rose-500/15 to-transparent text-rose-400 border-rose-500/20",
  };

  return (
    <div className="relative overflow-hidden rounded-2xl bg-[#111827]/90 border border-slate-800/80 p-5 shadow-lg hover:border-slate-700/80 transition-all">
      <div
        className={`absolute -right-6 -top-6 w-24 h-24 rounded-full bg-gradient-to-br ${accentMap[accent]} blur-2xl opacity-60 pointer-events-none`}
      />
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-slate-400 uppercase tracking-wider">
            {title}
          </p>
          <h3 className="text-xl sm:text-2xl font-bold text-white mt-1.5 tracking-tight font-mono">
            {primaryValue}
          </h3>
          {secondaryValue && (
            <p className="text-xs text-slate-400 mt-1 font-mono">
              ≈ {secondaryValue}
            </p>
          )}
        </div>
        <div
          className={`p-2.5 rounded-xl bg-gradient-to-br border ${accentMap[accent]}`}
        >
          <Icon className="w-5 h-5" />
        </div>
      </div>
      {badgeText && (
        <div className="mt-3 pt-3 border-t border-slate-800/70 flex items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md ${
              badgePositive === undefined
                ? "bg-slate-800 text-slate-300"
                : badgePositive
                ? "bg-[#00E599]/10 text-[#00E599]"
                : "bg-rose-500/10 text-rose-400"
            }`}
          >
            {badgePositive === true && <ArrowUpRight className="w-3.5 h-3.5" />}
            {badgePositive === false && (
              <ArrowDownRight className="w-3.5 h-3.5" />
            )}
            {badgeText}
          </span>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 7. TOP BAR (REAL-TIME 1-SECOND TICKER & AUTO FX SYNC)
// ============================================================================

function TopMarketBar({
  onOpenMobileMenu,
}: {
  onOpenMobileMenu: () => void;
}) {
  const { currency, setCurrency, exchangeRate, cryptoMarket, settings } =
    useApp();
  const [liveClock, setLiveClock] = useState<string>("");

  useEffect(() => {
    const tick = () => {
      setLiveClock(
        new Date().toLocaleTimeString("id-ID", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      );
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  const tickerCoins = useMemo(() => {
    const list =
      settings.watchlist.length > 0
        ? settings.watchlist
        : ["BTCUSDT", "ETHUSDT", "SOLUSDT"];
    return list.slice(0, 6).map((pair) => {
      const info = cryptoMarket.prices[pair];
      return {
        pair,
        symbol: extractBaseSymbol(pair),
        price: info?.price ?? null,
        change24h: info?.change24h ?? null,
        direction: info?.direction ?? "neutral",
      };
    });
  }, [settings.watchlist, cryptoMarket.prices]);

  return (
    <header className="sticky top-0 z-30 bg-[#080B12]/95 backdrop-blur-xl border-b border-slate-800/80">
      <div className="px-4 lg:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onOpenMobileMenu}
            className="lg:hidden p-2 rounded-xl bg-[#111827] border border-slate-800 text-slate-300 hover:text-white"
            aria-label="Buka Menu"
          >
            <Menu className="w-5 h-5" />
          </button>

          {/* Auto-Sync USD/IDR Exchange Rate Pill */}
          <div className="flex items-center gap-3 px-3.5 py-1.5 rounded-xl bg-[#111827] border border-slate-800/90 shadow-inner">
            <div className="flex items-center gap-2">
              <span className="relative flex h-2 w-2">
                <span
                  className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                    exchangeRate.isOutdated ? "bg-amber-400" : "bg-[#00E599]"
                  }`}
                />
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    exchangeRate.isOutdated ? "bg-amber-500" : "bg-[#00E599]"
                  }`}
                />
              </span>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                USD/IDR
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-sm font-bold text-white font-mono">
                {exchangeRate.rate
                  ? formatIDR(exchangeRate.rate)
                  : "Memuat kurs..."}
              </span>
              {exchangeRate.isOutdated && exchangeRate.rate ? (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30">
                  Cache Offline
                </span>
              ) : (
                <span className="hidden md:inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#00E599]/10 text-[#00E599]">
                  AUTO
                </span>
              )}
            </div>

            <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-400 border-l border-slate-800 pl-2.5 font-mono">
              <Clock className="w-3 h-3 text-[#00E599]" />
              <span>{liveClock || "--:--:--"}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Real-time Stream Status Pill */}
          <div className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#111827] border border-slate-800 text-xs">
            <Radio
              className={`w-3.5 h-3.5 ${
                cryptoMarket.isLiveStream
                  ? "text-[#00E599] animate-pulse"
                  : "text-amber-400"
              }`}
            />
            <span className="text-slate-300 font-medium">
              {cryptoMarket.isLiveStream ? "Live 1 Detik" : "Sinkronisasi..."}
            </span>
          </div>

          <div className="flex items-center p-1 rounded-xl bg-[#111827] border border-slate-800">
            <button
              onClick={() => setCurrency("USD")}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                currency === "USD"
                  ? "bg-gradient-to-r from-[#00E599] to-[#10B981] text-[#080B12] shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              USD ($)
            </button>
            <button
              onClick={() => setCurrency("IDR")}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                currency === "IDR"
                  ? "bg-gradient-to-r from-[#8B5CF6] to-[#3B82F6] text-white shadow"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              IDR (Rp)
            </button>
          </div>
        </div>
      </div>

      {/* Live 1-Second Crypto Ticker Sub-bar */}
      <div className="px-4 lg:px-6 py-2 bg-[#0B0F19] border-t border-slate-800/60 flex items-center justify-between gap-4 overflow-x-auto">
        <div className="flex items-center gap-5 shrink-0">
          {tickerCoins.map((item) => (
            <div key={item.pair} className="flex items-center gap-2 text-xs">
              <span className="font-bold text-slate-200">{item.symbol}</span>
              <span
                className={`font-mono font-semibold transition-colors duration-200 ${
                  item.direction === "up"
                    ? "text-[#00E599]"
                    : item.direction === "down"
                    ? "text-rose-400"
                    : "text-slate-200"
                }`}
              >
                {item.price !== null ? formatCryptoPrice(item.price) : "..."}
              </span>
              {item.change24h !== null && (
                <span
                  className={`font-mono text-[11px] font-semibold ${
                    item.change24h >= 0 ? "text-[#00E599]" : "text-rose-400"
                  }`}
                >
                  {item.change24h >= 0 ? "+" : ""}
                  {item.change24h.toFixed(2)}%
                </span>
              )}
            </div>
          ))}
        </div>
        <div className="hidden xl:flex items-center gap-2 text-[11px] text-slate-500 shrink-0 font-mono">
          <span>{cryptoMarket.source}</span>
          <span>•</span>
          <span>
            Tick:{" "}
            {cryptoMarket.lastUpdated
              ? formatTimeID(cryptoMarket.lastUpdated)
              : liveClock}
          </span>
        </div>
      </div>
    </header>
  );
}

// ============================================================================
// 8. SIDEBAR NAVIGATION
// ============================================================================

function Sidebar({
  activeTab,
  setActiveTab,
  collapsed,
  setCollapsed,
  mobileOpen,
  setMobileOpen,
}: {
  activeTab: TabId;
  setActiveTab: (id: TabId) => void;
  collapsed: boolean;
  setCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  mobileOpen: boolean;
  setMobileOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const navItems: Array<{
    id: TabId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "dashboard", label: "Dasbor", icon: LayoutDashboard },
    { id: "journal", label: "Jurnal Trading", icon: BookOpen },
    { id: "history", label: "Riwayat Trading", icon: History },
    { id: "portfolio", label: "Portofolio", icon: PieChartIcon },
    { id: "analytics", label: "Analitik", icon: BarChart3 },
    { id: "capital", label: "Manajemen Modal", icon: Wallet },
    { id: "settings", label: "Pengaturan", icon: SettingsIcon },
  ];

  const handleSelect = (id: TabId) => {
    setActiveTab(id);
    setMobileOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B0F1A] border-r border-slate-800/80 select-none">
      <div className="h-16 px-4 flex items-center justify-between border-b border-slate-800/80">
        <div className="flex items-center gap-3 overflow-hidden">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-[#00E599] via-[#3B82F6] to-[#8B5CF6] p-[1px] shrink-0">
            <div className="w-full h-full rounded-[11px] bg-[#080B12] flex items-center justify-center">
              <Activity className="w-5 h-5 text-[#00E599]" />
            </div>
          </div>
          {!collapsed && (
            <div className="truncate">
              <span className="text-base font-extrabold tracking-wider bg-gradient-to-r from-white via-slate-100 to-slate-400 bg-clip-text text-transparent">
                REKAP<span className="text-[#00E599]">CRYPTO</span>
              </span>
              <p className="text-[10px] text-slate-500 font-medium tracking-widest uppercase">
                Terminal & Jurnal
              </p>
            </div>
          )}
        </div>

        <button
          onClick={() => setCollapsed((c) => !c)}
          className="hidden lg:flex p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition"
          title={collapsed ? "Perluas Sidebar" : "Ciutkan Sidebar"}
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>

        <button
          onClick={() => setMobileOpen(false)}
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleSelect(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all ${
                isActive
                  ? "bg-gradient-to-r from-[#00E599]/15 to-[#3B82F6]/10 text-[#00E599] border border-[#00E599]/30 shadow-sm"
                  : "text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border border-transparent"
              }`}
              title={collapsed ? item.label : undefined}
            >
              <Icon
                className={`w-5 h-5 shrink-0 ${
                  isActive ? "text-[#00E599]" : "text-slate-400"
                }`}
              />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {!collapsed && (
        <div className="p-4 m-3 rounded-2xl bg-gradient-to-br from-[#111827] to-[#0B0F1A] border border-slate-800/80">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
            <Sparkles className="w-4 h-4 text-[#8B5CF6]" />
            <span>Real-Time & Fee 0.08%</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
            Harga kripto live per detik, kurs USD/IDR auto-sync, & fee otomatis 0.08%.
          </p>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-300 ${
          collapsed ? "w-20" : "w-64"
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
}

// ============================================================================
// 9. VIEW 1: DASHBOARD
// ============================================================================

function DashboardView({ onNavigate }: { onNavigate: (tab: TabId) => void }) {
  const {
    trades,
    netCapitalUSD,
    currency,
    exchangeRate,
    cryptoMarket,
    formatMoney,
    formatSecondaryMoney,
  } = useApp();

  const [timeframe, setTimeframe] = useState<
    "daily" | "weekly" | "monthly" | "yearly"
  >("monthly");

  const metrics = useMemo(() => {
    const closedTrades = trades
      .filter((t) => t.status === "Closed")
      .sort(
        (a, b) =>
          new Date(a.closeDate || a.openDate).getTime() -
          new Date(b.closeDate || b.openDate).getTime()
      );
    const openTrades = trades.filter((t) => t.status === "Open");

    let realizedPnL = 0;
    let winningTrades = 0;
    let losingTrades = 0;
    let totalWinUSD = 0;
    let totalLossUSD = 0;

    closedTrades.forEach((t) => {
      const { netPnL } = calculateTradePnL(t);
      realizedPnL += netPnL;
      if (netPnL > 0) {
        winningTrades++;
        totalWinUSD += netPnL;
      } else if (netPnL < 0) {
        losingTrades++;
        totalLossUSD += Math.abs(netPnL);
      }
    });

    let unrealizedPnL = 0;
    openTrades.forEach((t) => {
      const livePrice = cryptoMarket.prices[t.pair]?.price ?? null;
      const { netPnL } = calculateTradePnL(t, livePrice);
      unrealizedPnL += netPnL;
    });

    const currentPortfolioUSD = netCapitalUSD + realizedPnL + unrealizedPnL;
    const totalPnLUSD = realizedPnL + unrealizedPnL;
    const overallROI =
      netCapitalUSD > 0 ? (totalPnLUSD / netCapitalUSD) * 100 : 0;
    const winRate =
      closedTrades.length > 0 ? (winningTrades / closedTrades.length) * 100 : 0;
    const avgProfit = winningTrades > 0 ? totalWinUSD / winningTrades : 0;
    const avgLoss = losingTrades > 0 ? totalLossUSD / losingTrades : 0;

    return {
      closedTrades,
      openTrades,
      realizedPnL,
      unrealizedPnL,
      currentPortfolioUSD,
      overallROI,
      totalTrades: trades.length,
      winningTrades,
      losingTrades,
      winRate,
      avgProfit,
      avgLoss,
    };
  }, [trades, netCapitalUSD, cryptoMarket.prices]);

  const chartData = useMemo(() => {
    const rate = exchangeRate.rate || 16000;
    const mult = currency === "IDR" ? rate : 1;

    const sortedClosed = [...metrics.closedTrades];
    if (sortedClosed.length === 0) {
      return [
        {
          label: "Awal",
          portfolioValue: Number((netCapitalUSD * mult).toFixed(2)),
          pnl: 0,
        },
        {
          label: "Saat Ini",
          portfolioValue: Number((metrics.currentPortfolioUSD * mult).toFixed(2)),
          pnl: Number((metrics.unrealizedPnL * mult).toFixed(2)),
        },
      ];
    }

    const now = new Date();
    const cutoff = new Date();
    if (timeframe === "daily") cutoff.setDate(now.getDate() - 7);
    else if (timeframe === "weekly") cutoff.setDate(now.getDate() - 30);
    else if (timeframe === "monthly") cutoff.setDate(now.getDate() - 90);
    else cutoff.setFullYear(now.getFullYear() - 1);

    let runningPnL = 0;
    const points: Array<{
      label: string;
      portfolioValue: number;
      pnl: number;
    }> = [
      {
        label: "Modal Awal",
        portfolioValue: Number((netCapitalUSD * mult).toFixed(2)),
        pnl: 0,
      },
    ];

    sortedClosed.forEach((t) => {
      const { netPnL } = calculateTradePnL(t);
      runningPnL += netPnL;
      const d = new Date(t.closeDate || t.openDate);
      if (d >= cutoff) {
        points.push({
          label: formatDateID(t.closeDate || t.openDate),
          portfolioValue: Number(
            ((netCapitalUSD + runningPnL) * mult).toFixed(2)
          ),
          pnl: Number((runningPnL * mult).toFixed(2)),
        });
      }
    });

    if (metrics.openTrades.length > 0) {
      points.push({
        label: "Live (Open)",
        portfolioValue: Number((metrics.currentPortfolioUSD * mult).toFixed(2)),
        pnl: Number(
          ((metrics.realizedPnL + metrics.unrealizedPnL) * mult).toFixed(2)
        ),
      });
    }

    return points;
  }, [metrics, netCapitalUSD, currency, exchangeRate.rate, timeframe]);

  const recentTrades = useMemo(() => {
    return [...trades]
      .sort(
        (a, b) =>
          new Date(b.openDate).getTime() - new Date(a.openDate).getTime()
      )
      .slice(0, 5);
  }, [trades]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Dasbor Portofolio
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Ringkasan performa trading real-time dalam mata uang USD & Rupiah
            (IDR).
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => onNavigate("journal")}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#00E599] to-[#10B981] text-[#080B12] font-bold text-xs sm:text-sm shadow-lg shadow-[#00E599]/20 hover:opacity-95 transition"
          >
            <Plus className="w-4 h-4" />
            <span>Catat Transaksi Baru</span>
          </button>
        </div>
      </div>

      {/* Exchange Rate Banner */}
      <div className="rounded-2xl bg-gradient-to-r from-[#111827] via-[#131C31] to-[#111827] border border-slate-800/90 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="p-3 rounded-xl bg-[#3B82F6]/10 border border-[#3B82F6]/25 text-[#60A5FA]">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Kurs Konversi Otomatis USD → IDR
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  exchangeRate.isOutdated
                    ? "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                    : "bg-[#00E599]/15 text-[#00E599] border border-[#00E599]/30"
                }`}
              >
                {exchangeRate.isOutdated ? "TERAKHIR TERSIMPAN" : "AUTO-SYNC LIVE"}
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mt-1">
              <span className="text-lg sm:text-xl font-extrabold text-white font-mono">
                1 USD ={" "}
                {exchangeRate.rate
                  ? formatIDR(exchangeRate.rate)
                  : "Mengambil data..."}
              </span>
              <span className="text-xs text-slate-400">
                Sumber: {exchangeRate.source} • Sinkronisasi:{" "}
                {exchangeRate.lastUpdated
                  ? formatTimeID(exchangeRate.lastUpdated)
                  : "-"}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs text-[#00E599] bg-[#00E599]/10 border border-[#00E599]/25 px-3 py-1.5 rounded-xl font-semibold self-start md:self-center">
          <Radio className="w-3.5 h-3.5 animate-pulse" />
          <span>Pembaruan Otomatis Aktif</span>
        </div>
      </div>

      {/* A. Portfolio Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title={`Total Modal (${currency})`}
          primaryValue={formatMoney(netCapitalUSD)}
          secondaryValue={formatSecondaryMoney(netCapitalUSD)}
          badgeText="Modal Bersih Aktif"
          icon={Wallet}
          accent="blue"
        />
        <StatCard
          title={`Nilai Portofolio (${currency})`}
          primaryValue={formatMoney(metrics.currentPortfolioUSD)}
          secondaryValue={formatSecondaryMoney(metrics.currentPortfolioUSD)}
          badgeText={`ROI Keseluruhan: ${
            metrics.overallROI >= 0 ? "+" : ""
          }${metrics.overallROI.toFixed(2)}%`}
          badgePositive={metrics.overallROI >= 0}
          icon={PieChartIcon}
          accent="purple"
        />
        <StatCard
          title="Total Realized PnL"
          primaryValue={`${metrics.realizedPnL >= 0 ? "+" : ""}${formatMoney(
            metrics.realizedPnL
          )}`}
          secondaryValue={formatSecondaryMoney(metrics.realizedPnL)}
          badgeText={`${metrics.closedTrades.length} Posisi Ditutup`}
          badgePositive={metrics.realizedPnL >= 0}
          icon={metrics.realizedPnL >= 0 ? TrendingUp : TrendingDown}
          accent={metrics.realizedPnL >= 0 ? "emerald" : "rose"}
        />
        <StatCard
          title="Total Unrealized PnL (Live)"
          primaryValue={`${
            metrics.unrealizedPnL >= 0 ? "+" : ""
          }${formatMoney(metrics.unrealizedPnL)}`}
          secondaryValue={formatSecondaryMoney(metrics.unrealizedPnL)}
          badgeText={`${metrics.openTrades.length} Posisi Masih Buka`}
          badgePositive={metrics.unrealizedPnL >= 0}
          icon={Activity}
          accent={metrics.unrealizedPnL >= 0 ? "emerald" : "rose"}
        />
      </div>

      {/* B. Trading Statistics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-4 rounded-2xl bg-[#111827]/80 border border-slate-800/80">
          <p className="text-xs text-slate-400">Total Transaksi</p>
          <p className="text-lg font-bold text-white mt-1 font-mono">
            {metrics.totalTrades}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-[#111827]/80 border border-slate-800/80">
          <p className="text-xs text-slate-400">Trading Profit</p>
          <p className="text-lg font-bold text-[#00E599] mt-1 font-mono">
            {metrics.winningTrades}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-[#111827]/80 border border-slate-800/80">
          <p className="text-xs text-slate-400">Trading Loss</p>
          <p className="text-lg font-bold text-rose-400 mt-1 font-mono">
            {metrics.losingTrades}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-[#111827]/80 border border-slate-800/80">
          <p className="text-xs text-slate-400">Win Rate</p>
          <p className="text-lg font-bold text-[#60A5FA] mt-1 font-mono">
            {metrics.winRate.toFixed(1)}%
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-[#111827]/80 border border-slate-800/80">
          <p className="text-xs text-slate-400">Rata-rata Profit</p>
          <p className="text-base sm:text-lg font-bold text-[#00E599] mt-1 font-mono truncate">
            +{formatMoney(metrics.avgProfit)}
          </p>
        </div>
        <div className="p-4 rounded-2xl bg-[#111827]/80 border border-slate-800/80">
          <p className="text-xs text-slate-400">Rata-rata Loss</p>
          <p className="text-base sm:text-lg font-bold text-rose-400 mt-1 font-mono truncate">
            -{formatMoney(metrics.avgLoss)}
          </p>
        </div>
      </div>

      {/* C. Performance Chart & D. Recent Trades */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 rounded-2xl bg-[#111827]/90 border border-slate-800/80 p-5 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-bold text-white">
                Grafik Performa Portofolio ({currency})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Pertumbuhan nilai ekuitas dan akumulasi PnL dari waktu ke waktu
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#080B12] border border-slate-800">
              {(
                [
                  { id: "daily", label: "Harian" },
                  { id: "weekly", label: "Mingguan" },
                  { id: "monthly", label: "Bulanan" },
                  { id: "yearly", label: "Tahunan" },
                ] as const
              ).map((tf) => (
                <button
                  key={tf.id}
                  onClick={() => setTimeframe(tf.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                    timeframe === tf.id
                      ? "bg-[#3B82F6] text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
          </div>

          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={chartData}
                margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
              >
                <defs>
                  <linearGradient
                    id="portfolioGrad"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="5%" stopColor="#00E599" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#00E599" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#1E293B"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                  width={75}
                  tickFormatter={(val: number) =>
                    currency === "IDR"
                      ? `Rp${(val / 1_000_000).toFixed(1)}jt`
                      : `$${val.toLocaleString()}`
                  }
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B0F1A",
                    borderColor: "#334155",
                    borderRadius: "12px",
                    fontSize: "12px",
                    color: "#F8FAFC",
                  }}
                  formatter={(value: any, name: any) => [
                    currency === "IDR"
                      ? formatIDR(Number(value))
                      : formatUSD(Number(value)),
                    name === "portfolioValue"
                      ? "Nilai Portofolio"
                      : "Kumulatif PnL",
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="portfolioValue"
                  stroke="#00E599"
                  strokeWidth={2.5}
                  fillOpacity={1}
                  fill="url(#portfolioGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-[#111827]/90 border border-slate-800/80 p-5 shadow-xl flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-white">
                Transaksi Terbaru
              </h2>
              <p className="text-xs text-slate-400">5 aktivitas jurnal terakhir</p>
            </div>
            <button
              onClick={() => onNavigate("history")}
              className="text-xs font-semibold text-[#00E599] hover:underline"
            >
              Lihat Semua
            </button>
          </div>

          {recentTrades.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-8">
              <BookOpen className="w-8 h-8 text-slate-600 mb-2" />
              <p className="text-sm text-slate-400">
                Belum ada transaksi tercatat.
              </p>
            </div>
          ) : (
            <div className="space-y-3 flex-1">
              {recentTrades.map((t) => {
                const livePrice = cryptoMarket.prices[t.pair]?.price ?? null;
                const pnlInfo = calculateTradePnL(t, livePrice);
                const isPos = pnlInfo.netPnL >= 0;

                return (
                  <div
                    key={t.id}
                    className="p-3 rounded-xl bg-[#080B12]/90 border border-slate-800/80 hover:border-slate-700 transition flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-sm text-white">
                          {t.pair}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            t.position === "Long" || t.position === "Buy"
                              ? "bg-[#00E599]/15 text-[#00E599]"
                              : "bg-rose-500/15 text-rose-400"
                          }`}
                        >
                          {t.position.toUpperCase()}
                        </span>
                        {t.status === "Open" && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400">
                            OPEN
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1 font-mono">
                        Entry: {formatCryptoPrice(t.entryPrice)} →{" "}
                        {t.status === "Closed"
                          ? formatCryptoPrice(t.exitPrice)
                          : livePrice
                          ? `${formatCryptoPrice(livePrice)}`
                          : "Aktif"}
                      </p>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        {formatDateID(t.openDate)} • {t.exchange}
                      </p>
                    </div>

                    <div className="text-right">
                      <p
                        className={`text-sm font-bold font-mono ${
                          isPos ? "text-[#00E599]" : "text-rose-400"
                        }`}
                      >
                        {isPos ? "+" : ""}
                        {formatMoney(pnlInfo.netPnL)}
                      </p>
                      <p className="text-[11px] text-slate-500 font-mono">
                        {pnlInfo.isUnrealized
                          ? "Live PnL"
                          : `${pnlInfo.roi.toFixed(1)}% ROI`}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 10. VIEW 2: TRADING JOURNAL (AUTO 0.08% FEE + MARGIN vs ORDER VALUE)
// ============================================================================

interface JournalFormState {
  pair: string;
  tradeType: TradeType;
  position: TradePosition;
  entryPrice: string;
  exitPrice: string;
  quantity: string;
  leverage: string;
  margin: string;
  orderValue: string;
  stopLoss: string;
  takeProfit: string;
  openDate: string;
  closeDate: string;
  exchange: string;
  status: TradeStatus;
  notes: string;
}

function TradingJournalView({
  editingTrade,
  onClearEdit,
  onSuccessNavigate,
}: {
  editingTrade: Trade | null;
  onClearEdit: () => void;
  onSuccessNavigate: () => void;
}) {
  const {
    addTrade,
    updateTrade,
    settings,
    cryptoMarket,
    formatMoney,
    showToast,
  } = useApp();

  const [todayStr, setTodayStr] = useState<string>("");

  useEffect(() => {
    const nowIso = new Date().toISOString().split("T")[0];
    setTodayStr(nowIso);
    setForm((prev) => ({
      ...prev,
      openDate: prev.openDate || nowIso,
      closeDate: prev.closeDate || nowIso,
    }));
  }, []);

  const createEmptyForm = useCallback(
    (dateVal: string): JournalFormState => ({
      pair: "BTCUSDT",
      tradeType: "Futures",
      position: "Long",
      entryPrice: "",
      exitPrice: "",
      quantity: "",
      leverage: "5",
      margin: "",
      orderValue: "",
      stopLoss: "",
      takeProfit: "",
      openDate: dateVal,
      closeDate: dateVal,
      exchange: settings.preferredExchange || "Binance",
      status: "Closed",
      notes: "",
    }),
    [settings.preferredExchange]
  );

  const [form, setForm] = useState<JournalFormState>(() =>
    createEmptyForm("")
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (editingTrade) {
      setForm({
        pair: editingTrade.pair,
        tradeType: editingTrade.tradeType,
        position: editingTrade.position,
        entryPrice: String(editingTrade.entryPrice),
        exitPrice:
          editingTrade.exitPrice !== null ? String(editingTrade.exitPrice) : "",
        quantity: String(editingTrade.quantity),
        leverage: String(editingTrade.leverage || 1),
        margin: editingTrade.margin ? String(editingTrade.margin) : "",
        orderValue: editingTrade.orderValue
          ? String(editingTrade.orderValue)
          : String(editingTrade.entryPrice * editingTrade.quantity || ""),
        stopLoss:
          editingTrade.stopLoss !== null ? String(editingTrade.stopLoss) : "",
        takeProfit:
          editingTrade.takeProfit !== null
            ? String(editingTrade.takeProfit)
            : "",
        openDate: editingTrade.openDate || todayStr,
        closeDate: editingTrade.closeDate || todayStr,
        exchange: editingTrade.exchange || "Binance",
        status: editingTrade.status || "Closed",
        notes: editingTrade.notes || "",
      });
    } else {
      setForm(createEmptyForm(todayStr));
    }
  }, [editingTrade, todayStr, createEmptyForm]);

  const handleField = <K extends keyof JournalFormState>(
    key: K,
    val: JournalFormState[K]
  ) => {
    setForm((prev) => {
      const next = { ...prev, [key]: val };

      if (key === "tradeType") {
        if (val === "Spot") {
          next.leverage = "1";
          next.position = "Buy";
          if (next.orderValue) {
            next.margin = next.orderValue;
          } else if (next.margin) {
            next.orderValue = next.margin;
          }
        } else {
          next.position = "Long";
          const lev = Math.max(1, parseFloat(next.leverage) || 5);
          if (next.margin && parseFloat(next.margin) > 0) {
            next.orderValue = (parseFloat(next.margin) * lev).toFixed(2);
          } else if (next.orderValue && parseFloat(next.orderValue) > 0) {
            next.margin = (parseFloat(next.orderValue) / lev).toFixed(2);
          }
        }
      }

      const lev =
        next.tradeType === "Futures"
          ? Math.max(1, parseFloat(next.leverage) || 1)
          : 1;

      if (key === "entryPrice" || key === "quantity") {
        const ep = parseFloat(next.entryPrice) || 0;
        const q = parseFloat(next.quantity) || 0;
        if (ep > 0 && q > 0) {
          const ov = ep * q;
          next.orderValue = ov.toFixed(2);
          next.margin = (ov / lev).toFixed(2);
        }
      }

      if (key === "margin") {
        const m = parseFloat(next.margin) || 0;
        if (m > 0) {
          const ov = m * lev;
          next.orderValue = ov.toFixed(2);
          const ep = parseFloat(next.entryPrice) || 0;
          if (ep > 0) {
            next.quantity = parseFloat((ov / ep).toFixed(8)).toString();
          }
        } else {
          next.orderValue = "";
        }
      }

      if (key === "orderValue") {
        const ov = parseFloat(next.orderValue) || 0;
        if (ov > 0) {
          next.margin = (ov / lev).toFixed(2);
          const ep = parseFloat(next.entryPrice) || 0;
          if (ep > 0) {
            next.quantity = parseFloat((ov / ep).toFixed(8)).toString();
          }
        } else {
          next.margin = "";
        }
      }

      if (key === "leverage" && next.tradeType === "Futures") {
        const newLev = Math.max(1, parseFloat(next.leverage) || 1);
        const m = parseFloat(next.margin) || 0;
        const ov = parseFloat(next.orderValue) || 0;
        if (m > 0) {
          next.orderValue = (m * newLev).toFixed(2);
        } else if (ov > 0) {
          next.margin = (ov / newLev).toFixed(2);
        }
      }

      return next;
    });

    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: "" }));
    }
  };

  const previewCalc = useMemo(() => {
    const livePrice =
      cryptoMarket.prices[form.pair.toUpperCase()]?.price ?? null;
    const ep = parseFloat(form.entryPrice) || 0;
    const q = parseFloat(form.quantity) || 0;
    const lev =
      form.tradeType === "Futures"
        ? Math.max(1, parseFloat(form.leverage) || 1)
        : 1;
    const m = parseFloat(form.margin) || 0;
    const ov =
      parseFloat(form.orderValue) || (ep > 0 && q > 0 ? ep * q : m * lev);

    return calculateTradePnL(
      {
        pair: form.pair,
        tradeType: form.tradeType,
        position: form.position,
        entryPrice: ep,
        exitPrice: form.exitPrice ? parseFloat(form.exitPrice) : null,
        quantity: q,
        leverage: lev,
        margin: m,
        orderValue: ov,
        status: form.status,
      },
      livePrice
    );
  }, [form, cryptoMarket.prices]);

  const marginRatioPct = useMemo(() => {
    if (previewCalc.orderValue <= 0) return 0;
    return Math.min(100, (previewCalc.marginUsed / previewCalc.orderValue) * 100);
  }, [previewCalc.marginUsed, previewCalc.orderValue]);

  const validate = (): boolean => {
    const errs: Record<string, string> = {};
    if (!form.pair.trim()) errs.pair = "Pasangan koin wajib diisi.";
    if (!form.entryPrice || parseFloat(form.entryPrice) <= 0) {
      errs.entryPrice = "Harga masuk harus lebih dari 0.";
    }
    const q = parseFloat(form.quantity) || 0;
    const ov = parseFloat(form.orderValue) || 0;
    const m = parseFloat(form.margin) || 0;
    if (q <= 0 && ov <= 0 && m <= 0) {
      errs.quantity = "Isi Kuantitas, Margin, atau Order Value.";
    }
    if (
      form.status === "Closed" &&
      (!form.exitPrice || parseFloat(form.exitPrice) <= 0)
    ) {
      errs.exitPrice = "Harga keluar wajib diisi untuk status Closed.";
    }
    if (!form.openDate) errs.openDate = "Tanggal buka wajib diisi.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) {
      showToast("Mohon lengkapi kolom wajib dengan benar.", "error");
      return;
    }

    const ep = parseFloat(form.entryPrice);
    const lev =
      form.tradeType === "Futures"
        ? Math.max(1, parseFloat(form.leverage) || 1)
        : 1;
    let q = parseFloat(form.quantity) || 0;
    let m = parseFloat(form.margin) || 0;
    let ov = parseFloat(form.orderValue) || 0;

    if (ov <= 0 && q > 0) ov = ep * q;
    if (ov <= 0 && m > 0) ov = m * lev;
    if (m <= 0 && ov > 0) m = ov / lev;
    if (q <= 0 && ov > 0 && ep > 0) q = ov / ep;

    const autoFee = Number((ov * AUTO_FEE_RATE).toFixed(4));

    const payload: Omit<Trade, "id"> = {
      pair: form.pair.toUpperCase().trim(),
      tradeType: form.tradeType,
      position: form.position,
      entryPrice: ep,
      exitPrice:
        form.status === "Closed" && form.exitPrice
          ? parseFloat(form.exitPrice)
          : null,
      quantity: q,
      leverage: lev,
      orderValue: ov,
      fee: autoFee,
      margin: m,
      stopLoss: form.stopLoss ? parseFloat(form.stopLoss) : null,
      takeProfit: form.takeProfit ? parseFloat(form.takeProfit) : null,
      openDate: form.openDate,
      closeDate: form.status === "Closed" ? form.closeDate || todayStr : null,
      exchange: form.exchange,
      status: form.status,
      notes: form.notes.trim(),
    };

    if (editingTrade) {
      updateTrade(editingTrade.id, payload);
      onClearEdit();
      onSuccessNavigate();
    } else {
      addTrade(payload);
      setForm(createEmptyForm(todayStr));
    }
  };

  const popularPairs = [
    "BTCUSDT",
    "ETHUSDT",
    "SOLUSDT",
    "BNBUSDT",
    "XRPUSDT",
    "SUIUSDT",
    "DOGEUSDT",
    "AVAXUSDT",
  ];

  const livePairPrice = cryptoMarket.prices[form.pair.toUpperCase()]?.price;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            {editingTrade ? "Edit Transaksi Trading" : "Jurnal Trading Kripto"}
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Fee otomatis{" "}
            <span className="text-[#00E599] font-semibold">0.08%</span> dari
            Order Value • Ukur Margin & Order Value secara instan.
          </p>
        </div>
        {editingTrade && (
          <button
            onClick={() => {
              onClearEdit();
              setForm(createEmptyForm(todayStr));
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300 hover:text-white border border-slate-700"
          >
            <X className="w-4 h-4" />
            <span>Batal Edit</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <form
          onSubmit={handleSubmit}
          className="xl:col-span-2 rounded-2xl bg-[#111827]/90 border border-slate-800/80 p-6 shadow-xl space-y-5"
        >
          {/* Row 1: Pair, Type, Position */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold text-slate-300">
                  Pasangan Kripto (Pair) *
                </label>
                {livePairPrice && (
                  <button
                    type="button"
                    onClick={() =>
                      handleField("entryPrice", String(livePairPrice))
                    }
                    className="text-[11px] font-mono text-[#00E599] hover:underline"
                    title="Gunakan harga live saat ini sebagai Entry"
                  >
                    Live: {formatCryptoPrice(livePairPrice)}
                  </button>
                )}
              </div>
              <input
                type="text"
                list="crypto-pairs"
                value={form.pair}
                onChange={(e) =>
                  handleField("pair", e.target.value.toUpperCase())
                }
                placeholder="Contoh: BTCUSDT"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700/90 text-sm text-white font-mono focus:outline-none focus:border-[#00E599]"
              />
              <datalist id="crypto-pairs">
                {popularPairs.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
              {errors.pair && (
                <p className="text-xs text-rose-400 mt-1">{errors.pair}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Tipe Perdagangan
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#080B12] border border-slate-800">
                {(["Spot", "Futures"] as const).map((tp) => (
                  <button
                    type="button"
                    key={tp}
                    onClick={() => handleField("tradeType", tp)}
                    className={`py-1.5 rounded-lg text-xs font-bold transition ${
                      form.tradeType === tp
                        ? "bg-[#3B82F6] text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {tp}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Arah Posisi
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#080B12] border border-slate-800">
                {(form.tradeType === "Futures"
                  ? (["Long", "Short"] as const)
                  : (["Buy", "Sell"] as const)
                ).map((pos) => (
                  <button
                    type="button"
                    key={pos}
                    onClick={() => handleField("position", pos)}
                    className={`py-1.5 rounded-lg text-xs font-bold transition ${
                      form.position === pos
                        ? pos === "Long" || pos === "Buy"
                          ? "bg-[#00E599] text-[#080B12]"
                          : "bg-rose-500 text-white"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {pos}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Row 2: Entry, Exit, Quantity */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Harga Masuk / Entry (USD) *
              </label>
              <input
                type="number"
                step="any"
                value={form.entryPrice}
                onChange={(e) => handleField("entryPrice", e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700/90 text-sm text-white font-mono focus:outline-none focus:border-[#00E599]"
              />
              {errors.entryPrice && (
                <p className="text-xs text-rose-400 mt-1">{errors.entryPrice}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Harga Keluar / Exit (USD){" "}
                {form.status === "Closed" ? "*" : "(Opsional)"}
              </label>
              <input
                type="number"
                step="any"
                disabled={form.status === "Open"}
                value={form.status === "Open" ? "" : form.exitPrice}
                onChange={(e) => handleField("exitPrice", e.target.value)}
                placeholder={
                  form.status === "Open" ? "Posisi masih buka" : "0.00"
                }
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700/90 text-sm text-white font-mono focus:outline-none focus:border-[#00E599] disabled:opacity-50"
              />
              {errors.exitPrice && (
                <p className="text-xs text-rose-400 mt-1">{errors.exitPrice}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Kuantitas Koin (Qty) *
              </label>
              <input
                type="number"
                step="any"
                value={form.quantity}
                onChange={(e) => handleField("quantity", e.target.value)}
                placeholder="0.00000000"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700/90 text-sm text-white font-mono focus:outline-none focus:border-[#00E599]"
              />
              {errors.quantity && (
                <p className="text-xs text-rose-400 mt-1">{errors.quantity}</p>
              )}
            </div>
          </div>

          {/* Row 3: Leverage, Margin, Order Value */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Leverage (x)
              </label>
              <input
                type="number"
                min="1"
                max="150"
                disabled={form.tradeType === "Spot"}
                value={form.tradeType === "Spot" ? "1" : form.leverage}
                onChange={(e) => handleField("leverage", e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700/90 text-sm text-white font-mono focus:outline-none focus:border-[#00E599] disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Margin / Modal Sendiri (USD)
              </label>
              <input
                type="number"
                step="any"
                value={form.margin}
                onChange={(e) => handleField("margin", e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700/90 text-sm text-white font-mono focus:outline-none focus:border-[#00E599]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Order Value / Ukuran Posisi (USD)
              </label>
              <input
                type="number"
                step="any"
                value={form.orderValue}
                onChange={(e) => handleField("orderValue", e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700/90 text-sm text-white font-mono focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>
          </div>

          {/* Row 4: SL, TP, Status */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Stop Loss (Opsional)
              </label>
              <input
                type="number"
                step="any"
                value={form.stopLoss}
                onChange={(e) => handleField("stopLoss", e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700/90 text-sm text-white font-mono focus:outline-none focus:border-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Take Profit (Opsional)
              </label>
              <input
                type="number"
                step="any"
                value={form.takeProfit}
                onChange={(e) => handleField("takeProfit", e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700/90 text-sm text-white font-mono focus:outline-none focus:border-[#00E599]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Status Posisi
              </label>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#080B12] border border-slate-800">
                {(["Closed", "Open"] as const).map((st) => (
                  <button
                    type="button"
                    key={st}
                    onClick={() => handleField("status", st)}
                    className={`py-1.5 rounded-lg text-xs font-bold transition ${
                      form.status === st
                        ? st === "Closed"
                          ? "bg-[#8B5CF6] text-white"
                          : "bg-amber-500 text-[#080B12]"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {st === "Closed" ? "Closed (Selesai)" : "Open (Aktif)"}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Row 5: Dates & Exchange */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Tanggal Buka *
              </label>
              <input
                type="date"
                value={form.openDate}
                onChange={(e) => handleField("openDate", e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700/90 text-sm text-white focus:outline-none focus:border-[#00E599]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Tanggal Tutup
              </label>
              <input
                type="date"
                disabled={form.status === "Open"}
                value={form.status === "Open" ? "" : form.closeDate}
                onChange={(e) => handleField("closeDate", e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700/90 text-sm text-white focus:outline-none focus:border-[#00E599] disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Exchange / Platform
              </label>
              <select
                value={form.exchange}
                onChange={(e) => handleField("exchange", e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700/90 text-sm text-white focus:outline-none focus:border-[#00E599]"
              >
                <option value="Binance">Binance</option>
                <option value="Bybit">Bybit</option>
                <option value="OKX">OKX</option>
                <option value="Tokocrypto">Tokocrypto</option>
                <option value="Indodax">Indodax</option>
                <option value="Bitget">Bitget</option>
                <option value="Gate.io">Gate.io</option>
                <option value="Lainnya">Lainnya</option>
              </select>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Catatan / Strategi Trading
            </label>
            <textarea
              rows={3}
              value={form.notes}
              onChange={(e) => handleField("notes", e.target.value)}
              placeholder="Tuliskan alasan entry, konfirmasi indikator, atau evaluasi psikologi trading..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700/90 text-sm text-white focus:outline-none focus:border-[#00E599]"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setForm(createEmptyForm(todayStr))}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 transition"
            >
              Reset Form
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#00E599] to-[#10B981] text-[#080B12] font-bold text-sm shadow-lg shadow-[#00E599]/20 hover:opacity-95 transition"
            >
              <Check className="w-4 h-4" />
              <span>
                {editingTrade ? "Simpan Perubahan" : "Simpan ke Jurnal"}
              </span>
            </button>
          </div>
        </form>

        {/* Right Column: Margin vs Order Value & Auto 0.08% Fee Preview */}
        <div className="space-y-5">
          <div className="rounded-2xl bg-[#111827]/90 border border-slate-800/80 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-white">
                  Ukuran Margin vs Order Value
                </h3>
                <p className="text-xs text-slate-400">
                  Perbandingan modal jaminan terhadap nilai posisi
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#3B82F6]/15 text-[#60A5FA] text-xs font-bold font-mono">
                {form.tradeType === "Futures"
                  ? `${Math.max(1, parseFloat(form.leverage) || 1)}x`
                  : "1x Spot"}
              </span>
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-400">Margin (Modal Sendiri)</span>
                <span className="font-mono font-bold text-[#00E599]">
                  {formatUSD(previewCalc.marginUsed)} ({marginRatioPct.toFixed(1)}
                  %)
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[#080B12] overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-gradient-to-r from-[#00E599] to-[#3B82F6] transition-all duration-300"
                  style={{ width: `${marginRatioPct}%` }}
                />
              </div>
              <div className="flex justify-between text-xs pt-1">
                <span className="text-slate-400">Total Order Value</span>
                <span className="font-mono font-bold text-[#A78BFA]">
                  {formatUSD(previewCalc.orderValue)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl bg-[#111827]/90 border border-slate-800/80 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white">
                  Pratinjau PnL & Fee (0.08%)
                </h3>
                <p className="text-xs text-slate-400">
                  Kalkulasi otomatis sebelum disimpan
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#8B5CF6]/15 text-[#A78BFA] text-xs font-bold">
                {form.tradeType}
              </span>
            </div>

            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">Order Value</span>
                <span className="font-mono font-semibold text-white">
                  {formatUSD(previewCalc.orderValue)}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">Margin Digunakan</span>
                <span className="font-mono font-semibold text-white">
                  {formatUSD(previewCalc.marginUsed)}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">Fee Otomatis (0.08% USDT)</span>
                <span className="font-mono text-rose-400">
                  -{formatUSD(previewCalc.fee)}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/60">
                <span className="text-slate-400">
                  {previewCalc.isUnrealized
                    ? "Estimasi Unrealized PnL"
                    : "Net Profit / Loss"}
                </span>
                <span
                  className={`font-mono font-bold text-base ${
                    previewCalc.netPnL >= 0
                      ? "text-[#00E599]"
                      : "text-rose-400"
                  }`}
                >
                  {previewCalc.netPnL >= 0 ? "+" : ""}
                  {formatMoney(previewCalc.netPnL)}
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-slate-400">Estimasi ROI (vs Margin)</span>
                <span
                  className={`font-mono font-bold ${
                    previewCalc.roi >= 0 ? "text-[#00E599]" : "text-rose-400"
                  }`}
                >
                  {previewCalc.roi >= 0 ? "+" : ""}
                  {previewCalc.roi.toFixed(2)}%
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 11. VIEW 3: TRADING HISTORY
// ============================================================================

function TradeHistoryView({
  onEditTrade,
}: {
  onEditTrade: (trade: Trade) => void;
}) {
  const {
    trades,
    updateTrade,
    deleteTrade,
    cryptoMarket,
    formatMoney,
    showToast,
  } = useApp();

  const [search, setSearch] = useState<string>("");
  const [filterPosition, setFilterPosition] = useState<string>("ALL");
  const [filterType, setFilterType] = useState<string>("ALL");
  const [filterOutcome, setFilterOutcome] = useState<string>("ALL");
  const [filterDate, setFilterDate] = useState<string>("");
  const [deleteTarget, setDeleteTarget] = useState<Trade | null>(null);
  const [closingTrade, setClosingTrade] = useState<Trade | null>(null);
  const [quickExitPrice, setQuickExitPrice] = useState<string>("");

  const filteredTrades = useMemo(() => {
    return trades.filter((t) => {
      if (search && !t.pair.toLowerCase().includes(search.toLowerCase())) {
        return false;
      }
      if (filterPosition !== "ALL") {
        if (
          filterPosition === "Long" &&
          t.position !== "Long" &&
          t.position !== "Buy"
        )
          return false;
        if (
          filterPosition === "Short" &&
          t.position !== "Short" &&
          t.position !== "Sell"
        )
          return false;
      }
      if (filterType !== "ALL" && t.tradeType !== filterType) {
        return false;
      }
      if (filterDate && t.openDate !== filterDate) {
        return false;
      }
      if (filterOutcome !== "ALL") {
        const livePrice = cryptoMarket.prices[t.pair]?.price ?? null;
        const { netPnL } = calculateTradePnL(t, livePrice);
        if (filterOutcome === "PROFIT" && netPnL <= 0) return false;
        if (filterOutcome === "LOSS" && netPnL >= 0) return false;
      }
      return true;
    });
  }, [
    trades,
    search,
    filterPosition,
    filterType,
    filterOutcome,
    filterDate,
    cryptoMarket.prices,
  ]);

  const handleExportCSV = () => {
    if (filteredTrades.length === 0) {
      showToast("Tidak ada data transaksi untuk diekspor.", "error");
      return;
    }
    const headers = [
      "Tanggal Buka",
      "Tanggal Tutup",
      "Pair",
      "Tipe",
      "Posisi",
      "Entry Price (USD)",
      "Exit Price (USD)",
      "Quantity",
      "Leverage",
      "Margin (USD)",
      "Order Value (USD)",
      "Fee 0.08% (USD)",
      "Net PnL (USD)",
      "ROI (%)",
      "Status",
      "Exchange",
      "Catatan",
    ];

    const rows = filteredTrades.map((t) => {
      const livePrice = cryptoMarket.prices[t.pair]?.price ?? null;
      const calc = calculateTradePnL(t, livePrice);
      return [
        t.openDate,
        t.closeDate || "-",
        t.pair,
        t.tradeType,
        t.position,
        t.entryPrice,
        t.exitPrice ?? "OPEN",
        t.quantity,
        t.leverage,
        calc.marginUsed.toFixed(2),
        calc.orderValue.toFixed(2),
        calc.fee.toFixed(4),
        calc.netPnL.toFixed(2),
        calc.roi.toFixed(2),
        t.status,
        t.exchange,
        `"${(t.notes || "").replace(/"/g, '""')}"`,
      ].join(",");
    });

    const csvContent =
      "data:text/csv;charset=utf-8," + [headers.join(","), ...rows].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `REKAPCRYPTO_Riwayat_${new Date().toISOString().split("T")[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast("Riwayat trading berhasil diekspor ke CSV!", "success");
  };

  const handleConfirmQuickClose = () => {
    if (!closingTrade) return;
    const exitNum = parseFloat(quickExitPrice);
    if (!exitNum || exitNum <= 0) {
      showToast("Masukkan harga keluar yang valid.", "error");
      return;
    }
    updateTrade(closingTrade.id, {
      status: "Closed",
      exitPrice: exitNum,
      closeDate: new Date().toISOString().split("T")[0],
    });
    setClosingTrade(null);
    setQuickExitPrice("");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Riwayat Trading
          </h1>
          <p className="text-sm text-slate-400 mt-0.5">
            Kelola, filter, tutup posisi aktif, dan ekspor seluruh catatan
            transaksi.
          </p>
        </div>

        <button
          onClick={handleExportCSV}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#111827] hover:bg-slate-800 border border-slate-700 text-xs sm:text-sm font-semibold text-slate-100 transition"
        >
          <Download className="w-4 h-4 text-[#00E599]" />
          <span>Ekspor ke CSV</span>
        </button>
      </div>

      {/* Filters Bar */}
      <div className="rounded-2xl bg-[#111827]/90 border border-slate-800/80 p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari koin (BTCUSDT)..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#080B12] border border-slate-700/80 text-xs sm:text-sm text-white focus:outline-none focus:border-[#00E599]"
          />
        </div>

        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#080B12] border border-slate-700/80 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-[#00E599]"
        >
          <option value="ALL">Semua Tipe (Spot & Futures)</option>
          <option value="Spot">Spot</option>
          <option value="Futures">Futures</option>
        </select>

        <select
          value={filterPosition}
          onChange={(e) => setFilterPosition(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#080B12] border border-slate-700/80 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-[#00E599]"
        >
          <option value="ALL">Semua Arah (Long / Short)</option>
          <option value="Long">Long / Buy</option>
          <option value="Short">Short / Sell</option>
        </select>

        <select
          value={filterOutcome}
          onChange={(e) => setFilterOutcome(e.target.value)}
          className="px-3 py-2 rounded-xl bg-[#080B12] border border-slate-700/80 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-[#00E599]"
        >
          <option value="ALL">Semua Hasil (Profit & Loss)</option>
          <option value="PROFIT">Profit (+)</option>
          <option value="LOSS">Loss (-)</option>
        </select>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-[#080B12] border border-slate-700/80 text-xs sm:text-sm text-slate-200 focus:outline-none focus:border-[#00E599]"
          />
          {filterDate && (
            <button
              onClick={() => setFilterDate("")}
              className="p-2 rounded-xl bg-slate-800 text-slate-300 hover:text-white"
              title="Reset Tanggal"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Transactions Table */}
      <div className="rounded-2xl bg-[#111827]/90 border border-slate-800/80 shadow-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-800 bg-[#0B0F1A] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="py-3.5 px-4">Tanggal</th>
                <th className="py-3.5 px-4">Pair</th>
                <th className="py-3.5 px-4">Posisi</th>
                <th className="py-3.5 px-4">Entry</th>
                <th className="py-3.5 px-4">Exit</th>
                <th className="py-3.5 px-4">Margin / Order</th>
                <th className="py-3.5 px-4">Lev</th>
                <th className="py-3.5 px-4">Fee (0.08%)</th>
                <th className="py-3.5 px-4">Net PnL</th>
                <th className="py-3.5 px-4">ROI</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70 text-xs sm:text-sm">
              {filteredTrades.length === 0 ? (
                <tr>
                  <td
                    colSpan={12}
                    className="py-12 text-center text-slate-400"
                  >
                    Tidak ada transaksi yang sesuai dengan filter saat ini.
                  </td>
                </tr>
              ) : (
                filteredTrades.map((t) => {
                  const livePrice = cryptoMarket.prices[t.pair]?.price ?? null;
                  const calc = calculateTradePnL(t, livePrice);
                  const isProfit = calc.netPnL >= 0;

                  return (
                    <tr
                      key={t.id}
                      className="hover:bg-slate-800/35 transition-colors"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-300">
                        {formatDateID(t.openDate)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-bold text-white">{t.pair}</div>
                        <div className="text-[11px] text-slate-500">
                          {t.tradeType} • Qty {formatQty(t.quantity)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-bold ${
                            t.position === "Long" || t.position === "Buy"
                              ? "bg-[#00E599]/15 text-[#00E599]"
                              : "bg-rose-500/15 text-rose-400"
                          }`}
                        >
                          {t.position}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono text-slate-200">
                        {formatCryptoPrice(t.entryPrice)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono text-slate-200">
                        {t.status === "Closed"
                          ? formatCryptoPrice(t.exitPrice)
                          : livePrice
                          ? `${formatCryptoPrice(livePrice)} (Live)`
                          : "-"}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono">
                        <div className="text-[#00E599] font-semibold">
                          M: {formatUSD(calc.marginUsed)}
                        </div>
                        <div className="text-[11px] text-[#A78BFA]">
                          OV: {formatUSD(calc.orderValue)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono text-slate-400">
                        {t.tradeType === "Futures" ? `${t.leverage}x` : "1x"}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono text-slate-400">
                        {formatUSD(calc.fee)}
                      </td>
                      <td
                        className={`py-3.5 px-4 whitespace-nowrap font-mono font-bold ${
                          isProfit ? "text-[#00E599]" : "text-rose-400"
                        }`}
                      >
                        {isProfit ? "+" : ""}
                        {formatMoney(calc.netPnL)}
                      </td>
                      <td
                        className={`py-3.5 px-4 whitespace-nowrap font-mono font-semibold ${
                          isProfit ? "text-[#00E599]" : "text-rose-400"
                        }`}
                      >
                        {calc.roi >= 0 ? "+" : ""}
                        {calc.roi.toFixed(2)}%
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                            t.status === "Closed"
                              ? "bg-slate-800 text-slate-300"
                              : "bg-amber-500/15 text-amber-400 border border-amber-500/30"
                          }`}
                        >
                          {t.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {t.status === "Open" && (
                            <button
                              onClick={() => {
                                setClosingTrade(t);
                                setQuickExitPrice(
                                  livePrice ? String(livePrice) : ""
                                );
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#00E599]/15 hover:bg-[#00E599]/25 text-[#00E599] text-xs font-semibold transition"
                            >
                              Tutup
                            </button>
                          )}
                          <button
                            onClick={() => onEditTrade(t)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                            title="Edit Transaksi"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setDeleteTarget(t)}
                            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-300 hover:text-rose-400 transition"
                            title="Hapus Transaksi"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ConfirmModal
        isOpen={Boolean(deleteTarget)}
        title="Hapus Catatan Transaksi?"
        message={`Apakah Anda yakin ingin menghapus transaksi ${
          deleteTarget?.pair || ""
        }? Tindakan ini tidak dapat dibatalkan.`}
        onConfirm={() => {
          if (deleteTarget) deleteTrade(deleteTarget.id);
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />

      {closingTrade && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#111827] border border-slate-800 p-6 shadow-2xl space-y-4">
            <h3 className="text-base font-bold text-white">
              Tutup Posisi {closingTrade.pair} ({closingTrade.position})
            </h3>
            <p className="text-xs text-slate-400">
              Harga masuk: {formatCryptoPrice(closingTrade.entryPrice)} • Qty:{" "}
              {formatQty(closingTrade.quantity)}
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Harga Keluar / Exit Price (USD)
              </label>
              <input
                type="number"
                step="any"
                value={quickExitPrice}
                onChange={(e) => setQuickExitPrice(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700 text-sm text-white font-mono focus:outline-none focus:border-[#00E599]"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                onClick={() => setClosingTrade(null)}
                className="px-4 py-2 rounded-xl bg-slate-800 text-xs font-semibold text-slate-300"
              >
                Batal
              </button>
              <button
                onClick={handleConfirmQuickClose}
                className="px-4 py-2 rounded-xl bg-[#00E599] text-[#080B12] text-xs font-bold"
              >
                Konfirmasi Tutup Posisi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 12. VIEW 4: PORTFOLIO & LIVE CRYPTO WATCHLIST
// ============================================================================

function PortfolioView() {
  const {
    trades,
    netCapitalUSD,
    cryptoMarket,
    settings,
    updateSettings,
    formatMoney,
    formatSecondaryMoney,
  } = useApp();

  const [newCoinInput, setNewCoinInput] = useState<string>("");

  const portfolioSummary = useMemo(() => {
    const openTrades = trades.filter((t) => t.status === "Open");
    const closedTrades = trades.filter((t) => t.status === "Closed");

    let realizedPnL = 0;
    closedTrades.forEach((t) => {
      realizedPnL += calculateTradePnL(t).netPnL;
    });

    let lockedMargin = 0;
    let totalOpenOrderValue = 0;
    let unrealizedPnL = 0;
    const coinExposure: Record<string, number> = {};

    openTrades.forEach((t) => {
      const livePrice = cryptoMarket.prices[t.pair]?.price ?? null;
      const calc = calculateTradePnL(t, livePrice);
      lockedMargin += calc.marginUsed;
      totalOpenOrderValue += calc.orderValue;
      unrealizedPnL += calc.netPnL;
      const base = extractBaseSymbol(t.pair);
      coinExposure[base] = (coinExposure[base] || 0) + calc.marginUsed;
    });

    const totalEquity = netCapitalUSD + realizedPnL + unrealizedPnL;
    const availableBalance = Math.max(
      0,
      netCapitalUSD + realizedPnL - lockedMargin
    );

    const allocationData = [
      { name: "Saldo Tersedia", value: Number(availableBalance.toFixed(2)) },
      ...Object.entries(coinExposure).map(([coin, val]) => ({
        name: coin,
        value: Number(val.toFixed(2)),
      })),
    ].filter((d) => d.value > 0);

    return {
      openTrades,
      lockedMargin,
      totalOpenOrderValue,
      unrealizedPnL,
      totalEquity,
      availableBalance,
      allocationData,
    };
  }, [trades, netCapitalUSD, cryptoMarket.prices]);

  const handleAddWatchlist = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCoinInput.toUpperCase().trim();
    if (!clean) return;
    const formatted = clean.endsWith("USDT") ? clean : `${clean}USDT`;
    if (!settings.watchlist.includes(formatted)) {
      updateSettings({ watchlist: [...settings.watchlist, formatted] });
    }
    setNewCoinInput("");
  };

  const handleRemoveWatchlist = (pair: string) => {
    updateSettings({
      watchlist: settings.watchlist.filter((p) => p !== pair),
    });
  };

  const PIE_COLORS = ["#00E599", "#3B82F6", "#8B5CF6", "#F59E0B", "#EC4899"];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">
          Alokasi Portofolio & Pasar Kripto
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Pantau eksposur posisi aktif, saldo tersedia, serta harga kripto live per detik.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard
          title="Total Ekuitas Portofolio"
          primaryValue={formatMoney(portfolioSummary.totalEquity)}
          secondaryValue={formatSecondaryMoney(portfolioSummary.totalEquity)}
          icon={PieChartIcon}
          accent="emerald"
        />
        <StatCard
          title="Margin Terkunci (Open)"
          primaryValue={formatMoney(portfolioSummary.lockedMargin)}
          secondaryValue={`Order Value Aktif: ${formatUSD(
            portfolioSummary.totalOpenOrderValue
          )}`}
          badgeText={`${portfolioSummary.openTrades.length} Posisi Aktif`}
          icon={Layers}
          accent="purple"
        />
        <StatCard
          title="Saldo Bebas Tersedia"
          primaryValue={formatMoney(portfolioSummary.availableBalance)}
          secondaryValue={formatSecondaryMoney(portfolioSummary.availableBalance)}
          icon={Wallet}
          accent="blue"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="rounded-2xl bg-[#111827]/90 border border-slate-800/80 p-5 shadow-xl">
          <h2 className="text-base font-bold text-white mb-1">
            Distribusi Dana & Margin
          </h2>
          <p className="text-xs text-slate-400 mb-4">
            Proporsi saldo bebas vs margin posisi terbuka
          </p>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={portfolioSummary.allocationData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={85}
                  paddingAngle={4}
                >
                  {portfolioSummary.allocationData.map((_, idx) => (
                    <Cell
                      key={idx}
                      fill={PIE_COLORS[idx % PIE_COLORS.length]}
                    />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B0F1A",
                    borderColor: "#334155",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                  formatter={(val: any) => formatMoney(Number(val))}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="space-y-2 mt-2">
            {portfolioSummary.allocationData.map((item, idx) => (
              <div
                key={item.name}
                className="flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full"
                    style={{
                      backgroundColor: PIE_COLORS[idx % PIE_COLORS.length],
                    }}
                  />
                  <span className="text-slate-300 font-medium">{item.name}</span>
                </div>
                <span className="font-mono text-white font-semibold">
                  {formatMoney(item.value)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-2 rounded-2xl bg-[#111827]/90 border border-slate-800/80 p-5 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-white">
                Watchlist Pasar Kripto Real-Time (1s)
              </h2>
              <p className="text-xs text-slate-400">
                Sumber: {cryptoMarket.source} • Pembaruan:{" "}
                {cryptoMarket.lastUpdated
                  ? formatTimeID(cryptoMarket.lastUpdated)
                  : "-"}
              </p>
            </div>

            <form onSubmit={handleAddWatchlist} className="flex gap-2">
              <input
                type="text"
                value={newCoinInput}
                onChange={(e) => setNewCoinInput(e.target.value)}
                placeholder="Tambah koin (mis. ADA)"
                className="px-3 py-1.5 rounded-xl bg-[#080B12] border border-slate-700 text-xs text-white focus:outline-none focus:border-[#00E599]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl bg-[#00E599] text-[#080B12] text-xs font-bold"
              >
                Tambah
              </button>
            </form>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {settings.watchlist.map((pair) => {
              const info = cryptoMarket.prices[pair];
              const isUp = (info?.change24h ?? 0) >= 0;

              return (
                <div
                  key={pair}
                  className="p-4 rounded-xl bg-[#080B12] border border-slate-800/90 flex items-start justify-between"
                >
                  <div>
                    <span className="text-xs font-bold text-slate-400">
                      {pair}
                    </span>
                    <p
                      className={`text-base font-bold font-mono mt-1 transition-colors duration-200 ${
                        info?.direction === "up"
                          ? "text-[#00E599]"
                          : info?.direction === "down"
                          ? "text-rose-400"
                          : "text-white"
                      }`}
                    >
                      {info ? formatCryptoPrice(info.price) : "Memuat..."}
                    </p>
                    {info && (
                      <span
                        className={`inline-block text-xs font-mono font-semibold mt-1 ${
                          isUp ? "text-[#00E599]" : "text-rose-400"
                        }`}
                      >
                        {isUp ? "+" : ""}
                        {info.change24h.toFixed(2)}% (24j)
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => handleRemoveWatchlist(pair)}
                    className="text-slate-500 hover:text-rose-400 p-1"
                    title="Hapus dari Watchlist"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 13. VIEW 5: ANALYTICS
// ============================================================================

function AnalyticsView() {
  const { trades, netCapitalUSD, formatMoney } = useApp();

  const stats = useMemo(() => {
    const closed = trades
      .filter((t) => t.status === "Closed")
      .sort(
        (a, b) =>
          new Date(a.closeDate || a.openDate).getTime() -
          new Date(b.closeDate || b.openDate).getTime()
      );

    let totalPnL = 0;
    let grossWin = 0;
    let grossLoss = 0;
    let wins = 0;
    let losses = 0;
    let rrSum = 0;
    let rrCount = 0;

    let longPnL = 0;
    let shortPnL = 0;
    let spotPnL = 0;
    let futuresPnL = 0;

    const coinMap: Record<string, number> = {};
    const dailyMap: Record<string, number> = {};

    let peakEquity = netCapitalUSD;
    let currentEquity = netCapitalUSD;
    let maxDrawdownPct = 0;

    closed.forEach((t) => {
      const { netPnL } = calculateTradePnL(t);
      totalPnL += netPnL;
      currentEquity += netPnL;

      if (currentEquity > peakEquity) peakEquity = currentEquity;
      const dd =
        peakEquity > 0 ? ((peakEquity - currentEquity) / peakEquity) * 100 : 0;
      if (dd > maxDrawdownPct) maxDrawdownPct = dd;

      if (netPnL > 0) {
        wins++;
        grossWin += netPnL;
      } else if (netPnL < 0) {
        losses++;
        grossLoss += Math.abs(netPnL);
      }

      if (t.stopLoss && t.takeProfit && t.entryPrice) {
        const risk = Math.abs(t.entryPrice - t.stopLoss);
        const reward = Math.abs(t.takeProfit - t.entryPrice);
        if (risk > 0) {
          rrSum += reward / risk;
          rrCount++;
        }
      }

      if (t.position === "Long" || t.position === "Buy") longPnL += netPnL;
      else shortPnL += netPnL;

      if (t.tradeType === "Spot") spotPnL += netPnL;
      else futuresPnL += netPnL;

      coinMap[t.pair] = (coinMap[t.pair] || 0) + netPnL;

      const dKey = t.closeDate || t.openDate;
      dailyMap[dKey] = (dailyMap[dKey] || 0) + netPnL;
    });

    const totalClosed = closed.length;
    const winRate = totalClosed > 0 ? (wins / totalClosed) * 100 : 0;
    const lossRate = totalClosed > 0 ? (losses / totalClosed) * 100 : 0;
    const profitFactor =
      grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? 99.9 : 0;
    const avgRR = rrCount > 0 ? rrSum / rrCount : 0;

    const coinEntries = Object.entries(coinMap).sort((a, b) => b[1] - a[1]);
    const bestCoin = coinEntries[0] || ["-", 0];
    const worstCoin = coinEntries[coinEntries.length - 1] || ["-", 0];

    const dailyChart = Object.entries(dailyMap)
      .slice(-14)
      .map(([date, pnl]) => ({
        date: formatDateID(date),
        pnl: Number(pnl.toFixed(2)),
      }));

    return {
      totalPnL,
      winRate,
      lossRate,
      avgRR,
      bestCoin,
      worstCoin,
      longPnL,
      shortPnL,
      spotPnL,
      futuresPnL,
      maxDrawdownPct,
      profitFactor,
      dailyChart,
    };
  }, [trades, netCapitalUSD]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">
          Analitik Performa Trading
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Evaluasi mendalam rasio kemenangan, profit factor, drawdown, dan
          performa per strategi.
        </p>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-[#111827]/90 border border-slate-800">
          <p className="text-xs text-slate-400">Total Net Profit/Loss</p>
          <p
            className={`text-xl font-bold font-mono mt-1 ${
              stats.totalPnL >= 0 ? "text-[#00E599]" : "text-rose-400"
            }`}
          >
            {stats.totalPnL >= 0 ? "+" : ""}
            {formatMoney(stats.totalPnL)}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#111827]/90 border border-slate-800">
          <p className="text-xs text-slate-400">Win Rate / Loss Rate</p>
          <p className="text-xl font-bold text-white font-mono mt-1">
            <span className="text-[#00E599]">{stats.winRate.toFixed(1)}%</span>{" "}
            / <span className="text-rose-400">{stats.lossRate.toFixed(1)}%</span>
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#111827]/90 border border-slate-800">
          <p className="text-xs text-slate-400">Profit Factor</p>
          <p className="text-xl font-bold text-[#60A5FA] font-mono mt-1">
            {stats.profitFactor.toFixed(2)}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#111827]/90 border border-slate-800">
          <p className="text-xs text-slate-400">Maximum Drawdown</p>
          <p className="text-xl font-bold text-rose-400 font-mono mt-1">
            -{stats.maxDrawdownPct.toFixed(2)}%
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#111827]/90 border border-slate-800">
          <p className="text-xs text-slate-400">Rata-rata Risk/Reward</p>
          <p className="text-lg font-bold text-white font-mono mt-1">
            1 : {stats.avgRR.toFixed(2)}
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#111827]/90 border border-slate-800">
          <p className="text-xs text-slate-400">Koin Performa Terbaik</p>
          <p className="text-base font-bold text-[#00E599] font-mono mt-1">
            {stats.bestCoin[0]} (+{formatMoney(Number(stats.bestCoin[1]))})
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#111827]/90 border border-slate-800">
          <p className="text-xs text-slate-400">Koin Performa Terburuk</p>
          <p className="text-base font-bold text-rose-400 font-mono mt-1">
            {stats.worstCoin[0]} ({formatMoney(Number(stats.worstCoin[1]))})
          </p>
        </div>

        <div className="p-4 rounded-2xl bg-[#111827]/90 border border-slate-800">
          <p className="text-xs text-slate-400">Long vs Short (USD)</p>
          <p className="text-xs font-mono font-bold mt-1.5 text-slate-200">
            L:{" "}
            <span className="text-[#00E599]">{formatUSD(stats.longPnL)}</span>{" "}
            | S:{" "}
            <span className="text-[#8B5CF6]">{formatUSD(stats.shortPnL)}</span>
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-2xl bg-[#111827]/90 border border-slate-800 p-5 shadow-xl">
          <h3 className="text-base font-bold text-white mb-1">
            Performa Harian (USD)
          </h3>
          <p className="text-xs text-slate-400 mb-4">
            Net PnL berdasarkan tanggal penutupan posisi
          </p>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.dailyChart}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="#1E293B"
                  vertical={false}
                />
                <XAxis
                  dataKey="date"
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
                <ReferenceLine y={0} stroke="#475569" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0B0F1A",
                    borderColor: "#334155",
                    borderRadius: "12px",
                    fontSize: "12px",
                  }}
                  formatter={(val: any) => formatUSD(Number(val))}
                />
                <Bar dataKey="pnl" radius={[6, 6, 0, 0]}>
                  {stats.dailyChart.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={entry.pnl >= 0 ? "#00E599" : "#F43F5E"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-[#111827]/90 border border-slate-800 p-5 shadow-xl space-y-5">
          <div>
            <h3 className="text-base font-bold text-white mb-1">
              Perbandingan Kategori Trading
            </h3>
            <p className="text-xs text-slate-400">
              Evaluasi akumulasi profit berdasarkan arah posisi dan instrumen
            </p>
          </div>

          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#080B12] border border-slate-800 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400">Posisi Long / Buy</p>
                <p className="text-base font-bold text-white mt-0.5">
                  {formatMoney(stats.longPnL)}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-[#00E599]/15 text-[#00E599] text-xs font-bold">
                LONG
              </span>
            </div>

            <div className="p-4 rounded-xl bg-[#080B12] border border-slate-800 flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-400">Posisi Short / Sell</p>
                <p className="text-base font-bold text-white mt-0.5">
                  {formatMoney(stats.shortPnL)}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-400 text-xs font-bold">
                SHORT
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-4 rounded-xl bg-[#080B12] border border-slate-800">
                <p className="text-xs text-slate-400">Pasar Spot</p>
                <p className="text-base font-bold text-[#60A5FA] font-mono mt-1">
                  {formatMoney(stats.spotPnL)}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#080B12] border border-slate-800">
                <p className="text-xs text-slate-400">Pasar Futures</p>
                <p className="text-base font-bold text-[#A78BFA] font-mono mt-1">
                  {formatMoney(stats.futuresPnL)}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 14. VIEW 6: CAPITAL MANAGEMENT
// ============================================================================

function CapitalManagementView() {
  const {
    capitalLogs,
    initialCapitalUSD,
    totalDepositsUSD,
    totalWithdrawalsUSD,
    netCapitalUSD,
    addCapitalLog,
    deleteCapitalLog,
    updateInitialCapital,
    exchangeRate,
    formatMoney,
    showToast,
  } = useApp();

  const [initInput, setInitInput] = useState<string>(String(initialCapitalUSD));
  const [flowType, setFlowType] = useState<"deposit" | "withdrawal">("deposit");
  const [flowAmount, setFlowAmount] = useState<string>("");
  const [flowDate, setFlowDate] = useState<string>("");
  const [flowNote, setFlowNote] = useState<string>("");

  useEffect(() => {
    setInitInput(String(initialCapitalUSD));
  }, [initialCapitalUSD]);

  useEffect(() => {
    setFlowDate(new Date().toISOString().split("T")[0]);
  }, []);

  const handleSaveInitial = (e: React.FormEvent) => {
    e.preventDefault();
    const val = parseFloat(initInput);
    if (isNaN(val) || val < 0) {
      showToast("Masukkan nominal modal awal yang valid.", "error");
      return;
    }
    updateInitialCapital(val);
  };

  const handleAddFlow = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(flowAmount);
    if (!amt || amt <= 0) {
      showToast("Nominal transaksi harus lebih dari $0.", "error");
      return;
    }
    addCapitalLog({
      type: flowType,
      amountUSD: amt,
      date: flowDate || new Date().toISOString().split("T")[0],
      note:
        flowNote.trim() ||
        (flowType === "deposit" ? "Deposit Tambahan" : "Penarikan Dana"),
    });
    setFlowAmount("");
    setFlowNote("");
  };

  const rate = exchangeRate.rate;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">
          Manajemen Modal & Arus Kas
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Atur modal awal dalam USD dengan konversi otomatis ke Rupiah
          berdasarkan kurs live.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard
          title="Modal Awal"
          primaryValue={formatMoney(initialCapitalUSD)}
          secondaryValue={
            rate ? formatIDR(initialCapitalUSD * rate) : "Menunggu kurs..."
          }
          icon={Wallet}
          accent="blue"
        />
        <StatCard
          title="Total Deposit"
          primaryValue={`+${formatMoney(totalDepositsUSD)}`}
          secondaryValue={rate ? formatIDR(totalDepositsUSD * rate) : undefined}
          icon={ArrowUpRight}
          accent="emerald"
        />
        <StatCard
          title="Total Penarikan"
          primaryValue={`-${formatMoney(totalWithdrawalsUSD)}`}
          secondaryValue={
            rate ? formatIDR(totalWithdrawalsUSD * rate) : undefined
          }
          icon={ArrowDownRight}
          accent="rose"
        />
        <StatCard
          title="Modal Bersih Tersedia"
          primaryValue={formatMoney(netCapitalUSD)}
          secondaryValue={rate ? formatIDR(netCapitalUSD * rate) : undefined}
          icon={Coins}
          accent="purple"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleSaveInitial}
          className="rounded-2xl bg-[#111827]/90 border border-slate-800 p-6 shadow-xl space-y-4"
        >
          <h2 className="text-base font-bold text-white">
            Pengaturan Modal Awal (USD)
          </h2>
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Nominal Modal Awal (USD)
            </label>
            <input
              type="number"
              step="any"
              value={initInput}
              onChange={(e) => setInitInput(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700 text-sm text-white font-mono focus:outline-none focus:border-[#00E599]"
            />
            <p className="text-xs text-slate-400 mt-2 font-mono">
              Ekuivalen Rupiah (Kurs Live):{" "}
              <span className="text-[#00E599] font-bold">
                {rate
                  ? formatIDR((parseFloat(initInput) || 0) * rate)
                  : "Kurs belum tersedia"}
              </span>
            </p>
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#3B82F6] hover:bg-blue-500 text-white text-xs font-bold transition"
          >
            Simpan Modal Awal
          </button>
        </form>

        <form
          onSubmit={handleAddFlow}
          className="rounded-2xl bg-[#111827]/90 border border-slate-800 p-6 shadow-xl space-y-4"
        >
          <h2 className="text-base font-bold text-white">
            Catat Deposit / Penarikan Dana
          </h2>
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#080B12] border border-slate-800">
            <button
              type="button"
              onClick={() => setFlowType("deposit")}
              className={`py-2 rounded-lg text-xs font-bold transition ${
                flowType === "deposit"
                  ? "bg-[#00E599] text-[#080B12]"
                  : "text-slate-400"
              }`}
            >
              + Deposit Modal
            </button>
            <button
              type="button"
              onClick={() => setFlowType("withdrawal")}
              className={`py-2 rounded-lg text-xs font-bold transition ${
                flowType === "withdrawal"
                  ? "bg-rose-500 text-white"
                  : "text-slate-400"
              }`}
            >
              - Penarikan (Withdraw)
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Jumlah (USD)
              </label>
              <input
                type="number"
                step="any"
                value={flowAmount}
                onChange={(e) => setFlowAmount(e.target.value)}
                placeholder="0.00"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700 text-sm text-white font-mono focus:outline-none focus:border-[#00E599]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Tanggal
              </label>
              <input
                type="date"
                value={flowDate}
                onChange={(e) => setFlowDate(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700 text-sm text-white focus:outline-none focus:border-[#00E599]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Keterangan
            </label>
            <input
              type="text"
              value={flowNote}
              onChange={(e) => setFlowNote(e.target.value)}
              placeholder="Contoh: Top up saldo Binance / WD Profit"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700 text-sm text-white focus:outline-none focus:border-[#00E599]"
            />
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#00E599] to-[#10B981] text-[#080B12] text-xs font-bold transition"
          >
            Simpan Riwayat Modal
          </button>
        </form>
      </div>

      <div className="rounded-2xl bg-[#111827]/90 border border-slate-800 overflow-hidden shadow-xl">
        <div className="p-4 border-b border-slate-800">
          <h3 className="text-sm font-bold text-white">Riwayat Arus Modal</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead>
              <tr className="bg-[#0B0F1A] text-slate-400 border-b border-slate-800">
                <th className="py-3 px-4">Tanggal</th>
                <th className="py-3 px-4">Jenis</th>
                <th className="py-3 px-4">Nominal (USD)</th>
                <th className="py-3 px-4">Ekuivalen (IDR)</th>
                <th className="py-3 px-4">Keterangan</th>
                <th className="py-3 px-4 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {capitalLogs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-800/30">
                  <td className="py-3 px-4 text-slate-300">
                    {formatDateID(log.date)}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded text-xs font-bold ${
                        log.type === "withdrawal"
                          ? "bg-rose-500/15 text-rose-400"
                          : "bg-[#00E599]/15 text-[#00E599]"
                      }`}
                    >
                      {log.type === "initial"
                        ? "Modal Awal"
                        : log.type === "deposit"
                        ? "Deposit"
                        : "Penarikan"}
                    </span>
                  </td>
                  <td className="py-3 px-4 font-mono font-semibold text-white">
                    {log.type === "withdrawal" ? "-" : "+"}
                    {formatUSD(log.amountUSD)}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-400">
                    {rate ? formatIDR(log.amountUSD * rate) : "-"}
                  </td>
                  <td className="py-3 px-4 text-slate-300">{log.note}</td>
                  <td className="py-3 px-4 text-right">
                    {log.type !== "initial" && (
                      <button
                        onClick={() => deleteCapitalLog(log.id)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 15. VIEW 7: SETTINGS
// ============================================================================

function SettingsView() {
  const { settings, updateSettings, resetAllData } = useApp();
  const [confirmReset, setConfirmReset] = useState<boolean>(false);

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-white tracking-tight">
          Pengaturan Terminal
        </h1>
        <p className="text-sm text-slate-400 mt-0.5">
          Sesuaikan mata uang utama, exchange default, dan preferensi tampilan.
        </p>
      </div>

      <div className="rounded-2xl bg-[#111827]/90 border border-slate-800 p-6 shadow-xl space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Mata Uang Tampilan Utama
            </label>
            <select
              value={settings.defaultCurrency}
              onChange={(e) =>
                updateSettings({
                  defaultCurrency: e.target.value as Currency,
                })
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700 text-sm text-white"
            >
              <option value="USD">US Dollar (USD - $)</option>
              <option value="IDR">Rupiah Indonesia (IDR - Rp)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Exchange Utama Default
            </label>
            <select
              value={settings.preferredExchange}
              onChange={(e) =>
                updateSettings({ preferredExchange: e.target.value })
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#080B12] border border-slate-700 text-sm text-white"
            >
              <option value="Binance">Binance</option>
              <option value="Bybit">Bybit</option>
              <option value="OKX">OKX</option>
              <option value="Tokocrypto">Tokocrypto</option>
              <option value="Indodax">Indodax</option>
            </select>
          </div>
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-800">
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-sm font-medium text-white">
                Tampilkan Konversi Mata Uang Sekunder
              </p>
              <p className="text-xs text-slate-400">
                Menampilkan nilai ekuivalen IDR di bawah angka USD (atau
                sebaliknya)
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.showSecondaryCurrency}
              onChange={(e) =>
                updateSettings({ showSecondaryCurrency: e.target.checked })
              }
              className="w-4 h-4 accent-[#00E599]"
            />
          </label>

          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-sm font-medium text-white">
                Format Angka Ringkas (Compact)
              </p>
              <p className="text-xs text-slate-400">
                Menyingkat angka miliaran/jutaan pada kartu ringkasan
              </p>
            </div>
            <input
              type="checkbox"
              checked={settings.compactNumbers}
              onChange={(e) =>
                updateSettings({ compactNumbers: e.target.checked })
              }
              className="w-4 h-4 accent-[#00E599]"
            />
          </label>
        </div>

        <div className="pt-4 border-t border-slate-800 flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-rose-400">
              Reset Data Aplikasi
            </p>
            <p className="text-xs text-slate-400">
              Kembalikan jurnal trading & modal ke data contoh awal
            </p>
          </div>
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="px-4 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-xs font-bold text-rose-400 transition"
          >
            Reset Semua Data
          </button>
        </div>
      </div>

      <ConfirmModal
        isOpen={confirmReset}
        title="Reset Seluruh Data REKAPCRYPTO?"
        message="Semua transaksi yang Anda masukkan akan dihapus dan diganti dengan data contoh bawaan."
        confirmLabel="Ya, Reset Data"
        onConfirm={() => {
          resetAllData();
          setConfirmReset(false);
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}

// ============================================================================
// 16. MAIN APPLICATION SHELL
// ============================================================================

function RekapCryptoTerminal() {
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);
  const [editingTrade, setEditingTrade] = useState<Trade | null>(null);

  const handleEditTrade = (trade: Trade) => {
    setEditingTrade(trade);
    setActiveTab("journal");
  };

  return (
    <div className="min-h-screen bg-[#080B12] text-slate-100 flex font-sans antialiased selection:bg-[#00E599]/30 selection:text-[#00E599]">
      <Sidebar
        activeTab={activeTab}
        setActiveTab={(tab) => {
          if (tab !== "journal") setEditingTrade(null);
          setActiveTab(tab);
        }}
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        setMobileOpen={setMobileMenuOpen}
      />

      <div className="flex-1 flex flex-col min-w-0">
        <TopMarketBar onOpenMobileMenu={() => setMobileMenuOpen(true)} />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {activeTab === "dashboard" && (
            <DashboardView onNavigate={(tab) => setActiveTab(tab)} />
          )}
          {activeTab === "journal" && (
            <TradingJournalView
              editingTrade={editingTrade}
              onClearEdit={() => setEditingTrade(null)}
              onSuccessNavigate={() => setActiveTab("history")}
            />
          )}
          {activeTab === "history" && (
            <TradeHistoryView onEditTrade={handleEditTrade} />
          )}
          {activeTab === "portfolio" && <PortfolioView />}
          {activeTab === "analytics" && <AnalyticsView />}
          {activeTab === "capital" && <CapitalManagementView />}
          {activeTab === "settings" && <SettingsView />}
        </main>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <AppProvider>
      <RekapCryptoTerminal />
    </AppProvider>
  );
}