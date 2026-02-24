# 玄学测试分析台（Next.js + Tailwind）

## 技术栈

- Next.js 14（App Router）
- Tailwind CSS
- OpenRouter（服务端代理调用）

## 启动

```bash
cd /Users/oliverzhang/ai/codex/xuanxue-web
npm install
export OPENROUTER_API_KEY='你的 OpenRouter Key'
# 可选：export OPENROUTER_MODEL='openrouter/auto'
npm run dev
```

打开：<http://localhost:3000>

## 功能流程

1. 输入出生日期、当天日期、当前时间、性别、出生地、当前所在地。
2. 选择五大分析主题，再选细分类和长期/短期。
3. 进入实时对话，支持回车发送（Shift+Enter 换行）。
4. 按阶段显示分析过程：生辰分析中 → 星盘分析中 → 起卦中 → 测算中。
5. AI 回复支持 Markdown 渲染，可持续追问。

## 后端接口

- `POST /api/analyze`
- 使用 Next Route Handlers（`app/api/analyze/route.js`）
- API Key 仅存在服务端环境变量，不会暴露到前端
