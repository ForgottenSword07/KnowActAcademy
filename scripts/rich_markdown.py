"""Shared Markdown + multi-line LaTeX math compiler for KnowAct Academy.

Supports both:
- `render_note_markdown`: full Python-Markdown notes (knowledge library) with
  code-first stashing and display/inline math protection.
- `render_block_markdown` / `render_inline_md`: structured card/question Markdown
  (course packs and interactive final-exam papers) with verbatim multi-line
  `$$...$$` and `\\[...\\]` display blocks and safe HTML escaping.
"""
from __future__ import annotations

import html
import re
import secrets

import markdown

_FENCED_CODE_RE = re.compile(r'(?ms)(```[^\n]*\n[\s\S]*?```|~~~[^\n]*\n[\s\S]*?~~~)')
_INLINE_CODE_RE = re.compile(r'(`+)(?!`)(.*?)(?<!`)\1', re.S)
_DISPLAY_MATH_RE = re.compile(r'\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]')
_INLINE_MATH_RE = re.compile(
    r'\\\([\s\S]+?\\\)|(?<!\\)\$(?!\s)(?:\\.|[^$\n])+?(?<!\s)\$(?![0-9])'
)
_INLINE_TOKEN_RE = re.compile(
    r'(\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|'
    r'(?<!\\)\$(?!\s)(?:\\.|[^$\n])+?(?<!\s)\$(?![0-9])|`[^`\n]+`)'
)
_TABLE_SEP_RE = re.compile(r'\s*\|?(?:\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?\s*')
_UL_RE = re.compile(r'^\s*[-*]\s+')
_OL_RE = re.compile(r'^\s*\d+\.\s+')
_HTML_CODE_RE = re.compile(r'<pre\b[\s\S]*?</pre>|<code\b[\s\S]*?</code>', re.I)
_EXTRACT_MATH_RE = re.compile(
    r'\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|'
    r'(?<!\\)\$(?!\s)((?:\\.|[^$\n])+?)(?<!\s)\$(?![0-9])'
)


def _fresh_nonce(text: str) -> str:
    while True:
        nonce = secrets.token_hex(4).upper()
        if f'ZXCODE{nonce}' not in text and f'ZXMATH{nonce}' not in text:
            return nonce


def render_note_markdown(body: str) -> str:
    """Render Markdown study notes while preserving code and multi-line TeX math."""
    text = (body or '').replace('\r\n', '\n')
    nonce = _fresh_nonce(text)
    code_tokens: list[str] = []
    math_tokens: list[str] = []

    def stash_code(match: re.Match[str]) -> str:
        code_tokens.append(match.group(0))
        return f'ZXCODE{nonce}T{len(code_tokens) - 1}ZX'

    def stash_math(match: re.Match[str]) -> str:
        math_tokens.append(match.group(0))
        return f'ZXMATH{nonce}T{len(math_tokens) - 1}ZX'

    # 1. Stash fenced and inline code first so `$` / `$$` / `\[` inside code are untouched.
    text = _FENCED_CODE_RE.sub(stash_code, text)
    text = _INLINE_CODE_RE.sub(stash_code, text)

    # 2. Stash display math (multi-line $$...$$ and \[...\]) before inline math.
    text = _DISPLAY_MATH_RE.sub(stash_math, text)

    # 3. Stash inline math (\(...\) and $...$).
    text = _INLINE_MATH_RE.sub(stash_math, text)

    # 4. Restore code before running Python-Markdown so code blocks/spans render normally.
    if code_tokens:
        code_re = re.compile(rf'ZXCODE{nonce}T(\d+)ZX')
        text = code_re.sub(lambda m: code_tokens[int(m.group(1))], text)

    rendered = markdown.markdown(text, extensions=['sane_lists', 'tables', 'fenced_code'])

    # 5. Restore math as HTML-escaped plain text for KaTeX auto-render.
    if math_tokens:
        math_re = re.compile(rf'ZXMATH{nonce}T(\d+)ZX')
        rendered = math_re.sub(
            lambda m: html.escape(math_tokens[int(m.group(1))], quote=False),
            rendered,
        )
    return rendered


