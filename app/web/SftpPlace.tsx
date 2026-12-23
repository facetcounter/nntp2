/** The answer "A web server, with SFTP" to where the posts are kept. */
import { useState } from "react";
import { useInit } from "./queries.ts";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { ErrorText } from "./ui/ErrorText.tsx";
import { Field } from "./ui/Field.tsx";
import { Hint } from "./ui/Hint.tsx";

/** For someone with ordinary web hosting, which takes their SSH key. `id` ties the box for the handle to the form. */
export function SftpPlace({ id, hidden }: { readonly id: string; readonly hidden: boolean }) {
  const [given, setGiven] = useState({ location: "", host: "", port: "", user: "", folder: "" });
  const init = useInit();
  const text = (name: keyof typeof given, label: string, placeholder: string, required = true) => (
    <Field label={label}>
      {(control) => (
        <input
          {...control}
          value={given[name]}
          onChange={(e) => setGiven((g) => ({ ...g, [name]: e.target.value }))}
          placeholder={placeholder}
          required={required}
          {...(name === "port" ? { inputMode: "numeric" as const } : {})}
        />
      )}
    </Field>
  );
  return (
    <div hidden={hidden}>
      <p>
        Your posts are kept on this computer, and copied as plain files to a folder of your website with SFTP. Your SSH
        key signs in, and you need no other account. This page never asks for a password.
      </p>
      <form
        id={id}
        onSubmit={(e) => {
          e.preventDefault();
          const port = given.port.trim();
          init.mutate({
            location: given.location.trim(),
            host: given.host.trim(),
            user: given.user.trim(),
            folder: given.folder.trim(),
            ...(port === "" ? {} : { port }),
          });
        }}
      >
        {text("location", "Address people read you at", "files+https://<your website>/nntp2/")}
        <Hint>
          It starts with <code>files+https://</code>, and is the address at which your website shows the folder below.
        </Hint>
        {text("host", "Host", "ssh.example.com")}
        {text("port", "Port (optional)", "22", false)}
        {text("user", "User", "<your user on the server>")}
        {text("folder", "Folder on the server", "example.com/nntp2")}
        <Hint>
          The folder your website serves, from the folder you are in when you sign in, or from <code>/</code>. It is
          made when it is not there. Connect once yourself with <code>ssh &lt;user&gt;@&lt;host&gt;</code> first, and
          check the key it shows with your host: nntp2 never accepts the key of a server.
        </Hint>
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
