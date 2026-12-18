/*
 * 回本 / BREAKEVEN — 界面、图表、情景、命运账单与 Canvas 海报
 * 零依赖；依赖 model.js 暴露的 window.BreakevenModel。
 */
(function () {
  'use strict';

  var Model = window.BreakevenModel;
  if (!Model) {
    var fallback = document.getElementById('result-sub');
    if (fallback) fallback.textContent = '模型脚本未能加载。请确认 model.js 与 index.html 位于同一目录。';
    if (window.console) console.error('BreakevenModel missing: model.js should load before app.js');
    return;
  }

  /* ======================================================================
     常量与工具
     ====================================================================== */

  var FIELDS = Model.FIELDS;
  var FIELD_ORDER = Model.FIELD_ORDER;
  var PRESETS = Model.PRESETS;
  var DEFAULTS = Model.DEFAULTS;
  var DEFAULT_AI_YEARS = Model.DEFAULT_AI_YEARS;

  var UNIT = {
    age: '岁',
    monthly: '元/月',
    retireAge: '岁',
    pension: '元/月',
    life: '岁',
    aiYears: '年'
  };

  var COLORS = {
    bone: '#f2ecdf',
    bone2: '#d5cec0',
    muted: '#a3a295',
    faint: '#858a82',
    amber: '#dca35c',
    amberHi: '#f0c485',
    emerald: '#3ecfa4',
    emeraldHi: '#86ecc9',
    alert: '#e65c4f',
    alertHi: '#ff8b7d',
    bg: '#070908'
  };

  var SANS_CANVAS = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", "Hiragino Sans GB", sans-serif';
  var SERIF_CANVAS = '"Times New Roman", "Songti SC", "STSong", "SimSun", "Noto Serif SC", Georgia, serif';
  var MONO_CANVAS = '"Cascadia Mono", "Consolas", "SFMono-Regular", Menlo, "Courier New", monospace';

  var CHART_AGE_MAX = 105;
  var POSTER = {
    W: 1080,
    H: 1440,
    sealX: 858,
    sealY: 1140,
    sealR: 101
  };

  var nf0 = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 });
  var nf1 = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  var nfPct = new Intl.NumberFormat('zh-CN', { style: 'percent', maximumFractionDigits: 0 });

  var motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  var reduceMotion = motionQuery.matches;

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var clamp = function (v, lo, hi) { return Math.min(hi, Math.max(lo, v)); };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var easeOutCubic = function (t) { return 1 - Math.pow(1 - t, 3); };
  var easeInOutCubic = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  function fmt1(v) {
    return Number.isFinite(v) ? nf1.format(v) : '—';
  }

  function fmtInt(v) {
    return Number.isFinite(v) ? nf0.format(Math.round(v)) : '—';
  }

  /** 金额：结果格与提示统一用整元 + 千分位；大额叙述用“万”。 */
  function cny(v, opts) {
    if (!Number.isFinite(v)) return '—';
    var abs = Math.abs(v);
    var body = '¥' + nf0.format(Math.round(abs));
    if (v < 0) return '−' + body;
    if (opts && opts.signed && v > 0) return '+' + body;
    return body;
  }

  function wan(v) {
    if (!Number.isFinite(v)) return '—';
    var abs = Math.abs(v) / 10000;
    return (v < 0 ? '−' : '') + '¥' + nf1.format(abs) + ' 万';
  }

  function years(v) {
    return Number.isFinite(v) ? nf1.format(v) + ' 年' : '—';
  }

  function pct(ratio) {
    return Number.isFinite(ratio) ? nfPct.format(ratio) : '—';
  }

  function tlAge(v) {
    return Number.isInteger(v) ? fmtInt(v) : fmt1(v);
  }

  function signedYears(v) {
    if (!Number.isFinite(v)) return '—';
    if (v > 0) return '+' + nf1.format(v) + ' 年';
    if (v < 0) return '−' + nf1.format(Math.abs(v)) + ' 年';
    return '±0.0 年';
  }

  /** 年龄显示：整数不带小数，非整数保留一位（AI 优化年龄、时间轴等）。 */
  function ageShort(v) {
    if (!Number.isFinite(v)) return '—';
    return Number.isInteger(v) ? fmtInt(v) : fmt1(v);
  }

  function ageText(v) {
    return Number.isFinite(v) ? ageShort(v) + ' 岁' : '—';
  }

  /** 坐标轴取整：把最大值抬到 1 / 1.2 / 1.5 / 2 / 2.5 / 3 / 4 / 5 / 6 / 8 / 10 × 10^n。 */
  function niceMax(v) {
    if (!(v > 0)) return 1;
    var exp = Math.floor(Math.log10(v));
    var f = v / Math.pow(10, exp);
    var steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    var nf = 10;
    for (var i = 0; i < steps.length; i += 1) {
      if (f <= steps[i] + 1e-9) { nf = steps[i]; break; }
    }
    return nf * Math.pow(10, exp);
  }

  /** 坐标轴金额：一万以上以“万”为单位，否则整元。 */
  function axisMoney(v) {
    if (Math.abs(v) < 0.5) return '0';
    if (Math.abs(v) >= 10000) {
      var w = Math.round((v / 10000) * 10) / 10;
      return '¥' + (Number.isInteger(w) ? nf0.format(w) : nf1.format(w)) + '万';
    }
    return '¥' + nf0.format(Math.round(v));
  }

  function getToday() {
    var d = new Date();
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return { dot: y + '.' + m + '.' + day, iso: y + '-' + m + '-' + day, year: String(y) };
  }

  function sameInputs(a, b) {
    if (!a || !b) return false;
    return FIELD_ORDER.every(function (k) { return a[k] === b[k]; });
  }

  function activePresetFor(inputs) {
    for (var i = 0; i < PRESETS.length; i += 1) {
      if (sameInputs(inputs, PRESETS[i].values)) return PRESETS[i].id;
    }
    return null;
  }

  function billNoFor(calc) {
    var i = calc.inputs;
    var seed = (2026 + i.age * 37 + i.retireAge * 53 + i.monthly * 7 + Math.round(i.pension / 10) * 11 + i.life * 13 + i.aiYears * 17) % 10000;
    return 'YK-2026-' + String(seed).padStart(4, '0');
  }

  function safeFileName(name) {
    var clean = String(name || '').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
    return clean || '匿名';
  }

  /* ======================================================================
     DOM 引用与状态
     ====================================================================== */

  var els = {
    page: document.getElementById('page'),
    todayLabel: document.getElementById('today-label'),
    yearNow: document.getElementById('year-now'),
    tickerGroups: $$('[data-ticker-group]'),
    resultCard: document.getElementById('result-card'),
    resultLabelZh: document.getElementById('result-label-zh'),
    resultLabelEn: document.getElementById('result-label-en'),
    statusChip: document.getElementById('status-chip'),
    statusText: document.getElementById('status-text'),
    resultValue: document.getElementById('result-value'),
    resultUnit: document.getElementById('result-unit'),
    resultSub: document.getElementById('result-sub'),
    aiTag: document.getElementById('ai-tag'),
    figPaid: document.getElementById('fig-paid'),
    figPaidSub: document.getElementById('fig-paid-sub'),
    figMonthly: document.getElementById('fig-monthly'),
    figMonthlySub: document.getElementById('fig-monthly-sub'),
    figPayback: document.getElementById('fig-payback'),
    figPaybackSub: document.getElementById('fig-payback-sub'),
    figMarginCell: document.getElementById('fig-margin-cell'),
    figMargin: document.getElementById('fig-margin'),
    figMarginSub: document.getElementById('fig-margin-sub'),
    figAiCell: document.getElementById('fig-ai-cell'),
    figAi: document.getElementById('fig-ai'),
    figAiSub: document.getElementById('fig-ai-sub'),
    verdictLead: document.getElementById('verdict-lead'),
    verdictCoda: document.getElementById('verdict-coda'),
    verdictSign: document.getElementById('verdict-sign'),
    aiNote: document.getElementById('ai-note'),
    timelineList: document.getElementById('timeline-list'),
    timelineNote: document.getElementById('timeline-note'),
    presets: document.getElementById('presets'),
    resetBtn: document.getElementById('reset-btn'),
    liveRegion: document.getElementById('live-region'),
    assumptionDetails: document.getElementById('assumption-details'),
    bounceAura: document.getElementById('aura'),
    scrollProgress: document.getElementById('scroll-progress'),
    modal: document.getElementById('bill-modal'),
    billDialog: document.getElementById('bill-dialog'),
    billClose: document.getElementById('bill-close'),
    billBarNo: document.getElementById('bill-bar-no'),
    billName: document.getElementById('bill-name'),
    billDownload: document.getElementById('bill-download'),
    billCopy: document.getElementById('bill-copy'),
    billStatus: document.getElementById('bill-status'),
    copyFallback: document.getElementById('copy-fallback'),
    copyText: document.getElementById('copy-text'),
    billFactAge: document.getElementById('bill-fact-age'),
    billFactPaid: document.getElementById('bill-fact-paid'),
    billFactMonthly: document.getElementById('bill-fact-monthly'),
    billFactMargin: document.getElementById('bill-fact-margin'),
    billFormulaText: document.getElementById('bill-formula-text'),
    posterCanvas: document.getElementById('poster-canvas'),
    billSeal: document.getElementById('bill-seal')
  };

  var fields = {};
  FIELD_ORDER.forEach(function (key) {
    var wrap = document.querySelector('.field[data-field="' + key + '"]');
    fields[key] = {
      wrap: wrap,
      input: document.getElementById('in-' + key),
      range: document.getElementById('range-' + key),
      hint: document.getElementById('hint-' + key),
      stepBtns: wrap ? $$('.stepper__btn', wrap) : []
    };
  });

  var state = {
    inputs: Model.createDefaultInputs(),
    calc: null,
    activePresetId: 'standard',
    tweenRaf: 0,
    tweenTarget: null,
    announceTimer: 0,
    lastAnnounce: '',
    verdict: null,
    aiNote: '',
    comparison: null,
    name: '',
    billOpen: false,
    lastFocused: null,
    downloading: false,
    posterRaf: 0,
    lastFacts: null
  };

  /* ======================================================================
     文案与判断
     ====================================================================== */

  /** AI 情形的精确对照：与 aiYears=0 比，或与默认第 8 年比。 */
  function aiComparison(calc) {
    var input = calc.inputs;
    if (calc.status !== 'ok') {
      return { kind: 'no-contribution' };
    }
    if (calc.aiCut) {
      var noAi = Model.calculate(Object.assign({}, input, { aiYears: 0 }));
      return {
        kind: 'cut',
        baseline: noAi,
        extraContributed: noAi.totalContributed - calc.totalContributed,
        extraMonthly: noAi.effectiveMonthlyPension - calc.effectiveMonthlyPension,
        deltaBreakeven: calc.breakevenAge - noAi.breakevenAge
      };
    }
    if (input.aiYears === 0) {
      var baseline = Model.calculate(Object.assign({}, input, { aiYears: DEFAULT_AI_YEARS }));
      if (baseline.aiCut) {
        return {
          kind: 'none',
          baseline: baseline,
          extraContributed: calc.totalContributed - baseline.totalContributed,
          extraMonthly: calc.effectiveMonthlyPension - baseline.effectiveMonthlyPension,
          deltaBreakeven: calc.breakevenAge - baseline.breakevenAge
        };
      }
      return { kind: 'none-same', baseline: baseline };
    }
    return { kind: 'after-retirement', baseline: Model.calculate(Object.assign({}, input, { aiYears: 0 })) };
  }

  function buildVerdict(calc, cmp) {
    var i = calc.inputs;
    var be, lf, gp, sp, lead, coda, sign;

    if (calc.status === 'no-contribution') {
      return {
        lead: '从现在到退休没有一年有效缴费（退休年龄 ' + i.retireAge + ' 岁，当前 ' + i.age + ' 岁）。模型没有除以零，只是拒绝为你编一个回本年龄。',
        coda: '把退休年龄调到当前年龄之后，或者承认自己已经退休——账单不会替你选。',
        sign: '— 精算师（拒绝除以零）'
      };
    }

    be = fmt1(calc.breakevenAge);
    lf = fmt1(calc.inputs.life);

    if (calc.outcome === 'gap') {
      gp = fmt1(calc.gapYears);
      if (calc.gapYears <= 5) {
        lead = '你将在 ' + be + ' 岁回本，但预期寿命是 ' + lf + ' 岁。好消息：只差 ' + gp + ' 年。坏消息：那 ' + gp + ' 年属于另一个世界。';
      } else if (calc.gapYears <= 15) {
        lead = '你将在 ' + be + ' 岁回本，预期寿命停在 ' + lf + ' 岁。缺口 ' + gp + ' 年——一笔要等下辈子才能兑现的分期。';
      } else {
        lead = '你将在 ' + be + ' 岁回本，比预期寿命晚 ' + gp + ' 年。这部分不是养老金，是留给下一代的债权。';
      }
    } else if (calc.outcome === 'exact') {
      lead = '你将在 ' + be + ' 岁回本，预期寿命也是 ' + lf + ' 岁。一天不多，一天不少：账单结清，人刚好下班。';
    } else {
      sp = fmt1(calc.surplusYears);
      if (calc.surplusYears <= 10) {
        var months = Math.round(calc.surplusYears * 12);
        lead = '你将在 ' + be + ' 岁回本，预期寿命是 ' + lf + ' 岁。盈余 ' + sp + ' 年——按折后月领，那是 ' + months + ' 个月的养老金，约 ' + wan(calc.annualPension * calc.surplusYears) + '。';
      } else if (calc.surplusYears <= 20) {
        lead = '你将在 ' + be + ' 岁回本，预期寿命是 ' + lf + ' 岁。盈余 ' + sp + ' 年：足够把年轻时没空做的事做一遍，也足够精算师把预算改小一点。';
      } else {
        lead = '你将在 ' + be + ' 岁回本，预期寿命是 ' + lf + ' 岁。盈余 ' + sp + ' 年——你不仅回本，还顺手把精算表活成了一个笑话。';
      }
    }

    if (calc.aiCut) {
      coda = 'AI 在 ' + ageText(calc.aiOptimizedAge) + '替你省下了 ' + wan(calc.missedContribution) + ' 的缴费，也顺手替你省下了每月 ' + cny(calc.pensionCut) + ' 的养老金。';
      sign = '— 精算师（正在被优化）';
    } else if (calc.aiMode === 'none') {
      if (cmp.kind === 'none') {
        coda = '铁饭碗模式：假设 AI 不会来。回本年龄没变，变的是你多缴了 ' + wan(cmp.extraContributed) + '，换回每月多领 ' + cny(cmp.extraMonthly) + '——只要你能活到回本。';
      } else {
        coda = '铁饭碗模式：AI 没有来，但缴费期本来就不足 ' + DEFAULT_AI_YEARS + ' 年，默认剧本也优化不到你——数字完全一样。';
      }
      sign = '— 精算师（暂时安全）';
    } else {
      coda = 'AI 排在第 ' + i.aiYears + ' 年，不早于退休（' + i.retireAge + ' 岁）——它来的时候，你已经在领钱了。';
      sign = '— 精算师（已退休）';
    }

    return { lead: lead, coda: coda, sign: sign };
  }

  function aiNoteFor(calc, cmp) {
    var i = calc.inputs;
    if (cmp.kind === 'no-contribution') {
      return '无有效缴费年份，AI 参数不参与本次测算。';
    }
    if (cmp.kind === 'cut') {
      return '相对不优化（aiYears = 0）：少缴 ' + wan(cmp.extraContributed) + '、每月少领 ' + cny(cmp.extraMonthly) + '；回本年龄不变，仍为 ' + fmt1(calc.breakevenAge) + ' 岁。若按“少缴仍足额月领”的账面口径，回本推迟 ' + fmt1(calc.delayYears) + ' 年。';
    }
    if (cmp.kind === 'none') {
      return '铁饭碗模式（aiYears = 0）：与默认第 8 年被优化相比，多缴 ' + wan(cmp.extraContributed) + '、每月多领 ' + cny(cmp.extraMonthly) + '；回本年龄不变，仍为 ' + fmt1(calc.breakevenAge) + ' 岁。按本模型，AI 优化不改变回本年龄，只改变缴费与月领的绝对金额。';
    }
    if (cmp.kind === 'none-same') {
      return '铁饭碗模式（aiYears = 0）：AI 不介入。距退休只有 ' + i.retireAge - i.age + ' 年，默认的第 ' + DEFAULT_AI_YEARS + ' 年优化本来就不会发生，结果与默认相同。';
    }
    return 'AI 排在第 ' + i.aiYears + ' 年，不早于距退休的 ' + calc.yearsToRetire + ' 年：不触发折减，按缴满 ' + calc.yearsToRetire + ' 年、足额月领 ' + cny(i.pension) + ' 计算。';
  }

  function aiTagHTML(calc, cmp) {
    if (calc.status !== 'ok') {
      return '<span class="tag tag--muted"><span class="tag__dot" aria-hidden="true"></span>无有效缴费 · AI 参数暂不参与</span>';
    }
    if (calc.aiCut) {
      return '<span class="tag tag--alert"><span class="tag__dot" aria-hidden="true"></span>' + ageText(calc.aiOptimizedAge) + '被 AI 优化 · 折后月领 ' + cny(calc.effectiveMonthlyPension) + '</span>';
    }
    if (calc.aiMode === 'none') {
      if (cmp.kind === 'none') {
        return '<span class="tag tag--safe"><span class="tag__dot" aria-hidden="true"></span>铁饭碗模式 · 较默认多缴 ' + wan(cmp.extraContributed) + '、多领 ' + cny(cmp.extraMonthly) + '/月</span>';
      }
      return '<span class="tag tag--safe"><span class="tag__dot" aria-hidden="true"></span>铁饭碗模式 · 与默认相同（缴费期不足 ' + DEFAULT_AI_YEARS + ' 年）</span>';
    }
    return '<span class="tag tag--amber"><span class="tag__dot" aria-hidden="true"></span>AI 第 ' + calc.inputs.aiYears + ' 年才来 · 不早于退休，视同不折减</span>';
  }

  function fieldHint(key, calc) {
    var i = calc.inputs;
    switch (key) {
      case 'age':
        if (calc.yearsToRetire > 0) return '距退休 ' + fmtInt(calc.yearsToRetire) + ' 年';
        return i.retireAge === i.age ? '恰好到退休年龄' : '已超过退休年龄';
      case 'monthly':
        return '个人 + 单位 · 年缴 ' + cny(calc.annualContribution);
      case 'retireAge':
        if (calc.yearsToRetire > 0) return '缴费期 ' + fmtInt(calc.yearsToRetire) + ' 年';
        return i.retireAge === i.age ? '等于当前年龄 · 无缴费期' : '早于当前年龄 · 无缴费期';
      case 'pension':
        if (calc.aiCut) return '名义年领 ' + cny(i.pension * 12) + ' · 折至 ' + pct(calc.effectiveMonthlyPension / i.pension);
        return '名义年领 ' + cny(i.pension * 12);
      case 'life':
        if (i.life > i.retireAge) return '退休后 ' + fmt1(i.life - i.retireAge) + ' 年';
        if (i.life === i.retireAge) return '与退休同一年';
        return '早于退休 ' + fmt1(i.retireAge - i.life) + ' 年';
      case 'aiYears':
        if (i.aiYears === 0) return '0 = 铁饭碗 · 不会被优化';
        if (calc.yearsToRetire <= 0) return '缴费期已结束 · 不参与折减';
        if (calc.aiCut) return '第 ' + i.aiYears + ' 年 · ' + fmtInt(i.age + i.aiYears) + ' 岁被优化';
        return '第 ' + i.aiYears + ' 年 · 不早于退休';
      default:
        return '';
    }
  }

  function rangeValueText(key, value, hint, calc) {
    var unit = UNIT[key];
    var base;
    if (key === 'aiYears') {
      base = value + ' 年';
    } else if (key === 'monthly' || key === 'pension') {
      base = fmtInt(value) + ' ' + unit;
    } else {
      base = fmtInt(value) + ' ' + unit;
    }
    return base + '，' + hint;
  }

  function chartAriaLabel(calc) {
    if (calc.status !== 'ok') {
      return '累计缴费与累计领取曲线图：当前无有效缴费，无法绘制曲线，也不存在回本点。';
    }
    var parts = [];
    parts.push(calc.inputs.age + ' 岁起缴费，共缴 ' + fmt1(calc.contributionYears) + ' 年');
    if (calc.aiCut) {
      parts.push(ageText(calc.aiOptimizedAge) + '被 AI 优化，累计缴费 ' + cny(calc.totalContributed));
    } else {
      parts.push('累计缴费 ' + cny(calc.totalContributed));
    }
    parts.push(calc.inputs.retireAge + ' 岁退休，折后月领 ' + cny(calc.effectiveMonthlyPension));
    if (calc.outcome === 'gap') {
      parts.push(fmt1(calc.breakevenAge) + ' 岁才回本，晚于预期寿命 ' + calc.inputs.life + ' 岁，缺口 ' + fmt1(calc.gapYears) + ' 年');
    } else if (calc.outcome === 'exact') {
      parts.push(fmt1(calc.breakevenAge) + ' 岁回本，与预期寿命持平');
    } else {
      parts.push(fmt1(calc.breakevenAge) + ' 岁回本，预期寿命 ' + calc.inputs.life + ' 岁，盈余 ' + fmt1(calc.surplusYears) + ' 年');
    }
    if (calc.breakevenAge > CHART_AGE_MAX) {
      parts.push('回本点超出图表上限 ' + CHART_AGE_MAX + ' 岁');
    }
    return '累计缴费与累计领取曲线图：' + parts.join('；') + '。聚焦后可用左右方向键逐岁读取。';
  }

  function snapshotFromCalc(calc) {
    var ok = calc.status === 'ok';
    return {
      valid: ok,
      start: calc.inputs.age,
      retire: calc.inputs.retireAge,
      life: calc.inputs.life,
      annualPaid: calc.annualContribution,
      paidEnd: ok ? calc.inputs.age + calc.contributionYears : calc.inputs.age,
      totalPaid: calc.totalContributed,
      annualBenefit: calc.annualPension,
      breakeven: ok ? calc.breakevenAge : null,
      aiAge: calc.aiCut ? calc.aiOptimizedAge : null,
      aiAlpha: calc.aiCut ? 1 : 0
    };
  }

  /* ======================================================================
     渲染：输入、主结果、读数格、判词、ticker、时间轴
     ====================================================================== */

  function syncPresetButtons() {
    if (!els.presets) return;
    $$('.preset', els.presets).forEach(function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-preset') === state.activePresetId ? 'true' : 'false');
    });
  }

  function renderControls(calc, updatePreset) {
    var inputs = calc.inputs;
    FIELD_ORDER.forEach(function (key) {
      var f = fields[key];
      if (!f || !f.input || !f.range) return;
      var def = FIELDS[key];
      var hint = fieldHint(key, calc);

      f.wrap.classList.remove('is-invalid');
      f.input.removeAttribute('aria-invalid');
      f.hint.textContent = hint;

      // 正在输入的字段不要被重写，避免光标跳动
      var activeSame = document.activeElement === f.input && Number(f.input.value) === inputs[key];
      if (!activeSame) {
        f.input.value = String(inputs[key]);
      }

      f.range.value = String(inputs[key]);
      var percent = ((inputs[key] - def.min) / (def.max - def.min)) * 100;
      f.range.style.setProperty('--pct', percent.toFixed(2) + '%');
      f.range.setAttribute('aria-valuetext', rangeValueText(key, inputs[key], hint, calc));

      f.stepBtns.forEach(function (btn) {
        var delta = Number(btn.getAttribute('data-step'));
        var atEdge = (delta < 0 && inputs[key] <= def.min) || (delta > 0 && inputs[key] >= def.max);
        btn.setAttribute('aria-disabled', atEdge ? 'true' : 'false');
      });
    });

    if (updatePreset !== false && !state.tweenRaf) {
      state.activePresetId = activePresetFor(inputs);
      syncPresetButtons();
    }
  }

  function renderResult(calc, cmp) {
    var card = els.resultCard;
    var sub = '';
    var tone = 'ok';
    var labelZh, labelEn, value, unitHidden, statusText, stateName;

    if (calc.status !== 'ok') {
      stateName = 'none';
      tone = 'none';
      labelZh = '无解';
      labelEn = '/ NO SOLUTION';
      value = '无解';
      unitHidden = true;
      statusText = '不具备回本条件';
      sub = '从现在到退休没有<strong class="is-alert">有效缴费年份</strong>（退休年龄 ' + calc.inputs.retireAge + ' 岁 ≤ 当前年龄 ' + calc.inputs.age + ' 岁），模型拒绝除以零。';
    } else if (calc.outcome === 'gap') {
      stateName = 'late';
      tone = 'late';
      labelZh = '回本无望';
      labelEn = '/ NO PAYBACK IN THIS LIFE';
      value = '不回本';
      unitHidden = true;
      statusText = '缺口 ' + years(calc.gapYears);
      sub = '按当前假设，回本年龄为 <strong>' + fmt1(calc.breakevenAge) + ' 岁</strong>，比预期寿命 ' + fmt1(calc.inputs.life) + ' 岁晚 <strong class="is-alert">' + years(calc.gapYears) + '</strong>。';
    } else {
      stateName = 'ok';
      labelZh = '回本年龄';
      labelEn = '/ BREAKEVEN AGE';
      value = fmt1(calc.breakevenAge);
      unitHidden = false;
      if (calc.outcome === 'exact') {
        tone = 'exact';
        statusText = '恰好回本';
        sub = calc.inputs.retireAge + ' 岁退休，约 <strong>' + years(calc.paybackYears) + '</strong>后回本；预期寿命也是 ' + fmt1(calc.inputs.life) + ' 岁——一天不多，一天不少。';
      } else {
        tone = 'ok';
        statusText = '寿终前 ' + years(calc.surplusYears) + '回本';
        sub = calc.inputs.retireAge + ' 岁退休，约 <strong>' + years(calc.paybackYears) + '</strong>后回本；预期寿命 ' + fmt1(calc.inputs.life) + ' 岁，<strong class="is-ok">盈余 ' + years(calc.surplusYears) + '</strong>。';
      }
    }

    card.setAttribute('data-state', stateName);
    card.setAttribute('data-tone', tone);
    els.resultLabelZh.textContent = labelZh;
    els.resultLabelEn.textContent = labelEn;
    els.resultValue.textContent = value;
    els.resultUnit.hidden = unitHidden;
    if (!unitHidden) els.resultUnit.textContent = '岁';
    els.statusChip.setAttribute('data-tone', tone);
    els.statusText.textContent = statusText;
    els.resultSub.innerHTML = sub;
    els.aiTag.innerHTML = aiTagHTML(calc, cmp);
  }

  function renderFigures(calc, cmp) {
    var i = calc.inputs;
    var ok = calc.status === 'ok';

    // 01 累计缴费
    els.figPaid.textContent = cny(calc.totalContributed);
    if (!ok) {
      els.figPaidSub.textContent = '没有有效缴费年份';
    } else if (calc.contributionYears < calc.yearsToRetire) {
      els.figPaidSub.textContent = '按 ' + fmtInt(calc.contributionYears) + ' 年缴费 · 缴满 ' + fmtInt(calc.yearsToRetire) + ' 年：' + cny(calc.fullCareerContributed);
    } else {
      els.figPaidSub.textContent = '每年 ' + cny(calc.annualContribution) + ' · 缴满 ' + fmtInt(calc.yearsToRetire) + ' 年';
    }

    // 02 折后月领
    if (!ok) {
      els.figMonthly.textContent = '—';
      els.figMonthlySub.textContent = '无有效缴费，月领不参与计算';
    } else if (calc.aiCut) {
      els.figMonthly.textContent = cny(calc.effectiveMonthlyPension);
      els.figMonthlySub.textContent = '名义月领 ' + cny(i.pension) + ' · 折至 ' + pct(calc.effectiveMonthlyPension / i.pension);
    } else {
      els.figMonthly.textContent = cny(calc.effectiveMonthlyPension);
      els.figMonthlySub.textContent = '名义月领 ' + cny(i.pension) + ' · 足额发放';
    }

    // 03 回本所需
    if (!ok) {
      els.figPayback.textContent = '—';
      els.figPaybackSub.textContent = '无有效缴费，无法起算';
    } else {
      els.figPayback.textContent = years(calc.paybackYears);
      els.figPaybackSub.textContent = '自 ' + fmtInt(i.retireAge) + ' 岁退休起算';
    }

    // 04 距预期寿命
    if (!ok) {
      els.figMarginCell.setAttribute('data-tone', 'none');
      els.figMargin.textContent = '—';
      els.figMarginSub.innerHTML = '<span class="mini-chip" data-tone="none">无解</span> 无有效缴费';
    } else if (calc.outcome === 'gap') {
      els.figMarginCell.setAttribute('data-tone', 'late');
      els.figMargin.textContent = '−' + nf1.format(calc.gapYears) + ' 年';
      els.figMarginSub.innerHTML = '<span class="mini-chip" data-tone="late">缺口</span> 预期寿命 ' + fmt1(calc.inputs.life) + ' 岁';
    } else if (calc.outcome === 'exact') {
      els.figMarginCell.setAttribute('data-tone', 'exact');
      els.figMargin.textContent = '±0.0 年';
      els.figMarginSub.innerHTML = '<span class="mini-chip" data-tone="exact">持平</span> 预期寿命 ' + fmt1(calc.inputs.life) + ' 岁';
    } else {
      els.figMarginCell.setAttribute('data-tone', 'ok');
      els.figMargin.textContent = '+' + nf1.format(calc.surplusYears) + ' 年';
      els.figMarginSub.innerHTML = '<span class="mini-chip" data-tone="ok">盈余</span> 预期寿命 ' + fmt1(calc.inputs.life) + ' 岁';
    }

    // 05 AI 少缴 / 回本推迟
    if (!ok) {
      els.figAiCell.setAttribute('data-tone', 'muted');
      els.figAi.textContent = '—';
      els.figAiSub.textContent = '无有效缴费，不计算 AI 影响';
    } else if (calc.aiCut) {
      els.figAiCell.setAttribute('data-tone', 'alert');
      els.figAi.textContent = cny(calc.missedContribution);
      els.figAiSub.textContent = '少缴 · 回本推迟 ' + fmt1(calc.delayYears) + ' 年*';
    } else {
      els.figAiCell.setAttribute('data-tone', 'ok');
      els.figAi.textContent = '¥0';
      els.figAiSub.textContent = (calc.aiMode === 'none' ? '未少缴' : 'AI 不早于退休') + ' · 回本推迟 0.0 年*';
    }
  }

  function renderVerdict(calc, cmp) {
    var v = buildVerdict(calc, cmp);
    state.verdict = v;
    state.comparison = cmp;
    state.aiNote = aiNoteFor(calc, cmp);
    els.verdictLead.textContent = v.lead;
    els.verdictCoda.textContent = v.coda;
    els.verdictSign.textContent = v.sign;
    els.aiNote.textContent = state.aiNote;
  }

  var TICKER_LENGTH = 6;

  function buildTicker() {
    els.tickerGroups.forEach(function (group) {
      group.innerHTML = '';
      for (var i = 0; i < TICKER_LENGTH; i += 1) {
        var span = document.createElement('span');
        span.className = 'ticker__item';
        span.innerHTML = '<b>—</b>';
        group.appendChild(span);
      }
    });
  }

  function tickerContent(calc) {
    var i = calc.inputs;
    var ok = calc.status === 'ok';
    var items = [];
    var aiTone = 'muted';
    var aiText = 'AI 参数 <b>不参与</b>';

    if (ok) {
      if (calc.outcome === 'gap') {
        items.push({ html: '回本年龄 <b>' + fmt1(calc.breakevenAge) + ' 岁</b>', tone: 'alert' });
        items.push({ html: '预期寿命 <b>' + fmt1(i.life) + ' 岁</b>', tone: '' });
        items.push({ html: '缺口 <b>' + fmt1(calc.gapYears) + ' 年</b>', tone: 'alert' });
      } else if (calc.outcome === 'exact') {
        items.push({ html: '回本年龄 <b>' + fmt1(calc.breakevenAge) + ' 岁</b>', tone: 'amber' });
        items.push({ html: '预期寿命 <b>' + fmt1(i.life) + ' 岁</b>', tone: '' });
        items.push({ html: '寿命差额 <b>±0.0 年</b>', tone: 'amber' });
      } else {
        items.push({ html: '回本年龄 <b>' + fmt1(calc.breakevenAge) + ' 岁</b>', tone: 'ok' });
        items.push({ html: '预期寿命 <b>' + fmt1(i.life) + ' 岁</b>', tone: '' });
        items.push({ html: '盈余 <b>' + fmt1(calc.surplusYears) + ' 年</b>', tone: 'ok' });
      }
      items.push({ html: '累计缴费 <b>' + cny(calc.totalContributed) + '</b>', tone: 'amber' });
      items.push({ html: '折后月领 <b>' + cny(calc.effectiveMonthlyPension) + ' / 月</b>', tone: 'ok' });
      if (calc.aiCut) {
        aiTone = 'alert';
        aiText = 'AI 优化 <b>' + ageText(calc.aiOptimizedAge) + '</b>';
      } else if (calc.aiMode === 'none') {
        aiTone = 'ok';
        aiText = 'AI 优化 <b>铁饭碗</b>';
      } else {
        aiTone = 'amber';
        aiText = 'AI 优化 <b>不早于退休</b>';
      }
    } else {
      items.push({ html: '回本年龄 <b>无解</b>', tone: 'alert' });
      items.push({ html: '预期寿命 <b>' + fmt1(i.life) + ' 岁</b>', tone: '' });
      items.push({ html: '结论 <b>不具备回本条件</b>', tone: 'alert' });
      items.push({ html: '累计缴费 <b>' + cny(calc.totalContributed) + '</b>', tone: 'amber' });
      items.push({ html: '折后月领 <b>—</b>', tone: 'muted' });
      aiTone = 'muted';
      aiText = 'AI 参数 <b>不参与</b>';
    }
    items.push({ html: aiText, tone: aiTone });
    return items;
  }

  function updateTicker(calc) {
    var items = tickerContent(calc);
    els.tickerGroups.forEach(function (group) {
      var spans = group.children;
      for (var i = 0; i < TICKER_LENGTH; i += 1) {
        var span = spans[i];
        if (!span) continue;
        span.setAttribute('data-tone', items[i].tone || '');
        span.innerHTML = items[i].html;
      }
    });
  }

  function timelineEvents(calc) {
    var i = calc.inputs;
    var ok = calc.status === 'ok';
    var items = [];
    var order = { now: 0, ai: 1, retire: 2, breakeven: 3, life: 4 };

    var nowSub;
    if (ok) nowSub = '入场 · 从这一岁开始缴费';
    else if (i.retireAge === i.age) nowSub = '入场 · 但退休也在这一岁';
    else nowSub = '入场 · 缴费期已经结束';
    items.push({ age: i.age, kind: 'now', key: 'now', title: '现在', sub: nowSub });

    if (ok) {
      if (calc.aiCut) {
        items.push({
          age: calc.aiOptimizedAge, kind: 'ai', key: 'ai', title: '被 AI 优化',
          sub: '缴费止于第 ' + i.aiYears + ' 年 · 少缴 ' + wan(calc.missedContribution)
        });
      }

      items.push({
        age: i.retireAge, kind: 'retire', key: 'retire', title: '退休',
        sub: calc.aiCut
          ? '开始月领 ' + cny(calc.effectiveMonthlyPension) + ' · 名义 ' + cny(i.pension)
          : '开始月领 ' + cny(calc.effectiveMonthlyPension)
      });

      var late = calc.outcome === 'gap';
      var beSub;
      if (late) beSub = '晚于预期寿命 ' + years(calc.gapYears);
      else if (calc.outcome === 'exact') beSub = '与预期寿命持平';
      else beSub = '累计领取追平缴费 · 盈余起点';
      items.push({
        age: calc.breakevenAge, kind: 'breakeven' + (late ? ' tl-item--late' : ''), key: 'breakeven',
        title: '回本', sub: beSub
      });
    } else if (i.retireAge === i.age) {
      items.push({
        age: i.age, kind: 'retire', key: 'retire', title: '退休（即刻）',
        sub: '退休年龄 = 当前年龄，没有缴费年份'
      });
    }

    var lifeSub;
    if (!ok) {
      lifeSub = '没有回本节点';
    } else if (i.life < i.retireAge) {
      lifeSub = '尚未退休 · 距退休还差 ' + years(i.retireAge - i.life);
    } else if (calc.outcome === 'gap') {
      lifeSub = '仍差 ' + cny(calc.unrecoveredAtLife) + ' 未回本';
    } else if (calc.outcome === 'exact') {
      lifeSub = '刚好回本 · 两清';
    } else {
      lifeSub = '累计多领 ' + cny(calc.surplusReceivedByLife);
    }
    items.push({ age: i.life, kind: 'life', key: 'life', title: '预期寿终', sub: lifeSub });

    items.sort(function (a, b) {
      if (a.age !== b.age) return a.age - b.age;
      return order[a.key] - order[b.key];
    });
    return items;
  }

  function timelineNoteFor(calc) {
    var i = calc.inputs;
    if (calc.status !== 'ok') {
      return i.retireAge === i.age
        ? '退休年龄恰好等于当前年龄：缴费期为 0 年，没有回本节点。'
        : '设定的退休年龄（' + i.retireAge + ' 岁）早于当前年龄（' + i.age + ' 岁）：没有有效缴费年份，也没有回本节点。';
    }
    if (i.life <= i.retireAge) {
      return i.life === i.retireAge
        ? '预期寿命与退休年龄同岁：还没开始领，时间轴已经结束。'
        : '预期寿命（' + i.life + ' 岁）早于退休年龄（' + i.retireAge + ' 岁）：还没开始领，时间轴已经结束。';
    }
    if (calc.outcome === 'gap') {
      return '回本节点排在寿终之后：按当前假设，还差 ' + years(calc.gapYears) + ' 才回本。';
    }
    if (calc.outcome === 'exact') {
      return '回本节点与寿终同龄：账单结清，人刚好下班。';
    }
    if (calc.aiMode === 'none') {
      return '铁饭碗模式：没有“被 AI 优化”节点。AI 没来，回本仍然要靠活得久。';
    }
    if (calc.aiMode === 'after-retirement') {
      return 'AI 排在第 ' + i.aiYears + ' 年，不早于退休，因此不单列“被优化”节点。';
    }
    return '节点按年龄自动排序；同一岁时按入场、退休、回本、寿终排列。';
  }

  function renderTimeline(calc) {
    var items = timelineEvents(calc);
    var html = items.map(function (item) {
      // 回本年龄始终保留一位小数，与主结果、海报保持一致
      var ageLabel = item.key === 'breakeven' ? fmt1(item.age) : tlAge(item.age);
      return '<li class="tl-item tl-item--' + item.kind + '">' +
        '<div class="tl-item__head"><span class="tl-item__age">' + ageLabel + '</span><span class="tl-item__unit">岁</span></div>' +
        '<div class="tl-item__rail" aria-hidden="true"></div>' +
        '<div class="tl-item__body"><h3 class="tl-item__title">' + item.title + '</h3><p class="tl-item__sub">' + item.sub + '</p></div>' +
        '</li>';
    }).join('');
    els.timelineList.style.setProperty('--count', String(items.length));
    els.timelineList.innerHTML = html;
    els.timelineNote.textContent = timelineNoteFor(calc);
  }

  function announcementFor(calc) {
    var msg;
    if (calc.status !== 'ok') {
      msg = '已更新：无有效缴费，不具备回本条件。累计缴费 ' + cny(calc.totalContributed) + '。';
    } else if (calc.outcome === 'gap') {
      msg = '已更新：回本年龄 ' + fmt1(calc.breakevenAge) + ' 岁，晚于预期寿命 ' + fmt1(calc.inputs.life) + ' 岁，缺口 ' + fmt1(calc.gapYears) + ' 年。';
    } else if (calc.outcome === 'exact') {
      msg = '已更新：回本年龄 ' + fmt1(calc.breakevenAge) + ' 岁，与预期寿命持平。';
    } else {
      msg = '已更新：回本年龄 ' + fmt1(calc.breakevenAge) + ' 岁，预期寿命 ' + fmt1(calc.inputs.life) + ' 岁，盈余 ' + fmt1(calc.surplusYears) + ' 年。';
    }
    if (calc.status === 'ok' && calc.aiCut) {
      msg += ' ' + ageText(calc.aiOptimizedAge) + '被 AI 优化，少缴 ' + cny(calc.missedContribution) + '。';
    } else if (calc.status === 'ok' && calc.aiMode === 'none') {
      msg += ' 当前为铁饭碗模式，假设不会被 AI 优化。';
    }
    return msg;
  }

  function scheduleAnnouncement(calc) {
    window.clearTimeout(state.announceTimer);
    var msg = announcementFor(calc);
    state.announceTimer = window.setTimeout(function () {
      if (msg === state.lastAnnounce) return;
      state.lastAnnounce = msg;
      if (els.liveRegion) els.liveRegion.textContent = msg;
    }, 520);
  }

  function renderAll(calc, options) {
    var opts = options || {};
    var cmp = aiComparison(calc);

    renderControls(calc, opts.updatePreset);
    renderResult(calc, cmp);
    renderFigures(calc, cmp);
    renderVerdict(calc, cmp);

    if (opts.ticker !== false) updateTicker(calc);
    if (opts.timeline !== false) renderTimeline(calc);

    chart.setTarget(snapshotFromCalc(calc), opts.chart === 'animate', calc);

    if (opts.announce !== false) scheduleAnnouncement(calc);
  }

  /* ======================================================================
     自绘 SVG 图表：两条累计曲线、区间、标记与键盘读数
     ====================================================================== */

  var chart = (function () {
    var root = document.getElementById('chart');
    var svg = document.getElementById('chart-svg');
    var tip = document.getElementById('chart-tip');
    var empty = document.getElementById('chart-empty');
    var cursor = document.getElementById('chart-cursor');
    var dotPaid = document.getElementById('cursor-dot-paid');
    var dotGot = document.getElementById('cursor-dot-got');

    var measureCanvas = document.createElement('canvas');
    var mctx = measureCanvas.getContext ? measureCanvas.getContext('2d') : null;

    var live = document.createElement('p');
    live.className = 'sr-only';
    live.id = 'chart-live';
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('aria-atomic', 'true');

    var anim = { raf: 0, from: null, to: null, start: 0, dur: 330 };
    var current = null;
    var target = null;
    var targetCalc = null;
    var meta = null;
    var activeAge = null;
    var pinned = false;
    var lastW = 0;
    var lastReadout = '';
    var ro = null;

    function measureText(text, size, weight) {
      if (!mctx) return text.length * size * 0.62;
      mctx.font = weight + ' ' + size + 'px ' + SANS_CANVAS;
      return mctx.measureText(text).width;
    }

    function lerpOpt(a, b, t) {
      if (a == null && b == null) return { value: null, alpha: 0 };
      if (a == null) return { value: b, alpha: t };
      if (b == null) return { value: a, alpha: 1 - t };
      return { value: lerp(a, b, t), alpha: 1 };
    }

    function interpolate(a, b, t) {
      var ai = lerpOpt(a.aiAge, b.aiAge, t);
      return {
        valid: true,
        start: lerp(a.start, b.start, t),
        retire: lerp(a.retire, b.retire, t),
        life: lerp(a.life, b.life, t),
        annualPaid: lerp(a.annualPaid, b.annualPaid, t),
        paidEnd: lerp(a.paidEnd, b.paidEnd, t),
        totalPaid: lerp(a.totalPaid, b.totalPaid, t),
        annualBenefit: lerp(a.annualBenefit, b.annualBenefit, t),
        breakeven: lerp(a.breakeven, b.breakeven, t),
        aiAge: ai.value,
        aiAlpha: ai.alpha
      };
    }

    function snapshotAt(now) {
      if (!anim.from || !anim.to) return current;
      var p = clamp((now - anim.start) / anim.dur, 0, 1);
      if (p >= 1) return anim.to;
      return interpolate(anim.from, anim.to, easeOutCubic(p));
    }

    function cancelAnim() {
      if (anim.raf) cancelAnimationFrame(anim.raf);
      anim.raf = 0;
      anim.from = null;
      anim.to = null;
    }

    function p1(v) {
      return (Math.round(v * 10) / 10).toString();
    }

    function drawEmpty() {
      if (!root || !svg) return;
      var W = Math.max(260, Math.round(root.clientWidth || 640));
      var H = W < 560 ? 330 : 400;
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      svg.setAttribute('height', String(H));
      svg.innerHTML = '';
      empty.hidden = false;
      root.classList.add('is-empty');
      root.tabIndex = -1;
      meta = null;
      lastW = W;
      if (cursor) cursor.hidden = true;
      if (tip) tip.hidden = true;
    }

    function draw(snap) {
      if (!root || !svg) return;
      if (!snap || !snap.valid) {
        drawEmpty();
        return;
      }

      var W = Math.max(260, Math.round(root.clientWidth || 640));
      var compact = W < 560;
      var H = compact ? 384 : 464;
      var x0 = compact ? 44 : 58;
      var x1 = W - (compact ? 12 : 24);
      var chartY0 = snap.start;
      var chartXMax = CHART_AGE_MAX;
      var plotW = x1 - x0;

      function xOf(age) { return x0 + ((clamp(age, chartY0, chartXMax) - chartY0) / (chartXMax - chartY0)) * plotW; }
      function paidAt(age) { return snap.annualPaid * Math.max(0, Math.min(age, snap.paidEnd) - snap.start); }
      function gotAt(age) { return snap.annualBenefit * Math.max(0, age - snap.retire); }

      var rawMax = Math.max(paidAt(chartXMax), gotAt(chartXMax), 1);
      var yMax = niceMax(rawMax * 1.04);

      // 标记与顶部标签的碰撞装箱
      var labelSize = compact ? 10 : 11;
      var rowH = compact ? 15 : 17;
      var flagTop = 10;
      var late = snap.breakeven > snap.life + 0.0005;
      var markers = [];

      markers.push({
        kind: 'now', xVal: snap.start, alpha: 1,
        label: compact ? '现在 ' + Math.round(snap.start) + '岁' : '现在 · ' + Math.round(snap.start) + ' 岁',
        color: COLORS.bone, line: 'rgba(242,236,223,0.34)', dash: '2 4', width: 1
      });
      if (snap.aiAge != null && (snap.aiAlpha == null ? 1 : snap.aiAlpha) > 0.04) {
        markers.push({
          kind: 'ai', xVal: snap.aiAge, alpha: snap.aiAlpha == null ? 1 : snap.aiAlpha,
          label: compact ? 'AI ' + Math.round(snap.aiAge) + '岁' : 'AI 优化 · ' + Math.round(snap.aiAge) + ' 岁',
          color: COLORS.alertHi, line: 'rgba(230,92,79,0.58)', dash: '1 3', width: 1
        });
      }
      markers.push({
        kind: 'retire', xVal: snap.retire, alpha: 1,
        label: compact ? '退休 ' + Math.round(snap.retire) + '岁' : '退休 · ' + Math.round(snap.retire) + ' 岁',
        color: COLORS.amberHi, line: 'rgba(220,163,92,0.48)', dash: '2 4', width: 1
      });
      if (snap.breakeven <= chartXMax - 0.005) {
        markers.push({
          kind: 'breakeven', xVal: snap.breakeven, alpha: 1,
          label: compact ? '回本 ' + fmt1(snap.breakeven) + '岁' : '回本 · ' + fmt1(snap.breakeven) + ' 岁',
          color: late ? COLORS.alertHi : COLORS.emeraldHi,
          line: late ? 'rgba(230,92,79,0.72)' : 'rgba(62,207,164,0.78)', dash: null, width: 1.3
        });
      } else {
        markers.push({
          kind: 'breakeven-off', xVal: chartXMax, alpha: 1, offchart: true,
          label: compact ? '回本 ' + fmt1(snap.breakeven) + '岁·图外→' : '回本 ' + fmt1(snap.breakeven) + ' 岁 · 图外 →',
          color: COLORS.alertHi, line: 'rgba(230,92,79,0.72)', dash: '3 3', width: 1.3
        });
      }
      markers.push({
        kind: 'life', xVal: snap.life, alpha: 1,
        label: compact ? '寿终 ' + Math.round(snap.life) + '岁' : '预期寿终 · ' + Math.round(snap.life) + ' 岁',
        color: COLORS.bone2, line: 'rgba(242,236,223,0.3)', dash: '2 4', width: 1
      });

      markers.sort(function (a, b) {
        return a.xVal - b.xVal;
      });

      var rows = [];
      markers.forEach(function (m) {
        m.xPix = xOf(m.xVal);
        m.w = measureText(m.label, labelSize, 600) + 12;
        var half = m.w / 2;
        m.center = clamp(m.xPix, x0 + half + 1, x1 - half - 1);
        var row = 0;
        for (;;) {
          if (!rows[row]) rows[row] = [];
          var fits = rows[row].every(function (e) {
            return Math.abs(e.center - m.center) >= (e.w + m.w) / 2 + 7;
          });
          if (fits) {
            rows[row].push(m);
            m.row = row;
            break;
          }
          row += 1;
        }
      });
      var rowsCount = Math.max(1, rows.length);
      var plotTop = flagTop + rowsCount * rowH + 9;
      var plotBottom = H - 30;
      var plotH = plotBottom - plotTop;
      function yOf(v) { return plotBottom - clamp(v / yMax, 0, 1) * plotH; }

      var xTicks = [];
      var tickStep = plotW < 240 ? 20 : 10;
      var firstTick = Math.ceil((chartY0 + 0.001) / tickStep) * tickStep;
      for (var t = firstTick; t <= chartXMax; t += tickStep) xTicks.push(t);

      var parts = [];
      parts.push('<defs>');
      parts.push('<linearGradient id="chPaidFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + COLORS.amber + '" stop-opacity="0.26"/><stop offset="1" stop-color="' + COLORS.amber + '" stop-opacity="0"/></linearGradient>');
      parts.push('<linearGradient id="chGotFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + COLORS.emerald + '" stop-opacity="0.24"/><stop offset="1" stop-color="' + COLORS.emerald + '" stop-opacity="0"/></linearGradient>');
      parts.push('<pattern id="chHatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" stroke="' + COLORS.alert + '" stroke-opacity="0.24" stroke-width="1"/></pattern>');
      parts.push('<clipPath id="chClip"><rect x="' + p1(x0) + '" y="' + p1(plotTop) + '" width="' + p1(plotW) + '" height="' + p1(plotH) + '"/></clipPath>');
      parts.push('</defs>');

      // 画布底色与预期寿命之后
      parts.push('<rect x="' + p1(x0) + '" y="' + p1(plotTop) + '" width="' + p1(plotW) + '" height="' + p1(plotH) + '" fill="rgba(242,236,223,0.018)"/>');
      if (snap.life < chartXMax - 0.2) {
        var lifeX = xOf(snap.life);
        parts.push('<rect x="' + p1(lifeX) + '" y="' + p1(plotTop) + '" width="' + p1(x1 - lifeX) + '" height="' + p1(plotH) + '" fill="rgba(230,92,79,0.028)"/>');
        parts.push('<rect x="' + p1(lifeX) + '" y="' + p1(plotTop) + '" width="' + p1(x1 - lifeX) + '" height="' + p1(plotH) + '" fill="url(#chHatch)"/>');
        if (x1 - lifeX > (compact ? 90 : 124)) {
          parts.push('<text class="ch-afterlife" x="' + p1(x1 - 6) + '" y="' + p1(plotTop + 14) + '" text-anchor="end">' + (compact ? '预期寿命之后' : '预期寿命之后 / AFTERLIFE') + '</text>');
        }
      }

      // 网格与刻度
      var yTickCount = 5;
      for (var yi = 0; yi <= yTickCount; yi += 1) {
        var yv = (yMax * yi) / yTickCount;
        var gy = yOf(yv);
        parts.push('<line x1="' + p1(x0) + '" y1="' + p1(gy) + '" x2="' + p1(x1) + '" y2="' + p1(gy) + '" stroke="' + (yi === 0 ? 'rgba(242,236,223,0.2)' : 'rgba(242,236,223,0.07)') + '" stroke-width="1"' + (yi === 0 ? '' : ' stroke-dasharray="1 4"') + '/>');
        parts.push('<text class="ch-tick" x="' + p1(x0 - 8) + '" y="' + p1(gy + 3.5) + '" text-anchor="end">' + axisMoney(yv) + '</text>');
      }
      xTicks.forEach(function (tx) {
        var gx = xOf(tx);
        parts.push('<line x1="' + p1(gx) + '" y1="' + p1(plotTop) + '" x2="' + p1(gx) + '" y2="' + p1(plotBottom) + '" stroke="rgba(242,236,223,0.045)" stroke-width="1"/>');
        parts.push('<text class="ch-tick" x="' + p1(gx) + '" y="' + p1(plotBottom + 19) + '" text-anchor="middle">' + tx + '</text>');
      });

      // 缺口 / 盈余区间
      var beX = snap.breakeven <= chartXMax ? xOf(snap.breakeven) : x1;
      var lifeX2 = xOf(snap.life);
      if (late) {
        if (beX - lifeX2 > 0.5) {
          parts.push('<rect x="' + p1(lifeX2) + '" y="' + p1(plotTop) + '" width="' + p1(beX - lifeX2) + '" height="' + p1(plotH) + '" fill="rgba(230,92,79,0.115)"/>');
          if (beX - lifeX2 >= 64) {
            parts.push('<text class="ch-band-label" x="' + p1((lifeX2 + beX) / 2) + '" y="' + p1(plotTop + 31) + '" text-anchor="middle" fill="' + COLORS.alertHi + '">缺口 ' + fmt1(Math.max(0, snap.breakeven - snap.life)) + ' 年' + (snap.breakeven > chartXMax ? ' →' : '') + '</text>');
          }
        }
      } else if (!(Math.abs(snap.breakeven - snap.life) < 0.0005)) {
        if (lifeX2 - beX > 0.5) {
          parts.push('<rect x="' + p1(beX) + '" y="' + p1(plotTop) + '" width="' + p1(lifeX2 - beX) + '" height="' + p1(plotH) + '" fill="rgba(62,207,164,0.09)"/>');
          if (lifeX2 - beX >= 72) {
            parts.push('<text class="ch-band-label" x="' + p1((lifeX2 + beX) / 2) + '" y="' + p1(plotTop + 31) + '" text-anchor="middle" fill="' + COLORS.emeraldHi + '">盈余 ' + fmt1(Math.max(0, snap.life - snap.breakeven)) + ' 年</text>');
          }
        }
      }

      // 顶部标记的竖线
      markers.forEach(function (m) {
        if (m.alpha < 0.05) return;
        parts.push('<line x1="' + p1(m.xPix) + '" y1="' + p1(plotTop - 3) + '" x2="' + p1(m.xPix) + '" y2="' + p1(plotBottom) + '" stroke="' + m.line + '" stroke-width="' + m.width + '"' + (m.dash ? ' stroke-dasharray="' + m.dash + '"' : '') + (m.alpha < 0.99 ? ' opacity="' + p1(m.alpha) + '"' : '') + '/>');
      });

      // 曲线与面积（裁剪到绘图区）
      parts.push('<g clip-path="url(#chClip)">');
      // 领取面积
      var gotStartX = xOf(Math.max(snap.start, snap.retire));
      parts.push('<path d="M ' + p1(gotStartX) + ' ' + p1(yOf(gotAt(Math.max(snap.start, snap.retire)))) + ' L ' + p1(x1) + ' ' + p1(yOf(gotAt(chartXMax))) + ' L ' + p1(x1) + ' ' + p1(plotBottom) + ' L ' + p1(gotStartX) + ' ' + p1(plotBottom) + ' Z" fill="url(#chGotFill)"/>');
      // 缴费面积
      var paidEndClamped = clamp(snap.paidEnd, snap.start, chartXMax);
      parts.push('<path d="M ' + p1(xOf(snap.start)) + ' ' + p1(plotBottom) + ' L ' + p1(xOf(paidEndClamped)) + ' ' + p1(yOf(paidAt(paidEndClamped))) + ' L ' + p1(x1) + ' ' + p1(yOf(snap.totalPaid)) + ' L ' + p1(x1) + ' ' + p1(plotBottom) + ' Z" fill="url(#chPaidFill)"/>');

      // 缴费线：上涨 → 平台
      parts.push('<path d="M ' + p1(xOf(snap.start)) + ' ' + p1(yOf(0)) + ' L ' + p1(xOf(paidEndClamped)) + ' ' + p1(yOf(snap.totalPaid)) + ' L ' + p1(x1) + ' ' + p1(yOf(snap.totalPaid)) + '" fill="none" stroke="' + COLORS.amber + '" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>');

      // 领取线：退休起，寿终前实线，寿终后虚线
      var retireClamped = clamp(snap.retire, chartY0, chartXMax);
      var lifeClamped = clamp(snap.life, retireClamped, chartXMax);
      if (lifeClamped > retireClamped + 0.01) {
        parts.push('<path d="M ' + p1(xOf(retireClamped)) + ' ' + p1(yOf(0)) + ' L ' + p1(xOf(lifeClamped)) + ' ' + p1(yOf(gotAt(lifeClamped))) + '" fill="none" stroke="' + COLORS.emerald + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>');
      }
      if (lifeClamped < chartXMax - 0.01) {
        parts.push('<path d="M ' + p1(xOf(lifeClamped)) + ' ' + p1(yOf(gotAt(lifeClamped))) + ' L ' + p1(x1) + ' ' + p1(yOf(gotAt(chartXMax))) + '" fill="none" stroke="' + COLORS.emerald + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray="3 5" opacity="0.72"/>');
      }

      // 退休起点、AI 折点
      parts.push('<circle cx="' + p1(xOf(retireClamped)) + '" cy="' + p1(yOf(0)) + '" r="3.4" fill="' + COLORS.emerald + '" stroke="' + COLORS.bg + '" stroke-width="1.6"/>');
      if (snap.paidEnd < snap.retire - 0.15 && snap.paidEnd > snap.start + 0.05) {
        parts.push('<circle cx="' + p1(xOf(clamp(snap.paidEnd, snap.start, chartXMax))) + '" cy="' + p1(yOf(snap.totalPaid)) + '" r="3.8" fill="' + COLORS.amber + '" stroke="' + COLORS.bg + '" stroke-width="1.6"' + (snap.aiAlpha != null && snap.aiAlpha < 0.99 ? ' opacity="' + p1(snap.aiAlpha) + '"' : '') + '/>');
      }

      // 回本点：脉冲环 + 实心点
      if (snap.breakeven <= chartXMax - 0.005) {
        var bx = xOf(snap.breakeven);
        var by = yOf(paidAt(snap.breakeven));
        var beColor = late ? COLORS.alertHi : COLORS.emeraldHi;
        parts.push('<circle class="chart__pulse" cx="' + p1(bx) + '" cy="' + p1(by) + '" r="9" fill="' + beColor + '" opacity="0.24"/>');
        parts.push('<circle cx="' + p1(bx) + '" cy="' + p1(by) + '" r="4.8" fill="' + COLORS.bg + '" stroke="' + beColor + '" stroke-width="2.4"/>');
      }

      // 曲线末尾的直接标注
      if (!compact) {
        var paidY = yOf(paidAt(chartXMax));
        var gotY = yOf(gotAt(chartXMax));
        var labels = [
          { text: '累计缴费', y: paidY - 8, color: COLORS.amberHi, w: 44 },
          { text: '累计领取', y: gotY - 8, color: COLORS.emeraldHi, w: 44 }
        ];
        if (Math.abs(labels[0].y - labels[1].y) < 17) {
          if (labels[0].y <= labels[1].y) labels[0].y = Math.min(labels[0].y, labels[1].y) - 17;
          else labels[1].y = Math.min(labels[0].y, labels[1].y) - 17;
        }
        labels.forEach(function (l) {
          if (l.y < plotTop + 12) return;
          parts.push('<text class="ch-curve-label" x="' + p1(x1 - 5) + '" y="' + p1(l.y) + '" text-anchor="end" fill="' + l.color + '">' + l.text + '</text>');
        });
      }

      parts.push('</g>');

      // 顶部标记标签
      markers.forEach(function (m) {
        if (m.alpha < 0.05) return;
        var ly = flagTop + m.row * rowH + labelSize + 1;
        parts.push('<text class="ch-flag' + (compact ? ' ch-flag--compact' : '') + '" x="' + p1(m.center) + '" y="' + p1(ly) + '" text-anchor="middle" fill="' + m.color + '"' + (m.alpha < 0.99 ? ' opacity="' + p1(m.alpha) + '"' : '') + '>' + m.label + '</text>');
      });

      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      svg.setAttribute('height', String(H));
      svg.innerHTML = parts.join('');

      meta = {
        W: W, H: H, x0: x0, x1: x1, left: x0, top: plotTop, bottom: plotBottom,
        plotW: plotW, plotH: plotH, xMin: chartY0, xMax: chartXMax, yMax: yMax
      };
      lastW = W;
      empty.hidden = true;
      root.classList.remove('is-empty');
      root.tabIndex = 0;
    }

    function xPixFor(age) {
      if (!meta) return 0;
      return meta.left + ((clamp(age, meta.xMin, meta.xMax) - meta.xMin) / (meta.xMax - meta.xMin)) * meta.plotW;
    }

    function yPixFor(v) {
      if (!meta) return 0;
      return clamp(meta.top + meta.plotH - (Math.max(0, v) / meta.yMax) * meta.plotH, meta.top, meta.top + meta.plotH);
    }

    function ageFromEvent(event) {
      if (!meta || !root) return null;
      var rect = root.getBoundingClientRect();
      if (!rect.width) return null;
      var px = (event.clientX - rect.left) * (meta.W / rect.width);
      var raw = meta.xMin + ((px - meta.left) / meta.plotW) * (meta.xMax - meta.xMin);
      return clamp(raw, meta.xMin, meta.xMax);
    }

    function readoutStatus(age, calc) {
      var paidEnd = calc.inputs.age + calc.contributionYears;
      if (age < paidEnd - 1e-9) return '缴费中';
      if (age < calc.inputs.retireAge) return '已停缴 · 等退休';
      if (age < calc.breakevenAge) {
        return age > calc.inputs.life ? '已超预期寿命 · 未回本' : '领取中 · 未回本';
      }
      return age > calc.inputs.life ? '已回本 · 仍在领' : '已回本';
    }

    function showAt(ageRaw) {
      if (!meta || !targetCalc || targetCalc.status !== 'ok' || !Number.isFinite(ageRaw)) {
        return;
      }
      var c = targetCalc;
      var age = clamp(Math.round(ageRaw), c.inputs.age, CHART_AGE_MAX);
      activeAge = age;

      var paid = c.annualContribution * clamp(age - c.inputs.age, 0, c.contributionYears);
      var got = c.annualPension * Math.max(0, age - c.inputs.retireAge);
      var net = got - paid;
      var xPix = xPixFor(age);
      var yPaid = yPixFor(paid);
      var yGot = yPixFor(got);

      cursor.hidden = false;
      cursor.style.left = xPix + 'px';
      cursor.style.top = meta.top + 'px';
      cursor.style.height = meta.plotH + 'px';
      if (dotPaid) dotPaid.style.top = (yPaid - meta.top) + 'px';
      if (dotGot) dotGot.style.top = (yGot - meta.top) + 'px';

      var status = readoutStatus(age, c);
      tip.innerHTML =
        '<div class="chart__tip-head"><span class="chart__tip-age">' + age + ' 岁</span><span class="chart__tip-status">' + status + '</span></div>' +
        '<div class="chart__tip-row chart__tip-row--paid"><span><i class="chart__tip-dot chart__tip-dot--paid"></i>累计缴费</span><b>' + cny(paid) + '</b></div>' +
        '<div class="chart__tip-row chart__tip-row--got"><span><i class="chart__tip-dot chart__tip-dot--got"></i>累计领取</span><b>' + cny(got) + '</b></div>' +
        '<div class="chart__tip-sep"></div>' +
        '<div class="chart__tip-net"><span>净额（领取 − 缴费）</span><b class="' + (net > 0 ? 'is-pos' : (net < 0 ? 'is-neg' : '')) + '">' + cny(net, { signed: true }) + '</b></div>';
      tip.hidden = false;

      var tw = tip.offsetWidth || 200;
      var th = tip.offsetHeight || 108;
      var left = xPix + 16;
      if (left + tw > meta.W - 8) left = xPix - tw - 16;
      left = clamp(left, 8, Math.max(8, meta.W - tw - 8));
      var top = meta.top + 8;
      if (top + th > meta.H - 6) top = Math.max(6, meta.H - th - 6);
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';

      lastReadout = age + ' 岁，' + status + '；累计缴费 ' + cny(paid) + '，累计领取 ' + cny(got) + '，净额 ' + cny(net, { signed: true }) + '。';
    }

    function announceReadout() {
      if (!lastReadout) return;
      live.textContent = '';
      window.setTimeout(function () { live.textContent = lastReadout; }, 30);
    }

    function hideTipAndCursor() {
      if (tip) tip.hidden = true;
      if (cursor) cursor.hidden = true;
    }

    function hideReadoutState() {
      activeAge = null;
      hideTipAndCursor();
    }

    function refreshReadout() {
      if (activeAge == null || !meta || !targetCalc || targetCalc.status !== 'ok') {
        hideTipAndCursor();
        return;
      }
      showAt(activeAge);
    }

    function defaultFocusAge() {
      if (!meta || !targetCalc || targetCalc.status !== 'ok') return null;
      var c = targetCalc;
      if (c.breakevenAge <= CHART_AGE_MAX) return Math.min(CHART_AGE_MAX, Math.ceil(c.breakevenAge));
      return Math.min(CHART_AGE_MAX, Math.round(c.inputs.life));
    }

    function syncAria(calc) {
      if (!root || !calc) return;
      root.setAttribute('aria-label', chartAriaLabel(calc));
    }

    function setTarget(snap, animate, calc) {
      if (!root || !svg) return;
      targetCalc = calc || targetCalc;

      if (!snap || !snap.valid) {
        cancelAnim();
        current = null;
        target = null;
        hideReadoutState();
        pinned = false;
        drawEmpty();
        syncAria(calc);
        return;
      }

      var fromSnap = snapshotAt(performance.now()) || current;
      cancelAnim();
      target = snap;
      syncAria(calc);

      if (!animate || reduceMotion || !fromSnap || !fromSnap.valid) {
        current = snap;
        draw(snap);
        refreshReadout();
        return;
      }

      anim.from = fromSnap;
      anim.to = snap;
      anim.start = performance.now();
      anim.dur = 330;
      current = fromSnap;
      draw(fromSnap);
      refreshReadout();

      var tick = function (now) {
        var p = clamp((now - anim.start) / anim.dur, 0, 1);
        if (p < 1) {
          var s = interpolate(anim.from, anim.to, easeOutCubic(p));
          current = s;
          draw(s);
          refreshReadout();
          anim.raf = requestAnimationFrame(tick);
        } else {
          anim.raf = 0;
          anim.from = null;
          anim.to = null;
          current = target;
          draw(target);
          refreshReadout();
        }
      };
      anim.raf = requestAnimationFrame(tick);
    }

    function handleResize() {
      if (!root) return;
      var w = root.clientWidth;
      if (!w) return;
      if (Math.abs(w - lastW) < 0.5) return;
      cancelAnim();
      if (target && target.valid) {
        current = target;
        draw(target);
        refreshReadout();
      } else if (!target || !target.valid) {
        if (target) {
          drawEmpty();
        }
      }
    }

    function bind() {
      if (!root) return;
      root.parentNode.insertBefore(live, root.nextSibling);

      root.addEventListener('focus', function () {
        if (!meta) return;
        if (activeAge == null) {
          var a = defaultFocusAge();
          if (a != null) showAt(a);
        } else {
          showAt(activeAge);
        }
      });

      root.addEventListener('blur', function () {
        pinned = false;
        hideReadoutState();
      });

      root.addEventListener('pointerdown', function (event) {
        if (!meta) return;
        var age = ageFromEvent(event);
        if (age == null) return;
        pinned = true;
        showAt(age);
        try { root.focus({ preventScroll: true }); } catch (err) { root.focus(); }
        if (event.pointerType !== 'mouse') announceReadout();
      });

      root.addEventListener('pointermove', function (event) {
        if (!meta) return;
        if (event.pointerType === 'mouse' || pinned) {
          var age = ageFromEvent(event);
          if (age != null) showAt(age);
        }
      });

      root.addEventListener('pointerleave', function (event) {
        if (event.pointerType === 'mouse' && !pinned && document.activeElement !== root) {
          hideReadoutState();
        }
      });

      root.addEventListener('keydown', function (event) {
        if (!meta) return;
        var c = targetCalc;
        if (!c || c.status !== 'ok') return;
        var step = event.shiftKey ? 5 : 1;
        var currentAge = activeAge == null ? defaultFocusAge() : activeAge;
        var handled = true;

        if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
          showAt(currentAge - step);
        } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
          showAt(currentAge + step);
        } else if (event.key === 'PageDown') {
          showAt(currentAge - 10);
        } else if (event.key === 'PageUp') {
          showAt(currentAge + 10);
        } else if (event.key === 'Home') {
          showAt(c.inputs.age);
        } else if (event.key === 'End') {
          showAt(CHART_AGE_MAX);
        } else if (event.key === 'Escape') {
          pinned = false;
          hideReadoutState();
          live.textContent = '已收起图表读数。';
        } else {
          handled = false;
        }

        if (handled) {
          event.preventDefault();
          if (event.key !== 'Escape') {
            pinned = true;
            announceReadout();
          }
        }
      });

      document.addEventListener('pointerdown', function (event) {
        if (pinned && !root.contains(event.target)) {
          pinned = false;
          if (document.activeElement !== root) hideReadoutState();
        }
      });

      if ('ResizeObserver' in window) {
        ro = new ResizeObserver(handleResize);
        ro.observe(root);
      } else {
        window.addEventListener('resize', handleResize);
      }
    }

    return {
      init: bind,
      setTarget: setTarget,
      cancelAnimation: cancelAnim,
      redraw: handleResize
    };
  })();

  /* ======================================================================
     命运账单：元数据、摘要与 Canvas 海报
     ====================================================================== */

  function displayNameFor(raw) {
    var clean = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim().slice(0, 20);
    return clean || '不愿具名的缴费人';
  }

  function getBillMeta(calc) {
    return { billNo: billNoFor(calc), date: getToday() };
  }

  function cfont(weight, size, family) {
    return weight + ' ' + size + 'px ' + family;
  }

  /** 手写逐字间距（不依赖 ctx.letterSpacing，兼容性更稳）。调用前先设好 font 与 fillStyle。 */
  function drawTracked(ctx, text, x, y, tracking, align) {
    var chars = Array.from(String(text));
    var widths = chars.map(function (ch) { return ctx.measureText(ch).width; });
    var total = widths.reduce(function (a, b) { return a + b; }, 0) + tracking * Math.max(0, chars.length - 1);
    var cx = align === 'center' ? x - total / 2 : (align === 'right' ? x - total : x);
    var prevAlign = ctx.textAlign;
    ctx.textAlign = 'left';
    for (var i = 0; i < chars.length; i += 1) {
      ctx.fillText(chars[i], cx, y);
      cx += widths[i] + tracking;
    }
    ctx.textAlign = prevAlign;
  }

  function drawHLine(ctx, x1, x2, y, color, width) {
    ctx.save();
    ctx.strokeStyle = color || 'rgba(242,236,223,0.16)';
    ctx.lineWidth = width || 1.5;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();
  }

  function drawVLine(ctx, x, y1, y2, color, width) {
    ctx.save();
    ctx.strokeStyle = color || 'rgba(242,236,223,0.11)';
    ctx.lineWidth = width || 1.5;
    ctx.beginPath();
    ctx.moveTo(x, y1);
    ctx.lineTo(x, y2);
    ctx.stroke();
    ctx.restore();
  }

  function drawLabelLine(ctx, zh, en, x, y, zhColor) {
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = zhColor || COLORS.muted;
    ctx.font = cfont(600, 14, SANS_CANVAS);
    ctx.fillText(zh, x, y);
    var w = ctx.measureText(zh).width;
    ctx.fillStyle = COLORS.faint;
    ctx.font = cfont(600, 11, SANS_CANVAS);
    drawTracked(ctx, en, x + w + 11, y - 1, 2.1, 'left');
    ctx.restore();
  }

  /** 中英混排换行：数字、金额、百分数尽量不拆开，避开标点悬挂。 */
  function wrapLines(ctx, text, maxWidth) {
    var tokens = String(text).match(/¥[\d,\.]+(?:\s?万)?|[A-Za-z0-9]+(?:[,.][0-9]+)?%?|\s+|[\s\S]/g) || [];
    var noStart = '，。；：！？、）》」』”’·';
    var noEnd = '（《「『“‘';
    var lines = [];
    var line = '';

    tokens.forEach(function (token) {
      if (token === '\n') {
        lines.push(line);
        line = '';
        return;
      }
      var test = line + token;
      if (line && ctx.measureText(test).width > maxWidth) {
        if (noStart.indexOf(token) !== -1) {
          lines.push(test);
          line = '';
          return;
        }
        var carry = '';
        if (noEnd.indexOf(line.slice(-1)) !== -1) {
          carry = line.slice(-1);
          line = line.slice(0, -1);
        }
        lines.push(line.replace(/\s+$/, ''));
        line = (carry + (token === ' ' ? '' : token)).replace(/^\s+/, '');
      } else {
        line = test;
      }
    });
    if (line.trim()) lines.push(line.replace(/\s+$/, ''));
    return lines;
  }

  function drawParagraph(ctx, text, x, baseline, maxWidth, maxLines, sizes) {
    for (var s = 0; s < sizes.length; s += 1) {
      var size = sizes[s];
      var lh = Math.round(size * 1.54);
      ctx.font = cfont(400, size, SERIF_CANVAS);
      var lines = wrapLines(ctx, text, maxWidth);
      if (lines.length <= maxLines || s === sizes.length - 1) {
        if (lines.length > maxLines) {
          lines = lines.slice(0, maxLines);
          var last = lines[maxLines - 1];
          while (last.length > 1 && ctx.measureText(last + '…').width > maxWidth) {
            last = last.slice(0, -1);
          }
          lines[maxLines - 1] = last.replace(/[，。；、\s]+$/, '') + '…';
        }
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        lines.forEach(function (ln, index) {
          ctx.fillText(ln, x, baseline + index * lh);
        });
        return baseline + (lines.length - 1) * lh;
      }
    }
    return baseline;
  }

  var noiseTileCache = null;

  function getNoiseTile() {
    if (noiseTileCache) return noiseTileCache;
    var tile = document.createElement('canvas');
    tile.width = 180;
    tile.height = 180;
    var tctx = tile.getContext('2d');
    if (!tctx) return null;
    var img = tctx.createImageData(180, 180);
    var seed = 20261218;
    for (var i = 0; i < img.data.length; i += 4) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      var v = seed / 4294967296;
      var bright = v > 0.5;
      var value = bright ? 255 : 0;
      img.data[i] = value;
      img.data[i + 1] = value;
      img.data[i + 2] = value;
      img.data[i + 3] = Math.floor(Math.abs(v - 0.5) * 2 * 28);
    }
    tctx.putImageData(img, 0, 0);
    noiseTileCache = tile;
    return tile;
  }

  function drawPosterBackground(ctx) {
    var W = POSTER.W;
    var H = POSTER.H;
    ctx.save();
    ctx.fillStyle = '#080b0a';
    ctx.fillRect(0, 0, W, H);

    var g = ctx.createRadialGradient(970, 10, 0, 970, 10, 880);
    g.addColorStop(0, 'rgba(62,207,164,0.18)');
    g.addColorStop(0.45, 'rgba(62,207,164,0.055)');
    g.addColorStop(1, 'rgba(62,207,164,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    g = ctx.createRadialGradient(0, 1440, 0, 0, 1440, 840);
    g.addColorStop(0, 'rgba(220,163,92,0.13)');
    g.addColorStop(0.5, 'rgba(220,163,92,0.035)');
    g.addColorStop(1, 'rgba(220,163,92,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    g = ctx.createRadialGradient(900, 1160, 0, 900, 1160, 560);
    g.addColorStop(0, 'rgba(230,92,79,0.05)');
    g.addColorStop(1, 'rgba(230,92,79,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(242,236,223,0.055)';
    ctx.lineWidth = 1.5;
    [310, 390, 480, 590].forEach(function (r) {
      ctx.beginPath();
      ctx.arc(1080, 0, r, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.restore();
  }

  function drawPosterFrame(ctx) {
    var W = POSTER.W;
    var H = POSTER.H;
    var inset = 48.75;
    ctx.save();
    ctx.strokeStyle = 'rgba(242,236,223,0.2)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);

    ctx.strokeStyle = 'rgba(242,236,223,0.66)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'butt';
    var len = 30;
    ctx.beginPath();
    ctx.moveTo(inset, inset + len); ctx.lineTo(inset, inset); ctx.lineTo(inset + len, inset);
    ctx.moveTo(W - inset - len, inset); ctx.lineTo(W - inset, inset); ctx.lineTo(W - inset, inset + len);
    ctx.moveTo(inset, H - inset - len); ctx.lineTo(inset, H - inset); ctx.lineTo(inset + len, H - inset);
    ctx.moveTo(W - inset - len, H - inset); ctx.lineTo(W - inset, H - inset); ctx.lineTo(W - inset, H - inset - len);
    ctx.stroke();
    ctx.restore();
  }

  function drawPosterMiniChart(ctx, calc) {
    var i = calc.inputs;
    var x0 = 128;
    var x1 = 988;
    var yTop = 798;
    var yBot = 950;
    var xMax = 105;
    var start = i.age;
    var retire = i.retireAge;
    var life = i.life;
    var paidEnd = start + calc.contributionYears;
    var late = calc.outcome === 'gap';

    function px(age) {
      return x0 + ((clamp(age, start, xMax) - start) / (xMax - start)) * (x1 - x0);
    }
    function paidAt(age) {
      return calc.annualContribution * clamp(age - start, 0, calc.contributionYears);
    }
    function gotAt(age) {
      return calc.annualPension * Math.max(0, age - retire);
    }
    var rawMax = Math.max(paidAt(xMax), gotAt(xMax), 1);
    var yMax = niceMax(rawMax * 1.04);
    function py(v) {
      return yBot - clamp(v / yMax, 0, 1) * (yBot - yTop);
    }

    ctx.save();
    ctx.textBaseline = 'alphabetic';

    // 横向网格与金额刻度
    [0, 0.5, 1].forEach(function (f) {
      var v = yMax * f;
      var y = py(v);
      drawHLine(ctx, x0, x1, y, f === 0 ? 'rgba(242,236,223,0.2)' : 'rgba(242,236,223,0.07)', 1.2);
      ctx.fillStyle = COLORS.faint;
      ctx.font = cfont(500, 11.5, SANS_CANVAS);
      ctx.textAlign = 'right';
      ctx.fillText(axisMoney(v), x0 - 10, y + 4);
    });

    // 年龄刻度
    var firstTick = Math.ceil(start / 15) * 15;
    for (var t = firstTick; t <= xMax; t += 15) {
      var tx = px(t);
      drawVLine(ctx, tx, yTop, yBot, 'rgba(242,236,223,0.06)', 1);
      ctx.fillStyle = COLORS.faint;
      ctx.font = cfont(500, 11.5, SANS_CANVAS);
      ctx.textAlign = 'center';
      ctx.fillText(String(t), tx, yBot + 21);
    }

    var beX = px(Math.min(calc.breakevenAge, xMax));
    var lifeX = px(life);

    // 缺口 / 盈余底色
    if (late) {
      if (beX > lifeX) {
        ctx.fillStyle = 'rgba(230,92,79,0.11)';
        ctx.fillRect(lifeX, yTop, beX - lifeX, yBot - yTop);
      }
    } else if (calc.outcome === 'surplus' && lifeX > beX) {
      ctx.fillStyle = 'rgba(62,207,164,0.085)';
      ctx.fillRect(beX, yTop, lifeX - beX, yBot - yTop);
    }

    // 累计领取面积
    var gotStart = px(Math.max(start, retire));
    var gotArea = ctx.createLinearGradient(0, yTop, 0, yBot);
    gotArea.addColorStop(0, 'rgba(62,207,164,0.26)');
    gotArea.addColorStop(1, 'rgba(62,207,164,0.01)');
    ctx.fillStyle = gotArea;
    ctx.beginPath();
    ctx.moveTo(gotStart, py(gotAt(Math.max(start, retire))));
    ctx.lineTo(x1, py(gotAt(xMax)));
    ctx.lineTo(x1, yBot);
    ctx.lineTo(gotStart, yBot);
    ctx.closePath();
    ctx.fill();

    // 累计缴费面积
    var paidEndX = px(paidEnd);
    var paidArea = ctx.createLinearGradient(0, yTop, 0, yBot);
    paidArea.addColorStop(0, 'rgba(220,163,92,0.28)');
    paidArea.addColorStop(1, 'rgba(220,163,92,0.01)');
    ctx.fillStyle = paidArea;
    ctx.beginPath();
    ctx.moveTo(px(start), yBot);
    ctx.lineTo(paidEndX, py(paidAt(paidEnd)));
    ctx.lineTo(x1, py(calc.totalContributed));
    ctx.lineTo(x1, yBot);
    ctx.closePath();
    ctx.fill();

    // 缴费线
    ctx.strokeStyle = COLORS.amber;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(px(start), py(0));
    ctx.lineTo(paidEndX, py(calc.totalContributed));
    ctx.lineTo(x1, py(calc.totalContributed));
    ctx.stroke();

    // 领取线：寿终前实线，寿终后虚线
    var solidEnd = clamp(life, retire, xMax);
    if (solidEnd > retire + 0.01) {
      ctx.strokeStyle = COLORS.emerald;
      ctx.lineWidth = 2.8;
      ctx.beginPath();
      ctx.moveTo(px(retire), py(0));
      ctx.lineTo(px(solidEnd), py(gotAt(solidEnd)));
      ctx.stroke();
    }
    if (solidEnd < xMax - 0.01) {
      ctx.save();
      ctx.strokeStyle = 'rgba(62,207,164,0.7)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(px(solidEnd), py(gotAt(solidEnd)));
      ctx.lineTo(x1, py(gotAt(xMax)));
      ctx.stroke();
      ctx.restore();
    }

    // 退休起点与 AI 折点
    ctx.fillStyle = COLORS.emerald;
    ctx.strokeStyle = '#080b0a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(px(Math.max(start, retire)), py(0), 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (paidEnd < retire - 0.15) {
      ctx.fillStyle = COLORS.amber;
      ctx.beginPath();
      ctx.arc(paidEndX, py(calc.totalContributed), 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // 回本点
    var beColor = late ? COLORS.alertHi : COLORS.emeraldHi;
    if (calc.breakevenAge <= xMax) {
      var bx = px(calc.breakevenAge);
      var by = py(paidAt(calc.breakevenAge));
      ctx.fillStyle = late ? 'rgba(255,139,125,0.18)' : 'rgba(134,236,201,0.18)';
      ctx.beginPath();
      ctx.arc(bx, by, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#080b0a';
      ctx.strokeStyle = beColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(bx, by, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = COLORS.alertHi;
      ctx.font = cfont(600, 13, SANS_CANVAS);
      ctx.textAlign = 'right';
      ctx.fillText('回本点在 ' + fmt1(calc.breakevenAge) + ' 岁 · 图外 →', x1 - 4, yTop + 19);
    }

    // 图例行：与时间轴同一套年龄排序
    var tokens = [{ age: start, order: 0, text: start + ' 现在', color: COLORS.bone2 }];
    if (calc.aiCut) tokens.push({ age: calc.aiOptimizedAge, order: 1, text: ageShort(calc.aiOptimizedAge) + ' AI 优化', color: COLORS.alertHi });
    tokens.push({ age: retire, order: 2, text: retire + ' 退休', color: COLORS.amberHi });
    tokens.push({
      age: calc.breakevenAge, order: 3,
      text: fmt1(calc.breakevenAge) + ' 回本' + (calc.breakevenAge > xMax ? '（图外）' : ''),
      color: late ? COLORS.alertHi : COLORS.emeraldHi
    });
    tokens.push({ age: life, order: 4, text: life + ' 寿终', color: COLORS.bone2 });
    tokens.sort(function (a, b) { return a.age - b.age || a.order - b.order; });

    var cx = 92;
    ctx.font = cfont(600, 13, SANS_CANVAS);
    ctx.textAlign = 'left';
    tokens.forEach(function (token, index) {
      ctx.fillStyle = token.color;
      ctx.fillText(token.text, cx, 994);
      cx += ctx.measureText(token.text).width;
      if (index < tokens.length - 1) {
        ctx.fillStyle = COLORS.faint;
        ctx.fillText('·', cx + 11, 994);
        cx += 24;
      }
    });
    ctx.restore();
  }

  function drawSealOnCanvas(ctx, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-11 * Math.PI / 180);
    ctx.globalAlpha = 0.94;
    ctx.strokeStyle = COLORS.alert;
    ctx.fillStyle = COLORS.alert;

    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, 101, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 88, 0, Math.PI * 2);
    ctx.stroke();

    var text = 'BREAKEVEN · 已核算 · 回本 ·';
    var chars = Array.from(text);
    ctx.font = cfont(600, 13.5, SANS_CANVAS);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    var widths = chars.map(function (ch) { return ctx.measureText(ch).width; });
    var total = widths.reduce(function (a, b) { return a + b; }, 0);
    var startAngle = -Math.PI + 0.32;
    var endAngle = -0.32;
    var radius = 74;
    var acc = 0;
    for (var i = 0; i < chars.length; i += 1) {
      var mid = (acc + widths[i] / 2) / total;
      var ang = startAngle + mid * (endAngle - startAngle);
      ctx.save();
      ctx.translate(Math.cos(ang) * radius, Math.sin(ang) * radius);
      ctx.rotate(ang + Math.PI / 2);
      ctx.fillText(chars[i], -widths[i] / 2, 0);
      ctx.restore();
      acc += widths[i];
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = cfont(700, 38, SERIF_CANVAS);
    ctx.fillText('已核算', 0, 4);
    ctx.font = cfont(600, 10.5, SANS_CANVAS);
    drawTracked(ctx, 'AUDITED · YK-2026', 0, 31, 2, 'center');
    ctx.restore();
  }

  /**
   * 把整张 1080 × 1440 海报画到给定 2D context。
   * opts: { seal, billNo, date }；预览时 seal=false，导出时 seal=true。
   */
  function drawPoster(ctx, calc, displayName, options) {
    var opts = options || {};
    var W = POSTER.W;
    var H = POSTER.H;
    var X = 92;
    var XR = 988;
    var ok = calc.status === 'ok';
    var late = ok && calc.outcome === 'gap';
    var exact = ok && calc.outcome === 'exact';
    var surplus = ok && calc.outcome === 'surplus';
    var aiCut = calc.aiCut;
    var todayDot = typeof opts.date === 'string'
      ? opts.date
      : (opts.date && opts.date.dot ? opts.date.dot : getToday().dot);
    var billNo = opts.billNo || billNoFor(calc);
    var cmp = aiComparison(calc);
    var verdict = buildVerdict(calc, cmp);

    ctx.save();
    ctx.clearRect(0, 0, W, H);
    drawPosterBackground(ctx);
    drawPosterFrame(ctx);

    ctx.textBaseline = 'alphabetic';

    // ── 抬头 ────────────────────────────────────────────────
    ctx.fillStyle = COLORS.bone;
    ctx.font = cfont(700, 50, SERIF_CANVAS);
    ctx.textAlign = 'left';
    ctx.fillText('回本', X, 125);
    var brandW = ctx.measureText('回本').width;
    ctx.fillStyle = COLORS.bone2;
    ctx.font = cfont(600, 18.5, SANS_CANVAS);
    drawTracked(ctx, 'BREAKEVEN', X + brandW + 20, 123, 5.4, 'left');

    ctx.fillStyle = COLORS.muted;
    ctx.font = cfont(600, 12.5, SANS_CANVAS);
    drawTracked(ctx, 'STATEMENT OF REMAINING LIFE', XR, 107, 2.8, 'right');
    ctx.fillStyle = COLORS.bone2;
    ctx.font = cfont(500, 15, MONO_CANVAS);
    ctx.textAlign = 'right';
    ctx.fillText(billNo + '  ·  ' + todayDot, XR, 135);
    drawHLine(ctx, X, XR, 162, 'rgba(242,236,223,0.17)', 1.5);

    // ── 主结论 ──────────────────────────────────────────────
    var eyebrowZh, eyebrowEn, heroColor;
    if (!ok) {
      eyebrowZh = '不具备回本条件'; eyebrowEn = '/ NO CONTRIBUTION'; heroColor = COLORS.alertHi;
    } else if (late) {
      eyebrowZh = '回本无望'; eyebrowEn = '/ NO PAYBACK IN THIS LIFE'; heroColor = COLORS.alertHi;
    } else {
      eyebrowZh = '回本年龄'; eyebrowEn = '/ BREAKEVEN AGE'; heroColor = late ? COLORS.alertHi : COLORS.emeraldHi;
    }
    ctx.fillStyle = heroColor;
    ctx.font = cfont(600, 19, SANS_CANVAS);
    ctx.textAlign = 'left';
    ctx.fillText(eyebrowZh, X, 205);
    var eyebrowW = ctx.measureText(eyebrowZh).width;
    ctx.fillStyle = COLORS.muted;
    ctx.font = cfont(600, 12.5, SANS_CANVAS);
    drawTracked(ctx, eyebrowEn, X + eyebrowW + 16, 204, 2.6, 'left');

    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    if (ok && !late) {
      var valueText = fmt1(calc.breakevenAge);
      ctx.font = cfont(700, 228, SERIF_CANVAS);
      var valueW = ctx.measureText(valueText).width;
      if (valueW > 690) {
        ctx.font = cfont(700, 190, SERIF_CANVAS);
        valueW = ctx.measureText(valueText).width;
      }
      var valueSize = valueW > 690 ? 190 : 228;
      ctx.shadowColor = late ? 'rgba(230,92,79,0.28)' : 'rgba(62,207,164,0.26)';
      ctx.shadowBlur = 48;
      ctx.fillStyle = late ? COLORS.alertHi : COLORS.emeraldHi;
      ctx.fillText(valueText, 82, 388);
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = COLORS.bone2;
      ctx.font = cfont(500, valueSize > 200 ? 50 : 44, SERIF_CANVAS);
      ctx.fillText('岁', 82 + valueW + 18, 384);
    } else if (late) {
      ctx.shadowColor = 'rgba(230,92,79,0.28)';
      ctx.shadowBlur = 48;
      ctx.fillStyle = COLORS.alertHi;
      ctx.font = cfont(700, 164, SERIF_CANVAS);
      ctx.fillText('不回本', 84, 378);
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
    } else {
      ctx.shadowColor = 'rgba(230,92,79,0.28)';
      ctx.shadowBlur = 48;
      ctx.fillStyle = COLORS.alertHi;
      ctx.font = cfont(700, 176, SERIF_CANVAS);
      ctx.fillText('无解', 84, 378);
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
    }
    ctx.restore();

    // 结论副标
    var subHead, subRest, subTone;
    if (!ok) {
      subTone = COLORS.alertHi;
      subHead = '不具备回本条件';
      subRest = '从现在到退休没有有效缴费年份';
    } else if (late) {
      subTone = COLORS.alertHi;
      subHead = '缺口 ' + fmt1(calc.gapYears) + ' 年';
      subRest = '回本年龄 ' + fmt1(calc.breakevenAge) + ' 岁 · 预期寿命 ' + fmt1(calc.inputs.life) + ' 岁 · ' + calc.inputs.retireAge + ' 岁退休';
    } else if (exact) {
      subTone = COLORS.amberHi;
      subHead = '恰好回本';
      subRest = '回本年龄与预期寿命持平于 ' + fmt1(calc.inputs.life) + ' 岁 · 需 ' + fmt1(calc.paybackYears) + ' 年';
    } else {
      subTone = COLORS.emeraldHi;
      subHead = '寿终前 ' + fmt1(calc.surplusYears) + ' 年回本';
      subRest = '预期寿命 ' + fmt1(calc.inputs.life) + ' 岁 · ' + calc.inputs.retireAge + ' 岁退休';
    }
    ctx.fillStyle = subTone;
    ctx.beginPath();
    ctx.arc(97, 449, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = cfont(600, 22, SANS_CANVAS);
    ctx.textAlign = 'left';
    ctx.fillText(subHead, 112, 457);
    var subHeadW = ctx.measureText(subHead).width;
    ctx.fillStyle = COLORS.bone2;
    ctx.font = cfont(500, 20, SANS_CANVAS);
    ctx.fillText(subRest, 112 + subHeadW + 14, 457);

    // 抬头与 AI 标签
    ctx.fillStyle = COLORS.bone;
    ctx.font = cfont(600, 27, SERIF_CANVAS);
    ctx.textAlign = 'left';
    var nameText = '致：' + displayName;
    ctx.fillText(nameText, X, 499, 660);

    var tagText, tagColor;
    if (!ok) { tagText = '无有效缴费'; tagColor = COLORS.muted; }
    else if (aiCut) { tagText = ageText(calc.aiOptimizedAge) + '被 AI 优化'; tagColor = COLORS.alertHi; }
    else if (calc.aiMode === 'none') { tagText = '铁饭碗模式'; tagColor = COLORS.emeraldHi; }
    else { tagText = 'AI 不早于退休'; tagColor = COLORS.amberHi; }
    ctx.fillStyle = tagColor;
    ctx.font = cfont(600, 14, SANS_CANVAS);
    ctx.textAlign = 'right';
    ctx.fillText(tagText, XR, 497);
    var tagW = ctx.measureText(tagText).width;
    ctx.beginPath();
    ctx.arc(XR - tagW - 13, 492, 4, 0, Math.PI * 2);
    ctx.fill();

    drawHLine(ctx, X, XR, 526, 'rgba(242,236,223,0.16)', 1.5);

    // ── 四个关键数字 ────────────────────────────────────────
    drawLabelLine(ctx, '累计缴费', 'PAID IN', X, 574);
    drawLabelLine(ctx, '折后月领', 'MONTHLY PENSION', 560, 574);

    ctx.textAlign = 'left';
    ctx.font = cfont(700, 48, SERIF_CANVAS);
    ctx.fillStyle = ok ? COLORS.amberHi : COLORS.muted;
    ctx.fillText(ok ? cny(calc.totalContributed) : '¥0', X, 628);
    ctx.fillStyle = ok ? COLORS.emeraldHi : COLORS.muted;
    ctx.fillText(ok ? cny(calc.effectiveMonthlyPension) : '—', 560, 628);

    drawHLine(ctx, X, XR, 646, 'rgba(242,236,223,0.11)', 1.2);

    var marginEn = !ok ? 'NO DATA' : (late ? 'MARGIN · GAP' : (exact ? 'MARGIN · EVEN' : 'MARGIN · SURPLUS'));
    drawLabelLine(ctx, '回本所需', 'YEARS TO BREAKEVEN', X, 674);
    drawLabelLine(ctx, '距预期寿命', marginEn, 560, 674);

    ctx.font = cfont(700, 48, SERIF_CANVAS);
    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.bone;
    ctx.fillText(ok ? years(calc.paybackYears) : '—', X, 728);
    ctx.fillStyle = !ok ? COLORS.muted : (late ? COLORS.alertHi : (exact ? COLORS.amberHi : COLORS.emeraldHi));
    ctx.fillText(!ok ? '—' : (late ? '−' + fmt1(calc.gapYears) + ' 年' : (exact ? '±0.0 年' : '+' + fmt1(calc.surplusYears) + ' 年')), 560, 728);

    drawVLine(ctx, 534, 548, 746, 'rgba(242,236,223,0.11)', 1.2);
    drawHLine(ctx, X, XR, 746, 'rgba(242,236,223,0.16)', 1.5);

    // ── 两条曲线 ────────────────────────────────────────────
    if (ok) {
      drawLabelLine(ctx, '两条曲线', 'CUMULATIVE PAID VS RECEIVED', X, 780);
      ctx.fillStyle = COLORS.faint;
      ctx.font = cfont(500, 12, SANS_CANVAS);
      ctx.textAlign = 'right';
      ctx.fillText('AGES ' + calc.inputs.age + ' — 105', XR, 780);
      drawPosterMiniChart(ctx, calc);
    } else {
      drawLabelLine(ctx, '两条曲线', 'CUMULATIVE PAID VS RECEIVED', X, 780);
      ctx.fillStyle = COLORS.alertHi;
      ctx.font = cfont(600, 34, SERIF_CANVAS);
      ctx.textAlign = 'left';
      ctx.fillText('没有曲线，也没有交点。', X, 880);
      ctx.fillStyle = COLORS.muted;
      ctx.font = cfont(500, 17, SANS_CANVAS);
      ctx.fillText('从现在到退休没有有效缴费年份，模型拒绝除以零。', X, 916);
    }

    drawHLine(ctx, X, XR, 1014, 'rgba(242,236,223,0.16)', 1.5);

    // ── 判词 ────────────────────────────────────────────────
    drawLabelLine(ctx, '判词', 'THE VERDICT', X, 1046, COLORS.emeraldHi);
    ctx.fillStyle = COLORS.bone;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    drawParagraph(ctx, verdict.lead + (verdict.coda ? ' ' + verdict.coda : ''), X, 1084, 610, 5, [26, 24]);

    // ── 公式与页脚 ──────────────────────────────────────────
    drawHLine(ctx, X, XR, 1264, 'rgba(242,236,223,0.16)', 1.5);

    ctx.fillStyle = COLORS.muted;
    ctx.font = cfont(500, 14, SANS_CANVAS);
    ctx.textAlign = 'left';
    ctx.fillText('回本年龄 = 退休年龄 + 累计缴费 ÷（折后月领 × 12）', X, 1293);
    ctx.fillStyle = COLORS.faint;
    ctx.font = cfont(500, 13.5, SANS_CANVAS);
    ctx.fillText('累计缴费 = 每月缴费 × 12 × 有效缴费年数　·　折后月领 = 退休后月领 × 有效缴费年数 ÷ 距退休年数（AI 折减时）', X, 1317, 900);

    ctx.fillStyle = COLORS.faint;
    ctx.font = cfont(500, 12, SANS_CANVAS);
    ctx.fillText('娱乐性讽刺工具，不构成任何建议。 · MODEL / YK-2026', X, 1342);

    ctx.fillStyle = COLORS.bone2;
    ctx.font = cfont(600, 12, SANS_CANVAS);
    drawTracked(ctx, '回本 / BREAKEVEN', X, 1370, 2.4, 'left');
    ctx.fillStyle = COLORS.faint;
    ctx.font = cfont(500, 11, MONO_CANVAS);
    ctx.textAlign = 'right';
    ctx.fillText('01 / 01', XR, 1370);

    // 纸张颗粒（位于正文之上、印章之下）
    var tile = getNoiseTile();
    if (tile) {
      ctx.save();
      var pattern = ctx.createPattern(tile, 'repeat');
      if (pattern) {
        ctx.globalAlpha = 0.62;
        ctx.fillStyle = pattern;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
    }

    if (opts.seal) drawSealOnCanvas(ctx, POSTER.sealX, POSTER.sealY);
    ctx.restore();
  }

  /* ======================================================================
     浮层：打开 / 关闭 / 焦点管理 / 下载 / 复制
     ====================================================================== */

  function setBillStatus(text, tone) {
    if (!els.billStatus) return;
    els.billStatus.textContent = text || '';
    if (tone) els.billStatus.setAttribute('data-tone', tone);
    else els.billStatus.removeAttribute('data-tone');
  }

  function posterAria(calc, displayName) {
    var parts = ['命运账单海报，致' + displayName];
    if (calc.status !== 'ok') {
      parts.push('结论：无有效缴费，不具备回本条件');
      parts.push('累计缴费 ¥0');
    } else if (calc.outcome === 'gap') {
      parts.push('回本无望：回本年龄 ' + fmt1(calc.breakevenAge) + ' 岁，晚于预期寿命 ' + calc.inputs.life + ' 岁，缺口 ' + fmt1(calc.gapYears) + ' 年');
      parts.push('累计缴费 ' + cny(calc.totalContributed) + '，折后月领 ' + cny(calc.effectiveMonthlyPension));
    } else {
      parts.push('回本年龄 ' + fmt1(calc.breakevenAge) + ' 岁，' + (calc.outcome === 'exact' ? '与预期寿命持平' : '盈余 ' + fmt1(calc.surplusYears) + ' 年'));
      parts.push('累计缴费 ' + cny(calc.totalContributed) + '，折后月领 ' + cny(calc.effectiveMonthlyPension));
    }
    return parts.join('；') + '。';
  }

  function renderPosterPreview(calc, rawName, meta) {
    if (!els.posterCanvas || !els.posterCanvas.getContext) return;
    var ctx = els.posterCanvas.getContext('2d');
    if (!ctx) return;
    var m = meta || getBillMeta(calc);
    var displayName = displayNameFor(rawName);
    try {
      drawPoster(ctx, calc, displayName, { seal: false, billNo: m.billNo, date: m.date.dot });
      els.posterCanvas.setAttribute('aria-label', posterAria(calc, displayName));
    } catch (err) {
      setBillStatus('海报预览绘制失败，仍可尝试“复制摘要”。', 'err');
    }
  }

  function fillBillFacts(calc, meta) {
    var ok = calc.status === 'ok';
    var ageText, ageTone, marginText, marginTone, formula;

    if (!ok) {
      ageText = '无解';
      ageTone = 'none';
      marginText = '—';
      marginTone = 'none';
      formula = '当前无有效缴费，模型不计算回本年龄。';
    } else {
      if (calc.outcome === 'gap') {
        ageText = fmt1(calc.breakevenAge) + ' 岁 · 不回本';
        ageTone = 'late';
        marginText = '−' + nf1.format(calc.gapYears) + ' 年 · 缺口';
        marginTone = 'late';
      } else if (calc.outcome === 'exact') {
        ageText = fmt1(calc.breakevenAge) + ' 岁';
        ageTone = 'exact';
        marginText = '±0.0 年 · 持平';
        marginTone = 'exact';
      } else {
        ageText = fmt1(calc.breakevenAge) + ' 岁';
        ageTone = 'ok';
        marginText = '+' + nf1.format(calc.surplusYears) + ' 年 · 盈余';
        marginTone = 'ok';
      }
      if (calc.aiCut) {
        formula = '回本年龄 = 退休年龄 + 累计缴费 ÷（折后月领 × 12）；折后月领 = 名义月领 × 有效缴费年数 ÷ 距退休年数。';
      } else if (calc.aiMode === 'none') {
        formula = '回本年龄 = 退休年龄 + 累计缴费 ÷（月领 × 12）；按缴满至退休、足额月领计算。';
      } else {
        formula = '回本年龄 = 退休年龄 + 累计缴费 ÷（月领 × 12）；AI 不早于退休，视同足额。';
      }
    }

    els.billFactAge.textContent = ageText;
    els.billFactAge.setAttribute('data-tone', ageTone);
    els.billFactPaid.textContent = cny(calc.totalContributed);
    els.billFactMonthly.textContent = ok ? cny(calc.effectiveMonthlyPension) : '—';
    els.billFactMargin.textContent = marginText;
    els.billFactMargin.setAttribute('data-tone', marginTone);
    els.billFormulaText.textContent = formula;
    if (els.billBarNo) els.billBarNo.textContent = meta.billNo;
  }

  function getFocusable(container) {
    return $$('button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])', container).filter(function (el) {
      if (el.disabled) return false;
      if (el.getAttribute('aria-hidden') === 'true') return false;
      return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    });
  }

  function openBill(event) {
    if (state.billOpen) return;
    var calc = state.calc;
    if (!calc) return;
    var meta = getBillMeta(calc);
    state.lastFacts = meta;
    state.lastFocused = (event && event.currentTarget && event.currentTarget.hasAttribute && event.currentTarget.hasAttribute('data-open-bill'))
      ? event.currentTarget
      : document.activeElement;
    state.billOpen = true;
    state.downloading = false;

    els.billName.value = state.name;
    fillBillFacts(calc, meta);
    setBillStatus('', '');
    els.copyFallback.hidden = true;
    els.billDownload.removeAttribute('aria-busy');
    els.billDownload.removeAttribute('aria-disabled');
    renderPosterPreview(calc, state.name, meta);

    // 锁住页面：inert + aria-hidden + 滚动条补偿
    els.page.setAttribute('inert', '');
    els.page.setAttribute('aria-hidden', 'true');
    var sbw = window.innerWidth - document.documentElement.clientWidth;
    if (sbw > 0) document.body.style.paddingRight = sbw + 'px';
    document.body.classList.add('modal-open');

    els.modal.hidden = false;
    els.billDialog.classList.remove('is-open');
    void els.billDialog.offsetWidth;
    window.requestAnimationFrame(function () {
      if (state.billOpen) els.billDialog.classList.add('is-open');
    });

    try { els.billClose.focus({ preventScroll: true }); } catch (err) { els.billClose.focus(); }
  }

  function closeBill() {
    if (!state.billOpen) return;
    state.billOpen = false;
    state.downloading = false;
    els.billDialog.classList.remove('is-open');
    els.modal.hidden = true;
    document.body.classList.remove('modal-open');
    document.body.style.paddingRight = '';
    els.page.removeAttribute('inert');
    els.page.removeAttribute('aria-hidden');
    els.copyFallback.hidden = true;
    setBillStatus('', '');

    var target = state.lastFocused;
    state.lastFocused = null;
    if (target && typeof target.focus === 'function' && document.contains(target)) {
      try { target.focus({ preventScroll: true }); } catch (err) { target.focus(); }
    }
  }

  function schedulePosterPreview() {
    if (state.posterRaf) cancelAnimationFrame(state.posterRaf);
    state.posterRaf = requestAnimationFrame(function () {
      state.posterRaf = 0;
      if (!state.billOpen || !state.calc) return;
      renderPosterPreview(state.calc, state.name, state.lastFacts || getBillMeta(state.calc));
    });
  }

  function handleDownload() {
    if (state.downloading) return;
    var calc = state.calc;
    if (!calc) return;
    if (!els.posterCanvas || !els.posterCanvas.getContext) {
      setBillStatus('当前浏览器不支持 Canvas，无法生成海报；请改用“复制摘要”。', 'err');
      return;
    }
    state.downloading = true;
    els.billDownload.setAttribute('aria-busy', 'true');
    els.billDownload.setAttribute('aria-disabled', 'true');
    setBillStatus('正在本机绘制 1080 × 1440 海报…', '');

    var finish = function (blob) {
      state.downloading = false;
      els.billDownload.removeAttribute('aria-busy');
      els.billDownload.removeAttribute('aria-disabled');
      if (!blob) {
        setBillStatus('海报生成失败，请改用“复制摘要”。', 'err');
        return;
      }
      try {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = '回本-命运账单-' + safeFileName(displayNameFor(state.name)) + '.png';
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
        setBillStatus('海报已生成并开始下载（1080 × 1440 PNG）。', 'ok');
      } catch (err) {
        setBillStatus('海报已生成，但触发下载失败；请改用“复制摘要”。', 'err');
      }
    };

    try {
      var meta = getBillMeta(calc);
      var out = document.createElement('canvas');
      out.width = POSTER.W;
      out.height = POSTER.H;
      var ctx = out.getContext('2d');
      if (!ctx) throw new Error('2d context unavailable');
      drawPoster(ctx, calc, displayNameFor(state.name), { seal: true, billNo: meta.billNo, date: meta.date.dot });

      if (typeof out.toBlob === 'function') {
        out.toBlob(function (blob) { finish(blob); }, 'image/png');
      } else {
        var a = document.createElement('a');
        a.href = out.toDataURL('image/png');
        a.download = '回本-命运账单-' + safeFileName(displayNameFor(state.name)) + '.png';
        document.body.appendChild(a);
        a.click();
        a.remove();
        finish(new Blob([out.toDataURL('image/png')], { type: 'image/png' }));
      }
    } catch (err) {
      finish(null);
    }
  }

  function billSummaryText(calc, displayName) {
    var meta = getBillMeta(calc);
    var ok = calc.status === 'ok';
    var cmp = aiComparison(calc);
    var verdict = buildVerdict(calc, cmp);
    var note = aiNoteFor(calc, cmp);
    var lines = [];

    lines.push('回本 / BREAKEVEN — 命运账单');
    lines.push('账单编号：' + meta.billNo + '　日期：' + meta.date.dot);
    lines.push('抬头：' + displayName);
    lines.push('');

    if (!ok) {
      lines.push('【结论】无解：无有效缴费，不具备回本条件。');
    } else if (calc.outcome === 'gap') {
      lines.push('【结论】回本无望：回本年龄 ' + fmt1(calc.breakevenAge) + ' 岁，预期寿命 ' + fmt1(calc.inputs.life) + ' 岁，缺口 ' + years(calc.gapYears) + '。');
    } else if (calc.outcome === 'exact') {
      lines.push('【结论】回本年龄 ' + fmt1(calc.breakevenAge) + ' 岁，与预期寿命持平。');
    } else {
      lines.push('【结论】回本年龄 ' + fmt1(calc.breakevenAge) + ' 岁，预期寿命 ' + fmt1(calc.inputs.life) + ' 岁，盈余 ' + years(calc.surplusYears) + '。');
    }

    lines.push('');
    lines.push('【数字】');
    lines.push('· 累计缴费：' + cny(calc.totalContributed) + (ok ? '（缴满 ' + calc.yearsToRetire + ' 年：' + cny(calc.fullCareerContributed) + '）' : ''));
    lines.push('· 折后月领：' + (ok ? cny(calc.effectiveMonthlyPension) + '（名义 ' + cny(calc.inputs.pension) + '）' : '—'));
    if (ok) {
      lines.push('· 回本所需：' + years(calc.paybackYears) + '（自 ' + calc.inputs.retireAge + ' 岁退休起算）');
      lines.push('· 距预期寿命：' + signedYears(calc.outcome === 'gap' ? -calc.gapYears : (calc.outcome === 'exact' ? 0 : calc.surplusYears)) + '（' + (calc.outcome === 'gap' ? '缺口' : (calc.outcome === 'exact' ? '持平' : '盈余')) + '）');
      lines.push('· AI 影响：' + (calc.aiCut
        ? '少缴 ' + cny(calc.missedContribution) + '；按“少缴仍足额月领”的账面口径，回本推迟 ' + years(calc.delayYears)
        : '未少缴；回本推迟 0.0 年'));
    } else {
      lines.push('· AI 影响：—（无有效缴费）');
    }

    lines.push('');
    lines.push('【判词】' + verdict.lead + (verdict.coda ? ' ' + verdict.coda : ''));
    lines.push('');
    lines.push('【AI 注记】' + note);
    lines.push('');
    lines.push('【公式】');
    lines.push('距退休年数 = max(0, 退休年龄 − 当前年龄)');
    lines.push('有效缴费年数 = aiYears > 0 ? min(距退休年数, aiYears) : 距退休年数');
    lines.push('累计缴费 = 每月缴费 × 12 × 有效缴费年数');
    lines.push('折后月领 = (aiYears > 0 且 aiYears < 距退休年数) ? 退休后月领 × (有效缴费年数 ÷ 距退休年数) : 退休后月领');
    lines.push('回本所需年数 = 累计缴费 ÷ (折后月领 × 12)');
    lines.push('回本年龄 = 退休年龄 + 回本所需年数');
    lines.push('寿命差额 = 预期寿命 − 回本年龄（正数为盈余，负数为缺口）');
    lines.push('回本推迟 = 回本年龄 − (退休年龄 + 累计缴费 ÷ (退休后月领 × 12))（仅展示，相对“少缴仍足额月领”口径）');
    lines.push('');
    lines.push('【免责声明】娱乐性讽刺工具，不构成任何建议。');
    lines.push('回本 / BREAKEVEN · MODEL / YK-2026');
    return lines.join('\n');
  }

  function copySummary() {
    var calc = state.calc;
    if (!calc) return;
    var text = billSummaryText(calc, displayNameFor(state.name));

    var showFallback = function () {
      els.copyText.value = text;
      els.copyFallback.hidden = false;
      els.copyText.focus();
      try { els.copyText.select(); } catch (err) { /* noop */ }
      setBillStatus('自动复制失败：摘要已展开，请手动全选复制。', 'err');
    };

    var legacyCopy = function () {
      var ok = false;
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.left = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        try { ok = document.execCommand('copy'); } catch (err) { ok = false; }
        ta.remove();
      } catch (err) {
        ok = false;
      }
      if (ok) {
        els.copyFallback.hidden = true;
        setBillStatus('摘要已复制到剪贴板。', 'ok');
        try { els.billCopy.focus({ preventScroll: true }); } catch (err) { els.billCopy.focus(); }
      } else {
        showFallback();
      }
    };

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () {
        els.copyFallback.hidden = true;
        setBillStatus('摘要已复制到剪贴板。', 'ok');
      }).catch(function () {
        legacyCopy();
      });
    } else {
      legacyCopy();
    }
  }

  /* ======================================================================
     输入、预设与提交
     ====================================================================== */

  function cancelInputTween() {
    if (state.tweenRaf) {
      cancelAnimationFrame(state.tweenRaf);
      state.tweenRaf = 0;
    }
    state.tweenTarget = null;
  }

  function markFieldInvalid(key, message) {
    var f = fields[key];
    if (!f) return;
    f.wrap.classList.add('is-invalid');
    f.input.setAttribute('aria-invalid', 'true');
    f.hint.textContent = message;
  }

  function clearFieldInvalid(key) {
    var f = fields[key];
    if (!f) return;
    f.wrap.classList.remove('is-invalid');
    f.input.removeAttribute('aria-invalid');
  }

  function commitInputs(nextInputs, options) {
    var opts = options || {};
    cancelInputTween();
    state.inputs = Model.normalizeInputs(nextInputs);
    var calc = Model.calculate(state.inputs);
    state.calc = calc;
    renderAll(calc, {
      chart: opts.chart || 'animate',
      ticker: true,
      timeline: true,
      announce: opts.announce !== false,
      updatePreset: true
    });
    return calc;
  }

  function commitField(key, value, options) {
    var next = Object.assign({}, state.inputs);
    next[key] = value;
    clearFieldInvalid(key);
    return commitInputs(next, options);
  }

  function buildPresets() {
    if (!els.presets) return;
    els.presets.innerHTML = PRESETS.map(function (p) {
      return '<button type="button" class="preset" data-preset="' + p.id + '" aria-pressed="false" title="' + p.description + '">' +
        '<span class="preset__key" aria-hidden="true">' + p.key + '</span>' +
        '<span class="preset__body"><span class="preset__name">' + p.name + '</span><span class="preset__note">' + p.note + '</span></span>' +
        '</button>';
    }).join('');
    $$('.preset', els.presets).forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyPreset(btn.getAttribute('data-preset'));
      });
    });
  }

  function applyPreset(id) {
    var preset = null;
    for (var i = 0; i < PRESETS.length; i += 1) {
      if (PRESETS[i].id === id) { preset = PRESETS[i]; break; }
    }
    if (!preset) return;

    cancelInputTween();
    chart.cancelAnimation();

    var from = Object.assign({}, state.inputs);
    var targetInputs = Model.normalizeInputs(preset.values);

    state.activePresetId = id;
    syncPresetButtons();

    if (reduceMotion || sameInputs(from, targetInputs)) {
      state.inputs = targetInputs;
      var instant = Model.calculate(targetInputs);
      state.calc = instant;
      renderAll(instant, { chart: 'animate', ticker: true, timeline: true, announce: true, updatePreset: true });
      return;
    }

    var duration = 720;
    var startTime = performance.now();
    state.tweenTarget = targetInputs;

    var step = function (now) {
      state.tweenRaf = 0;
      var p = clamp((now - startTime) / duration, 0, 1);
      var eased = easeInOutCubic(p);
      var closed = p >= 1 || reduceMotion;
      var cur = {};
      FIELD_ORDER.forEach(function (key) {
        cur[key] = Math.round(from[key] + (targetInputs[key] - from[key]) * (closed ? 1 : eased));
      });

      if (closed) {
        state.inputs = Model.normalizeInputs(targetInputs);
        var done = Model.calculate(state.inputs);
        state.calc = done;
        state.tweenTarget = null;
        renderAll(done, { chart: 'none', ticker: true, timeline: true, announce: true, updatePreset: true });
      } else {
        state.inputs = cur;
        var calc = Model.calculate(cur);
        state.calc = calc;
        renderAll(calc, { chart: 'none', ticker: false, timeline: false, announce: false, updatePreset: false });
        state.tweenRaf = requestAnimationFrame(step);
      }
    };

    state.tweenRaf = requestAnimationFrame(step);
  }

  function bindFieldEvents() {
    FIELD_ORDER.forEach(function (key) {
      var f = fields[key];
      if (!f || !f.input || !f.range) return;
      var def = FIELDS[key];

      // 以模型字段定义为准同步控件范围
      f.input.min = String(def.min);
      f.input.max = String(def.max);
      f.input.step = String(def.step);
      f.range.min = String(def.min);
      f.range.max = String(def.max);
      f.range.step = String(def.step);

      f.stepBtns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (btn.getAttribute('aria-disabled') === 'true') return;
          var delta = Number(btn.getAttribute('data-step')) || 0;
          cancelInputTween();
          var nextVal = Model.clampValue(key, state.inputs[key] + delta * def.step);
          if (nextVal === state.inputs[key]) return;
          commitField(key, nextVal, { chart: 'animate' });
        });
      });

      f.range.addEventListener('input', function () {
        cancelInputTween();
        var val = Model.clampValue(key, f.range.value);
        commitField(key, val, { chart: 'animate' });
      });

      f.input.addEventListener('input', function () {
        cancelInputTween();
        var raw = f.input.value;
        if (raw === '') {
          markFieldInvalid(key, '请输入数字，离开后恢复上一次有效值');
          return;
        }
        var n = Number(raw);
        if (!Number.isFinite(n)) {
          markFieldInvalid(key, '请输入数字，离开后恢复上一次有效值');
          return;
        }
        if (n < def.min || n > def.max) {
          markFieldInvalid(key, '范围 ' + fmtInt(def.min) + '–' + fmtInt(def.max) + '，离开后自动调整');
          return;
        }
        var v = Model.clampValue(key, raw);
        clearFieldInvalid(key);
        if (v === state.inputs[key]) {
          renderControls(state.calc, true);
          return;
        }
        commitField(key, v, { chart: 'animate' });
      });

      f.input.addEventListener('focus', function () {
        // 预设补间进行中：用户一旦把焦点移入输入框，就停在当前中间值，交给用户接管
        if (state.tweenRaf) {
          cancelInputTween();
          var current = Model.calculate(state.inputs);
          state.calc = current;
          renderAll(current, { chart: 'none', ticker: true, timeline: true, announce: true, updatePreset: true });
        }
      });

      f.input.addEventListener('blur', function () {
        var raw = f.input.value;
        var n = Number(raw);
        var v = (raw === '' || !Number.isFinite(n)) ? state.inputs[key] : Model.clampValue(key, raw);
        clearFieldInvalid(key);
        commitField(key, v, { chart: 'animate' });
      });

      f.input.addEventListener('keydown', function (event) {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault();
          cancelInputTween();
          var dir = event.key === 'ArrowUp' ? 1 : -1;
          var v = Model.clampValue(key, state.inputs[key] + dir * def.step);
          commitField(key, v, { chart: 'animate' });
        } else if (event.key === 'Enter') {
          event.preventDefault();
          f.input.blur();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          f.input.value = String(state.inputs[key]);
          clearFieldInvalid(key);
          f.input.blur();
        }
      });
    });

    if (els.resetBtn) {
      els.resetBtn.addEventListener('click', function () { applyPreset('standard'); });
    }
  }

  function bindModalEvents() {
    $$('[data-open-bill]').forEach(function (btn) {
      btn.addEventListener('click', openBill);
    });
    if (els.billClose) els.billClose.addEventListener('click', closeBill);
    if (els.modal) {
      els.modal.addEventListener('click', function (event) {
        if (event.target && event.target.getAttribute && event.target.getAttribute('data-close-bill') !== null) {
          closeBill();
        }
      });
    }
    if (els.billDownload) els.billDownload.addEventListener('click', handleDownload);
    if (els.billCopy) els.billCopy.addEventListener('click', copySummary);
    if (els.billName) {
      els.billName.addEventListener('input', function () {
        state.name = els.billName.value;
        schedulePosterPreview();
      });
    }

    document.addEventListener('keydown', function (event) {
      if (!state.billOpen) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeBill();
        return;
      }
      if (event.key !== 'Tab' || !els.billDialog) return;
      var list = getFocusable(els.billDialog);
      if (!list.length) {
        event.preventDefault();
        els.billDialog.focus();
        return;
      }
      var first = list[0];
      var last = list[list.length - 1];
      var active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || active === els.billDialog || !els.billDialog.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !els.billDialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    });
  }

  /* ======================================================================
     氛围：鼠标光晕、滚动进度、打印、减少动效
     ====================================================================== */

  function initAura() {
    var aura = els.bounceAura;
    if (!aura) return;
    var fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    var raf = 0;
    var px = 0;
    var py = 0;

    function place(x, y) {
      px = x;
      py = y;
      if (!raf) {
        raf = requestAnimationFrame(function () {
          raf = 0;
          aura.style.transform = 'translate3d(' + px + 'px, ' + py + 'px, 0)';
        });
      }
    }

    function initial() {
      if (!fine.matches || reduceMotion) return;
      var x = Math.min(window.innerWidth - 30, window.innerWidth * 0.72);
      var y = Math.min(430, window.innerHeight * 0.46);
      px = x;
      py = y;
      aura.style.transform = 'translate3d(' + x + 'px, ' + y + 'px, 0)';
      aura.classList.add('is-on');
    }

    document.addEventListener('pointermove', function (event) {
      if (event.pointerType && event.pointerType !== 'mouse') return;
      if (!fine.matches || reduceMotion) return;
      place(event.clientX, event.clientY);
      if (!aura.classList.contains('is-on')) aura.classList.add('is-on');
    }, { passive: true });

    document.addEventListener('pointerleave', function () {
      if (!reduceMotion && fine.matches) aura.classList.add('is-on');
    });

    if (fine.addEventListener) {
      fine.addEventListener('change', function () {
        if (!fine.matches) aura.classList.remove('is-on');
        else initial();
      });
    }

    initial();
  }

  function initScrollProgress() {
    var bar = els.scrollProgress;
    if (!bar) return;
    var raf = 0;
    function update() {
      var doc = document.documentElement;
      var max = doc.scrollHeight - window.innerHeight;
      var p = max > 0 ? clamp(window.scrollY / max, 0, 1) : 0;
      bar.style.transform = 'scaleX(' + p.toFixed(4) + ')';
    }
    window.addEventListener('scroll', function () {
      if (raf) return;
      raf = requestAnimationFrame(function () {
        raf = 0;
        update();
      });
    }, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  var printOpenedDetails = false;

  function bindPrintEvents() {
    window.addEventListener('beforeprint', function () {
      if (els.assumptionDetails && !els.assumptionDetails.open) {
        printOpenedDetails = true;
        els.assumptionDetails.open = true;
      }
    });
    window.addEventListener('afterprint', function () {
      if (printOpenedDetails && els.assumptionDetails) {
        printOpenedDetails = false;
        els.assumptionDetails.open = false;
      }
    });
  }

  function bindMotionEvents() {
    var handler = function (event) {
      reduceMotion = event.matches;
      if (els.bounceAura && reduceMotion) {
        els.bounceAura.classList.remove('is-on');
      }
    };
    if (motionQuery.addEventListener) motionQuery.addEventListener('change', handler);
    else if (motionQuery.addListener) motionQuery.addListener(handler);
  }

  /* ======================================================================
     启动
     ====================================================================== */

  function init() {
    var today = getToday();
    if (els.todayLabel) {
      els.todayLabel.textContent = today.dot;
      els.todayLabel.setAttribute('datetime', today.iso);
    }
    if (els.yearNow) els.yearNow.textContent = today.year;

    buildTicker();
    buildPresets();
    bindFieldEvents();
    bindModalEvents();
    bindPrintEvents();
    bindMotionEvents();
    initAura();
    initScrollProgress();
    chart.init();

    state.inputs = Model.createDefaultInputs();
    state.calc = Model.calculate(state.inputs);
    state.activePresetId = activePresetFor(state.inputs);
    renderAll(state.calc, { chart: 'none', ticker: true, timeline: true, announce: false, updatePreset: true });
    syncPresetButtons();
  }

  init();

})();
