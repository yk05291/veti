// =========================================================
// VETi 언어 설정 (한국어 · English · 中文 · 日本語)
// - 기본은 휴대폰 언어를 따라가요 (지원하지 않는 언어면 영어)
// - 마이페이지 > 언어에서 직접 고를 수 있고, 이 기기에만 저장돼요
// - 화면의 한국어 글자를 번역표(i18n/*.js)로 바꿔서 보여 줘요
//   (코드가 글자를 읽을 때는 원래 한국어를 돌려줘서 기능은 그대로 동작해요)
// - 사용자가 입력한 내용이나 AI가 쓴 문장은 번역표에 없으므로 그대로 보여요
// 새 화면 글자를 추가하면 i18n/keys.js 끝과 각 언어 파일 끝에 같은 순서로 한 줄씩 추가해 주세요.
// =========================================================
(function () {
  'use strict';
  var KEY = 'veti-lang';
  var SUP = ['ko', 'en', 'zh', 'ja'];
  var NAMES = { auto: null, ko: '한국어', en: 'English', zh: '中文', ja: '日本語' };

  function pref() {
    try { var v = localStorage.getItem(KEY); return SUP.indexOf(v) >= 0 ? v : 'auto'; } catch (e) { return 'auto'; }
  }
  function detect() {
    var ls = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || 'ko'];
    for (var i = 0; i < ls.length; i++) {
      var s = String(ls[i] || '').toLowerCase().slice(0, 2);
      if (SUP.indexOf(s) >= 0) return s;
    }
    return 'en';
  }
  var PREF = pref();
  var LANG = PREF === 'auto' ? detect() : PREF;
  document.documentElement.setAttribute('lang', LANG === 'zh' ? 'zh-Hans' : LANG);

  // 설정 카드에 쓰는 글자 (번역표와 별도)
  var UI = {
    title: { ko: '언어', en: 'Language', zh: '语言', ja: '言語' },
    auto: { ko: '자동', en: 'Auto', zh: '自动', ja: '自動' },
    hintAuto: { ko: '지금은 휴대폰 설정에 맞춰 {}로 보여요', en: 'Following your phone setting: {}', zh: '当前跟随手机设置：{}', ja: '現在はスマホの設定に合わせて{}で表示中' },
    hintFixed: { ko: '항상 {}로 보여요', en: 'Always shown in {}', zh: '始终以{}显示', ja: '常に{}で表示' },
    note: { ko: 'AI 판정 설명과 직접 입력한 내용은 원래 언어 그대로 보여요.', en: 'AI explanations and things you typed stay in their original language.', zh: 'AI 判定说明和您输入的内容会保持原语言。', ja: 'AIの判定説明や入力した内容は元の言語のまま表示されます。' }
  };
  function ui(k) { return UI[k][LANG] || UI[k].en; }

  window.VETI_LANG = LANG;
  window.VETI_setLang = function (v) {
    try { if (v === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, v); } catch (e) {}
    location.reload();
  };

  // ---------- 번역표 불러오기 (한국어가 아니면) ----------
  var base = (document.currentScript && document.currentScript.src) ? document.currentScript.src.replace(/i18n\.js(\?.*)?$/, '') : './';
  if (LANG !== 'ko') {
    document.write('<script src="' + base + 'i18n/keys.js"><\/script><script src="' + base + 'i18n/' + LANG + '.js"><\/script><script>VETI_i18nStart && VETI_i18nStart();<\/script>');
  }

  // ---------- 언어 선택 카드 (마이페이지, 화면 모드 아래) ----------
  function mountPicker() {
    if (document.getElementById('vx-lang-card')) return;
    var theme = document.getElementById('vx-theme-card');
    var my = document.querySelector('[data-s="mypage"] .scroll');
    if (!theme && !my) return;
    if (!theme) { var menu = my.querySelector('.menu-row'); if (!menu) return; }
    var card = document.createElement('div');
    card.className = 'card vx-theme-card';
    card.id = 'vx-lang-card';
    card.setAttribute('data-no-i18n', '');
    card.style.cssText = 'padding:16px;margin-top:12px;';
    var cur = NAMES[LANG];
    var hint = PREF === 'auto' ? ui('hintAuto').replace('{}', cur) : ui('hintFixed').replace('{}', cur);
    var opts = ['auto', 'ko', 'en', 'zh', 'ja'];
    var btns = opts.map(function (o) {
      return '<button data-lang="' + o + '" class="' + (o === PREF ? 'on' : '') + '" style="font-size:12px;padding-left:2px;padding-right:2px;" onclick="VETI_setLang(\'' + o + '\')">' + (o === 'auto' ? ui('auto') : NAMES[o]) + '</button>';
    }).join('');
    card.innerHTML =
      '<div class="vx-row"><span style="font-size:20px;">🌐</span><div style="flex:1;"><div style="font-size:15px;color:var(--txt-hi);font-weight:600;">' + ui('title') + '</div>' +
      '<div class="vx-sub" style="font-size:12px;">' + hint + '</div></div></div>' +
      '<div class="vx-seg vx-lang-seg">' + btns + '</div>' +
      (LANG !== 'ko' ? '<div class="vx-sub" style="font-size:11px;margin-top:8px;">' + ui('note') + '</div>' : '');
    if (theme) theme.insertAdjacentElement('afterend', card);
    else my.querySelector('.menu-row').closest('.card').insertAdjacentElement('afterend', card);
  }
  var pickerObs = new MutationObserver(function () { mountPicker(); });
  pickerObs.observe(document.documentElement, { childList: true, subtree: true });

  if (LANG === 'ko') return;

  // =========================================================
  // 번역 엔진
  // =========================================================
  var HANGUL = /[가-힣]/;
  var MON = { en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] };
  var exact = new Map();
  var patterns = [];
  var cache = new Map();

  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  window.VETI_i18nStart = function () {
    var keys = window.VETI_I18N_KEYS || [], vals = window.VETI_I18N_DICT || [];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], v = vals[i];
      if (!k || !v) continue;
      if (k.indexOf('{}') >= 0) {
        var parts = k.split('{}');
        var re = '^' + parts.map(function (p) { return esc(p).replace(/ /g, '\\s*'); }).join('([\\s\\S]*?)') + '$';
        patterns.push({ re: new RegExp(re), out: v, len: k.replace(/\{\}/g, '').length, n: parts.length - 1 });
      } else {
        exact.set(k, v);
      }
    }
    patterns.sort(function (a, b) { return b.len - a.len; });
    start();
  };

  function capTr(s) {
    if (!s || !HANGUL.test(s)) return s;
    var t = trLine(s, true);
    if (t != null) return t;
    var m = s.match(/^(\d+)년\s*$/); if (m) return m[1] + ' ';
    m = s.match(/^(.+?)(은|는|이|가) $/); if (m) return (trLine(m[1], true) || m[1]) + (LANG === 'en' ? ': ' : LANG === 'ja' ? 'は' : '：');
    m = s.match(/^(.+?) $/); if (m) { var t2 = trLine(m[1], true); if (t2 != null) return t2 + ' '; }
    return s;
  }
  // 고정 글자가 짧은 패턴('{}분' 등)은 빈칸에 모르는 한국어가 들어가면 번역하지 않음
  function okCaps(p, caps) {
    if (p.len > 4) return true;
    for (var i = 0; i < caps.length; i++) if (HANGUL.test(caps[i]) && capTr(caps[i]) === caps[i]) return false;
    return true;
  }
  function fill(out, caps) {
    var i = 0;
    return out.replace(/\{(M?)(\d*)\}/g, function (_, mo, idx) {
      var n = idx === '' ? i++ : Number(idx);
      var c = caps[n] == null ? '' : caps[n];
      if (mo) {
        var num = parseInt(c, 10);
        if (MON[LANG] && num >= 1 && num <= 12) return MON[LANG][num - 1];
        return LANG === 'en' ? c : c + '月';
      }
      return capTr(c);
    });
  }
  function trLine(s, noPattern) {
    var norm = s.replace(/\s+/g, ' ').trim();
    if (!norm || !HANGUL.test(norm)) return null;
    if (exact.has(norm)) return exact.get(norm);
    if (noPattern) return null;
    for (var i = 0; i < patterns.length; i++) {
      var m = norm.match(patterns[i].re);
      if (m && okCaps(patterns[i], m.slice(1))) return fill(patterns[i].out, m.slice(1));
    }
    return null;
  }
  // 앞뒤 이모지·기호를 떼고 번역 (예: '🚨 지금 바로 이동하세요')
  var AFFIX = /^([^\uac00-\ud7a3A-Za-z0-9\[(]*)([\s\S]*?)([^\uac00-\ud7a3A-Za-z0-9\])]*)$/;
  function trAffix(s) {
    var m = s.match(AFFIX);
    if (!m || !m[2] || (m[1] === '' && m[3] === '')) return null;
    var c = trLine(m[2]);
    return c == null ? null : m[1] + c + m[3];
  }
  // ' · ', ' — ', ' / ' 로 이어 붙인 글자는 조각별로 번역 (모든 한국어 조각이 번역될 때만)
  function trLoose(s) {
    var a = trAffix(s);
    if (a != null) return a;
    var parts = s.split(/( — | · | \/ | - )/);
    if (parts.length < 3) return null;
    for (var i = 0; i < parts.length; i += 2) {
      if (!HANGUL.test(parts[i])) continue;
      var x = trLine(parts[i]);
      if (x == null) x = trAffix(parts[i]);
      if (x == null) return null;
      parts[i] = x;
    }
    return parts.join('');
  }
  function tr(s) {
    if (s == null) return null;
    s = String(s);
    if (!HANGUL.test(s)) return null;
    if (cache.has(s)) return cache.get(s);
    var res = null;
    var lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
    var t = trLine(s);
    if (t == null) {
      // 패턴 안의 빈칸도 다시 번역
      for (var i = 0; i < patterns.length && t == null; i++) {
        var m = s.replace(/\s+/g, ' ').trim().match(patterns[i].re);
        if (m && okCaps(patterns[i], m.slice(1))) t = fill(patterns[i].out, m.slice(1));
      }
    }
    if (t == null) t = trLoose(s.replace(/\s+/g, ' ').trim());
    if (t != null) res = lead + t + trail;
    else if (s.indexOf('\n') >= 0) {
      var changed = false;
      var lines = s.split('\n').map(function (l) { var x = trLine(l); if (x != null) { changed = true; return l.match(/^\s*/)[0] + x; } return l; });
      if (changed) res = lines.join('\n');
    }
    if (cache.size > 5000) cache.clear();
    cache.set(s, res);
    return res;
  }
  window.VETI_t = function (s) { var r = tr(s); return r == null ? s : r; };

  // ---------- 원래 글자 기억 + 코드가 읽을 땐 한국어로 돌려주기 ----------
  var dataDesc = Object.getOwnPropertyDescriptor(CharacterData.prototype, 'data');
  var tcDesc = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent');
  var itDesc = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'innerText');
  var orig = new WeakMap(); // Text 노드 → { ko, out }
  var origAttr = new WeakMap();
  var count = 0;

  function getData(n) { return dataDesc.get.call(n); }
  function koOf(n) {
    var cur = getData(n);
    var o = orig.get(n);
    return (o && o.out === cur) ? o.ko : cur;
  }
  function skipEl(el) {
    for (var e = el; e && e.nodeType === 1; e = e.parentNode) {
      var tg = e.tagName;
      if (tg === 'SCRIPT' || tg === 'STYLE' || tg === 'TEXTAREA' || tg === 'NOSCRIPT') return true;
      if (e.hasAttribute('data-no-i18n') || e.isContentEditable) return true;
    }
    return false;
  }
  function doText(n) {
    var cur = getData(n);
    if (!HANGUL.test(cur)) return;
    var p = n.parentNode;
    if (!p || skipEl(p)) return;
    var t = tr(cur);
    if (t == null || t === cur) return;
    if (p.tagName === 'OPTION' && !p.hasAttribute('value')) p.setAttribute('value', koOf(n));
    orig.set(n, { ko: cur, out: t });
    count++;
    dataDesc.set.call(n, t);
  }
  var ATTRS = ['placeholder', 'title', 'aria-label', 'alt'];
  function doAttrs(el) {
    if (skipEl(el)) return;
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i], v = el.getAttribute(a);
      if (v && HANGUL.test(v)) {
        var t = tr(v);
        if (t != null && t !== v) {
          var m = origAttr.get(el) || {}; m[a] = v; origAttr.set(el, m);
          el.setAttribute(a, t);
        }
      }
    }
    if (el.tagName === 'INPUT' && /^(button|submit)$/i.test(el.type) && HANGUL.test(el.value)) {
      var tv = tr(el.value); if (tv != null) el.value = tv;
    }
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { doText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) { if (skipEl(root)) return; doAttrs(root); }
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, null);
    var n, texts = [];
    while ((n = w.nextNode())) {
      if (n.nodeType === 3) texts.push(n);
      else if (n.hasAttribute('placeholder') || n.hasAttribute('title') || n.hasAttribute('aria-label') || n.hasAttribute('alt') || n.tagName === 'INPUT') doAttrs(n);
    }
    for (var i = 0; i < texts.length; i++) doText(texts[i]);
  }

  // textContent / innerText 를 읽으면 원래 한국어를 돌려줌 (기존 기능이 한국어 글자로 동작하기 때문)
  Object.defineProperty(Node.prototype, 'textContent', {
    configurable: true, enumerable: tcDesc.enumerable,
    get: function () {
      var v = tcDesc.get.call(this);
      if (!count || v == null) return v;
      if (this.nodeType === 3) return koOf(this);
      if (this.nodeType !== 1 && this.nodeType !== 11) return v;
      var w = document.createTreeWalker(this, NodeFilter.SHOW_TEXT, null), n, out = '', hit = false;
      while ((n = w.nextNode())) { var o = orig.get(n), cur = getData(n); if (o && o.out === cur) { out += o.ko; hit = true; } else out += cur; }
      return hit ? out : v;
    },
    set: function (v) { tcDesc.set.call(this, v); }
  });
  if (itDesc && itDesc.get) {
    Object.defineProperty(HTMLElement.prototype, 'innerText', {
      configurable: true, enumerable: itDesc.enumerable,
      get: function () {
        var v = itDesc.get.call(this);
        if (!count || !v) return v;
        var w = document.createTreeWalker(this, NodeFilter.SHOW_TEXT, null), n;
        while ((n = w.nextNode())) {
          var o = orig.get(n);
          if (o && o.out === getData(n)) { var en = o.out.trim(), ko = o.ko.trim(); if (en) v = v.split(en).join(ko); }
        }
        return v;
      },
      set: function (v) { itDesc.set.call(this, v); }
    });
  }

  // ---------- 알림창 / 휴대폰 알림 ----------
  ['alert', 'confirm', 'prompt'].forEach(function (fn) {
    var nat = window[fn];
    if (!nat) return;
    window[fn] = function (msg) { var a = Array.prototype.slice.call(arguments); a[0] = window.VETI_t(msg); return nat.apply(window, a); };
  });
  function trNotif(title, opts) {
    opts = opts ? Object.assign({}, opts) : opts;
    if (opts && opts.body) opts.body = window.VETI_t(opts.body);
    return [window.VETI_t(title), opts];
  }
  if (window.ServiceWorkerRegistration && ServiceWorkerRegistration.prototype.showNotification) {
    var sn = ServiceWorkerRegistration.prototype.showNotification;
    ServiceWorkerRegistration.prototype.showNotification = function (t, o) { var a = trNotif(t, o); return sn.call(this, a[0], a[1]); };
  }
  if (window.Notification) {
    var N = window.Notification;
    var W = function (t, o) { var a = trNotif(t, o); return new N(a[0], a[1]); };
    W.prototype = N.prototype;
    Object.defineProperty(W, 'permission', { get: function () { return N.permission; } });
    W.requestPermission = function () { return N.requestPermission.apply(N, arguments); };
    window.Notification = W;
  }

  // ---------- 화면 변화 감시 ----------
  function start() {
    walk(document.documentElement);
    var mo = new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.type === 'childList') { for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]); }
        else if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttrs(m.target);
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    document.addEventListener('DOMContentLoaded', function () { walk(document.body); });
  }
})();
