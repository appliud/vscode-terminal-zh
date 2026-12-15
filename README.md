# 终端报错中文翻译（terminal-error-zh）1.3.1

给你的 VS Code 装上"看英文的地方都变中文"的能力。C 语言专用（`.c/.h/.cc/.cpp/.cxx/.hpp/.hh/.hxx`）。

翻译链路：Google（`clients5.google.com`，本机实测不 429）→ 失败自动换 Bing → 都失败给出中文原因。
译文统一写到 **输出 → 中文翻译** 面板，英文一行、中文一行对照着看。

**选中即译（状态栏）**：鼠标在编辑器里拖选一段文字，不用右键、不用快捷键，译文自动出现在**底部状态栏**——选中中文显示英文，选中英文显示中文；鼠标悬停状态栏可看完整译文和原文，点一下状态栏就把译文复制到剪贴板。松开选择（点空白处）状态栏自动收起。

---

## 一、只有两个快捷键

| 快捷键 | 在哪儿按 | 干什么 |
| --- | --- | --- |
| `Ctrl+Alt+T` | 终端里 | 先用鼠标选中 gcc 报错，再按：自动复制、自动翻、出中英对照 |
| `Ctrl+Alt+Z` | 编辑器里 | **选中就翻**：选中中文 → 换成英文，选中英文 → 换成中文，方向自动判；<br>没选中 → 光标这行有波浪线就翻诊断，没有就翻剪贴板里的英文 |

其余功能全部走**右键分组子菜单**和**命令面板**（`Ctrl+Shift+P` 里搜"中文"或"译"），不占快捷键。右键先看到四个分组，鼠标点开再列具体功能：

| 右键分组 | 里面的功能 | 干什么 |
| --- | --- | --- |
| **选中文字翻译** | 选中就翻：中英互译一键走 | 跟 `Ctrl+Alt+Z` 一个效果，自动判方向并替换 |
| | 中译英：把选中的中文换成英文 | 强制走中文→英文 |
| | 英译中：把选中的英文换成中文 | 强制走英文→中文 |
| | 中英互译：自动判断方向再替换 | 同上，鼠标党用 |
| **中文变代码名** | 默认格式直接变变量名 | 「获取用户详细信息」→ `getUserDetails` |
| | 五种格式挑一个 | 弹小驼峰 / 大驼峰 / 下划线 / 全大写 / 脊柱 预览，挑一个替换 |
| **注释批量翻译** | 整文件注释翻成中文（自动备份 .bak） | 整个文件的 `//` 注释一次性变中文，先备份，Ctrl+Z 可撤 |
| **报错 / 剪贴板** | 翻光标处的报错/警告（波浪线） | 带级别、来源、错误码 |
| | 翻剪贴板里的英文 | 从哪儿复制的都行 |

> 命令面板（`Ctrl+Shift+P`）里仍能直接搜到每一条命令；「切换翻译源」只在命令面板，不进右键。

## 二、悬停（鼠标停上去就有，不用按键）

| 停在哪儿 | 弹出什么 |
| --- | --- |
| **已经选中的一段文字**（1.2.3 新增） | 中↔英互译：给出译文、原文，还有一行 `👉 点这里替换成中文/英文`，点一下就把选区换成译文 |
| 波浪线（clangd / cpptools 的报错警告） | `**警告** clangd -Wunused-variable` + 中文 + 英文原文 |
| `//` 行注释 | 中文 + 英文原文 |
| `/* ... */` 单行块注释 | 中文 + 英文原文 |
| **跨行的 `/* ... */` 块注释** | 停在任意一行都行；**逐行保留 `@brief/@param/@return` 这类标签**，只翻译标签后面的描述，按原行分行展示（标签加粗并附中文对照，参数名/取值保留原样） |
| 字符串 `"..."` 里的英文 | 中文 + 英文原文 |
| 普通代码 / 已经是中文的内容 | 不弹，不打扰 |

注意：只要还保持选中状态，悬停就优先走"选中互译"；想翻注释/字符串就先点一下空白处取消选中。

## 三、设置项（`zhTranslate.` 前缀，改完悬停立即生效，不用重启）

| 键 | 默认值 | 说明 |
| --- | --- | --- |
| `zhTranslate.engine` | `auto` | `auto` 先 Google 再 Bing；`google` / `bing` 只用某一个 |
| `zhTranslate.googleHost` | `clients5.google.com` | Google 链路域名，别轻易改 |
| `zhTranslate.googleMirror` | `""` | 填镜像域名救急，留空=不用 |
| `zhTranslate.bingHost` | `cn.bing.com` | Bing 域名 |
| `zhTranslate.targetLanguage` | `zh-CN` | 译文语言 |
| `zhTranslate.timeoutMs` | `15000` | 单次请求超时（毫秒） |
| `zhTranslate.hoverEnabled` | `true` | 悬停总开关 |
| `zhTranslate.namingStyle` | `camel` | 中文变量命名默认格式：`camel`/`pascal`/`snake`/`constant`/`kebab` |
| `zhTranslate.namingMaxWords` | `4` | 变量名最多几个单词，中文说得长就砍到这么多 |

