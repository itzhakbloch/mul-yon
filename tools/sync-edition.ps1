param(
  [Parameter(Mandatory = $true)]
  [string]$TargetRepo,
  [string[]]$SkipCommits = @(),
  [string]$UpstreamRemote = "upstream",
  [string]$Branch = "master"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $TargetRepo)) {
  throw "TargetRepo path does not exist: $TargetRepo"
}

$resolvedRepo = (Resolve-Path -LiteralPath $TargetRepo).Path
$gitDir = Join-Path $resolvedRepo ".git"
if (-not (Test-Path -LiteralPath $gitDir)) {
  throw "TargetRepo is not a git repository: $resolvedRepo"
}

Push-Location $resolvedRepo
try {
  $remotes = git remote
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to read git remotes in $resolvedRepo"
  }
  if (-not ($remotes -contains $UpstreamRemote)) {
    throw "Remote '$UpstreamRemote' is not configured in $resolvedRepo"
  }

  $dirty = git status --porcelain
  if ($LASTEXITCODE -ne 0) {
    throw "Failed to inspect git status in $resolvedRepo"
  }
  if ($dirty) {
    throw "TargetRepo has uncommitted changes. Commit or stash before syncing."
  }

  Write-Host "[sync-edition] Fetching $UpstreamRemote/$Branch..."
  git fetch $UpstreamRemote $Branch
  if ($LASTEXITCODE -ne 0) {
    throw "git fetch $UpstreamRemote $Branch failed."
  }

  foreach ($sha in $SkipCommits) {
    if ([string]::IsNullOrWhiteSpace($sha)) { continue }
    $trimmed = $sha.Trim()
    git merge-base --is-ancestor $trimmed HEAD
    if ($LASTEXITCODE -eq 0) {
      Write-Host "[sync-edition] Skip commit $trimmed is already an ancestor; skipping."
      continue
    }
    Write-Host "[sync-edition] Recording skip commit $trimmed with merge -s ours..."
    git merge -s ours --no-edit $trimmed
    if ($LASTEXITCODE -ne 0) {
      throw "git merge -s ours $trimmed failed."
    }
  }

  Write-Host "[sync-edition] Merging $UpstreamRemote/$Branch..."
  git merge --no-edit "$UpstreamRemote/$Branch"
  if ($LASTEXITCODE -ne 0) {
    throw "git merge $UpstreamRemote/$Branch encountered conflicts. Resolve manually in $resolvedRepo."
  }

  $headSha = git rev-parse --short HEAD
  Write-Host "[sync-edition] Sync complete. Target HEAD is now $headSha."
} finally {
  Pop-Location
}
