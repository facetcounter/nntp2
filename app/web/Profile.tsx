/** The profile page: who you are, and before that the steps that set you up. */
import { useState } from "react";
import { formatConnectionLine } from "../../src/connectionline.ts";
import { separateAddresses } from "../../src/githubaddress.ts";
import { PROFILE_PUBLIC } from "../../src/privacy.ts";
import { HANDLE } from "../../src/profile.ts";
import type { Status } from "../types.ts";
import { ErrorText, when } from "./common.tsx";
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
import { PAGES } from "./usePage.ts";
import { Upgrade } from "./Upgrade.tsx";

/** Your profile, and the form that changes it. */
export function Profile({ status }: { status: Status }) {
  const profile = status.profile!;
  const [editing, setEditing] = useState(false);
  const close = () => setEditing(false);
  const { opener, box } = usePanelFocus<HTMLInputElement>(editing);
  return (
    <>
      <p className="small">
        <a href={PAGES.feed}>Back to the feed</a>
      </p>
      <OtherProfiles status={status} />
      <Upgrade />
      <Encryption status={status} />
      <section className="card">
        {editing ? (
          <>
            <h2>Edit your profile</h2>
            <ProfileForm handle={profile.handle} bio={profile.bio} onClose={close} box={box} />
          </>
        ) : (
          <>
            <div className="row spread">
              <h2>{profile.handle ?? "(no handle)"}</h2>
              <button ref={opener} className="secondary" onClick={() => setEditing(true)}>
                Edit
              </button>
            </div>
            {profile.bio && <p>{profile.bio}</p>}
            <dl className="small">
              <dt>Public key</dt>
              <dd>
                <code>{profile.publicKey}</code>
              </dd>
              <dt>Profile signed</dt>
              <dd>{when(profile.updated)}</dd>
              <dt>Content repository</dt>
              <dd>
                <code>{status.meDir}</code>
              </dd>
            </dl>
            <CopyMyInfo status={status} />
          </>
        )}
      </section>
      <Place status={status} />
    </>
  );
}

/**
 * Warns that the content repository has someone else's profile in it too, so
 * no one can connect to it, with the commands that take it out. A publish
 * commits only the user's own tree, so it cannot do this.
 */
function OtherProfiles({ status }: { status: Status }) {
  const { otherProfiles = [], meDir } = status;
  const { publicKey, handle } = status.profile!;
  // Commits as a publish does, so that git's own name and email are not published.
  const author = `-c user.name=${handle ?? publicKey.slice(0, 16)} -c user.email=${publicKey}@nntp2.invalid`;
  const commands = `cd ${meDir}\ngit rm -r ${otherProfiles.join(" ")}\ngit ${author} commit -m "Remove other profiles"\ngit push`;
  const { result, copy } = useCopy(commands);
  if (otherProfiles.length === 0) return null;
  return (
    <section className="card" role="status" aria-label="More than one profile">
      <h2>No one can add you as a connection</h2>
      <p className="warning">
        A content repository holds one user, and yours has a profile for another public key as well as your own.
      </p>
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
      <div className="row">
        <button className="secondary" onClick={copy}>
          Copy the commands
        </button>
        <CheckAgain />
      </div>
      {result === "copied" && <p className="muted small">Copied. Paste them into a terminal.</p>}
      {result === "failed" && (
        <p className="small">The browser did not allow the copy. Select the commands above and copy them.</p>
      )}
    </section>
  );
}

/**
 * A button that copies the `connection` line for you, as it will stand in the
 * profile of someone who adds you.
 */
function CopyMyInfo({ status }: { status: Status }) {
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
  if (unreadableOrigin !== undefined) return <NoPublicAddress meDir={status.meDir} origin={unreadableOrigin} />;
  if (location === undefined) {
    return (
      <p className="muted small">
        Your content repository has no <code>origin</code>, so no one can add you as a connection yet.
      </p>
    );
  }
  return (
    <div className="copy-info">
      <button className="secondary small" onClick={copy}>
        Copy my connection info
      </button>
      <div role="status" className="small">
        {result === "copied" && (
          <p className="muted">
            Copied. Send it to someone who wants to read you. They paste it into "Add connection" in their app.
          </p>
        )}
        {result === "failed" && (
          <>
            <p>The browser did not allow the copy. This is the line to send:</p>
            <pre>{line}</pre>
          </>
        )}
      </div>
    </div>
  );
}

