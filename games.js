/* ================= تبويب «العب» — تلات ألعاب على نفس بنك الكلمات =================
   قاعدة واحدة: كل إجابة بتعدي على grade() زي أي مسار تاني في المنصة،
   فالصندوق المتباعد ودفتر الأخطاء والنقاط والستريك بيتحركوا من اللعب نفسه.
   مفيش canvas خالص: كل حاجة DOM عشان مسحة الأرقام العربي-هندي تشتغل. */
const GAMES = {
  match: { name: 'المطابقة', ico: 'grid', family: 'word', line: '٤ كلمات و٤ معاني مبعترين — دوس الكلمة وبعدها معناها', dur: 'جولة قصيرة', tint: 'violet' },
  rain: { name: 'الكلمات بتنزل', ico: 'bolt', family: 'word', line: 'الكلمة بتنزل من فوق — دوس معناها قبل ما تعدّي الخط الأحمر', dur: 'دقيقتين', tint: 'sky' },
  boss: { name: 'معركة الزعيم', ico: 'shield', family: 'word', modes: false, line: 'كل إجابة صح ضربة للزعيم — ٣ قلوب ومعركة', dur: '٥ دقايق', tint: 'rose' },
  /* ===== ألعاب المهارات — مفيش كلمة لوحدها في أي سؤال ===== */
  gq: { name: 'القاعدة بسرعة', ico: 'brain', family: 'skill', modes: false, skill: 'grammar', line: 'جملة ناقصة و٤ اختيارات — ١٢ ثانية للسؤال', dur: '٣ دقايق', tint: 'violet' },
  ls: { name: 'اسمع واختار', ico: 'vol', family: 'skill', modes: false, skill: 'listen', line: 'تسمع الجملة وتختار المكتوب الصح من ٤', dur: '٣ دقايق', tint: 'sky' },
  ord: { name: 'رتّب الجملة', ico: 'layers', family: 'skill', modes: false, skill: 'writing', line: 'كلمات مبعترة — دوس بالترتيب الصح في ٤٥ ثانية', dur: '٣ دقايق', tint: 'mint' },
  rd: { hidden: 1, name: 'اقرأ واختار', ico: 'book', family: 'skill', modes: false, skill: 'reading', line: 'تقرا نص قصير وتختار الجملة اللي فيه', dur: '٣ دقايق', tint: 'amber' },
  /* ===== ألعاب زيادة ===== */
  ml: { name: 'الكلمة الناقصة', ico: 'grid', family: 'word', modes: false, line: 'حرفين ناقصين — دوّر عليهم من شبكة الحروف', dur: 'دقيقتين', tint: 'violet' },
  ph: { name: 'صيّاد الأزواج', ico: 'layers', family: 'word', modes: false, line: '٨ كروت مقلوبة — لمّ ٤ أزواج في ٦٠ ثانية', dur: 'دقيقة', tint: 'mint' },
  ss: { name: 'الأصوات المتشابهة', ico: 'vol', family: 'skill', modes: false, skill: 'pron', line: 'تسمع كلمة وتختار المكتوب الصح من ٤', dur: 'دقيقتين', tint: 'sky' },
  sg: { name: 'الجملة الناقصة', ico: 'brain', family: 'skill', modes: false, skill: 'grammar', line: 'جملة فيها فراغ و٤ اختيارات — ١٢ ثانية', dur: '٣ دقايق', tint: 'rose' }
};
function gameFamily(k) { return (GAMES[k] && GAMES[k].family) || 'word'; }
function gzIco(n, sz) { return (typeof IC !== 'undefined' && IC[n]) ? IC[n] : ico(n, sz || 22); }
/* ===== b349: الحركة والصوت — مولّدة في الكود، وفي وضع خفيف للموبايل الضعيف ===== */
const GZFX = { lite: null, noise: null, live: 0 };
function gzLite() {
  if (GZFX.lite !== null) return GZFX.lite;
  let lite = false;
  try {
    if (S.perf === 'full') lite = false;
    else if (S.perf === 'lite') lite = true;
    else {
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) lite = true;
      if (Number(navigator.deviceMemory) && Number(navigator.deviceMemory) <= 2) lite = true;
    }
  } catch (e) {}
  GZFX.lite = lite;
  return lite;
}
function gzNoiseBuf() {
  if (GZFX.noise) return GZFX.noise;
  try {
    const AC2 = AC || (AC = new (window.AudioContext || window.webkitAudioContext)());
    const n = Math.floor(AC2.sampleRate * 0.9);
    const b = AC2.createBuffer(1, n, AC2.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    GZFX.noise = b;
    return b;
  } catch (e) { return null; }
}
/* الأصوات الجديدة: انفجار · ضربة · موت الزعيم · كومبو · موجة */
function gzSnd(kind) {
  if (!S.sound) return;
  if (gzLite() && kind !== 'boom' && kind !== 'ok' && kind !== 'no') return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    if (GZFX.live >= 3) return;            /* سقف ٣ أصوات في نفس اللحظة */
    GZFX.live++;
    setTimeout(() => { GZFX.live = Math.max(0, GZFX.live - 1); }, 400);
    const t = AC.currentTime;
    const noise = (dur, cut, gain) => {
      const b = gzNoiseBuf(); if (!b) return;
      const src = AC.createBufferSource(); src.buffer = b;
      const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut;
      const g = AC.createGain(); g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(f); f.connect(g); g.connect(AC.destination);
      src.start(t); src.stop(t + dur);
    };
    const osc = (type, f0, f1, dur, gain) => {
      const o = AC.createOscillator(), g = AC.createGain();
      o.type = type; o.frequency.setValueAtTime(f0, t);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(AC.destination);
      o.start(t); o.stop(t + dur);
    };
    if (kind === 'boom') { noise(0.18, 1200, 0.12); osc('sine', 80, 60, 0.22, 0.1); }
    else if (kind === 'hit') { osc('square', 150, 120, 0.06, 0.08); noise(0.04, 900, 0.05); }
    else if (kind === 'die') { osc('sawtooth', 400, 60, 0.9, 0.12); noise(0.9, 900, 0.1); }
    else if (kind === 'combo') { const st = Math.min(7, (GZ && GZ.combo) || 1); osc('sine', 680 * Math.pow(2, st / 12), 0, 0.15, 0.04); }
    else if (kind === 'wave') { osc('sine', 520, 0, 0.1, 0.04); setTimeout(() => { try { tone(660, 0.1); } catch (e) {} }, 100); setTimeout(() => { try { tone(820, 0.1); } catch (e) {} }, 200); }
    else if (kind === 'ok') { osc('sine', 680, 0, 0.11, 0.045); setTimeout(() => { try { tone(920, 0.13); } catch (e) {} }, 85); }
    else if (kind === 'no') { osc('sawtooth', 190, 120, 0.2, 0.035); }
  } catch (e) {}
}
/* ٨ جزيئات بس، وتتشال بعد الأنيميشن */
function gzBurst(host, color, n) {
  if (!host || gzLite()) return;
  const count = n || 8;
  for (let i = 0; i < count; i++) {
    const d = document.createElement('i');
    d.className = 'gzjx';
    const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
    const r = 40 + Math.random() * 30;
    d.style.setProperty('--dx', Math.round(Math.cos(a) * r) + 'px');
    d.style.setProperty('--dy', Math.round(Math.sin(a) * r) + 'px');
    d.style.background = color || 'var(--violet)';
    d.style.animationDelay = Math.round(Math.random() * 40) + 'ms';
    host.appendChild(d);
    d.addEventListener('animationend', () => { try { d.remove(); } catch (e) {} });
  }
}
function gzShake(el) {
  if (!el || gzLite()) return;
  el.classList.add('gzshake');
  setTimeout(() => { try { el.classList.remove('gzshake'); } catch (e) {} }, 200);
}
/* ===== b351: الزعيم وحش حقيقي بـSVG =====
   جسم له كتلة، دراعات بمخالب، قرون، عينين شريرين، وفم بأسنان.
   ٣ حالات تتشاف من بعيد: صاحي (هادي) · مضروب (فلاش + ارتداد) · غاضب تحت ٣٠٪ (لون وشكل).
   الدرع بيتطاير لما الصحة تخلص، وبعدها ينهار. */
function gzBossSvg(pct) {
  const angry = pct <= 30;
  return `<div class="gzbwrap ${angry ? 'angry' : ''}" id="gzbwrap">
    <svg class="gzboss" id="gzboss" viewBox="0 0 160 150" aria-hidden="true">
      <defs>
        <radialGradient id="gzAura" cx="50%" cy="45%" r="62%">
          <stop offset="0" stop-color="var(--rose,#E5484D)" stop-opacity=".38"/>
          <stop offset="1" stop-color="var(--rose,#E5484D)" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="gzBodyG" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" class="gzst1" stop-color="#6D5BD0"/>
          <stop offset="1" class="gzst2" stop-color="#3B2A86"/>
        </linearGradient>
        <linearGradient id="gzArmG" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" class="gzst1" stop-color="#6D5BD0"/>
          <stop offset="1" class="gzst2" stop-color="#2E2069"/>
        </linearGradient>
      </defs>
      <ellipse class="gzaura" cx="80" cy="80" rx="74" ry="66" fill="url(#gzAura)"/>
      <!-- دراعات -->
      <g class="gzarm gzarmL">
        <path d="M34 74 q-20 6 -24 26 q-1 8 6 9 q7 1 9 -6 q4 -14 14 -18 z" fill="url(#gzArmG)"/>
        <path d="M12 104 l-7 8 l9 -1 l3 8 l5 -9 z" fill="#F5F2FF"/>
      </g>
      <g class="gzarm gzarmR">
        <path d="M126 74 q20 6 24 26 q1 8 -6 9 q-7 1 -9 -6 q-4 -14 -14 -18 z" fill="url(#gzArmG)"/>
        <path d="M148 104 l7 8 l-9 -1 l-3 8 l-5 -9 z" fill="#F5F2FF"/>
      </g>
      <!-- جسم -->
      <g class="gzbod">
        <path class="gzjelly" d="M80 22 q34 0 44 30 q10 30 -2 52 q-12 22 -42 22 q-30 0 -42 -22 q-12 -22 -2 -52 q10 -30 44 -30 z" fill="url(#gzBodyG)" stroke="#241756" stroke-width="3"/>
        <!-- قرون -->
        <path d="M46 34 q-10 -20 4 -26 q6 12 12 18 z" fill="#2E2069" stroke="#241756" stroke-width="2"/>
        <path d="M114 34 q10 -20 -4 -26 q-6 12 -12 18 z" fill="#2E2069" stroke="#241756" stroke-width="2"/>
        <!-- عيون شريرة -->
        <g class="gzeyes">
          <path class="gzbrow" d="M52 58 l22 7" stroke="#1A0F3D" stroke-width="6" stroke-linecap="round"/>
          <path class="gzbrow" d="M108 58 l-22 7" stroke="#1A0F3D" stroke-width="6" stroke-linecap="round"/>
          <ellipse class="gzeye" cx="64" cy="72" rx="12" ry="10" fill="#FFF"/>
          <ellipse class="gzeye" cx="96" cy="72" rx="12" ry="10" fill="#FFF"/>
          <circle class="gzpup" cx="64" cy="73" r="5.5" fill="#1A0F3D"/>
          <circle class="gzpup" cx="96" cy="73" r="5.5" fill="#1A0F3D"/>
          <circle class="gzglint" cx="62" cy="70" r="1.8" fill="#FFF"/>
          <circle class="gzglint" cx="94" cy="70" r="1.8" fill="#FFF"/>
        </g>
        <!-- فم بأسنان -->
        <path class="gzmaw" d="M56 98 q24 16 48 0 q-6 16 -24 16 q-18 0 -24 -16 z" fill="#2A0F2E"/>
        <path class="gzteeth" d="M60 99 l5 9 l5 -9 l5 9 l5 -9 l5 9 l5 -9 l5 9 l5 -9 l5 9 l5 -9" fill="none" stroke="#FFF" stroke-width="3.5" stroke-linejoin="round"/>
      </g>
      <!-- الدرع: بيتطاير لما الصحة تخلص -->
      <g class="gzshieldg" id="gzshieldg">
        <path d="M128 52 l16 7 v14 q0 15 -16 22 q-16 -7 -16 -22 v-14 z" fill="var(--violet,#5B34E8)" stroke="#241756" stroke-width="2.5"/>
        <path d="M128 60 l8 4 v9 q0 8 -8 12 q-8 -4 -8 -12 v-9 z" fill="#B9A9FF" opacity=".55"/>
      </g>
    </svg>
  </div>`;
}
let GZ = null;        /* الجولة الشغالة */
let GZ_T = null;      /* أي مؤقّت */
let GZ_R = 0;         /* requestAnimationFrame */
let GZ_LOCK = false;  /* قفل الإجابة اللي بعدها */

/* ---------- نتائج الألعاب (بتتخزن في نفس S) ---------- */
function gzData() {
  if (!S.games || typeof S.games !== 'object') S.games = {};
  Object.keys(GAMES).filter((k) => !GAMES[k].hidden).forEach((k) => {
    const d = S.games[k];
    if (!d || typeof d !== 'object') S.games[k] = { best: 0, plays: 0, at: 0 };
    if (typeof S.games[k].best !== 'number') S.games[k].best = 0;
    if (typeof S.games[k].plays !== 'number') S.games[k].plays = 0;
  });
  return S.games;
}
function gzSave(k, score) {
  /* b454: مفتاح لعبة مش موجود = سجل جديد بدل كراش */
  if (!gzData()[k]) S.games[k] = { best: 0, plays: 0, at: 0 };
  const d = gzData()[k];
  d.plays++;
  d.at = Date.now();
  if (score > (d.best || 0)) { d.best = score; try { save(); } catch (e) {} return true; }
  try { save(); } catch (e) {}
  return false;
}

/* ===== b349: مصدر الألعاب بقى قسمَي صفحة الكلمات =====
   «كلمات الكتاب» = WORDS ناقص كلمات التعلم من الصفر، و«التعلم من الصفر» = zeroWordList().
   نفس الدوال اللي الصفحة بتحسب بيها، فمفيش رقمين ل نفس الحاجة. */
