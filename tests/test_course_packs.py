"""Tests for decoupled course pack validation and build-time composition."""
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))

from course_packs import compose_bank, copy_pack_assets, load_packs, verify_pack_assets
import import_course_pack


def make_source(root):
    source = Path(root) / 'source'
    source.mkdir()
    (source / 'meta.json').write_text(json.dumps({'name': 'Course'}))
    (source / 'taxonomy.json').write_text(json.dumps({
        'nodes': [{'id': 'chapter', 'level': 1, 'name': 'Chapter'}],
    }))
    return source


class CoursePackTests(unittest.TestCase):
    def test_chemistry_pack_loads_and_composes_without_mutating_base(self):
        base_bank = json.loads((ROOT / 'dist/data/bank.json').read_text(encoding='utf-8'))
        base_len = len(base_bank['questions'])
        base_rev = base_bank['revision']
        base_subjects = len(base_bank['subjects'])

        packs = load_packs(ROOT)
        self.assertTrue(any(p['id'] == 'chemistry' for p, _ in packs))

        merged, summary = compose_bank(base_bank, ROOT)
        self.assertEqual(len(base_bank['questions']), base_len)
        self.assertEqual(base_bank['revision'], base_rev)
        self.assertEqual(len(base_bank['subjects']), base_subjects)

        self.assertEqual(merged['sourceRevision'], base_rev)
        self.assertRegex(merged['revision'], r'^pdf-[a-f0-9]{16}$')
        self.assertNotEqual(merged['revision'], base_rev)
        self.assertEqual(merged['revision'], compose_bank(base_bank, ROOT)[0]['revision'])
        standalone_count = sum(1 for pack, _ in packs if not pack.get('extendsSubjectId'))
        self.assertEqual(len(merged['subjects']), base_subjects + standalone_count)
        chem = next(s for s in merged['subjects'] if s['id'] == 'chemistry')
        self.assertEqual(chem['symbol'], 'C')
        self.assertEqual(chem['textbooks'], [
            {'id': 'default', 'name': '普通化学原理', 'isDefault': True},
            {'id': 'gc101', 'name': '普通化学·101计划'},
        ])
        calc = next(s for s in merged['subjects'] if s['id'] == 'calculus')
        linear = next(s for s in merged['subjects'] if s['id'] == 'linear')
        self.assertEqual(calc['textbooks'], [
            {'id': 'default', 'name': 'NEUMath', 'school': 'neu', 'isDefault': True},
            {'id': 'tongji8', 'name': '高等数学（同济第八版·上册）'},
        ])
        tongji_questions = [q for q in merged['questions'] if q.get('textbookId') == 'tongji8']
        self.assertGreater(len(tongji_questions), 0)
        self.assertTrue(all(q['subjectId'] == 'calculus' for q in tongji_questions))
        self.assertTrue(all(q['source']['format'] == 'pack' for q in tongji_questions))
        self.assertEqual(linear['textbooks'], [{'id': 'default', 'name': 'NEUMath', 'school': 'neu', 'isDefault': True}])
        for sid in ('lab-safety', 'regional-intercultural'):
            subj = next(s for s in merged['subjects'] if s['id'] == sid)
            self.assertEqual(subj['textbooks'], [{'id': 'default', 'name': '默认', 'isDefault': True}])
        self.assertNotIn('textbooks', next(s for s in base_bank['subjects'] if s['id'] == 'calculus'))
        chem_questions = [q for q in merged['questions'] if q['subjectId'] == 'chemistry']
        self.assertEqual(len(chem_questions), 399)
        self.assertEqual(sum(1 for q in chem_questions if q.get('textbookId') == 'gc101'), 97)
        self.assertEqual(sum(1 for q in chem_questions if not q.get('textbookId')), 302)
        self.assertTrue(all(q['type'] == 'solution' for q in chem_questions))
        self.assertTrue(all(q['answerOrigin'] == 'ai' for q in chem_questions))
        self.assertTrue(all(q['source']['format'] == 'pack' for q in chem_questions))

    def test_copy_and_verify_pack_assets(self):
        expected = sum(len(pack.get('assets', {})) for pack, _ in load_packs(ROOT))
        with tempfile.TemporaryDirectory() as tmp:
            copied = copy_pack_assets(ROOT, tmp)
            self.assertEqual(copied, expected)
            verified = verify_pack_assets(ROOT, tmp)
            self.assertEqual(verified, expected)

    def test_import_replaces_only_a_validated_pack(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(import_course_pack, 'ROOT', Path(tmp)):
            source = make_source(tmp)
            record = {'id': 'q1', 'type': 'solve', 'stem': {'md': 'Question'},
                      'answer': {'md': 'Answer'}, 'solution': {'md': 'Solution'}}
            records = source / 'questions.jsonl'
            records.write_text(json.dumps(record))
            with self.assertRaisesRegex(ValueError, '课程包 ID'):
                import_course_pack.import_pack(source, '../elsewhere')
            import_course_pack.import_pack(source, 'demo')
            published = Path(tmp) / 'data/packs/demo/pack.json'
            before = published.read_bytes()
            records.write_text(json.dumps({**record, 'stem': {'md': 'New', 'figures': [{'path': 'missing.webp'}]}}))
            with self.assertRaises(FileNotFoundError):
                import_course_pack.import_pack(source, 'demo')
            self.assertEqual(published.read_bytes(), before)
            records.write_text('\n'.join([json.dumps(record)] * 2))
            with self.assertRaisesRegex(ValueError, '题号重复'):
                import_course_pack.import_pack(source, 'demo')
            self.assertEqual(published.read_bytes(), before)
            records.write_text(json.dumps({**record, 'quality': {'quarantined': True}}))
            with self.assertRaisesRegex(ValueError, '没有可导入的题目'):
                import_course_pack.import_pack(source, 'demo')
            self.assertEqual(published.read_bytes(), before)
            records.write_text(json.dumps({**record, 'id': 'q2'}))
            import_course_pack.import_pack(source, 'demo')
            self.assertEqual(load_packs(tmp)[0][0]['questions'][0]['id'], 'q2')

    def test_import_preserves_auto_grading_keys_and_rich_solutions(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(import_course_pack, 'ROOT', Path(tmp)):
            source = make_source(tmp)
            base = {'stem': {'md': 'Question'}, 'solution': {'md': 'Solution'}}
            choices = [{'id': 'X', 'md': '**One**'}, {'id': 'Y', 'text': 'Two'}]
            rows = [
                {'id': 's', 'type': 'single', 'options': choices, 'answer': {'md': 'X'}},
                {'id': 'm', 'type': 'multiple', 'options': choices, 'answer': {'md': 'X、Y'}},
                {'id': 'b', 'type': 'boolean', 'answer': {'md': 'True'}},
                {'id': 'f', 'type': 'fill', 'answer': {'md': '1/2'}, 'acceptedAnswers': ['0.5']},
                {'id': 'p', 'type': 'proof', 'answer': {'md': 'Result'}},
            ]
            records = source / 'questions.jsonl'
            records.write_text('\n'.join(json.dumps({**base, **r}) for r in rows))
            import_course_pack.import_pack(source, 'demo')
            questions = load_packs(tmp)[0][0]['questions']
            self.assertEqual([q['answer'] for q in questions], ['X', ['X', 'Y'], 'true', '1/2', '<p>Result</p>'])
            self.assertEqual(questions[0]['options'][0], {'id': 'X', 'text': '<p><strong>One</strong></p>'})
            self.assertEqual([o['id'] for o in questions[2]['options']], ['true', 'false'])
            self.assertEqual(questions[3]['acceptedAnswers'], ['0.5'])
            records.write_text(json.dumps({**base, **rows[0], 'answer': {'md': 'Z'}}))
            with self.assertRaisesRegex(ValueError, '答案与选项不匹配'):
                import_course_pack.import_pack(source, 'demo')
            self.assertEqual(load_packs(tmp)[0][0]['questions'], questions)

    def test_extension_pack_extends_existing_math_subject_without_mutating_base(self):
        base_bank = json.loads((ROOT / 'dist/data/bank.json').read_text(encoding='utf-8'))
        base_calc = next(s for s in base_bank['subjects'] if s['id'] == 'calculus')
        base_chapter_count = len(base_calc['chapters'])
        base_q_count = len(base_bank['questions'])
        with tempfile.TemporaryDirectory() as tmp, patch.object(import_course_pack, 'ROOT', Path(tmp)):
            source = make_source(tmp)
            (source / 'meta.json').write_text(json.dumps({'name': '微积分（暨大版）'}))
            (source / 'taxonomy.json').write_text(json.dumps({
                'nodes': [
                    {'id': 'ch1', 'level': 1, 'name': '函数与极限'},
                    {'id': 'ch1-1', 'level': 2, 'parent_id': 'ch1', 'name': '映射与函数'},
                ],
            }))
            (source / 'questions.jsonl').write_text(json.dumps({
                'id': 'jnu-calc-1',
                'type': 'solve',
                'stem': {'md': '求极限'},
                'answer': {'md': '1'},
                'solution': {'md': '代入计算'},
                'tags': {'kp_ids': ['ch1-1']},
            }))
            import_course_pack.import_pack(
                source,
                'calculus-jnu',
                symbol='∫',
                extends_subject_id='calculus',
                textbook_id='jnu',
                textbook_name='微积分（暨大版）',
                school='jnu',
                default_textbook_name='高等数学（默认版）',
            )
            merged, summary = compose_bank(base_bank, tmp)
            # Base bank must remain untouched
            self.assertEqual(len(base_bank['questions']), base_q_count)
            self.assertEqual(len(base_calc['chapters']), base_chapter_count)
            self.assertNotIn('textbooks', base_calc)

            calc = next(s for s in merged['subjects'] if s['id'] == 'calculus')
            self.assertEqual([tb['id'] for tb in calc['textbooks']], ['default', 'jnu'])
            self.assertEqual(calc['textbooks'][0]['name'], '高等数学（默认版）')
            self.assertEqual(calc['textbooks'][1]['school'], 'jnu')
            self.assertEqual(len(calc['chapters']), base_chapter_count + 1)
            self.assertEqual(calc['chapters'][0]['textbookId'], 'default')
            self.assertEqual(calc['chapters'][-1]['id'], 'jnu-ch1')
            self.assertEqual(calc['chapters'][-1]['textbookId'], 'jnu')

            added = next(q for q in merged['questions'] if q['id'] == 'jnu-calc-1')
            self.assertEqual(added['subjectId'], 'calculus')
            self.assertEqual(added['textbookId'], 'jnu')
            self.assertEqual(added['chapterId'], 'jnu-ch1-1')
            self.assertEqual(added['source']['format'], 'pack')
            self.assertEqual(summary[0]['extendsSubjectId'], 'calculus')
            self.assertEqual(summary[0]['textbookId'], 'jnu')

            # Duplicate textbook ID is rejected
            with self.assertRaisesRegex(ValueError, '教材 ID 冲突'):
                import_course_pack.import_pack(
                    source,
                    'calculus-jnu-dup',
                    extends_subject_id='calculus',
                    textbook_id='jnu',
                    textbook_name='重复教材',
                )
                compose_bank(base_bank, tmp)

    def test_extension_pack_extends_standalone_chemistry_pack(self):
        base_bank = json.loads((ROOT / 'dist/data/bank.json').read_text(encoding='utf-8'))
        with tempfile.TemporaryDirectory() as tmp, patch.object(import_course_pack, 'ROOT', Path(tmp)):
            chem_src = make_source(tmp)
            (chem_src / 'meta.json').write_text(json.dumps({'name': '普通化学'}))
            (chem_src / 'questions.jsonl').write_text(json.dumps({
                'id': 'chem-base-1', 'type': 'solve', 'stem': {'md': 'Base'},
                'answer': {'md': 'A'}, 'solution': {'md': 'S'},
            }))
            import_course_pack.import_pack(chem_src, 'chemistry', symbol='C')

            ext_src = Path(tmp) / 'ext-source'
            ext_src.mkdir()
            (ext_src / 'meta.json').write_text(json.dumps({'name': '普通化学（第二版）'}))
            (ext_src / 'taxonomy.json').write_text(json.dumps({
                'nodes': [{'id': 'chapter', 'level': 1, 'name': '化学热力学'}],
            }))
            (ext_src / 'questions.jsonl').write_text(json.dumps({
                'id': 'chem-alt-1', 'type': 'solve', 'stem': {'md': 'Alt'},
                'answer': {'md': 'B'}, 'solution': {'md': 'S2'},
            }))
            import_course_pack.import_pack(
                ext_src,
                'chemistry-alt',
                symbol='C',
                extends_subject_id='chemistry',
                textbook_id='alt',
                textbook_name='普通化学（第二版）',
                school='jnu',
            )
            merged, _ = compose_bank(base_bank, tmp)
            chem = next(s for s in merged['subjects'] if s['id'] == 'chemistry')
            self.assertEqual([tb['id'] for tb in chem['textbooks']], ['default', 'alt'])
            self.assertEqual(len(chem['chapters']), 2)
            self.assertEqual(len([q for q in merged['questions'] if q['subjectId'] == 'chemistry']), 2)


if __name__ == '__main__':
    unittest.main()