/** Stands in for your connection info when nobody can be told where to read you, with the commands that put it right. */
function NoPublicAddress({ meDir, origin }: { meDir: string; origin: string }) {
  return (
    <>
      <p className="warning">
        No one can add you as a connection yet. People read you over HTTPS, and your content repository only has an SSH
        address.
      </p>
      <p className="small">
        These commands keep that one for publishing, and give people the other. Put in the HTTPS address yourself: your
        git host shows it beside the SSH one.
      </p>
      <pre>{separateAddresses(meDir, origin)}</pre>
      <CheckAgain />
    </>
  );
}

/** The first setup step that is not done yet. */
export function Setup({ status }: { status: Status }) {
  if (status.stage === "no-repo") return <NoRepo status={status} />;
  if (status.stage === "no-key") return <NoKey status={status} />;
  if (status.stage === "not-published") return <NotPublished status={status} />;
  return (
    <section className="card">
      <Steps at={2} />
      <h2>Make your profile</h2>
      <ProfileForm handle={handleIn(status.location)} />
    </section>
  );
}

/** The last step, for a profile that is made and has not reached the host, with why the last try failed. */
function NotPublished({ status }: { status: Status }) {
  const publish = usePublishProfile();
  const { running, error } = useProfilePublish();
  return (
    <section className="card">
      <Steps at={2} />
      <h2>Publish your profile</h2>
      <p>
        Your profile is saved on this computer, as <strong>{status.profile!.handle ?? "(no handle)"}</strong>. Once it
        is published people can find you, and you can write.
      </p>
      <ErrorText error={error} />
      <p className="muted small">{PROFILE_PUBLIC}</p>
      <div className="row end">
        <button disabled={running} onClick={() => publish.mutate()}>
          {running ? "Publishing…" : "Publish your profile"}
        </button>
      </div>
    </section>
  );
}

function Steps({ at }: { at: number }) {
  const names = ["Handle and repository", "Key", "Profile"];
  return (
    <ol className="steps">
      {names.map((n, i) => (
        <li key={n} className={i < at ? "done" : i === at ? "now" : ""}>
          {n}
        </li>
      ))}
    </ol>
  );
}

/** Asks for a handle, and makes a repository named after it. */
function NoRepo({ status }: { status: Status }) {
  const [handle, setHandle] = useState("");
  const create = useCreateRepository();
  return (
    <>
      <section className="card">
        <Steps at={0} />
        <h2>Choose a handle</h2>
        <p>Your handle is the name people see on your posts.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(repositoryName(handle.trim()));
          }}
        >
          <HandleField value={handle} onChange={setHandle} />
          <p>
            Your posts are kept in a public repository of your own on GitHub, which is where people read them from. This
            makes it for you, in the account this computer is signed in to:{" "}
            <code>{repositoryName(handle.trim() || "<handle>")}</code>. If you have one by that name already, it is
            used.
          </p>
          <p className="muted small">
            The two names do not have to match, and neither has to match your GitHub account. You can change your handle
            at any time, and the repository keeps the name it has.
          </p>
          <ErrorText error={create.error} />
          <div className="row">
            <button type="submit" disabled={create.isPending}>
              {create.isPending ? "Making it…" : "Make my repository"}
            </button>
          </div>
        </form>
      </section>
      <OwnRepository status={status} />
    </>
  );
}

