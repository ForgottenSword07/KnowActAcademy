"""Import a course pack (meta.json, taxonomy.json, questions.jsonl, assets/) into data/packs/<pack_id>/."""
import argparse
import hashlib
import html
import json
from pathlib import Path
import re
import shutil
import tempfile

from course_packs import validate_pack
from rich_markdown import render_block_markdown, render_inline_md

ROOT = Path(__file__).resolve().parents[1]
DIFFICULTY_MAP = {1: 'easy', 2: 'easy', 3: 'medium', 4: 'hard', 5: 'hard'}
TYPE_MAP = {'solve': 'solution', 'proof': 'solution', 'single': 'single', 'multiple': 'multiple', 'fill': 'fill', 'boolean': 'boolean'}


def sha256_bytes(data):
    return hashlib.sha256(data).hexdigest()


def sha256_file(path):
    return sha256_bytes(path.read_bytes())


md_to_html = render_block_markdown


def figures_to_html(figures, pack_id, source_assets, target_assets, asset_manifest):
    parts = []
    for fig in figures or []:
        rel = Path(fig['path'])
        src = source_assets / rel.name
        if not src.is_file():
            raise FileNotFoundError(f'Missing figure asset: {src}')
        digest = sha256_file(src)
        expected = fig.get('sha256')
        if expected and digest != expected:
            raise ValueError(f'Asset SHA-256 mismatch for {src}: {digest} != {expected}')
        target_assets.mkdir(parents=True, exist_ok=True)
        dst = target_assets / rel.name
        shutil.copyfile(src, dst)
        asset_manifest[rel.name] = {'sha256': digest, 'bytes': dst.stat().st_size}
        alt = html.escape(fig.get('alt') or '题目插图', quote=True)
        caption = fig.get('caption')
        cap_html = f'<br><small>{html.escape(caption)}</small>' if caption else ''
        parts.append(f'<p><img src="./course-pack-assets/{pack_id}/{rel.name}" alt="{alt}">{cap_html}</p>')
    return ''.join(parts)


def build_chapters(taxonomy, chapter_prefix='', textbook_id=None):
    def map_id(raw_id):
        if not chapter_prefix or raw_id.startswith(chapter_prefix):
            return raw_id
        return f'{chapter_prefix}{raw_id}'

    nodes = taxonomy['nodes']
    by_id = {n['id']: n for n in nodes}
    id_map = {n['id']: map_id(n['id']) for n in nodes}
    chapters = []
    children_map = {}
    for n in nodes:
        if n['level'] == 1:
            ch = {
                'id': id_map[n['id']],
                'name': f"{n['chapter_ref']} {n['name']}" if n.get('chapter_ref') else n['name'],
                'children': [],
            }
            if textbook_id:
                ch['textbookId'] = textbook_id
            chapters.append(ch)
        elif n.get('parent_id'):
            child = {
                'id': id_map[n['id']],
                'name': n['name'],
            }
            if textbook_id:
                child['textbookId'] = textbook_id
            children_map.setdefault(id_map.get(n['parent_id'], map_id(n['parent_id'])), []).append(child)
    valid_ids = set()
    for ch in chapters:
        ch['children'] = children_map.get(ch['id'], [])
        valid_ids.add(ch['id'])
        for child in ch['children']:
            valid_ids.add(child['id'])
    return chapters, valid_ids, by_id, id_map


def grading_fields(rec, qtype, figures):
    """Keep answer IDs and fill-in values separate from formatted feedback."""
    value = (rec['answer'].get('md') or '').strip()
    if qtype == 'solution':
        return [], md_to_html(value) + figures(rec['answer'])
    if not value:
        raise ValueError(f"题目缺少判分答案：{rec['id']}")
    if qtype == 'fill':
        return [], value

    raw_options = rec.get('options') or rec['stem'].get('options') or []
    if qtype == 'boolean' and not raw_options:
        raw_options = [{'id': 'true', 'text': '正确'}, {'id': 'false', 'text': '错误'}]
        value = value.lower()
    if isinstance(raw_options, dict):
        raw_options = [{'id': key, 'text': text} for key, text in raw_options.items()]
    if not isinstance(raw_options, list):
        raise ValueError(f"选项格式错误：{rec['id']}")
    options = []
    for i, option in enumerate(raw_options):
        if isinstance(option, str):
            option = {'text': option}
        if not isinstance(option, dict):
            raise ValueError(f"选项格式错误：{rec['id']}")
        key = str(option.get('id', option.get('key', chr(65 + i)))).strip()
        text = md_to_html(option.get('md', option.get('text', ''))) + figures(option)
        options.append({'id': key, 'text': text})
    keys = {o['id'] for o in options}
    if len(keys) < 2 or len(keys) != len(options) or '' in keys or any(not o['text'] for o in options):
        raise ValueError(f"选项缺失、为空或重复：{rec['id']}")
    if qtype == 'multiple':
        answers = json.loads(value) if value.startswith('[') else re.split(r'[,，、;；\s]+', value)
    else:
        answers = [value]
    if not answers or any(not isinstance(a, str) or a not in keys for a in answers) or len(set(answers)) != len(answers):
        raise ValueError(f"答案与选项不匹配：{rec['id']}")
    return options, answers if qtype == 'multiple' else value


