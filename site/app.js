// PelliVerse demo app: landing page, invitation renderer, studio, RSVP and order capture.
// Plain browser JavaScript, no build step. Animations use the Web Animations API.
{
const D = window.PV;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- storage (per browser, demo only) ----------
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};
let cfg = Object.assign({}, D.sample, store.get('pv.cfg', {}));
const saveCfg = () => store.set('pv.cfg', cfg);
let previewTpl = null, previewGuest = null;
let onRsvp = () => {};

// ---------- dates (all times are India time) ----------
const ist = s => new Date(s.length <= 16 ? s + ':00+05:30' : s);
const muhurtham = c => ist(`${c.date}T${c.time || '10:00'}`);
const parts = d => { const p = new Date(d.getTime() + 5.5 * 3600e3); return { y: p.getUTCFullYear(), m: p.getUTCMonth(), d: p.getUTCDate(), w: p.getUTCDay(), h: p.getUTCHours(), n: p.getUTCMinutes() }; };
const pad = n => String(n).padStart(2, '0');
const EN_M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const EN_W = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const enDate = d => { const p = parts(d); return `${EN_W[p.w]}, ${p.d} ${EN_M[p.m]} ${p.y}`; };
const teDate = d => { const p = parts(d); return `${D.teWeek[p.w]}, ${p.d} ${D.teMonth[p.m]} ${p.y}`; };
const enTime = d => { const p = parts(d); return `${(p.h % 12) || 12}:${pad(p.n)} ${p.h < 12 ? 'AM' : 'PM'}`; };
const teTime = d => {
  const p = parts(d);
  const w = p.h >= 4 && p.h < 12 ? 'ఉదయం' : p.h < 16 && p.h >= 12 ? 'మధ్యాహ్నం' : p.h >= 16 && p.h < 20 ? 'సాయంత్రం' : 'రాత్రి';
  return `${w} ${(p.h % 12) || 12}:${pad(p.n)} గంటలకు`;
};
const gcal = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');

// ---------- helpers ----------
const tpl = id => D.templates.find(t => t.id === id) || D.templates[0];
const slugify = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const coupleSlug = c => `${slugify(c.brideEn) || 'bride'}-weds-${slugify(c.groomEn) || 'groom'}`;
const inviteUrl = (c, g) => `https://pelliverse.example/${coupleSlug(c)}${g ? '?g=' + slugify(g) : ''}`;
// Bilingual text: Telugu line plus English line; CSS hides one side for single-language invitations.
const bi = (k, vars = {}) => {
  const s = D.s[k] || D.eventNames[k];
  const f = t => esc(t).replace(/\{(\w+)\}/g, (_, v) => esc(vars[v] ?? ''));
  return `<span class="te te-only">${f(s.te)}</span><span class="en">${f(s.en)}</span>`;
};
const guestList = c => String(c.guests || '').split('\n').map(s => s.trim()).filter(Boolean);

