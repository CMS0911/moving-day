/* 이삿날 (Moving Day) — app logic */
(function () {
  'use strict';

  var R = window.MovingDayRules;
  var CFG = window.MD_CONFIG || {};
  var LS_KEY = 'movingday.v1';
  var state = {
    input: R.normalizeInput({}),
    done: {},
    hideDone: false,
    timeline: null
  };

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function b64urlEncode(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function b64urlDecode(s) {
    var pad = '='.repeat((4 - (s.length % 4)) % 4);
    var b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + pad);
    var bytes = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) bytes[i] = b.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  // ------------------------------------------------------------- storage ---

  function save() {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify({ input: state.input, done: state.done, hideDone: state.hideDone }));
    } catch (e) { /* storage may be unavailable */ }
  }

  function load() {
    // 1) share link (#p=...)
    var hash = location.hash || '';
    var m = /[#&]p=([A-Za-z0-9_-]+)/.exec(hash);
    if (m) {
      try {
        var data = JSON.parse(b64urlDecode(m[1]));
        if (data && data.i) {
          state.input = R.normalizeInput(data.i);
          state.done = {};
          (data.d || []).forEach(function (id) { state.done[id] = true; });
          return true;
        }
      } catch (e) { /* fall through */ }
    }
    // 2) localStorage
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        state.input = R.normalizeInput(s.input || {});
        state.done = s.done || {};
        state.hideDone = !!s.hideDone;
      }
    } catch (e) { /* ignore */ }
    return false;
  }

  function updateShareHash() {
    if (!state.input.moveDate) return;
    var payload = { i: state.input, d: Object.keys(state.done).filter(function (k) { return state.done[k]; }) };
    var hash = '#p=' + b64urlEncode(JSON.stringify(payload));
    try { history.replaceState(null, '', location.pathname + location.search + hash); } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------- form ---

  function fillForm() {
    var i = state.input;
    $('moveDate').value = i.moveDate || '';
    $('contractDate').value = i.contractDate || '';
    $('housing').value = i.housing || 'monthly';
    $('region').value = i.region || '';
    $('deposit').value = i.deposit == null ? '' : i.deposit;
    $('monthlyRent').value = i.monthlyRent == null ? '' : i.monthlyRent;
    $('leaseEndDate').value = i.leaseEndDate || '';
    $('hasCar').checked = !!i.hasCar;
    $('hasPet').checked = !!i.hasPet;
    $('hasChild').checked = !!i.hasChild;
    $('hasBusiness').checked = !!i.hasBusiness;
    $('hide-done').checked = !!state.hideDone;
  }

  function readForm() {
    state.input = R.normalizeInput({
      moveDate: $('moveDate').value,
      contractDate: $('contractDate').value,
      housing: $('housing').value,
      region: $('region').value,
      deposit: $('deposit').value === '' ? null : Number($('deposit').value),
      monthlyRent: $('monthlyRent').value === '' ? null : Number($('monthlyRent').value),
      leaseEndDate: $('leaseEndDate').value,
      hasCar: $('hasCar').checked,
      hasPet: $('hasPet').checked,
      hasChild: $('hasChild').checked,
      hasBusiness: $('hasBusiness').checked,
      address: state.input.address || null
    });
  }

  // ------------------------------------------------------------ timeline ---

  var WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

  function weekdayOf(dateStr) {
    var d = R.parseDate(dateStr);
    return d ? WEEKDAYS[d.getUTCDay()] : '';
  }

  function ddayLabel(item) {
    if (item.status === 'done') return '완료';
    if (item.due === null) return '날짜 미정';
    if (item.daysLeft === 0) return 'D-DAY';
    if (item.daysLeft > 0) return 'D-' + item.daysLeft;
    return 'D+' + (-item.daysLeft);
  }

  function renderCard(item) {
    var dueLine = item.due
      ? '<strong>' + esc(item.due) + ' (' + weekdayOf(item.due) + ')</strong>' + (item.approx ? ' · 참고 날짜' : '')
      : '기한이 정해진 항목은 아니에요';
    var links = (item.links || []).map(function (l) {
      return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer">' + esc(l.label) + ' ↗</a>';
    }).join('');
    var docs = (item.docs || []).map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('');
    var checkTag = item.check ? ' <span class="flag" style="background:var(--amber-soft);color:var(--amber);border-radius:6px;padding:1px 6px;font-size:.78rem;font-weight:700">대상 여부 확인 필요</span>' : '';
    var checked = item.status === 'done' ? ' checked' : '';

    return '' +
      '<article class="card status-' + esc(item.status) + '" id="rule-' + esc(item.id) + '" data-id="' + esc(item.id) + '">' +
        '<div class="card-top">' +
          '<span class="dday">' + esc(ddayLabel(item)) + '</span>' +
          '<span class="cat ' + esc(item.category) + '">' + esc(item.categoryLabel) + '</span>' +
          '<h3>' + esc(item.title) + '</h3>' + checkTag +
          '<label class="done-toggle"><input type="checkbox" data-done="' + esc(item.id) + '"' + checked + '><span>완료</span></label>' +
        '</div>' +
        '<p class="summary">' + esc(item.summary) + '</p>' +
        '<p class="deadline">🗓 ' + dueLine + ' &nbsp;·&nbsp; ' + esc(item.deadlineText) + '</p>' +
        (item.penalty ? '<p class="penalty">⚠ 안 하면: ' + esc(item.penalty) + '</p>' : '') +
        (item.note ? '<p class="note">' + esc(item.note) + '</p>' : '') +
        (docs ? '<ul class="docs" aria-label="준비물">' + docs + '</ul>' : '') +
        '<details><summary>근거·팁 보기</summary>' +
          '<dl>' +
            '<dt>근거</dt><dd>' + esc(item.basis) + '</dd>' +
            '<dt>기한</dt><dd>' + esc(item.deadlineText) + '</dd>' +
            (item.windowStart ? '<dt>시작</dt><dd>' + esc(item.windowStart) + '부터</dd>' : '') +
          '</dl>' +
          (item.tip ? '<p class="tip">💡 ' + esc(item.tip) + '</p>' : '') +
        '</details>' +
        (links ? '<div class="links">' + links + '</div>' : '') +
      '</article>';
  }

  function render() {
    if (!state.input.moveDate) {
      $('result').hidden = true;
      state.timeline = null;
      return;
    }
    var tl = R.buildTimeline(state.input, { today: R.todayStr(), done: state.done });
    state.timeline = tl;

    $('result').hidden = false;
    var moveDday = R.diffDays(state.input.moveDate, tl.today);
    var moveLabel = moveDday === 0 ? '오늘이 이사일이에요' : moveDday > 0 ? '이사까지 D-' + moveDday : '이사 D+' + (-moveDday);
    $('result-summary').textContent = '이사일 ' + state.input.moveDate + ' (' + weekdayOf(state.input.moveDate) + ') · ' + moveLabel +
      ' · 총 ' + tl.counts.total + '개 항목 중 ' + tl.counts.done + '개 완료';

    var pct = tl.counts.total ? Math.round((tl.counts.done / tl.counts.total) * 100) : 0;
    $('progress-bar').style.width = pct + '%';

    // "지금 챙길 것" strip
    var nowItems = tl.items.filter(function (i) { return i.status === 'overdue' || i.status === 'urgent' || i.status === 'soon'; })
      .sort(function (a, b) { return a.daysLeft - b.daysLeft; }).slice(0, 3);
    var strip = $('now-strip');
    if (nowItems.length) {
      strip.hidden = false;
      strip.innerHTML = nowItems.map(function (i) {
        var label = i.status === 'overdue' ? '기한 지남' : i.daysLeft === 0 ? '오늘 마감' : 'D-' + i.daysLeft;
        return '<a class="now-card" href="#rule-' + esc(i.id) + '" style="text-decoration:none;color:inherit">' +
          '<span class="label">' + esc(label) + '</span>' +
          '<strong>' + esc(i.title) + '</strong>' +
          '<span>' + esc(i.due) + ' (' + weekdayOf(i.due) + ') · ' + esc(i.deadlineText) + '</span></a>';
      }).join('');
    } else {
      strip.hidden = true;
      strip.innerHTML = '';
    }

    var groups = [
      { key: 'overdue', title: '기한이 지났어요', items: [] },
      { key: 'urgent', title: '3일 안에 처리하세요', items: [] },
      { key: 'soon', title: '2주 안에', items: [] },
      { key: 'later', title: '여유 있어요', items: [] },
      { key: 'anytime', title: '날짜 미정 (이사 전후 편한 때)', items: [] },
      { key: 'done', title: '완료한 항목', items: [] }
    ];
    tl.items.forEach(function (i) {
      if (state.hideDone && i.status === 'done') return;
      var g = groups.filter(function (x) { return x.key === i.status; })[0];
      if (g) g.items.push(i);
    });

    var html = groups.filter(function (g) { return g.items.length; }).map(function (g) {
      return '<section class="timeline-group" aria-label="' + esc(g.title) + '">' +
        '<h3>' + esc(g.title) + ' <span class="count">' + g.items.length + '</span></h3>' +
        g.items.map(renderCard).join('') +
        '</section>';
    }).join('');

    $('timeline').innerHTML = html;
  }

  // -------------------------------------------------------------- actions ---

  function downloadICS() {
    if (!state.input.moveDate) return;
    var ics = R.buildICS(state.input, { today: R.todayStr(), done: state.done });
    var blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'moving-day-' + state.input.moveDate + '.ics';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function copyShareLink() {
    updateShareHash();
    var url = location.href;
    var note = $('share-note');
    var done = function () { note.textContent = '공유 링크를 복사했어요. 링크를 연 사람도 같은 타임라인을 볼 수 있어요.'; };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, function () { note.textContent = '주소창의 링크를 복사해서 공유하세요: ' + url; });
    } else {
      note.textContent = '주소창의 링크를 복사해서 공유하세요: ' + url;
    }
  }

  function fillExample() {
    var today = R.todayStr();
    state.input = R.normalizeInput({
      moveDate: R.addDays(today, 21),
      contractDate: R.addDays(today, -2),
      housing: 'monthly',
      region: 'seoul',
      deposit: 20000,
      monthlyRent: 70,
      leaseEndDate: R.addMonths(today, 24),
      hasCar: true,
      hasPet: false,
      hasChild: false,
      hasBusiness: false
    });
    state.done = {};
    fillForm();
    save();
    render();
    updateShareHash();
    $('result').scrollIntoView({ behavior: 'smooth' });
  }

  // ------------------------------------------------------------------ AI ---

  function callAI(payload, timeoutMs) {
    var endpoint = CFG.aiEndpoint;
    if (!endpoint) return Promise.reject(new Error('no_endpoint'));
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || 45000);
    return fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
      signal: ctrl.signal
    }).then(function (res) {
      clearTimeout(timer);
      if (!res.ok) return res.json().catch(function () { return {}; }).then(function (b) { throw new Error(b.error || ('http_' + res.status)); });
      return res.json();
    });
  }

  function readFileAsBase64(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var s = String(reader.result || '');
        var comma = s.indexOf(',');
        resolve(s.slice(comma + 1));
      };
      reader.onerror = function () { reject(new Error('file_read_error')); };
      reader.readAsDataURL(file);
    });
  }

  function formatWon(krw) {
    if (krw == null) return '—';
    var man = Math.round(krw / 10000);
    if (man >= 10000) {
      var eok = Math.floor(man / 10000);
      var rest = man % 10000;
      return eok + '억' + (rest ? ' ' + rest.toLocaleString('ko-KR') + '만' : '') + '원';
    }
    return man.toLocaleString('ko-KR') + '만원';
  }

  function applyExtraction(result, source) {
    var applied = [];
    if (result.contractDate) { $('contractDate').value = result.contractDate; applied.push('계약일 ' + result.contractDate); }
    if (result.moveInDate) { $('moveDate').value = result.moveInDate; applied.push('이사일 ' + result.moveInDate); }
    if (result.depositKRW != null) { $('deposit').value = Math.round(result.depositKRW / 10000); applied.push('보증금 ' + formatWon(result.depositKRW)); }
    if (result.monthlyRentKRW != null) { $('monthlyRent').value = Math.round(result.monthlyRentKRW / 10000); applied.push('월세 ' + formatWon(result.monthlyRentKRW)); }
    if (result.address) { state.input.address = result.address; applied.push('주소 ' + result.address); }

    var flags = (result.uncertain || []).map(function (k) {
      var name = { contractDate: '계약일', moveInDate: '이사일', address: '주소', depositKRW: '보증금', monthlyRentKRW: '월세' }[k] || k;
      return '<span class="flag">확인 필요: ' + esc(name) + '</span>';
    }).join(' ');

    $('ai-extract-result').hidden = false;
    $('ai-extract-result').innerHTML =
      '<strong>' + esc(source) + '</strong>' +
      (applied.length ? '<div class="ok">입력 칸에 채운 값: ' + esc(applied.join(' · ')) + '</div>' : '<div class="error">채운 값이 없어요.</div>') +
      (flags ? '<div style="margin-top:6px">문서에서 확실히 읽지 못한 항목: ' + flags + '</div>' : '') +
      (result.note ? '<div class="muted" style="margin-top:6px">' + esc(result.note) + '</div>' : '');

    readForm();
    // keep extracted address only if field not overwritten by readForm
    if (result.address) state.input.address = result.address;
    save();
    render();
    updateShareHash();
  }

  function onExtractClick() {
    var file = $('contractFile').files && $('contractFile').files[0];
    var text = ($('contractText').value || '').trim();
    var status = $('ai-extract-status');
    if (!file && !text) {
      status.textContent = '계약서 사진을 고르거나 내용을 붙여넣어 주세요.';
      return;
    }
    var btn = $('ai-extract-btn');
    btn.disabled = true;
    status.textContent = '계약서를 읽는 중…';

    var chain = file ? readFileAsBase64(file).then(function (b64) {
      if (b64.length > 4500000) throw new Error('image_too_large');
      return { mediaType: file.type, dataBase64: b64 };
    }) : Promise.resolve(null);

    chain.then(function (image) {
      return callAI({ action: 'extract', text: text, image: image, today: R.todayStr() }, 50000);
    }).then(function (res) {
      if (!res.ok || !res.result) throw new Error('bad_response');
      status.textContent = 'AI가 계약서를 읽었어요. 채워진 값을 확인해 주세요.';
      applyExtraction(res.result, '🤖 Amazon Bedrock(Nova Lite)이 읽은 결과');
    }).catch(function (err) {
      // graceful fallback: deterministic text heuristics (text only)
      if (text) {
        var fallback = R.heuristicExtract(text);
        status.textContent = 'AI 서버에 연결하지 못해 텍스트에서 단순 추출했어요 (규칙 기반 · 꼭 확인하세요).';
        applyExtraction(fallback, '텍스트 단순 추출 결과 (AI 아님)');
      } else {
        status.textContent = 'AI 서버에 연결하지 못했어요. 잠시 후 다시 시도하거나 계약서 내용을 직접 입력해 주세요. (' + (err && err.message ? err.message : 'error') + ')';
        $('ai-extract-result').hidden = false;
        $('ai-extract-result').innerHTML = '<span class="error">계약서를 읽지 못했어요. 아래 입력 칸에 직접 값을 넣어 주세요.</span>';
      }
    }).then(function () {
      btn.disabled = false;
    });
  }

  function rulePayload() {
    var items = state.timeline && state.timeline.items ? state.timeline.items : null;
    if (items && items.length) {
      return items.map(function (i) {
        return { id: i.id, title: i.title, deadlineText: i.deadlineText, summary: i.summary, penalty: i.penalty || '' };
      });
    }
    return R.RULES.map(function (r) { return { id: r.id, title: r.title, deadlineText: r.deadlineText, summary: r.summary, penalty: r.penalty || '' }; });
  }

  function onAskSubmit(ev) {
    if (ev) ev.preventDefault();
    var q = ($('ask-input').value || '').trim();
    if (q.length < 2) return;
    var box = $('ask-result');
    box.hidden = false;
    box.innerHTML = '<p class="loading">규칙에서 답을 찾는 중…</p>';
    var rules = rulePayload();
    var btn = $('ask-btn');
    btn.disabled = true;

    callAI({ action: 'ask', question: q, rules: rules }, 40000).then(function (res) {
      if (!res.ok || !res.answer) throw new Error('bad_response');
      var cited = res.cited || [];
      var citeHtml = '';
      if (cited.length) {
        citeHtml = '<div class="cites">근거 규칙: ' + cited.map(function (id) {
          var it = (state.timeline ? state.timeline.items : []).filter(function (x) { return x.id === id; })[0];
          var ruleDef = R.RULES.filter(function (x) { return x.id === id; })[0];
          var title = it ? it.title : (ruleDef ? ruleDef.title : id);
          var link = ruleDef && ruleDef.links && ruleDef.links.length ? ' · <a href="' + esc(ruleDef.links[0].url) + '" target="_blank" rel="noopener noreferrer">' + esc(ruleDef.links[0].label) + ' ↗</a>' : '';
          return '<a href="#rule-' + esc(id) + '">[' + esc(title) + ']</a>' + link;
        }).join(' ') + '</div>';
      } else {
        citeHtml = '<div class="cites">근거 규칙을 특정하지 못했어요. 타임라인 카드의 공식 링크를 확인해 주세요.</div>';
      }
      box.innerHTML = '<p class="answer">' + esc(res.answer) + '</p>' + citeHtml +
        '<div class="cites" style="margin-top:6px">🤖 Amazon Bedrock(Nova Lite) · 앱 규칙 안에서만 답합니다.</div>';
    }).catch(function () {
      // offline fallback: keyword search over the rule base
      var hits = R.searchRules(q, state.timeline ? state.timeline.items : null);
      if (hits.length) {
        box.innerHTML = '<p class="fallback">AI 서버에 연결하지 못해 규칙에서 키워드로 찾은 결과예요.</p>' + hits.map(function (h) {
          return '<p class="answer"><strong>' + esc(h.title) + '</strong> — ' + esc(h.summary) + ' <span class="muted">(' + esc(h.deadlineText) + ')</span></p>';
        }).join('');
      } else {
        box.innerHTML = '<p class="fallback">AI 서버에 연결하지 못했고, 규칙에서도 관련 항목을 찾지 못했어요. 잠시 후 다시 시도해 주세요.</p>';
      }
    }).then(function () { btn.disabled = false; });
  }

  // ------------------------------------------------------------------ init ---

  function init() {
    var fromShare = load();
    fillForm();
    if (state.input.moveDate) render();
    if (fromShare) {
      $('result').hidden = false;
      $('share-note').textContent = '공유 링크로 불러온 타임라인이에요.';
    }

    $('setup-form').addEventListener('submit', function (ev) {
      ev.preventDefault();
      readForm();
      if (!state.input.moveDate) {
        $('moveDate').classList.add('invalid');
        $('moveDate').focus();
        return;
      }
      $('moveDate').classList.remove('invalid');
      save();
      render();
      updateShareHash();
      $('result').scrollIntoView({ behavior: 'smooth' });
    });

    // live rebuild when a value changes (if a timeline exists)
    ['moveDate', 'contractDate', 'housing', 'region', 'deposit', 'monthlyRent', 'leaseEndDate', 'hasCar', 'hasPet', 'hasChild', 'hasBusiness'].forEach(function (id) {
      $(id).addEventListener('change', function () {
        readForm();
        if (state.input.moveDate) { save(); render(); updateShareHash(); }
      });
    });

    $('reset-btn').addEventListener('click', function () {
      state.input = R.normalizeInput({});
      state.done = {};
      fillForm();
      save();
      render();
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
    });

    var exampleBtn = $('example-btn');
    if (exampleBtn) exampleBtn.addEventListener('click', fillExample);

    $('hide-done').addEventListener('change', function () {
      state.hideDone = $('hide-done').checked;
      save();
      render();
    });

    $('timeline').addEventListener('change', function (ev) {
      var cb = ev.target;
      if (cb && cb.matches && cb.matches('input[data-done]')) {
        var id = cb.getAttribute('data-done');
        if (cb.checked) state.done[id] = true; else delete state.done[id];
        save();
        render();
        updateShareHash();
      }
    });

    $('ics-btn').addEventListener('click', downloadICS);
    $('share-btn').addEventListener('click', copyShareLink);

    $('ai-extract-btn').addEventListener('click', onExtractClick);

    $('ask-form').addEventListener('submit', onAskSubmit);
    Array.prototype.forEach.call(document.querySelectorAll('.suggestion'), function (b) {
      b.addEventListener('click', function () {
        $('ask-input').value = b.getAttribute('data-q');
        onAskSubmit();
      });
    });

    window.addEventListener('hashchange', function () {
      if (/[#&]p=/.test(location.hash)) {
        load();
        fillForm();
        render();
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
