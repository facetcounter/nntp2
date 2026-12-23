/** The profile page: who you are, and before that the steps that set you up. */
import { useId, useState } from "react";
import { formatConnectionLine } from "../../src/connectionline.ts";
import { separateAddresses } from "../../src/githubaddress.ts";
import { PROFILE_PUBLIC } from "../../src/privacy.ts";
import { HANDLE } from "../../src/profile.ts";
import type { Shell } from "../../src/shell.ts";
import type { Status as You } from "../types.ts";
import { cloneByHand, copyKey, removeProfiles } from "./commands.ts";
import { Encryption } from "./Encryption.tsx";
import { usePanelFocus } from "./focus.ts";
import {
  useCreateRepository,
  useInit,
  useKeygen,
  useProfilePublish,
  usePublishProfile,
  useSetProfile,
  useStatus,
} from "./queries.ts";
import { Place } from "./Place.tsx";
import { useCopy } from "./useCopy.ts";
import { Upgrade } from "./Upgrade.tsx";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Choice, Choices } from "./ui/Choices.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";
import { KeyValue, Pair } from "./ui/KeyValue.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Section } from "./ui/Section.tsx";
import { Status } from "./ui/Status.tsx";
import { Time } from "./ui/Time.tsx";

/** Your profile, and the form that changes it. */
export function Profile({ status }: { status: You }) {
  const profile = status.profile!;
  const [editing, setEditing] = useState(false);
  const close = () => setEditing(false);
  const { opener, box } = usePanelFocus<HTMLInputElement>(editing);
  return (
    <>
      <OtherProfiles status={status} />
      <Upgrade />
      <Encryption status={status} />
      <Section
        label={editing ? "Edit your profile" : (profile.handle ?? "(no handle)")}
        actions={
          !editing && (
            <Act ref={opener} onClick={() => setEditing(true)}>
              Edit
            </Act>
          )
        }
      >
        {editing ? (
          <ProfileForm handle={profile.handle} bio={profile.bio} onClose={close} box={box} />
        ) : (
          <>
            {profile.bio && <p>{profile.bio}</p>}
            <KeyValue>
              <Pair name="Public key">
                <code>{profile.publicKey}</code>
              </Pair>
              <Pair name="Profile signed">
                <Time at={profile.updated} />
              </Pair>
              <Pair name="Content repository">
                <code>{status.meDir}</code>
              </Pair>
            </KeyValue>
            <CopyMyInfo status={status} />
          </>
        )}
      </Section>
      <Place status={status} />
    </>
  );
}

/**
 * Warns that the content repository has someone else's profile in it too, so
 * no one can connect to it, with the commands that take it out. A publish
 * commits only the user's own tree, so it cannot do this.
 */
function OtherProfiles({ status }: { status: You }) {
  const { otherProfiles = [], meDir, shell } = status;
  const { publicKey, handle } = status.profile!;
  // Commits as a publish does, so that git's own name and email are not published.
  const commands = removeProfiles(meDir, otherProfiles, { name: handle ?? publicKey.slice(0, 16), publicKey }, shell);
  const { result, copy } = useCopy(commands);
  if (otherProfiles.length === 0) return null;
  return (
    <Section label="No one can add you as a connection" role="status" aria-label="More than one profile">
      <Status kind="waits">
        A content repository holds one user, and yours has a profile for another public key as well as your own.
      </Status>
      <p>Your public key is the one on this page. Your repository also has a profile for:</p>
      <ul>
        {otherProfiles.map((key) => (
          <li key={key}>
            <code>{key}</code>
          </li>
        ))}
      </ul>
      <p>
        These commands remove it. "Publish" does not. First check that there is nothing in it that you want to keep.
        Copies may remain, in git's history and with anyone who fetched from you.
      </p>
      <pre>{commands}</pre>
      <Actions>
        <Act onClick={copy}>Copy the commands</Act>
        <CheckAgain />
      </Actions>
      {result === "copied" && <Status kind="done">Copied. Paste them into a terminal.</Status>}
      {result === "failed" && (
        <Status kind="failed">The browser did not allow the copy. Select the commands above and copy them.</Status>
      )}
    </Section>
  );
}

