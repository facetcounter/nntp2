# A git server of your own

Someone who runs a Forgejo or Gitea server could have the app make their
content repository there, as it does on GitHub and Codeberg, in place of
making it themselves and pasting its address.

[git-hosts](../ready/git-hosts.md) builds what this needs for Codeberg, and
`src/hosts/forgejo.ts` takes the host as an argument for this. What is left is
an answer in setup, "A Forgejo or Gitea server", that asks for its address, and
asking the server `GET /api/v1/version` so that one of another kind is refused
with what to do.

## Open questions

1. Whether to try it against a server in a container, for the tests or by
   hand, and which versions of Forgejo and Gitea to try.
2. What to say to a server that has no HTTPS, such as one on a home network.
