"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const C = require("../compare.js");

const near = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);
// Made-up plans for the tests only.
const A = { name: "Alpha", price: "20", period: "month", vcpu: "4", ram: "8", disk: "200", diskType: "NVMe", traffic: "10", location: "Frankfurt" };
const B = { name: "Beta", price: "240", period: "year", setup: "30", vcpu: "2", ram: "16", disk: "1000", diskType: "hdd", traffic: "", location: "Paris" };
const D = { name: "Delta", price: "45", period: "quarter", vcpu: "6", ram: "12", disk: "", diskType: "SSD", traffic: "unlimited" };

test("num parses prices and sizes", () => {
  assert.equal(C.num("12.50"), 12.5);
  assert.equal(C.num("$1,200"), 1200);
  assert.equal(C.num("1,200.75"), 1200.75);
  assert.equal(C.num("9,99"), 9.99);
  assert.equal(C.num(" 7 "), 7);
  assert.ok(Number.isNaN(C.num("")));
  assert.ok(Number.isNaN(C.num("-5")));
  assert.ok(Number.isNaN(C.num("abc")));
});

test("monthly plan: per vCPU, per GB RAM, per 100 GB disk, per TB", () => {
  const r = C.computePlan(A, 0);
  near(r.monthly, 20);
  near(r.perVcpu, 5);
  near(r.perGbRam, 2.5);
  near(r.per100Disk, 10);
  near(r.perTb, 2);
  near(r.annual, 240);
  near(r.firstYear, 240);
  assert.deepEqual(r.errors, []);
});

test("yearly plan is spread over 12 months and setup lands in the first year", () => {
  const r = C.computePlan(B, 1);
  near(r.monthly, 20);
  near(r.annual, 240);
  near(r.firstYear, 270);
  near(r.per100Disk, 2);
  assert.equal(r.diskType, "HDD");
  assert.equal(r.unmetered, true);
  assert.equal(r.perTb, null);
});

test("every billing period converts to a monthly price", () => {
  for (const [period, def] of Object.entries(C.PERIODS)) {
    const r = C.computePlan({ price: String(def.months * 10), period, vcpu: "1" });
    near(r.monthly, 10);
    near(r.annual, 120);
  }
  assert.equal(C.computePlan({ price: "10", period: "weekly" }).period, "month");
});

test("missing specs give empty unit costs instead of errors", () => {
  const r = C.computePlan(D, 2);
  near(r.monthly, 15);
  near(r.perVcpu, 2.5);
  assert.equal(r.per100Disk, null);
  assert.equal(r.unmetered, true);
  const z = C.computePlan({ price: "10", vcpu: "0", ram: "-1" });
  assert.equal(z.perVcpu, null);
  assert.equal(z.perGbRam, null);
});

test("a plan without a price is flagged and has no costs", () => {
  const r = C.computePlan({ name: "X", vcpu: "2" });
  assert.deepEqual(r.errors, ["price"]);
  assert.equal(r.monthly, null);
  assert.equal(r.annual, null);
});

test("free plan price 0 is allowed", () => {
  const r = C.computePlan({ price: "0", vcpu: "1" });
  assert.equal(r.monthly, 0);
  assert.equal(r.perVcpu, 0);
});

test("default names and disk type normalization", () => {
  assert.equal(C.normalizePlan({}, 4).name, "Plan 5");
  assert.equal(C.normalizePlan({ diskType: "nvme" }).diskType, "NVMe");
  assert.equal(C.normalizePlan({ diskType: "" }).diskType, "");
  assert.equal(C.normalizePlan({ diskType: "ssd raid10" }).diskType, "SSD");
});

test("bestIndexes picks the lowest value per column and skips columns with one value", () => {
  const rows = C.computeAll([A, B, D]);
  const best = C.bestIndexes(rows);
  assert.equal(best.monthly, 2);
  assert.equal(best.perVcpu, 2);
  assert.equal(best.perGbRam, 1);
  assert.equal(best.per100Disk, 1);
  assert.equal(best.perTb, undefined);
  assert.equal(best.firstYear, 2);
});

test("sortRows sorts numbers and text both ways, empty values last, stable", () => {
  const rows = C.computeAll([A, B, D]);
  assert.deepEqual(C.sortRows(rows, "per100Disk", "asc").map(r => r.name), ["Beta", "Alpha", "Delta"]);
  assert.deepEqual(C.sortRows(rows, "per100Disk", "desc").map(r => r.name), ["Alpha", "Beta", "Delta"]);
  assert.deepEqual(C.sortRows(rows, "name", "desc").map(r => r.name), ["Delta", "Beta", "Alpha"]);
  assert.deepEqual(C.sortRows(rows, "monthly", "asc").map(r => r.name), ["Delta", "Alpha", "Beta"]);
  assert.deepEqual(C.sortRows(rows, "nope", "asc").map(r => r.name), ["Alpha", "Beta", "Delta"]);
  const ties = C.computeAll([{ name: "t1", price: "5" }, { name: "t2", price: "5" }]);
  assert.deepEqual(C.sortRows(ties, "monthly", "desc").map(r => r.name), ["t1", "t2"]);
});

