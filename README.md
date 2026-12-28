<div dir="rtl">

# <img src="installer/icon.png" width="40" alt=""> SAR Price + Family

إضافة لبرنامج Steam (تعمل على [Millennium](https://steambrew.app)) تعرض أسعار المتجر بعملتك، وتوريك ألعاب الفاملي قبل ما تشتريها.

## المميزات

- **السعر بعملتك** جنب سعر الريجون، أو بداله. أكثر من 20 عملة، والافتراضي من الروبية الهندية إلى الريال السعودي.
- **مجموع السلة** بعملتك.
- **علامة «موجودة في الفاملي»** على الألعاب اللي عند أحد من عائلتك في Steam، وتنبيه قبل ما تضيفها للسلة.
- **زر لإخفاء ألعاب الفاملي** من المتجر.
- **منبّه**: يجيك إشعار مع صوت إذا وصل الخصم أو السعر اللي تحدده.
- **رابط لسجل أسعار اللعبة** في SteamDB.

## التركيب

1. ثبّت [Millennium](https://steambrew.app) وافتح Steam مرة وحدة.
2. نزّل `SAR-Price-Setup.exe` من [آخر إصدار](https://github.com/Ab0Majed/steam-sar-price/releases/latest) وشغّله.
3. في متجر Steam، اضغط السهم تحت يمين واختر دولة حسابك وعملتك.

ممكن يطلع تحذير من Windows لأن الملف بدون توقيع رقمي: اضغط **More info** ثم **Run anyway**.

## التحديث

إذا نزلت نسخة جديدة يجيك إشعار داخل Steam. اضغط السهم تحت يمين، ثم **حدّث الآن**، ثم **أعد تشغيل Steam**. ما يتغيّر شي بدون ما تضغط.

## ملاحظات

- الأسعار المحوّلة تقريبية وبدون رسوم البنك، والدفع يبقى بعملة حسابك.
- المنبّه يشتغل طول ما Steam مفتوح.

## الخصوصية

الإضافة ما تستخدم كلمة مرورك ولا جلسة دخولك. تتصل بهذي المواقع فقط:

- `open.er-api.com` أو `cdn.jsdelivr.net`: سعر الصرف
- `store.steampowered.com`: أسعار الألعاب اللي حطيت لها منبّه
- `api.github.com`: هل فيه إصدار جديد (كل 6 ساعات)
- `raw.githubusercontent.com`: ملفات التحديث، إذا ضغطت «حدّث الآن»

قائمة ألعاب الفاملي تنقرأ من مكتبتك وتبقى على جهازك.

## للمطورين

</div>

```
npm install
npm run build
```

Copy the output from `.millennium/Dist` into `installer/Dist`, then compile `installer/setup.iss` with Inno Setup 6.

| Path | What it does |
| --- | --- |
| `webkit/` | Store pages: prices, badges, panel, alerts form (TypeScript) |
| `frontend/` | Steam client: reads the family library, shows notifications (TypeScript) |
| `backend/main.lua` | Exchange rates, settings, price checks, update check (Lua) |
| `installer/Dist/` | Built files. The in-app updater downloads these from the release tag, so commit them before publishing a release |
| `installer/` | Windows installer |

Exchange rates by [Exchange Rate API](https://www.exchangerate-api.com). Not affiliated with Valve or Steam.
