import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const pluginPath = path.join(root, ".opencode/plugins/start-dev-servers.ts");
const source = fs.readFileSync(pluginPath, "utf8");

const mustMatch = [
  ["imports Plugin.define", /import\s+\{\s*Plugin\s*\}\s+from\s+"@opencode\/plugin";/],
  ["uses Plugin.define", /export\s+default\s+Plugin\.define\(\{/],
  ["has plugin id", /id:\s*"start-dev-servers"/],
  ["has setup(ctx)", /async\s+setup\(ctx\)/],
  ["subscribes to session.created", /ctx\.event\.subscribe\(\{[\s\S]*types:\s*\["session.created"\]/],
  ["uses AbortController signal", /signal:\s*controller\.signal/],
  ["returns cleanup abort", /return\s*\(\)\s*=>\s*\{[\s\S]*controller\.abort\(\);[\s\S]*\};/],
  ["guards duplicate startup", /let\s+running\s*=\s*false/],
  ["skips when startup already running", /if\s*\(\s*running\s*\)\s*\{/],
  ["logs duplicate startup skip", /Startup already in progress — skipping duplicate session\.created/],
  ["sets running true before startup", /running\s*=\s*true/],
  ["wraps startup in try", /running\s*=\s*true;\s*try\s*\{/],
  ["resets running in finally", /finally\s*\{[\s\S]*?running\s*=\s*false/],
  ["uses ctx.location.directory", /ctx\.location\.directory/],
];

const mustNotMatch = [
  ["no V1 client.app.log", /client\.app\.log/],
  ["no V1 setup({ client })", /setup\(\{\s*client\s*\}\)/],
];

const failures = [
  ...mustMatch.filter(([, rule]) => !rule.test(source)).map(([name]) => name),
  ...mustNotMatch.filter(([, rule]) => rule.test(source)).map(([name]) => name),
];

if (failures.length > 0) {
  console.error("OpenCode V2 plugin checks failed:");
  for (const name of failures) console.error(`- ${name}`);
  process.exit(1);
}

console.log("OpenCode V2 plugin checks passed");
