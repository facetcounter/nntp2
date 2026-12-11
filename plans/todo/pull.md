# nntp2 pull

`nntp2 pull` fetches every connection's copy in `connections/`, and warns when a profile is signed by a different public key than your `connection` line says. The local app's "Fetch all" does the same through `refreshConnections`; this is the command for it.

## Open questions

1. Fetch and fast-forward only, or reset to the remote when a connection rewrote their history?
