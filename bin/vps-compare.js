#!/usr/bin/env node
'use strict';
const fs = require('fs');
const V = require('../compare.js');

const USAGE = `vps-compare: price per vCPU, GB of RAM, 100 GB of disk and TB of traffic for VPS and server plans

Usage:
  vps-compare <plans.csv | -> [--sort perGbRam] [--desc] [--format text|md|csv|json] [--currency $]

CSV header needs at least a price column. Known columns: name, price, period (monthly, quarterly,
yearly, biennial, triennial), setup, vcpu, ram, disk, disk_type, traffic (TB, empty = unmetered), location.
Sort keys: ${V.COLUMNS.map((c) => c.key).join(', ')}`;

const fail = (m) => { console.error(m); process.exit(2); };
const args = process.argv.slice(2);
if (!args.length || args.includes('--help') || args.includes('-h')) { console.log(USAGE); process.exit(args.length ? 0 : 2); }

const o = { sort: 'monthly', format: 'text', currency: '' };
let desc = false; const pos = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--desc') desc = true;
  else if (a.startsWith('--')) { const k = a.slice(2); if (!(k in o)) fail(`Unknown option ${a}`); o[k] = args[++i]; if (o[k] === undefined) fail(`Missing value for ${a}`); }
  else pos.push(a);
}
if (!pos.length) fail('Give a CSV file or "-" for stdin.');
if (!V.COLUMNS.some((c) => c.key === o.sort)) fail(`Unknown sort key ${o.sort}`);
let plans;
try { plans = V.parseCSV(fs.readFileSync(pos[0] === '-' ? 0 : pos[0], 'utf8')); } catch (e) { fail(e.message); }
if (!plans.length) fail('No plans in the CSV.');
const rows = V.sortRows(V.computeAll(plans), o.sort, desc ? 'desc' : 'asc');
const bad = rows.filter((r) => r.errors.length);
bad.forEach((r) => console.error(`${r.name}: missing or invalid price`));

if (o.format === 'csv') process.stdout.write(V.toCSV(rows));
else if (o.format === 'md') console.log(V.toMarkdown(rows, o.currency));
else if (o.format === 'json') console.log(JSON.stringify(rows, null, 1));
else if (o.format === 'text') {
  const cols = V.COLUMNS.filter((c) => ['name', 'monthly', 'perVcpu', 'perGbRam', 'per100Disk', 'perTb', 'firstYear'].includes(c.key));
  const cells = rows.map((r) => cols.map((c) => V.cell(r, c, o.currency) || '-'));
  const w = cols.map((c, i) => Math.max(c.label.length, ...cells.map((x) => x[i].length)));
  console.log(cols.map((c, i) => c.label.padEnd(w[i])).join('  '));
  cells.forEach((x) => console.log(x.map((v, i) => (i ? v.padStart(w[i]) : v.padEnd(w[i]))).join('  ')));
  console.log(`\nSorted by ${o.sort}${desc ? ' (descending)' : ''}. Per-unit figures divide the whole monthly price by one resource.`);
} else fail('--format must be text, md, csv or json');
process.exit(bad.length ? 1 : 0);
