import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STRINGS, translate, type StringKey } from '../src/i18n/strings.ts';
import { GLOSSARY } from '../src/i18n/glossary.ts';
import { guardOracleSourceKey } from '../src/i18n/strings-guard.ts';

/**
 * P7-6c-3 G1: the TradeGuard panel names its price source per NETWORK. The Sepolia build reads the Chainlink ETH/USD feed on Sepolia (a testnet)
 * through ChainlinkOracleAdapter, so it must not call the source a mock oracle; the local build does use a mock oracle and keeps saying so.
 */
const LANGS = ['vi', 'en'] as const;
/** token names are not claims about the oracle: removed before looking for "mock" */
const noTokenNames = (s: string) => s.replace(/Mock(USDC|WETH)/g, '');
/** a sentence that calls the price source a mock / simulated oracle ("mock tokens" is a different claim and is not matched) */
const SAYS_MOCK_ORACLE = /mock (price )?oracle|oracle mock|oracle giả|oracle mô phỏng/i;

test('the oracle source key follows the network: local -> guard.src.oracle, sepolia -> guard.src.oracle.sepolia', () => {
  assert.equal(guardOracleSourceKey('local'), 'guard.src.oracle');
  assert.equal(guardOracleSourceKey('sepolia'), 'guard.src.oracle.sepolia');
});

test('Sepolia source: Chainlink ETH/USD on Sepolia (testnet), 1 MockUSDC = 1 USD, never "mock oracle" (vi and en)', () => {
  for (const lang of LANGS) {
    const s = translate(lang, 'guard.src.oracle.sepolia');
    for (const part of ['Chainlink', 'ETH/USD', 'Sepolia', 'testnet', '1 MockUSDC = 1 USD', 'ChainlinkOracleAdapter']) assert.ok(s.includes(part), `${lang}: missing "${part}" in ${s}`);
    assert.doesNotMatch(noTokenNames(s), SAYS_MOCK_ORACLE, `${lang}: ${s}`);
    assert.doesNotMatch(noTokenNames(s), /mock|giả lập|mô phỏng/i, `${lang}: ${s}`);
  }
});

test('local source still says mock oracle (vi and en), and never names Chainlink', () => {
  for (const lang of LANGS) {
    const s = translate(lang, 'guard.src.oracle');
    assert.match(noTokenNames(s), SAYS_MOCK_ORACLE, `${lang}: ${s}`);
    assert.doesNotMatch(s, /Chainlink/, `${lang}: ${s}`);
  }
});

test('GuardPanel picks the source string through guardOracleSourceKey(NETWORK.name), not a fixed key', () => {
  const src = readFileSync(join(import.meta.dirname, '..', 'src', 'features', 'swap', 'GuardPanel.tsx'), 'utf8');
  assert.match(src, /t\(guardOracleSourceKey\(NETWORK\.name\)\)/);
  assert.doesNotMatch(src, /'guard\.src\.oracle(\.sepolia)?'/);
});

/**
 * Sweep of every user-facing string: a value that calls the price source a mock oracle must either be local-only (listed below, with why) or also name
 * the Sepolia build's real source in the same sentence (glossary.oracle does: "the local build uses a mock oracle; the Sepolia build reads ... Chainlink").
 */
const LOCAL_ONLY: ReadonlyMap<string, string> = new Map([
  ['guard.src.oracle', 'the local build key; the Sepolia build uses guard.src.oracle.sepolia'],
  ['lab.validFor', 'the Lab snapshot is a recorded local Anvil fixture with a mock oracle, whatever network serves the page'],
  ['lab.refresh', 'how to refresh the local Lab snapshot; the script refuses a non-mock oracle'],
]);

test('no other user-facing string calls the price source a mock oracle without naming the Sepolia source too', () => {
  const bad: string[] = [];
  const check = (where: string, key: string, value: string) => {
    if (!SAYS_MOCK_ORACLE.test(noTokenNames(value))) return;
    if (LOCAL_ONLY.has(key)) return;
    if (/Chainlink/.test(value) && /Sepolia/.test(value)) return;
    bad.push(`${where} ${key}: ${value}`);
  };
  for (const [key, v] of Object.entries(STRINGS) as Array<[StringKey, { vi: string; en: string }]>) for (const lang of LANGS) check(`STRINGS/${lang}`, key, v[lang]);
  for (const [key, v] of Object.entries(GLOSSARY)) for (const lang of LANGS) check(`GLOSSARY/${lang}`, key, v[lang]);
  assert.deepEqual(bad, []);
});
