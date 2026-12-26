// Record counts, lab trend chart and "choose what to share" for My Visit Prep.
// Kept in its own file to separate presentation logic from SMART retrieval.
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
    ["insights-trend", "insights-read", "share-choice", "visit-checklist"].forEach(function (id) {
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
    read.insertAdjacentElement("afterend", buildVisitChecklist(data));

    var shareButton = document.getElementById("share");
    shareButton.parentNode.insertAdjacentElement("beforebegin", buildShareChoice(data));
    document.getElementById("share-choice").dispatchEvent(new Event("refresh-preview"));

    polishResults(data.results);
    ["problems", "allergies", "medications", "immunizations"].forEach(polishList);
    addMedicationCaution(data.medications);
    setupStepBar();
    addPrintButton();
  }

  // ---------- Shared helpers for the polish below ----------

  // How much a series changes relative to its size (0 = flat).
  function spread(s) {
    var vals = s.points.map(function (p) { return p.valueQuantity.value; });
    var hi = Math.max.apply(null, vals), lo = Math.min.apply(null, vals);
    return hi === lo ? 0 : (hi - lo) / (Math.abs(hi) || 1);
  }

  function category(obs) {
    var codes = [];
    (obs.category || []).forEach(function (c) {
      (c.coding || []).forEach(function (cd) { codes.push(cd.code); });
    });
    if (codes.indexOf("laboratory") !== -1) return "Lab";
    if (codes.indexOf("vital-signs") !== -1) return "Vital";
    if (codes.indexOf("survey") !== -1) return "Survey";
    return "Other";
  }

  // "Cholesterol in HDL [Mass/volume] in Serum or Plasma" -> "Cholesterol in HDL"
  function tidyName(name) {
    // Keeps short codes such as [AUDIT-C] or [PRAPARE]; drops unit notes such as [Mass/volume].
    var short = name.replace(/\s*\[([^\]]*)\]/g, function (all, inner) { return /^[A-Z0-9-]+$/.test(inner) ? all : ""; }).replace(/\s+in (Serum|Plasma|Blood|Serum or Plasma|Red Blood Cells)( by .*)?$/i, "").trim();
    return short || name;
  }

  function moreButton(total, shown, onToggle) {
    var button = document.createElement("button");
    button.type = "button";
    button.className = "btn-soft more";
    var open = false;
    function label() { button.textContent = open ? "Show fewer" : "Show all " + total; }
    button.addEventListener("click", function () { open = !open; label(); onToggle(open); });
    label();
    return button;
  }

  // ---------- Latest results: category filter, tidy rows, show 10 first ----------

  function polishResults(result) {
    var holder = document.getElementById("latest-results");
    var table = holder.querySelector("table");
    if (!table || result.error) return;
    table.classList.add("results-table");

    // Same choice of rows as showLatestResults() in index.html: newest value per test.
    var seen = {}, rowsObs = [];
    sortNewestFirst(result.items).forEach(function (obs) {
      var key = codeKey(obs.code);
      if (!key || seen[key] || !hasValue(obs)) return;
      seen[key] = true;
      rowsObs.push(obs);
    });
    var rows = Array.prototype.slice.call(table.tBodies[0].rows);
    if (rows.length !== rowsObs.length) return;

    var counts = { All: rows.length };
    rows.forEach(function (row, i) {
      var cat = category(rowsObs[i]);
      row.dataset.cat = cat;
      counts[cat] = (counts[cat] || 0) + 1;
      var nameCell = row.cells[0], valueCell = row.cells[1], dateCell = row.cells[2];
      var full = nameCell.textContent;
      nameCell.textContent = "";
      var nm = document.createElement("span");
      nm.className = "test-name";
      nm.textContent = tidyName(full);
      nm.title = full;
      var tag = document.createElement("span");
      tag.className = "cat cat-" + cat.toLowerCase();
      tag.textContent = { Lab: "Lab", Vital: "Vital sign", Survey: "Questionnaire", Other: "Other" }[cat];
      nameCell.appendChild(nm);
      nameCell.appendChild(tag);
      var value = valueCell.textContent;
      valueCell.textContent = "";
      var clamp = document.createElement("span");
      clamp.className = "clamp";
      clamp.textContent = value;
      clamp.title = value;
      valueCell.appendChild(clamp);
      dateCell.classList.add("nowrap");
      // Outdated data: say so when the newest value is more than a year old.
      var when = Date.parse(obsDate(rowsObs[i]));
      if (when && Date.now() - when > 365 * 864e5) {
        var old = document.createElement("span");
        old.className = "age-tag";
        old.textContent = "Over a year old";
        old.title = "This is the newest value in the record, but it may not reflect today.";
        dateCell.appendChild(old);
        row.classList.add("is-old");
      }
    });

    var LIMIT = 10, current = "All", expanded = false;
    var bar = document.createElement("div");
    bar.className = "filters";
    bar.setAttribute("role", "group");
    bar.setAttribute("aria-label", "Filter results by type");
    ["All", "Lab", "Vital", "Survey", "Other"].forEach(function (cat) {
      if (!counts[cat]) return;
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chip" + (cat === "All" ? " is-on" : "");
      b.textContent = { All: "All", Lab: "Lab tests", Vital: "Vital signs", Survey: "Questionnaires", Other: "Other" }[cat] + " " + counts[cat];
      b.addEventListener("click", function () {
        current = cat;
        bar.querySelectorAll(".chip").forEach(function (c) { c.classList.toggle("is-on", c === b); });
        apply();
      });
      bar.appendChild(b);
    });
    holder.insertBefore(bar, table);
    var oldCount = rows.filter(function (r) { return r.classList.contains("is-old"); }).length;
    if (oldCount) {
      var oldNote = note(oldCount + " of these " + rows.length + " tests were last done more than a year ago. They are the newest values in the record, but may not show how you are today.");
      oldNote.classList.add("warn");
      holder.insertBefore(oldNote, bar.nextSibling);
    }

    var footer = document.createElement("div");
    footer.className = "table-foot";
    holder.appendChild(footer);

    var toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "btn-soft more";
    toggle.addEventListener("click", function () { expanded = !expanded; apply(); });
    footer.appendChild(toggle);

    function apply() {
      var visible = rows.filter(function (r) { return current === "All" || r.dataset.cat === current; });
      rows.forEach(function (r) { r.classList.add("is-filtered"); r.classList.remove("is-collapsed"); });
      visible.forEach(function (r, i) {
        r.classList.remove("is-filtered");
        r.classList.toggle("is-collapsed", !expanded && i >= LIMIT);
      });
      toggle.hidden = visible.length <= LIMIT;
      toggle.textContent = expanded ? "Show fewer" : "Show all " + visible.length + " tests";
    }
    apply();
  }

  // ---------- Problems, allergies, medications, immunizations ----------

  var STATUS = /^(.*) \((active|resolved|inactive|remission|recurrence|relapse|stopped|completed|on-hold|cancelled|entered-in-error|draft|unknown|status not recorded)(?:, ([^)]*))?\)(.*)$/i;

  function polishList(id) {
    var list = document.getElementById(id);
    if (!list) return;
    var items = Array.prototype.slice.call(list.children).filter(function (li) { return !li.classList.contains("error"); });
    items.forEach(function (li) {
      var text = li.textContent;
      if (text === "None recorded in this record") { li.classList.add("empty-item"); return; }
      var name = text, status = "", meta = "";
      var m = text.match(STATUS);
      if (m) {
        name = m[1];
        status = m[2].toLowerCase();
        meta = [m[3], m[4].replace(/^[,\s]+/, "")].filter(Boolean).join(" · ");
      } else if (text.indexOf(" \u2014 ") !== -1) {
        name = text.split(" \u2014 ")[0];
        meta = text.split(" \u2014 ").slice(1).join(" \u2014 ");
      }
      li.textContent = "";
      li.classList.add("rich");
      var top = document.createElement("span");
      top.className = "item-top";
      var nm = document.createElement("span");
      nm.className = "item-name";
      nm.textContent = name.replace(/ \((disorder|finding|situation)\)$/i, "");
      top.appendChild(nm);
      if (status) {
        var pill = document.createElement("span");
        pill.className = "status status-" + (/^(active|recurrence|relapse|on-hold)$/.test(status) ? "on" : "off");
        pill.textContent = status;
        top.appendChild(pill);
      }
      li.appendChild(top);
      if (meta) {
        var sub = document.createElement("span");
        sub.className = "item-meta";
        sub.textContent = meta;
        li.appendChild(sub);
      }
    });

    // Problems: active first. Immunizations: newest first. Order within a group is kept.
    if (id === "problems" || id === "immunizations") {
      var keyed = items.map(function (li, i) {
        var pill = li.querySelector(".status");
        var meta = li.querySelector(".item-meta");
        var when = meta ? Date.parse(meta.textContent.replace(/^since /, "")) || 0 : 0;
        return { li: li, i: i, active: pill && pill.classList.contains("status-on") ? 0 : 1, when: when };
      });
      keyed.sort(function (a, b) {
        if (id === "problems") return a.active - b.active || a.i - b.i;
        return b.when - a.when || a.i - b.i;
      });
      items = keyed.map(function (k) { return k.li; });
      items.forEach(function (li) { list.appendChild(li); });
    }

    var LIMIT = 6;
    if (items.length > LIMIT) {
      items.forEach(function (li, i) { if (i >= LIMIT) li.classList.add("is-collapsed"); });
      var wrap = document.createElement("div");
      wrap.className = "list-foot";
      wrap.appendChild(moreButton(items.length, LIMIT, function (open) {
        items.forEach(function (li, i) { if (i >= LIMIT) li.classList.toggle("is-collapsed", !open); });
      }));
      list.insertAdjacentElement("afterend", wrap);
    }
  }

  // ---------- Incomplete data: a prescription is not proof of taking it ----------

  function addMedicationCaution(result) {
    var list = document.getElementById("medications");
    if (!list || document.getElementById("med-caution") || result.error || !result.items.length) return;
    var box = document.createElement("p");
    box.id = "med-caution";
    box.className = "caution";
    box.textContent = "These are prescriptions in your record (MedicationRequest). A prescription shows a medicine was ordered. "
      + "It does not confirm you are taking it now, and it will not include medicines from other clinics or over the counter. "
      + "Bring your actual medicine list to the visit.";
    list.insertAdjacentElement("beforebegin", box);
  }

  // ---------- Step bar: highlight the step on screen ----------

  function setupStepBar() {
    var links = Array.prototype.slice.call(document.querySelectorAll(".steps a"));
    if (!links.length || !("IntersectionObserver" in window)) return;
    links[0].classList.add("is-on");
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        links.forEach(function (a) { a.classList.toggle("is-on", a.getAttribute("href") === "#" + entry.target.id); });
      });
    }, { rootMargin: "-30% 0px -60% 0px" });
    ["step-review", "step-check", "step-share"].forEach(function (id) {
      var node = document.getElementById(id);
      if (node) observer.observe(node);
    });
  }

  // ---------- Print a paper copy for the visit ----------

  function addPrintButton() {
    if (document.getElementById("print-summary")) return;
    var signOut = document.getElementById("sign-out");
    var actions = document.createElement("div");
    actions.className = "banner-actions";
    var button = document.createElement("button");
    button.type = "button";
    button.id = "print-summary";
    button.className = "btn-ghost";
    button.textContent = "Print summary";
    button.addEventListener("click", function () { window.print(); });
    signOut.parentNode.insertBefore(actions, signOut);
    actions.appendChild(button);
    actions.appendChild(signOut);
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
      input.checked = false;
      label.appendChild(input);
      var text = document.createElement("span");
      text.textContent = sec.label + " (" + (result.error ? "not loaded" : result.items.length + (result.truncated ? "+" : "")) + ")";
      label.appendChild(text);
      list.appendChild(label);
    });
    box.appendChild(list);

    var fixed = note("Select the sections you want to share. Name, gender and birth date (if recorded) are included for identification. Source patient identifiers, contact details and addresses are excluded.");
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
    }
    list.addEventListener("change", function () {
      refresh();
      if (typeof window.invalidateShare === "function") window.invalidateShare();
    });
    box.addEventListener("refresh-preview", refresh);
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
        result.items.forEach(function (item) {
          var li = document.createElement("li");
          li.textContent = sec.line(item, data) || "Unnamed entry";
          ul.appendChild(li);
        });
        block.appendChild(ul);
        if (result.truncated) {
          detail.textContent = "Only the first page was retrieved; more entries may exist.";
          block.appendChild(detail);
        }
      }
      body.appendChild(block);
    });
  }

  // ---------- Patient-owned appointment preparation ----------
  function buildVisitChecklist(data) {
    var box = document.createElement("section");
    box.id = "visit-checklist";
    box.className = "card visit-checklist";
    var heading = document.createElement("h2");
    heading.textContent = "Prepare for your appointment";
    box.appendChild(heading);
    box.appendChild(note("Use these reminders to prepare for a conversation with your care team. Your checkmarks stay on this page and are not sent or shared."));
    var old = data.results.items.some(function(obs){var t=Date.parse(obsDate(obs)); return Number.isFinite(t) && Date.now()-t>365*864e5;});
    var reminders = [
      "Confirm your actual medication list, including over-the-counter medicines.",
      data.allergies.error || !data.allergies.items.length ? "Tell your care team about allergies; the available record does not confirm whether you have any." : "Review recorded allergies and confirm they are up to date.",
      old ? "Ask your care team whether older test results need to be discussed or updated." : "Review test dates and note any questions about your results.",
      "Prepare questions, bring relevant missing records, and choose what to share."
    ];
    var progress = note("0 of " + reminders.length + " complete");
    progress.setAttribute("aria-live","polite");
    var list=document.createElement("div");
    list.className="visit-checklist-items";
    reminders.forEach(function(text){
      var label=document.createElement("label"), check=document.createElement("input"), description=document.createElement("span");
      check.type="checkbox"; description.textContent=text;
      label.append(check,description);list.appendChild(label);
      check.addEventListener("change",function(){
        progress.textContent=list.querySelectorAll("input:checked").length+" of "+reminders.length+" complete";
      });
    });
    box.append(list,progress);
    return box;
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
      var codes = (c.clinicalStatus && c.clinicalStatus.coding || []).map(function(cd){return cd.code;});
      return codes.some(function(code){return ["active","recurrence","relapse"].indexOf(code) !== -1;});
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
    wrap.appendChild(tile("Medicines with active prescriptions", data.medications, Object.keys(medNames).length,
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
      sub.textContent = result.truncated ? detail.replace(/^(\d+) (\w+) loaded$/, "first $1 $2 loaded") : detail;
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
      if (points.length >= 2) {
        var vals = points.map(function (p) { return p.valueQuantity.value; });
        series.push({ key: key, name: g.name, unit: unit, points: points, cat: category(points[0]),
          varies: Math.max.apply(null, vals) !== Math.min.apply(null, vals) });
      }
    });
    var rank = { Lab: 0, Vital: 1, Survey: 2, Other: 3 };
    series.sort(function (a, b) {
      var sa = /score/i.test(a.unit) ? 1 : 0, sb = /score/i.test(b.unit) ? 1 : 0;
      return rank[a.cat] - rank[b.cat] || sa - sb || b.points.length - a.points.length || spread(b) - spread(a) || a.name.localeCompare(b.name);
    });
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
    var groups = {};
    series.forEach(function (s, i) {
      var label = { Lab: "Lab tests", Vital: "Vital signs", Survey: "Questionnaires", Other: "Other" }[s.cat];
      if (!groups[label]) {
        groups[label] = document.createElement("optgroup");
        groups[label].label = label;
        select.appendChild(groups[label]);
      }
      var option = document.createElement("option");
      option.value = String(i);
      option.textContent = tidyName(s.name) + " · " + s.points.length + " values";
      groups[label].appendChild(option);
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
        + ". " + (range ? "The shaded band uses the most recent compatible reference range provided in this series; earlier measurements may have different ranges." : "No reference range is stated in the record, so no normal band is shown.");
      fillTable(tableBox, s);
    }
    select.addEventListener("change", function () { show(Number(select.value)); });
    show(0);
    return box;
  }

  function rangeFor(s) {
    for (var i = s.points.length - 1; i >= 0; i--) {
      var r = (s.points[i].referenceRange || [])[0];
      if (r) {
        var q = s.points[i].valueQuantity;
        var low = r.low && compatibleQuantity(q,r.low) && typeof r.low.value === "number" ? r.low.value : undefined;
        var high = r.high && compatibleQuantity(q,r.high) && typeof r.high.value === "number" ? r.high.value : undefined;
        if (low !== undefined || high !== undefined) return {low:low,high:high};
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
      label.textContent = fmt(v, ticks[1] - ticks[0]);
      svg.appendChild(label);
    });
    var lastX = -Infinity;
    times.forEach(function (t, i) {
      var px = x(t), isEnd = i === times.length - 1;
      if (px - lastX < 80 && !isEnd) return;
      if (isEnd && px - lastX < 80 && i > 0) {
        var prev = svg.querySelector(".axis.date:last-of-type");
        if (prev && times.length > 1) prev.remove();
      }
      var label = el("text", { x: px, y: H - 8, class: "axis date", "text-anchor": i === 0 ? "start" : isEnd ? "end" : "middle" });
      label.textContent = shortDate(obsDate(s.points[i]));
      svg.appendChild(label);
      lastX = px;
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
    // A minimum span of 10% of the value stops tiny changes (30.19 vs 30.21)
    // from being drawn as a steep rise.
    var mid = (lo + hi) / 2, minSpan = Math.max(Math.abs(mid) * 0.1, 1);
    if (hi - lo < minSpan) { lo = mid - minSpan / 2; hi = mid + minSpan / 2; }
    if (lo < 0 && Math.min(lo, hi) >= -minSpan && mid > 0) { hi -= lo; lo = 0; }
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

  function fmt(v, step) {
    var decimals = step ? Math.min(2, Math.max(0, -Math.floor(Math.log10(step) + 1e-9))) : (Math.abs(v) >= 100 ? 0 : 1);
    return v.toFixed(decimals);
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
