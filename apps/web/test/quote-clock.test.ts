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

/**
 * rvb-06 (Review B, B-I6): if the browser clock moves BACK after a quote was fetched (NTP step, manual change),
 * `now - quotedAt` goes negative and the quote used to look fresh forever. A quote stamped in the future is outdated.
 */
test('B-I6: a clock that went back (now < quotedAt) makes the quote outdated, by any amount', () => {
  const quotedAt = 1_000_000;
  assert.equal(isQuoteOutdated(quotedAt, quotedAt - 1), true);
  assert.equal(isQuoteOutdated(quotedAt, quotedAt - 30_000), true);
  assert.equal(isQuoteOutdated(quotedAt, quotedAt - 10 * 3_600_000), true);
  assert.equal(msUntilOutdated(quotedAt, quotedAt - 1), 0, 'nothing left to wait for: the hook re-renders as outdated');
});

test('B-I6: control - same instant and normal ageing are unchanged', () => {
  const quotedAt = 1_000_000;
  assert.equal(isQuoteOutdated(quotedAt, quotedAt), false);
  assert.equal(isQuoteOutdated(quotedAt, quotedAt + 59_999), false);
  assert.equal(isQuoteOutdated(quotedAt, quotedAt + 60_000), true);
  assert.equal(msUntilOutdated(quotedAt, quotedAt), 60_000);
  assert.equal(msUntilOutdated(quotedAt, quotedAt + 59_999), 1);
});

test('B-I6: fake Date moving backwards after the quote flips it to outdated', () => {
  mock.timers.enable({ apis: ['Date'], now: 5_000_000 });
  try {
    const quotedAt = Date.now();
    assert.equal(isQuoteOutdated(quotedAt), false);
    mock.timers.setTime(5_000_000 - 120_000);
    assert.equal(isQuoteOutdated(quotedAt), true);
  } finally {
    mock.timers.reset();
  }
});
