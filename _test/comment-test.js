'use strict';
/* 注释解析自检：纯离线，不打翻译接口。
   覆盖：剥前缀、标签识别（含 [in] 修饰、参数名/取值）、续行、未知标签不误判、渲染分行。
   跑法：node _test\comment-test.js  */
const comment = require('../comment.js');

let 问题 = 0;
function 查(条件, 说明) {
  console.log((条件 ? '通过：' : '不对：') + 说明);
  if (!条件) 问题++;
}

const 样本 = [
  '/**',
  ' * @brief Wrong example: try to compute the table length inside a function.',
  ' * @param[in] table name table.',
  ' * @return Always 1 on x86-64 (8/8), not the real length.',
  ' * @retval 1 Whatever the table holds, this is the value.',
  ' * @warning Bad example: array parameter decays to a pointer.',
  ' * @note Writing sizeof(table) in one step is caught by a warning;',
  ' *       it is split into two steps here to let it compile.',
  ' */'
].join('\n');

const 行们 = comment.解析(样本);
查(行们.length === 9, '解析出 9 行（含首尾），实际 ' + 行们.length);

const brief = 行们[1];
查(brief.标签 === '@brief', '@brief 标签保留');
查(brief.描述.indexOf('Wrong example') >= 0, '@brief 描述被拆出');

const param = 行们[2];
查(param.标签 === '@param', '@param 标签保留');
查(param.修饰 === '[in]', '@param 的 [in] 修饰被保留');
查(param.名称 === 'table', '@param 的参数名 table 被保留');
查(param.描述 === 'name table.', '参数名之后的描述被拆出');

const ret = 行们[3];
查(ret.标签 === '@return' && ret.名称 === '', '@return 没有参数名');

const retval = 行们[4];
查(retval.标签 === '@retval', '@retval 标签保留');
查(retval.名称 === '1', '@retval 的取值 1 被保留');

const 续行 = 行们[7];
查(续行.标签 === '', 'note 的续行不带标签');
查(续行.描述.indexOf('split into two steps') >= 0, '续行描述完整保留');

// 未知标签不应被当成 Doxygen 标签
查(comment.拆标签('@foo bar baz') === null, '未知标签 @foo 不误判');

// 前缀剥离
查(comment.剥前缀('// hello world') === 'hello world', '双斜杠前缀剥掉');
查(comment.剥前缀('# 注释') === '注释', '井号前缀剥掉（预留 Python）');
查(comment.剥前缀(' * 文字') === '文字', '星号前缀剥掉');

// 渲染：标签加粗 + 中文对照 + 名称代码样式
const 渲染 = comment.渲染行(param, '名字表。');
查(渲染.indexOf('**@param**') >= 0, '渲染里标签加粗');
查(渲染.indexOf('（参数）') >= 0, '渲染里带中文对照');
查(渲染.indexOf('`table`') >= 0, '渲染里参数名用代码样式');
查(渲染.indexOf('名字表。') >= 0, '渲染里带上译文');

// 普通行渲染
const 普通 = comment.渲染行(续行, '这里拆两步，纯为让它编过。');
查(普通.indexOf('- 这里拆两步') === 0, '普通行按列表项渲染');

console.log('');
console.log(问题 === 0 ? '注释解析自检全部通过。' : '有 ' + 问题 + ' 项不对。');
process.exit(问题 === 0 ? 0 : 1);
