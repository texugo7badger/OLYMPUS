'use client';

/**
 * apollo-interview-card.tsx — v0.1.22: the pre-plan interview, in the chat.
 *
 * Strategy (Apollo recommends from the plan + quota), time budget, interactive
 * vs independent mode and a free-text addition. The forecast is a PRE-PLAN
 * estimate over a representative six-hop shape; it is labelled as such.
 *
 * License: AGPL-3.0-or-later (original OLYMPUS code).
 */
import { useEffect, useState } from 'react';
import { ArrowRight, Clock, Gauge, Loader2, Sparkles, X, Zap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { strategyEntries } from '@/lib/model-strategies';
import { strategyLabel } from '@/lib/active-strategy';
import { useLanguage } from '@/lib/i18n';

export interface InterviewChoice {
  strategy: string;
  /** The strategy already applied — do not re-apply when it matches. */
  activeStrategy?: string;
  timeBudget: string;
  mode: 'interactive' | 'independent';
  notes: string;
}

interface Forecast {
  tokens: number;
  usd: number;
  monthlyPct: number | null;
  assumptions: string;
  hops?: Array<{ id: string; god: string; model: string; usd: number }>;
}

interface Props {
  open: boolean;
  prompt: string;
  /** v0.1.26 — the interview and its strategy are scoped to this project. */
  projectSlug?: string | null;
  onStart: (choice: InterviewChoice) => void | Promise<void>;
  onSkip: () => void;
  onDontAskAgain: () => void;
}

const TIMES = ['8h', '5h', '3h', 'custom'] as const;
const STRATEGIES = strategyEntries().filter((s) => s.id.startsWith('go-'));

type InterviewText = {
  title: string;
  plan: (p: string) => string;
  monthlyNow: (n: number) => string;
  skip: string;
  strategy: string;
  recommends: (s: string) => string;
  timeBudget: string;
  customHours: string;
  mode: string;
  modeLabel: (m: string) => string;
  modeTip: (m: string) => string;
  modeSummary: (m: string) => string;
  notes: string;
  start: string;
  reading: string;
  tokens: (n: string) => string;
  list: (n: string) => string;
  monthlyCap: (n: number) => string;
  prePlan: string;
  forecastNote: string;
  sendWithout: string;
  dontAsk: string;
  current: string;
  assumptions: string;
  strategyTip: string;
};

const TEXT: Record<string, InterviewText> = {
  en: {
    title: 'Apollo interview',
    plan: (p) => p === 'go' ? 'GO map' : p === 'go-teams' ? 'GO Teams map' : 'GO Plus map',
    monthlyNow: (n) => `monthly now ${n}%`,
    skip: 'Skip interview',
    strategy: 'strategy',
    recommends: (s) => `Apollo recommends ${s}`,
    timeBudget: 'time budget',
    customHours: 'Custom time budget in hours',
    mode: 'mode',
    modeLabel: (m) => m === 'interactive' ? 'interactive' : 'independent',
    modeTip: (m) => m === 'interactive'
      ? 'Apollo summarises every completed hop, with the live preview/code link.'
      : 'Apollo decides alone; the chat reports only when the walk finishes.',
    modeSummary: (m) => m === 'interactive' ? 'hop summaries in chat' : 'one report at the end',
    notes: 'anything else Apollo should know? (optional)',
    start: 'Start',
    reading: 'reading the plan and the catalogue…',
    tokens: (n) => `~${n} tokens`,
    list: (n) => `$${n} list`,
    monthlyCap: (n) => `${n}% of the monthly cap`,
    prePlan: 'pre-plan estimate',
    forecastNote: 'forecast: list value, invoice unknown',
    sendWithout: 'send without interview',
    dontAsk: "don't ask again",
    current: 'current',
    assumptions: 'Representative six-hop shape at the recommended lanes; list prices, invoice unknown.',
    strategyTip: 'the four plan-aware GO tiers',
  },
  'pt-BR': {
    title: 'Entrevista do Apolo',
    plan: (p) => p === 'go' ? 'mapa GO' : p === 'go-teams' ? 'mapa GO Teams' : 'mapa GO Plus',
    monthlyNow: (n) => `mês atual ${n}%`,
    skip: 'Saltar entrevista',
    strategy: 'estratégia',
    recommends: (s) => `O Apolo recomenda ${s}`,
    timeBudget: 'orçamento de tempo',
    customHours: 'Orçamento de tempo personalizado em horas',
    mode: 'modo',
    modeLabel: (m) => m === 'interactive' ? 'interativo' : 'independente',
    modeTip: (m) => m === 'interactive'
      ? 'O Apolo resume cada hop concluído, com o preview/código ao vivo.'
      : 'O Apolo decide sozinho; o chat só reporta quando o walk termina.',
    modeSummary: (m) => m === 'interactive' ? 'resumos dos hops no chat' : 'um relatório no fim',
    notes: 'mais alguma coisa que o Apolo deva saber? (opcional)',
    start: 'Começar',
    reading: 'a ler o plano e o catálogo…',
    tokens: (n) => `~${n} tokens`,
    list: (n) => `$${n} list`,
    monthlyCap: (n) => `${n}% do teto mensal`,
    prePlan: 'estimativa pré-plano',
    forecastNote: 'previsão: list value, fatura desconhecida',
    sendWithout: 'enviar sem entrevista',
    dontAsk: 'não perguntar novamente',
    current: 'atual',
    assumptions: 'Forma representativa de seis hops nas lanes recomendadas; preços de lista, fatura desconhecida.',
    strategyTip: 'os quatro tiers GO plan-aware',
  },
  es: {
    title: 'Entrevista de Apolo',
    plan: (p) => p === 'go' ? 'mapa GO' : p === 'go-teams' ? 'mapa GO Teams' : 'mapa GO Plus',
    monthlyNow: (n) => `mes actual ${n}%`,
    skip: 'Saltar entrevista',
    strategy: 'estrategia',
    recommends: (s) => `Apolo recomienda ${s}`,
    timeBudget: 'presupuesto de tiempo',
    customHours: 'Presupuesto de tiempo personalizado en horas',
    mode: 'modo',
    modeLabel: (m) => m === 'interactive' ? 'interactivo' : 'independiente',
    modeTip: (m) => m === 'interactive'
      ? 'Apolo resume cada hop completado, con el preview/código en vivo.'
      : 'Apolo decide solo; el chat solo informa cuando termina el walk.',
    modeSummary: (m) => m === 'interactive' ? 'resúmenes de hops en el chat' : 'un informe al final',
    notes: '¿algo más que Apolo deba saber? (opcional)',
    start: 'Empezar',
    reading: 'leyendo el plan y el catálogo…',
    tokens: (n) => `~${n} tokens`,
    list: (n) => `$${n} list`,
    monthlyCap: (n) => `${n}% del límite mensual`,
    prePlan: 'estimación pre-plan',
    forecastNote: 'previsión: list value, factura desconocida',
    sendWithout: 'enviar sin entrevista',
    dontAsk: 'no preguntar de nuevo',
    current: 'actual',
    assumptions: 'Forma representativa de seis hops en las lanes recomendadas; precios de lista, factura desconocida.',
    strategyTip: 'los cuatro tiers GO plan-aware',
  },
  fr: {
    title: "Entretien d’Apollon",
    plan: (p) => p === 'go' ? 'carte GO' : p === 'go-teams' ? 'carte GO Teams' : 'carte GO Plus',
    monthlyNow: (n) => `mois en cours ${n} %`,
    skip: 'Passer l’entretien',
    strategy: 'stratégie',
    recommends: (s) => `Apollon recommande ${s}`,
    timeBudget: 'budget de temps',
    customHours: 'Budget de temps personnalisé en heures',
    mode: 'mode',
    modeLabel: (m) => m === 'interactive' ? 'interactif' : 'indépendant',
    modeTip: (m) => m === 'interactive'
      ? 'Apollon résume chaque hop terminé, avec l’aperçu/code en direct.'
      : 'Apollon décide seul ; le chat ne rapporte qu’à la fin du walk.',
    modeSummary: (m) => m === 'interactive' ? 'résumés des hops dans le chat' : 'un rapport à la fin',
    notes: 'autre chose qu’Apollon doit savoir ? (facultatif)',
    start: 'Démarrer',
    reading: 'lecture du plan et du catalogue…',
    tokens: (n) => `~${n} tokens`,
    list: (n) => `$${n} list`,
    monthlyCap: (n) => `${n} % du plafond mensuel`,
    prePlan: 'estimation pré-plan',
    forecastNote: 'prévision : list value, facture inconnue',
    sendWithout: 'envoyer sans entretien',
    dontAsk: 'ne plus demander',
    current: 'actuel',
    assumptions: 'Forme représentative de six hops sur les lanes recommandées ; prix de liste, facture inconnue.',
    strategyTip: 'les quatre tiers GO plan-aware',
  },
  de: {
    title: 'Apollo-Interview',
    plan: (p) => p === 'go' ? 'GO-Karte' : p === 'go-teams' ? 'GO-Teams-Karte' : 'GO-Plus-Karte',
    monthlyNow: (n) => `Monat aktuell ${n} %`,
    skip: 'Interview überspringen',
    strategy: 'Strategie',
    recommends: (s) => `Apollo empfiehlt ${s}`,
    timeBudget: 'Zeitbudget',
    customHours: 'Benutzerdefiniertes Zeitbudget in Stunden',
    mode: 'Modus',
    modeLabel: (m) => m === 'interactive' ? 'interaktiv' : 'unabhängig',
    modeTip: (m) => m === 'interactive'
      ? 'Apollo fasst jeden abgeschlossenen Hop zusammen, mit Live-Preview/Code.'
      : 'Apollo entscheidet allein; der Chat berichtet erst am Ende des Walks.',
    modeSummary: (m) => m === 'interactive' ? 'Hop-Zusammenfassungen im Chat' : 'ein Bericht am Ende',
    notes: 'Noch etwas, das Apollo wissen sollte? (optional)',
    start: 'Starten',
    reading: 'Plan und Katalog werden gelesen…',
    tokens: (n) => `~${n} Tokens`,
    list: (n) => `$${n} list`,
    monthlyCap: (n) => `${n} % des Monatslimits`,
    prePlan: 'Vorab-Schätzung',
    forecastNote: 'Prognose: list value, Rechnung unbekannt',
    sendWithout: 'ohne Interview senden',
    dontAsk: 'nicht mehr fragen',
    current: 'aktuell',
    assumptions: 'Repräsentative Sechs-Hop-Form auf den empfohlenen Lanes; Listenpreise, Rechnung unbekannt.',
    strategyTip: 'die vier plan-aware GO-Tiers',
  },
  ja: {
    title: 'アポロンのインタビュー',
    plan: (p) => p === 'go' ? 'GO マップ' : p === 'go-teams' ? 'GO Teams マップ' : 'GO Plus マップ',
    monthlyNow: (n) => `今月 ${n}%`,
    skip: 'インタビューをスキップ',
    strategy: '戦略',
    recommends: (s) => `アポロンの推奨: ${s}`,
    timeBudget: '時間予算',
    customHours: 'カスタム時間予算（時間）',
    mode: 'モード',
    modeLabel: (m) => m === 'interactive' ? 'インタラクティブ' : '独立',
    modeTip: (m) => m === 'interactive'
      ? 'アポロンが完了した各 hop を、ライブプレビュー/コード付きで要約します。'
      : 'アポロンが単独で決定し、チャットは walk 終了時のみ報告します。',
    modeSummary: (m) => m === 'interactive' ? 'チャットで hop 要約' : '最後に1回レポート',
    notes: 'アポロンに伝えることは？(任意)',
    start: '開始',
    reading: '計画とカタログを読んでいます…',
    tokens: (n) => `~${n} トークン`,
    list: (n) => `$${n} list`,
    monthlyCap: (n) => `月次上限の ${n}%`,
    prePlan: '事前見積り',
    forecastNote: '予測: list value、請求書は不明',
    sendWithout: 'インタビューなしで送信',
    dontAsk: '次回から聞かない',
    current: '現在',
    assumptions: '推奨レーンでの代表的な6-hop形状。リスト価格、請求書は不明。',
    strategyTip: '4つの plan-aware GO ティア',
  },
  zh: {
    title: 'Apollo 访谈',
    plan: (p) => p === 'go' ? 'GO 映射' : p === 'go-teams' ? 'GO Teams 映射' : 'GO Plus 映射',
    monthlyNow: (n) => `本月 ${n}%`,
    skip: '跳过访谈',
    strategy: '策略',
    recommends: (s) => `Apollo 推荐 ${s}`,
    timeBudget: '时间预算',
    customHours: '自定义时间预算（小时）',
    mode: '模式',
    modeLabel: (m) => m === 'interactive' ? '交互' : '独立',
    modeTip: (m) => m === 'interactive'
      ? 'Apollo 总结每个完成的 hop，并附实时预览/代码。'
      : 'Apollo 独自决定；聊天仅在 walk 结束时报告。',
    modeSummary: (m) => m === 'interactive' ? '聊天中的 hop 摘要' : '结束时一份报告',
    notes: 'Apollo 还需要知道什么？（可选）',
    start: '开始',
    reading: '正在读取计划和目录…',
    tokens: (n) => `~${n} tokens`,
    list: (n) => `$${n} list`,
    monthlyCap: (n) => `月度上限的 ${n}%`,
    prePlan: '计划前估算',
    forecastNote: '预测：list value，发票未知',
    sendWithout: '不访谈直接发送',
    dontAsk: '不再询问',
    current: '当前',
    assumptions: '推荐通道上的代表性六-hop 形状；列表价格，发票未知。',
    strategyTip: '四个 plan-aware GO 档位',
  },
  ar: {
    title: 'مقابلة أبولو',
    plan: (p) => p === 'go' ? 'خريطة GO' : p === 'go-teams' ? 'خريطة GO Teams' : 'خريطة GO Plus',
    monthlyNow: (n) => `الشهر الآن ${n}%`,
    skip: 'تخطي المقابلة',
    strategy: 'الاستراتيجية',
    recommends: (s) => `أبولو يوصي بـ ${s}`,
    timeBudget: 'ميزانية الوقت',
    customHours: 'ميزانية وقت مخصصة بالساعات',
    mode: 'الوضع',
    modeLabel: (m) => m === 'interactive' ? 'تفاعلي' : 'مستقل',
    modeTip: (m) => m === 'interactive'
      ? 'يلخّص أبولو كل hop مكتمل مع المعاينة/الكود المباشر.'
      : 'يقرر أبولو وحده؛ والمحادثة تبلّغ فقط عند انتهاء المسار.',
    modeSummary: (m) => m === 'interactive' ? 'ملخصات hop في المحادثة' : 'تقرير واحد في النهاية',
    notes: 'أي شيء آخر يجب أن يعرفه أبولو؟ (اختياري)',
    start: 'ابدأ',
    reading: 'جارٍ قراءة الخطة والكتالوج…',
    tokens: (n) => `~${n} رموز`,
    list: (n) => `$${n} list`,
    monthlyCap: (n) => `${n}% من الحد الشهري`,
    prePlan: 'تقدير قبل الخطة',
    forecastNote: 'التوقع: list value، الفاتورة غير معروفة',
    sendWithout: 'أرسل بدون مقابلة',
    dontAsk: 'لا تسأل مرة أخرى',
    current: 'الحالية',
    assumptions: 'شكل تمثيلي من ست خطوات على المسارات الموصى بها؛ أسعار القائمة، الفاتورة غير معروفة.',
    strategyTip: 'فئات GO الأربع',
  },
  ko: {
    title: 'Apollo 인터뷰',
    plan: (p) => p === 'go' ? 'GO 맵' : p === 'go-teams' ? 'GO Teams 맵' : 'GO Plus 맵',
    monthlyNow: (n) => `이번 달 ${n}%`,
    skip: '인터뷰 건너뛰기',
    strategy: '전략',
    recommends: (s) => `Apollo 추천: ${s}`,
    timeBudget: '시간 예산',
    customHours: '사용자 지정 시간 예산(시간)',
    mode: '모드',
    modeLabel: (m) => m === 'interactive' ? '인터랙티브' : '독립형',
    modeTip: (m) => m === 'interactive'
      ? 'Apollo가 완료된 각 hop을 실시간 미리보기/코드 링크와 함께 요약합니다.'
      : 'Apollo가 단독으로 결정하며, 채팅은 walk가 끝날 때만 보고합니다.',
    modeSummary: (m) => m === 'interactive' ? '채팅에서 hop 요약' : '마지막에 보고서 하나',
    notes: 'Apollo가 알아야 할 다른 내용이 있나요? (선택 사항)',
    start: '시작',
    reading: '계획과 카탈로그를 읽는 중…',
    tokens: (n) => `~${n} 토큰`, 
    list: (n) => `${n} 정가`, 
    monthlyCap: (n) => `월 상한의 ${n}%`, 
    prePlan: '계획 전 추정',
    forecastNote: '예측: 정가 가치, 청구서 알 수 없음',
    sendWithout: '인터뷰 없이 보내기',
    dontAsk: '다시 묻지 않기',
    current: '현재',
    assumptions: '권장 레인 기준 대표 6-hop 형태; 정가 기준, 청구서 알 수 없음.',
    strategyTip: '4개의 플랜 인식 GO 티어',
  },
};

export default function ApolloInterviewCard({ open, prompt, projectSlug = null, onStart, onSkip, onDontAskAgain }: Props) {
  const language = useLanguage();
  const txt = TEXT[language] ?? TEXT.en;
  const [strategy, setStrategy] = useState('go-balanced');
  const [activeStrategy, setActiveStrategy] = useState<string>('');
  const [recommended, setRecommended] = useState<string | null>(null);
  const [plan, setPlan] = useState<string>('go-plus');
  const [monthlyPct, setMonthlyPct] = useState<number | null>(null);
  const [time, setTime] = useState<string>('8h');
  const [customHours, setCustomHours] = useState('2');
  const [mode, setMode] = useState<'interactive' | 'independent'>('interactive');
  const [notes, setNotes] = useState('');
  const [forecast, setForecast] = useState<Forecast | null>(null);
  const [loading, setLoading] = useState(false);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setLoading(true);
    setError(null);
    fetch('/api/olympus/interview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, project: projectSlug || undefined }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!live || !d?.ok) throw new Error(d?.error || 'interview unavailable');
        setRecommended(d.recommended ?? 'go-balanced');
        // Default to the strategy already applied (when it is a GO tier) so
        // the interview never switches the live config by accident; Apollo's
        // recommendation stays a visible badge the user can click.
        const active = typeof d.activeStrategy === 'string' ? d.activeStrategy : '';
        setActiveStrategy(active);
        setStrategy(/^go-/.test(active) ? active : (d.recommended ?? 'go-balanced'));
        setPlan(d.plan ?? 'go-plus');
        setMonthlyPct(d.monthlyPct ?? null);
        setTime(d.timeBudget ?? '8h');
        setMode(d.mode === 'independent' ? 'independent' : 'interactive');
        setForecast(d.forecast ?? null);
      })
      .catch((e: any) => { if (live) setError(e?.message || 'forecast unavailable'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [open, prompt, projectSlug]);

  useEffect(() => {
    if (!open) return;
    try {
      const raw = localStorage.getItem('olympus:interview-prefs');
      if (!raw) return;
      const p = JSON.parse(raw);
      if (typeof p?.timeBudget === 'string') setTime(p.timeBudget);
      if (p?.mode === 'interactive' || p?.mode === 'independent') setMode(p.mode);
    } catch { /* private */ }
  }, [open]);

  // v0.1.26 — changing the strategy changes the forecast immediately: the
  // same six-hop shape is priced against the selected map, per hop and walk.
  useEffect(() => {
    if (!open || !recommended) return;
    let live = true;
    setForecastLoading(true);
    fetch('/api/olympus/interview', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, project: projectSlug || undefined, strategy }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!live || !d?.ok) return;
        setForecast(d.forecast ?? null);
        setPlan(d.plan ?? 'go-plus');
        setMonthlyPct(d.monthlyPct ?? null);
      })
      .catch(() => { /* the last forecast stays visible */ })
      .finally(() => { if (live) setForecastLoading(false); });
    return () => { live = false; };
  }, [open, prompt, projectSlug, strategy, recommended]);

  if (!open) return null;
  const perHop = forecast?.hops?.length ? forecast.usd / forecast.hops.length : null;

  const start = async () => {
    setStarting(true);
    setError(null);
    try {
      const timeBudget = time === 'custom' ? `${Math.max(1, Number(customHours) || 1)}h` : time;
      try {
        localStorage.setItem('olympus:interview-prefs', JSON.stringify({ timeBudget, mode, enabled: true }));
      } catch { /* private */ }
      await onStart({ strategy, activeStrategy, timeBudget, mode, notes: notes.trim() });
    } catch (e: any) {
      setError(e?.message || 'could not start');
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="mb-2 rounded-lg border border-olympus-gold/25 bg-olympus-card/70 p-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles size={12} className="text-olympus-gold" />
        <span className="text-[10px] font-mono uppercase tracking-wide text-olympus-gold">{txt.title}</span>
        <span className="rounded px-1 py-0.5 text-[7.5px] font-mono text-olympus-cyan ring-1 ring-olympus-cyan/25">
          {txt.plan(plan)}
        </span>
        {monthlyPct != null && (
          <span className="text-[8px] font-mono text-olympus-text-dim">{txt.monthlyNow(Math.round(monthlyPct))}</span>
        )}
        <button onClick={onSkip} className="ml-auto rounded p-0.5 text-olympus-text-dim hover:text-olympus-red" aria-label={txt.skip}>
          <X size={12} />
        </button>
      </div>

      <div className="mt-2 grid gap-2 md:grid-cols-2">
        <div>
          <div className="mb-1 flex items-center gap-1 text-[8px] font-mono uppercase text-olympus-text-dim">
            <Zap size={9} /> {txt.strategy} {recommended && <span className="text-olympus-gold">· {txt.recommends(strategyLabel(recommended))}</span>}
          </div>
          <div className="flex flex-wrap gap-1">
            {STRATEGIES.map((s) => (
              <button
                key={s.id}
                onClick={() => setStrategy(s.id)}
                aria-pressed={strategy === s.id}
                className={cn(
                  'rounded px-1.5 py-0.5 text-[8px] font-mono ring-1 transition-colors',
                  strategy === s.id
                    ? 'bg-olympus-gold/15 text-olympus-gold ring-olympus-gold/35'
                    : 'text-olympus-text-dim ring-olympus-gold/15 hover:text-olympus-text',
                )}
                data-tip={language === 'en' ? s.description : txt.strategyTip}
              >
                {s.label.replace('GO ', '')}{s.id === recommended ? ' ★' : ''}{s.id === activeStrategy ? ` · ${txt.current}` : ''}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1 flex items-center gap-1 text-[8px] font-mono uppercase text-olympus-text-dim">
            <Clock size={9} /> {txt.timeBudget}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {TIMES.map((t) => (
              <button
                key={t}
                onClick={() => setTime(t)}
                aria-pressed={time === t}
                className={cn(
                  'rounded px-1.5 py-0.5 text-[8px] font-mono ring-1 transition-colors',
                  time === t ? 'bg-olympus-cyan/15 text-olympus-cyan ring-olympus-cyan/35' : 'text-olympus-text-dim ring-olympus-cyan/15 hover:text-olympus-text',
                )}
              >
                {t}
              </button>
            ))}
            {time === 'custom' && (
              <input
                value={customHours}
                onChange={(e) => setCustomHours(e.target.value.replace(/[^0-9.]/g, ''))}
                inputMode="decimal"
                aria-label={txt.customHours}
                className="w-12 rounded border border-olympus-cyan/20 bg-olympus-bg px-1 py-0.5 text-[8px] font-mono text-olympus-text outline-none"
              />
            )}
          </div>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-1 text-[8px] font-mono uppercase text-olympus-text-dim"><Gauge size={9} /> {txt.mode}</span>
        <button
          onClick={() => setMode('interactive')}
          aria-pressed={mode === 'interactive'}
          className={cn('rounded px-1.5 py-0.5 text-[8px] font-mono ring-1', mode === 'interactive' ? 'bg-olympus-green/15 text-olympus-green ring-olympus-green/30' : 'text-olympus-text-dim ring-olympus-green/15')}
          data-tip={txt.modeTip('interactive')}
        >
          {txt.modeLabel('interactive')}
        </button>
        <button
          onClick={() => setMode('independent')}
          aria-pressed={mode === 'independent'}
          className={cn('rounded px-1.5 py-0.5 text-[8px] font-mono ring-1', mode === 'independent' ? 'bg-olympus-purple/15 text-olympus-purple ring-olympus-purple/30' : 'text-olympus-text-dim ring-olympus-purple/15')}
          data-tip={txt.modeTip('independent')}
        >
          {txt.modeLabel('independent')}
        </button>
        <span className="text-[7.5px] font-mono text-olympus-text-dim">
          {txt.modeSummary(mode)}
        </span>
      </div>

      <div className="mt-2 flex items-end gap-2">
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={1}
          placeholder={txt.notes}
          className="min-h-[28px] flex-1 resize-y rounded border border-olympus-gold/15 bg-olympus-bg px-2 py-1 text-[9px] font-mono text-olympus-text placeholder:text-olympus-text-dim/60 outline-none focus:border-olympus-gold/40"
        />
        <button
          onClick={() => void start()}
          disabled={starting || loading}
          className="flex shrink-0 items-center gap-1 rounded border border-olympus-gold/30 bg-olympus-gold/10 px-2 py-1 text-[9px] font-mono text-olympus-gold hover:bg-olympus-gold/20 disabled:opacity-40"
        >
          {starting ? <Loader2 size={10} className="animate-spin" /> : <ArrowRight size={10} />}
          {txt.start}
        </button>
      </div>

      {loading && <div className="mt-1 flex items-center gap-1 text-[8px] font-mono text-olympus-text-dim"><Loader2 size={9} className="animate-spin" /> {txt.reading}</div>}
      {forecast && !loading && (
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[8px] font-mono text-olympus-text-dim" data-tip={txt.assumptions}>
          <span className="text-olympus-text-dim">{forecast.hops?.length ?? 0} hops</span>
          {perHop != null && <span className="text-olympus-cyan">~${perHop.toFixed(2)}/hop</span>}
          <span className="text-olympus-gold">{txt.list(forecast.usd.toFixed(2))} · walk</span>
          <span className="text-olympus-cyan">{txt.tokens(new Intl.NumberFormat(language).format(forecast.tokens))}</span>
          {forecast.monthlyPct != null && <span>{txt.monthlyCap(forecast.monthlyPct)}</span>}
          {forecastLoading && <span className="text-olympus-gold">…</span>}
          <span className="text-olympus-text-dim/70">{txt.prePlan}</span>
        </div>
      )}
      {error && <div className="mt-1 text-[8px] font-mono text-olympus-amber-soft">{error}</div>}
      <div className="mt-1 flex items-center gap-2">
        <button onClick={onSkip} className="text-[8px] font-mono text-olympus-text-dim hover:text-olympus-text">{txt.sendWithout}</button>
        <button onClick={onDontAskAgain} className="text-[8px] font-mono text-olympus-text-dim hover:text-olympus-red">{txt.dontAsk}</button>
        <span className="ml-auto text-[7.5px] font-mono text-olympus-text-dim/60">{txt.forecastNote}</span>
      </div>
    </div>
  );
}
