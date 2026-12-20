/**
 * i18n-limits.ts — v0.1.59: live limits window (favorites + free lanes) in 8 languages.
 * License: AGPL-3.0-or-later.
 */
export const LIMITS_DICTS: Record<string, Record<string, string>> = {
  en: {
    'limits.title': 'Subscriptions · live limits', 'limits.favorites': 'Favorites', 'limits.free': 'Free lanes',
    'limits.connected': '{connected}/{total} connected', 'limits.worst': 'lowest {pct}',
    'limits.refresh': 'Refresh subscription limits', 'limits.error': 'limits unavailable',
    'limits.status.live': 'live', 'limits.status.connected': 'connected', 'limits.status.not-connected': 'not connected', 'limits.status.not-subscribed': 'no subscription',
    'limits.status.auth-expired': 'reconnect', 'limits.status.rate-limited': 'limit reached', 'limits.status.error': 'error', 'limits.status.unavailable': 'unavailable',
    'limits.used': '{pct} used', 'limits.freeLeft': '{pct} free', 'limits.reset': 'reset', 'limits.estimated': 'estimated', 'limits.unknown': 'unknown',
    'limits.week': 'Week', 'limits.month': 'Month',
    'limits.connectHint': 'Connect providers inside OpenCode (olympus opencode → /connect).',
  },
  'pt-BR': {
    'limits.title': 'Assinaturas · limites ao vivo', 'limits.favorites': 'Favoritos', 'limits.free': 'Lanes grátis',
    'limits.connected': '{connected}/{total} conectadas', 'limits.worst': 'menor saldo {pct}',
    'limits.refresh': 'Atualizar limites das assinaturas', 'limits.error': 'limites indisponíveis',
    'limits.status.live': 'ao vivo', 'limits.status.connected': 'conectado', 'limits.status.not-connected': 'não conectado', 'limits.status.not-subscribed': 'sem assinatura',
    'limits.status.auth-expired': 'reconecte', 'limits.status.rate-limited': 'limite atingido', 'limits.status.error': 'erro', 'limits.status.unavailable': 'indisponível',
    'limits.used': '{pct} usado', 'limits.freeLeft': '{pct} livre', 'limits.reset': 'reset', 'limits.estimated': 'estimado', 'limits.unknown': 'desconhecido',
    'limits.week': 'Semana', 'limits.month': 'Mês',
    'limits.connectHint': 'Conecte provedores no OpenCode (olympus opencode → /connect).',
  },
  es: {
    'limits.title': 'Suscripciones · límites en vivo', 'limits.favorites': 'Favoritos', 'limits.free': 'Carriles gratis',
    'limits.connected': '{connected}/{total} conectadas', 'limits.worst': 'menor saldo {pct}',
    'limits.refresh': 'Actualizar límites de suscripciones', 'limits.error': 'límites no disponibles',
    'limits.status.live': 'en vivo', 'limits.status.connected': 'conectado', 'limits.status.not-connected': 'no conectado', 'limits.status.not-subscribed': 'sin suscripción',
    'limits.status.auth-expired': 'reconecta', 'limits.status.rate-limited': 'límite alcanzado', 'limits.status.error': 'error', 'limits.status.unavailable': 'no disponible',
    'limits.used': '{pct} usado', 'limits.freeLeft': '{pct} libre', 'limits.reset': 'reinicio', 'limits.estimated': 'estimado', 'limits.unknown': 'desconocido',
    'limits.week': 'Semana', 'limits.month': 'Mes',
    'limits.connectHint': 'Conecta proveedores dentro de OpenCode (olympus opencode → /connect).',
  },
  fr: {
    'limits.title': 'Abonnements · limites en direct', 'limits.favorites': 'Favoris', 'limits.free': 'Voies gratuites',
    'limits.connected': '{connected}/{total} connectés', 'limits.worst': 'plus bas {pct}',
    'limits.refresh': 'Actualiser les limites des abonnements', 'limits.error': 'limites indisponibles',
    'limits.status.live': 'en direct', 'limits.status.connected': 'connecté', 'limits.status.not-connected': 'non connecté', 'limits.status.not-subscribed': 'sans abonnement',
    'limits.status.auth-expired': 'reconnecter', 'limits.status.rate-limited': 'limite atteinte', 'limits.status.error': 'erreur', 'limits.status.unavailable': 'indisponible',
    'limits.used': '{pct} utilisé', 'limits.freeLeft': '{pct} libre', 'limits.reset': 'réinitialisation', 'limits.estimated': 'estimé', 'limits.unknown': 'inconnu',
    'limits.week': 'Semaine', 'limits.month': 'Mois',
    'limits.connectHint': 'Connectez les fournisseurs dans OpenCode (olympus opencode → /connect).',
  },
  de: {
    'limits.title': 'Abos · Live-Limits', 'limits.favorites': 'Favoriten', 'limits.free': 'Kostenlose Spuren',
    'limits.connected': '{connected}/{total} verbunden', 'limits.worst': 'niedrigster Stand {pct}',
    'limits.refresh': 'Abo-Limits aktualisieren', 'limits.error': 'Limits nicht verfügbar',
    'limits.status.live': 'live', 'limits.status.connected': 'verbunden', 'limits.status.not-connected': 'nicht verbunden', 'limits.status.not-subscribed': 'kein Abo',
    'limits.status.auth-expired': 'neu verbinden', 'limits.status.rate-limited': 'Limit erreicht', 'limits.status.error': 'Fehler', 'limits.status.unavailable': 'nicht verfügbar',
    'limits.used': '{pct} genutzt', 'limits.freeLeft': '{pct} frei', 'limits.reset': 'Reset', 'limits.estimated': 'geschätzt', 'limits.unknown': 'unbekannt',
    'limits.week': 'Woche', 'limits.month': 'Monat',
    'limits.connectHint': 'Verbinde Anbieter in OpenCode (olympus opencode → /connect).',
  },
  ja: {
    'limits.title': 'サブスク · ライブ上限', 'limits.favorites': 'お気に入り', 'limits.free': '無料レーン',
    'limits.connected': '{connected}/{total} 接続済み', 'limits.worst': '最小残量 {pct}',
    'limits.refresh': 'サブスク上限を更新', 'limits.error': '上限を取得できません',
    'limits.status.live': 'ライブ', 'limits.status.connected': '接続済み', 'limits.status.not-connected': '未接続', 'limits.status.not-subscribed': 'サブスクなし',
    'limits.status.auth-expired': '再接続', 'limits.status.rate-limited': '上限到達', 'limits.status.error': 'エラー', 'limits.status.unavailable': '利用不可',
    'limits.used': '{pct} 使用', 'limits.freeLeft': '{pct} 残り', 'limits.reset': 'リセット', 'limits.estimated': '推定', 'limits.unknown': '不明',
    'limits.week': '週', 'limits.month': '月',
    'limits.connectHint': 'OpenCode でプロバイダーを接続します（olympus opencode → /connect）。',
  },
  zh: {
    'limits.title': '订阅 · 实时限额', 'limits.favorites': '收藏', 'limits.free': '免费通道',
    'limits.connected': '{connected}/{total} 已连接', 'limits.worst': '最低剩余 {pct}',
    'limits.refresh': '刷新订阅限额', 'limits.error': '限额不可用',
    'limits.status.live': '实时', 'limits.status.connected': '已连接', 'limits.status.not-connected': '未连接', 'limits.status.not-subscribed': '无订阅',
    'limits.status.auth-expired': '重新连接', 'limits.status.rate-limited': '已达限额', 'limits.status.error': '错误', 'limits.status.unavailable': '不可用',
    'limits.used': '已用 {pct}', 'limits.freeLeft': '剩余 {pct}', 'limits.reset': '重置', 'limits.estimated': '估计', 'limits.unknown': '未知',
    'limits.week': '周', 'limits.month': '月',
    'limits.connectHint': '在 OpenCode 中连接提供方（olympus opencode → /connect）。',
  },
  ar: {
    'limits.title': 'الاشتراكات · الحدود الحية', 'limits.favorites': 'المفضلة', 'limits.free': 'المسارات المجانية',
    'limits.connected': '{connected}/{total} متصل', 'limits.worst': 'أقل رصيد {pct}',
    'limits.refresh': 'تحديث حدود الاشتراكات', 'limits.error': 'الحدود غير متاحة',
    'limits.status.live': 'مباشر', 'limits.status.connected': 'متصل', 'limits.status.not-connected': 'غير متصل', 'limits.status.not-subscribed': 'بلا اشتراك',
    'limits.status.auth-expired': 'أعد الاتصال', 'limits.status.rate-limited': 'بلغ الحد', 'limits.status.error': 'خطأ', 'limits.status.unavailable': 'غير متاح',
    'limits.used': '{pct} مستخدم', 'limits.freeLeft': '{pct} متبقٍ', 'limits.reset': 'إعادة تعيين', 'limits.estimated': 'تقديري', 'limits.unknown': 'غير معروف',
    'limits.week': 'أسبوع', 'limits.month': 'شهر',
    'limits.connectHint': 'اربط المزوّدين داخل OpenCode (olympus opencode → /connect).',
  },
} as const;

// v0.1.61 — Korean (9th language): real overrides over the English fallback.
import { koDictFor } from './i18n-ko';
LIMITS_DICTS.ko = koDictFor(LIMITS_DICTS.en);
