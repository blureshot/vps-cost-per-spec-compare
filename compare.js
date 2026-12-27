/* Server plan comparison math. No DOM, no dependencies.
 * Works in the browser (window.SpecCompare) and in Node (require("./compare.js")). */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SpecCompare = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var PERIODS = { month: { label: "Monthly", months: 1 }, quarter: { label: "Quarterly", months: 3 },
    half: { label: "Every 6 months", months: 6 }, year: { label: "Yearly", months: 12 },
    biennial: { label: "Every 2 years", months: 24 }, triennial: { label: "Every 3 years", months: 36 } };
  var DISK_TYPES = ["NVMe", "SSD", "HDD"];
  var FIELDS = ["name", "price", "period", "setup", "vcpu", "ram", "disk", "diskType", "traffic", "location"];

  /* Columns of the result table. key = property of a computed row. */
  var COLUMNS = [
    { key: "name", label: "Plan", type: "text" },
    { key: "location", label: "Location", type: "text" },
    { key: "vcpu", label: "vCPU", type: "num" },
    { key: "ram", label: "RAM, GB", type: "num" },
    { key: "disk", label: "Disk, GB", type: "num" },
    { key: "diskType", label: "Disk type", type: "text" },
    { key: "traffic", label: "Traffic, TB/mo", type: "num" },
    { key: "monthly", label: "Per month", type: "money", best: "min" },
    { key: "perVcpu", label: "Per vCPU", type: "money", best: "min" },
    { key: "perGbRam", label: "Per GB RAM", type: "money", best: "min" },
    { key: "per100Disk", label: "Per 100 GB disk", type: "money", best: "min" },
    { key: "perTb", label: "Per TB traffic", type: "money", best: "min" },
    { key: "firstYear", label: "First year", type: "money", best: "min" },
    { key: "annual", label: "Per year after", type: "money", best: "min" }
  ];

  function num(v) {
    if (v === null || v === undefined) return NaN;
    if (typeof v === "number") return v;
    var s = String(v).trim().replace(/[\s$€£¥]/g, "");
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, "");
    else s = s.replace(/,/g, ".");
    if (s === "" || !/^(\d+\.?\d*|\.\d+)$/.test(s)) return NaN;
    return Number(s);
  }

  function round(x, dp) {
    var f = Math.pow(10, dp == null ? 2 : dp);
    return Math.round(x * f) / f;
  }

  function pos(v) { var n = num(v); return n > 0 ? n : null; }
  function nonneg(v) { var n = num(v); return n >= 0 ? n : null; }

  /* Normalize one raw plan (strings from a form or a CSV line). */
  function normalizePlan(raw, index) {
    raw = raw || {};
    var period = PERIODS[raw.period] ? raw.period : "month";
    var dt = String(raw.diskType || "").trim().toLowerCase();
    var diskType = DISK_TYPES.filter(function (t) { return t.toLowerCase() === dt; })[0] || (dt === "" ? "" : "SSD");
    var traffic = String(raw.traffic == null ? "" : raw.traffic).trim();
    var unmetered = traffic === "" || /^(unmetered|unlimited|inf|∞)$/i.test(traffic);
    return {
      name: String(raw.name || "").trim() || "Plan " + ((index || 0) + 1),
      price: nonneg(raw.price), period: period, setup: nonneg(raw.setup) || 0,
      vcpu: pos(raw.vcpu), ram: pos(raw.ram), disk: pos(raw.disk), diskType: diskType,
      traffic: unmetered ? null : pos(raw.traffic), unmetered: unmetered,
      location: String(raw.location || "").trim()
    };
  }

  /* Compute derived costs for one plan. Every per-unit figure divides the whole monthly price by one
   * resource, so it answers "what does one unit cost if this resource is all I need". */
  function computePlan(raw, index) {
    var p = normalizePlan(raw, index);
    var r = { name: p.name, location: p.location, vcpu: p.vcpu, ram: p.ram, disk: p.disk, diskType: p.diskType,
      traffic: p.traffic, unmetered: p.unmetered, period: p.period, price: p.price, setup: p.setup,
      monthly: null, perVcpu: null, perGbRam: null, per100Disk: null, perTb: null, firstYear: null, annual: null, errors: [] };
    if (p.price === null) { r.errors.push("price"); return r; }
    var monthly = p.price / PERIODS[p.period].months;
    r.monthly = monthly;
    r.annual = monthly * 12;
    r.firstYear = monthly * 12 + p.setup;
    if (p.vcpu) r.perVcpu = monthly / p.vcpu;
    if (p.ram) r.perGbRam = monthly / p.ram;
    if (p.disk) r.per100Disk = monthly / p.disk * 100;
    if (p.traffic) r.perTb = monthly / p.traffic;
    return r;
  }

  function computeAll(plans) {
    return (plans || []).map(computePlan);
  }

  /* Index of the best row for each column that has a "best" rule. Ties pick the first row. */
  function bestIndexes(rows) {
    var out = {};
    COLUMNS.forEach(function (c) {
      if (!c.best) return;
      var bi = -1;
      rows.forEach(function (r, i) {
        var v = r[c.key];
        if (v === null || v === undefined) return;
        if (bi < 0 || (c.best === "min" ? v < rows[bi][c.key] : v > rows[bi][c.key])) bi = i;
      });
      if (bi >= 0 && rows.filter(function (r) { return r[c.key] !== null; }).length > 1) out[c.key] = bi;
    });
    return out;
  }

  /* Stable sort; empty values always go last. Returns a new array. */
  function sortRows(rows, key, dir) {
    var col = COLUMNS.filter(function (c) { return c.key === key; })[0];
    if (!col) return rows.slice();
    var sign = dir === "desc" ? -1 : 1;
    return rows.map(function (r, i) { return { r: r, i: i }; }).sort(function (a, b) {
      var x = a.r[key], y = b.r[key];
      var ex = x === null || x === undefined || x === "", ey = y === null || y === undefined || y === "";
      if (ex || ey) return ex === ey ? a.i - b.i : (ex ? 1 : -1);
      var cmp = col.type === "text" ? String(x).localeCompare(String(y), "en", { sensitivity: "base", numeric: true }) : x - y;
      return cmp !== 0 ? cmp * sign : a.i - b.i;
    }).map(function (o) { return o.r; });
  }

  function money(v, cur) {
    if (v === null || v === undefined) return "";
    var dp = Math.abs(v) < 1 ? 3 : 2;
    var s = round(v, dp).toFixed(dp);
    var parts = s.split(".");
    parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (cur || "") + parts.join(".");
  }

  function cell(r, c, cur) {
    var v = r[c.key];
    if (c.key === "traffic") return r.unmetered ? "unmetered" : (v === null ? "" : String(v));
    if (c.type === "money") return money(v, cur);
    if (v === null || v === undefined) return "";
    return String(v);
  }

  function csvField(s) {
    s = String(s);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // keep spreadsheet apps from running formulas
    return /[",\n\r]/.test(s) ? "\"" + s.replace(/"/g, "\"\"") + "\"" : s;
  }

  /* CSV of the computed table with plain numbers (no currency sign), easy to re-import. */
  function toCSV(rows) {
    var head = ["name", "location", "price", "period", "setup", "vcpu", "ram_gb", "disk_gb", "disk_type", "traffic_tb",
      "per_month", "per_vcpu", "per_gb_ram", "per_100gb_disk", "per_tb_traffic", "first_year", "per_year"];
    var out = [head.join(",")];
    var n = function (v, dp) { return v === null || v === undefined ? "" : String(round(v, dp == null ? 4 : dp)); };
    rows.forEach(function (r) {
      out.push([csvField(r.name), csvField(r.location), n(r.price), r.period, n(r.setup), n(r.vcpu), n(r.ram), n(r.disk), r.diskType,
        r.unmetered ? "unmetered" : n(r.traffic), n(r.monthly), n(r.perVcpu), n(r.perGbRam), n(r.per100Disk), n(r.perTb),
        n(r.firstYear), n(r.annual)].join(","));
    });
    return out.join("\r\n") + "\r\n";
  }

  function toMarkdown(rows, cur) {
    var esc = function (s) { return String(s).replace(/\|/g, "\\|"); };
    var out = ["| " + COLUMNS.map(function (c) { return c.label; }).join(" | ") + " |",
      "|" + COLUMNS.map(function (c) { return c.type === "text" ? "---" : "---:"; }).join("|") + "|"];
    rows.forEach(function (r) {
      out.push("| " + COLUMNS.map(function (c) { return esc(cell(r, c, cur)); }).join(" | ") + " |");
    });
    return out.join("\n") + "\n";
  }

  /* Minimal RFC 4180 CSV parser. */
  function detectDelimiter(s) {
    var first = s.split(/\r?\n/)[0] || "";
    var best = ",", n = -1;
    [",", ";", "\t"].forEach(function (d) { var c = first.split(d).length; if (c > n) { n = c; best = d; } });
    return best;
  }

  function parseCSVText(text) {
    var rows = [], row = [], f = "", q = false, i = 0, s = String(text || "").replace(/^\ufeff/, "");
    var delim = detectDelimiter(s);
    for (; i < s.length; i++) {
      var ch = s[i];
      if (q) {
        if (ch === "\"") { if (s[i + 1] === "\"") { f += "\""; i++; } else q = false; }
        else f += ch;
      } else if (ch === "\"") q = true;
      else if (ch === delim) { row.push(f); f = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && s[i + 1] === "\n") i++;
        row.push(f); f = "";
        if (row.some(function (x) { return x.trim() !== ""; })) rows.push(row);
        row = [];
      } else f += ch;
    }
    row.push(f);
    if (row.some(function (x) { return x.trim() !== ""; })) rows.push(row);
    return rows;
  }

  var ALIASES = {
    name: ["name", "plan", "plan name", "product"], price: ["price", "cost", "price per period"],
    period: ["period", "billing", "billing period", "term"], setup: ["setup", "setup fee", "setup_fee"],
    vcpu: ["vcpu", "cpu", "cores", "vcores", "threads"], ram: ["ram", "ram_gb", "ram gb", "memory", "memory_gb"],
    disk: ["disk", "disk_gb", "disk gb", "storage", "storage_gb", "ssd", "nvme"],
    diskType: ["disk_type", "disk type", "disktype", "storage type"],
    traffic: ["traffic", "traffic_tb", "traffic tb", "bandwidth", "transfer"], location: ["location", "region", "datacenter", "country"]
  };
  var PERIOD_WORDS = { month: /^(m|mo|month|monthly|1)$/i, quarter: /^(q|quarter|quarterly|3)$/i, half: /^(half|semiannual|semi-annual|6)$/i,
    year: /^(y|yr|year|yearly|annual|annually|12)$/i, biennial: /^(biennial|2y|24)$/i, triennial: /^(triennial|3y|36)$/i };

  /* Import plans from CSV with a header row. Unknown columns are ignored. */
  function parseCSV(text) {
    var rows = parseCSVText(text);
    if (!rows.length) return [];
    var map = {};
    rows[0].forEach(function (h, i) {
      var k = h.trim().toLowerCase().replace(/^'/, "");
      Object.keys(ALIASES).forEach(function (f) { if (map[f] === undefined && ALIASES[f].indexOf(k) >= 0) map[f] = i; });
    });
    if (map.price === undefined) throw new Error("The CSV needs a header row with at least a price column.");
    return rows.slice(1).map(function (r) {
      var o = {};
      Object.keys(map).forEach(function (f) { o[f] = (r[map[f]] || "").trim().replace(/^'(?=[=+\-@])/, ""); });
      if (o.period) {
        var p = Object.keys(PERIOD_WORDS).filter(function (k) { return PERIOD_WORDS[k].test(o.period); })[0];
        o.period = p || "month";
      }
      return o;
    });
  }

  /* Plans in the URL hash: #p=<url-encoded JSON array of arrays in FIELDS order>&cur=$&sort=key:dir */
  function toHash(plans, opts) {
    var arr = (plans || []).map(function (p) { return FIELDS.map(function (f) { return p[f] == null ? "" : String(p[f]); }); });
    var h = "#p=" + encodeURIComponent(JSON.stringify(arr));
    if (opts && opts.cur) h += "&cur=" + encodeURIComponent(opts.cur);
    if (opts && opts.sort) h += "&sort=" + encodeURIComponent(opts.sort);
    return h;
  }

  function fromHash(hash) {
    var out = { plans: null, cur: null, sort: null };
    String(hash || "").replace(/^#/, "").split("&").forEach(function (pair) {
      var i = pair.indexOf("=");
      if (i < 0) return;
      var k = pair.slice(0, i), v;
      try { v = decodeURIComponent(pair.slice(i + 1)); } catch (e) { return; }
      if (k === "p") {
        try {
          var arr = JSON.parse(v);
          if (Array.isArray(arr)) out.plans = arr.filter(Array.isArray).slice(0, 100).map(function (a) {
            var o = {};
            FIELDS.forEach(function (f, j) { o[f] = a[j] == null ? "" : String(a[j]).slice(0, 200); });
            return o;
          });
        } catch (e) { /* ignore a broken link */ }
      } else if (k === "cur") out.cur = v.slice(0, 4);
      else if (k === "sort") out.sort = v.slice(0, 40);
    });
    return out;
  }

  return { PERIODS: PERIODS, DISK_TYPES: DISK_TYPES, FIELDS: FIELDS, COLUMNS: COLUMNS, num: num, round: round,
    normalizePlan: normalizePlan, computePlan: computePlan, computeAll: computeAll, bestIndexes: bestIndexes,
    sortRows: sortRows, money: money, cell: cell, toCSV: toCSV, toMarkdown: toMarkdown, parseCSVText: parseCSVText,
    parseCSV: parseCSV, toHash: toHash, fromHash: fromHash };
});
