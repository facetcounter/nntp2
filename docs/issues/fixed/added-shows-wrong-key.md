# "Added" can show another connection's public key to check

Level: high
Confirmed: yes

## Where

`AddConnection` in `app/web/Connections.tsx`.

## What happens

The dialog finds the connection that was just added by its location. When an
older connection has the same location, it finds the old one. If someone's
repository is taken over and holds another key, and the user adds the address
again under another name, the dialog shows the old key. The check passes, and
a stranger was added.

## How to see it

1. Have a connection to philLapsley.
2. Put another identity in the repository at the same address.
3. Add that address again, with another display name.
4. "Added" shows Phil's old key.

## What should happen

It shows the key that was added. The verb says that is the last in the list.

## Result

The dialog takes the last connection in the list, which is the one just added.
Changed in `app/web/Connections.tsx`, with a test in
`app/web/Connections.test.tsx`.
