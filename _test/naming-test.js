'use strict';
/* 变量命名自检：先离线测纯函数，再联网测「中文→英文→五种命名」。
   跑法：node _test\naming-test.js  */
const naming = require('../naming');
const core = require('../translate');

function 打印(英文, 五种) {
  console.log('英文句子：' + 英文);
  console.log('  单词：' + 五种.词.join(' / '));
  console.log('  小驼峰：' + 五种.camel);
  console.log('  大驼峰：' + 五种.pascal);
  console.log('  下划线：' + 五种.snake);
  console.log('  全大写：' + 五种.constant);
  console.log('  脊柱　：' + 五种.kebab);
  console.log('');
}

async function main() {
  console.log('======== 第一部分：离线，纯字符串处理 ========');
  const 样本 = [
    'Get a list of user details',
    'calculate the table length of the array',
    'unused parameter x',
    'the',
    '3d point',
    'return'
  ];
  for (let i = 0; i < 样本.length; i++) {
    打印(样本[i], naming.生成(样本[i], { 最多词: 4 }));
  }
  console.log('最多 2 个词时：' + naming.生成('calculate the table length of the array', { 最多词: 2 }).camel);
  console.log('');

  console.log('======== 第二部分：联网，中文 → 英文 → 命名 ========');
  const 配置 = {
    engine: 'auto',
    googleHost: 'clients5.google.com',
    googleMirror: '',
    bingHost: 'cn.bing.com',
    targetLanguage: 'zh-CN',
    timeoutMs: 15000,
    fromLanguage: 'zh-CN'
  };
  const 中文样本 = ['获取用户详细信息列表', '计算数组表长', '删除节点'];
  for (let i = 0; i < 中文样本.length; i++) {
    const 英 = await core.翻成英文(中文样本[i], 配置);
    打印(中文样本[i] + '  →  ' + 英.译文 + '  （源：' + 英.源 + '）', naming.生成(英.译文, { 最多词: 4 }));
  }
}

main().catch(function (e) {
  console.error('自检失败：', e.message);
  process.exit(1);
});
