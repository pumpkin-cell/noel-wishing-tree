# NOËL · 星愿圣诞树：项目结构说明

> 本文档说明这棵“圣诞树”是什么、代码如何分层，以及**每一份文件的具体位置**。  
> 仓库内路径均为相对路径；本机绝对路径 = 项目根目录 + 相对路径。

---

## 1. 项目简介

**NOËL · 星愿圣诞树** 是一个可以用手势控制的 3D 圣诞树网站，同时带有轻量社交功能：

- 新中式 3D 粒子圣诞树，可在装饰工坊切换青山霁月、朱砂映雪、黛蓝寒江、玄夜繁星四种背景：可调渐变粒子、金珠链和九种挂饰、树顶伯利恒之星、环绕灯带和礼物
- 通过电脑或手机摄像头，用 MediaPipe Hand Landmarker 在本机识别手势
- 手势：握拳聚合、张手散开、捏合点击/挂照片、食指指向树顶、挥手切换下雪、竖拇指放烟花
- 姿态和运动可叠加：握拳/张手/点赞时可以同时上下缩放、手腕旋转左右转
- 装饰工坊支持宫灯流苏、薄荷糖杖、琉璃雪晶、鎏金星月、纯色小球、描金彩球、圣诞金铃、翠羽折扇和如意福结，以及主题色系、树顶、烟花、光晕、落雪和树语。
- 自动混搭支持多选，按种类独立增减或按比例调整总数（0 至 90 件）。`ornamentLayers` 保存每种挂饰的数量。旧树按原风格还原穿插的描金彩球。自动和手动的纯色小球可分别取色。手动挂饰可通过捏合或开启「点树添加」混搭，保留各自的样式和颜色，最多 80 件，可撤回最后一件。
- 选择树梢或树底，在色盘中拖动或输入 HEX 色值。支持整树同色、上下互换和恢复跟随主题。`particleColors` 按树梢、树底顺序保存两个 `#RRGGBB` 值，默认或重置时为 `null`。
- 照片：上传、压缩、挂成相框；可用摄像头拍“手势合影”
- 音乐：上传本地音乐，访客点击播放；音频频谱驱动树的光晕
- 账号：注册/登录；每个账号有一棵自己的树和公开主页 `/u/用户名`
- 社交：朋友与祝福（星愿广场）、祝福墙、树上的愿望光点
- 分享入口：直接打开 `/u/用户名` 先看无名树，登录、注册或已有会话时点击「继续访问」后进入目标树。站内广场仍可直接访问公开树。
- 圣诞封存：普通祝福立即公开。勾选封存后，服务器到北京时间 2026-12-25 00:00（UTC 2026-12-24 16:00）才会在祝福墙、广场动态和计数中公开。旧留言的 `visible_at` 默认为 0。
- 手机端名片默认收起，避免挡住整棵树；桌面端可手动收起/展开

**技术栈：**

- 前端：一个 `static/index.html`（CSS/JS 内联；Three.js 和 MediaPipe 走 CDN，带本地兜底）
- 后端：Python 标准库 + SQLite（`server.py`，无第三方 Python 依赖）
- 部署：Docker Compose + Caddy 自动 HTTPS
- 摄像头：视频帧只在访客浏览器里推理，不上传服务器

**线上实例：** <https://47.250.238.90.sslip.io>  
**代码仓库：** <https://github.com/pumpkin-cell/noel-wishing-tree>

### 架构示意

```text
访客浏览器
  ├─ Three.js / WebGL        3D 圣诞树、粒子、烟花
  ├─ MediaPipe Hand Landmarker  本机手势识别（不上传视频）
  └─ HTTPS
       ↓
     Caddy（自动 HTTPS / 反向代理）
       ↓
     server.py（账号 / 会话 / 树配置 / 上传 / 祝福 / 配额）
       ↓
     data/noel.db  +  data/uploads/
```

---

## 2. 本机位置

| 项目 | 路径 |
|---|---|
| 本机项目根目录 | `C:\Users\baylor\Documents\deepseek-harness\default-workspace\xmas-tree` |
| Git 仓库 | `C:\Users\baylor\Documents\deepseek-harness\default-workspace\xmas-tree\.git` |
| 远端仓库 | `https://github.com/pumpkin-cell/noel-wishing-tree.git` |
| 示例：`src/app.js` 的绝对路径 | `C:\Users\baylor\Documents\deepseek-harness\default-workspace\xmas-tree\src\app.js` |
| 示例：服务器端部署目录（线上） | `/opt/noel` |

