'use strict';
/* 注释扫描自检：验证「字符串里的 // 不算注释」「字符字面量不误判」等边界。
   跑法：node _test\scan-test.js  */
const Module = require('module');

const 假vscode = {
  MarkdownString: function () { this.appendMarkdown = function () {}; },
  Hover: function () {},
  Range: function (a, b, c, d) { this.a = a; this.b = b; this.c = c; this.d = d; },
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  ProgressLocation: { Window: 10, Notification: 15 },
  ConfigurationTarget: { Global: 1 },
  workspace: { getConfiguration: function () { return { get: function (k, d) { return d; }, update: function () { return Promise.resolve(); } }; } },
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

const 样本 = [
  '#include <stdio.h>',
  'int main(void) {',
  '    const char *s = "http://example.com // not a comment";',
  "    char c = '/';",
  '    // 这一行是英文注释 with words',
  '    int n = 0; /* 单行块注释 English here */',
  '    /*',
  '     * 多行块注释 first line',
  '     * second line',
  '     */',
  '    return 0; // trailing english comment',
  '}'
].join('\n');

const 结果 = 扫描注释(样本);
console.log('扫到注释条数 =', 结果.length);
结果.forEach(function (c, i) {
  const 内容 = 样本.slice(c.内容起, c.内容止).replace(/\r/g, '');
  console.log((i + 1) + '. [' + c.种类 + '] ' + JSON.stringify(内容));
});

const 期望条数 = 4;
console.log(结果.length === 期望条数 ? '正确：字符串里的 // 没被当成注释' : '错误：条数对不上，期望 ' + 期望条数);
