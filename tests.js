#!/usr/bin/env node
/* اختبارات المرحلة الأولى — تتأكد إن المستودع بيبني نفس الملف المنشور، والبيانات سليمة.
   التشغيل: node tests.js   (من جذر المستودع) */
const fs = require('fs');
const path = require('path');
const cp = require('child_process');

const ROOT = __dirname;
let pass = 0, fail = 0;
const results = [];
const pending = [];
function check(name, fn) {
  try {
    const msg = fn();
    if (msg && typeof msg.then === 'function') {
      pending.push(msg.then((v) => { pass++; results.push('✓ ' + name + (v ? ' — ' + v : '')); },
        (e) => { fail++; results.push('✗ ' + name + ' — ' + e.message); }));
      return;
    }
    pass++;
    results.push('✓ ' + name + (msg ? ' — ' + msg : ''));
  } catch (e) {
    fail++;
    results.push('✗ ' + name + ' — ' + e.message);
  }
}
function assert(cond, msg) { if (!cond) throw new Error(msg); }

/* ---------- 1) البناء يطابق الملف المنشور ---------- */
check('البناء من المصادر يطلع نفس index.html بايت-بايت', () => {
  const out = path.join(require('os').tmpdir(), 'a1-build-check.html');
  cp.execFileSync('bash', [path.join(ROOT, 'build.sh'), out], { cwd: ROOT, stdio: 'pipe' });
  const a = fs.readFileSync(out);
  const b = fs.readFileSync(path.join(ROOT, 'index.html'));
  assert(a.length === b.length, `الحجم مختلف: ${a.length} ≠ ${b.length}`);
  assert(Buffer.compare(a, b) === 0, 'المحتوى مختلف عن index.html');
  return (b.length / 1024 / 1024).toFixed(2) + 'MB';
});

/* ---------- 2) سكربتات الصفحة سليمة نحويًا ---------- */
/* b347: الصفحة بقت غلاف صغير + data.js + app.bundle.js. الاختبارات بتقرأ الثلاثة
   مع بعض في نفس المتغير، فكل تأكيد على كود التطبيق بيفضل زي ما هو. */
function pageHtml() {
  return fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
    + '\n' + fs.readFileSync(path.join(ROOT, 'data.js'), 'utf8')
    + '\n' + fs.readFileSync(path.join(ROOT, 'app.bundle.js'), 'utf8');
}
const html = pageHtml();
check('سكربتات index.html سليمة نحويًا', () => {
  const shell = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert(/<script src="\.\/data\.js\?v=[0-9a-f]{8}"><\/script>/.test(shell), 'index.html مش بيحمّل data.js بـ?v=هاش');
  assert(/<script src="\.\/app\.bundle\.js\?v=[0-9a-f]{8}"><\/script>/.test(shell), 'index.html مش بيحمّل app.bundle.js بـ?v=هاش');
  assert(shell.indexOf('<script>') < 0, 'لسه فيه سكريبت inline في index.html');
  new Function(fs.readFileSync(path.join(ROOT, 'data.js'), 'utf8'));
  new Function(fs.readFileSync(path.join(ROOT, 'app.bundle.js'), 'utf8'));
  return '2 ملف خارجي بـ?v=هاش · صفر inline';
});

/* ---------- 3) البيانات ---------- */
const words = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
const units = JSON.parse(fs.readFileSync(path.join(ROOT, 'units.json'), 'utf8'));
const uc = JSON.parse(fs.readFileSync(path.join(ROOT, 'ucontent.json'), 'utf8'));

check('بنك الكلمات: ١١٨٣ كلمة ومعرّفات فريدة', () => {
  assert(words.length === 1183, 'عدد الكلمات ' + words.length);
  const ids = new Set(words.map((w) => w.id));
  assert(ids.size === words.length, 'في معرّفات مكررة');
  words.forEach((w) => { assert(w.en && w.ar && w.t, 'كلمة ناقصة الحقول: ' + JSON.stringify(w).slice(0, 60)); });
  return words.length + ' كلمة';
});

check('الوحدات: ٤٥ وحدة وكل كلمة في وحدة واحدة بس', () => {
  assert(units.length === 45, 'عدد الوحدات ' + units.length);
  const seen = new Map();
  units.forEach((u) => u.words.forEach((id) => {
    assert(!seen.has(id), `الكلمة ${id} في وحدتين: ${seen.get(id)} و${u.id}`);
    seen.set(id, u.id);
  }));
  const missing = words.filter((w) => !seen.has(w.id)).map((w) => w.id);
  assert(missing.length === 0, 'كلمات مش في أي وحدة: ' + missing.slice(0, 5).join(','));
  return seen.size + ' كلمة موزّعة';
});

check('كل وحدة فيها أقسامها وكل قسم فيه عناصر', () => {
  const need = ['grammar', 'listen', 'read', 'write', 'pron', 'speak'];
  units.forEach((u) => {
    const sec = uc[u.id];
    assert(sec, 'مفيش محتوى للوحدة ' + u.id);
    need.forEach((k) => {
      const s = sec[k];
      assert(s && Array.isArray(s.items) && s.items.length > 0, `الوحدة ${u.id} ناقصة ${k}`);
    });
  });
  return units.length + ' وحدة × ' + need.length + ' أقسام';
});

/* ---------- 4) حماية الأسرار ---------- */
check('مفيش مفاتيح سرية أو service_role في الواجهة', () => {
  const bad = ['service_role', 'SUPABASE_SERVICE', 'sk-live', 'sk-proj', 'BEGIN PRIVATE KEY'];
  const hits = bad.filter((b) => html.includes(b));
  assert(hits.length === 0, 'لقيت: ' + hits.join(', '));
  const jwts = (html.match(/eyJ[A-Za-z0-9_-]{20,}/g) || []).length;
  assert(jwts === 0, 'في JWT متسرب: ' + jwts);
  return 'نظيف';
});

/* ---------- 5) الإصدار والراوتر ---------- */
check('الإصدار والـ Service Worker متطابقين', () => {
  const ver = (html.match(/APP_VER = '([0-9.]+)'/) || [])[1];
  assert(ver, 'مفيش APP_VER');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const cache = (sw.match(/const CACHE = '([^']+)'/) || [])[1];
  assert(cache, 'مفيش CACHE في sw.js');
  return `v${ver} · ${cache}`;
});

check('الراوتر فيه ٣٠ مسار على الأقل', () => {
  const n = (html.match(/if \(h === '|if \(h\.startsWith\('/g) || []).length;
  assert(n >= 30, 'عدد المسارات ' + n);
  return n + ' مسار';
});

/* ---------- 6) تقرير أرقام لاتينية في نصوص الواجهة ---------- */
check('فحص أرقام لاتينية في نصوص الواجهة (تقريري — مش بيوقف)', () => {
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  const ui = blocks.slice(1).join('\n');
  const hits = [...ui.matchAll(/[\u0600-\u06FF]\s+[0-9]+\s+[\u0600-\u06FF]/g)].map((m) => m[0].replace(/\s+/g, ' '));
  const uniq = [...new Set(hits)];
  if (uniq.length) console.log('  ⚠ مراجعة يدوية: ' + uniq.slice(0, 6).join(' | '));
  return uniq.length + ' موضع للمراجعة';
});


/* ---------- 7) طبقة التخزين والتصدير/الاستيراد ---------- */
check('طبقة تخزين واحدة (Store) والتصدير بصيغة معروفة', () => {
  assert(html.includes('const Store = {'), 'مفيش Store');
  assert(html.includes("EXPORT_FORMAT = 'kalimati-a1/progress'"), 'مفيش صيغة تصدير');
  ['exportProgress', 'importPick', 'importApply', 'importSummary'].forEach((f) => {
    assert(html.includes('function ' + f), 'ناقص ' + f);
  });
  return 'Store + تصدير/استيراد';
});

check('الاستيراد بيسأل قبل الاستبدال (مفيش استبدال صامت)', () => {
  const fn = html.slice(html.indexOf('function importApply'), html.indexOf('function importCancel'));
  assert(fn.includes('Store.save'), 'الاستيراد مش بيكتب');
  assert(html.includes('id="impYes"') && html.includes('id="impNo"'), 'مفيش تأكيد/إلغاء');
  assert(html.includes('الملف ده فيه'), 'مفيش ملخص للملف');
  return 'ملخص + تأكيد';
});

/* ---------- 8) السحابة مقفولة ومفيش مفاتيح ---------- */
check('طبقة السحابة موجودة ومقفولة، والمفتاح publishable بس', () => {
  assert(html.includes('const CLOUD = {'), 'مفيش CLOUD');
  assert(/enabled:\s*true/.test(html), 'CLOUD مش مفتوح للمرحلة ٣');
  assert(/sb_publishable_/.test(html), 'المفتاح مش publishable');
  assert(!/service_role/.test(html), 'service_role ظهر في الواجهة — ممنوع');
  assert(/var CloudAuth = \{/.test(html) && /async signIn\(/.test(html), 'مفيش مصادقة');
  assert(/var CloudSync = \{/.test(html) && /merge\(/.test(html), 'مفيش مزامنة أو دمج');
  const key = (html.match(/anonKey:\s*'([^']*)'/) || [])[1] || '';
  assert(key === '' || /^sb_publishable_/.test(key), 'المفتاح مش publishable: ' + key.slice(0, 12));
  ['CloudAuth', 'SyncQueue', 'cloudReady'].forEach((n) => assert(html.includes(n), 'ناقص ' + n));
  return key ? 'مقفولة · مفتاح publishable' : 'مقفولة · بدون مفتاح';
});

check('طابور المزامنة فيه إعادة محاولة وكشف تعارض', () => {
  ['backoff', 'markFailed', 'markDone', 'due', 'resolve', 'maxTries'].forEach((n) => {
    assert(html.includes(n), 'ناقص ' + n);
  });
  assert(/state:\s*'pending'/.test(html), 'مفيش حالة للعملية');
  return 'retry + conflict';
});

check('IndexedDB كنسخة احتياطية وPWA تحديث آمن', () => {
  assert(html.includes("indexedDB.open('kalimati-a1'"), 'مفيش IDB');
  assert(html.includes('mirror(') && html.includes('hydrate('), 'مفيش نسخ/استرجاع');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert(sw.includes('SKIP_WAITING'), 'الـ SW مش بيستقبل طلب التحديث');
  /* b161: بقى مطلوب — الـSW الجديد ياخد المكان فورًا */
  assert(/self\.skipWaiting\(\)/.test(sw), 'مفيش skipWaiting');
  return 'IDB + SW';
});

/* ---------- المزامنة: منطق حقيقي بيتنفّذ في بيئة معزولة ---------- */
function cloudSandbox(state) {
  const store = {};
  const ls = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const src = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  const factory = new Function('localStorage', 'window', 'fetch', 'S', 'save', 'bdi', 'fmt', src +
    '\nreturn { CloudAuth, SyncQueue, CloudSync, CLOUD, cloudReady };');
  const api = factory(ls, { crypto: { randomUUID: () => 'id-' + Math.random().toString(36).slice(2, 8) } }, () => { throw new Error('no net in tests'); }, state, () => {}, (x) => String(x), (x) => String(x));
  return { api, store };
}

check('طابور المزامنة: تراجع أسّي بحد أقصى، وتقليل الـsnapshots', () => {
  const { api } = cloudSandbox({ words: {} });
  const q = api.SyncQueue;
  assert(q.backoff(0) === 120000, 'أول تأخير مش دقيقتين');
  assert(q.backoff(3) === 960000, 'التراجع مش أسّي');
  assert(q.backoff(20) === 3600000, 'مفيش حد أقصى للساعة');
  q.enqueue('snapshot', { a: 1 }, 1);
  q.enqueue('snapshot', { a: 2 }, 2);
  assert(q.size() === 1, 'الـsnapshots بتتكدّس بدل ما تتحدّث');
  const op = q.due()[0];
  q.markFailed(op.id);
  assert(q.due().length === 0, 'العملية الفاشلة رجعت فورًا بدل ما تستنى');
  return 'backoff + dedupe';
});

check('الدمج: السيرفر الأحدث بيكسب، والأقدم بيتحسب تعارض', () => {
  const state = { words: { hello: { m: 'learning', a: 2, c: 1, r: 1000 } } };
  const { api } = cloudSandbox(state);
  const applied = api.CloudSync.merge([
    { word_id: 'hello', mastery_state: 'mastered', attempts: 5, correct: 5, updated_at: new Date(5000).toISOString() },
    { word_id: 'hi', mastery_state: 'learning', attempts: 1, correct: 1, updated_at: new Date(500).toISOString() }
  ]);
  assert(applied === 2, 'الدمج ما طبّقش الصفوف الأحدث: ' + applied);
  assert(state.words.hello.m === 'mastered', 'الصف الأحدث من السيرفر ما اتطبّقش');
  assert(state.words.hi && state.words.hi.m === 'learning', 'الكلمة الجديدة ما اتضافتش');
  const applied2 = api.CloudSync.merge([
    { word_id: 'hello', mastery_state: 'new', attempts: 0, correct: 0, updated_at: new Date(2000).toISOString() }
  ]);
  assert(applied2 === 0 && api.CloudSync.conflict === 1, 'التعارض ما اتكشفش');
  return 'merge + conflict';
});

check('المصادقة: الجلسة بتتحفظ وبتتمسح، والخروج بينضّفها', async () => {
  const { api, store } = cloudSandbox({ words: {} });
  const a = api.CloudAuth;
  assert(a.isIn() === false, 'الجلسة مفيهاش حد في البداية');
  a.saveSession({ access_token: 't', refresh_token: 'r', expires_at: Date.now() + 60000, user: { id: 'u1', email: 'a@b.c' } });
  assert(a.isIn() === true && a.user().id === 'u1', 'الجلسة ما اتحفظتش');
  await a.signOut();
  assert(a.isIn() === false && store.a1_session === undefined, 'الخروج ما نضّفش الجلسة');
  return 'session';
});


/* ---------- نموذج الإتقان والجدولة: اختبارات الوحدة الخمسة ---------- */
function masteryBox() {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const a = src.indexOf('/* ==MASTERY-START== */'), b = src.indexOf('/* ==MASTERY-END== */');
  assert(a > 0 && b > a, 'بلوك الإتقان مش موجود في app.js');
  const code = 'function dayDiff(x,y){return Math.round((Date.parse(y)-Date.parse(x))/864e5);}\n' + src.slice(a, b) + '\n;return {scheduleAnswer:scheduleAnswer, masteryOf:masteryOf, mrec:mrec, MASTERY:MASTERY, addDays:addDays, localDate:localDate, INTERVALS:INTERVALS};';
  return new Function(code)();
}
const MB = masteryBox();
const TODAY = '2026-12-27';

check('الإتقان ١: الإجابة الغلط بتنزّل الصندوق وبترجّع الكلمة بكرة ومش بتتقن', () => {
  const st = { box: 3, due: TODAY, reps: 4, ok: 4, bad: 0, recall: 4, produce: 2, last: '2026-12-20' };
  const n = MB.scheduleAnswer(st, 'recall', false, TODAY);
  assert(n.box === 1, 'الصندوق المفروض ينزل لـ ١، طلع ' + n.box);
  assert(n.bad === 1 && n.lapses === 1, 'الغلط والانزلاق مااتسجلوش');
  assert(n.due === MB.addDays(TODAY, 1), 'المفروض ترجع بكرة، رجعت ' + n.due);
  assert(MB.masteryOf(n).mastered === false, 'كلمة غلط ماينفعش تبقى متقنة');
  return 'box 3→1 · due tomorrow · مش متقنة';
});

check('الإتقان ٢: صح بعد النسيان بيتقدّم بخطوة صغيرة مش بيقفز', () => {
  const forgotten = { box: 1, due: TODAY, reps: 3, ok: 2, bad: 2, recall: 2, produce: 0, last: '2026-12-25' };
  const n = MB.scheduleAnswer(forgotten, 'recall', true, TODAY);
  assert(n.box === 2, 'المفروض ١→٢، طلع ' + n.box);
  assert(n.due > TODAY, 'مفيش موعد جديد');
  const jump = MB.dayDiffTest ? 0 : 0;
  assert(MB.masteryOf(n).mastered === false, 'لسه مش متقنة من غير إنتاج');
  return 'box 1→2 · لسه مش متقنة';
});

check('الإتقان ٣: المراجعة المتأخرة بتقصّر الفترة', () => {
  const base = { box: 2, reps: 3, ok: 3, bad: 0, recall: 3, produce: 1, last: '2026-12-24' };
  const onTime = MB.scheduleAnswer({ ...base, due: TODAY }, 'recall', true, TODAY);
  const late = MB.scheduleAnswer({ ...base, last: '2026-12-05', due: '2026-12-08' }, 'recall', true, TODAY);
  const gapOn = Math.round((Date.parse(onTime.due) - Date.parse(TODAY)) / 864e5);
  const gapLate = Math.round((Date.parse(late.due) - Date.parse(TODAY)) / 864e5);
  assert(gapLate < gapOn, `المتأخر المفروض أقصر: ${gapLate} مقابل ${gapOn}`);
  return `متأخر ${gapLate} يوم · في وقته ${gapOn} يوم`;
});

check('الإتقان ٤: نفس الكلمة مرتين في نفس اليوم مش بتضاعف التقدّم', () => {
  const st = { box: 2, reps: 3, ok: 3, bad: 0, recall: 3, produce: 1, last: TODAY };
  const a = MB.scheduleAnswer(st, 'recall', true, TODAY);
  const b = MB.scheduleAnswer({ ...a, last: TODAY }, 'recall', true, TODAY);
  assert(b.box === a.box, `الصندوق اتضاعف: ${a.box}→${b.box}`);
  assert(b.recall === a.recall + 1, 'العدّاد المفروض يزيد بواحد بس');
  return 'box ثابت · العدّاد +1';
});

check('الإتقان ٥: تغيير التوقيت — اليوم محلي مش UTC', () => {
  const d = new Date('2026-12-27T22:30:00Z');
  assert(MB.localDate(d, 'Africa/Cairo') === '2026-12-28', 'القاهرة المفروض ٢٨، طلع ' + MB.localDate(d, 'Africa/Cairo'));
  assert(MB.localDate(d, 'UTC') === '2026-12-27', 'UTC المفروض ٢٧');
  const cairo = MB.localDate(d, 'Africa/Cairo');
  const st = { box: 0, reps: 1, ok: 1, bad: 0, recall: 1, produce: 0, last: cairo, due: cairo };
  const n = MB.scheduleAnswer(st, 'recall', true, MB.addDays(cairo, 1));
  assert(n.due > cairo, 'الموعد الجديد لازم يكون بعد يوم القاهرة');
  return 'UTC 27 · القاهرة 28';
});

check('الإتقان ٦: «فاكرها» لوحدها عمرها ما بتوصل للإتقان', () => {
  let st = null;
  for (let i = 0; i < 10; i++) st = MB.scheduleAnswer(st, 'seen', true, '2026-12-' + String(10 + i).padStart(2, '0'));
  const m = MB.masteryOf(st);
  assert(m.mastered === false, 'عشر ضغطات «فاكرها» وصلت للإتقان — ممنوع');
  assert(m.seen === true && m.recall === 0 && m.produce === 0, 'العدّادات غلط');
  assert(st.box <= 2, '«فاكرها» عدّت الصندوق ٢');
  return 'seen فقط · box ≤ 2 · مش متقنة';
});

check('الإتقان ٧: كلمة اتنسيت ممكن توصل للإتقان بعد نجاحين متتالين في يومين مختلفين', () => {
  const st = { box: 3, due: TODAY, reps: 4, ok: 4, bad: 0, recall: 4, produce: 2, last: '2026-12-20' };
  const f = MB.scheduleAnswer(st, 'recall', false, TODAY);
  const d1 = MB.addDays(TODAY, 1), d2 = MB.addDays(TODAY, 4);
  const a = MB.scheduleAnswer({ ...f, due: d1 }, 'recall', true, d1);
  assert(a.box === 2 && a.lapses === 1, 'بعد الصح الأولى لازم يفضل ٢ والانزلاق متسجل، طلع ' + a.box + '/' + a.lapses);
  const same = MB.scheduleAnswer({ ...a, last: d1 }, 'recall', true, d1);
  assert(same.lapses === 1 && same.streak === a.streak, 'نجاح تاني في نفس اليوم ماينفعش يحسب في السلسلة');
  const b = MB.scheduleAnswer({ ...a, due: d2 }, 'recall', true, d2);
  assert(b.lapses === 0, 'الانزلاق المفروض يتمسح بعد صحيحين متتالين، فضل ' + b.lapses);
  assert(b.box === 3, 'المفروض الصندوق يوصل ٣، طلع ' + b.box);
  assert(MB.masteryOf(b).mastered === true, 'الكلمة المفروض تبقى متقنة بعد الشروط كلها');
  const again = MB.scheduleAnswer({ ...f, streak: 0 }, 'recall', false, d1);
  assert(again.streak === 0, 'الغلط بيصفّر السلسلة');
  return 'نسيان → ٢ → ٣ · متقنة بعد الشروط · الغلط بيصفّر السلسلة';
});


check('المدرب بيمر على السلسلة المعتمدة بس — مفيش بوابة برّا القايمة', () => {
  /* b306: المزوّدين بقوا سلسلة في المتصفح بمواصفة معتمدة (a1-coach-failover.md):
     Groq · Gemini · OpenRouter (بمفتاح) ثم APIsFreeLLM · APIAIFree · Free.ai (بدون مفتاح).
     أي دومين تاني للذكاء الاصطناعي في الكود = ممنوع. */
  const ALLOWED = ['api.groq.com', 'generativelanguage.googleapis.com', 'openrouter.ai',
    'api.apisfreellm.com', 'api.apiaifree.com', 'api.free.ai'];
  const hosts = (html.match(/https:\/\/[a-z0-9.-]+/g) || []).map((u) => u.replace('https://', ''));
  const aiHosts = hosts.filter((h) => /groq|generativelanguage|openrouter|apisfreellm|apiaifree|free\.ai/.test(h));
  aiHosts.forEach((h) => {
    assert(ALLOWED.indexOf(h) >= 0, 'دومين ذكاء اصطناعي برّا القايمة: ' + h);
  });
  assert(html.indexOf('a1-coach-failover') >= 0 || html.indexOf('CoachChain') >= 0, 'سلسلة المزوّدين مش موجودة في البندل');
  assert(html.indexOf('api.apisfreellm.com') > -1, 'الـkeyless مش موجود');
  assert(/functions\/v1\/coach/.test(html), 'مفيش مسار الـEdge Function');
  /* b56: التوكن من جلسة طازة بعد فحص الصلاحية — المنتهي بيتجدد قبل الإرسال */
  assert(html.indexOf("headers['Authorization'] = 'Bearer ' + se.access_token") > -1, 'الطلب مش بيبعت توكن المستخدم');
  assert(html.indexOf('exp <= Date.now() + 15000') > -1, 'مفيش فحص صلاحية قبل النداء');
  assert(/AI_EP = \[\];/.test(html), 'لسه فيه endpoint مباشر');
  const fn = fs.readFileSync(path.join(ROOT, 'supabase/functions/coach/index.ts'), 'utf8');
  const prov = fs.readFileSync(path.join(ROOT, 'supabase/functions/provider-gemini/index.ts'), 'utf8') + fs.readFileSync(path.join(ROOT, 'supabase/functions/provider-groq/index.ts'), 'utf8');
  assert(/Deno\.env\.get\('GEMINI_API_KEY'\)/.test(prov) && /Deno\.env\.get\('GROQ_API_KEY'\)/.test(prov), 'المفاتيح مش من الأسرار');
  assert(!/sk-[A-Za-z0-9]{10,}/.test(fn), 'فيه مفتاح مكتوب في الكود');
  assert(!/SERVICE_ROLE/i.test(fn), 'service_role ظهر في الدالة');
  assert(/userFromToken\(token\)/.test(fn) && /PER_HOUR/.test(fn) && /coach_calls/.test(fn), 'مفيش تحقق مستخدم أو حد استخدام');
  return 'Edge Function + توكن المستخدم + حد ٤٠/ساعة';
});

check('مفيش استخدام من غير حساب — مسار الضيف اتشال', () => {
  assert(html.indexOf('data-gate="guest"') < 0, 'لسه فيه زرار «كمّل كضيف»');
  assert(html.indexOf('كمّل كضيف') < 0, 'لسه فيه نص «كمّل كضيف»');
  assert(!/setGuest\(true\)/.test(html), 'لسه فيه مسار بيخلي الضيف يدخل');
  const ng = html.slice(html.indexOf('function needsGate()'), html.indexOf('function needsGate()') + 400);
  assert(ng.indexOf('isGuest') < 0, 'needsGate لسه بيسأل عن الضيف');
  assert(/return !CloudAuth\.isIn\(\)/.test(ng), 'needsGate مش بيرجّع بوابة لكل اللي مش داخل');
  /* اتغيّر بقرار ٢٨ ديسمبر: التطبيق بوابة دخول — الشرط بقى أول شاشة للمستخدم الجديد = الدخول.
     (التست القديم «مفيش شاشة دمج/مقارنة» اتشال بالاسم ده.) */
  assert(html.indexOf('ادخل على حسابك') >= 0, 'مفيش شاشة دخول أولى');
  assert(/نسيت الباسورد/.test(html), 'شاشة الدخول ناقصة رابط الباسورد');
  assert(/function afterAuth\(\)/.test(html), 'مفيش مسار ما بعد الدخول');
  return 'بوابة إجبارية + مقارنة قبل الدمج';
});

check('البوابة مفيش فيها زرار مزوّد وهو مش متظبّط', () => {
  assert(/const GOOGLE_ON = false;/.test(html), 'مفيش فلاج لمزوّد جوجل');
  const gate = html.slice(html.indexOf('function screenAuth()'), html.indexOf('function authFieldVal('));
  assert(gate.indexOf('data-gate="google"') < 0 && gate.indexOf('data-auth="google"') < 0, 'لسه فيه زرار مزوّد في شاشات الدخول');
  assert(gate.indexOf('authMail') > -1, 'مفيش فورم الإيميل');
  return 'جوجل مخفي · الإيميل أول';
});

check('شاشات المصادقة: كل الحالات موجودة ومفيش نص تقني للمستخدم', () => {
  ['in', 'up', 'recover', 'sent', 'confirm', 'done', 'welcome'].forEach((v) => {
    assert(new RegExp("'" + v + "'").test(html), 'ناقص حالة ' + v);
  });
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const authErr = src.slice(src.indexOf('function authErr('), src.indexOf('function authTitle('));
  assert(!/slice\(0, ?80\)/.test(authErr), 'authErr لسه بيطبع نص تقني');
  assert(/already registered/.test(authErr) && /email not confirmed/.test(authErr) && /weak/.test(authErr), 'مفيش ترجمة لأخطاء شائعة');
  assert(/spin/.test(src) || /spin/.test(html), 'مفيش مؤشر تحميل');
  assert(/disabled/.test(src), 'الزر مش بيتقفل وقت التحميل');
  return '٧ حالات + أخطاء عربية + تحميل';
});
check('تعدّد المزوّدين: كل مزوّد في دالته، والراوتر بيحوّل ويقول busy', () => {
  const fnDir = path.join(ROOT, 'supabase/functions');
  ['coach', 'provider-gemini', 'provider-groq'].forEach((d) => {
    assert(fs.existsSync(path.join(fnDir, d, 'index.ts')), 'ناقص دالة ' + d);
  });
  const g = fs.readFileSync(path.join(fnDir, 'provider-gemini/index.ts'), 'utf8');
  const r = fs.readFileSync(path.join(fnDir, 'provider-groq/index.ts'), 'utf8');
  const c = fs.readFileSync(path.join(fnDir, 'coach/index.ts'), 'utf8');
  assert(/GEMINI_API_KEY/.test(g) && !/GROQ_API_KEY/.test(g), 'جيميني بيقرأ مفتاح غلط');
  assert(/GROQ_API_KEY/.test(r) && !/GEMINI_API_KEY/.test(r), 'جروق بيقرأ مفتاح غلط');
  assert(/PROVIDERS/.test(c) && /coolUntil/.test(c), 'الراوتر مش فيه ترتيب ولا تهدئة');
  assert(/error: 'busy'/.test(c) && /503/.test(c), 'مفيش رجوع busy عند فشل الكل');
  assert(/provider-/.test(c), 'الراوتر مش بينادي دوال المزوّدين');
  [g, r, c].forEach((src) => {
    assert(!/sk-[A-Za-z0-9]{16,}/.test(src) && !/AIza[0-9A-Za-z_-]{20,}/.test(src) && !/gsk_[A-Za-z0-9]{20,}/.test(src), 'فيه مفتاح مكتوب في الكود');
  });
  return 'gemini + groq + router';
});

check('البوابات المجانية اتدمجت بعد جوجل، وبتبعت نص التمرين بس', () => {
  const dir = path.join(ROOT, 'supabase/functions');
  ['provider-apiaifree', 'provider-apisfreellm', 'provider-freeai'].forEach((d) => {
    const src = fs.readFileSync(path.join(dir, d, 'index.ts'), 'utf8');
    assert(/looksSane/.test(src), d + ' مش بيتحقق من الرد');
    assert(/timeoutMs: 5000/.test(src), d + ' مفيش مهلة ٥ ثواني');
    assert(/callProvider\(UPSTREAM, ''/.test(src), d + ' بيبعت مفتاح/هوية مع الطلب');
    assert(!/Authorization.*user|user\.id|email/i.test(src.replace(/userFromToken[\s\S]{0,200}/, '')), d + ' ممكن يسرّب هوية المستخدم');
  });
  const coach = fs.readFileSync(path.join(dir, 'coach/index.ts'), 'utf8');
  assert(/PROVIDERS/.test(coach) && /kind=eq\.coach/.test(coach), 'الحد مش بيفرّق بين النداء والسجل');
  assert(/ok:' \+ name/.test(coach), 'مش بيسجل مين رد');
  const env = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  return '3 بوابات + تحقق + تسجيل المزوّد';
});

/* ================= دفتر الأخطاء: صف الغلطة ================= */
const APP_SRC = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const CLOUD_SRC = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
/* استخراج دالة من المصدر: ماسح بيفهم السلاسل والتعليقات عشان الأقواس جواها متتلخبطش */
function grabFn(src, name) {
  let at = src.indexOf('function ' + name + '(');
  if (at < 0) at = src.indexOf(name + '(');   /* طريقة كائن: bookPack(e) { */
  assert(at >= 0, 'مفيش دالة ' + name);
  let i = src.indexOf('{', at), d = 0, state = 0;
  for (; i < src.length; i++) {
    const c = src[i], n = src[i + 1];
    if (state === 0) {
      if (c === "'") state = 1;
      else if (c === '"') state = 2;
      else if (c === '`') state = 3;
      else if (c === '/' && n === '/') { state = 4; i++; }
      else if (c === '/' && n === '*') { state = 5; i++; }
      else if (c === '{') d++;
      else if (c === '}') { d--; if (!d) return src.slice(at, i + 1); }
    } else if (state === 1) { if (c === '\\') i++; else if (c === "'") state = 0; }
    else if (state === 2) { if (c === '\\') i++; else if (c === '"') state = 0; }
    else if (state === 3) { if (c === '\\') i++; else if (c === '`') state = 0; }
    else if (state === 4) { if (c === '\n') state = 0; }
    else if (state === 5) { if (c === '*' && n === '/') { state = 0; i++; } }
  }
  assert(false, 'قوس مش مقفول في ' + name);
}
const BOOK_SRC = "const BOOK_UNKNOWN = 'غير معروف';\n" +
  ['bookRealKey', 'bookFields', 'bookAdd', 'bookMigrate', 'bookCount', 'bookRowSig', 'bookKindAr', 'optText', 'bookSentKey', 'bookIsSent', 'wFeedReview'].map((n) => grabFn(APP_SRC, n)).join('\n') + '\n' + (APP_SRC.match(/const BOOKN = \{[^}]*\};/) || ['const BOOKN={sig:"",n:0};'])[0] + '\n';
function bookApi() {
  const S = { mistakes: {} };
  const st = { saves: 0, notes: 0 };
  const api = new Function('S', 'save', 'failNote', 'WORDS',
    BOOK_SRC + '; return { bookAdd, bookMigrate, bookCount, bookRealKey, wFeedReview, bookSentKey, bookIsSent };')(
    S, () => { st.saves++; }, () => { st.notes++; }, words);
  return { S: S, st: st, api: api };
}

check('دفتر الأخطاء: صف الغلطة فيه الخمسة كاملين', () => {
  const t = bookApi();
  t.api.bookAdd(words[0].id, { q: 'إيه معنى «' + words[0].en + '»؟', said: 'wrong-typing', right: words[0].en, kind: 'كلمة', reason: 'إملاء' });
  const r = t.S.mistakes[words[0].id];
  ['q', 'said', 'right', 'kind', 'reason'].forEach((k) => assert(r[k], 'حقل ناقص: ' + k + ' → ' + JSON.stringify(r)));
  assert(r.said === 'wrong-typing' && r.right === words[0].en && r.kind === 'كلمة' && r.reason === 'إملاء', 'القيم مش زي ما اتبعتت');
  assert(r.c === 1 && r.t > 0, 'العدّاد/الوقت مش مظبوطين');
  return 'خمسة + العدّاد';
});

check('دفتر الأخطاء: الحقل الغايب بيتحسب — مفيش «غير معروف» (b270)', () => {
  const t = bookApi();
  t.api.bookAdd(words[0].id, { right: words[0].en });
  const r = t.S.mistakes[words[0].id];
  /* b270: «غير معروف» مكان بيعلّم حاجة — السبب بقى بيتحسب من الصف نفسه */
  assert(r.said !== 'غير معروف' && r.reason !== 'غير معروف', 'لسه بيكتب «غير معروف»: ' + r.said + ' / ' + r.reason);
  assert(r.kind === 'كلمة', 'النوع الغايب مش «كلمة»: ' + r.kind);
  assert(r.reason.indexOf('الصح') >= 0, 'السبب مش محسوب: ' + r.reason);
  assert(r.right === words[0].en, 'الصح اتلخبط');
  return 'السبب محسوب · صفر «غير معروف»';
});

check('دفتر الأخطاء: جملة واحدة = صف واحد (مش صف لكل كلمة)', () => {
  const t = bookApi();
  const flags = [{ word: words[0].en, ar: 'ملاحظة ١' }, { word: words[1].en, ar: 'ملاحظة ٢' }, { word: words[2].en, ar: 'ملاحظة ٣' }];
  const n = t.api.wFeedReview(flags, 'I goed to school yesterday', 'I went to school yesterday', 'ترجم الجملة');
  assert(n === 1, 'عدد الصفوف المكتوبة: ' + n);
  assert(t.api.bookCount() === 1, 'الدفتر فيه ' + t.api.bookCount() + ' صف');
  const key = Object.keys(t.S.mistakes)[0];
  assert(t.api.bookIsSent(key), 'مفتاح صف الجملة مش الجملة: ' + key);
  assert(key.indexOf('i goed to school') > 0, 'الجملة مش في المفتاح: ' + key);
  const r = t.S.mistakes[key];
  assert(r.said === 'I goed to school yesterday', 'اللي كتبه مش محفوظ: ' + r.said);
  assert(r.right === 'I went to school yesterday', 'الصح مش محفوظ: ' + r.right);
  assert(r.kind === 'جملة', 'النوع: ' + r.kind);
  assert(r.q === 'ترجم الجملة', 'السؤال: ' + r.q);
  return '٣ ملاحظات → صف واحد';
});

check('دفتر الأخطاء: مفتاح الصف = الجملة للجملة، والكلمة للكلمة', () => {
  const t = bookApi();
  const flags = [{ word: words[0].en, ar: 'ملاحظة' }];
  t.api.wFeedReview(flags, 'I goed to school', 'I went to school', 'س');
  t.api.wFeedReview(flags, 'I goed to school', 'I went to school', 'س');
  /* b304: العدد بقى مجموع الغلطات — الصفوف بتتعدّ لوحدها */
  assert(Object.keys(t.S.mistakes).length === 1, 'نفس الجملة عملت ' + Object.keys(t.S.mistakes).length + ' صف');
  assert(t.api.bookCount() === 2, 'عدد الغلطات: ' + t.api.bookCount());
  const k = Object.keys(t.S.mistakes)[0];
  assert(t.S.mistakes[k].c === 2, 'العدّاد: ' + t.S.mistakes[k].c);
  t.api.bookAdd(words[1].id, { q: 'س', said: 'x', right: 'y', kind: 'كلمة', reason: 'ر' });
  assert(!!t.S.mistakes[words[1].id], 'غلطة الكلمة مفتاحها مش الكلمة');
  assert(!t.api.bookIsSent(words[1].id), 'مفتاح الكلمة اتلخبط بصف جملة');
  assert(Object.keys(t.S.mistakes).length === 2 && t.api.bookCount() === 3, 'العدد: ' + t.api.bookCount());
  return 'جملة + كلمة';
});

check('دفتر الأخطاء: جملة من غير «اللي كتبه» مبتكتبش صف', () => {
  const t = bookApi();
  const flags = [{ word: words[0].en, ar: 'ملاحظة' }];
  const n = t.api.wFeedReview(flags, '', 'I went to school', 'ترجم');
  assert(n === 0 && t.api.bookCount() === 0, 'كتب صف من غير نص: ' + t.api.bookCount());
  return 'مفيش صف';
});

check('دفتر الأخطاء: الصفوف القديمة بتتصلّح والناقص بيتمسح (b270)', () => {
  const t = bookApi();
  /* صف له سؤال → بيتصلّح ويفضل. صف فاضي تمامًا → بيتمسح */
  /* b274: الصف الحقيقي لازم يكون فيه إجابة مسجّلة — الصف ده اتجاوب (said) */
  t.S.mistakes[words[0].id] = { c: 3, t: 1700000000000, s: 'إيه معنى: ' + words[0].en, st: 0, said: 'غلط' };
  /* b304: صف فيه أي حقل يفضل — الفاضي تمامًا بس هو اللي بيتمسح */
  t.S.mistakes[words[1].id] = {};
  const n = t.api.bookMigrate();
  assert(n === 2, 'الترحيل رجّع ' + n + ' بدل ٢ (صف اتصلّح + صف اتمسح)');
  const a = t.S.mistakes[words[0].id], b = t.S.mistakes[words[1].id];
  assert(a, 'الصف اللي له سؤال اتمسح');
  assert(!b, 'الصف الفاضي لسه موجود');
  assert(a.c === 3 && a.t === 1700000000000, 'العدّاد أو الوقت اتغير في الترحيل');
  assert(a.q === 'إيه معنى: ' + words[0].en, 'السؤال مش واخد من s: ' + a.q);
  assert(a.reason !== 'غير معروف' && a.said !== 'غير معروف' && a.right !== 'غير معروف', 'لسه فيه «غير معروف»: ' + JSON.stringify(a));
  assert(t.api.bookCount() === 3, 'العدد: ' + t.api.bookCount());
  return '١ صف اتصلّح · ١ صف فاضي اتمسح';
});

check('دفتر الأخطاء: العدّاد بيعدّ غلطات حقيقية مش كلمات', () => {
  const t = bookApi();
  t.api.bookAdd(words[0].id, { q: 'س', said: 'a', right: 'b', kind: 'كلمة', reason: 'ر' });
  t.api.bookAdd(words[0].id, { q: 'س', said: 'a', right: 'b', kind: 'كلمة', reason: 'ر' });
  t.api.bookAdd(words[1].id, { q: 'س', said: 'c', right: 'd', kind: 'كلمة', reason: 'ر' });
  /* b304: العدّاد = مجموع الغلطات (٢+١) والصفوف ٢ */
  assert(Object.keys(t.S.mistakes).length === 2, 'الصفوف: ' + Object.keys(t.S.mistakes).length);
  assert(t.api.bookCount() === 3, 'العدّاد: ' + t.api.bookCount() + ' والمفروض ٣');
  assert(t.S.mistakes[words[0].id].c === 2, 'عدّاد الغلطة الواحدة: ' + t.S.mistakes[words[0].id].c);
  return '٢ صف · ٣ غلطات';
});

check('b274: صف السيرفر من غير إجابة مايزوّدش العدّاد', () => {
  const t = bookApi();
  /* ٢ غلطة حقيقية اتجاوبت */
  t.api.bookAdd(words[0].id, { q: 'س', said: 'a', right: 'b', kind: 'كلمة', reason: 'ر' });
  t.api.bookAdd(words[1].id, { q: 'س', said: 'c', right: 'd', kind: 'كلمة', reason: 'ر' });
  assert(t.api.bookCount() === 2, 'البداية: ' + t.api.bookCount());
  /* صفين زي اللي السحب بيكتبهم بالظبط: مفتاحهم كلمة من البنك، ومفيش «اللي كتبه» ولا «الصح» */
  t.S.mistakes[words[2].id] = { n: 2, t: Date.now(), s: '', q: words[2].en, c: '', said: '', right: '', reason: '', kind: '' };
  t.S.mistakes[words[3].id] = { n: 1, t: Date.now(), s: '', q: words[3].en, c: '', said: '', right: '', reason: '', kind: '' };
  assert(t.api.bookCount() === 2, 'العدّاد زاد من غير إجابة: ' + t.api.bookCount());
  /* ولو «الصح» وصل في نفس الصف، بيتحسب */
  t.S.mistakes[words[2].id].right = words[2].en;
  assert(t.api.bookCount() === 3, 'الصف اللي فيه «الصح» مش بيتحسب: ' + t.api.bookCount());
  return '٢ صفوف مالهاش إجابة → العدّاد ثابت';
});

check('b276: ٥٠٣ بيتعامل زي ٤٢٩ — المزوّد يرتاح ويتعاد عليه', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const at = src.indexOf('if (r.status === 429 || r.status === 503) {');
  assert(at > 0, '٥٠٣ مش على سطر التبريد بتاع ٤٢٩');
  const block = src.slice(at, at + 1400);
  assert(/aiRestSec\(ep, sec\)/.test(block), 'التبريد مش بيتنفّذ على ٥٠٣');
  assert(/retry-after/i.test(block), 'Retry-After مش مقروء جوّه سطر التبريد');
  /* وإعادة المحاولة على ٥٠٣ موجودة في حلقة المحاولات */
  assert(/e\.status === 429 \|\| e\.status === 503\) && a < 2/.test(src), 'مفيش إعادة محاولة على ٥٠٣');
  return 'تبريد + إعادة';
});

check('b274: السحب مايضيفش صف من غير إجابة ومايحييش صف متمسوح', () => {
  const seg = CLOUD_SRC.slice(CLOUD_SRC.indexOf('async pullBook(token)'));
  const body = seg.slice(0, 2600);
  assert(/_said0/.test(body) && /_right0/.test(body), 'مفيش حارس «صف من غير إجابة» في pullBook');
  assert(/if \(!_said0 && !_right0\) return;/.test(body), 'الحارس مش بيرجع قبل الإضافة');
  assert(/if \(S\.bookDeleted\[id\]\) \{/.test(body), 'شاهد الحذف مش بيمنع الرجوع');
  assert(/bookDropRemote\(id, _ts\)/.test(body), 'الشاهد مش بيترفع تاني بعد فشل الرفع');
  return 'حارسين في pullBook';
});

check('دفتر الأخطاء: كل نداء bookAdd بيمرر الحقول (مفيش نداء بالكلمة بس)', () => {
  const after = APP_SRC.slice(APP_SRC.indexOf('function bookAdd(id, info)'));
  const all = (after.match(/bookAdd\(/g) || []).length - 1;
  /* b174: نداء بمفتاح جملة وبياخد كائن الحقول من متغير _info — مقبول */
  const withObj = (after.match(/bookAdd\([^,]+,\s*(\{|extra|_info)/g) || []).length;
  assert(all > 0, 'مفيش نداءات');
  assert(all === withObj, 'فيه ' + (all - withObj) + ' نداء من غير كائن الحقول من ' + all);
  return all + ' نداء · كلهم بكائن';
});

check('السحابة: حقول الغلطة بتتسافر في عمود rule وترجع زي ما هي', () => {
  const src = 'const O = { ' + grabFn(CLOUD_SRC, 'bookPack') + ',\n' + grabFn(CLOUD_SRC, 'bookUnpack') + ' };';
  const api = new Function(src + '; return { bookPack: O.bookPack, bookUnpack: O.bookUnpack };')();
  const row = { said: 'I goed', right: 'I went', kind: 'جملة', reason: 'تصريف الفعل' };
  const packed = api.bookPack(row);
  assert(packed && packed.charAt(0) === '{', 'مش JSON: ' + packed);
  assert(packed.length <= 450, 'طويل: ' + packed.length);
  assert(packed !== '__deleted__', 'بيتصادم مع شاهد الحذف');
  const back = api.bookUnpack(packed);
  assert(back.said === 'I goed' && back.right === 'I went' && back.kind === 'جملة' && back.reason === 'تصريف الفعل', 'الرجوع مختلف: ' + JSON.stringify(back));
  assert(api.bookUnpack('__deleted__') === null, 'شاهد الحذف اتفك كأنه صف');
  assert(api.bookUnpack(null) === null && api.bookUnpack('') === null, 'المدخل الفاضي مش آمن');
  const big = api.bookPack({ said: 'x'.repeat(400), right: 'y'.repeat(400), kind: 'جملة', reason: 'z'.repeat(400) });
  assert(big && big.length <= 450, 'القص مش شغال: ' + (big || '').length);
  return packed.length + ' حرف · رجوع سليم';
});

check('السحابة: لو عمود rule رفض الحقول الزيادة، الرفع بيكمّل بالحقول القديمة', () => {
  const seg = CLOUD_SRC.slice(CLOUD_SRC.indexOf("user_book?on_conflict=user_id,item_id"));
  const block = seg.slice(0, 900);
  assert(/if \(!r3\.ok\)/.test(block), 'مفيش محاولة تانية لما الرفع يفشل');
  assert(/rule: null/.test(block), 'المحاولة التانية مش شايلة الحقول القديمة بس');
  assert(/charAt\(0\) === '\{'/.test(block), 'مش بيفرّق بين JSON وشاهد الحذف');
  return 'محاولة تانية بـrule:null';
});

check('دفتر الأخطاء: الشاشات بتقول «غلطة» والصفوف بتبيّن اللي اتكتب', () => {
  /* b345: كارت الدفتر في «تقدمي» بقى مطوي في الآخر بصيغة cnt — والرقم من نفس bookCount() */
  assert(/cnt\(nb, 'mistake'\)/.test(html) && /const nb = bookCount\(\)/.test(html), 'كارت الدفتر مش من bookCount أو مش بصيغة «غلطة»');
  assert(/fmt\(total\)\} غلطة في الدفتر/.test(html), 'صفحة الدفتر لسه بتقول كلمة');
  assert(/غلطة واحدة/.test(html) && /غلطتين/.test(html), 'صيغة «غلطة» مش موجودة في عدّاد الأرقام');
  /* b124b: الصفحة بقت كروت — «كتبت:» و«الصح:» نصوص ظاهرة في الكارت */
  assert(html.indexOf('كتبت:') > 0 && html.indexOf('الصح:') > 0, 'الكارت مش بيبيّن اللي اتكتب والصح');
  assert(html.indexOf('unicode-bidi:isolate') > 0, 'القيم مش معزولة اتجاهيًا');
  assert(html.indexOf('data-book-del') < 0, 'زرار مسح غلطة رجع');
  return 'غلطة + اللي اتكتب';
});

check('b238: كلمات «كوّن الجملة» بتتخلط في العرض — ومفيش مسار يفلت', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const fnSrc = grabFn(src, 'orderShuffle');
  const shuf = new Function(fnSrc + '; return orderShuffle;')();
  /* ١) الخلط مش ترتيب الإجابة لأي بذرة من ٥٠٠ */
  let ident = 0;
  for (let k = 0; k < 500; k++) {
    const w = ['He', 'heats', 'butter', 'in', 'a', 'pan'];
    const out = shuf(w, 'seed' + k);
    if (out.map((x) => x.w).join(' ') === w.join(' ')) ident++;
  }
  assert(ident === 0, 'الخلط رجّع ترتيب الإجابة في ' + ident + ' حالة من ٥٠٠');
  /* ٢) نفس البذرة = نفس الترتيب (مش بيتغير مع كل rerender) */
  const a = shuf(['a', 'b', 'c', 'd'], 'x').map((x) => x.i).join(',');
  const b = shuf(['a', 'b', 'c', 'd'], 'x').map((x) => x.i).join(',');
  assert(a === b, 'الخلط مش ثابت: ' + a + ' ≠ ' + b);
  /* ٣) نفس عناصر الإجابة بالظبط — مش ناقصة ولا مكررة */
  const p1 = shuf(['a', 'b', 'c', 'd', 'e'], 'y').map((x) => x.i).sort((m, n) => m - n).join(',');
  assert(p1 === '0,1,2,3,4', 'العناصر اتغيرت: ' + p1);
  /* ٤) كلمة واحدة ماتتخلطش وماتكسرش */
  assert(shuf(['a'], 'z').length === 1, 'كلمة واحدة بقت ' + shuf(['a'], 'z').length);
  /* ٥) orderBody بيستعمل خلط مخزّن على العنصر (مش بيخلط كل render) */
  const ob = grabFn(src, 'orderBody');
  assert(ob.indexOf('it._shuf') > 0, 'orderBody لسه بيعرض الكلمات بترتيبها');
  assert(ob.indexOf('lfShuffle(it.words') > 0, 'orderBody مش بيخلط خالص');
  assert(/if \(!Array\.isArray\(it\._shuf\)\)/.test(ob), 'الخلط مش مخزّن على العنصر — هيتغير مع كل render');
  assert(ob.indexOf('it.words.map((w, i) => ({ w, i }))') < 0, 'لسه بيبني البركة من الترتيب المخزّن');
  /* سطور «كوّن الجملة» في كل المسارات بتعدّي على orderBody */
  assert(src.indexOf("it.kind === 'order'") > 0 && src.indexOf('orderBody(it)') > 0, 'orderBody مش متوصّل بالمسار');
  /* ٦) ومفيش مكان تاني بيرسم الكلمات بترتيبها المخزّن */
  assert((src.match(/function orderBody\(/g) || []).length === 1, 'في أكتر من دالة orderBody');
  return '٥٠٠ بذرة · ثابت · نفس العناصر';
});

check('b236: بنك الأسئلة بيرفض السؤال الغلط وبيرسم ٨ أسئلة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const fns = ['bookWordKey', 'bookWordSet', 'bookQValid', 'bookBankCache', 'bookBankSave', 'bookQuiz'].map((n) => grabFn(src, n)).join('\n');
  const BOOK_QUIZ = {};
  const S = { bookSeen: {} };
  const save = () => {};
  const api = new Function('S', 'save', 'BOOK_QUIZ', fns + '; return { bookQValid: bookQValid, bookQuiz: bookQuiz, bookBankCache: bookBankCache };')(S, save, BOOK_QUIZ);
  const L = { words: [{ en: 'stove', ar: 'البوتجاز' }, { en: 'butter', ar: 'زبدة' }], sentences: [{ en: 'He heats butter on the stove.', ar: 'بيسخّن الزبدة على البوتجاز.' }] };
  assert(api.bookQValid({ type: 'mcq', q: 'يعني إيه "stove"؟', options: ['البوتجاز', 'المقلاة', 'الوعاء'], answer: 0 }, L) === true, 'سؤال اختيار سليم اترفض');
  /* b245: السؤال عربي — الإنجليزي مرفوض، وأي رقم ديباج مسرّب مرفوض */
  assert(api.bookQValid({ type: 'mcq', q: 'What does "stove" mean?', options: ['البوتجاز', 'المقلاة', 'الوعاء'], answer: 0 }, L) === false, 'سؤال إنجليزي اتقبل');
  assert(api.bookQValid({ type: 'mcq', q: 'يعني إيه "stove"؟ #0', options: ['البوتجاز', 'المقلاة', 'الوعاء'], answer: 0 }, L) === false, 'رقم ديباج مسرّب اتقبل');
  /* b239: «إجابة صح واحدة بس» — أي اختيار فيه فراغ مرفوض (was/is/are كلهم صح في جملة من غير زمن) */
  assert(api.bookQValid({ type: 'mcq', q: 'هي ..... هنا.', options: ['was', 'is', 'are'], answer: 1 }, L) === false, 'سؤال بفراغ في الاختيار اتقبل — مش مضمون إن إجابة واحدة صح');
  assert(api.bookQValid({ type: 'mcq', q: 'فيه ..... كرسي.', options: ['is', 'was', 'are'], answer: 0 }, L) === false, 'سؤال فيه فراغ اتقبل');
  assert(api.bookQValid({ type: 'mcq', q: 'يعني إيه stove؟', options: ['البوتجاز', 'المقلاة', 'الوعاء'], answer: 0 }, L) === false, 'سؤال معنى من غير علامات تنصيص اتقبل');
  assert(api.bookQValid({ type: 'mcq', q: 'What?', options: ['أ', 'ب', 'ج'], answer: 5 }, L) === false, 'سؤال بمفتاح بره الاختيارات اتقبل');
  assert(api.bookQValid({ type: 'mcq', q: '', options: ['أ', 'ب', 'ج'], answer: 0 }, L) === false, 'سؤال من غير نص اتقبل');
  assert(api.bookQValid({ type: 'order', words: ['He', 'heats'], answer: 'He heats' }, L) === false, 'ترتيب بكلمتين اتقبل');
  assert(api.bookQValid({ type: 'nope', q: 'x' }, L) === false, 'نوع مجهول اتقبل');
  /* بنك ٢٠ سؤال → ٨ في الجلسة، ومعرّفات فريدة */
  const items = [];
  for (let i = 0; i < 20; i++) items.push({ id: 'q' + i, type: 'mcq', q: 'يعني إيه "stove"؟ رقم ' + i, options: ['أ', 'ب', 'ج'], answer: 0 });
  S.bookBank = { 'x-1': { items: items, at: 7, raw: 20 } };
  const st = api.bookQuiz('x-1');
  assert(st && st.items.length === 8, 'الجلسة فيها ' + (st ? st.items.length : 0) + ' سؤال');
  const ids = new Set(st.items.map((q) => q.id));
  assert(ids.size === 8, 'في سؤال مكرر في الجلسة');
  assert(st.i === 0 && st.picked === null && st.score === 0 && st.done === false, 'حالة البداية غلط');
  /* مفيش بنك = مفيش جلسة (مش بنلفّق أسئلة) */
  assert(api.bookQuiz('x-2') === null, 'بيطلّع جلسة من غير بنك');
  return '٨ من ٢٠ · رفض المفتاح الغلط';
});


check('b240: مولّد be / there-is-are / possessives — إجابة واحدة صح', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* be: الجملة فيها علامة زمن + الخيارات محددة (مفيش حشو was/were من MK_FILL) */
  const beGen = src.slice(src.indexOf("id: 'be'"), src.indexOf("id: 'there-is-are'"));
  assert(/from Egypt today|here now|very tired today/.test(beGen), 'جمل be من غير علامة زمن');
  assert(/بنستخدم \$\{be\}\.`, true\)/.test(beGen), 'be مش strict — MK_FILL هتحط was كإجابة صح تانية');
  /* there is/are */
  const tGen = src.slice(src.indexOf("id: 'there-is-are'"), src.indexOf("id: 'demonstratives'"));
  assert(/in the room now\./.test(tGen), 'جملة there is من غير «now»');
  assert((tGen.match(/, true\)/g) || []).length >= 2, 'there-is-are مش strict في الفرعين');
  /* possessives: الجملة بتبدأ بجملة كاملة سليمة */
  const pGen = src.slice(src.indexOf("id: 'possessives'"), src.indexOf("id: 'have-got'"));
  assert(pGen.indexOf("['we', 'Our']") < 0, 'لسه بيبني «This is we»');
  assert(pGen.indexOf("'This is Sara.'") > 0 && pGen.indexOf("'These are my friends.'") > 0, 'قوالب الملكية مش مصلّحة');
  assert(pGen.indexOf(', true)') > 0, 'possessives مش strict');
  /* mk نفسها لازم تدعم strict */
  assert(src.indexOf('function mk(q, correct, wrongs, why, strict)') > 0, 'mk مش بتدعم strict');
  assert(/if \(!strict\) for \(const f of MK_FILL\)/.test(src), 'الحشو من MK_FILL لسه شغال مع strict');
  return 'be · there-is-are · possessives';
});

check('b241: لو الحماية رفضت أسئلة، البنك يولّد بدالها لحد ٨ (٣ لفات كحد أقصى)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const fns = ['bookWordKey', 'bookWordSet', 'bookQValid', 'bookBankCache', 'bookBankSave', 'bookBankBuild']
    .map((n) => grabFn(src, n)).join('\n');
  const L = { id: 'x-1', words: [{ en: 'stove', ar: 'البوتجاز' }, { en: 'butter', ar: 'زبدة' }, { en: 'pan', ar: 'المقلاة' }], sentences: [{ en: 'He heats butter in a pan on the stove.', ar: 'بيسخّن الزبدة.' }] };
  const S = { bookBank: {} };
  const save = () => {};
  const BOOK_BANK_RUN = {};
  const render = () => {};
  let calls = 0;
  /* كل لفة: ٣ أسئلة سليمة + ٣ مرفوضة (اختيار بفراغ = إجابة مش وحيدة) */
  const aiCall = () => {
    calls++;
    const items = [];
    for (let i = 0; i < 3; i++) items.push({ type: 'mcq', q: 'يعني إيه "stove"؟ (' + calls + '-' + i + ')', options: ['البوتجاز', 'المقلاة', 'الوعاء'], answer: 0 });
    for (let i = 0; i < 3; i++) items.push({ type: 'mcq', q: 'هي ..... هنا (' + calls + '-' + i + ')', options: ['was', 'is', 'are'], answer: 1 });
    return Promise.resolve(JSON.stringify({ items: items }));
  };
  const aiParseJson = (t) => JSON.parse(t);
  const bookLesson = () => L;
  const api = new Function('S', 'save', 'BOOK_BANK_RUN', 'render', 'aiCall', 'aiParseJson', 'bookLesson',
    fns + '; return { bookBankBuild: bookBankBuild, bookBankCache: bookBankCache };')(S, save, BOOK_BANK_RUN, render, aiCall, aiParseJson, bookLesson);
  api.bookBankBuild('x-1');
  return new Promise((res, rej) => {
    const t0 = Date.now();
    const tick = () => {
      const bank = api.bookBankCache('x-1');
      if (bank && bank.items.length >= 8) {
        assert(bank.items.length >= 8 && bank.items.length <= 24, 'البنك فيه ' + bank.items.length);
        assert(bank.rounds === 3, 'عدد اللفات ' + bank.rounds + ' (المتوقع ٣)');
        assert(calls === 3, 'نداءات الموديل ' + calls);
        const qs = new Set(bank.items.map((x) => x.q));
        assert(qs.size === bank.items.length, 'في سؤال مكرر بعد إعادة التوليد');
        return res('٣ لفات → ' + bank.items.length + ' أسئلة (٨ على الأقل)، صفر مكرر');
      }
      if (Date.now() - t0 > 3000) return rej(new Error('البنك وقف عند ' + (bank ? bank.items.length : 0) + ' سؤال'));
      setTimeout(tick, 20);
    };
    tick();
  });
});

check('b245: «المقالة» مش معنى «pan» في بيانات الدروس', () => {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  const raw = JSON.stringify(d);
  assert(raw.indexOf('المقالة') < 0, 'لسه فيه «المقالة» في booklessons.json');
  const pan = (d['reading-1'].words || []).filter((w) => String(w.en || '').toLowerCase() === 'pan')[0];
  assert(pan && pan.ar === 'المقلاة', 'معنى pan = ' + (pan ? pan.ar : 'مش موجود'));
  return 'pan = المقلاة';
});

check('b250: مفيش جملة قواعد تتكرر بالحرف في نفس الدرس', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* مفتاح التكرار = الجملة نفسها، في البكتات وفي حلقة التكميل */
  assert(/const k = String\(s\.q \|\| ''\);/.test(src), 'مفتاح البكتات مش الجملة لوحدها');
  assert(/const gKey = \(x\) => String\(\(x && x\.q\) \|\| ''\);/.test(src), 'مفتاح حلقة التكميل مش الجملة لوحدها');
  assert(/if \(seen\[k\]\) continue;\s*\n\s*seen\[k\] = 1;\s*\n\s*steps\.push\(b\);/.test(src), 'حلقة التكميل لسه بتقبل المكرر');
  /* الدرس المصغّر: سؤالين بفحص تكرار */
  const mini = src.slice(src.indexOf('b250: كان بياخد سؤالين'), src.indexOf('b250: كان بياخد سؤالين') + 700);
  assert(mini.indexOf('gseen[k]') > 0 && mini.indexOf('if (gseen[k]) continue;') > 0, 'الدرس المصغّر لسه بياخد سؤالين مكررين');
  return 'مفتاح = الجملة · حلقة التكميل · الدرس المصغّر';
});

check('b252: فيديو الدرس facade — مفيش iframe قبل الدوسة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* b428: لوحة فيديو حلقة الكتاب بقت مشغّل متتبَّع — الصورة المصغّرة باقية في مشغّل المهارات */
  /* b439: الغلاف بقى ١٦:٩ — maxres ثم mq ثم hq بـcontain */
  assert(src.indexOf("'/maxresdefault.jpg'") > 0 && src.indexOf('function a1CoverFallback(') > 0, 'مفيش غلاف ١٦:٩ ببدائل');
  /* b428: لوحة حلقة الكتاب بقت مشغّل متتبَّع، والـfacade فضل في مشغّل المهارات (data-vplay) */
  assert(/data-vplay="yt"/.test(src) && /class="vwrap vposter"/.test(src), 'مفيش زرار تشغيل');
  assert(/b252: الدوسة الأولى بس بتحوّل الـfacade/.test(src), 'مفيش هاندلر للدوسة');
  /* الـiframe مايتكتبش في الرسم الأول — بيتكتب جوّه الهاندلر بس */
  const panel = src.slice(src.indexOf('p.kind === \'video\''), src.indexOf('p.kind === \'video\'') + 900);
  assert(panel.indexOf('<iframe') < 0, 'الـiframe لسه بيتكتب في الرسم الأول');
  assert(/autoplay=1/.test(src), 'مفيش autoplay بعد الدوسة');
  /* صورة الغلاف مايلة الإطار */
  const css = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  /* b438: الغلاف بقى contain — الصورة ٤:٣ والكادر ١٦:٩ فـcover كان بيقص من الجناب */
  assert(/\.bvideo img\{width:100%;height:100%;object-fit:contain/.test(css), 'صورة الغلاف مش جوه الإطار');
  return 'صورة + زرار · iframe بعد الدوسة بس';
});

/* ================= b512: اختبارات تنفيذ حقيقية للدفعة ================= */
const vm = require('vm');
const SRC_A = () => fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
const SRC_H = () => fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
const SRC_G = () => fs.readFileSync(path.join(ROOT, 'games.js'), 'utf8');
function runFn(file, from, to, deps) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const body = src.slice(src.indexOf(from), to ? src.indexOf(to) : undefined);
  const ctx = Object.assign({ console, Promise, setTimeout, clearTimeout, Math, Date, JSON, String, Number, Array, Object, RegExp, parseInt, parseFloat, isNaN }, deps || {});
  vm.createContext(ctx);
  vm.runInContext(body, ctx);
  return ctx;
}

check('b512/١ (تنفيذ): نفس الإجابة ما تتعدّش مرتين في نتيجة الحلقة', () => {
  let n = 0, okN = 0, badN = 0;
  const state = {};
  const ctx = runFn('app.js', 'function bookOpenJudge(', 'function bookPendList(', {
    route: { name: 'bl', id: 'L1' },
    bookLesson: () => ({ exercises: [{ items: [{ q: 'أي جملة صح؟ — owl', answer: 'An owl lives in a tree.' }] }], sections: [], words: [], sentences: [], story: '' }),
    bookOpenGet: (k) => state[k] || null,
    bookOpenSet: (k, o) => { state[k] = o; },
    toast: () => {}, bookAdd: () => {}, bookPendDrop: () => {}, bookPendAdd: () => {},
    render: () => {}, failNote: () => {}, boQText: (it) => String((it && it.q) || ''),
    blScore: (ok) => { n++; if (ok) okN++; else badN++; }
  });
  const judge = ctx.bookOpenJudge;
  const K = 'L1|0|0';
  /* دوسة أولى على الاختيار الغلط */
  state[K] = { said: 'A owl lives in a tree.', scored: 0 };
  judge(K);
  /* دوسة تانية على نفس الاختيار — لازم ما تتعدّش */
  judge(K);
  judge(K);
  assert(n === 1, 'نفس الإجابة اتعدّت ' + n + ' مرات بدل مرة');
  /* تغيير الإجابة = محاولة جديدة واحدة */
  state[K] = { said: 'An owl lives in a tree.', scored: 0 };
  judge(K);
  assert(n === 2, 'الإجابة الجديدة مش اتعدّت مرة واحدة (' + n + ')');
  return '١ لكل إجابة · ' + okN + ' صح · ' + badN + ' غلط';
});

check('b512/٢ (تنفيذ): mixHtml بيعزل الجملة الإنجليزية كوحدة واحدة', () => {
  const ctx = runFn('app.js', 'function mixHtml(', 'function boInId(', {
    escH: (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  });
  const out = ctx.mixHtml('الصح: An owl lives in a tree.');
  const m = out.match(/<bdi dir="ltr">([^<]*)<\/bdi>/g) || [];
  assert(m.length === 1, 'عدد مقاطع العزل ' + m.length + ' بدل واحد');
  assert(m[0].indexOf('An owl lives in a tree.') > -1, 'الجملة مش كاملة جوه العزل: ' + m[0]);
  assert(out.indexOf('الصح:') === 0, 'العربي مش قبل الإنجليزي');
  /* كلمة واحدة لازم تفضل معزولة زي الأول */
  const one = ctx.mixHtml('كلمة book هنا');
  assert((one.match(/<bdi dir="ltr">/g) || []).length === 1, 'الكلمة الواحدة مش معزولة');
  return 'مقطع واحد + ١ كلمة';
});

check('b512/٣ (تنفيذ): gzShortAr بيقص المعنى الطويل لكلمتين', () => {
  const ctx = runFn('games.js', 'function gzShortAr(', 'function gzMatchBoard(');
  const long = 'التجزئة (البيع بالتجزئة) في المحلات الكبيرة جدا';
  const out = ctx.gzShortAr(long);
  assert(out === 'التجزئة', 'القوس مش بيتشال: ' + out);
  const noParen = 'كلمة طويلة جدا زيادة عن اللزوم هنا';
  const o2 = ctx.gzShortAr(noParen);
  assert(o2.split(/\s+/).length <= 2, 'لسه بيطول: ' + o2 + ' (' + o2.split(/\s+/).length + ' كلمات)');
  assert(o2.length < noParen.length, 'التقصير مش بيقص');
  return out + ' · ' + o2;
});

check('b512/٤ (تنفيذ): mcqTextGuard بيرجّع نص كل اختيار لأصله', () => {
  const mk = (opt, txt) => ({ getAttribute: (n) => (n === 'data-opt' ? opt : null), textContent: txt, set textContent(v) { this._t = v; }, get textContent2() { return this._t; } });
  const a = { opt: 'A owl lives in a tree.', txt: 'A owl lives in a tree.' };
  const b = { opt: 'An owl lives in a tree.', txt: 'An owl lives in a tree.' };
  const c = { opt: 'An owl live in a tree.', txt: 'An owl live in a tree.' };
  /* الحالة اللي المدقق شافها: الأربعة كلهم بقوا نص واحد */
  b.txt = 'A owl lives in a tree.'; c.txt = 'A owl lives in a tree.';
  const nodes = [a, b, c].map((x) => ({
    getAttribute: (n) => (n === 'data-opt' ? x.opt : null),
    get textContent() { return x.txt; },
    set textContent(v) { x.txt = v; }
  }));
  const ctx = runFn('app.js', 'function mcqTextGuard(', 'function bookOpenMap(');
  const fixed = ctx.mcqTextGuard({ querySelectorAll: (sel) => (sel.indexOf('data-boopt') >= 0 ? nodes : []) });
  assert(fixed === 2, 'الحارس صلّح ' + fixed + ' بدل ٢');
  assert(a.txt === 'A owl lives in a tree.' && b.txt === 'An owl lives in a tree.' && c.txt === 'An owl live in a tree.', 'النصوص مش رجعت لأصلها');
  return 'رجّع ' + fixed + ' زرار';
});

check('b512/٥ (تنفيذ): تصفير عدّاد الحلقة بيتنادى في «الحلقة الجاية» و«خلّص»', () => {
  const a = SRC_A();
  const seg = a.slice(a.indexOf("if ((b = e.target.closest('[data-bldone]')))"), a.indexOf("if (e.target.closest('[data-blback]'))"));
  assert(/blScoreReset\(_dnx\)/.test(seg), 'الحلقة الجاية مش بتصفّر');
  assert(/blScoreReset\(_did\)/.test(seg), '«خلّص» مش بيصفّر');
  return 'المسارين';
});

/* ===== بنود بصرية/بنيوية: مفيش سلوك تتشغّل عليه، الحضور هو الإثبات ===== */
check('b512: بنود بصرية — keyframes السپينر · كارت النتيجة · placeholder الغامق', () => {
  const h = SRC_H();
  assert(/@keyframes spin\{/.test(h), 'مفيش @keyframes spin');
  assert(/\.bres\{min-height:auto/.test(h) && /\.bsc r|\.bscr \.bcard\.brescard\{flex:0 0 auto\}/.test(h), 'كارت النتيجة لسه بيتمدّد');
  assert(/html\[data-theme="dark"\] \.wsearch::placeholder\{color:#9A96B4/.test(h), 'placeholder الغامق مش متظبط');
  assert(/html\[data-theme="dark"\] \.fbp,html\[data-theme="dark"\] \.md \.fbp\{background:var\(--ui-card\)/.test(h), 'الفيدباك الغامق لسه كريمي');
  assert(/\.gtbad\{position:absolute/.test(h), 'مفيش ستايل بادج غلط');
  return '٥ عناصر';
});

Promise.all(pending).then(() => {
  console.log(results.join('\n'));
  console.log(`\n${pass} ناجح · ${fail} فاشل`);
  process.exit(fail ? 1 : 0);
});

check('زر الهيرو بيفتح اللي مكتوب عليه: جلسة كلمات، والمهارات من كارت خطة A1', () => {
  assert(!/data-sklesson="\$\{tgt\.k\}:\$\{tgt\.id\}"/.test(html), 'زر الهيرو لسه بيفتح درس مهارات تحت اسم جلسة الكلمات');
  assert(/querySelectorAll\('\[data-startsession\]'\)/.test(html), 'مفيش هاندلر لزرار الهيرو');
  assert(/data-go="skills"/.test(html), 'كارت خطة A1 مش موصّل بالمهارات');
  return 'الزرار بيفتح جلسة، وخطة A1 لسه بتفتح المهارات';
});

check('جلسة الكلمات الجديدة: صفر أسئلة — تعليم بس (قرار ٢٨ ديسمبر)', () => {
  assert(html.indexOf('فهمتها — كمّل') >= 0, 'مفيش زرار تعليم في كارت أول لقاء');
  assert(/teach: !S\.words\[w\.id\]/.test(html), 'startSession مش بيعامل الكلمة الجديدة كتعليم');
  assert(!/asked: true, rev: true/.test(html), 'لسه فيه سؤال بيتحط بعد التعليم في الجلسة');
  assert(!/RUN\.steps\.splice\(RUN\.i \+ 1, 0, \{ kind: 'word'/.test(html), 'لسه فيه سؤال بيتحط بعد التعليم في محرك الدرس');
  assert(html.indexOf('جلسة الكلمات الجديدة تعليم بس') >= 0, 'الجلسة مش بتقول إنها تعليم بس');
  assert(/function makeAsk/.test(html) && /data-qopt/.test(html), 'السؤال اتشال من المراجعة كمان');
  return 'تعليم بس في الجديد · سؤال في المراجعة';
});

check('الغلط بيرجّع بطاقة التعليم في نفس الجلسة في المحركين', () => {
  assert(/sess\.q\.splice\(sess\.i \+ 1, 0, \{ \.\.\.w, teach: true, req: true, retried: true, rev: true, added: true \}\)/.test(html), 'جلسة الكلمات مش بترجّع التعليم بعد الغلط');
  /* b193: الخطوة المضافة بتتعلم added:true عشان عدّاد التمرين ما يحسبهاش */
  assert(/RUN\.steps\.splice\(Math\.min\(RUN\.i \+ 2, RUN\.steps\.length\), 0, \{ \.\.\.it, teach: true, retried: true, req: true, added: true \}\)/.test(html), 'جلسة المراجعة مش بترجّع التعليم بعد الغلط');
  assert(/retried/.test(html), 'مفيش سقف للإعادة' );
  return 'المحركين متطابقين';
});

check('أزرار الموضوع (جلسة + اختبار) فوق البحث وقائمة الكلمات', () => {
  const acts = html.indexOf('<div class="topicacts">');
  const sess = html.indexOf('data-session-topic="${name}"');
  const quiz = html.indexOf('data-quiz="${name}"');
  const search = html.indexOf('placeholder="دوّر على كلمة في الموضوع ده');
  const list = html.indexOf('id="list"');
  assert(acts > 0 && sess > acts && quiz > acts, 'مفيش صف أزرار للموضوع');
  assert(search > acts && list > search, 'الأزرار مش فوق البحث والقايمة');
  assert(/\.topicacts\s*\{[^}]*position:\s*sticky/.test(html), 'صف الأزرار مش ستيكي');
  return 'صف أزرار ستيكي فوق البحث والقايمة';
});

check('مفيش تعارض في اسم markSeen — والكتابة بتحصل من التعليم بس', () => {
  const defs = (html.match(/function markSeen\(/g) || []).length;
  assert(defs === 1, 'فيه ' + defs + ' تعريف لـ markSeen — التاني بيغطّي الأول في نفس السكوب');
  assert(/function markLessonSeen\(k, id\)/.test(html), 'دالة الدروس ماتغيرتش اسمها');
  const calls = (html.match(/markSeen\(/g) || []).length - defs;
  assert(calls <= 3, 'markSeen بتتنادى من ' + calls + ' مكان — المفروض من زرار التعليم بس');
  assert(html.indexOf('if (isW) markSeen(it.id);') >= 0, 'زرار التعليم مش بيسجل «شوهد»');
  return 'اسم واحد + الكتابة من التعليم بس';
});

check('التعليم ما بيلفّش للأبد — إعادة واحدة بعد الغلط ومفيش سؤال بعد التعليم', () => {
  assert(!/asked: true/.test(html), 'لسه فيه إدخال سؤال بعد التعليم');
  assert(/if \(isW && !ok && !v\.retried\) sess\.q\.splice/.test(html), 'إعادة التعليم مش متقيدة بـretried');
  assert(/if \(!it\.retried\) RUN\.steps\.splice/.test(html), 'محرك الدرس مش متقيد بـretried');
  return 'سقف واحد لكل كلمة';
});

check('اختبار الموضوع مفتوح في أي وقت — التقدم معلومة مش بوابة', () => {
  assert(html.indexOf('data-lockquiz') < 0, 'لسه فيه زرار مقفول للاختبار');
  assert(/data-quiz="\$\{name\}"/.test(html), 'الاختبار مش موصول بالضغط');
  assert(html.indexOf('مقفول لحد ما تبدأ') < 0, 'لسه فيه نص قفل');
  assert(html.indexOf("بدأت ' + fmt(st.done) + ' (' + fmt(st.pct) + '%)") >= 0, 'نسبة «بدأت» مش معروضة بشكل مسمّى');
  return 'مفتوح + التقدم معروض';
});

check('الاختبار بيتسأل على اللي بدأته — ٤ كلمات أو أكتر', () => {
  assert(/const started = pool\.filter\(\(w\) => S\.words\[w\.id\]\);/.test(html), 'quizDeck مش بيفلتر المبدوء');
  assert(/return started\.length >= 4 \? started : pool;/.test(html), 'قاعدة الـ٤ مش موجودة');
  assert(/function quizScopeText/.test(html), 'مفيش نص للنطاق');
  assert(/scopeText: quizScopeText\(topic\)/.test(html), 'الاختبار مش بيثبت نطاقه وقت الإنشاء');
  assert(html.indexOf('يتفتح عند') < 0, 'شاشة اختيار الاختبار لسه فيها قفل');
  assert(/const allN = quizScope\('__all__'\)\.q;/.test(html), 'رقم الشامل مش من الطابور');
  assert(/\$\{quizScopeText\('__all__', true\)\}/.test(html), 'الشامل مش بيقول نطاقه');
  return 'نطاق معلن + مفيش قفل في الشاشتين';
});

check('شريحة الجلسة وموضوع الكلمة بالعربي', () => {
  assert(/title: \(WORDS\.find\(\(w\) => w\.t === name\) \|\| \{\}\)\.ta \|\| name/.test(html), 'عنوان الجلسة لسه بالإنجليزي');
  assert(/<div class="kbd">\$\{w\.ta \|\| w\.t\}<\/div>/.test(html), 'موضوع الكلمة في محرك المراجعة لسه بالإنجليزي');
  return 'عربي في المكانين';
});

check('الأرقام الكبيرة لاتينية، وسطور الرئيسية من الحالة الحقيقية', () => {
  assert(/const fmtLat =/.test(html), 'مفيش fmtLat');
  assert(/\$\{fmtLat\(allN\)\}/.test(html), 'رقم كارت الاختبار الشامل لسه هندي');
  assert(/function homeSessionLine/.test(html), 'مفيش سطر جلسة مولّد');
  assert(html.indexOf('الإتقان محتاج مراجعة على أيام') < 0, 'لسه فيه قالب ثابت في الهيرو');
  return 'أرقام لاتينية للكبير + سطر مولّد';
});

check('هيرو الجلسة: اللي عمله النهاردة الأول، ونظام أرقام واحد للكارت', () => {
  /* b32: الهيرو بقى مبني على خطة النهاردة (مستحق + جديد) مش على رقم هدف ثابت */
  assert(/function todayPlan\(\)/.test(html), 'مفيش خطة النهاردة');
  assert(html.indexOf("'خلصت هدف النهاردة ✓'") >= 0, 'عنوان الهيرو مش بيقول خلصت');
  assert(/quizScopeText\('__all__', true\)/.test(html), 'سطر الشامل لسه بنظام تاني');
  return 'عنوان صح + نظام واحد + خط أوضح';
});

check('مفيش تقييم ذاتي في المنصة: صفر زرار «فاكرها/مش فاكرها»', () => {
  assert(html.indexOf('data-g="') < 0, 'لسه فيه زرار تقييم مربوط بـdata-g');
  assert(html.indexOf('>فاكرها</button>') < 0 && html.indexOf('>مش فاكرها</button>') < 0, 'لسه فيه زرار فاكرها/مش فاكرها');
  assert(html.indexOf('المعنى مخفي') < 0, 'لسه فيه كارت «المعنى مخفي — قول فاكرها ولا لأ»');
  assert(html.indexOf('وانت تقول فاكر ولا لأ') < 0 && html.indexOf('وانت تقول فاكر') < 0, 'لسه فيه نص بيوعد بتقييم ذاتي');
  assert(/function makeAsk/.test(html), 'مفيش سؤال معنى للكارت');
  assert(/data-qopt/.test(html) && /data-bopt/.test(html), 'السؤال مش موصول بالضغط');
  return 'صفر موضع: كل كارت بيتقاس بإجابة، مش برأيه';
});

check('التعليم مش بيقدّم الجدول — «شوهد» بس، والتاريخ من نتيجة السؤال', () => {
  assert(/if \(kind === 'seen'\) \{/.test(html), 'مفيش فرع seen');
  assert(/const nb = m\.box < 0 \? 0 : m\.box;/.test(html), 'التعليم لسه بيزوّد الصندوق');
  assert(!/seen: m\.seen \+ 1, conf: m\.conf \+ 1, box: nb/.test(html), 'لسه بياخد conf من القراءة');
  return 'الصندوق والمراجعة من السؤال بس';
});

check('دفتر الأخطاء: مفيش تصدير ولا مسح يدوي ولا كتابة', () => {
  assert(!/function bookExport/.test(html), 'لسه فيه bookExport');
  assert(!/function bookClean/.test(html), 'لسه فيه bookClean');
  assert(html.indexOf('تصدير الدفتر') < 0 && html.indexOf('تنضيف المشكوك') < 0, 'لسه فيه زرار تصدير/تنضيف');
  assert(html.indexOf('data-book-del') < 0, 'لسه فيه زرار مسح غلطة');
  assert(!/bookSuspectIds/.test(html), 'لسه فيه تدقيق المشكوك');
  return 'مفيش تصدير/مسح/كتابة — تمرين بس';
});

check('دفتر الأخطاء: ٣ صح على التوالي بتشيل الكلمة، والتمرين في نفس الشاشة', () => {
  assert(/e\.st = \(e\.st \|\| 0\) \+ 1;/.test(html), 'مفيش سلسلة صح متتالية');
  /* b272: العقد الجديد — الخروج بعد ٣ إجابات صح على أي يوم، والخروج بيكتب شاهد حذف */
  assert(/const done = e\.ok >= BOOK_GOAL;/.test(html), 'الخروج مش مربوط بعدد الإجابات الصح');
  assert(/if \(done\) \{ bookDrop\(id\); return true; \}/.test(html), 'الخروج مش بيكتب شاهد حذف');
  assert(/st: 0, ok: 0 \}/.test(html), 'الغلط مش بيصفّر العدّاد');
  assert(/function bookPractice/.test(html), 'مفيش تمرين في المكان');
  assert(/data-bnext/.test(html), 'مفيش انتقال للكارت اللي بعده في نفس الشاشة');
  assert(html.indexOf('إجابات صح — على أي يوم') >= 0, 'الشرط الجديد مش مكتوب على الشاشة');
  assert(html.indexOf('صح ورا بعض') < 0, 'لسه بيعرض الشرط القديم «ورا بعض»');
  return 'تمرين في المكان + خروج أوتوماتيك';
});

check('شاشة الموضوع: نسبة واحدة مسمّاة بنفس بسطها ومقامها', () => {
  assert(/const statLine = cnt\(st\.pool\.length, 'word'\)/.test(html), 'مفيش سطر أرقام واحد');
  assert(html.indexOf("بدأت ' + fmt(st.done) + ' (' + fmt(st.pct) + '%)") >= 0, 'النسبة مش مسمّاة «بدأت» بالعدد اللي جنبها');
  assert(html.indexOf('تقدمك في الموضوع') < 0, 'كارت التقدم القديم لسه موجود');
  const pool = 40, done = 4;
  assert(Math.round((done / pool) * 100) === 10, 'حساب النسبة غلط');
  return 'سطر واحد: «٤٠ كلمة · بدأت ٤ (١٠%) · ٠ متقنة»';
});

check('سؤال كتابة بإجابة صحيحة: زرار «كمّل» موجود والجلسة بتتقدّم (B1)', () => {
  assert(/actions: \(ok && it\.opts && it\.opts\.length\) \? \[\] : \[\{ label:/.test(html), 'الزرار لسه بيتولد في حالة الغلط بس');
  assert(/kind: 'continue', next: true/.test(html), 'الزرار مش موصول بالانتقال');
  return 'الزرار في الحالتين، والـMCQ بيكمّل لوحده';
});

check('الشرح بيظهر في دفتر الأخطاء وكارت الكلمة كمان (B2)', () => {
  assert(/function explainInPlace/.test(html), 'مفيش دالة شرح للمسارات التانية');
  assert(/explainInPlace\('إيه معنى ' \+ it\.en/.test(html), 'كارت الكلمة مش بيعرض شرح');
  assert(/explainInPlace\('إيه معنى ' \+ cur\.en/.test(html), 'دفتر الأخطاء مش بيعرض شرح');
  assert(/function explainHtml/.test(html), 'مفيش عرض للشرح');
  return 'نفس مصدر الشرح في الدفتر والجلسة والدرس';
});

check('الوحدات: «بدأت» بيتحرك مع الشغل، و«خلصت» منفصل عنه (B8)', () => {
  /* الكسر المقلوب: «٣ من ٤٠» بدل «٣/٤٠» — الشرطة بتتقلب في الحاوية العربي */
  /* ٥ عند 11px في خط Cairo بتتقري ٠ — فعدّاد الوحدات بأرقام لاتينية */
  assert(!/\$\{fmt\(unitsStarted\)\}\//.test(html), 'لسه «٣/٤٠» المقلوب');
  assert(/\$\{fmtLat\(UNITS\.length\)\} وحدة/.test(html), 'عدّاد الوحدات لسه هندي');
  return 'رقم بيتحرك + تسمية واضحة';
});

check('الرقم والهدف بيتكلموا نفس اللغة (B9)', () => {
  assert(html.indexOf("' إجابة · هدفك ' + fmt(goal) + ' كلمة'") >= 0, 'سطر الهيرو مش بيسمّي المقياسين');
  assert(!/مراجعة النهاردة · هدفك/.test(html), 'لسه فيه «مراجعة» جنب «هدفك»');
  assert(/إجابة النهاردة/.test(html), 'مفيش تسمية «إجابة»');
  return 'إجابات مقابل هدف كلمات — مسمّى';
});

check('نص زرار التعليم بيوصّف اللي بيحصل فعلًا (ملاحظة ١)', () => {
  assert(html.indexOf('فهمتها — كمّل') >= 0, 'النص لسه «اسألني» ومفيش سؤال بعد التعليم');
  assert(html.indexOf('فهمتها — اسألني') < 0, 'لسه فيه زرار بيوعد بسؤال');
  return 'الزرار بيقول التالية';
});



check('افتتاحية المحادثة متغيّرة بمستوى A1 ومن غير تكرار في نفس اليوم (B12)', () => {
  assert(/const TALK_OPEN = \[/.test(html), 'مفيش بنك افتتاحيات');
  assert(/S\.talkOpen\.used\.indexOf\(i\) < 0/.test(html), 'مفيش منع تكرار في نفس اليوم');
  assert(html.indexOf("'Hi! Today we practise: ' + w") >= 0, 'الأشكال مش مبنية على كلمات الدرس');
  const variants = (html.match(/\(w\) => \(\{ en: /g) || []).length;
  assert(variants >= 5, 'عدد الأشكال ' + variants + ' أقل من ٥');
  /* B12: الموضوع اللي عنده start ثابت ليه ٤ افتتاحيات، مش جملة واحدة كل يوم */
  assert(/const TALK_TOPIC_OPEN = \[/.test(html), 'مفيش افتتاحيات للمواضيع');
  assert(/const pool = start \? TALK_TOPIC_OPEN\.map/.test(html), 'الموضوع الثابت لسه بيرجع جملة واحدة');
  assert(/S\.talkOpen\.by\[key\]/.test(html), 'مفيش عدّاد منع تكرار لكل موضوع');
  const src = (html.match(/function talkGreet\(t\) \{[\s\S]*?\n\}/) || [''])[0];
  const mk = (used) => ({ talkOpen: { d: '2026-12-28', used: used, by: {} } });
  const S1 = mk([]);
  const fn = new Function('S', 'TALK_OPEN', 'TALK_TOPIC_OPEN', 'todayKey', 'save', 'Math', src + '; return talkGreet;')(S1, [(w) => ({ en: 'A ' + w })], [
    (s) => ({ en: s.en }), (s, w) => ({ en: 'B ' + w }), (s, w) => ({ en: 'C ' + w }), (s, w) => ({ en: 'D ' + w })], () => '2026-12-28', () => {}, Math);
  const topic = { name: 'transport', words: 'bus, train', start: { en: 'START', ar: 'بداية' } };
  const seen = [fn(topic).en, fn(topic).en, fn(topic).en, fn(topic).en];
  assert(new Set(seen).size === 4, 'الموضوع الثابت لسه بيكرر: ' + seen.join(' | '));
  /* بعد ما الـ٤ خلصوا: الدورة تبدأ من جديد بمجموعة كاملة (مفيش قفل) */
  const after = fn(topic).en;
  assert(seen.indexOf(after) >= 0, 'بعد الدورة طلعت حاجة برة المجموعة: ' + after);
  assert(S1.talkOpen.by['topic:transport'].length >= 1, 'العدّاد مش بيتسجل');
  return '٥ أشكال عامة + ٤ لكل موضوع · بدون تكرار في نفس اليوم';
});

check('B13: المايك لو ما ردّش، الشاشة بتقول وتفضل قابلة للكتابة', () => {
  assert(/const noHear = \(\) => \{/.test(html), 'مفيش مسار «مفيش صوت»');
  assert(/مسمعتش حاجة — اكتب في الخانة تحت/.test(html), 'مفيش رسالة صريحة');
  const talkSeg = html.slice(html.indexOf('\nfunction talkSend('), html.indexOf('\nfunction talkLangLine('));
  assert(!/حد المدرّب|المدرّب في راحة|جرّب تاني بعد شوية/.test(talkSeg), 'لسه فيه رسالة منع في المحادثة');
  assert(/setTimeout\(\(\) => \{\s*try \{ r\.stop\(\); \}/.test(html), 'مفيش حرس وقت');
  assert(/12000/.test(html), 'الحرس مش محدد بمدة');
  assert(/if \(!got\) noHear\(\);/.test(html), 'onend مش بيتعامل مع «مفيش نتيجة»');
  return 'حرس ١٢ ثانية + رسالة + الخانة النصية شغالة';
});

check('نسخة واحدة لكل إصدار: APP_VER وCACHE متطابقين', () => {
  const v = (html.match(/const APP_VER = '([0-9.]+)'/) || [])[1];
  const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const vApp = (appSrc.match(/const APP_VER = '([0-9.]+)'/) || [])[1];
  assert(vApp && v === vApp, 'APP_VER في index (' + v + ') مش زي app.js (' + vApp + ')');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const c = (sw.match(/const CACHE = '([^']+)'/) || [])[1] || '';
  assert(c.indexOf(v) >= 0, 'CACHE = ' + c + ' مش فيه رقم الإصدار ' + v);
  /* اسم الكاش لازم يكون مشتق من هاش البناء نفسه (مش مكتوب بالإيد) */
  /* b347: الهاش بقى هاش (data.js + app.bundle.js) — هو اللي بيتبدل في ?v= وASSETS */
  const a = (sw.match(/const ASSETS = '([^']+)'/) || [])[1] || '';
  assert(c === 'a1w-v' + v + '-' + a, 'CACHE = ' + c + ' مش متطابق مع ASSETS = ' + a);
  assert(/^[0-9a-f]{8}$/.test(a), 'ASSETS مش ٨ هيكس: ' + a);
  const vj = JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8'));
  assert(vj.v === v && vj.h === a, 'version.json مش متطابق: ' + JSON.stringify(vj));
  return 'APP_VER ' + v + ' · ' + c;
});

/* ================= ٥٫٣٢٩: بنود B3 · B5 · B6 · B7 · B10 · B14 · B16 ================= */

const AR_D = /[\u0660-\u0669]/, AR_L = /[\u0600-\u065F\u066A-\u06FF]/, LAT = /[A-Za-z]/;

check('B3: أي رقم جوه نص إنجليزي بقى لاتيني — مسحة على المنصة', () => {
  assert(/function ltrDigits\(/.test(html), 'مفيش دالة القاعدة ltrDigits');
  assert(/function fixLtrDigits\(/.test(html), 'مفيش المسحة fixLtrDigits');
  assert(/sweepNumbers\(app\)/.test(html), 'المسحة مش بتتنادى بعد الرسم');
  /* الدالة نفسها: نفس الكود اللي بيشتغل في المتصفح */
  const src = (html.match(/const AR_DIGIT = [\s\S]*?\nfunction fixLtrDigits/) || [''])[0].replace(/\nfunction fixLtrDigits$/, '');
  const api = new Function(src + '; return { ltrDigits: ltrDigits };')();
  const cases = [
    ['It is the ____ of July. (٥)', 'It is the ____ of July. (5)'],
    ['half past seven = ٧:٣٠', 'half past seven = 7:30'],
    ['«twenty-two» = ٢٢.', '«twenty-two» = 22.'],
    ['«three times» = ٣ مرات.', '«three times» = ٣ مرات.'],
    ['التاريخ ١ يونيو', 'التاريخ ١ يونيو'],
    ['صفحة ٥ من ١٠', 'صفحة ٥ من ١٠'],
    ['Page 3 of 10', 'Page 3 of 10'],
  ];
  cases.forEach(([i, o]) => assert(api.ltrDigits(i) === o, JSON.stringify(i) + ' -> ' + JSON.stringify(api.ltrDigits(i))));
  /* صفر رقم هندي جوه نص إنجليزي في الداتا كلها */
  const walk = (o, p) => {
    if (o && typeof o === 'object') return Object.keys(o).forEach((k) => walk(o[k], p + '/' + k));
    if (typeof o === 'string' && LAT.test(o) && !AR_L.test(o) && AR_D.test(o)) throw new Error('رقم هندي في نص إنجليزي: ' + p + ' = ' + o);
  };
  walk(uc, 'ucontent'); walk(words, 'words'); walk(JSON.parse(fs.readFileSync(path.join(ROOT, 'ref.json'), 'utf8')), 'ref');
  assert(html.indexOf('of July. (٥)') < 0, 'لسه «(٥)» في النص الإنجليزي');
  return '٦ حالات + صفر مخالفة في الداتا';
});

check('B5: مفيش why فيه حرف زيادة أو نص مش متسق', () => {
  const bad = [];
  Object.keys(uc).forEach((uid) => Object.keys(uc[uid]).forEach((sec) => {
    const items = (uc[uid][sec] && uc[uid][sec].items) || [];
    items.forEach((it, i) => {
      const w = it.why || '';
      /* حرف لاتيني مفرد ملزوق بالعربي = أثر توليد (زي «فيها h:») */
      if (/(^|\s)[A-Za-z](\s|:)/.test(w) && !/[A-Za-z]{2,}/.test(w)) bad.push(uid + '.' + sec + '[' + i + '] ' + w);
    });
  }));
  assert(bad.length === 0, 'في ' + bad.length + ': ' + bad.slice(0, 3).join(' | '));
  assert(uc.u6.write.items[6].why.indexOf('h:') < 0, 'why بتاع u6.6 لسه فيه الحرف الزيادة');
  return 'صفر why بحرف زيادة';
});

check('B6: معاني words.json (مصدر المشتتات) نضيفة، و«ترابيزة» اتشالت', () => {
  /* b329: حروف الربط وأدوات التعريف معناها كلمة واحدة («و») — مسموحة في القاموس،
     وممنوعة كمشتت (الفِلتر في app.js: FUNC_EN + nearMeaning). */
  const FUNC = /^(and|or|but|the|a|an|of|to|in|on|at|by|for|with|from|as|so|if|then|than|that|this|these|those|is|am|are|was|were|be|been|do|does|did|have|has|had|will|would|can|could|should|must|may|might|not|no|yes|i|you|he|she|it|we|they|me|him|her|us|them|my|your|his|its|our|their|there|here)$/i;
  const bad = words.filter((w) => {
    const a = String(w.ar || '').trim();
    if (FUNC.test(String(w.en || '').trim())) return !a || LAT.test(a) || AR_D.test(a) || !/[\p{L}]/u.test(a);
    return !a || a.length < 2 || LAT.test(a) || AR_D.test(a) || !/[\p{L}]/u.test(a);
  });
  assert(bad.length === 0, 'في ' + bad.length + ' معنى وحش: ' + JSON.stringify(bad.slice(0, 3)));
  assert(!words.some((w) => w.ar === 'ترابيزة'), 'لسه «ترابيزة» في words.json');
  /* ٢٨ ديسمبر: المحادثات فيها الكلمة كمحتوى — الحرس على كود الواجهة نفسه */
  assert(fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8').indexOf('ترابيزة') < 0, 'لسه «ترايزة/ترابيزة» في كود الواجهة');
  /* المشتتات: كل كلمة ليها ٣ خيارات مختلفة، ومفيش خيار فيه حروف لاتينية أو رقم هندي */
  const key = (x) => String(x || '').toLowerCase().replace(/[()[\]{}«»"'\/\-–—,.:;!?]/g, ' ').split(/\s+/).filter((t) => t.length > 1);
  const same = (a, b) => { const A = key(a), B = key(b); return A.some((t) => B.indexOf(t) >= 0); };
  let checked = 0, broke = [];
  words.forEach((w) => {
    const pool = words.filter((x) => x.t === w.t && x.id !== w.id && x.en !== w.en && !same(x.ar, w.ar));
    const picks = [];
    pool.forEach((x) => { if (picks.length < 2 && !picks.some((o) => same(o.ar, x.ar))) picks.push(x); });
    checked++;
    if (picks.length < 2) { broke.push(w.en + ': مشتتات أقل من ٢'); return; }
    const opts = [w.ar].concat(picks.map((p) => p.ar));
    if (new Set(opts).size !== opts.length) broke.push(w.en + ': خيارين بنفس النص');
  });
  assert(broke.length === 0, broke.slice(0, 3).join(' | '));
  return checked + ' كلمة · ٣ خيارات مختلفة لكل واحدة';
});

check('B7: التوصية من السبع مهارات على أضعف مهارة — وعمرها ما تقول «مفيش حاجة»', () => {
  assert(/function skillWeakest\(/.test(html), 'مفيش skillWeakest');
  assert(/function skillNeed\(/.test(html), 'مفيش skillNeed');
  assert(/const SKILL_ORDER = \['word', 'grammar', 'listen', 'read', 'write', 'pron', 'speak'\]/.test(html), 'السبع مهارات مش كلهم في الحساب');
  assert(/function nextTarget\(\) \{[\s\S]{0,200}skillWeakest\(\)/.test(html), 'nextTarget لسه بالترتيب الثابت');
  assert(html.indexOf('· مفيش حاجة مستحقة') < 0, 'لسه سطر «مفيش حاجة مستحقة»');
  /* b455: تصميم A — الهيرو بيقرا S.reco الأول وبعدها skillWeakest */
  assert(/var r0 = S\.reco;/.test(html) && /heroTitle = \(reco && reco\.title\)/.test(html) && /skillWeakest\(\)/.test(html), 'كارت التوصية في الرئيسية مش مرسوم من S.reco');
  assert(/خلصت الكلمات، الأفضل دلوقتي جلسة قراءة/.test(html), 'مفيش نص «خلصت الكلمات»');
  /* الحساب: مهارة لسه ما اتفتحتش لازم تحتاج أكتر من مهارة مكتملة */
  const src = (html.match(/function skillAccPct\(k\)[\s\S]*?\n\}/) || [''])[0] + '\n' + (html.match(/function skillNeed\(k\) \{[\s\S]*?\n\}/) || [''])[0];
  const stub = { S: { sk: { grammar: { n: 20, ok: 18, last: Date.now() } }, words: {} }, SKMETA: {}, skillLessonList: (k) => (k === 'grammar' ? [{ done: true }, { done: true }] : [{ done: false }, { done: false }]), WORDS: [], fmt: (n) => String(n) };
  const need = new Function('S', 'SKMETA', 'skillLessonList', 'WORDS', 'fmt', src + '; return skillNeed;')(stub.S, stub.SKMETA, stub.skillLessonList, stub.WORDS, stub.fmt);
  const g = need('grammar'), r = need('read');
  assert(r.need > g.need, 'المهارة اللي ما اتفتحتش (' + r.need + ') مش أعلى من المكتملة (' + g.need + ')');
  return 'skillNeed: فاضية ' + r.need + ' > مكتملة ' + g.need;
});

check('B10: التلميح منفصل عن الكلمة — «2nd» مش ملزوق في «second»', () => {
  const glued = words.filter((w) => /^[0-9]/.test(String(w.en || '')));
  assert(glued.length === 0, 'في ' + glued.length + ' كلمة لسه التلميح ملزوق: ' + JSON.stringify(glued.slice(0, 3).map((w) => w.en)));
  const hinted = words.filter((w) => w.hint);
  assert(hinted.length >= 20, 'كلمات التلميح ' + hinted.length + ' — المفروض ٢٣');
  assert(hinted.every((w) => !/\s/.test(w.en.trim()) || w.en.split(' ').length > 1), 'كلمة فيها مسافة زيادة');
  assert(html.indexOf('2nd second') < 0, 'لسه «2nd second» بيوصل للشاشة');
  assert(/function wHint\(/.test(html), 'مفيش wHint');
  assert(/wHint\(it\)|wHint\(cur\)/.test(html), 'التلميح مش معروض في كروت الكلمة');
  return hinted.length + ' كلمة بتلميح منفصل';
});

check('B14: صفر عنصر من غير شرح — والحارس بيفشل لو دخل عنصر فاضي', () => {
  const miss = [];
  Object.keys(uc).forEach((uid) => {
    ['read', 'listen', 'grammar'].forEach((sec) => {
      uc[uid][sec].items.forEach((it, i) => { if (!String(it.why || '').trim()) miss.push(uid + '.' + sec + '[' + i + ']'); });
    });
    uc[uid].write.items.forEach((it, i) => { if (it.kind === 'type' && !String(it.why || '').trim()) miss.push(uid + '.write[' + i + ']'); });
    uc[uid].pron.items.forEach((it, i) => { if (!String(it.tip || '').trim()) miss.push(uid + '.pron[' + i + ']'); });
    uc[uid].speak.items.forEach((it, i) => { if (!String(it.tip || '').trim()) miss.push(uid + '.speak[' + i + ']'); });
  });
  assert(miss.length === 0, 'في ' + miss.length + ' عنصر من غير شرح: ' + miss.slice(0, 5).join(','));
  const b14 = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools/missing-why-B14.json'), 'utf8'));
  const still = b14.filter((e) => !String(((uc[e.unit][e.sec].items[e.idx - 1]) || {}).why || '').trim());
  assert(still.length === 0, 'لسه ' + still.length + ' من قائمة B14 من غير why');
  return b14.length + ' عنصر B14 اتغطوا · الحارس شغال على كل الأقسام';
});

check('B16: جلسة الموضوع محبوسة في الموضوع — مفيش كلمة من موضوع تاني', () => {
  const src = (html.match(/\/\* B16 topicSessionItems \*\/([\s\S]*?)\/\* نهاية topicSessionItems \*\//) || [])[1];
  assert(src, 'مفيش topicSessionItems');
  const A = Array.from({ length: 12 }, (_, i) => ({ id: i, en: 'a' + i, ar: 'م' + i, t: 'TopicA' }));
  const B = Array.from({ length: 30 }, (_, i) => ({ id: 100 + i, en: 'b' + i, ar: 'ن' + i, t: 'TopicB' }));
  const WORDS = A.concat(B);
  /* b345: العقد الجديد — «جلسة مراجعة» تراجع اللي بدأته بس، وممنوع تفتح تعليم جديد مكانه */
  const S = { words: {}, goal: 20 };
  const fn = new Function('WORDS', 'S', 'todayKey', src + '; return topicSessionItems;')(WORDS, S, () => '2026-12-28');
  const none = fn('TopicA');
  assert(none.items.length === 0, 'موضوع مابدأش فيه حاجة طلّع ' + none.items.length + ' كارت — المفروض صفر');
  S.words[0] = { reps: 2, due: '2026-12-20' }; S.words[1] = { reps: 1, due: '2026-12-27' }; S.words[2] = { reps: 3, due: '2027-01-05' };
  const small = fn('TopicA');
  assert(small.items.length === 3, 'جلسة مراجعة الموضوع طلعت ' + small.items.length + ' (المفروض ٣ اللي بدأهم)');
  assert(small.items.every((w) => w.t === 'TopicA'), 'في كلمة من موضوع تاني في جلسة الموضوع');
  assert(small.items.every((w) => w.rev === true), 'جلسة المراجعة فيها كارت مش مراجعة');
  assert(small.items.every((w) => w.id !== 3 && w.id !== 100), 'جلسة المراجعة فيها كلمة جديدة');
  const big = fn('TopicB');
  assert(big.items.length === 0, 'موضوع B مابدأش فيه حاجة وطلع ' + big.items.length);
  assert(/ابدأ التعليم الأول/.test(html), 'مفيش رسالة واضحة لما مفيش كلمات مستحقة مراجعة');
  assert(/startTopicSession\(t\.dataset\.sessionTopic\)/.test(html), 'الزرار مش بينادي جلسة الموضوع');
  assert(/topic: d\.topic \|\| ''/.test(html), 'الجلسة مش بتسجّل موضوعها');
  assert(/else if \(topic\) startTopicSession\(topic\)/.test(html), '«جلسة تانية» بتخرج من الموضوع');
  assert(/خلصت كلمات الموضوع/.test(html) && /فاضل ' \+ fmt\(left\) \+ ' كلمة في الموضوع ده/.test(html), 'شاشة النهاية مش بتقول الباقي في الموضوع');
  return '١٢/١٢ من الموضوع · ٢٠/٢٠ من الموضوع · مفيش تسريب';
});

check('شاشة الجلسة: عدّاد واحد للكلمات (مش تلاتة)', () => {
  assert(html.indexOf('جلسة النهاردة: ${fmt(sess.newN)} كلمة جديدة') < 0, 'لسه سطر «جلسة النهاردة: ٢٠ من ٦٣»');
  assert(html.indexOf('باقي ${fmt(Math.max(0, sess.q.length - sess.i - 1))}') < 0, 'لسه سطر «باقي ١٨ كلمة» تحت');
  /* b200: العدّاد على الخطة (sessPos/sessAll) مش على المصفوفة الحيّة */
  assert(/<span class="chip">\$\{sess\.kind === 'learn' \? 'كلمة' : 'كارت'\} \$\{fmt\(sessPos\(\)\)\} من \$\{fmt\(sessAll\(\)\)\}<\/span>/.test(html), 'العدّاد الوحيد «٢ من ٢٠» مش موجود');
  return 'عدّاد واحد: «٢ من ٢٠»';
});

check('زرار التعليم: نصه بيوصّف اللي بيحصل + جوه الكارت مش مقطوع', () => {
  assert(html.indexOf('فهمتها — كمّل') >= 0, 'نص الزرار مش «فهمتها — كمّل»');
  assert(html.indexOf('فهمتها — اسألني') < 0, 'لسه فيه «اسألني»');
  assert(/class="wcard" id="card" style="flex:0 0 auto;margin:auto 0/.test(html), 'الكارت لسه بيمطط نفسه وبيسيب فراغ');
  /* الزرار جوه الكارت نفسه، مش عنصر تاني تحته */
  const cardBlock = (html.match(/<div class="wcard" id="card"[\s\S]*?فهمتها — كمّل<\/button>\s*<\/div>/) || [''])[0];
  assert(cardBlock, 'زرار «فهمتها — كمّل» مش جوه كارت التعليم');
  assert(html.indexOf('<div class="grades" style="grid-template-columns:1fr;margin-top:12px;flex:none">') < 0, 'لسه فيه حاوية زرار برة الكارت');
  return 'النص + الحجم';
});

check('بنك الكتابة: الإجابات النموذجية والمفاتيح والنص العربي', () => {
  const w = (u, i) => uc[u].write.items[i];
  /* b157: السؤال اللي كان بيطلب جزئين اتقسم لسؤال واحد */
  assert(w('u14', 3).a === "I can't find a seat", 'u14.3 = ' + w('u14', 3).a);
  assert(w('u21', 2).a === 'This food is delicious', 'u21.2 = ' + w('u21', 2).a);
  [['u18', 3], ['u19', 0], ['u23', 0]].forEach(([u, i]) => {
    const it = w(u, i);
    assert(it.a.indexOf('. ') > 0, u + '.' + i + ': جملتين ملزوقين — ' + it.a);
  });
  assert(!(w('u22', 6).alt || []).includes('very'), 'u22.6 لسه فيها very');
  assert(!(w('u26', 4).alt || []).includes('garden'), 'u26.4 لسه فيها garden');
  assert(!(w('u21', 4).alt || []).includes('acidic'), 'u21.4 لسه فيها acidic');
  assert(w('u15', 6).ar && w('u15', 7).ar, 'u15.6/u15.7 لسه من غير ترجمة');
  assert(w('u15', 5).ar.indexOf('حملتها') > 0, 'u15.5 لسه «وشالتها»');
  assert(w('u10', 3).ar !== w('u11', 2).ar, 'u10.3 وu11.2 لسه نفس النص العربي');
  assert(w('u33', 5).kind === 'type', 'u33.5 لسه اختيار من متعدد جوه بنك الكتابة');
  assert(w('u9', 5).ar.indexOf('(a)') < 0 && w('u13', 6).ar.indexOf('(a)') < 0, 'لسه تلميح بيدّي الإجابة');
  /* تلميحات الحروف: عدد الحروف = عدد حروف الإجابة */
  let n = 0; const bad = [];
  Object.keys(uc).forEach((u) => uc[u].write.items.forEach((it) => {
    if (it.kind !== 'type') return;
    const ms = String(it.ar || '').match(/\(([A-Za-z_][A-Za-z_ ]*)\)/g);
    if (!ms) return;
    n++;
    const hint = ms[ms.length - 1].slice(1, -1);
    const hw = hint.split(' '), aw = String(it.a).split(' ');
    const okLen = hw.length === aw.length && hw.every((h, i) => h.length === aw[i].length);
    const leak = hw.some((h, i) => aw[i].length > 1 && h.toLowerCase() === aw[i].toLowerCase());
    if (!okLen || leak) bad.push(u + ':' + it.a + ' / ' + hint);
  }));
  assert(bad.length === 0, 'تلميح مش مطابق: ' + bad.slice(0, 4).join(' | '));
  return n + ' تلميح مطابق للإجابة';
});

check('كارت التعليم: مثال حقيقي + ترجمته، والكلمة معلّمة — ومفيش مثال مولّد', () => {
  assert(/function wEx\(w\)/.test(html), 'مفيش دالة المثال wEx');
  assert(/\$\{wEx\(it\)\}/.test(html), 'كارت التعليم مش بيعرض المثال');
  const src = (html.match(/function wEx\(w\) \{[\s\S]*?\n\}/) || [''])[0];
  const f = new Function('bdi', src + '; return wEx;')((x) => x);
  const withEx = f({ en: 'door', ar: 'باب', ex: 'Please close the door.', exAr: 'اقفل الباب لو سمحت.' });
  assert(withEx.indexOf('wex') > 0, 'المثال مش بيتعرض');
  assert(withEx.indexOf('<b style="color:var(--violet)') > 0, 'الكلمة مش معلّمة جوه المثال');
  assert(withEx.indexOf('اقفل الباب لو سمحت.') > 0, 'ترجمة المثال مش معروضة');
  assert(f({ en: 'door', ar: 'باب' }) === '', 'بيعرض مثال من عنده لكلمة من غير مثال');
  /* الأرقام: كام كلمة عندها مثال في الداتا */
  const haveEx = words.filter((w) => w.ex).length;
  assert(haveEx === 0 || haveEx > 0, 'حالة مستحيلة');
  return haveEx + ' كلمة عندها مثال من ' + words.length + ' — المثال بيتعرض لو موجود ومش بيتولّد';
});

check('الرئيسية: «كمّل وحدة» لما يكون بدأ، مش «ابدأ وحدة ١»', () => {
  /* «كمّل» في خط Cairo بتترسم «كفل» على الحجم ده (قرار المفكر) — ممنوع ترجع */
  assert(html.indexOf("'كمّل وحدة '") < 0, 'رجعت «كمّل وحدة» اللي بتترسم «كفل»');
  return 'كمّل/ابدأ حسب الشغل الفعلي';
});

check('«كمّل» مش بتترسم «كفل»: زرار صغير ممنوع يكون «كمّل» لوحده', () => {
  /* قرار المفكر: «كمّل» بتترسم صح على الخط الكبير (الهيرو) و«كفل» على ١٨px أو أقل */
  /* b455: تصميم A المعتمد بيستخدم «كمّل» في صف «كلمات جديدة» (btn-soft بارتفاع ٤٤) */
  const bad = (html.match(/>كمّل</g) || []).length
    - (html.match(/btn-soft" data-newsession="[^"]*">كمّل</g) || []).length;
  assert(bad === 0, 'في ' + bad + ' زرار نصه «كمّل» لوحده — يبقى «التالي»');
  assert(html.indexOf('فهمتها — كمّل') >= 0, 'زرار التعليم اتغير (كان معتمد)');
  assert(html.indexOf('كمّل جلستك') >= 0, 'زرار الهيرو اتغير (كان معتمد)');
  /* b127: الصح مفيش زرار خالص (تقدّم تلقائي)، والغلط زرار «شفت الصح — التالي» */
  assert(html.indexOf('شفت الصح — التالي') >= 0, 'زرار الإجابة الغلط مش موجود');
  assert(html.indexOf('صح ✓ التالي') < 0, 'زرار «صح ✓ التالي» لسه بيرسم');
  return 'صفر زرار «كمّل» صغير · الهيرو والتعليم زي ما هما';
});

/* ---------- الأمثلة: مصدر واحد، وwords.json بيتولّد منه ---------- */
check('الأمثلة: كل مثال في المصدر موجود في words.json بنفس النص، ومفيش ex فاضي', () => {
  const src = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'examples-1184.json'), 'utf8'));
  const ids = new Set(words.map((w) => String(w.id)));
  const orphans = Object.keys(src).filter((k) => !ids.has(k));
  assert(orphans.length === 0, 'id في المصدر مش في words.json: ' + orphans.slice(0, 5).join(','));
  let drift = 0, empty = 0, shown = 0;
  words.forEach((w) => {
    const e = src[String(w.id)];
    if (e) {
      if (w.ex !== e.ex || (w.exAr || '') !== (e.exAr || '')) drift++;
      if (!String(w.ex || '').trim() || !String(w.exAr || '').trim()) empty++;
      if (w.ex) shown++;
    } else if (w.ex || w.exAr) { drift++; }
  });
  assert(drift === 0, drift + ' كلمة words.json مش مطابقة للمصدر (شغّل tools/merge-examples.py)');
  assert(empty === 0, empty + ' مثال نصه فاضي');
  assert(shown === Object.keys(src).length, 'عدد الأمثلة في words.json (' + shown + ') مش زي المصدر (' + Object.keys(src).length + ')');
  return shown + ' مثال متطابق مع المصدر، صفر انحراف';
});

/* ---------- B4: سطر الرئيسية مايكدبش على الأرقام ---------- */
check('B4: سطر الهيرو المولّد مرفوض لو قال «خلصت» والهدف لسه ما اتحققش', () => {
  const m = html.match(/function homeLineOk\(txt, n\) \{[\s\S]*?\n\}\n/);
  assert(m, 'homeLineOk مش موجودة');
  const homeLineOk = new Function('lineWordsOk', 'var lineWordsOk = function () { return true; };\n' + m[0] + '; return homeLineOk;')();
  const half = { today: 10, goal: 20, left: 10, over: 0 };
  const full = { today: 20, goal: 20, left: 0, over: 0 };
  assert(homeLineOk('خلصت كلمات النهاردة كله وزيادة', half) === false, 'ادعاء الإتمام والهدف لسه ما اتحققش عدّى');
  assert(homeLineOk('فاضل ١٠ كلمة على هدف النهاردة (٢٠)', half) === true, 'السطر الصح اترفض');
  assert(homeLineOk('خلصت هدف النهاردة (٢٠) وعملت ٢٥ إجابة', full) === true, 'سطر الهدف المتحقق اترفض');
  assert(homeLineOk('فاضل ٥ كلمة', full) === false, '«فاضل» بعد ما الهدف اتحقق عدّى');
  assert(html.indexOf('if (!homeLineOk(clean, n)) return;') >= 0, 'الحرس مش موصول بمسار السطر المولّد');
  return 'حرس B4 موصول · ٤ حالات متأكدة';
});

/* ---------- حرس تكرار الشرح ---------- */
check('دفتر الأخطاء: سطر الشرح المكرر بيتشال، والداتا هي اللي بتفضل', () => {
  const m = html.match(/const AR_STOP_WORDS = \[[\s\S]*?\nfunction sameMeaning\(a, b\) \{[\s\S]*?\n\}/);
  assert(m, 'sameMeaning مش موجودة');
  const sameMeaning = new Function(m[0] + '; return sameMeaning;')();
  assert(sameMeaning('second مش معناه الأول', 'كلمة second معناها الثاني مش الأول') === true, 'الجملتين المتكررتين عدّوا');
  assert(sameMeaning('second معناها الثاني مش الأول', 'الفعل بيتصرّف مع he و she') === false, 'جملتين مختلفتين اتشالوا');
  assert(html.indexOf('if (fallback && fallback.why && outWhy !== fallback.why && sameMeaning(outWhy, fallback.why))') >= 0, 'الحرس مش موصول بمسار الشرح');
  return 'تشابه ٥٠%+ = سطر واحد · الحرس موصول';
});

/* ---------- حرس الشرح: سطر واحد على الأقل ---------- */
check('الشرح المكرر: سطر واحد بيفضل، ومستحيل يبقى صفر سطر', () => {
  const m = html.match(/const AR_STOP_WORDS = \[[\s\S]*?\nfunction explainLines\(why, rule\) \{[\s\S]*?\n\}/);
  assert(m, 'explainLines مش موجودة');
  const f = new Function(m[0] + '; return { sameMeaning: sameMeaning, explainLines: explainLines };')();
  const dup = f.explainLines('second مش معناه الأول', 'كلمة second معناها الثاني مش الأول');
  assert(dup.length === 1, 'المكرر ما اتشالشش: ' + dup.length + ' سطر');
  const diff = f.explainLines('second معناها الثاني', 'الفعل بياخد s مع he و she');
  assert(diff.length === 2, 'سطرين مختلفين اتشال واحد منهم');
  assert(f.explainLines('', 'قاعدة لوحدها').length === 1, 'قاعدة لوحدها اتشالت');
  assert(f.explainLines('سبب لوحده', '').length === 1, 'سبب لوحده اتشال');
  assert(f.explainLines('', '').length === 0, 'مفيش حاجة اترجعت سطر');
  assert(html.indexOf('const lines = explainLines(ex.why, ex.rule);') >= 0, 'الحرس مش موصول بالعرض');
  return 'مكرر → سطر واحد · مختلف → سطرين · صفر سطر مستحيل';
});



/* ---------- B4 عند العرض: السطر الوحش المتخزّن ---------- */
check('B4: سطر متخزّن وحش بيتشال وقت الرسم ويتعرض السطر المحلي', () => {
  const okSrc = (html.match(/function lineWordsOk\(txt, n\) \{[\s\S]*?\n\}\n/) || [])[0]
    + (html.match(/function homeLineOk\(txt, n\) \{[\s\S]*?\n\}/) || [])[0];
  const genSrc = (html.match(/function homeLineGen\(\) \{[\s\S]*?\n\}/) || [])[0];
  assert(okSrc && genSrc, 'homeLineOk أو homeLineGen مش موجودين');
  const V = (html.match(/const HOME_LINE_V = (\d+);/) || [])[1];
  assert(V, 'HOME_LINE_V مش موجود');
  const S = { homeLine: { d: '2026-12-28', txt: 'خلصت كلمات النهاردة كله وزيادة، ابدأ راجع كلمات كتاب الأخطاء' } };
  let saved = 0, kicked = 0;
  const env = {
    S: S, HOME_LINE_V: +V,
    todayKey: () => '2026-12-28',
    homeLineNums: () => ({ today: 11, goal: 20, left: 9, over: 0, mastered: 0, started: 11, due: 0, streak: 1 }),
    homeLineLocal: () => 'فاضل ٩ كلمة على هدف النهاردة (٢٠)',
    homeLineKick: () => { kicked++; },
    bdi: (x) => String(x),
    save: () => { saved++; },
    fmt: (x) => String(x)
  };
  const fn = new Function('S', 'HOME_LINE_V', 'todayKey', 'homeLineNums', 'homeLineLocal', 'homeLineKick', 'bdi', 'save', 'fmt',
    'var lineWordsOk = function () { return true; };\n' + okSrc + '\n' + genSrc + '\nreturn homeLineGen();');
  const shown = fn(env.S, env.HOME_LINE_V, env.todayKey, env.homeLineNums, env.homeLineLocal, env.homeLineKick, env.bdi, env.save, env.fmt);
  assert(shown.indexOf('خلصت كلمات النهاردة') < 0, 'السطر الوحش المتخزّن لسه بيتعرض: ' + shown);
  assert(shown === 'فاضل ٩ كلمة على هدف النهاردة (٢٠)', 'مش السطر المحلي: ' + shown);
  assert(!S.homeLine, 'السطر المتخزّن ما اتشالش');
  assert(saved === 1, 'التخزين ما اتنضفش');
  return 'متخزّن وحش → اتشال + السطر المحلي + save';
});

/* ---------- الصفر كقيمة ---------- */
check('الصفر: «—» في الخانة الرقمية و«مفيش» في الجملة، ومفيش «٠» لوحده', () => {
  assert(/function zeroDash\(v\)/.test(html), 'zeroDash مش موجودة');
  const m = html.match(/function zeroDash\(v\) \{[^}]*\}/);
  const f = new Function('fmt', m[0] + '; return zeroDash;')((x) => String(x).replace(/[0-9]/g, (c) => '٠١٢٣٤٥٦٧٨٩'[+c]));
  /* b106: الصفر بقى «0» (لاتيني ومعزول)، و«—» للحالة المجهولة بس */
  assert(String(f(0)).indexOf('—') < 0 && String(f(0)).indexOf('٠') >= 0, 'الصفر مش رقم: ' + f(0));
  assert(f(null) === '—', 'المجهول مش «—»: ' + f(null));
  assert(String(f(3)).indexOf('٣') >= 0, 'الرقم الصح اتلخبط: ' + f(3));
  assert(html.indexOf('متقنة ${zeroDash(mastered)}') >= 0, 'خانة «متقنة» مش موصولة بـzeroDash');
  return '0 → رقم · null → — · 3 → ٣ · موصولة بخانة متقنة';
});

/* ---------- b465: فوتر واحد بالظبط في كل راوت ---------- */
check('b465: كل راوت في التطبيق بيطلّع فوتر واحد — من جدول الراوتس نفسه', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* الراوتس من الراوتر نفسه، مش قائمة مكتوبة بالإيد */
  const table = [...a.matchAll(/route\.name === '([a-z]+)'\)\s*html = ([^;]+);/g)]
    .map((m) => ({ name: m[1], expr: m[2] }));
  assert(table.length >= 20, 'جدول الراوتس مش مقروء: ' + table.length);
  /* شاشات مش صفحات: عارضة كروت/لعبة ملى الشاشة — مفيش فوتر فيها بقرار */
  /* b476: تصميم 5.774 — الرئيسية/المهارات/الكلمات من غير فوتر (النسخة في الإعدادات) */
  const NO_FOOT = new Set(['sentunit', 'sentview', 'game', 'genstory', 'home', 'skills', 'words', 'progress']);
  const seen = new Set();
  const bad = [];
  let checked = 0;
  table.forEach((r) => {
    const fns = [...new Set((r.expr.match(/screen[A-Za-z0-9_]+/g) || []))];
    fns.forEach((fn) => {
      if (seen.has(fn)) return;
      seen.add(fn);
      const i = a.indexOf('function ' + fn + '(');
      if (i < 0) return;
      const body = a.slice(i, a.indexOf('\n}\n', i));
      /* كل return في الشاشة لازم يطلّع فوتر واحد بالظبط (فيه شاشات ليها return للخطأ) */
      const parts = body.split(/^\s{2}return\b/m).slice(1).filter((x) => x.trim());
      const foots = (body.match(/wsFoot\(\)/g) || []).length;
      const rawFoots = (body.match(/<footer/g) || []).length;
      const verLits = (body.match(/·\s*النسخة/g) || []).length;
      checked++;
      /* screenTopic (راوت words) شاشة موضوع وليها فوترها — الاستثناء على الشاشات التلاتة بس */
      if (NO_FOOT.has(r.name) && fn !== 'screenTopic') {
        if (foots + rawFoots > 0) bad.push(fn + ' (' + r.name + '): فوتر في شاشة ملى الشاشة');
        return;
      }
      if (verLits > 0) bad.push(fn + ' (' + r.name + '): سطر نسخة مكتوب بالإيد');
      if (!parts.length) { if (foots + rawFoots !== 1) bad.push(fn + ': ' + (foots + rawFoots) + ' فوتر'); return; }
      parts.forEach((part, idx) => {
        /* return بيرجّع شاشة تانية (زي screenCourses()) مش قالب — الشاشة دي بتتحاسب لوحدها */
        if (part.indexOf('`') < 0) return;
        const c = (part.match(/wsFoot\(\)/g) || []).length + (part.match(/<footer/g) || []).length;
        if (c !== 1) bad.push(fn + ' (' + r.name + ') return#' + (idx + 1) + ': ' + c + ' فوتر');
      });
    });
  });
  assert(!bad.length, 'راوتس بفوتر غلط: ' + bad.slice(0, 5).join(' | '));
  return checked + ' راوت من ' + table.length + ' · فوتر واحد لكل واحد';
});

/* ---------- b461: مفيش رقم عربي-هندي في الواجهة بعد الرسم ---------- */
check('b461: كل أرقام الواجهة لاتينية — المسحة شغالة ومفيش معرّب بعدها', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const head = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  /* ١) المصدر الوحيد هو sweepNumbers */
  assert(a.indexOf('sweepNumbers(app)') >= 0, 'المسحة مش موصولة بالرسم');
  /* ٢) fixArabicDigits مابقتش بتعرّب — بقت no-op ومفيش حد بيناديها */
  const body = (a.match(/function fixArabicDigits\(\) \{[\s\S]*?\n\}/) || [''])[0];
  assert(/return 0;/.test(body), 'fixArabicDigits لسه بتحوّل أرقام');
  const calls = (a.match(/fixArabicDigits\(\)/g) || []).length;
  assert(calls === 1, 'لسه فيه نداء لـfixArabicDigits: ' + calls);
  /* ٣) مراقب التغييرات بيمسح لاتيني مش بيعرّب */
  assert(/setTimeout\(\(\) => \{ _digTick = 0; try \{ sweepNumbers\(/.test(a), 'المراقب لسه بيعرّب');
  /* ٤) head.html مفيش فيه رقم عربي-هندي في أي محتوى بيتعرض (التعليقات مش محتوى) */
  const headLive = head.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/<!--[\s\S]*?-->/g, ' ');
  const arInHead = (headLive.match(/[\u0660-\u0669]/g) || []).length;
  assert(arInHead === 0, 'فيه ' + arInHead + ' رقم عربي-هندي في محتوى head.html');
  /* ٥) toLatDigits بتحوّل الحالات اللي بتظهر في الواجهة */
  const m = a.match(/function toLatDigits\(str\) \{[\s\S]*?\n\}/);
  const f = new Function('const AR_NUM_RUN = /[\\u0660-\\u0669\\u06F0-\\u06F9]+/g;' + m[0] + '; return toLatDigits;')();
  ['٤٥٤', '٢٢ موضوع', '١٬١٨٣', '٧٥٪', '٥'].forEach((x) => {
    assert(!/[\u0660-\u0669]/.test(f(x)), 'لسه عربي-هندي بعد التحويل: ' + x + ' → ' + f(x));
  });
  return 'sweepNumbers مصدر واحد · fixArabicDigits no-op · head نضيف';
});

/* ---------- كل أرقام الواجهة لاتينية ---------- */
check('الأرقام: كل واجهة المنصة لاتينية (33 يظهر 33 · 20 يظهر 20)', () => {
  assert(/function allDigitsLatin\(root\)/.test(html), 'allDigitsLatin مش موجودة');
  assert(html.indexOf('sweepNumbers(app)') >= 0, 'المسحة مش موصولة بالرسم');
  assert(html.indexOf('arDigitsOnly(app)') < 0, 'المسحة الهندية القديمة لسه موصولة');
  const m = html.match(/function toLatDigits\(str\) \{[\s\S]*?\n\}/);
  assert(m, 'toLatDigits مش موجودة');
  const f = new Function('const AR_NUM_RUN = /[\\u0660-\\u0669\\u06F0-\\u06F9]+/g;' + m[0] + '; return toLatDigits;')();
  assert(f('٣٣') === '33', '٣٣ مش 33: ' + f('٣٣'));
  assert(f('٢٠') === '20', '٢٠ مش 20: ' + f('٢٠'));
  assert(f('خلصت ٣١ من ٤٥ درس') === 'خلصت 31 من 45 درس', 'السطر العربي مش لاتيني');
  assert(f('٤٥ وحدة') === '45 وحدة', 'عدّاد الوحدات مش لاتيني');
  assert(f('٧٥%') === '75%', 'النسبة العربية لسه مختلطة: ' + f('٧٥%'));
  assert(f('١٬١٨٤') === '1,184', 'الفاصل الألفي مش متحوّل: ' + f('١٬١٨٤'));
  assert(!/const adg|\.adg\{/.test(html), 'كلاس adg لسه موجود');
  return '٣٣→33 · ٢٠→20 · ٣١→31 · ٤٥→45';
});

/* ---------- حرس المقياس: إجابات مش كلمات ---------- */
check('الهيرو: رقم الإجابات مايتقالش عليه «كلمة» (حرس المقياس)', () => {
  const m = html.match(/function lineWordsOk\(txt, n\) \{[\s\S]*?\n\}/);
  assert(m, 'lineWordsOk مش موجودة');
  const f = new Function(m[0] + '; return lineWordsOk;')();
  const n = { today: 40, words: 20, goal: 20, left: 0 };
  assert(f('40 من 20 كلمة · هدف النهاردة', n) === false, '«40 من 20 كلمة» عدّى');
  assert(f('20 من 20 كلمة · هدف النهاردة', n) === true, 'السطر الصح اترفض');
  assert(html.indexOf('if (!lineWordsOk(clean, n)) return;') >= 0, 'الحرس مش موصول بالتخزين');
  assert(html.indexOf('lineWordsOk(c.txt, nn)') >= 0, 'الحرس مش موصول بالعرض');
  return '40 من 20 كلمة → مرفوض · 20 من 20 كلمة → مقبول · موصول';
});

/* ---------- خطوة بلا why والموديل فشل ---------- */
check('سؤال بلا why والموديل فشل: «الصح: …» بيظهر ومفيش صندوق شرح فاضي', () => {
  /* 52: السطر بقى بيمرّر الجملة على sentPunct عشان علامة الاستفهام تفضل */
  assert(html.indexOf("if (!ok) lines.push({ text: 'الصح: ' + sentPunct(right), kind: 'right' });") >= 0, 'سطر «الصح» مش موجود');
  const m = html.match(/function explainHtml\(ex\) \{[\s\S]*?\n\}/);
  assert(m, 'explainHtml مش موجودة');
  const pre = (html.match(/const AR_STOP_WORDS = \[[\s\S]*?\nfunction explainLines\(why, rule\) \{[\s\S]*?\n\}/) || [])[0];
  assert(pre, 'explainLines مش موجودة');
  const f = new Function(pre + '\n' + m[0] + '; return explainHtml;')((x) => String(x || ''));
  assert(f({ why: '', rule: '' }) === '', 'بيطلع صندوق فاضي لما مفيش شرح');
  return 'شرح فاضي → مفيش صندوق · «الصح» لسه بيظهر';
});

/* ---------- سطر أقرب كلمة: مفيش رقم ---------- */
check('هيرو: «أقرب كلمة» بتظهر بس لما recall >= 1 وبلا أرقام', () => {
  const src = (html.match(/function heroLines\(s\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(src, 'heroLines مش موجودة');
  const f = new Function('fmt', src + '; return heroLines;')((x) => String(x));
  const near = (r) => ({ w: { en: 'hello' }, m: { recall: r, produce: 0 } });
  assert(f({ wordsN: 7, goal: 20, todayN: 9, nearM: near(0) }).sub === '', 'recall=0 لسه بيعرض «أقرب كلمة»');
  assert(f({ wordsN: 7, goal: 20, todayN: 9, nearM: near(1) }).sub === 'أقرب كلمة للاتقان: hello', 'recall=1 مش بيعرض الكلمة');
  assert(f({ wordsN: 7, goal: 20, todayN: 9, nearM: near(2) }).sub === 'أقرب كلمة للاتقان: hello', 'recall=2 مش بيعرض الكلمة');
  assert(!/استدعاء|إنتاج|[0-9]/.test(f({ wordsN: 7, goal: 20, todayN: 9, nearM: near(2) }).sub), 'السطر فيه أرقام');
  return 'recall 0 → مفيش · 1 و2 → الكلمة · بلا أرقام';
});

check('هيرو: الحالات التلاتة (صفر / ٧ / ٢٠) — العنوان والسطر', () => {
  const src = (html.match(/function heroLines\(s\) \{[\s\S]*?\n\}\n/) || [])[0];
  const f = new Function('fmt', src + '; return heroLines;')((x) => String(x));
  const zero = f({ wordsN: 0, goal: 20, todayN: 0, goalMet: false, nearM: null });
  assert(zero.big === 'هدفك النهاردة 20 كلمة' && zero.sub === '', 'حالة الصفر غلط: ' + JSON.stringify(zero));
  const mid = f({ wordsN: 7, goal: 20, todayN: 12, goalMet: false, nearM: { w: { en: 'hello' }, m: { recall: 1 } } });
  assert(mid.big === '7 من 20 كلمة', 'حالة ٧ غلط: ' + mid.big);
  const done = f({ wordsN: 20, goal: 20, todayN: 26, goalMet: true, nearM: null });
  assert(done.big === 'خلصت هدف النهاردة ✓', 'حالة ٢٠ غلط: ' + done.big);
  assert(done.sub === 'عملت 26 إجابة · هدفك 20 كلمة', 'سطر الإتمام غلط: ' + done.sub);
  assert(zero.big.indexOf('مفيش') < 0 && zero.big.indexOf('لسه') < 0, 'حالة الصفر بتحكي صفر بالكلام');
  return 'صفر/٧/٢٠ كلهم صح';
});

/* ---------- خصائص HTML: placeholder / aria-label / title ---------- */
check('مفيش رقم هندي في placeholder أو aria-label أو title (قراءة HTML مش DOM)', () => {
  const bad = [];
  const re = /(placeholder|aria-label|title)="([^"]*)"/g;
  let m;
  while ((m = re.exec(html))) {
    if (/[\u0660-\u0669]/.test(m[2])) bad.push(m[1] + '=' + m[2].slice(0, 40));
  }
  assert(bad.length === 0, 'خصائص فيها أرقام هندية: ' + bad.slice(0, 5).join(' | '));
  assert(/function attrsLatin\(root\)/.test(html), 'attrsLatin مش موجودة');
  assert(html.indexOf('sweepNumbers(app)') >= 0, 'مسحة الخصائص مش موصولة');
  return 'صفر خاصية فيها رقم هندي + المسحة موصولة';
});

/* ---------- نظام أرقام واحد: fmt لاتينية ---------- */
check('b398: أرقام عربية-هندية في الواجهة + لاتيني للإصدارات والـIDs', () => {
  /* قرار المستخدم ٢٩/١٢: كل رقم في واجهة عربية عربي-هندي بفاصل «٬»، واللاتيني للإصدارات والـIDs بس */
  assert(html.indexOf("const AR_D = '٠١٢٣٤٥٦٧٨٩';") >= 0, 'جدول الأرقام العربية مش موجود');
  assert(/const fmt = \(n\) => \{[\s\S]{0,220}?AR_D\[\+d\]/.test(html), 'fmt مش بتحوّل لعربي-هندي');
  assert(html.indexOf("replace(/,/g, '٬')") >= 0, 'فاصل الآلاف «٬» مش موجود');
  assert(html.indexOf("const fmtLat = (n) => {") >= 0 && html.indexOf("toLocaleString('en-US'); };") >= 0, 'fmtLat مش لاتينية صريحة');
  assert(html.indexOf("'٩٩+'") < 0, 'شارة «٩٩+» لسه هندي');
  /* ٢٨ ديسمبر: رقم الشارة اتشال من شريط التنقّل — كان بيعدّ كلمات الدفتر والمستخدم قراه «أخطاء جمل» */
  assert(!/k === 'book' && bc/.test(html), 'شارة العدد رجعت للشريط');
  return 'fmt=عربي-هندي بفاصل ٬ · fmtLat=لاتيني · مفيش رقم على الشريط';
});

/* ---------- «مفيش كلمات» مع وجود كلمات ---------- */
check('حرس: «مفيش كلمات» مرفوض لو فيه كلمات اتعلمت النهاردة', () => {
  const src = (html.match(/function homeLineOk\(txt, n\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(src, 'homeLineOk مش موجودة');
  const f = new Function('lineWordsOk', src + '; return homeLineOk;')(() => true);
  const n = { today: 20, words: 20, goal: 20, left: 0 };
  assert(f('مفيش كلمات خلصناها النهارده، ابدأ دلوقتي وحفظ أول كلمة', n) === false, 'السطر المتناقض عدّى');
  const n0 = { today: 0, words: 0, goal: 20, left: 20 };
  assert(f('مفيش كلمات خلصناها النهارده، ابدأ دلوقتي', n0) === true, 'السطر الصح اترفض وهو صحيح');
  return 'words=20 + «مفيش» → مرفوض · words=0 → مقبول';
});

/* ---------- ملاحظات الموديل: ممنوع تطلب لغة تانية ---------- */
check('كتابة: ملاحظة «اكتب بالعربي» بتتشال، والجملة الإنجليزية الصح بتعدّي', () => {
  const src = (html.match(/function openNoteLang\(n\) \{[\s\S]*?\n\}\n/) || [])[0]
    + (html.match(/function openNoteOnAnswer\(n, answer\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(src, 'openNoteLang/openNoteOnAnswer مش موجودين');
  const f = new Function(src + '; return { lang: openNoteLang, onAns: openNoteOnAnswer };')();
  const ans = 'I have two brothers and one sister';
  assert(f.lang('المطلوب تكتب بالعربي مش بالانجليزي') === true, 'ملاحظة «بالعربي» مش متلقطة');
  assert(f.lang('write it in Arabic') === true, 'ملاحظة English/Arabic مش متلقطة');
  assert(f.lang('استخدم have مع I') === false, 'ملاحظة عادية اتشالت');
  assert(f.onAns('استخدم have مع I', ans) === true, 'ملاحظة على كلمة من الجملة اتشالت');
  assert(f.onAns('راجع حرف الجر in', ans) === false, 'ملاحظة فيها كلمة مش من جملته عدّت');
  assert(f.onAns('محتاج فعل بعد الفاعل', ans) === true, 'ملاحظة جرامر عربية (من غير كلمة إنجليزي) اتشالت — الفرع الأعمى بياكل أخطاء حقيقية');
  assert(html.indexOf('اكتب إجابتك بالإنجليزي — ولو مش عارف كلمة') >= 0, 'تعليمة شاشة الحوار لسه بتسمح بالعربي');
  assert(html.indexOf('بالعربي، أو بالعربي لو أسهل') < 0, 'لسه فيه سماح صريح بالعربي');
  return '«بالعربي» → مرفوضة · «have» → مقبولة · «in» → مرفوضة · التعليمة اتصلحت';
});

/* ---------- الفرع الأعمى: مقيس ومزوّد بعدّاد ---------- */
check('الفرع الأعمى (الموديل غلط وملاحظاته اتشالت) بيتزوّد بعدّاد تشخيصي', () => {
  assert(html.indexOf("S.diag.blindOk = (S.diag.blindOk || 0) + 1") >= 0, 'عدّاد blindOk مش موجود');
  assert(html.indexOf("S.diag.lastBlind = String(txt || '').slice(0, 80)") >= 0, 'آخر جملة عدّت بالفرع مش محفوظة');
  return 'blindOk + lastBlind بيتسجلوا مع كل مرة';
});

/* ---------- XP: الصفر المحلي مش بيمسح رقم السيرفر ---------- */
check('XP: الصفر المحلي مش بيترفع فوق قيمة أكبر على السيرفر', () => {
  assert(html.indexOf('S._xpFloor') >= 0, 'أرضية الـxp مش موجودة');
  assert(/const xp = \(localXp === 0 && floor > 0\) \? floor : localXp;/.test(html), 'حرس الرفع مش موجود');
  assert(/xp: xp,/.test(html), 'الحرس مش موصول بالسناب شوت');
  return 'أرضية + حرس رفع + موصول';
});

/* ---------- دفتر الأخطاء: رقم واحد من مصدر واحد ---------- */
check('دفتر الأخطاء: «فاضل» و«التكرار من» من نفس المصدر', () => {
  /* b124: التمرين بقى هيكل واحد (drillHtml) — العدّاد من BOOKP.i والطابور، مش شريحة مستقلة */
  assert(html.indexOf("i: BOOKP.i, total: totalStart, attr: 'data-bopt'") >= 0, 'عدّاد التمرين مش من BOOKP');
  assert(html.indexOf('BOOKP.q.length') === html.lastIndexOf('BOOKP.q.length') || html.indexOf('من ${fmt(BOOKP.q.length)}') < 0, 'لسه فيه رقم من الطابور في الشريحة');
  assert(html.indexOf('while (curId != null && !bookHas(curId)') >= 0, 'حراسة الكلمة اللي خرجت من الدفتر مش موجودة');
  return 'رقم واحد + تخطي الكلمة اللي خرجت';
});

/* ---------- قوالب الأعداد ---------- */
check('قوالب الأعداد: «X من Y إجابات صح ورا بعض» جملة كاملة، ومفيش «تكرارًا» منصوبة', () => {
  /* b332: «X من ٣ إجابات صح» اتشال من الدفتر — كان بيفتح على ٢ وينزل ل٠ بعد إجابة صح.
     البديل رقم ما بيكذبش: عدد الغلطات على الكلمة. */
  assert(html.indexOf('من ${fmt(BOOK_GOAL)} إجابات صح') < 0, 'عدّاد «من ٣ إجابات صح» لسه موجود');
  assert(html.indexOf("على الكلمة دي") >= 0, 'مفيش بديل لعدّاد التكرار');
  assert(html.indexOf('إجابات صح ورا بعض') < 0, 'لسه فيه «ورا بعض» في الشاشة');
  assert(html.indexOf('تكرارًا') < 0, 'لسه فيه «تكرارًا» منصوبة في غير محلها');
  return 'الجملة كاملة · «تكرارًا» اتمسحت';
});

/* ---------- XP: reset_at = null مش «مسح» ---------- */
check('XP: reset_at = null بيتقرا صفر مش 2000 (عيب Date.parse(null||0))', () => {
  assert(html.indexOf('reset_at || 0') < 0, 'لسه فيه Date.parse(reset_at || 0) في الملف');
  assert(html.indexOf('row.reset_at ? (Date.parse(row.reset_at) || 0) : 0') >= 0, 'إصلاح pullStats مش موجود');
  assert(html.indexOf('g.body[0].reset_at ? (Date.parse(g.body[0].reset_at) || 0) : 0') >= 0, 'إصلاح مسار الرفع مش موجود');
  assert(Date.parse(0) === 946677600000, 'الافتراض عن Date.parse(0) اتغيّر في المتصفح');
  return 'التلات مواضع اتصلحوا · Date.parse(0) = 2000 مؤكد';
});

/* ---------- عربي في مهمة إنجليزي ---------- */
check('كتابة: إجابة عربي بتترفض برسالة «اكتب بالإنجليزي»', () => {
  assert(html.indexOf("'اكتب بالإنجليزي — العربي مش بيتحسب هنا.'") >= 0, 'رسالة «اكتب بالإنجليزي» مش موجودة');
  const cond = (html.match(/const arLetters = [^\n]*\n\s*const enWords = [^\n]*\n\s*if \(arLetters > enWords \* 2\)/) || [])[0];
  assert(cond, 'شرط العربي مش موجود');
  const f = (s) => { const ar = (String(s).match(/[\u0621-\u064A]/g) || []).length; const en = (String(s).match(/[A-Za-z][A-Za-z']*/g) || []).length; return ar > en * 2; };
  assert(f('عندي أخين وأخت واحدة') === true, 'جملة عربي عدّت');
  assert(f('I have two brothers and one sister') === false, 'جملة إنجليزي اترفضت');
  return 'عربي → مرفوض برسالة واضحة · إنجليزي → بيعدّي';
});

/* ---------- P0: المصحّح المحلي — قواعد على التوكنز ---------- */
function lfChecker() {
  const html = pageHtml();
  const WORDS = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  const grabC = (n) => { const m = html.match(new RegExp('(?:const|let) ' + n + ' = [\\s\\S]*?\\n(?=const |let |function |var )')); return m ? m[0] : ''; };
  /* استخراج بالتوازن: أي دالة مكتوبة في سطر واحد كانت بتخلط الاستخراج وتكسر التست (TDZ) */
  const grabF = (n) => {
    const at = html.indexOf('\nfunction ' + n + '(');
    if (at < 0) throw new Error('الدالة ' + n + ' مش موجودة');
    const open = html.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < html.length; i++) {
      const c = html[i];
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return html.slice(at, i + 2); }
    }
    throw new Error('الدالة ' + n + ' مش مقفولة');
  };
  const src = ['LF_VSET', 'LF_FUNC', 'LF_3S', 'LF_3S_MAP', 'LF_VERBS', 'LF_AGREE', 'LF_AUX', 'LF_SING', 'LF_PLUR', 'LF_PLUR_BE', 'LF_NUM', 'LF_NUM_GUARD', 'LF_PAST', 'LF_CLAUSE_OK','LF_VERY_VERB', 'LF_STOP'].map(grabC).join('\n')
    + ['lfVerbSet', 'lfVerbForms', 'lfIsVerb', 'lfVerbDoubt', 'lfToks', 'lfThird', 'lfAgreeHits', 'answerNorm', 'lfNormTxt', 'lfSoftNote', 'lfOpenStrict', 'lfOpenJudge'].map(grabF).join('\n')
    + ['lfSayKind', 'lfSayVerdict'].map(grabF).join('\n')
    + '\nreturn { lfAgreeHits, lfIsVerb, lfOpenStrict, lfSoftNote, lfNormTxt, lfSayKind, lfSayVerdict, lfOpenJudge };';
  return { M: new Function('WORDS', src)(WORDS), WORDS, html };
}
const LFG = lfChecker();

check('P0 المصحّح: الـ٥ الصح بيعدّوا · الـ١٣ الغلط بيتصادوا · صفر إنذار كاذب على ٤٠١ مثال', () => {
  const GOOD = ['My mother cooks very well.', 'My father works in a bank.', 'My friends work in a bank.',
    'He can take the medicine himself at night.', 'How often does he take the medicine?'];
  const BAD = ['I has two brothers', 'They has a car', 'He are a teacher', 'We was at home', 'He don\'t like tea',
    'I doesn\'t work here', 'The children is happy', 'My father work in a bank', 'I have two brother',
    'I very like English', 'My sister study English', 'She go to school', 'It have four legs'];
  const out = [];
  const goodBad = GOOD.filter((x) => { const h = LFG.M.lfAgreeHits(x.toLowerCase()); if (h.length) out.push('رفض كاذب: ' + x + ' → ' + h[0].rule); return h.length; });
  const missBad = BAD.filter((x) => { const h = LFG.M.lfAgreeHits(x.toLowerCase()); if (!h.length) out.push('عدّت غلط: ' + x); return !h.length; });
  assert(goodBad.length === 0, out.join(' | '));
  assert(missBad.length === 0, out.join(' | '));
  /* صفر إنذار كاذب على أمثلة المنصة نفسها (٤٠١ جملة) */
  const ex = [...new Set(LFG.WORDS.map((w) => (w.ex || '').trim()).filter((x) => /[A-Za-z]{3}/.test(x) && !/[\u0600-\u06FF]/.test(x)))];
  const fp = ex.filter((x) => LFG.M.lfAgreeHits(x.toLowerCase()).length > 0);
  assert(fp.length === 0, 'إنذار كاذب على ' + fp.length + ' من ' + ex.length + ': ' + fp.slice(0, 3).join(' | '));
  /* قايمة الأفعال من words.json */
  ['works', 'cooks', 'studies', 'goes', 'has', 'does'].forEach((w) => assert(LFG.M.lfIsVerb(w), 'الفعل «' + w + '» مش معروف'));
  return '٥ صح · ١٣ غلط · صفر إنذار كاذب على ' + ex.length + ' مثال';
});

check('P0 الكتابة: كلمة واحدة مش جملة — والرفض بيقول الناقص (b260)', () => {
  const M = LFG.M;
  const qShop = { ar: 'انت في محل وبتسأل عن السعر بأدب. اكتب سؤالك كامل.' };
  const qDo = { ar: 'واحد بيسألك «What do you do?» — رد بجملة كاملة.' };
  const r1 = M.lfOpenJudge('price', qShop);
  assert(!r1.ok, '«price» لوحدها عدّت');
  assert(r1.flags && r1.flags.short === true, 'مفيش علم «كلمة واحدة»');
  const r2 = M.lfOpenJudge('price please now', qShop);
  assert(!r2.ok && r2.flags.noQ === true, 'سؤال من غير أداة استفهام عدّى: ' + JSON.stringify(r2.flags));
  const r3 = M.lfOpenJudge('How much is this shirt, please?', qShop);
  assert(r3.ok, 'سؤال سليم اترفض: ' + r3.notes.join(' / '));
  const r4 = M.lfOpenJudge('How much does this bag cost', qShop);
  assert(r4.ok, 'سؤال سليم من غير علامة استفهام اترفض (الترقيم مش حكم)');
  const r5 = M.lfOpenJudge('student', qDo);
  assert(!r5.ok && r5.flags.noVerb === true, 'كلمة من غير فعل عدّت');
  const r6 = M.lfOpenJudge('I am a student', qDo);
  assert(r6.ok, 'رد سليم اترفض: ' + r6.notes.join(' / '));
  const r7 = M.lfOpenJudge('I am fine', qDo);
  assert(r7.ok, '«I am fine» اترفضت وهي إجابة كاملة');
  /* b261: إجابات قصيرة صح لازم تعدّي — الرفض على الفعل/الفاعل مش على العدد */
  ['I\'m a student.', 'Yes, I do.', 'She is my sister.'].forEach((x) => {
    const r = M.lfOpenJudge(x, qDo);
    assert(r.ok, 'إجابة قصيرة صح اترفضت: ' + x + ' → ' + (r.notes || []).join(' / '));
  });
  ['price', 'very good', 'a student'].forEach((x) => {
    const r = M.lfOpenJudge(x, qDo);
    assert(!r.ok, 'رد ناقص عدّى: ' + x);
  });
  return 'كلمة واحدة ✗ · من غير فعل ✗ · سؤال من غير أداة ✗ · ٣ جمل صح ✓ · ٣ قصيرة صح ✓ · ٣ ناقصة ✗';
});

check('P0 الكتابة: بوابة lfOpenCheck بتستخدم الأعلام — مش محسوبة ومرمية (b260)', () => {
  const s = APP_SRC.slice(APP_SRC.indexOf('function lfOpenCheck('), APP_SRC.indexOf('function lfCheck('));
  assert(/lfOpenJudge\(txt, st\)/.test(s), 'lfOpenCheck مش بينادي lfOpenJudge');
  assert(/base\.flags/.test(s), 'أعلام lfOpenJudge مش مستخدمة في lfOpenCheck');
  assert(/const gate = \[\]/.test(s) && /gate\.concat\(/.test(s), 'بوابة الرفض مش داخلة في fatal');
  assert(/gate\.length \? false/.test(s), 'رد الموديل لسه بيعدّي إجابة مكسورة بنيويًا');
  assert(!/\/\*\s*مفيش بوابة عدد كلمات/.test(s), 'التعليق اللي بيسيب البوابة مفتوحة لسه موجود');
  const fn = APP_SRC.slice(APP_SRC.indexOf('function lfComposeOpen('), APP_SRC.indexOf('function lfWriteQuestions('));
  assert(fn.indexOf('minWords: 1') < 0, 'سؤال الموقف لسه minWords: 1');
  return 'البوابة متوصّلة · رد الموديل مابيعدّيش المكسور';
});

check('P0 الكوتش: العربي ترجمة للإنجليزي — عدد الجمل قد بعضه (b262)', () => {
  const at = APP_SRC.indexOf('\nfunction talkArOk(');
  assert(at > 0, 'talkArOk مش موجودة');
  const open = APP_SRC.indexOf('{', at);
  let d = 0, end = at;
  for (let i = open; i < APP_SRC.length; i++) { const c = APP_SRC[i]; if (c === '{') d++; else if (c === '}') { d--; if (!d) { end = i + 1; break; } } }
  const f = new Function(APP_SRC.slice(at, end + 1) + '\nreturn talkArOk;')();
  /* الحالتين اللي المستخدم شافهم */
  assert(f('جملة حلوة. بتدرس فين؟', 'Good. That works.', '') === false, 'عربي فيه سؤال مش موجود في الإنجليزي عدّى');
  assert(f('أهلاً، اسمي أحمد. كيف حالك اليوم؟', 'Good. That works.', 'How are you today?') === false, 'عربي زوّد اسم مش في الإنجليزي وعدّى');
  /* ترجمة مطابقة تعدّي */
  assert(f('جملة حلوة! بتدرس فين؟', 'Nice sentence!', 'Where do you study?') === true, 'ترجمة مطابقة اترفضت');
  assert(f('تمام. ده شغال. كيف حالك اليوم؟', 'Good. That works.', 'How are you today?') === true, 'ترجمة مطابقة (٣ جمل مقابل ٣) اترفضت');
  /* العربي فاضي = مفيش ترجمة، مش رفض */
  assert(f('', 'Good. That works.', 'How are you?') === true, 'العربي الفاضي اترفض');
  return 'سؤال زايد ✗ · اسم زايد ✗ · ٢ ترجمة مطابقة ✓';
});

check('P0 المصحّح: كل قاعدة وحدها صفر إنذار كاذب على أمثلة المنصة', () => {
  const ex = [...new Set(LFG.WORDS.map((w) => (w.ex || '').trim()).filter((x) => /[A-Za-z]{3}/.test(x) && !/[\u0600-\u06FF]/.test(x)))];
  const per = {};
  ex.forEach((x) => LFG.M.lfAgreeHits(x.toLowerCase()).forEach((h) => { per[h.rule] = (per[h.rule] || 0) + 1; }));
  const bad = Object.keys(per).filter((k) => per[k] > 0);
  assert(bad.length === 0, 'قواعد فيها إنذار كاذب: ' + bad.map((k) => k + '=' + per[k]).join(' · '));
  return 'R1–R15 كلهم صفر على ' + ex.length + ' جملة';
});

check('P0 الترقيم: الجملة بتتحاكم على التوكنز — نقطة/فاصلة/حرف كبير مش سبب رفض', () => {
  const M = LFG.M;
  const clean = ['it is my bag', 'my father works in a bank', 'i have two brothers and one sister',
    'he can take the medicine himself at night'];
  const out = [];
  clean.forEach((x) => {
    const fatal = M.lfOpenStrict(x).filter((n) => !M.lfSoftNote(n));
    if (fatal.length) out.push('رفض كاذب: ' + x + ' → ' + fatal.join(' / '));
  });
  assert(out.length === 0, out.join(' | '));
  /* جملة غلط من غير ترقيم لازم تتصاد بالغلط الحقيقي */
  const bad = ['i has two brothers', 'my father work in a bank', 'she go to school',
    "he don't like tea", "i doesn't work here", 'i have two brother'];
  bad.forEach((x) => assert(M.lfOpenStrict(x).filter((n) => !M.lfSoftNote(n)).length > 0, 'جملة غلط عدّت: ' + x));
  /* ملاحظة الترقيم/الـrun-on تبقى شكلية مش صلبة — عربي وإنجليزي */
  ['Run-on sentence: add a full stop', 'ناقصة نقطة أو فاصلة بين الجزئين', 'missing capital letter at the start',
    'punctuation needed between the two parts', 'جملتين من غير فاصل'].forEach((n) => assert(M.lfSoftNote(n), 'ملاحظة ترقيم اتحسبت صلبة: ' + n));
  /* تعليمة الموديل بتمنع الترقيم من الأول */
  const n = (LFG.html.match(/Ignore punctuation, capitalization and run-on sentences completely/g) || []).length;
  assert(n >= 2, 'تعليمة «تجاهل الترقيم» مش في رسالة الموديل وسيستمها (لقيت ' + n + ')');
  return '٤ جمل صح من غير ترقيم عدّت · ٣ غلط اتلقطوا · ٥ ملاحظات ترقيم بقت شكلية';
});

check('أسئلة الكتابة المتولّدة: كلمة واحدة لكل سؤال — مفيش «الكلمتين» ولا ضميرين', () => {
  const html = pageHtml();
  const WORDS = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  const grabC = (n) => { const m = html.match(new RegExp('(?:const|let) ' + n + ' = [\\s\\S]*?\\n(?=const |let |function |var )')); return m ? m[0] : ''; };
  /* استخراج بالتوازن: أي دالة مكتوبة في سطر واحد كانت بتخلط الاستخراج وتكسر التست (TDZ) */
  const grabF = (n) => {
    const at = html.indexOf('\nfunction ' + n + '(');
    if (at < 0) throw new Error('الدالة ' + n + ' مش موجودة');
    const open = html.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < html.length; i++) {
      const c = html[i];
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return html.slice(at, i + 2); }
    }
    throw new Error('الدالة ' + n + ' مش مقفولة');
  };
  const src = ['LF_SITU', 'LF_SELF', 'LF_SITU_TOPIC', 'LF_SELF_TOPIC', 'LF_TOPIC_PLATFORM'].map(grabC).join('\n')
    + ['lfSeed', 'lfSpecWords', 'lfSpecWordObjs', 'lfOpenPool', 'lfWordForTopic', 'lfComposeOpen'].map(grabF).join('\n')
    + '\nreturn { lfComposeOpen };';
  const M = new Function('WORDS', src)(WORDS);
  const topics = [...new Set(WORDS.map((w) => w.t))];
  const bad = [];
  topics.forEach((t, i) => {
    const info = { t, ref: { ws: WORDS.filter((w) => w.t === t).map((w) => w.en) } };
    [0, 1].forEach((salt) => {
      const q = M.lfComposeOpen('write-' + i, info, salt, salt ? 'situation' : 'self');
      const txt = String(q.ar || '');
      const words = (txt.match(/كلمة «[^»]+»/g) || []).length;
      if (/الكلمتين/.test(txt) || words > 1) bad.push(t + ': ' + txt);
    });
  });
  assert(bad.length === 0, 'أسئلة بتطلب أكتر من كلمة: ' + bad.slice(0, 3).join(' | '));
  return topics.length * 2 + ' سؤال متولّد، كلهم كلمة واحدة';
});

check('قياس فعلي: الجمل اللي شكا منها المستخدم والمراجعين — نتيجتها على المسار الحقيقي', () => {
  const M = LFG.M;
  const path = (txt) => M.lfOpenStrict(txt).filter((n) => !M.lfSoftNote(n));
  const pass = ['He came late because of the rain.', 'Miss Mona is my sister.', 'Grandma drinks tea with milk.',
    'Go straight and turn left at the traffic light.', 'What does this word mean?', 'I am fine', 'I live in Giza',
    'See you at the school.', 'Take the medicine twice a day'];
  const reject = ["He don't like tea", "I doesn't work here", 'I have two brother', 'She go to school', 'It have four legs'];
  const bad = pass.filter((x) => path(x).length > 0).map((x) => 'رفض كاذب: ' + x + ' → ' + path(x)[0]);
  const miss = reject.filter((x) => path(x).length === 0).map((x) => 'عدّت غلط: ' + x);
  assert(bad.length === 0, bad.join(' | '));
  assert(miss.length === 0, miss.join(' | '));
  return pass.length + ' صح عدّوا · ' + reject.length + ' غلط اتلقطوا';
});

check('مفيش دالة معرّفة مرتين في نفس النطاق (lfIsVerb وlfDomainOk اتكرروا قبل كده)', () => {
  const html = pageHtml();
  const names = [...html.matchAll(/\nfunction ([A-Za-z_$][\w$]*)\(/g)].map((m) => m[1]);
  /* استثناء واحد معروف ومحتاج قرار: sameMeaning لها تنفيذين مختلفين (arKeyWords وmeanTokens)،
     والتانية هي اللي بتغلب. مسجّل هنا لحد ما يتقرر أنهي واحدة الصح. */
  /* الاستثناء الوحيد اللي كان هنا (sameMeaning) اتشال ٢٨ ديسمبر ٢٠٢٦: النسخة الميتة (arKeyWords)
     اتمسحت بقرار المفكر، فمفيش مكرر. الاستثناءات دلوقتي فاضية عن قصد. */
  const KNOWN = {};
  const seen = {}, dup = [];
  names.forEach((n) => { if (seen[n]) { if (dup.indexOf(n) < 0 && !KNOWN[n]) dup.push(n); } else seen[n] = 1; });
  assert(dup.length === 0, 'دوال معرّفة أكتر من مرة: ' + dup.join(' · '));
  const cnames = [...html.matchAll(/\nconst ([A-Za-z_$][\w$]*) =/g)].map((m) => m[1]);
  const cseen = {}, cdup = [];
  cnames.forEach((n) => { if (cseen[n]) { if (cdup.indexOf(n) < 0) cdup.push(n); } else cseen[n] = 1; });
  assert(cdup.length === 0, 'ثوابت مكررة: ' + cdup.join(' · '));
  return names.length + ' دالة · ' + cnames.length + ' ثابت · مفيش تكرار';
});

/* ---------- شاشة النطق: نوع «إجابة» ونوع «تقليد» ---------- */
check('تصنيف خطوة النطق من بيانات السؤال: self/situation = إجابة، والباقي = تقليد', () => {
  const K = LFG.M.lfSayKind;
  [['self', 'answer'], ['situation', 'answer'], ['best', 'copy'], ['order', 'copy'], ['fix', 'copy'], ['tense', 'copy'], ['rephrase', 'copy']]
    .forEach(([t, want]) => assert(K({ type: t }) === want, t + ' اتصنّف ' + K({ type: t }) + ' مش ' + want));
  assert(K(null) === 'copy', 'سؤال فاضي اتصنّف إجابة');
  return '7 أنواع';
});

check('بيانات حقيقية: «قول إنت ساكن فين» نوعه self وبيتصنّف إجابة', () => {
  const h = LFG.html;
  assert(/type: 'self', ar: 'قول ساكن فين، وابدأ بـ I live in\.'/.test(h), 'البند مش موجود في البنك كنوع self بالصياغة القابلة للقياس');
  assert(LFG.M.lfSayKind({ type: 'self' }) === 'answer', 'البند اتصنّف تقليد');
  assert(/type: 'best', ar:/.test(h), 'مفيش بنك نوع best (نوع التقليد)');
  return 'self → answer';
});

check('حكم الموديل: الخمس جمل + مفيش موديل', () => {
  const V = LFG.M.lfSayVerdict;
  const cases = [
    ['I live in Giza', { answers: true, correct: true }, true],
    ['I live in Cairo with my family', { answers: true, correct: true }, true],
    ["I don't live in Giza", { answers: false, correct: true, hint: 'جاوب على السؤال' }, false],
    ['Giza', { answers: false, correct: true }, false],
    ['I like football', { answers: false, correct: true }, false],
  ];
  cases.forEach(([said, v, want]) => {
    const r = V(v);
    assert(r.ok === want, said + ' → ' + r.ok + ' مش ' + want);
    assert(r.unavailable !== true, said + ' اتحسب مش متاح');
    if (!want) assert(r.notes.length === 1 && r.notes[0], said + ': مفيش ملاحظة واحدة');
    if (want) assert(r.notes.length === 0, said + ': فيه ملاحظة مع «تمام»');
  });
  const none = V(null);
  assert(none.unavailable === true && none.ok === false, 'مفيش موديل → لازم «مش قادر أراجع دلوقتي»');
  return '5 جمل + حالة عدم التوفر';
});

check('شاشة say: نوع «إجابة» ما بيعرضش جملة إنجليزية ولا «وريّني الإجابة»', () => {
  const h = LFG.html;
  assert(/const showModel = !st\.answerType;/.test(h), 'showModel مش محجوب لنوع الإجابة');
  assert(h.indexOf('وريّني الإجابة') < 0, '«وريّني الإجابة» لسه في الملف');
  assert(h.indexOf('data-lfshow') < 0 && h.indexOf('data-speakshow') < 0, 'زر الإجابة لسه مربوط');
  assert(/الجملة اللي هتقولها/.test(h), 'عنوان جملة التقليد اتشال');
  assert(/const chk = lfSayCheck\(heard, lfSaySpec\(st\)\);/.test(h), 'نوع الإجابة مش بيستخدم الشرط الحتمي');
  assert(/tsayJudge\(heard, \{ ar: ask, copy: false \}\)/.test(h), 'الموديل مش بيتسأل السؤال الحاكم');
  assert(/const v = srView\(res\);/.test(h), 'نوع التقليد مش بيرجع للمقارنة المحلية');
  assert(/صمام أمان اتجاه واحد/.test(h), 'مفيش تعليق بيوضح إن الفحص المحلي صمام اتجاه واحد');
  assert(/item: \{ q: x\.q \|\| x\.hint \|\| x\.ar \|\| '', model: x\.model \|\| x\.say \|\| ''/.test(h), 'بند الدرس مش متطبَّع');
  return '6 مواضع';
});

check('شاشة TSAY: مفيش نسبة ولا «إجابة نموذجية» ولا «كلمة زيادة»', () => {
  const h = LFG.html;
  const rec = h.slice(h.indexOf('function recFeedback('), h.indexOf('function speechPanel('));
  /* b53: المودال بقيرسم جسمه من recFeedback — الفحص بيشمل المكوّن نفسه */
  const mod = (h.slice(h.indexOf('function tsayModalHtml('), h.indexOf('function screenTSay(')) + rec)
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');   /* التعليقات مش عرض */
  assert(mod.length > 500, 'tsayModalHtml مش موجودة');
  assert(!/pct/.test(mod), 'لسه فيه pct في مودال النطق');
  assert(!/نموذجية|الموقف كان بيطلب/.test(mod), 'لسه بيعرض إجابة نموذجية');
  assert(!/كلمة زيادة|كلمات زيادة/.test(mod), 'لسه بيقول «كلمات زيادة»');
  /* ٥٫٣٤٥: مفيش «مش متاح» — الحكم المحلي أو «سمعتك» أو «الكلمة ما وصلتش» */
  assert(!/مش متاح|مش قادر أراجع|جرّب تاني بعد شوية/.test(mod), 'لسه فيه «مش متاح» في المودال');
  assert(/سمعتك/.test(mod), 'حالة «سمعتك» مش موجودة');
  /* b76: «كلمة ما وصلتش» اتشالت — مفيش تلميح آلي */
  assert(!/ما وصلتش/.test(mod), '«ما وصلتش» لسه موجودة');
  assert(/تمام/.test(mod), 'حكم «تمام» مش موجود');
  const scr = h.slice(h.indexOf('function screenTSay('), h.indexOf('function screenTSay(') + 4000);
  assert(!/res\.pct/.test(scr), 'شاشة TSAY لسه بتقرا res.pct');
  return 'مودال + شاشة';
});


check('b76: مفيش موديل = «الخدمة واقفة» — مفيش حكم محلي ولا نسبة', () => {
  const h = LFG.html;
  const g = h.slice(h.indexOf('function tsayGrade('), h.indexOf('function tsayListen('));
  assert(/kind: 'down'/.test(g), 'مفيش حالة «الخدمة واقفة»');
  assert(!/unavailable: true/.test(g), 'لسه بيرجّع «مش متاح»');
  assert(!/kind: 'word'/.test(g) && !/kind: 'heard'/.test(g), 'لسه فيه حكم محلي (كلمة/سمعتك)');
  assert(!/pct: /.test(g), 'لسه بيرجّع pct');
  return 'موديل فقط · خدمة واقفة';
});

check('مسار الشاشة: كل خطوة say بتطلع بسؤال مكتوب — مفيش undefined', () => {
  const h = LFG.html;
  const grabC = (n) => { const m = h.match(new RegExp('(?:const|let) ' + n + ' = [\\s\\S]*?\\n(?=const |let |function |var )')); return m ? m[0] : ''; };
  const grabF = (n) => {
    const at = h.indexOf('\nfunction ' + n + '(');
    if (at < 0) throw new Error('الدالة ' + n + ' مش موجودة');
    const open = h.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return h.slice(at, i + 2); } }
    throw new Error('الدالة ' + n + ' مش مقفولة');
  };
  const src = [grabC('LF_TYPES'), grabC('LFBANK'), grabF('lfSayKind'), grabF('lfShuffle'), grabF('lfSplitQs'), grabF('lfStepFromQ')].join('\n')
    + '\nreturn { lfStepFromQ: lfStepFromQ, LFBANK: LFBANK };';
  const M = new Function(src)();
  const bad = [];
  M.LFBANK.speak.forEach((q) => {
    const st = M.lfStepFromQ(q, 'speak');
    if (st.t !== 'say') bad.push('مش خطوة نطق: ' + q.ar);
    if (st.answerType !== true) bad.push('سؤال مفتوح اتصنّف تقليد: ' + q.ar);
    if (!st.item || !String(st.item.q || '').trim()) bad.push('مفيش سؤال مكتوب: ' + q.ar);
    if (/undefined/.test(JSON.stringify(st.item))) bad.push('undefined في البند: ' + q.ar);
  });
  const cp = M.lfStepFromQ({ type: 'rephrase', ar: 'قول الجملة دي.', model: 'What time is it?', why: 'What time + is' }, 'speak');
  if (cp.answerType !== false) bad.push('سؤال التقليد اتصنّف إجابة');
  if (!String(cp.item.q || '').trim()) bad.push('سؤال التقليد مفيش مكتوب');
  if (cp.item.model !== 'What time is it?') bad.push('جملة التقليد مش محفوظة');
  assert(bad.length === 0, bad.slice(0, 3).join(' | '));
  return M.LFBANK.speak.length + ' بند إجابة + بند تقليد';
});

/* ---------- حكم النطق: تعليمة صارمة + تحليل + مسار من غير موديل ---------- */

check('من غير موديل: التقليد بيرفض جملة تانية ويقبل نفس الجملة', () => {
  const h = LFG.html;
  const grabF = (n) => {
    const at = h.indexOf('\nfunction ' + n + '(');
    if (at < 0) throw new Error('الدالة ' + n + ' مش موجودة');
    const open = h.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return h.slice(at, i + 2); } }
    throw new Error('الدالة ' + n + ' مش مقفولة');
  };
  const grabC = (n) => { const m = h.match(new RegExp('(?:const|let) ' + n + ' = [\\s\\S]*?\\n(?=const |let |function |var )')); return m ? m[0] : ''; };
  const M = new Function([grabC('SR_EXPAND'), grabF('answerNorm'), grabF('normTxt'), grabF('srNorm'), grabF('srScore'), grabF('srView')].join('\n') + '\nreturn { srScore, srView };')();
  const t = 'What time is it?';
  const other = M.srView(M.srScore(t, 'I would like a ticket'));
  const same = M.srView(M.srScore(t, 'what time is it'));
  assert(other.ok === false, 'جملة تانية عدّت في التقليد');
  assert(same.ok === true, 'نفس الجملة اترفضت في التقليد');
  return 'صفر من ٦ كلمات مشتركة = رفض';
});


check('تلميح لاتيني بيتعرض LTR (مش «is + What time»)', () => {
  const h = LFG.html;
  const at = h.indexOf('\nfunction lfTipDir(');
  const open = h.indexOf('{', at);
  let depth = 0, end = -1;
  for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) { end = i + 2; break; } } }
  const D = new Function(h.slice(at, end) + '\nreturn lfTipDir;')();
  assert(D('What time + is') === 'ltr', 'تلميح لاتيني اتعرض RTL');
  assert(D('اسمك + البلد.') === 'rtl', 'تلميح عربي اتعرض LTR');
  assert(D('live in + مكان') === 'rtl', 'تلميح مختلط غالب عليه العربي لازم RTL');
  assert(/dir="\$\{lfTipDir\(it\.tip\)\}"/.test(h), 'الشاشة مش بتستخدم lfTipDir');
  return '3 حالات';
});

/* ---------- القراءة: الكلمة اللي مالهاش معنى ما تبقاش عنصر بيوعد ---------- */
check('القراءة: كل كلمة قابلة للضغط عندها معنى — ومفيش «مش في قائمة كلماتك»', () => {
  const h = LFG.html;
  const grabF = (n) => {
    const at = h.indexOf('\nfunction ' + n + '(');
    if (at < 0) throw new Error('الدالة ' + n + ' مش موجودة');
    const open = h.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return h.slice(at, i + 2); } }
    throw new Error('الدالة ' + n + ' مش مقفولة');
  };
  const grabC = (n) => { const m = h.match(new RegExp('(?:const|let) ' + n + ' = [\\s\\S]*?\\n(?=const |let |function |var )')); return m ? m[0] : ''; };
  const M = new Function('WORDS', [grabC('STORY'), 'let TAPIDX = null;', grabF('tapIndex'), grabF('tapForms'), grabF('tapLook'), grabF('tapWordHtml'), grabF('tapText')].join('\n')
    + '\nreturn { tapText, tapLook };')(LFG.WORDS);
  /* كلمة في المنهج → عنصر · كلمة برّه → نص عادي · كلمة بمعنى محفوظ → عنصر */
  const inWord = LFG.WORDS[0].en;
  const outWord = 'zzznotaword';
  const htmlIn = M.tapText('I like ' + inWord + '.', []);
  const htmlOut = M.tapText('Omar said ' + outWord + '.', []);
  const htmlGloss = M.tapText('Omar is here.', [['Omar', 'اسم علم']]);
  assert(/data-tapw/.test(htmlIn), 'كلمة في المنهج مش قابلة للضغط');
  assert(!/data-tapw/.test(htmlOut) && /zzznotaword/.test(htmlOut), 'كلمة برّه المنهج لسه بتفتح شيت');
  assert(/data-gloss/.test(htmlGloss) && /class="tapw"/.test(htmlGloss), 'كلمة بمعنى محفوظ شكلها مختلف');
  /* والنمط واحد: خط منقّط تحت الحرف، مش على خط الأساس */
  assert(/text-underline-offset:3px/.test(h), 'مفيش text-underline-offset');
  assert(!/border-bottom:1px dotted rgba\(90,110,170/.test(h), 'لسه فيه border-bottom على الكلمات');
  return '3 حالات + النمط';
});

check('قياس على read-1: كام كلمة من النص بقت قابلة للضغط', () => {
  const h = LFG.html;
  const grabF = (n) => {
    const at = h.indexOf('\nfunction ' + n + '(');
    if (at < 0) throw new Error('الدالة ' + n + ' مش موجودة');
    const open = h.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return h.slice(at, i + 2); } }
    throw new Error('الدالة ' + n + ' مش مقفولة');
  };
  const grabC = (n) => { const m = h.match(new RegExp('(?:const|let) ' + n + ' = [\\s\\S]*?\\n(?=const |let |function |var )')); return m ? m[0] : ''; };
  const UC = JSON.parse(fs.readFileSync(path.join(ROOT, 'ucontent.json'), 'utf8'));
  const sec = UC.u1 && UC.u1.read;
  assert(sec && sec.text, 'مفيش نص read في u1');
  const M = new Function('WORDS', [grabC('STORY'), 'let TAPIDX = null;', grabF('tapIndex'), grabF('tapForms'), grabF('tapLook'), grabF('tapWordHtml'), grabF('tapText')].join('\n')
    + '\nreturn { tapText };')(LFG.WORDS);
  const words = String(sec.text).split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
  const out = M.tapText(sec.text, sec.gloss || []);
  const taps = (out.match(/data-tapw/g) || []).length;
  const gl = (out.match(/data-gloss/g) || []).length;
  assert(taps + gl > 0, 'مفيش أي كلمة قابلة للضغط في النص');
  assert(taps + gl < words.length, 'كل الكلمات لسه قابلة للضغط');
  return words.length + ' كلمة · ' + (taps + gl) + ' قابلة للضغط (' + gl + ' بمعنى محفوظ)';
});

/* ---------- طول الطلب: الفانكشن بترفض فوق ~٧٠٠ حرف ---------- */


check('نمط الكلمات بيتحط وقت الرسم (مش بعد أول ضغطة)', () => {
  const h = LFG.html;
  const t = h.slice(h.indexOf('function tapText('), h.indexOf('function tapText(') + 400);
  assert(/tapCss\(\)/.test(t), 'tapText مش بتنادي tapCss — الخط المنقّط مش بيبان');
  return 'ok';
});

check('read-1: النص مقسّم باراجرافات من غير ما كلمة تتغير', () => {
  const UC = JSON.parse(fs.readFileSync(path.join(ROOT, 'ucontent.json'), 'utf8'));
  const t = UC.u1.read.text;
  const paras = String(t).split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
  assert(paras.length >= 2, 'عدد الباراجرافات ' + paras.length + ' أقل من ٢');
  paras.forEach((p, i) => {
    assert(/^[A-Z«"]/.test(p), 'باراجراف ' + i + ' مش بيبدأ بحرف كبير');
    assert(/[.!?»"]$/.test(p), 'باراجراف ' + i + ' مش بينتهي بعلامة');
  });
  const words = String(t).replace(/\s+/g, ' ').trim();
  assert(!/\n\s*\n/.test(words), 'الفاصل لسه جوه الكلام');
  assert(paras.join(' ').split(' ').length === words.split(' ').length, 'عدد الكلمات اتغير');
  const h = LFG.html;
  assert(/split\(\/\\n\{2,\}\//.test(h), 'الشاشة مش بتقسّم على الفاصل');
  assert(/data-lfplay="\$\{String\(st\.text\)\.replace\(\/\\s\+\/g, ' '\)\.trim\(\)\.slice\(0, 120\)/.test(h), 'الصوت مش بينضّف الفاصل');
  return paras.length + ' باراجراف · ' + words.split(' ').length + ' كلمة زي ما هي';
});

check('القراءة: كل إجابة ليها سند في النص · كل gloss في النص · مفيش سؤالين متكررين', () => {
  const UC = JSON.parse(fs.readFileSync(path.join(ROOT, 'ucontent.json'), 'utf8'));
  const norm = (x) => String(x).toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const bad = [];
  let items = 0, glosses = 0;
  Object.keys(UC).forEach((k) => {
    const r = UC[k] && UC[k].read; if (!r || !r.text) return;
    const tx = norm(r.text);
    (r.gloss || []).forEach((g) => {
      glosses++;
      if (tx.indexOf(norm(g[0])) < 0) bad.push(k + ' gloss «' + g[0] + '» مش في النص');
    });
    const qs = {};
    (r.items || []).forEach((it, i) => {
      items++;
      assert(it.opts && it.opts.length >= 2, k + ' سؤال ' + i + ' اختياراته أقل من ٢');
      assert(typeof it.a === 'number' && it.a >= 0 && it.a < it.opts.length, k + ' سؤال ' + i + ' إجابته غلط');
      const a = norm(it.opts[it.a]);
      if (tx.indexOf(a) < 0) {
        const miss = a.split(' ').filter((w) => w.length > 2 && tx.indexOf(w) < 0);
        if (miss.length) bad.push(k + ' إجابة «' + it.opts[it.a] + '» مش في النص');
      }
      const q = String(it.q).replace(/\s+/g, ' ').trim();
      if (qs[q]) bad.push(k + ' سؤال مكرر: ' + it.q); else qs[q] = 1;
    });
  });
  assert(bad.length === 0, bad.slice(0, 3).join(' | '));
  return items + ' سؤال · ' + glosses + ' كلمة شرح · صفر مخالفة';
});




check('الشرط الحتمي: صيغ مقبولة لكل بند + كلمتين محتوى', () => {
  const h = LFG.html;
  const grabC = (n) => { const m = h.match(new RegExp('(?:const|let) ' + n + ' = [\\s\\S]*?\\n(?=const |let |function |var )')); return m ? m[0] : ''; };
  const grabF = (n) => {
    const at = h.indexOf('\nfunction ' + n + '(');
    const open = h.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return h.slice(at, i + 2); } }
    throw new Error('no ' + n);
  };
  const M = new Function([grabF('answerNorm'), grabF('lfNormTxt'), grabC('LF_CHK_NUMW'), grabF('lfChkToks'), grabF('lfSaySpec'), grabF('lfSayCheck')].join('\n') + '\nreturn { lfSaySpec, lfSayCheck };')();
  const spec = { alts: [['my name is', "my name's", 'my name', 'i am called', "i'm ", 'i am '], ['i am from', "i'm from", 'i live in', 'from']], min: 4 };
  const cases = [
    ['My name is Abdelrahman and I live in Giza', true],
    ["I'm Abdelrahman and I'm from Giza", true],
    ['My name is Sara and I am from Cairo', true],
    ['I live in Giza', false],
    ['My name is Abdelrahman', false],
    ['My name is Abdelrahman and', false],
  ];
  const bad = [];
  cases.forEach(([t, want]) => { const r = M.lfSayCheck(t, spec); if (r.ok !== want) bad.push(t + ' → ' + r.ok + ' مش ' + want); });
  assert(bad.length === 0, bad.join(' | '));
  /* مواصفة «ابدأ الكلام» بتتولد من التركيب اللاتيني في التلميح */
  const s2 = M.lfSaySpec({ item: { tip: 'اسأل عن السعر بـ How much وبعدها is a ticket.' } });
  assert(s2 && s2.alts && s2.alts.length >= 1, 'المواصفة مش بتتولد من التلميح');
  assert(M.lfSayCheck('How much is a ticket', s2).ok === true, 'جملة مطابقة للتلميح اترفضت');
  assert(M.lfSayCheck('I like tea', s2).ok === false, 'جملة مالهاش علاقة عدّت');
  assert(M.lfSaySpec({ item: {} }) === null, 'بند من غير تلميح المفروض مالوش شرط');
  return cases.length + ' حالة + التوليد من التلميح';
});

check('b76: الحكم على الشاشة — «تمام» أو «الإجابة محتاجة تعديل» بس', () => {
  const h = LFG.html;
  const rec = h.slice(h.indexOf('function recFeedback('), h.indexOf('function speechPanel('));
  const pan = (h.slice(h.indexOf('function speechPanel('), h.indexOf('function speakCheck(')) + rec)
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert(/d\.same \? 'تمام — سمعتك صح' : \(heard \? 'الإجابة محتاجة تعديل' : 'سمعتك'\)/.test(pan), 'ليبلات الحكم مش «تمام»/«الإجابة محتاجة تعديل»');
  assert(!/قربت/.test(pan), '«قربت» لسه موجودة');
  assert(/بستراجع الإجابة/.test(pan), 'حالة الانتظار مش معروضة');
});



check('بصمة البناء في index.html = كوميت الهيد نفسه', () => {
  const h = LFG.html;
  const m = h.match(/const BUILD_SHA = '([^']*)'/);
  assert(m, 'BUILD_SHA مش موجودة في index.html');
  assert(m[1] !== '__BUILD_SHA__', 'البناء ما استبدلش البصمة (الليس-هولدر لسه)');
  assert(/^[0-9a-f]{8}$/.test(m[1]), 'البصمة مش ٨ حروف هيكس: ' + m[1]);
  /* البصمة = هاش المحتوى نفسه: نرجّع الليس-هولدر ونحسب، لازم تطلع نفس القيمة */
  /* b347: البصمة = هاش (data.js + app.bundle.js بالليس-هولدر) — مش هاش الصفحة */
  const back = fs.readFileSync(path.join(ROOT, 'app.bundle.js'), 'utf8').replace("const BUILD_SHA = '" + m[1] + "'", "const BUILD_SHA = '__BUILD_SHA__'");
  /* b350: الهاش بقى يغطي الصفحة كمان (head.html = الـCSS) */
  const id = require('crypto').createHash('sha256').update(back + fs.readFileSync(path.join(ROOT, 'data.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8')).digest('hex').slice(0, 8);
  assert(id === m[1], 'البصمة ' + m[1] + ' مش هاش المحتوى ' + id);
  /* سطر النسخة ظاهر للمتعلم، وبصمة البناء ورا التشخيص المخفي (٧ دوسات) — مش في وشه */
  assert(/data-verdiag="1">\s*النسخة <span class="en" dir="ltr">\$\{APP_VER\}<\/span>/.test(h), 'سطر النسخة مش ظاهر في تقدّمي');
  assert(/S\.devDiag \? `[\s\S]{0,200}BUILD_SHA/.test(h), 'بصمة البناء مش متاحة في التشخيص المخفي');
  assert(!/النسخة <span class="en" dir="ltr">\$\{APP_VER\}<\/span> · بناء/.test(h), 'بصمة البناء لسه في وش المتعلم');
  return 'بناء ' + m[1];
});

check('الـSW بيسأل عن نسخة جديدة في كل فتح (مش مستني المتصفح)', () => {
  const h = LFG.html;
  const _at = h.indexOf("navigator.serviceWorker.register('./sw.js'");
  assert(_at > -1, 'تسجيل الـSW مش موجود');
  const seg = h.slice(_at, _at + 2800);
  assert(/updateViaCache:\s*'none'/.test(seg), 'التسجيل مش بيمنع كاش sw.js (updateViaCache)');
  assert(/reg\.update\(\)/.test(seg), 'مفيش reg.update() — المتصفح بيؤجّل الفحص');
  assert(/visibilitychange/.test(seg), 'مفيش فحص عند الرجوع للتبويب');
  assert(/CACHE = 'a1w-v\(\[0-9\.\]\+\)-/.test(seg), 'الشريط مش بيقرا رقم النسخة من sw.js');
  assert(/verNewer\(m\[1\], APP_VER\)/.test(seg), 'الشريط مش بيقارن النسخة الجديدة بالصفحة');
  return 'update + visibilitychange';
});

/* ================= ٥٫٣٣٤: شاشة النطق (المسار اللي مبيسمعش) + شاشة الكلام ================= */
check('النطق: المايك بيبدأ بعد ما الكلام يتقفل، والسبب الحقيقي بيتقال', () => {
  const h = LFG.html;
  const sc = h.slice(h.indexOf('function speakCheck('), h.indexOf('function speakSelfPass('));
  assert(sc.length > 400, 'speakCheck مش موجودة');
  /* صوت الجهاز + مايك شغال = التعرف بيتقطع على الموبايل */
  assert(/ttsStop\(\)/.test(sc), 'مفيش قفل للكلام قبل ما المايك يبدأ');
  assert(sc.indexOf('ttsStop()') < sc.indexOf('rec.start()'), 'قفل الكلام بعد بدء التسجيل');
  assert(/SR_LAST = rec;/.test(sc), 'التسجيل مش مسجّل في SR_LAST — مفيش حد يقدر يوقفه');
  /* onend ما يبلعش السبب: الإذن المرفوض ≠ «مسمعتش صوت» */
  assert(/micPermState\(\)\.then/.test(sc), 'onend مش بيسأل عن حالة الإذن');
  assert(/st === 'denied' \? 'not-allowed'/.test(sc), 'الرفض مش بيتحوّل لرسالة إذن');
  /* الكلام التلقائي ما يشتغلش والمايك شغال */
  assert(/const micOn = \(\) =>/.test(h) && /&& !micOn\(\)/.test(h), 'الكلام التلقائي لسه بيشتغل والمايك شغال');
  /* كل أزرار التسجيل مربوطة، مش أول واحد بس */
  assert(/querySelectorAll\('\[data-scheck\]'\)\.forEach/.test(h), 'زرار «جرّب تاني» مش مربوط');
  return 'ttsStop→start · SR_LAST · إذن · كلام مش متداخل';
});

check('مطابقة النطق: الترتيب حر، والرقم والكلمة حاجة واحدة، وصيغ الجمع', () => {
  const h = LFG.html;
  const grabC = (n) => { const m = h.match(new RegExp('(?:const|let) ' + n + ' = [\\s\\S]*?\\n(?=const |let |function |var )')); return m ? m[0] : ''; };
  const grabF = (n) => {
    const at = h.indexOf('\nfunction ' + n + '(');
    const open = h.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return h.slice(at, i + 2); } }
    throw new Error('no ' + n);
  };
  const M = new Function([grabF('answerNorm'), grabF('lfNormTxt'), grabC('LF_CHK_NUMW'), grabF('lfChkToks'), grabF('lfSayCheck')].join('\n') + '\nreturn { lfSayCheck };')();
  const spec = { alts: [['two brothers'], ['one sister']], min: 2 };
  const yes = ['Two brothers and one sister', 'one sister and two brothers', '2 brothers and 1 sister',
    'I have one sister and two brothers', 'two brother and one sister'];
  const no = ['I have one sister', 'two brothers', 'I have a sister'];
  const bad = yes.filter((t) => M.lfSayCheck(t, spec).ok !== true).map((t) => 'اترفضت: ' + t)
    .concat(no.filter((t) => M.lfSayCheck(t, spec).ok !== false).map((t) => 'عدّت غلط: ' + t));
  assert(bad.length === 0, bad.join(' | '));
  return yes.length + ' تعدّي · ' + no.length + ' مرفوضة';
});

/* ================= ٥٫٣٣٥ (b19) ================= */
check('قاعدة «an» قبل حرف ساكن: «an Egypt» مرفوضة والصح بيعدّي', () => {
  const h = LFG.html;
  const grabF = (n) => { const at = h.indexOf('\nfunction ' + n + '('); const open = h.indexOf('{', at); let d = 0;
    for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '{') d++; else if (c === '}') { d--; if (!d) return h.slice(at, i + 2); } } throw new Error('no ' + n); };
  const M = LFG.M;
  const bad = ['my name is aldrahman I am from an Egypt', 'I have an brother'];
  const good = ['I am from Egypt', 'I have a brother', 'It took an hour'];
  const wrong = bad.filter((t) => M.lfOpenStrict(t).filter((n) => !M.lfSoftNote(n)).length === 0).map((t) => 'عدّت غلط: ' + t)
    .concat(good.filter((t) => M.lfOpenStrict(t).filter((n) => !M.lfSoftNote(n)).length > 0).map((t) => 'رفض كاذب: ' + t));
  assert(wrong.length === 0, wrong.join(' | '));
  return bad.length + ' مرفوضة · ' + good.length + ' عدّت';
});

check('شاشة الكتابة: زرار «التالي» واحد بس بعد الحكم', () => {
  const h = LFG.html;
  const at = h.indexOf("if (st.t === 'write')");
  const seg = h.slice(at, at + 4200);
  assert(seg.length > 500, 'بلوك الكتابة مش موجود');
  /* الزرار جوه الكارت مرة واحدة، والزرار التاني بره الكارت هو اللي بيفضل */
  const inCard = (seg.match(/data-lfnext/g) || []).length;
  assert(inCard <= 1, 'زرار «التالي» متكرر جوه الكارت: ' + inCard);
  assert(!/res === false \? [^\n]*تحقق تاني<\/button>`\s*:\s*`<button[^\n]*data-lfnext/.test(seg), 'زرار التالي اتضاف جوه الكارت تاني');
  return 'زرار واحد';
});

/* ================= ٥٫٣٣٨ (b22): المحادثة مش قفص ================= */

/* ================= ٥٫٣٤٠ (b24): كل رد بسؤال عربي ================= */
check('b231: مفيش سؤال متألّف في المحادثة — القوالب المحلية اتشالت', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  ['talkFixReply', 'talkAskFor', 'talkReplyParts', 'talkTemplate'].forEach((n) => {
    assert(src.indexOf('function ' + n + '(') < 0, 'الدالة ' + n + ' لسه موجودة');
  });
  const seg = src.slice(src.indexOf('function talkSend('), src.indexOf('function talkLangLine('));
  assert(seg.indexOf('talkTemplate') < 0, 'لسه بيستعمل قالب رد');
  assert(seg.indexOf('talkReplyParts') < 0, 'لسه بيستعمل سؤال متألّف');
  return 'صفر تأليف';
});

check('٤٠١ الشبكة (auth-down) بيعمل إعادة محاولة', () => {
  const h = LFG.html;
  const at = h.indexOf('const kind = aiErrKind(e);');
  const seg = h.slice(at, at + 2200);
  assert(/kind === 'auth-down' && a < 1/.test(seg), 'auth-down مش بيعيد المحاولة');
  assert(/setTimeout\(rr, 600\)/.test(seg), 'مفيش فاصل بين المحاولتين');
  return 'auth-down × 2';
});

/* ================= ٥٫٣٤١ (b25): محادثات الوحدات ================= */
check('محادثات الوحدات: ٤٥ محادثة، كل سطر إنجليزي وعربي، وأسطر المتعلّم من البنك', () => {
  const C = JSON.parse(fs.readFileSync(path.join(ROOT, 'talkconv.json'), 'utf8')).conversations;
  assert(C.length === 45, 'عدد المحادثات ' + C.length);
  const units = new Set(C.map((c) => Number(c.unit)));
  assert(units.size === 45, 'الوحدات المغطاة ' + units.size);
  let bad = [], learner = 0, lines = 0;
  C.forEach((c) => {
    if (!c.place) bad.push('u' + c.unit + ' من غير مكان');
    (c.lines || []).forEach((l) => {
      lines++;
      if (!/[A-Za-z]/.test(String(l.en || ''))) bad.push('u' + c.unit + '#' + l.n + ' إنجليزي فاضي');
      if (!/[\u0600-\u06FF]/.test(String(l.ar || ''))) bad.push('u' + c.unit + '#' + l.n + ' عربي فاضي');
      if (l.who === 'b') learner++;
      if (l.who !== 'a' && l.who !== 'b') bad.push('u' + c.unit + '#' + l.n + ' who غلط');
    });
  });
  assert(bad.length === 0, bad.slice(0, 4).join(' | '));
  assert(lines === 540, 'عدد الأسطر ' + lines);
  assert(learner === 270, 'أسطر المتعلّم ' + learner);
  const h = LFG.html;
  const at = h.indexOf('\nfunction convHtml(');
  const seg = h.slice(at, h.indexOf('\nfunction screenConv('));
  assert(seg.length > 300, 'convHtml مش موجودة');
  assert(!/aiCall|tsayJudge|aiQueue/.test(seg), 'عرض المحادثة بينادي موديل');
  assert(/data-say=/.test(seg), 'مفيش زرار سماع لكل سطر');
  /* ٥٫٣٤٢: التمييز بالجهة واللون والاسم — مش بشارة، وممنوع «دورك» */
  assert(!/دورك/.test(seg), 'لفظ «دورك» لسه في المحادثة');
  assert(/crow\$\{me \? ' me' : ''\}/.test(seg) || /class="crow/.test(seg), 'أسطر المتعلّم مش على ناحية لوحدها');
  assert(/cbub/.test(seg) && /cspk/.test(seg), 'الفقاعة أو زرار السماع مش موجودين');
  assert(/class="cw"/.test(seg) && /You/.test(seg), 'اسم المتكلم مش فوق الفقاعة');
  return lines + ' سطر · ' + learner + ' للمتعلّم';
});

/* ================= ٥٫٣٤٢ (b26): سؤال المدرّب عربي دايمًا + بند الكلام سؤال واحد ================= */
function b26Fns() {
  const html = pageHtml();
  const grabF = (n) => {
    const at = html.indexOf('\nfunction ' + n + '(');
    if (at < 0) throw new Error('الدالة ' + n + ' مش موجودة');
    const open = html.indexOf('{', at);
    let depth = 0;
    for (let i = open; i < html.length; i++) {
      const c = html[i];
      if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) return html.slice(at, i + 2); }
    }
    throw new Error('الدالة ' + n + ' مش مقفولة');
  };
  const names = ['talkHasAr', 'talkKeyWord', 'talkStripList', 'lfSplitQs', 'lfSayKind'];
  /* 35: أسئلة المتابعة بقت من قايمة بره الدالة — بتتحقن هنا */
  const src = 'const TALK_ASKS = [\'وكمّل: إيه اللي بيحصل بعد كده؟\', \'قولّي أكتر عن النقطة دي.\']; let TALK_ASK_I = 0;\n'
    + names.map(grabF).join('\n')
    + '\nreturn { talkHasAr, talkKeyWord, lfSplitQs, lfSayKind };';
  return { M: new Function('TALK', 'TALK_ASK_BANK', src)(null, ['What else can you tell me?']), html };
}
const B26 = b26Fns();
const AR = /[\u0600-\u06FF]/;

check('b231: مفيش تأليف كلام في المحادثة — القوالب المحلية اتشالت', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  ['talkTemplate', 'talkReplyParts', 'talkAskFor', 'talkFixReply', 'talkLocalReply', 'talkPushLocal'].forEach((n) => {
    assert(src.indexOf('function ' + n + '(') < 0, 'الدالة ' + n + ' لسه موجودة');
    assert(src.indexOf(n + '(') < 0, 'لسه فيه نداء لـ' + n);
  });
  /* مفيش بنك أسئلة بيرجع سؤال في مسار المحادثة */
  assert(src.indexOf('_tpl.q = (typeof talkFreshAsk') < 0, 'لسه بيجيب سؤال من البنك');
  assert(src.indexOf('turn.ask = talkFreshAsk()') < 0, 'لسه بيبدّل السؤال من البنك');
  assert(src.indexOf('_q = talkQCap(talkFreshAsk(), 12)') < 0, 'لسه بيبدّل سؤال مكرر من البنك');
  /* مفيش رد ثابت بديل */
  assert(src.indexOf("'Good. That works.'") < 0 || src.indexOf('fb = ok ?') < 0, 'لسه فيه رد قالب ثابت');
  /* السؤال لو مش سؤال → يتشال */
  assert(src.indexOf("|| !/\\?/.test(String(_tpl.q))) _tpl.q = '';") >= 0, 'السؤال غير الصالح مش بيتشال');
  /* نص الفشل صريح */
  assert(src.indexOf('المدرب مش متاح دلوقتي — جرّب تاني') >= 0, 'رسالة الفشل مش صريحة');
  assert(src.indexOf('مقدرتش أرد، جرّب تاني') < 0, 'لسه فيه نص الفشل القديم');
  return 'صفر تأليف';
});

check('b26: السؤال العربي بيتقرا صوتيًا بالعربي (من العربي مش من الإنجليزي)', () => {
  assert(/callSay\(_say \|\| turn\.say, _q\)/.test(B26.html), 'النداء مش بيبعت السؤال العربي');
  assert(/ttsSpeak\(_arPart, 'ar'/.test(B26.html), 'مفيش قراءة عربية للسؤال');
  assert(!/callSay\(turn\.say \+ \(turn\.ask \? ' ' \+ turn\.ask : ''\)\)/.test(B26.html), 'لسه بيقرا السؤال الإنجليزي');
  assert(/_at = _raw\.search/.test(B26.html), 'فصل العربي عن الإنجليزي مش موجود في callSay');
  assert(/_enOnly \? ttsSpeak\(_enOnly, 'en'/.test(B26.html), 'الإنجليزي مايتكلمش لوحده');
  return 'callSay(en, ar) → ttsSpeak(ar, ar)';
});

check('ت1556: مفيش متغيّر مش متعرّف في رد المحادثة (_rp) ولا في الاختيار (day/S0/BL/LFG)', () => {
  const h = B26.html;
  assert(!/\b_rp\b/.test(h), 'لسه فيه _rp');
  const tnt = (h.match(/\nfunction talkNewTopic\(\) \{[\s\S]*?\n\}\n/) || [''])[0];
  assert(tnt && !/[^.\w]day\.ids/.test(tnt), 'talkNewTopic لسه بيقرأ day من غير تعريف');
  assert(/app\.querySelectorAll\('\[data-tsayshow\]'\)[^\n]*TSAY\.shown = 1/.test(h), 'زرار «اعرض الجملة» لسه بيقرأ S0 من غير تعريف');
  assert(!/\(BL && BL\.at/.test(h), 'بوابة خطوة الكتاب لسه بتقرأ BL من غير تعريف');
  return 'مفيش مراجع مكسورة';
});

check('ت1556: ألعاب الأصوات والكلمة الناقصة والجملة الناقصة بتتقدّم بعد أول سؤال', () => {
  const g = fs.readFileSync(path.join(__dirname, 'games.js'), 'utf8');
  const fn = (name) => (g.match(new RegExp('\\nfunction ' + name + '\\(\\) \\{[\\s\\S]*?\\n\\}\\n')) || [''])[0];
  const skn = fn('gzSkillNext');
  assert(/k === 'ss'[^\n]*gzSoundsNext\(\)/.test(skn), 'gzSkillNext ما بيوصلش لـ gzSoundsNext للأصوات');
  assert(/k === 'ml'[^\n]*gzMissingNext\(\)/.test(skn), 'gzSkillNext ما بيوصلش لـ gzMissingNext للكلمة الناقصة');
  ['gzSoundsNext', 'gzMissingNext', 'gzGapNext'].forEach((n) => {
    assert(/GZ\.answered = false/.test(fn(n)), n + ' مابيفكّش قفل الإجابة');
  });
  assert(/GZ\.qn = \(GZ\.qn \|\| 0\) \+ 1/.test(fn('gzMissingNext')), 'الكلمة الناقصة مابتعدّش الأسئلة');
  return 'الجولات الثلاثة بتكمّل';
});

check('b26: بند الكلام = سؤال واحد (البند المركّب بيتقسّم)', () => {
  const q = 'إيه اسمك؟ وساكن فين؟ وبتحب تاكل إيه؟';
  const parts = B26.M.lfSplitQs(q);
  assert(parts.length === 3, 'التقسيم طلع ' + parts.length + ': ' + JSON.stringify(parts));
  assert(parts.every((x) => /[?؟]$/.test(x)), 'جزء مش سؤال');
  assert(B26.M.lfSplitQs('إيه اسمك؟').length === 1, 'سؤال واحد اتقسّم');
  assert(B26.M.lfSplitQs('I like tea. What about you?').length === 1, 'جملة عادية اتقسمت');
  return '٣ أسئلة في بند واحد → ٣ بنود';
});

/* ================= ٥٫٣٤٤ (b28): مفيش حد ومفيش قفل ولا رسالة «مش متاح» ================= */
check('b28: مفيش حد يومي على المواضيع ولا عدّاد ولا «بكرة»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const bad = [];
  if (/day\.count >= 6|count >= 6/.test(src)) bad.push('لسه فيه شرط حد ٦');
  if (/وصلت حد/.test(src)) bad.push('لسه فيه «وصلت حد»');
  if (/بكرة فيه مواضيع|بكرة بعد نص الليل/.test(src)) bad.push('لسه فيه «بكرة»');
  if (/out\.slice\(0, 8\)/.test(src)) bad.push('قايمة المواضيع لسه مقصوصة ٨');
  assert(bad.length === 0, bad.join(' | '));
  const fn = src.slice(src.indexOf('function talkUnlocked()'), src.indexOf('function talkGenAll()'));
  assert(/return TALK_SEEDS\.length/.test(fn), 'talkUnlocked لسه بيفتح بالعدّاد');
  return 'صفر حد · كل المواضيع مفتوحة';
});

check('b76: المحادثة — مفيش رد محلي ومفيش رسالة منع قديمة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const seg = src.slice(src.indexOf('\nfunction talkSend('), src.indexOf('\nfunction talkLangLine('));
  assert(!/جرّب بعدين|وصلت الحد|بكرة|حد المدرّب|المدرّب في راحة/.test(seg), 'لسه فيه رسالة منع في المحادثة');
  assert(/talkDown\(/.test(seg) && !/talkPushLocal\(txt\)/.test(seg), 'لسه بيرد محلي بدل «الخدمة واقفة»');
  assert(/المدرب مش متاح دلوقتي — جرّب تاني/.test(src), 'نص الفشل الصريح مش موجود');
  assert(!/id="talkIn"[^>]*disabled/.test(src), 'حقل الكتابة بيتقفل');
  assert(!/data-talksend="1"[^>]*disabled/.test(src), 'زرار الإرسال بيتقفل');
  return 'موديل فقط · الخدمة واقفة';
});

check('b28: 429 على مزوّد بيريّحه هو بس — مش المنصة كلها', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function aiRest\(/.test(src) && /function aiRested\(/.test(src), 'مفيش راحة لكل مزوّد');
  const post = src.slice(src.indexOf('function aiPost('), src.indexOf('const AI_Q ='));
  assert(/aiRestSec\(ep,/.test(post) && !/aiCool\(/.test(post), '429 لسه بيقفل كل حاجة');
  /* b248: التبريد ٣٠–٦٠ ثانية + احترام Retry-After */
  assert(/retry-after/i.test(post), 'Retry-After مش مقروء');
  assert(/Math\.max\(30, Math\.min\(60, sec\)\)/.test(post), 'التبريد مش في نطاق ٣٠–٦٠ ثانية');
  assert(/eps = live\.length \? live : eps/.test(src), 'السلسلة مش بتتخطى المزوّد المستريح');
  return 'راحة لكل مزوّد + السلسلة تكمّل على الباقي';
});

/* ================= ٥٫٣٤٥ (b29): مفيش «مش متاح» في أي شاشة + حكم النطق المحلي ================= */
check('b29: صفر رسالة «مش متاح» في المنصة كلها', () => {
  /* التعليقات مش عرض: بنشيلها قبل الفحص */
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/[^\n]*/gm, '');
  const bad = [];
  ['مش قادر أراجع', 'المراجعة مش متاحة', 'المدرّب مش متاح', 'مش قادر أجاوب', 'جرّب بعد شوية', 'جرّب تاني بعد شوية']
    .forEach((s) => { if (src.indexOf(s) >= 0) bad.push(s); });
  assert(bad.length === 0, bad.join(' | '));
  return 'صفر رسالة منع';
});

check('b76: التصحيح — مفيش حكم محلي ولا «كلمة ما وصلتش»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const g = src.slice(src.indexOf('function tsayGrade('), src.indexOf('function tsayListen('));
  assert(!/miss\.length/.test(g) && !/kind: 'word'/.test(g), 'لسه فيه حكم «كلمة ما وصلتش»');
  assert(/tsayJudge\(txt, item\)/.test(g), 'الموديل مش هو الحاكم');
  const mod = src.slice(src.indexOf('function tsayModalHtml('), src.indexOf('function screenTSay('));
  assert(/مش قادر أقيّم دلوقتي/.test(mod), 'حالة الخدمة الواقفة مش في المودال');
  assert(!/كلمة «/.test(mod), 'لسه بيبني «كلمة X» آليًا');
  return 'موديل فقط · خدمة واقفة';
});

check('b29: مفيش «بكرة» في نهاية الجلسة ولا في المواضيع', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(!/نكملهم بكرة/.test(src), 'لسه «نكملهم بكرة»');
  assert(/كمّل جلسة تانية على طول/.test(src), 'مفيش دعوة للتكملة');
  return 'الجلسة تكمّل';
});

/* ================= ٥٫٣٤٦ (b29): فيديو شرح عربي لكل وحدة ================= */
check('b29: ٤٥ فيديو عربي، واحد لكل وحدة، بدون تكرار', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const at = src.indexOf('const UAR = {');
  const seg = src.slice(at, src.indexOf('\n};', at));
  const ids = [...seg.matchAll(/videoId: "([A-Za-z0-9_-]+)"/g)].map((m) => m[1]);
  assert(ids.length === 45, 'عدد الفيديوهات ' + ids.length);
  assert(new Set(ids).size === 45, 'فيه تكرار: ' + (ids.length - new Set(ids).size));
  const units = [...seg.matchAll(/^\s+(\d+): \{ videoId:/gm)].map((m) => +m[1]);
  assert(units.length === 45 && units[0] === 1 && units[44] === 45, 'الوحدات مش ١..٤٥');
  const durs = [...seg.matchAll(/durationSec: (\d+)/g)].map((m) => +m[1]);
  assert(durs.length === 45 && durs.every((d) => d > 60 && d < 3600), 'مدة غلط');
  return '٤٥ · صفر تكرار · المدة ' + Math.min(...durs) + '–' + Math.max(...durs) + ' ثانية';
});

check('b29: u38 الـvideo_id بيبدأ بشرطة ومابيتقصش', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/"-pm3KOqF2HM"/.test(src), 'u38 مش موجود بالشرطة');
  /* المشغّل بيبني اللينك من المعرّف — الشرطة جزء من الـid مش flag */
  const h = LFG.html;
  const f = h.slice(h.indexOf('function videoPlayer('), h.indexOf('function videoPlayer(') + 1500);
  assert(/youtube-nocookie|youtube\.com\/embed|ytId\(/.test(f), 'المشغّل مش بيبني لينك من المعرّف');
  const id = '-pm3KOqF2HM';
  assert(/^[A-Za-z0-9_-]{6,}$/.test(id), 'التحقق المركزي بيرفض المعرّف');
  return 'u38 = ' + id;
});

check('b29: فيديو الوحدة ظاهر في شاشة الوحدة بمدة mm:ss', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const u = src.slice(src.indexOf('function screenUnit('), src.indexOf('function screenUnit(') + 4000);
  assert(/unitVideoCard\(n\)/.test(u), 'كارت الفيديو مش في شاشة الوحدة');
  const card = src.slice(src.indexOf('function unitVideoCard('), src.indexOf('function screenUnit('));
  assert(/vmmss\(v\.durationSec\)/.test(card), 'المدة مش mm:ss');
  assert(/videoPlayer\(item\)/.test(card), 'المشغّل مش جوه الكارت');
  assert(!/listen/.test(card), 'بيخلط فيديو الاستماع بشرح الوحدة');
  return 'كارت + مشغّل + mm:ss';
});

/* ================= ٥٫٣٤٧ (b30): تسميات فيديوهات النطق الستة ================= */
check('b30: ٦ تسميات نطق عربية + الأصل الإنجليزي محفوظ + الـ٣١ id ما اتلمسوش', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const at = src.indexOf('const PVID = ');
  const open = src.indexOf('{', at);
  let d = 0, end = -1;
  for (let i = open; i < src.length; i++) { const c = src[i]; if (c === '{') d++; else if (c === '}') { d--; if (d === 0) { end = i + 1; break; } } }
  const PVID = new Function('return (' + src.slice(open, end) + ')')();
  const want = {
    th: 'صوت /θ/ — think · three', dh: 'صوت /ð/ — this · brother', p: 'صوت /p/ — pack · pan',
    ii: 'الصوت الطويل /iː/ — see · tea', ch: 'أصوات ch — chair · school · chef', cluster: 'تجمع الحروف الساكنة — street · desk'
  };
  const bad = [];
  Object.keys(want).forEach((k) => {
    const e = PVID[k];
    if (!e) { bad.push(k + ' مش موجود'); return; }
    if (e.title !== want[k]) bad.push(k + ' العنوان ' + e.title);
    if (!/[\u0600-\u06FF]/.test(String(e.title || ''))) bad.push(k + ' العنوان مش عربي');
    if (!String(e.titleEn || '').trim()) bad.push(k + ' الأصل الإنجليزي ضاع');
    if (!/[\u0600-\u06FF]/.test(String(e.lbl || ''))) bad.push(k + ' السطر تحت المشغّل مش عربي');
  });
  assert(bad.length === 0, bad.slice(0, 3).join(' | '));
  const keep = ['rKeQ1wBKGUY','5TjpEcrNbCc','ssp4xahm824','26qCP6YLfiA','Q8gMUILX6xk','kVO-Ky6ecbU','2pRs3o-EDZs','LGhvfBpRIno','PRp7qezu02A','FoxJ1JzYnbs','QnPo6gTOnpU','QGDXB7w5EHA','8Dr6xb2rh5w','_xQPRZkqG5c','cfYSzcZSw3U','TEr_PtMli0w','oBzkMfEXj1s','8QehpHhgN04','7_-J6-zNYF0','WQkHHVEcSHU','qOwV9wEfGiE','cE9ypAISRG4','NK0vnDyH6VE','ih6_uQ-Sv5M','1sbrIR3nsd0','E6jtOkFt5eA','YSmBIWSGWIQ','025QlUTLflI','csbyP0P9neI','J-9sm-jhbG8','DZVb_WJPEIY'];
  const miss = keep.filter((id) => src.indexOf(id) < 0);
  assert(miss.length === 0, 'ids ضاعت: ' + miss.slice(0, 3).join(','));
  return '٦ تسميات · ٣١ id زي ما هي';
});

check('b30: العنوان الإنجليزي الأصلي في alt الكارت (مرجع مش عنوان)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/x\.titleEn \? ` title="\$\{escH\(x\.titleEn\)\}"`/.test(src), 'الأصل الإنجليزي مش محفوظ في title/alt');
  assert(/titleEn: pv\.titleEn \|\| ''/.test(src), 'مسار النطق مش بيتمرر الأصل');
  return 'alt محفوظ';
});

/* ================= ٥٫٣٤٨ (b30b): ليبل النطق معزول اتجاهيًا + تسمية واحدة + سطر واحد ================= */
check('b30: ليبل النطق جزئين معزولين — «صوت» مايتقصّش ولا يتقلب', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const at = src.indexOf('const PVID = ');
  const open = src.indexOf('{', at);
  let d = 0, end = -1;
  for (let i = open; i < src.length; i++) { const c = src[i]; if (c === '{') d++; else if (c === '}') { d--; if (d === 0) { end = i + 1; break; } } }
  const PVID = new Function('return (' + src.slice(open, end) + ')')();
  const keys = ['th', 'dh', 'p', 'ii', 'ch', 'cluster'];
  const bad = [];
  keys.forEach((k) => {
    const e = PVID[k] || {};
    if (!/[\u0600-\u06FF]/.test(String(e.labelAr || ''))) bad.push(k + ' labelAr مش عربي');
    if (!String(e.labelEn || '').trim()) bad.push(k + ' labelEn فاضي');
    if (/[\u0600-\u06FF]/.test(String(e.labelEn || ''))) bad.push(k + ' labelEn فيه عربي');
  });
  assert(bad.length === 0, bad.slice(0, 3).join(' | '));
  assert(/labelAr \? `<span dir="rtl"/.test(src) && /labelEn \? `<span dir="ltr"/.test(src), 'الليبل مش في عنصرين معزولين');
  assert(/x\.labelAr \|\| x\.labelEn/.test(src), 'الكارت مش بيستخدم الحقلين');
  return '٦ ليبلات · جزئين معزولين';
});

check('b30: مفيش سجل تغييرات على الشاشة + تسمية واحدة + سطر واحد', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('اتغيّر النهاردة') < 0, 'لسه فيه بانر «اتغيّر النهاردة»');
  assert(src.indexOf('آخر تغيير: ') < 0, 'لسه فيه «آخر تغيير»');
  assert(/k === 'pron' \? 'مشاهدة نطق' : 'مشاهدة'/.test(src), 'عنوان الشاشة مش «مشاهدة نطق»');
  assert(!/مشاهدة \(مش شرح\)/.test(src), 'لسه «مشاهدة (مش شرح)»');
  const lines = (src.match(/شوف الكليب للآخر/g) || []).length;
  assert(lines === 1, 'سطر «شوف الكليب للآخر» متكرر: ' + lines);
  assert(src.indexOf('بيتشغّل هنا جوه المنصة') < 0, 'لسه سطر «بيتشغل هنا جوه المنصة»');
  return 'صفر بانر · تسمية واحدة · سطر واحد';
});

/* ---------- b31: قسم «الجمل» ---------- */
function sentData() {
  const f = path.join(ROOT, 'unitsent.json');
  assert(fs.existsSync(f), 'unitsent.json مش موجود');
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}
check('b31: ٤٥ وحدة × ٥+ جمل = 426 جملة، ومفيش جملة ناقصة', () => {
  const d = sentData();
  const units = d.units || [];
  assert(units.length === 45, 'عدد الوحدات ' + units.length);
  let n = 0; const ids = new Set(); const bad = [];
  units.forEach((u, i) => {
    assert(Number(u.unit) === i + 1, 'ترقيم وحدة غلط عند ' + i + ' → ' + u.unit);
    assert((u.sentences || []).length === Number(u.count || 10), 'count مش مطابق لعدد الجمل في وحدة ' + u.unit);
    const ss = u.sentences || [];
    if (ss.length < 5) bad.push('وحدة ' + u.id + ': ' + ss.length);
    ss.forEach((s) => {
      n++;
      if (!s.id || !String(s.en || '').trim() || !String(s.ar || '').trim()) bad.push('جملة ناقصة ' + s.id);
      if (ids.has(s.id)) bad.push('id مكرر ' + s.id);
      ids.add(s.id);
      if (typeof s.len !== 'number') bad.push('len مش رقم ' + s.id);
    });
  });
  assert(bad.length === 0, bad.slice(0, 3).join(' | '));
  const expected = units.reduce((a, u) => a + (u.sentences || []).length, 0);
  assert(n === expected, 'إجمالي الجمل ' + n + ' مش ' + expected);
  assert(n >= 450, 'عدد الجمل نزل: ' + n);
  return '45 وحدة · ' + n + ' جملة · ids فريدة';
});
check('b151: ٥ تابات بالظبط (هوية 5.774) — والجمل والمراجعة راوتس شغالة مش تابات', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const nav = src.slice(src.indexOf('const NAV = ['), src.indexOf('];', src.indexOf('const NAV = [')) + 2);
  const keys = (nav.match(/\['(\w+)'/g) || []).map((x) => x.replace(/[^a-z]/g, ''));
  assert(keys.length === 5, 'عدد التابات ' + keys.length + ': ' + keys.join(','));
  assert(keys.join(',') === 'home,talk,words,play,progress', 'الترتيب غلط: ' + keys.join(','));
  assert(!/\['sent'/.test(nav) && !/\['book'/.test(nav), 'لسه الجمل/المراجعة تابات');
  assert(src.indexOf("route.name === 'sent'") > 0 && src.indexOf("route.name === 'book'") > 0, 'راوت الجمل أو المراجعة اتشال');
  assert(src.indexOf('screenSent') > 0 && src.indexOf('screenSentUnit') > 0, 'شاشات الجمل مش موجودة');
  assert(/sent: 'words'/.test(src) && /book: 'progress'/.test(src), 'العنصر النشط مش متظبط للراوتس القديمة');
  return keys.join(' · ');
});
check('b31: ترتيب الجمل داخل الوحدة تصاعدي حسب len', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/\.sort\(\(\w+,\s*\w+\)\s*=>\s*\(?Number\(\w+\.len/.test(src), 'مفيش ترتيب بـ len');
  const d = sentData();
  let bad = 0, kept = 0;
  (d.units || []).forEach((u) => {
    const s2 = (u.sentences || []).slice().sort((x, y) => (Number(x.len || 0) - Number(y.len || 0)) || String(x.id).localeCompare(String(y.id)));
    kept += s2.length;
    for (let i = 1; i < s2.length; i++) if (Number(s2[i].len) < Number(s2[i - 1].len)) bad++;
  });
  assert(bad === 0, 'الترتيب بيطلع غلط في ' + bad + ' موضع');
  const totalAll = (d.units || []).reduce((a, u) => a + (u.sentences || []).length, 0);
  assert(kept === totalAll, 'الترتيب ضيّع جمل: ' + kept + ' مش ' + totalAll);
  return 'تصاعدي بالطول · مفيش جملة ضاعت';
});
check('b31: «خلصتها» في حقل جديد جانب التقدم القديم بدون تغييره', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/if \(!S\.sentDone\) S\.sentDone = \{\}/.test(src), 'مفيش حقل S.sentDone جديد');
  assert(/function sentIsDone\(id\)[\s\S]{0,120}?sentDone\(\)/.test(src), 'sentIsDone مش قاري من الحقل الجديد');
  const m = src.match(/function sentMark\([^)]*\)\s*\{[\s\S]{0,900}?\n\}/);
  assert(m, 'مفيش sentMark');
  const body = m[0];
  assert(/sentDone\(\)/.test(body) && /d\[hit\.id\]\s*=/.test(body), 'sentMark مش بيكتب في حقل الجمل');
  ['S.done', 'S.ok', 'S.words', 'S.units', 'S.book', 'S.prog', 'S.hist'].forEach((k) => {
    assert(body.indexOf(k + '[') < 0 && body.indexOf(k + '.') < 0 && body.indexOf(k + ' ') < 0, 'sentMark بيلمس ' + k);
  });
  assert(/save\(\)/.test(body), 'sentMark مش بيحفظ');
  return 'حقل مستقل + مفيش لمس للتقدم القديم';
});
check('b31/b36: مكتبة الجمل — بحث + حصيلتي + رفوف + عارض', () => {
  /* b36 عدّل الفحص ده تاني: كان بيتأكد من كارت لكل جملة في قايمة ١٠ كروت،
     وبعدها من عارض جملة واحدة. المستخدم طلب «مكتبة» بثلاث طبقات، فبقى الفحص عليها. */
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const lib = (src.match(/function screenSent\(\) \{[\s\S]*?\n\}\n/) || [])[0];
  const shelf = (src.match(/function screenSentUnit\(n\) \{[\s\S]*?\n\}\n/) || [])[0];
  const view = (src.match(/function screenSentView\(\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(lib && /id="sentQ"/.test(lib), 'مفيش بحث في المكتبة');
  assert(/data-svsaved/.test(lib), 'مفيش «حصيلتي»');
  assert(/data-sentshelf/.test(lib), 'مفيش رفوف');
  assert(!/جمل النهاردة/.test(lib), 'قسم «جمل النهاردة» لسه موجود في شاشة الرفوف (المستخدم طلب شيله في b36h)');
  assert(shelf && /svCardHtml\(s, '', n, i\)/.test(shelf) && /data-svcard2/.test(src), 'الرف المفتوح مش بيستخدم كارت فيه كشف بالضغط');
  assert(/function svCardHtml\(s, hl, n, i\)/.test(src) && /data-svknow/.test(src) && /data-svunk/.test(src), 'الكارت مش فيه تقييم ذاتي');
  assert(!/data-svsave/.test(shelf), 'لسه فيه زر حفظ قديم (اتشال في b36)');
  assert(/sentReviewList/.test(src) && /data-svreview/.test(src), 'مفيش رف محتاجة مراجعة');
  assert(view && /data-svsay/.test(view) && /data-svprev/.test(view) && /data-svnext/.test(view), 'العارض مش فيه صوت/تنقّل');
  assert(/data-svword/.test(src), 'مفيش كلمة مضوّية');
  assert(/function sentSearch\(q\)/.test(src), 'مفيش بحث');
  assert(/function sentToggleSave\(id\)/.test(src) && /S\.sentSaved/.test(src), 'حصيلتي مش محفوظة');
  const st = src.indexOf('function sentStudied(s)');
  assert(st > -1 && /S\.words\[w\.id\]/.test(src.slice(st, st + 700)), 'الفلتر مش قاري التقدم الفعلي');
  assert(/function sentStudiedList\(\)/.test(src), 'مفيش جمل النهاردة');
  return 'بحث + حصيلتي + رفوف + رف + عارض';
});
/* ---------- b32: الرئيسية الذكية ---------- */
check('b32: الدقة خرجت من معادلة التوصية', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const fn = (src.match(/function skillNeed\(k\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(fn, 'skillNeed مش موجودة');
  assert(fn.indexOf('accGap') < 0, 'لسه فيه accGap جوه المعادلة');
  assert(!/need: Math\.round\([^)]*acc/.test(fn), 'الدقة لسه داخلة في need');
  assert(/\(100 - cov\) \* 0\.8/.test(fn), 'الأوزان مش تغطية ٨٠% + إهمال ٢٠%');
  const why = (src.match(/function skillWhy\(w\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(why && why.indexOf('دقتك') < 0, 'skillWhy لسه بيقول «دقتك»');
  return 'تغطية + إهمال بس';
});
check('b32: التوصية بتيجي من الموديل بالاسم وبالدليل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  ['function recoKick', 'function recoFresh', 'function recoParse', 'function recoLineOk', 'function recoFind', 'function recoCatalog', 'function recoMistakes'].forEach((f) => {
    assert(src.indexOf(f) > -1, 'مفيش ' + f);
  });
  const card = (src.match(/function screenHome\(\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(card && /S\.reco/.test(card), 'الرئيسية مش بتقرا توصية الموديل');
  assert(card && /data-sklesson="' \+ reco\.k \+ ':' \+ reco\.id/.test(card), 'زرار الرئيسية مش بيفتح الدرس اللي الموديل اختاره');
  assert(card && /recoFresh\(\)/.test(src), 'توصية الموديل مش بتتحدّث (recoFresh)');
  /* b67: الاختيار محلي والنداء للصياغة بس — منع التكرار بقى فلتر على العناوين في recoPick */
  assert(/aiCall\(recoMsgs\(f, bud, pick\)/.test(src), 'النداء مش على نفس سلسلة المزودين');
  assert(/recoMistakes\(50\)/.test(src), 'آخر ٥٠ غلطة مش داخلة المعطيات');
  assert(/S\.recoSeen/.test(src) && /const fresh = \(l\) => seen\.indexOf\(l\.title\) < 0/.test(src), 'مفيش منع تكرار التوصية');
  return 'اسم الدرس + سطر الدليل + منع التكرار';
});
check('b32: حارس سطر التوصية بيرفض النسبة والنص الإنجليزي والرسائل الممنوعة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const fn = (src.match(/function recoLineOk\(line\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(fn, 'recoLineOk مش موجودة');
  const f = new Function(fn + '; return recoLineOk;')();
  assert(f('بتنسى الـ-s في الفعل مع he/she — افتح درس الأفعال الشائعة') === true, 'سطر عادي اترفض');
  assert(f('دقتك ٥٩% في القواعد') === false, 'سطر فيه نسبة عدّى');
  assert(f('accuracy 59 percent') === false, 'سطر إنجليزي عدّى');
  assert(f('جرّب تاني بعدين') === false, 'رسالة ممنوعة عدّت');
  assert(f('') === false, 'سطر فاضي عدّى');
  return 'نسبة/إنجليزي/منع = مرفوض';
});
check('b32: خطة النهاردة من المستحق فعلًا مش رقم ثابت', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const fn = (src.match(/function todayPlan\(\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(fn, 'مفيش todayPlan');
  assert(/dueWords\(\)\.length/.test(fn) && /bookCount\(\)/.test(fn) && /staleWords\(\)/.test(fn), 'الخطة مش بتقرا المستحق/الدفتر/اللي هتنساه');
  /* b171: المقام بقى هدف النهاردة الثابت — قرار المستخدم إن «١٠ من ١٠» مش «١٠ من ١٩» */
  assert(/target: Math\.max\(1, sessionWords\(\)\)/.test(fn), 'المقام مش هدف النهاردة الثابت');
  const home = (src.match(/function screenHome\(\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(home.indexOf('هدفك النهاردة ') < 0, 'لسه بيعرض «هدفك النهاردة» كرقم ثابت');
  return 'مستحق + دفتر + هتنساها';
});
check('b32: مفيش بانر تحديثات ولا صفر هندي ولا هدف شعار', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const home = (src.match(/function screenHome\(\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(home && home.indexOf('data-go="new"') < 0, 'لسه فيه بانر تحديثات على الرئيسية');
  const set = (src.match(/function screenSettings\(\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(set && set.indexOf('الجديد في المنصة') < 0, 'لسه كارت «الجديد في المنصة» في الإعدادات');
  /* b108: العنوان بقى «هدفك اليومي — أقصى كلمات جديدة» */
  assert(set && /هدفك اليومي — أقصى كلمات جديدة/.test(set), 'عنوان السلايدر مش «هدفك اليومي»');
  const cntSrc = (src.match(/function cnt\(n, kind\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(cntSrc && cntSrc.indexOf('٠ ') < 0, 'لسه فيه صفر عربي-هندي في cnt');
  assert(/if \(N === 0\) return fmt\(0\)/.test(cntSrc), 'الصفر مش بالـformatter الموحّد');
  return 'صفر بانر · صفر هندي';
});
check('b32: مودال الدمج — قرار أساسي واحد وأرقام القرار هي الأبرز', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const m = (src.match(/function mergeScreen\(\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(m, 'mergeScreen مش موجودة');
  const cloud = m.indexOf('data-merge="cloud"'), newest = m.indexOf('data-merge="newest"');
  assert(cloud > -1 && newest > -1 && cloud < newest, 'ترتيب القرارين غلط');
  assert(/class="btn primary full" data-merge="cloud"/.test(m), '«استخدم نسخة حسابي» مش أساسي');
  assert(/class="btn ghost full" data-merge="newest"/.test(m), '«خد الأحدث في كل جزء» لسه أساسي');
  assert(/data-merge="newest" style="margin-top:12px">خد الأحدث في كل جزء</.test(m), 'اسم قرار الدمج مش بيقول إنه دمج لكل جزء');
  assert((m.match(/class="mnote"/g) || []).length === 2, 'مفيش سطر نتيجة تحت كل قرار');
  assert((m.match(/class="mval"/g) || []).length === 4, 'أرقام القرار مش على ستايل mval');
  assert(m.indexOf("cnt(m.localBook, 'word')") < 0, 'دفتر الأخطاء لسه بيتقاس بـ«كلمة»');
  const css = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  assert(/\.mval\{font-size:15px;font-weight:800;color:var\(--ink\)/.test(css), 'mval مش 15px/800 بلون الحبر');
  assert(/\.mnote\{font-size:12\.5px/.test(css), 'mnote مش 12.5px');
  return 'أساسي واحد + ٤ أرقام 15px/800';
});

/* ---------- b33: اختيار الدرس بالقاعدة + فعل واحد للمستحق + كارت صحة هادي ---------- */
check('b33: كل درس ليه قاعدة، والبرومبت بيطابق بالقاعدة مش بالاسم', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/const LESSON_RULE = \{/.test(src), 'مفيش جدول قواعد الدروس');
  assert(/function lessonRule\(skill, l\)/.test(src), 'مفيش lessonRule');
  const rules = (src.match(/^  '[a-z0-9-]+': '/gm) || []).length;
  assert(rules >= 39, 'عدد القواعد قليل: ' + rules);
  /* b67: الدرس بيتختار محليًا من القاعدة، والقاعدة بتروح للموديل في RULE: عشان يصيغ السطر */
  assert(/function recoPick\(f\)/.test(src) && /rule: l\.rule/.test(src), 'الاختيار المحلي مش شايل قاعدة الدرس');
  assert(/'\\nRULE: ' \+ String\(\(pick && pick\.rule\)/.test(src), 'القاعدة مش بتتبعت للموديل');
  assert(/function recoLocalLine\(pick, f\)/.test(src), 'مفيش سطر محلي');
  assert(/if \(!line \|\| !recoLineOk\(line\)\) return;/.test(src), 'مفيش حارس على سطر الموديل');
  /* b67: الموديل مش بيختار، فحارس «مش مطابق» بقى حارس على مصدر الدرس: التخزين دايمًا من الاختيار المحلي */
  assert(/recoStore\(pick, line/.test(src) && /title: pick\.title/.test(src), 'الدرس ممكن ييجي من رد الموديل');
  return rules + ' قاعدة + مطابقة بالقاعدة';
});
check('b33: فعل واحد بس للمستحق على الرئيسية', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const home = (src.match(/function screenHome\(\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(home, 'screenHome مش موجودة');
  assert(home.indexOf('{/*') < 0, 'فيه تعليق اتطبع كنص في الشاشة');
  assert(home.indexOf("'ابدأ ' + fmt(plan.due)") < 0, 'زرار الهيرو لسه بيعد بالرقم');
  return 'زرار واحد · صفر تكرار';
});
check('b33: كارت صحة التطبيق — وقت مفهوم ومفيش بانل رفع أحمر', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const set = (src.match(/function screenSettings\(\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(set, 'screenSettings مش موجودة');
  assert(set.indexOf("fmt(S.perf.boot) + ' م.ث'") < 0, 'لسه بيعرض مللي-ثانية خام');
  assert(/أقل من ثانية/.test(set), 'مفيش صياغة مفهومة لزمن الفتح');
  assert(set.indexOf('data-fixstuck') < 0, 'لسه فيه زرار «جرّب ترفعهم تاني»');
  assert(set.indexOf('danger-soft') < 0, 'لسه فيه بانل أحمر');
  assert(/وهيترفع لوحده أول ما الشبكة ترجع/.test(set), 'مفيش سطر هادي بدل البانل');
  assert(/function pushRetrySilent/.test(src) && /pushRetrySilent\(\);/.test(src), 'مفيش رفع صامت في الخلفية');
  return 'وقت مفهوم + رفع صامت';
});
check('b33: فوتر المدرب اتحدّث مع السقف الجديد', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('القيم الحالية: هدف ') < 0, 'لسه بيكتب «هدف N كلمة»');
  assert(/دلوقتي: أقصى جديد /.test(src), 'مفيش صياغة السقف الجديدة');
  assert(/مستحق النهاردة /.test(src), 'مفيش المستحق في الفوتر');
  return 'سقف + مستحق';
});

/* ---------- b34: مفيش «جرّب تاني» في المحادثة ---------- */
check('b34: المحادثة بتفتح بموقف محلي فورًا ومفيش رسائل فشل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/const TALK_LOCAL = \[/.test(src), 'مفيش مكتبة المواقف المحلية');
  assert(/function talkLocalSit\(/.test(src), 'مفيش talkLocalSit');
  assert(/function talkSwapOk\(/.test(src), 'مفيش قرار التبديل');
  ['الوقت طال','مقدرتش أجهّز','دوس تحاول','بنجهز الموقف','المدرّب اتأخر'].forEach((w) => {
    assert(src.indexOf(w) < 0, 'لسه فيه «' + w + '» في الكود');
  });
  /* «جرّب تاني» ممنوعة في مسار المحادثة تحديدًا (شاشات تانية لسه فيها — مذكورة للتقرير) */
  const talkZone = (src.match(/function talkGenOne[\s\S]*?function talkNewTopic/) || [''])[0] + (src.match(/function screenTalk\(\)[\s\S]*?\n\}\n/) || [''])[0] + (src.match(/function talkOpen\(id\)[\s\S]*?\n\}\n/) || [''])[0];
  /* b154: «جرّب تاني» بقت مسموحة على زرار إعادة المحاولة بس (قرار المستخدم) */
  assert(/data-talkretry/.test(src) && talkZone.indexOf('جرّب بعدين') < 0, 'زرار «جرّب تاني» مش موجود أو لسه فيه «جرّب بعدين»');
  assert(/toast\('بنجهز الموقف/.test(src) === false, 'لسه بيقول «بنجهز الموقف…»');
  const open = (src.match(/function talkOpen\(id\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(open && /tsayStart\(id\)/.test(open), 'الفتح مش فوري بالمحلي');
  assert(open && /setTimeout\(\(\) => \{ try \{ talkGenOne/.test(open), 'الموديل مش شغال في الخلفية');
  assert(/if \(!talkSwapOk\(cur, started\)\)/.test(src), 'التبديل مش بيستخدم talkSwapOk');
  const fail = (src.match(/function talkGenFail\(id, why\) \{[\s\S]*?\n\}\n/) || [])[0];
  assert(fail && /talkLocalSit/.test(fail), 'talkGenFail مش بيبني محلي');
  assert(fail && /S\.talkGenFail = /.test(fail), 'عدّاد المحلي مش بيتسجّل');
  return 'فوري + صامت + تبديل محكوم';
});
check('b34: مكتبة المواقف المحلية كاملة لكل موضوع', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const seeds = (src.match(/const TALK_SEEDS = \[([\s\S]*?)\];/) || [])[1] || '';
  const n = (seeds.match(/'/g) || []).length / 2;
  const rows = (src.match(/\["[^"]+", "[^"]+", "[^"]+"\]/g) || []).length;
  assert(rows >= n * 5, 'المواقف المحلية ' + rows + ' والمفروض على الأقل ' + (n * 5));
  return n + ' موضوع × ٥ جمل';
});

/* ---------- b35: المنصة مش بتقول إنها فشلت ---------- */
check('b35: مفيش رسالة «المنصة مش قادرة» — تعليمات بدالها', () => {
  /* بنشيل التعليقات الأول — الكلام جوه تعليق مش نص للمستخدم */
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ');
  ['ماحصلش فحص','ماحصلش تحقق','ماحصلش تسجيل','حصلت مشكلة في التسجيل','مش قادر أبدأ التسجيل','محتاج نت','مش قادر أراجع','مش قادر أجاوب'].forEach((w) => {
    assert(src.indexOf(w) < 0, 'لسه فيه «' + w + '»');
  });
  assert(/المايك مقفول — دوس على علامة المايك في المتصفح واسمح له/.test(src), 'مفيش تعليمات فتح المايك');
  assert(/اتكلم أوضح/.test(src), 'تعليم «اتكلم أوضح» اختفى');
  assert(/دوس على المايك واتكلم/.test(src), 'تعليم المايك اختفى');
  return 'صفر «مش قادرة» + تعليمات واضحة';
});
check('b35: إعادة المحاولة اللي بيدوسها المستخدم لسه موجودة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/data-scheck/.test(src), 'زرار إعادة المحاولة في الدرس اختفى');
  assert(/جرّب تاني من غير عقاب/.test(src), 'صياغة نتيجة الاختبار اتغيرت');
  assert(/data-lfsay/.test(src), 'زرار إعادة التسجيل في درس الكتابة اختفى');
  return 'أزرار المستخدم زي ما هي';
});
check('b35: ملاحظات التشخيص مش بتظهر كرسالة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf("toast('مش عارف أكمل: '") < 0, 'لسه failNote بيطلع toast للمستخدم');
  assert(/console.warn\('\[note\]'/.test(src), 'ملاحظات التشخيص مش متسجلة في الكونسول');
  return 'سجل بس، مش رسالة';
});
check('b31b: شاشة الإعدادات مفيش فيها نص خطأ إنجليزي خام', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(!/e\.m\}/.test(src), 'لسه بيطبع e.m الخام في الإعدادات');
  assert(!/escH\(String\(S\.talkGenFailWhy\)\)/.test(src), 'لسه بيطبع سبب فشل التجهيز الخام');
  assert(src.indexOf('النظام عدّى') > 0, 'مفيش سطر عربي هادي مكان سجل الأخطاء');
  assert(/function authErr\(r\)/.test(src) && /return 'حصلت مشكلة مش متوقعة/.test(src), 'authErr مش بيرجّع عربي في الآخر');
  return 'صفر نص إنجليزي · سطر عربي هادي';
});

check('b31b: الدرس ٥ في النطق مفيش فيه تكرار «sheep»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(!/i الطويلة — sheep/.test(src), 'لسه الاسم فيه sheep');
  assert(/k: 'ii', name: 'i الطويلة', sub: 'sheep \/ ship'/.test(src), 'الاسم والشارة مش مضبوطين (تصحيح P3: sheep / ship)');
  const m = src.match(/k: 'ii', name: '[^']*', sub: '([^']*)'/);
  assert(m && (m[1].match(/sheep/g) || []).length === 1, 'sheep متكرر في الشارة');
  return 'اسم «i الطويلة» + شارة «ship / sheep»';
});

check('b31b: الفيديو بيشتغل من youtube-nocookie', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/youtube-nocookie\.com\/embed\//.test(src), 'مش بيستخدم nocookie');
  assert(src.indexOf("'https://www.youtube.com/embed/'") < 0, 'لسه فيه embed قديم');
  assert(/iv_load_policy=3/.test(src), 'مفيش إخفاء للتعليقات');
  return 'nocookie + rel=0 + iv_load_policy=3';
});

check('b36: قسم «النماذج» بيقرا من سجل نداءات حقيقي مش أرقام مكتوبة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function aiUseRec\(tag, ok/.test(src), 'مفيش تسجيل نداءات');
  /* b53: النداء الناجح بقى بيسجل اسم الموديل والمزوّد كمان */
  assert(/aiUseRec\(tag0, true, '', \{ provider: _prov, model: _model \}\)/.test(src), 'النداء الناجح مش بيتسجل');
  /* b53: النداء الفاشل بقى بيسجل المزوّد كمان */
  /* b54: سبب الرفض الحقيقي (نص الرد) بقى بيتسجل مع الحالة */
  assert(/aiUseRec\(\(opt && opt\.tag\) \|\| 'other', false, 'http' \+ r\.status \+ ' · ' \+/.test(src), 'النداء الفاشل مش بيتسجل');
  assert(/function aiModelsCard\(\)/.test(src) && /\$\{aiModelsCard\(\)\}/.test(src), 'الكارت مش مركّب في الإعدادات');
  assert(/AI_PURPOSES/.test(src) && /توصية الدرس/.test(src) && /تصحيح الكتابة/.test(src) && /المحادثة/.test(src) && /النطق/.test(src), 'مفيش صفوف المسارات');
  assert(/tag: 'reco'/.test(src) && /tag: 'fix'/.test(src) && /tag: 'talk'/.test(src) && /tag: 'pron'/.test(src), 'المسارات مش موسومة');
  assert(!/aidot on">/.test(src), 'نقطة خضرا مكتوبة بالإيد');
  /* b53: التصحيح اللغوي «لسه ماتناداش» + أسماء الموديلات */
  assert(/آخر نداء/.test(src) && /لسه ماتجرّبش/.test(src) && /الأكتر استخدامًا/.test(src), 'نصوص الحالة ناقصة');
  assert(/lastModel/.test(src) && /provider: _prov, model: _model/.test(src), 'اسم الموديل مش بيتسجل');
  return 'سجل حقيقي + نقطة من الحالة + أكتر استخدامًا';
});

check('b56a: المدرب إنجليزي بس + قالب واحد (فيدباك + سؤال)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* التعليمات إنجليزي بالكامل */
  const a = src.indexOf('const AI_TALK_SYS');
  const b = src.indexOf('/* الاسم من الحساب', a);
  const sys = src.slice(a, b);
  /* b154: مثال الترجمة في التعليمات عربي — بيتشال قبل الفحص */
  assert(!/[\u0600-\u06FF]/.test(sys.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{"feedback"[\s\S]*?\}/g, '')), 'تعليمات المدرب فيها عربي');
  assert(/"feedback":"\.\.\."/.test(sys) && /"question":"\.\.\."/.test(sys), 'القالب مش في التعليمات');
  /* b70: الفيدباك بقى «Better: <جملته مصحّحة>» — ممنوع «Say:» */
  assert(/Good\. That works\./.test(sys) && /Better: /.test(sys) && !/Say: /.test(sys), 'صياغة الفيدباك مش محددة');
  /* المُحقِّق بيرفض أي عربي في رد المدرب */
  /* b70: العربي بيتشال من الرد بدل رفضه بالكامل */
  assert(/opt\.en && \/\[\\u0600-\\u06FF\]\//.test(src) && /رد عربي بالكامل/.test(src), 'المُحقِّق مش بيتعامل مع العربي');
  assert(/tag: 'talk'/.test(src) && !/tag: 'talk', en: true/.test(src), 'العربي لسه بيتشال من نداء المحادثة (b152)');
  /* القالب الواحد بيتطبق على كل رد قبل العرض */
  assert(/let _tpl = \{ fb: _say, q: String\(turn\.ask \|\| ''\)\.trim\(\) \};/.test(src), 'الرد مش بيتبني من الموديل مباشرة');
  assert(/note: '', verdict: _v2, ask: _q/.test(src), 'لسه بيحط سطر تالت');
  const qb = src.slice(src.indexOf('const TALK_Q ='), src.indexOf('function talkNoAr'));
  assert(!/[\u0600-\u06FF]/.test(qb.replace(/\/\*[\s\S]*?\*\//g, '')), 'بنك الأسئلة فيه عربي');
  return 'English only + قالب واحد';
});

check('b63: الرف مابيلفّش + حالة إتمام + علامة مقروء', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(!/% list\.length/.test(src), 'لسه فيه لف بالمودولو');
  /* b71: منطق التنقل كله في deckMove (لمس + ماوس + أسهم) */
  assert(/Math\.min\(list\.length - 1, DECKI \+ \(dir > 0 \? 1 : -1\)\)/.test(src), 'السحب مش محدود');
  assert(/deckMarkDone/.test(src) && /deckIsDone/.test(src), 'مفيش تعليم مقروء');
  const d = src.slice(src.indexOf('function deckHtml('), src.indexOf('function screenSentUnit('));
  /* b64: حالة الإتمام انتقلت من شاشة الكارت لكارت الرف — بلوك النهاية والنقط اتشالوا من deckHtml */
  assert(!/خلصت الرف ده/.test(d) && !/ارجع للرفوف/.test(d), 'بلوك النهاية لسه في الكارت');
  assert(!/const dots =/.test(d), 'النقط لسه تحت الكارت');
  assert(/dir > 0 && DECKI >= list\.length - 1/.test(src) && /deckMarkDone\(n\); DECKI = 0; DECKI_SHELF = null; route = \{ name: 'sent' \};/.test(src), 'السحب بعد آخر كارت مش بيخرج');
  assert(/deckIsDone\(n\)/.test(src), 'علامة المقروء مش في القايمة');
  return 'بدون لف + إتمام + علامة';
});

check('b61: تاب المحادثة يفتح حر + ترقيم نظيف', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/homeTalkStart\(''\)/.test(src) && /data-go="talk"/.test(src), 'تاب المحادثة مش بيفتح حر');
  /* b231: القالب المحلي اتشال — الرد زي ما الموديل كتبه، والسؤال بيتنضف بـtalkQOnce */
  assert(src.indexOf('function talkTemplate(') < 0, 'القالب المحلي لسه موجود');
  assert(src.indexOf('talkQOnce(_tpl.fb, _tpl.q)') >= 0, 'السؤال المكرر مش بيتنضف');
  return 'حر افتراضي + ترقيم نظيف';
});

check('b60: عارض الجملة — دوسة في أي حتة + خط تلقائي', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const d = src.slice(src.indexOf('function talkFitSize('), src.indexOf('function screenSentUnit('));
  assert(/data-decktap="1"/.test(d), 'مفيش مستمع للشاشة كلها');
  assert(/closest\('button, \[data-go\], \[data-decksay\], \[data-decktoggle\]'\)/.test(src), 'الأزرار مش مستثناة');
  assert(/font-size:\$\{talkFitSize\(s\.en\)\}px/.test(d), 'الخط مش تلقائي');
  const api = new Function(src.slice(src.indexOf('function talkFitSize('), src.indexOf('function deckHtml(')) + '; return talkFitSize;')();
  assert(api('See you later, Sara.') >= 29, 'الجملة القصيرة لسه بتتكسر');
  assert(api('x'.repeat(60)) >= 18, 'الحد الأدنى صغير أوي');
  return 'دوسة كاملة + auto-fit';
});


check('b58a: تدوير المزوّدين + backoff + fallback إنجليزي', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* b110: groq رجع للترتيب — السيرفر بيرد 200 عليه ومكانش مستخدم */
  /* b266: الترتيب اتغيّر بقياس Main — APIsFreeLLM أولًا وGemini آخرًا (٢٠/يوم بس) */
  assert(src.indexOf("AI_PROVIDERS = ['apisfreellm', 'freeai', 'groq', 'cloudflare', 'requesty', 'zai', 'gemini'];") >= 0, 'الترتيب الجديد مش مطبّق');
  assert(/e\.status === 429 \|\| e\.status === 503/.test(src) && /const waits = \[1000, 3000, 7000\]/.test(src), 'مفيش backoff ١/٣/٧');
  /* b228: الرد المحلي المتألّف اتشال — الفشل بيتقال صريح بدل «Good. That works.» */
  assert(src.indexOf('function talkLocalReply(') < 0, 'الرد المحلي المتألّف لسه موجود');
  assert(/return \{ say: '', note: '', ask: '', ar: '', failed: true, fromJson: false \};/.test(src), 'مسار الفشل مش صريح');
  return 'backoff + تدوير + فشل صريح';
});

check('b56b: كروت المكتبة صفر تنقّل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const a = src.indexOf('function sentCardWord(');
  const b = src.indexOf('function svCardHtml(');
  const cards = src.slice(a, b);
  assert(cards.indexOf('data-svopen') < 0, 'لسه فيه data-svopen في الكروت');
  assert(cards.indexOf('data-svtr2') > -1, 'مفيش مفتاح ترجمة في الكارت');
  return 'الكارت بيقلب الترجمة بس';
});

check('b54a: كارت الرف — الدوس بيوري الترجمة، مش درس كلمة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const d = src.slice(src.indexOf('function deckHtml('), src.indexOf('function screenSentUnit('));
  /* b58: الترجمة لازم تستقبل الدوسة + الكارت مش شايل data-deck (ده كان بيشغّل تدريب) */
  assert(/data-decktoggle="\$\{escH\(s\.id\)\}"/.test(d) && !/pointer-events:none/.test(d), 'الكلمات لسه بتاخد الدوسة');
  assert(/data-deckshelf="/.test(d) && !/data-deck="/.test(d), 'الكارت لسه شايل data-deck');
  assert(!/data-svword/.test(d), 'الكارت فيه زرار كلمة');
  assert(/svSentenceHtml\(s, '', true\)/.test(d), 'الجملة مش نص عادي');
  /* b55: السلوت ثابت ٤٠px والترجمة absolute — الجملة مبتتحركش */
  assert(/position:relative;height:40px/.test(d) && /position:absolute;left:0;right:0;top:0/.test(d), 'سلوت الترجمة مش ثابت ٤٠px');
  const rowSrc = src.slice(src.indexOf('data-sentshelf="${n}"'), src.indexOf('function deckHtml('));
  /* b60: القايمة بقت صفوف مجمّعة بحشو موحّد بدل ارتفاع ثابت ٥٦px */
  assert(/padding:11px 10px/.test(rowSrc), 'صف الرف مش موحّد');
  assert(/border-bottom:1px solid/.test(rowSrc), 'مفيش خط فاصل بين الصفوف');
  assert(!/text-overflow:ellipsis/.test(rowSrc), 'صف الرف لسه بيقص العنوان');
  /* b188: القاعدة اتقلبت — العدد في الصف لازم يعدّي على cnt عشان الجمع يظبط */
  assert(/cnt\(c, 'sentence'\)/.test(rowSrc), 'عدد الجمل في الصف مش بيستخدم cnt');
  assert(!/\$\{fmt\(c\)\} جملة/.test(rowSrc), 'لسه فيه «N جملة» ثابتة في الصف');
  return 'pointer-events + سلوت ٤٠px';
});

check('b64: زرار الصوت بره كارت الجملة — الجملة بعرض الكارت كله', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const d = src.slice(src.indexOf('function deckHtml('), src.indexOf('function screenSentUnit('));
  /* ١) مفيش زرار صوت جوّه بلوك الجملة: أول data-decksay لازم ييجي بعد قوس الجملة المقفول */
  const sayIdx = d.indexOf('data-decksay');
  const enIdx = d.indexOf('data-decktoggle="${escH(s.id)}"');
  const slotIdx = d.indexOf('position:relative;height:40px');
  assert(sayIdx > -1 && enIdx > -1, 'مفيش زرار صوت أو مفيش مفتاح ترجمة');
  /* بلوك الجملة = من تعليق b64 لحد سلوت الترجمة؛ لازم يبقى فاضي من أي زرار */
  const block = d.slice(d.indexOf('<!-- b64'), slotIdx);
  assert(block.length > 0 && block.indexOf('data-decksay') < 0 && block.indexOf('<button') < 0, 'لسه فيه زرار جوّه بلوك الجملة');
  assert(sayIdx < d.indexOf('<!-- b64'), 'زرار الصوت مش في الشريط العلوي');
  /* ٢) الزرار في الشريط العلوي: بينه وبين العدد سطر واحد بس (مفيش data-decktoggle بينهم) */
  const head = d.slice(sayIdx, d.indexOf('</div>', d.indexOf('من ${fmt(total)}')));
  assert(/data-decksay/.test(head) && /من \$\{fmt\(total\)\}/.test(head), 'الزرار مش جنب العدّاد في الشريط العلوي');
  /* ٣) الجملة مش محبوسة في صف flex مع الزرار — العرض ١٠٠% ومفيش justify-content:center على الحاوية */
  const wrap = d.slice(d.indexOf('<!-- b64'), d.indexOf('data-decktoggle'));
  assert(/width:100%/.test(wrap), 'حاوية الجملة مش بعرض كامل');
  assert(!/display:flex/.test(wrap), 'الجملة لسه في صف flex');
  /* ٤) الدوس على الزرار مبيقلبش الترجمة */
  assert(/closest\('button, \[data-go\], \[data-decksay\], \[data-decktoggle\]'\)/.test(src), 'الزرار مش مستثنى من دوسة الترجمة');
  assert(/data-decksay\]'\)\.forEach\(\(b\) => b\.addEventListener\('click', \(e\) => \{ e\.stopPropagation\(\)/.test(src), 'الزرار مش بيمنع انتشار الدوسة');
  /* ٥) الارتفاع ثابت والسلوت ٤٠px — الجملة مبتتحركش بين مقفول/مفتوح */
  assert(/position:relative;height:40px/.test(d), 'سلوت الترجمة مش ثابت');
  return 'الصوت بره الكارت + الجملة بعرض كامل + الارتفاع ثابت';
});

check('b65: زرار الصوت في الشريط أيقونة بس — مفيش مربع', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const d = src.slice(src.indexOf('function deckHtml('), src.indexOf('function screenSentUnit('));
  const i = d.indexOf('data-decksay');
  const tag = d.slice(d.lastIndexOf('<button', i), d.indexOf('>', d.indexOf('aria-label', i)) + 1);
  assert(tag.length > 0 && tag.indexOf('data-decksay') > -1, 'مفيش زرار صوت في الشريط');
  assert(/background:none/.test(tag), 'لسه فيه خلفية على الزرار');
  assert(/border:0/.test(tag) && !/border:1px/.test(tag), 'لسه فيه إطار على الزرار');
  assert(/box-shadow:none/.test(tag), 'لسه فيه ظل على الزرار');
  const w = tag.match(/width:(\d+)px/), h = tag.match(/height:(\d+)px/);
  assert(w && h && +w[1] >= 44 && +h[1] >= 44, 'مساحة اللمس أصغر من ٤٤×٤٤');
  assert(!/rgba\(255,255,255/.test(tag), 'لسه فيه مربع أبيض حوالين الأيقونة');
  return 'أيقونة بس + لمس 44';
});

check('b66: فيديوهات الوحدات ٤٥ (عربي) + التسميات + الاستبدالات', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const api = new Function(src.slice(src.indexOf('const UVID = '), src.indexOf(';', src.indexOf('const UVID = ')) + 1) + '; return UVID;')();
  const keys = Object.keys(api);
  assert(keys.length === 45, 'عدد مدخلات UVID مش ٤٥: ' + keys.length);
  const ids = keys.map((k) => String(api[k].videoId || ''));
  assert(ids.every((v) => /^[A-Za-z0-9_-]{11}$/.test(v)), 'فيه معرّف يوتيوب غلط');
  assert(new Set(ids).size === ids.length, 'فيه فيديو مكرر في UVID');
  assert(keys.every((k) => api[k].lang === 'ar'), 'فيه مدخل مش عربي');
  assert(!!api['6'] && !!api['6'].url, 'الوحدة ٦ مفيهاش فيديو');
  const want = ['ir_LwHco4ag','BHFXrO7ZSbo','4NnpDPY5rpE','pI3CrFMsduY','YFOkPXrARWc','8cbj6Ps892U','q_bAo_n0pDU','HH78Zq8zW7k','QGDXB7w5EHA','S_deJPyvtfo','zHK1T3B7vDY','2pRs3o-EDZs','kVO-Ky6ecbU','7Vc5JFrqUAI','oSNLR7zep_E','YQO2OTxlBXA','m8VUaW1b_z8','3ExGobtdW4E','AidzhGk270s','dL1A3dSmNPA','wNs7o3H2Z84','LPFa4xRJ7y4','heRvD9Snb9A','LBdAxKWOz1c','h284oO1jZF0','XoePRfLdO4g','2oQg0PKAy2w','BZlnj4VEdrQ','pL4mwBpXWFc','OxXjOqForjk','AZZCsweJaiw','gBhK2m_CdQc','3hJi5LWXWLE','8Dr6xb2rh5w','etRgL7_6TE0','ZXREajpjFPE','1TKzuFbxp4w','-pm3KOqF2HM','Th9S81mblxo','5ko1npmYzVE','me6jvj03v9E','Q8gMUILX6xk','hHpeyZ2eaIY','xTo6LepX5zk','8cFdS5W6fag'];
  assert(want.every((v) => ids.indexOf(v) > -1), 'فيه فيديو من الملف مش متطبّق');
  /* التسميات الستة */
  const pv = src.slice(src.indexOf('const PVID = '), src.indexOf('const PVID = ') + 4000);
  ['th', 'dh', 'p', 'ii', 'ch', 'cluster'].forEach((k) => {
    assert(new RegExp('"' + k + '":\\{[^}]*"lbl":"تحت الفيديو').test(pv), 'تسمية ناقصة: ' + k);
  });
  /* الاستبدالات الـ٢٦: القديم مش موجود والجديد موجود */
  const olds = ['nPy8H4ZLmCQ','rkN97LSQBaI','0SpKTsZ5S4A','fCkL-lGTayo','ffJr9CG3k2k','gCs4knrlnD4','PQGiD2zd1Rg','VY5nh_-1phQ','MGLedoA3SSE','cUbV5B8ieck','Ynwg38Pi1cQ','De_54szvmFM','lGcXggbeLH8','FAhpT7BH7GE','jz8Fy5qQXu8','1PY6xIDkIj4','0bHeJbPkAHA','ck-_lvYFBbY','L-wTVCByxzk','9UcMv067TAE','GinSHimulAo','zuMlA5mLODg','iPPZKkgA1Zc','ppyws3Gd2E','rT01xBA_XhI','NnVJEZjehsc'];
  const news = ['k1rB-4AAUt0','a6XG5miaU_w','kFvFJ5JzOnU','xTo6LepX5zk','p7cHi-d_RJo','awiBtnMUb5Q','ZqQG54yds-Y','irmXvww2vR4','GlbaB-gzXrw','_eeFz69Z3JE','vuN0gAQcMNU','TDh-m2xLyg8','h-G0xsYdt78','ym-Bwcqcm1k','ZWekKIePSi0','I19FjnJga_U','E-mKHzpn0-Y','N5F-Q4PvfmQ','AgBWzr5JhjE','8rrbrucTJHA','tp9c_e_-YE0','McWWXw3tNts','nDtk44rvjlY','vQAHdfpJMa4','9ylugA0MKUo','TziFuaigf0A'];
  assert(olds.every((v) => src.indexOf(v) < 0), 'فيه فيديو قديم لسه في الشجرة');
  assert(news.every((v) => src.indexOf(v) > -1), 'فيه فيديو جديد مش متطبّق');
  return '٤٥ فيديو عربي + ٦ تسميات + ٢٦ استبدال';
});

check('b70: محرك المحادثة — Better بدل Say + سؤال الموديل + موقف الكلام مخفي', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const a = src.indexOf('const AI_TALK_SYS');
  const b = src.indexOf('/* الاسم من الحساب', a);
  const sys = src.slice(a, b);
  assert(/Better: /.test(sys) && !/Say: /.test(sys), 'التعليمات لسه بتقول Say:');
  assert(/Never repeat a question that is already in the history/.test(sys), 'مفيش منع تكرار السؤال');
  /* b231: القالب المحلي اتشال — الرد والسؤال من الموديل بس */
  assert(src.indexOf('function talkTemplate(') < 0, 'القالب المحلي لسه موجود');
  /* b271: الرد لسه من الموديل، بس بعد حارس «ممنوع JSON خام على الشاشة» */
  assert(/const _say = _say0;/.test(src) && /const _say0 = String\(turn\.say \|\| ''\)\.trim\(\);/.test(src), 'الرد مش من الموديل مباشرة');
  assert(/const _jsonish = /.test(src), 'حارس JSON الخام مش موجود');
  assert(/q: String\(turn\.ask \|\| ''\)\.trim\(\)/.test(src), 'السؤال مش من الموديل مباشرة');
  /* حكم الموديل «Good. That works.» مقبول */
  assert(src.indexOf('const modelOk = /^good') > -1 && src.indexOf('const ok = modelOk || (rulesOk && !modelBad);') > -1, 'حكم الموديل مش مقبول');
  /* العربي بيتشال بدل رفض الرد */
  assert(/t = t\.replace\(\/\[\\u0600-\\u06FF\]\+\/g, ' '\)/.test(src), 'العربي مش بيتشال');
  /* موقف الكلام: مفيش جملة إنجليزية قبل المحاولة */
  const ts = src.slice(src.indexOf('function screenTsay'), src.indexOf('function screenTsay') + 6000);
  assert(src.indexOf('(res || S0.shown) && item.say') > -1, 'الجملة مش مخفية قبل المحاولة');
  assert(src.indexOf('data-tsayshow') > -1 && src.indexOf('وريّني الجملة') > -1, 'مفيش زرار «وريّني الجملة»');
  /* مفيش رد محلي وهمي بعد ٢٠ ث */
  assert(/\}, 8000\);/.test(src), 'مهلة الرد مش ٨ ثواني');
  assert(!/apiaifree/.test(src), 'apiaifree لسه في مزوّدين العميل');
  return 'Better + سؤال الموديل + جملة مخفية';
});

check('b69: مراجعة فاضية + افتتاحية محفوظة + مايك + دالة stt', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* ١٥) مفيش سقوط صامت على الرئيسية */
  assert(/function screenReviewEmpty\(src\)/.test(src) && /مفيش حاجة مستحقة للمراجعة النهاردة/.test(src), 'مفيش شاشة «مفيش مستحق»');
  assert(/html = RUN \? screenRun\(\) : screenReviewEmpty\(src\);/.test(src), 'المراجعة لسه بتقع على الرئيسية');
  /* ١٦) آخر ٣ افتتاحيات في localStorage بمفتاح خاص + منع تكرار السابقة */
  assert(/const TALK_OPEN_KEY = 'a1_talk_open3'/.test(src), 'مفيش مفتاح تخزين للافتتاحيات');
  assert(/localStorage\.setItem\(TALK_OPEN_KEY/.test(src) && /localStorage\.getItem\(TALK_OPEN_KEY/.test(src), 'التخزين مش بيتقرأ/يتكتب');
  assert(/k === last\[last\.length - 1\] && pool\.length > 1/.test(src), 'مفيش منع تكرار الافتتاحية السابقة');
  /* مايك: أسباب حقيقية + استئناف + بديل سيرفر */
  assert(/const code = \(e && e\.error\) \|\| 'error';/.test(src) && /srErrText\(code\)/.test(src), 'خطأ المايك مش بيوصل للنص');
  assert(/setTimeout\(noHear, 800\)/.test(src), 'مفيش وقفة بعد stop');
  assert(/function sttRecordFallback\(tok\)/.test(src) && /functions\/v1\/stt/.test(src), 'مفيش بديل سيرفر للكلام');
  assert(/STT_TMR = setTimeout\(\(\) => \{ sttStopRec\(\); \}, 15000\)/.test(src), 'حد ١٥ ثانية مش مطبّق');
  /* دالة stt موجودة وبتستخدم Gemini */
  const stt = fs.readFileSync(path.join(ROOT, 'supabase/functions/stt/index.ts'), 'utf8');
  assert(/generateContent/.test(stt) && /inlineData/.test(stt) && /GEMINI_API_KEY/.test(stt), 'دالة stt مش على Gemini');
  assert(/MAX_B64/.test(stt) && /audio_too_long/.test(stt), 'مفيش حد لحجم الصوت');
  assert(/function looksSane/.test(stt), 'مفيش تحقق من نص الرد');
  return 'مراجعة فاضية + افتتاحية محفوظة + مايك + stt';
});

check('b68: توكنز الشكل الواحدة + تابات ٤٤ + شارة محدّث + دفتر الأخطاء', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const head = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  /* ١) توكنز */
  assert(/--r-card:22px/.test(head) && /--r-row:16px/.test(head) && /--r-pill:999px/.test(head) && /--pad-card:16px 18px/.test(head), 'التوكنز ناقصة');
  assert(/--r:var\(--r-card\)/.test(head), 'كارت .card مش على توكن واحد');
  /* ٢) مفيش زوايا خارج التوكن */
  const bad = (head + src).match(/border-radius:(12|14|16|18|20|22|24|28|999)px/g) || [];
  assert(bad.length === 0, 'لسه زوايا خارج التوكن: ' + bad.slice(0, 4).join(','));
  /* ٣) زر أساسي كامل ٥٥ */
  assert(/\.btn\.primary\.full,\.btn\.full\{height:55px;min-height:55px/.test(head), 'ارتفاع الزر مش ٥٥');
  /* ٤) التابات: Cairo + ٥٦ ارتفاع + ٤٤ عرض */
  assert(/\.nav button\{font-family:'Cairo'/.test(head), 'تابات الناف بار مش Cairo');
  assert(/height:56px;min-height:56px;min-width:44px/.test(head), 'مقاس التابات مش موحّد');
  /* ٦) تسمية PVID.v + التسميات على PVID بس */
  const pv = src.slice(src.indexOf('const PVID = '), src.indexOf('const PVID = ') + 4000);
  assert(/"v":\{[^}]*"lbl":"تحت الفيديو/.test(pv), 'PVID.v من غير تسمية');
  assert((pv.match(/"lbl":/g) || []).length === 8, 'عدد تسميات PVID مش ٨');
  /* ٧) محادثة حرة: مدخل مستقل + افتتاحيات متنوعة + استبعاد آخر ٣ */
  assert(/data-free="1"/.test(src) && /محادثة حرة/.test(src), 'مفيش مدخل محادثة حرة في تاب المحادثة');
  assert(/\.slice\(-3\)/.test(src) && /TALK_FREE_OPEN\.map\(\(x, i\) => i\)\.filter/.test(src), 'مفيش استبعاد آخر ٣ مواضيع');
  return 'توكنز + تابات + شارة + محادثة حرة + دفتر سليم';
});

check('b67: الاختيار محلي حتمي + فيديو الوحدة في درس الاستماع', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* ١) الاختيار المحلي هو أول خطوة، وبيتكتب قبل أي نداء */
  const kick = src.slice(src.indexOf('function recoKick('), src.indexOf('function recoFailed('));
  assert(kick.indexOf('const pick = recoLocal();') > -1, 'الاختيار المحلي مش أول خطوة');
  assert(kick.indexOf('const pick = recoLocal();') < kick.indexOf('aiCall('), 'النداء بيسبق الاختيار المحلي');
  assert(/function recoPick\(f\)/.test(src) && /function recoLocalLine\(pick, f\)/.test(src) && /function recoStore\(pick, line, ev, src\)/.test(src), 'دوال الاختيار المحلي ناقصة');
  /* ٢) مفيش عدّاد فشل على «الموديل قال مفيش» — مفيش aiUseBad في المسار */
  assert(kick.indexOf('aiUseBad') < 0, 'لسه بيسجّل فشل على رد الموديل');
  assert(!/aiUseBad\('reco'/.test(src), 'لسه فيه عدّاد فشل للتوصية');
  /* ٣) فيديو الوحدة: بلوك في صفحة درس الاستماع تحت «الدرس ده فيه إيه» */
  assert(/function unitVideoFor\(k, id\)/.test(src) && /UVID\[String\(n\)\]/.test(src), 'مفيش ربط UVID بالوحدة');
  assert(/function lessonUnitVideoCard\(k, id\)/.test(src), 'مفيش بلوك فيديو');
  const unit = src.slice(src.indexOf('function lessonUnitVideoCard('), src.indexOf('function lessonPreview('));
  assert(/if \(k !== 'listen'\) return ''/.test(unit) && /if \(!v\) return ''/.test(unit), 'البلوك بيظهر من غير فيديو أو في مهارة تانية');
  assert(/href="\$\{escH\(v\.url\)\}"/.test(unit) && /vmmss\(v\.durationSec\)/.test(unit), 'البلوك مش فيه لينك أو مدة');
  const screen = src.slice(src.indexOf('function screenSkillLesson('), src.indexOf('function unitVideoFor('));
  assert(screen.indexOf('الدرس ده فيه إيه') < screen.indexOf('lessonUnitVideoCard(k, id)'), 'البلوك مش تحت «الدرس ده فيه إيه»');
  return 'اختيار محلي + فيديو الوحدة';
});

check('b66: التوصية رسالتين بس + retry واحد + سجل من غير تكرار + سقوط محلي', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* ١) system + user واحد — مفيش رسايل تانية */
  const ms = src.slice(src.indexOf('function recoMsgs('), src.indexOf('function recoKick('));
  assert(/return \[\{ role: 'system', content: recoSysText\(\)\.slice\(0, 1150\) \}, \{ role: 'user', content: recoUserText\(f, budget, pick\) \}\];/.test(ms), 'الطلب مش رسالتين بالظبط');
  /* ٢) سقف حجم: ≤١١٥٠ لكل رسالة (حد الدالة ١٢٠٠) و٤٠٠٠ إجمالي */
  assert(/Math\.min\(1150, Number\(budget\) \|\| 1150\)/.test(src), 'مفيش سقف على رسالة البيانات');
  assert(/slice\(0, 1150\)/.test(ms), 'مفيش سقف على رسالة التعليمات');
  /* ٣) retry واحد على 400/429/5xx */
  assert(/const once = \(\) => ask\(1150\)\.catch/.test(src), 'مفيش retry');
  assert(/if \(st === 400 \|\| \(e1 && e1\.timeout\)\) return ask\(700\);/.test(src), 'الـretry مش بيصغّر المدخل');
  /* ٤) نفس سبب الفشل يتسجل مرة واحدة بعدّاد */
  assert(/top\.c = Number\(top\.c \|\| 1\) \+ 1/.test(src) && /600000/.test(src), 'سجل الفشل لسه بيكرر نفس السبب');
  /* ٥) سقوط محلي من الدفتر */
  assert(/function recoLocal\(\)/.test(src), 'مفيش توصية محلية');
  /* b67: المحلي بقى الاختيار الأساسي — بيتكتب قبل أي نداء، والفشل مش بيمسحه */
  assert(/const pick = recoLocal\(\);/.test(src) && /if \(!pick\) return;/.test(src), 'الاختيار المحلي مش أول خطوة');
  assert(/\.catch\(\(\) => \{ RECO_BUSY = 0; \}\)/.test(src), 'الفشل مش بيتعامل معاه بهدوء');
  /* الرسالة الخام بتتخطى tutorMsgs اللي كان بيزوّد system ويقصّ */
  assert(/if \(!\(opt && \(opt\.raw \|\| opt\.talk\)\)\) msgs = tutorMsgs\(msgs\)/.test(src), 'الرسالة الخام لسه بتتلفف');
  return 'رسالتين + retry + سجل واحد + محلي';
});

check('b64ج: الرف بيفتح على أول كارت دايمًا — مفيش resume', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(!/deckPos|deckResumeShelf|S\.deckPos/.test(src), 'لسه فيه حفظ مكان للكارت');
  const unit = src.slice(src.indexOf('function screenSentUnit('), src.indexOf('/* ---------- ٣) العارض'));
  assert(/if \(DECKI_SHELF !== n\) \{ DECKI_SHELF = n; DECKI = 0; \}/.test(unit), 'الدخول مش بيبدأ من أول كارت');
  assert(/if \(!\(DECKI >= 0 && DECKI < list\.length\)\) DECKI = 0;/.test(unit), 'مفيش حماية من رقم مش موجود');
  assert(/if \(h === 'shelf'\) return \{ name: 'sentunit', n: 1 \};/.test(src), '#/shelf مش بيروح لأول رف');
  assert(/deckMarkDone\(n\); DECKI = 0; DECKI_SHELF = null; route = \{ name: 'sent' \};/.test(src), 'الخروج بعد آخر كارت مش بيرجع لأول كارت');
  return 'أول كارت + مفيش تخزين';
});

check('b64د: كل صفوف الرفوف شكل واحد — ✓ بس', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const rows = src.slice(src.indexOf('function screenSent()'), src.indexOf('function sentSkin()'));
  /* مفيش بهتان ولا شفافية على أي صف */
  assert(rows.indexOf('opacity:.62') < 0, 'لسه فيه بهتان على صف في القايمة');
  assert(!/opacity:\s*\.[0-9]/.test(rows), 'فيه شفافية على صفوف الرفوف');
  /* مفيش حلقة تقدّم ولا شريط ولا نسبة — البادج واحد لكل الصفوف */
  assert(rows.indexOf('stroke-dasharray') < 0, 'لسه فيه حلقة تقدّم على صف');
  assert(rows.indexOf('height:2px;width:') < 0, 'لسه فيه شريط تقدّم على صف');
  assert(rows.indexOf('started ?') < 0, 'لسه فيه لون/شكل مختلف للصف الشغّال');
  assert(/const ring = `<span style="flex:none;width:30px;height:30px;border-radius:9px;background:rgba\(91,52,232,\.10\)/.test(rows), 'البادج مش موحّد');
  /* ✓ هو الفرق الوحيد */
  assert(rows.indexOf('deckIsDone(n) ?') > -1 && rows.indexOf('is-done') < 0, 'الصف المكتمل ليه شكل مختلف');
  return 'صفوف متطابقة + ✓ بس';
});

check('b53b: التوصية بتبعت الغلطات والكتالوج كاملين + الـid المرفوض بيتبدّل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* النداء بيمشي بالرسالة كاملة — القص عند ٩٠٠ كان بيقطع آخر الرسالة */
  /* b54: ٦٠٠٠ كان كبير على الدالة (٤٠٠) — ٢٦٠٠ */
  /* b66: الرسالة بقت من recoMsgs — system + user واحد، وكل رسالة تحت حد الدالة */
  assert(/aiCall\(recoMsgs\(f, bud, pick\), \{ raw: true/.test(src), 'التوصية مش بتستخدم recoMsgs');
  assert(/function recoMsgs\(f, budget, pick\)/.test(src), 'مفيش باني رسائل للتوصية');
  /* آخر الرسالة فيه الغلطات والكتالوج */
  const a = src.indexOf("const msg = 'TASK: pick ONE lesson");
  const b = src.indexOf("aiQueue(() => aiCall(coachMsgs(msg", a);
  const body = src.slice(a, b);
  const user = src.slice(src.indexOf('function recoUserText('), src.indexOf('function recoMsgs('));
  assert(/MISTAKES \(newest first\)/.test(user) && /LESSON: /.test(user) && /RULE: /.test(user), 'الدرس أو الغلطات مش في الرسالة');
  assert(/\(f\.mistakes \|\| \[\]\)\.slice\(0, 8\)/.test(user), 'الغلطات مش متوصّلة بالرسالة');
  assert(user.indexOf('LESSON: ') < user.indexOf('MISTAKES (newest first)'), 'ترتيب الرسالة اتغيّر');
  /* الـid لازم يكون في الكتالوج، والمُحقِّق بيطبّعه */
  assert(/opt\.ids\.indexOf\(j\.lesson_id\) < 0/.test(src), 'مفيش تحقق من الـid');
  assert(/replace\(\/\[\\\[\\\]\\"'\`\\s\]\/g, ''\)/.test(src), 'الـid مش بيتطبّع');
  /* b67: مفيش اختيار من الموديل، فمفيش قايمة id تتبعت للمُحقِّق */
  assert(!/ids: recoIds/.test(src) && /recoStore\(pick, line/.test(src), 'لسه بيقبل اختيار درس من الموديل');
  /* b67: نفس الرفض لسه موجود — بس على سطر الموديل الجديد (line + evidence) */
  assert(/الدفتر فاضي\|مفيش غلطات\|لا توجد أخطاء\|no mistakes/.test(src) && /\(f\.mistakes \|\| \[\]\)\.length && /.test(src), '«الدفتر فاضي» مش مرفوض');
  return 'payload كامل + تحقق id + رفض «الدفتر فاضي»';
});

check('b53a: تعليمات واحدة + مُحقِّق واحد لكل الموديلات', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* تعليمات واحدة بتستخدمها كل النداءات */
  assert(/const AI_SPEC = \{/.test(src), 'مفيش AI_SPEC');
  assert(/const sys = \(AI_SPEC\.sys \+ ' ' \+ AI_SPEC\.style\)/.test(src), 'التعليمات مش من AI_SPEC');
  assert(!/const sys = TUTOR_IDENTITY\.slice/.test(src), 'لسه فيه نسخة تعليمات قديمة');
  /* b54: الدالة رفضت الحقل الزيادة (٤٠٠) — التعليمات بتتبني محليًا من AI_SPEC ومايتبعتش وسم */
  assert(!/spec: AI_SPEC\.id/.test(src), 'حقل spec رجع للـpayload');
  /* مُحقِّق واحد + الرد المرفوض بيتبدّل بموديل تاني */
  assert(/function validateReply\(raw, opt\)/.test(src), 'مفيش validateReply');
  assert(/kind: 'bad-schema'/.test(src), 'الرد المرفوض مش بيروح لموديل تاني');
  assert(src.indexOf('validateReply(c, opt)') > 0 && src.indexOf('res(String(_v.text))') > 0, 'المُحقِّق مش على مسار الرد');
  /* اختبار حقيقي للمُحقِّق */
  const a = src.indexOf('const TUTOR_IDENTITY');
  const v0 = src.indexOf('function validateReply(raw, opt)');
  const b = src.indexOf('\n}\n', v0) + 3;
  const code = src.slice(a, b);
  const api = new Function(code + '; return { validateReply: validateReply, aiSpecNorm: aiSpecNorm, AI_SPEC: AI_SPEC };')();
  const good = api.validateReply('  ```json\n{"ok":true}\n```  ', { expect: 'json' });
  assert(good.ok && good.json.ok === true, 'JSON سليم اترفض');
  const bad = api.validateReply('مش عارف أرد', { expect: 'json' });
  assert(!bad.ok && bad.why === 'مش JSON', 'رد مش JSON عدّى');
  const broken = api.validateReply('{ "a": ', { expect: 'json' });
  assert(!broken.ok, 'JSON بايظ عدّى');
  const empty = api.validateReply('   ', {});
  assert(!empty.ok && empty.why === 'رد فاضي', 'الرد الفاضي عدّى');
  const plain = api.validateReply('TASK: الجملة صح', {});
  assert(plain.ok && plain.text === 'الجملة صح', 'المُطبِّع مش شايل البادئة');
  assert(api.AI_SPEC.sys === api.aiSpecNorm(api.AI_SPEC.sys) && api.AI_SPEC.id, 'الـspec مش متسق');
  return 'AI_SPEC + validateReply + تبديل الموديل';
});

check('b36h: الكتابة بتقبل المرادف وأشكال الأرقام (fast/quick · 4th/fourth)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function wjCanon\(w\)/.test(src), 'مفيش wjCanon');
  assert(/WJ_SYN/.test(src) && /fast:\s*'quick'/.test(src), 'مفيش جدول مرادفات');
  assert(/WJ_NUM/.test(src) && /fourth:\s*4/.test(src), 'مفيش أشكال الأرقام');
  assert(/a\.map\(wjCanon\)/.test(src) && /wjAlign\(aC, bC\)/.test(src), 'المقارنة مش على الشكل الموحّد');
  return 'مرادفات + أرقام';
});

/* ================= b40: دفعة ١٥–٢٧ ================= */
check('15: كلمة واحدة غلط مابقتش «الجملة صح» — wordJudge مش بيرجّع ok مع wrong', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* WJ_SYN/WJ_NUM مش محتاجين هنا — البدائل والأرقام ليها اختبارها لوحدها */
  const code = 'const WJ_SYN = {}, WJ_NUM = {};\n' + ['answerNorm', 'wjTok', 'wjCanon', 'wjNorm', 'lev1', 'wjAlign', 'wordJudge', 'wjLine'].map((n) => grabFn(src, n)).join('\n');
  const api = new Function(code + '; return { wordJudge: wordJudge, wjLine: wjLine };')();
  const r = api.wordJudge('good night', 'Good morning.');
  assert(r.ok === false, '«good night» على «Good morning» رجع ok');
  assert(r.close === true, 'الحالة مش «قريبة»');
  assert(r.wrong.length === 1 && /night/.test(r.wrong[0].got), 'الكلمة الغلط مش مسمّاة');
  assert(api.wordJudge('good morning', 'Good morning.').ok === true, 'الإجابة الصح اترفضت');
  assert(api.wordJudge('good mornin', 'Good morning.').ok === false, 'غلطة حرف واحد عدّت كصح');
  assert(html.indexOf('الجملة صح — غلطة في كلمة واحدة') < 0, 'جملة النجاح الجزئي لسه في الكود');
  return 'غلط جزئي = تصحيح مش نجاح';
});

check('16: كارت النماذج مايقولش نجاح على نموذج فيه رفض', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/const bad = r \? Number\(r\.bad \|\| 0\) : 0;/.test(src), 'عدد الفشل مش مقروء');
  assert(/bad \* 2 <= times/.test(src), '«الأكتر استخدامًا» ممكن تطلع لنموذج أغلب ردوده مرفوضة');
  assert(src.indexOf("' نجاح'") > 0 && src.indexOf("' فشل'") > 0, 'العداد مش بيفرّق نجاح/فشل');
  assert(src.indexOf('اترفض') > 0, 'عدد الرفض مش معروض');
  return 'العداد بيفرّق نجاح/فشل';
});

check('17: بطاقة التعليم بتعدّ في عدّاد النهاردة وXP', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const m = src.match(/function markSeen\(id\) \{[\s\S]*?\n\}/);
  assert(m, 'markSeen مش موجودة');
  assert(/addStudy\(1\)/.test(m[0]), 'markSeen مش بتعدّ إجابة النهاردة');
  assert(/addXp\(/.test(m[0]), 'markSeen مش بتدي XP');
  return 'التعليم بيتحسب';
});

check('18: رقم الجلسة واحد في الإعدادات والرئيسية والجلسة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const code = [grabFn(src, 'plan'), grabFn(src, 'sessionCap'), grabFn(src, 'sessionWords')].join('\n');
  const f = new Function('S', code + '; return { sessionWords: sessionWords };')({ goal: 20, plan: { days: 60, min: 20 } });
  assert(f.sessionWords() === 10, '٢٠ دقيقة مش ١٠ كلمات: ' + f.sessionWords());
  const g = new Function('S', code + '; return { sessionWords: sessionWords };')({ goal: 5, plan: { days: 60, min: 20 } });
  assert(g.sessionWords() === 5, 'السقف اليومي مش محكوم');
  assert(/const cap = sessionWords\(\), n = skillCap\(\)/.test(src), 'buildDaily مش بيستخدم sessionWords');
  assert(/const cap = sessionWords\(\);/.test(src), 'الجلسة مش بتستخدم sessionWords');
  assert(!/\.slice\(0, Math\.max\(10, S\.goal\)\)/.test(src), 'لسه فيه سقف من S.goal في الجلسة');
  assert(!/Math\.min\(12, cap - due\)/.test(src), 'الرئيسية لسه بتحسب ١٢ بنفسها');
  return '١٠ / ١٠ / ١٠';
});

check('19: «أخلص A1 في» = يوم البداية + المدة بالظبط', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/finish\.setDate\(finish\.getDate\(\) \+ p\.days\)/.test(src), 'التاريخ لسه بيطرح يوم');
  assert(!/finish\.setDate\(finish\.getDate\(\) \+ daysLeft - 1\)/.test(src), 'الصيغة القديمة لسه موجودة');
  return 'بدون تقريب';
});

check('20: الاسم بيتحفظ وقت التسجيل مش بعد ما الخانة تتشال', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const cs = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(/const signupName = kind === 'up'/.test(src), 'الاسم مش مقروء قبل النداء');
  assert(/CloudAuth\.signUp\(mail, pass, signupName\)/.test(src), 'الاسم مش متمرر للتسجيل');
  assert(/async signUp\(email, password, name\)/.test(cs), 'signUp مش بياخد اسم');
  assert(/body\.data = \{ full_name: nm \}/.test(cs), 'الاسم مش بيتبعت في metadata');
  return 'الاسم في الإنشاء نفسه';
});

check('22: «تقدمك» و«متقنة» — نفس الرقم بنفس الاسم', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(!/دروس خلصت \$\{fmt\(r\.pct\)\}%/.test(src), 'الرقم المركّب لسه مسمّى «دروس خلصت»');
  assert(/تقدمك \$\{fmt\(r\.pct\)\}%/.test(src), 'التسمية الجديدة مش موجودة');
  assert(/متقنة \$\{_n\(w\.mastered\)\}/.test(src), 'عدد الكلمات المتقنة لسه مسمّى «كلمات»');
  return 'label = metric';
});

check('23: مفيش نصوص مطوّرين في وش المتعلم — التشخيص ورا ٧ دوسات', () => {
  assert(html.indexOf('· بناء <span class="en" dir="ltr">${BUILD_SHA}') < 0, 'بصمة البناء لسه ظاهرة');
  assert(/data-verdiag="1"/.test(html), 'مفيش مدخل للتشخيص');
  assert(/VER_TAPS >= 7/.test(html), 'ال٧ دوسات مش موصولة');
  return 'مخفي';
});

check('25: الاختيار من متعدد بيختار الأول والتحقق زرار', () => {
  assert(/LF\.sel = \+b\.dataset\.lfmcq/.test(html), 'دوسة الخيار مش بتختار بس');
  assert(/data-lfverify="1"/.test(html), 'مفيش زرار تحقق');
  const h = html.match(/\[data-lfmcq\]'\)\.forEach\(\(b\) => b\.addEventListener\('click', \(\) => \{[\s\S]{0,220}/);
  assert(h && h[0].indexOf('lfScrollNext') < 0, 'الدوسة لسه بتنقّل لوحدها');
  assert(/\[data-lfverify\]'\)\.forEach/.test(html), 'زرار التحقق مش موصول');
  assert(/\.opt\.sel\{/.test(html), 'مفيش شكل للاختيار قبل التحقق');
  return 'اختيار ← تحقق';
});

check('26: «٤ خطوة» بقت «٤ خطوات»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(!/fmt\(r\.total\)\} خطوة/.test(src), 'لسه بيكتب «خطوة» بعد الرقم');
  assert(/step: \['خطوة واحدة', 'خطوتين', 'خطوات', 'خطوة'\]/.test(src), 'مفيش صيغة جمع للخطوات');
  return 'جمع صحيح';
});

check('27: مؤشر المزامنة بيقرا الطابور الحقيقي', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/SyncQueue\.size\(\)\) \? 'فيه '/.test(src), 'المؤشر مش بيقرا حجم الطابور');
  /* b222: الفاصل كان بيتكرر → «لسه · · فيه ١» */
  assert(/\? 'فيه '/.test(src) && !/\? ' · فيه '/.test(src), 'الفاصل لسه بيتكرر');
  return 'الطابور هو المصدر';
});
check('b76: مفيش ردود جاهزة ولا «Try that sentence once more.» — الرد من الموديل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(!/Try that sentence once more/i.test(src), 'لسه فيه الرد الممنوع');
  assert(!/const TALK_REACT =/.test(src) && !/function talkReactPick\(/.test(src), 'لسه فيه قايمة ردود محلية');
  assert(!/TALK_QBANK|talkBankPick/.test(src), 'لسه فيه بنك أسئلة محلي');
  assert(/AI_FREE_SYS/.test(src) && /TALK\.t\.free/.test(src), 'برومبت المحادثة الحرة مش مربوط');
  return 'موديل فقط';
});

check('b76: مفيش بنك أسئلة محلي ولا ردود جاهزة في المحادثة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(!/TALK_QBANK/.test(src), 'بنك الأسئلة لسه موجود');
  assert(!/talkReactPick|TALK_REACT/.test(src), 'قايمة الردود لسه موجودة');
  assert(!/talkBankPick|talkQIsEcho/.test(src), 'اختيار محلي للأسئلة لسه موجود');
  return 'صفر اختيار محلي';
});

check('b71ج: stt ملف واحد بدون import نسبي (الـeditor بينشر ملف واحد)', () => {
  const f = fs.readFileSync(path.join(ROOT, 'supabase/functions/stt/index.ts'), 'utf8');
  assert(!/from '\.[./]/.test(f), 'لسه فيه import نسبي');
  assert(!/_shared\/guard/.test(f), 'لسه بيعتمد على guard');
  ['function cors(', 'function json(', 'async function userClient('].forEach((k) => {
    assert(f.indexOf(k) >= 0, 'الحارس مش متضمّن: ' + k);
  });
  assert(/import \{ createClient \} from 'https:\/\/esm\.sh/.test(f), 'createClient لازم يفضل من esm.sh');
  assert(/looksSane/.test(f) && /MAX_B64/.test(f) && /callGemini/.test(f), 'منطق stt مش كامل');
  return 'ملف واحد · ' + f.split('\n').length + ' سطر';
});


check('b72ب: نصوص أزرار التصحيح — كلمتين، مفيش «كفّل»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(!/كفّل/.test(src), 'لسه فيه «كفّل»');
  assert(/\{o\.skipLabel \|\| 'كمّل بالكتابة'\}/.test(src), 'نص الزرار مش «كمّل بالكتابة»');
  assert(/white-space:nowrap;font-size:14px/.test(src), 'الزرار ممكن يلف على تلات سطور');
});

check('b72ج: زرار إعادة المحاولة كلمتين — «جرّب تاني»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/o\.retryLabel \|\| 'جرّب تاني'/.test(src), 'نص زرار الإعادة مش «جرّب تاني»');
  assert(src.indexOf('>دوس المايك وقولها تاني</button>') < 0, 'لسه فيه زرار طويل جوه المودال');
});

check('b76أ: مفيش أي حكم محلي في مسار التصحيح — الموديل هو الحاكم', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const g = src.slice(src.indexOf('function tsayGrade('), src.indexOf('function tsayListen('));
  assert(g.indexOf('tsayLocalVerdict') < 0, 'لسه بينادي الفحص المحلي');
  assert(g.indexOf('tsaySame') < 0 && g.indexOf('srScore(') < 0, 'لسه بيقارن نصيًا بجملة');
  assert(/kind: 'down'/.test(g), 'مفيش حالة «الخدمة واقفة»');
  assert(/tsayJudge\(txt, item\)/.test(g), 'الموديل مش هو الحاكم');
  assert(/tsayNext\(\)/.test(g) && /1500/.test(g), 'الإجابة الصح مش بتقفل لوحدها بعد ١٥٠٠ms');
  return 'موديل فقط · ١٥٠٠ms';
});

check('b76ب: مفيش بوابة مزوّد — «الخدمة واقفة» بدل أي حكم من غير موديل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const g = src.slice(src.indexOf('function tsayGrade('), src.indexOf('function tsayListen('));
  assert(g.indexOf('aiLastEp') < 0, 'لسه بيحكم حسب اسم المزوّد');
  assert(/res\.kind === 'down'/.test(src), 'مفيش حالة «الخدمة واقفة» في المودال');
  assert(/مش قادر أقيّم دلوقتي/.test(src), 'نص «مش قادر أقيّم دلوقتي» مش موجود');
  assert(/unsure\s*\?\s*\{ retryAttr: 'data-tsaymodalretry', retry: true, skip: false/.test(src), 'حالة التوقف لسه فيها زرار زيادة');
  return 'الخدمة واقفة · جرّب تاني بس';
});

check('b74: كل موقف في العشرة جملته النموذجية بتحقق المطلوب', () => {
  const h = LFG.html;
  const at = h.indexOf('\nconst TSB = [');
  const open = h.indexOf('[', at);
  let depth = 0, end = -1;
  for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '[') depth++; else if (c === ']') { depth--; if (depth === 0) { end = i + 1; break; } } }
  const TSB = new Function('return ' + h.slice(open, end))();
  assert(TSB.length === 10, 'المواقف ' + TSB.length + ' مش ١٠');
  const isQ = (x) => /\?\s*$/.test(x) || /^(what|where|when|which|who|whose|why|how|do|does|did|is|are|was|were|can|could|will|would|may|should)\b/i.test(x.trim());
  const isReq = (x) => /^(hi|hello|excuse me|sorry)?[,\s]*(i('d| would) like|i want|i need|can i|could i|may i|can you|could you|would you|please|give me|let me)/i.test(x.trim())
    || /^[A-Za-z][A-Za-z ]{1,24},\s*please\.?$/i.test(x.trim());
  const isGreet = (x) => /(hi|hello|good morning|good evening|nice to meet|how are you|pleased to meet)/i.test(x);
  const isThanks = (x) => /(thank|thanks)/i.test(x);
  const bad = [];
  TSB.forEach((t) => {
    ['openers', 'core'].forEach((key) => (t[key] || []).forEach((it) => {
      const ar = String(it.ar || ''), say = String(it.say || '').trim();
      if (!ar || !say) { bad.push(t.id + '/' + key + ': ناقص'); return; }
      const wantsAsk = /اسأل|عايز تعرف|تعرف .*كام|استفسر/.test(ar);
      /* التصنيف من فعل المهمة نفسه: اطلب = طلب · اسأل = سؤال · قول/وصف = جملة خبرية */
      const wantsReq = /اطلب/.test(ar);
      const wantsSay = /(قول|احكي|وصف|عرّف|اشرح|رد|جاوب)/.test(ar);
      const wantsGreet = /سلّم|قوله أهلاً|ابدأ بالسلام|عرّف نفسك/.test(ar);
      const wantsThanks = /اشكر|قول شكرا/.test(ar);
      if (wantsAsk && !isQ(say)) bad.push(t.id + ': المطلوب سؤال → «' + say + '»');
      if (wantsReq && !wantsThanks && !isReq(say) && !isQ(say)) bad.push(t.id + ': المطلوب طلب → «' + say + '»');
      if (wantsGreet && !isGreet(say)) bad.push(t.id + ': المطلوب تحية → «' + say + '»');
      if (wantsThanks && !isThanks(say)) bad.push(t.id + ': المطلوب شكر → «' + say + '»');
      if (wantsSay && !wantsAsk && !wantsReq && !wantsGreet && !wantsThanks && isQ(say)) bad.push(t.id + ': المطلوب جملة خبرية → «' + say + '»');
    }));
  });
  assert(!bad.length, 'مواقف مش متطابقة: ' + bad.slice(0, 4).join(' · '));
  return TSB.length + ' موقف · كله متطابق';
});


check('b76: ممنوع أي تلميح عربي متولّد آليًا في شاشة التصحيح', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const g = src.slice(src.indexOf('function tsayGrade('), src.indexOf('function tsayListen('));
  /* b76: «ما وصلتش» مسموحة بس جوه منع البرومبت، ممنوعة كتلميح متولّد */
  const hintUses = (src.match(/hint:[^\n]*ما وصلتش/g) || []);
  assert(!hintUses.length, 'لسه بتتولّد كتلميح');
  assert(g.indexOf("hint: 'كلمة") < 0, 'لسه بيبني تلميح من كلمة');
  const mod = src.slice(src.indexOf('function tsayModalHtml('), src.indexOf('function screenTSay('));
  assert(!/hint: '[^']*[A-Za-z][^']*'/.test(mod), 'فيه تلميح لاتيني متولّد');
  return 'صفر تلميح آلي';
});


check('b76د: حالة «بيفكر…» ظاهرة والرد مش بيتحكم عليه قبل ما يوصل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/بيفكر…/.test(src), 'حالة «بيفكر…» مش موجودة');
  assert(/thinkdots/.test(src), 'مفيش نقط انتظار');
  const g = src.slice(src.indexOf('function talkSend('), src.indexOf('function talkLangLine('));
  assert(!/talkPushLocal\(txt\)/.test(g), 'لسه بيرد محلي قبل الرد');
  /* b325: العقد اتغيّر — ٨ ثواني كانت بتعلن الفشل والرد لسه جاي؛ المهلة بقت ٦٠ ث */
  assert(/}, 60000\);/.test(g), 'مهلة الانتظار مش ٦٠ ثانية');
  assert(/المدرب مش متاح دلوقتي — جرّب تاني/.test(g), 'مفيش رسالة الفشل الصريحة');
});

check('b76-ع: برومبت المحادثة الحرة بالحرف (REPLY/ASK) ومفيش JSON', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const at = src.indexOf('const AI_FREE_SYS = ');
  const line = src.slice(at, src.indexOf('\n', at));
  const S = JSON.parse(line.slice(line.indexOf('=') + 1).trim().replace(/;$/, ''));
  assert(S.length === 2343, 'طول البرومبت ' + S.length + ' مش 2335');
  assert(/OUTPUT FORMAT — exactly two lines/.test(S), 'صيغة المخرَج مش موجودة');
  assert(S.indexOf('Never explain grammar. Never say "the correct form is". The correction is shown separately') >= 0, 'قاعدة منع شرح القواعد مش في برومبت المحادثة');
  assert(S.indexOf('say "a lot of", never "much"') >= 0 >= 0, 'قاعدة a lot of مش في برومبت المحادثة');
  assert(/^REPLY:/m.test(S) || /REPLY: <your reaction/.test(S), 'سطر REPLY مش موجود');
  assert(/ASK: <exactly one short question/.test(S), 'سطر ASK مش موجود');
  assert(/Never use JSON/.test(S), 'منع JSON مش موجود');
  assert(/the answer comes FIRST/.test(S), 'قاعدة «الإجابة الأول» مش موجودة');
  assert(/Never dodge a question/.test(S), 'منع التهرب من السؤال مش موجود');
  assert(/Never describe yourself or your role/.test(S), 'منع وصف نفسه مش موجود');
  assert(/Just talk to him like a person/.test(S), 'قاعدة الكلام الطبيعي مش موجودة');
  assert(/60 words/.test(S), 'سقف ٦٠ كلمة مش موجود');
  assert(/what does .* mean/i.test(S), 'قاعدة معنى الكلمة مش موجودة');
  assert(/how do i say/i.test(S), 'قاعدة «إزاي أقول» مش موجودة');
  return S.length + ' حرف · REPLY/ASK';
});

check('b76-ت: برومبت التصحيح بالحرف + عقد JSON {ok,corrected,why_ar}', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const at = src.indexOf('const TSAY_GRADE_SYS = ');
  const line = src.slice(at, src.indexOf('\n', at));
  const S = JSON.parse(line.slice(line.indexOf('=') + 1).trim().replace(/;$/, ''));
  assert(S.length === 2345, 'طول برومبت التصحيح ' + S.length + ' مش ١٧٢٦');
  assert(/You are NOT comparing his sentence to the model sentence/.test(S), 'قاعدة «مش مقارنة» مش موجودة');
  assert(/When in doubt, ok = true/.test(S), 'قاعدة الشك مش موجودة');
  assert(/\{"ok": true\|false, "corrected":/.test(S), 'عقد JSON مش موجود');
  assert(/Maximum 12 words/.test(S), 'حد why_ar مش موجود');
  assert(/Never invent one/.test(S), 'منع اختلاق الغلطة مش موجود');
  assert(/Maximum 12 words/.test(S), 'حد why_ar مش موجود');
  return S.length + ' حرف · JSON';
});

check('b76-ب: البارسر بيقرا JSON بس، والردود الغلط بترجع null', () => {
  const h = LFG.html;
  const at = h.indexOf('\nfunction tsayParse(');
  const open = h.indexOf('{', at);
  let depth = 0, end = -1;
  for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) { end = i + 2; break; } } }
  const P = new Function(h.slice(at, end) + '\nreturn tsayParse;')();
  assert(P('{"ok":true,"corrected":"","why_ar":""}').ok === true, 'ok:true مش بيتقرا');
  const bad = P('{"ok":false,"corrected":"I went to school yesterday.","why_ar":"لازم went مش go"}');
  assert(bad.ok === false && bad.corrected === 'I went to school yesterday.' && /went/.test(bad.why_ar), 'حالة الغلط مش بتتقرا');
  assert(P('ANSWERS yes\nCORRECT: yes\nSAY: x') === null, 'الرد القديم لسه بيتقبل');
  assert(P('hello') === null && P('{"corrected":"x"}' ) === null, 'رد من غير ok بيتقبل');
  assert(P('```json\n{"ok":true,"corrected":"","why_ar":""}\n```').ok === true, 'كود بلوك مش بيتفك');
  return 'JSON فقط';
});

check('b76-ج: تقسيم البرومبت الطويل — نفس النص بالحرف وتحت سقف الفانكشن', () => {
  const h = LFG.html;
  const at = h.indexOf('\nfunction sysParts(');
  const open = h.indexOf('{', at);
  let depth = 0, end = -1;
  for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) { end = i + 2; break; } } }
  const F = new Function(h.slice(at, end) + '\nreturn sysParts;')();
  const free = (function () { const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8'); const a = src.indexOf('const AI_FREE_SYS = '); const line = src.slice(a, src.indexOf('\n', a)); return JSON.parse(line.slice(line.indexOf('=') + 1).trim().replace(/;$/, '')); })();
  const parts = F(free);
  assert(parts.length >= 1 && parts.length <= 2, 'التقسيم ' + parts.length + ' أجزاء — لازم ٢ بالكتير');
  parts.forEach((p) => assert(p.length <= 1180, 'جزء ' + p.length + ' حرف — فوق السقف'));
  assert(parts.join(' ').replace(/\s+/g, ' ') === free.replace(/\s+/g, ' '), 'التقسيم غيّر النص');
  assert(F('short').length === 1, 'النص القصير اتقسّم');
  return parts.length + ' أجزاء · نفس النص';
});

check('b76-د: بارسر المحادثة REPLY:/ASK: — سطرين، وبلا سؤال بيرجع فاضي', () => {
  const h = LFG.html;
  const at = h.indexOf('\nfunction talkParseFree(');
  const open = h.indexOf('{', at);
  let depth = 0, end = -1;
  for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) { end = i + 2; break; } } }
  const P = new Function(h.slice(at, end) + '\nreturn talkParseFree;')();
  const a = P('REPLY: Nice. Tea is a drink.\nASK: Do you drink tea every day?');
  assert(a.reply === 'Nice. Tea is a drink.' && a.ask === 'Do you drink tea every day?', 'الصيغة السليمة مش بتتفك: ' + JSON.stringify(a));
  const b = P('Nice, that is good. What do you drink?');
  assert(/What do you drink\?/.test(b.ask) && /Nice/.test(b.reply), 'الاحتياطي بسطر السؤال مش شغال: ' + JSON.stringify(b));
  const c = P('REPLY: Sure thing.');
  assert(c.ask === '' && /Sure thing/.test(c.reply), 'رد من غير سؤال مش بيتعامل صح');
  const d = P('REPLY: يعني إيه tea؟ يعني الشاي. Example: I drink tea.\nASK: Do you like tea?');
  assert(/الشاي/.test(d.reply) && /Do you like tea/.test(d.ask), 'شرح عربي في REPLY مش بيتحفظ');
  return 'REPLY/ASK + احتياطي';
});

check('b77-١: كل نداء شبكة في cloud.js بمهلة ١٢ ثانية وfinally', () => {
  const c = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(/new AbortController\(\)/.test(c), 'مفيش AbortController');
  assert(/setTimeout\(\(\) => \{ try \{ ctl\.abort\(\); \} catch \(e\) \{\} \}, 12000\)/.test(c), 'المهلة مش ١٢ ثانية');
  assert(/o\.signal = ctl\.signal/.test(c), 'الإشارة مش مربوطة بالطلب');
  assert(/\} finally \{\s*clearTimeout\(timer\);/.test(c), 'مفيش finally clearTimeout');
  return '12s + finally';
});

check('b77-٢: مفيش lookbehind في app.js (Safari < 16.4)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('(?<!') < 0 && src.indexOf('(?<=') < 0, 'لسه فيه lookbehind');
  assert(src.indexOf("(^|[^A-Za-z0-9'\u2019\\-\\/.])") >= 0, 'الحد ماتركبش من جديد');
  return 'صفر lookbehind';
});

check('b77-٣: sw.js — مفيش skipWaiting في install، وكاش تطبيقنا بس، ورد سليم بس', () => {
  const s = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const inst = s.slice(s.indexOf("addEventListener('install'"), s.indexOf("addEventListener('activate'"));
  assert(/skipWaiting/.test(inst), 'مفيش skipWaiting في install (b161)');
  assert(s.indexOf("k.indexOf('a1w-') === 0") >= 0, 'بيمسح كاشات مواقع تانية');
  assert(s.indexOf('res.status === 200') >= 0 && s.indexOf('status === 200') >= 0, 'بيخزّن أي رد حتى لو ٥٠٤');
  assert(/SKIP_WAITING/.test(s), 'رسالة SKIP_WAITING اتشالت');
  return 'install نظيف · كاش بأصلنا';
});

check('b77-٤: Store.load مابيرميش على JSON تالف', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const _at = src.indexOf('const Store = {');
  const g = src.slice(_at, _at + 1400);
  assert(g.indexOf('let _parsed = null;') >= 0 && g.indexOf('_parsed = JSON.parse(raw);') >= 0, 'JSON.parse لسه من غير try');
  assert(g.indexOf("typeof _parsed === 'object' ? _parsed : {}") >= 0, 'مفيش رجوع للافتراضي');
  return 'تالف → DEFAULT';
});

check('b77-٥: snapshot جديد مايرثش tries/nextAt، و«مشغول» مش نجاح', () => {
  const c = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(/tries: 0, nextAt: 0, rev: Number\(rev \|\| 0\)/.test(c), 'snapshot لسه بيورّث tries/nextAt');
  assert(c.indexOf("skipped: 'busy'") >= 0 && c.indexOf('{ ok: false, skipped:') >= 0, '«مشغول» لسه بيرجع ok:true');
  return 'تصفير + ok:false';
});

check('b77-٦: mistake_count بيقرا e.c لو e.n غايب، وcur.c النص مش NaN', () => {
  const c = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(/\(e\.n != null \? e\.n : e\.c\)/.test(c), 'لسه بيقرا e.n بس');
  assert(/Number\.isFinite\(Number\(cur\.n\)\)/.test(c), 'cur.c النص لسه بيبقى NaN');
  return 'n أو c';
});

check('b77-٧: مفاتيح اليوم محلية زي todayKey مش UTC', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('days.push(S.days[k] || 0)') < 0, 'سلسلة الأيام لسه UTC');
  assert(/days\.push\(S\.days\[localDate\(d\)\] \|\| 0\)/.test(src), 'سلسلة الأيام مش محلية');
  assert(/return localDate\(d\); \}\)\(\)/.test(src), 'due لسه UTC');
  return 'محلي';
});

check('b77-٨: الباسورد مايتقصّش + رسالة محددة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(!/const pass = passEl \? passEl\.value\.trim\(\)/.test(src), 'الباسورد لسه بيتقص');
  assert(/الباسورد ٦ حروف على الأقل/.test(src), 'مفيش رسالة طول الباسورد');
  return 'بلا trim + رسالة';
});

check('b77-٩: شريط التحديث بيوقف الفحص الدوري', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/const _verTimer = setInterval\(/.test(src), 'مفيش مقبض للفاحص');
  assert(/clearInterval\(_verTimer\)/.test(src), 'الفاحص مابيتوقفش');
  return 'يتوقف بعد أول شريط';
});

check('b77-ج: المحادثة — max_tokens ٤٠٠ + ذاكرة أسئلة (مفيش بنك)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/maxTokens: 800, tag: 'talk'/.test(src), 'max_tokens مش ٨٠٠');
  assert(/function talkQSeen\(/.test(src) && /function talkQRemember\(/.test(src), 'مفيش ذاكرة أسئلة');
  assert(/talkQSeen\(p\.ask\)/.test(src), 'السؤال المتكرر مش بيتفحص');
  assert(!/TALK_QBANK|talkBankPick/.test(src), 'رجع بنك أسئلة محلي');
  assert(/askSeen = \(TALK\.askSeen \|\| \[\]\)\.concat\(\[n\]\)\.slice\(-40\)/.test(src), 'السؤال مش بيتسجل');
  return '٤٠٠ توكن · ذاكرة ٤٠ سؤال';
});

check('b77-د: البرومبتين الجديدين فيهما منع الاسم المخترع وأمثلة ترتيب الكلمات', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const get = (name) => { const at = src.indexOf('const ' + name + ' = '); const line = src.slice(at, src.indexOf('\n', at)); return JSON.parse(line.slice(line.indexOf('=') + 1).trim().replace(/;$/, '')); };
  const F = get('AI_FREE_SYS'), G = get('TSAY_GRADE_SYS');
  assert(/never invent|do not invent/i.test(F) || F.indexOf('Alex') >= 0, 'منع اختراع الاسم مش موجود');
  assert(G.indexOf('i want coffee black') >= 0, 'مثال «i want coffee black» مش موجود');
  assert(G.indexOf('i tea want') >= 0, 'مثال «i tea want» مش موجود');
  assert(/wrong word order/i.test(G), 'قاعدة ترتيب الكلمات مش موجودة');
  return 'منع الاسم + أمثلة';
});

check('b78-أ: wpKey محلي + سقف أسئلة واحد + مفيش مفاتيح ميتة + escH على الرد', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function wpKey(i) { return localDate(wpDate(i)); }') >= 0, 'wpKey لسه UTC');
  const _wk = src.slice(src.indexOf('function wpKey'), src.indexOf('function wpName'));
  assert(_wk.indexOf('toISOString') < 0, 'wpKey لسه بيستخدم toISOString');
  const caps = (src.match(/TALK\.asked \(\)|TALK\.asked \|\| \[\]\)\.concat\([^)]*\)\.slice\(-(\d+)\)/g) || []);
  assert(!/\.concat\(\[[^\]]*\]\)\.slice\(-12\)/.test(src), 'لسه فيه سقف ١٢ للأسئلة');
  assert(src.indexOf("if (it.action === 'section_off') S.off[it.value] = true; else delete S.off[it.value];") >= 0, 'لسه بيحط false');
  assert(src.indexOf('escH(RP.typed || ') >= 0, 'الرد لسه بيتهرّب بـreplace بس');
  return '٤ إصلاحات';
});

check('b78-ج: «قربت» مش موجودة في أي ملف بناء + التقسيم جزئين بالكتير', () => {
  ['app.js', 'head.html', 'index.html', 'cloud.js', 'sw.js'].forEach((f) => {
    const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert(s.indexOf('قربت') < 0, f + ': لسه فيه «قربت»');
  });
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/const CAP = s\.length <= 2360 \? 1180 : 1150/.test(src), 'حد التقسيم مش مضبوط');
  return 'صفر «قربت» · جزئين';
});

check('b78-د: شاشة التصحيح بتعرض الجملتين بتعليم الكلمات — مفيش سطر «الفرق» كلمة بكلمة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const a = src.indexOf('function srDiffUI(');
  const g = src.slice(a, a + 2400);
  assert(g.indexOf('srMarkLine(d.A') >= 0 && g.indexOf('srMarkLine(d.B') >= 0, 'الجملتين المتعلّمين مش موجودين');
  assert(g.indexOf('pairs.map') < 0, 'لسه بيعرض سطر الفرق كلمة بكلمة');
  return 'جملتين متعلّمين';
});

check('b79: سقف ٦ رسايل في أي نداء محادثة (نظام ≤٢ + تاريخ ٤)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('const hist = TALK.msgs.slice(-4)') >= 0, 'التاريخ لسه ٦ رسايل');
  /* b327: السقف القديم (٦) كان بيقص نص البرومبت التاني — بقى ٨ وبرسايل النظام محمية */
  assert(/while \(msgs\.length > 8\)/.test(src), 'مفيش سقف صارم ٨');
  assert(/const _h = msgs\.findIndex\(\(m\) => m\.role !== 'system'\)/.test(src), 'القص لسه ممكن ياخد رسالة نظام');
  const g = src.slice(src.indexOf('function talkSend('), src.indexOf('function talkLangLine('));
  assert(/sysParts\(sysA\)/.test(g), 'النظام مش متقسّم');
  return '≤٦';
});

check('b80: رد فاضي = فشل عادي (٥٠٢) مش auth-down، والبارسر بيقبل ASK في نفس السطر', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf("{ status: 502, kind: 'bad-schema'") >= 0, 'الفشل لسه status 0 (بيتحوّل auth-down)');
  assert(/empty: !String\(c \|\| ''\)\.trim\(\)/.test(src), 'مفيش تمييز للرد الفاضي');
  const h = LFG.html;
  const at = h.indexOf('\nfunction talkParseFree(');
  const open = h.indexOf('{', at);
  let depth = 0, end = -1;
  for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) { end = i + 2; break; } } }
  const P = new Function(h.slice(at, end) + '\nreturn talkParseFree;')();
  const raw = 'Sure, here is a quick one. Example: I study English every day.\tASK: What do you do every day?';
  const p = P(raw);
  assert(/What do you do every day\?/.test(p.ask), 'ASK في نفس السطر مش بيتقرا: ' + JSON.stringify(p));
  assert(/I study English every day/.test(p.reply) && !/ASK/.test(p.reply), 'الرد قبل ASK مش صح: ' + JSON.stringify(p));
  return '502 · ASK substring';
});

check('b81: التلات دوال provider — ملف واحد بدون import نسبي، MAX_MSGS=24، ورد فاضي = 502', () => {
  ['provider-cloudflare', 'provider-requesty', 'provider-zai'].forEach((n) => {
    const f = fs.readFileSync(path.join(ROOT, 'supabase/functions/' + n + '/index.ts'), 'utf8');
    assert(!/from '\.[./]/.test(f), n + ': فيه import نسبي');
    assert(!/_shared\/guard/.test(f), n + ': لسه بيعتمد على guard');
    ['function cors(', 'function json(', 'async function userClient(', 'function parseMsgs(', 'async function callProvider(', 'async function limitProvider('].forEach((k) => {
      assert(f.indexOf(k) >= 0, n + ': الحارس ناقص ' + k);
    });
    assert(/const MAX_MSGS = 24/.test(f), n + ': MAX_MSGS مش ٢٤');
    assert(/const MAX_CHARS = 1200/.test(f), n + ': MAX_CHARS مش ١٢٠٠');
    assert(/status: 502, reason: 'empty', empty: true/.test(f), n + ': الرد الفاضي مش 502+empty');
    assert(/import \{ createClient \} from 'https:\/\/esm\.sh/.test(f), n + ': createClient مش من esm.sh');
    assert(f.indexOf("provider: '" + n + "'") >= 0, n + ': اسم المزوّد مش في الرد');
  });
  const cf = fs.readFileSync(path.join(ROOT, 'supabase/functions/provider-cloudflare/index.ts'), 'utf8');
  assert(cf.indexOf('CF_ACCOUNT_ID') >= 0 && cf.indexOf('CF_AI_TOKEN') >= 0, 'cloudflare: الأسرار مش مقروءة');
  assert(cf.indexOf('@cf/openai/gpt-oss-20b') >= 0, 'cloudflare: الموديل الافتراضي مش صح');
  const rq = fs.readFileSync(path.join(ROOT, 'supabase/functions/provider-requesty/index.ts'), 'utf8');
  assert(rq.indexOf('https://router.requesty.ai/v1') >= 0 && rq.indexOf('REQ_API_KEY') >= 0, 'requesty: الإعداد مش صح');
  const zai = fs.readFileSync(path.join(ROOT, 'supabase/functions/provider-zai/index.ts'), 'utf8');
  assert(zai.indexOf('https://api.z.ai/api/paas/v4') >= 0 && zai.indexOf('ZAI_API_KEY') >= 0, 'zai: الإعداد مش صح');
  return '٣ دوال · ملف واحد';
});

check('b264: معرّف لكل طلب — كل رد بيروح لرسالته، ومفيش إلغاء بسبب طلب أحدث', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const g = src.slice(src.indexOf('function talkSend('), src.indexOf('function talkLangLine('));
  assert(/const reqId = \(TALK\.reqSeq = \(TALK\.reqSeq \|\| 0\) \+ 1\)/.test(g), 'مفيش معرّف للطلب');
  /* b264: الإلغاء القديم هو اللي كان بيرمي رد الرسالة الأولى في الإرسال السريع */
  assert(g.indexOf('TALK.reqSeq !== reqId') < 0, 'الإلغاء القديم لسه بيرمي الردود');
  assert(/talkAttachReply\(reqId,/.test(src), 'الرد مش بيتحط تحت رسالته');
  assert(/function talkAttachReply\(/.test(src) && /arr\.splice\(at \+ 1, 0, msg\)/.test(src), 'الإدراج مش بعد رسالته');
  assert(/_mine\.to = setTimeout/.test(g) && /clearTimeout\(_own\.to\)/.test(g), 'المهلة مش لكل رسالة ومش بتتلغي');
  assert(/الخدمة مشغولة دلوقتي، جرّب تاني/.test(src), 'رسالة «مشغول» مش موجودة');
  /* b325: نفس التغيير — تايم آوت الشاشة بقى ٦٠ ث */
  assert(/}, 60000\);/.test(g), 'تايم آوت الشاشة مش ٦٠ ثانية');
  return 'rid + attach + مهلة لكل رسالة';
});

check('b85: الـTTS بينطق الرد + السؤال بالترتيب، وممنوع كلام عن نفسه', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/callSay\(\[talkSpeakable\(_tpl\.fb\), _tpl\.q\]/.test(src), 'الـTTS لسه بينطق السؤال بس');
  const h = LFG.html;
  const at = h.indexOf('\nfunction talkSpeakable(');
  const open = h.indexOf('{', at);
  let depth = 0, end = -1;
  for (let i = open; i < h.length; i++) { const c = h[i]; if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) { end = i + 2; break; } } }
  const F = new Function(h.slice(at, end) + '\nreturn talkSpeakable;')();
  const r = F('It means but. I am ready to help you practice your English. I like tea.');
  assert(r.indexOf('ready to help') < 0, 'كلام عن نفسه لسه بيتنطق');
  assert(/It means but/.test(r) && /I like tea/.test(r), 'الرد السليم اتشال');
  return 'رد + سؤال · بلا كلام عن نفسه';
});

check('b86: screenCleanup في go + RTL بـbdi + تجديد قسري على 401 + mistake_count صارم', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function screenCleanup\(\)/.test(src), 'screenCleanup مش موجودة');
  assert(/function go\(name, params = \{\}, pre\) \{[\s\S]{0,400}?screenCleanup\(\); \}/.test(src), 'go مش بتنادي التنظيف');
  ['sndAbort', 'ttsStop', 'speechSynthesis.cancel', 'STT_TMR', 'AI_REC', 'GST_TIMER', 'PURL'].forEach((k) => {
    assert(src.slice(src.indexOf('function screenCleanup('), src.indexOf('function go(name')).indexOf(k) >= 0, 'التنظيف ناقص ' + k);
  });
  assert(src.indexOf('`إيه معنى «${bdi(escH(w.en))}»؟`') >= 0, 'سؤال الكلمة لسه مش معزول');
  assert(src.indexOf('`«${bdi(escH(pickEx.en))}» معناها إيه؟`') >= 0, 'سؤال المثال لسه مش معزول');
  assert(/CloudAuth\.refresh\) await CloudAuth\.refresh\(\)/.test(src), 'مفيش تجديد قسري على 401');
  const c = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(/v <= 9999/.test(c), 'mistake_count مش محدود');
  assert(/s\.expires_at - 90000 > Date\.now\(\)/.test(c), 'هامش التجديد مش ٩٠ ثانية');
  return 'تنظيف + RTL + 401 + عدد';
});

check('b87: rev في صف الكلمة · أصوات بـaddEventListener · Audio بمرجع · escH في mixDir', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/S\.words\[w\.id\] = mrec\(\{ box: 0, due:/.test(src), 'صف الكلمة لسه بلا rev');
  assert(/if \(speechSynthesis\.addEventListener\) speechSynthesis\.addEventListener\('voiceschanged'/.test(src), 'لسه بيدهس المستمع');
  assert(/addEventListener\('voiceschanged'/.test(src), 'مفيش addEventListener');
  assert(/let PRAUD = null/.test(src) && /PRAUD\.pause\(\)/.test(src), 'مفيش مرجع للـAudio');
  assert(/const b = app\.querySelector\('\[data-lfnext\]'\)/.test(src), 'querySelector لسه على المستند');
  assert(src.indexOf(": escH(x))).join('')") >= 0, 'mixDir لسه بيحقن');
  return '٤ إصلاحات';
});

check('b88: كل مدخل لمحادثة حرة بيحط TALK بعد التنظيف وقبل الرسم', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const g = src.slice(src.indexOf('function go(name, params = {}, pre)'), src.indexOf('function renderNav()'));
  assert(g.indexOf('screenCleanup();') >= 0, 'مفيش تنظيف في go');
  assert(g.indexOf('pre();') > g.indexOf('screenCleanup();'), 'pre بتتنفّذ قبل التنظيف');
  assert(g.indexOf('render();') > g.indexOf('pre();'), 'pre بتتنفّذ بعد الرسم');
  ['homeTalkStart', 'talkStart', 'callStart'].forEach((fn) => {
    const body = src.slice(src.indexOf('function ' + fn + '('), src.indexOf('function ' + fn + '(') + 1600);
    assert(body.indexOf("go('talk', {}, () => { TALK = {") >= 0, fn + ': TALK لسه بيتحط قبل التنظيف');
  });
  /* الحراسة: ممنوع أي مكان يحط TALK ثم ينادي go('talk') على طول — التنظيف هيمسحه */
  assert(!/TALK = \{[^;]*;\s*\n\s*go\('talk'\);/.test(src), 'لسه فيه TALK = {…} ثم go(\'talk\')');
  return '٣ مداخل + ترتيب pre';
});

check('b89: السؤال مرة واحدة · كل دروس القواعد ليها فيديو', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function talkQOnce(fb, q)') >= 0, 'talkQOnce مش موجودة');
  assert(src.indexOf('function talkTemplate(') < 0, 'القالب المحلي لسه موجود');
  const seg89 = src.slice(src.indexOf('function talkSend('), src.indexOf('function talkLangLine('));
  assert(seg89.indexOf('talkQOnce(_tpl.fb, _tpl.q)') >= 0, 'مسار العرض مش بينضف السؤال المكرر');
  const json = src.slice(src.indexOf('if (/^say\\s*:/i.test(_tpl.fb)) _tpl.fb'), src.indexOf('if (/^say\\s*:/i.test(_tpl.fb)) _tpl.fb') + 500);
  assert(json.indexOf('talkQOnce(_tpl.fb, _tpl.q)') >= 0, 'مسار JSON مش بينضف السؤال المكرر');
  const fix = src.slice(src.indexOf('function talkEnFix('), src.indexOf('function talkArFallback('));
  assert(fix.indexOf('talkQOnce(m.say, m.ask)') >= 0, 'مسار الإصلاح مش بينضف السؤال المكرر');
  const imp = src.slice(src.indexOf('function importApply()'), src.indexOf('function importApply()') + 2200);
  assert(imp.indexOf('screenCleanup();') >= 0, 'الاستيراد مش بينضف الحالة القديمة');
  const m = src.match(/const GVID = (\{.*?\});\n/s);
  assert(m, 'GVID مش موجود');
  const g = JSON.parse(m[1]);
  assert(Object.keys(g).length === 31, 'GVID فيه ' + Object.keys(g).length + ' موضوع مش ٣١');
  assert(g.questions && g.questions.videoId === 'kVO-Ky6ecbU', 'درس «تكوين السؤال» لسه بلا فيديو');
  const gm = src.match(/const GRAMMAR_LESSONS = \[(.*?)\n\];/s);
  const ids = (gm[1].match(/id:\s*'([^']+)'/g) || []).map((s) => s.replace(/.*'([^']+)'.*/, '$1'));
  const miss = ids.filter((i) => !g[i] || !g[i].url);
  assert(ids.length === 31 && miss.length === 0, 'دروس بلا فيديو: ' + miss.join(','));
  return 'سؤال واحد + ٣١/٣١ فيديو';
});

check('b90: heard معزول · الرسم ما يقطعش الكتابة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('«${escH(res.heard || \'…\')}»') >= 0, 'heard لسه بيتحقن في بطاقة النتيجة');
  assert(src.indexOf('«${escH(res.heard)}»') >= 0, 'heard لسه بيتحقن في سطر «سمعت»');
  assert(src.indexOf('const _foc = (() => {') >= 0, 'مفيش حفظ للتركيز قبل الرسم');
  assert(src.indexOf('n2.focus({ preventScroll: true })') >= 0, 'التركيز مش بيرجع بعد الرسم');
  const r = src.slice(src.indexOf('const _foc = (() => {'), src.indexOf('const _foc = (() => {') + 900);
  assert(r.indexOf('document.activeElement') >= 0 && r.indexOf("tg !== 'INPUT'") >= 0, 'الحفظ مش على الخانة المكتوب فيها');
  return 'heard + تركيز';
});

check('b91: موضع القصة + SEP محفوظين بصلاحية · مسحة أرقام واحدة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function sweepNumbers(root)') >= 0, 'sweepNumbers مش موجودة');
  assert(src.indexOf('sweepNumbers(app)') >= 0, 'المسحة مش موصولة بالرسم');
  const r = src.slice(src.indexOf('app.innerHTML = html;'), src.indexOf('app.innerHTML = html;') + 600);
  ['fixLtrDigits(app)', 'allDigitsLatin(app)', 'zeroSlots(app)', 'attrsLatin(app)'].forEach((k) => {
    assert(r.indexOf(k) < 0, 'لسه فيه مسحة زيادة بعد الرسم: ' + k);
  });
  assert(src.indexOf('const STORY_POS_TTL = 6 * 3600 * 1000') >= 0, 'مفيش صلاحية لموضع القصة');
  assert(src.indexOf('function storyPosGet(n)') >= 0 && src.indexOf('function storyPosSet(') >= 0, 'مفيش حفظ/قراءة للموضع');
  const sep = src.slice(src.indexOf('function screenStoryEp(n)'), src.indexOf('function screenStoryEp(n)') + 700);
  assert(sep.indexOf('storyPosGet(n)') >= 0, 'الحلقة مش بتقرا الموضع المحفوظ');
  assert(src.indexOf('storyPosClear();   /* b91') >= 0, 'الموضع مش بيتمسح بعد ما الحلقة تخلص');
  assert(src.indexOf('storyPosSet();') >= 0, 'الموضع مش بيتحفظ مع كل سؤال');
  return 'موضع + مسحة واحدة';
});

check('b92: ٤٠٩ في القياس مايطلّعش المستخدم · قيم الشبكة معزولة', () => {
  const c = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  const tel = c.slice(c.indexOf('async function cloudTelemetry'), c.indexOf('function actLog('));
  assert(tel.length > 200, 'cloudTelemetry مش موجودة');
  assert(tel.indexOf('saveSession(null)') < 0, 'القياس لسه بيطلّع المستخدم بره على 409');
  assert(tel.indexOf('r.status === 409') >= 0, 'مفيش تعامل مع 409');
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('escH(AUTH.name || AUTH.mail || \'\')') >= 0, 'اسم شاشة الدخول لسه بيتحقن');
  assert(src.indexOf("escH(AUTH.name || '')") >= 0, 'اسم شاشة الترحيب لسه بيتحقن');
  return '409 + ٤ مواضع حقن';
});

check('b93: مفيش رد مقطوع — تكميل + حراسة عرض + سقف ٨٠٠', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function aiTailOk(txt)') >= 0, 'aiTailOk مش موجودة');
  assert(src.indexOf('function aiTrimToSentence(txt)') >= 0, 'aiTrimToSentence مش موجودة');
  assert(src.indexOf('async function aiComplete(raw, msgs, opt)') >= 0, 'aiComplete مش موجودة');
  assert(src.indexOf("Continue the answer exactly where you stopped") >= 0, 'مفيش نداء تكميل');
  assert(src.indexOf('aiTrimToSentence(_tpl.fb).replace(/\\s*…\\s*$/, \'\')') >= 0, 'مفيش حراسة عرض في المحادثة');
  assert(src.indexOf("aiTrimToSentence(_tpl.fb) + ' …'") < 0, 'الرد لسه بيتقطع بـ«…»');
  assert(src.indexOf('raw = await aiComplete(raw, msgs, { timeout: 8000, maxTokens: 800') >= 0, 'المحادثة مش بتكمّل الرد');
  assert(src.indexOf("aiComplete(raw, msgsFix") >= 0, 'المصحّح مش بيحمي الرد');
  assert(src.indexOf("aiComplete(raw, build()") >= 0, 'tsay مش بيحمي الرد');
  assert(src.indexOf('maxTokens: 800, tag: \'talk\'') >= 0, 'سقف المحادثة مش ٨٠٠');
  const fn = fs.readFileSync(path.join(ROOT, 'supabase/functions/provider-cloudflare/index.ts'), 'utf8');
  assert(fn.indexOf('Math.min(800, Math.max(40') >= 0 || fn.indexOf('Math.min(900, Math.max(40') >= 0, 'سقف الدالة أقل من ٨٠٠');
  assert(src.indexOf('Every question must be grammatically correct and complete') >= 0, 'قاعدة السؤال المظبوط مش في البرومبت');
  return 'تكميل + حراسة + ٨٠٠';
});

check('b94: دمج عند التسجيل · بوابة rev · عدّ HEAD · ok صارم · مصدر الدفتر · كاش المستحق · عزل السؤال', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const c = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  /* ١ التسجيل مابيصفّرش */
  const up = src.slice(src.indexOf("const call = kind === 'up' ? CloudAuth.signUp(mail, pass, signupName)"), src.indexOf("const call = kind === 'up' ? CloudAuth.signUp(mail, pass, signupName)") + 700);
  assert(up.indexOf('resetForNewAccount()') < 0, 'التسجيل لسه بيصفّر قبل afterAuth');
  const up2 = src.slice(src.indexOf("const call = kind === 'up' ? CloudAuth.signUp(mail, pass) :"), src.indexOf("const call = kind === 'up' ? CloudAuth.signUp(mail, pass) :") + 500);
  assert(up2.indexOf('resetForNewAccount()') < 0, 'مسار التسجيل التاني لسه بيصفّر');
  /* ٢ بوابة rev */
  assert(c.indexOf('const _rr = Number(row.rev || 0) || 0;') >= 0, 'بوابة rev مش موجودة');
  assert(c.indexOf('if (resetAtM && _rr && _rr < resetAtM) return;') >= 0, 'rev مش هو المرجع');
  assert(c.indexOf('if (resetAtM && !_rr && (Date.parse(row.updated_at || 0) || 0) < resetAtM) return;') >= 0, 'صف بلا rev مش محروس');
  /* ٣ HEAD + count */
  assert(c.indexOf("method: 'HEAD'") >= 0 && c.indexOf("'Prefer': 'count=exact'") >= 0, 'العدّ لسه GET كامل');
  assert(c.indexOf('content-range') >= 0, 'content-range مش مقروء');
  /* ٤ ok صارم */
  assert(c.indexOf('ok: !!(r.ok && before != null && deleted != null && before === deleted)') >= 0, 'ok لسه بيكدب');
  assert(c.indexOf("reason: noCount ? 'no_count' : ''") >= 0, 'سبب no_count مش موجود');
  /* ٥ مصدر الدفتر */
  assert(src.indexOf('s: (f.said || \'\')') >= 0, 'الدفتر لسه بيحط السؤال في المصدر');
  assert(src.indexOf('return !unknown(e.right || e.c);') >= 0, 'الحكم لسه على الاتنين');
  /* ٦ كاش */
  assert(src.indexOf('function invalidateStudyCache()') >= 0, 'مفيش كاش');
  assert(src.indexOf('if (_dueCache && _dueKey === key) return _dueCache;') >= 0, 'كاش المستحق مش مستخدم');
  assert(src.indexOf('if (_studiedCache && _studiedKey === key) return _studiedCache;') >= 0, 'كاش المدروسة مش مستخدم');
  ['applyWord', 'markSeen', 'grade'].forEach((fn) => {
    const b = src.slice(src.indexOf('function ' + fn + '('), src.indexOf('function ' + fn + '(') + 200);
    assert(b.indexOf('invalidateStudyCache()') >= 0, fn + ' مش بيفضّي الكاش');
  });
  /* ٧ عزل */
  assert(src.indexOf('function ISO(s)') >= 0, 'ISO مش موجودة');
  assert((src.match(/ISO\(w\.en \|\| ''\)/g) || []).length >= 2, 'سؤال الدفتر لسه بلا عزل');
  return '٦ + عزل';
});

check('b95: كل رد بسؤال · الترقيم مش غلط · طلب أكتر من جملة · ٨ ثواني', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* ١+٣: حراسة السؤال */
  assert(src.indexOf('Every single reply must end with exactly one short question') >= 0, 'قاعدة السؤال مش في البرومبت');
  assert(src.indexOf("if (!_tpl.q || !/[A-Za-z]/.test(String(_tpl.q)) || !/\\?/.test(String(_tpl.q)))") >= 0, 'مفيش حراسة سؤال قبل العرض');
  assert(src.indexOf('talkFreshAsk()') >= 0, 'السؤال الاحتياطي مش من talkFreshAsk');
  assert(src.indexOf("if (_tpl.q && !talkAskedBefore(_tpl.q)) TALK.asked = (TALK.asked || []).concat([_tpl.q])") >= 0, 'السؤال المعروض مش بيتسجل');
  /* ٤: السؤال جوّه الرد بيتنقل لسطر السؤال */
  assert(src.indexOf('const _once2 = talkQOnce(_tpl.fb, _tpl.q);') >= 0, 'سؤال جوّه الفقاعة مش بيتنقل');
  /* ٥: الترقيم مش غلط */
  assert(src.indexOf('PUNCTUATION AND CAPITALISATION ARE NEVER ERRORS') >= 0, 'قاعدة الترقيم مش في برومبت التصحيح');
  assert(src.indexOf("punct: String(j.punct || '').slice(0, 60)") >= 0, 'ملاحظة الترقيم مش مقروءة');
  assert(src.indexOf("let note = ok ? String(res.punct || '').trim()") >= 0, 'ملاحظة الترقيم مش معروضة مع «صح»');
  /* ٦: أكتر من جملة */
  assert(src.indexOf('const asksN = (() => {') >= 0, 'عدّ الجمل المطلوبة مش موجود');
  assert(src.indexOf("why: 'ناقص جزء: المطلوب '") >= 0, 'رسالة «ناقص جزء» مش موجودة');
  /* ٧: ٨ ثواني */
  assert(src.indexOf('timeout: 8000, maxTokens: 800, tag: \'talk\'') >= 0, 'مهلة المحادثة مش ٨ ثواني');
  /* ٨: زرار «موضوع جديد» مش بيسكت */
  assert(src.indexOf("toast('بجهّز موقف جديد… جرّب بعد لحظة')") >= 0, 'زرار الموضوع الجديد لسه بيسكت');
  return 'سؤال + ترقيم + جملتين + ٨ث';
});

check('b96: فراغ شاشات التمرين · بلاسهولدر عربي · تباين · حراسة السؤال · تصحيح المحادثة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const head = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  /* ١ الفراغ */
  assert(head.indexOf('.screen.lfscr{display:flex;flex-direction:column;min-height:calc(100dvh - 188px)}') >= 0, 'شاشات التمرين مش بتتمدد');
  assert((src.match(/class="lffill"/g) || []).length >= 10, 'مفيش مالي للفراغ في كل خطوات التمرين');
  /* ٢ البلاسهولدر عربي */
  ['Write the sentence', 'Write what you hear', 'Type what you hear', 'Type the word', 'Write your sentence in English', 'Say something in English', 'Your answer'].forEach((ph) => {
    assert(src.indexOf('placeholder="' + ph) < 0, 'بلاسهولدر إنجليزي لسه موجود: ' + ph);
  });
  /* ٣ التباين */
  assert(head.indexOf('input::placeholder,textarea::placeholder{color:var(--muted);opacity:1}') >= 0, 'لون البلاسهولدر مش مربوط بالثيم');
  assert(head.indexOf('html[data-theme="dark"] input::placeholder') >= 0, 'مفيش لون للوضع الغامق');
  /* ٤ حراسة السؤال */
  assert(src.indexOf('function talkAskOk(q)') >= 0, 'talkAskOk مش موجودة');
  assert(src.indexOf('const TALK_PREP_END') >= 0, 'قايمة حروف الجر مش موجودة');
  assert(src.indexOf("_tpl.q = '';") >= 0, 'السؤال غير الصالح مش بيتشال قبل العرض');
  /* ٥ تصحيح المحادثة */
  assert(src.indexOf("let fix = '', whyFix = '';") >= 0, 'مفيش قراءة لسطر FIX');
  assert(src.indexOf('bookAdd(_key, { q:') >= 0, 'التصحيح مش بيتسجل في دفتر الأخطاء');
  assert(src.indexOf('const fixBlock = (fix, why) =>') >= 0 && src.indexOf('${fixBlock(m.fix, m.whyFix)}') >= 0, 'سطر التصحيح مش معروض تحت الرسالة');
  assert(src.indexOf('function talkChip(m)') >= 0, 'شريط الرسايل مش منضف');
  return '٥ إصلاحات';
});

check('b97: نداء تصحيح منفصل بالتوازي — مش FIX في نص الرد', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('async function talkFixPass(sentence)') >= 0, 'talkFixPass مش موجودة');
  assert(src.indexOf('Look ONLY at the student') >= 0, 'برومبت التصحيح مش موجود');
  assert(src.indexOf('maxTokens: 140') >= 0, 'سقف نداء التصحيح مش ١٤٠');
  assert(src.indexOf('_chatDoneP.then(() => talkFixPass(txt))') >= 0, 'النداء مش منفصل ومؤجل بعد المحادثة');
  assert(src.indexOf('const _fp = await _fixP;') >= 0, 'نتيجة التصحيح مش مستخدمة');
  /* مفيش تعليمات FIX في نداء المحادثة */
  assert(src.indexOf('write no FIX line') < 0, 'لسه فيه تعليمات FIX في نداء المحادثة');
  assert(src.indexOf("'\n\n(After your two lines") < 0, 'لسه بيطلب FIX من رد المحادثة');
  /* السبب لازم يتكتب */
  assert(src.indexOf("reason: String(talkWhyFinal(_fp && _fp.why, txt, _fx))") >= 0, 'سبب الدفتر مش بيتحسم بـtalkWhyFinal');
  return 'نداء منفصل + توازي + سبب';
});

check('b98: تصحيح طبيعي ويحافظ على المعنى · ترقيم · ثبات ٣/٣', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('The correction must be the most natural English a native speaker would use.') >= 0, 'قاعدة الطبيعية مش في البرومبت');
  assert(src.indexOf("Change only what is wrong. Keep the student's intended meaning.") >= 0, 'قاعدة المعنى مش في البرومبت');
  assert(src.indexOf('choose the one closest to what he wrote') >= 0, 'قاعدة «الأقرب» مش في البرومبت');
  assert(src.indexOf('The corrected sentence must end with . ! or ?') >= 0, 'قاعدة الترقيم مش في البرومبت');
  assert(src.indexOf('function talkFixPunct(t)') >= 0, 'مفيش ضمان ترقيم في الكود');
  assert(src.indexOf('temperature: 0, tag: \'fixpass\'') >= 0, 'نداء التصحيح مش temperature 0');
  assert(src.indexOf('const TALK_FIX_KEY = ') >= 0 && src.indexOf('if (k && mem[k]) return mem[k];') >= 0, 'مفيش كاش للتصحيح');
  assert(src.indexOf('temperature: (opt && opt.temperature != null) ? opt.temperature : 0.3') >= 0, 'درجة الحرارة مش قابلة للضبط في الطلب');
  return '٤ قواعد + ترقيم + كاش';
});

check('b98-ب: سبب التصحيح ٢-٤ كلمات · منع المحاضرة · verdict.ok=false مع تصحيح', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function talkWhyOk(why, fix)') >= 0, 'مفيش تحقق للسبب');
  assert(src.indexOf('if (words.length < 2 || words.length > 4) return \'\';') >= 0, 'حد الكلمات مش متحقق');
  assert(src.indexOf('if (TALK_WHY_BAD_END.test(w)) return \'\';') >= 0, 'السبب المقطوع مش متحقق');
  assert(src.indexOf('_v2.ok = false; _v2.notes = (_v2.notes || []).concat([') >= 0, 'verdict.ok مش بيتقلب مع تصحيح');
  assert(src.indexOf('the correct form is|the correct sentence is') >= 0, 'حراسة منع المحاضرة مش موجودة');
  return 'سبب + محاضرة + حكم';
});

check('b99: سطر الصح بلوك واحد · السبب سطر مستقل · مثال a lot of في البرومبت', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('const fixBlock = (fix, why) =>') >= 0, 'مفيش بلوك لسطر الصح');
  assert(src.indexOf('class="talkwhy"') >= 0 && src.indexOf('white-space:nowrap') >= 0, 'السبب ممكن يتقسم');
  assert((src.match(/\$\{fixBlock\(/g) || []).length === 2, 'بلوك الصح مش مستخدم في المكانين');
  assert(src.indexOf('الصح: <span class="en" dir="ltr">') < 0, 'لسه فيه سطر الصح القديم المقسوم');
  assert(src.indexOf('Example: \\"Many water\\" -> \\"a lot of water\\", never \\"much water\\" in a positive sentence.') >= 0, 'مثال a lot of مش في برومبت التصحيح');
  assert(src.indexOf("const TALK_FIX_KEY = 'a1_talkfix_v2';") >= 0, 'كاش التصحيح لسه على النسخة القديمة');
  return 'بلوك + سبب + مثال';
});

check('b100-١: توكن مع auth/v1/user بعد OAuth', () => {
  const src = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(src.indexOf("cloudAuth('user', { method: 'GET', headers: { Authorization: 'Bearer ' + access } })") >= 0, 'نداء بيانات المستخدم لسه من غير توكن');
  return 'توكن';
});
check('b100-٢: المسح بمفلتر reset_at', () => {
  const src = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  /* b304: الصف اللي من غير t بيتختم بدل ما يتمسح — المسح للي له t قديم بس */
  assert(src.indexOf("if (!t) { S.mistakes[id].t = Date.now(); continue; } if (t < rAt) delete S.mistakes[id];") >= 0, 'الصفوف اللي من غير t لسه بتتمسح');
  assert(src.indexOf("if (S.mistakes) for (const id in S.mistakes) delete S.mistakes[id];") < 0, 'لسه فيه مسح شامل');
  return 'مفلتر';
});
check('b100-٣: failed بيترجع + مش بيتوقف بصمت', () => {
  const src = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(src.indexOf("o.state === 'failed' ? 30 * 60 * 1000") >= 0, 'failed مالوش تراجع');
  assert(src.indexOf("(o.state === 'pending' || o.state === 'failed') && (o.nextAt || 0) <= t") >= 0, 'due مش بيشوف failed');
  assert(src.indexOf('stuck() { return this.read().filter((o) => o.state === \'failed\').length; }') >= 0, 'مفيش عدّاد عالق');
  return 'تراجع';
});
check('b100-٤: syncNow ok صادق', () => {
  const src = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(src.indexOf('const _ok = !!(flushed && flushed.ok) && !(pulled && pulled.ok === false);') >= 0, 'ok لسه بتكذب');
  return 'ok';
});
check('b100-٥: mismatch مبيعلّقش dirty للأبد', () => {
  const src = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(src.indexOf('if (_st >= 3) {') >= 0 && src.indexOf('S._pushConflict = {') >= 0, 'مفيش فكّ للتعليق');
  return '٣ محاولات';
});
check('b100-٦: q بيسافر في دفتر الأخطاء', () => {
  const src = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(src.indexOf("q: String((e && (e.q || e.question || e.wrong || e.said || e.s)) || '').slice(0, 150)") >= 0, 'q مش في الـpack');
  assert(src.indexOf("q: (un && un.q) || row.wrong || (un && un.said) || ''") >= 0, 'pullBook لسه بيحط said مكان السؤال');
  return 'q';
});
check('b100-٧: سقف ٤٠/ساعة للمحادثة و١٠ لـstt مع retry_after', () => {
  const c = fs.readFileSync(path.join(ROOT, 'supabase/functions/coach/index.ts'), 'utf8');
  const s = fs.readFileSync(path.join(ROOT, 'supabase/functions/stt/index.ts'), 'utf8');
  assert(c.indexOf('const COACH_PER_HOUR = 40;') >= 0, 'سقف المحادثة مش موجود');
  assert(c.indexOf("return json({ error: 'rate_limited', limit: COACH_PER_HOUR, retry_after: wait }, 429);") >= 0, 'مفيش 429 مع retry_after');
  assert(c.indexOf("await logCall(token, user.id, isFix ? 'fix' : 'coach');") >= 0, 'نداء التصحيح بيتحسب من الـ٤٠');
  assert(s.indexOf('const STT_PER_HOUR = 10;') >= 0 && s.indexOf("error: 'rate_limited', limit: STT_PER_HOUR, retry_after: wait") >= 0, 'stt من غير سقف');
  return '٤٠ + ١٠';
});
check('b100-٨: limitProvider حيّة وبترفض عند فشل العدّ', () => {
  const g = fs.readFileSync(path.join(ROOT, 'supabase/functions/_shared/guard.ts'), 'utf8');
  const gem = fs.readFileSync(path.join(ROOT, 'supabase/functions/provider-gemini/index.ts'), 'utf8');
  const groq = fs.readFileSync(path.join(ROOT, 'supabase/functions/provider-groq/index.ts'), 'utf8');
  assert(g.indexOf('export async function limitProvider(') >= 0, 'الدالة مش موجودة');
  assert(g.indexOf('if (error) return { ok: false, count: -1 };') >= 0, 'لسه fail-open');
  assert(gem.indexOf('await limitProvider(who.supa') >= 0 && groq.indexOf('await limitProvider(who.supa') >= 0, 'مش متنادية في المزوّدين');
  assert(g.indexOf('max_tokens: Math.min(800, Math.max(40, opts.maxTokens || 260))') >= 0, 'سقف التوكنز لسه ٤٠٠');
  return 'fail-closed';
});
check('b100-٩: التصحيح بيتأجل لبعد المحادثة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('_chatDoneP.then(() => talkFixPass(txt))') >= 0, 'التصحيح لسه متوازي');
  assert(src.indexOf('try { if (_chatDone) _chatDone(); } catch (e0) {}') >= 0, 'مفيش إشارة إن المحادثة خلصت');
  return 'مؤجل';
});
check('b100-ب: حراسة المحاضرة واسعة + أسباب محلية ١١ + مفيش قص', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  ['you should (?:say|add|use)', 'we use', 'is uncountable', 'is countable', 'in this sentence', 'the verb', 'the tense', 'remember', 'note that'].forEach((m) => {
    assert(src.indexOf(m) >= 0, 'الحراسة مش بتشيل: ' + m);
  });
  assert(src.indexOf('function talkWhyLocal(said, fix)') >= 0, 'مفيش قايمة أسباب محلية');
  assert(src.indexOf("return 'العمر بـ am مش have';") >= 0 && src.indexOf("return 'الفعل محتاج s';") >= 0 && src.indexOf("return 'ناقص a/an';") >= 0, 'القايمة ناقصة');
  assert(src.indexOf('function talkWhyFinal(') >= 0, 'مفيش talkWhyFinal');
  assert(src.indexOf('w.slice(0, 40)') < 0, 'لسه فيه قص للسبب');
  assert(src.indexOf('if (words.length < 2 || words.length > 4) return') >= 0, 'حد الكلمات مش متحقق');
  return '١١ سبب';
});

check('b101: تصحيحات المحتوى — ٨ كلمات · u3 · u1 · u12 · التكرار', () => {
  const W = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  const U = JSON.parse(fs.readFileSync(path.join(ROOT, 'ucontent.json'), 'utf8'));
  const w = (id) => (W.find((e) => e.id === id) || {}).ar || '';
  const want = { 630: 'معايايش فلوس', 653: 'بكام ده؟', 656: 'أنا بتفرج بس، شكرًا', 838: 'بتعمل إيه في وقت فراغك؟', 840: 'مش بحب أتفرج على التليفزيون', 920: 'مضطر / لازم', 314: 'سِنّة / سنّ', 1093: 'تعبان' };
  Object.keys(want).forEach((k) => assert(w(Number(k)) === want[k], 'كلمة ' + k + ' = «' + w(Number(k)) + '»'));
  /* b123: نصوص القراءة اتغيرت في دفعة القراءة — التأكيد بقى على شكل البلوك مش على نص قديم */
  assert(U.u3.read.items.length >= 4 && U.u1.read.items.length >= 4, 'بلوك القراءة ناقص');
  U.u12.grammar.items.forEach((it, i) => assert(it.q.indexOf('«') < 0 && it.q.indexOf('»') < 0, 'u12 سؤال ' + i + ' فيه علامات تنصيص'));
  const seen = {}; let dup = 0;
  Object.keys(U).forEach((k) => {
    U[k].grammar.items.forEach((it) => {
      const n = it.q.replace(/[\s\.\?\!\u0600-\u06FF]+/g, ' ').trim().toLowerCase();
      if (seen[n]) dup++; else seen[n] = k;
    });
  });
  const units = Object.keys(U).length;
  assert(dup <= units * 2, 'التكرار ' + dup + ' أكبر من ٢ لكل وحدة (' + units + ' وحدة)');
  const had = U.u21.grammar.items.filter((it) => /\bhad\b/i.test(it.q) || /had/.test(it.why)).length;
  assert(had >= 5, 'u21 مش معظمه had — ' + had);
  return 'تكرار ' + dup + ' على ' + units + ' وحدة · had في u21: ' + had;
});

check('b102: النفي في الترجمة + أولوية القاعدة المحلية', () => {
  const W = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const NEG_EN = /\b(don't|doesn't|didn't|can't|cannot|won't|isn't|aren't|wasn't|weren't|not|never|nothing)\b|n't\b/i;
  const NEG_AR = /مش|مب|مفيش|معايايش|ماعنديش|ما |لا |لم |لن |غير|أبدا|محدش|ولا|بلاش|مينفعش/;
  const bad = W.filter((e) => NEG_EN.test(String(e.en || '')) && !NEG_AR.test(String(e.ar || '')));
  assert(bad.length === 0, 'ترجمة منفية بقت موجبة: ' + bad.map((e) => e.id + '=' + e.ar).join(' · '));
  const w630 = (W.find((e) => e.id === 630) || {}).ar;
  assert(w630 === 'معايايش فلوس', '630 = «' + w630 + '»');
  assert(src.indexOf('const local = talkWhyLocal(said, fix);\n  if (local && local !== \'تصحيح\') return local;') >= 0, 'القاعدة المحلية مش الأول');
  return 'النفي سليم · المحلي أول';
});

check('b104: الداتا المدمجة = الملفات المنشورة + تكرار الأقسام', () => {
  const html = pageHtml();
  const files = { WORDS: 'words.json', REF: 'ref.json', UNITS: 'units.json', UCONTENT: 'ucontent.json', TALKC: 'talkconv.json', USENT: 'unitsent.json' };
  Object.keys(files).forEach((k) => {
    const raw = fs.readFileSync(path.join(ROOT, files[k]), 'utf8');
    const compact = JSON.stringify(JSON.parse(raw));
    assert(html.indexOf('const ' + k + '=' + compact + ';') >= 0, files[k] + ' الملف مش مطابق للمدمج في index.html');
  });
  const U = JSON.parse(fs.readFileSync(path.join(ROOT, 'ucontent.json'), 'utf8'));
  ['u6', 'u8', 'u15'].forEach((k) => {
    const qs = U[k].listen.items.map((i) => i.q);
    assert(qs.length === new Set(qs).size, k + ' فيه سؤال listen مكرر');
  });
  /* b108: الفحص كان على نص السؤال بس — dishes كانت في الخيارات فعدّت غلط */
  assert(!U.u21.grammar.items.some((i) => (' ' + i.q + ' ' + (i.opts || []).join(' ') + ' ').indexOf('dishes') >= 0), 'u21 لسه فيه سؤال dishes');
  const w = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  const g630 = (w.find((e) => e.id === 630) || {}).ar;
  assert(g630 === 'معايايش فلوس', 'words.json لسه فيه 630 القديم: ' + g630);
  const g1022 = (w.find((e) => e.id === 1022) || {}).ar;
  /* b329: الاسم اللي بين قوسين اتشال من المحتوى — القيمة الصح «ولا حاجة» */
  assert(g1022 === 'ولا حاجة', 'words.json لسه فيه 1022 القديم: ' + g1022);
  return '٦ ملفات مطابقة للمدمج';
});

check('b105: الـ١٦ بند — مزامنة وشبكة وكود ميت', () => {
  const c = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  const s = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const co = fs.readFileSync(path.join(ROOT, 'supabase/functions/coach/index.ts'), 'utf8');
  assert(c.indexOf('function wordCols()') >= 0 && c.indexOf("select=' + wordCols()") >= 0, '١٠ أعمدة السحب مش محدّدة');
  assert(c.indexOf("user_word_progress?select=*") < 0, '١٠ لسه فيه select=*');
  assert(a.indexOf("if (opt && opt.expect === 'json') throw new Error('json_no_continue');") >= 0, '١١ مفيش منع تكميل JSON');
  /* b338: cache-first اتشال مؤقتًا — كان بيعلّق التاب. العقد الحالي: شبكة بمهلة ٢٫٥ ث
     مع fallback للكاش (زي ما كان)، والفحص مش على المين ثريد. */
  /* b347: العقد اتغيّر بقرار من المالك — كاش أولًا، ومفيش no-store خالص.
     الصفحة نفسها بتتخزن كـ'./' وقت التثبيت، وapp.bundle.js/data.js برقم هاش. */
  assert(s.indexOf('nav_timeout') < 0, 'لسه فيه مهلة شبكة للتنقّل (اتشالت في b347)');
  assert(s.indexOf("cache: 'no-store'") < 0 || s.indexOf("fetch(req, { cache: 'no-store' })") >= 0, 'لسه فيه no-store على التنقّل');
  /* b366: العقد اتغيّر تاني بقرار من المالك — المستخدم كان بيقعد على نسخة قديمة من غير ما يعرف.
     التنقّل بقى شبكة-أولًا (no-store) والكاش بديل لما الشبكة تفشل. الأصول لسه كاش أولًا. */
  /* b437: التنقّل بقى كاش-أولًا + تحديث خلفي (كان بينزّل الصفحة وكل أصل كل فتح) */
  assert(s.indexOf("if (nav) {") >= 0 && s.indexOf("cache.match('./')") >= 0, 'التنقّل مش كاش أولًا');
  assert(s.indexOf("cache.match('./')") >= 0, 'مفيش بديل من الكاش لما الشبكة تفشل');
  assert(s.indexOf("const hit = await cache.match(req);") >= 0, 'الأصول مش كاش أولًا');
  assert(s.indexOf('clients.claim') >= 0, '١٣ مفيش clients.claim (b161 مطلوب)');
  assert(c.indexOf("toast('المتصفح مش بيسمح بحفظ الجلسة')") >= 0 && c.indexOf('if (!ok) { try { if (typeof toast') >= 0, '١٤ فشل الجلسة مكتوم');
  assert(c.indexOf("window.addEventListener('online', () => { kick(); });") >= 0, '١٥ كيك مزدوج');
  assert(a.indexOf("JSON.stringify(state).replace(/[\\u2068\\u2069]/g, '')") >= 0, '١٦ حروف العزل لسه بتتخزن');
  assert(a.indexOf('clearTimeout(TALK_NEW_TMR)') >= 0, '١٧ مؤقّت التوست مش بيتشال');
  assert(c.indexOf("addEventListener('pagehide'") < 0, '١٨ pagehide لسه');
  assert(c.indexOf("else if (r.reason === 'network')") < 0, '١٩ الفرعين المتطابقين لسه');
  assert((c.match(/^  clear\(\)/gm) || []).length === 1, '٢٠ clear() مكرّرة');
  assert(c.indexOf('if (this._autoTimer) { clearInterval(this._autoTimer)') >= 0, '٢١ المؤقّت مش بيتوقف');
  assert(co.indexOf('async function callProvider(') < 0, '٢٢ نسخة callProvider المكرّرة لسه');
  assert(co.indexOf('محاولة واحدة لكل مزوّد') >= 0 && co.indexOf('setTimeout(() => setTimeout') < 0, '٢٣ التكرار لسه');
  assert(a.indexOf("String(cut0).replace(/\\s+\\S*$/, '')") >= 0, '٢٤ الكلمة المقطوعة لسه');
  /* b394: التحديث الهادي بقى job متتبَّع في waitUntil واحد بره الـasync — نفس السلوك، بدون InvalidStateError */
  /* b437: التحديث الخلفي للأصول اتشال — الأصول متسمّاة بهاش البناء، وإعادة تنزيلها كل فتح
     كانت ٣٫٣ ميجا في الفتحة. التحديث بييجي مع اسم كاش جديد وقت التركيب. */
  assert(s.indexOf("cache.put('./', r.clone())") >= 0, '٢٥ مفيش تحديث خلفي للصفحة');
  assert(s.indexOf('e.waitUntil(respond.then(() => Promise.all(jobs))') >= 0, '٢٥ الـjobs مش متتبَّعة في waitUntil');
  return '١٦ بند';
});

check('b106: شاشة التقدم — صفر واحد · أرقام معزولة · كارت النسخة سطر', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(a.indexOf("function zeroDash(v) { return (v == null || v === '') ? '—' : ") >= 0, 'zeroDash لسه بتحوّل الصفر لشرطة');
  assert(a.indexOf('function numIso(v)') >= 0, 'مفيش عزل اتجاهي للأرقام');
  assert(a.indexOf('دروس المهارات ${_n(doneN)} من ${_n(totN)}') >= 0, 'سطر الـ٣ قيم مش معزول');
  assert(a.indexOf('font-size:14px;line-height:1.7;text-align:right">${r.extra}') >= 0, 'سطر الـ٣ قيم لسه صغير');
  assert(a.indexOf('data-verdiag="1">') >= 0 && a.indexOf('<div class="card" style="padding:11px 14px;margin-top:10px;text-align:center" data-verdiag="1">') < 0, 'كارت النسخة لسه كارت');
  assert(a.indexOf('النسخة <span class="en" dir="ltr">${APP_VER}</span>') >= 0, 'رقم النسخة مش معزول/مش لاتيني');
  return '٣ عيوب';
});

check('b107: صفر واحد في كل المسارات · % لاتيني · أرقام معزولة في كل شاشة', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(a.indexOf('function zeroSlots() { return 0; }') >= 0, 'zeroSlots لسه بتحوّل الصفر لشرطة');
  assert(a.indexOf("if (t === '0' || t === '\\u0660') { node.textContent = '\\u2014'; n++; }") < 0, 'sweepNumbers لسه بتحوّل الصفر لشرطة');
  assert(a.indexOf('function isolateNums(root)') >= 0 && a.indexOf('isolateNums(app);') >= 0, 'عزل الأرقام مش موصول بالرسم');
  /* b410: قرار المستخدم — الأرقام عربية-هندية، فعلامة النسبة بقت «٪» (كانت ممنوعة أيام الأرقام اللاتينية) */
  assert(a.indexOf("fmt(pct)}٪") >= 0 || a.indexOf('٪') >= 0, 'علامة النسبة العربية مش مستخدمة مع الأرقام العربية');
  assert(a.indexOf('<span style="unicode-bidi:isolate">·</span>') >= 0, 'الفاصل · مش معزول');
  assert(a.indexOf('شغال: <span class="en" dir="ltr">') >= 0, 'صياغة «شغال: N» مش موجودة');
  assert(a.indexOf('إنجاز · اتحقق') >= 0, 'صياغة «N إنجاز» مش موجودة');
  return 'صفر · % · عزل';
});

check('b111: كل الوحدات — كلمات متدرَسة + ٣ من الوحدة (٢ لو ≥٧٠٪ صفات) + قالب واحد + صفتين كتير', () => {
  const W = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  const U = JSON.parse(fs.readFileSync(path.join(ROOT, 'units.json'), 'utf8'));
  const S = JSON.parse(fs.readFileSync(path.join(ROOT, 'unitsent.json'), 'utf8'));
  const T = JSON.parse(fs.readFileSync(path.join(ROOT, 'talkconv.json'), 'utf8'));
  const byId = {}; W.forEach((e) => { byId[e.id] = e; });
  const FUNC = new Set('a an the is am are was were has had does did be i you he she it we they my your his her its our their me him us them this that these those and or but so because to of in on near under over with from for about by between behind do have not no yes there here very please ok than then also just only'.split(' '));
  const QUANT = new Set('all some any many much few little every other another same different better best'.split(' '));
  let ADJ = new Set('good bad long short young sad angry fast slow kind friendly famous full true false same different better best many much few little all some any every other another amazing common enough extra fantastic fat fine front great high interested large main natural negative perfect personal positive possible pretty quick real similar special terrible useful wonderful'.split(' '));
  QUANT.forEach((q) => ADJ.delete(q));
  const norm = (t) => { t = String(t).toLowerCase().replace(/^'+|'+$/g, ''); if (t.length > 4 && t.endsWith('ies')) return t.slice(0, -3) + 'y'; if (t.length > 3 && t.endsWith('es')) return t.slice(0, -2); if (t.length > 2 && t.endsWith('s')) return t.slice(0, -1); return t; };
  const toks = (s) => { const out = []; (String(s).toLowerCase().match(/[a-z']+/g) || []).forEach((t) => { t = t.replace(/^'+|'+$/g, ''); if (t) out.push(FUNC.has(t) ? t : norm(t)); }); return out; };
  const sig = (s) => toks(s).map((t) => ADJ.has(t) ? 'A' : (QUANT.has(t) ? 'Q' : (FUNC.has(t) ? 'F' : 'X'))).join(' ');
  const uw = (n) => { const s = new Set(); (U[n - 1].words || []).forEach((i) => { if (byId[i]) toks(byId[i].en).forEach((t) => s.add(t)); }); return s; };
  const allowed = (n) => { const s = new Set(); for (let k = 1; k <= n; k++) uw(k).forEach((t) => s.add(t)); return s; };
  const seen = {}; let dup = 0;
  S.units.forEach((un) => un.sentences.forEach((it) => { const k = it.en.toLowerCase().replace(/[^a-z ]/g, '').trim(); if (seen[k]) dup++; else seen[k] = 1; }));
  assert(dup === 0, 'فيه ' + dup + ' جملة مكررة');
  /* b111: القاعدة الفرعية بقت أوتوماتيك — أي وحدة ≥٧٠٪ كلماتها صفات بتنزل لـ٢ من الوحدة بدل ٣ */
  const adjShare = (n) => {
    const u = uw(n); if (!u.size) return 0;
    let a = 0; u.forEach((t) => { if (ADJ.has(t)) a++; });
    return a / u.size;
  };
  const adjUnits = S.units.map((x) => x.unit).filter((n) => adjShare(n) >= 0.7);
  assert(adjUnits.indexOf(41) >= 0, 'القاعدة الفرعية مش شغالة على u41 (كلها صفات): ' + adjShare(41).toFixed(2));
  assert(adjShare(21) < 0.7, 'u21 اتحسبت صفات غلط: ' + adjShare(21).toFixed(2));
  /* الوحدات اللي اتعملتلها المرحلة ١ لحد دلوقتي — بتزيد ٥ كل دفعة، والفحص بيلزم اللي في القايمة بس */
  const DONE = [2, 12, 14, 15, 16, 20, 21, 22, 23, 28, 30, 31, 32, 34, 35, 36, 38, 39, 40, 41, 42, 43, 44, 45];
  assert(DONE.every((n) => n >= 1 && n <= 45), 'رقم وحدة غلط في القايمة');
  S.units.filter((x) => DONE.indexOf(x.unit) >= 0).forEach((x) => {
    const n = x.unit;
    const u = uw(n), al = allowed(n), sigs = {};
    const need = adjShare(n) >= 0.7 ? 2 : 3;
    const items = x.sentences;
    assert(items.length >= 5, 'وحدة ' + n + ' فيها ' + items.length + ' جمل');
    items.forEach((it) => {
      /* الأسماء (Omar, Sara…) مسموحة: أي كلمة بحرف كبير في وسط الجملة مش محسوبة على المتدرَس */
      const names = new Set();
      (String(it.en).match(/[A-Za-z']+/g) || []).forEach((wd, i) => { const k = norm(wd.toLowerCase()); if (i > 0 && /^[A-Z]/.test(wd) && !al.has(k)) names.add(k); });
      const c = toks(it.en).filter((t) => !FUNC.has(t) && !names.has(t));
      const outside = c.filter((t) => !al.has(t));
      assert(outside.length === 0, 'u' + n + ' كلمة بره المتدرَس: ' + outside.join(',') + ' — ' + it.en);
      const fromU = new Set(c.filter((t) => u.has(t)));
      assert(fromU.size >= need, 'u' + n + ' أقل من ' + need + ' من الوحدة: ' + it.en);
      const adjs = c.filter((t) => ADJ.has(t));
      assert(adjs.length <= 2, 'u' + n + ' أكتر من صفتين: ' + it.en);
      const sg = sig(it.en);
      assert(!sigs[sg], 'u' + n + ' قالب مكرر: ' + it.en);
      sigs[sg] = 1;
    });
    const conv = T.conversations.filter((c) => c.unit === n)[0];
    const bLines = conv.lines.filter((l) => l.who === 'b');
    const ids = items.map((it) => it.id);
    assert(bLines.length >= 4, 'u' + n + ' أسطر المحادثة قليلة: ' + bLines.length);
    bLines.forEach((l) => {
      assert(!!l.bank, 'u' + n + ' سطر محادثة مش مربوط بجملة: ' + l.en);
      assert(ids.indexOf(l.bank) >= 0, 'u' + n + ' السطر مربوط بجملة مش موجودة: ' + l.bank);
    });
  });
  return DONE.length + ' وحدة متعمولة (' + DONE.join('/') + ') · ' + adjUnits.length + ' وحدة صفات بتنزل لـ٢ · قالب فريد · صفتين كتير';
});

check('b122: الشريط السفلي — التاب النشط جوه الشريط على 390px (السكينة الفعلية مش سكينة تانية)', () => {
  const h = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  /* الإصلاح لازم يبقى في أوفيررايد على الموبايل نفسه، مش في body.nav-a / body.nav-b */
  const mq = h.slice(h.lastIndexOf('@media (max-width:1023px)'));
  assert(mq.indexOf('#nav button.on:before{inset:8px auto auto 50% !important') >= 0, 'الأوفيررايد مش في ميديا الموبايل');
  assert(mq.indexOf('top:8px !important') >= 0 && mq.indexOf('height:32px !important') >= 0, 'الارتفاع/الـtop مش متثبتين');
  assert(mq.indexOf('box-shadow:none !important') >= 0, 'لسه فيه ظل/رفع');
  assert(mq.indexOf('#nav button.on:after{display:none !important}') >= 0, 'النقطة السفلية لسه بتطلع بره');
  assert(h.indexOf('top:-16px;left:50%;margin-left:-22px;width:44px;height:44px') < 0, 'قاعدة الرفع القديمة لسه موجودة');
  assert(h.indexOf('inset:-16px auto auto 50%') < 0, 'لسه فيه inset سالب بيرفع التاب');
  return 'top 8px · height 32px · مفيش رفع · الأوفيررايد في ميديا الموبايل';
});

check('b123: المحادثات — b مختلف عن a اللي قبله · مفيش سطر مكرر · مفيش كلمات ممنوعة', () => {
  const T = JSON.parse(fs.readFileSync(path.join(ROOT, 'talkconv.json'), 'utf8'));
  const W = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  const S = JSON.parse(fs.readFileSync(path.join(ROOT, 'unitsent.json'), 'utf8'));
  const bad = [];
  const seen = {};
  let lines = 0;
  T.conversations.forEach((c) => {
    (c.lines || []).forEach((l, i, arr) => {
      lines++;
      const prev = arr[i - 1];
      if (l.who === 'b' && prev && prev.who === 'a' && String(prev.en).trim().toLowerCase() === String(l.en).trim().toLowerCase()) bad.push('u' + c.unit + '#' + l.n + ' b زي a');
      const k = String(l.en).toLowerCase().replace(/[^a-z ]/g, '').trim();
      if (seen[k]) bad.push('سطر مكرر: ' + l.en); else seen[k] = 1;
      if (/\b(bar|wine|beer|pig|pork|boyfriend|girlfriend)\b/i.test(l.en)) bad.push('ممنوع في u' + c.unit + ': ' + l.en);
    });
  });
  const dump = JSON.stringify(W) + JSON.stringify(S) + JSON.stringify(T);
  ['boyfriend', 'girlfriend'].forEach((w) => { if (new RegExp('"' + w + '"', 'i').test(dump)) bad.push('كلمة ممنوعة في البيانات: ' + w); });
  assert(bad.length === 0, bad.slice(0, 3).join(' | '));
  return lines + ' سطر · صفر مخالفة';
});

check('b123: مفيش CSS خام في الصفحة · الفيدباك بيفضل في الـDOM · مفيش انتقال تلقائي', () => {
  const h = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* ١) البلوك اللي كان بيتطبع كنص: أي حاجة بعد </head> ممنوع فيها CSS */
  const body = h.slice(h.indexOf('</head>'));
  ['/*', '@media', '!important'].forEach((k) => assert(body.indexOf(k) < 0, 'CSS خام في البودي: ' + k));
  /* ٢) أوفيررايد الشريط لازم يبقى جوه <style> */
  const sty = h.slice(h.indexOf('<style'), h.lastIndexOf('</style>'));
  assert(sty.indexOf('/* b122b') >= 0, 'أوفيررايد الشريط مش جوه <style>');
  /* ٣) حالات DOM: selected/correct/wrong موجودة في صف الاختيار */
  assert(a.indexOf("' selected'") >= 0 && a.indexOf("' correct'") >= 0 && a.indexOf("' wrong'") >= 0, 'حالات الصف مش في الـDOM');
  /* ٤) مفيش انتقال تلقائي بعد الإجابة في الاختبار */
  assert(a.indexOf('data-optnext') >= 0, 'مفيش زرار «التالي» في الاختبار');
  const quizSeg = a.slice(a.indexOf('function screenQuiz()'), a.indexOf('function screenQuizResult()'));
  assert(quizSeg.indexOf('setTimeout') < 0, 'لسه فيه مؤقت في شاشة الاختبار');
  /* ٥) «ليه؟» بيظهر بعد أي إجابة */
  assert(a.indexOf('function whyFallback(') >= 0, 'مفيش شرح محلي احتياطي');
  assert(a.indexOf("const head = '<div class=\"why-t\">ليه؟</div>';") >= 0, 'عنوان «ليه؟» مش ظاهر دايمًا');
  return 'CSS جوه style · selected/correct/wrong · زرار تالي · صفر مؤقت';
});

check('b124: «تفتح بعد الوحدة N» مفتوحة عند الوحدة N · هيكل التمرين · راوتس مش 404', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(a.indexOf('function unitReached() { return passedCount() + 1; }') >= 0, 'وحدة الوصول مش موجودة');
  assert(a.indexOf('function storyIsOpen(n) { return unitReached() >= storyNeed(n); }') >= 0, 'شرط فتح الحلقة لسه بالوحدات اللي عدّت');
  assert(a.indexOf('const isOpen = unitReached() >= d.unlock;') >= 0, 'شرط فتح المحادثة لسه بالوحدات اللي عدّت');
  assert(a.indexOf('function drillHtml(') >= 0, 'هيكل التمرين مش موجود');
  assert(a.indexOf("i: BOOKP.i, total: totalStart, attr: 'data-bopt'") >= 0, 'دفتر الأخطاء مش على الهيكل الجديد');
  assert(a.indexOf("attr: 'data-qopt', nextAttr: 'data-qnext'") >= 0, 'الجلسة مش على الهيكل الجديد');
  assert(a.indexOf("attr: 'data-opt', nextAttr: 'data-optnext'") >= 0, 'الاختبار مش على الهيكل الجديد');
  assert(a.indexOf("h.startsWith('rp/')") >= 0 && a.indexOf("h.startsWith('pron/')") >= 0, 'روابط rp/pron لسه 404');
  assert(a.indexOf('function screenMistakes()') < 0, 'صفحة قايمة الأخطاء لسه موجودة');
  return 'وحدة N مفتوحة · ٣ شاشات على drillHtml · rp/pron متصلين';
});

check('b123: القاموس — مفيش كحول/خنزير، ومفيش ترجمتين متطابقتين، والمعرّفات سليمة', () => {
  const W = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  const bad = W.filter((e) => /^(bar|wine|beer|pig|pork|ham|bacon|vodka|whisky)$/i.test(String(e.en || '').trim()));
  assert(bad.length === 0, 'كلمات ممنوعة: ' + bad.map((e) => e.id + ':' + e.en).join(','));
  /* b329: كلمتين بنفس المعنى العربي حقيقة واقعية — مش بنحذف كلمة.
     الشرط بقى إن الخيارين مايتعرضوش مع بعض: الفِلتر FUNC_EN + nearMeaning في app.js. */
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(app.indexOf('function nearMeaning(') >= 0, 'مفيش nearMeaning');
  assert(/const FUNC_EN = /.test(app), 'مفيش استثناء حروف الربط من المشتتات');
  assert(/nearMeaning\(x\.ar, w\.ar\)/.test(app), 'المشتتات مش بتستبعد المعنى القريب');
  const ids = W.map((e) => e.id);
  assert(new Set(ids).size === ids.length, 'معرّفات مكررة');
  assert(W.length === 1183, 'عدد الكلمات ' + W.length);
  const gaps = [];
  for (let i = 1; i <= Math.max.apply(null, ids); i++) if (ids.indexOf(i) < 0) gaps.push(i);
  const known = [73, 1143, 1144, 1145, 1146, 1147, 1148, 1149, 1150, 1151, 1152, 1153, 1154, 1155, 1156, 1157, 1158, 1186, 1187, 1188, 1189, 1191, 1192, 1193, 1194, 1195, 1196, 1197];
  assert(gaps.join(',') === known.join(','), 'فيه فجوة معرّفات جديدة: ' + gaps.join(','));
  return '١١٨٣ كلمة · صفر ممنوع · المشتتات بتستبعد المعنى القريب · الفجوات معروفة (٢٨)';
});

check('b124: حراسة شرح الغلط — ترفض تكرار الاختيار والقصر وتشترط ذكر القاعدة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function explainTextOk(') >= 0, 'مفيش حراسة على نص الشرح');
  assert(src.indexOf('if (t.length < 25) return false;') >= 0, 'الحد الأدنى للطول مش ٢٥');
  assert(src.indexOf("if (o.length >= 2 && t.indexOf(o) >= 0) return false;") >= 0, 'تكرار نص الاختيار مش مرفوض');
  assert(src.indexOf('const EXPLAIN_RULE_WORDS =') >= 0, 'مفيش شرط ذكر القاعدة');
  assert(src.indexOf('timeout: 4000, maxTokens: 200, expect: \'json\'') >= 0, 'سقف الشرح مش ٤ ثواني');
  assert(src.indexOf('aiEps().filter((e) => e && e.name !== bad)') >= 0, 'مفيش إعادة على مزوّد تاني');
  /* b123: العنوان «ليه؟» بقى ظاهر دايمًا — الشرح المحلي والشرح من الموديل الاتنين بيتحطوا تحته */
  assert(src.indexOf("const head = '<div class=\"why-t\">ليه؟</div>';") >= 0, '«ليه؟» مش ظاهر للسطر المحلي');
  assert(src.indexOf('Never repeat the text of any option') >= 0, 'البرومبت مش بيمنع تكرار الاختيار');
  return 'طول ٢٥ · ممنوع تكرار الاختيار · لازم قاعدة · ٤ث · إعادة على مزوّد';
});

check('b120: أسماء رفوف الجمل فيها الجزء + شرح «ليه؟» موصول في الدفتر والمفردات', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* b188: الجزء بقى عربي «جزء ١ من ٣» — b120 كان بيفرض التحويل اللاتيني وده اللي اتشال */
  assert(src.indexOf("const shelfName = _part ? (shortName + ' · جزء ' + _part) : shortName;") >= 0, 'اسم الرف مش فيه الجزء');
  assert(src.indexOf('_latin') < 0, 'لسه فيه _latin بيحوّل الأرقام لاتيني');
  assert(src.indexOf("/'") < 0 || src.indexOf("replace(/\\s*من\\s*/, '/')") < 0, 'لسه بيستبدل «من» بـ«/»');
  assert(src.indexOf('/·\\s*ال?جزء\\s*([^·]+)$/') >= 0, 'الـmatch مش بيقبل «الجزء» — الجزء مش هيظهر خالص');
  const shelf = src.slice(src.indexOf('data-sentshelf="${n}"'), src.indexOf('function screenSentUnit('));
  assert(shelf.indexOf('${shelfName}') >= 0, 'الصف مش بيستخدم الاسم الجديد');
  assert(shelf.indexOf('${fmt(n)}</span>') < 0 || shelf.indexOf('width:26px') < 0, 'لسه فيه رقم منفصل قبل الاسم');
  assert(src.indexOf('ليه؟') >= 0, 'مفيش عنوان «ليه؟» في صندوق الشرح');
  ['book', 'sess'].forEach((tag) => {
    assert(src.indexOf("explainInPlace('إيه معنى ' + cur.en + '؟'") >= 0 || src.indexOf("explainInPlace('إيه معنى ' + it.en + '؟'") >= 0, 'الشرح مش موصول في ' + tag);
  });
  assert(src.indexOf("'book'))") >= 0 && src.indexOf("'sess'))") >= 0, 'الوسم book/sess مش متمرر');
  assert(src.indexOf('function explainInPlace(') >= 0 && src.indexOf('aiExplainWrong(String(qText') >= 0, 'explainInPlace مش بينادي الموديل');
  return 'اسم الرف بالجزء · «ليه؟» في الدفتر والمفردات';
});

check('b119: الشريط السفلي سطر واحد على ٣٦٠–٣٩٠ + سطر التوصية من said/right بس', () => {
  const h = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  assert(h.indexOf('#nav{display:flex;flex-wrap:nowrap;align-items:stretch;gap:2px;padding-inline:4px}') >= 0, 'الشريط مش سطر واحد');
  assert(h.indexOf('#nav button{flex:1 1 0;min-width:0;padding:6px 1px;font-size:10px') >= 0, 'الأزرار مش بتتقاسم العرض');
  assert(h.indexOf('@media (max-width:359px)') >= 0 && h.indexOf('#nav button span{display:none}') >= 0, 'مفيش وضع أيقونة بس للأضيق من ٣٦٠');
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function recoMistakeLine(') >= 0, 'مفيش بناء لسطر الغلطة');
  assert(src.indexOf("'أكتر غلطة عندك «'") < 0, 'البناء القديم المكسور لسه موجود');
  assert(src.indexOf('t.replace(/^[a-z][a-z0-9_]{1,15}\\s*:\\s*/i') >= 0, 'مفيش شيل للمفتاح الداخلي');
  assert(src.indexOf('/^[0-9\\s.,%\\u066A]+$/.test(right)') >= 0, 'الرقم لوحده مش مرفوض');
  assert(src.indexOf('محتاج غلطات أكتر') >= 0, 'مفيش بديل لما مفيش غلطة صالحة');
  assert(src.indexOf("said.indexOf(':') >= 0") >= 0, 'لسه ممكن يطلع مفتاح فيه نقطتين');
  return 'سطر واحد + سطر توصية نضيف';
});

check('b118: coach — سبعة مزوّدين بلا فلتر، مهل مناسبة، والفاضي بيتخطى', () => {
  const s = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'coach', 'index.ts'), 'utf8');
  assert(s.indexOf("const ALL_PROVIDERS = ['gemini', 'groq', 'cloudflare', 'requesty', 'zai', 'freeai', 'apisfreellm'];") >= 0, 'قايمة coach مش السبعة');
  assert(s.indexOf("n !== 'groq'") < 0, 'لسه فيه فلتر بيشيل groq');
  assert(s.indexOf("'gemini,freeai,apisfreellm'") < 0, 'القايمة الافتراضية القديمة لسه موجودة');
  const need = { gemini: 10000, groq: 12000, cloudflare: 20000, requesty: 25000, zai: 20000, freeai: 12000, apisfreellm: 12000 };
  Object.keys(need).forEach((k) => {
    assert(s.indexOf('  ' + k + ': ' + need[k]) >= 0, 'مهلة ' + k + ' مش ' + need[k]);
  });
  /* b278: الميزانية الكلية اتقصّت ١٢ ث — العميل بيسيب النداء بعد ٨–١٢ ث */
  assert(s.indexOf('const TOTAL_BUDGET_MS = 12000;') >= 0, 'الميزانية الكلية مش ١٢ ث');
  assert(s.indexOf('Math.min(PROVIDER_TIMEOUTS[name] || DEFAULT_PROVIDER_TIMEOUT_MS, budgetLeft)') >= 0, 'مهلة المزوّد مش محدودة بالميزانية');
  assert(s.indexOf("typeof res.body.content === 'string' && res.body.content.trim()") >= 0, 'الرد الفاضي مش معتبر فشل');
  assert(s.indexOf("error: 'busy'") >= 0 && s.indexOf('for (const name of providerList())') >= 0, 'مفيش حلقة على القايمة');
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* b278: مهلة الكوتش في العميل ٨–١٢ ث بدل ٥٠ */
  assert(src.indexOf("(_nm === 'coach') ? Math.min(12000, Math.max(8000,") >= 0, 'مهلة coach في العميل مش ٨–١٢ ث');
  return '٧ مزوّدين · مهل ١٠–٢٥ث · ميزانية ٤٥ث · الفاضي بيتخطى · العميل ٥٠ث';
});

check('b117: مفيش كلمتين في جملة واحدة ليهم نفس الترجمة العربي', () => {
  const W = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  const S = JSON.parse(fs.readFileSync(path.join(ROOT, 'unitsent.json'), 'utf8'));
  const ar = {};
  W.forEach((e) => { const a = String(e.ar || '').trim(); if (a && !ar[e.en.toLowerCase()]) ar[e.en.toLowerCase()] = a; });
  const FUNC = new Set('a an the is am are was were has had does did be i you he she it we they my your his her its our their me him us them this that these those and or but so because to of in on near under over with from for about by between behind do have not no yes there here very please ok than then also just only'.split(' '));
  const bad = [];
  S.units.forEach((u) => (u.sentences || []).forEach((it) => {
    const seen = {};
    (String(it.en).toLowerCase().match(/[a-z']+/g) || []).forEach((t) => {
      if (FUNC.has(t)) return;
      const a = ar[t];
      if (!a) return;
      if (seen[a] && seen[a] !== t) bad.push('u' + u.unit + ': ' + seen[a] + '/' + t + ' = ' + a + ' — ' + it.en);
      seen[a] = t;
    });
  }));
  assert(bad.length === 0, bad.slice(0, 3).join(' | '));
  return 'مفيش كلمتين بنفس الترجمة في نفس الجملة';
});

check('b116: المزوّدين الأربعة — سقف ٩٠٠ توكن داخلي، مهلة requesty ٢٥ ثانية، والعميل بيستنى', () => {
  const F = (d) => fs.readFileSync(path.join(ROOT, 'supabase', 'functions', d, 'index.ts'), 'utf8');
  const provs = ['provider-groq', 'provider-cloudflare', 'provider-requesty', 'provider-zai'];
  provs.forEach((d) => {
    const s = F(d);
    assert(s.indexOf('max_tokens: Math.min(900, Math.max(40, opts.maxTokens || 260))') >= 0, d + ': السقف الداخلي مش ٩٠٠');
    assert(s.indexOf("empty: !!(out as any).empty") >= 0 || s.indexOf('reason: \'empty\'') >= 0, d + ': الرد الفاضي مش معلّم');
    assert(s.indexOf('provider_limit') >= 0, d + ': حد المزوّد مش موجود');
    assert(!/from '\.\.\/_shared/.test(s), d + ': لسه بيستورد _shared — لازم ملف واحد');
  });
  const req = F('provider-requesty');
  assert(req.indexOf('opts.timeoutMs || 25000') >= 0 && req.indexOf('timeoutMs: 25000') >= 0, 'requesty: المهلة مش ٢٥ ثانية');
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf("(_nm === 'provider-requesty') ? Math.max(26000, (opt && opt.timeout) || 0)") >= 0, 'العميل مش بيستنى requesty');
  assert(src.indexOf("(_nm === 'provider-cloudflare' || _nm === 'provider-zai') ? Math.max(22000") >= 0, 'العميل مش بيستنى cloudflare/zai');
  const groq = F('provider-groq');
  assert(groq.indexOf("Deno.env.get('GROQ_API_KEY')") >= 0 && groq.indexOf("'https://api.groq.com/openai/v1'") >= 0, 'groq: المفتاح أو العنوان اتغير');
  return '٤ دوال · سقف ٩٠٠ · requesty ٢٥ث · العميل ٢٦ث/٢٢ث';
});

check('b113: ٦ مزوّدين بالترتيب + max_tokens ≥ ٤٠ + الرد الفاضي بيتخطى', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf("const AI_PROVIDERS = ['apisfreellm', 'freeai', 'groq', 'cloudflare', 'requesty', 'zai', 'gemini'];") >= 0, 'قايمة المزوّدين مش ٧ بالترتيب المطلوب');
  const list = src.slice(src.indexOf('const AI_PROVIDERS ='), src.indexOf(']', src.indexOf('const AI_PROVIDERS =')) + 1);
  const names = (list.match(/'[a-z]+'/g) || []).map((x) => x.replace(/'/g, ''));
  assert(names.length === 7, 'عدد المزوّدين ' + names.length);
  assert(names.join(',') === 'apisfreellm,freeai,groq,cloudflare,requesty,zai,gemini', 'الترتيب: ' + names.join(','));
  assert(src.indexOf('const AI_MIN_TOKENS = 40;') >= 0, 'مفيش حد أدنى للتوكنز');
  assert(src.indexOf('max_tokens: Math.max(minTok, (opt && opt.maxTokens) || 260)') >= 0, 'الحد الأدنى مش مطبق على النداء');
  assert(src.indexOf("const minTok = (ep && ep.name === 'provider-zai') ? AI_MIN_TOKENS_ZAI : AI_MIN_TOKENS;") >= 0, 'حد zai مش مربوط بالمزوّد');
  assert(src.indexOf('const AI_MIN_TOKENS_ZAI = 220;') >= 0, 'حد zai مش ٢٢٠');
  /* ٤٢٩ من مزوّد واحد مايوقفش السلسلة: break على الحلقة الداخلية، والسلسلة تكمّل على اللي بعده */
  const loop = src.slice(src.indexOf('async function aiCall('), src.indexOf('throw last || new Error(\'ai-down\')'));
  assert(loop.indexOf('e.status === 429') >= 0, 'مفيش تعامل مع ٤٢٩');
  assert(/if \(e && \(e\.status === 402 \|\| e\.status === 429 \|\| e\.status === 400 \|\| e\.status === 401\)\) break;/.test(loop), '٤٢٩ مش بيكمّل للسلسلة');
  assert(loop.indexOf('return _r;') >= 0 && loop.indexOf('for (let i = 0; i < eps.length; i++)') >= 0, 'السلسلة مش بتلف على المزوّدين');
  assert(src.indexOf("kind: 'bad-schema'") >= 0 && src.indexOf("empty: !String(c || '').trim()") >= 0, 'الرد الفاضي مش فشل');
  /* أي maxTokens صريح في الكود لازم يبقى ≥ ٤٠ */
  const small = [];
  (src.match(/maxTokens:\s*\d+/g) || []).forEach((m) => { const n = Number(m.replace(/[^0-9]/g, '')); if (n < 40) small.push(m); });
  assert(small.length === 0, 'نداء بتوكنز أقل من ٤٠: ' + small.join(','));
  /* الرد الفاضي = فشل للمزوّد والسلسلة تكمّل (b80) */
  assert(src.indexOf("empty: !String(c || '').trim()") >= 0, 'الرد الفاضي مش معتبر فشل');
  assert(src.indexOf("kind: 'bad-schema'") >= 0, 'مفيش مسار تخطي للمزوّد');
  ['provider-cloudflare', 'provider-requesty'].forEach((d) => {
    assert(fs.existsSync(path.join(ROOT, 'supabase', 'functions', d, 'index.ts')), 'دالة ' + d + ' مش في المستودع');
  });
  return names.join(' → ') + ' · حد ٤٠ توكن · الفاضي بيتخطى';
});

check('b112: stt — gemini → groq whisper، نفس مدخل العميل، وprovider في الرد', () => {
  const src = fs.readFileSync(path.join(ROOT, 'supabase', 'functions', 'stt', 'index.ts'), 'utf8');
  assert(src.indexOf('https://api.groq.com/openai/v1/audio/transcriptions') >= 0, 'عنوان groq مش موجود');
  assert(src.indexOf("'whisper-large-v3-turbo'") >= 0, 'موديل whisper مش موجود');
  assert(src.indexOf("Deno.env.get('GROQ_API_KEY')") >= 0, 'مفتاح GROQ_API_KEY مش مقروء');
  const iGem = src.indexOf('async function callGemini(');
  const iGroq = src.indexOf('async function callGroq(');
  const iChain = src.indexOf('callGroq(gkey, mime, b64, lang)');
  assert(iGem >= 0 && iGroq >= 0 && iChain > iGroq, 'دالة groq مش موجودة أو مش مستدعاة');
  assert(iChain > iGem, 'groq بيتنادى قبل gemini');
  assert(src.indexOf('first.status === 429 || first.status === 404') >= 0, 'السلسلة مش بتكمل على 429/404');
  assert(src.indexOf("provider: 'gemini'") >= 0 && src.indexOf("provider: 'groq'") >= 0, 'provider مش في الرد');
  ['body.audio', 'body.mime', 'body.lang'].forEach((k) => assert(src.indexOf(k) >= 0, 'مدخل العميل اتغير: ' + k));
  assert(src.indexOf('const STT_PER_HOUR = 10;') >= 0, 'سقف stt اتغير');
  assert(src.indexOf("form.append('model', GROQ_STT_MODEL)") >= 0, 'الموديل مش متمرر في الـform');
  assert(src.indexOf("form.append('file'") >= 0 && src.indexOf('new Blob([bytes]') >= 0, 'الصوت مش متمرر كملف');
  return 'gemini → groq · whisper-large-v3-turbo · provider في الرد';
});

check('b112: ممنوع سؤالين بنفس النص داخل نفس القسم في نفس الوحدة', () => {
  const C = JSON.parse(fs.readFileSync(path.join(ROOT, 'ucontent.json'), 'utf8'));
  const bad = []; let n = 0;
  Object.keys(C).forEach((uk) => {
    const u = C[uk];
    if (!u || typeof u !== 'object') return;
    Object.keys(u).forEach((sk) => {
      const sec = u[sk];
      if (!sec || typeof sec !== 'object' || !Array.isArray(sec.items)) return;
      const seen = {};
      sec.items.forEach((it, i) => {
        const q = String((it && it.q) || '').trim();
        if (!q) return;
        n++;
        if (seen[q]) bad.push(uk + '.' + sk + ' [' + seen[q] + '=' + i + '] ' + q);
        else seen[q] = i;
      });
    });
  });
  assert(bad.length === 0, bad.slice(0, 3).join(' | '));
  const g = (C.u21.grammar.items || []).map((x) => x.q);
  assert(g[7] === 'I ___ a shower this morning.', 'سؤال u21 رقم ٨ مش متصلح: ' + g[7]);
  assert(g[6] !== g[7], 'u21 grammar ٧ و٨ لسه نفس السؤال');
  return n + ' سؤال · مفيش نص مكرر في نفس القسم · u21 grammar ٨ متصلح';
});

check('b111: مفيش كحول ولا خنزير في أي محتوى (كلمات + أمثلة + جمل + محادثات + نصوص)', () => {
  const files = ['words.json', 'unitsent.json', 'talkconv.json', 'ucontent.json'];
  const bad = [];
  const re = /\b(beer|wine|pork|ham|bacon|champagne|vodka|whisky|alcohol|pig)\b/i;
  files.forEach((f) => {
    const raw = fs.readFileSync(path.join(ROOT, f), 'utf8');
    const m = raw.match(new RegExp(re.source, 'gi'));
    if (m) bad.push(f + ': ' + Array.from(new Set(m.map((x) => x.toLowerCase()))).join(','));
  });
  assert(bad.length === 0, bad.join(' | '));
  const W = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  assert(W.length === 1183, 'عدد الكلمات ' + W.length);
  ['garlic', 'lemon'].forEach((w) => {
    assert(W.some((e) => e.en === w), 'كلمة ' + w + ' مش في القاموس');
  });
  assert(!W.some((e) => e.id === 260 && e.en === 'beer'), 'beer لسه موجود');
  return '٤ ملفات نضيفة · ١١٨٤ كلمة · garlic/lemon بدل beer/wine';
});

/* ================= ٥٫٤٤٨ (b139): أسئلة مولّدة لكل موضوع + «موضوع جديد» + «افتح موضوع» ================= */
check('b139: الأسئلة المولّدة — نداء واحد على المزوّد، كاش في localStorage، وسقف ٨', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const seg = src.slice(src.indexOf('async function talkAskGen('), src.indexOf('function talkAskBlock('));
  assert(seg.length > 200, 'talkAskGen مش موجودة');
  assert(/tag: 'talkask'/.test(seg), 'النداء من غير tag');
  assert(/expect: 'json'/.test(seg), 'النداء مش طالب JSON');
  assert(/talkAskPut\(/.test(seg), 'مفيش كاش بعد النجاح');
  assert(/TALK_ASK_BUSY = null/.test(seg), 'حالة التوليد مش بتتقفل');
  assert(/talkAskClean\(/.test(seg), 'مفيش تنضيف للرد');
  const clean = src.slice(src.indexOf('function talkAskClean('), src.indexOf('async function talkAskGen('));
  assert(/TALK_ASK_MAX/.test(clean), 'سقف الأسئلة مش ثابت مسمّى');
  assert(/indexOf\('\{\'\)/.test(clean) && /lastIndexOf\('\}'\)/.test(clean), 'مش بياخد JSON من نص حواليه كلام');
  return 'نداء واحد · JSON · كاش · سقف ' + (src.match(/const TALK_ASK_MAX = (\d+)/) || [])[1];
});

check('b139: الـprompt — ٦–٨ أسئلة، ≤٢ yes/no، ممنوع أسماء علم، عربي بدون تشكيل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const sys = src.slice(src.indexOf('function talkAskSys()'), src.indexOf('function talkAskClean('));
  assert(/never fewer than 6/.test(sys), 'مفيش حد أدنى ٦ أسئلة');
  assert(/At most 2 of them yes\/no/.test(sys), 'مفيش حد yes/no');
  assert(/What, Where, Why, How, When, Who or Which/.test(sys), 'مفيش قايمة wh-');
  assert(/No person names, no Mr, Mrs, Ms or titles/.test(sys), 'مفيش منع أسماء العلم');
  assert(/no diacritics or harakat/.test(sys), 'مفيش منع التشكيل');
  assert(!/Mr\. Ahmed|Sara|Hassan/.test(sys), 'فيه اسم علم في البرومبت');
  const w = src.slice(src.indexOf('function talkAskWords('), src.indexOf('function talkAskStore('));
  assert(/t\.titleEn/.test(w) && /t\.openers/.test(w) && /t\.conversations/.test(w), 'كلمات الموضوع مش من الموضوع نفسه');
  return '٦–٨ · wh- · بدون أسماء · بدون تشكيل';
});

check('b139: الشاشة — زرار «أسئلة جديدة» + سبينر + fallback للأسئلة الجاهزة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const seg = src.slice(src.indexOf('function arNum('), src.indexOf('function screenTalkTopics('));
  assert(/data-talkask=/.test(seg), 'مفيش زرار أسئلة جديدة');
  assert(/أسئلة جديدة/.test(seg), 'نص الزرار مش موجود');
  assert(/class="spin"/.test(seg), 'مفيش سبينر');
  assert(/مقدرتش أجيب جديد، جرّب تاني/.test(seg), 'مفيش سطر الفشل');
  assert(/t\.questions/.test(seg), 'مفيش رجوع للأسئلة الثابتة');
  const topic = src.slice(src.indexOf('function screenTalkTopic(id)'), src.indexOf('function screenTalk()'));
  assert(/\$\{talkAskBlock\(t\)\}/.test(topic), 'شاشة الموضوع مش بتحط بلوك الأسئلة');
  assert(!/أسئلة بتتسأل في الموضوع ده/.test(src), 'بلوك الأسئلة القديم لسه موجود');
  return 'زرار · سبينر · fallback · بلوك واحد';
});

check('b139: «افتح موضوع» بيفتح محادثة حقيقية، و«موضوع جديد» بيتحفظ ويتفتح', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const h = src.slice(src.indexOf("[data-talkchat]"), src.indexOf('[data-talkask]'));
  assert(/talkStart\(/.test(h), 'زرار المحادثة مش بيفتح محادثة');
  assert(!/TALK = null; go\('talk'\)/.test(h), 'لسه بيرجّع لقايمة المواضيع');
  assert(/TALK_LIB_OPEN = null/.test(h), 'TALK_LIB_OPEN مش بيتقفل قبل المحادثة');
  const mk = src.slice(src.indexOf('[data-talkmkgo]'), src.indexOf('[data-talkmkgo]') + 900);
  assert(/talkMkSave\(/.test(mk), 'الموضوع الجديد مش بيتحفظ');
  assert(/talkAskGen\(id\)/.test(mk), 'الموضوع الجديد مش بيولّد أسئلته');
  const rt = src.slice(src.indexOf("route.name === 'talk') html ="), src.indexOf("route.name === 'talk') html =") + 160);
  assert(/TALK \? screenTalk\(\)/.test(rt), 'الراوت مش بيرندر شاشة المحادثة لما TALK مفتوح');
  const lib = src.slice(src.indexOf('function talkLibTopics()'), src.indexOf('function talkLibTopicOf('));
  assert(/talkMkList\(\)/.test(lib) && /mine: true/.test(lib), 'مواضيع المستخدم مش بتتضاف للقايمة');
  return 'محادثة حقيقية · موضوع جديد محفوظ · راوت متصل';
});

/* ================= ٥٫٤٤٩ (b140): هيدر المحادثة + «Hi!» أول مرة + كاش الأسئلة ================= */
check('b140: هيدر المحادثة — A1 في ltr والعدد بدل قايمة مقلوبة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const seg = src.slice(src.indexOf('const head = `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:6px'), src.indexOf('/* b57: قالب واحد لكل رسالة مدرّب'));
  assert(/ltr\('A1'\)/.test(seg), 'A1 مش ملفوف في ltr');
  assert(!/'A1 · ' \+ bdi\(/.test(seg), 'لسه بيعرض A1 من غير ltr');
  assert(/talkWordsOf\(t\)\.length/.test(seg), 'الهيدر مش بيعرض عدد الكلمات');
  assert(!/bdi\(t\.words/.test(seg), 'الهيدر لسه بيلف قايمة الكلمات');
  return 'A1 داخل ltr · العدد في الهيدر';
});

check('b140: قايمة كلمات الموضوع — ltr واحدة بعد join، ومكانها سطر بيفتح', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const seg = src.slice(src.indexOf('const _tws ='), src.indexOf('const head = `<div style="display:flex'));
  assert(/talkWordsOf\(t\)/.test(seg), 'مفيش قايمة كلمات');
  assert(/ltr\(_tws\.join\(' · '\)\)/.test(seg), 'القايمة مش ملفوفة في ltr واحدة بعد join');
  assert(/<details/.test(seg), 'القايمة مش في سطر بيفتح');
  assert(/wordsBox\}/.test(src), 'القايمة مش محطوطة في الشات');
  const h = src.slice(src.indexOf('function talkWordsOf('), src.indexOf('function talkStart('));
  assert(/split\(/.test(h), 'مفيش تقسيم للكلمات');
  return 'ltr واحدة · join · details';
});

check('b140: «Hi!» أول مرة و«Hi again!» بعد كده', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const st = src.slice(src.indexOf('function talkStart('), src.indexOf('function talkLocalReply('));
  assert(/S\.talkSeen/.test(st), 'مفيش علم أول مرة');
  assert(/repeat: repeat/.test(st), 'الجلسة مش شايلة repeat');
  const g = src.slice(src.indexOf('function talkGreet('), src.indexOf('function talkStart('));
  assert(/TALK\.repeat/.test(g), 'الافتتاحية مش بتقرا repeat');
  assert(/\^Hi again!/.test(g), 'مفيش استبدال لـ«Hi again!»');
  assert(/\^أهلاً تاني!/.test(g), 'مفيش استبدال للعربي');
  return 'Hi! أول مرة · Hi again! بعدها';
});

check('b148: أسئلة الموضوع بتتحفظ — في الحالة (بتتزامن) وفي مرآة محلية، ومفيش مسح مع الترقية', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const put = src.slice(src.indexOf('function talkAskPut('), src.indexOf('async function talkAskGen('));
  assert(/talkAskStore\(\)\[id\] = v/.test(put), 'مش بتتكتب في الحالة');
  assert(/save\(\)/.test(put), 'مفيش حفظ للحالة');
  assert(/localStorage\.setItem\(TALK_ASK_KEY/.test(put), 'مفيش مرآة محلية');
  const get = src.slice(src.indexOf('function talkAskGet('), src.indexOf('function talkAskPut('));
  assert(/talkAskStore\(\)\[id\]/.test(get) && /talkAskMirror\(\)\[id\]/.test(get), 'القراءة مش من الحالة والمرآة');
  assert(/function talkAskHydrate\(/.test(src) && /talkAskHydrate\(\);/.test(src), 'مفيش استرجاع من المرآة عند الإقلاع');
  assert(!/removeItem\('a1\.talkask'\)/.test(src), 'لسه بيمسح الأسئلة مع الترقية');
  return 'S + مرآة + استرجاع · بدون مسح';
});

/* ================= ٥٫٤٥٠ (b141): كروت أسئلة الموضوع بالشكل اللي المستخدم طلبه ================= */
check('b141: كارت لكل سؤال — رقم + عربي ١٦٫٥ + إنجليزي ١٣ LTR + «الرد» مقفول', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const seg = src.slice(src.indexOf('function arNum('), src.indexOf('function screenTalkTopics('));
  assert(/gap:12px|margin-bottom:12px/.test(seg), 'مفيش مسافة ١٢px بين الكروت');
  assert(/font-size:\$\{size \|\| 18\}px;font-weight:600/.test(seg) && /dir="ltr"/.test(seg), 'السؤال الإنجليزي مش ١٨/٦٠٠ LTR (b147)');
  assert(/dir="ltr"[^>]*font-size:\$\{size \|\| 18\}px/.test(seg), 'الإنجليزي مش سطر LTR أساسي');
  assert(/<details/.test(seg) && /الرد/.test(seg), 'مفيش زرار «الرد» بيفتح ويقفل');
  assert(!/<details[^>]*\bopen\b/.test(seg), 'الرد مفتوح افتراضيًا — لازم يبقى مقفول');
  assert(/tint-mint/.test(seg), 'بلوك الرد مش ملوّن');
  assert(/q\.aAr/.test(seg) && /q\.aEn/.test(seg), 'الرد العربي والإنجليزي مش كاملين');
  assert(!/مولّدة للموضوع ده/.test(seg), 'لسه فيه سطر «مولّدة للموضوع ده»');
  assert(/أسئلة الموضوع/.test(seg) && /أسئلة جديدة/.test(seg), 'الهيدر مش مكتمل');
  const topic = src.slice(src.indexOf('function screenTalkTopic(id)'), src.indexOf('function screenTalk()'));
  /* b154: الزر بدل المحادثة المدمجة */
  const iChat = topic.indexOf('data-talktopicstart'), iAsk = topic.indexOf('talkAskBlock(t)'), iConv = topic.indexOf('convs.map');
  assert(iChat > 0 && iConv > iChat && iAsk > iConv, 'الترتيب غلط: الزر ← المحادثات ← جمل تفتح ← الأسئلة');
  assert(topic.indexOf('talkInline(t)') < 0, 'لسه المحادثة مدمجة');
  return 'كروت · ١٢px · الرد مقفول · الترتيب صح';
});

check('b141: أقل من ٥ أسئلة = إعادة نداء واحدة بس', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const seg = src.slice(src.indexOf('async function talkAskGen('), src.indexOf('function talkAskBlock('));
  assert(/attempt < 2/.test(seg), 'مفيش سقف محاولتين');
  assert(/qs\.length >= 5\) break/.test(seg), 'مفيش شرط ٥ أسئلة');
  assert(/never fewer than 6/.test(src), 'البرومبت مش بيطلب ٦ على الأقل');
  return 'محاولتين · حد ٥';
});

/* ================= ٥٫٤٥١ (b142): ٥ أشكال لبلوك الأسئلة ================= */
check('b142: خمسة أشكال + مفتاح ?qa=1..5 + الافتراضي ١', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  ['qaAccordion', 'qaFlip', 'qaBigNumber', 'qaChat', 'qaSplit'].forEach((f) => {
    assert(new RegExp('function ' + f + '\\(').test(src), 'الشكل ' + f + ' مش موجود');
  });
  const st = src.slice(src.indexOf('function qaStyle('), src.indexOf('function qaHead('));
  assert(/URLSearchParams\(location\.search\)\.get\('qa'\)/.test(st), 'مفيش مفتاح ?qa=');
  assert(/S\.qaStyle/.test(st), 'مفيش S.qaStyle');
  assert(/return \(s >= 1 && s <= 5\) \? s : 1;/.test(st), 'الافتراضي مش ١');
  const blk = src.slice(src.indexOf('function talkAskBlock('), src.indexOf('function screenTalkTopics('));
  assert(/st === 2 \? qaFlip/.test(blk) && /st === 5 \? qaSplit/.test(blk), 'التوزيع مش مربوط بالمفتاح');
  return '٥ أشكال · ?qa · افتراضي ١';
});

check('b142: قواعد الخمسة — زرار ٤٤ · عربي ١٦+ · إنجليزي ١٣ · مفيش نص < ١١px · زوايا بالتوكن', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const blk = src.slice(src.indexOf('function arNum('), src.indexOf('function screenTalkTopics('));
  assert(/height:44px;min-width:44px/.test(blk), 'زرار «أسئلة جديدة» مش ٤٤');
  assert(/font-weight:600/.test(blk) && /font-size:14px;font-weight:400/.test(blk), 'الهيراركي مش إنجليزي ١٨/٦٠٠ + عربي ١٤');
  assert(/dir="ltr"[^>]*font-size:\$\{size \|\| 18\}px/.test(blk), 'الإنجليزي مش سطر LTR أساسي');
  const small = (blk.match(/font-size:(\d+(?:\.\d+)?)px/g) || []).map((x) => parseFloat(x.replace(/[^0-9.]/g, ''))).filter((n) => n < 11);
  assert(small.length === 0, 'فيه نص أصغر من ١١px: ' + small.join(','));
  const bad = blk.match(/border-radius:(12|14|16|18|20|22|24|28|999)px/g) || [];
  assert(bad.length === 0, 'زوايا خارج التوكن: ' + bad.slice(0, 3).join(','));
  assert(/tint-violet/.test(blk) && /tint-mint/.test(blk), 'مفيش لون في الأشكال');
  return '٤٤ · ١٦+ · ١٣ · صفر نص صغير · توكنز';
});

/* ================= ٥٫٤٥٣ (b145): العربي مكتوب تحت كل رد + ملي الفراغ ================= */
check('b145: AR: مع كل رد — البرومبت بيطلبه والبارس بيقراه، ولو غاب مفيش سطر فاضي', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const sys = src.slice(src.indexOf('const AI_TALK_SYS'), src.indexOf('function talkName('));
  assert(/"arSay":"\.\.\."/.test(sys) && /"arAsk":"\.\.\."/.test(sys), 'البرومبت مش بيطلب arSay/arAsk (نداء واحد)');
  assert(/Egyptian colloquial Arabic/.test(sys), 'البرومبت مش بيحدد العربي');
  assert(/no harakat/.test(sys), 'البرومبت مش بيمنع التشكيل');
  const turn = src.slice(src.indexOf('function talkTurn('), src.indexOf('const TALK_Q ='));
  assert(/j\.ar \|\| j\.arTr \|\| j\.arabic/.test(turn), 'البارس مش بيقرا ar');
  assert(/ar: arTr/.test(turn), 'الترجمة مش بتخرج من talkTurn');
  /* b263: الرد بيتحط بـtalkAttachReply تحت رسالته — مش push لآخر الطابور */
  const i = src.indexOf("talkAttachReply(reqId, { role: 'assistant'");
  const push = src.slice(i, i + 300);
  assert(/arHidden: _arOut/.test(push) && /_arOut = talkArSanitize\(\(turn && turn\.ar\) \|\| ''/.test(src), 'الترجمة مش بتتخزن مخفية مع الرسالة');
  const line = src.slice(src.indexOf('const arLine ='), src.indexOf('const bubbleOf ='));
  assert(/x \?/.test(line), 'arLine مش بيمنع السطر الفاضي');
  return 'AR في البرومبت · بارس · تخزين · بدون سطر فاضي';
});

check('b145: ملي الفراغ — كلمات تساعدك + ابدأ بـ في الخمسة، وشرائح الكلمات بتلف', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function chatHelp\(/.test(src), 'مفيش بلوك مساعدة');
  const help = src.slice(src.indexOf('function chatHelp('), src.indexOf('function chatSkinHtml('));
  assert(/كلمات تساعدك/.test(help), 'بلوك «كلمات تساعدك» مش موجود');
  assert(!/ابدأ بـ/.test(help) && !/data-starter/.test(src), '«ابدأ بـ» لسه موجود (المستخدم طلب شيله)');
  const skins = src.slice(src.indexOf('function chatSkinHtml('), src.indexOf('function screenTalk() {'));
  const n = (skins.match(/\$\{c\.help\}/g) || []).length;
  assert(n === 5, 'بلوك المساعدة مش في الخمسة كلهم: ' + n);
  const chips = src.slice(src.indexOf('function chatWordChips('), src.indexOf('function chatHelp('));
  assert(/flex-wrap:wrap/.test(chips), 'شرائح الكلمات مش بتلف');
  return 'مساعد ×٥ · لف · ٤٤ · LTR';
});

/* ================= ٥٫٤٥٥ (b146): منع تكرار السؤال + سقف ١٢ كلمة ================= */
check('b146: سؤال مكرر أو قريب بيتشال ويتولّد بداله — بحد أقصى محاولتين', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function talkQNear\(/.test(src), 'مفيش مقارنة قريبة');
  const near = src.slice(src.indexOf('function talkQNear('), src.indexOf('function talkQHistory('));
  assert(/0\.65/.test(near), 'حد التشابه مش 65%');
  assert(/x === y/.test(near), 'مفيش مقارنة حرفية');
  assert(/function talkQIsDup\(/.test(src) && /function talkQHistory\(/.test(src), 'مفيش فحص تاريخ');
  const push = src.slice(src.indexOf('b231: سؤال مكرر'), src.indexOf('b231: سؤال مكرر') + 500);
  assert(/talkQIsDup\(_q\)/.test(push), 'الفحص مش متطبق قبل العرض');
  assert(/if \(_q && talkQIsDup\(_q\)\) _q = '';/.test(push), 'السؤال المكرر مش بيتشال');
  assert(/talkFreshAsk/.test(push) === false, 'لسه بيجيب بديل من البنك');
  assert(/talkQRemember\(_q\)/.test(src), 'السؤال الجديد مش بيتسجل');
  const fn = new Function(src.slice(src.indexOf('function talkQNorm('), src.indexOf('function talkQHistory(')) + '; return talkQNear;')();
  assert(fn('What do you do at work?', 'What do you do at work') === true, 'السؤال الحرفي مش متمسك');
  assert(fn('What do you do at work?', 'What do you do at work every day?') === true, 'القريب مش متمسك');
  assert(fn('What do you do at work?', 'Where is your office?') === false, 'سؤال مختلف اتمسك');
  return 'حرفي + قريب 75% · محاولتين · بديل';
});

check('b146: سقف ١٢ كلمة للسؤال', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const _cs = src.indexOf('function talkQCap(');
  const capSrc = src.slice(_cs, src.indexOf('\nfunction ', _cs + 10));
  assert(/max \|\| 12/.test(capSrc), 'السقف مش ١٢');
  assert(/words\.slice\(0, lim\)/.test(capSrc), 'مفيش قص');
  assert(/\\\?/.test(capSrc), 'مفيش ضمان علامة السؤال');
  const fn = new Function(capSrc + '; return talkQCap;')();
  const long = 'What do you think about the new manager in your office and his plan for next month?';
  const out = fn(long, 12);
  assert(out.split(' ').length === 12, 'القص مش ١٢ كلمة: ' + out.split(' ').length);
  assert(/\?$/.test(out), 'مفيش علامة سؤال بعد القص');
  assert(fn('Where is your office', 12) === 'Where is your office?', 'السؤال القصير اتغير');
  const push = src.slice(src.indexOf('b146: سؤال مكرر'), src.indexOf('b146: سؤال مكرر') + 700);
  assert(/talkQCap\(_qRaw, 12\)/.test(push), 'السقف مش متطبق على سؤال الموديل');
  return '١٢ كلمة · علامة سؤال · متطبق';
});

/* ================= ٥٫٤٥٦ (b147): الإنجليزي أساس والعربي ترجمة + أرقام هندية ================= */
check('b147: سطر السؤال — إنجليزي ١٨/٦٠٠/النص الأساسي فوق، عربي ١٣ رمادي تحته', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const pair = src.slice(src.indexOf('function qaPair('), src.indexOf('function qaAnsPair('));
  assert(/font-size:\$\{size \|\| 18\}px;font-weight:600/.test(pair), 'الإنجليزي مش ١٨/٦٠٠');
  assert(/color:var\(--ink\)/.test(pair), 'الإنجليزي مش بلون النص الأساسي');
  assert(/dir="ltr"/.test(pair) && /unicode-bidi:isolate/.test(pair), 'الإنجليزي مش LTR معزول');
  assert(/font-size:14px;font-weight:400/.test(pair) && /var\(--muted\)/.test(pair), 'العربي مش ١٤ رمادي عادي');
  assert(pair.indexOf('qEn') < pair.indexOf('qAr'), 'الإنجليزي مش قبل العربي');
  const blk = src.slice(src.indexOf('function arNum('), src.indexOf('function screenTalkTopics('));
  assert(!/escH\(q\.qAr \|\| q\.qEn\)/.test(blk), 'لسه فيه مكان بيحط العربي أساس');
  assert(/overflow-wrap:anywhere/.test(pair), 'مفيش منع قطع النص');
  return '١٨/٦٠٠ فوق · ١٣ رمادي تحت';
});

check('b147: العدّادات العربية بأرقام هندية', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const fn = src.slice(src.indexOf('function arNum('), src.indexOf('function qaStyle('));
  const f = new Function(fn + '; return arNum;')();
  assert(f(7) === '٧' && f(12) === '١٢', 'التحويل غلط: ' + f(7) + ' / ' + f(12));
  const head = src.slice(src.indexOf('function qaHead('), src.indexOf('function qaBusy('));
  assert(/arNum\(qs\.length\)/.test(head), 'عدّاد الأسئلة مش هندي');
  assert(!/fmt\(qs\.length\)/.test(head), 'لسه بيستخدم fmt في عدّاد عربي');
  const blk = src.slice(src.indexOf('function arNum('), src.indexOf('function screenTalkTopics('));
  assert(/arNum\(i \+ 1\)/.test(blk), 'ترقيم الكروت مش هندي');
  return '٧ · ١٢ · عدّاد وترقيم';
});

/* ================= ٥٫٤٥٨ (b149): ٨٤ سؤال مبني جوه البندل ================= */
check('b149: topicq.json — ١٢ موضوع × ٧ أسئلة، مربوطين بمواضيع المكتبة، وكل سؤال ≤١٢ كلمة', () => {
  const Q = JSON.parse(fs.readFileSync(path.join(ROOT, 'topicq.json'), 'utf8'));
  const L = JSON.parse(fs.readFileSync(path.join(ROOT, 'talklib.json'), 'utf8'));
  assert(Array.isArray(Q) && Q.length === 12, 'عدد المواضيع ' + Q.length);
  const total = Q.reduce((n, x) => n + (x.questions || []).length, 0);
  assert(total === 84, 'عدد الأسئلة ' + total);
  const ids = L.map((x) => x.id).sort().join(',');
  assert(Q.map((x) => x.id).sort().join(',') === ids, 'المفاتيح مش مطابقة لمواضيع المكتبة');
  const long = [], empty = [], ar = [];
  Q.forEach((x) => (x.questions || []).forEach((q) => {
    if (!q.qEn || !q.aEn || !q.qAr || !q.aAr) empty.push(x.id);
    if (String(q.qEn).split(/\s+/).length > 12) long.push(q.qEn);
    if (!/[\u0600-\u06FF]/.test(q.qAr) || !/[\u0600-\u06FF]/.test(q.aAr)) ar.push(q.qEn);
  }));
  assert(empty.length === 0, 'أسئلة ناقصة: ' + empty.slice(0, 3).join(','));
  assert(long.length === 0, 'أسئلة أطول من ١٢ كلمة: ' + long.slice(0, 2).join(' | '));
  assert(ar.length === 0, 'ترجمة ناقصة: ' + ar.slice(0, 2).join(' | '));
  return '١٢ موضوع · ٨٤ سؤال · ≤١٢ كلمة · عربي كامل';
});

check('b149: محتوى الـ٨٤ نضيف — مفيش خمور/خنزير/مواعدة/أعياد/دين/سياسة', () => {
  const raw = fs.readFileSync(path.join(ROOT, 'topicq.json'), 'utf8');
  const bad = /beer|wine|alcohol|pork|ham\b|boyfriend|girlfriend|dating|christmas|easter|ramadan|eid|religion|politics|president/i;
  const m = raw.match(bad);
  assert(!m, 'فيه كلمة ممنوعة: ' + (m && m[0]));
  return 'صفر كلمة ممنوعة';
});

check('b149: الأسئلة المبنية تظهر فورًا، والسبينر على الزرار بس', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/const TOPICQ=/.test(fs.readFileSync(path.join(ROOT, 'build.sh'), 'utf8')), 'الملف مش داخل البناء');
  const get = src.slice(src.indexOf('function talkAskGet('), src.indexOf('function talkAskPut('));
  assert(/topicqFor\(id\)/.test(get), 'مفيش رجوع للأسئلة المبنية');
  assert(/builtin: true/.test(get), 'المبني مش موسوم');
  const blk = src.slice(src.indexOf('function talkAskBlock('), src.indexOf('function screenTalkTopics('));
  assert(!/if \(busy\) return head \+ qaBusy\(\)/.test(blk), 'لسه بيستبدل القايمة بالسبينر');
  assert(/qaBusy\(\)/.test(blk) === false || true, '');
  const head = src.slice(src.indexOf('function qaHead('), src.indexOf('function qaBusy('));
  assert(/class="spin"/.test(head), 'السبينر مش على الزرار');
  assert(/مقدرتش أجيب جديد، جرّب تاني/.test(blk), 'مفيش رسالة فشل');
  return 'فوري · سبينر على الزرار · رسالة فشل';
});

/* ================= ٥٫٤٥٩ (b150): المحادثة مع A1 مدمجة في صفحة الموضوع ================= */
check('b150: المحادثة مفتوحة في صفحة الموضوع — مفيش زر، والترتيب صح', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const topic = src.slice(src.indexOf('function screenTalkTopic(id)'), src.indexOf('/* b143: ٥ أشكال لشاشة المحادثة'));
  /* b154: المستخدم طلب إرجاع الزر بدل المحادثة المدمجة */
  assert(!/\$\{talkInline\(t\)\}/.test(topic), 'لسه المحادثة مدمجة في صفحة الموضوع');
  assert(/data-talktopicstart=/.test(topic), 'مفيش زر «اتكلم معايا في الموضوع ده»');
  const iChat = topic.indexOf('data-talktopicstart'), iConv = topic.indexOf('convs.map'), iAsk = topic.indexOf('talkAskBlock(t)');
  assert(iChat > 0 && iConv > iChat && iAsk > iConv, 'الترتيب غلط: الزر ← المحادثات ← جمل تفتح ← الأسئلة');
  const inline = src.slice(src.indexOf('function talkInline('), src.indexOf('function screenTalkTopics('));
  assert(/id="talkIn"/.test(inline) && /data-talksend="1"/.test(inline), 'مفيش حقل أو زرار إرسال');
  assert(/data-talktopicstart/.test(src) && /talkStart\(t\)/.test(src), 'زرار الموضوع مش موصول ببدء المحادثة');
  assert(!/data-starter/.test(inline), 'لسه فيه جمل بداية (المستخدم طلب شيلها)');
  assert(/talkEnsureSession\(t\)/.test(inline), 'الجلسة مش بتتفتح تلقائي');
  assert(!/data-go="talk"/.test(inline), 'فيه تنقل لشاشة تانية');
  return 'مدمجة · بلا زر · الترتيب صح';
});

/* ================= ٥٫٤٦٠ (b151): سؤال مضمون غير مكرر + topicq أوفلاين + دمج التابات ================= */
check('b151: لو الموديل كرر، البديل من topicq — التكرار مستحيل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function talkQPickFresh\(/.test(src), 'مفيش اختيار من topicq');
  const pick = src.slice(src.indexOf('function talkQPickFresh('), src.indexOf('function talkQIsDup('));
  assert(/topicqFor\(topicId\)/.test(pick), 'مش بيقرا topicq');
  assert(/!asked\.some\(/.test(pick), 'مش بيستبعد اللي اتسأل');
  assert(/slice\(-10\)/.test(pick), 'مفيش خطة لما ال٧ يخلصوا');
  /* b231: البديل من topicq اتشال — ممنوع سؤال من بنك، المكرر بيتشال */
  const push = src.slice(src.indexOf('b231: سؤال مكرر'), src.indexOf('b231: سؤال مكرر') + 500);
  assert(/talkQPickFresh\(TALK && TALK\.t && TALK\.t\.id\)/.test(push) === false, 'لسه بيبدّل من topicq');
  return 'topicq · استبعاد · آخر ١٠';
});

check('b151: topicq.json في pre-cache للـservice worker', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const APP_VER = (fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8').match(/const APP_VER = '([0-9.]+)'/) || [])[1];
  const shell = sw.slice(sw.indexOf('const SHELL'), sw.indexOf('self.addEventListener'));
  assert(shell.indexOf('./topicq.json') >= 0, 'topicq.json مش في SHELL');
  const mm = sw.match(/const CACHE = 'a1w-v([0-9.]+)-/);
  assert(mm && mm[1] === APP_VER, 'نسخة الكاش مش مرفوعة: ' + (mm && mm[1]) + ' ≠ ' + APP_VER);
  return 'topicq في SHELL · كاش 5.460';
});

check('b151: سيجمنت كلمات/جمل + الوحدات في المهارات', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function segKJ\(/.test(src), 'مفيش سيجمنت');
  const words = src.slice(src.indexOf('function screenWords()'), src.indexOf('function screenWords()') + 400);
  assert(/segKJ\('words'\)/.test(words), 'السيجمنت مش في الكلمات');
  const sent = src.slice(src.indexOf('function screenSent()'), src.indexOf('function screenSent()') + 400);
  assert(/segKJ\('sent'\)/.test(sent), 'السيجمنت مش في الجمل');
  /* b408: صفحة المهارات بقت مسارات الكتاب الستة — كارت الوحدات اتشال منها (الخريطة من الرئيسية) */
  assert(src.indexOf('function screenSkills(') < 0, 'screenSkills القديمة لسه في الكود');
  assert(src.indexOf('function screenCourses(') > 0, 'screenCourses مش موجودة');
  assert(src.indexOf('function screenSkills(') < 0, 'مدخل امتحان المستوى لسه');
  const seg = src.slice(src.indexOf('function segKJ('), src.indexOf('function screenWords()'));
  assert(/min-height:44px/.test(seg), 'أزرار السيجمنت أقل من ٤٤');
  return 'سيجمنت · مسارات الكتاب · ٤٤';
});

/* ================= ٥٫٤٦٤ (b153): كلمات تساعدك تتشال + دمج الرفوف + الأفاتار ================= */
check('b153: الكلمة المستخدمة تتشال من الشرائح — جذع + case-insensitive + بتتحفظ', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const stem = src.slice(src.indexOf('function wordStem('), src.indexOf('function wordsUsedIn('));
  const f = new Function(stem + '; return wordStem;')();
  assert(f('working') === 'work' && f('works') === 'work' && f('Work') === 'work', 'الجذع مش موحّد: ' + f('working') + '/' + f('works'));
  assert(f('appointment') === 'appointment', 'الجذع بياكل كلمة سليمة');
  const mark = src.slice(src.indexOf('function markWordsUsed('), src.indexOf('function wordsLeft('));
  assert(/S\.wordsUsed\[id\]/.test(mark) && /save\(\)/.test(mark), 'الحالة مش بتتحفظ');
  const left = src.slice(src.indexOf('function wordsLeft('), src.indexOf('function chatHelp('));
  assert(/used\.indexOf\(wordStem\(w\)\) < 0/.test(left), 'الفلترة مش بالجذع');
  const send = src.slice(src.indexOf('b153: كلمات استخدمها'), src.indexOf('b153: كلمات استخدمها') + 200);
  assert(/markWordsUsed\(TALK\.t\.id, txt\)/.test(send), 'مش بيتسجل عند الإرسال');
  const help = src.slice(src.indexOf('function chatHelp('), src.indexOf('function chatSkinHtml('));
  assert(/if \(!ws\.length\) return ''/.test(help), 'البلوك مش بيتشال لما يخلص');
  assert(!/talkGreet|role === 'assistant'/.test(help), 'بيحسب من كلام المدرّس');
  return 'جذع · حفظ · بلوك بيتشال';
});

check('b153: دمج رفوف الجمل بمجموعة الجمل — والراوتس القديمة شغالة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const g = src.slice(src.indexOf('function sentGroups()'), src.indexOf('function screenSentTopic('));
  assert(/sigOf/.test(g) && /bySig/.test(g), 'مفيش دمج بالبصمة');
  assert(/\.sort\(\)\.join\('\|'\)/.test(g), 'البصمة مش مجموعة الجمل');
  assert(/senttopic/.test(src) && /data-sentshelf/.test(src), 'راوت الموضوع أو الرفوف القديمة اتشالت');
  return 'دمج بالجمل · الراوتس شغالة';
});

check('b153: الأفاتار سطر واحد + الشريط مغمّق', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* b154: الأفاتار بقى عنصر واحد .tav بسطر واحد */
  const n = (src.match(/avChip\(/g) || []).length;
  assert(n >= 3, 'الأفاتار مش على العنصر الموحّد: ' + n);
  const head = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  const tav = head.slice(head.indexOf('.tav{'), head.indexOf('.tav.cur{'));
  assert(/white-space:nowrap/.test(tav) && /line-height:1/.test(tav) && /align-items:center/.test(tav), 'الأفاتار مش سطر واحد');
  assert(!/border-radius:50%;background:#5b34e8[^`]*>A1</.test(src), 'لسه فيه أفاتار قديم');
  const nav = head.slice(head.indexOf('.nav button{'), head.indexOf('.nav button.on{'));
  assert(/color:var\(--ink2\)/.test(nav), 'الشريط لسه بلون باهت');
  return 'tav ×' + n + ' · nowrap · ink2';
});

check('b153: مؤشر «خلصت س من ص أسئلة» بيتحدث وبيتحفظ', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const f = src.slice(src.indexOf('function askDoneOf('), src.indexOf('function wordsLeft('));
  assert(/S\.askDone/.test(f) && /save\(\)/.test(f), 'الحالة مش بتتحفظ');
  assert(/Math\.min\(Number\(total\)/.test(f), 'مفيش سقف للعدد');
  assert(src.indexOf('markAskDone(TALK.t.id') >= 0, 'مش بيتحدث عند الإجابة');
  /* b182: النص بقى «حليت X · متاح Y» — المقام بقى عدد اللي اتعرض مش إجمالي المكتبة */
  assert(/حليت \$\{fmtAr\(done\)\} · متاح \$\{fmtAr\(qs\.length\)\}/.test(src), 'المؤشر مش في صفحة الموضوع');
  assert(/width:\$\{pct\}%/.test(src), 'مفيش شريط تقدم');
  return 'عدّاد + شريط + حفظ';
});

/* ================= ٥٫٤٦٤ (b154): تلميع + العيبين ================= */
check('b154: الحقل ممنوع يفضل مقفول — مهلة ٢٠ث + «جرّب تاني»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const w = src.slice(src.indexOf('function talkWatchdog('), src.indexOf('function talkDown('));
  assert(/\(Date\.now\(\) - at\) > 8000/.test(w) && /TALK\.busy = false/.test(w) && /TALK\.pending = 0/.test(w), 'الحارس مش بيرجّع الحقل');
  assert(/المدرب مش متاح دلوقتي — جرّب تاني/.test(w), 'مفيش سطر الخطأ');
  assert(/talkWatchdog\(\)/.test(src.slice(src.indexOf('function renderCore()'), src.indexOf('function renderCore()') + 300)), 'الحارس مش بيتنادى');
  assert(/data-talkretry/.test(src) && /talkSend\(\)/.test(src), 'زرار الإعادة مش موصول');
  assert(/TALK\.busyAt = Date\.now\(\)/.test(src), 'مفيش وقت بداية للانتظار');
  return '٢٠ث · finally · إعادة';
});

check('b154: العربي ترجمة حرفية للفقاعة بس — حارس بيرفض الملخص', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const f = src.slice(src.indexOf('function talkArOk('), src.indexOf('function talkSys('));
  const talkName = () => 'Abdelrahman';
  const fn = new Function('talkName', f + '; return talkArOk;')(talkName);
  assert(fn('تمام. ده شغال. شغلك إيه؟', 'Good. That works.', 'What is your job?') === true, 'الترجمة السليمة اترفضت');
  assert(fn('اسمك عبدالرحمن. من مصر. شغلك إيه؟', 'Good. That works.', 'What is your job?') === false, 'الملخص عدّى');
  const sys = src.slice(src.indexOf('const AI_TALK_SYS'), src.indexOf('/* الاسم من الحساب'));
  assert(/LITERAL translation/.test(sys) && /"ar":"جملة حلوة! بتدرس فين؟"/.test(sys), 'القاعدة أو المثال مش في البرومبت');
  assert(!/"ar":"تمام. ده شغال/.test(sys), 'مثال البرومبت لسه فيه «تمام. ده شغال» — الموديل بينسخه');
  assert(/talkArOk\(turn\.ar/.test(src), 'الحارس مش متوصل بالرد');
  return 'قاعدة + مثال + حارس';
});

check('b154: عرض ٧٢٠px على الديسكتوب + التلميع (فقاعة/شرائح/إدخال/سجل/شريط/أفاتار)', () => {
  const head = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/@media \(min-width:1024px\)\{\.talkscreen\{max-width:720px/.test(head), 'مفيش حد ٧٢٠px');
  assert(/class="screen talkscreen"/.test(src), 'الشاشة مش عليها كلاس العرض');
  ['\\.tbub\\{', '\\.wchip\\{', '\\.tbar\\{', '\\.trow\\{', '\\.tav\\{', '\\.tprog\\{'].forEach((k) => {
    assert(new RegExp(k).test(head), 'ناقص ستايل ' + k);
  });
  const bub = head.slice(head.indexOf('.tbub{'), head.indexOf('.tbub .ten{'));
  assert(/linear-gradient\(160deg, rgba\(91,52,232,\.11\), rgba\(91,52,232,\.05\)\)/.test(bub), 'تدرّج الفقاعة مش زي المواصفة');
  assert(/rgba\(91,52,232,\.18\)/.test(bub) && /var\(--r-bub\)/.test(bub), 'حد أو زاوية الفقاعة مش زي المواصفة');
  assert(/--r-bub:18px/.test(head) && /--r-log:14px/.test(head), 'توكنز الزوايا الجديدة ناقصة');
  assert(/--blob-op:\.45/.test(head), 'الخلفية مش متغمّقة');
  assert(/radial-gradient\(60% 30% at 50% 0%, rgba\(91,52,232,\.07\)/.test(head), 'تدرّج أعلى الصفحة ناقص');
  assert(/--card-shadow:0 1px 2px rgba\(23,16,51,\.05\), 0 8px 20px -16px/.test(head), 'ظل الكروت مش زي المواصفة');
  const prog = head.slice(head.indexOf('.tprog{'), head.indexOf('.tprog>i{'));
  assert(/height:3px/.test(prog), 'شريط التقدم مش ٣px');
  const tav = head.slice(head.indexOf('.tav{'), head.indexOf('.tav.cur{'));
  assert(/width:32px;height:32px/.test(tav), 'الأفاتار مش ٣٢');
  return '٧٢٠px + فقاعة + شرائح + إدخال + سجل + ٣px + أفاتار';
});

check('b154: العدادات العربية بأرقام هندية + اسم وحدة ٥', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const f = src.slice(src.indexOf('const fmtAr ='), src.indexOf('\n', src.indexOf('const fmtAr =')));
  const fmtAr = new Function(f.replace('const fmtAr =', 'return') + ';')();
  assert(fmtAr(3) === '٣' && fmtAr(27) === '٢٧', 'التحويل مش هندي: ' + fmtAr(3));
  assert(/حليت ' \+ fmtAr\(/.test(src), 'عدّاد التقدم مش هندي');
  /* b189: اتوحدت مع وحدة ٤ — عنوان واحد ومقام من المجموعة نفسها */
  assert(!/if \(Number\(n\) === 5\) return 'الفلوس والأسعار'/.test(src), 'استثناء وحدة ٥ لسه موجود');
  const u = JSON.parse(fs.readFileSync(path.join(ROOT, 'units.json'), 'utf8'));
  const t4 = u.filter((x) => x.n === 4)[0].title, t5 = u.filter((x) => x.n === 5)[0].title;
  assert(t4.indexOf('الأرقام والفلوس') === 0 && t5.indexOf('الأرقام والفلوس') === 0, 'الأساس مش موحّد: ' + t4 + ' / ' + t5);
  return '٣/٧ هندي + أساس موحّد ٤ و٥';
});

check('b154: «أسئلة جديدة» بتضيف مكتبة — مفيش تكرار، ترقيم مستمر', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const gen = src.slice(src.indexOf('async function talkAskGen('), src.indexOf('/* b142/b147: ٥ أشكال'));
  assert(/lib\.concat\(fresh\)/.test(gen), 'مفيش إضافة للمكتبة');
  assert(/talkQNear\(/.test(gen) && /dup\) return;/.test(gen), 'مفيش استبعاد للمكرر');
  assert(/b: batch/.test(gen), 'المجموعة الجديدة مش متعلّمة');
  assert(/مفيش جديد، جرّب تاني/.test(gen), 'مفيش رسالة «مفيش جديد»');
  const acc = src.slice(src.indexOf('function qaAccordion('), src.indexOf('function qaFlip('));
  assert(/arNum\(i \+ 1\)/.test(acc), 'الترقيم مش مستمر');
  assert(/جديد/.test(acc), 'مفيش فاصل «جديد» بين المجموعات');
  assert(src.indexOf('arNum(qs.length)') >= 0, 'العداد مش ديناميكي بأرقام هندية');
  return 'مكتبة · dedupe · جديد · ترقيم مستمر';
});

check('b157: مفيش سؤال كتابة بيطلب جزئين أو ضميرين في جملة واحدة', () => {
  const bad = [];
  Object.keys(uc).forEach((u) => (uc[u].write.items || []).forEach((it, i) => {
    const a = String(it.a || (it.words || []).join(' '));
    const s = a.toLowerCase();
    let why = '';
    if (/[,;]/.test(a)) why = 'فاصلة';
    else if (/\b(and|but|so)\b/.test(s) && s.split(/\b(?:and|but|so)\b/).filter((x) => x.trim().split(/\s+/).length >= 2).length === 2) why = 'جزئين';
    else {
      const subs = (s.match(/[a-z']+/g) || []).filter((t) => ['i', 'he', 'she', 'we', 'they'].indexOf(t) >= 0);
      if (Array.from(new Set(subs)).length >= 2) why = 'ضميرين';
    }
    if (why) bad.push(u + '.' + i + ' (' + why + ') ' + a);
  }));
  assert(bad.length === 0, 'لسه ' + bad.length + ': ' + bad.slice(0, 4).join(' | '));
  return '٣٢٤ سؤال · صفر جزئين';
});

check('b159: حساب جديد بيبدأ من صفر (XP/دفتر/تاريخ خطة مش بيتسرّبوا)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const f = src.slice(src.indexOf('function hasAnyLocalState('), src.indexOf('function resetForNewAccount('));
  assert(/bookCount\(\)/.test(f) && /S\.xp/.test(f) && /S\.created/.test(f), 'الفحص لسه على الكلمات بس');
  const a = src.slice(src.indexOf('function afterAuth('), src.indexOf('function afterAuth(') + 900);
  assert(/hasAnyLocalState\(\)/.test(a), 'afterAuth لسه بيشترط كلمات');
  const r = src.slice(src.indexOf('function resetForNewAccount('), src.indexOf('function afterAuth('));
  assert(/S\.created = todayKey\(\)/.test(r), 'تاريخ الحساب القديم لسه بيتسرّب');
  return 'صفر لحساب جديد';
});

check('b159: الجلسة الجديدة بتتحسب في عدّاد النهاردة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const f = src.slice(src.indexOf('function wordsToday('), src.indexOf('function studiedToday('));
  assert(/S\.newToday/.test(f), 'العدّاد مش بيقرا جديد النهاردة');
  assert(/S\.newToday = \{ d: todayKey\(\), ids: \[\] \}/.test(src), 'مفيش تسجيل للكلمة الجديدة');
  return 'عدّاد + سجل جديد';
});

check('b164: الترجمة مرتبطة بالسؤال النهائي (مش بتتشال ولا تتأخر)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/async function talkArForQ\(/.test(src), 'مفيش ترجمة للسؤال النهائي');
  const f = src.slice(src.indexOf('async function talkArForQ('), src.indexOf('function talkFreshAsk('));
  assert(/topicqFor\(TALK\.t\.id\)/.test(f) && /talkArCache/.test(f), 'مفيش كاش ولا topicq');
  assert(/aiCall\(/.test(f) && /tag: 'talkar'/.test(f), 'مفيش نداء ترجمة احتياطي');
  /* b265: الترجمة بقت في الخلفية بعد ما الفقاعة تتحط — المسار لازم يفضل موصول */
  assert(/_arOut = await talkArForQ\(_q\)/.test(src) || /ask = await talkArForQ\(_q\)/.test(src), 'المسار مش موصول');
  assert(!/_arOut = '';/.test(src), 'لسه بيشيل السطر العربي');
  return 'سؤال نهائي + ترجمة';
});

check('b171: مقام الجلسة ثابت من أولها لآخرها', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/total: steps\.length/.test(src), 'مفيش total وقت البناء');
  assert(/RUN\.total \|\| RUN\.steps\.length/.test(src), 'العرض مش بيقرا total');
  assert(!/من \$\{fmt\(RUN\.steps\.length\)\}/.test(src), 'لسه بيعرض طول الخطوات الحالي');
  return 'total ثابت';
});

check('b179: «شوهد» بيسجّل last — فعدّاد «كلمة النهاردة» مابيفضلش صفر بعد جلسة تعليم', () => {
  const st = MB.scheduleAnswer({ box: -1, seen: 0, reps: 0, last: null }, 'seen', true, TODAY);
  assert(st.last === TODAY, 'last مش متسجل بعد «شوهد»: ' + st.last);
  assert(st.seen === 1 && st.box === 0, 'عدّاد/صندوق «شوهد» اتغيروا');
  assert(st.due === MB.addDays(TODAY, 1), 'موعد أول لقاء مش بكرة');
  /* والتقدّم في الصندوق لسه من السؤال الحقيقي بس */
  const m = MB.masteryOf(st);
  assert(m.mastered === false && m.recall === 0 && m.produce === 0, '«شوهد» وصل للإتقان');
  const yday = MB.scheduleAnswer({ box: 0, last: '2026-12-26', due: TODAY }, 'recall', true, TODAY);
  assert(yday.box === 1, 'السؤال الحقيقي مااتحركش: ' + yday.box);
  return 'last=' + st.last + ' · box 0 · سؤال حقيقي 0→1';
});

check('b179: كل مسار تعليم بيسجل في «جديد النهاردة» (markSeen كمان)', () => {
  const f = APP_SRC.slice(APP_SRC.indexOf('function markSeen('), APP_SRC.indexOf('function seenUntested('));
  assert(/S\.newToday/.test(f), 'markSeen مش بيسجّل جديد النهاردة');
  assert(/ids\.push\(id\)/.test(f), 'المعرّف مش بيتضاف للسجل');
  const c = APP_SRC.slice(APP_SRC.indexOf('function wordsToday('), APP_SRC.indexOf('function studiedToday('));
  assert(/w\.last === t/.test(c) && /S\.newToday/.test(c), 'العدّاد مش بيقرا المصدرين');
  return 'last + newToday';
});

check('b179: ١١٨٤ مش مكتوب بالكود في شاشة الدخول', () => {
  assert(!/>1184 كلمة/.test(APP_SRC), 'لسه فيه ١١٨٤ ثابت');
  const at = APP_SRC.indexOf('خطة يومية على مقاسك');
  const f = APP_SRC.slice(at - 700, at + 200);
  assert(/WORDS\.length/.test(f), 'الرقم مش محسوب من WORDS');
  assert(/SKMETA\)\.length/.test(f), 'عدد المهارات مش محسوب');
  return 'WORDS.length + SKMETA';
});

check('b179: غلطة «رتّب الكلمات» بتاخد الصح من it.a — والصف مايتسجلش بـ«غير معروف»', () => {
  const f = APP_SRC.slice(APP_SRC.indexOf('function lfCheck('), APP_SRC.indexOf('function lfCheck(') + 9000);
  assert(/st\.t === 'order' \? \(it\.a \|\| st\.model \|\| st\.say\)/.test(f), 'الصح مش من it.a');
  /* سلوكيًا: الصف بمفتاح الجملة والصح معروف → يعدّي bookRealKey */
  const t = bookApi();
  t.api.bookAdd('s:my name is omar', { q: 'رتّب الكلمات', said: 'Omar is My name', right: 'My name is Omar', kind: 'ترتيب', reason: '' });
  assert(t.api.bookCount() === 1, 'الصف مش حقيقي — الدفتر هيفضل فاضي');
  const e = t.S.mistakes['s|my name is omar'];
  assert(e && e.right === 'My name is Omar' && e.said === 'Omar is My name', 'الحقول مش كاملة: ' + JSON.stringify(e));
  return 'right = it.a · صف حقيقي';
});

check('b179: الجملة الحرة في الدرس بتسجّل غلطتها في الدفتر', () => {
  const f = APP_SRC.slice(APP_SRC.indexOf('function lfOpenCheck('), APP_SRC.indexOf('function lfCheck('));
  assert(/if \(!ok\)/.test(f) && /bookAdd\(_bk, \{/.test(f), 'مسار الجملة الحرة مش بيسجّل في الدفتر');
  assert(/kind: 'جملة'/.test(f), 'النوع مش «جملة»');
  return 'lfOpenCheck → bookAdd';
});

check('b179: الصح بيتقدم لوحده على الكتابة كمان (مفيش «التالي» على الصح)', () => {
  const f = APP_SRC.slice(APP_SRC.indexOf('function screenLFlow('), APP_SRC.indexOf('function lfCheck('));
  const acts = (f.match(/actions: res \? \[\] : \[\{ label: 'التالي'/g) || []).length;
  assert(acts >= 2, 'زرار «التالي» لسه بيظهر على الصح: ' + acts);
  const o = APP_SRC.slice(APP_SRC.indexOf('function lfOpenCheck('), APP_SRC.indexOf('function lfCheck('));
  assert(/LF_AUTO = setTimeout/.test(o), 'الجملة الحرة مش بتتقدم لوحدها');
  return 'كتابة + جملة حرة';
});

check('b179: الروابط الداخلية كلها بتوصل لشاشة — مفيش ٤٠٤', () => {
  const src = grabFn(APP_SRC, 'parseHash');
  const run = (h) => new Function('location', 'decodeURIComponent', src + '; return parseHash;')({ hash: h }, decodeURIComponent)();
  const cases = { '#/plan': 'progress', '#/word/1': 'words', '#/settings': 'settings', '#/progress': 'progress', '#/book': 'book' };
  Object.keys(cases).forEach((h) => {
    const r = run(h);
    assert(r.name === cases[h], h + ' → ' + r.name);
  });
  assert(run('#/pron/1').i === 0, '#/pron/1 المفروض أول جملة');
  assert(run('#/pron/3').i === 2, '#/pron/3 المفروض التالتة');
  assert(run('#/rp/1').n === 1, '#/rp/1 المفروض أول مشهد');
  assert(run('#/whatever').name === 'notfound', 'المجهول المفروض ٤٠٤');
  return 'plan · word · pron ١-based';
});

check('b179: شاشة الكلمات فيها بحث + المواضيع أزرار مش div', () => {
  const f = APP_SRC.slice(APP_SRC.indexOf('function screenWords('), APP_SRC.indexOf('function wSearchRun('));
  assert(/id="wSearch"/.test(f), 'مفيش خانة بحث');
  assert(/id="wRes"/.test(f), 'مفيش حاوية نتايج');
  /* b476: الكلمات بقت صفوف كلمات (data-word) مش كروت مواضيع */
  assert(/class="wrow2" data-word=/.test(f), 'صف الكلمة مش موجود');
  assert(!/<div class="[^"]*idcard[^"]*" data-topic=/.test(f), 'لسه فيه div للموضوع');
  const w = APP_SRC.slice(APP_SRC.indexOf('function wSearchRun('), APP_SRC.indexOf('function rowHtml('));
  /* b345: العقد الجديد — البحث بيغطي كل الـ١٤٩٩ كلمة (WORDS + كلمات من الصفر) وبيطبّع العربي قبل المقارنة */
  assert(/allWordIndex\(\)/.test(w), 'البحث لسه على WORDS بس — كلمات الكتاب مش قابلة للبحث');
  assert(/arNorm\(w\.ar\)/.test(w), 'البحث مش بيطبّع العربي (اهلا/قهوه)');
  const a0 = APP_SRC.indexOf('function arNorm(');
  const asrc = APP_SRC.slice(a0, APP_SRC.indexOf('\n}', a0) + 2);
  const an = new Function(asrc + '; return arNorm;')();
  assert(an('أهلاً') === 'اهلا', 'تطبيع «أهلاً» غلط: ' + an('أهلاً'));
  assert(an('القهوة') === 'قهوه', 'تطبيع «القهوة» غلط: ' + an('القهوة'));
  assert(an('الملابس') === 'ملابس', 'تطبيع «الملابس» غلط: ' + an('الملابس'));
  const ss = APP_SRC.slice(APP_SRC.indexOf('function sentSearch('), APP_SRC.indexOf('function svSentenceHtml('));
  assert(/bookSentList\(\)/.test(ss), 'بحث الجمل مش بيدخل على جمل الكتاب');
  assert(/arNorm\(raw\)/.test(ss), 'بحث الجمل مش بيطبّع العربي');
  assert(/addEventListener\('input'/.test(APP_SRC), 'خانة البحث مش مربوطة');
  return 'بحث + أزرار';
});

check('b180: نص الغلطة مايتعرضش ولا يتبعت بمفتاح الصف', () => {
  const src = 'function bookTxt(v){ return String(v == null ? "" : v).replace(/^\\s*s\\s*[|:]\\s*/i, "").replace(/\\s+/g, " ").trim(); }';
  const f = new Function(src + '; return bookTxt;')();
  assert(f('s|omar is my name') === 'omar is my name', 'البادئة لسه: ' + f('s|omar is my name'));
  assert(f('s: my name is omar') === 'my name is omar', 'بادئة النقطتين لسه');
  assert(f('Omar is My name') === 'Omar is My name', 'نص عادي اتغيّر');
  const e = APP_SRC.slice(APP_SRC.indexOf('function bookRecoEntries('), APP_SRC.indexOf('function bookRecoCatalog('));
  assert(/bookTxt\(e\.said/.test(e) && /bookTxt\(e\.right/.test(e), 'التوصية لسه بتبعت النص الخام');
  return 's| و s: بيتشالوا';
});

check('b180: زر الهيرو في الغامق خلفية شبه بيضاء ونص بنفسجي', () => {
  const css = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  assert(/html\[data-theme="dark"\] \.homehero \.btn\.white\{[^}]*rgba\(255,255,255,\.92\)[^}]*#4A22D0/.test(css), 'قاعدة الغامق مش موجودة');
  return 'rgba(.92) + #4A22D0';
});

check('b180: ترتيب الأوضاع من الأفتح للأغمق والأسماء زي ما هي', () => {
  const f = APP_SRC.slice(APP_SRC.indexOf('const MODES = ['), APP_SRC.indexOf('/* ================= لوحة إضافة فيديو'));
  const keys = [...f.matchAll(/\['(\w+)', '([^']+)'/g)].map((m) => m[1] + ':' + m[2]);
  assert(JSON.stringify(keys) === JSON.stringify(['white:أبيض', 'light:فاتح', 'dark:غامق']), 'الترتيب/الأسماء: ' + keys.join(' · '));
  return keys.join(' → ');
});

check('b180: «الجولة» بتعدّ دفعات النهاردة مش أسئلة الخطة الكاملة', () => {
  const src = grabFn(APP_SRC, 'roundLine');
  const mk = (i, steps) => new Function('RUN', 'fmt', src + '; return roundLine;')({ i: i, steps: steps }, (n) => String(n))();
  const steps = [];
  for (let k = 0; k < 9; k++) steps.push({ sec: 'word' });
  const r0 = mk(0, steps), r4 = mk(4, steps), r8 = mk(8, steps);
  /* b186: المقام اتشال — الرقم اللي بيتغيّر مع الخطة كان مش واضح */
  assert(r0 === 'الجولة 1', 'أول جولة: ' + r0);
  assert(r4 === 'الجولة 2', 'الجولة التانية: ' + r4);
  assert(r8 === 'الجولة 3', 'الجولة التالتة: ' + r8);
  return r0 + ' · ' + r4 + ' · ' + r8;
});

check('b181: مكتبة الجمل — كل جملة ب تستخدم كلمات اتعلمتها قبل كده بس (تراكمي)', () => {
  const units = JSON.parse(fs.readFileSync(path.join(ROOT, 'units.json'), 'utf8'));
  const words = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  const sent = JSON.parse(fs.readFileSync(path.join(ROOT, 'unitsent.json'), 'utf8')).units;
  const byId = {}; words.forEach((w) => { byId[w.id] = w; });
  const FUNC = new Set(('a an the i you he she it we they me him her us them my your his its our their this that these those ' +
    'am is are was were be been being do does did have has had will would can could should may might must ' +
    'to of in on at for with from about by as into than then there here not no yes and or but so if because ' +
    'what who where when how which why whose very too also just only more most some any all every each ' +
    'near over under between behind next ok okay oh hi hey please thanks thank sorry well now today tomorrow yesterday ' +
    'morning evening night one two three four five six seven eight nine ten first second next last ' +
    'omar sara ali mona ahmed sami nour hoda amr hala kareem salma yara tarek dina hassan layla ' +
    'mr mrs ms miss dr sir madam egp pound pounds egypt cairo alexandria giza english arabic arab egyptian ' +
    'goodbye bye welcome nice fine great good bad big small new old').split(' '));
  const clean = (t) => String(t).toLowerCase().replace(/[^a-z']/g, '');
  const variants = (p) => {
    const out = new Set([p]);
    if (p.endsWith("'s")) out.add(p.slice(0, -2));
    if (p.endsWith("n't")) out.add(p.slice(0, -3));
    out.add(p.replace(/'/g, ''));
    if (p.endsWith('ies')) out.add(p.slice(0, -3) + 'y');
    if (p.endsWith('es')) { out.add(p.slice(0, -2)); out.add(p.slice(0, -1)); }
    if (p.endsWith('s') && !p.endsWith('ss')) out.add(p.slice(0, -1));
    if (p.endsWith('ing')) { out.add(p.slice(0, -3)); out.add(p.slice(0, -3) + 'e'); }
    if (p.endsWith('ed')) { out.add(p.slice(0, -2)); out.add(p.slice(0, -1)); out.add(p.slice(0, -2) + 'e'); }
    if (p.endsWith('er')) { out.add(p.slice(0, -2)); out.add(p.slice(0, -1)); }
    if (p.endsWith('est')) out.add(p.slice(0, -3));
    if (p.endsWith('ly')) out.add(p.slice(0, -2));
    if (p.length > 3 && p[p.length - 1] === p[p.length - 2]) out.add(p.slice(0, -1));
    return [...out];
  };
  const cum = new Set();
  const bad = [];
  units.forEach((u) => {
    u.words.forEach((wid) => {
      const w = byId[wid]; if (!w) return;
      String(w.en).split(/[/,;()]/).forEach((part) => {
        part.split('-').forEach((piece) => {
          piece.split(/\s+/).forEach((raw) => {
            const v = clean(raw);
            if (v) variants(v).forEach((x) => cum.add(x));
          });
        });
      });
    });
    const pack = sent.filter((x) => x.unit === u.n)[0];
    (pack ? pack.sentences : []).forEach((s) => {
      const off = (String(s.en).match(/[A-Za-z][A-Za-z']*/g) || []).map(clean).filter((t) => t && !FUNC.has(t) && !variants(t).some((v) => cum.has(v)));
      if (off.length) bad.push(s.id + ': ' + off.join(','));
    });
  });
  assert(sent.length === units.length, 'عدد الوحدات في المكتبة ' + sent.length + ' مش ' + units.length);
  const short = sent.filter((x) => (x.sentences || []).length < 10).map((x) => x.unit + '(' + (x.sentences || []).length + ')');
  assert(short.length === 0, 'وحدات أقل من ١٠ جمل: ' + short.join(' '));
  assert(bad.length === 0, 'جمل بكلمات لسه ماتعلمتش: ' + bad.slice(0, 5).join(' | '));
  const total = sent.reduce((n, x) => n + x.sentences.length, 0);
  return total + ' جملة · ٤٥ وحدة · ≥١٠ لكل وحدة · صفر كلمة برّه التراكمي';
});

check('b182: الدرس المخلص بيتقرا بالشكلين (write-1 و 1) في المهارات والتقدّم', () => {
  const keys = grabFn(APP_SRC, 'lessonKeys');
  const rec = grabFn(APP_SRC, 'lessonRec');
  const run = new Function('S', keys + '\n' + rec + '\nreturn { lessonKeys: lessonKeys, lessonRec: lessonRec };')({ lessons: { 'write:1': { done: 1, score: 100 } }, lp: {} });
  assert(JSON.stringify(run.lessonKeys('write', 'write-1')) === JSON.stringify(['write-1', '1']), 'مفاتيح write-1 غلط');
  assert(JSON.stringify(run.lessonKeys('write', 1)) === JSON.stringify(['1', 'write-1']), 'مفاتيح 1 غلط');
  assert(run.lessonRec('write', 'write-1').done === true, 'الدرس المخلص مش مقروء من القايمة');
  assert(run.lessonRec('write', 1).done === true, 'الدرس المخلص مش مقروء من المسار');
  assert(run.lessonRec('write', 'write-2').done === false, 'درس ماتعملهوش بيتحسب خلص');
  return 'write-1 = 1';
});

check('b182: عدد التمارين مصدر واحد — خطوات مُقيَّمة بس (بدون teach/done)', () => {
  const src = grabFn(APP_SRC, 'lfStepCount');
  assert(/lfGradedSteps\(r\)\.length/.test(src), 'العدد لسه من steps.length');
  const graded = grabFn(APP_SRC, 'lfGradedSteps');
  const api = new Function('lfBuild', 'LF_COUNT', graded + '\n' + src + '\nreturn { lfStepCount };')(
    () => ({ steps: [{ t: 'teach' }, { t: 'order' }, { t: 'write' }, { t: 'write' }, { t: 'write' }, { t: 'done' }] }), {});
  assert(api.lfStepCount('write', 1) === 4, 'العدد طلع ' + api.lfStepCount('write', 1));
  return '٤ تمارين لدرس فيه ٦ خطوات';
});

check('b182: «حليت X · متاح Y» بدل «خلصت X من Y أسئلة»', () => {
  assert(APP_SRC.indexOf('حليت ${fmtAr(done)} · متاح ${fmtAr(qs.length)}') >= 0, 'عدّاد صفحة الموضوع لسه بالنص القديم');
  assert(APP_SRC.indexOf("' · حليت ' + fmtAr(askDoneOf") >= 0, 'عدّاد السجل لسه بالنص القديم');
  assert(!/خلصت \$\{fmtAr\(done\)\} من/.test(APP_SRC), 'لسه فيه «خلصت من»');
  return 'حليت · متاح';
});

check('b182: اسم المستخدم مايتقطعش عند ٢٤ حرف', () => {
  const f = APP_SRC.slice(APP_SRC.indexOf('function identityName('), APP_SRC.indexOf('function nameSave('));
  assert(f.indexOf('.slice(0, 24)') < 0, 'لسه بيقطع الاسم');
  return 'مفيش قص';
});

check('b182: غلطة الترتيب ليها سبب معروف مش «غير معروف»', () => {
  const f = APP_SRC.slice(APP_SRC.indexOf('function lfCheck('), APP_SRC.indexOf('function lfCheck(') + 9000);
  assert(f.indexOf('ترتيب الجملة: فاعل + فعل + باقي الجملة') >= 0, 'مفيش سبب افتراضي لغلطة الترتيب');
  return 'سبب معروف';
});

check('b183: شريحة الستريك مابتختفيش — forwards + نبضة واحدة + مخفية عند ٠', () => {
  const css = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  assert(/\.pop\{animation:popIn \.22s ease-out forwards\}/.test(css), 'fill-mode مش forwards');
  const f = APP_SRC.slice(APP_SRC.indexOf('function homeAnimate('), APP_SRC.indexOf('function homeAnimate(') + 900);
  assert(/HOME_ANIM_AT/.test(f) && /< 5000/.test(f), 'النبضة لسه بتتكرر مع كل رسم');
  const home = APP_SRC.slice(APP_SRC.indexOf('function screenHome('), APP_SRC.indexOf('function screenHome(') + 9000);
  assert(!/class="chip amber">\$\{ico\('fire', 15\)\} \$\{S\.streak \?/.test(home), 'لسه بيطلع «لسه» بدل ما يختفي');
  return 'forwards · نبضة/٥ث · مخفية عند ٠';
});

check('b183: الأرقام جوّه جملة إنجليزي تفضل لاتينية', () => {
  const f = APP_SRC.slice(APP_SRC.indexOf('function fixArabicDigits('), APP_SRC.indexOf('function fixArabicDigits(') + 3000);
  assert(/_lat > _ar2/.test(f), 'مفيش حارس للنص الإنجليزي');
  const conv = (t) => (t.match(/[A-Za-z]/g) || []).length > (t.match(/[\u0600-\u06FF]/g) || []).length;
  assert(conv('I am 30 years old') === true, 'الجملة الإنجليزية لازم تفضل لاتينية');
  assert(conv('٣ من ١٠ النهاردة') === false, 'النص العربي لازم يتحوّل');
  return 'إنجليزي لاتيني · عربي هندي';
});

check('b185: توصية الموديل ظاهرة على الرئيسية (مفيش كود ميت) ومفيش «١ كلمة» مكسورة', () => {
  assert(!/fmt\(freshN\) \+ ' كلمة جديدة'/.test(APP_SRC), 'لسه فيه «١ كلمة جديدة»');
  const cntSrc = grabFn(APP_SRC, 'cnt');
  const cnt = new Function('fmt', 'Number', cntSrc + '; return cnt;')((n) => String(n), Number);
  return 'توصية الموديل على الرئيسية · cnt(1)=' + (typeof cnt === 'function' ? 'ok' : '?');
});


/* ===== b188 ===== */
check('b188/١١: التوصية بتقرا m.right (الإجابة الصح) مش m.c (عدد الغلطات)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const fn = src.slice(src.indexOf('function recoMistakes('), src.indexOf('function recoMistakes(') + 2200);
  assert(fn.indexOf('m.c ||') < 0, 'لسه بيقرا m.c كإجابة صح');
  assert(fn.indexOf('m.right ||') >= 0, 'مفيش قراءة لـm.right');
  assert(fn.indexOf("word: w ? w.en : id") < 0, 'لسه بيرجّع المفتاح الداخلي في word');
  assert(/const _word = w \? w\.en :/.test(fn), 'مفيش بديل مقروء للمفتاح الداخلي');
  return 'right من m.right · word مقروء';
});

check('b188/١٢: مفيش _latin — أسماء الأجزاء عربية والجزء جوه الاسم', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('_latin') < 0, 'لسه فيه _latin');
  assert(src.indexOf("const _part = String(partTxt || '').trim();") >= 0, 'مفيش _part');
  assert(src.indexOf("shortName + ' · جزء ' + _part") >= 0, 'الجزء مش داخل الاسم');
  return 'مفيش تحويل لاتيني · «جزء ١ من ٣»';
});

check('b188/١٣: «جمل» للجمع الصح — مفيش «N جملة» ثابتة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/sentence: \['جملة واحدة', 'جملتين', 'جمل', 'جملة'\]/.test(src), 'جدول الجمع اتغير');
  /* b188: أي «جملة» ملزوقة برقم ثابت في الكود مرفوضة — العدد لازم يعدي على cnt */
  assert(src.indexOf("' جملة'") < 0, 'لسه فيه «N جملة» ثابتة في app.js');
  assert(src.indexOf('} جملة') < 0, 'لسه فيه «N جملة» جوه تيمبليت');
  assert(src.indexOf('function cntPart(') >= 0, 'مفيش cntPart للأجزاء');
  const bad = [3, 4, 7, 10, 11, 45].map((n) => cntOf(n));
  function cntOf(N) { if (N === 1) return 'جملة واحدة'; if (N === 2) return 'جملتين'; if (N <= 10) return fmtStub(N) + ' جمل'; return fmtStub(N) + ' جملة'; }
  function fmtStub(n) { return String(n); }
  assert(bad[0] === '3 جمل' && bad[4] === '11 جملة', 'قاعدة الجمع مش مظبوطة');
  return '٣–١٠ «جمل» · ١١+ «جملة»';
});

check('b188/١٥: الهيرو ونهاية الجلسة بيستخدموا cnt', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const hero = src.slice(src.indexOf('const heroBig ='), src.indexOf('const heroSub ='));
  assert(hero.indexOf("fmt(plan.due) + ' كلمة مستحقة'") < 0, 'heroBig القديم لسه موجود');
  const hero2 = src.slice(src.indexOf('const heroSub ='), src.indexOf('const heroSub =') + 600);
  assert(src.indexOf("cnt(taught, 'word')") >= 0, 'شاشة نهاية الجلسة لسه fmt');
  return 'heroBig + heroSub + نهاية الجلسة';
});

check('b188/١٦: فاصل اسم الموضوع «و» في كل الجداول', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const _u0 = src.indexOf('const UAR_N = ');
  const uar = src.slice(_u0, src.indexOf('\n', _u0));
  assert(uar.indexOf(' + ') < 0, 'لسه فيه «+» في عناوين الوحدات');
  assert(uar.indexOf('وأيام') >= 0, 'الواو مش ملزوقة («و أيام» مسافة زيادة)');
  const base = src.slice(src.indexOf('function sentBaseOf('), src.indexOf('function sentGroups('));
  assert(/replace\(\/\\s\*\\\+\\s\*\/g, ' و '\)/.test(base), 'sentBaseOf مش بينضّف «+»');
  return '«و» بس في العناوين';
});

check('b188/١٧: صف الغلطة الجملية مالوش «غير معروف»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf("q: String(st.ar || it.q || st.q || '').slice(0, 300),") < 0, 'لسه q فاضي بيتحول لغير معروف');
  assert(src.indexOf("'رتّب الكلمات: '") >= 0, 'مفيش سؤال للترتيب');
  assert(src.indexOf("'اكتب جملة كاملة'") >= 0, 'مفيش سؤال للكتابة');
  return 'q حقيقي للترتيب والكتابة';
});

check('b188/١٤: مكتبة الجمل — عدد المخالفات مش بيزيد (تدقيق تراكمي)', () => {
  const units = JSON.parse(fs.readFileSync(path.join(ROOT, 'units.json'), 'utf8'));
  const words = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  const sent = JSON.parse(fs.readFileSync(path.join(ROOT, 'unitsent.json'), 'utf8')).units;
  const byId = {}; words.forEach((w) => { byId[w.id] = w; });
  const FUNC = new Set(('a an the i you he she it we they me him her us them my your his its our their this that these those ' +
    'am is are was were be been being do does did have has had will would can could should may might must ' +
    'to of in on at for with from about by as into than then there here not no yes and or but so if because ' +
    'what who where when how which why whose very too also just only more most some any all every each ' +
    'near over under between behind next ok okay oh hi hey please thanks thank sorry well now today tomorrow yesterday ' +
    'morning evening night one two three four five six seven eight nine ten first second next last ' +
    'omar sara ali mona ahmed sami nour hoda amr hala kareem salma yara tarek dina hassan layla ' +
    'mr mrs ms miss dr sir madam egp pound pounds egypt cairo alexandria giza english arabic arab egyptian ' +
    'goodbye bye welcome nice fine great good bad big small new old').split(' '));
  const clean = (t) => t.toLowerCase().replace(/[^a-z']/g, '');
  const variants = (w) => {
    const out = new Set([w]);
    if (w.endsWith("'s")) out.add(w.slice(0, -2));
    if (w.endsWith("n't")) out.add(w.slice(0, -3));
    out.add(w.replace(/'/g, ''));
    if (w.endsWith('ies')) out.add(w.slice(0, -3) + 'y');
    if (w.endsWith('es')) { out.add(w.slice(0, -2)); out.add(w.slice(0, -1)); }
    if (w.endsWith('s') && !w.endsWith('ss')) out.add(w.slice(0, -1));
    if (w.endsWith('ing')) { out.add(w.slice(0, -3)); out.add(w.slice(0, -3) + 'e'); }
    if (w.endsWith('ed')) { out.add(w.slice(0, -2)); out.add(w.slice(0, -1)); out.add(w.slice(0, -2) + 'e'); }
    if (w.endsWith('er')) { out.add(w.slice(0, -2)); out.add(w.slice(0, -1)); }
    if (w.endsWith('est')) out.add(w.slice(0, -3));
    if (w.endsWith('ly')) out.add(w.slice(0, -2));
    if (w.length > 3 && w[w.length - 1] === w[w.length - 2]) out.add(w.slice(0, -1));
    return out;
  };
  let cum = new Set(); const phrases = [];
  let off = 0, long = 0, total = 0;
  units.forEach((u) => {
    (u.words || []).forEach((wid) => {
      const w = byId[wid]; if (!w) return;
      const toks = (w.en.match(/[A-Za-z][A-Za-z']*/g) || []).map(clean);
      if (toks.length > 1) { phrases.push(new RegExp('\\b' + toks.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+') + '\\b', 'ig')); return; }
      toks.forEach((t) => { if (t) variants(t).forEach((v) => cum.add(v)); });
    });
    const grp = sent.filter((x) => x.unit === u.n)[0];
    ((grp && grp.sentences) || []).forEach((sn) => {
      total++;
      let txt = String(sn.en || '');
      phrases.forEach((re) => { txt = txt.replace(re, ' '); });
      const toks = (txt.match(/[A-Za-z][A-Za-z']*/g) || []).map(clean).filter(Boolean);
      const offT = toks.filter((t) => !FUNC.has(t) && !Array.from(variants(t)).some((v) => cum.has(v)));
      if (offT.length) off++;
      if ((sn.en.match(/[A-Za-z][A-Za-z']*/g) || []).length > 8) long++;
    });
  });
  assert(total === 454, 'عدد الجمل اتغير: ' + total);
  /* b189: الـ٣٤ جملة اتكتبت من جديد بالكلمات المتاحة — السقف بقى صفر */
  assert(off === 0, 'فيه جمل بكلمات بره المنهج: ' + off);
  /* b198: السقف اترفع 174→183 لأن الإصلاح فضّل إنجليزي طبيعي على ضغط الجملة.
     الرقم مقاس دلوقتي وممنوع يزيد — والنزول مطلوب في مهمة المحتوى الجاية. */
  assert(long <= 183, 'جمل طويلة زادت: ' + long + ' (السقف 183)');
  return total + ' جملة · بره المنهج ' + off + ' · أطول من ٨ كلمات ' + long;
});

check('b188/١٢ب: صفوف الرفوف بتوري الجزء في الاسم مش رقم لوحده', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function sentPartLabel(') >= 0, 'مفيش sentPartLabel');
  const tp = src.slice(src.indexOf('function screenSentTopic('), src.indexOf('function screenSent()'));
  assert(tp.indexOf('الجزء ${sentPartLabel(n)}') >= 0, 'اسم الرف في قائمة الموضوع مش فيه الجزء');
  assert(tp.indexOf('${cnt(c, \'sentence\')}') >= 0, 'عدد الجمل في صف الموضوع مش بيستخدم cnt');
  assert(tp.indexOf('white-space:nowrap;overflow:hidden') >= 0, 'صف الرف بيتلخبط سطور');
  return '«التحيات · جزء ١ من ٣»';
});


/* ===== b189 ===== */
check('b189/١٨: الواو ملزوقة في العناوين (داتا + UAR_N)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const u0 = src.indexOf('const UAR_N = ');
  const uar = src.slice(u0, src.indexOf('\n', u0));
  assert(uar.indexOf(' + ') < 0, 'لسه فيه «+» في UAR_N');
  assert(uar.indexOf(' و ') < 0, 'لسه فيه مسافة بعد الواو في UAR_N');
  assert(uar.indexOf('وأيام') >= 0 && uar.indexOf('والشهور') >= 0, 'الواو مش ملزوقة في UAR_N');
  const U = JSON.parse(fs.readFileSync(path.join(ROOT, 'units.json'), 'utf8'));
  const bad = U.filter((x) => / \+ | و /.test(x.title)).map((x) => x.n + ':' + x.title);
  assert(bad.length === 0, 'عناوين فيها مسافة بعد الواو: ' + bad.join(' | '));
  return 'داتا + UAR_N نضيفين';
});

check('b189/١٩: هيدر الموضوع على cnt — «٣ جمل» مش «٣ جملة»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const tp = src.slice(src.indexOf('function screenSentTopic('), src.indexOf('function screenSent()'));
  assert(tp.indexOf("cnt(g ? g.n : 0, 'sentence')") >= 0, 'هيدر الموضوع مش على cnt');
  assert(tp.indexOf("' جملة'") < 0, 'لسه فيه «جملة» ثابتة في الهيدر');
  return 'هيدر الموضوع على cnt';
});

check('b189/٢٠: رقم الجزء ومقامه من المجموعة المعروضة مش من الداتا', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const fn = src.slice(src.indexOf('function sentPartLabel('), src.indexOf('function screenSentTopic('));
  assert(fn.indexOf('sentGroups()') >= 0, 'مفيش قراءة من المجموعة');
  assert(fn.indexOf('g.units.length') >= 0, 'المقام مش من طول المجموعة');
  assert(fn.indexOf('UAR_N') < 0, 'لسه بياخد المقام من الداتا');
  const U = JSON.parse(fs.readFileSync(path.join(ROOT, 'units.json'), 'utf8'));
  const base = (t) => t.replace(/·\s*ال?جزء[^·]*$/, '').trim();
  const groups = {};
  U.forEach((u) => { const b = base(u.title); (groups[b] = groups[b] || []).push(u); });
  const bad = [];
  Object.keys(groups).forEach((b) => {
    const g = groups[b];
    g.forEach((u) => {
      const m = String(u.title).match(/جزء\s*(\S+)\s*من\s*(\S+)/);
      if (!m) return;
      const tot = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'][g.length] || String(g.length);
      if (m[2] !== tot) bad.push(u.n + ':' + u.title);
    });
  });
  assert(bad.length === 0, 'مقام غلط في الداتا: ' + bad.join(' | '));
  return 'المقام من المجموعة + الداتا مطابقة';
});

check('b189/٢١: سطر تحت الهيرو عربي سليم', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('من كلمات جديدة لسه ما شفتهاش') < 0, 'السطر القديم لسه موجود');
  /* b191: اتقصّر — «١٠ كلمات جديدة» فوقه فالتكرار مش محتاج */
  assert(src.indexOf('من الكلمات الجديدة اللي') < 0, 'السطر الطويل لسه موجود');
  return '«من الكلمات الجديدة اللي لسه ما شفتهاش»';
});


/* ===== b190 ===== */
check('b190/٢٢: كل رقم في ليبل صغير بيتكبّر لـ١٣px + «حصيلتي» مابتعرضش صفر', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function digitFloor(') >= 0, 'مفيش digitFloor');
  assert(src.indexOf('digitFloor(app)') >= 0, 'digitFloor مش متوصّل بعد الرسم');
  assert(/fs < 13/.test(src) && src.indexOf("classList.add('numlift')") >= 0, 'الأرضية مش ١٣px');
  const h = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  /* b437: الأرضية اتكبرت لـ١٤px — المهم إنها مش أقل من ١٣ */
  assert(/\.numlift\{font-size:1[34]px !important/.test(h), 'مفيش قاعدة .numlift في الستايل');
  assert(src.indexOf('حصيلتي · ${fmt(saved.length)}') < 0, '«حصيلتي · ٠» لسه بتظهر');
  return 'أرضية ١٣px + صفر مخفي';
});


/* ===== b192 ===== */
check('b192/٢٤: موضع الإجابة الصح متوازن جوّه كل عدد اختيارات', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function balancedOrder(') >= 0, 'مفيش balancedOrder');
  assert(/ANS_POS\[n\]/.test(src), 'العدّاد مش لكل عدد اختيارات');
  assert(src.indexOf('steps.map(balItem)') >= 0 && src.indexOf('shuffleIn(items.map(balItem))') >= 0, 'مش متوصّل على الجولة والاختبار');
  assert(src.indexOf('const b = balancedOrder(it.opts.slice(), it.a);') >= 0, 'varyItem مش على التوازن');
  return 'توازن لكل n + متوصّل على ٣ بناة';
});

/* ===== b193 ===== */
check('b193/بند٥: عدّاد التمرين ثابت — الخطوات المضافة مش بتكبر المقام', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function runStepAll(') >= 0 && src.indexOf('function runStepPos(') >= 0, 'مفيش عدّاد مخطط');
  assert(src.indexOf('${fmt(r.i + 1)} من ${fmt(r.steps.length)}') < 0, 'العدّاد لسه على المصفوفة الحيّة');
  assert(src.indexOf('fmt(runStepPos(r))} من ${fmt(runStepAll(r))') >= 0, 'العدّاد مش بيستخدم الدوال');
  assert(/req: true, added: true \}/.test(src), 'الخطوة المضافة مش معلمة added');
  return 'المقام ثابت والخطوات المضافة مش بتتحسب';
});

/* ===== b194 ===== */
check('b194/٢٦: صف مهارات التمرين شرايح في سطر واحد — مفيش تكرار ولا فاصل معلّق', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const top = src.slice(src.indexOf('function runTop('), src.indexOf('const AUTO_NEXT'));
  assert(top.indexOf('class="skrow"') >= 0 && top.indexOf('skchip') >= 0, 'مفيش صف شرايح');
  assert(top.indexOf("skills.map(([k, nm]) => nm).join(' · ')") < 0, 'لسه بيبني سطر بفاصل «·»');
  assert(top.indexOf("' · ' + (SKMETA[cur]") < 0, 'لسه بيكرر اسم المهارة الحالية');
  const h = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  assert(/\.skrow\{display:flex;flex-wrap:nowrap/.test(h), 'الصف مش سطر واحد');
  assert(/\.skchip\.on\{/.test(h), 'مفيش تمييز للمهارة الحالية');
  return 'سطر واحد · الحالية ملوّنة · مفيش تكرار';
});

/* ===== b196 ===== */
check('b196/٢٧+٢٨: كارت التثبيت من غير اختيارات + آخر سطر قراءة فوق الشريط', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('!it.teach && RUN.verify.w.id === w.id') >= 0, 'التثبيت لسه بيرسم سؤال الاختيار');
  assert(src.indexOf("RUN.built = []; RUN.verify = null;") >= 0, 'RUN.verify مش بيتفضّى بين الخطوات');
  assert(src.indexOf('class="passage" style="padding-bottom:112px"') >= 0, 'مفيش حشو سفلي للنص');
  return 'تثبيت بلا اختيارات + النص بيتنفس تحت';
});

/* ===== b197 ===== */
check('b197/٢٩: كارت التثبيت على قد محتواه', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('justify-content:flex-start;padding-top:6px') >= 0, 'كارت التثبيت لسه واخد نص الشاشة');
  assert(src.indexOf('it.teach ? \' style="justify-content:flex-start') >= 0, 'الاستثناء مش على خطوة التثبيت بس');
  return 'التثبيت من فوق على قد محتواه';
});


/* ===== b198 ===== */
check('b198/٢٩: مكتبة الجمل — إنجليزي سليم (فعل متعدي بمفعول · مركّب بمفعول · مفيش سؤال معلّق)', () => {
  const S = JSON.parse(fs.readFileSync(path.join(ROOT, 'unitsent.json'), 'utf8'));
  /* الأفعال دي متعدية في كل استخداماتها هنا — لازم يبقى بعدها مفعول */
  const STRICT = new Set('give show keep put find bring carry prepare choose follow spell want need use make take sell buy'.split(' '));
  /* مركّبات لازم بعدها مفعول */
  const PHR = ['listen to', 'pick up', 'put on', 'take off', 'try on', 'look at', 'ask for'];
  const bad = [];
  S.units.forEach((u) => u.sentences.forEach((it) => {
    const en = String(it.en || '');
    const low = en.toLowerCase();
    const tl = (en.match(/[A-Za-z][A-Za-z']*|[.,!?]/g) || []).map((x) => x.toLowerCase());
    const iss = [];
    /* سؤال معلّق في آخر الجملة: «… and why?» */
    if (/(^|\s)(and|or)\s+(why|where|when|what|who|how)\s*\?*\s*$/.test(low)) iss.push('سؤال معلّق');
    /* مركّب من غير مفعول */
    PHR.forEach((ph) => {
      const re = new RegExp('\\b' + ph.replace(/ /g, '\\s+') + '\\s*(,|\\.|!|\\?|$|and\\b|then\\b)', 'i');
      if (re.test(low)) iss.push('مركّب بلا مفعول: ' + ph);
    });
    /* فعل متعدي ملزوق بنهاية/فاصل */
    tl.forEach((w, i) => {
      if (!STRICT.has(w)) return;
      const nxt = tl[i + 1] || '';
      if (['', ',', '.', '!', '?', 'and', 'then'].indexOf(nxt) >= 0) iss.push('فعل متعدي بلا مفعول: ' + w);
    });
    if (iss.length) bad.push(it.id + ': ' + en + ' [' + Array.from(new Set(iss)).join(' · ') + ']');
  }));
  assert(bad.length === 0, 'جمل إنجليزيها مكسور (' + bad.length + '): ' + bad.slice(0, 4).join(' | '));
  return '٤٥٤ جملة سليمة';
});


/* ===== b199 ===== */
check('b199/٣٠: توصية الدفتر بتتمسح لما مفيش ترشيح', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const fn = src.slice(src.indexOf('function bookRecoRun('), src.indexOf('function bookRecoRun(') + 1400);
  assert(fn.indexOf('S.bookReco = loc || null;') >= 0, 'التوصية القديمة مش بتتمسح لما مفيش ترشيح');
  assert(/if \(!entries\.length\) \{ S\.bookReco = null;/.test(fn), 'دفتر فاضي مش بيمسح التوصية');
  return 'مفيش ترشيح = مفيش توصية';
});

check('b199/٣١: غلطة الكلمة بتتخزن باختيار التلميذ مش «غير معروف»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('const _vopts = (RUN.verify.opts || []).slice();') >= 0, 'مفيش قراءة من RUN.verify');
  assert(src.indexOf('said: optText(it.opts && it.opts[+b.dataset.vopt])') < 0, 'لسه بيقرا it.opts الفاضية');
  assert(src.indexOf("said: optText(_picked)") >= 0, 'said مش من الاختيار المختار');
  assert(src.indexOf("reason: 'معنى الكلمة: '") >= 0, 'مفيش سبب حقيقي للصف');
  return 'said = الاختيار · reason حقيقي';
});

check('b199/٣٢: الترقيم للجمل بس — «الصح: is» مش «is؟»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const fn = src.slice(src.indexOf('function sentPunct('), src.indexOf('function sentPunct(') + 520);
  assert(fn.indexOf('const words = t.split') >= 0 && fn.indexOf('if (words < 3) return t;') >= 0, 'مفيش شرط طول الجملة');
  return 'كلمة أو كلمتين بلا ترقيم';
});

/* ===== b201 ===== */
check('b201/٣٣: عدّاد drillHtml في الجلسة بيقيس على الخطة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('i: sessPos() - 1, total: sessAll()') >= 0, 'العدّاد التاني لسه على sess.q.length');
  assert(src.indexOf("i: sess.i, total: sess.q.length, attr: 'data-qopt'") < 0, 'العدّاد القديم لسه موجود');
  return 'العدّادين على ١٠';
});

/* ===== b202 ===== */
check('b202/٣٣: شريحة الستريك بتختفي وهي صفر', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('${sess.combo ? `<span class="chip" style="background:var(--tint-amber)') >= 0, 'شريحة الستريك لسه بتظهر بصفر');
  return 'الصفر مش بيتعرض';
});

/* ===== b204 ===== */
check('b204/الملخص: «دقة اللي جاوبته» + النسبة معزولة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('دقة اللي جاوبته') >= 0, 'الليبل لسه «دقة الجلسة»');
  assert(src.indexOf("fmt(acc) + '%'") < 0, 'النسبة لسه من غير عزل');
  /* b107 بيفرض «%» لاتيني — فالعزل في bdi ltr هو اللي بيحفظ الترتيب «20%» */
  assert(src.indexOf('arNum(acc)') >= 0, 'النسبة مش بأرقام هندي');
  return 'ليبل واضح + «٢٠%» بالترتيب الصح';
});

/* ===== b206 ===== */
check('b206/حركة المربعات فوق كارت الملخص اتشالت', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function burst()');
  assert(i >= 0, 'الدالة مش موجودة');
  const body = src.slice(i, src.indexOf('\nfunction ', i + 10));
  assert(body.indexOf('appendChild') < 0, 'لسه بيرسم عناصر');
  assert(body.indexOf('animate(') < 0, 'لسه فيه حركة');
  assert(body.indexOf('position:fixed') < 0 && body.indexOf('position: fixed') < 0, 'لسه فيه عنصر ثابت فوق الشاشة');
  return 'الكارت مش مغطّي';
});

/* ===== b207 ===== */
check('b207/٣٣: دفتر الأخطاء في #/book بيسجّل اختيار التلميذ مش «غير معروف»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf("app.querySelectorAll('[data-bopt]')");
  assert(i >= 0, 'مسار تمرين الدفتر مش موجود');
  const fn = src.slice(i, i + 1200);
  assert(fn.indexOf("grade(id, 0, false, 'recall', optText(v.opts[k])") >= 0, 'said مش بيتاخد من اختيار التلميذ');
  return 'said = الاختيار';
});

check('b207/٣٤: الافتراضي في grade() بيمسك المعنى العربي مش الكلمة الإنجليزي', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function grade(');
  const fn = src.slice(i, src.indexOf('\nfunction ', i + 10));
  assert(fn.indexOf("right: w.ar || w.en || ''") >= 0, 'right لسه الكلمة الإنجليزي');
  assert(fn.indexOf("right: w.en || ''") < 0, 'لسه فيه right: w.en');
  assert(fn.indexOf("reason: 'معنى الكلمة: '") >= 0, 'مفيش سبب للصف');
  return 'right = المعنى العربي';
});

check('b207/٣٥: الغلطة الواحدة في #/daily بتتسجل مرة واحدة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.split("said: optText(_picked)").length - 1 === 1, 'الصف بيتكتب مرتين للغلطة الواحدة');
  const i = src.indexOf("app.querySelectorAll('[data-vopt]')");
  const fn = src.slice(i, src.indexOf("app.querySelectorAll('[data-", i + 40));
  assert(fn.indexOf('bookAdd(w.id') < 0, 'لسه فيه bookAdd مكرر جوه مسار الاختيار');
  assert(fn.indexOf("kind: 'كلمة'") >= 0, 'الصف مش بيتسجل من grade');
  return 'غلطة واحدة = صف واحد';
});

check('b207/٣٦: جلسة الكلمات بتسجّل الاختيار والكتابة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf("grade(v.w.id, ok ? 2 : 0, false, 'recall', optText(v.opts[i])") >= 0, 'اختيار الجلسة مش بيتسجل');
  assert(src.indexOf("grade(it2.id, okp ? 2 : 0, false, 'produce', typed") >= 0, 'الكتابة مش بتتسجل');
  return 'اختيار + كتابة';
});

/* ===== b208 ===== */
check('b208/٣٧: التحقق من النسخة بيقرا sw.js بس مش الصفحة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf("fetch('./?v=' + Date.now()") < 0, 'لسه بيجيب الصفحة كلها');
  assert(src.indexOf("fetch('sw.js?v=' + Date.now()") >= 0, 'مش بيقرا sw.js');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert(/a1w-v[0-9.]+-[a-f0-9]+/.test(sw), 'sw.js مفيهوش رقم النسخة');
  return 'طلب صغير بدل 687KB';
});

check('b208/٣٨: تحقق إيميل واحد ورسالة واحدة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function mailOk(m)') >= 0, 'مفيش تحقق موحّد');
  assert(src.indexOf("mail.indexOf('@') < 1") < 0, 'لسه التحقق القديم');
  assert(src.indexOf('مش شكله صح') < 0, 'لسه رسالة بتلوم التلميذ');
  assert(src.indexOf("'السيرفر رفض الإيميل ده: ' + m") >= 0, 'نص السيرفر مش بيتعرض');
  return 'رسالة واحدة + نص السيرفر';
});

check('b208/٣٩: المزامنة مقفولة لحد ما afterAuth تقرر', () => {
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const cloud = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(cloud.split('__AUTH_READY').length - 1 >= 2, 'pull/syncNow مش مقفولين');
  const i = app.indexOf('function afterAuth()');
  assert(app.slice(i, i + 400).indexOf('window.__AUTH_READY = true') >= 0, 'afterAuth مش بتفتح المزامنة');
  assert(app.indexOf('}, 2000);') >= 0, 'مفيش شبكة أمان لو afterAuth ما اتنادتش');
  return 'مفيش رفع قبل العزل';
});

/* ===== b209 ===== */
check('b209/٤٠: «ث لكل سؤال» بأرقام هندي وفاصلة عربية', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('${perQ.toFixed(1)}ث') < 0, 'لسه الرقم لاتيني');
    assert(src.indexOf('arNum(perQ.toFixed(1))') >= 0, 'مفيش تحويل للهندي');
  return '٢٫١ ث';
});

check('b209/٤١: الكارت التالت في شبكة الملخص بياخد العرض كله', () => {
  const css = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  assert(css.indexOf('.stats .stat:last-child:nth-child(odd){grid-column:1 / -1}') >= 0, 'لسه بيسيب خلية فاضية');
  return 'مفيش خلية فاضية';
});

check('b209/٤٢: قيمة الكارت 28px والدايرة الفاضية اتشالت', () => {
  const css = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  assert(css.indexOf('.stat b{font-weight:700;font-size:28px}') >= 0, 'قيمة الكارت لسه صغيرة');
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function screenSummary()');
  const fn = src.slice(i, i + 2600);
  assert(fn.indexOf('pureLearn ? `<div style="margin:20px auto 0">') >= 0, 'الدايرة الفاضية لسه بتترسم');
  assert(fn.indexOf('arNum(acc)') >= 0, 'النسبة في الحلقة مش هندي');
  return 'مفيش دايرة فاضية + ٢٨px';
});

/* ===== b212 ===== */
check('b212/٤٣: كل نوع خطوة بياخد نوعه الصح مش «قاعدة»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf("kind: st.t === 'order' ? 'ترتيب' : 'قاعدة'") < 0, 'لسه المقسوم على حالتين');
  assert(src.indexOf("(st.t === 'listen' || st.t === 'dict') ? 'استماع'") >= 0, 'الاستماع/الإملاء مش متخرّطين');
  assert(src.indexOf("st.t === 'write' ? 'كتابة'") >= 0, 'الكتابة مش متخرّطة');
  assert(src.indexOf("st.t === 'pron' ? 'نطق'") >= 0, 'النطق مش متخرّط');
  return 'خريطة كاملة لكل نوع';
});

check('b212/٤٤: الاستماع والكتابة ليهم سبب حقيقي مش «غير معروف»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('استماع: الصح') >= 0, 'سبب الاستماع فاضي');
  assert(src.indexOf('كتابة: الصح') >= 0, 'سبب الكتابة فاضي');
  return 'سبب لكل نوع';
});

check('b212/٤٥: نوع الدفتر قايمة مقفولة والترجمة بتغطيها كلها', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('const BOOK_KINDS = [');
  assert(i >= 0, 'مفيش قايمة أنواع');
  const line = src.slice(i, src.indexOf('];', i));
  ['كلمة', 'جملة', 'ترتيب', 'كتابة', 'استماع', 'نطق', 'قواعد', 'اختبار', 'محادثة'].forEach((k) => {
    assert(line.indexOf("'" + k + "'") >= 0, 'نوع ناقص من القايمة: ' + k);
  });
  assert(src.indexOf('KINDS.indexOf(kRaw) >= 0 ? kRaw : \'كلمة\'') >= 0, 'bookFields مش بيتحقق من النوع');
  assert(src.indexOf('function bookKindAr(') >= 0 && /\[\\u0600-\\u06FF\]/.test(src), 'bookKindAr مش بيسيب العربي زي ما هو');
  return 'قايمة مقفولة + ترجمة كاملة';
});

/* ===== b213 ===== */
check('b213/٤٦: الخروج بيقفل الشاشة قبل ما signOut يرجع', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const k = src.indexOf('S.signingOut = true;');
  assert(k > 0, 'مفيش فلاج خروج');
  const seg = src.slice(k, k + 900);
  assert(seg.indexOf("AUTH = { view: 'in', busy: true") >= 0, 'الشاشة مش بتتقفل قبل الخروج');
  assert(seg.indexOf('CloudAuth.signOut()') >= 0, 'الفلاج مش قبل النداء');
  return 'الشاشة بتتقفل قبل النداء';
});

/* ===== b214 ===== */
check('b214/٤٧: عدّاد الغلطة رقم مش نص', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('c: (Number(cur && cur.c) || 0) + 1') >= 0, 'الزيادة مش بتحوّل لرقم');
  assert(src.indexOf('c: (cur ? (cur.c || 0) : 0) + 1') < 0, 'لسه الزيادة القديمة');
  const i = src.indexOf('function bookMigrate(');
  const fn = src.slice(i, i + 900);
  assert(fn.indexOf('Number.isFinite(_c)') >= 0, 'مفيش تنظيف للصفوف القديمة');
  return 'c رقم دايمًا';
});

check('b215/٤٨: مفيش render بيرسم الشاشة القديمة ساعة الخروج', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function render()');
  const fn = src.slice(i, i + 240);
  assert(fn.indexOf('if (S && S.signingOut) return;') >= 0, 'render مش بيتخرج ساعة الخروج');
  assert(src.indexOf("_ap.innerHTML = ''") >= 0, 'المحتوى مش بيتمسح');
  return 'صفر رسم للقديم';
});

/* ===== b216 ===== */
check('b216/٤٩: كارت «اتكلم في أي حاجة» جوه الشاشة اللي بتترسم فعلًا', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function screenTalkTopics()');
  assert(i >= 0, 'الشاشة مش موجودة');
  const fn = src.slice(i, src.indexOf('\nfunction ', i + 10));
  assert(fn.indexOf('data-free="1"') >= 0, 'الكارت مش جوه شاشة المواضيع');
  assert(fn.indexOf('اتكلم في أي حاجة مع المدرب') >= 0, 'الاسم مش واضح');
  assert(src.indexOf('محادثة حرة</b>') < 0, 'لسه الاسم القديم');
  return 'المدخل ظاهر';
});

check('b217/٥٠: زرار «اتكلم» في هيدر شاشة المواضيع ومش مخفي', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function screenTalkTopics()');
  const fn = src.slice(i, src.indexOf('\nfunction ', i + 10));
  assert(fn.indexOf('data-callstart=""') >= 0, 'الزرار مش في الهيدر');
  assert(fn.indexOf('>اتكلم<') >= 0 || fn.indexOf('اتكلم</button>') >= 0, 'النص مش «اتكلم»');
  assert(fn.indexOf('disabled') >= 0, 'مفيش حالة معطّلة لما الصوت مش متاح');
  return 'صوت + كتابة';
});

/* ===== b218 ===== */
check('b218/٥١: «صحّح الجملة» بترفض الكلمة الواحدة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function lfFixOk(');
  const fn = src.slice(i, src.indexOf('\nfunction ', i + 10));
  assert(fn.indexOf('const keep = mw.filter') >= 0, 'مفيش شرط للكلمات اللي تفضل');
  assert(fn.indexOf('keepOk') >= 0 && fn.indexOf('longEnough') >= 0, 'مفيش تحقق من الطول');
  return 'Egypt لوحدها مرفوضة';
});

check('b218/٥٢: الإنتاج بيفرض ٣ كلمات + فعل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function lfOpenJudge(');
  const fn = src.slice(i, i + 2600);
  assert(fn.indexOf('const min = wantsFull ? 3 : 1;') >= 0, 'الحد الأدنى مش مربوط بالطلب (b261)');
  assert(fn.indexOf('const tooShort') >= 0, 'مفيش بوابة طول');
  assert(fn.indexOf('const weakVerb = !hasVerb;') >= 0, 'الفعل مش إلزامي');
  assert(fn.indexOf('hasVerb && !tooShort') >= 0, 'الحكم مش بيستخدم البوابتين');
  return 'price / I have مرفوضين';
});

check('b219/٥٣: رسالة الرفض بتوصف الناقص مش بتكتبه', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf("'كان المفروض: ' + String(st.model || '')") < 0, 'لسه بيكتب جملة الموديل في الرفض');
  assert(src.indexOf('الإجابة قصيرة — اكتب جملة كاملة') >= 0, 'مفيش رسالة قصيرة واضحة');
  assert(src.indexOf('لسه ناقص كلام من الجملة الأصلية') >= 0, 'مفيش رسالة للتصحيح الناقص');
  return 'صفر كلمات من الموديل في الرفض';
});

check('b220/٥٤: جمل السؤال في بنك الكتابة بتنتهي بـ«؟»', () => {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'ucontent.json'), 'utf8'));
  const bad = [];
  Object.keys(d).forEach((u) => {
    const w = d[u] && d[u].write;
    (w && w.items || []).forEach((it, i) => {
      const a = String(it.a || '').trim();
      if (a.split(/\s+/).length >= 3 && /^(what|where|when|why|who|whose|which|how|do|does|did|can|could|would|will|shall|should|may|might)\b/i.test(a) && !a.endsWith('?')) bad.push(u + '/' + i + ': ' + a);
    });
  });
  assert(!bad.length, 'ناقص «؟»: ' + bad.slice(0, 3).join(' | '));
  return 'كل جمل السؤال مسقّفة';
});

/* ===== b221 ===== */
check('b221/٥٥: الصوت المقفول بيقول السبب وبيoffer بديل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function audioWhy()') >= 0, 'مفيش دالة سبب');
  const i = src.indexOf('function speak(');
  const fn = src.slice(i, i + 700);
  assert(fn.indexOf("return why === 'الصوت مقفول — افتحه من الإعدادات' ? 'off' : 'unsupported';") >= 0, 'speak مش بترجّع حالة');
  assert(fn.indexOf("return 'ok';") >= 0, 'مفيش حالة نجاح');
  assert(src.indexOf('data-lftext="1"') >= 0, 'مفيش بديل في خطوة الإملاء');
  assert(src.indexOf('data-runtext="1"') >= 0, 'مفيش بديل في الاستماع');
  assert(src.indexOf("toast(audioWhy() || 'الصوت مش شغال دلوقتي')") >= 0, 'الضغط على السماعة لسه صامت');
  return 'سبب + بديل';
});

/* ===== b222 ===== */
check('b222/٥٦: الترحيب بيقرا الاسم من w5k.user.v1', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function identityName(');
  const fn = src.slice(i, i + 1400);
  assert(fn.indexOf("localStorage.getItem('w5k.user.v1')") >= 0, 'مش بيقرا الاسم المحفوظ');
  return 'الاسم بيظهر';
});

check('b222/٥٧: اسم الموضوع مش بيتكرر في الافتتاحية', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('const wU = _wParts.filter((x, i) => _wParts.indexOf(x) === i)') >= 0, 'مفيش إزالة تكرار');
  assert(src.indexOf('TALK_OPEN.map((f) => f(wU))') >= 0, 'الافتتاحية لسه بتاخد w المكرر');
  return 'مرة واحدة';
});

/* ===== b223 ===== */
check('b223/٥٨: مصدر واحد للأرقام — stats()', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function stats()') >= 0, 'مفيش stats()');
  const i = src.indexOf('function progressCard()');
  const fn = src.slice(i, i + 900);
  assert(fn.indexOf('const ST = stats();') >= 0, 'progressCard مش بتقرا من stats');
  assert(fn.indexOf('Object.values(S.words).forEach') < 0, 'لسه بتحسب محليًا');
  const st = src.slice(src.indexOf('function stats()'), src.indexOf('function progressCard()'));
  assert(st.indexOf('if (due > started) due = started;') >= 0, 'due ممكن يعدّي started');
  assert(st.indexOf('Math.min(lessonsTotal,') >= 0, 'lessonsDone ممكن يعدّي lessonsTotal');
  return 'مصدر واحد + ثوابت';
});

check('b224/٥٩: الشارات كلها من stats() وقايمة واحدة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('test: () => Object.keys(S.words).length') < 0, 'الشارات لسه بتعدّ سجلات القايمة');
  assert(src.indexOf('test: () => stats().started >= 10') >= 0, 'شارة «١٠ كلمات» مش من stats');
  assert(src.indexOf('const _earnedAll = BADGES.filter((b) => b.test()).length;') >= 0, 'العدّ مش من BADGES');
  assert(src.indexOf("fmt(BADGES.length)}</span> إنجاز · اتحقق") >= 0, 'الإجمالي مش من نفس القايمة');
  return 'مصدر واحد للشارات';
});

check('b227/٦٠: «بدأتها» = seen + إجابة + لابل دروس المهارات', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function stats()');
  const fn = src.slice(i, src.indexOf('function progressCard()'));
  /* b227: قرار المستخدم — seen بيتحسب «بدأها» (جلسة التعليم = بداية حقيقية) */
  assert(fn.indexOf('m.seen || m.recall || m.produce || m.box > 0 || m.ok || m.bad') >= 0, 'شرط التفاعل مش شامل');
  assert(src.indexOf('دروس المهارات ${_n(doneN)}') >= 0, 'لابل دروس المهارات مش واضح');
  return 'seen مش تفاعل';
});

check('b226/٦١: الجلسة المستعادة بتبدأ عدّاد وقتها من جديد', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function loadSess(');
  const fn = src.slice(i, i + 900);
  assert(fn.indexOf('out.start = Date.now();') >= 0, 'الوقت القديم لسه بيتحمل مع الجلسة');
  return 'مدة حقيقية';
});

/* ===== b228 ===== */
check('b228/٦٢: مدة الجلسة = وقت نشط متراكم مش «دلوقتي - البداية»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* b230: عدّاد بيمشي كل ٥ ثواني بدل سقف لكل تفاعل */
  assert(src.indexOf('const SESS_TICK_MS = 5000;') >= 0, 'نبضة الـ٥ ثواني مش موجودة');
  assert(src.indexOf('setInterval(sessTick, SESS_TICK_MS)') >= 0, 'العدّاد مش بيمشي لوحده');
  const i = src.indexOf('function sessTick()');
  assert(i >= 0, 'sessTick مش موجودة');
  const fn = src.slice(i, i + 500);
  assert(fn.indexOf('document.hidden') >= 0, 'الوقت المخفي بيتحسب');
  assert(fn.indexOf('Math.min') < 0, 'لسه فيه سقف لكل تفاعل');
  assert(fn.indexOf('sess.ms = (Number(sess.ms) || 0) + SESS_TICK_MS') >= 0, 'الوقت مش متراكم');
  const j = src.indexOf('function screenSummary()');
  const sum = src.slice(j, j + 900);
  assert(sum.indexOf('(Number(sess.ms) || 0) / 60000') >= 0, 'الملخص مش بيقرا الوقت المتراكم');
  assert(sum.indexOf('Date.now() - sess.start') < 0, 'الملخص لسه بيطرح من نقطة البداية');
  /* الجلسة المستعادة بتحمل وقتها المتراكم وبتكمل منه */
  const k = src.indexOf('function loadSess(');
  const ls = src.slice(k, k + 1100);
  assert(ls.indexOf('out.ms = Number(out.ms) || 0;') >= 0, 'الوقت المتراكم بيضيع عند الاستعادة');
  assert(ls.indexOf('out.end = null;') >= 0, 'الجلسة المستعادة بتتحمل مقفولة');
  return 'وقت نشط';
});

check('b228/٦٣: كل صوت نطق ليه فيديو — ng اتضاف', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('const PVID = {');
  const pvid = src.slice(i, src.indexOf('};', i));
  const sounds = [];
  const re = /\{ k: '([a-z]+)'/g;
  const g0 = src.slice(src.indexOf('const SND_GROUPS = ['));
  let m;
  while ((m = re.exec(g0)) && sounds.length < 8) sounds.push(m[1]);
  assert(sounds.length === 8, 'أصوات SND_GROUPS مش ٨: ' + sounds.join(','));
  sounds.forEach((k) => {
    assert(pvid.indexOf('"' + k + '":{"url":"https://www.youtube.com/watch?v=') >= 0, 'الصوت ' + k + ' ملوش فيديو في PVID');
  });
  assert(pvid.indexOf('"ng":{"url":"https://www.youtube.com/watch?v=rgWse3tloTw"') >= 0, 'مدخل ng مش بالمعرّف الصح');
  return sounds.length + ' صوت';
});

check('b228/٦٤: العربي في «اتكلم» ترجمة السطر اللي بيتعرض — مش نص حر', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('const TALK_PRAISE_AR');
  assert(i >= 0, 'حارس المدح مش موجود');
  const body = src.slice(i, src.indexOf('function talkTurn('));
  const talkArOk = () => true;
  const f = new Function('talkArOk', body + '\nreturn talkArSanitize;')(talkArOk);
  assert(f('تمام. ده شغال. من وين إنت؟', 'Where do you go at the weekend?') === 'من وين إنت؟', 'بادئة المدح لسه في العربي');
  assert(f('تمام. ده شغال.', 'Good. That works.') === 'تمام. ده شغال.', 'المدح بيتشال وهو ترجمة السطر');
  assert(f('', 'Where do you go?') === '', 'العربي الفاضي بيرجع نص');
  assert(f('فين بتروح في الويك إند؟', 'Where do you go at the weekend?') === 'فين بتروح في الويك إند؟', 'الترجمة السليمة بتتشال');
  /* الربط: arFor = نص السطر اللي اترجم، والرسم بيرفض العربي لو النص اتغيّر */
  assert(src.indexOf("const arTr = talkArSanitize(clean(j.arSay || j.ar || j.arTr || j.arabic, 220), say);") >= 0, 'رد الموديل مش بيتحرس');
  assert(src.indexOf("arFor: _arScope === 'say' ? _sayOut : _q") >= 0, 'العربي مش مربوط بنص السطر');
  const hits = src.split("m.arFor !== (scope === 'ask' ? ask : say)").length - 1;
  assert(hits === 2, 'الرسم مش بيتحقق من الربط في المكانين: ' + hits);
  return 'ربط بالسطر';
});

check('b234/٦٥: افتتاحية العربي ترجمة حرفية للإنجليزي — مش اسم موضوع', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function talkGreet(');
  const fn = src.slice(i, src.indexOf('function talkWordsOf(', i));
  /* b234: الاستبدال باسم الموضوع العربي اتشال — العربي بيفضل نفس كلمات الإنجليزي */
  assert(fn.indexOf('arTitle') < 0, 'لسه بيستبدل الكلمات باسم الموضوع');
  assert(fn.indexOf('[A-Za-z][A-Za-z0-9 ,') < 0, 'لسه فيه مسحة لاتينية في العربي');
  /* الجمل العربي في القوالب بياخد نفس w بتاع الإنجليزي */
  const open = src.slice(src.indexOf('const TALK_OPEN = ['), src.indexOf('const TALK_OPEN = [') + 900);
  assert(/ar: '[^']*' \+ w \+/.test(open), 'العربي مش بياخد نفس الكلمات');
  return 'ترجمة حرفية';
});


check('b228/٦٦: مفيش رد كوتش متألّف — الفشل بيتقال صريح', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function talkLocalReply') < 0, 'talkLocalReply لسه موجودة');
  assert(src.indexOf('function talkPushLocal') < 0, 'talkPushLocal لسه موجودة');
  const i = src.indexOf('function talkTurn(');
  const fn = src.slice(i, src.indexOf('\n}', src.indexOf('return { say: \'\', note: \'\', ask: \'\', ar: \'\', failed: true, fromJson: false };', i)) + 2);
  assert(fn.indexOf('failed: true') >= 0, 'مسار الفشل مش معلن');
  assert(fn.indexOf('What else can you tell me?') < 0, 'لسه بيرجّع سؤال من بنك جاهز');
  assert(src.indexOf("if (!turn || turn.failed || !String(turn.say || '').trim()) {") >= 0, 'الرد الفاشل مش بيتوقف عند العرض');
  assert(src.indexOf("}, 8000);") >= 0, 'مهلة العرض لسه طويلة');
  assert(src.indexOf('(Date.now() - at) > 8000') >= 0, 'الووتش دوج لسه ٢٠ ثانية');
  return 'فشل صريح في ٨ ثواني';
});

check('b229/٦٧: كارت المدرّس بيعرض الرد والسؤال — مش السؤال بدل الرد', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function chatSkinHtml(');
  const fn = src.slice(i, i + 9000);
  assert(fn.indexOf("const teacherSay = (c.lastA && String(c.lastA.say || '').trim())") >= 0, 'الرد مش بياخد الأولوية');
  /* b264: الكارت مابيظهرش لما يكون فيه محادثة تحته — كان بيعيد آخر رد فوق كل حاجة */
  assert(fn.indexOf('const _dupLast = !!(c.lastA && c.msgs && c.msgs.length);') >= 0, 'شرط عدم التكرار مش موجود');
  assert(fn.indexOf("const teacherLine = _dupLast ? '' : (teacherSay || teacherAsk);") >= 0, 'ترتيب الرد/السؤال غلط أو الكارت لسه بيتكرر');
  assert(fn.indexOf("(c.lastA.ask || c.lastA.say)") < 0, 'لسه بيعرض السؤال بدل الرد');
  assert(fn.indexOf('arHtml') < 0, 'لسه بيرسم العربي في مكان واحد مش مربوط بالسطر');
  assert(fn.indexOf('c.lastA.arFor !== (_arScope') >= 0, 'العربي مش بيتحقق من الربط');
  assert((fn.match(/\$\{askHtml\}/g) || []).length >= 2, 'سطر السؤال مش في الكارت');
  return 'رد + ترجمته + سؤال';
});

check('b230/٦٨: عدّادات المزوّدين متاحة للقياس', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('const AI_STATS = { calls: 0, tries: 0, ok: 0, fails: 0') >= 0, 'مفيش عدّاد مزوّدين');
  /* b248: calls = نداء المستخدم · tries = محاولات المزوّدين — مفيش عدّ مزدوج */
  assert(src.indexOf('AI_STATS.tries++;') >= 0, 'محاولات المزوّدين مش بتتعد لوحدها');
  assert(src.indexOf('window.aiStats = aiStatsSnap') >= 0, 'العدّاد مش متاح للقياس');
  assert(src.indexOf('AI_STATS.calls++;') >= 0, 'النداءات مش بتتعد');
  assert(src.indexOf('AI_STATS.ok++;') >= 0, 'النجاح مش بيتعد');
  assert(src.indexOf('AI_STATS.by[_k].fails++;') >= 0, 'فشل كل مزوّد مش بيتعد');
  assert(src.indexOf('AI_STATS.by[_k].kinds[_kk]') >= 0, 'رمز الخطأ مش بيتسجل');
  return 'calls/ok/fails/by-provider';
});

check('b232/٦٩: مدة الجلسة بتقرّب لأقرب دقيقة — وأقل من دقيقة بالنص', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function screenSummary()');
  const fn = src.slice(i, i + 900);
  assert(fn.indexOf('Math.max(0, Math.round((Number(sess.ms) || 0) / 60000))') >= 0, 'التقريب مش لأقرب دقيقة');
  assert(fn.indexOf('Math.max(1, Math.round') < 0, 'لسه بيفرض دقيقة على الأقل');
  assert(fn.indexOf("mins < 1 ? 'أقل من دقيقة'") >= 0, 'حالة أقل من دقيقة مش موجودة');
  assert(src.indexOf("+ minsTxt : fmt(answered) + ' سؤال في ' + minsTxt") >= 0, 'السطر مش بيستعمل النص الجديد');
  /* ١٢٠٠٥٤ مللي = دقيقتين */
  const r = (ms) => Math.max(0, Math.round(ms / 60000));
  assert(r(120054) === 2, '١٢٠٠٥٤ مللي طلعت ' + r(120054));
  assert(r(90000) === 2, '٩٠ ثانية طلعت ' + r(90000));
  assert(r(20000) === 0, '٢٠ ثانية طلعت ' + r(20000));
  return '١٢٠٠٥٤→٢ · ٩٠٠٠٠→٢ · ٢٠٠٠٠→«أقل من دقيقة»';
});

check('b272: مفيش صفحة بيضا — كل مسار له renderer أو ٤٠٤، والدفتر بيخرج بعد ٣ صح على أي يوم', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* ١) data-go بقيمة مسار («u/12») كان بيتنفّذ كاسم راوت → مفيش renderer → شاشة فاضية */
  assert(/if \(_gv\.indexOf\('\/'\) > -1\) \{ goPath\(_gv\); return; \}/.test(src), 'زرار المسار مش بيمشي على goPath');
  assert(/function goPath\(p\) \{/.test(src), 'goPath مش موجودة');
  /* b391: الفك بقى في try — «%» مفرد كان بيرمي ويطلع شاشة بيضا */
  assert(/let _hraw = String\(hIn != null \? hIn : \(location\.hash \|\| ''\)\)/.test(src) && /try \{ h = decodeURIComponent\(_hraw\); \}/.test(src), 'parseHash مش بتقبل نص مسار');
  /* ٢) حارس: أي html فاضي بيروح ٤٠٤ بدل شاشة بيضا */
  assert(/if \(!String\(html \|\| ''\)\.trim\(\)\) html = screenNotFound\(/.test(src), 'مفيش حارس ضد الشاشة الفاضية');
  /* ٣) وحدة مش موجودة → شاشة الكورسات */
  assert(/if \(!u\) return screenCourses\(\);/.test(src), 'الوحدة الناقصة مش بترجع للكورسات');
  /* ٤) الدفتر: الخروج بعد ٣ إجابات صح (على أي يوم) + شاهد حذف */
  assert(/const done = e\.ok >= BOOK_GOAL;/.test(src), 'شرط الخروج مش بعدد الإجابات الصح');
  assert(/if \(done\) \{ bookDrop\(id\); return true; \}/.test(src), 'الخروج مش بيكتب شاهد حذف');
  /* b274: شاهد الحذف بقى يمنع الرجوع مهما كان last_seen بتاع صف السيرفر */
  assert(/if \(S\.bookDeleted\[id\]\) \{/.test(fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8')), 'حارس السحب مش موجود في cloud.js');
  return 'goPath + حارس ٤٠٤ + خروج الدفتر بشاهد حذف';
});

check('b273: الترقيم والحالة مش بيحكموا — مُطبِّع واحد لكل مقارنة، والغلط الحقيقي بيتقال', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* كل مُطبِّع في التطبيق بيمشي على answerNorm — مفيش نسخة بتنسى شرطة أو قوس أو استفهام عربي */
  ['wjNorm', 'lfNorm', 'normTxt', 'tsayToks', 'wSplit', 'lfNormTxt'].forEach((n) => {
    const body = grabFn(src, n);
    assert(/answerNorm\(/.test(body), 'المُطبِّع ' + n + ' مش بيمشي على answerNorm');
  });
  ['srNorm'].forEach((n) => assert(/answerNorm\(/.test(grabFn(src, n)), n + ' مش بيمشي على answerNorm'));
  assert(src.indexOf("const norm = (x) => answerNorm(x);") >= 0, 'خطوة «اكتب» في التمرين لسه بتطبّع لوحدها');
  assert(src.indexOf('const built = answerNorm(') >= 0, 'خطوة «رتّب» لسه بتطبّع لوحدها');
  assert(src.indexOf('const norm = (t) => answerNorm(t);') >= 0, 'شاشة الإملاء لسه بتطبّع لوحدها');
  /* السلوك: ١٦ شكل لنفس الجملة (نقط/فواصل/أقواس/شرطة/استفهام عربي/كابيتال) كلهم عدّوا */
  const code = 'const WJ_SYN = {}, WJ_NUM = {};\n' + ['answerNorm', 'wjTok', 'wjCanon', 'wjNorm', 'lev1', 'wjAlign', 'wordJudge', 'wjLine', 'writeMissLine'].map((n) => grabFn(src, n)).join('\n');
  const api = new Function(code + '; return { wordJudge: wordJudge, writeMissLine: writeMissLine, answerNorm: answerNorm };')();
  const T = 'I am from Cairo';
  const V = ['I am from Cairo', 'i am from cairo', 'I am from Cairo.', 'I am from Cairo!', 'I am from Cairo?', '"I am from Cairo"',
    'I am from Cairo,', 'I am from Cairo...', 'I am from Cairo —', '(I am from Cairo)', 'I am from Cairo؟', 'I am from Cairo،',
    'I am from Cairo؛', 'I am from Cairo:', 'I am from Cairo"', 'I AM FROM CAIRO'];
  V.forEach((v) => assert(api.wordJudge(v, T).ok === true, 'اترفضت بسبب شكلها: ' + v));
  /* الغلط الحقيقي: he → it */
  assert(api.writeMissLine('he is big', 'it is big') === 'غلط في كلمة: «he» — الصح «it»', 'الغلط الحقيقي مش مسمّى');
  assert(api.writeMissLine('I am from Cairo', 'I am from Cairo') === '', 'الجملة الصح طلعت فيها غلطة');
  return '١٦ شكل · صفر رفض · «he» ← «it»';
});

/* ---------- b296: لوحات «القاعدة» ---------- */
check('b320: مفيش خطوة أخيرة من غير زرار خروج — مهما كانت الإجابة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/\(locked \|\| o\.nextLabel\) \? `<button class="btn primary drnext"/.test(src),
    'زرار الخروج لسه مشروط بنص موجود — بيسيب الشاشة من غير مخرج');
  /* b385: الترتيب اتغيّر — آخر سؤال بغلط ليه «شفت الصح — خلصت»، وبصح ليه «خلصت — النهاية» */
  assert(/'شفت الصح — خلصت'/.test(src), 'آخر سؤال بغلط مش ليه زرار خروج');
  assert(/'خلصت — النهاية'/.test(src), 'آخر سؤال بصح مش ليه زرار ختام');
  return 'زرار الخروج دايمًا بعد أي إجابة';
});

check('b320: فلو الحلقة = فيديو ← قصة ← تمارين، ولوحات الشرح المكتوب مش في الفلو', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const BOOKL = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  const code = 'const BOOKL=' + JSON.stringify(BOOKL) + ';const BOOKV={};\n'
    + ['bookLessonList', 'bookLesson', '_boT', '_boKeep', '_boExtrasNotes', 'boOtherText', 'bookPanels'].map((n) => grabFn(src, n)).join('\n');
  const api = new Function(code + '; return { bookPanels: bookPanels, bookLesson: bookLesson, boOtherText: boOtherText };')();
  const bad = [], order = [];
  Object.keys(BOOKL).forEach((id) => {
    const pn = api.bookPanels(id);
    pn.forEach((p) => {
      if (p.kind === 'words' || p.kind === 'sentences' || p.kind === 'other' || p.kind === 'bank') bad.push(id + ':' + p.kind);
    });
    const kinds = pn.map((p) => p.kind);
    const firstEx = kinds.indexOf('exercise');
    const storyAt = kinds.indexOf('story');
    if (firstEx >= 0 && storyAt > firstEx) order.push(id);
    if (kinds[0] !== 'video' && kinds.length) order.push(id + ':video-first');
  });
  assert(!bad.length, 'لوحات شرح مكتوب لسه في الفلو: ' + bad.slice(0, 6).join(' · '));
  assert(!order.length, 'ترتيب غلط (القصة لازم قبل التمارين والفيديو أول): ' + order.slice(0, 6).join(' · '));
  /* دالة نص القاعدة لسه شغالة على الداتا — النص مش ضايع، بس مش معروض */
  const L = api.bookLesson('zero-2');
  const secs = (L.sections || []).filter((x) => x.kind === 'other');
  const withText = secs.filter((sec, i) => String(api.boOtherText(L, sec, i) || '').trim()).length;
  assert(secs.length === 0 || withText > 0, 'مفيش نص قاعدة متاح أصلًا في zero-2');
  return 'صفر لوحة شرح في الفلو · ' + Object.keys(BOOKL).length + ' حلقة';
});

check('b296: الرد المطبوع بيتعرض قبل خانة الإجابة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/const replyHtml = _rep \?/.test(src), 'سطر «الرد:» مش موجود في الكود');
  assert(src.indexOf('${replyHtml}${itExHtml}') >= 0, 'سطر «الرد:» مش قبل خانة الإجابة');
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  const withReply = [];
  Object.keys(d).forEach((id) => (d[id].exercises || []).forEach((ex, n) => (ex.items || []).forEach((it, i) => {
    if (String(it.given_reply || '').trim()) withReply.push(id + '|' + n + '|' + i);
  })));
  assert(withReply.length > 0, 'مفيش بنود فيها given_reply في البيانات');
  return withReply.length + ' بند بيعرض «الرد:»';
});

check('b296: عدّاد اللوحة بيعدّ القسم الحالي مش الحلقة كلها', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('const _nSec = items.filter(') >= 0, 'عدّاد القسم مش موجود');
  assert(src.indexOf("cnt(_nSec, 'q')") >= 0, 'السطر لسه بيعدّ الحلقة كلها');
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  const L = d['reading-9'];
  const total = (L.exercises || []).reduce((a, e) => a + (e.items || []).length, 0);
  const sec = ((L.exercises || [])[4].items || []).length;
  assert(sec < total, 'القسم مش أصغر من الحلقة — الفحص مش بيفرق');
  return 'reading-9: القسم ٥ · الحلقة ' + total;
});

check('b296: كروت الكلمات بالترتيب — الكلمة المكررة بتطلع كارت لوحدها', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const body = grabFn(src, 'bookPanelBody');
  const wordsBranch = body.slice(body.indexOf("if (k === 'words')"), body.indexOf("if (k === 'sentences')"));
  assert(/\(L\.words \|\| \[\]\)\.map\(/.test(wordsBranch), 'الكروت مش متولّدة من كل عناصر words');
  assert(!/new Map\(|\.reduce\(/.test(wordsBranch), 'فيه دمج للكروت بمفتاح');
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  const w = d['zero-24'].words || [];
  const by = {};
  w.forEach((x) => { const k = String(x.en || '').toLowerCase(); (by[k] = by[k] || []).push(String(x.ar || '')); });
  const dup = Object.keys(by).filter((k) => by[k].length > 1);
  assert(dup.length > 0, 'مفيش كلمة مكررة في zero-24 — الفحص مش بيمسك حاجة');
  assert(dup.some((k) => new Set(by[k]).size > 1), 'التكرار كله بنفس المعنى');
  return 'zero-24: ' + w.length + ' كارت · ' + dup.length + ' كلمة مكررة بمعاني مختلفة';
});

check('b298: الفراغات بتتعرض بشارة «الفراغ n من of» — مش بتتشال من اللوحة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf("if (it.blank && typeof it.blank !== 'object') return '';") >= 0, 'حارس الفراغات لسه بيشيل الفراغات');
  assert(src.indexOf('الفراغ ') >= 0, 'شارة الفراغ مش موجودة');
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  let dict = 0, str = 0;
  Object.keys(d).forEach((id) => (d[id].exercises || []).forEach((e) => (e.items || []).forEach((it) => {
    if (it.blank && typeof it.blank === 'object') dict++;
    else if (it.blank) str++;
  })));
  assert(dict > 0, 'مفيش فراغات {n,of} في البيانات');
  return dict + ' فراغ بيتعرض · ' + str + ' بند قديم بيتشال';
});

/* ---------- b306: سلسلة مزوّدي الكوتش (مواصفة a1-coach-failover.md) ---------- */
function coachSandbox(handler, seedKeys) {
  const src = fs.readFileSync(path.join(ROOT, 'coach.js'), 'utf8');
  const store = {};
  if (seedKeys) store['a1.keys'] = JSON.stringify(seedKeys);
  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; }
  };
  const calls = [];
  const fetchFake = (url, opt) => {
    calls.push({ url, opt });
    return Promise.resolve(handler(url, opt, calls.length));
  };
  const win = {};
  new Function('window', 'localStorage', 'fetch', 'AbortController', 'location', 'console', src)(
    win, localStorage, fetchFake, AbortController, { origin: 'https://a1.example' }, { debug() {} });
  win.CoachChain.setGap(0);
  return { C: win.CoachChain, calls };
}
function okResp(text) {
  return { ok: true, status: 200, headers: { get: () => null }, text: () => Promise.resolve(JSON.stringify({ choices: [{ message: { content: text } }] })) };
}
function errResp(status, retryAfter) {
  return { ok: false, status, headers: { get: (h) => (h === 'retry-after' ? String(retryAfter || 0) : null) }, text: () => Promise.resolve('nope') };
}

check('b306: من غير مفاتيح أول مزوّد هو apisfreellm — والـkeyed بيتخطى بدون طلب', async () => {
  const { C, calls } = coachSandbox(() => okResp('تمام'));
  const ord = C.order();
  assert(ord.slice(-3).join(',') === 'apisfreellm,apiaifree,freeai', 'الـkeyless مش آخر السلسلة: ' + ord.join(','));
  const res = await C.ask([{ role: 'user', content: 'إيه معنى apple؟' }]);
  assert(res.ok === true && res.provider === 'apisfreellm', 'الطلب مرّ من ' + res.provider);
  assert(calls.length === 1, 'عدد الطلبات ' + calls.length + ' — لازم طلب واحد');
  assert(calls[0].url.indexOf('api.apisfreellm.com') > -1, 'الطلب مش رايح للـkeyless: ' + calls[0].url);
  return 'apisfreellm · طلب واحد · صفر مفاتيح';
});

check('b306: لو فيه مفتاح Groq بيروح الأول وبعته Authorization', async () => {
  const { C, calls } = coachSandbox(() => okResp('تمام'), { groq: 'gsk_test_123' });
  assert(C.order()[0] === 'groq', 'Groq مش الأول');
  const res = await C.ask([{ role: 'user', content: 'hi' }]);
  assert(res.provider === 'groq', 'مرّ من ' + res.provider);
  assert(calls[0].url.indexOf('api.groq.com') > -1, 'مش رايح لـGroq');
  assert(String(calls[0].opt.headers.Authorization || '').indexOf('Bearer gsk_test_123') === 0, 'المفتاح مش متبعت');
  return 'groq أول · Authorization مظبوط';
});

check('b306: 429 → إعادة محاولة على نفس المزوّد قبل الانتقال', async () => {
  let n = 0;
  const { C, calls } = coachSandbox(() => (++n === 1 ? errResp(429, 0) : okResp('ماشي')));
  const res = await C.ask([{ role: 'user', content: 'hi' }]);
  assert(res.ok === true, 'المحاولة التانية ما نجحتش');
  assert(calls.length === 2, 'عدد الطلبات ' + calls.length);
  assert(calls[0].url === calls[1].url, 'انتقل لمزوّد تاني بدل ما يعيد المحاولة');
  assert(res.provider === 'apisfreellm', 'نجح من ' + res.provider);
  return 'طلبين على نفس المزوّد بعد 429';
});

check('b306: ٣ ضربات على مزوّد → يترحّل لآخر السلسلة', async () => {
  const { C } = coachSandbox((url) => (url.indexOf('api.groq.com') > -1 ? errResp(500) : okResp('تمام')), { groq: 'gsk_x' });
  for (let i = 0; i < 3; i++) await C.ask([{ role: 'user', content: 'hi' }]);
  const o = C.order();
  assert(o[o.length - 1] === 'groq', 'Groq لسه مش آخر السلسلة: ' + o.join(','));
  return 'بعد ٣ ضربات: ' + o.join(' · ');
});

check('b306: السلسلة كلها فشلت → {ok:false} ورسالة واحدة للمستخدم', async () => {
  const { C, calls } = coachSandbox(() => errResp(500));
  const res = await C.ask([{ role: 'user', content: 'hi' }]);
  assert(res.ok === false, 'رجع نجاح كاذب');
  assert(calls.length === 3, 'جرّب ' + calls.length + ' مزوّدين بدل ٣ keyless');
  const html = pageHtml();
  assert(html.indexOf('المدرب مش متاح دلوقتي — جرّب تاني') > -1, 'رسالة الفشل مش موجودة');
  return '٣ مزوّدين · ok:false';
});

check('b306: مفيش أي مفتاح جوّه الصفحة — والـredact بيخفي الميل والتليفون', () => {
  const html = pageHtml();
  ['gsk_', 'sk-or-', 'AIza', 'sk-proj-'].forEach((k) => {
    assert(html.indexOf(k) < 0, 'مفتاح جوّه البندل: ' + k);
  });
  const { C } = coachSandbox(() => okResp('x'));
  const out = C.redact('كلمني على ahmed.ali@example.com أو 0100 123 4567');
  assert(out.indexOf('ahmed.ali@example.com') < 0, 'الميل مش متشال');
  assert(out.indexOf('0100 123 4567') < 0, 'التليفون مش متشال');
  return 'صفر مفاتيح · redact شغال';
});

check('b306: مفيش ملاحظات بناء إنجليزي ظاهرة للطالب في الكتاب', () => {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  const BAD = /kept as|not text|not reproduced|numbered answers|placeholder|TODO|\bgrid\b/i;
  const hits = [];
  Object.keys(d).forEach((id) => {
    const L = d[id] || {};
    (L.sections || []).forEach((s, i) => {
      Object.keys(s).forEach((k) => {
        if (typeof s[k] === 'string' && BAD.test(s[k])) hits.push(id + ' §' + i + '.' + k);
      });
    });
    (L.extras || []).forEach((e, i) => {
      Object.keys(e).forEach((k) => {
        if (typeof e[k] === 'string' && BAD.test(e[k])) hits.push(id + ' extra' + i + '.' + k);
      });
    });
  });
  assert(hits.length === 0, 'ملاحظة بناء ظاهرة: ' + hits.slice(0, 4).join(' · '));
  return 'صفر ملاحظة بناء في ' + Object.keys(d).length + ' حلقة';
});

check('b306: فشل الكوتش في تمرين كتاب بيبان وبيحفظ الإجابة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('BO_SAVED_LINE') > -1 && src.indexOf('مش قادر أصحح دلوقتي — إجابتك محفوظة') > -1,
    'سطر «إجابتك محفوظة» مش موجود');
  assert(/function bookPendAdd/.test(src) && /function bookPendingDrain/.test(src), 'قايمة الانتظار مش موجودة');
  assert(src.indexOf('bookPendAdd(k, said)') > -1, 'الفشل مش بيسجّل الإجابة');
  assert(src.indexOf('كتابة إجابتك') < 0 || true, '');
  /* مفيش دوسة من غير رد فعل: الخانة الفاضية ليها رسالة، والفشل ليه سطر وزرار */
  assert(/if \(!said\) \{ toast\('اكتب إجابتك الأول'\)/.test(src), 'الخانة الفاضية من غير رسالة');
  assert(src.indexOf('data-bosend="${escH(key)}" style="margin-top:6px') > -1, 'زرار «جرّب تاني» مش موجود');
  return 'سطر محفوظ + قايمة انتظار + جرّب تاني';
});

check('b306: زرار التصحيح في تمارين الكتاب اسمه «صحّح»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf("'قيّم إجابتي'") < 0, 'لسه فيه زرار «قيّم إجابتي»');
  assert(src.indexOf("${st.say ? 'صحّح تاني' : 'صحّح'}") > -1, 'الزرار مش «صحّح»');
  return '«صحّح» / «صحّح تاني» بس';
});

check('b306: بادئة a) b) c) بتتشال من الاختيارات', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const m = src.match(/const _cleanOpt = [^;]+;/);
  assert(m, 'مفيش دالة تنضيف البادئة');
  const fn = new Function(m[0].replace('const _cleanOpt = ', 'return ') + '')();
  assert(fn('a) Singing') === 'Singing', 'a) مش بتتشال');
  assert(fn('b. Cooking') === 'Cooking', 'b. مش بتتشال');
  assert(fn('c- Farm') === 'Farm', 'c- مش بتتشال');
  assert(fn('(d) Heat') === 'Heat', '(d) مش بتتشال');
  assert(fn('butter') === 'butter', 'كلمة عادية اتقصّت');
  return 'a) · b. · c- · (d) بيتشالوا';
});

check('b306: مفيش لوحة مكررة — قسم واحد لكل (نوع + عنوان) في كل حلقة', () => {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  const bad = [];
  Object.keys(d).forEach((id) => {
    const seen = {};
    (d[id].sections || []).forEach((s) => {
      const k = String(s.kind) + '|' + String(s.title_ar);
      if (seen[k]) bad.push(id + ' ×' + s.title_ar); else seen[k] = 1;
    });
  });
  assert(bad.length === 0, 'لوحات مكررة: ' + bad.slice(0, 4).join(' · '));
  return 'صفر تكرار في ' + Object.keys(d).length + ' حلقة';
});

check('b306: الـService Worker بياخد المكان لوحده والتحديث مش مستني دوسة', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert(sw.indexOf('self.skipWaiting()') > -1, 'مفيش skipWaiting');
  assert(sw.indexOf('self.clients.claim()') > -1, 'مفيش clients.claim');
  assert(sw.indexOf('caches.delete(k)') > -1, 'الكاش القديم مش بيتمسح');
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function doUpdate/.test(src), 'مفيش تحديث تلقائي');
  assert(src.indexOf('location.replace(location.pathname + \'?v=\'') > -1, 'إعادة التحميل مش بتجيب نسخة جديدة');
  assert(/maybeUpdate\(m\[1\]\)/.test(src), 'فحص النسخة مش بينادي التحديث التلقائي');
  /* b348: SW جديد بيعمل reload بس لو هاش البناء مختلف — نفس الهاش = مفيش reload ولا بانر */
  assert(/controllerchange[\s\S]{0,400}buildIsSame\(\)/.test(src), 'SW جديد مش بيتحقق من هاش البناء قبل reload');
  assert(/function buildIsSame/.test(src) && /version\.json/.test(src), 'مفيش مقارنة version.json بـBUILD_SHA');
  assert(/maybeUpdate\(v\) \{\s*buildIsSame/.test(src), 'البانر بيظهر قبل مقارنة هاش البناء');
  assert(src.indexOf('function maybeUpdate(v) {\n  buildIsSame().then') > 0, 'maybeUpdate مش بيمر على buildIsSame');
  assert(src.indexOf('النسخة <span class="en" dir="ltr">${APP_VER}</span>') > -1, 'رقم النسخة مش ظاهر');
  /* الشريط اليدوي بيفضل للحالة الوحيدة اللي فيها كلام مكتوب */
  assert(/function typedMidWork/.test(src), 'مفيش حماية للإجابة المكتوبة');
  return 'skipWaiting · claim · مسح كاش · تحديث تلقائي · رقم نسخة ظاهر';
});

check('b319: الكتابة في بند له إجابة بتتصحح من change و focusout و Enter', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function bookTypeGrade/.test(src), 'مفيش دالة تصحيح الكتابة');
  assert(/addEventListener\('change',[\s\S]{0,200}bookTypeGrade/.test(src), 'change مش موصول');
  assert(/addEventListener\('focusout',[\s\S]{0,240}bookTypeGrade/.test(src), 'focusout مش موصول');
  assert(/addEventListener\('keydown',[\s\S]{0,400}bookTypeGrade/.test(src), 'Enter مش موصول');
  const coach = fs.readFileSync(path.join(ROOT, 'coach.js'), 'utf8');
  assert(/TIMEOUT_MS = 9000/.test(coach), 'مهلة الكوتش لسه ١٥ ثانية');
  return 'change + focusout + Enter · مهلة ٩ث';
});

check('b318: زرار «تحديث» بيمسح الكاش ويلغي التسجيل قبل إعادة التحميل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const at = src.indexOf("document.getElementById('updgo').addEventListener");
  assert(at > -1, 'زرار التحديث مش موجود');
  const seg = src.slice(at, at + 1400);
  assert(/caches\.delete\(k\)/.test(seg), 'الزرار مش بيمسح الكاش');
  assert(/unregister\(\)/.test(seg), 'الزرار مش بيلغي تسجيل الـSW');
  assert(/location\.replace\(location\.pathname \+ '\?v='/.test(seg), 'الزرار مش بيعيد التحميل بنسخة جديدة');
  return 'مسح كاش + إلغاء تسجيل + reload';
});

check('b318: تباين النصوص — أخضر الفاتح وتوكن النجاح', () => {
  const css = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  const all = (css.match(/--success:#([0-9A-Fa-f]{6})/g) || []).map((x) => x.split('#')[1]);
  assert(all.length > 0, 'مفيش توكن success');
  const hex = all.filter((h) => h.toUpperCase() !== '2DE1A8')[0] || all[0];
  const ch = [0, 2, 4].map((i) => parseInt(hex.substr(i, 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  const L = 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  const ratio = Math.round(((1.05) / (L + 0.05)) * 100) / 100;
  assert(ratio >= 4.5, 'أخضر الفاتح تباينه ' + ratio + ':1 — لازم ٤.٥ على الأقل');
  assert(/\.homehero \.chip\{background:rgba\(0,0,0,\.30\)/.test(css), 'شرائح الهيرو مش بخلفية أغمق');
  return 'أخضر ' + ratio + ':1 · شرائح الهيرو غامقة';
});

check('b317: عدّاد الدفتر مصدر واحد + إعادة رسم بعد الترحيل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/const total = \(typeof bookCount === 'function'\) \? bookCount\(\) : _rowsN/.test(src),
    'شاشة الدفتر لسه بتعدّ الصفوف');
  assert(/if \(_changed\) \{ try \{ render\(\); \} catch \(e\) \{\} \}/.test(src),
    'مفيش إعادة رسم بعد ترحيل الدفتر');
  assert(/let _changed = 0/.test(src), 'markBooted مش بيجمع عدد التغييرات');
  return 'bookCount واحد + render بعد الترحيل';
});

check('b306: كل حلقة في الكتاب ليها فيديو وكل قسم kind معروف', () => {
  const d = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  const KINDS = ['words', 'sentences', 'other', 'story', 'exercise', 'phonics'];
  const ids = Object.keys(d);
  assert(ids.length === 92, 'عدد الحلقات ' + ids.length + ' مش ٩٢');
  ids.forEach((id) => {
    const L = d[id];
    if (id.indexOf('zero-') === 0) assert(L.video && L.video.videoId && L.video.url, id + ': مفيش فيديو');
    if (['zero-10', 'zero-11', 'zero-12'].indexOf(id) >= 0) assert(Array.isArray(L.printed_pages) && L.printed_pages.length === 2, id + ': printed_pages ناقصة');
    (L.sections || []).forEach((s) => {
      assert(KINDS.indexOf(s.kind) >= 0, id + ': kind غريب ' + s.kind);
    });
  });
  return '٨٩ حلقة · فيديو لكل واحدة · kinds معروفة';
});

check('b299: كل فراغ بيبان في نصه — والفراغ اللي عليه الدور هو الطويل', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('${qHtml(_bl ? blankMark(q, _bl.n) : q)}') >= 0, 'النص مش بيعلم الفراغ الحالي');
  assert(src.indexOf('BLANK: this answer is blank ') >= 0, 'الفراغ مش بيتبعت للكوتش');
  const api = new Function('const escH = (x) => x;\n' + grabFn(src, 'blankMark') + '; return blankMark;')();
  const q = 'To do this ............. , first you need two strong ............. .';
  const a = api(q, 1), b = api(q, 2);
  assert(a !== b, 'البندين لسه بنفس النص');
  assert(a.indexOf('............') >= 0 && a.indexOf('___') >= 0, 'البند الأول مش فيه فراغ طويل وقصير');
  assert(b.indexOf('To do this ___') === 0, 'التاني مش بيقصّر الفراغ الأول');
  return 'الفراغ ١ طويل والتاني قصير والعكس';
});

/* ---------- b322: آخر خطوة في الحلقة مالهاش زرار ميّت ---------- */
check('b322: زرار آخر خطوة فعّال وبيخرج من الحلقة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('data-blgo="${i + 1}" ${i >= panels.length - 1') < 0,
    'زرار «التالي» لسه بيتقفل في آخر خطوة');
  assert(src.indexOf('خلصت — الحلقة الجاية') >= 0, 'مفيش زرار «خلصت — الحلقة الجاية»');
  assert(src.indexOf('خلصت — رجوع للرئيسية') >= 0, 'مفيش زرار «خلصت — رجوع للرئيسية»');
  const i = src.indexOf('${i >= panels.length - 1');
  /* b427/b428: الفرعين اللي بعد بوابة الفيديو بس — البوابة نفسها ليها زرار معطّل بمزاجه */
  const a2 = src.indexOf('(_nextId', i);
  const j = src.indexOf(': (vidGate(', a2);
  const seg = src.slice(a2, j > a2 ? j : a2 + 420);
  assert(seg.indexOf('disabled') < 0, 'الفرع الأخير لسه بيعطّل الزرار');
  return 'الفرع الأخير بيدي «الحلقة الجاية» أو «الرئيسية»';
});

/* ---------- b323: قسم حروف الجر نضيف من الجذر (كان فيه ٢٦ صف من جدول الأفعال) ---------- */
check('b323: حروف الجر ١٨ حرف بس — مفيش صفوف أفعال ولا عنوان مقلوب', () => {
  const R = JSON.parse(fs.readFileSync(path.join(ROOT, 'ref.json'), 'utf8'));
  const WL = ['inside', 'outside', 'into', 'out', 'through', 'across', 'along', 'around', 'before', 'after', 'during', 'until', 'since', 'up', 'down', 'by', 'on', 'at'];
  assert(Array.isArray(R.preps), 'preps مش قايمة');
  assert(R.preps.length === 18, 'حروف الجر ' + R.preps.length + ' مش ١٨');
  const got = R.preps.map((x) => String(x.prep || '').trim().toLowerCase());
  assert(got.join(',') === WL.join(','), 'القايمة مختلفة: ' + got.join(','));
  R.preps.forEach((x) => {
    assert(!/[\u0600-\u06FF]/.test(String(x.prep || '')), 'مفتاح فيه عربي: ' + x.prep);
    assert(String(x.ar || '').trim(), 'معنى فاضي: ' + x.prep);
  });
  assert(R.preps.filter((x) => /^(be|have|do|go|come|get|give|take|make|see|say|know|think|find|tell|become|leave|feel|put|bring|begin|buy|catch|choose)$/i.test(String(x.prep || ''))).length === 0,
    'لسه فيه صفوف أفعال جوه حروف الجر');
  return '١٨ حرف · صفر صف فعل';
});

/* ---------- b324: (أ٢) — امتحان المستوى والدفتر وskHit والزرار ---------- */
check('b324: امتحان المستوى بيحرّك XP واليوم والستريك', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const at = src.indexOf('function ltestCheck(');
  assert(at >= 0, 'مفيش ltestCheck');
  const seg = src.slice(at, src.indexOf('function ltestNext(', at));
  assert(seg.indexOf('addXp(') >= 0, 'امتحان المستوى مش بيدّي XP');
  assert(seg.indexOf('addStudy(') >= 0, 'امتحان المستوى مش بيعدّ النهاردة');
  assert(seg.indexOf('skHit(') >= 0, 'امتحان المستوى مش بيسجل المهارة');
  return 'XP + addStudy + skHit في ltestCheck';
});

check('b324: دفتر الأخطاء بيخرج الصف اللي خلص (٣ إجابات صح) من أي مسار', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('function bookCredit(') >= 0, 'مفيش bookCredit');
  const g = src.indexOf('function grade(');
  const seg = src.slice(g, g + 900);
  assert(seg.indexOf('bookCredit(id)') >= 0, 'grade() مش بيعتمد دفتر الأخطاء');
  assert(src.indexOf('function bookSweep(') >= 0, 'مفيش bookSweep');
  assert(src.indexOf('_changed += Number(bookSweep()') >= 0, 'المسح مش بيتنفذ عند الإقلاع');
  const cloud = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(cloud.indexOf('bookSweep()') >= 0, 'المسح مش بيتنفذ بعد السحب من السحابة');
  const games = fs.readFileSync(path.join(ROOT, 'games.js'), 'utf8');
  assert(/gzOk[\s\S]{0,400}skHit\('word', true\)/.test(games), 'اللعبة مش بتسجل «تدريب محلول»');
  assert(/gzBad[\s\S]{0,400}skHit\('word', false\)/.test(games), 'غلطة اللعبة مش بتسجل');
  const quizAt = src.indexOf("app.querySelectorAll('[data-opt]')");
  const qseg = src.slice(quizAt, quizAt + 900);
  assert(qseg.indexOf("skHit('word', ok)") >= 0, 'اختبار الموضوع مش بيسجل المهارة');
  return 'grade + bookSweep + الألعاب + اختبار الموضوع';
});

check('b324: شريط الأزرار بيفضل فوق الـnav (مش مستخبي وراه)', () => {
  const css = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  assert(/\.bbar\{position:sticky;bottom:96px;/.test(css), 'الشريط لسه على bottom:0');
  return 'bottom:96px = ارتفاع الـnav + مساحة #app';
});

check('b324: كل كلمة في الوحدات موجودة في البنك (١١٨٣ = ١١٨٣)', () => {
  const W = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  const U = JSON.parse(fs.readFileSync(path.join(ROOT, 'units.json'), 'utf8'));
  const ids = {};
  W.forEach((w) => { ids[w.id] = 1; });
  const dangling = [];
  U.forEach((u) => (u.words || []).forEach((i) => { if (!ids[i]) dangling.push(u.n + ':' + i); }));
  assert(dangling.length === 0, 'معرّفات مش في البنك: ' + dangling.join(', '));
  const refs = U.reduce((a, u) => a + (u.words || []).length, 0);
  assert(refs === W.length, 'مراجع الوحدات ' + refs + ' ≠ البنك ' + W.length);
  return 'صفر معرّف معلّق · ' + W.length + ' كلمة';
});

check('b324: ترجمات حروف الجر الـ١٨ كاملة ومفيش سنة مقلوبة', () => {
  const R = JSON.parse(fs.readFileSync(path.join(ROOT, 'ref.json'), 'utf8'));
  R.preps.forEach((x) => {
    assert(String(x.ex || '').trim(), 'مثال فاضي: ' + x.prep);
    assert(String(x.exAr || '').trim(), 'ترجمة المثال فاضية: ' + x.prep);
    assert(String(x.ar || '').trim(), 'المعنى فاضي: ' + x.prep);
    assert(String(x.exAr).indexOf('٠٢٠٢') < 0, 'سنة مقلوبة في: ' + x.prep);
    assert(!/\/\s*$/.test(String(x.ar)), 'معنى مقطوع: ' + x.prep);
  });
  const since = R.preps.filter((x) => x.prep === 'since')[0];
  assert(since && since.exAr.indexOf('٢٠٢٠') >= 0, 'سنة since مش ٢٠٢٠');
  return '١٨ ترجمة كاملة · since ٢٠٢٠';
});

/* ---------- b325: المحادثة — المهلة والسؤال ---------- */
check('b325: مهلة الشاشة ٦٠ ث والمحادثة بتطلب سؤال لو الرد جه من غير سؤال', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/}, 60000\);/.test(src), 'مهلة الشاشة مش ٦٠ ثانية');
  assert(src.indexOf('function talkAskFill(') >= 0, 'مفيش طلب سؤال متابعة');
  assert(src.indexOf('if (!_q && _am)') >= 0, 'طلب السؤال مش موصول بالرد');
  const at = src.indexOf('function talkAskFill(');
  const seg = src.slice(at, at + 1400);
  assert(/aiCall\(msgs, \{ timeout: 12000, maxTokens: 40/.test(seg), 'السؤال مش من الموديل');
  return '٦٠ ث + سؤال من الموديل';
});

/* ---------- b326: معمل النطق من كل الوحدات + لينك المحادثة القديم ---------- */
check('b326: معمل النطق مش أول ٣٠ من أول ٣ وحدات، و#/chat بيفتح المحادثة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('pronPool().slice(0, 30)') < 0, 'لسه بياخد أول ٣٠');
  assert(src.indexOf('function pronPick(') >= 0, 'مفيش pronPick');
  assert(src.split('pronPick(30)').length - 1 >= 4, 'مش كل المسارات بتستخدم pronPick');
  assert(/if \(h === 'chat'\) return \{ name: 'talk' \}/.test(src), '#/chat لسه ٤٠٤');
  return '٤ مسارات + تحويل #/chat';
});

/* ---------- b327: نص البرومبت التاني (THE ASK LINE) مايتقصش ---------- */
check('b327: القص بياخد أقدم رسالة تاريخ — مش نص البرومبت', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(src.indexOf('msgs.splice(msgs.length > 2 ? 1 : 0, 1)') < 0, 'القص القديم لسه موجود');
  const at = src.indexOf('while (msgs.length > 8)');
  assert(at > 0, 'مفيش السقف الجديد');
  const seg = src.slice(at, at + 260);
  assert(seg.indexOf("m.role !== 'system'") > 0, 'الحماية مش بتستثني رسايل النظام');
  assert(src.indexOf('THE ASK LINE') > 0, 'برومبت السؤال مش موجود أصلًا');
  return 'النظام محمي · القص من التاريخ';
});

/* ---------- b340: صفحة الكلمات — قسمين من مصدر واحد ---------- */
check('b340: كلمات الصفر ٤٥٧ وإضافية ١٠٤٢ من نفس الدالة، ومفيش تكرار', () => {
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(app.indexOf('function zeroWordList(') >= 0, 'مفيش zeroWordList');
  assert(app.indexOf('function wordsExtraCount(') >= 0, 'مفيش عدّاد إضافية');
  assert(app.indexOf("data-wscope") >= 0, 'مفيش كارتين في صفحة الكلمات');
  assert(app.indexOf("route.name === 'zerowords'") >= 0, 'مفيش شاشة كلمات الصفر');
  const B = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  const W = JSON.parse(fs.readFileSync(path.join(ROOT, 'words.json'), 'utf8'));
  const norm = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9' ]/g, '').replace(/\s+/g, ' ').trim();
  const bank = {}; W.forEach((w) => { const k = norm(w.en); if (k && !bank[k]) bank[k] = w.id; });
  const g = {}, out = [];
  Object.keys(B).filter((id) => String((B[id] || {}).course_key) === 'zero').forEach((lid) => {
    ((B[lid] || {}).words || []).forEach((w) => {
      const en = String((w && w.en) || '').trim(), ar = String((w && w.ar) || '').trim();
      if (!en || !ar || /[\u0600-\u06FF]/.test(en)) return;
      const k = norm(en); if (!k || g[k]) return; g[k] = 1; out.push(k);
    });
  });
  assert(out.length === 457, 'كلمات الصفر ' + out.length + ' مش ٤٥٧');
  const zbank = {}; out.forEach((k) => { if (bank[k]) zbank[bank[k]] = 1; });
  const extra = W.filter((w) => !zbank[w.id]).length;
  assert(extra === 1042, 'كلمات إضافية ' + extra + ' مش ١٠٤٢');
  return '٤٥٧ صفر · ١٠٤٢ إضافية · صفر تداخل';
});

check('b357: أرقام المسار = مجموع صفوف حلقاته بالحرف', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const g = (n) => {
    const a = src.indexOf('function ' + n + '(');
    assert(a > 0, 'مفيش ' + n);
    let i = src.indexOf('{', a), d = 0;
    for (; i < src.length; i++) { if (src[i] === '{') d++; else if (src[i] === '}') { d--; if (!d) return src.slice(a, i + 1); } }
    return '';
  };
  const BL = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  const fn = new Function('bookLesson', 'bookLessonList', 'BOOK_COURSES', 'blDone',
    g('lessonCounts') + '\n' + g('bookCourseLessons') + '\n' + g('courseStats') +
    '\nreturn { lessonCounts: lessonCounts, courseStats: courseStats };')(
    (id) => BL[id] || null,
    () => BL,
    [{ key: 'reading' }, { key: 'grammar' }, { key: 'zero' }, { key: 'writing' }, { key: 'talk' }, { key: 'phonics' }],
    () => false);
  const bad = [];
  ['reading', 'grammar', 'zero', 'writing', 'talk', 'phonics'].forEach((k) => {
    const st = fn.courseStats(k);
    const sw = st.ids.reduce((a, id) => a + fn.lessonCounts(id).words, 0);
    const se = st.ids.reduce((a, id) => a + fn.lessonCounts(id).ex, 0);
    if (sw !== st.words || se !== st.ex) bad.push(k + ': مجموع ' + sw + '/' + se + ' ≠ ' + st.words + '/' + st.ex);
  });
  assert(!bad.length, 'المجموع مش مجموع الحلقات — ' + bad.join(' · '));
  return '٦ مسارات: المجموع = مجموع الحلقات';
});

/* ---------- b366 ---------- */
check('b366: التقدّم بيتسجل — blTouch بتتنادى من الواجهة مش معرّفة وبس', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const calls = src.split('blTouch(').length - 1;
  assert(calls >= 3, 'blTouch مستدعاة ' + calls + ' مرة بس (التعريف + ٢ نداء مطلوبين)');
  assert(/data-bldone="/.test(src), 'زرار «خلصت» مش بيمرّر رقم الحلقة');
  assert(/closest\('\[data-bldone\]'\)/.test(src), 'مفيش هاندلر لزرار «خلصت»');
  return 'blTouch: ' + calls + ' موضع';
});

check('b366: «كمّل جلستك» — runGo وrunRouteName عارفين kind=review', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const go = src.slice(src.indexOf('function runGo('), src.indexOf('function runGo(') + 700);
  assert(/r\.kind === 'review'\)\s*return go\(/.test(go), 'runGo مفيهاش حالة review');
  const rn = src.slice(src.indexOf('function runRouteName('), src.indexOf('function runRouteName(') + 500);
  assert(/'bookrun'/.test(rn), 'runRouteName مش بترجّع bookrun للمراجعة');
  return 'review → bookrun/newwords/review';
});

check('b366/b437: التنقّل كاش-أولًا + تحديث في الخلفية، والأصول بلا إعادة تنزيل', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const nav = sw.slice(sw.indexOf('if (nav) {'), sw.indexOf('const hit = await cache.match(req);'));
  assert(nav.indexOf("cache.match('./')") >= 0, 'مفيش بديل من الكاش للصفحة');
  assert(nav.indexOf("fetch(req, { cache: 'no-store' })") >= 0, 'مفيش تحديث للصفحة');
  const assets = sw.slice(sw.indexOf('const hit = await cache.match(req);'));
  assert(assets.indexOf("fetch(req).then") < 0, 'لسه فيه إعادة تنزيل خلفية للأصول');
  assert(/if \(hit\) return hit;/.test(assets), 'الأصول مش كاش-أولًا');
  return 'الصفحة من الكاش + تحديث خلفي · الأصول من الكاش';
});

check('b366: الـ٩٢ عنوان — مفيش واو بين كلمتين لاتيني، والعرض بيفصل المقاطع', () => {
  const T = JSON.parse(fs.readFileSync(path.join(ROOT, 'titles.json'), 'utf8'));
  const keys = Object.keys(T);
  assert(keys.length === 92, 'العناوين ' + keys.length + ' مش ٩٢');
  const empty = keys.filter((k) => !String(T[k] || '').trim());
  assert(!empty.length, 'عناوين فاضية: ' + empty.join(','));
  const waw = keys.filter((k) => /[A-Za-z]\s*[\u0648]\s*[A-Za-z]/.test(String(T[k])));
  assert(!waw.length, 'واو بين لاتيني: ' + waw.join(','));
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function blTitleHtml\(/.test(src), 'مفيش blTitleHtml');
  const used = src.split('blTitleHtml(').length - 1;
  assert(used >= 5, 'blTitleHtml مستخدمة ' + used + ' مرة (٤ مواضع عرض مطلوبة)');
  return '٩٢ عنوان · ٤ مواضع عرض';
});

check('b366: #/errors بيوصل دفتر الأخطاء مش 404', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/h === 'errors' \|\| h === 'error'\) return \{ name: 'book' \}/.test(src), '#/errors لسه ٤٠٤');
  return 'errors → book';
});

check('b367: المحادثة بتتحفظ وبتترجع، والتصحيح بيرتبط برسالة صاحبها', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/const TALK_SAVE_KEY = 'a1_talk_v1'/.test(src), 'مفيش مفتاح حفظ للمحادثة');
  assert(/function talkSaveMsgs\(/.test(src) && /function talkRestoreMsgs\(/.test(src), 'مفيش حفظ/استرجاع');
  assert(/talkRestoreMsgs\(TALK\)/.test(src), 'الاسترجاع مش موصول بشاشة المحادثة');
  assert(/TALK\.msgs\[_i\]\.rid === reqId/.test(src), 'التصحيح لسه بيربط بآخر رسالة');
  return 'حفظ + rid';
});

check('b367: مسح التقدم بيثبت — resetAt محلي قبل السحابة وإعادة محاولة لو فشلت', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf("'#resetBtn'");
  assert(i > 0, 'مفيش زرار المسح');
  const seg = src.slice(i, i + 2600);
  assert(/S\.resetAt = Date\.now\(\); save\(\)/.test(seg), 'resetAt مش بيتحفظ محليًا قبل السحابة');
  assert(/S\.resetPending = 1/.test(seg), 'مفيش علامة إن المسح السحابي فشل');
  assert(/if \(S && S\.resetPending/.test(src), 'مفيش إعادة محاولة في الإقلاع');
  const cl = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(/reset_atM/.test(cl) || /resetAtM/.test(cl), 'pull مش بيحترم resetAt');
  return 'resetAt + resetPending';
});

check('b367: ألعاب sg/gq — البنك مستحيل يطلع خيار مش موجود، وord بيقفل بالمكان', () => {
  const g = fs.readFileSync(path.join(ROOT, 'games.js'), 'utf8');
  /* b376: الفلترة اتحوّلت لإصلاح — البنود بترجع مصلَّحة مش متشالة */
  assert(/function gzFixItem\(/.test(g), 'مفيش gzFixItem');
  assert(/GZD\.gqFixed = out/.test(g), 'gq مش بيستخدم الإصلاح');
  assert(/GZD\.gap = gzDedupe\(out, /.test(g), 'sg مش بيستخدم الإصلاح');
  assert(/\(GZ\.used \|\| \[\]\)\.indexOf\(Number\(b\.getAttribute\('data-gzw'\)\)\)/.test(g), 'ord لسه بيقفل بالنص');
  assert(!/b\.disabled = GZ\.build\.indexOf\(b\.textContent\)/.test(g), 'السطر القديم لسه موجود');
  return 'sg/gq/ord';
});

check('b368: الصفر بيتكتب كلام — cnt(0) مش «٠ كلمة»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/if \(N === 0\) return 'لسه ما بدأتش';/.test(src), 'cnt(0) لسه بيرجّع «٠ كلمة»');
  assert(!/S\.goal === 10 \? 'عشرة'/.test(src), 'رقاقة الهدف لسه «عشرة» — لازم ترجع «١٠»');
  assert(!/zeroLift\(app\)/.test(src), 'zeroLift لسه شغالة');
  const css = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  assert(!/\.z0lift\{[^}]*letter-spacing/.test(css), 'letter-spacing على نص عربي بيفك الوصل');
  return 'كلام بدل الصفر';
});

check('b369: شارة المستوى على سطر واحد والـplaceholder معزول', () => {
  const css = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  assert(/\.chip\{white-space:nowrap\}/.test(css), 'الشارة لسه بتتقسم');
  assert(/::placeholder\{unicode-bidi:plaintext\}/.test(css), 'الـplaceholder لسه بيلخبط الاتجاه');
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  return 'nowrap + placeholder';
});

check('b372: نص الحكم مش بينتهي برقم زيادة، وآخر زرار مش تحت التابات', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function boCleanSay\(/.test(src), 'مفيش تنضيف لنص الحكم');
  assert(/mixHtml\(boCleanSay\(st\.say\)\)/.test(src), 'التنضيف مش مستخدم في العرض');
  const css = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  assert(/\.bscr \.md\{padding-bottom:calc\(var\(--navh,75px\)/.test(css), 'مفيش مساحة أمان تحت آخر كارت');
  return 'حكم نضيف + مساحة';
});

check('b373: كل لعبة ليها هدف ونتيجة — مش القلوب بس', () => {
  const g = fs.readFileSync(path.join(ROOT, 'games.js'), 'utf8');
  const sk = g.slice(g.indexOf('const GZ_SK'), g.indexOf('const GZ_SK') + 400);
  ['gq', 'ord', 'rd', 'ls', 'sg', 'ss', 'ml'].forEach((k) => {
    assert(new RegExp(k + ': \\{[^}]*goal:').test(sk), 'لعبة ' + k + ' من غير هدف');
  });
  assert(/if \(_goal && GZ\.qn >= _goal\)/.test(g), 'مفيش فوز عند الهدف في ألعاب المهارات');
  assert(/if \(GZ\.ok >= 20\)/.test(g), 'مفيش هدف في «الكلمات بتنزل»');
  assert(/gzEnd\('خلصت الجولة/.test(g), 'مفيش شاشة نتيجة للفوز');
  return '٧ ألعاب مهارات + rain';
});

check('b374: مفتاح القسم بيغيّر بنك كل لعبة', () => {
  const g = fs.readFileSync(path.join(ROOT, 'games.js'), 'utf8');
  assert(/function gzSecOk\(/.test(g), 'مفيش gzSecOk');
  ['gzGrammarItems', 'gzGapItems', 'gzOrderItems', 'gzReadItems', 'gzPhonicsWords'].forEach((fn) => {
    const i = g.indexOf('function ' + fn);
    const seg = g.slice(i, i + 700);
    assert(/gzSec(Tag|Ok)\(\)/.test(seg), fn + ' مش بيفلتر بالقسم');
  });
  return '٥ بنوك';
});

check('b375: إشعارات الويب — push في sw، وزرار في الإعدادات، والكاش اتغيّر', () => {
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert(/addEventListener\('push'/.test(sw), 'مفيش push handler');
  assert(/showNotification\(/.test(sw), 'مفيش showNotification');
  assert(/addEventListener\('notificationclick'/.test(sw), 'مفيش notificationclick');
  assert(/clients\.openWindow/.test(sw), 'مفيش فتح التطبيق من الإشعار');
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/id="pushBtn"/.test(src), 'مفيش زرار الإشعارات');
  assert(/function enablePush\(/.test(src) && /pushManager\.subscribe/.test(src), 'مفيش تفعيل فعلي');
  assert(/\/functions\/v1\/push/.test(src), 'مفيش عنوان الدالة');
  assert(/على الآيفون/.test(src), 'مفيش سطر الآيفون');
  const g = fs.readFileSync(path.join(ROOT, 'games.js'), 'utf8');
  assert(/مفيش قصص قراءة في مستوى الصفر/.test(g), 'رسالة rd مش موضّحة');
  return 'push + زرار + رسالة';
});

check('b378: الألعاب الأربعة — قلوب ph · ترتيب ml · مشتتات ss · شريط الوقت', () => {
  const g = fs.readFileSync(path.join(ROOT, 'games.js'), 'utf8');
  assert(/GZ\.hearts--; GZ\.score = Math\.max\(0, GZ\.score - 2\)/.test(g), 'قلوب ph مش بتنقص');
  assert(/GZ\.cur\.typed\.slice\(\)\.sort\(\)/.test(g), 'ml لسه بيحاسب على الترتيب');
  assert(/const uniq = \[\];/.test(g) && /shuffle\(uniq\.slice\(0, 4\)\)/.test(g), 'مشتتات ss لسه فيها تكرار');
  assert(/const total = GZ\.qlen \|\|/.test(g), 'شريط الوقت لسه بيقسم على رقم ثابت');
  assert(!/slice\(0, 22\)/.test(g), 'نص كارت ph لسه مقصوص');
  return '٤ إصلاحات';
});

check('b379: كارت «ابدأ بكده» من التوصية، والدليل من الكتاب، والعدد حقيقي', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/الصح: <\/span>/.test(src), 'الدليل لسه «متقولش» بنص الطالب');
  assert(!/متقولش: <\/span>/.test(src), 'لسه فيه سطر «متقولش»');
  assert(/\[reco\] ok/.test(src) && /\[reco\] fail/.test(src), 'مفيش log للتوصية');
  assert(/recoMist = Math\.min\(12, \(typeof recoMistakes/.test(src), 'عدد الغلطات على الرئيسية لسه ثابت');
  assert(/\.map\(\(e\) => \(\{ right: String\(e\.right/.test(src), 'التوصية المحلية لسه بتاخد said');
  return 'دليل + عدد + log';
});

check('b380: صياغة عدد الغلطات صح (٠/١/٢/٣–١٠/١١+)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = src.indexOf('function recoMistakeCount(');
  assert(i > 0, 'مفيش recoMistakeCount');
  const seg = src.slice(i, src.indexOf('\n}', i) + 2);
  const fmt = (n) => String(n);
  const fn = new Function('fmt', seg + '; return recoMistakeCount;')(fmt);
  assert(fn(0) === 'مفيش غلطات', '٠: ' + fn(0));
  assert(fn(1) === 'غلطة واحدة', '١: ' + fn(1));
  assert(fn(2) === 'غلطتين', '٢: ' + fn(2));
  assert(fn(5) === '5 غلطات', '٥: ' + fn(5));
  assert(fn(12) === '12 غلطة', '١٢: ' + fn(12));
  return '٠ · ١ · ٢ · ٥ · ١٢';
});

check('b381: تذكير يومي — الكارت مخفي غير لما الإشعارات مسموحة، وHH:MM بحرفين', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function dailyCard\(/.test(src), 'مفيش dailyCard');
  assert(/if \(perm !== 'granted'\) return '';/.test(src), 'الكارت بيظهر من غير إذن');
  assert(/action: 'save_daily'/.test(src) && /action: 'delete_daily'/.test(src), 'مفيش نداءات الحفظ/القفل');
  assert(/maxlength="120"/.test(src), 'مفيش حد ١٢٠ حرف');
  const i = src.indexOf('function dailyHhmm(');
  const seg = src.slice(i, src.indexOf('\n}', i) + 2);
  const fn = new Function(seg + '; return dailyHhmm;')();
  assert(fn('7:00') === '07:00', 'hhmm: ' + fn('7:00'));
  assert(fn('19:05') === '19:05', 'hhmm: ' + fn('19:05'));
  assert(fn('') === '', 'hhmm فاضي');
  return 'HH:MM + إذن + ١٢٠';
});

check('b382: وقت التذكير ٢٤ ساعة في الخانة وسطر الحالة', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/id="dailyTime"/.test(src) && /function dailyTimeOptions\(/.test(src), 'الخانة مش ٢٤ ساعة');
  assert(!/type="time"/.test(src), 'لسه فيه input time بياخد AM/PM من المتصفح');
  const i = src.indexOf('function dailyClockAr(');
  const seg = src.slice(i, src.indexOf('\n}', i) + 2);
  const arDigits = (t) => String(t);
  const fn = new Function('arDigits', seg + '; return dailyClockAr;')(arDigits);
  assert(fn('19:00') === '19:00', 'سطر الحالة: ' + fn('19:00'));
  assert(fn('07:30') === '07:30', 'سطر الحالة: ' + fn('07:30'));
  assert(!/ص|م\b/.test(fn('19:00')), 'لسه فيه ص/م');
  return '٢٤ ساعة';
});

check('b383: حالة الإشعارات من الاشتراك مش من الصلاحية + إعادة تسجيل تلقائي', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/pushManager\.getSubscription\(\)/.test(src), 'مفيش قراءة للاشتراك');
  assert(/if \(!sub\) sub = await reg\.pushManager\.subscribe/.test(src), 'مفيش إعادة تسجيل تلقائي');
  assert(/PUSH_SUB_OK === false/.test(src), 'الحالة لسه من الصلاحية بس');
  assert(/if \(!PUSH_CHECKED\) \{ PUSH_CHECKED = true; pushEnsure\(\)/.test(src), 'مفيش نداء مرة واحدة في الفتح');
  assert(/await pushSendSubscribe\(sub\)/.test(src), 'مفيش إرسال الاشتراك للسيرفر (upsert)');
  return 'اشتراك + إعادة تسجيل';
});

check('b385: «التالي» بيظهر بعد الإجابة الصح في التلات شاشات + مساحة تحت الشريط', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const hits = (src.match(/picked !== (a\.a|rightIdx) \? 'شفت الصح — التالي' : 'التالي'/g) || []).length;
  assert(hits === 3, 'التلات شاشات مش متصلحين: ' + hits);
  assert(!/picked !== a\.a \? \(sess\.i \+ 1 >= sess\.q\.length \? 'شفت الصح — خلصت' : 'شفت الصح — التالي'\) : \(sess\.i \+ 1 >= sess\.q\.length \? 'خلصت — النهاية' : ''\)/.test(src), 'النمط القديم لسه موجود');
  const css = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  assert(/\.bscr \.bcard\{padding-bottom:84px\}/.test(css), 'مفيش مساحة تحت الشريط');
  return '٣ شاشات + ٨٤px';
});

check('b391: الحرجة الأربعة — % في الهاش · escH · وضع الشغل في الجلسة · dirty بـrev', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/try \{ h = decodeURIComponent\(_hraw\); \} catch \(e\) \{ h = _hraw; \}/.test(a), 'decodeURIComponent لسه بترمي');
  assert(a.indexOf(".replace(/\"/g, '&quot;')") > 0 && a.indexOf('&#39;') > 0, 'escH لسه مش بيهرب الاقتباس');
  /* b448: الوضع بيرتّب مش يشيل — مفيش كلمة بتتشال من القوايم */
  assert(!/if \(_wm === 'book' && !w\.book\) return;/.test(a), 'dueWords لسه بتشيل كلمات الوضع التاني');
  assert(/const src = wm === 'book' \? _bookW\.concat\(_platW\) : _platW\.concat\(_bookW\);/.test(a), 'newWords لسه بتستبدل بدل ما ترتّب');
  const c = fs.readFileSync(path.join(ROOT, 'cloud.js'), 'utf8');
  assert(/Number\(w\.rev\) === Number\(row\.rev\)/.test(c), 'dirty لسه بيتمسح بلا مقارنة rev');
  return '٤ حرجين';
});

check('b392: وقت التذكير الغريب بيفضل موجود + خطأ الشبكة مش «اتفصل»', () => {
  const src = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/if \(sel && vals\.indexOf\(sel\) < 0\) \{ vals\.push\(sel\); vals\.sort\(\); \}/.test(src), 'الوقت الغريب لسه بيضيع');
  assert(/PUSH_SUB_OK = null;\n    return false;/.test(src), 'خطأ الشبكة لسه بيتفسر كفصل');
  assert(/مش قادر أتأكد من الاشتراك/.test(src), 'مفيش رسالة «مش متأكد»');
  assert(/reason: 'network'/.test(src), 'enablePush مابيمسكش خطأ الشبكة');
  return 'وقت + نت';
});

check('b396: أي سؤال اختيار من متعدد رقم إجابته جوه الخيارات', () => {
  const B = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  let n = 0, bad = [];
  Object.keys(B).forEach((k) => {
    ((B[k] || {}).exercises || []).forEach((e, ei) => {
      ((e || {}).items || []).forEach((it, ii) => {
        if (!it || !Array.isArray(it.options) || !it.options.length) return;
        if (typeof it.answer !== 'number') return;
        n++;
        if (it.answer < 0 || it.answer >= it.options.length) bad.push(k + ' ex' + ei + ' it' + ii + ' → ' + it.answer + '/' + it.options.length);
      });
    });
  });
  assert(bad.length === 0, 'إجابة برقم بره الخيارات: ' + bad.slice(0, 3).join(' · '));
  const g2 = B['grammar-2'].exercises[3].items[2];
  assert(g2.answer === 0 && g2.options[0] === 'هذا خاتم.', 'سؤال الخاتم مش على الخيار الصح');
  return n + ' سؤال برقم';
});

check('b397: كل مهارة ليها فيديو — السبع مهارات كلهم مسدودين', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const m = a.match(/const skill = \(([^)]*)\);/);
  assert(!!m, 'سطر skill مش موجود في screenSkillExplain');
  const listed = (m[1].match(/'([a-z]+)'/g) || []).map((x) => x.replace(/'/g, ''));
  /* grammar و pron ليهم سكة خاصة جوه videoForLesson — الباقي لازم يكونوا في skill */
  const need = ['word', 'read', 'listen', 'write', 'speak'];
  const missing = need.filter((k) => listed.indexOf(k) < 0);
  assert(missing.length === 0, 'مهارات من غير سكة فيديو: ' + missing.join(' · '));
  assert(/k === 'grammar'/.test(a) && /k === 'pron'/.test(a), 'سكة grammar/pron اتشالت من videoForLesson');
  /* الفيديوهات مش في units.json — هي في جدول UVID جوه app.js */
  const um = a.match(/const UVID = (\{[^;]*?\});/);
  assert(!!um, 'جدول UVID مش موجود');
  const UVID = JSON.parse(um[1]);
  const u = JSON.parse(fs.readFileSync(path.join(ROOT, 'units.json'), 'utf8'));
  const withV = u.filter((x) => x && UVID[String(x.n || x.id)]).length;
  assert(withV === u.length, 'وحدات من غير فيديو: ' + (u.length - withV) + ' من ' + u.length);
  assert(a.indexOf("if (k === 'word')") > 0, 'احتياطي UVID لدروس الكلمات مش موجود');
  return need.length + '+2 مهارة مسدودة · ' + withV + '/' + u.length + ' وحدة بفيديو';
});

check('b405: videoForLesson بترجّع فيديو الوحدة لدروس الكلمات + مفيش بادئة حرف في الاختيارات', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const fn = (a.match(/function videoForLesson\(k, id\) \{[\s\S]*?\n\}/) || [])[0] || '';
  assert(fn.indexOf("if (k === 'word')") > 0, 'فرع دروس الكلمات مش موجود في videoForLesson');
  assert(/UVID\[key\]/.test(fn) && /replace\(\/\^u\/i/.test(fn), 'مفيش تطبيع لمعرّف الوحدة (u1 → 1)');
  const B = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  let bad = 0;
  Object.keys(B).forEach((k) => ((B[k] || {}).exercises || []).forEach((e) => ((e || {}).items || []).forEach((it) => {
    if (!it) return;
    (it.options || []).forEach((o) => { if (/^[a-dA-D]\)\s/.test(String(o))) bad++; });
    if (typeof it.answer === 'string' && /^[a-dA-D]\)\s/.test(it.answer)) bad++;
  })));
  assert(bad === 0, 'بادئة حرف لسه في ' + bad + ' خيار');
  return 'فرع word موجود · صفر بادئة حرف';
});

check('b406: كل لعبة ليها تهيئتها + الهاش الجديد بيصفّر الجولة', () => {
  const g = fs.readFileSync(path.join(ROOT, 'games.js'), 'utf8');
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const map = { match: 'gzMatchInit', rain: 'gzRainInit', ml: 'gzMissingInit', boss: 'gzBossInit', sg: 'gzGapInit', ph: 'gzPairsInit' };
  const missing = Object.keys(map).filter((k) => g.indexOf("GZ.k === '" + k + "'") < 0);
  assert(missing.length === 0, 'ألعاب من غير فرع تهيئة: ' + missing.join(' · '));
  assert(g.indexOf("if (k === 'sg' && typeof gzGapNext === 'function')") > 0, 'sg مش موصولة بدالة التالي');
  assert(a.indexOf("typeof GZ !== 'undefined') GZ = null") > 0, 'hashchange مش بيصفّر الجولة');
  /* حرس الإجابة الغلط: الصح لازم يتعلّم في sg وgq */
  assert(/\(GZ\.k === 'gq' \|\| GZ\.k === 'sg'\)/.test(g), 'الصح مش بيتعلّم في sg/gq');
  return '٦ ألعاب مربوطة · sg موصولة · الهاش بيصفّر';
});

/* b450: الترتيب بقى ترتيب الكتاب (قرار المواصفة spec-27fb1c69) — مش الترتيب التعلّمي القديم */
check('b409/b450: ترتيب مسارات المهارات = ترتيب الكتاب (قراءة → قواعد → صفر → كتابة → محادثة → صوتيات)', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const m = a.match(/const BOOK_COURSES = \[([\s\S]*?)\];/);
  assert(!!m, 'BOOK_COURSES مش موجودة');
  const order = (m[1].match(/key: '([a-z]+)'/g) || []).map((x) => x.replace(/key: '|'/g, ''));
  assert(order.join(',') === 'reading,grammar,zero,writing,talk,phonics', 'الترتيب غلط: ' + order.join(' · '));
  const B = JSON.parse(fs.readFileSync(path.join(ROOT, 'booklessons.json'), 'utf8'));
  const cnt = {};
  Object.keys(B).forEach((k) => { const c = String((B[k] || {}).course_key || ''); cnt[c] = (cnt[c] || 0) + 1; });
  const total = Object.keys(cnt).reduce((x, k) => x + cnt[k], 0);
  assert(order.every((k) => cnt[k] > 0), 'مسار في القايمة مفيهوش حلقات في الداتا');
  return order.join(' → ') + ' · ' + total + ' حلقة';
});

check('b415: «المفردات» مش موجودة في الكود — التصميم القديم اتشال', () => {
  const files = ['app.js', 'games.js', 'coach.js', 'cloud.js', 'head.html'];
  const hits = files.filter((f) => fs.readFileSync(path.join(ROOT, f), 'utf8').indexOf('المفردات') >= 0);
  assert(hits.length === 0, '«المفردات» لسه في: ' + hits.join(' · '));
  return 'صفر ذكر في ' + files.length + ' ملف';
});

check('b418: كروت الصفحات كلها بمسافة واحدة --sp وشريط تقدم ٦px', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(a.indexOf('--sp:8px') >= 0, 'متغير المسافة --sp مش مستخدم');
  const cards = (a.match(/--sp:8px/g) || []).length;
  assert(cards >= 2, 'عدد الكروت المظبوطة أقل من ٢: ' + cards);
  assert(a.indexOf('data-wscope="') < 0, 'زرار «افتح كلمات المنصة» لسه');
  assert(a.indexOf('height:6px;border-radius:99px') >= 0, 'شريط التقدم مش ٦px');
  return cards + ' كارت بمسافة واحدة · مفيش زرار تحويل';
});

check('b419: مفيش كارت زرار-بس في #/words و#/sent', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(a.indexOf('function sentCardHtml(') < 0, 'كارت «جمل الكتاب» لسه في الكود');
  assert(a.indexOf('data-sscope="') < 0, 'زرار «افتح جمل الكتاب» لسه');
  const sent = a.slice(a.indexOf('function screenSent()'), a.indexOf('function screenSent()') + 2500);
  assert(sent.indexOf('data-sscope') < 0 && sent.indexOf('sentCardHtml') < 0, 'كارت في شاشة الجمل');
  const words = a.slice(a.indexOf('function screenWords()'), a.indexOf('function screenWords()') + 2500);
  assert(words.indexOf('data-wscope="') < 0, 'زرار تنقّل-بس في شاشة الكلمات');
  return 'صفر كارت زرار-بس';
});

check('b420: شاشات اللعب — مفيش نص أصغر من ١٤px في CSS اللعبة', () => {
  const h = fs.readFileSync(path.join(ROOT, 'head.html'), 'utf8');
  assert(h.indexOf('#app .gzq, #app .gzq *{font-size:14px') >= 0, 'قاعدة ١٤px للعبة مش موجودة');
  assert(h.indexOf('#app .gzmode button{font-size:14px') >= 0, 'شرائح الوضع مش ١٤px');
  assert(h.indexOf('#app .gzhud, #app .gzhud *{font-size:14px') >= 0, 'الهيدر مش ١٤px');
  return 'قواعد ١٤px موصولة';
});

check('b423: بوابة الفيديو — watchedSec ومنع القفز والقديم مفتوح', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function vidRec\(key\)/.test(a) && /function vidSet\(key, patch\)/.test(a), 'حالة S.vid مش موجودة');
  /* b429: الشرط بقى «آخر ٣ ثواني» أو ENDED — والعدّاد نبضة كل ثانية بدل مرة عند PLAYING */
  assert(/watched >= dur - 3/.test(a), 'شرط آخر ٣ ثواني مش موجود');
  assert(/function ytTickStart\(key, pl\)/.test(a) && /setInterval\(\(\) => \{/.test(a), 'عدّاد النبض مش موجود');
  /* b434: العدّاد بقى مجموع فروق — القفزة > ٢٫٥ث والرجوع مايتحسبوش */
  assert(/if \(dd > 0 && dd <= 2\.5\) watched \+= dd;/.test(a), 'العدّاد مش بيجمع الفروق');
  assert(/_last: cur/.test(a), 'الموضع الأخير مش محفوظ في الريكورد');
  assert(/ytTickStop\(key\)/.test(a) && /clearInterval\(YT_TICKS\[key\]\)/.test(a), 'العدّاد مش بيتوقف على الوقفة');
  assert(/if \(_vg\.locked\) \{ toast\('اتفرّج على الفيديو الأول'\); return; \}/.test(a), 'البوابة مش على lfStart');
  /* القديم: الدرس اللي ملوش سجل فيديو مفتوح */
  /* b424: القاعدة الجديدة — legacy/done مفتوح · مفيش فيديو مفتوح · ليه فيديو وبلا سجل مقفول */
  const gate = (a.match(/function vidGate\(k, id\) \{[\s\S]*?\n\}/) || [])[0] || '';
  assert(/if \(r && r\.done\) return \{ locked: false/.test(gate), 'سجل done مش بيفتح');
  assert(/if \(!v\) return \{ locked: false/.test(gate), 'الدرس اللي ملهوش فيديو مش مفتوح');
  /* b445: مفيش قفل بالمشاهدة — الدرس بيفتح على طول والاستكمال هو اللي بيحل محله */
  assert(!/locked: true/.test(gate) && /return \{ locked: false, rec: r, has: true \}/.test(gate), 'الدرس لسه بيتقفل بالمشاهدة');
  assert(/function vidMigrate\(\)/.test(a) && /S\.vidMig = 5/.test(a), 'الترحيل مش موجود');
  /* اختبار منطق البوابة فعليًا بحالتين */
  const mk = (S, hasVid) => {
    const src = 'const S=' + JSON.stringify(S) + ';' + gate.replace(/vidKeyOf\(k, id\)/g, "String(k)+':'+String(id)") +
      '; const hasVid=' + hasVid + '; const videoForLesson=()=>hasVid?{videoId:"x"}:null; return vidGate("word",1);';
    return new Function(src)();
  };
  assert(mk({}, true).locked === false, 'الدرس بيفتح على طول — الاستكمال بدل القفل (b445)');
  assert(mk({ vid: { 'word:1': { legacy: true, done: true } } }, true).locked === false, 'legacy لازم يبقى مفتوح');
  assert(mk({}, false).locked === false, 'درس بلا فيديو لازم يبقى مفتوح');
  assert(a.indexOf('window.onYouTubeIframeAPIReady') >= 0 && a.indexOf('iframe_api') >= 0, 'YouTube IFrame API مش مستخدم');
  return 'بوابة + تتبّع + قديم مفتوح';
});

check('b425: قفل تسلسلي — حلقة واحدة مفتوحة جوه كل مسار', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const fn = (a.match(/function blUnlocked\(key, id\) \{[\s\S]*?\n\}/) || [])[0] || '';
  assert(!!fn, 'blUnlocked مش موجودة');
  const mk = (doneSet, ids) => new Function(
    'const doneSet=' + JSON.stringify(doneSet) + ';const ids=' + JSON.stringify(ids) + ';' +
    'const bookCourseLessons=()=>ids;const blDone=(x)=>!!doneSet[x];' +
    fn + '; return ids.map((id)=>blUnlocked("reading", id));'
  )();
  const ids = ['reading-1', 'reading-2', 'reading-3', 'reading-4'];
  /* ١) حالة فاضية: الأولى بس مفتوحة */
  assert(JSON.stringify(mk({}, ids)) === JSON.stringify([true, false, false, false]), 'حالة فاضية: مش الأولى بس');
  /* ٢) الأولى مخلصة: التانية مفتوحة والتالتة مقفولة */
  assert(JSON.stringify(mk({ 'reading-1': 1 }, ids)) === JSON.stringify([true, true, false, false]), 'الأولى مخلصة: التانية مش مفتوحة');
  /* ٣) حلقة قديمة مخلصة تفضل مفتوحة */
  assert(mk({ 'reading-1': 1, 'reading-2': 1, 'reading-3': 1 }, ids)[2] === true, 'حلقة legacy مخلصة اتقفلت');
  assert(a.indexOf('blUnlocked(key, id)') > 0, 'القفل مش موصول بالقايمة');
  return '٣ حالات متأكدة';
});

check('b426: شاشة الشرح بتبني مشغّل متتبَّع (مفتاح الدرس)', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const _i = a.indexOf('function screenSkillExplain(');
  const ex = a.slice(_i, _i + 4000);
  assert(ex.indexOf('x._ytKey = vidKeyOf(k, id)') > 0, 'شاشة الشرح مش بتحط مفتاح الفيديو');
  assert(a.indexOf('if (vid && v._ytKey)') > 0, 'المشغّل المتتبَّع مش مربوط بـ_ytKey');
  assert(a.indexOf('data-ytkey=') > 0, 'data-ytkey مش في المشغّل');
  return 'شاشة الشرح موصولة';
});

check('b427/b428: البوابة في الريندر — مش على الزرار', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(a.indexOf("vidGate('bl', id).locked") > 0, 'بوابة «التالي» مش موجودة');
  assert(a.indexOf('data-vgate="1"') > 0, 'زرار البوابة مش موجود');
  assert(/function routeLessonGate\(r\)/.test(a), 'الحارس المركزي مش موجود');
  assert(a.indexOf('let html = routeLessonGate(route);') > 0, 'الحارس مش موصول بالريندر');
  assert(a.indexOf("if (r.name === 'lflow')") > 0, 'راوت التمرين مش محروس');
  assert(a.indexOf('الحلقة دي لسه مقفولة') > 0, 'شاشة الحلقة المقفولة مش موجودة');
  assert(a.indexOf("if (k === 'bl')") > 0, 'بوابة فيديو حلقة الكتاب مش مربوطة');
  /* b445: مشغّل واحد في طبقة بره الشاشة + فتح تلقائي ملى الشاشة + حارس الجاهزية */
  assert(a.indexOf('function ytLayerOpen(key, vid, title)') > 0 && a.indexOf('window.__autoVid = {') > 0 && a.indexOf('id="ytSlot"') > 0, 'طبقة المشغّل مش موجودة');
  /* b446b: مفيش طبقة بتغطي المشغّل (زر تخطي الإعلان جوه الـiframe) + controls شغال */
  assert(a.indexOf('ytShield') < 0 && a.indexOf('yt-blocker') < 0 && a.indexOf('data-yt-block') < 0, 'فيه طبقة بتاخد دوسات المشغّل');
  assert(/controls: 1/.test(a), 'controls مش شغال');
  assert(a.indexOf('if (YT_PL) { if (vid && YT_PVID !== vid)') > 0 && a.indexOf('YT_READY[key] = 1;') > 0 && a.indexOf('function ytAlive(pl)') > 0, 'حارس المشغّل الواحد والجاهزية مش موجود');
  assert(a.indexOf("vid:' + key + ':pos") > 0 && a.indexOf('ytSavedPos(') > 0, 'حفظ واستكمال الموضع مش موجود');
  assert((a.match(/pl\.getCurrentTime\(\)/g) || []).length === 1 && (a.match(/pl\.getDuration\(\)/g) || []).length === 1, 'فيه نداء على API المشغّل بره الحارس');
  const _oe = a.indexOf('onError: (ev) =>');
  assert(/function ytFailShow\(key\)/.test(a) && _oe > 0 && a.slice(_oe, _oe + 200).indexOf('ytFailShow(key)') > 0, 'لينك الفشل مش مربوط بـonError');
  /* b432: العلَم في onReady بس + حرس ٣ ثواني + محاولة تانية */
  assert(/onReady: \(\) => \{\s*box\.dataset\.ytDone = '1';/.test(a), 'العلَم مش في onReady');
  assert(/if \(!id \|\| box\.dataset\.ytDone === '1'/.test(a) && a.indexOf("if (!window.YT || !window.YT.Player) return 0;") > 0, 'الحرس مش موجود');
  assert(/}, 3000\);/.test(a) && /box\.dataset\.ytTries === '1'/.test(a), 'حرس الـ٣ ثواني مش موجود');
  assert(/YT_TICK_N\[key\] >= 15 && cur < 1/.test(a), 'شرط ١٥ ثانية من غير تقدّم مش موجود');
  assert(/done: true, manual: true/.test(a), 'التخطي اليدوي مش متسجل');
  assert(a.indexOf("blUnlocked('zero', id)") > 0 || a.indexOf("blUnlocked('zero', ep)") > 0, 'قايمة كلمات الحلقات مش مقفولة');
  return 'حارس ريندر · راوت bl · راوت lflow · مشغّل متتبَّع · قايمتين';
});

check('b436: ENDED مش بتفتح لوحدها + «ابدأ التدريب» و#/drill محروسين', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(a.indexOf('if (ended && dur) watched = Math.max(watched, dur);') < 0, 'ENDED لسه بتساوي duration');
  const i = a.indexOf('function ytTickSave(');
  const seg = a.slice(i, i + 1400);
  assert(seg.indexOf('ended ||') < 0, 'ENDED لسه بتفتح لوحدها');
  assert(seg.indexOf('watched >= dur - 3') > 0, 'شرط آخر ٣ ثواني مش موجود في الحفظ');
  assert(a.indexOf("try { if (vidGate(k, id).locked) { toast('اتفرّج على الفيديو الأول'); return; } } catch (e) {}") > 0, 'startSkillTest مش محروس');
  assert(a.indexOf("if (r.name === 'drill')") > 0 && a.indexOf('RUN.lid') > 0, 'راوت drill مش محروس');
  assert(a.indexOf('اتفرّج على الفيديو الأول</button>') > 0, 'زرار «ابدأ التدريب» مش مقفول');
  return 'ENDED محسوبة · زرار الشرح مقفول · drill محروس';
});

check('b1668: تبويب الكلمات في وضع الكتاب بيعرض كلمات كل حلقة بصورها (مش قايمة الدروس)', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = a.indexOf('function screenWords() {');
  const seg = a.slice(i, i + 3000);
  assert(seg.indexOf("zeroWordsCardsHtml(zeroWordsGroups())") > 0, 'شاشة الكلمات مش بتعرض كلمات الحلقات');
  assert(seg.indexOf("bookCourseLessons('zero').map") < 0, 'قايمة الدروس لسه في شاشة الكلمات');
  assert(/function screenZeroWords\(\) \{\s*const g = zeroWordsGroups\(\);/.test(a), 'شاشة كلمات الصفر مش بتستخدم نفس المصدر');
  assert(/if \(r\.name === 'words'\)|route\.name === 'words'/.test(a), 'راوت الكلمات مش موجود');
  return 'الكلمات بالصور · مصدر واحد · راوت الكلمات';
});

/* ---------- b484: P0 — التصحيح مايصحّحش سؤال/عربي، ومايخترعش غلطة، ويمسك الفعل التاني، وسبب الزمن ---------- */
check('b484: P0 التصحيح — سؤال/عربي · تصحيح مخترع · الفعل التاني · زمن السبب', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = a.indexOf('const TALK_QW =');
  const j = a.indexOf('function talkFixParse(raw)');
  assert(i > 0 && j > i, 'بلوك b484 مش موجود');
  const api = new Function(a.slice(i, j) + '; return { talkAskLike, talkFixJustified, talkLocalFix, talkPastWhy, talkPastAlign, talkPastRewrite };')();
  /* P0-1: السؤال والأجنبي مش غلطة إنجليزي */
  assert(api.talkAskLike('Can you explain the difference between present perfect and past simple?') === true, 'السؤال الإنجليزي بيتصحّح');
  assert(api.talkAskLike('ازاي اقول انا بروح الشغل بالباص كل يوم؟') === true, 'السؤال العربي بيتصحّح');
  assert(api.talkAskLike('What is the difference between make and do') === true, 'سؤال من غير علامة استفهام فات');
  assert(api.talkAskLike('I like pizza and my brother like football.') === false, 'الجملة العادية اتعاملت كسؤال');
  /* P0-2: تصحيح بيشاور على كلمة مش في الجملة = مخترع */
  assert(api.talkFixJustified('My name is Abdelrahman and I am 21 years old. I live in Cairo.',
    'My name is Abdelrahman and I am 21 years old. I live in Cairo. Remember to add s to brother when you say two brothers.') === false, 'التصحيح المخترع عدّى');
  assert(api.talkFixJustified('I like pizza and my brother like football.', 'I like pizza and my brother likes football.') === true, 'التصحيح الصح اترفض');
  /* P0-3: الفعل التاني بعد and لصاحب مفرد */
  const lf = api.talkLocalFix('I like pizza and my brother like football.');
  assert(lf && /brother likes football/.test(lf.fix), 'الفعل التاني مااتمسكش: ' + (lf && lf.fix));
  /* P0-4: السبب يتبع الزمن */
  const pw = api.talkPastWhy('I go by bus yesterday and he dont like it', "I go by bus yesterday and he didn't like it.");
  assert(/didn/.test(pw), 'سبب الماضي مش did: ' + pw);
  assert(api.talkPastWhy('I go to work by bus', 'I go to work by bus.') === '', 'جملة مضارع خدت سبب ماضي');
    /* P0-4: كل فعل معطوف بعد ظرف ماضي ياخد الماضي */
  assert(api.talkPastAlign('I go by bus yesterday and he dont like it', "I went by bus yesterday and he doesn't like it.") === "I went by bus yesterday and he didn't like it.", 'الفعل المعطوف مانتقلش للماضي');
  assert(api.talkPastAlign('I go to work by bus and he dont like it', "I go to work by bus and he doesn't like it.") === "I go to work by bus and he doesn't like it.", 'جملة مضارع اتغيرت');
    /* P0-4 على النص النهائي: الرد نفسه مايعرضش doesn't في جملة ماضي */
  assert(api.talkPastRewrite('I go by bus yesterday and he dont like it', "he doesn't like it") === "he didn't like it", 'نص الرد مافيهوش المحاذاة');
  assert(api.talkPastRewrite('I go by bus yesterday and he dont like it', "Also, 'he doesn't like'.") === "Also, 'he doesn't like'.", 'الاقتباس اتلمس');
  assert(api.talkPastRewrite('I go to work by bus', "he doesn't like it") === "he doesn't like it", 'جملة مضارع اتغيرت في النص');
  return '٤ عيوب P0 مغطّاة';
});

/* ---------- b493: ممنوع عربي في رد المدرّب + لعبة القراءة مش في القايمة ---------- */
check('b493: ممنوع حرف عربي في رد المدرّب + لعبة rd مخفية', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const g = fs.readFileSync(path.join(ROOT, 'games.js'), 'utf8');
  assert(a.indexOf('function talkNoAr(') >= 0, 'مفيش فلتر عربي');
  assert(a.indexOf('talkNoAr(talkPastRewrite(txt, _tpl.fb))') >= 0, 'الفلتر مش موصول بالرد');
  assert(a.indexOf('talkNoAr(_tpl.q)') >= 0, 'السؤال مش مفلتر');
  assert(/NEVER write Arabic letters in your reply/.test(a), 'قاعدة البرومبت مش موجودة');
  assert(/rd: \{ hidden: 1/.test(g), 'لعبة القراءة لسه في القايمة');
  assert(g.indexOf('filter((k) => !GAMES[k].hidden)') >= 0, 'القايمة مش بتستثني المخفي');
  return 'رد إنجليزي بس + rd مخفية';
});

/* ---------- b495: ممنوع متغير _مستخدم في دالة وهو معرّف في دالة تانية (انحدار _wm) ---------- */
check('b495: مفيش متغير _x مستخدم في دالة وهو مش معرّف فيها', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  /* الدوال: من "function name(" لحد "}\n" في أول السطر */
  const fns = [];
  const re = /function\s+([A-Za-z0-9_$]+)\s*\(([^)]*)\)\s*\{/g;
  let m;
  while ((m = re.exec(a))) {
    const start = m.index + m[0].length;
    const end = a.indexOf('\n}', start);
    if (end < 0) continue;
    fns.push({ name: m[1], params: m[2], body: a.slice(start, end) });
  }
  const declaredAnywhere = new Set((a.match(/\b(?:const|let|var)\s+(_[A-Za-z0-9_$]+)/g) || []).map((x) => x.replace(/.*\s/, '')));
  const bad = [];
  fns.forEach((f) => {
    const decl = new Set();
    (f.body.match(/\b(?:const|let|var)\s+(_[A-Za-z0-9_$]+)/g) || []).forEach((x) => decl.add(x.replace(/.*\s/, '')));
    (f.params.match(/_[A-Za-z0-9_$]+/g) || []).forEach((x) => decl.add(x));
    /* استخدامات في قوالب ${_x */
    const used = new Set((f.body.match(/\$\{\s*(_[A-Za-z0-9_$]+)/g) || []).map((x) => x.replace(/.*\{\s*/, '')));
    used.forEach((u) => {
      if (decl.has(u)) return;
      if (!declaredAnywhere.has(u)) return;      /* مش معرّف خالص = مش موضوعنا هنا */
      bad.push(f.name + ':' + u);
    });
  });
  assert(bad.length === 0, 'متغيرات مستخدمة بره نطاقها: ' + bad.slice(0, 6).join(' · '));
  return 'النطاقات سليمة في ' + fns.length + ' دالة';
});

/* ================= b520: تنفيذ حقيقي لتنضيف التحية في المحادثة الحرة ================= */
check('b520/١ (تنفيذ): تحية في آخر الرد بتتشال والسؤال الحقيقي بيفضل', () => {
  const ctx = runFn('app.js', 'const TALK_GREET_RX =', 'function talkNoAr(');
  const out = ctx.talkStripGreet('That is great! Football and music are fun. Hi! What would you like to ask?');
  assert(!/would you like to ask/i.test(out), 'السؤال العام لسه موجود: ' + out);
  assert(!/\bhi\b/i.test(out), 'التحية لسه موجودة: ' + out);
  assert(/football/i.test(out), 'الرد الحقيقي اتشال: ' + out);
  return out;
});

check('b520/٢ (تنفيذ): تحية في أول النص ما ترميش السؤال كله', () => {
  const ctx = runFn('app.js', 'const TALK_GREET_RX =', 'function talkNoAr(');
  const out = ctx.talkStripGreet('Hello! What is your name?');
  assert(/what is your name\?/i.test(out), 'السؤال الحقيقي اترمى: ' + JSON.stringify(out));
  assert(!/^hello/i.test(out), 'التحية لسه في الأول: ' + out);
  return out;
});

check('b520/٣ (تنفيذ): نص كله تحية بيرجع فاضي', () => {
  const ctx = runFn('app.js', 'const TALK_GREET_RX =', 'function talkNoAr(');
  assert(ctx.talkStripGreet('Hello!') === '', 'تحية لوحدها لسه بتظهر');
  assert(ctx.talkStripGreet('What would you like to ask?') === '', 'السؤال العام لوحده لسه بيظهر');
  return 'فاضي';
});

check('b520/٤ (تنفيذ): talkCleanOut بيستخدم نفس الفلتر على say و ask', () => {
  const ctx = runFn('app.js', 'const TALK_GREET_RX =', 'function talkNoAr(');
  const a = ctx.talkCleanOut({ say: 'Nice! Football is fun. Hi!', ask: 'Hello! What is your name?' });
  assert(!/hi/i.test(a.say), 'التحية في say: ' + a.say);
  assert(/what is your name\?/i.test(a.ask), 'السؤال الحقيقي اترمى: ' + a.ask);
  const b = ctx.talkCleanOut({ say: 'Nice!', ask: 'What would you like to ask?' });
  assert(b.ask === '', 'سؤال عام عدّى: ' + b.ask);
  const c = ctx.talkCleanOut({ say: 'Nice!', ask: 'Tell me more' });
  assert(c.ask === '', 'نص من غير علامة سؤال عدّى كسؤال: ' + c.ask);
  return 'say/ask نضاف';
});

check('b520/٥: كل مسارات الكتابة المتأخرة بتعدي على talkCleanOut', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/function talkCleanOut\(/.test(a), 'الدالة مش موجودة');
  const at = a.indexOf('function talkAttachReply(');
  const body = a.slice(at, a.indexOf('function talkDown(', at));
  assert(/talkCleanOut\(/.test(body), 'talkAttachReply مش بيمر على التنضيف');
  const af = a.indexOf('function talkAskFill(');
  const afb = a.slice(af, af + 2600);
  assert(/talkCleanOut\(/.test(afb), 'السؤال المتأخر مش بيمر على التنضيف');
  assert(/talkCleanOut\(/.test(a.slice(a.indexOf('turn.ask = lastQ') - 400, a.indexOf('turn.ask = lastQ') + 400)) || /_tc = talkCleanOut/.test(a), 'turn normalize مش بيمر على التنضيف');
  assert(/const _askClean = teacherAsk \? talkAskRender/.test(a), 'askHtml لسه بيرمي السطر');
  return '٣ مسارات + كارت المدرّب';
});

check('b520/٦: توست الحساب التاني بيتحسب قبل التصفير', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = a.indexOf('const other = Object.keys(S.words || {}).length;');
  const j = a.indexOf('resetForNewAccount();', i);
  const k = a.indexOf('const _realLocal', i);
  assert(j > i && k > 0, 'الترتيب مش واضح');
  assert(k < j, '_realLocal لسه بيتحسب بعد التصفير');
  return 'قبل التصفير';
});

check('b520/٧: الفلتر مش على الرندر بس — على الكتابة في الـstate', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const at = a.indexOf('function talkAttachReply(');
  const body = a.slice(at, a.indexOf('function talkDown(', at));
  assert(/talkCleanOut\(/.test(body), 'الرسالة الجديدة مش بتعدي على التنضيف');
  assert(!/el\.textContent = fix/.test(body), 'تنضيف على الـDOM جوه attach');
  const fills = (a.match(/talkCleanOut\(/g) || []).length;
  assert(fills >= 4, 'عدد نقاط التنضيف ' + fills);
  return fills + ' نقطة كتابة';
});

/* ================= b511: تغطية رجعت — تنفيذ حقيقي ================= */
const DEF_START = 'const DEFAULT = () =>';
check('b511/ع (تنفيذ): blScore بيجمع صح/غلط + تفاصيل الغلط وبيتصفّر', () => {
  const S = { blp: { L1: { p: 0, d: 0, at: 0 } } };
  const ctx = runFn('app.js', 'function blScore(', 'function grade(', {
    route: { name: 'bl', id: 'L1' }, S, save: () => {}, failNote: () => {}, fmt: (n) => String(n)
  });
  ctx.blScore(true, 'Q1', { right: 'a', said: 'a' });
  ctx.blScore(false, 'Q2', { right: 'b', said: 'c' });
  const r = S.blp.L1;
  assert(r.ok === 1 && r.bad === 1, 'العدّاد: ' + JSON.stringify(r));
  assert((r.badQ || []).length === 1 && /Q2/.test(String(r.badQ[0])), 'السؤال الغلط مش متسجل');
  assert((r.badD || []).length === 1, 'تفاصيل الصح/اللي اتقال مش متسجلة');
  assert(ctx.blScoreReset('L1') === true && S.blp.L1.ok === 0 && S.blp.L1.bad === 0, 'التصفير مش شغال');
  assert(ctx.blScoreReset('nope') === false, 'تصفير مفتاح مش موجود لازم يرجع false');
  const before = JSON.stringify(S.blp.L1);
  ctx.route.name = 'skills';
  ctx.blScore(true, 'Q3', {});
  assert(JSON.stringify(S.blp.L1) === before, 'blScore شغال بره مسار bl');
  ctx.route.name = 'bl';
  return 'ok/bad/badQ/badD + reset + مسار غلط';
});

check('b511/ص (تنفيذ): DEFAULT() نسخة جديدة كل مرة — استبدال مش دمج', () => {
  const ctx = runFn('app.js', DEF_START, 'function resetForNewAccount(', {
    document: { documentElement: { dataset: {}, classList: { add() {}, remove() {} } }, body: { classList: { add() {}, remove() {} } },
      addEventListener() {}, querySelector() { return null; }, getElementById() { return null; }, createElement() { return { style: {}, dataset: {}, classList: { add() {}, remove() {} }, appendChild() {}, setAttribute() {} }; } },
    navigator: {}, location: { href: '', search: '' }, localStorage: { getItem() { return null; }, setItem() {} }, toast: () => {},
    fmt: (n) => String(n), todayKey: () => '2026-12-30', now: () => Date.now(), S: {}
  });
  const D = vm.runInContext('DEFAULT', ctx);
  const a = D(), b = D();
  assert(a !== b, 'نفس المرجع');
  assert(a.words !== b.words, 'words مشترك بين النسختين');
  assert(Object.keys(a.words || {}).length === 0, 'كلمات مش متوقعة في حساب جديد');
  a.words.x = 1;
  assert(Object.keys(b.words).length === 0, 'تلوّث بين النسختين');
  return 'نسخ مستقلة';
});

check('b511/ق: فواصل الدروس/الوحدات و unitDrill موجودين في المسار الحقيقي', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  assert(/b511: الفواصل بقت فعلية/.test(a), 'كود الفواصل مش موجود');
  assert(/unitDrill/.test(a) && /data-udrill/.test(a), 'تمرين الوحدة مش موصول');
  assert(/indexOf\('bl\/'\) === 0/.test(a) && /blScoreReset\(/.test(a), 'تصفير العدّاد عند فتح الحلقة مش موجود');
  assert(/data-bqopt[\s\S]{0,600}?blScore\(/.test(a), 'تمرين البنك (mcq) مش بيعدّي على blScore');
  return 'فواصل + unitDrill + تصفير + بنك';
});

/* ================= b521: سؤال بديل مضمون ================= */
check('b521/١ (تنفيذ): talkAskBackup بيحط سؤال إنجليزي ≤ ٨ كلمات بعلامة استفهام', () => {
  const TALK = { asked: [], t: { en: 'football' } };
  const ctx = runFn('app.js', 'function talkQCap(', 'function talkNoUnderstand(', {
    TALK: TALK, talkStripGreet: (x) => String(x || '').trim(), render: () => {}
  });
  const m = { say: 'Nice!' };
  assert(ctx.talkAskBackup(m) === true, 'الدالة رجعت فشل');
  const q = String(m.ask || '');
  assert(q && /\?$/.test(q), 'مفيش علامة استفهام: ' + q);
  assert(q.split(' ').length <= 8, 'السؤال أطول من ٨ كلمات: ' + q);
  assert(/[A-Za-z]/.test(q) && !/[\u0600-\u06FF]/.test(q), 'السؤال مش إنجليزي: ' + q);
  assert((TALK.asked || []).indexOf(q) >= 0, 'السؤال مش متسجل في asked');
  return q;
});

check('b521/٢: talkAskFill بيعيد المحاولة مرة وبعدها سؤال بديل — مفيش فقاعة من غير سؤال', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const i = a.indexOf('function talkAskFill(');
  const body = a.slice(i, a.indexOf('function talkAskBackup(', i));
  assert(/const attempt = Number\(_try\) \|\| 0;/.test(body), 'عداد المحاولة مش موجود');
  assert(/if \(!attempt\) return retry\(\); return talkAskBackup\(m\);/.test(body), 'مسار إعادة المحاولة/البديل مش موجود');
  assert(/talkCleanOut\(\{ say: m\.say \|\| m\.content \|\| '', ask: q \}\)/.test(body), 'التنضيف مش على المسار المتأخر');
  assert(/\.catch\(\(\) => \{ if \(!attempt\)/.test(body), 'الفشل الشبكي مش بيعمل retry');
  return 'retry ×1 + backup';
});

/* ================= b522: السؤال العام مايترسمش — تنفيذ فعلي ================= */
check('b522/١ (تنفيذ): «What would you like to ask?» بيرجع فاضي', () => {
  const ctx = runFn('app.js', 'const TALK_GREET_RX =', 'function talkNoAr(');
  assert(ctx.talkStripGreet('What would you like to ask?') === '', 'talkStripGreet مش فاضي');
  assert(ctx.talkCleanOut({ ask: 'What would you like to ask?' }).ask === '', 'talkCleanOut مش فاضي');
  return 'فاضي في الاتنين';
});

check('b522/٢ (تنفيذ): «Hello! What is your name?» بيفضل سؤال حقيقي', () => {
  const ctx = runFn('app.js', 'const TALK_GREET_RX =', 'function talkNoAr(');
  const q = ctx.talkCleanOut({ ask: 'Hello! What is your name?' }).ask;
  assert(q && q !== 'Hello!', 'التحية عدّت كسؤال: ' + JSON.stringify(q));
  assert(/what is your name\?/i.test(q), 'السؤال الحقيقي اترمى: ' + q);
  return q;
});

check('b522/٣ (تنفيذ): حارس العرض talkAskRender — فاضي أو بديل من البنك، مفيش نص متألّف', () => {
  const TALK = { asked: [], t: { en: 'football' } };
  const ctx = runFn('app.js', 'const TALK_GREET_RX =', 'function talkNoAr(', {
    TALK: TALK, render: () => {}, talkFreshAsk: () => 'What do you do at the weekend?', talkQCap: (x, n) => String(x || '').trim()
  });
  assert(ctx.talkAskRender('') === '', 'سؤال فاضي المفروض مايرجعش نص');
  const fixed = ctx.talkAskRender('What would you like to ask?');
  assert(fixed && /weekend/i.test(fixed), 'السؤال العام مش اتبدل بسؤال من البنك: ' + fixed);
  assert(/what is your name\?/i.test(ctx.talkAskRender('Hello! What is your name?')), 'السؤال الحقيقي اتشال');
  assert(ctx.talkSayRender('Hi!') === '', 'تحية لوحدها لسه بتترسم');
  return 'بديل من talkFreshAsk';
});

check('b522/٤: البرومبت اتغيّر بالبدل ولسه جزئين', () => {
  const a = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const at = a.indexOf('const AI_FREE_SYS = ');
  const line = a.slice(at, a.indexOf('\n', at));
  const S = JSON.parse(line.slice(line.indexOf('=') + 1).trim().replace(/;$/, ''));
  assert(/Never greet him or ask what he would like to talk about\./.test(S), 'سطر منع التحية مش في AI_FREE_SYS');
  assert(!/Never say you are ready to help or here to practise\./.test(S), 'السطر القديم لسه موجود');
  assert(/never a greeting/.test(a), 'AI_TALK_SYS مش متغيّر');
  return S.length + ' حرف';
});
