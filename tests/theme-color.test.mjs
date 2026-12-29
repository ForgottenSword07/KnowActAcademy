import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(rootDir, 'src');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const target = path.join(srcDir, specifier.slice(2));
      for (const candidate of [target, `${target}.ts`, `${target}.tsx`, `${target}.mjs`]) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return { url: pathToFileURL(candidate).href, shortCircuit: true };
        }
      }
    }
    if ((specifier.startsWith('./') || specifier.startsWith('../')) && context.parentURL?.startsWith('file:')) {
      const parentDir = path.dirname(fileURLToPath(context.parentURL));
      const base = path.resolve(parentDir, specifier);
      if (!path.extname(base)) {
        for (const ext of ['.ts', '.tsx', '.js', '.mjs']) {
          if (fs.existsSync(base + ext)) {
            return { url: pathToFileURL(base + ext).href, shortCircuit: true };
          }
        }
      }
    }
    return nextResolve(specifier, context);
  },
});

const themeColor = await import('../src/infra/theme-color.ts');
const preferences = await import('../src/infra/preferences.ts');
const { emptyBank, emptyState, validateBackup } = await import('../dist/core.mjs');
const { createBackup } = await import('../dist/backup-codec.mjs');

test('theme-color: normalizeHexColor handles 3-digit, 6-digit, and invalid values', () => {
  assert.equal(themeColor.normalizeHexColor('#ABC'), '#aabbcc');
  assert.equal(themeColor.normalizeHexColor('  #2B5EA7  '), '#2b5ea7');
  assert.equal(themeColor.normalizeHexColor('2b5ea7'), null);
  assert.equal(themeColor.normalizeHexColor('#12345'), null);
  assert.equal(themeColor.normalizeHexColor(null), null);
});

test('theme-color: buildMd3TokenMap generates complete light & dark MD3 palettes from a seed', () => {
  const light = themeColor.buildMd3TokenMap('#2e6b3e', false);
  const dark = themeColor.buildMd3TokenMap('#2e6b3e', true);

  for (const key of themeColor.DYNAMIC_MD_TOKEN_KEYS) {
    assert.match(light[key], /^#[0-9a-f]{6}$/i, `light ${key} should be hex`);
    assert.match(dark[key], /^#[0-9a-f]{6}$/i, `dark ${key} should be hex`);
  }

  // Light and dark surfaces & primaries must differ
  assert.notEqual(light['--md-surface'], dark['--md-surface']);
  assert.notEqual(light['--md-primary'], dark['--md-primary']);
  // Semantic status tokens are intentionally left to tokens.css
  assert.equal(light['--md-error'], undefined);
  assert.equal(light['--md-success'], undefined);
  assert.equal(light['--md-warning'], undefined);
});

test('preferences: normalizeStudySettings keeps backward compatibility and validates theme color fields', () => {
  const legacy = preferences.normalizeStudySettings({ fontSize: 'large', motion: 'reduced' });
  assert.equal(legacy.fontSize, 'large');
  assert.equal(legacy.motion, 'reduced');
  assert.equal(legacy.themeColorMode, 'default');
  assert.equal(legacy.themeSeedColor, themeColor.DEFAULT_THEME_SEED);

  const custom = preferences.normalizeStudySettings({
    themeColorMode: 'image',
    themeSeedColor: '#A8383B',
  });
  assert.equal(custom.themeColorMode, 'image');
  assert.equal(custom.themeSeedColor, '#a8383b');

  const invalid = preferences.normalizeStudySettings({
    themeColorMode: 'unknown',
    themeSeedColor: 'not-a-color',
    school: '../bad',
  });
  assert.equal(invalid.themeColorMode, 'default');
  assert.equal(invalid.themeSeedColor, themeColor.DEFAULT_THEME_SEED);
  assert.equal(invalid.school, '');

  const withSchool = preferences.normalizeStudySettings({ school: '  jnu  ' });
  assert.equal(withSchool.school, 'jnu');
  assert.equal(preferences.normalizeStudySettings({ school: 'NEU' }).school, '');
  assert.equal(preferences.normalizeStudySettings({ school: 'thu-2' }).school, 'thu-2');
});

test('preferences: legacy validateBackup preserves valid studySettings.school and omits empty school', () => {
  const bank = emptyBank();
  const stateWithSchool = emptyState();
  stateWithSchool.studySettings = {
    fontSize: 'normal',
    lineSpacing: 'normal',
    focus: false,
    motion: 'system',
    fullscreen: 'auto',
    school: 'jnu',
  };
  const backupWithSchool = createBackup(bank, stateWithSchool);
  assert.equal(validateBackup(structuredClone(backupWithSchool)).state.studySettings.school, 'jnu');

  const stateEmptySchool = emptyState();
  stateEmptySchool.studySettings = {
    fontSize: 'normal',
    lineSpacing: 'normal',
    focus: false,
    motion: 'system',
    fullscreen: 'auto',
    school: '',
  };
  const backupEmptySchool = createBackup(bank, stateEmptySchool);
  assert.equal('school' in validateBackup(structuredClone(backupEmptySchool)).state.studySettings, false);
});