def import_pack(
    source_dir,
    pack_id,
    symbol='C',
    include_quarantined=False,
    extends_subject_id=None,
    textbook_id=None,
    textbook_name=None,
    school=None,
    default_textbook_name=None,
):
    if not re.fullmatch(r'[a-z0-9][a-z0-9-]*', pack_id):
        raise ValueError('课程包 ID 只能包含小写字母、数字和连字符，且不能以连字符开头')
    if extends_subject_id is not None:
        if not re.fullmatch(r'[a-z0-9][a-z0-9-]*', extends_subject_id):
            raise ValueError('extends_subject_id 只能包含小写字母、数字和连字符')
        if not textbook_id or not re.fullmatch(r'[a-z0-9][a-z0-9-]*', textbook_id) or textbook_id == 'default':
            raise ValueError('扩展已有科目时必须提供合法的 --textbook-id（且不能为 default）')
    packs = ROOT / 'data' / 'packs'
    target = packs / pack_id
    if target.is_symlink() or (target.exists() and not (target / 'pack.json').is_file()):
        raise ValueError(f'无法替换非课程包目录：{target}')
    packs.mkdir(parents=True, exist_ok=True)
    # Stage outside the pack discovery directory. A missing figure or malformed
    # record must not remove a previously working pack.
    with tempfile.TemporaryDirectory(dir=packs.parent, prefix='.import-') as temp:
        staged = Path(temp) / 'new-pack'
        staged.mkdir()
        stats = _write_pack(
            Path(source_dir),
            pack_id,
            symbol,
            include_quarantined,
            staged,
            extends_subject_id=extends_subject_id,
            textbook_id=textbook_id,
            textbook_name=textbook_name,
            school=school,
            default_textbook_name=default_textbook_name,
        )
        previous = Path(temp) / 'previous-pack'
        if target.exists():
            target.rename(previous)
        try:
            staged.rename(target)
        except OSError:
            if previous.exists():
                previous.rename(target)
            raise
        return stats


