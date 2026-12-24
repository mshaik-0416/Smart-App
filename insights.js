// Record counts, lab trend chart and "choose what to share" for My Visit Prep.
// Kept in its own file so index.html (and its line numbers) stay unchanged.
// It reads the `summary` object that index.html loads and reuses its helpers
// (codeKey, codeText, obsDate, formatDate, quantityText, flagFor).
(function () {
  var SVG = "http://www.w3.org/2000/svg";
  var record = document.getElementById("record");
  if (!record) return;

  new MutationObserver(function () {
    if (!record.hidden && window.summary) render(window.summary);
  }).observe(record, { attributes: true, attributeFilter: ["hidden"] });

  function render(data) {
    var old = document.getElementById("insights-stats");
    if (old) old.remove();
    ["insights-trend", "insights-read", "share-choice"].forEach(function (id) {
      var node = document.getElementById(id);
      if (node) node.remove();
    });

    var steps = record.querySelector(".steps");
    steps.insertAdjacentElement("afterend", buildStats(data));

    var holder = document.getElementById("latest-results");
    holder.insertAdjacentElement("afterend", buildTrend(data.results));

    // When the app read the record (not when the tests were done).
    var now = new Date();
    var today = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0") + "-" + String(now.getDate()).padStart(2, "0");
    var read = note("Record read from the SMART sandbox on " + formatDate(today)
      + " at " + now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
      + ". The date next to each item is when it happened.");
    read.id = "insights-read";
    document.getElementById("insights-stats").insertAdjacentElement("afterend", read);

    var shareButton = document.getElementById("share");
    shareButton.parentNode.insertAdjacentElement("beforebegin", buildShareChoice(data));
  }

  // ---------- Choose what to share ----------

  var SECTIONS = [
    { key: "problems", label: "Problems", line: function (r) { return problemLine(r); } },
    { key: "allergies", label: "Allergies", line: function (r) { return allergyLine(r); } },
    { key: "medications", label: "Medications", line: function (r, d) { return medicationName(r, d.medications.included) + " (" + (r.status || "status not recorded") + ")"; } },
    { key: "immunizations", label: "Immunizations", line: function (r) { return immunizationLine(r); } },
    { key: "results", label: "Results", line: function (r) { return resultLine(r); } }
  ];

  function chosen() {
    var picked = {};
    document.querySelectorAll("#share-choice input[type=checkbox]").forEach(function (box) {
      picked[box.value] = box.checked;
    });
    return picked;
  }

  // Used by index.html when the patient clicks "Create health link":
  // sections the patient unticked are sent empty and marked "withheld".
  window.sharedSummary = function (data) {
    if (!data || !document.getElementById("share-choice")) return data;
    var picked = chosen();
    var copy = { patient: data.patient };
    SECTIONS.forEach(function (sec) {
      copy[sec.key] = picked[sec.key] === false
        ? { items: [], included: {}, error: null, truncated: false, withheld: true }
        : data[sec.key];
    });
    return copy;
  };

  function buildShareChoice(data) {
    var box = document.createElement("div");
    box.id = "share-choice";
    box.className = "share-choice";

    var legend = document.createElement("p");
    legend.className = "choice-title";
    legend.textContent = "Choose what to share";
    box.appendChild(legend);

    var list = document.createElement("div");
    list.className = "choices";
    SECTIONS.forEach(function (sec) {
      var result = data[sec.key];
      var label = document.createElement("label");
      var input = document.createElement("input");
      input.type = "checkbox";
      input.value = sec.key;
      input.checked = true;
      label.appendChild(input);
      var text = document.createElement("span");
      text.textContent = sec.label + " (" + (result.error ? "not loaded" : result.items.length + (result.truncated ? "+" : "")) + ")";
      label.appendChild(text);
      list.appendChild(label);
    });
    box.appendChild(list);

    var fixed = note("Your name, gender and birth date are always included so the clinic knows whose summary it is.");
    box.appendChild(fixed);

    var preview = document.createElement("details");
    preview.className = "share-preview";
    var summaryEl = document.createElement("summary");
    summaryEl.textContent = "Preview what I'll share";
    preview.appendChild(summaryEl);
    var body = document.createElement("div");
    preview.appendChild(body);
    box.appendChild(preview);

    function refresh() {
      fillPreview(body, data);
      var link = document.getElementById("share-link");
      if (link && !link.hidden) {
        document.getElementById("share-status").textContent =
          "You changed what to share. Click \u201cCreate health link\u201d again to make a new link with these choices.";
      }
    }
    list.addEventListener("change", refresh);
    fillPreview(body, data);
    return box;
  }

  function fillPreview(body, data) {
    body.textContent = "";
    var picked = chosen();
    var who = document.createElement("p");
    who.className = "preview-who";
    who.textContent = document.getElementById("identity").textContent;
    body.appendChild(who);
    SECTIONS.forEach(function (sec) {
      var result = data[sec.key];
      var block = document.createElement("div");
      block.className = "preview-section";
      var title = document.createElement("strong");
      block.appendChild(title);
      var detail = document.createElement("p");
      detail.className = "note";
      if (picked[sec.key] === false) {
        title.textContent = sec.label + ": left out";
        block.classList.add("left-out");
        detail.textContent = "The summary will say you chose not to share this section.";
        block.appendChild(detail);
      } else if (result.error) {
        title.textContent = sec.label + ": could not be loaded";
        detail.textContent = "The summary will say this section could not be retrieved, not that you have none.";
        block.appendChild(detail);
      } else if (!result.items.length) {
        title.textContent = sec.label + ": none recorded";
        detail.textContent = "The summary will say no entries were found in your record.";
        block.appendChild(detail);
      } else {
        title.textContent = sec.label + " (" + result.items.length + ")";
        var ul = document.createElement("ul");
        result.items.slice(0, 3).forEach(function (item) {
          var li = document.createElement("li");
          li.textContent = sec.line(item, data) || "Unnamed entry";
          ul.appendChild(li);
        });
        block.appendChild(ul);
        if (result.items.length > 3) {
          detail.textContent = "and " + (result.items.length - 3) + " more";
          block.appendChild(detail);
        }
      }
      body.appendChild(block);
    });
  }

  // ---------- Record at a glance ----------

  function buildStats(data) {
    var wrap = document.createElement("section");
    wrap.id = "insights-stats";
    wrap.className = "stats";
    wrap.setAttribute("aria-label", "Your record at a glance");

    var tests = {};
    data.results.items.forEach(function (obs) {
      var key = codeKey(obs.code);
      if (key) tests[key] = true;
    });
    var activeProblems = data.problems.items.filter(function (c) {
      return /active|recurrence|relapse/i.test(codeText(c.clinicalStatus));
    }).length;
    var medNames = {};
    data.medications.items.forEach(function (m) {
      if (m.status === "active") medNames[medicationName(m, data.medications.included).toLowerCase()] = true;
    });

    wrap.appendChild(tile("Tests & vitals", data.results, Object.keys(tests).length,
      data.results.items.length + " results loaded", "#step-review", "i-results"));
    wrap.appendChild(tile("Active problems", data.problems, activeProblems,
      "of " + data.problems.items.length + " problems listed", "#step-check", "i-problems"));
    wrap.appendChild(tile("Allergies", data.allergies, data.allergies.items.length,
      data.allergies.items.length ? "recorded" : "none recorded, not \u201cno allergies\u201d", "#step-check", "i-allergy"));
    wrap.appendChild(tile("Active medicines", data.medications, Object.keys(medNames).length,
      data.medications.items.length + " prescriptions loaded", "#step-check", "i-meds"));
    wrap.appendChild(tile("Vaccines", data.immunizations, data.immunizations.items.length,
      "doses recorded", "#step-check", "i-vaccine"));
    return wrap;
  }

  // A tile never shows "0" for a failed request, and marks counts that
  // stop at the first page with "+".
  function tile(label, result, count, detail, href, icon) {
    var a = document.createElement("a");
    a.className = "stat";
    a.href = href;
    var name = document.createElement("span");
    name.className = "stat-label ico " + icon;
    name.textContent = label;
    var value = document.createElement("span");
    value.className = "stat-value serif";
    var sub = document.createElement("span");
    sub.className = "stat-sub";
    if (result.error) {
      value.textContent = "\u2014";
      sub.textContent = "could not load";
      a.classList.add("stat-error");
    } else {
      value.textContent = count + (result.truncated ? "+" : "");
      sub.textContent = result.truncated ? detail + " (first page only)" : detail;
    }
    a.appendChild(name);
    a.appendChild(value);
    a.appendChild(sub);
    return a;
  }

  // ---------- Lab trend chart ----------

  // Tests with at least two numeric values in the same unit can be charted.
  function chartableSeries(items) {
    var groups = {};
    items.forEach(function (obs) {
      var q = obs.valueQuantity;
      var date = obsDate(obs);
      if (!q || typeof q.value !== "number" || !date) return;
      var key = codeKey(obs.code);
      if (!key) return;
      if (!groups[key]) groups[key] = { name: codeText(obs.code) || "Unnamed test", byUnit: {} };
      var unit = q.unit || q.code || "";
      (groups[key].byUnit[unit] = groups[key].byUnit[unit] || []).push(obs);
    });
    var series = [];
    Object.keys(groups).forEach(function (key) {
      var g = groups[key];
      var unit = Object.keys(g.byUnit).sort(function (a, b) { return g.byUnit[b].length - g.byUnit[a].length; })[0];
      var points = g.byUnit[unit].slice().sort(function (a, b) { return obsDate(a).localeCompare(obsDate(b)); });
      if (points.length >= 2) series.push({ key: key, name: g.name, unit: unit, points: points });
    });
    series.sort(function (a, b) { return b.points.length - a.points.length || a.name.localeCompare(b.name); });
    return series;
  }

  function buildTrend(result) {
    var box = document.createElement("div");
    box.id = "insights-trend";
    box.className = "trend";

    var head = document.createElement("div");
    head.className = "trend-head";
    var title = document.createElement("h3");
    title.className = "serif";
    title.textContent = "Trend over time";
    head.appendChild(title);
    box.appendChild(head);

    if (result.error) {
      box.appendChild(note("Trends are not available because test results could not be loaded."));
      return box;
    }
    var series = chartableSeries(result.items);
    if (!series.length) {
      box.appendChild(note("Not enough repeated number results in this record to draw a trend (a test needs at least two values)."));
      return box;
    }

    var select = document.createElement("select");
    select.setAttribute("aria-label", "Choose a test to chart");
    series.forEach(function (s, i) {
      var option = document.createElement("option");
      option.value = String(i);
      option.textContent = s.name + " (" + s.points.length + ")";
      select.appendChild(option);
    });
    head.appendChild(select);

    var chart = document.createElement("div");
    chart.className = "trend-chart";
    box.appendChild(chart);
    var caption = note("");
    box.appendChild(caption);
    var tableBox = document.createElement("details");
    tableBox.className = "trend-table";
    box.appendChild(tableBox);

    function show(i) {
      var s = series[i];
      drawChart(chart, s);
      var range = rangeFor(s);
      caption.textContent = s.points.length + " values from your record"
        + (result.truncated ? " (from the first " + result.items.length + " results loaded)" : "")
        + ". " + (range ? "The shaded band is the reference range stated in the record." : "No reference range is stated in the record, so no normal band is shown.");
      fillTable(tableBox, s);
    }
    select.addEventListener("change", function () { show(Number(select.value)); });
    show(0);
    return box;
  }

  function rangeFor(s) {
    for (var i = s.points.length - 1; i >= 0; i--) {
      var r = (s.points[i].referenceRange || [])[0];
      if (r && ((r.low && typeof r.low.value === "number") || (r.high && typeof r.high.value === "number"))) {
        return { low: r.low && r.low.value, high: r.high && r.high.value };
      }
    }
    return null;
  }

  function drawChart(holder, s) {
    holder.textContent = "";
    var W = 900, H = 250, m = { top: 16, right: 96, bottom: 30, left: 44 };
    var iw = W - m.left - m.right, ih = H - m.top - m.bottom;
    var times = s.points.map(function (p) { return Date.parse(obsDate(p)); });
    var values = s.points.map(function (p) { return p.valueQuantity.value; });
    var range = rangeFor(s);

    var lo = Math.min.apply(null, values), hi = Math.max.apply(null, values);
    if (range && typeof range.low === "number") lo = Math.min(lo, range.low);
    if (range && typeof range.high === "number") hi = Math.max(hi, range.high);
    var ticks = niceTicks(lo, hi, 4);
    var y0 = ticks[0], y1 = ticks[ticks.length - 1];
    var t0 = Math.min.apply(null, times), t1 = Math.max.apply(null, times);
    if (t0 === t1) { t0 -= 864e5; t1 += 864e5; }
    function x(t) { return m.left + (t - t0) / (t1 - t0) * iw; }
    function y(v) { return m.top + ih - (v - y0) / (y1 - y0) * ih; }

    var svg = el("svg", { viewBox: "0 0 " + W + " " + H, role: "img",
      "aria-label": s.name + " over time, " + s.points.length + " values" });

    if (range) {
      var bandTop = y(typeof range.high === "number" ? range.high : y1);
      var bandBottom = y(typeof range.low === "number" ? range.low : y0);
      svg.appendChild(el("rect", { x: m.left, y: bandTop, width: iw, height: Math.max(0, bandBottom - bandTop), class: "band" }));
    }
    ticks.forEach(function (v) {
      svg.appendChild(el("line", { x1: m.left, x2: m.left + iw, y1: y(v), y2: y(v), class: "grid" }));
      var label = el("text", { x: m.left - 8, y: y(v) + 4, class: "axis", "text-anchor": "end" });
      label.textContent = fmt(v);
      svg.appendChild(label);
    });
    [t0, t1].forEach(function (t, i) {
      var label = el("text", { x: x(t), y: H - 8, class: "axis", "text-anchor": i ? "end" : "start" });
      label.textContent = shortDate(new Date(t).toISOString());
      svg.appendChild(label);
    });

    var d = s.points.map(function (p, i) { return (i ? "L" : "M") + x(times[i]).toFixed(1) + " " + y(values[i]).toFixed(1); }).join(" ");
    svg.appendChild(el("path", { d: d, class: "line" }));
    s.points.forEach(function (p, i) {
      svg.appendChild(el("circle", { cx: x(times[i]), cy: y(values[i]), r: 5, class: "dot" }));
    });
    var last = s.points.length - 1;
    var endLabel = el("text", { x: x(times[last]) + 10, y: y(values[last]) + 4, class: "end-label" });
    endLabel.textContent = fmt(values[last]) + (s.unit ? " " + s.unit : "");
    svg.appendChild(endLabel);

    // Hover layer: crosshair on the nearest date plus a tooltip.
    var cross = el("line", { y1: m.top, y2: m.top + ih, class: "cross", visibility: "hidden" });
    var focus = el("circle", { r: 7, class: "focus", visibility: "hidden" });
    svg.appendChild(cross);
    svg.appendChild(focus);
    var hit = el("rect", { x: m.left, y: 0, width: iw, height: H, class: "hit" });
    svg.appendChild(hit);
    holder.appendChild(svg);

    var tip = document.createElement("div");
    tip.className = "tip";
    tip.hidden = true;
    holder.appendChild(tip);

    function move(evt) {
      var box = svg.getBoundingClientRect();
      var px = (evt.clientX - box.left) / box.width * W;
      var best = 0;
      times.forEach(function (t, i) { if (Math.abs(x(t) - px) < Math.abs(x(times[best]) - px)) best = i; });
      var cx = x(times[best]), cy = y(values[best]);
      cross.setAttribute("x1", cx); cross.setAttribute("x2", cx); cross.setAttribute("visibility", "visible");
      focus.setAttribute("cx", cx); focus.setAttribute("cy", cy); focus.setAttribute("visibility", "visible");
      var flag = flagFor(s.points[best]);
      tip.innerHTML = "";
      var strong = document.createElement("strong");
      strong.textContent = quantityText(s.points[best].valueQuantity);
      tip.appendChild(strong);
      tip.appendChild(document.createTextNode(" · " + formatDate(obsDate(s.points[best])) + (flag ? " · " + flag : "")));
      tip.hidden = false;
      var left = cx / W * box.width, top = cy / H * box.height;
      tip.style.left = Math.min(Math.max(left, 70), box.width - 70) + "px";
      tip.style.top = top + "px";
    }
    function leave() {
      cross.setAttribute("visibility", "hidden");
      focus.setAttribute("visibility", "hidden");
      tip.hidden = true;
    }
    hit.addEventListener("pointermove", move);
    hit.addEventListener("pointerleave", leave);
  }

  function fillTable(details, s) {
    details.textContent = "";
    var summaryEl = document.createElement("summary");
    summaryEl.textContent = "Show these values as a table";
    details.appendChild(summaryEl);
    var table = document.createElement("table");
    table.innerHTML = "<thead><tr><th>Date</th><th>" + "Value" + "</th><th>Flag</th></tr></thead>";
    var body = document.createElement("tbody");
    s.points.slice().reverse().forEach(function (p) {
      var row = document.createElement("tr");
      [formatDate(obsDate(p)), quantityText(p.valueQuantity), flagFor(p)].forEach(function (text) {
        var td = document.createElement("td");
        td.textContent = text;
        row.appendChild(td);
      });
      body.appendChild(row);
    });
    table.appendChild(body);
    details.appendChild(table);
  }

  // ---------- small helpers ----------

  function niceTicks(lo, hi, count) {
    if (lo === hi) { lo -= 1; hi += 1; }
    var span = hi - lo;
    var step = Math.pow(10, Math.floor(Math.log10(span / count)));
    [1, 2, 2.5, 5, 10].some(function (f) {
      if (span / (step * f) <= count) { step *= f; return true; }
      return false;
    });
    var start = Math.floor(lo / step) * step, end = Math.ceil(hi / step) * step;
    var out = [];
    for (var v = start; v <= end + step / 2; v += step) out.push(Math.round(v * 1e6) / 1e6);
    return out;
  }

  function fmt(v) {
    return Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
  }

  function shortDate(value) {
    var months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    var parts = value.slice(0, 10).split("-");
    return months[Number(parts[1]) - 1] + " " + parts[0];
  }

  function note(text) {
    var p = document.createElement("p");
    p.className = "note";
    p.textContent = text;
    return p;
  }

  function el(name, attrs) {
    var node = document.createElementNS(SVG, name);
    Object.keys(attrs).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    return node;
  }
})();
