import hashlib
import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'scripts'))
from pack_questions import pack_questions
from offline_manifest import write_offline_manifest


class OfflineManifestTests(unittest.TestCase):
    def test_download_includes_shared_figures_and_nested_scope_without_exporting_user_data(self):
        with tempfile.TemporaryDirectory() as folder:
            site=Path(folder)
            for name in ['data','figure-index','figure-packs']:(site/name).mkdir()
            (site/'index.html').write_text('page')
            (site/'app.mjs').write_text('code')
            (site/'sw.js').write_text('worker')
            (site/'data/bank.json').write_text('full bank is not offline bootstrap')
            fid='ab'+'1'*22;version='2'*16;pack='3'*16
            (site/f'figure-index/ab-{version}.json').write_text(json.dumps({'packs':{fid:pack}}))
            (site/f'figure-packs/{pack}.json').write_text('original bytes')
            answer_image = 'course-pack-assets/s/answer.webp'
            (site / answer_image).parent.mkdir(parents=True)
            (site / answer_image).write_bytes(b'answer image')
            bank={'revision':'pdf-test','subjects':[{'id':'s','name':'学科','chapters':[{'id':'root','name':'大章','children':[{'id':'child','name':'小节'}]}]}],
                  'questions':[{'id':'q','subjectId':'s','chapterId':'child','type':'solution','stem':f'<img src="/api/question-figure/{version}/{fid}">','analysis':'','options':[],'answer':f'<img src="./{answer_image}">'}]}
            catalog=pack_questions(bank,site)
            manifest=write_offline_manifest(site,bank,catalog)
            root,child=manifest['chapters']
            self.assertEqual(root['assets'],child['assets'])
            self.assertIn(f'figure-packs/{pack}.json',child['assets'])
            self.assertIn(answer_image, child['assets'])
            self.assertNotIn('data/bank.json',manifest['files'])
            self.assertIn('sw.js',manifest['shell'])
            self.assertEqual(manifest,write_offline_manifest(site,bank,catalog))
            (site/'app.mjs').write_text('new code')
            self.assertNotEqual(manifest['version'],write_offline_manifest(site,bank,catalog)['version'])
            for name,record in manifest['files'].items():
                if name!='app.mjs':self.assertEqual(record['sha256'],hashlib.sha256((site/name).read_bytes()).hexdigest())

    def test_multi_textbook_chapters_include_textbook_metadata(self):
        with tempfile.TemporaryDirectory() as folder:
            site = Path(folder)
            (site / 'data').mkdir()
            (site / 'index.html').write_text('page')
            (site / 'sw.js').write_text('worker')
            bank = {
                'revision': 'pdf-test',
                'subjects': [
                    {
                        'id': 'calculus',
                        'name': '高等数学',
                        'textbooks': [
                            {'id': 'default', 'name': 'NEUMath', 'isDefault': True},
                            {'id': 'tongji8', 'name': '高等数学（同济第八版·上册）'},
                        ],
                        'chapters': [
                            {'id': 'c1', 'name': '第1章', 'textbookId': 'default', 'children': [{'id': 'c1-1', 'name': '1.1'}]},
                            {'id': 'tj-1', 'name': '第一章', 'textbookId': 'tongji8'},
                        ],
                    }
                ],
                'questions': [
                    {'id': 'q1', 'subjectId': 'calculus', 'chapterId': 'c1-1', 'type': 'fill', 'stem': 'a', 'analysis': '', 'options': [], 'answer': '1'},
                    {'id': 'q2', 'subjectId': 'calculus', 'chapterId': 'tj-1', 'type': 'fill', 'stem': 'b', 'analysis': '', 'options': [], 'answer': '2'},
                ],
            }
            catalog = pack_questions(bank, site)
            manifest = write_offline_manifest(site, bank, catalog)
            by_id = {ch['id']: ch for ch in manifest['chapters']}
            self.assertEqual(by_id['calculus:c1']['textbookId'], 'default')
            self.assertEqual(by_id['calculus:c1']['textbookName'], 'NEUMath')
            self.assertEqual(by_id['calculus:c1-1']['textbookId'], 'default')
            self.assertEqual(by_id['calculus:tj-1']['textbookId'], 'tongji8')
            self.assertEqual(by_id['calculus:tj-1']['textbookName'], '高等数学（同济第八版·上册）')
