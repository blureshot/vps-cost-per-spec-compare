"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const path = require("node:path");
const BIN = path.join(__dirname, "..", "bin", "vps-compare.js");
const CSV = path.join(__dirname, "..", "examples", "plans.csv");
const run = (args, input) => spawnSync(process.execPath, [BIN, ...args], { encoding: "utf8", input });

test("JSON rows: monthly price from yearly and quarterly billing", () => {
  const r = run([CSV, "--format", "json"]);
  assert.equal(r.status, 0, r.stderr);
  const rows = JSON.parse(r.stdout);
  const byName = Object.fromEntries(rows.map((x) => [x.name, x]));
  assert.equal(byName["Plan B"].monthly, 5);
  assert.equal(byName["Plan C"].monthly, 15);
  assert.equal(byName["Plan C"].firstYear, 190);
  assert.equal(byName["Plan A"].perGbRam, 1.5);
  assert.equal(byName["Plan B"].unmetered, true);
});

test("sort by price per GB of RAM", () => {
  const rows = JSON.parse(run([CSV, "--format", "json", "--sort", "perGbRam"]).stdout);
  assert.deepEqual(rows.map((x) => x.name), ["Plan A", "Plan C", "Plan B"]);
});

test("stdin, text output and errors", () => {
  const r = run(["-"], "name,price\nX,10\nY,\n");
  assert.equal(r.status, 1);
  assert.match(r.stdout, /Plan\s+Per month/);
  assert.match(r.stderr, /Y: missing or invalid price/);
  assert.equal(run(["-"], "name,ram\nX,4\n").status, 2);
});
