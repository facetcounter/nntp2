/** The private memory: what the app remembers about the user. See "Private memory" in docs/format.md. */
import { isPartName, isWholePart, memoryObject, PART_SHAPES, type PartName, withPart } from "../memory.ts";
import { changeOwnMemory, type OwnMemory, readOwnMemory } from "../own/memory.ts";
import { encryptionOf, MemoryFull } from "../seal.ts";
import type { ChangedMemory, MemoryView } from "../views.ts";
import { field, flagField, nothing, onlyFields, stringField } from "./input.ts";
import { defineVerb, identityOf, Refused, refusing } from "./verb.ts";

const viewOf = ({ parts, problem }: OwnMemory): MemoryView => ({
  memory: memoryObject(parts),
  ...(problem === undefined ? {} : { problem: problem.text }),
});

/** What is in the memory. Works without a profile, as the settings of the app do. */
export const memoryShow = defineVerb<void, MemoryView>({
  thing: "memory",
  action: "show",
  changes: false,
  input: nothing,
  async run(paths) {
    const identity = await identityOf(paths);
    return viewOf(await readOwnMemory(paths.meDir, identity.publicKey, await encryptionOf(identity)));
  },
});

/** Changes one part of the memory. No message here may repeat the value: it is private, and a message can end in a log. */
export const memorySet = defineVerb<{ part: PartName; value: unknown; confirm: boolean }, ChangedMemory>({
  thing: "memory",
  action: "set",
  changes: true,
  publishes: "nothing",
  input(given) {
    onlyFields(given, "part", "value", "confirm");
    const part = stringField(given, "part") ?? "";
    if (!isPartName(part)) throw new Refused(`"part" must be one of ${Object.keys(PART_SHAPES).join(", ")}`);
    const value = field(given, "value");
    if (!isWholePart(part, value)) throw new Refused(`"value" for ${part} must be ${PART_SHAPES[part]}`);
    return { part, value, confirm: flagField(given, "confirm") };
  },
  async run(paths, { part, value, confirm }) {
    const identity = await identityOf(paths);
    const changed = await refusing(
      changeOwnMemory(paths.meDir, identity, (parts) => withPart(parts, part, value), { replace: confirm }),
      MemoryFull,
    );
    if (changed.written) return viewOf(changed);
    const { problem, parts } = changed;
    if (problem?.kind === "newer" || problem?.kind === "directory") throw new Refused(problem.text);
    const why = problem?.why === undefined ? "" : `: ${problem.why}`;
    const by = parts.size === 0 ? "a new one" : "what nntp2 read from it before";
    return {
      ...viewOf(changed),
      question: `Your private memory cannot be used${why}. Replace it with ${by}? What is in the file is then lost here.`,
    };
  },
});