> 如果以后把仓库 clone 到别的电脑，只需把上表的“项目根目录”换成新路径，其余相对路径不变。

---

## 3. 完整目录树

```text
xmas-tree/
├─ .dockerignore
├─ .gitattributes
├─ .gitignore
├─ Dockerfile
├─ LICENSE
├─ README.md
├─ README-DEPLOY.md
├─ THIRD_PARTY_NOTICES.md
├─ build.py
├─ docker-compose.yml
├─ server.py
├─ start.cmd
├─ start.ps1
├─ start.sh
├─ assets/
│  ├─ hand_landmarker.task
│  ├─ three.core.js
│  ├─ three.module.js
│  ├─ vision_bundle.mjs
│  └─ mediapipe/
│     └─ wasm/
│        ├─ vision_wasm_internal.js
│        ├─ vision_wasm_internal.wasm
│        ├─ vision_wasm_module_internal.js
│        ├─ vision_wasm_module_internal.wasm
│        ├─ vision_wasm_nosimd_internal.js
│        └─ vision_wasm_nosimd_internal.wasm
├─ deploy/
│  ├─ .env.example
│  ├─ Caddyfile
│  ├─ backup.sh
│  ├─ deploy.sh
│  └─ install-docker.sh
├─ docs/
│  ├─ GESTURE.md
│  ├─ PROJECT_STRUCTURE.md
│  └─ screenshots/
│     ├─ landing-desktop.png
│     ├─ landing-mobile-owner.png
│     └─ landing-mobile.png
├─ licenses/
│  ├─ MEDIAPIPE-LICENSE.txt
│  └─ THREE-LICENSE.txt
├─ src/
│  ├─ app.js
│  ├─ index.template.html
│  └─ styles.css
├─ static/
│  └─ index.html
└─ tests/
   ├─ browser_check.mjs
   └─ test_api.py
```

以下目录**不在 Git 仓库里**，是运行时/生成物：

```text
xmas-tree/
├─ data/                 运行时数据库和用户上传（不要提交）
│  ├─ noel.db
│  └─ uploads/
├─ dist/                 打包产物（不要提交）
│  ├─ noel-tree-deploy.zip
│  ├─ noel-tree-repo.bundle
│  └─ noel-tree-source.zip
├─ __pycache__/          Python 缓存
└─ deploy/temp_deploy_key*  临时部署密钥（部署后应删除）
```

---

## 4. 根目录文件（按位置）

| 位置 | 文件 | 作用 |
|---|---|---|
| 根目录 | `.dockerignore` | Docker 构建时排除 `data/`、测试、文档、密钥等 |
| 根目录 | `.gitattributes` | 约束换行符；`.sh` 用 LF，`.cmd`/`.ps1` 用 CRLF，图片/wasm 标为二进制 |
| 根目录 | `.gitignore` | 忽略 `.env`、`data/`、`dist/`、缓存和临时密钥 |
| 根目录 | `Dockerfile` | 构建 Python 3.12 应用镜像，复制 `server.py`、`static/`、`assets/` |
| 根目录 | `LICENSE` | 本项目原创代码的 MIT 许可证 |
| 根目录 | `README.md` | 项目总说明、功能、本地运行、构建、测试、许可 |
| 根目录 | `README-DEPLOY.md` | 阿里云/Ubuntu VPS、Docker、Caddy、备份、排错完整指南 |
| 根目录 | `THIRD_PARTY_NOTICES.md` | Three.js / MediaPipe / 模型 / 参考资料的第三方声明 |
| 根目录 | `build.py` | 把 `src/` 的模板、CSS、JS 合成单文件 `static/index.html` |
| 根目录 | `docker-compose.yml` | 启动 `app` + `caddy` 两个容器，挂载 `./data`，配置配额和日志轮转 |
| 根目录 | `server.py` | 全部后端：HTTP 路由、静态文件、账号、会话、树配置、上传、祝福、配额 |
| 根目录 | `start.cmd` | Windows 双击启动本地服务（`127.0.0.1:8000`） |
| 根目录 | `start.ps1` | Windows PowerShell 启动本地服务 |
| 根目录 | `start.sh` | Linux/macOS 启动本地服务 |

