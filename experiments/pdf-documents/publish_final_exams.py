"""Publish source-linked final exams from reviewed Markdown and optional OCR drafts."""
import argparse
from base64 import b64encode
from collections import Counter
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
import sys

import fitz
from PIL import Image

CACHE = Path(__file__).resolve().parents[2] / '.cache/final-exam-ocr'
ROOT = CACHE.parents[1]
SOURCE = ROOT / 'question-bank/期末考试'
if str(ROOT / 'scripts') not in sys.path:
    sys.path.insert(0, str(ROOT / 'scripts'))
from final_exam_sources import (
    PRACTICE_PAPER_FORMAT,
    PRACTICE_TYPE_ALIASES,
    SLUG_RE,
    YEAR_RE,
    load_exam_schools,
    validate_paper_body_id,
    validate_practice_questions,
)
from rich_markdown import extract_math_spans, render_block_markdown
PRACTICE_PAPERS_DIR = ROOT / 'data/final-exam-papers'
# The printed cover sometimes supplies labels omitted by the filename.
COVER_LABELS = {
    'calculus-2006-2007': {'term': 'fall'},
    'calculus-2022-2023': {'term': 'fall', 'version': 'B'},
    'calculus-2023-2024': {'term': 'fall', 'version': 'B'},
    'calculus-2024-2025-a': {'term': 'fall'},
    'calculus-2024-2025-b': {'term': 'fall'},
    'calculus-2025-2026-a': {'term': 'fall'},
    'linear-2015-2016-spring': {'version': 'A'},
    'linear-2016-2017-fall': {'version': 'A'},
    'linear-2016-2017-spring': {'version': 'B'},
    'linear-2017-2018-fall': {'version': 'A'},
    'linear-2017-2018-spring': {'version': 'B'},
    'linear-2018-2019-fall': {'version': 'B'},
    'linear-2018-2019-spring': {'version': 'A'},
    'linear-2019-2020-fall': {'version': 'A'},
    'linear-2020-2021-fall': {'version': 'B'},
    'linear-2020-2021-spring': {'version': 'B'},
    'linear-2021-2022-fall': {'version': 'A'},
    'linear-2022-2023-fall': {'version': 'A'},
    'linear-2022-2023-spring': {'version': 'B'},
    'linear-2023-2024-fall': {'version': 'B'},
    'linear-2023-2024-spring': {'version': 'A'},
    'linear-2024-2025-fall': {'version': 'B'},
    'jnu-calculus-2010-2011-4c-a': {'term': 'fall'},
}
# Source page numbers at which the separately printed answer key starts.
SEPARATE_KEYS = {
    **{f'calculus-{year}-{year + 1}': 3 for year in range(2003, 2012)},
    'linear-2019-2020-fall': 2,
    'jnu-calculus-selftest-1': 3,
    'jnu-calculus-selftest-3': 4,
}


def write_json(path, value):
    temporary = path.with_suffix('.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n')
    temporary.replace(path)


# Optional parenthetical variant labels in filenames mapped to stable ASCII ID segments.
VARIANT_SLUGS = {
    '4学分': '4c',
    '5学分': '5c',
    '外招': 'ext',
    '外招生': 'ext',
    '内招': 'int',
    '内招生': 'int',
}


