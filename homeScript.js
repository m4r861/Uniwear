/* =========================================================
   UNIWEAR HOME PAGE
   File: homeScript.js

   Powers:
   - "Available Uniforms": shows the uniforms the admin featured
     (the star button in the admin dashboard's Uniform list)
   - Category counts in "Shop by Category"
   - Dark mode toggle and profile dropdown
   Data source: localStorage (prototype)
   ========================================================= */

(() => {
  "use strict";

  /* =========================================================
     1. CONFIGURATION
     ========================================================= */

  /* Same keys, same order as adminDashboardScript.js. */
  const PRODUCT_KEYS = [
    "uniwearProducts",
    "products",
    "productList",
    "uniformProducts"
  ];

  /* Same keys, same order as adminDashboardScript.js. */
  const RESERVATION_KEYS = [
    "uniwearReservations",
    "uniwearReservation",
    "uniwearReservationHistory"
  ];

  /* Shared with uniformScript.js so Uniform-page and Home-page
     reservations never get the same number. */
  const COUNTER_KEY = "uniwearReservationCounter";
  const DELETED_RESERVATIONS_KEY = "uniwearDeletedReservations";

  /* "uniwearStudent" is the key the Uniform page reads, so it comes first. */
  const STUDENT_KEYS = ["uniwearStudent", "uniwearCurrentStudent", "currentStudent", "loggedInStudent", "student"];
  const SESSION_KEYS = [...STUDENT_KEYS, "uniwearLoggedIn", "isLoggedIn"];
  const LOGIN_PAGE = "Login.html"; // change if your login page has another name

  const LOW_STOCK_LIMIT = 5;
  const FEATURED_LIMIT = 10;
  const SIZES = ["S", "M", "L", "XL"];

  /* Categories sold without sizes: no size guide button, no size buttons. */
  const NO_SIZE_CATEGORIES = [
    "headwear", "head wear", "headgear", "hat", "hats", "cap", "caps",
    "accessories", "accessory"
  ];

  /* Default size guide. A product can override it with its own
     `sizeChart: [{ size, height, weight }, ...]` field. */
  const DEFAULT_SIZE_CHART = [
    { size: "XS", height: "4'11\"–5'2\"", weight: "40–45" },
    { size: "S",  height: "5'1\"–5'4\"",  weight: "45–52" },
    { size: "M",  height: "5'3\"–5'6\"",  weight: "56–65" },
    { size: "L",  height: "5'5\"–5'8\"",  weight: "58–65" },
    { size: "XL", height: "5'7\"–5'9\"",  weight: "65–72" }
  ];

  /* =========================================================
     2. HELPERS
     ========================================================= */

  const $ = (selector) => document.querySelector(selector);
  const $$ = (selector) => document.querySelectorAll(selector);

  const ESCAPE_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const escapeHTML = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ESCAPE_MAP[char]);

  const getNumber = (value) => {
    const number = Number(String(value ?? 0).replace(/[₱,\s]/g, ""));
    return Number.isFinite(number) ? number : 0;
  };

  const getPath = (source, path) =>
    path.split(".").reduce((value, key) => value?.[key], source);

  const pick = (source, paths, fallback = "") => {
    for (const path of paths) {
      const value = getPath(source, path);
      if (value) return value;
    }
    return fallback;
  };

  const pickDefined = (source, paths, fallback) => {
    for (const path of paths) {
      const value = getPath(source, path);
      if (value !== undefined && value !== null) return value;
    }
    return fallback;
  };

  const formatPrice = (value) =>
    "₱" + getNumber(value).toLocaleString("en-PH", { minimumFractionDigits: 2 });

  /* =========================================================
     3. STORAGE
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

  /* First non-empty collection, exactly like the admin dashboard. */
  function getProducts() {
    for (const key of PRODUCT_KEYS) {
      const records = readStorage(key);
      if (records.length > 0) return records;
    }
    return [];
  }

  /* =========================================================
     4. PRODUCT HELPERS (mirrors the admin dashboard)
     ========================================================= */

  function getProductSizeStock(product, size) {
    const stock = pick(product, ["stock", "stocks", "sizeStock", "sizes"], {});

    if (Array.isArray(stock)) {
      const match = stock.find((item) => String(item?.size || "").toUpperCase() === size);
      return getNumber(pickDefined(match, ["quantity", "stock", "available"]));
    }

    if (typeof stock === "object") {
      const value = stock[size] ?? stock[size.toLowerCase()];

      if (value && typeof value === "object") {
        return getNumber(pickDefined(value, ["quantity", "stock", "available"]));
      }
      if (value !== undefined) return getNumber(value);
    }

    return 0;
  }

  function getProductTotalStock(product) {
    const direct = pickDefined(product, [
      "totalStock",
      "totalQuantity",
      "quantity",
      "stockQuantity"
    ]);

    if (direct !== undefined) return getNumber(direct);

    return SIZES.reduce((total, size) => total + getProductSizeStock(product, size), 0);
  }

  const isSizeless = (product) =>
    NO_SIZE_CATEGORIES.includes(
      String(pick(product, ["category"], "")).trim().toLowerCase().replace(/[_-]+/g, " ")
    );

  const getRecordId = (product) =>
    String(pickDefined(product, ["id", "productId"], ""));

  const getProductName = (product) =>
    pick(product, ["name", "productName", "uniformName", "title"], "Unnamed Uniform");

  const getProductImage = (product) => pick(product, ["image", "imageUrl"]);

  /* =========================================================
     5. FEATURED UNIFORMS ("Available Uniforms")
     ========================================================= */

  /* Featured by the admin, and still in stock. */
  function getFeaturedProducts() {
    return getProducts()
      .filter((product) => product?.featured === true)
      .filter((product) => getProductTotalStock(product) > 0)
      .sort((a, b) => {
        /* Most recently featured first. */
        const dateA = Date.parse(a.featuredAt) || 0;
        const dateB = Date.parse(b.featuredAt) || 0;
        return dateB - dateA;
      })
      .slice(0, FEATURED_LIMIT);
  }

  function renderFeaturedCard(product) {
    const id = getRecordId(product);
    const name = getProductName(product);
    const image = getProductImage(product);
    const category = pick(product, ["category"], "Uniform");
    const gender = pick(product, ["gender"]);
    const price = pickDefined(product, ["price", "unitPrice"]);
    const total = getProductTotalStock(product);
    const lowStock = total <= LOW_STOCK_LIMIT;
    const sizeless = isSizeless(product);

    const sizeButtons = sizeless ? "" : SIZES.map((size) => {
      const available = getProductSizeStock(product, size) > 0;
      return `
        <button type="button" data-size="${size}"
          ${available ? "" : "disabled"}
          title="${available ? `Size ${size}` : `Size ${size} is out of stock`}">
          ${size}
        </button>`;
    }).join("");

    return `
      <article class="product-card featured-card${sizeless ? " no-size" : ""}" data-id="${escapeHTML(id)}">
        <div class="product-image">
          ${image
            ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(name)}" loading="lazy">`
            : `<i class="fa-solid fa-shirt product-image-fallback"></i>`}
        </div>

        <div class="product-info">
          <h3 class="product-name">${escapeHTML(name)}</h3>
          <div class="product-meta">${escapeHTML([category, gender].filter(Boolean).join(" • "))}</div>
          ${price !== undefined && getNumber(price) > 0
            ? `<div class="product-price">${formatPrice(price)}</div>` : ""}

          <div class="product-stock-row">
            <div class="product-stock${lowStock ? " low-stock" : ""}">Stock (${total})</div>
            ${sizeless ? "" : `<button type="button" class="size-guide-btn"
              aria-haspopup="dialog" aria-label="View size guide for ${escapeHTML(name)}">Size</button>`}
          </div>

          ${sizeless ? "" : `<div class="sizes">${sizeButtons}</div>`}

          <button type="button" class="reserve-btn">Reserve</button>
        </div>
      </article>`;
  }

  function renderFeaturedUniforms() {
    const grid = $("#featuredUniformsGrid");
    if (!grid) return;

    const featured = getFeaturedProducts();

    if (featured.length === 0) {
      grid.innerHTML = `
        <div class="uniform-empty-state">
          <i class="fa-solid fa-shirt"></i>
          <p>No featured uniforms yet. Please check back soon.</p>
        </div>`;
      return;
    }

    grid.innerHTML = featured.map(renderFeaturedCard).join("");
  }

  /* =========================================================
     5b. SIZE GUIDE MODAL
     ========================================================= */

  let sizeGuideModal = null;
  let lastFocused = null;

  function ensureSizeGuideModal() {
    if (sizeGuideModal) return sizeGuideModal;

    sizeGuideModal = document.createElement("div");
    sizeGuideModal.className = "size-guide-overlay";
    sizeGuideModal.hidden = true;
    sizeGuideModal.innerHTML = `
      <div class="size-guide-dialog" role="dialog" aria-modal="true" aria-labelledby="sizeGuideTitle">
        <button type="button" class="size-guide-close" aria-label="Close size guide">
          <i class="fa-solid fa-xmark"></i>
        </button>

        <h2 id="sizeGuideTitle">Uniform Size Guide</h2>

        <div class="size-guide-product">
          <div class="size-guide-product-image"></div>
          <div>
            <h3 class="size-guide-product-name"></h3>
            <span class="size-guide-product-category"></span>
            <p>Use the measurements below as a guide when choosing your uniform size.</p>
          </div>
        </div>

        <h3 class="size-guide-subtitle">Recommended Size Chart</h3>
        <p class="size-guide-help">Compare your height and weight with the chart below.</p>

        <div class="size-guide-table-wrap">
          <table class="size-guide-table">
            <thead>
              <tr>
                <th rowspan="2">Size</th>
                <th>Height</th>
                <th>Weight</th>
              </tr>
              <tr>
                <th>ft / in</th>
                <th>kg</th>
              </tr>
            </thead>
            <tbody></tbody>
          </table>
        </div>

        <p class="size-guide-note">
          <strong>Important:</strong> These measurements are general size recommendations.
          Actual uniform fit may vary depending on the design, fabric, and body proportions.
          If you are between sizes, consider choosing the larger size for a more comfortable fit.
        </p>
      </div>
    `;

    document.body.appendChild(sizeGuideModal);

    sizeGuideModal.addEventListener("click", (event) => {
      if (event.target === sizeGuideModal || event.target.closest(".size-guide-close")) {
        closeSizeGuide();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !sizeGuideModal.hidden) closeSizeGuide();
    });

    return sizeGuideModal;
  }

  function openSizeGuide(product) {
    const modal = ensureSizeGuideModal();
    const image = getProductImage(product);
    const chart = Array.isArray(product.sizeChart) && product.sizeChart.length
      ? product.sizeChart
      : DEFAULT_SIZE_CHART;

    modal.querySelector(".size-guide-product-image").innerHTML = image
      ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(getProductName(product))}">`
      : `<i class="fa-solid fa-shirt"></i>`;
    modal.querySelector(".size-guide-product-name").textContent = getProductName(product);
    modal.querySelector(".size-guide-product-category").textContent =
      pick(product, ["category"], "Uniform");

    modal.querySelector("tbody").innerHTML = chart.map((row) => `
      <tr>
        <td>${escapeHTML(row.size)}</td>
        <td>${escapeHTML(row.height)}</td>
        <td>${escapeHTML(row.weight)}</td>
      </tr>
    `).join("");

    lastFocused = document.activeElement;
    modal.hidden = false;
    document.body.classList.add("size-guide-open");
    modal.querySelector(".size-guide-close").focus();
  }

  function closeSizeGuide() {
    if (!sizeGuideModal) return;
    sizeGuideModal.hidden = true;
    document.body.classList.remove("size-guide-open");
    lastFocused?.focus?.();
  }

  /* Size selection + Reserve inside the grid. */
  function setupFeaturedGrid() {
    const grid = $("#featuredUniformsGrid");
    if (!grid) return;

    grid.addEventListener("click", (event) => {
      const guideButton = event.target.closest(".size-guide-btn");
      if (guideButton) {
        const id = guideButton.closest(".featured-card").dataset.id;
        const product = getProducts().find((item) => getRecordId(item) === id);
        if (product) openSizeGuide(product);
        return;
      }

      const sizeButton = event.target.closest(".sizes button");
      if (sizeButton && !sizeButton.disabled) {
        sizeButton.closest(".sizes")
          .querySelectorAll("button")
          .forEach((button) => button.classList.toggle("active", button === sizeButton));
        return;
      }

      const reserveButton = event.target.closest(".reserve-btn");
      if (!reserveButton) return;

      const card = reserveButton.closest(".featured-card");

      const product = getProducts().find((item) => getRecordId(item) === card.dataset.id);
      if (!product) {
        showToast("This uniform is no longer available.", "error");
        refreshHome();
        return;
      }

      /* Headwear and accessories have no sizes, so nothing to select. */
      const sizeless = isSizeless(product);
      const size = sizeless ? "" : card.querySelector(".sizes button.active")?.dataset.size;

      if (!sizeless && !size) {
        card.querySelector(".sizes").animate(
          [{ transform: "translateX(0)" }, { transform: "translateX(-4px)" },
           { transform: "translateX(4px)" }, { transform: "translateX(0)" }],
          { duration: 250 }
        );
        showToast("Please select a size first.", "error");
        return;
      }

      const result = addToReservation(product, size);

      if (result.ok) {
        reserveButton.classList.add("reserve-clicked");
        setTimeout(() => reserveButton.classList.remove("reserve-clicked"), 450);
        card.querySelectorAll(".sizes button").forEach((button) => button.classList.remove("active"));
      }

      showToast(result.message, result.ok ? "success" : "error");
    });
  }

  /* =========================================================
     5c. ADD TO RESERVATION (stays on the home page)
     ========================================================= */

  /* Same lookup as the admin dashboard so both sides use the same list. */
  function findReservationSource() {
    for (const key of RESERVATION_KEYS) {
      const records = readStorage(key);
      if (records.length > 0) return { key, records };
    }
    return { key: RESERVATION_KEYS[0], records: [] };
  }

  const isActiveReservation = (reservation) =>
    !reservation.deletedAt &&
    /pending/i.test(String(reservation.status || "Pending"));

  /* Next reference: id "UNI-0005", shown by Reservation Management as
     "UW--0005" (its own "UW-" + last 5 characters of the id rule).
     Numbers only, one counter for the whole system. */
  function nextReservationReference() {
    let counter = Math.floor(getNumber(localStorage.getItem(COUNTER_KEY)));

    const inspect = (value, pattern) => {
      const match = String(value ?? "").match(pattern);
      if (match) counter = Math.max(counter, Number(match[1]));
    };

    [...RESERVATION_KEYS, DELETED_RESERVATIONS_KEY].forEach((key) => {
      readStorage(key).forEach((item) => {
        inspect(item?.id, /^UNI-(\d+)$/i);
        inspect(item?.reservationId, /^UW--(\d+)$/);
      });
    });

    const next = counter + 1;

    try {
      localStorage.setItem(COUNTER_KEY, String(next));
    } catch (error) {
      console.warn("Could not save the reservation counter:", error);
    }

    const id = `UNI-${String(next).padStart(4, "0")}`;
    return { id, reservationId: "UW-" + id.slice(-5) };
  }

  function addToReservation(product, size) {
    const productId = getRecordId(product);
    const name = getProductName(product);
    const sizeless = isSizeless(product);

    /* Sized items check their own size; sizeless items check total stock. */
    const sizeStock = sizeless
      ? getProductTotalStock(product)
      : getProductSizeStock(product, size);

    if (sizeStock <= 0) {
      return {
        ok: false,
        message: sizeless
          ? `${name} is out of stock.`
          : `Size ${size} of ${name} is out of stock.`
      };
    }

    const student = getStudent();
    const studentId = student
      ? String(pick(student, ["studentId", "studentID", "idNumber", "id"]))
      : "";
    const studentName = student
      ? pick(student, ["fullName", "name", "studentName"]) ||
        [student.firstName, student.lastName].filter(Boolean).join(" ")
      : "";

    const { key, records } = findReservationSource();

    /* Same student + same uniform + same size, still pending: add one more. */
    const existing = records.find((reservation) =>
      isActiveReservation(reservation) &&
      String(reservation.productId) === productId &&
      String(reservation.size ?? "") === size &&
      String(reservation.studentId || "") === studentId
    );

    let updated;

    if (existing) {
      const current = getNumber(existing.quantity) || 1;

      if (current >= sizeStock) {
        return {
          ok: false,
          message: `You already reserved all available ${sizeless ? "" : size + " "}stock for ${name}.`
        };
      }

      updated = records.map((reservation) =>
        reservation === existing
          ? { ...reservation, quantity: current + 1 }
          : reservation
      );
    } else {
      const now = new Date().toISOString();
      const reference = nextReservationReference();

      updated = [
        ...records,
        {
          id: reference.id,
          reservationId: reference.reservationId,
          productId,
          product: name,
          productName: name,
          category: pick(product, ["category"]),
          gender: pick(product, ["gender"]),
          price: getNumber(pickDefined(product, ["price", "unitPrice"], 0)),
          size,
          quantity: 1,
          studentId,
          studentName,
          studentEmail: student ? pick(student, ["email", "emailAddress"]) : "",
          status: "Pending",
          date: now,
          createdAt: now
        }
      ];
    }

    try {
      localStorage.setItem(key, JSON.stringify(updated));
    } catch (error) {
      console.error("Unable to save reservation:", error);
      return { ok: false, message: "Could not save the reservation. Browser storage may be full." };
    }

    window.dispatchEvent(new CustomEvent("reservationsUpdated"));
    return {
      ok: true,
      message: sizeless
        ? `${name} was added to your reservation.`
        : `${name} (size ${size}) was added to your reservation.`
    };
  }

  /* =========================================================
     5d. TOAST
     ========================================================= */

  let toastTimer = null;

  function showToast(message, type = "success") {
    let toast = $("#uniwearToast");

    if (!toast) {
      toast = document.createElement("div");
      toast.id = "uniwearToast";
      toast.setAttribute("role", "status");
      document.body.appendChild(toast);
    }

    toast.textContent = message;
    toast.className = `uniwear-toast ${type} show`;

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove("show"), 3000);
  }

  /* =========================================================
     6. CATEGORY COUNTS
     ========================================================= */

  /* Same aliases as uniformScript.js, so "Top", "Shirt" and "Tops"
     all count toward the Tops card. */
  const CATEGORY_ALIASES = {
    top: "tops", tops: "tops", shirt: "tops", shirts: "tops",
    "t shirt": "tops", "t shirts": "tops", blouse: "tops", blouses: "tops",
    polo: "tops", polos: "tops", upper: "tops", "upper wear": "tops", upperwear: "tops",
    bottom: "bottoms", bottoms: "bottoms", pants: "bottoms", trousers: "bottoms",
    shorts: "bottoms", skirt: "bottoms", skirts: "bottoms",
    lower: "bottoms", "lower wear": "bottoms", lowerwear: "bottoms",
    outerwear: "outerwear", "outer wear": "outerwear", jacket: "outerwear",
    jackets: "outerwear", blazer: "outerwear", blazers: "outerwear",
    coat: "outerwear", coats: "outerwear",
    headwear: "headwear", "head wear": "headwear", headgear: "headwear",
    hat: "headwear", hats: "headwear", cap: "headwear", caps: "headwear",
    accessory: "accessories", accessories: "accessories", bag: "accessories",
    bags: "accessories", belt: "accessories", belts: "accessories",
    tie: "accessories", ties: "accessories"
  };

  function normalizeCategoryKey(value) {
    const text = String(value ?? "").trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
    return CATEGORY_ALIASES[text] || text;
  }

  /* true  = count only products that still have stock
     false = count every product the Uniform page lists for that category */
  const COUNT_IN_STOCK_ONLY = false;

  function renderCategoryCounts() {
    const products = getProducts().filter(
      (product) => !COUNT_IN_STOCK_ONLY || getProductTotalStock(product) > 0
    );

    $$("[data-category-count]").forEach((element) => {
      const category = normalizeCategoryKey(element.dataset.categoryCount);
      const count = products.filter(
        (product) =>
          normalizeCategoryKey(
            pick(product, ["category", "productCategory", "uniformCategory", "type"])
          ) === category
      ).length;

      element.textContent = count > 0
        ? `${count} ${count === 1 ? "item" : "items"}`
        : "Browse collection";
    });
  }

  /* =========================================================
     7. DARK MODE
     ========================================================= */

  function setupDarkMode() {
    const toggle = $("#darkModeToggle");
    if (!toggle) return;

    toggle.checked = document.documentElement.classList.contains("dark-mode");

    toggle.addEventListener("change", () => {
      document.documentElement.classList.toggle("dark-mode", toggle.checked);
      try {
        localStorage.setItem("uniwear-dark-mode", String(toggle.checked));
        localStorage.setItem("uniwearDarkMode", String(toggle.checked));
      } catch (error) {
        /* Theme still changes for this visit. */
      }
    });
  }

  /* =========================================================
     8. PROFILE DROPDOWN
     ========================================================= */

  function getStudent() {
    for (const key of STUDENT_KEYS) {
      try {
        const data = JSON.parse(localStorage.getItem(key) || "null");
        if (data && typeof data === "object" && !Array.isArray(data)) return data;
      } catch (error) { /* try next key */ }
    }
    return null;
  }

  function setupProfileDropdown() {
    const button = $("#headerProfileButton");
    const dropdown = $("#profileDropdown");
    if (!button || !dropdown) return;

    const nameElement = $("#headerStudentName");
    const emailElement = $("#headerStudentEmail");

    function showStudent() {
      const student = getStudent();
      const name = student
        ? pick(student, ["fullName", "name", "studentName", "username", "userName"]) ||
          [student.firstName, student.lastName].filter(Boolean).join(" ")
        : "";
      const email = student ? pick(student, ["email", "emailAddress", "studentEmail"]) : "";

      if (nameElement) nameElement.textContent = name || "Student";
      if (emailElement) emailElement.textContent = email;
    }

    showStudent();
    window.addEventListener("storage", showStudent);
    window.addEventListener("focus", showStudent);
    window.addEventListener("pageshow", showStudent);

    const setOpen = (open) => {
      dropdown.classList.toggle("show", open);
      button.setAttribute("aria-expanded", String(open));
    };

    button.addEventListener("click", (event) => {
      event.stopPropagation();
      setOpen(!dropdown.classList.contains("show"));
    });

    document.addEventListener("click", (event) => {
      if (!dropdown.contains(event.target)) setOpen(false);
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") setOpen(false);
    });

    $("#logoutButton")?.addEventListener("click", () => {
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
     9. REFRESH + INITIALIZATION
     ========================================================= */

  function refreshHome() {
    renderFeaturedUniforms();
    renderCategoryCounts();
  }

  function initializeHome() {
    setupDarkMode();
    setupProfileDropdown();
    setupFeaturedGrid();
    refreshHome();

    /* Updates when the admin features something in another tab. */
    window.addEventListener("storage", (event) => {
      if (event.key === null || PRODUCT_KEYS.includes(event.key)) refreshHome();
    });
    window.addEventListener("uniwearDataUpdated", refreshHome);
    window.addEventListener("focus", refreshHome);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeHome, { once: true });
  } else {
    initializeHome();
  }
})();