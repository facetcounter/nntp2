/** Looking after guests at Amazon with no sign-in given to nntp2: the lines for Amazon's own tool, which the user runs themselves. */
import { useLayoutEffect, useRef, useState } from "react";
import type { Shell } from "../../src/shell.ts";
import type { GuestBucket } from "../../src/guests/hosts.ts";
import { BucketBox, RegionBox } from "./BucketFields.tsx";
import { moveFocus } from "./focus.ts";
import { LabelBox } from "./LabelBox.tsx";
import type { LinesRequest } from "./queries.ts";
import { ShownCode } from "./ShownCode.tsx";
import { SecretBox } from "./SignIn.tsx";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choice, Choices } from "./ui/Choices.tsx";
import { Dialog } from "./ui/Dialog.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Notice } from "./ui/Notice.tsx";
import { useCopy } from "./useCopy.ts";
import { useLines } from "./useGuests.ts";

type Action = LinesRequest["action"];

const ACTIONS: readonly (readonly [Action, string])[] = [
  ["create", "Make a code for a guest"],
  ["list", "List the guests"],
  ["stop", "Stop a code"],
  ["remove", "Remove files"],
];

const NOTHING = { bucket: "", region: "", label: "", folder: "", key: "", sizes: false };

/** The request for what was filled in. Only what belongs to `action` is in it. */
function requestFor(action: Action, typed: typeof NOTHING, inCloudShell: boolean): LinesRequest {
  const [label, folder, key] = [typed.label.trim(), typed.folder.trim(), typed.key.trim()];
  const common = {
    bucket: typed.bucket.trim(),
    region: typed.region.trim(),
    ...(inCloudShell ? ({ shell: "sh" } as const) : {}),
  };
  switch (action) {
    case "create":
      return { action, given: { ...common, label, ...(folder === "" ? {} : { folder }) } };
    case "list":
      return { action, given: { ...common, sizes: typed.sizes } };
    case "stop":
      return { action, given: { ...common, folder } };
    case "remove":
      return { action, given: { ...common, folder, ...(key === "" ? {} : { key }) } };
  }
}

/** The bucket is typed, because nobody is asked for a list. `shell` is that of this computer. CloudShell, in Amazon's pages, takes the lines of the other one. */
export function GuestLines(props: {
  shell: Shell;
  /** The bucket to begin with. */
  at: GuestBucket | undefined;
  /** Gets the bucket that the lines are for. */
  onUsed: (at: GuestBucket) => void;
  onBack: () => void;
}) {
  const { shell, at, onUsed, onBack } = props;
  const lines = useLines();
  const { shown, asking, code, isWriting, isTrying } = lines;
  const [action, setAction] = useState<Action>("create");
  const [typed, setTyped] = useState({ ...NOTHING, bucket: at?.bucket ?? "", region: at?.region ?? "" });
  const [inCloudShell, setInCloudShell] = useState(false);
  const top = useRef<HTMLParagraphElement>(null);
  const step = code !== undefined ? "code" : shown !== undefined ? "lines" : "form";
  // What was pressed goes with each step. The code takes the focus itself.
  const was = useRef(step);
  useLayoutEffect(() => {
    if (was.current !== step) moveFocus(null, top.current);
    was.current = step;
  }, [step]);
  const text = (name: "folder" | "key", label: string, pattern: string, title: string, required: boolean) => (
    <Field label={label}>
      {(control) => (
        <input
          {...control}
          value={typed[name]}
          onChange={(e) => setTyped({ ...typed, [name]: e.target.value })}
          pattern={pattern}
          title={title}
          readOnly={isWriting}
          required={required}
        />
      )}
    </Field>
  );
  const folderBox = (label: string, required = true) =>
    text("folder", label, "(guests/)?[0-9a-f]{16}/?", "16 characters from 0 to 9 and a to f, as in the list", required);
  return (
    <>
      <p ref={top} tabIndex={-1}>
        These are commands for Amazon&rsquo;s own tool, which you run yourself. nntp2 then takes no sign-in, asks nobody
        and changes nothing.
      </p>
      {code !== undefined ? (
        <ShownCode made={code} onDone={lines.startAgain} />
      ) : shown !== undefined ? (
        <>
          <Lines commands={shown.commands} />
          {shown.folder !== undefined && (
            <KeyForm folder={shown.folder} isTrying={isTrying} makeCode={lines.makeCode} />
          )}
          <ErrorText error={lines.error} />
          <Actions>
            <Act onClick={lines.startAgain} disabled={isTrying}>
              Other commands
            </Act>
          </Actions>
        </>
      ) : (
        <form
          aria-label="Commands to copy"
          onSubmit={(e) => {
            e.preventDefault();
            const request = requestFor(action, typed, inCloudShell);
            const { bucket, region } = request.given;
            void lines.write(request).then((works) => {
              if (works) onUsed({ host: "aws", bucket, ...(region === undefined ? {} : { region }) });
            });
          }}
        >
          <BucketBox value={typed.bucket} onChange={(bucket) => setTyped({ ...typed, bucket })} readOnly={isWriting} />
          <RegionBox
            host="aws"
            value={typed.region}
            onChange={(region) => setTyped({ ...typed, region })}
            readOnly={isWriting}
          />
          <Choices legend="What do you want to do?" one>
            {ACTIONS.map(([of, words]) => (
              <Choice key={of} chosen={action === of} onChange={() => setAction(of)} disabled={isWriting}>
                {words}
              </Choice>
            ))}
          </Choices>
          {action === "create" && (
            <>
              <LabelBox value={typed.label} onChange={(label) => setTyped({ ...typed, label })} readOnly={isWriting} />
              {folderBox("Folder, to make a new code for one that is there (optional)", false)}
            </>
          )}
          {action === "list" && (
            <Choice
              chosen={typed.sizes}
              onChange={(sizes) => setTyped({ ...typed, sizes })}
              disabled={isWriting}
              note="It lists every file, which is a request for each thousand."
            >
              With the size of each file
            </Choice>
          )}
          {(action === "stop" || action === "remove") && folderBox("Folder")}
          {action === "remove" &&
            text(
              "key",
              "Public key, to remove the files of that one alone (optional)",
              "[0-9a-f]{64}",
              "64 characters from 0 to 9 and a to f",
              false,
            )}
          {shell === "powershell" && (
            <Choices legend="Where will you run them?" one>
              <Choice chosen={!inCloudShell} onChange={() => setInCloudShell(false)} disabled={isWriting}>
                In PowerShell, on this computer
              </Choice>
              <Choice chosen={inCloudShell} onChange={() => setInCloudShell(true)} disabled={isWriting}>
                In CloudShell, in Amazon&rsquo;s pages
              </Choice>
            </Choices>
          )}
          <ErrorText error={lines.error} />
          <Actions>
            <Act type="submit" busy={isWriting}>
              Show the commands
            </Act>
            <Act onClick={onBack} disabled={isWriting}>
              Sign in instead
            </Act>
          </Actions>
        </form>
      )}
      {asking !== undefined && (
        <Dialog title="Show the commands that remove them?" onClose={lines.no}>
          <p>{asking.question}</p>
          <Actions>
            <Act onClick={lines.no} ref={(button) => button?.setAttribute("autofocus", "")}>
              Cancel
            </Act>
            <Button onClick={() => void lines.yes()}>Show them</Button>
          </Actions>
        </Dialog>
      )}
    </>
  );
}

