# nntp2 connect

`nntp2 connect <location> [--alias <a>]` copies a repository into `connections/`, reads its profile to learn the public key and handle, and adds a `connection` line of type `pull` to your profile. Needed before the local app has any connections to show. Build it into the local app as well as the command.

## Open questions

1. What happens when the repository has no profile yet, or has more than one?
2. Should it refuse when the folder name is taken, or pick an alias for you?