def is_table_sep(line: str) -> bool:
    return bool(_TABLE_SEP_RE.fullmatch(line))


def split_table_row(line: str) -> list[str]:
    s = line.strip()
    if s.startswith('|'):
        s = s[1:]
    if s.endswith('|'):
        s = s[:-1]
    return [cell.strip() for cell in s.split('|')]


def render_inline_md(text: str) -> str:
    """Escape HTML and convert inline Markdown while keeping LaTeX math untouched."""
    tokens: list[tuple[str, str]] = []
    pos = 0
    for m in _INLINE_TOKEN_RE.finditer(text):
        if m.start() > pos:
            tokens.append(('text', text[pos:m.start()]))
        tok = m.group(0)
        if tok.startswith('`') and tok.endswith('`'):
            tokens.append(('code', tok[1:-1]))
        else:
            tokens.append(('math', tok))
        pos = m.end()
    if pos < len(text):
        tokens.append(('text', text[pos:]))

    out: list[str] = []
    for kind, value in tokens:
        if kind == 'code':
            out.append(f'<code>{html.escape(value)}</code>')
        elif kind == 'math':
            # Keep raw newlines inside multi-line math verbatim; never inject <br>.
            out.append(html.escape(value, quote=False))
        else:
            escaped = html.escape(value, quote=False)
            escaped = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', escaped)
            escaped = re.sub(r'(?<!\*)\*([^*\n]+)\*(?!\*)', r'<em>\1</em>', escaped)
            escaped = escaped.replace('\n', '<br>')
            out.append(escaped)
    return ''.join(out)


def _has_open_display_math(text: str) -> str | None:
    """Return unclosed display delimiter ('$$' or '\\]') if text ends inside one."""
    open_delim: str | None = None
    i = 0
    n = len(text)
    while i < n:
        ch = text[i]
        if ch == '\\' and i + 1 < n:
            nxt = text[i + 1]
            if open_delim is None and nxt == '[':
                open_delim = '\\]'
                i += 2
                continue
            if open_delim == '\\]' and nxt == ']':
                open_delim = None
                i += 2
                continue
            i += 2
            continue
        if ch == '$' and i + 1 < n and text[i + 1] == '$':
            if open_delim is None:
                open_delim = '$$'
            elif open_delim == '$$':
                open_delim = None
            i += 2
            continue
        i += 1
    return open_delim


def _is_single_line_display(stripped: str, opener: str, closer: str) -> bool:
    if not (stripped.startswith(opener) and stripped.endswith(closer)):
        return False
    if len(stripped) < len(opener) + len(closer):
        return False
    inner = stripped[len(opener):-len(closer)]
    if opener == '$$':
        return '$$' not in inner
    return '\\[' not in inner and '\\]' not in inner