def _compile_filename_parser(schools_cfg):
    prefix_map = {}
    for school in schools_cfg['schools']:
        for prefix in school.get('prefixes', ()):
            if prefix in prefix_map and prefix_map[prefix] != school['id']:
                raise ValueError(f'期末真题学校前缀冲突：{prefix}')
            prefix_map[prefix] = school['id']
    subject_map = {}
    for subject_id, meta in schools_cfg['subjects'].items():
        for alias in meta['aliases']:
            if alias in subject_map and subject_map[alias] != subject_id:
                raise ValueError(f'期末真题科目别名冲突：{alias}')
            subject_map[alias] = subject_id
    prefix_pattern = '|'.join(re.escape(p) for p in sorted(prefix_map, key=len, reverse=True))
    subject_pattern = '|'.join(re.escape(a) for a in sorted(subject_map, key=len, reverse=True))
    variant_pattern = '|'.join(re.escape(v) for v in sorted(VARIANT_SLUGS, key=len, reverse=True))
    school_group = f'(?P<school>{prefix_pattern})?' if prefix_pattern else ''
    pattern = re.compile(
        rf'{school_group}(?P<subject>{subject_pattern})'
        r'(?:(?P<year>\d{4}-\d{4})|(?P<past>往届))?'
        r'(?P<term>春|秋季?)?'
        rf'(?:\((?P<variant>{variant_pattern})\))?'
        r'(?P<kind>期末试卷|期中试卷|模拟试卷|自测题\d+)'
        r'(?:\((?P<leading>[AB])卷\))?(?P<role>参考答案|答案|\+答案|\(含答案\))?'
        r'(?:\((?P<trailing>[AB])卷\))?\.pdf'
    )
    return pattern, prefix_map, subject_map


def read_pdf(path, schools_cfg=None):
    if schools_cfg is None:
        schools_cfg = load_exam_schools(ROOT)
    relative = path.relative_to(SOURCE)
    if len(relative.parts) == 1:
        dir_school = None
    elif len(relative.parts) == 2:
        dir_school = relative.parts[0]
        if dir_school not in schools_cfg['schoolsById']:
            raise ValueError(f'未登记的期末试卷学校目录：{dir_school}')
    else:
        raise ValueError(f'不支持的期末试卷目录层级：{relative.as_posix()}')
    pattern, prefix_map, subject_map = _compile_filename_parser(schools_cfg)
    match = pattern.fullmatch(path.name)
    if not match:
        raise ValueError('未登记的期末试卷命名：' + path.name)
    group = match.groupdict()
    name_school = prefix_map.get(group.get('school')) if group.get('school') else None
    if dir_school and name_school and dir_school != name_school:
        raise ValueError(f'期末试卷目录与文件名前缀学校不一致：{relative.as_posix()}')
    school_id = dir_school or name_school
    if not school_id:
        raise ValueError('未指定期末试卷所属学校：' + relative.as_posix())
    subject = subject_map[group['subject']]
    year = group['year'] or ''
    is_past = bool(group['past'])
    kind = group['kind']
    if kind == '期末试卷' and not year and not is_past:
        raise ValueError('期末试卷文件名须包含学年或「往届」：' + path.name)
    term = {'春': 'spring', '秋': 'fall', '秋季': 'fall', None: ''}[group['term']]
    version = group['leading'] or group['trailing'] or ''
    variant_slug = VARIANT_SLUGS[group['variant']] if group['variant'] else ''
    if kind == '期末试卷':
        kind_slug = ''
    elif kind == '期中试卷':
        kind_slug = 'midterm'
    elif kind == '模拟试卷':
        kind_slug = 'mock'
    elif kind.startswith('自测题'):
        kind_slug = f"selftest-{kind[len('自测题'):]}"
    else:
        raise ValueError('未知的试卷类型：' + path.name)
    base_parts = [subject, year or ('past' if is_past else ''), term, kind_slug, variant_slug, version.lower()]
    base_id = '-'.join(part for part in base_parts if part)
    if not validate_paper_body_id(base_id, subject, year):
        raise ValueError(f'生成的试卷 ID 格式无效：{base_id}（{path.name}）')
    paper_id = base_id if schools_cfg['schoolsById'][school_id].get('legacyUnprefixedIds') else f'{school_id}-{base_id}'
    paper = {
        'id': paper_id,
        'school': school_id,
        'subject': subject,
        'year': year,
        'term': term,
        'version': version,
        **COVER_LABELS.get(paper_id, {}),
    }
    digest = sha256(path.read_bytes()).hexdigest()
    with fitz.open(path) as doc:
        pages = len(doc)
    source = {'path': path.relative_to(ROOT).as_posix(), 'sha256': digest, 'pages': pages}
    role = 'paper' if not group['role'] else 'answers' if group['role'] in {'答案', '参考答案'} else 'combined'
    return paper, source, role


