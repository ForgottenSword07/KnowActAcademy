import { Suspense, lazy } from 'preact/compat';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { sectionKnowledgeCard } from '@legacy/section-knowledge.mjs';
import { getBankIndex, judge } from '@/domain/bank';
import {
  AI_MODE_PARAMS,
  OCR_SYSTEM_PROMPT,
  buildGenerateSystemPrompt,
  buildGenerateUserPrompt,
  buildOcrUserPrompt,
  generateMaxOutputTokens,
  parseGeneratedQuestions,
  type AiGeneratedQuestion,
  type AiGenerateSource,
  type AiMode,
  type AiQuestionDifficulty,
  type AiQuestionType,
} from '@/domain/ai-prompts';
import {
  AI_SINGLE_QUESTION_FORMAT,
  parseSingleAiQuestionImport,
  serializeSingleAiQuestion,
} from '@/domain/ai-question-codec';
import {
  AI_REASONING_EFFORT_OPTIONS,
  decodeModelRef,
  encodeModelRef,
  listUsableModelGroups,
  resolveModelTarget,
  saveAiSettings,
  useAiStatus,
  type AiReasoningEffort,
} from '@/infra/ai-config';
import { AiClientError, callAi, type AiContentPart } from '@/infra/ai-client';
import {
  collectQuestionImages,
  imagesToContentParts,
  inspectQuestionMedia,
  planAiMediaRoute,
  stripHtmlToPlainText,
} from '@/infra/ai-media';
import {
  clearTempAiQuestions,
  loadTempAiQuestions,
  saveTempAiQuestions,
} from '@/infra/ai-generated-store';
import { loadKnowledgeBundle, type KnowledgeArticle } from '@/infra/knowledge';
import { loadQuestionContent, loadedQuestion } from '@/infra/question-content';
import { deleteInk, loadInk } from '@/infra/ink-store';
import { Button, Card, Chip, PageHeader, SegmentedButton } from '@/design-system/components';
import { Icon } from '@/design-system/Icon';
import { showToast, useAppState } from '@/state/store';
import type { FeaturePageProps } from '@/registry/types';
import type { AiTriggerRequest } from '@/features/practice/AiAssistantPanel';
import { SafeAiText, useKatexReady } from '@/features/practice/SafeAiText';

const HandwritingPad = lazy(() => import('@/features/practice/HandwritingPad'));
const AiAssistantPanel = lazy(() => import('@/features/practice/AiAssistantPanel'));

const aiActiveTempQuestionIds = new Set<string>();

type PanelTab = 'generate' | 'import';
type TopicSource = 'chapter' | 'article' | 'variation';

interface TempResponse {
  selected: string;
  multiSelected: string[];
  fillValue: string;
  solutionDraft: string;
  uncertain: boolean;
  feedback: { correct: boolean | null; showAnalysis: boolean; revealedUnanswered?: boolean } | null;
}

const EMPTY_RESPONSE: TempResponse = {
  selected: '',
  multiSelected: [],
  fillValue: '',
  solutionDraft: '',
  uncertain: false,
  feedback: null,
};

const TYPE_LABELS: Record<AiQuestionType, string> = {
  single: '单选题',
  multiple: '多选题',
  fill: '填空题',
  solution: '主观/解答题',
};

const DIFF_LABELS: Record<AiQuestionDifficulty, string> = {
  basic: '基础',
  standard: '常规',
  challenge: '提高',
};

function formatKnowledgeCard(card: any): string {
  if (!card) return '';
  const parts: string[] = [];
  if (card.title) parts.push(`小节：${card.title}`);
  if (card.overview) parts.push(`概览：${card.overview}`);
  if (Array.isArray(card.points) && card.points.length) {
    parts.push(`要点：\n- ${card.points.join('\n- ')}`);
  }
  if (card.method) parts.push(`常用方法：${card.method}`);
  if (Array.isArray(card.steps) && card.steps.length) {
    parts.push(`典型步骤：\n- ${card.steps.join('\n- ')}`);
  }
  return parts.join('\n');
}

