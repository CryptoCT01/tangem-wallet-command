// Public market data: CoinGecko prices (free, no key) + DeFiLlama yields.
// Everything is cached and degrades gracefully to static fallbacks.
import { FALLBACK_PRICES, SAMPLE_YIELDS } from './sample-data.js';

export const CG_IDS = {
  BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', USDC: 'usd-coin', USDT: 'tether',
  POL: 'polygon-ecosystem-token', MATIC: 'polygon-ecosystem-token', ARB: 'arbitrum',
  LINK: 'chainlink', TRX: 'tron', SHIB: 'shiba-inu', TON: 'the-open-network',
  BNB: 'binancecoin', DOGE: 'dogecoin', XRP: 'ripple', ADA: 'cardano', AVAX: 'avalanche-2',
  DOT: 'polkadot', LTC: 'litecoin', OP: 'optimism', DAI: 'dai', WBTC: 'wrapped-bitcoin',
  WETH: 'weth', UNI: 'uniswap', AAVE: 'aave', XLM: 'stellar', ATOM: 'cosmos', NEAR: 'near',
  APT: 'aptos', SUI: 'sui', KAS: 'kaspa', XMR: 'monero', ETC: 'ethereum-classic',
  BCH: 'bitcoin-cash', HBAR: 'hedera-hashgraph', ALGO: 'algorand', PEPE: 'pepe',
  FDUSD: 'first-digital-usd', PYUSD: 'paypal-usd', USDE: 'ethena-usde', EURC: 'euro-coin',
};
export const STABLES = new Set(['USDC', 'USDT', 'DAI', 'FDUSD', 'PYUSD', 'USDE', 'TUSD', 'USDP', 'EURC', 'BUSD', 'USDS', 'GHO', 'FRAX', 'LUSD', 'CRVUSD']);

let priceCache = { at: 0, data: {}, source: 'none' };

export async function getPrices(symbols) {
  const want = [...new Set(symbols.map((s) => String(s).toUpperCase()))];
  const fresh = Date.now() - priceCache.at < 60_000 && want.every((s) => priceCache.data[s] || !CG_IDS[s]);
  if (!fresh) {
    const ids = [...new Set(want.map((s) => CG_IDS[s]).filter(Boolean))];
    try {
      const url = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids.join(',')}&price_change_percentage=24h,7d&per_page=250`;
      const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) throw new Error(`CoinGecko HTTP ${r.status}`);
      const rows = await r.json();
      const byId = Object.fromEntries(rows.map((x) => [x.id, x]));
      const data = { ...priceCache.data };
      for (const s of want) {
        const row = byId[CG_IDS[s]];
        if (row) data[s] = { price: row.current_price, ch24: row.price_change_percentage_24h_in_currency ?? row.price_change_percentage_24h ?? 0, ch7: row.price_change_percentage_7d_in_currency ?? 0, image: row.image };
      }
      priceCache = { at: Date.now(), data, source: 'coingecko' };
    } catch (e) {
      console.warn('[prices] CoinGecko unavailable, using fallback:', e.message);
      const data = { ...priceCache.data };
      for (const s of want) if (!data[s] && FALLBACK_PRICES[s]) data[s] = { ...FALLBACK_PRICES[s], fallback: true };
      priceCache = { at: Date.now() - 45_000, data, source: priceCache.source === 'coingecko' ? 'coingecko-stale' : 'fallback' };
    }
  }
  const out = {};
  for (const s of want) if (priceCache.data[s]) out[s] = priceCache.data[s];
  return { source: priceCache.source, at: new Date(priceCache.at).toISOString(), prices: out };
}

let yieldCache = { at: 0, pools: null };
const CHAIN_ALIASES = { 'BNB Chain': 'BSC', 'BNB Smart Chain': 'BSC', 'Polygon PoS': 'Polygon', 'Arbitrum One': 'Arbitrum', 'OP Mainnet': 'Optimism' };

// Real yields from DeFiLlama (used in LIVE mode). Falls back to labelled examples.
export async function getYields(symbols, chains) {
  const syms = new Set(symbols.map((s) => s.toUpperCase()));
  try {
    if (!yieldCache.pools || Date.now() - yieldCache.at > 30 * 60_000) {
      const r = await fetch('https://yields.llama.fi/pools', { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`DeFiLlama HTTP ${r.status}`);
      const j = await r.json();
      yieldCache = { at: Date.now(), pools: j.data || [] };
    }
    const chainSet = new Set(chains.map((c) => (CHAIN_ALIASES[c] || c).toLowerCase()));
    const picked = yieldCache.pools
      .filter((p) => syms.has(String(p.symbol).toUpperCase()) && chainSet.has(String(p.chain).toLowerCase()) && p.tvlUsd > 5e7 && p.apy > 0 && p.apy < 40 && !p.outlier)
      .sort((a, b) => b.tvlUsd - a.tvlUsd)
      .slice(0, 40)
      .map((p) => ({ symbol: String(p.symbol).toUpperCase(), chain: p.chain, project: p.project, apy: +p.apy.toFixed(2), tvlUsd: p.tvlUsd, kind: p.exposure === 'single' ? (p.stablecoin ? 'Lending / stable' : 'Single-asset') : 'LP', risk: p.ilRisk === 'yes' ? 'Medium' : 'Low', poolId: p.pool, example: false }));
    return { source: 'defillama', at: new Date(yieldCache.at).toISOString(), options: picked };
  } catch (e) {
    console.warn('[yields] DeFiLlama unavailable, using examples:', e.message);
    return { source: 'example', options: SAMPLE_YIELDS };
  }
}
