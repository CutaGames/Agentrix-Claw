/**
 * O-07 (12-06 inventory, E335): the name a new Agent gets when its owner types none on the first run: the account's
 * nickname and 「的助手」, the way owners name it on the web (「测试P1的助手」), or 「我的助手」 with no nickname. Never
 * built from the e-mail address: the Agent's name is shown to other people.
 */
export const AGENT_NAME_MAX_LEN = 24;

export function defaultAgentName(nickname: unknown): { zh: string; en: string } {
  const nick = typeof nickname === 'string' ? nickname.trim() : '';
  if (!nick) return { zh: '我的助手', en: 'My assistant' };
  const zhSuffix = '的助手';
  const enSuffix = "'s assistant";
  return {
    zh: `${[...nick].slice(0, AGENT_NAME_MAX_LEN - zhSuffix.length).join('')}${zhSuffix}`,
    en: `${[...nick].slice(0, AGENT_NAME_MAX_LEN - enSuffix.length).join('')}${enSuffix}`,
  };
}
