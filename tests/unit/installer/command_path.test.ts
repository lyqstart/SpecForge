import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import * as path from "node:path"
import { tmpdir } from "node:os"
import { spawnSync } from "node:child_process"
import {
  buildCommandPathGuidance,
  buildPathSetupCommands,
  inspectInstalledCommand,
  isDirectoryOnPath,
  resolveInstalledCliBinDirectory,
} from "../../../scripts/lib/command-path"

describe("installed CLI PATH guidance", () => {
  let fixture: string
  beforeEach(() => {
    fixture = mkdtempSync(path.join(tmpdir(), "sf-command-path-"))
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    if (
      path.dirname(fixture) !== path.resolve(tmpdir()) ||
      !path.basename(fixture).startsWith("sf-command-path-")
    ) {
      throw new Error("UNEXPECTED_FIXTURE_PATH")
    }
    rmSync(fixture, { recursive: true, force: true })
  })
  const binaryName =
    process.platform === "win32" ? "specforge.exe" : "specforge"
  function installFixture(): { root: string; bin: string; executable: string } {
    const root = path.join(fixture, "install space's")
    const bin = resolveInstalledCliBinDirectory(root)
    mkdirSync(bin, { recursive: true })
    const executable = path.join(bin, binaryName)
    copyFileSync(process.execPath, executable)
    if (process.platform !== "win32") chmodSync(executable, 0o755)
    return { root, bin, executable }
  }
  it("does not claim availability when PATH contains a nonexistent install directory", () => {
    const root =
      process.platform === "win32"
        ? "C:\\NONEXISTENT-SF-PATH-PROBE\\opencode"
        : "/nonexistent-sf-path-probe/opencode"
    const bin = resolveInstalledCliBinDirectory(root)
    expect(
      buildCommandPathGuidance(root, { pathValue: bin }).join("\n"),
    ).not.toContain("CLI 可用")
  })
  it("resolves the CLI directory below the canonical user-level root", () => {
    expect(
      resolveInstalledCliBinDirectory(
        "C:\\Users\\test\\.config\\opencode",
        "win32",
      ),
    ).toBe("C:\\Users\\test\\.config\\opencode\\sf-user\\bin")
  })

  it("matches Windows PATH entries case-insensitively and by exact directory", () => {
    const bin = "C:\\Users\\Test\\.config\\opencode\\sf-user\\bin"
    expect(
      isDirectoryOnPath(
        bin,
        `C:\\Windows;${bin.toLowerCase()};C:\\Tools`,
        "win32",
      ),
    ).toBe(true)
    expect(
      isDirectoryOnPath(bin, `C:\\Windows;${bin}2;C:\\Tools`, "win32"),
    ).toBe(false)
  })

  it("requires native lookup to select the actual installed executable", () => {
    const { root, bin, executable } = installFixture()
    expect(inspectInstalledCommand(root, { pathValue: bin })).toEqual({
      status: "ready",
      expectedPath: executable,
      resolvedPath: executable,
    })
    const guidance = buildCommandPathGuidance(root, { pathValue: bin }).join(
      "\n",
    )
    expect(guidance).toContain(`CLI 可用: specforge 解析到 ${executable}`)
    expect(guidance).toContain("同名别名或函数请另行核对")
  })

  it("does not treat a real bin directory without the executable as available", () => {
    const root = path.join(fixture, "empty")
    const bin = resolveInstalledCliBinDirectory(root)
    mkdirSync(bin, { recursive: true })
    expect(inspectInstalledCommand(root, { pathValue: bin }).status).toBe(
      "missing",
    )
  })

  it("reports a missing PATH entry even if the installed binary exists", () => {
    const { root } = installFixture()
    if (process.platform !== "win32") {
      const lookup = spawnSync("/bin/sh", ["-c", "command -v specforge"], {
        env: { PATH: fixture },
        encoding: "utf8",
        timeout: 5000,
      })
      console.info("NATIVE_MISSING_COMMAND_LOOKUP", {
        status: lookup.status,
        stdout: lookup.stdout,
        stderr: lookup.stderr,
      })
      expect(lookup.error).toBeUndefined()
      expect(lookup.signal).toBeNull()
      expect(lookup.status).toBeGreaterThan(0)
      expect(lookup.stdout).toBe("")
      expect(lookup.stderr).toBe("")
    }
    expect(inspectInstalledCommand(root, { pathValue: fixture }).status).toBe(
      "missing",
    )
  })

  it("detects an earlier same-name command without executing it", () => {
    const { root, bin } = installFixture()
    const other = path.join(fixture, "other")
    mkdirSync(other)
    const marker = path.join(fixture, "must-not-exist")
    const shadow = path.join(
      other,
      process.platform === "win32" ? "specforge.cmd" : "specforge",
    )
    writeFileSync(
      shadow,
      process.platform === "win32"
        ? `@echo off\r\necho executed > "${marker}"\r\n`
        : `#!/bin/sh\nprintf executed > '${marker}'\n`,
    )
    if (process.platform !== "win32") chmodSync(shadow, 0o755)
    const pathValue = other + path.delimiter + bin
    expect(inspectInstalledCommand(root, { pathValue })).toMatchObject({
      status: "shadowed",
      resolvedPath: shadow,
    })
    expect(
      buildCommandPathGuidance(root, { pathValue }).join("\n"),
    ).not.toContain("CLI 可用")
    expect(existsSync(marker)).toBe(false)
  })

  it("does not claim a simulated other platform was inspected", () => {
    const { root, bin } = installFixture()
    expect(
      inspectInstalledCommand(root, {
        platform: process.platform === "win32" ? "linux" : "win32",
        pathValue: bin,
      }).status,
    ).toBe("unverified")
  })

  it.runIf(process.platform === "win32")(
    "reports unknown when the native lookup cannot start",
    () => {
      const { root, bin } = installFixture()
      vi.stubEnv("SystemRoot", fixture)
      expect(inspectInstalledCommand(root, { pathValue: bin }).status).toBe(
        "unverified",
      )
    },
  )

  it.runIf(process.platform !== "win32")(
    "rejects a nonexecutable POSIX binary",
    () => {
      const { root, bin, executable } = installFixture()
      chmodSync(executable, 0o644)
      expect(inspectInstalledCommand(root, { pathValue: bin }).status).toBe(
        "missing",
      )
    },
  )

  it("generates user-initiated Windows configuration without changing this process PATH", () => {
    const root = "C:\\Users\\test\\.config\\opencode"
    const before = process.env.PATH
    const guidance = buildCommandPathGuidance(root, {
      platform: "win32",
      pathValue: "C:\\Windows",
    }).join("\n")
    expect(guidance).toContain("[Environment]::SetEnvironmentVariable('Path'")
    expect(guidance).toContain("if (-not (& $sfHasPath $sfUserPath))")
    expect(guidance).toContain("if (-not (& $sfHasPath $env:Path))")
    expect(process.env.PATH).toBe(before)
  })

  it("emits POSIX shell guidance when the CLI directory is absent", () => {
    const guidance = buildCommandPathGuidance("/home/test/.config/opencode", {
      platform: "linux",
      pathValue: "/usr/bin",
    }).join("\n")
    expect(guidance).toContain('case ":${PATH-}:" in')
    expect(guidance).toContain("command -v specforge")
  })

  it("executes the actual native process-PATH guidance twice without adding duplicates", () => {
    const bin = path.join(fixture, "space's [literal]", "bin")
    const other = path.join(fixture, "other space")
    const commands = buildPathSetupCommands(bin, process.platform)
    const processOnly = commands.filter(
      (command) => !command.includes("SetEnvironmentVariable"),
    )
    expect(processOnly.join("\n")).not.toContain("SetEnvironmentVariable")
    const values = ["", other, bin + path.delimiter + other]
    if (process.platform === "win32")
      values.push(`"${bin.toUpperCase()}\\";${other}`)
    for (const value of values) {
      let executable: string
      let args: string[]
      if (process.platform === "win32") {
        const quote = (text: string) => `'${text.replaceAll("'", "''")}'`
        const body =
          "[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new(); $ErrorActionPreference='Stop';\n" +
          `$env:Path = ${quote(value)}\n` +
          processOnly.join("\n") +
          "\n$first = $env:Path\n" +
          processOnly.join("\n") +
          "\n[Console]::Write((@{first=$first;second=$env:Path}|ConvertTo-Json -Compress))"
        executable = path.join(
          process.env.SystemRoot!,
          "System32",
          "WindowsPowerShell",
          "v1.0",
          "powershell.exe",
        )
        args = [
          "-NoProfile",
          "-NonInteractive",
          "-EncodedCommand",
          Buffer.from(body, "utf16le").toString("base64"),
        ]
      } else {
        const quote = (text: string) => `'${text.replaceAll("'", `'"'"'`)}'`
        executable = "/bin/sh"
        args = [
          "-c",
          `PATH=${quote(value)}\n${processOnly.join("\n")}\nprintf '%s\\0' "$PATH"\n${processOnly.join("\n")}\nprintf '%s\\0' "$PATH"`,
        ]
      }
      const child = spawnSync(executable, args, {
        encoding: "utf8",
        windowsHide: true,
        timeout: 5000,
        maxBuffer: 64 * 1024,
        env: { ...process.env, ENV: "", BASH_ENV: "" },
      })
      expect(child.error).toBeUndefined()
      expect(child.status, child.stderr).toBe(0)
      const actual =
        process.platform === "win32"
          ? (JSON.parse(child.stdout) as { first: string; second: string })
          : {
              first: child.stdout.split("\0")[0],
              second: child.stdout.split("\0")[1],
            }
      expect(actual.first).toBe(actual.second)
      expect(isDirectoryOnPath(bin, actual.second)).toBe(true)
      if (value) expect(actual.second).toContain(other)
    }
  })
})
