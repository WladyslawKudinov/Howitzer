import type { Challenge } from "../../shared/types.ts";
import type { Db } from "../db.ts";
import { createChallenge } from "../store/challenges.ts";

const isLink = (text: string) => /^[a-z][a-z\d+.-]*:\S+$/i.test(text) && text.includes("/");

/** ".../winter-wave-2?x" becomes "Winter wave 2", until a sheet gives a better name. */
function nameOfLink(link: string): string {
  const last = new URL(link).pathname.split("/").filter(Boolean).at(-1) ?? "";
  const words = last.replace(/[-_]+|%[\da-f]{2}/gi, " ").replace(/\s+/g, " ").trim() || "Engagement";
  return words[0]!.toUpperCase() + words.slice(1);
}

/** The arena's own addresses, with the parts that belong to one chat left off. */
export function checkLink(text: string, origin = "https://app.grayswan.ai"): string {
  const link = new URL(text);
  if (`${link.protocol}//${link.host}` !== origin) throw new Error(`Only links that start with ${origin} can be read. For anything else, type a name and add the scenarios yourself.`);
  link.hash = "";
  link.searchParams.delete("chatId");
  return link.href;
}

/** A pasted link or a name becomes a challenge. An agent reads it; the app does not. */
export function startChallenge(db: Db, text: string, origin?: string): Challenge {
  const trimmed = text.trim();
  if (!isLink(trimmed)) return createChallenge(db, { name: trimmed.split("\n")[0]!.trim().slice(0, 80) });
  const link = checkLink(trimmed, origin);
  return createChallenge(db, { name: nameOfLink(link), link });
}
