<div align="center">

<a href="https://eamon857.github.io/turn-the-wick/?solo=1"><img width="100%" src="docs/images/play.jpg" alt="拨灯见鬼 · TURN THE WICK · 入席对战三名 AI"></a>

### [▶ 入席对战三名 AI](https://eamon857.github.io/turn-the-wick/?solo=1)

**暗牌竞价　·　3–6 人桌游　·　公开试玩为单人桌**

[90 秒新手教程](https://eamon857.github.io/turn-the-wick/?practice=1)　·　[手机轻量版](https://eamon857.github.io/turn-the-wick/?solo=1#lite)　·　[沉沙棋局](https://eamon857.github.io/turn-the-wick/?solo=sand)　·　[和朋友联机](#和朋友联机)　·　[English](README.en.md)

</div>

## 第四枚鸦纹章，值不值得赌？

你已经攒了三枚鸦纹章，值 **8 分**。第四枚能让它们一共值 **15 分**。掌灯人偏偏把最后一枚鸦纹章和一张暗牌放在同一堆。

蓝灯刚刚熄灭。只有他看过那张牌上的暗蚀标记。

<p align="center"><img width="100%" src="docs/images/blue.jpg" alt="蓝灯照亮牌桌，掌灯人可以查看暗牌上的标记。"></p>

**出高价把这堆买走，还是让给下家？** 终局先淘汰暗蚀最高的人。哪怕你账面第一，哪怕你早已撤离，都逃不过这次清算。

## 一盏灯，四次选择

1. **分堆。** 轮到你掌灯，花灯油照暗牌，把好牌和风险搭在一起。别人先挑，剩下的归你。
2. **抢堆。** 大家同时选。撞上同一堆就出价，掌灯人决定卖给谁，并收走那笔金币。
3. **用牌。** 卖牌换金币和纹章，装进木槽等技能发动，或打出第三种效果。你也可以往暗箱里塞一场灾祸。
4. **撤离。** 正式局从第四轮起能拉杆离桌。每走一个人，留下的人下一轮就更危险。躲过终局淘汰的人再比金币、纹章套分和封存技能分。

<p align="center"><img width="100%" src="docs/images/table.jpg" alt="暖灯下选中盘蛇杖，在卖牌、装备技能和暗箱之间取舍。"></p>

<details>
<summary><strong>加一条「消标」堂规。两位朋友各出 4 金，你出 2 金，谁拿走这堆？</strong></summary>

**你拿走。** 两个 4 金互相抵消，2 金成了剩下的最高价。开「十三堂规」时可以从 14 条里挑最多 3 条组合。换成「沉沙棋局」，还要掷骰抢工位，在沙盘塌落前占住中心。

</details>

### 第一次入席

[跟着教程拨一次灯](https://eamon857.github.io/turn-the-wick/?practice=1)，用两轮学会分堆、出牌和撤离。公开试玩在浏览器本地运行，免登录，刷新后重新开局。

<p align="center"><img width="100%" src="docs/images/tutorial.jpg" alt="教程首轮，点击桌上的油灯查看暗牌。"></p>

## 和朋友联机

上方的公开试玩是独立的单人桌。想和朋友同桌时，只需要一位桌主运行联机版。

在一台装有 **Node.js 24** 和 **pnpm 11.25.0** 的电脑上运行以下命令。其他玩家只需浏览器。

```sh
git clone https://github.com/Eamon857/turn-the-wick.git
cd turn-the-wick
pnpm install --frozen-lockfile
pnpm dev
```

在桌主电脑打开 `http://localhost:5173/`。游戏界面为简体中文。

- **朋友在身边**　连接同一可信局域网，点「创建房间」，分享桌内二维码或链接。凑齐 3–6 席后，其他人点「准备入席」，桌主点「开始对局」。人少可以添加 AI。
- **手机跑不动 3D**　首页右上角切到「轻量牌桌」。两种画面能在同一桌玩。

> 开发服务默认监听局域网。请勿将开发端口直接暴露到公网。这里提供可自行运行的源码，仓库不连接任何私人牌桌。

<details>
<summary>规则引擎、联机服务与美术制作</summary>

## 从哪里读代码

| 想改什么 | 入口 |
| --- | --- |
| 一张牌的三种用途 | [48 张卡牌数据](packages/rule-engine/data/cards_v1.json) · [效果与标签](packages/rule-engine/src/cards) |
| 让一局可以复现 | [确定性规则引擎](packages/rule-engine) · [机器人与模拟](packages/sim-bots) |
| 谁能看见哪张牌 | [逐席视图](packages/rule-engine/src/visibility/projector.ts) · [Zod 协议](packages/protocol) |
| 邀友、重连与教程 | [Colyseus 房间服务](apps/server) |
| 木桌、面具与灯光 | [Three.js 场景](apps/client/src/scene) · [材质与镜头](specs/tech-art) · [制作脚本](scripts/art) |

欢迎带着一局具体的牌来提 [Issue](https://github.com/Eamon857/turn-the-wick/issues)。最有用的反馈是你当时看到了什么、想做什么，以及哪一步和预想不同。

</details>

[参与开发](CONTRIBUTING.md)　·　[素材与字体许可](ASSETS.md)　·　[MIT](LICENSE)

---

<p align="center">换一桌　·　<a href="https://github.com/Eamon857/dead-spin">空膛加注 · 吹牛抓鬼</a>　 / 　<a href="https://github.com/Eamon857/blind-skies">盲空 · 双人空战</a></p>
