/* =============================================================
   TABI CART — app.js
   의존성 없음. 리스트는 localStorage, 공유는 URL 해시(base64).
   ============================================================= */
(function () {
  'use strict';

  var CFG = window.TABI_CONFIG || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var K_STATE = 'tabicart.state.v1';
  var K_RATE = 'tabicart.rate.v1';

  var MIN = CFG.TAXFREE_MIN || 5000;
  var CAP = CFG.TAXFREE_CONSUMABLE_MAX || 500000;
  var FALLBACK_PER100 = CFG.RATE_FALLBACK_PER_100 || 834.9;

  var state = { items: [], mode: 'taxin', cat: 'donki' };
  var rate = { per1: FALLBACK_PER100 / 100, at: 0, source: 'default', user: false };
  var freshId = null;

  /* ---------------- 숫자/문자 ---------------- */
  function fmt(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function yen(n) { return '¥' + fmt(n); }
  function won(n) { return fmt(n) + '원'; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { return Math.max(0, Math.round(Number(v) || 0)); }
  function uid() { return Math.random().toString(36).slice(2, 9); }

  /* ---------------- 계산 ---------------- */
  function compute() {
    var groups = { c: { pre: 0, incl: 0, tax: 0 }, g: { pre: 0, incl: 0, tax: 0 } };
    var totalIncl = 0, totalPre = 0, excluded = 0;

    state.items.forEach(function (it) {
      var r = it.rate || 0.1;
      var raw = it.yen * it.qty;
      var incl = state.mode === 'taxin' ? raw : raw * (1 + r);
      var pre = incl / (1 + r);
      totalIncl += incl;
      totalPre += pre;
      if (it.kind === 'x') { excluded += incl; return; }
      var g = groups[it.kind] || groups.c;
      g.pre += pre; g.incl += incl; g.tax += incl - pre;
    });

    var list = [];
    ['c', 'g'].forEach(function (k) {
      var g = groups[k];
      if (g.pre <= 0.01 && g.incl <= 0.01) return;
      var overCap = k === 'c' && g.pre > CAP;
      var ok = g.pre >= MIN - 0.01 && !overCap;
      list.push({
        key: k,
        label: k === 'c' ? '소모품' : '일반물품',
        pre: g.pre, incl: g.incl, tax: g.tax,
        ok: ok, overCap: overCap,
        pct: Math.min(100, (g.pre / MIN) * 100),
        remain: Math.max(0, MIN - g.pre)
      });
    });

    var refund = list.filter(function (g) { return g.ok; })
      .reduce(function (s, g) { return s + g.tax; }, 0);
    var okCount = list.filter(function (g) { return g.ok; }).length;

    return {
      totalIncl: totalIncl,
      totalPre: totalPre,
      excluded: excluded,
      groups: list,
      refund: refund,
      payable: totalIncl - refund,
      min: MIN,
      okCount: okCount,
      allOk: list.length > 0 && okCount === list.length
    };
  }

  /* ---------------- 환율 ---------------- */
  function ratePer100() { return rate.per1 * 100; }
  function rateLabel() {
    var v = Math.round(ratePer100() * 10) / 10;
    return v % 1 === 0 ? String(v) : v.toFixed(1);
  }
  function stamp(ts) {
    if (!ts) return '기본값';
    var d = new Date(ts);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return (d.getMonth() + 1) + '/' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) + ' 갱신';
  }

  function renderRate() {
    var noEl = $('#ticketNo');
    if (noEl) noEl.textContent = todayStamp();
    $('#mastRate').textContent = rateLabel();
    $('#rateVal').textContent = rateLabel();
    $('#rateSub').textContent = '1엔 ' + rate.per1.toFixed(3) + '원';
    $('#rateTime').textContent = stamp(rate.at);
    $('#rateSrc').textContent = rate.user ? '내가 입력한 환율' : (rate.source === 'auto' ? '자동 조회' : '기본값');
  }

  function applyRate(next) {
    if (!next || !isFinite(next.per1) || next.per1 <= 0) return;
    rate.per1 = next.per1;
    rate.at = next.at || 0;
    rate.source = next.source || 'auto';
    rate.user = !!next.user;
    renderRate();
    renderAll();
  }

  function fetchRate(force) {
    var cached = null;
    try { cached = JSON.parse(localStorage.getItem(K_RATE) || 'null'); } catch (e) { cached = null; }

    if (cached && cached.per1 > 0) {
      applyRate(cached);
      if (!force && cached.at && (Date.now() - cached.at) < (CFG.RATE_CACHE_HOURS || 6) * 3600 * 1000) return;
    }

    fetch(CFG.RATE_API, { cache: 'no-store' })
      .then(function (res) { return res.ok ? res.json() : Promise.reject(new Error('http')); })
      .then(function (j) {
        var krw = j && j.rates && j.rates.KRW;
        if (!krw || !isFinite(krw)) return Promise.reject(new Error('rate'));
        var next = { per1: Number(krw), at: Date.now(), source: 'auto', user: false };
        try { localStorage.setItem(K_RATE, JSON.stringify(next)); } catch (e) {}
        if (!rate.user) applyRate(next);
      })
      .catch(function () {
        if (!cached) { rate.source = 'default'; rate.at = 0; renderRate(); renderAll(); }
      });
  }

  /* ---------------- 저장 ---------------- */
  function save() {
    try {
      localStorage.setItem(K_STATE, JSON.stringify({ items: state.items, mode: state.mode }));
      var el = $('#mastSaved');
      if (el) {
        el.textContent = '저장됨 ✓';
        el.classList.add('is-live');
        clearTimeout(save._t);
        save._t = setTimeout(function () {
          el.textContent = '자동 저장';
          el.classList.remove('is-live');
        }, 1600);
      }
    } catch (e) {}
  }

  function load() {
    var raw = null;
    try { raw = JSON.parse(localStorage.getItem(K_STATE) || 'null'); } catch (e) { raw = null; }
    if (!raw || !Array.isArray(raw.items)) return;
    state.items = raw.items.filter(function (i) { return i && i.name; }).map(function (i) {
      return {
        id: i.id || uid(),
        name: String(i.name).slice(0, 40),
        yen: num(i.yen),
        qty: Math.min(99, Math.max(1, num(i.qty) || 1)),
        kind: i.kind === 'g' || i.kind === 'x' ? i.kind : 'c',
        rate: i.rate === 0.08 ? 0.08 : 0.1
      };
    }).filter(function (i) { return i.yen > 0; });
    if (raw.mode === 'taxex') state.mode = 'taxex';
  }

  /* ---------------- 품목 담기 ---------------- */
  function addItem(item) {
    var found = state.items.filter(function (i) {
      return i.name === item.name && i.yen === item.yen && i.kind === item.kind;
    })[0];
    if (found) {
      found.qty = Math.min(99, found.qty + (item.qty || 1));
      freshId = found.id;
    } else {
      var it = {
        id: uid(), name: item.name, yen: item.yen,
        qty: Math.min(99, item.qty || 1), kind: item.kind || 'c', rate: item.rate || 0.1
      };
      state.items.push(it);
      freshId = it.id;
    }
    save();
    renderAll();
  }

  /* ---------------- 렌더: 칩 ---------------- */
  var ICONS = {
    donki: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4.4 6.7h11.2l-1 8.5a1.4 1.4 0 0 1-1.4 1.2H6.8a1.4 1.4 0 0 1-1.4-1.2z"/><path d="M7.4 6.7V5.3a2.6 2.6 0 0 1 5.2 0v1.4"/></svg>',
    conveni: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3.6l6.2 10.6a1 1 0 0 1-.87 1.5H4.67a1 1 0 0 1-.87-1.5z"/><path d="M7.6 12.4h4.8"/></svg>',
    drug: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="7.3" width="13.2" height="5.4" rx="2.7"/><path d="M10 7.3v5.4"/></svg>',
    etc: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 3.6H16a.4.4 0 0 1 .4.4v5.4l-6.7 6.7a1.2 1.2 0 0 1-1.7 0L4 12.1a1.2 1.2 0 0 1 0-1.7z"/><circle cx="12.9" cy="6.8" r="1"/></svg>'
  };

  function renderChips() {
    var cat = state.cat;
    var list = (CFG.CATALOG && CFG.CATALOG[cat]) || [];
    var ico = ICONS[cat] || ICONS.etc;
    var wrap = $('#chips');
    wrap.innerHTML = list.map(function (it, idx) {
      return '<button type="button" class="chip" data-idx="' + idx + '" data-cat="' + cat + '" style="--i:' + idx + '">' +
        '<span class="chip__ico" aria-hidden="true">' + ico + '</span>' +
        '<span class="chip__txt">' +
          '<span class="chip__n">' + esc(it.n) + '</span>' +
          '<span class="chip__p">' + yen(it.p) + (it.k === 'x' ? ' · 면세 제외' : '') + '</span>' +
        '</span>' +
        '<span class="chip__add" aria-hidden="true">+</span>' +
        '</button>';
    }).join('');
  }

  /* ---------------- 렌더: 리스트 ---------------- */
  function renderCart() {
    var wrap = $('#cartRows');
    var empty = $('#cartEmpty');
    var clearBtn = $('#clearAll');
    var badge = $('#countBadge');

    badge.textContent = String(state.items.length);
    badge.classList.toggle('is-full', state.items.length > 0);
    clearBtn.hidden = state.items.length === 0;
    empty.hidden = state.items.length > 0;

    var html = state.items.map(function (it) {
      var kindLabel = it.kind === 'x' ? '면세 제외' : it.kind === 'g' ? '일반' : '소모품';
      var cls = 'crow' + (it.id === freshId ? ' is-new' : '');
      return '<div class="' + cls + '" data-id="' + it.id + '">' +
        '<div class="crow__info">' +
          '<span class="crow__name">' + esc(it.name) + '<span class="crow__kind">' + kindLabel + '</span></span>' +
          '<span class="crow__meta">' + yen(it.yen) + ' × ' + it.qty + '</span>' +
        '</div>' +
        '<div class="step">' +
          '<button type="button" data-act="dec" aria-label="' + esc(it.name) + ' 수량 줄이기">−</button>' +
          '<output aria-label="수량">' + it.qty + '</output>' +
          '<button type="button" data-act="inc" aria-label="' + esc(it.name) + ' 수량 늘리기">+</button>' +
        '</div>' +
        '<div class="crow__sum">' +
          '<span class="crow__yen">' + yen(it.yen * it.qty) + '</span>' +
          '<span class="crow__krw">' + won(it.yen * it.qty * rate.per1) + '</span>' +
        '</div>' +
        '<button type="button" class="crow__del" data-act="del" aria-label="' + esc(it.name) + ' 삭제">×</button>' +
      '</div>';
    }).join('');

    wrap.innerHTML = html;
    freshId = null;
  }

  /* ---------------- 렌더: 요약 ---------------- */
  function barHTML(g) {
    var span = Math.max(MIN * 1.28, g.pre * 1.1);
    var basePct = Math.min(80, (MIN / span) * 100);
    var fillPct = Math.min(100, Math.max(0, (g.pre / span) * 100));
    var ticks = '';
    for (var v = 1000; v < span - 1; v += 1000) {
      var p = (v / span) * 100;
      if (Math.abs(p - basePct) < 1.5) continue;
      ticks += '<i class="tbar__tick" style="left:' + p.toFixed(2) + '%"></i>';
    }
    var val = fmt(g.pre) + ' / ' + fmt(MIN) + '엔' + (g.ok ? ' · 면세' : '');
    if (g.overCap) val = fmt(g.pre) + '엔 · 한도 초과';
    return '<div class="tbar' + (g.ok ? ' is-done' : '') + '">' +
      '<div class="tbar__top">' +
        '<span class="tbar__label">' + g.label + '</span>' +
        '<span class="tbar__val">' + val + '</span>' +
      '</div>' +
      '<div class="tbar__rail">' +
        '<i class="tbar__fill" style="width:' + fillPct.toFixed(1) + '%"></i>' +
        ticks +
        '<i class="tbar__base" style="left:' + basePct.toFixed(1) + '%"></i>' +
      '</div>' +
      '<div class="tbar__scale">' +
        '<span class="tbar__mark" style="left:' + basePct.toFixed(1) + '%">5,000</span>' +
        '<span class="tbar__end">' + fmt(span) + '엔</span>' +
      '</div>' +
    '</div>';
  }

  function statusHTML(c) {
    if (!state.items.length) return '면세 기준까지 <b>' + fmt(MIN) + '엔</b>';
    if (!c.groups.length) return '면세 대상 품목이 없어요';
    if (c.allOk) return '면세 조건 달성! 약 <b>' + won(c.refund * rate.per1) + '</b> 절약';
    if (c.okCount > 0) {
      var bad = c.groups.filter(function (g) { return !g.ok; })[0];
      if (bad.overCap) return '소모품이 <b>50만 엔</b>을 넘어 면세가 안 됩니다';
      return bad.label + '만 <b>' + fmt(bad.remain) + '엔</b> 더 담으면 면세';
    }
    var over = c.groups.filter(function (g) { return g.overCap; })[0];
    if (over) return '소모품이 <b>50만 엔</b>을 넘어 면세가 안 됩니다';
    var near = c.groups.reduce(function (a, b) { return a.remain <= b.remain ? a : b; });
    return '면세까지 <b>' + fmt(near.remain) + '엔</b> 남았어요';
  }

  function statusShort(c) {
    if (!state.items.length) return '면세까지 ' + fmt(MIN) + '엔';
    if (!c.groups.length) return '면세 대상 없음';
    if (c.allOk) return '면세 달성 · ' + won(c.refund * rate.per1) + ' 절약';
    if (c.okCount > 0) {
      var bad = c.groups.filter(function (g) { return !g.ok; })[0];
      return bad.overCap ? '소모품 50만 엔 초과' : bad.label + ' ' + fmt(bad.remain) + '엔 남음';
    }
    var over = c.groups.filter(function (g) { return g.overCap; })[0];
    if (over) return '소모품 50만 엔 초과';
    var near = c.groups.reduce(function (a, b) { return a.remain <= b.remain ? a : b; });
    return '면세까지 ' + fmt(near.remain) + '엔';
  }

  var lastStamp = false;
  function setGaugePct(text, seal) {
    var el = $('#gaugePct');
    var gauge = $('#gauge');
    if (seal) {
      el.classList.add('is-seal');
      el.textContent = '免税';
      if (!lastStamp) {
        el.style.animation = 'none';
        void el.offsetWidth;
        el.style.animation = '';
      }
    } else {
      el.classList.remove('is-seal');
      el.textContent = text;
    }
    gauge.classList.toggle('is-stamped', !!seal);
    lastStamp = !!seal;
  }

  function renderSummary() {
    var c = compute();

    $('#sumIncl').textContent = yen(c.totalIncl);
    $('#sumInclKrw').textContent = won(c.totalIncl * rate.per1);
    $('#sumPre').textContent = yen(c.totalPre);

    // 면세 게이지 (티켓·룰러)
    var bars = $('#gaugeBars');
    var stamped = c.refund > 0.5;
    if (!state.items.length) {
      bars.innerHTML = barHTML({ label: '합계', pre: 0, ok: false });
      setGaugePct('0%', false);
    } else if (!c.groups.length) {
      bars.innerHTML = '';
      setGaugePct('—', false);
    } else {
      bars.innerHTML = c.groups.map(barHTML).join('');
      var pct = stamped ? '' :
        Math.round(c.groups.reduce(function (a, b) { return a.pct >= b.pct ? a : b; }).pct) + '%';
      setGaugePct(pct, stamped);
    }
    $('#gaugeMsg').innerHTML = statusHTML(c);

    // 결제
    $('#payYen').textContent = yen(c.payable);
    $('#payKrw').textContent = '약 ' + won(c.payable * rate.per1);
    var pay = $('#pay');
    pay.classList.toggle('is-done', c.refund > 0);

    var saveEl = $('#paySave');
    $('#payLabel').textContent = c.refund > 0.5 ? '면세 적용 시 결제' : '결제 예상';
    if (c.refund > 0.5) {
      saveEl.hidden = false;
      $('#saveYen').textContent = yen(c.refund);
      $('#saveKrw').textContent = won(c.refund * rate.per1);
      $('#payNote').textContent = c.allOk ?
        '계산대에서 여권을 보여주면 이 금액으로 결제됩니다.' :
        '면세가 되는 품목만 반영한 금액이에요.';
    } else {
      saveEl.hidden = true;
      $('#payNote').textContent = state.items.length ?
        '아직 면세 조건 전이에요. 합계 그대로 결제합니다.' :
        '리스트에 담으면 면세까지 얼마나 남았는지 바로 나옵니다.';
    }

    // 모바일 바
    $('#barYen').textContent = yen(c.totalIncl);
    $('#barSub').textContent = won(c.totalIncl * rate.per1);
    var badge = $('#barBadge');
    badge.textContent = statusShort(c);
    badge.classList.toggle('is-done', c.refund > 0);

    // 세전/세후 버튼
    $$('.seg__btn').forEach(function (b) {
      var on = b.dataset.mode === state.mode;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    $('#modeHint').textContent = state.mode === 'taxin'
      ? '매장 가격표처럼 세금 포함 가격으로 계산합니다.'
      : '세전 가격으로 적힌 매장·계산서용입니다. 세금을 더해 계산합니다.';
  }

  function renderAll() {
    renderCart();
    renderSummary();
  }

  /* ---------------- 토스트 ---------------- */
  var toastT;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(function () { el.classList.remove('is-on'); }, 2200);
  }

  /* ---------------- 이미지 저장 ---------------- */
  function stampName() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate());
  }

  function todayStamp() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + '.' + p(d.getMonth() + 1) + '.' + p(d.getDate());
  }

  function exportImage() {
    var c = compute();
    if (!state.items.length) { toast('먼저 리스트에 뭔가 담아 주세요'); return; }

    var W = 1080;
    var rows = state.items.slice(0, 12);
    var more = state.items.length - rows.length;
    var rowH = 62, bandH = 46, stubH = 248;
    var listH = 58 + rows.length * rowH + (more > 0 ? 36 : 0);
    var cardH = bandH + listH + 26 + stubH;
    var top = 400;
    var footH = 286;
    var H = Math.min(1920, Math.max(1360, top + cardH + footH));

    var canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    var x = canvas.getContext('2d');
    var SANS = '"Malgun Gothic","Apple SD Gothic Neo","Pretendard","Noto Sans KR",sans-serif';
    var SERIF = '"Shippori Mincho","Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",Georgia,serif';
    var PAPER = '#F6F1E7', CARD = '#FFFCF4', INK = '#1A1917', MUTED = '#746B5A',
        FAINT = '#9C9280', LINE = '#E1D6C0', RED = '#D9381E', INDIGO = '#1D3557', BRASS = '#B58938';

    function ls(v) { try { x.letterSpacing = v; } catch (e) {} }
    function roundPath(rx, ry, rw, rh, r) {
      x.beginPath();
      if (x.roundRect) x.roundRect(rx, ry, rw, rh, r);
      else x.rect(rx, ry, rw, rh);
    }
    function fitText(s, maxW, font) {
      x.font = font;
      if (x.measureText(s).width <= maxW) return s;
      while (s.length > 1 && x.measureText(s + '…').width > maxW) s = s.slice(0, -1);
      return s + '…';
    }
    function dots(x1, x2, y, col) {
      if (x2 - x1 < 16) return;
      x.save();
      x.strokeStyle = col || '#D8CBB0'; x.lineWidth = 2; x.lineCap = 'round';
      x.setLineDash([1, 9]);
      x.beginPath(); x.moveTo(x1, y); x.lineTo(x2, y); x.stroke();
      x.restore();
    }
    function vtext(s, cx, y0, font, color, size, gap, track) {
      x.save(); x.font = font; x.fillStyle = color;
      x.textAlign = 'center'; x.textBaseline = 'top';
      ls(track || '0px');
      for (var i = 0; i < s.length; i++) x.fillText(s[i], cx, y0 + i * (size + gap));
      ls('0px'); x.restore();
    }
    function seigaiha(x0, y0, x1, y1, step, alpha) {
      x.save();
      x.strokeStyle = 'rgba(29,53,87,' + alpha + ')'; x.lineWidth = 1.1;
      var row = 0;
      for (var cy = y0; cy <= y1; cy += step) {
        var off = (row % 2) ? step / 2 : 0;
        for (var cx = x0 - step + off; cx <= x1 + step; cx += step) {
          for (var k = 4; k >= 1; k--) {
            x.beginPath(); x.arc(cx, cy, step * k / 4, Math.PI, 0); x.stroke();
          }
        }
        row++;
      }
      x.restore();
    }

    /* --- 와시 종이 + 세이가이하 물결 --- */
    x.fillStyle = PAPER; x.fillRect(0, 0, W, H);
    seigaiha(-62, 24, W + 62, H + 24, 62, 0.055);

    /* --- 붉은 해 --- */
    var sg = x.createRadialGradient(842, 246, 8, 842, 246, 150);
    sg.addColorStop(0, 'rgba(217,56,30,.09)'); sg.addColorStop(1, 'rgba(217,56,30,0)');
    x.fillStyle = sg; x.beginPath(); x.arc(842, 246, 150, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(217,56,30,.13)'; x.lineWidth = 1.4;
    x.beginPath(); x.arc(842, 246, 104, 0, Math.PI * 2); x.stroke();

    /* --- 헤더 --- */
    var M = 82;
    x.save();
    x.fillStyle = RED;
    roundPath(M, 88, 52, 52, 4); x.fill();
    x.strokeStyle = 'rgba(255,249,240,.5)'; x.lineWidth = 1.4;
    roundPath(M + 5, 93, 42, 42, 3); x.stroke();
    x.fillStyle = '#FFF9F0'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '32px ' + SERIF;
    x.fillText('旅', M + 26, 116);
    x.restore();

    x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    x.fillStyle = INK; x.font = '800 27px ' + SANS;
    ls('3px'); x.fillText('TABI CART', M + 68, 118); ls('0px');
    x.fillStyle = MUTED; x.font = '500 16px ' + SERIF;
    ls('1.6px'); x.fillText('日本の買い物 · 免税計算機', M + 68, 145); ls('0px');

    var d = new Date();
    x.textAlign = 'right';
    x.fillStyle = FAINT; x.font = '500 17px ' + SANS;
    x.fillText(todayStamp(), W - M, 112);
    x.fillStyle = BRASS; x.font = '600 10px ' + SANS; ls('2.6px');
    x.fillText('TAX-FREE RECEIPT', W - M, 136); ls('0px');

    x.strokeStyle = LINE; x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(M, 178.5); x.lineTo(W - M, 178.5); x.stroke();

    /* --- 세로쓰기 라벨 --- */
    vtext('旅の買い物メモ', W - 60, 208, '500 17px ' + SERIF, 'rgba(29,53,87,.5)', 17, 11, '1px');

    /* --- 제목 --- */
    x.textAlign = 'left';
    x.fillStyle = RED; x.font = '500 18px ' + SERIF; ls('5px');
    x.fillText('旅の買い物メモ', M, 232); ls('0px');
    x.fillStyle = INK; x.font = '800 52px ' + SANS; ls('-1.4px');
    x.fillText('나의 일본 쇼핑 리스트', M, 296); ls('0px');
    x.fillStyle = MUTED; x.font = '500 19px ' + SANS;
    x.fillText('환율 100엔 = ' + rateLabel() + '원   ·   면세 기준 ' + fmt(MIN) + '엔(세전)', M, 336);

    /* --- 승차권 카드 --- */
    var cardX = M, cardW = W - M * 2;
    var extra = H - (top + cardH + footH);
    var cardY = top + Math.round(Math.max(0, extra) * 0.45);

    x.save();
    x.shadowColor = 'rgba(26,25,23,.14)'; x.shadowBlur = 42; x.shadowOffsetY = 14;
    x.fillStyle = CARD;
    roundPath(cardX, cardY, cardW, cardH, 18); x.fill();
    x.restore();

    x.save();
    roundPath(cardX, cardY, cardW, cardH, 18); x.clip();
    x.fillStyle = INDIGO; x.fillRect(cardX, cardY, cardW, bandH);
    x.restore();

    x.strokeStyle = LINE; x.lineWidth = 1.5;
    roundPath(cardX, cardY, cardW, cardH, 18); x.stroke();

    x.textBaseline = 'middle';
    x.textAlign = 'left'; x.fillStyle = '#F1EBDD'; x.font = '500 12px ' + SERIF; ls('3px');
    x.fillText('TABI CART 旅券', cardX + 34, cardY + bandH / 2 + 1); ls('0px');
    x.textAlign = 'right'; x.font = '500 10px ' + SANS; ls('1.6px');
    x.fillText('No. ' + todayStamp() + '  ·  免税計算書', cardX + cardW - 34, cardY + bandH / 2 + 1); ls('0px');
    x.textBaseline = 'alphabetic';

    var innerX = cardX + 38, innerR = cardX + cardW - 38;
    var y = cardY + bandH + 42;

    x.fillStyle = FAINT; x.font = '600 10px ' + SANS; ls('1.8px');
    x.textAlign = 'left'; x.fillText('ITEM', innerX, y - 16);
    x.fillText('QTY', innerR - 168, y - 16);
    x.textAlign = 'right'; x.fillText('JPY', innerR, y - 16); ls('0px');

    rows.forEach(function (it) {
      x.textAlign = 'left';
      var nameFont = '600 25px ' + SANS;
      var name = fitText(it.name, 446, nameFont);
      x.fillStyle = INK; x.font = nameFont;
      x.fillText(name, innerX, y + 22);
      var nw = x.measureText(name).width;

      var kindTxt = it.kind === 'x' ? '면세제외' : it.kind === 'g' ? '일반' : '소모품';
      x.font = '500 12px ' + SANS; x.fillStyle = FAINT;
      x.fillText(kindTxt, innerX + nw + 12, y + 21);
      var kw = x.measureText(kindTxt).width;

      var qtyRight = innerR - 168;
      dots(innerX + nw + kw + 22, qtyRight - 18, y + 14);

      x.textAlign = 'right'; x.fillStyle = MUTED; x.font = '500 18px ' + SANS;
      x.fillText('× ' + it.qty, qtyRight, y + 21);

      x.fillStyle = INK; x.font = '600 25px ' + SERIF;
      x.fillText('¥' + fmt(it.yen * it.qty), innerR, y + 22);

      y += rowH;
    });

    if (more > 0) {
      x.textAlign = 'left'; x.fillStyle = FAINT; x.font = '500 18px ' + SANS;
      x.fillText('외 ' + more + '개 품목', innerX, y + 4);
    }

    /* --- 절취선 + 펀치 구멍 --- */
    var divY = cardY + bandH + listH + 20;
    x.save();
    x.strokeStyle = '#D8CBB0'; x.lineWidth = 2; x.setLineDash([10, 9]);
    x.beginPath(); x.moveTo(cardX + 22, divY); x.lineTo(cardX + cardW - 22, divY); x.stroke();
    x.restore();
    [cardX, cardX + cardW].forEach(function (nx) {
      x.save();
      x.beginPath(); x.arc(nx, divY, 16, 0, Math.PI * 2);
      x.fillStyle = PAPER; x.fill();
      x.strokeStyle = '#DCCFB6'; x.lineWidth = 1.6; x.stroke();
      x.restore();
    });

    /* --- 스텁(합계) --- */
    var sy = divY + 36;
    x.textAlign = 'left'; x.fillStyle = FAINT; x.font = '600 11px ' + SANS; ls('1.4px');
    x.fillText('상품 합계', innerX, sy + 10);
    x.fillText('세전 합계', innerX, sy + 52); ls('0px');

    x.textAlign = 'right';
    x.fillStyle = MUTED; x.font = '500 15px ' + SANS;
    var kwrTxt = won(c.totalIncl * rate.per1);
    x.fillText(kwrTxt, innerR - 182, sy + 11);
    var kwrW = x.measureText(kwrTxt).width;
    x.fillStyle = INK; x.font = '600 21px ' + SERIF;
    x.fillText('¥' + fmt(c.totalIncl), innerR - 182 - kwrW - 14, sy + 11);
    x.fillStyle = MUTED; x.font = '600 19px ' + SERIF;
    x.fillText('¥' + fmt(c.totalPre), innerR - 182, sy + 53);

    x.textAlign = 'left'; x.fillStyle = MUTED; x.font = '600 13px ' + SANS; ls('1px');
    x.fillText(c.refund > 0 ? '면세 적용 시 결제' : '결제 예상', innerX, sy + 116); ls('0px');
    x.fillStyle = INK; x.font = '800 58px ' + SANS; ls('-2px');
    var amt = '¥' + fmt(c.payable);
    x.fillText(amt, innerX, sy + 178); ls('0px');
    var aw = x.measureText(amt).width;
    x.fillStyle = MUTED; x.font = '600 20px ' + SANS;
    x.fillText('약 ' + won(c.payable * rate.per1), innerX + aw + 14, sy + 172);

    /* --- 免税 낙관 --- */
    if (c.refund > 0.5) {
      var cx = innerR - 78, cy = sy + 96, r = 66;
      x.save();
      x.translate(cx, cy); x.rotate(-0.13);
      x.strokeStyle = RED; x.lineWidth = 3;
      x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.stroke();
      x.lineWidth = 1.2;
      x.beginPath(); x.arc(0, 0, r - 7, 0, Math.PI * 2); x.stroke();
      x.fillStyle = RED; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = '600 26px ' + SERIF;
      x.fillText('免', 0, -18); x.fillText('税', 0, 15);
      x.font = '600 8px ' + SANS; ls('1.8px');
      x.fillText('TAX FREE', 0, 45); ls('0px');
      x.restore();
      x.textBaseline = 'alphabetic';
    } else {
      var pill = c.groups.length ? statusShort(c) : '면세 대상 없음';
      x.font = '700 14px ' + SANS;
      var pw = Math.min(250, x.measureText(pill).width + 32);
      x.fillStyle = '#F1E9D8';
      roundPath(innerR - pw, sy + 66, pw, 40, 6); x.fill();
      x.fillStyle = MUTED; x.textAlign = 'center';
      x.fillText(pill, innerR - pw / 2, sy + 92);
    }

    /* --- 푸터: 바코드 --- */
    var fy = H - 208;
    x.strokeStyle = LINE; x.lineWidth = 1.5;
    x.beginPath(); x.moveTo(M, fy - 26.5); x.lineTo(W - M, fy - 26.5); x.stroke();

    var bxp = M, bMax = M + 286, seed = 20261;
    x.fillStyle = '#2A2620';
    while (bxp < bMax) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      var wBar = 1 + (seed % 5);
      if ((seed >> 5) % 3 !== 0) x.fillRect(bxp, fy, wBar, 50);
      bxp += wBar + 2 + ((seed >> 9) % 4);
    }
    x.textAlign = 'left'; x.fillStyle = FAINT; x.font = '500 12px ' + SANS; ls('1.4px');
    x.fillText('TABI CART · 2026', M, fy + 76); ls('0px');

    x.textAlign = 'right'; x.fillStyle = FAINT; x.font = '500 15px ' + SANS;
    x.fillText('channe9079-lab.github.io/japan-cart', W - M, fy + 24);
    x.fillStyle = '#7E7466';
    x.fillText('면세 기준은 세전 ' + fmt(MIN) + '엔', W - M, fy + 52);
    x.font = '500 12px ' + SANS;
    x.fillText('환율은 참고용 · 매장 면세 처리에 따라 달라집니다', W - M, fy + 78);
    x.fillStyle = 'rgba(217,56,30,.55)'; x.font = '500 14px ' + SERIF; ls('4px');
    x.fillText('いい旅を。', W - M, fy + 112); ls('0px');

    var done = function (blob) {
      if (!blob) { toast('이미지를 만들지 못했어요'); return; }
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'tabicart-' + stampName() + '.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      toast('이미지로 저장했어요');
    };
    if (canvas.toBlob) canvas.toBlob(done, 'image/png');
    else {
      var a2 = document.createElement('a');
      a2.href = canvas.toDataURL('image/png');
      a2.download = 'tabicart-' + stampName() + '.png';
      a2.click();
    }
  }

  /* ---------------- 링크 공유 ---------------- */
  function encode() {
    var payload = {
      v: 1, m: state.mode, r: rate.per1,
      it: state.items.map(function (i) { return [i.name, i.yen, i.qty, i.kind, i.rate]; })
    };
    var json = JSON.stringify(payload);
    var b = btoa(unescape(encodeURIComponent(json)));
    return b.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decode(code) {
    try {
      var b = code.replace(/-/g, '+').replace(/_/g, '/');
      var json = decodeURIComponent(escape(atob(b)));
      var p = JSON.parse(json);
      if (!p || !Array.isArray(p.it)) return false;
      state.items = p.it.slice(0, 80).map(function (a) {
        return {
          id: uid(), name: String(a[0] || '품목').slice(0, 40),
          yen: num(a[1]), qty: Math.min(99, Math.max(1, num(a[2]) || 1)),
          kind: a[3] === 'g' || a[3] === 'x' ? a[3] : 'c',
          rate: a[4] === 0.08 ? 0.08 : 0.1
        };
      }).filter(function (i) { return i.yen > 0; });
      if (p.m === 'taxex') state.mode = 'taxex';
      if (p.r > 0) rate.per1 = Number(p.r);
      return true;
    } catch (e) { return false; }
  }

  function copyLink() {
    if (!state.items.length) { toast('먼저 리스트에 뭔가 담아 주세요'); return; }
    var url = location.origin + location.pathname + '#l=' + encode();
    var ok = function () { toast('링크를 복사했어요. 친구에게 붙여 넣으세요'); };
    var fail = function () {
      var ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); ok(); }
      catch (e) { toast('링크 복사가 안 됐어요. 주소창을 길게 눌러 복사해 주세요'); }
      ta.remove();
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(ok, fail);
    } else fail();
  }

  /* ---------------- 수익화 카드 ---------------- */
  function renderPicks() {
    var grid = $('#picksGrid');
    var items = CFG.AFFILIATE_ITEMS || [];
    if (!CFG.AFFILIATE_ENABLED || !items.length) {
      var sec = $('#picks');
      if (sec) sec.hidden = true;
      return;
    }
    grid.innerHTML = items.map(function (it, i) {
      var href = it.url || ('https://www.coupang.com/np/search?q=' + encodeURIComponent(it.searchQuery || it.title));
      var KANJI = ['壱', '弐', '参', '四', '五', '六'];
      var num = KANJI[i] || String(i + 1);
      return '<a class="pcard" href="' + esc(href) + '" target="_blank" rel="noopener sponsored">' +
        '<span class="pcard__idx" aria-hidden="true">' + num + '</span>' +
        '<span class="pcard__ribbon">' +
          '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.05" stroke-linecap="round" aria-hidden="true"><path d="M6 1.1v9.8M1.1 6h9.8M2.6 2.6l6.8 6.8M9.4 2.6l-6.8 6.8"/></svg>' +
          'Editor&#8217;s Pick' +
        '</span>' +
        '<h3 class="pcard__title">' + esc(it.title) + '</h3>' +
        '<p class="pcard__desc">' + esc(it.desc) + '</p>' +
        '<span class="pcard__foot">' +
          '<span class="pcard__price">' + esc(it.price || '') + '</span>' +
          '<span class="pcard__cta">' + esc(it.cta || '보기') +
            '<svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8h9M8.5 4.5L12 8l-3.5 3.5"/></svg>' +
          '</span>' +
        '</span>' +
      '</a>';
    }).join('');
    var note = $('#picksNote');
    if (note) note.hidden = !CFG.SHOW_AFFILIATE_DISCLOSURE;
  }

  /* ---------------- 광고 ---------------- */
  function mountAds() {
    var client = CFG.ADSENSE_CLIENT;
    if (!client) return;
    // index.html <head> 에 이미 같은 스크립트가 있으면 중복 삽입하지 않는다
    if (!document.querySelector('script[src*="adsbygoogle.js"]')) {
      var s = document.createElement('script');
      s.async = true;
      s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(client);
      s.crossOrigin = 'anonymous';
      document.head.appendChild(s);
    }

    $$('.adslot').forEach(function (el) {
      var slot = (CFG.AD_SLOTS || {})[el.dataset.slot];
      if (!slot) return;
      el.hidden = false;
      var ins = document.createElement('ins');
      ins.className = 'adsbygoogle';
      ins.style.display = 'block';
      ins.setAttribute('data-ad-client', client);
      ins.setAttribute('data-ad-slot', slot);
      ins.setAttribute('data-ad-format', 'auto');
      ins.setAttribute('data-full-width-responsive', 'true');
      el.appendChild(ins);
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) {}
    });
  }

  /* ---------------- 이벤트 ---------------- */
  function bind() {
    // 카테고리 탭
    $$('.tab').forEach(function (tab) {
      tab.addEventListener('click', function () {
        state.cat = tab.dataset.cat;
        $$('.tab').forEach(function (t) {
          var on = t === tab;
          t.classList.toggle('is-on', on);
          t.setAttribute('aria-selected', on ? 'true' : 'false');
        });
        renderChips();
      });
    });

    // 칩
    $('#chips').addEventListener('click', function (e) {
      var btn = e.target.closest('.chip');
      if (!btn) return;
      var list = (CFG.CATALOG || {})[btn.dataset.cat] || [];
      var it = list[Number(btn.dataset.idx)];
      if (!it) return;
      btn.classList.add('is-added');
      var plus = btn.querySelector('.chip__add');
      if (plus) plus.textContent = '✓';
      clearTimeout(btn._t);
      btn._t = setTimeout(function () {
        btn.classList.remove('is-added');
        if (plus) plus.textContent = '+';
      }, 1000);
      addItem({ name: it.n, yen: it.p, kind: it.k, rate: it.r, qty: 1 });
      toast(it.n + ' 담았어요');
    });

    // 직접 입력
    $('#manualForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var priceEl = $('#mPrice');
      var price = num(String(priceEl.value).replace(/[^\d]/g, ''));
      if (!price) {
        priceEl.focus();
        toast('엔화 가격을 숫자로 넣어 주세요');
        return;
      }
      var qty = Math.min(99, Math.max(1, num($('#mQty').value) || 1));
      var name = $('#mName').value.trim() || '직접 입력 품목';
      var kind = $('#mKind').value;
      addItem({ name: name, yen: price, kind: kind, rate: 0.1, qty: qty });
      priceEl.value = '';
      $('#mName').value = '';
      $('#mQty').value = '1';
      toast(name + ' 담았어요');
    });

    // 리스트 조작
    $('#cartRows').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-act]');
      if (!btn) return;
      var row = btn.closest('.crow');
      var id = row.dataset.id;
      var it = state.items.filter(function (i) { return i.id === id; })[0];
      if (!it) return;
      var act = btn.dataset.act;
      if (act === 'inc') it.qty = Math.min(99, it.qty + 1);
      else if (act === 'dec') {
        it.qty -= 1;
        if (it.qty <= 0) state.items = state.items.filter(function (i) { return i.id !== id; });
      } else if (act === 'del') {
        state.items = state.items.filter(function (i) { return i.id !== id; });
      }
      save();
      renderAll();
    });

    $('#clearAll').addEventListener('click', function () {
      if (!state.items.length) return;
      state.items = [];
      save(); renderAll();
      toast('리스트를 비웠어요');
    });

    // 세전/세후
    $$('.seg__btn').forEach(function (b) {
      b.addEventListener('click', function () {
        state.mode = b.dataset.mode;
        save(); renderSummary();
      });
    });

    // 환율
    $('#rateForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var input = $('#rateInput');
      var raw = String(input.value).replace(/[^\d.]/g, '');
      var n = parseFloat(raw);
      if (!isFinite(n) || n <= 0) {
        input.classList.add('is-bad');
        toast('숫자로 넣어 주세요. 예: 8.52');
        input.focus();
        return;
      }
      var per1 = n >= 50 ? n / 100 : n;
      if (per1 < 5 || per1 > 20) {
        input.classList.add('is-bad');
        toast('1엔 기준 5~20원 사이로 넣어 주세요');
        input.focus();
        return;
      }
      input.classList.remove('is-bad');
      input.value = '';
      var next = { per1: per1, at: Date.now(), source: 'manual', user: true };
      try { localStorage.setItem(K_RATE, JSON.stringify(next)); } catch (err) {}
      applyRate(next);
      toast('내 환율로 계산합니다 · 100엔 = ' + rateLabel() + '원');
    });
    $('#rateInput').addEventListener('input', function () {
      this.classList.remove('is-bad');
    });

    $('#rateReset').addEventListener('click', function () {
      rate.user = false;
      try { localStorage.removeItem(K_RATE); } catch (e) {}
      rate.source = 'default'; rate.at = 0;
      rate.per1 = FALLBACK_PER100 / 100;
      renderRate(); renderAll();
      fetchRate(true);
      toast('자동 환율로 돌아갑니다');
    });

    // 이미지 / 링크
    $('#btnImg').addEventListener('click', exportImage);
    $('#btnLink').addEventListener('click', copyLink);

    // 모바일 바 → 요약으로
    $('#mobileBar').addEventListener('click', function () {
      $('#summary').scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    // 다른 탭에서 바뀐 리스트 반영
    window.addEventListener('storage', function (e) {
      if (e.key === K_STATE) { load(); renderAll(); }
    });
  }

  /* ---------------- 시작 ---------------- */
  function init() {
    load();

    // 공유 링크로 들어온 경우
    if (location.hash.indexOf('#l=') === 0) {
      if (decode(location.hash.slice(3))) {
        try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
        save();
        setTimeout(function () { toast('공유된 리스트를 불러왔어요'); }, 600);
      }
    }

    renderChips();
    renderRate();
    renderAll();
    renderPicks();
    bind();
    mountAds();
    fetchRate(false);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else init();

})();
