import { useEffect, useState } from 'preact/hooks';
import {
  DEFAULT_TIME_LIMIT_MINUTES,
  MAX_TIME_LIMIT_MINUTES,
  MIN_TIME_LIMIT_MINUTES,
  normalizeTimeLimitMinutes,
} from '@/domain/practice-options';
import { Icon } from './Icon';

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}

function ToggleSwitch({ checked, onChange, label, disabled = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      class={`md-press inline-flex items-center gap-2 rounded-full border px-2.5 py-1.5 text-[12.5px] font-medium cursor-pointer transition-colors disabled:opacity-45 disabled:cursor-not-allowed ${
        checked
          ? 'border-primary bg-primary-container/70 text-on-primary-container'
          : 'border-outline-variant/70 bg-surface-lowest text-on-surface-variant hover:bg-surface-container'
      }`}
    >
      <span
        aria-hidden="true"
        class={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors duration-200 ${
          checked ? 'bg-primary' : 'bg-outline-variant'
        }`}
      >
        <span
          class={`inline-block h-3 w-3 rounded-full bg-surface-lowest shadow-sm transition-transform duration-200 ease-[var(--md-motion-spring)] ${
            checked ? 'translate-x-[15px]' : 'translate-x-[2px]'
          }`}
        />
      </span>
      <span>{label}</span>
    </button>
  );
}

export interface PracticeSettingsControlsProps {
  timeLimitMinutes?: number;
  onTimeLimitChange: (minutes: number | undefined) => void;
  aiDisabled: boolean;
  onAiDisabledChange: (disabled: boolean) => void;
  disabled?: boolean;
}

export function PracticeSettingsControls({
  timeLimitMinutes,
  onTimeLimitChange,
  aiDisabled,
  onAiDisabledChange,
  disabled = false,
}: PracticeSettingsControlsProps) {
  const timed = Boolean(timeLimitMinutes);
  const [draft, setDraft] = useState(String(timeLimitMinutes ?? DEFAULT_TIME_LIMIT_MINUTES));

  useEffect(() => {
    setDraft(String(timeLimitMinutes ?? DEFAULT_TIME_LIMIT_MINUTES));
  }, [timeLimitMinutes]);

  const commitMinutes = () => {
    const parsed = normalizeTimeLimitMinutes(draft);
    if (!parsed) {
      setDraft(String(timeLimitMinutes ?? DEFAULT_TIME_LIMIT_MINUTES));
      return;
    }
    if (parsed !== timeLimitMinutes) onTimeLimitChange(parsed);
  };

  return (
    <div class="flex flex-wrap items-center gap-2" role="group" aria-label="练习选项">
      <ToggleSwitch
        checked={timed}
        onChange={next => onTimeLimitChange(next ? timeLimitMinutes ?? DEFAULT_TIME_LIMIT_MINUTES : undefined)}
        label="限时"
        disabled={disabled}
      />
      {timed && (
        <label class="md-fade-in inline-flex items-center gap-1.5 text-[12px] text-on-surface-variant">
          <Icon name="clock" size={15} />
          <input
            type="number"
            min={MIN_TIME_LIMIT_MINUTES}
            max={MAX_TIME_LIMIT_MINUTES}
            step="1"
            inputMode="numeric"
            aria-label="限时时长（分钟）"
            value={draft}
            disabled={disabled}
            onInput={e => setDraft((e.target as HTMLInputElement).value)}
            onBlur={commitMinutes}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitMinutes();
              }
            }}
            class="h-8 w-16 rounded-full border border-outline-variant bg-surface-lowest px-3 text-center text-[12.5px] text-on-surface outline-none focus:border-primary disabled:opacity-45"
          />
          <span>分钟</span>
        </label>
      )}
      <ToggleSwitch
        checked={aiDisabled}
        onChange={onAiDisabledChange}
        label="禁用 AI"
        disabled={disabled}
      />
    </div>
  );
}
