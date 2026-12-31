import type { ComponentChildren } from 'preact';
import { Icon } from './Icon';

export interface ChoiceOptionItem {
  value: string;
  label: string;
  content: ComponentChildren;
}

export interface ChoiceOptionListProps {
  mode: 'single' | 'multiple';
  modeLabel?: string;
  options: ChoiceOptionItem[];
  selectedValues: string[];
  correctValues?: string[];
  graded?: boolean;
  disabled?: boolean;
  preview?: boolean;
  onSelect?: (value: string) => void;
  ariaLabel?: string;
  showHint?: boolean;
}

export function ChoiceOptionList({
  mode,
  modeLabel,
  options,
  selectedValues,
  correctValues = [],
  graded = false,
  disabled = false,
  preview = false,
  onSelect,
  ariaLabel = '选项',
  showHint = false,
}: ChoiceOptionListProps) {
  const isMultiple = mode === 'multiple';
  const labelText = modeLabel || (isMultiple ? '多选题' : '单选题');
  const isInteractive = !preview;
  const isDisabled = disabled || graded;

  return (
    <div class="space-y-2.5">
      {showHint && !preview && (
        <div class="flex min-h-5 items-center justify-between gap-2 text-[12px] text-on-surface-variant">
          <span class="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              class={`inline-block h-3 w-3 shrink-0 border-[1.75px] ${
                isMultiple ? 'rounded-[3px] border-tertiary' : 'rounded-full border-primary'
              }`}
            />
            <span>
              {labelText} · {isMultiple ? '可选择多项' : '请选择 1 项'}
            </span>
          </span>
          {isMultiple && !graded && (
            <span
              class={`tabular-nums ${
                selectedValues.length > 0 ? 'font-medium text-primary' : 'text-on-surface-variant/80'
              }`}
            >
              {selectedValues.length > 0 ? `已选 ${selectedValues.length} 项` : '尚未选择'}
            </span>
          )}
        </div>
      )}

      <div
        class="space-y-2.5"
        role={preview ? undefined : isMultiple ? 'group' : 'radiogroup'}
        aria-label={ariaLabel}
      >
        {options.map(opt => {
          const isSelected = selectedValues.includes(opt.value);
          const isRight = Boolean(graded && correctValues.includes(opt.value));
          const isWrong = Boolean(graded && isSelected && !isRight);
          const isMissed = Boolean(graded && isRight && !isSelected);

          const rowTone = isRight && isSelected
            ? 'border-success bg-success-container/60 text-on-success-container'
            : isMissed
              ? 'border-success border-dashed bg-success-container/35 text-on-success-container'
              : isWrong
                ? 'border-error bg-error-container/60 text-on-error-container'
                : graded
                  ? 'border-outline-variant/50 bg-surface-low/40 text-on-surface-variant opacity-80'
                  : isSelected
                    ? 'border-primary bg-primary-container/50 text-on-primary-container'
                    : isInteractive
                      ? 'border-outline-variant/80 bg-surface-low/60 text-on-surface hover:bg-surface-container hover:border-outline/60'
                      : 'border-outline-variant/70 bg-surface-low/50 text-on-surface';

          const indicatorShape = isMultiple ? 'rounded-[4px]' : 'rounded-full';
          const indicatorTone = isRight && isSelected
            ? 'border-success bg-success text-on-success'
            : isMissed
              ? 'border-success bg-surface-lowest text-success'
              : isWrong
                ? 'border-error bg-error text-on-error'
                : isSelected
                  ? isMultiple
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-primary bg-surface-lowest'
                  : preview
                    ? 'border-outline/75 bg-surface-lowest/70'
                    : 'border-outline bg-surface-lowest/70';

          const keyTone = isRight || isWrong
            ? 'font-bold'
            : isSelected
              ? 'font-bold text-on-primary-container'
              : 'font-semibold text-on-surface-variant';

          const resultTag = isRight && isSelected
            ? { text: '正确', cls: 'bg-success/15 text-on-success-container' }
            : isMissed
              ? {
                  text: selectedValues.length > 0 && isMultiple ? '漏选' : '正确答案',
                  cls: 'bg-success/15 text-on-success-container',
                }
              : isWrong
                ? { text: '误选', cls: 'bg-error/15 text-on-error-container' }
                : null;

          const inner = (
            <>
              <span
                aria-hidden="true"
                class={`mt-[2px] inline-flex h-5 w-5 shrink-0 items-center justify-center border-2 transition-colors duration-200 ${indicatorShape} ${indicatorTone}`}
              >
                {isWrong ? (
                  <Icon name="close" size={13} class="md-check-pop" />
                ) : isRight || (isSelected && isMultiple) ? (
                  <Icon name="check" size={13} class="md-check-pop" />
                ) : isSelected && !isMultiple ? (
                  <span class="md-check-pop h-2.5 w-2.5 rounded-full bg-primary" />
                ) : null}
              </span>
              <span class={`w-5 shrink-0 text-[14px] leading-6 tabular-nums ${keyTone}`}>
                {opt.label}.
              </span>
              <div class="min-w-0 flex-1 overflow-x-auto text-[15px] leading-relaxed">{opt.content}</div>
              {resultTag && (
                <span class={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${resultTag.cls}`}>
                  {resultTag.text}
                </span>
              )}
            </>
          );

          if (preview) {
            return (
              <div
                key={opt.value}
                class={`flex min-h-[48px] w-full items-start gap-3 rounded-2xl border px-4 py-3 text-left ${rowTone}`}
              >
                {inner}
              </div>
            );
          }

          return (
            <button
              key={opt.value}
              type="button"
              role={isMultiple ? 'checkbox' : 'radio'}
              aria-checked={isSelected}
              disabled={isDisabled}
              onClick={() => onSelect?.(opt.value)}
              class={`md-press flex min-h-[48px] w-full items-start gap-3 rounded-2xl border px-4 py-3 text-left cursor-pointer disabled:cursor-default ${rowTone}`}
            >
              {inner}
            </button>
          );
        })}
      </div>
    </div>
  );
}
