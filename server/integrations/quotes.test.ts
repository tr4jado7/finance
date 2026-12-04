import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthlyFromCloses } from './quotes.ts';

test('variação mensal a partir de fechamentos', () => {
  const r = monthlyFromCloses([{ month: '2026-01', close: 100 }, { month: '2026-02', close: 110 }, { month: '2026-03', close: 99 }]);
  assert.deepEqual(r.map((x) => x.month), ['2026-02', '2026-03']);
  assert.ok(Math.abs(r[0].pct - 10) < 1e-9);
  assert.ok(Math.abs(r[1].pct + 10) < 1e-9);
});
