/* =========================================================
   UNiWEAR — ABOUT PAGE
   Theme persistence, active navigation, profile menu and logout.
   Visual styling and animations live in aboutStyle.css.
   ========================================================= */

(() => {
  "use strict";

  const THEME_KEY = "uniwear-dark-mode";
  const LEGACY_THEME_KEY = "uniwearDarkMode";
  const STUDENT_KEY = "uniwearStudent";

  const readStoredTheme = () => {
    try {
      const value =
        localStorage.getItem(THEME_KEY) ??
        localStorage.getItem(LEGACY_THEME_KEY);
      return value === "true";
    } catch (error) {
      console.warn("Unable to read the saved theme preference:", error);
      return false;
    }
  };

  const saveStoredTheme = (enabled) => {
    try {
      localStorage.setItem(THEME_KEY, String(enabled));
      localStorage.setItem(LEGACY_THEME_KEY, String(enabled));
    } catch (error) {
      console.warn("Unable to save the theme preference:", error);
    }
  };

  const applyTheme = (enabled, persist = false) => {
    document.documentElement.classList.toggle("dark-mode", enabled);

    const toggle = document.querySelector("#darkModeToggle, .switch input");
    if (toggle) {
      toggle.checked = enabled;
      toggle.setAttribute(
        "aria-label",
        enabled ? "Turn light mode on" : "Turn dark mode on"
      );
    }

    if (persist) saveStoredTheme(enabled);
  };

  // Run immediately so the saved theme is applied before page interaction.
  applyTheme(
    typeof window.uniwearInitialDarkMode === "boolean"
      ? window.uniwearInitialDarkMode
      : readStoredTheme()
  );

  const initializePage = () => {
    const html = document.documentElement;
    const themeToggle = document.querySelector("#darkModeToggle, .switch input");
    const profileButton = document.querySelector("#headerProfileButton, .profile-button");
    const profileWrapper = profileButton?.closest(".header-profile, .profile-wrapper");
    const profileDropdown = profileWrapper?.querySelector("#profileDropdown, .profile-dropdown");
    const logoutButton = profileDropdown?.querySelector("#logoutButton, .logout-item");

    /* Theme controls */
    if (themeToggle) {
      themeToggle.checked = html.classList.contains("dark-mode");
      themeToggle.addEventListener("change", () => {
        applyTheme(themeToggle.checked, true);
      });
    }

    window.addEventListener("storage", (event) => {
      if (event.key !== THEME_KEY && event.key !== LEGACY_THEME_KEY) return;
      applyTheme(event.newValue === "true");
    });

    /* Highlight the navigation link for the current page. */
    const currentPage = window.location.pathname.split("/").pop().toLowerCase();
    document.querySelectorAll(".nav-link").forEach((link) => {
      const href = (link.getAttribute("href") || "")
        .split(/[?#]/, 1)[0]
        .split("/")
        .pop()
        .toLowerCase();
      const isCurrent = Boolean(href) && href === currentPage;
      link.classList.toggle("active", isCurrent);
      if (isCurrent) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    /* Existing profile markup is used directly; no duplicate menu is created. */
    if (profileButton && profileDropdown) {
      const closeMenu = (restoreFocus = false) => {
        profileDropdown.classList.remove("show");
        profileDropdown.hidden = true;
        profileDropdown.setAttribute("aria-hidden", "true");
        profileButton.setAttribute("aria-expanded", "false");
        if (restoreFocus) profileButton.focus();
      };

      const openMenu = () => {
        profileDropdown.hidden = false;
        profileDropdown.setAttribute("aria-hidden", "false");
        profileDropdown.classList.add("show");
        profileButton.setAttribute("aria-expanded", "true");
      };

      const menuIsOpen = () => profileButton.getAttribute("aria-expanded") === "true";

      closeMenu();
      profileButton.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (menuIsOpen()) closeMenu();
        else openMenu();
      });

      profileDropdown.addEventListener("click", (event) => {
        event.stopPropagation();
      });

      document.addEventListener("click", (event) => {
        if (!profileWrapper.contains(event.target)) closeMenu();
      });

      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && menuIsOpen()) closeMenu(true);
      });
    }

    /* Sign out while preserving the user's theme preference. */
    logoutButton?.addEventListener("click", () => {
      const confirmed = window.confirm("Are you sure you want to log out?");
      if (!confirmed) return;

      try {
        [
          STUDENT_KEY,
          "uniwearUser",
          "currentUser",
          "isLoggedIn",
          "authToken"
        ].forEach((key) => {
          localStorage.removeItem(key);
          sessionStorage.removeItem(key);
        });
      } catch (error) {
        console.warn("Unable to clear the student session:", error);
      }

      window.location.href = "login.html";
    });

    // Remove the temporary no-transition state after the first paint.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => html.classList.remove("theme-loading"));
    });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializePage, { once: true });
  } else {
    initializePage();
  }
})();