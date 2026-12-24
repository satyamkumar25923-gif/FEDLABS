/**
 * Local stand-in for Vercel Schedules.
 *
 * vercel.json schedules the two Reddit jobs in production, but nothing fires
 * them on a laptop - so in development watches never refresh and queued posts
 * never go out. This loop calls the same two endpoints, with the same
 * Authorization header Vercel sends, every N minutes.
 *
 * Dev only. It talks to http://localhost:3001 (the `npm run dev` port) and
 * expects that server to already be running.
 *
 * Run:  npm run cron:local
 * Env:  CRON_LOCAL_INTERVAL_MIN (default 5), CRON_LOCAL_BASE_URL (default
 *       http://localhost:3001). CRON_SECRET from the environment or .env.local.
 *
 * .env.local is parsed by hand rather than `source`d: OAUTH_USER_AGENT holds
 * parentheses ("... (by /u/name)"), which a shell treats as syntax. The secret
 * is never printed - only whether it was found.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";

async function readEnvLocal(): Promise<Record<string, string>> {
  try {
    const text = await readFile(path.join(process.cwd(), ".env.local"), "utf8");
    const out: Record<string, string> = {};
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq === -1) continue;
      const key = trimmed.slice(0, eq).trim();
      let value = trimmed.slice(eq + 1).trim();
      // Strip one layer of matching quotes, as dotenv does.
      if (
        value.length >= 2 &&
        ((value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'")))
      ) {
        value = value.slice(1, -1);
      }
      out[key] = value;
    }
    return out;
  } catch {
    return {};
  }
}

const fileEnv = await readEnvLocal();
const secret = process.env.CRON_SECRET || fileEnv.CRON_SECRET || "";
const baseUrl = (process.env.CRON_LOCAL_BASE_URL || "http://localhost:3001").replace(/\/$/, "");

const intervalRaw = Number(process.env.CRON_LOCAL_INTERVAL_MIN || 5);
// Floor of one minute: anything faster just burns Reddit rate limit, and the
// jobs themselves enforce longer spacing anyway.
const intervalMin = Number.isFinite(intervalRaw) && intervalRaw >= 1 ? intervalRaw : 5;

if (!secret) {
  console.error(
    "CRON_SECRET is not set in the environment or .env.local. The cron routes refuse to run without it."
  );
  process.exit(1);
}

const JOBS = ["/api/cron/reddit-scrape", "/api/cron/reddit-publish"] as const;

async function tick(): Promise<void> {
  const stamp = new Date().toLocaleTimeString();
  for (const job of JOBS) {
    try {
      // GET, because that is what Vercel Schedules send; both routes accept it.
      const response = await fetch(`${baseUrl}${job}`, {
        headers: { Authorization: `Bearer ${secret}` },
        cache: "no-store",
      });
      const body = await response.text();
      console.log(`[${stamp}] ${job} -> ${response.status} ${body.slice(0, 400)}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[${stamp}] ${job} -> request failed (is \`npm run dev\` running?): ${message}`);
    }
  }
}

console.log(
  `cron:local - calling ${baseUrl} every ${intervalMin} min (CRON_SECRET found). Ctrl+C to stop.`
);

await tick();
const timer = setInterval(() => void tick(), intervalMin * 60_000);

process.on("SIGINT", () => {
  clearInterval(timer);
  console.log("\ncron:local stopped.");
  process.exit(0);
});
