'use strict';

/*
 * 回本 / BREAKEVEN — 模型测试
 * 运行：node tests/model.test.js
 * 零依赖，只用 Node 内置 assert。
 */
const assert = require('node:assert/strict');
const Model = require('../model.js');

let passed = 0;
const lines = [];

function approx(actual, expected, tolerance, label) {
  assert.ok(
    typeof actual === 'number' && Number.isFinite(actual),
    `${label}: 期望有限数字，实际为 ${actual}`
  );
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `${label}: 期望约 ${expected}，实际 ${actual}`
  );
}

function hasNoNaN(value, path = 'result') {
  if (value === null) return;
  if (typeof value === 'number') {
    assert.ok(Number.isFinite(value), `${path} 出现非有限数字：${value}`);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => hasNoNaN(item, `${path}[${index}]`));
    return;
  }
  if (value && typeof value === 'object') {
    Object.keys(value).forEach((key) => hasNoNaN(value[key], `${path}.${key}`));
  }
}

function test(name, fn) {
  fn();
  passed += 1;
  lines.push(`  ✓ ${name}`);
}

/* 01 — 默认情形：30 岁，月缴 2,200，60 岁退休，82 岁寿终，第 8 年被 AI 优化 */
test('默认情形：回本年龄 73.75 岁，寿终前盈余 8.25 年', () => {
  const c = Model.calculate(Model.DEFAULTS);
  assert.equal(c.status, 'ok');
  assert.equal(c.yearsToRetire, 30);
  assert.equal(c.contributionYears, 8);
  assert.equal(c.totalContributed, 211200);
  approx(c.effectiveMonthlyPension, 1280, 1e-9, '折后月领');
  assert.equal(c.pensionCut, 3520);
  approx(c.paybackYears, 13.75, 1e-9, '回本所需年数');
  approx(c.breakevenAge, 73.75, 1e-9, '回本年龄');
  approx(c.shortfallYears, 8.25, 1e-9, '寿命差额');
  approx(c.surplusYears, 8.25, 1e-9, '盈余年数');
  assert.equal(c.gapYears, 0);
  assert.equal(c.outcome, 'surplus');
  assert.equal(c.willBreakeven, true);
  assert.equal(c.aiCut, true);
  assert.equal(c.aiMode, 'cut');
  assert.equal(c.aiOptimizedAge, 38);
  assert.equal(c.missedContribution, 580800);
  approx(c.fullBenefitBreakevenAge, 63.6666666667, 1e-6, '足额月领口径回本年龄');
  approx(c.delayYears, 10.0833333333, 1e-6, '折减导致的账面回本推迟');
  approx(c.unrecoveredAtLife, 0, 1e-9, '寿终时未回本金额');
  approx(c.surplusReceivedByLife, 8.25 * 1280 * 12, 1e-6, '寿终时多领金额');
  hasNoNaN(c);
  lines.push(
    `    → 累计缴费 ¥${c.totalContributed.toLocaleString('zh-CN')}；折后月领 ¥${c.effectiveMonthlyPension}；回本 ${c.breakevenAge.toFixed(2)} 岁；盈余 ${c.shortfallYears.toFixed(2)} 年`
  );
});

/* 02 — AI 提前优化：aiYears = 3；少缴更多、折后月领更低，但回本年龄不变 */
test('AI 提前优化（aiYears=3）：少缴 712,800，折后月领 480，回本年龄仍为 73.75 岁', () => {
  const c = Model.calculate({ ...Model.DEFAULTS, aiYears: 3 });
  assert.equal(c.contributionYears, 3);
  assert.equal(c.totalContributed, 79200);
  approx(c.effectiveMonthlyPension, 480, 1e-9, '折后月领');
  approx(c.paybackYears, 13.75, 1e-9, '回本所需年数');
  approx(c.breakevenAge, 73.75, 1e-9, '回本年龄');
  assert.equal(c.missedContribution, 712800);
  approx(c.delayYears, 12.375, 1e-9, '账面回本推迟');
  assert.equal(c.aiOptimizedAge, 33);
  assert.equal(c.outcome, 'surplus');
  // 与“不被优化”相比，回本年龄在本模型中不变（少缴与折后月领同比例缩水）
  const noAi = Model.calculate({ ...Model.DEFAULTS, aiYears: 0 });
  approx(c.breakevenAge - noAi.breakevenAge, 0, 1e-9, '较不优化情形的回本年龄差');
  assert.ok(c.totalContributed < noAi.totalContributed);
  assert.ok(c.effectiveMonthlyPension < noAi.effectiveMonthlyPension);
  hasNoNaN(c);
  lines.push(
    `    → 累计缴费 ¥${c.totalContributed.toLocaleString('zh-CN')}；折后月领 ¥${c.effectiveMonthlyPension}；少缴 ¥${c.missedContribution.toLocaleString('zh-CN')}；回本 ${c.breakevenAge.toFixed(2)} 岁`
  );
});