// ---------- artwork (original SVG) ----------
function doorSVG(t, side) {
  const inner = side === 'l' ? 186 : 14;
  let art = '';
  if (t.id === 'gopuram') {
    art += `<rect x="10" y="10" width="180" height="780" rx="4" fill="none" stroke="${t.gold}" stroke-width="6"/>`;
    art += `<path d="M10 120 Q100 30 190 120" fill="none" stroke="${t.gold}" stroke-width="4"/>`;
    for (let r = 0; r < 12; r++) for (let c = 0; c < 3; c++) art += `<circle cx="${45 + c * 55}" cy="${180 + r * 52}" r="7" fill="${t.gold}"/>`;
    for (let r = 0; r < 11; r++) art += `<path d="M45 ${206 + r * 52} L72 ${190 + r * 52} L100 ${206 + r * 52} L128 ${190 + r * 52} L155 ${206 + r * 52}" fill="none" stroke="${t.gold}" stroke-opacity=".45" stroke-width="2"/>`;
    art += `<circle cx="100" cy="80" r="18" fill="${t.gold}"/><path d="M88 66 Q100 40 112 66" fill="${t.gold}"/>`;
  } else {
    const jas = t.id === 'mallepoolu';
    for (let x = 16, i = 0; x < 190; x += jas ? 22 : 30, i++) {
      art += `<line x1="${x}" y1="0" x2="${x}" y2="800" stroke="${jas ? '#9cc58a' : '#5b8c2a'}" stroke-width="1.5"/>`;
      for (let y = 10 + (i % 2) * 9, j = 0; y < 800; y += jas ? 18 : 24, j++) {
        if (jas) art += j % 7 === 3 ? `<circle cx="${x}" cy="${y}" r="5" fill="#ff7a1a"/>` : `<ellipse cx="${x}" cy="${y}" rx="4.2" ry="6.5" fill="#fffdf4"/>`;
        else art += j % 8 === 5 ? `<ellipse cx="${x}" cy="${y}" rx="5" ry="10" fill="#4f8a2b" transform="rotate(25 ${x} ${y})"/>` : `<circle cx="${x}" cy="${y}" r="10" fill="${j % 2 ? '#ffb000' : '#ff7b00'}"/><circle cx="${x}" cy="${y}" r="4" fill="#e85d04"/>`;
      }
    }
  }
  art += `<circle cx="${inner}" cy="420" r="12" fill="none" stroke="${t.gold}" stroke-width="4"/>`;
  return `<svg viewBox="0 0 200 800" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="200" height="800" fill="${t.panel}"/>${art}<rect x="${side === 'l' ? 196 : 0}" width="4" height="800" fill="rgba(0,0,0,.35)"/></svg>`;
}

function coupleSVG(t) {
  let leaves = '';
  for (let x = 40; x <= 280; x += 16) leaves += `<path d="M${x} 46 l6 20 l6 -20z" fill="#3f8a3a"/>`;
  return `<svg class="couple" viewBox="0 0 320 270" role="img" aria-label="Illustration of the bride and groom under a wedding mandapam">
  <rect x="30" y="40" width="14" height="220" fill="${t.gold}"/><rect x="276" y="40" width="14" height="220" fill="${t.gold}"/>
  <path d="M24 44 Q160 -18 296 44" fill="none" stroke="${t.gold}" stroke-width="8"/>${leaves}
  <circle cx="160" cy="18" r="9" fill="${t.gold}"/>
  <ellipse cx="160" cy="262" rx="120" ry="8" fill="rgba(0,0,0,.25)"/>
  <!-- bride -->
  <path d="M100 150 Q96 205 82 258 L150 258 Q140 205 138 150z" fill="#c2183a"/>
  <path d="M100 150 L138 150 L146 210 Q120 190 104 196z" fill="#f2b51d" opacity=".85"/>
  <rect x="104" y="128" width="30" height="26" rx="8" fill="#7a1426"/>
  <circle cx="119" cy="108" r="17" fill="#c68b5e"/>
  <path d="M102 104 Q119 84 136 104 Q132 92 119 90 Q106 92 102 104z" fill="#1b0a0e"/>
  <circle cx="102" cy="112" r="9" fill="#1b0a0e"/><circle cx="96" cy="106" r="2.5" fill="#fff"/><circle cx="96" cy="113" r="2.5" fill="#fff"/><circle cx="99" cy="119" r="2.5" fill="#fff"/>
  <circle cx="121" cy="101" r="1.8" fill="#c2183a"/><path d="M113 112 q3 2 6 0 M123 112 q3 2 6 0" stroke="#1b0a0e" stroke-width="1.4" fill="none"/>
  <path d="M108 130 Q119 142 130 130" fill="none" stroke="#f2b51d" stroke-width="3"/>
  <!-- groom -->
  <path d="M182 150 L220 150 L224 258 L178 258z" fill="#fff8ec"/>
  <rect x="180" y="126" width="42" height="70" rx="10" fill="#f6e7c8"/>
  <path d="M186 128 L216 196" stroke="#f2b51d" stroke-width="7"/>
  <circle cx="201" cy="106" r="17" fill="#b5784c"/>
  <path d="M184 102 Q201 82 218 102 Q216 90 201 88 Q186 90 184 102z" fill="#1b0a0e"/>
  <path d="M201 92 v9" stroke="#c2183a" stroke-width="2.4"/><path d="M193 110 q3 2 6 0 M203 110 q3 2 6 0" stroke="#1b0a0e" stroke-width="1.4" fill="none"/>
  <!-- garland between them -->
  <path d="M134 158 Q160 196 186 158" fill="none" stroke="#fffdf4" stroke-width="6" stroke-dasharray="1 7" stroke-linecap="round"/>
  <path d="M134 158 Q160 192 186 158" fill="none" stroke="#ff7b00" stroke-width="3" stroke-dasharray="1 9" stroke-linecap="round"/>
</svg>`;
}

