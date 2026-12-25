# Oh-My-Cindy 官方扩展包（桌宠插件 + 动态壁纸主题）

本目录保存适配 Cindy 官方原版（`v0.1.206+`）的轻量源码与主题配置，不修改 Cindy 客户端本体，官方自动更新时不受影响。

## 包含内容

1. **`omc-composer-pet/`**：鲸鱼娘 & Dario 桌面输入框互动宠物插件（`schemaVersion: 3` / `mcpApps.host.composerPet`）
   - 52px 紧凑尺寸，支持右键菜单切换角色、双击切换、按住拖动并记忆位置、减弱动态效果自动静止。
   - 成品包：`omc-composer-pet/omc-composer-pet-1.0.0.cindy`
2. **`themes/{kerr,galaxy,rain}/`**：三套 1080p 无缝循环动态壁纸的官方 v2 主题配置与静态兜底图
   - 卡冈图雅黑洞（24s 循环，锐化边缘 + 定向压高光）
   - 旋转银河系（36s 循环，压高光银心）
   - 夜雨闪电（24s 循环，稀疏雨丝 + 半天相连闪电）

## 新电脑快速安装 / 恢复

从本仓库的 GitHub Releases（`omc-addons-v1.0.0`）下载 4 个 `.cindy` 文件，直接拖入或双击导入官方版 Cindy 即可：

- `omc-composer-pet-1.0.0.cindy`（桌宠插件）
- `omc-theme-kerr.cindy`（卡冈图雅黑洞主题）
- `omc-theme-galaxy.cindy`（旋转银河系主题）
- `omc-theme-rain.cindy`（夜雨闪电主题）

> 切换上述主题时，若此前手动设置过自定义壁纸，请点一下「外观 → 壁纸 → 恢复默认」，即可自动跟随主题内置的动态壁纸。