## 四、故意的行为（知道这些就不会以为坏了）

1. **源码行不翻**。gcc 报错里的 `   6 | if (count = 0) {`、`      |   ^~~~` 这类代码行原样保留，只翻英文说明句。
2. **429 不刷屏**。被限流时中文提示一次，然后冷却 30 秒，冷却期悬停只显示一句"正在限流冷却"。
3. **批量翻只动 `//` 行注释**。`/* */` 块注释不批量动，因为压成一行会毁掉 Doxygen 的 `@param` 结构；要翻单块请用「选中文字翻译并替换」。
4. **批量翻之前一定备份**。同目录生成 `文件名.c.bak`（已有就 `.bak2`…`.bak5`）。
5. **变量名会清洗英文**。自动去掉 the/a/of/and/be 这类虚词、拆驼峰、去标点、相邻重复词去重、首字符不是字母就补 `n`、撞 C 关键字补 `_`。

## 五、自检（改完代码想确认没坏）

```powershell
Set-Location "D:\x\vscode-terminal-zh"
$env:Path = "C:\msys64\ucrt64\bin;" + $env:Path

node --check extension.js        # 语法
node _test\comment-test.js       # 注释解析：标签识别、前缀剥离、分行渲染（离线）
node _test\hover-test.js         # 悬停六场景（诊断/行注释/字符串/普通代码/已是中文/跨行块注释）
node _test\scan-test.js          # 注释扫描：字符串里的 // 不能被当成注释
node _test\naming-test.js        # 命名：离线五种格式 + 联网中文转英文
node _test\batch-test.js         # 批量翻注释：改完的文件交给 gcc -fsyntax-only 验证
node _test\terminal-test.js      # 终端命令两条路径
node test-translate.js _test\raw.txt   # 真实 gcc 报错 → 中文，行数是否一一对应
```

## 六、重新打包安装

```powershell
Set-Location "D:\x\vscode-terminal-zh"
npx --yes @vscode/vsce package --no-dependencies --allow-missing-repository
& "D:\app\Microsoft VS Code\bin\code.cmd" --install-extension .\terminal-error-zh-1.2.3.vsix --force
```

安装后**必须** `Ctrl+Shift+P` → `Developer: Reload Window`（重载窗口）才生效。
升版本后检查 `C:\Users\Heloy\.vscode\extensions\` 下只能有一个 `heloy-embedded.terminal-error-zh-*` 目录，多出来的旧版本要删掉，否则会弹两段悬停。

## 七、和另外两个翻译插件的关系

- `zhangguanghuicoder.translation-auto`（翻译(中英互译)）：能力被本扩展覆盖，可以卸。
- `intellsmi.comment-translate`（注释翻译）：悬停被本扩展接管（它的 `commentTranslate.hover.enabled` 已设 false）；它的 Markdown 沉浸式预览本扩展不做，想留就留着，互不干扰。
- `rcc6688899.chtmlCoder`（中文转变量名，96 种格式）：本扩展只做常用的 5 种，够用就不用装它。

## 八、已知限制

- 终端报错必须**手动选中**才能翻（VS Code 没有给扩展"读终端全部输出"的接口），这是所有插件的共同限制。
- 波浪线诊断只在有波浪线的字符上触发，光标偏一格就没反应；按 `Ctrl+Alt+Z`（不选中）可以容错到整行。
- 断网或用不了 Google 时，Bing 在本机是 205 令牌失败，等于没有备用源；这种情况只能配镜像。

## 九、悬停一个都不弹？查这两处

1. **扩展有没有加载**：`Ctrl+Shift+P` → `Output` → 打开"中文翻译"面板；再按一次 `Ctrl+Alt+Z`。面板有内容就说明扩展在跑。
2. **直接看错误日志**（最准）：
   ```powershell
   $d = (Get-ChildItem "C:\Users\Heloy\AppData\Roaming\Code\logs" -Directory | Sort-Object Name -Descending)[0].FullName
   Select-String -LiteralPath "$d\window1\exthost\exthost.log" -Pattern "terminal-error-zh|provideHover" | Select-Object -Last 20
   ```
   出现过 `this._provider.provideHover is not a function`，就是扩展把裸函数当悬停提供者注册了——1.2.2 已改成 `{ provideHover }` 对象，这是 1.2.0/1.2.1 悬停全灭的真正原因（裸函数在假 vscode 的单元测试里能跑，VS Code 里不行）。
3. **语言模式**：`Ctrl+Shift+P` → 更改语言模式，确认是 `C` 不是 `Plain Text`。

MIT License，作者 Heloy。
