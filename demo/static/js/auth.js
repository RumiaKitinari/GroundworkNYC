(() => {
  const overlay = document.querySelector("#welcomeOverlay");
  const form = document.querySelector("#authForm");
  const modeButtons = [...form.closest(".auth-access").querySelectorAll("[data-auth-mode]")];
  const password = form.elements.password;
  const confirmation = form.elements.confirmation;
  const hint = document.querySelector("#authPasswordHint");
  const reveal = form.querySelector(".auth-reveal");
  const feedback = overlay.querySelector(".auth-error, .auth-notice");
  const nameInput = form.elements.display_name;
  const signIn = overlay.querySelector(".auth-signin");
  const forgotForm = overlay.querySelector("[data-forgot-form]");
  const forgotButton = overlay.querySelector("[data-recovery-open]");
  const intro = overlay.querySelector(".auth-heading p");
  const frame = document.querySelector(".app-frame");
  const brief = document.querySelector("#briefOverlay");
  const title = document.querySelector("#welcomeTitle");
  const close = document.querySelector("#closeAccessButton");
  let mode = modeButtons.find(button => button.getAttribute("aria-pressed") === "true").dataset.authMode;
  let opener;

  function showPassword(visible) {
    password.type = visible ? "text" : "password";
    reveal.textContent = visible ? "Hide password" : "Show password";
  }

  function setMode(button) {
    const next = button.dataset.authMode;
    const signup = next === "signup";
    if (mode !== next) {
      if (feedback) feedback.hidden = true;
      password.value = "";
      confirmation.value = "";
      confirmation.setCustomValidity("");
      showPassword(false);
    }
    mode = next;
    form.action = button.dataset.action;
    confirmation.closest("label").hidden = !signup;
    confirmation.disabled = !signup;
    confirmation.required = signup;
    password.maxLength = signup ? 38 : 128;
    password.autocomplete = signup ? "new-password" : "current-password";
    if (signup) password.minLength = confirmation.minLength;
    else password.removeAttribute("minlength");
    if (nameInput) {
      nameInput.closest("label").hidden = !signup;
      nameInput.disabled = !signup;
      nameInput.required = signup;
      forgotButton.hidden = signup;
    }
    const legacyInput = form.elements.legacy_password;
    if (legacyInput) {
      legacyInput.closest("label").hidden = signup;
      legacyInput.disabled = signup;
    }
    hint.hidden = !signup;
    if (signup) password.setAttribute("aria-describedby", hint.id);
    else password.removeAttribute("aria-describedby");
    form.querySelector(".auth-submit").textContent = signup ? "Create account" : "Sign in";
    modeButtons.forEach(choice => choice.setAttribute("aria-pressed", String(choice === button)));
  }

  function focusDialog() {
    frame.inert = true;
    brief.inert = true;
    (feedback && !feedback.hidden ? feedback : title).focus();
  }

  function toggleForgot(open) {
    if (!forgotForm || !intro) return;
    forgotForm.hidden = !open;
    signIn.hidden = open;
    intro.hidden = open;
    title.textContent = open ? "Reset your password" : "Find your place in New York.";
  }

  forgotButton?.addEventListener("click", () => {
    if (feedback) feedback.hidden = true;
    toggleForgot(true);
    forgotForm.elements.email.value = form.elements.email.value;
    title.focus();
  });
  forgotForm?.querySelector("[data-recovery-cancel]").addEventListener("click", () => {
    toggleForgot(false);
    forgotButton.focus();
  });

  modeButtons.forEach(button => button.addEventListener("click", () => setMode(button)));
  setMode(modeButtons.find(button => button.dataset.authMode === mode));
  reveal.addEventListener("click", () => showPassword(password.type === "password"));
  document.querySelectorAll("[data-auth-open]").forEach(button => {
    button.addEventListener("click", () => {
      opener = button;
      toggleForgot(false);
      setMode(modeButtons.find(choice => choice.dataset.authMode === button.dataset.authOpen));
      overlay.classList.add("is-open");
      overlay.scrollTop = 0;
      focusDialog();
    });
  });
  close?.addEventListener("click", () => {
    overlay.classList.remove("is-open");
    frame.inert = false;
    brief.inert = false;
    showPassword(false);
    password.value = "";
    confirmation.value = "";
    opener?.focus();
  });
  overlay.addEventListener("keydown", event => {
    if (event.key === "Escape" && forgotForm && !forgotForm.hidden) {
      toggleForgot(false);
      forgotButton.focus();
      return;
    }
    if (event.key === "Escape" && close) close.click();
    if (event.key !== "Tab") return;
    const controls = [...overlay.querySelectorAll("input, button, a[href], iframe")].filter(
      control => !control.disabled && control.getClientRects().length,
    );
    const boundary = event.shiftKey ? controls[0] : controls.at(-1);
    if (document.activeElement !== boundary && controls.includes(document.activeElement)) return;
    event.preventDefault();
    (event.shiftKey ? controls.at(-1) : controls[0])?.focus();
  });
  overlay.inert = false;
  if (overlay.classList.contains("is-open")) focusDialog();
  else if (!brief.classList.contains("is-open") && !workspaceInitialization) frame.inert = false;

  const settings = document.querySelector("[data-auth-settings-response]");
  if (settings && typeof selectView === "function") {
    selectView("settings");
    settings.querySelector(".auth-error, .auth-notice")?.focus();
  }

  const transfer = document.querySelector("#guestTransfer");
  if (!transfer || typeof guestWorkspace !== "function") return;
  const workspace = guestWorkspace();
  const guestDraft = storedObject("groundwork-onboarding-draft:guest");
  const canResumeDraft = guestDraft && !workspace.active_brief && !localStorage.getItem(entryDraftKey());
  if (!canResumeDraft && !workspace.active_brief && !workspace.briefs.length &&
      ![workspace.shortlists, workspace.menus, workspace.plans, workspace.profile].some(items => Object.keys(items || {}).length)) return;

  const guestVersion = localStorage.getItem("groundwork-guest-workspace-revision") || "0";
  const marker = `groundwork-guest-imported:${window.GROUNDWORK_MENU_OWNER}`;
  if (localStorage.getItem(marker) === guestVersion) return;

  const dismiss = transfer.querySelector("[data-transfer-dismiss]");
  const confirm = transfer.querySelector("[data-transfer-confirm]");
  const transferError = transfer.querySelector(".auth-error");
  const settingsTrigger = document.querySelector("[data-transfer-open]");
  const dismissed = `${marker}:dismissed`;
  settingsTrigger.hidden = false;
  settingsTrigger.addEventListener("click", () => transfer.showModal());
  dismiss.addEventListener("click", () => transfer.close());
  transfer.addEventListener("cancel", event => {
    if (confirm.disabled) event.preventDefault();
  });
  transfer.addEventListener("close", () => {
    sessionStorage.setItem(dismissed, guestVersion);
    transferError.hidden = true;
  });
  if (transfer.dataset.autoOpen === "true" && !overlay.classList.contains("is-open") &&
      sessionStorage.getItem(dismissed) !== guestVersion) transfer.showModal();

  confirm.addEventListener("click", async () => {
    confirm.disabled = true;
    dismiss.disabled = true;
    confirm.textContent = "Importing…";
    transferError.hidden = true;
    try {
      const dirtyKey = `groundwork-workspace-dirty:${window.GROUNDWORK_MENU_OWNER}`;
      await workspaceInitialization;
      if (!workspaceReady) throw new Error("Your account workspace could not load. Reload and try again.");
      // Rendering the dashboard can queue a newer revision while an earlier save is in flight.
      for (let attempt = 0; attempt < 40; attempt++) {
        clearTimeout(workspaceSyncTimer);
        if (workspaceSyncing) {
          await new Promise(resolve => setTimeout(resolve, 100));
          continue;
        }
        if (!localStorage.getItem(dirtyKey)) break;
        const version = workspaceEditVersion;
        await syncWorkspace();
        if (localStorage.getItem(dirtyKey) && version === workspaceEditVersion) {
          throw new Error("Could not save your account workspace. Try importing again.");
        }
      }
      if (workspaceSyncing || localStorage.getItem(dirtyKey)) throw new Error("Your workspace is still saving. Try importing again.");
      const current = await fetch(transfer.dataset.workspaceUrl, {cache: "no-store"});
      if (!current.ok) throw new Error("Could not load your workspace. Try again.");
      const {revision, workspace: saved} = await current.json();
      const response = await fetch(transfer.dataset.transferUrl, {
        method: "POST",
        headers: {"Content-Type": "application/json", "X-CSRF-Token": window.GROUNDWORK_CSRF},
        body: JSON.stringify({workspace, revision}),
      });
      if (response.status === 409) throw new Error("Your account workspace changed. Try importing again.");
      if (!response.ok) throw new Error("Could not import guest work. Try again.");
      if (canResumeDraft && !saved?.active_brief && !localStorage.getItem(entryDraftKey())) {
        localStorage.setItem(entryDraftKey(), JSON.stringify(guestDraft));
      }
    } catch (error) {
      transferError.textContent = error instanceof TypeError ? "Connection interrupted. Try again." : error.message;
      transferError.hidden = false;
      transferError.focus();
      confirm.textContent = "Import guest work";
      confirm.disabled = false;
      dismiss.disabled = false;
      return;
    }
    localStorage.setItem(marker, guestVersion);
    window.location.reload();
  });
})();


