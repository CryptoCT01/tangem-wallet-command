// Mock OpenAI-compatible LLM (for testing the agent without a DeepSeek key).
//   node server/mock-llm.js            → http://127.0.0.1:9911
//   DEEPSEEK_API_KEY=mock DEEPSEEK_BASE_URL=http://127.0.0.1:9911 npm start
// It reads the wallet snapshot from the prompt and answers in the agent's JSON schema.
import http from 'node:http';
const PORT = Number(process.env.MOCK_LLM_PORT || 9911);
http.createServer(async (req, res) => {
  let b = ''; for await (const c of req) b += c;
  if (req.method !== 'POST' || !req.url.endsWith('/chat/completions')) { res.writeHead(404); return res.end(); }
  if (!/^Bearer \S+/.test(req.headers.authorization || '')) { res.writeHead(401); return res.end('{"error":"no key"}'); }
  const body = JSON.parse(b); const user = body.messages.find((m) => m.role === 'user').content;
  const ctx = JSON.parse(user.slice(user.indexOf('{')));
  const top = [...ctx.assets].sort((a, b) => b.valueUsd - a.valueUsd)[0];
  const scam = ctx.assets.filter((a) => a.flags.includes('scam'));
  const sw = ctx.rebalance.proposedSwaps;
  const report = {
    summary: `[MOCK LLM] ${scam.length ? `Scam token ${scam[0].symbol} on ${scam[0].chain} — ignore it. ` : ''}${top.symbol} is ${top.weightPct.toFixed(0)}% of $${Math.round(ctx.totals.valueUsd)}.`,
    urgency: scam.length ? 'high' : 'low',
    health: { score: ctx.health.score, explanation: `[MOCK] Score ${ctx.health.score}/100 driven by ${ctx.health.reasons.length} deductions.`, breakdown: ctx.health.reasons.map((r) => ({ factor: r.replace(/^−\d+\s/, ''), impact: -Number((r.match(/−(\d+)/) || [0, 0])[1]), detail: '[MOCK] from snapshot' })) },
    rebalance: sw.slice(0, 2).map((s) => ({ from: s.from, fromChain: s.fromChain, to: s.to, toChain: s.toChain, amountUsd: s.usd, reason: '[MOCK] back toward target' })).concat([{ from: 'PEPE2', fromChain: 'Ethereum', to: 'USDC', toChain: 'Ethereum', amountUsd: 100, reason: 'should be filtered (unknown token)' }]),
    risks: ctx.alerts.slice(0, 3).map((a) => ({ severity: a.severity, title: a.title, detail: '[MOCK] ' + a.text, action: a.todo })),
    yield: ctx.yieldIdeas.slice(0, 2).map((y) => ({ asset: y.asset, chain: y.chain, idea: `[MOCK] ${y.project}`, estApy: y.apy, estYearlyUsd: y.estYearlyUsd })),
  };
  const content = body.response_format ? JSON.stringify(report) : '```json\n' + JSON.stringify(report) + '\n```';
  setTimeout(() => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'mock', model: body.model + ' (mock)', choices: [{ message: { role: 'assistant', content } }], usage: { prompt_tokens: Math.round(user.length / 4), completion_tokens: 300 } })); }, 600);
}).listen(PORT, '127.0.0.1', () => console.log(`mock LLM on http://127.0.0.1:${PORT}`));
