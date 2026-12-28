/** The question before a private memory that cannot be used is replaced. A change to a setting leads to it. */
import { useMemoryQuestion } from "./queries.ts";
import { Act } from "./ui/Act.tsx";
import { Actions } from "./ui/Actions.tsx";
import { Button } from "./ui/Button.tsx";
import { Dialog } from "./ui/Dialog.tsx";

export function MemoryQuestion() {
  const { question, yes, no } = useMemoryQuestion();
  if (question === undefined) return null;
  return (
    <Dialog title="Replace your private memory?" onClose={no}>
      <p>{question}</p>
      <p>Without a yes, the file stays as it is and what you just chose is not kept.</p>
      <Actions>
        <Act onClick={no}>Cancel</Act>
        <Button danger onClick={yes}>
          Replace it
        </Button>
      </Actions>
    </Dialog>
  );
}
