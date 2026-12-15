'use strict';
/*
 * 注释解析与美化：不依赖 vscode，纯函数，可在 node 里直接自检（见 _test/comment-test.js）。
 *
 * 职责：
 *   1. 把一段注释文本（外层块注释定界符已剥掉）按行拆开，剥离每行的注释前缀（星号、双斜杠、井号）；
 *   2. 识别 Doxygen / Javadoc 标签（@brief、@param、@return …），标签本身保留不翻，
 *      只翻译标签后面的描述文字；
 *   3. 输出结构化的行，交给 extension.js 逐行翻译、再按原行结构分行展示。
 *
 * 想支持别的语言注释时，只动下面两张表：
 *   · 前缀规则表：新增该语言的行前缀（Python 的井号、Python 文档串等）；
 *   · 标签表：新增该语言文档风格用到的标签名。
 * 解析流程本身与具体语言无关。
 */

/** Doxygen / Javadoc 标签表。标签本身不翻译，只翻它后面的描述。新增标签直接往里加。 */
const 标签表 = [
  'brief', 'param', 'tparam', 'return', 'returns', 'retval', 'warning', 'note',
  'see', 'sa', 'deprecated', 'todo', 'exception', 'throw', 'throws', 'author',
  'date', 'version', 'invariant', 'pre', 'post', 'remark', 'remarks', 'copyright',
  'bug', 'test', 'file', 'def', 'var', 'type', 'struct', 'enum', 'fn', 'property'
];

/** 标签 → 中文对照（只在悬停展示时括号里补一份，方便看不懂英文的人） */
const 标签中文 = {
  brief: '简介', param: '参数', tparam: '模板参数', return: '返回值', returns: '返回值',
  retval: '返回值', warning: '警告', note: '备注', see: '参见', sa: '参见',
  deprecated: '已废弃', todo: '待办', exception: '异常', throw: '抛出', throws: '抛出',
  author: '作者', date: '日期', version: '版本', invariant: '不变量', pre: '前置条件',
  post: '后置条件', remark: '备注', remarks: '备注', copyright: '版权', bug: '缺陷',
  test: '测试', file: '文件', fn: '函数', var: '变量', type: '类型', struct: '结构体',
  enum: '枚举', property: '属性'
};

/**
 * 行前缀规则表：按顺序匹配，命中就剥掉。
 * 目前覆盖 C/C++/JS/Java 的块注释星号、行注释双斜杠；以后加 Python # 等直接加一行。
 */
const 前缀规则 = [
  /^\s*\*\s?/,   // 块注释续行： * 文字
  /^\s*\/\/\s?/, // 行注释： // 文字
  /^\s*#\s?/     // Python / Shell 行注释（预留）
];

/** 剥掉一行开头的注释前缀和多余空白，返回注释正文 */
function 剥前缀(行) {
  let 正文 = 行;
  for (let i = 0; i < 前缀规则.length; i++) {
    const 命中 = 前缀规则[i].exec(正文);
    if (命中) {
      正文 = 正文.slice(命中[0].length);
      break;
    }
  }
  return 正文.trim();
}

/** 会带「名称/取值」的标签：只有这些才把标签后第一个标识符或数字保留为名称，其余标签不提取 */
const 带名称标签 = ['param', 'tparam', 'retval', 'property'];

/**
 * 拆一行里的标签。命中返回 { 标签, 标签名, 修饰, 名称, 描述 }；不是标签行返回 null。
 * 例：@param[in] table 名字表。
 *   → 标签 '@param'，标签名 'param'，修饰 '[in]'，名称 'table'，描述 '名字表。'
 */
function 拆标签(行) {
  const 命中 = /^\s*@([A-Za-z][A-Za-z0-9_]*)\b(.*)$/.exec(行);
  if (!命中) return null;
  const 名 = 命中[1].toLowerCase();
  if (标签表.indexOf(名) < 0) return null;

  let 剩余 = 命中[2] || '';
  const 修饰命中 = /^\s*\[\s*(in,out|in|out|optional)\s*\]/.exec(剩余);
  let 修饰 = '';
  if (修饰命中) {
    修饰 = 修饰命中[0].trim();
    剩余 = 剩余.slice(修饰命中[0].length);
  }

  // 只有 param/tparam/retval/property 这类标签才把第一个标识符或数字当作名称/取值保留（不翻）
  let 名称 = '';
  if (带名称标签.indexOf(名) >= 0) {
    const 名称命中 = /^\s*([A-Za-z_][A-Za-z0-9_]*|\d+)/.exec(剩余);
    if (名称命中) {
      名称 = 名称命中[1];
      剩余 = 剩余.slice(名称命中[0].length);
    }
  }

  return {
    标签: '@' + 名,
    标签名: 名,
    修饰: 修饰,
    名称: 名称,
    描述: 剩余.trim()
  };
}

/**
 * 解析整段注释。
 * @param {string} 原文 块注释去掉外层定界符后的文本，可含换行
 * @returns {Array<{原始行, 正文, 标签, 标签名, 修饰, 名称, 描述}>}
 *   每个元素对应原注释的一行；空行也保留，方便按行对齐翻译结果。
 */
function 解析(原文) {
  const 行们 = String(原文 == null ? '' : 原文).split('\n');
  return 行们.map(function (原始行) {
    const 正文 = 剥前缀(原始行);
    if (!正文) return { 原始行: 原始行, 正文: '', 标签: '', 标签名: '', 修饰: '', 名称: '', 描述: '' };
    const 标签 = 拆标签(正文);
    if (标签) {
      return {
        原始行: 原始行,
        正文: 正文,
        标签: 标签.标签,
        标签名: 标签.标签名,
        修饰: 标签.修饰,
        名称: 标签.名称,
        描述: 标签.描述
      };
    }
    return { 原始行: 原始行, 正文: 正文, 标签: '', 标签名: '', 修饰: '', 名称: '', 描述: 正文 };
  });
}

/** 这一行有没有值得翻的英文（标签、修饰、名称不算） */
function 行有英文(行) {
  return /[A-Za-z]{2,}/.test(行.描述 || '');
}

/** 这一行是否已经是中文 */
function 行已是中文(行) {
  const 文本 = 行.描述 || '';
  const 汉字 = (文本.match(/[\u4e00-\u9fa5]/g) || []).length;
  const 字母 = (文本.match(/[A-Za-z]/g) || []).length;
  return 汉字 >= 2 && 汉字 > 字母;
}

/**
 * 把翻译回的描述按行拼回 Markdown 展示行。
 * @param {object} 行 解析出的单行
 * @param {string} 译文 这一行描述对应的中文译文（可能为空）
 * @returns {string} Markdown 片段，标签加粗、中文对照、名称用代码样式
 */
function 渲染行(行, 译文) {
  const 描述 = (译文 || 行.描述 || '').trim();
  if (行.标签) {
    const 中文对照 = 标签中文[行.标签名] ? '（' + 标签中文[行.标签名] + '）' : '';
    const 片段 = ['**' + 行.标签 + '**' + 中文对照];
    if (行.修饰) 片段.push('`' + 行.修饰 + '`');
    if (行.名称) 片段.push('`' + 行.名称 + '`');
    if (描述) 片段.push(描述);
    return '- ' + 片段.join(' ');
  }
  return 描述 ? '- ' + 描述 : '';
}

module.exports = {
  解析: 解析,
  剥前缀: 剥前缀,
  拆标签: 拆标签,
  行有英文: 行有英文,
  行已是中文: 行已是中文,
  渲染行: 渲染行,
  标签中文: 标签中文
};
