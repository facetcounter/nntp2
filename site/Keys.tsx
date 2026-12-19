/**
 * The second picture on the entry page: you make a key pair, you sign, and
 * anyone checks. It shows that an identity needs no server to vouch for it.
 */
import { useEffect, useId, useState } from "react";
import { type Identity, newIdentity } from "../src/keys.ts";
import { shortKey } from "./common.tsx";
import { check, sign, type Signed } from "./signing.ts";

export function Keys() {
  const [identity, setIdentity] = useState<Identity>();
  const [words, setWords] = useState("Lunch on Friday?");
  const [signed, setSigned] = useState<Signed>();
  const [copy, setCopy] = useState("");
  const [good, setGood] = useState(true);
  const [error, setError] = useState(false);
  const wordsId = useId();
  const copyId = useId();

  const make = (): void => void newIdentity().then(setIdentity, () => setError(true));
  // WebCrypto is outside React: the first key pair is made when the picture appears.
  useEffect(make, []);

  // Signs on every change. A fresh signature sends a fresh copy to the reader.
  useEffect(() => {
    if (identity === undefined) return;
    let current = true;
    void sign(identity, words).then((made) => {
      if (!current) return;
      setSigned(made);
      setCopy(made.words);
    });
    return () => {
      current = false;
    };
  }, [identity, words]);

  useEffect(() => {
    if (signed === undefined) return;
    let current = true;
    void check(signed, copy).then((ok) => current && setGood(ok));
    return () => {
      current = false;
    };
  }, [signed, copy]);

  if (error) {
    return (
      <p role="alert">
        This browser cannot make the kind of key nntp2 uses, Ed25519. A current version of Chrome, Edge, Firefox or
        Safari can.
      </p>
    );
  }
  if (identity === undefined || signed === undefined) return <p role="status">Making a key pair…</p>;
  return (
    <ol className="proof">
      <li className="card">
        <h3>You make two keys</h3>
        <p>Your own machine makes them. There is no sign-up, and nobody to ask.</p>
        <p className="half secret">
          <b>Private key</b> <span className="key secret">{shortKey(identity.secret)}</span>
          <span>You keep it. It signs.</span>
        </p>
        <p className="half public">
          <b>Public key</b> <span className="key">{shortKey(identity.publicKey)}</span>
          <span>You give it to everyone. It is who you are.</span>
        </p>
        <button type="button" className="secondary" onClick={make}>
          Make a different pair
        </button>
      </li>
      <li className="card">
        <h3>You sign each file</h3>
        <p>Your private key and your exact words make a signature. Nobody without the private key can make it.</p>
        <label htmlFor={wordsId}>Your words</label>
        <input id={wordsId} value={words} onChange={(e) => setWords(e.target.value)} maxLength={80} />
        <p className="stamp">
          signed by <span className="key">{shortKey(identity.publicKey)}</span>
          <br />
          signature <span className="key secret">{shortKey(signed.signature)}</span>
        </p>
      </li>
      <li className="card">
        <h3>Anyone can check it</h3>
        <p>A reader needs the file and nothing else. Play a dishonest server: change the copy.</p>
        <label htmlFor={copyId}>The copy a reader gets</label>
        <input id={copyId} value={copy} onChange={(e) => setCopy(e.target.value)} maxLength={80} />
        <p className={good ? "verdict good" : "verdict bad"} role="status">
          {good
            ? `✓ ${shortKey(identity.publicKey)} wrote exactly this. No server was asked.`
            : "✗ The signature does not match these words. The reader leaves the file out."}
        </p>
      </li>
    </ol>
  );
}