function gameSec(sec) {
  const v = String(sec || '');
  if (v === 'book' || v === 'zero') return v;
  /* b384: مصدر واحد — وضع الشغل. «الكتاب» = دروس الكتاب، «المنصة» = بنك المنصة (الصفر) */
  try { if (typeof workMode === 'function') return workMode() === 'book' ? 'book' : 'zero'; } catch (e) {}
  try { return S.wordSec === 'zero' ? 'zero' : 'book'; } catch (e) { return 'book'; }
}
function gameWordPool(sec) {
  try { regWords(); } catch (e) {}
  const S1 = gameSec(sec);
  const zb = (typeof zeroBankIds === 'function') ? zeroBankIds() : {};
  let list = [];
  try {
    list = S1 === 'zero'
      ? zeroWordList().slice()
      : WORDS.filter((w) => !zb[w.id]).map((w) => ({ id: w.id, en: w.en, ar: w.ar, pr: w.pr, t: w.t, ta: w.ta, src: 'منصة' }));
  } catch (e) { list = []; }
  const out = [], seen = {};
  list.forEach((w) => {
    const en = String((w && w.en) || '').trim(), ar = String((w && w.ar) || '').trim();
    if (!en || !ar) return;
    if (/[\u0600-\u06FF]/.test(en)) return;
    const k = en.toLowerCase().replace(/\s+/g, ' ');
    if (seen[k]) return;
    seen[k] = 1;
    out.push({ id: w.id, en: en, ar: ar, pr: w.pr || '', t: w.t || (S1 === 'zero' ? 'التعلم من الصفر' : 'كتاب'), src: w.src || (S1 === 'zero' ? 'من الصفر' : 'منصة'), ep: w.ep || '', book: true, sec: S1 });
  });
  /* أقل من ٨: القسم التاني، وبعدها الوحدات، وبعدها البنك — من غير رسالة خطأ */
  if (out.length < 8) {
    const other = S1 === 'zero' ? 'book' : 'zero';
    if (other !== S1) {
      const o2 = gameWordPool(other).filter((w) => !seen[String(w.en).toLowerCase().replace(/\s+/g, ' ')]);
      if (o2.length) return out.concat(o2).slice(0, 60);
    }
    try {
      let ids = studiedWordIds() || {};
      const u = WORDS.filter((w) => ids[w.id]);
      if (u.length) return u;
    } catch (e) {}
    return out.length ? out : WORDS.slice(0, 40);
  }
  return out;
}
function gamePoolCount(sec) { return gameWordPool(sec).length; }
/* ---------- بنك الكلمات: قسم صفحة الكلمات المفتوح ---------- */
function gzPool() { return gameWordPool(); }
/* ترتيب الأسئلة: الأضعف والأقرب للاستحقاق الأول، والباقي عشوائي */
function gzOrder(pool) {
  const due = {};
  try { dueWords().forEach((w) => { due[w.id] = 1; }); } catch (e) {}
  const scored = pool.map((w) => ({ w, s: (due[w.id] ? 12 : 0) + (typeof wWeak === 'function' ? wWeak(w) : 0) + Math.random() }));
  scored.sort((a, b) => b.s - a.s);
  return scored.map((x) => x.w);
}
/* كلمات محتاجة تعليم سريع قبل الجولة (أقل من ٨ كلمات مبدوءة) */
function gzTeach() {
  if (Object.keys(S.words || {}).length >= 8) return [];
  /* b504: كان بيسحب «أول ٤ كلمات مش متشافة» من البنك — غير كلمات الجولة نفسها.
     b511: التعليم = أول ٤ كروت في اللوحة بنفس الترتيب، ومفيش فلتر على S.words
     (الفلتر القديم كان بيعلم كلمات المستخدم عارفها من بره الجولة). */
  return gzTeachFrom(gzOrder(gzPool()));
}
/* أول ٤ كروت في الجولة — نفس الترتيب اللي اللوحة هتبدأ بيه */
function gzTeachFrom(pool) {
  try { return (pool || []).slice(0, 4); } catch (e) { return []; }
}
/* ---------- مشتتات: من نفس الوحدة الأول، وبعدها من البنك، ومن غير تكرار معنى ---------- */
function gzKey(ar) {
  return String(ar == null ? '' : ar)
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .split('/')[0]
    .replace(/[^\u0621-\u064A]+/g, '')
    .trim();
}
function gzOpts(w, n) {
  const want = Math.max(2, (n || 4) - 1);
  const used = {};
  used[gzKey(w.ar)] = 1;
  const out = [];
  /* b349: المشتتات من قسم اللعبة نفسه الأول (٤٥٧/١٠٤٢)، وبعدها البنك */
  const secPool = (function () { try { return gameWordPool(w.sec); } catch (e) { return []; } })();
  const near = shuffle(secPool.filter((x) => x.t === w.t && x.id !== w.id && x.ar));
  const far = shuffle(secPool.filter((x) => x.t !== w.t && x.ar).concat(WORDS.filter((x) => x.ar)));
  [near, far].forEach((src) => {
    if (out.length >= want) return;
    for (let i = 0; i < src.length && out.length < want; i++) {
      const k = gzKey(src[i].ar);
      if (!k || used[k]) continue;
      used[k] = 1;
      out.push(src[i].ar);
    }
  });
  return shuffle([w.ar].concat(out));
}
/* ---------- التسجيل: مسار واحد لكل إجابة ---------- */
function gzOk(w, kind) {
  const k = kind || 'recall';
  try { grade(w.id, 2, false, k); } catch (e) { failNote('تسجيل إجابة اللعبة', e); }
  try { skHit('word', true); } catch (e) {}   /* b324: اللعب كان بيحرّك XP والكلمة بس، مش «تدريب محلول» */
  try { addStudy(1); } catch (e) {}
  try { addXp(k === 'produce' ? 6 : 5); } catch (e) {}
  try { sfx('ok'); haptic(10); } catch (e) {}
}
function gzBad(w, kind, said, q) {
  const k = kind || 'recall';
  const qq = q || ('إيه معنى «' + ISO(w.en || '') + '»؟');
  try { grade(w.id, 0, false, k, said || '', qq); } catch (e) { failNote('تسجيل غلطة اللعبة', e); }
  try { skHit('word', false); } catch (e) {}
  try { addStudy(1); } catch (e) {}
  try { sfx('no'); haptic([16, 40, 16]); } catch (e) {}
}

/* ---------- هَب اللعبة: ٣ كروت ---------- */
function gzHub() {
  const d = gzData();
  const started = Object.keys(S.words || {}).length;
  const pool = gzPool().length;
  const best = (k) => (d[k].best ? fmt(d[k].best) : '—');
  return `<div class="screen"><div class="md">
    <div class="head">
      <div class="l"><div>
        <div class="h1">العب</div>
        <div class="sub">نفس كلماتك، بشكل لعبة — واللي بتغلط فيه بيرجعلك في المراجعة</div>
      </div></div>
      <div class="row" style="gap:8px">
        ${(function () { const ls = (typeof liveStreak === 'function') ? Number(liveStreak()) || 0 : (Number(S.streak) || 0); return ls > 1 ? `<span class="chip amber">${cnt(ls, 'day')} ورا بعض</span>` : ''; })()}
        <span class="chip">${fmt(S.xp)} نقطة</span>
      </div>
    </div>
    <!-- b430: مفيش اختيار مصدر جوه الألعاب — نفس مصدر شاشة الكلمات (workMode) -->
    <p class="sub" style="margin:8px 0 0">${cnt(gamePoolCount(), 'word')} ${gameSec() === 'book' ? 'من كلمات الكتاب' : 'من بنك المنصة'} — اللعبة بتسحب منهم على طول.</p>
    ${started < 8 ? `<div class="card gznote">
      <b style="font-size:13.5px">قبل أول جولة</b>
      <p class="sub" style="margin-top:4px">لسه بدأت ${cnt(started, 'word')} بس. اللعبة هتبدأ بتعليم سريع لـ${cnt(4, 'word')} من وحدتك الأولى، وبعدها الجولة تبدأ.</p>
    </div>` : ''}
    ${['word', 'skill'].map((fam) => {
      const keys = Object.keys(GAMES).filter((k) => !GAMES[k].hidden && gameFamily(k) === fam);
      if (!keys.length) return '';
      return `<div class="sect" style="margin:16px 0 8px"><span class="st">${fam === 'word' ? 'ألعاب الكلمات' : 'ألعاب المهارات'} · ${fmt(keys.length)}</span><span class="kbd">${fam === 'word' ? 'كلمات' : 'قواعد · استماع · كتابة · قراءة'}</span></div>
      <div class="gzlist">
        ${keys.map((k) => {
          const g = GAMES[k];
          return `<button class="gcard t-${g.tint}" data-go="game/${k}">
            <span class="gico">${gzIco(g.ico)}</span>
            <span class="gmain">
              <b>${g.name}</b>
              <span class="sub">${g.line}</span>
              <span class="gmeta"><span class="kbd">${g.dur}</span><span class="kbd">أحسن نتيجة ${best(k)}</span></span>
            </span>
            <span class="gchev">${IC.back}</span>
          </button>`;
        }).join('')}
      </div>`;
    }).join('')}
    <div class="card gzfoot">
      <b style="font-size:13px">الكلمات اللي بتلعب بيها</b>
      <p class="sub" style="margin-top:4px">${cnt(pool, 'word')} في القسم اللي مختاره. الإجابة بتتسجل في نفس تقدمك: النقاط، الستريك، ودفتر الأخطاء — والغلط بيرجعلك في المراجعة.</p>
    </div>
  </div></div>${wsFoot()}
  `;
}
/* ---------- هيكل شاشة اللعب ---------- */
function gzScreen(k) {
  const g = GAMES[k] || GAMES.match;
  return `<div class="screen gz"><div class="md">
    <div class="gzhead">
      <button class="iconbtn" data-go="play" aria-label="رجوع">${IC.back}</button>
      <b class="gzname">${g.name}</b>
      <span class="gzhud" id="gzhud"></span>
    </div>
    ${g.modes === false ? '' : `<div class="gzmode" id="gzmode">
      <button data-gzmode="tap" class="on">لمس</button>
      ${(GAMES[k] || {}).modesType === false ? '' : '<button data-gzmode="type">كتابة</button>'}
      <button data-gzmode="listen">استماع</button>
    </div>`}
    <div id="gzbody"></div>
  </div></div>`;
}
function gzHud(html) { const e = document.getElementById('gzhud'); if (e) e.innerHTML = html; }
/* b361: مخرج لأي سؤال صوتي — بعد سماع واحد، الطالب يقدر يشوف الكلمة */
/* b362: مستمع واحد على مستوى المستند — يشتغل في كل لعبة مهما كانت الحاوية */
try {
  document.addEventListener('click', (e) => {
    const b = e.target && e.target.closest ? e.target.closest('[data-reveal]') : null;
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    const word = b.getAttribute('data-reveal') || '';
    const say = document.getElementById('gzsay') || document.getElementById('gzsay2') || document.getElementById('gzsay3');
    if (!say) return;                    /* b364: مفيش زرار سماع = مانلمسش أي حاجة */
        /* b413: كشف الكلمة مش ببلاش — يخصم نقطة (قرار المستخدم) */
        try { if (GZ && !GZ.over) { GZ.score = Math.max(0, (GZ.score || 0) - 1); GZ.revealed = (GZ.revealed || 0) + 1; if (typeof gzSkillHud === 'function') gzSkillHud(); } } catch (e) {}
    say.classList.add('revealed');
    say.innerHTML = '<span class="en" dir="ltr" style="font-size:18px;font-weight:800">' + word.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])) + '</span>';
    b.remove();
  }, true);
} catch (e) {}
function gzWireReveal(root) {
  try {
    const box = root || document;
    box.querySelectorAll('[data-reveal]').forEach((b) => {
      if (b.dataset.wired) return;
      b.dataset.wired = '1';
      b.addEventListener('click', () => {
        const word = b.getAttribute('data-reveal') || '';
        const say = document.getElementById('gzsay') || document.getElementById('gzsay2') || document.getElementById('gzsay3');
        if (say) {
          /* b413: كشف الكلمة مش ببلاش — يخصم نقطة (قرار المستخدم) */
          try { if (GZ && !GZ.over) { GZ.score = Math.max(0, (GZ.score || 0) - 1); GZ.revealed = (GZ.revealed || 0) + 1; if (typeof gzSkillHud === 'function') gzSkillHud(); } } catch (e) {}
          say.classList.add('revealed');
          say.innerHTML = '<span class="en" dir="ltr" style="font-size:18px;font-weight:800">' + word.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])) + '</span>';
        }
        b.remove();
      });
    });
  } catch (e) {}
}
function gzBody(html) { const e = document.getElementById('gzbody'); if (e) { e.innerHTML = html; gzWireReveal(e); } return e; }
/* b360: لو الشاشة فضيت والجولة لسه شغالة — نبنيها تاني بدل ما الطالب يقعد على بياض */
setInterval(() => {
  try {
    if (!GZ || GZ.over) return;
    const b = document.getElementById('gzbody');
    if (b && !b.children.length && route && route.name === 'game') {
      const k = GZ.k;
      GZ.over = false;
      GZ.rebuilt = 0;
      try { gzStart(k); } catch (e) { gzBody('<div class="gzq gzdone"><p class="h1" style="text-align:center">حصلت مشكلة في الشاشة</p><button class="btn primary full" data-go="play" style="margin-top:14px">رجوع للألعاب</button></div>'); }
    }
  } catch (e) {}
}, 1500);
function gzClear() {
  if (GZ_T) { clearInterval(GZ_T); clearTimeout(GZ_T); GZ_T = null; }
  if (GZ_R) { try { cancelAnimationFrame(GZ_R); } catch (e) {} GZ_R = 0; }
}
function gzStop() { gzClear(); GZ = null; GZ_LOCK = false; }