/**
 * A button that copies the `connection` line for you, as it will stand in the
 * profile of someone who adds you.
 */
function CopyMyInfo({ status }: { status: You }) {
  const { location, unreadableOrigin } = status;
  const { publicKey, handle } = status.profile!;
  const line =
    location === undefined
      ? ""
      : formatConnectionLine({
          publicKey,
          type: "pull",
          location,
          ...(handle === undefined ? {} : { handle }),
          others: [],
        });
  const { result, copy } = useCopy(line);
  if (unreadableOrigin !== undefined)
    return <NoPublicAddress meDir={status.meDir} origin={unreadableOrigin} shell={status.shell} />;
  if (location === undefined) {
    return (
      <Hint>
        Your content repository has no <code>origin</code>, so no one can add you as a connection yet.
      </Hint>
    );
  }
  return (
    <Actions>
      <Act onClick={copy}>Copy my connection info</Act>
      <Notice kind={result === "failed" ? "failed" : "done"}>
        {result === "copied" &&
          'Copied. Send it to someone who wants to read you. They paste it into "Add connection" in their app.'}
        {result === "failed" && (
          <>
            <p>The browser did not allow the copy. This is the line to send:</p>
            <pre>{line}</pre>
          </>
        )}
      </Notice>
    </Actions>
  );
}

/** Stands in for your connection info when nobody can be told where to read you, with the commands that put it right. */
function NoPublicAddress({ meDir, origin, shell }: { meDir: string; origin: string; shell: Shell }) {
  return (
    <>
      <Status kind="waits">
        No one can add you as a connection yet. People read you over HTTPS, and your content repository only has an SSH
        address.
      </Status>
      <p>
        These commands keep that one for publishing, and give people the other. Put in the HTTPS address yourself: your
        git host shows it beside the SSH one.
      </p>
      <pre>{separateAddresses(meDir, origin, shell)}</pre>
      <CheckAgain />
    </>
  );
}

/** The first setup step that is not done yet. */
export function Setup({ status }: { status: You }) {
  // From the first step to the last. After a reload the name of the repository may say it.
  const [handle, setHandle] = useState("");
  if (status.stage === "no-repo") return <NoRepo status={status} handle={handle} onHandle={setHandle} />;
  if (status.stage === "no-key") return <NoKey status={status} />;
  if (status.stage === "not-published") return <NotPublished status={status} />;
  return (
    <Section label="Make your profile">
      <Steps at={2} />
      <ProfileForm handle={HANDLE.test(handle.trim()) ? handle.trim() : handleIn(status.location)} />
    </Section>
  );
}

/** The last step, for a profile that is made and has not reached the host, with why the last try failed. */
function NotPublished({ status }: { status: You }) {
  const publish = usePublishProfile();
  const { running, error } = useProfilePublish();
  return (
    <Section label="Publish your profile">
      <Steps at={2} />
      <p>
        Your profile is saved on this computer, as <strong>{status.profile!.handle ?? "(no handle)"}</strong>. Once it
        is published people can find you, and you can write.
      </p>
      <ErrorText error={error} />
      <Hint>{PROFILE_PUBLIC}</Hint>
      <Actions>
        <Button disabled={running} onClick={() => publish.mutate()}>
          {running ? "Publishing…" : "Publish your profile"}
        </Button>
      </Actions>
    </Section>
  );
}

function Steps({ at }: { at: number }) {
  const names = ["Handle and repository", "Key", "Profile"];
  return (
    <ol className="steps">
      {names.map((n, i) => (
        <li key={n} className={i < at ? "done" : undefined} aria-current={i === at ? "step" : undefined}>
          {n}
        </li>
      ))}
    </ol>
  );
}

const PLACES = [
  ["github", "GitHub"],
  ["codeberg", "Codeberg"],
  ["own", "A git repository you made yourself"],
  ["static", "A bucket or a web server"],
] as const;
type PlaceKind = (typeof PLACES)[number][0];

/**
 * Asks for a handle and where the posts are kept. A new kind of place is one
 * more answer. The form of each stays in the page while another is chosen, so
 * that nothing typed is lost.
 */
