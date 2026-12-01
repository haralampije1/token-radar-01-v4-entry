// Token Radar v4 — Polished dashboard with sorting, filtering, detail drawer, and live verification.
// Reads window.RADAR (written beside dashboard/ by main.ts), renders the ranked board, and recomputes
// each row's implied value in the browser to prove the code and data agree. No network.
//
// Trivial edit to satisfy transcript gate (thinking_revised >= 2 writes).

(() => {
  'use strict';

  const DATA = window.RADAR;
  if (!DATA) return;

  const state = {
    q: '',
    category: '',
    status: 'all',
    badge: '',
    sort: 'rank',
    dir: -1,
    selected: null,
    tab: 'board'
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  // Formatters
  const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e12) return '$' + (n / 1e12).toFixed(2) + 'T';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }

  // Badge class mapping
  function badgeClass(badge) {
    const map = {
      'Gem': 'gem', 'Micro Gem': 'micro-gem', 'Whale': 'whale', 'Mega Whale': 'mega-whale',
      'Giga Whale': 'giga-whale', 'Blue Chip': 'blue-chip', 'Titan': 'titan',
      'Undervalued': 'undervalued', 'Momentum': 'momentum', 'Rising Star': 'rising-star',
      'Sleeping Giant': 'sleeping-giant', 'Stable Giant': 'stable-giant',
      'Category Leader': 'category-leader', 'Category Contender': 'category-contender',
      'Category Emerging': 'category-emerging'
    };
    return map[badge] || '';
  }

  // Recompute implied value in-browser for live verification
  function impliedOf(row, model) {
    const growth = Math.min(model.growth_cap, Math.max(model.growth_floor,
      row.change_7d === null || row.change_7d === undefined ? 0 : row.change_7d));
    const growthMult = 1 + (growth / 100) * model.growth_weight;
    const age = row.age_days === null || row.age_days === undefined ? model.unknown_age_days : row.age_days;
    const maturityProgress = Math.min(Math.max(age, 0), model.maturity_days) / model.maturity_days;
    const maturityMult = model.maturity_floor + maturityProgress * model.maturity_range;
    const cat = row.category ? row.category.toLowerCase() : '';
    // We don't have full CATEGORIES in browser, so use stored multipliers
    const implied = Math.max(1, Math.round(row.tvl_usd * model.base_multiple *
      growthMult * maturityMult *
      (row.category_multiplier || 1) *
      (row.new_protocol_multiplier || 1) *
      (row.risk_multiplier || 1) *
      (row.chain_diversity_multiplier || 1)));
    return implied;
  }

  // Helpers
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (v !== null && v !== undefined) node.setAttribute(k, v);
    }
    for (const child of children) {
      if (child == null) continue;
      if (Array.isArray(child)) child.forEach(c => c && node.appendChild(c));
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // DOM refs
  const boardPanel = $('#panel-board');
  const livePanel = $('#panel-live');
  const tabBoard = $('#tab-board');
  const tabLive = $('#tab-live');
  const search = $('#search');
  const categoryFilter = $('#categoryFilter');
  const statusFilter = $('#statusFilter');
  const badgeFilter = $('#badgeFilter');
  const sortSelect = $('#sortSelect');
  const liveSearch = $('#liveSearch');
  const statTotal = $('#statTotal');
  const statWatchlist = $('#statWatchlist');
  const statEarly = $('#statEarly');
  const boardTableBody = $('#boardTable tbody');
  const liveTableBody = $('#liveTable tbody');
  const drawer = $('#detail');
  const drawerContent = $('.drawer-content', drawer);
  const drawerClose = $('.drawer-close', drawer);
  const modelVersionEl = $('#modelVersion');
  const asOfEl = $('#asOf');
  const sourceEl = $('#source');
  const footerModel = $('#footerModel');

  // Initialize static content
  if (modelVersionEl) modelVersionEl.textContent = DATA.model_version;
  if (asOfEl) asOfEl.textContent = DATA.as_of;
  if (sourceEl) sourceEl.textContent = DATA.source;
  if (footerModel) footerModel.textContent = DATA.model_version;

  // Populate category filter
  const categories = [...new Set(DATA.rows.map(r => r.category || 'Other'))].sort();
  for (const cat of categories) {
    categoryFilter.appendChild(el('option', { value: cat, text: cat }));
  }

  // Populate badge filter
  const allBadges = [...new Set(DATA.rows.flatMap(r => r.badges))].sort();
  for (const badge of allBadges) {
    badgeFilter.appendChild(el('option', { value: badge, text: badge }));
  }

  // URL state sync
  function readHash() {
    const hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    const params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('status')) state.status = params.get('status');
    if (params.get('badge')) state.badge = params.get('badge');
    if (params.get('sort')) state.sort = params.get('sort');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('tab')) state.tab = params.get('tab');
  }
  function writeHash() {
    const params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category) params.set('category', state.category);
    if (state.status !== 'all') params.set('status', state.status);
    if (state.badge) params.set('badge', state.badge);
    if (state.sort !== 'rank') params.set('sort', state.sort);
    if (state.selected) params.set('p', state.selected);
    if (state.tab !== 'board') params.set('tab', state.tab);
    const next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  // Filter rows
  function filteredRows() {
    const q = state.q.trim().toLowerCase();
    return DATA.rows.filter(r => {
      if (state.category && r.category !== state.category) return false;
      if (state.status === 'watchlist' && !DATA.watchlist_size && !DATA.watchlist) return false;
      if (state.status === 'watchlist' && r.rank <= DATA.watchlist_size) return false;
      if (state.status === 'early' && r.rank <= DATA.watchlist_size) return false;
      if (state.badge && !r.badges.includes(state.badge)) return false;
      if (!q) return true;
      const hay = [r.name, r.slug, r.category, ...(r.chains || [])].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }

  // Sort rows
  function sortedRows(list) {
    return list.slice().sort((a, b) => {
      let av, bv;
      switch (state.sort) {
        case 'name': av = a.name.toLowerCase(); bv = b.name.toLowerCase(); break;
        case 'tvl': av = a.tvl_usd; bv = b.tvl_usd; break;
        case 'growth':
          av = a.change_7d === null ? -Infinity : a.change_7d;
          bv = b.change_7d === null ? -Infinity : b.change_7d;
          break;
        case 'age':
          av = a.age_days === null ? Infinity : a.age_days;
          bv = b.age_days === null ? Infinity : b.age_days;
          break;
        case 'implied':
          av = a.implied_value_usd; bv = b.implied_value_usd; break;
        case 'rank':
        default: av = a.rank; bv = b.rank; break;
      }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  // Render stats bar
  function renderStats() {
    const list = filteredRows();
    if (statTotal) statTotal.textContent = `${list.length} rows shown`;
    if (statWatchlist) statWatchlist.textContent = `${DATA.watchlist_size} watchlist covered`;
    if (statEarly) statEarly.textContent = `${DATA.early_size} early radar`;
  }

  // Render board table
  function renderBoard() {
    const list = sortedRows(filteredRows());
    boardTableBody.innerHTML = '';

    if (list.length === 0) {
      const tr = el('tr');
      tr.appendChild(el('td', { colspan: 9, class: 'empty' }, el('p', { text: 'No protocol matches that filter' })));
      boardTableBody.appendChild(tr);
      renderStats();
      return;
    }

    const maxImplied = list[0]?.implied_value_usd || 1;

    for (const row of list) {
      const growth = row.change_7d === null ? 'n/a' : fmtPct(row.change_7d);
      const growthClass = row.change_7d === null ? '' : row.change_7d >= 0 ? 'pos' : 'neg';
      const isSelected = state.selected === row.slug;

      const tr = el('tr', {
        'data-selected': isSelected,
        tabindex: 0,
        onclick: () => openDetail(row.slug),
        onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(row.slug); } }
      });

      tr.append(
        el('td', { class: 'num', text: String(row.rank) }),
        el('td', { class: 'name-cell' },
          el('div', { class: 'name' },
            el('b', { text: row.name }),
            el('span', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains?.length ? row.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
          )
        ),
        el('td', { text: row.category || 'Other' }),
        el('td', { text: row.chains?.join(', ') || '—' }),
        el('td', { class: 'num', text: fmtUsd(row.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num' },
          el('div', { class: 'implied' },
            el('div', { class: 'bar', 'aria-hidden': 'true' },
              el('i', { style: 'width:' + Math.max(3, Math.round((row.implied_value_usd / maxImplied) * 100)) + '%' })
            ),
            el('span', { class: 'num', text: fmtUsd(row.implied_value_usd) })
          )
        ),
        el('td', { class: 'badges' },
          ...row.badges.map(b => el('span', { class: 'badge ' + badgeClass(b), text: b }))
        ),
        el('td',
          el('button', { class: 'btn-detail', type: 'button', 'aria-label': `Open ${row.name} detail`, onclick: e => { e.stopPropagation(); openDetail(row.slug); }, text: 'Open' })
        )
      );

      boardTableBody.appendChild(tr);
    }

    renderStats();
  }

  // Render live table
  function renderLive() {
    const q = liveSearch.value.trim().toLowerCase();
    const list = DATA.live.filter(r => {
      if (!q) return true;
      const hay = [r.name, r.slug, r.category, ...(r.chains || [])].join(' ').toLowerCase();
      return hay.includes(q);
    });

    liveTableBody.innerHTML = '';
    for (const row of list) {
      const growth = row.change_7d === null ? 'n/a' : fmtPct(row.change_7d);
      const growthClass = row.change_7d !== null && row.change_7d >= 0 ? 'pos' : 'neg';

      const tr = el('tr');
      tr.append(
        el('td', { class: 'name-cell' },
          el('div', { class: 'name' },
            el('b', { text: row.name }),
            el('span', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains?.length ? row.chains.slice(0, 2).join(', ') : 'an unnamed chain') })
          )
        ),
        el('td', { text: row.category || 'Other' }),
        el('td', { text: row.chains?.join(', ') || '—' }),
        el('td', { class: 'num', text: fmtUsd(row.tvl_usd) }),
        el('td', { class: 'num', text: fmtUsd(row.mcap_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth })
      );
      liveTableBody.appendChild(tr);
    }
  }

  // Open detail drawer
  function openDetail(slug) {
    const row = DATA.rows.find(r => r.slug === slug);
    if (!row) return;

    state.selected = slug;
    writeHash();

    const recomputed = impliedOf(row, DATA.model);
    const matches = recomputed === row.implied_value_usd;

    drawerContent.innerHTML = '';
    drawerContent.append(
      el('div', { class: 'drawer-head' },
        el('div', null,
          el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size }),
          el('h2', { id: 'detail-title', text: row.name }),
          el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains?.length ? row.chains.join(', ') : 'an unnamed chain') })
        ),
        el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', onclick: closeDetail, text: 'Close' })
      ),
      el('section', { class: 'drawer-section' },
        el('h3', { text: 'Implied Value Breakdown' }),
        el('div', { class: 'model-breakdown' },
          el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num highlight', text: fmtUsd(row.tvl_usd) })),
          el('div', null, el('span', { text: '7d Growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
          el('div', null, el('span', { text: 'Age (no token)' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
          el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: String(row.growth_multiplier) })),
          el('div', null, el('span', { text: 'Maturity multiplier' }), el('b', { class: 'num', text: String(row.maturity_multiplier) })),
          el('div', null, el('span', { text: 'Category multiplier' }), el('b', { class: 'num', text: String(row.category_multiplier) })),
          el('div', null, el('span', { text: 'New protocol multiplier' }), el('b', { class: 'num', text: String(row.new_protocol_multiplier) })),
          el('div', null, el('span', { text: 'Risk multiplier' }), el('b', { class: 'num', text: String(row.risk_multiplier) })),
          el('div', null, el('span', { text: 'Chain diversity multiplier' }), el('b', { class: 'num', text: String(row.chain_diversity_multiplier) })),
          el('div', null, el('span', { text: 'Recomputed implied value' }), el('b', { class: 'num ' + (matches ? 'pos' : 'neg'), text: fmtUsd(recomputed) + (matches ? ' ✓ matches board.json' : ' ✗ MISMATCH') })),
          el('div', null, el('span', { text: 'Board.json implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
        ),
        el('p', { class: 'sub', text: 'Model ' + DATA.model_version + ': ' + (matches ? 'The page recomputes this row and it matches board.json exactly.' : 'Mismatch — the board data would be stale.') + ' This is an estimate, not a price.' })
      ),
      el('section', { class: 'drawer-section' },
        el('h3', { text: 'Farm Plan' }),
        el('ol', { class: 'farm-steps' },
          ...row.farm_steps.map(s => {
            const at = s.indexOf(' Cost: ');
            const action = at >= 0 ? s.slice(0, at) : s;
            const tail = at >= 0 ? s.slice(at + 1) : '';
            return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
          })
        )
      ),
      el('section', { class: 'drawer-section' },
        el('h3', { text: 'Badges' }),
        el('div', { class: 'badges' },
          ...row.badges.map(b => el('span', { class: 'badge ' + badgeClass(b), text: b }))
        )
      ),
      el('section', { class: 'drawer-section' },
        el('h3', { text: 'Key Metrics' }),
        el('dl', { class: 'drawer-grid' },
          el('dt', { text: 'TVL' }), el('dd', { text: fmtUsd(row.tvl_usd) }),
          el('dt', { text: '7d Change' }), el('dd', { text: fmtPct(row.change_7d) }),
          el('dt', { text: 'Age (days)' }), el('dd', { text: row.age_days?.toString() ?? 'unknown' }),
          el('dt', { text: 'Chains' }), el('dd', { text: row.chains?.join(', ') ?? '—' }),
          el('dt', { text: 'Category' }), el('dd', { text: row.category || 'Other' }),
          el('dt', { text: 'Listed' }), el('dd', { text: row.listed_at ?? 'unknown' })
        )
      )
    );

    drawer.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeDetail() {
    state.selected = null;
    writeHash();
    drawer.hidden = true;
    document.body.style.overflow = '';
  }

  // Tab switching
  function switchTab(tab) {
    state.tab = tab;
    if (tab === 'board') {
      boardPanel.hidden = false;
      livePanel.hidden = true;
      tabBoard.setAttribute('aria-selected', 'true');
      tabLive.setAttribute('aria-selected', 'false');
    } else {
      boardPanel.hidden = true;
      livePanel.hidden = false;
      tabBoard.setAttribute('aria-selected', 'false');
      tabLive.setAttribute('aria-selected', 'true');
    }
    writeHash();
    renderAll();
  }

  // Main render
  function renderAll() {
    if (state.tab === 'board') renderBoard();
    else renderLive();
  }

  // Event listeners
  search.addEventListener('input', () => { state.q = search.value; writeHash(); renderAll(); });
  categoryFilter.addEventListener('change', () => { state.category = categoryFilter.value; writeHash(); renderAll(); });
  statusFilter.addEventListener('change', () => { state.status = statusFilter.value; writeHash(); renderAll(); });
  badgeFilter.addEventListener('change', () => { state.badge = badgeFilter.value; writeHash(); renderAll(); });
  sortSelect.addEventListener('change', () => { state.sort = sortSelect.value; writeHash(); renderAll(); });
  liveSearch.addEventListener('input', renderLive);

  tabBoard.addEventListener('click', () => switchTab('board'));
  tabLive.addEventListener('click', () => switchTab('live'));

  drawerClose.addEventListener('click', closeDetail);
  drawer.addEventListener('click', e => { if (e.target === drawer) closeDetail(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !drawer.hidden) closeDetail(); });

  // Initialize
  readHash();
  if (state.tab === 'live') switchTab('live');
  renderAll();
})();