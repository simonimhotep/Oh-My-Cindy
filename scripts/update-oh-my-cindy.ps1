param(
  [ValidateSet('stable', 'beta', 'main')]
  [string]$Channel = 'stable',
  [string]$TargetRef = '',
  [switch]$CheckOnly,
  [switch]$ForceRebuild,
  [switch]$NoPush,
  [switch]$NonInteractive,
  [string]$TargetDir = 'D:\软件\Cindy-Custom',
  [string]$UpstreamUrl = 'https://github.com/makecindy/cindy.git',
  [string]$UpstreamBranch = 'main',
  [string]$LocalBranch = 'main'
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
$OutputEncoding = [System.Text.UTF8Encoding]::new($false)

$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$DesktopDir = Join-Path $RepoRoot 'apps\desktop'
$PackagedDir = Join-Path $DesktopDir 'out\Cindy-win32-x64'

function Write-Step([string]$Message) {
  Write-Host "`n==> $Message" -ForegroundColor Cyan
}

function Invoke-Checked {
  param(
    [Parameter(Mandatory)][string]$FilePath,
    [string[]]$Arguments = @(),
    [string]$WorkingDirectory = $RepoRoot
  )
  Push-Location $WorkingDirectory
  try {
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
      throw "命令执行失败（退出码 $LASTEXITCODE）：$FilePath $($Arguments -join ' ')"
    }
  } finally {
    Pop-Location
  }
}

function Get-GitOutput([string[]]$Arguments) {
  Push-Location $RepoRoot
  try {
    $output = & git @Arguments
    if ($LASTEXITCODE -ne 0) {
      throw "git 命令失败：$($Arguments -join ' ')"
    }
    return ($output -join "`n").Trim()
  } finally {
    Pop-Location
  }
}

function Ensure-UpstreamRemote {
  $remotes = (Get-GitOutput @('remote')) -split "`r?`n" | Where-Object { $_ }
  if ($remotes -notcontains 'upstream') {
    Write-Step "添加官方上游 remote：upstream -> $UpstreamUrl"
    Invoke-Checked -FilePath 'git' -Arguments @('remote', 'add', 'upstream', $UpstreamUrl)
  }
}

function Resolve-UpstreamTarget {
  if ($TargetRef) {
    $sha = Get-GitOutput @('rev-parse', '--verify', "$TargetRef^{commit}")
    $ver = if ($TargetRef -match '^v(\d+\.\d+\.\d+.*)$') { $Matches[1] } else { '' }
    return @{ Ref = $TargetRef; Label = $TargetRef; Sha = $sha; AppVersion = $ver }
  }

  if ($Channel -eq 'main') {
    $ref = "upstream/$UpstreamBranch"
    $sha = Get-GitOutput @('rev-parse', '--verify', "$ref^{commit}")
    return @{ Ref = $ref; Label = $ref; Sha = $sha; AppVersion = '' }
  }

  $tagsRaw = Get-GitOutput @('tag', '--list', 'v*', '--merged', "upstream/$UpstreamBranch", '--sort=-creatordate')
  $tags = @($tagsRaw -split "`r?`n" | Where-Object { $_ })
  $pattern = if ($Channel -eq 'stable') { '^v\d+\.\d+\.\d+$' } else { '^v\d+\.\d+\.\d+(-beta)?$' }
  $matched = @($tags | Where-Object { $_ -match $pattern })
  if ($matched.Count -eq 0) {
    throw "未在 upstream/$UpstreamBranch 上找到匹配的 $Channel 版本 tag。"
  }

  $picked = $matched[0]
  $sha = Get-GitOutput @('rev-parse', '--verify', "$picked^{commit}")
  $ver = $picked.TrimStart('v')
  return @{ Ref = $picked; Label = "$picked ($Channel)"; Sha = $sha; AppVersion = $ver }
}

