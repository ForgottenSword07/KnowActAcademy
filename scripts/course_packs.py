"""Load, validate, compose, and verify external course packs at build time."""
import copy
import hashlib
import json
from pathlib import Path
import re
import shutil

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PACKS_DIR = Path('data/packs')
ASSET_PREFIX = 'course-pack-assets'
SLUG_RE = re.compile(r'^[a-z0-9][a-z0-9-]*$')
DEFAULT_SUBJECT_TEXTBOOKS = {
    'calculus': {'id': 'default', 'name': 'NEUMath', 'school': 'neu', 'isDefault': True},
    'linear': {'id': 'default', 'name': 'NEUMath', 'school': 'neu', 'isDefault': True},
    'chemistry': {'id': 'default', 'name': '普通化学原理', 'isDefault': True},
}


def default_textbook_for_subject(subject_id):
    return copy.deepcopy(DEFAULT_SUBJECT_TEXTBOOKS.get(subject_id, {'id': 'default', 'name': '默认', 'isDefault': True}))


def sha256_file(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_packs(root=ROOT):
    root = Path(root)
    packs_root = root / PACKS_DIR
    if not packs_root.is_dir():
        return []
    packs = []
    for pack_file in sorted(packs_root.glob('*/pack.json')):
        pack = json.loads(pack_file.read_text(encoding='utf-8'))
        if pack.get('format') != 'zhixing.course-pack.v1':
            raise ValueError(f'课程包格式不支持：{pack_file}')
        pack_dir = pack_file.parent
        if pack.get('id') != pack_dir.name:
            raise ValueError(f'课程包 ID 与目录名不一致：{pack.get("id")} != {pack_dir.name}')
        validate_pack(pack, pack_dir)
        packs.append((pack, pack_dir))
    return packs


def _tag_chapters(chapters, textbook_id):
    result = []
    for ch in chapters or []:
        node = copy.deepcopy(ch)
        node['textbookId'] = textbook_id
        if 'children' in node and isinstance(node['children'], list):
            node['children'] = _tag_chapters(node['children'], textbook_id)
        result.append(node)
    return result


def _collect_chapter_ids(chapters, out=None):
    if out is None:
        out = set()
    for ch in chapters or []:
        cid = ch.get('id')
        if cid:
            out.add(cid)
        _collect_chapter_ids(ch.get('children'), out)
    return out


def validate_pack(pack, pack_dir):
    subject = pack.get('subject') or {}
    sid = subject.get('id')
    if not sid or not subject.get('name'):
        raise ValueError(f'课程包缺少科目信息：{pack_dir}')
    extends_sid = pack.get('extendsSubjectId')
    textbook = pack.get('textbook')
    if extends_sid is not None:
        if not isinstance(extends_sid, str) or not SLUG_RE.match(extends_sid):
            raise ValueError(f'课程包 extendsSubjectId 格式非法：{extends_sid}')
        if sid != extends_sid:
            raise ValueError(f'扩展课程包 subject.id 必须等于 extendsSubjectId：{sid} != {extends_sid}')
        if not isinstance(textbook, dict) or not textbook.get('id') or not textbook.get('name'):
            raise ValueError(f'扩展课程包缺少 textbook.id 或 textbook.name：{pack_dir}')
        tb_id = textbook.get('id')
        if not isinstance(tb_id, str) or not SLUG_RE.match(tb_id) or tb_id == 'default':
            raise ValueError(f'扩展课程包 textbook.id 非法（不能为 default）：{tb_id}')
    elif textbook is not None:
        if not isinstance(textbook, dict) or not textbook.get('id') or not textbook.get('name'):
            raise ValueError(f'课程包 textbook 缺少 id 或 name：{pack_dir}')
        if not isinstance(textbook.get('id'), str) or not SLUG_RE.match(textbook.get('id')):
            raise ValueError(f'课程包 textbook.id 格式非法：{textbook.get("id")}')
    default_tb_name = pack.get('defaultTextbookName')
    if default_tb_name is not None and not isinstance(default_tb_name, str):
        raise ValueError(f'课程包 defaultTextbookName 必须为字符串：{pack_dir}')

    valid_chapters = set()

    def walk(chapters):
        for ch in chapters or []:
            cid = ch.get('id')
            if not cid or cid in valid_chapters:
                raise ValueError(f'课程包章节 ID 重复或为空：{cid}')
            valid_chapters.add(cid)
            walk(ch.get('children'))

    walk(subject.get('chapters'))
    seen_qids = set()
    for q in pack.get('questions', []):
        qid = q.get('id')
        if not qid or qid in seen_qids:
            raise ValueError(f'课程包题号重复或为空：{qid}')
        seen_qids.add(qid)
        if q.get('subjectId') != sid:
            raise ValueError(f'题目科目 ID 与课程包不一致：{qid}')
        if q.get('chapterId') not in valid_chapters:
            raise ValueError(f'题目引用未知章节：{qid} -> {q.get("chapterId")}')
        if q.get('source', {}).get('format') != 'pack':
            raise ValueError(f'课程包题目 source.format 必须为 pack：{qid}')
    assets_dir = pack_dir / 'assets'
    for name, info in (pack.get('assets') or {}).items():
        if Path(name).name != name:
            raise ValueError(f'非法课程包资源文件名：{name}')
        asset_path = assets_dir / name
        if not asset_path.is_file():
            raise ValueError(f'缺少课程包资源文件：{asset_path}')
        digest = sha256_file(asset_path)
        if digest != info.get('sha256'):
            raise ValueError(f'课程包资源校验失败：{asset_path}')


def compose_bank(base_bank, root=ROOT):
    """Merge base math bank with any data/packs/*/pack.json without mutating base_bank."""
    packs = load_packs(root)
    if not packs:
        return base_bank, []
    subjects = [copy.deepcopy(s) for s in base_bank['subjects']]
    subject_map = {s['id']: s for s in subjects}
    questions = list(base_bank['questions'])
    question_ids = {q['id'] for q in questions}
    summary = []
    digest = hashlib.sha256(base_bank['revision'].encode())

    standalone_packs = [(p, d) for p, d in packs if not p.get('extendsSubjectId')]
    extension_packs = [(p, d) for p, d in packs if p.get('extendsSubjectId')]

    for pack, _ in standalone_packs:
        sid = pack['subject']['id']
        if sid in subject_map:
            raise ValueError(f'课程包科目 ID 与主库冲突：{sid}')
        subject_copy = copy.deepcopy(pack['subject'])
        subject_map[sid] = subject_copy
        subjects.append(subject_copy)
        for q in pack['questions']:
            if q['id'] in question_ids:
                raise ValueError(f'课程包题号与主库冲突：{q["id"]}')
            question_ids.add(q['id'])
            questions.append(q)
        pack_hash = hashlib.sha256(json.dumps(pack, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
        digest.update(pack_hash.encode())
        summary.append({
            'id': sid,
            'name': pack['subject']['name'],
            'questions': len(pack['questions']),
            'assets': len(pack.get('assets') or {}),
            'sha256': pack_hash,
        })

    for subject in subjects:
        if not subject.get('textbooks'):
            subject['textbooks'] = [default_textbook_for_subject(subject['id'])]

    for pack, _ in extension_packs:
        target_sid = pack['extendsSubjectId']
        target_subject = subject_map.get(target_sid)
        if not target_subject:
            raise ValueError(f'扩展课程包目标科目不存在：{target_sid}')
        tb = copy.deepcopy(pack['textbook'])
        tb_id = tb['id']
        if not target_subject.get('textbooks'):
            target_subject['textbooks'] = [default_textbook_for_subject(target_sid)]
        override_default_name = (pack.get('defaultTextbookName') or '').strip()
        if override_default_name:
            for existing in target_subject['textbooks']:
                if existing.get('id') == 'default':
                    existing['name'] = override_default_name
                    break
        for ch in target_subject.get('chapters') or []:
            if not ch.get('textbookId'):
                ch['textbookId'] = 'default'
        if any(existing.get('id') == tb_id for existing in target_subject['textbooks']):
            raise ValueError(f'扩展课程包教材 ID 冲突：{target_sid}/{tb_id}')
        target_subject['textbooks'].append(tb)

        existing_chapter_ids = _collect_chapter_ids(target_subject.get('chapters'))
        ext_chapters = _tag_chapters(pack['subject'].get('chapters'), tb_id)
        ext_chapter_ids = _collect_chapter_ids(ext_chapters)
        collisions = existing_chapter_ids & ext_chapter_ids
        if collisions:
            raise ValueError(f'扩展课程包章节 ID 冲突：{target_sid} -> {sorted(collisions)}')
        target_subject.setdefault('chapters', []).extend(ext_chapters)

        for q in pack['questions']:
            if q['id'] in question_ids:
                raise ValueError(f'课程包题号与主库冲突：{q["id"]}')
            question_ids.add(q['id'])
            questions.append({**q, 'textbookId': tb_id})

        pack_hash = hashlib.sha256(json.dumps(pack, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
        digest.update(pack_hash.encode())
        summary.append({
            'id': pack['id'],
            'name': tb['name'],
            'extendsSubjectId': target_sid,
            'textbookId': tb_id,
            'questions': len(pack['questions']),
            'assets': len(pack.get('assets') or {}),
            'sha256': pack_hash,
        })

    merged = {
        **base_bank,
        'sourceRevision': base_bank['revision'],
        # Existing progress servers accept pdf- followed by hexadecimal digits.
        'revision': 'pdf-' + digest.hexdigest()[:16],
        'subjects': subjects,
        'questions': questions,
        'coursePacks': summary,
    }
    return merged, summary


def copy_pack_assets(root, staging):
    packs = load_packs(root)
    copied = 0
    for pack, pack_dir in packs:
        assets = pack.get('assets') or {}
        if not assets:
            continue
        target_dir = Path(staging) / ASSET_PREFIX / pack['id']
        target_dir.mkdir(parents=True, exist_ok=True)
        for name in assets:
            shutil.copyfile(pack_dir / 'assets' / name, target_dir / name)
            copied += 1
    return copied


def verify_pack_assets(root, site):
    packs = load_packs(root)
    count = 0
    for pack, _ in packs:
        for name, info in (pack.get('assets') or {}).items():
            target = Path(site) / ASSET_PREFIX / pack['id'] / name
            assert target.is_file(), f'课程包插图缺失：{target}'
            assert sha256_file(target) == info['sha256'], f'课程包插图校验失败：{target}'
            with Image.open(target) as bitmap:
                assert bitmap.width > 0 and bitmap.height > 0
                bitmap.verify()
            count += 1
    return count
