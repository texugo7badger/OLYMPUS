/**
 * i18n-intel.ts — v0.1.24: the God Intelligence Dashboard in eight languages.
 * Self-contained (the dashboard is one surface); `intelText(lang)` falls back
 * to English for any future locale. Keep the keys in sync with the component.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
export interface IntelText {
  title: string;
  loading: string;
  failed: string;
  vaultHint: string;
  liveCampaign: string;
  starting: string;
  hitRate: string;
  totalDispatches: string;
  orphans: string;
  contradictions: string;
  pendingEvolutions: string;
  totalInstincts: string;
  callimachus: string;
  curatingNow: string;
  watching: string;
  curateNow: string;
  curating: string;
  running: string;
  retrieval: string;
  paused: string;
  ready: string;
  ftsOnly: string;
  refresh: string;
  buildIndex: string;
  hitRate14: string;
  smarter: string;
  learning: string;
  cold: string;
  today: string;
  healthTitle: string;
  shortCircuits: string;
  hitRateLabel: string;
  tokensSaved: string;
  avgConfidence: string;
  classifierAgreement: string;
  topInstincts: string;
  perGodBreakdown: string;
  perGod: string;
  expand: string;
  gods: string;
  lastPass: string;
  noPass: string;
  next: string;
  noGlobal: string;
  lastDeterministic: string;
  passComplete: string;
  modelStarted: string;
}

const en: IntelText = {
  title: 'God Intelligence Dashboard', loading: 'loading brain stats',
  failed: 'Failed to load brain stats: {error}',
  vaultHint: '(Is the vault initialized? Run `python3 scripts/seed-vault.py` then dispatch a task.)',
  liveCampaign: 'Live campaign', starting: 'Campaign starting — no hop in flight yet.',
  hitRate: 'Short-circuit hit rate', totalDispatches: 'Total dispatches',
  orphans: 'Orphans', contradictions: 'Contradictions', pendingEvolutions: 'Pending evolutions',
  totalInstincts: 'Total instincts', callimachus: 'Callimachus · VaultBrain maintenance',
  curatingNow: 'curating now', watching: 'watching', curateNow: 'curate now', curating: 'curating…', running: 'running',
  retrieval: 'Retrieval · local hybrid', paused: 'paused', ready: 'ready', ftsOnly: 'fts only',
  refresh: 'refresh', buildIndex: 'build index', hitRate14: 'Short-Circuit Hit Rate (14 days)',
  smarter: 'The gods are getting smarter', learning: 'The brain is learning', cold: 'The brain is still cold-starting',
  today: 'today', healthTitle: 'Short-Circuit Health (live telemetry)',
  shortCircuits: 'Short-Circuits', hitRateLabel: 'Hit Rate', tokensSaved: 'Tokens Saved',
  avgConfidence: 'Avg Confidence', classifierAgreement: 'Classifier Agreement',
  topInstincts: 'Top instincts (by fire count)', perGodBreakdown: 'Per-god breakdown ({n} gods)',
  perGod: 'Per-God Intelligence', expand: 'expand', gods: 'gods',
  lastPass: 'last pass {n}m ago', noPass: 'no pass recorded', next: 'next {time}',
  noGlobal: 'No global shortcut has passed cross-project proof yet. Project memory stays scoped — that is the guard against a generalized hallucination.',
  lastDeterministic: 'last deterministic pass: archived {archived} · project-scoped {scoped} · promoted {promoted} · candidates {candidates}',
  passComplete: 'Deterministic pass complete', modelStarted: 'Callimachus model pass started',
};

const pt: IntelText = {
  title: 'Dashboard de Inteligência dos Deuses', loading: 'a carregar estatísticas do cérebro',
  failed: 'Falha ao carregar as estatísticas do cérebro: {error}',
  vaultHint: '(O vault está inicializado? Corre `python3 scripts/seed-vault.py` e envia uma tarefa.)',
  liveCampaign: 'Campanha ao vivo', starting: 'Campanha a começar — ainda sem hop em execução.',
  hitRate: 'Taxa de short-circuit', totalDispatches: 'Total de dispatches',
  orphans: 'Órfãos', contradictions: 'Contradições', pendingEvolutions: 'Evoluções pendentes',
  totalInstincts: 'Total de instintos', callimachus: 'Calímaco · manutenção do VaultBrain',
  curatingNow: 'a curar agora', watching: 'a observar', curateNow: 'curar agora', curating: 'a curar…', running: 'a correr',
  retrieval: 'Retrieval · híbrido local', paused: 'em pausa', ready: 'pronto', ftsOnly: 'só FTS',
  refresh: 'atualizar', buildIndex: 'construir índice', hitRate14: 'Taxa de short-circuit (14 dias)',
  smarter: 'Os deuses estão a ficar mais inteligentes', learning: 'O cérebro está a aprender', cold: 'O cérebro ainda está a arrancar',
  today: 'hoje', healthTitle: 'Saúde do short-circuit (telemetria ao vivo)',
  shortCircuits: 'Short-circuits', hitRateLabel: 'Taxa de acerto', tokensSaved: 'Tokens poupados',
  avgConfidence: 'Confiança média', classifierAgreement: 'Concordância do classificador',
  topInstincts: 'Top instintos (por disparos)', perGodBreakdown: 'Por deus ({n} deuses)',
  perGod: 'Inteligência por deus', expand: 'expandir', gods: 'deuses',
  lastPass: 'última passagem há {n}m', noPass: 'sem passagem registada', next: 'próxima {time}',
  noGlobal: 'Nenhum atalho global passou a prova cross-project. A memória do projeto fica limitada ao projeto — é a proteção contra uma alucinação generalizada.',
  lastDeterministic: 'última passagem determinística: arquivados {archived} · do projeto {scoped} · promovidos {promoted} · candidatos {candidates}',
  passComplete: 'Passagem determinística concluída', modelStarted: 'Passagem de modelo do Calímaco iniciada',
};

const es: IntelText = {
  title: 'Panel de Inteligencia de los Dioses', loading: 'cargando estadísticas del cerebro',
  failed: 'No se pudieron cargar las estadísticas del cerebro: {error}',
  vaultHint: '(¿El vault está inicializado? Ejecuta `python3 scripts/seed-vault.py` y envía una tarea.)',
  liveCampaign: 'Campaña en vivo', starting: 'Campaña iniciando — aún sin hop en vuelo.',
  hitRate: 'Tasa de short-circuit', totalDispatches: 'Total de dispatches',
  orphans: 'Huérfanos', contradictions: 'Contradicciones', pendingEvolutions: 'Evoluciones pendientes',
  totalInstincts: 'Total de instintos', callimachus: 'Calímaco · mantenimiento de VaultBrain',
  curatingNow: 'curando ahora', watching: 'observando', curateNow: 'curar ahora', curating: 'curando…', running: 'en marcha',
  retrieval: 'Retrieval · híbrido local', paused: 'en pausa', ready: 'listo', ftsOnly: 'solo FTS',
  refresh: 'actualizar', buildIndex: 'construir índice', hitRate14: 'Tasa de short-circuit (14 días)',
  smarter: 'Los dioses se están volviendo más listos', learning: 'El cerebro está aprendiendo', cold: 'El cerebro aún está arrancando',
  today: 'hoy', healthTitle: 'Salud del short-circuit (telemetría en vivo)',
  shortCircuits: 'Short-circuits', hitRateLabel: 'Tasa de acierto', tokensSaved: 'Tokens ahorrados',
  avgConfidence: 'Confianza media', classifierAgreement: 'Acuerdo del clasificador',
  topInstincts: 'Top instintos (por disparos)', perGodBreakdown: 'Por dios ({n} dioses)',
  perGod: 'Inteligencia por dios', expand: 'expandir', gods: 'dioses',
  lastPass: 'última pasada hace {n}m', noPass: 'sin pasada registrada', next: 'próxima {time}',
  noGlobal: 'Ningún atajo global ha pasado la prueba cross-project. La memoria del proyecto queda limitada al proyecto — es la protección contra una alucinación generalizada.',
  lastDeterministic: 'última pasada determinista: archivados {archived} · del proyecto {scoped} · promovidos {promoted} · candidatos {candidates}',
  passComplete: 'Pasada determinista completada', modelStarted: 'Pasada de modelo de Calímaco iniciada',
};

const fr: IntelText = {
  title: 'Tableau d’intelligence des dieux', loading: 'chargement des statistiques du cerveau',
  failed: 'Impossible de charger les statistiques du cerveau : {error}',
  vaultHint: '(Le vault est-il initialisé ? Lance `python3 scripts/seed-vault.py` puis envoie une tâche.)',
  liveCampaign: 'Campagne en direct', starting: 'Campagne en démarrage — aucun hop en vol.',
  hitRate: 'Taux de short-circuit', totalDispatches: 'Total des dispatches',
  orphans: 'Orphelins', contradictions: 'Contradictions', pendingEvolutions: 'Évolutions en attente',
  totalInstincts: 'Total des instincts', callimachus: 'Callimaque · maintenance VaultBrain',
  curatingNow: 'cure en cours', watching: 'en observation', curateNow: 'curer maintenant', curating: 'cure…', running: 'en cours',
  retrieval: 'Retrieval · hybride local', paused: 'en pause', ready: 'prêt', ftsOnly: 'FTS seul',
  refresh: 'actualiser', buildIndex: 'construire l’index', hitRate14: 'Taux de short-circuit (14 jours)',
  smarter: 'Les dieux deviennent plus intelligents', learning: 'Le cerveau apprend', cold: 'Le cerveau démarre encore',
  today: 'aujourd’hui', healthTitle: 'Santé du short-circuit (télémétrie live)',
  shortCircuits: 'Short-circuits', hitRateLabel: 'Taux d’atteinte', tokensSaved: 'Tokens économisés',
  avgConfidence: 'Confiance moyenne', classifierAgreement: 'Accord du classifieur',
  topInstincts: 'Top instincts (par déclenchements)', perGodBreakdown: 'Par dieu ({n} dieux)',
  perGod: 'Intelligence par dieu', expand: 'étendre', gods: 'dieux',
  lastPass: 'dernière passe il y a {n}m', noPass: 'aucune passe enregistrée', next: 'prochaine {time}',
  noGlobal: 'Aucun raccourci global n’a passé la preuve cross-project. La mémoire du projet reste limitée — c’est la garde contre une hallucination généralisée.',
  lastDeterministic: 'dernière passe déterministe : archivés {archived} · du projet {scoped} · promus {promoted} · candidats {candidates}',
  passComplete: 'Passe déterministe terminée', modelStarted: 'Passe modèle de Callimaque lancée',
};

const de: IntelText = {
  title: 'Götter-Intelligenz-Dashboard', loading: 'Gehirnstatistik wird geladen',
  failed: 'Gehirnstatistik konnte nicht geladen werden: {error}',
  vaultHint: '(Ist der Vault initialisiert? Führe `python3 scripts/seed-vault.py` aus und starte eine Aufgabe.)',
  liveCampaign: 'Live-Kampagne', starting: 'Kampagne startet — noch kein Hop in Ausführung.',
  hitRate: 'Short-Circuit-Trefferquote', totalDispatches: 'Dispatches gesamt',
  orphans: 'Waisen', contradictions: 'Widersprüche', pendingEvolutions: 'Ausstehende Evolutionen',
  totalInstincts: 'Instinkte gesamt', callimachus: 'Kallimachos · VaultBrain-Wartung',
  curatingNow: 'kuratiert jetzt', watching: 'beobachtet', curateNow: 'jetzt kuratieren', curating: 'kuratiert…', running: 'läuft',
  retrieval: 'Retrieval · lokal hybrid', paused: 'pausiert', ready: 'bereit', ftsOnly: 'nur FTS',
  refresh: 'aktualisieren', buildIndex: 'Index bauen', hitRate14: 'Short-Circuit-Trefferquote (14 Tage)',
  smarter: 'Die Götter werden klüger', learning: 'Das Gehirn lernt', cold: 'Das Gehirn startet noch',
  today: 'heute', healthTitle: 'Short-Circuit-Gesundheit (Live-Telemetrie)',
  shortCircuits: 'Short-Circuits', hitRateLabel: 'Trefferquote', tokensSaved: 'Tokens gespart',
  avgConfidence: 'Durchschnittliches Vertrauen', classifierAgreement: 'Klassifizierer-Übereinstimmung',
  topInstincts: 'Top-Instinkte (nach Auslösungen)', perGodBreakdown: 'Pro Gott ({n} Götter)',
  perGod: 'Intelligenz pro Gott', expand: 'erweitern', gods: 'Götter',
  lastPass: 'letzter Durchlauf vor {n}m', noPass: 'kein Durchlauf erfasst', next: 'nächster {time}',
  noGlobal: 'Noch kein globaler Shortcut hat den Cross-Project-Beweis bestanden. Projektwissen bleibt begrenzt — das ist der Schutz gegen generalisierte Halluzination.',
  lastDeterministic: 'letzter deterministischer Durchlauf: archiviert {archived} · projektbezogen {scoped} · befördert {promoted} · Kandidaten {candidates}',
  passComplete: 'Deterministischer Durchlauf abgeschlossen', modelStarted: 'Kallimachos-Modelllauf gestartet',
};

const ja: IntelText = {
  title: '神々の知性ダッシュボード', loading: '脳の統計を読み込み中',
  failed: '脳の統計を読み込めませんでした: {error}',
  vaultHint: '（Vault は初期化済みですか？ `python3 scripts/seed-vault.py` を実行してタスクを送ってください。）',
  liveCampaign: 'ライブキャンペーン', starting: 'キャンペーン開始中 — まだ hop は実行されていません。',
  hitRate: 'ショートサーキット率', totalDispatches: 'ディスパッチ合計',
  orphans: '孤立', contradictions: '矛盾', pendingEvolutions: '保留中の進化',
  totalInstincts: 'インスティンクト合計', callimachus: 'カリマコス · VaultBrain メンテナンス',
  curatingNow: 'キュレーション中', watching: '監視中', curateNow: '今すぐキュレーション', curating: 'キュレーション中…', running: '実行中',
  retrieval: 'Retrieval · ローカルハイブリッド', paused: '一時停止', ready: '準備完了', ftsOnly: 'FTS のみ',
  refresh: '更新', buildIndex: 'インデックス構築', hitRate14: 'ショートサーキット率（14日）',
  smarter: '神々は賢くなっています', learning: '脳は学習しています', cold: '脳はまだ起動中です',
  today: '今日', healthTitle: 'ショートサーキットの健康（ライブテレメトリ）',
  shortCircuits: 'ショートサーキット', hitRateLabel: 'ヒット率', tokensSaved: '節約トークン',
  avgConfidence: '平均信頼度', classifierAgreement: '分類器の一致',
  topInstincts: 'トップインスティンクト（発火回数）', perGodBreakdown: '神ごと（{n} 神）',
  perGod: '神ごとの知性', expand: '展開', gods: '神々',
  lastPass: '前回のパス {n}m 前', noPass: 'パスの記録なし', next: '次回 {time}',
  noGlobal: 'クロスプロジェクトの証明を通ったグローバルショートカットはまだありません。プロジェクト記憶は範囲内に留まります — これが一般化された幻覚への防御です。',
  lastDeterministic: '前回の決定論的パス: アーカイブ {archived} · プロジェクト {scoped} · 昇格 {promoted} · 候補 {candidates}',
  passComplete: '決定論的パス完了', modelStarted: 'カリマコスのモデルパスを開始',
};

const zh: IntelText = {
  title: '神祇智能仪表盘', loading: '正在加载大脑统计',
  failed: '无法加载大脑统计：{error}',
  vaultHint: '（Vault 已初始化？运行 `python3 scripts/seed-vault.py` 后派发任务。）',
  liveCampaign: '实时行动', starting: '行动启动中——尚无 hop 在执行。',
  hitRate: '短路命中率', totalDispatches: '派发总数',
  orphans: '孤点', contradictions: '矛盾', pendingEvolutions: '待进化',
  totalInstincts: '本能总数', callimachus: '卡利马科斯 · VaultBrain 维护',
  curatingNow: '正在策展', watching: '观察中', curateNow: '立即策展', curating: '策展中…', running: '运行中',
  retrieval: 'Retrieval · 本地混合', paused: '已暂停', ready: '就绪', ftsOnly: '仅 FTS',
  refresh: '刷新', buildIndex: '构建索引', hitRate14: '短路命中率（14 天）',
  smarter: '众神正变得更聪明', learning: '大脑正在学习', cold: '大脑仍在冷启动',
  today: '今天', healthTitle: '短路健康（实时遥测）',
  shortCircuits: '短路', hitRateLabel: '命中率', tokensSaved: '节省 token',
  avgConfidence: '平均置信度', classifierAgreement: '分类器一致率',
  topInstincts: '顶级本能（触发次数）', perGodBreakdown: '按神（{n} 位）',
  perGod: '按神智能', expand: '展开', gods: '神',
  lastPass: '上次运行 {n}m 前', noPass: '无运行记录', next: '下次 {time}',
  noGlobal: '尚无全局捷径通过跨项目证明。项目记忆保持范围限制——这是防止泛化幻觉的防线。',
  lastDeterministic: '上次确定性运行：归档 {archived} · 项目范围 {scoped} · 提升 {promoted} · 候选 {candidates}',
  passComplete: '确定性运行完成', modelStarted: '卡利马科斯模型运行已开始',
};

const ar: IntelText = {
  title: 'لوحة ذكاء الآلهة', loading: 'جارٍ تحميل إحصاءات الدماغ',
  failed: 'تعذّر تحميل إحصاءات الدماغ: {error}',
  vaultHint: '(هل الخزنة مهيأة؟ شغّل `python3 scripts/seed-vault.py` ثم أرسل مهمة.)',
  liveCampaign: 'حملة مباشرة', starting: 'الحملة تبدأ — لا hop قيد التنفيذ بعد.',
  hitRate: 'معدل الاختصار', totalDispatches: 'إجمالي الإرسالات',
  orphans: 'أيتام', contradictions: 'تناقضات', pendingEvolutions: 'تطورات معلّقة',
  totalInstincts: 'إجمالي الغرائز', callimachus: 'كاليماخوس · صيانة VaultBrain',
  curatingNow: 'ينسّق الآن', watching: 'يراقب', curateNow: 'نسّق الآن', curating: 'ينسّق…', running: 'قيد التشغيل',
  retrieval: 'Retrieval · هجين محلي', paused: 'متوقف مؤقتًا', ready: 'جاهز', ftsOnly: 'FTS فقط',
  refresh: 'تحديث', buildIndex: 'بناء الفهرس', hitRate14: 'معدل الاختصار (14 يومًا)',
  smarter: 'الآلهة تزداد ذكاءً', learning: 'الدماغ يتعلم', cold: 'الدماغ ما زال يبدأ',
  today: 'اليوم', healthTitle: 'صحة الاختصار (قياس مباشر)',
  shortCircuits: 'اختصارات', hitRateLabel: 'معدل الإصابة', tokensSaved: 'رموز موفّرة',
  avgConfidence: 'متوسط الثقة', classifierAgreement: 'توافق المصنّف',
  topInstincts: 'أعلى الغرائز (بعدد الإطلاق)', perGodBreakdown: 'حسب الإله ({n} آلهة)',
  perGod: 'ذكاء كل إله', expand: 'توسيع', gods: 'آلهة',
  lastPass: 'آخر تمرير قبل {n}د', noPass: 'لا تمرير مسجّل', next: 'التالي {time}',
  noGlobal: 'لم يجتز أي اختصار عالمي إثبات cross-project بعد. تبقى ذاكرة المشروع محدودة النطاق — وهذا هو الحاجز ضد الهلوسة المعمّمة.',
  lastDeterministic: 'آخر تمرير حتمي: مؤرشف {archived} · خاص بالمشروع {scoped} · مرقّى {promoted} · مرشحون {candidates}',
  passComplete: 'اكتمل التمرير الحتمي', modelStarted: 'بدأ تمرير نموذج كاليماخوس',
};

const ko: IntelText = {
  title: '신 인텔리전스 대시보드', loading: '브레인 통계 불러오는 중',
  failed: '브레인 통계를 불러오지 못했습니다: {error}',
  vaultHint: '(금고가 초기화되었나요? `python3 scripts/seed-vault.py`를 실행한 뒤 작업을 보내세요.)',
  liveCampaign: '진행 중인 캠페인', starting: '캠페인 시작 중 — 아직 진행 중인 홉이 없습니다.',
  hitRate: '단축 회로 적중률', totalDispatches: '총 디스패치',
  orphans: '고아', contradictions: '모순', pendingEvolutions: '대기 중인 진화',
  totalInstincts: '총 인스팅트', callimachus: 'Callimachus · VaultBrain 유지보수',
  curatingNow: '지금 큐레이션 중', watching: '관찰 중', curateNow: '지금 큐레이션', curating: '큐레이션 중…', running: '실행 중',
  retrieval: '검색 · 로컬 하이브리드', paused: '일시 중지', ready: '준비됨', ftsOnly: 'FTS만',
  refresh: '새로고침', buildIndex: '인덱스 구축', hitRate14: '단축 회로 적중률 (14일)',
  smarter: '신들이 더 똑똑해지고 있습니다', learning: '브레인이 학습 중입니다', cold: '브레인이 아직 콜드 스타트 중입니다',
  today: '오늘', healthTitle: '단축 회로 상태 (실시간 텔레메트리)',
  shortCircuits: '단축 회로', hitRateLabel: '적중률', tokensSaved: '절약한 토큰',
  avgConfidence: '평균 신뢰도', classifierAgreement: '분류기 일치율',
  topInstincts: '상위 인스팅트 (발동 횟수순)', perGodBreakdown: '신별 분석 ({n}명)',
  perGod: '신별 인텔리전스', expand: '펼치기', gods: '신',
  lastPass: '마지막 패스 {n}분 전', noPass: '기록된 패스 없음', next: '다음 {time}',
  noGlobal: '아직 교차 프로젝트 검증을 통과한 전역 단축 회로가 없습니다. 프로젝트 기억은 범위가 유지됩니다 — 일반화된 환각을 막는 가드입니다.',
  lastDeterministic: '마지막 결정론적 패스: 보관 {archived} · 프로젝트 범위 {scoped} · 승격 {promoted} · 후보 {candidates}',
  passComplete: '결정론적 패스 완료', modelStarted: 'Callimachus 모델 패스 시작됨',
};

const DICT: Record<string, IntelText> = { en, 'pt-BR': pt, es, fr, de, ja, zh, ar, ko };

export function intelText(lang: string): IntelText {
  return DICT[lang] ?? en;
}
