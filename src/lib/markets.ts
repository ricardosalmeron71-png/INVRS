import type { Source } from "./types";

export interface MarketDef {
  slug: string;
  name: string;
  short: string;
  description: string;
  source: Source;
  /** Static symbol list (Yahoo). Crypto is loaded dynamically by volume. */
  symbols: string[];
  /** Optional friendly names for symbols whose Yahoo name is cryptic. */
  labels?: Record<string, string>;
}

export const MARKETS: MarketDef[] = [
  {
    slug: "cripto",
    name: "Criptomonedas",
    short: "Cripto",
    description: "Top criptomonedas por volumen, en tiempo real (Binance, pares contra USDT).",
    source: "crypto",
    symbols: [],
  },
  {
    slug: "eeuu",
    name: "Acciones EE. UU.",
    short: "EE. UU.",
    description: "Principales acciones de NYSE y NASDAQ.",
    source: "yahoo",
    symbols: [
      "AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA", "BRK-B", "AVGO", "JPM",
      "V", "MA", "LLY", "UNH", "XOM", "WMT", "JNJ", "PG", "HD", "COST",
      "NFLX", "AMD", "ORCL", "CRM", "ADBE", "KO", "PEP", "BAC", "DIS", "INTC",
      "PLTR", "UBER", "COIN", "MSTR", "NKE", "MCD", "BA", "PYPL", "SHOP", "ABNB",
    ],
  },
  {
    slug: "mexico",
    name: "Bolsa Mexicana (BMV)",
    short: "México",
    description: "Emisoras líderes de la Bolsa Mexicana de Valores. Precios en MXN.",
    source: "yahoo",
    symbols: [
      "WALMEX.MX", "AMXB.MX", "FEMSAUBD.MX", "GFNORTEO.MX", "GMEXICOB.MX", "CEMEXCPO.MX",
      "BIMBOA.MX", "KOFUBL.MX", "AC.MX", "GAPB.MX", "ASURB.MX", "OMAB.MX",
      "TLEVISACPO.MX", "PE&OLES.MX", "ORBIA.MX", "GRUMAB.MX", "ALSEA.MX", "LIVEPOLC-1.MX",
      "BBAJIOO.MX", "KIMBERA.MX", "VESTA.MX", "GCARSOA1.MX", "Q.MX", "CHDRAUIB.MX",
    ],
  },
  {
    slug: "europa",
    name: "Acciones Europa",
    short: "Europa",
    description: "Grandes empresas europeas (Alemania, Francia, España, Países Bajos, Reino Unido, Suiza).",
    source: "yahoo",
    symbols: [
      "ASML.AS", "SAP.DE", "MC.PA", "NESN.SW", "NOVO-B.CO", "RO.SW", "NOVN.SW", "SIE.DE", "TTE.PA",
      "OR.PA", "AIR.PA", "ALV.DE", "SAN.MC", "BBVA.MC", "ITX.MC", "IBE.MC", "TEF.MC",
      "AZN.L", "SHEL.L", "HSBA.L", "ULVR.L", "BP.L", "RMS.PA", "VOW3.DE", "BMW.DE",
    ],
  },
  {
    slug: "asia",
    name: "Acciones Asia",
    short: "Asia",
    description: "Japón, China/Hong Kong, Taiwán, Corea e India.",
    source: "yahoo",
    symbols: [
      "7203.T", "6758.T", "9984.T", "6861.T", "8306.T", "0700.HK", "9988.HK", "3690.HK",
      "1810.HK", "1211.HK", "2330.TW", "2317.TW", "005930.KS", "000660.KS",
      "RELIANCE.NS", "TCS.NS", "INFY.NS", "HDFCBANK.NS",
    ],
  },
  {
    slug: "latam",
    name: "Acciones Latinoamérica",
    short: "LatAm",
    description: "Brasil (B3) y ADRs latinoamericanos en EE. UU.",
    source: "yahoo",
    symbols: [
      "PETR4.SA", "VALE3.SA", "ITUB4.SA", "BBDC4.SA", "ABEV3.SA", "WEGE3.SA", "B3SA3.SA",
      "MELI", "NU", "YPF", "GGAL", "BMA", "EC", "CIB", "SQM", "BAP", "PAM", "GLOB",
    ],
  },
  {
    slug: "etfs",
    name: "ETFs",
    short: "ETFs",
    description: "Fondos cotizados: índices, sectores, bonos, oro y bitcoin.",
    source: "yahoo",
    symbols: [
      "SPY", "VOO", "QQQ", "VTI", "IWM", "DIA", "VT", "VXUS", "EEM", "EFA", "EWW",
      "XLK", "XLF", "XLE", "XLV", "SMH", "ARKK", "SCHD", "VNQ", "TLT", "HYG",
      "GLD", "SLV", "IBIT", "ETHA",
    ],
  },
  {
    slug: "indices",
    name: "Índices",
    short: "Índices",
    description: "Índices bursátiles globales (solo análisis, no se pueden comprar directamente; usa un ETF).",
    source: "yahoo",
    symbols: [
      "^GSPC", "^DJI", "^IXIC", "^RUT", "^VIX", "^MXX", "^BVSP", "^MERV", "^GSPTSE",
      "^STOXX50E", "^GDAXI", "^FTSE", "^FCHI", "^IBEX", "^N225", "^HSI", "000001.SS",
      "^KS11", "^NSEI", "^AXJO",
    ],
    labels: {
      "^GSPC": "S&P 500", "^DJI": "Dow Jones", "^IXIC": "Nasdaq Composite", "^RUT": "Russell 2000",
      "^VIX": "VIX (volatilidad)", "^MXX": "IPC México", "^BVSP": "Bovespa Brasil",
      "^MERV": "Merval Argentina", "^GSPTSE": "S&P/TSX Canadá", "^STOXX50E": "Euro Stoxx 50",
      "^GDAXI": "DAX Alemania", "^FTSE": "FTSE 100 Reino Unido", "^FCHI": "CAC 40 Francia",
      "^IBEX": "IBEX 35 España", "^N225": "Nikkei 225 Japón", "^HSI": "Hang Seng Hong Kong",
      "000001.SS": "Shanghai Composite", "^KS11": "KOSPI Corea", "^NSEI": "Nifty 50 India",
      "^AXJO": "ASX 200 Australia",
    },
  },
  {
    slug: "forex",
    name: "Divisas (Forex)",
    short: "Forex",
    description: "Tipos de cambio principales y de Latinoamérica.",
    source: "yahoo",
    symbols: [
      "EURUSD=X", "MXN=X", "GBPUSD=X", "JPY=X", "CAD=X", "CHF=X", "AUDUSD=X", "CNY=X",
      "EURMXN=X", "BRL=X", "COP=X", "CLP=X", "ARS=X", "PEN=X", "EURGBP=X", "DX-Y.NYB",
    ],
    labels: {
      "EURUSD=X": "Euro / Dólar", "MXN=X": "Dólar / Peso mexicano", "GBPUSD=X": "Libra / Dólar",
      "JPY=X": "Dólar / Yen", "CAD=X": "Dólar / Dólar canadiense", "CHF=X": "Dólar / Franco suizo",
      "AUDUSD=X": "Dólar australiano / Dólar", "CNY=X": "Dólar / Yuan", "EURMXN=X": "Euro / Peso mexicano",
      "BRL=X": "Dólar / Real brasileño", "COP=X": "Dólar / Peso colombiano", "CLP=X": "Dólar / Peso chileno",
      "ARS=X": "Dólar / Peso argentino", "PEN=X": "Dólar / Sol peruano", "EURGBP=X": "Euro / Libra",
      "DX-Y.NYB": "Índice Dólar (DXY)",
    },
  },
  {
    slug: "materias-primas",
    name: "Materias primas",
    short: "Commodities",
    description: "Futuros de metales, energía y agrícolas.",
    source: "yahoo",
    symbols: ["GC=F", "SI=F", "PL=F", "HG=F", "CL=F", "BZ=F", "NG=F", "RB=F", "ZC=F", "ZW=F", "ZS=F", "KC=F", "SB=F", "CC=F", "CT=F", "LE=F"],
    labels: {
      "GC=F": "Oro", "SI=F": "Plata", "PL=F": "Platino", "HG=F": "Cobre", "CL=F": "Petróleo WTI",
      "BZ=F": "Petróleo Brent", "NG=F": "Gas natural", "RB=F": "Gasolina", "ZC=F": "Maíz",
      "ZW=F": "Trigo", "ZS=F": "Soya", "KC=F": "Café", "SB=F": "Azúcar", "CC=F": "Cacao",
      "CT=F": "Algodón", "LE=F": "Ganado vivo",
    },
  },
  {
    slug: "bonos",
    name: "Bonos y tasas",
    short: "Bonos",
    description: "Rendimientos del Tesoro de EE. UU. y ETFs de bonos.",
    source: "yahoo",
    symbols: ["^IRX", "^FVX", "^TNX", "^TYX", "SHY", "IEF", "TLT", "AGG", "BND", "LQD", "HYG", "EMB", "TIP"],
    labels: {
      "^IRX": "Tesoro EE. UU. 13 semanas", "^FVX": "Tesoro EE. UU. 5 años",
      "^TNX": "Tesoro EE. UU. 10 años", "^TYX": "Tesoro EE. UU. 30 años",
    },
  },
];

