export type GpaPolicyId = 'neu' | 'jnu';

export interface GpaPolicySource {
  label: string;
  url?: string;
}

export interface GpaHonorsThreshold {
  label: string;
  minGpa: number;
}

export interface GpaPolicy {
  id: GpaPolicyId;
  name: string;
  subtitle: string;
  precision: 2 | 4;
  rounding: 'half-up' | 'truncate';
  grades: Record<string, Record<string, number>>;
  gradeLabels?: Record<string, Record<string, string>>;
  rules: string[];
  source: GpaPolicySource;
  honorsThresholds?: GpaHonorsThreshold[];
}

const FIVE_LEVEL_GRADES: Record<string, number> = {
  优秀: 95,
  良好: 85,
  中等: 75,
  及格: 65,
  不及格: 0,
};

export const GPA_POLICIES: Record<GpaPolicyId, GpaPolicy> = {
  neu: {
    id: 'neu',
    name: '东北大学',
    subtitle: '东北大学本科生 · 5 分制',
    precision: 4,
    rounding: 'half-up',
    grades: {
      五级制: FIVE_LEVEL_GRADES,
      两级制: { 合格: 80, 不合格: 0 },
    },
    rules: [
      'GPA = 各次（绩点 × 学分）之和 ÷ 各次学分之和。单次绩点和最终结果均保留 4 位小数（四舍五入）。',
      '百分制达到 60 分时，绩点 = 成绩 ÷ 10 − 5。低于 60 分记 0 绩点，学分仍计入分母。',
      '五级制的优秀、良好、中等、及格、不及格依次折算为 95、85、75、65、0 分。两级制的合格、不合格分别按 80、0 分计算。',
    ],
    source: {
      label: '东北大学本科生学分绩点实施细则（东大教字〔2018〕106 号）↗',
      url: 'https://info.neu.edu.cn/_upload/article/files/5c/21/c064025449cd84342c3eeae71221/517835e7-a08a-467b-bdf4-b5c61b13bf79.pdf',
    },
  },
  jnu: {
    id: 'jnu',
    name: '暨南大学',
    subtitle: '暨南大学本科生 · 5 分制（舍去第三位小数）',
    precision: 2,
    rounding: 'truncate',
    grades: {
      五级制: FIVE_LEVEL_GRADES,
    },
    gradeLabels: {
      五级制: {
        优秀: '优秀（A）',
        良好: '良好（B）',
        中等: '中等（C）',
        及格: '及格（D）',
        不及格: '不及格（E）',
      },
    },
    rules: [
      '平均学分绩点 = 同期各门课程（绩点 × 学分）之和 ÷ 同期修读学分之和。总平均学分绩点保留小数点后两位（从小数点后第三位开始舍去）。',
      '百分制：90～100 分记 4.0～5.0，80～89 分记 3.0～3.9，70～79 分记 2.0～2.9，60～69 分记 1.0～1.9，不足 60 分记 0 绩点（学分仍计入分母）。',
      '五级制（非量化课程）：优秀（A）4.5、良好（B）3.5、中等（C）2.5、及格（D）1.5、不及格（E）0。条文未包含两级制折算。',
      '第十三条参考：修读学分数达到培养方案规定且学年平均学分绩点理工医类达 3.8、文/经/史/管/法类达 4.0 者，可作为选拔优异生智育方面的参评条件之一。',
    ],
    source: {
      label: '暨南大学学分绩点规定（第三章第十二、十三条）',
    },
    honorsThresholds: [
      { label: '理工医类', minGpa: 3.8 },
      { label: '文/经/史/管/法类', minGpa: 4.0 },
    ],
  },
};

export const GPA_POLICY_LIST: GpaPolicy[] = [GPA_POLICIES.neu, GPA_POLICIES.jnu];
export const DEFAULT_GPA_POLICY: GpaPolicyId = 'neu';

export const GPA_GRADES: Record<string, Record<string, number>> = GPA_POLICIES.neu.grades;
export const GPA_SCALES = ['百分制', ...Object.keys(GPA_GRADES)] as const;
export type GpaScale = (typeof GPA_SCALES)[number];

const KNOWN_SCALES = new Set<string>([
  '百分制',
  ...GPA_POLICY_LIST.flatMap(policy => Object.keys(policy.grades)),
]);

export function getPolicyScales(policy: GpaPolicy): string[] {
  return ['百分制', ...Object.keys(policy.grades)];
}

export interface GpaRow {
  name: string;
  credit: string;
  scale: string;
  grade: string;
}

export const GPA_STORAGE_KEY = 'zhixing.gpa.v1';
export const GPA_POLICY_STORAGE_KEY = 'zhixing.gpa.policy.v1';

export const blankGpaRow = (): GpaRow => ({
  name: '',
  credit: '',
  scale: '百分制',
  grade: '',
});

