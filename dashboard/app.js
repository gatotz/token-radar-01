// Token Radar's page: the board, one detail view per protocol, and the filters.
// Reads window.RADAR from data.js (written by main.ts beside this page) and renders
// everything from it: no fetch, no network, no framework. Every number on the page
// is computed from that data at render time. The hash carries the state, so a view
// can be linked to: #detail=<slug>, #category=<name>, #chain=<name>, #q=<text>,
// #sort=value|tvl|growth|age, #watchlist=1.

(function () {
  var D = window.RADAR;
  var rowsEl = document.getElementById('rows');
  if (!D || !D.rows) {
    rowsEl.innerHTML = '<tr><td colspan="8">No radar data. Run main.ts to write data.js beside this page.</td></tr>';
    return;
  }

  var bySlug = {};
  D.rows.forEach(function (r) { bySlug[r.slug] = r; });

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function usd(n) {
    if (n == null) return '—';
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function usdExact(n) {
    return '$' + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  function pct(n) {
    if (n == null) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function mult(n) { return '×' + n.toFixed(2); }
  // Bar width on a log scale: implied values span three orders of magnitude, so a
  // linear bar would make everything below the top few invisible.
  function logWidth(v, lo, hi) {
    if (!(v > 0) || !(hi > lo)) return 4;
    var w = (Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo));
    return Math.max(3, Math.min(100, Math.round(w * 100)));
  }

  var values = D.rows.map(function (r) { return r.implied_value_usd; });
  var minValue = Math.min.apply(null, values);
  var maxValue = Math.max.apply(null, values);

  var state = { q: '', category: '', chain: '', sort: 'value', watchlist: false, detail: '' };

  function readHash() {
    state.q = '';
    state.category = '';
    state.chain = '';
    state.sort = 'value';
    state.watchlist = false;
    state.detail = '';
    var h = window.location.hash.replace(/^#/, '');
    var parts = h ? h.split('&') : [];
    parts.forEach(function (part) {
      var kv = part.split('=');
      var k = kv[0];
      var v = decodeURIComponent(kv[1] || '');
      if (k === 'q') state.q = v;
      if (k === 'category') state.category = v;
      if (k === 'chain') state.chain = v;
      if (k === 'sort') state.sort = v;
      if (k === 'watchlist') state.watchlist = v === '1';
      if (k === 'detail') state.detail = v;
    });
  }
  function writeHash() {
    var out = [];
    if (state.q) out.push('q=' + encodeURIComponent(state.q));
    if (state.category) out.push('category=' + encodeURIComponent(state.category));
    if (state.chain) out.push('chain=' + encodeURIComponent(state.chain));
    if (state.sort !== 'value') out.push('sort=' + state.sort);
    if (state.watchlist) out.push('watchlist=1');
    if (state.detail) out.push('detail=' + encodeURIComponent(state.detail));
    var h = out.length ? '#' + out.join('&') : '';
    if (window.location.hash !== h) window.history.replaceState(null, '', h || window.location.pathname);
  }

  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = D.rows.filter(function (r) {
      if (state.watchlist && !r.watchlist) return false;
      if (state.category && r.category !== state.category) return false;
      if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
      if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = state.sort;
    list.sort(function (a, b) {
      if (key === 'tvl') return b.tvl_usd - a.tvl_usd;
      if (key === 'growth') return (b.change_7d == null ? -1e9 : b.change_7d) - (a.change_7d == null ? -1e9 : a.change_7d);
      if (key === 'age') return (b.age_days == null ? -1 : b.age_days) - (a.age_days == null ? -1 : a.age_days);
      return a.rank - b.rank;
    });
    return list;
  }

  function rankBadge(rank) {
    var cls = rank === 1 ? ' r1' : rank === 2 ? ' r2' : rank === 3 ? ' r3' : rank <= 10 ? ' rtop' : '';
    return '<span class="rank-badge' + cls + '">' + rank + '</span>';
  }

  function rowHtml(r) {
    var change = r.change_7d == null ? '<td class="num flat">—</td>'
      : '<td class="num ' + (r.change_7d > 0 ? 'up' : r.change_7d < 0 ? 'down' : 'flat') + '">' +
        (r.change_7d > 0 ? '▲ ' : r.change_7d < 0 ? '▼ ' : '') + pct(r.change_7d) + '</td>';
    var cls = [];
    if (state.detail === r.slug) cls.push('open');
    if (r.rank <= 10) cls.push('top10');
    return '<tr data-slug="' + esc(r.slug) + '"' + (cls.length ? ' class="' + cls.join(' ') + '"' : '') + '>' +
      '<td class="num">' + rankBadge(r.rank) + '</td>' +
      '<td><span class="name">' + esc(r.name) + '</span>' +
      (r.watchlist ? '<span class="tag">Watchlist</span>' : '') +
      '<span class="slug">' + esc(r.slug) + ' · records no token</span></td>' +
      '<td><span class="cat">' + esc(r.category || '—') + '</span></td>' +
      '<td class="chains">' + esc(r.chains.slice(0, 2).join(', ')) + (r.chains.length > 2 ? ' +' + (r.chains.length - 2) : '') + '</td>' +
      '<td class="num">' + usd(r.tvl_usd) + '</td>' +
      change +
      '<td class="num">' + (r.age_days == null ? '—' : r.age_days + 'd') + '</td>' +
      '<td class="num"><span class="value">' + usd(r.implied_value_usd) + '</span>' +
      '<span class="value-bar" style="width:' + logWidth(r.implied_value_usd, minValue, maxValue) + '%"></span></td></tr>';
  }

  // A farm step ends with "Cost: …. Time: …." — split it into text plus chips.
  function splitStep(step) {
    var m = step.match(/^(.*?)\s*Cost: (.+?)\. Time: (.+?)\.?$/);
    if (!m) return { text: step, cost: null, time: null };
    return { text: m[1], cost: m[2], time: m[3] };
  }
  // Totals parsed from the plan's own cost lines; shown only when every figure
  // the strip needs is actually stated in the steps.
  function farmTotals(r) {
    var capital = null, gasStart = null, gasWeek = null, holdDays = null;
    r.farm_steps.forEach(function (s) {
      var p = splitStep(s);
      if (!p.cost) return;
      var cap = p.cost.match(/\$([\d,]+(?:\.\d+)?) of capital and about \$([\d,]+(?:\.\d+)?) of gas/);
      if (cap) { capital = cap[1]; gasStart = cap[2]; }
      var week = p.cost.match(/about \$([\d,]+(?:\.\d+)?) of gas a week/);
      if (week) gasWeek = week[1];
      var hold = (p.time || '').match(/^(\d+) days$/);
      if (hold) holdDays = hold[1];
    });
    if (capital == null || gasStart == null) return '';
    var out = '<div class="farm-totals">' +
      '<span class="ft">Capital <b>$' + esc(capital) + '</b></span>' +
      '<span class="ft">Gas to start <b>~$' + esc(gasStart) + '</b></span>';
    if (gasWeek != null) out += '<span class="ft">Then <b>~$' + esc(gasWeek) + '/week</b> gas</span>';
    if (holdDays != null) out += '<span class="ft">Hold <b>' + esc(holdDays) + ' days</b></span>';
    return out + '</div>';
  }

  function waterfallHtml(r) {
    var afterSector = r.tvl_usd * r.sector_multiple;
    var afterGrowth = afterSector * r.growth_multiplier;
    var stages = [
      { label: 'TVL today', factor: null, value: r.tvl_usd },
      { label: 'Sector multiple', factor: r.sector_multiple, value: afterSector },
      { label: 'Growth', factor: r.growth_multiplier, value: afterGrowth },
      { label: 'Maturity', factor: r.maturity_multiplier, value: r.implied_value_usd },
    ];
    var lo = Math.min.apply(null, stages.map(function (s) { return s.value; }));
    var hi = Math.max.apply(null, stages.map(function (s) { return s.value; }));
    var rows = stages.map(function (s, i) {
      var factor = s.factor == null ? ''
        : '<span class="factor' + (s.factor < 1 ? ' shrink' : '') + '">' + mult(s.factor) + '</span>';
      var final = i === stages.length - 1;
      return '<div class="wf-row' + (final ? ' final' : '') + '">' +
        '<div class="wf-label">' + (final ? 'Implied value' : esc(s.label)) + factor + '</div>' +
        '<div class="wf-track"><div class="wf-bar" style="width:' + logWidth(s.value, lo / 4, hi) + '%"></div></div>' +
        '<div class="wf-value">' + (final ? usdExact(s.value) : usd(s.value)) + '</div></div>';
    }).join('');
    var math = usd(r.tvl_usd) + ' × ' + r.sector_multiple.toFixed(2) + ' × ' + r.growth_multiplier.toFixed(2) +
      ' × ' + r.maturity_multiplier.toFixed(2) + ' = ' + usdExact(r.implied_value_usd);
    return '<div class="waterfall">' + rows + '</div><p class="math-line">' + esc(math) + '</p>';
  }

  function peersHtml(r) {
    var peers = D.live.filter(function (p) { return p.category === r.category && p.mcap_tvl != null; })
      .sort(function (a, b) { return b.mcap_tvl - a.mcap_tvl; }).slice(0, 5);
    var note;
    if (r.sector_fallback) {
      note = 'The ' + esc(r.sector) + ' category has fewer than ' + D.model.sector_min_peers +
        ' listed peers in the snapshot, so the market-wide median ' + mult(D.global_multiple) +
        ' is used instead of a category figure.';
    } else {
      note = 'The ' + mult(r.sector_multiple) + ' multiple is the median market-cap-to-TVL of the ' +
        r.sector_peers + ' listed ' + esc(r.sector) + ' protocols in the snapshot' +
        (peers.length ? '; the ones on the live table below are shown for scale.' : '.');
    }
    if (!peers.length) return '<p class="note-line">' + note + '</p>';
    var hi = Math.max(r.sector_multiple, Math.max.apply(null, peers.map(function (p) { return p.mcap_tvl; })));
    var rows = peers.map(function (p) {
      return '<div class="peer-row"><div class="peer-name">' + esc(p.name) +
        '<span class="slug">' + esc(p.slug) + '</span></div>' +
        '<div class="peer-track"><div class="peer-bar" style="width:' + logWidth(p.mcap_tvl, hi / 100, hi) + '%"></div></div>' +
        '<div class="peer-mult">' + mult(p.mcap_tvl) + '</div></div>';
    }).join('');
    rows += '<div class="peer-row median"><div class="peer-name">' +
      (r.sector_fallback ? 'Market-wide median (used here)' : esc(r.sector) + ' median (used here)') + '</div>' +
      '<div class="peer-track"><div class="peer-bar" style="width:' + logWidth(r.sector_multiple, hi / 100, hi) + '%"></div></div>' +
      '<div class="peer-mult">' + mult(r.sector_multiple) + '</div></div>';
    return '<div class="peers">' + rows + '</div><p class="note-line">' + note + '</p>';
  }

  function renderDetail() {
    var box = document.getElementById('detail');
    var r = state.detail ? bySlug[state.detail] : null;
    if (!r) { box.hidden = true; box.innerHTML = ''; return; }
    var steps = r.farm_steps.map(function (s, i) {
      var p = splitStep(s);
      var chips = '';
      if (p.cost || p.time) {
        chips = '<div class="chips">' +
          (p.cost ? '<span class="chip cost">Cost: ' + esc(p.cost) + '</span>' : '') +
          (p.time ? '<span class="chip time">Time: ' + esc(p.time) + '</span>' : '') + '</div>';
      }
      return '<li><span class="step-num">' + (i + 1) + '</span>' +
        '<div class="step-body"><p class="step-text">' + esc(p.text) + '</p>' + chips + '</div></li>';
    }).join('');
    box.innerHTML =
      '<div class="detail-head">' + rankBadge(r.rank) +
      '<div><h2>' + esc(r.name) + (r.watchlist ? '<span class="tag">Watchlist</span>' : '') + '</h2>' +
      '<p class="sub">' + esc(r.slug) + ' · ' + esc(r.category || 'Uncategorised') +
      ' · ' + esc(r.chains.join(', ')) + ' · records no token</p></div>' +
      '<button type="button" class="close" id="close-detail">Close ×</button></div>' +
      '<div class="grid">' +
      '<div class="cell"><span>TVL</span><b>' + usd(r.tvl_usd) + '</b></div>' +
      '<div class="cell"><span>7-day change</span><b>' + pct(r.change_7d) + '</b></div>' +
      '<div class="cell"><span>Age, no token</span><b>' + (r.age_days == null ? 'unknown' : r.age_days + ' days') + '</b></div>' +
      '<div class="cell"><span>Sector multiple</span><b>' + mult(r.sector_multiple) + '</b></div>' +
      '<div class="cell hero"><span>Implied value · rank #' + r.rank + '</span><b>' + usd(r.implied_value_usd) + '</b></div>' +
      '</div>' +
      '<h3>How the value is worked out</h3>' + waterfallHtml(r) +
      '<h3>Sector context — what listed peers trade at</h3>' + peersHtml(r) +
      '<h3>Farm plan — ' + r.farm_steps.length + ' steps</h3>' + farmTotals(r) +
      '<ol class="steps">' + steps + '</ol>' +
      '<p class="note-line">Farming is speculative: this protocol records no token, no launch is ' +
      'promised, and no step here ever asks you to pay anyone to claim.</p>';
    box.hidden = false;
    document.getElementById('close-detail').addEventListener('click', function () {
      state.detail = '';
      writeHash();
      render();
    });
  }

  function renderStats() {
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    var median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    var total = values.reduce(function (a, b) { return a + b; }, 0);
    var onWatchlist = D.rows.filter(function (r) { return r.watchlist; }).length;
    document.getElementById('stats').innerHTML =
      '<div class="stat"><b>' + D.rows.length + '</b><span>protocols ranked</span></div>' +
      '<div class="stat"><b>' + onWatchlist + '/' + D.watchlist_size + '</b><span>watchlist covered</span></div>' +
      '<div class="stat"><b>' + usd(total) + '</b><span>total implied value</span></div>' +
      '<div class="stat"><b>' + usd(median) + '</b><span>median implied value</span></div>' +
      '<div class="stat"><b>' + usd(maxValue) + '</b><span>top candidate</span></div>' +
      '<div class="stat"><b>' + esc(D.as_of) + '</b><span>snapshot date</span></div>';
    document.getElementById('source').textContent =
      'Source: ' + D.source + '. Floor: ' + usd(D.floor_usd) + '. Model ' + D.model_version + '.';
  }

  function renderModel() {
    var m = D.model;
    var params = [
      ['Sector multiple', 'median mcap/TVL of listed peers in the category'],
      ['Minimum peers', m.sector_min_peers + ' — below that, the market-wide median ' + mult(D.global_multiple)],
      ['Multiple clamp', mult(m.sector_multiple_floor) + ' … ' + mult(m.sector_multiple_cap)],
      ['Growth', '1 + 7-day TVL change, clamped ' + m.growth_floor + '%…' + '+' + m.growth_cap + '%, weighted ' + m.growth_weight],
      ['Maturity', m.maturity_floor.toFixed(2) + ' + ' + m.maturity_range.toFixed(2) + ' × age, capped at ' + Math.round(m.maturity_days / 365) + ' years'],
      ['Unknown listing age', 'counted as ' + m.unknown_age_days + ' days'],
      ['Watchlist floor', usd(D.floor_usd) + ' TVL — below it, candidates rank as early'],
    ];
    document.getElementById('params').innerHTML = params.map(function (p) {
      return '<tr><td>' + esc(p[0]) + '</td><td>' + esc(p[1]) + '</td></tr>';
    }).join('');

    var top = D.rows[0];
    document.getElementById('worked').innerHTML =
      '<p class="math-line">Rank #1, <b>' + esc(top.name) + '</b>: TVL ' + usd(top.tvl_usd) +
      ' × sector ' + top.sector_multiple.toFixed(2) +
      (top.sector_fallback ? ' (market-wide median — ' + esc(top.sector) + ' has too few listed peers)' : '') +
      ' × growth ' + top.growth_multiplier.toFixed(2) +
      ' × maturity ' + top.maturity_multiplier.toFixed(2) +
      ' = <b>' + usdExact(top.implied_value_usd) + '</b>. Every row on the board carries the ' +
      'same four figures; open any protocol to see its own.</p>';

    var hi = Math.max.apply(null, D.sectors.map(function (s) { return s.multiple; }).concat([D.global_multiple]));
    document.getElementById('sector-rows').innerHTML = D.sectors.map(function (s) {
      return '<tr><td>' + esc(s.category) + '</td>' +
        '<td class="sector-bar-cell"><div class="sector-track"><div class="sector-bar" style="width:' +
        logWidth(s.multiple, hi / 100, hi) + '%"></div></div></td>' +
        '<td class="num">' + mult(s.multiple) + '</td>' +
        '<td class="num">' + s.peers + '</td></tr>';
    }).join('') +
      '<tr><td>Market-wide median<span class="fb-badge">fallback</span></td>' +
      '<td class="sector-bar-cell"><div class="sector-track"><div class="sector-bar" style="width:' +
      logWidth(D.global_multiple, hi / 100, hi) + '%"></div></div></td>' +
      '<td class="num">' + mult(D.global_multiple) + '</td><td class="num">—</td></tr>';
  }

  function renderSelects() {
    var cats = {};
    var chains = {};
    D.rows.forEach(function (r) {
      if (r.category) cats[r.category] = true;
      r.chains.forEach(function (c) { chains[c] = true; });
    });
    var catSel = document.getElementById('category');
    Object.keys(cats).sort().forEach(function (c) {
      var o = document.createElement('option');
      o.value = c; o.textContent = c;
      catSel.appendChild(o);
    });
    var chainSel = document.getElementById('chain');
    Object.keys(chains).sort().forEach(function (c) {
      var o = document.createElement('option');
      o.value = c; o.textContent = c;
      chainSel.appendChild(o);
    });
    var ratios = D.live.map(function (p) { return p.mcap_tvl; }).filter(function (v) { return v != null; });
    var hiRatio = Math.max.apply(null, ratios);
    document.getElementById('live-rows').innerHTML = D.live.map(function (p) {
      return '<tr><td><span class="name">' + esc(p.name) + '</span><span class="slug">' + esc(p.slug) + '</span></td>' +
        '<td><span class="cat">' + esc(p.category || '—') + '</span></td>' +
        '<td class="num">' + usd(p.tvl_usd) + '</td>' +
        '<td class="num">' + usd(p.mcap_usd) + '</td>' +
        '<td class="num">' + (p.mcap_tvl == null ? '—'
          : '<span class="value">' + mult(p.mcap_tvl) + '</span>' +
            '<span class="ratio-bar" style="width:' + logWidth(p.mcap_tvl, hiRatio / 100, hiRatio) + '%"></span>') +
        '</td></tr>';
    }).join('');
  }

  function render() {
    var list = filtered();
    rowsEl.innerHTML = list.map(rowHtml).join('');
    document.getElementById('empty').hidden = list.length > 0;
    document.getElementById('count').innerHTML =
      'Showing <b>' + list.length + '</b> of ' + D.rows.length + ' protocols';
    renderDetail();
  }

  function bind() {
    document.getElementById('q').addEventListener('input', function (e) {
      state.q = e.target.value; writeHash(); render();
    });
    document.getElementById('category').addEventListener('change', function (e) {
      state.category = e.target.value; writeHash(); render();
    });
    document.getElementById('chain').addEventListener('change', function (e) {
      state.chain = e.target.value; writeHash(); render();
    });
    document.getElementById('sort').addEventListener('change', function (e) {
      state.sort = e.target.value; writeHash(); render();
    });
    document.getElementById('watchlist').addEventListener('change', function (e) {
      state.watchlist = e.target.checked; writeHash(); render();
    });
    document.getElementById('reset').addEventListener('click', function () {
      state.q = ''; state.category = ''; state.chain = '';
      state.sort = 'value'; state.watchlist = false; state.detail = '';
      writeHash(); syncControls(); render();
    });
    rowsEl.addEventListener('click', function (e) {
      var tr = e.target.closest('tr[data-slug]');
      if (!tr) return;
      state.detail = tr.getAttribute('data-slug');
      writeHash();
      render();
      document.getElementById('detail').scrollIntoView({ block: 'nearest' });
    });
    window.addEventListener('hashchange', function () {
      readHash(); syncControls(); render();
    });
  }

  function syncControls() {
    document.getElementById('q').value = state.q;
    document.getElementById('category').value = state.category;
    document.getElementById('chain').value = state.chain;
    document.getElementById('sort').value = state.sort;
    document.getElementById('watchlist').checked = state.watchlist;
  }

  readHash();
  renderStats();
  renderModel();
  renderSelects();
  syncControls();
  bind();
  render();
})();
