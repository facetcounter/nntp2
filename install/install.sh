#!/usr/bin/env bash
# Sets up everything nntp2 needs, for someone who may never have used a
# terminal, Homebrew or GitHub: the tools in Brewfile, then Node, then the npm
# packages, then signing in to GitHub, when the posts will be there. It says
# what each thing is, and asks before it installs Homebrew, changes your
# shell's startup file or signs in.
# With no terminal to ask at, it does none of those and lists them instead.
# Safe to run again.
set -euo pipefail

root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
# How to run this again, from any directory.
self=$(printf '%q' "$root/install/install.sh")
todo=""
new_terminal=""
have() { printf '  ok       %s\n' "$1"; }
missing() { printf '  missing  %s\n' "$1"; }
later() { todo="$todo"$'\n'"  $1"; }

# Asks a question that Return answers with yes. With no terminal, the answer is no.
ask() {
  local answer=""
  [ -t 0 ] || return 1
  read -r -p "$1 [Y/n] " answer || return 1
  case "$answer" in "" | y | Y | yes | Yes) return 0 ;; *) return 1 ;; esac
}

# Ends the installer when a step failed, and says what to do.
stop() { # <what failed>
  echo >&2
  echo "$1 What it says above is the reason. If it is the network, check your" >&2
  echo "connection. Then run this again:  $self" >&2
  exit 1
}

# Where zsh looks for .zshrc. ZDOTDIR is often set in a file that only zsh reads, so ask it.
zsh_dir() {
  local dir
  dir=$("$SHELL" -c 'printf "\n%s" "${ZDOTDIR:-$HOME}"' 2>/dev/null </dev/null | tail -n 1) || true
  printf '%s' "${dir:-${ZDOTDIR:-$HOME}}"
}

# The file that a login bash reads: the first of these that is there. Making
# an earlier one would stop it from reading the one the user has.
bash_login_file() {
  local file
  for file in .bash_profile .bash_login .profile; do
    if [ -r "$HOME/$file" ]; then
      printf '%s' "$HOME/$file"
      return
    fi
  done
  printf '%s' "$HOME/.bash_profile"
}

shell=$(basename "${SHELL:-}")
case "$shell" in
  zsh) rc="$(zsh_dir)/.zshrc" ;;
  # Terminal on a Mac opens login shells, which do not read .bashrc.
  bash) if [ "$(uname)" = Darwin ]; then rc=$(bash_login_file); else rc="$HOME/.bashrc"; fi ;;
  *) rc="" ;;
esac

# Adds a line to the shell's startup file, if the user agrees and it is not there yet.
add_to_shell() { # <what it is for> <line>
  if [ -n "$rc" ] && grep -qxF "$2" "$rc" 2>/dev/null; then
    # It is there, and this terminal was opened before it was.
    new_terminal=yes
    return
  fi
  echo
  echo "Your terminal has to be told where $1 is. That is one line in ${rc:-the startup file of your shell}:"
  echo "  $2"
  if [ -n "$rc" ] && ask "Add it for you?"; then
    # On a line of its own, even if the file does not end with one.
    if { printf '\n%s\n' "$2" >>"$rc"; } 2>/dev/null; then
      new_terminal=yes
      return
    fi
    echo "$rc cannot be written to, so that is left for you to do."
  fi
  later "Add this line to ${rc:-the startup file of your shell}:  $2"
}

# A new Homebrew is not on PATH until the user adds it to their shell.
find_brew() {
  command -v brew >/dev/null && return
  local dir
  for dir in /opt/homebrew /usr/local /home/linuxbrew/.linuxbrew; do
    if [ -x "$dir/bin/brew" ]; then
      eval "$("$dir/bin/brew" shellenv)"
      add_to_shell Homebrew "eval \"\$($dir/bin/brew shellenv)\""
      return
    fi
  done
  return 1
}

install_brew() {
  local url=https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh script
  missing "Homebrew"
  echo
  echo "Homebrew is a free program that installs other programs. nntp2 uses it to get"
  echo "its tools. Its installer asks for the password you log in to this computer with,"
  echo "and shows nothing while you type it. It can take several minutes."
  if ! ask "Install Homebrew from https://brew.sh now?"; then
    echo "Install Homebrew from https://brew.sh, then run this again:  $self" >&2
    exit 1
  fi
  if ! script=$(curl -fsSL "$url") || ! /bin/bash -c "$script" || ! find_brew; then
    echo >&2
    echo "Homebrew was not installed. What it says above is the reason. On a Mac, your" >&2
    echo "account has to be an administrator. Then run this again:  $self" >&2
    exit 1
  fi
}

# So that git, which publishes your posts, is signed in as well.
set_up_git() {
  if gh auth setup-git --hostname github.com; then
    have "git signed in to GitHub"
  else
    later "Sign git in to GitHub:  gh auth setup-git --hostname github.com"
  fi
}

# Whether git has a sign-in of its own for GitHub, or gh was told to use SSH.
git_is_set_up() {
  git config --get-all credential.https://github.com.helper 2>/dev/null | grep -q . && return
  [ "$(gh config get git_protocol --host github.com 2>/dev/null || true)" = ssh ]
}

