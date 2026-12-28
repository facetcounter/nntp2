# A token in a connection's address is published

Level: medium
Confirmed: yes

## Where

`gitAddress` in `src/githubaddress.ts`; `connectionCreate` in
`src/verbs/connection.ts`.

## What happens

An address such as `https://x-access-token:<token>@github.com/...` is kept as
it is. If a connection is added with one, it becomes the `location` in the
public profile. The user's own address is not affected: `repository init`
refuses one with a password, and `publicAddress` takes it out of what people
are given.

## How to see it

1. Give `connection create` an address with a made-up user and password in it.
2. Read the `connection` line in the profile.

## What should happen

The address is refused, or the credentials are taken out.

## Result

The credentials are taken out. `readingAddress` in `src/githubaddress.ts`
gives an address with no user name or password, and an SSH one with its user
name, which SSH needs. `connection create`, `connection find` and
`connection troubleshoot` use it, and so does "Add connection" in the app.
An address is not refused, as `repository init` does with one that has a
password: that one is also pushed to, and a connection is only read, with no
sign-in. A user name alone can be a token or a plain name, and nothing tells
which. The tests are in `test/githubaddress.test.ts`, `test/reading.test.ts`
and `app/web/Connections.test.tsx`.