/* 03 — breakevenAge > life：月缴 8,000、月领 1,000、60 岁退休 */
test('回本无望：300 岁才回本，预期寿命 82 岁，缺口 218 年', () => {
  const c = Model.calculate({
    age: 30, monthly: 8000, retireAge: 60, pension: 1000, life: 82, aiYears: 0
  });
  assert.equal(c.status, 'ok');
  assert.equal(c.contributionYears, 30);
  assert.equal(c.totalContributed, 2880000);
  assert.equal(c.effectiveMonthlyPension, 1000);
  approx(c.paybackYears, 240, 1e-9, '回本所需年数');
  approx(c.breakevenAge, 300, 1e-9, '回本年龄');
  approx(c.shortfallYears, -218, 1e-9, '寿命差额');
  approx(c.gapYears, 218, 1e-9, '缺口年数');
  assert.equal(c.surplusYears, 0);
  assert.equal(c.outcome, 'gap');
  assert.equal(c.willBreakeven, false);
  approx(c.unrecoveredAtLife, 218 * 12000, 1e-6, '寿终时未回本金额');
  assert.equal(c.delayYears, 0);
  hasNoNaN(c);
  lines.push(
    `    → 回本 ${c.breakevenAge.toFixed(1)} 岁；预期寿命 ${c.inputs.life} 岁；缺口 ${c.gapYears.toFixed(1)} 年；寿终时仍差 ¥${c.unrecoveredAtLife.toLocaleString('zh-CN')}`
  );
});

/* 04 — aiYears = 0：铁饭碗，足额缴费、足额月领 */
test('铁饭碗（aiYears=0）：缴满 30 年共 792,000，月领 4,800，不折减', () => {
  const c = Model.calculate({ ...Model.DEFAULTS, aiYears: 0 });
  assert.equal(c.contributionYears, 30);
  assert.equal(c.totalContributed, 792000);
  assert.equal(c.effectiveMonthlyPension, 4800);
  assert.equal(c.pensionCut, 0);
  assert.equal(c.missedContribution, 0);
  assert.equal(c.aiCut, false);
  assert.equal(c.aiMode, 'none');
  assert.equal(c.aiOptimizedAge, null);
  approx(c.paybackYears, 13.75, 1e-9, '回本所需年数');
  approx(c.breakevenAge, 73.75, 1e-9, '回本年龄');
  approx(c.delayYears, 0, 1e-9, '账面回本推迟');
  approx(c.shortfallYears, 8.25, 1e-9, '寿命差额');
  hasNoNaN(c);
  lines.push(
    `    → 累计缴费 ¥${c.totalContributed.toLocaleString('zh-CN')}；月领 ¥${c.effectiveMonthlyPension}；回本 ${c.breakevenAge.toFixed(2)} 岁；盈余 ${c.shortfallYears.toFixed(2)} 年`
  );
});

