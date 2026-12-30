import { useEffect, useRef, useState } from 'preact/hooks';
import { resolveAppURL } from '@/infra/app-base';
import { loadMath, renderMathIn } from '@/infra/resources';
import { Button, Card, Chip, PageHeader } from '@/design-system/components';
import { showToast } from '@/state/store';

interface LinearChapter {
  title: string;
  number: number;
  keys: string[];
}

interface LinearBlank {
  id: string;
  order: number;
  layout?: { kind?: string; row?: number; col?: number; index?: number };
}

interface LinearQuestion {
  question_key: string;
  seed: string;
  title: string;
  blanks: LinearBlank[];
}

interface LinearGradeField {
  id: string;
  correct: boolean;
  expected?: string;
}

interface LinearGrade {
  result: {
    all_correct: boolean;
    correct_count: number;
    total_fields: number;
    fields: LinearGradeField[];
  };
  solution?: string;
}

interface LinearItem {
  question: LinearQuestion;
  chapter: LinearChapter;
  answers: Record<string, string>;
  grade?: LinearGrade;
  reference?: LinearGrade;
  showReference?: boolean;
}

function createLinearEngine() {
  let worker: Worker | undefined;
  return async (request: Record<string, any>): Promise<any> => {
    worker ??= new Worker(resolveAppURL('./linear-engine/worker.mjs'), { type: 'module' });
    const target = worker;
    return new Promise((resolve, reject) => {
      const { port1, port2 } = new MessageChannel();
      const cleanup = () => {
        clearTimeout(timer);
        target.removeEventListener('error', unavailable);
        port1.close();
      };
      const unavailable = (event?: Event) => {
        event?.preventDefault();
        cleanup();
        target.terminate();
        if (worker === target) worker = undefined;
        reject(new Error('暂时无法加载线代练习引擎，请重试。'));
      };
      const timer = setTimeout(() => unavailable(), 30000);
      target.addEventListener('error', unavailable);
      port1.onmessage = ({ data }) => {
        if (data.unavailable) return unavailable();
        cleanup();
        if (data.error) reject(new Error(data.error));
        else resolve(data.value);
      };
      target.postMessage(request, [port2]);
    });
  };
}

function numberedTitle(question: LinearQuestion): string {
  const numbers = new Map(question.blanks.map(blank => [blank.id, blank.order]));
  let mathEnd = '';
  const delimiters: Record<string, string> = { '$': '$', '$$': '$$', '\\(': '\\)', '\\[': '\\]' };
  return question.title.replace(/\{\{blank:([^}]+)\}\}|\$\$?|\\[()[\]]/g, (token, id) => {
    if (id) {
      const number = numbers.get(id) ?? '?';
      return mathEnd ? '\\boxed{' + number + '}' : '〔' + number + '〕';
    }
    if (token === mathEnd) mathEnd = '';
    else if (!mathEnd) mathEnd = delimiters[token] ?? '';
    return token;
  });
}

function MathText({ text, class: className = '' }: { text: string; class?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.textContent = text;
    let cancelled = false;
    loadMath()
      .then(() => {
        if (!cancelled && el.isConnected) renderMathIn(el);
      })
      .catch(() => {
        /* KaTeX optional */
      });
    return () => {
      cancelled = true;
    };
  }, [text]);
  return <div ref={ref} class={`rich-content ${className}`} />;
}

