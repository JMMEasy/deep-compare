# Chrome Web Store 上架清单

## 法律风险总评

| 风险 | 等级 | 状态 |
|------|:--:|------|
| 网页内容提取 | 低 | 用户主动触发 + 个人使用 = 同 Evernote/Pocket/Readwise |
| AI 生成内容准确性 | 低 | 隐私政策中已加入 AI 免责声明 |
| `<all_urls>` 权限 | 中 | 需在 CWS 提交时写权限说明（见下方） |
| 用户数据隐私 | 无 | 全本地存储，无服务器 |
| 商标 | 无 | 无冲突 |
| Google 搜索链接 | 无 | 仅导航，不抓取 |
| 远程代码 | 无 | 零依赖，无 eval |

**结论: 可以上架。**

---

## CWS 权限说明 (提交时必须填写)

在 CWS 提交表单的 "Permission justification" 中填入：

> **Host permissions (<all_urls>):** Required to extract page content from user-selected tabs for comparison. The extension only reads content when the user explicitly clicks "Compare" — it never reads pages automatically. Content is processed locally and sent directly to the user's own DeepSeek API key. No data is collected or uploaded by the developer.
>
> **Tabs:** Required to list open tabs so the user can select which pages to compare. Also used to detect new tabs for the iterative research feature.
>
> **Scripting:** Required to inject the content extraction script into user-selected tabs. Only triggered by user action (clicking "Compare" or "Update Report").
>
> **Storage:** Required to save the user's API key, comparison reports, and settings locally on their device.
>
> **Side Panel:** Required to display comparison reports in the browser side panel.

---

## CWS 数据披露 (提交时必须填写)

在 "Data disclosure" 部分：

| 问题 | 回答 |
|------|------|
| 收集个人信息？ | ❌ No |
| 收集网页内容？ | ⚠️ Yes — only user-selected tabs, processed locally, sent to user's own API key |
| 数据传输到外部？ | ⚠️ Yes — page content sent to DeepSeek API using user's own key |
| 使用加密？ | ✅ Yes — HTTPS |
| 用户可删除数据？ | ✅ Yes — all data in chrome.storage.local, cleared via browser settings |

---

## 隐私政策 URL

将 `privacy.html` 托管到一个公开 URL。最简单的方法：

1. 上传到 GitHub 仓库 → Settings → Pages → 启用
2. 公开 URL 类似: `https://<你的用户名>.github.io/deep-compare/privacy.html`

---

## 商店基本信息

**名称:** Deep Compare - AI 深度对比研究助手

**短描述 (132 字以内):**
> 选中多个网页标签页，AI 一键生成深度对比报告。自动标注信息缺口、发现来源矛盾、支持追问深挖。购物、选课、竞品调研——任何需要对比的场景，30 秒出报告。

**分类:** 生产力工具 (Productivity)

**语言:** 中文 (简体) + English

---

## 详细描述 (英文版)

```
Deep Compare turns your open tabs into a structured comparison report in seconds.

 How it works:
1. Open a few pages you want to compare (products, services, articles, jobs...)
2. Click the extension icon and select the tabs
3. AI generates a comprehensive comparison report in the side panel

 Key Features:

 CROSS-PAGE COMPARISON
Compare multiple web pages side by side. AI extracts key information from each source and builds a structured comparison table across 5-8 dimensions.

 GAP ANALYSIS
Every report comes with an information completeness check. Red = missing data. Yellow = contradictory claims. Green = well-covered. The extension tells you exactly what information is missing and suggests what to search for.

 SOURCE TRACKING
Every claim is linked to its source. When different sources disagree, the report highlights the contradiction and explains possible reasons (source bias, time difference, factual error).

 ITERATIVE RESEARCH
Found a gap? Click "Search for me" to open Google with a suggested query. Open a new page — the extension detects it and offers to update the report with the new source. Your research gets better with every page you open.

 FOLLOW-UP Q&A
Have questions after reading the report? Ask follow-up questions directly in the side panel. AI answers with full context from the report, and suggests additional questions to explore.

 PRIVACY FIRST
All data (reports, API keys, browsing history) stays on your device. We don't collect or upload anything. You bring your own DeepSeek API key — the extension is just a bridge between your browser and the AI.

 Perfect for:
 Shopping decisions (phones, laptops, insurance, courses)
 Competitive research (SaaS tools, services, pricing)
 Travel planning (hotels, destinations, tours)
 Job hunting (comparing offers, companies)
 Academic research (literature comparison, methodology analysis)

 Requirements:
 A DeepSeek API key (get one at platform.deepseek.com)
```

---

## 详细描述 (中文版)

```
Deep Compare 把你打开的网页标签页变成一份结构化的对比报告。

 使用方式：
1. 打开几个想对比的页面（商品、服务、文章、职位...）
2. 点击插件图标，勾选标签页
3. AI 在侧边栏自动生成深度对比报告

 核心功能：

 跨页面深度对比
同时分析多个网页内容，AI 提取关键信息并生成 5-8 个维度的结构化对比表。

 信息完整性检查
每份报告附带缺口分析：红色 = 数据缺失，黄色 = 来源矛盾，绿色 = 信息充分。系统明确告诉你缺失了什么，并建议搜索什么关键词。

 来源追溯
每个结论都标注来源链接。不同来源说法矛盾时，报告会标注并分析可能原因。

 迭代式研究
发现信息缺口？点「帮我搜」打开 Google。打开新页面后插件自动检测，提示你是否要更新报告。每多打开一个页面，研究就更完整一步。

 多轮追问
看完报告有疑问？在侧边栏直接追问，AI 携带完整报告上下文回答，还会建议你接下来可以问什么。

 隐私优先
所有数据（报告、API Key、浏览历史）仅存储在本地设备。不上传、不收集任何数据。你自备 DeepSeek API Key——插件只是浏览器和 AI 之间的桥梁。

 适用场景：
 购物决策（手机、电脑、保险、课程）
 竞品调研（SaaS 工具、服务、定价）
 旅行规划（酒店、目的地、行程）
 求职对比（offer 比较、公司研究）
 学术研究（文献对比、方法论分析）

 需要：
 DeepSeek API Key（在 platform.deepseek.com 免费注册获取）
```

---

## 截图要求

需要准备 5 张以上截图 (1280x800 或 640x400)：

| # | 内容 | 说明 |
|------|------|------|
| 1 | Popup 界面 | 展示选中标签页的操作界面 |
| 2 | 对比报告 | 完整的对比报告 + 信息缺口面板 |
| 3 | 缺口面板特写 | 红黄绿标记 + 进度条 + 帮我搜按钮 |
| 4 | 追问功能 | 展示追问对话区 + 建议追问 |
| 5 | 更新报告 | 展示新来源提示 + 报告更新后的 NEW 标记 |

## 推广图

| 尺寸 | 用途 |
|------|------|
| 440 x 280 | 小推广图 |
| 920 x 680 | 大推广图 |
| 1400 x 560 | Marquee 横幅 |

---

## 上架步骤

1. 将 `privacy.html` 托管到 GitHub Pages（获取公开 URL）
2. 截取 5 张截图
3. 制作推广图
4. 打开 https://chrome.google.com/webstore/devconsole
5. 注册开发者账号（一次性费用 $5 USD）
6. 上传 `deep-compare` 文件夹（打包为 .zip）
7. 填写商店信息 + 隐私政策 URL + 上传截图
8. 提交审核
