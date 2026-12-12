---
name: connections
description: Read this when you change `src/connections.ts`, or how the copies of connections in the connections directory are made, fetched, verified, listed or deleted.
---

# Connections

A connection's copy is a clone of their content repository in the
connections directory. "Workspace" in the [README](../../../README.md) says
how the directory is laid out. Where the code goes, and how commands print
and exit, is in the [commands skill](../commands/SKILL.md).

## Rules

1. One connection's problem is a warning on that connection, never an
   exception. `refreshConnections` and `listConnections` always return
   every connection. See "Reading other people's content" in the
   [content skill](../content/SKILL.md).
2. Look up a connection's profile by the public key in your `connection`
   line. A copy with a valid profile for a different public key gets a
   warning, and its profile is not shown as your connection's.
3. The connections directory holds only what your profile lists. Name each
   copy with `dirName`. Report anything else as a stray, and never read,
   fetch or show content from a stray: nothing says whose it is.
4. Treat the connections directory as a cache of the profile: everything in
   it can be cloned again. `refreshConnections` deletes every stray, and
   `connect` replaces a stray that has the name it needs. Compare names
   without case before deleting, because on some disks `Phil` and `phil`
   are one folder. Only `POST` routes and commands that fetch delete
   strays. `disconnect` is the one place that deletes a connection's copy,
   and only the copy of the connection it removes, after the line is gone.
   It leaves a copy that a connection still in the profile uses.
5. `connect` is the one place that adds a copy for a new connection. It
   clones into a directory whose name starts with `.incoming-`, writes the
   profile, and only then renames the copy to its real name. A dot name is
   never listed as a stray, so a half-made copy is never shown, and a copy
   always has a line in the profile before it has its name. On any failure
   it deletes the incoming copy and leaves the profile as it was.
6. `connect` never picks a name for the user. When the name `dirName` gives
   is taken by another connection, it fails and says to pass an
   alias. A name the tool made up would be shown as theirs in the reader.
7. `update` in `src/git.ts` resets a copy to its upstream branch, so a
   connection who rewrote their history is shown as they are now. It never
   runs `git clean`: the tool never writes in a copy, and reads only the
   connection's own tree.
8. `verify` and every `GET` read copies from disk and never fetch.
9. Take the time of the last fetch from git's own files, `.git/FETCH_HEAD`
   or `.git`. Do not keep a record of fetches anywhere else. See "Content
   repositories outlive the tools" in the [structure skill](../structure/SKILL.md).