# Whether the posts will be on GitHub, which is the one host that is signed in to here.
on_github() {
  echo
  echo "Your posts are kept on a git host, such as GitHub or Codeberg, where people read them."
  ask "Will they be on GitHub?"
}

# Publishing needs a GitHub account, and git on this computer signed in to it.
sign_in() {
  echo
  echo "GitHub is a website that will hold your posts, so that people can read them. It"
  echo "is free. If you have no account, make one first at https://github.com/signup and"
  echo "come back. Your name there can be anything: it is not the name on your posts."
  echo
  echo "Signing in shows a code here and opens GitHub in your browser. Type the code there."
  echo "If no browser opens, as on a computer with no screen, it says so and waits. Open"
  echo "https://github.com/login/device on any computer and type the code there."
  # A gh that can ask for an expiring token asks a question about it, and the
  # token it would refresh can be lost when nntp2 stops a slow git command.
  local login=(gh auth login --hostname github.com --git-protocol https --web)
  if gh auth login --help 2>/dev/null | grep -q -- --no-expiring; then login+=(--no-expiring); fi
  if ask "Sign in to GitHub now?" && "${login[@]}"; then
    have "signed in to GitHub"
    set_up_git
  else
    later "Sign in to GitHub:  ${login[*]} && gh auth setup-git"
  fi
}

# mise's own installer puts it here, which may not be on PATH.
PATH="$PATH:$HOME/.local/bin"

echo "Tools"
# First, because it puts the tools that Homebrew installed on PATH.
brew=""
if find_brew; then
  have "Homebrew"
  brew=yes
fi
# Leave alone a tool that is here already, however it was installed.
skip=""
need=""
for tool in $(sed -n 's/^brew "\(.*\)"$/\1/p' "$root/install/Brewfile"); do
  if "$tool" --version >/dev/null 2>&1; then
    have "$tool"
    skip="$skip $tool"
  else
    missing "$tool"
    need="$need $tool"
  fi
done
if [ -n "$need" ]; then
  # Only now: someone who has every tool does not need Homebrew.
  [ -n "$brew" ] || install_brew
  echo "  Installing$need. This can take a few minutes."
  HOMEBREW_BUNDLE_BREW_SKIP="${skip# }" brew bundle install --file "$root/install/Brewfile" ||
    stop "Not every tool was installed."
fi

# The Node that mise downloads for Linux needs libatomic. A system with a
# compiler has it, and a small one, such as a server or a container, may not.
# Says so only when ldconfig is here to ask and does not list it.
needs_libatomic() {
  local ldconfig
  [ "$(uname)" = Linux ] || return 0
  ldconfig=$(PATH="$PATH:/usr/sbin:/sbin" command -v ldconfig) || return 0
  if ! "$ldconfig" -p 2>/dev/null | grep -q 'libatomic\.so\.1'; then
    echo >&2
    echo "Node needs the library libatomic, and this system does not have it. Install it" >&2
    echo "with your system's package manager, such as" >&2
    echo "  sudo apt install libatomic1" >&2
  fi
}

echo "Node and packages"
cd "$root"
mise trust --quiet mise.toml
mise install || {
  needs_libatomic
  stop "Node was not installed."
}
node=$(mise exec -- node --version)
have "Node $node"
# Not --silent, which hides errors too.
mise exec -- npm ci --loglevel=error --no-update-notifier >/dev/null || stop "The packages that nntp2 needs were not installed."
have "npm packages"

# mise sets MISE_SHELL in a shell where it is active. Elsewhere, `node` is
# whatever else is installed, or nothing.
here=$(node --version 2>/dev/null || true)
if [ -z "${MISE_SHELL:-}" ] && [ "${here%%.*}" != "${node%%.*}" ]; then
  case "$shell" in
    zsh | bash) add_to_shell "mise, which runs Node," "eval \"\$($(printf '%q' "$(command -v mise)") activate $shell)\"" ;;
    *) later "Activate mise in your shell:  https://mise.jdx.dev/getting-started.html" ;;
  esac
fi

echo "GitHub"
if gh auth token >/dev/null 2>&1; then
  have "signed in to GitHub"
  if ! git_is_set_up; then
    echo
    echo "Git publishes your posts, and is not signed in to GitHub through gh."
    if ask "Sign git in too?"; then
      set_up_git
    else
      later "Sign git in to GitHub, unless it is in another way:  gh auth setup-git --hostname github.com"
    fi
  fi
elif [ -t 0 ] && ! on_github; then
  echo "Then nothing here signs in. The app says what your git host needs when you set it up."
else
  sign_in
fi

echo
if [ -n "$todo" ]; then
  echo "Installed. Left for you to do:$todo"
else
  echo "Ready."
fi
echo
echo "To start the app${new_terminal:+, open a new terminal window and} run:"
echo "  cd $(printf '%q' "$root")"
echo "  npm start"
echo "Then open the address it shows in your browser, usually http://localhost:10977."
echo
# At a terminal, the app starts: that is what the install was for. This
# terminal may not have Node yet, and mise runs the app without it.
if [ -t 0 ]; then
  echo "Press Ctrl-C to stop it."
  exec mise exec -- npm start
fi