def page_roles(paper, source, role):
    count = source['pages']
    first_answer = SEPARATE_KEYS.get(paper['id']) if role == 'combined' else None
    if first_answer:
        if count < first_answer:
            raise ValueError('合订卷页数与已核对的题答分界不符：' + source['path'])
        return [('paper' if i < first_answer else 'answers', i) for i in range(1, count + 1)]
    return [(role, i) for i in range(1, count + 1)]


def source_figure(source, page_number, caption, box):
    with fitz.open(source) as pdf:
        page = pdf[page_number - 1]
        rect = fitz.Rect(*map(int, box.split(',')))
        if rect.is_empty or not page.rect.contains(rect):
            raise ValueError(f'插图范围无效：{source.name}/{page_number}/{box}')
        pixels = page.get_pixmap(matrix=fitz.Matrix(3, 3), clip=rect, colorspace=fitz.csGRAY)
    image = Image.frombytes('L', (pixels.width, pixels.height), pixels.samples)
    output = BytesIO()
    image.save(output, 'WEBP', lossless=True)
    return ['fig', caption, b64encode(output.getvalue()).decode('ascii')]


def _tokenize_inline_line(text, path_name, line_number):
    tokens = text.split('$')
    if len(tokens) % 2 == 0 or not all(tokens[1::2]):
        raise ValueError(f'公式分隔符错误：{path_name}:{line_number}')
    return [['m' if index % 2 else 't', token]
            for index, token in enumerate(tokens) if token]


def read_columns(path, source=None, page_number=None):
    lines = []
    raw_lines = path.read_text().splitlines()
    idx = 0
    total = len(raw_lines)
    while idx < total:
        line = raw_lines[idx]
        line_number = idx + 1
        stripped = line.strip()
        if not stripped:
            idx += 1
            continue
        if line.startswith('!['):
            figure = re.fullmatch(r'!\[([^\]]+)\]\(pdf:(\d+,\d+,\d+,\d+)\)', line)
            if not figure or not source:
                raise ValueError(f'插图标记无效：{path.name}:{line_number}')
            lines.append([source_figure(source, page_number, *figure.groups())])
            idx += 1
            continue
        if stripped == '$$':
            start_number = line_number
            idx += 1
            block = []
            closed = False
            while idx < total:
                if raw_lines[idx].strip() == '$$':
                    closed = True
                    idx += 1
                    break
                block.append(raw_lines[idx])
                idx += 1
            if not closed:
                raise ValueError(f'公式分隔符错误：{path.name}:{start_number}')
            latex = '\n'.join(block).strip()
            if not latex:
                raise ValueError(f'公式分隔符错误：{path.name}:{start_number}')
            lines.append([['d', latex]])
            continue
        if stripped.startswith('$$'):
            if stripped.endswith('$$') and len(stripped) > 4 and '$$' not in stripped[2:-2]:
                latex = stripped[2:-2].strip()
                if not latex:
                    raise ValueError(f'公式分隔符错误：{path.name}:{line_number}')
                lines.append([['d', latex]])
                idx += 1
                continue
            start_number = line_number
            block = [stripped[2:]]
            idx += 1
            closed = False
            while idx < total:
                cur = raw_lines[idx]
                if cur.strip().endswith('$$'):
                    tail = cur.strip()[:-2]
                    if tail:
                        block.append(tail)
                    closed = True
                    idx += 1
                    break
                block.append(cur)
                idx += 1
            if not closed:
                raise ValueError(f'公式分隔符错误：{path.name}:{start_number}')
            latex = '\n'.join(block).strip()
            if not latex:
                raise ValueError(f'公式分隔符错误：{path.name}:{start_number}')
            lines.append([['d', latex]])
            continue
        if '$$' in line:
            parts = line.split('$$')
            if len(parts) % 2 == 0 or not all(p.strip() for p in parts[1::2]):
                raise ValueError(f'公式分隔符错误：{path.name}:{line_number}')
            for part_index, part in enumerate(parts):
                if part_index % 2:
                    lines.append([['d', part.strip()]])
                elif part.strip():
                    lines.append(_tokenize_inline_line(part, path.name, line_number))
            idx += 1
            continue
        lines.append(_tokenize_inline_line(line, path.name, line_number))
        idx += 1
    if not lines:
        raise ValueError('转写内容为空：' + path.name)
    return [lines]


