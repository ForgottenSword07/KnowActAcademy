import { useMemo, useState } from 'preact/hooks';
import {
  dailyTarget,
  getBankIndex,
  hasMultipleTextbooks,
  questionCounts,
  resolveActiveTextbookId,
  resolveSubjectTextbooks,
  stats,
  subjectSymbol,
  topLevelChapters,
} from '@/domain/bank';
import { buildPracticePath } from '@/domain/practice';
import { getSchoolLabel } from '@/domain/schools';
import { Button, Card, Chip, IconButton, LinearProgress, PageHeader } from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import {
  isAiSetupPromptDismissed,
  setAiSetupPromptDismissed,
  useAiStatus,
} from '@/infra/ai-config';
import {
  isInstallPromptDismissed,
  promptPwaInstall,
  setInstallPromptDismissed,
  usePwaStatus,
} from '@/infra/pwa';
import { setActiveSubject, showToast, updateStudyState, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';

export default function DashboardPage({ query, navigate }: FeaturePageProps) {
  const appState = useAppState();
  const { bank, state } = appState;
  const aiStatus = useAiStatus();
  const [aiBannerClosed, setAiBannerClosed] = useState(() => isAiSetupPromptDismissed());
  const [aiDontShowAgain, setAiDontShowAgain] = useState(false);
  const pwaStatus = usePwaStatus();
  const [installBannerClosed, setInstallBannerClosed] = useState(() => isInstallPromptDismissed());
  const [installDontShowAgain, setInstallDontShowAgain] = useState(false);

  const showAiSetupBanner = !aiStatus.configured && !aiBannerClosed;
  // Only prompt when the browser exposes a native install dialog (beforeinstallprompt).
  // Platforms without this API (iOS Safari, desktop Firefox, etc.) stay quiet and can still
  // use the manual guide in #/install.
  const showInstallBanner =
    pwaStatus.canPrompt && !pwaStatus.standalone && !pwaStatus.installed && !installBannerClosed;

  const handleCloseAiBanner = () => {
    if (aiDontShowAgain) {
      setAiSetupPromptDismissed(true);
    }
    setAiBannerClosed(true);
  };

  const handleCloseInstallBanner = () => {
    if (installDontShowAgain) {
      setInstallPromptDismissed(true);
    }
    setInstallBannerClosed(true);
  };

  const handleInstallBannerAction = async () => {
    const { outcome } = await promptPwaInstall();
    if (outcome === 'accepted') {
      showToast('已开始安装，请从主屏幕或桌面图标启动');
    } else if (outcome === 'dismissed') {
      showToast('已取消安装，可随时在「安装为 App」页面重试');
    } else {
      navigate('#/install');
    }
  };

  const requestedSubject = query.get('subject');
  const activeSubjectId = requestedSubject && bank.subjects?.some((s: any) => s.id === requestedSubject)
    ? requestedSubject
    : appState.activeSubjectId;

  const activeSubject = useMemo(
    () => bank.subjects?.find((s: any) => s.id === activeSubjectId) ?? bank.subjects?.[0],
    [bank.subjects, activeSubjectId],
  );

  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);
  const summary = useMemo(() => stats(state, Date.now(), bank), [state, bank]);
  const target = useMemo(() => dailyTarget(bank, state, Date.now(), summary.today), [bank, state, summary.today]);
  const activeTextbookId = useMemo(
    () => resolveActiveTextbookId(activeSubject, state.studySettings?.textbooks, state.studySettings?.school),
    [activeSubject, state.studySettings?.textbooks, state.studySettings?.school],
  );
  const activeTextbooks = useMemo(() => resolveSubjectTextbooks(activeSubject), [activeSubject]);
  const multiTextbook = hasMultipleTextbooks(activeSubject);
  const chapters = useMemo(() => topLevelChapters(activeSubject, activeTextbookId), [activeSubject, activeTextbookId]);

  const dateLabel = new Date().toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        emphasized
        title="学习概览"
        subtitle={dateLabel}
        actions={
          <Button
            variant="filled"
            icon="play"
            onClick={() =>
              navigate(
                buildPracticePath({
                  subjectId: activeSubject?.id || '',
                  textbookId: multiTextbook ? activeTextbookId : undefined,
                }),
              )
            }
          >
            开始刷题
          </Button>
        }
      />

      {/* Optional AI Setup Prompt (shown only when AI is unconfigured and not dismissed) */}
      {showAiSetupBanner && (
        <Card
          tone="low"
          padding="sm"
          class="flex flex-col gap-2.5 border-primary/35 bg-primary-container/20 !p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:!p-4"
        >
          <div class="flex min-w-0 flex-1 items-start gap-2.5 sm:gap-3">
            <span class="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-container text-on-primary-container sm:h-8 sm:w-8 sm:rounded-xl">
              <Icon name="sparkle" size={16} />
            </span>
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex items-center justify-between gap-2">
                <div class="text-[13.5px] font-semibold text-on-surface sm:text-[14px]">尚未配置 AI 助教（可选）</div>
                <span class="sm:hidden -mr-1 -mt-1 shrink-0">
                  <IconButton
                    icon="close"
                    label="关闭提示"
                    size={16}
                    onClick={handleCloseAiBanner}
                    class="!h-9 !w-9"
                  />
                </span>
              </div>
              <p class="text-[12px] leading-snug text-on-surface-variant sm:text-[12.5px]">
                配置自带 API Key 后即可使用流式提示、批改、解析与追问。
              </p>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2 pl-9 sm:shrink-0 sm:justify-end sm:gap-2.5 sm:pl-0">
            <Button variant="tonal" size="sm" icon="sparkle" onClick={() => navigate('#/ai-settings')}>
              前往 AI设置
            </Button>
            <div class="inline-flex items-center gap-1.5 sm:border-l sm:border-outline-variant/50 sm:pl-2">
              <label class="inline-flex items-center gap-1.5 text-[12px] text-on-surface-variant cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={aiDontShowAgain}
                  onChange={e => setAiDontShowAgain((e.target as HTMLInputElement).checked)}
                  class="accent-primary cursor-pointer"
                />
                不再提示
              </label>
              <span class="hidden sm:inline-flex shrink-0">
                <IconButton
                  icon="close"
                  label="关闭提示"
                  size={18}
                  onClick={handleCloseAiBanner}
                  class="!h-9 !w-9"
                />
              </span>
            </div>
          </div>
        </Card>
      )}

      {/* Optional Install-as-App Prompt (only when beforeinstallprompt provides a native install dialog) */}
      {showInstallBanner && (
        <Card
          tone="low"
          padding="sm"
          class="flex flex-col gap-2.5 border-primary/35 bg-primary-container/20 !p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:!p-4"
        >
          <div class="flex min-w-0 flex-1 items-start gap-2.5 sm:gap-3">
            <span class="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-container text-on-primary-container sm:h-8 sm:w-8 sm:rounded-xl">
              <Icon name="installApp" size={16} />
            </span>
            <div class="min-w-0 flex-1 space-y-0.5">
              <div class="flex items-center justify-between gap-2">
                <div class="text-[13.5px] font-semibold text-on-surface sm:text-[14px]">安装为 App（可选）</div>
                <span class="sm:hidden -mr-1 -mt-1 shrink-0">
                  <IconButton
                    icon="close"
                    label="关闭提示"
                    size={16}
                    onClick={handleCloseInstallBanner}
                    class="!h-9 !w-9"
                  />
                </span>
              </div>
              <p class="text-[12px] leading-snug text-on-surface-variant sm:text-[12.5px]">
                当前浏览器支持安装。点击「立即安装」打开浏览器原生安装对话框；从图标启动可隐藏浏览器导航栏，学习记录与网页版共享。
              </p>
            </div>
          </div>

          <div class="flex items-center justify-between gap-2 pl-9 sm:shrink-0 sm:justify-end sm:gap-2.5 sm:pl-0">
            <Button variant="tonal" size="sm" icon="installApp" onClick={() => void handleInstallBannerAction()}>
              立即安装
            </Button>
            <div class="inline-flex items-center gap-1.5 sm:border-l sm:border-outline-variant/50 sm:pl-2">
              <label class="inline-flex items-center gap-1.5 text-[12px] text-on-surface-variant cursor-pointer select-none whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={installDontShowAgain}
                  onChange={e => setInstallDontShowAgain((e.target as HTMLInputElement).checked)}
                  class="accent-primary cursor-pointer"
                />
                不再提示
              </label>
              <span class="hidden sm:inline-flex shrink-0">
                <IconButton
                  icon="close"
                  label="关闭提示"
                  size={18}
                  onClick={handleCloseInstallBanner}
                  class="!h-9 !w-9"
                />
              </span>
            </div>
          </div>
        </Card>
      )}

      {/* Daily Progress Hero Card */}
      <Card tone="low" padding="lg" class="grid gap-5 md:grid-cols-[1.4fr_1fr] items-center">
        <div class="space-y-3">
          <div class="flex items-center gap-2">
            <Chip tone={target.remaining === 0 ? 'success' : 'primary'}>
              {target.remaining === 0 ? '今日目标已达成' : '今日学习进度'}
            </Chip>
          </div>
          <div class="text-[28px] sm:text-[32px] font-bold tracking-tight text-on-surface tabular-nums">
            {target.completed} <span class="text-[18px] font-normal text-on-surface-variant">/ {target.goal} 题</span>
          </div>
          <LinearProgress value={target.completed} max={Math.max(1, target.goal)} label="今日完成进度" />
          <p class="text-[13px] text-on-surface-variant">
            {target.remaining > 0 ? `还差 ${target.remaining} 题达成今日目标。` : '保持节奏，可以继续巩固错题或挑战新章节。'}
          </p>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="rounded-2xl bg-surface-lowest border border-outline-variant/60 p-3.5">
            <div class="text-[12px] text-on-surface-variant">累计作答</div>
            <div class="mt-1 text-[22px] font-semibold tabular-nums">{summary.total}</div>
          </div>
          <div class="rounded-2xl bg-surface-lowest border border-outline-variant/60 p-3.5">
            <div class="text-[12px] text-on-surface-variant">累计正确率</div>
            <div class="mt-1 text-[22px] font-semibold tabular-nums">
              {summary.total ? `${summary.accuracy}%` : '—'}
            </div>
          </div>
          <div class="rounded-2xl bg-surface-lowest border border-outline-variant/60 p-3.5">
            <div class="text-[12px] text-on-surface-variant">已接入科目</div>
            <div class="mt-1 text-[22px] font-semibold tabular-nums">{bank.subjects?.length ?? 0}</div>
          </div>
          <div class="rounded-2xl bg-surface-lowest border border-outline-variant/60 p-3.5">
            <div class="text-[12px] text-on-surface-variant">待复习错题</div>
            <div class="mt-1 text-[22px] font-semibold tabular-nums">
              {Object.keys(state.mistakes ?? {}).length}
            </div>
          </div>
        </div>
      </Card>

      {/* Metadata-driven Course Tabs */}
      <section aria-label="选择学习科目">
        <div class="mb-3 flex items-center justify-between">
          <h2 class="text-[16px] font-semibold text-on-surface">科目与题库</h2>
        </div>
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {(bank.subjects ?? []).map((subject: any) => {
            const active = subject.id === activeSubject?.id;
            const list = bankIndex.subjectQuestions?.get(subject.id) ?? [];
            const count = questionCounts(list).total;
            const chCount = topLevelChapters(
              subject,
              resolveActiveTextbookId(subject, state.studySettings?.textbooks, state.studySettings?.school),
            ).length;
            return (
              <button
                key={subject.id}
                type="button"
                aria-pressed={active}
                onClick={() => {
                  setActiveSubject(subject.id);
                  navigate(`#/?subject=${encodeURIComponent(subject.id)}`);
                }}
                class={`md-press flex min-w-0 items-center gap-3 rounded-2xl border p-4 text-left cursor-pointer ${
                  active
                    ? 'border-primary bg-primary-container/60 text-on-primary-container'
                    : 'border-outline-variant/60 bg-surface-lowest text-on-surface hover:bg-surface-container'
                }`}
              >
                <span
                  aria-hidden="true"
                  class={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[20px] font-bold ${
                    active ? 'bg-primary text-on-primary' : 'bg-secondary-container text-on-secondary-container'
                  }`}
                >
                  {subjectSymbol(subject)}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block truncate text-[15px] font-semibold">{subject.name}</span>
                  <span class="block truncate text-[12px] opacity-80">
                    {count.toLocaleString()} 题 · {chCount} 章
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Chapter List */}
      {activeSubject && (
        <section>
          <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <h2 class="text-[16px] font-semibold text-on-surface">
                {activeSubject.name} <span class="font-normal text-on-surface-variant">· 章节入口</span>
              </h2>
              {multiTextbook && (
                <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="选择教材">
                  {activeTextbooks.map(tb => {
                    const tbActive = tb.id === activeTextbookId;
                    return (
                      <button
                        key={tb.id}
                        type="button"
                        aria-pressed={tbActive}
                        onClick={() => {
                          updateStudyState(
                            prev => ({
                              ...prev,
                              studySettings: {
                                ...(prev.studySettings ?? {}),
                                textbooks: {
                                  ...(prev.studySettings?.textbooks ?? {}),
                                  [activeSubject.id]: tb.id,
                                },
                              },
                            }),
                            { immediate: true },
                          );
                        }}
                        class={`md-press inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[12px] font-medium cursor-pointer ${
                          tbActive
                            ? 'border-primary bg-primary-container text-on-primary-container'
                            : 'border-outline-variant/60 bg-surface-lowest text-on-surface-variant hover:bg-surface-container'
                        }`}
                      >
                        <span>{tb.shortName || tb.name}</span>
                        {tb.school && <span class="text-[10.5px] opacity-75">· {getSchoolLabel(tb.school)}</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <a
              href={`#/compose?subject=${encodeURIComponent(activeSubject.id)}&order=random`}
              class="inline-flex items-center gap-1 text-[13px] font-medium text-primary hover:underline"
            >
              随机抽题
              <Icon name="arrowRight" size={15} />
            </a>
          </div>
          <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {chapters.map((chapter: any) => {
              const qCount = bankIndex.chapterQuestions?.get(activeSubject.id)?.get(chapter.id)?.length ?? 0;
              return (
                <a
                  key={chapter.id}
                  href={buildPracticePath({
                    subjectId: activeSubject.id,
                    textbookId: activeTextbookId,
                    focusedChapterId: chapter.id,
                  })}
                  class="md-press flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-outline-variant/60 bg-surface-lowest px-4 py-3.5 hover:bg-surface-container transition-colors"
                >
                  <div class="min-w-0">
                    <div class="truncate text-[14px] font-medium text-on-surface">{chapter.name}</div>
                    <div class="mt-0.5 text-[12px] text-on-surface-variant">
                      {qCount > 0 ? `${qCount.toLocaleString()} 题` : '点击进入练习'}
                    </div>
                  </div>
                  <Icon name="arrowRight" size={16} class="shrink-0 text-on-surface-variant" />
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* Quick Links */}
      <section class="flex flex-wrap gap-2.5" aria-label="常用入口">
        {[
          { label: '间隔复习', href: '#/spaced' },
          { label: '自定义组题', href: '#/compose' },
          { label: '历年真题', href: '#/final-exams' },
          { label: '线代随机练习', href: '#/linear-practice' },
          { label: '英语四六级', href: '#/cet' },
          { label: '错题回顾', href: '#/review' },
          { label: '我的收藏', href: '#/favorites' },
          { label: '学习资料', href: '#/knowledge' },
          { label: '学习统计', href: '#/stats' },
          { label: 'GPA 计算器', href: '#/gpa' },
          { label: '数据与备份', href: '#/data' },
        ].map(link => (
          <a
            key={link.href}
            href={link.href}
            class="md-press inline-flex items-center rounded-full border border-outline-variant/70 bg-surface-lowest px-4 py-2 text-[13px] font-medium text-on-surface hover:bg-surface-container"
          >
            {link.label}
          </a>
        ))}
      </section>
    </div>
  );
}
