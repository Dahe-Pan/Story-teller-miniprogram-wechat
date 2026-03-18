// cloudfunctions/generate_story/index.js
// 云函数：调用 DeepSeek API 生成故事文本

const cloud = require('wx-server-sdk');
const https = require('https');

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

// ─── 配置（在云开发「云函数环境变量」中设置，不要硬编码密钥）─────
const CONFIG = {
  // DeepSeek API (兼容 OpenAI 标准)
  API_URL: process.env.LLM_API_URL || 'https://api.deepseek.com/v1/chat/completions',
  API_KEY: process.env.LLM_API_KEY || 'YOUR_DEEPSEEK_API_KEY',
  MODEL:   process.env.LLM_MODEL   || 'deepseek-chat',
  // 故事参数
  STORY_MAX_TOKENS: 1000,
  STORY_TEMPERATURE: 0.85
};

// ─── 构建 Prompt ─────────────────────────────────────────────
function buildPrompt({ childName, animal, behavior, style }) {
  const styleGuides = {
    '温馨童话': '故事温馨治愈，语言柔和甜美，充满爱与温暖',
    '奇幻冒险': '故事充满奇特冒险，场景天马行空，扣人心弦',
    '轻松幽默': '故事轻松幽默，多用有趣比喻，让孩子开心地学到道理'
  };
  const styleGuide = styleGuides[style] || styleGuides['温馨童话'];

  return `你是一位专业的儿童睡前故事作家。请为一个叫"${childName}"的中国小朋友创作一个睡前故事。

**故事要求：**
- 主角是一只可爱的${animal}，名字叫"小${childName}"
- 故事主题/要传达的道理：${behavior}
- 故事风格：${styleGuide}
- 字数：400-500字
- 语言：简洁温柔的中文，适合3-8岁孩子睡前听
- 结构：开头（介绍角色）→ 中间（遇到问题/挑战）→ 结尾（学到道理，安然入睡）
- 在故事末尾用一句话总结道理，并以"晚安，${childName}～"结尾

**只输出故事正文，不要有任何多余的标题、序号或解释。**`;
}

// ─── HTTP 请求辅助（Node.js 原生 https）────────────────────
function httpPost(url, headers, body) {
  return new Promise((resolve, reject) => {
    const urlObj = new URL(url);
    const options = {
      hostname: urlObj.hostname,
      path:     urlObj.pathname + urlObj.search,
      method:   'POST',
      headers
    };
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => (data += chunk));
      res.on('end',  () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { reject(new Error('响应解析失败: ' + data.slice(0, 200))); }
      });
    });
    req.on('error', reject);
    req.write(JSON.stringify(body));
    req.end();
  });
}

// ─── 主函数 ──────────────────────────────────────────────────
exports.main = async (event, context) => {
  const { childName, animal, behavior, style } = event;

  // 参数校验
  if (!childName || !animal || !behavior) {
    return { code: 1, message: '参数不完整：childName, animal, behavior 均为必填' };
  }

  // 输入净化：防止 Prompt 注入攻击，清除特殊控制字符
  const sanitize = (s, maxLen) =>
    String(s || '').replace(/[`"\\<>{}|[\]]/g, '').trim().slice(0, maxLen);
  const safeChildName = sanitize(childName, 10);
  const safeAnimal    = sanitize(animal, 15);
  const safeBehavior  = sanitize(behavior, 100);
  const safeStyle     = sanitize(style, 20);

  const prompt = buildPrompt({
    childName: safeChildName,
    animal:    safeAnimal,
    behavior:  safeBehavior,
    style:     safeStyle
  });

  try {
    const reqBody = {
      model:       CONFIG.MODEL,
      max_tokens:  CONFIG.STORY_MAX_TOKENS,
      temperature: CONFIG.STORY_TEMPERATURE,
      messages: [
        { role: 'system', content: '你是一位温柔专业的儿童故事创作者，专为中国3-8岁儿童创作普通话睡前故事。所有内容必须使用规范简体中文（普通话），不得使用其他语言或方言。故事内容必须健康积极、温柔治愈，绝对不包含暴力、恐怖、惊悚、色情或任何不适合儿童的内容。若用户输入含有不适宜儿童的主题，请自动替换为正向积极的主题并继续创作，切勿拒绝输出。' },
        { role: 'user',   content: prompt }
      ]
    };

    const result = await httpPost(
      CONFIG.API_URL,
      {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${CONFIG.API_KEY}`
      },
      reqBody
    );

    if (!result.choices || !result.choices[0]) {
      console.error('[generate_story] API 返回异常:', JSON.stringify(result));
      return { code: 1, message: 'AI 服务暂时不可用，请稍后重试' };
    }

    const story = result.choices[0].message.content.trim();

    // 记录 token 用量（用于成本监控）
    console.log('[generate_story] token usage:', JSON.stringify(result.usage));

    return {
      code: 0,
      story,
      usage: result.usage
    };

  } catch (err) {
    console.error('[generate_story] 调用失败:', err);
    return { code: 1, message: `故事生成失败: ${err.message}` };
  }
};
