
/* =========================================================
   UNIWEAR ADMIN DASHBOARD
   File: adminDashboardScript.js

   Designed for:
   - Analysis & Reports
   - System Statistics Chart
   - Student Management
   - Five Most Recent Reservations
   - LocalStorage prototype data
   ========================================================= */

(() => {
  "use strict";

  /* =========================================================
     1. CONFIGURATION
     ========================================================= */

  const STORAGE_KEYS = {
    products: [
      "uniwearProducts",
      "products",
      "productList",
      "uniformProducts"
    ],

    students: [
      "uniwearStudents",
      "students",
      "studentList",
      "registeredStudents"
    ],

    reservations: [
      "uniwearReservations",
      "uniwearReservation",
      "uniwearReservationHistory"
    ]
  };

  const LOW_STOCK_LIMIT = 5;
  const RECENT_RESERVATION_LIMIT = 5;

  const RESERVATION_STATUSES = [
    "Pending",
    "Approved",
    "Ready for Pickup",
    "Completed",
    "Cancelled"
  ];

  const SIZES = ["S", "M", "L", "XL"];

  let statisticsChart = null;
  let activeDialogRecord = null;


  /* =========================================================
     2. GENERAL HELPERS
     ========================================================= */

  const $ = (selector) => document.querySelector(selector);

  const escapeHTML = (value) => {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  };

  function setText(selector, value) {
    const element = $(selector);

    if (element) {
      element.textContent = String(value ?? "");
    }
  }

  function getNumber(value) {
    const number = Number(
      String(value ?? 0).replace(/[₱,\s]/g, "")
    );

    return Number.isFinite(number) ? number : 0;
  }

  function formatDate(value) {
    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return String(value);
    }

    return date.toLocaleDateString("en-PH", {
      year: "numeric",
      month: "short",
      day: "numeric"
    });
  }

  function getRecordId(record) {
    return String(
      record?.id ??
      record?.productId ??
      record?.reservationId ??
      record?.studentId ??
      record?.studentID ??
      record?.student_id ??
      record?.referenceNumber ??
      ""
    );
  }

  function normalizeStatus(status) {
    const value = String(status || "Pending").toLowerCase();

    if (value.includes("cancel")) return "Cancelled";
    if (value.includes("complete") || value.includes("picked up")) {
      return "Completed";
    }
    if (value.includes("ready")) return "Ready for Pickup";
    if (value.includes("approv")) return "Approved";

    return "Pending";
  }

  function getStatusClass(status) {
    return String(status || "unknown")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");
  }

  function statusBadge(status) {
    return `
      <span class="badge ${escapeHTML(getStatusClass(status))}">
        ${escapeHTML(status || "Unknown")}
      </span>
    `;
  }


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

  function getStoredRecords(type) {
    const keys = STORAGE_KEYS[type];

    if (!keys) return [];

    for (const key of keys) {
      const records = readStorage(key);

      if (records.length > 0) {
        return records;
      }
    }

    return [];
  }

  function getProducts() {
    return getStoredRecords("products");
  }

  function getStudents() {
    return getStoredRecords("students");
  }

  function getReservations() {
    return getStoredRecords("reservations");
  }


  /* =========================================================
     4. PRODUCT DATA HELPERS
     ========================================================= */

  function getProductName(product) {
    return (
      product?.name ||
      product?.productName ||
      product?.uniformName ||
      product?.title ||
      "Unnamed Product"
    );
  }

  function getProductSizeStock(product, size) {
    const stock = product?.stock || product?.stocks ||
      product?.sizeStock || product?.sizes || {};

    if (Array.isArray(stock)) {
      const match = stock.find(item =>
        String(item?.size || "").toUpperCase() === size
      );

      return getNumber(
        match?.quantity ?? match?.stock ?? match?.available
      );
    }

    if (typeof stock === "object") {
      const sizeValue = stock[size] ?? stock[size.toLowerCase()];

      if (typeof sizeValue === "object" && sizeValue !== null) {
        return getNumber(
          sizeValue.quantity ?? sizeValue.stock ?? sizeValue.available
        );
      }

      if (sizeValue !== undefined) {
        return getNumber(sizeValue);
      }
    }

    return 0;
  }

  function getProductTotalStock(product) {
    const directStock =
      product?.totalStock ??
      product?.totalQuantity ??
      product?.quantity ??
      product?.stockQuantity;

    if (directStock !== undefined && directStock !== null) {
      return getNumber(directStock);
    }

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


  /* =========================================================
     5. STUDENT DATA HELPERS
     ========================================================= */

  function getStudentName(student) {
    return (
      student?.fullName ||
      student?.name ||
      student?.studentName ||
      [
        student?.firstName,
        student?.middleName,
        student?.lastName
      ].filter(Boolean).join(" ") ||
      "Unnamed Student"
    );
  }

  function getStudentNumber(student) {
    return (
      student?.studentId ||
      student?.studentID ||
      student?.idNumber ||
      student?.id ||
      "—"
    );
  }

  function getStudentEmail(student) {
    return (
      student?.email ||
      student?.emailAddress ||
      "—"
    );
  }

  function getStudentStatus(student) {
    const value = String(
      student?.status ||
      (student?.active === false ? "Inactive" : "Active")
    );

    return /inactive|disabled|blocked/i.test(value)
      ? "Inactive"
      : "Active";
  }

  function getStudentProgram(student) {
    return (
      student?.course ||
      student?.program ||
      student?.strand ||
      student?.department ||
      "—"
    );
  }


  /* =========================================================
     6. RESERVATION DATA HELPERS
     ========================================================= */

  function getReservationId(reservation) {
    return (
      reservation?.reservationId ||
      reservation?.id ||
      reservation?.reservationNumber ||
      reservation?.referenceNumber ||
      reservation?.bookingId ||
      "—"
    );
  }

  function getReservationStudent(reservation) {
    return (
      reservation?.studentName ||
      reservation?.fullName ||
      reservation?.name ||
      reservation?.student?.name ||
      reservation?.student?.fullName ||
      reservation?.studentId ||
      "Unknown Student"
    );
  }

  function getReservationProduct(reservation) {
    if (typeof reservation?.product === "string") {
      return reservation.product;
    }

    return (
      reservation?.productName ||
      reservation?.uniformName ||
      reservation?.product?.name ||
      reservation?.uniform?.name ||
      "Uniform reservation"
    );
  }

  function getReservationSize(reservation) {
    return (
      reservation?.size ||
      reservation?.selectedSize ||
      reservation?.uniformSize ||
      "—"
    );
  }

  function getReservationQuantity(reservation) {
    return Math.max(
      0,
      getNumber(
        reservation?.quantity ??
        reservation?.qty ??
        reservation?.units ??
        1
      )
    );
  }

  function getReservationDate(reservation) {
    return (
      reservation?.date ||
      reservation?.reservationDate ||
      reservation?.createdAt ||
      reservation?.timestamp ||
      ""
    );
  }

  function getReservationStatus(reservation) {
    return normalizeStatus(
      reservation?.status ||
      reservation?.reservationStatus ||
      "Pending"
    );
  }


  /* =========================================================
     7. DASHBOARD STATISTICS
     ========================================================= */

  function updateDashboardStats() {
    const products = getProducts();
    const students = getStudents();
    const reservations = getReservations();

    const pending = reservations.filter(
      reservation =>
        getReservationStatus(reservation) === "Pending"
    ).length;

    setText("#totalProducts", products.length);
    setText("#totalStudents", students.length);
    setText("#totalReservations", reservations.length);
    setText("#pendingReservations", pending);

    setText("#reportTotalProducts", products.length);
    setText("#reportTotalStudents", students.length);
    setText("#reportTotalReservations", reservations.length);

    updateStatisticsChart(products, students, reservations);
  }


  /* =========================================================
     8. STATISTICS GRAPH
     ========================================================= */

  function updateStatisticsChart(products, students, reservations) {
    const canvas = $("#statisticsChart");

    if (!canvas || typeof Chart === "undefined") {
      return;
    }

    const pending = reservations.filter(
      item => getReservationStatus(item) === "Pending"
    ).length;

    const approved = reservations.filter(
      item => getReservationStatus(item) === "Approved"
    ).length;

    const ready = reservations.filter(
      item => getReservationStatus(item) === "Ready for Pickup"
    ).length;

    const completed = reservations.filter(
      item => getReservationStatus(item) === "Completed"
    ).length;

    const cancelled = reservations.filter(
      item => getReservationStatus(item) === "Cancelled"
    ).length;

    const data = {
      labels: [
        "Products",
        "Students",
        "Reservations",
        "Pending",
        "Approved",
        "Ready for Pickup",
        "Completed",
        "Cancelled"
      ],

      datasets: [{
        label: "Number of Records",

        data: [
          products.length,
          students.length,
          reservations.length,
          pending,
          approved,
          ready,
          completed,
          cancelled
        ],

        backgroundColor: [
          "#4263eb",
          "#8b5cf6",
          "#f59e0b",
          "#ef4444",
          "#10b981",
          "#0ea5e9",
          "#14b8a6",
          "#94a3b8"
        ],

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
          legend: {
            display: false
          },

          tooltip: {
            backgroundColor: "#172033",
            padding: 12,
            displayColors: false
          }
        },

        scales: {
          x: {
            grid: {
              display: false
            },

            ticks: {
              color: "#64748b",
              font: {
                family: "DM Sans",
                size: 11,
                weight: "600"
              }
            }
          },

          y: {
            beginAtZero: true,

            ticks: {
              precision: 0,
              color: "#94a3b8"
            },

            grid: {
              color: "#edf1f7"
            }
          }
        }
      }
    });
  }


  /* =========================================================
     9. OVERALL ANALYSIS
     ========================================================= */

  function renderOverallAnalysis() {
    const products = getProducts();
    const students = getStudents();
    const reservations = getReservations();

    /* INVENTORY */

    const totalUnits = products.reduce(
      (sum, product) =>
        sum + getProductTotalStock(product),
      0
    );

    const inStock = products.filter(
      product => getProductStockStatus(product) === "In Stock"
    ).length;

    const lowStock = products.filter(
      product => getProductStockStatus(product) === "Low Stock"
    ).length;

    const outOfStock = products.filter(
      product => getProductStockStatus(product) === "Out of Stock"
    ).length;

    const inventoryElement = $("#inventoryAnalysisContent");

    if (inventoryElement) {
      inventoryElement.innerHTML = `
        <p>Total products: <strong>${products.length}</strong></p>
        <p>Total available units: <strong>${totalUnits}</strong></p>
        <p>In stock: <strong>${inStock}</strong></p>
        <p>Low stock: <strong>${lowStock}</strong></p>
        <p>Out of stock: <strong>${outOfStock}</strong></p>
      `;
    }

    /* RESERVATIONS */

    const statusCounts = {};

    RESERVATION_STATUSES.forEach(status => {
      statusCounts[status] = reservations.filter(
        item => getReservationStatus(item) === status
      ).length;
    });

    const reservationElement = $("#reservationAnalysisContent");

    if (reservationElement) {
      reservationElement.innerHTML = `
        <p>Total reservations: <strong>${reservations.length}</strong></p>
        <p>Pending: <strong>${statusCounts.Pending}</strong></p>
        <p>Approved: <strong>${statusCounts.Approved}</strong></p>
        <p>Ready for pickup: <strong>${statusCounts["Ready for Pickup"]}</strong></p>
        <p>Completed: <strong>${statusCounts.Completed}</strong></p>
        <p>Cancelled: <strong>${statusCounts.Cancelled}</strong></p>
      `;
    }

    /* STUDENTS */

    const activeStudents = students.filter(
      student => getStudentStatus(student) === "Active"
    ).length;

    const inactiveStudents = students.length - activeStudents;

    const studentElement = $("#studentAnalysisContent");

    if (studentElement) {
      studentElement.innerHTML = `
        <p>Total registered students: <strong>${students.length}</strong></p>
        <p>Active students: <strong>${activeStudents}</strong></p>
        <p>Inactive students: <strong>${inactiveStudents}</strong></p>
      `;
    }

    /* REPORT SUMMARY */

    const reportElement = $("#reportContent");

    if (reportElement) {
      reportElement.innerHTML = `
        <div class="report-detail">
          <p>
            Your UniWear system currently has
            <strong>${products.length}</strong> products,
            <strong>${students.length}</strong> registered students,
            and <strong>${reservations.length}</strong> reservations.
          </p>
          <p>
            There are <strong>${statusCounts.Pending}</strong>
            reservations waiting for review.
          </p>
          <p>
            Inventory currently contains
            <strong>${totalUnits}</strong> units across all products.
          </p>
        </div>
      `;
    }
  }


  /* =========================================================
     10. RESERVATION TABLE
     ========================================================= */

  function renderReservations() {
    const tbody = $("#reservationTableBody");

    if (!tbody) return;

    const search = (
      $("#reservationSearch")?.value || ""
    ).trim().toLowerCase();

    const filter = (
      $("#reservationStatusFilter")?.value || ""
    ).toLowerCase();

    const allReservations = getReservations();

    const filtered = allReservations.filter(reservation => {
      const searchable = [
        getReservationId(reservation),
        getReservationStudent(reservation),
        getReservationProduct(reservation),
        getReservationSize(reservation)
      ].join(" ").toLowerCase();

      const matchesSearch = searchable.includes(search);

      const matchesStatus =
        !filter ||
        getReservationStatus(reservation).toLowerCase() === filter;

      return matchesSearch && matchesStatus;
    });

    const sorted = filtered.slice().sort((a, b) => {
      const dateA = new Date(getReservationDate(a)).getTime() || 0;
      const dateB = new Date(getReservationDate(b)).getTime() || 0;

      return dateB - dateA;
    });

    const recentReservations = sorted.slice(
      0,
      RECENT_RESERVATION_LIMIT
    );

    if (recentReservations.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8">
            No reservations found.
          </td>
        </tr>
      `;
    } else {
      tbody.innerHTML = recentReservations.map(reservation => {
        const id = getRecordId(reservation) ||
          getReservationId(reservation);

        const status = getReservationStatus(reservation);

        return `
          <tr>
            <td>${escapeHTML(getReservationId(reservation))}</td>

            <td>${escapeHTML(getReservationStudent(reservation))}</td>

            <td>${escapeHTML(getReservationProduct(reservation))}</td>

            <td>${escapeHTML(getReservationSize(reservation))}</td>

            <td>${getReservationQuantity(reservation)}</td>

            <td>${escapeHTML(formatDate(getReservationDate(reservation)))}</td>

            <td>${statusBadge(status)}</td>

            <td>
              <button
                type="button"
                class="secondary-button record-view-btn"
                data-type="reservation"
                data-id="${escapeHTML(id)}">
                View
              </button>
            </td>
          </tr>
        `;
      }).join("");
    }

    setText(
      "#reservationCount",
      `Showing ${recentReservations.length} of ${filtered.length} matching reservations`
    );
  }


  /* =========================================================
     11. STUDENT TABLE
     ========================================================= */

  function renderStudents() {
    const tbody = $("#studentTableBody");

    if (!tbody) return;

    const search = (
      $("#studentSearch")?.value || ""
    ).trim().toLowerCase();

    const filter = (
      $("#studentStatusFilter")?.value || ""
    ).toLowerCase();

    const students = getStudents().filter(student => {
      const searchable = [
        getStudentName(student),
        getStudentNumber(student),
        getStudentEmail(student),
        getStudentProgram(student)
      ].join(" ").toLowerCase();

      const matchesSearch = searchable.includes(search);

      const matchesStatus =
        !filter ||
        getStudentStatus(student).toLowerCase() === filter;

      return matchesSearch && matchesStatus;
    });

    if (students.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="5">No student records found.</td>
        </tr>
      `;
    } else {
      tbody.innerHTML = students.map(student => {
        const id = getRecordId(student) || getStudentNumber(student);

        return `
          <tr>
            <td>${escapeHTML(getStudentName(student))}</td>

            <td>${escapeHTML(getStudentNumber(student))}</td>

            <td>${escapeHTML(getStudentEmail(student))}</td>

            <td>${statusBadge(getStudentStatus(student))}</td>

            <td>
              <button
                type="button"
                class="secondary-button record-view-btn"
                data-type="student"
                data-id="${escapeHTML(id)}">
                View
              </button>
            </td>
          </tr>
        `;
      }).join("");
    }

    setText(
      "#studentCount",
      `Showing ${students.length} student${students.length === 1 ? "" : "s"}`
    );
  }


  /* =========================================================
     12. RECORD DETAILS MODAL
     ========================================================= */

  function findRecord(type, id) {
    const records = getStoredRecords(type);

    return records.find(record => {
      const recordId = getRecordId(record);

      return String(recordId) === String(id);
    });
  }

  function openRecordDialog(type, id) {
    const dialog = $("#recordDialog");
    const content = $("#dialogContent");

    if (!dialog || !content) return;

    const record = findRecord(type, id);

    if (!record) {
      showToast("Record could not be found.", "error");
      return;
    }

    activeDialogRecord = record;

    let title = "Record Details";
    let details = [];

    if (type === "student") {
      title = "Student Details";

      details = [
        ["Name", getStudentName(record)],
        ["Student ID", getStudentNumber(record)],
        ["Email", getStudentEmail(record)],
        ["Program", getStudentProgram(record)],
        ["Status", getStudentStatus(record)]
      ];
    }

    if (type === "reservation") {
      title = "Reservation Details";

      details = [
        ["Reservation ID", getReservationId(record)],
        ["Student", getReservationStudent(record)],
        ["Uniform", getReservationProduct(record)],
        ["Size", getReservationSize(record)],
        ["Quantity", getReservationQuantity(record)],
        ["Date", formatDate(getReservationDate(record))],
        ["Status", getReservationStatus(record)]
      ];
    }

    content.innerHTML = `
      <h2>${escapeHTML(title)}</h2>

      <div class="record-details">
        ${details.map(([label, value]) => `
          <div class="record-detail-row">
            <span>${escapeHTML(label)}</span>
            <strong>${escapeHTML(value)}</strong>
          </div>
        `).join("")}
      </div>
    `;

    const saveButton = $("#saveDialog");

    if (saveButton) {
      saveButton.hidden = true;
    }

    dialog.hidden = false;
    dialog.setAttribute("aria-hidden", "false");
  }

  function closeRecordDialog() {
    const dialog = $("#recordDialog");

    if (!dialog) return;

    dialog.hidden = true;
    dialog.setAttribute("aria-hidden", "true");

    activeDialogRecord = null;
  }


  /* =========================================================
     13. NOTIFICATIONS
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
        background: type === "error" ? "#dc4c64" : "#142238",
        boxShadow: "0 8px 25px rgba(0,0,0,.15)"
      });

      document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.style.background =
      type === "error" ? "#dc4c64" : "#142238";

    toast.hidden = false;

    clearTimeout(toast.timer);

    toast.timer = setTimeout(() => {
      toast.hidden = true;
    }, 3000);
  }


  /* =========================================================
     14. NAVIGATION
     ========================================================= */

  function setupNavigation() {
    const dashboard = $("#dashboardLayout");
    const sidebar = $("#sidebar");

    $("#sidebarToggle")?.addEventListener("click", () => {
      dashboard?.classList.toggle("sidebar-collapsed");

      if (sidebar) {
        sidebar.classList.toggle("mobile-open");
      }
    });

    document.querySelectorAll(".sidebar-nav .nav-item").forEach(link => {
      link.addEventListener("click", () => {
        document.querySelectorAll(".sidebar-nav .nav-item")
          .forEach(item => item.classList.remove("active"));

        link.classList.add("active");

        if (window.innerWidth <= 768) {
          sidebar?.classList.remove("mobile-open");
          dashboard?.classList.add("sidebar-collapsed");
        }
      });
    });

    document.querySelectorAll('.sidebar-nav a[href^="#"]').forEach(link => {
      link.addEventListener("click", event => {
        const target = $(link.getAttribute("href"));

        if (!target) return;

        event.preventDefault();

        target.scrollIntoView({
          behavior: "smooth",
          block: "start"
        });

        history.replaceState(
          null,
          "",
          link.getAttribute("href")
        );
      });
    });
  }


  /* =========================================================
     15. EVENT LISTENERS
     ========================================================= */

  function setupEventListeners() {

    /* Search and filters */

    $("#reservationSearch")?.addEventListener(
      "input",
      renderReservations
    );

    $("#reservationStatusFilter")?.addEventListener(
      "change",
      renderReservations
    );

    $("#studentSearch")?.addEventListener(
      "input",
      renderStudents
    );

    $("#studentStatusFilter")?.addEventListener(
      "change",
      renderStudents
    );


    /* View record buttons */

    document.addEventListener("click", event => {
      const button = event.target.closest(".record-view-btn");

      if (!button) return;

      openRecordDialog(
        button.dataset.type,
        button.dataset.id
      );
    });


    /* Modal controls */

    $("#closeDialog")?.addEventListener(
      "click",
      closeRecordDialog
    );

    $("#cancelDialog")?.addEventListener(
      "click",
      closeRecordDialog
    );

    $("#recordDialog")?.addEventListener("click", event => {
      if (event.target.id === "recordDialog") {
        closeRecordDialog();
      }
    });

    document.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        closeRecordDialog();
      }
    });


    /* Notification button */

    $("#notificationButton")?.addEventListener("click", () => {
      const pending = getReservations().filter(
        item => getReservationStatus(item) === "Pending"
      ).length;

      showToast(
        pending
          ? `You have ${pending} pending reservation${pending === 1 ? "" : "s"}.`
          : "You have no pending reservations."
      );
    });
  }


  /* =========================================================
     16. REFRESH DASHBOARD
     ========================================================= */

  function refreshDashboard() {
    updateDashboardStats();
    renderOverallAnalysis();
    renderReservations();
    renderStudents();
  }


  /* =========================================================
     17. CROSS-PAGE DATA UPDATES
     ========================================================= */

  function setupStorageListeners() {

    window.addEventListener("storage", event => {
      const relevantKeys = Object.values(STORAGE_KEYS).flat();

      if (
        event.key === null ||
        relevantKeys.includes(event.key)
      ) {
        refreshDashboard();
      }
    });

    window.addEventListener("uniwearDataUpdated", () => {
      refreshDashboard();
    });

    window.addEventListener("reservationsUpdated", () => {
      refreshDashboard();
    });

    window.addEventListener("focus", refreshDashboard);
  }


  /* =========================================================
     18. INITIALIZATION
     ========================================================= */

  function initializeDashboard() {
    setupNavigation();
    setupEventListeners();
    setupStorageListeners();

    refreshDashboard();

    console.log(
      "UniWear Admin Dashboard successfully initialized."
    );
  }


  if (document.readyState === "loading") {
    document.addEventListener(
      "DOMContentLoaded",
      initializeDashboard,
      { once: true }
    );
  } else {
    initializeDashboard();
  }

})();
