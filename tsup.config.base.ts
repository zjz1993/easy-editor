import {defineConfig} from "tsup";
// 新增：SCSS 支持
import {sassPlugin} from "esbuild-sass-plugin";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  dts: {
    resolve: false, // 不解析外部模块，保持 .d.ts 扩展名
  },
  sourcemap: true,
  clean: true,

  // 确保一次性构建：显式关闭 watch
  watch: false,

  // 改为打包资源，以便处理样式与图片
  bundle: true,
  // 外部化 peer 依赖，避免把 React/Tiptap 打进来
  external: [
    "react",
    "react-dom",
    "yjs", /^yjs\//,
    "y-protocols", /^y-protocols\//,
    "lib0", /^lib0\//,
    /^@tiptap\/.*/,
    /^@textory\/.*/,
    // ⭐️ 必须加
    "use-sync-external-store",
    "use-sync-external-store/shim",
    "use-sync-external-store/shim/index.js",
    // 外部化其他运行时依赖
    "lowlight",
    /^lowlight\/.*/,
    "classnames",
    "framer-motion",
    "ahooks",
    /^rc-.*/,
    // rc-menu 的后续版本迁移到了 @rc-component/* 命名空间
    /^@rc-component\/.*/,
    "lodash-es",
    "react-intl-universal",
    "@floating-ui/react",
    "react-hook-form",
    "uuid",
    "linkifyjs",
    /^linkifyjs\/.*/,
    // 导出 DOCX 用到的依赖
    "docx",
    // 导入 DOCX 用到的依赖（jszip + image-meta，体积较大，必须 external）
    "jszip",
    "image-meta"
  ],
  platform: "browser",
  splitting: false,
  // 抽取独立 CSS 文件（与入口同名）
  injectStyle: false,
  // 现代目标；如需更老浏览器，建议额外接入 Babel 再处理 CJS 产物
  target: "es2018",
  // 资源处理（按需可改为 "file"）
  loader: {
    ".png": "dataurl",
    ".jpg": "dataurl",
    ".svg": "dataurl",
  },
  // 启用 SCSS 编译
  esbuildPlugins: [
    sassPlugin({
      type: "css",
    }),
  ],
  outDir: "dist",
});