def render_block_markdown(md_text: str) -> str:
    """Convert structured Markdown (paragraphs, tables, lists, code, display math) to safe HTML."""
    text = (md_text or '').replace('\r\n', '\n').strip()
    if not text:
        return ''
    lines = text.split('\n')
    blocks: list[str] = []
    i = 0
    total = len(lines)
    while i < total:
        line = lines[i]
        stripped = line.strip()
        if not stripped:
            i += 1
            continue

        # Fenced code block
        if stripped.startswith('```'):
            fence = stripped[:3]
            code_lines: list[str] = []
            i += 1
            while i < total and not lines[i].strip().startswith(fence):
                code_lines.append(lines[i])
                i += 1
            if i < total:
                i += 1
            blocks.append(f'<pre><code>{html.escape(chr(10).join(code_lines))}</code></pre>')
            continue

        # Standalone display-math block ($$ ... $$ or \[ ... \])
        if stripped.startswith('$$') or stripped.startswith('\\['):
            opener, closer = ('$$', '$$') if stripped.startswith('$$') else ('\\[', '\\]')
            if _is_single_line_display(stripped, opener, closer):
                blocks.append(f'<div class="math-block">{html.escape(stripped, quote=False)}</div>')
                i += 1
                continue
            if _has_open_display_math(stripped) is not None:
                math_lines = [line]
                i += 1
                closed = False
                while i < total:
                    math_lines.append(lines[i])
                    if lines[i].strip().endswith(closer):
                        closed = True
                        i += 1
                        break
                    i += 1
                if not closed:
                    label = '$$' if opener == '$$' else '\\['
                    raise ValueError(f'未闭合的 {label} 公式块')
                block = '\n'.join(math_lines).strip()
                blocks.append(f'<div class="math-block">{html.escape(block, quote=False)}</div>')
                continue

        # Markdown table
        if '|' in line and i + 1 < total and is_table_sep(lines[i + 1]):
            headers = split_table_row(line)
            i += 2
            rows: list[list[str]] = []
            while i < total and '|' in lines[i] and lines[i].strip():
                rows.append(split_table_row(lines[i]))
                i += 1
            thead = '<thead><tr>' + ''.join(f'<th>{render_inline_md(c)}</th>' for c in headers) + '</tr></thead>'
            tbody = '<tbody>' + ''.join(
                '<tr>' + ''.join(f'<td>{render_inline_md(c)}</td>' for c in r) + '</tr>' for r in rows
            ) + '</tbody>'
            blocks.append(f'<table>{thead}{tbody}</table>')
            continue

        # Unordered list
        if _UL_RE.match(line):
            items: list[str] = []
            while i < total and _UL_RE.match(lines[i]):
                items.append(_UL_RE.sub('', lines[i]).strip())
                i += 1
            blocks.append('<ul>' + ''.join(f'<li>{render_inline_md(item)}</li>' for item in items) + '</ul>')
            continue

        # Ordered list
        if _OL_RE.match(line):
            items = []
            while i < total and _OL_RE.match(lines[i]):
                items.append(_OL_RE.sub('', lines[i]).strip())
                i += 1
            blocks.append('<ol>' + ''.join(f'<li>{render_inline_md(item)}</li>' for item in items) + '</ol>')
            continue

        # Paragraph (preserve mid-paragraph multi-line $$...$$ / \[...\] without splitting)
        para: list[str] = []
        open_math: str | None = None
        while i < total:
            cur = lines[i]
            cur_stripped = cur.strip()
            if open_math is not None:
                para.append(cur)
                i += 1
                if _has_open_display_math('\n'.join(para)) is None:
                    open_math = None
                continue
            if not cur_stripped:
                break
            if para and (
                cur_stripped.startswith('```')
                or cur_stripped.startswith('$$')
                or cur_stripped.startswith('\\[')
                or ('|' in cur and i + 1 < total and is_table_sep(lines[i + 1]))
                or _UL_RE.match(cur)
                or _OL_RE.match(cur)
            ):
                break
            para.append(cur_stripped)
            open_math = _has_open_display_math('\n'.join(para))
            i += 1
        if open_math is not None:
            label = '$$' if open_math == '$$' else '\\['
            raise ValueError(f'未闭合的 {label} 公式块')
        blocks.append(f'<p>{render_inline_md(chr(10).join(para))}</p>')
    return ''.join(blocks)


def extract_math_spans(text: str, *, is_html: bool = False) -> list[tuple[bool, str]]:
    """Extract `(is_display, latex)` spans while ignoring code blocks/spans."""
    cleaned = (text or '').replace('\r\n', '\n')
    if is_html:
        cleaned = _HTML_CODE_RE.sub(' ', cleaned)
    else:
        cleaned = _FENCED_CODE_RE.sub(' ', cleaned)
        cleaned = _INLINE_CODE_RE.sub(' ', cleaned)

    spans: list[tuple[bool, str]] = []
    for m in _EXTRACT_MATH_RE.finditer(cleaned):
        if m.group(1) is not None:
            expr = m.group(1)
            spans.append((True, html.unescape(expr) if is_html else expr))
        elif m.group(2) is not None:
            expr = m.group(2)
            spans.append((True, html.unescape(expr) if is_html else expr))
        elif m.group(3) is not None:
            expr = m.group(3)
            spans.append((False, html.unescape(expr) if is_html else expr))
        else:
            expr = m.group(4)
            spans.append((False, html.unescape(expr) if is_html else expr))
    return spans
