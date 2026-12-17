/* Dojo: a visual-novel lesson screen (teacher sprite, lesson menu, dialogue box) with a Python
   sandbox (Pyodide, loaded on demand) and multiple-choice / type-the-output panels.
   The Academy and the Training Grounds are both instances: window.Dojo(config) returns { open, close }.
   config: { id, title, kicker, bg, sprite, teacher, lessons, field (profile key), welcome(name) -> lines } */
(function () {
  "use strict";
  var PYODIDE_CDN = "https://cdn.jsdelivr.net/pyodide/v0.26.2/full/";
  var PYODIDE_LOCAL = new URL("vendor/pyodide/", location.href).href;
  var py = null, pyLoading = null;
  var RANK_NAMES = { D: "D-rank", C: "C-rank", B: "B-rank", A: "A-rank" };

  function sting() { if (window.playSting) window.playSting(); }
  function unsting() { if (window.stopSting) window.stopSting(); }
  function sfx(id, vol) { if (window.playSfx) return window.playSfx(id, vol); var a = document.getElementById(id).cloneNode(); var m = document.getElementById("audio"); a.volume = vol * (m.muted ? 0 : m.volume); a.play().catch(function () {}); }
  function esc(t) { return String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;"); }

  function loadPy(status) {
    if (py) return Promise.resolve(py);
    if (pyLoading) return pyLoading;
    status.textContent = "Loading Python…";
    pyLoading = new Promise(function (resolve, reject) {
      function attempt(base, fallback) {
        var s = document.createElement("script"); s.src = base + "pyodide.js";
        s.onload = function () { window.loadPyodide({ indexURL: base }).then(function (p) { py = p; resolve(py); }, function (e) { fallback ? attempt(fallback, null) : reject(e); }); };
        s.onerror = function () { fallback ? attempt(fallback, null) : reject(new Error("pyodide script failed")); };
        document.head.appendChild(s);
      }
      attempt(PYODIDE_CDN, PYODIDE_LOCAL);
    });
    return pyLoading;
  }
  // Runs prelude (hidden helpers) then the student's code in a fresh namespace.
  function execute(prelude, src) {
    var ns = py.globals.get("dict")();
    py.runPython("import sys, io\nsys.stdout = io.StringIO()\nsys.stderr = io.StringIO()");
    var threw = null;
    try {
      if (prelude) py.runPython(prelude, { globals: ns });
      py.runPython(src, { globals: ns });
    } catch (e) { threw = e; }
    var text = py.runPython("sys.stdout.getvalue()"), errText = py.runPython("sys.stderr.getvalue()");
    py.runPython("sys.stdout = sys.__stdout__\nsys.stderr = sys.__stderr__");
    // with stderr captured, Pyodide puts the traceback there and leaves the error's message empty
    return { out: text, error: threw ? trimTrace(errText || String(threw.message || threw)) : null, ns: ns };
  }
  function trimTrace(text) {
    var lines = String(text || "").split("\n"), keep = [], inUser = false;
    lines.forEach(function (l) { if (/File "<exec>"/.test(l)) inUser = true; if (inUser && l.trim() && l.trim() !== "PythonError") keep.push(l.replace(/File "<exec>", /, "")); });
    if (keep.length) return keep.join("\n");
    var nonblank = lines.filter(function (l) { return l.trim(); });
    return nonblank.length ? nonblank[nonblank.length - 1] : "Something went wrong while running your code.";
  }
  function userError(e) { return trimTrace(String(e.message || e)); }
  function failReason(e) {
    var msg = String(e.message || e); var m = msg.match(/AssertionError: (.*)$/m);
    var nm = msg.match(/NameError: name '([^']+)' is not defined/), at = msg.match(/AttributeError: (.*)$/m);
    return m ? m[1] : nm ? "The checker couldn't find `" + nm[1] + "` — define it with exactly that name." : at ? at[1] : (msg.split("\n").filter(function (l) { return l.trim() && l.trim() !== "PythonError"; }).slice(-1)[0] || "Check the output and try again.");
  }

  var TEMPLATE = function (c) { return '' +
    '<div class="acad-bg" aria-hidden="true" style="background-image:url(' + c.bg + ')"></div>' +
    '<header class="res-head acad-head"><div><p class="kicker">' + c.kicker + '</p><h2 class="res-h">' + c.title + '</h2></div>' +
    '<a class="go res-back acad-back" href="#"><i aria-hidden="true">火</i>Back to the village</a></header>' +
    '<div class="acad-body"><img class="iruka sprite" src="' + c.sprite + '" alt=""><nav class="acad-menu menu-box" aria-label="Lessons"></nav></div>' +
    '<div class="vn"><div class="vn-name">' + c.teacher + '</div><p class="vn-text"></p><button class="vn-next" type="button" aria-label="Continue">▼</button></div>' +
    '<div class="panel-wrap acad-wrap" hidden><article class="res-card panel sandbox">' +
      '<button class="panel-x" type="button" aria-label="Close">✕</button>' +
      '<h3 class="sb-title">Problem</h3><p class="sb-task"></p><div class="sb-examples" hidden></div><div class="sb-provided" hidden><div class="sb-label">Provided for you (already defined)</div><pre><code></code></pre></div>' +
      '<div class="mc" hidden><pre class="mc-code"></pre><p class="mc-q"></p><div class="mc-choices"></div><p class="mc-explain" hidden></p>' +
        '<div class="creator-actions"><button class="go mc-submit" type="button"><i aria-hidden="true">火</i>Submit</button><button class="btn-ghost mc-solution" type="button">Show solution</button><button class="btn-ghost ask-sensei" type="button">Ask a sensei</button><span class="res-saved mc-status" aria-live="polite"></span></div></div>' +
      '<div class="sb-grid"><div class="sb-editor"><div class="sb-label">main.py</div><textarea class="sb-code" spellcheck="false" autocapitalize="off" autocomplete="off"></textarea></div>' +
        '<div class="sb-output"><div class="sb-label">Output</div><pre class="sb-out"></pre></div></div><div class="sb-solbox" hidden><div class="sb-label">One way to solve it <small>— your code is untouched; read it, then write it yourself</small></div><pre class="sb-sol"><code></code></pre></div>' +
      '<div class="creator-actions sb-actions"><button class="btn-ghost sb-run" type="button">▶ Run</button><button class="go sb-submit" type="button"><i aria-hidden="true">火</i>Submit</button>' +
        '<button class="btn-ghost sb-hint" type="button" hidden>Hint</button><button class="btn-ghost sb-solution" type="button">Show solution</button><button class="btn-ghost ask-sensei" type="button">Ask a sensei</button><button class="btn-ghost sb-reset" type="button">Clear</button><span class="res-saved sb-status" aria-live="polite"></span></div>' +
      '<p class="sb-hinttext" hidden></p><div class="sb-guide" hidden><div class="guide-steps"></div><div class="creator-actions"><button class="go guide-done" type="button"><i aria-hidden="true">火</i>Mark as done</button><button class="btn-ghost ask-sensei" type="button">Ask a sensei</button><span class="res-saved guide-status" aria-live="polite"></span></div></div><div class="sensei-root"></div></article></div>'; };

  window.Dojo = function (c) {
    var S = window.Shinobi, L = c.lessons;
    var root = document.getElementById(c.id); root.innerHTML = TEMPLATE(c);
    var $ = function (sel) { return root.querySelector(sel); };
    var menu = $(".menu-box"), vnText = $(".vn-text"), vnNext = $(".vn-next");
    var wrap = $(".acad-wrap"), code = $(".sb-code"), out = $(".sb-out"), status = $(".sb-status");
    var hintBtn = $(".sb-hint"), hintText = $(".sb-hinttext"), mc = $(".mc"), sbGrid = $(".sb-grid"), mcStatus = $(".mc-status");
    var current = null, openRank = null, openTopic = null;
    var ed = window.CodeEditor(code);
    var prepared = null;
    function readyPy(st) {
      return loadPy(st).then(function (p) {
        if (!c.prepare) return p;
        if (!prepared) { st.textContent = c.prepareLabel || "Preparing…"; prepared = c.prepare(p, st).then(function () { return p; }, function (e) { prepared = null; throw e; }); }
        return prepared;
      });
    }
    var guide = $(".sb-guide"), guideSteps = $(".guide-steps"), guideStatus = $(".guide-status");
    var solbox = $(".sb-solbox"), solBtn = $(".sb-solution");

    /* ---------- drafts: what you typed is kept per problem, in this browser and on your profile ---------- */
    function draftKey(p) { return "draft:" + c.field + ":" + p.id; }
    function loadDraft(p) {
      // an empty editor is never worth restoring: fall back to the starter
      var local = null; try { local = localStorage.getItem(draftKey(p)); } catch (e) {}
      if (local !== null && local.trim()) return local;
      var d = S.profile && S.profile.drafts && S.profile.drafts[c.field];
      return d && typeof d[p.id] === "string" && d[p.id].trim() ? d[p.id] : null;
    }
    var draftTimer = null, draftDirty = false;
    function storeDraft(now) {
      if (!current || current.type === "mc" || current.type === "output") return;
      var p = current, v = ed.value;
      try { if (v === (p.starter || "")) localStorage.removeItem(draftKey(p)); else localStorage.setItem(draftKey(p), v); } catch (e) {}
      draftDirty = true; clearTimeout(draftTimer);
      var flush = function () { if (!draftDirty) return; draftDirty = false; S.saveDraft(c.field, p.id, v).catch(function () {}); };
      if (now) flush(); else draftTimer = setTimeout(flush, 1500);
    }
    code.addEventListener("input", function () { storeDraft(false); });
    window.addEventListener("pagehide", function () { storeDraft(true); });

    var sensei = window.Sensei.mount($(".sensei-root"), {
      key: function () { return c.field + "_" + (current ? current.id : "none"); },
      user: function () { return S.profile && S.profile.name; },
      context: function () {
        var p = current || {};
        var isMC = p.type === "mc" || p.type === "output";
        var problem = { title: p.title, task: isMC ? (p.type === "output" ? "Read the code and type exactly what it prints." : "Read the code and predict the output.") + "\n\n" + (p.code || "") + "\n\n" + (p.question || "") + (p.choices ? "\nChoices: " + p.choices.join(" | ") : "") : p.task,
          examples: p.examples || [], prelude: p.prelude || "", hint: p.hint || "",
          solution: isMC ? (p.type === "output" ? p.expected : "Answer: " + (p.choices ? p.choices[p.answer] : "") + "\n" + (p.explain || "")) : p.solution };
        var mcIn = $(".mc-input");
        return { problem: problem, code: isMC ? (mcIn ? mcIn.value : "") : ed.value, output: isMC ? mcStatus.textContent : out.textContent };
      }
    });
    root.querySelectorAll(".ask-sensei").forEach(function (b) { b.addEventListener("click", function () { sfx("sfx-tap", 0.8); sensei.toggle(); }); });

    function done(id) { return !!(S.profile && S.profile[c.field] && S.profile[c.field][id]); }
    function save(id) { return S.saveProgress(c.field, id); }
    function allProblems(rank) { var r = []; rank.topics.forEach(function (t) { r = r.concat(t.problems); }); return r; }
    function solved(list) { return list.filter(function (p) { return done(p.id); }).length; }

    /* ---------- dialogue ---------- */
    var queue = [], typing = null;
    function say(lines) { queue = [].concat(lines); next(); }
    function next() {
      if (typing) { clearInterval(typing); typing = null; vnText.textContent = vnText.dataset.full; vnNext.hidden = queue.length === 0; return; }
      if (!queue.length) { vnNext.hidden = true; return; }
      var line = queue.shift(), i = 0;
      vnText.dataset.full = line; vnText.textContent = ""; vnNext.hidden = true;
      typing = setInterval(function () { vnText.textContent = line.slice(0, ++i); if (i >= line.length) { clearInterval(typing); typing = null; vnNext.hidden = queue.length === 0; } }, 18);
    }
    vnNext.addEventListener("click", next);
    $(".vn").addEventListener("click", function (e) { if (e.target !== vnNext && (typing || queue.length)) next(); });

    /* ---------- menu ---------- */
    function renderMenu() {
      menu.innerHTML = "";
      var tabs = document.createElement("div"); tabs.className = "ranks";
      L.forEach(function (rank) {
        var all = allProblems(rank), n = solved(all);
        var b = document.createElement("button"); b.type = "button";
        b.className = "rank-tab" + (openRank === rank.id ? " open" : "") + (n === all.length ? " rank-done" : "");
        b.innerHTML = "<b>" + rank.rank + "</b><small>" + esc(rank.short || rank.title) + "</small><span class='rank-p'>" + n + "/" + all.length + "</span>";
        b.title = RANK_NAMES[rank.rank] + ": " + rank.title;
        b.addEventListener("click", function () {
          sfx("sfx-hover", 0.9);
          openRank = rank.id; openTopic = rank.topics.length === 1 ? rank.topics[0].id : null;
          renderMenu(); say([rank.intro, rank.topics.length === 1 ? "Pick a problem." : "Pick a topic."]);
        });
        tabs.appendChild(b);
      });
      menu.appendChild(tabs);
      var rank = L.filter(function (r) { return r.id === openRank; })[0];
      if (!rank) return;
      var title = document.createElement("div"); title.className = "rank-title"; title.textContent = RANK_NAMES[rank.rank] + " · " + rank.title; menu.appendChild(title);
      rank.topics.forEach(function (topic) {
        var n = solved(topic.problems);
        var b = document.createElement("button"); b.type = "button";
        b.className = "lesson" + (openTopic === topic.id ? " open" : "") + (n === topic.problems.length ? " lesson-done" : "");
        b.innerHTML = '<span class="lesson-k">' + (topic.kanji || rank.kanji) + '</span><span class="lesson-t">' + esc(topic.title) + '</span><span class="lesson-p">' + n + "/" + topic.problems.length + "</span>";
        b.addEventListener("click", function () { sfx("sfx-hover", 0.9); openTopic = openTopic === topic.id ? null : topic.id; renderMenu(); if (openTopic && topic.intro) say([topic.intro]); });
        menu.appendChild(b);
        if (openTopic === topic.id) {
          var list = document.createElement("div"); list.className = "problems";
          topic.problems.forEach(function (p, i) {
            var pb = document.createElement("button"); pb.type = "button"; pb.className = "problem" + (done(p.id) ? " done" : "");
            pb.innerHTML = "<span>" + (i + 1) + ". " + esc(p.title) + "</span>";
            pb.addEventListener("click", function () { sfx("sfx-tap", 0.8); openProblem(rank, topic, p); });
            list.appendChild(pb);
          });
          menu.appendChild(list);
        }
      });
    }

    /* ---------- problem panel ---------- */
    function openProblem(rank, topic, p) {
      storeDraft(true);          // save the problem we're leaving BEFORE switching, or its code lands under the new key
      current = p;
      $(".sb-title").textContent = RANK_NAMES[rank.rank] + " · " + p.title;
      var isMC = p.type === "mc" || p.type === "output", isGuide = p.type === "guide";
      mc.hidden = !isMC; sbGrid.hidden = isMC || isGuide; $(".sb-actions").hidden = isMC || isGuide; guide.hidden = !isGuide;
      $(".sb-output .sb-label").textContent = p.type === "server" ? "Requests sent to your server" : "Output";
      hintText.hidden = true; hintText.textContent = "";
      var ex = $(".sb-examples"); ex.innerHTML = ""; ex.hidden = true;
      var prov = $(".sb-provided"); prov.hidden = !p.prelude; if (p.prelude) prov.querySelector("code").innerHTML = window.CodeEditor.highlight(p.prelude.trim());
      solbox.hidden = true; solBtn.textContent = "Show solution"; sensei.close(); sensei.load();
      if (isMC) {
        $(".sb-task").textContent = p.type === "output" ? "Read the code and type exactly what it prints." : "Read the code and predict the output.";
        $(".mc-code").textContent = p.code; $(".mc-q").textContent = p.question;
        var box = $(".mc-choices"); box.innerHTML = "";
        $(".mc-explain").hidden = true; mcStatus.textContent = "";
        if (p.type === "output") {
          var ta = document.createElement("textarea"); ta.className = "mc-input"; ta.rows = Math.max(2, p.expected.split("\n").length + 1);
          ta.placeholder = "type the output here, one line per print"; ta.spellcheck = false; box.appendChild(ta);
          wrap.hidden = false; say(["Type exactly what this prints, line by line. Spacing and capital letters count."]);
          setTimeout(function () { ta.focus(); }, 50); return;
        }
        p.choices.forEach(function (ch, i) {
          var lab = document.createElement("label"); lab.className = "mc-choice";
          var r = document.createElement("input"); r.type = "radio"; r.name = c.id + "-mc"; r.value = i;
          r.addEventListener("change", function () { box.querySelectorAll(".mc-choice").forEach(function (el) { el.classList.remove("sel"); }); lab.classList.add("sel"); });
          lab.appendChild(r); lab.appendChild(document.createTextNode(ch)); box.appendChild(lab);
        });
        wrap.hidden = false; say(["What does this print? Work it out line by line before you answer."]); return;
      }
      $(".sb-task").innerHTML = esc(p.task).replace(/`([^`]+)`/g, "<code>$1</code>");
      if (isGuide) {
        guideSteps.innerHTML = p.steps.map(function (st) {
          return "<div class='guide-step'>" + st.split(/```(?:python|bash|sh|text)?\n?([\s\S]*?)```/g).map(function (part, i) {
            return i % 2 ? "<pre class='sb-sol'><code>" + window.CodeEditor.highlight(part.replace(/\n$/, "")) + "</code></pre>" : "<p>" + esc(part).replace(/`([^`]+)`/g, "<code>$1</code>") + "</p>";
          }).join("") + "</div>";
        }).join("");
        guideStatus.textContent = done(p.id) ? "Done." : "";
        wrap.hidden = false; say([p.say]); return;
      }
      ex.hidden = !(p.examples && p.examples.length);
      (p.examples || []).forEach(function (e) { var pre = document.createElement("pre"); pre.textContent = e; ex.appendChild(pre); });
      var draft = loadDraft(p);
      ed.value = draft !== null ? draft : (p.starter || ""); out.textContent = ""; status.textContent = draft !== null && draft !== (p.starter || "") ? "Your earlier work was restored." : "";
      hintBtn.hidden = !p.hint;
      wrap.hidden = false; say([p.say]);
      readyPy(status).then(function () { if (/^(Loading Python|Preparing)/.test(status.textContent) || status.textContent === c.prepareLabel) status.textContent = ""; }, function () { status.textContent = "Couldn't load the Python runtime."; });
      ed.focus();
    }
    function closeSandbox() { storeDraft(true); wrap.hidden = true; }
    $(".guide-done").addEventListener("click", function () {
      if (!current) return; sfx("sfx-tap", 0.8); guideStatus.textContent = "Saving…";
      save(current.id).then(function () { guideStatus.textContent = "Done."; renderMenu(); say([c.praise || "Well done.", "Choose another when you're ready."]); }, function (e) { guideStatus.textContent = S.describe(e); });
    });
    $(".panel-x").addEventListener("click", closeSandbox);
    wrap.addEventListener("click", function (e) { if (e.target === wrap) closeSandbox(); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !wrap.hidden) { e.stopPropagation(); closeSandbox(); } }, true);
    $(".sb-reset").addEventListener("click", function () { ed.value = (current && current.starter) || ""; out.textContent = ""; status.textContent = ""; storeDraft(true); });
    hintBtn.addEventListener("click", function () { if (current && current.hint) { hintText.textContent = "Hint: " + current.hint; hintText.hidden = false; say([current.hint]); } });
    solBtn.addEventListener("click", function () {
      if (!current) return;
      sfx("sfx-tap", 0.8);
      if (!solbox.hidden) { solbox.hidden = true; solBtn.textContent = "Show solution"; return; }
      solbox.querySelector("code").innerHTML = window.CodeEditor.highlight(current.solution);
      solbox.hidden = false; solBtn.textContent = "Hide solution";
      say(["Here's one way to do it. Your code is still in the editor — compare the two, then try to write it yourself."]);
    });
    code.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(false); }
    });

    /* ---------- multiple choice / output ---------- */
    function norm(t) { return t.replace(/\r/g, "").split("\n").map(function (l) { return l.replace(/\s+$/, ""); }).join("\n").trim(); }
    $(".mc-submit").addEventListener("click", function () {
      if (!current) return;
      var ex2 = $(".mc-explain");
      if (current.type === "output") {
        var ta = $(".mc-input");
        if (!ta.value.trim()) { mcStatus.textContent = "Type the output first."; return; }
        sfx("sfx-tap", 0.8); ex2.textContent = current.explain; ex2.hidden = false;
        if (norm(ta.value) === norm(current.expected)) { ta.classList.remove("wrong"); ta.classList.add("right"); mcStatus.textContent = "Correct!"; unsting(); save(current.id).then(renderMenu); say(["Correct. " + current.explain, "Next one when you're ready."]); }
        else { sting(); ta.classList.add("wrong"); mcStatus.textContent = "Not quite — it prints:\n" + current.expected; say(["Not quite. " + current.explain]); }
        return;
      }
      var pick = root.querySelector('input[name="' + c.id + '-mc"]:checked');
      if (!pick) { mcStatus.textContent = "Pick an answer first."; return; }
      sfx("sfx-tap", 0.8);
      var i = +pick.value, choices = root.querySelectorAll(".mc-choice");
      choices.forEach(function (el, k) { el.classList.remove("right", "wrong"); if (k === current.answer) el.classList.add("right"); });
      ex2.textContent = current.explain; ex2.hidden = false;
      if (i === current.answer) { mcStatus.textContent = "Correct!"; unsting(); save(current.id).then(renderMenu); say(["Correct. " + current.explain, "Next one when you're ready."]); }
      else { sting(); choices[i].classList.add("wrong"); mcStatus.textContent = "Not quite."; say(["Not quite — the answer is highlighted. " + current.explain]); }
    });
    $(".mc-solution").addEventListener("click", function () {
      if (!current) return;
      var ex3 = $(".mc-explain"); ex3.textContent = current.explain; ex3.hidden = false; mcStatus.textContent = "Solution shown."; say([current.explain]);
      if (current.type === "output") { ex3.textContent = "It prints:\n" + current.expected + "\n\n" + current.explain; return; }
      root.querySelectorAll(".mc-choice").forEach(function (el, k) { el.classList.toggle("right", k === current.answer); });
    });

    /* ---------- run / submit ---------- */
    function renderLog(log, printed, error) {
      out.innerHTML = "";
      log.forEach(function (r) {
        var d = document.createElement("div"); d.className = "req " + (r.ok ? "req-ok" : "req-bad");
        var body = r.body === undefined || r.body === null ? "" : "  " + JSON.stringify(r.body);
        var resp = r.response === undefined ? "" : (typeof r.response === "string" ? r.response : JSON.stringify(r.response));
        if (resp.length > 300) resp = resp.slice(0, 300) + "…";
        d.textContent = "▶ " + r.method + " " + r.path + body + "\n  ← " + (r.status === null ? "no response" : r.status) + " " + resp + (r.note ? "\n  " + (r.ok ? "✓ " : "✗ ") + r.note : "");
        out.appendChild(d);
      });
      if (printed) { var pr = document.createElement("div"); pr.className = "req-print"; pr.textContent = printed; out.appendChild(pr); }
      if (error) { var e = document.createElement("div"); e.className = "err"; e.textContent = error; out.appendChild(e); }
    }
    function runServer(submit) {
      status.textContent = "Starting your server…"; out.textContent = "";
      readyPy(status).then(function () {
        var ns = py.globals.get("dict")();
        py.runPython("import sys, io\nsys.stdout = io.StringIO()\nsys.stderr = io.StringIO()");
        var threw = null;
        try {
          py.runPython(c.harness || "", { globals: ns });
          if (current.prelude) py.runPython(current.prelude, { globals: ns });
          py.runPython(code.value, { globals: ns });
        } catch (e) { threw = e; }
        var stderrSoFar = py.runPython("sys.stderr.getvalue()");
        var error = threw ? trimTrace(stderrSoFar || String(threw.message || threw)) : null;
        py.runPython("sys.stderr = io.StringIO()");
        function finish(checkFailed) {
          var printed = py.runPython("sys.stdout.getvalue()"), errText = py.runPython("sys.stderr.getvalue()");
          py.runPython("sys.stdout = sys.__stdout__\nsys.stderr = sys.__stderr__");
          var log = [];
          try { log = JSON.parse(py.runPython("__import__('json').dumps(_log)", { globals: ns })); } catch (e) {}
          var checkErr = checkFailed ? { message: errText || String(checkFailed.message || checkFailed) } : null;
          var crash = checkErr && !/AssertionError/.test(checkErr.message) ? trimTrace(checkErr.message) : null;
          renderLog(log, printed, error || crash);
          var verdict = document.createElement("div");
          if (error) { sting(); verdict.className = "fail"; verdict.textContent = "✗ Your server didn't start — fix the error above."; status.textContent = "Error"; say(["Your server crashed before it could answer. Read the error, fix it, and run again."]); }
          else if (checkErr) { var reason = failReason(checkErr); sting(); verdict.className = "fail"; verdict.textContent = "✗ FAIL — " + reason; status.textContent = "Not yet."; say(["Not quite. " + reason]); }
          else if (submit) { verdict.className = "ok"; verdict.textContent = "✓ MISSION COMPLETE"; status.textContent = "Passed!"; unsting(); save(current.id).then(renderMenu); say([c.praise || "Mission complete.", "Choose another when you're ready."]); }
          else { verdict.className = "ok"; verdict.textContent = "✓ Every request answered as expected. Submit to complete the mission."; status.textContent = "Ran OK"; }
          out.appendChild(verdict);
        }
        if (error) { finish(null); return; }
        py.runPythonAsync(current.check, { globals: ns }).then(function () { finish(null); }, function (e) { finish(e); });
      }, function () { status.textContent = "Couldn't prepare the Python runtime."; });
    }
    function run(submit) {
      if (!current || current.type === "mc" || current.type === "output" || current.type === "guide") return;
      sfx("sfx-tap", 0.8);
      if (current.type === "server") { if (!code.value.trim()) { status.textContent = "Write your server first."; return; } runServer(submit); return; }
      if (!code.value.trim()) { status.textContent = "Write some code first."; return; }
      status.textContent = "Running…"; out.textContent = "";
      readyPy(status).then(function () {
        var r = execute((c.harness ? c.harness + "\n" : "") + (current.prelude || ""), code.value);
        out.textContent = r.out;
        if (r.error) { var e = document.createElement("div"); e.className = "err"; e.textContent = r.error; out.appendChild(e); }
        if (!submit) { status.textContent = r.error ? "Error" : "Ran OK"; return; }
        if (r.error) { sting(); status.textContent = "Fix the error first."; say(["There's an error in your jutsu. Read the message, fix it, and try again."]); return; }
        r.ns.set("_out", r.out); r.ns.set("_src", code.value);
        var verdict = document.createElement("div");
        try {
          py.runPython(current.check, { globals: r.ns });
          verdict.className = "ok"; verdict.textContent = "✓ PASS"; status.textContent = "Passed!";
          unsting(); save(current.id).then(renderMenu);
          say([c.praise || "Excellent! That's exactly it.", "Choose another problem when you're ready."]);
        } catch (e) {
          var reason = failReason(e);
          sting();
          verdict.className = "fail"; verdict.textContent = "✗ FAIL — " + reason; status.textContent = "Not yet.";
          say(["Not quite. " + reason]);
        }
        out.appendChild(verdict);
      }, function () { status.textContent = "Python runtime unavailable."; });
    }
    $(".sb-run").addEventListener("click", function () { run(false); });
    $(".sb-submit").addEventListener("click", function () { run(true); });

    S.onChange(function () { if (!root.hidden) renderMenu(); });
    return {
      open: function () {
        root.hidden = false; openRank = null; openTopic = null; renderMenu(); closeSandbox();
        sensei.warm();
        say(c.welcome(S.profile && S.profile.name ? S.profile.name : "shinobi"));
      },
      close: function () { closeSandbox(); root.hidden = true; }
    };
  };
})();
