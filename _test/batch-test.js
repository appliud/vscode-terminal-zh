'use strict';
/* 批量翻注释自检：不依赖 vscode 的编辑接口，按字符偏移模拟替换，
   再把结果写成 _test\注释样本.批量.c 并交给 gcc 编译，证明改完还能编过。
   跑法：node _test\batch-test.js  */
const Module = require('module');
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const 假vscode = {
  MarkdownString: function () { this.appendMarkdown = function () {}; },
  Hover: function () {},
  Range: function (a, b, c, d) { this.a = a; this.b = b; this.c = c; this.d = d; this.start = { line: a, character: b }; this.end = { line: c, character: d }; },
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  ProgressLocation: { Window: 10, Notification: 15 },
  ConfigurationTarget: { Global: 1 },
  workspace: { getConfiguration: function () { return { get: function (k, d) { return d; }, update: function () { return Promise.resolve(); } }; }, applyEdit: function () { return Promise.resolve(true); } },
  window: {
    createOutputChannel: function () { return { appendLine: function () {}, show: function () {}, dispose: function () {} }; },
    showWarningMessage: function () {}, showInformationMessage: function () {},
    showQuickPick: function () { return Promise.resolve(null); },
    showInputBox: function () { return Promise.resolve(null); },
    withProgress: function (o, t) { return t({ report: function () {} }, { isCancellationRequested: false }); },
    setStatusBarMessage: function () {}
  },
  commands: { registerCommand: function () { return { dispose: function () {} }; }, executeCommand: function () { return Promise.resolve(); } },
  languages: { registerHoverProvider: function () { return { dispose: function () {} }; }, getDiagnostics: function () { return []; } },
  env: { clipboard: { readText: function () { return Promise.resolve(''); } } }
};

const 原始加载 = Module._load;
Module._load = function (request) {
  if (request === 'vscode') return 假vscode;
  return 原始加载.apply(this, arguments);
};

const 扫描注释 = require('../extension.js').扫描注释;
const core = require('../translate');

const 配置 = { engine: 'auto', googleHost: 'clients5.google.com', googleMirror: '', bingHost: 'cn.bing.com', targetLanguage: 'zh-CN', timeoutMs: 15000 };

function 已是中文(文本) {
  const 汉字 = (文本.match(/[\u4e00-\u9fa5]/g) || []).length;
  const 字母 = (文本.match(/[A-Za-z]/g) || []).length;
  return 汉字 >= 2 && 汉字 > 字母;
}
function 有英文(文本) {
  return /[A-Za-z]{2,}/.test(文本);
}

async function main() {
  const 路径 = path.join(__dirname, '注释样本.c');
  const 原文 = fs.readFileSync(路径, 'utf8');
  const 全部 = 扫描注释(原文);
  const 行注释们 = 全部.filter(function (c) {
    if (c.种类 !== 'line') return false;
    const 内容 = 原文.slice(c.内容起, c.内容止);
    return 有英文(内容) && !已是中文(内容);
  });

  console.log('扫到注释：行注释 ' + 全部.filter(function (c) { return c.种类 === 'line'; }).length + ' 条，块注释 ' + 全部.filter(function (c) { return c.种类 === 'block'; }).length + ' 条');
  console.log('其中需要翻译的行注释：' + 行注释们.length + ' 条');
  console.log('');

  const 替换们 = [];
  for (let i = 0; i < 行注释们.length; i++) {
    const c = 行注释们[i];
    const 内容 = 原文.slice(c.内容起, c.内容止);
    const 前导空格 = 内容.match(/^(\s*)/)[1];
    const 结果 = await core.翻成中文(内容.trim(), 配置);
    const 译文 = 结果.译文.replace(/\r/g, '').replace(/\n+/g, ' ').trim();
    console.log('原文：' + 内容.trim());
    console.log('译文：' + 译文 + '   （源：' + 结果.源 + '）');
    替换们.push({ 起: c.内容起, 止: c.内容止, 文字: (前导空格 || ' ') + 译文 });
  }

  let 新文 = 原文;
  for (let i = 替换们.length - 1; i >= 0; i--) {
    const r = 替换们[i];
    新文 = 新文.slice(0, r.起) + r.文字 + 新文.slice(r.止);
  }
  const 输出 = path.join(__dirname, '注释样本.批量.c');
  fs.writeFileSync(输出, 新文, 'utf8');
  console.log('');
  console.log('======== 替换后的文件 ========');
  console.log(新文);

  // 证明还能编过
  const gcc = 'C:/msys64/ucrt64/bin/gcc.exe';
  try {
    execFileSync(gcc, ['-std=c11', '-Wall', '-Wextra', '-Wformat=2', '-fsyntax-only', 输出], { stdio: 'pipe' });
    console.log('编译检查：通过（-fsyntax-only 无任何报错）');
  } catch (e) {
    console.log('编译检查：失败');
    console.log(String(e.stdout || '') + String(e.stderr || ''));
    process.exit(1);
  }
}

main().catch(function (e) {
  console.error('自检失败：', e.message);
  process.exit(1);
});