def _run_check_latex(inline_texts, display_texts):
    payload = {
        'inline': sorted(inline_texts),
        'display': sorted(display_texts),
    }
    render = subprocess.run(
        ['node', str(ROOT / 'experiments/pdf-documents/check_latex.cjs')],
        input=json.dumps(payload, ensure_ascii=False), capture_output=True, text=True, check=True)
    return json.loads(render.stdout)


def read_formulas(reviewed, use_ocr):
    formulas = {}
    if use_ocr:
        formulas = {row['id']: row for row in map(json.loads, (CACHE / 'formulas.jsonl').read_text().splitlines())}
    reviewed_inline = set()
    reviewed_display = set()
    for page in reviewed:
        for column in page:
            for line in column:
                standalone = len(line) == 1
                for token in line:
                    mode, text = token[0], token[1]
                    if mode == 'd' or (mode == 'm' and standalone):
                        reviewed_display.add(text)
                    elif mode == 'm':
                        reviewed_inline.add(text)
    ocr_inline = {row['text'] for row in formulas.values() if row['text'] and not row['truncated']}
    errors = _run_check_latex(reviewed_inline | ocr_inline, reviewed_display)
    for text in sorted(reviewed_inline):
        if errors['inline'][text]:
            raise ValueError(f'人工编写的行内公式存在 LaTeX 语法错误：{text}，{errors["inline"][text]}')
    for text in sorted(reviewed_display):
        if errors['display'][text]:
            raise ValueError(f'人工编写的块级公式存在 LaTeX 语法错误：{text}，{errors["display"][text]}')
    return formulas, errors['inline']


def compile_practice_questions(questions, identity):
    """Compile Markdown+LaTeX fields in practice paper questions and validate all math with KaTeX."""
    inline_math = set()
    display_math = set()
    compiled = []

    def collect(md_text):
        for is_display, expr in extract_math_spans(md_text or '', is_html=False):
            (display_math if is_display else inline_math).add(expr)

    for raw_item in questions:
        q = dict(raw_item['question']) if isinstance(raw_item.get('question'), dict) else dict(raw_item)
        raw_type = q.get('type', q.get('question_type'))
        qtype = PRACTICE_TYPE_ALIASES.get(raw_type.strip()) if isinstance(raw_type, str) else 'solution'

        stem_key = 'stem' if 'stem' in q else ('title' if 'title' in q else 'content')
        raw_stem = q.get(stem_key, '')
        collect(raw_stem)
        q[stem_key] = render_block_markdown(raw_stem)

        analysis_key = 'analysis' if 'analysis' in q else ('explanation' if 'explanation' in q else ('solution' if 'solution' in q else 'analysis'))
        raw_analysis = q.get(analysis_key)
        if isinstance(raw_analysis, str) and raw_analysis.strip():
            collect(raw_analysis)
            q[analysis_key] = render_block_markdown(raw_analysis)

        if 'options' in q or 'choices' in q:
            opt_key = 'options' if 'options' in q else 'choices'
            raw_opts = q[opt_key]
            if isinstance(raw_opts, dict):
                raw_opts = [{'id': k, 'text': v} for k, v in raw_opts.items()]
            if isinstance(raw_opts, list):
                new_opts = []
                for j, opt in enumerate(raw_opts):
                    if isinstance(opt, str):
                        collect(opt)
                        new_opts.append({'id': chr(65 + j), 'text': render_block_markdown(opt)})
                    elif isinstance(opt, dict):
                        opt_copy = dict(opt)
                        text_key = 'text' if 'text' in opt_copy else ('content' if 'content' in opt_copy else 'label')
                        raw_opt_text = opt_copy.get(text_key, '')
                        collect(raw_opt_text)
                        opt_copy[text_key] = render_block_markdown(raw_opt_text)
                        new_opts.append(opt_copy)
                    else:
                        new_opts.append(opt)
                q[opt_key] = new_opts

        if qtype == 'solution':
            ans_key = 'answer' if 'answer' in q else ('correct_answer' if 'correct_answer' in q else None)
            if ans_key is not None:
                raw_ans = q[ans_key]
                ans_text = '\n'.join(str(v) for v in raw_ans) if isinstance(raw_ans, list) else (raw_ans if isinstance(raw_ans, str) else '')
                if ans_text.strip():
                    collect(ans_text)
                    q[ans_key] = render_block_markdown(ans_text)

        compiled.append({**raw_item, 'question': q} if isinstance(raw_item.get('question'), dict) else q)

    if inline_math or display_math:
        errors = _run_check_latex(inline_math, display_math)
        for text, err in errors['inline'].items():
            if err:
                raise ValueError(f'练习卷 {identity} 行内公式存在 LaTeX 语法错误：{text}，{err}')
        for text, err in errors['display'].items():
            if err:
                raise ValueError(f'练习卷 {identity} 块级公式存在 LaTeX 语法错误：{text}，{err}')
    return compiled


