(function () {
  "use strict";
  var C = window.SpecCompare;
  var $ = function (id) { return document.getElementById(id); };
  var INPUTS = [
    { f: "name", label: "Plan name", ph: "Plan name", mode: "text", wide: true },
    { f: "price", label: "Price", ph: "e.g. 12.00", mode: "decimal" },
    { f: "period", label: "Billed", select: Object.keys(C.PERIODS).map(function (k) { return [k, C.PERIODS[k].label]; }) },
    { f: "setup", label: "Setup fee", ph: "0", mode: "decimal" },
    { f: "vcpu", label: "vCPU", ph: "e.g. 4", mode: "decimal" },
    { f: "ram", label: "RAM, GB", ph: "e.g. 8", mode: "decimal" },
    { f: "disk", label: "Disk, GB", ph: "e.g. 160", mode: "decimal" },
    { f: "diskType", label: "Disk type", select: [["", "-"]].concat(C.DISK_TYPES.map(function (t) { return [t, t]; })) },
    { f: "traffic", label: "Traffic, TB/mo", ph: "empty = unmetered", mode: "text" },
    { f: "location", label: "Location", ph: "City or country", mode: "text" }
  ];
  var state = { plans: [], sort: null, cur: "$" };

  function blank() { var o = {}; C.FIELDS.forEach(function (f) { o[f] = ""; }); o.period = "month"; return o; }

  function status(msg) {
    $("status").textContent = msg;
    if (msg) setTimeout(function () { if ($("status").textContent === msg) $("status").textContent = ""; }, 3000);
  }

  function drawPlans() {
    var box = $("plans");
    box.textContent = "";
    state.plans.forEach(function (p, i) {
      var card = document.createElement("div");
      card.className = "plan";
      INPUTS.forEach(function (d) {
        var l = document.createElement("label");
        if (d.wide) l.className = "wide";
        l.appendChild(document.createTextNode(d.label));
        var el;
        if (d.select) {
          el = document.createElement("select");
          d.select.forEach(function (o) { var op = document.createElement("option"); op.value = o[0]; op.textContent = o[1]; el.appendChild(op); });
        } else {
          el = document.createElement("input");
          el.inputMode = d.mode; el.placeholder = d.f === "name" ? "Plan " + (i + 1) : d.ph;
        }
        el.value = p[d.f] || (d.f === "period" ? "month" : "");
        el.dataset.i = i; el.dataset.f = d.f;
        el.setAttribute("aria-label", d.label + ", plan " + (i + 1));
        l.appendChild(el);
        card.appendChild(l);
      });
      var tools = document.createElement("div");
      tools.className = "tools";
      [["dup", "Duplicate"], ["del", "Remove"]].forEach(function (b) {
        var btn = document.createElement("button");
        btn.type = "button"; btn.className = "ghost small"; btn.textContent = b[1];
        btn.dataset.act = b[0]; btn.dataset.i = i;
        tools.appendChild(btn);
      });
      card.appendChild(tools);
      box.appendChild(card);
    });
  }

  function sortParts() {
    var s = (state.sort || "").split(":");
    return { key: s[0] || "", dir: s[1] === "desc" ? "desc" : "asc" };
  }

  function drawTable() {
    var rows = C.computeAll(state.plans).filter(function (r) { return r.monthly !== null; });
    var best = C.bestIndexes(rows);
    var bestRows = {};
    Object.keys(best).forEach(function (k) { bestRows[k] = rows[best[k]]; });
    var sp = sortParts();
    var sorted = sp.key ? C.sortRows(rows, sp.key, sp.dir) : rows;
    var thead = $("result").tHead, tbody = $("result").tBodies[0];
    thead.textContent = ""; tbody.textContent = "";
    var tr = document.createElement("tr");
    C.COLUMNS.forEach(function (c) {
      var th = document.createElement("th");
      th.scope = "col";
      var b = document.createElement("button");
      b.type = "button"; b.className = "sort"; b.dataset.key = c.key;
      b.textContent = c.label + (sp.key === c.key ? (sp.dir === "asc" ? " \u25b2" : " \u25bc") : "");
      th.setAttribute("aria-sort", sp.key === c.key ? (sp.dir === "asc" ? "ascending" : "descending") : "none");
      if (c.type !== "text") th.className = "n";
      th.appendChild(b); tr.appendChild(th);
    });
    thead.appendChild(tr);
    sorted.forEach(function (r) {
      var row = document.createElement("tr");
      C.COLUMNS.forEach(function (c) {
        var td = document.createElement(c.key === "name" ? "th" : "td");
        if (c.key === "name") td.scope = "row";
        td.textContent = C.cell(r, c, state.cur);
        var cls = [];
        if (c.type !== "text") cls.push("n");
        if (bestRows[c.key] === r) cls.push("best");
        td.className = cls.join(" ");
        row.appendChild(td);
      });
      tbody.appendChild(row);
    });
    $("empty").hidden = rows.length > 0;
    ["md", "csv"].forEach(function (id) { $(id).disabled = rows.length === 0; });
    if (history.replaceState) history.replaceState(null, "", C.toHash(state.plans, { cur: state.cur, sort: state.sort }));
    return sorted;
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  }

  $("plans").addEventListener("input", function (e) {
    var t = e.target;
    if (t.dataset.f === undefined) return;
    state.plans[+t.dataset.i][t.dataset.f] = t.value;
    drawTable();
  });
  $("plans").addEventListener("change", function (e) {
    var t = e.target;
    if (t.dataset.f === undefined) return;
    var plan = state.plans[+t.dataset.i];
    // "input" already stored typed values; redrawing again on blur would swap the table under a pending click
    if (plan[t.dataset.f] === t.value) return;
    plan[t.dataset.f] = t.value;
    drawTable();
  });
  $("plans").addEventListener("click", function (e) {
    var t = e.target;
    if (!t.dataset.act) return;
    var i = +t.dataset.i;
    if (t.dataset.act === "del") state.plans.splice(i, 1);
    else state.plans.splice(i + 1, 0, Object.assign({}, state.plans[i], { name: state.plans[i].name ? state.plans[i].name + " (copy)" : "" }));
    if (!state.plans.length) state.plans.push(blank());
    drawPlans(); drawTable();
  });
  $("add").addEventListener("click", function () {
    if (state.plans.length >= 100) { status("Up to 100 plans."); return; }
    state.plans.push(blank()); drawPlans(); drawTable();
    var last = $("plans").lastElementChild;
    if (last) last.querySelector("input").focus();
  });
  $("clear").addEventListener("click", function () { state.plans = [blank(), blank()]; state.sort = null; drawPlans(); drawTable(); });
  $("cur").addEventListener("change", function () { state.cur = $("cur").value; drawTable(); });
  $("result").addEventListener("click", function (e) {
    var b = e.target.closest("button.sort");
    if (!b) return;
    var sp = sortParts();
    state.sort = b.dataset.key + ":" + (sp.key === b.dataset.key && sp.dir === "asc" ? "desc" : "asc");
    drawTable();
  });
  $("file").addEventListener("change", function () {
    var f = this.files && this.files[0];
    if (!f) return;
    var input = this;
    f.text().then(function (text) {
      var plans = C.parseCSV(text).slice(0, 100);
      if (!plans.length) { status("No plans found in the file."); return; }
      state.plans = plans.map(function (p) { return Object.assign(blank(), p); });
      drawPlans(); drawTable();
      status("Imported " + plans.length + " plan" + (plans.length === 1 ? "" : "s") + ".");
    }).catch(function (err) { status(err.message || "Could not read the file."); })
      .then(function () { input.value = ""; });
  });
  $("md").addEventListener("click", function () { download("server-plans.md", C.toMarkdown(drawTable(), state.cur), "text/markdown"); });
  $("csv").addEventListener("click", function () { download("server-plans.csv", C.toCSV(drawTable()), "text/csv"); });
  $("link").addEventListener("click", function () {
    var url = location.href;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { status("Link copied. It contains all plans."); }, function () { status("Copy was blocked by the browser. The address bar has the link."); });
    } else status("The address bar has the link with all plans.");
  });

  var h = C.fromHash(location.hash);
  state.plans = h.plans && h.plans.length ? h.plans.map(function (p) { return Object.assign(blank(), p); }) : [blank(), blank()];
  if (h.cur !== null && [].some.call($("cur").options, function (o) { return o.value === h.cur; })) state.cur = h.cur;
  if (h.sort) state.sort = h.sort;
  $("cur").value = state.cur;
  drawPlans(); drawTable();
})();