// Keep password-manager fields in their original forms when revealing values.
document.querySelectorAll(".auth-profile, #authForm").forEach((accountForm, formIndex) => {
  accountForm.querySelectorAll('input[type="password"]').forEach((input, inputIndex) => {
    if (input.id === "authPassword") return;
    const label = input.closest("label");
    if (!label) return;
    input.id ||= `password-${formIndex}-${inputIndex}`;
    label.htmlFor = input.id;
    const wrapper = document.createElement("div");
    wrapper.className = "auth-password";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "auth-reveal auth-link";
    button.textContent = "Show";
    button.setAttribute("aria-controls", input.id);
    const title = label.querySelector("span")?.textContent || "password";
    button.setAttribute("aria-label", "Show " + title.toLowerCase());
    input.replaceWith(wrapper);
    wrapper.append(input, button);
    button.addEventListener("click", () => {
      const visible = input.type === "password";
      input.type = visible ? "text" : "password";
      button.textContent = visible ? "Hide" : "Show";
      button.setAttribute("aria-label", button.textContent + " " + title.toLowerCase());
    });
  });
  const {password, confirmation} = accountForm.elements;
  if (password && confirmation && confirmation.autocomplete === "new-password") {
    function checkConfirmation() {
      confirmation.setCustomValidity(!confirmation.disabled && confirmation.value && confirmation.value !== password.value
        ? "Enter the same password in both fields." : "");
    }
    password.addEventListener("input", checkConfirmation);
    confirmation.addEventListener("input", checkConfirmation);
    accountForm.addEventListener("change", checkConfirmation);
  }
});