/* ---------- تعليم سريع قبل أول جولة ---------- */
function gzTeachStep() {
  const list = GZ.teach || [];
  if (!list.length) { gzBegin(); return; }
  const w = list[0];
  gzHud(`<span class="kbd">${fmt(GZ.teachDone + 1)} من ${fmt(list.length + GZ.teachDone)}</span>`);
  const box = gzBody(`<div class="gzq">
    <p class="sub" style="text-align:center">كلمة جديدة قبل ما نلعب</p>
    <div class="gzwordcard">
      <div class="gzbig" dir="ltr">${escH(w.en)}</div>
      <div class="gzar">${escH(w.ar)}</div>
      ${pronTxt(w) ? `<div class="sub">${pronTxt(w)}</div>` : ''}
      <button class="spk" data-gzsay="${escH(sayOf(w))}" aria-label="اسمع">${IC.vol}</button>
    </div>
    <button class="btn primary full" data-gzteachok style="margin-top:14px">فهمتها</button>
  </div>`);
  if (!box) return;
  box.querySelectorAll('[data-gzsay]').forEach((b) => b.addEventListener('click', () => { try { speak(b.getAttribute('data-gzsay')); } catch (e) {} }));
  const okb = box.querySelector('[data-gzteachok]');
  if (okb) okb.addEventListener('click', () => {
    try { markSeen(w.id); } catch (e) {}
    GZ.teachDone++;
    GZ.teach = list.slice(1);
    if (GZ.teach.length) gzTeachStep(); else gzBegin();
  });
  try { speak(sayOf(w)); } catch (e) {}
}

/* ---------- بدء الجولة ---------- */
let GZ_SEQ = 0;
function gzStart(k) {
  gzStop();
  const pool = gzOrder(gzPool());
  const mode = (S.gmode === 'type' || S.gmode === 'listen' || S.gmode === 'tap') ? S.gmode : 'tap';
  GZ = { rid: (GZ_SEQ = (GZ_SEQ || 0) + 1), k, pool, i: 0, score: 0, ok: 0, bad: 0, combo: 0, bestCombo: 0, t0: Date.now(), teach: [], teachDone: 0, over: false, mode: mode };
  /* b510: التعليم السريع بنفس كلمات الجولة (نفس الترتيب) مش من بنك تاني */
  /* b511: teachAll = نفس أول ٤ كروت اللوحة، واللوحة بتبدأ بيهم بالحرف */
  try { GZ.teachAll = (Object.keys(S.words || {}).length < 8) ? gzTeachFrom(GZ.pool) : []; GZ.teach = GZ.teachAll.slice(); } catch (e) { GZ.teachAll = []; GZ.teach = []; }
  if (GZ.teach.length) { gzTeachStep(); return; }
  gzBegin();
}
function gzBegin() {
  if (!GZ) return;
  if (GZ.k === 'match') gzMatchInit();
  else if (GZ.k === 'rain') gzRainInit();
  else if (GZ.k === 'ml') gzMissingInit();
  else if (GZ.k === 'ph') gzPairsInit();
  else if (GZ.k === 'ss') gzSoundsInit();
  else if (GZ.k === 'sg') gzGapInit();
  else if (gameFamily(GZ.k) === 'skill') gzSkillInit();
  else gzBossInit();
}
/* خد الكلمة الجاية من غير تكرار */
function gzNext() {
  if (!GZ) return null;
  if (GZ.i >= GZ.pool.length) { GZ.pool = gzOrder(gzPool()); GZ.i = 0; }
  const w = GZ.pool[GZ.i++];
  return w || null;
}
/* ---------- شاشة النهاية المشتركة ---------- */
function gzEnd(title, sub, score) {
  if (!GZ || GZ.over) return;
  const k = GZ.k;
  /* b457: سجل جلسة واحد — النقطة وصح/غلط/الدقة بيتقروا من نفس اللقطة،
     فمستحيل تطلع شاشة تقول ٢٩٠ نقطة وصح ٠ وغلط ٠ ودقة ٪٠ */
  const run = {
    rid: GZ.rid,
    score: Math.max(0, Math.round(Number(score) || 0)),
    ok: Math.max(0, Number(GZ.ok) || 0),
    bad: Math.max(0, Number(GZ.bad) || 0)
  };
  run.acc = (run.ok + run.bad) ? Math.round((run.ok / (run.ok + run.bad)) * 100) : 0;
  GZ.over = true;
  GZ.score = run.score;          /* الرقم اللي بيتحفظ هو نفسه اللي بيتعرض */
  GZ.ok = run.ok; GZ.bad = run.bad;
  gzClear();
  const rec = gzSave(k, run.score);
  gzHud('');
  const html = `<div class="gzq gzdone">
    <div class="gzmedal">${ico('trophy', 34)}</div>
    <p class="h1" style="text-align:center;margin-top:8px">${title}</p>
    <p class="sub" style="text-align:center">${sub}</p>
    <div class="gzstats">
      <div><b>${fmt(run.score)}</b><span class="kbd">نقطة</span></div>
      <div><b>${fmt(run.ok)}</b><span class="kbd">صح</span></div>
      <div><b>${fmt(run.bad)}</b><span class="kbd">غلط</span></div>
      <div><b>${arDigits(fmt(run.acc))}٪</b><span class="kbd">دقة</span></div>
    </div>
    ${rec ? `<p class="kbd" style="text-align:center;color:var(--violet);font-weight:800">أحسن نتيجة لحد دلوقتي</p>` : ''}
    <button class="btn primary full" data-gzagain style="margin-top:14px">جولة تانية</button>
    <button class="btn full ghost" data-go="play" style="margin-top:8px;background:transparent;border:1px solid var(--line2);color:var(--ink2);box-shadow:none">رجوع للألعاب</button>
  </div>`;
  /* b457: لو شاشة اللعبة اتمسحت قبل النهاية، نرجّع المسار ونرسم شاشة النهاية بدل شاشة فاضية */
  let box = gzBody(html);
  if (!box) {
    try { if (typeof render === 'function') render(); } catch (e) {}
    const b2 = document.getElementById('gzbody');
    if (b2) { b2.innerHTML = html; box = b2; }
  }
  if (box) {
    const again = box.querySelector('[data-gzagain]');
    if (again) again.addEventListener('click', () => gzStart(k));
  }
  try { if (score > 0) addXp(4); } catch (e) {}
}

/* ================= ١) المطابقة ================= */
const GZ_MATCH = { pairs: 4, boards: 6, pen: 2000 };
function gzMatchInit() {
  GZ.b = 0; GZ.pen = 0; GZ.sel = null; GZ.failed = {}; GZ.board = [];
  gzMatchBoard();
  GZ_T = setInterval(() => { if (GZ && GZ.k === 'match' && !GZ.over) gzMatchTick(); }, 1000);
  gzMatchTick();
}
function gzMatchElapsed() {
  if (!GZ) return 0;
  return Math.max(0, Date.now() - GZ.t0 + (GZ.pen || 0));
}
function gzMatchTick() {
  const ms = gzMatchElapsed();
  const s = Math.floor(ms / 1000);
  const mm = Math.floor(s / 60), ss = s % 60;
  const pts = document.getElementById('gzpts');
  if (pts) pts.textContent = fmt(GZ.score) + ' نقطة';
  /* b511: عدّاد الأزواج كان بيتحسب من متغيّر وقت بناء اللوحة — بقى من الـDOM نفسه */
  const pr = document.getElementById('gzpairs');
  if (pr) {
    const left = Math.floor(document.querySelectorAll('.gtile:not(.done)').length / 2);
    pr.textContent = left ? (fmt(left) + ' أزواج فاضلة') : 'اللوحة خلصت';
  }
  gzHud(`<span class="kbd">${GZ.b + 1} من ${fmt(GZ_MATCH.boards)}</span><span class="gzclock" dir="ltr">${arDigits(mm + ':' + (ss < 10 ? '0' + ss : ss))}</span><span class="kbd">${fmt(GZ.score)} نقطة</span>`);
}
/* b504: معاني طويلة زي «التجزئة (البيع بالتجزئة)» كانت بتكسر كارت المطابقة —
   الكارت بيعرض أول المعنى بس، والتفاصيل الكاملة بتفضل في كارت الكلمة */
function gzShortAr(t) {
  let s = String(t || '').trim();
  const k = s.indexOf('(');
  if (k > 0) s = s.slice(0, k).trim();
  /* b511: كان `split('\s+')` نص عادي مش regex — فالتقصير ماكانش بيشتغل أصلًا */
  if (s.length > 20) { const w = s.split(/\s+/).filter(Boolean); s = w.slice(0, 2).join(' '); }
  return s || String(t || '');
}
function gzMatchBoard() {
  const words = [];
  const used = {};
  /* b388: كان ممكن كلمتين بنفس المعنى العربي («مساء الخير») يقعوا في نفس اللوحة */
  const usedAr = {};
  const arKey = (w) => String((w && w.ar) || '').toLowerCase().replace(/[\u064B-\u0652]/g, '').replace(/\s+/g, ' ').trim();
  /* b511: أول لوحة بعد التعليم بتبدأ بكلمات التعليم نفسها بنفس الترتيب —
     مفيش لوحة بتعلّم كلمات وبعدها تلعب بغيرها */
  if (GZ.b === 0 && Array.isArray(GZ.teachAll) && GZ.teachAll.length) {
    GZ.teachAll.forEach((w) => {
      if (!w || words.length >= GZ_MATCH.pairs) return;
      if (used[w.id]) return;
      const ak = arKey(w);
      if (ak && usedAr[ak]) return;
      used[w.id] = 1; if (ak) usedAr[ak] = 1;
      words.push(w);
    });
  }
  let guard = 0;
  while (words.length < GZ_MATCH.pairs && guard++ < 200) {
    const w = gzNext();
    if (!w) break;
    if (used[w.id]) continue;
    const ak = arKey(w);
    if (ak && usedAr[ak]) continue;
    used[w.id] = 1;
    if (ak) usedAr[ak] = 1;
    words.push(w);
  }
  if (words.length < 2) { gzEnd('خلصت الكلمات', 'مفيش كلمات كفاية في وحداتك المفتوحة.', GZ.score); return; }
  GZ.board = words;
  GZ.sel = null;
  if (GZ.mode === 'type') { gzMatchTypeBoard(words); return; }
  const listenAll = GZ.mode === 'listen';
  const tiles = [];
  words.forEach((w, wi) => {
    const lis = listenAll || (GZ.mode === 'tap' && wi === words.length - 1);
    tiles.push({ id: w.id, side: 'en', text: w.en, w, listen: lis });
    tiles.push({ id: w.id, side: 'ar', text: gzShortAr(w.ar), w });
  });
  shuffle(tiles);
  const box = gzBody(`<div class="gzq">
    <p class="sub" style="text-align:center;margin-bottom:8px">${GZ.mode === 'listen' ? 'اسمع الخيار واختار معناه' : 'دوس الكلمة الإنجليزية وبعدها معناها'}</p>
    <div class="gtiles">
      /* b513: كارت الاستماع كان أيقونة لوحدها = كارت فاضي شكله مكسور — بقى أيقونة + الكلمة */
      ${tiles.map((t, i) => t.listen
        ? `<button class="gtile en listen" data-gztile="${i}" data-gzlisten="${i}" aria-label="اسمع ${escH(String(t.text || ''))}">${IC.vol}<span class="gtx" dir="ltr">${escH(t.text)}</span></button>`
        : `<button class="gtile ${t.side}" data-gztile="${i}" ${t.side === 'en' ? 'dir="ltr"' : ''}>${escH(t.text)}</button>`).join('')}
    </div>
    <div class="gzline"><span class="kbd" id="gzpairs">${fmt(words.length)} أزواج في اللوحة</span><span class="kbd" id="gzpts">${fmt(GZ.score)} نقطة</span></div>
  </div>`);
  if (!box) return;
  GZ.tiles = tiles;
  box.querySelectorAll('[data-gztile]').forEach((b) => b.addEventListener('click', () => gzMatchTap(b)));
  gzMatchTick();
}
function gzMatchTap(btn) {
  if (!GZ || GZ.over || GZ_LOCK) return;
  const i = +btn.getAttribute('data-gztile');
  const t = GZ.tiles[i];
  if (!t || btn.classList.contains('done')) return;
  if (t.listen) { try { speak(sayOf(t.w)); } catch (e) {} }
  if (GZ.sel == null) {
    GZ.sel = i;
    btn.classList.add('sel');
    try { sfx('tap'); } catch (e) {}
    return;
  }
  const s = GZ.tiles[GZ.sel];
  const sb = document.querySelector('[data-gztile="' + GZ.sel + '"]');
  if (s.side === t.side) {
    if (sb) sb.classList.remove('sel');
    GZ.sel = i;
    btn.classList.add('sel');
    return;
  }
  const enTile = s.side === 'en' ? s : t;
  if (s.id === t.id) {
    if (sb) { sb.classList.remove('sel'); sb.classList.add('done'); }
    btn.classList.add('done');
    GZ.sel = null;
    GZ.combo++;
    GZ.bestCombo = Math.max(GZ.bestCombo, GZ.combo);
    GZ.score += 10 + Math.min(10, (GZ.combo - 1) * 2);
    GZ.ok++;
    gzOk(enTile.w, 'recall');
    gzMatchTick();
    const left = document.querySelectorAll('.gtile:not(.done)').length;
    if (!left) {
      GZ.b++;
      if (GZ.b >= GZ_MATCH.boards) {
        const ms = gzMatchElapsed();
        const secs = Math.round(ms / 1000);
        gzEnd('خلصت المطابقة', `${fmt(GZ.b)} لوحات في ${fmt(secs)} ثانية.`, GZ.score);
      } else {
        GZ_LOCK = true;
        setTimeout(() => { GZ_LOCK = false; if (GZ && !GZ.over) gzMatchBoard(); }, 420);
      }
    }
    return;
  }
  /* غلط */
  GZ.combo = 0;
  GZ.bad++;
  GZ.pen += GZ_MATCH.pen;
  GZ.score = Math.max(0, GZ.score - 2);
  if (sb) sb.classList.remove('sel');
  btn.classList.add('bad');
  if (sb) sb.classList.add('bad');
  const en = enTile.w;
  if (!GZ.failed[en.id]) { GZ.failed[en.id] = 1; gzBad(en, 'recall', '', 'إيه معنى «' + ISO(en.en || '') + '»؟'); }
  GZ.sel = null;
  /* b504: مفيش تغذية راجعة كانت للغلط — بقت كلمة «غلط» على الشاشة */
  /* b511: البادج جوه الكارت اللي دُست عليه — التوست كان بيطلع بعيد عن مكان الدوس */
  const gzBadge = (el) => {
    try {
      if (!el) return;
      const x = document.createElement('span');
      x.className = 'gtbad';
      x.textContent = 'غلط';
      el.appendChild(x);
    } catch (e) {}
  };
  gzBadge(btn);
  if (sb && sb !== btn) gzBadge(sb);
  GZ_LOCK = true;
  setTimeout(() => {
    GZ_LOCK = false;
    if (!GZ || GZ.over) return;
    document.querySelectorAll('.gtile.bad').forEach((x) => x.classList.remove('bad'));
    document.querySelectorAll('.gtbad').forEach((x) => { if (x.parentNode) x.parentNode.removeChild(x); });
  }, 700);
  gzMatchTick();
}

