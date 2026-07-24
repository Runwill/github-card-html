[CmdletBinding()]
param(
  [Parameter(Position = 0)]
  [ValidateSet('Menu', 'Backup', 'Restore')]
  [string]$Action = 'Menu',

  [string]$MongoHost = '127.0.0.1:27017',
  [string]$MongoUri = $env:MONGODB_TOOLS_URI,
  [string]$MongoToolsPath,
  [string]$BackupPath,
  [switch]$DryRun,
  [switch]$Yes
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$DefaultBackupRoot = Join-Path ([Environment]::GetFolderPath('Desktop')) 'mongoDB_backup'

function Resolve-ExistingDirectory {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Label
  )

  $resolved = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Path)
  if (-not (Test-Path -LiteralPath $resolved -PathType Container)) {
    throw "$Label does not exist: $resolved"
  }
  return $resolved
}

function Resolve-MongoTool {
  param([Parameter(Mandatory = $true)][string]$Name)

  $fileName = "$Name.exe"
  if ($MongoToolsPath) {
    $candidate = Join-Path $MongoToolsPath $fileName
    if (Test-Path -LiteralPath $candidate -PathType Leaf) {
      return $candidate
    }
    throw "MongoDB tool not found: $candidate"
  }

  $command = Get-Command $fileName -ErrorAction SilentlyContinue
  if ($command) {
    return $command.Source
  }

  $candidate = Join-Path ${env:ProgramFiles} "MongoDB\Tools\100\bin\$fileName"
  if (Test-Path -LiteralPath $candidate -PathType Leaf) {
    return $candidate
  }

  throw "MongoDB tool '$fileName' was not found. Install MongoDB Database Tools or pass -MongoToolsPath."
}

function Get-MongoConnectionArguments {
  if ($MongoUri) {
    return @('--uri', $MongoUri)
  }
  return @('--host', $MongoHost)
}

function Show-MongoTarget {
  if ($MongoUri) {
    Write-Host 'MongoDB target: MONGODB_TOOLS_URI (value hidden).'
    return
  }
  Write-Host "MongoDB target: $MongoHost"
}

function Invoke-CheckedCommand {
  param(
    [Parameter(Mandatory = $true)][string]$FilePath,
    [Parameter(Mandatory = $true)][string[]]$Arguments,
    [Parameter(Mandatory = $true)][string]$Label,
    [string]$WorkingDirectory = $ProjectRoot,
    [switch]$RedactMongoUris
  )

  Write-Host "[$Label] $FilePath"
  if ($DryRun) {
    Write-Host "[$Label] Dry run: command was not executed."
    return
  }

  Push-Location $WorkingDirectory
  try {
    if ($RedactMongoUris) {
      & $FilePath @Arguments 2>&1 | ForEach-Object {
        $safeLine = [regex]::Replace([string]$_, '(mongodb(?:\+srv)?://)[^@\s/]+@', '$1***@')
        Write-Host $safeLine
      }
      $exitCode = $LASTEXITCODE
    }
    else {
      & $FilePath @Arguments
      $exitCode = $LASTEXITCODE
    }
    if ($exitCode -ne 0) {
      throw "$Label failed with exit code $exitCode."
    }
  }
  finally {
    Pop-Location
  }
}

function Confirm-Operation {
  param(
    [Parameter(Mandatory = $true)][string]$Prompt,
    [Parameter(Mandatory = $true)][string]$Expected
  )

  if ($DryRun -or $Yes) {
    return $true
  }

  $answer = Read-Host "$Prompt Type $Expected to continue"
  if ($answer -cne $Expected) {
    Write-Host 'Cancelled.'
    return $false
  }
  return $true
}

function Get-BackupOutputPath {
  if ($BackupPath) {
    return $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($BackupPath)
  }
  return Join-Path $DefaultBackupRoot (Get-Date -Format 'yyyyMMdd-HHmmss')
}

function Get-RestoreInputPath {
  if ($BackupPath) {
    return Resolve-ExistingDirectory -Path $BackupPath -Label 'Backup path'
  }

  if (Test-Path -LiteralPath (Join-Path $DefaultBackupRoot 'backend-project') -PathType Container) {
    return $DefaultBackupRoot
  }

  if (-not (Test-Path -LiteralPath $DefaultBackupRoot -PathType Container)) {
    throw "No backup path was supplied and the default backup directory does not exist: $DefaultBackupRoot"
  }

  $latest = Get-ChildItem -LiteralPath $DefaultBackupRoot -Directory |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
  if (-not $latest) {
    throw "No backup was found in: $DefaultBackupRoot"
  }
  return $latest.FullName
}

function Invoke-Backup {
  $tool = Resolve-MongoTool -Name 'mongodump'
  $outputPath = Get-BackupOutputPath
  $arguments = @(Get-MongoConnectionArguments) + @('--out', $outputPath, '--gzip')

  Show-MongoTarget
  Write-Host "Backup destination: $outputPath"
  Invoke-CheckedCommand -FilePath $tool -Arguments $arguments -Label 'backup' -RedactMongoUris:([bool]$MongoUri)
  if (-not $DryRun) {
    Write-Host "Backup completed: $outputPath"
  }
}

function Invoke-Restore {
  $tool = Resolve-MongoTool -Name 'mongorestore'
  $inputPath = Get-RestoreInputPath

  Write-Warning 'Restore uses --drop. Existing collections in the backup scope will be replaced.'
  Show-MongoTarget
  Write-Host 'Preserved namespace: backend-project.users'
  Write-Host "Backup source: $inputPath"
  if (-not (Confirm-Operation -Prompt 'Confirm database restore.' -Expected 'RESTORE')) {
    return
  }

  $arguments = @(Get-MongoConnectionArguments) + @(
    '--gzip',
    '--drop',
    '--nsExclude', 'backend-project.users',
    $inputPath
  )
  Invoke-CheckedCommand -FilePath $tool -Arguments $arguments -Label 'restore' -RedactMongoUris:([bool]$MongoUri)
  if (-not $DryRun) {
    Write-Host 'Restore completed.'
  }
}

function Show-Menu {
  Write-Host ''
  Write-Host 'Database maintenance'
  Write-Host '  1. Back up MongoDB'
  Write-Host '  2. Restore MongoDB (keeps backend-project.users)'
  Write-Host '  0. Exit'

  switch ((Read-Host 'Select an action').Trim()) {
    '1' { return 'Backup' }
    '2' { return 'Restore' }
    '0' { return $null }
    default { throw 'Unknown menu selection.' }
  }
}

try {
  if ($Action -eq 'Menu') {
    $selectedAction = Show-Menu
    if (-not $selectedAction) {
      exit 0
    }
    $Action = $selectedAction
  }

  switch ($Action) {
    'Backup' { Invoke-Backup }
    'Restore' { Invoke-Restore }
  }
}
catch {
  Write-Error $_
  exit 1
}
