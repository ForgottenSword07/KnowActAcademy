import { useEffect, useState } from 'preact/hooks';
import { QUESTION_TYPE_LABELS } from '@/domain/practice';
import { loadQuestionContent, loadedQuestion } from '@/infra/question-content';
import {
  Button,
  Chip,
  ChoiceOptionList,
  CircularProgress,
  Dialog,
  IconButton,
  questionTypeChipTone,
} from '@/design-system/components';
import { RichHtml } from '@/shared/RichHtml';

const DIFFICULTY_LABELS: Record<string, string> = {
  easy: '简单',
  medium: '中等',
  hard: '较难',
};

const OPTION_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

export interface QuestionPreviewDialogProps {
  bank: any;
  questionMeta: any | null;
  isFavorite: boolean;
  onClose: () => void;
  onToggleFavorite: (questionId: string) => void;
  onPracticeSingle: (questionMeta: any) => void;
}

export function QuestionPreviewDialog({
  bank,
  questionMeta,
  isFavorite,
  onClose,
  onToggleFavorite,
  onPracticeSingle,
}: QuestionPreviewDialogProps) {
  const [question, setQuestion] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!questionMeta) {
      setQuestion(null);
      setError('');
      setLoading(false);
      return;
    }
    const cached = loadedQuestion(bank, questionMeta.id);
    if (cached) {
      setQuestion(cached);
      setError('');
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    loadQuestionContent(bank, [questionMeta.id])
      .then(() => {
        if (!cancelled) setQuestion(loadedQuestion(bank, questionMeta.id) ?? null);
      })
      .catch((err: any) => {
        if (!cancelled) setError(err?.message || '题目加载失败');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bank, questionMeta?.id]);

  return (
    <Dialog
      open={Boolean(questionMeta)}
      title={questionMeta?.sourceLabel || '题目预览'}
      onClose={onClose}
    >
      {loading ? (
        <div class="flex flex-col items-center justify-center gap-3 py-8 text-[14px] text-on-surface-variant">
          <CircularProgress size={24} label="正在加载题目内容" />
          <span>正在加载题目内容…</span>
        </div>
      ) : error ? (
        <p class="py-4 text-[14px] text-error">{error}</p>
      ) : question ? (
        <div class="space-y-4" data-question-id={question.id}>
          <div class="flex flex-wrap items-center gap-2">
            <Chip tone={questionTypeChipTone(question.type)}>
              {QUESTION_TYPE_LABELS[question.type] || question.type}
            </Chip>
            {question.difficulty && (
              <Chip>{DIFFICULTY_LABELS[question.difficulty] || question.difficulty}</Chip>
            )}
          </div>

          <div class="overflow-x-auto text-[15px] leading-relaxed text-on-surface">
            <RichHtml html={question.stem} />
          </div>

          {Array.isArray(question.options) && question.options.length > 0 && (
            <ChoiceOptionList
              preview
              mode={question.type === 'multiple' ? 'multiple' : 'single'}
              options={question.options.map((opt: any, i: number) => {
                const value = opt.id ?? opt.label ?? OPTION_KEYS[i] ?? String(i);
                return {
                  value,
                  label: OPTION_KEYS[i] ?? opt.id ?? value,
                  content: <RichHtml html={opt.text} class="text-[14px]" mathMode="option" />,
                };
              })}
              selectedValues={[]}
            />
          )}

          <div class="flex flex-wrap items-center justify-end gap-2 border-t border-outline-variant/50 pt-3">
            <IconButton
              icon={isFavorite ? 'bookmarkFill' : 'bookmark'}
              label={isFavorite ? `取消收藏 ${questionMeta?.sourceLabel || question.id}` : `收藏 ${questionMeta?.sourceLabel || question.id}`}
              active={isFavorite}
              pressed={isFavorite}
              size={18}
              class="!h-9 !w-9"
              onClick={() => onToggleFavorite(question.id)}
            />
            <Button variant="outlined" size="sm" onClick={onClose}>
              关闭
            </Button>
            <Button
              variant="filled"
              size="sm"
              icon="play"
              onClick={() => {
                const target = questionMeta;
                onClose();
                if (target) onPracticeSingle(target);
              }}
            >
              立即练习此题
            </Button>
          </div>
        </div>
      ) : (
        <p class="py-6 text-center text-[14px] text-on-surface-variant">未找到题目内容。</p>
      )}
    </Dialog>
  );
}
