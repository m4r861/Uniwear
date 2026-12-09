/* =========================================================
   UNIWEAR — HELP & SUPPORT SCRIPT
   Dark mode, profile dropdown, FAQ search and contact form.
========================================================= */
(() => {
  "use strict";

  const STUDENT_KEYS = ["uniwearStudent", "uniwearCurrentStudent", "currentStudent", "loggedInStudent", "student"];
  const SESSION_KEYS = [...STUDENT_KEYS, "uniwearLoggedIn", "isLoggedIn"];
  const LOGIN_PAGE = "Login.html";
  const TICKETS_KEY = "uniwearSupportTickets";

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------- DARK MODE ---------- */
  function setupDarkMode() {
    const toggle = $("#darkModeToggle");
    if (!toggle) return;
    toggle.checked = document.documentElement.classList.contains("dark-mode");
    toggle.addEventListener("change", () => {
      document.documentElement.classList.toggle("dark-mode", toggle.checked);
      try {
        localStorage.setItem("uniwear-dark-mode", String(toggle.checked));
        localStorage.setItem("uniwearDarkMode", String(toggle.checked));
      } catch (e) { /* theme still changes for this visit */ }
    });
  }

  /* ---------- STUDENT ---------- */
  function getStudent() {
    for (const key of STUDENT_KEYS) {
      try {
        const data = JSON.parse(localStorage.getItem(key) || "null");
        if (data && typeof data === "object" && !Array.isArray(data)) return data;
      } catch (e) { /* next key */ }
    }
    return null;
  }

  function studentInfo() {
    const s = getStudent();
    if (!s) return { name: "", email: "" };
    const name = s.fullName || s.name || s.studentName || s.username || s.userName ||
      [s.firstName, s.lastName].filter(Boolean).join(" ");
    return { name: name || "", email: s.email || s.emailAddress || s.studentEmail || "" };
  }

  /* ---------- PROFILE DROPDOWN ---------- */
  function setupProfileDropdown() {
    const button = $("#headerProfileButton");
    const dropdown = $("#profileDropdown");
    if (!button || !dropdown) return;

    const showStudent = () => {
      const { name, email } = studentInfo();
      if ($("#headerStudentName")) $("#headerStudentName").textContent = name || "Student";
      if ($("#headerStudentEmail")) $("#headerStudentEmail").textContent = email;
    };
    showStudent();
    window.addEventListener("storage", showStudent);
    window.addEventListener("pageshow", showStudent);

    const setOpen = (open) => {
      dropdown.classList.toggle("show", open);
      button.setAttribute("aria-expanded", String(open));
    };
    button.addEventListener("click", (e) => { e.stopPropagation(); setOpen(!dropdown.classList.contains("show")); });
    document.addEventListener("click", (e) => { if (!dropdown.contains(e.target)) setOpen(false); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") setOpen(false); });

    $("#logoutButton")?.addEventListener("click", () => {
      try {
        SESSION_KEYS.forEach((k) => { localStorage.removeItem(k); sessionStorage.removeItem(k); });
      } catch (e) { /* ignore */ }
      window.location.href = LOGIN_PAGE;
    });
  }

  /* ---------- FAQ: SEARCH + TOPICS ---------- */
  function setupFaq() {
    const input = $("#helpSearch");
    const items = $$(".faq-item");
    const groups = $$(".faq-group");
    const empty = $("#faqEmpty");
    const count = $("#helpResultCount");
    const topics = $$(".help-topic");
    const defaultText = count?.textContent || "";
    let activeTopic = "";

    items.forEach((item) => {
      item.dataset.q = item.querySelector("summary").textContent;
      item.dataset.a = item.querySelector("p").textContent;
    });

    const clearMarks = (item) => {
      const summary = item.querySelector("summary");
      const icon = summary.querySelector("i").outerHTML;
      summary.innerHTML = item.dataset.q.trim().replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])) + icon;
    };

    function apply() {
      const terms = (input?.value || "").toLowerCase().split(/\s+/).filter(Boolean);
      let shown = 0;

      items.forEach((item) => {
        const group = item.closest(".faq-group").dataset.group;
        const text = (item.dataset.q + " " + item.dataset.a).toLowerCase();
        const match = terms.every((t) => text.includes(t)) && (!activeTopic || group === activeTopic);
        item.hidden = !match;
        if (match) shown++;
        if (terms.length && match) item.open = true;
        if (!terms.length) item.open = false;
      });

      groups.forEach((g) => { g.hidden = !$$(".faq-item", g).some((i) => !i.hidden); });
      if (empty) empty.hidden = shown > 0;
      if (count) {
        count.textContent = terms.length || activeTopic
          ? `${shown} ${shown === 1 ? "result" : "results"}`
          : defaultText;
      }
    }

    input?.addEventListener("input", () => {
      if (input.value) { activeTopic = ""; topics.forEach((t) => t.classList.remove("active")); }
      apply();
    });
    $("#helpSearchForm")?.addEventListener("submit", (e) => { e.preventDefault(); $("#helpFaq")?.scrollIntoView({ behavior: "smooth" }); });

    topics.forEach((btn) => {
      btn.addEventListener("click", () => {
        const topic = btn.dataset.topic;
        const same = activeTopic === topic;
        activeTopic = same ? "" : topic;
        topics.forEach((t) => t.classList.toggle("active", !same && t === btn));
        if (input) input.value = "";
        apply();
        $("#helpFaq")?.scrollIntoView({ behavior: "smooth" });
      });
    });
  }

  /* ---------- CONTACT FORM ---------- */
  function setupContactForm() {
    const form = $("#supportForm");
    if (!form) return;
    const name = $("#supportName"), email = $("#supportEmail"), topic = $("#supportTopic"), message = $("#supportMessage");
    const error = $("#supportError"), success = $("#supportSuccess");

    const { name: n, email: e } = studentInfo();
    if (n) name.value = n;
    if (e) email.value = e;

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      [name, email, message].forEach((f) => f.classList.remove("invalid"));
      const problems = [];
      if (!name.value.trim()) { name.classList.add("invalid"); problems.push("name"); }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) { email.classList.add("invalid"); problems.push("a valid email"); }
      if (message.value.trim().length < 10) { message.classList.add("invalid"); problems.push("a message of at least 10 characters"); }

      if (problems.length) {
        error.textContent = "Please enter " + problems.join(", ") + ".";
        error.hidden = false;
        return;
      }
      error.hidden = true;

      try {
        const tickets = JSON.parse(localStorage.getItem(TICKETS_KEY) || "[]");
        tickets.push({
          id: "HELP-" + Date.now(),
          name: name.value.trim(),
          email: email.value.trim(),
          topic: topic.value,
          message: message.value.trim(),
          status: "Open",
          createdAt: new Date().toISOString()
        });
        localStorage.setItem(TICKETS_KEY, JSON.stringify(tickets));
        window.dispatchEvent(new Event("uniwearDataUpdated"));
      } catch (err) {
        error.textContent = "Could not send your message. Please try again.";
        error.hidden = false;
        return;
      }

      form.hidden = true;
      success.hidden = false;
    });
  }

  function init() {
    setupDarkMode();
    setupProfileDropdown();
    setupFaq();
    setupContactForm();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();