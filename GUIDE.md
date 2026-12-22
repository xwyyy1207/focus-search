# Focus Search 使用指南

**只用搜索、专注模式和划词查馆藏，完成第 1 节就可以了。** 要把 EPUB 转成 PDF，请在 Windows 电脑上继续完成第 2 节。本指南适用于从 GitHub 下载并在 Chrome 中加载的版本。

## 1　把插件装进 Chrome

1. [下载最新版 ZIP](https://github.com/xwyyy1207/focus-search/archive/refs/heads/main.zip)，右键选择“全部解压”。解压后把文件夹放在准备长期保留的位置。
2. 在 Chrome 地址栏输入 `chrome://extensions/`，回车，打开右上角的“开发者模式”。
3. 点击“加载已解压的扩展程序”。选中能直接看到 `manifest.json`、`newtab` 和 `helper` 的那层文件夹。若打开后只看到另一个同名文件夹，就再进入一层。
4. 新开一个标签页，看到 Focus Search 即安装成功。若 Chrome 询问是否保留新标签页，按自己的偏好确认。

**试一次馆藏检索。** 在新标签页选择“北大图书馆”，选择“馆藏目录”，输入“乡土中国”并回车。检索结果由图书馆提供，访问部分资源可能需要校园身份。

**试一次划词。** 刷新已打开的知乎、小红书或 B 站页面，用鼠标选中正文里的书名，点击“北大馆藏”。其他普通网页可在 Chrome 的拼图图标中打开 Focus Search，选择“仅在当前页启用”。按 Esc 收起浮条。专注模式也在这个弹窗中按平台开关。

## 2　安装文件助手（Windows，首次配置）

EPUB 转 PDF 在电脑上完成，不用注册 MinerU，也不用填写 Token。下面以个人 Windows 电脑和 Chrome 为例。公共机房请先联系管理员。

1. 在文件资源管理器打开第 1 节中加载的目录。单击地址栏，输入 `powershell`，按回车。
2. 输入 `python --version`。推荐使用 Python 3.11 或 3.12。如果提示找不到命令，可从 [Python 官网](https://www.python.org/downloads/windows/) 安装，安装时勾选将 Python 加入 PATH，随后重新打开 PowerShell。
3. 逐行运行下面的命令。第一行在当前用户目录建立独立环境。第二行需要联网下载依赖。最后两行让安装脚本使用这个环境，只影响当前窗口的 PATH。

```powershell
python -m venv "$env:LOCALAPPDATA\FocusSearch\venv"
& "$env:LOCALAPPDATA\FocusSearch\venv\Scripts\python.exe" -m pip install requests pywin32 pypdf Markdown PyMuPDF Pillow
$env:Path = "$env:LOCALAPPDATA\FocusSearch\venv\Scripts;$env:Path"
.\helper\install.ps1
```

4. 确认没有红色报错，且最后显示 `Registered com.focussearch.mineru for ...`。回到 `chrome://extensions/`，点击 Focus Search 的重新加载按钮，再新开标签页。若电脑策略禁止运行脚本，请联系管理员，不要关闭系统安全策略。

安装脚本会在当前用户的 `%LOCALAPPDATA%\FocusSearch` 下创建启动和配置文件，并在当前用户的 Chrome Native Messaging 注册表项登记助手。它仍会从原来的插件目录读取程序，所以请保留该目录。

## 3　把第一本 EPUB 转成 PDF

1. 先用一本可以正常打开、没有加密的小型 EPUB 测试。把文件拖入 Focus Search 新标签页，或输入 `/md` 后按回车选择文件。
2. 选择“转 PDF”，点击“开始转换”。转换期间保留这个标签页。
3. 完成后点“打开下载位置”，也可以按 Ctrl+J 查看 Chrome 下载记录。打开 PDF，检查首尾正文。电子书会重新分页，页数和原阅读器显示可能不同。

**其他用途。** 合并 PDF 时一次选中至少两份 PDF，用上下箭头调整顺序，再选“合并 PDF”。从文字版 PDF 提取正文可选“快速提取文字”。扫描版可选择 MinerU 云端解析，需使用自己的 Token，并会上传文档。选择 AI 网页可能上传 Markdown。如果网页打开但没有附件，返回插件点“打开 Markdown 文件夹”，手动拖入生成的文件，无需重新转换。

音视频、OCR 等功能需要额外工具，详见 [README](README.md)。安装上面的基础依赖不会自动安装所有引擎。

## 4　从旧版更新

- **下载 ZIP 的用户**　先备份原插件目录。下载新版并解压，把含 manifest.json 的目录里的文件复制到原目录，确认替换同名文件。不要把整个新目录套进旧目录。回到 Chrome 重新加载，确认版本为 0.4.13 或更高。
- **用 Git 安装的用户**　在没有未保存更改的仓库中运行 `git pull --ff-only`，随后重新加载插件。
- **移动过文件夹的用户**　重新加载新目录并在该目录按第 2 节重新注册助手。原位置未变且依赖齐全时，此次修复通常无需重新安装助手。

## 5　遇到问题时

| 看到的现象 | 先做什么 |
| --- | --- |
| Chrome 提示缺少清单文件 | 确认选中的是解压后直接包含 manifest.json 的文件夹。 |
| 搜索正常，但所有文件都提示助手断开 | 检查第 2 节是否完成。对比安装时输出的 ID 与 Chrome 扩展详情页的 ID。若不同，回到实际加载的目录重新注册。 |
| 只有某些 EPUB 提示 Error when communicating with the native messaging host | 先按第 4 节更新，确认 helper 文件夹也已替换。0.4.13 修复了转换库警告干扰通信的问题。若仍失败，换一本未加密的 EPUB 交叉检查。 |
| 提示未安装转换组件 | 确认安装依赖的 Python 和启动助手的 Python 相同。检查第 2 节中的安装命令是否有错误。 |
| 转换完成却找不到文件 | 本地下载看 Ctrl+J。选择 AI 网页时，在原标签页点“打开 Markdown 文件夹”。 |

仍有问题可以[提交反馈](https://github.com/xwyyy1207/focus-search/issues)。请写明系统、Chrome 版本、插件版本、文件格式和大小、操作步骤及报错原文。截图前遮住姓名、文件路径、Token 和账号信息，无需上传原书。
