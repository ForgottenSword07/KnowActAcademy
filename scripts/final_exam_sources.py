"""Validate final-exam provenance and publish the original scanned PDFs."""
from concurrent.futures import ProcessPoolExecutor
from hashlib import sha256
import json
from pathlib import Path
import re
import shutil

import fitz
from PIL import Image

from final_exam_scan import clean_scan

DIRECTORY = 'question-bank/期末考试/'
SCHOOLS_REGISTRY = 'data/final-exam-schools.json'
SLUG_RE = re.compile(r'[a-z][a-z0-9-]*')
YEAR_RE = re.compile(r'\d{4}-\d{4}')
SOURCE_ID = re.compile(r'[a-f0-9]{16}')
PARTS = {'paper', 'answers', 'combined', 'solutions'}


def _non_empty_str(value):
    return isinstance(value, str) and bool(value.strip())


def load_exam_schools(root):
    registry = Path(root) / SCHOOLS_REGISTRY
    if not registry.exists():
        raise ValueError(f'缺少期末真题学校配置：{SCHOOLS_REGISTRY}')
    data = json.loads(registry.read_text())
    if data.get('format') != 'zhixing.final-exam-schools.v1':
        raise ValueError('期末真题学校配置格式不支持')
    schools = data.get('schools')
    if not isinstance(schools, list) or not schools:
        raise ValueError('期末真题学校列表为空或格式无效')
    schools_by_id = {}
    for school in schools:
        if not isinstance(school, dict):
            raise ValueError('期末真题学校条目无效')
        school_id = school.get('id')
        if (not isinstance(school_id, str) or not SLUG_RE.fullmatch(school_id)
                or school_id in schools_by_id or not _non_empty_str(school.get('name'))):
            raise ValueError(f'期末真题学校条目无效：{school_id}')
        if 'shortName' in school and not _non_empty_str(school['shortName']):
            raise ValueError(f'期末真题学校简称无效：{school_id}')
        if 'prefixes' in school:
            prefixes = school['prefixes']
            if not isinstance(prefixes, list) or not all(_non_empty_str(p) for p in prefixes):
                raise ValueError(f'期末真题学校文件名前缀无效：{school_id}')
        if 'legacyUnprefixedIds' in school and not isinstance(school['legacyUnprefixedIds'], bool):
            raise ValueError(f'期末真题学校 legacyUnprefixedIds 无效：{school_id}')
        schools_by_id[school_id] = school
    default_school = data.get('defaultSchool')
    if default_school not in schools_by_id:
        raise ValueError(f'期末真题默认学校未登记：{default_school}')
    subjects = data.get('subjects')
    if not isinstance(subjects, dict) or not subjects:
        raise ValueError('期末真题科目配置为空或格式无效')
    for subject_id, meta in subjects.items():
        if (not isinstance(subject_id, str) or not SLUG_RE.fullmatch(subject_id)
                or not isinstance(meta, dict) or not _non_empty_str(meta.get('name'))):
            raise ValueError(f'期末真题科目配置无效：{subject_id}')
        aliases = meta.get('aliases')
        if not isinstance(aliases, list) or not aliases or not all(_non_empty_str(a) for a in aliases):
            raise ValueError(f'期末真题科目别名无效：{subject_id}')
    return {
        'defaultSchool': default_school,
        'schools': schools,
        'schoolsById': schools_by_id,
        'subjects': subjects,
    }


def load_exam_sources(root):
    root = Path(root)
    registry = root / 'data/final-exam-sources.json'
    if not registry.exists():
        return {}
    data = json.loads(registry.read_text())
    if data.get('format') != 'zhixing.final-exam-sources.v1':
        raise ValueError('期末真题来源格式不支持')
    schools_cfg = load_exam_schools(root)
    sources, paths = {}, set()
    for source in data['sources']:
        path, digest, pages = (source[key] for key in ('path', 'sha256', 'pages'))
        relative = Path(path)
        identity = digest[:16]
        valid_depth = len(relative.parts) == 3 or (
            len(relative.parts) == 4 and relative.parts[2] in schools_cfg['schoolsById']
        )
        if (not path.startswith(DIRECTORY) or relative.as_posix() != path
                or '..' in relative.parts or not valid_depth or relative.suffix != '.pdf'
                or not (root / path).resolve().is_relative_to((root / DIRECTORY).resolve())
                or not re.fullmatch(r'[a-f0-9]{64}', digest)
                or path in paths or identity in sources or type(pages) is not int or pages < 1):
            raise ValueError(f'期末真题来源无效：{path}')
        sources[identity] = source
        paths.add(path)
    return sources


