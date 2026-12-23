// What the server answers for a sample review, kept in contract/. The server's
// own tests check that it still answers this.
import { readFileSync } from "node:fs";

export const example = JSON.parse(readFileSync(new URL("../../contract/review-example.json", import.meta.url), "utf8"));
export const REVIEW_SCORE = example.response.match.score;
export const WRONG_CLAIM = example.response.events.findLast((event) => event.type === "final").answer;
