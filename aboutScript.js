
/* =========================================================
   UNiWEAR — ABOUT PAGE SCRIPT
   Features:
   - Persistent dark mode across page navigation
   - No theme reset or initial switch animation
   - Main-container loading animation
   - Student profile dropdown
   - Active navigation state
   - Button and card animations
   - Outside-click and Escape-key handling
   - Logout functionality
   ========================================================= */

(function initializeTheme() {
  "use strict";

  const THEME_KEY = "uniwear-dark-mode";
  const LEGACY_THEME_KEY = "uniwearDarkMode";
  const html = document.documentElement;

  let isDark = false;

  try {
    const savedTheme =
      localStorage.getItem(THEME_KEY) ??
      localStorage.getItem(LEGACY_THEME_KEY);

    isDark = savedTheme === "true";
  } catch (error) {
    console.warn("Unable to restore theme preference:", error);
  }

  // Prevent animations and the switch from flashing
  // into its default position during page initialization.
  html.classList.add("theme-loading");
  html.classList.toggle("dark-mode", isDark);

  // Install temporary protection before the page renders.
  if (!document.getElementById("theme-loading-style")) {
    const loadingStyle = document.createElement("style");

    loadingStyle.id = "theme-loading-style";
    loadingStyle.textContent = `
      html.theme-loading *,
      html.theme-loading *::before,
      html.theme-loading *::after {
        transition: none !important;
        animation: none !important;
      }

      html.theme-loading .switch,
      html.theme-loading .dark-mode-switch {
        visibility: hidden !important;
      }

      html.theme-loading {
        scroll-behavior: auto !important;
      }
    `;

    html.appendChild(loadingStyle);
  }

  // Make the saved preference available to the main script.
  window.uniwearInitialDarkMode = isDark;
})();