document.querySelectorAll("#welcomeOverlay form, .auth-account form").forEach(accountForm => {
  const button = accountForm.querySelector('button[type="submit"]');
  if (!button || accountForm.hasAttribute('data-google-mode')) return;
  const label = button.textContent;
  accountForm.addEventListener("submit", event => {
    if (event.defaultPrevented) return;
    if (accountForm.getAttribute("aria-busy") === "true") { event.preventDefault(); return; }
    accountForm.setAttribute("aria-busy", "true");
    button.disabled = true;
    button.textContent = "Please wait…";
  });
  window.addEventListener("pageshow", event => {
    if (!event.persisted || !accountForm.hasAttribute("aria-busy")) return;
    accountForm.removeAttribute("aria-busy");
    button.disabled = false;
    button.textContent = button.classList.contains("auth-submit")
      ? (accountForm.action.endsWith("/signup") ? "Create account" : "Sign in") : label;
  });
});

document.querySelectorAll("[data-cooldown]").forEach(button => {
  const deadline = Date.now() + Number(button.dataset.cooldown) * 1000;
  const label = button.textContent;
  function tick() {
    const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    button.disabled = remaining > 0;
    button.textContent = remaining ? `${label} in ${remaining}s` : label;
    if (remaining) setTimeout(tick, 1000);
  }
  tick();
});

