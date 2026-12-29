export const SCHOOL_SLUG_RE = /^[a-z][a-z0-9-]*$/;

export interface SchoolOption {
  id: string;
  name: string;
  shortName?: string;
}

export const BUILTIN_SCHOOLS: SchoolOption[] = [
  { id: 'neu', name: '东北大学', shortName: '东大' },
  { id: 'jnu', name: '暨南大学', shortName: '暨大' },
];

export function normalizeSchoolPreference(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return SCHOOL_SLUG_RE.test(trimmed) ? trimmed : '';
}

export function getSchoolLabel(schoolId: string, schools: SchoolOption[] = BUILTIN_SCHOOLS): string {
  const normalized = normalizeSchoolPreference(schoolId);
  if (!normalized) return '通用';
  return schools.find(s => s.id === normalized)?.name ?? normalized;
}

export function mergeSchoolOptions(...lists: Array<SchoolOption[] | undefined>): SchoolOption[] {
  const seen = new Set<string>();
  const result: SchoolOption[] = [];
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') continue;
      const id = item.id.trim();
      const name = item.name.trim();
      if (!id || !name || seen.has(id)) continue;
      seen.add(id);
      const shortName = typeof item.shortName === 'string' && item.shortName.trim()
        ? item.shortName.trim()
        : undefined;
      result.push(shortName ? { id, name, shortName } : { id, name });
    }
  }
  return result;
}
