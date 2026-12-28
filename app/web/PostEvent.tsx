import { useId, useRef } from "react";
import { MAX_IMAGES } from "../../src/image.ts";
import { EVENT_PEOPLE_NOTE, PRIVATE_IMAGES_NOTE, PRIVATE_WARNING } from "../../src/privacy.ts";
import { PrivateImages, WhatItDoes } from "./Compose.tsx";
import { moveFocus } from "./focus.ts";
import { AddImage, Chosen } from "./Images.tsx";
import { LinkFinder, LinkHint } from "./LinkFinder.tsx";
import { LATEST, zoneNote } from "./localTime.ts";
import { ChoosePeople, ChooseReaders, NoAnswers } from "./Readers.tsx";
import { useLinkFinder } from "./useLinkFinder.ts";
import { PAGES } from "./usePage.ts";
import { usePostEvent } from "./usePostEvent.ts";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";

/** The box that writes an event. `onPosted` is called once it is saved. */
export function PostEvent({ onPosted }: { onPosted: () => void }) {
  const event = usePostEvent(() => {
    // There is nothing to send any more, so the button that had the focus is disabled.
    moveFocus(button.current, heading.current);
    onPosted();
    // It shows at once, also when the page had only a tag. Not when the user went elsewhere.
    if (location.hash.startsWith(`${PAGES.events}/`)) location.hash = PAGES.events;
  });
  const { text, setText, images, saving, isPrivate, left } = event;
  const heading = useRef<HTMLHeadingElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const finder = useLinkFinder({ box, text, setText, offered: !isPrivate });
  const hint = useId();
  return (
    <Section label="New event" heading={heading}>
      <form
        className="compose"
        data-testid="post-event"
        aria-busy={saving}
        onSubmit={(e) => {
          e.preventDefault();
          event.send();
        }}
      >
        <Notice kind="waits">
          {event.kept &&
            "You are writing another event here. Publish it or empty the box, and then press “New event” in the group again."}
        </Notice>
        <Notice kind="waits">
          {isPrivate &&
            left.length > 0 &&
            `Not everyone in the group can be invited: ${new Intl.ListFormat("en").format(left)}.`}
        </Notice>
        <Field label="Title" error={event.titleProblem}>
          {(control) => (
            <input
              {...control}
              value={event.title}
              onChange={(e) => event.setTitle(e.target.value)}
              readOnly={saving}
            />
          )}
        </Field>
        <Field label="Starts" hint={zoneNote()} error={event.startsProblem}>
          {(control) => (
            <input
              {...control}
              type="datetime-local"
              max={LATEST}
              value={event.starts}
              onChange={(e) => event.setStarts(e.target.value)}
              readOnly={saving}
            />
          )}
        </Field>
        <Field label="Ends (optional)" error={event.endsProblem}>
          {(control) => (
            <input
              {...control}
              type="datetime-local"
              max={LATEST}
              value={event.ends}
              onChange={(e) => event.setEnds(e.target.value)}
              readOnly={saving}
            />
          )}
        </Field>
        <textarea
          ref={box}
          aria-label="About the event"
          aria-describedby={isPrivate ? undefined : hint}
          value={text}
          onChange={finder.typed}
          readOnly={saving}
          rows={2}
          placeholder="Say where it is, and more about it. Markdown works, and #tags."
        />
        <LinkHint finder={finder} id={hint} />
        {images.map((image) => (
          <Chosen
            key={image.id}
            image={image}
            saving={saving}
            onChange={event.changeImage}
            onRemove={() => event.dropImage(image.id)}
          />
        ))}
        {isPrivate && images.length > 0 && <PrivateImages what="event" />}
        <ErrorText error={event.error} />
        <Actions>
          <Button ref={button} type="submit" busy={saving} waiting="Saving…" disabled={!event.canSend}>
            Publish event
          </Button>
          <ChooseReaders readers={event} disabled={saving} />
          {images.length < MAX_IMAGES && <AddImage onAdd={event.addImage} disabled={saving} />}
          <LinkFinder finder={finder} disabled={saving} />
          <WhatItDoes />
        </Actions>
        {/* Under the line, so that choosing "Private" does not move it from under the pointer. */}
        {isPrivate && (
          <>
            <ChoosePeople
              people={event.people}
              toggle={event.toggle}
              legend="Who is invited. Everyone you choose sees who else is."
              none="You need a connection to invite. Add one first."
              disabled={saving}
            />
            <Status kind="waits">
              {PRIVATE_WARNING} {PRIVATE_IMAGES_NOTE}
            </Status>
            <Status kind="waits">{EVENT_PEOPLE_NOTE}</Status>
            {!event.canAnswer && <NoAnswers />}
          </>
        )}
      </form>
    </Section>
  );
}
