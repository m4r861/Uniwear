(function () {
    "use strict";

    /* =====================================================
       1. CONSTANTS
       Storage keys are shared with reservationScript.js so the
       student page and this page always see the same records.
    ===================================================== */

    const KEY = Object.freeze({
        reservations: "uniwearReservations",
        latest: "uniwearReservation",
        history: "uniwearReservationHistory",
        deleted: "uniwearDeletedReservations"
    });

    const RETENTION_DAYS = 30;
    const DAY_MS = 86400000;

    const STATUS = Object.freeze({
        PENDING: "Pending",
        APPROVED: "Approved",
        READY: "Ready for Pickup",
        COMPLETED: "Completed",
        CANCELLED: "Cancelled",
        REJECTED: "Rejected"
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
        cancelled: STATUS.CANCELLED,
        rejected: STATUS.REJECTED
    });

    const STATUS_CLASS = Object.freeze({
        [STATUS.PENDING]: "status-pending",
        [STATUS.APPROVED]: "status-approved",
        [STATUS.READY]: "status-ready",
        [STATUS.COMPLETED]: "status-completed",
        [STATUS.CANCELLED]: "status-cancelled",
        [STATUS.REJECTED]: "status-rejected"
    });

    /* Queue order: active work first, closed reservations last. */
    const STATUS_ORDER = Object.freeze({
        [STATUS.PENDING]: 1,
        [STATUS.APPROVED]: 2,
        [STATUS.READY]: 3,
        [STATUS.REJECTED]: 4,
        [STATUS.CANCELLED]: 4,
        [STATUS.COMPLETED]: 5
    });

    const DELETED_FILTER = "Deleted";
    const PICKUP_LOCATION = "STI College Dasmarinas | Annex Building";

    const $ = id => document.getElementById(id);


    /* =====================================================
       2. UTILITIES
    ===================================================== */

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

    function escapeHTML(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function toNumber(value) {
        if (value === null || value === undefined || value === "") return 0;

        const result = typeof value === "number"
            ? value
            : parseFloat(String(value).replace(/[₱,\s]/g, ""));

        return Number.isFinite(result) ? result : 0;
    }

    function formatPrice(value) {
        return "₱" + toNumber(value).toLocaleString("en-PH", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        });
    }

    function pluralize(count, word) {
        return `${count} ${word}${count === 1 ? "" : "s"}`;
    }


    /* =====================================================
       3. DATE HELPERS
    ===================================================== */

    /* A plain "YYYY-MM-DD" must be read as a LOCAL date. new Date("2026-12-10")
       is parsed as UTC and can display the previous day in some time zones. */
    function parseDate(value) {
        if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
        if (!value) return null;

        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value).trim());
        const date = match
            ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
            : new Date(value);

        return Number.isNaN(date.getTime()) ? null : date;
    }

    function startOfDay(date) {
        return new Date(date.getFullYear(), date.getMonth(), date.getDate());
    }

    const startOfToday = () => startOfDay(new Date());

    function daysFromToday(date) {
        return Math.round((startOfDay(date) - startOfToday()) / DAY_MS);
    }

    /* Value format required by <input type="date">. */
    function toInputDate(date) {
        const pad = number => String(number).padStart(2, "0");
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    }

    function formatDate(value) {
        const date = parseDate(value);
        if (!date) return "—";

        return date.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric"
        });
    }

    function formatDateTime(value) {
        const date = parseDate(value);
        if (!date) return "—";

        return date.toLocaleString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit"
        });
    }


    /* =====================================================
       4. RECORD ACCESSORS
    ===================================================== */

    function getStatus(record) {
        const key = String(record?.status || "").trim().toLowerCase();
        const status = STATUS_ALIASES[key] || STATUS.PENDING;

        /* Rejected reservations are stored as Cancelled (with a flag) so the
           student page, which has no "Rejected" state, still reads them. */
        if (status === STATUS.CANCELLED && record?.rejected) return STATUS.REJECTED;

        return status;
    }

    function isClosed(record) {
        return [STATUS.COMPLETED, STATUS.CANCELLED, STATUS.REJECTED].includes(getStatus(record));
    }

    const getProduct = record =>
        record?.product || record?.productName || record?.name || "School Uniform";

    const getCategory = record =>
        [record?.category || "Tops", record?.gender].filter(Boolean).join(" · ");

    const getSize = record => record?.size || "—";

    const getReservedDate = record =>
        record?.date || record?.reservedDate || record?.createdAt || "";

    function getQuantity(record) {
        const value = Math.floor(toNumber(record?.quantity));
        return value > 0 ? value : 1;
    }

    function getPrice(record) {
        return toNumber(record?.price ?? record?.unitPrice ?? record?.productPrice);
    }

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

    function seedId(record, index) {
        if (record?.id !== undefined && record?.id !== null) {
            return "UW-" + String(record.id).slice(-5).padStart(5, "0");
        }

        return "UW-" + String(10000 + index);
    }

    const getPickupNote = record => String(record?.pickupNote || "").trim();

    /*
       Everything the admin table and details modal need to show about a
       reservation's pickup date, in one place.
    */
    function describePickup(record) {
        const date = parseDate(record?.pickupDate);

        if (!date) {
            return isClosed(record)
                ? { date: null, label: "—", hint: "", tone: "" }
                : { date: null, label: "Not scheduled", hint: "", tone: "unset" };
        }

        const label = formatDate(date);
        if (isClosed(record)) return { date, label, hint: "", tone: "" };

        const days = daysFromToday(date);

        if (days < 0) return { date, label, hint: `Overdue by ${pluralize(-days, "day")}`, tone: "overdue" };
        if (days === 0) return { date, label, hint: "Today", tone: "today" };
        if (days === 1) return { date, label, hint: "Tomorrow", tone: "soon" };

        return { date, label, hint: `In ${days} days`, tone: "upcoming" };
    }


    /* =====================================================
       5. STORAGE
    ===================================================== */

    function generateId(used) {
        let id = "";

        while (!id || used.has(id)) {
            id = "UW-" + String(Date.now() + Math.floor(Math.random() * 100000)).slice(-5);
        }

        return id;
    }

    /* Make sure every stored reservation has a unique ID and a status. */
    function loadReservations() {
        const records = readArray(KEY.reservations);
        const used = new Set();
        let changed = false;

        readArray(KEY.history).forEach(item => {
            if (item?.reservationId) used.add(String(item.reservationId));
        });

        records.forEach((record, index) => {
            if (!record || typeof record !== "object") return;

            if (!record.reservationId) {
                const seed = seedId(record, index);
                record.reservationId = used.has(seed) ? generateId(used) : seed;
                changed = true;
            }

            used.add(record.reservationId);

            if (!record.status) {
                record.status = STATUS.PENDING;
                changed = true;
            }
        });

        if (changed) writeJSON(KEY.reservations, records);

        return records.filter(record => record && typeof record === "object");
    }

    /* Mirror closed reservations into history; drop reopened ones. */
    function syncHistory(records) {
        const history = new Map();

        readArray(KEY.history).forEach(item => {
            if (item?.reservationId) history.set(String(item.reservationId), item);
        });

        records.forEach(record => {
            const id = record.reservationId;

            if (!isClosed(record)) {
                history.delete(id);
                return;
            }

            history.set(id, {
                ...(history.get(id) || {}),
                ...record,
                closedAt: record.closedAt || record.updatedAt || new Date().toISOString()
            });
        });

        writeJSON(KEY.history, Array.from(history.values()));
    }

    function saveReservations(records) {
        writeJSON(KEY.reservations, records);

        if (records.length) {
            writeJSON(KEY.latest, records[records.length - 1]);
        } else {
            removeKey(KEY.latest);
        }

        syncHistory(records);
    }

    function updateRecord(id, mutate) {
        const records = loadReservations();
        const record = records.find(item => item.reservationId === id);

        if (!record) return false;

        const statusBefore = getStatus(record);

        record.updatedAt = new Date().toISOString();
        mutate(record);

        /* Keep the uniform stock in step with the new status. */
        syncStock(record, statusBefore);

        saveReservations(records);
        return true;
    }

    /* Apply a status to a record object (no saving). */
    function applyStatus(record, status) {
        record.status = status === STATUS.APPROVED
            ? "Confirmed"
            : status === STATUS.REJECTED
                ? STATUS.CANCELLED
                : status;

        if (status === STATUS.REJECTED) {
            record.rejected = true;
        } else {
            delete record.rejected;
        }

        if (isClosed(record)) {
            record.closedAt = record.closedAt || record.updatedAt;
        } else {
            delete record.closedAt;
        }
    }

    const setStatus = (id, status) =>
        updateRecord(id, record => applyStatus(record, status));


    /* =====================================================
       5b. STOCK SYNC
       Accepting a reservation takes its quantity out of that uniform's
       stock for the reserved size. These are the same products the
       Uniform Management page edits and the Admin Dashboard reads, so
       both update at once. Cancelling or rejecting an accepted
       reservation puts the stock back.
    ===================================================== */

    const PRODUCT_KEYS = ["uniwearProducts", "products", "productList", "uniformProducts"];
    const SIZE_STOCK_FIELDS = ["stock", "stocks", "sizeStock", "sizes"];
    const TOTAL_STOCK_FIELDS = ["totalStock", "totalQuantity", "quantity", "stockQuantity"];
    const SIZE_LIST = ["S", "M", "L", "XL"];

    /* Statuses where the reserved items are set aside (out of stock). */
    const STOCK_HOLDING = [STATUS.APPROVED, STATUS.READY, STATUS.COMPLETED];

    const wholeNumber = value => Math.max(0, Math.floor(toNumber(value)));
    const isSet = value => value !== undefined && value !== null;

    const productNameOf = product =>
        product?.name || product?.productName || product?.uniformName || product?.title || "";

    function loadProducts() {
        for (const key of PRODUCT_KEYS) {
            const records = readArray(key);
            if (records.length) return { records, sourceKey: key };
        }

        return { records: [], sourceKey: PRODUCT_KEYS[0] };
    }

    /* Same rule as Uniform Management: save to the primary key and drop
       an older key so the dashboard cannot fall back to stale data. */
    function saveProducts(products, sourceKey) {
        if (!writeJSON(PRODUCT_KEYS[0], products)) return false;

        if (sourceKey !== PRODUCT_KEYS[0]) removeKey(sourceKey);

        /* Same-page listeners refresh; other tabs get the "storage" event. */
        window.dispatchEvent(new CustomEvent("uniwearDataUpdated"));
        return true;
    }

    function findProduct(products, record) {
        const productId = String(record?.productId ?? "").trim();

        if (productId) {
            const byId = products.find(product =>
                String(product?.id ?? product?.productId ?? "") === productId);

            if (byId) return byId;
        }

        const name = String(getProduct(record)).trim().toLowerCase();
        const matches = products.filter(product =>
            productNameOf(product).trim().toLowerCase() === name);

        if (matches.length <= 1) return matches[0] || null;

        /* Several uniforms share a name: use the gender to tell them apart. */
        const gender = String(record?.gender || "").trim().toLowerCase();

        return matches.find(product =>
            String(product?.gender || "").trim().toLowerCase() === gender) || matches[0];
    }

    /* Finds where one size's stock lives, whatever shape it is saved in. */
    function locateSizeStock(product, size) {
        const field = SIZE_STOCK_FIELDS.find(name => isSet(product?.[name]));
        if (!field) return null;

        const container = product[field];
        const key = String(size).trim().toUpperCase();
        const countProps = ["quantity", "stock", "available"];

        const slotFor = holder => {
            const prop = countProps.find(name => isSet(holder[name])) || "quantity";
            return {
                get: () => wholeNumber(holder[prop]),
                set: value => { holder[prop] = value; }
            };
        };

        if (Array.isArray(container)) {
            const entry = container.find(item => String(item?.size || "").toUpperCase() === key);
            return entry ? slotFor(entry) : null;
        }

        if (typeof container !== "object") return null;

        const sizeKey = [key, key.toLowerCase()].find(name => isSet(container[name]));
        if (sizeKey === undefined) return null;

        const value = container[sizeKey];

        if (value && typeof value === "object") return slotFor(value);

        return {
            get: () => wholeNumber(value),
            set: next => { container[sizeKey] = next; }
        };
    }

    function totalStockOf(product) {
        const field = TOTAL_STOCK_FIELDS.find(name => isSet(product?.[name]));
        if (field) return wholeNumber(product[field]);

        return SIZE_LIST.reduce(
            (sum, size) => sum + (locateSizeStock(product, size)?.get() || 0), 0
        );
    }

    /* Headwear and accessories are reserved without a size. */
    const hasNoSize = record => {
        const size = String(record?.size ?? "").trim();
        return !size || size === "—" || /^(n\/?a|none|no size|one size|free size)$/i.test(size);
    };

    /* Every size slot a product has, in S, M, L, XL order. */
    const sizeSlotsOf = product =>
        SIZE_LIST.map(size => ({ size, slot: locateSizeStock(product, size) }))
            .filter(entry => entry.slot);

    /* Before approving: is there enough stock (of that size, or in total)? */
    function checkStock(record) {
        const { records: products } = loadProducts();
        const product = findProduct(products, record);

        if (!product) return { found: false };

        const quantity = getQuantity(record);
        const name = productNameOf(product) || getProduct(record);

        if (hasNoSize(record)) {
            const slots = sizeSlotsOf(product);
            if (!slots.length) return { found: false };

            const available = slots.reduce((sum, entry) => sum + entry.slot.get(), 0);

            return { found: true, enough: available >= quantity, available, quantity, size: "", name };
        }

        const slot = locateSizeStock(product, getSize(record));
        if (!slot) return { found: false };

        const available = slot.get();

        return {
            found: true,
            enough: available >= quantity,
            available,
            quantity,
            size: getSize(record),
            name
        };
    }

    /*
       Adds (positive) or removes (negative) stock. Returns what was applied
       and, for items without a size, which sizes the stock was taken from
       (so a cancellation can put it back in the same place).
    */
    function adjustStock(record, delta, breakdown) {
        const { records: products, sourceKey } = loadProducts();
        const product = findProduct(products, record);

        if (!product) return { ok: false, applied: 0 };

        let applied = 0;
        let taken = null;

        if (hasNoSize(record)) {
            const slots = sizeSlotsOf(product);
            if (!slots.length) return { ok: false, applied: 0 };

            if (delta < 0) {
                /* Take from the sizes that have stock, in order. */
                let needed = -delta;
                taken = {};

                slots.forEach(({ size, slot }) => {
                    if (needed <= 0) return;

                    const amount = Math.min(slot.get(), needed);
                    if (amount <= 0) return;

                    slot.set(slot.get() - amount);
                    taken[size] = amount;
                    needed -= amount;
                    applied -= amount;
                });
            } else {
                /* Put it back where it came from (or the first size). */
                const plan = breakdown && Object.keys(breakdown).length
                    ? breakdown
                    : { [slots[0].size]: delta };

                Object.entries(plan).forEach(([size, amount]) => {
                    const slot = locateSizeStock(product, size);
                    if (!slot) return;

                    slot.set(slot.get() + amount);
                    applied += amount;
                });
            }
        } else {
            const slot = locateSizeStock(product, getSize(record));
            if (!slot) return { ok: false, applied: 0 };

            const before = slot.get();
            const after = Math.max(0, before + delta);

            applied = after - before;
            slot.set(after);
        }

        /* The dashboard reads the total first, so keep it in step. */
        const totalField = TOTAL_STOCK_FIELDS.find(name => isSet(product[name]));
        if (totalField) product[totalField] = Math.max(0, wholeNumber(product[totalField]) + applied);

        /* A uniform that runs out of stock can no longer be featured. */
        if (product.featured === true && totalStockOf(product) <= 0) product.featured = false;

        product.updatedAt = new Date().toISOString();

        return { ok: saveProducts(products, sourceKey), applied, taken };
    }

    /*
       Only a change INTO an accepted status takes stock out, and only a
       change OUT of one gives it back. Reservations accepted before this
       feature existed are left alone, and nothing is ever counted twice.
    */
    function syncStock(record, statusBefore) {
        const holdsBefore = STOCK_HOLDING.includes(statusBefore);
        const holdsNow = STOCK_HOLDING.includes(getStatus(record));

        if (holdsNow && !holdsBefore && !record.stockDeducted) {
            const result = adjustStock(record, -getQuantity(record));

            if (result.ok && result.applied < 0) {
                record.stockDeducted = -result.applied;
                if (result.taken) record.stockTakenFrom = result.taken;
            }
        } else if (!holdsNow && record.stockDeducted) {
            const result = adjustStock(record, record.stockDeducted, record.stockTakenFrom);

            if (result.ok) {
                delete record.stockDeducted;
                delete record.stockTakenFrom;
            }
        }
    }


    /* ---------- Recently deleted ---------- */

    function getDeleted() {
        const cutoff = Date.now() - RETENTION_DAYS * DAY_MS;
        const all = readArray(KEY.deleted);

        const kept = all.filter(item => {
            const time = new Date(item?.deletedAt).getTime();
            return Number.isFinite(time) && time >= cutoff;
        });

        if (kept.length !== all.length) writeJSON(KEY.deleted, kept);

        return kept;
    }

    function deleteReservation(id) {
        const records = loadReservations();
        const record = records.find(item => item.reservationId === id);
        if (!record) return;

        const remaining = records.filter(item => item.reservationId !== id);

        writeJSON(KEY.deleted, [
            ...getDeleted().filter(item => item.reservationId !== id),
            { ...record, deletedAt: new Date().toISOString() }
        ]);

        writeJSON(
            KEY.history,
            readArray(KEY.history).filter(item => String(item?.reservationId) !== id)
        );

        saveReservations(remaining);
    }

    function restoreReservation(id) {
        const deleted = getDeleted();
        const item = deleted.find(entry => entry.reservationId === id);
        if (!item) return;

        const { deletedAt, ...record } = item;
        const records = loadReservations();

        if (!records.some(entry => entry.reservationId === id)) records.push(record);

        writeJSON(KEY.deleted, deleted.filter(entry => entry.reservationId !== id));
        saveReservations(records);
    }

    function daysLeft(item) {
        const expires = new Date(item.deletedAt).getTime() + RETENTION_DAYS * DAY_MS;
        return Math.max(0, Math.ceil((expires - Date.now()) / DAY_MS));
    }


    /* =====================================================
       6. QUERIES
    ===================================================== */

    function sortRecords(records) {
        return records.sort((a, b) => {
            const orderA = STATUS_ORDER[getStatus(a)] ?? 99;
            const orderB = STATUS_ORDER[getStatus(b)] ?? 99;

            if (orderA !== orderB) return orderA - orderB;

            const dateA = new Date(getReservedDate(a)).getTime() || 0;
            const dateB = new Date(getReservedDate(b)).getTime() || 0;

            return dateB - dateA;
        });
    }

    function matchesDate(record, filter) {
        if (!filter) return true;

        const date = parseDate(getReservedDate(record));
        if (!date) return false;

        const day = startOfDay(date);
        const today = startOfToday();

        if (filter === "today") return day.getTime() === today.getTime();

        if (filter === "week") {
            const weekStart = new Date(today);
            weekStart.setDate(today.getDate() - today.getDay());

            const weekEnd = new Date(weekStart);
            weekEnd.setDate(weekStart.getDate() + 7);

            return day >= weekStart && day < weekEnd;
        }

        if (filter === "month") {
            return day.getMonth() === today.getMonth() &&
                day.getFullYear() === today.getFullYear();
        }

        return true;
    }

    function matchesSearch(record, search) {
        if (!search) return true;

        return [
            record.reservationId,
            getStudentName(record),
            getStudentId(record),
            getProduct(record),
            getCategory(record),
            getSize(record),
            getStatus(record),
            describePickup(record).label
        ].join(" ").toLowerCase().includes(search);
    }


    /* =====================================================
       7. RENDERING
    ===================================================== */

    function renderAnalytics(records) {
        const count = (...statuses) =>
            records.filter(record => statuses.includes(getStatus(record))).length;

        const values = {
            totalReservations: records.length,
            pendingReservations: count(STATUS.PENDING),
            approvedReservations: count(STATUS.APPROVED, STATUS.READY),
            completedReservations: count(STATUS.COMPLETED),
            cancelledReservations: count(STATUS.CANCELLED, STATUS.REJECTED)
        };

        Object.entries(values).forEach(([id, value]) => {
            const element = $(id);
            if (element) element.textContent = String(value);
        });
    }

    function actionButton(action, id, icon, label, extraClass = "", disabled = false) {
        return `
            <button type="button" class="action-button ${action} ${extraClass}"
                data-action="${action}" data-id="${id}"
                title="${label}" aria-label="${label}"
                ${disabled ? "disabled" : ""}>
                <i class="fa-solid ${icon}"></i>
            </button>
        `;
    }

    function actionsFor(record, deleted) {
        const id = escapeHTML(record.reservationId);
        const view = actionButton("view", id, "fa-eye", "View details");

        if (deleted) {
            return view + actionButton("restore", id, "fa-rotate-left", "Restore reservation", "approve");
        }

        switch (getStatus(record)) {
            case STATUS.PENDING:
                return view +
                    actionButton(
                        "pickup", id, "fa-calendar-day",
                        "Approve the reservation first to set a pickup date",
                        "", true
                    ) +
                    actionButton("approve", id, "fa-check", "Approve reservation") +
                    actionButton("reject", id, "fa-xmark", "Reject reservation");

            case STATUS.APPROVED:
                return view +
                    actionButton("pickup", id, "fa-calendar-day", "Set pickup date") +
                    actionButton("ready", id, "fa-box", "Mark as ready for pickup") +
                    actionButton("cancel", id, "fa-ban", "Cancel reservation", "reject");

            case STATUS.READY:
                return view +
                    actionButton("pickup", id, "fa-calendar-day", "Edit pickup date") +
                    actionButton("complete", id, "fa-circle-check", "Mark as completed") +
                    actionButton("cancel", id, "fa-ban", "Cancel reservation", "reject");

            default:
                return view + actionButton("delete", id, "fa-trash", "Delete reservation");
        }
    }

    function rowTemplate(record, deleted = false) {
        const id = escapeHTML(record.reservationId);
        const status = getStatus(record);
        const studentId = getStudentId(record);
        const pickup = describePickup(record);

        const retention = deleted
            ? `<small class="retention-note">Removed in ${pluralize(daysLeft(record), "day")}</small>`
            : "";

        return `
            <tr data-id="${id}">
                <td><strong>${id}</strong></td>

                <td>
                    ${escapeHTML(getStudentName(record) || "Student")}
                    ${studentId ? `<br><small>${escapeHTML(studentId)}</small>` : ""}
                </td>

                <td>
                    ${escapeHTML(getProduct(record))}
                    <br><small>${escapeHTML(getCategory(record))} · Size ${escapeHTML(getSize(record))}</small>
                </td>

                <td>${getQuantity(record)}</td>

                <td>${escapeHTML(formatDate(getReservedDate(record)))}</td>

                <td class="pickup-cell">
                    <strong class="${pickup.tone}">${escapeHTML(pickup.label)}</strong>
                    ${pickup.hint
                        ? `<small class="pickup-hint ${pickup.tone}">${escapeHTML(pickup.hint)}</small>`
                        : ""}
                </td>

                <td>
                    <span class="status-badge ${STATUS_CLASS[status]}">${escapeHTML(status)}</span>
                    ${retention}
                </td>

                <td><div class="action-buttons">${actionsFor(record, deleted)}</div></td>
            </tr>
        `;
    }

    function emptyRow(message) {
        return `
            <tr>
                <td colspan="8" class="empty-table">
                    <i class="fa-solid fa-calendar-xmark"></i>
                    <strong>No reservations found</strong>
                    <span>${escapeHTML(message)}</span>
                </td>
            </tr>
        `;
    }

    function render() {
        const body = $("reservationTableBody");
        if (!body) return;

        const active = loadReservations();
        const deleted = getDeleted();

        renderAnalytics(active);

        const search = ($("reservationSearch")?.value || "").trim().toLowerCase();
        const statusFilter = $("statusFilter")?.value || "";
        const dateFilter = $("dateFilter")?.value || "";
        const showingDeleted = statusFilter === DELETED_FILTER;

        let records = showingDeleted ? deleted.slice() : active.slice();

        if (statusFilter && !showingDeleted) {
            records = records.filter(record => getStatus(record) === statusFilter);
        }

        records = sortRecords(
            records.filter(record => matchesDate(record, dateFilter) && matchesSearch(record, search))
        );

        const hasFilters = !!(search || statusFilter || dateFilter);

        body.innerHTML = records.length
            ? records.map(record => rowTemplate(record, showingDeleted)).join("")
            : emptyRow(
                hasFilters
                    ? "Try changing your search or filters."
                    : "Student reservations will appear here when submitted."
            );

        const count = $("reservationCount");
        if (count) count.textContent = pluralize(records.length, "Reservation");

        const showing = $("showingReservations");
        if (showing) showing.textContent = `Showing ${pluralize(records.length, "reservation")}`;
    }


    /* =====================================================
       8. MODALS
    ===================================================== */

    let returnFocus = null;

    function openOverlay(overlay) {
        returnFocus = document.activeElement;
        overlay.hidden = false;
        document.body.style.overflow = "hidden";
    }

    function closeOverlay(overlay) {
        overlay.hidden = true;

        if (![$("reservationModal"), $("pickupModal")].some(item => item && !item.hidden)) {
            document.body.style.overflow = "";
        }

        returnFocus?.focus?.();
        returnFocus = null;
    }


    /* ---------- Reservation details ---------- */

    function openDetails(id) {
        const record = loadReservations().find(item => item.reservationId === id) ||
            getDeleted().find(item => item.reservationId === id);

        const container = $("reservationDetails");
        const modal = $("reservationModal");
        if (!record || !container || !modal) return;

        const pickup = describePickup(record);
        const note = getPickupNote(record);

        const row = (label, value) => `
            <div class="detail-row">
                <span>${label}</span>
                <strong>${escapeHTML(value)}</strong>
            </div>
        `;

        container.innerHTML = `
            <div class="detail-list">
                ${row("Reservation ID", record.reservationId)}
                ${row("Status", getStatus(record))}
                ${row("Student", getStudentName(record) || "—")}
                ${row("Student ID", getStudentId(record) || "—")}
                ${row("Uniform", getProduct(record))}
                ${row("Category", getCategory(record))}
                ${row("Size", getSize(record))}
                ${row("Quantity", getQuantity(record))}
                ${row("Unit Price", formatPrice(getPrice(record)))}
                ${row("Total", formatPrice(getPrice(record) * getQuantity(record)))}
                ${row("Reservation Date", formatDate(getReservedDate(record)))}
                ${row("Pickup Date", pickup.hint ? `${pickup.label} (${pickup.hint})` : pickup.label)}
                ${row("Pickup Location", PICKUP_LOCATION)}
                ${note ? row("Pickup Note", note) : ""}
                ${row("Last Updated", formatDateTime(record.updatedAt || getReservedDate(record)))}
            </div>
        `;

        openOverlay(modal);
        $("closeModal")?.focus();
    }

    function closeDetails() {
        const modal = $("reservationModal");
        if (modal) closeOverlay(modal);
    }


    /* ---------- Pickup date ----------
       pickupContext.thenStatus is set when the date is a required
       step of a status change (e.g. marking a reservation Ready). */

    let pickupContext = null;

    function showPickupError(message) {
        const error = $("pickupError");
        const input = $("pickupDateInput");
        if (!error || !input) return;

        error.textContent = message;
        error.hidden = !message;
        input.setAttribute("aria-invalid", message ? "true" : "false");
    }

    function openPickup(id, thenStatus = null) {
        const record = loadReservations().find(item => item.reservationId === id);
        const modal = $("pickupModal");

        if (!record || !modal) return;

        /* A pickup date can only be set after the reservation is approved. */
        if (![STATUS.APPROVED, STATUS.READY].includes(getStatus(record))) return;

        const hasDate = !!parseDate(record.pickupDate);

        pickupContext = { id, thenStatus, original: record.pickupDate || "" };

        $("pickupModalTitle").textContent = thenStatus
            ? "Schedule Pickup & Mark Ready"
            : hasDate ? "Edit Pickup Date" : "Set Pickup Date";

        $("savePickup").textContent = thenStatus ? "Save & mark ready" : "Save pickup date";

        $("pickupSummary").innerHTML = `
            <strong>${escapeHTML(getProduct(record))} · Size ${escapeHTML(getSize(record))} × ${getQuantity(record)}</strong>
            <span>${escapeHTML(getStudentName(record) || "Student")} · #${escapeHTML(record.reservationId)}</span>
        `;

        const dateInput = $("pickupDateInput");
        dateInput.min = toInputDate(new Date());
        dateInput.value = hasDate ? record.pickupDate : "";

        $("pickupNoteInput").value = getPickupNote(record);

        $("clearPickupDate").hidden = !hasDate || !!thenStatus;

        showPickupError("");
        openOverlay(modal);
        dateInput.focus();
    }

    function closePickup() {
        const modal = $("pickupModal");
        if (modal && !modal.hidden) closeOverlay(modal);
        pickupContext = null;
    }

    function savePickup(event) {
        event.preventDefault();
        if (!pickupContext) return;

        const value = $("pickupDateInput").value;
        const note = $("pickupNoteInput").value.trim();
        const date = parseDate(value);

        if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
            showPickupError("Please choose a pickup date.");
            return;
        }

        /* Re-saving an existing date (e.g. only editing the note) is allowed. */
        if (value !== pickupContext.original && daysFromToday(date) < 0) {
            showPickupError("The pickup date can't be in the past.");
            return;
        }

        const { id, thenStatus } = pickupContext;

        updateRecord(id, record => {
            record.pickupDate = value;
            record.pickupUpdatedAt = record.updatedAt;

            if (note) {
                record.pickupNote = note;
            } else {
                delete record.pickupNote;
            }

            if (thenStatus) applyStatus(record, thenStatus);
        });

        closePickup();
        render();
    }

    function clearPickup() {
        if (!pickupContext) return;

        const { id } = pickupContext;
        const record = loadReservations().find(item => item.reservationId === id);
        if (!record) return;

        const wasReady = getStatus(record) === STATUS.READY;

        if (wasReady && !window.confirm(
            "This reservation is marked Ready for Pickup. Clearing the date will move it back to Approved. Continue?"
        )) return;

        updateRecord(id, item => {
            delete item.pickupDate;
            delete item.pickupNote;
            delete item.pickupUpdatedAt;

            if (wasReady) applyStatus(item, STATUS.APPROVED);
        });

        closePickup();
        render();
    }


    /* =====================================================
       9. ACTIONS
    ===================================================== */

    function findRecord(id) {
        return loadReservations().find(item => item.reservationId === id) || null;
    }

    function handleAction(action, id) {
        const record = findRecord(id);

        switch (action) {
            case "view":
                openDetails(id);
                return;

            case "pickup":
                openPickup(id);
                return;

            case "approve": {
                const stock = record ? checkStock(record) : null;

                if (stock && stock.found && !stock.enough) {
                    window.alert(
                        `Not enough stock to approve this reservation.\n\n` +
                        `${stock.name}${stock.size ? ` (size ${stock.size})` : ""}: ${stock.available} in stock, ` +
                        `${stock.quantity} reserved.`
                    );
                    return;
                }

                if (stock && !stock.found && !window.confirm(
                    "This uniform or size can't be found in the inventory, so its stock won't be updated. Approve anyway?"
                )) return;

                setStatus(id, STATUS.APPROVED);
                break;
            }

            case "ready":
                /* A reservation can't be ready for pickup without a pickup date. */
                if (record && !parseDate(record.pickupDate)) {
                    openPickup(id, STATUS.READY);
                    return;
                }

                setStatus(id, STATUS.READY);
                break;

            case "complete":
                if (!window.confirm("Mark this reservation as completed (picked up)?")) return;
                setStatus(id, STATUS.COMPLETED);
                break;

            case "reject":
                if (!window.confirm("Reject this reservation? The student will see it as cancelled.")) return;
                setStatus(id, STATUS.REJECTED);
                break;

            case "cancel":
                if (!window.confirm("Cancel this reservation?")) return;
                setStatus(id, STATUS.CANCELLED);
                break;

            case "delete":
                if (!window.confirm(
                    `Delete this reservation? It stays in Recently Deleted for ${RETENTION_DAYS} days.`
                )) return;
                deleteReservation(id);
                break;

            case "restore":
                restoreReservation(id);
                break;

            default:
                return;
        }

        render();
    }


    /* =====================================================
       10. INIT
    ===================================================== */

    function init() {
        const body = $("reservationTableBody");
        if (!body) return;

        render();

        body.addEventListener("click", event => {
            const button = event.target.closest("[data-action]");
            if (button) handleAction(button.dataset.action, button.dataset.id);
        });

        $("reservationSearch")?.addEventListener("input", render);
        $("statusFilter")?.addEventListener("change", render);
        $("dateFilter")?.addEventListener("change", render);

        /* Details modal */
        $("closeModal")?.addEventListener("click", closeDetails);
        $("closeDetails")?.addEventListener("click", closeDetails);

        $("reservationModal")?.addEventListener("click", event => {
            if (event.target === event.currentTarget) closeDetails();
        });

        /* Pickup modal */
        $("pickupForm")?.addEventListener("submit", savePickup);
        $("closePickupModal")?.addEventListener("click", closePickup);
        $("cancelPickup")?.addEventListener("click", closePickup);
        $("clearPickupDate")?.addEventListener("click", clearPickup);
        $("pickupDateInput")?.addEventListener("input", () => showPickupError(""));

        $("pickupModal")?.addEventListener("click", event => {
            if (event.target === event.currentTarget) closePickup();
        });

        document.addEventListener("keydown", event => {
            if (event.key !== "Escape") return;

            if ($("pickupModal") && !$("pickupModal").hidden) closePickup();
            else if ($("reservationModal") && !$("reservationModal").hidden) closeDetails();
        });

        /* Keep the table current when the student page changes data. */
        window.addEventListener("storage", event => {
            if (!event.key || Object.values(KEY).includes(event.key)) render();
        });

        document.addEventListener("visibilitychange", () => {
            if (document.visibilityState === "visible") render();
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", init);
    } else {
        init();
    }
})();