/**
 * i18n-global-v0211.ts — v0.2.11: localized strings for the Apollo Global
 * console/Parthenon controls. Kept in an i18n module so UI components carry
 * no hardcoded Portuguese text.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
export type GlobalLang = 'en' | 'pt-BR' | 'es' | 'fr' | 'de' | 'ja' | 'zh' | 'ar' | 'ko';

export interface GlobalV0211Strings {
  noSpeech: string;
  micUnavailable: string;
  micDenied: string;
  stopRecording: string;
  speakGlobal: string;
  stopTip: string;
  voiceTip: string;
  atlasBurnModels: string;
  atlasStrategyModels: string;
  atlasResumeSlug: string;
  resumeStarted: string;
  resumeDescription: string;
  decisionDismissed: string;
  atlasActionFailed: string;
  youLabel: string;
  historyLabel: string;
}

export const GLOBAL_V0211: Record<GlobalLang, GlobalV0211Strings> = {
  en: {
    noSpeech: 'No speech recognized',
    micUnavailable: 'Microphone unavailable',
    micDenied: 'Microphone permission denied',
    stopRecording: 'Stop recording',
    speakGlobal: 'Speak to Apollo Global',
    stopTip: 'stop',
    voiceTip: 'voice',
    atlasBurnModels: 'models from BURN',
    atlasStrategyModels: 'models from strategy',
    atlasResumeSlug: 'Atlas will resume {slug}',
    resumeStarted: 'Resume started',
    resumeDescription: 'Auto-resume is on; the warden recovers the next park.',
    decisionDismissed: 'Decision dismissed',
    atlasActionFailed: 'Atlas action failed',
    youLabel: 'you',
    historyLabel: 'History',
  },
  'pt-BR': {
    noSpeech: 'Não entendi o áudio',
    micUnavailable: 'Microfone indisponível',
    micDenied: 'Permissão de microfone negada',
    stopRecording: 'Parar gravação',
    speakGlobal: 'Falar com Apollo Global',
    stopTip: 'parar',
    voiceTip: 'voz',
    atlasBurnModels: 'modelos do BURN',
    atlasStrategyModels: 'modelos da estratégia',
    atlasResumeSlug: 'Atlas vai retomar {slug}',
    resumeStarted: 'Retomada iniciada',
    resumeDescription: 'Retomada automática ligada; o warden recupera o próximo park.',
    decisionDismissed: 'Decisão dispensada',
    atlasActionFailed: 'Ação do Atlas falhou',
    youLabel: 'você',
    historyLabel: 'Histórico',
  },
  es: {
    noSpeech: 'No se reconoció voz',
    micUnavailable: 'Micrófono no disponible',
    micDenied: 'Permiso de micrófono denegado',
    stopRecording: 'Detener grabación',
    speakGlobal: 'Hablar con Apollo Global',
    stopTip: 'detener',
    voiceTip: 'voz',
    atlasBurnModels: 'modelos de BURN',
    atlasStrategyModels: 'modelos de la estrategia',
    atlasResumeSlug: 'Atlas reanudará {slug}',
    resumeStarted: 'Reanudación iniciada',
    resumeDescription: 'La reanudación automática está activa; el warden recupera el próximo park.',
    decisionDismissed: 'Decisión descartada',
    atlasActionFailed: 'Falló la acción de Atlas',
    youLabel: 'tú',
    historyLabel: 'Historial',
  },
  fr: {
    noSpeech: 'Aucune parole reconnue',
    micUnavailable: 'Microphone indisponible',
    micDenied: 'Autorisation du microphone refusée',
    stopRecording: 'Arrêter l’enregistrement',
    speakGlobal: 'Parler à Apollo Global',
    stopTip: 'arrêter',
    voiceTip: 'voix',
    atlasBurnModels: 'modèles de BURN',
    atlasStrategyModels: 'modèles de la stratégie',
    atlasResumeSlug: 'Atlas va reprendre {slug}',
    resumeStarted: 'Reprise lancée',
    resumeDescription: 'La reprise automatique est active ; le warden récupère le prochain park.',
    decisionDismissed: 'Décision écartée',
    atlasActionFailed: 'Échec de l’action Atlas',
    youLabel: 'vous',
    historyLabel: 'Historique',
  },
  de: {
    noSpeech: 'Keine Sprache erkannt',
    micUnavailable: 'Mikrofon nicht verfügbar',
    micDenied: 'Mikrofonberechtigung verweigert',
    stopRecording: 'Aufnahme stoppen',
    speakGlobal: 'Mit Apollo Global sprechen',
    stopTip: 'stoppen',
    voiceTip: 'stimme',
    atlasBurnModels: 'Modelle aus BURN',
    atlasStrategyModels: 'Modelle aus der Strategie',
    atlasResumeSlug: 'Atlas setzt {slug} fort',
    resumeStarted: 'Fortsetzung gestartet',
    resumeDescription: 'Die automatische Fortsetzung ist aktiv; der Warden übernimmt den nächsten Park.',
    decisionDismissed: 'Entscheidung verworfen',
    atlasActionFailed: 'Atlas-Aktion fehlgeschlagen',
    youLabel: 'du',
    historyLabel: 'Verlauf',
  },
  ja: {
    noSpeech: '音声を認識できませんでした',
    micUnavailable: 'マイクを利用できません',
    micDenied: 'マイクの許可が拒否されました',
    stopRecording: '録音を停止',
    speakGlobal: 'Apollo Global に話す',
    stopTip: '停止',
    voiceTip: '音声',
    atlasBurnModels: 'BURN のモデル',
    atlasStrategyModels: '戦略のモデル',
    atlasResumeSlug: 'Atlas が {slug} を再開します',
    resumeStarted: '再開を開始しました',
    resumeDescription: '自動再開が有効です。warden が次の park を回復します。',
    decisionDismissed: '決定を破棄しました',
    atlasActionFailed: 'Atlas の操作に失敗しました',
    youLabel: 'あなた',
    historyLabel: '履歴',
  },
  zh: {
    noSpeech: '未识别到语音',
    micUnavailable: '麦克风不可用',
    micDenied: '麦克风权限被拒绝',
    stopRecording: '停止录音',
    speakGlobal: '对 Apollo Global 说话',
    stopTip: '停止',
    voiceTip: '语音',
    atlasBurnModels: 'BURN 模型',
    atlasStrategyModels: '策略模型',
    atlasResumeSlug: 'Atlas 将恢复 {slug}',
    resumeStarted: '已开始恢复',
    resumeDescription: '自动恢复已开启；warden 会恢复下一个 park。',
    decisionDismissed: '已忽略决定',
    atlasActionFailed: 'Atlas 操作失败',
    youLabel: '你',
    historyLabel: '历史',
  },
  ar: {
    noSpeech: 'لم يتم التعرف على الكلام',
    micUnavailable: 'الميكروفون غير متاح',
    micDenied: 'تم رفض إذن الميكروفون',
    stopRecording: 'إيقاف التسجيل',
    speakGlobal: 'تحدث إلى Apollo Global',
    stopTip: 'إيقاف',
    voiceTip: 'صوت',
    atlasBurnModels: 'نماذج BURN',
    atlasStrategyModels: 'نماذج الاستراتيجية',
    atlasResumeSlug: 'سيستأنف Atlas المشروع {slug}',
    resumeStarted: 'بدأ الاستئناف',
    resumeDescription: 'الاستئناف التلقائي مفعّل؛ يستعيد warden الحجز التالي.',
    decisionDismissed: 'تم تجاهل القرار',
    atlasActionFailed: 'فشل إجراء Atlas',
    youLabel: 'أنت',
    historyLabel: 'السجل',
  },
  ko: {
    noSpeech: '음성을 인식하지 못했습니다',
    micUnavailable: '마이크를 사용할 수 없습니다',
    micDenied: '마이크 권한이 거부되었습니다',
    stopRecording: '녹음 중지',
    speakGlobal: 'Apollo Global에게 말하기',
    stopTip: '중지',
    voiceTip: '음성',
    atlasBurnModels: 'BURN 모델',
    atlasStrategyModels: '전략 모델',
    atlasResumeSlug: 'Atlas가 {slug}을(를) 재개합니다',
    resumeStarted: '재개 시작됨',
    resumeDescription: '자동 재개가 켜져 있습니다. warden이 다음 park를 복구합니다.',
    decisionDismissed: '결정이 무시되었습니다',
    atlasActionFailed: 'Atlas 작업 실패',
    youLabel: '나',
    historyLabel: '기록',
  },
};

export function globalV0211Strings(language: string | null | undefined): GlobalV0211Strings {
  return GLOBAL_V0211[(language || 'en') as GlobalLang] ?? GLOBAL_V0211.en;
}

export interface GlobalV0211ExtraStrings {
  pausedTitle: string;
  diskKeepsCampaign: string;
  pauseFailed: string;
  resumeFailed: string;
  projectSummary: string;
  atlasWatching: string;
  lastAction: string;
  needsDecision: string;
  notNow: string;
  orchestrating: string;
  idle: string;
  focusTarget: string;
  oneIntentMany: string;
  attention: string;
  allClear: string;
  runningSummary: string;
  collapseParthenon: string;
  expandParthenon: string;
  astraAvailablePermitted: string;
  astraAvailablePermissionRequired: string;
  astraOAuthUnmeasured: string;
  astraExhausted: string;
  astraUnavailable: string;
  monthLabel: string;
  neuronsLabel: string;
  phasePolicy: string;
  astraPermissionNeeded: string;
  untilLabel: string;
  astraNeverUsed: string;
  interactivePlanTask: string;
  requestAstraPermission: string;
  permissionsLabel: string;
  contextTitle: string;
  contextOnOff: string;
  contextIntro: string;
  contextIndicator: string;
  contextIndicatorDesc: string;
  contextAutoHandoff: string;
  contextAutoHandoffDesc: string;
  contextLimits: string;
  contextLimitsDesc: string;
  contextFootnote: string;
  connectionLabel: string;
  freeLabel: string;
  freeOn: string;
  freeOff: string;
  freeEligible: string;
  freeWaiting: string;
  freeEnabledToast: string;
  freeDisabledToast: string;
  freeToggleFailed: string;
  smartRouteLabel: string;
}

const EXTRA_EN: GlobalV0211ExtraStrings = {
  pausedTitle: '{slug} paused',
  diskKeepsCampaign: 'The disk keeps the campaign.',
  pauseFailed: 'Could not pause {slug}',
  resumeFailed: 'Could not resume {slug}',
  projectSummary: '{projects} project(s) · {opted} with auto-resume · {last}',
  atlasWatching: 'Atlas watching every project',
  lastAction: 'last action: {action} on {slug}',
  needsDecision: 'Needs a decision',
  notNow: 'not now',
  orchestrating: 'orchestrating',
  idle: 'idle',
  focusTarget: 'focus: {slug} · {count} target(s)',
  oneIntentMany: 'one intent, many projects',
  attention: 'attention',
  allClear: 'all clear',
  runningSummary: '{running} running · {parked} parked · {opted} opt-in',
  collapseParthenon: 'Collapse global Parthenon',
  expandParthenon: 'Expand global Parthenon',
  astraAvailablePermitted: 'Astra available · permitted',
  astraAvailablePermissionRequired: 'Astra available · permission required',
  astraOAuthUnmeasured: 'Astra OAuth connected · quota unmeasured',
  astraExhausted: 'Astra exhausted',
  astraUnavailable: 'Astra unavailable',
  monthLabel: 'month',
  neuronsLabel: 'neurons',
  phasePolicy: 'plan/architecture/review → Astra (permitted) → Sol 6.2 · Cloudflare blocked without a verified zero-overage limit',
  astraPermissionNeeded: 'Astra permission needed',
  untilLabel: 'until',
  astraNeverUsed: 'Astra is never used without explicit, estimated permission.',
  interactivePlanTask: 'Interactive planning/review',
  requestAstraPermission: 'Request Astra permission',
  permissionsLabel: 'permissions',
  contextTitle: 'Context windows & limits',
  contextOnOff: 'on / off',
  contextIntro: 'Control the context-window indicator, automatic handoff and the limits panels in Cost. Spend and quota guards always stay active.',
  contextIndicator: 'Context window indicator',
  contextIndicatorDesc: 'shows ctx %, speed and the handoff button in terminals',
  contextAutoHandoff: 'Auto-handoff at 95%',
  contextAutoHandoffDesc: 'offers a clean continuation when the window is nearly full',
  contextLimits: 'Limits & quota panels',
  contextLimitsDesc: 'show or hide the limit cards on the Cost surface',
  contextFootnote: 'Hiding panels never disables spend caps, the neuron budget or PAYG blocks.',
  connectionLabel: 'Connection',
  freeLabel: 'Free',
  freeOn: 'on',
  freeOff: 'off',
  freeEligible: 'eligible',
  freeWaiting: 'waiting',
  freeEnabledToast: 'Free routing enabled (opt-in)',
  freeDisabledToast: 'Free routing disabled',
  freeToggleFailed: 'Could not update Free routing',
  smartRouteLabel: 'Smart route',
};

const EXTRA_PT: GlobalV0211ExtraStrings = {
  pausedTitle: '{slug} pausado',
  diskKeepsCampaign: 'O disco mantém a campanha.',
  pauseFailed: 'Não foi possível pausar {slug}',
  resumeFailed: 'Não foi possível retomar {slug}',
  projectSummary: '{projects} projeto(s) · {opted} com retomada automática · {last}',
  atlasWatching: 'Atlas observando todos os projetos',
  lastAction: 'última ação: {action} em {slug}',
  needsDecision: 'Decisão necessária',
  notNow: 'agora não',
  orchestrating: 'orquestrando',
  idle: 'ocioso',
  focusTarget: 'foco: {slug} · {count} destino(s)',
  oneIntentMany: 'um intento, vários projetos',
  attention: 'atenção',
  allClear: 'tudo certo',
  runningSummary: '{running} rodando · {parked} parados · {opted} opt-in',
  collapseParthenon: 'Recolher Parthenon global',
  expandParthenon: 'Expandir Parthenon global',
  astraAvailablePermitted: 'Astra disponível · autorizado',
  astraAvailablePermissionRequired: 'Astra disponível · requer permissão',
  astraOAuthUnmeasured: 'Astra OAuth conectado · cota não medida',
  astraExhausted: 'Astra esgotado',
  astraUnavailable: 'Astra indisponível',
  monthLabel: 'mês',
  neuronsLabel: 'neurônios',
  phasePolicy: 'plan/arquitetura/revisão → Astra (autorizado) → Sol 6.2 · Cloudflare bloqueado sem limite zero-overage',
  astraPermissionNeeded: 'Permissão Astra necessária',
  untilLabel: 'até',
  astraNeverUsed: 'Astra nunca é usado sem permissão explícita com estimativa.',
  interactivePlanTask: 'Planejamento/revisão interativo',
  requestAstraPermission: 'Pedir permissão Astra',
  permissionsLabel: 'permissões',
  contextTitle: 'Janelas de contexto e limites',
  contextOnOff: 'ligar / desligar',
  contextIntro: 'Controle o indicador de contexto, o handoff automático e os painéis de limites no custo. Os guardas de gasto e cota continuam ativos sempre.',
  contextIndicator: 'Indicador de janela de contexto',
  contextIndicatorDesc: 'mostra ctx %, velocidade e botão de handoff no terminal',
  contextAutoHandoff: 'Handoff automático em 95%',
  contextAutoHandoffDesc: 'oferece continuar em contexto limpo quando a janela enche',
  contextLimits: 'Painéis de limites e cotas',
  contextLimitsDesc: 'mostra ou oculta os cartões de limites na tela de custo',
  contextFootnote: 'Ocultar painéis não desliga caps de gasto, orçamento de neurônios nem bloqueios de PAYG.',
  connectionLabel: 'Conexão',
  freeLabel: 'Free',
  freeOn: 'ligado',
  freeOff: 'desligado',
  freeEligible: 'elegíveis',
  freeWaiting: 'aguardando',
  freeEnabledToast: 'Roteamento Free ativado (opt-in)',
  freeDisabledToast: 'Roteamento Free desligado',
  freeToggleFailed: 'Não foi possível atualizar o Free',
  smartRouteLabel: 'Rota inteligente',
};

export function globalV0211Extra(language: string | null | undefined): GlobalV0211ExtraStrings {
  return language === 'pt-BR' ? EXTRA_PT : EXTRA_EN;
}

export function formatGlobal(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => String(vars[key] ?? ''));
}
