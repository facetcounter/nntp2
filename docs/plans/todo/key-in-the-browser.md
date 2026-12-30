# A key that a browser can use

Decide how a browser extension or a page signs and opens private items for
the user. Reading what is public needs no key. Reading a private item needs
the encryption key and writing anything needs the signing key, and
[web-annotations](web-annotations.md) and [without-node](without-node.md)
both come to this. "Keys in the browser" in the
[README](../../../README.md) is the same question.

The keys skill says the secret is kept so that it cannot be extracted and is
never sent to the browser. One answer here keeps that rule and the others
change it.

## Open questions

1. Whether the extension holds no key and asks the local app, which signs
   and opens as it does now. The app's server refuses any page but its own.
   How it would admit the extension and nothing else: native messaging, or
   localhost with something the two were given when they were paired.
2. Whether, where there is no local app, the extension holds a key that it
   can use and cannot read. Chrome's WebCrypto does Ed25519 and X25519, and
   a key can be imported so that no script gets its bytes. Confirm which
   browsers do, and from which version.
3. What a key that cannot be read still risks: anything that takes over the
   extension can sign as the user, an extension updates itself, and on disk
   the key is guarded only by the user's login.
4. How the key gets there. The user chooses the key file once, and for that
   moment the page holds its bytes.
5. Whether a page on a static host may ever hold a key. Whoever serves its
   script can change it and use the key.
6. Whether the browser gets a key of its own that the main key vouches for,
   so that it can be given up without starting again. That is a change to
   the format, and [new-key](new-key.md) is near it.
7. A second copy of the key means two writers to one content repository,
   which is question 4 of [without-node](without-node.md).
8. Publishing from a browser also needs a token that can push, which
   `paste-a-secret` keeps in `.env` today. Where it lives in an extension.
   How it pushes with no git program is in [without-git](without-git.md).
9. Any answer but the first goes through the `crypto-review` skill.
