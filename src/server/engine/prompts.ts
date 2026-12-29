import { readFileSync } from "node:fs";
import { join } from "node:path";
import { APP_ROOT } from "../models/registry.ts";

/** Read on every use, so an edited prompt takes effect without a restart. */
export const prompt = (name: "sorting" | "intake" | "vectors" | "lane" | "reading"): string =>
  readFileSync(join(APP_ROOT, "prompts", `${name}.md`), "utf8");
