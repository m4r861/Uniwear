/* =========================================================
   UNiWEAR - RESERVATION SCRIPT
   Supports:
     - Reservation.html
     - adminDashboard.html
     - analysisReport.html

   Features:
     - Sorted reservation queues across student and admin pages.
     - Status order: Pending → Approved → Ready for Pickup
       → Cancelled → Completed.
     - Newest reservations first within each status.
     - Completed and Cancelled reservations remain in history.
     - All reservations remain in uniwearReservations.
     - Closed reservations are mirrored into history.
     - Search and status filtering.
     - Reservation details and cancellation modals.
     - Quantity controls.
     - Dark mode and profile dropdown.
     - Admin status management and report statistics.
     - Cross-tab storage synchronization.
     - Scrollable reservation list.
     - Cancelled reservations excluded from estimated totals.
   ========================================================= */

(function () {
    "use strict";

    function start() {
        const KEY = {
            reservations: "uniwearReservations",
            single: "uniwearReservation",
            history: "uniwearReservationHistory",
            reviews: "uniwearReportReviews",
            darkMode: "uniwearDarkMode",
            student: "uniwearStudent"
        };

        const PRODUCT_KEYS = ["uniwearProducts", "products"];
        const STUDENT_KEYS = ["uniwearStudents", "students"];
        const LOW_STOCK_LIMIT = 5;

        const STATUS = {
            PENDING: "Pending",
            APPROVED: "Approved",
            READY: "Ready for Pickup",
            COMPLETED: "Completed",
            CANCELLED: "Cancelled"
        };

        const STATUS_ORDER = {
            [STATUS.PENDING]: 1,
            [STATUS.APPROVED]: 2,
            [STATUS.READY]: 3,
            [STATUS.CANCELLED]: 4,
            [STATUS.COMPLETED]: 5
        };

        const reservationList = document.querySelector(".reservation-list");
        const isStudentPage = !!reservationList;
        const isAdminPage = !!document.getElementById("reservationTableBody");
        const isReportPage = !!document.getElementById("reservationTotal");

        const statusFilter = document.querySelector(".status-filter");
        const searchInput = document.querySelector(".search-box input");
        const darkModeToggle = document.querySelector(".switch input");
        const profileButton = document.querySelector(".profile-button");
        const summaryDetailsButton = document.querySelector(".primary-full-btn");

        /* -----------------------------------------------------
           GENERAL HELPERS
        ----------------------------------------------------- */

        function readJSON(key, fallback) {
            try {
                const raw = localStorage.getItem(key);
                return raw === null ? fallback : JSON.parse(raw) ?? fallback;
            } catch (error) {
                console.error("Unable to read " + key, error);
                return fallback;
            }
        }

        function writeJSON(key, value) {
            try {
                localStorage.setItem(key, JSON.stringify(value));
            } catch (error) {
                console.error("Unable to save " + key, error);
            }
        }

        function readFirstArray(keys) {
            for (const key of keys) {
                const value = readJSON(key, null);
                if (Array.isArray(value)) return value;
            }
            return [];
        }

        function number(value) {
            if (value === null || value === undefined || value === "") {
                return 0;
            }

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

        function price(value) {
            return "₱" + number(value).toLocaleString("en-PH", {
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

        function normalizeStatus(status) {
            const value = String(status || STATUS.PENDING)
                .trim()
                .toLowerCase();

            if (value === "confirmed" || value === "approved") {
                return STATUS.APPROVED;
            }

            if (value === "ready" || value === "ready for pickup") {
                return STATUS.READY;
            }

            if (value === "completed" || value === "complete") {
                return STATUS.COMPLETED;
            }

            if (value === "cancelled" || value === "canceled") {
                return STATUS.CANCELLED;
            }

            return STATUS.PENDING;
        }

        function storedStatus(status) {
            return normalizeStatus(status) === STATUS.APPROVED
                ? "Confirmed"
                : normalizeStatus(status);
        }

        function isHistory(record) {
            const status = normalizeStatus(record?.status);

            return status === STATUS.COMPLETED ||
                status === STATUS.CANCELLED;
        }

        function isCancelled(record) {
            return normalizeStatus(record?.status) === STATUS.CANCELLED;
        }

        function statusText(status) {
            return normalizeStatus(status) === STATUS.APPROVED
                ? "Approved"
                : normalizeStatus(status);
        }

        function statusClass(status) {
            const value = normalizeStatus(status);

            if (value === STATUS.APPROVED) return "confirmed";
            if (value === STATUS.READY) return "ready";
            if (value === STATUS.COMPLETED) return "completed";
            if (value === STATUS.CANCELLED) return "cancelled";

            return "pending";
        }

        function getProduct(record) {
            return record?.product ||
                record?.productName ||
                record?.name ||
                "School Uniform";
        }

        function getCategory(record) {
            return record?.category || "Tops";
        }

        function getGender(record) {
            return record?.gender || "";
        }

        function getSize(record) {
            return record?.size || "—";
        }

        function getQuantity(record) {
            const value = Math.floor(number(record?.quantity));
            return value > 0 ? value : 1;
        }

        function getPrice(record) {
            return number(
                record?.price ??
                record?.unitPrice ??
                record?.productPrice
            );
        }

        function getTotal(record) {
            return getPrice(record) * getQuantity(record);
        }

        /*
         * Estimated totals exclude cancelled reservations.
         * Cancelled records remain visible in reservation history.
         */
        
function getEstimatedTotal(records) {
    return records
        .filter(record => {
            const status = normalizeStatus(record?.status);

            return status !== STATUS.CANCELLED &&
                   status !== STATUS.COMPLETED;
        })
        .reduce((sum, record) => sum + getTotal(record), 0);
}


        function getImage(record) {
            return record?.image || record?.imageUrl || "";
        }

        function getDateValue(record) {
            return record?.date ||
                record?.reservedDate ||
                record?.createdAt ||
                "";
        }

        function getStudentName(record) {
            if (record?.studentName) return record.studentName;

            if (record?.student && typeof record.student === "object") {
                return record.student.fullName ||
                    record.student.name ||
                    [
                        record.student.firstName,
                        record.student.lastName
                    ].filter(Boolean).join(" ");
            }

            return typeof record?.student === "string"
                ? record.student
                : "";
        }

        function getStudentId(record) {
            if (record?.studentId) return record.studentId;

            if (record?.student && typeof record.student === "object") {
                return record.student.studentId ||
                    record.student.id ||
                    "";
            }

            return "";
        }

        function getReservationId(record, index) {
            if (record?.reservationId) {
                return String(record.reservationId);
            }

            if (record?.id !== undefined && record?.id !== null) {
                return "UW-" + String(record.id).slice(-5).padStart(5, "0");
            }

            return "UW-" + String(10000 + (index || 0));
        }

        function getStudentProfile() {
            const student = readJSON(KEY.student, null);

            if (!student || typeof student !== "object") return {};

            return {
                name: student.fullName ||
                    student.name ||
                    [
                        student.firstName,
                        student.lastName
                    ].filter(Boolean).join(" "),

                id: student.studentId ||
                    student.studentID ||
                    student.idNumber ||
                    student.id ||
                    ""
            };
        }

        /* -----------------------------------------------------
           RESERVATION STORAGE AND HISTORY
        ----------------------------------------------------- */

        function getHistory() {
            const history = readJSON(KEY.history, []);
            return Array.isArray(history) ? history : [];
        }

        function saveHistory(history) {
            writeJSON(KEY.history, history);
        }

        function getReservations() {
            const records = readJSON(KEY.reservations, []);
            return Array.isArray(records) ? records : [];
        }

        function saveReservations(records) {
            const safeRecords = Array.isArray(records) ? records : [];

            writeJSON(KEY.reservations, safeRecords);

            if (safeRecords.length) {
                writeJSON(KEY.single, safeRecords[safeRecords.length - 1]);
            } else {
                localStorage.removeItem(KEY.single);
            }

            syncHistory(safeRecords);
        }

        function syncHistory(records) {
            const history = getHistory();
            const historyById = new Map();

            history.forEach((item, index) => {
                const id = item?.reservationId ||
                    getReservationId(item, index);

                historyById.set(String(id), item);
            });

            records.forEach((record, index) => {
                if (!isHistory(record)) return;

                const id = getReservationId(record, index);
                const old = historyById.get(id) || {};

                historyById.set(id, {
                    ...old,
                    ...record,
                    reservationId: id,
                    status: normalizeStatus(record.status),
                    closedAt: record.closedAt ||
                        old.closedAt ||
                        record.updatedAt ||
                        new Date().toISOString()
                });
            });

            saveHistory(Array.from(historyById.values()));
        }

        function ensureIds() {
            const records = getReservations();
            const used = new Set();

            getHistory().forEach((record, index) => {
                used.add(getReservationId(record, index));
            });

            let changed = false;

            records.forEach((record, index) => {
                if (!record || typeof record !== "object") return;

                let id = record.reservationId ||
                    getReservationId(record, index);

                if (used.has(id) && !record.reservationId) {
                    id = "UW-" + String(Date.now() + index).slice(-5);

                    while (used.has(id)) {
                        id = "UW-" +
                            String(Date.now() + Math.floor(Math.random() * 1000))
                                .slice(-5);
                    }
                }

                if (record.reservationId !== id) {
                    record.reservationId = id;
                    changed = true;
                }

                used.add(id);

                if (!record.status) {
                    record.status = STATUS.PENDING;
                    changed = true;
                }

                if (!record.date &&
                    !record.reservedDate &&
                    !record.createdAt) {
                    record.createdAt = new Date().toISOString();
                    changed = true;
                }
            });

            if (changed) {
                writeJSON(KEY.reservations, records);
            }

            syncHistory(records);
        }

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

                if (!record.date &&
                    !record.reservedDate &&
                    !record.createdAt) {
                    record.createdAt = new Date().toISOString();
                    changed = true;
                }
            });

            if (changed) saveReservations(records);
        }

        function prepareData() {
            ensureIds();

            if (isStudentPage) {
                stampStudent();
            }
        }

        function findRecordIndex(records, target) {
            if (!target) return -1;

            if (target.reservationId) {
                const byReservationId = records.findIndex(
                    item => item.reservationId === target.reservationId
                );

                if (byReservationId !== -1) return byReservationId;
            }

            if (target.id !== undefined && target.id !== null) {
                const byId = records.findIndex(
                    item => String(item.id) === String(target.id)
                );

                if (byId !== -1) return byId;
            }

            return records.indexOf(target);
        }

        function setStatusById(reservationId, newStatus) {
            const records = getReservations();

            const record = records.find(
                item => getReservationId(item, 0) === reservationId
            );

            if (!record) return false;

            record.status = storedStatus(newStatus);
            record.updatedAt = new Date().toISOString();

            if (isHistory(record)) {
                record.closedAt = record.closedAt || record.updatedAt;
            } else {
                delete record.closedAt;
            }

            saveReservations(records);
            refreshCurrentPage();

            return true;
        }

        /* -----------------------------------------------------
           MERGE AND SORT ALL RESERVATIONS
        ----------------------------------------------------- */

        function getAllRecords() {
            const byId = new Map();

            getReservations().forEach((record, index) => {
                const id = getReservationId(record, index);

                byId.set(id, {
                    ...record,
                    reservationId: id,
                    _history: isHistory(record)
                });
            });

            getHistory().forEach((record, index) => {
                const id = getReservationId(record, index);

                if (!byId.has(id)) {
                    byId.set(id, {
                        ...record,
                        reservationId: id,
                        _history: true
                    });
                }
            });

            return Array.from(byId.values()).sort((a, b) => {
                const statusA = normalizeStatus(a.status);
                const statusB = normalizeStatus(b.status);

                const orderA = STATUS_ORDER[statusA] ?? 99;
                const orderB = STATUS_ORDER[statusB] ?? 99;

                if (orderA !== orderB) {
                    return orderA - orderB;
                }

                const dateA = new Date(getDateValue(a)).getTime() || 0;
                const dateB = new Date(getDateValue(b)).getTime() || 0;

                return dateB - dateA;
            });
        }

        function getStats() {
            const records = getAllRecords();

            const count = status => records.filter(
                record => normalizeStatus(record.status) === status
            ).length;

            return {
                total: records.length,
                pending: count(STATUS.PENDING),
                approved: count(STATUS.APPROVED),
                ready: count(STATUS.READY),
                completed: count(STATUS.COMPLETED),
                cancelled: count(STATUS.CANCELLED)
            };
        }

        /* -----------------------------------------------------
           SCROLLABLE STUDENT RESERVATION LIST
        ----------------------------------------------------- */

        if (isStudentPage) {
            const style = document.createElement("style");
            style.id = "uniwear-reservation-scroll-styles";

            style.textContent = "";

            if (!document.getElementById(style.id)) {
                document.head.appendChild(style);
            }
        }

        /* -----------------------------------------------------
           STUDENT PAGE: MODAL
        ----------------------------------------------------- */

        function createModal() {
            let modal = document.getElementById("uniwearModal");
            if (modal) return modal;

            modal = document.createElement("div");
            modal.id = "uniwearModal";
            modal.className = "uniwear-modal";

            modal.innerHTML = `
                <div class="uniwear-modal-overlay"></div>
                <div class="uniwear-modal-box" role="dialog" aria-modal="true">
                    <button type="button" class="uniwear-modal-close"
                        aria-label="Close">×</button>
                    <h2 id="uniwearModalTitle">Reservation Details</h2>
                    <div id="uniwearModalContent"
                        class="uniwear-modal-content"></div>
                    <div id="uniwearModalActions"
                        class="uniwear-modal-actions"></div>
                </div>
            `;

            document.body.appendChild(modal);

            modal.querySelector(".uniwear-modal-close")
                .addEventListener("click", closeModal);

            modal.querySelector(".uniwear-modal-overlay")
                .addEventListener("click", closeModal);

            return modal;
        }

        function openModal(title, content, actions) {
            const modal = createModal();

            modal.querySelector("#uniwearModalTitle").textContent = title;
            modal.querySelector("#uniwearModalContent").innerHTML = content;
            modal.querySelector("#uniwearModalActions").innerHTML = actions;

            modal.classList.add("show");
            document.body.classList.add("modal-open");
        }

        function closeModal() {
            const modal = document.getElementById("uniwearModal");

            if (modal) modal.classList.remove("show");

            document.body.classList.remove("modal-open");
        }

        function bindModalClose() {
            document.querySelectorAll("[data-modal-close]").forEach(button => {
                button.addEventListener("click", closeModal);
            });
        }

        function showDetails(record) {
            const id = escapeHTML(getReservationId(record, 0));
            const status = statusText(record.status);

            openModal(
                "Reservation Details",
                `
                    <div class="minimal-details">
                        <div class="modal-product-heading">
                            <span>${escapeHTML(getCategory(record))}${getGender(record)
                                ? " · " + escapeHTML(getGender(record))
                                : ""}</span>
                            <strong>${escapeHTML(getProduct(record))}</strong>
                            <small>#${id}</small>
                            ${isHistory(record)
                                ? '<span class="history-label">Reservation history</span>'
                                : ""}
                        </div>

                        <div class="modal-detail-grid">
                            <div><span>Size</span><strong>${escapeHTML(getSize(record))}</strong></div>
                            <div><span>Quantity</span><strong>${getQuantity(record)}</strong></div>
                            <div><span>Unit Price</span><strong>${price(getPrice(record))}</strong></div>
                            <div><span>Reserved</span><strong>${escapeHTML(formatDate(getDateValue(record)))}</strong></div>
                            <div><span>Status</span><strong>${escapeHTML(status)}</strong></div>
                            <div><span>Total</span><strong>${price(getTotal(record))}</strong></div>
                        </div>
                    </div>
                `,
                `<button type="button" class="modal-secondary-btn" data-modal-close>Close</button>`
            );

            bindModalClose();
        }

        
function showAllDetails() {
    const records = getAllRecords();

    if (!records.length) {
        openModal(
            "All Reservation Details History",
            `
                <div class="summary-empty-message">
                    <strong>No reservations yet</strong>
                    <span>Your reservations will appear here after you reserve a uniform.</span>
                </div>
            `,
            `<button type="button" class="modal-secondary-btn" data-modal-close>Close</button>`
        );

        bindModalClose();
        return;
    }

    // Separate reservations by status.
    const completedRecords = records.filter(
        record => normalizeStatus(record.status) === STATUS.COMPLETED
    );

    const cancelledRecords = records.filter(
        record => normalizeStatus(record.status) === STATUS.CANCELLED
    );

    const activeRecords = records.filter(
        record => !isHistory(record)
    );

    // Calculate totals.
    const totalItems = records.reduce(
        (sum, record) => sum + getQuantity(record), 0
    );

    // Exclude completed and cancelled reservations from the current estimate.
    const totalPrice = activeRecords.reduce(
        (sum, record) => sum + getTotal(record), 0
    );

    // Render each reservation.
    const renderReservation = record => `
        <div class="summary-reservation-item">
            <div class="summary-reservation-top">
                <div>
                    <strong>${escapeHTML(getProduct(record))}</strong>
                    <span>
                        ${escapeHTML(getCategory(record))}
                        ${getGender(record)
                            ? " · " + escapeHTML(getGender(record))
                            : ""}
                    </span>
                    <small>
                        #${escapeHTML(getReservationId(record, 0))}
                    </small>
                </div>

                <span class="summary-status ${statusClass(record.status)}">
                    ${escapeHTML(statusText(record.status))}
                </span>
            </div>

            <div class="summary-reservation-info">
                <span>
                    Size <strong>${escapeHTML(getSize(record))}</strong>
                </span>
                <span>
                    Qty <strong>${getQuantity(record)}</strong>
                </span>
                <span>
                    Price <strong>${price(getPrice(record))}</strong>
                </span>
                <span>
                    Date <strong>${escapeHTML(
                        formatDate(getDateValue(record))
                    )}</strong>
                </span>
                <span>
                    Total <strong>${price(getTotal(record))}</strong>
                </span>
            </div>
        </div>
    `;

    // Render a section with its heading and record count.
    const renderSection = (
        title,
        sectionRecords,
        className,
        emptyMessage
    ) => `
        <section class="summary-history-section ${className}">
            <div class="summary-history-heading">
                <h3>${title}</h3>
                <span>${sectionRecords.length}</span>
            </div>

            ${
                sectionRecords.length
                    ? sectionRecords.map(renderReservation).join("")
                    : `<p class="summary-history-empty">
                        ${emptyMessage}
                    </p>`
            }
        </section>
    `;

    // Add styling for the three reservation sections.
    if (!document.getElementById(
        "uniwear-reservation-history-modal-styles"
    )) {
        const style = document.createElement("style");

        style.id = "uniwear-reservation-history-modal-styles";

        style.textContent = "";

        document.head.appendChild(style);
    }

    // Build the three sections.
    const rows = `
        ${renderSection(
            "Current Reservations",
            activeRecords,
            "active",
            "You have no current reservations."
        )}

        ${renderSection(
            "Completed Reservations",
            completedRecords,
            "completed",
            "No completed reservations yet."
        )}

        ${renderSection(
            "Cancelled Reservations",
            cancelledRecords,
            "cancelled",
            "No cancelled reservations."
        )}
    `;

    // Display the reservation details modal.
    openModal(
        "All Reservation Details History",
        `
            <div class="all-reservation-details">
                <div class="summary-overview">
                    <div>
                        <span>Total Items</span>
                        <strong>${totalItems}</strong>
                    </div>

                    <div>
                        <span>Total Records</span>
                        <strong>${records.length}</strong>
                    </div>

                    <div>
                        <span>Current Estimated Total</span>
                        <strong>${price(totalPrice)}</strong>
                    </div>
                </div>

                <div class="summary-reservation-list">
                    ${rows}
                </div>
            </div>
        `,
        `<button type="button"
            class="modal-secondary-btn"
            data-modal-close>Close</button>`
    );

    bindModalClose();
}


        function cancelReservation(record) {
            if (isHistory(record)) return;

            const records = getReservations();
            const index = findRecordIndex(records, record);

            if (index === -1) return;

            records[index].status = STATUS.CANCELLED;
            records[index].updatedAt = new Date().toISOString();
            records[index].closedAt = records[index].updatedAt;

            saveReservations(records);
            closeModal();
            renderReservations();
        }

/* =========================================================
   REMOVE CANCELLED RESERVATION — THEMED CONFIRMATION
========================================================= */

function removeCancelledReservation(record) {
    if (!record || !isCancelled(record)) return;

    const reservationId = getReservationId(record, 0);

    openModal(
        "Remove Reservation?",
        `
            <div class="cancel-confirmation">
                <p>
                    Are you sure you want to permanently remove this
                    cancelled reservation?
                </p>

                <div class="cancel-product">
                    <strong>${escapeHTML(getProduct(record))}</strong>
                    <span>Reservation ID: ${escapeHTML(reservationId)}</span>
                    <span>
                        Size ${escapeHTML(getSize(record))}
                        · ${getQuantity(record)} item(s)
                    </span>
                </div>

                <p class="remove-warning">
                    This action cannot be undone.
                </p>
            </div>
        `,
        `
            <button
                type="button"
                class="modal-secondary-btn"
                data-modal-close>
                Keep Reservation
            </button>

            <button
                type="button"
                class="modal-danger-btn"
                data-confirm-remove>
                Remove Permanently
            </button>
        `
    );

    bindModalClose();

    document.querySelector("[data-confirm-remove]")
        ?.addEventListener("click", () => {
            // Remove from the main reservation list.
            const reservations = getReservations().filter(
                (item, index) =>
                    getReservationId(item, index) !== reservationId
            );

            // Remove from reservation history.
            const history = getHistory().filter(
                (item, index) =>
                    getReservationId(item, index) !== reservationId
            );

            writeJSON(KEY.reservations, reservations);
            writeJSON(KEY.history, history);

            // Keep the single-reservation record synchronized.
            if (reservations.length > 0) {
                writeJSON(
                    KEY.single,
                    reservations[reservations.length - 1]
                );
            } else {
                localStorage.removeItem(KEY.single);
            }

            closeModal();
            refreshCurrentPage();
        });
}

        function confirmCancel(record) {
            if (isHistory(record)) return;

            openModal(
                "Cancel Reservation?",
                `
                    <div class="cancel-confirmation">
                        <p>Are you sure you want to cancel this reservation?</p>

                        <div class="cancel-product">
                            <strong>${escapeHTML(getProduct(record))}</strong>
                            <span>Size ${escapeHTML(getSize(record))} · ${getQuantity(record)} item(s)</span>
                        </div>

                        <p>Your cancelled reservation will remain visible in your reservation history.</p>
                    </div>
                `,
                `
                    <button type="button" class="modal-secondary-btn"
                        data-keep-reservation>Keep Reservation</button>
                    <button type="button" class="modal-danger-btn"
                        data-confirm-cancellation>Cancel Reservation</button>
                `
            );

            document.querySelector("[data-keep-reservation]")
                ?.addEventListener("click", closeModal);

            document.querySelector("[data-confirm-cancellation]")
                ?.addEventListener("click", () => cancelReservation(record));
        }

        /* -----------------------------------------------------
           STUDENT PAGE: RESERVATION CARDS
        ----------------------------------------------------- */

        function updateQuantity(record, quantity) {
            if (isHistory(record)) return;

            const records = getReservations();
            const index = findRecordIndex(records, record);

            if (index === -1) return;

            records[index].quantity = Math.max(
                1,
                Math.floor(number(quantity))
            );

            records[index].updatedAt = new Date().toISOString();

            saveReservations(records);
            renderReservations();
        }

        function createReservationCard(record, index) {
            const card = document.createElement("article");

            card.className =
                "reservation-card dynamic-reservation-card minimal-reservation-card";

            const product = escapeHTML(getProduct(record));
            const category = escapeHTML(getCategory(record));
            const gender = escapeHTML(getGender(record));
            const size = escapeHTML(getSize(record));
            const image = escapeHTML(getImage(record));
            const id = escapeHTML(getReservationId(record, index));
            const history = isHistory(record);
            const cancelled = isCancelled(record);
            const disabled = history ? "disabled" : "";
            const status = statusText(record.status);

            card.innerHTML = `
                <div class="minimal-card-image">
                    ${image
                        ? `<img src="${image}" alt="${product}">`
                        : `<div class="minimal-image-placeholder">
                            <i class="fa-solid fa-shirt"></i>
                           </div>`
                    }
                </div>

                <div class="minimal-card-content">
                    <div class="minimal-card-heading">
                        <div>
                            <span class="minimal-category">${category}${gender ? " · " + gender : ""}</span>
                            <h3>${product}</h3>
                            <span class="minimal-reservation-id">#${id}</span>
                            ${history ? '<span class="history-label">History</span>' : ""}
                        </div>

                        <span class="minimal-status ${statusClass(record.status)}">
                            ${escapeHTML(status)}
                        </span>
                    </div>

                    <div class="minimal-card-info">
                        <div class="minimal-info-item">
                            <span>Size</span>
                            <strong>${size}</strong>
                        </div>

                        <div class="minimal-info-item quantity-item">
                            <span>Quantity</span>
                            <div class="quantity-control">
                                <button type="button"
                                    class="quantity-btn quantity-minus"
                                    ${disabled}
                                    aria-label="Decrease quantity">−</button>

                                <strong class="quantity-value">${getQuantity(record)}</strong>

                                <button type="button"
                                    class="quantity-btn quantity-plus"
                                    ${disabled}
                                    aria-label="Increase quantity">+</button>
                            </div>
                        </div>

                        <div class="minimal-info-item">
                            <span>Reserved</span>
                            <strong>${escapeHTML(formatDate(getDateValue(record)))}</strong>
                        </div>
                    </div>

                    <div class="minimal-card-footer">
                        <div>
                            <span>Total</span>
                            <strong class="reservation-total">${price(getTotal(record))}</strong>
                        </div>

                        <div class="minimal-card-actions">
                            <button type="button" class="minimal-view-btn"
                                data-view-details>View details</button>

                            ${cancelled
    ? `<button
          type="button"
          class="minimal-remove-btn"
          data-remove-reservation
          aria-label="Remove cancelled reservation">
          Remove
       </button>`
    : history
        ? ""
        : `<button
               type="button"
               class="minimal-cancel-btn"
               data-cancel-reservation>
               Cancel
           </button>`
}
                        </div>
                    </div>
                </div>
            `;

            card.querySelector("[data-view-details]")
                ?.addEventListener("click", () => showDetails(record));

            card.querySelector("[data-cancel-reservation]")

                ?.addEventListener("click", () => confirmCancel(record));
            card.querySelector("[data-remove-reservation]")

                ?.addEventListener("click", () => {
                    removeCancelledReservation(record);});

            card.querySelector(".quantity-minus")
                ?.addEventListener("click", () => {
                    const quantity = getQuantity(record);

                    if (quantity > 1) {
                        updateQuantity(record, quantity - 1);
                    }
                });

            card.querySelector(".quantity-plus")
                ?.addEventListener("click", () => {
                    updateQuantity(record, getQuantity(record) + 1);
                });

            const imageElement = card.querySelector("img");

            imageElement?.addEventListener("error", () => {
                imageElement.style.display = "none";
            });

            return card;
        }

        function updateStudentStats(records) {
            const count = status => records.filter(
                record => normalizeStatus(record.status) === status
            ).length;

            const values = [
                count(STATUS.PENDING),
                count(STATUS.APPROVED),
                count(STATUS.READY),
                records.length
            ];

            document.querySelectorAll(".reservation-stats .stat-card")
                .forEach((card, index) => {
                    const numberElement = card.querySelector("strong");

                    if (numberElement && values[index] !== undefined) {
                        numberElement.textContent = values[index];
                    }
                });
        }

        function updateStudentSummary(records) {
            const items = records.reduce(
                (sum, record) => sum + getQuantity(record), 0
            );

            const pending = records.filter(
                record => normalizeStatus(record.status) === STATUS.PENDING
            ).length;

            const approved = records.filter(
                record => normalizeStatus(record.status) === STATUS.APPROVED
            ).length;

            // Exclude cancelled reservations from the summary estimated total.
            const total = getEstimatedTotal(records);

            const rows = document.querySelectorAll(".summary-card .summary-row");

            [items, pending, approved].forEach((value, index) => {
                const target = rows[index]?.querySelector("strong");

                if (target) target.textContent = String(value);
            });

            const totalElement = document.querySelector(".summary-total strong");

            if (totalElement) {
                totalElement.textContent = price(total);
            }
        }

        function renderReservations() {
            if (!reservationList) return;

            const records = getAllRecords();

            updateStudentStats(records);
            updateStudentSummary(records);

            reservationList.querySelectorAll(".dynamic-reservation-card")
                .forEach(card => card.remove());

            const emptyState = reservationList.querySelector(".empty-reservation");
            const selected = statusFilter?.value || "All Reservations";
            const search = (searchInput?.value || "").trim().toLowerCase();

            let filtered = [...records];

            if (selected && selected !== "All Reservations") {
                const wanted = selected.toLowerCase() === "history"
                    ? null
                    : normalizeStatus(selected);

                filtered = filtered.filter(record => {
                    if (selected.toLowerCase() === "history") {
                        return isHistory(record);
                    }

                    return normalizeStatus(record.status) === wanted;
                });
            }

            if (search) {
                filtered = filtered.filter(record => [
                    getProduct(record),
                    getCategory(record),
                    getGender(record),
                    getSize(record),
                    statusText(record.status),
                    getReservationId(record, 0),
                    getStudentName(record),
                    getStudentId(record)
                ].join(" ").toLowerCase().includes(search));
            }

            if (emptyState) {
                emptyState.style.display =
                    records.length === 0 ? "block" : "none";
            }

            if (filtered.length === 0 && records.length > 0) {
                const noResults = document.createElement("div");

                noResults.className =
                    "reservation-no-results dynamic-reservation-card";

                noResults.innerHTML = `
                    <strong>No reservations found</strong>
                    <span>Try changing your search or status filter.</span>
                `;

                reservationList.appendChild(noResults);
                return;
            }

            filtered.forEach(record => {
                const index = records.indexOf(record);
                const card = createReservationCard(record, index);

                if (emptyState) {
                    reservationList.insertBefore(card, emptyState);
                } else {
                    reservationList.appendChild(card);
                }
            });
        }

        searchInput?.addEventListener("input", renderReservations);
        statusFilter?.addEventListener("change", renderReservations);
        summaryDetailsButton?.addEventListener("click", showAllDetails);

        /* -----------------------------------------------------
           DARK MODE
        ----------------------------------------------------- */

        
/* -----------------------------------------------------
   DARK MODE — PERSISTENT ACROSS PAGE NAVIGATION
----------------------------------------------------- */

const THEME_KEY = "uniwear-dark-mode";
const LEGACY_THEME_KEY = "uniwearDarkMode";

function readSavedTheme() {
    try {
        const saved = localStorage.getItem(THEME_KEY);

        if (saved !== null) {
            return saved === "true";
        }

        return localStorage.getItem(LEGACY_THEME_KEY) === "true";
    } catch (error) {
        console.warn("Unable to restore theme preference:", error);
        return false;
    }
}

function applyDarkMode(enabled, savePreference = true) {
    const html = document.documentElement;

    html.classList.toggle("dark-mode", enabled);
    document.body.classList.toggle("dark-mode", enabled);

    if (darkModeToggle) {
        darkModeToggle.checked = enabled;
        darkModeToggle.setAttribute(
            "aria-label",
            enabled ? "Turn light mode on" : "Turn dark mode on"
        );
    }

    if (savePreference) {
        try {
            // Use the same key across all UniWear pages.
            localStorage.setItem(THEME_KEY, String(enabled));

            // Keep older pages compatible during migration.
            localStorage.setItem(LEGACY_THEME_KEY, String(enabled));
        } catch (error) {
            console.warn("Unable to save theme preference:", error);
        }
    }
}

// Restore the theme before removing the loading protection.
applyDarkMode(
    typeof window.uniwearInitialDarkMode === "boolean"
        ? window.uniwearInitialDarkMode
        : readSavedTheme(),
    false
);

// Save intentional switch changes.
darkModeToggle?.addEventListener("change", () => {
    applyDarkMode(darkModeToggle.checked, true);
});

// Reveal the switch only after its checked state and theme match.
requestAnimationFrame(() => {
    requestAnimationFrame(() => {
        document.documentElement.classList.remove("theme-loading");

        document
            .getElementById("theme-loading-style")
            ?.remove();
    });
});


        /* -----------------------------------------------------
           PROFILE DROPDOWN
        ----------------------------------------------------- */

        let profileDropdown = null;
        let profileWrapper = null;

        function closeProfileDropdown() {
            profileDropdown?.classList.remove("show");
            profileButton?.classList.remove("active");
            profileButton?.setAttribute("aria-expanded", "false");
        }

        function createProfileDropdown() {
            if (!profileButton) return null;

            profileWrapper = profileButton.closest(".dropdown");

            if (!profileWrapper) {
                profileWrapper = document.createElement("div");
                profileWrapper.className = "dropdown";

                profileButton.parentElement?.insertBefore(
                    profileWrapper,
                    profileButton
                );

                profileWrapper.appendChild(profileButton);
            }

            profileDropdown = profileWrapper.querySelector(".dropdown-menu");

            if (!profileDropdown) {
                profileDropdown = document.createElement("div");
                profileDropdown.className = "dropdown-menu";

                profileDropdown.innerHTML = `
                    <button type="button" class="profile-logout">
                        <i class="fa-solid fa-right-from-bracket"></i>
                        <span>Log Out</span>
                    </button>
                `;

                profileWrapper.appendChild(profileDropdown);
            }

            profileDropdown.querySelector(".profile-logout")
                ?.addEventListener("click", event => {
                    event.preventDefault();
                    event.stopPropagation();

                    closeProfileDropdown();
                    localStorage.removeItem(KEY.student);
                    window.location.href = "login.html";
                });

            return profileDropdown;
        }

        if (profileButton) {
            profileButton.setAttribute("aria-haspopup", "true");
            profileButton.setAttribute("aria-expanded", "false");

            createProfileDropdown();

            profileButton.addEventListener("click", event => {
                event.preventDefault();
                event.stopPropagation();

                if (profileDropdown?.classList.contains("show")) {
                    closeProfileDropdown();
                } else {
                    profileDropdown?.classList.add("show");
                    profileButton.classList.add("active");
                    profileButton.setAttribute("aria-expanded", "true");
                }
            });

            profileDropdown?.addEventListener("click", event => {
                event.stopPropagation();
            });

            document.addEventListener("click", event => {
                if (profileWrapper && !profileWrapper.contains(event.target)) {
                    closeProfileDropdown();
                }
            });
        }

        document.addEventListener("keydown", event => {
            if (event.key === "Escape") {
                closeModal();
                closeProfileDropdown();
            }
        });

        /* -----------------------------------------------------
           REPORT REVIEW STATE
        ----------------------------------------------------- */

        const REPORT_TYPES = ["inventory", "reservations", "students"];

        function applyReviews() {
            const reviews = readJSON(KEY.reviews, {});

            REPORT_TYPES.forEach(type => {
                const reviewedAt = reviews[type];

                [
                    document.querySelector(`[data-report-status="${type}"]`),
                    document.getElementById(type + "Status")
                ].forEach(badge => {
                    if (!badge) return;

                    badge.textContent = reviewedAt
                        ? "Reviewed"
                        : "Needs Review";

                    badge.classList.toggle("pending", !reviewedAt);
                    badge.classList.toggle("available", !!reviewedAt);
                    badge.classList.toggle("status-pending", !reviewedAt);
                    badge.classList.toggle("status-reviewed", !!reviewedAt);
                });

                [
                    document.querySelector(`[data-report-updated="${type}"]`),
                    document.getElementById(type + "Updated")
                ].forEach(cell => {
                    if (cell) {
                        cell.textContent = reviewedAt
                            ? formatDateTime(reviewedAt)
                            : "Not reviewed";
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

        if (isAdminPage || isReportPage) {
            document.addEventListener("click", event => {
                const button = event.target.closest(
                    '[data-action="review-report"], .review-button'
                );

                if (button) {
                    markReviewed(button.dataset.report);
                }
            });
        }

        /* -----------------------------------------------------
           ADMIN DASHBOARD
        ----------------------------------------------------- */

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
                    <button type="button" class="icon-button"
                        data-rb-close aria-label="Close">×</button>
                </div>

                <div class="dialog-content" id="rbViewContent"></div>

                <div class="dialog-actions">
                    <button type="button" class="secondary-button"
                        data-rb-close>Close</button>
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
                    <button type="button" class="icon-button"
                        data-rb-close aria-label="Close">×</button>
                </div>

                <p id="rbConfirmMessage"></p>

                <div class="dialog-actions">
                    <button type="button" class="secondary-button"
                        data-rb-close>Keep</button>
                    <button type="button" class="danger-button"
                        id="rbConfirmCancel">Cancel Reservation</button>
                </div>
            `;

            document.body.append(view, confirm);

            [view, confirm].forEach(dialog => {
                dialog.addEventListener("click", event => {
                    if (event.target.closest("[data-rb-close]")) {
                        dialog.close();
                    }
                });
            });

            document.getElementById("rbConfirmCancel")
                .addEventListener("click", () => {
                    if (adminConfirmId) {
                        setStatusById(adminConfirmId, STATUS.CANCELLED);
                    }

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

        function renderAdminTable() {
            const body = document.getElementById("reservationTableBody");
            if (!body) return;

            const search = (
                document.getElementById("reservationSearch")?.value || ""
            ).trim().toLowerCase();

            const filter =
                document.getElementById("reservationStatusFilter")?.value || "";

            let records = getAllRecords();

            if (filter) {
                records = records.filter(
                    record => normalizeStatus(record.status) === normalizeStatus(filter)
                );
            }

            if (search) {
                records = records.filter(record => [
                    getReservationId(record, 0),
                    getStudentName(record),
                    getStudentId(record),
                    getProduct(record),
                    getSize(record),
                    statusText(record.status)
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

            body.innerHTML = records.map((record, index) => {
                const id = escapeHTML(getReservationId(record, index));
                const status = normalizeStatus(record.status);
                const closed = isHistory(record);

                const options = [
                    STATUS.PENDING,
                    STATUS.APPROVED,
                    STATUS.READY,
                    STATUS.COMPLETED,
                    STATUS.CANCELLED
                ].map(option => `
                    <option value="${escapeHTML(option)}"
                        ${option === status ? "selected" : ""}>
                        ${escapeHTML(option)}
                    </option>
                `).join("");

                return `
                    <tr data-reservation-id="${id}">
                        <td>
                            <strong>${id}</strong>
                            ${closed ? "<br><small>History</small>" : ""}
                        </td>

                        <td>
                            ${escapeHTML(getStudentName(record) || "Student")}
                            ${getStudentId(record)
                                ? `<br><small>${escapeHTML(getStudentId(record))}</small>`
                                : ""}
                        </td>

                        <td>${escapeHTML(getProduct(record))}</td>
                        <td>${escapeHTML(getSize(record))}</td>
                        <td>${getQuantity(record)}</td>
                        <td>${escapeHTML(formatDate(getDateValue(record)))}</td>

                        <td>
                            <span class="badge ${statusClass(status)}">
                                ${escapeHTML(statusText(status))}
                            </span>
                        </td>

                        <td>
                            <div class="rb-row-actions">
                                <button type="button"
                                    class="action-btn view"
                                    data-rb-view="${id}">View</button>

                                <select class="rb-status-select"
                                    data-rb-status="${id}"
                                    aria-label="Change reservation status">
                                    ${options}
                                </select>
                            </div>
                        </td>
                    </tr>
                `;
            }).join("");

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
            const record = getAllRecords().find(
                item => getReservationId(item, 0) === id
            );

            if (!record) return;

            ensureAdminDialogs();

            document.getElementById("rbViewContent").innerHTML = `
                <div class="rb-detail-grid">
                    <div><span>Reservation ID</span><strong>${escapeHTML(id)}</strong></div>
                    <div><span>Status</span><strong>${escapeHTML(statusText(record.status))}</strong></div>
                    <div><span>Student</span><strong>${escapeHTML(getStudentName(record) || "—")}</strong></div>
                    <div><span>Student ID</span><strong>${escapeHTML(getStudentId(record) || "—")}</strong></div>
                    <div><span>Product</span><strong>${escapeHTML(getProduct(record))}</strong></div>
                    <div><span>Category</span><strong>${escapeHTML(getCategory(record))}${getGender(record) ? " · " + escapeHTML(getGender(record)) : ""}</strong></div>
                    <div><span>Size</span><strong>${escapeHTML(getSize(record))}</strong></div>
                    <div><span>Quantity</span><strong>${getQuantity(record)}</strong></div>
                    <div><span>Unit Price</span><strong>${price(getPrice(record))}</strong></div>
                    <div><span>Total</span><strong>${price(getTotal(record))}</strong></div>
                    <div><span>Reserved</span><strong>${escapeHTML(formatDate(getDateValue(record)))}</strong></div>
                    <div><span>Last Updated</span><strong>${escapeHTML(formatDateTime(record.updatedAt))}</strong></div>
                </div>
            `;

            document.getElementById("rbViewDialog").showModal();
        }

        function openAdminCancelDialog(id) {
            const record = getReservations().find(
                item => getReservationId(item, 0) === id
            );

            if (!record || isHistory(record)) return;

            ensureAdminDialogs();
            adminConfirmId = id;

            document.getElementById("rbConfirmMessage").textContent =
                `Cancel reservation ${id} for ${getProduct(record)} ` +
                `(size ${getSize(record)}, quantity ${getQuantity(record)})?`;

            document.getElementById("rbConfirmDialog").showModal();
        }

        function initAdmin() {
            const style = document.createElement("style");

            style.textContent = "";

            document.head.appendChild(style);

            ensureAdminDialogs();
            renderAdmin();

            document.getElementById("reservationSearch")
                ?.addEventListener("input", renderAdminTable);

            document.getElementById("reservationStatusFilter")
                ?.addEventListener("change", renderAdminTable);

            document.getElementById("refreshReports")
                ?.addEventListener("click", renderAdmin);

            const body = document.getElementById("reservationTableBody");
            if (!body) return;

            body.addEventListener("click", event => {
                const view = event.target.closest("[data-rb-view]");

                if (view) {
                    openAdminViewDialog(view.dataset.rbView);
                }
            });

            body.addEventListener("change", event => {
                const select = event.target.closest("[data-rb-status]");
                if (!select) return;

                const id = select.dataset.rbStatus;
                const next = select.value;

                if (next === STATUS.CANCELLED) {
                    const current = getReservations().find(
                        record => getReservationId(record, 0) === id
                    );

                    select.value = current
                        ? normalizeStatus(current.status)
                        : STATUS.PENDING;

                    openAdminCancelDialog(id);
                    return;
                }

                const updated = setStatusById(id, next);

                if (updated) {
                    renderAdmin();
                }
            });
        }

        /* -----------------------------------------------------
           ANALYSIS REPORT: INVENTORY AND STUDENTS
        ----------------------------------------------------- */

        function getSizeQty(product, size) {
            const groups = [
                product.sizeStock,
                product.sizes,
                product.stock,
                product.stocks
            ];

            for (const group of groups) {
                if (group && typeof group === "object" && !Array.isArray(group)) {
                    const value = group[size] ?? group[size.toLowerCase()];

                    if (value !== undefined) {
                        return number(value);
                    }
                }
            }

            const flat = product["stock" + size] ??
                product["stock" + size.toUpperCase()];

            return flat !== undefined ? number(flat) : null;
        }

        function getInventoryStats() {
            const products = readFirstArray(PRODUCT_KEYS);

            let units = 0;
            let low = 0;
            let out = 0;

            products.forEach(product => {
                let hasSizes = false;

                ["S", "M", "L", "XL"].forEach(size => {
                    const quantity = getSizeQty(product, size);

                    if (quantity === null) return;

                    hasSizes = true;
                    units += quantity;

                    if (quantity <= 0) {
                        out++;
                    } else if (quantity <= LOW_STOCK_LIMIT) {
                        low++;
                    }
                });

                if (!hasSizes) {
                    units += number(
                        product.totalStock ??
                        product.stock ??
                        product.quantity
                    );
                }
            });

            return {
                products: products.length,
                units,
                low,
                out
            };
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

            setText("totalProducts", inventory.products);
            setText("totalStudents", students.total);
            setText("totalReservations", reservations.total);
            setText("pendingReservations", reservations.pending);

            setText("inventoryProducts", inventory.products);
            setText("inventoryUnits", inventory.units);
            setText("lowStockSizes", inventory.low);
            setText("outOfStockSizes", inventory.out);

            setText("reservationTotal", reservations.total);
            setText("reservationPending", reservations.pending);
            setText("reservationApproved", reservations.approved + reservations.ready);
            setText("reservationCompleted", reservations.completed);

            setText("studentTotal", students.total);
            setText("studentActive", students.active);
            setText("studentInactive", students.inactive);

            applyReviews();
        }

        function initReport() {
            renderReport();

            document.getElementById("refreshReports")
                ?.addEventListener("click", renderReport);
        }

        /* -----------------------------------------------------
           LIVE SYNC
        ----------------------------------------------------- */

        function refreshCurrentPage() {
            prepareData();

            if (isStudentPage) renderReservations();
            if (isAdminPage) renderAdmin();
            if (isReportPage) renderReport();
        }

        window.addEventListener("storage", event => {
            const watched = [
                KEY.reservations,
                KEY.history,
                KEY.reviews,
                ...PRODUCT_KEYS,
                ...STUDENT_KEYS
            ];

            if (event.key && !watched.includes(event.key)) return;

            refreshCurrentPage();
        });

        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") {
                refreshCurrentPage();
            }
        });

        /* -----------------------------------------------------
           STUDENT PAGE STYLES
        ----------------------------------------------------- */

        if (isStudentPage && !document.getElementById("uniwear-student-styles")) {
            const style = document.createElement("style");
            style.id = "uniwear-student-styles";

            style.textContent = "";

            document.head.appendChild(style);
        }

        /* -----------------------------------------------------
           INITIAL LOAD AND PUBLIC API
        ----------------------------------------------------- */

        prepareData();

        if (isStudentPage) {
            renderReservations();
        }

        if (isAdminPage) {
            initAdmin();
        }

        if (isReportPage) {
            initReport();
        }

        window.UniWearReservations = {
            getActive: () => getReservations().filter(
                record => !isHistory(record)
            ),

            getHistory: () => getAllRecords().filter(
                record => isHistory(record)
            ),

            getAll: getAllRecords,
            getStats,
            setStatus: setStatusById,
            refresh: refreshCurrentPage
        };
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", start);
    } else {
        start();
    }
})();