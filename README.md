# NOËL · 星愿圣诞树

一棵可以用**手势**聚散粒子、挂照片、点星、下雪的 3D 圣诞树。
每个账号有一棵自己的树，有公开主页，也可以去别人的树下留祝福。

前端是**一个 `static/index.html`**（CSS/JS 全部内联；Three.js、MediaPipe 走 CDN，带本地兜底），
后端是**零第三方依赖的 Python + SQLite**。

![桌面版](docs/screenshots/landing-desktop.png)
![手机版](docs/screenshots/landing-mobile-owner.png)

## 功能

- 新中式 3D 粒子圣诞树：青山霁月 / 朱砂映雪 / 黛蓝寒江 / 玄夜繁星四种冬夜画境，可调渐变粒子 + 金珠链/九种挂饰 + 伯利恒之星 + 环绕灯带 + 地面礼物
- 手势（MediaPipe Hand Landmarker，视频只在本机推理）：
  - ✊ 握拳：粒子聚成树
  - 🖐 张开五指：粒子散开；转动手腕旋转视角，上下移动缩放
  - 🤏 拇指 + 食指捏合：点击界面按钮，或在树面上挂当前照片/彩球；滑杆可捏合直接拖动数值
  - ☝️ 食指指向树顶：稳定停留 0.30 秒点亮星星 + 粒子爆炸
  - 👋 快速挥手：全屏暴雪（再挥一次停）
  - 👍 竖起拇指：许愿烟花
  - 识别手感可在“稳 / 标准 / 灵敏”之间切换；捏合使用独立锁存，避免和握拳来回跳
  - 姿态与运动可叠加：握拳/张手/点赞时也能同时左右旋转、上下缩放；挥手是独立的手腕振荡事件
- 左旋/右旋改成手腕绕前臂旋转，不再靠手掌左右平移；可点“手腕回正”重新校准
- 烟花可切换金红/彩虹/冰蓝/糖果/极光五种色系，支持在工坊里试放
- 手机端名片默认收起成小条，点右上角箭头展开，不再挡住整棵树
- 装饰工坊：5 套主题色系、4 种冬夜画境、9 种挂饰（可分层混搭，按比例/总数调整，上限 90 个自动 + 80 个手动）、纯色球与描金彩球分别取色、双色粒子渐变、3 种树顶、5 种烟花色系（金红/彩虹/冰蓝/糖果/极光）、粒子光晕/落雪滑杆、树语
- 圣诞封存：普通祝福立即公开；勾选封存后，到北京时间 2026-12-25 00:00 才在祝福墙、广场动态和计数中公开。旧留言默认立即公开
- 分享入口：直接打开 `/u/用户名` 先看无名树；登录、注册或已有会话时点「继续访问」进入目标树，站内广场仍可直接访问公开树
- 照片：上传、压缩、挂成金色相框；用摄像头拍一张“手势合影”
- 音乐：上传一首歌，访客点击播放；音频频谱驱动树的光晕
- 账号：注册/登录，PBKDF2 密码哈希，HttpOnly SameSite Cookie
- 社交：`/u/用户名` 公开主页、祝福墙、树上愿望光点、星愿广场、最近祝福
- 全屏、响应式手机布局、中文 UI
- 分享链接的每位访客会**各自**收到浏览器摄像头授权请求；视频不会上传

## 本地运行

需要 Python 3.10+，不需要 pip 安装任何包。

```bash
cd xmas-tree
python server.py
```

Windows 也可以双击 `start.cmd`。打开：

```text
http://127.0.0.1:8000
```

摄像头只能在 **localhost** 或 **HTTPS** 下使用；局域网 IP 的 HTTP 页面会被浏览器禁止调用摄像头。
账号、照片、音乐、祝福都写到 `data/`：

```text
data/noel.db        SQLite
data/uploads/       照片和音乐
```

换数据目录：设置 `NOEL_DATA_DIR`。

## 构建单文件前端

源码：

```text
src/index.template.html   页面骨架
src/styles.css            样式
src/app.js                全部前端逻辑
```

改完后：

```bash
python build.py
```