export default function LinearPracticePage() {
  const engineRef = useRef<ReturnType<typeof createLinearEngine> | null>(null);
  if (!engineRef.current) engineRef.current = createLinearEngine();

  const [catalog, setCatalog] = useState<LinearChapter[] | null>(null);
  const [chapterNum, setChapterNum] = useState(0);
  const [items, setItems] = useState<LinearItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const loadCatalog = async () => {
    setBusy(true);
    setError('');
    try {
      const data = await engineRef.current!({ action: 'catalog' });
      setCatalog(data);
    } catch (err: any) {
      setError(err?.message || '无法加载线代题型目录');
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void loadCatalog();
  }, []);

  const rollQuestions = async () => {
    if (!catalog || busy) return;
    setBusy(true);
    setError('');
    try {
      const selected = catalog.filter(c => !chapterNum || c.number === chapterNum);
      const templates = selected.flatMap(ch => ch.keys.map(key => ({ ch, key })));
      const next: LinearItem[] = [];
      while (templates.length) {
        const idx = Math.floor(Math.random() * templates.length);
        const [{ ch, key }] = templates.splice(idx, 1);
        const seed = crypto.getRandomValues(new Uint32Array(4)).join('-');
        const question = await engineRef.current!({ action: 'roll', key, seed });
        next.push({ question, chapter: ch, answers: {} });
      }
      setItems(next);
    } catch (err: any) {
      setError(err?.message || '出题失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  const updateAnswer = (index: number, blankId: string, value: string) => {
    setItems(prev =>
      prev.map((item, i) => (i === index ? { ...item, answers: { ...item.answers, [blankId]: value } } : item)),
    );
  };

  const submitItem = async (index: number) => {
    const item = items[index];
    if (!item || busy || item.grade) return;
    if (!Object.values(item.answers).some(v => String(v || '').trim())) {
      showToast('请先填写至少一空');
      return;
    }
    setBusy(true);
    try {
      const grade: LinearGrade = await engineRef.current!({
        action: 'grade',
        key: item.question.question_key,
        seed: item.question.seed,
        answers: item.answers,
      });
      setItems(prev =>
        prev.map((it, i) => (i === index ? { ...it, grade, reference: grade, showReference: true } : it)),
      );
    } catch (err: any) {
      showToast(err?.message || '判分失败');
    } finally {
      setBusy(false);
    }
  };

  const toggleReference = async (index: number) => {
    const item = items[index];
    if (!item || busy) return;
    if (item.reference) {
      setItems(prev => prev.map((it, i) => (i === index ? { ...it, showReference: !it.showReference } : it)));
      return;
    }
    setBusy(true);
    try {
      const reference: LinearGrade = await engineRef.current!({
        action: 'grade',
        key: item.question.question_key,
        seed: item.question.seed,
        answers: {},
      });
      setItems(prev => prev.map((it, i) => (i === index ? { ...it, reference, showReference: true } : it)));
    } catch (err: any) {
      showToast(err?.message || '获取解析失败');
    } finally {
      setBusy(false);
    }
  };

  const totalKeys = catalog?.reduce((sum, ch) => sum + ch.keys.length, 0) ?? 0;

  return (
    <div class="space-y-6 md-enter">
      <PageHeader
        title="线代随机练习"
        info={{
          title: '填写规范与引擎说明',
          content: (
            <div class="space-y-2.5">
              <p>按题面编号填写，每空一个数。支持整数、分数（如 -3/2）和小数。</p>
              <p>
                题型与判题来自{' '}
                <a href="https://github.com/neumathe/la-dsl" target="_blank" rel="noopener noreferrer" class="text-primary hover:underline">
                  NEUMathe la-dsl
                </a>{' '}
                ·{' '}
                <a href={resolveAppURL('./linear-engine/LICENSE-la-dsl.txt')} target="_blank" rel="noopener noreferrer" class="text-primary hover:underline">
                  MIT 许可
                </a>
              </p>
            </div>
          ),
        }}
      />

      <Card tone="low" class="space-y-4">
        {catalog ? (
          <div class="flex flex-wrap items-center gap-3">
            <label class="flex items-center gap-2 text-[14px] text-on-surface-variant">
              练习章节
              <select
                value={String(chapterNum)}
                disabled={busy}
                onChange={e => setChapterNum(Number((e.target as HTMLSelectElement).value))}
                class="h-10 rounded-full border border-outline-variant bg-surface-lowest px-4 text-[14px] text-on-surface outline-none focus:border-primary"
              >
                <option value="0">全部章节（{totalKeys} 种）</option>
                {catalog.map(ch => (
                  <option key={ch.number} value={String(ch.number)}>
                    第 {ch.number} 章 {ch.title}（{ch.keys.length} 种）
                  </option>
                ))}
              </select>
            </label>
            <Button variant="filled" icon="refresh" disabled={busy} onClick={() => void rollQuestions()}>
              {items.length ? '重新出题' : '随机出题'}
            </Button>
          </div>
        ) : busy ? (
          <p class="text-[14px] text-on-surface-variant">正在加载 Go WASM 线代引擎…</p>
        ) : (
          <Button variant="outlined" onClick={() => void loadCatalog()}>
            重新加载引擎
          </Button>
        )}
        {error && (
          <p role="alert" class="text-[13px] text-error">
            {error}
          </p>
        )}
      </Card>

      {items.map((item, idx) => {
        const gradedMap = new Map(item.grade?.result.fields.map(f => [f.id, f]) ?? []);
        const refMap = new Map(item.reference?.result.fields.map(f => [f.id, f.expected]) ?? []);
        return (
          <Card key={`${item.question.question_key}-${item.question.seed}`} class="space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="text-[16px] font-semibold">
                第 {idx + 1} 题 · {item.chapter.title}
              </h2>
              {item.grade && (
                <Chip tone={item.grade.result.all_correct ? 'success' : 'warning'}>
                  {item.grade.result.all_correct
                    ? '全部答对'
                    : `答对 ${item.grade.result.correct_count} / ${item.grade.result.total_fields} 空`}
                </Chip>
              )}
            </div>

            <MathText text={numberedTitle(item.question)} class="text-[15px] leading-relaxed" />

            <div class="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
              {item.question.blanks.map(blank => {
                const pos =
                  blank.layout?.kind === 'matrix_cell'
                    ? ` · ${blank.layout.row} 行 ${blank.layout.col} 列`
                    : blank.layout?.kind === 'vector_component'
                      ? ` · 分量 ${blank.layout.index}`
                      : '';
                const g = gradedMap.get(blank.id);
                return (
                  <label key={blank.id} class="flex flex-col gap-1 text-[12px] text-on-surface-variant">
                    <span>
                      第 {blank.order} 空{pos}
                    </span>
                    <input
                      value={item.answers[blank.id] ?? ''}
                      readOnly={!!item.grade}
                      autoComplete="off"
                      spellcheck={false}
                      onInput={e => updateAnswer(idx, blank.id, (e.target as HTMLInputElement).value)}
                      class={`h-10 rounded-xl border px-3 text-[14px] text-on-surface outline-none focus:border-primary ${
                        g
                          ? g.correct
                            ? 'border-success bg-success-container/30'
                            : 'border-error bg-error-container/30'
                          : 'border-outline-variant bg-surface-lowest'
                      }`}
                    />
                    {g && (
                      <small class={g.correct ? 'text-success' : 'text-error'}>
                        {g.correct ? '正确' : item.answers[blank.id]?.trim() ? '错误' : '未作答'}
                      </small>
                    )}
                  </label>
                );
              })}
            </div>

            <div class="flex flex-wrap gap-2 pt-2 border-t border-outline-variant/50">
              {!item.grade && (
                <Button variant="filled" size="sm" disabled={busy} onClick={() => void submitItem(idx)}>
                  提交答案
                </Button>
              )}
              <Button variant="outlined" size="sm" disabled={busy} onClick={() => void toggleReference(idx)}>
                {item.showReference ? '收起答案和解析' : '查看答案和解析'}
              </Button>
            </div>

            {item.showReference && item.reference && (
              <div class="rounded-2xl bg-surface-low border border-outline-variant/50 p-4 space-y-2 text-[14px]">
                <div class="font-semibold text-on-surface">
                  参考答案：
                  {item.question.blanks.map(b => `第 ${b.order} 空 ${refMap.get(b.id) ?? ''}`).join('，')}
                </div>
                {item.reference.solution && <MathText text={item.reference.solution} class="text-on-surface-variant" />}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
