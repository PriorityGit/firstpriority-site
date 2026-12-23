/* Books the free 15-minute call straight into the Cal.com calendar: shows real open times, then reserves the one picked. */
(function () {
  var USER = 'first-priority-rhvod8', EVENT = '15min', TZ = 'America/Los_Angeles', API = 'https://api.cal.com/v2';
  var $ = function (id) { return document.getElementById(id); };
  var form = $('formView'), dateEl = $('date'), slotsEl = $('slots'), statusEl = $('bookingStatus'), btn = $('bookBtn');
  var days = {}, picked = null, sending = false;

  function addDays(d, n) { var x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
  function time(iso) { return new Date(iso).toLocaleTimeString('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' }); }
  function longDate(iso) { return new Date(iso).toLocaleDateString('en-US', { timeZone: TZ, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }); }
  function hour(iso) { return +new Date(iso).toLocaleString('en-US', { timeZone: TZ, hour: 'numeric', hourCycle: 'h23' }); }
  function val(id) { return $(id).value.trim(); }

  function request(path, version, body) {
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 20000);
    var opts = { headers: { 'cal-api-version': version }, signal: ctl.signal };
    if (body) { opts.method = 'POST'; opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
    return fetch(API + path, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { return { code: r.status, ok: r.ok && j.status === 'success', data: j.data }; });
    }).finally(function () { clearTimeout(timer); });
  }

  // Loads a week of open times. The extra day at the end covers evening times that fall on the next day in UTC.
  function load(from) {
    return request('/slots?eventTypeSlug=' + EVENT + '&username=' + USER + '&start=' + from + '&end=' + addDays(from, 8) + '&timeZone=' + TZ, '2024-09-04').then(function (r) {
      if (!r.ok || !r.data) throw new Error('slots');
      for (var i = 0; i < 7; i++) { var d = addDays(from, i); days[d] = (r.data[d] || []).map(function (s) { return s.start; }); }
    });
  }

  // Cal.com's own page with the visitor's details filled in, for when booking from here isn't possible.
  function fallbackLink() {
    var q = new URLSearchParams({ name: (val('firstName') + ' ' + val('lastName')).trim(), email: val('email'), notes: notes() });
    if (dateEl.value) q.set('date', dateEl.value);
    var a = document.createElement('a');
    a.href = 'https://cal.com/' + USER + '/' + EVENT + '?' + q; a.textContent = 'Open our calendar page'; a.target = '_blank'; a.rel = 'noopener';
    return a;
  }
  function say(msg, bad, link) {
    statusEl.textContent = msg; statusEl.className = 'booking-status' + (bad ? ' bad' : '');
    if (link) { statusEl.append(' ', fallbackLink(), ' or call (831) 661-9911.'); }
  }
  function note(msg) { var p = document.createElement('p'); p.className = 'slot-note'; p.textContent = msg; slotsEl.replaceChildren(p); }

  function render() {
    var list = days[dateEl.value] || [];
    if (!list.length) { note('No times are open that day. Please choose another date.'); return; }
    var half = list.filter(function (s) { return new Date(s).getUTCMinutes() % 30 === 0; });
    slotsEl.replaceChildren();
    [['Morning', 0, 12], ['Afternoon', 12, 17], ['Evening', 17, 24]].forEach(function (g) {
      var inGroup = (half.length ? half : list).filter(function (s) { var h = hour(s); return h >= g[1] && h < g[2]; });
      if (!inGroup.length) return;
      var title = document.createElement('div'), grid = document.createElement('div');
      title.className = 'slot-group'; title.textContent = g[0]; grid.className = 'slots-grid';
      inGroup.forEach(function (s) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'slot'; b.textContent = time(s); b.setAttribute('aria-pressed', 'false');
        b.onclick = function () {
          slotsEl.querySelectorAll('.slot').forEach(function (o) { o.classList.remove('selected'); o.setAttribute('aria-pressed', 'false'); });
          b.classList.add('selected'); b.setAttribute('aria-pressed', 'true'); picked = s; say('');
        };
        grid.append(b);
      });
      slotsEl.append(title, grid);
    });
  }
  function showDay() {
    var d = dateEl.value; picked = null; say('');
    if (!d) { note('Choose a date to see open times.'); return Promise.resolve(); }
    if (days[d]) { render(); return Promise.resolve(); }
    note('Loading open times…');
    return load(d).then(function () { if (dateEl.value === d) render(); }, function () {
      if (dateEl.value === d) { note('Open times could not be loaded.'); say('You can still book here:', true, true); }
    });
  }

  function notes() {
    return [['Phone', val('phone')], ['Company', val('company')], ['Interested in', $('service').value], ['Goals', val('message')]]
      .filter(function (x) { return x[1]; }).map(function (x) { return x[0] + ': ' + x[1]; }).join('\n');
  }
  function check() {
    var bad = null;
    ['firstName', 'lastName', 'email', 'service', 'date'].forEach(function (id) {
      var ok = $(id).value.trim() && $(id).checkValidity();
      $(id).setAttribute('aria-invalid', ok ? 'false' : 'true'); if (!ok && !bad) bad = id;
    });
    if (bad) { say(bad === 'email' && val('email') ? 'Please enter a valid email address.' : 'Please fill in the highlighted fields.', true); $(bad).focus(); return false; }
    if (!picked) { say('Please choose a time.', true); return false; }
    return true;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (sending || !check()) return;
    var start = picked, email = val('email'), first = val('firstName');
    sending = true; btn.disabled = true; say('Booking your call…');
    request('/bookings', '2024-08-13', {
      start: new Date(start).toISOString(), eventTypeSlug: EVENT, username: USER,
      attendee: { name: first + ' ' + val('lastName'), email: email, timeZone: TZ, language: 'en' },
      bookingFieldsResponses: { notes: notes() }, metadata: { source: 'firstpriority.ai' }
    }).then(function (r) {
      if (r.ok) {
        $('successDetail').textContent = first + ', your call is set for ' + longDate(start) + ' at ' + time(start) + ' Pacific time.';
        $('successEmail').textContent = email;
        form.style.display = 'none'; $('successView').style.display = 'block'; $('successView').scrollIntoView({ block: 'center' });
        return;
      }
      if (r.code >= 500 || r.code === 429) { say('Our calendar is not responding right now.', true, true); return; }
      days = {};
      return showDay().then(function () { say('That time could not be booked. It may have just been taken, so please choose another.', true, true); });
    }, function () {
      // No answer: the booking may or may not have gone through, so don't invite a blind retry.
      say('We lost the connection before we could confirm. Please check your email for a confirmation before trying again.', true, true);
    }).finally(function () { sending = false; btn.disabled = false; });
  });
  form.addEventListener('input', function (e) { if (e.target.getAttribute('aria-invalid') === 'true' && e.target.checkValidity()) e.target.setAttribute('aria-invalid', 'false'); });
  dateEl.addEventListener('change', showDay);

  var today = new Date().toLocaleDateString('en-CA', { timeZone: TZ });
  dateEl.min = dateEl.value = today;
  note('Loading open times…');
  load(today).then(function () {
    var next = Object.keys(days).sort().find(function (d) { return days[d].length; });
    if (next && dateEl.value === today) dateEl.value = next;
    showDay();
  }, showDay);
})();
