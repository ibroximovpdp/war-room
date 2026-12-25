/* =========================================================
   battle.js — battle simulation (vanilla JS)
   >>> To plug in real ML results: replace ORDERS stats with
   >>> metrics from your model (accuracy, speed, robustness 0..1).
   ========================================================= */
(() => {
  const q = (s) => document.querySelector(s);

  // Order stats, all 0..1. Replace with real model metrics later.
  const ORDERS = {
    lancers:  { name: 'Temir Qalqonlar',  accuracy: 0.78, speed: 0.40, endurance: 0.90 },
    archers:  { name: 'Qizil Kamonchilar', accuracy: 0.62, speed: 0.90, endurance: 0.40 },
    paladins: { name: 'Oltin Paladinlar',  accuracy: 0.88, speed: 0.50, endurance: 0.75 },
  };

  const canvas = q('#battleCanvas');
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  const ORIGIN_X = 95;

  let targets = [], arrows = [], running = false;

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const selectedKey = () => document.querySelector('input[name=order]:checked').value;

  /* ---------- stats (order + training slider) ---------- */
  function currentStats() {
    const o = ORDERS[selectedKey()];
    const train = +q('#training').value / 100;
    return {
      accuracy: clamp(o.accuracy + train * 0.10, 0, 0.98),
      speed: o.speed,
      endurance: clamp(o.endurance + train * 0.05, 0, 0.98),
    };
  }
  function setShield(id, v) {
    const el = q(id);
    el.style.setProperty('--value', Math.round(v * 100));
    el.querySelector('b').textContent = Math.round(v * 100) + '%';
  }
  function refreshShields() {
    const s = currentStats();
    setShield('#shieldAccuracy', s.accuracy);
    setShield('#shieldSpeed', s.speed);
    setShield('#shieldEndure', s.endurance);
  }

  /* ---------- targets: 24 enemies (25% elite) + 6 peasants ---------- */
  function buildTargets() {
    const slots = [];
    for (let c = 0; c < 6; c++)
      for (let r = 0; r < 5; r++)
        slots.push({ x: 470 + c * 52 + rnd(-6, 6), y: 50 + r * 75 + rnd(-8, 8) });
    slots.sort(() => Math.random() - 0.5);
    targets = slots.map((p, i) => ({
      ...p,
      kind: i < 6 ? 'peasant' : (i < 12 ? 'elite' : 'enemy'),
      state: 'alive', // alive | dead
      t: 0,
    }));
  }

  /* ---------- drawing ---------- */
  const ICON = { enemy: '👹', elite: '🐉', peasant: '🧑‍🌾' };

  function draw() {
    ctx.clearRect(0, 0, W, H);
    ctx.font = '30px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const t of targets) {
      if (t.state === 'alive') ctx.fillText(ICON[t.kind], t.x, t.y);
      else if (t.t > 0) {
        ctx.globalAlpha = t.t;
        ctx.fillText(t.kind === 'peasant' ? '💀' : '💥', t.x, t.y);
        ctx.globalAlpha = 1;
      }
    }
    for (const a of arrows) {
      const k = clamp((performance.now() - a.start) / a.dur, 0, 1);
      const x = a.x0 + (a.x1 - a.x0) * k, y = a.y0 + (a.y1 - a.y0) * k;
      const ang = Math.atan2(a.y1 - a.y0, a.x1 - a.x0);
      ctx.save();
      ctx.translate(x, y); ctx.rotate(ang);
      ctx.strokeStyle = a.hit ? '#2b1b0e' : 'rgba(43,27,14,.5)';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(-26, 0); ctx.lineTo(0, 0); ctx.stroke();
      ctx.fillStyle = '#8b1a1a';
      ctx.beginPath(); ctx.moveTo(8, 0); ctx.lineTo(-4, -5); ctx.lineTo(-4, 5); ctx.fill();
      ctx.restore();
    }
  }

  /* ---------- log / progress ---------- */
  function log(msg) {
    const li = document.createElement('li');
    li.textContent = msg;
    const ul = q('#battleLog');
    ul.prepend(li);
    while (ul.children.length > 30) ul.lastChild.remove();
  }
  function setProgress(p) {
    const s = q('#swordProgress');
    s.style.setProperty('--value', Math.round(p * 100));
    s.setAttribute('aria-valuenow', Math.round(p * 100));
  }

  /* ---------- the battle ---------- */
  function startBattle() {
    if (running) return;
    running = true;
    q('#btnStart').disabled = true;
    q('#battleLog').innerHTML = '';
    buildTargets();
    arrows = [];

    const s = currentStats();
    const shots = +q('#troops').value;
    const interval = clamp(5000 / shots, 40, 250) * (1.3 - s.speed * 0.7);
    const flight = 900 - s.speed * 600;
    const stat = { fired: 0, enemyHits: 0, friendly: 0, misses: 0, kills: 0 };
    const totalEnemies = targets.filter(t => t.kind !== 'peasant').length;
    log(`${ORDERS[selectedKey()].name} jangga kirdi! ${shots} ta o'q tayyor.`);

    function fire() {
      const alive = targets.filter(t => t.state === 'alive' && t.kind !== 'peasant');
      if (stat.fired >= shots || alive.length === 0) return finish();

      const tgt = alive[Math.floor(Math.random() * alive.length)];
      // Elite enemies are "unexpected" types — endurance decides how well we cope
      const p = tgt.kind === 'elite' ? s.accuracy * (0.5 + 0.5 * s.endurance) : s.accuracy;
      const y0 = rnd(50, H - 50);
      const roll = Math.random();
      let a;

      if (roll < p) {
        a = { x1: tgt.x, y1: tgt.y, hit: true, target: tgt, kind: 'enemy' };
      } else {
        const peasants = targets.filter(t => t.state === 'alive' && t.kind === 'peasant');
        if (peasants.length && Math.random() < (1 - s.endurance) * 0.6) {
          const pe = peasants[Math.floor(Math.random() * peasants.length)];
          a = { x1: pe.x, y1: pe.y, hit: true, target: pe, kind: 'friendly' };
        } else {
          a = { x1: tgt.x + 150, y1: tgt.y + rnd(-60, 60), hit: false, kind: 'miss' };
        }
      }
      Object.assign(a, { x0: ORIGIN_X, y0, start: performance.now(), dur: flight });
      arrows.push(a);
      stat.fired++;
      setProgress(stat.fired / Math.min(shots, 9999));

      setTimeout(() => {
        if (a.kind === 'enemy') {
          a.target.state = 'dead'; a.target.t = 1; stat.enemyHits++; stat.kills++;
          if (a.target.kind === 'elite') log('🐉 Elita dushman yiqitildi!');
        } else if (a.kind === 'friendly') {
          a.target.state = 'dead'; a.target.t = 1; stat.friendly++;
          log('🧑‍🌾 Voy! O\'z fuqaromiz urildi...');
        } else {
          stat.misses++;
        }
        arrows = arrows.filter(x => x !== a);
      }, flight);

      setTimeout(fire, interval);
    }

    function finish() {
      setTimeout(() => { // let last arrows land
        const hits = stat.enemyHits + stat.friendly;
        showReport({
          accuracy: stat.fired ? hits / stat.fired : 0,
          precision: hits ? stat.enemyHits / hits : 0,
          winRate: stat.kills / totalEnemies,
          stat, shots,
        });
        running = false;
        q('#btnStart').disabled = false;
      }, flight + 400);
    }

    fire();
  }

  /* ---------- Royal Report ---------- */
  function showReport(r) {
    const pct = (v) => Math.round(v * 100) + '%';
    q('#repAccuracy').textContent = pct(r.accuracy);
    q('#repPrecision').textContent = pct(r.precision);
    q('#repWinRate').textContent = pct(r.winRate);

    const name = ORDERS[selectedKey()].name;
    const won = r.winRate >= 0.7;
    q('#repStory').textContent =
      `${name} ${r.shots} ta o'q otdi. ${r.stat.kills} ta dushman yiqildi, ` +
      `${r.stat.misses} ta o'q havoga ketdi` +
      (r.stat.friendly ? `, ${r.stat.friendly} ta o'z fuqaromiz esa behuda qurbon bo'ldi` : '') + '. ' +
      (won ? "Qal'a omon! Xalq sizni olqishlaydi, Janobi Oliylari." :
             "Qal'a xavf ostida… Ordenni yoki o'qitishni qayta ko'rib chiqing.");
    q('#reportOverlay').hidden = false;
  }

  /* ---------- wiring ---------- */
  q('#btnStart').addEventListener('click', startBattle);
  document.querySelectorAll('input[name=order]').forEach(i => i.addEventListener('change', refreshShields));
  q('#training').addEventListener('input', refreshShields);

  (function loop() { draw(); // fade death markers
    targets.forEach(t => { if (t.state === 'dead' && t.t > 0) t.t = Math.max(0, t.t - 0.004); });
    requestAnimationFrame(loop); })();

  buildTargets();
  refreshShields();
})();
