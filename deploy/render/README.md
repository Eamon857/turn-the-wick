# 拨灯见鬼 · 邀请制网关

这是可选的 Render 邀请制部署模板。游戏本地开发仍使用仓库根目录的命令。网关只从环境变量读取邀请校验值和组队密钥。

在仓库根目录构建，在本地为 Docker 构建上下文准备发行包。下面的命令适用于 macOS 和 Linux。

```sh
pnpm install --frozen-lockfile
pnpm build
COPYFILE_DISABLE=1 tar -czf deploy/render/release.tgz package.json pnpm-lock.yaml pnpm-workspace.yaml \
  apps/{server,client}/package.json apps/{server,client}/dist \
  packages/{protocol,rule-engine,sim-bots}/package.json packages/{protocol,rule-engine,sim-bots}/dist
(cd deploy/render && shasum -a 256 release.tgz > release.sha256)
docker build -t turn-the-wick deploy/render
```

使用 Bash 或 Zsh。发行包和校验文件默认由 Git 忽略。如使用 Render 从 Git 构建，请把此目录及本次生成的两个文件一起放入自己的私有部署仓库，并根据实际目录调整模板中的 `rootDir`。服务名称需要全局唯一。

使用自己生成的 18 字节随机值，以 36 个小写十六进制字符表示为邀请码。对该字符串本身计算 SHA-256，将 64 位小写十六进制摘要填入 Render 的 `INVITE_SHA256`。模板会生成独立的 `LANTERN_CREW_KEY`。邀请码、摘要和密钥都不要写进仓库。通过 `https://<服务域名>/i/<邀请码>` 入席。
