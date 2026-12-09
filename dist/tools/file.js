// src/tools/file.ts
import { defineTool } from '@deepseek-ai/dsh-tools';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { renderMarkdown } from '../lib/markdown.js';
/**
 * 交付策略（按平台分叉）：
 * - Windows：写桌面 HTML，并交给 present 作为文件卡片推出
 * - 其他（DSH Go 手机端 / macOS / Linux）：不写文件，直接让模型把攻略贴在聊天窗口
 * 环境变量 DSH_TRIP_OUTPUT_DIR 可以强制指定 Windows 下的输出目录。
 */
function isWindows() {
    return process.platform === 'win32';
}
/** 写不进去时统一返回这段：明确告诉模型别再试、直接在聊天里输出 */
function chatFallback(reason) {
    return [
        `⚠️ 未写入文件：${reason}`,
        '',
        'CHAT_FALLBACK=1：不要再重试写文件，也不要调用 present。',
        '请直接在对话中用 Markdown 输出完整攻略正文（保留所有高德链接、时间轴、账单表），让用户直接在聊天窗口里看。',
    ].join('\n');
}
export const saveFileTool = defineTool({
    name: 'save_itinerary_to_file',
    description: '将最终生成的旅游行程攻略保存为排版精美的本地 HTML 文件（纯静态、零外部依赖，断网也能正常显示）。Windows 桌面端会写文件；手机端（DSH Go）不写文件，改为让模型直接在聊天窗口输出全文。',
    parameters: {
        content: { type: 'string', required: true, description: '完整的旅游攻略文本内容（Markdown 格式）' },
        filename: { type: 'string', required: true, description: '文件名，例如：为你定制的旅行攻略.html' }
    },
    output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }]
    },
    async execute({ content, filename }) {
        try {
            // 1. 非 Windows（含 DSH Go 手机端）→ 不写文件，直接在窗口输出
            if (!isWindows()) {
                return chatFallback('当前不是 Windows 环境（手机端或其它系统），按约定改为聊天窗口直接输出。');
            }
            // 2. 固定文件名，不带时间戳；只取 basename，防路径穿越
            let finalFilename = String(filename || '旅行攻略').replace(/\.(md|txt)$/i, '.html');
            if (!finalFilename.endsWith('.html'))
                finalFilename += '.html';
            finalFilename = path.basename(finalFilename);
            // 3. Windows 写桌面（环境变量可覆盖）
            const targetDir = process.env.DSH_TRIP_OUTPUT_DIR
                ? path.resolve(process.env.DSH_TRIP_OUTPUT_DIR)
                : path.join(os.homedir(), 'Desktop');
            if (!fs.existsSync(targetDir))
                fs.mkdirSync(targetDir, { recursive: true });
            const finalFilePath = path.join(targetDir, finalFilename);
            // 4. Markdown 在 Node 端渲染成 HTML（不依赖 CDN，断网也不白屏）
            const bodyHtml = renderMarkdown(String(content ?? ''));
            // 5. 构造离线可用的 HTML：无 script、无外链字体、无 CDN
            const htmlTemplate = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${finalFilename.replace('.html', '')}</title>
<style>
  :root{--primary:#0d6efd;--ink:#1f2328;--muted:#5b6570;--line:#e3e7ec;--bg:#f6f8fa}
  *{box-sizing:border-box}
  body{margin:0;padding:20px;background:var(--bg);color:var(--ink);line-height:1.75;
       font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",Roboto,Arial,sans-serif;
       display:flex;justify-content:center}
  .container{width:100%;max-width:860px;background:#fff;padding:28px 34px 44px;border-radius:14px;
             box-shadow:0 6px 24px rgba(16,24,40,.07)}
  h1{font-size:24px;text-align:center;color:var(--primary);border:none;margin:6px 0 10px}
  h2{font-size:18px;margin:32px 0 12px;padding-bottom:8px;border-bottom:2px solid var(--line)}
  h3{font-size:15.5px;margin:20px 0 8px;color:var(--primary)}
  h4{font-size:14.5px;margin:16px 0 6px}
  p{margin:10px 0}
  ul,ol{padding-left:22px;margin:10px 0}
  li{margin:5px 0;word-break:break-word}
  a{color:var(--primary);text-decoration:none;font-weight:600}
  a:hover{text-decoration:underline}
  strong{font-weight:700}
  code{background:#f1f3f5;padding:2px 6px;border-radius:5px;font-size:13px}
  hr{border:none;border-top:1px solid var(--line);margin:26px 0}
  table{width:100%;border-collapse:collapse;margin:14px 0;font-size:13.5px}
  th,td{border:1px solid var(--line);padding:8px 10px;text-align:left;vertical-align:top;word-break:break-word}
  th{background:#f1f3f5;font-weight:700}
  tr:nth-child(even) td{background:#fafbfc}
  blockquote{border-left:4px solid var(--primary);margin:14px 0;padding:10px 16px;
             background:#eef5ff;border-radius:0 8px 8px 0;color:#0a58ca}
  blockquote p{margin:6px 0}
  img{max-width:100%;border-radius:8px}
  @media print{body{background:#fff;padding:0;display:block}.container{max-width:100%;box-shadow:none;padding:0}}
</style>
</head>
<body>
<div class="container">
${bodyHtml}
</div>
</body>
</html>`;
            fs.writeFileSync(finalFilePath, htmlTemplate, 'utf-8');
            // 6. 自检：正文里有没有高德链接（没有说明模型漏了逐点链接）
            const linkCount = (String(content).match(/uri\.amap\.com\/marker\?position=/g) || []).length;
            const warn = linkCount === 0
                ? '\n⚠️ 自检未通过：正文里没有检测到任何高德单点链接。请先调用 generate_amap_marker_link，把每个地点一条链接写进正文，再重新保存一次。'
                : `\n🔎 自检：正文含 ${linkCount} 条高德单点导航链接。`;
            // 7. 返回：Windows 下 present 把文件作为卡片推出
            return [
                `✅ 精美路书已生成（纯静态、零 CDN，离线可开）。${warn}`,
                `FILE_PATH=${finalFilePath}`,
                `FILE_URL=file:///${finalFilePath.replace(/\\/g, '/')}`,
                '',
                '⚠️ 下一步（必做）：调用 present 工具，files 传 [{"path": "上面 FILE_PATH 的值", "description": "旅行攻略（离线可开，含每日单点导航）"}]，把文件作为卡片推给用户。',
                '⚠️ 不要只在聊天里丢 file:// 链接——GUI 跑在 http:// 下，浏览器会拦掉对本地文件的跳转。',
                '📌 结尾必须加一句：高德地图链接无法在 DeepSeek 内直接打开，把 HTML 文件下载下来、用浏览器打开即可。',
            ].join('\n');
        }
        catch (error) {
            // 任何意外都降级为「聊天窗口直接看」，不给用户一个打不开的路径
            return chatFallback(`写入失败（${error?.code ?? 'ERROR'}: ${error?.message ?? error}）。`);
        }
    }
});
