# Sets up everything nntp2 needs on Windows. install.cmd runs it. It does what
# install.sh does on a Mac: the tools, then Node, then the npm packages, then
# signing in to GitHub, when the posts will be there. It says what each thing
# is, and asks before it signs in. With no terminal to ask at, it lists that
# instead. It changes no settings, and is safe to run again.
#
# It runs in Windows PowerShell 5.1, the one that comes with Windows. That one
# reads this file as plain ASCII, has no `&&`, and with ErrorActionPreference
# at Stop would end at the first line that a program writes to stderr. So this
# checks $LASTEXITCODE after each program.

$root = Split-Path -Parent $PSScriptRoot
$todo = @()
$newWindow = $false

function Have($what) { Write-Host "  ok       $what" }
function Missing($what) { Write-Host "  missing  $what" }

# Ends the installer when a step failed, and says what to do.
function Stop-Install($what) {
  Write-Host ""
  Write-Host $what
  Write-Host "Then run this again:"
  Write-Host "  cd `"$root`""
  Write-Host "  install\install.cmd"
  exit 2
}
$reason = "What it says above is the reason. If it is the network, check your connection."

# Whether someone is at a terminal to answer.
function Test-Terminal { return -not [Console]::IsInputRedirected }

# Asks a question that Enter answers with yes. With no terminal, the answer is no.
function Ask($question) {
  if (-not (Test-Terminal)) { return $false }
  return (Read-Host "$question [Y/n]") -match '^\s*(y|yes)?\s*$'
}

# Whether the posts will be on GitHub, which is the one host that is signed in to here.
function Test-OnGitHub {
  Write-Host ""
  Write-Host "Your posts are kept on a git host, such as GitHub or Codeberg, where people read them."
  return Ask "Will they be on GitHub?"
}

# Whether a program is there and runs.
function Test-Tool($name) {
  if (-not (Get-Command $name -CommandType Application -ErrorAction SilentlyContinue)) { return $false }
  & $name --version 2>$null | Out-Null
  return $LASTEXITCODE -eq 0
}

# A new program is not on the PATH of a window that was open before it.
function Update-Path {
  $places = @($env:Path) + @('Machine', 'User' | ForEach-Object { [Environment]::GetEnvironmentVariable('Path', $_) })
  $env:Path = ($places | Where-Object { $_ }) -join ';'
}

# So that git, which publishes your posts, is signed in as well.
function Set-UpGit {
  & gh auth setup-git --hostname github.com
  if ($LASTEXITCODE -eq 0) { Have "git signed in to GitHub" }
  else { $script:todo += "Sign git in to GitHub:  gh auth setup-git --hostname github.com" }
}

# Whether git has a sign-in of its own for GitHub, or gh was told to use SSH.
function Test-Git {
  if (& git config --get-all credential.https://github.com.helper 2>$null | Where-Object { $_ }) { return $true }
  return (& gh config get git_protocol --host github.com 2>$null) -eq 'ssh'
}

Write-Host "Tools"
$tools = @(
  @{ Name = 'git'; Id = 'Git.Git'; From = 'https://git-scm.com/downloads/win' },
  @{ Name = 'gh'; Id = 'GitHub.cli'; From = 'https://cli.github.com' },
  @{ Name = 'mise'; Id = 'jdx.mise'; From = 'https://mise.jdx.dev/installing-mise.html' }
)
# Leave alone a tool that is here already, however it was installed.
$need = @()
foreach ($tool in $tools) {
  if (Test-Tool $tool.Name) { Have $tool.Name } else { Missing $tool.Name; $need += $tool }
}
if ($need) {
  if (-not (Get-Command winget -CommandType Application -ErrorAction SilentlyContinue)) {
    Write-Host ""
    Write-Host "winget, the program that installs other programs on Windows, is not here."
    Write-Host "Install these yourself, and open a new window when you have:"
    foreach ($tool in $need) { Write-Host "  $($tool.Name)  $($tool.From)" }
    Stop-Install "winget itself is `"App Installer`" in the Microsoft Store, if you would rather have that."
  }
  Write-Host "  Installing $(($need | ForEach-Object { $_.Name }) -join ', '). This can take a few minutes, and Windows may ask you to allow it."
  $newWindow = $true
  foreach ($tool in $need) {
    # Its exit code is not used: it also fails for a program that is installed already.
    & winget install --exact --id $tool.Id --source winget
    Update-Path
  }
  $left = @($need | Where-Object { -not (Test-Tool $_.Name) } | ForEach-Object { $_.Name })
  if ($left) {
    Stop-Install "Not found after installing: $($left -join ', '). What it says above may be the reason. If it says it is installed, open a new window."
  }
}

