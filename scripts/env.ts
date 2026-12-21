// Loads .env.local for the scripts. The website gets the same values from its host.
import { readFileSync } from "node:fs";
for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\r?\n/)) {
  const [name, value] = line.split(/=(.*)/s);
  if (value) process.env[name] ??= value.trim();
}