---

## 5. `assets/`：本地兜底资源

| 位置 | 文件 | 作用 |
|---|---|---|
| `assets/` | `hand_landmarker.task` | MediaPipe 手部 21 关键点模型（约 7.8 MB） |
| `assets/` | `three.module.js` | Three.js r180 ES module 本地兜底 |
| `assets/` | `three.core.js` | `three.module.js` 依赖的 core 模块 |
| `assets/` | `vision_bundle.mjs` | MediaPipe Tasks Vision 浏览器包本地兜底 |
| `assets/mediapipe/wasm/` | `vision_wasm_internal.js` | MediaPipe WASM 加载胶水（SIMD） |
| `assets/mediapipe/wasm/` | `vision_wasm_internal.wasm` | MediaPipe WASM 主文件（SIMD） |
| `assets/mediapipe/wasm/` | `vision_wasm_module_internal.js` | MediaPipe module 版加载胶水 |
| `assets/mediapipe/wasm/` | `vision_wasm_module_internal.wasm` | MediaPipe module 版 WASM |
| `assets/mediapipe/wasm/` | `vision_wasm_nosimd_internal.js` | 无 SIMD 设备的加载胶水 |
| `assets/mediapipe/wasm/` | `vision_wasm_nosimd_internal.wasm` | 无 SIMD 设备的 WASM 兜底 |

前端优先用 CDN，失败时才走这些本地文件：Three.js 先走 npmmirror/jsDelivr/unpkg，再走 `/assets/`；MediaPipe 的 module/wasm 先走 npmmirror/jsDelivr，再走本地；手部模型先走 Google Storage，再走本地。  
**为什么保留本地兜底：** 马来西亚服务器回国内带宽不稳定，CDN 也偶尔不可达；本地文件能保证服务最终可用。

---

## 6. `src/`：前端源码

| 位置 | 文件 | 作用 |
|---|---|---|
| `src/` | `index.template.html` | 页面骨架：HUD、装饰工坊、弹窗、手势面板等；含 `/* STYLES */` 和 `/* APP_SCRIPT */` 占位符 |
| `src/` | `styles.css` | 全部样式：玻璃拟态 UI、移动端收起名片、手势光标、星星瞄准环、烟花画布等 |
| `src/` | `app.js` | 全部前端逻辑：Three.js 场景、粒子/装饰/烟花、MediaPipe 手势、账号/照片/音乐/祝福、UI 渲染 |

> 不要直接改 `static/index.html`。改完 `src/` 后在项目根目录运行 `python build.py`，它会生成新的单页文件。

---

## 7. `static/`：最终单页

| 位置 | 文件 | 作用 |
|---|---|---|
| `static/` | `index.html` | 部署时实际提供的单文件前端；CSS 和 JS 已内联，约 5,300 行/220 KB |

该文件由 `build.py` 生成，包含三者：

```text
src/index.template.html + src/styles.css + src/app.js
        ↓ python build.py
static/index.html
```

---

## 8. `deploy/`：服务器部署

| 位置 | 文件 | 作用 |
|---|---|---|
| `deploy/` | `.env.example` | 域名、UID/GID 等环境变量模板 |
| `deploy/` | `Caddyfile` | Caddy 站点配置：自动 HTTPS、反向代理到 `app:8000` |
| `deploy/` | `deploy.sh` | 首次部署/更新：读取 `.env`，构建并启动 Compose |
| `deploy/` | `install-docker.sh` | Ubuntu/Debian 安装 Docker Engine + Compose 插件 |
| `deploy/` | `backup.sh` | 打包 `data/` 生成备份 tar.gz |

线上实际位置在服务器 `/opt/noel`，而不是本地项目根目录。

---

## 9. `docs/`：项目文档

| 位置 | 文件 | 作用 |
|---|---|---|
| `docs/` | `GESTURE.md` | 手势算法：关键点、关节角度、curl ratio、捏合/握拳/点赞规则、挥手、灵敏度 |
| `docs/` | `PROJECT_STRUCTURE.md` | 本文档：项目简介、目录树、逐文件说明 |
| `docs/screenshots/` | `landing-desktop.png` | 桌面端截图 |
| `docs/screenshots/` | `landing-mobile-owner.png` | 手机端自己的树、名片收起后的截图 |
| `docs/screenshots/` | `landing-mobile.png` | 手机端初始欢迎页截图 |

