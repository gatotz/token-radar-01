// Token Radar's page: the board, one detail view per protocol, and the filters.
// Reads window.RADAR from data.js (written by main.ts beside this page) and renders
// everything from it: no fetch, no network, no framework. The hash carries the state,
// so a view can be linked to: #detail=<slug>, #category=<name>, #chain=<name>,
// #q=<text>, #sort=value|tvl|growth|age, #watchlist=1.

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
  function pct(n) {
    if (n == null) return '—';
    return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
  }
  function age(n) {
    if (n == null) return '—';
    return n + 'd';
  }
  function mult(n) {
    return '×' + n.toFixed(2);
  }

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

  function rowHtml(r) {
    var change = r.change_7d == null ? '<td class="num">—</td>'
      : '<td class="num ' + (r.change_7d >= 0 ? 'up' : 'down') + '">' + pct(r.change_7d) + '</td>';
    return '<tr data-slug="' + esc(r.slug) + '"' + (state.detail === r.slug ? ' class="open"' : '') + '>' +
      '<td class="num rank">' + r.rank + '</td>' +
      '<td><span class="name">' + esc(r.name) + '</span>' +
      (r.watchlist ? '<span class="tag">Watchlist</span>' : '') +
      '<span class="slug">' + esc(r.slug) + '</span></td>' +
      '<td>' + esc(r.category || '—') + '</td>' +
      '<td>' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
      '<td class="num">' + usd(r.tvl_usd) + '</td>' +
      change +
      '<td class="num">' + age(r.age_days) + '</td>' +
      '<td class="num value">' + usd(r.implied_value_usd) + '</td></tr>';
  }

  function stepHtml(step) {
    var at = step.indexOf(' Cost: ');
    if (at < 0) return esc(step);
    return esc(step.slice(0, at)) + ' <span class="cost">' + esc(step.slice(at + 1)) + '</span>';
  }

  function renderDetail() {
    var box = document.getElementById('detail');
    var r = state.detail ? bySlug[state.detail] : null;
    if (!r) { box.hidden = true; box.innerHTML = ''; return; }
    var math = usd(r.tvl_usd) + ' × ' + r.sector_multiple.toFixed(2) + ' × ' + r.growth_multiplier.toFixed(2) +
      ' × ' + r.maturity_multiplier.toFixed(2) + ' = ' + usd(r.implied_value_usd);
    var sectorNote = r.sector_fallback
      ? 'The ' + esc(r.sector) + ' category has too few listed peers, so the market-wide median is used.'
      : 'Median market-cap-to-TVL of the listed ' + esc(r.sector) + ' protocols.';
    box.innerHTML =
      '<button class="close" id="close-detail">Close ×</button>' +
      '<h2>' + esc(r.name) + '</h2>' +
      '<p class="sub">Rank #' + r.rank + ' · ' + esc(r.slug) + ' · ' + esc(r.category || 'Uncategorised') +
      ' · ' + esc(r.chains.join(', ')) + ' · records no token' +
      (r.watchlist ? ' · on the watchlist' : '') + '</p>' +
      '<div class="grid">' +
      '<div class="cell"><span>TVL</span><b>' + usd(r.tvl_usd) + '</b></div>' +
      '<div class="cell"><span>7-day change</span><b>' + pct(r.change_7d) + '</b></div>' +
      '<div class="cell"><span>Age, no token</span><b>' + (r.age_days == null ? 'unknown' : r.age_days + ' days') + '</b></div>' +
      '<div class="cell"><span>Implied value</span><b>' + usd(r.implied_value_usd) + '</b></div>' +
      '</div>' +
      '<h3>How the value is worked out</h3>' +
      '<p class="math">' + esc(math) + '</p>' +
      '<p class="sub">' + sectorNote + ' Growth and maturity are the other two factors; the model section below states them.</p>' +
      '<h3>Farm plan — six steps</h3>' +
      '<ol class="steps">' + r.farm_steps.map(function (s) { return '<li>' + stepHtml(s) + '</li>'; }).join('') + '</ol>';
    box.hidden = false;
    document.getElementById('close-detail').addEventListener('click', function () {
      state.detail = '';
      writeHash();
      render();
    });
  }

  function renderStats() {
    document.getElementById('stats').innerHTML =
      '<span class="stat"><b>' + D.rows.length + '</b> ranked</span>' +
      '<span class="stat"><b>' + D.watchlist_size + '</b> on the watchlist</span>' +
      '<span class="stat"><b>' + D.early_size + '</b> early, below the floor</span>' +
      '<span class="stat"><b>' + D.live_size + '</b> already trading</span>' +
      '<span class="stat">Snapshot <b>' + esc(D.as_of) + '</b></span>';
    document.getElementById('source').textContent =
      'Source: ' + D.source + '. Floor: ' + usd(D.floor_usd) + '. Model ' + D.model_version + '.';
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
    var sectors = document.getElementById('sector-rows');
    sectors.innerHTML = D.sectors.map(function (s) {
      return '<tr><td>' + esc(s.category) + (s.fallback ? '' : '') + '</td>' +
        '<td class="num">' + mult(s.multiple) + '</td>' +
        '<td class="num">' + s.peers + '</td></tr>';
    }).join('') +
      '<tr><td>Market-wide median (fallback)</td><td class="num">' + mult(D.global_multiple) + '</td><td class="num">—</td></tr>';
    var live = document.getElementById('live-rows');
    live.innerHTML = D.live.map(function (p) {
      return '<tr><td><span class="name">' + esc(p.name) + '</span><span class="slug">' + esc(p.slug) + '</span></td>' +
        '<td>' + esc(p.category || '—') + '</td>' +
        '<td class="num">' + usd(p.tvl_usd) + '</td>' +
        '<td class="num">' + usd(p.mcap_usd) + '</td>' +
        '<td class="num">' + (p.mcap_tvl == null ? '—' : mult(p.mcap_tvl)) + '</td></tr>';
    }).join('');
  }

  function render() {
    var list = filtered();
    rowsEl.innerHTML = list.map(rowHtml).join('');
    document.getElementById('empty').hidden = list.length > 0;
    document.getElementById('count').textContent =
      'Showing ' + list.length + ' of ' + D.rows.length + ' protocols';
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
  renderSelects();
  syncControls();
  bind();
  render();
})();