/* 05 — retireAge <= age：无有效缴费年份，不能除零、不能出 NaN */
test('边界：退休年龄 ≤ 当前年龄时无有效缴费，回本字段为 null 且无 NaN', () => {
  const c = Model.calculate({
    age: 55, monthly: 2200, retireAge: 50, pension: 4800, life: 82, aiYears: 8
  });
  assert.equal(c.yearsToRetire, 0);
  assert.equal(c.contributionYears, 0);
  assert.equal(c.status, 'no-contribution');
  assert.equal(c.hasContribution, false);
  assert.equal(c.outcome, 'none');
  assert.equal(c.totalContributed, 0);
  assert.equal(c.missedContribution, 0);
  assert.equal(c.paybackYears, null);
  assert.equal(c.breakevenAge, null);
  assert.equal(c.delayYears, null);
  assert.equal(c.shortfallYears, null);
  assert.equal(c.surplusYears, null);
  assert.equal(c.gapYears, null);
  assert.equal(c.willBreakeven, false);
  assert.equal(c.aiCut, false);
  assert.equal(c.aiOptimizedAge, null);
  hasNoNaN(c);

  const sameAge = Model.calculate({
    age: 50, monthly: 2200, retireAge: 50, pension: 4800, life: 82, aiYears: 8
  });
  assert.equal(sameAge.status, 'no-contribution');
  assert.equal(sameAge.breakevenAge, null);
  hasNoNaN(sameAge);
  lines.push('    → 55 岁 / 50 岁退休：status = no-contribution；55 岁 / 55 岁退休同样安全');
});

/* 06 — aiYears >= yearsToRetire：优化不早于退休，视同不影响 */
test('边界：aiYears ≥ 距退休年数时视同未提前优化，不折减月领', () => {
  const c = Model.calculate({
    age: 52, monthly: 2200, retireAge: 55, pension: 4800, life: 82, aiYears: 10
  });
  assert.equal(c.yearsToRetire, 3);
  assert.equal(c.contributionYears, 3);
  assert.equal(c.totalContributed, 79200);
  assert.equal(c.aiCut, false);
  assert.equal(c.aiMode, 'after-retirement');
  assert.equal(c.aiAfterRetirement, true);
  assert.equal(c.aiOptimizedAge, null);
  assert.equal(c.effectiveMonthlyPension, 4800);
  assert.equal(c.pensionCut, 0);
  assert.equal(c.missedContribution, 0);
  approx(c.paybackYears, 1.375, 1e-9, '回本所需年数');
  approx(c.breakevenAge, 56.375, 1e-9, '回本年龄');
  assert.equal(c.delayYears, 0);

  const exactly = Model.calculate({
    age: 50, monthly: 2200, retireAge: 55, pension: 4800, life: 82, aiYears: 5
  });
  assert.equal(exactly.aiCut, false);
  assert.equal(exactly.effectiveMonthlyPension, 4800);
  assert.equal(exactly.contributionYears, 5);
  hasNoNaN(c);
  hasNoNaN(exactly);
  lines.push(
    `    → 缴 3 年、月领 ¥${c.effectiveMonthlyPension} 不折减，回本 ${c.breakevenAge.toFixed(3)} 岁；aiYears=5 恰好等于缴费期也不折减`
  );
});

/* 07 — 恰好回本：回本年龄 = 预期寿命 */
test('恰好回本：回本年龄与预期寿命相等时 outcome=exact、永不回本为 false', () => {
  const c = Model.calculate({
    age: 30, monthly: 2000, retireAge: 60, pension: 4000, life: 75, aiYears: 0
  });
  approx(c.paybackYears, 15, 1e-9, '回本所需年数');
  approx(c.breakevenAge, 75, 1e-9, '回本年龄');
  approx(c.shortfallYears, 0, 1e-9, '寿命差额');
  assert.equal(c.outcome, 'exact');
  assert.equal(c.willBreakeven, true);
  assert.equal(c.surplusYears, 0);
  assert.equal(c.gapYears, 0);
  assert.equal(c.unrecoveredAtLife, 0);
  assert.equal(c.surplusReceivedByLife, 0);
  hasNoNaN(c);
  lines.push('    → 75.00 岁回本，75 岁寿终：exact / 0 年盈余 / 0 年缺口');
});

