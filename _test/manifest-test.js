'use strict';
/* 清单自检：确认 package.json 与 extension.js 里的命令、激活事件、快捷键都是对的。
   特别防止「扩展没被激活 → 悬停全都不出现」这类问题复发。
   跑法：node _test\manifest-test.js  */
const Module = require('module');
const fs = require('fs');
const path = require('path');

const 假vscode = {
  MarkdownString: function () { this.appendMarkdown = function () {}; },
  Hover: function () {},
  Range: function (a, b, c, d) { this.a = a; this.b = b; this.c = c; this.d = d; },
  DiagnosticSeverity: { Error: 0, Warning: 1, Information: 2, Hint: 3 },
  StatusBarAlignment: { Left: 1, Right: 2 },
  ProgressLocation: { Window: 10, Notification: 15 },
  ConfigurationTarget: { Global: 1 },
  workspace: { getConfiguration: function () { return { get: function (k, d) { return d; }, update: function () { return Promise.resolve(); } }; }, applyEdit: function () { return Promise.resolve(true); } },
  window: {
    createOutputChannel: function () { return { appendLine: function () {}, show: function () {}, dispose: function () {} }; },
    createStatusBarItem: function () { return { show: function () {}, hide: function () {}, dispose: function () {}, text: '', tooltip: '', command: '' }; },
    onDidChangeTextEditorSelection: function () { return { dispose: function () {} }; },
    onDidChangeActiveTextEditor: function () { return { dispose: function () {} }; },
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

const 包 = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
let 问题 = 0;
function 查(条件, 说明) {
  console.log((条件 ? '通过：' : '不对：') + 说明);
  if (!条件) 问题++;
}

查(!!包.contributes.commands.length, '有命令表，共 ' + (包.contributes.commands ? 包.contributes.commands.length : 0) + ' 条');

const 激活 = 包.activationEvents || [];
查(激活.indexOf('onStartupFinished') >= 0, '激活事件里有 onStartupFinished（保证开机就加载）');
查(激活.indexOf('onLanguage:c') >= 0, '激活事件里有 onLanguage:c（保证打开 .c 就加载，悬停才会生效）');

const 键 = 包.contributes.keybindings || [];
查(键.length <= 2, '快捷键只有 ' + 键.length + ' 个（要求 1~2 个）');
键.forEach(function (k) { console.log('    ' + k.key + ' → ' + k.command); });

// 命令表里的每条命令，扩展里都要真的注册过
const 已注册 = [];
const 记录命令 = [];
const 记录悬停 = [];
假vscode.commands.registerCommand = function (名) { 记录命令.push(名); return { dispose: function () {} }; };
假vscode.languages.registerHoverProvider = function (选择器, 提供者) { 记录悬停.push({ 选择器: 选择器, 提供者: 提供者 }); return { dispose: function () {} }; };
require('../extension.js').activate({ subscriptions: [] });
记录命令.forEach(function (n) { 已注册.push(n); });

查(记录悬停.length === 1, '注册了 1 个悬停提供者');
if (记录悬停.length) {
  const p = 记录悬停[0].提供者;
  查(!!p && typeof p.provideHover === 'function',
    '悬停提供者是 { provideHover } 对象（不是裸函数；裸函数会让 VS Code 报 "provideHover is not a function"，悬停全灭）');
  const 选择器 = 记录悬停[0].选择器;
  查(Array.isArray(选择器) && 选择器.some(function (s) { return s.scheme === 'file' && /\{c,h/.test(s.pattern); }),
    '选择器覆盖 .c/.h 等文件');
}

包.contributes.commands.forEach(function (c) {
  查(已注册.indexOf(c.command) >= 0, '命令已实现：' + c.command + '（' + c.title + '）');
});

// 子菜单接线：每个 submenu 都要有自己的菜单分组，里面挂的命令都已注册
const 子菜单 = (包.contributes.submenus) || [];
const 菜单表 = (包.contributes.menus) || {};
查(子菜单.length >= 1, '注册了 ' + 子菜单.length + ' 个右键分组子菜单');
子菜单.forEach(function (sm) {
  const 项 = 菜单表[sm.id] || [];
  查(项.length >= 1, '子菜单「' + sm.label + '」下挂了 ' + 项.length + ' 条命令');
  项.forEach(function (m) {
    查(已注册.indexOf(m.command) >= 0, '子菜单命令已实现：' + m.command);
  });
});
// 悬停面板里的「点这里替换」是内部命令，不进命令面板，允许比清单多
const 内部命令 = ['zhTranslate.applyHover', 'zhTranslate.terminalSelection', 'zhTranslate.copyStatusTranslation'];
const 面板命令数 = 记录命令.filter(function (n) { return 内部命令.indexOf(n) < 0; }).length;
查(
  面板命令数 === 包.contributes.commands.length,
  '命令面板命令数一致：清单 ' + 包.contributes.commands.length + ' 条，代码 ' + 面板命令数 + ' 条（另有内部命令 ' + 记录命令.filter(function (n) { return 内部命令.indexOf(n) >= 0; }).join('、') + '）'
);

console.log('');
console.log(问题 === 0 ? '清单自检全部通过。' : '有 ' + 问题 + ' 项不对。');
process.exit(问题 === 0 ? 0 : 1);
