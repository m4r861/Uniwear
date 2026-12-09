/* =========================================================
   UNIWEAR ADMIN DASHBOARD
   File: adminDashboardScript.js

   Powers:
   - Quick statistics and the system statistics chart
   - Inventory / reservation / student analysis cards
   - Student table and the five most recent reservations
   - Record details modal
   - Featuring uniforms (shown on Home.html via homeScript.js)
   Data source: localStorage (prototype)
   ========================================================= */

(() => {
  "use strict";

  /* =========================================================
     1. CONFIGURATION
     ========================================================= */

  const STORAGE_KEYS = {
    products: ["uniwearProducts", "products", "productList", "uniformProducts"],
    students: ["uniwearStudents", "students", "studentList", "registeredStudents"],
    reservations: ["uniwearReservations", "uniwearReservation", "uniwearReservationHistory"]
  };

  const LOW_STOCK_LIMIT = 5;
  const RECENT_RESERVATION_LIMIT = 5;
  const FEATURED_LIMIT = 10;
  const VIEW_STORAGE_KEY = "uniwearUniformView";
  const MOBILE_BREAKPOINT = 700; // keep in sync with the CSS media query
  const TOAST_DURATION = 3000;

  /* The dashboard table shows this many students; "View All Students"
     opens the full list. */
  const STUDENT_PREVIEW_LIMIT = 5;

  /* Reservations listed in the notification menu. */
  const NOTIFICATION_LIMIT = 5;

  /* Messages sent from the Contact page. The first keys are the ones the
     Contact page should save to; the rest are read too (the Help & Support
     page saves its messages to "uniwearSupportTickets"). */
  const MESSAGE_KEYS = [
    "uniwearContactMessages",
    "contactMessages",
    "uniwearMessages",
    "uniwearInbox",
    "uniwearSupportTickets"
  ];
  const MESSAGE_MENU_LIMIT = 8;

  /* Where the admin account (username + password) may be stored. */
  const ADMIN_KEYS = ["uniwearAdmin", "uniwearAdminAccount", "adminAccount", "adminUser"];
  const PASSWORD_FIELDS = ["password", "adminPassword", "pass"];
  const MIN_PASSWORD_LENGTH = 8;

  /* Logging out clears the login session (never the saved admin password). */
  const LOGIN_PAGE = "Login.html";
  const SESSION_KEYS = [
    "uniwearAdminSession",
    "uniwearAdminLoggedIn",
    "uniwearCurrentAdmin",
    "uniwearIsAdmin",
    "uniwearRole",
    "uniwearLoggedIn",
    "adminLoggedIn",
    "isLoggedIn"
  ];

  const RESERVATION_STATUSES = [
    "Pending",
    "Approved",
    "Ready for Pickup",
    "Completed",
    "Cancelled",
    "Rejected"
  ];

  /* Reservations deleted on the Reservation Management page are hidden for
     this many days before being permanently removed. Must match
     reservationManagementScript.js. */
  const RETENTION_DAYS = 30;

  const SIZES = ["S", "M", "L", "XL"];

  const CHART_COLORS = [
    "#4263eb", "#8b5cf6", "#f59e0b", "#ef4444",
    "#10b981", "#0ea5e9", "#14b8a6", "#94a3b8", "#e34b62"
  ];

  let statisticsChart = null;


  /* =========================================================
     2. GENERAL HELPERS
     ========================================================= */

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => document.querySelectorAll(selector);

  const ESCAPE_MAP = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  };

  const escapeHTML = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ESCAPE_MAP[char]);

  const setText = (selector, value) => {
    const element = $(selector);
    if (element) element.textContent = String(value ?? "");
  };

  const setHTML = (selector, html) => {
    const element = $(selector);
    if (element) element.innerHTML = html;
  };

  const getNumber = (value) => {
    const number = Number(String(value ?? 0).replace(/[₱,\s]/g, ""));
    return Number.isFinite(number) ? number : 0;
  };

  /** Reads a value from an object by dotted path, e.g. "student.name". */
  const getPath = (source, path) =>
    path.split(".").reduce((value, key) => value?.[key], source);

  /** First truthy value among the given paths, otherwise the fallback. */
  const pick = (source, paths, fallback = "") => {
    for (const path of paths) {
      const value = getPath(source, path);
      if (value) return value;
    }
    return fallback;
  };

  /** First non-null value among the given paths (so 0 is kept). */
  const pickDefined = (source, paths, fallback) => {
    for (const path of paths) {
      const value = getPath(source, path);
      if (value !== undefined && value !== null) return value;
    }
    return fallback;
  };

  const formatDate = (value) => {
    if (!value) return "—";

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return String(value);

    return date.toLocaleDateString("en-PH", {
      year: "numeric",
      month: "short",
      day: "numeric"
    });
  };

  const pluralize = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

  const getRecordId = (record) =>
    String(
      pickDefined(record, [
        "id",
        "productId",
        "reservationId",
        "studentId",
        "studentID",
        "student_id",
        "referenceNumber"
      ], "")
    );

  const normalizeStatus = (status) => {
    const value = String(status || "Pending").toLowerCase();

    if (value.includes("reject") || value.includes("declin")) return "Rejected";
    if (value.includes("cancel")) return "Cancelled";
    if (value.includes("complete") || value.includes("picked up")) return "Completed";
    if (value.includes("ready")) return "Ready for Pickup";
    /* The Reservation Management page stores "Approved" as "Confirmed". */
    if (
      value.includes("approv") ||
      value.includes("accept") ||
      value.includes("confirm")
    ) return "Approved";

    return "Pending";
  };

  const getStatusClass = (status) =>
    String(status || "unknown").toLowerCase().replace(/[^a-z0-9]+/g, "-");

  const statusBadge = (status) => `
    <span class="badge ${escapeHTML(getStatusClass(status))}">
      ${escapeHTML(status || "Unknown")}
    </span>
  `;

  const emptyRow = (colspan, message) =>
    `<tr><td colspan="${colspan}">${escapeHTML(message)}</td></tr>`;


  /* =========================================================
     3. LOCAL STORAGE
     ========================================================= */

  function readStorage(key) {
    try {
      const data = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(data) ? data : [];
    } catch (error) {
      console.error("Unable to read storage:", key, error);
      return [];
    }
  }

  /** Returns the first non-empty collection found under a type's keys. */
  function getStoredRecords(type) {
    for (const key of STORAGE_KEYS[type] || []) {
      const records = readStorage(key);
      if (records.length > 0) return records;
    }
    return [];
  }

  const getProducts = () => getStoredRecords("products");
  const getStudents = () => getStoredRecords("students");
  /* Soft-deleted reservations are hidden everywhere on the dashboard. */
  const getReservations = () =>
    getStoredRecords("reservations").filter((reservation) => !reservation.deletedAt);

  /** Finds where the products currently live so edits go back to the same key. */
  function findProductSource() {
    for (const key of STORAGE_KEYS.products) {
      const records = readStorage(key);
      if (records.length > 0) return { key, records };
    }
    return { key: STORAGE_KEYS.products[0], records: [] };
  }

  function writeProducts(key, products) {
    try {
      localStorage.setItem(key, JSON.stringify(products));
      window.dispatchEvent(new CustomEvent("uniwearDataUpdated"));
      return true;
    } catch (error) {
      console.error("Unable to save products:", error);
      return false;
    }
  }


  /* =========================================================
     4. PRODUCT DATA HELPERS
     ========================================================= */

  function getProductSizeStock(product, size) {
    const stock = pick(product, ["stock", "stocks", "sizeStock", "sizes"], {});

    if (Array.isArray(stock)) {
      const match = stock.find(
        (item) => String(item?.size || "").toUpperCase() === size
      );
      return getNumber(pickDefined(match, ["quantity", "stock", "available"]));
    }

    if (typeof stock === "object") {
      const sizeValue = stock[size] ?? stock[size.toLowerCase()];

      if (sizeValue && typeof sizeValue === "object") {
        return getNumber(
          pickDefined(sizeValue, ["quantity", "stock", "available"])
        );
      }

      if (sizeValue !== undefined) return getNumber(sizeValue);
    }

    return 0;
  }

  function getProductTotalStock(product) {
    const directStock = pickDefined(product, [
      "totalStock",
      "totalQuantity",
      "quantity",
      "stockQuantity"
    ]);

    if (directStock !== undefined) return getNumber(directStock);

    return SIZES.reduce(
      (total, size) => total + getProductSizeStock(product, size),
      0
    );
  }

  function getProductStockStatus(product) {
    const total = getProductTotalStock(product);

    if (total <= 0) return "Out of Stock";
    if (total <= LOW_STOCK_LIMIT) return "Low Stock";
    return "In Stock";
  }


  const getProductName = (product) =>
    pick(
      product,
      ["name", "productName", "uniformName", "title"],
      "Unnamed Product"
    );

  const getProductImage = (product) => pick(product, ["image", "imageUrl"]);

  /* =========================================================
     5. STUDENT DATA HELPERS
     ========================================================= */

  const getStudentName = (student) =>
    pick(student, ["fullName", "name", "studentName"]) ||
    [student?.firstName, student?.middleName, student?.lastName]
      .filter(Boolean)
      .join(" ") ||
    "Unnamed Student";

  const getStudentNumber = (student) =>
    pick(student, ["studentId", "studentID", "idNumber", "id"], "—");

  const getStudentEmail = (student) =>
    pick(student, ["email", "emailAddress"], "—");

  const getStudentProgram = (student) =>
    pick(student, ["course", "program", "strand", "department"], "—");

  function getStudentStatus(student) {
    const value = String(
      student?.status || (student?.active === false ? "Inactive" : "Active")
    );

    return /inactive|disabled|blocked/i.test(value) ? "Inactive" : "Active";
  }


  /* =========================================================
     6. RESERVATION DATA HELPERS
     ========================================================= */

  const getReservationId = (reservation) =>
    pick(
      reservation,
      ["reservationId", "id", "reservationNumber", "referenceNumber", "bookingId"],
      "—"
    );

  function getReservationStudent(reservation) {
    const direct = pick(reservation, [
      "studentName",
      "fullName",
      "name",
      "student.name",
      "student.fullName"
    ]);
    if (direct) return direct;

    const student = reservation?.student;

    if (typeof student === "string" && student) return student;

    if (student && typeof student === "object") {
      const joined = [student.firstName, student.lastName].filter(Boolean).join(" ");
      if (joined) return joined;
    }

    return pick(reservation, ["studentId", "student.studentId", "student.id"], "Unknown Student");
  }

  function getReservationProduct(reservation) {
    if (typeof reservation?.product === "string") return reservation.product;

    return pick(
      reservation,
      ["productName", "uniformName", "product.name", "uniform.name"],
      "Uniform reservation"
    );
  }

  const getReservationSize = (reservation) =>
    pick(reservation, ["size", "selectedSize", "uniformSize"], "—");

  const getReservationQuantity = (reservation) =>
    Math.max(
      0,
      getNumber(pickDefined(reservation, ["quantity", "qty", "units"], 1))
    );

  const getReservationDate = (reservation) =>
    pick(reservation, ["date", "reservationDate", "createdAt", "timestamp"]);

  function getReservationStatus(reservation) {
    const status = normalizeStatus(
      pick(reservation, ["status", "reservationStatus"], "Pending")
    );

    /* Rejected reservations are stored as Cancelled with a "rejected" flag. */
    return status === "Cancelled" && reservation?.rejected ? "Rejected" : status;
  }

  const getReservationTime = (reservation) =>
    new Date(getReservationDate(reservation)).getTime() || 0;


  /* =========================================================
     6B. 30-DAY RECOVERY PERIOD
     Mirrors reservationManagementScript.js so deleted reservations are
     permanently removed even if the admin only opens the dashboard.
     ========================================================= */

  function findReservationSource() {
    for (const key of STORAGE_KEYS.reservations) {
      const records = readStorage(key);
      if (records.length > 0) return { key, records };
    }
    return { key: STORAGE_KEYS.reservations[0], records: [] };
  }

  function purgeExpiredReservations() {
    const { key, records } = findReservationSource();
    if (records.length === 0) return 0;

    const now = Date.now();
    const limit = RETENTION_DAYS * 24 * 60 * 60 * 1000;

    const kept = records.filter((reservation) => {
      if (!reservation.deletedAt) return true;

      const deletedAt = new Date(reservation.deletedAt).getTime();
      return !Number.isFinite(deletedAt) || deletedAt + limit > now;
    });

    if (kept.length === records.length) return 0;

    try {
      localStorage.setItem(key, JSON.stringify(kept));
    } catch (error) {
      console.error("Unable to save reservations:", error);
      return 0;
    }

    return records.length - kept.length;
  }


  /* =========================================================
     7. SHARED AGGREGATES
     ========================================================= */

  function countReservationsByStatus(reservations) {
    const counts = Object.fromEntries(
      RESERVATION_STATUSES.map((status) => [status, 0])
    );

    reservations.forEach((reservation) => {
      counts[getReservationStatus(reservation)] += 1;
    });

    return counts;
  }

  function countProductsByStockStatus(products) {
    const counts = { "In Stock": 0, "Low Stock": 0, "Out of Stock": 0 };

    products.forEach((product) => {
      counts[getProductStockStatus(product)] += 1;
    });

    return counts;
  }

  const analysisLine = (label, value) =>
    `<p>${escapeHTML(label)}: <strong>${escapeHTML(value)}</strong></p>`;


  /* =========================================================
     8. STATISTICS CARDS AND CHART
     ========================================================= */

  function updateDashboardStats(products, students, reservations, statusCounts) {
    setText("#totalProducts", products.length);
    setText("#totalStudents", students.length);
    setText("#totalReservations", reservations.length);
    setText("#pendingReservations", statusCounts.Pending);
  }

  function updateStatisticsChart(products, students, reservations, statusCounts) {
    const canvas = $("#statisticsChart");
    if (!canvas || typeof Chart === "undefined") return;

    const data = {
      labels: [
        "Products",
        "Students",
        "Reservations",
        ...RESERVATION_STATUSES
      ],

      datasets: [{
        label: "Number of Records",
        data: [
          products.length,
          students.length,
          reservations.length,
          ...RESERVATION_STATUSES.map((status) => statusCounts[status])
        ],
        backgroundColor: CHART_COLORS,
        borderRadius: 7,
        borderSkipped: false,
        maxBarThickness: 48
      }]
    };

    if (statisticsChart) {
      statisticsChart.data = data;
      statisticsChart.update();
      return;
    }

    statisticsChart = new Chart(canvas, {
      type: "bar",
      data,
      options: {
        responsive: true,
        maintainAspectRatio: false,

        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: "#172033",
            padding: 12,
            displayColors: false
          }
        },

        scales: {
          x: {
            grid: { display: false },
            ticks: {
              color: "#64748b",
              font: { family: "DM Sans", size: 11, weight: "600" }
            }
          },

          y: {
            beginAtZero: true,
            ticks: { precision: 0, color: "#94a3b8" },
            grid: { color: "#edf1f7" }
          }
        }
      }
    });
  }


  /* =========================================================
     9. ANALYSIS CARDS
     ========================================================= */

  function renderInventoryAnalysis(products) {
    const totalUnits = products.reduce(
      (sum, product) => sum + getProductTotalStock(product),
      0
    );
    const stock = countProductsByStockStatus(products);

    setHTML("#inventoryAnalysisContent", [
      analysisLine("Total products", products.length),
      analysisLine("Total available units", totalUnits),
      analysisLine("In stock", stock["In Stock"]),
      analysisLine("Low stock", stock["Low Stock"]),
      analysisLine("Out of stock", stock["Out of Stock"])
    ].join(""));
  }

  function renderReservationAnalysis(reservations, statusCounts) {
    setHTML("#reservationAnalysisContent", [
      analysisLine("Total reservations", reservations.length),
      analysisLine("Pending", statusCounts.Pending),
      analysisLine("Approved", statusCounts.Approved),
      analysisLine("Ready for pickup", statusCounts["Ready for Pickup"]),
      analysisLine("Completed", statusCounts.Completed),
      analysisLine("Cancelled", statusCounts.Cancelled),
      analysisLine("Rejected", statusCounts.Rejected)
    ].join(""));
  }

  function renderStudentAnalysis(students) {
    const active = students.filter(
      (student) => getStudentStatus(student) === "Active"
    ).length;

    setHTML("#studentAnalysisContent", [
      analysisLine("Total registered students", students.length),
      analysisLine("Active students", active),
      analysisLine("Inactive students", students.length - active)
    ].join(""));
  }


  const isFeatured = (product) => product?.featured === true;
  const getFeaturedCount = (products) => products.filter(isFeatured).length;

  function getUniformView() {
    try {
      return localStorage.getItem(VIEW_STORAGE_KEY) === "list" ? "list" : "grid";
    } catch (error) {
      return "grid";
    }
  }

  function applyUniformView(view) {
    $("#uniformList")?.setAttribute("data-view", view);

    $$(".view-toggle-btn").forEach((button) => {
      const active = button.dataset.view === view;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function setUniformView(view) {
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, view);
    } catch (error) {
      /* The view still changes for this visit. */
    }
    applyUniformView(view);
  }

  /**
   * Out-of-stock uniforms cannot be featured, low-stock ones can, and the
   * total is capped at FEATURED_LIMIT.
   */
  function featureButton(product, featuredCount) {
    const id = getRecordId(product);
    const featured = isFeatured(product);
    const outOfStock = getProductStockStatus(product) === "Out of Stock";
    const label = featured ? "Remove from featured" : "Feature on home page";

    let blockedReason = "";

    if (!id) {
      blockedReason = "This uniform has no ID and cannot be featured.";
    } else if (!featured && outOfStock) {
      blockedReason = "Out-of-stock uniforms cannot be featured.";
    } else if (!featured && featuredCount >= FEATURED_LIMIT) {
      blockedReason = `Limit of ${FEATURED_LIMIT} featured uniforms reached.`;
    }

    return `
      <button
        type="button"
        class="feature-btn${featured ? " active" : ""}"
        data-id="${escapeHTML(id)}"
        aria-pressed="${featured}"
        aria-label="${escapeHTML(label)}: ${escapeHTML(getProductName(product))}"
        title="${escapeHTML(blockedReason || label)}"
        ${blockedReason ? "disabled" : ""}>
        <i class="fa-${featured ? "solid" : "regular"} fa-star"></i>
      </button>
    `;
  }

  function renderUniformList(products) {
    const list = $("#uniformList");
    if (!list) return;

    const featuredCount = getFeaturedCount(products);

    setText("#featuredCounterText", `Featured ${featuredCount}/${FEATURED_LIMIT}`);
    applyUniformView(getUniformView());

    if (products.length === 0) {
      list.innerHTML = `
        <div class="uniform-empty-state">
          <i class="fa-solid fa-shirt"></i>
          <p>No uniforms registered yet.</p>
        </div>
      `;
      return;
    }

    list.innerHTML = products.map((product) => {
      const image = getProductImage(product);
      const status = getProductStockStatus(product);
      const details = [pick(product, ["category"]), pick(product, ["gender"])]
        .filter(Boolean)
        .join(" · ");

      return `
        <article class="uniform-item${isFeatured(product) ? " is-featured" : ""}">
          <div class="uniform-item-image">
            ${image
              ? `<img src="${escapeHTML(image)}" alt="">`
              : `<i class="fa-solid fa-shirt"></i>`}
          </div>

          <div class="uniform-item-info">
            <h3>${escapeHTML(getProductName(product))}</h3>
            <p>${escapeHTML(details || "Uncategorized")}</p>
          </div>

          <div class="uniform-item-meta">
            <span class="uniform-item-stock">${getProductTotalStock(product)} units</span>
            <span class="uniform-item-status ${getStatusClass(status)}">${escapeHTML(status)}</span>
          </div>

          ${featureButton(product, featuredCount)}
        </article>
      `;
    }).join("");
  }

  function toggleFeatured(id) {
    const { key, records } = findProductSource();
    const product = records.find((item) => getRecordId(item) === String(id));

    if (!product) {
      showToast("Uniform could not be found.", "error");
      return;
    }

    const name = getProductName(product);
    const turningOn = !isFeatured(product);

    if (turningOn) {
      if (getProductStockStatus(product) === "Out of Stock") {
        showToast("Out-of-stock uniforms cannot be featured.", "error");
        return;
      }

      if (getFeaturedCount(records) >= FEATURED_LIMIT) {
        showToast(`You can feature up to ${FEATURED_LIMIT} uniforms.`, "error");
        return;
      }
    }

    const updated = records.map((item) =>
      item === product
        ? {
            ...item,
            featured: turningOn,
            featuredAt: turningOn ? new Date().toISOString() : null
          }
        : item
    );

    if (!writeProducts(key, updated)) {
      showToast("Could not save the change. Browser storage may be full.", "error");
      return;
    }

    showToast(
      turningOn
        ? `"${name}" is now featured on the home page.`
        : `"${name}" was removed from featured.`
    );
  }


  /* =========================================================
     10. TABLES
     ========================================================= */

  const matchesSearch = (values, query) =>
    values.join(" ").toLowerCase().includes(query);

  const matchesStatus = (status, filter) =>
    !filter || status.toLowerCase() === filter;

  const readToolbar = (searchSelector, filterSelector) => ({
    search: ($(searchSelector)?.value || "").trim().toLowerCase(),
    filter: ($(filterSelector)?.value || "").toLowerCase()
  });

  const viewButton = (type, id) => `
    <button
      type="button"
      class="secondary-button record-view-btn"
      data-type="${type}"
      data-id="${escapeHTML(id)}">
      View
    </button>
  `;

  const getReservationKey = (reservation) =>
    getRecordId(reservation) || getReservationId(reservation);

  const getStudentKey = (student) =>
    getRecordId(student) || getStudentNumber(student);

  function renderReservations() {
    const tbody = $("#reservationTableBody");
    if (!tbody) return;

    const { search, filter } = readToolbar(
      "#reservationSearch",
      "#reservationStatusFilter"
    );

    const filtered = getReservations().filter((reservation) =>
      matchesSearch(
        [
          getReservationId(reservation),
          getReservationStudent(reservation),
          getReservationProduct(reservation),
          getReservationSize(reservation)
        ],
        search
      ) && matchesStatus(getReservationStatus(reservation), filter)
    );

    const recent = filtered
      .slice()
      .sort((a, b) => getReservationTime(b) - getReservationTime(a))
      .slice(0, RECENT_RESERVATION_LIMIT);

    tbody.innerHTML = recent.length === 0
      ? emptyRow(8, "No reservations found.")
      : recent.map((reservation) => `
          <tr>
            <td>${escapeHTML(getReservationId(reservation))}</td>
            <td>${escapeHTML(getReservationStudent(reservation))}</td>
            <td>${escapeHTML(getReservationProduct(reservation))}</td>
            <td>${escapeHTML(getReservationSize(reservation))}</td>
            <td>${getReservationQuantity(reservation)}</td>
            <td>${escapeHTML(formatDate(getReservationDate(reservation)))}</td>
            <td>${statusBadge(getReservationStatus(reservation))}</td>
            <td>${viewButton("reservations", getReservationKey(reservation))}</td>
          </tr>
        `).join("");

    setText(
      "#reservationCount",
      `Showing ${recent.length} of ${filtered.length} matching reservations`
    );
  }

  function renderStudents() {
    const tbody = $("#studentTableBody");
    if (!tbody) return;

    const { search, filter } = readToolbar(
      "#studentSearch",
      "#studentStatusFilter"
    );

    const students = getStudents().filter((student) =>
      matchesSearch(
        [
          getStudentName(student),
          getStudentNumber(student),
          getStudentEmail(student),
          getStudentProgram(student)
        ],
        search
      ) && matchesStatus(getStudentStatus(student), filter)
    );

    tbody.innerHTML = students.length === 0
      ? emptyRow(5, "No student records found.")
      : students.slice(0, STUDENT_PREVIEW_LIMIT).map((student) => `
          <tr>
            <td>${escapeHTML(getStudentName(student))}</td>
            <td>${escapeHTML(getStudentNumber(student))}</td>
            <td>${escapeHTML(getStudentEmail(student))}</td>
            <td>${statusBadge(getStudentStatus(student))}</td>
            <td>${viewButton("students", getStudentKey(student))}</td>
          </tr>
        `).join("");

    setText(
      "#studentCount",
      `Showing ${Math.min(students.length, STUDENT_PREVIEW_LIMIT)} of ${pluralize(students.length, "student")}`
    );
  }


  /* =========================================================
     11. RECORD DETAILS MODAL
     ========================================================= */

  /* Each record type knows how to identify and describe itself. */
  const RECORD_TYPES = {
    students: {
      title: "Student Details",
      getKey: getStudentKey,
      getDetails: (record) => [
        ["Name", getStudentName(record)],
        ["Student ID", getStudentNumber(record)],
        ["Email", getStudentEmail(record)],
        ["Program", getStudentProgram(record)],
        ["Status", getStudentStatus(record)]
      ]
    },

    reservations: {
      title: "Reservation Details",
      getKey: getReservationKey,
      getDetails: (record) => [
        ["Reservation ID", getReservationId(record)],
        ["Student", getReservationStudent(record)],
        ["Uniform", getReservationProduct(record)],
        ["Size", getReservationSize(record)],
        ["Quantity", getReservationQuantity(record)],
        ["Date", formatDate(getReservationDate(record))],
        ["Status", getReservationStatus(record)]
      ]
    }
  };

  function openRecordDialog(type, id) {
    const dialog = $("#recordDialog");
    const content = $("#dialogContent");
    const config = RECORD_TYPES[type];

    if (!dialog || !content || !config) return;

    const record = getStoredRecords(type).find(
      (item) => String(config.getKey(item)) === String(id)
    );

    if (!record) {
      showToast("Record could not be found.", "error");
      return;
    }

    content.innerHTML = `
      <h2>${escapeHTML(config.title)}</h2>

      <div class="record-details">
        ${config.getDetails(record).map(([label, value]) => `
          <div class="record-detail-row">
            <span>${escapeHTML(label)}</span>
            <strong>${escapeHTML(value)}</strong>
          </div>
        `).join("")}
      </div>
    `;

    dialog.hidden = false;
    dialog.setAttribute("aria-hidden", "false");
  }

  function closeRecordDialog() {
    const dialog = $("#recordDialog");
    if (!dialog) return;

    dialog.hidden = true;
    dialog.setAttribute("aria-hidden", "true");
  }


  /* =========================================================
     12. NOTIFICATIONS
     ========================================================= */

  function showToast(message, type = "success") {
    let toast = $("#uniwearToast");

    if (!toast) {
      toast = document.createElement("div");
      toast.id = "uniwearToast";

      Object.assign(toast.style, {
        position: "fixed",
        right: "22px",
        bottom: "22px",
        zIndex: "9999",
        padding: "13px 18px",
        borderRadius: "10px",
        color: "#fff",
        boxShadow: "0 8px 25px rgba(0,0,0,.15)"
      });

      document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.style.background = type === "error" ? "#dc4c64" : "#142238";
    toast.hidden = false;

    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => {
      toast.hidden = true;
    }, TOAST_DURATION);
  }


  /* =========================================================
     13. NAVIGATION
     ========================================================= */

  function setupNavigation() {
    const sidebar = $("#sidebar");
    const toggle = $("#sidebarToggle");
    const backdrop = $("#sidebarBackdrop");
    const links = $$(".sidebar-nav .nav-item");

    /* Mobile drawer: toggle button, backdrop, Escape and resize all close it. */
    function setSidebarOpen(open) {
      sidebar?.classList.toggle("mobile-open", open);
      backdrop?.classList.toggle("show", open);
      document.body.classList.toggle("sidebar-open", open);
      toggle?.setAttribute("aria-expanded", String(open));
    }

    toggle?.addEventListener("click", () => {
      setSidebarOpen(!sidebar?.classList.contains("mobile-open"));
    });

    backdrop?.addEventListener("click", () => setSidebarOpen(false));

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") setSidebarOpen(false);
    });

    window.addEventListener("resize", () => {
      if (window.innerWidth > MOBILE_BREAKPOINT) setSidebarOpen(false);
    });

    /* Sections tracked while scrolling, in page order. */
    const tracked = [
      { target: $("#analysis"), link: $('.sidebar-nav a[href="#analysis"]') },
      { target: $("#uniformManagement"), link: $('.sidebar-nav a[href="#uniformManagement"]') },
      { target: $("#students"), link: $('.sidebar-nav a[href="#students"]') },
      { target: $("#reservations"), link: $('.sidebar-nav a[href="#reservations"]') }
    ].filter((item) => item.target && item.link);

    const TRIGGER_OFFSET = 140; // just below the sticky top bar
    let scrollLocked = false;
    let lockTimer = null;
    let ticking = false;

    const setActive = (activeLink) => {
      links.forEach((item) => {
        const isActive = item === activeLink;
        item.classList.toggle("active", isActive);

        if (isActive) item.setAttribute("aria-current", "true");
        else item.removeAttribute("aria-current");
      });
    };

    function updateActiveFromScroll() {
      ticking = false;
      if (scrollLocked || tracked.length === 0) return;

      const atBottom =
        window.innerHeight + window.scrollY >=
        document.documentElement.scrollHeight - 4;

      let current = tracked[0];

      if (atBottom) {
        current = tracked[tracked.length - 1];
      } else {
        for (const item of tracked) {
          if (item.target.getBoundingClientRect().top <= TRIGGER_OFFSET) {
            current = item;
          }
        }
      }

      setActive(current.link);
    }

    function requestUpdate() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(updateActiveFromScroll);
    }

    /* Hold the clicked item active while the smooth scroll runs. */
    function lockScrollTracking() {
      scrollLocked = true;
      clearTimeout(lockTimer);

      lockTimer = setTimeout(() => {
        scrollLocked = false;
        updateActiveFromScroll();
      }, 800);
    }

    links.forEach((link) => {
      link.addEventListener("click", (event) => {
        setActive(link);

        if (window.innerWidth <= MOBILE_BREAKPOINT) setSidebarOpen(false);

        // In-page anchors scroll smoothly; other links navigate normally.
        const href = link.getAttribute("href") || "";
        if (!href.startsWith("#")) return;

        const target = $(href);
        if (!target) return;

        event.preventDefault();
        lockScrollTracking();
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        history.replaceState(null, "", href);
      });
    });

    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate);
    updateActiveFromScroll();
  }


  /* =========================================================
     14. EVENT LISTENERS
     ========================================================= */

  function setupEventListeners() {
    $("#reservationSearch")?.addEventListener("input", renderReservations);
    $("#reservationStatusFilter")?.addEventListener("change", renderReservations);
    $("#studentSearch")?.addEventListener("input", renderStudents);
    $("#studentStatusFilter")?.addEventListener("change", renderStudents);

    document.addEventListener("click", (event) => {
      const button = event.target.closest(".record-view-btn");
      if (button) openRecordDialog(button.dataset.type, button.dataset.id);
    });

    $("#closeDialog")?.addEventListener("click", closeRecordDialog);
    $("#cancelDialog")?.addEventListener("click", closeRecordDialog);

    $("#recordDialog")?.addEventListener("click", (event) => {
      if (event.target.id === "recordDialog") closeRecordDialog();
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeTopDialog();
    });

    $("#uniformList")?.addEventListener("click", (event) => {
      const button = event.target.closest(".feature-btn");
      if (button && !button.disabled) toggleFeatured(button.dataset.id);
    });

    $$(".view-toggle-btn").forEach((button) => {
      button.addEventListener("click", () => setUniformView(button.dataset.view));
    });

    $("#openAddUniform")?.addEventListener("click", () => {
      window.location.href = "uniformManagement.html#addUniformSection";
    });

  }


  /* =========================================================
     14B. HEADER MENUS (profile, notifications, messages)
     ========================================================= */

  function timeAgo(value) {
    const time = new Date(value).getTime();
    if (!time) return "";

    const seconds = Math.max(0, (Date.now() - time) / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (seconds < 60) return "Just now";
    if (minutes < 60) return `${minutes}m ago`;
    if (hours < 24) return `${hours}h ago`;
    if (days < 7) return `${days}d ago`;

    return formatDate(value);
  }

  const initialOf = (name) => (String(name || "?").trim()[0] || "?").toUpperCase();

  function closeAllMenus(except = null) {
    $$(".menu-wrap").forEach((wrap) => {
      if (wrap === except) return;

      const panel = wrap.querySelector("[data-menu-panel]");
      const toggle = wrap.querySelector("[data-menu-toggle]");

      if (panel) panel.hidden = true;
      toggle?.setAttribute("aria-expanded", "false");
    });
  }

  function setupMenus() {
    $$(".menu-wrap").forEach((wrap) => {
      const toggle = wrap.querySelector("[data-menu-toggle]");
      const panel = wrap.querySelector("[data-menu-panel]");
      if (!toggle || !panel) return;

      toggle.addEventListener("click", (event) => {
        event.stopPropagation();

        const open = panel.hidden;
        closeAllMenus(wrap);

        panel.hidden = !open;
        toggle.setAttribute("aria-expanded", String(open));
      });

      /* Clicks inside a panel must not reach the outside-click closer. */
      panel.addEventListener("click", (event) => {
        event.stopPropagation();

        if (event.target.closest('[data-action="change-password"]')) {
          closeAllMenus();
          openPasswordDialog();
        }

        if (event.target.closest('[data-action="logout"]')) {
          closeAllMenus();
          logout();
        }
      });
    });

    document.addEventListener("click", () => closeAllMenus());

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") closeAllMenus();
    });
  }

  function logout() {
    if (!window.confirm("Are you sure you want to log out?")) return;

    try {
      SESSION_KEYS.forEach((key) => {
        localStorage.removeItem(key);
        sessionStorage.removeItem(key);
      });
    } catch (error) {
      console.error("Could not clear the login session:", error);
    }

    window.location.href = LOGIN_PAGE;
  }

  /* ---------- Notifications: recent reservations ---------- */

  function renderNotifications() {
    const list = $("#notificationList");
    if (!list) return;

    const reservations = getReservations();
    const pending = countReservationsByStatus(reservations).Pending;

    const badge = $("#notificationBadge");
    if (badge) {
      badge.textContent = pending > 99 ? "99+" : String(pending);
      badge.hidden = pending === 0;
    }

    setText(
      "#notificationSummary",
      pending ? `${pluralize(pending, "pending reservation")} to review` : "No pending reservations"
    );

    const recent = reservations
      .slice()
      .sort((a, b) => getReservationTime(b) - getReservationTime(a))
      .slice(0, NOTIFICATION_LIMIT);

    if (recent.length === 0) {
      list.innerHTML = `
        <div class="panel-empty">
          <i class="fa-regular fa-bell-slash"></i>
          No reservations yet.
        </div>`;
      return;
    }

    list.innerHTML = recent.map((reservation) => {
      const student = getReservationStudent(reservation);
      const quantity = getReservationQuantity(reservation);
      const size = getReservationSize(reservation);
      const detail = [
        getReservationProduct(reservation),
        size !== "—" ? `Size ${size}` : "",
        `× ${quantity}`
      ].filter(Boolean).join(" · ");

      return `
        <button type="button" class="panel-item"
          data-reservation="${escapeHTML(getReservationKey(reservation))}">
          <span class="panel-item-icon">${escapeHTML(initialOf(student))}</span>

          <span class="panel-item-body">
            <strong>${escapeHTML(student)}</strong>
            <span class="panel-item-sub">${escapeHTML(detail)}</span>
          </span>

          <span class="panel-item-meta">
            ${statusBadge(getReservationStatus(reservation))}
            <span>${escapeHTML(timeAgo(getReservationDate(reservation)))}</span>
          </span>
        </button>`;
    }).join("");
  }

  /* ---------- Messages from the Contact page ---------- */

  function getMessages() {
    const messages = [];

    MESSAGE_KEYS.forEach((key) => {
      readStorage(key).forEach((item, index) => {
        if (!item || typeof item !== "object") return;

        messages.push({
          uid: `${key}::${index}`,
          key,
          index,
          name: pick(item, ["name", "fullName", "senderName", "studentName"], "Anonymous"),
          email: pick(item, ["email", "senderEmail", "emailAddress"]),
          subject: pick(item, ["subject", "topic", "title"], "No subject"),
          body: pick(item, ["message", "body", "content", "details"]),
          date: pick(item, ["createdAt", "date", "sentAt", "timestamp"]),
          read: item.read === true || item.isRead === true
        });
      });
    });

    return messages.sort(
      (a, b) => (new Date(b.date).getTime() || 0) - (new Date(a.date).getTime() || 0)
    );
  }

  function updateStoredMessage(message, change) {
    const records = readStorage(message.key);
    if (!records[message.index]) return false;

    if (change === "delete") records.splice(message.index, 1);
    else records[message.index] = { ...records[message.index], ...change };

    try {
      localStorage.setItem(message.key, JSON.stringify(records));
      return true;
    } catch (error) {
      console.error("Unable to save messages:", error);
      return false;
    }
  }

  function renderMessages() {
    const list = $("#messageList");
    if (!list) return;

    const messages = getMessages();
    const unread = messages.filter((message) => !message.read).length;

    const badge = $("#messageBadge");
    if (badge) {
      badge.textContent = unread > 99 ? "99+" : String(unread);
      badge.hidden = unread === 0;
    }

    setText(
      "#messageSummary",
      messages.length === 0
        ? "No messages"
        : unread
          ? `${pluralize(unread, "unread message")}`
          : "All caught up"
    );

    const markAll = $("#markAllMessages");
    if (markAll) markAll.disabled = unread === 0;

    if (messages.length === 0) {
      list.innerHTML = `
        <div class="panel-empty">
          <i class="fa-regular fa-envelope-open"></i>
          No messages from the Contact page yet.
        </div>`;
      return;
    }

    list.innerHTML = messages.slice(0, MESSAGE_MENU_LIMIT).map((message) => `
      <button type="button" class="panel-item${message.read ? "" : " unread"}"
        data-message="${escapeHTML(message.uid)}">
        <span class="panel-item-icon">${escapeHTML(initialOf(message.name))}</span>

        <span class="panel-item-body">
          <strong>${escapeHTML(message.name)}</strong>
          <span class="panel-item-sub">${escapeHTML(message.subject)}</span>
          <span class="panel-item-preview">${escapeHTML(message.body)}</span>
        </span>

        <span class="panel-item-meta">
          <span>${escapeHTML(timeAgo(message.date))}</span>
        </span>
      </button>
    `).join("");
  }

  let openMessageUid = null;

  function openMessageDialog(uid) {
    const message = getMessages().find((item) => item.uid === uid);
    if (!message) return;

    openMessageUid = uid;

    setText("#messageDialogSubject", message.subject);
    setText(
      "#messageDialogMeta",
      `From ${message.name}${message.email ? ` <${message.email}>` : ""}` +
      (message.date ? ` · ${formatDate(message.date)}` : "")
    );
    setText("#messageDialogBody", message.body || "(No message text)");

    const reply = $("#replyMessageLink");
    if (reply) {
      reply.hidden = !message.email;
      reply.href = message.email
        ? `mailto:${encodeURIComponent(message.email).replace(/%40/g, "@")}` +
          `?subject=${encodeURIComponent("Re: " + message.subject)}`
        : "#";
    }

    openDialog("messageDialog");

    if (!message.read && updateStoredMessage(message, { read: true })) {
      renderMessages();
    }
  }

  function setupMessageActions() {
    $("#messageList")?.addEventListener("click", (event) => {
      const item = event.target.closest("[data-message]");
      if (!item) return;

      closeAllMenus();
      openMessageDialog(item.dataset.message);
    });

    $("#notificationList")?.addEventListener("click", (event) => {
      const item = event.target.closest("[data-reservation]");
      if (!item) return;

      closeAllMenus();
      openRecordDialog("reservations", item.dataset.reservation);
    });

    $("#markAllMessages")?.addEventListener("click", () => {
      getMessages()
        .filter((message) => !message.read)
        .reverse() // higher indexes first keeps stored positions valid
        .forEach((message) => updateStoredMessage(message, { read: true }));

      renderMessages();
    });

    $("#deleteMessageButton")?.addEventListener("click", () => {
      const message = getMessages().find((item) => item.uid === openMessageUid);
      if (!message) return;

      if (!window.confirm("Delete this message? This cannot be undone.")) return;

      if (updateStoredMessage(message, "delete")) {
        closeDialog("messageDialog");
        renderMessages();
        showToast("Message deleted.");
      } else {
        showToast("Could not delete the message.", "error");
      }
    });
  }


  /* =========================================================
     14C. DIALOG HELPERS
     ========================================================= */

  function openDialog(id) {
    const dialog = document.getElementById(id);
    if (!dialog) return;

    dialog.hidden = false;
    dialog.setAttribute("aria-hidden", "false");
  }

  function closeDialog(id) {
    const dialog = document.getElementById(id);
    if (!dialog) return;

    dialog.hidden = true;
    dialog.setAttribute("aria-hidden", "true");
  }

  /* Closes whichever dialog is on top (the last one open in the page). */
  function closeTopDialog() {
    const open = Array.from($$(".modal-overlay")).filter((dialog) => !dialog.hidden);
    const top = open[open.length - 1];
    if (top) closeDialog(top.id);
  }

  function setupDialogs() {
    document.addEventListener("click", (event) => {
      /* Close buttons inside the new dialogs. */
      const closer = event.target.closest("[data-close-dialog]");
      if (closer) {
        const dialog = closer.closest(".modal-overlay");
        if (dialog) closeDialog(dialog.id);
        return;
      }

      /* Click on the dark backdrop. */
      if (event.target.classList?.contains("modal-overlay")) {
        closeDialog(event.target.id);
      }
    });
  }


  /* =========================================================
     14D. CHANGE PASSWORD
     ========================================================= */

  function findAdminAccount() {
    for (const key of ADMIN_KEYS) {
      try {
        const account = JSON.parse(localStorage.getItem(key) || "null");

        if (account && typeof account === "object" && !Array.isArray(account)) {
          const field = PASSWORD_FIELDS.find((name) => account[name] !== undefined) || "";
          return { key, account, field };
        }
      } catch (error) {
        /* try the next key */
      }
    }

    return { key: ADMIN_KEYS[0], account: null, field: "" };
  }

  function showPasswordError(message) {
    const error = $("#passwordError");
    if (!error) return;

    error.textContent = message;
    error.hidden = !message;
  }

  function openPasswordDialog() {
    $("#passwordForm")?.reset();
    showPasswordError("");

    ["currentPassword", "newPassword", "confirmPassword"].forEach((id) => {
      const input = document.getElementById(id);
      if (input) input.type = "password";
    });

    /* Without a saved admin password there is nothing to check against. */
    const { field } = findAdminAccount();
    const hint = $("#passwordHint");

    if (hint) {
      hint.hidden = Boolean(field);
      hint.textContent = field
        ? ""
        : "No saved admin password was found in this browser, so the current password will not be checked.";
    }

    openDialog("passwordDialog");
    document.getElementById(field ? "currentPassword" : "newPassword")?.focus();
  }

  function setupPasswordForm() {
    const form = $("#passwordForm");
    if (!form) return;

    $("#showPasswords")?.addEventListener("change", (event) => {
      ["currentPassword", "newPassword", "confirmPassword"].forEach((id) => {
        const input = document.getElementById(id);
        if (input) input.type = event.target.checked ? "text" : "password";
      });
    });

    form.addEventListener("submit", (event) => {
      event.preventDefault();

      const current = $("#currentPassword").value;
      const next = $("#newPassword").value;
      const confirmation = $("#confirmPassword").value;

      const { key, account, field } = findAdminAccount();

      if (field && current !== String(account[field])) {
        return showPasswordError("The current password is incorrect.");
      }

      if (next.length < MIN_PASSWORD_LENGTH) {
        return showPasswordError(`The new password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      }

      if (!/[A-Za-z]/.test(next) || !/\d/.test(next)) {
        return showPasswordError("The new password must contain at least one letter and one number.");
      }

      if (next !== confirmation) {
        return showPasswordError("The new passwords do not match.");
      }

      if (field && next === current) {
        return showPasswordError("Choose a password different from the current one.");
      }

      const updated = {
        ...(account || { username: "admin" }),
        [field || PASSWORD_FIELDS[0]]: next,
        passwordUpdatedAt: new Date().toISOString()
      };

      try {
        localStorage.setItem(key, JSON.stringify(updated));
      } catch (error) {
        console.error("Unable to save the password:", error);
        return showPasswordError("Could not save the new password. Browser storage may be full.");
      }

      form.reset();
      closeDialog("passwordDialog");
      showToast("Password updated successfully.");
    });
  }


  /* =========================================================
     15. REFRESH AND CROSS-PAGE UPDATES
     ========================================================= */

  function refreshDashboard() {
    purgeExpiredReservations();

    const products = getProducts();
    const students = getStudents();
    const reservations = getReservations();
    const statusCounts = countReservationsByStatus(reservations);

    updateDashboardStats(products, students, reservations, statusCounts);
    updateStatisticsChart(products, students, reservations, statusCounts);

    renderInventoryAnalysis(products);
    renderReservationAnalysis(reservations, statusCounts);
    renderStudentAnalysis(students);
    renderUniformList(products);

    renderReservations();
    renderStudents();

    renderNotifications();
    renderMessages();

  }

  function setupStorageListeners() {
    const relevantKeys = [...Object.values(STORAGE_KEYS).flat(), ...MESSAGE_KEYS, ...ADMIN_KEYS];

    window.addEventListener("storage", (event) => {
      if (event.key === null || relevantKeys.includes(event.key)) {
        refreshDashboard();
      }
    });

    ["uniwearDataUpdated", "reservationsUpdated"].forEach((eventName) => {
      window.addEventListener(eventName, refreshDashboard);
    });

    window.addEventListener("focus", refreshDashboard);
  }


  /* =========================================================
     16. INITIALIZATION
     ========================================================= */

  function initializeDashboard() {
    setupNavigation();
    setupEventListeners();
    setupMenus();
    setupDialogs();
    setupPasswordForm();
    setupMessageActions();
    setupStorageListeners();
    refreshDashboard();

    /* Keeps "5m ago" labels fresh. */
    setInterval(() => {
      renderNotifications();
      renderMessages();
    }, 60000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeDashboard, { once: true });
  } else {
    initializeDashboard();
  }
})();