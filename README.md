<div align="center">

<a href="https://eamon857.github.io/turn-the-wick/?practice=1"><img src="docs/images/cover.jpg" width="100%" alt="拨灯见鬼 · TURN THE WICK · 暖灯分金，蓝灯见蚀。"></a>

### [**▶ 在线试玩 · 90 秒新手教程**](https://eamon857.github.io/turn-the-wick/?practice=1)

[直接开局 · 对战三名 AI](https://eamon857.github.io/turn-the-wick/?solo=1)　·　[手机轻量试玩](https://eamon857.github.io/turn-the-wick/?solo=1#lite)　·　[沉沙棋局](https://eamon857.github.io/turn-the-wick/?solo=sand)

免登录，点开就能玩。试玩在你的浏览器中运行，刷新会重新开局。

**3–6 人联机桌游　·　手机与电脑同桌　·　单人可加 AI　·　无需开麦**

[English](README.en.md)　⁕　[和朋友联机](#和朋友联机)　⁕　[怎么玩](#怎么玩)　⁕　[参与开发](CONTRIBUTING.md)　⁕　[MIT](LICENSE)

</div>

你已经攒了三枚鸦纹章。再拿一枚，光是成套奖励就能多 **7 分**。

掌灯人把最后一只鸦摆到你面前，悄悄往下面压了一张暗牌。刚才，只有他拨亮过蓝灯。

**这堆牌，你愿意出几金？**

## 和朋友联机

上方的公开试玩是独立的单人桌。想和朋友同桌时，只需要一位桌主运行联机版。

在一台装有 **Node.js 24** 和 **pnpm 11.25.0** 的电脑上运行以下命令。其他玩家只需浏览器。

```sh
git clone https://github.com/Eamon857/turn-the-wick.git
cd turn-the-wick
pnpm install --frozen-lockfile
pnpm dev
```

打开 [游戏首页](http://localhost:5173/)。游戏界面为简体中文。

- **第一次玩**　进[新手教程](http://localhost:5173/?practice=1)，两轮学会分堆、出牌和撤离。想直接开局就[和三名 AI 试一桌](http://localhost:5173/?solo=1)。
- **朋友在身边**　连接同一可信局域网，点「创建房间」，分享桌内二维码或链接。凑齐 3–6 席后，其他人点「准备入席」，桌主点「开始对局」。人少可以添加 AI。
- **手机跑不动 3D**　首页右上角切到「轻量牌桌」。两种画面能在同一桌玩。

> 开发服务默认监听局域网。请勿将开发端口直接暴露到公网。这里提供可自行运行的源码，仓库不连接任何私人牌桌。

## 怎么玩

![实机画面 · 掌灯人拨亮蓝灯，检查暗牌上的星点](docs/images/blue.jpg)

| 一轮里的四个决定 | 你在算什么 |
| --- | --- |
| **拨灯分堆** | 掌灯人花灯油查看暗蚀标记，把明牌和暗牌搭配分堆。别人先挑，你最后拿。 |
| **秘密抢堆** | 其他人同时选堆。撞堆就出价，掌灯人决定给谁，并收走中选者的金币。 |
| **出牌开箱** | 卖牌拿金币和纹章，装进木槽等技能触发，或用第三种效果。有人往暗箱塞灾祸，有人留着反制。 |
| **留下或撤离** | 正式局从第 4 轮起可以拉杆离桌。每多一人撤离，留下的人下一轮就更危险。 |

**最后才算总账。** 标准局先淘汰暗蚀最高者，撤离也躲不过这一步。其余玩家再比金币、纹章套分和封存技能分。四枚同纹章值 15 分，三枚只值 8 分。

![实机画面 · 选中盘蛇杖，在卖牌、装技能和暗箱之间取舍](docs/images/table.jpg)

### 换个规矩再来一局

**暗灯分金** 适合第一桌。熟悉后试试 **沉沙棋局**，掷骰抢工位，在六边形沙盘塌落前争夺中心。**十三堂规** 可从 14 条规则里选最多 3 条。

> **全桌关麦，试试「消标」。** 选「十三堂规」并勾选「消标」。同价出局，剩下的最高价获胜。两人都出 4 金，你出 2 金，反倒是你拿走这堆牌。

## 从哪里读代码

| 想改什么 | 入口 |
| --- | --- |
| 一张牌的三种用途 | [48 张卡牌数据](packages/rule-engine/data/cards_v1.json) · [效果与标签](packages/rule-engine/src/cards) |
| 让一局可以复现 | [确定性规则引擎](packages/rule-engine) · [机器人与模拟](packages/sim-bots) |
| 谁能看见哪张牌 | [逐席视图](packages/rule-engine/src/visibility/projector.ts) · [Zod 协议](packages/protocol) |
| 邀友、重连与教程 | [Colyseus 房间服务](apps/server) |
| 木桌、面具与灯光 | [Three.js 场景](apps/client/src/scene) · [材质与镜头](specs/tech-art) · [制作脚本](scripts/art) |

欢迎带着一局具体的牌来提 [Issue](https://github.com/Eamon857/turn-the-wick/issues)。最有用的反馈是你当时看到了什么、想做什么，以及哪一步和预想不同。

[开发与测试](CONTRIBUTING.md)　·　[素材来源及字体许可](ASSETS.md)　·　[MIT License](LICENSE)
