# Third-party notices / 第三方声明

This project is an original application, but it redistributes a few runtime
assets and draws on public documentation and community articles. Keep this file
and the `licenses/` directory when you publish the repository or deploy it.

## Runtime assets included in this repository

### Three.js r180

- Files: `assets/three.module.js`, `assets/three.core.js`
- Upstream: <https://github.com/mrdoob/three.js>
- License: MIT
- License text: [`licenses/THREE-LICENSE.txt`](licenses/THREE-LICENSE.txt)
- Copyright: 2010-2025 three.js authors

### MediaPipe Tasks Vision 0.10.35

- Files: `assets/vision_bundle.mjs`, `assets/mediapipe/wasm/*`
- Upstream: <https://github.com/google-ai-edge/mediapipe>
- Package: <https://www.npmjs.com/package/@mediapipe/tasks-vision>
- License: Apache License 2.0
- License text: [`licenses/MEDIAPIPE-LICENSE.txt`](licenses/MEDIAPIPE-LICENSE.txt)
- Copyright: Google LLC and MediaPipe contributors

### MediaPipe Hand Landmarker model

- File: `assets/hand_landmarker.task`
- Source: <https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task>
- Model documentation: <https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker>
- Distributed by Google as part of the MediaPipe model collection under the
  MediaPipe/Apache-2.0 terms. If you re-host it, keep the MediaPipe license and
  check the current model card for any updated terms.

## Ideas and references, not redistributed code

### wolffe/three.js-skills

- Repository: <https://github.com/wolffe/three.js-skills>
- License: MIT
- Used for: reading the `threejs-director`, `procedural-geometry`, `lighting`,
  and `snow-weather` guidance. Its default target is Three.js 0.187 + WebGPU;
  this project uses WebGL for compatibility. **No source files from this skill
  repository are included in this repository**; the skill is only cited as a
  design reference. If you want to vendor it, copy its MIT license and keep the
  attribution.

### MediaPipe documentation and community gesture-recognition notes

- MediaPipe Hand Landmarker: <https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker>
- MediaPipe Gesture Recognizer: <https://ai.google.dev/edge/mediapipe/solutions/vision/gesture_recognizer>
- Kinivi's public hand-gesture-recognition sample (reference for landmark-based
  gesture workflows): <https://github.com/kinivi/hand-gesture-recognition-mediapipe>
- Public discussions of finger-curl/joint-angle thresholds, e.g. the
  `FINGER_CURLED_ANGLE_THRESHOLD = 130` pattern and curl-ratio ideas:
  <https://huggingface.co/spaces/trtd56/rock_paper_scissors/blob/main/rock_paper_scissors/detection/gesture_detector.py>
- The implementation in `src/app.js` is an independent rule set written for this
  app. It does not copy those repositories' source code; the links are provided
  for transparency and further reading.

## Assets not included

- No commercial Christmas songs, album art, stock photos, icon fonts, or
  third-party UI kits are bundled.
- Music is uploaded by the site owner at runtime; the uploader is responsible for
  having the rights to it.
- UI icons are original inline SVG paths written for this project.

## Original project code

The original code in this repository is licensed under the MIT License; see
[`LICENSE`](LICENSE). The third-party assets above remain under their own
licenses. Do not relicense those assets as your own work.