(() => {
  const forms = [...document.querySelectorAll("[data-google-mode]")];
  if (!forms.length) return;
  let provider;
  let loading;
  const errors = {
    "auth/popup-closed-by-user": "Google sign-in was canceled. You can try again.",
    "auth/cancelled-popup-request": "Google sign-in was interrupted. Try again.",
    "auth/popup-blocked": "Allow popups for Groundwork, then try Google again.",
    "auth/network-request-failed": "Could not reach Google. Check your connection and try again.",
    "auth/account-exists-with-different-credential": "Sign in with your existing account, then link Google in account settings.",
    "auth/credential-already-in-use": "This Google account already belongs to another Groundwork account.",
    "auth/email-already-in-use": "This Google address already belongs to another account.",
    "auth/invalid-credential": "Firebase could not verify these credentials. Try again.",
    "auth/wrong-password": "The current password is incorrect. Try again.",
    "auth/user-mismatch": "Choose the Google account connected to this workspace.",
    "auth/unauthorized-domain": "This site is not authorized for Google sign-in.",
    "auth/operation-not-allowed": "Google sign-in is unavailable for this Firebase project.",
    "auth/too-many-requests": "Too many attempts. Try again later.",
    "auth/provider-already-linked": "Google is already connected. Reload account settings.",
  };
  function show(form, message, error = false) {
    const output = form.querySelector(".google-feedback");
    output.setAttribute("role", error ? "alert" : "status");
    output.textContent = message;
    output.hidden = !message;
  }
  function load() {
    if (!loading) {
      loading = import("./firebase-provider.js").then(module => { provider = module; })
        .finally(() => { loading = null; });
    }
    return loading;
  }

  for (const form of forms) {
    const mode = form.dataset.googleMode;
    const button = form.querySelector('[type="submit"]');
    const label = button.querySelector("span");
    const idle = label.textContent;
    const password = form.elements.current_password;
    let readyToLink = false;

    function restore() {
      form.removeAttribute("aria-busy");
      button.disabled = false;
      label.textContent = readyToLink ? "Link with Google" : idle;
    }
    window.addEventListener("pageshow", event => {
      if (!event.persisted) return;
      if (password) {
        password.value = "";
        password.disabled = false;
        password.closest("label").hidden = false;
      }
      readyToLink = false;
      provider?.clearProvider().catch(() => {});
      restore();
      show(form, "");
    });
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (form.getAttribute("aria-busy") === "true") return;
      form.setAttribute("aria-busy", "true");
      button.disabled = true;
      label.textContent = mode === "link" && !readyToLink ? "Checking password…" : "Opening Google…";
      show(form, "");
      let submitting = false;
      try {
        if (!provider) {
          await load();
          show(form, "Google is ready. Select the button again to continue.");
          return;
        }
        if (mode === "link" && !readyToLink) {
          await provider.prepareGoogleLink(form.dataset.accountEmail, password.value, form.dataset.accountUid);
          readyToLink = true;
          password.value = "";
          password.disabled = true;
          password.closest("label").hidden = true;
          show(form, "Password confirmed. Choose the Google account you want to link.");
          return;
        }
        const tokens = await (mode === "link" ? provider.googleLink() : provider.googleSignIn());
        await provider.clearProvider();
        form.addEventListener("formdata", ({formData}) => {
          formData.set("id_token", tokens.idToken);
          if (mode !== "delete") formData.set("refresh_token", tokens.refreshToken);
          const previousPassword = document.querySelector("#authForm [name=legacy_password]");
          if (mode === "signin" && previousPassword?.value) formData.set("legacy_password", previousPassword.value);
        }, {once: true});
        label.textContent = mode === "delete" ? "Deleting account…" : "Finishing…";
        HTMLFormElement.prototype.submit.call(form);
        submitting = true;
      } catch (error) {
        show(form, errors[error.code] || "Could not complete Google authentication. Please try again.", true);
      } finally {
        if (!submitting) restore();
      }
    });
    load().catch(() => {
      show(form, "Google could not load. Check your connection and try again.", true);
    }).finally(restore);
  }
})();
