import { NextResponse } from 'next/server';

const MODEL = process.env.OPENROUTER_MODEL || 'openrouter/auto';
const REQUEST_TIMEOUT_MS = (() => {
  const raw = Number(process.env.OPENROUTER_TIMEOUT_MS);
  if (Number.isFinite(raw) && raw >= 10000) {
    return raw;
  }
  return 120000;
})();
const REQUEST_RETRY_TIMES = (() => {
  const raw = Number(process.env.OPENROUTER_RETRY_TIMES);
  if (Number.isFinite(raw) && raw >= 0) {
    return Math.min(3, Math.floor(raw));
  }
  return 1;
})();

class ApiError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function parseErrorText(text, fallback = '上游服务错误') {
  if (!text) {
    return fallback;
  }

  try {
    const parsed = JSON.parse(text);
    return parsed?.error?.message || parsed?.message || fallback;
  } catch {
    return text.slice(0, 180);
  }
}

function mapUpstreamStatus(status) {
  if (status === 401 || status === 403) {
    return 502;
  }
  if (status >= 500) {
    return 502;
  }
  return status;
}

function createTimeoutSignal(ms) {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function callOpenRouter(payload, { apiKey, referer, title }) {
  if (!apiKey) {
    throw new ApiError('服务端未配置 OpenRouter 密钥，请先在 .env.local 中设置 OPENROUTER_API_KEY', 503);
  }

  async function requestWithModel(model) {
    for (let attempt = 0; attempt <= REQUEST_RETRY_TIMES; attempt += 1) {
      try {
        const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': referer,
            'X-Title': title
          },
          body: JSON.stringify({ ...payload, model }),
          signal: createTimeoutSignal(REQUEST_TIMEOUT_MS)
        });

        const text = await response.text();
        return { response, text };
      } catch (err) {
        const message = String(err?.message || '');
        const isTimeout = err?.name === 'AbortError' || message.toLowerCase().includes('timeout');
        const canRetry = attempt < REQUEST_RETRY_TIMES;
        if (canRetry && (isTimeout || err?.name === 'TypeError')) {
          await sleep(400 * (attempt + 1));
          continue;
        }
        if (isTimeout) {
          throw new ApiError(`连接命理服务超时（${Math.round(REQUEST_TIMEOUT_MS / 1000)}秒），请稍后重试`, 504);
        }
        throw new ApiError(`连接命理服务失败：${message || '网络异常'}`, 502);
      }
    }
  }

  let { response, text } = await requestWithModel(payload.model);
  if (!response.ok && response.status === 404 && payload.model !== 'openrouter/auto') {
    ({ response, text } = await requestWithModel('openrouter/auto'));
  }
  if (!response.ok) {
    const reason = parseErrorText(text);
    const status = mapUpstreamStatus(response.status);
    throw new ApiError(`OpenRouter 调用失败（状态码 ${response.status}）：${reason}`, status);
  }

  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new ApiError('OpenRouter 返回了无法解析的数据，请稍后重试', 502);
  }

  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new ApiError('OpenRouter 未返回有效内容，请稍后重试', 502);
  }

  return content;
}

export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      throw new ApiError('请求体格式错误，请使用 JSON', 400);
    }
    const { profile, selection, userInput, history } = body || {};

    if (!profile || !selection || !userInput) {
      return NextResponse.json({ error: '缺少必要参数' }, { status: 400 });
    }

    const localTimeDate = new Date().toLocaleString('zh-CN', { hour12: false });

    const systemPrompt = [
      '你是中文玄学分析顾问，需要结合用户信息进行结构化分析。但语言格式需要人性化，不要ai感太重，分段等等也要更加日常化。在对话途中不要出现任何自称。',
      '可参考六爻、梅花易数、紫微斗数思路。',
      '输出要包含：用户现状玄学分析，需要结合用户提供的生日信息以及出生地和当前所在地点等信息、用户的命盘分析、短期和长期情况预测、具体避讳与建议。',
      '用户选择短期测试时，提供短期运势；选择长期测算时，提供大运流年分析。',
      '语言风格偏命理师口吻，细节要多，避免机械模板感，减少ai感，语气人性化一些，不要出现乱七八糟的标点符号，每部分分析中间不要有分隔符，分析不要跟论文一样用数字分大类，态度各方面温和一点。'
    ].join('\n');

    const contextPrompt = [
      `用户出生日期：${profile.birth || '未提供'}`,
      `用户性别：${profile.gender || '未提供'}`,
      `用户出生地：${profile.birthLocation || '未提供'}`,
      `用户当前所在地：${profile.currentLocation || '未提供'}`,
      `用户填写的当日日期：${profile.today || '未提供'}`,
      `用户填写的时间：${profile.time || '未提供'}`,
      `系统本地时间（local time date）：${localTimeDate}`,
      `用户选择方向：${selection.main || '未选择'}`,
      `细分类：${selection.sub || '未选择'}`,
      `时间维度：${selection.horizon || '未选择'}`,
      `用户最新问题：${userInput}`
    ].join('\n');

    const messages = [
      { role: 'system', content: systemPrompt },
      ...(Array.isArray(history) ? history.slice(-12) : []),
      { role: 'user', content: contextPrompt }
    ];

    const apiKey = process.env.OPENROUTER_API_KEY;
    const referer = request.headers.get('origin') || request.nextUrl?.origin || 'http://localhost:3000';
    const title = 'xuanxue-web-next';

    const reply = await callOpenRouter({
      model: MODEL,
      temperature: 0.75,
      messages
    }, {
      apiKey,
      referer,
      title
    });

    return NextResponse.json({ reply });
  } catch (err) {
    if (err instanceof ApiError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error('POST /api/analyze unexpected error:', err);
    const fallback = err?.message ? `服务器内部错误：${err.message}` : '服务器内部错误，请稍后重试';
    return NextResponse.json({ error: fallback }, { status: 500 });
  }
}
