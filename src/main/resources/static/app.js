/* ==========================================================
   Folio — Frontend Logic for Spring AI RAG PDF Q&A
   Connects to:
     POST /api/v1/rag/upload   (multipart/form-data, key: "file")
     POST /api/v1/rag/ask      (JSON: { "question": "..." })
   ========================================================== */

(() => {
  "use strict";

  const STORAGE_KEYS = {
    docs: "folio_docs_v1",
    theme: "folio_theme_v1",
    apiBase: "folio_api_base_v1",
  };

  const MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024; // Matches application-local.yml (20MB)
  const UPLOAD_PATH = "/api/v1/rag/upload";
  const ASK_PATH = "/api/v1/rag/ask";

  // Default to same-origin when served over HTTP(S), or localhost:9191 if opened as a local file://
  const DEFAULT_API_BASE =
    window.location.protocol === "http:" || window.location.protocol === "https:"
      ? ""
      : "http://localhost:9191";

  // Application State
  const state = {
    apiBase: loadApiBase(),
    docs: loadDocs(),
    sessionBlobUrls: new Map(), // doc.id -> objectURL (current tab only)
    isUploading: false,
    isAsking: false,
    messages: [],
  };

  // DOM Elements
  const el = {
    sidebar: document.getElementById("sidebar"),
    sidebarToggle: document.getElementById("sidebarToggle"),
    sidebarBackdrop: document.getElementById("sidebarBackdrop"),
    themeToggle: document.getElementById("themeToggle"),
    newChatBtn: document.getElementById("newChatBtn"),
    settingsBtn: document.getElementById("settingsBtn"),
    activeDocPill: document.getElementById("activeDocPill"),
    activeDocLabel: document.getElementById("activeDocLabel"),
    statusDot: document.getElementById("statusDot"),

    dropzone: document.getElementById("dropzone"),
    fileInput: document.getElementById("fileInput"),
    uploadProgress: document.getElementById("uploadProgress"),
    uploadFileName: document.getElementById("uploadFileName"),
    uploadStatusText: document.getElementById("uploadStatusText"),
    uploadPercent: document.getElementById("uploadPercent"),
    progressBar: document.getElementById("progressBar"),

    docList: document.getElementById("docList"),
    docEmpty: document.getElementById("docEmpty"),
    docCount: document.getElementById("docCount"),
    clearHistoryBtn: document.getElementById("clearHistoryBtn"),
    apiDot: document.getElementById("apiDot"),
    apiUrlBadge: document.getElementById("apiUrlBadge"),

    chatScroll: document.getElementById("chatScroll"),
    welcomeState: document.getElementById("welcomeState"),
    messageList: document.getElementById("messageList"),
    stepUploadCard: document.getElementById("stepUploadCard"),
    stepAskCard: document.getElementById("stepAskCard"),
    quickChips: document.getElementById("quickChips"),

    chatForm: document.getElementById("chatForm"),
    questionInput: document.getElementById("questionInput"),
    sendBtn: document.getElementById("sendBtn"),

    settingsModal: document.getElementById("settingsModal"),
    apiBaseInput: document.getElementById("apiBaseInput"),
    testConnBtn: document.getElementById("testConnBtn"),
    connTestResult: document.getElementById("connTestResult"),
    previewUploadUrl: document.getElementById("previewUploadUrl"),
    previewAskUrl: document.getElementById("previewAskUrl"),
    saveSettingsBtn: document.getElementById("saveSettingsBtn"),
    resetSettingsBtn: document.getElementById("resetSettingsBtn"),

    previewModal: document.getElementById("previewModal"),
    previewTitle: document.getElementById("previewTitle"),
    previewMeta: document.getElementById("previewMeta"),
    previewOpenTab: document.getElementById("previewOpenTab"),
    pdfFrame: document.getElementById("pdfFrame"),

    toastContainer: document.getElementById("toastContainer"),
  };

  /* ----------------------------------------------------------
     Initialization
  ---------------------------------------------------------- */
  function init() {
    applyTheme(localStorage.getItem(STORAGE_KEYS.theme) || "light");
    updateApiIndicator();
    renderDocs();
    updateOnboardingState();
    bindEvents();
    checkHealthSilently();
  }

  function bindEvents() {
    // Theme toggle
    el.themeToggle.addEventListener("click", () => {
      const next =
        document.documentElement.getAttribute("data-theme") === "dark"
          ? "light"
          : "dark";
      applyTheme(next);
    });

    // Mobile sidebar
    el.sidebarToggle.addEventListener("click", toggleSidebar);
    el.sidebarBackdrop.addEventListener("click", closeSidebar);

    // Topbar actions
    el.newChatBtn.addEventListener("click", startNewChat);
    el.activeDocPill.addEventListener("click", () => {
      const latest = state.docs[0];
      if (latest && state.sessionBlobUrls.has(latest.id)) {
        openPdfPreview(latest);
      } else if (window.innerWidth <= 860) {
        toggleSidebar();
      }
    });

    // Dropzone & file input
    el.dropzone.addEventListener("click", () => el.fileInput.click());
    el.dropzone.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        el.fileInput.click();
      }
    });

    el.fileInput.addEventListener("change", () => {
      const file = el.fileInput.files?.[0];
      if (file) handleUploadFile(file);
      el.fileInput.value = "";
    });

    ["dragenter", "dragover"].forEach((evt) => {
      el.dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.dropzone.classList.add("dragover");
      });
    });

    ["dragleave", "drop"].forEach((evt) => {
      el.dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        e.stopPropagation();
        el.dropzone.classList.remove("dragover");
      });
    });

    el.dropzone.addEventListener("drop", (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handleUploadFile(file);
    });

    // Clear documents list
    el.clearHistoryBtn.addEventListener("click", () => {
      if (!state.docs.length) return;
      state.sessionBlobUrls.forEach((url) => URL.revokeObjectURL(url));
      state.sessionBlobUrls.clear();
      state.docs = [];
      saveDocs();
      renderDocs();
      updateOnboardingState();
      showToast("Cleared local document list.", "info");
    });

    // Prompt cards & quick chips
    document.querySelectorAll("[data-prompt]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const prompt = btn.getAttribute("data-prompt");
        if (!prompt) return;
        el.questionInput.value = prompt;
        autoResizeTextarea();
        updateSendButton();
        submitQuestion(prompt);
      });
    });

    // Chat composer
    el.questionInput.addEventListener("input", () => {
      autoResizeTextarea();
      updateSendButton();
    });

    el.questionInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        const q = el.questionInput.value.trim();
        if (q && !state.isAsking) {
          submitQuestion(q);
        }
      }
    });

    el.chatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const q = el.questionInput.value.trim();
      if (q && !state.isAsking) {
        submitQuestion(q);
      }
    });

    // Settings modal
    el.settingsBtn.addEventListener("click", openSettingsModal);
    el.apiBaseInput.addEventListener("input", updateEndpointPreview);
    el.testConnBtn.addEventListener("click", testConnection);
    el.saveSettingsBtn.addEventListener("click", saveSettings);
    el.resetSettingsBtn.addEventListener("click", () => {
      el.apiBaseInput.value = DEFAULT_API_BASE;
      updateEndpointPreview();
      el.connTestResult.textContent =
        "Reset to default. Click Save to apply.";
      el.connTestResult.className = "field-help";
    });

    // Modal close handlers
    document.querySelectorAll("[data-close]").forEach((node) => {
      node.addEventListener("click", () => {
        const id = node.getAttribute("data-close");
        closeModal(id);
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeModal("settingsModal");
        closeModal("previewModal");
        closeSidebar();
      }
    });
  }

  /* ----------------------------------------------------------
     Storage & Helpers
  ---------------------------------------------------------- */
  function loadApiBase() {
    const saved = localStorage.getItem(STORAGE_KEYS.apiBase);
    return saved !== null ? saved : DEFAULT_API_BASE;
  }

  function loadDocs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(STORAGE_KEYS.docs) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveDocs() {
    localStorage.setItem(STORAGE_KEYS.docs, JSON.stringify(state.docs));
  }

  function buildUrl(path) {
    const base = (state.apiBase || "").trim().replace(/\/+$/, "");
    return `${base}${path}`;
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(STORAGE_KEYS.theme, theme);
  }

  function toggleSidebar() {
    el.sidebar.classList.toggle("open");
    el.sidebarBackdrop.classList.toggle("open");
  }

  function closeSidebar() {
    el.sidebar.classList.remove("open");
    el.sidebarBackdrop.classList.remove("open");
  }

  function updateApiIndicator() {
    const label = state.apiBase
      ? state.apiBase.replace(/^https?:\/\//, "")
      : window.location.host || "Same origin";
    el.apiUrlBadge.textContent = label;
  }

  function autoResizeTextarea() {
    el.questionInput.style.height = "auto";
    el.questionInput.style.height = `${Math.min(el.questionInput.scrollHeight, 160)}px`;
  }

  function updateSendButton() {
    const hasText = el.questionInput.value.trim().length > 0;
    el.sendBtn.disabled = !hasText || state.isAsking;
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
    const units = ["B", "KB", "MB", "GB"];
    const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const val = bytes / Math.pow(1024, i);
    return `${val < 10 && i > 0 ? val.toFixed(1) : Math.round(val)} ${units[i]}`;
  }

  function formatTime(iso) {
    try {
      return new Date(iso).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return "";
    }
  }

  function formatRelativeDate(iso) {
    const date = new Date(iso);
    const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
    if (diffSec < 60) return "Just now";
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
    return date.toLocaleDateString([], { month: "short", day: "numeric" });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function scrollChatToBottom() {
    requestAnimationFrame(() => {
      el.chatScroll.scrollTop = el.chatScroll.scrollHeight;
    });
  }

  /* ----------------------------------------------------------
     Upload Flow — POST /api/v1/rag/upload
  ---------------------------------------------------------- */
  function handleUploadFile(file) {
    if (state.isUploading) return;

    // Validate PDF extension / MIME type
    const isPdf =
      file.name.toLowerCase().endsWith(".pdf") ||
      file.type === "application/pdf";
    if (!isPdf) {
      showToast("Only PDF files (.pdf) are supported.", "error");
      return;
    }

    if (file.size === 0) {
      showToast("That file appears to be empty.", "error");
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      showToast(
        `File is too large (${formatBytes(file.size)}). Maximum allowed size is 20 MB.`,
        "error"
      );
      return;
    }

    uploadPdf(file);
  }

  function setPipelineStep(activeStep) {
    const steps = ["upload", "process", "ready"];
    const activeIdx = steps.indexOf(activeStep);
    document.querySelectorAll(".pipe-step").forEach((node) => {
      const idx = steps.indexOf(node.getAttribute("data-step"));
      node.classList.remove("active", "done");
      if (activeStep === "ready" || idx < activeIdx) {
        node.classList.add("done");
      } else if (idx === activeIdx) {
        node.classList.add("active");
      }
    });
  }

  function uploadPdf(file) {
    state.isUploading = true;
    el.dropzone.classList.add("uploading");
    el.uploadProgress.classList.remove("hidden", "done", "error");
    el.uploadFileName.textContent = file.name;
    el.uploadStatusText.textContent = "Uploading PDF…";
    el.uploadPercent.textContent = "0%";
    el.progressBar.style.width = "4%";
    setPipelineStep("upload");

    const formData = new FormData();
    formData.append("file", file);

    const xhr = new XMLHttpRequest();
    xhr.open("POST", buildUrl(UPLOAD_PATH), true);

    xhr.upload.addEventListener("progress", (e) => {
      if (!e.lengthComputable) return;
      const pct = Math.min(92, Math.round((e.loaded / e.total) * 100));
      el.progressBar.style.width = `${pct}%`;
      el.uploadPercent.textContent = `${pct}%`;
      if (pct >= 90) {
        el.uploadStatusText.textContent = "Extracting text, chunking & indexing…";
        setPipelineStep("process");
      }
    });

    xhr.addEventListener("load", () => {
      state.isUploading = false;
      el.dropzone.classList.remove("uploading");

      let payload = null;
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        payload = null;
      }

      const okHttp = xhr.status >= 200 && xhr.status < 300;
      const okPayload = payload ? payload.success !== false : okHttp;

      if (okHttp && okPayload) {
        el.progressBar.style.width = "100%";
        el.uploadPercent.textContent = "100%";
        el.uploadStatusText.textContent =
          payload?.message || "Indexed and ready for questions";
        el.uploadProgress.classList.add("done");
        setPipelineStep("ready");

        const doc = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: file.name,
          size: file.size,
          uploadedAt: new Date().toISOString(),
        };

        // Store object URL for instant in-session PDF preview
        state.sessionBlobUrls.set(doc.id, URL.createObjectURL(file));

        state.docs.unshift(doc);
        saveDocs();
        renderDocs();
        updateOnboardingState();
        setApiStatus("online");

        showToast(`"${file.name}" uploaded & indexed.`, "success");
        el.questionInput.focus();

        setTimeout(() => {
          if (!state.isUploading) el.uploadProgress.classList.add("hidden");
        }, 3800);
      } else {
        const errMsg =
          payload?.message ||
          payload?.data ||
          `Upload failed (HTTP ${xhr.status}).`;
        showUploadError(errMsg);
      }
    });

    xhr.addEventListener("error", () => {
      state.isUploading = false;
      el.dropzone.classList.remove("uploading");
      setApiStatus("offline");
      showUploadError(
        `Cannot reach backend at ${state.apiBase || window.location.origin}. Check if Spring Boot is running.`
      );
    });

    xhr.send(formData);
  }

  function showUploadError(message) {
    el.uploadProgress.classList.add("error");
    el.uploadStatusText.textContent = message;
    el.uploadPercent.textContent = "Error";
    el.progressBar.style.width = "100%";
    showToast(message, "error");
  }

  /* ----------------------------------------------------------
     Render Documents List
  ---------------------------------------------------------- */
  function renderDocs() {
    el.docCount.textContent = String(state.docs.length);

    // Update topbar active doc pill
    if (state.docs.length > 0) {
      el.activeDocLabel.textContent = state.docs[0].name;
      el.statusDot.classList.add("ready");
    } else {
      el.activeDocLabel.textContent = "No document uploaded yet";
      el.statusDot.classList.remove("ready");
    }

    // Clear existing cards (keep empty element)
    Array.from(el.docList.querySelectorAll(".doc-card")).forEach((n) => n.remove());

    if (state.docs.length === 0) {
      el.docEmpty.classList.remove("hidden");
      return;
    }

    el.docEmpty.classList.add("hidden");

    state.docs.forEach((doc, index) => {
      const card = document.createElement("div");
      card.className = `doc-card${index === 0 ? " active" : ""}`;

      const hasPreview = state.sessionBlobUrls.has(doc.id);

      card.innerHTML = `
        <div class="doc-file-icon" aria-hidden="true">PDF</div>
        <div class="doc-info">
          <div class="doc-name" title="${escapeHtml(doc.name)}">${escapeHtml(doc.name)}</div>
          <div class="doc-meta">
            <span>${formatBytes(doc.size)}</span>
            <span>·</span>
            <span>${formatRelativeDate(doc.uploadedAt)}</span>
          </div>
        </div>
        <div class="doc-actions">
          ${
            hasPreview
              ? `<button class="doc-action-btn preview-btn" title="Preview PDF" aria-label="Preview ${escapeHtml(doc.name)}">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                </button>`
              : ""
          }
          <button class="doc-action-btn delete" title="Remove from list" aria-label="Remove ${escapeHtml(doc.name)} from list">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M18 6 6 18M6 6l12 12"></path>
            </svg>
          </button>
        </div>
      `;

      const previewBtn = card.querySelector(".preview-btn");
      if (previewBtn) {
        previewBtn.addEventListener("click", () => openPdfPreview(doc));
      }

      card.querySelector(".delete").addEventListener("click", () => {
        const blobUrl = state.sessionBlobUrls.get(doc.id);
        if (blobUrl) {
          URL.revokeObjectURL(blobUrl);
          state.sessionBlobUrls.delete(doc.id);
        }
        state.docs = state.docs.filter((d) => d.id !== doc.id);
        saveDocs();
        renderDocs();
        updateOnboardingState();
      });

      el.docList.appendChild(card);
    });
  }

  function updateOnboardingState() {
    const hasDocs = state.docs.length > 0;
    el.stepUploadCard.classList.toggle("done", hasDocs);
    el.stepUploadCard.classList.toggle("active", !hasDocs);
    el.stepAskCard.classList.toggle("active", hasDocs);
  }

  /* ----------------------------------------------------------
     Ask Question Flow — POST /api/v1/rag/ask
  ---------------------------------------------------------- */
  async function submitQuestion(question) {
    if (state.isAsking) return;
    closeSidebar();

    // Switch from welcome view to message thread
    el.welcomeState.classList.add("hidden");
    el.messageList.classList.remove("hidden");
    el.quickChips.classList.remove("hidden");

    // Reset composer
    el.questionInput.value = "";
    autoResizeTextarea();
    setAskingState(true);

    // Append user bubble
    appendUserMessage(question);
    const loadingNode = appendLoadingMessage();
    scrollChatToBottom();

    try {
      const response = await fetch(buildUrl(ASK_PATH), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ question }),
      });

      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      loadingNode.remove();

      if (!response.ok || (payload && payload.success === false)) {
        const msg =
          payload?.message ||
          `Request failed with status ${response.status}.`;
        appendErrorMessage(msg, question);
      } else {
        setApiStatus("online");
        const data = payload?.data || {};
        const answer =
          data.answer ||
          payload?.message ||
          "No answer was returned by the server.";
        const sources = Array.isArray(data.source) ? data.source : [];
        appendAssistantMessage(answer, sources, question);
      }
    } catch (err) {
      loadingNode.remove();
      setApiStatus("offline");
      const target = state.apiBase || window.location.origin;
      appendErrorMessage(
        `Could not connect to the backend at ${target}. Make sure your Spring Boot app is running (and CORS is enabled if opening this HTML file directly).`,
        question
      );
    } finally {
      setAskingState(false);
      el.questionInput.focus();
      scrollChatToBottom();
    }
  }

  function setAskingState(asking) {
    state.isAsking = asking;
    const sendIcon = el.sendBtn.querySelector(".send-icon");
    const spinner = el.sendBtn.querySelector(".spinner");
    sendIcon.classList.toggle("hidden", asking);
    spinner.classList.toggle("hidden", !asking);
    updateSendButton();
  }

  function startNewChat() {
    state.messages = [];
    el.messageList.innerHTML = "";
    el.messageList.classList.add("hidden");
    el.quickChips.classList.add("hidden");
    el.welcomeState.classList.remove("hidden");
    el.questionInput.value = "";
    autoResizeTextarea();
    updateSendButton();
    el.questionInput.focus();
  }

  function appendUserMessage(text) {
    const node = document.createElement("div");
    node.className = "message user";
    node.innerHTML = `<div class="msg-bubble">${escapeHtml(text)}</div>`;
    el.messageList.appendChild(node);
    state.messages.push({ role: "user", text });
  }

  function appendLoadingMessage() {
    const node = document.createElement("div");
    node.className = "message assistant";
    node.innerHTML = `
      <div class="msg-avatar" aria-hidden="true">${botIconSvg()}</div>
      <div class="msg-content">
        <div class="thinking">
          <div class="dots"><span></span><span></span><span></span></div>
          <span>Searching document context and composing answer…</span>
        </div>
      </div>
    `;
    el.messageList.appendChild(node);
    return node;
  }

  function appendAssistantMessage(answer, sources, originalQuestion) {
    const timeStr = formatTime(new Date().toISOString());
    const sourcesHtml =
      sources.length > 0
        ? `
        <div class="msg-sources">
          <span class="sources-label">Sources</span>
          ${sources
            .map(
              (src) => `
              <span class="source-chip" title="${escapeHtml(src)}">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                  <path d="M14 2v6h6"></path>
                </svg>
                ${escapeHtml(src)}
              </span>`
            )
            .join("")}
        </div>`
        : "";

    const node = document.createElement("div");
    node.className = "message assistant";
    node.innerHTML = `
      <div class="msg-avatar" aria-hidden="true">${botIconSvg()}</div>
      <div class="msg-content">
        <div class="msg-header">
          <span class="msg-author">Folio Assistant</span>
          <span class="msg-time">${timeStr}</span>
        </div>
        <div class="msg-body">${renderMarkdown(answer)}</div>
        ${sourcesHtml}
        <div class="msg-actions">
          <button type="button" class="msg-action-btn copy-answer-btn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect x="9" y="9" width="13" height="13" rx="2"></rect>
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
            </svg>
            Copy
          </button>
          <button type="button" class="msg-action-btn retry-btn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8"></path>
              <path d="M3 3v5h5"></path>
            </svg>
            Ask again
          </button>
        </div>
      </div>
    `;

    // Wire copy answer button
    node.querySelector(".copy-answer-btn").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(answer);
        showToast("Answer copied to clipboard.", "success");
      } catch {
        showToast("Could not access clipboard.", "error");
      }
    });

    // Wire retry button
    node.querySelector(".retry-btn").addEventListener("click", () => {
      submitQuestion(originalQuestion);
    });

    // Wire code block copy buttons
    node.querySelectorAll(".code-copy-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const code = btn.closest(".code-block-wrap")?.querySelector("code")?.textContent || "";
        try {
          await navigator.clipboard.writeText(code);
          btn.textContent = "Copied!";
          setTimeout(() => (btn.textContent = "Copy"), 1500);
        } catch {
          btn.textContent = "Failed";
        }
      });
    });

    el.messageList.appendChild(node);
    state.messages.push({ role: "assistant", text: answer, sources });
  }

  function appendErrorMessage(message, originalQuestion) {
    const node = document.createElement("div");
    node.className = "message assistant";
    node.innerHTML = `
      <div class="msg-avatar" aria-hidden="true">${botIconSvg()}</div>
      <div class="msg-content error">
        <div class="msg-header">
          <span class="msg-author">Unable to answer</span>
        </div>
        <div class="msg-body"><p>${escapeHtml(message)}</p></div>
        <div class="msg-actions">
          <button type="button" class="msg-action-btn retry-btn">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8"></path>
              <path d="M3 3v5h5"></path>
            </svg>
            Retry
          </button>
          <button type="button" class="msg-action-btn open-settings-btn">API Settings</button>
        </div>
      </div>
    `;
    node.querySelector(".retry-btn").addEventListener("click", () => {
      submitQuestion(originalQuestion);
    });
    node.querySelector(".open-settings-btn").addEventListener("click", openSettingsModal);
    el.messageList.appendChild(node);
  }

  function botIconSvg() {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 3l1.6 4.8L18.4 9.4l-4.8 1.6L12 15.8l-1.6-4.8-4.8-1.6 4.8-1.6L12 3Z"></path>
    </svg>`;
  }

  /* ----------------------------------------------------------
     Lightweight Safe Markdown Renderer (XSS-safe)
  ---------------------------------------------------------- */
  function renderMarkdown(raw) {
    // Strip any <think>...</think> reasoning blocks if an LLM emits them
    const cleaned = String(raw || "").replace(/<think>[\s\S]*?<\/think>/gi, "").trim();

    const codeBlocks = [];
    const withPlaceholders = cleaned.replace(
      /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g,
      (_, lang, code) => {
        const idx = codeBlocks.length;
        const safeLang = escapeHtml(lang || "text");
        const safeCode = escapeHtml(code.replace(/\n$/, ""));
        codeBlocks.push(
          `<div class="code-block-wrap">
            <div class="code-block-head">
              <span>${safeLang}</span>
              <button type="button" class="code-copy-btn">Copy</button>
            </div>
            <pre><code>${safeCode}</code></pre>
          </div>`
        );
        return `@@CODEBLOCK_${idx}@@`;
      }
    );

    const lines = escapeHtml(withPlaceholders).split(/\r?\n/);
    let html = "";
    let inUl = false;
    let inOl = false;

    const closeLists = () => {
      if (inUl) {
        html += "</ul>";
        inUl = false;
      }
      if (inOl) {
        html += "</ol>";
        inOl = false;
      }
    };

    for (const line of lines) {
      const trimmed = line.trim();

      if (!trimmed) {
        closeLists();
        continue;
      }

      const codeMatch = trimmed.match(/^@@CODEBLOCK_(\d+)@@$/);
      if (codeMatch) {
        closeLists();
        html += codeBlocks[Number(codeMatch[1])];
        continue;
      }

      const h3 = trimmed.match(/^###\s+(.*)$/);
      const h2 = trimmed.match(/^##\s+(.*)$/);
      const h1 = trimmed.match(/^#\s+(.*)$/);
      if (h3 || h2 || h1) {
        closeLists();
        const tag = h1 ? "h1" : h2 ? "h2" : "h3";
        const content = (h1 || h2 || h3)[1];
        html += `<${tag}>${formatInline(content)}</${tag}>`;
        continue;
      }

      const bq = trimmed.match(/^&gt;\s+(.*)$/);
      if (bq) {
        closeLists();
        html += `<blockquote>${formatInline(bq[1])}</blockquote>`;
        continue;
      }

      const ul = trimmed.match(/^[-*•]\s+(.*)$/);
      if (ul) {
        if (inOl) {
          html += "</ol>";
          inOl = false;
        }
        if (!inUl) {
          html += "<ul>";
          inUl = true;
        }
        html += `<li>${formatInline(ul[1])}</li>`;
        continue;
      }

      const ol = trimmed.match(/^\d+\.\s+(.*)$/);
      if (ol) {
        if (inUl) {
          html += "</ul>";
          inUl = false;
        }
        if (!inOl) {
          html += "<ol>";
          inOl = true;
        }
        html += `<li>${formatInline(ol[1])}</li>`;
        continue;
      }

      closeLists();
      html += `<p>${formatInline(trimmed)}</p>`;
    }

    closeLists();
    return html;
  }

  function formatInline(text) {
    return text
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/__([^_]+)__/g, "<strong>$1</strong>")
      .replace(/(^|\s)\*([^*]+)\*(?=\s|$|[.,!?;:])/g, "$1<em>$2</em>");
  }

  /* ----------------------------------------------------------
     Modals: Settings & PDF Preview
  ---------------------------------------------------------- */
  function openSettingsModal() {
    el.apiBaseInput.value = state.apiBase;
    updateEndpointPreview();
    el.connTestResult.textContent =
      "Leave blank to use the same origin serving this page.";
    el.connTestResult.className = "field-help";
    el.settingsModal.classList.remove("hidden");
  }

  function updateEndpointPreview() {
    const base = el.apiBaseInput.value.trim().replace(/\/+$/, "");
    el.previewUploadUrl.textContent = `${base}${UPLOAD_PATH}`;
    el.previewAskUrl.textContent = `${base}${ASK_PATH}`;
  }

  function saveSettings() {
    state.apiBase = el.apiBaseInput.value.trim().replace(/\/+$/, "");
    localStorage.setItem(STORAGE_KEYS.apiBase, state.apiBase);
    updateApiIndicator();
    closeModal("settingsModal");
    showToast("API settings saved.", "success");
    checkHealthSilently();
  }

  async function testConnection() {
    const base = el.apiBaseInput.value.trim().replace(/\/+$/, "");
    el.connTestResult.textContent = "Checking connection…";
    el.connTestResult.className = "field-help";
    try {
      const res = await fetch(`${base}/actuator/health`, { method: "GET" });
      if (res.ok) {
        el.connTestResult.textContent = "Connected! Backend health endpoint responded OK.";
        el.connTestResult.className = "field-help ok";
        setApiStatus("online");
      } else {
        el.connTestResult.textContent = `Server reached, returned HTTP ${res.status}.`;
        el.connTestResult.className = "field-help err";
      }
    } catch {
      el.connTestResult.textContent =
        "Could not reach /actuator/health. Verify URL, server status, and CORS.";
      el.connTestResult.className = "field-help err";
      setApiStatus("offline");
    }
  }

  async function checkHealthSilently() {
    try {
      const res = await fetch(buildUrl("/actuator/health"), { method: "GET" });
      setApiStatus(res.ok ? "online" : "offline");
    } catch {
      setApiStatus("offline");
    }
  }

  function setApiStatus(status) {
    el.apiDot.classList.remove("online", "offline");
    if (status === "online" || status === "offline") {
      el.apiDot.classList.add(status);
    }
  }

  function openPdfPreview(doc) {
    const url = state.sessionBlobUrls.get(doc.id);
    if (!url) {
      showToast("Preview is available for PDFs uploaded during this session.", "info");
      return;
    }
    el.previewTitle.textContent = doc.name;
    el.previewMeta.textContent = formatBytes(doc.size);
    el.previewOpenTab.href = url;
    el.pdfFrame.src = url;
    el.previewModal.classList.remove("hidden");
  }

  function closeModal(id) {
    const modal = document.getElementById(id);
    if (!modal) return;
    modal.classList.add("hidden");
    if (id === "previewModal") {
      el.pdfFrame.src = "about:blank";
    }
  }

  /* ----------------------------------------------------------
     Toast Notifications
  ---------------------------------------------------------- */
  function showToast(message, type = "info") {
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    el.toastContainer.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = "0";
      toast.style.transform = "translateX(12px)";
      toast.style.transition = "all 200ms ease";
      setTimeout(() => toast.remove(), 220);
    }, 3600);
  }

  // Boot
  init();
})();
