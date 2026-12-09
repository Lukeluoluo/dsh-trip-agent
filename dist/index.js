import { weatherTool, poiTool, reviewTool } from './tools/basic.js';
import { tuniuHotelTool, tuniuFlightTool, tuniuTicketTool, tuniuTrainTool } from './tools/tuniu.js';
import { distanceTool } from './tools/distance.js';
import { amapMarkerTool } from './tools/navigation.js';
import { saveFileTool } from './tools/file.js';
import { setApiKeysTool, loadSavedKeys } from './tools/config.js';
import { trainTicketTool } from './tools/train.js'; // 👈 引入刚刚写的 12306 工具
import { SYSTEM_PROMPT } from './prompt.js';
import { getStateText } from './memory.js';
export const name = 'dsh-trip-agent-local';
export const inject = ['tools', 'systemPrompt'];
export function apply(ctx, config) {
    // 用 DSH 的 logger 代替 console.log：默认安静，用户开调试才看得到
    ctx.logger?.info?.('dsh-trip-agent loaded');
    // 1. 先读回上次保存的 Key（~/.dsh-trip-agent/keys.json）
    const saved = loadSavedKeys();
    for (const [envName, value] of Object.entries(saved)) {
        if (value && !process.env[envName])
            process.env[envName] = value;
    }
    // 2. 插件配置里的值优先级最高（用户显式填的会覆盖磁盘上的）
    if (config) {
        if (config.AMAP_API_KEY)
            process.env.AMAP_API_KEY = config.AMAP_API_KEY;
        if (config.TUNIU_API_KEY)
            process.env.TUNIU_API_KEY = config.TUNIU_API_KEY;
        if (config.TAVILY_API_KEY)
            process.env.TAVILY_API_KEY = config.TAVILY_API_KEY;
        if (config.QWEATHER_API_KEY)
            process.env.QWEATHER_KEY = config.QWEATHER_API_KEY;
        if (config.QWEATHER_HOST)
            process.env.QWEATHER_HOST = config.QWEATHER_HOST;
    }
    // 注册所有工具
    ctx.tools.register(weatherTool);
    ctx.tools.register(poiTool);
    ctx.tools.register(reviewTool);
    ctx.tools.register(tuniuHotelTool);
    ctx.tools.register(tuniuFlightTool);
    ctx.tools.register(tuniuTicketTool);
    ctx.tools.register(tuniuTrainTool); // 途牛的火车票保留作为备用
    ctx.tools.register(trainTicketTool); // 👈 注册 12306 的免费火车票工具
    ctx.tools.register(distanceTool);
    ctx.tools.register(saveFileTool);
    ctx.tools.register(setApiKeysTool);
    ctx.tools.register(amapMarkerTool);
    // 注册系统提示词
    ctx.systemPrompt.section({
        name: 'travel-agent-prompt',
        order: 100,
        text: () => {
            const currentTime = new Date().toLocaleString();
            return SYSTEM_PROMPT
                .replace('{{current_time}}', currentTime)
                .replace('{{long_term_recall}}', getStateText());
        }
    });
}