export const ALL_LABELS: Record<string, string> = Object.assign(
  {},
  ...MARKETS.map((m) => m.labels ?? {}),
);

export function getMarket(slug: string) {
  return MARKETS.find((m) => m.slug === slug);
}

/** Symbols shown in the home ticker strip. */
export const HOME_TICKERS: { source: Source; symbol: string; label: string }[] = [
  { source: "yahoo", symbol: "^GSPC", label: "S&P 500" },
  { source: "yahoo", symbol: "^IXIC", label: "Nasdaq" },
  { source: "yahoo", symbol: "^DJI", label: "Dow Jones" },
  { source: "yahoo", symbol: "^MXX", label: "IPC México" },
  { source: "crypto", symbol: "BTCUSDT", label: "Bitcoin" },
  { source: "crypto", symbol: "ETHUSDT", label: "Ethereum" },
  { source: "yahoo", symbol: "GC=F", label: "Oro" },
  { source: "yahoo", symbol: "CL=F", label: "Petróleo WTI" },
  { source: "yahoo", symbol: "MXN=X", label: "USD/MXN" },
  { source: "yahoo", symbol: "EURUSD=X", label: "EUR/USD" },
];

export const CRYPTO_NAMES: Record<string, string> = {
  BTC: "Bitcoin", ETH: "Ethereum", BNB: "BNB", SOL: "Solana", XRP: "XRP", DOGE: "Dogecoin",
  ADA: "Cardano", TRX: "TRON", AVAX: "Avalanche", LINK: "Chainlink", DOT: "Polkadot",
  TON: "Toncoin", SHIB: "Shiba Inu", LTC: "Litecoin", BCH: "Bitcoin Cash", UNI: "Uniswap",
  NEAR: "NEAR Protocol", APT: "Aptos", SUI: "Sui", PEPE: "Pepe", ICP: "Internet Computer",
  ETC: "Ethereum Classic", XLM: "Stellar", FIL: "Filecoin", ARB: "Arbitrum", OP: "Optimism",
  ATOM: "Cosmos", HBAR: "Hedera", INJ: "Injective", AAVE: "Aave", RENDER: "Render",
  WLD: "Worldcoin", SEI: "Sei", TIA: "Celestia", ENA: "Ethena", WIF: "dogwifhat",
  FET: "Artificial Superintelligence", TAO: "Bittensor", ALGO: "Algorand", VET: "VeChain",
  BONK: "Bonk", TRUMP: "Official Trump", POL: "Polygon", ONDO: "Ondo", JUP: "Jupiter",
};

