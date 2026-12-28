---
name: web-platform
description: Read this when you build or change a piece of the page in `app/web/` that a browser may already have a feature for: a dialog, a menu, a picker, a form's checks, an image, an animation, a colour scheme.
---

# The web platform

These rules come from [Modern Web Guidance](https://developer.chrome.com/docs/modern-web-guidance),
a set of guides for coding agents kept by the Chrome, Firefox, Edge and
MDN teams. How the front end's own code is built is in the
[front-end skill](../front-end/SKILL.md).

## Looking up a guide

1. The guides are in [guides/](guides/), copied into this repository.
   Search [guides/INDEX.md](guides/INDEX.md) for the thing you are
   building, such as "dialog" or "tooltip", then read the guide it names.
   Read the guide for the subject too, such as `forms/forms.md` or
   `accessibility/accessibility.md`.
2. Never run `npx modern-web-guidance`, and do not install its skill or
   plugin. The command downloads a package and reports what was searched
   for. Reading a file here tells no one anything.
3. Do not edit a guide. `npm run web-guides -- <tag>` copies a newer set
   from GitHub, and is the only step that uses the network. Run it when
   the user asks for newer guides.
4. A guide is written for plain HTML, CSS and script. Keep the feature and
   fit it to React: call `showModal()` through a ref, and make ids with
   `useId()`.
5. Never copy a script or a style address from a guide, such as one at
   `unpkg.com` or `esm.sh`. The app loads nothing from another site, as
   rule 14 under "The front end" in the [app skill](../app/SKILL.md) says.
6. Where a guide and a skill in this repository disagree, the skill wins.
   A guide does not know what this app must never do.

## Which browsers

1. Use a feature freely when it is
   [Baseline](https://web.dev/baseline) Widely available. The app runs in
   whatever browser the user has, and the reader will be opened by people
   who installed nothing.
2. Use a newer feature only as an addition that the page works without,
   inside `@supports` in CSS or a check in script. Say in a comment which
   feature it is, so it can be made plain once it is Widely available.
3. When a feature needs a fallback, write a small one for the one case,
   under about 50 lines. Do not add a polyfill package for it.

## Use what the browser has

1. Before you write a piece of interface in script, look for the element or
   feature that already does it, and look up its guide. The browser's own
   handles focus, the keyboard and screen readers, and a copy written by
   hand usually misses one of them.
2. Ask in a `dialog` opened with `showModal()` when the user must answer
   before going on, such as before a removal. It holds the focus, closes
   with Escape, and makes the rest of the page inert. `Dialog` in
   `app/web/ui/` does this. Put "Cancel" first when the other button
   cannot be undone: the first button has the focus, so a second Enter then
   does nothing.
3. Show a menu or a picker that floats over the page, such as the list of
   unpublished changes in `app/web/Publish.tsx` or the emoji in
   `app/web/Respond.tsx`, with `popover`. It closes when the user clicks elsewhere
   or presses Escape.
   Open one that typing opens, such as the link finder, with `showPopover()` and
   its button as the `source`, and move the focus in the same event. The
   `toggle` event comes later, and what is typed until then goes in the old box.
4. No element has a field that searches with a list under it to choose from,
   except `datalist`, which shows only plain text. Build one as
   `app/web/LinkFinder.tsx` does: the field keeps the focus, with
   `role="combobox"` and `aria-activedescendant`, and the list is a `listbox`.
5. Let the browser check a form: `required`, `type`, `pattern`,
   `maxlength`. Style a field that fails with `:user-invalid`, which waits
   until the user has typed. Add a check in script only for what those
   cannot say, and show its message beside the field.
6. Do not add a `role` or an `aria-` attribute where an element already
   means it. Wrong ARIA makes a page harder to use than none.

## Motion, colour and size

1. Wrap every animation and transition so that it does not run under
   `prefers-reduced-motion: reduce`. Motion makes some people ill.
2. Each theme sets `color-scheme`, so that the browser's own controls and
   scrollbars follow. The `meta` in `app/web/index.html` says it for the empty
   page before any style has loaded, and the script after it applies what the
   user chose. Keep that script, or the page flashes in the other scheme on
   each load.
3. Size text in `rem`, and never in pixels, so that it grows when the user
   has made the browser's text larger. Do not set a size on `:root`: `1rem` is
   then no longer the browser's own. Do not fix a height on anything that
   holds text. The smallest size of a button, 24 by 24 pixels, is a
   `min-height` and a `min-width` on `button` in `app/web/style.css`.

## Loading and speed

1. Give an `img` its `width` and `height`, or an `aspect-ratio`, so that
   the page does not jump when the image arrives.
2. Keep `loading="lazy"` on images in the feed, as `app/web/Markdown.ts`
   sets it. A long feed would otherwise read every image from disk at once.
3. Do not hold the main thread for more than 50 milliseconds at a time.
   Past that, a click waits. Verifying is the slow work in this app, and
   it happens on the server, so keep it there.

## Other people's content

Never put someone else's text in the page as HTML. The rules are 10 and 11
under "The front end" in the [app skill](../app/SKILL.md), and they come
first: a guide that says to sanitize HTML does not make it safe to accept.

## Not built yet

1. No browser target is written in any setting. `app/web/tsconfig.json`
   has `esnext`.
2. Images in a post have no size, so the feed jumps as they arrive:
   [image-sizes](../../../docs/plans/todo/image-sizes.md).
