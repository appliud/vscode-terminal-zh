'use strict';
/* 终端命令自检：用假的 vscode 模块验证「选中→复制→翻译」与「没选中就提示」两条路径。
   跑法：node _test\terminal-test.js  */
const Module = require('module');

let 剪贴板 = '';
let 选中文本 = '';      // 模拟终端里当前选中的文字；留空代表没选中
const 记录 = { 命令: [], 输出: [] };

class MarkdownString { constructor() { this.value = ''; } appendMarkdown(s) { this.value += s; } }
class Hover { constructor(c, r) { this.contents = c; this.range = r; } }

const 假vscode = {
  MarkdownString: MarkdownString,
  Hover: Hover,
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  StatusBarAlignment: { Left: 1, Right: 2 },
  ProgressLocation: { Window: 10 },
  workspace: { getConfiguration: function () { return { get: function (k, d) { return d; } }; } },
  window: {
    activeTerminal: { name: 'gcc' },
    createOutputChannel: function () {
      return { appendLine: function (s) { 记录.输出.push(s); }, show: function () {}, dispose: function () {} };
    },
    createStatusBarItem: function () { return { show: function () {}, hide: function () {}, dispose: function () {}, text: '', tooltip: '', command: '' }; },
    onDidChangeTextEditorSelection: function () { return { dispose: function () {} }; },
    onDidChangeActiveTextEditor: function () { return { dispose: function () {} }; },
    withProgress: function (opt, 任务) { return 任务({}, {}); },
    showWarningMessage: function (s) { console.log('【警告】' + s); },
    setStatusBarMessage: function (s) { console.log('【状态栏】' + s); }
  },
  env: {
    clipboard: {
      readText: function () { return Promise.resolve(剪贴板); }
    }
  },
  commands: {
    registerCommand: function (名, 函数) { 记录.命令.push({ 名: 名, 函数: 函数 }); return { dispose: function () {} }; },
    executeCommand: function (名) {
      if (名 === 'workbench.action.terminal.copySelection') 剪贴板 = 选中文本;
      return Promise.resolve();
    }
  },
  languages: {
    registerHoverProvider: function () { return { dispose: function () {} }; },
    getDiagnostics: function () { return []; }
  }
};

const 原始加载 = Module._load;
Module._load = function (request) {
  if (request === 'vscode') return 假vscode;
  return 原始加载.apply(this, arguments);
};

const 扩展 = require('../extension.js');
扩展.activate({ subscriptions: [] });

function 取命令(名) {
  return 记录.命令.filter(function (c) { return c.名 === 名; })[0].函数;
}

async function 跑() {
  console.log('=== 场景 1：终端里没选中任何文字 ===');
  选中文本 = '';
  剪贴板 = '之前复制过的一段旧内容';
  await 取命令('zhTranslate.terminalSelection')();

  console.log('\n=== 场景 2：终端里选中了一段真实 gcc 报错 ===');
  选中文本 = "demo.c:6:24: warning: 'sizeof' on array function parameter 'table' will return size of 'const char **' [-Wsizeof-array-argument]";
  await 取命令('zhTranslate.terminalSelection')();
  console.log('\n输出面板最后 6 行：');
  console.log(记录.输出.slice(-6).join('\n'));
}

跑().catch(function (e) { console.error('自检失败：', e); process.exit(1); });
