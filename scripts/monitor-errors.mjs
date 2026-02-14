#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function resolveUserDataDir() {
  const home = os.homedir();
  const platform = process.platform;

  if (platform === "darwin") {
    const dev = path.join(home, "Library", "Application Support", "Agents Dev");
    const prod = path.join(home, "Library", "Application Support", "Harvey");
    const legacy = path.join(home, "Library", "Application Support", "Agents");
    if (fs.existsSync(dev)) return dev;
    if (fs.existsSync(prod)) return prod;
    return legacy;
  }

  if (platform === "win32") {
    const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    const dev = path.join(appData, "Agents Dev");
    const prod = path.join(appData, "Harvey");
    const legacy = path.join(appData, "Agents");
    if (fs.existsSync(dev)) return dev;
    if (fs.existsSync(prod)) return prod;
    return legacy;
  }

  const xdg = process.env.XDG_CONFIG_HOME || path.join(home, ".config");
  const dev = path.join(xdg, "Agents Dev");
  const prod = path.join(xdg, "Harvey");
  const legacy = path.join(xdg, "Agents");
  if (fs.existsSync(dev)) return dev;
  if (fs.existsSync(prod)) return prod;
  return legacy;
}

function tailLines(input, n) {
  const lines = input.split("\n");
  return lines.slice(Math.max(0, lines.length - n)).join("\n");
}

const follow = process.argv.includes("--follow");
const linesArg = process.argv.find((arg) => arg.startsWith("--lines="));
const lineCount = linesArg ? Number(linesArg.split("=")[1]) || 120 : 120;

const userDataDir = resolveUserDataDir();
const logPath = path.join(userDataDir, "logs", "harvey-runtime.log");

console.log(`[monitor] userData: ${userDataDir}`);
console.log(`[monitor] logPath:  ${logPath}`);

if (!fs.existsSync(logPath)) {
  console.log("[monitor] log file not found yet. Start app once and retry.");
  process.exit(0);
}

const initial = fs.readFileSync(logPath, "utf8");
const snapshot = tailLines(initial, lineCount);
if (snapshot.trim()) {
  console.log("----- recent runtime log -----");
  console.log(snapshot);
  console.log("----- end -----");
}

if (!follow) process.exit(0);

let offset = Buffer.byteLength(initial, "utf8");
console.log("[monitor] following... (Ctrl+C to stop)");

setInterval(() => {
  try {
    const stat = fs.statSync(logPath);
    if (stat.size < offset) {
      offset = 0;
    }
    if (stat.size === offset) return;
    const fd = fs.openSync(logPath, "r");
    const readSize = stat.size - offset;
    const buf = Buffer.alloc(readSize);
    fs.readSync(fd, buf, 0, readSize, offset);
    fs.closeSync(fd);
    offset = stat.size;
    process.stdout.write(buf.toString("utf8"));
  } catch {
    // Ignore transient read errors while file rotates.
  }
}, 1000);
