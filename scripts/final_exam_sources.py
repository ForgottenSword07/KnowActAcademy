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
UNDATED_PREFIXES = ('past', 'selftest', 'mock', 'midterm')
BODY_SLUG_RE = re.compile(r'[a-z0-9]+(?:-[a-z0-9]+)*')
SOURCE_ID = re.compile(r'[a-f0-9]{16}')
PARTS = {'paper', 'answers', 'combined', 'solutions'}
PRACTICE_PAPER_FORMAT = 'zhixing.final-exam-paper.v1'
PRACTICE_TYPE_ALIASES = {
    'single': 'single',
    'single_choice': 'single',
    '单选题': 'single',
    '单选': 'single',
    'multiple': 'multiple',
    'multiple_choice': 'multiple',
    '多选题': 'multiple',
    '多选': 'multiple',
    'boolean': 'boolean',
    'true_false': 'boolean',
    'judge': 'boolean',
    '判断题': 'boolean',
    'fill': 'fill',
    'fill_blank': 'fill',
    '填空题': 'fill',
    'solution': 'solution',
    'essay': 'solution',
    'solve': 'solution',
    'proof': 'solution',
    '解答题': 'solution',
    '计算题': 'solution',
}
RESERVED_QUESTION_IDS = {'__proto__', 'constructor', 'prototype'}


def validate_paper_body_id(body_id, subject_id, year):
    if not isinstance(body_id, str) or not body_id.startswith(f'{subject_id}-'):
        return False
    suffix = body_id[len(subject_id) + 1:]
    if not BODY_SLUG_RE.fullmatch(suffix):
        return False
    if year:
        if not isinstance(year, str) or not YEAR_RE.fullmatch(year):
            return False
        return suffix == year or suffix.startswith(f'{year}-')
    return any(suffix == prefix or suffix.startswith(f'{prefix}-') for prefix in UNDATED_PREFIXES)


def _non_empty_str(value):
    return isinstance(value, str) and bool(value.strip())


def _is_positive_int(value):
    return type(value) is int and value > 0