/* ---------- شكل السؤال المشترك: لمس / استماع / كتابة ---------- */
function gzAutoListen() { return GZ.mode === 'listen' || (GZ.mode === 'tap' && GZ.qn % 4 === 0); }
function gzAskHtml(w, opts) {
  const listen = gzAutoListen();
  const kind = GZ.mode === 'type' ? 'type' : (listen ? 'listen' : 'tap');
  let html = '';
  if (kind === 'type') {
    html = `<div class="gzbig ar">${escH(w.ar)}</div><div class="sub" style="text-align:center">اكتب الكلمة الإنجليزية</div>`;
  } else if (kind === 'listen') {
    html = `<button class="gzsay" id="gzsay">${IC.vol}<span>اسمع تاني</span></button>
      <button type="button" class="gzreveal" id="gzreveal" data-reveal="${escH(String(w.en || ''))}">مش سامع؟ اعرض الكلمة</button>
      <div class="sub" style="text-align:center">اسمع الكلمة واختار معناها</div>`;
  } else {
    html = `<div class="gzbig" dir="ltr">${escH(w.en)}</div><div class="sub" style="text-align:center">إيه معناها؟</div>`;
  }
  if (kind !== 'type') {
    html += `<div class="gopts">${opts.map((o, i) => `<button class="gopt" data-gzopt="${i}">${escH(o)}</button>`).join('')}</div>`;
  } else {
    html += `<div class="gzinrow"><input id="gzin" class="gzin" dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="اكتب بالإنجليزي…"><button class="btn primary" id="gzinok">تحقق</button></div>`;
  }
  return { html, kind };
}
function gzNorm(s) { return String(s == null ? '' : s).toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/\s+/g, ' ').trim(); }
/* مكبّر عربي للمعاني: بيشيل التشكيل والعلامات ويوحّد الألف/الياء/التاء المربوطة —
   من غير كده أي نص عربي كان بيتطابق مع أي نص تاني (الحروف العربية كانت بتتشال). */
function gzNormAr(s) {
  return String(s == null ? '' : s)
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/\u0629/g, '\u0647')
    .replace(/[^\u0621-\u064A0-9a-zA-Z]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* ================= ٢) الكلمات اللي بتنزل ================= */
const GZ_RAIN = { hearts: 3, perWave: 10, base: 26, step: 4 };
function gzRainInit() {
  GZ.hearts = GZ_RAIN.hearts; GZ.wave = 1; GZ.waveDone = 0; GZ.qn = 0; GZ.combo = 0; GZ.fall = null;
  gzBody(`<div class="grail" id="grail">
    <div class="gredline"></div>
    <div class="gfall" id="gfall"></div>
  </div>
  <div class="gbottom" id="gbottom"></div>`);
  gzRainNext();
}
function gzRainHud() {
  gzHud(`<span class="gzhearts">${Array.from({ length: GZ_RAIN.hearts }).map((x, i) => `<i class="${i < GZ.hearts ? 'on' : ''}">${IC.heart || ''}</i>`).join('')}</span><span class="kbd">موجة ${fmt(GZ.wave)}</span><span class="kbd">${fmt(GZ.score)} نقطة</span>${GZ.combo > 1 ? `<span class="chip">×${arDigits(fmt(GZ.combo))}</span>` : ''}`);
}
function gzRainNext() {
  if (!GZ || GZ.over) return;
  const w = gzNext();
  if (!w) { gzEnd('خلصت', 'مفيش كلمات كفاية.', GZ.score); return; }
  GZ.cur = w;
  GZ.qn++;
  GZ.answered = false;
  const opts = gzOpts(w, 4);
  const f = gzAskHtml(w, opts);
  const fall = document.getElementById('gfall');
  const bottom = document.getElementById('gbottom');
  if (!fall || !bottom) return;
  /* نص الكلمة اللي بينزل: الكلمة أو مكبّر الصوت أو المعنى العربي حسب النمط */
  if (f.kind === 'type') fall.innerHTML = `<div class="gfallin ar">${escH(w.ar)}</div>`;
  else if (f.kind === 'listen') fall.innerHTML = `<div class="gfallin">${IC.vol}</div>`;
  else fall.innerHTML = `<div class="gfallin" dir="ltr">${escH(w.en)}</div>`;
  bottom.innerHTML = f.kind === 'type'
    ? `<div class="gzinrow"><input id="gzin" class="gzin" dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="اكتب بالإنجليزي…"><button class="btn primary" id="gzinok">تحقق</button></div>`
    : `<div class="gopts">${opts.map((o, i) => `<button class="gopt" data-gzopt="${i}">${escH(o)}</button>`).join('')}</div>`;
  if (f.kind === 'listen') { try { speak(sayOf(w)); } catch (e) {} }
  if (f.kind === 'type') {
    const inp = document.getElementById('gzin');
    const okb = document.getElementById('gzinok');
    const submit = () => { if (!inp || GZ.answered) return; gzRainAnswer(gzNorm(inp.value) === gzNorm(w.en), inp.value); };
    if (okb) okb.addEventListener('click', submit);
    if (inp) { inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }); setTimeout(() => { try { inp.focus({ preventScroll: true }); } catch (e) {} }, 60); }
  } else {
    bottom.querySelectorAll('[data-gzopt]').forEach((b) => b.addEventListener('click', () => {
      if (GZ.answered) return;
      const txt = b.textContent;
      gzRainAnswer(gzNormAr(txt) === gzNormAr(w.ar), txt, b);
    }));
  }
  /* الحركة: الكلمة بتنزل من فوق لتحت */
  const rail = document.getElementById('grail');
  const H = rail ? rail.clientHeight || 260 : 260;
  GZ.fall = { y: -10, v: GZ_RAIN.base + (GZ.wave - 1) * GZ_RAIN.step, H, last: Date.now() };
  fall.style.transform = 'translateY(0px)';
  if (GZ_R) { try { cancelAnimationFrame(GZ_R); } catch (e) {} }
  const step = () => {
    if (!GZ || GZ.over || !GZ.fall || GZ.answered) return;
    const now = Date.now();
    const dt = Math.min(0.05, (now - GZ.fall.last) / 1000);
    GZ.fall.last = now;
    GZ.fall.y += GZ.fall.v * dt;
    const el2 = document.getElementById('gfall');
    if (el2) {
      el2.style.transform = 'translateY(' + Math.round(GZ.fall.y) + 'px)';
      /* آخر ٢٥٪: الكارت يبقى روز وينبض — إحساس إنها هتفوت */
      el2.classList.toggle('risk', GZ.fall.y > GZ.fall.H * 0.75);
    }
    if (GZ.fall.y >= GZ.fall.H - 44) { gzRainMiss(); return; }
    GZ_R = requestAnimationFrame(step);
  };
  GZ_R = requestAnimationFrame(step);
  gzRainHud();
}
function gzRainAnswer(ok, said, btn) {
  if (!GZ || GZ.answered || GZ.over) return;
  GZ.answered = true;
  const w = GZ.cur;
  if (ok) {
    GZ.combo++;
    GZ.bestCombo = Math.max(GZ.bestCombo, GZ.combo);
    GZ.score += 10 + Math.min(10, (GZ.combo - 1) * 2);
    GZ.ok++;
    gzOk(w, GZ.mode === 'type' ? 'produce' : 'recall');
    if (btn) btn.classList.add('good');
    /* صح: الكارت يطلع ٤٠px ويختفي */
    try { const f = document.getElementById('gfall'); if (f && !gzLite()) f.classList.add('lift'); } catch (e) {}
    gzSnd('ok');
    gzRainHud();
  } else {
    GZ.combo = 0;
    GZ.bad++;
    gzBad(w, GZ.mode === 'type' ? 'produce' : 'recall', said || '', GZ.mode === 'type' ? ('اكتب الكلمة: ' + (w.ar || w.en || '')) : ('إيه معنى «' + ISO(w.en || '') + '»؟'));
    if (btn) btn.classList.add('bad');
    gzRainShowRight(w);
    GZ.hearts--;
    gzRainHud();
    if (GZ.hearts <= 0) { setTimeout(() => gzEnd('خلصت القلوب', 'موصلتش لآخر موجة — جرّب تاني.', GZ.score), 700); return; }
  }
  /* b373: هدف «الكلمات بتنزل» — ٢٠ كلمة صح = فوز */
  if (GZ.ok >= 20) { setTimeout(() => gzEnd('خلصت الموجات ✓', 'لمّيت ' + fmt(GZ.ok) + ' كلمة صح · موجة ' + fmt(GZ.wave) + '.', GZ.score), 600); return; }
  GZ.waveDone++;
  const nextIn = ok ? 320 : 900;
  setTimeout(() => {
    if (!GZ || GZ.over) return;
    if (GZ.waveDone >= GZ_RAIN.perWave) { GZ.waveDone = 0; GZ.wave++; toast('موجة ' + fmt(GZ.wave) + ' — أسرع'); try { sfx('level'); } catch (e) {} }
    gzRainNext();
  }, nextIn);
}
function gzRainMiss() {
  if (!GZ || GZ.answered || GZ.over) return;
  GZ.answered = true;
  /* الكلمة عدّت الخط: انفجار + اهتزاز + صوت + الخط ينبض */
  try {
    const fall = document.getElementById('gfall');
    if (fall) { fall.classList.add('boom'); gzBurst(fall.parentElement, 'var(--rose,#E5484D)', 8); }
    const rail = document.getElementById('grail');
    gzShake(rail);
    const line = rail ? rail.querySelector('.gredline') : null;
    if (line) { line.classList.add('pulse'); setTimeout(() => line.classList.remove('pulse'), 800); }
  } catch (e) {}
  gzSnd('boom');
  try { haptic(40); } catch (e) {}
  const w = GZ.cur;
  GZ.combo = 0; GZ.bad++; GZ.hearts--;
  gzBad(w, 'recall', '', 'إيه معنى «' + ISO(w.en || '') + '»؟');
  gzRainShowRight(w);
  gzRainHud();
  if (GZ.hearts <= 0) { setTimeout(() => gzEnd('خلصت القلوب', 'الكلمة عدّت الخط — جرّب تاني.', GZ.score), 800); return; }
  setTimeout(() => { if (GZ && !GZ.over) gzRainNext(); }, 950);
}
function gzRainShowRight(w) {
  const bottom = document.getElementById('gbottom');
  if (!bottom) return;
  const btns = bottom.querySelectorAll('[data-gzopt]');
  btns.forEach((b) => { if (gzNormAr(b.textContent) === gzNormAr(w.ar)) b.classList.add('good'); });
  if (!btns.length) { bottom.innerHTML = `<div class="gzright">الصح: <b dir="ltr">${escH(w.en)}</b> — ${escH(w.ar)}</div>`; }
}

