/** P6 G3-C: tokenId of a position comes from the salt (ModifyLiquidity/ModifyPosition data) or the id of Transfer, NEVER from topic1. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { saltFromTokenId, tokenIdFromSalt } from '../../src/ingest/token-id.ts';

const salt = (n: bigint) => `0x${n.toString(16).padStart(64, '0')}`;

test('tokenIdFromSalt reads the bytes32 salt as a big-endian uint256', () => {
  assert.equal(tokenIdFromSalt(salt(1n)), 1n);
  assert.equal(tokenIdFromSalt(salt(255n)), 255n);
  assert.equal(tokenIdFromSalt(salt(256n)), 256n, 'not a one-byte or little-endian read');
  assert.equal(tokenIdFromSalt(salt(2n ** 255n)), 2n ** 255n, 'high bit stays unsigned');
  assert.equal(tokenIdFromSalt(salt(2n ** 256n - 1n)), 2n ** 256n - 1n);
});

test('tokenIdFromSalt accepts upper-case hex and rejects anything that is not 32 bytes', () => {
  assert.equal(tokenIdFromSalt(`0x${'0'.repeat(62)}AB`), 0xabn);
  for (const bad of ['0x', '0x01', `0x${'0'.repeat(62)}`, `0x${'0'.repeat(66)}`, `0x${'0'.repeat(63)}g`, `${'0'.repeat(64)}`]) {
    assert.throws(() => tokenIdFromSalt(bad), /salt/, bad);
  }
});

test('the salt of tokenId 0 is the zero salt (a core position with no NFT): tokenId 0 is never a position NFT', () => {
  assert.equal(tokenIdFromSalt(salt(0n)), 0n);
});

test('saltFromTokenId is the exact inverse and range-checks the uint256', () => {
  for (const n of [0n, 1n, 4242n, 2n ** 255n, 2n ** 256n - 1n]) assert.equal(tokenIdFromSalt(saltFromTokenId(n)), n);
  assert.equal(saltFromTokenId(7n), salt(7n));
  assert.throws(() => saltFromTokenId(-1n), /tokenId/);
  assert.throws(() => saltFromTokenId(2n ** 256n), /tokenId/);
});