def check_transcriptions(root, site):
    root = Path(root)
    site = Path(site)
    sources = load_exam_sources(root)
    if not sources:
        return {'papers': 0, 'sources': 0, 'pages': 0}
    schools_cfg = load_exam_schools(root)
    schools_by_id = schools_cfg['schoolsById']
    catalog = json.loads((site / 'data/final-exams.json').read_text())
    if catalog.get('format') != 'zhixing.final-exams.v1':
        raise ValueError('期末真题目录格式不支持')
    if 'defaultSchool' in catalog and catalog['defaultSchool'] not in schools_by_id:
        raise ValueError(f"期末真题目录默认学校未登记：{catalog['defaultSchool']}")
    catalog_school_ids = None
    if 'schools' in catalog:
        catalog_schools = catalog['schools']
        if not isinstance(catalog_schools, list) or not catalog_schools:
            raise ValueError('期末真题目录学校列表无效')
        catalog_school_ids = set()
        for entry in catalog_schools:
            if (not isinstance(entry, dict) or not isinstance(entry.get('id'), str)
                    or not SLUG_RE.fullmatch(entry['id']) or entry['id'] in catalog_school_ids
                    or entry['id'] not in schools_by_id or not _non_empty_str(entry.get('name'))):
                raise ValueError(f'期末真题目录学校条目无效：{entry}')
            catalog_school_ids.add(entry['id'])
    catalog_subjects = {}
    if 'subjects' in catalog:
        raw_subjects = catalog['subjects']
        if not isinstance(raw_subjects, dict):
            raise ValueError('期末真题目录科目映射无效')
        for subject_id, name in raw_subjects.items():
            if not isinstance(subject_id, str) or not SLUG_RE.fullmatch(subject_id) or not _non_empty_str(name):
                raise ValueError(f'期末真题目录科目无效：{subject_id}')
        catalog_subjects = raw_subjects
    allowed_subjects = set(schools_cfg['subjects']) | set(catalog_subjects)
    default_school = catalog.get('defaultSchool', schools_cfg['defaultSchool'])
    expected = {(identity, number) for identity, source in sources.items()
                for number in range(1, source['pages'] + 1)}
    seen_pages, seen_papers = set(), set()
    for paper in catalog['papers']:
        identity = paper['id']
        school_id = paper.get('school', default_school)
        subject_id = paper['subject']
        year = paper['year']
        if (school_id not in schools_by_id
                or (catalog_school_ids is not None and school_id not in catalog_school_ids)):
            raise ValueError(f'期末真题目录学校未登记：{identity}/{school_id}')
        if (not isinstance(subject_id, str) or not SLUG_RE.fullmatch(subject_id)
                or subject_id not in allowed_subjects
                or not isinstance(year, str) or not YEAR_RE.fullmatch(year)):
            raise ValueError(f'期末真题目录科目或学年无效：{identity}')
        if identity.startswith(f'{school_id}-'):
            body_id = identity[len(school_id) + 1:]
        elif schools_by_id[school_id].get('legacyUnprefixedIds'):
            body_id = identity
        else:
            raise ValueError(f'期末真题目录缺少学校前缀：{identity}')
        body_re = re.compile(rf'{re.escape(subject_id)}-\d{{4}}-\d{{4}}(?:-(?:spring|fall))?(?:-[ab])?')
        if (not body_re.fullmatch(body_id) or identity in seen_papers
                or not SOURCE_ID.fullmatch(paper['revision'])
                or not body_id.startswith(f'{subject_id}-{year}')
                or paper['term'] not in {'', 'spring', 'fall'} or paper['version'] not in {'', 'A', 'B'}
                or not paper['parts'] or not paper['parts'].keys() <= PARTS
                or not {'paper', 'combined'}.intersection(paper['parts'])):
            raise ValueError(f'期末真题目录有重复或无效条目：{identity}')
        seen_papers.add(identity)
        payload = (site / 'final-exams' / f"{identity}.{paper['revision']}.json").read_bytes()
        if sha256(payload).hexdigest()[:16] != paper['revision']:
            raise ValueError(f'期末真题转写摘要不符：{identity}')
        body = json.loads(payload)
        if body['id'] != identity or body['parts'].keys() != paper['parts'].keys():
            raise ValueError(f'目录与转写稿不匹配：{identity}')
        if 'solutions' in body['parts']:
            original_pages = [(page['source'], page['number']) for page in body['parts'].get('paper', [])]
            solution_pages = [(page['source'], page['number']) for page in body['parts']['solutions']]
            if 'answers' in body['parts'] or not original_pages or solution_pages != original_pages:
                raise ValueError(f'自编答案与题面不匹配：{identity}')
        for kind, pages in body['parts'].items():
            if len(pages) != paper['parts'][kind] or not pages:
                raise ValueError(f'目录与转写页数不匹配：{identity}/{kind}')
            for page in pages:
                key = (page['source'], page['number'])
                if key not in expected or (kind != 'solutions' and key in seen_pages) or not any(page['columns']):
                    raise ValueError(f'期末真题页码重复、越界或未扫描：{identity}/{key}')
                for column in page['columns']:
                    for line in column:
                        for mode, value, *fallback in line:
                            if (mode not in {'t', 'm', 'r', 'u', 'fig'} or not isinstance(value, str)
                                    or mode == 'fig' and (len(line) != 1 or not value.strip())
                                    or page.get('reviewed') and mode in {'r', 'u'}
                                    or len(fallback) != (1 if mode in {'u', 'fig'} else 0)
                                    or fallback and (len(fallback[0]) > 500_000
                                                     or not re.fullmatch(r'[A-Za-z0-9+/]+={0,2}', fallback[0]))):
                                raise ValueError(f'期末真题内容格式无效：{identity}/{key}')
                if kind != 'solutions':
                    seen_pages.add(key)
    if seen_pages != expected:
        raise ValueError(f'期末真题转写未覆盖全部原件：{len(expected - seen_pages)} 页')
    return {'papers': len(seen_papers), 'sources': len(sources), 'pages': len(seen_pages)}


