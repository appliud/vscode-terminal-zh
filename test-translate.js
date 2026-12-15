'use strict';
/* 自检脚本：node test-translate.js <装着英文报错的文本文件> */
const fs = require('fs');
const core = require('./translate');

async function main() {
  const 文件 = process.argv[2];
  if (!文件) {
    console.log('用法：node test-translate.js 报错文本文件');
    process.exit(2);
  }
  const 文本 = fs.readFileSync(文件, 'utf8').trim();
  console.log('原文行数 =', 文本.split('\n').length);
  const 结果 = await core.翻译(文本, { engine: 'auto' });
  console.log('用的翻译源 =', 结果.源);
  console.log('----------------- 中文 ----------------');
  console.log(结果.译文);
  const 原行 = 文本.split('\n');
  const 译行 = 结果.译文.split('\n');
  console.log('----------------- 对照检查 ----------------');
  console.log('原文行数 =', 原行.length, ' 译文行数 =', 译行.length, 原行.length === 译行.length ? '（行数一致，可逐行对照）' : '（行数不一致，走整段输出）');
}

main().catch(function (e) {
  console.error('翻译失败：', e.message);
  process.exit(1);
});
