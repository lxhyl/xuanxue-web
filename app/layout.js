import './globals.css';

export const metadata = {
  title: '玄学测试分析台',
  description: '宣纸水墨古风 · 实时玄学分析'
};

export default function RootLayout({ children }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
