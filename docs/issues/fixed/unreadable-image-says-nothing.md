# Choosing an image that cannot be read does nothing

Level: medium
Confirmed: yes

## Where

`app/web/Images.tsx`, line 24 at 599642f.

## What happens

The promise of `choose(file)` has no `catch`. The page does not change and
says nothing.

## How to see it

1. Choose an image file whose mode is 000.

## What should happen

The page says that the file could not be read.

## Result

`AddImage` in `app/web/Images.tsx` now shows "That file could not be read."
under the line of controls, and it is read out when it appears. It goes away
when another file is chosen, and the same file can be chosen again. The rule in
`app/web/style.css` that puts a notice under a line of controls now does the
same for an error.

The test is in `app/web/Images.test.tsx`. A file whose mode was 000 was also
chosen in Chrome, and then again once it could be read.
