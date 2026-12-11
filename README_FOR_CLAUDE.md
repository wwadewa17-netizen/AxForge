# README_FOR_CLAUDE — اقرأ هذا الملف أولًا

مشروع **AxForge**: برنامج سطح مكتب Electron (ألعاب Steam/Epic + غرف صوتية). المالك يرسل ZIP ويطلب تعديلًا.

## نظام التحديث (نوع واحد فقط)
- كل تعديل — كود، تصميم، قائمة ألعاب، نصوص، ملفات — هو **إصدار جديد (فيرجن)**. لا يوجد تحديث بسيط ولا `content.json` ولا `rev`.
- عند المستخدم: تظهر شاشة «تحديث متوفر» ويجب أن يحدّث. `app/main/updater.js` يقرأ `app/package.json` من GitHub (فرع `main`) ويقارن `version`.
- لا يوجد أي نظام إحصائيات أو تتبّع. **لا تضف أيًّا منهما** إلا بطلب صريح من المالك.

## خطوات كل تعديل
1. اقرأ `version` الحالي في `app/package.json` وارفعه: عادي = **+0.1** (`2.5` → `2.6`)، تغيير ضخم = رقم رئيسي (`3.0`).
2. حدّث في `app/package.json`: `version`، `releaseDate` (تاريخ اليوم `YYYY-MM-DD`)، و`notes` بـ `ar` و`en` (أول سطر «الإصدار X» ثم نقاط قصيرة).
3. أضف قسم الإصدار أعلى `CHANGELOG.md`.
4. شغّل الاختبارات (تحت). إن لم تتوفر أداة، قل ذلك صراحة.
5. سمِّ الملف المسلَّم: **`AxForge-<version>.zip`** مثال `AxForge-2.6.zip`.
6. اذكر في ردك: «شغّل `AxForge.cmd` واختر **2**».

`AxForge.cmd` ← 2: يقترح الرقم، يكتب التاريخ، يبني `AxForge-Setup.exe`، ويجهّز `GitHub_Upload` للرفع إلى GitHub.

## قائمة الألعاب (صفحة الصوت)
`app/games.json` — داخل البرنامج، تتغير فقط مع إصدار جديد. كل لعبة: `id` (2–24 حرفًا إنجليزيًا صغيرًا/أرقام، فريد، وليس `talk`/`chatting`/`other`)، `n`، `ar`، `c` (لونان `#rrggbb`)، `e`، `src` (`s`/`e`/`m`)، `r`، وصورة إلزامية: `steam: [رقم]` أو `epic: "اسم"` أو غلاف مدمج `renderer/img/games/<id>.svg`. يتحقق `app/main/games.js` ويتجاهل اللعبة بلا صورة (حد أقصى 120).

## مواعيد التخفيضات (تبويبا Epic وSteam)
`app/renderer/js/sales.js` يحوي مواعيد تخفيضات Steam وEpic المعلنة رسميًا (تظهر في تبويب «مجانية وعروض»). حدّثه عند أي إصدار إذا ظهرت مواعيد جديدة؛ الأحداث المنتهية تختفي وحدها.

## الاختبارات
```
node --check app/main/*.js app/preload/preload.js app/renderer/js/*.js
node tests/p2p.test.js        # منطق الغرف الصوتية
node tests/audio.test.js      # الصوت
```

## قواعد عامة
- ZIP التسليم بنفس البنية (مجلد `AxForge/` في الجذر) **بدون** `release/` و`downloads/` و`GitHub_Upload*/` و`node_modules/`.
- لا تغيّر اسم المستودع (`Cfg.Repo` في `setup/Setup.cs` و`GH_REPO` في `app/main/updater.js`) إلا بطلب صريح.
- `package.json` يُحفظ UTF-8 **بدون BOM**.
- اختصر الرد: ماذا غيّرت، اسم الملف، وأي أمر يشغّله المالك.