def publish_exam_pdf(job):
    source, target, count, mark_assets, first_page_marks = job
    target.mkdir()
    shutil.copyfile(source, target.with_suffix('.pdf'))
    templates = {}
    for orientation in ('landscape', 'portrait'):
        with Image.open(mark_assets / f'{orientation}.png') as template:
            templates[orientation] = template.convert('L')
    with fitz.open(source) as pdf:
        if len(pdf) != count:
            raise ValueError(f'期末真题原件页数不匹配：{source}')
        for i, page in enumerate(pdf, 1):
            scale = 1850 / max(page.rect.width, page.rect.height)
            pixels = page.get_pixmap(matrix=fitz.Matrix(scale, scale), colorspace=fitz.csRGB, alpha=False)
            image = Image.frombytes('RGB', (pixels.width, pixels.height), pixels.samples)
            if first_page_marks is not None:
                diagonal = templates['landscape' if image.width > image.height else 'portrait']
                clean_scan(image, diagonal, first_page_marks if i == 1 else ())
            image.save(target / f'{i}.webp', quality=90, method=2)


def publish_exam_sources(root, site, workers):
    statistics = check_transcriptions(root, site)
    sources = load_exam_sources(root)
    if sources:
        destination = site / 'final-exam-source'
        destination.mkdir()
        mark_assets = root / 'data/final-exam-marks'
        first_pages = json.loads((mark_assets / 'first-page.json').read_text())
        jobs = [(root / source['path'], destination / identity, source['pages'],
                 mark_assets, first_pages.get(identity))
                for identity, source in sources.items()]
        with ProcessPoolExecutor(max_workers=workers) as pool:
            for _ in pool.map(publish_exam_pdf, jobs):
                pass
    return statistics


def verify_exam_sources(root, site, source_root=None):
    statistics = check_transcriptions(root, site)
    asset_site = source_root if source_root is not None else site
    for identity, source in load_exam_sources(root).items():
        content = (asset_site / 'final-exam-source' / f'{identity}.pdf').read_bytes()
        if sha256(content).hexdigest() != source['sha256']:
            raise ValueError('发布的期末真题 PDF 与原件不符：' + source['path'])
        for number in range(1, source['pages'] + 1):
            with Image.open(asset_site / 'final-exam-source' / identity / f'{number}.webp') as image:
                image.verify()
    return statistics
