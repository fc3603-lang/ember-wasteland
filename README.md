# 余烬荒原

俯视 3D 末日肉鸽射击游戏，手机横竖屏和电脑浏览器都能玩。Three.js，原生 ES 模块，不需要构建。

**在线试玩：<https://fc3603-lang.github.io/ember-wasteland/>**

## 本地运行

```bash
python3 -m http.server 8766
```

然后打开 `http://localhost:8766/`。手机和电脑在同一个 Wi-Fi 下时，把 `localhost` 换成电脑的局域网地址。

## 目录

- `src/`：游戏代码
- `assets/`：压缩后的模型、贴图、动作和音效
- `tools/`：素材转换脚本，以及手机性能自测页 `bench.html`
- `lookdev/`：模型预览页
- `test/`：自动试玩和测试脚本
- `vendor/three/`：Three.js（MIT）

## 素材授权

模型大多来自 Sketchfab，按 CC BY 4.0 使用，必须保留署名。完整来源和作者见 [assets/SOURCES.md](assets/SOURCES.md)，游戏里也有“素材署名”页。
