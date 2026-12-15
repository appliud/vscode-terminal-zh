'use strict';
const vscode = require('vscode');
const core = require('./translate');
const naming = require('./naming');
const comment = require('./comment');
const fs = require('fs');

let 输出面板 = null;

/** 被 429 限流后的冷却时间点，冷却期间不再打接口，只提示 */
let 限流到 = 0;

/** 状态栏实时翻译：条目、当前译文、防抖定时器、竞态序号 */
let 状态栏项 = null;
let 当前状态栏译文 = '';
let 选区定时器 = null;
let 选区序号 = 0;

function 面板() {
  if (!输出面板) {
    输出面板 = vscode.window.createOutputChannel('中文翻译');
  }
  return 输出面板;
}

function 现在() {
  const d = new Date();
  function 补(n) {
    return n < 10 ? '0' + n : String(n);
  }
  return (
    d.getFullYear() + '-' + 补(d.getMonth() + 1) + '-' + 补(d.getDate()) + ' ' +
    补(d.getHours()) + ':' + 补(d.getMinutes()) + ':' + 补(d.getSeconds())
  );
}

function 读配置() {
  const c = vscode.workspace.getConfiguration('zhTranslate');
  return {
    engine: c.get('engine', 'auto'),
    googleHost: c.get('googleHost', 'clients5.google.com'),
    googleMirror: c.get('googleMirror', ''),
    bingHost: c.get('bingHost', 'cn.bing.com'),
    targetLanguage: c.get('targetLanguage', 'zh-CN'),
    timeoutMs: c.get('timeoutMs', 15000),
    hoverEnabled: c.get('hoverEnabled', true),
    namingStyle: c.get('namingStyle', 'camel'),
    namingMaxWords: c.get('namingMaxWords', 4)
  };
}

/** 已经有足够多的汉字，就别翻了 */
function 已是中文(文本) {
  const 汉字 = (文本.match(/[\u4e00-\u9fa5]/g) || []).length;
  const 字母 = (文本.match(/[A-Za-z]/g) || []).length;
  return 汉字 >= 2 && 汉字 > 字母;
}

/** 有没有值得翻的英文 */
function 有英文(文本) {
  return /[A-Za-z]{2,}/.test(文本);
}

/** 统一入口：翻一次，限流就记下冷却时间。到英文 = true 时走中文→英文
 *   最长等待（毫秒）可选，悬停用它能避免等太久看起来"没反应" */
async function 翻一次(文本, 到英文, 最长等待) {
  if (Date.now() < 限流到) {
    throw new Error('翻译接口正在限流冷却（还要等 ' + Math.ceil((限流到 - Date.now()) / 1000) + ' 秒）');
  }
  const 配置 = 读配置();
  if (最长等待) {
    // 悬停专用：只在 Google 一条链路上等，最多几秒，避免 三个源 串起来等 18 秒
    配置.timeoutMs = Math.min(配置.timeoutMs, 最长等待);
    配置.engine = 'google';
  }
  try {
    return 到英文 ? await core.翻成英文(文本, 配置) : await core.翻成中文(文本, 配置);
  } catch (e) {
    const 说明 = (e && e.message) || String(e);
    if (/429/.test(说明)) {
      限流到 = Date.now() + 30000;
    }
    // 悬停这条链路偶发 TLS 被掐断，重试一次再放弃
    if (最长等待 && /连不上|TLS|socket|超时|timed out|ECONNRESET/i.test(说明)) {
      await new Promise(function (r) { setTimeout(r, 500); });
      try {
        return 到英文 ? await core.翻成英文(文本, 配置) : await core.翻成中文(文本, 配置);
      } catch (e2) {
        const 说明2 = (e2 && e2.message) || String(e2);
        if (/429/.test(说明2)) 限流到 = Date.now() + 30000;
        throw e2;
      }
    }
    throw e;
  }
}

/** 把原文与译文按行配对，行数不一致就整段输出 */
function 写结果(标题, 原文, 译文, 源) {
  const ch = 面板();
  ch.appendLine('');
  ch.appendLine('==================== ' + 现在() + ' ====================');
  ch.appendLine('【' + 标题 + '】翻译源：' + 源);
  ch.appendLine('');
  const 原行 = 原文.split('\n');
  const 译行 = 译文.split('\n');
  if (原行.length === 译行.length && 原行.length > 1) {
    for (let i = 0; i < 原行.length; i++) {
      const 原 = 原行[i].trim();
      const 译 = 译行[i].trim();
      if (!原) {
        ch.appendLine(译);
        continue;
      }
      ch.appendLine('英文：' + 原);
      ch.appendLine('中文：' + (译 || '（这一行没有译文）'));
      ch.appendLine('');
    }
  } else {
    ch.appendLine('—— 原文 ——');
    ch.appendLine(原文);
    ch.appendLine('');
    ch.appendLine('—— 中文 ——');
    ch.appendLine(译文);
    ch.appendLine('');
  }
  ch.show(true);
}

