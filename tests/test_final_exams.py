"""Check that published final exams still match the proofread source pages."""
from base64 import b64decode
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import sys
import tempfile
import unittest

import fitz
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DOCUMENTS = ROOT / 'experiments/pdf-documents'
sys.path.insert(0, str(ROOT / 'scripts'))
sys.path.insert(0, str(DOCUMENTS))
from final_exam_sources import (
    PRACTICE_PAPER_FORMAT,
    check_transcriptions,
    load_exam_schools,
    load_exam_sources,
    validate_practice_questions,
)
import publish_final_exams
from publish_final_exams import compile_practice_questions, load_practice_papers, read_columns, read_formulas, read_pdf


class FinalExamTests(unittest.TestCase):
    def content(self, columns):
        # Compare captions and image dimensions across different WebP encoders.
        def normalize(token):
            self.assertIn(token[0], {'m', 'd', 't', 'fig'})
            if token[0] != 'fig':
                return token
            with Image.open(BytesIO(b64decode(token[2], validate=True))) as image:
                self.assertEqual(image.format, 'WEBP')
                image.verify()
                return ['fig', token[1], image.size]

        return [[[normalize(token) for token in line] for line in column] for column in columns]

    def test_published_text_and_equations_match_every_page(self):
        site = ROOT / 'dist'
        check_transcriptions(ROOT, site)
        sources = load_exam_sources(ROOT)
        catalog = json.loads((site / 'data/final-exams.json').read_text())
        columns = []
        expected = set()
        for paper in catalog['papers']:
            identity = paper['id']
            file = site / 'final-exams' / f"{identity}.{paper['revision']}.json"
            for kind, pages in json.loads(file.read_text())['parts'].items():
                for page in pages:
                    number = page['number']
                    with self.subTest(paper=identity, kind=kind, number=number):
                        if kind == 'solutions':
                            md = DOCUMENTS / 'final-exam-solutions' / f'{identity}-{number}.md'
                        else:
                            self.assertIs(page.get('reviewed'), True)
                            suffix = '' if kind == 'paper' else '-' + kind
                            md = DOCUMENTS / 'final-exam-reviewed' / f'{identity}{suffix}-{number}.md'
                        expected.add(md)
                        original = ROOT / sources[page['source']]['path']
                        lines = read_columns(md, original, number)
                        self.assertEqual(self.content(page['columns']), self.content(lines))
                        columns.append(lines)
        self.assertEqual(expected, set(DOCUMENTS.glob('final-exam-reviewed/*.md')) |
                         set(DOCUMENTS.glob('final-exam-solutions/*.md')))
        read_formulas(columns, use_ocr=False)

    def test_load_exam_schools_contains_neu_and_reserved_jnu(self):
        cfg = load_exam_schools(ROOT)
        self.assertEqual(cfg['defaultSchool'], 'neu')
        self.assertIn('neu', cfg['schoolsById'])
        self.assertIn('jnu', cfg['schoolsById'])
        self.assertTrue(cfg['schoolsById']['neu'].get('legacyUnprefixedIds'))
        self.assertFalse(cfg['schoolsById']['jnu'].get('legacyUnprefixedIds', False))

    def _make_blank_pdf(self, path):
        path.parent.mkdir(parents=True, exist_ok=True)
        doc = fitz.open()
        doc.new_page()
        doc.save(path)
        doc.close()

    def test_read_pdf_supports_multi_school_naming_and_subdirs(self):
        schools_cfg = load_exam_schools(ROOT)
        with tempfile.TemporaryDirectory() as tmp:
            fake_root = Path(tmp)
            fake_source = fake_root / 'question-bank/期末考试'
            orig_root, orig_source = publish_final_exams.ROOT, publish_final_exams.SOURCE
            try:
                publish_final_exams.ROOT = fake_root
                publish_final_exams.SOURCE = fake_source

                neu_pdf = fake_source / '东大高数(上)2024-2025秋期末试卷(A卷).pdf'
                self._make_blank_pdf(neu_pdf)
                paper, _, role = read_pdf(neu_pdf, schools_cfg)
                self.assertEqual(paper['school'], 'neu')
                self.assertEqual(paper['id'], 'calculus-2024-2025-fall-a')
                self.assertEqual(role, 'paper')

                jnu_prefixed = fake_source / '暨大线代2024-2025春期末试卷(B卷).pdf'
                self._make_blank_pdf(jnu_prefixed)
                paper, _, _ = read_pdf(jnu_prefixed, schools_cfg)
                self.assertEqual(paper['school'], 'jnu')
                self.assertEqual(paper['id'], 'jnu-linear-2024-2025-spring-b')

                jnu_dir_plain = fake_source / 'jnu/高数(上)2024-2025秋期末试卷.pdf'
                self._make_blank_pdf(jnu_dir_plain)
                paper, source, _ = read_pdf(jnu_dir_plain, schools_cfg)
                self.assertEqual(paper['school'], 'jnu')
                self.assertEqual(paper['id'], 'jnu-calculus-2024-2025-fall')
                self.assertEqual(source['path'], 'question-bank/期末考试/jnu/高数(上)2024-2025秋期末试卷.pdf')

                jnu_dir_prefixed = fake_source / 'jnu/暨南大学高数(上)2023-2024期末试卷.pdf'
                self._make_blank_pdf(jnu_dir_prefixed)
                paper, _, _ = read_pdf(jnu_dir_prefixed, schools_cfg)
                self.assertEqual(paper['school'], 'jnu')
                self.assertEqual(paper['id'], 'jnu-calculus-2023-2024')

                jnu_4c = fake_source / 'jnu/暨大高数(上)2010-2011(4学分)期末试卷(A卷)(含答案).pdf'
                self._make_blank_pdf(jnu_4c)
                paper, _, role = read_pdf(jnu_4c, schools_cfg)
                self.assertEqual(paper['id'], 'jnu-calculus-2010-2011-4c-a')
                self.assertEqual(paper['year'], '2010-2011')
                self.assertEqual(paper['version'], 'A')
                self.assertEqual(role, 'combined')

                jnu_past = fake_source / 'jnu/暨大高数(上)往届(外招)期末试卷(A卷)(含答案).pdf'
                self._make_blank_pdf(jnu_past)
                paper, _, role = read_pdf(jnu_past, schools_cfg)
                self.assertEqual(paper['id'], 'jnu-calculus-past-ext-a')
                self.assertEqual(paper['year'], '')
                self.assertEqual(paper['version'], 'A')
                self.assertEqual(role, 'combined')

                jnu_st1 = fake_source / 'jnu/暨大高数(上)自测题1(含答案).pdf'
                self._make_blank_pdf(jnu_st1)
                paper, _, role = read_pdf(jnu_st1, schools_cfg)
                self.assertEqual(paper['id'], 'jnu-calculus-selftest-1')
                self.assertEqual(paper['year'], '')
                self.assertEqual(role, 'combined')

                mismatch = fake_source / 'jnu/东大线代2024-2025春期末试卷.pdf'
                self._make_blank_pdf(mismatch)
                with self.assertRaises(ValueError):
                    read_pdf(mismatch, schools_cfg)
            finally:
                publish_final_exams.ROOT = orig_root
                publish_final_exams.SOURCE = orig_source

    def test_check_transcriptions_validates_legacy_and_multi_school_catalogs(self):
        schools_cfg = load_exam_schools(ROOT)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            site = root / 'dist'
            (root / 'data').mkdir(parents=True)
            (site / 'data').mkdir(parents=True)
            (site / 'final-exams').mkdir(parents=True)
            (root / 'data/final-exam-schools.json').write_text(
                (ROOT / 'data/final-exam-schools.json').read_text()
            )
            pdf_path = root / 'question-bank/期末考试/jnu/高数(上)2024-2025秋期末试卷.pdf'
            self._make_blank_pdf(pdf_path)
            digest = sha256(pdf_path.read_bytes()).hexdigest()
            (root / 'data/final-exam-sources.json').write_text(json.dumps({
                'format': 'zhixing.final-exam-sources.v1',
                'sources': [{'path': 'question-bank/期末考试/jnu/高数(上)2024-2025秋期末试卷.pdf', 'sha256': digest, 'pages': 1}],
            }))

            def write_body(paper_id):
                body = {
                    'id': paper_id,
                    'parts': {'paper': [{'source': digest[:16], 'number': 1, 'reviewed': True, 'columns': [[[['t', '题目']]]]}]},
                }
                payload = (json.dumps(body, ensure_ascii=False, separators=(',', ':')) + '\n').encode()
                rev = sha256(payload).hexdigest()[:16]
                (site / 'final-exams' / f'{paper_id}.{rev}.json').write_bytes(payload)
                return rev

            # Valid multi-school catalog with prefixed jnu id
            rev = write_body('jnu-calculus-2024-2025-fall')
            (site / 'data/final-exams.json').write_text(json.dumps({
                'format': 'zhixing.final-exams.v1',
                'defaultSchool': 'neu',
                'schools': [{'id': s['id'], 'name': s['name']} for s in schools_cfg['schools']],
                'subjects': {k: v['name'] for k, v in schools_cfg['subjects'].items()},
                'papers': [{
                    'id': 'jnu-calculus-2024-2025-fall',
                    'school': 'jnu',
                    'subject': 'calculus',
                    'year': '2024-2025',
                    'term': 'fall',
                    'version': '',
                    'parts': {'paper': 1},
                    'revision': rev,
                }],
            }))
            stats = check_transcriptions(root, site)
            self.assertEqual(stats, {'papers': 1, 'sources': 1, 'pages': 1})

            # Reject unprefixed id for non-legacy school
            bad_rev = write_body('calculus-2024-2025-fall')
            (site / 'data/final-exams.json').write_text(json.dumps({
                'format': 'zhixing.final-exams.v1',
                'papers': [{
                    'id': 'calculus-2024-2025-fall',
                    'school': 'jnu',
                    'subject': 'calculus',
                    'year': '2024-2025',
                    'term': 'fall',
                    'version': '',
                    'parts': {'paper': 1},
                    'revision': bad_rev,
                }],
            }))
            with self.assertRaises(ValueError):
                check_transcriptions(root, site)

            # Reject unknown school
            (site / 'data/final-exams.json').write_text(json.dumps({
                'format': 'zhixing.final-exams.v1',
                'papers': [{
                    'id': 'jnu-calculus-2024-2025-fall',
                    'school': 'unknown-u',
                    'subject': 'calculus',
                    'year': '2024-2025',
                    'term': 'fall',
                    'version': '',
                    'parts': {'paper': 1},
                    'revision': rev,
                }],
            }))
            with self.assertRaises(ValueError):
                check_transcriptions(root, site)

            # Legacy catalog without schools/school field still validates for defaultSchool=neu
            legacy_pdf = root / 'question-bank/期末考试/东大高数(上)2024-2025秋期末试卷.pdf'
            self._make_blank_pdf(legacy_pdf)
            legacy_digest = sha256(legacy_pdf.read_bytes()).hexdigest()
            (root / 'data/final-exam-sources.json').write_text(json.dumps({
                'format': 'zhixing.final-exam-sources.v1',
                'sources': [{'path': 'question-bank/期末考试/东大高数(上)2024-2025秋期末试卷.pdf', 'sha256': legacy_digest, 'pages': 1}],
            }))
            legacy_body = {
                'id': 'calculus-2024-2025-fall',
                'parts': {'paper': [{'source': legacy_digest[:16], 'number': 1, 'reviewed': True, 'columns': [[[['t', '题目']]]]}]},
            }
            legacy_payload = (json.dumps(legacy_body, ensure_ascii=False, separators=(',', ':')) + '\n').encode()
            legacy_rev = sha256(legacy_payload).hexdigest()[:16]
            (site / 'final-exams' / f'calculus-2024-2025-fall.{legacy_rev}.json').write_bytes(legacy_payload)
            (site / 'data/final-exams.json').write_text(json.dumps({
                'format': 'zhixing.final-exams.v1',
                'papers': [{
                    'id': 'calculus-2024-2025-fall',
                    'subject': 'calculus',
                    'year': '2024-2025',
                    'term': 'fall',
                    'version': '',
                    'parts': {'paper': 1},
                    'revision': legacy_rev,
                }],
            }))
            self.assertEqual(check_transcriptions(root, site), {'papers': 1, 'sources': 1, 'pages': 1})

    def test_validate_practice_questions_and_hybrid_or_standalone_papers(self):
        sample_questions = [
            {
                'id': 'q1',
                'type': 'single',
                'stem': '1+1=?',
                'options': ['1', '2'],
                'answer': 'B',
                'score': 4,
            },
            {
                'id': 'q2',
                'type': 'fill',
                'stem': '2*3=?',
                'answer': '6',
                'acceptedAnswers': ['6.0'],
            },
            {
                'id': 'q3',
                'type': 'solution',
                'stem': '简述过程',
                'analysis': '展开求解',
            },
        ]
        self.assertEqual(validate_practice_questions(sample_questions, 'demo'), 3)
        with self.assertRaises(ValueError):
            validate_practice_questions([], 'demo')
        with self.assertRaises(ValueError):
            validate_practice_questions([
                {'id': 'q1', 'type': 'single', 'stem': 'x', 'options': ['a', 'b'], 'answer': 'Z'}
            ], 'demo')
        with self.assertRaises(ValueError):
            validate_practice_questions([
                {'id': 'q1', 'type': 'solution', 'stem': 'x', 'answer': '', 'analysis': ''}
            ], 'demo')

        schools_cfg = load_exam_schools(ROOT)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            site = root / 'dist'
            papers_dir = root / 'data/final-exam-papers'
            papers_dir.mkdir(parents=True)
            (site / 'data').mkdir(parents=True)
            (site / 'final-exams').mkdir(parents=True)
            (root / 'data/final-exam-schools.json').write_text(
                (ROOT / 'data/final-exam-schools.json').read_text()
            )

            # Standalone practice paper (no PDF source)
            paper_id = 'jnu-calculus-2025-2026-fall'
            (papers_dir / f'{paper_id}.json').write_text(json.dumps({
                'format': PRACTICE_PAPER_FORMAT,
                'id': paper_id,
                'school': 'jnu',
                'subject': 'calculus',
                'year': '2025-2026',
                'term': 'fall',
                'version': '',
                'title': '暨南大学高数真题练习卷',
                'questions': sample_questions,
            }, ensure_ascii=False))
            loaded = load_practice_papers(schools_cfg, papers_dir)
            self.assertIn(paper_id, loaded)
            self.assertEqual(len(loaded[paper_id]['questions']), 3)

            body = {'id': paper_id, 'parts': {}, 'questions': sample_questions}
            payload = (json.dumps(body, ensure_ascii=False, separators=(',', ':')) + '\n').encode()
            rev = sha256(payload).hexdigest()[:16]
            (site / 'final-exams' / f'{paper_id}.{rev}.json').write_bytes(payload)
            (site / 'data/final-exams.json').write_text(json.dumps({
                'format': 'zhixing.final-exams.v1',
                'defaultSchool': 'neu',
                'schools': [{'id': s['id'], 'name': s['name']} for s in schools_cfg['schools']],
                'subjects': {k: v['name'] for k, v in schools_cfg['subjects'].items()},
                'papers': [{
                    'id': paper_id,
                    'school': 'jnu',
                    'subject': 'calculus',
                    'year': '2025-2026',
                    'term': 'fall',
                    'version': '',
                    'title': '暨南大学高数真题练习卷',
                    'parts': {},
                    'questionCount': 3,
                    'revision': rev,
                }],
            }))
            self.assertEqual(check_transcriptions(root, site), {'papers': 1, 'sources': 0, 'pages': 0})

            # Reject mismatched questionCount
            bad_catalog = json.loads((site / 'data/final-exams.json').read_text())
            bad_catalog['papers'][0]['questionCount'] = 2
            (site / 'data/final-exams.json').write_text(json.dumps(bad_catalog))
            with self.assertRaises(ValueError):
                check_transcriptions(root, site)

    def test_multiline_display_math_and_practice_compilation(self):
        with tempfile.TemporaryDirectory() as tmp:
            md = Path(tmp) / 'page.md'
            md.write_text('\n'.join([
                '前文 $a=1$。',
                '$$x^2+y^2=1$$',
                '$$',
                '\\begin{align*}',
                'a &= b \\\\',
                'c &< d',
                '\\end{align*}',
                '$$',
                '设 $$z=2$$ 成立。',
            ]))
            cols = read_columns(md)
            lines = cols[0]
            self.assertEqual(lines[0], [['t', '前文 '], ['m', 'a=1'], ['t', '。']])
            self.assertEqual(lines[1], [['d', 'x^2+y^2=1']])
            self.assertEqual(lines[2], [['d', '\\begin{align*}\na &= b \\\\\nc &< d\n\\end{align*}']])
            self.assertEqual(lines[3], [['t', '设 ']])
            self.assertEqual(lines[4], [['d', 'z=2']])
            self.assertEqual(lines[5], [['t', ' 成立。']])

            # align* succeeds in display mode ('d')
            read_formulas([cols], use_ocr=False)

            # align* fails when forced into inline mode ('m' alongside text)
            bad_inline = [[[['t', '式 '], ['m', '\\begin{align*}a&=b\\end{align*}']]]]
            with self.assertRaisesRegex(ValueError, '行内公式'):
                read_formulas([bad_inline], use_ocr=False)

            # Unclosed $$ raises ValueError
            unclosed = Path(tmp) / 'unclosed.md'
            unclosed.write_text('$$\na = b\n')
            with self.assertRaisesRegex(ValueError, '公式分隔符错误'):
                read_columns(unclosed)

        # check_transcriptions accepts valid 'd' line and rejects mixed/empty 'd'
        schools_cfg = load_exam_schools(ROOT)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            site = root / 'dist'
            (root / 'data').mkdir(parents=True)
            (site / 'data').mkdir(parents=True)
            (site / 'final-exams').mkdir(parents=True)
            (root / 'data/final-exam-schools.json').write_text(
                (ROOT / 'data/final-exam-schools.json').read_text()
            )
            pdf_path = root / 'question-bank/期末考试/jnu/高数(上)2024-2025秋期末试卷.pdf'
            self._make_blank_pdf(pdf_path)
            digest = sha256(pdf_path.read_bytes()).hexdigest()
            (root / 'data/final-exam-sources.json').write_text(json.dumps({
                'format': 'zhixing.final-exam-sources.v1',
                'sources': [{'path': 'question-bank/期末考试/jnu/高数(上)2024-2025秋期末试卷.pdf', 'sha256': digest, 'pages': 1}],
            }))

            def write_and_check(lines):
                body = {
                    'id': 'jnu-calculus-2024-2025-fall',
                    'parts': {'paper': [{'source': digest[:16], 'number': 1, 'reviewed': True, 'columns': [lines]}]},
                }
                payload = (json.dumps(body, ensure_ascii=False, separators=(',', ':')) + '\n').encode()
                rev = sha256(payload).hexdigest()[:16]
                (site / 'final-exams' / f'jnu-calculus-2024-2025-fall.{rev}.json').write_bytes(payload)
                (site / 'data/final-exams.json').write_text(json.dumps({
                    'format': 'zhixing.final-exams.v1',
                    'defaultSchool': 'neu',
                    'schools': [{'id': s['id'], 'name': s['name']} for s in schools_cfg['schools']],
                    'subjects': {k: v['name'] for k, v in schools_cfg['subjects'].items()},
                    'papers': [{
                        'id': 'jnu-calculus-2024-2025-fall',
                        'school': 'jnu',
                        'subject': 'calculus',
                        'year': '2024-2025',
                        'term': 'fall',
                        'version': '',
                        'parts': {'paper': 1},
                        'revision': rev,
                    }],
                }))
                return check_transcriptions(root, site)

            self.assertEqual(write_and_check([[['d', 'x=1']]]), {'papers': 1, 'sources': 1, 'pages': 1})
            with self.assertRaises(ValueError):
                write_and_check([[['t', 'a'], ['d', 'x=1']]])
            with self.assertRaises(ValueError):
                write_and_check([[['d', '   ']]])

        # compile_practice_questions escapes <, preserves multi-line $$, and keeps objective keys raw
        compiled = compile_practice_questions([
            {
                'id': 's1',
                'type': 'single',
                'stem': '若 $x<0$，则？',
                'options': [{'id': 'A', 'text': '$x<1$'}, {'id': 'B', 'text': '$x>1$'}],
                'answer': 'A',
                'analysis': '$$\n\\begin{align*}\na &= b \\\\\nc &< d\n\\end{align*}\n$$',
            },
            {
                'id': 'p1',
                'type': 'solution',
                'stem': '求解 $f(x)$。',
                'answer': '$$\nx = 1\n$$',
                'analysis': '推导见上。',
            },
        ], 'demo-paper')
        self.assertIn('$x&lt;0$', compiled[0]['stem'])
        self.assertEqual(compiled[0]['answer'], 'A')
        self.assertEqual(compiled[0]['options'][0], {'id': 'A', 'text': '<p>$x&lt;1$</p>'})
        self.assertIn('<div class="math-block">$$', compiled[0]['analysis'])
        self.assertNotIn('<br>', compiled[0]['analysis'])
        self.assertIn('<div class="math-block">$$\nx = 1\n$$</div>', compiled[1]['answer'])
