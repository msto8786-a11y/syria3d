# سوريا 3D · Syria3D

خريطة سوريا التفاعلية ثلاثية الأبعاد — استكشف 8 محافظات سورية و40 حياً افتراضياً بمعالمها الشهيرة، ابنِ بيتك باسم حسابك، سلّم على الجيران، وتجوّل داخل البيوت والمحلات التجارية في بيئة WebGL سريعة ومهيّأة للعمل حتى مع الإنترنت الضعيف.

**Interactive 3D Map of Syria** built with React, Three.js, Express, Firebase Auth, and Cloud Firestore — hosted on Google Cloud Run.

---

## الرابط المباشر (Live App)

- **الرابط المختصر:** https://syria3d-map.cloud.run
- **الرابط الافتراضي (Cloud Run):** https://syria3d-x3n7vyvobq-nw.a.run.app

---

## أبرز الميزات

- **خريطة سوريا 3D التفاعلية:** 8 محافظات (دمشق، ريف دمشق، حلب، حمص، حماة، إدلب، اللاذقية، طرطوس) و40 حياً افتراضياً مع وضع المشي والتحليق والتجوّل الداخلي ثلاثي الأبعاد.
- **خريطة مصغّرة تفاعلية (Mini-Map):** تعرض موقعك المباشر واتجاهك ومواقع البيوت والمحلات داخل الحي مع إمكانية النقر للانتقال الفوري.
- **مشاركة رابط مباشر (Deep Linking):** زر لمشاركة رابط مباشر لبيتك أو محلك (`?gov=...&hood=...&kind=...&entity=...`) ينقل الزائر مباشرة إلى المكان.
- **سلّم على الجار:** عدّاد تفاعلي موثّق بحساب Google لتسجيل السلام على بيوت الجيران بدون تكرار أو تلاعب.
- **مهيّأ للإنترنت الضعيف والعمل دون اتصال (Offline-First & PWA):**
  - ضغط **Brotli / Gzip** وكاش طويل (`immutable`) من الخادم.
  - تقسيم الحزم (Code Splitting) وتحميل الأحياء والنوافذ عند الطلب.
  - **Service Worker** وتخزين **Firestore IndexedDB** محلي للفتح السريع حتى عند انقطاع الاتصال.
  - **وضع التوفير التلقائي (Lite Mode)** على شبكات 2G/3G مع زر تبديل يدوي ودليل نصي سريع.
- **أمان موحّد:** بوابة الإدارة (`/admin`) محمية بالكامل عبر **Firebase Google Sign-In** وقواعد أمان Firestore مدقّقة.

---

## التشغيل المحلي (Local Development)

```bash
npm install
npm run dev
```

للبناء والتشغيل بوضع الإنتاج:

```bash
npm run build
NODE_ENV=production npm start
```

---

## البنية التقنية (Tech Stack)

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, Three.js
- **Backend:** Express (Node.js) مع ضغط Brotli/Gzip مدمج
- **Database & Auth:** Firebase Auth (Google Sign-In) + Cloud Firestore Enterprise
- **Hosting:** Google Cloud Run (`europe-west2`)
