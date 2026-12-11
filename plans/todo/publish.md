# nntp2 publish

`nntp2 publish` verifies every file in `me/`, rebuilds `index.json`, checks that git ignores the key file, then commits and pushes `me/`. Nothing reaches anyone else until this exists. Build it into the local app as well as the command.

## Open questions

1. The content skill says to tell the user that publishing is permanent before their first publish. Where is it recorded that they have seen it, given that the tool keeps no state outside content repositories?
2. What commit message does it write?
