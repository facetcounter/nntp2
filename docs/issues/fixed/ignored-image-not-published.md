# An image that git ignores is left out of a publish without a word

Level: medium
Confirmed: yes

## Where

`changes` in `src/git.ts`.

## What happens

`git status` leaves out ignored files. If the user's own git settings ignore
`*.png`, the post is published, its image is not, and nothing says so. A
pattern such as `*.txt` would hide posts.

## How to see it

1. Set `core.excludesFile` to a file that holds `*.png`.
2. Post with a PNG image, and publish. The remote has no image.

## What should happen

Everything in the user's tree is published, or the publish refuses and says
why.

## Result

Everything that the user wrote is published, whatever git ignores. Their git
settings are for other work, and someone who publishes to a static host may not
know that git is there. `ownChanges` in `src/tree.ts` lists what changed in the
user's tree, with the posts, images and other files of the format that git
ignores. Publishing, discarding and the rest of the code that reads the user's
own tree use it in place of `changes`. Any other ignored file, such as a key
file, is still left out, and still stops a publish when it is in the tree.
Tests are in `test/ignored.test.ts`.
