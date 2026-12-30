# 素材与许可 · Asset credits

[MIT](LICENSE) 适用于本项目的源代码、文档、卡牌数据及项目自制美术和声音。第三方字体和依赖沿用各自许可。

The project code, documentation, card data and original game assets are provided under the [MIT License](LICENSE) to the extent of the contributors’ rights. Third-party fonts and dependencies retain their own licenses.

| 资源 / Asset | 来源 / Source |
| --- | --- |
| [入场插画](apps/client/public/art) | 使用 OpenAI 图像工具为本项目生成。仓库横幅使用这幅插画和游戏字体。Original AI-generated foyer artwork, with project typography for the repository banner. |
| [3D 道具](apps/client/public/models) | 六个道具由 [forge.py](scripts/art/forge.py) 制作，面具来自 [sculpt_mask.py](scripts/art/sculpt_mask.py)。Self-contained GLB props and mask. |
| [木刻牌面](apps/client/src/scene/print.ts) | 客户端按牌面数据绘制。Cards are drawn at runtime. |
| [配乐](apps/client/public/sound) | [compose_score.py](scripts/art/compose_score.py) · 两首项目原创曲目，运行时加载 MP3。The composition tool uses Python, NumPy, SciPy and FFmpeg. |
| [拟音](apps/client/src/audio/foley.ts) | Web Audio 程序合成。Procedural effects. |
| [实机截图](docs/images) | 来自本地测试牌桌。Gameplay screenshots from a local test match. |

## 字体 · Fonts

以下字体按 SIL Open Font License 1.1 提供。中文字体子集由 [fonts.py](scripts/art/fonts.py) 生成。许可及版权说明随字体保留。

- [Noto Serif SC](apps/client/public/fonts/book-OFL.txt) · book / latin
- [Ma Shan Zheng](apps/client/public/fonts/seal-OFL.txt) · seal / title
- [Cormorant Garamond](apps/client/public/fonts/numbers-OFL.txt) · Fontsource

The fonts above remain under the SIL Open Font License 1.1. Keep the corresponding notices when distributing them. Package dependencies are installed separately via pnpm.