/** The lines, and a button that copies them. */
function Lines({ commands }: { commands: readonly string[] }) {
  const text = commands.join("\n");
  const { result, copy } = useCopy(text);
  return (
    <>
      <p>
        Paste them into a terminal where Amazon&rsquo;s tool is signed in, or into CloudShell in Amazon&rsquo;s pages,
        which needs nothing installed.
      </p>
      <pre>{text}</pre>
      <Actions>
        <Act onClick={copy}>Copy the commands</Act>
      </Actions>
      <Notice kind={result === "failed" ? "failed" : "done"}>
        {result === "copied" && "Copied. Paste them into a terminal."}
        {result === "failed" && "The browser did not allow the copy. Select the commands above and copy them."}
      </Notice>
    </>
  );
}

const EMPTY = { keyId: "", secret: "" };

/** Takes the key that the last of the lines printed. */
function KeyForm(props: {
  folder: string;
  isTrying: boolean;
  makeCode: (keyId: string, secret: string) => Promise<boolean>;
}) {
  const { folder, isTrying, makeCode } = props;
  const [typed, setTyped] = useState(EMPTY);
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const boxFor = (name: keyof typeof EMPTY) => ({
    value: typed[name],
    onChange: (value: string) => setTyped({ ...typed, [name]: value }),
    readOnly: isTrying,
  });
  return (
    <form
      ref={form}
      aria-label="Make the code"
      onSubmit={(e) => {
        e.preventDefault();
        void makeCode(typed.keyId, typed.secret).then((works) => {
          if (works) return;
          setTyped(EMPTY);
          moveFocus(form.current, box.current);
        });
      }}
    >
      <p>
        The last command prints a key id and a secret for the folder <code>{folder}</code>. Give them here, and nntp2
        tries them and makes the code.
      </p>
      <SecretBox label="AccessKeyId" box={box} {...boxFor("keyId")} />
      <SecretBox label="SecretAccessKey" {...boxFor("secret")} />
      <Actions>
        <Button
          type="submit"
          busy={isTrying}
          waiting="Trying the key…"
          disabled={typed.keyId === "" || typed.secret === ""}
        >
          Make the code
        </Button>
      </Actions>
    </form>
  );
}