---

## 10. `licenses/`：第三方许可证

| 位置 | 文件 | 作用 |
|---|---|---|
| `licenses/` | `THREE-LICENSE.txt` | Three.js 的 MIT 许可证全文 |
| `licenses/` | `MEDIAPIPE-LICENSE.txt` | MediaPipe 的 Apache License 2.0 全文 |

更完整的来源和“未内置版权音乐/图片”的说明见根目录 `THIRD_PARTY_NOTICES.md`。

---

## 11. `tests/`：自动化验收

| 位置 | 文件 | 作用 |
|---|---|---|
| `tests/` | `test_api.py` | Python 标准库 API 集成测试：注册/登录/上传/树/祝福/权限/限流 |
| `tests/` | `browser_check.mjs` | Node 24 + Chrome 浏览器验收：渲染、注册、上传、祝福、手势分类、挥手、烟花、摄像头/MediaPipe |

运行方式：

```bash
# API 测试
python tests/test_api.py

# 浏览器测试（需要本地服务正在跑）
node tests/browser_check.mjs http://127.0.0.1:8000

# 手机视口
MOBILE=1 node tests/browser_check.mjs http://127.0.0.1:8000
```

浏览器测试会生成截图到工作区根目录的 `artifacts/`（不是本仓库的 `docs/screenshots/`）。

---

## 12. 运行时生成物（不进 Git）

| 位置 | 内容 | 说明 |
|---|---|---|
| `data/` | `noel.db` | SQLite：用户、会话、树配置、祝福 |
| `data/uploads/` | 照片、音乐文件 | 用户上传；上限 120 MB/人，全站 25 GB |
| `dist/` | `noel-tree-deploy.zip` | 可直接上传服务器的部署包 |
| `dist/` | `noel-tree-source.zip` | 不含 Git 历史的源码包 |
| `dist/` | `noel-tree-repo.bundle` | 带 Git 历史的 bundle，可用于迁移仓库 |
| `__pycache__/` | `.pyc` | Python 运行缓存 |
| `deploy/temp_deploy_key*` | 临时 SSH 密钥 | 只用于部署，**用完删除，不要提交** |
| `.env`（项目根/服务器 `/opt/noel`） | 域名、UID/GID 等 | 本地或线上部署配置，不在 Git 里 |
| 服务器 `/opt/noel/data/` | 真实数据库和上传 | 备份请用 `deploy/backup.sh` |

> 线上数据库中当前已有少量真实账号和祝福，和本地 `data/` 不是同一份数据。

---

## 13. 快速使用

### 本地启动

```bash
cd C:\Users\baylor\Documents\deepseek-harness\default-workspace\xmas-tree
python server.py
```

打开 <http://127.0.0.1:8000>。  
Windows 也可以双击 `start.cmd`。

### 修改前端

```bash
# 改 src/* 后
python build.py
```

然后刷新本地页面。线上更新见 `README-DEPLOY.md`。

### 线上入口

- 首页：<https://47.250.238.90.sslip.io>
- 自己的树：<https://47.250.238.90.sslip.io/u/pumpking>
- 仓库：<https://github.com/pumpkin-cell/noel-wishing-tree>

---

## 14. 维护约定

1. **只改源码**：`src/app.js`、`src/styles.css`、`src/index.template.html`；不要手改 `static/index.html`。
2. 改完前端运行 `python build.py`。
3. 后端逻辑在 `server.py`；数据库迁移是启动时自动执行的。
4. 不要提交 `data/`、`.env`、`dist/`、`__pycache__/`、临时密钥。
5. 上传/容量限制在 `server.py` 顶部常量与 `.env` 的 `NOEL_*` 环境变量。
6. 线上服务器使用 Docker Compose，数据卷是 `./data`；部署/备份说明见 `README-DEPLOY.md`。
7. 第三方代码和素材只通过 `assets/licenses/` 与 `THIRD_PARTY_NOTICES.md` 管理；`wolffe/three.js-skills` 仅作为参考，源码不包含在本仓库内。
