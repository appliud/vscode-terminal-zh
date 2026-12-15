'use strict';
/*
 * 翻译核心：不依赖 vscode 模块，可以在纯 node 里跑自检（见 test-translate.js）。
 * 三个源：
 *   1) Google dict-chrome-ex  —— 本机实测稳定，不用 key，不返回 429
 *   2) Google gtx            —— 老接口，偶发 429，做第二备选
 *   3) Bing ttranslatev3     —— 需要 IG 令牌，做第三备选
 */

const https = require('https');
const http = require('http');

const 默认超时 = 15000;

/** 发一个 HTTP 请求，不抛异常，统一返回 {status, body}。网络错误才抛。 */
function 请求(url, options, timeoutMs) {
  const opt = options || {};
  const 超时 = timeoutMs || 默认超时;
  return new Promise(function (resolve, reject) {
    let u;
    try {
      u = new URL(url);
    } catch (e) {
      reject(new Error('翻译地址写错了：' + url));
      return;
    }
    const lib = u.protocol === 'http:' ? http : https;
    const req = lib.request(
      {
        hostname: u.hostname,
        port: u.port || (u.protocol === 'http:' ? 80 : 443),
        path: u.pathname + u.search,
        method: opt.method || 'GET',
        headers: Object.assign(
          {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
            Accept: '*/*'
          },
          opt.headers || {}
        )
      },
      function (res) {
        let buf = '';
        res.setEncoding('utf8');
        res.on('data', function (d) {
          buf += d;
        });
        res.on('end', function () {
          resolve({ status: res.statusCode, body: buf });
        });
      }
    );
    req.on('error', function (e) {
      reject(new Error('连不上翻译服务器：' + e.message));
    });
    req.setTimeout(超时, function () {
      req.destroy(new Error('请求超时（' + 超时 + ' 毫秒）'));
    });
    if (opt.body) {
      req.write(opt.body);
    }
    req.end();
  });
}

/** 把 HTTP 状态码翻译成人话 */
function 状态码说明(status) {
  if (status === 429) {
    return '翻译接口被限流了（429），等 30 秒再试；或者把设置里的 zhTranslate.engine 换成 bing';
  }
  if (status === 403) {
    return '翻译接口拒绝访问（403），可能是网络被拦';
  }
  if (status === 404) {
    return '翻译接口地址不对（404），检查 zhTranslate.googleHost';
  }
  if (status >= 500) {
    return '翻译服务器自己出错（' + status + '），稍后再试';
  }
  return '翻译接口返回了异常状态码 ' + status;
}

/** Google dict-chrome-ex：返回 ["整段译文"] 或 ["段1","段2"] */
async function 谷歌直连(文本, cfg) {
  const host = cfg.googleMirror || cfg.googleHost || 'clients5.google.com';
  const url =
    'https://' +
    host +
    '/translate_a/t?client=dict-chrome-ex&sl=' +
    encodeURIComponent(cfg.fromLanguage || 'en') +
    '&tl=' +
    encodeURIComponent(cfg.targetLanguage || 'zh-CN') +
    '&q=' +
    encodeURIComponent(文本);
  const r = await 请求(url, {}, cfg.timeoutMs);
  if (r.status !== 200) throw new Error(状态码说明(r.status));
  let j;
  try {
    j = JSON.parse(r.body);
  } catch (e) {
    throw new Error('Google 返回的内容不是翻译结果（可能被网络拦截）');
  }
  if (Array.isArray(j)) {
    if (j.length && typeof j[0] === 'string') return j.join('');
    if (j.length && Array.isArray(j[0])) return j.map(function (x) { return x[0]; }).join('');
  }
  if (j && Array.isArray(j.sentences)) {
    return j.sentences.map(function (s) { return s.trans || ''; }).join('');
  }
  throw new Error('Google 返回的结构看不懂，解析失败');
}