/* 08 — 预期寿命早于退休年龄：还没开始领，未回本金额就是全部缴费 */
test('预期寿命早于退休年龄：未回本金额等于全部缴费，不按缺口年数重复放大', () => {
  const c = Model.calculate({
    age: 30, monthly: 2200, retireAge: 70, pension: 4800, life: 60, aiYears: 0
  });
  assert.equal(c.status, 'ok');
  assert.equal(c.contributionYears, 40);
  assert.equal(c.totalContributed, 1056000);
  approx(c.breakevenAge, 88.3333333333, 1e-6, '回本年龄');
  approx(c.gapYears, 28.3333333333, 1e-6, '缺口年数');
  assert.equal(c.unrecoveredAtLife, 1056000);
  assert.equal(c.surplusReceivedByLife, 0);
  assert.ok(c.unrecoveredAtLife < c.gapYears * c.annualPension, '缺口年数×年领 会包含退休前年份，不应作为寿终未回本金');
  hasNoNaN(c);
  lines.push(
    `    → 预期寿命 ${c.inputs.life} 岁早于退休 ${c.inputs.retireAge} 岁：寿终未回本 ¥${c.unrecoveredAtLife.toLocaleString('zh-CN')}（= 全部缴费），gap = ${c.gapYears.toFixed(2)} 年`
  );
});

/* 09 — 异常与极端输入钳制 */
test('异常输入钳制：越界、空串、字母、负数、带千分位字符串全部安全', () => {
  const c = Model.calculate({
    age: -12,
    monthly: 'abc',
    retireAge: 999,
    pension: '12,000',
    life: '',
    aiYears: -3
  });
  assert.deepEqual(c.inputs, {
    age: 25,
    monthly: 2200,
    retireAge: 70,
    pension: 12000,
    life: 82,
    aiYears: 0
  });
  assert.equal(c.status, 'ok');
  approx(c.yearsToRetire, 45, 1e-9, '距退休年数');
  assert.equal(c.contributionYears, 45);
  assert.equal(c.effectiveMonthlyPension, 12000);
  hasNoNaN(c);

  assert.equal(Model.clampValue('monthly', 1e9), 8000);
  assert.equal(Model.clampValue('monthly', 2200.6), 2201);
  assert.equal(Model.clampValue('monthly', null), 2200);
  assert.equal(Model.clampValue('age', undefined), 30);
  assert.equal(Model.clampValue('age', { value: 30 }), 30);
  assert.equal(Model.clampValue('age', []), 30);
  assert.deepEqual(Model.normalizeInputs(null), Model.DEFAULTS);
  assert.deepEqual(Model.normalizeInputs('not-an-object'), Model.DEFAULTS);
  assert.throws(() => Model.clampValue('nope', 1), /Unknown field/);
  lines.push('    → 输出 inputs = { age:25, monthly:2200, retireAge:70, pension:12000, life:82, aiYears:0 }');
});

/* 09 — 预设完整性 */
test('情景预设：标准社畜即默认；其余预设只改一个变量；全部可计算且无 NaN', () => {
  assert.equal(Model.PRESETS.length, 4);
  const [standard, early, longLife, lateRetire] = Model.PRESETS;
  assert.deepEqual({ ...standard.values }, { ...Model.DEFAULTS });
  assert.equal(early.values.aiYears, 3);
  assert.equal(longLife.values.life, 95);
  assert.equal(lateRetire.values.retireAge, 65);
  assert.equal(early.values.age, 30);
  assert.equal(longLife.values.aiYears, 8);
  Model.PRESETS.forEach((preset) => {
    const c = Model.calculate(preset.values);
    hasNoNaN(c);
    assert.equal(c.status, 'ok');
    assert.deepEqual(c.inputs, { ...preset.values });
  });
  assert.equal(Object.isFrozen(Model.DEFAULTS), true);
  assert.equal(Object.isFrozen(Model.PRESETS[0].values), true);
  lines.push('    → A 标准社畜（默认） / B AI 提前优化 aiYears=3 / C 长命百岁 life=95 / D 延迟退休 retireAge=65');
});

