import type { Section } from "../../src/privacy.ts";
import { useStatus } from "./queries.ts";
import { useStored } from "./useStored.ts";

const KEYS: Readonly<Record<Section, string>> = {
  public: "publish-without-asking",
  private: "publish-private-without-asking",
};

/**
 * Whether "Publish" asks about public or about private changes first, and a
 * function that changes it. They are two questions, with two warnings: someone
 * who is tired of one has not yet read the other. Each choice is
 * for one identity on one branch: someone who turns it
 * off while trying things out on a branch is still asked on their real one.
 */
export function useAskBeforePublishing(about: Section): readonly [boolean, (ask: boolean) => void] {
  const { data: status } = useStatus();
  const [kept, keep] = useStored(`${KEYS[about]} ${status?.publicKey ?? ""} ${status?.branch ?? ""}`);
  return [kept === null, (ask) => keep(ask ? null : "yes")];
}