/** Google gtx 老接口 */
async function 谷歌老接口(文本, cfg) {
  const host = cfg.googleMirror || 'translate.googleapis.com';
  const url =
    'https://' +
    host +
    '/translate_a/single?client=gtx&sl=' +
    encodeURIComponent(cfg.fromLanguage || 'en') +
    '&tl=' +
    encodeURIComponent(cfg.targetLanguage || 'zh-CN') +
    '&dt=t&q=' +
    encodeURIComponent(文本);
  const r = await 请求(url, {}, cfg.timeoutMs);
  if (r.status !== 200) throw new Error(状态码说明(r.status));
  let j;
  try {
    j = JSON.parse(r.body);
  } catch (e) {
    throw new Error('Google 老接口返回的不是翻译结果');
  }
  if (j && Array.isArray(j[0])) {
    return j[0]
      .map(function (x) { return Array.isArray(x) ? x[0] : ''; })
      .join('');
  }
  throw new Error('Google 老接口返回的结构看不懂，解析失败');
}

/** Bing：先从翻译页抠 IG 令牌，再 POST ttranslatev3 */
async function 必应(文本, cfg) {
  const host = cfg.bingHost || 'cn.bing.com';
  const 页 = await 请求('https://' + host + '/translator', {}, cfg.timeoutMs);
  if (页.status !== 200) throw new Error('Bing 翻译页打不开（' + 状态码说明(页.status) + '）');
  const m = /IG:"([^"]+)"/.exec(页.body);
  if (!m) throw new Error('Bing 翻译页里抠不到 IG 令牌，这个域名可能改版了');
  const ig = m[1];
  const 目标 = cfg.targetLanguage === 'zh-CN' ? 'zh-Hans' : cfg.targetLanguage || 'zh-Hans';
  const 源 = cfg.fromLanguage === 'zh-CN' ? 'zh-Hans' : cfg.fromLanguage || 'en';
  const body =
    'fromLang=' + encodeURIComponent(源) +
    '&to=' + encodeURIComponent(目标) +
    '&text=' +
    encodeURIComponent(文本) +
    '&token=&key=123456';
  const r = await 请求(
    'https://' + host + '/ttranslatev3?isVertical=1&IG=' + ig + '&IID=translator.5028.1',
    {
      method: 'POST',
      body: body,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: 'https://' + host + '/translator'
      }
    },
    cfg.timeoutMs
  );
  if (r.status !== 200) throw new Error('Bing 返回 ' + 状态码说明(r.status));
  let j;
  try {
    j = JSON.parse(r.body);
  } catch (e) {
    throw new Error('Bing 返回的不是翻译结果');
  }
  if (j && Array.isArray(j.translations) && j.translations.length) {
    return j.translations.map(function (t) { return t.text || ''; }).join('');
  }
  if (j && j.statusCode === 205) {
    throw new Error('Bing 令牌校验失败（205），这个网络下 Bing 用不了');
  }
  throw new Error('Bing 没给出译文' + (j && j.statusCode ? '（状态码 ' + j.statusCode + '）' : ''));
}

/** 按行切块，每块不超过 limit 个字符，保证行不会被切断 */
function 切块(文本, limit) {
  const 行 = 文本.split('\n');
  const 块 = [];
  let 当前 = '';
  for (let i = 0; i < 行.length; i++) {
    const 下一行 = 行[i];
    if (当前 && 当前.length + 下一行.length + 1 > limit) {
      块.push(当前);
      当前 = 下一行;
    } else {
      当前 = 当前 ? 当前 + '\n' + 下一行 : 下一行;
    }
  }
  if (当前) 块.push(当前);
  return 块.length ? 块 : [文本];
}

/** gcc 报错里带行号与源码的上下文行，这些行不能翻，翻了会把代码弄乱 */
function 是源码行(行) {
  if (/^\s*\d+\s*\|/.test(行)) return true;
  if (/^\s*\|/.test(行)) return true;
  return false;
}

/** 把一段纯英文行翻成中文行，保证行数与原文一致 */
async function 翻一段行(段行, 函数, cfg) {
  const 块们 = 切块(段行.join('\n'), 1800);
  const 译块 = [];
  for (let i = 0; i < 块们.length; i++) {
    译块.push(await 函数(块们[i], cfg));
  }
  const 译行 = 译块.join('\n').split('\n');
  if (译行.length === 段行.length) return 译行;
  const 结果 = [译行.join(' ')];
  for (let i = 1; i < 段行.length; i++) 结果.push('');
  return 结果;
}

