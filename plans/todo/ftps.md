# FTPS

Publish to a web server over FTPS, FTP with TLS, for hosting that has no SFTP.
[sftp-hosting](../done/sftp-hosting.md) left it out. Plain FTP stays refused,
since it sends the password as it is.

## Open questions

1. Which program runs it: `curl` has FTPS on every system, and no new package.
2. FTPS signs in with a password. Where is it kept, so that it is never in an
   argument, and the app never asks for it?
3. Does any host that people use have FTPS and no SFTP?
