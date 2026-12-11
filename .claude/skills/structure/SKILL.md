---
name: structure
description: Read this when you decide where a file, a setting or a piece of state belongs, or when you change the file format.
---

# Structure

## Two kinds of repository

1. The code repository, `nntp2`, holds tools: the authoring commands and the
   reader. It holds nothing about any particular person.
2. A content repository holds one person's identity and content. Everything
   that is specific to you goes in yours. Everything specific to a connection is
   in theirs.
3. Most users never change the code repository. They install it, and work
   only in their content repository. Write the tools and their messages for
   that user.

## What goes where

1. Before adding a file or a setting, ask: "Would this be different for a
   different person?" If yes, it belongs in a content repository. If it
   would be the same for everyone, it belongs in the code repository.
2. These belong in the content repository: the profile, the handle, the
   connections, every item, and the private key file. The key file is in
   the working directory and is ignored by git. See
   the [keys-and-encryption skill](../keys-and-encryption/SKILL.md).
3. These belong in the code repository: source, tests, default
   configuration and documentation.
4. `config/default.json` holds only values that suit everyone, such as the
   directory names `me` and `connections`. Never put a public key, a handle,
   a repository URL or a connection in the code repository's configuration.
5. `config/local.json` is for facts about one machine, such as a different
   path. It is ignored by git. It is not a place for identity either.
6. `me/` and `connections/` sit inside the code repository's directory only
   as a convenient place for checkouts. The code repository ignores them.

## Content repositories outlive the tools

A user can upgrade the code repository, switch to another version, or use a
different tool altogether, and their content repository keeps working.

1. The file format is the contract. It is defined in
   [docs/format.md](../../../docs/format.md). Code follows the format, never the
   reverse.
2. A content repository must be complete by itself. Do not make it depend on
   a file, a setting or a version of the code repository.
3. Keep no state about content outside content repositories. Anything the
   tools store elsewhere must be a cache that can be deleted and rebuilt
   from the content repositories alone.
4. Derived files in a content repository, such as `index.json`, must be
   rebuildable from the signed files. A tool that finds one missing or
   stale rebuilds it.
5. Do not write tool-specific files into a content repository. If a tool
   needs to remember something about a person, it is either part of the
   format, and goes in `docs/format.md`, or it is a cache.

## Changing the format

1. Ignore headers you do not know. A newer tool may have written them.
2. Preserve what you do not understand. When a tool rewrites the profile, it
   keeps unknown headers. It never rewrites an item: an edit is a new
   version.
3. Add to the format by adding an optional header or a new `type`. Files
   written before the change must still be valid after it.
4. A change that makes old readers misread new files needs a new value in
   the `nntp2` header. Readers reject a version they do not know, and treat
   the file as missing.
5. Change `docs/format.md` in the same commit as any change to what the
   code reads or writes.