async function 翻一段(标题, 原文) {
  if (!原文 || !原文.trim()) {
    vscode.window.showWarningMessage('没有可翻译的内容。');
    return;
  }
  try {
    const 结果 = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: '正在翻成中文…' },
      function () {
        return 翻一次(原文, false);
      }
    );
    写结果(标题, 原文, 结果.译文, 结果.源);
    vscode.window.setStatusBarMessage('中文译文已写到「输出 → 中文翻译」面板', 5000);
  } catch (e) {
    const 说明 = e && e.失败记录 && e.失败记录.length ? e.失败记录[0] : (((e && e.message) || String(e)).split('\n')[0]);
    面板().appendLine('');
    面板().appendLine('==================== ' + 现在() + ' ====================');
    面板().appendLine('【翻译失败】' + ((e && e.message) || String(e)));
    面板().show(true);
    vscode.window.showWarningMessage('翻译失败：' + 说明);
  }
}

/** 命令一：翻终端里选中的报错（选中即可，不用手动复制） */
async function 翻终端选区() {
  const 终端 = vscode.window.activeTerminal;
  if (!终端) {
    vscode.window.showWarningMessage('现在没有打开的终端。先编译一次，让报错出现在终端里。');
    return;
  }
  const 复制前 = await vscode.env.clipboard.readText();
  try {
    await vscode.commands.executeCommand('workbench.action.terminal.copySelection');
  } catch (e) {
    vscode.window.showWarningMessage('复制终端选区失败，请先用鼠标在终端里选中报错文字。');
    return;
  }
  await new Promise(function (r) { setTimeout(r, 150); });
  const 复制后 = await vscode.env.clipboard.readText();
  if (!复制后 || 复制后 === 复制前) {
    vscode.window.showWarningMessage(
      '终端里没有检测到新的选区。请先用鼠标把报错文字拖成蓝色选中，再按一次这个快捷键。'
    );
    return;
  }
  await 翻一段('终端选区', 复制后.trim());
}

/** 状态栏译文截断，过长用省略号收尾 */
function 截断(文本, 长度) {
  const t = String(文本 == null ? '' : 文本).replace(/\s+/g, ' ').trim();
  return t.length > 长度 ? t.slice(0, 长度 - 1) + '…' : t;
}

function 隐藏状态栏() {
  当前状态栏译文 = '';
  if (状态栏项) 状态栏项.hide();
}

