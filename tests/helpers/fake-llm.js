// A scripted stand in for the model. It replays fixed replies and records the
// exact messages it was sent on every call, so tests can check the history.

let counter = 0;

export const say = (content) => ({ role: "assistant", content });

export const callTools = (...calls) => ({
  role: "assistant",
  content: null,
  tool_calls: calls.map(([name, args]) => ({
    id: `call_${name}_${++counter}`,
    type: "function",
    function: { name, arguments: typeof args === "string" ? args : JSON.stringify(args) },
  })),
});

export function scriptedLlm(replies) {
  const calls = [];
  let next = 0;
  return {
    calls,
    async chat({ messages, tools }) {
      calls.push({ messages: structuredClone(messages), tools });
      if (next >= replies.length) throw new Error("Script ran out of replies");
      const reply = replies[next++];
      if (reply instanceof Error) throw reply;
      return structuredClone(reply);
    },
  };
}
