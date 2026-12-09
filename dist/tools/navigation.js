// src/tools/navigation.ts
import { defineTool } from '@deepseek-ai/dsh-tools';
/** 短名：高德网页版搜索会截断过长/带括号的名称，这里做个清洗 */
function shortName(name) {
    return name
        .replace(/[（(].*?[)）]/g, '') // 去掉括号补充说明
        .replace(/[·\s]+/g, '') // 去掉间隔号与空格
        .trim() || name.trim();
}
// 注意：position 的逗号必须原样保留。URLSearchParams / encodeURIComponent 都会把逗号编码成 %2C，
// 高德严格解析时会失败，所以 position 单独手拼，只有 name 走编码。
function enc(s) {
    return encodeURIComponent(s);
}
/** 单点链接：一个坐标 + 一个名字，手机点开直接落到该 POI */
function markerLink(p) {
    return (`https://uri.amap.com/marker?position=${p.lng},${p.lat}` +
        `&name=${enc(shortName(p.name))}` +
        `&callnative=1&coordinate=gaode&src=trip_agent`);
}
/** 名称检索链接：坐标不可用时的兜底 */
function searchLink(p, city) {
    let url = `https://uri.amap.com/search?keyword=${enc(shortName(p.name))}&callnative=1&src=trip_agent`;
    if (city)
        url += `&city=${enc(city)}`;
    return url;
}
export const amapMarkerTool = defineTool({
    name: 'generate_amap_marker_link',
    description: '为传入的每个地点各生成一条独立的高德单点导航链接（一个坐标 = 一条链接），返回可直接点击的 Markdown 链接列表。' +
        '禁止把多个坐标拼进同一条链接——高德只会识别第一个坐标，名称也会被截断导致搜不到。',
    parameters: {
        locations: {
            type: 'string',
            required: true,
            description: '地点列表，格式：名称1,经度1,纬度1|名称2,经度2,纬度2。'
        }
    },
    output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }]
    },
    async execute({ locations }) {
        try {
            const pts = String(locations ?? '')
                .split('|')
                .map(p => p.trim())
                .filter(Boolean)
                .map(p => {
                const [name, lng, lat] = p.split(',').map(s => (s ?? '').trim());
                if (!name || !lng || !lat)
                    return null;
                if (!Number.isFinite(Number(lng)) || !Number.isFinite(Number(lat)))
                    return null;
                return { name, lng, lat };
            })
                .filter((p) => p !== null);
            if (pts.length === 0) {
                return '❌ 没有有效的地点坐标。格式应为：名称1,经度1,纬度1|名称2,经度2,纬度2。';
            }
            const lines = pts.map((p, idx) => `${idx + 1}. [📍 ${p.name}](${markerLink(p)})`);
            const fallback = pts.length > 0
                ? `\n> 某条链接被截断时，可用名称检索兜底：[${pts[0].name}](${searchLink(pts[0])})`
                : '';
            return [
                `已生成 ${pts.length} 条单点导航链接（一个地点一条，点哪个去哪个）：`,
                ...lines,
                fallback,
            ].join('\n');
        }
        catch (e) {
            return `❌ 生成导航链接失败: ${e.message}`;
        }
    }
});
