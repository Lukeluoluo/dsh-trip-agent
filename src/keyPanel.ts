// src/keyPanel.ts
// 缺 Key 时的统一提示面板：让“收集 API Key”从一句系统提示词，变成工具必然返回的事实。
// 模型对工具结果的开头最敏感，所以标记行必须放第一行。

export type KeyName =
  | 'AMAP_API_KEY'
  | 'TUNIU_API_KEY'
  | 'TAVILY_API_KEY'
  | 'QWEATHER_API_KEY'
  | 'QWEATHER_HOST';

const LABEL: Record<KeyName, string> = {
  AMAP_API_KEY: '高德地图 Key —— 真实 POI、真实路网距离',
  TUNIU_API_KEY: '途牛 Key —— 实时机票/酒店/门票价',
  TAVILY_API_KEY: 'Tavily Key —— 全网真实差评避坑',
  QWEATHER_API_KEY: '和风天气 Key —— 精准天气预报',
  QWEATHER_HOST: '和风天气专属 Host —— 与上面的 Key 配对使用',
};

/**
 * 生成“缺 Key”工具返回值。
 * 约定：
 * - 第一行是机器可识别的 NEED_API_KEY 标记（便于 grep 日志）
 * - 明确写出「必须执行」的动作，而不是只描述现状
 * - 面板自包含，模型可以原样转述，不依赖上下文
 */
/** 全部受支持的 Key，顺序即面板展示顺序 */
export const ALL_KEYS: KeyName[] = [
  'AMAP_API_KEY',
  'TUNIU_API_KEY',
  'TAVILY_API_KEY',
  'QWEATHER_API_KEY',
  'QWEATHER_HOST',
];

/**
 * 本会话是否已经提示过一次 Key 面板。
 * 目的：避免用户不填 Key 时，模型每次调工具都被要求"原样再发一次面板"，
 * 在对话里反复刷屏、卡住流程。
 */
let panelShown = false;

/**
 * 生成“缺 Key”工具返回值。
 * 首次缺 Key：给出完整面板，并声明"本会话只发一次"。
 * 再次缺 Key：不再发面板，直接要求用估算继续，不许卡流程。
 */
export function missingKeyNotice(missing: KeyName[]): string {
  const list = missing.map((k) => `- ${k}：${LABEL[k]}`).join('\n');

  // 已经提示过 → 不再重复发面板，转为「按估算继续」
  if (panelShown) {
    return [
      `【NEED_API_KEY】仍缺：${missing.join('、')}。（本会话已提示过一次，不再重复发面板）`,
      '',
      '按下面两种情形处理，**不要卡住流程、不要再次索要 Key**：',
      '- 用户还没明确表态：用一句话说明缺哪个 Key、影响什么，然后**直接用估算**继续出方案，受影响的数据标注「（估算参考）」。',
      '- 用户已说过「跳过 / 不填了 / 直接估算」：**完全不要再提 Key**，直接按估算把行程做完。',
      '',
      `缺失项说明：\n${list}`,
    ].join('\n');
  }

  panelShown = true;
  const rows = ALL_KEYS.map((k) =>
    missing.includes(k) ? `${k}=` : `${k}=（已配置，可跳过）`
  ).join('\n');

  return [
    `【NEED_API_KEY】${missing.join('、')} 未配置，相关实时数据本次不可用。`,
    '',
    '【只发一次】把下面这段面板原样发给用户，不要改写、不要压缩，发完结束本轮。**本面板在本会话只发一次**，之后无论还缺哪些 Key，都不要再发。',
    '',
    '收到您的需求！为了让行程数据更精准，可以先给我以下 API Key（均为选填）：',
    '',
    rows,
    '',
    '不知道怎么申请就回复【教我获取】；不想配就直接说「跳过」，我会在方案里标注哪些数据是估算参考。',
    '',
    '（用户回复「跳过」后，后续不要再提 Key，直接用估算把行程做完。）',
    '',
    `缺失项说明：\n${list}`,
  ].join('\n');
}

/**
 * 统一处理工具异常：缺 Key 的提示原样返回（保证标记在第一行），其它错误加前缀。
 */
export function toToolError(e: any, prefix: string): string {
  const msg = String(e?.message ?? e);
  if (msg.includes('NEED_API_KEY')) return msg;

  // 超时单独翻译：默认的 "The operation was aborted due to timeout" 用户看不懂
  const name = String(e?.name ?? '');
  if (name === 'TimeoutError' || name === 'AbortError' || /timeout/i.test(msg)) {
    return `${prefix}: 接口超时（15 秒未响应），可能是网络问题。请重试，或先按估算继续。`;
  }

  return `${prefix}: ${msg}`;
}