/** 整段文字按源翻译，源码行原样保留 */
async function 用源翻全文(原文, 函数, cfg) {
  const 行 = 原文.split('\n');
  const 输出 = [];
  let i = 0;
  while (i < 行.length) {
    if (是源码行(行[i])) {
      输出.push(行[i]);
      i++;
      continue;
    }
    let j = i;
    while (j < 行.length && !是源码行(行[j])) j++;
    const 译行 = await 翻一段行(行.slice(i, j), 函数, cfg);
    for (let k = 0; k < 译行.length; k++) 输出.push(译行[k]);
    i = j;
  }
  return 输出.join('\n');
}

const 缓存 = new Map();
const 缓存上限 = 200;

/** 同一段文字翻过就别再打接口，省 429 的命中率 */
function 记缓存(key, value) {
  缓存.set(key, value);
  if (缓存.size > 缓存上限) {
    const 最老的 = 缓存.keys().next().value;
    缓存.delete(最老的);
  }
}

/**
 * 按配置挑源翻译。返回 {译文, 源, 失败记录}
 * engine: auto | google | bing
 */
async function 翻译(文本, cfg) {
  const 配置 = Object.assign(
    { engine: 'auto', googleHost: 'clients5.google.com', googleMirror: '', bingHost: 'cn.bing.com', targetLanguage: 'zh-CN', fromLanguage: 'en', timeoutMs: 默认超时 },
    cfg || {}
  );
  const 原文 = String(文本 == null ? '' : 文本);
  if (!原文.trim()) throw new Error('没有可翻译的内容');

  const 缓存键 = 配置.engine + '|' + 配置.fromLanguage + '>' + 配置.targetLanguage + '|' + 原文;
  if (缓存.has(缓存键)) {
    return { 译文: 缓存.get(缓存键), 源: '缓存' };
  }

  const 源表 = [];
  if (配置.engine === 'google') {
    源表.push(['Google', 谷歌直连]);
  } else if (配置.engine === 'bing') {
    源表.push(['Bing', 必应]);
  } else {
    源表.push(['Google', 谷歌直连]);
    源表.push(['Google 老接口', 谷歌老接口]);
    源表.push(['Bing', 必应]);
  }

  const 失败记录 = [];
  for (let s = 0; s < 源表.length; s++) {
    const 名字 = 源表[s][0];
    const 函数 = 源表[s][1];
    try {
      const 译文 = await 用源翻全文(原文, 函数, 配置);
      if (!译文 || !译文.trim()) throw new Error('这个源返回了空译文');
      记缓存(缓存键, 译文);
      return { 译文: 译文, 源: 名字, 失败记录: 失败记录 };
    } catch (e) {
      失败记录.push(名字 + '：' + (e && e.message ? e.message : String(e)));
    }
  }
  const 汇总 = new Error(
    '翻译没成功（试了 ' + 源表.length + ' 个源）：\n' + 失败记录.join('\n') + '\n\n可能是网络断了，或者需要配镜像。'
  );
  汇总.失败记录 = 失败记录;
  throw 汇总;
}

/** 翻成中文（英文 → 中文），命令与悬停都用它 */
function 翻成中文(文本, cfg) {
  return 翻译(文本, Object.assign({}, cfg || {}, { fromLanguage: 'en', targetLanguage: 'zh-CN' }));
}

/** 翻成英文（中文 → 英文），中文变量命名用 */
function 翻成英文(文本, cfg) {
  return 翻译(文本, Object.assign({}, cfg || {}, { fromLanguage: 'zh-CN', targetLanguage: 'en' }));
}

module.exports = {
  翻译: 翻译,
  翻成中文: 翻成中文,
  翻成英文: 翻成英文,
  切块: 切块,
  谷歌直连: 谷歌直连,
  谷歌老接口: 谷歌老接口,
  必应: 必应
};