/** 选区变化后刷新底部状态栏译文：防抖 350ms，旧请求回来直接丢弃 */
function 刷新状态栏译文(编辑器) {
  if (选区定时器) { clearTimeout(选区定时器); 选区定时器 = null; }
  if (!编辑器 || 编辑器.selection.isEmpty) {
    隐藏状态栏();
    return;
  }
  const 原文 = 编辑器.document.getText(编辑器.selection).trim();
  if (!原文) { 隐藏状态栏(); return; }

  let 到英文;
  let 方向标签;
  if (已是中文(原文)) {
    到英文 = true;
    方向标签 = '中→英';
  } else if (有英文(原文)) {
    到英文 = false;
    方向标签 = '英→中';
  } else {
    隐藏状态栏();
    return;
  }

  const 本次 = ++选区序号;
  选区定时器 = setTimeout(function () {
    选区定时器 = null;
    状态栏项.text = '$(globe) ' + 方向标签 + ' 翻译中…';
    状态栏项.tooltip = '正在翻译：' + 原文;
    状态栏项.show();
    翻一次(原文, 到英文, 6000)
      .then(function (结果) {
        if (本次 !== 选区序号) return; // 更新的选区已把本次请求顶掉，不回写
        当前状态栏译文 = 结果.译文;
        状态栏项.text = '$(globe) ' + 方向标签 + ' ' + 截断(结果.译文, 24);
        const 提示 = new vscode.MarkdownString();
        提示.isTrusted = true;
        提示.appendMarkdown('**' + 方向标签 + '**\n\n译文：' + 结果.译文 + '\n\n');
        提示.appendMarkdown('原文：`' + 原文.replace(/[\|`]/g, function (c) { return '\\' + c; }) + '`\n\n');
        提示.appendMarkdown('（点状态栏这条可复制译文）');
        状态栏项.tooltip = 提示;
        状态栏项.show();
      })
      .catch(function (e) {
        if (本次 !== 选区序号) return;
        const 说明 = e && e.失败记录 && e.失败记录.length ? e.失败记录[0] : (((e && e.message) || String(e)).split('\n')[0]);
        当前状态栏译文 = '';
        状态栏项.text = '$(globe) 翻译失败';
        状态栏项.tooltip = 说明;
        状态栏项.show();
      });
  }, 350);
}

/** 点状态栏译文：复制到剪贴板 */
async function 复制状态栏译文() {
  if (!当前状态栏译文) return;
  await vscode.env.clipboard.writeText(当前状态栏译文);
  vscode.window.setStatusBarMessage('译文已复制到剪贴板', 3000);
}

/** 命令二：翻光标处的波浪线诊断（保留来源与错误码） */
async function 翻诊断() {
  const 编辑器 = vscode.window.activeTextEditor;
  if (!编辑器) {
    vscode.window.showWarningMessage('现在没有打开的代码文件。');
    return;
  }
  const 位置 = 编辑器.selection.active;
  const 命中 = 取诊断(编辑器.document.uri, 位置);
  if (!命中.length) {
    const 本文件条数 = vscode.languages.getDiagnostics(编辑器.document.uri).length;
    vscode.window.showWarningMessage(
      '光标这一行没有波浪线报错或警告。' +
        (本文件条数
          ? '本文件共有 ' + 本文件条数 + ' 条，把光标放到有波浪线的那一行再按快捷键。'
          : '本文件现在没有任何诊断，可能编译还没跑。')
    );
    return;
  }
  await 翻一段('波浪线诊断', 诊断原文(命中));
}

/** 命令三：翻剪贴板里的英文（从哪里复制都行） */
async function 翻剪贴板() {
  const 文本 = (await vscode.env.clipboard.readText()) || '';
  if (!文本.trim()) {
    vscode.window.showWarningMessage('剪贴板是空的。先把英文报错复制一下。');
    return;
  }
  await 翻一段('剪贴板', 文本.trim());
}

/** 取光标处命中的诊断（严格命中 + 同一行兜底） */
function 取诊断(uri, 位置) {
  const 全部 = vscode.languages.getDiagnostics(uri);
  return 全部.filter(function (d) {
    return d.range.contains(位置) || d.range.start.line === 位置.line;
  });
}

function 级别文字(d) {
  if (d.severity === vscode.DiagnosticSeverity.Error) return '错误';
  if (d.severity === vscode.DiagnosticSeverity.Warning) return '警告';
  if (d.severity === vscode.DiagnosticSeverity.Information) return '提示';
  return '建议';
}

function 错误码文字(d) {
  if (d.code === undefined || d.code === null) return '无错误码';
  if (typeof d.code === 'object' && d.code.value !== undefined) return String(d.code.value);
  return String(d.code);
}

function 诊断原文(命中) {
  return 命中
    .map(function (d) {
      return '[' + 级别文字(d) + '][' + (d.source || '未知来源') + '][' + 错误码文字(d) + '] ' + d.message;
    })
    .join('\n');
}

/** 从这一行里抠出行注释内容（只认 // 与单行块注释） */
function 取注释(行, 列) {
  const 双斜杠 = 行.indexOf('//');
  if (双斜杠 >= 0 && 列 >= 双斜杠) return 行.slice(双斜杠 + 2).trim();
  const 块 = /\/\*(.*?)\*\//.exec(行);
  if (块 && 列 >= 块.index && 列 <= 块.index + 块[0].length) return 块[1].trim();
  return '';
}

/** 从这一行里抠出光标所在的字符串字面量内容 */
function 取字符串(行, 列) {
  const 正则 = /"((?:[^"\\]|\\.)*)"/g;
  let m;
  while ((m = 正则.exec(行)) !== null) {
    if (列 >= m.index && 列 <= m.index + m[0].length) return m[1];
  }
  return '';
}

/**
 * 跨行块注释：从光标行往上找还没闭合的块注释开头，再往下找它的结尾
 * 返回 {文本, 范围} 或 null
 */
function 取块注释(document, position) {
  let 起始行 = -1;
  let 起始列 = -1;
  const 上界 = Math.max(0, position.line - 200);
  for (let i = position.line; i >= 上界; i--) {
    const 行 = document.lineAt(i).text;
    const 开 = 行.lastIndexOf('/*');
    if (开 < 0) continue;
    const 同行闭 = 行.indexOf('*/', 开 + 2);
    if (同行闭 >= 0) continue;      // 同一行就闭合了，交给单行逻辑
    起始行 = i;
    起始列 = 开;
    break;
  }
  if (起始行 < 0) return null;

  let 结束行 = -1;
  let 结束列 = -1;
  const 下界 = Math.min(document.lineCount - 1, 起始行 + 200);
  for (let i = 起始行; i <= 下界; i++) {
    const 行 = document.lineAt(i).text;
    const 闭 = 行.indexOf('*/', i === 起始行 ? 起始列 + 2 : 0);
    if (闭 >= 0) {
      结束行 = i;
      结束列 = 闭 + 2;
      break;
    }
  }
  if (结束行 < 0) return null;
  if (position.line < 起始行 || position.line > 结束行) return null;

  const 范围 = new vscode.Range(起始行, 起始列, 结束行, 结束列);
  const 原文 = document.getText(范围);
  // 只剥掉外层 /* 和 */，保留内部换行与每行前缀（*、//），交给 comment.js 逐行解析
  const 内层 = 原文
    .replace(/^\/\*+/, '')
    .replace(/\*+\/$/, '')
    .trim();
  if (!内层) return null;
  return { 文本: 内层, 范围: 范围 };
}

