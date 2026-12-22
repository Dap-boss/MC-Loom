# MC SGUI

## [直接打开 MC SGUI 在线预览 ↗](https://rust888.helioho.st/mcloom/MC-Loom-offline.html)

在浏览器打开即可使用，可导入资源包，也可直接查看原版。

源码公开，默认仅限非商业使用。商用请先[联系维护者申请授权](#许可与声明)。

MC SGUI（仓库名 MC Loom）是一个面向《我的世界》Java 版资源包作者和玩家的浏览器预览工具。它可以用原版资源或导入的资源包预览容器界面、物品、方块、实体、字体和声音，也可以检查多个资源包叠加后的覆盖关系。

> 本项目是 Minecraft 社区工具，与 Mojang 或 Microsoft 无隶属关系，也未获其认可。

## 下载成品

从 [GitHub Releases](https://github.com/Dap-boss/MC-Loom/releases/latest) 下载下表中的文件。

| 产物 | 怎么打开 | 包含内容 |
| --- | --- | --- |
| [MC-SGUI-Preview.zip](https://github.com/Dap-boss/MC-Loom/releases/latest/download/MC-SGUI-Preview.zip) | 解压整个 ZIP，双击 `MC-Loom-offline.html` | 完整套件，包含下表的十个页面 |
| [MC-Loom-offline.html](https://github.com/Dap-boss/MC-Loom/releases/latest/download/MC-Loom-offline.html) | 下载后直接双击 | 单文件容器预览，内置原版兜底、物品材质栏和容器交互。需要其他页面时请下载完整套件 |

## 使用方法

1. 首次打开时选择一个或多个 Java 版资源包 ZIP，或点「跳过」查看原版。也可以在右上角随时更换资源包。
2. 在资源包列表中调整优先级。越靠上的包优先级越高。普通贴图同路径发生冲突时，优先使用上层包。字体、语言、声音事件和图集有各自的叠加规则，可以用「资源包检查」查看。
3. 从顶部切换预览工具。可在「资源包检查」定位覆盖关系，再到对应页面核对显示或试听结果。

## 功能一览

| 页面 | 可以检查什么 |
| --- | --- |
| 容器预览 | 容器背景、槽位、物品图标、鼠标悬停提示及基础物品交互 |
| 方块预览 | 可旋转的方块模型、可选的方块状态及动画贴图帧 |
| 实体预览 | 可旋转的实体模型、幼年或其他形态、可用的动画和包内替换贴图 |
| 玩家皮肤 | 玩家模型和导入皮肤的展示效果 |
| 贴图预览 | 浏览和放大资源包贴图，检查原图细节 |
| 字体预览 | 输入自己的文字，查看可用字形和替换效果 |
| 声音预览 | 按声音事件查看样本，分别试听包内声音与原版声音 |
| 着色器预览 | 查看着色器源码和相关定义文件 |
| 资源包检查 | 检查资源包结构、加载优先级、覆盖和合并情况 |
| 资源文件预览 | 浏览包内路径，直接查看可预览的图片、音频和文本文件 |

## 仓库结构

- [preview/](preview/) 放十个可直接打开的成品页面。下载源码后，从 [容器预览](preview/MC-Loom-offline.html) 进入。
- [source/](source/) 放网页源码、构建脚本、版本数据与构建所用的资源。[data/](source/data/) 提供版本配置，[tools/](source/tools/) 用于重建页面。直接使用成品时只需要 `preview/` 或 Releases 下载包。

## 注意事项

- 导入标准 Java 版资源包 ZIP，包内应有 `pack.mcmeta` 和 `assets/`。如果 ZIP 里面还有另一个资源包 ZIP，请导入内层文件。
- 导入的 ZIP 由浏览器本地读取。在线版的同站页面可以复用当前资源包栈。本地直接打开 HTML 时，浏览器可能隔离各个文件的存储，跨页后可能需要重新导入。
- 容器的原版兜底和声音目录使用 Java 26.4 数据。实体模型页的数据基线为 Java 26.1.2。版本选项会影响可见条目，资源包中的部分新旧贴图路径也可能不同。
- 容器单文件可离线预览。完整套件的声音页播放原版样本时需要联网，资源包自身提供的样本由本地 ZIP 读取。
- 着色器页面提供文件与源码预览。完整光影、模组专用规则及游戏内最终效果，请在对应版本的游戏环境里验证。

## 贡献者

项目维护者为 [Dap-boss](https://github.com/Dap-boss)，DeepSeek 和 GPT 参与辅助开发。发现问题时，可以在 [GitHub Issues](https://github.com/Dap-boss/MC-Loom/issues) 附上预览页面、游戏版本、资源包名称和复现方法。

## 许可与声明

本仓库当前版本中，维护者有权授权的项目自有代码采用 [PolyForm Noncommercial License 1.0.0](LICENSE)。可按该许可作非商业使用、修改和分享。

商业用途请事先取得维护者 [Dap-boss](https://github.com/Dap-boss) 的书面授权。申请可通过 [GitHub Issues](https://github.com/Dap-boss/MC-Loom/issues/new?title=Commercial%20license%20request) 提交，简要说明用途和拟使用的版本。

此前按 [Unlicense](https://unlicense.org/) 发布的版本（含 `preview-1`）继续适用原许可。Minecraft 的名称、商标和原版资源，以及示例资源包、第三方库，适用各自权利方的条款。参见 [Minecraft 粉丝与创作者使用指南](https://www.minecraft.net/zh-hans/usage-guidelines)。
