(function () {
    "use strict";

    /* =====================================================
       1. CONSTANTS
    ===================================================== */

    const KEY = Object.freeze({
        reservations: "uniwearReservations",
        latest: "uniwearReservation",
        history: "uniwearReservationHistory",
        deleted: "uniwearDeletedReservations",
        reviews: "uniwearReportReviews",
        student: "uniwearStudent",
        theme: "uniwear-dark-mode",
        legacyTheme: "uniwearDarkMode"
    });

    const PRODUCT_KEYS = ["uniwearProducts", "products"];
    const STUDENT_KEYS = ["uniwearStudents", "students"];
    const REPORT_TYPES = ["inventory", "reservations", "students"];
    const SIZES = ["S", "M", "L", "XL"];
    const LOW_STOCK_LIMIT = 5;

    const STATUS = Object.freeze({
        PENDING: "Pending",
        APPROVED: "Approved",
        READY: "Ready for Pickup",
        COMPLETED: "Completed",
        CANCELLED: "Cancelled"
    });

    /* Queue order: active work first, closed reservations last. */
    const STATUS_ORDER = Object.freeze({
        [STATUS.PENDING]: 1,
        [STATUS.APPROVED]: 2,
        [STATUS.READY]: 3,
        [STATUS.CANCELLED]: 4,
        [STATUS.COMPLETED]: 5
    });

    const STATUS_ALIASES = Object.freeze({
        pending: STATUS.PENDING,
        confirmed: STATUS.APPROVED,
        approved: STATUS.APPROVED,
        ready: STATUS.READY,
        "ready for pickup": STATUS.READY,
        complete: STATUS.COMPLETED,
        completed: STATUS.COMPLETED,
        canceled: STATUS.CANCELLED,
        cancelled: STATUS.CANCELLED
    });

    const STATUS_CLASS = Object.freeze({
        [STATUS.PENDING]: "pending",
        [STATUS.APPROVED]: "confirmed",
        [STATUS.READY]: "ready",
        [STATUS.COMPLETED]: "completed",
        [STATUS.CANCELLED]: "cancelled"
    });

    const ADMIN_STATUS_OPTIONS = [
        STATUS.PENDING,
        STATUS.APPROVED,
        STATUS.READY,
        STATUS.COMPLETED,
        STATUS.CANCELLED
    ];

    /* Populated in init() once the DOM is available. */
    let dom = {};
    let page = {};
    let darkModeToggle = null;


    /* =====================================================
       2. UTILITIES
    ===================================================== */

    const $ = (selector, root = document) => root.querySelector(selector);
    const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

    function readJSON(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (raw === null) return fallback;
            return JSON.parse(raw) ?? fallback;
        } catch (error) {
            console.error(`[UniWear] Unable to read "${key}"`, error);
            return fallback;
        }
    }

    function writeJSON(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch (error) {
            console.error(`[UniWear] Unable to save "${key}"`, error);
            return false;
        }
    }

    /* Skip the write when nothing changed (avoids needless storage events). */
    function writeJSONIfChanged(key, value) {
        try {
            if (localStorage.getItem(key) === JSON.stringify(value)) return;
        } catch (error) {
            /* Fall through to a normal write. */
        }
        writeJSON(key, value);
    }

    function removeKey(key) {
        try {
            localStorage.removeItem(key);
        } catch (error) {
            console.error(`[UniWear] Unable to remove "${key}"`, error);
        }
    }

    function readArray(key) {
        const value = readJSON(key, []);
        return Array.isArray(value) ? value : [];
    }

    function readFirstArray(keys) {
        for (const key of keys) {
            const value = readJSON(key, null);
            if (Array.isArray(value)) return value;
        }
        return [];
    }

    function toNumber(value) {
        if (value === null || value === undefined || value === "") return 0;

        const result = typeof value === "number"
            ? value
            : parseFloat(String(value).replace(/[₱,\s]/g, ""));

        return Number.isFinite(result) ? result : 0;
    }

    function escapeHTML(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function setText(id, value) {
        const element = document.getElementById(id);
        if (element) element.textContent = String(value);
    }

    function formatPrice(value) {
        return "₱" + toNumber(value).toLocaleString("en-PH", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function formatDate(value) {
        if (!value) return "—";

        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return String(value);

        return date.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric"
        });
    }

    function formatDateTime(value) {
        if (!value) return "Not reviewed";

        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return "Not reviewed";

        return date.toLocaleString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit"
        });
    }


    /* ---------- Pickup date helpers ---------- */

    const PICKUP_LOCATION = "STI College Dasmarinas | Annex Building";
    const DAY_MS = 86400000;

    /* A plain "YYYY-MM-DD" must be read as a LOCAL date. new Date("2026-12-10")
       is parsed as UTC and can display the previous day in some time zones. */
    function parsePickupDate(value) {
        if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
        if (!value) return null;

        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).trim());
        const date = match
            ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
            : new Date(value);

        return Number.isNaN(date.getTime()) ? null : date;
    }

    function startOfToday() {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }

    function daysUntil(date) {
        const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        return Math.round((day - startOfToday()) / DAY_MS);
    }

    function formatPickupDate(value) {
        const date = parsePickupDate(value);
        if (!date) return "";

        return date.toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
            year: "numeric"
        });
    }

    const getPickupDate = record => record?.pickupDate || "";
    const getPickupNote = record => String(record?.pickupNote || "").trim();

    /* What the student sees for a reservation's pickup date. */
    function pickupInfo(record) {
        const status = normalizeStatus(record?.status);
        const date = parsePickupDate(getPickupDate(record));

        if (status === STATUS.CANCELLED) {
            return { label: "—", hint: "", tone: "" };
        }

        if (!date) {
            return status === STATUS.COMPLETED
                ? { label: "—", hint: "", tone: "" }
                : { label: "Not scheduled yet", hint: "", tone: "unscheduled" };
        }

        const label = formatPickupDate(date);
        if (status === STATUS.COMPLETED) return { label, hint: "Picked up", tone: "" };

        const days = daysUntil(date);

        if (days < 0) return { label, hint: "Date passed – please contact us", tone: "overdue" };
        if (days === 0) return { label, hint: "Today", tone: "today" };
        if (days === 1) return { label, hint: "Tomorrow", tone: "scheduled" };

        return { label, hint: `In ${days} days`, tone: "scheduled" };
    }


    /* =====================================================
       3. STATUS HELPERS
    ===================================================== */

    function normalizeStatus(status) {
        const key = String(status || "").trim().toLowerCase();
        return STATUS_ALIASES[key] || STATUS.PENDING;
    }

    /* "Approved" is stored as "Confirmed" for older pages. */
    function storedStatus(status) {
        const normalized = normalizeStatus(status);
        return normalized === STATUS.APPROVED ? "Confirmed" : normalized;
    }

    function statusClass(status) {
        return STATUS_CLASS[normalizeStatus(status)];
    }

    function isCancelled(record) {
        return normalizeStatus(record?.status) === STATUS.CANCELLED;
    }

    /* Closed reservations (completed or cancelled) live in history. */
    function isClosed(record) {
        const status = normalizeStatus(record?.status);
        return status === STATUS.COMPLETED || status === STATUS.CANCELLED;
    }


    /* =====================================================
       4. RESERVATION RECORD ACCESSORS
    ===================================================== */

    const getProduct = record =>
        record?.product || record?.productName || record?.name || "School Uniform";

    const getCategory = record => record?.category || "Tops";
    const getGender = record => record?.gender || "";
    const getSize = record => record?.size || "—";
    /*
       Reservations made on the Uniform page do not save the product image
       (product images are large), so when a record has no image of its own
       it is looked up from the uniform itself by product id, then by name.
    */
    let productImageIndex = null;

    function buildProductImageIndex() {
        const byId = new Map();
        const byName = new Map();

        readFirstArray(PRODUCT_KEYS).forEach(product => {
            const image = product?.image || product?.imageUrl || "";
            if (!image) return;

            const id = String(product?.id ?? product?.productId ?? "").trim();
            if (id && !byId.has(id)) byId.set(id, image);

            const name = String(
                product?.name || product?.productName ||
                product?.uniformName || product?.title || ""
            ).trim().toLowerCase();

            if (!name) return;

            const gender = String(product?.gender || "").trim().toLowerCase();
            if (!byName.has(`${name}|${gender}`)) byName.set(`${name}|${gender}`, image);
            if (!byName.has(name)) byName.set(name, image);
        });

        return { byId, byName };
    }

    function getImage(record) {
        const own = record?.image || record?.imageUrl || "";
        if (own) return own;

        if (!productImageIndex) productImageIndex = buildProductImageIndex();

        const id = String(record?.productId ?? "").trim();
        if (id && productImageIndex.byId.has(id)) return productImageIndex.byId.get(id);

        const name = String(getProduct(record)).trim().toLowerCase();
        const gender = String(getGender(record)).trim().toLowerCase();

        return productImageIndex.byName.get(`${name}|${gender}`) ||
            productImageIndex.byName.get(name) || "";
    }

    const getDateValue = record =>
        record?.date || record?.reservedDate || record?.createdAt || "";

    function getQuantity(record) {
        const value = Math.floor(toNumber(record?.quantity));
        return value > 0 ? value : 1;
    }

    function getPrice(record) {
        return toNumber(record?.price ?? record?.unitPrice ?? record?.productPrice);
    }

    const getTotal = record => getPrice(record) * getQuantity(record);

    function getStudentName(record) {
        if (record?.studentName) return record.studentName;

        const student = record?.student;

        if (student && typeof student === "object") {
            return student.fullName ||
                student.name ||
                [student.firstName, student.lastName].filter(Boolean).join(" ");
        }

        return typeof student === "string" ? student : "";
    }

    function getStudentId(record) {
        if (record?.studentId) return record.studentId;

        const student = record?.student;

        return student && typeof student === "object"
            ? student.studentId || student.id || ""
            : "";
    }

    function getReservationId(record, index = 0) {
        if (record?.reservationId) return String(record.reservationId);

        if (record?.id !== undefined && record?.id !== null) {
            return "UW-" + String(record.id).slice(-5).padStart(5, "0");
        }

        return "UW-" + String(10000 + index);
    }

    function getStudentProfile() {
        const student = readJSON(KEY.student, null);
        if (!student || typeof student !== "object") return {};

        return {
            name: student.fullName ||
                student.name ||
                [student.firstName, student.lastName].filter(Boolean).join(" "),
            id: student.studentId ||
                student.studentID ||
                student.idNumber ||
                student.id ||
                ""
        };
    }

    /* Estimated totals only count reservations still in progress. */
    function getEstimatedTotal(records) {
        return records
            .filter(record => !isClosed(record))
            .reduce((sum, record) => sum + getTotal(record), 0);
    }


    /* =====================================================
       5. STORAGE & HISTORY
    ===================================================== */

    const getHistory = () => readArray(KEY.history);
    const getReservations = () => readArray(KEY.reservations);

    function saveReservations(records) {
        const safeRecords = Array.isArray(records) ? records : [];

        writeJSON(KEY.reservations, safeRecords);

        if (safeRecords.length) {
            writeJSON(KEY.latest, safeRecords[safeRecords.length - 1]);
        } else {
            removeKey(KEY.latest);
        }

        syncHistory(safeRecords);
    }

    /* Mirror closed reservations into history; drop reopened ones. */
    function syncHistory(records) {
        const historyById = new Map();

        getHistory().forEach((item, index) => {
            historyById.set(String(item?.reservationId || getReservationId(item, index)), item);
        });

        records.forEach((record, index) => {
            const id = getReservationId(record, index);

            if (!isClosed(record)) {
                historyById.delete(id);
                return;
            }

            const previous = historyById.get(id) || {};

            historyById.set(id, {
                ...previous,
                ...record,
                reservationId: id,
                status: normalizeStatus(record.status),
                closedAt: record.closedAt ||
                    previous.closedAt ||
                    record.updatedAt ||
                    new Date().toISOString()
            });
        });

        writeJSONIfChanged(KEY.history, Array.from(historyById.values()));
    }

    function generateId(used, seed) {
        let id = seed;

        while (!id || used.has(id)) {
            id = "UW-" + String(Date.now() + Math.floor(Math.random() * 100000)).slice(-5);
        }

        return id;
    }

    /* Make sure every reservation has a unique ID, a status and a date. */
    function ensureIds() {
        const records = getReservations();
        const used = new Set();
        let changed = false;

        getHistory().forEach((record, index) => used.add(getReservationId(record, index)));

        records.forEach((record, index) => {
            if (!record || typeof record !== "object") return;

            if (!record.reservationId) {
                const seed = getReservationId(record, index);
                record.reservationId = generateId(used, used.has(seed) ? "" : seed);
                changed = true;
            }

            used.add(record.reservationId);

            if (!record.status) {
                record.status = STATUS.PENDING;
                changed = true;
            }

            if (!getDateValue(record)) {
                record.createdAt = new Date().toISOString();
                changed = true;
            }
        });

        if (changed) writeJSON(KEY.reservations, records);

        syncHistory(records);
    }

    /* Attach the logged-in student to reservations missing that info. */
    function stampStudent() {
        const profile = getStudentProfile();
        const records = getReservations();
        let changed = false;

        records.forEach(record => {
            if (!record) return;

            if (!record.studentName && profile.name) {
                record.studentName = profile.name;
                changed = true;
            }

            if (!record.studentId && profile.id) {
                record.studentId = profile.id;
                changed = true;
            }
        });

        if (changed) saveReservations(records);
    }

    function prepareData() {
        ensureIds();
        if (page.student) stampStudent();
    }

    function findIndexById(records, id) {
        return records.findIndex((record, index) => getReservationId(record, index) === id);
    }

    /* Apply a change to one stored reservation. Returns true on success. */
    function updateReservation(id, mutate) {
        const records = getReservations();
        const index = findIndexById(records, id);

        if (index === -1) return false;

        const record = records[index];
        record.updatedAt = new Date().toISOString();
        mutate(record);

        saveReservations(records);
        return true;
    }

    function setStatus(id, status) {
        return updateReservation(id, record => {
            record.status = storedStatus(status);

            if (isClosed(record)) {
                record.closedAt = record.closedAt || record.updatedAt;
            } else {
                delete record.closedAt;
            }
        });
    }

    function removeReservation(id) {
        /* Keep a copy in the admin's "Recently Deleted" list (30-day retention). */
        const removed = findRecord(id);

        if (removed) {
            const deleted = readArray(KEY.deleted).filter(
                item => String(item?.reservationId) !== id
            );

            deleted.push({ ...removed, deletedAt: new Date().toISOString() });
            writeJSON(KEY.deleted, deleted);
        }

        const reservations = getReservations().filter(
            (item, index) => getReservationId(item, index) !== id
        );

        const history = getHistory().filter(
            (item, index) => getReservationId(item, index) !== id
        );

        writeJSON(KEY.reservations, reservations);
        writeJSON(KEY.history, history);

        if (reservations.length) {
            writeJSON(KEY.latest, reservations[reservations.length - 1]);
        } else {
            removeKey(KEY.latest);
        }
    }


    /* =====================================================
       6. QUERIES (MERGE, SORT, STATS)
    ===================================================== */

    /* All reservations plus history-only records, sorted for display. */
    function getAllRecords() {
        const byId = new Map();

        getReservations().forEach((record, index) => {
            const id = getReservationId(record, index);
            byId.set(id, { ...record, reservationId: id });
        });

        getHistory().forEach((record, index) => {
            const id = getReservationId(record, index);
            if (!byId.has(id)) byId.set(id, { ...record, reservationId: id });
        });

        return Array.from(byId.values()).sort((a, b) => {
            const orderA = STATUS_ORDER[normalizeStatus(a.status)] ?? 99;
            const orderB = STATUS_ORDER[normalizeStatus(b.status)] ?? 99;

            if (orderA !== orderB) return orderA - orderB;

            const dateA = new Date(getDateValue(a)).getTime() || 0;
            const dateB = new Date(getDateValue(b)).getTime() || 0;

            return dateB - dateA;
        });
    }

    function findRecord(id) {
        return getAllRecords().find(record => record.reservationId === id) || null;
    }

    function countByStatus(records) {
        const count = status =>
            records.filter(record => normalizeStatus(record.status) === status).length;

        return {
            total: records.length,
            pending: count(STATUS.PENDING),
            approved: count(STATUS.APPROVED),
            ready: count(STATUS.READY),
            completed: count(STATUS.COMPLETED),
            cancelled: count(STATUS.CANCELLED)
        };
    }

    const getStats = () => countByStatus(getAllRecords());


    /* =====================================================
       7. THEME (DARK MODE)
    ===================================================== */

    function readSavedTheme() {
        try {
            const saved = localStorage.getItem(KEY.theme) ??
                localStorage.getItem(KEY.legacyTheme);
            return saved === "true";
        } catch (error) {
            console.warn("[UniWear] Unable to restore theme preference", error);
            return false;
        }
    }

    function applyTheme(enabled, persist = true) {
        document.documentElement.classList.toggle("dark-mode", enabled);
        document.body.classList.toggle("dark-mode", enabled);

        if (darkModeToggle) {
            darkModeToggle.checked = enabled;
        }

        if (!persist) return;

        try {
            localStorage.setItem(KEY.theme, String(enabled));
            localStorage.setItem(KEY.legacyTheme, String(enabled)); // older pages
        } catch (error) {
            console.warn("[UniWear] Unable to save theme preference", error);
        }
    }

    function initTheme() {
        darkModeToggle = $("#darkModeToggle") || $(".switch input");

        applyTheme(readSavedTheme(), false);

        darkModeToggle?.addEventListener("change", () => {
            applyTheme(darkModeToggle.checked, true);
        });

        /* Re-enable transitions once the saved theme is in place. */
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                document.documentElement.classList.remove("theme-loading");
            });
        });
    }


    /* =====================================================
       8. PROFILE DROPDOWN
    ===================================================== */

    function initProfileDropdown() {
        const button = $("#headerProfileButton") || $(".profile-button");
        const dropdown = $("#profileDropdown");

        if (!button || !dropdown) return;

        const wrapper = button.closest(".header-profile") || button.parentElement;
        const nameElement = $("#headerStudentName");
        const emailElement = $("#headerStudentEmail");
        const logoutButton = $("#logoutButton");

        function loadStudent() {
            const student = readJSON(KEY.student, null);
            const valid = student && typeof student === "object";

            const name = valid
                ? student.fullName || student.name || student.studentName || student.username || "Student"
                : "Student";

            const email = valid ? student.email || student.studentEmail || "" : "";

            if (nameElement) nameElement.textContent = name;
            if (emailElement) emailElement.textContent = email;
        }

        const isOpen = () => dropdown.classList.contains("show");

        function setOpen(open) {
            dropdown.classList.toggle("show", open);
            dropdown.setAttribute("aria-hidden", String(!open));
            button.setAttribute("aria-expanded", String(open));
        }

        button.addEventListener("click", event => {
            event.preventDefault();
            event.stopPropagation();
            setOpen(!isOpen());
        });

        document.addEventListener("click", event => {
            if (isOpen() && !wrapper.contains(event.target)) setOpen(false);
        });

        document.addEventListener("keydown", event => {
            if (event.key === "Escape" && isOpen()) {
                setOpen(false);
                button.focus();
            }
        });

        logoutButton?.addEventListener("click", () => {
            if (!window.confirm("Are you sure you want to log out?")) return;

            try {
                localStorage.removeItem(KEY.student);
            } catch (error) {
                console.error("[UniWear] Could not clear student session", error);
                window.alert("Unable to log out. Please try again.");
                return;
            }

            window.location.href = "login.html";
        });

        loadStudent();
    }


    /* =====================================================
       9. MODAL (STUDENT PAGE)
       Same markup and class names as the original script,
       plus Escape-to-close and focus return.
    ===================================================== */

    let modalConfirmHandler = null;
    let modalReturnFocus = null;

    function getModal() {
        let modal = $("#uniwearModal");
        if (modal) return modal;

        modal = document.createElement("div");
        modal.id = "uniwearModal";
        modal.className = "uniwear-modal";

        modal.innerHTML = `
            <div class="uniwear-modal-overlay" data-modal-close></div>
            <div class="uniwear-modal-box" role="dialog" aria-modal="true"
                aria-labelledby="uniwearModalTitle">
                <button type="button" class="uniwear-modal-close"
                    data-modal-close aria-label="Close">×</button>
                <h2 id="uniwearModalTitle">Reservation Details</h2>
                <div id="uniwearModalContent" class="uniwear-modal-content"></div>
                <div id="uniwearModalActions" class="uniwear-modal-actions"></div>
            </div>
        `;

        modal.addEventListener("click", event => {
            if (event.target.closest("[data-modal-confirm]")) {
                const handler = modalConfirmHandler;
                closeModal();
                handler?.();
                return;
            }

            if (event.target.closest("[data-modal-close]")) closeModal();
        });

        document.body.appendChild(modal);
        return modal;
    }

    const isModalOpen = () => !!$("#uniwearModal.show");

    function openModal({ title, content, actions, wide = false, onConfirm = null }) {
        const modal = getModal();

        modalReturnFocus = document.activeElement;
        modalConfirmHandler = onConfirm;

        $("#uniwearModalTitle", modal).textContent = title;
        $("#uniwearModalContent", modal).innerHTML = content;
        $("#uniwearModalActions", modal).innerHTML = actions;

        modal.classList.toggle("is-wide", wide);
        modal.classList.add("show");
        document.body.classList.add("modal-open");

        $(".uniwear-modal-close", modal)?.focus();
    }

    function closeModal() {
        $("#uniwearModal")?.classList.remove("show");
        document.body.classList.remove("modal-open");

        modalConfirmHandler = null;
        modalReturnFocus?.focus?.();
        modalReturnFocus = null;
    }

    const closeButton = (label = "Close") =>
        `<button type="button" class="modal-secondary-btn" data-modal-close>${label}</button>`;

    const confirmButton = label =>
        `<button type="button" class="modal-danger-btn" data-modal-confirm>${label}</button>`;


    /* =====================================================
       10. STUDENT PAGE
       Works with the original markup (.reservation-list,
       .status-filter, .primary-full-btn, positional stats)
       and with the data-attribute hooks in the new HTML.
    ===================================================== */

    function categoryLabel(record) {
        return [getCategory(record), getGender(record)]
            .filter(Boolean)
            .map(escapeHTML)
            .join(" · ");
    }

    /* ---------- Card template (original class names) ---------- */

    function cardTemplate(record) {
        const id = escapeHTML(record.reservationId);
        const product = escapeHTML(getProduct(record));
        const image = getImage(record);
        const quantity = getQuantity(record);
        const closed = isClosed(record);
        const status = normalizeStatus(record.status);

        let secondaryAction = "";

        if (closed) {
            secondaryAction = `
                <button type="button" class="minimal-remove-btn"
                    data-action="remove"
                    aria-label="Delete reservation">Delete</button>`;
        } else if (!closed) {
            secondaryAction = `
                <button type="button" class="minimal-cancel-btn"
                    data-action="cancel">Cancel</button>`;
        }

        const imageMarkup = image
            ? `<img src="${escapeHTML(image)}" alt="${product}">`
            : `<div class="minimal-image-placeholder"><i class="fa-solid fa-shirt"></i></div>`;

        return `
            <article class="reservation-card dynamic-reservation-card minimal-reservation-card"
                data-id="${id}">
                <div class="minimal-card-image">${imageMarkup}</div>

                <div class="minimal-card-content">
                    <div class="minimal-card-heading">
                        <div>
                            <span class="minimal-category">${categoryLabel(record)}</span>
                            <h3>${product}</h3>
                            <span class="minimal-reservation-id">#${id}</span>
                            ${closed ? '<span class="history-label">History</span>' : ""}
                        </div>

                        <span class="minimal-status ${statusClass(status)}">${escapeHTML(status)}</span>
                    </div>

                    <div class="minimal-card-info">
                        <div class="minimal-info-item">
                            <span>Size</span>
                            <strong>${escapeHTML(getSize(record))}</strong>
                        </div>

                        <div class="minimal-info-item quantity-item">
                            <span>Quantity</span>
                            <div class="quantity-control">
                                <button type="button" class="quantity-btn quantity-minus"
                                    data-action="decrease"
                                    ${closed || quantity <= 1 ? "disabled" : ""}
                                    aria-label="Decrease quantity">−</button>
                                <strong class="quantity-value">${quantity}</strong>
                                <button type="button" class="quantity-btn quantity-plus"
                                    data-action="increase"
                                    ${closed ? "disabled" : ""}
                                    aria-label="Increase quantity">+</button>
                            </div>
                        </div>

                        <div class="minimal-info-item">
                            <span>Reserved</span>
                            <strong>${escapeHTML(formatDate(getDateValue(record)))}</strong>
                        </div>

                        <div class="minimal-info-item pickup-item is-${pickupInfo(record).tone || "none"}">
                            <span>Pickup</span>
                            <strong>${escapeHTML(pickupInfo(record).label)}</strong>
                            ${pickupInfo(record).hint
                                ? `<small>${escapeHTML(pickupInfo(record).hint)}</small>`
                                : ""}
                        </div>
                    </div>

                    <div class="minimal-card-footer">
                        <div>
                            <span>Total</span>
                            <strong class="reservation-total">${formatPrice(getTotal(record))}</strong>
                        </div>

                        <div class="minimal-card-actions">
                            <button type="button" class="minimal-view-btn" data-action="view">View details</button>
                            ${secondaryAction}
                        </div>
                    </div>
                </div>
            </article>
        `;
    }

    /* ---------- Filtering ---------- */

    function matchesFilter(record, filter) {
        if (!filter || /^all/i.test(filter)) return true;
        if (filter.toLowerCase() === "history") return isClosed(record);
        return normalizeStatus(record.status) === normalizeStatus(filter);
    }

    function matchesSearch(record, search) {
        if (!search) return true;

        return [
            getProduct(record),
            getCategory(record),
            getGender(record),
            getSize(record),
            normalizeStatus(record.status),
            record.reservationId,
            getStudentName(record),
            getStudentId(record)
        ].join(" ").toLowerCase().includes(search);
    }

    /* ---------- Stats & summary ---------- */

    /* Use [data-*] hooks when present, otherwise fall back to the
       original positional markup. */
    function fillValues(hookSelector, fallbackSelector, byKey, byIndex) {
        const hooks = $$(hookSelector);

        if (hooks.length) {
            hooks.forEach(element => {
                const key = element.dataset.stat ?? element.dataset.summary;
                if (byKey[key] !== undefined) element.textContent = String(byKey[key]);
            });
            return;
        }

        $$(fallbackSelector).forEach((element, index) => {
            if (byIndex[index] !== undefined) element.textContent = String(byIndex[index]);
        });
    }

    function renderStats(records) {
        const counts = countByStatus(records);

        fillValues(
            "[data-stat]",
            ".reservation-stats .stat-card strong",
            counts,
            [counts.pending, counts.approved, counts.ready, counts.total]
        );
    }

    /* Shows the soonest scheduled pickup in the summary's pickup box. */
    function renderNextPickup(records) {
        const element = document.getElementById("nextPickupDate");
        if (!element) return;

        const scheduled = records
            .filter(record => !isClosed(record))
            .map(record => parsePickupDate(getPickupDate(record)))
            .filter(Boolean)
            .sort((a, b) => a - b);

        const upcoming = scheduled.find(date => daysUntil(date) >= 0);

        if (upcoming) {
            element.textContent = "Next pickup: " + formatPickupDate(upcoming);
        } else if (scheduled.length) {
            element.textContent = "Pickup date has passed. Please contact us to reschedule.";
        } else {
            element.textContent = "No pickup date scheduled yet";
        }

        element.classList.toggle("is-set", !!upcoming);
    }

    function renderSummary(records) {
        const counts = countByStatus(records);
        const items = records.reduce((sum, record) => sum + getQuantity(record), 0);
        const total = formatPrice(getEstimatedTotal(records));

        fillValues(
            "[data-summary]",
            ".summary-card .summary-row strong",
            { items, pending: counts.pending, approved: counts.approved, total },
            [items, counts.pending, counts.approved]
        );

        /* Original markup has no data hook on the estimated total. */
        if (!$("[data-summary]")) {
            const totalElement = $(".summary-total strong");
            if (totalElement) totalElement.textContent = total;
        }
    }

    /* ---------- List ---------- */

    function insertCards(html) {
        const container = dom.cards || dom.list;

        if (dom.emptyState && container.contains(dom.emptyState)) {
            dom.emptyState.insertAdjacentHTML("beforebegin", html);
        } else {
            container.insertAdjacentHTML("beforeend", html);
        }
    }

    function renderReservations() {
        if (!dom.list) return;

        /* Re-read the uniforms so new or changed images show up. */
        productImageIndex = null;

        const records = getAllRecords();

        renderStats(records);
        renderSummary(records);
        renderNextPickup(records);

        const container = dom.cards || dom.list;
        const scrollTop = dom.list.scrollTop;

        $$(".dynamic-reservation-card", container).forEach(card => card.remove());

        const filter = dom.statusFilter?.value || "all";
        const search = (dom.searchInput?.value || "").trim().toLowerCase();

        const visible = records.filter(
            record => matchesFilter(record, filter) && matchesSearch(record, search)
        );

        /* display (not [hidden]) so the original .empty-reservation CSS still works. */
        if (dom.emptyState) {
            dom.emptyState.style.display = records.length === 0 ? "" : "none";
        }

        if (records.length > 0 && visible.length === 0) {
            insertCards(`
                <div class="reservation-no-results dynamic-reservation-card">
                    <strong>No reservations found</strong>
                    <span>Try changing your search or status filter.</span>
                </div>
            `);
        } else {
            insertCards(visible.map(cardTemplate).join(""));
        }

        dom.list.scrollTop = scrollTop;
    }

    /* ---------- Actions ---------- */

    function changeQuantity(id, delta) {
        const changed = updateReservation(id, record => {
            if (isClosed(record)) return;
            record.quantity = Math.max(1, getQuantity(record) + delta);
        });

        if (changed) renderReservations();
    }

    function cancelReservation(id) {
        const changed = updateReservation(id, record => {
            if (isClosed(record)) return;

            record.status = STATUS.CANCELLED;
            record.closedAt = record.updatedAt;
        });

        if (changed) renderReservations();
    }

    function confirmCancel(record) {
        if (isClosed(record)) return;

        openModal({
            title: "Cancel Reservation?",
            content: `
                <div class="cancel-confirmation">
                    <p>Are you sure you want to cancel this reservation?</p>

                    <div class="cancel-product">
                        <strong>${escapeHTML(getProduct(record))}</strong>
                        <span>Size ${escapeHTML(getSize(record))} · ${getQuantity(record)} item(s)</span>
                    </div>

                    <p>Your cancelled reservation will remain visible in your reservation history.</p>
                </div>
            `,
            actions: closeButton("Keep Reservation") + confirmButton("Cancel Reservation"),
            onConfirm: () => cancelReservation(record.reservationId)
        });
    }

    function confirmRemove(record) {
        if (!isClosed(record)) return;

        openModal({
            title: "Delete Reservation?",
            content: `
                <div class="cancel-confirmation">
                    <p>Are you sure you want to delete this reservation from your list?</p>

                    <div class="cancel-product">
                        <strong>${escapeHTML(getProduct(record))}</strong>
                        <span>Reservation ID: ${escapeHTML(record.reservationId)}</span>
                        <span>Size ${escapeHTML(getSize(record))} · ${getQuantity(record)} item(s)</span>
                    </div>

                    <p class="remove-warning">This action cannot be undone.</p>
                </div>
            `,
            actions: closeButton("Keep Reservation") + confirmButton("Delete Reservation"),
            onConfirm: () => {
                removeReservation(record.reservationId);
                refreshCurrentPage();
            }
        });
    }

    /* ---------- Details modals ---------- */

    function showDetails(record) {
        openModal({
            title: "Reservation Details",
            content: `
                <div class="minimal-details">
                    <div class="modal-product-heading">
                        <span>${categoryLabel(record)}</span>
                        <strong>${escapeHTML(getProduct(record))}</strong>
                        <small>#${escapeHTML(record.reservationId)}</small>
                        ${isClosed(record) ? '<span class="history-label">Reservation history</span>' : ""}
                    </div>

                    <div class="modal-detail-grid">
                        <div><span>Size</span><strong>${escapeHTML(getSize(record))}</strong></div>
                        <div><span>Quantity</span><strong>${getQuantity(record)}</strong></div>
                        <div><span>Unit Price</span><strong>${formatPrice(getPrice(record))}</strong></div>
                        <div><span>Reserved</span><strong>${escapeHTML(formatDate(getDateValue(record)))}</strong></div>
                        <div><span>Status</span><strong>${escapeHTML(normalizeStatus(record.status))}</strong></div>
                        <div><span>Total</span><strong>${formatPrice(getTotal(record))}</strong></div>
                        <div class="pickup-detail is-${pickupInfo(record).tone || "none"}">
                            <span>Pickup Date</span>
                            <strong>${escapeHTML(pickupInfo(record).label)}</strong>
                            ${pickupInfo(record).hint
                                ? `<small>${escapeHTML(pickupInfo(record).hint)}</small>`
                                : ""}
                        </div>
                        <div><span>Pickup Location</span><strong>${escapeHTML(PICKUP_LOCATION)}</strong></div>
                        ${getPickupNote(record)
                            ? `<div class="modal-detail-wide"><span>Pickup Note</span><strong>${escapeHTML(getPickupNote(record))}</strong></div>`
                            : ""}
                    </div>
                </div>
            `,
            actions: closeButton()
        });
    }

    function historyItemTemplate(record) {
        const status = normalizeStatus(record.status);

        return `
            <div class="summary-reservation-item">
                <div class="summary-reservation-top">
                    <div>
                        <strong>${escapeHTML(getProduct(record))}</strong>
                        <span>${categoryLabel(record)}</span>
                        <small>#${escapeHTML(record.reservationId)}</small>
                    </div>
                    <span class="summary-status ${statusClass(status)}">${escapeHTML(status)}</span>
                </div>

                <div class="summary-reservation-info">
                    <span>Size <strong>${escapeHTML(getSize(record))}</strong></span>
                    <span>Qty <strong>${getQuantity(record)}</strong></span>
                    <span>Price <strong>${formatPrice(getPrice(record))}</strong></span>
                    <span>Date <strong>${escapeHTML(formatDate(getDateValue(record)))}</strong></span>
                    <span>Pickup <strong>${escapeHTML(pickupInfo(record).label)}</strong></span>
                    <span>Total <strong>${formatPrice(getTotal(record))}</strong></span>
                </div>
            </div>
        `;
    }

    function historySectionTemplate(title, records, className, emptyMessage) {
        return `
            <section class="summary-history-section ${className}">
                <div class="summary-history-heading">
                    <h3>${title}</h3>
                    <span>${records.length}</span>
                </div>
                ${records.length
                    ? records.map(historyItemTemplate).join("")
                    : `<p class="summary-history-empty">${emptyMessage}</p>`}
            </section>
        `;
    }

    function showAllDetails() {
        const records = getAllRecords();
        const title = "All Reservation Details History";

        if (!records.length) {
            openModal({
                title,
                content: `
                    <div class="summary-empty-message">
                        <strong>No reservations yet</strong>
                        <span>Your reservations will appear here after you reserve a uniform.</span>
                    </div>
                `,
                actions: closeButton()
            });
            return;
        }

        const active = records.filter(record => !isClosed(record));
        const completed = records.filter(record => normalizeStatus(record.status) === STATUS.COMPLETED);
        const cancelled = records.filter(isCancelled);
        const totalItems = records.reduce((sum, record) => sum + getQuantity(record), 0);

        openModal({
            title,
            wide: true,
            content: `
                <div class="all-reservation-details">
                    <div class="summary-overview">
                        <div><span>Total Items</span><strong>${totalItems}</strong></div>
                        <div><span>Total Records</span><strong>${records.length}</strong></div>
                        <div><span>Current Estimated Total</span><strong>${formatPrice(getEstimatedTotal(records))}</strong></div>
                    </div>

                    <div class="summary-reservation-list">
                        ${historySectionTemplate("Current Reservations", active, "active", "You have no current reservations.")}
                        ${historySectionTemplate("Completed Reservations", completed, "completed", "No completed reservations yet.")}
                        ${historySectionTemplate("Cancelled Reservations", cancelled, "cancelled", "No cancelled reservations.")}
                    </div>
                </div>
            `,
            actions: closeButton()
        });
    }

    /* ---------- Wiring ---------- */

    function handleListClick(event) {
        const button = event.target.closest("[data-action]");
        const card = button?.closest("[data-id]");
        if (!button || !card || button.disabled) return;

        const id = card.dataset.id;
        const record = findRecord(id);
        if (!record) return;

        switch (button.dataset.action) {
            case "view":     showDetails(record); break;
            case "cancel":   confirmCancel(record); break;
            case "remove":   confirmRemove(record); break;
            case "increase": changeQuantity(id, 1); break;
            case "decrease": changeQuantity(id, -1); break;
        }
    }

    function initStudentPage() {
        dom.list.addEventListener("click", handleListClick);

        /* Image errors don't bubble, so listen in the capture phase. */
        dom.list.addEventListener("error", event => {
            const image = event.target;
            if (image.tagName !== "IMG") return;

            const placeholder = document.createElement("div");
            placeholder.className = "minimal-image-placeholder";
            placeholder.innerHTML = '<i class="fa-solid fa-shirt"></i>';
            image.replaceWith(placeholder);
        }, true);

        dom.searchInput?.addEventListener("input", renderReservations);
        dom.statusFilter?.addEventListener("change", renderReservations);
        dom.historyButton?.addEventListener("click", showAllDetails);

        document.addEventListener("keydown", event => {
            if (event.key === "Escape" && isModalOpen()) closeModal();
        });

        renderReservations();
    }


    /* =====================================================
       11. REPORT REVIEW STATE
    ===================================================== */

    function applyReviews() {
        const reviews = readJSON(KEY.reviews, {});

        REPORT_TYPES.forEach(type => {
            const reviewedAt = reviews[type];

            [
                $(`[data-report-status="${type}"]`),
                document.getElementById(type + "Status")
            ].forEach(badge => {
                if (!badge) return;

                badge.textContent = reviewedAt ? "Reviewed" : "Needs Review";
                badge.classList.toggle("pending", !reviewedAt);
                badge.classList.toggle("available", !!reviewedAt);
                badge.classList.toggle("status-pending", !reviewedAt);
                badge.classList.toggle("status-reviewed", !!reviewedAt);
            });

            [
                $(`[data-report-updated="${type}"]`),
                document.getElementById(type + "Updated")
            ].forEach(cell => {
                if (cell) {
                    cell.textContent = reviewedAt ? formatDateTime(reviewedAt) : "Not reviewed";
                }
            });
        });
    }

    function markReviewed(type) {
        if (!REPORT_TYPES.includes(type)) return;

        const reviews = readJSON(KEY.reviews, {});
        reviews[type] = new Date().toISOString();

        writeJSON(KEY.reviews, reviews);
        applyReviews();
    }

    function initReviewButtons() {
        document.addEventListener("click", event => {
            const button = event.target.closest('[data-action="review-report"], .review-button');
            if (button) markReviewed(button.dataset.report);
        });
    }


    /* =====================================================
       12. ADMIN DASHBOARD
    ===================================================== */

    let adminConfirmId = null;

    function ensureAdminDialogs() {
        if (document.getElementById("rbViewDialog")) return;

        const view = document.createElement("dialog");
        view.id = "rbViewDialog";
        view.className = "record-dialog rb-dialog";
        view.innerHTML = `
            <div class="dialog-header">
                <div>
                    <span class="eyebrow">RESERVATION</span>
                    <h2>Reservation Details</h2>
                </div>
                <button type="button" class="icon-button" data-rb-close aria-label="Close">×</button>
            </div>
            <div class="dialog-content" id="rbViewContent"></div>
            <div class="dialog-actions">
                <button type="button" class="secondary-button" data-rb-close>Close</button>
            </div>
        `;

        const confirm = document.createElement("dialog");
        confirm.id = "rbConfirmDialog";
        confirm.className = "record-dialog confirm-dialog rb-dialog";
        confirm.innerHTML = `
            <div class="dialog-header">
                <div>
                    <span class="eyebrow">CONFIRM ACTION</span>
                    <h2>Cancel Reservation?</h2>
                </div>
                <button type="button" class="icon-button" data-rb-close aria-label="Close">×</button>
            </div>
            <p id="rbConfirmMessage"></p>
            <div class="dialog-actions">
                <button type="button" class="secondary-button" data-rb-close>Keep</button>
                <button type="button" class="danger-button" id="rbConfirmCancel">Cancel Reservation</button>
            </div>
        `;

        document.body.append(view, confirm);

        [view, confirm].forEach(dialog => {
            dialog.addEventListener("click", event => {
                if (event.target.closest("[data-rb-close]")) dialog.close();
            });
        });

        document.getElementById("rbConfirmCancel").addEventListener("click", () => {
            if (adminConfirmId) setStatus(adminConfirmId, STATUS.CANCELLED);

            adminConfirmId = null;
            confirm.close();
            renderAdmin();
        });
    }

    function renderAdminStats() {
        const stats = getStats();

        setText("totalReservations", stats.total);
        setText("pendingReservations", stats.pending);
        setText("reportTotalReservations", stats.total);
    }

    function adminRowTemplate(record) {
        const id = escapeHTML(record.reservationId);
        const status = normalizeStatus(record.status);
        const studentId = getStudentId(record);

        const options = ADMIN_STATUS_OPTIONS.map(option => `
            <option value="${escapeHTML(option)}" ${option === status ? "selected" : ""}>
                ${escapeHTML(option)}
            </option>
        `).join("");

        return `
            <tr data-reservation-id="${id}">
                <td>
                    <strong>${id}</strong>
                    ${isClosed(record) ? "<br><small>History</small>" : ""}
                </td>
                <td>
                    ${escapeHTML(getStudentName(record) || "Student")}
                    ${studentId ? `<br><small>${escapeHTML(studentId)}</small>` : ""}
                </td>
                <td>${escapeHTML(getProduct(record))}</td>
                <td>${escapeHTML(getSize(record))}</td>
                <td>${getQuantity(record)}</td>
                <td>${escapeHTML(formatDate(getDateValue(record)))}</td>
                <td><span class="badge ${statusClass(status)}">${escapeHTML(status)}</span></td>
                <td>
                    <div class="rb-row-actions">
                        <button type="button" class="action-btn view" data-rb-view="${id}">View</button>
                        <select class="rb-status-select" data-rb-status="${id}"
                            aria-label="Change reservation status">${options}</select>
                    </div>
                </td>
            </tr>
        `;
    }

    function renderAdminTable() {
        const body = document.getElementById("reservationTableBody");
        if (!body) return;

        const search = (document.getElementById("reservationSearch")?.value || "")
            .trim()
            .toLowerCase();

        const filter = document.getElementById("reservationStatusFilter")?.value || "";

        let records = getAllRecords();

        if (filter) {
            records = records.filter(
                record => normalizeStatus(record.status) === normalizeStatus(filter)
            );
        }

        if (search) {
            records = records.filter(record => [
                record.reservationId,
                getStudentName(record),
                getStudentId(record),
                getProduct(record),
                getSize(record),
                normalizeStatus(record.status)
            ].join(" ").toLowerCase().includes(search));
        }

        if (!records.length) {
            body.innerHTML = `
                <tr class="empty-state-row">
                    <td colspan="8">
                        <div class="empty-state">
                            <strong>No reservations available</strong>
                            <p>New reservation requests will appear here.</p>
                        </div>
                    </td>
                </tr>
            `;
            setText("reservationCount", "Showing 0 reservations");
            return;
        }

        body.innerHTML = records.map(adminRowTemplate).join("");

        setText(
            "reservationCount",
            `Showing ${records.length} reservation${records.length === 1 ? "" : "s"}`
        );
    }

    function renderAdmin() {
        renderAdminStats();
        renderAdminTable();
        applyReviews();
    }

    function openAdminViewDialog(id) {
        const record = findRecord(id);
        if (!record) return;

        ensureAdminDialogs();

        const field = (label, value) =>
            `<div><span>${label}</span><strong>${escapeHTML(value)}</strong></div>`;

        document.getElementById("rbViewContent").innerHTML = `
            <div class="rb-detail-grid">
                ${field("Reservation ID", id)}
                ${field("Status", normalizeStatus(record.status))}
                ${field("Student", getStudentName(record) || "—")}
                ${field("Student ID", getStudentId(record) || "—")}
                ${field("Product", getProduct(record))}
                ${field("Category", [getCategory(record), getGender(record)].filter(Boolean).join(" · "))}
                ${field("Size", getSize(record))}
                ${field("Quantity", getQuantity(record))}
                ${field("Unit Price", formatPrice(getPrice(record)))}
                ${field("Total", formatPrice(getTotal(record)))}
                ${field("Reserved", formatDate(getDateValue(record)))}
                ${field("Last Updated", formatDateTime(record.updatedAt))}
            </div>
        `;

        document.getElementById("rbViewDialog").showModal();
    }

    function openAdminCancelDialog(id) {
        const record = findRecord(id);
        if (!record || isClosed(record)) return;

        ensureAdminDialogs();
        adminConfirmId = id;

        document.getElementById("rbConfirmMessage").textContent =
            `Cancel reservation ${id} for ${getProduct(record)} ` +
            `(size ${getSize(record)}, quantity ${getQuantity(record)})?`;

        document.getElementById("rbConfirmDialog").showModal();
    }

    function initAdmin() {
        ensureAdminDialogs();
        renderAdmin();

        document.getElementById("reservationSearch")
            ?.addEventListener("input", renderAdminTable);

        document.getElementById("reservationStatusFilter")
            ?.addEventListener("change", renderAdminTable);

        document.getElementById("refreshReports")
            ?.addEventListener("click", renderAdmin);

        const body = document.getElementById("reservationTableBody");

        body.addEventListener("click", event => {
            const view = event.target.closest("[data-rb-view]");
            if (view) openAdminViewDialog(view.dataset.rbView);
        });

        body.addEventListener("change", event => {
            const select = event.target.closest("[data-rb-status]");
            if (!select) return;

            const id = select.dataset.rbStatus;
            const next = select.value;

            if (next === STATUS.CANCELLED) {
                /* Revert the select and ask for confirmation first. */
                const current = findRecord(id);
                select.value = current ? normalizeStatus(current.status) : STATUS.PENDING;
                openAdminCancelDialog(id);
                return;
            }

            if (setStatus(id, next)) renderAdmin();
        });
    }


    /* =====================================================
       13. ANALYSIS REPORT
    ===================================================== */

    function getSizeQty(product, size) {
        const groups = [product.sizeStock, product.sizes, product.stock, product.stocks];

        for (const group of groups) {
            if (group && typeof group === "object" && !Array.isArray(group)) {
                const value = group[size] ?? group[size.toLowerCase()];
                if (value !== undefined) return toNumber(value);
            }
        }

        const flat = product["stock" + size] ?? product["stock" + size.toUpperCase()];
        return flat !== undefined ? toNumber(flat) : null;
    }

    function getInventoryStats() {
        const products = readFirstArray(PRODUCT_KEYS);

        let units = 0;
        let low = 0;
        let out = 0;

        products.forEach(product => {
            let hasSizes = false;

            SIZES.forEach(size => {
                const quantity = getSizeQty(product, size);
                if (quantity === null) return;

                hasSizes = true;
                units += quantity;

                if (quantity <= 0) out++;
                else if (quantity <= LOW_STOCK_LIMIT) low++;
            });

            if (!hasSizes) {
                units += toNumber(product.totalStock ?? product.stock ?? product.quantity);
            }
        });

        return { products: products.length, units, low, out };
    }

    function getStudentStats() {
        const students = readFirstArray(STUDENT_KEYS);

        const inactive = students.filter(
            student => String(student?.status || "").toLowerCase() === "inactive"
        ).length;

        return {
            total: students.length,
            active: students.length - inactive,
            inactive
        };
    }

    function renderReport() {
        const reservations = getStats();
        const inventory = getInventoryStats();
        const students = getStudentStats();

        const values = {
            totalProducts: inventory.products,
            totalStudents: students.total,
            totalReservations: reservations.total,
            pendingReservations: reservations.pending,

            inventoryProducts: inventory.products,
            inventoryUnits: inventory.units,
            lowStockSizes: inventory.low,
            outOfStockSizes: inventory.out,

            reservationTotal: reservations.total,
            reservationPending: reservations.pending,
            reservationApproved: reservations.approved + reservations.ready,
            reservationCompleted: reservations.completed,

            studentTotal: students.total,
            studentActive: students.active,
            studentInactive: students.inactive
        };

        Object.entries(values).forEach(([id, value]) => setText(id, value));

        applyReviews();
    }

    function initReport() {
        renderReport();

        document.getElementById("refreshReports")
            ?.addEventListener("click", renderReport);
    }


    /* =====================================================
       14. LIVE SYNC, INIT & PUBLIC API
    ===================================================== */

    function refreshCurrentPage() {
        prepareData();

        if (page.student) renderReservations();
        if (page.admin) renderAdmin();
        if (page.report) renderReport();
    }

    function initLiveSync() {
        const watched = [
            KEY.reservations,
            KEY.history,
            KEY.reviews,
            ...PRODUCT_KEYS,
            ...STUDENT_KEYS
        ];

        window.addEventListener("storage", event => {
            if (event.key === KEY.theme || event.key === KEY.legacyTheme) {
                applyTheme(readSavedTheme(), false);
                return;
            }

            if (event.key && !watched.includes(event.key)) return;

            refreshCurrentPage();
        });

        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") refreshCurrentPage();
        });
    }

    function init() {
        const list = document.getElementById("reservationList") ||
            document.querySelector(".reservation-list");

        dom = {
            list,
            cards: document.getElementById("reservationCards"),
            emptyState: document.getElementById("emptyReservation") ||
                list?.querySelector(".empty-reservation") || null,
            statusFilter: document.getElementById("statusFilter") ||
                document.querySelector(".status-filter"),
            searchInput: document.querySelector(".search-box input"),
            historyButton: document.getElementById("viewHistoryButton") ||
                document.querySelector(".primary-full-btn")
        };

        page = {
            student: !!list,
            admin: !!document.getElementById("reservationTableBody"),
            report: !!document.getElementById("reservationTotal")
        };

        initTheme();
        initProfileDropdown();

        prepareData();

        if (page.student) initStudentPage();
        if (page.admin) initAdmin();
        if (page.report) initReport();
        if (page.admin || page.report) initReviewButtons();

        initLiveSync();

        window.UniWearReservations = {
            getActive: () => getReservations().filter(record => !isClosed(record)),
            getHistory: () => getAllRecords().filter(isClosed),
            getAll: getAllRecords,
            getStats,
            setStatus(id, status) {
                const changed = setStatus(id, status);
                if (changed) refreshCurrentPage();
                return changed;
            },
            refresh: refreshCurrentPage
        };
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();