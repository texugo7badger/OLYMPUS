/**
 * i18n-activity.ts — v0.1.24: the Recent Activity surface in eight languages.
 * Self-contained; `activityText(lang)` falls back to English.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
export interface ActivityText {
  title: string;
  last24: string;
  episodes: string;
  highImpact: string;
  tasks: string;
  eta: string;
  done: string;
  all: string;
  loading: string;
  empty: string;
  emptyHint: string;
  showing: string;
  loadOlder: string;
  endFeed: string;
  loadingMore: string;
  openTask: string;
  vault: string;
  impactHigh: string;
  impactMedium: string;
  impactLow: string;
  justNow: string;
  mAgo: string;
  hAgo: string;
  dAgo: string;
  statusRunning: string;
  statusParked: string;
  statusLegacy: string;
  statusDone: string;
  expand: string;
  hop: string;
  hops: string;
  parked: string;
}

const en: ActivityText = {
  title: 'Recent Activity', last24: 'last 24h · refresh 15s',
  episodes: 'episodes', highImpact: 'high impact', tasks: 'tasks', eta: 'eta', done: 'done',
  all: 'all', loading: 'loading episodes', empty: 'No activity yet.',
  emptyHint: 'Dispatch a task to Apollo to see real-time events.',
  showing: 'showing {shown} of {total}', loadOlder: 'Load older', endFeed: 'end of feed',
  loadingMore: 'loading…', openTask: 'Open the {hop} task sheet — thinking, files, tokens',
  vault: 'vault', impactHigh: 'high', impactMedium: 'medium', impactLow: 'low',
  justNow: 'just now', mAgo: '{n}m ago', hAgo: '{n}h ago', dAgo: '{n}d ago',
  statusRunning: 'running', statusParked: 'parked', statusLegacy: 'legacy', statusDone: 'done',
  expand: 'expand', hop: 'hop', hops: '{n} hops', parked: '{n} parked',
};

const pt: ActivityText = {
  title: 'Atividade Recente', last24: 'últimas 24h · atualiza 15s',
  episodes: 'episódios', highImpact: 'alto impacto', tasks: 'tarefas', eta: 'eta', done: 'concluído',
  all: 'todos', loading: 'a carregar episódios', empty: 'Ainda sem atividade.',
  emptyHint: 'Envia uma tarefa ao Apolo para ver eventos em tempo real.',
  showing: 'a mostrar {shown} de {total}', loadOlder: 'Carregar mais antigos', endFeed: 'fim do feed',
  loadingMore: 'a carregar…', openTask: 'Abrir a ficha da tarefa {hop} — pensamento, ficheiros, tokens',
  vault: 'vault', impactHigh: 'alto', impactMedium: 'médio', impactLow: 'baixo',
  justNow: 'agora mesmo', mAgo: 'há {n}m', hAgo: 'há {n}h', dAgo: 'há {n}d',
  statusRunning: 'em execução', statusParked: 'parado', statusLegacy: 'legado', statusDone: 'concluído',
  expand: 'expandir', hop: 'hop', hops: '{n} hops', parked: '{n} parados',
};

const es: ActivityText = {
  title: 'Actividad Reciente', last24: 'últimas 24h · actualiza 15s',
  episodes: 'episodios', highImpact: 'alto impacto', tasks: 'tareas', eta: 'eta', done: 'hecho',
  all: 'todos', loading: 'cargando episodios', empty: 'Aún no hay actividad.',
  emptyHint: 'Envía una tarea a Apolo para ver eventos en tiempo real.',
  showing: 'mostrando {shown} de {total}', loadOlder: 'Cargar anteriores', endFeed: 'fin del feed',
  loadingMore: 'cargando…', openTask: 'Abrir la ficha de {hop} — pensamiento, archivos, tokens',
  vault: 'vault', impactHigh: 'alto', impactMedium: 'medio', impactLow: 'bajo',
  justNow: 'ahora mismo', mAgo: 'hace {n}m', hAgo: 'hace {n}h', dAgo: 'hace {n}d',
  statusRunning: 'en marcha', statusParked: 'parado', statusLegacy: 'legado', statusDone: 'hecho',
  expand: 'expandir', hop: 'hop', hops: '{n} hops', parked: '{n} parados',
};

const fr: ActivityText = {
  title: 'Activité récente', last24: 'dernières 24h · actualisation 15s',
  episodes: 'épisodes', highImpact: 'fort impact', tasks: 'tâches', eta: 'eta', done: 'terminé',
  all: 'tout', loading: 'chargement des épisodes', empty: 'Aucune activité pour le moment.',
  emptyHint: 'Envoyez une tâche à Apollon pour voir les événements en direct.',
  showing: 'affichage de {shown} sur {total}', loadOlder: 'Charger plus anciens', endFeed: 'fin du flux',
  loadingMore: 'chargement…', openTask: 'Ouvrir la fiche {hop} — réflexion, fichiers, tokens',
  vault: 'vault', impactHigh: 'fort', impactMedium: 'moyen', impactLow: 'faible',
  justNow: 'à l’instant', mAgo: 'il y a {n}m', hAgo: 'il y a {n}h', dAgo: 'il y a {n}j',
  statusRunning: 'en cours', statusParked: 'en pause', statusLegacy: 'hérité', statusDone: 'terminé',
  expand: 'étendre', hop: 'hop', hops: '{n} hops', parked: '{n} en pause',
};

const de: ActivityText = {
  title: 'Letzte Aktivität', last24: 'letzte 24 Std. · Aktualisierung 15s',
  episodes: 'Episoden', highImpact: 'hohe Wirkung', tasks: 'Aufgaben', eta: 'ETA', done: 'fertig',
  all: 'alle', loading: 'Episoden werden geladen', empty: 'Noch keine Aktivität.',
  emptyHint: 'Sende eine Aufgabe an Apollo, um Live-Ereignisse zu sehen.',
  showing: '{shown} von {total} angezeigt', loadOlder: 'Ältere laden', endFeed: 'Ende des Feeds',
  loadingMore: 'lädt…', openTask: 'Aufgabenblatt {hop} öffnen — Denken, Dateien, Tokens',
  vault: 'Vault', impactHigh: 'hoch', impactMedium: 'mittel', impactLow: 'niedrig',
  justNow: 'gerade eben', mAgo: 'vor {n}m', hAgo: 'vor {n}h', dAgo: 'vor {n}T',
  statusRunning: 'läuft', statusParked: 'geparkt', statusLegacy: 'Altbestand', statusDone: 'fertig',
  expand: 'erweitern', hop: 'Hop', hops: '{n} Hops', parked: '{n} geparkt',
};

const ja: ActivityText = {
  title: '最近のアクティビティ', last24: '過去24時間 · 15秒ごとに更新',
  episodes: 'エピソード', highImpact: '高インパクト', tasks: 'タスク', eta: 'ETA', done: '完了',
  all: 'すべて', loading: 'エピソードを読み込み中', empty: 'まだアクティビティはありません。',
  emptyHint: 'アポロンにタスクを送ると、リアルタイムのイベントが表示されます。',
  showing: '{total} 中 {shown} を表示', loadOlder: '古いものを読み込む', endFeed: 'フィードの終わり',
  loadingMore: '読み込み中…', openTask: '{hop} のタスクシートを開く — 思考・ファイル・トークン',
  vault: 'vault', impactHigh: '高', impactMedium: '中', impactLow: '低',
  justNow: 'たった今', mAgo: '{n}分前', hAgo: '{n}時間前', dAgo: '{n}日前',
  statusRunning: '実行中', statusParked: '停止', statusLegacy: 'レガシー', statusDone: '完了',
  expand: '展開', hop: 'hop', hops: '{n} hops', parked: '{n} 停止',
};

const zh: ActivityText = {
  title: '最近活动', last24: '最近 24 小时 · 15 秒刷新',
  episodes: '片段', highImpact: '高影响', tasks: '任务', eta: '预计', done: '完成',
  all: '全部', loading: '正在加载片段', empty: '暂无活动。',
  emptyHint: '向 Apollo 派发任务即可查看实时事件。',
  showing: '显示 {shown} / {total}', loadOlder: '加载更早', endFeed: '动态结束',
  loadingMore: '加载中…', openTask: '打开 {hop} 任务表——思考、文件、token',
  vault: 'vault', impactHigh: '高', impactMedium: '中', impactLow: '低',
  justNow: '刚刚', mAgo: '{n} 分钟前', hAgo: '{n} 小时前', dAgo: '{n} 天前',
  statusRunning: '运行中', statusParked: '已暂停', statusLegacy: '历史', statusDone: '完成',
  expand: '展开', hop: 'hop', hops: '{n} hops', parked: '{n} 暂停',
};

const ar: ActivityText = {
  title: 'النشاط الأخير', last24: 'آخر 24 ساعة · تحديث كل 15ث',
  episodes: 'حلقات', highImpact: 'أثر عالٍ', tasks: 'مهام', eta: 'الوقت المتوقع', done: 'مكتمل',
  all: 'الكل', loading: 'جارٍ تحميل الحلقات', empty: 'لا نشاط بعد.',
  emptyHint: 'أرسل مهمة إلى أبولو لرؤية الأحداث المباشرة.',
  showing: 'عرض {shown} من {total}', loadOlder: 'تحميل الأقدم', endFeed: 'نهاية التدفق',
  loadingMore: 'جارٍ التحميل…', openTask: 'افتح بطاقة المهمة {hop} — التفكير والملفات والرموز',
  vault: 'الخزنة', impactHigh: 'عالٍ', impactMedium: 'متوسط', impactLow: 'منخفض',
  justNow: 'الآن', mAgo: 'قبل {n}د', hAgo: 'قبل {n}س', dAgo: 'قبل {n}ي',
  statusRunning: 'قيد التشغيل', statusParked: 'متوقف', statusLegacy: 'قديم', statusDone: 'مكتمل',
  expand: 'توسيع', hop: 'hop', hops: '{n} hops', parked: '{n} متوقف',
};

const DICT: Record<string, ActivityText> = { en, 'pt-BR': pt, es, fr, de, ja, zh, ar };

export function activityText(lang: string): ActivityText {
  return DICT[lang] ?? en;
}
