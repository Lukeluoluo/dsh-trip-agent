// 轻量级的记忆管理，DSH 本身有上下文，这里只做核心状态字典
export let globalState = { 核心锚点: {}, 强依赖项: {}, 弱依赖项: {} };

export function getStateText() {
  return JSON.stringify(globalState, null, 2);
}