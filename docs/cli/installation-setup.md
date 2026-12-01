# CLI 安装与运行配置

> Role: DERIVED OPERATING DOCUMENTATION。

CLI 与 daemon 由 SpecForge user-level installer 从当前仓库发布资产安装：

```bash
bun install --frozen-lockfile
bun scripts/prepare-current-release.ts
bun scripts/sf-installer.ts install
bun scripts/sf-installer.ts verify
```

源码安装必须先执行准备脚本；它构建当前 workspace、本机运行文件和正式 Manifest，并通过发布预检。Windows D23 资产需要 Node 24.19.0 x64 与 .NET Framework C# 编译器；指定 Node 资产源可使用 `SPECFORGE_VERIFICATION_NODE_SOURCE`。详见[安装前提与平台边界](../user/install.md)。完整且已核验的同平台发布资产无需重新构建。

安装位置：

```text
<OpenCode config>/sf-user/bin/specforge[.exe]
<OpenCode config>/sf-user/bin/specforged[.exe]
<OpenCode config>/specforge-manifest.json
```

Installer 不静默修改用户 PATH。安装/升级成功回执会显示实际 CLI 目录，并用原生命令查找核验 `specforge` 是否解析到本次安装文件；仅有目录出现在 PATH 中不算可用。检查不执行查找到的程序，也不加载 shell profile。无法完成查找、找不到文件、或优先命中另一份同名程序时，回执分别说明，不报告可用。父终端中自行定义的别名或函数还需在该终端核对。

需要配置时，复制回执中的一次性命令；重复执行不会重复加入已有目录。默认 Windows 配置根的等价命令是：

```powershell
$sfBin = "$HOME\.config\opencode\sf-user\bin"
$sfHasPath = { param([string]$value) @($value -split ';' | ForEach-Object { $_.Trim().Trim('"').TrimEnd('\', '/') }) -contains $sfBin.TrimEnd('\', '/') }
$sfUserPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not (& $sfHasPath $sfUserPath)) {
  [Environment]::SetEnvironmentVariable('Path', ($sfBin + $(if ($sfUserPath) { ';' + $sfUserPath })), 'User')
}
if (-not (& $sfHasPath $env:Path)) {
  $env:Path = $sfBin + $(if ($env:Path) { ';' + $env:Path })
}
Remove-Variable sfBin, sfHasPath, sfUserPath -ErrorAction SilentlyContinue
Get-Command specforge
```

设置 `OPENCODE_CONFIG_DIR` 时必须使用成功回执显示的实际目录，不要照抄默认目录。Linux/macOS 在当前 POSIX shell 执行回执中的 `case ... export PATH=...`，并把同一行加入 shell profile；这一条件式会保留已存在的目录，不重复前置。使用其他语法的 shell 时需按其配置方法设置。

配置后在当前窗口和新终端分别核验：PowerShell 使用 `Get-Command specforge`，POSIX shell 使用 `command -v specforge`，结果应指向回执中的 CLI 目录。如同名程序、别名或函数优先命中，先处理该冲突；重复配置 PATH 不会替你删除别的安装或覆盖别名。绝对路径只用于首次诊断；日常操作统一使用 `specforge`。不要改用 npm-global 安装或 `npx specforge`，它们不是当前部署合同。

首次启动：

```bash
specforge daemon start --detach
specforge daemon status
specforge daemon restart
specforge daemon stop
```

Daemon 成功后会写 `<OpenCode config>/sf-user/runtime/handshake.json`。该文件由 daemon 拥有，包含实际端口和认证信息；不得手工生成。独立健康核验可以读取其中的端口并请求：

```text
http://127.0.0.1:<port>/api/v1/healthz
```

升级使用 `bun scripts/sf-installer.ts upgrade`，随后执行 `verify` 并重启 OpenCode；是否重启 daemon取决于发布变更，不能由 Thin Plugin 代办。卸载前先执行 `specforge daemon stop`，再运行 `bun scripts/sf-installer.ts uninstall`。