// ---------- petals ----------
function petals(canvas, colors) {
  const ctx = canvas.getContext('2d');
  let w, h, raf, ps = [], t0 = performance.now();
  const size = () => { const r = canvas.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1); w = r.width; h = r.height; canvas.width = w * dpr; canvas.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  size();
  const add = () => ps.push({ x: Math.random() * w, y: -20, s: 6 + Math.random() * 7, vy: 0.6 + Math.random() * 1.2, vx: -0.4 + Math.random() * 0.8, a: Math.random() * 6, va: -0.04 + Math.random() * 0.08, c: colors[(Math.random() * colors.length) | 0] });
  const step = now => {
    if (!canvas.isConnected) return;
    if (now - t0 < 9000 && ps.length < 70 && Math.random() < 0.5) add();
    ctx.clearRect(0, 0, w, h);
    ps = ps.filter(p => p.y < h + 30);
    for (const p of ps) {
      p.y += p.vy; p.x += p.vx + Math.sin(p.y / 40) * 0.4; p.a += p.va;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.ellipse(0, 0, p.s, p.s * 0.55, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    if (ps.length || now - t0 < 9000) raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
  return () => { cancelAnimationFrame(raf); ctx.clearRect(0, 0, w, h); };
}

// ---------- invitation ----------
function inviteHTML(c, o) {
  const t = tpl(o.template || c.template);
  const m = muhurtham(c);
  const events = [
    ['haldi', c.haldi && ist(c.haldi)], ['wedding', m], ['reception', c.reception && ist(c.reception)]
  ].filter(e => e[1] && !isNaN(e[1]));
  const story = String(c.story || '').split('\n').map(s => s.trim()).filter(Boolean);
  const end = new Date(m.getTime() + 3 * 3600e3);
  const title = `${c.brideEn} & ${c.groomEn} wedding`;
  const calUrl = `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${gcal(m)}/${gcal(end)}&location=${encodeURIComponent(c.venue + ', ' + c.address)}`;
  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.venue + ', ' + c.address)}`;
  return `<div class="inv${o.mini ? ' mini' : ''}" data-lang="${esc(c.lang)}" style="--t-bg:${t.bg};--t-ink:${t.ink};--t-gold:${t.gold}">
  <div class="scroll-y"><div class="body">
    <p class="bless rv te">${bi('blessing')}</p>
    ${o.guest ? `<p class="greet rv">${bi('dear', { g: o.guest })}</p>` : ''}
    ${coupleSVG(t)}
    <p class="names rv"><span class="te-only">${esc(c.brideTe)}<span class="amp">మరియు</span>${esc(c.groomTe)}</span></p>
    <p class="names-en rv">${esc(c.brideEn)} &amp; ${esc(c.groomEn)}</p>
    <p class="line rv"><span class="te te-only">${esc(D.s.invite.te)}</span><span class="en">${esc(D.s.invite.en)}</span></p>
    <div class="sec rv"><h3>${bi('muhurtham')}</h3>
      <p class="when"><b class="te-only">${esc(teDate(m))}</b><span class="te-only">${esc(teTime(m))}</span><span class="en">${esc(enDate(m))} · ${esc(enTime(m))}</span></p>
      <div class="cd" data-cd="${m.getTime()}">${['days', 'hours', 'mins', 'secs'].map(k => `<div><b>0</b><span>${bi(k)}</span></div>`).join('')}</div>
    </div>
    ${events.length > 1 ? `<div class="sec rv"><h3>${bi('events')}</h3><div class="ev">${events.map(([k, d]) => `<div><span><b>${bi(k)}</b><small>${esc(enDate(d))}</small></span><span>${esc(enTime(d))}</span></div>`).join('')}</div></div>` : ''}
    ${story.length ? `<div class="sec rv story"><h3>${bi('story')}</h3>${story.map(s => `<p>${esc(s)}</p>`).join('')}</div>` : ''}
    <div class="sec rv"><h3>${bi('venue')}</h3><p><b>${esc(c.venue)}</b><br>${esc(c.address)}</p>
      <div class="ibtns"><a class="ibtn" href="${mapUrl}" target="_blank" rel="noopener">${D.s.map.en}</a><a class="ibtn alt" href="${calUrl}" target="_blank" rel="noopener">${D.s.cal.en}</a></div></div>
    <div class="sec rv"><h3>${bi('rsvp')}</h3>
      <form class="rsvp">
        <input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" class="hp">
        <input name="name" required placeholder="Your name" aria-label="Your name" value="${esc(o.guest || '')}">
        <div class="yn"><label><input type="radio" name="coming" value="yes" checked>${bi('yes')}</label><label><input type="radio" name="coming" value="no">${bi('no')}</label></div>
        <input name="count" type="number" min="1" max="20" value="2" aria-label="Number of people coming" placeholder="How many people">
        <textarea name="msg" rows="2" placeholder="Blessings for the couple (optional)" aria-label="Message for the couple"></textarea>
        <button class="ibtn">${D.s.send.te} · ${D.s.send.en}</button>
      </form>
      <p class="done" hidden></p></div>
    <div class="sec rv"><p>${bi('scan')}</p><div class="qr"></div></div>
    <p class="made rv">${bi('await')}<br><br>Made with PelliVerse</p>
  </div></div>
  <canvas class="petals" aria-hidden="true"></canvas>
  <div class="doors"><div class="door l">${doorSVG(t, 'l')}</div><div class="door r">${doorSVG(t, 'r')}</div></div>
  <button class="openbtn" type="button">${esc(D.s.open.te)}<small>${esc(D.s.open.en)}</small></button>
</div>`;
}

// Mounts an invitation into a container and returns controls.
function mountInvite(el, c, o = {}) {
  if (el._stop) el._stop();
  el.innerHTML = inviteHTML(c, o);
  const inv = el.firstElementChild, doors = inv.querySelector('.doors'), btn = inv.querySelector('.openbtn');
  const [l, r] = doors.children, t = tpl(o.template || c.template);
  let stopPetals = () => {}, anims = [], timer;
  const q = inv.querySelector('.qr');
  try { const qr = qrcode(0, 'M'); qr.addData(o.url || inviteUrl(c, o.guest)); qr.make(); q.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }); } catch { q.textContent = o.url || inviteUrl(c, o.guest); }

  const show = () => { inv.classList.add('shown'); stopPetals = reduce ? () => {} : petals(inv.querySelector('canvas'), t.petal); };
  const open = () => {
    btn.hidden = true;
    if (reduce) { doors.hidden = true; show(); return; }
    const opt = { duration: 1900, easing: 'cubic-bezier(.65,.02,.3,1)', fill: 'forwards' };
    anims = [l.animate([{ transform: 'rotateY(0)' }, { transform: 'rotateY(-104deg)' }], opt), r.animate([{ transform: 'rotateY(0)' }, { transform: 'rotateY(104deg)' }], opt),
      doors.animate([{ opacity: 1 }, { opacity: 1, offset: .7 }, { opacity: 0 }], { duration: 2300, fill: 'forwards' })];
    doors.classList.add('gone');
    timer = setTimeout(show, 900);
  };
  const reset = () => {
    clearTimeout(timer); anims.forEach(a => a.cancel()); anims = []; stopPetals();
    inv.classList.remove('shown'); doors.classList.remove('gone'); doors.hidden = false; btn.hidden = false;
    inv.querySelector('.scroll-y').scrollTop = 0;
  };
  const skip = () => { btn.hidden = true; doors.hidden = true; inv.classList.add('shown'); };
  btn.addEventListener('click', open);

  inv.querySelector('form.rsvp').addEventListener('submit', async e => {
    e.preventDefault();
    const form = e.target, btn = form.querySelector('button'), done = form.nextElementSibling;
    const f = new FormData(form), coming = f.get('coming') === 'yes';
    const entry = { name: String(f.get('name')).trim().slice(0, 80), coming, count: coming ? Math.max(1, Math.min(20, +f.get('count') || 1)) : 0, msg: String(f.get('msg')).trim().slice(0, 300) };
    if (o.live) {
      // Live invitation: the reply goes to the PelliVerse server.
      btn.disabled = true;
      try { await api('/api/rsvp', { couple: o.live.slug, guest: o.live.g || undefined, ...entry, website: f.get('website') || '' }); }
      catch (err) { done.textContent = err.message; done.hidden = false; btn.disabled = false; return; }
    } else {
      const list = store.get('pv.rsvps', []);
      list.push({ couple: coupleSlug(c), ...entry, at: new Date().toISOString() });
      store.set('pv.rsvps', list);
    }
    const wa = `https://wa.me/?text=${encodeURIComponent(coming ? `I'll be there for ${c.brideEn} and ${c.groomEn}'s wedding!` : `Sorry I can't make it to ${c.brideEn} and ${c.groomEn}'s wedding. Best wishes!`)}`;
    done.innerHTML = `<b>${esc(D.s.thanks.te)} ${esc(D.s.thanks.en)}</b><br>Your reply is saved. <a href="${wa}" target="_blank" rel="noopener">Also tell them on WhatsApp</a>`;
    done.hidden = false; form.hidden = true;
    onRsvp();
  });
  tick();
  el._stop = () => { reset(); };
  return { open, reset, skip };
}

