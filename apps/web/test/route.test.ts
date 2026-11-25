import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TABS, pathOfTab, tabFromPath } from '../src/app/route.ts';

test('every tab has its own path and the path maps back to the tab', () => {
  assert.deepEqual([...TABS], ['swap', 'positions', 'risk', 'activity', 'lab']);
  assert.deepEqual(TABS.map(pathOfTab), ['/', '/positions', '/risk', '/activity', '/lab']);
  for (const k of TABS) assert.equal(tabFromPath(pathOfTab(k)), k);
});

test('a trailing slash is the same page; anything unknown opens the swap page (no error page, no injection into state)', () => {
  assert.equal(tabFromPath('/activity/'), 'activity');
  assert.equal(tabFromPath('/lab/'), 'lab');
  for (const p of ['', '/nope', '/activity/x', '/ACTIVITY', '/__proto__', '/constructor', '//lab', '/lab?x=1', '/<script>']) assert.equal(tabFromPath(p), 'swap', p);
});
