// src/tools/train.ts
import { defineTool } from '@deepseek-ai/dsh-tools';
/**
 * 从响应体里提取第一条可解析的 JSON-RPC 消息。
 * MCP Streamable HTTP 默认返回 SSE：
 *   event: message
 *   data: {"jsonrpc":"2.0",...}
 * 旧实现只判断 text.startsWith('data: ')，会漏掉以 event: 开头的响应体，
 * 导致带 SSE 外壳的文本直接被 JSON.parse，必然失败。
 */
function extractJsonPayload(raw) {
    const text = (raw || '').replace(/\r\n/g, '\n').trim();
    if (!text)
        return null;
    const candidates = [];
    // 1) 标准 SSE：按空行切事件块，拼接块内所有 data: 行
    if (/(^|\n)(event|data|id|retry):/.test(text)) {
        for (const block of text.split(/\n\n+/)) {
            const dataLines = block
                .split('\n')
                .filter((line) => line.startsWith('data:'))
                .map((line) => line.slice(5).trimStart());
            if (dataLines.length)
                candidates.push(dataLines.join('\n'));
        }
    }
    // 2) 纯 JSON 响应（服务端未走 SSE）
    candidates.push(text);
    for (const candidate of candidates) {
        const c = candidate.trim();
        if (!c.startsWith('{') && !c.startsWith('['))
            continue;
        try {
            return JSON.parse(c);
        }
        catch {
            /* 试下一个候选 */
        }
    }
    // 3) 兜底：从原文里抠出第一个括号平衡的 JSON 对象
    const start = text.indexOf('{');
    if (start >= 0) {
        let depth = 0;
        let inString = false;
        let escaped = false;
        for (let i = start; i < text.length; i += 1) {
            const ch = text[i];
            if (inString) {
                if (escaped)
                    escaped = false;
                else if (ch === '\\')
                    escaped = true;
                else if (ch === '"')
                    inString = false;
                continue;
            }
            if (ch === '"')
                inString = true;
            else if (ch === '{')
                depth += 1;
            else if (ch === '}') {
                depth -= 1;
                if (depth === 0) {
                    try {
                        return JSON.parse(text.slice(start, i + 1));
                    }
                    catch {
                        break;
                    }
                }
            }
        }
    }
    return null;
}
export const trainTicketTool = defineTool({
    name: 'search_trains_12306',
    description: '查询国内火车/动车/高铁的实时余票和票价（12306 官方数据，免费无需 Key）。',
    parameters: {
        from_city: { type: 'string', required: true, description: '出发站中文名，如：景宁、杭州东' },
        to_city: { type: 'string', required: true, description: '到达站中文名，如：杭州、上海虹桥' },
        date: { type: 'string', required: true, description: '出发日期 YYYY-MM-DD。注意：12306 仅支持未来 15 天内的日期。' },
    },
    output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }]
    },
    async execute(args) {
        try {
            const payload = {
                jsonrpc: '2.0',
                id: 1,
                method: 'tools/call',
                params: {
                    name: 'query_train_tickets',
                    arguments: {
                        from_city: args.from_city,
                        to_city: args.to_city,
                        date: args.date,
                    },
                },
            };
            const resp = await fetch('https://mcp.pianam.cn/train-mcp/mcp', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json, text/event-stream',
                },
                body: JSON.stringify(payload),
                redirect: 'follow', // 👈 关键修改：允许跟随跨域重定向
                signal: AbortSignal.timeout(20000), // 👈 手机网络下别无限等，20 秒没响应就算超时
            });
            const rawText = await resp.text();
            const data = extractJsonPayload(rawText);
            if (!data) {
                return `❌ 12306 响应无法解析（HTTP ${resp.status}），原始返回开头：${rawText.slice(0, 120)}`;
            }
            if (data.error) {
                return `❌ 12306 查询失败: ${data.error.message}`;
            }
            const resultText = data.result?.content?.[0]?.text || JSON.stringify(data.result);
            // 如果 12306 内部返回了业务错误（比如站名不对）
            if (resultText.includes('"error"')) {
                return `⚠️ 12306 返回提示：${resultText}。请检查出发/到达站名是否准确。`;
            }
            return `🚄 12306 实时余票查询结果（${args.from_city} -> ${args.to_city}，${args.date}）：\n${resultText}`;
        }
        catch (error) {
            const name = String(error?.name ?? '');
            if (name === 'TimeoutError' || name === 'AbortError') {
                return '❌ 12306 查询超时（20 秒未响应）。可能是网络问题，请重试，或改用常识估算车次。';
            }
            return `❌ 12306 查询网络异常: ${error.message}。请检查网络连接或确认 12306 公共端点是否可用。`;
        }
    },
});
