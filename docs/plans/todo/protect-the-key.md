# Protect the private key where it is kept

Make a copy of the key file useless to whoever gets one. Today the file holds the secret
as plain text in `me/`, beside content that is published, and a copy of it is the key:
"A lost key, and a stolen one" in the [README](../../../README.md) says what that costs.
A file that leaks is thought to be the commonest way to lose a key to someone: a backup,
a folder that syncs, a laptop that is stolen, the file carried to another computer, or
the file committed by accident.

Nothing here is decided. These are the ideas from a conversation on 2026-12-31.

## Ways it could go

They add to each other, and none replaces another.

1. **Encrypt the file with a password.** A copy alone is then useless.
   1. Whoever has the file can guess for as long as they like, so the key for it is made
      slowly, with Argon2id or scrypt, and the password has to be strong.
   2. A forgotten password is a lost key. There is no reset.
   3. It does nothing against a program that runs as the user while nntp2 is unlocked.
      That one can take the key from memory, catch the password, or ask the app to sign.
2. **When the password is asked for.** nntp2 needs the secret to sign, to open private
   items, and to open and seal the private memory, so asking for each act is not
   practical.
   1. Once when the app starts. The app holds the key until it ends, or until it has
      been idle for some time. Fetching on a timer and publishing "at once" go on.
   2. Each command is a process of its own, and would ask each time, unless something
      holds the key between them, as an agent does for SSH.
   3. Never, when the operating system keeps it: see 4.
3. **Keep the file somewhere else than `me/`.**
   1. In the folder for an app's own data: `~/Library/Application Support/nntp2/keys/`,
      `%LOCALAPPDATA%\nntp2\keys\`, or `~/.local/share/nntp2/keys/`, as `<public
      key>.key`. Nothing there is published, folders that sync do not reach it, and it
      outlives a checkout that is deleted. A backup of the whole disk still has it.
   2. In the code checkout, beside `.env`. nntp2 commits and pushes only in `me/`, so
      this ends the accident that is nntp2's own. A contributor pushes from that
      checkout, backups and syncing see it as they see `me/`, deleting the checkout
      deletes the key, and an update must never touch it.
   3. Either one reverses "The secret" in the
      [keys-and-encryption skill](../../../.claude/skills/keys-and-encryption/SKILL.md),
      and setting up another computer is then a command that takes the key in, and no
      longer a file to copy.
4. **Let the operating system hold what unlocks it.** The Keychain of macOS, the
   credential store of Windows or the secret service of Linux gives it when the user is
   signed in, with a fingerprint where there is one. The file is then useless on another
   computer, and an unlocked laptop is as open as it is today. Whether these stores can
   tell nntp2 from any other program that Node runs is not known.
5. **Tie it to the chip of the device.** The Secure Enclave or a TPM holds a key that
   cannot leave the device, and that key wraps the secret. The chip cannot hold the
   secret itself, because it does not do the encryption that nntp2 derives from it.
   With this and no copy that can be carried, a broken laptop is a lost identity.
6. **An identity key, and a key for each device.** The identity key is kept away from
   the computer and only signs that a device key speaks for the user.
   1. While a thief has a device key, it is as good as the key is today.
   2. Afterwards the user cancels it, stays the same person to everyone who reads them,
      and what is sent from then on is sealed to a new key.
   3. What was sealed to the stolen key stays open, and what the thief signed before
      the user noticed cannot be told from the user's own.
   4. It changes the format, and belongs with [new-key](new-key.md).
7. **Publish the key, encrypted, with the content.** It can then never be lost with a
   computer, and another computer needs only the address and the password. The private
   memory is published sealed on the same reasoning.
   1. Everyone then has the file for good, can guess without limit, and can try the
      common passwords against every user at once. Changing the password protects
      nothing, because the version before stays.
   2. So only a password that the app makes will do, such as seven random words. It is a
      code for recovery, written down, and too long to type at each start.
   3. It goes with a second copy on the computer for every day, under the user's own
      password or the operating system's store, which is never published.

## What was turned down

Holding the decrypted key in an environment variable of the server. Every program that
the server starts gets it, other programs of the same user can often read it, and it is
printed in reports of a crash. A variable in the server's memory does the same work. The
skill already asks that the private half is kept as a `CryptoKey`.

## Open questions

1. Which of these to build, and in what order. The order that was suggested: move the
   file, encrypt it with a password, then offer to remember the password on this
   computer, and leave device keys for a design of their own.
2. Whether the file moves to the system's folder or to the code checkout.
3. Whether a password is required, or offered.
4. What the simulations, the walkthrough and the tests do, which run with no person to
   type one.
5. Whether publishing the key is wanted at all. A fault in it opens every user's key for
   good, so it needs `/crypto-review` before any code.
6. How someone who has a key file today gets to the new way, and what happens to the
   plain file.
7. What [key-in-the-browser](key-in-the-browser.md) and
   [desktop-app](desktop-app.md) change about where a key can be kept.
