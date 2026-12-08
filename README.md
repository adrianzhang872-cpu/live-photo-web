# 实况工坊 · 纯前端在线版 (`live-photo-web`)

这是一个**纯静态、零服务器**的视频转实况照片网页，所有转码（`ffmpeg.wasm`）与元数据封装（Apple MakerNote / Android MotionPhoto XMP）均在用户浏览器本地完成，视频不会上传到任何服务器。

## 免费部署为公网链接（任选一种，1 分钟完成）

### 方式 1：Cloudflare Pages（推荐，国内访问较快且免费）
1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → **Workers 和 Pages** → **创建应用程序** → **Pages** → **直接上传**。
2. 将整个 `live-photo-web` 文件夹拖进去上传，点击部署即可获得 `https://xxx.pages.dev` 公网链接（也可绑定自己的域名）。

### 方式 2：Vercel
1. 安装 Vercel CLI（`npm i -g vercel`）或把本文件夹推到 GitHub 仓库。
2. 在 `live-photo-web` 目录运行 `vercel --prod`，或在 Vercel 网页导入该目录即可生成公网 HTTPS 链接。

### 方式 3：GitHub Pages
1. 将本文件夹内的文件推送到 GitHub 仓库根目录。
2. 在仓库 **Settings → Pages** 中选择分支根目录保存，即可生成 `https://你的用户名.github.io/仓库名/`。
