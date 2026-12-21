/* OLYMPUS landing — real brain graph simulation (v0.2.2).
 * Uses window.OLY_BRAIN_DATA captured from the running app's /api/olympus/graph.
 * Pure / Medium / Wise / Addicted are simulations of curation states rendered
 * with the active theme's CSS variables. */
(function () {
  'use strict';
  var DATA = window.OLY_BRAIN_DATA;
  if (!DATA || !Array.isArray(DATA.nodes)) return;
  var canvas = document.getElementById('brain-sim');
  if (!canvas) return;
  var ctx = canvas.getContext('2d');
  var state = 'wise';
  var note = document.getElementById('brain-note');
  var buttons = [].slice.call(document.querySelectorAll('[data-brain-state]'));
  var W = 960, H = 540, DPR = 1;
  var reduced = false;
  try { reduced = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  function resize() {
    DPR = Math.min(2, window.devicePixelRatio || 1);
    var rect = canvas.getBoundingClientRect();
    var cw = Math.max(320, rect.width || W);
    var ch = Math.max(220, Math.round(cw * H / W));
    canvas.width = Math.round(cw * DPR);
    canvas.height = Math.round(ch * DPR);
    canvas.style.height = ch + 'px';
    W = cw; H = ch;
  }
  resize();
  window.addEventListener('resize', function () { resize(); draw(0); });

  function hash(str) {
    var h = 2166136261;
    for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0) / 4294967295;
  }
  function css(name, fallback) {
    try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback; } catch (e) { return fallback; }
  }
  var nodes = DATA.nodes;
  var links = DATA.links;
  var byId = {};
  nodes.forEach(function (n) { byId[n.id] = n; });
  var gods = nodes.filter(function (n) { return n.type === 'god'; });
  var skills = nodes.filter(function (n) { return n.type === 'skill'; });
  var knowledge = nodes.filter(function (n) { return n.type === 'knowledge'; });
  var instincts = nodes.filter(function (n) { return n.type === 'instinct'; });

  // Deterministic layout: concentric rings by type, angle seeded by node id.
  function layout(list) {
    var pos = {};
    var rings = { god: { r: 0.24, nodes: gods }, skill: { r: 0.43, nodes: skills }, knowledge: { r: 0.62, nodes: knowledge }, instinct: { r: 0.82, nodes: instincts } };
    Object.keys(rings).forEach(function (type) {
      var ring = rings[type];
      var arr = ring.nodes;
      arr.forEach(function (n, i) {
        var base = (i / Math.max(1, arr.length)) * Math.PI * 2;
        var jitter = (hash(n.id) - 0.5) * (type === 'god' ? 0.15 : 0.5);
        var rr = ring.r + (hash(n.id + 'r') - 0.5) * (type === 'god' ? 0.04 : 0.12);
        pos[n.id] = { x: Math.cos(base + jitter) * rr, y: Math.sin(base + jitter) * rr, a: base };
      });
    });
    return pos;
  }
  var POS = layout(nodes);

  function visibleSet(st) {
    var set = {};
    gods.forEach(function (n) { set[n.id] = true; });
    if (st === 'pure') {
      skills.slice(0, 9).forEach(function (n) { set[n.id] = true; });
      knowledge.slice(0, 3).forEach(function (n) { set[n.id] = true; });
    } else if (st === 'medium') {
      skills.slice(0, 18).forEach(function (n) { set[n.id] = true; });
      knowledge.slice(0, 22).forEach(function (n) { set[n.id] = true; });
      instincts.slice(0, 10).forEach(function (n) { set[n.id] = true; });
    } else {
      nodes.forEach(function (n) { set[n.id] = true; });
    }
    return set;
  }

  function palette() {
    return {
      bg: css('--bg', '#080B12'),
      gold: css('--gold', '#D4A574'),
      gold2: css('--gold2', '#E9CDA6'),
      cyan: css('--cyn', '#6BAEB5'),
      purple: css('--pur', '#9B7BAE'),
      green: css('--grn', '#7BAE8E'),
      red: css('--red', '#C4756A'),
      dim: css('--dim', '#8A93A6'),
    };
  }

  function draw(t) {
    var p = palette();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.46;
    // subtle rings
    ctx.save();
    ctx.strokeStyle = p.gold; ctx.globalAlpha = 0.08; ctx.lineWidth = 1;
    [0.3, 0.5, 0.72, 0.92].forEach(function (k) { ctx.beginPath(); ctx.arc(cx, cy, R * k, 0, Math.PI * 2); ctx.stroke(); });
    ctx.restore();

    var set = visibleSet(state);
    var positions = {};
    Object.keys(set).forEach(function (id) {
      var n = byId[id];
      if (!n) return;
      var base = POS[id] || { x: 0, y: 0 };
      var wobble = reduced ? 0 : Math.sin(t * 0.00035 + (POS[id] ? POS[id].a : 0)) * 0.012;
      positions[id] = { x: cx + (base.x + wobble) * R, y: cy + (base.y + wobble * 0.6) * R };
    });

    // real links
    ctx.save();
    ctx.lineWidth = 1;
    links.forEach(function (l) {
      if (!set[l.source] || !set[l.target] || !positions[l.source] || !positions[l.target]) return;
      var a = positions[l.source], b = positions[l.target];
      var strong = l.type === 'delegates' || l.source.indexOf('god:') === 0;
      ctx.strokeStyle = strong ? p.gold : p.cyan;
      ctx.globalAlpha = state === 'pure' ? 0.28 : strong ? 0.34 : 0.13;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      ctx.quadraticCurveTo(mx + (cy - my) * 0.18, my + (mx - cx) * 0.18, b.x, b.y);
      ctx.stroke();
    });
    ctx.restore();

    // addicted: simulated noise (uncurated overload)
    if (state === 'addicted') {
      ctx.save();
      var noise = [];
      for (var i = 0; i < 90; i++) {
        var ang = hash('n' + i) * Math.PI * 2;
        var rad = (0.2 + hash('r' + i) * 0.78) * R;
        noise.push({ x: cx + Math.cos(ang + t * 0.00002) * rad, y: cy + Math.sin(ang + t * 0.00002) * rad });
      }
      ctx.strokeStyle = p.red; ctx.globalAlpha = 0.12; ctx.lineWidth = 0.8;
      for (var k = 0; k < 120; k++) {
        var n1 = noise[Math.floor(hash('a' + k) * noise.length)];
        var n2 = noise[Math.floor(hash('b' + k) * noise.length)];
        ctx.beginPath(); ctx.moveTo(n1.x, n1.y); ctx.lineTo(n2.x, n2.y); ctx.stroke();
      }
      noise.forEach(function (q, idx) {
        ctx.globalAlpha = 0.35 + 0.3 * Math.abs(Math.sin(t * 0.001 + idx));
        ctx.fillStyle = p.red;
        ctx.beginPath(); ctx.arc(q.x, q.y, 1.6 + hash('s' + idx) * 1.6, 0, Math.PI * 2); ctx.fill();
      });
      ctx.restore();
    }

    // nodes
    Object.keys(set).forEach(function (id) {
      var n = byId[id]; var q = positions[id]; if (!n || !q) return;
      var color = n.type === 'god' ? p.gold : n.type === 'skill' ? p.cyan : n.type === 'knowledge' ? p.purple : p.green;
      var r = n.type === 'god' ? 6.2 : n.type === 'skill' ? 3.2 : n.type === 'knowledge' ? 2.4 : 2.0;
      if (state === 'pure' && n.type === 'knowledge') r = 2.2;
      ctx.save();
      if (n.type === 'god') {
        ctx.shadowColor = color; ctx.shadowBlur = 18;
        ctx.globalAlpha = 0.18; ctx.fillStyle = color; ctx.beginPath(); ctx.arc(q.x, q.y, 14, 0, Math.PI * 2); ctx.fill();
        ctx.shadowBlur = 0;
      }
      ctx.globalAlpha = state === 'addicted' && n.type === 'instinct' ? 0.55 : 0.92;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      if (n.type === 'god') {
        ctx.save();
        ctx.fillStyle = p.gold2 || p.gold; ctx.font = '600 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        var pa = POS[id] ? POS[id].a : 0;
        ctx.textAlign = Math.cos(pa) >= 0 ? 'left' : 'right'; ctx.globalAlpha = 0.9;
        ctx.fillText(String(n.name || '').slice(0, 14), q.x + Math.cos(pa) * 10, q.y + Math.sin(pa) * 10 + 3);
        ctx.restore();
      }
    });

    // center mark
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = p.gold; ctx.globalAlpha = 0.55; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 0.14; ctx.fillStyle = p.gold; ctx.beginPath(); ctx.arc(0, 0, 17, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function loop(t) {
    draw(t || 0);
    if (!reduced) requestAnimationFrame(loop);
  }

  function setState(st) {
    state = st;
    buttons.forEach(function (b) {
      var on = b.getAttribute('data-brain-state') === st;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (note) {
      var key = 'brain_note_' + st;
      note.setAttribute('data-i18n', key);
      var v = '';
      try { v = window.OLY_I18N ? window.OLY_I18N.t(key) : ''; } catch (e) {}
      if (v) note.textContent = v;
    }
    draw(performance.now ? performance.now() : 0);
  }

  buttons.forEach(function (b) {
    b.addEventListener('click', function () { setState(b.getAttribute('data-brain-state')); });
  });
  var compact = document.getElementById('brain-compact');
  if (compact) compact.addEventListener('click', function () {
    setState('wise');
    if (note) {
      note.setAttribute('data-i18n', 'brain_note_compact');
      var v = ''; try { v = window.OLY_I18N ? window.OLY_I18N.t('brain_note_compact') : ''; } catch (e) {}
      if (v) note.textContent = v;
      setTimeout(function () { if (note.getAttribute('data-i18n') === 'brain_note_compact') setState('wise'); }, 2400);
    }
  });

  window.addEventListener('oly:theme', function () { draw(performance.now ? performance.now() : 0); });
  setState('wise');
  if (!reduced) requestAnimationFrame(loop);
})();
