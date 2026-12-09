/* =========================================================
   UNIWEAR UNIFORM MANAGEMENT
   File: uniformManagementScript.js

   Powers:
   - Inventory overview cards
   - Registered uniforms table (search + filters, edit, delete)
   - Add / edit uniform form with image upload and live stock total

   Connected to adminDashboard.html through localStorage:
   - Reads and writes the "uniwearProducts" key that the dashboard reads
   - Fires "uniwearDataUpdated" so same-page listeners refresh, and the
     browser's "storage" event updates the dashboard in other tabs
   ========================================================= */

(() => {
  "use strict";

  /* =========================================================
     1. CONFIGURATION
     ========================================================= */

  const PRIMARY_KEY = "uniwearProducts";

  /* Same fallback order the dashboard uses when looking for products. */
  const PRODUCT_KEYS = [
    PRIMARY_KEY,
    "products",
    "productList",
    "uniformProducts"
  ];

  const SIZES = ["S", "M", "L", "XL"];
  const LOW_STOCK_LIMIT = 5; // keep in sync with adminDashboardScript.js

  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const IMAGE_MAX_DIMENSION = 480; // downscale so localStorage does not fill up
  const IMAGE_QUALITY = 0.82;
  const ALLOWED_IMAGE_TYPES = ["image/png", "image/jpeg"];

  const MESSAGE_DURATION = 4000;

  const state = {
    editingId: null,
    imageData: "",
    imageName: "",
    messageTimer: null
  };


  /* =========================================================
     2. GENERAL HELPERS
     ========================================================= */

  const $ = (selector) => document.querySelector(selector);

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

  const toNumber = (value) => {
    const number = Number(String(value ?? 0).replace(/[₱,\s]/g, ""));
    return Number.isFinite(number) ? number : 0;
  };

  const toWholeNumber = (value) => Math.max(0, Math.floor(toNumber(value)));

  const formatPrice = (value) =>
    "₱" + toNumber(value).toLocaleString("en-PH", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });

  const pluralize = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`;

  const generateId = () =>
    "P" + Date.now().toString(36).toUpperCase() +
    Math.random().toString(36).slice(2, 6).toUpperCase();

  const slugify = (text) =>
    String(text).toLowerCase().replace(/[^a-z0-9]+/g, "-");


  /* =========================================================
     3. STORAGE (shared with the admin dashboard)
     ========================================================= */

  function readKey(key) {
    try {
      const data = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(data) ? data : [];
    } catch (error) {
      console.error("Unable to read storage:", key, error);
      return [];
    }
  }

  /** Mirrors the dashboard: first non-empty key wins. */
  function loadProducts() {
    for (const key of PRODUCT_KEYS) {
      const records = readKey(key);
      if (records.length > 0) return { records, sourceKey: key };
    }
    return { records: [], sourceKey: PRIMARY_KEY };
  }

  const getProducts = () => loadProducts().records;

  /**
   * Saves to the primary key. Records that were found under an older key
   * are migrated, and the old key is removed so the dashboard cannot
   * fall back to stale data.
   */
  function saveProducts(products, sourceKey = PRIMARY_KEY) {
    try {
      localStorage.setItem(PRIMARY_KEY, JSON.stringify(products));

      if (sourceKey !== PRIMARY_KEY) {
        localStorage.removeItem(sourceKey);
      }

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

  function getSizeStock(product, size) {
    const stock = product?.stock || product?.stocks ||
      product?.sizeStock || product?.sizes || {};

    if (Array.isArray(stock)) {
      const match = stock.find(
        (item) => String(item?.size || "").toUpperCase() === size
      );
      return toWholeNumber(match?.quantity ?? match?.stock ?? match?.available);
    }

    const value = stock[size] ?? stock[size.toLowerCase()];

    if (value && typeof value === "object") {
      return toWholeNumber(value.quantity ?? value.stock ?? value.available);
    }

    return toWholeNumber(value);
  }

  function getTotalStock(product) {
    const direct =
      product?.totalStock ??
      product?.totalQuantity ??
      product?.quantity ??
      product?.stockQuantity;

    if (direct !== undefined && direct !== null) return toWholeNumber(direct);

    return SIZES.reduce((sum, size) => sum + getSizeStock(product, size), 0);
  }

  function getStockStatus(product) {
    const total = getTotalStock(product);

    if (total <= 0) return "Out of Stock";
    if (total <= LOW_STOCK_LIMIT) return "Low Stock";
    return "In Stock";
  }

  const getProductName = (product) =>
    product?.name || product?.productName || product?.uniformName ||
    product?.title || "Unnamed Product";

  const getProductCategory = (product) => product?.category || "—";

  /* Same keys the Uniform page reads, so both always agree. */
  const getProductProgram = (product) =>
    product?.program || product?.course || product?.department ||
    product?.degree || product?.academicProgram || "—";
  const getProductGender = (product) => product?.gender || "Unisex";
  const getProductImage = (product) => product?.image || product?.imageUrl || "";


  /* =========================================================
     5. INVENTORY OVERVIEW
     ========================================================= */

  function renderAnalytics(products) {
    const statuses = products.map(getStockStatus);

    setText("#totalProducts", products.length);
    setText("#totalStock", products.reduce((sum, p) => sum + getTotalStock(p), 0));
    setText("#lowStockProducts", statuses.filter((s) => s === "Low Stock").length);
    setText("#outOfStockProducts", statuses.filter((s) => s === "Out of Stock").length);
  }


  /* =========================================================
     6. PRODUCT TABLE
     ========================================================= */

  function getFilters() {
    return {
      search: ($("#productSearch")?.value || "").trim().toLowerCase(),
      program: $("#productProgramFilter")?.value || "",
      category: $("#productCategoryFilter")?.value || "",
      gender: $("#productGenderFilter")?.value || ""
    };
  }

  const emptyState = (title, message) => `
    <tr>
      <td colspan="8" class="empty-table">
        <i class="fa-solid fa-box-open"></i>
        <strong>${escapeHTML(title)}</strong>
        <span>${escapeHTML(message)}</span>
      </td>
    </tr>
  `;

  function productRow(product) {
    const image = getProductImage(product);
    const status = getStockStatus(product);
    const id = escapeHTML(product.id);

    const thumbnail = image
      ? `<img src="${escapeHTML(image)}" alt="">`
      : `<i class="fa-solid fa-shirt"></i>`;

    const sizeSummary = SIZES
      .map((size) => `${size}: ${getSizeStock(product, size)}`)
      .join(" · ");

    return `
      <tr>
        <td>
          <div class="product-cell">
            <div class="product-thumb">${thumbnail}</div>
            <div class="product-cell-info">
              <strong>${escapeHTML(getProductName(product))}</strong>
              <span>${escapeHTML(sizeSummary)}</span>
              ${product.featured === true
                ? `<em class="featured-tag"><i class="fa-solid fa-star"></i> Featured</em>`
                : ""}
            </div>
          </div>
        </td>
        <td>${escapeHTML(getProductProgram(product))}</td>
        <td>${escapeHTML(getProductCategory(product))}</td>
        <td>${escapeHTML(getProductGender(product))}</td>
        <td>${escapeHTML(formatPrice(product.price))}</td>
        <td>${getTotalStock(product)}</td>
        <td>
          <span class="stock-status ${slugify(status)}">
            ${escapeHTML(status)}
          </span>
        </td>
        <td>
          <div class="row-actions">
            <button type="button" class="row-action" data-action="edit" data-id="${id}">
              <i class="fa-solid fa-pen"></i> Edit
            </button>
            <button type="button" class="row-action danger" data-action="delete" data-id="${id}">
              <i class="fa-solid fa-trash"></i> Delete
            </button>
          </div>
        </td>
      </tr>
    `;
  }

  function renderProducts() {
    const tbody = $("#productTableBody");
    if (!tbody) return;

    const products = getProducts();
    const { search, program, category, gender } = getFilters();

    const filtered = products.filter((product) => {
      const matchesSearch = [
        getProductName(product),
        getProductProgram(product),
        getProductCategory(product),
        getProductGender(product)
      ].join(" ").toLowerCase().includes(search);

      return (
        matchesSearch &&
        (!program || getProductProgram(product) === program) &&
        (!category || getProductCategory(product) === category) &&
        (!gender || getProductGender(product) === gender)
      );
    });

    if (products.length === 0) {
      tbody.innerHTML = emptyState(
        "No uniforms registered yet",
        "New uniforms will appear here after being added."
      );
    } else if (filtered.length === 0) {
      tbody.innerHTML = emptyState(
        "No matching uniforms",
        "Try a different search or clear the filters."
      );
    } else {
      tbody.innerHTML = filtered.map(productRow).join("");
    }

    setText(
      "#productCount",
      filtered.length === products.length
        ? pluralize(products.length, "Product")
        : `${filtered.length} of ${pluralize(products.length, "Product")}`
    );
  }

  function refreshPage() {
    renderAnalytics(getProducts());
    renderProducts();
  }


  /* =========================================================
     7. IMAGE UPLOAD
     ========================================================= */

  function showImagePreview(dataUrl, fileName) {
    const preview = $("#imagePreview");
    if (preview) preview.src = dataUrl;

    setText("#fileName", fileName);

    $("#uploadPlaceholder")?.setAttribute("hidden", "");
    $("#imagePreviewContainer")?.removeAttribute("hidden");
  }

  function clearImage() {
    state.imageData = "";
    state.imageName = "";

    const input = $("#productImage");
    if (input) input.value = "";

    const preview = $("#imagePreview");
    if (preview) preview.removeAttribute("src");

    setText("#fileName", "");

    $("#imagePreviewContainer")?.setAttribute("hidden", "");
    $("#uploadPlaceholder")?.removeAttribute("hidden");
  }

  /** Reads the file and downsizes it to a compact JPEG/PNG data URL. */
  function readAndCompressImage(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();

      reader.onerror = () => reject(new Error("The image could not be read."));

      reader.onload = () => {
        const image = new Image();

        image.onerror = () => reject(new Error("That file is not a valid image."));

        image.onload = () => {
          const scale = Math.min(
            1,
            IMAGE_MAX_DIMENSION / Math.max(image.width, image.height)
          );

          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));

          const context = canvas.getContext("2d");
          context.drawImage(image, 0, 0, canvas.width, canvas.height);

          resolve(
            file.type === "image/png"
              ? canvas.toDataURL("image/png")
              : canvas.toDataURL("image/jpeg", IMAGE_QUALITY)
          );
        };

        image.src = reader.result;
      };

      reader.readAsDataURL(file);
    });
  }

  async function handleImageSelected(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      clearImage();
      showMessage("Please choose a PNG or JPG image.", "error");
      return;
    }

    if (file.size > MAX_IMAGE_BYTES) {
      clearImage();
      showMessage("The image must be 5 MB or smaller.", "error");
      return;
    }

    try {
      state.imageData = await readAndCompressImage(file);
      state.imageName = file.name;
      showImagePreview(state.imageData, file.name);
    } catch (error) {
      clearImage();
      showMessage(error.message, "error");
    }
  }


  /* =========================================================
     8. FORM
     ========================================================= */

  function showMessage(text, type = "success") {
    const element = $("#productFormMessage");
    if (!element) return;

    element.textContent = text;
    element.className = `form-message ${text ? type : ""}`.trim();

    clearTimeout(state.messageTimer);

    if (text) {
      state.messageTimer = setTimeout(() => showMessage(""), MESSAGE_DURATION);
    }
  }

  const stockInput = (size) => $(`#productStock${size}`);

  function updateStockTotal() {
    const total = SIZES.reduce(
      (sum, size) => sum + toWholeNumber(stockInput(size)?.value),
      0
    );

    setText("#productStockTotal", total);
    return total;
  }

  function setFormMode(editing) {
    setText("#formTitle", editing ? "Edit Uniform" : "Add New Uniform");
    setText(
      "#formSubtitle",
      editing
        ? "Update the product details and inventory, then save your changes."
        : "Enter the product details and initial inventory."
    );
    setText("#submitLabel", editing ? "Save Changes" : "Add Uniform");
    setText("#stockHeading", editing ? "Inventory" : "Initial Inventory");
    setText("#resetLabel", editing ? "Cancel Edit" : "Clear Form");

    $("#addUniformSection")?.classList.toggle("is-editing", editing);
  }

  function resetFormState() {
    state.editingId = null;
    clearImage();
    setFormMode(false);

    /* The native reset restores field values after this handler runs. */
    setTimeout(updateStockTotal, 0);
  }

  function readFormValues() {
    const stock = Object.fromEntries(
      SIZES.map((size) => [size, toWholeNumber(stockInput(size)?.value)])
    );

    return {
      name: ($("#productName")?.value || "").trim(),
      program: $("#productProgram")?.value || "",
      category: $("#productCategory")?.value || "",
      price: Number($("#productPrice")?.value),
      gender: $("#productGender")?.value || "Unisex",
      description: ($("#productDescription")?.value || "").trim(),
      stock
    };
  }

  function validate(values, products) {
    if (!values.name) return "Please enter the uniform name.";
    if (!values.program) return "Please select a program.";
    if (!values.category) return "Please select a category.";

    if (!Number.isFinite(values.price) || values.price < 0) {
      return "Please enter a valid price.";
    }

    const duplicate = products.some(
      (product) =>
        product.id !== state.editingId &&
        getProductName(product).trim().toLowerCase() === values.name.toLowerCase() &&
        getProductProgram(product) === values.program &&
        getProductCategory(product) === values.category &&
        getProductGender(product) === values.gender
    );

    if (duplicate) {
      return "A uniform with the same name, program, category and gender already exists.";
    }

    return "";
  }

  function handleSubmit(event) {
    event.preventDefault();

    const { records, sourceKey } = loadProducts();
    const values = readFormValues();
    const error = validate(values, records);

    if (error) {
      showMessage(error, "error");
      return;
    }

    const totalStock = SIZES.reduce((sum, size) => sum + values.stock[size], 0);
    const now = new Date().toISOString();
    const editing = Boolean(state.editingId);

    let products;

    if (editing) {
      products = records.map((product) =>
        product.id === state.editingId
          ? {
              ...product,
              ...values,
              image: state.imageData,
              totalStock,
              /* A product that runs out of stock can no longer be featured. */
              featured: product.featured === true && totalStock > 0,
              updatedAt: now
            }
          : product
      );
    } else {
      products = [
        ...records,
        {
          id: generateId(),
          ...values,
          image: state.imageData,
          totalStock,
          featured: false,
          createdAt: now,
          updatedAt: now
        }
      ];
    }

    if (!saveProducts(products, sourceKey)) {
      showMessage(
        "Could not save. Browser storage may be full — try a smaller image.",
        "error"
      );
      return;
    }

    event.target.reset();
    resetFormState();
    refreshPage();

    showMessage(
      editing ? "Uniform updated successfully." : "Uniform added successfully."
    );
  }

  function startEditing(id) {
    const product = getProducts().find((item) => String(item.id) === String(id));
    if (!product) return;

    state.editingId = product.id;

    $("#productName").value = getProductName(product);
    $("#productProgram").value = product.program || "";
    $("#productCategory").value = product.category || "";
    $("#productPrice").value = toNumber(product.price);
    $("#productGender").value = getProductGender(product);
    $("#productDescription").value = product.description || "";

    SIZES.forEach((size) => {
      stockInput(size).value = getSizeStock(product, size);
    });

    const image = getProductImage(product);

    if (image) {
      state.imageData = image;
      state.imageName = "Current image";
      showImagePreview(image, state.imageName);
    } else {
      clearImage();
    }

    updateStockTotal();
    setFormMode(true);
    showMessage("");

    $("#addUniformSection")?.scrollIntoView({ behavior: "smooth", block: "start" });
    $("#productName")?.focus({ preventScroll: true });
  }

  function deleteProduct(id) {
    const { records, sourceKey } = loadProducts();
    const product = records.find((item) => String(item.id) === String(id));
    if (!product) return;

    if (!window.confirm(`Delete "${getProductName(product)}"? This cannot be undone.`)) {
      return;
    }

    const remaining = records.filter((item) => String(item.id) !== String(id));

    if (!saveProducts(remaining, sourceKey)) {
      showMessage("Could not delete the uniform. Please try again.", "error");
      return;
    }

    /* Deleting the item being edited leaves the form in a stale state. */
    if (state.editingId === product.id) {
      $("#productForm")?.reset();
      resetFormState();
    }

    refreshPage();
  }


  /* =========================================================
     9. EVENT LISTENERS
     ========================================================= */

  function setupEventListeners() {
    const form = $("#productForm");

    form?.addEventListener("submit", handleSubmit);
    form?.addEventListener("reset", resetFormState);

    SIZES.forEach((size) => {
      stockInput(size)?.addEventListener("input", updateStockTotal);
    });

    $("#productImage")?.addEventListener("change", handleImageSelected);
    $("#removeImage")?.addEventListener("click", clearImage);

    ["#productSearch", "#productProgramFilter", "#productCategoryFilter", "#productGenderFilter"].forEach(
      (selector) => {
        const element = $(selector);
        element?.addEventListener("input", renderProducts);
        element?.addEventListener("change", renderProducts);
      }
    );

    $("#productTableBody")?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button) return;

      if (button.dataset.action === "edit") startEditing(button.dataset.id);
      if (button.dataset.action === "delete") deleteProduct(button.dataset.id);
    });

    /* Keep this page current when data changes in another tab. */
    window.addEventListener("storage", (event) => {
      if (event.key === null || PRODUCT_KEYS.includes(event.key)) refreshPage();
    });

    window.addEventListener("focus", refreshPage);
  }


  /* =========================================================
     10. INITIALIZATION
     ========================================================= */

  function initialize() {
    setupEventListeners();
    setFormMode(false);
    updateStockTotal();
    refreshPage();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
})();