// ---------- countdown ----------
function tick() {
  for (const el of document.querySelectorAll('[data-cd]')) {
    let s = Math.max(0, Math.floor((+el.dataset.cd - Date.now()) / 1000));
    const v = [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
    el.querySelectorAll('b').forEach((b, i) => { b.textContent = v[i]; });
  }
}
setInterval(tick, 1000);

// ---------- landing and studio (index.html) ----------
function bootApp() {
const icon = d => `<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="color:light-dark(#7a1426,#f2b51d)">${d}</svg>`;
const feats = [
  ['Cinematic opening', 'Temple doors, jasmine or marigold curtains open to falling petals.', '<path d="M8 34V12q12-9 24 0v22M20 7v27M14 21h2M24 21h2"/>'],
  ['Telugu and English', 'Every line in both languages, or just one if you prefer.', '<path d="M7 30l6-18 6 18M9 24h8"/><text x="22" y="29" font-size="15" fill="currentColor" stroke="none">అ</text>'],
  ['Live countdown', 'Days, hours and minutes to the muhurtham.', '<circle cx="20" cy="21" r="13"/><path d="M20 13v8l5 4M16 4h8"/>'],
  ['Directions in one tap', 'Opens the venue in Google Maps.', '<path d="M20 35s11-10 11-19a11 11 0 0 0-22 0c0 9 11 19 11 19z"/><circle cx="20" cy="16" r="4"/>'],
  ['RSVP with head count', 'Guests reply in seconds; you see who is coming.', '<rect x="7" y="7" width="26" height="26" rx="5"/><path d="M13 20l5 5 9-10"/>'],
  ['A link for every guest', 'Each guest is greeted by name.', '<circle cx="20" cy="13" r="6"/><path d="M8 34c1-7 6-11 12-11s11 4 12 11"/>'],
  ['QR code for printed cards', 'Print it on your card so elders can scan and open.', '<rect x="6" y="6" width="11" height="11"/><rect x="23" y="6" width="11" height="11"/><rect x="6" y="23" width="11" height="11"/><path d="M23 23h4v4h-4zM31 27v7h-4M23 34h0"/>'],
  ['Calendar reminder', 'Guests add the muhurtham to their calendar.', '<rect x="6" y="9" width="28" height="25" rx="4"/><path d="M6 17h28M13 5v7M27 5v7"/>']
];
$('feat').innerHTML = feats.map(([b, s, p]) => `<div>${icon(p)}<span><b>${b}</b><span>${s}</span></span></div>`).join('');
$('tpls').innerHTML = D.templates.map(t => `<article class="tpl"><div class="art">${doorSVG(t, 'l')}${doorSVG(t, 'r')}</div><div class="meta"><h3>${t.name}<small lang="te">${t.te}</small></h3><p>${t.blurb}</p><a class="btn maroon" href="#invite" data-tpl="${t.id}">Preview ${t.name}</a></div></article>`).join('');
$('prices').innerHTML = D.packages.map(p => `<div class="price${p.best ? ' best' : ''}">${p.best ? '<span class="tag">Most chosen</span>' : ''}<h3>${p.name}</h3><div class="amt">₹${p.price.toLocaleString('en-IN')}</div><ul>${p.items.map(i => `<li>${i}</li>`).join('')}</ul><button class="btn maroon" type="button" data-order="${p.id}">Order ${p.name}</button></div>`).join('');

let hero, heroLoop;
function startHero() {
  hero = mountInvite($('heroPhone'), cfg, { mini: true });
  clearInterval(heroLoop);
  const cycle = () => { hero.reset(); setTimeout(() => hero.open(), 1300); };
  if (reduce) { hero.skip(); return; }
  cycle(); heroLoop = setInterval(cycle, 10000);
}

// ---------- orders ----------
let orderPkg;
document.addEventListener('click', e => {
  const o = e.target.closest('[data-order]');
  if (o) {
    orderPkg = D.packages.find(p => p.id === o.dataset.order);
    $('oPkg').textContent = orderPkg.name; $('oPrice').textContent = `₹${orderPkg.price.toLocaleString('en-IN')}, paid once`;
    $('orderForm').hidden = false; $('orderDone').hidden = true; $('oDate').value ||= cfg.date; $('oErr').textContent = '';
    $('oFine').textContent = live.payments ? 'Next, pay by UPI, card or net banking in the Razorpay window.' : 'Demo: this saves your request in this browser only. On the live site, payment by UPI or card opens here.';
    $('oDoneText').textContent = 'Your order request is saved in this browser. Nothing was charged.';
    $('orderDlg').showModal();
  }
  const tp = e.target.closest('[data-tpl]'); if (tp) { previewTpl = tp.dataset.tpl; previewGuest = null; }
  const go = e.target.closest('[data-go]'); if (go) { e.preventDefault(); if (location.hash !== '#home') location.hash = 'home'; setTimeout(() => $(go.dataset.go).scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }), 30); }
});
$('orderForm').addEventListener('submit', async e => {
  if (e.submitter?.value !== 'ok') return;
  e.preventDefault();
  const form = { package: orderPkg.id, name: $('oName').value.trim().slice(0, 80), phone: $('oPhone').value.trim().slice(0, 20), weddingDate: $('oDate').value, note: $('oNote').value.trim().slice(0, 300) };
  const err = $('oErr'); err.textContent = '';
  if (live.payments) {
    e.submitter.disabled = true;
    try { await payLive(orderPkg, form); $('oDoneText').textContent = 'Payment received. We will message you on WhatsApp within a day to collect your details.'; }
    catch (x) { err.textContent = x.message; e.submitter.disabled = false; return; }
    e.submitter.disabled = false;
  } else {
    const list = store.get('pv.orders', []);
    list.push({ pkg: orderPkg.name, price: orderPkg.price, name: form.name, phone: form.phone, date: form.weddingDate, note: form.note, at: new Date().toISOString() });
    store.set('pv.orders', list);
  }
  e.target.reset(); e.target.hidden = true; $('orderDone').hidden = false; renderOrders();
});
$('oClose').addEventListener('click', () => $('orderDlg').close());

