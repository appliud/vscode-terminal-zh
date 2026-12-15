'use strict';
/* 悬停自检：用假的 vscode 模块跑一遍 extension.js 的悬停提供者。
   覆盖：诊断 / 行注释 / 字符串 / 普通代码 / 已是中文 / 跨行块注释 六个场景。
   跑法：node _test\hover-test.js  */
const Module = require('module');

const 假诊断 = {
  range: { contains: function () { return true; }, start: { line: 0, character: 0 } },
  severity: 1,
  source: 'clangd',
  code: '-Wunused-variable',
  message: "unused variable 'x'"
};

const 记录 = { 悬停提供者: [], 命令: [] };

class MarkdownString {
  constructor() { this.value = ''; }
  appendMarkdown(s) { this.value += s; }
}
class Hover {
  constructor(内容, 范围) { this.contents = 内容; this.range = 范围; }
}
class Range {
  constructor(a, b, c, d) {
    this.a = a; this.b = b; this.c = c; this.d = d;
    this.start = { line: a, character: b };
    this.end = { line: c, character: d };
  }
  contains() { return true; }
}

const 假vscode = {
  MarkdownString: MarkdownString,
  Hover: Hover,
  Range: Range,
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  StatusBarAlignment: { Left: 1, Right: 2 },
  ProgressLocation: { Window: 10, Notification: 15 },
  ConfigurationTarget: { Global: 1 },
  Uri: { file: function (p) { return { fsPath: p, toString: function () { return 'file://' + p; } }; } },
  workspace: {
    getConfiguration: function () {
      return { get: function (k, d) { return d; }, update: function () { return Promise.resolve(); } };
    },
    applyEdit: function () { return Promise.resolve(true); }
  },
  window: {
    activeTerminal: null,
    activeTextEditor: null,
    createOutputChannel: function () {
      return { appendLine: function () {}, show: function () {}, dispose: function () {} };
    },
    createStatusBarItem: function () { return { show: function () {}, hide: function () {}, dispose: function () {}, text: '', tooltip: '', command: '' }; },
    onDidChangeTextEditorSelection: function () { return { dispose: function () {} }; },
    onDidChangeActiveTextEditor: function () { return { dispose: function () {} }; },
    withProgress: function (opt, 任务) { return 任务({ report: function () {} }, { isCancellationRequested: false }); },
    showWarningMessage: function (s) { console.log('【警告】' + s); },
    showInformationMessage: function (s) { console.log('【提示】' + s); },
    showQuickPick: function () { return Promise.resolve(null); },
    showInputBox: function () { return Promise.resolve(null); },
    setStatusBarMessage: function (s) { console.log('【状态栏】' + s); }
  },
  env: { clipboard: { readText: function () { return Promise.resolve(''); } } },
  commands: {
    registerCommand: function (名, 函数) { 记录.命令.push(名); return { dispose: function () {} }; },
    executeCommand: function () { return Promise.resolve(); }
  },
  languages: {
    registerHoverProvider: function (选择器, 提供者) {
      记录.悬停提供者.push(提供者);
      return { dispose: function () {} };
    },
    getDiagnostics: function (uri) {
      return String(uri).indexOf('诊断') >= 0 ? [假诊断] : [];
    }
  }
};

const 原始加载 = Module._load;
Module._load = function (request) {
  if (request === 'vscode') return 假vscode;
  return 原始加载.apply(this, arguments);
};

const 扩展 = require('../extension.js');
扩展.activate({ subscriptions: [] });
console.log('注册的命令 =', 记录.命令.join(' / '));
console.log('注册的悬停提供者数 =', 记录.悬停提供者.length);