function NoRepo(props: { status: You; handle: string; onHandle: (handle: string) => void }) {
  const { status, handle, onHandle } = props;
  const [kind, setKind] = useState<PlaceKind>("github");
  const id = useId();
  const form = (of: PlaceKind) => ({ id: `${id}-${of}`, hidden: kind !== of });
  return (
    <Section label="Choose a handle">
      <Steps at={0} />
      <p>Your handle is the name people see on your posts.</p>
      {/* Only the repository that the app makes is named after it. The other answers can do without. */}
      <HandleField
        value={handle}
        onChange={onHandle}
        form={form(kind).id}
        required={kind === "github" || kind === "codeberg"}
      />
      <Choices legend="Where should your posts be kept?" one>
        {PLACES.map(([of, name]) => (
          <Choice key={of} chosen={kind === of} onChange={() => setKind(of)}>
            {name}
          </Choice>
        ))}
      </Choices>
      {/* One form for both hosts, which has nothing typed in it to keep. */}
      <OnHost
        key={kind === "codeberg" ? "codeberg" : "github"}
        {...form(kind === "codeberg" ? "codeberg" : "github")}
        handle={handle}
        host={kind === "codeberg" ? "codeberg.org" : "github.com"}
      />
      <OwnRepository {...form("own")} status={status} />
      <StaticPlace {...form("static")} />
    </Section>
  );
}

/** What the form of each answer is given: `id` ties the box for the handle to it. */
interface PlaceForm {
  readonly id: string;
  readonly hidden: boolean;
}

/** Makes a repository on GitHub or on Codeberg, named after the handle. */
function OnHost({ id, hidden, handle, host }: PlaceForm & { handle: string; host: "github.com" | "codeberg.org" }) {
  const create = useCreateRepository();
  const name = host === "github.com" ? "GitHub" : "Codeberg";
  return (
    <form
      id={id}
      hidden={hidden}
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate({ name: repositoryName(handle.trim()), host });
      }}
    >
      <p>
        Your posts are kept in a public repository of your own on {name}, which is where people read them from. This
        makes it for you, in the account{" "}
        {host === "github.com" ? "this computer is signed in to" : "of the token in .env"}:{" "}
        <code>{repositoryName(handle.trim() || "<handle>")}</code>. If you have one by that name already, it is used.
      </p>
      <Hint>
        The two names do not have to match, and neither has to match your {name} account. You can change your handle at
        any time, and the repository keeps the name it has.
      </Hint>
      {host !== "github.com" && (
        <Hint>
          It needs a token for {name} in <code>.env</code>, as <code>NNTP2_HOST_TOKENS={host}=&lt;token&gt;</code>.{" "}
          <code>.env.example</code> says how to make one. Publishing then uses it, or an SSH key you added there.
        </Hint>
      )}
      <ErrorText error={create.error} />
      <Actions>
        <Button type="submit" disabled={create.isPending}>
          {create.isPending ? "Making it…" : "Make my repository"}
        </Button>
      </Actions>
    </form>
  );
}

/** For a repository that the user made, on GitHub or anywhere else. */
function OwnRepository({ id, hidden, status }: PlaceForm & { status: You }) {
  const [location, setLocation] = useState("");
  const [push, setPush] = useState("");
  const init = useInit();
  return (
    <div hidden={hidden}>
      <p>
        It can have any name and be on any git host. It has to be public, and empty or already holding your nntp2
        content.
      </p>
      <Hint>
        Publishing needs git on this computer to be signed in there. For GitHub that is SSH, <code>gh auth login</code>,
        or a token in <code>.env</code>. <code>.env.example</code> says how to make one.
      </Hint>
      <form
        id={id}
        onSubmit={(e) => {
          e.preventDefault();
          init.mutate({ location, ...(push.trim() ? { push } : {}) });
        }}
      >
        <Field label="Git URL">
          {(control) => (
            <input
              {...control}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="https://github.com/<account>/<repository>.git"
              required
            />
          )}
        </Field>
        <Field label="Address to push to, if it is another one (optional)">
          {(control) => (
            <input
              {...control}
              value={push}
              onChange={(e) => setPush(e.target.value)}
              placeholder="git@github.com:<account>/<repository>.git"
            />
          )}
        </Field>
        <Hint>
          People read you at the first address, over HTTPS and with no sign-in. The second is for publishing from this
          computer, such as with an SSH key, and nobody else sees it.
        </Hint>
        <ErrorText error={init.error} />
        <Actions>
          <Button type="submit" disabled={init.isPending}>
            {init.isPending ? "Cloning…" : "Clone"}
          </Button>
        </Actions>
      </form>
      <Section label="Or clone it yourself" level={3}>
        <pre>{cloneByHand(status.meDir, status.shell)}</pre>
        <CheckAgain />
      </Section>
    </div>
  );
}