/** For a repository that the user made, on GitHub or anywhere else. */
function OwnRepository({ status }: { status: Status }) {
  const [location, setLocation] = useState("");
  const [push, setPush] = useState("");
  const init = useInit();
  return (
    <details className="card">
      <summary>Use a repository you made yourself</summary>
      <p>
        It can have any name and be on any git host. It has to be public, and empty or already holding your nntp2
        content.
      </p>
      <p className="muted small">
        Publishing needs git on this computer to be signed in there. For GitHub that is SSH, <code>gh auth login</code>,
        or a token in <code>.env</code>. <code>.env.example</code> says how to make one.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          init.mutate({ location, ...(push.trim() ? { push } : {}) });
        }}
      >
        <label>
          Git URL
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="https://github.com/<account>/<repository>.git"
            required
          />
        </label>
        <label>
          Address to push to, if it is another one <span className="muted small">(optional)</span>
          <input
            value={push}
            onChange={(e) => setPush(e.target.value)}
            placeholder="git@github.com:<account>/<repository>.git"
          />
        </label>
        <p className="muted small">
          People read you at the first address, over HTTPS and with no sign-in. The second is for publishing from this
          computer, such as with an SSH key, and nobody else sees it.
        </p>
        <ErrorText error={init.error} />
        <div className="row">
          <button type="submit" disabled={init.isPending}>
            {init.isPending ? "Cloning…" : "Clone"}
          </button>
        </div>
      </form>
      <h3>Or clone it yourself</h3>
      <pre>{`cd ${parent(status.meDir)}\ngit clone <git URL> ${base(status.meDir)}`}</pre>
      <CheckAgain />
    </details>
  );
}

const HANDLE_RULE =
  "Use 1 to 64 letters, digits, dots, underscores or hyphens, with no spaces, starting with a letter or a digit.";

function HandleField(props: {
  value: string;
  onChange: (value: string) => void;
  box?: React.Ref<HTMLInputElement> | undefined;
}) {
  const { value, onChange, box } = props;
  return (
    <label>
      Handle
      <input
        ref={box}
        value={value}
        onChange={(e) => {
          const ok = e.target.value === "" || HANDLE.test(e.target.value.trim());
          // The browser shows this, and sends nothing, until it is put right.
          e.target.setCustomValidity(ok ? "" : HANDLE_RULE);
          onChange(e.target.value);
        }}
        placeholder="enter name here"
        required
      />
    </label>
  );
}

/** Looks at the disk again, after the user did a step by hand. */
function CheckAgain() {
  const { refetch, isFetching } = useStatus();
  return (
    <button className="secondary" onClick={() => void refetch()} disabled={isFetching}>
      Check again
    </button>
  );
}

function NoKey({ status }: { status: Status }) {
  const keygen = useKeygen();
  return (
    <section className="card">
      <Steps at={1} />
      <h2>Set up your key</h2>
      <p>
        Your key is your identity. There is no account and no password reset: if the key is lost, the identity is lost
        with it.
      </p>
      <div className="choices">
        <div>
          <h3>Create a new identity</h3>
          <p>Makes a new key in your content repository. Git is set to ignore it, so it is never published.</p>
          <ErrorText error={keygen.error} />
          <button onClick={() => keygen.mutate()} disabled={keygen.isPending}>
            Create a new identity
          </button>
        </div>
        <div>
          <h3>I already have a key</h3>
          <p>Copy your backed-up key file into place, then check again. The key never passes through this page.</p>
          <pre>{`cd ${parent(status.keyFile)}\ncp <your backup> ${base(status.keyFile)}\nchmod 600 ${base(status.keyFile)}`}</pre>
          <CheckAgain />
        </div>
      </div>
    </section>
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
      <p className="muted small">
        The name people see on your posts. It proves nothing: anyone can pick any handle. Your repository does not have
        to be named after it, and keeps its name when you change it.
      </p>
      <label>
        About you
        <textarea value={bio} onChange={(e) => setBio(e.target.value)} rows={3} />
      </label>
      <p className="muted small">{PROFILE_PUBLIC}</p>
      <ErrorText error={save.error} />
      <div className="row end">
        {onClose && (
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
        )}
        <button type="submit" disabled={save.isPending}>
          Save and publish
        </button>
      </div>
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

/** The directory a path is in. */
export function parent(p: string): string {
  return p.slice(0, p.lastIndexOf("/")) || "/";
}

/** The last name in a path. */
export function base(p: string): string {
  return p.slice(p.lastIndexOf("/") + 1);
}
