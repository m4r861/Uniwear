document.addEventListener("DOMContentLoaded", function () {
  /* =====================================================
       STUDENT LOGIN
    ===================================================== */

  const loginForm = document.querySelector("form");
  const emailInput = document.querySelector("#email");
  const passwordInput = document.querySelector("#password");
  const rememberMe = document.querySelector("#rememberme");
  const loginButton = document.querySelector(".login-btn");
  const forgotPassword = document.querySelector("#fp");

  const STUDENT_KEY = "uniwearStudent";
  const LOGIN_KEY = "uniwearStudentLoggedIn";

  /* =====================================================
       LOGIN FORM
    ===================================================== */

  if (loginForm) {
    loginForm.addEventListener("submit", function (event) {
      event.preventDefault();

      const email = emailInput.value.trim();
      const password = passwordInput.value.trim();

      /* ---------------------------------------------
               BASIC VALIDATION
            --------------------------------------------- */

      if (!email) {
        alert("Please enter your email.");
        emailInput.focus();
        return;
      }

      if (!password) {
        alert("Please enter your password.");
        passwordInput.focus();
        return;
      }

      /* Check email format */

      if (!emailInput.checkValidity()) {
        alert("Please enter a valid email address.");
        emailInput.focus();
        return;
      }

      /* ---------------------------------------------
               CREATE STUDENT PROFILE
            --------------------------------------------- */

      const studentName = getStudentName(email);

      const studentProfile = {
        name: studentName,
        email: email,
        role: "Student",
        loggedIn: true,
        loginDate: new Date().toISOString(),
      };

      /* ---------------------------------------------
               SAVE STUDENT PROFILE
            --------------------------------------------- */

      localStorage.setItem(STUDENT_KEY, JSON.stringify(studentProfile));

      /* ---------------------------------------------
               REMEMBER ME
            --------------------------------------------- */

      if (rememberMe && rememberMe.checked) {
        localStorage.setItem(LOGIN_KEY, "true");
      } else {
        sessionStorage.setItem(LOGIN_KEY, "true");
      }

      /* ---------------------------------------------
               BUTTON ANIMATION
            --------------------------------------------- */

      if (loginButton) {
        const originalHTML = loginButton.innerHTML;

        loginButton.disabled = true;

        loginButton.innerHTML =
          'Logging in <i class="fa-solid fa-spinner fa-spin"></i>';

        setTimeout(function () {
          loginButton.innerHTML = 'Welcome <i class="fa-solid fa-check"></i>';
        }, 500);

        /* -----------------------------------------
                   REDIRECT TO HOME
                ----------------------------------------- */

        setTimeout(function () {
          window.location.href = "Home.html";
        }, 900);
      }
    });
  }

  /* =====================================================
       FORGOT PASSWORD
    ===================================================== */

  if (forgotPassword) {
    forgotPassword.addEventListener("click", function (event) {
      event.preventDefault();

      alert(
        "Please contact your school administration to reset your password.",
      );
    });
  }

  /* =====================================================
       CREATE STUDENT NAME
    ===================================================== */

  function getStudentName(email) {
    const username = email
      .split("@")[0]
      .replace(/[._-]+/g, " ")
      .trim();

    if (!username) {
      return "Student";
    }

    return username
      .split(" ")
      .map(function (word) {
        return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
      })
      .join(" ");
  }
});