document.addEventListener("DOMContentLoaded", () => {
  "use strict";

  /* =====================================================
     STORAGE KEYS
     ===================================================== */

  const DARK_MODE_KEY = "uniwear-dark-mode";
  const STUDENT_KEY = "uniwearStudent";

  /* =====================================================
     ELEMENTS
     ===================================================== */

  const html = document.documentElement;
  const darkModeToggle = document.querySelector(
    "#darkModeToggle, .switch input"
  );
  const profileButton = document.querySelector(".profile-button");
  const navLinks = document.querySelectorAll(".nav-link");

  let profileWrapper = null;
  let profileDropdown = null;

  /* =====================================================
     INJECTED STYLES
     ===================================================== */

  const style = document.createElement("style");
  style.id = "uniwear-about-script-styles";

  style.textContent = `
    /* ================================================
       MAIN CONTAINER LOADING ANIMATION
       ================================================ */

    @keyframes mainContentEnter {
      from {
        opacity: 0;
        transform: translateY(14px);
      }

      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    main {
      animation: mainContentEnter 0.45s ease-out both;
    }

    .main-container {
      animation: mainContentEnter 0.45s ease-out both;
    }

    /* ================================================
       BUTTON AND CARD ANIMATIONS
       ================================================ */

    .hero-button,
    .cta-button,
    .feature-card,
    .value-card {
      transition:
        transform 0.22s ease,
        box-shadow 0.22s ease,
        background-color 0.22s ease,
        border-color 0.22s ease;
    }

    .hero-button:active,
    .cta-button:active {
      transform: scale(0.97);
    }

    .feature-card:hover,
    .value-card:hover {
      transform: translateY(-4px);
    }

    .about-hero-content,
    .about-hero-image,
    .feature-card,
    .story-content,
    .value-card,
    .about-cta {
      animation: aboutReveal 0.55s ease both;
    }

    .feature-card:nth-child(2),
    .value-card:nth-child(2) {
      animation-delay: 0.06s;
    }

    .feature-card:nth-child(3),
    .value-card:nth-child(3) {
      animation-delay: 0.12s;
    }

    .feature-card:nth-child(4),
    .value-card:nth-child(4) {
      animation-delay: 0.18s;
    }

    @keyframes aboutReveal {
      from {
        opacity: 0;
        transform: translateY(12px);
      }

      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    /* ================================================
       PROFILE DROPDOWN
       ================================================ */

    .profile-wrapper {
      position: relative;
      display: flex;
      align-items: center;
    }

    .profile-button {
      position: relative;
      z-index: 1002;
      cursor: pointer;
    }


    .profile-dropdown {
      position: absolute;
      top: calc(100% + 10px);
      right: 0;
      z-index: 1001;
      width: 190px;
      padding: 6px;

      background: var(--white, #ffffff);
      border: 1px solid var(--border, #d9e6f1);
      border-radius: 12px;
      box-shadow: var(
        --shadow,
        0 6px 20px rgba(5, 62, 112, 0.08)
      );

      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transform: translateY(-6px);

      transition:
        opacity 0.18s ease,
        transform 0.18s ease,
        visibility 0.18s ease;
    }

    .profile-dropdown.show {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
      transform: translateY(0);
    }

    .profile-dropdown a,
    .profile-dropdown button {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 11px 12px;

      border: none;
      border-radius: 8px;
      background: transparent;

      color: var(--text, #14365b);
      font-family: inherit;
      font-size: 12px;
      font-weight: 500;
      text-align: left;
      text-decoration: none;
      cursor: pointer;

      transition:
        background-color 0.18s ease,
        color 0.18s ease;
    }

    .profile-dropdown a i,
    .profile-dropdown button i {
      width: 16px;
      color: var(--blue, #285b8a);
      text-align: center;
    }

    .profile-dropdown a:hover,
    .profile-dropdown button:hover {
      background: var(--light-blue, #eaf5ff);
      color: var(--navy, #0b2238);
    }

    .profile-dropdown .logout-item {
      margin-top: 4px;
      padding-top: 12px;
      border-top: 1px solid var(--border, #d9e6f1);
      border-radius: 0 0 8px 8px;
    }

    /* ================================================
       DARK MODE
       Support both html and body theme classes.
       ================================================ */

    html.dark-mode,
    html.dark-mode body {
      color-scheme: dark;
    }

    html.dark-mode body {
      --navy: #050e17;
      --blue: #76baff;
      --yellow: #ffc400;
      --light-blue: #172f45;
      --very-light-blue: #0d2031;
      --text: #e5eef8;
      --gray: #a5b7ca;
      --border: #294258;
      --white: #ffffff;
      --shadow: 0 8px 26px rgba(0, 0, 0, 0.22);

      background: #07121d;
      color: var(--text);
    }

    html.dark-mode body,
    html.dark-mode body main,
    html.dark-mode body .main-container,
    html.dark-mode body .about-hero,
    html.dark-mode body .features-section,
    html.dark-mode body .story-section,
    html.dark-mode body .values-section,
    html.dark-mode body .about-cta {
      background-color: #07121D;
      color: var(--text);
    }

    html.dark-mode body .header {
      background: #0d2031;
      border-color: var(--border);
    }

    html.dark-mode body .logo,
    html.dark-mode body .nav-link,
    html.dark-mode body .footer a {
      color: var(--text);
    }

    html.dark-mode body .footer {
    background: #050e17;
    }

    html.dark-mode body .nav-link:hover,
    html.dark-mode body .nav-link.active {
      color: var(--yellow);
    }


    html.dark-mode body .about-hero-content h1,
    html.dark-mode body .section-heading h2,
    html.dark-mode body .story-text h3,
    html.dark-mode body .feature-card h3,
    html.dark-mode body .value-card h3,
    html.dark-mode body .about-cta h2 {
      color: #f0f6ff;
    }

    html.dark-mode body .about-hero-content p,
    html.dark-mode body .story-text p,
    html.dark-mode body .feature-card p,
    html.dark-mode body .value-card p,
    html.dark-mode body .about-cta p,
    html.dark-mode body .footer p,
    html.dark-mode body .footer-column a {
      color: #afc1d4;
    }

    html.dark-mode body .eyebrow,
    html.dark-mode body .section-heading > span {
      color: var(--yellow);
    }

    html.dark-mode body .feature-card,
    html.dark-mode body .value-card,
    html.dark-mode body .story-image,
    html.dark-mode body .story-image-placeholder {
      background: #102538;
      border-color: var(--border);
      color: var(--text);
    }

    html.dark-mode body .feature-icon,
    html.dark-mode body .value-icon {
      background: #18364f;
      color: var(--yellow);
    }

    html.dark-mode body .hero-image-circle {
      background: #183a57;
    }

    html.dark-mode body .student-placeholder {
      background: #142e45;
      color: var(--yellow);
      border-color: #31506a;
    }

    html.dark-mode body .hero-button,
    html.dark-mode body .cta-button {
      background: var(--yellow);
      color: #0b2238;
      border-color: var(--yellow);
    }

    html.dark-mode body .hero-button:hover,
    html.dark-mode body .cta-button:hover {
      background: #ffda55;
      color: #071727;
    }

    html.dark-mode body .about-cta {
      border-color: var(--border);
      background: #102538;
    }

    html.dark-mode body .cta-icon {
      color: var(--yellow);
    }

    html.dark-mode body .footer {
      background: #050e17;
      border-color: var(--border);
    }

    html.dark-mode body .footer-bottom {
      border-color: var(--border);
      color: #a5b7ca;
    }

    html.dark-mode body .socials i {
      color: #c4d8eb;
    }

    html.dark-mode body .socials i:hover {
      color: var(--yellow);
    }

    html.dark-mode body .profile-dropdown {
      background: #102538;
      border-color: #294258;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
    }

    html.dark-mode body .profile-dropdown a,
    html.dark-mode body .profile-dropdown button {
      color: #e5eef8;
    }

    html.dark-mode body .profile-dropdown a i,
    html.dark-mode body .profile-dropdown button i {
      color: #5b9bd5;
    }

    html.dark-mode body .profile-dropdown a:hover,
    html.dark-mode body .profile-dropdown button:hover {
      background: #1a3a54;
      color: #ffffff;
    }

    html.dark-mode body .profile-dropdown .logout-item {
      border-color: #294258;
    }

    html.dark-mode body .profile-dropdown .logout-item:hover {
      background: #16314b;
    }

    /* ================================================
       ACCESSIBILITY
       ================================================ */

    .profile-button:focus-visible,
    .profile-dropdown a:focus-visible,
    .profile-dropdown button:focus-visible,
    .hero-button:focus-visible,
    .cta-button:focus-visible {
      outline: 3px solid var(--yellow, #ffc400);
      outline-offset: 3px;
    }

    @media (prefers-reduced-motion: reduce) {
      *,
      *::before,
      *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
      }
    }
  `;

  if (!document.getElementById(style.id)) {
    document.head.appendChild(style);
  }

  /* =====================================================
     DARK MODE
     ===================================================== */

  function applyDarkMode(enabled, savePreference = true) {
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
        localStorage.setItem(DARK_MODE_KEY, String(enabled));
        localStorage.setItem(LEGACY_THEME_KEY, String(enabled));
      } catch (error) {
        console.warn("Unable to save theme preference:", error);
      }
    }
  }

  // Restore the theme before the switch is revealed.
  const initialTheme =
    typeof window.uniwearInitialDarkMode === "boolean"
      ? window.uniwearInitialDarkMode
      : html.classList.contains("dark-mode");

  applyDarkMode(initialTheme, false);

  darkModeToggle?.addEventListener("change", () => {
    applyDarkMode(darkModeToggle.checked);
  });

  window.addEventListener("storage", (event) => {
    if (event.key !== DARK_MODE_KEY && event.key !== LEGACY_THEME_KEY) return;
    if (event.newValue === null) return;
    applyDarkMode(event.newValue === "true", false);
  });

  /* =====================================================
     ACTIVE NAVIGATION
     ===================================================== */

  function setActiveNavigation() {
    const currentPage = window.location.pathname
      .split("/")
      .pop()
      .toLowerCase();

    navLinks.forEach((link) => {
      const href = (link.getAttribute("href") || "")
        .split("?")[0]
        .split("#")[0]
        .split("/")
        .pop()
        .toLowerCase();

      link.classList.toggle(
        "active",
        Boolean(href) && href === currentPage
      );
    });
  }

  setActiveNavigation();

  navLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      const href = link.getAttribute("href");

      if (!href || href === "#") {
        event.preventDefault();

        const label = link.textContent.trim().toLowerCase();

        if (label === "about") {
          window.scrollTo({
            top: 0,
            behavior: "smooth"
          });
        } else if (label === "contact") {
          window.location.href = "contact.html";
        }

        return;
      }

      // Let the browser navigate normally.
      // The saved theme will be restored on the next page.
    });
  });

  /* =====================================================
     STUDENT PROFILE DROPDOWN
     ===================================================== */

  function closeProfileDropdown() {
    profileDropdown?.classList.remove("show");
    profileButton?.classList.remove("active");
    profileButton?.setAttribute("aria-expanded", "false");
  }

  function openProfileDropdown() {
    if (!profileDropdown) return;

    profileDropdown.classList.add("show");
    profileButton?.classList.add("active");
    profileButton?.setAttribute("aria-expanded", "true");
  }

  function toggleProfileDropdown() {
    if (!profileDropdown) return;

    if (profileDropdown.classList.contains("show")) {
      closeProfileDropdown();
    } else {
      openProfileDropdown();
    }
  }

  function createProfileDropdown() {
    if (!profileButton) return;

    profileWrapper = profileButton.closest(".profile-wrapper");

    if (!profileWrapper) {
      profileWrapper = document.createElement("div");
      profileWrapper.className = "profile-wrapper";

      profileButton.parentNode.insertBefore(
        profileWrapper,
        profileButton
      );

      profileWrapper.appendChild(profileButton);
    }

    profileDropdown =
      profileWrapper.querySelector(".profile-dropdown");

    if (!profileDropdown) {
      profileDropdown = document.createElement("div");
      profileDropdown.className = "profile-dropdown";

      profileDropdown.innerHTML = `
        <button
          type="button"
          class="profile-menu-item logout-item"
        >
          <i
            class="fa-solid fa-right-from-bracket"
            aria-hidden="true"
          ></i>
          <span>Log out</span>
        </button>
      `;

      profileWrapper.appendChild(profileDropdown);
    }

    profileButton.setAttribute("aria-haspopup", "true");
    profileButton.setAttribute("aria-expanded", "false");
    profileButton.setAttribute(
      "aria-label",
      "Open student profile menu"
    );

    profileDropdown.addEventListener("click", (event) => {
      event.stopPropagation();
    });

    const logoutButton =
      profileDropdown.querySelector(".logout-item");

    logoutButton?.addEventListener("click", () => {
      closeProfileDropdown();

      const confirmed = window.confirm(
        "Are you sure you want to log out?"
      );

      if (!confirmed) return;

      try {
        localStorage.removeItem(STUDENT_KEY);
        sessionStorage.removeItem(STUDENT_KEY);

        // Clear any legacy session keys used by the site.
        [
          "uniwearUser",
          "currentUser",
          "isLoggedIn",
          "authToken"
        ].forEach((key) => {
          localStorage.removeItem(key);
          sessionStorage.removeItem(key);
        });
      } catch (error) {
        console.warn("Unable to clear student session:", error);
      }

      // Do not clear the saved dark-mode preference.
      window.location.href = "login.html";
    });
  }

  if (profileButton) {
    createProfileDropdown();

    profileButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      toggleProfileDropdown();
    });

    document.addEventListener("click", (event) => {
      if (
        profileWrapper &&
        !profileWrapper.contains(event.target)
      ) {
        closeProfileDropdown();
      }
    });
  }

  /* =====================================================
     KEYBOARD SUPPORT
     ===================================================== */

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeProfileDropdown();
    }
  });

  /* =====================================================
     FINISH INITIALIZATION
     ===================================================== */

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      // Remove theme-loading protection after the switch
      // and page theme have been synchronized.
      html.classList.remove("theme-loading");

      document
        .getElementById("theme-loading-style")
        ?.remove();
    });
  });
});
