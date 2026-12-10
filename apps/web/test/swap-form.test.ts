import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { flipped, initialSwapForm } from '../src/features/swap/swapForm.ts';

/** P7-6c-15 G3 (b): flipping the direction clears the amount and keeps pool, mode and slippage; (a) the form state lives in App. */
test('G3 (b) flipped(): direction toggles, amount cleared, the rest kept; flipping back does not bring the amount back', () => {
  const f = { ...initialSwapForm, poolIdx: 1, mode: 'EXACT_OUTPUT' as const, amountText: '100', slipText: '1' };
  const g = flipped(f);
  assert.deepEqual(g, { poolIdx: 1, inIsCurrency0: false, mode: 'EXACT_OUTPUT', amountText: '', slipText: '1' });
  assert.deepEqual(flipped(g), { ...f, amountText: '' });
  assert.equal(f.amountText, '100', 'pure: the old state is not changed');
});

test('G3 (a) the Swap form state is held by App and passed to SwapView (no local useState for the typed fields)', () => {
  const app = readFileSync(join(import.meta.dirname, '..', 'src', 'App.tsx'), 'utf8');
  const view = readFileSync(join(import.meta.dirname, '..', 'src', 'features', 'swap', 'SwapView.tsx'), 'utf8');
  assert.match(app, /const swapForm = useSwapFormStore\(\);/);
  assert.match(app, /<SwapView s=\{shared\} store=\{swapForm\} \/>/);
  assert.doesNotMatch(view, /useState[^\n]*(amountText|poolIdx|inIsCurrency0|slipText|SLIPPAGE_DEFAULT)/);
  assert.match(view, /onClick=\{\(\) => update\(flipped\)\}/);
  assert.match(view, /const \{ form, update \} = store;/, 'the form and its setter come from the App store, not a copy');
  assert.doesNotMatch(view, /useState\(store/, 'no local copy of the store');
});
