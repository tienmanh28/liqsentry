import { test } from 'node:test';
import assert from 'node:assert/strict';
import { quoteRiskFlags, type QuoteResult } from '../../../packages/sdk/src/index.ts';
import { headForQuote, isQuoteStale, QUOTE_LIMITS } from '../src/app/swap.ts';

/** P7-D7: a quote can be newer than the polled head. Its age is then zero; it is not an error. */
const quote = { blockNumber: 101n, blockTimestamp: 1_012n } as QuoteResult;

test('quote newer than the polled head: the head becomes the block of the quote, nothing throws, the quote is fresh', () => {
  const polled = { number: 100n, timestamp: 1_000n };
  assert.throws(() => isQuoteStale(quote, polled), /after the provided head/); // the SDK rule itself is unchanged
  const head = headForQuote(quote, polled);
  assert.deepEqual(head, { number: 101n, timestamp: 1_012n });
  assert.equal(isQuoteStale(quote, head), false);
  assert.deepEqual(quoteRiskFlags(quote, head, QUOTE_LIMITS), []);
});

test('polled head at or after the quote: returned as it is, so an old quote still goes stale', () => {
  const same = { number: 101n, timestamp: 1_012n };
  assert.equal(headForQuote(quote, same), same);
  const later = { number: 105n, timestamp: 1_060n };
  assert.equal(headForQuote(quote, later), later);
  assert.equal(isQuoteStale(quote, headForQuote(quote, later)), true);
});
