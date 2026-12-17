---
'@textory/editor-common': patch
'@textory/editor-common-ui': patch
'@textory/context': patch
'@textory/editor': patch
'@textory/styles': patch
'@textory/editor-toolbar': patch
'@textory/editor-utils': patch
'@textory/extension-bold': patch
'@textory/extension-character-count': patch
'@textory/extension-code-block': patch
'@textory/extension-drag-handle': patch
'@textory/extension-export': patch
'@textory/extension-file': patch
'@textory/extension-fontsize': patch
'@textory/extension-highlight': patch
'@textory/extension-image': patch
'@textory/extension-import-word': patch
'@textory/extension-indent': patch
'@textory/extension-link': patch
'@textory/extension-markdown': patch
'@textory/extension-outline': patch
'@textory/extension-search-replace': patch
'@textory/extension-slash-command': patch
'@textory/extension-table': patch
'@textory/extension-task-item': patch
'@textory/extension-upload': patch
'@textory/extension-video': patch
'@textory/standalone': patch
---

所有公开包统一采用 MIT 并随包附带许可证。本次发布包含加粗扩展和主题样式的更新。

为兼容 Node.js 20.19，编辑器和 Word 导出扩展要求 `docx >=9.6.1 <9.7.2`。已安装更高版本的项目请将 `docx` 调整到该范围，例如 9.7.1。