/* ================= ٣) معركة الزعيم ================= */
const GZ_BOSS = { hp: 20, hearts: 3, secs: 10, bonus: 20 };
function gzBossInit() {
  GZ.hp = GZ_BOSS.hp; GZ.maxhp = GZ_BOSS.hp; GZ.hearts = GZ_BOSS.hearts;
  GZ.qn = 0; GZ.combo = 0; GZ.powers = { freeze: 0, hide: 0, crit: 0 }; GZ.crit = 0; GZ.qend = 0;
  gzBody(`<div class="gboss">
    <div class="gbosshead"><span class="gzbossico">${IC.shield}</span><b>الزعيم</b><span class="kbd" id="gzhptxt"></span><i class="gzdmg2" id="gzdmg"></i></div>
    ${gzBossSvg(100)}
    <div class="ghp"><i id="ghpbar"></i></div>
    <div class="gqtimer"><i id="gqbar"></i></div>
  </div>
  <div id="gqbody"></div>
  <div class="gpowers" id="gpowers"></div>`);
  gzBossNext();
  GZ_T = setInterval(() => { if (GZ && GZ.k === 'boss' && !GZ.over) gzBossTick(); }, 200);
}
function gzBossHud() {
  gzHud(`<span class="gzhearts">${Array.from({ length: GZ_BOSS.hearts }).map((x, i) => `<i class="${i < GZ.hearts ? 'on' : ''}">${IC.heart || ''}</i>`).join('')}</span><span class="kbd">${fmt(GZ.score)} نقطة</span>${GZ.combo > 1 ? `<span class="chip">×${arDigits(fmt(GZ.combo))}</span>` : ''}`);
  const hp = document.getElementById('gzhptxt');
  if (hp) hp.textContent = fmt(Math.max(0, GZ.hp)) + ' من ' + fmt(GZ.maxhp);
  const bar = document.getElementById('ghpbar');
  const pct = Math.max(0, Math.round((GZ.hp / GZ.maxhp) * 100));
  if (bar) { bar.style.width = pct + '%'; bar.classList.toggle('low', pct <= 30); }
  const wrap = document.getElementById('gzbwrap');
  if (wrap) wrap.classList.toggle('angry', pct <= 30);
  gzBossPowers();
}
function gzBossPowers() {
  const box = document.getElementById('gpowers');
  if (!box) return;
  const p = GZ.powers || {};
  const items = [
    ['freeze', 'جمّد الوقت', p.freeze],
    ['hide', 'اشطب اختيارين', p.hide],
    ['crit', 'ضربة مضاعفة', p.crit]
  ].filter((x) => x[2] > 0);
  box.innerHTML = items.length
    ? items.map((x) => `<button class="gpower" data-gzpower="${x[0]}">${x[1]} <b>${fmt(x[2])}</b></button>`).join('')
    : `<span class="kbd">القوى بتتجمع لما تعمل كومبو ٣ و٦ و٩</span>`;
  box.querySelectorAll('[data-gzpower]').forEach((b) => b.addEventListener('click', () => gzUsePower(b.getAttribute('data-gzpower'))));
}
function gzUsePower(k) {
  if (!GZ || GZ.over || !GZ.powers || !GZ.powers[k]) return;
  GZ.powers[k]--;
  if (k === 'freeze') { GZ.qend += 6000; toast('الوقت اتجمّد ٦ ثواني'); }
  if (k === 'hide') {
    const w = GZ.cur;
    const wrong = Array.from(document.querySelectorAll('[data-gzopt]')).filter((b) => gzNormAr(b.textContent) !== gzNormAr(w.ar));
    shuffle(wrong).slice(0, 2).forEach((b) => { b.classList.add('gone'); b.disabled = true; });
    toast('اتشطب اختيارين');
  }
  if (k === 'crit') { GZ.crit = 1; toast('الضربة الجاية مضاعفة'); }
  try { sfx('tap'); } catch (e) {}
  gzBossPowers();
}
function gzBossTick() {
  if (!GZ || !GZ.qend) return;
  const left = Math.max(0, GZ.qend - Date.now());
  const bar = document.getElementById('gqbar');
  if (bar) bar.style.width = Math.round((left / (GZ_BOSS.secs * 1000)) * 100) + '%';
  if (left <= 0) gzBossAnswer(false, '', null, true);
}
function gzBossNext() {
  if (!GZ || GZ.over) return;
  const w = gzNext();
  if (!w) { gzEnd('خلصت', 'مفيش كلمات كفاية.', GZ.score); return; }
  GZ.cur = w; GZ.qn++; GZ.answered = false; GZ.crit = GZ.crit || 0;
  const opts = gzOpts(w, 4);
  const f = gzAskHtml(w, opts);
  const box = document.getElementById('gqbody');
  if (!box) return;
  box.innerHTML = `<div class="gzq">${f.html}</div>`;
  if (f.kind === 'listen') { try { speak(sayOf(w)); } catch (e) {} const s = document.getElementById('gzsay'); if (s) s.addEventListener('click', () => { try { speak(sayOf(w)); } catch (e) {} }); }
  if (f.kind === 'type') {
    const inp = document.getElementById('gzin');
    const okb = document.getElementById('gzinok');
    const submit = () => { if (!inp || GZ.answered) return; gzBossAnswer(gzNorm(inp.value) === gzNorm(w.en), inp.value, null); };
    if (okb) okb.addEventListener('click', submit);
    if (inp) { inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }); setTimeout(() => { try { inp.focus({ preventScroll: true }); } catch (e) {} }, 60); }
  } else {
    box.querySelectorAll('[data-gzopt]').forEach((b) => b.addEventListener('click', () => {
      if (GZ.answered) return;
      gzBossAnswer(gzNormAr(b.textContent) === gzNormAr(w.ar), b.textContent, b);
    }));
  }
  GZ.qend = Date.now() + GZ_BOSS.secs * 1000;
  gzBossHud();
}
function gzBossAnswer(ok, said, btn, timeout) {
  if (!GZ || GZ.answered || GZ.over) return;
  GZ.answered = true;
  GZ.qend = 0;
  const w = GZ.cur;
  if (ok) {
    const dmg = GZ.crit ? 3 : (GZ.combo >= 5 ? 2 : 1);
    GZ.crit = 0;
    GZ.hp = Math.max(0, GZ.hp - dmg);
    GZ.combo++;
    GZ.bestCombo = Math.max(GZ.bestCombo, GZ.combo);
    GZ.score += 12 + Math.min(12, (GZ.combo - 1) * 2);
    GZ.ok++;
    if (GZ.combo === 3) GZ.powers.freeze++;
    if (GZ.combo === 6) GZ.powers.hide++;
    if (GZ.combo === 9) GZ.powers.crit++;
    gzOk(w, GZ.mode === 'type' ? 'produce' : 'recall');
    if (btn) btn.classList.add('good');
    /* ضربة: ارتداد + رقم ضرر + شرارات + صوت */
    try {
      const bw = document.getElementById('gzbwrap');
      if (bw) { bw.classList.add('hurt'); setTimeout(() => bw.classList.remove('hurt'), 140); gzBurst(bw, 'var(--rose,#E5484D)', 4); }
      /* b388: الرقم المعروض كان محسوب بقاعدة تانية غير الضرر الحقيقي — بقى نفس الرقم */
      const dmgEl = document.getElementById('gzdmg');
      if (dmgEl) { dmgEl.textContent = '−' + arDigits(fmt(dmg)); dmgEl.classList.remove('pop'); void dmgEl.offsetWidth; dmgEl.classList.add('pop'); }
    } catch (e) {}
    gzSnd(GZ.hp <= 0 ? 'die' : 'hit');
    if (GZ.combo > 1) gzSnd('combo');
    gzBossHud();
    if (GZ.hp <= 0) {
      try {
        const bw = document.getElementById('gzbwrap');
        if (bw) {
          bw.classList.add('dead');                 /* الدرع بيتطاير، وبعدها ينهار */
          const sh = document.getElementById('gzshieldg');
          if (sh) sh.classList.add('fly');
          gzBurst(bw, 'var(--violet,#5B34E8)', 12);
          gzShake(document.querySelector('.gboss'));
          gzSnd('die');
        }
      } catch (e) {}
      /* b363: أنيميشن الموت ٧٠٠ms والزعيم ظاهر، وبعدها شاشة الفوز فوقه.
         الضمان: مؤقّت + فحص في rAF — لو الأنيميشن ماشتغلتش، الشاشة تظهر برضه. */
      const finish = () => {
        try { gzEnd('غلبت الزعيم', 'الزعيم وقع — كل إجابة صح كانت ضربة.', GZ.score + GZ_BOSS.bonus); }
        catch (e) { failNote('نهاية الزعيم', e); gzBody('<div class="gzq gzdone"><p class="h1" style="text-align:center">خلصت المعركة</p><button class="btn primary full" data-go="play" style="margin-top:14px">رجوع للألعاب</button></div>'); }
      };
      GZ.dyingAt = Date.now();
      setTimeout(finish, 700);
      try {
        const bw2 = document.getElementById('gzbwrap');
        if (bw2) bw2.classList.add('gzdying');
        const tick = () => { if (!GZ || GZ.over) return; if (Date.now() - GZ.dyingAt >= 700) { finish(); return; } requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      } catch (e) {}
      return;
    }
    setTimeout(() => { if (GZ && !GZ.over) gzBossNext(); }, 320);
    return;
  }
  /* غلط أو الوقت خلص */
  GZ.combo = 0; GZ.bad++; GZ.hearts--;
  if (!timeout) gzBad(w, GZ.mode === 'type' ? 'produce' : 'recall', said || '', GZ.mode === 'type' ? ('اكتب الكلمة: ' + (w.ar || w.en || '')) : ('إيه معنى «' + ISO(w.en || '') + '»؟'));
  else gzBad(w, 'recall', '', 'إيه معنى «' + ISO(w.en || '') + '»؟');
  if (btn) btn.classList.add('bad');
  Array.from(document.querySelectorAll('[data-gzopt]')).forEach((b) => { if (gzNormAr(b.textContent) === gzNormAr(w.ar)) b.classList.add('good'); });
  /* الزعيم يضحك: يكبر شوية، والقلب اللي ضاع يبقى رمادي */
  try { const bw = document.getElementById('gzbwrap'); if (bw) { bw.classList.add('laugh'); setTimeout(() => bw.classList.remove('laugh'), 200); } } catch (e) {}
  gzSnd('no');
  gzBossHud();
  if (GZ.hearts <= 0) { try { gzEnd('الزعيم غلبك', 'خدت ' + fmt(GZ.maxhp - GZ.hp) + ' من ' + fmt(GZ.maxhp) + ' — جرّب تاني.', GZ.score); } catch (e) { gzBody('<div class="gzq gzdone"><p class="h1" style="text-align:center">خلصت المعركة</p><button class="btn primary full" data-go="play" style="margin-top:14px">رجوع للألعاب</button></div>'); } return; }
  setTimeout(() => { if (GZ && !GZ.over) gzBossNext(); }, 900);
}

/* ================= b352: مصادر بنود المهارات (من بيانات الحلقات، بدون موديل) ================= */
const GZD = { gq: null, ord: null, rd: null, ls: {} };
/* b374: مفتاح القسم لازم يفرق — «من الصفر» يلعب حلقة الصفر، و«الكتاب» يلعب الكتاب */
function gzSecOk(L) {
  try {
    const s = gameSec();
    const ck = String((L && (L.course_key || L.course)) || '');
    return s === 'zero' ? ck === 'zero' : ck !== 'zero';
  } catch (e) { return true; }
}
function gzSecTag() { try { return gameSec(); } catch (e) { return 'book'; } }
function gzBookExercises(pred) {
  const BL = (typeof BOOKL !== 'undefined' && BOOKL) ? BOOKL : {};
  const out = [];
  Object.keys(BL).sort().forEach((lid) => {
    const L = BL[lid] || {};
    if (pred && !pred(L, lid)) return;
    ((L.exercises || [])).forEach((ex) => {
      ((ex.items || [])).forEach((it) => {
        const q = String((it && it.q) || '').trim();
        const opts = ((it && it.options) || []).filter((x) => String(x == null ? '' : x).trim());
        const ans = String((it && it.answer) == null ? '' : it.answer).trim();
        if (!q || opts.length < 2 || !ans) return;
        out.push({ q: q, opts: opts.slice(0, 6), ans: ans, ep: lid, n: Number(L.n) || 0 });
      });
    });
  });
  return out;
}
/* b376: إصلاح البنود بدل ما نشيلها — الإجابة تتحسب من الخيارات نفسها
   (الكتاب بيدي answer جملة كاملة والخيارات كلمة واحدة)، والخيار «a / b» بيتقسم لخيارين. */
function gzFixItem(it) {
  try {
    const q = String(it && it.q || '').trim();
    const ans0 = String(it && it.ans || '').trim();
    const opts0 = ((it && it.opts) || []).map((o) => String(o == null ? '' : o).trim()).filter(Boolean);
    const split = [];
    opts0.forEach((o) => {
      const parts = o.split(/\s*\/\s*/).map((x) => x.trim()).filter(Boolean);
      if (parts.length > 1) parts.forEach((x) => split.push(x)); else split.push(o);
    });
    const opts = split.filter((o, i) => split.indexOf(o) === i);
    if (!q || opts.length < 2) return null;
    const low = (x) => String(x).toLowerCase();
    let hit = opts.filter((o) => low(o) === low(ans0))[0];
    if (!hit) {
      const inside = opts.filter((o) => o.length > 1 && low(ans0).indexOf(low(o)) >= 0);
      inside.sort((a, b) => b.length - a.length);
      hit = inside[0] || '';
    }
    if (!hit) return null;
    /* b376: الصح لازم يفضل جوه الخيارات — بيتحط الأول وبعده ٣ مشتتات */
    const rest = opts.filter((o) => o !== hit).slice(0, 3);
    return { q: q, opts: [hit].concat(rest), ans: hit, ep: it.ep, n: it.n };
  } catch (e) { return null; }
}
function gzGrammarItems() {
  /* b374: كان بياخد دروس القواعد من الكتاب كله مهما كان القسم — بقى بقسمه */
  if (!GZD.gq || GZD.gqSec !== gzSecTag()) {
    GZD.gq = gzBookExercises((L) => gzSecOk(L) && (gzSecTag() === 'zero' || String(L.course_key || '') === 'grammar'));
    GZD.gqSec = gzSecTag();
  }
  return GZD.gq;
}
function gzGapItems() {
  /* أي بند فيه فراغ (___ أو .....) وإجابة — القاعدة في سياق */
  if (!GZD.gap || GZD.gapSec !== gzSecTag()) {
    GZD.gapSec = gzSecTag();
    const all = gzBookExercises(gzSecOk);
    /* b376: البنود اللي إجابتها جملة والخيارات كلمة واحدة بتتصلّح — الإجابة من الخيارات */
    const gaps = all.filter((x) => /_{2,}|\.{3,}|…/.test(x.q));
    const src = gaps.length >= 8 ? gaps : all;
    const out = [], bad = [];
    src.forEach((x) => { const f = gzFixItem(x); if (f) out.push(f); else bad.push(x); });
    /* b377: نفس السؤال مش بيتكرر في الجولة */
    GZD.gap = gzDedupe(out, (x) => x.q); GZD.gapBad = bad;
    try { if (typeof console !== 'undefined') console.log('sg fixed', out.length, 'unfixable', bad.length); } catch (e) {}
  }
  return GZD.gap;
}
function gzOrderItems() {
  if (!GZD.ord || GZD.ordSec !== gzSecTag()) {
    GZD.ordSec = gzSecTag();
    const _sec = gzSecTag();
    const list = ((typeof bookSentList === 'function') ? bookSentList() : []).filter((x) => {
      try {
        const lid = String((x && (x.ep || x.lesson || x.lid)) || '');
        const BL = (typeof BOOKL !== 'undefined' && BOOKL) ? BOOKL : {};
        const L = BL[lid];
        if (!L) return true;
        return gzSecOk(L);
      } catch (e) { return true; }
    });
    GZD.ord = list.filter((x) => {
      const w = String(x.en || '').split(/\s+/).filter(Boolean);
      return w.length >= 4 && w.length <= 9 && /[A-Za-z]/.test(x.en);
    });
  }
  return GZD.ord;
}
function gzReadItems() {
  if (!GZD.rd || GZD.rdSec !== gzSecTag()) {
    GZD.rdSec = gzSecTag();
    const BL = (typeof BOOKL !== 'undefined' && BOOKL) ? BOOKL : {};
    const out = [];
    Object.keys(BL).sort().forEach((lid) => {
      const L = BL[lid] || {};
      if (!gzSecOk(L)) return;   /* b374: القسم بيفلتر القصص كمان */
      const st = L.story;
      let txt = '';
      if (st && typeof st === 'object') txt = Object.keys(st).sort((a, b) => Number(a) - Number(b)).map((k) => String(st[k] || '')).join(' ');
      else if (typeof st === 'string') txt = st;
      txt = String(txt || '').replace(/\s+/g, ' ').trim();
      if (txt.length < 120) return;
      out.push({ id: lid, n: Number(L.n) || 0, text: txt });
    });
    GZD.rd = out;
  }
  return GZD.rd;
}
/* b377: ممنوع سؤال يتكرر في نفس الجولة — البنك بيتنضّف من التكرار بالنص */
function gzDedupe(list, keyOf) {
  const seen = {};
  const out = [];
  (list || []).forEach((x) => {
    let k = '';
    try { k = String(keyOf(x) || '').toLowerCase().replace(/\s+/g, ' ').replace(/[.؟!?،,]+$/g, '').trim(); } catch (e) { k = ''; }
    if (!k) { out.push(x); return; }
    if (seen[k]) return;
    seen[k] = 1; out.push(x);
  });
  return out;
}
function gzSkillPool(k) {
  const g = GAMES[k] || {};
  const _raw = gzSkillPoolRaw(k);
  const keyOf = (x) => (k === 'ls' || k === 'ord') ? (x.en || '') : (x.q || '');
  return gzDedupe(_raw, keyOf);
}
function gzSkillPoolRaw(k) {
  const g = GAMES[k] || {};
  /* b367: ٥ من ٥٣٥ بند في «القاعدة بسرعة» إجابتهم جملة كاملة مش خيار — بتغلّط وانت صح.
     البنك بقى: الإجابة موجودة في الخيارات، والخيارات كلمة أو اتنين. */
  if (k === 'gq') {
    /* b376: مفيش شيل — البنود بتتصلّح (الإجابة من الخيارات) واللي مش بيتصلح بيتحسب */
    if (!GZD.gqFixed || GZD.gqFixedSec !== gzSecTag()) {
      const all = gzGrammarItems();
      const out = [], bad = [];
      all.forEach((x) => { const f = gzFixItem(x); if (f) out.push(f); else bad.push(x); });
      GZD.gqFixed = out; GZD.gqBad = bad; GZD.gqFixedSec = gzSecTag();
      try { if (typeof console !== 'undefined') console.log('gq fixed', out.length, 'unfixable', bad.length); } catch (e) {}
    }
    return GZD.gqFixed;
  }
  if (k === 'ord') return gzOrderItems();
  if (k === 'rd') return gzReadItems();
  if (k === 'ls') return gameSentencePool();
  return [];
}
function gameSentencePool(sec) {
  const S1 = gameSec(sec);
  const key = S1;
  /* b454: GZD.ls كان ممكن يكون undefined فبيقرا .book على undefined → كراش «حصلت مشكلة في الشاشة» */
  if (!GZD.ls) GZD.ls = {};
  if (GZD.ls[key]) return GZD.ls[key];
  let list = [];
  try {
    if (S1 === 'zero') {
      list = (typeof bookSentList === 'function' ? bookSentList() : []).map((x) => ({ id: x.id, en: x.en, ar: x.ar, ep: x.ep, src: 'من الكتاب' }));
      if (list.length < 8) list = (typeof sentFlat === 'function' ? sentFlat() : []).map((x) => ({ id: x.id, en: x.en, ar: x.ar, u: x.u, src: 'من المنصة' }));
    } else {
      list = (typeof bookSentList === 'function' ? bookSentList() : []).map((x) => ({ id: x.id, en: x.en, ar: x.ar, ep: x.ep, src: 'من الكتاب' }));
    }
  } catch (e) { list = []; }
  const seen = {}, out = [];
  list.forEach((x) => {
    const en = String(x.en || '').trim();
    const wn = en.split(/\s+/).length;
    /* جملة واحدة قصيرة بس — النص الطويل مش خيار في لعبة استماع */
    if (!en || wn < 3 || wn > 10 || en.length > 45 || /[“”"]/.test(en)) return;
    const k2 = en.toLowerCase();
    if (seen[k2]) return;
    seen[k2] = 1;
    out.push(x);
  });
  GZD.ls[key] = out;
  return out;
}

/* ================= ألعاب المهارات: الهيكل المشترك ================= */
/* b373: هدف واضح لكل لعبة — الجولة بتخلص بفوز عند الهدف، مش بس لما القلوب تخلص */
const GZ_SK = { gq: { hearts: 3, secs: 12, goal: 10 }, ord: { hearts: 3, secs: 45, goal: 8 }, rd: { hearts: 3, secs: 90, goal: 6 }, ls: { hearts: 3, secs: 12, goal: 10 }, sg: { hearts: 3, secs: 12, goal: 10 }, ss: { hearts: 3, secs: 12, goal: 10 }, ml: { hearts: 3, secs: 0, goal: 10 } };
function gzSkillInit() {
  const k = GZ.k;
  const conf = GZ_SK[k] || GZ_SK.gq;
  GZ.hearts = conf.hearts; GZ.qn = 0; GZ.combo = 0; GZ.qend = 0; GZ.answered = false; GZ.cur = null;
  const pool = gzSkillPool(k);
  if (pool.length < 4) {
    gzBody(`<div class="gzq gzdone">
      <p class="h1" style="text-align:center">${(k === 'rd' && gzSecTag() === 'zero') ? 'مفيش قصص قراءة في مستوى الصفر' : 'اللعبة دي لسه مقفولة'}</p>
      <p class="sub" style="text-align:center;margin-top:6px">${(k === 'rd' && gzSecTag() === 'zero')
        ? 'القصص كلها في مسار القراءة — حوّل القسم لـ«الكتاب» من صفحة الكلمات وتلاقيها.'
        : 'لسه مخلصتش حلقة فيها تدريبات من النوع ده — البنود اللي في الحلقات اللي فتحتها مش كفاية.'}</p>
      <button class="btn primary full" data-go="${k === 'rd' && gzSecTag() === 'zero' ? 'words' : 'skills'}" style="margin-top:14px">${k === 'rd' && gzSecTag() === 'zero' ? 'افتح صفحة الكلمات' : 'افتح المهارات'}</button>
    </div>`);
    return;
  }
  gzBody(`<div class="gboss">
    <div class="gbosshead"><span class="gzbossico">${gzIco((GAMES[k] || {}).ico || 'brain')}</span><b>${(GAMES[k] || {}).name || ''}</b><span class="kbd" id="gzhptxt"></span></div>
    <div class="gqtimer"><i id="gqbar"></i></div>
  </div>
  <div id="gqbody"></div>`);
  gzSkillNext();
  GZ_T = setInterval(() => { if (GZ && GZ.k === k && !GZ.over) gzSkillTick(); }, 200);
}
function gzSkillHud() {
  /* b411: العدّاد كان بيختفي في الألعاب اللي ملهاش goal — بقى دايماً ١٠ */
  const _g = (GZ_SK[GZ.k] || {}).goal || 10;
  const _prog = _g ? `<span class="kbd">${fmt(Math.min(GZ.qn || 0, _g))} من ${fmt(_g)}</span>` : '';
  gzHud(`${_prog}<span class="gzhearts">${Array.from({ length: (GZ_SK[GZ.k] || GZ_SK.gq).hearts }).map((x, i) => `<i class="${i < GZ.hearts ? 'on' : ''}">${IC.heart || ''}</i>`).join('')}</span><span class="kbd">${fmt(GZ.score)} نقطة</span>${GZ.combo > 1 ? `<span class="chip">×${arDigits(fmt(GZ.combo))}</span>` : ''}`);
}
function gzSkillTick() {
  if (!GZ || !GZ.qend) return;
  const secs = (GZ_SK[GZ.k] || GZ_SK.gq).secs;
  const left = Math.max(0, GZ.qend - Date.now());
  const total = GZ.qlen || (secs * 1000);
  const bar = document.getElementById('gqbar');
  /* b378: الشريط كان بيقسم على ١٢ ثانية دايمًا — فبيبدأ فوق ١٠٠٪ في ml/ss/sg */
  if (bar) bar.style.width = Math.max(0, Math.min(100, Math.round((left / total) * 100))) + '%';
  const t = document.getElementById('gzhptxt');
  if (t) t.textContent = arDigits(String(Math.ceil(left / 1000))) + ' ث';
  if (left <= 0) gzSkillAnswer(false, '', null, true);
}
function gzSkillNext() {
  if (!GZ || GZ.over) return;
  const k = GZ.k;
  /* b406: «الجملة الناقصة» ليها لوحتها الخاصة — gzSkillNext العام كان بيسيبها واقفة */
  if (k === 'sg' && typeof gzGapNext === 'function') { try { gzGapNext(); } catch (e) {} return; }
  /* ت1556: الكلمة الناقصة والأصوات ليهم لوحاتهم الخاصة — من غير كده الجولة بتقف بعد أول سؤال */
  if (k === 'ss' && typeof gzSoundsNext === 'function') { try { gzSoundsNext(); } catch (e) {} return; }
  if (k === 'ml' && typeof gzMissingNext === 'function') { try { gzMissingNext(); } catch (e) {} return; }
  const pool = gzSkillPool(k);
  let box = document.getElementById('gqbody');
  if (!box) { /* b354: حاوية اختفت (رندر جديد) — نعيد بناء الهيكل بدل شاشة فاضية */
    if (!GZ.rebuilt) { GZ.rebuilt = 1; try { gzSkillInit(); } catch (e) {} }
    return;
  }
  if (!pool.length) return;
  if (GZ.i == null || GZ.i >= pool.length) { GZ.i = 0; }
  const it = pool[GZ.i++];
  GZ.cur = it;
  GZ.answered = false;
  GZ.qn++;
  const esc = (x) => String(x == null ? '' : x).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  if (k === 'gq') {
    const opts = shuffle([it.ans].concat(shuffle(it.opts.filter((o) => String(o).trim() !== it.ans)).slice(0, 3)));
    box.innerHTML = `<div class="gzq">
      <p class="sub" style="text-align:center;margin-bottom:10px">${esc(it.q)}</p>
      <div class="gopts">${opts.map((o, i) => `<button class="gopt" data-gzopt="${i}">${esc(o)}</button>`).join('')}</div>
    </div>`;
    box.querySelectorAll('[data-gzopt]').forEach((b) => b.addEventListener('click', () => { if (!GZ.answered) gzSkillAnswer(String(b.textContent).trim() === String(it.ans).trim(), b.textContent, b); }));
  } else if (k === 'ls') {
    const opts = shuffle([it].concat(shuffle(pool.filter((x) => x.id !== it.id)).slice(0, 3)));
    box.innerHTML = `<div class="gzq">
      <button class="btn primary full" id="gzsay2" style="margin-bottom:6px">${ico('vol', 18)} اسمع الجملة</button>
      <button type="button" class="gzreveal" data-reveal="${esc(it.en)}">مش سامع؟ اعرض الكلمة</button>
      <div class="gopts">${opts.map((o, i) => `<button class="gopt" data-gzopt="${i}" dir="ltr" style="direction:ltr;text-align:left;unicode-bidi:isolate">${esc(o.en)}</button>`).join('')}</div>
    </div>`;
    const say = () => { try { speak(it.en); } catch (e) {} };
    say();
    const b2 = document.getElementById('gzsay2');
    if (b2) b2.addEventListener('click', say);
    box.querySelectorAll('[data-gzopt]').forEach((b) => b.addEventListener('click', () => { if (!GZ.answered) gzSkillAnswer(b.getAttribute('data-gzopt') !== '' && String(b.textContent).trim() === String(it.en).trim(), b.textContent, b); }));
  } else if (k === 'ord') {
    const words = String(it.en).replace(/[.؟!?]+$/, '').split(/\s+/).filter(Boolean);
    const mixed = shuffle(words.slice());
    GZ.build = [];
    /* ت1556: القفل القديم (كلمات السؤال اللي فات) كان بيفضل — الجملة الجديدة تتقفل من أول كلمة */
    GZ.used = [];
    box.innerHTML = `<div class="gzq">
      <p class="sub" style="text-align:center;margin-bottom:6px">رتّب الكلمات — الجملة تبدأ بحرف كبير</p>
      <div class="gorder" id="gorder" dir="ltr"></div>
      <div class="gtiles2" id="gtiles2">${mixed.map((w, i) => `<button class="gtile2" data-gzw="${i}">${esc(w)}</button>`).join('')}</div>
    </div>`;
    const draw = () => {
      const o = document.getElementById('gorder');
      if (o) o.textContent = GZ.build.join(' ');
      const t = document.getElementById('gtiles2');
      /* b367: القفل كان بالنص — كلمة مكرّرة كانت بتقفل التانية وتبقى الجملة مستحيلة.
         القفل بقى برقم الكارت (data-gzw) اللي اتاخد. */
      if (t) t.querySelectorAll('[data-gzw]').forEach((b) => { const used = (GZ.used || []).indexOf(Number(b.getAttribute('data-gzw'))) >= 0; b.disabled = used; b.style.opacity = used ? '.35' : '1'; });
      if (GZ.build.length === words.length) gzSkillAnswer(GZ.build.join(' ') === words.join(' '), GZ.build.join(' '), null);
    };
    box.querySelectorAll('[data-gzw]').forEach((b) => b.addEventListener('click', () => { if (!GZ.answered) { GZ.used = GZ.used || []; GZ.used.push(Number(b.getAttribute('data-gzw'))); GZ.build.push(b.textContent); draw(); } }));
    GZ.reset = () => { GZ.build = []; GZ.used = []; draw(); };
  } else if (k === 'rd') {
    /* b354: سؤال فهم حقيقي من readingq.json (٢٤ قصة × ٣ أسئلة) */
    const rqMap = (typeof RQ !== 'undefined' && RQ) ? RQ : null;
    const qs = (rqMap && rqMap[it.id]) || [];
    if (!qs.length) {
      box.innerHTML = `<div class="gzq gzdone"><p class="h1" style="text-align:center">الحلقة دي لسه من غير أسئلة</p>
        <p class="sub" style="text-align:center;margin-top:6px">${String(it.id || '')} — النص موجود بس مفيش أسئلة فهم ليه.</p>
        <button class="btn primary full" data-go="skills" style="margin-top:12px">افتح المهارات</button></div>`;
      return;
    }
    const q = qs[Math.floor(Math.random() * qs.length)];
    const ai = Math.max(0, Math.min(q.options.length - 1, Number(q.a) || 0));
    const right = String(q.options[ai]);
    const opts = shuffle(q.options.map((o, i) => ({ t: String(o), ok: i === ai })));
    GZ.cur = Object.assign({}, it, { right: right, q: q });
    box.innerHTML = `<div class="gzq">
      <div class="card" style="padding:12px;max-height:170px;overflow:auto"><p class="sub" dir="ltr" style="direction:ltr;text-align:left;unicode-bidi:isolate;line-height:1.8">${esc(String(it.text).slice(0, 700))}</p></div>
      <p class="sub" style="margin:10px 0 6px;font-weight:800" dir="ltr">${esc(q.q)}</p>
      <div class="gopts">${opts.map((o, i) => `<button class="gopt" data-gzopt="${i}" dir="ltr" style="direction:ltr;text-align:left;unicode-bidi:isolate">${esc(o.t)}</button>`).join('')}</div>
    </div>`;
    box.querySelectorAll('[data-gzopt]').forEach((b, i) => b.addEventListener('click', () => { if (!GZ.answered) gzSkillAnswer(!!opts[i].ok, b.textContent, b); }));
  }
  GZ.qlen = (GZ_SK[k] || GZ_SK.gq).secs * 1000;
  GZ.qend = Date.now() + GZ.qlen;
  gzSkillHud();
}
function gzSkillAnswer(ok, said, btn, timeout) {
  if (!GZ || GZ.answered || GZ.over) return;
  GZ.answered = true;
  GZ.qend = 0;
  const g = GAMES[GZ.k] || {};
  if (ok) {
    GZ.combo++; GZ.bestCombo = Math.max(GZ.bestCombo, GZ.combo); GZ.ok++;
    GZ.score += 10 + Math.min(10, (GZ.combo - 1) * 2);
    try { skHit(g.skill || 'grammar', true); } catch (e) {}
    try { addStudy(1); addXp(4); } catch (e) {}
    gzSnd('ok'); try { haptic(10); } catch (e) {}
    if (btn) btn.classList.add('good');
  } else {
    GZ.combo = 0; GZ.bad++; GZ.hearts--;
    try { skHit(g.skill || 'grammar', false); } catch (e) {}
    try { addStudy(1); } catch (e) {}
    gzSnd('no'); try { haptic([16, 40, 16]); } catch (e) {}
    if (btn) btn.classList.add('bad');
    /* الصح بيتعلّم */
    try {
      const cur = GZ.cur || {};
      /* b406: 'sg' (الجملة الناقصة) كان ناقص من السلسلة — الصح مكانش بيتعلّم والسؤال بيتجمّد */
      const right = (GZ.k === 'gq' || GZ.k === 'sg') ? (cur.ans || cur.answer) : GZ.k === 'ls' ? cur.en : GZ.k === 'rd' ? cur.right : (cur.en || '');
      Array.from(document.querySelectorAll('[data-gzopt]')).forEach((b) => { if (String(b.textContent).trim() === String(right).trim()) b.classList.add('good'); });
      if (GZ.k === 'ord' && cur.en) {
        /* b410: الجملة الإنجليزية جوه نص عربي كانت بتتقلب — عزل LTR */
        try { toast('الجملة الصح: ' + String(cur.en).slice(0, 70)); } catch (e) {}
      }
    } catch (e) {}
  }
  gzSkillHud();
  if (GZ.hearts <= 0) { setTimeout(() => gzEnd('خلصت القلوب', 'جرّب تاني — كل جولة أسئلة جديدة.', GZ.score), 700); return; }
  /* b373: هدف الجولة — فوز عند الوصول للهدف */
  const _goal = (GZ_SK[GZ.k] || {}).goal || 0;
  if (_goal && GZ.qn >= _goal) {
    setTimeout(() => gzEnd('خلصت الجولة ✓', 'أجبت ' + fmt(GZ.qn) + ' سؤال · ' + fmt(GZ.ok) + ' صح · ' + fmt(GZ.bad) + ' غلط.', GZ.score), 700);
    return;
  }
  setTimeout(() => { if (GZ && !GZ.over) gzSkillNext(); }, ok ? 420 : 1800);
}

/* ================= b353: الألعاب الزيادة ================= */
/* ١) الكلمة الناقصة: حرفين مخفيين وشبكة ١٢ حرف */
function gzMissingInit() {
  GZ.hearts = 3; GZ.qn = 0; GZ.combo = 0; GZ.answered = false; GZ.qend = 0;
  gzBody(`<div class="gboss"><div class="gbosshead"><span class="gzbossico">${gzIco('grid')}</span><span class="kbd" id="gzhptxt"></span></div><div class="gqtimer"><i id="gqbar"></i></div></div><div id="gqbody"></div>`);
  gzMissingNext();
  GZ_T = setInterval(() => { if (GZ && GZ.k === 'ml' && !GZ.over) gzSkillTick(); }, 200);
}
function gzMissingNext() {
  if (!GZ || GZ.over) return;
  GZ.answered = false;   /* ت1556: القفل كان بيفضل بعد أول سؤال */
  GZ.qn = (GZ.qn || 0) + 1;   /* ت1556: العدّاد كان واقف على صفر */
  const pool = gameWordPool().filter((w) => /^[A-Za-z]{4,12}$/.test(String(w.en || '').trim()));
  if (!pool.length) { gzEnd('مفيش كلمات', 'القسم ده مفيهوش كلمات مفردة كفاية.', GZ.score); return; }
  const w = pool[Math.floor(Math.random() * pool.length)];
  const word = String(w.en).toLowerCase();
  const idx = [];
  while (idx.length < 2) { const i = 1 + Math.floor(Math.random() * (word.length - 2)); if (idx.indexOf(i) < 0) idx.push(i); }
  idx.sort((a, b) => a - b);
  GZ.cur = Object.assign({}, w, { word: word, idx: idx, typed: [] });
  /* b356: كل فراغ = حرف واحد، في خانة واضحة — عدد الفراغات = عدد الحروف الناقصة */
  const shown = word.split('').map((ch, i) => `<span class="gch${idx.indexOf(i) >= 0 ? ' blank' : ''}">${idx.indexOf(i) >= 0 ? '_' : ch}</span>`).join('');
  const alpha = 'abcdefghijklmnopqrstuvwxyz'.split('');
  const fill = shuffle(alpha.filter((c) => word.indexOf(c) < 0)).slice(0, 10);
  const grid = shuffle(idx.map((i) => word[i]).concat(fill));
  const box = document.getElementById('gqbody');
  if (!box) return;
  box.innerHTML = `<div class="gzq">
    <p class="sub" style="text-align:center;margin-bottom:4px">${String(w.ar || '')}</p>
    <div class="gorder" id="gmiss" style="font-size:24px;letter-spacing:3px">${shown}</div>
    <div class="gtiles2" id="gmissgrid">${grid.map((c, i) => `<button class="gtile2" data-gzL="${i}">${c}</button>`).join('')}</div>
  </div>`;
  const draw = () => {
    const el = document.getElementById('gmiss');
    if (el) el.innerHTML = word.split('').map((ch, i) => `<span class="gch${idx.indexOf(i) >= 0 && !GZ.cur.typed[idx.indexOf(i)] ? ' blank' : ''}">${idx.indexOf(i) >= 0 ? (GZ.cur.typed[idx.indexOf(i)] || '_') : ch}</span>`).join('');
    if (GZ.cur.typed.length === idx.length) {
      /* b378: ml كان بيحاسب على ترتيب الدوس — الحرفين الصح بالعكس كانوا بيتحسبوا غلط */
      const ok = GZ.cur.typed.slice().sort().join('') === idx.map((i) => word[i]).sort().join('');
      gzSkillAnswer(ok, word, null);
    }
  };
  box.querySelectorAll('[data-gzL]').forEach((b) => b.addEventListener('click', () => {
    if (!GZ.answered) { GZ.cur.typed.push(b.textContent); draw(); }
  }));
  GZ.qlen = 30000;
  GZ.qend = Date.now() + GZ.qlen;
  gzSkillHud();
}
/* ٢) صيّاد الأزواج: ٨ كروت مقلوبة، ٤ أزواج، ٦٠ ثانية */
function gzPairsInit() {
  GZ.hearts = 3; GZ.qn = 0; GZ.combo = 0; GZ.answered = false; GZ.qend = Date.now() + 60000; GZ.open = []; GZ.done = {};
  gzBody(`<div class="gboss"><div class="gbosshead"><span class="gzbossico">${gzIco('layers')}</span><b>صيّاد الأزواج</b><span class="kbd" id="gzhptxt"></span></div><div class="gqtimer"><i id="gqbar"></i></div></div><div id="gqbody"></div>`);
  const pool = gameWordPool();
  /* b401: البنك ممكن يخلص — لوحة فاضية أسوأ من شاشة نهاية */
  if (!Array.isArray(pool) || pool.length < 4) { gzEnd('خلصت الكلمات', 'مفيش كلمات كفاية في وحداتك المفتوحة.', GZ.score); return; }
  const four = shuffle(pool.slice()).slice(0, 4);
  const cards = [];
  four.forEach((w) => { cards.push({ id: w.id, side: 'en', text: w.en, w }); cards.push({ id: w.id, side: 'ar', text: w.ar, w }); });
  GZ.cards = shuffle(cards);
  const box = document.getElementById('gqbody');
  if (box) box.innerHTML = `<div class="gzq"><p class="sub" style="text-align:center;margin-bottom:8px">لمّ ٤ أزواج — الكلمة ومعناها</p>
    <div class="gtiles">${GZ.cards.map((c, i) => `<button class="gtile" data-gzc="${i}" data-face="down"><span class="gcardface">؟</span></button>`).join('')}</div></div>`;
  box.querySelectorAll('[data-gzc]').forEach((b) => b.addEventListener('click', () => gzPairsPick(+b.getAttribute('data-gzc'), b)));
  GZ_T = setInterval(() => { if (!GZ || GZ.k !== 'ph' || GZ.over) return; const left = Math.max(0, GZ.qend - Date.now()); const bar = document.getElementById('gqbar'); if (bar) bar.style.width = Math.round((left / 60000) * 100) + '%'; const t = document.getElementById('gzhptxt'); if (t) t.textContent = arDigits(String(Math.ceil(left / 1000))) + ' ث'; if (left <= 0) gzEnd('خلص الوقت', 'لمّيت ' + fmt(Object.keys(GZ.done).length) + ' من ٤ أزواج.', GZ.score); }, 200);
  gzSkillHud();
}
function gzPairsPick(i, btn) {
  if (!GZ || GZ.answered || GZ.over) return;
  const c = GZ.cards[i];
  if (!c || GZ.done[c.id] || btn.getAttribute('data-face') === 'up') return;
  btn.setAttribute('data-face', 'up');
  btn.innerHTML = `<span class="gcardface ${c.side === 'en' ? 'en' : ''}" ${c.side === 'en' ? 'dir="ltr"' : ''}>${String(c.text)}</span>`;
  GZ.open.push({ i: i, c: c, btn: btn });
  if (GZ.open.length < 2) return;
  const [a, b] = GZ.open;
  GZ.open = [];
  const same = a.c.id === b.c.id && a.c.side !== b.c.side;
  GZ.answered = true;
  setTimeout(() => {
    if (!GZ || GZ.over) return;
    if (same) {
      GZ.done[a.c.id] = 1; GZ.combo++; GZ.ok++; GZ.score += 15;
      a.btn.classList.add('good'); b.btn.classList.add('good');
      try { gzOk(a.c.w, 'recall'); } catch (e) {}
      gzSnd('ok');
      if (Object.keys(GZ.done).length >= 4) { gzEnd('لمّيت الأربعة', 'كل الأزواج في الوقت.', GZ.score + 20); return; }
    } else {
      GZ.combo = 0; GZ.bad++; GZ.hearts--; GZ.score = Math.max(0, GZ.score - 2);
      a.btn.setAttribute('data-face', 'down'); b.btn.setAttribute('data-face', 'down');
      a.btn.innerHTML = '<span class="gcardface">؟</span>'; b.btn.innerHTML = '<span class="gcardface">؟</span>';
      gzSnd('no');
      /* b378: القلوب كانت معروضة ومش شغالة — الغلطة بقت تنقّص قلب */
      if (GZ.hearts <= 0) { setTimeout(() => gzEnd('خلصت القلوب', 'لمّيت ' + fmt(Object.keys(GZ.done).length) + ' من ٤ أزواج — جرّب تاني.', GZ.score), 600); return; }
    }
    GZ.answered = false;
    gzSkillHud();
  }, same ? 320 : 620);
}
/* ٣) الأصوات المتشابهة: تسمع كلمة وتختار من ٤ */
function gzSoundsInit() {
  GZ.hearts = 3; GZ.qn = 0; GZ.combo = 0; GZ.answered = false; GZ.qend = 0;
  gzBody(`<div class="gboss"><div class="gbosshead"><span class="gzbossico">${gzIco('vol')}</span><b>الأصوات المتشابهة</b><span class="kbd" id="gzhptxt"></span></div><div class="gqtimer"><i id="gqbar"></i></div></div><div id="gqbody"></div>`);
  gzSoundsNext();
  GZ_T = setInterval(() => { if (GZ && GZ.k === 'ss' && !GZ.over) gzSkillTick(); }, 200);
}
function gzPhonicsWords() {
  /* b374: قسم «من الصفر» بيلعب كلمات الصفر، والكتاب بيلعب الصوتيات */
  if (GZD.ss && GZD.ssSec === gzSecTag()) return GZD.ss;
  GZD.ssSec = gzSecTag();
  const BL = (typeof BOOKL !== 'undefined' && BOOKL) ? BOOKL : {};
  const out = [];
  const _pick = gzSecTag() === 'zero'
    ? (id) => String((BL[id] || {}).course_key) === 'zero'
    : (id) => String((BL[id] || {}).course_key) === 'phonics';
  Object.keys(BL).filter(_pick).forEach((id) => {
    ((BL[id].words || [])).forEach((w) => {
      const en = String((w && w.en) || '').trim();
      if (!en || /[\u0600-\u06FF]/.test(en) || en.split(/\s+/).length > 2) return;
      out.push({ id: 'ph:' + id + ':' + en, en: en, ar: String((w && w.ar) || ''), pr: String((w && w.sound) || ''), t: 'phonics' });
    });
  });
  GZD.ss = out;
  return out;
}
function gzLev(a, b) {
  a = String(a).toLowerCase(); b = String(b).toLowerCase();
  if (Math.abs(a.length - b.length) > 2) return 9;
  const dp = Array.from({ length: a.length + 1 }, (x, i) => [i].concat(new Array(b.length).fill(0)));
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length];
}
/* b355: جيران صوتيون حقيقيون بس — فرق حرفين كحد أقصى (ship/sheep · sit/seat · bit/beat) */
function gzSoundPairs() {
  if (GZD.pairs) return GZD.pairs;
  const pool = gzPhonicsWords();
  const out = [];
  pool.forEach((w) => {
    const near = pool.filter((x) => x.en.toLowerCase() !== w.en.toLowerCase() && gzLev(x.en, w.en) <= 2);
    if (near.length >= 3) out.push({ w: w, near: near });
  });
  GZD.pairs = out;
  return out;
}
function gzSoundsNext() {
  if (!GZ || GZ.over) return;
  GZ.answered = false;   /* ت1556: القفل كان بيفضل بعد أول سؤال */
  const pairs = gzSoundPairs();
  if (pairs.length < 4) {
    const box0 = document.getElementById('gqbody');
    if (box0) box0.innerHTML = `<div class="gzq gzdone"><p class="h1" style="text-align:center">اللعبة محتاجة كلمات متشابهة أكتر</p>
      <p class="sub" style="text-align:center;margin-top:6px">كورس الأصوات فيه ${fmt(gzPhonicsWords().length)} كلمة، ومنهم ${fmt(pairs.length)} بس ليهم جيران صوتيين (فرق حرفين أو أقل). مش هنحط كلمات عشوائية ونسميها «متشابهة».</p>
      <button class="btn primary full" data-go="skills" style="margin-top:12px">افتح المهارات</button></div>`;
    return;
  }
  const pick = pairs[Math.floor(Math.random() * pairs.length)];
  const w = pick.w;
  GZ.qn = (GZ.qn || 0) + 1;   /* b411: العدّاد كان واقف على صفر في «استماع» */
  const distract = shuffle(pick.near.slice()).slice(0, 3);
  /* b355: المشتتات من الجيران الصوتيين — نفس الطول أو حرف واحد فرق أو نفس القافية */
  const lev = (a, b) => {
    a = String(a).toLowerCase(); b = String(b).toLowerCase();
    if (Math.abs(a.length - b.length) > 2) return 9;
    const dp = Array.from({ length: a.length + 1 }, (x, i) => [i].concat(new Array(b.length).fill(0)));
    for (let j = 0; j <= b.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return dp[a.length][b.length];
  };
  const same = (a, b) => {
    const x = String(a).toLowerCase(), y = String(b).toLowerCase();
    if (x === y) return false;
    if (x.slice(-2) === y.slice(-2)) return true;          /* نفس القافية */
    if (x[0] === y[0] && Math.abs(x.length - y.length) <= 1) return true;
    return lev(x, y) <= 2;
  };
  /* b378: المشتتات كانت ممكن تكرّر نفس الكلمة أو تكرّر الإجابة — بقوا فريدين وبعيدين عن الإجابة */
  const seen = {};
  const uniq = [];
  [w].concat(distract).forEach((x) => {
    const k = String((x && x.en) || '').toLowerCase().trim();
    if (!k || seen[k]) return;
    seen[k] = 1; uniq.push(x);
  });
  const opts = shuffle(uniq.slice(0, 4));
  GZ.cur = w;
  const box = document.getElementById('gqbody');
  if (!box) return;
  box.innerHTML = `<div class="gzq">
    <button class="btn primary full" id="gzsay3" style="margin-bottom:6px">${ico('vol', 18)} اسمع الكلمة</button>
    <button type="button" class="gzreveal" data-reveal="${String(w.en).replace(/"/g, '&quot;')}">مش سامع؟ اعرض الكلمة</button>
    <div class="gopts">${opts.map((o, i) => `<button class="gopt" data-gzopt="${i}" dir="ltr" style="direction:ltr;text-align:left;unicode-bidi:isolate">${String(o.en)}</button>`).join('')}</div>
  </div>`;
  const say = () => { try { speak(w.en); } catch (e) {} };
  say();
  const b = document.getElementById('gzsay3');
  if (b) b.addEventListener('click', say);
  box.querySelectorAll('[data-gzopt]').forEach((x) => x.addEventListener('click', () => { if (!GZ.answered) gzSkillAnswer(String(x.textContent).trim() === w.en, x.textContent, x); }));
  GZ.qlen = 15000;
  GZ.qend = Date.now() + GZ.qlen;
  gzSkillHud();
}
/* ٤) الجملة الناقصة: أي بند فيه فراغ وإجابة */
function gzGapInit() {
  GZ.hearts = 3; GZ.qn = 0; GZ.combo = 0; GZ.answered = false; GZ.qend = 0;
  gzBody(`<div class="gboss"><div class="gbosshead"><span class="gzbossico">${gzIco('brain')}</span><b>الجملة الناقصة</b><span class="kbd" id="gzhptxt"></span></div><div class="gqtimer"><i id="gqbar"></i></div></div><div id="gqbody"></div>`);
  gzGapNext();
  GZ_T = setInterval(() => { if (GZ && GZ.k === 'sg' && !GZ.over) gzSkillTick(); }, 200);
}
function gzGapNext() {
  if (!GZ || GZ.over) return;
  GZ.answered = false;   /* ت1556: القفل كان بيفضل بعد أول سؤال فالجولة بتقف */
  const pool = gzGapItems();
  if (pool.length < 4) { gzEnd('مفيش بنود', 'الحلقات اللي فتحتها مش فيها جمل بفراغات كفاية.', GZ.score); return; }
  const it = pool[Math.floor(Math.random() * pool.length)];
  GZ.cur = it;
  GZ.qn = (GZ.qn || 0) + 1;   /* b411: العدّاد كان واقف على صفر في «الجملة الناقصة» */
  const opts = shuffle([it.ans].concat(shuffle(it.opts.filter((o) => String(o).trim() !== it.ans)).slice(0, 3)));
  const box = document.getElementById('gqbody');
  if (!box) return;
  box.innerHTML = `<div class="gzq">
    <p class="sub" style="text-align:center;margin-bottom:10px">${String(it.q).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))}</p>
    <div class="gopts">${opts.map((o, i) => `<button class="gopt" data-gzopt="${i}">${String(o)}</button>`).join('')}</div>
  </div>`;
  box.querySelectorAll('[data-gzopt]').forEach((b) => b.addEventListener('click', () => { if (!GZ.answered) gzSkillAnswer(String(b.textContent).trim() === String(it.ans).trim(), b.textContent, b); }));
  GZ.qlen = 12000;
  GZ.qend = Date.now() + GZ.qlen;
  gzSkillHud();
}

/* ---------- ربط الشاشة بالجولة ---------- */
function gzBind() {
  const modeBox = document.getElementById('gzmode');
  const cur = GZ ? GZ.mode : ((S.gmode === 'type' || S.gmode === 'listen') ? S.gmode : 'tap');
  if (modeBox) {
    modeBox.querySelectorAll('[data-gzmode]').forEach((b) => {
      b.classList.toggle('on', b.getAttribute('data-gzmode') === cur);
      b.addEventListener('click', () => {
        if (!GZ || GZ.over) return;
        GZ.mode = b.getAttribute('data-gzmode');
        S.gmode = GZ.mode; try { save(); } catch (e) {}
        modeBox.querySelectorAll('[data-gzmode]').forEach((x) => x.classList.toggle('on', x === b));
        /* b403: تغيير الوضع في نص الجولة كان بيقول «من السؤال الجاي» ومش بيأثر — بقى يعيد اللوحة الحالية بالنمط الجديد */
        toast('النمط: ' + ({ tap: 'لمس', type: 'كتابة', listen: 'استماع' })[GZ.mode]);
        try { if (GZ.k === 'match' && !GZ.over) { GZ_LOCK = false; GZ.answered = false; GZ.board = []; gzMatchBoard(); } } catch (e) {}
      });
    });
  }
  const k = GAMES[route.k] ? route.k : 'match';
  const body = document.getElementById('gzbody');
  const empty = !body || !body.children.length;
  if (!GZ || GZ.k !== k || (empty && !(GZ && GZ.over))) gzStart(k);
}

/* لوحة «المطابقة» بنمط الكتابة: ٤ معاني عربي، وانت تكتب الكلمة الإنجليزية */
function gzMatchTypeBoard(words) {
  /* b400: وضع الكتابة مكانش بيعمل حارس للكلمات القليلة — بعد ما البنك يخلص كانت اللوحة تطلع فاضية */
  if (!Array.isArray(words) || words.length < 2) { gzEnd('خلصت الكلمات', 'مفيش كلمات كفاية في وحداتك المفتوحة.', GZ.score); return; }
  const box = gzBody(`<div class="gzq">
    <p class="sub" style="text-align:center;margin-bottom:8px">اكتب الكلمة الإنجليزية لكل معنى</p>
    <div class="grows">
      ${words.map((w, i) => `<div class="grow2" data-gzrow="${i}">
        <div class="growar">${escH(w.ar)}</div>
        <input class="gzin" dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="اكتب بالإنجليزي…" data-gzin="${i}">
        <button class="btn" data-gzrowok="${i}">تحقق</button>
      </div>`).join('')}
    </div>
  </div>`);
  if (!box) return;
  GZ.rowDone = {};
  const check = (i) => {
    if (!GZ || GZ.over) return;
    const w = words[i];
    if (!w || GZ.rowDone[i]) return;
    const inp = box.querySelector('[data-gzin="' + i + '"]');
    const row = box.querySelector('[data-gzrow="' + i + '"]');
    const val = inp ? inp.value : '';
    /* b400: «تحقق» على حقل فاضي كان بيخصم نقطتين بصمت — مفيش خصم على فراغ */
    if (!String(val).trim()) { try { if (inp) inp.focus(); } catch (e) {} return; }
    const ok = gzNorm(val) === gzNorm(w.en);
    if (ok) {
      GZ.rowDone[i] = 1;
      if (row) { row.classList.add('done'); }
      GZ.combo++;
      GZ.bestCombo = Math.max(GZ.bestCombo, GZ.combo);
      GZ.score += 12;
      GZ.ok++;
      gzOk(w, 'produce');
      gzMatchTick();
      if (Object.keys(GZ.rowDone).length >= words.length) {
        GZ.b++;
        if (GZ.b >= GZ_MATCH.boards) {
          const secs = Math.round(gzMatchElapsed() / 1000);
          gzEnd('خلصت المطابقة', `${fmt(GZ.b)} لوحات في ${fmt(secs)} ثانية.`, GZ.score);
        } else {
          GZ_LOCK = true;
          setTimeout(() => { GZ_LOCK = false; if (GZ && !GZ.over) gzMatchBoard(); }, 420);
        }
      }
    } else {
      GZ.combo = 0; GZ.bad++; GZ.score = Math.max(0, GZ.score - 2); GZ.pen += GZ_MATCH.pen;
      if (!GZ.failed[w.id]) { GZ.failed[w.id] = 1; gzBad(w, 'produce', val, 'اكتب الكلمة: ' + (w.ar || w.en || '')); }
      if (row) {
        row.classList.add('bad');
        /* b400: كان الكارت بيرجع أبيض زي ما هو والجولة بتعلّق — دلوقتي الصح بيظهر والسطر يتقفل */
        if (!row.querySelector('.gzans')) {
          const k = document.createElement('div');
          k.className = 'gzans';
          k.style.cssText = 'font-size:13px;font-weight:800;color:var(--violet);margin-top:6px;text-align:center';
          k.textContent = 'الصح: ' + (w.en || '');
          row.appendChild(k);
        }
        GZ.rowDone[i] = 1;
        setTimeout(() => { if (row) row.classList.remove('bad'); }, 500);
        if (Object.keys(GZ.rowDone).length >= words.length) {
          GZ.b++;
          if (GZ.b >= GZ_MATCH.boards) { const secs = Math.round(gzMatchElapsed() / 1000); gzEnd('خلصت المطابقة', `${fmt(GZ.b)} لوحات في ${fmt(secs)} ثانية.`, GZ.score); }
          else { GZ_LOCK = true; setTimeout(() => { GZ_LOCK = false; if (GZ && !GZ.over) gzMatchBoard(); }, 420); }
        }
      }
      gzMatchTick();
    }
  };
  box.querySelectorAll('[data-gzrowok]').forEach((b) => b.addEventListener('click', () => check(+b.getAttribute('data-gzrowok'))));
  box.querySelectorAll('[data-gzin]').forEach((inp) => inp.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    check(+inp.getAttribute('data-gzin'));
  }));
  gzMatchTick();
}
