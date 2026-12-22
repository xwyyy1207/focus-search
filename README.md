# Focus Search

Focus Search 是一款开源 Chrome 扩展。你可以从新标签页发起搜索，在网页上划选书名查馆藏，或把论文整理成 Markdown。

## 快速开始

1. 下载仓库 ZIP 并解压，或克隆仓库。保留这个目录。
2. 打开 `chrome://extensions/`，开启开发者模式，选择“加载已解压的扩展程序”，选中含 `manifest.json` 的目录。
3. 新建标签页。更新后在扩展管理页重新加载，并刷新已经打开的网页。

浏览器功能无需构建。文件工具另需安装 Windows 本地助手。

## 搜索与阅读

- 从 Google、北大图书馆、小红书、知乎和 Bilibili 发起检索。在工具栏里分别开关后三个平台的首页专注模式，搜索结果、文章和视频仍可访问。
- 在新标签页选择北大图书馆，或输入 `/pku 乡土中国`。支持馆藏目录、全部资源、论文与书刊、学位论文、数据库和电子书刊。资源访问权限由各平台决定。
- 在已启用的网站划选正文，点击“北大馆藏”或“Z-Library”。按 Esc 收起。其他普通网页可从扩展弹窗临时启用，或按站点授权。右键菜单也可用。外部检索地址可在扩展选项中修改。
- 可自定义新标签页背景和快捷入口。智能模式会使用 Chrome 提供的常用网站列表。

## 文件工具（可选，Windows）

在项目根目录打开 PowerShell，使用已安装的 Python 3.11 或 3.12 运行以下命令。

```powershell
python -m pip install requests pywin32 pypdf Markdown PyMuPDF Pillow
.\helper\install.ps1
```

安装脚本为当前用户注册 Chrome Native Messaging 主机，使用当前项目路径计算扩展 ID。移动目录后请重新运行。安装后重新加载扩展，输入 `/md` 或拖入文件。可先用文字版 PDF 测试本地提取，再尝试合并、拆分或旋转 PDF。

部分转换需要额外组件，仓库未附带这些程序。引擎目录为 `%LOCALAPPDATA%\FocusSearch\engines`。音视频处理使用其中的 `ffmpeg.exe`，文档格式转换使用 `pypandoc/files/pandoc.exe`。图片 OCR 需要带中英文语言包的 Tesseract，可设置 `TESSERACT_CMD` 或添加到 PATH。语音转写还需要 faster-whisper 等依赖及模型。

## 隐私与数据流向

- 搜索词会发送到所选检索平台。划词浮条在本地读取选区，点击检索后才将关键词提交给相应网站。网站图标可能从对应网站加载。
- 本地文字提取使用 pypdf。选择 MinerU 云端解析时，PDF 会上传到 MinerU。请使用自己的 Token，在插件设置中填写或移除。助手使用 Windows 凭据管理器保存 Token。
- 转换资料和缓存可能保留在用户目录下的 `Documents/Codex/FocusInbox`。使用共享电脑时请注意清理。浏览器下载结果由 Chrome 管理。
- 选择 AI 网页会请求对应站点权限，并尝试添加 Markdown 附件，可能立即上传。提问由用户发送。若网页没有收到附件，可打开本地文件夹手动添加。请勿上传不适合共享的材料。

## 已知限制

- 小红书、知乎和 Bilibili 页面结构变化后，专注模式可能需要更新。
- 网站 favicon 加载失败时，会显示默认图标。
- 部分平台功能可能受登录状态或平台自身规则限制。

## 免责声明与商标说明

Focus Search 是一个独立开发、免费开源的非商业浏览器扩展项目。本项目与 Google、小红书、Bilibili、知乎等平台不存在官方合作、赞助或隶属关系。

项目中涉及的第三方平台名称、Logo 及其他品牌标识均归相应权利人所有，仅用于帮助用户识别对应的信息检索平台，不属于本项目 MIT License 的授权范围。本项目不主张拥有上述第三方品牌标识的权利。

如相关权利人对素材使用存在疑问或提出合理要求，欢迎通过 GitHub Issues 联系项目维护者，我们将及时核查并采取适当措施。

## 开源许可

原创代码使用 [MIT License](LICENSE) 发布。第三方平台名称、Logo、favicon 和其他品牌素材不包含在 MIT License 授权范围内。

## 反馈与贡献

欢迎通过 GitHub Issues 反馈问题或提交改进建议。反馈时请不要上传 Cookie、Token、账号信息或其他私人数据。

本项目使用 Codex 辅助开发和整理文档。