function downloadJsonFile(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function AiPracticePage({
  query,
  navigate,
}: FeaturePageProps) {
  const { bank, state } = useAppState();
  const bankIndex = useMemo(() => getBankIndex(bank), [bank]);
  const aiStatus = useAiStatus();
  const showAi = aiStatus.ready;
  const katexReady = useKatexReady();

  const fromIdParam = query.get('from') || '';
  const articleIdParam = query.get('article') || '';
  const modeParam = query.get('mode') || '';
  const subjectParam = query.get('subject') || bank.subjects?.[0]?.id || '';
  const chapterParam = query.get('chapter') || '';

  const [panelTab, setPanelTab] = useState<PanelTab>(modeParam === 'import' ? 'import' : 'generate');
  const [panelOpen, setPanelOpen] = useState(true);

  const [topicSource, setTopicSource] = useState<TopicSource>(() => {
    if (fromIdParam) return 'variation';
    if (articleIdParam) return 'article';
    return 'chapter';
  });

  // Topic / Chapter state
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(subjectParam);
  const [customSubject, setCustomSubject] = useState('');
  const [selectedChapterId, setSelectedChapterId] = useState<string>(chapterParam);
  const [includeKnowledgeCard, setIncludeKnowledgeCard] = useState(true);
  const [includeMistakeSamples, setIncludeMistakeSamples] = useState(false);

  // Study material article state
  const [articles, setArticles] = useState<KnowledgeArticle[]>([]);
  const [articlesLoading, setArticlesLoading] = useState(false);
  const [selectedArticleId, setSelectedArticleId] = useState(articleIdParam);

  // Variation reference question state
  const [refQuestion, setRefQuestion] = useState<any>(null);
  const [refLoading, setRefLoading] = useState(false);
  const [refError, setRefError] = useState('');

  // Generation parameters
  const [questionType, setQuestionType] = useState<AiQuestionType | 'mixed'>('single');
  const [difficulty, setDifficulty] = useState<AiQuestionDifficulty>('standard');
  const [count, setCount] = useState<number>(fromIdParam ? 1 : 2);
  const [customNote, setCustomNote] = useState('');

  // Generation runtime state
  const [generating, setGenerating] = useState(false);
  const [genPhase, setGenPhase] = useState('');
  const [genError, setGenError] = useState<{ message: string; hint?: string } | null>(null);
  const [genBlocked, setGenBlocked] = useState('');
  const [genWarnings, setGenWarnings] = useState<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  // Single-question import state
  const [importText, setImportText] = useState('');
  const [importError, setImportError] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Temporary question set & ephemeral responses (never touches bank/recordAttempt/sync)
  const [questions, setQuestions] = useState<AiGeneratedQuestion[]>(() => loadTempAiQuestions());
  const [activeIdx, setActiveIdx] = useState(0);
  const [responses, setResponses] = useState<Record<string, TempResponse>>({});
  const [solutionMode, setSolutionMode] = useState<'text' | 'handwriting'>('text');
  const [scratchpadOpen, setScratchpadOpen] = useState(false);
  const [hasHandwriting, setHasHandwriting] = useState(false);

  // Embedded AI Assistant Panel state
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiTrigger, setAiTrigger] = useState<AiTriggerRequest | null>(null);
  const aiSeqRef = useRef(0);

  const usableModelGroups = useMemo(
    () => (showAi ? listUsableModelGroups(aiStatus.settings) : []),
    [showAi, aiStatus.settings],
  );
  const activeAiTarget = useMemo(
    () => (showAi ? resolveModelTarget(aiStatus.settings, 'default') : null),
    [showAi, aiStatus.settings],
  );
  const activeAiHasReasoning = Boolean(activeAiTarget?.model.capabilities.includes('reasoning'));

  const selectedSubject = useMemo(
    () => bank.subjects?.find((s: any) => s.id === selectedSubjectId) ?? bank.subjects?.[0] ?? null,
    [bank.subjects, selectedSubjectId],
  );

  const chapterOptions = useMemo<Array<{ id: string; name: string; depth: number }>>(() => {
    const raw: any[] = selectedSubject?.chapters ?? [];
    const byParent = new Map<string, any[]>();
    const roots: any[] = [];
    for (const ch of raw) {
      if (ch.parentId) {
        const list = byParent.get(ch.parentId) ?? [];
        list.push(ch);
        byParent.set(ch.parentId, list);
      } else {
        roots.push(ch);
      }
    }
    const ordered: Array<{ id: string; name: string; depth: number }> = [];
    for (const root of roots) {
      ordered.push({ id: root.id, name: root.name, depth: 0 });
      for (const child of byParent.get(root.id) ?? []) {
        ordered.push({ id: child.id, name: child.name, depth: 1 });
      }
    }
    return ordered;
  }, [selectedSubject]);

  const matchedKnowledgeCard = useMemo(() => {
    if (!selectedSubject?.id || !selectedChapterId) return null;
    try {
      return sectionKnowledgeCard(selectedSubject.id, selectedChapterId);
    } catch {
      return null;
    }
  }, [selectedSubject?.id, selectedChapterId]);

  const chapterMistakeSamples = useMemo(() => {
    if (!selectedSubject?.id) return [];
    const samples: string[] = [];
    for (const [id, meta] of Object.entries<any>(state.mistakes ?? {})) {
      if (!meta || meta.resolved) continue;
      const q = bankIndex.questions.get(id);
      if (!q || q.subjectId !== selectedSubject.id) continue;
      if (selectedChapterId && q.chapterId !== selectedChapterId) continue;
      const loaded = loadedQuestion(bank, id);
      const text = stripHtmlToPlainText(loaded?.stem || q.stem || q.sourceLabel || '');
      if (text) samples.push(text);
      if (samples.length >= 3) break;
    }
    return samples;
  }, [bank, bankIndex, state.mistakes, selectedSubject?.id, selectedChapterId]);

  // Load knowledge articles lazily when switching to article mode
  useEffect(() => {
    if (topicSource !== 'article' || articles.length > 0 || articlesLoading) return;
    let alive = true;
    setArticlesLoading(true);
    loadKnowledgeBundle()
      .then(bundle => {
        if (!alive) return;
        const list = bundle.articles ?? [];
        setArticles(list);
        if (!selectedArticleId && list.length > 0) {
          setSelectedArticleId(articleIdParam || list[0].id);
        }
      })
      .catch(() => {
        /* non-fatal */
      })
      .finally(() => {
        if (alive) setArticlesLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [topicSource, articles.length, articlesLoading, articleIdParam, selectedArticleId]);

  // Load source question for variation mode (`?from=<id>`)
  useEffect(() => {
    if (!fromIdParam) {
      setRefQuestion(null);
      setRefError('');
      return;
    }
    setTopicSource('variation');
    setPanelTab('generate');
    setPanelOpen(true);
    setCount(1);

    const cached = loadedQuestion(bank, fromIdParam);
    if (cached) {
      setRefQuestion(cached);
      setRefError('');
      return;
    }
    let alive = true;
    setRefLoading(true);
    setRefError('');
    loadQuestionContent(bank, [fromIdParam])
      .then(() => {
        if (!alive) return;
        const loaded = loadedQuestion(bank, fromIdParam);
        if (loaded) setRefQuestion(loaded);
        else setRefError('未能加载原题内容');
      })
      .catch((err: any) => {
        if (alive) setRefError(err?.message || '原题加载失败');
      })
      .finally(() => {
        if (alive) setRefLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [bank, fromIdParam]);

  useEffect(() => {
    if (modeParam === 'import') {
      setPanelTab('import');
      setPanelOpen(true);
    }
  }, [modeParam]);

  useEffect(() => {
    saveTempAiQuestions(questions);
  }, [questions]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const currentQuestion = questions[activeIdx] ?? null;
  const currentResp: TempResponse = currentQuestion ? (responses[currentQuestion.id] ?? EMPTY_RESPONSE) : EMPTY_RESPONSE;

  useEffect(() => {
    setAiPanelOpen(Boolean(currentQuestion?.id && aiActiveTempQuestionIds.has(currentQuestion.id)));
    setAiTrigger(null);
    setHasHandwriting(false);
    if (!currentQuestion?.id) return;
    let alive = true;
    void loadInk(currentQuestion.id).then(doc => {
      if (alive) setHasHandwriting(Boolean(doc?.strokes?.length));
    });
    return () => {
      alive = false;
    };
  }, [currentQuestion?.id]);

  const patchResponse = useCallback(
    (qId: string, updater: (prev: TempResponse) => TempResponse) => {
      setResponses(prev => ({
        ...prev,
        [qId]: updater(prev[qId] ?? EMPTY_RESPONSE),
      }));
    },
    [],
  );

  const runGeneration = async (overrideSource?: {
    source: AiGenerateSource;
    referenceQuestion?: any;
    subjectName?: string;
    chapterName?: string;
    count?: number;
  }) => {
    if (!showAi) {
      setGenError({ message: '请先在「AI设置」中配置并启用可用的模型。' });
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setGenerating(true);
    setGenError(null);
    setGenBlocked('');
    setGenWarnings([]);

    const settings = aiStatus.settings;
    const isVariation = (overrideSource?.source ?? (topicSource === 'variation' ? 'variation' : 'topic')) === 'variation';
    const refQ = overrideSource?.referenceQuestion ?? (isVariation ? refQuestion : null);
    const targetCount = Math.max(1, Math.min(isVariation ? 3 : 5, overrideSource?.count ?? count));

    const effectiveSubjectName =
      overrideSource?.subjectName ??
      (customSubject.trim() ||
        (refQ ? bankIndex.subjects.get(refQ.subjectId)?.name : undefined) ||
        selectedSubject?.name ||
        undefined);
    const effectiveChapterName =
      overrideSource?.chapterName ??
      ((refQ ? bankIndex.chapters.get(refQ.subjectId)?.get(refQ.chapterId)?.name : undefined) ||
        chapterOptions.find(c => c.id === selectedChapterId)?.name ||
        undefined);

    try {
      let refOcrText = '';
      let imageParts: AiContentPart[] = [];

      const mediaSummary = refQ
        ? inspectQuestionMedia(refQ, { mode: 'explain', questionType: refQ.type })
        : null;
      const needsVisual = Boolean(mediaSummary?.needsVisualCapability);
      const route = planAiMediaRoute(settings, needsVisual);

      if (route.kind === 'blocked') {
        setGenBlocked(route.message);
        setGenerating(false);
        abortRef.current = null;
        return;
      }

      if (refQ && mediaSummary && needsVisual) {
        setGenPhase('正在处理参考原题插图…');
        const collected = await collectQuestionImages(refQ, mediaSummary, null);
        if (collected.images.length > 0) {
          if (route.kind === 'two-stage-ocr') {
            setGenPhase(`第 1 步：使用 ${route.ocrTarget.model.id} 转写原题图片…`);
            const ocrRes = await callAi(route.ocrTarget, {
              system: OCR_SYSTEM_PROMPT,
              messages: [
                {
                  role: 'user',
                  content: [
                    { type: 'text', text: buildOcrUserPrompt(collected.images.map(i => i.label)) },
                    ...imagesToContentParts(collected.images),
                  ],
                },
              ],
              temperature: AI_MODE_PARAMS.ocr.temperature,
              maxOutputTokens: AI_MODE_PARAMS.ocr.maxOutputTokens,
              reasoningEffort: 'off',
              stream: false,
              signal: controller.signal,
            });
            refOcrText = ocrRes.text.trim();
          } else if (route.kind === 'multimodal-direct') {
            imageParts = imagesToContentParts(collected.images);
          }
        }
      }

      const selectedArticle =
        topicSource === 'article' && !isVariation
          ? articles.find(a => a.id === selectedArticleId) ?? null
          : null;

      const userPromptText = buildGenerateUserPrompt({
        source: isVariation ? 'variation' : 'topic',
        subjectName: effectiveSubjectName,
        chapterName: selectedArticle ? selectedArticle.title : effectiveChapterName,
        questionType: isVariation && refQ?.type && !overrideSource ? (refQ.type as AiQuestionType) : questionType,
        difficulty,
        count: targetCount,
        knowledgeCardText:
          !isVariation && topicSource === 'chapter' && includeKnowledgeCard && matchedKnowledgeCard
            ? formatKnowledgeCard(matchedKnowledgeCard)
            : undefined,
        articleTitle: selectedArticle?.title,
        articleText: selectedArticle ? stripHtmlToPlainText(selectedArticle.html) : undefined,
        mistakeSamples:
          !isVariation && topicSource === 'chapter' && includeMistakeSamples
            ? chapterMistakeSamples
            : undefined,
        referenceQuestion: refQ
          ? {
              type: refQ.type,
              stem: refQ.stem,
              options: refQ.options,
              answer: refQ.answer,
              analysis: refQ.analysis,
              ocrText: refOcrText || undefined,
            }
          : undefined,
        customNote: customNote.trim() || undefined,
      });

      const sysPrompt = buildGenerateSystemPrompt(isVariation ? 'variation' : 'topic');
      setGenPhase(`正在使用 ${route.target.model.id} 命制并验算 ${targetCount} 道题…`);

      const res = await callAi(route.target, {
        system: sysPrompt,
        messages: [
          {
            role: 'user',
            content: imageParts.length ? [{ type: 'text', text: userPromptText }, ...imageParts] : userPromptText,
          },
        ],
        temperature: AI_MODE_PARAMS.generate.temperature,
        maxOutputTokens: generateMaxOutputTokens(targetCount),
        reasoningEffort: settings.reasoningEffort,
        jsonMode: true,
        stream: false,
        timeoutMs: 90_000,
        signal: controller.signal,
      });

      const parsed = parseGeneratedQuestions(res.text, {
        subjectName: effectiveSubjectName,
        chapterName: selectedArticle ? selectedArticle.title : effectiveChapterName,
      });

      setQuestions(prev => [...parsed.questions, ...prev].slice(0, 20));
      setActiveIdx(0);
      setGenWarnings(parsed.warnings);
      setPanelOpen(false);
      showToast(`已生成 ${parsed.questions.length} 道临时练习题`);
    } catch (err: any) {
      if (err instanceof AiClientError && err.code === 'aborted') {
        showToast('已停止出题');
      } else if (err instanceof AiClientError) {
        setGenError({ message: err.message, hint: err.hint });
      } else {
        setGenError({ message: err?.message || 'AI 出题失败，请重试。' });
      }
    } finally {
      setGenerating(false);
      setGenPhase('');
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const handleImportSubmit = () => {
    setImportError('');
    try {
      const imported = parseSingleAiQuestionImport(importText);
      setQuestions(prev => [imported, ...prev].slice(0, 20));
      setActiveIdx(0);
      setImportText('');
      setPanelOpen(false);
      showToast('已导入单道临时题目');
    } catch (err: any) {
      setImportError(err?.message || '导入失败，请检查 JSON 格式。');
    }
  };

  const handleImportFile = async (e: Event) => {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    setImportError('');
    try {
      const text = await file.text();
      setImportText(text);
      const imported = parseSingleAiQuestionImport(text);
      setQuestions(prev => [imported, ...prev].slice(0, 20));
      setActiveIdx(0);
      setImportText('');
      setPanelOpen(false);
      showToast(`已导入单题：${file.name}`);
    } catch (err: any) {
      setImportError(err?.message || '文件解析失败');
    }
  };

  const handleExportCurrent = () => {
    if (!currentQuestion) return;
    const env = serializeSingleAiQuestion(currentQuestion);
    const safeName = currentQuestion.id.replace(/[^a-zA-Z0-9_-]/g, '');
    downloadJsonFile(env, `${safeName}.ai-question.json`);
    showToast(`已导出单题 JSON（${AI_SINGLE_QUESTION_FORMAT}）`);
  };

  const handleCopyCurrent = async () => {
    if (!currentQuestion) return;
    try {
      const env = serializeSingleAiQuestion(currentQuestion);
      await navigator.clipboard.writeText(JSON.stringify(env, null, 2));
      showToast('已复制单题 JSON 到剪贴板');
    } catch {
      showToast('剪贴板复制失败，请使用「导出本题」');
    }
  };

  const handleClearAll = () => {
    for (const q of questions) {
      void deleteInk(q.id);
    }
    clearTempAiQuestions();
    aiActiveTempQuestionIds.clear();
    setQuestions([]);
    setResponses({});
    setActiveIdx(0);
    setPanelOpen(true);
    setAiPanelOpen(false);
    showToast('已清空全部临时题目');
  };

  const handleSubmitCurrent = () => {
    if (!currentQuestion || currentResp.feedback) return;
    let userAnswer: string | string[];
    if (currentQuestion.type === 'multiple') {
      if (!currentResp.multiSelected.length) {
        showToast('请先选择至少一个选项');
        return;
      }
      userAnswer = currentResp.multiSelected;
    } else if (currentQuestion.type === 'fill') {
      const val = currentResp.fillValue.trim();
      if (!val) {
        showToast('请先输入答案');
        return;
      }
      userAnswer = val;
    } else if (currentQuestion.type === 'solution') {
      patchResponse(currentQuestion.id, prev => ({
        ...prev,
        feedback: { correct: null, showAnalysis: true },
      }));
      return;
    } else {
      if (!currentResp.selected) {
        showToast('请先选择一个选项');
        return;
      }
      userAnswer = currentResp.selected;
    }

    // In-memory grading only — NEVER calls recordAttempt or mutates study state / sync!
    const correct = judge(
      {
        type: currentQuestion.type,
        answer: currentQuestion.answer,
        acceptedAnswers: currentQuestion.acceptedAnswers,
      },
      userAnswer,
    );
    patchResponse(currentQuestion.id, prev => ({
      ...prev,
      feedback: { correct, showAnalysis: true },
    }));
  };

  const handleRevealUnanswered = () => {
    if (!currentQuestion) return;
    patchResponse(currentQuestion.id, prev => ({
      ...prev,
      feedback: { correct: null, showAnalysis: true, revealedUnanswered: true },
    }));
  };

  const handleSelfGradeTemp = (correct: boolean) => {
    if (!currentQuestion) return;
    patchResponse(currentQuestion.id, prev => ({
      ...prev,
      feedback: { correct, showAnalysis: true },
    }));
  };

  const handleRedoCurrent = () => {
    if (!currentQuestion) return;
    aiActiveTempQuestionIds.delete(currentQuestion.id);
    patchResponse(currentQuestion.id, () => EMPTY_RESPONSE);
    setAiPanelOpen(false);
  };

  const triggerAi = (mode: AiMode) => {
    if (!showAi || !currentQuestion) return;
    aiActiveTempQuestionIds.add(currentQuestion.id);
    aiSeqRef.current += 1;
    setAiPanelOpen(true);
    setAiTrigger({ mode, seq: aiSeqRef.current });
  };

  // Shape compatible with AiAssistantPanel (explicitly flagged answerOrigin: 'ai')
  const assistantQuestionPayload = useMemo(() => {
    if (!currentQuestion) return null;
    return {
      id: currentQuestion.id,
      type: currentQuestion.type,
      stem: currentQuestion.stem,
      options: currentQuestion.options,
      answer: currentQuestion.answer,
      acceptedAnswers: currentQuestion.acceptedAnswers,
      analysis: currentQuestion.analysis,
      answerOrigin: 'ai',
    };
  }, [currentQuestion]);

  const answerDisplay = currentQuestion
    ? Array.isArray(currentQuestion.answer)
      ? currentQuestion.answer.join('、')
      : currentQuestion.answer
    : '';

  return (
    <div class="space-y-5 md-enter">
      <PageHeader
        title="AI 出题"
        subtitle="生成临时练习题或导入单道题目，仅存于本地临时区，不写入主题库、学习统计与云端同步"
        actions={
          <Button variant="tonal" size="sm" onClick={() => setPanelOpen(v => !v)}>
            {panelOpen ? '收起出题/导入面板' : '出题 / 导入单题'}
          </Button>
        }
      />

      {/* Quick AI model & reasoning effort bar (when AI is ready) */}
      {showAi && (
        <div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-outline-variant/50 bg-surface-low/60 px-3.5 py-2 text-[12px]">
          <div class="flex flex-wrap items-center gap-2.5">
            <span class="inline-flex items-center gap-1 font-medium text-on-surface-variant">
              <Icon name="sparkle" size={14} class="text-primary" />
              AI 参数
            </span>
            <label class="inline-flex items-center gap-1.5 text-on-surface-variant">
              <span>模型</span>
              <select
                aria-label="出题页切换 AI 模型"
                disabled={generating}
                value={encodeModelRef(aiStatus.settings.defaultModel)}
                onChange={e => {
                  const nextRef = decodeModelRef((e.target as HTMLSelectElement).value);
                  if (nextRef) saveAiSettings({ ...aiStatus.settings, defaultModel: nextRef });
                }}
                class="h-7 max-w-[220px] rounded-full border border-outline-variant bg-surface-lowest px-2.5 font-mono text-[11.5px] text-on-surface outline-none focus:border-primary"
              >
                {usableModelGroups.map(group => (
                  <optgroup key={group.provider.id} label={group.provider.name}>
                    {group.models.map(m => (
                      <option key={`${group.provider.id}::${m.id}`} value={`${group.provider.id}::${m.id}`}>
                        {m.id}
                        {m.capabilities.includes('vision') ? ' [视觉]' : ''}
                        {m.capabilities.includes('reasoning') ? ' [推理]' : ''}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            {activeAiHasReasoning ? (
              <label class="inline-flex items-center gap-1.5 text-on-surface-variant">
                <span>思考强度</span>
                <select
                  aria-label="出题页切换思考强度"
                  disabled={generating}
                  value={aiStatus.settings.reasoningEffort}
                  onChange={e =>
                    saveAiSettings({
                      ...aiStatus.settings,
                      reasoningEffort: (e.target as HTMLSelectElement).value as AiReasoningEffort,
                    })
                  }
                  class="h-7 rounded-full border border-outline-variant bg-surface-lowest px-2.5 text-[11.5px] text-on-surface outline-none focus:border-primary"
                >
                  {AI_REASONING_EFFORT_OPTIONS.map(opt => (
                    <option key={opt.value} value={opt.value}>
                      {opt.shortLabel}
                      {opt.value !== 'default' && opt.value !== 'off' ? ` (${opt.value})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <span class="rounded-full bg-surface-container px-2.5 py-0.5 text-[11px] text-on-surface-variant">
                当前模型无思考强度参数
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => navigate('#/ai-settings')}
            class="text-[11.5px] font-medium text-primary hover:underline cursor-pointer"
          >
            AI设置
          </button>
        </div>
      )}

      {/* Generator & Single-Question Temp Import Panel */}
      {panelOpen && (
        <Card class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <SegmentedButton<PanelTab>
              ariaLabel="AI 出题或临时导入切换"
              value={panelTab}
              onChange={setPanelTab}
              options={[
                { value: 'generate', label: 'AI 生成新题', icon: 'sparkle' },
                { value: 'import', label: '临时导入单题', icon: 'upload' },
              ]}
            />
            {questions.length > 0 && (
              <span class="text-[12px] text-on-surface-variant">
                当前临时题组：{questions.length} 题
              </span>
            )}
          </div>

          {panelTab === 'generate' ? (
            !showAi ? (
              <div class="space-y-3 rounded-2xl border border-warning/40 bg-warning-container/35 p-4 text-[13px] text-on-warning-container">
                <p>尚未启用或配置可用的 AI 模型（或当前处于离线状态）。配置后即可按章节/知识卡/资料生成练习题，也可先切换至「临时导入单题」离线作答。</p>
                <Button variant="filled" size="sm" icon="tune" onClick={() => navigate('#/ai-settings')}>
                  前往 AI设置
                </Button>
              </div>
            ) : (
              <div class="space-y-4">
                <SegmentedButton<TopicSource>
                  ariaLabel="出题来源"
                  value={topicSource}
                  onChange={setTopicSource}
                  options={[
                    { value: 'chapter', label: '按章节 / 知识卡' },
                    { value: 'article', label: '按学习资料' },
                    { value: 'variation', label: '原题举一反三' },
                  ]}
                />

                {topicSource === 'chapter' && (
                  <div class="space-y-3 rounded-2xl border border-outline-variant/60 bg-surface-low/50 p-4">
                    <div class="grid gap-3 sm:grid-cols-3">
                      <label class="block space-y-1">
                        <span class="text-[12px] font-medium text-on-surface-variant">题库科目</span>
                        <select
                          aria-label="选择出题科目"
                          value={selectedSubject?.id || ''}
                          onChange={e => {
                            setSelectedSubjectId((e.target as HTMLSelectElement).value);
                            setSelectedChapterId('');
                          }}
                          class="h-9 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
                        >
                          {(bank.subjects ?? []).map((s: any) => (
                            <option key={s.id} value={s.id}>
                              {s.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label class="block space-y-1">
                        <span class="text-[12px] font-medium text-on-surface-variant">章节 / 小节</span>
                        <select
                          aria-label="选择出题章节"
                          value={selectedChapterId}
                          onChange={e => setSelectedChapterId((e.target as HTMLSelectElement).value)}
                          class="h-9 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
                        >
                          <option value="">整门科目综合</option>
                          {chapterOptions.map(ch => (
                            <option key={ch.id} value={ch.id}>
                              {ch.depth > 0 ? `  └ ${ch.name}` : ch.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label class="block space-y-1">
                        <span class="text-[12px] font-medium text-on-surface-variant">自定义学科（可选覆盖）</span>
                        <input
                          type="text"
                          value={customSubject}
                          placeholder="如 大学物理 / 操作系统 / 英语"
                          onInput={e => setCustomSubject((e.target as HTMLInputElement).value)}
                          class="h-9 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
                        />
                      </label>
                    </div>
                    <div class="flex flex-wrap items-center gap-4 text-[12px] text-on-surface-variant">
                      {matchedKnowledgeCard ? (
                        <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={includeKnowledgeCard}
                            onChange={e => setIncludeKnowledgeCard((e.target as HTMLInputElement).checked)}
                            class="accent-primary"
                          />
                          附带本节知识卡要点（推荐：{matchedKnowledgeCard.title}）
                        </label>
                      ) : (
                        <span>选择包含知识卡的小节可自动注入大纲要点</span>
                      )}
                      {chapterMistakeSamples.length > 0 && (
                        <label class="inline-flex items-center gap-1.5 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={includeMistakeSamples}
                            onChange={e => setIncludeMistakeSamples((e.target as HTMLInputElement).checked)}
                            class="accent-primary"
                          />
                          参考本章 {chapterMistakeSamples.length} 条近期错题薄弱点
                        </label>
                      )}
                    </div>
                  </div>
                )}

                {topicSource === 'article' && (
                  <div class="space-y-2 rounded-2xl border border-outline-variant/60 bg-surface-low/50 p-4">
                    <label class="block space-y-1">
                      <span class="text-[12px] font-medium text-on-surface-variant">选择学习资料</span>
                      {articlesLoading ? (
                        <p class="text-[13px] text-on-surface-variant">正在加载学习资料目录…</p>
                      ) : (
                        <select
                          aria-label="选择出题资料"
                          value={selectedArticleId}
                          onChange={e => setSelectedArticleId((e.target as HTMLSelectElement).value)}
                          class="h-9 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
                        >
                          {articles.length === 0 && <option value="">暂无可用学习资料</option>}
                          {articles.map(a => (
                            <option key={a.id} value={a.id}>
                              [{a.category || '资料'}] {a.title}
                            </option>
                          ))}
                        </select>
                      )}
                    </label>
                  </div>
                )}

                {topicSource === 'variation' && (
                  <div class="space-y-2 rounded-2xl border border-outline-variant/60 bg-surface-low/50 p-4">
                    {refLoading ? (
                      <p class="text-[13px] text-on-surface-variant">正在加载参考原题…</p>
                    ) : refError ? (
                      <p class="text-[13px] text-error">{refError}</p>
                    ) : refQuestion ? (
                      <div class="space-y-1.5 text-[13px]">
                        <div class="flex flex-wrap items-center gap-2">
                          <Chip tone="primary">参考原题</Chip>
                          <span class="font-mono text-[12px] text-on-surface-variant">{refQuestion.id}</span>
                        </div>
                        <p class="text-on-surface line-clamp-3">
                          {stripHtmlToPlainText(refQuestion.stem) || '（图片题，将按视觉/OCR 路由自动处理）'}
                        </p>
                      </div>
                    ) : (
                      <p class="text-[13px] text-on-surface-variant">
                        请从刷题页或错题本点击某道题的「举一反三」进入，或切换至「按章节 / 知识卡」模式自由出题。
                      </p>
                    )}
                  </div>
                )}

                {/* Parameters */}
                <div class="grid gap-3 sm:grid-cols-4">
                  <label class="block space-y-1">
                    <span class="text-[12px] font-medium text-on-surface-variant">题型</span>
                    <select
                      aria-label="出题题型"
                      value={questionType}
                      onChange={e => setQuestionType((e.target as HTMLSelectElement).value as AiQuestionType | 'mixed')}
                      class="h-9 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
                    >
                      <option value="single">单选题</option>
                      <option value="multiple">多选题</option>
                      <option value="fill">填空题</option>
                      <option value="solution">主观/解答题</option>
                      <option value="mixed">综合搭配</option>
                    </select>
                  </label>
                  <label class="block space-y-1">
                    <span class="text-[12px] font-medium text-on-surface-variant">难度</span>
                    <select
                      aria-label="出题难度"
                      value={difficulty}
                      onChange={e => setDifficulty((e.target as HTMLSelectElement).value as AiQuestionDifficulty)}
                      class="h-9 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
                    >
                      <option value="basic">基础</option>
                      <option value="standard">常规</option>
                      <option value="challenge">提高</option>
                    </select>
                  </label>
                  <label class="block space-y-1">
                    <span class="text-[12px] font-medium text-on-surface-variant">题量</span>
                    <select
                      aria-label="出题数量"
                      value={String(count)}
                      onChange={e => setCount(Number((e.target as HTMLSelectElement).value) || 1)}
                      class="h-9 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
                    >
                      {(topicSource === 'variation' ? [1, 2, 3] : [1, 2, 3, 4, 5]).map(n => (
                        <option key={n} value={String(n)}>
                          {n} 题
                        </option>
                      ))}
                    </select>
                  </label>
                  <label class="block space-y-1">
                    <span class="text-[12px] font-medium text-on-surface-variant">附加要求（可选）</span>
                    <input
                      type="text"
                      maxLength={400}
                      value={customNote}
                      placeholder="如 侧重边界条件 / 全英文"
                      onInput={e => setCustomNote((e.target as HTMLInputElement).value)}
                      class="h-9 w-full rounded-xl border border-outline-variant bg-surface-lowest px-3 text-[13px] text-on-surface outline-none focus:border-primary"
                    />
                  </label>
                </div>

                {genBlocked && (
                  <div class="space-y-2 rounded-2xl border border-warning/50 bg-warning-container/45 p-3.5 text-[13px] text-on-warning-container">
                    <p>{genBlocked}</p>
                    <Button variant="filled" size="sm" icon="tune" onClick={() => navigate('#/ai-settings')}>
                      前往 AI设置
                    </Button>
                  </div>
                )}

                {genError && (
                  <div class="rounded-2xl border border-error/50 bg-error-container/45 p-3.5 text-[13px] text-on-error-container space-y-1">
                    <div class="font-semibold">{genError.message}</div>
                    {genError.hint && <div class="text-[12px] opacity-90">{genError.hint}</div>}
                  </div>
                )}

                <div class="flex flex-wrap items-center gap-3">
                  <Button
                    variant="filled"
                    icon="sparkle"
                    disabled={
                      generating ||
                      (topicSource === 'variation' && !refQuestion) ||
                      (topicSource === 'article' && !selectedArticleId)
                    }
                    onClick={() => void runGeneration()}
                  >
                    {generating ? '生成中…' : `生成 ${count} 道练习题`}
                  </Button>
                  {generating && (
                    <Button variant="tonal" tone="danger" size="sm" onClick={() => abortRef.current?.abort()}>
                      停止生成
                    </Button>
                  )}
                  {genPhase && <span class="text-[12px] text-primary">{genPhase}</span>}
                </div>
              </div>
            )
          ) : (
            <div class="space-y-3">
              <p class="text-[13px] text-on-surface-variant">
                仅支持临时导入<strong>单道题目</strong>（<code class="font-mono text-[12px]">{AI_SINGLE_QUESTION_FORMAT}</code> JSON），不支持数组或批量题库导入；导入内容仅用于当前临时作答，不写入主题库或云端同步。
              </p>
              <div class="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={e => void handleImportFile(e)}
                  class="hidden"
                />
                <Button variant="tonal" size="sm" icon="upload" onClick={() => fileInputRef.current?.click()}>
                  选择单题 JSON 文件
                </Button>
              </div>
              <textarea
                value={importText}
                rows={6}
                placeholder='在此粘贴单道临时题 JSON（例如 {"format":"zhixing.ai-question.v1","question":{...}}）…'
                onInput={e => setImportText((e.target as HTMLTextAreaElement).value)}
                class="w-full resize-y rounded-2xl border border-outline-variant bg-surface-lowest px-3.5 py-2.5 font-mono text-[12.5px] leading-relaxed text-on-surface outline-none focus:border-primary"
              />
              {importError && (
                <div class="rounded-xl border border-error/50 bg-error-container/45 px-3.5 py-2 text-[13px] text-on-error-container">
                  {importError}
                </div>
              )}
              <Button variant="filled" size="sm" disabled={!importText.trim()} onClick={handleImportSubmit}>
                导入并开始作答
              </Button>
            </div>
          )}
        </Card>
      )}

      {genWarnings.length > 0 && (
        <div class="rounded-2xl border border-warning/40 bg-warning-container/35 px-4 py-2.5 text-[12.5px] text-on-warning-container">
          提示：{genWarnings.join('；')}
        </div>
      )}

      {/* Temporary Question Navigation Strip */}
      {questions.length > 0 && (
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-1.5">
            {questions.map((q, idx) => {
              const r = responses[q.id];
              const isCurrent = idx === activeIdx;
              const dotClass =
                r?.feedback?.correct === true
                  ? 'bg-success'
                  : r?.feedback?.correct === false
                    ? 'bg-error'
                    : r?.feedback?.revealedUnanswered
                      ? 'bg-warning'
                      : 'bg-outline-variant';
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setActiveIdx(idx)}
                  class={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-medium cursor-pointer transition-colors ${
                    isCurrent
                      ? 'border-primary bg-primary-container text-on-primary-container'
                      : 'border-outline-variant/70 bg-surface-lowest text-on-surface-variant hover:bg-surface-container'
                  }`}
                >
                  <span class={`h-2 w-2 rounded-full ${dotClass}`} />
                  <span>第 {idx + 1} 题</span>
                </button>
              );
            })}
          </div>
          <Button variant="text" tone="danger" size="sm" icon="delete" onClick={handleClearAll}>
            清空临时题组
          </Button>
        </div>
      )}

      {/* Answering Area (reuses PracticeSessionView UX, plus unanswered answer reveal & single export) */}
      {currentQuestion ? (
        <Card padding="lg" class="space-y-5">
          {/* Question header & actions */}
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-2">
              <Chip tone={currentQuestion.type === 'multiple' ? 'warning' : 'primary'}>
                {TYPE_LABELS[currentQuestion.type]}
              </Chip>
              <Chip>{DIFF_LABELS[currentQuestion.difficulty]}</Chip>
              <Chip tone="warning">
                {currentQuestion.origin === 'temp-import' ? '临时导入单题' : 'AI 生成 · 仅供参考'}
              </Chip>
              {currentQuestion.subjectName && (
                <span class="text-[12px] text-on-surface-variant">
                  {currentQuestion.subjectName}
                  {currentQuestion.chapterName ? ` · ${currentQuestion.chapterName}` : ''}
                </span>
              )}
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <Button variant="outlined" size="sm" icon="exportDownload" onClick={handleExportCurrent}>
                导出本题
              </Button>
              <Button variant="text" size="sm" onClick={() => void handleCopyCurrent()}>
                复制 JSON
              </Button>
              {showAi && (
                <Button
                  variant="tonal"
                  size="sm"
                  icon="sparkle"
                  disabled={generating}
                  onClick={() =>
                    void runGeneration({
                      source: 'variation',
                      referenceQuestion: currentQuestion,
                      subjectName: currentQuestion.subjectName,
                      chapterName: currentQuestion.chapterName,
                      count: 1,
                    })
                  }
                >
                  再出一道变式
                </Button>
              )}
            </div>
          </div>

          {currentQuestion.knowledgePoints?.length > 0 && (
            <div class="flex flex-wrap gap-1.5">
              {currentQuestion.knowledgePoints.map(kp => (
                <span
                  key={kp}
                  class="rounded-full bg-surface-container px-2.5 py-0.5 text-[11.5px] text-on-surface-variant"
                >
                  #{kp}
                </span>
              ))}
            </div>
          )}

          {currentQuestion.variationNote && (
            <div class="rounded-xl bg-primary-container/25 px-3.5 py-2 text-[12.5px] text-on-surface">
              <span class="font-semibold text-primary">变式说明：</span>
              {currentQuestion.variationNote}
            </div>
          )}

          {/* Stem (strictly SafeAiText — ZERO innerHTML) */}
          <div class="min-w-0 max-w-full overflow-x-auto">
            <SafeAiText
              text={currentQuestion.stem}
              katexReady={katexReady}
              class="text-[16px] leading-relaxed"
            />
          </div>

          {/* Options */}
          {Array.isArray(currentQuestion.options) && currentQuestion.options.length > 0 && (() => {
            const isMultiple = currentQuestion.type === 'multiple';
            return (
              <div class="space-y-2.5">
                {isMultiple && (
                  <div class="flex items-center justify-between gap-2 text-[12px] text-on-surface-variant">
                    <span>多选题 · 可选择多个选项</span>
                    {!currentResp.feedback && currentResp.multiSelected.length > 0 && (
                      <span class="font-medium text-primary tabular-nums">
                        已选 {currentResp.multiSelected.length} 项
                      </span>
                    )}
                  </div>
                )}
                <div
                  class="space-y-2.5"
                  role={isMultiple ? 'group' : 'radiogroup'}
                  aria-label="选项"
                >
                  {currentQuestion.options.map(opt => {
                    const isSelected = isMultiple
                      ? currentResp.multiSelected.includes(opt.id)
                      : currentResp.selected === opt.id;
                    const answerList = Array.isArray(currentQuestion.answer)
                      ? currentQuestion.answer
                      : [currentQuestion.answer];
                    const isRight = Boolean(currentResp.feedback && answerList.includes(opt.id));
                    const isWrong = Boolean(currentResp.feedback && isSelected && !isRight);

                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role={isMultiple ? 'checkbox' : 'radio'}
                        aria-checked={isSelected}
                        disabled={Boolean(currentResp.feedback)}
                        onClick={() => {
                          if (isMultiple) {
                            patchResponse(currentQuestion.id, prev => ({
                              ...prev,
                              multiSelected: prev.multiSelected.includes(opt.id)
                                ? prev.multiSelected.filter(v => v !== opt.id)
                                : [...prev.multiSelected, opt.id],
                            }));
                          } else {
                            patchResponse(currentQuestion.id, prev => ({ ...prev, selected: opt.id }));
                          }
                        }}
                        class={`md-press flex w-full items-start gap-3 rounded-2xl border px-4 py-3 text-left cursor-pointer disabled:cursor-default ${
                          isRight
                            ? 'border-success bg-success-container/60 text-on-success-container'
                            : isWrong
                              ? 'border-error bg-error-container/60 text-on-error-container'
                              : isSelected
                                ? 'border-primary bg-primary-container/60 text-on-primary-container'
                                : 'border-outline-variant/70 bg-surface-low/50 text-on-surface hover:bg-surface-container'
                        }`}
                      >
                        <span
                          class={`mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center text-[12px] font-semibold ${
                            isMultiple ? 'rounded-md border-2' : 'rounded-full'
                          } ${
                            isRight
                              ? `${isMultiple ? 'border-transparent ' : ''}bg-success text-on-success`
                              : isWrong
                                ? `${isMultiple ? 'border-transparent ' : ''}bg-error text-on-error`
                                : isSelected
                                  ? `${isMultiple ? 'border-transparent ' : ''}bg-primary text-on-primary`
                                  : isMultiple
                                    ? 'border-outline/60 bg-surface-lowest text-on-surface-variant'
                                    : 'bg-surface-highest text-on-surface-variant'
                          }`}
                        >
                          {opt.id}
                        </span>
                        <div class="min-w-0 flex-1 overflow-x-auto">
                          <SafeAiText text={opt.text} katexReady={katexReady} class="text-[15px]" />
                        </div>
                        {isMultiple && (
                          <span
                            aria-hidden="true"
                            class={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border-2 transition-colors ${
                              isRight
                                ? 'border-success bg-success text-on-success'
                                : isWrong
                                  ? 'border-error bg-error text-on-error'
                                  : isSelected
                                    ? 'border-primary bg-primary text-on-primary'
                                    : 'border-outline-variant bg-surface-lowest text-transparent'
                            }`}
                          >
                            {(isSelected || isRight) && <Icon name="check" size={13} />}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })()}

          {/* Fill Input */}
          {currentQuestion.type === 'fill' && (
            <label class="block">
              <span class="sr-only">输入答案</span>
              <input
                value={currentResp.fillValue}
                disabled={Boolean(currentResp.feedback)}
                placeholder="输入答案后按 Enter 或点击提交"
                onInput={e =>
                  patchResponse(currentQuestion.id, prev => ({
                    ...prev,
                    fillValue: (e.target as HTMLInputElement).value,
                  }))
                }
                onKeyDown={e => {
                  if (e.key === 'Enter') handleSubmitCurrent();
                }}
                class="h-11 w-full max-w-md rounded-xl border border-outline-variant bg-surface-lowest px-4 text-[15px] text-on-surface outline-none focus:border-primary"
              />
            </label>
          )}

          {/* Subjective / Solution Answering Area */}
          {currentQuestion.type === 'solution' && (
            <div class="space-y-3">
              <div class="flex flex-wrap items-center justify-between gap-2 text-[13px] text-on-surface-variant">
                <span class="font-medium text-on-surface">作答区 / 解题思路草稿</span>
                <div class="inline-flex rounded-full bg-surface-container p-0.5 text-[12px]">
                  <button
                    type="button"
                    onClick={() => setSolutionMode('text')}
                    class={`rounded-full px-3 py-1 font-medium cursor-pointer transition-colors ${
                      solutionMode === 'text'
                        ? 'bg-surface-lowest text-on-surface shadow-sm'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    文字作答
                  </button>
                  <button
                    type="button"
                    onClick={() => setSolutionMode('handwriting')}
                    class={`rounded-full px-3 py-1 font-medium cursor-pointer transition-colors ${
                      solutionMode === 'handwriting'
                        ? 'bg-surface-lowest text-on-surface shadow-sm'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    手写板
                  </button>
                </div>
              </div>

              {solutionMode === 'text' ? (
                <textarea
                  value={currentResp.solutionDraft}
                  rows={5}
                  placeholder="写下解题步骤、公式或论述要点（仅本地临时保留）…"
                  onInput={e =>
                    patchResponse(currentQuestion.id, prev => ({
                      ...prev,
                      solutionDraft: (e.target as HTMLTextAreaElement).value,
                    }))
                  }
                  class="w-full min-h-[120px] resize-y rounded-2xl border border-outline-variant bg-surface-lowest px-4 py-3 text-[15px] leading-relaxed text-on-surface outline-none focus:border-primary"
                />
              ) : (
                <Suspense
                  fallback={
                    <div class="flex h-[260px] items-center justify-center rounded-2xl border border-outline-variant/60 bg-surface-lowest text-[13px] text-on-surface-variant">
                      正在加载手写板…
                    </div>
                  }
                >
                  <HandwritingPad
                    questionId={currentQuestion.id}
                    height={280}
                    placeholder="支持触控笔压感、鼠标与触控书写"
                    onInkChange={setHasHandwriting}
                  />
                </Suspense>
              )}
            </div>
          )}

          {/* Optional Scratchpad for Objective / Fill */}
          {currentQuestion.type !== 'solution' && (
            <div class="space-y-2">
              <button
                type="button"
                onClick={() => setScratchpadOpen(v => !v)}
                aria-expanded={scratchpadOpen}
                class="inline-flex items-center gap-1.5 rounded-full bg-surface-container px-3 py-1 text-[12px] font-medium text-on-surface-variant hover:bg-surface-high hover:text-on-surface cursor-pointer transition-colors"
              >
                <span>{scratchpadOpen ? '收起草稿纸' : '打开草稿纸'}</span>
              </button>
              {scratchpadOpen && (
                <Suspense
                  fallback={
                    <div class="flex h-[220px] items-center justify-center rounded-2xl border border-outline-variant/60 bg-surface-lowest text-[13px] text-on-surface-variant">
                      正在加载手写板…
                    </div>
                  }
                >
                  <HandwritingPad
                    questionId={currentQuestion.id}
                    height={220}
                    placeholder="草稿纸：支持触控笔压感、鼠标与触控书写"
                    onInkChange={setHasHandwriting}
                  />
                </Suspense>
              )}
            </div>
          )}

          {/* Action Bar (with Unanswered Answer Reveal for ALL 4 types) */}
          <div class="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant/50 pt-3">
            <div class="flex items-center gap-2">
              <Button
                variant="outlined"
                size="sm"
                icon="arrowLeft"
                disabled={activeIdx === 0}
                onClick={() => setActiveIdx(i => Math.max(0, i - 1))}
              >
                上一题
              </Button>
              <label class="inline-flex items-center gap-1.5 px-2 text-[13px] text-on-surface-variant cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={currentResp.uncertain}
                  disabled={Boolean(currentResp.feedback)}
                  onChange={e =>
                    patchResponse(currentQuestion.id, prev => ({
                      ...prev,
                      uncertain: (e.target as HTMLInputElement).checked,
                    }))
                  }
                  class="accent-primary"
                />
                拿不准
              </label>
            </div>

            <div class="flex flex-wrap items-center gap-2">
              {showAi && !currentResp.feedback && (
                <Button variant="tonal" size="sm" icon="sparkle" onClick={() => triggerAi('hint')}>
                  给点提示
                </Button>
              )}
              {showAi && !currentResp.feedback && currentQuestion.type === 'solution' && (
                <Button variant="outlined" size="sm" icon="sparkle" onClick={() => triggerAi('grade')}>
                  AI 批改
                </Button>
              )}
              {!currentResp.feedback ? (
                <>
                  <Button variant="outlined" onClick={handleRevealUnanswered}>
                    查看答案与解析
                  </Button>
                  {currentQuestion.type !== 'solution' && (
                    <Button variant="filled" onClick={handleSubmitCurrent}>
                      提交答案
                    </Button>
                  )}
                </>
              ) : (
                <>
                  <Button variant="outlined" size="sm" icon="refresh" onClick={handleRedoCurrent}>
                    重做本题
                  </Button>
                  {activeIdx + 1 < questions.length && (
                    <Button
                      variant="filled"
                      icon="arrowRight"
                      onClick={() => setActiveIdx(i => Math.min(questions.length - 1, i + 1))}
                    >
                      下一题
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Feedback & Analysis (works for BOTH graded & unanswered reveal) */}
          {currentResp.feedback && (
            <div
              role="status"
              aria-live="polite"
              class={`space-y-3 rounded-2xl border p-4 md-enter ${
                currentResp.feedback.correct === true
                  ? 'border-success/50 bg-success-container/35'
                  : currentResp.feedback.correct === false
                    ? 'border-error/50 bg-error-container/35'
                    : 'border-outline-variant bg-surface-low'
              }`}
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="text-[15px] font-semibold">
                  {currentResp.feedback.correct === true
                    ? '回答正确（临时练习不计入主统计）'
                    : currentResp.feedback.correct === false
                      ? `回答有误 · 参考答案：${answerDisplay}`
                      : currentResp.feedback.revealedUnanswered
                        ? `参考答案（未作答展开）：${answerDisplay}`
                        : `对照参考解析自评 · 参考答案：${answerDisplay}`}
                </div>

                <div class="flex flex-wrap items-center gap-2">
                  {currentQuestion.type === 'solution' && currentResp.feedback.correct === null && (
                    <>
                      {showAi && (
                        <Button variant="outlined" size="sm" icon="sparkle" onClick={() => triggerAi('grade')}>
                          AI 批改
                        </Button>
                      )}
                      <Button variant="tonal" size="sm" onClick={() => handleSelfGradeTemp(true)}>
                        会做
                      </Button>
                      <Button variant="outlined" size="sm" onClick={() => handleSelfGradeTemp(false)}>
                        不会做
                      </Button>
                    </>
                  )}
                  {showAi && currentQuestion.type === 'fill' && currentResp.feedback.correct === false && (
                    <Button variant="tonal" size="sm" icon="sparkle" onClick={() => triggerAi('grade')}>
                      AI 等价复判
                    </Button>
                  )}
                  {showAi && currentResp.feedback.correct === false && (
                    <Button variant="outlined" size="sm" icon="sparkle" onClick={() => triggerAi('explain')}>
                      AI 错题解析
                    </Button>
                  )}
                  {showAi &&
                    (currentResp.feedback.correct === true || currentResp.feedback.revealedUnanswered) && (
                      <Button
                        variant={currentResp.uncertain ? 'filled' : 'tonal'}
                        size="sm"
                        icon="sparkle"
                        onClick={() => triggerAi('deepen')}
                      >
                        {currentResp.uncertain ? 'AI 详解（复盘拿不准）' : 'AI 详解 / 追问'}
                      </Button>
                    )}
                </div>
              </div>

              {currentQuestion.acceptedAnswers?.length ? (
                <div class="text-[12.5px] text-on-surface-variant">
                  其他可接受写法：{currentQuestion.acceptedAnswers.join(' / ')}
                </div>
              ) : null}

              <div class="border-t border-outline-variant/40 pt-3 space-y-1.5">
                <div class="text-[12px] font-semibold text-on-surface-variant">解析</div>
                <SafeAiText text={currentQuestion.analysis} katexReady={katexReady} />
              </div>

              {currentQuestion.derivation && (
                <details class="rounded-xl border border-outline-variant/50 bg-surface-lowest/70 px-3.5 py-2.5 text-[12.5px]">
                  <summary class="cursor-pointer font-medium text-on-surface-variant select-none">
                    查看 AI 内部验算过程（仅供参考）
                  </summary>
                  <div class="mt-2 border-t border-outline-variant/40 pt-2">
                    <SafeAiText text={currentQuestion.derivation} katexReady={katexReady} class="text-[13px]" />
                  </div>
                </details>
              )}
            </div>
          )}

          {/* Embedded AI Assistant Panel */}
          {showAi && aiPanelOpen && assistantQuestionPayload && (
            <Suspense
              fallback={
                <div class="rounded-2xl border border-outline-variant/60 bg-surface-low p-4 text-[13px] text-on-surface-variant">
                  正在加载 AI 助教面板…
                </div>
              }
            >
              <AiAssistantPanel
                question={assistantQuestionPayload}
                subjectName={currentQuestion.subjectName}
                chapterName={currentQuestion.chapterName}
                trigger={aiTrigger}
                userAnswer={
                  currentQuestion.type === 'multiple'
                    ? currentResp.multiSelected.join('、')
                    : currentQuestion.type === 'fill'
                      ? currentResp.fillValue
                      : currentQuestion.type === 'solution'
                        ? currentResp.solutionDraft
                        : currentResp.selected
                }
                solutionDraft={currentResp.solutionDraft}
                uncertain={currentResp.uncertain}
                hasHandwriting={hasHandwriting}
                isSolutionHandwritingMode={currentQuestion.type === 'solution' && solutionMode === 'handwriting'}
                canSelfGrade={currentQuestion.type === 'solution' && (!currentResp.feedback || currentResp.feedback.correct === null)}
                onApplySelfGrade={handleSelfGradeTemp}
                onNavigateSettings={() => navigate('#/ai-settings')}
                onClose={() => setAiPanelOpen(false)}
              />
            </Suspense>
          )}
        </Card>
      ) : (
        !panelOpen && (
          <Card>
            <div class="py-10 text-center space-y-3">
              <p class="text-[14px] text-on-surface-variant">当前暂无临时题目，请展开上方出题或导入面板。</p>
              <Button variant="tonal" size="sm" onClick={() => setPanelOpen(true)}>
                打开出题 / 导入面板
              </Button>
            </div>
          </Card>
        )
      )}
    </div>
  );
}
