/* ===========================================================
   JOBJOB Admin Console
   Vanilla JS, hash-routed. No build step.
   =========================================================== */
(function () {
  'use strict';

  var API = '/api/admin';
  var TOKEN_KEY = 'jobjob_admin_token';
  var token = sessionStorage.getItem(TOKEN_KEY) || '';
  var me = null;
  var state = {}; // per-view scratch (filters, paging)

  /* ---------------- DOM helpers ---------------- */
  function $(id) { return document.getElementById(id); }
  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function on(sel, evt, fn, root) {
    (root || document).querySelectorAll(sel).forEach(function (el) {
      el.addEventListener(evt, fn);
    });
  }

  function icon(name) {
    return '<svg class="ico" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
  }
  // Each load takes a ticket, so a slow reply cannot draw over a newer page.
  var lastTicket = 0;
  function ticket() {
    var mine = ++lastTicket;
    return function () { return mine === lastTicket; };
  }

  /* ---------------- formatting ---------------- */
  function fmtDate(v) {
    if (!v) return '—';
    return new Date(v).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  function fmtDateTime(v) {
    if (!v) return '—';
    return new Date(v).toLocaleString('en-GB', {
      day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit'
    });
  }
  function ago(v) {
    if (!v) return 'never';
    var s = Math.floor((Date.now() - new Date(v).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    if (s < 2592000) return Math.floor(s / 86400) + 'd ago';
    return fmtDate(v);
  }
  function num(n) { return Number(n || 0).toLocaleString('en-GB'); }

  /* ---------------- toasts ---------------- */
  function toast(msg, isError) {
    var el = document.createElement('div');
    el.className = 'toast' + (isError ? ' err' : '');
    el.textContent = msg;
    $('toasts').appendChild(el);
    setTimeout(function () { el.remove(); }, 4200);
  }

  /* ---------------- api ---------------- */
  function api(path, opts) {
    opts = opts || {};
    var headers = opts.headers || {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (opts.body && !(opts.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(opts.body);
    }
    opts.headers = headers;

    return fetch(API + path, opts).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (body) {
        if (res.status === 401) {
          signOut(true);
          throw new Error(body.error || 'Session expired.');
        }
        if (!res.ok) throw new Error(body.error || ('Request failed (' + res.status + ')'));
        return body;
      });
    });
  }

  /* ---------------- auth ---------------- */
  function signOut(expired) {
    token = '';
    me = null;
    sessionStorage.removeItem(TOKEN_KEY);
    $('appView').hidden = true;
    $('loginView').hidden = false;
    closeDrawer();
    $('loginAlert').innerHTML = expired
      ? '<div class="alert info">Your session ended. Please sign in again.</div>'
      : '';
  }

  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = $('loginBtn');
    btn.disabled = true;
    btn.textContent = 'Signing in…';
    $('loginAlert').innerHTML = '';

    fetch(API + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: $('loginEmail').value.trim(), password: $('loginPassword').value })
    })
      .then(function (r) {
        return r.json().then(function (b) {
          if (!r.ok) throw new Error(b.error || 'Sign-in failed');
          return b;
        });
      })
      .then(function (data) {
        token = data.token;
        me = data.user;
        sessionStorage.setItem(TOKEN_KEY, token);
        $('loginPassword').value = '';
        boot();
      })
      .catch(function (err) {
        $('loginAlert').innerHTML = '<div class="alert error">' + esc(err.message) + '</div>';
      })
      .finally(function () {
        btn.disabled = false;
        btn.textContent = 'Sign in';
      });
  });

  $('logoutBtn').addEventListener('click', function () { signOut(false); });

  /* ---------------- drawer ---------------- */
  function openDrawer(title, sub, body, foot) {
    $('drawerTitle').textContent = title;
    $('drawerSub').textContent = sub || '';
    $('drawerBody').innerHTML = body;
    $('drawerFoot').innerHTML = foot || '';
    if (!$('drawer').classList.contains('open')) openedFrom = document.activeElement;
    $('drawer').classList.add('open');
    $('scrim').classList.add('open');
    $('drawerClose').focus();
  }
  var openedFrom = null;
  function closeDrawer() {
    if (openedFrom && $('drawer').contains(document.activeElement)) openedFrom.focus();
    openedFrom = null;
    $('drawer').classList.remove('open');
    $('scrim').classList.remove('open');
  }
  $('drawerClose').addEventListener('click', closeDrawer);
  $('scrim').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !$('ask').open) { closeDrawer(); toggleMenu(false); } });

  /* ---------------- menu on small screens ---------------- */
  function toggleMenu(open) {
    $('sidebar').classList.toggle('open', open);
    $('menuScrim').classList.toggle('open', open);
  }
  $('menuOpen').addEventListener('click', function () { toggleMenu(true); $('menuClose').focus(); });
  $('menuClose').addEventListener('click', function () { toggleMenu(false); $('menuOpen').focus(); });
  $('menuScrim').addEventListener('click', function () { toggleMenu(false); });
  // The menu opens a full list, not one left filtered earlier.
  on('.nav-item', 'click', function () { state = { dash: state.dash }; toggleMenu(false); });

  /* ---------------- questions ---------------- */
  var answer = null;
  /** q: { title, text, yes, danger, input: { label, value } }. fn gets what was typed. */
  function ask(q, fn) {
    $('askTitle').textContent = q.title;
    $('askText').textContent = q.text || '';
    $('askField').hidden = !q.input;
    if (q.input) {
      $('askLabel').textContent = q.input.label;
      $('askInput').value = q.input.value || '';
    }
    $('askYes').textContent = q.yes;
    $('askYes').className = 'btn' + (q.danger ? ' btn-danger' : '');
    answer = fn;
    $('ask').showModal();
    (q.input ? $('askInput') : $('askNo')).focus();
  }
  $('askNo').addEventListener('click', function () { $('ask').close(); });
  $('askForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var fn = answer;
    $('ask').close();
    if (fn) fn($('askInput').value.trim());
  });
  $('ask').addEventListener('close', function () { answer = null; });

  /* ---------------- column names for the phone layout ---------------- */
  new MutationObserver(function () {
    document.querySelectorAll('#view table').forEach(function (table) {
      var heads = Array.prototype.map.call(table.querySelectorAll('thead th'), function (th) { return th.textContent; });
      if (!heads.length || table.closest('.day-table')) return;
      table.classList.add('cards');
      table.classList.toggle('wide', heads.length > 7);
      table.querySelectorAll('tbody tr').forEach(function (tr) {
        if (tr.children.length !== heads.length) return;
        Array.prototype.forEach.call(tr.children, function (td, i) {
          if (i && heads[i]) td.setAttribute('data-label', heads[i]);
        });
      });
    });
  }).observe($('view'), { childList: true, subtree: true });

  /* ---------------- shared UI bits ---------------- */
  function statusBadge(s) {
    return s === 'suspended'
      ? '<span class="badge danger">Suspended</span>'
      : '<span class="badge ok">Active</span>';
  }
  function rolePill(r) {
    return '<span class="role-pill role-' + esc(r) + '">' + esc(r) + '</span>';
  }
  /** j: a job row, or just its status. */
  function jobBadge(j) {
    if ((j.status || j) !== 'active') {
      return j.taken_down ? '<span class="badge danger">Removed</span>' : '<span class="badge off">Closed</span>';
    }
    return j.lifecycle === 'expired' ? '<span class="badge warn">Expired</span>' : '<span class="badge ok">Live</span>';
  }
  function empty(ico, title, body) {
    return '<div class="empty">' + icon(ico) +
      '<div class="empty-title">' + esc(title) + '</div>' +
      '<div class="empty-body">' + esc(body) + '</div></div>';
  }
  function loadingRows(cols, rows) {
    var out = '';
    for (var r = 0; r < (rows || 6); r++) {
      out += '<tr>';
      for (var c = 0; c < cols; c++) {
        out += '<td><div class="skeleton" style="width:' + (45 + Math.random() * 45) + '%"></div></td>';
      }
      out += '</tr>';
    }
    return out;
  }
  function pager(total, limit, offset) {
    var from = total === 0 ? 0 : offset + 1;
    var to = Math.min(offset + limit, total);
    return '<div class="table-foot"><div>Showing <b>' + from + '–' + to + '</b> of ' + num(total) + '</div>' +
      '<div class="right">' +
      '<button class="btn btn-ghost btn-sm" data-page="prev" ' + (offset === 0 ? 'disabled' : '') + '>Previous</button>' +
      '<button class="btn btn-ghost btn-sm" data-page="next" ' + (to >= total ? 'disabled' : '') + '>Next</button>' +
      '</div></div>';
  }
  function wirePager(key, reload) {
    on('[data-page]', 'click', function (e) {
      var dir = e.currentTarget.getAttribute('data-page');
      var s = state[key];
      s.offset = Math.max(0, s.offset + (dir === 'next' ? s.limit : -s.limit));
      reload();
    });
  }
  /** Debounced search box wiring. */
  function wireSearch(key, reload) {
    var box = document.querySelector('[data-role=search]');
    if (!box) return;
    var t;
    box.addEventListener('input', function () {
      clearTimeout(t);
      t = setTimeout(function () {
        state[key].search = box.value.trim();
        state[key].offset = 0;
        reload();
      }, 320);
    });
  }
  function dd(label, value) { return '<dt>' + label + '</dt><dd>' + value + '</dd>'; }
  function kpi(label, value, foot) {
    return '<div class="kpi">' +
      '<div class="kpi-label">' + label + '</div>' +
      '<div class="kpi-value">' + value + '</div>' +
      '<div class="kpi-foot">' + foot + '</div></div>';
  }

  /* ===========================================================
     ROUTER
     =========================================================== */
  var routes = {
    '/dashboard':    { title: 'Dashboard',    sub: 'How JOBJOB is doing today',               render: viewDashboard },
    '/candidates':   { title: 'Candidates',   sub: 'Everyone looking for work',               render: function () { viewUsers('candidate'); } },
    '/employers':    { title: 'Employers',    sub: 'Everyone hiring, and how many jobs they can have live', render: function () { viewUsers('employer'); } },
    '/admins':       { title: 'Admins',       sub: 'Staff with access to this console',       render: function () { viewUsers('admin'); } },
    '/resets':       { title: 'Password resets', sub: 'People who cannot sign in',              render: viewResets },
    '/reports':      { title: 'Reports',      sub: 'Reported people and job listings',        render: viewReports },
    '/jobs':         { title: 'Job listings', sub: 'Every job posted on JOBJOB',               render: viewJobs },
    '/applications': { title: 'Applications', sub: 'Who applied to what',                     render: viewApplications },
    '/sponsorships': { title: 'Sponsorships', sub: 'Paid banners at the top of the app',       render: viewSponsorships },
    '/audit':        { title: 'Audit log',    sub: 'Everything admins have done, newest first', render: viewAudit }
  };

  function currentRoute() {
    var hash = location.hash.replace(/^#/, '') || '/dashboard';
    return routes[hash] ? hash : '/dashboard';
  }

  function router() {
    if (!token) return;
    closeDrawer();
    ticket();
    var path = currentRoute();
    var route = routes[path];

    document.querySelectorAll('.nav-item').forEach(function (a) {
      var here = a.getAttribute('href') === '#' + path;
      a.classList.toggle('active', here);
      if (here) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });

    document.title = route.title + ' · JOBJOB Admin';
    $('view').innerHTML =
      '<div class="page-head"><div>' +
      '<h1 class="page-title">' + esc(route.title) + '</h1>' +
      '<div class="page-sub">' + esc(route.sub) + '</div>' +
      '</div><div class="page-actions" id="pageActions"></div></div>' +
      '<div id="pageBody"></div>';

    route.render();
  }
  window.addEventListener('hashchange', router);

  /* ===========================================================
     DASHBOARD
     =========================================================== */
  var STAGES = [
    ['pending', 'Applied', 'info'], ['reviewed', 'Reviewed', 'warn'], ['shortlisted', 'Shortlisted', 'ok'],
    ['interview', 'Interview', 'ok'], ['hired', 'Hired', 'ok'], ['rejected', 'Not selected', 'off']
  ];
  // Drawn top to bottom in this order. The colours are only checked for these neighbours.
  var SERIES = [
    ['applications', 'Applications', 'var(--c-apps)'],
    ['signups', 'Sign-ups', 'var(--c-signups)'],
    ['jobs', 'Jobs posted', 'var(--c-jobs)']
  ];

  function plural(n, one, many) { return num(n) + ' ' + (Number(n) === 1 ? one : many || one + 's'); }
  function clickRate(clicks, views) {
    return (Number(views) ? (Number(clicks) / Number(views)) * 100 : 0).toFixed(2) + '%';
  }

  function viewDashboard() {
    var page = $('pageBody');
    var dash = state.dash = state.dash || { days: 30, table: false };

    $('pageActions').innerHTML = '<span class="muted" id="updated"></span>' +
      '<button class="btn btn-ghost btn-sm" id="refresh" type="button">' + icon('refresh') + 'Refresh</button>';
    $('refresh').addEventListener('click', load);

    var box = '<div class="kpi"><div class="skeleton" style="width:50%"></div>' +
      '<div class="skeleton" style="width:30%;height:30px;margin-top:14px"></div></div>';
    page.innerHTML = '<div class="kpis">' + box + box + box + box + '</div>';
    load();

    function load() {
      var current = ticket();
      api('/overview?days=' + dash.days).then(function (d) {
        if (!current()) return;
        updateCounts(d.totals);
        $('updated').textContent = 'Updated ' +
          new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        draw(d);
      }).catch(function (err) {
        if (current()) page.innerHTML = '<div class="alert error">' + esc(err.message) + '</div>';
      });
    }

    function draw(d) {
      var t = d.totals;
      page.innerHTML = attention(t) +
        '<div class="kpis">' +
        tile('candidates', 'user', 'Candidates', t.candidates, num(t.cvs) + ' with a CV', t.candidates_7d, t.candidates_prev, 'joined') +
        tile('employers', 'building', 'Employers', t.employers, num(t.employers_hiring) + ' with a live job', t.employers_7d, t.employers_prev, 'joined') +
        tile('jobs', 'briefcase', 'Live jobs', t.active_jobs, num(t.expired_jobs) + ' expired, ' + num(t.closed_jobs) + ' closed', t.jobs_7d, t.jobs_prev, 'posted', 'active') +
        tile('applications', 'file', 'Applications', t.applications, num(d.stages.hired) + ' hired', t.applications_7d, t.applications_prev, 'sent') +
        '</div>' +
        '<div class="split">' + activityPanel(d) + stagesPanel(d.stages, t.applications) + '</div>' +
        '<div class="split loose">' + recentPanel(d.recent) + advertsPanel(t) + '</div>';

      wireLinks(page);
      on('[data-days]', 'click', function (e) {
        dash.days = Number(e.currentTarget.getAttribute('data-days'));
        load();
      }, page);
      if ($('chartTable')) {
        $('chartTable').addEventListener('click', function () {
          dash.table = !dash.table;
          draw(d);
          $('chartTable').focus();
        });
      }
      if ($('plot')) wirePlot(d.series);
      on('[data-recent]', 'click', function (e) {
        var r = d.recent[Number(e.currentTarget.getAttribute('data-recent'))];
        if (r.kind === 'job') openJobById(r.job_id, load);
        else openUser(r.user_id, load);
      }, page);
    }

    function attention(t) {
      var items = [
        [t.open_reports, 'reports', 'flag', plural(t.open_reports, 'report') + ' to check'],
        [t.resets_waiting, 'resets', 'key', plural(t.resets_waiting, 'password reset') + ' waiting'],
        [t.suspended_candidates, 'candidates', 'pause', plural(t.suspended_candidates, 'candidate') + ' suspended', 1],
        [t.suspended_employers, 'employers', 'pause', plural(t.suspended_employers, 'employer') + ' suspended', 1],
        [t.suspended_admins, 'admins', 'pause', plural(t.suspended_admins, 'admin') + ' suspended', 1]
      ].filter(function (i) { return i[0] > 0; });

      return '<section class="attention" aria-label="Needs your attention">' + (items.length
        ? items.map(function (i) {
            return '<a href="#/' + i[1] + '"' + (i[4] ? ' class="quiet" data-status="suspended"' : '') + '>' +
              icon(i[2]) + '<b>' + i[3] + '</b>' + icon('arrow') + '</a>';
          }).join('')
        : '<div class="clear">' + icon('check') + '<div><b>Nothing needs your attention.</b> ' +
          '<span class="muted">No open reports, password resets or suspended accounts.</span></div></div>') + '</section>';
    }

    function tile(route, ico, label, value, foot, now, before, verb, status) {
      return '<a class="kpi" href="#/' + route + '"' + (status ? ' data-status="' + status + '"' : '') + '>' +
        '<div class="kpi-label">' + icon(ico) + label + '</div>' +
        '<div class="kpi-value">' + num(value) + '</div>' +
        '<div class="kpi-foot">' + foot + '</div>' +
        '<div class="kpi-delta' + (now > before ? ' up' : '') + '"><b>' + num(now) + ' ' + verb + ' this week</b>, ' +
        num(before) + ' the week before</div></a>';
    }

    /* ---------- activity chart ---------- */
    function activityPanel(d) {
      var sums = SERIES.map(function (s) {
        return d.series.reduce(function (n, p) { return n + p[s[0]]; }, 0);
      });
      var any = sums.some(Boolean);

      return '<div class="panel"><div class="panel-head"><div class="panel-title">Activity</div>' +
        '<div class="right seg" role="group" aria-label="Period">' + [7, 30, 90].map(function (n) {
          return '<button type="button" data-days="' + n + '" aria-pressed="' + (n === d.days) + '">' + n + ' days</button>';
        }).join('') + '</div></div><div class="panel-body">' +
        '<div class="legend">' + SERIES.map(function (s, i) {
          return '<span><i style="background:' + s[2] + '"></i>' + s[1] + ' <b>' + num(sums[i]) + '</b></span>';
        }).join('') +
        (any ? '<button type="button" class="link" id="chartTable">' + (dash.table ? 'Show as chart' : 'Show as table') + '</button>' : '') +
        '</div>' + (any && dash.table ? dayTable(d.series) : plot(d.series, any)) + '</div></div>';
    }

    function dayLabel(day, long) {
      return new Date(day + 'T12:00:00').toLocaleDateString('en-GB', long
        ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' });
    }
    function dayTotal(p) { return p.signups + p.jobs + p.applications; }

    function dayTable(series) {
      return '<div class="day-table"><table><thead><tr><th>Day</th>' + SERIES.map(function (s) {
        return '<th class="num">' + s[1] + '</th>';
      }).join('') + '</tr></thead><tbody>' + series.slice().reverse().map(function (p) {
        return '<tr><td>' + dayLabel(p.day, true) + '</td>' + SERIES.map(function (s) {
          return '<td class="num">' + num(p[s[0]]) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
    }

    /** A whole-number step that keeps the scale to four or five lines. */
    function stepFor(max) {
      var rough = max / 4, size = Math.pow(10, Math.floor(Math.log10(rough)));
      return Math.max(1, [1, 2, 5, 10].map(function (m) { return m * size; })
        .filter(function (s) { return s >= rough; })[0]);
    }

    function plot(series, any) {
      var max = Math.max.apply(null, series.map(dayTotal).concat(1));
      var step = any ? stepFor(max) : 1;
      var top = any ? Math.max(Math.ceil(max / step) * step, 2) : 4;
      var lines = '';
      for (var v = 0; v <= top; v += step) {
        lines += '<div class="plot-line" style="bottom:' + (v / top) * 100 + '%">' + (any || !v ? '<span>' + num(v) + '</span>' : '') + '</div>';
      }
      var every = Math.ceil(series.length / (window.innerWidth < 600 ? 4 : 7));

      return '<div class="plot" id="plot"' + (any ? ' tabindex="0" role="img" aria-label="Activity for each day. Use the arrow keys to read a day, or Show as table."' : '') + '>' +
        lines + (any ? '<div class="plot-cols">' + series.map(function (p) {
          return '<div class="plot-col">' + SERIES.filter(function (s) { return p[s[0]]; }).map(function (s) {
            return '<i style="height:calc(' + (p[s[0]] / top) * 100 + '% - 2px);background:' + s[2] + '"></i>';
          }).join('') + '</div>';
        }).join('') + '</div><div class="tip" id="tip" role="status" hidden></div>'
          : '<div class="plot-none"><b>No activity in the last ' + series.length + ' days</b>' +
            '<span class="muted">' + (series.length < 90 ? 'Try a longer period.' : 'New sign-ups, jobs and applications will show here.') + '</span></div>') +
        '</div><div class="plot-x">' + series.map(function (p, i) {
          // Counted back from today, so the last day is always named.
          var back = series.length - 1 - i;
          return back % every ? '' : '<span style="left:' + ((i + 0.5) / series.length) * 100 + '%">' + dayLabel(p.day) + '</span>';
        }).join('') + '</div>';
    }

    function wirePlot(series) {
      var el = $('plot'), tip = $('tip'), at = -1;
      if (!tip) return;
      var cols = el.querySelectorAll('.plot-col');

      function show(i) {
        if (i === at) return;
        if (cols[at]) cols[at].classList.remove('on');
        at = i;
        tip.hidden = at < 0;
        if (at < 0) return;
        cols[at].classList.add('on');
        var p = series[at];
        tip.innerHTML = '<b>' + dayLabel(p.day, true) + '</b>' + SERIES.map(function (s) {
          return '<div><i style="background:' + s[2] + '"></i>' + s[1] + '<b>' + num(p[s[0]]) + '</b></div>';
        }).join('');
        var x = cols[at].offsetLeft, w = cols[at].offsetWidth, room = el.clientWidth - tip.offsetWidth;
        tip.style.left = Math.max(0, x + w + 8 <= room ? x + w + 8 : x - tip.offsetWidth - 8) + 'px';
      }
      el.addEventListener('pointermove', function (e) {
        var r = el.getBoundingClientRect();
        show(Math.min(series.length - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * series.length))));
      });
      el.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') show(-1); });
      el.addEventListener('blur', function () { show(-1); });
      el.addEventListener('keydown', function (e) {
        var move = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (!move) return;
        e.preventDefault();
        show(at < 0 ? series.length - 1 : Math.min(series.length - 1, Math.max(0, at + move)));
      });
    }

    /* ---------- the other panels ---------- */
    function stagesPanel(stages, total) {
      var most = Math.max.apply(null, STAGES.map(function (s) { return stages[s[0]] || 0; }).concat(1));
      return '<div class="panel"><div class="panel-head"><div class="panel-title">Hiring progress</div></div><div class="panel-body">' +
        '<p class="muted" style="margin-bottom:10px">' + (Number(total) ? 'Where ' + (Number(total) === 1 ? 'the 1 application is' : 'all ' + num(total) + ' applications are') + ' now' : 'No applications yet') + '</p>' +
        STAGES.map(function (s) {
          var n = stages[s[0]] || 0;
          return '<a class="stage' + (s[0] === 'rejected' ? ' off' : '') + '" href="#/applications" data-status="' + s[0] + '">' +
            '<span>' + s[1] + '</span><span class="stage-track">' +
            (n ? '<i style="width:' + (n / most) * 100 + '%"></i>' : '') + '</span><b>' + num(n) + '</b></a>';
        }).join('') + '</div></div>';
    }

    function recentPanel(rows) {
      var icons = { signup: 'user', job: 'briefcase', application: 'file' };
      return '<div class="panel"><div class="panel-head"><div class="panel-title">Recent activity</div></div>' +
        (rows.length ? '<ul class="feed">' + rows.map(function (r, i) {
          var who = '<b>' + esc(r.role === 'employer' && r.company ? r.company : r.who) + '</b>';
          var text = r.kind === 'signup' ? who + ' joined as ' + (r.role === 'employer' ? 'an employer' : 'a candidate')
            : r.kind === 'job' ? who + ' posted <b>' + esc(r.job_title) + '</b>'
            : who + ' applied for <b>' + esc(r.job_title) + '</b>' + (r.company ? ' at ' + esc(r.company) : '');
          return '<li><button type="button" data-recent="' + i + '"><span class="feed-ico">' +
            icon(r.kind === 'signup' && r.role === 'employer' ? 'building' : icons[r.kind]) + '</span>' +
            '<span class="feed-text">' + text + '</span><time title="' + fmtDateTime(r.at) + '">' + ago(r.at) + '</time></button></li>';
        }).join('') + '</ul>'
          : empty('clock', 'Nothing yet', 'Sign-ups, jobs and applications will appear here.')) + '</div>';
    }

    function advertsPanel(t) {
      return '<div class="panel"><div class="panel-head"><div class="panel-title">Sponsored banners</div>' +
        '<a class="right link" href="#/sponsorships">Manage</a></div><div class="panel-body">' +
        '<div class="stat">Running now<b>' + num(t.live_campaigns) + '</b></div>' +
        '<div class="stat">Times seen<b>' + num(t.impressions) + '</b></div>' +
        '<div class="stat">Times tapped<b>' + num(t.clicks) + '</b></div>' +
        '<div class="stat">Taps per view<b>' + clickRate(t.clicks, t.impressions) + '</b></div></div></div>';
    }
  }

  /** Links that open a list already filtered. */
  function wireLinks(root) {
    on('a[data-status]', 'click', function (e) {
      var route = e.currentTarget.getAttribute('href').slice(2);
      var key = { candidates: 'users_candidate', employers: 'users_employer', admins: 'users_admin' }[route] || route;
      state[key] = { search: '', status: e.currentTarget.getAttribute('data-status'), limit: 25, offset: 0 };
    }, root);
  }

  /* ===========================================================
     FIND A PERSON OR JOB
     =========================================================== */
  (function () {
    var input = $('finderInput'), list = $('finderList'), items = [], at = -1, asked = 0, timer;

    function close() {
      clearTimeout(timer);
      asked++;
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    }
    function open(html) {
      list.innerHTML = html;
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    }
    function mark(i) {
      at = i;
      list.querySelectorAll('[role=option]').forEach(function (el, n) {
        el.setAttribute('aria-selected', String(n === at));
        if (n === at) { input.setAttribute('aria-activedescendant', el.id); el.scrollIntoView({ block: 'nearest' }); }
      });
    }
    function choose(i) {
      var it = items[i];
      if (!it) return;
      close();
      input.value = '';
      input.blur();
      if (it.title) openJobById(it.id, refresh); else openUser(it.id, refresh);
    }
    // The list behind may show the person or job just changed.
    function refresh() { router(); }

    function find() {
      var q = input.value.trim(), mine = ++asked;
      if (q.length < 2) return close();
      api('/search?q=' + encodeURIComponent(q)).then(function (d) {
        if (mine !== asked) return;
        items = d.people.concat(d.jobs);
        if (!items.length) return open('<div class="finder-note">Nothing matches "' + esc(q) + '".</div>');
        var n = 0;
        var row = function (ico, main, sub, end) {
          var i = n++;
          return '<div class="finder-item" role="option" id="find' + i + '" data-find="' + i + '">' + icon(ico) +
            '<div><div class="cell-main">' + esc(main) + '</div><div class="cell-sub">' + esc(sub) + '</div></div>' + end + '</div>';
        };
        open((d.people.length ? '<div class="finder-group">People</div>' : '') + d.people.map(function (u) {
          return row({ employer: 'building', admin: 'shield' }[u.role] || 'user', u.full_name,
            [u.company_name, u.email].filter(Boolean).join(' · '),
            u.status === 'suspended' ? statusBadge(u.status) : rolePill(u.role));
        }).join('') + (d.jobs.length ? '<div class="finder-group">Jobs</div>' : '') + d.jobs.map(function (j) {
          return row('briefcase', j.title, j.company + ' · ' + j.location, '');
        }).join(''));
        mark(0);
      }).catch(function (err) {
        if (mine === asked) open('<div class="finder-note">' + esc(err.message) + '</div>');
      });
    }

    input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(find, 220); });
    input.addEventListener('focus', function () { if (input.value.trim()) find(); });
    input.addEventListener('blur', close);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { input.value = ''; close(); input.blur(); return; }
      if (list.hidden) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        mark(Math.min(items.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1))));
      }
      if (e.key === 'Enter') choose(at);
    });
    // Before blur, or the list would close first.
    list.addEventListener('mousedown', function (e) {
      e.preventDefault();
      var el = e.target.closest('[data-find]');
      if (el) choose(Number(el.getAttribute('data-find')));
    });
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !$('appView').hidden && !$('ask').open) {
        e.preventDefault();
        input.focus();
        input.select();
      }
    });
  })();

  /* ===========================================================
     USERS (candidates / employers / admins)
     =========================================================== */
  function viewUsers(role) {
    var key = 'users_' + role;
    if (!state[key]) state[key] = { search: '', status: '', limit: 25, offset: 0 };
    var s = state[key];

    if (role === 'admin') {
      $('pageActions').innerHTML = '<button class="btn" id="newAdmin">New admin</button>';
      $('newAdmin').addEventListener('click', newAdminForm);
    }

    var cols = role === 'admin' ? 5 : 7;
    var midHead = role === 'employer'
      ? '<th class="num">Jobs posted</th><th class="num">Live jobs allowed</th>'
      : role === 'candidate'
        ? '<th>CV</th><th class="num">Applications</th>'
        : '';

    $('pageBody').innerHTML =
      '<div class="panel">' +
      '<div class="toolbar">' +
      '<input class="search" data-role="search" aria-label="Search" placeholder="Search name, email or company…" value="' + esc(s.search) + '" />' +
      '<select class="filter" id="statusFilter" aria-label="Status">' +
      '<option value="">All statuses</option>' +
      '<option value="active"' + (s.status === 'active' ? ' selected' : '') + '>Active</option>' +
      '<option value="suspended"' + (s.status === 'suspended' ? ' selected' : '') + '>Suspended</option>' +
      '</select></div>' +
      '<table><thead><tr>' +
      '<th>' + (role === 'employer' ? 'Company / contact' : 'Name') + '</th>' +
      '<th>Status</th>' + midHead +
      '<th>Last seen</th><th>Joined</th><th></th>' +
      '</tr></thead><tbody id="rows">' + loadingRows(cols) + '</tbody></table>' +
      '<div id="pagerHost"></div></div>';

    $('statusFilter').addEventListener('change', function (e) {
      s.status = e.target.value;
      s.offset = 0;
      load();
    });
    wireSearch(key, load);
    load();

    function load() {
      var q = '?role=' + role + '&limit=' + s.limit + '&offset=' + s.offset +
        (s.status ? '&status=' + s.status : '') +
        (s.search ? '&search=' + encodeURIComponent(s.search) : '');

      var current = ticket();
      api('/users' + q).then(function (d) {
        if (!current()) return;
        if (!d.rows.length) {
          $('rows').innerHTML = '<tr><td colspan="' + cols + '">' +
            empty('search', 'Nothing found',
              s.search ? 'No accounts match "' + s.search + '".' : 'No ' + role + ' accounts yet.') +
            '</td></tr>';
          $('pagerHost').innerHTML = '';
          return;
        }

        $('rows').innerHTML = d.rows.map(function (u) {
          var mid = role === 'employer'
            ? '<td class="num">' + u.jobs_posted + '</td><td class="num"><b>' + u.job_listing_cap + '</b></td>'
            : role === 'candidate'
              ? '<td>' + (u.has_cv ? '<span class="badge ok">Built</span>' : '<span class="badge off">None</span>') + '</td>' +
                '<td class="num">' + u.applications_sent + '</td>'
              : '';

          return '<tr class="clickable" data-id="' + u.id + '">' +
            '<td><div class="cell-main">' +
            esc(role === 'employer' ? (u.company_name || u.full_name) : u.full_name) + '</div>' +
            '<div class="cell-sub">' + esc(u.email) + '</div></td>' +
            '<td>' + statusBadge(u.status) + '</td>' + mid +
            '<td class="muted">' + ago(u.last_login_at) + '</td>' +
            '<td class="muted">' + fmtDate(u.created_at) + '</td>' +
            '<td class="actions"><button class="btn btn-ghost btn-sm">View</button></td>' +
            '</tr>';
        }).join('');

        $('pagerHost').innerHTML = pager(d.total, d.limit, d.offset);
        wirePager(key, load);
        on('tr.clickable', 'click', function (e) {
          openUser(e.currentTarget.getAttribute('data-id'), load);
        });
      }).catch(function (err) {
        if (!current()) return;
        $('rows').innerHTML = '<tr><td colspan="' + cols + '"><div class="alert error">' + esc(err.message) + '</div></td></tr>';
      });
    }
  }

  function openUser(id, reload) {
    openDrawer('Loading…', '', '<div class="skeleton" style="height:90px"></div>', '');

    api('/users/' + id).then(function (d) {
      var u = d.user;
      var body = '';

      if (u.status === 'suspended') {
        body += '<div class="alert error">Suspended ' + fmtDateTime(u.suspended_at) +
          (u.suspension_reason ? ' — ' + esc(u.suspension_reason) : '') + '</div>';
      }

      body += '<dl class="dl">' +
        dd('Account ID', '<span class="mono">' + esc(u.id) + '</span>') +
        dd('Email', esc(u.email)) +
        dd('Role', rolePill(u.role)) +
        dd('Status', statusBadge(u.status)) +
        (u.company_name ? dd('Company', esc(u.company_name)) : '') +
        dd('Joined', fmtDateTime(u.created_at)) +
        dd('Last sign-in', u.last_login_at ? fmtDateTime(u.last_login_at) : 'Never') +
        '</dl>';

      if (u.role === 'employer') {
        body += '<div class="section-label">Job allowance</div>' +
          '<div style="display:flex;gap:8px;align-items:flex-end">' +
          '<div class="field" style="flex:1;margin:0"><label for="capInput">Live jobs allowed at once</label>' +
          '<input id="capInput" type="number" min="0" max="1000" value="' + u.job_listing_cap + '" /></div>' +
          '<button class="btn" id="saveCap">Save</button></div>' +
          '<div class="muted" style="font-size:11.5px;margin-top:6px">New employers get 2.</div>';

        body += '<div class="section-label">Job listings (' + d.jobs.length + ')</div>';
        body += d.jobs.length ? d.jobs.map(function (j) {
          return '<div class="mini-row">' + jobBadge(j) +
            '<div><div>' + esc(j.title) + '</div><div class="cell-sub">' + esc(j.location) + '</div></div>' +
            '<div class="right">' + j.application_count + ' applicants</div></div>';
        }).join('') : '<div class="muted" style="font-size:12.5px">No jobs posted.</div>';
      }

      if (u.role === 'candidate') {
        body += '<div class="section-label">CV</div>';
        if (d.cv) {
          var skills = Array.isArray(d.cv.skills) ? d.cv.skills : [];
          body += '<dl class="dl">' +
            dd('Location', esc(d.cv.location || '—')) +
            dd('Phone', esc(d.cv.phone || '—')) +
            dd('Updated', fmtDate(d.cv.updated_at)) + '</dl>';
          if (d.cv.summary) {
            body += '<p class="muted" style="margin-top:10px;font-size:12.5px">' + esc(d.cv.summary) + '</p>';
          }
          if (skills.length) {
            body += '<div class="chips" style="margin-top:10px">' +
              skills.map(function (sk) { return '<span class="chip">' + esc(sk) + '</span>'; }).join('') + '</div>';
          }
        } else {
          body += '<div class="muted" style="font-size:12.5px">No CV built yet — this candidate cannot apply.</div>';
        }

        body += '<div class="section-label">Applications (' + d.applications.length + ')</div>';
        body += d.applications.length ? d.applications.map(function (a) {
          return '<div class="mini-row"><div><div>' + esc(a.job_title) + '</div>' +
            '<div class="cell-sub">' + esc(a.company_name || '') + '</div></div>' +
            '<div class="right">' + fmtDate(a.applied_at) + '</div></div>';
        }).join('') : '<div class="muted" style="font-size:12.5px">No applications sent.</div>';
      }

      var isSelf = me && me.id === u.id;
      var foot = isSelf
        ? '<div class="muted" style="font-size:12px">This is your own account.</div>'
        : (u.status === 'active'
            ? '<button class="btn btn-warn" id="suspendBtn">Suspend account</button>'
            : '<button class="btn btn-ghost" id="reinstateBtn">Reinstate</button>') +
          '<button class="btn btn-danger" id="deleteBtn" style="margin-left:auto">Delete permanently</button>';

      openDrawer(u.full_name, u.email, body, foot);

      if ($('saveCap')) {
        $('saveCap').addEventListener('click', function () {
          api('/users/' + u.id, { method: 'PATCH', body: { job_listing_cap: Number($('capInput').value) } })
            .then(function () { toast('Saved'); if (reload) reload(); })
            .catch(function (e) { toast(e.message, true); });
        });
      }

      if ($('suspendBtn')) {
        $('suspendBtn').addEventListener('click', function () {
          ask({
            title: 'Suspend ' + u.full_name + '?',
            text: 'They are signed out' + (u.role === 'employer' ? ' and their jobs are hidden' : '') + ' until you reinstate them.',
            yes: 'Suspend account', input: { label: 'Reason, for the audit log' }
          }, function (reason) {
            api('/users/' + u.id, { method: 'PATCH', body: { status: 'suspended', suspension_reason: reason } })
              .then(function () { toast('Account suspended'); closeDrawer(); if (reload) reload(); })
              .catch(function (e) { toast(e.message, true); });
          });
        });
      }

      if ($('reinstateBtn')) {
        $('reinstateBtn').addEventListener('click', function () {
          api('/users/' + u.id, { method: 'PATCH', body: { status: 'active' } })
            .then(function () { toast('Account reinstated'); closeDrawer(); if (reload) reload(); })
            .catch(function (e) { toast(e.message, true); });
        });
      }

      if ($('deleteBtn')) {
        $('deleteBtn').addEventListener('click', function () {
          ask({
            title: 'Delete ' + u.full_name + '?',
            text: 'Their ' + (u.role === 'employer' ? 'jobs, and every application to them, are' : u.role === 'candidate' ? 'CV and applications are' : 'admin access is') + ' deleted too. This cannot be undone.',
            yes: 'Delete permanently', danger: true
          }, function () {
            api('/users/' + u.id, { method: 'DELETE' })
              .then(function () { toast('Account deleted'); closeDrawer(); if (reload) reload(); })
              .catch(function (e) { toast(e.message, true); });
          });
        });
      }
    }).catch(function (err) {
      openDrawer('Error', '', '<div class="alert error">' + esc(err.message) + '</div>', '');
    });
  }

  function newAdminForm() {
    openDrawer('New admin', 'Full access to this console',
      '<div id="adminAlert"></div>' +
      '<div class="field"><label for="aName">Full name</label><input id="aName" placeholder="Jane Doe" /></div>' +
      '<div class="field"><label for="aEmail">Email</label><input id="aEmail" type="email" placeholder="jane@jobjob.co.uk" /></div>' +
      '<div class="field"><label for="aPass">Password</label><input id="aPass" type="password" placeholder="At least 10 characters" /></div>' +
      '<div class="alert info">Admins can view every account, suspend users, delete jobs and manage sponsorships. Only create one for someone who needs all of that.</div>',
      '<button class="btn" id="createAdmin">Create admin</button>' +
      '<button class="btn btn-ghost" id="cancelAdmin">Cancel</button>');

    $('cancelAdmin').addEventListener('click', closeDrawer);
    $('createAdmin').addEventListener('click', function () {
      api('/admins', {
        method: 'POST',
        body: {
          full_name: $('aName').value.trim(),
          email: $('aEmail').value.trim(),
          password: $('aPass').value
        }
      }).then(function () {
        toast('Admin created');
        closeDrawer();
        router();
      }).catch(function (e) {
        $('adminAlert').innerHTML = '<div class="alert error">' + esc(e.message) + '</div>';
      });
    });
  }

  /* ===========================================================
     JOBS
     =========================================================== */
  function viewJobs() {
    var key = 'jobs';
    if (!state[key]) state[key] = { search: '', status: '', limit: 25, offset: 0 };
    var s = state[key];

    $('pageBody').innerHTML =
      '<div class="panel"><div class="toolbar">' +
      '<input class="search" data-role="search" aria-label="Search" placeholder="Search title, town or company…" value="' + esc(s.search) + '" />' +
      '<select class="filter" id="jobStatus" aria-label="Status">' +
      '<option value="">All jobs</option>' +
      '<option value="active"' + (s.status === 'active' ? ' selected' : '') + '>Live</option>' +
      '<option value="expired"' + (s.status === 'expired' ? ' selected' : '') + '>Expired</option>' +
      '<option value="closed"' + (s.status === 'closed' ? ' selected' : '') + '>Closed or removed</option>' +
      '</select></div>' +
      '<table><thead><tr><th>Job</th><th>Employer</th><th>Status</th>' +
      '<th class="num">Applicants</th><th>Posted</th><th></th></tr></thead>' +
      '<tbody id="rows">' + loadingRows(6) + '</tbody></table><div id="pagerHost"></div></div>';

    $('jobStatus').addEventListener('change', function (e) {
      s.status = e.target.value;
      s.offset = 0;
      load();
    });
    wireSearch(key, load);
    load();

    function load() {
      var q = '?limit=' + s.limit + '&offset=' + s.offset +
        (s.status ? '&status=' + s.status : '') +
        (s.search ? '&search=' + encodeURIComponent(s.search) : '');

      var current = ticket();
      api('/jobs' + q).then(function (d) {
        if (!current()) return;
        if (!d.rows.length) {
          $('rows').innerHTML = '<tr><td colspan="6">' +
            empty('briefcase', 'No jobs', 'Nothing matches that search or filter.') + '</td></tr>';
          $('pagerHost').innerHTML = '';
          return;
        }

        var byId = {};
        d.rows.forEach(function (j) { byId[j.id] = j; });

        $('rows').innerHTML = d.rows.map(function (j) {
          return '<tr class="clickable" data-id="' + j.id + '">' +
            '<td><div class="cell-main">' + esc(j.title) + '</div>' +
            '<div class="cell-sub">' + esc(j.location) +
            (j.category_name ? ' · ' + esc(j.category_name) : '') + '</div></td>' +
            '<td>' + esc(j.company_name || j.employer_name) + '</td>' +
            '<td>' + jobBadge(j) + '</td>' +
            '<td class="num">' + j.application_count + '</td>' +
            '<td class="muted">' + fmtDate(j.created_at) + '</td>' +
            '<td class="actions"><button class="btn btn-ghost btn-sm">View</button></td></tr>';
        }).join('');

        $('pagerHost').innerHTML = pager(d.total, d.limit, d.offset);
        wirePager(key, load);
        on('tr.clickable', 'click', function (e) {
          openJob(byId[e.currentTarget.getAttribute('data-id')], load);
        });
      }).catch(function (err) {
        if (!current()) return;
        $('rows').innerHTML = '<tr><td colspan="6"><div class="alert error">' + esc(err.message) + '</div></td></tr>';
      });
    }
  }

  function openJobById(id, reload) {
    api('/jobs?id=' + id).then(function (d) {
      if (d.rows[0]) openJob(d.rows[0], reload);
      else toast('That job no longer exists.', true);
    }).catch(function (err) { toast(err.message, true); });
  }

  function openJob(j, reload) {
    if (!j) return;

    var body = '<dl class="dl">' +
      dd('Job ID', '<span class="mono">' + esc(j.id) + '</span>') +
      dd('Status', jobBadge(j)) +
      dd('Employer', esc(j.company_name || j.employer_name)) +
      dd('Employer email', esc(j.employer_email)) +
      dd('Location', esc(j.location)) +
      dd('Salary', esc(j.salary_range || 'Not stated')) +
      dd('Category', esc(j.category_name || 'Uncategorised')) +
      dd('Applicants', String(j.application_count)) +
      dd('Posted', fmtDateTime(j.created_at)) +
      '</dl>' +
      '<div class="section-label">Description</div>' +
      '<p style="font-size:13px;line-height:1.65;white-space:pre-wrap">' + esc(j.description) + '</p>' +
      '<div class="section-label">Applicant contact</div>' +
      '<dl class="dl">' + dd('Email', esc(j.contact_email)) +
      dd('Phone', esc(j.contact_phone || '—')) + '</dl>';

    var foot = (j.status === 'active'
      ? '<button class="btn btn-warn" id="closeJob">Remove job</button>'
      : '<button class="btn btn-ghost" id="reopenJob">Put back</button>') +
      '<button class="btn btn-danger" id="delJob" style="margin-left:auto">Delete permanently</button>';

    openDrawer(j.title, j.company_name || j.employer_name, body, foot);

    if ($('closeJob')) {
      $('closeJob').addEventListener('click', function () {
        ask({ title: 'Remove "' + j.title + '"?', text: 'Nobody will see it in the app, and the employer cannot re-open it. You can put it back here.', yes: 'Remove job' }, function () {
          api('/jobs/' + j.id + '/status', { method: 'PATCH', body: { status: 'closed' } })
            .then(function () { toast('Job removed'); closeDrawer(); reload(); })
            .catch(function (e) { toast(e.message, true); });
        });
      });
    }
    if ($('reopenJob')) {
      $('reopenJob').addEventListener('click', function () {
        api('/jobs/' + j.id + '/status', { method: 'PATCH', body: { status: 'active' } })
          .then(function () { toast('Job put back'); closeDrawer(); reload(); })
          .catch(function (e) { toast(e.message, true); });
      });
    }
    $('delJob').addEventListener('click', function () {
      ask({ title: 'Delete "' + j.title + '"?', text: (j.application_count ? 'Its ' + plural(j.application_count, 'application') + ' and their messages are deleted too. ' : '') + 'This cannot be undone.', yes: 'Delete permanently', danger: true }, function () {
        api('/jobs/' + j.id, { method: 'DELETE' })
          .then(function () { toast('Job deleted'); closeDrawer(); reload(); })
          .catch(function (e) { toast(e.message, true); });
      });
    });
  }

  /* ===========================================================
     APPLICATIONS
     =========================================================== */
  function stageBadge(status) {
    var st = STAGES.filter(function (x) { return x[0] === status; })[0] || [status, status, 'off'];
    return '<span class="badge ' + st[2] + '">' + esc(st[1]) + '</span>';
  }

  function viewApplications() {
    var key = 'applications';
    if (!state[key]) state[key] = { search: '', status: '', limit: 25, offset: 0 };
    var s = state[key];

    $('pageBody').innerHTML =
      '<div class="panel"><div class="toolbar">' +
      '<input class="search" data-role="search" aria-label="Search" placeholder="Search candidate, job or company…" value="' + esc(s.search) + '" />' +
      '<select class="filter" id="stageFilter" aria-label="Stage"><option value="">All stages</option>' + STAGES.map(function (st) {
        return '<option value="' + st[0] + '"' + (s.status === st[0] ? ' selected' : '') + '>' + st[1] + '</option>';
      }).join('') + '</select>' +
      '</div><table><thead><tr><th>Candidate</th><th>Applied for</th><th>Employer</th>' +
      '<th>Stage</th><th>When</th></tr></thead>' +
      '<tbody id="rows">' + loadingRows(5) + '</tbody></table><div id="pagerHost"></div></div>';

    $('stageFilter').addEventListener('change', function (e) {
      s.status = e.target.value;
      s.offset = 0;
      load();
    });
    wireSearch(key, load);
    load();

    function load() {
      var q = '?limit=' + s.limit + '&offset=' + s.offset +
        (s.status ? '&status=' + s.status : '') +
        (s.search ? '&search=' + encodeURIComponent(s.search) : '');

      var current = ticket();
      api('/applications' + q).then(function (d) {
        if (!current()) return;
        if (!d.rows.length) {
          $('rows').innerHTML = '<tr><td colspan="5">' +
            empty('file', 'No applications', 'Nothing matches that search or filter.') + '</td></tr>';
          $('pagerHost').innerHTML = '';
          return;
        }
        $('rows').innerHTML = d.rows.map(function (a) {
          return '<tr>' +
            '<td><div class="cell-main">' + esc(a.candidate_name) + '</div>' +
            '<div class="cell-sub">' + esc(a.candidate_email) + '</div></td>' +
            '<td>' + esc(a.job_title) + '</td>' +
            '<td>' + esc(a.company_name || '—') + '</td>' +
            '<td>' + stageBadge(a.status) + '</td>' +
            '<td class="muted">' + fmtDateTime(a.applied_at) + '</td></tr>';
        }).join('');
        $('pagerHost').innerHTML = pager(d.total, d.limit, d.offset);
        wirePager(key, load);
      }).catch(function (err) {
        if (!current()) return;
        $('rows').innerHTML = '<tr><td colspan="5"><div class="alert error">' + esc(err.message) + '</div></td></tr>';
      });
    }
  }

  /* ===========================================================
     SPONSORSHIPS
     =========================================================== */
  var AUDIENCE = { both: 'Everyone', candidate: 'Candidates', employer: 'Employers' };

  function viewSponsorships() {
    $('pageActions').innerHTML = '<button class="btn" id="newCampaign">New banner</button>';
    $('newCampaign').addEventListener('click', campaignForm);

    $('pageBody').innerHTML =
      '<div id="adKpis" class="kpis"></div>' +
      '<div class="panel"><div class="panel-head"><div class="panel-title">All banners</div></div>' +
      '<table><thead><tr><th>Banner</th><th>Sponsor</th><th>Audience</th><th>Dates</th>' +
      '<th class="num">Times seen</th><th class="num">Times tapped</th><th class="num">Taps per view</th>' +
      '<th>State</th><th></th></tr></thead>' +
      '<tbody id="rows">' + loadingRows(9, 4) + '</tbody></table></div>';

    load();

    function load() {
      var current = ticket();
      api('/sponsorships').then(function (list) {
        if (!current()) return;
        var imp = 0, clk = 0, live = 0;
        list.forEach(function (c) {
          imp += Number(c.impressions);
          clk += Number(c.clicks);
          if (c.is_live) live++;
        });

        $('adKpis').innerHTML =
          kpi('Running now', num(live), num(list.length) + ' in total') +
          kpi('Times seen', num(imp), 'all time') +
          kpi('Times tapped', num(clk), 'all time') +
          kpi('Taps per view', clickRate(clk, imp), 'across all banners');

        if (!list.length) {
          $('rows').innerHTML = '<tr><td colspan="9">' +
            empty('star', 'No banners yet',
              'Add a sponsor\'s banner and it shows at the top of the app.') + '</td></tr>';
          return;
        }

        $('rows').innerHTML = list.map(function (c) {
          return '<tr>' +
            '<td><img class="thumb" src="' + esc(c.banner_image_url) + '" alt="" /></td>' +
            '<td><div class="cell-main">' + esc(c.sponsor_name) + '</div>' +
            '<div class="cell-sub">' + esc(c.title) + '</div></td>' +
            '<td><span class="badge info">' + AUDIENCE[c.target_audience] + '</span></td>' +
            '<td class="muted">' + fmtDate(c.start_date) + ' → ' + fmtDate(c.end_date) + '</td>' +
            '<td class="num">' + num(c.impressions) + '</td>' +
            '<td class="num">' + num(c.clicks) + '</td>' +
            '<td class="num">' + c.ctr_percent + '%</td>' +
            '<td>' + (c.is_live ? '<span class="badge ok">Live</span>'
              : c.is_active && new Date(c.end_date) < new Date() ? '<span class="badge off">Ended</span>'
              : c.is_active ? '<span class="badge warn">Scheduled</span>'
              : '<span class="badge off">Paused</span>') + '</td>' +
            '<td class="actions">' +
            '<button class="btn btn-ghost btn-sm" data-toggle="' + c.id + '" data-next="' + (!c.is_active) + '">' +
            (c.is_active ? 'Pause' : 'Resume') + '</button> ' +
            '<button class="btn btn-ghost btn-sm" data-del="' + c.id + '">Delete</button></td></tr>';
        }).join('');

        on('[data-toggle]', 'click', function (e) {
          var el = e.currentTarget;
          api('/sponsorships/' + el.getAttribute('data-toggle'), {
            method: 'PATCH',
            body: { is_active: el.getAttribute('data-next') === 'true' }
          }).then(function () { toast('Banner updated'); load(); })
            .catch(function (err) { toast(err.message, true); });
        });

        on('[data-del]', 'click', function (e) {
          var id = e.currentTarget.getAttribute('data-del');
          ask({ title: 'Delete this banner?', text: 'Its picture and its numbers are deleted too. This cannot be undone.', yes: 'Delete permanently', danger: true }, function () {
            api('/sponsorships/' + id, { method: 'DELETE' })
              .then(function () { toast('Banner deleted'); load(); })
              .catch(function (err) { toast(err.message, true); });
          });
        });
      }).catch(function (err) {
        if (!current()) return;
        $('rows').innerHTML = '<tr><td colspan="9"><div class="alert error">' + esc(err.message) + '</div></td></tr>';
      });
    }

    function campaignForm() {
      openDrawer('New banner', 'Shown at the top of the app',
        '<div id="campAlert"></div>' +
        '<div class="grid-2">' +
        '<div class="field"><label for="cSponsor">Sponsor name</label><input id="cSponsor" placeholder="Acme Recruitment" /></div>' +
        '<div class="field"><label for="cTitle">Headline</label><input id="cTitle" placeholder="Upskill free this winter" /></div>' +
        '</div>' +
        '<div class="field"><label for="cUrl">Web address it opens</label><input id="cUrl" type="url" placeholder="https://sponsor.example.com" /></div>' +
        '<div class="grid-2">' +
        '<div class="field"><label for="cAudience">Audience</label><select id="cAudience">' +
        '<option value="both">Everyone</option><option value="candidate">Candidates only</option>' +
        '<option value="employer">Employers only</option></select></div>' +
        '<div class="field"><label for="cBanner">Picture</label>' +
        '<input id="cBanner" type="file" accept="image/png,image/jpeg,image/webp" /></div>' +
        '</div>' +
        '<div class="grid-2">' +
        '<div class="field"><label for="cStart">Starts</label><input id="cStart" type="datetime-local" /></div>' +
        '<div class="field"><label for="cEnd">Ends</label><input id="cEnd" type="datetime-local" /></div>' +
        '</div>' +
        '<div class="alert info">PNG, JPEG or WebP, up to 4&nbsp;MB. A wide picture, about 1200 × 400, looks best.</div>',
        '<button class="btn" id="saveCampaign">Publish banner</button>' +
        '<button class="btn btn-ghost" id="cancelCampaign">Cancel</button>');

      $('cancelCampaign').addEventListener('click', closeDrawer);
      $('saveCampaign').addEventListener('click', function () {
        var file = $('cBanner').files[0];
        function fail(m) { $('campAlert').innerHTML = '<div class="alert error">' + esc(m) + '</div>'; }

        if (!file) return fail('Choose a banner image.');
        if (!$('cSponsor').value.trim() || !$('cTitle').value.trim()) return fail('Sponsor name and headline are required.');
        if (!$('cUrl').value.trim()) return fail('Enter the web address it opens.');
        if (!$('cStart').value || !$('cEnd').value) return fail('Set both start and end dates.');

        var fd = new FormData();
        fd.append('banner', file);
        fd.append('sponsor_name', $('cSponsor').value.trim());
        fd.append('title', $('cTitle').value.trim());
        fd.append('target_url', $('cUrl').value.trim());
        fd.append('target_audience', $('cAudience').value);
        fd.append('start_date', new Date($('cStart').value).toISOString());
        fd.append('end_date', new Date($('cEnd').value).toISOString());

        var btn = $('saveCampaign');
        btn.disabled = true;
        btn.textContent = 'Uploading…';

        api('/sponsorships', { method: 'POST', body: fd })
          .then(function () { toast('Banner published'); closeDrawer(); load(); })
          .catch(function (e) { fail(e.message); })
          .finally(function () { btn.disabled = false; btn.textContent = 'Publish banner'; });
      });
    }
  }

  /* ===========================================================
     AUDIT LOG
     =========================================================== */
  var ACTIONS = {
    'admin.login': ['Signed in', 'off'],
    'admin.create': ['Created an admin', 'info'],
    'user.suspend': ['Suspended an account', 'warn'],
    'user.reinstate': ['Reinstated an account', 'ok'],
    'user.cap_change': ['Changed job allowance', 'info'],
    'user.delete': ['Deleted an account', 'danger'],
    'job.force_close': ['Removed a job', 'warn'],
    'job.reopen': ['Put a job back', 'ok'],
    'job.delete': ['Deleted a job', 'danger'],
    'report.close': ['Closed a report', 'info'],
    'password.issue_code': ['Created a reset code', 'info'],
    'password.dismiss': ['Dismissed a reset', 'off'],
    'sponsorship.create': ['Added a banner', 'info'],
    'sponsorship.resume': ['Resumed a banner', 'ok'],
    'sponsorship.pause': ['Paused a banner', 'warn'],
    'sponsorship.delete': ['Deleted a banner', 'danger']
  };

  function viewAudit() {
    var key = 'audit';
    if (!state[key]) state[key] = { limit: 50, offset: 0 };
    var s = state[key];

    $('pageBody').innerHTML =
      '<div class="panel"><table><thead><tr><th>When</th><th>Admin</th><th>Action</th>' +
      '<th>Who or what</th><th>Detail</th></tr></thead>' +
      '<tbody id="rows">' + loadingRows(5, 8) + '</tbody></table><div id="pagerHost"></div></div>';

    load();

    function load() {
      var current = ticket();
      api('/audit?limit=' + s.limit + '&offset=' + s.offset).then(function (d) {
        if (!current()) return;
        if (!d.rows.length) {
          $('rows').innerHTML = '<tr><td colspan="5">' +
            empty('clock', 'Nothing logged yet', 'Admin actions will be recorded here.') + '</td></tr>';
          $('pagerHost').innerHTML = '';
          return;
        }
        $('rows').innerHTML = d.rows.map(function (a) {
          return '<tr><td class="muted" style="white-space:nowrap">' + fmtDateTime(a.created_at) + '</td>' +
            '<td>' + esc(a.admin_email) + '</td>' +
            '<td><span class="badge ' + (ACTIONS[a.action] || ['', 'off'])[1] + '">' + esc((ACTIONS[a.action] || [a.action])[0]) + '</span></td>' +
            '<td>' + esc(a.target_label || '—') + '</td>' +
            '<td class="muted">' + esc(a.detail || '') + '</td></tr>';
        }).join('');
        $('pagerHost').innerHTML = pager(d.total, d.limit, d.offset);
        wirePager(key, load);
      }).catch(function (err) {
        if (!current()) return;
        $('rows').innerHTML = '<tr><td colspan="5"><div class="alert error">' + esc(err.message) + '</div></td></tr>';
      });
    }
  }

  /* ===========================================================
     PASSWORD RESETS
     =========================================================== */
  function countResets(rows) {
    var waiting = rows.filter(function (r) { return r.state === 'waiting'; }).length;
    $('cntResets').textContent = waiting ? num(waiting) : '';
  }

  function viewResets() {
    var badge = {
      waiting: '<span class="badge warn">Needs a code</span>',
      sent: '<span class="badge ok">Code issued</span>',
      expired: '<span class="badge off">Code expired</span>'
    };
    $('pageBody').innerHTML = '<div class="alert info">Send a code only to the email address shown here. ' +
      'If someone asks for it by phone or from another address, do not give it to them.</div>' +
      '<div class="panel"><table><thead><tr><th>Person</th><th>Role</th><th>Requested</th><th>Status</th><th></th></tr></thead>' +
      '<tbody id="rows">' + loadingRows(5, 4) + '</tbody></table></div>';

    var rowsEl = $('rows');
    api('/password-resets').then(function (rows) {
      countResets(rows);
      if (!rows.length) {
        rowsEl.innerHTML = '<tr><td colspan="5">' +
          empty('key', 'No requests', 'When someone taps "Forgot password?" in the app, they appear here.') + '</td></tr>';
        return;
      }
      rowsEl.innerHTML = rows.map(function (r) {
        return '<tr><td><div class="cell-main">' + esc(r.full_name) + '</div><div class="cell-sub">' + esc(r.email) + '</div></td>' +
          '<td>' + rolePill(r.role) + '</td>' +
          '<td class="muted">' + ago(r.requested_at) + '</td>' +
          '<td>' + badge[r.state] + '</td>' +
          '<td class="num" style="white-space:nowrap">' +
          '<button class="btn btn-sm" data-issue="' + esc(r.id) + '">' + (r.state === 'waiting' ? 'Create code' : 'New code') + '</button> ' +
          '<button class="btn btn-ghost btn-sm" data-dismiss="' + esc(r.id) + '">Dismiss</button></td></tr>';
      }).join('');

      on('[data-issue]', 'click', function (e) {
        var btn = e.currentTarget;
        btn.disabled = true;
        api('/password-resets/' + btn.getAttribute('data-issue') + '/code', { method: 'POST' }).then(function (d) {
          var text = 'Hello ' + d.full_name + ',\n\nYour JOBJOB password reset code is ' + d.code +
            '\n\nIn the app, tap "Forgot password?", then "I have a code". It works once and lasts ' + d.hours +
            ' hours.\n\nIf you did not ask for this, ignore this email.\n\nJOBJOB';
          openDrawer('Reset code', d.full_name,
            '<p>Send this to <b>' + esc(d.email) + '</b>. It works once and lasts ' + num(d.hours) + ' hours.</p>' +
            '<p class="code" id="resetCode">' + esc(d.code) + '</p>' +
            '<p class="muted">It cannot be shown again after you close this panel.</p>',
            '<a class="btn" href="mailto:' + encodeURIComponent(d.email) + '?subject=' +
            encodeURIComponent('Your JOBJOB password reset code') + '&body=' + encodeURIComponent(text) + '">Write the email</a>');
          if (currentRoute() === '/resets') viewResets();
        }).catch(function (err) { btn.disabled = false; toast(err.message, true); });
      });
      on('[data-dismiss]', 'click', function (e) {
        var id = e.currentTarget.getAttribute('data-dismiss');
        ask({ title: 'Dismiss this request?', text: 'Any code already sent will stop working.', yes: 'Dismiss' }, function () {
          api('/password-resets/' + id, { method: 'DELETE' })
            .then(viewResets)
            .catch(function (err) { toast(err.message, true); });
        });
      });
    }).catch(function (err) {
      rowsEl.innerHTML = '<tr><td colspan="5"><div class="alert error">' + esc(err.message) + '</div></td></tr>';
    });
  }

  /* ===========================================================
     REPORTS
     =========================================================== */
  var REASONS = {
    scam: 'Scam or asking for money',
    abuse: 'Abusive or offensive',
    spam: 'Spam',
    fake: 'Fake or misleading',
    other: 'Something else'
  };

  function countReports(rows) {
    var open = rows.filter(function (r) { return !r.closed_at; }).length;
    $('cntReports').textContent = open ? num(open) : '';
  }

  function outcomeBadge(r) {
    if (!r.closed_at) return '<span class="badge warn">Open</span>';
    return r.outcome === 'action'
      ? '<span class="badge ok">Action taken</span>'
      : '<span class="badge off">No action</span>';
  }

  function viewReports() {
    $('pageBody').innerHTML =
      '<div class="panel"><table><thead><tr><th>Reported</th><th>Role</th><th>Reason</th><th>Reported by</th><th>When</th><th>Status</th><th></th></tr></thead>' +
      '<tbody id="rows">' + loadingRows(7, 4) + '</tbody></table></div>';

    var rowsEl = $('rows');
    api('/reports').then(function (rows) {
      countReports(rows);
      if (!rows.length) {
        rowsEl.innerHTML = '<tr><td colspan="7">' +
          empty('flag', 'No reports', 'When someone reports a person or a job in the app, it appears here.') + '</td></tr>';
        return;
      }
      rowsEl.innerHTML = rows.map(function (r) {
        var sub = [r.about_job ? 'Job: ' + r.job_title : r.reported_company, r.times_reported > 1 ? 'Reported ' + num(r.times_reported) + ' times' : '',
          r.reported_status === 'suspended' ? 'Suspended' : ''].filter(Boolean).join(' · ');
        return '<tr><td><div class="cell-main">' + esc(r.reported_name) + '</div><div class="cell-sub">' + esc(sub) + '</div></td>' +
          '<td>' + rolePill(r.reported_role) + '</td>' +
          '<td>' + esc(REASONS[r.reason] || r.reason) + '</td>' +
          '<td>' + esc(r.reporter_name) + '</td>' +
          '<td class="muted">' + ago(r.created_at) + '</td>' +
          '<td>' + outcomeBadge(r) + '</td>' +
          '<td class="num"><button class="btn btn-sm" data-report="' + esc(r.id) + '">Review</button></td></tr>';
      }).join('');

      on('[data-report]', 'click', function (e) {
        api('/reports/' + e.currentTarget.getAttribute('data-report')).then(openReport)
          .catch(function (err) { toast(err.message, true); });
      });
    }).catch(function (err) {
      rowsEl.innerHTML = '<tr><td colspan="7"><div class="alert error">' + esc(err.message) + '</div></td></tr>';
    });
  }

  function openReport(r) {
    var suspended = r.reported_status === 'suspended';
    var names = { reporter: r.reporter_name, reported: r.reported_name };
    var body =
      '<dl class="dl">' +
      dd('Status', outcomeBadge(r)) +
      dd('Reason', esc(REASONS[r.reason] || r.reason)) +
      dd('Reported', esc(r.reported_name) + '<br><span class="muted">' + esc(r.reported_email) + '</span>' +
        (suspended ? ' <span class="badge danger">Suspended</span>' : '')) +
      dd('Reported by', esc(r.reporter_name) + '<br><span class="muted">' + esc(r.reporter_email) + '</span>') +
      dd('Job listing', esc(r.job_title || '—') + (r.job_status ? ' ' + jobBadge(r.job_status) : ' <span class="muted">Deleted</span>')) +
      dd('When', fmtDateTime(r.created_at)) +
      '</dl>' +
      (r.note ? '<div class="section-label">What they said</div><p style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(r.note) + '</p>' : '') +
      (r.job ? '<div class="section-label">The job when it was reported</div>' +
        '<p class="muted">' + esc([r.job.location, r.job.salary_range].filter(Boolean).join(' · ')) + '</p>' +
        '<p style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(r.job.description) + '</p>' : '') +
      '<div class="section-label">Messages when it was reported</div>' +
      (r.messages.length ? r.messages.map(function (m) {
        return '<div class="mini-row"><div style="min-width:0"><div class="cell-sub">' + esc(names[m.from]) +
          (m.kind === 'text' ? '' : ' (automatic update)') + ' · ' + fmtDateTime(m.created_at) + '</div>' +
          '<div style="white-space:pre-wrap;overflow-wrap:anywhere">' + esc(m.body) + '</div></div></div>';
      }).join('') : '<p class="muted">There were no messages.</p>');

    var foot = r.closed_at ? '' :
      (suspended ? '' : '<button class="btn btn-warn" id="reportSuspend">Suspend account</button>') +
      (r.job_status === 'active' ? '<button class="btn btn-warn" id="reportTakeDown">Remove job</button>' : '') +
      '<button class="btn" id="reportAction">Close: action taken</button>' +
      '<button class="btn btn-ghost" id="reportNone">Close: no action</button>';
    openDrawer('Report', r.reported_name, body, foot);
    if (r.closed_at) return;

    function close(outcome, message) {
      return api('/reports/' + r.id, { method: 'PATCH', body: { outcome: outcome } }).then(function () {
        toast(message);
        closeDrawer();
        if (currentRoute() === '/reports') viewReports();
      });
    }
    function failed(err) { toast(err.message, true); }

    if ($('reportSuspend')) {
      $('reportSuspend').addEventListener('click', function () {
        ask({
          title: 'Suspend ' + r.reported_name + '?',
          text: 'They are signed out' + (r.reported_role === 'employer' ? ' and their jobs are hidden' : '') + ' until you reinstate them. This report is closed.',
          yes: 'Suspend account', input: { label: 'Reason, for the audit log', value: REASONS[r.reason] }
        }, function (reason) {
          api('/users/' + r.reported_id, { method: 'PATCH', body: { status: 'suspended', suspension_reason: reason } })
            .then(function () { return close('action', 'Account suspended and report closed'); })
            .catch(failed);
        });
      });
    }
    if ($('reportTakeDown')) {
      $('reportTakeDown').addEventListener('click', function () {
        ask({ title: 'Remove "' + r.job_title + '"?', text: 'Nobody will see it in the app, and the employer cannot re-open it. You can put it back under Job listings. This report is closed.', yes: 'Remove job' }, function () {
          api('/jobs/' + r.job_id + '/status', { method: 'PATCH', body: { status: 'closed' } })
            .then(function () { return close('action', 'Job removed and report closed'); })
            .catch(failed);
        });
      });
    }
    $('reportAction').addEventListener('click', function () { close('action', 'Report closed').catch(failed); });
    $('reportNone').addEventListener('click', function () { close('no_action', 'Report closed').catch(failed); });
  }

  /* ===========================================================
     BOOT
     =========================================================== */
  function updateCounts(t) {
    $('cntCandidates').textContent = num(t.candidates);
    $('cntEmployers').textContent = num(t.employers);
    $('cntAdmins').textContent = num(t.admins);
    $('cntJobs').textContent = num(t.active_jobs);
    $('cntApps').textContent = num(t.applications);
    $('cntAds').textContent = num(t.live_campaigns);
    $('cntResets').textContent = t.resets_waiting ? num(t.resets_waiting) : '';
    $('cntReports').textContent = t.open_reports ? num(t.open_reports) : '';
  }

  function boot() {
    $('loginView').hidden = true;
    $('appView').hidden = false;

    $('meName').textContent = me.full_name;
    $('meEmail').textContent = me.email;
    $('meInitial').textContent = (me.full_name || '?').trim().charAt(0).toUpperCase();
    $('envLabel').textContent = location.host;

    if (!location.hash) location.hash = '#/dashboard';
    router();

    // The dashboard fills in the menu counts itself.
    if (currentRoute() !== '/dashboard') {
      api('/overview').then(function (d) { updateCounts(d.totals); }).catch(function () {});
    }
  }

  // Restore an existing session on refresh.
  if (token) {
    api('/auth/me')
      .then(function (d) { me = d.user; boot(); })
      .catch(function () { signOut(false); });
  }
})();
