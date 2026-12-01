import * as path from "node:path"
import { accessSync, constants, realpathSync, statSync } from "node:fs"
import { spawnSync } from "node:child_process"

export interface CommandPathGuidanceOptions {
  platform?: NodeJS.Platform
  pathValue?: string
}

/** The directory that contains the installed `specforge` and `specforged` binaries. */
export function resolveInstalledCliBinDirectory(
  userLevelDir: string,
  platform: NodeJS.Platform = process.platform,
): string {
  const pathApi = platform === "win32" ? path.win32 : path.posix
  return pathApi.join(userLevelDir, "sf-user", "bin")
}

function normalizePathEntry(value: string, platform: NodeJS.Platform): string {
  const pathApi = platform === "win32" ? path.win32 : path.posix
  const entry =
    platform === "win32" ? value.trim().replace(/^"|"$/g, "") : value
  const normalized = pathApi
    .normalize(entry)
    .replace(platform === "win32" ? /[\\\/]+$/ : /\/+$/, "")
  return platform === "win32"
    ? normalized.toLocaleLowerCase("en-US")
    : normalized
}

/** Lexical PATH membership only; this is not evidence that a command resolves. */
export function isDirectoryOnPath(
  directory: string,
  pathValue: string | undefined = process.env.PATH,
  platform: NodeJS.Platform = process.platform,
): boolean {
  if (!pathValue) return false
  const delimiter = platform === "win32" ? ";" : ":"
  const expected = normalizePathEntry(directory, platform)
  return pathValue
    .split(delimiter)
    .filter((entry) => entry.length > 0)
    .some((entry) => normalizePathEntry(entry, platform) === expected)
}

function quotePowerShellLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}

function quotePosixLiteral(value: string): string {
  return `'${value.replaceAll("'", `'"'"'`)}'`
}

export interface InstalledCommandResolution {
  status: "ready" | "missing" | "shadowed" | "unverified"
  expectedPath: string
  resolvedPath?: string
}

/** Read the native shell's lookup result without executing the discovered program. */
export function inspectInstalledCommand(
  userLevelDir: string,
  options: CommandPathGuidanceOptions = {},
): InstalledCommandResolution {
  const platform = options.platform ?? process.platform
  const pathApi = platform === "win32" ? path.win32 : path.posix
  const expectedPath = pathApi.join(
    resolveInstalledCliBinDirectory(userLevelDir, platform),
    platform === "win32" ? "specforge.exe" : "specforge",
  )
  const result = (
    status: InstalledCommandResolution["status"],
    resolvedPath?: string,
  ): InstalledCommandResolution => ({
    status,
    expectedPath,
    ...(resolvedPath ? { resolvedPath } : {}),
  })
  // A simulated platform cannot prove the host shell's resolution behavior.
  if (platform !== process.platform) return result("unverified")
  try {
    if (!statSync(expectedPath).isFile()) return result("missing")
    accessSync(
      expectedPath,
      platform === "win32" ? constants.F_OK : constants.X_OK,
    )
  } catch {
    return result("missing")
  }

  const env = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) =>
        key.toLowerCase() !== "path" &&
        key !== "ENV" &&
        key !== "BASH_ENV" &&
        !key.startsWith("BASH_FUNC_"),
    ),
  )
  env.PATH = options.pathValue ?? process.env.PATH ?? ""
  let shell: string
  let args: string[]
  if (platform === "win32") {
    if (!process.env.SystemRoot) return result("unverified")
    shell = path.join(
      process.env.SystemRoot,
      "System32",
      "WindowsPowerShell",
      "v1.0",
      "powershell.exe",
    )
    args = [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); $PSModuleAutoLoadingPreference='None'; " +
        "$c = @(Get-Command -Name specforge -CommandType Application,ExternalScript -ErrorAction SilentlyContinue); " +
        "if ($c.Count -gt 0) { [Console]::Write($c[0].Path) }; exit 0",
    ]
  } else if (platform === "linux" || platform === "darwin") {
    shell = "/bin/sh"
    // POSIX shells use different nonzero statuses for an absent command.
    // Normalize only the completed lookup; spawn errors and stderr stay rejected.
    args = ["-c", "if command -v specforge; then exit 0; else exit 1; fi"]
  } else {
    return result("unverified")
  }
  const probe = spawnSync(shell, args, {
    env,
    encoding: "utf8",
    windowsHide: true,
    timeout: 5000,
    maxBuffer: 64 * 1024,
  })
  if (probe.error || probe.signal || (probe.status !== 0 && probe.status !== 1))
    return result("unverified")
  const found = probe.stdout.trim()
  if (!found) return result(probe.stderr.trim() ? "unverified" : "missing")
  if (probe.status !== 0 || /[\r\n\0]/u.test(found)) return result("unverified")
  const resolvedPath = path.resolve(found)
  try {
    if (!statSync(resolvedPath).isFile()) return result("unverified")
    accessSync(
      resolvedPath,
      platform === "win32" ? constants.F_OK : constants.X_OK,
    )
    const actual = realpathSync.native(resolvedPath)
    const expected = realpathSync.native(expectedPath)
    const equal =
      platform === "win32"
        ? actual.toLocaleLowerCase("en-US") ===
          expected.toLocaleLowerCase("en-US")
        : actual === expected
    return result(equal ? "ready" : "shadowed", resolvedPath)
  } catch {
    return result("unverified")
  }
}

