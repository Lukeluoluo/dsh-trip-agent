// src/utils.ts
import { missingKeyNotice } from './keyPanel.js';
/** 所有外部接口的统一超时（毫秒）。手机网络下 15 秒够用，避免请求无限挂住。 */
export const API_TIMEOUT_MS = 15000;
/**
 * 带超时的 fetch：所有外部请求都必须走这里。
 * 一旦超时，fetch 会抛 TimeoutError，由 keyPanel.toToolError 翻译成人话。
 */
export function fetchWithTimeout(input, init = {}, timeoutMs = API_TIMEOUT_MS) {
    return fetch(input, { ...init, signal: AbortSignal.timeout(timeoutMs) });
}
export async function callAmapApi(endpoint, params) {
    const key = process.env.AMAP_API_KEY;
    if (!key)
        throw new Error(missingKeyNotice(['AMAP_API_KEY']));
    const url = new URL(`https://restapi.amap.com/v3/${endpoint}`);
    url.searchParams.append("key", key);
    Object.entries(params).forEach(([k, v]) => url.searchParams.append(k, v));
    const resp = await fetchWithTimeout(url.toString());
    const data = await resp.json();
    if (data.status !== "1")
        throw new Error(`高德 API 错误: ${data.info}`);
    return data;
}
/**
 * 从响应体里提取第一条可解析的 JSON-RPC 消息。
 * MCP Streamable HTTP 默认返回 SSE：
 *   event: message
 *   data: {"jsonrpc":"2.0",...}
 * 旧实现只判断 startsWith('data: ') 和 includes('text/event-stream')，
 * 两者对以 event: 开头的响应体都不成立，于是 SSE 外壳被直接 JSON.parse，必然失败。
 */
export function extractJsonPayload(raw) {
    const text = (raw || '').replace(/\r\n/g, '\n').trim();
    if (!text)
        return null;
    const candidates = [];
    // 1) 标准 SSE：按空行切事件块，拼接块内所有 data: 行
    if (/(^|\n)(event|data|id|retry):/.test(text)) {
        for (const block of text.split(/\n\n+/)) {
            const dataLines = block
                .split('\n')
                .filter((line) => line.trimStart().startsWith('data:'))
                .map((line) => line.trimStart().slice(5).trimStart());
            if (!dataLines.length)
                continue;
            // 规范要求用 \n 连接；但有的服务端把 JSON 从中间断行，\n 会插进字符串里让解析失败，
            // 所以两种拼法都作为候选。
            candidates.push(dataLines.join('\n'));
            if (dataLines.length > 1)
                candidates.push(dataLines.join(''));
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
export async function callTuniuMcp(service, toolName, args) {
    const apiKey = process.env.TUNIU_API_KEY;
    if (!apiKey)
        throw new Error(missingKeyNotice(['TUNIU_API_KEY']));
    const resp = await fetchWithTimeout(`https://openapi.tuniu.cn/mcp/${service}`, {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Accept": "application/json, text/event-stream",
            "apiKey": apiKey
        },
        body: JSON.stringify({
            jsonrpc: "2.0",
            id: crypto.randomUUID(),
            method: "tools/call",
            params: { name: toolName, arguments: args }
        })
    }, 20000); // 途牛走 MCP，偶尔偏慢，给 20 秒
    const raw = await resp.text();
    const data = extractJsonPayload(raw);
    if (!data) {
        return { error: `途牛接口解析失败（HTTP ${resp.status}）：${raw.slice(0, 200)}` };
    }
    if (data.error)
        return { error: `途牛错误: ${data.error.message}` };
    const inner = data.result?.content?.[0]?.text;
    if (typeof inner !== 'string' || !inner.trim())
        return data.result ?? data;
    // 途牛把业务数据再包了一层 JSON 字符串；解析不了就原样返回，不要当成错误
    try {
        return JSON.parse(inner);
    }
    catch {
        return inner;
    }
}
