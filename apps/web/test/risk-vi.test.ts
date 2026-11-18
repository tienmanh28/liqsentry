import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RISK_VI, hasRiskVi, riskCondAction } from '../src/features/risk/riskVi.ts';
import { STRINGS } from '../src/i18n/strings.ts';
import { riskKey } from '../src/features/risk/riskText.ts';

/** P5 L4: Vietnamese condition/action per SDK risk code; EN verbatim; unknown code verbatim. */
const SDK_RISK = readFileSync(join(import.meta.dirname, '..', '..', '..', 'packages', 'sdk', 'src', 'risk.ts'), 'utf8');

/** Codes the SDK can return: the RiskFlagCode union AND every `code: '...'` literal in risk.ts. */
function sdkCodes(): string[] {
  const union = SDK_RISK.slice(SDK_RISK.indexOf('export type RiskFlagCode'), SDK_RISK.indexOf('/**', SDK_RISK.indexOf('export type RiskFlagCode')));
  const fromUnion = [...union.matchAll(/\|\s*'([A-Z_]+)'/g)].map((m) => m[1] as string);
  const fromLiterals = [...SDK_RISK.matchAll(/\bcode:\s*'([A-Z_]+)'/g)].map((m) => m[1] as string);
  return [...new Set([...fromUnion, ...fromLiterals])];
}

test('the code list is really read from the SDK source (sanity: known codes present)', () => {
  const codes = sdkCodes();
  assert.ok(codes.length >= 11, `only ${codes.length} codes found`);
  for (const c of ['OUT_OF_RANGE', 'QUOTE_STALE', 'SUBSCRIBER_PRESENT', 'NFT_RETURNED_TO_PREVIOUS_OWNER']) assert.ok(codes.includes(c), c);
});

test('every code the SDK returns has a Vietnamese condition and action, plus name/easy/todo text', () => {
  for (const code of sdkCodes()) {
    assert.ok(hasRiskVi(code), `RISK_VI is missing ${code}`);
    const v = RISK_VI[code];
    assert.ok(v.cond.length > 10 && v.action.length > 10, code);
    for (const kind of ['name', 'easy', 'todo'] as const) assert.ok(Object.prototype.hasOwnProperty.call(STRINGS, riskKey(kind, code)), `missing ${riskKey(kind, code)}`);
  }
  for (const k of Object.keys(RISK_VI)) assert.ok(sdkCodes().includes(k), `${k} is in the table but not returned by the SDK`);
});

test('EN keeps the SDK text verbatim; VI uses the table and marks it translated', () => {
  const f = { code: 'OUT_OF_RANGE', condition: 'BELOW_RANGE: stored tick 5 outside [10, 20)', action: 'the position earns no fees while out of range' } as const;
  assert.deepEqual(riskCondAction('en', f), { cond: f.condition, action: f.action, translated: false });
  const vi = riskCondAction('vi', f);
  assert.equal(vi.translated, true);
  assert.equal(vi.cond, RISK_VI.OUT_OF_RANGE.cond);
  assert.equal(vi.action, RISK_VI.OUT_OF_RANGE.action);
  assert.doesNotMatch(vi.cond + vi.action, /[a-z]+ the position earns/);
});

test('an unknown code (newer SDK) shows the original text unchanged in both languages', () => {
  const f = { code: 'SOMETHING_NEW', condition: 'raw cond 0xabc', action: 'raw action' } as unknown as Parameters<typeof riskCondAction>[1];
  for (const lang of ['vi', 'en'] as const) assert.deepEqual(riskCondAction(lang, f), { cond: 'raw cond 0xabc', action: 'raw action', translated: false });
});

test('Vietnamese text keeps the SDK caveats: no score, no "safe", no "attack happened", no MEV claim', () => {
  for (const [code, v] of Object.entries(RISK_VI)) {
    const all = `${v.cond} ${v.action}`;
    assert.doesNotMatch(all, /an toàn|chống MEV|đã audit|điểm \d|xếp hạng/i, code);
  }
  assert.match(RISK_VI.TOKEN_APPROVAL_ACTIVE.action, /BẤT KỲ người nhận/);
  assert.match(RISK_VI.OUT_OF_RANGE.action, /không phải khoản lỗ/);
  assert.match(RISK_VI.SUBSCRIBER_PRESENT.action, /chặn/);
  assert.match(RISK_VI.NFT_RETURNED_TO_PREVIOUS_OWNER.action, /không thể phát hiện/);
});
