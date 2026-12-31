import { resolveSubjectTextbooks, type SubjectMeta } from '@/domain/bank';
import { buildPracticePath } from '@/domain/practice';
import { Icon } from '@/design-system/Icon';

interface PracticeBreadcrumbProps {
  subject: SubjectMeta | undefined | null;
  textbookId: string;
  focusedChapter?: { id: string; name: string } | null;
  focusedSectionId?: string;
  focusedQuestion?: { id: string; sourceLabel?: string } | null;
  questionPosition?: { index: number; total: number } | null;
  navigate: (href: string) => void;
}

export function PracticeBreadcrumb({
  subject,
  textbookId,
  focusedChapter,
  focusedSectionId,
  focusedQuestion,
  questionPosition,
  navigate,
}: PracticeBreadcrumbProps) {
  if (!subject) return null;
  const textbook = resolveSubjectTextbooks(subject).find(tb => tb.id === textbookId);

  const items: Array<{ label: string; href?: string; current?: boolean }> = [
    { label: '刷题', href: '#/practice' },
    {
      label: subject.name,
      href: textbook || focusedChapter || focusedQuestion
        ? buildPracticePath({ subjectId: subject.id })
        : undefined,
      current: !textbook && !focusedChapter && !focusedQuestion,
    },
  ];

  if (textbook) {
    items.push({
      label: textbook.shortName || textbook.name,
      href: focusedChapter || focusedQuestion
        ? buildPracticePath({ subjectId: subject.id, textbookId })
        : undefined,
      current: !focusedChapter && !focusedQuestion,
    });
  }

  if (focusedChapter) {
    items.push({
      label: focusedChapter.name,
      href: focusedQuestion
        ? buildPracticePath({
            subjectId: subject.id,
            textbookId,
            focusedChapterId: focusedChapter.id,
            sectionId: focusedSectionId || undefined,
          })
        : undefined,
      current: !focusedQuestion,
    });
  }

  if (focusedQuestion) {
    const qLabel = questionPosition
      ? `第 ${questionPosition.index + 1} / ${questionPosition.total} 题`
      : focusedQuestion.sourceLabel || '题目';
    items.push({
      label: qLabel,
      current: true,
    });
  }

  return (
    <nav aria-label="练习路径" class="flex flex-wrap items-center gap-1 text-[12.5px] text-on-surface-variant">
      {items.map((item, idx) => (
        <span key={`${idx}-${item.label}`} class="inline-flex items-center gap-1 min-w-0">
          {idx > 0 && <Icon name="chevronDown" size={14} class="-rotate-90 opacity-50 shrink-0" aria-hidden="true" />}
          {item.href && !item.current ? (
            <button
              type="button"
              onClick={() => navigate(item.href!)}
              class="truncate max-w-[140px] sm:max-w-[200px] rounded-md px-1.5 py-0.5 hover:bg-surface-container hover:text-on-surface transition-colors cursor-pointer"
            >
              {item.label}
            </button>
          ) : (
            <span
              aria-current={item.current ? 'page' : undefined}
              class="truncate max-w-[160px] sm:max-w-[220px] px-1.5 py-0.5 font-medium text-on-surface"
            >
              {item.label}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}
