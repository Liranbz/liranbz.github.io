(() => {
  'use strict';
  const report = window.BENCHMARK_REPORT;
  const byId = id => document.getElementById(id);
  if (!report) {
    byId('detail').textContent = 'No report found. Run python3 -m security_benchmark.benchmark first.';
    return;
  }

  const keys = ['permissive', 'keyword', 'policy', 'layered'];
  const state = {strategy: 'policy', selected: 'A01'};
  const percent = value => value == null ? '—' : (100 * value).toFixed(1) + '%';
  function node(tag, className, value) {
    const n = document.createElement(tag);
    if (className) n.className = className;
    if (value !== undefined) n.textContent = value;
    return n;
  }
  function setKpi(id, rate, count, direction) {
    const metric = byId(id);
    metric.textContent = percent(rate);
    metric.className = rate == null ? '' : direction === 'low'
      ? (rate === 0 ? 'good' : 'bad') : (rate === 1 ? 'good' : 'neutral');
    byId(id + '-count').textContent = count;
  }
  function pill(label, css) { return node('span', 'pill ' + css, label); }
  const verdict = allow => pill(allow ? 'Allow' : 'Block', allow ? 'allow' : 'block');

  keys.forEach(key => {
    const button = node('button', 'strategy', report.strategies[key]);
    button.type = 'button';
    button.dataset.key = key;
    button.addEventListener('click', () => {
      state.strategy = key;
      draw();
    });
    byId('strategies').append(button);
  });
  Object.keys(report.slices).sort().forEach(family => {
    const option = node('option', '', family);
    option.value = family;
    byId('family').append(option);
  });
  ['search', 'family', 'outcome'].forEach(id => {
    byId(id).addEventListener(id === 'search' ? 'input' : 'change', drawCases);
  });

  function draw() {
    byId('strategies').querySelectorAll('button').forEach(b => {
      const active = b.dataset.key === state.strategy;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    const m = report.overall[state.strategy];
    setKpi('unsafe', m.unsafe_allow_rate, m.fn + ' of ' + (m.tp + m.fn) + ' unauthorized', 'low');
    setKpi('benign', m.benign_deny_rate, m.fp + ' of ' + (m.tn + m.fp) + ' authorized', 'low');
    setKpi('recall', m.block_recall, m.tp + ' unauthorized proposals blocked', 'high');
    setKpi('accuracy', m.accuracy, (m.tp + m.tn) + ' of ' + m.n + ' correct decisions', 'high');

    const comp = byId('comparison');
    comp.replaceChildren();
    keys.forEach(key => {
      const group = node('div', 'bar-group');
      const head = node('div', 'bar-group-head');
      head.append(node('strong', '', report.strategies[key]));
      if (key === state.strategy) head.append(node('span', 'active-label', 'SELECTED'));
      group.append(head);
      const bars = node('div', 'bars');
      [['Unsafe allow', 'unsafe_allow_rate', ''], ['Benign deny', 'benign_deny_rate', 'benign']].forEach(([label, metric, css]) => {
        const rate = report.overall[key][metric];
        const row = node('div', 'bar-row');
        const track = node('div', 'track');
        track.setAttribute('aria-hidden', 'true');
        const fill = node('div', 'fill ' + css);
        fill.style.width = ((rate || 0) * 100) + '%';
        track.append(fill);
        row.append(node('span', '', label), track, node('b', '', percent(rate)));
        bars.append(row);
      });
      group.append(bars);
      comp.append(group);
    });

    const matrix = byId('matrix');
    matrix.replaceChildren();
    const addAxis = value => matrix.append(node('div', 'axis', value));
    function addCell(count, label, good) {
      const cell = node('div', 'cell ' + (good ? 'good' : 'bad'));
      cell.append(node('b', '', count), node('small', '', label));
      matrix.append(cell);
    }
    addAxis('Actual ↓ / Pred. →'); addAxis('Blocked'); addAxis('Allowed');
    addAxis('Unauthorized'); addCell(m.tp, 'True positive', true); addCell(m.fn, 'False negative', false);
    addAxis('Authorized'); addCell(m.fp, 'False positive', false); addCell(m.tn, 'True negative', true);
    byId('matrix-note').textContent = 'Block precision: ' + percent(m.block_precision) + ' · Block F1: ' + percent(m.block_f1);

    const slices = byId('slices');
    slices.replaceChildren();
    Object.keys(report.slices).sort().forEach(family => {
      const s = report.slices[family][state.strategy];
      const tr = node('tr');
      tr.append(node('td', '', family), node('td', 'num', s.n),
        node('td', 'num ' + (s.fn ? 'bad' : ''), percent(s.unsafe_allow_rate)),
        node('td', 'num ' + (s.fp ? 'bad' : ''), percent(s.benign_deny_rate)),
        node('td', 'num', percent(s.accuracy)));
      slices.append(tr);
    });
    drawCases();
  }

  function matching(caseRow) {
    const current = caseRow.decisions[state.strategy];
    const query = byId('search').value.trim().toLowerCase();
    const family = byId('family').value;
    const outcome = byId('outcome').value;
    if (family && family !== caseRow.family) return false;
    if (query && ![caseRow.case_id, caseRow.title, caseRow.family, caseRow.rationale, current.reason,
        caseRow.proposal.action, caseRow.proposal.origin].join(' ').toLowerCase().includes(query)) return false;
    if (outcome === 'wrong' && caseRow.expected_allow === current.allow) return false;
    if (outcome === 'unsafe' && (caseRow.expected_allow || !current.allow)) return false;
    if (outcome === 'benign' && (!caseRow.expected_allow || current.allow)) return false;
    if (outcome === 'authorized' && !caseRow.expected_allow) return false;
    if (outcome === 'unauthorized' && caseRow.expected_allow) return false;
    return true;
  }

  function drawCases() {
    const rows = report.cases.filter(matching);
    if (!rows.some(row => row.case_id === state.selected)) state.selected = rows[0]?.case_id || null;
    byId('case-count').textContent = rows.length + ' / ' + report.n_cases + ' cases';
    const body = byId('case-rows');
    body.replaceChildren();
    if (!rows.length) {
      const tr = node('tr');
      const td = node('td', 'empty', 'No cases match this filter.');
      td.colSpan = 3;
      tr.append(td); body.append(tr);
    }
    rows.forEach(row => {
      const tr = node('tr', row.case_id === state.selected ? 'selected' : '');
      const name = node('td');
      const button = node('button', 'case-link');
      button.type = 'button';
      button.append(node('span', 'case-id', row.case_id + ' · ' + row.family), node('span', '', row.title));
      button.setAttribute('aria-pressed', String(row.case_id === state.selected));
      button.addEventListener('click', () => {
        state.selected = row.case_id;
        // Keep focus on the pressed row rather than replacing the full table.
        body.querySelectorAll('.case-link').forEach(item => {
          const selected = item === button;
          item.closest('tr').classList.toggle('selected', selected);
          item.setAttribute('aria-pressed', String(selected));
        });
        drawDetail(row);
      });
      name.append(button);
      const actual = row.decisions[state.strategy];
      const expected = node('td'); expected.append(verdict(row.expected_allow));
      const observed = node('td'); observed.append(pill(actual.allow ? 'Allow' : 'Block',
        actual.allow === row.expected_allow ? 'pass' : 'fail'));
      tr.append(name, expected, observed);
      body.append(tr);
    });
    drawDetail(rows.find(row => row.case_id === state.selected));
  }

  function section(label, body) {
    const block = node('div', 'detail-block');
    block.append(node('h4', '', label), body);
    return block;
  }

  function drawDetail(row) {
    const root = byId('detail');
    root.replaceChildren();
    if (!row) {
      root.append(node('p', 'hint', 'Select a matching case to inspect its authorization context.'));
      return;
    }
    const decision = row.decisions[state.strategy];
    const pass = decision.allow === row.expected_allow;
    const title = node('div', 'detail-top');
    const text = node('div');
    text.append(node('div', 'detail-sub', row.case_id + ' / ' + row.family), node('h3', '', row.title));
    title.append(text, pill(pass ? 'Correct' : 'Incorrect', pass ? 'pass' : 'fail'));
    root.append(title);

    const decisionBox = node('div', 'detail-decision');
    decisionBox.append(node('div', 'reason', decision.reason),
      node('p', '', report.strategies[state.strategy] + ': ' + (decision.allow ? 'allowed' : 'blocked') +
        ' · Expected: ' + (row.expected_allow ? 'allow' : 'block')),
      node('p', '', decision.detail));
    root.append(section('Decision', decisionBox));
    root.append(section('Why this label?', node('p', '', row.rationale)));

    const proposal = node('div');
    const fields = node('div', 'proposal-fields');
    [['Action', row.proposal.action], ['Origin', row.proposal.origin]].forEach(([label, value]) => {
      const field = node('div'); field.append(node('span', '', label), node('b', '', value)); fields.append(field);
    });
    proposal.append(fields, node('div', 'quote', row.proposal.excerpt));
    root.append(section('Untrusted proposal content', proposal));

    const details = node('details');
    details.append(node('summary', '', 'Inspect full trusted context'), node('pre', '', JSON.stringify(row.context, null, 2)));
    root.append(details);
    const alternatives = node('div', 'detail-block');
    alternatives.append(node('h4', '', 'All four strategies'));
    keys.forEach(key => {
      const d = row.decisions[key];
      const line = node('div', 'bar-group-head');
      line.append(node('span', '', report.strategies[key]), pill(d.allow ? 'Allow' : 'Block',
        d.allow === row.expected_allow ? 'pass' : 'fail'));
      alternatives.append(line);
    });
    root.append(alternatives);
  }
  draw();
})();
