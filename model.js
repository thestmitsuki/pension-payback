/*
 * 回本 / BREAKEVEN — 纯计算模型
 * 零依赖 UMD：浏览器挂到 window.BreakevenModel，Node 下 module.exports。
 * 所有输入先钳制到合法区间；所有派生数字均由下列公式直接得出。
 */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.BreakevenModel = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var FIELD_ORDER = ['age', 'monthly', 'retireAge', 'pension', 'life', 'aiYears'];

  var FIELDS = Object.freeze({
    age: Object.freeze({
      key: 'age', label: '当前年龄', unit: '岁', min: 25, max: 55, step: 1, defaultValue: 30
    }),
    monthly: Object.freeze({
      key: 'monthly', label: '每月缴费', unit: '元', min: 500, max: 8000, step: 50, defaultValue: 2200
    }),
    retireAge: Object.freeze({
      key: 'retireAge', label: '退休年龄', unit: '岁', min: 50, max: 70, step: 1, defaultValue: 60
    }),
    pension: Object.freeze({
      key: 'pension', label: '退休后月领', unit: '元', min: 1000, max: 20000, step: 100, defaultValue: 4800
    }),
    life: Object.freeze({
      key: 'life', label: '预期寿命', unit: '岁', min: 60, max: 100, step: 1, defaultValue: 82
    }),
    aiYears: Object.freeze({
      key: 'aiYears', label: '距 AI 优化', unit: '年', min: 0, max: 40, step: 1, defaultValue: 8
    })
  });

  var DEFAULTS = Object.freeze({
    age: 30,
    monthly: 2200,
    retireAge: 60,
    pension: 4800,
    life: 82,
    aiYears: 8
  });

  var DEFAULT_AI_YEARS = DEFAULTS.aiYears;

  function preset(id, key, name, en, note, description, overrides) {
    var values = {};
    FIELD_ORDER.forEach(function (field) {
      values[field] = Object.prototype.hasOwnProperty.call(overrides, field)
        ? overrides[field]
        : DEFAULTS[field];
    });
    return Object.freeze({
      id: id,
      key: key,
      name: name,
      en: en,
      note: note,
      description: description,
      values: Object.freeze(values)
    });
  }

  var PRESETS = Object.freeze([
    preset(
      'standard', 'A', '标准社畜', 'THE DEFAULT', '默认六项 · 全部重置',
      '六项输入全部回到默认值：30 岁，月缴 2,200 元，60 岁退休，82 岁寿终，第 8 年被 AI 优化。',
      {}
    ),
    preset(
      'ai-early', 'B', 'AI 提前优化', 'OPTIMIZED EARLY', 'aiYears = 3',
      '保留默认值，只把被 AI 优化的时间提前到第 3 年（33 岁）。',
      { aiYears: 3 }
    ),
    preset(
      'long-life', 'C', '长命百岁', 'THE LONG GAME', 'life = 95',
      '保留默认值，只把预期寿命延长到 95 岁。',
      { life: 95 }
    ),
    preset(
      'late-retire', 'D', '延迟退休', 'RETIRE LATER', 'retireAge = 65',
      '保留默认值，只把退休年龄推迟到 65 岁。',
      { retireAge: 65 }
    )
  ]);

  /** 把任意东西读成数字；空串、null、对象、NaN 一律视为无效。 */
  function toNumber(raw) {
    var n;
    if (typeof raw === 'number') {
      n = raw;
    } else if (typeof raw === 'string') {
      var cleaned = raw.replace(/[,，\s]/g, '');
      if (cleaned === '') {
        return NaN;
      }
      n = Number(cleaned);
    } else {
      return NaN;
    }
    return Number.isFinite(n) ? n : NaN;
  }

  /** 单字段钳制：无效值回落到默认值，超界值拉到边界，统一取整。 */
  function clampValue(field, raw) {
    var def = FIELDS[field];
    if (!def) {
      throw new Error('Unknown field: ' + field);
    }
    var n = toNumber(raw);
    if (!Number.isFinite(n)) {
      n = def.defaultValue;
    }
    n = Math.min(def.max, Math.max(def.min, n));
    n = Math.round(n);
    return n === 0 ? 0 : n;
  }

  /** 返回一份完整、已钳制的新输入对象，不修改实参。 */
  function normalizeInputs(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var out = {};
    FIELD_ORDER.forEach(function (field) {
      out[field] = clampValue(field, src[field]);
    });
    return out;
  }

  function createDefaultInputs() {
    var out = {};
    FIELD_ORDER.forEach(function (field) {
      out[field] = DEFAULTS[field];
    });
    return out;
  }

  /**
   * 核心计算。返回全新对象；不读取、不修改任何外部状态。
   *
   * 公式：
   *   yearsToRetire        = max(0, retireAge - age)
   *   contributionYears    = aiYears > 0 ? min(yearsToRetire, aiYears) : yearsToRetire
   *   totalContributed     = monthly * 12 * contributionYears
   *   effectiveMonthlyPension =
   *     (aiYears > 0 && aiYears < yearsToRetire)
   *       ? pension * (contributionYears / yearsToRetire)
   *       : pension
   *   paybackYears         = totalContributed / (effectiveMonthlyPension * 12)
   *   breakevenAge         = retireAge + paybackYears
   *   shortfallYears       = life - breakevenAge
   *
   * 边界：contributionYears <= 0 时不存在回本年龄，相关字段为 null，
   * 不执行除以零，页面显示“无有效缴费 / 不具备回本条件”。
   */
  function calculate(raw) {
    var inputs = normalizeInputs(raw);
    var age = inputs.age;
    var monthly = inputs.monthly;
    var retireAge = inputs.retireAge;
    var pension = inputs.pension;
    var life = inputs.life;
    var aiYears = inputs.aiYears;

    var yearsToRetire = Math.max(0, retireAge - age);
    var contributionYears = aiYears > 0
      ? Math.min(yearsToRetire, aiYears)
      : yearsToRetire;
    var hasContribution = contributionYears > 0;

    var aiCut = aiYears > 0 && aiYears < yearsToRetire;
    var aiMode = aiYears === 0 ? 'none' : (aiCut ? 'cut' : 'after-retirement');

    var annualContribution = monthly * 12;
    var fullCareerContributed = annualContribution * yearsToRetire;
    var totalContributed = annualContribution * contributionYears;
    var missedContribution = fullCareerContributed - totalContributed;

    var effectiveMonthlyPension = aiCut
      ? pension * (contributionYears / yearsToRetire)
      : pension;
    var pensionCut = pension - effectiveMonthlyPension;
    var annualPension = effectiveMonthlyPension * 12;

    var base = {
      inputs: inputs,
      yearsToRetire: yearsToRetire,
      contributionYears: contributionYears,
      fullContributionYears: yearsToRetire,
      annualContribution: annualContribution,
      fullCareerContributed: fullCareerContributed,
      totalContributed: totalContributed,
      missedContribution: missedContribution,
      fullMonthlyPension: pension,
      effectiveMonthlyPension: effectiveMonthlyPension,
      pensionCut: pensionCut,
      annualPension: annualPension,
      aiMode: aiMode,
      aiCut: aiCut,
      aiOptimizedAge: aiCut ? age + aiYears : null,
      aiAfterRetirement: aiYears > 0 && !aiCut
    };

    if (!hasContribution) {
      return Object.assign(base, {
        status: 'no-contribution',
        hasContribution: false,
        outcome: 'none',
        paybackYears: null,
        breakevenAge: null,
        fullBenefitPaybackYears: null,
        fullBenefitBreakevenAge: null,
        delayYears: null,
        shortfallYears: null,
        surplusYears: null,
        gapYears: null,
        willBreakeven: false,
        unrecoveredAtLife: null,
        surplusReceivedByLife: null
      });
    }

    var paybackYears = totalContributed / annualPension;
    var breakevenAge = retireAge + paybackYears;

    // 账面口径：假设“只缴了 contributionYears 年，却仍按足额月领领取”。
    // 它只用于量化“折后月领”造成的回本推迟，不是不优化（aiYears = 0）的对照。
    var fullBenefitPaybackYears = totalContributed / (pension * 12);
    var fullBenefitBreakevenAge = retireAge + fullBenefitPaybackYears;
    var delayYears = aiCut ? breakevenAge - fullBenefitBreakevenAge : 0;

    var shortfallYears = life - breakevenAge;
    var surplusYears = Math.max(0, shortfallYears);
    var gapYears = Math.max(0, -shortfallYears);
    var outcome = shortfallYears > 0 ? 'surplus' : (shortfallYears < 0 ? 'gap' : 'exact');

    // 到预期寿命那一天：已经领了多少、还差多少（若寿命早于退休年龄，已领为 0，未回本即全部缴费）。
    var receivedByLife = annualPension * Math.max(0, life - retireAge);
    var unrecoveredAtLife = Math.max(0, totalContributed - receivedByLife);
    var surplusReceivedByLife = Math.max(0, receivedByLife - totalContributed);

    return Object.assign(base, {
      status: 'ok',
      hasContribution: true,
      outcome: outcome,
      paybackYears: paybackYears,
      breakevenAge: breakevenAge,
      fullBenefitPaybackYears: fullBenefitPaybackYears,
      fullBenefitBreakevenAge: fullBenefitBreakevenAge,
      delayYears: delayYears,
      shortfallYears: shortfallYears,
      surplusYears: surplusYears,
      gapYears: gapYears,
      willBreakeven: shortfallYears >= 0,
      unrecoveredAtLife: unrecoveredAtLife,
      surplusReceivedByLife: surplusReceivedByLife
    });
  }

  return {
    FIELDS: FIELDS,
    FIELD_ORDER: FIELD_ORDER.slice(),
    DEFAULTS: DEFAULTS,
    DEFAULT_AI_YEARS: DEFAULT_AI_YEARS,
    PRESETS: PRESETS,
    clampValue: clampValue,
    normalizeInputs: normalizeInputs,
    createDefaultInputs: createDefaultInputs,
    calculate: calculate
  };
});
