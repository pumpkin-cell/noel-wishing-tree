# 部署到阿里云 / 任意 Ubuntu VPS

目标：得到一个 `https://你的域名`，别人打开就能注册、上传、留祝福；**你的电脑关不关机都没关系**。
摄像头仍然只在访客自己的手机/电脑里识别，服务器不需要 GPU。

> 购买云服务器必须你本人完成实名认证和支付，我没法代付。买好之后，下面这些命令可以照着复制。

---

## 0. 先选对区域（很重要）

| 区域 | 是否要 ICP 备案 | 建议 |
|---|---|---|
| 中国香港 / 新加坡 | 不需要 | **新手优先选香港**，买完就能用 HTTPS |
| 中国大陆（杭州/北京/上海等） | 绑定域名走 80/443 通常要先完成 ICP 备案 | 有备案域名再选，速度更好 |

如果没有备案域名、又想今天就发链接，选 **中国香港**。

---

## 1. 买阿里云轻量应用服务器

1. 登录 [阿里云](https://www.aliyun.com/)，完成实名认证。
2. 搜索 **轻量应用服务器**（不是 ECS，轻量对新手更简单）。
3. 点“立即购买”，按下面选：
   - 地域：**中国香港**（或你已备案的大陆地域）
   - 镜像：**Ubuntu 24.04 LTS**（干净系统，不要宝塔/预装面板）
   - 配置：**2 核 2G**，系统盘 40 GB 以上
   - 带宽：3 Mbps 以上（朋友几个人足够；照片多可以 5 Mbps）
   - 时长：先买 1 个月
4. 设置 root 密码，或绑定 SSH 密钥。**密码不要发到聊天里。**
5. 买完进入“轻量应用服务器控制台 → 实例”，记下 **公网 IP**。

> 1 核 1G 也能跑，但同时打开相机+音乐+几个访客时，2G 更稳。

---

## 2. 开放防火墙端口

在轻量控制台 → 实例 → **防火墙**，添加规则：

| 端口 | 协议 | 用途 |
|---|---|---|
| 22 | TCP | SSH（建议来源填你家 IP，不要对全网） |
| 80 | TCP | HTTP，Caddy 申请证书 / 跳转 HTTPS |
| 443 | TCP | HTTPS |
| 443 | UDP | HTTP/3（可选） |

**不要**把 8000 端口开放到公网；8000 只给 Docker 内部用。

---

## 3. 准备域名（二选一）

### A. 有域名（推荐）
在阿里云/腾讯云/Namecheap 买一个便宜域名，添加 DNS 记录：

```text
类型  A
主机  tree（或 @）
值    你的公网 IP
TTL   600
```

等 1~5 分钟，在本地验证：

```bash
nslookup tree.example.com
```

### B. 暂时不想买域名
用 `sslip.io` 的免费泛解析，把 IP 嵌进域名：

```text
你的公网 IP 是 47.100.1.2
域名就填：47.100.1.2.sslip.io
```

Caddy 可以给它申请 HTTPS 证书，手机摄像头也能用。
缺点：域名不是你的、不好看；以后换 IP 链接就变。大陆服务器不建议长期这样。

---

## 4. 连接服务器

Windows 10/11 自带 SSH。打开 PowerShell：

```powershell
ssh root@你的公网IP
```

如果改了 SSH 端口：

```powershell
ssh -p 端口 root@你的公网IP
```

首次连接输入 `yes`，再输入你在阿里云设置的密码/密钥口令。
**不要把密码发给我。** 连不上就在阿里云控制台点“远程连接”，用网页终端。

---

## 5. 上传项目

### 方式 A：从你的 Windows 电脑上传（最简单）

在**本机** PowerShell 里，进入项目上一级目录：

```powershell
cd C:\Users\baylor\Documents\deepseek-harness\default-workspace
scp -r .\xmas-tree root@你的公网IP:/opt/noel
```

如果 `/opt/noel` 已经存在，scp 会嵌套成 `/opt/noel/xmas-tree`，那么登录后：

```bash
mv /opt/noel/xmas-tree/* /opt/noel/ 2>/dev/null || true
mv /opt/noel/xmas-tree/.[!.]* /opt/noel/ 2>/dev/null || true
rmdir /opt/noel/xmas-tree 2>/dev/null || true
```

### 方式 B：先传到 GitHub 再 clone

```bash
mkdir -p /opt
cd /opt
git clone 你的仓库地址 noel
```

### 方式 C：用阿里云网页终端上传压缩包

把 `xmas-tree` 打包成 zip，在网页终端上传后：

```bash
apt-get update && apt-get install -y unzip
mkdir -p /opt/noel
unzip xmas-tree.zip -d /opt
mv /opt/xmas-tree/* /opt/noel/
```

---

## 6. 安装 Docker

```bash
cd /opt/noel
sudo bash deploy/install-docker.sh
```

如果卡在 `download.docker.com`，用阿里云镜像：

```bash
sudo DOCKER_DOWNLOAD_URL=https://mirrors.aliyun.com/docker-ce \
  bash deploy/install-docker.sh
```

如果你不是 root：

```bash
sudo usermod -aG docker $USER
exit
# 重新 SSH 登录
```

---

## 7. 一条命令部署

```bash
cd /opt/noel
sudo bash deploy/deploy.sh
```

第一次会问：

```text
域名：tree.example.com
Let's Encrypt 通知邮箱：you@example.com（可留空）
```

然后它会：

- 用 `Dockerfile` 构建 Python 服务
- 启动 `app` + `caddy`
- Caddy 自动申请 Let's Encrypt 证书
- 数据写到 `/opt/noel/data`

看到 `入口 https://你的域名` 就好了。打开试试。

> 第一次构建需要拉取 `python:3.12-slim` 和 `caddy:2.8-alpine`，网络慢就等几分钟。
> 大陆机器如果 Docker Hub 拉取失败，去阿里云“容器镜像服务”开通个人版，拿到专属加速地址，
> 写入 `/etc/docker/daemon.json` 后 `sudo systemctl restart docker` 再重跑。

---

## 8. 部署后检查

```bash
cd /opt/noel
sudo docker compose ps
curl -I https://你的域名/api/health
sudo docker compose logs --tail=100 caddy
sudo docker compose logs --tail=100 app
```

应该看到：

```text
HTTP/2 200
{"ok":true,"service":"noel-tree",...}
```

手机打开 `https://你的域名`，点“开启手势”，浏览器会询问摄像头权限。
**每台设备各自授权**，授权只影响该访客本人，视频不上传。

---

## 9. 存储与 100 人测试

默认配额：

- 每人照片 + 音乐 **120 MB**
- 全站 **25 GB**
- 磁盘剩余低于 **3 GB** 自动拒绝上传

想调整，在 `/opt/noel/.env` 里加：

```bash
NOEL_USER_STORAGE_MB=120
NOEL_TOTAL_STORAGE_GB=25
```

然后：

```bash
sudo docker compose up -d
```

数据库只存账号、配置和祝福；照片/音乐是 `data/uploads/` 里的文件，不会把 SQLite 撑大。

## 10. 日常运维

```bash
cd /opt/noel

# 看日志
sudo docker compose logs -f --tail=100

# 重启
sudo docker compose restart

# 停止
sudo docker compose down

# 更新代码后重建
sudo docker compose up -d --build

# 备份 SQLite + 照片 + 音乐
sudo bash deploy/backup.sh
```

备份文件是 `noel-backup-日期.tar.gz`，建议下载到本地：

```powershell
scp root@你的公网IP:/opt/noel/noel-backup-*.tar.gz .
```

---

## 11. 常见问题

### HTTPS 打不开 / Caddy 一直申请证书失败
- 域名 A 记录是否已指向公网 IP：`nslookup 你的域名`
- 阿里云防火墙是否放行 TCP 80 和 443
- 大陆服务器是否完成 ICP 备案
- 看日志：`sudo docker compose logs --tail=100 caddy`
- 改 `.env` 后重跑：`sudo docker compose up -d`

### 页面能打开，但摄像头被拒绝
- 必须 `https://`，不能 `http://IP`
- 手机浏览器建议 Chrome / Safari；微信内置浏览器可能限制摄像头
- 检查地址栏的网站权限

### 上传失败 / 413
- 照片前端会压缩到 6 MB 内；音乐上限 12 MB
- 检查磁盘：`df -h`
- 看 app 日志

### 音乐没有自动播放
浏览器禁止自动播放，访客需要点一次播放按钮。这是正常的。

### 忘记密码
当前没有邮箱找回。朋友账号可以重新注册；主人账号如果忘了，只能直接改数据库（需要你 SSH 上服务器）。
如果这个对你很重要，后续可以加管理员重置命令。

---

## 安全提醒

- 不要在聊天/截图里暴露 root 密码、私钥、阿里云 AccessKey
- 22 端口尽量限制来源 IP
- 不要开放 8000 到公网
- 给服务器打系统更新：`sudo apt update && sudo apt upgrade -y`
- 定期 `deploy/backup.sh`
- 这是朋友间的小站点；公开引流前建议加 WAF / 限流 / 备案

## 微信 / QQ 登录

没有做，也不建议现在做。需要：
- 微信开放平台网站应用审核 / QQ 互联应用审核
- AppID、AppSecret
- 已备案的 HTTPS 回调域名
- 账号绑定和隐私协议

当前的用户名密码在手机浏览器上完全可用。等你真的有这些资质，再单独接。
