<div dir="rtl">

# OLYMPUS — تكلفة منخفضة. جودة ممتازة. محلي عند الحاجة.

<img src="public/header.svg" alt="OLYMPUS" width="100%">

<p align="center">
  <a href="README.md"><img src="public/diagrams/lang-en.svg" alt="English" height="26"></a>
  <a href="README.pt-BR.md"><img src="public/diagrams/lang-pt-BR.svg" alt="Português" height="26"></a>
  <a href="README.es.md"><img src="public/diagrams/lang-es.svg" alt="Español" height="26"></a>
  <a href="README.fr.md"><img src="public/diagrams/lang-fr.svg" alt="Français" height="26"></a>
  <a href="README.de.md"><img src="public/diagrams/lang-de.svg" alt="Deutsch" height="26"></a>
  <a href="README.ja.md"><img src="public/diagrams/lang-ja.svg" alt="日本語" height="26"></a>
  <a href="README.zh.md"><img src="public/diagrams/lang-zh.svg" alt="中文" height="26"></a>
  <a href="README.ar.md"><img src="public/diagrams/lang-ar.svg" alt="العربية" height="26"></a>
</p>

<sub>OLYMPUS v0.1.25 · README.ar.md</sub>

> ****تبويبات المشاريع:** طرفية واحدة مثبّتة لكل مشروع، ولكل منها محادثة OpenCode وسجل وطابور مستقل؛ التبويبات محفوظة، وAlt+1…9 يبدّل، والتشغيل في الخلفية يستمر بالبث. الهوية هي اسم المجلد (`aime`، وليس اسمًا مستعارًا “AIME”)، ورأس أطلس في البانثيون يتبع السمة الفاتحة. **v0.1.25 — التحسين وBrain v2 وذيل i18n.** يعرض البانثيون والهاتف الآن نموذج أطلس **الفعلي** من الاستراتيجية النشطة + Smart Burn (وليس HY3 ثابتًا)، وتعرض Settings/Provider Settings السياسة ومصدر النماذج ومسار أطلس. يخطّط Burn **بجودة وينفّذ بتكلفة أقل**: تفتح دورة 5 ساعات جديدة على مسارات daily/top ولا تنزل إلا عند امتلاء نافذة 5 ساعات/الأسبوع؛ ويحتفظ أبولو وأطلس بمسارَي التخطيط احتياطيًا. **التحسين:** مفتاح hop محفوظ (`standard`/`low`؛ مسبار B5 المقاس يقلّل رموز التفكير بنحو 83%) يُطبَّق عند حدّ الـ hop التالي، و`OLYMPUS_HOP_VARIANT` يبقى الأسبق. **Brain v2:** بطاقة قياس حتمية بلا نموذج (`npm run brain:v2`، `reports/brain-v2.json`): **218 نشطًا · 187 مشروعًا · 0 سريعًا · 51 معرفة · ~95k رمز سياق · ثقة 0.669 متوسطًا · retrieval P@5 73% / MRR 0.733**، تُعرض في Settings. **i18n:** Craft وMCP والمراجع وLogs وLive Preview والخزنة وBenchmarks والإطارات وبطاقة المهمة وواجهة Patch notes والبانثيون/الحالة/Settings/الإشعارات/provider settings بـ**ثماني لغات**. حدّ صادق: تبقى مدخلات إصدار Patch notes بيانات المصدر الإنجليزية. Runtime **60/60**.**

## بدء سريع

**خمسة أوامر من استنساخ نظيف إلى تطبيق سطح المكتب.**

```bash
git clone https://github.com/texugo7badger/olympus.git
cd olympus
npm install
npm run build:app
npm start
```

<p align="center"><img src="public/diagrams/guide-ar.svg" alt="دليل البدء السريع لأوليمبوس" width="100%"></p>

`npm start` يفتح OLYMPUS في نافذة سطح مكتب مستقلة. أول رسالة في الطرفية تبدأ جلسة warm؛ وكل رسالة بعدها تعيد استخدام السياق نفسه.

