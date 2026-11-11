
document.addEventListener("DOMContentLoaded", function () {
  "use strict";

  /* =====================================================
     1. STORAGE KEYS
  ===================================================== */

  const RESERVATION_KEY = "uniwearReservations";
  const LATEST_RESERVATION_KEY = "uniwearReservation";
  const RESERVATION_COUNTER_KEY = "uniwearReservationCounter";
  const DARK_MODE_KEY = "uniwear-dark-mode";
  const LEGACY_DARK_MODE_KEY = "uniwearDarkMode";
  const STUDENT_KEY = "uniwearStudent";

  const reservationLocks = new WeakSet();


  /* =====================================================
     2. SAFE STORAGE HELPERS
  ===================================================== */

  function readStorage(key, fallback = null) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch (error) {
      console.error(`Unable to read ${key}:`, error);
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch (error) {
      console.error(`Unable to save ${key}:`, error);
      return false;
    }
  }

  function removeStorage(key) {
    try {
      localStorage.removeItem(key);
    } catch (error) {
      console.error(`Unable to remove ${key}:`, error);
    }
  }

  function readJSON(key, fallback) {
    try {
      const value = readStorage(key);
      return value === null ? fallback : JSON.parse(value);
    } catch (error) {
      console.error(`Unable to parse ${key}:`, error);
      return fallback;
    }
  }


  /* =====================================================
     3. DARK MODE
     - Saves user preference.
     - Follows system preference if no choice is saved.
     - Synchronizes across tabs.
  ===================================================== */

  const darkToggle = document.querySelector(".switch input");

  const systemDarkQuery = window.matchMedia
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

  function getSavedDarkMode() {
    const saved = readStorage(
      DARK_MODE_KEY,
      readStorage(LEGACY_DARK_MODE_KEY)
    );

    if (saved === "true") return true;
    if (saved === "false") return false;

    return null;
  }

  function applyDarkMode(enabled) {
    document.documentElement.classList.toggle("dark-mode", enabled);
    document.body.classList.toggle("dark-mode", enabled);

    if (darkToggle) {
      darkToggle.checked = enabled;
    }
  }

  function initDarkMode() {
    const saved = getSavedDarkMode();

    applyDarkMode(
      saved !== null
        ? saved
        : Boolean(systemDarkQuery?.matches)
    );

    if (darkToggle) {
      darkToggle.addEventListener("change", function () {
        applyDarkMode(this.checked);

        writeStorage(DARK_MODE_KEY, String(this.checked));
        writeStorage(LEGACY_DARK_MODE_KEY, String(this.checked));
      });
    }

    systemDarkQuery?.addEventListener?.("change", function (event) {
      if (getSavedDarkMode() === null) {
        applyDarkMode(event.matches);
      }
    });

    window.addEventListener("storage", function (event) {
      if (
        event.key === DARK_MODE_KEY ||
        event.key === LEGACY_DARK_MODE_KEY
      ) {
        if (
          event.key === LEGACY_DARK_MODE_KEY &&
          readStorage(DARK_MODE_KEY) !== null
        ) {
          return;
        }

        applyDarkMode(event.newValue === "true");
      }
    });
  }

  initDarkMode();


  /* =====================================================
     4. TEXT AND NUMBER HELPERS
  ===================================================== */

  function normalizeText(value) {
    return String(value ?? "")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();
  }

  function extractPrice(text) {
    if (text === null || text === undefined) return 0;

    const cleaned = String(text)
      .replace(/,/g, "")
      .replace(/[^\d.]/g, "");

    const price = parseFloat(cleaned);

    return Number.isFinite(price) ? price : 0;
  }

  function extractStock(text) {
    if (!text) return 0;

    const value = String(text).trim();

    const patterns = [
      /\((\d+)\)/,
      /(?:stock|available|quantity)\s*:?\s*(\d+)/i,
      /(\d+)\s*(?:available|in stock)/i
    ];

    for (const pattern of patterns) {
      const match = value.match(pattern);

      if (match) {
        return parseInt(match[1], 10) || 0;
      }
    }

    const number = value.match(/\d+/);

    return number
      ? parseInt(number[0], 10) || 0
      : 0;
  }


  /* =====================================================
     5. RESERVATION STORAGE
  ===================================================== */

  function getReservations() {
    const reservations = readJSON(RESERVATION_KEY, []);

    return Array.isArray(reservations)
      ? reservations
      : [];
  }

  function saveReservations(reservations) {
    return writeStorage(
      RESERVATION_KEY,
      JSON.stringify(reservations)
    );
  }

  function getReservationCode(reservation) {
    return String(
      reservation?.reservationId ||
      reservation?.reference ||
      reservation?.code ||
      reservation?.id ||
      ""
    ).toUpperCase();
  }

  function getNextReservationId(reservations) {
    let counter = parseInt(
      readStorage(RESERVATION_COUNTER_KEY, "0"),
      10
    );

    if (!Number.isFinite(counter) || counter < 0) {
      counter = 0;
    }

    reservations.forEach(function (reservation) {
      const match = getReservationCode(reservation)
        .match(/^UNI-(\d+)$/);

      if (match) {
        counter = Math.max(
          counter,
          parseInt(match[1], 10) || 0
        );
      }
    });

    let nextId;

    do {
      counter += 1;

      nextId = "UNI-" +
        String(counter).padStart(4, "0");

    } while (
      reservations.some(function (reservation) {
        return getReservationCode(reservation) === nextId;
      })
    );

    return {
      id: nextId,
      counter: counter
    };
  }


  /* =====================================================
     6. PRODUCT INFORMATION
  ===================================================== */

  function getGenderFromText(card) {
    const explicitGender =
      card.dataset.gender ||
      card.querySelector(".product-gender")?.textContent.trim() ||
      "";

    if (explicitGender) return explicitGender;

    const text = normalizeText(card.textContent);

    if (/\bfemale\b|\bwomen'?s\b|\bgirls?\b/.test(text)) {
      return "Female";
    }

    if (/\bmale\b|\bmen'?s\b|\bboys?\b/.test(text)) {
      return "Male";
    }

    return "";
  }

  function getProductDetails(card, selectedSize) {
    const product =
      card.dataset.productName ||
      card.querySelector(".product-name")?.textContent.trim() ||
      card.querySelector("h2, h3, h4")?.textContent.trim() ||
      "School Uniform";

    const category =
      card.dataset.category ||
      card.querySelector(".product-category")?.textContent.trim() ||
      "Uniform";

    const priceText =
      card.dataset.price ||
      card.querySelector(".product-price")?.textContent.trim() ||
      "0";

    const stockText =
      card.dataset.stock ||
      card.querySelector(".product-stock")?.textContent.trim() ||
      "0";

    const imageElement =
      card.querySelector(".product-image img") ||
      card.querySelector("img");

    const details =
      card.querySelector(".product-details")?.textContent.trim() ||
      card.dataset.details ||
      "";

    return {
      product: product,
      category: category,
      details: details,
      gender: getGenderFromText(card),
      price: extractPrice(priceText),
      stock: extractStock(stockText),
      size: selectedSize,
      image: imageElement?.getAttribute("src") || "",
      quantity: 1,
      status: "Pending",
      date: new Date().toISOString()
    };
  }


  /* =====================================================
     7. DUPLICATE RESERVATION CHECK
  ===================================================== */

  function isDuplicateReservation(existing, incoming) {
    const status = normalizeText(existing.status || "Pending");

    if (
      ["cancelled", "completed", "rejected"].includes(status)
    ) {
      return false;
    }

    const sameProduct =
      normalizeText(
        existing.product || existing.productName
      ) === normalizeText(incoming.product);

    const sameCategory =
      normalizeText(existing.category) ===
      normalizeText(incoming.category);

    const sameSize =
      normalizeText(existing.size) ===
      normalizeText(incoming.size);

    const existingStudent =
      existing.studentId ||
      existing.student ||
      existing.userId ||
      "";

    const incomingStudent =
      incoming.studentId ||
      incoming.student ||
      incoming.userId ||
      "";

    const sameStudent =
      !existingStudent ||
      !incomingStudent ||
      String(existingStudent) === String(incomingStudent);

    return (
      sameProduct &&
      sameCategory &&
      sameSize &&
      sameStudent
    );
  }


  /* =====================================================
     8. CREATE RESERVATION
  ===================================================== */

  function createReservation(card, selectedSize) {
    const student = readJSON(STUDENT_KEY, {}) || {};

    const details = getProductDetails(card, selectedSize);

    details.studentId =
      student.studentId ||
      student.id ||
      "";

    const reservations = getReservations();

    const duplicate = reservations.find(function (reservation) {
      return isDuplicateReservation(reservation, details);
    });

    if (duplicate) {
      return {
        success: false,
        duplicate: true,
        reservation: duplicate
      };
    }

    const generated = getNextReservationId(reservations);

    const reservation = {
      ...details,
      id: generated.id,
      reservationId: generated.id,
      reference: generated.id,
      status: "Pending"
    };

    reservations.push(reservation);

    if (!saveReservations(reservations)) {
      return {
        success: false,
        storageError: true
      };
    }

    writeStorage(
      RESERVATION_COUNTER_KEY,
      String(generated.counter)
    );

    writeStorage(
      LATEST_RESERVATION_KEY,
      JSON.stringify(reservation)
    );

    return {
      success: true,
      reservation: reservation
    };
  }


  /* =====================================================
     9. RESERVE BUTTON ANIMATIONS
  ===================================================== */

  function animateReserveButton(button) {
    if (!button || reservationLocks.has(button)) {
      return false;
    }

    reservationLocks.add(button);

    button.classList.add(
      "reserve-active",
      "reserve-clicked"
    );

    button.disabled = true;

    window.setTimeout(function () {
      button.classList.remove("reserve-clicked");
    }, 450);

    return true;
  }

  function resetReserveButton(button) {
    if (!button) return;

    reservationLocks.delete(button);

    button.classList.remove(
      "reserve-active",
      "reserve-clicked"
    );

    button.disabled = false;
  }

  function resetReserveButtonLater(button, delay) {
    window.setTimeout(function () {
      resetReserveButton(button);
    }, delay);
  }


  /* =====================================================
     10. NAVIGATION
  ===================================================== */

  const navLinks = document.querySelectorAll(".nav-link");

  function getFileName(url) {
    return (url || "")
      .split("?")[0]
      .split("#")[0]
      .split("/")
      .pop()
      .toLowerCase();
  }

  function setActiveNav() {
    const currentPage = getFileName(
      window.location.pathname
    );

    navLinks.forEach(function (link) {
      const href = getFileName(
        link.getAttribute("href")
      );

      link.classList.toggle(
        "active",
        Boolean(href && href === currentPage)
      );
    });
  }

  setActiveNav();

  navLinks.forEach(function (link) {
    link.addEventListener("click", function (event) {
      const href = this.getAttribute("href");

      if (!href || href === "#") {
        event.preventDefault();

        const text = this.textContent.trim();

        if (text === "About") {
          alert(
            "UniWear provides quality school uniforms for students."
          );
        }

        if (text === "Contact") {
          alert(
            "Please contact the school uniform office for assistance."
          );
        }

        return;
      }

      navLinks.forEach(function (nav) {
        nav.classList.remove("active");
      });

      this.classList.add("active");
    });
  });


  /* =====================================================
     11. HERO SLIDER
  ===================================================== */

  const slides = document.querySelectorAll(".hero-slide");
  const dots = document.querySelectorAll(".slider-dots .dot");

  let currentSlide = 0;
  let slideTimer = null;

  function showHeroSlide(index) {
    if (!slides.length) return;

    if (index >= slides.length) index = 0;
    if (index < 0) index = slides.length - 1;

    currentSlide = index;

    slides.forEach(function (slide, i) {
      slide.classList.toggle(
        "active",
        i === currentSlide
      );
    });

    dots.forEach(function (dot, i) {
      dot.classList.toggle(
        "active",
        i === currentSlide
      );
    });
  }

  function restartSlider() {
    if (slideTimer) {
      clearInterval(slideTimer);
      slideTimer = null;
    }

    if (slides.length > 1) {
      slideTimer = setInterval(function () {
        showHeroSlide(currentSlide + 1);
      }, 5000);
    }
  }

  function changeHeroSlide(direction) {
    showHeroSlide(currentSlide + direction);
    restartSlider();
  }

  window.showHeroSlide = showHeroSlide;
  window.ShowHeroSlide = showHeroSlide;
  window.changeHeroSlide = changeHeroSlide;

  document
    .querySelector(".slider-btn.prev")
    ?.addEventListener("click", function () {
      changeHeroSlide(-1);
    });

  document
    .querySelector(".slider-btn.next")
    ?.addEventListener("click", function () {
      changeHeroSlide(1);
    });

  dots.forEach(function (dot, index) {
    dot.addEventListener("click", function () {
      showHeroSlide(index);
      restartSlider();
    });
  });

  showHeroSlide(0);
  restartSlider();


  /* =====================================================
     12. PRODUCT SEARCH
  ===================================================== */

  const searchInput = document.querySelector(
    ".search-box input"
  );

  if (searchInput) {
    searchInput.addEventListener("input", function () {
      const search = normalizeText(this.value);

      document.querySelectorAll(".product-card")
        .forEach(function (card) {
          const text = normalizeText(card.textContent);

          card.style.display = text.includes(search)
            ? ""
            : "none";
        });
    });
  }


  /* =====================================================
     13. SIZE SELECTION
  ===================================================== */

  document.querySelectorAll(".sizes").forEach(function (sizeBox) {
    const buttons = sizeBox.querySelectorAll("button");

    buttons.forEach(function (button) {
      button.setAttribute(
        "aria-pressed",
        button.classList.contains("active") ? "true" : "false"
      );

      button.addEventListener("click", function (event) {
        event.preventDefault();

        buttons.forEach(function (btn) {
          btn.classList.remove("active");
          btn.setAttribute("aria-pressed", "false");
        });

        this.classList.add("active");
        this.setAttribute("aria-pressed", "true");
      });
    });
  });


  /* =====================================================
     14. RESERVE BUTTON
  ===================================================== */

  document.querySelectorAll(".reserve-btn").forEach(function (button) {
    button.addEventListener("click", function (event) {
      event.preventDefault();

      if (!animateReserveButton(this)) return;

      const reserveButton = this;
      const card = reserveButton.closest(".product-card");

      if (!card) {
        resetReserveButton(reserveButton);
        return;
      }

      const selectedSize = card.querySelector(
        ".sizes button.active"
      );

      if (!selectedSize) {
        alert("Please select a size first.");

        resetReserveButtonLater(reserveButton, 600);
        return;
      }

      const result = createReservation(
        card,
        selectedSize.textContent.trim()
      );

      if (result.duplicate) {
        alert(
          "You already have an active reservation for this uniform and size."
        );
      } else if (!result.success) {
        alert(
          "Your reservation could not be saved. Please check your browser storage and try again."
        );
      }

      resetReserveButtonLater(reserveButton, 700);
    });
  });


  /* =====================================================
     15. CATEGORY CARDS
  ===================================================== */

  document.querySelectorAll(".category-card")
    .forEach(function (card) {
      card.addEventListener("click", function (event) {
        const href = this.getAttribute("href");

        if (!href || href.startsWith("javascript:")) return;

        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.ctrlKey ||
          event.metaKey ||
          event.shiftKey ||
          event.altKey ||
          this.target === "_blank"
        ) {
          return;
        }

        event.preventDefault();

        const clickedCard = this;

        clickedCard.classList.add(
          "category-active",
          "category-clicked"
        );

        window.setTimeout(function () {
          clickedCard.classList.remove("category-clicked");
        }, 450);

        window.setTimeout(function () {
          clickedCard.classList.remove("category-active");
          window.location.href = href;
        }, 300);
      });
    });


  /* =====================================================
     16. STUDENT PROFILE DROPDOWN
     Screenshot design:
     - Circular student avatar
     - Student name
     - Student email
     - My Profile
     - Logout
  ===================================================== */

  const profileButton = document.querySelector(
    ".profile-button"
  );

  if (profileButton) {

    /* Find or create the profile wrapper. */

    let profileWrapper = profileButton.closest(
      ".header-profile, .profile-wrapper"
    );

    if (!profileWrapper) {
      profileWrapper = document.createElement("div");
      profileWrapper.className = "header-profile";

      profileButton.parentNode.insertBefore(
        profileWrapper,
        profileButton
      );

      profileWrapper.appendChild(profileButton);
    }

    /* Find or create the dropdown. */

    let profileDropdown = profileWrapper.querySelector(
      ".profile-dropdown"
    );

    if (!profileDropdown) {
      profileDropdown = document.createElement("div");

      profileDropdown.className = "profile-dropdown";

      profileWrapper.appendChild(profileDropdown);
    }

    /* Read student information. */

    const student = readJSON(STUDENT_KEY, {}) || {};

    const studentName =
      student.name ||
      student.fullName ||
      student.studentName ||
      student.username ||
      "Student Name";

    const studentEmail =
      student.email ||
      student.studentEmail ||
      "student@email.com";

    /* Create the screenshot-style dropdown. */

    profileDropdown.innerHTML = `
      <div class="dropdown-user-info">

        <div class="dropdown-user-icon">
          <i class="fas fa-user"></i>
        </div>

        <div class="dropdown-user-details">
          <strong class="student-dropdown-name"></strong>
          <span class="student-dropdown-email"></span>
        </div>

      </div>

      <a href="profile.html" class="dropdown-item">
        <i class="fas fa-user"></i>
        <span>My Profile</span>
      </a>

      <button type="button" class="dropdown-item logout-item">
        <i class="fas fa-sign-out-alt"></i>
        <span>Logout</span>
      </button>
    `;

    /* Insert student details safely. */

    profileDropdown.querySelector(
      ".student-dropdown-name"
    ).textContent = studentName;

    profileDropdown.querySelector(
      ".student-dropdown-email"
    ).textContent = studentEmail;


    /* Recreate the button to prevent duplicate listeners. */

    const cleanProfileButton = profileButton.cloneNode(true);

    profileButton.replaceWith(cleanProfileButton);


    /* Open and close dropdown. */

    cleanProfileButton.setAttribute(
      "aria-expanded",
      "false"
    );

    cleanProfileButton.setAttribute(
      "aria-haspopup",
      "true"
    );

    cleanProfileButton.addEventListener("click", function (event) {
      event.stopPropagation();

      const isOpen = profileDropdown.classList.toggle("show");

      cleanProfileButton.setAttribute(
        "aria-expanded",
        String(isOpen)
      );
    });


    /* Close dropdown when clicking My Profile. */

    profileDropdown
      .querySelector(".dropdown-item:not(.logout-item)")
      .addEventListener("click", function () {
        profileDropdown.classList.remove("show");

        cleanProfileButton.setAttribute(
          "aria-expanded",
          "false"
        );
      });


    /* Logout functionality. */

    profileDropdown
      .querySelector(".logout-item")
      .addEventListener("click", function () {

        profileDropdown.classList.remove("show");

        cleanProfileButton.setAttribute(
          "aria-expanded",
          "false"
        );

        if (!confirm("Are you sure you want to log out?")) {
          return;
        }

        /*
         * Clear student session only.
         * Do not delete reservation history.
         */

        removeStorage(STUDENT_KEY);

        try {
          sessionStorage.removeItem(STUDENT_KEY);
        } catch (error) {
          console.error(
            "Unable to clear student session:",
            error
          );
        }

        window.location.href = "login.html";
      });


    /* Close when clicking outside the dropdown. */

    document.addEventListener("click", function (event) {
      if (!profileWrapper.contains(event.target)) {
        profileDropdown.classList.remove("show");

        cleanProfileButton.setAttribute(
          "aria-expanded",
          "false"
        );
      }
    });


    /* Close when pressing Escape. */

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        profileDropdown.classList.remove("show");

        cleanProfileButton.setAttribute(
          "aria-expanded",
          "false"
        );
      }
    });

  }

});
