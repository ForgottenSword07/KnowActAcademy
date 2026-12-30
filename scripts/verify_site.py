"""Verify the complete static output, including every image reference and original."""
import argparse
import gzip
import hashlib
import base64
import io
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

from PIL import Image
from study_sources import verify_sources
from final_exam_sources import verify_exam_sources
from source_archives import load_archives, source_url
from course_packs import compose_bank, verify_pack_assets

ROOT = Path(__file__).resolve().parents[1]


EXTERNAL_ASSETS = (
    'cet-content',
    'final-exam-source',
    'cet-papers',
    'knowledge-source',
    'data',
    'question-content',
    'figure-index',
    'figure-packs',
    'question-figures',
    'question-images',
    'course-pack-assets',
    'final-exams',
    'cet-notes',
    'offline-manifest.json',
)
CF_PAGES_MAX_FILE_BYTES = 25 * 1024 * 1024


def is_external(rel: Path | str) -> bool:
    posix = Path(rel).as_posix()
    return any(posix == item or posix.startswith(item + '/') for item in EXTERNAL_ASSETS)


def verify(assets_root: Path | None = None):
    verify_sources(ROOT)
    site = ROOT / '_site'
    ext_root = Path(assets_root).resolve() if assets_root is not None else None
    def locate(rel: Path | str) -> Path:
        return (ext_root / rel) if (ext_root is not None and is_external(rel)) else (site / rel)
    bank = json.loads((ROOT / 'dist/data/bank.json').read_text())
    merged_bank, packs_summary = compose_bank(bank, ROOT)
    index = json.loads((ROOT / 'data/render-index.json').read_text())
    knowledge = json.loads((ROOT / 'data/knowledge-sources.json').read_text())
    report = json.loads((site / 'build-manifest.json').read_text())
    if ext_root is not None:
        for item in EXTERNAL_ASSETS:
            assert not (site / item).exists(), f'拆分模式下主站不应包含外迁资产：{item}'
        oversized = [p.relative_to(site).as_posix() for p in site.rglob('*')
                     if p.is_file() and p.stat().st_size > CF_PAGES_MAX_FILE_BYTES]
        assert not oversized, f'主站存在超过 25 MiB 的单文件：{oversized}'
    published = locate('data/bank.json').read_bytes()
    assert json.loads(published) == merged_bank, '完整导出题库与合并题库不一致'
    assert report['bankSha256'] == hashlib.sha256(published).hexdigest()
    generated = {ROOT / 'dist/data/manifest.json', ROOT / 'dist/data/bank.json'}
    vite_mode = report.get('frontend') == 'vite'
    legacy_excluded = {'glass-renderer.mjs', 'navigation-glass.css', 'navigation-glass.mjs', 'navigation-capsule.mjs',
                       'study-motion.mjs', 'interface-motion.mjs', 'interface-motion.css', 'disclosure-motion.mjs',
                       'paper-flight.mjs', 'app.mjs', 'styles.css'}
    for source in (ROOT / 'dist').rglob('*'):
        rel = source.relative_to(ROOT / 'dist')
        if vite_mode and len(rel.parts) == 1 and rel.suffix in {'.html', '.css', '.mjs', '.js'} and rel.name not in {'sw.js', '404.html'}:
            continue
        if source.is_file() and source.name not in {'.DS_Store', 'Thumbs.db'} and not (source.parent.name == 'question-figures' and source.suffix == '.json') and source not in generated:
            assert source.read_bytes() == locate(rel).read_bytes(), source
    if vite_mode:
        assert report.get('webFiles'), 'Vite 构建产物列表为空'
        for name in report['webFiles']:
            target = site / name
            assert target.is_file() and target.stat().st_size > 0, f'Vite 前端文件缺失：{name}'
        for forbidden in legacy_excluded:
            assert not (site / forbidden).exists(), f'Vite 站点不应包含旧前端文件：{forbidden}'
    cet = json.loads(locate('cet-content/catalog.json').read_text())
    assert cet and len({entry['source'] for entry in cet}) == len(cet)
    for directory in ('cet-content', 'cet-papers'):
        assert all(path.suffix in {'.json', '.mp3', '.m4a'}
                   for path in locate(directory).rglob('*') if path.is_file())
    for entry in cet:
        asset = locate(Path(entry.get('text') or entry['audio']))
        assert asset.is_file() and asset.stat().st_size, entry['name']
        if 'text' in entry:
            assert re.fullmatch(r'\./cet-content/[a-f0-9]{20}\.json', entry['text']), entry['name']
            pages = json.loads(asset.read_text())
            assert pages and any(page['text'].strip() for page in pages), entry['name']
    notes = locate('cet-notes')
    notes_index = json.loads((notes / 'index.json').read_text())
    assert {book['id'] for book in notes_index} == {
        Path(entry['text']).stem for entry in cet if entry['category'] == '学习笔记'
    }
    for book in notes_index:
        topics = json.loads((notes / (book['id'] + '.json')).read_text())
        assert set(topics) == {topic['id'] for topic in book['topics']}
        assert all(body.strip() for body in topics.values()), book['title']
    manifest = json.loads(locate('data/manifest.json').read_text())
    original_manifest = json.loads((ROOT / 'dist/data/manifest.json').read_text())
    for key, value in original_manifest.items():
        if key not in {'revision', 'questions', 'subjects'}:
            assert manifest[key] == value, key
    assert manifest['revision'] == report['revision'] == merged_bank['revision']
    assert manifest['sourceRevision'] == report['sourceRevision'] == original_manifest['revision']
    assert manifest['coursePacks'] == report['coursePacks'] == packs_summary
    assert manifest['questions'] == len(merged_bank['questions'])
    assert report['baseQuestions'] == original_manifest['questions'] == len(bank['questions'])
    for entry, original in zip(manifest['subjects'], original_manifest['subjects']):
        assert entry['id'] == original['id'] and entry['name'] == original['name']
        # Extension packs may add textbooks/chapters/questions to a base subject
        # (e.g. calculus + tongji8); merged_bank checks below verify exact counts.
        assert entry['chapters'] >= original['chapters']
        assert entry['questions'] >= original['questions']
    assert [s['id'] for s in manifest['subjects']] == [s['id'] for s in merged_bank['subjects']]
    for entry, subject in zip(manifest['subjects'], merged_bank['subjects']):
        assert entry['name'] == subject['name']
        assert entry['chapters'] == len([c for c in subject['chapters'] if not c.get('parentId')])
        assert entry['questions'] == sum(q['subjectId'] == entry['id'] for q in merged_bank['questions'])
    catalog_entry = report['questionCatalog']
    assert manifest['catalog'] == catalog_entry
    catalog_path = locate(catalog_entry['path'])
    assert hashlib.sha256(catalog_path.read_bytes()).hexdigest() == catalog_entry['sha256']
    if catalog_entry.get('gzip'):
        assert gzip.decompress(Path(str(catalog_path) + '.gz').read_bytes()) == catalog_path.read_bytes()
    catalog = json.loads(catalog_path.read_text())
    assert catalog['subjects'] == merged_bank['subjects']
    assert catalog.get('sourceRevision', catalog['revision']) == bank['revision']
    assert catalog['revision'] == merged_bank['revision'] and len(catalog['questions']) == len(merged_bank['questions'])
    original_questions = {q['id']: q for q in merged_bank['questions']}
    contents = {}
    for path in locate('question-content').glob('*.json'):
        assert hashlib.sha256(path.read_bytes()).hexdigest()[:16] == path.stem
        chunk = json.loads(path.read_text())
        assert chunk['format'] == 'zhixing.question-chunk.v1' and chunk['revision'] == merged_bank['revision']
        for question in chunk['questions']:
            assert question['id'] not in contents and question == original_questions[question['id']]
            contents[question['id']] = path.stem
    assert set(contents) == set(original_questions)
    assert all(contents[q['id']] == q['contentChunk'] for q in catalog['questions'])
    expected = set()
    for question in bank['questions']:
        html = question['stem'] + question['analysis'] + ''.join(o['text'] for o in question['options'])
        for raw in re.findall(r'src="(/api/question-image/[^"]+)"', html):
            path = urlsplit(raw).path.replace('/api/question-image/', 'question-images/', 1)
            expected.add(path)
    qimg_root = locate('question-images')
    qimg_base = ext_root if (ext_root is not None and is_external('question-images')) else site
    actual = {p.relative_to(qimg_base).as_posix() for p in qimg_root.rglob('*.webp')} if qimg_root.exists() else set()
    assert expected == actual, f'题图缺失或多余：{expected ^ actual}'
    for path in sorted(actual):
        with Image.open(locate(path)) as bitmap:
            assert bitmap.width > 0 and bitmap.height > 0
            bitmap.verify()
    if report.get('sourcePDFsIncluded', True):
        for did, source in index['documents'].items():
            assert hashlib.sha256((site / 'source-pdf' / f'{did}.pdf').read_bytes()).hexdigest() == source['sha256']
    else:
        assert not (site / 'source-pdf').exists()
        assert all(q['source']['url'].startswith('https://github.com/PilotMiku/KnowActAcademy/blob/') for q in bank['questions'])
        archives=load_archives(ROOT)
        for q in bank['questions']:
            source=q['source']
            assert source['url']==source_url(ROOT,source['file'],source.get('page',1) if source['format']=='pdf' else None,archives)
    figure_refs = set()
    for question in bank['questions']:
        content = question['stem'] + question['analysis'] + ''.join(o['text'] for o in question['options'])
        figure_refs.update(re.findall(r'src="\./(question-figures/[a-f0-9]+\.webp)"', content))
    qfig_root = locate('question-figures')
    qfig_base = ext_root if (ext_root is not None and is_external('question-figures')) else site
    figures = {p.relative_to(qfig_base).as_posix() for p in qfig_root.glob('*.webp')} if qfig_root.exists() else set()
    assert figure_refs == figures, f'题目插图缺失或多余：{figure_refs ^ figures}'
    for figure in figures:
        with Image.open(locate(figure)) as bitmap:bitmap.verify()
    original_figures = {}
    for path in (ROOT / 'dist/question-figures').glob('*.json'):
        original_figures.update(json.loads(path.read_text())['figures'])
    chunk_figures, pack_members = {}, {}
    for path in locate('figure-packs').glob('*.json'):
        assert hashlib.sha256(path.read_bytes()).hexdigest()[:16] == path.stem
        chunk = json.loads(path.read_text())
        assert chunk['format'] == 'zhixing.figure-chunk.v1'
        pack_members[path.stem] = chunk['figures']
        for fid, source in chunk['figures'].items():
            assert re.fullmatch(r'[a-f0-9]{24}', fid)
            assert source.startswith('data:image/webp;base64,') and fid not in chunk_figures
            assert source == original_figures[fid], '插图内容发生变化：' + fid
            chunk_figures[fid] = source
    expected_figures, indexes = set(), {}
    for question in bank['questions']:
        content = question['stem'] + question['analysis'] + ''.join(o['text'] for o in question['options'])
        for version, fid in re.findall(r'/api/question-figure/([a-f0-9]{16})/([a-f0-9]{24})', content):
            expected_figures.add(fid)
            name = f'{fid[:2]}-{version}'
            if name not in indexes:
                data = json.loads((locate('figure-index') / (name + '.json')).read_text())
                assert data['format'] == 'zhixing.figure-index.v1'
                indexes[name] = data['packs']
            assert fid in pack_members[indexes[name][fid]]
    assert expected_figures == set(chunk_figures), '原题公式插图缺失或多余'
    assert report['figureChunks'] == len(pack_members)
    assert set().union(*(set(entries) for entries in indexes.values())) == expected_figures
    for fid, source in chunk_figures.items():
        with Image.open(io.BytesIO(base64.b64decode(source.split(',', 1)[1], validate=True))) as bitmap:bitmap.verify()
    assert report.get('figures', 0) == len(figures) + len(chunk_figures)
    for source in knowledge['sources']:
        assert hashlib.sha256(locate(f"knowledge-source/{source['id']}.{source['type']}").read_bytes()).hexdigest() == source['sha256']
    data_site = ext_root if ext_root is not None else site
    pack_asset_count = verify_pack_assets(ROOT, data_site)
    assert report.get('coursePackAssets', 0) == pack_asset_count
    assert report['finalExams'] == verify_exam_sources(ROOT, data_site, source_root=data_site)
    assert report['images'] == len(actual)
    assert report['questions'] == len(merged_bank['questions'])
    assert not (site / 'backend').exists()
    assert not list(site.rglob('*.sqlite3'))
    offline = json.loads(locate('offline-manifest.json').read_text())
    version = offline.pop('version')
    assert hashlib.sha256(json.dumps(offline, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()).hexdigest() == version
    assert offline['bankRevision'] == merged_bank['revision']
    assert 'data/bank.json' not in offline['files']
    for name, record in offline['files'].items():
        assert not Path(name).is_absolute() and '..' not in Path(name).parts
        payload = locate(name).read_bytes()
        assert len(payload) == record['bytes'] and hashlib.sha256(payload).hexdigest() == record['sha256'], name
    assert all(path in offline['files'] for path in offline['shell'])
    assert all(path in offline['files'] for chapter in offline['chapters'] for path in chapter['assets'])
    pdf_location = '随站点发布' if report.get('sourcePDFsIncluded', True) else '通过固定的历史来源链接查看'
    print(f"静态校验通过：{len(merged_bank['questions'])} 道题（主库 {len(bank['questions'])} + 课程包 {len(merged_bank['questions']) - len(bank['questions'])}，{pack_asset_count} 张课程包插图），{len(chunk_figures) + len(figures)} 张共享插图，"
          f"{len(actual)} 张旧版题图；{len(index['documents'])} 份数学 PDF {pdf_location}，"
          f"{len(knowledge['sources'])} 份知识资料，{len(cet)} 份四六级资料。")


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets-root', type=Path, default=None, help='Directory containing decoupled external assets (e.g. .r2-dist)')
    args = parser.parse_args()
    verify(args.assets_root)
