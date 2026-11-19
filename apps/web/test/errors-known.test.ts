import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeErrorResult, parseAbi } from 'viem';
import { LiqSentryError, classifyRevert, decodeRevert } from '../../../packages/sdk/src/index.ts';
import { errorText, explainError } from '../src/lib/errors.ts';

/** p5fix-06: DeadlinePassed and "budget too small" in plain language, VI + EN, Easy sentence only / Expert adds the original. */
const EXPIRED_VI = 'Báo giá đã hết hạn. Hãy lấy báo giá lại rồi thử lại.';
const BUDGET_VI = 'Giá hiện tại đang nằm trong khoảng bạn chọn nên cần gửi cả hai token. Hãy nhập số lượng cho cả hai ô.';

const expiredTexts = [
  'EXPIRED_DEADLINE: simulation reverted: DeadlinePassed (nothing was sent)',
  'simulation reverted: TransactionDeadlinePassed (nothing was sent)',
  'DeadlinePassed',
];

test('known errors: expired deadline, every spelling, VI/EN x Easy/Expert', () => {
  for (const text of expiredTexts) {
    assert.equal(explainError(text, 'vi', 'easy'), EXPIRED_VI, text);
    assert.match(explainError(text, 'en', 'easy'), /^The quote has expired\./);
    for (const lang of ['vi', 'en'] as const) {
      const easy = explainError(text, lang, 'easy');
      const expert = explainError(text, lang, 'expert');
      assert.ok(!easy.includes(text), 'Easy shows the sentence alone');
      assert.ok(expert.startsWith(easy) && expert.includes(text), 'Expert = sentence + original text');
    }
  }
});

test('known errors: budget too small for this range, VI/EN x Easy/Expert', () => {
  const text = errorText(new LiqSentryError('INVALID_INPUT', 'budget too small for this range'), 'x');
  assert.match(text, /^INVALID_INPUT: .*budget too small for this range$/);
  assert.equal(explainError(text, 'vi', 'easy'), BUDGET_VI);
  assert.match(explainError(text, 'en', 'easy'), /both tokens are needed/);
  for (const lang of ['vi', 'en'] as const) {
    assert.ok(!explainError(text, lang, 'easy').includes('INVALID_INPUT'));
    assert.ok(explainError(text, lang, 'expert').includes(text));
  }
});

test('known errors: other INVALID_INPUT and unknown text are shown unchanged', () => {
  for (const text of ['INVALID_INPUT: slippage is not valid', 'SLIPPAGE_CONSTRAINT: too little received', 'something else']) {
    for (const lang of ['vi', 'en'] as const) {
      for (const mode of ['easy', 'expert'] as const) assert.equal(explainError(text, lang, mode), text);
    }
  }
});

test('known errors: the SDK classifies the real revert data to a code the translator recognises', () => {
  const pm = encodeErrorResult({ abi: parseAbi(['error DeadlinePassed(uint256 deadline)']), errorName: 'DeadlinePassed', args: [1n] });
  const ur = encodeErrorResult({ abi: parseAbi(['error TransactionDeadlinePassed()']), errorName: 'TransactionDeadlinePassed' });
  for (const data of [pm, ur]) {
    const code = classifyRevert(decodeRevert(data));
    assert.equal(code, 'EXPIRED_DEADLINE');
    assert.equal(explainError(`${code}: simulation reverted`, 'vi', 'easy'), EXPIRED_VI);
  }
});
