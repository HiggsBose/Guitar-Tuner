# 弦准 · 吉他调音器

纯 HTML/CSS/JavaScript，无依赖。Web Audio 读取本地麦克风，通过 YIN 算法检测音高；音频不录制、不上传。

## 本地使用

需要 Node.js。在本目录运行 `node server.cjs`，用浏览器打开 http://localhost:4173 ，点击「开启麦克风」并允许权限。

默认六弦标准调音 E2 / A2 / D3 / G3 / B3 / E4；支持自动识弦、手动锁弦、参考音以及 A4 基准频率设置。音准区间为 ±5 音分。网页切到后台会停止麦克风。

部署时使用 HTTPS，静态文件位于 `dist/`。独立打开页面；嵌入其他网页时，宿主还需授予 iframe 麦克风权限。

## 验证

运行 `node test-pitch.cjs`。覆盖 44.1/48/96 kHz、六根琴弦、±40 音分偏差、强谐波、静音、噪声和校准。

实际音准受麦克风和环境噪声影响。自动模式选择最近的标准弦音，严重跑调时应手动选弦。真实麦克风许可和实琴效果仍需用户在设备上验证。

API 参考：https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia
