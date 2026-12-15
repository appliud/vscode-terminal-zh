# 二次开发说明

面向想接手、改这个扩展的人。环境：Windows + VS Code，Node.js 跑自检，gcc 仅用于批量注释用例的编译验证。

## 一、这个扩展做什么

给看不懂英文的开发者用的 VS Code 扩展：把 C/C++ 注释、字符串、波浪线报错、终端里的 gcc 报错翻成中文；选中文字中英互译；中文一键转代码变量名；整文件注释批量翻译（自动备份）。

- 扩展 ID：`<publisher>.terminal-error-zh`（`publisher` 以 `package.json` 为准）
- 翻译方向：英→中为主，中→英用于变量命名和互译
- 不注册第三方账号，翻译走免费公开接口

## 二、文件地图

| 文件 | 职责 |
| --- | --- |
| `extension.js` | VS Code 侧逻辑：输出面板、命令注册、悬停提供者、C 注释扫描、批量替换、备份、状态栏实时翻译 |
| `translate.js` | 翻译核心，**不依赖 vscode**，可单独用 node 跑：请求封装、Google 直连/老接口、Bing、切块、源码行识别、200 条缓存、统一 `翻译()` 入口 |
| `comment.js` | 注释解析与美化，**不依赖 vscode**：剥行前缀、识别 Doxygen/Javadoc 标签、保留标签与参数名、只翻描述、生成分行 Markdown；前缀表/标签表可扩展到其他语言 |
| `naming.js` | 纯本地命名生成：拆驼峰、删停用词、去标点、相邻去重、合法化（首字符补 `n`、撞关键字补 `_`）、输出 camel/pascal/snake/constant/kebab |
| `package.json` | 清单：命令、快捷键、右键子菜单、设置项、激活事件 |
| `_test/` | 假 vscode 模块下的自检脚本与样本，不需要真 VS Code |
| `test-translate.js` | 用真实 gcc 报错文本验证译文行数一一对应 |

## 三、翻译链路（本机实测结论，改动前先看）

唯一稳定可用：

```
https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=<src>&tl=<dst>&q=<urlencode>
```

返回 JSON 字符串数组，`j[0]` 是整段译文，多行 `\n` 保留；英→中、中→英都通；单次约 480–820 ms。

已验证不可用：

| 接口 | 结果 |
| --- | --- |
| `translate.google.com` / `translate.googleapis.com` / `clients5` 的 `/translate_a/single?client=gtx` | 429，换域名救不了，是路径级限流 |
| `cn.bing.com/translator` 抠 IG 再 POST `ttranslatev3` | 令牌校验失败（205） |
| `api.mymemory.translated.net` | 429 |
| 腾讯 `transmart.qq.com` | TLS 握手被拦 |
| B 站翻译接口 | 405 |

链路顺序：Google（clients5）→ Google 老接口 → Bing；设置里的镜像域名是网络被拦时的后门。

## 四、关键设计约定

- **源码行不翻**：gcc 输出里带行号、`|`、 caret 的上下文行原样保留，只翻英文说明句。
- **429 只提示一次**：限流后冷却 30 秒，冷却期不刷屏。
- **批量翻只动 `//` 行注释**：`/* */` 块注释不批量改写，避免压坏 Doxygen 的 `@param` 结构；要翻单块用选中替换。
- **批量翻前一定备份**：同目录生成 `.bak`，已存在则 `.bak2`…`.bak5`。
- **变量名清洗**：删虚词、拆驼峰、去标点、相邻重复词去重、默认最多 4 词、首字符非字母补 `n`、撞 C 关键字补 `_`。
- **悬停优先级**：已选中文字 > 波浪线诊断 > 跨行块注释 > 行注释/单行块注释 > 字符串 > 不弹。
- **状态栏实时翻译**：监听选区变化，防抖 350ms，按序号丢弃过期请求；空选区/纯代码隐藏。

## 五、自检

```powershell
node --check extension.js
node _test\manifest-test.js    # 清单：激活事件、快捷键个数、悬停提供者对象、命令一一对应、子菜单接线
node _test\comment-test.js     # 注释解析：标签识别、前缀剥离、分行渲染（离线）
node _test\hover-test.js       # 悬停七场景
node _test\scan-test.js        # C 注释扫描：字符串里的 // 不能被当注释
node _test\naming-test.js       # 命名：离线五种格式 + 联网中文转英文
node _test\batch-test.js       # 批量翻注释后交 gcc -fsyntax-only 验证
node _test\terminal-test.js    # 终端命令两条路径
node test-translate.js _test\raw.txt
```

自检脚本用"假 vscode 模块"跑，不需要真 VS Code；但假模块测不出真实 API 契约错误，`manifest-test.js` 专门断言了悬停提供者必须是 `{ provideHover }` 对象。

## 六、踩过的坑（按顺序，都是实证）

1. **429 换域名无效**，只有换接口路径有效（`translate_a/single` → `translate_a/t?client=dict-chrome-ex`）。
2. 翻译插件的镜像配置只能换域名、改不了路径，对路径级 429 无效。
3. 有的第三方插件悬停开关只在扩展启动时读一次；本扩展 `hoverEnabled` 每次悬停重读。
4. gcc 输出到文件时（locale 为 C）会把非 ASCII 标识符写成 `\U00008868`，造测试样本要用英文标识符。
5. 直接改别人扩展的 `dist/extension.js` 会被完整性校验标坏；要自己打包。
6. **`registerHoverProvider(选择器, 裸函数)` 不合法**：VS Code 内部只调 `this._provider.provideHover`，裸函数会导致悬停全部静默失效；必须传 `{ provideHover: 函数 }` 对象。这个错误在假 vscode 单测里测不出来。
7. **`activationEvents` 只写 `onCommand` 时扩展不加载**，注册不了悬停；必须加 `onStartupFinished` 和对应语言激活事件。
8. 同一扩展装了两个版本目录会同时激活，悬停弹两段；升级后只保留一个版本目录。
9. 定位悬停问题最快是看扩展宿主日志里的 `provideHover` 报错。

## 七、打包与本地安装

```powershell
npx --yes @vscode/vsce package --no-dependencies --allow-missing-repository
code --install-Extension .\terminal-error-zh-<版本>.vsix --force
```

安装后需要 `Developer: Reload Window` 重载窗口。

## 八、有意不做

- 变量名/函数名悬停翻译（怕把代码读成乱码）。
- 96 种命名格式，只保留常用 5 种。
- 批量改写 `/* */` 块注释并保持 Doxygen 行结构。
- 预热缓存（打开文件后台提前翻注释）。
