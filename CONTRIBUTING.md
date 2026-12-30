# 一起打磨这张桌子 · Contributing

[中文首页](README.md) · [English overview](README.en.md)

欢迎用中文或英文提交 Issue 和 Pull Request。描述一局你实际玩过的牌，比只提一个抽象的平衡建议更有帮助。

## 本地开发

按首页的步骤安装。开发时 Vite 监听 5173，同源代理转发至 2567 的 Colyseus 服务。调试移动端可使用可信局域网内电脑的 IP。请只分享自己测试桌的入桌链接。

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

停止开发服务后，可用 `pnpm start` 在 [2567 端口](http://localhost:2567/) 运行编译版。牌局存放在进程内存，重启会中止对局。桌史默认保存在 `.data/` 下。测试不需要云账号、外部数据库或语音服务密钥。

- 浏览器验收用 `pnpm test:e2e`。没有可用的 Chrome 时先执行 `pnpm exec playwright install chromium`。实机截图写入本地 `output/verify/`。
- 规则调优可用 `pnpm sim:balance`。报告生成到 `docs/balance-report-v1.md`，模拟结果需结合真人复盘解读。
- 修改素材前先看 [素材清单](ASSETS.md)。运行游戏无需 Blender 或 Python。

## 提交改动

- **规则**　给出种子、人数、堂规和最少操作步骤。裁决放在规则引擎，随机性从种子取得。用一个能重现问题的测试证明修改。
- **联机**　客户端只发意图。新信息先定义协议，再按玩家座位裁剪。测试应检查对手暗牌和确切暗蚀值没有传输。
- **界面**　请附屏幕尺寸、浏览器、画质模式和前后截图。测试触屏和鼠标。请遮挡昵称、房间码、二维码及邀请链接。
- **安全**　不要在公开 Issue 上传真实邀请、密钥、浏览器存储、带有私人信息的网络包或可利用的线上细节。

## Before a pull request

Run the four checks above. Keep changes focused. For a rule change, include a seed and minimal action sequence. For UI work, show both touch and mouse layouts. Please do not include personal data, credentials, live invites or unlicensed assets.

## 静态试玩 · Browser demo

运行 `pnpm build:demo` 生成 `apps/client/dist-demo/`，在静态站点的 `/turn-the-wick/` 路径提供该目录。发布分支为 `gh-pages`。入口支持 `?practice=1`、`?solo=1` 与 `?solo=sand`，追加 `#lite` 可跳过 3D 资源。

单人版把规则和 AI 放进独立的 Web Worker，每个标签页只开一局。刷新会清空进度。多人版仍由 Colyseus 裁决，不加载单人 Worker。不要把单人模式当作多人联机的安全边界。
