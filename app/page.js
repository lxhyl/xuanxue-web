'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

const mainOptions = {
  学业: ['考试运势', '学业运势', '学业选择'],
  事业: ['行业方向', '事业运势', '创业决策'],
  感情: ['单身缘分', '婚恋缘分', '亲缘密友'],
  健康: ['现况分析', '预防注意'],
  全面分析: ['年度总运势', '五年总运势', '十年总运势']
};

const countryProvinceMap = {
  中国: ['北京', '天津', '上海', '重庆', '河北', '山西', '辽宁', '吉林', '黑龙江', '江苏', '浙江', '安徽', '福建', '江西', '山东', '河南', '湖北', '湖南', '广东', '海南', '四川', '贵州', '云南', '陕西', '甘肃', '青海', '台湾', '香港', '澳门', '内蒙古', '广西', '西藏', '宁夏', '新疆'],
  美国: ['加利福尼亚州', '纽约州', '德克萨斯州', '华盛顿州', '佛罗里达州'],
  日本: ['东京都', '大阪府', '北海道', '神奈川县', '爱知县'],
  加拿大: ['安大略省', '不列颠哥伦比亚省', '魁北克省', '阿尔伯塔省']
};

const stages = [
  { text: '生辰分析中', duration: 1100 },
  { text: '星盘分析中', duration: 1300 },
  { text: '起卦中', duration: 1000 },
  { text: '测算中', duration: 1500 }
];

const autoBasePrompt = '请基于我已填写的资料与当前解运类别，先生成一份基础命理分析。请包含：现状判断、近期趋势、主要风险提醒、可执行建议。';

function pad2(num) {
  return String(num).padStart(2, '0');
}

function getDaysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function escapeHtml(text) {
  return String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderInlineMarkdown(text) {
  return text
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function renderMarkdownToHtml(markdown) {
  const safe = escapeHtml(markdown || '');
  const lines = safe.replace(/\r\n/g, '\n').split('\n');
  let html = '';
  let inCodeBlock = false;
  let inList = false;

  for (const rawLine of lines) {
    const line = rawLine;
    const trimmed = line.trim();

    if (trimmed.startsWith('```')) {
      if (!inCodeBlock) {
        if (inList) {
          html += '</ul>';
          inList = false;
        }
        html += '<pre><code>';
        inCodeBlock = true;
      } else {
        html += '</code></pre>';
        inCodeBlock = false;
      }
      continue;
    }

    if (inCodeBlock) {
      html += `${line}\n`;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      const level = headingMatch[1].length;
      html += `<h${level}>${renderInlineMarkdown(headingMatch[2])}</h${level}>`;
      continue;
    }

    const listMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (listMatch) {
      if (!inList) {
        html += '<ul>';
        inList = true;
      }
      html += `<li>${renderInlineMarkdown(listMatch[1])}</li>`;
      continue;
    }

    if (inList) {
      html += '</ul>';
      inList = false;
    }

    if (!trimmed) {
      html += '<br />';
      continue;
    }

    html += `<p>${renderInlineMarkdown(trimmed)}</p>`;
  }

  if (inList) {
    html += '</ul>';
  }
  if (inCodeBlock) {
    html += '</code></pre>';
  }

  return html;
}

function markdownToPlainText(markdown) {
  return String(markdown || '')
    .replace(/\r\n/g, '\n')
    .replace(/```[\s\S]*?```/g, block => block.replace(/```/g, '').trim())
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^[-*]\s+/gm, '• ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function wrapCanvasText(ctx, text, maxWidth) {
  const lines = [];
  const paragraphs = String(text || '').split('\n');

  for (const paragraph of paragraphs) {
    if (!paragraph) {
      lines.push('');
      continue;
    }

    let currentLine = '';
    for (const ch of paragraph) {
      const next = currentLine + ch;
      if (ctx.measureText(next).width > maxWidth && currentLine) {
        lines.push(currentLine);
        currentLine = ch;
      } else {
        currentLine = next;
      }
    }
    if (currentLine) {
      lines.push(currentLine);
    }
  }

  return lines;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export default function HomePage() {
  const [messages, setMessages] = useState([]);
  const [history, setHistory] = useState([]);

  const [profileReady, setProfileReady] = useState(false);
  const [selection, setSelection] = useState({ main: '', sub: '', horizon: '' });

  const now = useMemo(() => new Date(), []);
  const currentYear = now.getFullYear();

  const years = useMemo(() => Array.from({ length: 101 }, (_, i) => String(currentYear - i)), [currentYear]);
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => pad2(i + 1)), []);
  const hours = useMemo(() => Array.from({ length: 24 }, (_, i) => pad2(i)), []);
  const minutes = useMemo(() => Array.from({ length: 60 }, (_, i) => pad2(i)), []);
  const countries = useMemo(() => Object.keys(countryProvinceMap), []);

  const [birthYear, setBirthYear] = useState(String(currentYear - 25));
  const [birthMonth, setBirthMonth] = useState('01');
  const [birthDay, setBirthDay] = useState('01');

  const [todayYear, setTodayYear] = useState(String(currentYear));
  const [todayMonth, setTodayMonth] = useState(pad2(now.getMonth() + 1));
  const [todayDay, setTodayDay] = useState(pad2(now.getDate()));

  const [nowHour, setNowHour] = useState(pad2(now.getHours()));
  const [nowMinute, setNowMinute] = useState(pad2(now.getMinutes()));

  const [gender, setGender] = useState('男');
  const [birthCountry, setBirthCountry] = useState('中国');
  const [birthProvince, setBirthProvince] = useState('北京');
  const [currentCountry, setCurrentCountry] = useState('中国');
  const [currentProvince, setCurrentProvince] = useState('北京');

  const [userInput, setUserInput] = useState('');
  const [buttonText, setButtonText] = useState('发送并生成分析');
  const [submitting, setSubmitting] = useState(false);
  const [initialAnalyzing, setInitialAnalyzing] = useState(false);
  const [initialAnalyzeDots, setInitialAnalyzeDots] = useState('');
  const [sharing, setSharing] = useState(false);
  const [savingImage, setSavingImage] = useState(false);

  const chatRef = useRef(null);
  const dotsTimerRef = useRef(null);
  const autoAnalysisKeyRef = useRef('');

  const birthDays = useMemo(() => {
    const dayCount = getDaysInMonth(Number(birthYear), Number(birthMonth));
    return Array.from({ length: dayCount }, (_, i) => pad2(i + 1));
  }, [birthYear, birthMonth]);

  const todayDays = useMemo(() => {
    const dayCount = getDaysInMonth(Number(todayYear), Number(todayMonth));
    return Array.from({ length: dayCount }, (_, i) => pad2(i + 1));
  }, [todayYear, todayMonth]);

  const birthProvinces = useMemo(() => countryProvinceMap[birthCountry] || [], [birthCountry]);
  const currentProvinces = useMemo(() => countryProvinceMap[currentCountry] || [], [currentCountry]);

  useEffect(() => {
    if (!birthDays.includes(birthDay)) {
      setBirthDay(birthDays[0]);
    }
  }, [birthDays, birthDay]);

  useEffect(() => {
    if (!todayDays.includes(todayDay)) {
      setTodayDay(todayDays[0]);
    }
  }, [todayDays, todayDay]);

  useEffect(() => {
    if (!birthProvinces.includes(birthProvince)) {
      setBirthProvince(birthProvinces[0] || '');
    }
  }, [birthProvinces, birthProvince]);

  useEffect(() => {
    if (!currentProvinces.includes(currentProvince)) {
      setCurrentProvince(currentProvinces[0] || '');
    }
  }, [currentProvinces, currentProvince]);

  useEffect(() => {
    if (chatRef.current) {
      chatRef.current.scrollTop = chatRef.current.scrollHeight;
    }
  }, [messages]);

  useEffect(() => {
    if (!initialAnalyzing) {
      setInitialAnalyzeDots('');
      return;
    }
    let dots = 0;
    const timer = setInterval(() => {
      dots = (dots + 1) % 4;
      setInitialAnalyzeDots('.'.repeat(dots));
    }, 320);
    return () => clearInterval(timer);
  }, [initialAnalyzing]);

  function clearDotsTimer() {
    if (dotsTimerRef.current) {
      clearInterval(dotsTimerRef.current);
      dotsTimerRef.current = null;
    }
  }

  function startStageAnimation(text) {
    clearDotsTimer();
    let dots = 0;
    setButtonText(text);
    dotsTimerRef.current = setInterval(() => {
      dots = (dots + 1) % 4;
      setButtonText(`${text}${'.'.repeat(dots)}`);
    }, 320);
  }

  async function runStage({ text, duration }) {
    startStageAnimation(text);
    await sleep(duration);
    clearDotsTimer();
  }

  function addMessage(role, content) {
    setMessages(prev => [...prev, { role, content }]);
  }

  function handleSaveProfile() {
    if (!birthYear || !birthMonth || !birthDay || !todayYear || !todayMonth || !todayDay || !nowHour || !nowMinute || !gender || !birthCountry || !birthProvince || !currentCountry || !currentProvince) {
      alert('请先完整选择出生日期、当天日期、当前时间与地点信息。');
      return;
    }

    setProfileReady(true);
  }

  function selectMain(main) {
    if (main === '全面分析') {
      setSelection({ main, sub: '', horizon: '综合' });
      return;
    }
    setSelection({ main, sub: '', horizon: '' });
  }

  function selectSub(sub) {
    setSelection(prev => ({
      ...prev,
      sub,
      horizon: prev.main === '全面分析' ? '综合' : ''
    }));
  }

  function selectHorizon(horizon) {
    setSelection(prev => ({ ...prev, horizon }));
  }

  function buildProfilePayload() {
    return {
      birth: `${birthYear}-${birthMonth}-${birthDay}`,
      today: `${todayYear}-${todayMonth}-${todayDay}`,
      time: `${nowHour}:${nowMinute}`,
      gender,
      birthLocation: `${birthCountry}-${birthProvince}`,
      currentLocation: `${currentCountry}-${currentProvince}`
    };
  }

  async function requestAnalysis({ profilePayload, inputText, historyPayload = [] }) {
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          profile: profilePayload,
          selection,
          userInput: inputText,
          history: historyPayload
        })
      });
      const raw = await res.text();
      let data = {};
      if (raw) {
        try {
          data = JSON.parse(raw);
        } catch {
          data = {};
        }
      }

      if (!res.ok) {
        return { ok: false, error: data?.error || `请求失败（状态码 ${res.status}）` };
      }
      return { ok: true, reply: data?.reply || '未获取到有效回复。' };
    } catch (err) {
      return { ok: false, error: String(err?.message || '请求失败') };
    }
  }

  async function submitMessage() {
    const text = userInput.trim();
    if (!text) {
      alert('请先输入你的问题或需求。');
      return;
    }
    if (initialAnalyzing) {
      alert('基础分析正在生成中，请稍候再追问。');
      return;
    }
    if (!profileReady || !selection.main || !selection.sub || (selection.main !== '全面分析' && !selection.horizon)) {
      alert('请先完成方向选择。');
      return;
    }

    const profile = buildProfilePayload();

    addMessage('user', text);
    setUserInput('');
    setSubmitting(true);

    const historyToSend = [...history.slice(-12), { role: 'user', content: text }];
    const fetchPromise = requestAnalysis({
      profilePayload: profile,
      inputText: text,
      historyPayload: historyToSend
    });

    try {
      await runStage(stages[0]);
      await runStage(stages[1]);
      await runStage(stages[2]);

      const finalStart = Date.now();
      startStageAnimation(stages[3].text);
      const [fetchResult] = await Promise.all([
        fetchPromise,
        sleep(stages[3].duration)
      ]);
      clearDotsTimer();
      if (!fetchResult.ok) {
        throw new Error(fetchResult.error || '请求失败');
      }
      const reply = fetchResult.reply;
      const elapsed = Date.now() - finalStart;
      if (elapsed < 300) {
        await sleep(300 - elapsed);
      }

      addMessage('ai', reply);
      setHistory(prev => [...prev, { role: 'user', content: text }, { role: 'assistant', content: reply }]);
    } catch (err) {
      const raw = String(err?.message || '');
      const safeMsg = raw.includes('Failed to fetch') ? '网络连接失败，请检查服务是否已启动。' : raw;
      addMessage('ai', `请求失败：${safeMsg || '服务暂时不可用，请稍后重试。'}`);
    } finally {
      clearDotsTimer();
      setSubmitting(false);
      setButtonText('发送并生成分析');
    }
  }

  const showSelectionPanel = profileReady;
  const needHorizonSelection = Boolean(selection.main) && selection.main !== '全面分析';
  const resolvedHorizon = selection.main === '全面分析' ? '综合' : selection.horizon;
  const showSubSection = Boolean(selection.main);
  const showHorizonSection = needHorizonSelection && Boolean(selection.sub);
  const showChat = Boolean(selection.sub) && (!needHorizonSelection || Boolean(selection.horizon));

  useEffect(() => {
    if (!showChat) {
      setInitialAnalyzing(false);
    }
  }, [showChat]);

  const autoAnalysisKey = useMemo(() => {
    if (!showChat || !profileReady) {
      return '';
    }
    return [
      birthYear, birthMonth, birthDay,
      todayYear, todayMonth, todayDay,
      nowHour, nowMinute, gender,
      birthCountry, birthProvince,
      currentCountry, currentProvince,
      selection.main, selection.sub, resolvedHorizon
    ].join('|');
  }, [
    showChat, profileReady,
    birthYear, birthMonth, birthDay,
    todayYear, todayMonth, todayDay,
    nowHour, nowMinute, gender,
    birthCountry, birthProvince,
    currentCountry, currentProvince,
    selection.main, selection.sub, resolvedHorizon
  ]);

  useEffect(() => {
    if (!autoAnalysisKey) {
      return;
    }
    if (autoAnalysisKeyRef.current === autoAnalysisKey) {
      return;
    }
    autoAnalysisKeyRef.current = autoAnalysisKey;

    let cancelled = false;
    (async () => {
      setInitialAnalyzing(true);
      setUserInput('');
      setMessages([]);
      setHistory([]);

      const result = await requestAnalysis({
        profilePayload: buildProfilePayload(),
        inputText: autoBasePrompt
      });

      if (cancelled) {
        return;
      }

      if (result.ok) {
        setMessages([{ role: 'ai', content: result.reply }]);
        setHistory([{ role: 'assistant', content: result.reply }]);
      } else {
        const raw = String(result.error || '');
        const safeMsg = raw.includes('Failed to fetch') ? '网络连接失败，请检查服务是否已启动。' : raw;
        setMessages([{ role: 'ai', content: `请求失败：${safeMsg || '服务暂时不可用，请稍后重试。'}` }]);
        setHistory([]);
      }
      setInitialAnalyzing(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [autoAnalysisKey]);

  const latestAiResult = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const current = messages[i];
      if (current.role === 'ai' && current.content && !current.content.startsWith('请求失败：')) {
        return current.content;
      }
    }
    return '';
  }, [messages]);
  const latestUserQuestion = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const current = messages[i];
      if (current.role === 'user' && current.content) {
        return current.content;
      }
    }
    return '';
  }, [messages]);

  async function createShareImageBlob() {
    if (!latestAiResult) {
      throw new Error('暂无可分享的测算结果。');
    }

    const canvas = document.createElement('canvas');
    const width = 1080;
    const height = 1520;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('当前环境不支持图片生成。');
    }

    const resultText = markdownToPlainText(latestAiResult);
    const questionText = markdownToPlainText(latestUserQuestion);
    const titleText = [selection.main, selection.sub, resolvedHorizon].filter(Boolean).join(' · ');
    const generatedAt = new Date().toLocaleString('zh-CN', { hour12: false });

    const bg = ctx.createLinearGradient(0, 0, 0, height);
    bg.addColorStop(0, '#f7f1e2');
    bg.addColorStop(1, '#eadcc2');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    ctx.globalAlpha = 0.08;
    ctx.strokeStyle = '#8e6f42';
    ctx.lineWidth = 1;
    for (let y = 0; y < height; y += 28) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = '#c9b68f';
    ctx.lineWidth = 3;
    ctx.strokeRect(30, 30, width - 60, height - 60);
    ctx.strokeStyle = '#d8c6a4';
    ctx.lineWidth = 1;
    ctx.strokeRect(44, 44, width - 88, height - 88);

    ctx.fillStyle = '#8b6b40';
    ctx.font = '600 28px "Noto Serif SC", "Songti SC", serif';
    ctx.fillText('玄学测算结果', 76, 112);

    if (titleText) {
      ctx.fillStyle = '#5a4833';
      ctx.font = '500 24px "Noto Sans SC", "PingFang SC", sans-serif';
      ctx.fillText(`方向：${titleText}`, 76, 156);
    }

    let yCursor = 212;
    const contentWidth = width - 152;

    if (questionText) {
      ctx.fillStyle = '#6b573f';
      ctx.font = '500 22px "Noto Sans SC", "PingFang SC", sans-serif';
      const questionLines = wrapCanvasText(ctx, `提问：${questionText}`, contentWidth).slice(0, 3);
      for (const line of questionLines) {
        ctx.fillText(line, 76, yCursor);
        yCursor += 34;
      }
      yCursor += 14;
    }

    ctx.strokeStyle = '#d4c3a0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(76, yCursor);
    ctx.lineTo(width - 76, yCursor);
    ctx.stroke();
    yCursor += 52;

    ctx.fillStyle = '#7d2b24';
    ctx.font = '700 26px "Noto Serif SC", "Songti SC", serif';
    ctx.fillText('测算内容', 76, yCursor);
    yCursor += 48;

    ctx.fillStyle = '#3f3124';
    ctx.font = '500 28px "Noto Serif SC", "Songti SC", serif';
    const rawLines = wrapCanvasText(ctx, resultText, contentWidth);
    const maxLines = 27;
    const contentLines = rawLines.slice(0, maxLines);
    if (rawLines.length > maxLines && contentLines.length) {
      const last = contentLines[contentLines.length - 1];
      contentLines[contentLines.length - 1] = `${last.slice(0, Math.max(0, last.length - 1))}…`;
    }

    for (const line of contentLines) {
      ctx.fillText(line || ' ', 76, yCursor);
      yCursor += 42;
    }

    const footerY = height - 92;
    ctx.fillStyle = '#85643e';
    ctx.font = '500 20px "Noto Sans SC", "PingFang SC", sans-serif';
    ctx.fillText(`生成时间：${generatedAt}`, 76, footerY);
    ctx.textAlign = 'right';
    ctx.fillText('xuanxue-web', width - 76, footerY);
    ctx.textAlign = 'left';

    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (!blob) {
          reject(new Error('图片生成失败，请稍后重试。'));
          return;
        }
        resolve(blob);
      }, 'image/png');
    });
  }

  async function handleShareResult() {
    if (!latestAiResult) {
      alert('暂无可分享的测算结果。');
      return;
    }

    setSharing(true);
    try {
      const blob = await createShareImageBlob();
      const filename = `玄学测算-${Date.now()}.png`;
      const file = new File([blob], filename, { type: 'image/png' });
      let shared = false;

      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        try {
          if (!navigator.canShare || navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: '玄学测算结果',
              text: '分享一份玄学测算结果',
              files: [file]
            });
            shared = true;
          }
        } catch (shareErr) {
          if (shareErr?.name === 'AbortError') {
            return;
          }
        }
      }

      if (!shared) {
        alert('当前设备不支持系统分享，请使用下方“保存结果图片到本地”按钮。');
      }
    } catch (err) {
      alert(`分享失败：${err?.message || '请稍后重试。'}`);
    } finally {
      setSharing(false);
    }
  }

  async function handleSaveResultImage() {
    if (!latestAiResult) {
      alert('暂无可保存的测算结果。');
      return;
    }

    setSavingImage(true);
    try {
      const blob = await createShareImageBlob();
      const filename = `玄学测算-${Date.now()}.png`;
      downloadBlob(blob, filename);
      alert('测算结果图片已保存到本地。');
    } catch (err) {
      alert(`保存失败：${err?.message || '请稍后重试。'}`);
    } finally {
      setSavingImage(false);
    }
  }

  return (
    <main className="relative isolate min-h-screen overflow-hidden px-3 py-4 sm:px-6 sm:py-8">
      <div className="pointer-events-none absolute left-1/2 top-0 h-64 w-[80vw] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(167,58,50,0.2),transparent_70%)]" />

      <div className="mx-auto flex w-full max-w-7xl flex-col gap-5 sm:gap-6">
        <section className="ink-card quiet-fade">
          <div className="pointer-events-none absolute -right-16 -top-14 h-52 w-52 rounded-full border border-[#b88a3d]/50 bg-[radial-gradient(circle,rgba(184,138,61,0.3),transparent_72%)]" />
          <div className="relative grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-center">
            <div>
              <p className="ink-eyebrow">玄理推演 · 水墨古意</p>
              <h1 className="ink-heading mt-3 text-4xl sm:text-5xl lg:text-6xl">玄学测算台</h1>
              <p className="ink-subtle mt-4 max-w-3xl text-sm leading-7 sm:text-base">
                以生辰与时空信息为引，结合多维推演逻辑，提供阶段判断、趋势建议与可追问解析。
              </p>
              <div className="mt-5 flex flex-wrap gap-2 text-xs sm:text-sm">
                {['宣纸质感', '多维命盘输入', '分层推演', '实时追问'].map(tag => (
                  <span key={tag} className="ink-pill">{tag}</span>
                ))}
              </div>
            </div>

            <div className="flex justify-center lg:justify-end">
              <TaijiBaguaEmblem />
            </div>
          </div>
        </section>

        <section className={`grid gap-5 ${showChat ? 'xl:grid-cols-[360px_minmax(0,1fr)] xl:items-start' : 'xl:max-w-[420px]'}`}>
          <aside className="flex flex-col gap-5 xl:sticky xl:top-6">
            <section className="ink-card quiet-fade">
              <div className="mb-4">
                <h2 className="ink-section-title">求卦者详情</h2>
                <p className="ink-subtle mt-1 text-sm">请完整填写您的信息，这些关系到您测算结果的准确性。</p>
              </div>

              <div className="grid gap-3">
                <Field label="出生日期">
                  <PickerRow>
                    <Select value={birthYear} onChange={setBirthYear} options={years} />
                    <span>年</span>
                    <Select value={birthMonth} onChange={setBirthMonth} options={months} />
                    <span>月</span>
                    <Select value={birthDay} onChange={setBirthDay} options={birthDays} />
                    <span>日</span>
                  </PickerRow>
                </Field>

                <Field label="当天日期">
                  <PickerRow>
                    <Select value={todayYear} onChange={setTodayYear} options={years} />
                    <span>年</span>
                    <Select value={todayMonth} onChange={setTodayMonth} options={months} />
                    <span>月</span>
                    <Select value={todayDay} onChange={setTodayDay} options={todayDays} />
                    <span>日</span>
                  </PickerRow>
                </Field>

                <Field label="当前时间">
                  <PickerRow>
                    <Select value={nowHour} onChange={setNowHour} options={hours} />
                    <span>时</span>
                    <Select value={nowMinute} onChange={setNowMinute} options={minutes} />
                    <span>分</span>
                  </PickerRow>
                </Field>
              </div>

              <div className="mt-3">
                <Field label="性别">
                  <div className="ink-radio-inline" role="radiogroup" aria-label="性别">
                    {['男', '女'].map(item => (
                      <label key={item} className="ink-radio-label">
                        <input
                          type="radio"
                          name="gender"
                          value={item}
                          checked={gender === item}
                          onChange={e => setGender(e.target.value)}
                          className="ink-radio-native"
                        />
                        <span>{item}</span>
                      </label>
                    ))}
                  </div>
                </Field>
              </div>

              <div className="mt-3 grid gap-3">
                <Field label="出生地">
                  <PickerRow>
                    <Select value={birthCountry} onChange={setBirthCountry} options={countries} />
                    <span>国家</span>
                    <Select value={birthProvince} onChange={setBirthProvince} options={birthProvinces} />
                    <span>省份</span>
                  </PickerRow>
                </Field>

                <Field label="当前所在地">
                  <PickerRow>
                    <Select value={currentCountry} onChange={setCurrentCountry} options={countries} />
                    <span>国家</span>
                    <Select value={currentProvince} onChange={setCurrentProvince} options={currentProvinces} />
                    <span>省份</span>
                  </PickerRow>
                </Field>
              </div>

              <button
                type="button"
                onClick={handleSaveProfile}
                className="ink-btn-primary mt-5 w-full"
              >
                确认进入测试
              </button>
            </section>

            <section className="ink-card quiet-fade">
              <h2 className="ink-section-title">解运类别</h2>
              <p className="ink-subtle mt-1 text-sm">请选择您本次测算的方向，我们将匹配最合适的命理工具进行测算与解析。</p>

              {!showSelectionPanel ? (
                <div className="mt-4 rounded-2xl border border-[#d5c3a3] bg-[#f7efe0] px-4 py-3 text-sm leading-7 text-[#6d5a45]">
                  完成并确认基础信息后，这里会自动开启主题选择。
                </div>
              ) : (
                <>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {Object.keys(mainOptions).map(item => (
                      <button
                        key={item}
                        type="button"
                        onClick={() => selectMain(item)}
                        className={`rounded-xl border px-4 py-2 text-sm font-semibold transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a73a32]/45 ${selection.main === item ? 'border-[#a73a32] bg-[#b84d45]/15 text-[#6f231e] shadow-[var(--shadow-soft)]' : 'border-[#ccb994] bg-[#fcf6e9] text-[#4a3b2b] hover:border-[#a97a39] hover:bg-[#f8efdf]'}`}
                      >
                        {item}
                      </button>
                    ))}
                  </div>

                  {showSubSection && (
                    <div className="mt-4 rounded-2xl border border-[#d3c19f] bg-[#f7efdf] p-3">
                      <h3 className="text-base font-semibold text-[#4a3b2b]">详情</h3>
                      <div className="mt-3 flex flex-wrap gap-2">
                        {mainOptions[selection.main].map(sub => (
                          <button
                            key={sub}
                            type="button"
                            onClick={() => selectSub(sub)}
                            className={`rounded-xl border px-4 py-2 text-sm font-semibold transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#a73a32]/45 ${selection.sub === sub ? 'border-[#8e2f28] bg-[#c9655f]/18 text-[#6d201b]' : 'border-[#ccb994] bg-[#fff8ec] text-[#4a3b2b] hover:border-[#a97a39] hover:bg-[#f8efdf]'}`}
                          >
                            {sub}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {showHorizonSection && (
                    <div className="mt-4 rounded-2xl border border-[#d3c19f] bg-[#f7efdf] p-3">
                      <h3 className="text-base font-semibold text-[#4a3b2b]">运势周期</h3>
                      <div className="mt-3 flex gap-2">
                        {['长期', '短期'].map(h => (
                          <button
                            key={h}
                            type="button"
                            onClick={() => selectHorizon(h)}
                            className={`rounded-xl border px-5 py-2 text-sm font-semibold transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2f6a63]/40 ${selection.horizon === h ? 'border-[#2f6a63] bg-[#2f6a63]/18 text-[#1f524c]' : 'border-[#ccb994] bg-[#fff8ec] text-[#4a3b2b] hover:border-[#2f6a63]/55 hover:bg-[#ebf4f2]'}`}
                          >
                            {h}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </section>
          </aside>

          {showChat && (
            <div className="flex flex-col gap-5">
              <section className="ink-card quiet-fade">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 className="ink-section-title">命理运势测算解析</h2>
                    <p className="ink-subtle mt-1 text-sm">在测算途中，您可以随时补充信息，进行更深度的运势推衍。</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {initialAnalyzing && (
                      <span className="rounded-full border border-[#d3bf9a] bg-[#f8f0df] px-3 py-1 text-xs font-medium text-[#7a6140]">
                        {`正在生成基础分析${initialAnalyzeDots}`}
                      </span>
                    )}
                    <span className="rounded-full border border-[#c8b590] bg-[#f5ead4] px-3 py-1 text-xs font-medium text-[#6d5a45]">
                      当前：{selection.main} · {selection.sub} · {resolvedHorizon}
                    </span>
                  </div>
                </div>

                <div ref={chatRef} className="chat-scroll mt-4 flex max-h-[560px] min-h-[340px] flex-col gap-2 overflow-y-auto rounded-2xl border border-[#cfbc97] bg-[#fbf4e7] p-3 sm:p-4">
                  {initialAnalyzing && messages.length === 0 && (
                    <div className="message-bubble msg-ai self-start max-w-[94%] px-4 py-3 text-sm leading-7 sm:max-w-[86%]">
                      {`正在根据您填写的信息生成基础分析，请稍候${initialAnalyzeDots}`}
                    </div>
                  )}
                  {messages.map((message, idx) => (
                    <div
                      key={`${message.role}-${idx}`}
                      className={`message-bubble max-w-[94%] px-4 py-3 text-sm leading-7 sm:max-w-[86%] ${message.role === 'user' ? 'msg-user self-end' : 'msg-ai self-start'}`}
                    >
                      {message.role === 'ai' ? (
                        <div className="markdown-body" dangerouslySetInnerHTML={{ __html: renderMarkdownToHtml(message.content) }} />
                      ) : (
                        <p className="m-0 whitespace-pre-wrap">{message.content}</p>
                      )}
                    </div>
                  ))}
                </div>

                <div className="mt-3 grid gap-2">
                  <textarea
                    value={userInput}
                    onChange={e => setUserInput(e.target.value)}
                    disabled={submitting || initialAnalyzing}
                    onKeyDown={async e => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        if (!submitting && !initialAnalyzing) {
                          await submitMessage();
                        }
                      }
                    }}
                    rows={3}
                    placeholder="简述你近期遇到的问题和测算需求..."
                    className="ink-textarea"
                  />
                  <button
                    type="button"
                    onClick={submitMessage}
                    disabled={submitting || initialAnalyzing}
                    className="ink-btn-primary w-full disabled:cursor-not-allowed disabled:opacity-70"
                  >
                    {initialAnalyzing ? `运势初步解析中${initialAnalyzeDots}` : buttonText}
                  </button>
                  <button
                    type="button"
                    onClick={handleShareResult}
                    disabled={sharing || !latestAiResult}
                    className="w-full rounded-xl border border-[#b19055] bg-[#f8edda] px-4 py-3 text-sm font-semibold text-[#5f4728] transition duration-200 hover:bg-[#f3e1c2] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b88a3d]/45"
                  >
                    {sharing ? '生成分享图中...' : '分享测算结果图片'}
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveResultImage}
                    disabled={savingImage || !latestAiResult}
                    className="w-full rounded-xl border border-[#ceb589] bg-[#fff6e7] px-4 py-3 text-sm font-semibold text-[#654a2b] transition duration-200 hover:bg-[#f7ead2] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b88a3d]/45"
                  >
                    {savingImage ? '保存图片中...' : '保存测算结果到本地'}
                  </button>
                </div>
              </section>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function TaijiBaguaEmblem() {
  const trigrams = [
    [1, 1, 1],
    [1, 1, 0],
    [1, 0, 1],
    [1, 0, 0],
    [0, 1, 1],
    [0, 1, 0],
    [0, 0, 1],
    [0, 0, 0]
  ];

  return (
    <div className="mx-auto w-[190px] sm:w-[210px] lg:w-[220px]">
      <svg viewBox="0 0 320 320" className="h-auto w-full drop-shadow-[0_14px_22px_rgba(95,70,34,0.22)]" role="img" aria-label="太极八卦图">
        <circle cx="160" cy="160" r="152" fill="#f6eddb" stroke="#c5ac7e" strokeWidth="4" />
        <circle cx="160" cy="160" r="138" fill="none" stroke="#d6c19b" strokeWidth="2" />
        <circle cx="160" cy="160" r="120" fill="#fdf7eb" stroke="#7e6040" strokeWidth="3" />

        {trigrams.map((pattern, idx) => (
          <g key={`trigram-${idx}`} transform={`translate(160 160) rotate(${idx * 45}) translate(0 -131)`}>
            {pattern.map((isSolid, lineIndex) => {
              const y = -18 + lineIndex * 14;
              if (isSolid) {
                return <rect key={`solid-${idx}-${lineIndex}`} x="-20" y={y} width="40" height="5" rx="2" fill="#7d603d" />;
              }
              return (
                <g key={`broken-${idx}-${lineIndex}`}>
                  <rect x="-20" y={y} width="15" height="5" rx="2" fill="#7d603d" />
                  <rect x="5" y={y} width="15" height="5" rx="2" fill="#7d603d" />
                </g>
              );
            })}
          </g>
        ))}

        <circle cx="160" cy="160" r="96" fill="#f9f3e6" stroke="#6a4f2f" strokeWidth="3" />
        <path
          d="M160 64 A96 96 0 0 1 160 256 A48 48 0 0 0 160 160 A48 48 0 0 1 160 64 Z"
          fill="#2f2419"
        />
        <circle cx="160" cy="112" r="14" fill="#f9f3e6" />
        <circle cx="160" cy="208" r="14" fill="#2f2419" />

        <circle cx="160" cy="160" r="152" fill="none" stroke="#e8d6b5" strokeWidth="1.5" strokeDasharray="2 9" />
      </svg>
    </div>
  );
}

function Field({ label, children, className = '' }) {
  return (
    <label className={`ink-field ${className}`}>
      <span className="ink-field-label">{label}</span>
      {children}
    </label>
  );
}

function PickerRow({ children }) {
  return <div className="flex flex-nowrap items-center gap-1 overflow-x-auto whitespace-nowrap text-sm text-[#6d5a45]">{children}</div>;
}

function Select({ value, onChange, options = [], full = false }) {
  const hasOptions = options.length > 0;

  return (
    <select
      value={hasOptions ? value : ''}
      onChange={e => onChange(e.target.value)}
      disabled={!hasOptions}
      className={`${full ? 'w-full' : 'w-auto min-w-[84px]'} ink-select`}
    >
      {hasOptions ? (
        options.map(item => (
          <option key={item} value={item}>
            {item}
          </option>
        ))
      ) : (
        <option value="">暂无选项</option>
      )}
    </select>
  );
}