def _write_pack(
    source_dir,
    pack_id,
    symbol,
    include_quarantined,
    out_dir,
    extends_subject_id=None,
    textbook_id=None,
    textbook_name=None,
    school=None,
    default_textbook_name=None,
):
    meta = json.loads((source_dir / 'meta.json').read_text(encoding='utf-8'))
    taxonomy = json.loads((source_dir / 'taxonomy.json').read_text(encoding='utf-8'))
    raw_lines = (source_dir / 'questions.jsonl').read_text(encoding='utf-8').splitlines()
    records = [json.loads(line) for line in raw_lines if line.strip()]

    target_subject_id = extends_subject_id or pack_id
    chapter_prefix = f'{textbook_id}-' if extends_subject_id else ''
    chapters, valid_chapter_ids, node_map, id_map = build_chapters(
        taxonomy,
        chapter_prefix=chapter_prefix,
        textbook_id=textbook_id if extends_subject_id else None,
    )
    target_assets = out_dir / 'assets'
    asset_manifest = {}
    source_assets = source_dir / 'assets'

    def figures(part):
        return figures_to_html(part.get('figures'), pack_id, source_assets, target_assets, asset_manifest)

    questions = []
    skipped_quarantined = 0
    for rec in records:
        quality = rec.get('quality') or {}
        is_quarantined = bool(quality.get('quarantined'))
        if is_quarantined and not include_quarantined:
            skipped_quarantined += 1
            continue
        kp_ids = (rec.get('tags') or {}).get('kp_ids') or []
        chapter_id = next((id_map[k] for k in kp_ids if k in id_map and id_map[k] in valid_chapter_ids), chapters[0]['id'])
        qtype = TYPE_MAP.get(rec.get('type'), 'solution')
        stem_html = md_to_html(rec['stem']['md']) + figures(rec['stem'])
        options, answer = grading_fields(rec, qtype, figures)
        solution_html = md_to_html(rec['solution']['md']) + figures(rec['solution'])
        if qtype != 'solution':
            solution_html = figures(rec['answer']) + solution_html
        raw_diff = (rec.get('tags') or {}).get('difficulty', 3)
        difficulty = DIFFICULTY_MAP.get(raw_diff, 'medium')
        src = rec.get('source') or {}
        ans_origin = (rec.get('answer') or {}).get('origin')
        source_label = src.get('ref') or rec['id']
        plain_stem = html.unescape(re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', stem_html)).strip())
        tags = list(dict.fromkeys([
            *(rec.get('tags') or {}).get('keywords', []),
            meta['name'],
        ]))
        questions.append({
            'id': rec['id'],
            'subjectId': target_subject_id,
            'chapterId': chapter_id,
            **({'textbookId': textbook_id} if extends_subject_id else {}),
            'type': qtype,
            'stem': stem_html,
            'options': options,
            'answer': answer,
            'analysis': solution_html,
            'acceptedAnswers': rec.get('acceptedAnswers', []),
            'difficulty': difficulty,
            'tags': tags,
            'concepts': [node_map[k]['name'] for k in kp_ids if k in node_map],
            'sourceLabel': source_label,
            'searchText': f'{source_label} {plain_stem}',
            'answerVerified': not is_quarantined,
            **({'answerOrigin': ans_origin} if ans_origin else {}),
            'analysisMissing': not bool(solution_html.strip()),
            'source': {
                'format': 'pack',
                'packId': pack_id,
                'batch': src.get('batch'),
                'ref': source_label,
                'rights': src.get('rights'),
                'url': src.get('url'),
                **({'answerOrigin': ans_origin} if ans_origin else {}),
            },
        })

    if not questions:
        raise ValueError('没有可导入的题目，已保留原课程包')
    subject = {
        'id': target_subject_id,
        'name': meta['name'],
        'description': meta.get('description', ''),
        'symbol': symbol,
        'chapters': chapters,
    }
    pack_data = {
        'format': 'zhixing.course-pack.v1',
        'id': pack_id,
        'courseCode': meta.get('code'),
        'subject': subject,
        'questions': questions,
        'assets': dict(sorted(asset_manifest.items())),
        'notes': meta.get('known_notes', []),
        'stats': {
            'sourceTotal': len(records),
            'included': len(questions),
            'skippedQuarantined': skipped_quarantined,
            'assets': len(asset_manifest),
        },
    }
    if extends_subject_id:
        tb = {
            'id': textbook_id,
            'name': (textbook_name or meta['name']).strip(),
        }
        if school:
            tb['school'] = school.strip()
        pack_data['extendsSubjectId'] = extends_subject_id
        pack_data['textbook'] = tb
        if default_textbook_name:
            pack_data['defaultTextbookName'] = default_textbook_name.strip()
    validate_pack(pack_data, out_dir)
    payload = json.dumps(pack_data, ensure_ascii=False, indent=2) + '\n'
    (out_dir / 'pack.json').write_text(payload, encoding='utf-8')
    return pack_data['stats']


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', help='Directory containing meta.json, taxonomy.json, questions.jsonl, assets/')
    parser.add_argument('--id', required=True, help='Subject/pack id (e.g. chemistry or calculus-jnu)')
    parser.add_argument('--symbol', default='C', help='Short symbol shown in the course card')
    parser.add_argument('--include-quarantined', action='store_true', help='Include quarantined records as non-scorable')
    parser.add_argument('--extends', dest='extends_subject_id', default=None, help='Existing subject id to extend as a new textbook')
    parser.add_argument('--textbook-id', default=None, help='Textbook slug (required when --extends is set)')
    parser.add_argument('--textbook-name', default=None, help='Textbook display name (defaults to meta.name)')
    parser.add_argument('--school', default=None, help='Optional school slug (e.g. neu, jnu)')
    parser.add_argument('--default-textbook-name', default=None, help='Optional display name for the base subject default textbook')
    args = parser.parse_args()
    stats = import_pack(
        args.source,
        args.id,
        symbol=args.symbol,
        include_quarantined=args.include_quarantined,
        extends_subject_id=args.extends_subject_id,
        textbook_id=args.textbook_id,
        textbook_name=args.textbook_name,
        school=args.school,
        default_textbook_name=args.default_textbook_name,
    )
    print(json.dumps(stats, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