/** For someone who publishes to a bucket or to a folder that a web server gives out, with no git host. */
function StaticPlace({ id, hidden }: PlaceForm) {
  const [location, setLocation] = useState("");
  const [kind, setKind] = useState<"bucket" | "folder">("bucket");
  const [bucket, setBucket] = useState({ endpoint: "", region: "", bucket: "", prefix: "" });
  const [publicRead, setPublicRead] = useState(false);
  const [directory, setDirectory] = useState("");
  const init = useInit();
  const text = (label: string, value: string, set: (v: string) => void, placeholder: string, required = true) => (
    <Field label={label}>
      {(control) => (
        <input
          {...control}
          value={value}
          onChange={(e) => set(e.target.value)}
          placeholder={placeholder}
          required={required}
        />
      )}
    </Field>
  );
  const of = (name: keyof typeof bucket) => (v: string) => setBucket((b) => ({ ...b, [name]: v }));
  return (
    <div hidden={hidden}>
      <p>
        Your posts are kept on this computer, and copied as plain files to a bucket or to a folder that a web server
        gives out. You need no account on a git host. Make the place public first, as the README says under
        &ldquo;Publishing to a static host&rdquo;.
      </p>
      <form
        id={id}
        onSubmit={(e) => {
          e.preventDefault();
          const where =
            kind === "folder"
              ? { directory: directory.trim() }
              : {
                  endpoint: bucket.endpoint.trim(),
                  region: bucket.region.trim(),
                  bucket: bucket.bucket.trim(),
                  ...(bucket.prefix.trim() === "" ? {} : { prefix: bucket.prefix.trim() }),
                  ...(publicRead ? { publicRead } : {}),
                };
          init.mutate({ location: location.trim(), ...where });
        }}
      >
        {text("Address people read you at", location, setLocation, "files+https://<address>/")}
        <Hint>
          It starts with <code>files+https://</code>, and is the address of the place your files are served from, with a
          CDN in front of it if you have one.
        </Hint>
        <Choices legend="Where your files are put" one>
          {(["bucket", "folder"] as const).map((k) => (
            <Choice key={k} chosen={kind === k} onChange={() => setKind(k)}>
              {k === "bucket" ? "A bucket, at a service that speaks the S3 protocol" : "A folder on this computer"}
            </Choice>
          ))}
        </Choices>
        {kind === "folder" ? (
          <>
            {text("Folder", directory, setDirectory, "/srv/www/nntp2")}
            <Hint>
              The whole path of a folder that is there already. It cannot be your content repository, or in it.
            </Hint>
          </>
        ) : (
          <>
            {text("Endpoint", bucket.endpoint, of("endpoint"), "https://<service address>")}
            {text("Region", bucket.region, of("region"), "auto")}
            {text("Bucket", bucket.bucket, of("bucket"), "<bucket>")}
            {text("Path in the bucket (optional)", bucket.prefix, of("prefix"), "nntp2/", false)}
            <Choice chosen={publicRead} onChange={setPublicRead}>
              Make each file public as it is put there, for a service that cannot make a whole bucket public
            </Choice>
            <Hint>
              The key for the bucket goes in <code>.env</code>, as <code>NNTP2_S3_KEY_ID</code> and{" "}
              <code>NNTP2_S3_SECRET</code>. <code>.env.example</code> says what it must be allowed to do. This page
              never asks for it.
            </Hint>
          </>
        )}
        <ErrorText error={init.error} />
        <Actions>
          <Button type="submit" disabled={init.isPending}>
            {init.isPending ? "Setting up…" : "Set up"}
          </Button>
        </Actions>
      </form>
    </div>
  );
}

