<div align="center">

<a href="https://eamon857.github.io/turn-the-wick/?practice=1"><img src="docs/images/cover.jpg" width="100%" alt="TURN THE WICK · 拨灯见鬼"></a>

### [**▶ Play now · Guided tutorial**](https://eamon857.github.io/turn-the-wick/?practice=1)

[Play against three bots](https://eamon857.github.io/turn-the-wick/?solo=1)　·　[Lightweight mode](https://eamon857.github.io/turn-the-wick/?solo=1#lite)　·　[Hex board](https://eamon857.github.io/turn-the-wick/?solo=sand)

No account or install needed. Chinese UI. Single-player demo, resets on refresh.

**A browser tabletop game for 3–6 players**  
Hidden information · Set collection · Push your luck

[简体中文](README.md) · [Host multiplayer](#host-multiplayer) · [How a round works](#how-a-round-works) · [Contribute](#contribute)

</div>

You have three raven crests. A fourth would add seven points to your set. Your rival knows it, holds the lamp, and just slipped a face-down card under the raven. How much are you willing to pay?

In the classic game, whoever carries the most corruption at the final reveal is out, even if they have the highest score. Everyone else counts their gold, crest sets and sealed relics. From round four, you can pull the lever and walk away. Every player who leaves makes the next round more dangerous for those still at the table.

## Host multiplayer

Use **Node.js 24** and **pnpm 11.25.0** on the host computer. Other players just need a browser. The game interface is in Simplified Chinese.

```sh
git clone https://github.com/Eamon857/turn-the-wick.git
cd turn-the-wick
pnpm install --frozen-lockfile
pnpm dev
```

Open [localhost:5173](http://localhost:5173/) on the host.

| I want to… | Choose |
| --- | --- |
| Learn at my own pace | **新手教程** · a guided two-round game |
| Try a full game | **单人开局** · play against three bots |
| Host on a trusted local network | **创建房间** · share the room link or QR code with friends on the same network |
| Start with fewer than three people | **＋ 添加 AI** · fill empty seats with bots |

Guests select **准备入席** to ready up. Once at least three seats are filled and everyone is ready, the host selects **开始对局**. Voice chat is optional. Keep the development server on a trusted network.

## How a round works

![The lamp turned blue during the keeper’s turn](docs/images/blue.jpg)

1. **Split the loot.** The lampkeeper can burn oil to see corruption marks on hidden cards. They divide the cards into piles and pick last.
2. **Claim a pile.** Everyone else chooses secretly. If several players want the same pile, they offer gold. The keeper awards it and pockets the winning offer.
3. **Play a card.** Sell it for gold and a crest, equip a skill, or use its third effect. Some cards hide a disaster in the shared chest. Others let you counter one when the lid opens.
4. **Decide when to leave.** Pull the lever from round four onward or chase one more set. Even players who left face the final corruption check.

> **Try a silent auction.** Choose **十三堂规** and enable **消标**. Matching bids cancel each other out. If two rivals bid four gold apiece and you bid two, you win the pile.

For a different game, **沉沙棋局** adds dice placement and a shrinking hex board. **十三堂规** lets the host mix up to three of fourteen optional rules.

![Choosing how to play a card at a four-player table](docs/images/table.jpg)

## Contribute

| Where to start | What lives there |
| --- | --- |
| [Rule engine](packages/rule-engine) | Seeded game state, card effects, scoring and per-seat visibility |
| [Protocol](packages/protocol) | Zod schemas for actions, player views and ordered events |
| [Server](apps/server) | Authoritative Colyseus rooms, reconnection and the tutorial |
| [Client](apps/client) | React Three Fiber, Rapier physics and Web Audio |
| [Bots](packages/sim-bots) | Strategies and repeatable balance simulations |

Good first contributions include clearer card explanations, more readable phone layouts and tests for unusual bids. For rule changes, include the seed and action sequence so another player can reproduce the outcome. For visual bugs, include the browser, screen size and a screenshot with any room codes hidden.

```sh
pnpm typecheck && pnpm lint && pnpm test && pnpm build
```

Keep decisions in the rule engine. The server sends each seat only what that player may see, and the client animates those events in order.

[Contributing](CONTRIBUTING.md) · [Asset credits and fonts](ASSETS.md) · [MIT License](LICENSE)
