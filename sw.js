const CACHE = 'a1w-v5.797-5a4e1646';
const ASSETS = '5a4e1646';
const SHELL = ['./', './data.js?v=' + ASSETS, './app.bundle.js?v=' + ASSETS, './manifest.webmanifest', './topicq.json', './talklib.json', './icon.svg', './icons/icon-192.png', './icons/icon-512.png', './icons/maskable-192.png', './icons/maskable-512.png', './icons/apple-touch-icon.png', './fonts/cairo-arabic-400.woff2', './fonts/cairo-arabic-700.woff2', './fonts/cairo-latin-400.woff2', './fonts/manrope-latin-700.woff2'];
self.addEventListener('install', (e) => {
  /* b161: النسخة الجديدة تاخد المكان فورًا — مفيش SW مستني التاب يتقفل */
  /* b394: كان .catch(() => {}) بيبلع فشل أصل واحد — الكاش يبقى ناقص والـSW يقول «بتشتغل أوفلاين».
     دلوقتي فشل التركيب بيفشل التركيب، والـSW القديم يفضل شغال. */
  e.waitUntil((async () => { const c = await caches.open(CACHE); await c.addAll(SHELL); await self.skipWaiting(); })());
});
self.addEventListener('activate', (e) => {
  /* b161: امسح كل كاش قديم وادّي الـSW الجديد السيطرة على التابات المفتوحة */
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k.indexOf('a1w-') === 0).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  /* سكربت الـSW نفسه عمره ما يتخزن: قراءة رقم النسخة لازم تيجي من الشبكة */
  if (url.pathname.endsWith('/sw.js')) return;
  /* b437: كاش أولًا. الفتح التاني بيقرا من المخزن، ومفيش أي إعادة تنزيل للأصول في
     الخلفية (كانت بتنزّل ٣٫٣ ميجا كل فتح). التحديث بيوصل بطريقتين:
     ١) الصفحة: بتتخدم من الكاش فورًا، وفي الخلفية fetch بـno-store بيحدّث المخزن —
        يعني التحديث بيظهر في الفتحة اللي بعدها.
     ٢) نسخة جديدة: اسم CACHE بيتغيّر مع كل بيلد، فالـinstall بيحمّل SHELL كامل
        والـactivate بيمسح الكاش القديم.
     الـno-store اللي تحت مقصود: بيخص طلبات التحديث، مش قراءات المستخدم. */
  const nav = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  /* b394: waitUntil جوه async بعد await = InvalidStateError بيتبلع في catch فاضي،
     فالتحديث الهادي ما كانش بيحصل. بقى waitUntil واحد متسجّل قبل أي await. */
  const jobs = [];
  const respond = (async () => {
    const cache = await caches.open(CACHE);
    /* b366: الصفحة كانت كاش-أولًا للأبد — المستخدم يقعد على نسخة قديمة من غير ما يعرف.
       التنقّل بقى شبكة-أولًا والكاش بديل لما الشبكة تفشل. */
    if (nav) {
      /* b437: الصفحة بقت كاش-أولًا والتحديث في الخلفية — التنقّل شبكة-أولًا كان بينزّل
         الصفحة كل فتح، والأهم إن كل أصل متخزّن كان بيتبعت له طلب تحديث كل فتح كمان. */
      const shell = await cache.match('./');
      if (shell) {
        jobs.push(fetch(req, { cache: 'no-store' }).then((r) => { if (r && r.status === 200) return cache.put('./', r.clone()); }).catch(() => {}));
        return shell;
      }
      const res = await fetch(req, { cache: 'no-store' });
      if (res && res.status === 200) { const c = res.clone(); jobs.push(cache.put('./', c).catch(() => {})); }
      return res;
    }
    const hit = await cache.match(req);
    /* b437: الأصول متسمّاة بـ?v=<هاش البناء> فمحتواها ثابت — مفيش أي إعادة تنزيل في الخلفية.
       التحديث بيوصل لما اسم الكاش يتغيّر (بناء جديد) والـinstall بيحمّل الملفات الجديدة. */
    if (hit) return hit;
    const res = await fetch(req, { cache: 'no-store' });
    if (res && res.status === 200) { const c = res.clone(); jobs.push(cache.put(nav ? './' : req, c).catch(() => {})); }
    return res;
  })().catch(() => caches.match(nav ? './' : req));
  e.respondWith(respond);
  e.waitUntil(respond.then(() => Promise.all(jobs)).catch(() => {}));
});

/* المستخدم بيقرر وقت التحديث: مفيش استبدال صامت */
self.addEventListener('message', (e) => {
  if (e && e.data && e.data.type === 'SKIP_WAITING') { try { self.skipWaiting(); } catch (err) {} }
});

/* b375: إشعارات الويب — push + فتح التطبيق على الرابط اللي في الإشعار */
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; }
  catch (_) { d = { title: 'A1 Words', body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(d.title || 'A1 Words', {
    body: d.body || '', icon: './icons/icon-192.png', badge: './icons/icon-192.png',
    dir: 'rtl', lang: 'ar', tag: d.tag || 'a1w', data: { url: d.url || './' },
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || './';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true })
    .then((list) => {
      for (const c of list) { if ('focus' in c) { c.navigate(url); return c.focus(); } }
      return self.clients.openWindow(url);
    }));
});

/* b394: الاشتراك بيتبدّل من غير ما التطبيق يكون مفتوح (المتصفح بيعمل كده لوحده) —
   من غيره السيرفر يفضل يبعت لـendpoint ميت وياخد 410، وده اللي حصل فعلًا. */
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    let ok = false, sub = null;
    try {
      const opts = (event.oldSubscription && event.oldSubscription.options) || { userVisibleOnly: true };
      sub = await self.registration.pushManager.subscribe(opts);
      ok = !!(sub && sub.endpoint);
    } catch (err) { ok = false; }
    try {
      const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      cs.forEach((c) => { try { c.postMessage(ok ? { type: 'PUSH_RESUB', subscription: sub.toJSON() } : { type: 'PUSH_RESUB_FAIL' }); } catch (e) {} });
    } catch (e) {}
  })());
});