def original_formula(identity):
    with Image.open(CACHE / 'crops' / (identity + '.png')) as bitmap:
        bitmap.thumbnail((950, 190), Image.Resampling.LANCZOS)
        output = BytesIO()
        bitmap.save(output, 'WEBP', quality=88, method=2)
    return b64encode(output.getvalue()).decode('ascii')


# These repeated OCR blocks come from the publisher's overprint and promos.
MARK_FRAGMENTS = {
    'NEU', 'VEU', '台帮', '台邦', '助', '合集最后新加', '《无穷级数》',
    '第1~6章', '第7章线性空间与线性变换',
}
MARK_TEXT = re.compile(
    r'《?东大(?:高数|线代)速成课》?|[5５]小时速通(?:高数|线代)|'
    r'获取更多(?:高数|线代)资料|东大学习互助平台|公众号[:：]?NEU学习帮|'
    r'QQ(?:群)?[:：]?780307222|(?:B站|抖音)[:：]?翰林苑长'
)


def clean_text(text):
    text = MARK_TEXT.sub('', text).strip()
    return '' if text in MARK_FRAGMENTS else text


def convert_columns(record, formulas, errors):
    def convert(token):
        if token['kind'] == 'text':
            text = clean_text(token['text'])
            return ['t', text] if text else None
        result = formulas[token['id']]
        text = result['text']
        if not text or result['truncated'] or errors.get(text) or '$' in text or re.search(r'\\(?:\)|\])', text):
            return ['u', text, original_formula(token['id'])]
        if result['confidence'] < .82 or result['minimumTokenConfidence'] < .35:
            return ['r', text]
        return ['m', text]
    columns = []
    for column in record['columns']:
        lines = []
        for line in column:
            tokens = [result for token in line if (result := convert(token)) is not None]
            if tokens:
                lines.append(tokens)
        if lines:
            columns.append(lines)
    return columns


def read_reviews(documents, allow_ocr):
    directory = Path(__file__).with_name('final-exam-reviewed')
    unused = set(directory.glob('*.md'))
    registry = json.loads((ROOT / 'data/final-exam-sources.json').read_text())
    known = {s['path']: s['sha256'] for s in registry['sources']}
    reviews = {}
    for paper, source, role in documents:
        path, digest = source['path'], source['sha256']
        if path in known and known[path] != digest:
            raise ValueError(f'原卷发生变动，请重新核对转写与来源登记：{path}')
        for kind, number in page_roles(paper, source, role):
            suffix = '' if kind == 'paper' else '-' + kind
            md = directory / f"{paper['id']}{suffix}-{number}.md"
            if not md.is_file():
                if allow_ocr:
                    continue
                raise ValueError(f'缺少校对稿：{md.name}（{path} 第 {number} 页）')
            if md not in unused or (digest, number) in reviews:
                raise ValueError(f'校对稿与原卷页面重复匹配：{md.name}')
            reviews[digest, number] = read_columns(md, ROOT / path, number)
            unused.remove(md)
    if unused:
        raise ValueError('转写未匹配原件：' + ', '.join(sorted(p.name for p in unused)))
    return reviews


