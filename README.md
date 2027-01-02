# nntp2

A platform for creating and sharing content, with no server to trust. Content
and responses are static files, signed by their authors, published to a git
host such as GitHub, or to a bucket on a static host.

Status: the file format, the command-line tool and the local app work. A
reader that runs in a browser with nothing installed is not written yet.

| Document                                 | What it covers                              |
|------------------------------------------|---------------------------------------------|
| This README                              | What nntp2 is, how it is arranged, how to work on it |
| [docs/walkthrough.md](docs/walkthrough.md) | What people can do in the app, as scenarios between several users |
| [docs/format.md](docs/format.md)         | The file format: what is in a content repository |
| [docs/reviews/](docs/reviews/crypto/README.md) | Records of the reviews that were run: what each one read, and what it found |
| [The site](https://facetcounter.github.io/nntp2/) | For someone new: how posts are files their author owns, how a key pair is an identity with no server, and pages on the roadmap, the cryptography, with a page of interactive diagrams and one with the details, the verbs, what hosting costs, groups, contributing, and a lost or stolen key |
| [.claude/skills/](.claude/skills/README.md) | Guidelines for changing the code, for coding agents and for people |
| [docs/plans/](docs/plans/)                         | Work not done yet: stubs in `todo/`, plans in `ready/`, reviews needed in `reviews/`, finished work in `done/` |
| [docs/issues/](docs/issues/)                       | What is known to be wrong: `open/`, and `fixed/` |
| [LICENSE](LICENSE), [LICENSE-docs](LICENSE-docs) | What you may do with the code and with the documents: see [Licence](#licence) |

## Getting started

You need a Mac, Linux or Windows. You do not need to have used a terminal,
Homebrew or GitHub before. On Windows, follow ["On Windows"](#on-windows) in
place of steps 1 and 2.

1. Open a terminal. On a Mac it is the app called Terminal. Paste this
   line into it, and press Return:

   ```
   bash -c "$(curl -fsSL https://raw.githubusercontent.com/facetcounter/nntp2/main/install/get.sh)"
   ```

   It puts nntp2 in a folder called `nntp2` in your home folder. A Mac that
   has no `git` yet opens a window that offers the "command line developer
   tools". Press "Install" there, and the script goes on when they are ready.
   On Linux, install `git` and `curl` first, with your system's package
   manager. A small system, such as a server, also needs `libatomic1`. The
   script uses Homebrew on Linux as it does on a Mac, and installs it unless
   `gh` and `mise` are already there.
2. The script says what it does as it goes, and asks before each thing that
   matters. Return means yes.
   1. It installs the tools nntp2 uses. They come from
      [Homebrew](https://brew.sh), a free program that installs others. If
      you do not have it, the script installs it, and that asks for the
      password you log in to your computer with.
   2. It adds the lines to your terminal's startup file that let it find
      those tools.
   3. It asks whether your posts will be on GitHub, and then signs you in
      to it. If you have no account, [make one](https://github.com/signup)
      first. It is free. For Codeberg, or another git host, answer no: the
      app says what it needs.
   4. It starts the app.

   It lists anything that is left to do. It is safe to paste the line again:
   it then gets the newest version of nntp2, and leaves your posts and your
   key alone. Stop the app first, with Ctrl-C.
3. Open <http://localhost:11119>, or the address the app shows if it started on
   another port. The app asks for a handle, makes a public
   repository on GitHub or on [Codeberg](https://codeberg.org) for your posts,
   creates your identity, and publishes your profile: your handle, what you
   say about yourself and your public key. Codeberg needs a token. The app says
   how to make one, and has a box to paste it in. If you have an account at
   Amazon S3, Gcore or DigitalOcean, the app can
   [make a bucket there](#connecting-an-account-you-have) in place of a
   repository. If someone you know gave you a code for a place that they share,
   you need no account: see
   [Publishing with a code from someone](#publishing-with-a-code-from-someone).
4. Back up `me/identity.key` somewhere private. It is your identity, and
   nobody can reset it.
5. Write a post. It is published as you post it, and so is everything else you
   do. To look at it first and press "Publish", choose that under "Settings".
   Publishing is permanent: you can remove your own copy later, but not the
   copies other people made.

To start the app another day, open a terminal and run:

```
cd ~/nntp2
npm start
```

To put nntp2 somewhere else, run `export NNTP2_DIR=<folder>` before you paste
the line. To read the script before you run it, it is
[install/get.sh](install/get.sh). You can also clone this repository yourself
and run `install/install.sh` in it, which is all that the line does.

### On Windows

You need Windows 10 or 11. nntp2 runs as a Windows program, not inside WSL.

1. Open PowerShell from the Start menu. Paste this line into it, and press
   Enter:

   ```
   irm https://raw.githubusercontent.com/facetcounter/nntp2/main/install/get.ps1 | iex
   ```

   It puts nntp2 in a folder called `nntp2` in your user folder.
2. The script says what it does as it goes. Enter means yes.
   1. It installs the tools nntp2 uses, `git` first. They come from winget,
      which comes with Windows. Windows may ask you to allow it.
   2. It signs you in to GitHub, and asks before it does. If you have no
      account, [make one](https://github.com/signup) first. It is free.
   3. It starts the app.

   It lists anything that is left to do. It is safe to paste the line again:
   it then gets the newest version of nntp2, and leaves your posts and your
   key alone. Stop the app first, with Ctrl-C.
3. Go on with step 3 above.

To start the app another day, double-click `start.cmd` in the `nntp2` folder,
or run `.\start.cmd` there.

To put nntp2 somewhere else, run `$env:NNTP2_DIR = "<folder>"` before you
paste the line. To read the script before you run it, it is
[install/get.ps1](install/get.ps1). You can also install git, clone this
repository yourself and run `install\install.cmd` in it, which is all that the
line does.

Where this README says `nntp2` or `node src/cli.ts`, run `.\nntp2.cmd` in that
folder. Give a text of one line with `-m`, and write a longer one in the app or
pipe it from PowerShell 7. A line break ends what `-m` gets there, and the
PowerShell that comes with Windows turns letters outside plain English into `?`
in what it pipes. nntp2 cannot tell either.

The app cannot update itself on Windows. It shows the commands to run instead.

### Updating

The app looks for a new version of nntp2 when it opens, and again with each
"Fetch". With a fetch that it makes by itself, when you publish at once, it looks
only when it has not for as long as the longer of the two times under
"Settings": 10 minutes, 30 minutes or 1 hour. This tells the
host of nntp2's code, which is GitHub unless you cloned it from somewhere else,
that someone at your address has the app open. When there
is a new version, the app says so at the bottom left, and "Update" lists what
changed and where it comes from. "Update now" gets it, installs what it needs
and starts the app again. Your posts, your key and your connections are not
touched. "Check for updates" looks without a fetch.

The version and its date are at the bottom left. A small change can come
without a new number, so the date tells two copies apart. A copy that is on
another branch than `main` has the name of the branch there too.

The app updates only a copy that is on `main` with nothing changed in it, and
only ever forward. Otherwise it says why it will not, and has "How to update"
in place of "Update". A version that needs other tools, such as a newer Node,
is one that you get in a terminal, and the app shows the commands.

In a terminal, `nntp2 app check` looks for a new version and
`nntp2 app update` gets it. Stop the app and start it again after that.

### The names you will meet

| Name | What it is | Can it change? |
|------|------------|----------------|
| Your GitHub account | Where the repository is kept. It shows in the repository's address and nowhere else | On GitHub |
| Your handle | What people see on your posts. You choose it, and it is in your profile | Any time, with "Edit" on your profile page |
| Your repository | Where your posts are. The app calls it `<handle>-nntp2`, after the handle you choose first | It can have any name, and keeps it when your handle changes |
| Your public key | Who you are. It is made for you, and is how the tools know you | Never |

None of the first three has to match another. The app reads a handle out of
the repository's name once, to fill in the box when you make your profile, and
you can type another there. Leave the repository where it is once people read
you: its address is in their profiles, and renaming it changes that.

### Without the GitHub command-line tool

The app makes the repository on GitHub with `gh`, which the script installs,
and on Codeberg with a token. You can make it yourself instead, on GitHub or
any other git host, such as GitLab or a server of your own: public, with
nothing in it. Under "Where should your posts be kept?", choose "A git
repository you made yourself", and paste its `https://` address. That is where people read you, with no sign-in. Only publishing
needs one, and it goes through git, so anything that signs git in works:
`gh auth login`, an SSH key, or [a token](#a-token-for-a-git-host). With an SSH key,
give the SSH address too, as the address to push to. `nntp2 repository test`
says whether both work.

### Following someone

To follow someone, press "Add" under "Connections". Type their GitHub handle,
or choose "URL" and paste the address of their repository, and press "Find".
Their profile shows, with their public key to check and "Add and publish"
beside it. The `connection` line they send you works too. Yours, to send to
them, is under your name at the top of the page: "Copy connection string".

"Connections", the last tab in the app, opens a page with everyone you read. "Test
all" there tests whether you can read each of them, and says what is wrong and
what to do. If a fetch does not work, "Troubleshoot" beside the connection opens
that page and tests that one.

"How well you know them", when you add someone and in their details, says it
in your profile, on a scale of five steps: from "I know them slightly" to "I
have known and trusted them for a long time". It is optional, and public for
good, as [Trust](#trust) says. The details, which "⋯" beside a connection opens,
also say since when each of you has followed the other, and how often each
answered the other.

### When someone you read has moved

Someone can move to another place: another git host, a bucket or a web
server, of any kind. Their profile then says where they publish now, signed
with the same key. `nntp2 connection pull` and
`nntp2 connection list` tell you, and nothing changes until you say so:

```
nntp2 connection move philLapsley
```

This reads them at the new address, keeps the name you gave them, and publishes
your profile, where the address is. When the new place is of another kind, the
copy of them is made again. In the app, "!" beside someone under
"Connections" says that there is something for you to do, and leads to it. For
someone who moved, press "Read them there".

If the old address is gone before you have heard, `nntp2 connection pull` names
any other address that your connections read them at. Or ask them, and give the
address they send you: `nntp2 connection move philLapsley <address>`, or "Their
address changed" under "⋯" in the app.

### Moving to another place

You can move to another place, and keep the people who read you: from a git
host to a bucket or a web server, from one of those back to a git host, or
between two of one kind, such as to another git host or a repository you
renamed. Make the new place first, public, and empty or holding only what you
published there before. Then choose it under "Move to another place" in
"Publishing and hosting", under the gear, which asks "Where should your posts be kept?" as the first step
did, or run:

```
nntp2 repository move <git-url>
nntp2 repository move <files+https-url> --directory <path>
nntp2 repository move <files+https-url> --endpoint <url> --region <r> --bucket <b>
nntp2 repository move <files+https-url> --host <h> --user <u> --folder <path>
nntp2 repository move --name <repository>
```

At Amazon S3, Gcore and DigitalOcean nntp2 makes the new place itself, as
[Connecting an account you have](#connecting-an-account-you-have) says.

A static host takes the same options as `repository init`, as "Publishing to a
static host" and "Publishing to a web server with SFTP" say. `--name` makes the repository in your account on GitHub,
or uses the one you have by that name.

1. **It copies what you published** to the new place, and signs your new address
   into your profile. What you have not published yet stays on your computer.
2. **What you publish then goes to both places**, so people who still read the
   old one miss nothing, and their nntp2 tells them where you went. If the old
   one cannot be reached, you are told, and the next publish tries again.
3. **"Publishing and hosting" lists who still reads you there**, of your connections.
   "Remind them" writes a private post to them, and "Tell everyone" a public
   one. Nothing is sent until you post and publish it.
4. **You end it** with "Stop publishing to the old place", or
   `nntp2 repository move --finish`. Leave the old place as it is: people who
   have not fetched since you moved find you through it. A bucket or a web
   server may cost money to keep, and taking it away loses only those people.
   Its sign-in stays in `.env`, and nntp2 names the lines that nothing uses
   any more, for you to delete.

## The idea

1. A **user** is a key pair, known by their **public key**. A **handle** is
   what a user calls themselves. It proves nothing.
2. A user's **content** is everything they publish: posts, responses,
   reactions, and their profile with its connections. It all lives in that
   user's own content repository, and all of it is signed by the user.
3. A user may change their content repository in any way, at any time,
   including taking it off the internet. Each edit to an item is a new
   **version**.
4. Publishing is permanent. You can change or remove your own copy, but you
   do not control what other people do with what you already made public.
5. A **response** is content that refers to other content. So is a reaction.
6. A **reference** is a public key, a content id, and optionally a version.
7. A **connection** is a line in your profile that says you pull content
   from a public key, and where it is published. Each connection has a
   **type**. The first type is `pull`: you added them, and they did nothing.
   You may give a connection an **alias**, a name of your own for them.
8. The **reader** does the joining: it pulls content from your connections
   and works out which items respond to which.

Anyone can check that an item was written by its author, using only the
files. The host stores and serves files and is trusted for nothing else.

### Reading and publishing

1. **Content repositories are public.** Anyone reads them anonymously, over
   HTTPS, with no sign-in. Nothing in nntp2 reads content through a sign-in
   that a central server gives, such as GitHub's, and nothing tries one way
   of signing in after another.
2. **Privacy comes from encryption, never from a sign-in.** A private post
   is encrypted, and published in the same public repository. See "Private
   posts" below.
3. **Only you publish to your repository.** This is the one place that
   needs a sign-in: plain `git push`, signed in however git on your computer
   is. Everything is signed, so someone else who could push could not write
   as you. They could still delete or replace what you published, so the
   sign-in still matters.
4. **You publish to one place, and it has two addresses.** One is public,
   and is where people read you. The other is where your computer pushes, and
   nobody else needs it. They are often the same. With an SSH key they are
   not: you push to `git@github.com:<account>/<name>.git`, and people read
   `https://github.com/<account>/<name>.git`.

### Reading from a static host

Someone's content can also be plain files on a static host, such as a CDN or a
web server, at an address that starts with `files+https://`. nntp2 reads them
there, beside your connections who use git. To publish that way yourself, see
[the next section](#publishing-to-a-static-host).

1. **You need their whole `connection` line.** The address alone does not say
   whose files are there, so `connection create` needs `--key` too.
2. **The host is trusted for nothing.** nntp2 fetches the
   [index](docs/format.md#the-index), then each file that it names and you do not
   have, and verifies them all. When the host cannot be read, or has an older
   profile, your copy stays as it was.
3. **Some files can be late.** A CDN can go on serving an old copy. The
   connection then says "Some files are not up to date yet", and the next pull
   looks again. A host can also leave files out, and you cannot tell. A git host
   can do the same.
4. **There is no history and there are no branches.** You get what is there now.
   So nntp2 cannot say since when they have followed someone, or count the
   ghosts they answered in the last fetch that brought something, and the `branch` setting changes
   nothing for them.
5. **Only public addresses are read**, over HTTPS, and no redirect is followed. A
   connection's address could otherwise point at your own network. A file can be
   5 MB, and all of theirs 1 GB.
6. **Whoever owns the host can see who fetches which file, and when.** They may
   also pay for it.
7. **Only connections are read there.** A ghost, or someone in a group whom you
   do not follow, is not read from a static host yet:
   [static-ghosts](docs/plans/todo/static-ghosts.md).

### Publishing to a static host

You can publish to a bucket, a folder or a web server in place of a git host,
and need no account on one. `me/` stays a git repository on your computer, with your
history. What people get are your files as they are now.

There are two addresses, as there are with git. The one that starts with
`files+https://` is where people read you. The other says where nntp2 puts your
files, and only this computer knows it:

```
nntp2 repository init files+https://<address>/ --directory <path>
nntp2 repository init files+https://<address>/ --endpoint <url> --region <region> --bucket <bucket>
nntp2 repository init files+https://<address>/ --host <host> --user <user> --folder <folder>
```

[Firebase Hosting](#publishing-to-firebase-hosting) takes a whole site at once
and gives it an address, so it needs no address from you. Rules 5 to 8 below
differ for it, as that section says. Netlify is not supported, because what it
costs grows with each publish.

1. **A folder** is one that a web server gives out, or that another program
   uploads. It must be there already, and apart from `me/`, which has your
   private key. Never upload `me/` yourself.
2. **A bucket** is at any service that speaks the S3 protocol. `--prefix` puts
   your files under a path in it. Make the bucket public yourself, by the rules
   of the service. If it can only make files public one at a time, add
   `--public-read`.
3. **The key for the bucket** is asked for by `nntp2 sign-in set --bucket`, or
   in the app under the fields for the bucket. It is kept in `.env`, as
   `NNTP2_S3_KEY_ID` and `NNTP2_S3_SECRET`, where you can also write it
   yourself. [.env.example](.env.example) says what it must be allowed to do.
   For another key, `nntp2 sign-in set --bucket WORK` keeps
   `NNTP2_WORK_KEY_ID` and `NNTP2_WORK_SECRET`, and `--sign-in WORK` uses them.
   nntp2 never prints either.
4. **A web server** is reached with SFTP and your SSH key, as
   [Publishing to a web server with SFTP](#publishing-to-a-web-server-with-sftp)
   says.
5. **A publish** puts there what is new, then the index, and then deletes what
   the index does not name, except your `private-memory.txt`, which the index
   never names. Only `<your public key>/` is touched. One that is cut
   short is finished by the next. At the end nntp2 reads the index at the public
   address, and warns you when people do not get the new one.
6. **Removing a post deletes its file from the host.** People who fetched it, and
   a CDN for a while, may still have it.
7. **On another computer**, run the same `repository init` and copy your key file
   into `me/`. nntp2 gets what is published. A computer that is behind uploads
   nothing, and says so. When only your [private memory](#private-memory) there is
   from another computer, nntp2 takes what it has and goes on.
8. **There are no branches.** With the `branch` setting, nothing is uploaded.
9. **You may pay for what others fetch**, and you can see who fetches what. A
   CDN in front of the bucket is only another public address.

In the app, "A bucket or a web server" and "A web server, with SFTP" are
answers to "Where should your posts be kept?" in the first setup step. They ask
for the same settings, and for the key of a bucket, but never for a password. "Test" under "Where you
publish" runs `repository test`, which puts a small file,
`<your public key>/nntp2-test.txt`, there and deletes it. "Move and publish"
in "Publishing and hosting", under the gear, moves you to a static host, or away from one.

#### Connecting an account you have

With an account at Amazon S3, Gcore or DigitalOcean Spaces, nntp2 makes the
bucket and the settings for you. In the app, choose the host by its name under
"Where should your posts be kept?". Or run one of these, which asks for the key
or the token and does not show it:

```
nntp2 repository connect aws --region eu-west-1 --handle brianKantor
nntp2 repository connect gcore --region s-ed1 --handle brianKantor
nntp2 repository connect digitalocean --region ams3 --handle brianKantor
```

1. **It asks the host who is signed in**, and keeps a key in `.env` only after
   that. It then makes a bucket called `nntp2-<handle>-<8 characters>`, lets
   anyone read it, puts a file there, reads it as anyone would, and deletes it.
2. **When you publish somewhere already**, it is a
   [move](#moving-to-another-place). The new bucket is named after the handle in
   your profile, and `--handle` is not needed.
3. **When it stops**, put right what it says and connect again with the same
   host and region. It goes on with the same bucket. The file `me.connecting`,
   beside `me/`, says which one that is. Only one connection runs at a time, in
   the app or a command.
4. **It deletes nothing at the host** but its own test file. It names a bucket
   that an earlier try made and that nothing uses, for you to delete.
5. **A second account at one host** works: its key is kept beside the first, as
   `AWS2` for example. `--sign-in AWS` uses a key that nntp2 has.
6. **You need an account first**, and may pay for what you keep and what others
   fetch. nntp2 never makes one.

These were built from what each host documents. None has been tried with a real
account yet.

**Amazon S3.** If Amazon's command-line tool is signed in on this computer,
"Look on this computer" or `nntp2 sign-in find` lists its profiles by name, and
`--sign-in aws-profile:<profile>` uses one. nntp2 reads its key from
`~/.aws/credentials` each time and copies it nowhere. A profile that signs in
through a browser, as a role or for a short time cannot be used here. Otherwise make
a user with an access key, and allow it this:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": [
        "s3:CreateBucket",
        "s3:ListBucket",
        "s3:PutBucketPolicy",
        "s3:PutBucketPublicAccessBlock"
      ],
      "Resource": "arn:aws:s3:::nntp2-*"
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::nntp2-*/*"
    }
  ]
}
```

Amazon has a switch called "Block public access", which is on for every new
bucket. nntp2 says what it is and asks before it makes anything. With no
terminal, `--make-public` is the yes to that, and `--yes` only to a move. It
turns off the two parts that are about policies, for that one bucket, and sets a
policy that lets anyone get a file, and not list them. When the switch is on for
your whole account, Amazon refuses the policy. nntp2 says where that switch is,
and never changes it.

**Gcore.** Make an API token that may change your storage, and let it end soon.
nntp2 uses it to make the storage, the bucket and a key for them. It keeps the
key and not the token.

**DigitalOcean Spaces.** Make a Spaces key with full access, because one for a
single bucket cannot make a new one. Each file is made public as it is put
there. The address is the bucket's own. To use DigitalOcean's CDN, turn it on in
their pages, then move to its address with `repository move`.

#### Publishing with a code from someone

Someone who has a bucket can let you publish in a folder of it. They send you a
code, which is one long line that starts with `nntp2-place-1.`, and you need no
account anywhere. This asks for the code and does not show it:

```
nntp2 repository join
```

In the app, choose "I have a code from someone" under "Where should your posts be
kept?", in the first setup step or in a move. It runs the same code, and shows each
step as it is done.

1. **It tests the code first**: it puts a file in the folder, reads it as anyone
   would, and deletes it. Only when that works does it keep the key in `.env`, as
   `NNTP2_SHARED_KEY_ID` and `NNTP2_SHARED_SECRET`, or as `SHARED2` and so on beside
   one that is there, and set up `me/` to publish there. Go on with `nntp2 identity create`.
2. **When you publish somewhere already**, it is a
   [move](#moving-to-another-place), and asks first. `--yes` skips the question.
3. **The code is a secret.** Whoever has it can publish in your folder, and delete
   or replace your files there. They cannot sign as you. nntp2 never takes the
   code as an argument, and never prints it.
4. **The place is theirs.** They pay for it, can see who fetches your files, and can
   remove them. `nntp2 identity show` and "Publishing and hosting" say whose it is.
   `repository join` also gives the command to follow them, and reads nothing of
   theirs by itself. In the app, "Where you publish" in "Publishing and hosting" has a
   button for that.
5. **When they end the code**, people go on reading what is there, and your next
   publish says that their place no longer takes your code. Ask for a new one and
   run `repository join` again: for the same folder it changes only the key. In the
   app, press "Give a new code" under "Where you publish".
6. **To leave, move to another place while the code still works.** The move
   tells the people who read you there where you went, and it needs the code
   for that. Ask whoever shares it to end the code only after you have ended the
   move.
7. **On another computer**, run `repository join` with the same code, and copy your
   key file into `me/`.

This was built from what the hosts document, and has not been tried with a real
bucket yet.

#### Hosting content for guests

You can let people you know publish in a bucket of yours, at Backblaze B2 or Amazon S3.
Each gets a folder and a code, and needs no account.

**At Backblaze it takes three steps.** nntp2 does the rest:

1. **Make a [Backblaze account](https://www.backblaze.com/sign-up/cloud-storage) for this
   alone.** Backblaze asks you to verify your email address, and to pay a small fee by card
   before it allows a public bucket. It credits the fee to your account.
2. **Press "Generate New Master Application Key"** under
   "[Application Keys](https://secure.backblaze.com/app_keys.htm)" there, and copy the two
   values. Backblaze shows the key only this once.
3. **Paste them in nntp2**, under "Host guests at Backblaze" in the app or with the command
   below. nntp2 makes the bucket, and a key of its own that it keeps on this computer. It
   does not keep this one.

This key can do anything in this Backblaze account. Use an account made only for this, and
if anything goes wrong, delete the account.

```
nntp2 hosting create backblaze
nntp2 guest create backblaze brian
```

**You pay for what your guests store**, and a guest can fill the bucket. Set a daily cap in
Backblaze's pages under "Caps & Alerts": by its documents, without one there is no limit to
what you can be charged.

**At Amazon you use a bucket that you have.** For your own, where you publish already, this
gives a code:

```
nntp2 guest create aws brian
```

`brian` is a label, by which you know the guest in the list. It is in the name of the
key at the host, and at Amazon your guest can find it out, with the number of your
account. For any other bucket at Amazon, add `--bucket <bucket> --region <region>`.
A label is at most 32 letters, digits and hyphens. nntp2 refuses a label or the name of a
new bucket that looks like a key id of Amazon, and capitals in the name of a new bucket at
Amazon, which makes none with capitals. Such a name can be a key pasted in the wrong
place, and your private memory would keep it.
A bucket at Amazon has to be one that people can read, as
[Setting up a bucket](#setting-up-a-bucket) says. Send the code to your guest in
private. They
[publish with it](#publishing-with-a-code-from-someone).

In the app, open the tab "Content hosting for guests" in "Publishing and hosting", under
the gear. It is there wherever you publish yourself, also at GitHub. It has a list of every
bucket where you have hosted guests. Once Backblaze is set up, the tab asks it who your
guests are when you open it. It asks Amazon nothing before you press "Test".

1. **Open a bucket** to see its guests as they were when its host was last asked: the
   label, the folder and since when.
2. **Test**, at Amazon, signs in there. With a profile of Amazon's tool it takes one press, and
   otherwise it asks for a key. When the host lists other guests than were remembered, a
   line says what changed.
3. **Look after your guests** once the host has answered. "New guest" makes a code, and each
   guest has "Stop", or "New code" and "Remove files" when their code has ended. Only then
   does it show the public keys, and the sizes when you ask for them, because only the host knows those. It runs the
   same code as the commands below. At Backblaze "Remove files" is one press and asks nothing,
   because the account is for this alone. The row stays with "Removed" until you ask for the
   sizes or come back to the page. You can be signed in to several buckets at once.
4. **Forget this bucket** takes it out of the list. It changes nothing at the host: codes
   go on working and files stay. The bucket that is set up at Backblaze has "Take the
   sign-in away" in its place.

With no bucket yet, the tab says when you need this and that most people never will.
"Host guests at Backblaze" opens the three steps above. "Host guests at Amazon S3" adds a
bucket there:

1. **Sign in.** The app lists the buckets of that account.
   When the sign-in may not list them, type the name and the region.
2. **Pick the bucket.** The one where you publish yourself comes first. nntp2 does not
   make one: it has to be there, and people have to be able to read it.

It shows a code once, and holds each sign-in at Amazon in the page alone, until you press "Forget
the sign-in" or "Forget every sign-in", leave "Publishing and hosting", or reload. Your
[private memory](#private-memory) keeps the buckets with their guests, and the name of the
profile that signed in, if one did. At Amazon, "Show me the commands instead" gives the lines to run
yourself. `--boundary` and a key made in Backblaze's pages are for the commands alone.

`nntp2 bucket list aws` lists the buckets too, with their regions. At Amazon a command that names no
bucket takes that of your own place. When your own place is not a bucket at that host, it
takes the one that is remembered there. With several it refuses, and names them.

**What you take on.**

1. **You pay** for what your guests keep and for what others fetch of it. A bucket
   cannot hold one folder to a size, so a guest can fill it. `nntp2 guest list aws
   --sizes` shows how much each one keeps.
2. **You are their host.** You can see who fetches what, and can remove it.
3. **What they publish is public in your account**, under your name with the host.
4. **A code can be passed on.** Whoever has it can publish in that folder with a key
   of their own, and can delete or replace your guest's files. They cannot sign as
   your guest, and a reader refuses a file that your guest did not sign.

**Looking after guests.** The host is the only record of who may publish.
nntp2 remembers what it listed last, for the app to show, and asks it again before it
changes anything.

```
nntp2 guest list aws
nntp2 guest stop aws <folder>
nntp2 guest remove aws <folder>
```

At Backblaze, write `backblaze` in place of `aws`.

1. **`guest list`** shows each folder, its label, and the public keys that have files
   there. More than one public key means that the code was passed on.
2. **`guest stop`** ends the code. The files stay, and people go on reading them. Tell
   your guest first: to take their readers along they have to
   [move](#moving-to-another-place) while the code still works. Stop it after they have moved.
3. **`guest remove`** deletes the files of a folder whose code has ended, when you
   choose. The command asks first, and nothing brings them back. At Backblaze it deletes the
   older versions too, and has Backblaze delete those of every other file after a day. At Amazon, a bucket with versioning on keeps them, and an upload
   that was started and never ended stays too. You pay for both, and neither is in
   `--sizes`. A lifecycle rule on the bucket deletes them: in the pages of Amazon S3,
   under "Management", make one that deletes incomplete multipart uploads after a day,
   and older versions if the bucket keeps them.
4. **`guest remove` with `--key <public key>`** deletes the files of that one public key,
   also while the code works.
5. **When a code leaked or has ended**, stop it, then make another for the same folder:
   `nntp2 guest create aws brian --folder <folder>`.

**The sign-in at Amazon** is used for one command and kept nowhere: making keys is a larger
right than publishing. Each command asks for a key id and a secret. Or
`--sign-in aws-profile:<profile>` uses a profile of Amazon's command-line tool, of any
kind: also one that signs in through the browser, as a role or for a short time,
which `sign-in find` lists as no use for your own place. nntp2 runs
`aws configure export-credentials` to get its key. Any sign-in that may make users
works, such as the one you look after the account with. For the length of the command
nntp2 can then do all that it can. A profile does not say which host its key is for. When
Amazon refuses the key of one, the message says that it can be for another host.

**The sign-in at Backblaze** is a key of nntp2's own, which has no end, so that you paste a
key only once.

1. **It is in `~/.nntp2/backblaze.json`**, which only you can read, for every checkout of
   nntp2 that you use. `nntp2 hosting show backblaze` says which bucket it is for. Nothing of
   it is in your repository or your private memory.
2. **It is as strong as the account.** Whoever has the file, and any program that runs as
   you, can do anything in that Backblaze account. That is why the account is for this
   alone. Anyone else with an account on this computer cannot read the file, but while the
   app runs they can ask it what the page asks it: to list your guests, make a code, end
   one or remove files. Do not host guests from a computer that you share with people you do
   not trust.
3. **The bucket** is public, and is called `nntp2-guests-` and 12 random characters. Setting up
   again, here or on another computer, finds it and your guests, and makes it public if it
   is not, with all that is in it. nntp2 leaves every other bucket in the account alone.
   It names any other key of its own that it finds there. Delete one in Backblaze's pages
   when no computer of yours uses it, such as after a set-up that was stopped.
4. **To take the sign-in away**, press "Take the sign-in away", or run
   `nntp2 hosting remove backblaze`. That deletes the key at Backblaze and the file. The
   bucket, what your guests published and their keys stay: their codes should go on
   working, people go on reading, and you go on paying. To end all of it, delete the account
   in Backblaze's pages.
5. **When someone may have copied the file**, take the sign-in away at once. Then look under
   "Application Keys" in Backblaze's pages for keys that you do not know, or delete the
   account.

nntp2 sends Backblaze no key whose key id looks like one of Amazon.

**A bucket at Backblaze that you made yourself**, for guests of an earlier nntp2, stays in the
list with "Forget this bucket" alone. Its codes go on working. To end one, delete its key in
Backblaze's pages. If you made a key for nntp2 with the `b2` tool and put it in a profile, delete
that key there, and take the profile out of `~/.aws/credentials`: nntp2 no longer uses it.

Each guest at Amazon is a user called `nntp2-guest-<folder>-<label>`, and at Backblaze
an application key of that name. It may list, read, write and delete in the one folder,
and nothing else.

**Running the commands yourself, at Amazon.** `--commands` makes each of the four print
the lines for Amazon's own tool in place of doing anything. nntp2 then takes no sign-in
and asks nobody:

```
nntp2 guest create aws brian --commands
nntp2 guest code aws <folder>
```

Paste the lines into a terminal where that tool is signed in, or into CloudShell in
Amazon's pages, which needs nothing installed. The last line prints a key id and a secret.
`guest code` asks for them and gives the code. It refuses a key that can list more than
the folder, and cannot tell everything that a key you made may do.
The lines for `guest remove` delete nothing while the folder still has a key, unless
they are for one public key.
CloudShell takes the lines of `--shell sh`, which Windows needs to be told.

**A sign-in held to guests, at Amazon.** If you would not give nntp2 a sign-in that can do
anything, make one that can only look after guests. First make a policy called
`nntp2-guest-boundary`, which no guest can go beyond. Put your bucket in place of
`<bucket>`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "s3:ListBucket",
      "Resource": "arn:aws:s3:::<bucket>",
      "Condition": { "StringLike": { "s3:prefix": "guests/*" } }
    },
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"],
      "Resource": "arn:aws:s3:::<bucket>/guests/*"
    }
  ]
}
```

Then make a user for nntp2 with an access key and this policy, with the number of your
account in place of `<account>`:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["iam:CreateUser", "iam:PutUserPolicy"],
      "Resource": "arn:aws:iam::<account>:user/nntp2-guests/*",
      "Condition": {
        "StringEquals": {
          "iam:PermissionsBoundary": "arn:aws:iam::<account>:policy/nntp2-guest-boundary"
        }
      }
    },
    {
      "Effect": "Allow",
      "Action": [
        "iam:CreateAccessKey",
        "iam:ListAccessKeys",
        "iam:DeleteAccessKey",
        "iam:DeleteUserPolicy",
        "iam:DeleteUser"
      ],
      "Resource": "arn:aws:iam::<account>:user/nntp2-guests/*"
    },
    { "Effect": "Allow", "Action": "iam:ListUsers", "Resource": "*" },
    { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::<bucket>" },
    { "Effect": "Allow", "Action": "s3:DeleteObject", "Resource": "arn:aws:s3:::<bucket>/guests/*" }
  ]
}
```

It may not list your buckets, so the app asks for the name of yours. The app can then list
your guests, stop codes and remove files with it. To make a code, use the command, because
each new guest needs the boundary:

```
nntp2 guest create aws brian --boundary arn:aws:iam::<account>:policy/nntp2-guest-boundary
```

Keep the condition on both actions. Without it, such a sign-in could give a user any
right in your account.

This was built from what the hosts document, and has not been tried with a real
account yet.

##### By hand

In a Backblaze account that you use for other things, do not give nntp2 a key to it. Make
the key of each guest yourself. First make a public bucket in Backblaze's pages. Then ask
nntp2 what to fill in:

```
nntp2 guest create backblaze brian --commands --bucket <bucket>
```

It asks nobody and keeps nothing. It makes up the folder, and prints each field of "Add a
New Application Key", in Backblaze's pages under "Application Keys". Fill them in, and give
the key that you get to the command that it prints last:

```
nntp2 guest code backblaze <folder> --bucket <bucket>
```

It makes the code. nntp2 does not look after such a guest: the bucket is not in the app, and
to end a code you delete its key in Backblaze's pages. For a new code to the same folder,
add `--folder <folder>` to the first command.

#### Setting up a bucket

Any service that speaks the S3 protocol should do. These were tried in
December 2026, with a user publishing, being read and removing a post on each:

| Host | Endpoint | Region | People read at | To make it public |
|---|---|---|---|---|
| Cloudflare R2 | `https://<account id>.r2.cloudflarestorage.com` | `auto` | `https://pub-<id>.r2.dev/`, or your own domain | Turn on the bucket's r2.dev address |
| Amazon S3 | `https://s3.<region>.amazonaws.com` | such as `us-west-2` | `https://<bucket>.s3.<region>.amazonaws.com/` | A bucket policy that lets everyone `s3:GetObject`, with "Block public access" off for policies |
| Backblaze B2 | `https://s3.<region>.backblazeb2.com` | such as `us-west-004` | such as `https://f004.backblazeb2.com/file/<bucket>/`: a file's "Friendly URL" shows it | A public bucket |
| Gcore | `https://<location>.storage.gcore.dev` | the location's code, such as `s-scl2` | `https://<bucket>.<location>.storage.gcore.dev/` | A public bucket |
| Google Cloud Storage | `https://storage.googleapis.com` | `auto` | `https://storage.googleapis.com/<bucket>/` | `allUsers` as Storage Legacy Object Reader, and not Storage Object Viewer, which lets anyone list the bucket too. The key is an HMAC key |
| bunny.net | the S3 address of the storage zone's region, such as `https://la-s3.storage.bunnycdn.com` | such as `la` | the pull zone, `https://<pull zone>.b-cdn.net/` | A pull zone in front of the storage zone, which must be made with S3 on |

Google Cloud Storage gives people the old index for up to a minute after you
publish, and `repository publish` warns of it. DigitalOcean Spaces, which needs
`--public-read`, has not been tried. Each service says in its own words how to
do these:

1. Make a bucket, and note its endpoint, its region, and its name. The
   endpoint is the address of the service, such as `https://s3.example.com`,
   with no bucket in it, even where the service shows one. A service with no
   regions takes `auto`.
2. Let anyone read it without a sign-in: a public bucket, a policy that lets
   everyone get its files, or `--public-read` for a service that can only make
   each file public. Leave listing it closed.
3. Make a key that may list, read, write and delete in that bucket, and in no
   other. Give its id and its secret to `nntp2 sign-in set --bucket`, or to the
   app.
4. Find the address that the bucket's files are read at over HTTPS, or that of
   a CDN in front of it. With `files+` in front, that is your public address.
5. Run `repository init`, then `repository test`. The test reads a file it
   put there through the public address, so it tells you whether step 2 worked.

#### Publishing to a web server with SFTP

Ordinary web hosting that you reach with SFTP will do, with the SSH key you
have, and no account anywhere else. nntp2 runs the `sftp` program of OpenSSH,
which macOS, Linux and Windows 10 and later have. Where it is missing,
`repository test` says so, and how to add it.

```
nntp2 repository init files+https://example.com/nntp2/ --host ssh.example.com --user brianKantor --folder example.com/nntp2
```

1. **`--folder`** is the folder on the server that the public address shows,
   from the folder you are in when you sign in, or from `/`. It is made when it
   is not there. A host or a user that could be read as an option, and a folder
   with anything but letters, digits, `.`, `_`, `-` and `/`, are refused.
   `--port` is for a server that is not on 22.
2. **Your SSH key signs in**, or the key agent. nntp2 never asks for a password,
   never keeps one, and runs `sftp` so that it asks for nothing. Your host says
   how to add your public key to the server.
3. **nntp2 never accepts the key of a server.** Connect once yourself with
   `ssh <user>@<host>`, check the key it shows with your host, and let `ssh`
   keep it. When the key changes, a publish stops and says that the server may
   not be the one it was.
4. **A file arrives whole**: it is sent as `<name>.nntp2-part` and renamed. One
   that a publish left halfway is deleted by the next.
5. **Only what a tree can hold is deleted.** Anything else in
   `<your public key>/`, such as a page of your site, is left there, and a
   publish says so.
6. **The server decides how long a file is kept by a cache.** nntp2 cannot set
   it, as it does for a bucket. nntp2 itself keeps no copy, and a browser or a
   CDN in front of the server can. DreamHost says two days. On Apache, as most
   shared hosting is, a file `.htaccess` in the folder can say less, where the
   host allows it, and turn off the list of a folder that it gives anyone,
   which nntp2 does not need:

   ```
   Options -Indexes
   <Files "index.json">
     Header set Cache-Control "public, max-age=60"
   </Files>
   ```

   nntp2 never lists, changes or deletes a name that starts with `.`.

Tried in December 2026 on DreamHost shared hosting, whose host is
`<server>.dreamhost.com` and whose folder is the domain's name, such as
`example.com`.

"You publish with" in "Publishing and hosting" then says `sftp`, the user, the folder
and the host, and that an SSH key signs in.

#### Publishing to Firebase Hosting

```
nntp2 sign-in set --key-file <path>
nntp2 repository init --firebase
```

In the app, choose "Firebase Hosting" under "Where should your posts be kept?".
nntp2 has not been tried against the real Firebase Hosting yet. This is what its
documents said in December 2026.

1. **The site** is the default one of your project. nntp2 makes nothing there: make
   the project, and its site, in the
   [Firebase console](https://console.firebase.google.com/). The site must have
   nothing else on it, because a publish replaces all of it. nntp2 refuses one
   [that has anything else](#a-publish-to-firebase-hosting).
2. **The key file** is that of a service account, which you make in the
   [Google Cloud console](https://console.cloud.google.com/iam-admin/serviceaccounts)
   with the role "Firebase Hosting Admin" and no other. Add a key to it, as JSON.
   Keep the file where only you can read it.
3. **`.env` has the path of the file**, as `NNTP2_FIREBASE_KEY_FILE`, and the
   file stays where it is. The key in it signs on your computer and is sent
   nowhere. `nntp2 sign-in set --key-file <path> WORK` and `--sign-in WORK` are
   for another one.
4. **The plan with no cost** has
   [10 GB of storage and 360 MB a day](https://firebase.google.com/pricing) for
   what people read. When that is used up, Firebase turns the site off for a time.
5. **On another computer**, put the key file there and run the same two commands.

#### A publish to Firebase Hosting

1. **People get the new site in one step.** nntp2 sends a hash for every file and
   then only the files that the host does not have. Until all are there, people
   get the old site, also when a publish stops half way.
2. **A computer that is behind** sends nothing, and says so.
3. **Older versions are deleted after each publish.** Firebase keeps the
   earlier versions of a site, and a post that you removed is still in those. When
   it does not let nntp2 delete one, the publish still works, and warns you:
   removed posts may be read there. It names the page where you delete them, and
   the next publish tries again. You can publish for that alone.
4. **A site with something else on it is refused**, when you set it up and by a
   publish. That is one that shows a file that nntp2 did not put there, and also
   one that shows nothing, or nothing of nntp2's, and has a version that nntp2 did
   not make: a website that you turned off, or a preview. Delete that version
   yourself if you do not need it. nntp2 marks each version it makes, and deletes
   no other. A preview that you add later stays.
5. **`repository test`** starts a version and deletes it. That sends no file, and
   people see no change.

### Private posts

A private post is for the connections you choose, or for nobody but you. It is
encrypted on your machine, and only they and you can open it. Replies,
reactions and edits to it are private too, for the same people. So are the
answers to a private event, and anyone can see that small private items follow
it, but not that they are answers.

What "private" does not do:

1. **It does not hide that there is a post.** Anyone can see that you
   published something private, when, roughly how large it is and how many can
   read it. They cannot see what it says, whose it answers, or who can read it.
2. **It does not expire.** The encrypted file is public for good. If the key
   file of anyone who can read it ever leaks, whoever has it can open every
   private post that person could.
3. **It does not stop a reader.** They can copy what they read, and someone
   you leave out later keeps what they could read before.
4. **It does not prove who else can read it.** What the app says about who a
   post is for is its author's word.
5. **It does not let you deny what you wrote.** Anyone who can read a private
   post can prove to everyone else that you wrote it, and what it says.

Nobody who knows cryptography has reviewed the encryption yet. A fault found
later cannot be fixed in a post that was already published.

It can have images, and each is encrypted too, with a key that is only inside the
post. About an image:

1. **Anyone can see that it is there**: when you added it, and with which
   private post, so also how many images that post has.
2. **They see roughly how large it is.** An image over 500 KB is made smaller
   first, so an encrypted one has one of two sizes: about 262 KB, or about
   524 KB, which is what nearly every photo takes. You can choose another limit.
   With a higher one there are more sizes, which say more.
3. **They do not see** what it shows, what kind of image it is, its description,
   or whether two of them are the same picture.
4. **It stays for good**, as the post does. Everyone who reads you copies the
   encrypted file, whether they can open it or not.

A private reply, a reaction and a message have no images. Each reader adds about 1 KB to every post, reply and
reaction, so it suits a few people and not a large group. Someone whose profile
was signed before there were private posts cannot be chosen until they sign it
again, which the app offers them. "Private items" in the
[format](docs/format.md) has the encryption.

### Private memory

nntp2 remembers some things about you, and keeps them in one encrypted file in
your repository, `private-memory.txt`. Only you can open it. It holds:

1. Your choices under "Settings", with when to publish and the largest image in a
   private post. Only alerts are for one computer.
2. The groups you stopped reading.
3. When each connection was last fetched and something came with it, and the
   time before that.
4. For each tab of the app, the last fetch whose news you have seen there.
5. Each bucket where you [host guests](#hosting-content-for-guests): the host, its name and
   its region, the name of the profile that signed in at Amazon, when the host last listed
   your guests, and the label and folder of each with when their code was made. No key and
   no code is ever in it.

When you set nntp2 up again from your repository and your key, on this computer
or another, the app is as you left it. A change is saved at once and goes out
with your next publish. It never starts one, but for going back to "When I press
Publish", and never counts as something that waits. `nntp2 memory show` prints what is in it.

What others can find out, and what to expect:

1. **Anyone can see that there is one**, when each publish was, and roughly how
   much is remembered, in steps of 10 KB. Every publish encrypts it again, so
   that does not show whether something in it changed. A wrong clock on your
   computer can: the file has the time it was saved, and that is then more
   than a second later than the publish. A publish that has only this file is
   rare, and is most often from going back to "When I press Publish". So it can
   tell that something in "Settings" changed, and not what.
2. **Every version that was published stays** in the history of your
   repository. If your key ever leaks, whoever has it can open all of them.
3. **nntp2 cannot always tell an older one from the newest.** While the app runs,
   it does not go back to an earlier one than it has read. A command, an app that
   was started again, and a new set-up have nothing to compare with, and take
   what is there. So whoever can write to your repository can put back an older
   one that you published. They can also take it away, and nntp2 then starts an
   empty one and says nothing. They cannot read it or make one up, because it is
   encrypted and you sign it.
4. **Two computers merge only two choices.** When a publish gets what you published
   from another computer, it keeps the memory that was saved later, whole. A fetch
   that brought something saves the memory, so the later one is most often that of
   the computer you are at. When to publish and the largest image in a private post
   are taken from either memory: of each, the choice that you made later holds, by
   the clocks of the computers. A clock that is wrong can let the earlier one hold.

**When to publish** holds on all your computers. Another computer gets your choice
with its own next publish, and says so once, unless nntp2 is stopped just then. A
command with `--json` says it on standard error. A fetch does not bring it. "At once"
goes out with the publish that follows it, and what waits on the other computer
then goes out with the next thing you do there. "When I press Publish" is
published too, by itself and at once, with nothing that you wrote. The other computer stops
after its next publish, which still has what you did there just before. With no
memory, or one that cannot be used, nntp2 waits for you to press "Publish". On a
static host a computer that lacks a post from another one is refused, and gets no
choice until you set it up again, as the message says. It then has the choice that is
on the host, and not one that you made on it and could not publish.

When the file does not open, or is not signed by you, the app says so under
"Settings", and asks before it puts another in its place. Until you agree, a
publish leaves it out. "Private memory" in the
[format](docs/format.md#private-memory) has the encryption.

### A lost key, and a stolen one

Nothing can undo either. There is no reset, no new key for the same identity
and no way to cancel a key. What each one costs has a limit.

On a social media system with a central server, a user is exposed to both by definition. Whoever runs it
can close an account, show anything under its name, and read private messages
that are not encrypted end to end, and so can whoever breaks in. That is
everybody on it at once. Here it takes one person's key, and reaches what that
person could read and sign.

**If you lose your key:**

1. You cannot publish as that identity again. A new key is a new user, whom
   your friends have to add. Signing your old posts again with a new key is
   [planned](docs/plans/todo/new-key.md).
2. You cannot open anything private that was sent to you, or your own private
   posts or private memory. The friends you sent those to still can.
3. What you published in public stays in your repository, and its signatures
   are still valid.

**If someone else has your key:**

1. They can open everything private that was ever sent to you, your own
   private posts, every version of your private memory, and what is sent to that key from then on. They can sign as
   you, for good.
2. They cannot open what your friends sent to other people only, or sign as
   your friends. Those need other keys.
3. The key alone does not let them publish to your repository, which needs your
   sign-in. If they publish somewhere else, the app of a friend asks before it
   follows you to another address.
4. Tell your friends in some other way than a post, because either of you
   could have signed a post. Then start again with a new key.

### Acknowledgements

Brian can tell Phil, with a signature, that they read one version of
Phil's post: Brian **acknowledges** it. Phil can then sign that back: Phil
**confirms** it.
Afterwards Phil knows from Brian's signature that Brian read exactly that
text, and Brian knows from Phil's that Phil has seen it. Each is an item in
its signer's own tree, as a reaction is. "Acknowledgements" in the
[format](docs/format.md) has the rules.

1. **It tells everyone who follows you, for good.** A public acknowledgement
   says that you read the post, and when. One of a private post is sealed to
   its readers, as a reply is.
2. **Nothing acknowledges by itself.** Opening, scrolling past, replying and
   reacting do not. Only "Acknowledge" and "Confirm" do.
3. **A confirmation keeps a copy.** It holds Brian's acknowledgement, signed
   by Brian. If Brian takes it back, anyone with Phil's tree can still check
   both signatures.
4. **It stops at two steps.** Phil cannot know that Brian saw the
   confirmation without a third, which would need a fourth, without end.
   Each has signed, and each knows that the other has. The app says no more.
5. **It names the exact text.** It holds the SHA-256 of the file it
   acknowledges. If the author changes that version in place, the reader says
   that another text of the version was acknowledged. An edit is a new
   version, and an acknowledgement of an earlier one stays.

### Trust marks

Brian can mark a post or a reply of Phil's as trustworthy: Brian says, with a
signature, that they believe what it says. Everyone who follows Brian then sees
"Brian marked this as trustworthy" under it. It is an item in Brian's own tree,
as a reaction is. "Trust marks" in the [format](docs/format.md) has the rules.

1. **It is a claim, and no proof.** The reader always names who made it, and
   never says that an item "is trustworthy".
2. **It is about one text, and not about its author.** How well you know a
   person is under [Trust](#trust). An acknowledgement says only that you read
   something.
3. **It stays with the text that was read.** It holds a hash of that text. If
   Phil edits the post, or changes that version in place, the reader says that
   Brian marked a different version. Brian can mark the new one.
4. **You see only yours and those of your connections.** Anyone can make many
   keys and mark their own posts with them. There are names and no score, and
   marks change nothing else: not the order of the feed, and not what is
   fetched or hidden.
5. **Nothing is marked by itself.** Reading, replying, reacting and
   acknowledging do not.
6. **It tells everyone who follows you, for good,** that you read this, when you
   marked it, and that you believed it. Taking it back leaves it in copies and
   in the history of your repository. One on a private item is sealed to that
   item's readers.

### Messages

A message is a private item for a fixed list of people. It is not a post: it
shows on the page of messages, and never in the feed. With one other person it
is a chat, and with more it is a group.

1. **A group is its list of people, and nothing more.** The first message to a
   set of people starts it. Nobody owns it, and nobody is added or leaves.
   Another list is another group, with no history. Anyone in it can give it a
   title, with a message that everyone in it gets. The latest title holds, and
   a group with none is named by its people.
2. **A message goes to everyone in the group, or is not sent.** It is kept in
   your own repository, as everything you write is, and the others get it when
   you publish and they fetch. Messages show in the order of the times that
   their authors claim.
3. **You start a group only with people you follow and who follow you.** They
   need not follow each other. Each message says, sealed, where everyone in the
   group publishes, and the reader fetches them all. So everyone in a group
   learns where the others publish, and the host of each can see that someone
   at your address reads them.
4. **Being in a group makes nobody a connection.** The posts of someone you do
   not follow stay out of your feed. They are shown by the name that a
   connection of yours has for them, as a ghost is.
5. **The first address counts.** The app reads someone you do not follow where
   the earliest message by you or a connection said, and goes on reading them
   there. What anyone else says is not used. A wrong address can hide messages,
   and cannot forge one.
6. **You can stop reading a group**, and read it again later. The others are
   not told, and can go on writing.

What a private post does not do, a message does not do either. Anyone can see
that a few people publish something private in turn, and how many can read each
one. A message has no title of its own, images, replies or reactions. It can have
[tags](#tags) and [links to items](#links-to-items). When a later version of nntp2 adds something to a message that yours
cannot show, you still see the words, with "Part of this message needs a newer nntp2."
under them. "Messages" in the [format](docs/format.md#messages) has the rules.

### Tags

A tag is a topic that you put a post, a reply or a message under, by writing
`#bread` in it. The reader can show everything that you read under
one tag. It gives the feed topics, as newsgroups gave Usenet.

1. **Nobody owns a tag.** There is no list of all of them and nothing to join.
   A tag is the same tag when its characters are the same.
2. **A tag is on what its author put it on.** A reply does not take the tags
   of the post it answers. The page of a tag shows each thread that has the
   tag anywhere in it, and leads to each photo, offer, event and message with it.
3. **You see a tag as far as you read.** The page has what you and your
   connections wrote, and what anyone else wrote only where your reader shows it
   already, such as a message in a group with you. The list of tags has those
   in it, and no others.
4. **A tag on a private post or a message is private.** Only the people who can
   read it see the tag.

A tag has lowercase letters, digits and hyphens, and capitals that you type
are made lowercase. "Tags" in the [format](docs/format.md#tags) has the rules.

### Links to items

You can point at something that someone wrote from the words of your own
post, reply, offer, event or message: "Phil explains it better than I can", with a
link to what Phil wrote. It is how a post is passed on to the people who
read you.

1. **A link is not a reply.** What you write answers nothing by having one,
   and the thing you link to is not moved or marked.
2. **A link on a line of its own shows the item**, as a small card with who
   wrote it, its title and its first words. Inside a sentence it is a link.
   Either opens the item where it is.
3. **You find what to link to as you write.** A finder in the box searches
   what you and your connections wrote, as "Search" does.
4. **A link is to the item as it is now**, and never to one version.
5. **Nothing is fetched to show a link.** When you do not have the item, the
   app says whose it is and offers "Try to fetch". The first time, it
   explains what fetching tells the host of that person, and you can tell it
   not to explain again.
6. **Something public links only to what is public.** A public link to a private
   item would tell everyone that it exists. The app refuses to write one, and
   shows nothing of the item behind one that another tool wrote.
7. **Something private can link to anything**, also to a private post or a
   message. Whoever can open what it names sees it, and everyone else sees "A
   private item by brianKantor". When you wrote that item, or it is a message, the
   app tells you who cannot open it. Of a private item by someone else it cannot
   know.

A link in something private is sealed with the words, so only its readers learn of
it. A link to a private item or to a message tells them that it exists, who wrote
it, and that you could see it. Someone who writes to you privately may not expect
that. "Try to fetch" on a link that came to you in private also tells the host that
someone was sent it.

"Links to items" in the [format](docs/format.md#links-to-items) has the rules.

### Search

You can search everything your reader has: what you and your connections
wrote, by its words. The box is at the top of the app, over every page, and
`nntp2 feed search` does the same.

1. **It searches what you read, and no further.** Posts, replies, photos,
   offers, events, and the private posts and messages that you can open.
   Nobody you do not read is searched. A photo is found by its caption, and by
   what its author says it shows.
2. **Every word has to be there.** A word matches the start of a word, so
   "prov" finds "proving". Capitals and accents do not count.
3. **A phrase in quotes** matches those words together, in that order.
   `#bread` matches the tag, on a message too.
4. **The latest comes first.** Nothing is ranked.
5. **It keeps nothing.** There is no index on your disk, so the words of a
   private post are written nowhere that they were not already.

### Photos

A photo is one square picture with a short caption, in a feed of its own. It
is a quieter place than the feed of posts, for someone who wants to share
pictures and not to start a discussion.

1. **A photo is a picture, a caption and nothing more.** It has no title and
   answers nothing. The picture is cut square and made small enough for a
   screen before it is saved.
2. **The only answer is a heart.** Nobody can reply to a photo. A reply or
   another emoji that someone writes anyway is not shown.
3. **Photos are in their own tab**, and not among the posts. They are in the
   order they were posted, latest first, and a tag shows only the photos
   that have it. Someone whose
   app does not know photos yet sees one as a post with a picture.
4. **A photo is public.** For a picture that only some people can see, write a
   private post.

"Photos" in the [format](docs/format.md#photos) has the rules.

### Offers

An offer says that you have something for the people who read you: a thing to
give away, a thing to lend, help with something, or something to teach.
People give to those they know before they sell to strangers, and a plain
post cannot say whether the thing is still there.

1. **An offer has a kind.** "Give away", "Lend", "Help" and "Teach" are the
   four. Each has a title, words, and pictures if you like.
2. **Offers are in their own tab**, and not among the posts. You can see one
   kind alone, or one tag. Someone whose app does not know offers yet sees
   one as a post.
3. **You arrange it in a message.** Every offer has "Message", which opens
   your chat with its author, or starts one. Who gets a thing, and when to
   collect it, is settled there and stays private. You can message only
   someone who reads you, as "Messages" says, and the app tells you when the
   author does not.
4. **A thing is available or not.** The owner of a thing to give away or to
   lend switches it to "Not available" when it is gone or lent out, and back
   when it can be had again. The offer does not say who has it.
5. **Help and teaching can gather interest.** Anyone can press "Interested"
   on one, and everyone who reads the offer sees who did. The author sees
   only the people they read.
6. **Teaching can have events.** An event attached to an offer connects the
   offer to teach with a real opportunity to learn: a Saturday at ten, and who
   is coming. It is an event as any other, and the offer shows the ones to come.
   The card of the offer calls them dates.
7. **An offer can end.** You give it a last day when you write it, or switch
   it to "Not available" when you like.
8. **An offer is public**, with who is interested in it. There are no private
   offers.
9. **No money.** An offer is never a sale.

"Offers" in the [format](docs/format.md#offers) has the rules.

### Events

An event says that something happens at a time, and asks who is coming.

1. **An event has a title, a start, and an end if you like.** Where it is,
   and anything else, is in its words. Each reader sees the time in their own
   time zone.
2. **Events are in their own tab**, soonest first, and one that is past
   drops out.
3. **You answer yes, no or maybe.** Everyone who reads the event sees who
   answered what, of the people they read. You can change your answer or
   take it back.
4. **An event is not moved.** To change its time, you cancel it and write
   another, so nobody is counted as coming at a time they did not answer.
5. **A cancelled event stays**, marked "Cancelled", until its date has
   passed, so that the people who answered see it.
6. **Nothing limits how many come.** Someone with room for six says so in
   the words.
7. **A private event is for the people you choose**, as a group of messages
   is. Only they see it, and only they see who is coming. You can invite people
   you follow who follow you. They need not follow each other: each of them sees
   the answers and the replies of all, and none of the others' posts. So
   everyone invited learns who else is and where each of them publishes, and
   their computers read the others until 30 days after the event is over. After
   that you no longer see what people you do not follow wrote there. Replies
   by you and your connections stay, under a line that says what is missing: each
   says, sealed inside, which event it is under. One from an nntp2 that is too old
   to say so is then among the posts. Who is
   invited is fixed when you write it. Other people are another event.

"Events" and "Answers" in the [format](docs/format.md#events) have the rules.

### Votes

Phil can ask a question with options, and name the connections who may vote
on it: a **motion**. Each voter signs a **vote** for one option, or abstains.
Once voting is over, each voter can sign the **result**: every vote that
counts. When more than half of the voters have signed the same result, it is
final. Each is an item in its signer's own tree. "Votes" in the
[format](docs/format.md) has the rules.

1. **A vote is for good.** It cannot be edited, and once it may have been
   published it cannot be removed. Every vote is signed over the question, so
   anyone who has the question can check it, also after the voter deletes
   their file.
2. **Everyone counts for themselves.** The count is worked out from the files
   you have, and the same files give the same count. A vote carries every
   other vote its voter had, so a vote that one voter missed comes along with
   the next.
3. **The voters need not follow each other.** Each has to follow the one who
   started it, and be followed back. A fetch also reads the voters you do not
   follow, for each vote that names you, until its result is final or 30 days
   after it closed. Their hosts can see that someone at your address reads
   them.
4. **Only the voters can read a private one**, and its votes and results.
5. **A vote can be broken.** When someone voted twice, when a result is over
   another text of the question, or when a final result leaves out a vote that
   one of its signers had, the app says so, and still shows the count. Who
   disagrees can start the vote again.

More than half of the voters together can leave out a vote, or let in one that
came late. They cannot change a vote or make one up. A vote is not secret:
everyone who can read it sees who voted for what.

## How it is arranged

### Code and content

There are two kinds of repository, and they are kept apart.

1. This repository is code: the authoring tools and the reader. It holds
   nothing about any particular person. Most users never change it.
2. A content repository holds one person's identity and content: their key
   file, profile, connections and items. By convention it is named
   `<handle>-nntp2`, and any other name works as well.

The [file format](docs/format.md) is the contract between them. A user can
upgrade this code, run a different version, or use another tool entirely,
and their content repository keeps working.

### Workspace

To read and write, you check out content repositories inside your copy of
this code repository:

```
nntp2/                      this repository: code only
  config/default.json       where things are (see Configuration)
  me/                       a clone of your own content repository
    identity.key            your private key, ignored by git
    <your public key>/...
  connections/
    philLapsley/            a copy of philLapsley-nntp2
    brianKantor/            a copy of brianKantor-nntp2
  ghosts/
    <public key>/           a copy of someone you do not follow, once you ask to read them
  members/
    <public key>/           a copy of someone you do not follow who is in a group of yours
```

1. `me/` and the directories in `connections/` are ordinary git clones, each
   with its own history. The copy of a connection who publishes on a static host
   is their files alone. This repository ignores everything inside them, so
   content changes never show up as code changes.
2. `me/` is not in this repository at all. It exists once you clone your
   content repository there. `connections/` is kept in place by a
   `.gitkeep`.
3. `connections/` holds a copy of each connection in your profile, and
   nothing else. It is derived from your profile, and can be deleted and
   pulled again. Each copy is in a directory named by the connection's
   alias, else its handle, else the start of its public key. Anything else
   in `connections/` is stray: the tools read nothing from it,
   `connection create` replaces it when it needs the name, and
   `connection pull` deletes it. Keep nothing
   of your own there, and point `connections.dir` only at a directory
   that holds nothing else.
4. `me/identity.key` is your private key. It stays with your content
   repository because it is part of your identity, but it must never be
   committed: the repository is public. Its `.gitignore` lists the key file,
   and `repository publish` refuses if git is not ignoring it or is tracking it.
5. `members/` is a cache too. A fetch deletes the copy of anyone whom no group
   that you read needs, and leaves alone whatever is not named by a public
   key. `ghosts/` is apart from it because what is there is what you asked to
   read, and no fetch deletes it.
6. Changes to `me/` wait for each other, whether they come from the app, from
   a command or from a script that calls one, so two at the same moment are
   both kept. One that has waited for 10 seconds gives up, says so, and
   changes nothing. Your profile is always replaced whole, so a change that is
   cut short leaves the one you had.
7. This works between programs on one computer. A folder on a network drive,
   or one that is synced between computers, may not keep two computers apart.
   If `me/` is in one, make changes from one computer at a time.

### Trust

There are three separate questions, and they have different answers.

1. **Did this key write this?** The signature answers it. No trust is needed.
2. **Is this the key I meant to connect to?** Only you can answer it. You
   get someone's location or public key from them directly, once. Your
   connection records the public key, and the reader reads only what that
   key signed. If the location later holds another key's profile,
   `nntp2 connection troubleshoot` says so. Later locations can come from
   their own profile, where they are signed, or from the profile of another
   connection of yours. Neither is read until you ask, and then the key must be
   the same.
3. **Do I want to see what this key writes?** Your connections answer it.
   The reader shows your own content and your connections' content, and
   nothing else. It does not fetch the connections of your connections, so
   a reply from someone you do not follow does not show, even when it answers
   someone you do. Someone you do not follow, and whom a connection of yours
   answers or follows, is a **ghost**. What a connection writes to a ghost is
   not in your feed either: a ghost beside the connection's name says that
   there is some, and leads to it. You can ask to read a ghost, as
   [Ghosts](#ghosts) says.

A connection is public: anyone who reads your profile sees whom you pull
from.

#### How well you know someone

A `connection` line can have a `trust` from 1 to 5, as "Connections" in the
[format](docs/format.md) defines. It says how far the owner of the profile
knows and trusts the person, and not what kind of relationship it is. It is no
proof that anyone checked a public key, and it changes nothing else: not what is
fetched, not the order of the feed, and not who can read a private post.

1. Nothing is chosen for you, and saying nothing is no low step. No step is a
   bad word about anyone.
2. It is public and signed. The person it is about can read it, and can
   neither refuse it nor take it down. Each change is a commit, so anyone can
   see when it went up or down, and older copies of your profile keep it.
3. Only you set it. A line that someone sends you with a `trust` in it sets
   none: "Add connection" takes it out.
4. The app shows it in words, from `src/trust.ts`, and the file holds the
   number, so the words can change and the numbers keep their meaning.
5. The reader shows the step of each of your connections, what a connection says
   about you, and on the page of a ghost what each of your connections who
   follows them says.

Since when someone has followed someone is worked out from the history of the
profile, with `src/since.ts`, and stored nowhere: the `updated` time of the
oldest version in the unbroken run of versions with the line. Someone removed
and added again counts from the last time. It is a claim and no proof: the owner
can sign any time and rewrite their history, and a lost history gives a later
day. The history of a connection's profile is in their copy, so this works for
a ghost too, with no copy of the ghost. At most 1,000 versions are read.

How often you and a connection answered each other is plain counts of replies,
of reactions and of answers to offers and events, the private ones you can open too, but no group messages and no
trust marks. Only you see them, and they are never written.

A [trust mark](#trust-marks) is about one text and not about a person. It says
that someone you follow believes what that text says. It does not say that it is
true, and nothing is worked out from it about its author.

Names come from your own connections, never from what anyone else claims.
The reader shows a connection by your alias for them, else by the handle
your connection recorded. Anyone else, such as the author of a placeholder,
has no name, and is shown by the start of their public key. For a ghost, the
reader also shows the name that a connection of yours has for them, and always
says whose name it is: "brianKantor, as philLapsley follows them". It never
shows the handle that a ghost's own profile claims. A stranger who
takes someone's handle gains nothing by it.

### The reader

The reader works from your own tree and your connections' trees. It
verifies the items it shows and builds threads by matching `ref` headers
against the keys it has seen. A response shows up for a reader only if
that reader pulls from the responder. Reactions are counted from the
reactions in those trees, each person once for each emoji. The count is
worked out when the feed is built and is stored nowhere. Acknowledgements are
found the same way, with each person counted once, and a confirmation adds
the acknowledgement it holds a copy of. They are in no thread, and they do not
move one up the feed. Nor do trust marks, which it shows only from you and your
connections, apart from those on another text.

Content can be missing at any time. The reader shows a placeholder for what
is missing and keeps everything else. The cases are listed under "What a
reader must tolerate" in the [format](docs/format.md).

The reader shows each connection's content as it stands in the newest copy
it has pulled, so edits and removals take effect on the next pull. If a
connection's repository cannot be reached, it keeps showing the last copy
and says when that was pulled. Other readers may choose differently.

### Ghosts

Your connections talk with people you do not follow. Nothing of those
people's is fetched or shown until you ask.

1. A thread whose top is missing, and was written by a ghost, is not in the
   feed. One that holds anything of yours stays, with a stand-in at the top:
   see "At the top of a thread", below. So does one whose missing
   top is yours or a connection's: that was removed, or is not fetched yet.
2. A connection's answer to a ghost's reply that you do not have shows in the
   thread it is in, under a stand-in for the missing reply, when the answer
   says which thread that is. See "In a thread", below.
3. A ghost beside a connection's name in the left column, and nowhere else,
   says that they answer ghosts. The number is how many ghosts they answered
   in the last fetch that brought something from them, each person once, and there
   is none when it brought no such answer. A fetch that brings nothing from them
   leaves it. Only the author of what is missing counts: an answer to a
   connection, further down under a stand-in, is no answer to a ghost. It
   opens a list of the first four ghosts, under a link to all of them. Each
   leads to a page with that ghost, or every ghost: their handle, "Preview
   their posts" and "Connect", which opens
   "Add connection" with their key and address filled in. Under the name is
   the start of their public key, with "Copy" and "Show" for all of it. Under
   "Mutual connections" is a box for each connection of yours who follows
   them, with the name you have for the connection, since when they have
   followed the ghost, and a list of what else is known: how well they say
   they know them, and how often each answered the other. Below is what your
   connection wrote to them, also what is in the feed under a stand-in. In a
   thread, "Add…" beside a ghost's name leads to that ghost on this page.
4. "Preview their posts", on that page, copies the ghost's repository and shows
   their public posts. "Check for ghosts", under a connection's
   post, copies the repository of each ghost that its author follows, and shows
   their replies in the thread, in a colour of their own, until you press
   "Hide ghosts" or the app stops.
5. The address comes from a `connection` line in a connection's profile, and
   only an `https://` one is read, or one on GitHub, which is read that way.
   With no such line, a ghost cannot be read. Everything is verified against the
   key in the line.
6. Reading a ghost tells the host of their repository that someone at your
   address read it, as a fetch tells the host of a connection's. The app says so
   first, until you tick "Don't show this again".
7. The copies are in `ghosts/`, and only these features read them. They can be
   deleted at any time. When you add a ghost as a connection, their copy there
   goes.

#### In a thread

Phil posts, Brian replies, and Phil answers Brian. If you follow Phil and not
Brian, Phil's answer names only Brian's reply, which you do not have. So a reply
says which thread it is in, with a `thread` header: see "Threads" in the
[format](docs/format.md). nntp2 writes it on every public reply.

```
phil   Which newsreader do you use?
 └ 👻 A reply by someone you do not follow: brianKantor, as phil follows them   [Look for it]
    └ phil   I tried that one, and it lost my settings.
```

1. A **stand-in** is the placeholder for a missing reply by a ghost, in the
   thread that the answers to it name. There is one when you or a connection
   wrote a public answer to it that names a post, every such answer names the
   same post, and that post is here, public, starts a thread, and is yours or a
   connection's. An offer starts one, and so does an event, also one of an
   offer. Otherwise the answer is hidden as above.
2. It stands directly under the post, at the time of the earliest answer to it,
   and everything public that answers it is under it. A line above it says
   "Earlier replies may be missing": nobody can say how many there are between
   it and the post. A private answer stays out of the thread, as ghost content.
3. "Look for it" reads the missing reply from its author's repository. If that
   answers another that is missing, it goes on to that, and so on up to the
   post, so it may read the repositories of several people. It reads only those
   files, and keeps no copy. The address is as in 5 above. With none for the
   author of the stand-in there is no button, and it says "None of your
   connections says where they publish."
4. It stops at what you have, at what you or a connection wrote, at a reply it
   cannot read or find, at a loop, and after 20 replies, and keeps what it found.
   The next missing one is the new stand-in, and says why it was not found.
5. What it found shows in its place, in the colour of a ghost. If the chain
   leads to another thread, the answers go there with it: the chain decides,
   not the header. It stays until "Hide ghosts" on the post, or until the app
   stops.

#### At the top of a thread

You answer Phil under Brian's post, or stop following Brian after you wrote
under one. The thread stays in your feed because something in it is yours.

```
👻 Something by someone you do not follow: brianKantor, as phil follows them   [Look for it]
 └ phil   I'll be there.
    └ you   Me too.
```

1. The placeholder at the top is a stand-in too. It says "Something" because
   nobody can say whether a post is missing there or a reply.
2. "Look for it" works as in a thread. If it finds a reply, it goes on up, and
   the next missing one is the new top.
3. A photo, an offer or an event of a ghost's is not shown. The stand-in then
   says that it is one of those.
4. What it found shows until "Hide ghosts", until the app stops, or until
   nothing in the thread is yours.
5. When only private items answer what is missing, it may be private too. The
   placeholder is then a plain one, and nothing looks for it.

## Implementation plan

TypeScript throughout, on current Node, so that the command-line tool and
the browser reader share one implementation of the format.

```
src/keys.ts      identities, signing and verifying (WebCrypto)
src/shell.ts     the parts of a command for the user to copy, for PowerShell and for sh
src/signed.ts    the signed file layout shared by items and profiles, and reading older versions of it
src/changesets/  what takes a file from one version of the format to the next (none yet)
src/item.ts      items
src/offers.ts    offers: their rules, their kinds and whether one can be had
src/events.ts    events: their rules, their answers, their order and whether one is to come
src/answer.ts    an answer to an item, such as "interested" or "yes", and which one of a person's counts
src/message.ts   messages: their rules, which group each is in, and the order
src/profile.ts   profiles and connections
src/memory.ts    the private memory: its file, and what is in it
src/connectionline.ts a connection line as text to copy, paste and edit
src/contrast.ts  how well one colour stands out on another, for the themes and their tests
src/image.ts     images: their names and limits, removing what a camera wrote in them, and encrypting one
src/ref.ts       references
src/links.ts     the links to items in a text, and the first words of an item for a card
src/indexfile.ts the index: the list of everything a user publishes, with the hash of each file
src/githubaddress.ts the addresses of repositories on GitHub, your own two, and what someone types to find one
src/staticaddress.ts the address of a static host: telling it apart from a git URL, and checking it
src/placecode.ts the code for a place that someone shares: writing and reading it, and what to tell whoever uses one
src/brought.ts   whether a fetch of a connection brought something (Node only)
src/fetchfile.ts fetching one file over HTTPS from an address that someone else chose (Node only)
src/staticcopy.ts filling the copy of someone who publishes on a static host (Node only)
src/signins.ts   the key that a bucket is signed in to with, from .env or from Amazon's command-line tool (Node only)
src/connect/     making a bucket in an account you have, a file for each host (Node only, but for hosts.ts)
src/guests/      the people who publish in a bucket of yours: their keys and files at each host, and the same as lines for Amazon's tool (Node only, but for hosts.ts and remembered.ts)
src/guests/kept.ts the key that nntp2 made for itself at Backblaze, in ~/.nntp2/backblaze.json (Node only)
src/targets/     where the files of someone who publishes to a static host are put: a folder, a bucket, or a web server with SFTP (Node only)
src/deploys/     the host that takes a whole site at once, Firebase Hosting, and signing in with a key file from Google (Node only)
src/atonce.ts    doing a few things at once, until one fails
src/config.ts    configuration, and the secrets in .env (command-line tool only)
src/dotenv.ts    changing .env, which nothing else writes (Node only)
src/privately.ts putting a file that holds a secret in place whole, readable by you alone (Node only)
src/hosts/       the git hosts that can make your content repository, and what only GitHub can do (Node only)
src/git.ts       git: is the key file ignored, commit, push, clone, fetch (Node only)
src/files.ts     whether a file is there, moving a folder, and names Windows refuses (Node only)
src/own/         your own content, one file for each part of it (Node only)
src/own/lock.ts  letting one change to your content finish before the next begins
src/own/write.ts putting a file in place whole, or not at all
src/own/keyfile.ts the key file, and keeping it out of git
src/own/bytes.ts keeping the exact bytes of your signed files, whatever git is set up to do
src/own/profile.ts your profile and its connections
src/own/repository.ts cloning me/, and your status
src/own/items.ts new items, images, edits, removals, reactions, acknowledgements, trust marks
src/own/upgrade.ts signing your files again in the newest format
src/own/host.ts  what of yours your repository has, after a push that failed
src/own/place.ts where you publish, and the old place while you move
src/own/target.ts the settings that say where your files are put, on a static host
src/own/upload.ts putting the files of a commit on a static host
src/own/site.ts  replacing the whole of a site with a commit, and deleting its older versions
src/own/newsite.ts finding the site to publish to
src/own/publish.ts what is not published yet, writing the index, and publishing
src/own/discard.ts putting your content back to what you last published
src/own/choice.ts what the user chose, for all their computers: when to publish, and how large an image in a private post may be
src/own/scale.ts making a picture smaller, for a private post
src/own/move.ts  moving your repository to another address
src/own/memory.ts  what nntp2 remembers about you
src/own/stopped.ts the groups you stopped reading
src/tree.ts      reads and verifies one user's tree, or yours and your connections' (Node only)
src/copies.ts    making, updating, reading and deleting a copy of someone you do not follow (Node only)
src/moving.ts    what the command and the app both say while you move to another address
src/ghosts.ts    the people your connections answer, what is known about them, and looking for their missing replies (Node only)
src/groups.ts    your groups, and reading the people in them whom you do not follow (Node only)
src/underevents.ts what is under a private event, also where something in between is not here
src/invited.ts   the people invited to private events whom you do not follow, and what to take from their copies (Node only)
src/feed.ts      builds the feed from verified items: threads, placeholders, reactions, acknowledgements, trust marks, names
src/search.ts    finds what matches some words in the feed and the groups, and keeps nothing
src/acknowledgement.ts the rules of an acknowledgement and a confirmation, for the writer and the reader
src/trustmark.ts the rules of a trust mark and the text hash, for the writer and the reader
src/ballot.ts    votes: the rules of a motion, a vote and a result, the ballot text, proofs, and counting
src/votes.ts     each vote as the reader shows it, counted from what the user has
src/motions.ts   the voters of each vote whom you do not follow, and what to take from their copies (Node only)
src/answers.ts   how often one person answered another: counts of replies and reactions
src/since.ts     since when someone has followed each connection, from the history of their profile (Node only)
src/trust.ts     the words for each step of how well someone knows a connection
src/connections.ts copies of your connections: find, connect, disconnect, list, clone, fetch, verify (Node only)
src/troubleshoot.ts tests what fetching one connection needs, and publishing to your own place, and says what to do (Node only)
src/destination.ts the place you publish to: its name, its addresses and what signs in there
src/update.ts    bringing this copy of the code up to date, and why it cannot be (Node only)
src/views.ts     shapes of what the tool reports, shared with app/web
src/verbs/       everything a user can do: one file for each thing, each verb defined once (Node only)
src/cli.ts       the nntp2 command: how each verb reads its arguments and prints its result
app/server.ts    the local app's server: API and front end on one port
app/port.ts      the port the app listens on, and asking for another when it is in use
app/api.ts       the local app's JSON API: a route for each verb
app/web/         the local app's React front end
web/             static reader: verifies items, shows threads     (not written)
site/            the pages on GitHub Pages: overview, verbs, hosting, cryptography in three pages, groups, roadmap, contributing, a lost or stolen key
install/get.sh       what the line in "Getting started" runs: gets the code, then runs install.sh
install/install.sh   installs what nntp2 needs, sets up your terminal, and signs you in to GitHub
install/Brewfile     the tools Homebrew installs
install/get.ps1      what the line in "On Windows" runs: gets git and the code, then runs install.cmd
install/install.cmd  runs install.ps1 on Windows, which refuses to run it directly
install/install.ps1  does on Windows what install.sh does, with winget
start.cmd            starts the app on Windows
nntp2.cmd            the nntp2 command on Windows
docs/accessibility.md  what to check by hand in the app, with the keyboard and with a screen reader
scripts/sim.sh       runs the app for several users
scripts/experiment.ts starts and resets a branch of everyone's content repository
scripts/walkthrough.ts runs docs/walkthrough.md in Chrome, on a branch
scripts/walkthrough-log.ts the log that each run of the walkthrough writes
scripts/format-fixtures.ts writes the files in test/formats/, once for each version of the format
scripts/trial-format.ts copies this checkout with a newer format in it, to try an upgrade with
scripts/web-guides.ts  copies the guides of Modern Web Guidance into the web-platform skill
scripts/themes.ts      makes the app's themes from terminal colour schemes
scripts/site.ts        serves or builds the site in site/
test/
LICENSE          the licence of the code: the GNU Affero General Public License, version 3
LICENSE-docs     the licence of the documents: Creative Commons Attribution 4.0 International
```

The format code (`keys`, `signed`, `changesets`, `item`, `message`, `profile`, `connectionline`, `image`, `ref`), `feed`
and `search` run in Node and in a browser.

Everything a user can do is a **verb**, named by the thing it acts on and the
action, and defined once in `src/verbs/`. Each is a command,
`nntp2 <thing> <action>`, and a route of the local app's API. Run a command
with `node src/cli.ts <thing> <action>`. A thing alone, such as
`node src/cli.ts connection`, lists its actions.

```
nntp2 identity create                          create your key
nntp2 identity show                            show who you are, and the next step of setting up
nntp2 identity set [--handle <h>] [--bio <text>] [--yes]
                                               change your handle or your bio, sign your profile and publish it
nntp2 repository create <name> [--host <host>] [--yes]
                                               make your content repository on GitHub or Codeberg, and clone it into me/
nntp2 repository init <files+https-url> --directory <path>
                                               set up me/ to publish to a folder on a web server
nntp2 repository init <files+https-url> --endpoint <url> --region <r> --bucket <b>
                      [--prefix <p>] [--sign-in <NAME>] [--public-read]
                                               set up me/ to publish to a bucket
nntp2 repository init <files+https-url> --host <h> [--port <n>] --user <u> --folder <path>
                                               set up me/ to publish to a web server with SFTP
nntp2 repository init [<files+https-url>] --firebase [--sign-in <NAME>]
                                               set up me/ to publish to Firebase Hosting
nntp2 repository init <git-url> [--push <git-url>]
                                               clone a content repository that you made yourself into me/
nntp2 repository verify                        check every file in your tree and every copy
nntp2 repository test                          test the place you publish to, and say what to do
nntp2 repository changes                       list what is not published yet
nntp2 repository upgrade                       sign your older files again in the newest format
nntp2 repository publish [--only <profile | memory>] [--yes]
                                               verify, commit and push me/
nntp2 repository discard [--yes]               put your content back to what you last published
nntp2 repository set [--publish <at-once | on-demand>] [--private-image-bytes <n>] [--yes]
                                               choose when what you write is published, or how large
                                               an image in a private post may be, on all
                                               your computers
nntp2 repository move <git-url> [--push <git-url>] [--yes]
nntp2 repository move <files+https-url> --directory <path> [--yes]
nntp2 repository move <files+https-url> --endpoint <url> --region <r> --bucket <b> [--prefix <p>]
                      [--sign-in <NAME>] [--public-read] [--yes]
nntp2 repository move <files+https-url> --host <h> [--port <n>] --user <u> --folder <path> [--yes]
nntp2 repository move [<files+https-url>] --firebase [--sign-in <NAME>] [--yes]
nntp2 repository move --name <repository> [--yes]
                                               publish at another place from now on, and at the old one too
nntp2 repository move --finish [--yes]         stop publishing at the old place
nntp2 repository connect <aws | gcore | digitalocean> --region <r>
                      [--sign-in <NAME | aws-profile:<profile>>] [--handle <h>]
                      [--make-public] [--yes]
                                               make a bucket in your account, and publish there. It asks for the key or the token
nntp2 repository join [--yes]                  publish in a place that someone shares. It asks for the code they gave you
nntp2 hosting create backblaze                 set up hosting for guests: makes a bucket and a key that nntp2 keeps. It asks for your master application key
nntp2 hosting show backblaze                   say what is set up, from what is on this computer
nntp2 hosting remove backblaze [--yes]         delete the key that nntp2 keeps, there and here. The bucket and the guests stay
nntp2 guest create <aws | backblaze> <label> [--folder <folder>] [--boundary <arn>]
                                               let someone publish in a folder of your bucket, and get the code to send them
nntp2 guest list <aws | backblaze> [--sizes]   list who may publish in your bucket, and who has files there
nntp2 guest stop <aws | backblaze> <folder>    end a code. The files stay
nntp2 guest remove <aws | backblaze> <folder> [--key <public key>] [--yes]
                                               delete what a guest left, or the files of one public key
                                               Each of these four remembers the bucket and its guests, and at aws also takes [--bucket <b> --region <r>]
                                               [--sign-in aws-profile:<profile>] [--commands [--shell <sh | powershell>]]
nntp2 guest create backblaze <label> --commands --bucket <b> [--folder <folder>]
                                               say what to fill in to make the key of a guest by hand
nntp2 guest code <aws | backblaze> <folder> [--bucket <b> --region <r>]
                                               make the code from a key that you made for a folder yourself
nntp2 bucket list aws [--sign-in aws-profile:<profile>]
                                               list the buckets in your account at Amazon, where you could host guests
nntp2 sign-in set <host>                       keep the token for a git host in .env. It asks for the token
nntp2 sign-in set --bucket [<name>]            keep the key for a bucket in .env. It asks for the key id and the secret
nntp2 sign-in set --key-file <path> [<name>]   keep the path of the key file for Firebase Hosting in .env
nntp2 sign-in list                             list the tokens and keys that nntp2 has, by name alone
nntp2 sign-in find                             list the profiles of Amazon's command-line tool, by name alone
nntp2 connection list                          list your connections and their copies
nntp2 connection show <name or public key>     say since when, how well and how often, from what is on disk
nntp2 connection find <GitHub username or address>
                                               see whose profile is there, and add nothing
nntp2 connection create <location> [--alias <a>] [--key <public key>] [--trust <1-5>]
                                               add a pull connection, copy their repository and publish your profile
nntp2 connection edit <name or public key> --trust <1-5, or none>
                                               say how well you know a connection, and publish your profile
nntp2 connection remove <name or public key>   remove a connection and its copy, and publish your profile
nntp2 connection pull                          fetch every connection, resetting each copy to theirs
nntp2 connection move <name or public key> [<address>] [--yes]
                                               read a connection at their new address, and publish your profile
nntp2 connection troubleshoot <name, public key or address>
                                               test what fetching needs, and say what to do
nntp2 feed show [--photos] [--tag <tag>]       show what you and your connections wrote, or their photos, or what is under one tag
nntp2 feed search <words>... [--kind <kind>] [--by <name or public key>] [--tag <tag>] [--public] [--limit <n>]
                                               find what you and your connections wrote, the latest first
nntp2 tag list                                 list the tags in what you read, your messages too
nntp2 ghost list <name or public key>          list whom a connection answers or follows, and you do not
nntp2 ghost preview <public key>               copy the repository of one of those, and show their posts
nntp2 ghost check <ref>                        look for their replies to a connection's post
nntp2 ghost find <ref>                         read a missing post or reply of theirs that stands in a thread
nntp2 group list                               show your messages, by the people they are between
nntp2 group pull                               read the people in your groups whom you do not follow
nntp2 group set --with <who>... --title <title>
                                               change the title of the group with exactly these people
nntp2 group stop --with <who>...               stop reading the group with exactly these people
nntp2 group resume --with <who>...             read it again
nntp2 message create --with <who>... [-m <text>]
                                               sign a message to exactly these people
nntp2 post create [--title <t>] [-m <text>] [--image <file> --alt <description>]...
                                               prints <public key>/<contentid>/1
nntp2 post create (--to <connection>... | --private) [--title <t>] [-m <text>] [--image <file> --alt <description>]...
                                               the same, for only those people, or only you
nntp2 photo create --image <file> [--alt <description>] [-m <caption>]
                                               sign a photo: one square picture, with a caption
nntp2 offer create <kind> --title <t> [-m <text>] [--image <file> --alt <description>]... [--until <time>]
                                               sign an offer to give, lend, help or teach
nntp2 offer edit <content> [--available <yes or no>] [--until <time, or none>]
                                               say whether an offer of yours is available, or change its last day
nntp2 offer list [--kind <kind>] [--tag <tag>] [--ended]
                                               list the offers of you and your connections
nntp2 event create --title <t> --when <time> [--ends <time>] [-m <text>] [--image <file> --alt <description>]...
                                               sign an event, and ask who is coming
nntp2 event create --offer <content> --when <time> [--title <t>] [--ends <time>] [-m <text>] [--image <file> --alt <description>]...
                                               the same, attached to an offer of yours to teach
nntp2 event create ... --with <who>...         the same, private, for the connections you name
nntp2 event cancel <content>                   call off an event of yours
nntp2 event list [--tag <tag>] [--past]        list the events of you and your connections, the soonest first
nntp2 answer create <ref> interested           say that you are interested in an offer to help or to teach
nntp2 answer create <ref> <yes, no or maybe>   say whether you come to an event
nntp2 answer remove <ref>                      take back your answer
nntp2 reply create <ref> [-m <text>]           respond to an item
nntp2 reaction create <ref> <emoji>            add a reaction
nntp2 reaction remove <ref> <emoji>            take back a reaction of yours
nntp2 acknowledgement create <ref>             tell the author you read that version, or confirm
                                               an acknowledgement of your own item
nntp2 acknowledgement remove <ref>             take back your acknowledgement or your confirmation
nntp2 trustmark create <ref>                   say that you believe what that version says
nntp2 trustmark remove <ref>                   take back your mark, whichever version it is for
nntp2 motion create --title <t> --option <o>... --voter <who>... --closes <time> [--quorum <n>] [--pass <n>]
      [--required <who>...] [--private] [--not-voting] [-m <text>]
                                               start a vote among connections who follow you
nntp2 motion list                              list the votes you can see, counted
nntp2 motion pull [<motion>] [--yes]           read the voters you do not follow
nntp2 vote create <motion> --choice <n>|abstain
                                               vote, once and for good
nntp2 result create <motion> [--yes]           sign the result of a vote that is over, after it is shown
nntp2 item edit <content> [--title <t>] [-m <text>] [--ends <time, or none>] [--leave-out]
                                               sign the next version of your own content
nntp2 item remove <content>[/<version>] [--yes]
                                               delete your own content, or one version of it
nntp2 item find <public key>/<contentid>       read one item that a link names and you do not have
nntp2 file get <public key> <name> [--item <contentid>/<version>] [--out <path>]
                                               write an image from a post to stdout, or to a file
nntp2 file remove <name>                       delete an image or a private file of yours that no post uses
nntp2 memory show                              show what nntp2 remembers about you, which only you can open
nntp2 memory set <part> <json> [--yes]         change one part of it: preferences, stopped, fetched or opened
nntp2 app show                                 show which version of nntp2 this is, and what is new
nntp2 app check                                ask where nntp2 came from for a new version
nntp2 app update [--yes]                       get the new version that app show lists
```

Every command takes `--json`. It then prints the verb's result as JSON, the
same as the route sends, and an error as `{ "error": "<message>" }` on
standard error. A command that publishes by itself has two more lines there, when they
apply: `{ "notPublished": "<why>" }`, and `{ "chosenElsewhere": "at-once" }` or
`"on-demand"`, when that publish brought the choice from another computer. Read that from a script, and not the text, which is for
people and can change. A command exits with 2 when its arguments are wrong
and 1 when it fails. `file get` prints the bytes of the image either way.
`nntp2 --help` prints this list, and `nntp2 post --help` the part about posts.

1. `repository create` makes a public repository called `<name>` in the
   GitHub account that `gh` is signed in to, then does what
   `repository init` does with it. With `--host codeberg.org` it makes it on
   Codeberg instead, in the account of the token for `codeberg.org` in
   `NNTP2_HOST_TOKENS`, and asks over HTTPS alone. People read the
   `https://` address, and it pushes to the SSH one, which git sends over
   HTTPS with the token, or over SSH with a key and no token. Any other host
   is refused: make the repository there, and give its URL to
   `repository init`. If the account has one by that name, it
   makes nothing and uses that, so it also sets up another computer, and can
   be run again if it failed. When that repository holds an identity whose key
   file is not at `identity.keyFile`, it first says whose public key that is
   and asks `Continue as this identity?`. After a yes it clones, and prints the
   command that copies the key file in. After a no nothing is changed, and
   another name starts a new identity. `--yes` is the yes without a terminal.
   With neither, it prints the question and exits with `1`. It refuses a private repository, which nobody
   could read. By convention `<name>` is `<handle>-nntp2`.

   `repository init` clones a repository that you made, with nothing in it,
   into `me/`, then adds the
   key file to its `.gitignore` if git does not already ignore it. `repository init` refuses
   a repository whose commits hold anything but `.gitignore` and one
   `<public key>/` tree, so pasting the URL of some other repository fails
   and leaves nothing behind. It clones into a directory beside `me/` whose
   name starts with `.incoming-`, and moves it to `me/` when it is complete,
   so a clone that fails never touches what is in `me/`. It also refuses when `me/` is already a
   repository or holds anything. It does not commit the `.gitignore` change.

   `<git-url>` is where people read you, and it is cloned with no sign-in, so
   a repository that nobody could read is found now. `--push` is the address to
   publish to, when it is another one. An SSH address on GitHub can be given
   alone: people get the `https://` one, and you push to the one you gave, as
   `repository create` also does when `gh` uses SSH. An SSH address on any other
   host does not say where people read you, so it is refused alone. So is an
   address with a password in it. The two are git's own `remote.origin.url` and
   `remote.origin.pushurl` in `me/`. For a `me/` that you cloned by hand from an
   SSH address, `identity show` says what to run if people cannot be given one.
2. `identity create` makes the key file. It never overwrites one. Before it
   writes the key, it adds the key file to the content repository's
   `.gitignore` if git does not already ignore it, then checks that git
   ignores it. It refuses, and makes no key, when a `<public key>/` tree is
   committed: the repository then belongs to that key, and nobody can connect
   to one with two users. Copy that key's file into place, or make a new
   repository with another name.
3. `identity show` prints your public key, your handle, your bio and where
   your content repository is, and the command for the next step of setting
   up if one is left. When the repository belongs to a key that is not in the
   key file, it says which key that is and what to do. Until that is put right,
   every command that signs refuses. `identity set` writes `<public key>/profile.txt` again
   with a new `updated` time, keeping the connections, whichever of the
   handle and the bio you did not give, and any headers it does not know. It
   then publishes your profile. Until your profile has been published once, it
   says what becomes public and asks first; `--yes` skips the question, and
   `--json` needs it.

   **Your profile comes first, and publishes itself.** Nothing that changes
   what you wrote or whom you follow runs until your profile is published, so
   nobody can find a post and not who wrote it. After that, each command that
   signs your profile, which are `identity set`, `connection create`,
   `connection edit` and `connection remove`, publishes it at once, and leaves your posts to wait
   for `repository publish`. If publishing fails, as with no network, the
   change is saved, the command says why on standard error, and it still exits
   0, because it did what you asked. `repository publish --only profile` tries
   again, and so does your next change to your profile. It sends the profile,
   `.gitignore`, a list of what you had published, and whatever an earlier
   publish committed and could not push, without what you have removed or
   changed since.
4. `repository publish` checks that git ignores the key file and does not
   track it, and that no commit it would push holds your key, even one that a
   later commit removed it from. If one does, it publishes nothing and gives
   the command that puts it right. If your key was published before, it warns
   you that others can sign as you. It then verifies every file in `<public key>/` and refuses if any
   has a problem. It commits `<public key>/` and `.gitignore`, and nothing
   else in `me/`, then pushes to `origin`. Your posts and images go even when
   your git settings ignore files with such names. The commit is by your handle, with
   the address `<public key>@nntp2.invalid`, so your own git name and email
   are never published. It shows each file, what it is and whether it is new,
   changed or removed, in two lists, "Public" and "Private". Each has a
   warning of its own: that publishing is permanent, and what a private post
   does not protect. It asks once, before it does anything; `--yes` skips the question,
   and `--json` needs it. It never forces a push. It
   writes `index.json`, the list of what you publish, and commits it with the
   rest. A list that is missing or out of date is not a change by itself: the
   next publish of anything brings it up to date. It refuses an image that is
   not what its name says or that no post of yours uses, and warns when
   everything in your tree comes to more than 500 MB. `repository changes`
   shows the same list, and what would stop a publish, and publishes nothing. It
   also says how many of your files are in an older version of the format.

   **When a push fails**, the commit stays on this computer. It may have
   arrived all the same, so the next publish first reads your repository. What
   arrived is published, and stays. What did not is replaced by one commit of
   what you have now, so something you removed or changed in the meantime is
   never sent. If your repository cannot be read, nothing is published, and
   the command says why. One publish waits up to 10 seconds for another that
   is still being sent.

   **When you published from another computer**, a publish gets that first,
   and you run no git command. What only the other computer changed is
   written here, and what you have here goes after it. A file that both
   changed stays as it is here: the publish names it, and what the other
   computer published is in the history of your repository. Of the two
   [private memories](#private-memory), the one that was saved later is kept
   whole. `repository move` gets it in the same way before it moves. A host
   that is no git repository has no history to get it from, and such a
   publish is refused with what to do. Only a private memory that was published
   alone is taken from there too.

   `repository discard` puts everything back to what you last published. What
   is new is deleted, every edit is undone, and what you removed is back. It
   lists each change with what becomes of it, and asks; `--yes` skips the
   question, and `--json` needs it. **There is no undo, and no copy is kept.**
   After a push that failed it reads your repository first, as a publish does,
   and what arrived stays. If it cannot read it, it discards nothing.
   Otherwise it uses no network. It changes nothing in `me/` but `.gitignore`
   and the files in `<public key>/`, and leaves your key file and any
   other file that git ignores and nntp2 did not write. What a publish committed and could not push, git can keep
   in its own directory in `me/` for some weeks, also after you discard it. So
   this is no way to wipe something from your disk.
   **`repository set --publish at-once`** publishes everything you do from then
   on, as you do it. Whoever makes their first profile starts with it, and
   `identity set` says so then. Whoever was set up before nntp2 started people
   so, and never chose, stays with `on-demand`. One more computer has the choice
   of the first. It shows what waits now, which goes out
   too, says that the time of each thing you do can be seen by anyone, and asks
   once; `--yes` skips the question, and `--json` needs it. It refuses before
   your profile is published, and when something stops a publish. After that,
   each command that changes what you wrote publishes everything that is saved,
   and then fetches as `connection pull` does, with no question. It prints
   "Published.", and any warning of that publish. If publishing fails, the
   change is saved, the command says why on standard error, and it still exits
   0. The next thing you do tries again, and so does `repository publish`. A
   connection that cannot be reached is a warning, and never holds up what you
   wrote. `--publish on-demand` goes back to waiting for `repository publish`,
   and asks nothing. It then publishes your private memory, and nothing else, so
   that your other computers stop too. If that fails, the choice is saved here, the
   command says why on standard error and exits with 0, and it goes with your next
   publish. If a choice from another computer has a later time, that one holds, and the
   command says that yours was not kept. `repository publish --only memory` does the same. What an earlier publish committed and could not push
   stays on this computer, and waits. The choice is in your [private memory](#private-memory), which only you
   can open. The app uses the same one, and so do your other computers. When the
   memory cannot be used, nothing is changed, and the command exits with 1. Your
   profile publishes itself with either.
   **`repository set --private-image-bytes`** is the most bytes of an image in a
   private post: a whole number from 262144 to 5000000, and 500000 until you
   choose. It is kept in the same way, goes with your next publish, and holds
   for the images you add from then on.

   `repository upgrade` signs those again in the newest version, at the same
   paths and with the same ids, versions and times, so replies to them still
   find them. It changes all of them or, if one cannot be changed, none. It
   publishes nothing, not even your profile, which waits for `repository
   publish` with the rest, unless you publish at once. You never have to: people with the newest nntp2 read
   older files as they are. After you upgrade and publish, people who have not
   updated cannot read them until they do. Your profile moves forward by
   itself the next time it changes.

   `repository move` reads the new place with no sign-in, and refuses one
   that holds anything but your own commits, or for a static host, the index
   of one. It sends the last commit you published, with a push or an upload,
   reads the place again to see that others get it, and only then gives
   `origin` the new address, with the settings of a static host's target, and
   signs it into your profile as `location`. If any of that fails, `me/` is
   as it was, and a move that was cut short can be run again. The old place
   stays in `me/` as the git remote `nntp2-before-move`, with its settings,
   and every publish goes there after `origin`. A publish that does not reach
   it still succeeds, with a warning. `--finish` removes that remote and its
   settings. It asks first when the old place never got your new address, or
   when a connection of yours still reads you there. Another move has to wait
   until this one is finished. It refuses with the `branch` setting on, and
   other branches are not moved. `repository changes` has a problem when your
   profile names another address than `origin`, as on another computer of
   yours after a move, and says what to run.
5. `connection create` copies the repository at `<location>` into
   `connections/`, reads the one profile in it, and adds a `connection` line
   for that public key to your profile, with the handle it found and your
   alias if you gave one that is not that handle. The address of any page of
   a repository on GitHub is taken for the repository. A user name or a
   password in an HTTPS address, such as a token, is taken out: your profile is
   public, and reading never signs in. It refuses a repository with no profile or with
   more than one, your own repository, a public key you already have a
   connection to, a `--key` that does not match, and a name that another
   connection already uses: pass `--alias` then. It prints the public key
   for you to check against the one they gave you, and publishes your profile,
   where anyone can see the connection. Pass `--key` to check the key before
   that. An address that starts with `files+https://` needs it, as
   [Reading from a static host](#reading-from-a-static-host) says.
6. `post create` signs a new `text/markdown` item with the text after `-m`,
   or with standard input when there is no `-m`, and an optional title. It
   writes it to `<public key>/<contentid>/1.txt` and never over a file
   that is there. It refuses an empty post and a text over 65,536 characters,
   and needs a published profile first. It prints the key. It does not publish,
   unless you chose to publish at once, as under `repository publish`. That
   holds for each command below that says it does not publish.

   `--image` puts a JPEG, PNG, GIF or WebP image after the text, up to four
   times, each with an `--alt` that says what it shows. The text may then be
   empty. What the camera wrote in the image, such as the place and the
   time, is removed, and the pixels are not compressed again. An image over
   5 MB after that is refused, because everyone who reads you copies it.

   `--to` makes the post private, for one connection by the name or public key
   that `connection list` shows. Give it once for each person. `--private`
   alone is for only you. It prints what a private post does not protect before
   it signs, and afterwards names anyone who does not have you as a connection,
   because they see nothing until they add you. It refuses someone whose
   profile has no encryption key. Each image is encrypted. One over the limit of
   `repository set --private-image-bytes` is made smaller first, also one over
   5 MB. It becomes a still JPEG, and so loses transparency and any animation.
   `repository changes` and
   `repository publish` call everything private "a private item", with no title,
   and an encrypted image "a private file".
7. `reply create` works as `post create` does, with one `ref` header for
   `<ref>` and no title. `<ref>` is `<public key>/<contentid>`, or with
   `/<version>` for one version. The item it names has to be here: in your own
   repository, in the copy of a connection or of someone in a group or an event
   of yours, or found by a check or a lookup of ghosts in the same process. A version has to
   be here too, when you give one. What
   is not here may have been private, and nntp2 cannot tell, so `reply create`
   and `reaction create` refuse it and write nothing. Fetch, or follow its
   author and fetch. A reply or a reaction to a private post is private, for the
   same people, and cannot be made public. It names anyone it has to leave out
   because you do not have their encryption key. You get one from the profile of
   a connection of yours, and for a private event and what is under it, also
   from the copy of someone invited to it whom you do not follow. A reply or a
   reaction under a private event also says, sealed inside, which event that is.
8. `reaction create` signs a reaction, an item whose body is one emoji, as
   "Reactions" in the [format](docs/format.md) defines it. If you already
   have that emoji on that content, in any version, it writes nothing.
   `reaction remove` deletes every reaction of yours with that emoji on that
   content, from your own tree, and says whether one was published, as
   `item remove` does. Neither publishes.

   `acknowledgement create` acknowledges the version `<ref>` names, or the
   latest you have when it names none, as "Acknowledgements" in the
   [format](docs/format.md) defines it. It reads that file from your tree or a
   connection's copy and signs the SHA-256 of its exact bytes, so the file has
   to be on this machine. Given the key of someone's acknowledgement of your own
   item, it confirms it, with a copy. It refuses your own item, a confirmation,
   and a message, and writes nothing when you already acknowledged that
   version. It says first what an acknowledgement tells everyone.
   `acknowledgement remove` deletes yours of that content, of the version given
   or of every version, and says when one was confirmed: the confirmation keeps
   a copy. `feed show` prints who acknowledged each item under it, as in
   "Acknowledged by brianKantor, confirmed".

   `trustmark create` marks the version `<ref>` names as trustworthy, or the
   latest you have when it names none, as "Trust marks" in the
   [format](docs/format.md) defines it. The version has to be in a connection's
   copy on this machine, because the mark holds a hash of its text. It refuses
   anything but a post or a reply by someone else. It writes nothing when you
   already marked that text, and it removes your mark on another text of the same
   content. It says first what a mark tells others. `trustmark remove` deletes
   your marks on that content, whichever version they are for, and says how many.
   `feed show` prints who marked each item under it, and on a second line who
   marked a different version.
9. `item edit` signs the next version of your own content. `<content>` is a
   content id, or a reference with your public key. It keeps the earlier
   versions, the `type` and every `ref`, each image that the new text still
   shows, and the title unless you give `--title`; `--title ""` removes it.
   The text comes from `-m` or standard input. A reaction cannot be edited. It says that anyone who fetched an
   earlier version may keep it. When the reference names a version and there is
   a newer one, it refuses and saves nothing. An edit of a private post is for the same
   people. When you no longer have the encryption key of one, it names them and
   refuses, unless you give `--leave-out`. To change who can read a post,
   remove it and write another.
10. `item remove` deletes every version of your own content, or only the one
    version given, from your tree. It then says which of three is so: it was
    never published, so nobody has it; it was, and copies may remain; or it
    was in a publish that failed, which may have sent it. Images that nothing
    else of yours uses go too. Git keeps every image ever pushed, so this does
    not make your repository smaller.

    `item find` reads the newest version of one item that is not here from its
    author's repository, at the address that you or a connection has for them,
    and prints it. It checks the signature, reads no other file of theirs, and
    keeps no copy. It refuses when nobody says where they publish. When the item
    is not there it says so, and exits with 1. Of a private item it says only
    whose it is. An item that you have is read from your disk, with no network.

    A text may have links to items, as "Links to items" in the
    [format](docs/format.md#links-to-items) says. `post create`, `reply create`,
    `offer create`, `event create` and `item edit` refuse one in anything public to
    an item on this machine that is private. They say which link, write nothing, and
    exit with 2. In something private, and in a message, a link can be to any item.
    When you wrote that item, or it is a message, and someone who can read the new
    one cannot open it, they sign it and say so: "philLapsley cannot open what this
    links to." `feed show` and `group list` print a link as its words and the
    reference after them.
11. `connection remove` takes a connection's line out of your profile and
    deletes its copy. Name it by its public key or the name of its copy. It
    says that the line was public while it was there.
12. `connection pull` does what "Fetch" does: it copies each connection that
    has no copy and fetches the rest, then lists them with their warnings.
    Each copy is reset to what the connection publishes now, so a connection
    who rewrote their history is shown as they are now. It deletes anything
    in `connections/` that is not a copy of a connection. A connection it
    cannot reach is a warning, and `connection pull` still succeeds. It gives up
    on one after two minutes in which nothing came, or after 30 minutes in all.
    `connection list` gives the same list without fetching. Both say when each
    was last fetched, and when a fetch last brought something from them.

    It names each connection whose profile says that they publish somewhere
    else now, and does not read that address. For one it cannot reach, it also
    names other addresses that your connections read them at. When your profile
    says another address than the one a copy was made from, as after a change
    on another computer, it makes the copy again. The old one stays until the
    new one is there and has their profile.

    It reads with no sign-in, not even one that git on your computer has, and
    so do `connection create`, `connection find` and `connection troubleshoot`.
    An SSH address on GitHub is read over HTTPS, and the address in your profile
    stays as it is. An address on another host is read as it is written. A
    repository that asks for a sign-in fails at once.
13. `repository verify` checks every file in your tree and in each
    connection's copy, without fetching, and lists each one that fails and
    why. It exits 1 if any file fails or anything would stop a publish.

    `repository test` tests the place you publish to: whether anyone can read
    it without a sign-in, whether this computer may push to it, and whether it
    has something that you published from another computer. It works before
    anything is published, and says what to do about each that fails. It asks
    to push and sends nothing, so a rule of the host, such as one that protects
    a branch, could still refuse a publish. What you have not published yet is
    a note. It exits 1 if something is wrong, and changes nothing.
14. `feed show` prints each thread with its replies indented under what they
    answer. Each item has the author's name by the rules under "Trust", the
    time and the key on one line, then the text with a bar before each line.
    Nothing anyone writes can pass for the line that names its author:
    characters that control a terminal are taken out, and long lines are broken
    to fit the terminal, each part with its bar. Into a pipe they are broken at
    80 columns, so use `--json` for the exact text. Replies are indented to
    half the width and no further. A private item has a line that says who can
    read it. One that is not for you is left out. `👻` after a connection's name
    says that they answer people you do not follow, with how many of them they
    answered in the last fetch that brought something from them. A stand-in is a line that starts with `👻` and
    says whose the missing reply or post is. The last line names the connections who have moved, and
    `connection pull` ends with it too.

    `feed search` looks for words in the same content and in your messages, as
    "Search" says. It prints the kind of each result, who wrote it and when,
    then its title, or the part of its text that matched, and its key. The
    words are joined with spaces, so quote a phrase for the shell too:
    `nntp2 feed search '"proving overnight"' tin`. `--kind` is `post`, `reply`,
    `offer`, `event`, `photo` or `message`. `--by` and `--tag` keep what one person wrote or what has one
    tag, and `--public` leaves out what is private. It prints at most 50, or `--limit`, and says how many there are.

    `ghost list` gives those people for one connection, from what is on disk.
    `ghost preview` and `ghost check` read their repositories, as
    [Ghosts](#ghosts) says, and change nothing in `me/` or `connections/`.
    `ghost check` takes a public post of a connection's, says how many
    repositories it could read, and prints the thread with `👻` before the
    author of each reply it found. Only that run shows them. `ghost find` takes
    what is missing at a stand-in, and prints its thread with what it found,
    or why it found nothing.
15. `connection find` shows whom you could add. For an address, it reads the
    profile there. For a GitHub username, it lists the account's repositories
    whose names end in `-nntp2`, and reads the profile in up to 12 of them. It
    checks each profile's signature, says why one cannot be added, and keeps
    and changes nothing. GitHub sees which account you ask about, and answers
    only so many questions an hour from one network. When it stops, the command
    says so, and how long until it answers again when GitHub gives that. An
    address still works at once. A repository with another name is found only by
    its address.
16. `connection move` reads a connection at another address from now on: the one
    that their profile says they moved to, or the one you give. It copies what
    is there, and checks that it has one profile, for the public key you have,
    that is not older than the one in your copy. Then it changes the address in
    your `connection` line, and nothing else in it, replaces the copy, and
    publishes your profile. On any failure your line and the copy stay.

    Anyone can keep a copy of what someone signed. When their profile does not
    name the address you give, the command says so and asks. With `--yes` it
    does not ask. With `--json`, or no terminal, and no `--yes`, it changes
    nothing and exits with 1. An address that is in anyone's profile is read
    over HTTPS only, also when you type it.
17. `connection troubleshoot` tests, one at a time, what fetching from a
    connection or an address needs: git, whether GitHub can be reached for an
    address there, whether the address can be read without a sign-in, the
    profile there and the copy here. It says what to do about each that fails.
    One that does not stop a fetch is marked as a note, and so is someone who
    has moved. For a connection that cannot be read, it gives the ways to their
    new address. It exits 1 if something stops a fetch, and changes nothing.
18. `file get` gives one image from your tree or a connection's, after
    checking that it is what its name says. For an image of a private post,
    whose name ends in `.sealed`, `--item` says which post shows it, as
    `<contentid>/<version>`. It opens the image if you can open that post.
    `file remove` deletes one of
    yours that no post uses. It refuses while a post that cannot be read could
    be the one that uses it: remove that post first.
19. `app show` gives the version of nntp2, the branch when it is not `main`,
    which commit is checked out and which are new at its `origin`, as far as the last check knows. It uses no network.
    `app check` fetches `main` from `origin`, and changes no file.
    `app update` lists the new commits, asks, and moves `main` forward to the
    newest of those it listed, and to nothing newer. With `--yes` it does not
    ask, and with no terminal and no `--yes` it exits with 2. If
    `package-lock.json` changed, it first installs the packages in `.update/`,
    so a failed download changes nothing. The three work before you are set up,
    and never read or write `me/` or `connections/`.
20. `message create` signs a message to the people after `--with`, given once
    for each, by the name or the public key of a connection, or by the public
    key of anyone in a group of yours. Leave yourself out. When it is the first
    message to exactly those people, it says whom it starts a group with. It
    then refuses anyone who is not a connection of yours, or who does not have
    you as one, and says who has to add whom. In every group it refuses, and
    names the person, when it has no encryption key for someone or no address
    that the others could read. `item edit` and `item remove` work on a
    message. `item edit` refuses one with a part that needs a newer nntp2, which
    the edit would lose. `reply create` and `reaction create` refuse one.

    `group set` gives a group a title of at most 80 characters, with a message
    to everyone in it. It takes a group that has a message already, and
    refuses what `message create` refuses in one. `item edit` refuses such a
    message: set the title again, or take it back with `item remove`.

    `group list` prints each group with who is in it, its title, any warning and
    its messages, from what is on disk. `group pull` reads the people in your
    groups whom you do not follow, at most 100 in one go. Run
    `connection pull` first, because a new group comes to you through a
    connection. `group stop` hides a group and stops reading the people you
    know only through it, and `group resume` undoes that. Which groups you
    stopped is in your [private memory](#private-memory).
21. `motion create` signs a vote: the question after `--title`, an option after
    each `--option`, from 2 to 20, and the time after `--closes`, with its zone,
    such as `2027-01-03T23:59:59Z` in UTC. One with no zone is refused. The
    people after `--voter` may vote, and so do you, unless you pass
    `--not-voting`. Each has to be a connection of yours who has you as one.
    `--quorum` is how many must vote, half of the voters rounded up if you
    leave it out. `--pass` is the share in percent, from 50 to 99, that an
    option needs of the votes that are not abstentions, 50 if you leave it out.
    The vote is worth nothing without each one after `--required`. With
    `--private`, only the voters can read it, and their votes and results.
    `item edit` refuses a motion. `item remove` removes it, and says that
    the votes on it stay.

    `vote create` signs your choice, by the number of an option or
    `abstain`, with every other vote you have in it. It says first that a
    vote is for good. Once there is a vote of yours, it writes nothing for the
    same choice and refuses another, and so does it after `--closes`.
    `item edit` refuses a vote, and `item remove` refuses one that may have
    been published.

    `motion pull` reads the voters whom you do not follow, as `group pull`
    reads people in a group, and keeps their copies in the same place. Without
    a motion it reads those of each vote that names you, until the result is
    final or 30 days after it closed. `group pull` reads them too, within the
    same 100, and deletes a copy only when neither a group nor a vote needs it.
    From a copy it takes only votes and results on votes you can see. With a
    motion it reads that one's voters, and when you may not vote on it, it asks
    first, as their hosts can see who reads them.

    `result create` refuses until voting is over: at `--closes`, or when
    everyone has voted. It shows the result and asks, and signs exactly what it
    showed. With `--yes` it does not ask. Signing again replaces your earlier
    signature. More than half of the voters signing the same result makes it
    final. See "Votes" in the [format](docs/format.md).

    `motion list` and `feed show` count each vote you can see from what you
    have: the options with their counts and who voted for each, who has not
    voted, the outcome, who signed, and what is odd or broken. `feed show`
    starts with a line for each vote that waits for you, to vote or to sign,
    with the command to run. A vote or a result is in no thread: it counts on
    its motion. A motion that was removed shows with the question from its
    results.
22. `connection edit` sets the `trust` in a connection's line, which says how
    well you know them, from 1 to 5, or takes it out with `--trust none`. It
    keeps the place of the line and everything else in it, and signs nothing
    when the line says that already. `connection show` says since when each of
    you has followed the other, what their profile says about you, and how often
    each answered the other. It reads only what is on disk. See
    [How well you know someone](#how-well-you-know-someone).
23. `photo create` signs a photo, as "Photos" in the
    [format](docs/format.md#photos) defines one. It takes a picture that is
    ready: square, and at most 1080 pixels on a side. It does not cut or
    change it, but for taking out what a camera wrote in the file, as
    `post create` does. It refuses any other picture, and a caption of over 280
    characters or of more than one paragraph. `feed show --photos` prints the
    photos, the latest first: who, when and the key on one line, then what the
    picture shows and the caption, each with a bar, and how many hearts it has.
    With `--tag` it prints only those with the tag. A photo cannot be edited
    with `item edit`. Remove it with `item remove` and post it again.
24. `offer create` signs an offer, as "Offers" in the
    [format](docs/format.md#offers) defines one. Its kind is `give`, `lend`,
    `help` or `teach`, and it needs a title. `--until` is a time
    with its zone, such as `2027-01-03T23:59:59Z` in UTC, from which the offer
    has ended. `offer edit` signs its next version with
    another `--available` or `--until` and everything else as it was, and
    `item edit` changes its title and its text. `offer list` prints the offers,
    the latest first, each with its kind, whether it can be had, how many are
    interested and its key. With `--tag` it says when only a reply to the offer
    has the tag, and `--json` gives the replies and who is interested. `--ended` adds those that have ended.
    `answer create <ref> interested` works on an offer to help or to teach, by
    someone else, that is in your copies. A second one signs the next version
    of your answer.
25. `event create` signs an event, as "Events" in the
    [format](docs/format.md#events) defines one. It needs a title and
    `--when`, which has to be yet to come. `--ends` has to be later than that.
    Each is a time with its zone, such as `2027-01-09T10:00:00Z` in UTC or
    `2027-01-09T10:00:00+02:00`, and one with no zone is refused. `event
    cancel` signs the next version, which says that it is called off. Nothing
    takes that back, and one that is past cannot be cancelled. `item edit`
    changes the title, the text, and with `--ends` the end, which `none` takes
    off. With `--ends` and no `-m` the text stays as it is. The start cannot
    be changed, and neither can the end once the event is past. `event list` prints the events that are to come, the soonest
    first, each with its time, whether it is cancelled, how many answered each
    way and its key. `--past` adds those that are past, the latest first.
    `answer create <ref> yes`, `no` or `maybe` works on an event that is in
    your copies, also your own, until it is past or cancelled.

    `--with`, once for each person, makes the event private, for connections by
    the name or public key that `connection list` shows. Each has to follow you
    back and have an encryption key, or the command refuses and says who does
    not. It prints what a private event does not protect, and what everyone
    invited learns, before it signs, unless you pass `--json`. `--with` and
    `--offer` do not go together: an event of an offer is public. `event list`
    says who a private event is for and who has not answered. An answer to one
    is private, for the same people. Without the encryption key of one of them
    it leaves them out and says so: fetch, and answer again. `item edit` and
    `event cancel` are for the same people as the event and leave nobody out.
    They refuse when a key is missing, and say whose. `group pull` reads the
    people invited whom you do not follow, after those in your groups and within
    the same 100, until 30 days after the event is over. The soonest event comes
    first.
26. `event create --offer <content>` signs an event of an offer, and takes the
    title of the offer when you give none. The offer has to be your own, to
    teach, available and not ended. `event list` prints the title of the offer
    under each such event, or that the offer is not here, and `offer list` prints
    the next event of each offer, leaving out one that is cancelled. Everything
    that works on an event works on one of an offer, and a reply to it is in the
    thread of the event, not in that of the offer. So `ghost check` on the offer
    looks for no reply to its events: give it the event. `item remove` on an offer with
    events to come asks first, or needs `--yes`: the events stay, each on its
    own.

### The local app

The local app is a GUI for everything the command-line tool does. It is how
we try out each feature as it is built. It runs on your own machine, acts as
the user whose content repository is at `me.dir`, and does all its work
through the verbs in `src/verbs/`, the same code as the commands.

```
npm start                   serves http://localhost:11119
```

If another program uses that port, the app asks before it starts anywhere else:
press Enter for the next free port, or type a port. If that gives no port it can
use, or there is no terminal to ask at, it stops. To start it on a port you
name, run this, which the app also shows:

```
PORT=12345 npm start
```

`npm start` runs one Node process. It serves the JSON API under `/api/`,
with each verb at `/api/<thing>/<action>` and what is true of the process
itself at `/api/server`, and
the React front end, built by Vite, with live reload while you edit.

When it opens, the app works out who you are. Until you are set up it opens
on the profile page, which shows the first step that is not done yet. Only
the Settings page can be opened before then:

1. **No content repository.** `me/` is missing or is not a git repository.
   The app asks for a handle, and then "Where should your posts be kept?":
   1. "GitHub", which is chosen at first. "Make my repository" runs the same
      code as `nntp2 repository create <handle>-nntp2`.
   2. "A git repository you made yourself" takes a git URL, and the address to
      push to if it is another one. "Clone" then runs the same code as
      `nntp2 repository init`. It also shows the `git clone` command, with
      "Check again", for a user who would rather clone by hand.
   3. "A bucket or a web server" takes the address people read you at and a
      bucket or a folder, as under "Publishing to a static host", and "Set up"
      runs `nntp2 repository init` with them.
   4. "A web server, with SFTP" takes the address people read you at, the
      host, the port if it is not 22, the user and the folder, as under
      "Publishing to a web server with SFTP".
   5. "Firebase Hosting" takes the path of a key file. "Set up" runs
      `nntp2 repository init --firebase`.
   6. "Amazon S3", "Gcore" and "DigitalOcean Spaces" take a key or a token and
      a region, as under "Connecting an account you have". "Connect" runs the
      same code as `nntp2 repository connect`, and shows each step as it is
      done.
   7. "I have a code from someone" takes the code, as under
      "Publishing with a code from someone". "Use the code" runs the same code as
      `nntp2 repository join`.

   What you typed stays when you choose another answer. Only GitHub needs the
   handle here, to name the repository.

   When the account has a repository of that name and it holds an identity
   whose key file is not on this computer, the app changes nothing and shows
   the repository and the public key in place of the form. "Continue" clones it,
   and the next step says where to copy the key file. "Start a new identity"
   takes another handle, and makes a repository named after that. When there is
   a key file for another identity already, that choice is "Use the key on this
   computer".
2. **No key.** `me/` exists but `identity.key` does not. The app offers two
   ways forward. "Create a new identity" runs the same code as
   `nntp2 identity create`. "I already have a key" says to copy your backed-up key
   file to `me/identity.key` and press "Check again". The secret never
   passes through the browser. When the repository already holds an identity,
   the app shows its public key and only says where to copy its key file. It
   offers no new identity, because nobody can connect to a repository with two.
3. **The wrong key.** The key file is for another public key than the one the
   repository belongs to. The app shows both, and says to put the right key file
   in place, to keep the other one somewhere else, and to press "Check again".
   It never deletes a key file, which may be the only copy.
4. **No profile.** The app asks for a handle and an optional bio, with the
   handle from the first step filled in, or the one that the name of the
   repository has, and says what becomes public, and that everything you do
   after that is published at once. "Save and publish" signs the profile and
   publishes it.
5. **Not published.** The profile is saved, and did not reach the host. The
   app says why, and "Publish your profile" runs the same code as
   `nntp2 repository publish --only profile`. Nothing can be posted, and nobody
   added, before it is out.
6. **Ready.** The profile page shows your handle, bio and public key, with
   "Edit". "Copy connection string" copies the `connection` line for you,
   exactly as it will stand in the profile of someone who adds you. They
   paste it into "Add connection".
   Its address is always one they can read with no sign-in, whichever you push
   to. If `me/` has only an SSH address that says nothing about that one, the
   page shows the commands that add it.
   "Publishing and hosting", under the gear, has two tabs. "Where you publish" tests nothing until you ask. It has the
   name of the place, the address people read you at, how this computer publishes there, "Change
   the token" or "Change the key" when it signs in with one, or "Give a new code" when
   someone shares the place, "Test", which runs the same checks as `nntp2 repository test`, and "Move to another place", as
   [Moving to another place](#moving-to-another-place) says. While you move, it
   shows both addresses, who still reads the old one, and "Stop publishing to
   the old place". "Content hosting for guests" is for
   [letting others publish](#hosting-content-for-guests) in buckets that you have.
   From then on the app opens on the feed. If your content repository also
   has a profile for another public key, no one can connect to it, so the
   page warns you and shows the commands that remove it. When the format has
   changed since you signed some of your files, the page says what changed and
   in how many files, and "Upgrade" runs the same code as
   `nntp2 repository upgrade`.

The page has three parts:

1. **The top** is one row that stays in view while the page scrolls. It has the
   search box, "Tags" beside it, which opens the list of tags, and at the right
   your name with the start of your public key, and a gear. Your name opens "Copy connection string" and
   nothing else. The gear opens a menu: "Profile", "Publishing and hosting" and "Settings".
2. **The left column** has "Fetch" at its top, with when you last fetched, and
   under it your connections, with "Add" above them. "!" beside
   someone says that they moved, could not be reached or have not been fetched,
   and leads to their row on the page of connections. Its foot
   says what the app is doing now and how the last three things
   you did came out, such as "Fetched. Could not reach brian." When someone cannot open
   what you link to, that stays there as a warning until you next save something you write. A fetch takes the
   place of the one before it there. Under that is
   the date of the version of nntp2 that runs and "Check for
   updates", or, when there is a new version, "Update". "Fetch" looks for one
   too. Until you are set up, that is under the step you are on.

   Pulling the page down when it is at its top already can fetch too: drag it down
   with a finger, or scroll up past the top with a wheel or a trackpad. It asks
   first. "Yes, fetch" and "No" are for that pull alone, unless you tick "Don't
   show this again": from then on a pull fetches at once, or does nothing.
   "Settings" has the choice.
3. **The main column** has publishing at its top, then the tabs, and under them
   the page that is open. In a window with room for two columns, publishing and
   the tabs stay in view while the page scrolls. While your profile, "Publishing and
   hosting", the connections or "Settings" is open, a link that closes it, such as "Close settings", is in
   the place of the tabs, and goes back to the page that was open before any of the four.

   The first line of the column is about publishing. It has the branch you
   publish to, when it is not the default one, and how much is not published,
   such as "2 changes not published". Pressing that shows the list
   without publishing, and what stops a publish if something does. While
   something waits, "Publish" and "Fetch and publish" are beside it. "Publish" shows each file that
   is not published, what it is and whether it is new, changed or removed,
   with the warning and the address it goes to, and publishes when you confirm. "Fetch and publish" asks
   the same, then does both. The
   question closes when you answer, and you can go on while it runs. Something
   you write after that waits for the next publish. If something else changed
   what there is to publish since you were shown it, such as a command in a
   terminal, nothing is published and you are shown it again. "Don't show this
   again" makes both publish at once from then on. It is kept in your
   [private memory](#private-memory), for one branch, and "Ask before publishing" under
   "Settings" turns the question back on. Return in a message still asks when more
   than the message waits. "Discard all", in the list and in the
   question before a publish, asks and then runs the same code as
   `nntp2 repository discard`. Text that you typed and have not posted stays. Your
   profile does not wait for "Publish": it is published by itself when you
   change it, or add or remove a connection. If that fails, the line says so
   and why, with "Try again". A post, reply or reaction of yours that cannot
   be read, and an image or a private file that no post uses, have "Remove" beside them there. A
   program that is killed while it saves a post can leave either.

   "Publish what you write at once", a box at the end of the line, is the same
   choice as "At once" under "Settings". Both say what it does, the box when
   the pointer rests on it. Turning it on asks first, and turning it off does
   not. With it on, each thing you do is saved and shows, then is published,
   and then the app fetches. The foot of the left column says how that goes.
   "Publish" and "Fetch and publish" are there only after a publish that
   failed, and they do not ask. The line then says
   "Saved, and not published yet", and why. The next thing you do tries again.
   Several things done close
   together share a publish.

   With it on, the app also fetches by itself while a page of it is open: each
   minute while you use it, and each ten minutes once you have not touched it
   for ten. When you touch it again it fetches straight away, if a minute has
   passed since the last fetch. "Settings" has both lengths of time, and "Never
   fetch on a timer", which leaves only the fetch after a publish and the ones
   you ask for. Pressing "Fetch" starts the wait again, and a turn that comes
   while something is fetched or published waits for that. A page that is hidden
   slows down too, and goes on fetching. Such a fetch does all that "Fetch"
   does: it also reads the people in your groups and votes whom you do not
   follow. It looks for a new version of nntp2 only as often as the longer of
   the two. With "When I press Publish", nothing is fetched by itself. Nothing
   is ever published by a timer.

   The tabs are "Posts", "Votes", "Messages", "Photo feed", "Offers" and "Events".
   The page of connections opens from the heading "Connections" above the
   list of them, and is not among the tabs.
   The open one is bold, and joined to the page under it. In a
   narrow window the row of them scrolls sideways.

   A dot after the name of a tab says that a fetch brought something there that
   you have not looked at: a post, a reply, a reaction, a vote, a message, a
   changed event or anything else by a connection. On "Connections" it is a
   changed profile, or someone who moved. Opening the tab takes the dot away. What
   comes to the tab that is open while you are not there counts as looked at once
   you do something in the page again. A later fetch that brings something there puts it back. Pressing "Fetch"
   again when there is nothing new changes no dot.

   The dot goes by the time that each thing says it was made: it is new when
   that is after the fetch before the last one that brought something from that
   person. So there is no dot for what someone wrote before that fetch and
   published after it, for anything from someone you have just added, or for
   people in a group whom you do not follow. A dot also goes, before you open
   the tab, when the next fetch brings something else from the same person: see
   [the issue](docs/issues/open/unopened-dot-goes.md). A clock that is wrong can
   leave a dot out or show one too many.

   The title of the browser's tab counts the pages that have a dot, as
   "(2) nntp2", so that you see it from another tab. It goes back to "nntp2" as
   the dots go. The page that is open has no dot, so what comes to it is not
   counted, also while the app is in the background.

   With "Alerts" chosen under "Settings", your computer also shows an alert when
   a fetch ends while the app is in the background, in a hidden tab or in a window that is
   not in front, and it brought a message, a reply to something you wrote or an
   invitation to a private event. It says "Message from Brian", or
   "2 new messages and 1 reply" when there are several, and never what anyone
   wrote or the title of a group or an event, because others may see your screen.
   Pressing it opens "Messages", the reply in its thread, or "Events". Nothing
   alerts you while no page of the app is open.

   There is one alert at a time. It counts all that came since the app was last in
   front, and shows again when something more comes. It goes by the time that a
   thing says it was made, as the dots do, so what someone wrote long ago gets
   none when it first arrives, and neither does anything from someone you have
   just added. You can miss someone in a group whom you do not follow: what they
   write is new only when it was made after the fetch before this one, so what they
   wrote before that fetch and published after it gets no alert, and no dot. Each open page of the app goes
   by itself: one in the background can alert you while you look at another, or
   about something that you read there.

   An alert comes with a sound of two short notes, which the page plays. A
   browser allows that only once you have pressed something in the page since
   it was loaded. Until then the alert has the sound that your browser and your
   computer give it, which in Chrome on a Mac is none. The page's own sound goes
   by the volume of your computer, and "Do Not Disturb" may not stop it. With "Play a
   sound" off under "Settings", neither the page nor the browser makes one.

   "Posts" has the box for a new
   post and the feed. "Votes" has "Start a
   vote" and every vote, with what was written under it. "Messages" has the
   groups. What you were writing in one is still there after a look at
   another. A vote that waits for you is named on "Posts" too, and leads to
   "Votes".

   "Start a vote" opens a form: the question, the options, who may vote and
   when it closes, and whether everyone or only the voters can read it. "More"
   has how many must vote, the share an option needs, and who is required.
   Only connections who added you can be chosen, and the form says why another
   cannot. You vote too, unless you untick "You". Under "Votes" each vote has
   the question, its options with their counts and who voted for each, who
   has not voted, and the outcome in words, such as "Option 2, "Coffee" leads.
   3 of 5 voted." While you have not voted it has the options as radio buttons
   with "Abstain" and "Vote", and beside it says that a vote is for good. Once
   voting is over, "Sign this result" fetches everyone's votes, shows the result
   and signs it when you agree. "Fetch the votes" reads the voters you do not
   follow, and asks first when you are not one of them. A line above the votes,
   and above the feed, says when a vote waits for you, to vote or to sign, and leads to it. "Not
   now" hides it for a day, or until another vote waits, whichever comes first. A broken vote says why. Votes and
   results are in no thread: they show as "your vote" and "your signature under
   a result" in the list of what is not published.

**Settings** holds how the app behaves. A choice there takes effect at once. All
but "Alerts" are in your
[private memory](#private-memory), so they come back when you set nntp2 up again.
The browser has a copy of the look, so that the page starts in the right colours,
and keeps what you choose before you are set up:

1. **Look.** "Match the system", which is the choice at first, "Light" or
   "Dark". "More themes" has twelve light and twelve dark themes, one of each
   to use. They are well-known terminal colour schemes and come with the app. In the
   two that are used at first, "GitHub Light Default" and "Catppuccin
   Mocha", text has the contrast that
   [WCAG 2.2](https://www.w3.org/TR/WCAG22/) asks for at level AA. In another
   one it can be weaker.
   `app/web/themes/NOTICE.md` says whose they are.
   "Press / to search", which is on at first, is whether the slash key puts the
   cursor in the search box when you are not typing in a field.
2. **Publishing.** "When to publish" is "At once", which is the choice at first
   for whoever is new, or "When I press Publish", which it stays for whoever was
   set up before that and never chose. It holds on all your computers, as
   "Private memory" says. Turning on
   "At once" asks one time, with what waits now and what it means, and runs the
   same code as `nntp2 repository set`. Under "When I press Publish" is whether
   "Publish" asks, with one choice for what is public and one for what is
   private. Under "At once" is how often the app fetches by itself: "While you
   use the app, fetch every" 1, 2 or 5 minutes, and "When you have not touched
   it for that long, fetch every" 10 minutes, 30 minutes or 1 hour. They start
   at 1 and 10 minutes. "Never fetch on a timer", above them, starts unchecked.
   With it on they hide, and the app fetches only when you press "Fetch" and
   after it publishes something of yours. All of it shows once you are set up.
3. **Private posts.** "Largest image in a private post", in five sizes from
   263 KB to 5 MB. It is 500 KB until you choose, and holds on all your computers. A
   larger image is made smaller before it is encrypted. It runs the same code as
   `nntp2 repository set`, which takes any size in between.
4. **Questions.** Whether the app asks before it reads people you do not
   follow, before it fetches an item that a link names, before it acknowledges
   something public, and before your first message in a group. Each of those
   questions has "Don't show this again", and the box here turns it back on.
   "When you pull the page down at its top" is "Ask each time", which is the
   choice at first, "Fetch" or "Do nothing". They show once you are set up.
5. **Alerts.** Whether you get an alert when a message, a reply or an invitation
   arrives while the app is in the background. It is off until you choose it,
   which is when your browser asks whether to allow it. "Play a sound", which
   is on at first, is whether it comes with one. Both are kept in this
   browser. When the browser blocks alerts for the page, they cannot be chosen, and
   a line says so. A browser that has no alerts, as on some phones, does not show them.
   They show once you are set up.
6. **Profile.** A link to your profile page, where "Edit" changes your handle
   and bio. Everyone can read those, so they are not kept here.

Pressing a connection shows only the threads they are part of: those where
they posted, replied, reacted or marked something as trustworthy. "Only mine", beside the heading of the feed
and of the votes, does the same for your own. Pressing more than one shows the
threads that any of them is part of. Pressing one again takes it out. The
choice is not saved. Posting something clears it, so that your post shows.

The feed:

1. A box above the feed takes an optional title and the text. "Post" runs
   the same code as `nntp2 post create`, and the line over the tabs then shows a
   change not published, unless you publish at once. "Add image" adds up to four images, each with a box for a
   description. An image stays in the page until you post, so one you drop
   is never in `me/`. For an image over 5 MB, the app offers to make it
   smaller. "Private" lists your connections with a box for each, and says what
   a private post does not protect. Beside the images of a private post it says over
   which size they are made smaller. With nobody ticked, only you can read it.
   "Link to an item" opens a finder under it, and so does typing `[[` in the box.
   It lists the latest eight public items that match what you type
   there, from what the page has already, and asks the server for nothing. In the
   box of something private it lists private items and messages too, each marked
   "Private". The
   arrow keys and Enter choose one, or a press. That puts a
   [link to it](#links-to-items) where the cursor was, in place of the `[[`, with
   its title or first words selected so that you can type over them. The link to a private
   item has only what it is and who wrote it, such as "A private post by Phil", because
   someone who cannot open the item still reads the words of the link. On an empty line the link
   gets a paragraph of its own, and so shows as a card. Escape closes the finder
   and leaves the `[[`. Every box for a text that can have a link has the finder:
   also those for a reply, an offer, an event, a message and an edit. When someone cannot
   open what you link to, the foot of the left column says so once it is saved.
2. The feed shows the posts in your tree and in each connection's copy as
   threads, the one with the latest activity first. Activity is a post, a
   reply, a reaction or an edit anywhere in the thread, at the time its
   author claims. Each content
   shows its latest version, with "edited" when that is not the first.
   Replies sit under what they reply to, oldest first, indented up to four
   levels. Below 50 levels, a reply comes after what it answers and not inside
   it. A reply to a version other than the one shown says so. A private item
   says who its author says can read it. One that is not for you does not show.
3. When a reply or a reaction refers to content that is not here, a
   placeholder stands where it would be, says whose it is, and keeps the
   responses under it. What answers only a ghost is on the page that the ghost
   beside a connection's name opens, and not in the feed. See
   [Ghosts](#ghosts).
4. Under every item and placeholder are its reactions, each an emoji and a
   count, with yours marked. Pressing one adds or takes back yours. A
   placeholder has no "React" and no "Reply", and there you can only take back
   a reaction of yours. The same holds for what a ghost wrote on the page of
   ghosts. "React"
   beside them opens a box with 👍 ❤️ 😂 🎉 😮 😢 to add, and "More emoji" there
   shows every emoji, which can be searched. That picker is
   [emoji-picker-element](https://github.com/nolanlawson/emoji-picker-element),
   and its list is a file among the packages that this computer serves, so
   nothing is asked of another server. "Reply" opens a box in place. These run the
   same code as `nntp2 reply create` and `nntp2 reaction create`, and the line over the tabs
   then shows there is something to publish. Taking a reaction back says
   whether others may have it.
   At the end of the same line is who acknowledged the item, as in "Acknowledged by brianKantor
   and philLapsley", with ", confirmed" after each that its author confirmed.
   Someone else's item has "Acknowledge". It says first what that tells
   everyone who follows you, until you tick "Don't show this again". It then says "You acknowledged this", and
   "You acknowledged this, and philLapsley confirmed" once they have, with
   "Take back". Your own item has "Confirm" and the name for each that you have
   not confirmed, and "Confirm all" when there are more. These run the same
   code as `nntp2 acknowledgement create` and `remove`.
   Above the reactions is who marked the item as trustworthy, as in "You and
   brianKantor marked this as trustworthy", and on a second line who marked a
   different version. With no marks there is no line. Beside "Reply", someone
   else's item has "Mark as trustworthy", which says each time what that means
   and who can see it. It then is "Take back your mark", or "Mark this version as
   trustworthy" once the text is another. These run the same code as `nntp2
   trustmark create` and `remove`.
5. Your own posts and replies have "Edit", which opens the text, and for a
   post the title, in place, and "Remove", which asks in a dialog and removes
   every version. The dialog says whether it was ever published. They run the
   same code as `nntp2 item edit` and `nntp2 item remove`. A removed post's
   replies stay, under a placeholder.
6. Each item shows the author's name by the rules under "Trust", or the
   start of their public key when you have no name for them. Markdown is
   rendered, with its line breaks kept. A text that would take too long to
   render, or is over 50,000 characters, is shown as it was typed. HTML in it
   is shown as text. An image
   in the post is shown from the copy on your machine, after checking that it
   is what the author signed. One in a private post is opened by the app's server,
   which keeps its key and writes the opened image nowhere. An image on another site is a link and is not
   loaded, because loading it would tell that site who is reading. Only web and mail addresses become links.
   A tag that the author wrote, such as `#bread`, is a link to the page of that
   tag. A tag of the item that nothing in its text links to is in a line under
   it, such as "Tags: #bread".
   A [link to an item](#links-to-items) in a sentence opens that item. With
   nothing to open, its words are followed by "(not here)" or "(private)". One
   alone in its paragraph shows as a card: what the item is, who wrote it and
   when, its title and its first words as text, with no images. Pressing the card
   opens the item. An item shows at most five cards, and the links after them are
   links in the words. The card of a private item says "Private" when you can open
   it, and otherwise only whose it is. In something public it never says more. The
   card of a message opens its chat at the message.
   The card of an item that is not here says whose it is, and has "Try to fetch"
   when you or a connection says where they publish. The first press opens a
   dialog that says what fetching tells their host, until you tick "Don't show
   this again". "Questions" under "Settings" turns it back on. It runs the same
   code as `nntp2 item find`. What it found shows in the card, in the colour of a
   ghost when you do not read its author, until the app stops. It is in no thread,
   so that card opens nothing.
7. The server reads the trees from disk for every request, with no cache.
   The feed reads them again after any change, after "Fetch", and when
   you come back to the window.

The page of a tag, which you open from a tag in an item, has every thread in
which the post or any reply has that tag, as the feed shows them. It has them
all, whichever connections you chose. With none it says "Nothing you read has
this tag." The box for a post says that `#tags` work, and there is no other
place to write one. `nntp2 feed show --tag <tag>` prints the same threads, and says so when only a
photo, an offer, an event or a message has the tag.

Under the threads is one line for each photo, offer, event and message that has the tag,
also when only a reply to the offer or the event has it: what it is, who wrote
it and when, and a link to it. That of a message opens its chat at it.

"Tags" at the top, and "All tags" on the page of a tag, open the list of the
tags in what you read, also those that someone you do not follow wrote in a
group with you. A row has the tag, which leads to its
page, then how many threads, photos, offers, events and messages that page shows, and how
many people wrote something there with the tag, such as "2 threads, 1 photo, 3
people". A kind that has none is left out. You are one of the people when you
wrote one. The tag that the most people use is first, then the one with the most
threads, photos, offers, events and messages together, then by the characters of the tag.
It counts all that you read, whichever connections you chose, and a private item
or a message like any other. If you show the list to someone, they see the tags of what was
sent only to you. With no tag it says "Nothing you read has a tag." `nntp2 tag
list` prints the same list.

The page of a search:

1. It opens when you pause in typing in the box at the top, and shows what
   matches as you type, the latest first. Enter does not wait, and takes the
   keyboard to the results. "Search" under [The idea](#search) says what
   matches. The page runs the same code as `nntp2 feed search`, on the posts,
   photos, offers, events and messages that it has already, and asks this computer's server for nothing more.
2. Over the results are how many there are, and "All" and a button for each kind
   that has a match, with its count. Choosing connections at the side leaves
   only what they wrote. It shows the latest 50, and says so when there are more.
3. A result has its kind, "Private" if it is, its author, when it was written and
   its tags, then its title and the part of its text around what matched, which is
   marked. A tag adds itself to the search.
4. Pressing a result opens the item where it lives, scrolled to and with a line
   at its left: a post or a reply in its thread, a vote under "Votes", a
   photo under "Photo feed", an offer or a reply to one under "Offers", also when
   it has ended, an event or a reply to one under "Events", also when it is
   past, and a message in its group. A link to an item in a post does the same. When nothing
   here has the item, the page says "This is not here".
5. Clearing the box goes back to where you were before the search. The words are
   in the address, so the back button and a reload keep them.

The page of photos, which the tab "Photo feed" opens:

1. At its top is the box for a new photo. "Choose a photo" takes a JPEG, PNG,
   GIF or WebP file. The picture then shows under a square, with what falls
   outside the square dimmed. Drag the picture, or press the arrow keys with
   the frame chosen, to move it, and zoom in up to three times with "Zoom".
2. Under the frame is a row of looks, each shown on your picture: None,
   Faded, Sepia, Mono, Warm, Cool and Crossed. Choosing one shows it in the
   frame at once, and saves nothing.
3. The caption has at most 280 characters, in one paragraph, and its `#tags`
   work. "Provide alt text", under it, opens a box for words for someone who
   cannot see the photo. Without them the caption is read out in their place,
   by the app that shows the photo: the file holds no alt text then.
   "Cancel" leaves the photo and its words, and nothing is saved.
4. "Post" cuts the square, puts the look on it, and saves it as a JPEG of at
   most 1080 pixels on a side, never larger than the square was. Only that
   file is sent to the server. The file you chose never leaves the page, and
   is not in `me/`.
5. Under the box are the photos of you and your connections, the latest first,
   each with its author, the time, the picture, a heart and its caption. A
   heart does not move a photo up. The heart is pressed when you gave one, and
   says who else did. Your own photo has "Remove". There is no "Edit": remove
   it and post it again.
6. A tag in a caption opens the same page with only the photos that have it,
   under "Photos tagged #bread", with "Show all" beside it. Choosing a
   connection at the side shows only their photos, and with a tag too a photo
   has to pass both.
7. The page has colours of its own, the same in every theme: beige and brown,
   with a small ribbon of three colours beside its heading. Its tab has the
   same beige, whichever page is open, with a band of flat brown over its left
   fifth and the ribbon, smaller, at its top right.
8. No photo is among the posts, and no reply or other reaction to one shows
   anywhere.

The page of offers, which the tab "Offers" opens:

1. At its top is the box for a new offer: "Give away", "Lend", "Help" or
   "Teach", a title, more words and up to four images if you like, and a last
   day. The offer ends when that day is over where you are.
2. Under the box are the offers of you and your connections, the latest first,
   with "All" and each kind over them. Choosing a connection at the side
   shows only their offers. A tag in an offer or in a reply to one leads to the
   offers that have it, under "Offers tagged #bread", with "Show all" beside
   it.
3. Each has its kind and whether it can be had, its author and the time, its
   title, its words and its images. One that cannot be had now is greyed, with
   "Not available". One that has ended shows only after "Show ended", under
   the list, or when a link or a search opens it.
4. Under each are its replies, with "Reply". An offer has no reactions.
5. "Message Phil" on Phil's offer opens your chat with Phil, or a new message
   to Phil, with a [link to the offer](#links-to-items) in the box, which shows as its
   card once it is sent. You can change that, and nothing is written until you send it. When Phil does not read you
   it cannot be pressed, and the words beside it say so. A message that you
   were writing there to someone else stays as it is.
6. "Interested", on an offer to help or to teach, says to everyone who reads
   you that you are, and pressing it again takes that back. Beside it is who
   is interested, among the people you read.
7. Your own offer has the checkbox "Available", which signs its next version,
   and "Edit" and "Remove". "Remove" says how many events to come stay behind.
8. An offer to teach has "Dates" under its text: each of its events that is not past,
   the soonest first, with its time, "Yes", "Maybe" and "No", who answered, and
   "Details", which opens it among the events. With none it says "No dates
   yet". With more than three, the rest are behind "2 more dates".
9. On your own offer to teach, while it is available, "Add a date" opens
   "Starts", "Ends (optional)" and a few words. Each event to come has "Cancel",
   which asks first, as "Cancel event" does.

The page of events, which the tab "Events" opens:

1. At its top is the box for a new event: a title, when it starts, when it ends
   if you like, more words, and up to four images. Under "Starts" it says which
   time zone the times are in. What is wrong is said beside its field. It is
   "Public" until you choose "Private", which lists the same people as "New
   message" does, with why someone cannot be invited. It says what a private event does not protect and what
   everyone invited learns.
2. Under the box are the events of you and your connections, the soonest first.
   Choosing a connection at the side shows only their events. A tag in an event
   or in a reply to one leads to the events that have it, under "Events tagged
   #bread", with "Show all" beside it. One that is past shows only after "Show
   past", under the list, or when a link or a search opens it.
3. Each has its day and time, its title, its author, its words and its images.
   Under each are its replies, with "Reply". An event has no reactions. An event
   of an offer has "Part of “Shaping a loaf”" over it, which leads to the offer,
   or "Part of an offer that is not here".
4. "Yes", "Maybe" and "No" say to everyone who reads you whether you come. The
   one you chose is pressed. Another takes its place, and pressing it again
   takes it back. Beside them is who answered what, among the people you read.
   When the author does not read you, it says that they will not see your
   answer. A private event says who it is for, who has not answered, and that
   everyone invited sees your answer. Someone invited who could not be read is a
   warning on it.
5. "Message Phil" on Phil's event opens your chat with Phil, as on an offer. The words of
   the link to a private event are only "A private event by Phil", because you can choose to
   send the message to someone who was not invited.
6. Your own event has "Edit", which changes its title, its words and, until it
   is past, its end, and "Remove". It has "Cancel event" too, which asks first. The event then
   stays in the list, with "Cancelled" and its title struck through, until its
   date has passed, and nobody can answer it any more. Removing it instead
   would tell nobody.

The page of messages:

1. Your groups are at the left, the one with the latest message first, and
   "New message" above them. Each is named by its title, with the people in it
   but you on one line under that, or by the people when it has no title. Those
   you stopped reading are under "Not reading".
2. "New message" has a box for each connection, and says why someone cannot be
   chosen. When you choose exactly the people of a group you have, it says so,
   with a link to the group, and the message goes there. "Send" runs the same
   code as `nntp2 message create`, and opens the group.
3. A group has its messages with the oldest at the top, and a box for the next
   one under them. A tag in one, such as `#bread`, is a link to the page of that tag, and a
   link to an item that stands alone shows as its card. Yours are at the right, and those of the others at the left.
   Before your first message in a group that someone else
   started, the app asks, and says what a message does not protect and what
   everyone in the group learns. Yours have "Edit" and "Remove", and "Not published yet"
   until you publish. What you type in a group stays there while you look at
   another page. 🙂, before "Send", opens the picker with every emoji that "More emoji"
   under a post has, and puts the one you choose where the cursor is, or in the place of
   what is selected. "Link to an item" opens the finder, as under a post. A message of one, two or three emoji and nothing else shows them
   at three times the size. "Return sends", beside "Send", is off at first and kept in this
   browser. With it on, Return sends the message and then does what "Publish"
   does, with the same question before it, and Shift and Return starts a new
   line. When more than the message waits, it asks every time and shows all of
   it, also when you said not to ask. "Send" publishes nothing by itself.
4. Beside someone you do not follow is "Add connection", with their address and
   public key filled in.
5. "Stop reading" asks first, and says that the others are not told. "Read it
   again" undoes it. "New event" beside it opens the box for a private event,
   with everyone in the group ticked who can be invited, and names the others.
   An event that you were writing there stays as it was.
6. The heading of a group is its title, or its people, and is a button. It opens
   a box in its place. Return sends what is in it as the new title, and Escape
   or leaving the box sends nothing. A change of the title is a line among the
   messages, such as "brianKantor changed the group's title to: Bike trip".
   Yours has "Remove" and no "Edit".
7. "Fetch" reads your connections, and then the others in your groups and in
   your private events. The box
   at the foot of the left column says how many messages came, if you had opened
   the page of messages or searched before. A person who cannot be read is a warning on the
   group, and the messages of the others still show.

Pulling from your connections:

1. "Add", below your connections, opens the page of connections at its form.
   "Add connection" beside a ghost or someone in a group opens the same form,
   with their address in the box. At its top, "GitHub handle" and "URL" say
   what the box under them takes. "Find" runs the same code as
   `nntp2 connection find`, and shows the profile of each one found: their
   handle, their address, what their profile says about them, and their
   public key in full, to check against the one they gave you. "Add and
   publish" beside a profile runs the same code as `nntp2 connection create`,
   and publishes your profile. There is none beside one that cannot be added,
   which says why, or whose key is not the one you were given. Under the
   profiles the form says that a connection is public.
   "More options" opens the rest: boxes for the location, the display name
   and their public key, "How well you know them", and the `connection` line,
   where you can paste one they sent you. Finding someone fills them in.
   Changing the line changes the boxes, and changing a box changes the line.
   The display name is the alias: it starts as their handle, or until that is
   read as the handle that the repository is named after, and is recorded as
   an alias only if it is not their handle. It is optional. Under the boxes is
   their public key again. If you have only their address, "Show their public
   key" reads it first, and "Add and publish" there adds them. "How well you
   know them" is optional and starts at "Not said". A `trust` in a line that
   you paste is taken out.
2. For each connection in your profile, "Fetch" copies their
   repository into `connections/` if there is no copy, and fetches it and
   resets it to theirs if there is, as `nntp2 connection pull` does.
3. "⋯" beside a connection shows their verified profile, their public key
   and when the copy was last fetched, and what `nntp2 connection show` says:
   since when each of you has followed the other, how well they say they know
   you, and how often each answered. "How well you know them" there starts at
   what is saved, and "Save and publish" runs the same code as
   `nntp2 connection edit`. It is on the page of connections too. Under their name is a warning if the profile is missing,
   fails verification, or is signed by a different public key than your
   connection names, or if any file in their tree fails verification.
4. "Remove", under "⋯" and on the page of connections, asks first. "Remove and
   publish" then runs the same code as `nntp2 connection remove`, and publishes
   your profile. It says the line was public while it was there.
5. Anything else in `connections/` is listed by name under "Not in your
   profile". The app reads nothing from it, and "Fetch" deletes it.
6. A connection whose repository cannot be reached keeps showing the last
   copy, with the time it was fetched. See "The reader". "Troubleshoot"
   beside it opens the page of connections and tests it. It is also there when
   the form cannot read an address, and then shows the checks
   in the form.
7. **The page of connections**, which the tab "Connections" opens, is a table
   of the people you read: their name, how well you know them, their address, when they were last
   fetched, and a result, which is empty until you test them. "Test" runs the
   same code as `nntp2 connection troubleshoot` and shows its checks under the
   row. "Test all" tests them one at a time. What is wrong shows under its row
   by itself, and "Checks" shows or closes the rest. Nothing is tested until you
   ask, and the results are gone when you load the page again.
8. **Someone who moved** has their new address under their row, with "Read them
   there", which runs the same code as `nntp2 connection move` and publishes
   your profile. Over the feed is a line that says so. "Not now" hides it for
   a day, or until someone else has moved, whichever comes first. When someone cannot be reached and a connection of yours reads
   them at another address, that address is under their row with "Try there". An
   address that they sent you goes in "Their address changed", under "⋯". If what
   is there does not name that address itself, the app asks first. It calls none
   of these addresses until you press.

Rules for the app:

1. The server listens on `127.0.0.1` only, and refuses requests whose `Host`
   or `Origin` is not that address or `localhost`. A web page you visit in
   another tab must not be able to drive it.
2. The secret is never sent to the browser and never accepted from it. The
   server opens private posts, and keeps what it opened in memory only.
3. The server acts as one user, chosen the same way as for the command-line
   tool. To run the app as a simulated user, set `NNTP2_ME_DIR`,
   `NNTP2_CONNECTIONS_DIR`, `NNTP2_GHOSTS_DIR`, `NNTP2_MEMBERS_DIR`, `NNTP2_HOSTING_DIR` and
   `NNTP2_KEY_FILE`, as "Simulating several users" says, and set `PORT` so several users can run side by side.
4. The front end imports the format code (`src/keys.ts`, `src/profile.ts`
   and the rest) only for display and checks. Anything that touches files or
   git goes through the server.

"Update now" installs what the new version needs while the app still runs.
The app then answers the page, finishes what it is doing, puts the new code in
place and starts again in the same terminal and on the same port. The page
waits for it and loads itself again.

If the code changed in some other way, such as a `git pull` or a commit in a
terminal, the same place offers "Restart", before any update. "Restart now"
starts the app again in the same way, with the code that is on disk. It gets no
code and changes nothing in git, so it also works on a branch and with changes
that are not committed. It installs packages first if the code needs others
than when the app started. When the code needs other tools, and on Windows, "How to restart" shows the
commands instead.

What to build next is in [docs/plans/](docs/plans/): stubs in `docs/plans/todo/`,
implementable plans in `docs/plans/ready/`, finished work in `docs/plans/done/`. Reviews
of what is built are in `docs/plans/reviews/`.

## Development

`install/install.sh` sets up everything, as "Getting started" says. Run it
again when `mise.toml`, `install/Brewfile` or `package-lock.json` changes.
The version of Node is pinned in `mise.toml` and managed by
[mise](https://mise.jdx.dev/).

On Windows, `install\install.cmd` does that, and `npm run check` works as it
does elsewhere. Type `npm.cmd` for `npm`, after `mise exec --` unless mise is
active in your shell. The scripts for simulated users, experiments, worktrees
and the walkthrough need bash, so run those in WSL.

```
npm run check        # formatting, lint, type check, then tests
npm run format       # format every file
npm run lint         # lint alone; add -- --fix to fix what it can
```

Node runs the TypeScript directly, so there is no build step. `tsc` only
checks types. `npm test` runs the tests in `test/` with Node's built-in test
runner, then the tests beside the front end's code in `app/web/` with
[Vitest](https://vitest.dev/), which can run React components. To run the
front end's alone, and again after each change, use `npx vitest`.
Both print a dot for each test and each failure in full, so that the output
stays short. Node's does it with `test/reporter.ts`, which also shows what a
file that failed printed, such as why it could not be loaded.

Prettier formats everything but Markdown, which is wrapped by hand. ESLint's
rules are in `eslint.config.js`. `package.json` has two versions of
TypeScript: `tsc` comes from `@typescript/native`, version 7, and the package
named `typescript` is version 6, because `typescript-eslint` needs the
JavaScript API that version 7 does not have.

Read the [skill](.claude/skills/README.md) for a subject before changing code
in it.

### The site

The pages at <https://facetcounter.github.io/nntp2/> are in `site/`. A
workflow builds and publishes them on every push to `main`.

```
npm run site                serve the site at http://127.0.0.1:4300, with live reload
npm run site -- --build     write site/dist/
```

The picture and the key pair on the overview, and the guide on the verbs
page, run the format code in `src/` in the visitor's browser. The roadmap is read from
`docs/plans/` when the site is built. The [site](.claude/skills/site/SKILL.md)
skill has the rules.

### Contributing

Anyone may [open an issue](https://github.com/facetcounter/nntp2/issues) or
[a pull request](https://github.com/facetcounter/nntp2/pulls), with no need to
ask first. [docs/plans/](docs/plans/) has the work that is wanted, and
[docs/issues/open/](docs/issues/open/) what is known to be wrong.

### Branches and worktrees

Every change reaches `main` through a pull request from a branch of its own.
To work on several branches at once, give each one a worktree:

```
cd nntp2
git fetch origin main
git worktree add -b connect ../nntp2-worktrees/connect origin/main
cd ../nntp2-worktrees/connect
npm ci
```

A worktree has no `me/` or `connections/` of its own. Write a
`config/local.json` in it that points at a user's, with full paths, so the key
file stays where it is and is never copied or linked:

```json
{
  "me": { "dir": "/path/to/nntp2/me" },
  "connections": { "dir": "/path/to/nntp2/connections" }
}
```

The [branches](.claude/skills/branches/SKILL.md) skill has the rules.

### Simulating several users

To try nntp2 with more than one user on one machine, give each simulated
user a workspace of their own beside this repository, and point the tool at
it with environment variables. Relative paths start at the root of this
repository, so `../nntp2-sim` works from any directory:

```
nntp2-sim/                  beside your checkout of nntp2
  brianKantor/
    me/                     a clone of brianKantor-nntp2, with its own identity.key
    connections/            copies of brianKantor's connections
  philLapsley/
    me/
    connections/
```

```
cd nntp2
NNTP2_ME_DIR=../nntp2-sim/brianKantor/me \
NNTP2_CONNECTIONS_DIR=../nntp2-sim/brianKantor/connections \
NNTP2_GHOSTS_DIR=../nntp2-sim/brianKantor/ghosts \
NNTP2_MEMBERS_DIR=../nntp2-sim/brianKantor/members \
NNTP2_HOSTING_DIR=../nntp2-sim/brianKantor/hosting \
NNTP2_KEY_FILE=identity.key \
  node src/cli.ts identity show
```

`NNTP2_KEY_FILE` starts at `NNTP2_ME_DIR`. Without it, an `identity.keyFile` in
your `config/local.json` would sign as you in their repository. Do not do this
in a checkout whose `config/local.json` names a `branch`: an empty
`NNTP2_BRANCH` does not clear it. `npm run sim` sees to both.

`npm run sim` runs the local app for you and for every simulated user at
once, each on its own port, with each line of output marked with whose
server it came from. It opens each page in your browser once its server
answers; `--no-open` skips that. Ctrl-C stops them all.

```
npm run sim                          you on 11119, then each user in nntp2-sim/ in name order
npm run sim -- philLapsley me        only those named; "me" is you
PORT=4100 npm run sim                start at 4100, such as in a worktree
npm run sim -- --no-open             start the servers without opening pages
```

A simulated user's port is set by their place in `nntp2-sim/`, so it is the
same whether or not the others are running. Started with no names, it skips
a simulated user whose public key it is already running, such as a copy of
your own identity; name the user to run them anyway. It refuses to start if
any of its ports is in use. The script finds `nntp2-sim/`
beside the main checkout, so it works the same from a worktree.

1. Each simulated user is a separate identity with a separate content
   repository, so the tool cannot tell them from real users.
2. When you connect to a simulated user, your own `connections/` holds a
   read-only copy of them, as for any connection. Do not write in it. Act
   as a simulated user only through their own `me/`.

### Experiments on a branch

To try something with everyone's real identity and real GitHub repository,
and then throw it away, work on a branch of the content repositories:

```
npm run sim -- --branch try-1            everyone's app, on the branch try-1
npm run sim -- --branch try-1 --empty    the same, and everyone starts with only a profile
npm run sim -- --branch try-1 --newer philLapsley
                                         the same, with a trial nntp2 for Phil whose format is newer
npm run experiment -- reset try-1        delete the branch and the checkouts
npm run experiment -- list               the experiments on this machine
npm run walkthrough                      run docs/walkthrough.md in Chrome on a branch, then reset
npm run smoke                            the same, but only its first scenarios
```

1. Each person gets a checkout of their own in
   `../nntp2-experiments/<branch>/<user>/`, starting from what they have
   published. `me/`, `nntp2-sim/` and the default branch are not touched.
   The key file is used where it is and never copied. With `--empty`, after
   `--branch <name>`, a new checkout starts with only a profile that has their
   handle, already published on that branch.
2. "Publish" pushes to that branch. A connection is read from that branch if
   their repository has it, and from the default branch if not. The app shows
   the branch beside your public key.
3. Running `sim` again with the same branch carries on where it was.
   `reset` deletes the branch from each GitHub repository and the checkouts,
   with anything in them that is not published. Stop the app first. A branch
   that a repository had before the experiment stays there.
4. Everyone must have published once without a branch. The first branch pushed
   to an empty GitHub repository becomes its default branch, so an experiment
   refuses to start there.
5. An experiment is public while it is there, and publishing is still
   permanent: after a reset, GitHub and anyone who fetched may keep copies.
   Use content you do not mind being seen.
6. To try code from another branch on an experiment, copy the `local.json` of
   a user of the experiment, such as
   `../nntp2-experiments/try-1/philLapsley/local.json`, to
   `config/local.json` in that branch's worktree.
7. `walkthrough` runs as you, `brianKantor` and `philLapsley`. Your handle
   has to be `facetcounter-test`. Everyone starts with `--empty`, so what they
   have published makes no difference. A run that fails keeps the branch to look at, as `--keep`
   does. `smoke` runs scenarios 2 and 3 alone, a post, a connection, a reply
   and a reaction, as `brianKantor` and `philLapsley`. It publishes nothing as
   you. Use it for a quick look after a change, and run all of `walkthrough`
   when you change what a scenario shows.
8. `--newer` shows what an upgrade to a newer format is like, when there is
   none yet. It runs the user it names, and can be given more than once, on a
   copy of this checkout with one more version of the format in it. Only such
   a copy can read what it signs, so it refuses to run without `--branch`.
9. Each run of `walkthrough` or `smoke` writes a log, however it ends, to
   `walkthrough-runs/<started>.json`, such as `20261217T091500Z.json`, in
   UTC. It has each scenario's seconds and checks, and the calls its pages
   made to the app, added up by route. At the end the run prints the five
   slowest scenarios and the seconds in calls to publish, to fetch and to the
   rest, so that two runs can be compared. The setting `walkthrough.log` puts
   the logs in another folder, such as one that every worktree shares, since
   a folder in a worktree goes when the worktree is removed.

`npm test` uses temporary repositories and never the network.

### Configuration

Configuration uses the [`config`](https://www.npmjs.com/package/config)
module and lives in `config/`. Relative paths start at the root of this
repository, wherever the tool is run from. The key file is an exception: a
relative path starts at `me.dir`, so the key stays with your content
repository. `simulation.dir` and `experiments.dir` are the others: a relative
path starts at the directory that holds the main checkout, so every worktree
finds the same ones. A leading `~` means your home directory.

| Setting            | Default        | Environment variable |
|--------------------|----------------|----------------------|
| `me.dir`           | `me`           | `NNTP2_ME_DIR`       |
| `connections.dir`  | `connections`  | `NNTP2_CONNECTIONS_DIR` |
| `ghosts.dir`       | `ghosts`       | `NNTP2_GHOSTS_DIR`   |
| `members.dir`      | `members`      | `NNTP2_MEMBERS_DIR`  |
| `hosting.dir`      | `~/.nntp2`, or a folder beside `me.dir` | `NNTP2_HOSTING_DIR`  |
| `identity.keyFile` | `identity.key` | `NNTP2_KEY_FILE`     |
| `branch`           | none: each repository's default branch | `NNTP2_BRANCH` |
| `port`             | `11119`        | `PORT`               |
| `simulation.dir`   | `nntp2-sim`    | `NNTP2_SIM_DIR`      |
| `experiments.dir`  | `nntp2-experiments` | `NNTP2_EXPERIMENTS_DIR` |
| `walkthrough.port` | `4200`         | `PORT`               |
| `walkthrough.chrome` | none: the usual places | `CHROME`     |
| `walkthrough.log`  | `walkthrough-runs` | `NNTP2_WALKTHROUGH_LOG` |

`port` is where the local app listens, and where `npm run sim` starts
counting. The walkthrough has a port of its own, so that it can run beside
the app. `PORT` sets whichever of the two you are starting.

`connections.dir` must be a directory that holds nothing else, because a
fetch deletes whatever in it is not a connection's copy. Every command
refuses to run when it is, or contains, `me.dir`, the key file or this
repository. It also refuses a directory inside `me.dir`, and any inside this
repository except the default, `connections`. An empty value means the root
of this repository, so it is refused too. The same holds for `ghosts.dir`,
whose default is `ghosts`, and for `members.dir`, whose default is `members`.
None of the three can be or hold another.

`hosting.dir` holds the key that nntp2 made for
[hosting guests at Backblaze](#hosting-content-for-guests). It is in your home directory,
so every checkout finds the same one. When `me.dir` is not the default, as in a checkout that
runs as a simulated user, it is the folder `hosting` beside `me.dir` instead, so that they never
work with your sign-in. If you moved your own `me.dir`, and want the one in your home
directory, set `hosting.dir` to `~/.nntp2`.
It cannot be in or hold `me.dir`, hold this repository, or be your home directory itself:
nntp2 makes the folder readable by you alone, and has git ignore everything in it. For the
same reason it refuses a folder that holds something else. A bad value stops only the
commands for hosting guests.

To change a setting on your machine, create `config/local.json` with just the
values that differ. Git ignores it.

#### A token for a git host

On a machine where git is not signed in to your git host, publishing needs a
token. Reading never needs one. Paste it into the app, under "Where should your
posts be kept?" in the first setup step, or later with "Change the token" under
"Where you publish". Or give it to this command, which asks for it and does not
show it:

```
nntp2 sign-in set <host>
```

1. The token is kept in `.env`, at the root of this repository:
   `NNTP2_GITHUB_TOKEN` for GitHub, and `NNTP2_HOST_TOKENS` for any other, as
   `<host>=<token>` with a space between them, such as `codeberg.org=<token>`.
   You can also write it there yourself. `cp .env.example .env` makes the file,
   and [.env.example](.env.example) says how to make the token and what it may
   do. Git ignores `.env`. Keep the token out of `config/`.
2. The app uses a token that you paste into it at once. Start it again after
   you change `.env` by hand or with the command. Either line in the environment
   wins over the file, and nntp2 then refuses to change that one.
   `nntp2 sign-in list` says which it has and where each comes from. nntp2 never
   shows a token again, and refuses your own private key as one.
3. With a token, `repository publish` pushes to that host over HTTPS and uses
   the token instead of your SSH key or `gh`, also when the address to push to
   is a `git@<host>:` or `ssh://git@<host>/` one. If the token fails, nothing
   else is tried. A token is used for nothing but changing your own
   repository, and other hosts are never given it. `github.com` goes in
   `NNTP2_GITHUB_TOKEN`, and is refused in `NNTP2_HOST_TOKENS`.
4. Only the tools use it. A `git` command you run yourself
   does not, and `repository create` on GitHub needs `gh auth login`.
   On Codeberg it signs in with the token alone.
5. Every user run from this checkout uses the same token, so for simulated
   users it must cover each of their repositories. A worktree needs a
   `.env` of its own.

#### What reads the configuration

The command-line tool, the app's server and the scripts read configuration,
through `src/config.ts`. The rest of the code takes paths as arguments, so it can also run in a browser.

## Licence

Copyright (C) 2026 Nathan Young.

nntp2 is a protocol and not a company, and it is not for profit. The licences
are chosen to hold it to that: the code stays open, whoever changes it, and
the format is free for anyone to build.

1. **The code** is free software under the GNU Affero General Public License,
   version 3 or any later version (`AGPL-3.0-or-later`). The text is in
   [LICENSE](LICENSE). You may use it, change it, share it and charge for it.
   If you give a changed version to others, or let others use one over a
   network, you must offer them its source under the same licence. It comes
   with no warranty.
2. **The documents** are under Creative Commons Attribution 4.0 International
   (`CC-BY-4.0`). The text is in [LICENSE-docs](LICENSE-docs). They are this
   README, everything in `docs/`, `docs/plans/` and `docs/issues/`, the words of the
   site, and the skills in `.claude/skills/` that were written here. You may
   copy and change them for any purpose, if you say where they come from.
3. **The format** is for anyone to implement. You may write software that
   reads or writes what [docs/format.md](docs/format.md) describes, under any
   licence, and owe nothing for it. The licence of the code covers this
   implementation, and not the format.
4. **What others wrote** keeps its own licence. The guides in
   `.claude/skills/web-platform/guides/` are by the Modern Web Guidance
   authors, as their [NOTICE](.claude/skills/web-platform/guides/NOTICE.md)
   says. The colours of the themes are from the projects that
   [app/web/themes/NOTICE.md](app/web/themes/NOTICE.md) names. Each package
   that `npm ci` installs has its licence in its own folder. The library that
   makes a picture smaller, [sharp](https://sharp.pixelplumbing.com/), is under
   Apache-2.0, and comes with libvips, which is under LGPL-3.0-or-later.
5. **Content is not covered.** What a person publishes in their own content
   repository is theirs, and nothing here says what others may do with it.

## Open questions

Questions about the file format are at the end of [docs/format.md](docs/format.md).
These are about the tools.

1. **Two connections with the same name.** Two of your connections can
   record the same handle. You can give an alias to tell them apart.
2. **Keys in the browser.** Writing from a web page means holding a private
   key in the browser and a token that can push to GitHub.