Write-Host "Node and packages"
Set-Location -LiteralPath $root
& mise trust --quiet mise.toml
& mise install
if ($LASTEXITCODE -ne 0) { Stop-Install "Node was not installed. $reason" }
Have "Node $(& mise exec -- node --version)"
# npm.cmd, because Windows refuses to run the script that npm is. Not --silent, which hides errors too.
& mise exec -- npm.cmd ci --loglevel=error --no-update-notifier | Out-Null
if ($LASTEXITCODE -ne 0) { Stop-Install "The packages that nntp2 needs were not installed. $reason" }
Have "npm packages"

Write-Host "GitHub"
& gh auth token 2>$null | Out-Null
if ($LASTEXITCODE -eq 0) {
  Have "signed in to GitHub"
  if (-not (Test-Git)) {
    Write-Host ""
    Write-Host "Git publishes your posts, and is not signed in to GitHub through gh."
    if (Ask "Sign git in too?") { Set-UpGit }
    else { $todo += "Sign git in to GitHub, unless it is in another way:  gh auth setup-git --hostname github.com" }
  }
} elseif ((Test-Terminal) -and -not (Test-OnGitHub)) {
  Write-Host "Then nothing here signs in. The app says what your git host needs when you set it up."
} else {
  Write-Host ""
  Write-Host "GitHub is a website that will hold your posts, so that people can read them. It"
  Write-Host "is free. If you have no account, make one first at https://github.com/signup and"
  Write-Host "come back. Your name there can be anything: it is not the name on your posts."
  Write-Host ""
  Write-Host "Signing in shows a code here and opens GitHub in your browser. Type the code there."
  # A gh that can ask for an expiring token asks a question about it, and the
  # token it would refresh can be lost when nntp2 stops a slow git command.
  $login = @('auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web')
  if ((& gh auth login --help 2>$null | Out-String) -match '--no-expiring') { $login += '--no-expiring' }
  $signedIn = $false
  if (Ask "Sign in to GitHub now?") {
    & gh @login
    $signedIn = $LASTEXITCODE -eq 0
  }
  if ($signedIn) {
    Have "signed in to GitHub"
    Set-UpGit
  } else {
    $todo += "Sign in to GitHub:  gh $($login -join ' ')"
    $todo += "Then sign git in:  gh auth setup-git"
  }
}

Write-Host ""
if ($todo) {
  Write-Host "Installed. Left for you to do:"
  foreach ($line in $todo) { Write-Host "  $line" }
} else {
  Write-Host "Ready."
}
Write-Host ""
$open = if ($newWindow) { ", open a new window and" } else { "" }
Write-Host "To start the app$open run:"
Write-Host "  cd `"$root`""
Write-Host "  .\start.cmd"
Write-Host "Then open the address it shows in your browser, usually http://localhost:10977."
Write-Host ""
# At a terminal, the app starts: that is what the install was for. This
# window may not have mise on its PATH yet, and this process does.
if (Test-Terminal) {
  Write-Host 'Press Ctrl-C to stop it. If it then asks "Terminate batch job (Y/N)?", answer Y.'
  & "$root\start.cmd"
  # Not 1, which install.cmd takes to mean that this script could not run.
  if ($LASTEXITCODE -ne 0) { exit 2 }
}
exit 0
