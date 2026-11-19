import { mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { QUOTE_MAX_AGE_MS, isQuoteOutdated, msUntilOutdated } from '../src/lib/quoteClock.ts';
import { STRINGS } from '../src/i18n/strings.ts';

/** p5fix-07: a quote is outdated 60 s after it was fetched on the browser clock, whatever the chain does. */
test('quote clock: fresh before 60 s, outdated from 60 s (fake Date)', () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  try {
    const quotedAt = Date.now();
    assert.equal(QUOTE_MAX_AGE_MS, 60_000);
    assert.equal(isQuoteOutdated(quotedAt), false);
    assert.equal(msUntilOutdated(quotedAt), 60_000);
    mock.timers.tick(59_999);
    assert.equal(isQuoteOutdated(quotedAt), false);
    assert.equal(msUntilOutdated(quotedAt), 1);
    mock.timers.tick(1);
    assert.equal(isQuoteOutdated(quotedAt), true);
    assert.equal(msUntilOutdated(quotedAt), 0);
    mock.timers.tick(10 * 60_000);
    assert.equal(isQuoteOutdated(quotedAt), true, 'stays outdated');
    assert.equal(isQuoteOutdated(Date.now()), false, 'a newly fetched quote is fresh again');
  } finally {
    mock.timers.reset();
  }
});

test('quote clock: no quote is never outdated; explicit now argument is honoured', () => {
  assert.equal(isQuoteOutdated(undefined, 9e15), false);
  assert.equal(isQuoteOutdated(0, 59_999), false);
  assert.equal(isQuoteOutdated(0, 60_000), true);
});

test('quote clock: label and button text exist in VI and EN with the requested wording', () => {
  assert.equal(STRINGS['swap.stale'].vi, 'Báo giá đã cũ');
  assert.equal(STRINGS['quote.btn.requote'].vi, 'Lấy lại báo giá');
  assert.equal(STRINGS['swap.stale'].en, 'Quote is outdated');
  assert.equal(STRINGS['quote.btn.requote'].en, 'Get a new quote');
});
