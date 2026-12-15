'use strict';
/*
 * 命名生成：纯本地字符串处理，不联网，方便自检（_test\naming-test.js）。
 * 输入是英文句子（已经由翻译链路把中文译成英文），输出五种常见命名。
 */

/** 冠词、介词、连词、be 动词：出现在变量名里全是噪音 */
const 停用词 = new Set([
  'a', 'an', 'the',
  'of', 'for', 'to', 'in', 'on', 'at', 'by', 'with', 'from', 'into', 'about',
  'and', 'or', 'but', 'that', 'which', 'who',
  'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'it', 'its', 'this', 'these', 'those',
  'you', 'your', 'we', 'our', 'they', 'their'
]);

/** C 关键字，撞上就没法当变量名 */
const 关键字 = new Set([
  'auto', 'break', 'case', 'char', 'const', 'continue', 'default', 'do', 'double',
  'else', 'enum', 'extern', 'float', 'for', 'goto', 'if', 'inline', 'int', 'long',
  'register', 'restrict', 'return', 'short', 'signed', 'sizeof', 'static', 'struct',
  'switch', 'typedef', 'union', 'unsigned', 'void', 'volatile', 'while',
  'bool', 'true', 'false', 'null', 'nullptr', 'class', 'new', 'delete', 'this',
  'template', 'typename', 'namespace', 'using', 'public', 'private', 'protected', 'virtual'
]);

/** 把英文句子拆成干净的单词数组：先拆驼峰，再去标点，再删停用词 */
function 拆词(英文) {
  const 原文 = String(英文 == null ? '' : 英文);
  const 拆驼峰 = 原文.replace(/([a-z0-9])([A-Z])/g, '$1 $2');
  const 去标点 = 拆驼峰.replace(/[^A-Za-z0-9]+/g, ' ');
  const 原词 = 去标点.split(' ').filter(function (w) { return w.length > 0; });
  const 干净 = [];
  for (let i = 0; i < 原词.length; i++) {
    const 小写 = 原词[i].toLowerCase();
    if (停用词.has(小写)) continue;
    if (干净.length && 干净[干净.length - 1].toLowerCase() === 小写) continue;
    干净.push(原词[i]);
  }
  // 整句都是停用词时别把结果清空
  return 干净.length ? 干净 : 原词;
}

function 首大写(词) {
  return 词.charAt(0).toUpperCase() + 词.slice(1).toLowerCase();
}

function 首小写(词) {
  return 词.charAt(0).toLowerCase() + 词.slice(1).toLowerCase();
}

/** 首字符不能是数字，撞上 C 关键字就补下划线 */
function 合法化(名字) {
  let 结果 = 名字;
  if (!/[A-Za-z_]/.test(结果.charAt(0))) 结果 = 'n' + 结果;
  if (关键字.has(结果.toLowerCase())) 结果 = 结果 + '_';
  return 结果;
}

/**
 * 生成五种命名。返回 {camel, pascal, snake, constant, kebab, 词}
 * 选项：{ 最多词: 4 }
 */
function 生成(英文, 选项) {
  const 最多词 = (选项 && 选项.最多词) || 4;
  let 词 = 拆词(英文);
  if (!词.length) return null;
  if (词.length > 最多词) 词 = 词.slice(0, 最多词);

  const camel = 词.map(function (w, i) { return i === 0 ? 首小写(w) : 首大写(w); }).join('');
  const pascal = 词.map(首大写).join('');
  const snake = 词.map(function (w) { return w.toLowerCase(); }).join('_');
  const constant = 词.map(function (w) { return w.toUpperCase(); }).join('_');
  const kebab = 词.map(function (w) { return w.toLowerCase(); }).join('-');

  return {
    camel: 合法化(camel),
    pascal: 合法化(pascal),
    snake: 合法化(snake),
    constant: 合法化(constant),
    kebab: 合法化(kebab),
    词: 词
  };
}

/** 输入是不是已经是一个英文标识符（没有中文、能当标识符用） */
function 是英文标识符(文本) {
  return /^[A-Za-z_][A-Za-z0-9_\-]*$/.test(String(文本 == null ? '' : 文本).trim());
}

module.exports = {
  生成: 生成,
  拆词: 拆词,
  是英文标识符: 是英文标识符
};
