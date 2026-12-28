import { useId, useRef } from "react";
import { MAX_IMAGES } from "../../src/image.ts";
import { OFFER_KINDS } from "../../src/offers.ts";
import { WhatItDoes } from "./Compose.tsx";
import { moveFocus } from "./focus.ts";
import { AddImage, Chosen } from "./Images.tsx";
import { LinkFinder, LinkHint } from "./LinkFinder.tsx";
import { KIND_NAMES } from "./Offers.tsx";
import { useLinkFinder } from "./useLinkFinder.ts";
import { PAGES } from "./usePage.ts";
import { usePostOffer } from "./usePostOffer.ts";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choice, Choices } from "./ui/Choices.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Section } from "./ui/Section.tsx";

/** The box that writes an offer. `onPosted` is called once it is saved. */
export function PostOffer({ onPosted }: { onPosted: () => void }) {
  const offer = usePostOffer(() => {
    // There is nothing to send any more, so the button that had the focus is disabled.
    moveFocus(button.current, heading.current);
    onPosted();
    // It shows at once, also when the page had only another kind or a tag. Not when the user went elsewhere.
    if (location.hash.startsWith(`${PAGES.offers}/`)) location.hash = PAGES.offers;
  });
  const { text, setText, images, saving } = offer;
  const heading = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const finder = useLinkFinder({ box, text, setText, offered: true });
  const hint = useId();
  return (
    <Section label="New offer" heading={heading}>
      <form
        className="compose"
        data-testid="post-offer"
        aria-busy={saving}
        onSubmit={(e) => {
          e.preventDefault();
          offer.send();
        }}
      >
        <Choices legend="What you offer" one line disabled={saving}>
          {OFFER_KINDS.map((kind) => (
            <Choice key={kind} chosen={offer.kind === kind} onChange={() => offer.setKind(kind)}>
              {KIND_NAMES[kind]}
            </Choice>
          ))}
        </Choices>
        <Field label="Title" error={offer.titleProblem}>
          {(control) => (
            <input
              {...control}
              value={offer.title}
              onChange={(e) => offer.setTitle(e.target.value)}
              readOnly={saving}
            />
          )}
        </Field>
        <textarea
          ref={box}
          aria-label="About the offer"
          aria-describedby={hint}
          value={text}
          onChange={finder.typed}
          readOnly={saving}
          rows={2}
          placeholder="Say more about it. Markdown works, and #tags."
        />
        <LinkHint finder={finder} id={hint} />
        {images.map((image) => (
          <Chosen
            key={image.id}
            image={image}
            saving={saving}
            onChange={offer.changeImage}
            onRemove={() => offer.dropImage(image.id)}
          />
        ))}
        <Field label="Last day (optional)" error={offer.lastDayProblem}>
          {(control) => (
            <input
              {...control}
              type="date"
              value={offer.lastDay}
              onChange={(e) => offer.setLastDay(e.target.value)}
              readOnly={saving}
            />
          )}
        </Field>
        <ErrorText error={offer.error} />
        <Actions>
          <Button ref={button} type="submit" busy={saving} waiting="Saving…" disabled={!offer.canSend}>
            Offer
          </Button>
          {images.length < MAX_IMAGES && <AddImage onAdd={offer.addImage} disabled={saving} />}
          <LinkFinder finder={finder} disabled={saving} />
          <WhatItDoes />
        </Actions>
      </form>
    </Section>
  );
}
