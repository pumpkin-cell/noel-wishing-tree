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

## 3. 姿态与运动是两套信号

代码不把“握拳/张开/点赞”和“左转/放大/挥手”当成互斥的一个标签：

- **姿态（pose）**：fist / open / pinch / point / peace / thumbs / idle
- **运动（motion）**：左手/右手方向、上/下方向、挥手事件

手部姿态负责“做什么”（聚合、散开、点击、点赞、点星），
手掌位置和手腕轨迹负责“怎么动”（旋转、缩放、下雪）。
除了捏合会暂时冻结导航以保证光标稳定，其他姿态都可以和运动叠加，
例如“握拳 + 上移”会同时聚合粒子并放大树。

### 握拳与点赞

两者都可能四指蜷起，所以只靠“四指都弯曲”一定会冲突。
现在点赞要求拇指尖明显高于拇指根、掌心和食指根（`thumbUp`），
并在握拳规则之前判断；普通握拳的拇指不会满足这个方向条件。

## 4. 捏合与握拳的区分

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
单帧握拳或松手不会重复点击。连续松开或握拳后解除锁存，稳档需 4 帧，标准和灵敏档需 2 帧。

## 5. 防抖与灵敏度

候选手势需要连续稳定若干帧才生效：

| 手感 | 捏合进入阈值 | 松开阈值 | 食指离掌阈值 | 稳定帧数 |
|---|---:|---:|---:|---:|
| 稳 | 0.29 | 0.44 | 0.76 | 5 |
| 标准 | 0.35 | 0.52 | 0.69 | 3 |
| 灵敏 | 0.42 | 0.58 | 0.63 | 2 |

“稳”适合光线好、手稳定的场景；“灵敏”适合手比较远、动作较小的情况，但误触会多一些。
用户的选择存在 `localStorage: noel:gesture-sensitivity`。

## 6. 坐标与交互

- 摄像头画面是镜像显示的，所以 UI 光标使用 `x = 1 - landmark.x`
- 食指指尖驱动屏幕光标
- 光标落在可点击元素上时，捏合触发 click
- 光标落在树面时，捏合通过 raycast 找到树的位置，把照片/彩球挂上去
- 张开手：粒子散开；上下移动缩放树
- 左旋/右旋由**手腕绕前臂的旋转**（手掌指根线的角度）控制，不再靠左右平移手掌
- 握拳/张手/点赞等姿态都可以同时旋转或缩放；捏合时暂停导航以避免光标抖动
- 挥手是手腕的快速左右振荡（约 0.7 秒内至少两次反向、幅度和峰值速度过阈值），
  与姿态标签独立；慢慢平移不会触发
- 食指指向树顶：稳定后停留 0.30 秒点亮星星。按实际时间计时，持续指向只触发一次。
- 识别中断不足 160 毫秒保留光标，超过 750 毫秒重置姿态和手腕基准。点击「手腕回正」可重新取 5 帧角度的圆形均值。
- 捏合在滑杆上可直接设置数值，弹窗和控件遮挡处不会穿透到树面。

## 7. 为什么不用训练模型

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

## 8. 已知限制

- 逆光、手离镜头太远、手背朝向镜头时会掉点
- 戴很宽的手套/戒指可能影响拇指与食指距离
- 两只手同时出现时只取第一只
- 浏览器首次加载手势模型需要下载资源；第二次走缓存

## 9. 参考来源（只作阅读，不复制源码）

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
