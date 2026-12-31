"""Describe versioned, explicitly downloadable chapter assets without learning data."""
import hashlib
import json
import re


def write_offline_manifest(site, bank, catalog):
    packed = json.loads((site / catalog['path']).read_text())
    content_paths = {q['id']: 'question-content/' + q['contentChunk'] + '.json' for q in packed['questions']}
    indexes = {}
    question_assets = {}
    for q in bank['questions']:
        assets = {content_paths[q['id']]}
        answers = q['answer'] if isinstance(q['answer'], list) else [q['answer']]
        text = '\n'.join([q['stem'], q['analysis'], *(str(a) for a in answers), *(o['text'] for o in q['options'])])
        for version, fid in re.findall(r'/api/question-figure/([a-f0-9]{16})/([a-f0-9]{24})', text):
            path = f'figure-index/{fid[:2]}-{version}.json'
            if path not in indexes:
                indexes[path] = json.loads((site / path).read_text())['packs']
            assets.update((path, 'figure-packs/' + indexes[path][fid] + '.json'))
        assets.update(re.findall(r'(?:\./)(question-figures/[a-f0-9]+\.webp)', text))
        assets.update(re.findall(r'(?:\./)(course-pack-assets/[a-z0-9-]+/[^"\s<>]+)', text))
        assets.update('question-images/' + path for path in re.findall(r'/api/question-image/([a-z0-9-]+/(?:stem|analysis|option-[A-H])/\d+\.webp)', text))
        question_assets[q['id']] = assets
    shell = []
    for path in sorted(site.rglob('*')):
        if not path.is_file() or path.name == '.DS_Store':
            continue
        relative = path.relative_to(site).as_posix()
        if (relative.startswith(('vendor/', 'assets/', 'web-assets/'))
                or '/' not in relative and path.suffix in {'.html', '.mjs', '.js', '.css', '.png', '.ico', '.webmanifest'} and relative != '404.html'
                or relative in {'config.json', 'data/manifest.json', 'data/knowledge.json', catalog['path']}):
            shell.append(relative)
    chapters = []
    for subject in bank['subjects']:
        textbook_names = {
            tb['id']: tb['name']
            for tb in (subject.get('textbooks') or [])
            if isinstance(tb, dict) and tb.get('id') and tb.get('name')
        }
        flattened = []
        def walk(items, parent=None, inherited_tb=None):
            for chapter in items:
                tb_id = chapter.get('textbookId') or inherited_tb or 'default'
                flattened.append((chapter, chapter.get('parentId') or parent, tb_id))
                walk(chapter.get('children', []), chapter['id'], tb_id)
        walk(subject['chapters'])
        for chapter, parent, tb_id in flattened:
            ids, pending = {chapter['id']}, [chapter['id']]
            while pending:
                current = pending.pop()
                for child, ancestor, _ in flattened:
                    if ancestor == current and child['id'] not in ids:
                        ids.add(child['id']); pending.append(child['id'])
            questions = [q for q in bank['questions'] if q['subjectId'] == subject['id'] and q['chapterId'] in ids]
            assets = sorted(set().union(*(question_assets[q['id']] for q in questions))) if questions else []
            entry = {
                'id': subject['id'] + ':' + chapter['id'],
                'subjectId': subject['id'],
                'chapterId': chapter['id'],
                'name': chapter['name'],
                'parentId': parent,
                'subjectName': subject['name'],
                'textbookId': tb_id,
                'questions': len(questions),
                'assets': assets,
            }
            if tb_id in textbook_names:
                entry['textbookName'] = textbook_names[tb_id]
            chapters.append(entry)
    paths = set(shell)
    for chapter in chapters:
        paths.update(chapter['assets'])
    files = {name: {'bytes': (site / name).stat().st_size,
                    'sha256': hashlib.sha256((site / name).read_bytes()).hexdigest()} for name in sorted(paths)}
    for chapter in chapters:
        chapter['bytes'] = sum(files[name]['bytes'] for name in chapter['assets'])
    data = {'format': 'zhixing.offline.v1', 'bankRevision': bank['revision'], 'shell': shell,
            'shellBytes': sum(files[name]['bytes'] for name in shell), 'files': files, 'chapters': chapters}
    raw = json.dumps(data, ensure_ascii=False, separators=(',', ':'), sort_keys=True).encode()
    data['version'] = hashlib.sha256(raw).hexdigest()
    (site / 'offline-manifest.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')))
    return data