/** 假文档：支持多行，能按 Range 取文本 */
function 假文档(uri文本, 全文) {
  const 行们 = 全文.split('\n');
  function 偏移(行号, 列) {
    let 和 = 0;
    for (let i = 0; i < 行号; i++) 和 += 行们[i].length + 1;
    return 和 + 列;
  }
  return {
    uri: uri文本,
    lineCount: 行们.length,
    lineAt: function (行号) { return { text: 行们[行号] }; },
    getText: function (r) {
      if (!r) return 全文;
      const 起行 = r.start ? r.start.line : r.a;
      const 起列 = r.start ? r.start.character : r.b;
      const 止行 = r.end ? r.end.line : r.c;
      const 止列 = r.end ? r.end.character : r.d;
      return 全文.slice(偏移(起行, 起列), 偏移(止行, 止列));
    }
  };
}

async function 跑() {
  const 提供者 = 记录.悬停提供者[0];
  if (!提供者 || typeof 提供者.provideHover !== 'function') {
    console.error('严重错误：注册给 VS Code 的悬停提供者不是 { provideHover } 对象，悬停会全部失效。');
    process.exit(1);
  }
  const 提供 = 提供者.provideHover;

  console.log('\n=== 场景 1：悬停波浪线诊断 ===');
  let 结果 = await 提供(假文档('file:///诊断.c', '    int 计数 = 0;'), { line: 0, character: 3 });
  console.log(结果 && 结果.contents ? 结果.contents.value : '（没有悬停内容）');

  console.log('\n=== 场景 2：悬停行注释 ===');
  结果 = await 提供(假文档('file:///a.c', 'int n = 0; // return the length of the table'), { line: 0, character: 30 });
  console.log(结果 && 结果.contents ? 结果.contents.value : '（没有悬停内容）');

  console.log('\n=== 场景 3：悬停字符串 ===');
  结果 = await 提供(假文档('file:///a.c', 'puts("array size is wrong");'), { line: 0, character: 20 });
  console.log(结果 && 结果.contents ? 结果.contents.value : '（没有悬停内容）');

  console.log('\n=== 场景 4：悬停普通代码（应该什么都不弹） ===');
  结果 = await 提供(假文档('file:///a.c', 'int main(void)'), { line: 0, character: 5 });
  console.log(结果 === null ? '正确：没有悬停内容' : '异常：弹了内容 -> ' + 结果.contents.value);

  console.log('\n=== 场景 5：悬停已经是中文的注释（应该什么都不弹） ===');
  结果 = await 提供(假文档('file:///a.c', 'int n = 0; // 表长由调用方传入'), { line: 0, character: 30 });
  console.log(结果 === null ? '正确：没有悬停内容' : '异常：弹了内容 -> ' + 结果.contents.value);

  console.log('\n=== 场景 6：悬停跨行块注释的中间行 ===');
  const 块 = ['/*', ' * this function returns the length of the array', ' */', 'int n = 0;'].join('\n');
  结果 = await 提供(假文档('file:///b.c', 块), { line: 1, character: 8 });
  console.log(结果 && 结果.contents ? 结果.contents.value : '（没有悬停内容）');

  console.log('\n=== 场景 7：鼠标停在「已选中的中文」上（应给中译英 + 点这里替换） ===');
  const 选中行 = '/* 计算数组表长 */';
  const 编辑器假 = {
    document: 假文档('file:///c.c', 选中行),
    selection: { start: { line: 0, character: 3 }, end: { line: 0, character: 9 }, isEmpty: false }
  };
  假vscode.window.activeTextEditor = 编辑器假;
  结果 = await 提供(编辑器假.document, { line: 0, character: 5 });
  假vscode.window.activeTextEditor = null;
  console.log(结果 && 结果.contents ? 结果.contents.value : '（没有悬停内容）');
  if (结果 && 结果.contents) {
    console.log(
      结果.contents.value.indexOf('command:zhTranslate.applyHover') >= 0
        ? '正确：带「点这里替换」链接'
        : '错误：没有替换链接'
    );
  }
}

跑().catch(function (e) { console.error('自检失败：', e); process.exit(1); });
