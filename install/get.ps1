# Gets nntp2 and sets it up on Windows, from one line pasted into PowerShell:
#
#     irm https://raw.githubusercontent.com/facetcounter/nntp2/main/install/get.ps1 | iex
#
# It does what get.sh does on a Mac. It puts the code in the folder nntp2 in
# your user folder, or in $env:NNTP2_DIR, then runs install.cmd there, which
# asks before it signs you in. Run again, it gets the newest code first. It
# runs before there is a checkout, so it uses nothing from one.
#
# It runs inside the window it is pasted into. So it never says `exit`, which
# would close that window, and everything is in one block, which leaves no
# names behind. A download cut short has no end to the block, and runs nothing.
# Windows PowerShell 5.1 reads this file, as install.ps1 says.
& {
  # With Stop, 5.1 can end at the first line that git writes to stderr.
  $ErrorActionPreference = 'Continue'
  $repo = 'https://github.com/facetcounter/nntp2.git'

  function Test-Git {
    if (-not (Get-Command git -CommandType Application -ErrorAction SilentlyContinue)) { return $false }
    & git --version 2>$null | Out-Null
    return $LASTEXITCODE -eq 0
  }

  # Installs git, and finds it without a new window.
  function Get-Git {
    if (-not (Get-Command winget -CommandType Application -ErrorAction SilentlyContinue)) {
      Write-Host "nntp2 needs git, and winget, which would install it, is not here. Get git from"
      Write-Host "  https://git-scm.com/downloads/win"
      Write-Host "then open a new window and paste the line again."
      return
    }
    Write-Host "nntp2 needs git. Installing it. This can take a few minutes, and Windows may ask"
    Write-Host "you to allow it."
    & winget install --exact --id Git.Git --source winget
    $places = @($env:Path) + @('Machine', 'User' | ForEach-Object { [Environment]::GetEnvironmentVariable('Path', $_) })
    $env:Path = ($places | Where-Object { $_ }) -join ';'
    if (Test-Git) { return }
    Write-Host "Git was not found after installing. What it says above may be the reason. If it"
    Write-Host "says it is installed, open a new window. Then paste the line again."
  }

  # Whether the folder is the top of a checkout of nntp2. Git looks in the
  # folders above as well, so an empty folder inside a checkout is not one.
  function Test-Nntp2($dir) {
    $above = & git -C $dir rev-parse --show-prefix 2>$null
    if ($LASTEXITCODE -ne 0 -or $above) { return $false }
    return (& git -C $dir config --local remote.origin.url 2>$null) -match '/nntp2(\.git)?$'
  }

  if (-not (Test-Git)) {
    Get-Git
    if (-not (Test-Git)) { return }
  }

  $dir = if ($env:NNTP2_DIR) { $env:NNTP2_DIR.TrimEnd('\', '/') } else { Join-Path $env:USERPROFILE 'nntp2' }
  $installer = Join-Path $dir 'install\install.cmd'
  if (-not (Test-Path -LiteralPath $dir)) {
    Write-Host "Getting nntp2, into $dir"
    & git clone --quiet $repo $dir
    if ($LASTEXITCODE -ne 0) {
      Write-Host "nntp2 could not be downloaded. What it says above is the reason. If it is the"
      Write-Host "network, check your connection. Then paste the line again."
      return
    }
  } else {
    if (-not (Test-Nntp2 $dir)) {
      Write-Host "$dir is there already, and is not nntp2. Nothing was changed. To use"
      Write-Host "another folder, run this first, then paste the line again:"
      Write-Host '  $env:NNTP2_DIR = "$HOME\another-folder"'
      return
    }
    if (-not (Test-Path -LiteralPath $installer)) {
      # A clone that was stopped before git wrote every file. This writes only
      # the files that are missing, and never over one that is there. It also
      # fails when some are there, so what counts is whether install.cmd is.
      Write-Host "Some files in $dir are missing. Putting them back."
      & git -C $dir reset --quiet
      if ($LASTEXITCODE -eq 0) { & git -C $dir checkout-index --all --quiet }
      if (-not (Test-Path -LiteralPath $installer)) {
        Write-Host "The copy of nntp2 in $dir is not complete. Move that folder somewhere else,"
        Write-Host "then paste the line again."
        return
      }
    }
    Write-Host "nntp2 is in $dir already. Getting the newest version."
    # Only ever moves main forward, so it cannot lose work or touch me/.
    $updated = $false
    if ((& git -C $dir branch --show-current) -ceq 'main') {
      & git -C $dir pull --quiet --ff-only origin main
      $updated = $LASTEXITCODE -eq 0
    }
    if (-not $updated) { Write-Host "It could not be updated, so this goes on with the version that is there." }
  }
  & $installer
}
