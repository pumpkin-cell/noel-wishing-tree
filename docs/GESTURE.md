# 手势识别说明 / Gesture design notes

## 1. 输入

MediaPipe Hand Landmarker 每帧给出 21 个归一化手部关键点（以及世界坐标）。
本项目只用 2D 关键点，并把所有距离除以 **palm scale**：

```text
scale = distance(wrist[0], middle_mcp[9])
```

这样手离摄像头远近、画面分辨率变化时，阈值不会失效。

## 2. 从关键点到“手指状态”

每个手指使用 MCP / PIP / DIP / TIP 四个点：

```text
index   5, 6, 7, 8
middle  9,10,11,12
ring   13,14,15,16
pinky  17,18,19,20
```

计算两个互补指标：

1. **PIP 关节角**
   `angleAt(mcp, pip, tip)`，伸直约 160°–180°，蜷起约 30°–90°。
2. **curl ratio**
   `1 - |mcp→tip| / (|mcp→pip| + |pip→dip| + |dip→tip|)`
   伸直接近 0，蜷起接近 0.5–0.8。

手指状态：

- extended：`PIP >= 150°`，或 `PIP >= 132°` 且 curl < 0.28
- curled：`PIP < 100°` 或 curl > 0.5

只靠“指尖到手腕的距离”会把捏合误判成握拳；关节角 + curl 更稳定。

## 3. 捏合与握拳的区分

这是旧版最大的误判来源。新规则：

### 握拳

必须同时满足：

- 四个手指都 curled
- 四个 PIP 都低于 profile 的 `fistPip`
- **食指 PIP 低于 `fistIndexPip`**
- 食指指尖到掌心的距离 `< fistReach`

### 捏合

- 拇指尖到食指尖的距离 / scale 低于 `pinchEnter`（按住时用更高的 `pinchRelease`）
- 食指指尖到掌心的距离 `>= pinchReach`，即食指不是完全蜷进掌心

所以：

- 拳头：食指也蜷进掌心，`indexTipToPalm` 很小
- 捏合：拇指和食指相碰，但食指通常还伸在掌心外

### 锁存（pinch latch）

捏合一旦触发，会在手指分开超过 `pinchRelease` 前保持锁存。
中间某帧被误判成 fist 不会导致重复点击。握拳会立即取消锁存。

## 4. 防抖与灵敏度

候选手势需要连续稳定若干帧才生效：

| 手感 | 捏合进入阈值 | 松开阈值 | 食指离掌阈值 | 稳定帧数 |
|---|---:|---:|---:|---:|
| 稳 | 0.29 | 0.44 | 0.76 | 5 |
| 标准 | 0.35 | 0.52 | 0.69 | 3 |
| 灵敏 | 0.42 | 0.58 | 0.63 | 2 |

“稳”适合光线好、手稳定的场景；“灵敏”适合手比较远、动作较小的情况，但误触会多一些。
用户的选择存在 `localStorage: noel:gesture-sensitivity`。

## 5. 坐标与交互

- 摄像头画面是镜像显示的，所以 UI 光标使用 `x = 1 - landmark.x`
- 食指指尖驱动屏幕光标
- 光标落在可点击元素上时，捏合触发 click
- 光标落在树面时，捏合通过 raycast 找到树的位置，把照片/彩球挂上去
- 张开手：粒子散开；左右移动改变视角，上下移动缩放树
- 食指指向树顶：保持约 0.42 秒点亮星星

## 6. 为什么不用训练模型

MediaPipe 自带 `GestureRecognizer` 可以识别 Closed_Fist / Open_Palm /
Pointing_Up / Thumb_Up / Victory 等类别，准确率高，但 **不包含 pinch**，
而且会多下载一个模型。这里的方案：

- 保留 Hand Landmarker（已经需要加载）
- 用关节几何做可解释的规则
- 对捏合/握拳增加锁存与灵敏度档位

如果以后要进一步提升：

1. 用 `GestureRecognizer` 识别 fist/open/point，减少规则误判；
2. 采集用户自己的关键点，训练一个小型 MLP/逻辑回归（Kinivi 的做法）；
3. 用 3D 世界坐标 + 手掌法线判断遮挡；
4. 加 One Euro Filter 减少关键点抖动，但会增加延迟。

## 7. 已知限制

- 逆光、手离镜头太远、手背朝向镜头时会掉点
- 戴很宽的手套/戒指可能影响拇指与食指距离
- 两只手同时出现时只取第一只
- 浏览器首次加载手势模型需要下载资源；第二次走缓存

## 8. 参考来源（只作阅读，不复制源码）

- MediaPipe Hand Landmarker 文档：
  <https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker>
- MediaPipe Gesture Recognizer 文档：
  <https://ai.google.dev/edge/mediapipe/solutions/vision/gesture_recognizer>
- Kinivi hand-gesture-recognition-mediapipe：
  <https://github.com/kinivi/hand-gesture-recognition-mediapipe>
- 手指蜷曲角度阈值/curl ratio 的公开示例：
  <https://huggingface.co/spaces/trtd56/rock_paper_scissors/blob/main/rock_paper_scissors/detection/gesture_detector.py>
- 本项目的实现是独立编写的，规则与源文件见 `src/app.js` 的
  `analyzeHand()` / `rawGestureFromMetrics()`。
