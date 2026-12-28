# One post can freeze the page

Level: medium
Confirmed: yes

## Where

`app/web/Markdown.ts`, `MAX_LENGTH`.

## What happens

The time to draw some Markdown grows with the square of its length. `"*a_
".repeat(10000)`, which is under the limit of 50,000 characters, took 26
seconds of processor time. This was run in Node and not in a browser.

## How to see it

1. Render `"*a_ ".repeat(n)` for n of 1,250, 2,500, 5,000 and 10,000, and
   compare the times.

## What should happen

No post that is within the limit takes a noticeable time.

## Result

A limit on the length or on the characters in a text does not work: very many
other patterns are slow too, such as `1. ` or `>` repeated. A text over 1,000
characters is now tried first in a worker, in `app/web/quick.ts`, which is
stopped after about 300 milliseconds. Until it is found to be quick, and for
good when it is not, the text shows as it was typed. The page also no longer
parses a text again each time something around it changes. The tests are in
`app/web/quick.test.ts` and `app/web/Markdown.test.ts`, and it was tried in
Chrome.