const HANDLE_RULE =
  "Use 1 to 64 letters, digits, dots, underscores or hyphens, with no spaces, starting with a letter or a digit.";

function HandleField(props: {
  value: string;
  onChange: (value: string) => void;
  box?: React.Ref<HTMLInputElement> | undefined;
  /** The id of the form it is sent with, when that is not the one around it. */
  form?: string;
  required?: boolean;
}) {
  const { value, onChange, box, form, required = true } = props;
  return (
    <Field label="Handle">
      {(control) => (
        <input
          {...control}
          ref={box}
          form={form}
          value={value}
          onChange={(e) => {
            const ok = e.target.value === "" || HANDLE.test(e.target.value.trim());
            // The browser shows this, and sends nothing, until it is put right.
            e.target.setCustomValidity(ok ? "" : HANDLE_RULE);
            onChange(e.target.value);
          }}
          placeholder="enter name here"
          required={required}
        />
      )}
    </Field>
  );
}

/** Looks at the disk again, after the user did a step by hand. */
function CheckAgain() {
  const { refetch, isFetching } = useStatus();
  return (
    <Act onClick={() => void refetch()} disabled={isFetching}>
      Check again
    </Act>
  );
}

function NoKey({ status }: { status: You }) {
  const keygen = useKeygen();
  return (
    <Section label="Set up your key">
      <Steps at={1} />
      <p>
        Your key is your identity. There is no account and no password reset: if the key is lost, the identity is lost
        with it.
      </p>
      <div className="choices">
        <Section label="Create a new identity" level={3}>
          <p>Makes a new key in your content repository. Git is set to ignore it, so it is never published.</p>
          <ErrorText error={keygen.error} />
          <Button onClick={() => keygen.mutate()} disabled={keygen.isPending}>
            {keygen.isPending ? "Making it…" : "Create a new identity"}
          </Button>
        </Section>
        <Section label="I already have a key" level={3}>
          <p>Copy your backed-up key file into place, then check again. The key never passes through this page.</p>
          <pre>{copyKey(status.keyFile, status.shell)}</pre>
          <CheckAgain />
        </Section>
      </div>
    </Section>
  );
}

/**
 * The form for your handle and bio. `onClose`, once there is a profile to go
 * back to, adds "Cancel". `box` is given the first box, for the focus.
 */
function ProfileForm(props: {
  handle?: string | undefined;
  bio?: string;
  onClose?: () => void;
  box?: React.Ref<HTMLInputElement>;
}) {
  const { onClose } = props;
  const [handle, setHandle] = useState(props.handle ?? "");
  const [bio, setBio] = useState(props.bio ?? "");
  const save = useSetProfile();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ handle: handle.trim(), bio }, { onSuccess: () => onClose?.() });
      }}
    >
      <HandleField value={handle} onChange={setHandle} box={props.box} />
      <Hint>
        The name people see on your posts. It proves nothing: anyone can pick any handle. Your repository does not have
        to be named after it, and keeps its name when you change it.
      </Hint>
      <Field label="About you">
        {(control) => <textarea {...control} value={bio} onChange={(e) => setBio(e.target.value)} rows={3} />}
      </Field>
      <Hint>{PROFILE_PUBLIC}</Hint>
      <ErrorText error={save.error} />
      <Actions>
        <Button type="submit" disabled={save.isPending}>
          Save and publish
        </Button>
        {onClose && <Act onClick={onClose}>Cancel</Act>}
      </Actions>
    </form>
  );
}

/** What a repository for someone with this handle is called, by convention. */
const REPOSITORY = "-nntp2";
export const repositoryName = (handle: string) => `${handle}${REPOSITORY}`;

/** The handle that the repository at `location` is named after, if its name says one. */
export function handleIn(location: string | undefined): string | undefined {
  const name = /([^/:]+?)(?:\.git)?\/*$/.exec(location ?? "")?.[1];
  if (name === undefined || !name.endsWith(REPOSITORY)) return undefined;
  const handle = name.slice(0, -REPOSITORY.length);
  return HANDLE.test(handle) ? handle : undefined;
}
