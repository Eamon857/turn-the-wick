# 实体模型插槽

在本目录放入自制或获授权的静态 GLB。开发服务会重载改变的插槽。正式发布前运行 `pnpm build` 以重新生成清单，使用浏览器本地缓存时按版本拉取新文件。空插槽沿用程序化模型，损坏或缺少材质的文件不影响对局。

导出自包含 glTF 2.0 二进制，Y 朝上，正面朝 +Z。可以使用内嵌 PNG、JPEG、KTX2 / Basis Universal 纹理和 Draco 网格压缩。解码器随站点本地分发。不要引用外部 URL、相机、灯、骨骼或其他解码器。引擎按 `specs/tech-art/table_metrics.json` 中的框等比缩放，取外包框中心或底部定位。建议以米建模，应用缩放和旋转。模型替换仅涉及可见网格，客户端保留抓握、音效、物理碰撞、火焰、标签、灯光和动画。

六件道具由 `scripts/art/forge.py` 制作。席位面具由 `scripts/art/sculpt_mask.py` 生成。材质名 `Vigil.Brass`、`Chased`、`Bronze`、`Walnut`、`Ebony`、`Felt`、`Porcelain`、`Glaze`、`Rouge`、`Seal` 均用 `Vigil.` 前缀，可沿用桌面微表面贴图。自带法线或粗糙度贴图时完全使用作者材质。玻璃罩使用 `Vigil.Glass`，不写深度。
 
| 文件 | 锚点与约束 |
| --- | --- |
| lamp.glb | 油灯底面。玻璃罩留透光通道，不带侧边开关及火焰 |
| chest.glb | 箱身底面。箱盖沿模型负 Z 上棱旋转 |
| lid.glb | 箱盖中心。跟随铰链打开 |
| chip.glb | 筹码中心。使用原有圆柱碰撞体 |
| die.glb | 骰子中心。六个点面依次为 +Y、+Z、+X、−X、−Z、−Y，朝向由服务端点数校正 |
| lever.glb | 拉杆手柄中心。沿 X 轴放置握柄 |
| mask.glb | 彩绘狐面外壳中心。`Vigil.Gaze` 为一组可眨眼和转动的眼珠，`Vigil.Lacquer` 按座位换色，替换的模型可省略这两个材质 |
| table.glb | 圆桌面最高点。保留上方的桌毡和沙盘运动区 |
