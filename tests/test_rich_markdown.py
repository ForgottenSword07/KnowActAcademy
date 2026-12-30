"""Unit tests for the shared Markdown + multi-line LaTeX compiler."""
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))

from rich_markdown import extract_math_spans, render_block_markdown, render_note_markdown


class RichMarkdownTests(unittest.TestCase):
    def test_render_note_markdown_preserves_multiline_math_and_ignores_code(self):
        md = '\n'.join([
            '## 示例',
            '',
            '行内 $x_1+y_2$ 与 $a<b$ 以及 \\(u<v\\)，价格 $100 和 $200 不应变成公式。',
            '',
            '行内代码 `echo $HOME and $$x$$` 与 `\\[a\\]` 原样保留。',
            '',
            '```sh',
            'COST=$100',
            'echo "$$not math$$"',
            '```',
            '',
            '$$',
            '\\begin{align*}',
            'a &= b \\\\',
            'c &< d',
            '\\end{align*}',
            '$$',
            '',
            '\\[',
            '\\begin{cases}',
            '-x, & x < 0 \\\\',
            'x, & x \\ge 0',
            '\\end{cases}',
            '\\]',
        ])
        out = render_note_markdown(md)
        self.assertIn('$x_1+y_2$', out)
        self.assertIn('$a&lt;b$', out)
        self.assertIn('\\(u&lt;v\\)', out)
        self.assertIn('$100 和 $200', out)
        self.assertIn('<code>echo $HOME and $$x$$</code>', out)
        self.assertIn('<code>\\[a\\]</code>', out)
        self.assertIn('a &amp;= b \\\\\nc &amp;&lt; d', out)
        self.assertIn('-x, &amp; x &lt; 0 \\\\\nx, &amp; x \\ge 0', out)
        self.assertNotIn('<em>', out)

    def test_render_block_markdown_preserves_standalone_multiline_math(self):
        md = '\n'.join([
            '$$\n\\begin{aligned}\n-a &= |b| \\\\\n*c &< d\n\\end{aligned}\n$$',
            '',
            '\\[',
            'f(x) = \\begin{cases}',
            '|x|, & x < 0 \\\\',
            '-x, & x \\ge 0',
            '\\end{cases}',
            '\\]',
        ])
        out = render_block_markdown(md)
        self.assertEqual(out.count('<div class="math-block">'), 2)
        self.assertNotIn('<br>', out)
        self.assertNotIn('<ul>', out)
        self.assertNotIn('<table>', out)
        self.assertIn('-a &amp;= |b| \\\\\n*c &amp;&lt; d', out)
        self.assertIn('|x|, &amp; x &lt; 0 \\\\', out)

    def test_render_block_markdown_preserves_mid_paragraph_multiline_math(self):
        md = '第一行\n由题意得：$$\n\\begin{aligned}\na &= b \\\\\nc &< d\n\\end{aligned}\n$$\n结论成立。'
        out = render_block_markdown(md)
        self.assertTrue(out.startswith('<p>第一行<br>由题意得：$$'))
        self.assertIn('a &amp;= b \\\\\nc &amp;&lt; d', out)
        self.assertNotIn('a &amp;= b \\\\<br>', out)
        self.assertTrue(out.endswith('$$<br>结论成立。</p>'))

    def test_render_block_markdown_handles_code_tables_lists_and_unclosed_math(self):
        md = '\n'.join([
            '```python',
            'x = "$1"  # <tag>',
            '```',
            '',
            '- 项目 **A**',
            '- 项目 $x<1$',
            '',
            '1. 第一步',
            '2. 第二步',
            '',
            '| 列 | 值 |',
            '| --- | --- |',
            '| a | $a<b$ |',
        ])
        out = render_block_markdown(md)
        self.assertIn('<pre><code>x = &quot;$1&quot;  # &lt;tag&gt;</code></pre>', out)
        self.assertIn('<ul><li>项目 <strong>A</strong></li><li>项目 $x&lt;1$</li></ul>', out)
        self.assertIn('<ol><li>第一步</li><li>第二步</li></ol>', out)
        self.assertIn('<table><thead><tr><th>列</th><th>值</th></tr></thead><tbody><tr><td>a</td><td>$a&lt;b$</td></tr></tbody></table>', out)

        with self.assertRaisesRegex(ValueError, '未闭合'):
            render_block_markdown('$$\na = b')
        with self.assertRaisesRegex(ValueError, '未闭合'):
            render_block_markdown('前文 \\[\na = b')

    def test_extract_math_spans_respects_display_mode_and_code(self):
        md = '代码 `$x$` 与 ```\n$$y$$\n``` 以及 $a<b$、$$c=d$$、\\[e=f\\]、\\(g=h\\)'
        spans = extract_math_spans(md, is_html=False)
        self.assertEqual(spans, [
            (False, 'a<b'),
            (True, 'c=d'),
            (True, 'e=f'),
            (False, 'g=h'),
        ])
        html_doc = '<p><code>$x$</code> $a&lt;b$ <div class="math-block">$$c&amp;=d$$</div></p>'
        self.assertEqual(extract_math_spans(html_doc, is_html=True), [
            (False, 'a<b'),
            (True, 'c&=d'),
        ])


if __name__ == '__main__':
    unittest.main()
