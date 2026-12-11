# nntp2 friend add

`nntp2 friend add <git-url> [name]` clones a friend into `my-friends/<name>`, reads their profile to learn their userid, and adds a `friend` line to your profile. Needed before the local app has any friends to show.

## Open questions

1. If no name is given, use the friend's own handle? It is only a default, and the user can change it.
2. What happens when the friend has not published a profile yet?
