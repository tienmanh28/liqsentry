// P7-3b part D (D1): recording JSON-RPC proxy for the fork runners. Self-review, NOT an independent review.
//
// A tool is pointed at this proxy instead of the node. The proxy forwards every request to the (LOOPBACK) upstream node and
// appends the METHOD NAME of every request (batches included) to a log file, one name per line; `eth_call+override` marks an
// eth_call that carries a state override. It never logs parameters, results, URLs or keys. The runner then proves "this mode
// never signs or sends" from what really went over the wire, not from what the code claims.
//
//   node scripts/evidence_rpc_recorder.ts --upstream http://127.0.0.1:PORT --log <file> --port-file <file>
// It listens on a free loopback port, writes the port number into --port-file once ready, and stops on SIGTERM/SIGINT.
import { createServer } from 'node:http';
import { appendFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';

/** Names of the methods in one JSON-RPC body (single or batch); an unparsable body is recorded as `unparsable`. */
export function methodsOf(body: string): string[] {
  let j: any;
  try {
    j = JSON.parse(body);
  } catch {
    return ['unparsable'];
  }
  const one = (r: any): string => {
    if (r === null || typeof r !== 'object' || typeof r.method !== 'string') return 'unparsable';
    return r.method === 'eth_call' && Array.isArray(r.params) && r.params.length > 2 ? 'eth_call+override' : r.method;
  };
  return Array.isArray(j) ? j.map(one) : [one(j)];
}

function isLoopback(u: string): boolean {
  try {
    const h = new URL(u).hostname;
    return h === '127.0.0.1' || h === 'localhost' || h === '[::1]' || h === '::1';
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { upstream: { type: 'string' }, log: { type: 'string' }, 'port-file': { type: 'string' } }, strict: true });
  if (values.upstream === undefined || values.log === undefined || values['port-file'] === undefined) {
    process.stderr.write('usage: --upstream <loopback url> --log <file> --port-file <file>\n');
    process.exit(2);
  }
  if (!isLoopback(values.upstream)) {
    process.stderr.write('usage: --upstream must be a loopback URL\n');
    process.exit(2);
  }
  const upstream = values.upstream;
  const log = values.log;
  writeFileSync(log, '');
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', async () => {
      const body = Buffer.concat(chunks).toString('utf8');
      appendFileSync(log, `${methodsOf(body).join('\n')}\n`);
      try {
        const r = await fetch(upstream, { method: 'POST', headers: { 'content-type': 'application/json' }, body });
        res.writeHead(r.status, { 'content-type': 'application/json' });
        res.end(await r.text());
      } catch {
        res.writeHead(502, { 'content-type': 'application/json' });
        res.end('{"jsonrpc":"2.0","id":null,"error":{"code":-32000,"message":"upstream unreachable"}}');
      }
    });
  });
  server.listen(0, '127.0.0.1', () => {
    const addr = server.address();
    writeFileSync(values['port-file']!, String(typeof addr === 'object' && addr !== null ? addr.port : 0));
  });
  const stop = () => server.close(() => process.exit(0));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
