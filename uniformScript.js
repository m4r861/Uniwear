document.addEventListener("DOMContentLoaded", () => {
  "use strict";

  /* =========================================================
     ELEMENTS AND CONSTANTS
     ========================================================= */

  const $ = (selector, parent = document) => parent.querySelector(selector);

  const $$ = (selector, parent = document) =>
    Array.from(parent.querySelectorAll(selector));

  const productGrid = $("#productGrid");
  const sidebarSearch = $("#sidebarSearch");
  const topSearch = $(".search-box input");
  const clearFilterBtn = $("#clearFilter");
  const sortProducts = $("#sortProducts");
  const resultCount = $("#resultCount");
  const totalCount = $("#totalcount");
  const darkModeToggle = $("#darkModeToggle") || $(".switch input");
  const availNowBtn = $("#availNow");
  const gridView = $("#gridView");

  const RESERVATION_KEY = "uniwearReservations";
  const SINGLE_RESERVATION_KEY = "uniwearReservation";
  const RESERVATION_COUNTER_KEY = "uniwearReservationCounter";
  const DARK_MODE_KEY = "uniwear-dark-mode";
  const LEGACY_DARK_MODE_KEY = "uniwearDarkMode";

  /* Same keys, in the same fallback order, as adminDashboardScript.js
     and uniformManagementScript.js. */
  const PRODUCT_KEYS = [
    "uniwearProducts",
    "products",
    "productList",
    "uniformProducts",
  ];

  const SYNC_DELAY = 120;

  const PRODUCTS_PER_PAGE = 32;
  const DEFAULT_SORT = "featured";

  const DEFAULT_PROGRAMS = [
    "Information & Communication Technology",
    "Business & Management",
    "Hospitality Management",
    "Tourism Management",
    "Arts & Science",
    "Faculty Attire",
    "Others",
  ];

  const DEFAULT_CATEGORIES = [
    "Tops",
    "Bottoms",
    "Outerwear",
    "Headwear",
    "Accessories",
  ];
  const DEFAULT_GENDERS = ["Male", "Female", "Unisex"];
  const DEFAULT_SIZES = ["S", "M", "L", "XL"];

  /* Categories that are sold without sizes: their cards show no size
     guide button and no size buttons. */
  const NO_SIZE_CATEGORIES = ["Headwear", "Accessories"];

  const SIZE_GUIDE = [
    { size: "XS", heightFt: "4'11\"–5'2\"", weightKg: "40–45" },
    { size: "S", heightFt: "5'1\"–5'4\"", weightKg: "45–52" },
    { size: "M", heightFt: "5'3\"–5'6\"", weightKg: "56–65" },
    { size: "L", heightFt: "5'5\"–5'8\"", weightKg: "58–65" },
    { size: "XL", heightFt: "5'7\"–5'9\"", weightKg: "65–72" },
  ];

  let products = [];
  let currentPage = 1;
  let sortMode = DEFAULT_SORT;
  let availableNowOnly = false;

  /* Snapshot of the inventory last rendered, used to skip no-op syncs. */
  let inventorySignature = null;
  let syncTimer = null;

  /* =========================================================
     GENERAL HELPERS
     ========================================================= */

  function normalizeText(value) {
    return String(value ?? "")
      .trim()
      .toLowerCase();
  }

  function escapeHTML(value) {
    return String(value ?? "").replace(
      /[&<>"']/g,
      (character) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[character],
    );
  }

  function formatPrice(value) {
    return Number(value || 0).toLocaleString("en-PH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }

  function isQuotaError(error) {
    return (
      error?.name === "QuotaExceededError" ||
      error?.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
      error?.code === 22 ||
      error?.code === 1014
    );
  }

  function uniqueValues(values) {
    const seen = new Set();

    return values.filter((value) => {
      const normalized = normalizeText(value);

      if (!normalized || seen.has(normalized)) {
        return false;
      }

      seen.add(normalized);
      return true;
    });
  }

  function getFirstValue(object, keys, fallback = "") {
    for (const key of keys) {
      const value = object?.[key];

      if (
        value !== undefined &&
        value !== null &&
        String(value).trim() !== ""
      ) {
        return value;
      }
    }

    return fallback;
  }

  /* =========================================================
     CATEGORY, GENDER, SIZE AND PROGRAM NORMALIZATION
     ========================================================= */

  const CATEGORY_ALIASES = {
    top: "Tops",
    tops: "Tops",
    shirt: "Tops",
    shirts: "Tops",
    "t shirt": "Tops",
    "t shirts": "Tops",
    "t-shirt": "Tops",
    "t-shirts": "Tops",
    blouse: "Tops",
    blouses: "Tops",
    polo: "Tops",
    polos: "Tops",
    upper: "Tops",
    "upper wear": "Tops",
    upperwear: "Tops",

    bottom: "Bottoms",
    bottoms: "Bottoms",
    pants: "Bottoms",
    trousers: "Bottoms",
    shorts: "Bottoms",
    skirt: "Bottoms",
    skirts: "Bottoms",
    lower: "Bottoms",
    "lower wear": "Bottoms",
    lowerwear: "Bottoms",

    outerwear: "Outerwear",
    "outer wear": "Outerwear",
    jacket: "Outerwear",
    jackets: "Outerwear",
    blazer: "Outerwear",
    blazers: "Outerwear",
    coat: "Outerwear",
    coats: "Outerwear",

    headwear: "Headwear",
    "head wear": "Headwear",
    headgear: "Headwear",
    hat: "Headwear",
    hats: "Headwear",
    cap: "Headwear",
    caps: "Headwear",

    accessory: "Accessories",
    accessories: "Accessories",
    bag: "Accessories",
    bags: "Accessories",
    belt: "Accessories",
    belts: "Accessories",
    tie: "Accessories",
    ties: "Accessories",
  };

  function normalizeCategory(value) {
    const original = String(value ?? "")
      .trim()
      .replace(/\s+/g, " ");

    if (!original) return "Uncategorized";

    const normalized = normalizeText(original)
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    return CATEGORY_ALIASES[normalized] || original;
  }

  function normalizeGender(value) {
    const gender = normalizeText(value);

    if (["male", "men", "man", "boy", "boys"].includes(gender)) {
      return "Male";
    }

    if (["female", "women", "woman", "girl", "girls"].includes(gender)) {
      return "Female";
    }

    if (["unisex", "all"].includes(gender)) {
      return "Unisex";
    }

    return String(value ?? "").trim() || "Unspecified";
  }

  const SIZE_ALIASES = {
    S: "S",
    SMALL: "S",

    M: "M",
    MEDIUM: "M",

    L: "L",
    LARGE: "L",

    XL: "XL",
    "EXTRA LARGE": "XL",
    EXTRALARGE: "XL",

    "2XL": "XXL",
    XXXL: "XXXL",

    "NO SIZE": "No size",
    ONESIZE: "One Size",
    "ONE SIZE": "One Size",
    "ONE-SIZE": "One Size",
  };

  function normalizeSize(value) {
    const size = String(value ?? "")
      .trim()
      .toUpperCase();

    if (!size) return "";

    return SIZE_ALIASES[size] || size;
  }

  /* Display full size names in the filter sidebar. */
  function getSizeDisplayLabel(value) {
    const size = normalizeSize(value).toUpperCase();

    const labels = {
      S: "Small",
      M: "Medium",
      L: "Large",
      XL: "Extra Large",
    };

    return labels[size] || normalizeSize(value);
  }

  function normalizeProgram(value) {
    const original = String(value ?? "")
      .trim()
      .replace(/\s+/g, " ");
    if (!original) return "Unspecified";

    const normalized = normalizeText(original).replace(/\s+/g, " ");
    const known = DEFAULT_PROGRAMS.find(
      (program) => normalizeText(program) === normalized,
    );

    return known || original;
  }

  /* =========================================================
     INVENTORY STORAGE (shared with the admin pages)
     ========================================================= */

  /** First non-empty collection wins, exactly like the admin pages. */
  function loadInventoryRecords() {
    for (const key of PRODUCT_KEYS) {
      try {
        const raw = localStorage.getItem(key);
        if (!raw) continue;

        const parsed = JSON.parse(raw);

        if (Array.isArray(parsed) && parsed.length) {
          return parsed;
        }
      } catch (error) {
        console.warn(`[UNiWEAR] Invalid inventory data in "${key}".`, error);
      }
    }

    return [];
  }

  const getInventoryId = (product, index) =>
    String(product?.id ?? product?.productId ?? `inventory-${index}`);

  /* =========================================================
     INVENTORY DATA HELPERS
     ========================================================= */

  function getInventoryName(product) {
    return getFirstValue(
      product,
      ["name", "productName", "uniformName", "title"],
      "School Uniform",
    );
  }

  function getInventoryProgram(product) {
    return normalizeProgram(
      getFirstValue(
        product,
        ["program", "course", "department", "degree", "academicProgram"],
        "",
      ),
    );
  }

  function getInventoryCategory(product) {
    return normalizeCategory(
      getFirstValue(
        product,
        ["category", "productCategory", "uniformCategory", "type"],
        "",
      ),
    );
  }

  function getInventoryGender(product) {
    return normalizeGender(
      getFirstValue(
        product,
        ["gender", "productGender", "targetGender", "sex"],
        "",
      ),
    );
  }

  function getInventoryPrice(product) {
    const raw = getFirstValue(
      product,
      ["price", "unitPrice", "productPrice", "priceValue", "cost"],
      0,
    );

    const value = Number(String(raw).replace(/[₱,\s]/g, ""));
    return Number.isFinite(value) ? value : 0;
  }

  function getInventoryImage(product) {
    return getFirstValue(product, ["image", "imageUrl", "photo", "img"], "");
  }

  /** Accepts 5, "5", or { quantity | stock | available }. */
  function readQuantity(amount) {
    const raw =
      amount && typeof amount === "object"
        ? (amount.quantity ?? amount.stock ?? amount.available)
        : amount;

    const value = Number(String(raw ?? 0).replace(/,/g, ""));
    return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
  }

  function getInventoryDeclaredSizes(product) {
    const raw = getFirstValue(
      product,
      ["availableSizes", "uniformSizes", "size"],
      [],
    );

    if (Array.isArray(raw)) {
      return raw
        .map((item) =>
          typeof item === "string" || typeof item === "number"
            ? normalizeSize(item)
            : normalizeSize(item?.name || item?.size || item?.label || ""),
        )
        .filter(Boolean);
    }

    if (typeof raw === "string") {
      return raw.split(/[,/|]/).map(normalizeSize).filter(Boolean);
    }

    return [];
  }

  /**
   * Reads stock the same way the admin dashboard does, and returns both the
   * per-size map and the total so the card never disagrees with the admin
   * pages.
   */
  function getInventoryStock(product) {
    const bySize = {};
    let hasSizeData = false;

    /* Same field priority as the admin pages (stock first). Reading an old
       "stockBySize" field first would keep showing outdated numbers even
       after the admin edits "stock". */
    const supplied =
      ["stock", "stocks", "sizeStock", "stockBySize", "sizes"]
        .map((field) => product?.[field])
        .find(
          (value) =>
            value &&
            typeof value === "object" &&
            (!Array.isArray(value) ||
              value.some((item) => item && typeof item === "object")),
        ) ?? null;

    if (Array.isArray(supplied)) {
      supplied.forEach((item) => {
        const size = normalizeSize(item?.size || item?.name || item?.label);

        if (size) {
          bySize[size] = (bySize[size] || 0) + readQuantity(item);
          hasSizeData = true;
        }
      });
    } else if (supplied && typeof supplied === "object") {
      Object.entries(supplied).forEach(([size, amount]) => {
        const normalizedSize = normalizeSize(size);

        if (normalizedSize) {
          bySize[normalizedSize] = readQuantity(amount);
          hasSizeData = true;
        }
      });
    }

    DEFAULT_SIZES.forEach((size) => {
      if (size in bySize) return;

      const legacy = product?.[`stock${size}`] ?? product?.[`stock_${size}`];
      if (legacy !== undefined) hasSizeData = true;

      bySize[size] = readQuantity(legacy);
    });

    getInventoryDeclaredSizes(product).forEach((size) => {
      if (!(size in bySize)) bySize[size] = 0;
    });

    const sum = Object.values(bySize).reduce((total, qty) => total + qty, 0);

    const direct = getFirstValue(
      product,
      ["totalStock", "totalQuantity", "quantity", "stockQuantity"],
      null,
    );

    /* Per-size numbers are the source of truth; a stored total is only
       used for older records that have no per-size data at all. */
    const total = hasSizeData || direct === null ? sum : readQuantity(direct);

    return { bySize, total };
  }

  /* =========================================================
     ADMIN INVENTORY → PRODUCT CARDS
     ========================================================= */

  function buildInventoryCard(product, index) {
    const name = getInventoryName(product);
    const program = getInventoryProgram(product);
    const category = getInventoryCategory(product);
    const gender = getInventoryGender(product);
    const price = getInventoryPrice(product);
    const image = getInventoryImage(product);
    const id = getInventoryId(product, index);

    const { bySize, total } = getInventoryStock(product);

    const hasSizes = !NO_SIZE_CATEGORIES.includes(category);

    const availableSizes = Object.keys(bySize).filter(
      (size) => bySize[size] > 0,
    );

    const sizeButtons = Object.entries(bySize)
      .map(([size, amount]) => {
        const available = amount > 0;

        return `
          <button
            type="button"
            data-size="${escapeHTML(size)}"
            data-stock="${amount}"
            aria-pressed="false"
            ${available ? "" : "disabled"}
            class="${available ? "" : "disabled out-of-stock"}"
          >${escapeHTML(size)}</button>
        `;
      })
      .join("");

    const card = document.createElement("article");

    card.className = "product-card admin-inventory-product";
    card.dataset.productId = id;
    card.dataset.program = program;
    card.dataset.category = category;
    card.dataset.gender = gender;
    card.dataset.price = String(price);
    card.dataset.sizes = hasSizes ? availableSizes.join(",") : "";
    if (!hasSizes) card.dataset.noSize = "true";
    card.dataset.stockSizes = JSON.stringify(bySize);
    card.dataset.stockTotal = String(total);
    card.dataset.filtered = "true";

    card.innerHTML = `
      <div class="product-image">
        ${
          image
            ? `<img src="${escapeHTML(image)}"
                    alt="${escapeHTML(name)}"
                    loading="lazy">`
            : `<div class="product-image-placeholder"
                    role="img"
                    aria-label="No product image available">
                  Uniform
               </div>`
        }
      </div>

      <div class="product-details">
        <h3 class="product-name">${escapeHTML(name)}</h3>

        <p class="product-category">
          ${escapeHTML(category)} • ${escapeHTML(gender)}
        </p>

        <p class="product-price" data-price="${price}">
          ₱${formatPrice(price)}
        </p>

        <p class="product-stock">
          Stock (${total.toLocaleString("en-PH")})
        </p>

        ${
          hasSizes
            ? `<div class="product-size">
          ${sizeButtons}
        </div>`
            : ""
        }

        <button type="button"
                class="reserve-button"
                ${total > 0 ? "" : "disabled"}>
          Reserve
        </button>
      </div>
    `;

    return card;
  }

  /**
   * Rebuilds every admin-managed card from the latest saved inventory.
   * Cards are removed even when the inventory is now empty, so deleted
   * uniforms disappear from this page too.
   */
  function loadAdminInventory() {
    if (!productGrid) return;

    const inventory = loadInventoryRecords();

    $$(".admin-inventory-product", productGrid).forEach((card) =>
      card.remove(),
    );

    inventorySignature = JSON.stringify(inventory);

    if (!inventory.length) {
      console.info("[UNiWEAR] No saved Admin Dashboard inventory found.");
      return;
    }

    inventory.forEach((product, index) => {
      productGrid.appendChild(buildInventoryCard(product, index));
    });
  }

  /** Returns the live stock for an admin card, null for static cards,
      or false if the uniform no longer exists. */
  function getLiveStock(card) {
    if (!card.classList.contains("admin-inventory-product")) return null;

    const record = loadInventoryRecords().find(
      (product, index) => getInventoryId(product, index) === card.dataset.productId,
    );

    return record ? getInventoryStock(record) : false;
  }

  /* =========================================================
     LIVE SYNC WITH THE ADMIN PAGES
     ========================================================= */

  function captureSelectedSizes() {
    const selected = new Map();

    $$(".admin-inventory-product", productGrid).forEach((card) => {
      const active = $(".product-size button.active", card);

      if (active && card.dataset.productId) {
        selected.set(
          card.dataset.productId,
          normalizeSize(active.dataset.size || active.textContent),
        );
      }
    });

    return selected;
  }

  function restoreSelectedSizes(selected) {
    selected.forEach((size, productId) => {
      const card = $$(".admin-inventory-product", productGrid).find(
        (item) => item.dataset.productId === productId,
      );

      const button = card
        ? $$(".product-size button", card).find(
            (item) =>
              normalizeSize(item.dataset.size || item.textContent) === size,
          )
        : null;

      if (button && !button.disabled) {
        button.classList.add("active");
        button.setAttribute("aria-pressed", "true");
      }
    });
  }

  /** Re-reads inventory and redraws the grid, keeping page, filters,
      search, sort and selected sizes. */
  function syncInventory({ force = false } = {}) {
    if (!productGrid) return;

    const latest = JSON.stringify(loadInventoryRecords());
    if (!force && latest === inventorySignature) return;

    const selectedSizes = captureSelectedSizes();

    loadAdminInventory();
    setupProducts();
    ensureProductFilters();
    restoreSelectedSizes(selectedSizes);

    filterProducts({ keepPage: true });
  }

  function scheduleSync() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncInventory, SYNC_DELAY);
  }

  function setupInventorySync() {
    /* Fires when the admin pages change storage from another tab. */
    window.addEventListener("storage", (event) => {
      if (event.key === null || PRODUCT_KEYS.includes(event.key)) {
        scheduleSync();
      }
    });

    /* Same-page updates. */
    window.addEventListener("uniwearDataUpdated", scheduleSync);

    /* Coming back to this tab or restoring it from the back/forward cache. */
    window.addEventListener("focus", scheduleSync);

    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) scheduleSync();
    });

    window.addEventListener("pageshow", (event) => {
      if (event.persisted) scheduleSync();
    });
  }

  /* =========================================================
     PRODUCT LIST AND INFORMATION
     ========================================================= */

  function refreshProductList() {
    products = productGrid
      ? $$(".product-card", productGrid)
      : $$(".product-card");
  }

  function getProductName(card) {
    return (
      $(".product-name", card)?.textContent.trim() ||
      $("h3", card)?.textContent.trim() ||
      $("h2", card)?.textContent.trim() ||
      "School Uniform"
    );
  }

  function getProductProgram(card) {
    if (card.dataset.program?.trim()) {
      return normalizeProgram(card.dataset.program);
    }

    const programElement = $(".product-program, [data-program]", card);
    const fromElement =
      programElement?.dataset?.program || programElement?.textContent || "";

    if (fromElement.trim()) return normalizeProgram(fromElement);

    const name = getProductName(card);
    const combined = `${name} ${card.textContent || ""}`;

    return normalizeProgram(
      DEFAULT_PROGRAMS.find((program) =>
        normalizeText(combined).includes(normalizeText(program)),
      ) || "",
    );
  }

  function getProductCategory(card) {
    if (card.dataset.category?.trim()) {
      return normalizeCategory(card.dataset.category);
    }

    const categoryElement = $(".product-category", card);

    if (categoryElement) {
      const text = categoryElement.textContent
        .replace(/•/g, " ")
        .replace(/\b(Male|Female|Unisex|Unspecified)\b/gi, "")
        .trim();

      if (text) return normalizeCategory(text);
    }

    const source = normalizeText($("img", card)?.getAttribute("src"));

    if (/pants|trouser|skirt|bottom/.test(source)) return "Bottoms";
    if (/jacket|blazer|coat|outer/.test(source)) return "Outerwear";
    if (/bag|belt|tie|accessory/.test(source)) return "Accessories";

    return "Uncategorized";
  }

  function getProductGender(card) {
    if (card.dataset.gender?.trim()) {
      return normalizeGender(card.dataset.gender);
    }

    const categoryText = normalizeText(
      $(".product-category", card)?.textContent,
    );

    if (/\bfemale\b|\bwomen\b|\bwoman\b/.test(categoryText)) {
      return "Female";
    }

    if (/\bunisex\b/.test(categoryText)) {
      return "Unisex";
    }

    if (/\bmale\b|\bmen\b|\bman\b/.test(categoryText)) {
      return "Male";
    }

    return "Unspecified";
  }

  function getProductSizes(card) {
    if (card.dataset.noSize === "true") return [];

    const stock = getStockData(card);
    const stockKeys = Object.keys(stock).filter((size) => size !== "ALL");

    if (stockKeys.length) {
      return uniqueValues(stockKeys.map(normalizeSize));
    }

    if (card.dataset.sizes) {
      return uniqueValues(
        card.dataset.sizes.split(",").map(normalizeSize).filter(Boolean),
      );
    }

    const sizes = [];

    $$(".product-size button, .sizes button", card).forEach((button) => {
      const size = normalizeSize(button.dataset.size || button.textContent);

      if (size) sizes.push(size);
    });

    return uniqueValues(sizes);
  }

  /* =========================================================
     STOCK HELPERS
     ========================================================= */

  function getStockData(card) {
    const source =
      card.dataset.stockSizes ||
      $(".product-image", card)?.dataset.stockSizes ||
      $(".product-size, .sizes", card)?.dataset.stockSizes;

    if (source) {
      try {
        const parsed = JSON.parse(source);
        const stock = {};

        if (parsed && typeof parsed === "object") {
          Object.entries(parsed).forEach(([size, amount]) => {
            const value = Number(amount);
            const normalizedSize = normalizeSize(size);

            if (normalizedSize) {
              stock[normalizedSize.toUpperCase()] = Number.isFinite(value)
                ? Math.max(0, value)
                : 0;
            }
          });
        }

        if (Object.keys(stock).length) return stock;
      } catch (error) {
        console.warn("[UNiWEAR] Unable to parse stock data.", error);
      }
    }

    const stockElement = $(".product-stock", card);
    const match = stockElement?.textContent.match(/\(([\d,]+)\)/);

    if (!match) return {};

    const total = Number(match[1].replace(/,/g, ""));
    const sizes = $$(".product-size button, .sizes button", card)
      .map((button) => normalizeSize(button.dataset.size || button.textContent))
      .filter(Boolean);

    const stock = {};

    if (sizes.length) {
      sizes.forEach((size) => {
        stock[size.toUpperCase()] = total;
      });
    } else {
      stock.ALL = total;
    }

    return stock;
  }

  function getTotalStock(card) {
    /* Cards built from admin inventory carry their exact total. */
    if (card.dataset.stockTotal !== undefined && card.dataset.stockTotal !== "") {
      const saved = Number(card.dataset.stockTotal);

      if (Number.isFinite(saved)) return Math.max(0, saved);
    }

    /* Static cards: fall back to the numbers printed in the HTML. */
    const stock = getStockData(card);
    const entries = Object.entries(stock);

    if (!entries.length) return 0;

    const values = entries.map(([, amount]) =>
      Math.max(0, Number(amount) || 0),
    );

    if (values.length > 1 && values.every((value) => value === values[0])) {
      const sizes = getProductSizes(card);
      const stockElement = $(".product-stock", card);
      const match = stockElement?.textContent.match(/\(([\d,]+)\)/);

      if (match && sizes.length === values.length) {
        return Number(match[1].replace(/,/g, ""));
      }
    }

    return values.reduce((sum, amount) => sum + amount, 0);
  }

  function getSizeStock(card, size) {
    const stock = getStockData(card);
    const key = normalizeSize(size).toUpperCase();

    if (Object.prototype.hasOwnProperty.call(stock, key)) {
      return Math.max(0, Number(stock[key]) || 0);
    }

    return 0;
  }

  function getPrice(card) {
    if (card.dataset.price !== undefined && card.dataset.price !== "") {
      const value = Number(String(card.dataset.price).replace(/,/g, ""));

      if (Number.isFinite(value)) return value;
    }

    const priceText = $(".product-price", card)?.textContent || "";
    const match = priceText.match(/[\d,.]+/);

    return match ? Number(match[0].replace(/,/g, "")) || 0 : 0;
  }

  /* =========================================================
     FILTER SIDEBAR HELPERS
     ========================================================= */

  function getFilterSidebar() {
    return $(".filter-sidebar");
  }

  function getFilterCheckboxes() {
    const sidebar = getFilterSidebar();
    return sidebar ? $$('input[type="checkbox"]', sidebar) : [];
  }

  function getFilterSectionTitle(section) {
    if (!section) return "";

    return normalizeText(
      $(".filter-title, h2, h3, h4, .section-title, legend", section)
        ?.textContent,
    );
  }

  function getCheckboxLabel(input) {
    return (
      input.closest(".check-option") ||
      input.closest("label") ||
      input.parentElement
    );
  }

  function getCheckboxValue(input) {
    const rawValue = String(input.value ?? "").trim();

    if (rawValue && normalizeText(rawValue) !== "on") {
      return rawValue;
    }

    const label = getCheckboxLabel(input);
    if (!label) return "";

    const clone = label.cloneNode(true);

    $$("input, small, .count, .filter-count", clone).forEach((element) =>
      element.remove(),
    );

    return clone.textContent.replace(/\(\s*[\d,]+\s*\)/g, "").trim();
  }

  function getCheckboxType(input) {
    if (!input) return "";

    const explicitType = normalizeText(
      input.dataset.filterType ||
        input.dataset.type ||
        input.closest("[data-filter-type]")?.dataset.filterType ||
        "",
    );

    if (
      ["program", "category", "gender", "size", "all"].includes(explicitType)
    ) {
      return explicitType;
    }

    const value = normalizeText(getCheckboxValue(input));
    const section = input.closest(".filter-section, .filter-group, fieldset");
    const title = getFilterSectionTitle(section);

    if (
      value === "all" ||
      value === "all uniforms" ||
      value === "all products"
    ) {
      return "all";
    }

    if (
      title.includes("program") ||
      title.includes("course") ||
      title.includes("department")
    ) {
      return "program";
    }

    if (title.includes("categor") || title.includes("product type")) {
      return "category";
    }

    if (title.includes("gender") || title.includes("sex")) {
      return "gender";
    }

    if (title.includes("size")) {
      return "size";
    }

    const canonicalCategory = normalizeCategory(value);

    if (
      DEFAULT_CATEGORIES.some(
        (category) =>
          normalizeText(category) === normalizeText(canonicalCategory),
      ) &&
      value !== ""
    ) {
      return "category";
    }

    if (["male", "female", "unisex", "unspecified"].includes(value)) {
      return "gender";
    }

    if (
      [...DEFAULT_SIZES, "NO SIZE", "ONE SIZE"]
        .map(normalizeText)
        .includes(value)
    ) {
      return "size";
    }

    return "";
  }

  function createFilterSection(title, type) {
    const section = document.createElement("section");
    section.className = "filter-section";
    section.dataset.filterSection = type;

    const heading = document.createElement("h3");
    heading.className = "filter-title";
    heading.textContent = title;

    const options = document.createElement("div");
    options.className = "filter-options";

    section.append(heading, options);
    return section;
  }

  function findFilterSection(sidebar, type) {
    const sections = $$(".filter-section, .filter-group, fieldset", sidebar);

    return (
      sections.find((section) => {
        if (section.dataset.filterSection === type) return true;

        const title = getFilterSectionTitle(section);

        if (type === "program") {
          return (
            title.includes("program") ||
            title.includes("course") ||
            title.includes("department")
          );
        }

        if (type === "category") {
          return title.includes("categor") || title.includes("product type");
        }

        if (type === "gender") {
          return title.includes("gender") || title.includes("sex");
        }

        if (type === "size") {
          return title.includes("size");
        }

        return false;
      }) || null
    );
  }

  function ensureFilterSection(sidebar, type, title) {
    let section = findFilterSection(sidebar, type);

    if (!section) {
      section = createFilterSection(title, type);
      sidebar.appendChild(section);
    }

    section.dataset.filterSection = type;
    section.hidden = false;
    section.classList.remove("hidden", "d-none");
    section.style.removeProperty("display");
    section.style.removeProperty("visibility");

    let options = $(
      ".filter-options, .filter-options-container, .checkbox-group",
      section,
    );

    if (!options) {
      options = document.createElement("div");
      options.className = "filter-options";
      section.appendChild(options);
    }

    options.classList.add("filter-options");

    return { section, options };
  }

  function createFilterCheckbox(type, value, optionsContainer) {
    const label = document.createElement("label");
    label.className = "check-option";

    const input = document.createElement("input");
    input.type = "checkbox";
    input.value = value;
    input.dataset.filterType = type;
    input.setAttribute("aria-label", value);

    const text = document.createElement("span");
    text.textContent = type === "size" ? getSizeDisplayLabel(value) : value;

    const count = document.createElement("small");
    count.className = "filter-count";
    count.textContent = "(0)";

    label.append(input, text, count);
    optionsContainer.appendChild(label);

    return input;
  }

  function cleanFilterOptions(type, optionsContainer) {
    const seen = new Set();

    $$('input[type="checkbox"]', optionsContainer).forEach((input) => {
      const rawValue = getCheckboxValue(input);
      const canonicalValue = canonicalFilterValue(type, rawValue);
      const normalized = normalizeText(canonicalValue);
      const label = getCheckboxLabel(input);

      if (!normalized || seen.has(normalized)) {
        label?.remove();
        return;
      }

      seen.add(normalized);

      input.dataset.filterType = type;
      input.value = canonicalValue;

      const text = $("span", label);

      if (text) {
        text.textContent =
          type === "size"
            ? getSizeDisplayLabel(canonicalValue)
            : canonicalValue;
      } else if (label) {
        const count = $("small, .filter-count", label);
        const countText = count?.textContent || "(0)";

        label.replaceChildren(input);

        const span = document.createElement("span");
        span.textContent = canonicalValue;

        const small = document.createElement("small");
        small.className = "filter-count";
        small.textContent = countText;

        label.append(span, small);
      }

      if (label && !$("small, .filter-count", label)) {
        const count = document.createElement("small");
        count.className = "filter-count";
        count.textContent = "(0)";
        label.appendChild(count);
      }
    });
  }

  function canonicalFilterValue(type, value) {
    if (type === "program") return normalizeProgram(value);
    if (type === "category") return normalizeCategory(value);
    if (type === "gender") return normalizeGender(value);
    if (type === "size") return normalizeSize(value);

    return String(value ?? "").trim();
  }

  function getExistingFilterValues(type, optionsContainer) {
    return new Set(
      $$('input[type="checkbox"]', optionsContainer)
        .filter((input) => getCheckboxType(input) === type)
        .map((input) =>
          normalizeText(canonicalFilterValue(type, getCheckboxValue(input))),
        ),
    );
  }

  function addMissingFilterOptions(type, values, optionsContainer) {
    const existing = getExistingFilterValues(type, optionsContainer);

    values.forEach((value) => {
      const canonicalValue = canonicalFilterValue(type, value);
      const normalized = normalizeText(canonicalValue);

      if (!normalized || existing.has(normalized)) return;

      createFilterCheckbox(type, canonicalValue, optionsContainer);
      existing.add(normalized);
    });
  }

  function sortSizes(values) {
    const standardOrder = ["NO SIZE", "ONE SIZE", "S", "M", "L", "XL"];

    return values.sort((a, b) => {
      const indexA = standardOrder.indexOf(a.toUpperCase());
      const indexB = standardOrder.indexOf(b.toUpperCase());

      if (indexA !== -1 && indexB !== -1) return indexA - indexB;
      if (indexA !== -1) return -1;
      if (indexB !== -1) return 1;

      return a.localeCompare(b);
    });
  }

  /* =========================================================
     BUILD FILTERS IN THIS ORDER:
     PROGRAM → CATEGORY → GENDER → SIZE
     ========================================================= */

  function ensureProductFilters() {
    const sidebar = getFilterSidebar();

    if (!sidebar) {
      console.warn(
        "[UNiWEAR] Cannot create filters: .filter-sidebar was not found.",
      );
      return;
    }

    const inventoryPrograms = products
      .map(getProductProgram)
      .filter((program) => program !== "Unspecified");

    const inventoryCategories = products.map(getProductCategory);
    const inventoryGenders = products.map(getProductGender);

    const inventorySizes = products.flatMap((card) => {
      const sizes = getProductSizes(card);
      return sizes.length ? sizes : ["No size"];
    });

    const programs = uniqueValues(
      [...DEFAULT_PROGRAMS, ...inventoryPrograms].map(normalizeProgram),
    );

    const categories = uniqueValues(
      [...DEFAULT_CATEGORIES, ...inventoryCategories].map(normalizeCategory),
    );

    const genders = uniqueValues(
      [...DEFAULT_GENDERS, ...inventoryGenders].map(normalizeGender),
    );

    const sizes = sortSizes(
      uniqueValues([...DEFAULT_SIZES, ...inventorySizes].map(normalizeSize)),
    );

    const definitions = [
      { type: "program", title: "Program", values: programs },
      { type: "category", title: "Category", values: categories },
      { type: "gender", title: "Gender", values: genders },
      { type: "size", title: "Size", values: sizes },
    ];

    const orderedSections = [];

    definitions.forEach((definition) => {
      const { section, options } = ensureFilterSection(
        sidebar,
        definition.type,
        definition.title,
      );

      $$('input[type="checkbox"]', options).forEach((input) => {
        input.dataset.filterType = definition.type;
      });

      cleanFilterOptions(definition.type, options);
      addMissingFilterOptions(definition.type, definition.values, options);
      cleanFilterOptions(definition.type, options);

      orderedSections.push(section);
    });

    let anchor = orderedSections[0];

    orderedSections.slice(1).forEach((section) => {
      anchor.insertAdjacentElement("afterend", section);
      anchor = section;
    });
  }

  function getSelectedFilters() {
    const selected = {
      program: [],
      category: [],
      gender: [],
      size: [],
    };

    getFilterCheckboxes().forEach((input) => {
      if (!input.checked) return;

      const type = getCheckboxType(input);
      const value = canonicalFilterValue(type, getCheckboxValue(input));

      if (selected[type] && value) {
        selected[type].push(value);
      }
    });

    selected.program = uniqueValues(selected.program);
    selected.category = uniqueValues(selected.category);
    selected.gender = uniqueValues(selected.gender);
    selected.size = uniqueValues(selected.size);

    return selected;
  }

  /* =========================================================
     FILTER COUNTS
     ========================================================= */

  function productHasSize(card, size) {
    if (normalizeText(size) === "no size") {
      return getProductSizes(card).length === 0;
    }

    const productSizes = getProductSizes(card).map(normalizeText);

    if (!productSizes.includes(normalizeText(size))) return false;

    return getSizeStock(card, size) > 0;
  }

  function updateFilterStockNumbers() {
    const filters = getSelectedFilters();

    getFilterCheckboxes().forEach((input) => {
      const type = getCheckboxType(input);
      const value = canonicalFilterValue(type, getCheckboxValue(input));
      const label = getCheckboxLabel(input);
      const countElement = $("small, .filter-count", label);

      if (!countElement || !type || type === "all") return;

      let matchingProducts = products;

      if (type !== "program" && filters.program.length) {
        matchingProducts = matchingProducts.filter((card) =>
          filters.program.some(
            (program) =>
              normalizeText(program) === normalizeText(getProductProgram(card)),
          ),
        );
      }

      if (type !== "category" && filters.category.length) {
        matchingProducts = matchingProducts.filter((card) =>
          filters.category.some(
            (category) =>
              normalizeText(category) ===
              normalizeText(getProductCategory(card)),
          ),
        );
      }

      if (type !== "gender" && filters.gender.length) {
        matchingProducts = matchingProducts.filter((card) =>
          filters.gender.some(
            (gender) =>
              normalizeText(gender) === normalizeText(getProductGender(card)),
          ),
        );
      }

      if (type !== "size" && filters.size.length) {
        matchingProducts = matchingProducts.filter((card) =>
          filters.size.some((size) => productHasSize(card, size)),
        );
      }

      if (type === "program") {
        matchingProducts = matchingProducts.filter(
          (card) =>
            normalizeText(getProductProgram(card)) === normalizeText(value),
        );
      } else if (type === "category") {
        matchingProducts = matchingProducts.filter(
          (card) =>
            normalizeText(getProductCategory(card)) === normalizeText(value),
        );
      } else if (type === "gender") {
        matchingProducts = matchingProducts.filter(
          (card) =>
            normalizeText(getProductGender(card)) === normalizeText(value),
        );
      } else if (type === "size") {
        matchingProducts = matchingProducts.filter((card) =>
          productHasSize(card, value),
        );
      }

      const total = matchingProducts.reduce((sum, card) => {
        if (type === "size") {
          /* Items without sizes (headwear, accessories) count their whole stock. */
          return (
            sum +
            (normalizeText(value) === "no size"
              ? getTotalStock(card)
              : getSizeStock(card, value))
          );
        }
        return sum + getTotalStock(card);
      }, 0);

      countElement.textContent = `(${total.toLocaleString("en-PH")})`;
    });
  }

  /* =========================================================
     URL CATEGORY
     ========================================================= */

  function applyCategoryFromURL() {
    const category = new URLSearchParams(window.location.search).get(
      "category",
    );

    if (!category) return;

    const canonicalCategory = normalizeCategory(category);

    const match = getFilterCheckboxes().find(
      (input) =>
        getCheckboxType(input) === "category" &&
        normalizeText(
          canonicalFilterValue("category", getCheckboxValue(input)),
        ) === normalizeText(canonicalCategory),
    );

    if (!match) return;

    getFilterCheckboxes().forEach((input) => {
      if (["category", "all"].includes(getCheckboxType(input))) {
        input.checked = false;
      }
    });

    match.checked = true;
  }

  /* =========================================================
     SEARCH AND FILTERING
     ========================================================= */

  function getSearchValue() {
    return sidebarSearch?.value.trim() || topSearch?.value.trim() || "";
  }

  function syncSearchInputs(value) {
    if (sidebarSearch) sidebarSearch.value = value;
    if (topSearch) topSearch.value = value;
  }

  /**
   * Applies filters, search and sorting. Pass { keepPage: true } when only
   * the data changed (for example after an admin stock edit) so the shopper
   * stays on the page they were viewing.
   */
  function filterProducts({ keepPage = false } = {}) {
    const filters = getSelectedFilters();
    const search = normalizeText(getSearchValue());

    products.forEach((card) => {
      const program = getProductProgram(card);
      const category = getProductCategory(card);
      const gender = getProductGender(card);
      const sizes = getProductSizes(card);
      const text = normalizeText(card.textContent);

      const programMatch =
        !filters.program.length ||
        filters.program.some(
          (value) => normalizeText(value) === normalizeText(program),
        );

      const categoryMatch =
        !filters.category.length ||
        filters.category.some(
          (value) => normalizeText(value) === normalizeText(category),
        );

      const genderMatch =
        !filters.gender.length ||
        filters.gender.some(
          (value) => normalizeText(value) === normalizeText(gender),
        );

      const sizeMatch =
        !filters.size.length ||
        filters.size.some((size) => productHasSize(card, size));

      const searchMatch =
        !search ||
        text.includes(search) ||
        normalizeText(program).includes(search) ||
        normalizeText(category).includes(search) ||
        normalizeText(gender).includes(search) ||
        sizes.some((size) => normalizeText(size).includes(search));

      const availabilityMatch = !availableNowOnly || getTotalStock(card) > 0;

      card.dataset.filtered = String(
        programMatch &&
          categoryMatch &&
          genderMatch &&
          sizeMatch &&
          searchMatch &&
          availabilityMatch,
      );
    });

    applySorting();

    if (!keepPage) currentPage = 1;

    renderPagination();
    updateFilterStockNumbers();
  }

  /* =========================================================
     SORTING
     ========================================================= */

  function applySorting() {
    if (!productGrid) return;

    const sorted = [...products];

    if (sortMode === "low") {
      sorted.sort((a, b) => getPrice(a) - getPrice(b));
    } else if (sortMode === "high") {
      sorted.sort((a, b) => getPrice(b) - getPrice(a));
    } else if (sortMode === "name") {
      sorted.sort((a, b) => getProductName(a).localeCompare(getProductName(b)));
    }

    sorted.forEach((card) => productGrid.appendChild(card));
    products = sorted;
  }

  /* =========================================================
     RESULTS AND PAGINATION
     ========================================================= */

  function updateResultsCount(pageCount, filteredCount) {
    if (resultCount) resultCount.textContent = String(pageCount);
    if (totalCount) totalCount.textContent = String(filteredCount);
  }

  function getVisibleProducts() {
    return products.filter((card) => card.dataset.filtered !== "false");
  }

  function getPaginationContainer() {
    let container = $("#pagination") || $(".pagination");

    if (!container && productGrid) {
      container = document.createElement("div");
      container.id = "pagination";
      container.className = "pagination";
      productGrid.insertAdjacentElement("afterend", container);
    }

    return container;
  }

  function renderPagination() {
    const container = getPaginationContainer();
    const visibleProducts = getVisibleProducts();

    const totalPages = Math.max(
      1,
      Math.ceil(visibleProducts.length / PRODUCTS_PER_PAGE),
    );

    currentPage = Math.min(Math.max(currentPage, 1), totalPages);

    if (container) {
      container.replaceChildren();

      const addButton = (label, page, disabled = false, isArrow = false) => {
        const button = document.createElement("button");

        button.type = "button";
        button.textContent = label;
        button.className = "page-button";
        button.disabled = disabled;

        if (!isArrow && page === currentPage) {
          button.classList.add("active");
          button.setAttribute("aria-current", "page");
        }

        button.addEventListener("click", () => {
          if (button.disabled) return;

          currentPage = page;
          renderPagination();

          productGrid?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        });

        container.appendChild(button);
      };

      addButton("‹", Math.max(1, currentPage - 1), currentPage === 1, true);

      for (let page = 1; page <= totalPages; page++) {
        addButton(String(page), page);
      }

      addButton(
        "›",
        Math.min(totalPages, currentPage + 1),
        currentPage === totalPages,
        true,
      );
    }

    products.forEach((card) => {
      card.style.display = "none";
    });

    const start = (currentPage - 1) * PRODUCTS_PER_PAGE;

    const pageProducts = visibleProducts.slice(
      start,
      start + PRODUCTS_PER_PAGE,
    );

    pageProducts.forEach((card) => {
      card.style.display = "";
    });

    updateResultsCount(pageProducts.length, visibleProducts.length);
  }

  /* =========================================================
     SIZE BUTTONS AND GENDER INDICATORS
     ========================================================= */

  function updateSizeButtons(card) {
    $$(".product-size button, .sizes button", card).forEach((button) => {
      const size = normalizeSize(button.dataset.size || button.textContent);
      const stock = getSizeStock(card, size);

      button.dataset.stock = String(stock);

      if (stock <= 0) {
        button.classList.add("disabled", "out-of-stock");
        button.classList.remove("active");
        button.disabled = true;
        button.setAttribute("aria-pressed", "false");
      } else {
        button.classList.remove("disabled", "out-of-stock");
        button.disabled = false;
      }
    });
  }

  function setupSizeButtons(card) {
    $$(".product-size button, .sizes button", card).forEach((button) => {
      if (button.dataset.sizeBound === "true") return;

      button.dataset.sizeBound = "true";
      button.setAttribute("aria-pressed", "false");

      button.addEventListener("click", (event) => {
        event.preventDefault();

        if (button.disabled) return;

        $$(".product-size button, .sizes button", card).forEach((other) => {
          other.classList.remove("active");
          other.setAttribute("aria-pressed", "false");
        });

        button.classList.add("active");
        button.setAttribute("aria-pressed", "true");
      });
    });
  }

  function setupGenderIndicators(card) {
    const buttons = $$(".gender-button, .product-category button", card);

    if (!buttons.length) return;

    const gender = getProductGender(card);

    buttons.forEach((button) => {
      const text = normalizeText(button.textContent);

      const buttonGender =
        button.dataset.gender ||
        (["m", "male"].includes(text)
          ? "Male"
          : ["f", "female"].includes(text)
            ? "Female"
            : "");

      button.dataset.gender = buttonGender;

      button.classList.toggle(
        "active",
        normalizeText(buttonGender) === normalizeText(gender),
      );

      if (button.dataset.genderBound === "true") return;

      button.dataset.genderBound = "true";

      button.addEventListener("click", () => {
        buttons.forEach((other) => other.classList.remove("active"));
        button.classList.add("active");
        card.dataset.selectedGender = button.dataset.gender || "";
      });
    });
  }

  /* Component styling is maintained in ../css/UniformStyle.css. */

  /* =========================================================
     RESERVATION STORAGE
     ========================================================= */

  function readReservations() {
    let raw;

    try {
      raw = localStorage.getItem(RESERVATION_KEY);
    } catch (error) {
      console.error("[UNiWEAR] Could not access reservation storage.", error);

      throw new Error(
        "Browser storage is unavailable. Please check your browser settings.",
      );
    }

    if (!raw) return [];

    let reservations;

    try {
      reservations = JSON.parse(raw);
    } catch (error) {
      console.error("[UNiWEAR] Reservation data is invalid.", error);

      throw new Error(
        "Saved reservation data cannot be read. Existing data was not deleted.",
      );
    }

    if (!Array.isArray(reservations)) {
      throw new Error(
        "Saved reservation data has an unexpected format. Existing data was not deleted.",
      );
    }

    return reservations;
  }

  /* =========================================================
     SEQUENTIAL RESERVATION REFERENCE GENERATOR
     ========================================================= */

  function generateReservationId() {
    const reservations = readReservations();

    let counter = 0;

    try {
      const savedCounter = Number(
        localStorage.getItem(RESERVATION_COUNTER_KEY) || 0,
      );

      if (Number.isSafeInteger(savedCounter) && savedCounter > 0) {
        counter = savedCounter;
      }
    } catch (error) {
      console.warn("[UNiWEAR] Could not read the reservation counter.", error);
    }

    function inspectReference(reference) {
      const match = String(reference ?? "").match(/^UNI-(\d+)$/i);

      if (match) {
        const number = Number(match[1]);

        if (Number.isSafeInteger(number) && number > counter) {
          counter = number;
        }
      }
    }

    reservations.forEach((reservation) => {
      inspectReference(reservation?.id);
    });

    try {
      const latestRaw = localStorage.getItem(SINGLE_RESERVATION_KEY);

      if (latestRaw) {
        const latest = JSON.parse(latestRaw);
        inspectReference(latest?.id);
      }
    } catch (error) {
      console.warn(
        "[UNiWEAR] Could not inspect the latest reservation.",
        error,
      );
    }

    const nextNumber = counter + 1;

    if (!Number.isSafeInteger(nextNumber)) {
      throw new Error("The reservation counter has reached its limit.");
    }

    try {
      localStorage.setItem(RESERVATION_COUNTER_KEY, String(nextNumber));
    } catch (error) {
      console.error("[UNiWEAR] Could not save the reservation counter.", error);

      throw new Error(
        "Could not save the reservation number because browser storage is full. Please free some browser storage and try again.",
      );
    }

    return `UNI-${String(nextNumber).padStart(4, "0")}`;
  }

  /** Who is logged in, so the reservation can be shown on their profile. */
  function getReservationStudent() {
    const keys = ["uniwearStudent", "uniwearCurrentStudent", "currentStudent", "loggedInStudent", "student"];

    for (const key of keys) {
      try {
        const student = JSON.parse(localStorage.getItem(key) || "null");
        if (!student || typeof student !== "object" || Array.isArray(student)) continue;

        const first = student.firstName || "";
        const last = student.lastName || "";

        return {
          studentId: String(
            student.studentId ?? student.studentID ?? student.studentNumber ?? student.idNumber ?? "",
          ).slice(0, 60),
          studentName: String(
            student.fullName || student.name || student.studentName ||
              [first, last].filter(Boolean).join(" ") || student.username || "",
          ).slice(0, 120),
          studentEmail: String(
            student.email || student.emailAddress || student.studentEmail || "",
          ).slice(0, 120),
        };
      } catch (error) {
        /* try the next key */
      }
    }

    return { studentId: "", studentName: "", studentEmail: "" };
  }

  function makeCompactReservation(reservation) {
    return {
      id: String(reservation.id),
      ...getReservationStudent(),
      productId: String(reservation.productId || ""),
      product: String(reservation.product || "School Uniform").slice(0, 150),
      program: String(reservation.program || "Unspecified").slice(0, 100),
      category: String(reservation.category || "Uncategorized").slice(0, 80),
      gender: String(reservation.gender || "Unspecified").slice(0, 40),
      price: Number(reservation.price) || 0,
      stock: Math.max(0, Number(reservation.stock) || 0),
      size: String(reservation.size || "").slice(0, 20),
      quantity: 1,
      status: "Pending",
      date: String(reservation.date || new Date().toISOString()),
    };
  }

  function saveReservationSafely(reservation) {
    let reservations;

    try {
      reservations = readReservations();
    } catch (error) {
      alert(error.message);
      return false;
    }

    const compactReservation = makeCompactReservation(reservation);

    if (
      reservations.some((item) => String(item?.id) === compactReservation.id)
    ) {
      alert(
        "This reservation reference already exists. Please try reserving again.",
      );
      return false;
    }

    const allReservations = [...reservations, compactReservation];
    const maximumAttempts = Math.min(allReservations.length, 20);

    for (let attempt = 0; attempt < maximumAttempts; attempt++) {
      const keepCount = Math.max(1, allReservations.length - attempt);
      const recordsToSave = allReservations.slice(-keepCount);

      try {
        localStorage.setItem(RESERVATION_KEY, JSON.stringify(recordsToSave));

        const savedRaw = localStorage.getItem(RESERVATION_KEY);
        const savedList = savedRaw ? JSON.parse(savedRaw) : [];

        const confirmed =
          Array.isArray(savedList) &&
          savedList.some((item) => String(item?.id) === compactReservation.id);

        if (!confirmed) {
          throw new Error(
            "The reservation could not be verified after saving.",
          );
        }

        window.dispatchEvent(new CustomEvent("reservationsUpdated"));

        try {
          localStorage.setItem(
            SINGLE_RESERVATION_KEY,
            JSON.stringify(compactReservation),
          );
        } catch (optionalError) {
          console.warn(
            "[UNiWEAR] Latest-reservation shortcut was not saved. " +
              "The main reservation list was saved successfully.",
            optionalError,
          );
        }

        if (recordsToSave.length < allReservations.length) {
          console.warn(
            "[UNiWEAR] Storage was limited. Some older reservations " +
              "were removed to save the new reservation.",
          );
        }

        return true;
      } catch (error) {
        if (!isQuotaError(error)) {
          console.error("[UNiWEAR] Reservation save failed.", error);
          break;
        }

        console.warn(
          `[UNiWEAR] Storage quota reached; retry ${attempt + 1}.`,
          error,
        );
      }
    }

    alert(
      "Your reservation could not be saved because browser storage is full " +
        "or unavailable. Please free browser storage and try again.",
    );

    return false;
  }

  /* =========================================================
     RESERVE BUTTON
     ========================================================= */

  function setupReserveButton(card) {
    const button = $(".reserve-button, .reserve-btn", card);

    if (!button || button.dataset.reserveBound === "true") return;

    button.dataset.reserveBound = "true";

    button.addEventListener("click", (event) => {
      event.preventDefault();

      if (button.disabled || button.classList.contains("reserve-active")) {
        return;
      }

      const selectedSize = $(
        ".product-size button.active, .sizes button.active",
        card,
      );

      let selectedSizeName = "";
      let selectedStock = getTotalStock(card);

      if (selectedSize) {
        selectedSizeName = normalizeSize(
          selectedSize.dataset.size || selectedSize.textContent,
        );

        selectedStock = getSizeStock(card, selectedSizeName);

        if (selectedSize.disabled || selectedStock <= 0) {
          alert("That size is out of stock. Please choose another size.");
          return;
        }
      } else if (selectedStock <= 0) {
        alert("This product is currently out of stock.");
        return;
      }

      /* Double-check against the latest saved inventory, in case the admin
         changed stock after this card was drawn. */
      const live = getLiveStock(card);

      if (live === false) {
        alert("This uniform is no longer available.");
        syncInventory({ force: true });
        return;
      }

      if (live) {
        const liveStock = selectedSizeName
          ? (live.bySize[selectedSizeName] ?? 0)
          : live.total;

        if (liveStock !== selectedStock) {
          syncInventory({ force: true });
          alert(
            "The stock for this uniform was just updated. Please check the availability and try again.",
          );
          return;
        }
      }

      button.classList.add("reserve-active");
      button.disabled = true;

      try {
        const reservation = {
          id: generateReservationId(),
          productId: card.dataset.productId || "",
          product: getProductName(card),
          program: getProductProgram(card),
          category: getProductCategory(card),
          gender: card.dataset.selectedGender || getProductGender(card),
          price: getPrice(card),
          stock: selectedStock,
          size: selectedSizeName,
          quantity: 1,
          status: "Pending",
          date: new Date().toISOString(),
        };

        const saved = saveReservationSafely(reservation);

        if (saved) {
          console.info(
            "[UNiWEAR] Reservation saved. Reference:",
            reservation.id,
          );
        }
      } catch (error) {
        console.error("[UNiWEAR] Reservation error:", error);

        alert(
          error.message || "Unable to save your reservation. Please try again.",
        );
      } finally {
        /* The card may have been redrawn while the alert was open. */
        if (button.isConnected) {
          button.classList.remove("reserve-active");
          button.disabled = false;
        }
      }
    });
  }

  /* =========================================================
     SIZE GUIDE MODAL
     ========================================================= */

  function createSizeGuideModal() {
    let modal = $("#sizeGuideModal");

    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = "sizeGuideModal";
    modal.className = "size-guide-modal";

    modal.innerHTML = `
      <div class="size-guide-overlay"></div>

      <div
        class="size-guide-content"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sizeGuideTitle"
      >
        <button
          type="button"
          class="size-guide-close"
          aria-label="Close size guide"
        >&times;</button>

        <h2 id="sizeGuideTitle">Uniform Size Guide</h2>

        <div class="size-guide-product">
          <div class="size-guide-image-container">
            <img class="size-guide-image" src="" alt="">
            <div class="size-guide-image-placeholder">
              No image available
            </div>
          </div>

          <div class="size-guide-product-info">
            <h3 class="size-guide-product-name"></h3>
            <p class="size-guide-category"></p>
            <p class="size-guide-description">
              Use the measurements below as a guide when choosing your uniform size.
            </p>
          </div>
        </div>

        <div class="size-guide-section">
          <h3>Recommended Size Chart</h3>

          <p class="size-guide-instructions">
            Compare your height and weight with the chart below.
          </p>

          <div class="size-guide-table-wrapper">
            <table class="size-guide-table">
              <colgroup>
                <col style="width: 25%">
                <col style="width: 37.5%">
                <col style="width: 37.5%">
              </colgroup>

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

              <tbody class="size-guide-table-body"></tbody>
            </table>
          </div>
        </div>

        <div class="size-guide-note">
          <strong>Important:</strong>
          These measurements are general size recommendations.
          Actual uniform fit may vary depending on the design, fabric,
          and body proportions. If you are between sizes, consider
          choosing the larger size for a more comfortable fit.
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    const closeButton = $(".size-guide-close", modal);
    const overlay = $(".size-guide-overlay", modal);

    function closeModal() {
      modal.classList.remove("show");
      document.body.classList.remove("size-guide-open");
    }

    closeButton.addEventListener("click", closeModal);
    overlay.addEventListener("click", closeModal);

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && modal.classList.contains("show")) {
        closeModal();
      }
    });

    return modal;
  }

  function openSizeGuide(card) {
    const modal = createSizeGuideModal();

    const productName = getProductName(card);
    const productCategory = getProductCategory(card);
    const productImage = $("img", card)?.getAttribute("src") || "";

    const nameElement = $(".size-guide-product-name", modal);
    const categoryElement = $(".size-guide-category", modal);
    const imageElement = $(".size-guide-image", modal);
    const imagePlaceholder = $(".size-guide-image-placeholder", modal);
    const tableBody = $(".size-guide-table-body", modal);

    nameElement.textContent = productName;
    categoryElement.textContent = productCategory;

    if (productImage) {
      imageElement.src = productImage;
      imageElement.alt = productName;
      imageElement.style.display = "block";
      imagePlaceholder.style.display = "none";

      imageElement.onerror = () => {
        imageElement.style.display = "none";
        imagePlaceholder.style.display = "flex";
      };
    } else {
      imageElement.removeAttribute("src");
      imageElement.style.display = "none";
      imagePlaceholder.style.display = "flex";
    }

    tableBody.innerHTML = SIZE_GUIDE.map(
      (item) => `
        <tr>
          <td><strong>${escapeHTML(item.size)}</strong></td>
          <td>${escapeHTML(item.heightFt)}</td>
          <td>${escapeHTML(item.weightKg)}</td>
        </tr>
      `,
    ).join("");

    modal.classList.add("show");
    document.body.classList.add("size-guide-open");

    $(".size-guide-close", modal)?.focus();
  }

  function setupSizeGuideButton(card) {
    if (card.dataset.noSize === "true") return;

    const stockLabel = $(".product-stock", card);

    if (!stockLabel || stockLabel.querySelector(".size-guide-button")) {
      return;
    }

    const button = document.createElement("button");

    button.type = "button";
    button.className = "size-guide-button";
    button.textContent = "Size";

    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openSizeGuide(card);
    });

    stockLabel.appendChild(button);
  }

  /* =========================================================
     SET UP PRODUCT CARDS
     ========================================================= */

  function setupProducts() {
    refreshProductList();

    products.forEach((card) => {
      if (!card.dataset.filtered) {
        card.dataset.filtered = "true";
      }

      updateSizeButtons(card);
      setupSizeButtons(card);
      setupGenderIndicators(card);
      setupSizeGuideButton(card);
      setupReserveButton(card);
    });
  }

  /* =========================================================
     FILTER EVENTS
     ========================================================= */

  const filterSidebar = getFilterSidebar();

  filterSidebar?.addEventListener("change", (event) => {
    const input = event.target;

    if (!(input instanceof HTMLInputElement) || input.type !== "checkbox") {
      return;
    }

    const type = getCheckboxType(input);
    const checkboxes = getFilterCheckboxes();

    if (type === "all" && input.checked) {
      checkboxes.forEach((other) => {
        if (getCheckboxType(other) === "category") {
          other.checked = false;
        }
      });
    }

    if (type === "category" && input.checked) {
      const allCheckbox = checkboxes.find(
        (item) => getCheckboxType(item) === "all",
      );

      if (allCheckbox) allCheckbox.checked = false;
    }

    filterProducts();
  });

  /* =========================================================
     SEARCH EVENTS
     ========================================================= */

  sidebarSearch?.addEventListener("input", () => {
    syncSearchInputs(sidebarSearch.value);
    filterProducts();
  });

  topSearch?.addEventListener("input", () => {
    syncSearchInputs(topSearch.value);
    filterProducts();
  });

  /* =========================================================
     CLEAR FILTERS
     ========================================================= */

  clearFilterBtn?.addEventListener("click", () => {
    getFilterCheckboxes().forEach((input) => {
      input.checked = false;
    });

    const allCheckbox = getFilterCheckboxes().find(
      (input) => getCheckboxType(input) === "all",
    );

    if (allCheckbox) allCheckbox.checked = true;

    syncSearchInputs("");

    if (sortProducts) sortProducts.value = DEFAULT_SORT;

    sortMode = DEFAULT_SORT;
    availableNowOnly = false;
    currentPage = 1;

    if (availNowBtn) {
      availNowBtn.classList.remove("active");
      availNowBtn.setAttribute("aria-pressed", "false");
    }

    products.forEach((card) => {
      $$(".product-size button.active, .sizes button.active", card).forEach(
        (button) => {
          button.classList.remove("active");
          button.setAttribute("aria-pressed", "false");
        },
      );
    });

    filterProducts();
  });

  /* =========================================================
     SORTING EVENTS
     ========================================================= */

  sortProducts?.addEventListener("change", () => {
    sortMode = sortProducts.value || DEFAULT_SORT;
    filterProducts();
  });

  /* =========================================================
     GRID / COMPACT VIEW
     ========================================================= */

  if (gridView && productGrid) {
    gridView.addEventListener("click", () => {
      productGrid.classList.toggle("compact-view");
      gridView.classList.toggle("active");
    });
  }

  /* =========================================================
     DARK MODE
     ========================================================= */

  function applyDarkMode(enabled) {
    document.documentElement.classList.toggle("dark-mode", enabled);
    document.body.classList.toggle("dark-mode", enabled);

    if (darkModeToggle) {
      darkModeToggle.checked = enabled;
    }
  }

  try {
    const savedTheme =
      localStorage.getItem(DARK_MODE_KEY) ??
      localStorage.getItem(LEGACY_DARK_MODE_KEY);
    applyDarkMode(savedTheme === "true");
  } catch (error) {
    applyDarkMode(false);
  }

  darkModeToggle?.addEventListener("change", () => {
    const enabled = darkModeToggle.checked;

    applyDarkMode(enabled);

    try {
      localStorage.setItem(DARK_MODE_KEY, String(enabled));
      localStorage.setItem(LEGACY_DARK_MODE_KEY, String(enabled));
    } catch (error) {
      console.warn("[UNiWEAR] Could not save dark-mode preference.", error);
    }
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== DARK_MODE_KEY && event.key !== LEGACY_DARK_MODE_KEY) {
      return;
    }

    try {
      const saved =
        localStorage.getItem(DARK_MODE_KEY) ??
        localStorage.getItem(LEGACY_DARK_MODE_KEY);
      applyDarkMode(saved === "true");
    } catch (error) {
      console.warn("[UNiWEAR] Could not sync dark-mode preference.", error);
    }
  });

  /* =========================================================
     NAVIGATION ACTIVE STATE
     ========================================================= */

  $$(".nav-link").forEach((link) => {
    link.addEventListener("click", () => {
      $$(".nav-link").forEach((nav) => nav.classList.remove("active"));
      link.classList.add("active");
    });
  });

  /* =========================================================
     AVAILABLE NOW
     ========================================================= */

  availNowBtn?.addEventListener("click", () => {
    availableNowOnly = !availableNowOnly;

    availNowBtn.classList.toggle("active", availableNowOnly);
    availNowBtn.setAttribute("aria-pressed", String(availableNowOnly));

    filterProducts();
  });

  /* =========================================================
     PROFILE DROPDOWN
     ========================================================= */

  function setupProfileDropdown() {
    const profileButton = $("#headerProfileButton") || $(".profile-button");

    const dropdown = $("#profileDropdown");
    const profileName = $("#headerStudentName");
    const profileEmail = $("#headerStudentEmail");
    const logoutButton = $("#logoutButton");

    if (!profileButton || !dropdown) {
      console.warn("[UNiWEAR] Profile dropdown elements not found.");
      return;
    }

    const profileWrapper =
      profileButton.closest(".header-profile") ||
      profileButton.closest(".profile-wrapper") ||
      profileButton.parentElement;

    profileButton.setAttribute("aria-haspopup", "true");
    profileButton.setAttribute("aria-expanded", "false");
    profileButton.setAttribute("aria-controls", "profileDropdown");

    dropdown.setAttribute("aria-hidden", "true");

    function loadStudentProfile() {
      let student = null;

      try {
        student = JSON.parse(localStorage.getItem("uniwearStudent") || "null");
      } catch (error) {
        console.warn("[UNiWEAR] Could not read student profile.", error);
      }

      if (!student || typeof student !== "object") {
        if (profileName) profileName.textContent = "Student";
        if (profileEmail) profileEmail.textContent = "";
        return;
      }

      const name =
        student.fullName ||
        student.name ||
        student.studentName ||
        student.username ||
        "Student";

      const email = student.email || student.studentEmail || "";

      if (profileName) profileName.textContent = name;
      if (profileEmail) profileEmail.textContent = email;
    }

    function openProfileDropdown() {
      dropdown.classList.add("show");
      dropdown.hidden = false;

      profileButton.setAttribute("aria-expanded", "true");
      dropdown.setAttribute("aria-hidden", "false");
    }

    function closeProfileDropdown() {
      dropdown.classList.remove("show");

      profileButton.setAttribute("aria-expanded", "false");
      dropdown.setAttribute("aria-hidden", "true");
    }

    profileButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();

      if (dropdown.classList.contains("show")) {
        closeProfileDropdown();
      } else {
        openProfileDropdown();
      }
    });

    dropdown.addEventListener("click", (event) => {
      event.stopPropagation();

      if (event.target.closest("a.dropdown-item")) {
        closeProfileDropdown();
      }
    });

    document.addEventListener("click", (event) => {
      if (profileWrapper && !profileWrapper.contains(event.target)) {
        closeProfileDropdown();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        closeProfileDropdown();
        profileButton.focus();
      }
    });

    logoutButton?.addEventListener("click", () => {
      if (!confirm("Are you sure you want to log out?")) return;

      try {
        localStorage.removeItem("uniwearStudent");
      } catch (error) {
        console.error("[UNiWEAR] Could not clear student session.", error);
        alert("Unable to log out. Please try again.");
        return;
      }

      window.location.href = "login.html";
    });

    loadStudentProfile();

    console.info("[UNiWEAR] Profile dropdown initialized.");
  }

  /* =========================================================
     INITIALIZE
     ========================================================= */

  loadAdminInventory();

  setupProducts();

  ensureProductFilters();
  applyCategoryFromURL();

  setupProfileDropdown();
  setupInventorySync();

  filterProducts();

  console.info("[UNiWEAR] Uniform page initialized.");
});