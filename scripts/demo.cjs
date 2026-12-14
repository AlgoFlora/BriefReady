const { spawn } = require("node:child_process");
const app = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", process.env.APP_PORT || "3217"],
  { windowsHide: true, stdio: "inherit" },
);
app.on("exit", (code) => process.exit(code || 0));
