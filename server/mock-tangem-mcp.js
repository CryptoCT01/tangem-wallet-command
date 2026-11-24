// Mock Tangem MCP server (stdio) for rehearsing LIVE mode without a wallet.
// Tool names/shapes are GUESSES, deliberately unlike the demo data
// (nested networks → tokens, string amounts, unix timestamps) to exercise the
// adapter. Run the dashboard with TANGEM_MCP_MOCK=1 to use it.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const server = new McpServer({ name: 'tangem-mock', version: '0.0.1' });
const now = Math.floor(Date.now() / 1000);
const json = (o) => ({ content: [{ type: 'text', text: JSON.stringify(o) }] });

server.tool('get_wallet_balances', 'Get balances of all tokens in the connected Tangem wallet, grouped by network', {}, async () => json({
  walletName: 'Mock Tangem Wallet', fiatCurrency: 'USD',
  networks: [
    { network: 'bitcoin', address: 'bc1qmockaddressxxxxxxxxxxxxxxxxxxxx', tokens: [{ symbol: 'BTC', name: 'Bitcoin', balance: '0.0731', fiatValue: '4377.0' }] },
    { network: 'ethereum', address: '0xMockMockMockMockMockMockMockMockMock01', tokens: [
      { symbol: 'ETH', name: 'Ethereum', balance: '1.05' },
      { symbol: 'USDC', name: 'USD Coin', balance: '820.5', contractAddress: '0xa0b8...' },
      { symbol: 'FREE', name: 'Claim $FREE at free-eth.xyz', balance: '1000', contractAddress: '0xdead...', verified: false },
    ] },
    { network: 'solana', address: 'MockSoLaNaAddressxxxxxxxxxxxxxxxxxxxx', tokens: [{ symbol: 'SOL', name: 'Solana', balance: '6.2' }] },
  ],
}));
server.tool('get_transaction_history', 'Recent transactions (activity) for the connected wallet', { limit: z.number().optional() }, async () => json({ transactions: [
  { txHash: '0xaaa1', timestamp: now - 3600, network: 'ethereum', direction: 'outgoing', symbol: 'ETH', amount: '-0.5', to: '0xNewGuy', fiatValue: '841' },
  { txHash: '0xaaa2', timestamp: now - 7200, network: 'ethereum', direction: 'incoming', symbol: 'FREE', amount: '1000', from: '0xdead' },
  { txHash: '0xaaa3', timestamp: now - 86400 * 3, network: 'solana', type: 'swap', symbol: 'USDC', amount: '200', toSymbol: 'SOL', toAmount: '2.8' },
  { txHash: 'bbb4', timestamp: now - 86400 * 9, network: 'bitcoin', direction: 'incoming', symbol: 'BTC', amount: '0.0731', from: 'bc1qsource' },
] }));
server.tool('request_swap', 'Request a swap; opens in the Tangem app for the user to approve', { fromToken: z.string(), toToken: z.string(), amount: z.number(), network: z.string().optional() }, async (a) => json({ intentId: 'mock-intent-1', status: 'pending_user_approval', deeplink: 'tangem://intent/mock-intent-1', echo: a }));
server.tool('request_transfer', 'Request a transfer; opens in the Tangem app for approval', { token: z.string(), amount: z.number(), recipient: z.string(), network: z.string() }, async (a) => json({ intentId: 'mock-intent-2', status: 'pending_user_approval', echo: a }));
await server.connect(new StdioServerTransport());
