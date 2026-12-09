import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { translate } from '../src/i18n/strings.ts';

/**
 * P7-6c-3 G3: the two "Add liquidity" amount inputs of a position card carry a VISIBLE label that says the amount goes into THIS position, tied to its
 * input with <label htmlFor> / <input id> so a screen reader reads the same text. The Owner typed into the wrong box three times: the inputs had only a
 * placeholder ("MockUSDC" / "mWETH") while the "Open a new position" form next to them has labelled fields. A placeholder is never the label.
 * The unit test reads PositionItem.tsx with the TypeScript parser (the app has no DOM test runner); e2e/ux-lp-inputs.spec.ts checks the accessible
 * name in a real browser.
 */
const FILE = join(import.meta.dirname, '..', 'src', 'features', 'liquidity', 'PositionItem.tsx');

type Attr = { name: string; text: string | undefined };
type El = { tag: string; attrs: Attr[]; node: ts.Node };

function elements(sf: ts.SourceFile): El[] {
  const out: El[] = [];
  const attrsOf = (a: ts.JsxAttributes): Attr[] =>
    a.properties.filter(ts.isJsxAttribute).map((p) => ({ name: p.name.getText(sf), text: p.initializer === undefined ? undefined : p.initializer.getText(sf) }));
  const visit = (n: ts.Node) => {
    if (ts.isJsxSelfClosingElement(n)) out.push({ tag: n.tagName.getText(sf), attrs: attrsOf(n.attributes), node: n });
    else if (ts.isJsxElement(n)) out.push({ tag: n.openingElement.tagName.getText(sf), attrs: attrsOf(n.openingElement.attributes), node: n });
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}
const attr = (e: El, name: string) => e.attrs.find((a) => a.name === name);

const sf = ts.createSourceFile(FILE, readFileSync(FILE, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const all = elements(sf);

for (const [n, value, symbol] of [
  [0, '{inc0}', 't0.symbol'],
  [1, '{inc1}', 't1.symbol'],
] as const) {
  test(`add-liquidity input ${n}: a visible <label htmlFor> names it "add up to <symbol>", ids match, no aria-label override`, () => {
    const inputs = all.filter((e) => e.tag === 'input' && attr(e, 'value')?.text === value);
    assert.equal(inputs.length, 1, `exactly one input with value=${value}`);
    const input = inputs[0]!;
    const id = attr(input, 'id')?.text;
    assert.ok(id !== undefined, 'the input has an id');
    assert.match(id, /\$\{id\}/, 'the id includes the position id (unique per card)');
    assert.equal(attr(input, 'aria-label'), undefined, 'no aria-label: the accessible name comes from the visible label');
    assert.equal(attr(input, 'aria-labelledby'), undefined);

    const labels = all.filter((e) => e.tag === 'label' && attr(e, 'htmlFor')?.text === id);
    assert.equal(labels.length, 1, `exactly one <label htmlFor=${id}>`);
    const label = labels[0]!;
    assert.ok(ts.isJsxElement(label.node), 'the label has visible children');
    const body = (label.node as ts.JsxElement).children.map((c) => c.getText(sf)).join('');
    assert.ok(body.includes(`t('lp.act.addTo', { symbol: ${symbol} })`), `label text is lp.act.addTo for ${symbol}: ${body}`);
  });
}

test('the two ids differ (one per token) so each label points at its own input', () => {
  const ids = all.filter((e) => e.tag === 'input' && ['{inc0}', '{inc1}'].includes(attr(e, 'value')?.text ?? '')).map((e) => attr(e, 'id')?.text);
  assert.equal(ids.length, 2);
  assert.notEqual(ids[0], ids[1]);
});

test('label text says the max amount, in vi and en (short: the label sits in the card of that very position, P7-6c-4)', () => {
  assert.equal(translate('vi', 'lp.act.addTo', { symbol: 'MockUSDC' }), 'Thêm tối đa MockUSDC');
  assert.equal(translate('en', 'lp.act.addTo', { symbol: 'mWETH' }), 'Add up to mWETH');
  // the long P7-6c-3 wording is gone in both languages
  for (const lang of ['vi', 'en'] as const) assert.doesNotMatch(translate(lang, 'lp.act.addTo', { symbol: 'X' }), /vị thế này|this position/);
});
