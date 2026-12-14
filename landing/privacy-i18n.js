/* OLYMPUS privacy i18n — v0.1.43. Eight languages, no dependency, no tracking. */
(function () {
  'use strict';
  var T = {
    en: {
      pv_title: 'Privacy · OLYMPUS',
      pv_h1: 'Privacy, plainly.',
      pv_lead: 'OLYMPUS is <b>local-first by construction</b>. This site is static; the app runs on your machine. There is no account, no analytics, no advertising and no telemetry.',
      pv_store_t: 'What this website stores',
      pv_store_p: 'Only two values live in <code>localStorage</code>, after you interact: <code>oly_lang</code> (your language) and <code>oly_consent</code> (that you dismissed the notice). There are <b>no cookies</b>, no tracking pixels, no fingerprinting and no third-party scripts.',
      pv_host_t: 'Hosting',
      pv_host_p: 'Served by <b>Vercel</b> (static hosting) with DNS on <b>Cloudflare</b>. They may keep standard access logs (IP address, user agent, timestamp) for security and operations; OLYMPUS does not receive or process them.',
      pv_app_t: 'The app',
      pv_app_p: 'The desktop app is <b>AGPL-3.0-or-later</b>. Projects, prompts, artifacts and the vault stay on your disk. Credentials stay in OpenCode on your machine; model calls go directly from your machine to the provider you connect.',
      pv_note: 'No OLYMPUS server receives your prompts, projects, keys or telemetry. If you use a hosted provider, that provider\'s terms apply to the requests you send.',
      pv_src_t: 'Source and verification',
      pv_src_p: 'The source is public: <a href="https://github.com/texugo7badger/OLYMPUS" rel="noopener">github.com/texugo7badger/OLYMPUS</a>. The mission guide is one offline HTML file with a hashed data block; every claim is inspectable.',
      pv_contact_t: 'Contact',
      pv_contact_p: 'Questions or a privacy issue: <a href="https://github.com/texugo7badger/OLYMPUS/issues" rel="noopener">open an issue</a>. Security reports follow <a href="https://github.com/texugo7badger/OLYMPUS/blob/main/SECURITY.md" rel="noopener">SECURITY.md</a>.',
      pv_updated: 'Last updated 2026-12-14',
      pv_back: '← Landing', pv_landing: 'Landing', pv_mission: 'Mission', pv_github: 'GitHub'
    },
    pt: {
      pv_title: 'Privacidade · OLYMPUS',
      pv_h1: 'Privacidade, sem rodeios.',
      pv_lead: 'O OLYMPUS é <b>local-first por construção</b>. Este site é estático; o app roda na sua máquina. Sem conta, sem analytics, sem publicidade e sem telemetria.',
      pv_store_t: 'O que este site guarda',
      pv_store_p: 'Apenas dois valores ficam no <code>localStorage</code>, depois de você interagir: <code>oly_lang</code> (seu idioma) e <code>oly_consent</code> (que dispensou o aviso). <b>Sem cookies</b>, sem pixels de rastreamento, sem fingerprint e sem scripts de terceiros.',
      pv_host_t: 'Hospedagem',
      pv_host_p: 'Servido pela <b>Vercel</b> (hospedagem estática) com DNS na <b>Cloudflare</b>. Eles podem manter logs padrão de acesso (IP, user agent, horário) por segurança e operação; o OLYMPUS não os recebe nem processa.',
      pv_app_t: 'O app',
      pv_app_p: 'O app desktop é <b>AGPL-3.0-or-later</b>. Projetos, prompts, artefatos e o cofre ficam no seu disco. As credenciais ficam no OpenCode, na sua máquina; as chamadas de modelo vão direto da sua máquina ao provedor que você conectar.',
      pv_note: 'Nenhum servidor OLYMPUS recebe seus prompts, projetos, chaves ou telemetria. Se usar um provedor hospedado, os termos dele valem para as requisições que você envia.',
      pv_src_t: 'Código e verificação',
      pv_src_p: 'O código é público: <a href="https://github.com/texugo7badger/OLYMPUS" rel="noopener">github.com/texugo7badger/OLYMPUS</a>. O guia da missão é um único HTML offline com bloco de dados hasheado; cada alegação é inspecionável.',
      pv_contact_t: 'Contato',
      pv_contact_p: 'Dúvidas ou um problema de privacidade: <a href="https://github.com/texugo7badger/OLYMPUS/issues" rel="noopener">abra uma issue</a>. Relatos de segurança seguem o <a href="https://github.com/texugo7badger/OLYMPUS/blob/main/SECURITY.md" rel="noopener">SECURITY.md</a>.',
      pv_updated: 'Última atualização 2026-12-14',
      pv_back: '← Início', pv_landing: 'Início', pv_mission: 'Missão', pv_github: 'GitHub'
    },
    es: {
      pv_title: 'Privacidad · OLYMPUS',
      pv_h1: 'Privacidad, sin rodeos.',
      pv_lead: 'OLYMPUS es <b>local-first por construcción</b>. Este sitio es estático; la app se ejecuta en tu máquina. Sin cuenta, sin analítica, sin publicidad y sin telemetría.',
      pv_store_t: 'Qué guarda este sitio',
      pv_store_p: 'Solo dos valores viven en <code>localStorage</code>, después de interactuar: <code>oly_lang</code> (tu idioma) y <code>oly_consent</code> (que descartaste el aviso). <b>Sin cookies</b>, sin píxeles de seguimiento, sin fingerprinting y sin scripts de terceros.',
      pv_host_t: 'Alojamiento',
      pv_host_p: 'Servido por <b>Vercel</b> (alojamiento estático) con DNS en <b>Cloudflare</b>. Pueden conservar logs estándar de acceso (IP, user agent, fecha) por seguridad y operación; OLYMPUS no los recibe ni procesa.',
      pv_app_t: 'La app',
      pv_app_p: 'La app de escritorio es <b>AGPL-3.0-or-later</b>. Proyectos, prompts, artefactos y el cofre quedan en tu disco. Las credenciales quedan en OpenCode, en tu máquina; las llamadas van directas al proveedor que conectes.',
      pv_note: 'Ningún servidor de OLYMPUS recibe tus prompts, proyectos, claves o telemetría. Si usas un proveedor alojado, sus términos se aplican a las peticiones que envías.',
      pv_src_t: 'Código y verificación',
      pv_src_p: 'El código es público: <a href="https://github.com/texugo7badger/OLYMPUS" rel="noopener">github.com/texugo7badger/OLYMPUS</a>. La guía de la misión es un único HTML offline con bloque de datos hasheado; cada afirmación es inspeccionable.',
      pv_contact_t: 'Contacto',
      pv_contact_p: 'Dudas o un problema de privacidad: <a href="https://github.com/texugo7badger/OLYMPUS/issues" rel="noopener">abre una issue</a>. Los informes de seguridad siguen <a href="https://github.com/texugo7badger/OLYMPUS/blob/main/SECURITY.md" rel="noopener">SECURITY.md</a>.',
      pv_updated: 'Última actualización 2026-12-14',
      pv_back: '← Inicio', pv_landing: 'Inicio', pv_mission: 'Misión', pv_github: 'GitHub'
    },
    fr: {
      pv_title: 'Confidentialité · OLYMPUS',
      pv_h1: 'Confidentialité, simplement.',
      pv_lead: 'OLYMPUS est <b>local-first par construction</b>. Ce site est statique ; l\'app tourne sur votre machine. Sans compte, sans analytics, sans publicité et sans télémétrie.',
      pv_store_t: 'Ce que ce site stocke',
      pv_store_p: 'Deux valeurs seulement vivent dans <code>localStorage</code>, après interaction : <code>oly_lang</code> (votre langue) et <code>oly_consent</code> (que vous avez fermé l\'avis). <b>Aucun cookie</b>, aucun pixel de suivi, aucun fingerprinting et aucun script tiers.',
      pv_host_t: 'Hébergement',
      pv_host_p: 'Servi par <b>Vercel</b> (hébergement statique) avec DNS chez <b>Cloudflare</b>. Ils peuvent conserver des logs d\'accès standards (IP, user agent, horodatage) pour la sécurité et l\'exploitation ; OLYMPUS ne les reçoit pas.',
      pv_app_t: 'L\'app',
      pv_app_p: 'L\'app desktop est <b>AGPL-3.0-or-later</b>. Projets, prompts, artefacts et le coffre restent sur votre disque. Les identifiants restent dans OpenCode, sur votre machine ; les appels vont directement au fournisseur connecté.',
      pv_note: 'Aucun serveur OLYMPUS ne reçoit vos prompts, projets, clés ou télémétrie. Si vous utilisez un fournisseur hébergé, ses conditions s\'appliquent aux requêtes envoyées.',
      pv_src_t: 'Source et vérification',
      pv_src_p: 'Le code est public : <a href="https://github.com/texugo7badger/OLYMPUS" rel="noopener">github.com/texugo7badger/OLYMPUS</a>. Le guide de mission est un seul HTML hors ligne avec un bloc de données haché ; chaque affirmation est inspectable.',
      pv_contact_t: 'Contact',
      pv_contact_p: 'Questions ou problème de confidentialité : <a href="https://github.com/texugo7badger/OLYMPUS/issues" rel="noopener">ouvrez une issue</a>. Les rapports de sécurité suivent <a href="https://github.com/texugo7badger/OLYMPUS/blob/main/SECURITY.md" rel="noopener">SECURITY.md</a>.',
      pv_updated: 'Dernière mise à jour 2026-12-14',
      pv_back: '← Accueil', pv_landing: 'Accueil', pv_mission: 'Mission', pv_github: 'GitHub'
    },
    de: {
      pv_title: 'Datenschutz · OLYMPUS',
      pv_h1: 'Datenschutz, klar gesagt.',
      pv_lead: 'OLYMPUS ist <b>local-first by design</b>. Diese Seite ist statisch; die App läuft auf deiner Maschine. Kein Konto, keine Analytics, keine Werbung und keine Telemetrie.',
      pv_store_t: 'Was diese Website speichert',
      pv_store_p: 'Nur zwei Werte liegen im <code>localStorage</code>, nachdem du interagierst: <code>oly_lang</code> (deine Sprache) und <code>oly_consent</code> (dass du den Hinweis geschlossen hast). <b>Keine Cookies</b>, keine Tracking-Pixel, kein Fingerprinting und keine Drittanbieter-Skripte.',
      pv_host_t: 'Hosting',
      pv_host_p: 'Ausgeliefert von <b>Vercel</b> (statisches Hosting) mit DNS bei <b>Cloudflare</b>. Beide können Standard-Zugriffslogs (IP, User Agent, Zeitstempel) für Sicherheit und Betrieb behalten; OLYMPUS erhält sie nicht.',
      pv_app_t: 'Die App',
      pv_app_p: 'Die Desktop-App ist <b>AGPL-3.0-or-later</b>. Projekte, Prompts, Artefakte und der Vault bleiben auf deiner Platte. Zugangsdaten bleiben in OpenCode auf deiner Maschine; Modellaufrufe gehen direkt an den verbundenen Anbieter.',
      pv_note: 'Kein OLYMPUS-Server erhält deine Prompts, Projekte, Schlüssel oder Telemetrie. Bei einem gehosteten Anbieter gelten dessen Bedingungen für die gesendeten Anfragen.',
      pv_src_t: 'Quellcode und Prüfung',
      pv_src_p: 'Der Quellcode ist öffentlich: <a href="https://github.com/texugo7badger/OLYMPUS" rel="noopener">github.com/texugo7badger/OLYMPUS</a>. Der Mission-Guide ist eine einzige Offline-HTML-Datei mit gehashtem Datenblock; jede Aussage ist prüfbar.',
      pv_contact_t: 'Kontakt',
      pv_contact_p: 'Fragen oder ein Datenschutzproblem: <a href="https://github.com/texugo7badger/OLYMPUS/issues" rel="noopener">Issue öffnen</a>. Sicherheitsmeldungen folgen <a href="https://github.com/texugo7badger/OLYMPUS/blob/main/SECURITY.md" rel="noopener">SECURITY.md</a>.',
      pv_updated: 'Zuletzt aktualisiert 2026-12-14',
      pv_back: '← Start', pv_landing: 'Start', pv_mission: 'Mission', pv_github: 'GitHub'
    },
    ja: {
      pv_title: 'プライバシー · OLYMPUS',
      pv_h1: 'プライバシーを率直に。',
      pv_lead: 'OLYMPUS は <b>local-first 設計</b>です。このサイトは静的で、アプリはあなたのマシンで動きます。アカウント、分析、広告、テレメトリはありません。',
      pv_store_t: 'このサイトが保存するもの',
      pv_store_p: '操作後に <code>localStorage</code> へ保存されるのは二つだけです：<code>oly_lang</code>（言語）と <code>oly_consent</code>（通知を閉じたこと）。<b>Cookie なし</b>、追跡ピクセルなし、フィンガープリントなし、第三者スクリプトなし。',
      pv_host_t: 'ホスティング',
      pv_host_p: '<b>Vercel</b>（静的ホスティング）、DNS は <b>Cloudflare</b>。両者はセキュリティと運用のため標準アクセスログ（IP、ユーザーエージェント、時刻）を保持する場合がありますが、OLYMPUS は受け取りません。',
      pv_app_t: 'アプリ',
      pv_app_p: 'デスクトップアプリは <b>AGPL-3.0-or-later</b>。プロジェクト、プロンプト、成果物、Vault はあなたのディスクに残ります。認証情報は OpenCode に残り、モデル呼び出しは接続したプロバイダーへ直接送られます。',
      pv_note: 'OLYMPUS のサーバーがプロンプト、プロジェクト、キー、テレメトリを受け取ることはありません。ホスト型プロバイダーを使う場合、その利用規約が送信リクエストに適用されます。',
      pv_src_t: 'ソースと検証',
      pv_src_p: 'ソースは公開されています：<a href="https://github.com/texugo7badger/OLYMPUS" rel="noopener">github.com/texugo7badger/OLYMPUS</a>。ミッションガイドはハッシュ付きデータブロックを持つ単一のオフライン HTML で、すべての主張を検査できます。',
      pv_contact_t: '連絡先',
      pv_contact_p: '質問やプライバシー問題は <a href="https://github.com/texugo7badger/OLYMPUS/issues" rel="noopener">Issue を開く</a>。セキュリティ報告は <a href="https://github.com/texugo7badger/OLYMPUS/blob/main/SECURITY.md" rel="noopener">SECURITY.md</a> に従います。',
      pv_updated: '最終更新 2026-12-14',
      pv_back: '← ホーム', pv_landing: 'ホーム', pv_mission: 'ミッション', pv_github: 'GitHub'
    },
    zh: {
      pv_title: '隐私 · OLYMPUS',
      pv_h1: '隐私，直说。',
      pv_lead: 'OLYMPUS 采用 <b>本地优先设计</b>。本站是静态页面，应用在你的机器上运行。没有账户、分析、广告或遥测。',
      pv_store_t: '本站保存什么',
      pv_store_p: '只有两个值会在你交互后写入 <code>localStorage</code>：<code>oly_lang</code>（语言）和 <code>oly_consent</code>（你关闭了提示）。<b>没有 Cookie</b>、没有跟踪像素、没有指纹识别、没有第三方脚本。',
      pv_host_t: '托管',
      pv_host_p: '由 <b>Vercel</b>（静态托管）提供，DNS 在 <b>Cloudflare</b>。它们可能为安全和运营保留标准访问日志（IP、User Agent、时间戳）；OLYMPUS 不会接收或处理这些日志。',
      pv_app_t: '应用',
      pv_app_p: '桌面应用采用 <b>AGPL-3.0-or-later</b>。项目、提示、产物和 Vault 留在你的磁盘上。凭据留在你机器上的 OpenCode 中；模型调用直接从你的机器发往你连接的提供商。',
      pv_note: '没有 OLYMPUS 服务器接收你的提示、项目、密钥或遥测。若使用托管提供商，其条款适用于你发送的请求。',
      pv_src_t: '源码与验证',
      pv_src_p: '源码公开：<a href="https://github.com/texugo7badger/OLYMPUS" rel="noopener">github.com/texugo7badger/OLYMPUS</a>。任务指南是一个带哈希数据块的离线 HTML 文件；每项声明都可检查。',
      pv_contact_t: '联系',
      pv_contact_p: '问题或隐私事项：<a href="https://github.com/texugo7badger/OLYMPUS/issues" rel="noopener">提交 issue</a>。安全报告遵循 <a href="https://github.com/texugo7badger/OLYMPUS/blob/main/SECURITY.md" rel="noopener">SECURITY.md</a>。',
      pv_updated: '最后更新 2026-12-14',
      pv_back: '← 首页', pv_landing: '首页', pv_mission: '任务', pv_github: 'GitHub'
    },
    ar: {
      pv_title: 'الخصوصية · OLYMPUS',
      pv_h1: 'الخصوصية بصراحة.',
      pv_lead: 'OLYMPUS <b>محلي أولًا بالتصميم</b>. هذا الموقع ثابت؛ والتطبيق يعمل على جهازك. لا حساب، لا تحليلات، لا إعلانات ولا تتبّع.',
      pv_store_t: 'ماذا يحفظ هذا الموقع',
      pv_store_p: 'قيمتان فقط تُحفظان في <code>localStorage</code> بعد تفاعلك: <code>oly_lang</code> (لغتك) و<code>oly_consent</code> (أنك أغلقت الإشعار). <b>لا كوكيز</b>، لا بكسلات تتبّع، لا بصمات ولا نصوص طرف ثالث.',
      pv_host_t: 'الاستضافة',
      pv_host_p: 'يُقدَّم بواسطة <b>Vercel</b> (استضافة ثابتة) مع DNS على <b>Cloudflare</b>. قد يحتفظان بسجلات وصول قياسية (IP، وكيل المستخدم، الوقت) للأمن والتشغيل؛ وOLYMPUS لا يستلمها أو يعالجها.',
      pv_app_t: 'التطبيق',
      pv_app_p: 'تطبيق سطح المكتب <b>AGPL-3.0-or-later</b>. المشاريع والمطالبات والمخرجات والخزنة تبقى على قرصك. تبقى بيانات الاعتماد في OpenCode على جهازك؛ ونداءات النماذج تذهب مباشرة إلى المزوّد الذي تصله.',
      pv_note: 'لا يستلم أي خادم OLYMPUS مطالباتك أو مشاريعك أو مفاتيحك أو تتبّعك. إذا استخدمت مزوّدًا مستضافًا، تنطبق شروطه على الطلبات التي ترسلها.',
      pv_src_t: 'المصدر والتحقّق',
      pv_src_p: 'المصدر عام: <a href="https://github.com/texugo7badger/OLYMPUS" rel="noopener">github.com/texugo7badger/OLYMPUS</a>. دليل المهمة ملف HTML واحد دون اتصال مع كتلة بيانات مُجزّأة؛ كل ادعاء قابل للفحص.',
      pv_contact_t: 'التواصل',
      pv_contact_p: 'أسئلة أو مشكلة خصوصية: <a href="https://github.com/texugo7badger/OLYMPUS/issues" rel="noopener">افتح issue</a>. تقارير الأمن تتبع <a href="https://github.com/texugo7badger/OLYMPUS/blob/main/SECURITY.md" rel="noopener">SECURITY.md</a>.',
      pv_updated: 'آخر تحديث 2026-12-14',
      pv_back: '← الرئيسية', pv_landing: 'الرئيسية', pv_mission: 'المهمة', pv_github: 'GitHub'
    }
  };
  var current = 'en';
  function detect() {
    try {
      var q = new URLSearchParams(location.search).get('lang');
      if (q && T[q]) return q;
      var s = localStorage.getItem('oly_lang');
      if (s && T[s]) return s;
    } catch (e) {}
    var n = (navigator.language || 'en').toLowerCase();
    if (n.indexOf('pt') === 0) return 'pt';
    if (n.indexOf('es') === 0) return 'es';
    if (n.indexOf('fr') === 0) return 'fr';
    if (n.indexOf('de') === 0) return 'de';
    if (n.indexOf('ja') === 0) return 'ja';
    if (n.indexOf('zh') === 0) return 'zh';
    if (n.indexOf('ar') === 0) return 'ar';
    return 'en';
  }
  function apply(lang) {
    current = T[lang] ? lang : 'en';
    var d = T[current];
    document.documentElement.lang = current === 'pt' ? 'pt-BR' : current;
    document.documentElement.dir = current === 'ar' ? 'rtl' : 'ltr';
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var k = el.getAttribute('data-i18n');
      if (d[k] != null) el.textContent = d[k];
    });
    document.querySelectorAll('[data-i18n-html]').forEach(function (el) {
      var k = el.getAttribute('data-i18n-html');
      if (d[k] != null) el.innerHTML = d[k];
    });
    document.title = d.pv_title || T.en.pv_title;
    var sel = document.getElementById('lang');
    if (sel) sel.value = current;
    try { localStorage.setItem('oly_lang', current); } catch (e) {}
  }
  function init() {
    apply(detect());
    var sel = document.getElementById('lang');
    if (sel) sel.addEventListener('change', function () { apply(sel.value); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