**تفضل AppImage؟** نزّل أحدث `OLYMPUS-*.AppImage` من [Releases](https://github.com/texugo7badger/olympus/releases)، ثم:

```bash
chmod +x OLYMPUS-*.AppImage
./OLYMPUS-*.AppImage
```

صرّح بالمزوّدين داخل OpenCode مرة واحدة (لا يوجد في OLYMPUS حقل API key): `olympus opencode` → `/connect` → OpenCode Go (خطة) أو OpenCode Zen (الدفع حسب الاستخدام). مسار التكلفة الصفرية هو **Local** — Ollama أو LM Studio أو vLLM أو llama.cpp أو أي نقطة نهاية متوافقة مع OpenAI ([LOCAL-LLM.md](LOCAL-LLM.md)).

## الشاشات

شاشة نظيفة من تطبيق OLYMPUS العامل: الدماغ والمحادثة، بلا نماذج وهمية.

<div align="center">

<a href="screenshots/olympus.png"><img src="screenshots/olympus.png" width="100%" alt="OLYMPUS — أطلس الدماغ ومحادثة أبولو" /></a>

<sub>**OLYMPUS** · الدماغ ثلاثي الأبعاد على اليسار، ومحادثة أبولو على اليمين.</sub>

</div>

<p align="center"><img src="public/diagrams/screens-ar.svg" alt="أطلس الدماغ ومحادثة أبولو" width="100%"></p>

## ما هو أوليمبوس؟

أوليمبوس مساحة عمل متعددة الوكلاء للذكاء الاصطناعي مبنية على OpenCode، ومُعبّأة كتطبيق Electron مستقل لسطح المكتب. **أبولو** هو الإله الوحيد الذي يتحدث إليك؛ يخطط DAG ويسلّم التنفيذ إلى **أطلس** والآلهة المتخصصة. تعمل الحملة كخطوات hop صغيرة على القرص — الجلسات lanes والقرص يحمل الحملة — لذا فإن إعادة تشغيل التطبيق أو تعثر مزوّد أو إغلاق النافذة لا يمحو العمل.

يتعلم الدماغ من الخطوات المكتملة: تكتسب الغرائز التجريبية عينات وثقة، ولا تقصّر البوابة الطريق إلا عندما يتطابق الوسمان المحددان.

## الاقتصاد — إلى أين يذهب المال

<img src="public/diagrams/economy-flow.svg" alt="تدفق الاقتصاد: الطلب → الخطة → hop → النموذج → التخزين المؤقت/الاختصار → التكلفة" width="100%">

قصة 30 يومًا على هذا الجهاز هي ثلاثة أرقام ورفض واحد:

- **$40** — الاشتراك؛
- **$190** — قيمة AI/النماذج المبلّغ عنها من المستخدم (مرجع السوق/القائمة)؛
- **~$113–125** — قيمة القائمة في دفتر أوليمبوس للشهر المقاس.

الفرق ليس قسيمة خصم: إنه إصابات التخزين المؤقت، والتوجيه إلى المسار الصحيح، وخيول العمل الرخيصة للحجم، والعمل المجاني/المحلي، وخطوات hop الصغيرة التي لا تعيد إرسال السياق كله. التسميات صارمة: **step cost** هو حقل المزوّد لكل خطوة، **list value** هو سعر الكتالوج العام، و**الفاتورة غير معروفة** — لا تجمعها الواجهة أبدًا في مجموع مزيف.

## أحدث إصدار

**تبويبات المشاريع:** طرفية واحدة مثبّتة لكل مشروع، ولكل منها محادثة OpenCode وسجل وطابور مستقل؛ التبويبات محفوظة، وAlt+1…9 يبدّل، والتشغيل في الخلفية يستمر بالبث. الهوية هي اسم المجلد (`aime`، وليس اسمًا مستعارًا “AIME”)، ورأس أطلس في البانثيون يتبع السمة الفاتحة. **v0.1.25 — التحسين وBrain v2 وذيل i18n.** يعرض البانثيون والهاتف الآن نموذج أطلس **الفعلي** من الاستراتيجية النشطة + Smart Burn (وليس HY3 ثابتًا)، وتعرض Settings/Provider Settings السياسة ومصدر النماذج ومسار أطلس. يخطّط Burn **بجودة وينفّذ بتكلفة أقل**: تفتح دورة 5 ساعات جديدة على مسارات daily/top ولا تنزل إلا عند امتلاء نافذة 5 ساعات/الأسبوع؛ ويحتفظ أبولو وأطلس بمسارَي التخطيط احتياطيًا. **التحسين:** مفتاح hop محفوظ (`standard`/`low`؛ مسبار B5 المقاس يقلّل رموز التفكير بنحو 83%) يُطبَّق عند حدّ الـ hop التالي، و`OLYMPUS_HOP_VARIANT` يبقى الأسبق. **Brain v2:** بطاقة قياس حتمية بلا نموذج (`npm run brain:v2`، `reports/brain-v2.json`): **218 نشطًا · 187 مشروعًا · 0 سريعًا · 51 معرفة · ~95k رمز سياق · ثقة 0.669 متوسطًا · retrieval P@5 73% / MRR 0.733**، تُعرض في Settings. **i18n:** Craft وMCP والمراجع وLogs وLive Preview والخزنة وBenchmarks والإطارات وبطاقة المهمة وواجهة Patch notes والبانثيون/الحالة/Settings/الإشعارات/provider settings بـ**ثماني لغات**. حدّ صادق: تبقى مدخلات إصدار Patch notes بيانات المصدر الإنجليزية. Runtime **60/60**.

## البنية في لمحة

![OLYMPUS architecture](public/diagrams/architecture.svg)

عشرة آلهة يخططون ويرسلون وينفذون عبر **Symphony**؛ عمود فقري حتمي يسير خطوات hop صغيرة مع مخرجات على القرص؛ والخزنة تحمل الدماغ. الخادم نفسه Next يخدم سطح المكتب والهاتف. التعمق: [ARCHITECTURE.md](ARCHITECTURE.md).

## كيف يجري الـ walk

![The hop runtime](public/diagrams/hop-runtime.svg)

تتحول الخطة إلى DAG، ويُوازَن DAG (بحد أقصى 40% لكل إله)، ويشغّل walker ثلاثة hops كحد أقصى، ويفضّل النقل warm ويرتد إلى spawn، و**التحقق هو الذي يقرر** — لا ادعاء النموذج. الميزانيات: حملة 60 دقيقة، hop 30 دقيقة، 14 tool call، 16k رمز إخراج. الـ park يسمّي سببه ويستأنف من القرص.

## OLYMPUS — نداء واحد من البداية إلى النهاية

<img src="public/diagrams/core-flow-ar.svg" alt="OLYMPUS — نداء واحد من البداية إلى النهاية" width="100%">

## اقتصاد الرموز

يُضغط السياق ويُستشهد به؛ ويفصل الدفتر بين **step cost** و**list value** و**الفاتورة** (غير معروفة على GO — لا تُختلق أبدًا)؛ إصابة التخزين المؤقت تُقاس لا تُخمّن. اقرأ [TOKEN-ECONOMY.md](TOKEN-ECONOMY.md).

## الاختبارات والأدلة

![Evidence](public/diagrams/testing.svg)

**72 PASS / 0 FAIL / 0 declared skip** عبر 72 حزمة هي بوابة v0.1.17 المستقرة (37 علنية في استنساخ نظيف؛ الحزم المحلية تحتاج التطبيق/الخزنة الحية). بوابة v0.1.2 السابقة كانت 57/57. `npm run hygiene -- --battery` يشغّل البوابات التسع (typescript، lint، docs، i18n، strategy-sync، privacy، suite-manifest، audit-high، extension-audit). نجح اعتماد 100-hop الحتمي (100/100، p50/p95 189/225 ms)؛ soak الثماني ساعات **غير مطلوب**. اقتصاد الحملة يُقاس بـ `npm run cost:audit` (tokens/hop، cache hit، list value، الفاتورة غير معروفة) والوثائق محكومة بـ `npm run docs:check`. اقرأ [TESTING.md](TESTING.md) و[HYGIENE.md](HYGIENE.md).

## متجاوب بالتصميم

الهاتف واللوحي وسطح المكتب والتلفاز آلة واحدة. `/m` واجهة الهاتف المميزة؛ قشرة سطح المكتب قابلة للتحجيم؛ شريط الحالة يُطوى؛ performance mode مفتاح واحد للأجهزة الضعيفة. نقاط الانكسار والقواعد والطابور في [RESPONSIVE.md](RESPONSIVE.md).

## اللغات — أوليمبوس عالمي

![Languages](public/diagrams/languages.svg)

محدد Settings يُطبّق فورًا على واجهة التطبيق والطرفية وطابور البناء والمشاريع وكتالوج المراجع وPattern Studio وردود الآلهة. تحمل المحادثة اللغة إلى النموذج؛ وتُختار الأصوات من اللغة نفسها. العربية RTL من الدرجة الأولى، ونواة سطح المكتب مترجمة 332/332.

| | | | | | | | |
|---|---|---|---|---|---|---|---|
| **English** | **Português** | **Español** | **Français** | **Deutsch** | **日本語** | **中文** | **العربية** |

تتوطن أسماء الآلهة ومجالاتها أيضًا — *Apolo, Atena, Hefesto, Perséfone* بالبرتغالية؛ *Apollon, Athéna, Héphaïstos* بالفرنسية؛ *アポロン, アテナ* باليابانية. المفاتيح الناقصة ترتد إلى الإنجليزية، لذا لا يعرض قاموس جزئي فراغًا. الجدول الكامل ولغات الكلام في [LANGUAGES.md](LANGUAGES.md).

## الرفيق المحمول — الـ walk يغادر المكتب

![Mobile companion](public/diagrams/mobile.svg)

**v0.0.71.** يفتح الهاتف `/m` — شاشة واحدة، الصوت أولًا: حلقة البلازما تملأ العرض، **أمسك الميكروفون في الوسط**، تحدث، أفلت؛ ينسخ STT على الخادم ويذهب الطلب إلى أبولو في lane المشروع النشط. صف الآلهة أسفل الحلقة يختار الصوت/الشخصية؛ وورقة التفاصيل تحمل الحملة والمشروع والمعاينة الحية وgit والتكلفة والسمة واللغة. زر الإبداع يفتح `/m/studio`: واجهة الإبداع على سطح المكتب، متجاوبة من 320 px إلى اللوحي، مع تقدم كل إله وتغذية التطوير وطابور الطلبات والحلقة نفسها. الاقتران رمز QR في شريط الحالة؛ يسافر الرمز في جزء URL، لا في query string. خارج المنزل، **start remote tunnel** يمنح رابط HTTPS Cloudflare للهاتف (أوقفه عند الانتهاء)؛ تتبع السمة الكمبيوتر في الاتجاهين ويسير معها حقل الجسيمات الإبداعي. التبديل إلى LAN mode صريح ويقول إنه يتطلب إعادة تشغيل. تدوير الرمز يلغي كل الهواتف المقترنة.

المعاينة الآن إجابة من **الخادم**، لا تخمين من العميل. `GET /api/olympus/projects/preview?slug=` يفحص المنفذ ويعيد URL القابل للوصول: IPv4 LAN لسطح المكتب على نفس Wi-Fi، أو نفق HTTPS `cloudflared` لكل منفذ عندما تكون خارج المنزل (القديم `http://<location.hostname>:<port>` لم يكن ليعمل عبر النفق — مضيف خاطئ، mixed content). ابدأ/أوقف dev server والنفق من الهاتف. يتحدث الهاتف لغة سطح المكتب (يقرأ الاختيار المشترك ولا يكتب فوقه أبدًا)، و`/m/studio` هو سطح الإبداع: الجسيمات والكرة وصوت كل إله، مكدسة ليد واحدة. يحتفظ كل إله بلقبه ونبرته اليونانية (Phoebus المضيء، Kore ذات العالمين، المتطلع) في اللغات الثماني.

اقرأ [MOBILE.md](MOBILE.md) لنموذج الأمان والحدود الصادقة.

**Talent Studio** مسار من الدرجة الأولى (`/talent`) وزر في شريط الحالة: رمز الإله المتحرك، وعشرة رقائق قطاعية، وخمس نقاط حرارة، والسرعة، وميزانية الإخراج، والجودة — محفوظة وقابلة للتصدير وفي طلب البناء.

## الوضع الإبداعي — تقدم يمكنك مساءلته

![Creative mode](public/diagrams/creative.svg)

شاشة الإبداع (سطح المكتب والهاتف) هي السطح نفسه: تغذية التطوير الحية، شريط التقدم (المكتمل ÷ **الخطة الحالية** — طلب جديد يمكن أن يخفضه لأن الخطة كبرت)، شريط لكل إله، بلورة البناء، طابور الطلبات، وحلقة البلازما. **أمسك الميكروفون داخل الحلقة**، تحدث، أفلت: ينسخ STT على الخادم ويذهب الطلب إلى أبولو في lane المشروع. اضغط شريط إله وسيشرح ذلك الإله رقمه بصوت مسموع بلغتك. يعكس الهاتف مفاتيح الإله والصوت في سطح المكتب.

**المحمّل هو شعار السمة.** كرة من النجوم تنجرف حول القمة؛ ويملؤها الضوء عند إقلاع التطبيق. المكوّن نفسه على الكمبيوتر والهاتف، 60 FPS، ساكن في stable mode.

![The stardrift loader](public/diagrams/loader.svg)

**الإشعارات تتبع لوحتك.** عندما يكون التطبيق ظاهرًا، يكون toast مُطّبعًا (لون النوع + bg/panel/text الخاص بك)؛ وعندما يكون مخفيًا، يملك نظام التشغيل الإشعار ويتبع سمة النظام — يُقال ولا يُخفى.

![Themed notifications](public/diagrams/notifications.svg)

## السمات — ثماني عشرة عائلة ومختبر لوحات

كل سمة تعيد رسم التطبيق والطرفية والدماغ والمحمّل والصينية وأيقونة النظام وأشرطة التمرير. المعرض الكامل في [screenshots/THEMES.md](screenshots/THEMES.md)؛ اضغط بطاقة لفتحها.

| | | |
|---|---|---|
| [<img src="screenshots/themes/olympus.svg" width="360" alt="Olympus" />](screenshots/themes/olympus.svg) | [<img src="screenshots/themes/obsidian.svg" width="360" alt="Obsidian" />](screenshots/themes/obsidian.svg) | [<img src="screenshots/themes/ember.svg" width="360" alt="Ember" />](screenshots/themes/ember.svg) |
| [<img src="screenshots/themes/violet.svg" width="360" alt="Violet" />](screenshots/themes/violet.svg) | [<img src="screenshots/themes/forest.svg" width="360" alt="Forest" />](screenshots/themes/forest.svg) | [<img src="screenshots/themes/ice.svg" width="360" alt="Ice" />](screenshots/themes/ice.svg) |
| [<img src="screenshots/themes/parchment.svg" width="360" alt="Parchment" />](screenshots/themes/parchment.svg) | [<img src="screenshots/themes/eclipse.svg" width="360" alt="Eclipse" />](screenshots/themes/eclipse.svg) | [<img src="screenshots/themes/mist.svg" width="360" alt="Mist" />](screenshots/themes/mist.svg) |
| [<img src="screenshots/themes/blossom.svg" width="360" alt="Blossom" />](screenshots/themes/blossom.svg) | [<img src="screenshots/themes/sand.svg" width="360" alt="Sand" />](screenshots/themes/sand.svg) | [<img src="screenshots/themes/mint.svg" width="360" alt="Mint" />](screenshots/themes/mint.svg) |
| [<img src="screenshots/themes/vampire.svg" width="360" alt="Vampire" />](screenshots/themes/vampire.svg) | [<img src="screenshots/themes/celestial.svg" width="360" alt="Celestial" />](screenshots/themes/celestial.svg) | [<img src="screenshots/themes/abyss.svg" width="360" alt="Abyss" />](screenshots/themes/abyss.svg) |
| [<img src="screenshots/themes/rosewood.svg" width="360" alt="Rosewood" />](screenshots/themes/rosewood.svg) | [<img src="screenshots/themes/ivory.svg" width="360" alt="Ivory" />](screenshots/themes/ivory.svg) | [<img src="screenshots/themes/paper.svg" width="360" alt="Paper" />](screenshots/themes/paper.svg) |

إلى جانب الإعدادات المسبقة، يولّد **palette lab** الألوان الـ14 لعائلة من درجة لون + تناغم، مع حدود دنيا للتباين (النص ≥ 7:1، الخافت ≥ 4.5:1، اللون المميز ≥ 3:1). طبّقه وستتبع كل الأسطح — بما فيها أيقونة النظام.

## الصوت — الآلهة تتحدث وتسمع

**هم يتحدثون.** مسار [`edge-tts`](https://github.com/rany2/edge-tts) المجاني مفتوح المصدر يمنح كل واحد من الآلهة العشرة صوتًا عصبيًا مميزًا وهادئًا باللغة المختارة — بلا API key. أبولو دافئ ومتزن، هيفايستوس عميق وبطيء، هيرميس سريع وخفيف. كرة Pattern Studio كرة بلازما عضوية تتوسع أثناء حديث الإله وتتلون بالإله النشط؛ والطرفية تقول الرد النهائي مرة واحدة لكل run.

**هم يسمعون.** اختر أي إدخال صوتي على جهازك في studio، اضغط الميكروفون وتحدث. يُنسخ المقطع محليًا بواسطة [`faster-whisper`](https://github.com/SYSTRAN/faster-whisper) (Whisper base عبر ffmpeg → 16 kHz PCM)، ويُرسل النص كسؤالك. يجيب الإله بشخصيته ويقول الجواب. **لا يغادر أي صوت الجهاز** من أجل STT.

الصوت يجيب **فقط عما تسأل** — لا يروي الـ walk. إذا غاب المسار العصبي، يرتد التطبيق إلى صوت المتصفح ويقول ذلك؛ `GET /api/olympus/voice/status` يبلّغ الحالة الصادقة لـ TTS وSTT وffmpeg.

**المتطلبات:** `pip install --user --break-system-packages edge-tts faster-whisper` و`ffmpeg` في PATH. أول نسخ ينزّل نموذج Whisper base (~74 MB)؛ ويخزنه faster-whisper مؤقتًا.

## الميزات الأساسية

![Key features](public/diagrams/features.svg)

| الميزة | ماذا تفعل |
|---------|--------------|
| **10 Gods** | Apollo (primary) + Atlas (orchestration) + 7 specialists + Callimachus (background vault curator). Each has a fixed domain and model. |
| **61 Demigods** | Unprefixed live specialists organized under `.opencode/prompts/agents/demigods/<god>/`; 61 never-used ids archived with a one-command restore. |
| **Symphony v1.0** | Latent God↔Demigod protocol. Every dispatch is a `VibrationalSignature` — no textual dispatch path. The old 70–90% transport claim was **refuted in CAL-1**; the protocol is real, the saving is measured per campaign. |
| **VaultBrain v3.0** | Self-curating brain at `~/OLYMPUS-VAULT/05_Auto_Learning/`. Seed + empirical + archive instincts, cross-god patterns, 7-stage maintenance loop. |
| **Cascading Compression** | 5 layers, wired. The percentages were **design math**, not measured; the measured economy today is the hop shape + an 89.7% cache hit (`npm run cost:audit`). |
| **Hot/Warm/Cold Tiers** | Loads mastered + stack-relevant skills. `[DESIGN]` — no A/B measurement yet; the instinct gate measured **0 short-circuits in 4,754 evaluations** and is retired (`GATE.md`). |
| **3D Brain Atlas** | Three.js / Canvas2D visualization of gods, instincts, knowledge, and Symphony vibrations. Brain view shows only Gods / Instincts / Knowledge (Skills, Evolved, and Projects removed for focus). Scope filters (Global / Stack / Project / Cross-stack) narrow the view. |
| **Editor Bridge** | No built-in code editor — OLYMPUS launches your preferred IDE (Zed, VSCode, VSCodium, Cursor) on the active project and shares the live terminal via a token-gated WebSocket bridge. Use `olympus terminal` in any editor to attach. See [EDITORS.md](EDITORS.md). |
| **Native Terminal** | Built-in `node-pty`/`xterm.js` terminal — shared live with your IDE via the Terminal Bridge (port 3740). |
| **Warm Session** | One persistent `opencode serve` per app run — the first terminal message cold-starts it, every following message reuses the running server + session (no cold start, context retained). Applies to all strategies. |
| **Vault Backup** | Auto-commit (every 5 min) + manual push to a private GitHub repo via `isomorphic-git`. |

## البانثيون

![The pantheon](public/diagrams/pantheon.svg)

| الإله | المجال | النموذج (go-balanced) |
|-----|--------|---------------------|
| **Apollo** | Planning & architecture | DeepSeek V4.1 Flash (1M ctx / 384k out) |
| **Atlas** | Orchestration & execution | Hy3 |
| **Artemis** | Security / auditing | DeepSeek V4.1 Flash |
| **Athena** | Frontend / design | DeepSeek V4.1 Flash |
| **Dionysus** | QA / testing | MiMo-V2.6-Flash |
| **Hephaestus** | Backend / infrastructure | DeepSeek V4.1 Flash |
| **Hermes** | Integrations / APIs / MCPs | MiMo-V2.6-Flash |
| **Persephone** | Database / persistence | DeepSeek V4.1 Flash |
| **Prometheus** | DevOps / CI-CD / deploy | MiMo-V2.6-Flash |
| **Callimachus** | Background vault curator | DeepSeek V4.1 Flash |

الجدول أعلاه هو تشكيلة **go-balanced** (الافتراضية). DeepSeek V4.1 Flash (خط 1017) هو المسار المفضل في استراتيجيات GO؛ DeepSeek V4 Pro متقاعد؛ والمخطط يعمل على DeepSeek V4.1 Flash في كل استراتيجيات GO؛ وقاعدة مخطط GLM-5.3 القديمة متقاعدة.

## البنية (مختصرة)

![The three layers](public/diagrams/architecture-brief.svg)

## الاستراتيجيات

![Strategies](public/diagrams/strategies.svg)

**أربع فئات GO واعية بالخطة.** كل فئة تعلن خريطة GO وخريطة **GO Plus** أقوى؛ يقرأ `apply-strategy.js` ملف `~/.olympus/go-plan.json` ويكتب الخريطة الصحيحة. يبقى `go-max-quality` اسمًا مستعارًا قديمًا مخفيًا.

| الفئة | خريطة GO | خريطة GO Plus |
|------|--------|-------------|
| `go-ultra` | Apollo DeepSeek V4.1 Flash · Atlas Hy3 · Kimi K3.1 Pro (backend/frontend/security) · Hy4 Preview (QA) · MiMo V2.6 Pro (integrations) · GPT-5.6 Luna (data/DevOps) · Callimachus DeepSeek | the same top roster |
| `go-quality` | Apollo DeepSeek · Atlas Hy3 · Kimi K3.1 Pro (backend/security) · DeepSeek (frontend/QA/DB/vault) · MiMo Flash (integrations/DevOps) | Kimi on frontend too · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna data/DevOps |
| `go-balanced` (default) | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on the volume gods | Kimi backend/security · Hy4 Preview QA · MiMo Pro integrations · GPT-5.6 Luna DevOps |
| `go-budget` | Apollo DeepSeek · Atlas Hy3 · DeepSeek specialists · MiMo Flash on volume + vault | MiMo Pro on the volume gods · MiMo Flash on the vault |

**ZEN دفع حسب الاستخدام بحدود صريحة.** `zen-max-quality` و`zen-balanced` و`zen-budget` تعلن حدود **USD + رموز** لكل 5 ساعات/أسبوع/شهر ($400 / $150 / $50 شهريًا، مع حدود رموز مطابقة). يدمج مكبح الإنفاق حد الاستراتيجية مع `cost-caps.json` وحدود البيئة؛ القيمة الأكثر صرامة تفوز. هذه حدود لا فواتير.

**الاستراتيجيات المخصصة قابلة للتحرير.** أنشئ وحرّر وكرّر واحذف من Settings؛ بلا حد عددي ثابت؛ حدود USD/رموز شهرية اختيارية؛ كل نموذج يُتحقق منه مقابل المزوّدين المسجلين فعليًا في OpenCode. يبدأ Builder بالاستراتيجية **الحالية**، لذا لا يبدّل Start البسيط الإعداد الحي بالخطأ.

**Local يعمل على عتادك.** يفحص OLYMPUS Ollama `:11434` وLM Studio `:1234` وvLLM `:8000` وllama.cpp `:8080` أو أي نقطة نهاية متوافقة مع OpenAI؛ ويرفض التطبيق مع جدول probe عندما لا يستجيب شيء. المتطلبات: tool calling + سياق ≥32k؛ انظر [LOCAL-LLM.md](LOCAL-LLM.md).

**حقيقة المسارات (v0.1.24).** OpenCode **2.4.5** مثبّت بعد البوابة المعزولة. تحقق probe حقيقي برمز واحد من DeepSeek V4.1 Flash وMiMo V2.6 Flash/Pro وHy3 وKimi K3/K3.1 Pro وGLM-5.3-Flash وGPT-6/5.6 Luna وHy4 Preview. **Gemini 4 Argon يعيد HTTP 404 عند المزوّد**؛ qwen3.8-flash/max وqwen3.7-plus وminimax-m3 تجيب “requires an API key” — ولا يُعطى أي منها دورًا. تعرض بطاقة Settings الخطة النشطة والخريطة التي ستعمل؛ ويقرأ جدول Cost النموذج المطبق فعليًا في `opencode.json`.

انظر [MODEL-STRATEGIES.md](MODEL-STRATEGIES.md) للمصفوفة الكاملة لكل إله والحدود وStrategy Builder.

## إلغاء التثبيت

آمن للخزنة — لا يحذف خزنتك أو مجلد مشروعك أبدًا دون تأكيد.

```bash
bash scripts/install/uninstall.sh
```

## الوثائق

| المستند | الوصف |
|----------|-------------|
| [AGENTS.md](AGENTS.md) | The 10 gods, 61 demigods, dispatch protocol, instinct system, Symphony |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Layered architecture, plugin/MCP stacks, cache instrumentation, Symphony |
| [EDITORS.md](EDITORS.md) | Supported external editors (Zed, VSCode, VSCodium, Cursor), per-OS install commands, Terminal Bridge protocol |
| [MODEL-STRATEGIES.md](MODEL-STRATEGIES.md) | LLM strategy reference — GO plan strategies, Zen (private models), Local (your hardware), the Strategy Builder, demigod inheritance, switching strategies |
| [BENCHMARKS.md](BENCHMARKS.md) | Eval harness (CI golden tasks) + always-on opt-in benchmark recording (real-world metrics), vault pruning policy |
| [BRAIN-HEALTH.md](BRAIN-HEALTH.md) | The four brain pools, what Compact Brain vs the recycler does, the health score and the before/after benchmark |
| [VOICE.md](VOICE.md) | The voice ladder (Chatterbox / Kokoro / edge-tts), licenses, per-god profiles and setup |
| [LANGUAGES.md](LANGUAGES.md) | The eight locales, Arabic RTL coverage, speech locales and the honest mobile fallback |
| [MOBILE.md](MOBILE.md) | The phone companion (/m), pairing, the tunnel and the security model |
| [RESPONSIVE.md](RESPONSIVE.md) | Breakpoints, the phone/tablet/desktop/TV rules and performance mode |
| [MEDIA.md](MEDIA.md) | The honest media & growth matrix — image lanes, hardware tiers, Craft app maturity, games/marketing pilot, guardrails |
| [TOKEN-ECONOMY.md](TOKEN-ECONOMY.md) | Token cost flow — how OLYMPUS achieves quality at low cost |
| [TESTING.md](TESTING.md) | Test strategy, the stable gate numbers and the evidence trail |
| [LOCAL-LLM.md](LOCAL-LLM.md) | The local strategy and the honest hardware table |
| [STABILITY.md](STABILITY.md) | Stability history and the release truth |
| [HYGIENE.md](HYGIENE.md) · [KNOWN-ISSUES.md](KNOWN-ISSUES.md) | The zero-error gate of record and every declared limit / post-0.1.0 backlog |
| [WORKFLOW.md](WORKFLOW.md) | How a task flows end-to-end — standard dispatch + Symphony latent path |
| [SECURITY.md](SECURITY.md) | Security policy + vulnerability reporting |
| [CONTRIBUTING.md](CONTRIBUTING.md) | How to contribute (setup, demigods, skills, MCPs, code style) · [good first issues](https://github.com/texugo7badger/olympus/labels/good%20first%20issue) |
| [Discussions](https://github.com/texugo7badger/olympus/discussions) | Ideas and Q&A — the feedback channel after a launch post |
| [CREDITS.md](CREDITS.md) | Open-source projects that make OLYMPUS possible |
| [CLA.md](CLA.md) | Contributor License Agreement (required for all PRs) |

## الرخصة — AGPL-3.0-or-later

أوليمبوس مرخّص بموجب [GNU Affero General Public License v3 أو أحدث](LICENSE). إنها رخصة copyleft قوية تضمن:

- حرية الاستخدام والتعديل والتوزيع والاستضافة (شخصي، تجاري، SaaS — أي غرض).
- **الاستخدام عبر الشبكة يفعّل الإفصاح عن المصدر** — إذا عدّلت OLYMPUS وعرضته للمستخدمين عبر شبكة، يجب عليك تقديم شفرة المصدر لنسختك المعدلة لهم (AGPL-3.0 §13).
- **الأعمال المشتقة يجب أن تكون أيضًا AGPL-3.0-or-later.** لا يمكنك إعادة ترخيص OLYMPUS تحت رخصة احتكارية أو متسامحة.

الشيفرة المضمّنة (ECC، OpenDesign، superpowers، caveman، impeccable، context-cache، go-cache recipe) تحتفظ برخصتها الأصلية (MIT أو Apache-2.0). انظر [CREDITS.md](CREDITS.md).

### المساهمة

يجب على كل المساهمين قبول [Contributor License Agreement (CLA)](CLA.md) قبل دمج pull request. يدير CLA تلقائيًا [CLA Assistant 2.0](https://cla-assistant.io/) — عند أول PR يعلّق البوت برابط قبول بنقرة واحدة.

## الدعم

- **Issues:** [github.com/texugo7badger/olympus/issues](https://github.com/texugo7badger/olympus/issues)
- **المناقشات:** [github.com/texugo7badger/olympus/discussions](https://github.com/texugo7badger/olympus/discussions)

<div align="center">

  <h3>ادعم المطوّر</h3>

  <table>
    <tr>
      <td><a href="https://ko-fi.com/G4H521S5GK"><img src="public/diagrams/support-kofi.svg" height="64" alt="Buy me a coffee at ko-fi.com/texugo7badger" /></a></td>
      <td width="16"></td>
      <td><a href="https://livepix.gg/texugo7badger"><img src="public/diagrams/support-pix.svg" height="64" alt="Doe via PIX at livepix.gg/texugo7badger" /></a></td>
    </tr>
  </table>

  <sub>صنع بواسطة <a href="https://github.com/texugo7badger">@texugo7badger</a></sub>

</div>

<sub>OLYMPUS v0.1.25 · هذا README كامل بالعربية؛ README الإنجليزي (`README.md`) هو المرجع المعتمد.</sub>

</div>