// ---------- studio ----------
const FIELDS = ['lang', 'brideEn', 'brideTe', 'groomEn', 'groomTe', 'date', 'time', 'haldi', 'reception', 'venue', 'address', 'story', 'guests'];
$('tpick').innerHTML = D.templates.map(t => `<label><input type="radio" name="tpl" value="${t.id}" style="--sw:${t.bg}">${t.name}</label>`).join('');
function fillForm() {
  FIELDS.forEach(k => { $(k).value = cfg[k] ?? ''; });
  document.querySelectorAll('[name=tpl]').forEach(r => { r.checked = r.value === cfg.template; });
}
let studio, deb;
function renderStudio(play) {
  studio = mountInvite($('studioPhone'), cfg, { mini: true, guest: guestList(cfg)[0] });
  play ? setTimeout(() => studio.open(), 250) : studio.skip();
  renderGuests(); renderRsvps(); renderOrders();
}
$('cfg').addEventListener('input', e => {
  if (e.target.name === 'tpl') cfg.template = e.target.value; else if (FIELDS.includes(e.target.id)) cfg[e.target.id] = e.target.value;
  saveCfg(); clearTimeout(deb); deb = setTimeout(() => renderStudio(e.target.name === 'tpl'), 250);
});
$('play').addEventListener('click', () => { studio.reset(); setTimeout(() => studio.open(), 150); });
$('reset').addEventListener('click', () => { cfg = Object.assign({}, D.sample); saveCfg(); fillForm(); renderStudio(true); });