/** 光标是否落在当前选区里；命中就返回那个编辑器 */
function 取选区命中(position) {
  const 编辑器 = vscode.window.activeTextEditor;
  if (!编辑器) return null;
  const 选区 = 编辑器.selection;
  if (选区.isEmpty) return null;
  if (position.line < 选区.start.line || position.line > 选区.end.line) return null;
  if (position.line === 选区.start.line && position.character < 选区.start.character) return null;
  if (position.line === 选区.end.line && position.character > 选区.end.character) return null;
  return 编辑器;
}

/** 块注释悬停：逐行保留 @标签，只翻译标签后的描述，按原行结构分行展示 */
async function 块注释悬停(块) {
  const 行们 = comment.解析(块.文本);
  const 待翻下标 = [];
  const 待翻描述 = [];
  行们.forEach(function (行, i) {
    if (comment.行有英文(行) && !comment.行已是中文(行)) {
      待翻下标.push(i);
      待翻描述.push(行.描述);
    }
  });
  if (!待翻描述.length) return null;

  const 结果 = await 翻一次(待翻描述.join('\n'), false, 6000);
  const 译行 = 结果.译文.replace(/\r/g, '').split('\n');
  const 译文表 = {};
  if (译行.length === 待翻描述.length) {
    待翻描述.forEach(function (_, k) { 译文表[待翻下标[k]] = 译行[k]; });
  } else {
    // 行数对不上：整段译文落到第一行，其余留空，避免译文错配到别的标签上
    译文表[待翻下标[0]] = 译行.join(' ');
  }

  const md = new vscode.MarkdownString();
  md.isTrusted = true;
  md.appendMarkdown('**中文**：\n\n');
  const 展示行 = 行们
    .map(function (行, i) {
      if (!行.正文) return '';
      return comment.渲染行(行, 译文表[i] || '');
    })
    .filter(Boolean);
  md.appendMarkdown(展示行.join('\n') + '\n\n');
  md.appendMarkdown('英文原文：\n\n```\n' + 块.文本.replace(/```/g, '') + '\n```');
  return new vscode.Hover(md, 块.范围);
}

/** 悬停：先看有没有选中文字（选中→双向翻译 + 可点击替换），再走诊断/注释/字符串 */
function 悬停提供者(document, position) {
  return new Promise(function (resolve) {
    if (!读配置().hoverEnabled) {
      resolve(null);
      return;
    }

    // 一、鼠标停在已选中的文字上：中↔英互译，并给出「点这里替换」
    const 选区编辑器 = 取选区命中(position);
    if (选区编辑器) {
      const 选区 = 选区编辑器.selection;
      const 选原文 = 选区编辑器.document.getText(选区);
      const 干净 = 选原文.trim();
      if (!干净) {
        resolve(null);
        return;
      }
      if (干净.length > 600) {
        const 太长 = new vscode.MarkdownString();
        太长.appendMarkdown('⚠️ 选中的文字有 ' + 干净.length + ' 个字符，太长了。只选中一句或一小段再悬停。');
        resolve(new vscode.Hover(太长));
        return;
      }
      const 到英文 = 已是中文(干净);
      翻一次(干净, 到英文, 6000)
        .then(function (结果) {
          const md = new vscode.MarkdownString();
          md.isTrusted = true;
          md.appendMarkdown('**' + (到英文 ? '中译英' : '英译中') + '：' + (到英文 ? '英文译文' : '中文译文') + '**\n\n');
          md.appendMarkdown(结果.译文.replace(/\r/g, '') + '\n\n');
          md.appendMarkdown('原文：`' + 干净.replace(/[\|`]/g, function (c) { return '\\' + c; }) + '`\n\n');
          const 参数 = JSON.stringify([
            选区编辑器.document.uri.toString(),
            选区.start.line,
            选区.start.character,
            选区.end.line,
            选区.end.character,
            到英文 ? 结果.译文.replace(/\s+/g, ' ').trim() : 结果.译文
          ]);
          md.appendMarkdown('👉 [**点这里替换成' + (到英文 ? '英文' : '中文') + '**](command:zhTranslate.applyHover?' + encodeURIComponent(参数) + ')');
          resolve(new vscode.Hover(md, 选区));
        })
        .catch(function (e) {
          const 说明 = e && e.失败记录 && e.失败记录.length ? e.失败记录[0] : (((e && e.message) || String(e)).split('\n')[0]);
          const md = new vscode.MarkdownString();
          md.appendMarkdown('⚠️ **翻译没成功**：' + 说明 + '\n\n把鼠标挪开再停一次会自动重试。');
          resolve(new vscode.Hover(md));
        });
      return;
    }

    const 命中 = 取诊断(document.uri, position);
    const 行 = document.lineAt(position.line).text;
    let 目标 = '';
    let 种类 = '';
    let 范围 = null;
    let 块对象 = null;

    if (命中.length) {
      种类 = '诊断';
      目标 = 命中.map(function (d) { return d.message; }).join('\n');
      范围 = 命中[0].range;
    } else {
      const 块 = 取块注释(document, position);
      if (块) {
        种类 = '块注释';
        块对象 = 块;
        目标 = 块.文本;
        范围 = 块.范围;
      } else {
        const 注释 = 取注释(行, position.character);
        if (注释) {
          种类 = '注释';
          目标 = 注释;
        } else {
          const 字符串 = 取字符串(行, position.character);
          if (字符串) {
            种类 = '字符串';
            目标 = 字符串;
          }
        }
      }
    }

    if (!目标 || 已是中文(目标) || !有英文(目标)) {
      resolve(null);
      return;
    }

    // 块注释走专门路径：逐行保留 @标签，只翻描述，按原行分行展示
    if (种类 === '块注释') {
      块注释悬停(块对象)
        .then(function (悬停) { resolve(悬停); })
        .catch(function (e) {
          const 说明 = e && e.失败记录 && e.失败记录.length ? e.失败记录[0] : (((e && e.message) || String(e)).split('\n')[0]);
          const md = new vscode.MarkdownString();
          md.appendMarkdown('⚠️ **翻译没成功**：' + 说明 + '\n\n');
          md.appendMarkdown('英文原文：`' + 目标.replace(/[\|`]/g, function (c) { return '\\' + c; }) + '`');
          resolve(new vscode.Hover(md, 范围));
        });
      return;
    }

    翻一次(目标, false, 6000)
      .then(function (结果) {
        const md = new vscode.MarkdownString();
        if (种类 === '诊断') {
          命中.forEach(function (d, i) {
            const 原 = 结果.译文.split('\n')[i] || '';
            md.appendMarkdown('**' + 级别文字(d) + '** `' + (d.source || '未知来源') + '` `' + 错误码文字(d) + '`\n\n');
            md.appendMarkdown('中文：' + 原 + '\n\n');
            md.appendMarkdown('英文原文：`' + d.message.replace(/\|/g, '\\|') + '`\n\n');
          });
        } else {
          md.appendMarkdown('**中文**：' + 结果.译文 + '\n\n');
          md.appendMarkdown('英文原文：`' + 目标.replace(/[\|`]/g, function (c) { return '\\' + c; }) + '`');
        }
        resolve(new vscode.Hover(md, 范围 || undefined));
      })
      .catch(function (e) {
        const 说明 = e && e.失败记录 && e.失败记录.length
          ? e.失败记录[0]
          : (((e && e.message) || String(e)).split('\n')[0]);
        const md = new vscode.MarkdownString();
        md.appendMarkdown('⚠️ **翻译没成功**：' + 说明 + '\n\n');
        md.appendMarkdown('把鼠标挪开再停一次会自动重试；也可以在命令面板用「中文翻译：切换翻译源」。\n\n');
        md.appendMarkdown('英文原文：`' + 目标.replace(/[\|`]/g, function (c) { return '\\' + c; }) + '`');
        resolve(new vscode.Hover(md, 范围 || undefined));
      });
  });
}

/**
 * C 注释扫描：跳过字符串与字符字面量，返回 [{种类, 内容起, 内容止, 注释起, 注释止}]
 * 全部是字符偏移，方便换算成 Range
 */
function 扫描注释(文本) {
  const 结果 = [];
  const 长 = 文本.length;
  let i = 0;
  function 跳字符串(结束符, 起点) {
    i = 起点 + 1;
    while (i < 长) {
      if (文本[i] === '\\') {
        i += 2;
        continue;
      }
      if (文本[i] === 结束符) {
        i++;
        return;
      }
      if (文本[i] === '\n') {
        return;
      }
      i++;
    }
  }
  while (i < 长) {
    const c = 文本[i];
    const c2 = 文本[i + 1];
    if (c === '"' || c === "'") {
      跳字符串(c, i);
      continue;
    }
    if (c === '/' && c2 === '/') {
      const 起 = i;
      i += 2;
      const 内容起 = i;
      while (i < 长 && 文本[i] !== '\n') i++;
      const 内容止 = i > 内容起 && 文本[i - 1] === '\r' ? i - 1 : i;
      结果.push({ 种类: 'line', 注释起: 起, 注释止: i, 内容起: 内容起, 内容止: 内容止 });
      continue;
    }
    if (c === '/' && c2 === '*') {
      const 起 = i;
      i += 2;
      const 内容起 = i;
      let 止 = -1;
      while (i < 长) {
        if (文本[i] === '*' && 文本[i + 1] === '/') {
          止 = i + 2;
          i += 2;
          break;
        }
        i++;
      }
      if (止 > 0) {
        结果.push({ 种类: 'block', 注释起: 起, 注释止: 止, 内容起: 内容起, 内容止: 止 - 2 });
      }
      continue;
    }
    i++;
  }
  return 结果;
}

/** 备份当前文件，返回备份路径（失败返回空串） */
function 备份文件(文档) {
  try {
    const 原 = 文档.uri.fsPath;
    let 目标 = 原 + '.bak';
    let 序 = 2;
    while (fs.existsSync(目标) && 序 <= 5) {
      目标 = 原 + '.bak' + 序;
      序++;
    }
    fs.copyFileSync(原, 目标);
    return 目标;
  } catch (e) {
    return '';
  }
}

/** 命令：批量把整个文件的行注释翻成中文（写回文件，先备份） */
async function 翻整文件注释() {
  const 编辑器 = vscode.window.activeTextEditor;
  if (!编辑器) {
    vscode.window.showWarningMessage('先打开一个 .c 文件。');
    return;
  }
  const 文档 = 编辑器.document;
  if (文档.isUntitled) {
    vscode.window.showWarningMessage('这个文件还没保存到磁盘，批量替换前请先 Ctrl+S 存盘。');
    return;
  }
  const 全部 = 扫描注释(文档.getText());
  const 行注释们 = 全部.filter(function (c) {
    if (c.种类 !== 'line') return false;
    const 内容 = 文档.getText(new vscode.Range(文档.positionAt(c.内容起), 文档.positionAt(c.内容止)));
    return 有英文(内容) && !已是中文(内容);
  });
  const 块注释数 = 全部.filter(function (c) { return c.种类 === 'block'; }).length;

  if (!行注释们.length) {
    vscode.window.showInformationMessage(
      '没有需要翻的行注释。' +
        (块注释数 ? '（另有 ' + 块注释数 + ' 处块注释，批量翻块注释会压坏 Doxygen 格式，先跳过；要翻某一段可用「翻译并替换选区」。）' : '')
    );
    return;
  }

  const 备份 = 备份文件(文档);
  let 改了 = 0;
  let 失败 = 0;

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: '正在把 ' + 行注释们.length + ' 处注释翻成中文', cancellable: true },
    async function (进度, 令牌) {
      const 编辑 = new vscode.WorkspaceEdit();
      for (let k = 0; k < 行注释们.length; k++) {
        if (令牌.isCancellationRequested) break;
        进度.report({ message: '第 ' + (k + 1) + ' / ' + 行注释们.length + ' 处', increment: 100 / 行注释们.length });
        const c = 行注释们[k];
        const 内容 = 文档.getText(new vscode.Range(文档.positionAt(c.内容起), 文档.positionAt(c.内容止)));
        const 前导空格 = 内容.match(/^(\s*)/)[1];
        try {
          const 结果 = await 翻一次(内容.trim(), false);
          const 译文 = 结果.译文.replace(/\r/g, '').replace(/\n+/g, ' ');
          if (!译文.trim()) {
            失败++;
            continue;
          }
          编辑.replace(
            文档.uri,
            new vscode.Range(文档.positionAt(c.内容起), 文档.positionAt(c.内容止)),
            (前导空格 || ' ') + 译文.trim()
          );
          改了++;
        } catch (e) {
          失败++;
          面板().appendLine('注释翻译失败：' + ((e && e.message) || e));
          if (/429/.test((e && e.message) || '')) break;
        }
      }
      await vscode.workspace.applyEdit(编辑);
    }
  );

  面板().appendLine('');
  面板().appendLine('==================== ' + 现在() + ' ====================');
  面板().appendLine('【整文件注释】改了 ' + 改了 + ' 处，失败 ' + 失败 + ' 处' + (备份 ? '，备份：' + 备份 : '，备份失败'));
  vscode.window.showInformationMessage(
    '注释已翻成中文：改了 ' + 改了 + ' 处' + (失败 ? '，' + 失败 + ' 处失败' : '') +
      (备份 ? '。原文件已备份为 ' + 备份.split('\\').pop() : '。备份没写成，请自己先存一份') +
      '，Ctrl+Z 可整批撤销。'
  );
}

/** 命令：选中文字翻译并替换。方向 = 'auto' 自动判 / 'toZh' 英译中 / 'toEn' 中译英 */
async function 翻译替换选区(方向) {
  const 编辑器 = vscode.window.activeTextEditor;
  if (!编辑器) {
    vscode.window.showWarningMessage('先打开代码文件，并选中要替换的文字。');
    return;
  }
  const 选区 = 编辑器.selection;
  const 原文 = 编辑器.document.getText(选区);
  if (!原文.trim()) {
    vscode.window.showWarningMessage('先选中要翻译的文字（英文注释或中文名都行）。');
    return;
  }
  let 到英文;
  if (方向 === 'toEn') {
    到英文 = true;
  } else if (方向 === 'toZh') {
    到英文 = false;
  } else {
    到英文 = 已是中文(原文);
  }
  try {
    const 结果 = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: 到英文 ? '正在翻成英文…' : '正在翻成中文…' },
      function () { return 翻一次(原文, 到英文); }
    );
    const 文本 = 到英文 ? 结果.译文.replace(/\s+/g, ' ').trim() : 结果.译文;
    await 编辑器.edit(function (构造器) { 构造器.replace(选区, 文本); });
    vscode.window.setStatusBarMessage('已替换（' + 结果.源 + '），Ctrl+Z 可撤销', 6000);
  } catch (e) {
    const 说明 = e && e.失败记录 && e.失败记录.length ? e.失败记录[0] : (((e && e.message) || String(e)).split('\n')[0]);
    vscode.window.showWarningMessage('翻译失败：' + 说明);
  }
}

/** 悬停面板里点「点这里替换」时执行：按记录的字符范围把译文写回文件 */
async function 应用悬停替换(uri文本, 起行, 起列, 止行, 止列, 新文本) {
  const 文档 = vscode.workspace.textDocuments.filter(function (d) {
    return d.uri.toString() === uri文本;
  })[0];
  if (!文档) {
    vscode.window.showWarningMessage('这个文件已经关掉了，没法替换。');
    return;
  }
  const 编辑 = new vscode.WorkspaceEdit();
  编辑.replace(文档.uri, new vscode.Range(起行, 起列, 止行, 止列), 新文本);
  const 成了 = await vscode.workspace.applyEdit(编辑);
  if (成了) {
    vscode.window.setStatusBarMessage('已替换，Ctrl+Z 可撤销', 6000);
  } else {
    vscode.window.showWarningMessage('替换没成功，文本可能已经被你改过了，重新选一次再悬停。');
  }
}

/** 命令：中文 → 变量名（默认样式直接替换） */
function 变量命名(要选格式) {
  return async function () {
    const 编辑器 = vscode.window.activeTextEditor;
    if (!编辑器) {
      vscode.window.showWarningMessage('先打开代码文件，并选中要起名的中文。');
      return;
    }
    const 选区 = 编辑器.selection;
    const 原文 = 编辑器.document.getText(选区).trim();
    if (!原文) {
      vscode.window.showWarningMessage('先选中要转成变量名的文字，比如「获取用户详细信息」。');
      return;
    }

    let 英文 = 原文;
    let 来源 = '本来已是英文';
    if (!naming.是英文标识符(原文)) {
      try {
        来源 = '翻译';
        const 结果 = await vscode.window.withProgress(
          { location: vscode.ProgressLocation.Window, title: '正在把中文翻成英文…' },
          function () { return 翻一次(原文, true); }
        );
        英文 = 结果.译文;
        来源 = 结果.源;
      } catch (e) {
        vscode.window.showWarningMessage('翻译失败：' + (((e && e.message) || String(e)).split('\n')[0]));
        return;
      }
    }

    const 配置 = 读配置();
    const 五种 = naming.生成(英文, { 最多词: 配置.namingMaxWords });
    if (!五种) {
      vscode.window.showWarningMessage('翻出来是空的，换个说法再试。');
      return;
    }

    let 名字 = '';
    if (要选格式) {
      const 选 = await vscode.window.showQuickPick(
        [
          { label: 五种.camel, description: '小驼峰 camelCase' },
          { label: 五种.pascal, description: '大驼峰 PascalCase' },
          { label: 五种.snake, description: '下划线 snake_case' },
          { label: 五种.constant, description: '全大写常量 CONSTANT_CASE' },
          { label: 五种.kebab, description: '脊柱 kebab-case' }
        ],
        { placeHolder: '选一个命名格式，回车就替换掉选中的中文' }
      );
      if (!选) return;
      名字 = 选.label;
    } else {
      名字 = 五种[配置.namingStyle] || 五种.camel;
    }

    await 编辑器.edit(function (构造器) { 构造器.replace(选区, 名字); });
    面板().appendLine('【变量命名】' + 原文 + ' → ' + 英文 + ' → ' + 名字 + '（' + 来源 + '）');
    vscode.window.setStatusBarMessage('已换成 ' + 名字 + '（' + 来源 + '），Ctrl+Z 可撤销', 6000);
  };
}

/** 命令：一键切换翻译源 */
async function 切换翻译源() {
  const 配置 = 读配置();
  const 当前 = 配置.engine + (配置.googleMirror ? '（镜像 ' + 配置.googleMirror + '）' : '');
  const 选项 = [
    {
      label: 'Google（推荐，本机实测最稳）',
      description: 'clients5.google.com 那条路径；当前' + (配置.engine === 'google' && !配置.googleMirror ? ' 已选中' : '未选中'),
      值: { engine: 'google', mirror: '' }
    },
    {
      label: 'Google 镜像（网络被拦时用）',
      description: 配置.googleMirror ? '当前镜像：' + 配置.googleMirror : '还没填镜像域名，选它会提示你先填',
      值: { engine: 'google', mirror: 配置.googleMirror }
    },
    {
      label: 'Bing（本机实测返回 205，基本用不了）',
      description: '备用，翻不出来会自动回落到 Google',
      值: { engine: 'bing', mirror: 配置.googleMirror }
    },
    {
      label: '自动（Google 优先，失败再换）',
      description: '默认值，不用管它',
      值: { engine: 'auto', mirror: 配置.googleMirror }
    }
  ];
  const 选 = await vscode.window.showQuickPick(
    选项.map(function (o) { return { label: o.label, description: o.description, 值: o.值 }; }),
    { placeHolder: '现在的翻译源是：' + 当前 }
  );
  if (!选) return;

  if (选.值.engine === 'google' && 选.label.indexOf('镜像') >= 0 && !选.值.镜像) {
    const 输入 = await vscode.window.showInputBox({
      prompt: '填 Google 镜像域名（只填域名或 https:// 开头的完整地址都行）',
      placeHolder: '例如 https://translate.example.cn'
    });
    if (!输入) return;
    选.值.镜像 = 输入.trim().replace(/\/$/, '');
  }

  const 设置 = vscode.workspace.getConfiguration('zhTranslate');
  await 设置.update('engine', 选.值.engine, vscode.ConfigurationTarget.Global);
  await 设置.update('googleMirror', 选.值.镜像 || '', vscode.ConfigurationTarget.Global);
  vscode.window.showInformationMessage('翻译源已切到：' + 选.值.engine + (选.值.镜像 ? '（镜像 ' + 选.值.镜像 + '）' : ''));
}

/** 命令：一键智能入口（编辑器里只留这一个快捷键 Ctrl+Alt+Z）
 *   有选中 + 中文 → 中文转变量名
 *   有选中 + 英文 → 翻成中文并替换
 *   没选中 → 先看光标处有没有波浪线诊断，没有就翻剪贴板
 */
async function 智能入口() {
  const 编辑器 = vscode.window.activeTextEditor;
  if (!编辑器) {
    vscode.window.showWarningMessage('先打开一个代码文件。');
    return;
  }
  const 选区 = 编辑器.selection;
  if (!选区.isEmpty) {
    await 翻译替换选区('auto');       // 选中就翻：中文→英文，英文→中文
    return;
  }
  const 命中 = 取诊断(编辑器.document.uri, 选区.active);
  if (命中.length) {
    await 翻诊断();
    return;
  }
  const 剪贴板 = (await vscode.env.clipboard.readText()) || '';
  if (有英文(剪贴板) && !已是中文(剪贴板)) {
    vscode.window.setStatusBarMessage('光标这行没有报错，改翻剪贴板里的英文', 5000);
    await 翻剪贴板();
    return;
  }
  vscode.window.showWarningMessage(
    '光标这一行没有波浪线报错，剪贴板里也没有英文。请用鼠标选中要翻的英文注释或中文名，再按一次 Ctrl+Alt+Z。'
  );
}

function activate(context) {
  状态栏项 = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  状态栏项.command = 'zhTranslate.copyStatusTranslation';

  context.subscriptions.push(
    vscode.commands.registerCommand('zhTranslate.smart', 智能入口),
    vscode.commands.registerCommand('zhTranslate.terminalSelection', 翻终端选区),
    vscode.commands.registerCommand('zhTranslate.diagnostic', 翻诊断),
    vscode.commands.registerCommand('zhTranslate.clipboard', 翻剪贴板),
    vscode.commands.registerCommand('zhTranslate.nameVariable', 变量命名(false)),
    vscode.commands.registerCommand('zhTranslate.nameVariablePick', 变量命名(true)),
    vscode.commands.registerCommand('zhTranslate.replaceSelection', function () { return 翻译替换选区('auto'); }),
    vscode.commands.registerCommand('zhTranslate.toZh', function () { return 翻译替换选区('toZh'); }),
    vscode.commands.registerCommand('zhTranslate.toEn', function () { return 翻译替换选区('toEn'); }),
    vscode.commands.registerCommand('zhTranslate.applyHover', 应用悬停替换),
    vscode.commands.registerCommand('zhTranslate.translateAllComments', 翻整文件注释),
    vscode.commands.registerCommand('zhTranslate.changeSource', 切换翻译源),
    vscode.commands.registerCommand('zhTranslate.copyStatusTranslation', 复制状态栏译文),
    vscode.window.onDidChangeTextEditorSelection(function (e) { 刷新状态栏译文(e.textEditor); }),
    vscode.window.onDidChangeActiveTextEditor(function (ed) { 刷新状态栏译文(ed); }),
    状态栏项,
    vscode.languages.registerHoverProvider(
      [{ scheme: 'file', pattern: '**/*.{c,h,cc,cpp,cxx,hpp,hh,hxx}' }],
      { provideHover: 悬停提供者 }
    )
  );
}

function deactivate() {
  if (输出面板) {
    输出面板.dispose();
    输出面板 = null;
  }
}

module.exports = {
  activate: activate,
  deactivate: deactivate,
  扫描注释: 扫描注释
};
