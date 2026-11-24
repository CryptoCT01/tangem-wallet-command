// ─────────────────────────────────────────────────────────────────────────────
// SAMPLE DATA — fictional wallet used in DEMO mode only.
// Shaped exactly like the normalised WalletSnapshot the live adapter produces
// (see server/adapter.js), so every tab renders identically in DEMO and LIVE.
// Nothing here is a real wallet, address or transaction.
// ─────────────────────────────────────────────────────────────────────────────

const H = 3600_000, D = 24 * H;

// Static fallback prices (used when CoinGecko is unreachable). USD.
export const FALLBACK_PRICES = {
  BTC:  { price: 59877, ch24: -2.78, ch7: -6.95 },
  ETH:  { price: 1682.42, ch24: -2.56, ch7: -7.61 },
  SOL:  { price: 70.77, ch24: -2.33, ch7: -2.46 },
  USDC: { price: 1.0, ch24: 0.0, ch7: 0.01 },
  USDT: { price: 1.0, ch24: 0.01, ch7: 0.0 },
  POL:  { price: 0.0769, ch24: -1.29, ch7: -4.03 },
  ARB:  { price: 0.1135, ch24: -1.41, ch7: -13.56 },
  LINK: { price: 9.03, ch24: 1.05, ch7: -1.24 },
  TRX:  { price: 0.3084, ch24: 0.94, ch7: 1.01 },
  SHIB: { price: 0.00000362, ch24: -0.31, ch7: -5.76 },
  TON:  { price: 0.9757, ch24: -1.9, ch7: -5.16 },
};