会覆盖 `static/index.html`，生成可以独立部署的单页。`assets/` 里是本地兜底资源（Three.js core、MediaPipe wasm、手部模型），由后端 `/assets/` 提供。

## 部署到公网（阿里云 / 任意 VPS）

完整步骤见 [README-DEPLOY.md](README-DEPLOY.md)。简版：

```bash
# 服务器上，Docker + Compose 已安装
cd /opt/noel
sudo bash deploy/deploy.sh
```

然后按提示填域名。Caddy 会自动申请 HTTPS 证书。数据在 `./data`，备份：

```bash
sudo bash deploy/backup.sh
```

如果域名还没解析、80/443 没放行，HTTPS 会失败，先检查再重跑。

## 测试

```bash
# 后端 API 集成测试（临时数据库，不污染 data/）
python tests/test_api.py

# 浏览器渲染 + 注册 + 上传 + 祝福 + 手势分类 + 摄像头/MediaPipe 链路
# 需要 Node 24 和 Chrome；默认桌面 1440，MOBILE=1 用 390x844
node tests/browser_check.mjs http://127.0.0.1:8000

# 手机视口
MOBILE=1 node tests/browser_check.mjs http://127.0.0.1:8000
```

浏览器测试默认没有摄像头设备；要验证 MediaPipe 初始化，给它 fake camera：

```bash
CHROME_FLAGS="--use-fake-device-for-media-stream --use-fake-ui-for-media-stream" \
  node tests/browser_check.mjs http://127.0.0.1:8000
```

## 数据与限制

- 照片最多 60 张/人，单张压缩后 ≤ 6 MB；音乐 ≤ 12 MB
- 每人素材库上限 120 MB（照片 + 音乐），全站 25 GB，磁盘剩余低于 3 GB 自动拒绝上传
- 自定义挂饰最多 80 个；祝福 ≤ 200 字
- 没有邮箱、没有找回密码；用户名 3–20 位小写字母/数字/下划线
- 祝福 / 上传有简单的内存限流；生产环境建议再加反向代理限流
- 音乐版权由上传者负责
- 删除账号功能暂未提供

## 隐私

- 摄像头帧只在浏览器内交给 MediaPipe，**不上传服务器**
- 服务器只保存：你主动上传的照片/音乐、账号、装饰配置、祝福
- 照片在前端 canvas 重新编码，通常会去掉 EXIF
- 公开主页会显示昵称、用户名、树、主动挂上的照片、音乐和祝福

## 关于微信 / QQ 登录

没有做。微信开放平台 / QQ 互联需要 AppID、Secret、审核通过的 HTTPS 回调域名，以及账号绑定流程；
没有这些凭据无法实现，当前用户名密码在手机浏览器上可以正常使用。

## 借鉴来源与许可

- [wolffe/three.js-skills](https://github.com/wolffe/three.js-skills)（MIT）：
  参考了 `threejs-director`、`procedural-geometry`、`lighting`、`snow-weather`
  的组织方式与思路。该 skill 默认面向 Three.js 0.187 + WebGPU；本项目为兼容手机
  和 MediaPipe，使用 WebGL 实现。**仓库不再分发该 skill 的源码**，只保留链接。
- MediaPipe Hand Landmarker / Gesture Recognizer 官方文档，以及 Kinivi 等公开的
  关键点手势识别做法，用于设计独立的角度/curl 规则；没有复制它们的源码。
- 详细手势算法、阈值和限制见 [docs/GESTURE.md](docs/GESTURE.md)。
- 第三方资产、许可证全文和“没有内置版权音乐”的说明见
  [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 与 `licenses/`。
- 项目原创代码采用 MIT，见 [LICENSE](LICENSE)；第三方资产仍归各自许可证。

## 目录

```text
server.py                 Python API + 静态文件 + SQLite
build.py                  把 src/* 合成单文件 index.html
static/index.html         最终单页（生成物）
src/                      前端源码
assets/                   Three.js / MediaPipe 本地兜底 + 手部模型
deploy/                   Docker 部署、Caddy、备份
tests/                    API + 浏览器验收
data/                     运行时数据（不入库）
```

每个文件的具体位置、职责和项目简介见 [docs/PROJECT_STRUCTURE.md](docs/PROJECT_STRUCTURE.md)。