function renderGuests() {
  const gs = guestList(cfg);
  $('glinks').innerHTML = gs.length ? `<div class="glist">${gs.map((g, i) => `<div class="gitem"><span><b>${esc(g)}</b><br><code>${esc(inviteUrl(cfg, g))}</code></span><span class="row"><a class="btn small maroon" href="#invite" data-guest="${i}">Preview</a><button class="btn small line" type="button" data-copy="${i}">Copy WhatsApp message</button></span></div>`).join('')}</div>` : '<p class="empty">Add guest names in the form to make personal links.</p>';
}
$('glinks').addEventListener('click', async e => {
  const p = e.target.closest('[data-guest]'); if (p) { previewGuest = guestList(cfg)[+p.dataset.guest]; previewTpl = null; }
  const c = e.target.closest('[data-copy]'); if (!c) return;
  const g = guestList(cfg)[+c.dataset.copy], m = muhurtham(cfg);
  const msg = `ప్రియమైన ${g} గారికి,\nమా పెళ్లికి మిమ్మల్ని ఆహ్వానిస్తున్నాము.\n\nDear ${g}, ${cfg.brideEn} and ${cfg.groomEn} invite you to their wedding on ${enDate(m)}.\nOpen your invitation: ${inviteUrl(cfg, g)}`;
  try { await navigator.clipboard.writeText(msg); $('copied').textContent = `Message for ${g} copied.`; } catch { $('copied').textContent = 'Copying is blocked here. The message is: ' + msg.replace(/\n/g, ' '); }
});
function renderRsvps() {
  const list = store.get('pv.rsvps', []).filter(r => r.couple === coupleSlug(cfg)).reverse();
  const yes = list.filter(r => r.coming);
  $('rsvps').innerHTML = list.length ? `<div class="stats"><span><b>${list.length}</b>replies</span><span><b>${yes.length}</b>coming</span><span><b>${yes.reduce((a, r) => a + r.count, 0)}</b>people expected</span></div>
  <div class="scroll"><table><thead><tr><th>Guest</th><th>Coming</th><th>People</th><th>Message</th></tr></thead><tbody>${list.map(r => `<tr><td>${esc(r.name)}</td><td>${r.coming ? 'Yes' : 'No'}</td><td>${r.count}</td><td>${esc(r.msg)}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="empty">No replies yet. Open the invitation and send an RSVP to see it here.</p>';
}
function renderOrders() {
  const list = store.get('pv.orders', []).reverse();
  $('orders').innerHTML = list.length ? `<div class="scroll"><table><thead><tr><th>Package</th><th>Name</th><th>Wedding</th><th>Saved</th></tr></thead><tbody>${list.map(o => `<tr><td>${esc(o.pkg)} · ₹${o.price}</td><td>${esc(o.name)}</td><td>${esc(o.date)}</td><td>${esc(new Date(o.at).toLocaleString('en-IN'))}</td></tr>`).join('')}</tbody></table></div>` : '<p class="empty">No orders yet. Use an Order button in the pricing section.</p>';
}

