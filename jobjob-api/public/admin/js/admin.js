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
    $('drawer').classList.add('open');
    $('scrim').classList.add('open');
  }
  function closeDrawer() {
    $('drawer').classList.remove('open');
    $('scrim').classList.remove('open');
  }
  $('drawerClose').addEventListener('click', closeDrawer);
  $('scrim').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });

  /* ---------------- shared UI bits ---------------- */
  function statusBadge(s) {
    return s === 'suspended'
      ? '<span class="badge danger">Suspended</span>'
      : '<span class="badge ok">Active</span>';
  }
  function rolePill(r) {
    return '<span class="role-pill role-' + esc(r) + '">' + esc(r) + '</span>';
  }
  function jobBadge(s) {
    return s === 'active'
      ? '<span class="badge ok">Active</span>'
      : '<span class="badge off">Closed</span>';
  }
  function empty(icon, title, body) {
    return '<div class="empty"><div class="empty-ico">' + icon + '</div>' +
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
  function confirmThen(message, fn) {
    if (window.confirm(message)) fn();
  }
  function dd(label, value) { return '<dt>' + label + '</dt><dd>' + value + '</dd>'; }
  function kpi(label, value, foot, accent, up) {
    return '<div class="kpi' + (accent ? ' accent' : '') + '">' +
      '<div class="kpi-label">' + label + '</div>' +
      '<div class="kpi-value">' + value + '</div>' +
      '<div class="kpi-foot' + (up ? ' up' : '') + '">' + foot + '</div></div>';
  }

  /* ===========================================================
     ROUTER
     =========================================================== */
  var routes = {
    '/dashboard':    { title: 'Dashboard',    sub: 'Platform health at a glance',             render: viewDashboard },
    '/candidates':   { title: 'Candidates',   sub: 'Everyone looking for work',               render: function () { viewUsers('candidate'); } },
    '/employers':    { title: 'Employers',    sub: 'Everyone hiring, and their listing caps', render: function () { viewUsers('employer'); } },
    '/admins':       { title: 'Admins',       sub: 'Staff with access to this console',       render: function () { viewUsers('admin'); } },
    '/resets':       { title: 'Password resets', sub: 'People who cannot sign in',              render: viewResets },
    '/reports':      { title: 'Reports',      sub: 'Reported people and job listings',        render: viewReports },
    '/jobs':         { title: 'Job listings', sub: 'Moderate everything posted',              render: viewJobs },
    '/applications': { title: 'Applications', sub: 'Who applied to what',                     render: viewApplications },
    '/sponsorships': { title: 'Sponsorships', sub: 'Paid banner campaigns and performance',   render: viewSponsorships },
    '/audit':        { title: 'Audit log',    sub: 'Every admin action, newest first',        render: viewAudit }
  };

  function currentRoute() {
    var hash = location.hash.replace(/^#/, '') || '/dashboard';
    return routes[hash] ? hash : '/dashboard';
  }

  function router() {
    if (!token) return;
    var path = currentRoute();
    var route = routes[path];

    document.querySelectorAll('.nav-item').forEach(function (a) {
      a.classList.toggle('active', a.getAttribute('href') === '#' + path);
    });

    $('crumb').innerHTML = 'JOBJOB <span class="muted">/</span> <b>' + esc(route.title) + '</b>';
    $('view').innerHTML =
      '<div class="page-head"><div>' +
      '<div class="page-title">' + esc(route.title) + '</div>' +
      '<div class="page-sub">' + esc(route.sub) + '</div>' +
      '</div><div class="page-actions" id="pageActions"></div></div>' +
      '<div id="pageBody"></div>';

    route.render();
  }
  window.addEventListener('hashchange', router);

  /* ===========================================================
     DASHBOARD
     =========================================================== */
  function viewDashboard() {
    // Held on to, so a slow reply cannot overwrite a page opened since.
    var page = $('pageBody');
    var ph = '<div class="kpi"><div class="skeleton" style="width:50%"></div>' +
      '<div class="skeleton" style="width:35%;height:24px;margin-top:10px"></div></div>';
    page.innerHTML = '<div class="kpis">' + ph + ph + ph + ph + ph + ph + '</div>';

    api('/overview').then(function (d) {
      var t = d.totals;
      updateCounts(t);

      var ctr = Number(t.impressions) > 0
        ? ((Number(t.clicks) / Number(t.impressions)) * 100).toFixed(2)
        : '0.00';

      var html = '<div class="kpis">' +
        kpi('Candidates', num(t.candidates), num(t.cvs) + ' CVs built') +
        kpi('Employers', num(t.employers), num(t.active_jobs) + ' roles live') +
        kpi('Applications', num(t.applications), '+' + num(t.applications_7d) + ' this week', false, t.applications_7d > 0) +
        kpi('New signups', '+' + num(t.signups_7d), 'last 7 days', false, t.signups_7d > 0) +
        kpi('Live campaigns', num(t.live_campaigns), num(t.impressions) + ' impressions', true) +
        kpi('Banner CTR', ctr + '%', num(t.clicks) + ' clicks', true) +
        '</div>';

      // 14-day activity chart (pure CSS bars)
      var max = 1;
      d.series.forEach(function (p) { max = Math.max(max, p.signups, p.jobs, p.applications); });
      var h = function (v) { return Math.round((v / max) * 112); };

      html += '<div class="panel"><div class="panel-head">' +
        '<div class="panel-title">Activity — last 14 days</div>' +
        '<div class="right legend">' +
        '<span><i style="background:var(--accent)"></i>Signups</span>' +
        '<span><i style="background:var(--brand)"></i>Jobs</span>' +
        '<span><i style="background:var(--ok)"></i>Applications</span>' +
        '</div></div><div class="panel-body">' +
        '<div class="chart">' + d.series.map(function (p) {
          return '<div class="chart-col" title="' + fmtDate(p.day) + ' — ' + p.signups + ' signups, ' +
            p.jobs + ' jobs, ' + p.applications + ' applications">' +
            '<div class="chart-bar bar-apps" style="height:' + h(p.applications) + 'px"></div>' +
            '<div class="chart-bar bar-jobs" style="height:' + h(p.jobs) + 'px"></div>' +
            '<div class="chart-bar bar-signups" style="height:' + h(p.signups) + 'px"></div>' +
            '</div>';
        }).join('') + '</div>' +
        '<div class="chart-x">' + d.series.map(function (p) {
          return '<span>' + new Date(p.day).getDate() + '</span>';
        }).join('') + '</div></div></div>';

      html += '<div class="grid-2">';

      html += '<div class="panel"><div class="panel-head"><div class="panel-title">Newest accounts</div></div>' +
        (d.recent_users.length
          ? '<table><tbody>' + d.recent_users.map(function (u) {
              return '<tr><td><div class="cell-main">' + esc(u.full_name) + '</div>' +
                '<div class="cell-sub">' + esc(u.email) + '</div></td>' +
                '<td style="width:1%">' + rolePill(u.role) + '</td>' +
                '<td class="num muted" style="width:1%;white-space:nowrap">' + ago(u.created_at) + '</td></tr>';
            }).join('') + '</tbody></table>'
          : empty('◌', 'No accounts yet', 'Signups will appear here as they happen.')) +
        '</div>';

      html += '<div class="panel"><div class="panel-head"><div class="panel-title">Marketplace</div></div>' +
        '<table><tbody>' +
        statRow('Active roles', num(t.active_jobs)) +
        statRow('Closed roles', num(t.closed_jobs)) +
        statRow('Applications this week', num(t.applications_7d)) +
        statRow('Candidates with a CV', num(t.cvs) + ' of ' + num(t.candidates)) +
        statRow('Suspended accounts', t.suspended > 0
          ? '<span class="badge danger">' + num(t.suspended) + '</span>'
          : '<span class="muted">none</span>') +
        statRow('Admin accounts', num(t.admins)) +
        '</tbody></table></div>';

      html += '</div>';

      page.innerHTML = html;
    }).catch(function (err) {
      page.innerHTML = '<div class="alert error">' + esc(err.message) + '</div>';
    });
  }

  function statRow(label, value) {
    return '<tr><td class="muted">' + label + '</td><td class="num">' + value + '</td></tr>';
  }

  /* ===========================================================
     USERS (candidates / employers / admins)
     =========================================================== */
  function viewUsers(role) {
    var key = 'users_' + role;
    if (!state[key]) state[key] = { search: '', status: '', limit: 25, offset: 0 };
    var s = state[key];

    if (role === 'admin') {
      $('pageActions').innerHTML = '<button class="btn" id="newAdmin">+ New admin</button>';
      $('newAdmin').addEventListener('click', newAdminForm);
    }

    var midHead = role === 'employer'
      ? '<th class="num">Jobs</th><th class="num">Cap</th>'
      : role === 'candidate'
        ? '<th>CV</th><th class="num">Applications</th>'
        : '<th>Role</th><th></th>';

    $('pageBody').innerHTML =
      '<div class="panel">' +
      '<div class="toolbar">' +
      '<input class="search" data-role="search" placeholder="Search name, email or company…" value="' + esc(s.search) + '" />' +
      '<select class="filter" id="statusFilter">' +
      '<option value="">All statuses</option>' +
      '<option value="active"' + (s.status === 'active' ? ' selected' : '') + '>Active only</option>' +
      '<option value="suspended"' + (s.status === 'suspended' ? ' selected' : '') + '>Suspended only</option>' +
      '</select></div>' +
      '<table><thead><tr>' +
      '<th>' + (role === 'employer' ? 'Company / contact' : 'Name') + '</th>' +
      '<th>Status</th>' + midHead +
      '<th>Last seen</th><th>Joined</th><th></th>' +
      '</tr></thead><tbody id="rows">' + loadingRows(7) + '</tbody></table>' +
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

      api('/users' + q).then(function (d) {
        if (!d.rows.length) {
          $('rows').innerHTML = '<tr><td colspan="7">' +
            empty('◌', 'Nothing found',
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
              : '<td>' + rolePill(u.role) + '</td><td></td>';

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
        $('rows').innerHTML = '<tr><td colspan="7"><div class="alert error">' + esc(err.message) + '</div></td></tr>';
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
        body += '<div class="section-label">Listing allowance</div>' +
          '<div style="display:flex;gap:8px;align-items:flex-end">' +
          '<div class="field" style="flex:1;margin:0"><label for="capInput">Active roles allowed at once</label>' +
          '<input id="capInput" type="number" min="0" max="1000" value="' + u.job_listing_cap + '" /></div>' +
          '<button class="btn" id="saveCap">Save</button></div>' +
          '<div class="muted" style="font-size:11.5px;margin-top:6px">Default is 2. Raise this for a paying or partner employer.</div>';

        body += '<div class="section-label">Job listings (' + d.jobs.length + ')</div>';
        body += d.jobs.length ? d.jobs.map(function (j) {
          return '<div class="mini-row">' + jobBadge(j.status) +
            '<div><div>' + esc(j.title) + '</div><div class="cell-sub">' + esc(j.location) + '</div></div>' +
            '<div class="right">' + j.application_count + ' applicants</div></div>';
        }).join('') : '<div class="muted" style="font-size:12.5px">No roles posted.</div>';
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
            .then(function () { toast('Listing cap updated'); if (reload) reload(); })
            .catch(function (e) { toast(e.message, true); });
        });
      }

      if ($('suspendBtn')) {
        $('suspendBtn').addEventListener('click', function () {
          var reason = window.prompt('Reason for suspending ' + u.full_name + '? (recorded in the audit log)');
          if (reason === null) return;
          api('/users/' + u.id, { method: 'PATCH', body: { status: 'suspended', suspension_reason: reason } })
            .then(function () { toast('Account suspended'); closeDrawer(); if (reload) reload(); })
            .catch(function (e) { toast(e.message, true); });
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
          confirmThen('Permanently delete ' + u.full_name + '?\n\nTheir CV, job listings and applications are erased with them. This cannot be undone.', function () {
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
      '<div class="alert info">Admins can view every account, suspend users, delete listings and manage sponsorships. Only create one for someone who needs all of that.</div>',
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
      '<input class="search" data-role="search" placeholder="Search title, town or company…" value="' + esc(s.search) + '" />' +
      '<select class="filter" id="jobStatus">' +
      '<option value="">All listings</option>' +
      '<option value="active"' + (s.status === 'active' ? ' selected' : '') + '>Active only</option>' +
      '<option value="closed"' + (s.status === 'closed' ? ' selected' : '') + '>Closed only</option>' +
      '</select></div>' +
      '<table><thead><tr><th>Role</th><th>Employer</th><th>Status</th>' +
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

      api('/jobs' + q).then(function (d) {
        if (!d.rows.length) {
          $('rows').innerHTML = '<tr><td colspan="6">' +
            empty('▤', 'No listings', 'Nothing matches those filters.') + '</td></tr>';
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
            '<td>' + jobBadge(j.status) + '</td>' +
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
        $('rows').innerHTML = '<tr><td colspan="6"><div class="alert error">' + esc(err.message) + '</div></td></tr>';
      });
    }
  }

  function openJob(j, reload) {
    if (!j) return;

    var body = '<dl class="dl">' +
      dd('Listing ID', '<span class="mono">' + esc(j.id) + '</span>') +
      dd('Status', jobBadge(j.status)) +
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
      ? '<button class="btn btn-warn" id="closeJob">Force close</button>'
      : '<button class="btn btn-ghost" id="reopenJob">Re-open</button>') +
      '<button class="btn btn-danger" id="delJob" style="margin-left:auto">Delete listing</button>';

    openDrawer(j.title, j.company_name || j.employer_name, body, foot);

    if ($('closeJob')) {
      $('closeJob').addEventListener('click', function () {
        api('/jobs/' + j.id + '/status', { method: 'PATCH', body: { status: 'closed' } })
          .then(function () { toast('Listing closed'); closeDrawer(); reload(); })
          .catch(function (e) { toast(e.message, true); });
      });
    }
    if ($('reopenJob')) {
      $('reopenJob').addEventListener('click', function () {
        api('/jobs/' + j.id + '/status', { method: 'PATCH', body: { status: 'active' } })
          .then(function () { toast('Listing re-opened'); closeDrawer(); reload(); })
          .catch(function (e) { toast(e.message, true); });
      });
    }
    $('delJob').addEventListener('click', function () {
      confirmThen('Delete "' + j.title + '" and its ' + j.application_count + ' application(s)? This cannot be undone.', function () {
        api('/jobs/' + j.id, { method: 'DELETE' })
          .then(function () { toast('Listing deleted'); closeDrawer(); reload(); })
          .catch(function (e) { toast(e.message, true); });
      });
    });
  }

  /* ===========================================================
     APPLICATIONS
     =========================================================== */
  function viewApplications() {
    var key = 'apps';
    if (!state[key]) state[key] = { search: '', limit: 25, offset: 0 };
    var s = state[key];

    $('pageBody').innerHTML =
      '<div class="panel"><div class="toolbar">' +
      '<input class="search" data-role="search" placeholder="Search candidate, role or company…" value="' + esc(s.search) + '" />' +
      '</div><table><thead><tr><th>Candidate</th><th>Applied for</th><th>Employer</th>' +
      '<th>Stage</th><th>When</th></tr></thead>' +
      '<tbody id="rows">' + loadingRows(5) + '</tbody></table><div id="pagerHost"></div></div>';

    wireSearch(key, load);
    load();

    function load() {
      var q = '?limit=' + s.limit + '&offset=' + s.offset +
        (s.search ? '&search=' + encodeURIComponent(s.search) : '');

      api('/applications' + q).then(function (d) {
        if (!d.rows.length) {
          $('rows').innerHTML = '<tr><td colspan="5">' +
            empty('↻', 'No applications', 'Nothing matches those filters.') + '</td></tr>';
          $('pagerHost').innerHTML = '';
          return;
        }
        var stages = { pending: 'info', reviewed: 'warn', shortlisted: 'ok', interview: 'ok', hired: 'ok', rejected: 'off' };
        $('rows').innerHTML = d.rows.map(function (a) {
          return '<tr>' +
            '<td><div class="cell-main">' + esc(a.candidate_name) + '</div>' +
            '<div class="cell-sub">' + esc(a.candidate_email) + '</div></td>' +
            '<td>' + esc(a.job_title) + '</td>' +
            '<td>' + esc(a.company_name || '—') + '</td>' +
            '<td><span class="badge ' + (stages[a.status] || 'off') + '">' + esc(a.status) + '</span></td>' +
            '<td class="muted">' + fmtDateTime(a.applied_at) + '</td></tr>';
        }).join('');
        $('pagerHost').innerHTML = pager(d.total, d.limit, d.offset);
        wirePager(key, load);
      }).catch(function (err) {
        $('rows').innerHTML = '<tr><td colspan="5"><div class="alert error">' + esc(err.message) + '</div></td></tr>';
      });
    }
  }

  /* ===========================================================
     SPONSORSHIPS
     =========================================================== */
  function viewSponsorships() {
    $('pageActions').innerHTML = '<button class="btn" id="newCampaign">+ New campaign</button>';
    $('newCampaign').addEventListener('click', campaignForm);

    $('pageBody').innerHTML =
      '<div id="adKpis" class="kpis"></div>' +
      '<div class="panel"><div class="panel-head"><div class="panel-title">All campaigns</div></div>' +
      '<table><thead><tr><th>Creative</th><th>Sponsor</th><th>Audience</th><th>Flight dates</th>' +
      '<th class="num">Impressions</th><th class="num">Clicks</th><th class="num">CTR</th>' +
      '<th>State</th><th></th></tr></thead>' +
      '<tbody id="rows">' + loadingRows(9, 4) + '</tbody></table></div>';

    load();

    function load() {
      api('/sponsorships').then(function (list) {
        var imp = 0, clk = 0, live = 0;
        list.forEach(function (c) {
          imp += Number(c.impressions);
          clk += Number(c.clicks);
          if (c.is_live) live++;
        });

        $('adKpis').innerHTML =
          kpi('Live now', num(live), list.length + ' total campaigns', true) +
          kpi('Impressions', num(imp), 'all time') +
          kpi('Clicks', num(clk), 'all time') +
          kpi('Average CTR', (imp ? ((clk / imp) * 100).toFixed(2) : '0.00') + '%', 'clicks ÷ impressions', true);

        if (!list.length) {
          $('rows').innerHTML = '<tr><td colspan="9">' +
            empty('★', 'No campaigns yet',
              'Upload a banner creative to start earning from the top slot of both home feeds.') + '</td></tr>';
          return;
        }

        $('rows').innerHTML = list.map(function (c) {
          return '<tr>' +
            '<td><img class="thumb" src="' + esc(c.banner_image_url) + '" alt="" /></td>' +
            '<td><div class="cell-main">' + esc(c.sponsor_name) + '</div>' +
            '<div class="cell-sub">' + esc(c.title) + '</div></td>' +
            '<td><span class="badge info plain">' + esc(c.target_audience) + '</span></td>' +
            '<td class="muted">' + fmtDate(c.start_date) + ' → ' + fmtDate(c.end_date) + '</td>' +
            '<td class="num">' + num(c.impressions) + '</td>' +
            '<td class="num">' + num(c.clicks) + '</td>' +
            '<td class="num">' + c.ctr_percent + '%</td>' +
            '<td>' + (c.is_live ? '<span class="badge ok">Live</span>'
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
          }).then(function () { toast('Campaign updated'); load(); })
            .catch(function (err) { toast(err.message, true); });
        });

        on('[data-del]', 'click', function (e) {
          var id = e.currentTarget.getAttribute('data-del');
          confirmThen('Delete this campaign and its creative? Performance history goes with it.', function () {
            api('/sponsorships/' + id, { method: 'DELETE' })
              .then(function () { toast('Campaign deleted'); load(); })
              .catch(function (err) { toast(err.message, true); });
          });
        });
      }).catch(function (err) {
        $('rows').innerHTML = '<tr><td colspan="9"><div class="alert error">' + esc(err.message) + '</div></td></tr>';
      });
    }

    function campaignForm() {
      openDrawer('New campaign', 'Shown above both home feeds',
        '<div id="campAlert"></div>' +
        '<div class="grid-2">' +
        '<div class="field"><label for="cSponsor">Sponsor name</label><input id="cSponsor" placeholder="Acme Recruitment" /></div>' +
        '<div class="field"><label for="cTitle">Banner headline</label><input id="cTitle" placeholder="Upskill free this winter" /></div>' +
        '</div>' +
        '<div class="field"><label for="cUrl">Click-through URL</label><input id="cUrl" type="url" placeholder="https://sponsor.example.com" /></div>' +
        '<div class="grid-2">' +
        '<div class="field"><label for="cAudience">Audience</label><select id="cAudience">' +
        '<option value="both">Both</option><option value="candidate">Candidates only</option>' +
        '<option value="employer">Employers only</option></select></div>' +
        '<div class="field"><label for="cBanner">Creative</label>' +
        '<input id="cBanner" type="file" accept="image/png,image/jpeg,image/webp" /></div>' +
        '</div>' +
        '<div class="grid-2">' +
        '<div class="field"><label for="cStart">Starts</label><input id="cStart" type="datetime-local" /></div>' +
        '<div class="field"><label for="cEnd">Ends</label><input id="cEnd" type="datetime-local" /></div>' +
        '</div>' +
        '<div class="alert info">PNG, JPEG or WebP, up to 4&nbsp;MB. Landscape around 1200×400 looks best — the banner renders 108&nbsp;px tall on a phone.</div>',
        '<button class="btn" id="saveCampaign">Publish campaign</button>' +
        '<button class="btn btn-ghost" id="cancelCampaign">Cancel</button>');

      $('cancelCampaign').addEventListener('click', closeDrawer);
      $('saveCampaign').addEventListener('click', function () {
        var file = $('cBanner').files[0];
        function fail(m) { $('campAlert').innerHTML = '<div class="alert error">' + esc(m) + '</div>'; }

        if (!file) return fail('Choose a banner image.');
        if (!$('cSponsor').value.trim() || !$('cTitle').value.trim()) return fail('Sponsor name and headline are required.');
        if (!$('cUrl').value.trim()) return fail('A click-through URL is required.');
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
          .then(function () { toast('Campaign published'); closeDrawer(); load(); })
          .catch(function (e) { fail(e.message); })
          .finally(function () { btn.disabled = false; btn.textContent = 'Publish campaign'; });
      });
    }
  }

  /* ===========================================================
     AUDIT LOG
     =========================================================== */
  function viewAudit() {
    var key = 'audit';
    if (!state[key]) state[key] = { limit: 50, offset: 0 };
    var s = state[key];

    $('pageBody').innerHTML =
      '<div class="panel"><table><thead><tr><th>When</th><th>Admin</th><th>Action</th>' +
      '<th>Target</th><th>Detail</th></tr></thead>' +
      '<tbody id="rows">' + loadingRows(5, 8) + '</tbody></table><div id="pagerHost"></div></div>';

    load();

    function load() {
      api('/audit?limit=' + s.limit + '&offset=' + s.offset).then(function (d) {
        if (!d.rows.length) {
          $('rows').innerHTML = '<tr><td colspan="5">' +
            empty('≡', 'Nothing logged yet', 'Admin actions will be recorded here.') + '</td></tr>';
          $('pagerHost').innerHTML = '';
          return;
        }
        var tone = {
          'user.delete': 'danger', 'job.delete': 'danger', 'sponsorship.delete': 'danger',
          'user.suspend': 'warn', 'job.force_close': 'warn', 'sponsorship.pause': 'warn',
          'admin.create': 'info', 'admin.login': 'off'
        };
        $('rows').innerHTML = d.rows.map(function (a) {
          return '<tr><td class="muted" style="white-space:nowrap">' + fmtDateTime(a.created_at) + '</td>' +
            '<td>' + esc(a.admin_email) + '</td>' +
            '<td><span class="badge ' + (tone[a.action] || 'ok') + '">' + esc(a.action) + '</span></td>' +
            '<td>' + esc(a.target_label || '—') + '</td>' +
            '<td class="muted">' + esc(a.detail || '') + '</td></tr>';
        }).join('');
        $('pagerHost').innerHTML = pager(d.total, d.limit, d.offset);
        wirePager(key, load);
      }).catch(function (err) {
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
          empty('⚿', 'No requests', 'When someone taps "Forgot password?" in the app, they appear here.') + '</td></tr>';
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
            '<p class="page-title" id="resetCode">' + esc(d.code) + '</p>' +
            '<p class="muted">It cannot be shown again after you close this panel.</p>',
            '<a class="btn" href="mailto:' + encodeURIComponent(d.email) + '?subject=' +
            encodeURIComponent('Your JOBJOB password reset code') + '&body=' + encodeURIComponent(text) + '">Write the email</a>');
          if (currentRoute() === '/resets') viewResets();
        }).catch(function (err) { btn.disabled = false; toast(err.message, true); });
      });
      on('[data-dismiss]', 'click', function (e) {
        var id = e.currentTarget.getAttribute('data-dismiss');
        confirmThen('Dismiss this request? Any code already sent will stop working.', function () {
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
          empty('⚑', 'No reports', 'When someone reports a person or a job in the app, it appears here.') + '</td></tr>';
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
          '<td class="num"><button class="btn btn-sm" data-report="' + esc(r.id) + '">Open</button></td></tr>';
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
        var reason = window.prompt('Reason for suspending ' + r.reported_name +
          '? They are signed out' + (r.reported_role === 'employer' ? ' and their roles are hidden' : '') +
          '. (recorded in the audit log)', REASONS[r.reason]);
        if (reason === null) return;
        api('/users/' + r.reported_id, { method: 'PATCH', body: { status: 'suspended', suspension_reason: reason } })
          .then(function () { return close('action', 'Account suspended and report closed'); })
          .catch(failed);
      });
    }
    if ($('reportTakeDown')) {
      $('reportTakeDown').addEventListener('click', function () {
        confirmThen('Remove "' + r.job_title + '" from JOBJOB? The employer cannot re-open it. You can, under Job listings.', function () {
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

    api('/overview').then(function (d) { updateCounts(d.totals); }).catch(function () {});
    api('/password-resets').then(countResets).catch(function () {});
    api('/reports').then(countReports).catch(function () {});
  }

  // Restore an existing session on refresh.
  if (token) {
    api('/auth/me')
      .then(function (d) { me = d.user; boot(); })
      .catch(function () { signOut(false); });
  }
})();