/** Stablecoins and fiat-like bases we skip in crypto rankings. */
export const STABLE_BASES = new Set([
  "USDC", "FDUSD", "TUSD", "BUSD", "USDP", "DAI", "EUR", "EURI", "AEUR", "USDE", "USD1", "PAXG", "XUSD", "BFUSD", "RLUSD", "USDS",
]);

export function cryptoBase(symbol: string) {
  return symbol.replace(/USDT$/, "");
}

export function cryptoName(symbol: string) {
  const b = cryptoBase(symbol);
  return CRYPTO_NAMES[b] ?? b;
}

/** Asset class label used for portfolio allocation. */
export function assetClass(source: Source, symbol: string): string {
  if (source === "crypto") return "Cripto";
  for (const m of MARKETS) if (m.source === "yahoo" && m.slug !== "bonos" && m.symbols.includes(symbol)) return m.short === "Commodities" ? "Materias primas" : m.short;
  if (symbol.endsWith("=X")) return "Forex";
  if (symbol.endsWith("=F")) return "Materias primas";
  if (symbol.endsWith(".MX")) return "México";
  if (/\.(SA|BA|SN|LIM|CL)$/.test(symbol)) return "LatAm";
  if (/\.(T|HK|TW|TWO|KS|KQ|NS|BO|SS|SZ|SI|AX)$/.test(symbol)) return "Asia";
  if (/\.(L|PA|DE|F|AS|MC|SW|CO|MI|BR|ST|OL|HE|LS|VI|IR)$/.test(symbol)) return "Europa";
  if (MARKETS.find((m) => m.slug === "bonos")?.symbols.includes(symbol)) return "Bonos";
  return "EE. UU.";
}
