# Text size

Let the user make everything in the app larger, under "Look", without
zooming the browser. Text is sized in `rem` already, so one value on the
root would scale it, but about 235 lines of `app/web/style.css` give padding,
gaps and corners in pixels, and those would stay small around larger text.

## Open questions

1. Whether spacing becomes custom properties on `:root`, as colours are, or
   plain `rem`.
2. Which sizes to offer, and whether the choice is steps or a slider.
3. [two-arrangements](two-arrangements.md) goes to one at a time under a
   width in `em`, which the browser measures against its own text size and
   not against a size set here. A larger size chosen here has to count
   towards that width too.
4. Whether a theme can name a size, so that one choice under "Look" sets the
   colours, the size and the arrangement together.