/* 10 — 确定性随机巡检：大量组合验证恒等式、值域与无 NaN */
test('随机巡检：2,000 组合法输入满足恒等式且无 NaN / 除零', () => {
  let seed = 20261218;
  function nextRandom() {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function pick(field) {
    const def = Model.FIELDS[field];
    return def.min + Math.floor(nextRandom() * (def.max - def.min + 1));
  }
  let edgeCount = 0;
  let gapCount = 0;
  let cutCount = 0;
  let earlyLifeCount = 0;
  for (let i = 0; i < 2000; i += 1) {
    const input = {
      age: pick('age'), monthly: pick('monthly'), retireAge: pick('retireAge'),
      pension: pick('pension'), life: pick('life'), aiYears: pick('aiYears')
    };
    const c = Model.calculate(input);
    hasNoNaN(c);
    assert.ok(c.yearsToRetire >= 0);
    assert.ok(c.contributionYears >= 0 && c.contributionYears <= c.yearsToRetire);
    assert.ok(c.yearsToRetire <= 45);
    if (c.status === 'no-contribution') {
      edgeCount += 1;
      assert.equal(c.yearsToRetire, 0);
      assert.equal(c.totalContributed, 0);
      assert.equal(c.paybackYears, null);
      assert.equal(c.breakevenAge, null);
      assert.equal(c.willBreakeven, false);
      continue;
    }
    approx(c.totalContributed, c.inputs.monthly * 12 * c.contributionYears, 1e-6, '累计缴费恒等式');
    approx(c.effectiveMonthlyPension * 12, c.annualPension, 1e-6, '年领恒等式');
    assert.ok(c.effectiveMonthlyPension > 0);
    approx(c.paybackYears, c.totalContributed / (c.effectiveMonthlyPension * 12), 1e-9, '回本年数恒等式');
    approx(c.breakevenAge, c.inputs.retireAge + c.paybackYears, 1e-9, '回本年龄恒等式');
    approx(c.shortfallYears, c.inputs.life - c.breakevenAge, 1e-9, '寿命差额恒等式');
    approx(c.surplusYears - c.gapYears, c.shortfallYears, 1e-9, '盈余/缺口恒等式');
    assert.equal(c.willBreakeven, c.breakevenAge <= c.inputs.life);
    assert.equal(['surplus', 'gap', 'exact'].includes(c.outcome), true);
    assert.ok(c.totalContributed > 0);
    assert.ok(c.totalContributed <= c.fullCareerContributed + 1e-6);
    assert.ok(c.missedContribution >= -1e-6);
    assert.ok(c.pensionCut >= 0);
    assert.ok(c.delayYears >= 0);
    const receivedByLife = c.annualPension * Math.max(0, c.inputs.life - c.inputs.retireAge);
    approx(c.unrecoveredAtLife, Math.max(0, c.totalContributed - receivedByLife), 1e-6, '寿终未回本金');
    approx(c.surplusReceivedByLife, Math.max(0, receivedByLife - c.totalContributed), 1e-6, '寿终多领金额');
    if (c.inputs.life < c.inputs.retireAge) earlyLifeCount += 1;
    if (c.outcome === 'gap') gapCount += 1;
    if (c.aiCut) {
      cutCount += 1;
      approx(
        c.effectiveMonthlyPension,
        c.inputs.pension * (c.contributionYears / c.yearsToRetire),
        1e-9,
        '折后月领公式'
      );
    } else {
      assert.equal(c.effectiveMonthlyPension, c.inputs.pension);
      assert.equal(c.delayYears, 0);
    }
  }
  assert.ok(edgeCount > 0, '随机样本应覆盖无有效缴费边界');
  assert.ok(gapCount > 0, '随机样本应覆盖回本无望情形');
  assert.ok(cutCount > 0, '随机样本应覆盖 AI 折减情形');
  assert.ok(earlyLifeCount > 0, '随机样本应覆盖寿命早于退休年龄情形');
  lines.push(`    → 2,000 组：无有效缴费 ${edgeCount} 组，回本无望 ${gapCount} 组，AI 折减 ${cutCount} 组，寿命早于退休 ${earlyLifeCount} 组，全部通过`);
});

/* 11 — 纯函数：不修改入参，重复调用结果一致 */
test('纯函数：不修改入参，重复调用结果一致', () => {
  const raw = { age: 41, monthly: 3600, retireAge: 63, pension: 7200, life: 88, aiYears: 5 };
  const snapshot = JSON.stringify(raw);
  const first = Model.calculate(raw);
  const second = Model.calculate(raw);
  assert.equal(JSON.stringify(raw), snapshot);
  assert.deepEqual(first, second);
  assert.notEqual(first.inputs, raw);
  const changed = Model.calculate({ ...raw, aiYears: 0 });
  assert.notDeepEqual(first, changed);
});

const summary = [
  '回本 / BREAKEVEN — 模型测试',
  `Node ${process.version}`,
  ...lines,
  '',
  `通过 ${passed} 项，失败 0 项。`
].join('\n');

console.log(summary);
