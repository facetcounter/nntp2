/** The title of a group: its heading, which can be changed, who is in it, and the line that a change leaves. */
import { GROUP_NOTE, groupLabel, groupName, personName, PRIVATE_WARNING, titleChange } from "../../src/privacy.ts";
import type { GroupView, MessageView, PersonView } from "../types.ts";
import { AskFirst } from "./AskFirst.tsx";
import { useAtOnce } from "./queries.ts";
import type { useGroupTitle } from "./useGroupTitle.ts";
import { Act } from "./ui/Act.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { Status } from "./ui/Status.tsx";
import { Time } from "./ui/Time.tsx";

/** How many people the short line names. */
const NAMED = 2;

interface Titling {
  group: GroupView;
  titling: ReturnType<typeof useGroupTitle>;
}

/** What is in the heading of a group: its title or its people, as a button, or the box that the button opens. */
export function GroupTitle({ group, titling }: Titling) {
  const { isOpen, text, setText, opener, box, saving, error } = titling;
  // Nothing can be sent to a group that is not read.
  if (!group.reading) return <>{groupLabel(group)}</>;
  if (!isOpen) {
    return (
      <Act ref={opener} title="Change the title" onClick={titling.open}>
        {groupLabel(group)}
      </Act>
    );
  }
  return (
    <input
      ref={box}
      aria-label="Title of the group"
      aria-describedby={hintId(group)}
      aria-invalid={error !== null}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        // Not while a word is being put together, such as in Japanese, where both keys are about the word.
        if (e.nativeEvent.isComposing) return;
        if (e.key === "Enter") titling.submit();
        else if (e.key === "Escape") titling.cancel();
        else return;
        e.preventDefault();
      }}
      onBlur={titling.leave}
      readOnly={saving}
      autoComplete="off"
    />
  );
}

/** The heading and what is under it are two parts of the page, so the id is made from the group's. */
const hintId = (group: GroupView) => `title-hint-${group.id}`;

/** What is straight under the heading: who is in a group with a title, and while the title is changed, what the keys do. */
export function UnderTitle({ group, titling }: Titling) {
  const atOnce = useAtOnce();
  return (
    <>
      {group.title !== undefined && <People people={group.people} />}
      {titling.isOpen && (
        <Hint id={hintId(group)}>
          {atOnce
            ? "Return changes the title for everyone in the group, and publishes that at once. Escape leaves it as it was."
            : 'Return changes the title for everyone in the group. They get it once you press "Publish". Escape leaves it as it was.'}
        </Hint>
      )}
      <ErrorText error={titling.error} />
      <AskFirst title="Send your first message here?" yes="Send" asked={titling.asked}>
        <p>A new title is a message to everyone in the group.</p>
        <Status kind="waits">{PRIVATE_WARNING}</Status>
        <p>{GROUP_NOTE}</p>
      </AskFirst>
    </>
  );
}

/** Who is in a group, on one line that is cut off. A screen reader gets all of them, and so does a pointer that rests on it. */
export function People({ people }: { people: readonly PersonView[] }) {
  const all = groupName({ people });
  const more = people.length - NAMED;
  return (
    <Meta title={all}>
      <span className="unseen">{all}</span>
      <span className="few" aria-hidden="true">
        <span>{people.slice(0, NAMED).map(personName).join(", ")}</span>
        {more > 0 && <span>+{more.toLocaleString()}</span>}
      </span>
    </Meta>
  );
}

/** A message that changed the title, which is a line and not a text. `name` is what to call whoever wrote it. */
export function TitleChange({ message, name }: { message: MessageView & { groupTitle: string }; name: string }) {
  return (
    <Meta>
      {titleChange(message.groupTitle, name, message.mine)} · <Time at={message.created} />
      {message.edited && " · edited"}
      {message.unpublished && " · Not published yet"}
    </Meta>
  );
}
