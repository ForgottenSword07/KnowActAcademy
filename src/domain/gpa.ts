export const GPA_GRADES: Record<string, Record<string, number>> = {
  五级制: { 优秀: 95, 良好: 85, 中等: 75, 及格: 65, 不及格: 0 },
  两级制: { 合格: 80, 不合格: 0 },
};

export const GPA_SCALES = ['百分制', ...Object.keys(GPA_GRADES)] as const;
export type GpaScale = (typeof GPA_SCALES)[number];

export interface GpaRow {
  name: string;
  credit: string;
  scale: string;
  grade: string;
}

export const GPA_STORAGE_KEY = 'zhixing.gpa.v1';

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

export interface GpaResult {
  entries: Array<{ points?: string; error?: string }>;
  count: number;
  credits: number;
  gpa: string;
}

export function calculateGpa(rows: GpaRow[]): GpaResult {
  let credits = 0n;
  let weighted = 0n;
  let count = 0;

  const entries = rows.map(({ credit, grade, scale, name }) => {
    const weight = units(credit);
    const scaleMap = GPA_GRADES[scale];
    const score =
      scale === '百分制'
        ? units(grade)
        : scaleMap && Object.hasOwn(scaleMap, grade)
          ? scaleMap[grade] * 10000
          : null;

    if (!credit && !grade && !name) return {};
    if (credit && !weight) return { error: '学分须大于 0，最多 4 位小数' };
    if (grade && (score == null || score > 1000000)) return { error: '成绩须为 0–100，最多 4 位小数' };
    if (!weight || score == null) return { error: weight ? '请填写成绩' : '请填写学分' };

    const points = score < 600000 ? 0 : Math.round(score / 10) - 50000;
    credits += BigInt(weight);
    weighted += BigInt(points) * BigInt(weight);
    count++;
    return { points: (points / 10000).toFixed(4) };
  });

  const gpa = credits ? (Number((weighted + credits / 2n) / credits) / 10000).toFixed(4) : '—';
  return { entries, count, credits: Number(credits) / 10000, gpa };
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
          (GPA_SCALES as readonly string[]).includes(row.scale) &&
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
