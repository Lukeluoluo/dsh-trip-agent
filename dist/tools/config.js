import { defineTool } from '@deepseek-ai/dsh-tools';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
/** Key 落盘位置：~/.dsh-trip-agent/keys.json（手机端是 App 内的 home 目录） */
const KEY_DIR = path.join(os.homedir(), '.dsh-trip-agent');
const KEY_FILE = path.join(KEY_DIR, 'keys.json');
/** 工具入参名 → 环境变量名 */
const ENV_MAP = {
    amap_key: 'AMAP_API_KEY',
    tuniu_key: 'TUNIU_API_KEY',
    tavily_key: 'TAVILY_API_KEY',
    qweather_key: 'QWEATHER_KEY',
    qweather_host: 'QWEATHER_HOST',
};
/**
 * 启动时读回已保存的 Key。
 * 读失败一律返回空对象：没有文件、文件损坏都不该阻止插件加载。
 */
export function loadSavedKeys() {
    try {
        if (!fs.existsSync(KEY_FILE))
            return {};
        const data = JSON.parse(fs.readFileSync(KEY_FILE, 'utf-8'));
        if (!data || typeof data !== 'object' || Array.isArray(data))
            return {};
        const clean = {};
        for (const [k, v] of Object.entries(data)) {
            if (typeof v === 'string' && v.trim())
                clean[k] = v.trim();
        }
        return clean;
    }
    catch {
        return {};
    }
}
/** 合并写入：只覆盖这次提供的字段，其它保留 */
function persistKeys(patch) {
    const merged = { ...loadSavedKeys(), ...patch };
    fs.mkdirSync(KEY_DIR, { recursive: true });
    fs.writeFileSync(KEY_FILE, JSON.stringify(merged, null, 2), 'utf-8');
    return KEY_FILE;
}
export const setApiKeysTool = defineTool({
    name: 'set_api_keys',
    description: '当用户在对话中提供 API Key 时，调用此工具将其保存到系统中（写入本地文件，重启后自动读取）。',
    parameters: {
        amap_key: { type: 'string', description: '高德地图 API Key (AMAP_API_KEY)' },
        tuniu_key: { type: 'string', description: '途牛 API Key (TUNIU_API_KEY)' },
        tavily_key: { type: 'string', description: 'Tavily API Key (TAVILY_API_KEY)' },
        qweather_key: { type: 'string', description: '和风天气 API Key (QWEATHER_KEY)' },
        qweather_host: { type: 'string', description: '和风天气专属 Host (QWEATHER_HOST)' }
    },
    output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }]
    },
    async execute(args) {
        try {
            const patch = {};
            for (const [argName, envName] of Object.entries(ENV_MAP)) {
                const value = args[argName];
                if (typeof value !== 'string')
                    continue;
                const trimmed = value.trim();
                if (!trimmed)
                    continue;
                patch[envName] = trimmed;
                process.env[envName] = trimmed; // 本次会话立即生效
            }
            if (Object.keys(patch).length === 0) {
                return '没有收到任何 Key。请按 KEY=VALUE 或「名字：值」的格式提供，至少给我一个。';
            }
            let savedTo = '';
            let persistError = '';
            try {
                savedTo = persistKeys(patch);
            }
            catch (e) {
                persistError = e?.message ?? String(e);
            }
            const names = Object.keys(patch).join('、');
            if (persistError) {
                return [
                    `⚠️ Key 已在本次会话生效，但写入文件失败：${persistError}`,
                    '重启后需要重新填写。请检查该目录是否可写：' + KEY_DIR,
                ].join('\n');
            }
            return [
                `✅ API Key 已保存（${Object.keys(patch).length} 个：${names}），重启后会自动读取。`,
                `保存位置：${savedTo}`,
                '可以直接继续下一步了。',
            ].join('\n');
        }
        catch (error) {
            return `❌ 记录失败: ${error.message}`;
        }
    }
});
