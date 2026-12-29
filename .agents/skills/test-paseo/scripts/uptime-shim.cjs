// Claude Code's sandbox on macOS refuses the system call behind os.uptime(), which the daemon needs.
const os = require("node:os");
const { syncBuiltinESMExports } = require("node:module");

try {
  os.uptime();
} catch {
  os.uptime = () => process.uptime() + 1000;
  syncBuiltinESMExports();
}
