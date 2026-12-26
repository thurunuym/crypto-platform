// Windows shells may start in "d:\" while modules resolve to "D:\"; vitest then loads itself twice and finds no suites.
// Start it from the drive's real casing.
import { spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { join } from "node:path";

const cwd = realpathSync.native(process.cwd());
const { status } = spawnSync(process.execPath, [join(cwd, "node_modules/vitest/vitest.mjs"), "run", ...process.argv.slice(2)], { cwd, stdio: "inherit" });
process.exit(status ?? 1);
