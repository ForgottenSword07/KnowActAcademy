export const defaultGlassTint = 20;
export function applyGlassTint(value = defaultGlassTint) {
  document.documentElement.style.setProperty('--glass-adjust', (value - defaultGlassTint) + '%');
}

export const defaultStudySettings = () => ({ fontSize: "normal", lineSpacing: "normal", focus: false, motion: "system", fullscreen: "auto" });
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
function normalizeTextbookPreferences(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = {};
  for (const [subjectId, textbookId] of Object.entries(value)) {
    if (typeof subjectId !== "string" || typeof textbookId !== "string") continue;
    const s = subjectId.trim();
    const t = textbookId.trim();
    if (SLUG_RE.test(s) && SLUG_RE.test(t)) entries[s] = t;
  }
  return Object.keys(entries).length ? entries : null;
}
export function normalizeStudySettings(value) {
  const textbooks = normalizeTextbookPreferences(value?.textbooks);
  return { fontSize: ["normal", "large", "larger"].includes(value?.fontSize) ? value.fontSize : "normal",
    lineSpacing: value?.lineSpacing === "relaxed" ? "relaxed" : "normal", focus: value?.focus === true,
    ...(Number.isInteger(value?.glassTint) && value.glassTint >= 0 && value.glassTint <= 100
      ? { glassTint:value.glassTint } : {}),
    ...(typeof value?.school === "string" && /^[a-z][a-z0-9-]*$/.test(value.school.trim())
      ? { school: value.school.trim() } : {}),
    ...(textbooks ? { textbooks } : {}),
    motion: value?.motion === "reduced" ? "reduced" : "system",
    fullscreen: ["layout", "native"].includes(value?.fullscreen) ? value.fullscreen : "auto" };
}
export function resolvedTheme(theme, systemDark = false) {
  return theme === "dark" || theme === "system" && systemDark ? "dark" : "light";
}
export function applyPreferences(state) {
  const theme = resolvedTheme(state.theme, matchMedia("(prefers-color-scheme: dark)").matches);
  const settings = normalizeStudySettings(state.studySettings);
  applyGlassTint(settings.glassTint);
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.motion = settings.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'full';
  document.documentElement.style.colorScheme = theme;
  document.body.classList.toggle("dark", theme === "dark");
  document.body.classList.toggle("focus-study", settings.focus);
  document.body.dataset.fontSize = settings.fontSize;
  document.body.dataset.lineSpacing = settings.lineSpacing;
  for (const element of document.querySelectorAll("[data-theme-asset]")) {
    const source = element.dataset[theme === "dark" ? "darkSrc" : "lightSrc"];
    const attribute = element.tagName === "LINK" ? "href" : "src";
    if (element.getAttribute(attribute) !== source) element.setAttribute(attribute, source);
  }
  try { localStorage.setItem("zhixing-ui:" + new URL("./", location.href).pathname, JSON.stringify({ theme: state.theme, motion: settings.motion })); } catch { /* Optional first-paint cache. */ }
  return theme;
}