function units(value: string): number | null {
  if (!/^(?:\d{1,8}(?:\.\d{0,4})?|\.\d{1,4})$/.test(value)) return null;
  return Math.round(Number(value) * 10000);
}

function formatScaledGpa(weighted: bigint, credits: bigint, policy: GpaPolicy): string {
  if (!credits) return '—';
  if (policy.precision === 2) {
    const divisor = credits * 100n;
    const scaled = policy.rounding === 'half-up' ? (weighted + divisor / 2n) / divisor : weighted / divisor;
    return (Number(scaled) / 100).toFixed(2);
  }
  const scaled = policy.rounding === 'half-up' ? (weighted + credits / 2n) / credits : weighted / credits;
  return (Number(scaled) / 10000).toFixed(4);
}

function formatCoursePoints(points: number, policy: GpaPolicy): string {
  if (policy.precision === 2) {
    const truncated = Math.trunc(points / 100);
    return (truncated / 100).toFixed(2);
  }
  return (points / 10000).toFixed(4);
}

export interface GpaResult {
  entries: Array<{ points?: string; error?: string }>;
  count: number;
  credits: number;
  gpa: string;
  numericGpa: number | null;
}

export function calculateGpa(rows: GpaRow[], policyId: GpaPolicyId = DEFAULT_GPA_POLICY): GpaResult {
  const policy = GPA_POLICIES[policyId] ?? GPA_POLICIES[DEFAULT_GPA_POLICY];
  let credits = 0n;
  let weighted = 0n;
  let count = 0;

  const entries = rows.map(({ credit, grade, scale, name }) => {
    const weight = units(credit);
    const scaleMap = policy.grades[scale];

    if (!credit && !grade && !name) return {};
    if (scale !== '百分制' && !scaleMap) {
      return { error: `${policy.name}规则不含「${scale}」，暂不计入` };
    }

    const score =
      scale === '百分制'
        ? units(grade)
        : scaleMap && Object.hasOwn(scaleMap, grade)
          ? scaleMap[grade] * 10000
          : null;

    if (credit && !weight) return { error: '学分须大于 0，最多 4 位小数' };
    if (grade && (score == null || score > 1000000)) return { error: '成绩须为 0–100，最多 4 位小数' };
    if (!weight || score == null) return { error: weight ? '请填写成绩' : '请填写学分' };

    const points = score < 600000 ? 0 : Math.round(score / 10) - 50000;
    credits += BigInt(weight);
    weighted += BigInt(points) * BigInt(weight);
    count++;
    return { points: formatCoursePoints(points, policy) };
  });

  const gpa = formatScaledGpa(weighted, credits, policy);
  const numericGpa = credits ? Number(gpa) : null;
  return { entries, count, credits: Number(credits) / 10000, gpa, numericGpa };
}

export function loadSavedGpaPolicy(): GpaPolicyId | '' {
  try {
    const saved = localStorage.getItem(GPA_POLICY_STORAGE_KEY);
    if (isSupportedGpaPolicy(saved)) {
      return saved;
    }
  } catch {
    /* Storage may be disabled. */
  }
  return '';
}

export function clearSavedGpaPolicy(): boolean {
  try {
    localStorage.removeItem(GPA_POLICY_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function isSupportedGpaPolicy(id: string | null | undefined): id is GpaPolicyId {
  return Boolean(id && Object.hasOwn(GPA_POLICIES, id));
}

export function resolveInitialGpaPolicy(
  savedPolicy?: string | null,
  preferredSchool?: string | null,
): GpaPolicyId {
  if (isSupportedGpaPolicy(savedPolicy)) return savedPolicy;
  if (isSupportedGpaPolicy(preferredSchool)) return preferredSchool;
  return DEFAULT_GPA_POLICY;
}

export function loadGpaPolicy(preferredSchool?: string | null): GpaPolicyId {
  return resolveInitialGpaPolicy(loadSavedGpaPolicy(), preferredSchool);
}

export function saveGpaPolicy(policyId: GpaPolicyId): boolean {
  try {
    localStorage.setItem(GPA_POLICY_STORAGE_KEY, policyId);
    return true;
  } catch {
    return false;
  }
}

export function loadGpaRows(): GpaRow[] {
  try {
    const rows = JSON.parse(localStorage.getItem(GPA_STORAGE_KEY) || 'null');
    if (
      Array.isArray(rows) &&
      rows.length &&
      rows.every(
        row =>
          row &&
          KNOWN_SCALES.has(row.scale) &&
          ['name', 'credit', 'grade'].every(key => typeof row[key] === 'string'),
      )
    ) {
      return rows;
    }
  } catch {
    /* Storage may be disabled. */
  }
  return [blankGpaRow()];
}

export function saveGpaRows(rows: GpaRow[]): boolean {
  try {
    localStorage.setItem(GPA_STORAGE_KEY, JSON.stringify(rows));
    return true;
  } catch {
    return false;
  }
}
