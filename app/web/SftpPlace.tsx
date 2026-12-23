/** The answer "A web server, with SFTP" to where the posts are kept, as the first step of setting up and a move ask for it. */
import { useState } from "react";
import type { InitRequest } from "./api.ts";
import { useInit } from "./queries.ts";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";

/** What was typed in the boxes. */
export interface SftpValue {
  readonly location: string;
  readonly host: string;
  readonly port: string;
  readonly user: string;
  readonly folder: string;
}

export const NO_SFTP: SftpValue = { location: "", host: "", port: "", user: "", folder: "" };

/** What `repository init` and `repository move` are given for `value`. */
export function sftpRequest(value: SftpValue): InitRequest {
  const port = value.port.trim();
  return {
    location: value.location.trim(),
    host: value.host.trim(),
    user: value.user.trim(),
    folder: value.folder.trim(),
    ...(port === "" ? {} : { port }),
  };
}

/** The boxes, for someone with ordinary web hosting that takes their SSH key. */
export function SftpFields({ value, onChange }: { value: SftpValue; onChange: (value: SftpValue) => void }) {
  const text = (name: keyof SftpValue, label: string, placeholder: string, required = true) => (
    <Field label={label}>
      {(control) => (
        <input
          {...control}
          value={value[name]}
          onChange={(e) => onChange({ ...value, [name]: e.target.value })}
          placeholder={placeholder}
          required={required}
          {...(name === "port" ? { inputMode: "numeric" as const } : {})}
        />
      )}
    </Field>
  );
  return (
    <>
      {text("location", "Address people read you at", "files+https://<your website>/nntp2/")}
      <Hint>
        It starts with <code>files+https://</code>, and is the address at which your website shows the folder below.
      </Hint>
      {text("host", "Host", "ssh.example.com")}
      {text("port", "Port (optional)", "22", false)}
      {text("user", "User", "<your user on the server>")}
      {text("folder", "Folder on the server", "example.com/nntp2")}
      <Hint>
        The folder your website serves, from the folder you are in when you sign in, or from <code>/</code>. It is made
        when it is not there. Your SSH key signs in, and this page never asks for a password. Connect once yourself with{" "}
        <code>ssh &lt;user&gt;@&lt;host&gt;</code> first, and check the key it shows with your host: nntp2 never accepts
        the key of a server.
      </Hint>
    </>
  );
}

/** The form of the first step of setting up. `id` ties the box for the handle to it. */
export function SftpPlace({ id, hidden }: { readonly id: string; readonly hidden: boolean }) {
  const [value, setValue] = useState(NO_SFTP);
  const init = useInit();
  return (
    <div hidden={hidden}>
      <p>
        Your posts are kept on this computer, and copied as plain files to a folder of your website with SFTP. You need
        no other account.
      </p>
      <form
        id={id}
        onSubmit={(e) => {
          e.preventDefault();
          init.mutate(sftpRequest(value));
        }}
      >
        <SftpFields value={value} onChange={setValue} />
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
