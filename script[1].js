(() => {
  'use strict';

  /* ---------- helpers ---------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const store = {
    get(k, d) { try { const v = localStorage.getItem('ecotrack_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('ecotrack_' + k, JSON.stringify(v)); } catch (e) {} }
  };
  const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => new Date().toISOString().slice(0, 10);

  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  /* ---------- theme ---------- */
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t);
    $('#themeBtn').textContent = t === 'dark' ? '☀️' : '🌙';
    if (typeof refreshCalc === 'function') refreshCalc(false);
  }
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  $('#themeBtn').addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    store.set('theme', next);
    applyTheme(next);
  });

  /* ---------- navbar ---------- */
  const navbar = $('#navbar');
  const navLinks = $('#navLinks');
  $('#burger').addEventListener('click', () => navLinks.classList.toggle('open'));
  $$('#navLinks a').forEach(a => a.addEventListener('click', () => navLinks.classList.remove('open')));
  const sections = $$('main section');
  function onScroll() {
    navbar.classList.toggle('scrolled', window.scrollY > 20);
    let current = sections[0].id;
    sections.forEach(s => { if (window.scrollY + 140 >= s.offsetTop) current = s.id; });
    $$('#navLinks a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + current));
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------- reveal on scroll + counters ---------- */
  function runCounter(el) {
    const target = +el.dataset.target;
    const div = +(el.dataset.div || 1);
    const dec = +(el.dataset.decimals || 0);
    const t0 = performance.now(), dur = 1400;
    const step = t => {
      const p = Math.min((t - t0) / dur, 1);
      const e = 1 - Math.pow(1 - p, 3);
      el.textContent = ((target * e) / div).toFixed(dec);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(en => {
        if (en.isIntersecting) {
          en.target.classList.add('in');
          $$('.count', en.target).forEach(runCounter);
          io.unobserve(en.target);
        }
      });
    }, { threshold: 0.12 });
    $$('.reveal').forEach(el => io.observe(el));
  } else {
    $$('.reveal').forEach(el => el.classList.add('in'));
    $$('.count').forEach(runCounter);
  }

  /* ======================================================
     CALCULATOR
     ====================================================== */
  const FACTORS = {
    transport: { car: 0.17, bike: 0.07, auto: 0.10, bus: 0.09, metro: 0.04, walk: 0 }, // kg per km
    electricity: 0.82,                                                                  // kg per kWh
    lpg: 42,                                                                            // kg per cylinder
    diet: { veg: 1.7, mixed: 2.5, nonveg: 3.3 }                                         // kg per day
  };
  const CATS = ['Transport', 'Electricity', 'LPG', 'Food'];
  const COLORS = ['#10b981', '#f5b301', '#fb7185', '#38bdf8'];
  const INDIA_AVG = 158; // kg per month (~1.9 t / year)

  const state = { mode: 'car', diet: 'mixed' };
  let current = null;

  function compute() {
    const km = +$('#km').value, kwh = +$('#kwh').value, lpg = +$('#lpg').value;
    const v = [
      km * 30 * FACTORS.transport[state.mode],
      kwh * FACTORS.electricity,
      lpg * FACTORS.lpg,
      FACTORS.diet[state.diet] * 30
    ];
    return { values: v, total: v.reduce((a, b) => a + b, 0) };
  }

  function levelOf(t) {
    if (t < 150) return { cls: 'low', text: 'Low Impact 🌿' };
    if (t <= 300) return { cls: 'mid', text: 'Moderate Impact 🌤️' };
    return { cls: 'high', text: 'High Impact 🔥' };
  }

  const ADVICE = [
    'Transport is your biggest source. Try carpooling, the metro or cycling for short trips.',
    'Electricity is your biggest source. Use LED lights, 5-star appliances and set AC to 24–26 °C.',
    'LPG is your biggest source. Pressure cookers and batch cooking save a lot of gas.',
    'Food is your biggest source. More plant-based meals and less food waste make a big difference.'
  ];

  /* donut chart */
  const canvas = $('#donut');
  const ctx = canvas.getContext('2d');
  const SIZE = 240;
  function setupCanvas() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = SIZE * dpr;
    canvas.height = SIZE * dpr;
    canvas.style.width = SIZE + 'px';
    canvas.style.height = SIZE + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function drawDonut(values, progress) {
    const c = SIZE / 2, r = 94;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.lineWidth = 26;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--track').trim() || 'rgba(0,0,0,.08)';
    ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.stroke();
    const total = values.reduce((a, b) => a + b, 0);
    if (total <= 0) return;
    const gap = values.filter(v => v > 0).length > 1 ? 0.035 : 0;
    let start = -Math.PI / 2;
    values.forEach((v, i) => {
      if (v <= 0) return;
      const ang = (v / total) * Math.PI * 2 * progress;
      ctx.strokeStyle = COLORS[i];
      ctx.beginPath();
      ctx.arc(c, c, r, start, start + Math.max(ang - gap, 0.002));
      ctx.stroke();
      start += ang;
    });
  }
  let rafId;
  function animateDonut(values) {
    cancelAnimationFrame(rafId);
    const t0 = performance.now(), dur = 700;
    const step = t => {
      const p = Math.min((t - t0) / dur, 1);
      drawDonut(values, 1 - Math.pow(1 - p, 3));
      if (p < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  }

  function refreshCalc(animate) {
    current = compute();
    const { values, total } = current;

    $('#kmOut').textContent = $('#km').value + ' km';
    $('#kwhOut').textContent = $('#kwh').value + ' kWh';
    $('#lpgOut').textContent = (+$('#lpg').value).toFixed(1);

    $('#total').textContent = total.toFixed(0);
    $('#yearly').textContent = ((total * 12) / 1000).toFixed(2) + ' t';
    $('#trees').textContent = Math.ceil((total * 12) / 21) + ' 🌳';
    const diff = ((total - INDIA_AVG) / INDIA_AVG) * 100;
    $('#vsAvg').textContent = (diff >= 0 ? '+' : '') + diff.toFixed(0) + '%';
    $('#vsAvg').style.color = diff > 0 ? 'var(--danger)' : 'var(--p1)';

    const lv = levelOf(total);
    const badge = $('#level');
    badge.textContent = lv.text;
    badge.className = 'badge ' + lv.cls;

    $('#legend').innerHTML = CATS.map((c, i) => {
      const pc = total > 0 ? Math.round((values[i] / total) * 100) : 0;
      return `<li><span class="dot" style="background:${COLORS[i]}"></span><span class="nm">${c}</span><b>${values[i].toFixed(1)} kg</b><span class="pc">${pc}%</span></li>`;
    }).join('');

    const top = values.indexOf(Math.max(...values));
    $('#advice').textContent = ADVICE[top];

    if (animate) animateDonut(values); else drawDonut(values, 1);
  }

  function bindOptions(boxId, key) {
    const box = $(boxId);
    $$('.opt', box).forEach(b => {
      b.classList.toggle('on', b.dataset.v === state[key]);
      b.addEventListener('click', () => {
        state[key] = b.dataset.v;
        $$('.opt', box).forEach(x => x.classList.toggle('on', x === b));
        refreshCalc(true);
      });
    });
  }
  bindOptions('#modeOpts', 'mode');
  bindOptions('#dietOpts', 'diet');
  ['#km', '#kwh', '#lpg'].forEach(id => $(id).addEventListener('input', () => refreshCalc(false)));

  $('#saveBtn').addEventListener('click', () => {
    if (!current) return;
    const list = store.get('entries', []);
    CATS.forEach((c, i) => list.push({
      id: Date.now() + i + Math.random(),
      date: today(), category: c,
      desc: 'Monthly ' + (c === 'LPG' ? 'LPG' : c.toLowerCase()) + ' (calculator)',
      kg: +current.values[i].toFixed(2)
    }));
    store.set('entries', list);
    entries = list;
    renderTracker();
    toast('✅ Saved 4 entries to Tracker');
  });

  /* ======================================================
     TRACKER
     ====================================================== */
  const TCATS = ['Transport', 'Electricity', 'LPG', 'Food', 'Other'];
  const TCOLORS = [...COLORS, '#a78bfa'];
  let entries = store.get('entries', []);
  let filter = 'All', sortKey = 'date', sortAsc = false;
  $('#date').value = today();

  $('#entryForm').addEventListener('submit', e => {
    e.preventDefault();
    const date = $('#date').value;
    const category = $('#category').value;
    const desc = $('#desc').value.trim();
    const kg = parseFloat($('#kg').value);
    const err = $('#formErr');
    if (!date || !desc || isNaN(kg) || kg < 0) { err.textContent = 'Please fill all fields with valid values.'; return; }
    err.textContent = '';
    entries.push({ id: Date.now() + Math.random(), date, category, desc, kg });
    store.set('entries', entries);
    $('#desc').value = ''; $('#kg').value = '';
    toast('Entry added');
    renderTracker();
  });

  function renderFilters() {
    $('#filters').innerHTML = ['All', ...TCATS].map(c => `<button class="chip ${c === filter ? 'on' : ''}" data-f="${c}">${c}</button>`).join('');
    $$('#filters .chip').forEach(b => b.addEventListener('click', () => { filter = b.dataset.f; renderTracker(); }));
  }

  function renderTracker() {
    renderFilters();
    const list = entries.filter(x => filter === 'All' || x.category === filter);
    list.sort((a, b) => {
      const r = a[sortKey] > b[sortKey] ? 1 : a[sortKey] < b[sortKey] ? -1 : 0;
      return sortAsc ? r : -r;
    });
    $('#rows').innerHTML = list.map(x => `
      <tr><td>${x.date}</td><td><span class="tag">${x.category}</span></td><td>${esc(x.desc)}</td>
      <td><b>${x.kg.toFixed(2)}</b></td><td><button class="del" data-id="${x.id}" aria-label="Delete entry">✕</button></td></tr>`).join('');
    $$('#rows .del').forEach(b => b.addEventListener('click', () => {
      entries = entries.filter(x => String(x.id) !== b.dataset.id);
      store.set('entries', entries);
      renderTracker();
    }));
    $('#empty').hidden = list.length > 0;
    renderGoal();
  }

  function renderGoal() {
    const month = today().slice(0, 7);
    const monthly = entries.filter(x => x.date.startsWith(month));
    const total = monthly.reduce((s, x) => s + x.kg, 0);
    $('#monthTotal').textContent = total.toFixed(1);

    const goal = store.get('goal', 0);
    const ring = $('#ringFg');
    const C = 339.3;
    if (goal > 0) {
      const pct = (total / goal) * 100;
      ring.style.strokeDashoffset = C * (1 - Math.min(pct, 100) / 100);
      ring.style.stroke = pct > 100 ? 'var(--danger)' : pct > 80 ? 'var(--warn)' : 'var(--p1)';
      $('#ringPct').textContent = Math.round(pct) + '%';
      $('#goalText').textContent = pct > 100 ? `Over your ${goal} kg goal!` : `Goal: ${goal} kg · ${(goal - total).toFixed(1)} kg left`;
    } else {
      ring.style.strokeDashoffset = C;
      $('#ringPct').textContent = '0%';
      $('#goalText').textContent = 'No goal set';
    }

    const by = {};
    TCATS.forEach(c => (by[c] = 0));
    monthly.forEach(x => { if (by[x.category] !== undefined) by[x.category] += x.kg; });
    const max = Math.max(...Object.values(by), 1);
    $('#catBars').innerHTML = TCATS.map((c, i) => `
      <div class="bar-row"><span class="l">${c}</span>
      <div class="bar-track"><i style="width:${(by[c] / max) * 100}%;background:${TCOLORS[i]}"></i></div>
      <span class="v">${by[c].toFixed(1)}</span></div>`).join('');
  }

  $('#setGoal').addEventListener('click', () => {
    const g = parseFloat($('#goal').value);
    if (isNaN(g) || g <= 0) { toast('Enter a valid goal'); return; }
    store.set('goal', g);
    $('#goal').value = '';
    toast('🎯 Goal saved');
    renderGoal();
  });

  $$('th[data-sort]').forEach(th => th.addEventListener('click', () => {
    const k = th.dataset.sort;
    sortAsc = sortKey === k ? !sortAsc : true;
    sortKey = k;
    renderTracker();
  }));

  $('#exportBtn').addEventListener('click', () => {
    if (!entries.length) { toast('Nothing to export'); return; }
    const csv = 'Date,Category,Description,kg CO2\n' + entries.map(x => `${x.date},${x.category},"${x.desc.replace(/"/g, '""')}",${x.kg}`).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    a.download = 'ecotrack_entries.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  });

  $('#clearBtn').addEventListener('click', () => {
    if (!entries.length) return;
    if (confirm('Delete all entries? This cannot be undone.')) {
      entries = []; store.set('entries', entries); renderTracker();
    }
  });

  /* ======================================================
     TIPS
     ====================================================== */
  const TIPS = [
    { id: 1, cat: 'Transport', ic: '🚌', title: 'Carpool or take the bus', text: 'Sharing a ride can cut your per-person emissions by half or more.', save: '~30 kg/mo' },
    { id: 2, cat: 'Transport', ic: '🚴', title: 'Cycle or walk short trips', text: 'Trips under 3 km are perfect for walking or cycling. Zero emissions and good exercise.', save: '~15 kg/mo' },
    { id: 3, cat: 'Transport', ic: '🚇', title: 'Prefer the metro', text: 'Metro and trains emit far less CO₂ per passenger-km than a car.', save: '~25 kg/mo' },
    { id: 4, cat: 'Electricity', ic: '💡', title: 'Switch to LED bulbs', text: 'LEDs use up to 80% less energy and last much longer than old bulbs.', save: '~8 kg/mo' },
    { id: 5, cat: 'Electricity', ic: '🔌', title: 'Unplug idle chargers', text: 'Devices on standby still draw power. Use a switch board and turn it off.', save: '~5 kg/mo' },
    { id: 6, cat: 'Electricity', ic: '❄️', title: 'Set AC to 24–26 °C', text: 'Each degree higher saves roughly 6% of AC energy.', save: '~20 kg/mo' },
    { id: 7, cat: 'Food', ic: '🥗', title: 'Try meat-free days', text: 'Plant-based meals have a much lower carbon footprint.', save: '~15 kg/mo' },
    { id: 8, cat: 'Food', ic: '🍱', title: 'Avoid food waste', text: 'Plan meals and store leftovers. Wasted food wastes all the energy used to grow it.', save: '~10 kg/mo' },
    { id: 9, cat: 'Food', ic: '🥕', title: 'Buy local & seasonal', text: 'Local produce needs less transport, packaging and cold storage.', save: '~6 kg/mo' },
    { id: 10, cat: 'Waste', ic: '🧴', title: 'Carry a reusable bottle & bag', text: 'Cut down single-use plastic from your daily routine.', save: '~3 kg/mo' },
    { id: 11, cat: 'Waste', ic: '♻️', title: 'Segregate & compost', text: 'Composting wet waste avoids methane emissions from landfills.', save: '~7 kg/mo' },
    { id: 12, cat: 'Waste', ic: '📄', title: 'Print less, share digitally', text: 'Use both sides of paper or share notes as PDFs instead.', save: '~2 kg/mo' }
  ];
  const TIP_CATS = ['All', 'Transport', 'Electricity', 'Food', 'Waste'];
  let activeCat = 'All';
  let done = store.get('tipsDone', []);

  function renderTips() {
    $('#chips').innerHTML = TIP_CATS.map(c => `<button class="chip ${c === activeCat ? 'on' : ''}" data-c="${c}">${c}</button>`).join('');
    $$('#chips .chip').forEach(b => b.addEventListener('click', () => { activeCat = b.dataset.c; renderTips(); }));

    const q = $('#search').value.trim().toLowerCase();
    const list = TIPS.filter(t => (activeCat === 'All' || t.cat === activeCat) && (t.title + ' ' + t.text + ' ' + t.cat).toLowerCase().includes(q));
    $('#tipGrid').innerHTML = list.map(t => `
      <article class="glass card tip ${done.includes(t.id) ? 'done' : ''}">
        <div class="tip-top"><span class="tip-cat">${t.cat}</span><span class="tip-ic">${t.ic}</span></div>
        <h3>${t.title}</h3><p>${t.text}</p>
        <div class="tip-foot"><span class="save">Saves ${t.save}</span>
        <label class="check"><input type="checkbox" data-id="${t.id}" ${done.includes(t.id) ? 'checked' : ''}> I do this</label></div>
      </article>`).join('');
    $$('#tipGrid input').forEach(cb => cb.addEventListener('change', () => {
      const id = +cb.dataset.id;
      done = cb.checked ? [...done, id] : done.filter(x => x !== id);
      store.set('tipsDone', done);
      cb.closest('.tip').classList.toggle('done', cb.checked);
      updateProgress();
    }));
    $('#noTips').hidden = list.length > 0;
    updateProgress();
  }
  function updateProgress() {
    $('#progress').textContent = done.length;
    $('#totalTips').textContent = TIPS.length;
    $('#tipBar').style.width = (done.length / TIPS.length) * 100 + '%';
  }
  $('#search').addEventListener('input', renderTips);

  /* ======================================================
     CONTACT FORM
     ====================================================== */
  $('#contactForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#cname').value.trim();
    const email = $('#cemail').value.trim();
    const msg = $('#cmsg').value.trim();
    let ok = true;
    const set = (id, text) => { $(id).textContent = text; if (text) ok = false; };
    set('#cnameErr', name.length < 2 ? 'Please enter your name.' : '');
    set('#cemailErr', /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? '' : 'Enter a valid email address.');
    set('#cmsgErr', msg.length < 10 ? 'Message must be at least 10 characters.' : '');
    if (!ok) return;
    const all = store.get('feedback', []);
    all.push({ name, email, msg, at: new Date().toISOString() });
    store.set('feedback', all);
    e.target.reset();
    toast('💚 Thanks for your feedback!');
  });

  /* ---------- init ---------- */
  setupCanvas();
  applyTheme(store.get('theme', prefersDark ? 'dark' : 'light'));
  refreshCalc(true);
  renderTracker();
  renderTips();
})();
