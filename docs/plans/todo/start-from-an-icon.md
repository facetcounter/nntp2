# Start from an icon

Someone who runs one profile on a desktop computer starts nntp2 by pressing
an icon: it starts the server if it is not running, and opens the page in
the browser. Today that takes a terminal and `npm start`, and the address is
typed or copied by hand. This runs the checkout that is already there, so it
is far less than [desktop-app](desktop-app.md), which packages and signs one.

## Open questions

1. Which systems first: an app in `~/Applications` on macOS, a shortcut on
   Windows, a `.desktop` file on Linux. Each is different code.
2. What makes the icon, such as `npm run icon` run once in the checkout.
3. How the server is stopped when there is no terminal: a "Stop nntp2"
   button under "Settings", or an icon in the menu bar, which belongs more to
   desktop-app.
4. Where an error shows when it cannot start, such as a port that is in use.
5. Whether it can also start when the user logs in, which matters more once
   the app fetches on a timer and alerts.