function Assert-CleanMainCheckout {
  $currentBranch = Get-GitOutput @('branch', '--show-current')
  if ($currentBranch -ne $LocalBranch) {
    throw "当前分支是 '$currentBranch'，请先切到 '$LocalBranch' 分支再运行一键更新。"
  }
  $dirty = Get-GitOutput @('status', '--porcelain', '--untracked-files=no')
  $realDirty = @($dirty -split "`r?`n" | Where-Object { $_ })
  if ($realDirty.Count -gt 0) {
    throw "工作区有未提交的已跟踪文件改动，已中止以防覆盖：`n$($realDirty -join "`n")"
  }
}

function Wait-UntilPortableClosed([string]$InstallDir) {
  $normalized = $InstallDir.TrimEnd('\') + '\'
  while ($true) {
    $running = @(Get-Process -ErrorAction SilentlyContinue | Where-Object {
      $_.Path -and $_.Path.StartsWith($normalized, [System.StringComparison]::OrdinalIgnoreCase)
    })
    if ($running.Count -eq 0) {
      return
    }
    $pids = ($running | ForEach-Object { $_.Id }) -join ', '
    if ($NonInteractive) {
      throw "检测到绿色版 Cindy 正在运行（PID: $pids），请先彻底退出后重试。"
    }
    Write-Host "检测到绿色版 Cindy 正在运行（PID: $pids）。" -ForegroundColor Yellow
    Write-Host '请先彻底退出 Cindy（含右下角托盘图标），然后按回车继续（或按 Ctrl+C 取消）...' -ForegroundColor Yellow
    [void](Read-Host)
  }
}

function Deploy-PortableBundle([string]$SourceDir, [string]$DestDir) {
  if (-not (Test-Path (Join-Path $SourceDir 'Cindy.exe'))) {
    throw "未找到打包产物：$(Join-Path $SourceDir 'Cindy.exe')"
  }
  $parentDir = Split-Path -Parent $DestDir
  if (-not (Test-Path $parentDir)) {
    New-Item -ItemType Directory -Path $parentDir -Force | Out-Null
  }

  $stagingDir = "$DestDir.next"
  $backupDir = "$DestDir.prev"

  if (Test-Path $stagingDir) {
    Remove-Item -LiteralPath $stagingDir -Recurse -Force
  }

  Write-Step "复制到临时目录进行完整性校验：$stagingDir"
  Copy-Item -LiteralPath $SourceDir -Destination $stagingDir -Recurse -Force

  $sourceCount = (Get-ChildItem -LiteralPath $SourceDir -Recurse -File).Count
  $stagingCount = (Get-ChildItem -LiteralPath $stagingDir -Recurse -File).Count
  if ($sourceCount -ne $stagingCount -or -not (Test-Path (Join-Path $stagingDir 'resources\app.asar'))) {
    Remove-Item -LiteralPath $stagingDir -Recurse -Force -ErrorAction SilentlyContinue
    throw "复制校验失败：源文件数 $sourceCount，目标文件数 $stagingCount。"
  }

  Wait-UntilPortableClosed $DestDir

  if (Test-Path $backupDir) {
    Remove-Item -LiteralPath $backupDir -Recurse -Force
  }

  $movedOld = $false
  try {
    if (Test-Path $DestDir) {
      Move-Item -LiteralPath $DestDir -Destination $backupDir
      $movedOld = $true
    }
    Move-Item -LiteralPath $stagingDir -Destination $DestDir
  } catch {
    if ($movedOld -and (Test-Path $backupDir) -and -not (Test-Path $DestDir)) {
      Move-Item -LiteralPath $backupDir -Destination $DestDir -ErrorAction SilentlyContinue
    }
    throw "替换 $DestDir 失败（已保留/恢复旧版）：$($_.Exception.Message)"
  }

  Write-Host "已更新绿色版到：$DestDir（共 $stagingCount 个文件；上一版备份在 $backupDir）" -ForegroundColor Green
}

Write-Host "=== Oh-My-Cindy 一键同步更新（通道：$Channel；仓库：$RepoRoot）===" -ForegroundColor Green

Ensure-UpstreamRemote

Write-Step "拉取官方最新代码与版本标签（upstream/$UpstreamBranch + tags）"
Invoke-Checked -FilePath 'git' -Arguments @('fetch', 'upstream', $UpstreamBranch, '--tags')

$target = Resolve-UpstreamTarget
$targetRef = $target.Ref
$targetShort = $target.Sha.Substring(0, 10)

$countsRaw = Get-GitOutput @('rev-list', '--left-right', '--count', "$targetRef...$LocalBranch")
$parts = $countsRaw -split '\s+'
$behindCount = [int]$parts[0]
$aheadCount = [int]$parts[1]
$localHead = Get-GitOutput @('rev-parse', '--short', $LocalBranch)

Write-Host "目标基线：$($target.Label)（$targetShort）"
Write-Host "当前状态：本地 $LocalBranch ($localHead) 领先目标 $aheadCount 个提交，落后目标 $behindCount 个提交。"

if ($behindCount -gt 0) {
  Write-Host "`n官方新增提交预览（最多显示 15 条）：" -ForegroundColor Yellow
  $preview = Get-GitOutput @('log', '--oneline', '-n', '15', "$LocalBranch..$targetRef")
  Write-Host $preview
}

if ($CheckOnly) {
  Write-Host "`n[CheckOnly] 仅检查上游状态，未执行 rebase、打包或推送。" -ForegroundColor Green
  exit 0
}

Assert-CleanMainCheckout

if ($behindCount -eq 0 -and -not $ForceRebuild) {
  Write-Host "`n当前已基于最新目标版本 $($target.Label)，无需重新打包（如需强制重打请加 -ForceRebuild）。" -ForegroundColor Green
  exit 0
}

$didRebase = $false
if ($behindCount -gt 0) {
  Write-Step "将 Oh-My-Cindy 改动 rebase 到 $($target.Label)（$targetShort）"
  Push-Location $RepoRoot
  try {
    & git rebase $targetRef
    if ($LASTEXITCODE -ne 0) {
      Write-Host "`n检测到与官方更新冲突，正在自动回退 rebase 以保护当前工作区..." -ForegroundColor Red
      & git rebase --abort
      throw "自动 rebase 遇到冲突，已安全恢复原状（$localHead）。请把冲突信息交给 Cindy 协助解决后再重跑。"
    }
    $didRebase = $true
  } finally {
    Pop-Location
  }
}

$newHead = Get-GitOutput @('rev-parse', '--short', 'HEAD')
Write-Host "当前代码基准：$newHead" -ForegroundColor Green

Write-Step '同步依赖与运行时资产'
Invoke-Checked -FilePath 'node' -Arguments @('scripts/ensure-deps.mjs')
Invoke-Checked -FilePath 'node' -Arguments @('scripts/ensure-dev-runtime-assets.mjs')

Write-Step '运行工程门禁与自定义特效单测'
Invoke-Checked -FilePath 'node' -Arguments @('scripts/check-engineering-guards.mjs')
Invoke-Checked -FilePath 'node' -Arguments @(
  'node_modules/vitest/vitest.mjs', 'run',
  '--root', 'apps/desktop',
  'src/renderer/customEffects',
  'src/renderer/__tests__/designEffectsDiscipline.test.ts'
)

Write-Step '打包 Windows x64 免安装绿色版'
Invoke-Checked -FilePath 'node' -Arguments @('apps/desktop/scripts/build-remote-bundles.mjs')

Push-Location $RepoRoot
try {
  $endpointJson = & node -e "import('./scripts/shared/client-endpoint-build-env.mjs').then(m => console.log(JSON.stringify(m.desktopClientBuildEnv({ authRegion: 'global' }))))"
  if ($LASTEXITCODE -ne 0) {
    throw '读取桌面端构建端点配置失败。'
  }
} finally {
  Pop-Location
}
$endpointEnv = $endpointJson | ConvertFrom-Json

$prevEnv = @{
  NODE_ENV = $env:NODE_ENV
  CINDY_AUTH_REGION = $env:CINDY_AUTH_REGION
  VITE_CINDY_AUTH_REGION = $env:VITE_CINDY_AUTH_REGION
  VITE_ENDPOINT_MANIFEST_BASE_URL = $env:VITE_ENDPOINT_MANIFEST_BASE_URL
  VITE_ENDPOINT_MANIFEST_PEER_BASE_URL = $env:VITE_ENDPOINT_MANIFEST_PEER_BASE_URL
  APP_VERSION = $env:APP_VERSION
}

try {
  $env:NODE_ENV = 'production'
  $env:CINDY_AUTH_REGION = 'global'
  $env:VITE_CINDY_AUTH_REGION = $endpointEnv.VITE_CINDY_AUTH_REGION
  $env:VITE_ENDPOINT_MANIFEST_BASE_URL = $endpointEnv.VITE_ENDPOINT_MANIFEST_BASE_URL
  $env:VITE_ENDPOINT_MANIFEST_PEER_BASE_URL = $endpointEnv.VITE_ENDPOINT_MANIFEST_PEER_BASE_URL
  if ($target.AppVersion) {
    $env:APP_VERSION = $target.AppVersion
  }

  Invoke-Checked -FilePath 'node' -Arguments @(
    'scripts/forge-cli.mjs', 'package', '--platform', 'win32', '--arch', 'x64'
  ) -WorkingDirectory $DesktopDir
} finally {
  foreach ($entry in $prevEnv.GetEnumerator()) {
    if ($null -eq $entry.Value) {
      Remove-Item "Env:$($entry.Key)" -ErrorAction SilentlyContinue
    } else {
      Set-Item "Env:$($entry.Key)" $entry.Value
    }
  }
}

Deploy-PortableBundle -SourceDir $PackagedDir -DestDir $TargetDir

if (-not $NoPush -and $didRebase) {
  Write-Step "自动备份推送到 origin/$LocalBranch（--force-with-lease）"
  Invoke-Checked -FilePath 'git' -Arguments @('push', '--force-with-lease', 'origin', $LocalBranch)
}

Write-Host "`n=== Oh-My-Cindy 更新全部完成！双击 $TargetDir\Cindy.exe 即可使用 $($target.Label) + 自定义特效 ===" -ForegroundColor Green
