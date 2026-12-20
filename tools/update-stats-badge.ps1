<#
.SYNOPSIS
Refreshes the SimplySay README badge and demo stats and pauses so you can read the output.

.DESCRIPTION
Runs the Node.js updater and displays its output in this window. The default
refresh changes local files only. From File Explorer, choose Run with PowerShell.

.PARAMETER Publish
From a clean main branch, refresh the badge and demo stats, show the Git diff, and ask
before committing and pushing.

.EXAMPLE
.\tools\update-stats-badge.ps1

.EXAMPLE
.\tools\update-stats-badge.ps1 -Publish
#>
[CmdletBinding()]
param([switch]$Publish)

$exitCode = 1
try {
    $node = Get-Command node -CommandType Application -ErrorAction Stop | Select-Object -First 1
    $updater = Join-Path $PSScriptRoot 'update-stats-badge.mjs'
    [string[]]$updaterArgs = @()
    if ($Publish) { $updaterArgs += '--publish' }

    if ($Publish) {
        Write-Host 'Refreshing the badge and demo stats for review before publishing.'
    } else {
        Write-Host 'Refreshing the badge and demo stats locally.'
    }
    & $node.Source $updater @updaterArgs
    $exitCode = $LASTEXITCODE
    if ($exitCode -ne 0) {
        [Console]::Error.WriteLine("Badge updater exited with code $exitCode.")
    }
} catch {
    [Console]::Error.WriteLine($_.Exception.Message)
} finally {
    try {
        $null = Read-Host 'Press Enter to close the badge updater' -ErrorAction Stop
    } catch {
        # A non-interactive host cannot pause. Keep the updater's exit code.
    }
}
exit $exitCode
