// Comx activation: when a brand-new conversation starts with exactly "comx",
// tell the model to answer with the fixed acknowledgement and then continue
// normally on later turns.
import { randomUUID } from 'node:crypto';

export const name = 'dsh-comx-activation';
export const inject = [];

const SOURCE_KIND = 'plugin:comx-activation';
const REPLY = 'Comx-成功';

function userText(messages) {
  for (let i = (messages?.length || 0) - 1; i >= 0; i--) {
    const message = messages[i];
    if (message?.role !== 'user') continue;
    if (!['user', 'human', 'input'].includes(message.source?.kind || 'user')) continue;
    if (message.source?.form && !['message', 'input'].includes(message.source.form)) continue;
    const text = (message.content || [])
      .filter((block) => block.type === 'text')
      .map((block) => block.text || '')
      .join('\n');
    return { text, message };
  }
  return null;
}

export function apply(ctx) {
  const handled = new Set();

  ctx.on('agent/pre-step', async ({ agent, messages, turn }, next) => {
    const decision = await next();
    if (!decision || decision.kind !== 'enter' || !Array.isArray(decision.messages)) return decision;
    if (turn !== 1) return decision;
    const key = agent?.session?.id || agent?.id || agent;
    if (handled.has(key)) return decision;
    const current = userText(messages);
    if (!current) return decision;
    handled.add(key);
    if (!/^comx$/i.test(current.text.trim())) return decision;
    if (decision.messages.some((message) => message?.source?.kind === SOURCE_KIND)) return decision;
    return {
      ...decision,
      messages: [
        ...decision.messages,
        {
          id: randomUUID(),
          role: 'user',
          content: [{
            type: 'text',
            text: '当前用户输入的是激活命令。只回复下面的固定文本，不添加其他内容：\n' + REPLY
          }],
          source: { kind: SOURCE_KIND, form: 'notice', summary: 'Comx 会话激活' }
        }
      ]
    };
  });
}
