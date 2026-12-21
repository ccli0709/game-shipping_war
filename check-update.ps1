$ErrorActionPreference = "Stop"
$RepoUrl = "https://github.com/gamedev-skills/awesome-gamedev-agent-skills.git"
$LockPath = Join-Path $PSScriptRoot "skills-lock.json"

if (-not (Test-Path $LockPath)) {
    Write-Host "skills-lock.json not found. Installing skills..."
    npx --yes skills add gamedev-skills/awesome-gamedev-agent-skills -y
    exit $LASTEXITCODE
}

$lock = Get-Content $LockPath -Raw | ConvertFrom-Json
$localCommit = ($lock.skills.PSObject.Properties | Select-Object -First 1).Value.commit
$remoteLine = git ls-remote $RepoUrl HEAD
$remoteCommit = ($remoteLine -split "\s+")[0]

if (-not $remoteCommit) {
    Write-Warning "Failed to query remote HEAD. Falling back to npx skills check..."
    npx --yes skills check
    exit $LASTEXITCODE
}

if ($localCommit -eq $remoteCommit) {
    Write-Host "Up to date ($localCommit)"
    exit 0
}

Write-Host "Update available: $localCommit -> $remoteCommit"
npx --yes skills add gamedev-skills/awesome-gamedev-agent-skills -y
exit $LASTEXITCODE