test("money formatting", () => {
  assert.equal(C.money(1234.5, "$"), "$1,234.50");
  assert.equal(C.money(0.125, "€"), "€0.125");
  assert.equal(C.money(null, "$"), "");
});

test("Markdown export has one row per plan and right-aligned numbers", () => {
  const md = C.toMarkdown(C.computeAll([A, B]), "$");
  const lines = md.trim().split("\n");
  assert.equal(lines.length, 4);
  assert.match(lines[1], /^\|---\|---\|---:/);
  assert.match(lines[2], /^\| Alpha \| Frankfurt \| 4 \| 8 \| 200 \| NVMe \| 10 \| \$20\.00 \| \$5\.00 \| \$2\.50 \| \$10\.00 \| \$2\.00 \| \$240\.00 \| \$240\.00 \|$/);
  assert.match(lines[3], /\| unmetered \|/);
  assert.match(C.toMarkdown(C.computeAll([{ name: "a|b", price: "1" }])), /a\\\|b/);
});

test("CSV export quotes fields and neutralizes formulas", () => {
  const csv = C.toCSV(C.computeAll([A, { name: "=HYPERLINK(\"x\")", price: "10", location: "Paris, FR" }]));
  const lines = csv.trim().split("\r\n");
  assert.equal(lines.length, 3);
  assert.equal(lines[0].split(",").length, 17);
  assert.match(lines[1], /^Alpha,Frankfurt,20,month,0,4,8,200,NVMe,10,20,5,2\.5,10,2,240,240$/);
  assert.match(lines[2], /^"'=HYPERLINK\(""x""\)","Paris, FR",10,/);
});

test("CSV import maps header aliases, periods and both delimiters", () => {
  const plans = C.parseCSV("\ufeffPlan,Price,Billing,CPU,Memory,Storage,Disk type,Bandwidth,Region\r\nS1,\"1,200\",annual,8,32,960,nvme,20,Amsterdam\nS2,15,monthly,2,4,80,ssd,unmetered,\n\n");
  assert.equal(plans.length, 2);
  assert.deepEqual(plans[0], { name: "S1", price: "1,200", period: "year", vcpu: "8", ram: "32", disk: "960", diskType: "nvme", traffic: "20", location: "Amsterdam" });
  const r = C.computePlan(plans[0]);
  near(r.monthly, 100);
  const semi = C.parseCSV("name;price;vcpu\nX;9,50;2\n");
  assert.deepEqual(semi, [{ name: "X", price: "9,50", vcpu: "2" }]);
  near(C.computePlan(semi[0]).perVcpu, 4.75);
  assert.throws(() => C.parseCSV("name,cpu\nA,2\n"), /price/);
  assert.deepEqual(C.parseCSV(""), []);
});

test("CSV export can be imported back", () => {
  const rows = C.computeAll([A, B, { name: "Semi; colon \"q\"", price: "12", period: "half", vcpu: "1", location: "-Lisbon" }]);
  const back = C.computeAll(C.parseCSV(C.toCSV(rows)));
  assert.deepEqual(back.map(r => [r.name, r.monthly, r.perVcpu, r.unmetered, r.location]),
    rows.map(r => [r.name, r.monthly, r.perVcpu, r.unmetered, r.location]));
});

test("URL hash round trip keeps plans, currency and sort", () => {
  const h = C.toHash([A, B], { cur: "€", sort: "perVcpu:asc" });
  const back = C.fromHash(h);
  assert.equal(back.cur, "€");
  assert.equal(back.sort, "perVcpu:asc");
  assert.equal(back.plans.length, 2);
  assert.equal(back.plans[0].name, "Alpha");
  assert.equal(back.plans[1].setup, "30");
  assert.equal(back.plans[0].setup, "");
  assert.deepEqual(C.fromHash("#p=%7Bbroken&cur=%E0%A4"), { plans: null, cur: null, sort: null });
  assert.equal(C.fromHash("#p=" + encodeURIComponent(JSON.stringify(Array(300).fill(["x"])))).plans.length, 100);
});

test("no long dashes in any label or export", () => {
  const all = C.COLUMNS.map(c => c.label).join(" ") + C.toMarkdown(C.computeAll([A, B, D]), "$") + C.toCSV(C.computeAll([A]));
  assert.doesNotMatch(all, /\u2014|\u2013/);
});
