import { defineTool } from '@deepseek-ai/dsh-tools';
import { callAmapApi, fetchWithTimeout } from '../utils.js';
import { missingKeyNotice, toToolError } from '../keyPanel.js';
export const weatherTool = defineTool({
    name: 'get_weather',
    description: '获取指定城市未来 7 天的天气信息',
    parameters: { location: { type: 'string', required: true, description: '城市名称' } },
    output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }]
    },
    async execute({ location }) {
        const host = process.env.QWEATHER_HOST;
        const key = process.env.QWEATHER_KEY;
        // 缺 Key 时先返回面板，避免拼出 https://undefined/... 这种无意义请求
        if (!key || !host)
            return missingKeyNotice(['QWEATHER_API_KEY']);
        try {
            const locRes = await fetchWithTimeout(`https://${host}/geo/v2/city/lookup?location=${encodeURIComponent(location)}&key=${key}`).then(r => r.json());
            if (locRes.code !== '200' || !locRes.location?.length)
                return `找不到城市「${location}」，请换一个说法（例如用「潮州」而不是「潮汕古城」）。`;
            const locId = locRes.location[0].id;
            const weaRes = await fetchWithTimeout(`https://${host}/v7/weather/7d?location=${locId}&key=${key}`).then(r => r.json());
            if (weaRes.code !== '200' || !weaRes.daily?.length)
                return `天气接口返回异常：code=${weaRes.code}`;
            return JSON.stringify(weaRes.daily.map((d) => ({ date: d.fxDate, weather: d.textDay, maxTemp: d.tempMax, minTemp: d.tempMin })));
        }
        catch (e) {
            return toToolError(e, '查询失败');
        }
    }
});
export const poiTool = defineTool({
    name: 'search_map_poi',
    description: '根据关键词和城市搜索真实地点（景点、餐厅等），返回经纬度',
    parameters: {
        keyword: { type: 'string', required: true, description: '关键词' },
        city: { type: 'string', required: true, description: '城市' }
    },
    output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }]
    },
    async execute({ keyword, city }) {
        try {
            const data = await callAmapApi('place/text', { keywords: keyword, city, citylimit: 'true', extensions: 'all' });
            const results = (data.pois || []).slice(0, 5).map((p) => ({
                name: p.name, address: p.address, location: p.location, rating: p.biz_ext?.rating || '暂无'
            }));
            if (!results.length)
                return `高德没搜到「${city} · ${keyword}」。建议换关键词（更短、更通用，例如用「牛肉火锅」而不是店名）。`;
            return JSON.stringify(results);
        }
        catch (e) {
            return toToolError(e, '搜索失败');
        }
    }
});
export const reviewTool = defineTool({
    name: 'get_reviews',
    description: '搜索某个景点的真实差评',
    parameters: { poi_name: { type: 'string', required: true, description: '地点名称' } },
    output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }]
    },
    async execute({ poi_name }) {
        if (!process.env.TAVILY_API_KEY)
            return missingKeyNotice(['TAVILY_API_KEY']);
        try {
            const resp = await fetchWithTimeout('https://api.tavily.com/search', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ api_key: process.env.TAVILY_API_KEY, query: `${poi_name} 评价 差评 避坑`, max_results: 3 })
            });
            if (!resp.ok)
                throw new Error(`Tavily HTTP ${resp.status}`);
            const data = await resp.json();
            if (!data.results?.length)
                return `未搜到「${poi_name}」的相关评价。`;
            return data.results.map((r) => r.content).join('\n---\n');
        }
        catch (e) {
            return toToolError(e, '查询失败');
        }
    }
});