def validate_practice_questions(questions, identity):
    if not isinstance(questions, list) or not questions:
        raise ValueError(f'期末真题练习题目列表无效：{identity}')
    seen_ids = set()
    for index, raw_item in enumerate(questions, 1):
        at = f'{identity} 第 {index} 题'
        if not isinstance(raw_item, dict):
            raise ValueError(f'{at}格式无效')
        q = raw_item['question'] if isinstance(raw_item.get('question'), dict) else raw_item
        raw_id = q.get('id', q.get('question_id'))
        if not _non_empty_str(raw_id):
            raise ValueError(f'{at}缺少 ID')
        qid = raw_id.strip()
        if qid in RESERVED_QUESTION_IDS or qid in seen_ids:
            raise ValueError(f'{at} ID 无效或重复：{qid}')
        seen_ids.add(qid)

        raw_type = q.get('type', q.get('question_type'))
        qtype = PRACTICE_TYPE_ALIASES.get(raw_type.strip()) if isinstance(raw_type, str) else None
        if not qtype:
            raise ValueError(f'{at}题型不支持：{raw_type}')

        stem = q.get('stem', q.get('title', q.get('content')))
        if not _non_empty_str(stem):
            raise ValueError(f'{at}缺少题干')

        analysis = q.get('analysis', q.get('explanation', q.get('solution', '')))
        if analysis is None:
            analysis = ''
        if not isinstance(analysis, str):
            raise ValueError(f'{at}解析格式无效')

        raw_options = q.get('options', q.get('choices', []))
        if isinstance(raw_options, dict):
            raw_options = [{'id': k, 'text': v} for k, v in raw_options.items()]
        if not isinstance(raw_options, list):
            raise ValueError(f'{at}选项格式无效')
        options = []
        for j, opt in enumerate(raw_options):
            if isinstance(opt, str):
                options.append({'id': chr(65 + j), 'text': opt})
            elif isinstance(opt, dict):
                oid = opt.get('id', opt.get('key', chr(65 + j)))
                otext = opt.get('text', opt.get('content', opt.get('label', '')))
                if not isinstance(oid, str) or not isinstance(otext, str):
                    raise ValueError(f'{at}选项条目无效')
                options.append({'id': oid.strip(), 'text': otext})
            else:
                raise ValueError(f'{at}选项条目无效')
        if qtype == 'boolean' and not options:
            options = [{'id': 'true', 'text': '正确'}, {'id': 'false', 'text': '错误'}]
        if qtype in {'single', 'multiple', 'boolean'}:
            if len(options) < 2:
                raise ValueError(f'{at}至少需要两个选项')
            opt_ids = set()
            for opt in options:
                if not opt['id'] or opt['id'] in opt_ids or not opt['text'].strip():
                    raise ValueError(f'{at}选项 ID 重复或内容为空')
                opt_ids.add(opt['id'])

        answer_verified = q.get('answerVerified')
        if answer_verified is not None and not isinstance(answer_verified, bool):
            raise ValueError(f'{at} answerVerified 必须为布尔值')

        raw_answer = q.get('answer', q.get('correct_answer'))
        if qtype == 'boolean' and isinstance(raw_answer, bool):
            raw_answer = 'true' if raw_answer else 'false'

        if qtype == 'multiple':
            if raw_answer is None or raw_answer == '':
                raise ValueError(f'{at}缺少答案')
            if isinstance(raw_answer, list):
                values = [str(v).strip() for v in raw_answer]
            else:
                text = str(raw_answer).strip()
                try:
                    parsed = json.loads(text)
                    values = [str(v).strip() for v in parsed] if isinstance(parsed, list) else [
                        s for s in re.split(r'[,，;；\s]+', text) if s
                    ]
                except Exception:
                    values = [s for s in re.split(r'[,，;；\s]+', text) if s]
            opt_set = {opt['id'] for opt in options}
            if not values or len(set(values)) != len(values) or any(v not in opt_set for v in values):
                raise ValueError(f'{at}答案与选项 ID 不匹配')
        elif qtype in {'single', 'boolean'}:
            if raw_answer is None or raw_answer == '':
                raise ValueError(f'{at}缺少答案')
            values = [str(v).strip() for v in raw_answer] if isinstance(raw_answer, list) else [str(raw_answer).strip()]
            opt_set = {opt['id'] for opt in options}
            if len(values) != 1 or values[0] not in opt_set:
                raise ValueError(f'{at}答案与选项 ID 不匹配')
        elif qtype == 'fill':
            if isinstance(raw_answer, list):
                if not raw_answer or not all(_non_empty_str(str(v)) for v in raw_answer):
                    raise ValueError(f'{at}缺少有效答案')
            elif raw_answer is None or not _non_empty_str(str(raw_answer)):
                raise ValueError(f'{at}缺少有效答案')
        else:
            # solution
            ans_text = '\n'.join(str(v) for v in raw_answer) if isinstance(raw_answer, list) else str(raw_answer or '')
            if not ans_text.strip() and not analysis.strip() and answer_verified is not False:
                raise ValueError(f'{at}解答题缺少参考答案或解析')

        if 'acceptedAnswers' in q and (
            not isinstance(q['acceptedAnswers'], list)
            or not all(isinstance(v, str) for v in q['acceptedAnswers'])
        ):
            raise ValueError(f'{at} acceptedAnswers 必须为字符串数组')
        if 'difficulty' in q and q['difficulty'] not in {'easy', 'medium', 'hard'}:
            raise ValueError(f'{at} difficulty 无效')
        if 'section' in q and not isinstance(q['section'], str):
            raise ValueError(f'{at} section 必须为字符串')
        if 'number' in q and (isinstance(q['number'], bool) or not isinstance(q['number'], (str, int, float))):
            raise ValueError(f'{at} number 格式无效')
        if 'score' in q and (
            isinstance(q['score'], bool) or not isinstance(q['score'], (int, float)) or q['score'] <= 0
        ):
            raise ValueError(f'{at} score 必须为正数')
        if 'answerOrigin' in q and not isinstance(q['answerOrigin'], str):
            raise ValueError(f'{at} answerOrigin 必须为字符串')
    return len(questions)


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
    catalog_path = site / 'data/final-exams.json'
    if not sources and not catalog_path.exists():
        return {'papers': 0, 'sources': 0, 'pages': 0}
    schools_cfg = load_exam_schools(root)
    schools_by_id = schools_cfg['schoolsById']
    catalog = json.loads(catalog_path.read_text())
    if not sources and not catalog.get('papers'):
        return {'papers': 0, 'sources': 0, 'pages': 0}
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
                or not isinstance(year, str) or (year and not YEAR_RE.fullmatch(year))):
            raise ValueError(f'期末真题目录科目或学年无效：{identity}')
        if identity.startswith(f'{school_id}-'):
            body_id = identity[len(school_id) + 1:]
        elif schools_by_id[school_id].get('legacyUnprefixedIds'):
            body_id = identity
        else:
            raise ValueError(f'期末真题目录缺少学校前缀：{identity}')
        parts_meta = paper.get('parts')
        if not isinstance(parts_meta, dict):
            raise ValueError(f'期末真题目录 parts 无效：{identity}')
        has_question_count = 'questionCount' in paper
        if has_question_count and not _is_positive_int(paper['questionCount']):
            raise ValueError(f'期末真题目录题量无效：{identity}')
        if 'title' in paper and not _non_empty_str(paper['title']):
            raise ValueError(f'期末真题目录标题无效：{identity}')
        if (not validate_paper_body_id(body_id, subject_id, year) or identity in seen_papers
                or not SOURCE_ID.fullmatch(paper['revision'])
                or paper['term'] not in {'', 'spring', 'fall'} or paper['version'] not in {'', 'A', 'B'}
                or not parts_meta.keys() <= PARTS
                or (not has_question_count and (not parts_meta or not {'paper', 'combined'}.intersection(parts_meta)))):
            raise ValueError(f'期末真题目录有重复或无效条目：{identity}')
        seen_papers.add(identity)
        payload = (site / 'final-exams' / f"{identity}.{paper['revision']}.json").read_bytes()
        if sha256(payload).hexdigest()[:16] != paper['revision']:
            raise ValueError(f'期末真题转写摘要不符：{identity}')
        body = json.loads(payload)
        body_parts = body.get('parts', {})
        if not isinstance(body_parts, dict) or body['id'] != identity or body_parts.keys() != parts_meta.keys():
            raise ValueError(f'目录与转写稿不匹配：{identity}')
        has_questions = 'questions' in body
        if has_question_count != has_questions:
            raise ValueError(f'目录题量与正文 questions 不匹配：{identity}')
        if has_questions:
            actual_count = validate_practice_questions(body['questions'], identity)
            if actual_count != paper['questionCount']:
                raise ValueError(f'目录题量与实际题数不匹配：{identity}')
        if 'solutions' in body_parts:
            original_pages = [(page['source'], page['number']) for page in body_parts.get('paper', [])]
            solution_pages = [(page['source'], page['number']) for page in body_parts['solutions']]
            if 'answers' in body_parts or not original_pages or solution_pages != original_pages:
                raise ValueError(f'自编答案与题面不匹配：{identity}')
        for kind, pages in body_parts.items():
            if len(pages) != parts_meta[kind] or not pages:
                raise ValueError(f'目录与转写页数不匹配：{identity}/{kind}')
            for page in pages:
                key = (page['source'], page['number'])
                if key not in expected or (kind != 'solutions' and key in seen_pages) or not any(page['columns']):
                    raise ValueError(f'期末真题页码重复、越界或未扫描：{identity}/{key}')
                for column in page['columns']:
                    for line in column:
                        for mode, value, *fallback in line:
                            if (mode not in {'t', 'm', 'd', 'r', 'u', 'fig'} or not isinstance(value, str)
                                    or mode == 'fig' and (len(line) != 1 or not value.strip())
                                    or mode == 'd' and (len(line) != 1 or not value.strip())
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
