# Herdr Mod Atlas · 插件图鉴

在 Herdr 桌面端查看已安装插件、检查元数据，并按需运行加载诊断。

[English](README.md) · [参与开发](CONTRIBUTING.md) · [MIT 开源许可](LICENSE)

![Herdr Mod Atlas](preview.png)

## 能做什么

- 搜索插件名、描述、版本、软件包和安装路径。
- 按全部、自行安装、Herdr 内置、来源未知、配置异常筛选。
- 查看版本、入口文件、安装目录和快捷键。
- 按需复制选中插件的路径或诊断报告。
- 对单个插件运行 Herdr 原生加载检查，30 秒超时。
- 中英文切换，并记住语言、筛选和选中项。
- 宽面板左右分栏，窄面板使用列表与详情切换。
- 安装前校验、升级备份、旧版迁移、快捷键冲突检测和本地修改保护。

## 安装

需要支持原生 JavaScript Mods 的 Herdr App、Python 3.10+，并确保 herdr-app 在 PATH 中。开发及原生验证环境为 Linux / Herdr App 0.1.18。其他版本与系统需自行验证兼容性。使用插件不需要 Node.js 或 npm 依赖。

    git clone https://github.com/ecoreal/herdr-mod-atlas.git
    cd herdr-mod-atlas
    python3 install.py

按 Ctrl+Shift+M 打开，或在命令面板搜索 “Herdr Mod Atlas” / “插件图鉴”。也可以执行：

    herdr-app do mod.open '{"name":"mod-atlas"}'

安装器只复制本插件文件并合并快捷键。已有文件先备份到所选 App 目录的 backups/mod-atlas/ 下。可用 HERDR_APP_HOME 或 --app-home PATH 指定目录。

快捷键冲突时安装会停止。如希望通过命令面板打开，可使用：

    python3 install.py --no-shortcut

## 升级、迁移与卸载

    git pull --ff-only
    python3 install.py

安装器会识别自己安装的旧版 Mod Inspector，迁移为 mod-atlas，并更新对应打开快捷键。旧版未记录文件哈希，会先备份再迁移。新版会记录 SHA256；以后检测到本地文件被修改、增加或删除时，会停止覆盖。只有你确定要舍弃修改时才使用 --force。

卸载：

    python3 install.py --uninstall

卸载同样会备份，移除属于本插件的打开快捷键，并保护检测到的本地修改。其他插件与设置会保留。完整选项见 python3 install.py --help。

Herdr 自动生成的编辑器配置和类型声明不参与运行文件哈希。对外部编辑器采用乐观并发检查；异常回滚已有测试，但进程被强制终止或断电后，可能需要检查遗留安装锁及暂存目录再重试。

## 检查结果的含义

浏览只读取元数据，不会导入或执行其他插件的 JavaScript，也不访问网络。来源依据本机 Herdr 清单，不表示作者身份或安全性；清单缺失或异常时显示“来源未知”。

点击“运行检查”会执行选中插件的 herdr-app check，包括其初始化代码。通过仅表示初始加载正常，不代表所有异步功能、权限、Hook 或会话恢复能力都正常，更不是安全审计。刷新会清除上次检查结果。

“复制诊断”会将当前插件的元数据、快捷键及可用检查结果写入剪贴板，可能包含本地路径和错误输出；公开分享前请自行检查。插件不会自动上传这些信息。

本插件用于查看和诊断本机 Mods，不负责市场安装、自动升级或编码代理的会话恢复。

## 开发与验证

    npm test
    python3 -m unittest discover -s tests -p 'test_*.py' -v
    herdr-app check mods/mod-atlas

测试使用临时目录验证安装迁移与失败回滚。原生检查只覆盖初始加载，异步界面仍需单独实测。详细记录见 [VALIDATION.md](VALIDATION.md)，界面构建说明见 [RECIPE.md](RECIPE.md)。

采用 MIT 许可，由社区独立维护，非 Herdr 官方项目。