export function sampleSnapshot(now = Date.now()) {
  const assets = [
    { symbol: 'BTC',  name: 'Bitcoin',        chain: 'Bitcoin',  amount: 0.1842,  isNative: true,  verified: true },
    { symbol: 'ETH',  name: 'Ethereum',       chain: 'Ethereum', amount: 2.415,   isNative: true,  verified: true },
    { symbol: 'USDC', name: 'USD Coin',       chain: 'Ethereum', amount: 3150.0,  contract: '0xA0b8…eB48', verified: true },
    { symbol: 'USDT', name: 'Tether USD',     chain: 'Tron',     amount: 1820.55, contract: 'TR7N…Lj6t', verified: true },
    { symbol: 'SOL',  name: 'Solana',         chain: 'Solana',   amount: 14.2,    isNative: true,  verified: true },
    { symbol: 'LINK', name: 'Chainlink',      chain: 'Ethereum', amount: 48.0,    contract: '0x5149…86CA', verified: true },
    { symbol: 'ARB',  name: 'Arbitrum',       chain: 'Arbitrum', amount: 610.0,   contract: '0x912C…6548', verified: true },
    { symbol: 'POL',  name: 'Polygon',        chain: 'Polygon',  amount: 155.3,   isNative: true,  verified: true },
    { symbol: 'TRX',  name: 'TRON',           chain: 'Tron',     amount: 2.1,     isNative: true,  verified: true },
    { symbol: 'SHIB', name: 'Shiba Inu',      chain: 'Ethereum', amount: 21400,   contract: '0x95aD…C4cE', verified: true },
    // ↓ deliberately suspicious tokens so the health/guardian flags have something to show
    { symbol: 'USDT', name: 'USDT Reward — visit usdt-claim.app', chain: 'Polygon', amount: 5000, contract: '0x7a3F…91bD', verified: false, priceUsd: 0 },
    { symbol: 'PEPE2', name: 'Pepe 2.0 Inu',  chain: 'Ethereum', amount: 1250000, contract: '0x0dE1…77aA', verified: false, priceUsd: null },
  ].map((a, i) => ({ id: `demo-${i}`, ...a }));

  const addresses = [
    { chain: 'Bitcoin',  address: 'bc1q…demo9x4k' },
    { chain: 'Ethereum', address: '0xDem0…7a1C' },
    { chain: 'Solana',   address: 'DemoSo1…Wq8' },
    { chain: 'Tron',     address: 'TDemo…Tr0n' },
    { chain: 'Polygon',  address: '0xDem0…7a1C' },
    { chain: 'Arbitrum', address: '0xDem0…7a1C' },
  ];

  const t = (d) => new Date(now - d).toISOString();
  // valueUsd = fiat value at the time of the transaction (historical)
  const activity = [
    { type: 'send',    time: t(2.5 * H),  chain: 'Ethereum', asset: 'ETH',  amount: 1.2,    valueUsd: 2052.6, counterparty: '0x9f4E…unknown', fee: 0.0011, status: 'confirmed', note: 'New address — first interaction' },
    { type: 'receive', time: t(6 * H),    chain: 'Polygon',  asset: 'USDT', amount: 5000,   valueUsd: 0,      counterparty: '0x7a3F…91bD', status: 'confirmed', note: 'Unsolicited token (airdrop)', tokenVerified: false },
    { type: 'receive', time: t(9 * H),    chain: 'Ethereum', asset: 'PEPE2', amount: 1250000, valueUsd: null, counterparty: '0x0dE1…77aA', status: 'confirmed', note: 'Unsolicited token (airdrop)', tokenVerified: false },
    { type: 'swap',    time: t(20 * H),   chain: 'Ethereum', asset: 'USDC', amount: 1000,   toAsset: 'LINK', toAmount: 108.2, valueUsd: 1000, fee: 0.0018, status: 'confirmed', provider: '1inch' },
    { type: 'send',    time: t(1.2 * D),  chain: 'Tron',     asset: 'USDT', amount: 250,    valueUsd: 250,   counterparty: 'TQx…9pL', fee: 1.1, status: 'confirmed' },
    { type: 'receive', time: t(2 * D),    chain: 'Bitcoin',  asset: 'BTC',  amount: 0.025,  valueUsd: 1538.4, counterparty: 'bc1q…f3a', status: 'confirmed' },
    { type: 'swap',    time: t(3 * D),    chain: 'Solana',   asset: 'USDT', amount: 500,    toAsset: 'SOL', toAmount: 6.9, valueUsd: 500, fee: 0.00005, status: 'confirmed', provider: 'Jupiter' },
    { type: 'receive', time: t(4.5 * D),  chain: 'Ethereum', asset: 'USDC', amount: 1500,   valueUsd: 1500,  counterparty: '0x28C6…1d60', status: 'confirmed' },
    { type: 'send',    time: t(6 * D),    chain: 'Arbitrum', asset: 'ARB',  amount: 90,     valueUsd: 10.9,  counterparty: '0x4b1…aa2', fee: 0.00002, status: 'confirmed' },
    { type: 'swap',    time: t(8 * D),    chain: 'Ethereum', asset: 'ETH',  amount: 0.4,    toAsset: 'USDC', toAmount: 718.4, valueUsd: 718.4, fee: 0.0016, status: 'confirmed', provider: 'ChangeNOW' },
    { type: 'receive', time: t(10 * D),   chain: 'Solana',   asset: 'SOL',  amount: 4,      valueUsd: 301.2, counterparty: 'Fz3…kQ1', status: 'confirmed' },
    { type: 'send',    time: t(12 * D),   chain: 'Bitcoin',  asset: 'BTC',  amount: 0.01,   valueUsd: 648.0, counterparty: 'bc1q…77c', fee: 0.000012, status: 'confirmed' },
    { type: 'receive', time: t(15 * D),   chain: 'Ethereum', asset: 'ETH',  amount: 1.0,    valueUsd: 1902.0, counterparty: '0x28C6…1d60', status: 'confirmed' },
    { type: 'swap',    time: t(18 * D),   chain: 'Polygon',  asset: 'USDC', amount: 12,     toAsset: 'POL', toAmount: 155.3, valueUsd: 12, fee: 0.01, status: 'confirmed', provider: 'OKX' },
    { type: 'receive', time: t(21 * D),   chain: 'Tron',     asset: 'USDT', amount: 2070.55, valueUsd: 2070.55, counterparty: 'TKz…2mN', status: 'confirmed' },
    { type: 'send',    time: t(24 * D),   chain: 'Ethereum', asset: 'USDC', amount: 400,    valueUsd: 400,   counterparty: '0x77a…be0', fee: 0.0009, status: 'confirmed' },
    { type: 'receive', time: t(27 * D),   chain: 'Arbitrum', asset: 'ARB',  amount: 700,    valueUsd: 101.5, counterparty: '0x912…bridge', status: 'confirmed' },
    { type: 'receive', time: t(30 * D),   chain: 'Bitcoin',  asset: 'BTC',  amount: 0.1692, valueUsd: 11050.0, counterparty: 'bc1q…a01', status: 'confirmed' },
    { type: 'swap',    time: t(33 * D),   chain: 'Ethereum', asset: 'ETH',  amount: 0.15,   toAsset: 'SHIB', toAmount: 21400, valueUsd: 0.4, fee: 0.0021, status: 'confirmed', provider: 'Uniswap' },
    { type: 'receive', time: t(38 * D),   chain: 'Ethereum', asset: 'ETH',  amount: 3.165,  valueUsd: 7280.0, counterparty: '0x28C6…1d60', status: 'confirmed' },
    { type: 'receive', time: t(45 * D),   chain: 'Solana',   asset: 'SOL',  amount: 7.39,   valueUsd: 1220.0, counterparty: 'Fz3…kQ1', status: 'confirmed' },
    { type: 'receive', time: t(52 * D),   chain: 'Ethereum', asset: 'USDC', amount: 3050,   valueUsd: 3050,  counterparty: '0x28C6…1d60', status: 'confirmed' },
    { type: 'receive', time: t(58 * D),   chain: 'Tron',     asset: 'TRX',  amount: 5,      valueUsd: 1.3,   counterparty: 'TKz…2mN', status: 'confirmed' },
  ].map((tx, i) => ({ id: `demo-tx-${i}`, hash: `0xdemo${(i * 7919).toString(16).padStart(6, '0')}…`, ...tx }));

  return {
    source: 'demo',
    sample: true,
    wallet: { name: 'Demo Wallet (sample)', id: 'demo', cards: 3 },
    fetchedAt: new Date(now).toISOString(),
    assets,
    addresses,
    activity,
    pay: { balanceUsd: 214.6, currency: 'USD', transactions: [
      { time: t(5 * H), merchant: 'Coffee shop', amountUsd: -8.95 },
      { time: t(1.4 * D), merchant: 'Metro travel', amountUsd: -3.1 },
      { time: t(3 * D), merchant: 'Top-up from wallet', amountUsd: 200 },
    ] },
    notes: ['SAMPLE DATA — fictional wallet for demo purposes'],
  };
}

