/** The guests of one bucket: as they are remembered, or as the host lists them, with what ends a code and what removes files. */
import { sizeText } from "../../src/image.ts";
import type { RememberedGuest } from "../../src/guests/remembered.ts";
import type { GuestView } from "../types.ts";
import { shortKey } from "./names.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { Hint } from "./ui/Hint.tsx";
import { Meta } from "./ui/Meta.tsx";
import { PublicKey } from "./ui/PublicKey.tsx";
import { Row, Rows } from "./ui/Rows.tsx";
import { Status } from "./ui/Status.tsx";
import { Time } from "./ui/Time.tsx";
import type { BucketGuests } from "./useGuests.ts";

/** What is known of a guest before the host is asked. There is nothing to press. */
export function RememberedGuests({ name, list }: { name: string; list: readonly RememberedGuest[] }) {
  return (
    <Rows aria-label={name}>
      {list.map((guest) => (
        <Row key={guest.folder} start={<Label guest={guest} />}>
          <About guest={guest} />
        </Row>
      ))}
    </Rows>
  );
}

/** `onRenew` opens the form for a new code for a folder whose code has ended. */
export function GuestList(props: {
  name: string;
  list: readonly GuestView[];
  guests: BucketGuests;
  onRenew: (folder: string) => void;
}) {
  const { name, list, guests, onRenew } = props;
  const { asking } = guests;
  return (
    <>
      <Hint>
        The host is the only record of who may publish. Tell a guest before you stop their code: to take their readers
        along they have to move while it still works. Their files stay until you remove them.
      </Hint>
      {list.length === 0 ? (
        <p>There are no guests.</p>
      ) : (
        <Rows aria-label={name}>
          {list.map((guest) => (
            <GuestRow key={guest.folder} guest={guest} guests={guests} onRenew={onRenew} />
          ))}
        </Rows>
      )}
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
    </>
  );
}

const Label = ({ guest }: { guest: RememberedGuest }) => <strong>{guest.label ?? "The code has ended"}</strong>;

function About({ guest: { folder, made, bytes } }: { guest: RememberedGuest & Pick<GuestView, "bytes"> }) {
  return (
    <Meta>
      folder {folder}
      {made !== undefined && (
        <>
          , since <Time at={made} />
        </>
      )}
      {bytes !== undefined && `, ${sizeText(bytes)}`}
    </Meta>
  );
}

function GuestRow(props: { guest: GuestView; guests: BucketGuests; onRenew: (folder: string) => void }) {
  const { guest, guests, onRenew } = props;
  const { folder, label, publicKeys } = guest;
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
      start={<Label guest={guest} />}
      end={
        <Actions>
          {!guests.isThere(folder) ? (
            <Meta>Removed</Meta>
          ) : label !== undefined ? (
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
              {removeButton()}
              {/* Last, at the right edge, where "Stop" was: a second press there must not remove the files. */}
              <Act
                aria-label={`New code for the folder ${folder}`}
                disabled={isBusy || code !== undefined}
                onClick={() => onRenew(folder)}
              >
                New code
              </Act>
            </>
          )}
        </Actions>
      }
    >
      <About guest={guest} />
      {publicKeys.length > 1 && (
        <Status kind="waits">More than one person publishes there. The code may have been passed on.</Status>
      )}
      {publicKeys.length === 0 ? (
        <Meta>No one has published there.</Meta>
      ) : (
        <ul aria-label="Public keys with files there">
          {publicKeys.map((key) => (
            <li key={key}>
              <PublicKey id={key} />{" "}
              {publicKeys.length > 1 &&
                guests.isThere(folder) &&
                (guests.isThere(folder, key) ? removeButton(key) : "Removed")}
            </li>
          ))}
        </ul>
      )}
    </Row>
  );
}