def load_practice_papers(schools_cfg, directory=None):
    target_dir = Path(directory) if directory is not None else PRACTICE_PAPERS_DIR
    if not target_dir.exists():
        return {}
    schools_by_id = schools_cfg['schoolsById']
    subjects_by_id = schools_cfg['subjects']
    papers = {}
    for path in sorted(target_dir.glob('*.json')):
        data = json.loads(path.read_text())
        if not isinstance(data, dict) or data.get('format') != PRACTICE_PAPER_FORMAT:
            raise ValueError(f'期末真题练习卷格式不支持：{path.name}')
        identity = data.get('id')
        if not isinstance(identity, str) or identity != path.stem:
            raise ValueError(f'期末真题练习卷 id 与文件名不一致：{path.name}')
        if identity in papers:
            raise ValueError(f'期末真题练习卷 id 重复：{identity}')
        school_id = data.get('school')
        subject_id = data.get('subject')
        year = data.get('year', '')
        term = data.get('term', '')
        version = data.get('version', '')
        title = data.get('title')
        if school_id not in schools_by_id:
            raise ValueError(f'期末真题练习卷学校未登记：{identity}/{school_id}')
        if not isinstance(subject_id, str) or not SLUG_RE.fullmatch(subject_id) or subject_id not in subjects_by_id:
            raise ValueError(f'期末真题练习卷科目未登记：{identity}/{subject_id}')
        if not isinstance(year, str) or (year and not YEAR_RE.fullmatch(year)):
            raise ValueError(f'期末真题练习卷学年无效：{identity}/{year}')
        if term not in {'', 'spring', 'fall'} or version not in {'', 'A', 'B'}:
            raise ValueError(f'期末真题练习卷学期或卷别无效：{identity}')
        if identity.startswith(f'{school_id}-'):
            body_id = identity[len(school_id) + 1:]
        elif schools_by_id[school_id].get('legacyUnprefixedIds'):
            body_id = identity
        else:
            raise ValueError(f'期末真题练习卷缺少学校前缀：{identity}')
        if not validate_paper_body_id(body_id, subject_id, year):
            raise ValueError(f'期末真题练习卷 id 格式无效：{identity}')
        if title is not None and (not isinstance(title, str) or not title.strip()):
            raise ValueError(f'期末真题练习卷标题无效：{identity}')
        questions = data.get('questions')
        validate_practice_questions(questions, identity)
        meta = {
            'id': identity,
            'school': school_id,
            'subject': subject_id,
            'year': year,
            'term': term,
            'version': version,
            **({'title': title.strip()} if isinstance(title, str) and title.strip() else {}),
        }
        papers[identity] = {'meta': meta, 'questions': questions}
    return papers


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--allow-ocr', action='store_true', help='缺少校对稿时可使用本地 OCR 草稿')
    args = parser.parse_args()
    schools_cfg = load_exam_schools(ROOT)
    pdf_paths = sorted(
        (p for p in SOURCE.rglob('*.pdf') if not any(part.startswith('.') for part in p.relative_to(SOURCE).parts)),
        key=lambda p: p.relative_to(ROOT).as_posix(),
    )
    documents = [read_pdf(path, schools_cfg) for path in pdf_paths]
    sources, catalog, bodies = [], {}, {}
    reviewed = read_reviews(documents, args.allow_ocr)
    solution_dir = Path(__file__).with_name('final-exam-solutions')
    solutions = {}
    for path in sorted(solution_dir.glob('*.md')):
        identity, number = path.stem.rsplit('-', 1)
        solutions.setdefault(identity, {})[int(number)] = read_columns(path)
    formulas, errors = read_formulas([
        *reviewed.values(),
        *(columns for solution in solutions.values() for columns in solution.values()),
    ], use_ocr=len(reviewed) < sum(source['pages'] for _, source, _ in documents))
    counts = Counter()
    for paper, source, role in documents:
        identity, digest = paper['id'], source['sha256']
        parts = bodies.setdefault(identity, {})
        catalog[identity] = paper
        sources.append(source)
        for kind, number in page_roles(paper, source, role):
            verified = (digest, number) in reviewed
            record = None if verified else json.loads((CACHE / 'pages' / f'{digest}-{number}.json').read_text())
            columns = reviewed[digest, number] if verified else convert_columns(record, formulas, errors)
            page = {'source': digest[:16], 'number': number, 'columns': columns}
            if verified:
                page['reviewed'] = True
                counts['reviewedPages'] += 1
            modes = Counter(token[0] for column in columns for line in column for token in line)
            counts['figures'] += modes['fig']
            counts['textBlocks'] += modes['t']
            counts['renderableFormulas'] += modes['m'] + modes['d'] + modes['r']
            counts['displayFormulas'] += modes['d']
            counts['uncertainFormulas'] += modes['r']
            counts['unrenderableFormulas'] += modes['u']
            parts.setdefault(kind, []).append(page)
            counts['pages'] += 1

    body_dir = ROOT / 'dist/final-exams'
    if not body_dir.exists():
        body_dir.mkdir()
    for identity, answers in solutions.items():
        parts = bodies[identity]
        paper_pages = parts.get('paper', [])
        if 'answers' in parts or set(answers) != {page['number'] for page in paper_pages}:
            raise ValueError('自编答案需对应完整的无答案试卷：' + identity)
        parts['solutions'] = [{'source': page['source'], 'number': page['number'],
                               'columns': answers[page['number']]} for page in paper_pages]
    practice_papers = load_practice_papers(schools_cfg)
    for identity, entry in practice_papers.items():
        if identity in catalog:
            if catalog[identity]['school'] != entry['meta']['school']:
                raise ValueError(f'期末真题练习卷与 PDF 原卷学校不一致：{identity}')
            if 'title' in entry['meta']:
                catalog[identity]['title'] = entry['meta']['title']
        else:
            catalog[identity] = entry['meta']
            bodies[identity] = {}
            counts['practiceOnlyPapers'] += 1
    papers = []
    for identity, paper in sorted(catalog.items(), reverse=True):
        body = {'id': identity, 'parts': bodies[identity]}
        extra_meta = {}
        if identity in practice_papers:
            questions = compile_practice_questions(practice_papers[identity]['questions'], identity)
            body['questions'] = questions
            extra_meta['questionCount'] = len(questions)
            counts['practicePapers'] += 1
            counts['practiceQuestions'] += len(questions)
        encoded = json.dumps(body, ensure_ascii=False, separators=(',', ':')) + '\n'
        revision = sha256(encoded.encode()).hexdigest()[:16]
        write_json(body_dir / f'{identity}.{revision}.json', body)
        papers.append({
            **paper,
            'parts': {kind: len(value) for kind, value in body['parts'].items()},
            **extra_meta,
            'revision': revision,
        })
    published = {f"{row['id']}.{row['revision']}.json" for row in papers}
    for path in body_dir.glob('*.json'):
        if path.name not in published:
            path.unlink()
    write_json(ROOT / 'data/final-exam-sources.json', {'format': 'zhixing.final-exam-sources.v1', 'sources': sources})
    catalog_schools = [
        {'id': s['id'], 'name': s['name'], **({'shortName': s['shortName']} if s.get('shortName') else {})}
        for s in schools_cfg['schools']
    ]
    catalog_subjects = {sid: meta['name'] for sid, meta in schools_cfg['subjects'].items()}
    write_json(ROOT / 'dist/data/final-exams.json', {
        'format': 'zhixing.final-exams.v1',
        'defaultSchool': schools_cfg['defaultSchool'],
        'schools': catalog_schools,
        'subjects': catalog_subjects,
        'papers': papers,
    })
    CACHE.mkdir(parents=True, exist_ok=True)
    write_json(CACHE / 'report.json', {'papers': len(catalog), 'sources': len(sources), **counts})
    print({'papers': len(catalog), 'sources': len(sources), **counts})


if __name__ == '__main__':
    main()