// Example yield options shown in DEMO mode (clearly labelled EXAMPLE in the UI).
export const SAMPLE_YIELDS = [
  { symbol: 'USDC', chain: 'Ethereum', project: 'Aave v3',      apy: 4.6, tvlUsd: 2.1e9, kind: 'Lending',  risk: 'Low',    example: true },
  { symbol: 'USDC', chain: 'Ethereum', project: 'Compound v3',  apy: 4.1, tvlUsd: 6.4e8, kind: 'Lending',  risk: 'Low',    example: true },
  { symbol: 'USDT', chain: 'Tron',     project: 'JustLend',     apy: 3.2, tvlUsd: 3.9e9, kind: 'Lending',  risk: 'Medium', example: true },
  { symbol: 'ETH',  chain: 'Ethereum', project: 'Lido (stETH)', apy: 2.9, tvlUsd: 2.3e10, kind: 'Liquid staking', risk: 'Low', example: true },
  { symbol: 'ETH',  chain: 'Ethereum', project: 'Rocket Pool',  apy: 2.7, tvlUsd: 1.8e9, kind: 'Liquid staking', risk: 'Low', example: true },
  { symbol: 'SOL',  chain: 'Solana',   project: 'Native staking (in Tangem app)', apy: 6.8, tvlUsd: null, kind: 'Staking', risk: 'Low', example: true, inApp: true },
  { symbol: 'SOL',  chain: 'Solana',   project: 'Jito (JitoSOL)', apy: 7.4, tvlUsd: 2.5e9, kind: 'Liquid staking', risk: 'Low', example: true },
  { symbol: 'POL',  chain: 'Polygon',  project: 'Native staking (in Tangem app)', apy: 4.2, tvlUsd: null, kind: 'Staking', risk: 'Low', example: true, inApp: true },
  { symbol: 'TRX',  chain: 'Tron',     project: 'Native staking (in Tangem app)', apy: 3.9, tvlUsd: null, kind: 'Staking', risk: 'Low', example: true, inApp: true },
  { symbol: 'LINK', chain: 'Ethereum', project: 'Aave v3',      apy: 0.1, tvlUsd: 4.0e8, kind: 'Lending',  risk: 'Low',    example: true },
];