/** User-initiated instructions only. Generating these strings does not change PATH. */
export function buildPathSetupCommands(
  binDirectory: string,
  platform: NodeJS.Platform,
): string[] {
  if (platform === "win32") {
    return [
      `$sfBin = ${quotePowerShellLiteral(binDirectory)}`,
      `$sfHasPath = { param([string]$value) @($value -split ';' | ForEach-Object { $_.Trim().Trim('"').TrimEnd('\\', '/') }) -contains $sfBin.TrimEnd('\\', '/') }`,
      `$sfUserPath = [Environment]::GetEnvironmentVariable('Path', 'User'); if (-not (& $sfHasPath $sfUserPath)) { [Environment]::SetEnvironmentVariable('Path', ($sfBin + $(if ($sfUserPath) { ';' + $sfUserPath })), 'User') }`,
      `if (-not (& $sfHasPath $env:Path)) { $env:Path = $sfBin + $(if ($env:Path) { ';' + $env:Path }) }`,
      "Remove-Variable sfBin, sfHasPath, sfUserPath -ErrorAction SilentlyContinue",
    ]
  }
  const quoted = quotePosixLiteral(binDirectory)
  return [
    `case ":\${PATH-}:" in *:${quoted}:*) ;; *) export PATH=${quoted}\${PATH:+":$PATH"} ;; esac`,
  ]
}

/**
 * Produce deterministic, copy-pasteable guidance without mutating PATH.
 * PATH is user-owned environment state and is deliberately not part of the
 * install/upgrade filesystem transaction.
 */
export function buildCommandPathGuidance(
  userLevelDir: string,
  options: CommandPathGuidanceOptions = {},
): string[] {
  const platform = options.platform ?? process.platform
  const binDirectory = resolveInstalledCliBinDirectory(userLevelDir, platform)
  const resolution = inspectInstalledCommand(userLevelDir, options)
  const scopeNote =
    "   检查使用安装器继承的环境；终端中的同名别名或函数请另行核对。"
  if (resolution.status === "ready") {
    return [
      `   CLI 命令目录: ${binDirectory}`,
      `   CLI 可用: specforge 解析到 ${resolution.resolvedPath}`,
      scopeNote,
    ]
  }
  const diagnostic =
    resolution.status === "shadowed"
      ? `   ⚠ 同名命令优先解析到 ${resolution.resolvedPath}；请处理路径冲突后再核验。`
      : resolution.status === "missing"
        ? "   ⚠ 未找到可解析的已安装 CLI；请先确认安装完整，再配置 PATH。"
        : "   ⚠ 无法核实 CLI 命令解析；不得据此判断 CLI 已可用。"
  return [
    `   CLI 命令目录: ${binDirectory}`,
    diagnostic,
    scopeNote,
    platform === "win32"
      ? "   PowerShell 一次性 PATH 配置（可重复执行）:"
      : "   POSIX shell PATH 配置（可重复执行）:",
    ...buildPathSetupCommands(binDirectory, platform).map(
      (command) => `   ${command}`,
    ),
    platform === "win32"
      ? "   在当前窗口及新终端用 Get-Command specforge 核对结果，应指向上述 CLI 目录。"
      : "   将同一行加入 shell profile；在当前及新终端用 command -v specforge 核对结果。",
  ]
}
