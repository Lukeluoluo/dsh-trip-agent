// src/tools/distance.ts
import { defineTool } from '@deepseek-ai/dsh-tools';
import { missingKeyNotice } from '../keyPanel.js';
// 辅助函数：计算两点直线距离（用于判断是否强制步行）
function getHaversineDistance(lng1, lat1, lng2, lat2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLng = (lng2 - lng1) * Math.PI / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
}
export const distanceTool = defineTool({
    name: 'get_real_distance_matrix',
    description: '计算多个地点两两之间的真实驾车/公交/步行距离和耗时。注意：短途（直线<1km）自动纠正为步行，避免驾车单行路绕远。',
    parameters: {
        mode: { type: 'string', required: true, description: '优先出行方式：driving(驾车), walking(步行), transit(公交)' },
        locations: { type: 'string', required: true, description: '名称1,经度1,纬度1|名称2,经度2,纬度2' }
    },
    output: {
        schema: { type: 'string' },
        render: (_args, value) => [{ type: 'text', text: value }]
    },
    async execute({ mode, locations }) {
        const pts = locations.split('|').map(p => {
            const [name, lng, lat] = p.split(',');
            return { name, lng: parseFloat(lng), lat: parseFloat(lat) };
        }).filter(p => !isNaN(p.lng) && !isNaN(p.lat));
        if (pts.length < 2)
            return '至少需要两个有效地点。';
        const matrix = [];
        const key = process.env.AMAP_API_KEY;
        if (!key)
            return missingKeyNotice(['AMAP_API_KEY']);
        // 👈 改为串行请求，并加入延迟，防止并发超限
        for (let i = 0; i < pts.length; i++) {
            for (let j = 0; j < pts.length; j++) {
                if (i === j)
                    continue;
                const p1 = pts[i], p2 = pts[j];
                // 1. 智能判断：如果直线距离小于 1km，强制用步行
                const straightDist = getHaversineDistance(p1.lng, p1.lat, p2.lng, p2.lat);
                let actualMode = mode;
                if (mode === 'driving' && straightDist < 1.0) {
                    actualMode = 'walking';
                }
                const url = new URL(`https://restapi.amap.com/v3/direction/${actualMode}`);
                url.searchParams.append('key', key);
                url.searchParams.append('origin', `${p1.lng},${p1.lat}`);
                url.searchParams.append('destination', `${p2.lng},${p2.lat}`);
                if (actualMode === 'transit')
                    url.searchParams.append('city', '全国');
                try {
                    const resp = await fetch(url.toString(), { signal: AbortSignal.timeout(15000) });
                    const data = await resp.json();
                    if (data.status === '1' && data.route?.paths?.length > 0) {
                        const path = data.route.paths[0];
                        const distKm = (parseInt(path.distance) / 1000).toFixed(1);
                        const durMin = (parseInt(path.duration) / 60).toFixed(0);
                        const modeLabel = actualMode === 'walking' ? '步行' : (actualMode === 'transit' ? '公交' : '驾车');
                        matrix.push(`[${p1.name}] -> [${p2.name}]：约 ${distKm} km，${modeLabel}耗时 ${durMin} 分钟`);
                    }
                    else {
                        matrix.push(`[${p1.name}] -> [${p2.name}]：无法计算（${data.info}）`);
                    }
                }
                catch (e) {
                    matrix.push(`[${p1.name}] -> [${p2.name}]：请求失败`);
                }
                // 👈 核心限流：每次请求后强制等待 350 毫秒（保障 3 QPS 以下）
                await new Promise(resolve => setTimeout(resolve, 350));
            }
        }
        return `📊 真实路线距离矩阵：\n${matrix.join('\n')}\n\n请根据真实耗时调整行程顺序。`;
    }
});
