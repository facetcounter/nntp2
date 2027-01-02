/** Setting up hosting for guests at Backblaze: three steps, and the one key that is pasted. */
import { useLayoutEffect, useRef, useState } from "react";
import { SecretBox } from "./SignIn.tsx";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Hint } from "./ui/Hint.tsx";
import type { BackblazeHosting } from "./useGuests.ts";

const BY_HAND = "https://github.com/facetcounter/nntp2#by-hand";

/**
 * What was typed stays after a try that failed, unlike in every other form for a sign-in: Backblaze shows the key only
 * once, and a refusal for the email address or the fee sends the user away and back. It goes with the form.
 */
export function BackblazeForm({ hosting, onCancel }: { hosting: BackblazeHosting; onCancel: () => void }) {
  const { isSettingUp } = hosting;
  const [typed, setTyped] = useState({ keyId: "", secret: "" });
  const top = useRef<HTMLHeadingElement>(null);
  // The button that opened it goes. The steps come before the boxes, so the focus does too.
  useLayoutEffect(() => top.current?.focus(), []);
  return (
    <form
      aria-label="Host guests at Backblaze"
      onSubmit={(e) => {
        e.preventDefault();
        void hosting.setUpWith(typed);
      }}
    >
      <h3 ref={top} tabIndex={-1}>
        Host guests at Backblaze
      </h3>
      <ol>
        <li>
          <strong>
            Make a <Outside href="https://www.backblaze.com/sign-up/cloud-storage">Backblaze account</Outside> for this
            alone.
          </strong>{" "}
          Backblaze asks you to verify your email address, and to pay a small fee by card before it allows a public
          bucket. It credits the fee to your account.
        </li>
        <li>
          <strong>Press &ldquo;Generate New Master Application Key&rdquo;</strong> under &ldquo;
          <Outside href="https://secure.backblaze.com/app_keys.htm">Application Keys</Outside>&rdquo; there, and copy
          the two values. Backblaze shows the key only this once.
        </li>
        <li>
          <strong>Paste them here.</strong> nntp2 makes the bucket, and a key of its own that it keeps on this computer.
          It does not keep this one. A bucket that nntp2 made there before is used again, and is made public again if it
          is private.
        </li>
      </ol>
      <p>
        This key can do anything in this Backblaze account. Use an account made only for this, and if anything goes
        wrong, delete the account.
      </p>
      <p>
        A guest can fill the bucket, and you pay for it. Set a daily cap in Backblaze&rsquo;s pages, under &ldquo;Caps
        &amp; Alerts&rdquo;: without one there is no limit to what you can be charged.
      </p>
      <SecretBox
        label="keyID"
        value={typed.keyId}
        onChange={(keyId) => setTyped({ ...typed, keyId })}
        readOnly={isSettingUp}
      />
      <SecretBox
        label="applicationKey"
        value={typed.secret}
        onChange={(secret) => setTyped({ ...typed, secret })}
        readOnly={isSettingUp}
      />
      <ErrorText error={hosting.failed} />
      <Actions>
        <Button
          type="submit"
          busy={isSettingUp}
          waiting="Setting up…"
          disabled={typed.keyId === "" || typed.secret === ""}
        >
          Set up
        </Button>
        <Act onClick={onCancel} disabled={isSettingUp}>
          Cancel
        </Act>
      </Actions>
      <Hint>
        Have a bucket at Backblaze in an account that you use for other things? Make each guest&rsquo;s key yourself, as
        the README says under &ldquo;<Outside href={BY_HAND}>By hand</Outside>&rdquo;.
      </Hint>
    </form>
  );
}

/** A link that opens beside this page, so that what was typed here stays. */
const Outside = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);
