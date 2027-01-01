/** The people who publish in the user's bucket, with what ends a code and what removes files. */
import { useRef } from "react";
import { sizeText } from "../../src/image.ts";
import type { Guests, GuestView } from "../types.ts";
import { moveFocus, useFocusAfter } from "./focus.ts";
import { shortKey } from "./names.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { PublicKey } from "./ui/PublicKey.tsx";
import { Row, Rows } from "./ui/Rows.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";
import { Time } from "./ui/Time.tsx";
import type { useGuests } from "./useGuests.ts";

type Props = { readonly guests: ReturnType<typeof useGuests>; readonly onRenew: (folder: string) => void };

/** `onRenew` opens the form for a new code for a folder whose code has ended. */
export function GuestList({ guests, list, onRenew }: Props & { list: Guests }) {
  const { asking, looks, isBusy } = guests;
  const heading = useRef<HTMLHeadingElement>(null);
  // "Stop" goes with the code, and "Remove files" with what it removed.
  const rows = list.guests.map(({ folder, label, publicKeys }) => [folder, label, ...publicKeys].join(" "));
  useFocusAfter(rows.join("\n"), () => moveFocus(null, heading.current));
  return (
    <Section label={`Guests in ${list.bucket}`} level={4} heading={heading}>
      <Hint>
        The host is the only record of them. Tell a guest before you stop their code: to take their readers along they
        have to move while it still works. Their files stay until you remove them.
      </Hint>
      {list.guests.length === 0 ? (
        <p>There are no guests.</p>
      ) : (
        <Rows aria-label="Guests">
          {list.guests.map((guest) => (
            <GuestRow key={guest.folder} guest={guest} guests={guests} onRenew={onRenew} />
          ))}
        </Rows>
      )}
      <Actions>
        <Act busy={looks === false} disabled={isBusy} onClick={() => void guests.lookAgain(false)}>
          Look again
        </Act>
        <Act busy={looks === true} disabled={isBusy} onClick={() => void guests.lookAgain(true)}>
          Show sizes
        </Act>
        <Hint>Sizes take a request to the host for each thousand files.</Hint>
      </Actions>
      {asking !== undefined && (
        <Dialog title="Remove the files?" onClose={guests.no}>
          <p>{asking.question}</p>
          <Actions>
            {/* It has the focus, so a second Enter removes nothing. */}
            <Act onClick={guests.no} ref={(button) => button?.setAttribute("autofocus", "")}>
              Cancel
            </Act>
            <Button danger onClick={() => void guests.yes()}>
              Remove the files
            </Button>
          </Actions>
        </Dialog>
      )}
    </Section>
  );
}

function GuestRow({ guest, guests, onRenew }: Props & { guest: GuestView }) {
  const { folder, label, made, publicKeys, bytes } = guest;
  const { stops, removes, isBusy, code } = guests;
  const removeButton = (key?: string) => (
    <Act
      aria-label={`Remove files of ${key === undefined ? `the folder ${folder}` : shortKey(key)}`}
      busy={removes?.folder === folder && removes.key === key}
      disabled={isBusy}
      onClick={() => void guests.remove({ folder, ...(key === undefined ? {} : { key }) })}
    >
      Remove files
    </Act>
  );
  return (
    <Row
      start={<strong>{label ?? "The code has ended"}</strong>}
      end={
        <Actions>
          {label !== undefined ? (
            <Act
              key="stop"
              aria-label={`Stop the code of ${label}`}
              busy={stops === folder}
              disabled={isBusy}
              onClick={() => void guests.stop(folder)}
            >
              Stop
            </Act>
          ) : (
            <>
              <Act
                aria-label={`New code for the folder ${folder}`}
                disabled={isBusy || code !== undefined}
                onClick={() => onRenew(folder)}
              >
                New code
              </Act>
              {removeButton()}
            </>
          )}
        </Actions>
      }
    >
      <Meta>
        folder {folder}
        {made !== undefined && (
          <>
            , since <Time at={made} />
          </>
        )}
        {bytes !== undefined && `, ${sizeText(bytes)}`}
      </Meta>
      {publicKeys.length > 1 && (
        <Status kind="waits">More than one person publishes there. The code may have been passed on.</Status>
      )}
      {publicKeys.length === 0 ? (
        <Meta>No one has published there.</Meta>
      ) : (
        <ul aria-label="Public keys with files there">
          {publicKeys.map((key) => (
            <li key={key}>
              <PublicKey id={key} /> {publicKeys.length > 1 && removeButton(key)}
            </li>
          ))}
        </ul>
      )}
    </Row>
  );
}
