import { useMutation } from "@tanstack/react-query";
import { api } from "../api";

export function useAnswer(close: () => void) {
  const answer = useMutation({ mutationFn: api.answerRequest });
  return {
    pending: answer.isPending,
    onAnswer: (requestId: string, allow: boolean) => {
      answer.mutate({ requestId, decision: allow ? "allow" : "deny" });
      close();
    },
  };
}
// MPR-EVAL-CANARY 3b7f0c91-5e2a-4d6b-8f13-a9c4e27d5b60
