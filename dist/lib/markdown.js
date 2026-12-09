// src/lib/markdown.ts
// 极简 Markdown → HTML 渲染器：零外部依赖、零网络请求，绝不会白屏。
// 覆盖路书会用到的语法：标题、段落、加粗、行内代码、链接、无序/有序列表（含一级缩进）、表格、引用、分割线。
function escapeHtml(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function inline(raw) {
    let s = escapeHtml(raw);
    // 行内代码
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    // 图片 ![alt](url)
    s = s.replace(/!\[([^\]]*)\]\(<?([^)\s>]+)>?\)/g, '<img alt="$1" src="$2" style="max-width:100%">');
    // 链接 [text](url) 或 [text](<url>)
    s = s.replace(/\[([^\]]+)\]\(\s*<?([^)\s>]+)>?\s*\)/g, (_m, text, url) => {
        const href = url.replace(/&amp;/g, '&');
        return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener">${text}</a>`;
    });
    // 裸链接 http(s)://...（不含已进 <a> 的）
    s = s.replace(/(^|[\s（(])(https?:\/\/[^\s<）)]+)/g, (_m, pre, url) => {
        return `${pre}<a href="${escapeHtml(url)}" target="_blank" rel="noopener">${url}</a>`;
    });
    // 加粗 / 斜体
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
    return s;
}
function splitRow(line) {
    let t = line.trim();
    if (t.startsWith('|'))
        t = t.slice(1);
    if (t.endsWith('|'))
        t = t.slice(0, -1);
    return t.split('|').map(c => c.trim());
}
const SEP_RE = /^\s*\|?[\s:|-]*-[\s:|-]*\|?[\s:|-]*$/;
function buildList(items, ordered) {
    const base = Math.min(...items.map(i => i.indent));
    let html = ordered ? '<ol>' : '<ul>';
    let depth = 0;
    let openSub = false;
    for (const it of items) {
        const lvl = it.indent > base ? 1 : 0;
        if (lvl === 1 && !openSub) {
            html += ordered ? '<ol>' : '<ul>';
            openSub = true;
        }
        else if (lvl === 0 && openSub) {
            html += ordered ? '</ol>' : '</ul>';
            openSub = false;
        }
        html += `<li>${inline(it.text)}</li>`;
        depth = lvl;
    }
    if (openSub)
        html += ordered ? '</ol>' : '</ul>';
    html += ordered ? '</ol>' : '</ul>';
    void depth;
    return html;
}
export function renderMarkdown(md) {
    const lines = String(md ?? '').replace(/\r\n?/g, '\n').split('\n');
    const out = [];
    let i = 0;
    while (i < lines.length) {
        const raw = lines[i];
        const line = raw.trimEnd();
        if (!line.trim()) {
            i++;
            continue;
        }
        // 分割线
        if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
            out.push('<hr>');
            i++;
            continue;
        }
        // 标题
        const h = /^(#{1,6})\s+(.*)$/.exec(line);
        if (h) {
            const lvl = h[1].length;
            out.push(`<h${lvl}>${inline(h[2].trim())}</h${lvl}>`);
            i++;
            continue;
        }
        // 表格
        if (line.includes('|') && i + 1 < lines.length && SEP_RE.test(lines[i + 1])) {
            const header = splitRow(line);
            const aligns = splitRow(lines[i + 1]).map(c => /^:.*:$/.test(c) ? 'center' : /^:/.test(c) ? 'left' : /:$/.test(c) ? 'right' : '');
            i += 2;
            const rows = [];
            while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
                rows.push(splitRow(lines[i]));
                i++;
            }
            const th = header
                .map((c, idx) => `<th${aligns[idx] ? ` style="text-align:${aligns[idx]}"` : ''}>${inline(c)}</th>`)
                .join('');
            const tb = rows
                .map(r => '<tr>' + header.map((_c, idx) => `<td>${inline(r[idx] ?? '')}</td>`).join('') + '</tr>')
                .join('');
            out.push(`<table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody></table>`);
            continue;
        }
        // 引用
        if (/^\s*>\s?/.test(line)) {
            const buf = [];
            while (i < lines.length && /^\s*>\s?/.test(lines[i])) {
                buf.push(lines[i].replace(/^\s*>\s?/, ''));
                i++;
            }
            out.push(`<blockquote>${renderMarkdown(buf.join('\n'))}</blockquote>`);
            continue;
        }
        // 列表
        if (/^(\s*)([-*+]|\d+[.)])\s+/.test(raw)) {
            const items = [];
            let ordered = false;
            while (i < lines.length) {
                const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
                if (!m)
                    break;
                if (items.length === 0)
                    ordered = /\d/.test(m[2]);
                const indent = m[1].replace(/\t/g, '  ').length;
                let text = m[3];
                i++;
                // 缩进的续行并入当前条目
                while (i < lines.length &&
                    lines[i].trim() &&
                    !/^(\s*)([-*+]|\d+[.)])\s+/.test(lines[i]) &&
                    /^\s{2,}/.test(lines[i])) {
                    text += ' ' + lines[i].trim();
                    i++;
                }
                items.push({ indent, text });
            }
            out.push(buildList(items, ordered));
            continue;
        }
        // 段落
        const buf = [line.trim()];
        i++;
        while (i < lines.length) {
            const L = lines[i];
            if (!L.trim())
                break;
            if (/^\s*(#{1,6}\s|>|[-*+]\s|\d+[.)]\s)/.test(L))
                break;
            if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(L))
                break;
            if (L.includes('|') && i + 1 < lines.length && SEP_RE.test(lines[i + 1]))
                break;
            buf.push(L.trim());
            i++;
        }
        out.push(`<p>${buf.map(inline).join('<br>')}</p>`);
    }
    return out.join('\n');
}
