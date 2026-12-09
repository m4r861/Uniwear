/* =========================================
   UNIWEAR - THEME, PROFILE & LOGOUT
   ========================================= */

/*
  Restore the saved theme as early as possible.
  The script in the HTML <head> should also add
  "theme-loading" before the CSS loads.
*/

(function initializeTheme() {
  let savedTheme = null;
  try {
    savedTheme =
      localStorage.getItem("uniwear-dark-mode") ??
      localStorage.getItem("uniwearDarkMode");
  } catch (error) {
    console.warn("Unable to read theme preference:", error);
  }
  const isDark = savedTheme === null
    ? Boolean(window.matchMedia?.("(prefers-color-scheme: dark)")?.matches)
    : savedTheme === "true";

  const html = document.documentElement;

  html.classList.add("theme-loading");
  html.classList.toggle("dark-mode", isDark);

  // Add temporary CSS to prevent initial animations.
  if (!document.getElementById("theme-loading-style")) {
    const style = document.createElement("style");

    style.id = "theme-loading-style";
    style.textContent = `
      html.theme-loading *,
      html.theme-loading *::before,
      html.theme-loading *::after {
        transition: none !important;
        animation: none !important;
        scroll-behavior: auto !important;
      }

      html.theme-loading .switch,
      html.theme-loading .switch *,
      html.theme-loading .slider,
      html.theme-loading .slider::before,
      html.theme-loading input[type="checkbox"] {
        transition: none !important;
        animation: none !important;
      }

      html.theme-loading .switch {
        visibility: hidden;
      }
    `;

    html.appendChild(style);
  }
})();


document.addEventListener("DOMContentLoaded", () => {
  const darkModeToggle =
    document.getElementById("darkModeToggle");

  const profileButton =
    document.getElementById("headerProfileButton");

  const profileDropdown =
    document.getElementById("profileDropdown");

  const logoutButton =
    document.getElementById("logoutButton");

  const html = document.documentElement;


  /* =========================================
     DARK MODE
     ========================================= */

  function applyTheme(isDark) {
    html.classList.toggle("dark-mode", isDark);
    document.body.classList.toggle("dark-mode", isDark);

    if (darkModeToggle) {
      darkModeToggle.checked = isDark;
    }
  }

  // Restore the saved preference.
  let savedTheme = null;
  try {
    savedTheme =
      localStorage.getItem("uniwear-dark-mode") ??
      localStorage.getItem("uniwearDarkMode");
  } catch (error) {
    console.warn("Unable to read theme preference:", error);
  }

  applyTheme(
    savedTheme === null
      ? Boolean(window.matchMedia?.("(prefers-color-scheme: dark)")?.matches)
      : savedTheme === "true"
  );

  // Save and apply any changes made by the user.
  darkModeToggle?.addEventListener("change", () => {
    const isDark = darkModeToggle.checked;

    try {
      localStorage.setItem("uniwear-dark-mode", String(isDark));
      localStorage.setItem("uniwearDarkMode", String(isDark));
    } catch (error) {
      console.warn("Unable to save theme preference:", error);
    }

    applyTheme(isDark);
  });


  window.addEventListener("storage", (event) => {
    if (event.key !== "uniwear-dark-mode" && event.key !== "uniwearDarkMode") return;
    if (event.newValue === null) return;
    applyTheme(event.newValue === "true");
  });


  /* =========================================
     PROFILE DROPDOWN
     ========================================= */

  // Open or close the dropdown.
  profileButton?.addEventListener("click", (event) => {
    event.stopPropagation();

    if (!profileDropdown) return;

    const isOpen =
      profileDropdown.classList.toggle("show");

    profileButton.setAttribute(
      "aria-expanded",
      String(isOpen)
    );
  });

  // Close the dropdown when clicking outside.
  document.addEventListener("click", (event) => {
    if (
      profileDropdown &&
      !event.target.closest(".header-profile")
    ) {
      profileDropdown.classList.remove("show");

      profileButton?.setAttribute(
        "aria-expanded",
        "false"
      );
    }
  });

  // Close the dropdown when Escape is pressed.
  document.addEventListener("keydown", (event) => {
    if (
      event.key === "Escape" &&
      profileDropdown
    ) {
      profileDropdown.classList.remove("show");

      profileButton?.setAttribute(
        "aria-expanded",
        "false"
      );

      profileButton?.focus();
    }
  });


  /* =========================================
     LOGOUT
     ========================================= */

  logoutButton?.addEventListener("click", () => {
    const confirmed = window.confirm(
      "Are you sure you want to log out?"
    );

    if (!confirmed) return;

    [
      "uniwearStudent",
      "uniwearUser",
      "currentUser",
      "isLoggedIn",
      "authToken"
    ].forEach((key) => {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    });

    // Keep the theme preference when logging out.
    window.location.href = "login.html";
  });


  /* =========================================
     FINISH INITIAL THEME RESTORATION
     ========================================= */

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      // Reveal the switch only after its checked
      // state and the page theme are synchronized.
      html.classList.remove("theme-loading");

      document
        .getElementById("theme-loading-style")
        ?.remove();
    });
  });
});