// ---------- routing ----------
function route() {
  const v = ['home', 'studio', 'invite'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
  for (const id of ['home', 'studio', 'invite']) $('v-' + id).hidden = id !== v;
  clearInterval(heroLoop);
  [$('heroPhone'), $('studioPhone'), $('fullInvite')].forEach(el => el._stop && el._stop());
  if (v === 'home') startHero();
  if (v === 'studio') { fillForm(); renderStudio(false); }
  if (v === 'invite') mountInvite($('fullInvite'), cfg, { template: previewTpl, guest: previewGuest });
  if (v !== 'home') scrollTo(0, 0);
  if (v !== 'invite') { previewTpl = null; previewGuest = null; }
}
addEventListener('hashchange', route);
onRsvp = renderRsvps;
route();
checkLive();
}

// ---------- live mode: talk to the PelliVerse Worker when it is there ----------
let live = { payments: false };
async function api(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong. Please try again.');
  return data;
}
async function checkLive() {
  try { const r = await fetch('/api/health', { cache: 'no-store' }); if (r.ok) live = await r.json(); } catch {}
}
function loadScript(src) {
  return new Promise((ok, fail) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => fail(new Error('The payment window did not load. Check your connection and try again.')); document.head.append(s); });
}
// Creates the order on the server, opens Razorpay Checkout, then confirms the payment on the server.
async function payLive(pkg, form) {
  const o = await api('/api/order', form);
  if (!window.Razorpay) await loadScript('https://checkout.razorpay.com/v1/checkout.js');
  return new Promise((done, fail) => {
    const rzp = new window.Razorpay({
      key: o.keyId, order_id: o.razorpayOrderId, amount: o.amount, currency: o.currency,
      name: 'PelliVerse', description: `${o.package} invitation`,
      prefill: { name: form.name, contact: form.phone },
      theme: { color: '#7a1426' },
      handler: r => api('/api/order/verify', r).then(done, fail),
      modal: { ondismiss: () => fail(new Error('Payment was not completed. You can try again.')) }
    });
    rzp.on('payment.failed', e => fail(new Error(e.error?.description || 'The payment failed. No money was taken, or it will be refunded by your bank.')));
    rzp.open();
  });
}

// ---------- guest invitation page (invite.html at /i/<couple>?g=<token>) ----------
async function bootInvite() {
  const el = $('fullInvite');
  const slug = (location.pathname.match(/^\/i\/([a-z0-9-]+)/) || [])[1];
  const g = new URLSearchParams(location.search).get('g');
  try {
    const res = await fetch(`/c/${slug}.json${g ? '?g=' + encodeURIComponent(g) : ''}`);
    if (!res.ok) throw new Error();
    const data = await res.json();
    const url = `${location.origin}/i/${slug}${g ? '?g=' + encodeURIComponent(g) : ''}`;
    mountInvite(el, { ...D.sample, guests: '', story: '', haldi: '', reception: '', ...data.config }, { guest: data.guest, live: { slug, g }, url });
  } catch {
    el.innerHTML = '<p class="missing">This invitation could not be found. Please check the link you were sent.</p>';
  }
}

if (window.PV_PAGE === 'invite') bootInvite(); else bootApp();
}
