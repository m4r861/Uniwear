/* =========================================================
   UNIWEAR — STUDENT PROFILE SCRIPT
   - Shows the logged-in student's details
   - Editable profile (details + profile picture)
   - Reservation monitoring (live, only this student's items)
   Data source: localStorage (prototype)
========================================================= */
(() => {
  "use strict";

  /* =========================================================
     1. CONFIGURATION
     ========================================================= */

  /* "uniwearStudent" is the key the Uniform and Home pages read. */
  const STUDENT_KEYS = ["uniwearStudent", "uniwearCurrentStudent", "currentStudent", "loggedInStudent", "student"];
  const SESSION_KEYS = [...STUDENT_KEYS, "uniwearLoggedIn", "isLoggedIn"];
  const STUDENT_LIST_KEYS = ["uniwearStudents", "students", "studentList", "registeredStudents"];
  const RESERVATION_KEYS = ["uniwearReservations", "uniwearReservation", "uniwearReservationHistory"];
  const LOGIN_PAGE = "Login.html";

  const MAX_PICTURE_BYTES = 5 * 1024 * 1024; // 5 MB before resizing
  const PICTURE_SIZE = 320;                  // saved picture is 320 x 320

  const DEFAULT_AVATAR =
    "data:image/svg+xml;utf8," +
    encodeURIComponent(
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 150 150'>" +
      "<rect width='150' height='150' fill='#d9e6f4'/>" +
      "<circle cx='75' cy='58' r='26' fill='#8fa9c4'/>" +
      "<path d='M24 150c4-34 26-52 51-52s47 18 51 52z' fill='#8fa9c4'/></svg>"
    );

  /* =========================================================
     2. HELPERS
     ========================================================= */

  const $ = (selector, root = document) => root.querySelector(selector);

  const escapeHTML = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));

  const clean = (value) => String(value ?? "").trim().replace(/\s+/g, " ");
  const same = (a, b) => clean(a) !== "" && clean(a).toLowerCase() === clean(b).toLowerCase();

  const getNumber = (value) => {
    const number = Number(String(value ?? 0).replace(/[₱,\s]/g, ""));
    return Number.isFinite(number) ? number : 0;
  };

  const formatPrice = (value) =>
    "₱" + getNumber(value).toLocaleString("en-PH", { minimumFractionDigits: 2 });

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (error) {
      return fallback;
    }
  }

  const readList = (key) => {
    const data = readJSON(key, []);
    return Array.isArray(data) ? data : [];
  };

  /* First non-empty collection, like every other UNiWEAR page. */
  function findSource(keys) {
    for (const key of keys) {
      const records = readList(key);
      if (records.length) return { key, records };
    }
    return { key: keys[0], records: [] };
  }

  function saveJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.error("[UNiWEAR] Unable to save", key, error);
      return false;
    }
  }

  /* =========================================================
     3. THEME + HEADER MENU
     ========================================================= */

  function applyTheme() {
    try {
      const saved =
        localStorage.getItem("uniwear-dark-mode") ?? localStorage.getItem("uniwearDarkMode");
      document.documentElement.classList.toggle("dark-mode", saved === "true");
    } catch (error) { /* default theme */ }
  }

  function setupHeaderMenu() {
    const button = $("#headerProfileButton");
    const dropdown = $("#profileDropdown");
    if (!button || !dropdown) return;

    const setOpen = (open) => {
      dropdown.classList.toggle("show", open);
      button.setAttribute("aria-expanded", String(open));
    };

    button.addEventListener("click", (event) => {
      event.stopPropagation();
      setOpen(!dropdown.classList.contains("show"));
    });

    document.addEventListener("click", (event) => {
      if (!dropdown.contains(event.target) && !button.contains(event.target)) setOpen(false);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") setOpen(false);
    });

    dropdown.addEventListener("click", (event) => {
      if (event.target.closest("a.dropdown-item")) setOpen(false);
    });

    $("#logoutButton")?.addEventListener("click", () => {
      if (!confirm("Are you sure you want to log out?")) return;
      try {
        SESSION_KEYS.forEach((key) => {
          localStorage.removeItem(key);
          sessionStorage.removeItem(key);
        });
      } catch (error) { /* ignore */ }
      window.location.href = LOGIN_PAGE;
    });
  }

  /* =========================================================
     4. STUDENT DATA
     ========================================================= */

  function getStudentSource() {
    for (const key of STUDENT_KEYS) {
      const data = readJSON(key, null);
      if (data && typeof data === "object" && !Array.isArray(data)) return { key, student: data };
    }
    return { key: STUDENT_KEYS[0], student: null };
  }

  const getStudentNumber = (s) => clean(s?.studentId ?? s?.studentID ?? s?.studentNumber ?? s?.idNumber ?? "");
  const getEmail = (s) => clean(s?.email ?? s?.emailAddress ?? s?.studentEmail ?? "");

  function splitName(student) {
    if (student?.firstName || student?.lastName) {
      return { first: clean(student.firstName), last: clean(student.lastName) };
    }
    const full = clean(student?.fullName ?? student?.name ?? student?.studentName ?? student?.username ?? "");
    const parts = full.split(" ");
    if (parts.length < 2) return { first: full, last: "" };
    return { first: parts.slice(0, -1).join(" "), last: parts[parts.length - 1] };
  }

  const getFullName = (student) => {
    const { first, last } = splitName(student);
    return clean(`${first} ${last}`) || "Student";
  };

  const getProgramYear = (s) =>
    [clean(s?.program), clean(s?.yearLevel)].filter(Boolean).join(" • ");

  /* =========================================================
     5. RENDER PROFILE
     ========================================================= */

  const setText = (selector, value, fallback = "Not provided") => {
    const element = $(selector);
    if (element) element.textContent = clean(value) || fallback;
  };

  function renderProfile() {
    const { student } = getStudentSource();

    if (!student) {
      setText("#headerStudentName", "Student", "Student");
      setText("#headerStudentEmail", "", "");
      setText("#displayName", "Student", "Student");
      setText("#displayStudentNumber", "Student Number: Not provided");
      setText("#displayProgram", "Program: Not provided");
      setText("#displayYearLevel", "Year Level: Not provided");
      $("#profilePicture").src = DEFAULT_AVATAR;
      return;
    }

    const name = getFullName(student);
    const number = getStudentNumber(student);
    const email = getEmail(student);

    setText("#headerStudentName", name, "Student");
    setText("#headerStudentEmail", email, "");
    setText("#displayName", name, "Student");
    setText("#displayStudentNumber", `Student Number: ${number || "Not provided"}`);
    setText("#displayProgram", `Program: ${clean(student.program) || "Not provided"}`);
    setText("#displayYearLevel", `Year Level: ${clean(student.yearLevel) || "Not provided"}`);

    setText("#displayFullName", name);
    setText("#displayInfoStudentNumber", number);
    setText("#displayEmail", email);
    setText("#displayInfoProgram", getProgramYear(student));

    const picture = $("#profilePicture");
    const wanted = student.profilePicture || student.photo || DEFAULT_AVATAR;
    if (picture.getAttribute("src") !== wanted) picture.src = wanted;
  }

  /* =========================================================
     6. SAVE PROFILE (own record + student list + reservations)
     ========================================================= */

  /** Finds this student's record inside the admin's student list. */
  function findListIndex(records, previous) {
    const number = getStudentNumber(previous);
    const email = getEmail(previous);
    return records.findIndex(
      (record) =>
        (number && same(getStudentNumber(record), number)) ||
        (email && same(getEmail(record), email))
    );
  }

  function persistStudent(previous, updated) {
    const { key } = getStudentSource();
    if (!saveJSON(key, updated)) return false;

    /* Keep the admin's student list in step with the edit. */
    for (const listKey of STUDENT_LIST_KEYS) {
      const records = readList(listKey);
      const index = findListIndex(records, previous);
      if (index === -1) continue;
      records[index] = { ...records[index], ...updated };
      saveJSON(listKey, records);
    }

    /* Reservations carry a copy of the name and email. */
    const source = findSource(RESERVATION_KEYS);
    let changed = false;
    const reservations = source.records.map((reservation) => {
      if (!belongsToStudent(reservation, previous)) return reservation;
      changed = true;
      return {
        ...reservation,
        studentName: getFullName(updated),
        studentEmail: getEmail(updated)
      };
    });
    if (changed) saveJSON(source.key, reservations);

    return true;
  }

  /* =========================================================
     7. EDIT PROFILE FORM
     ========================================================= */

  const field = (id) => $("#" + id);

  function openEditForm() {
    const { student } = getStudentSource();
    const { first, last } = splitName(student);

    field("editFirstName").value = first;
    field("editLastName").value = last;
    field("editStudentNumber").value = getStudentNumber(student);
    field("editEmail").value = getEmail(student);
    field("editPhone").value = clean(student?.phone ?? student?.contactNumber ?? "");
    field("editGender").value = clean(student?.gender);
    field("editProgram").value = clean(student?.program);
    field("editYearLevel").value = clean(student?.yearLevel);
    field("editAddress").value = clean(student?.address);

    showMessage("");
    const section = field("editProfileSection");
    section.classList.add("active");
    section.scrollIntoView({ behavior: "smooth", block: "start" });
    field("editFirstName").focus({ preventScroll: true });
  }

  const closeEditForm = () => field("editProfileSection").classList.remove("active");

  function showMessage(text, isError = false) {
    const message = field("profileMessage");
    message.textContent = text;
    message.style.color = isError ? "var(--red)" : "var(--green)";
  }

  function validate(values, previous) {
    if (!values.firstName) return "First name is required.";
    if (!values.lastName) return "Last name is required.";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) return "Enter a valid email address.";
    if (values.phone && !/^[+\d][\d\s()-]{6,19}$/.test(values.phone)) {
      return "Enter a valid phone number, or leave it blank.";
    }

    /* Email must not belong to another student. */
    const number = getStudentNumber(previous);
    for (const listKey of STUDENT_LIST_KEYS) {
      const clash = readList(listKey).some(
        (record) => same(getEmail(record), values.email) && !same(getStudentNumber(record), number)
      );
      if (clash) return "That email is already used by another student.";
    }
    return "";
  }

  function handleSave(event) {
    event.preventDefault();

    const { student } = getStudentSource();
    if (!student) {
      showMessage("No logged-in student found. Please log in again.", true);
      return;
    }

    const values = {
      firstName: clean(field("editFirstName").value),
      lastName: clean(field("editLastName").value),
      email: clean(field("editEmail").value),
      phone: clean(field("editPhone").value),
      gender: field("editGender").value,
      program: clean(field("editProgram").value),
      yearLevel: field("editYearLevel").value,
      address: clean(field("editAddress").value)
    };

    const problem = validate(values, student);
    if (problem) {
      showMessage(problem, true);
      return;
    }

    const updated = {
      ...student,
      ...values,
      fullName: `${values.firstName} ${values.lastName}`,
      name: `${values.firstName} ${values.lastName}`,
      updatedAt: new Date().toISOString()
    };
    /* Drop an old name field so it cannot override the edit. */
    delete updated.studentName;

    if (!persistStudent(student, updated)) {
      showMessage("Could not save. Browser storage may be full.", true);
      return;
    }

    window.dispatchEvent(new CustomEvent("uniwearDataUpdated"));
    renderProfile();
    renderReservations();
    showMessage("Profile updated.");
    setTimeout(closeEditForm, 900);
  }

  /* =========================================================
     8. PROFILE PICTURE
     ========================================================= */

  function resizeImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read the image."));
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error("That file is not a valid image."));
        image.onload = () => {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = PICTURE_SIZE;
          const context = canvas.getContext("2d");
          /* Centre-crop to a square. */
          const side = Math.min(image.width, image.height);
          context.drawImage(
            image,
            (image.width - side) / 2, (image.height - side) / 2, side, side,
            0, 0, PICTURE_SIZE, PICTURE_SIZE
          );
          resolve(canvas.toDataURL("image/jpeg", 0.85));
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function handlePicture(event) {
    const input = event.target;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) return alert("Please choose an image file.");
    if (file.size > MAX_PICTURE_BYTES) return alert("Please choose an image under 5 MB.");

    const { student } = getStudentSource();
    if (!student) return alert("No logged-in student found. Please log in again.");

    try {
      const profilePicture = await resizeImage(file);
      const updated = { ...student, profilePicture };
      if (!persistStudent(student, updated)) {
        return alert("Could not save the picture. Browser storage may be full.");
      }
      window.dispatchEvent(new CustomEvent("uniwearDataUpdated"));
      renderProfile();
    } catch (error) {
      alert(error.message);
    }
  }

  /* =========================================================
     9. RESERVATION MONITORING
     ========================================================= */

  /* Matches by student number first, then email, then name. */
  function belongsToStudent(reservation, student) {
    if (!student || reservation?.deletedAt) return false;

    const number = getStudentNumber(student);
    const reservationNumber = clean(
      reservation.studentId ?? reservation.studentNumber ?? reservation.student?.studentId ?? ""
    );
    if (number && reservationNumber) return same(number, reservationNumber);

    const email = getEmail(student);
    const reservationEmail = clean(reservation.studentEmail ?? reservation.email ?? "");
    if (email && reservationEmail) return same(email, reservationEmail);

    const name = getFullName(student);
    const reservationName = clean(reservation.studentName ?? reservation.student?.name ?? "");
    if (reservationName) return name !== "Student" && same(name, reservationName);

    /* Older reservations saved before student details were recorded carry no
       student information. This prototype keeps data per browser, so they
       belong to the student who is logged in here. */
    return !reservationNumber && !reservationEmail;
  }

  /* Same statuses, aliases and order as reservationScript.js
     (the student Reservation page), so both pages always agree. */
  const STATUS_ALIASES = {
    pending: "Pending",
    confirmed: "Approved",
    approved: "Approved",
    ready: "Ready for Pickup",
    "ready for pickup": "Ready for Pickup",
    complete: "Completed",
    completed: "Completed",
    canceled: "Cancelled",
    cancelled: "Cancelled"
  };

  const STATUS_ORDER = {
    "Pending": 1,
    "Approved": 2,
    "Ready for Pickup": 3,
    "Cancelled": 4,
    "Completed": 5
  };

  function normalizeStatus(value) {
    const key = String(value || "").trim().toLowerCase();
    return STATUS_ALIASES[key] || "Pending";
  }

  const isClosedStatus = (status) => status === "Completed" || status === "Cancelled";

  function formatDate(value) {
    const date = new Date(value);
    if (!value || Number.isNaN(date.getTime())) return "—";
    return date.toLocaleDateString("en-PH", { year: "numeric", month: "short", day: "numeric" });
  }

  /* Same id rule as the Reservation page: reservationId, else "UW-" + last 5
     characters of the id. */
  function getReservationId(record, index = 0) {
    if (record?.reservationId) return String(record.reservationId);
    if (record?.id !== undefined && record?.id !== null) {
      return "UW-" + String(record.id).slice(-5).padStart(5, "0");
    }
    return "UW-" + String(10000 + index);
  }

  /* Exactly what the Reservation page lists: every reservation plus
     history-only records, with deleted ones gone. */
  function getMyReservations() {
    const byId = new Map();

    readList("uniwearReservations").forEach((record, index) => {
      if (!record || typeof record !== "object" || record.deletedAt) return;
      byId.set(getReservationId(record, index), record);
    });

    readList("uniwearReservationHistory").forEach((record, index) => {
      if (!record || typeof record !== "object" || record.deletedAt) return;
      const id = getReservationId(record, index);
      if (!byId.has(id)) byId.set(id, record);
    });

    return Array.from(byId, ([id, reservation]) => {
      const quantity = Math.max(1, Math.floor(getNumber(reservation.quantity)) || 1);
      const price = getNumber(reservation.price ?? reservation.unitPrice ?? reservation.productPrice);
      const dateValue = reservation.date || reservation.reservedDate || reservation.createdAt || "";
      return {
        reference: id,
        item: reservation.product || reservation.productName || reservation.name || "School Uniform",
        size: clean(reservation.size) || "—",
        quantity,
        dateValue,
        timestamp: new Date(dateValue).getTime() || 0,
        pickupDate: reservation.pickupDate || "",
        amount: price * quantity,
        status: normalizeStatus(reservation.status)
      };
    }).sort((a, b) =>
      (STATUS_ORDER[a.status] ?? 99) - (STATUS_ORDER[b.status] ?? 99) ||
      b.timestamp - a.timestamp
    );
  }

  /* "YYYY-MM-DD" is read as a local date, like the Reservation page. */
  function formatPickup(value) {
    if (!value) return "";
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).trim());
    const date = match ? new Date(+match[1], +match[2] - 1, +match[3]) : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
  }

  function renderReservations() {
    const body = $("#reservationTableBody");
    if (!body) return;

    const filter = $("#reservationFilter")?.value || "all";
    const all = getMyReservations();
    const rows = all.filter((row) => {
      if (filter === "all") return true;
      if (filter === "active") return !isClosedStatus(row.status);
      return row.status === filter;
    });

    if (!rows.length) {
      const text = all.length ? "No reservations match this filter." : "No reservations found.";
      body.innerHTML = `<tr><td colspan="6" class="empty-message">${text}</td></tr>`;
      return;
    }

    body.innerHTML = rows
      .map((row) => {
        const statusClass = row.status.toLowerCase().replace(/\s+/g, "-");
        const pickup = isClosedStatus(row.status) ? "" : formatPickup(row.pickupDate);
        return `
          <tr>
            <td>${escapeHTML(row.item)}<br><small class="row-sub">#${escapeHTML(row.reference)}</small></td>
            <td>${escapeHTML(row.size)}</td>
            <td>${row.quantity}</td>
            <td>${escapeHTML(formatDate(row.dateValue))}${pickup ? `<br><small class="row-sub">Pickup: ${escapeHTML(pickup)}</small>` : ""}</td>
            <td>${formatPrice(row.amount)}</td>
            <td><span class="status-badge status-${statusClass}">${escapeHTML(row.status)}</span></td>
          </tr>`;
      })
      .join("");
  }

  /* =========================================================
     10. INITIALIZATION
     ========================================================= */

  function refresh() {
    renderProfile();
    renderReservations();
  }

  function init() {
    applyTheme();
    setupHeaderMenu();
    refresh();

    $("#editProfileButton")?.addEventListener("click", openEditForm);
    $("#closeEditButton")?.addEventListener("click", closeEditForm);
    $("#cancelEditButton")?.addEventListener("click", closeEditForm);
    $("#editProfileForm")?.addEventListener("submit", handleSave);
    $("#profilePictureInput")?.addEventListener("change", handlePicture);
    $("#reservationFilter")?.addEventListener("change", renderReservations);

    /* Reservations change when the admin approves or completes them. */
    window.addEventListener("storage", refresh);
    window.addEventListener("reservationsUpdated", renderReservations);
    window.addEventListener("uniwearDataUpdated", refresh);
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) refresh();
    });

    /* Picks up changes made in another tab of this browser straight away. */
    let lastSignature = reservationSignature();
    setInterval(() => {
      const current = reservationSignature();
      if (current !== lastSignature) {
        lastSignature = current;
        renderReservations();
      }
    }, 1500);
  }

  function reservationSignature() {
    try {
      return ["uniwearReservations", "uniwearReservationHistory"]
        .map((key) => localStorage.getItem(key) || "")
        .join("|");
    } catch (error) {
      return "";
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();