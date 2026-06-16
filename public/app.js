// Application State
let monitorsData = [];
let historyData = {}; // Store aggregated history globally
let incidentsData = []; // Store incidents globally
let dashboardConfig = null; // Store config globally
let currentFilter = "all";
let searchQuery = "";
let countdownTime = 20;
let timerInterval = null;
let currentView = "d"; // "d" or "m"
const CHECK_INTERVAL_SEC = 60;

// DOM Elements
const serversGrid = document.getElementById("servers-grid");
const searchInput = document.getElementById("search-input");
const filterButtons = document.querySelectorAll(".filter-btn");
const manualRefreshBtn = document.getElementById("manual-refresh-btn");
const sourceBadge = document.getElementById("source-badge");
const sourceText = document.getElementById("source-text");
const statusBanner = document.getElementById("status-banner");
const bannerIconInner = document.getElementById("banner-icon-inner");
const bannerTitle = document.getElementById("banner-title");
const incidentsList = document.getElementById("incidents-list");

// DOM Elements for Ticket / Issue Form
const ticketModal = document.getElementById("ticket-modal");
const openTicketModalBtn = document.getElementById("open-ticket-modal-btn");
const closeTicketModalBtn = document.getElementById("close-ticket-modal-btn");
const cancelTicketBtn = document.getElementById("cancel-ticket-btn");
const ticketForm = document.getElementById("ticket-form");
const formFields = document.getElementById("form-fields");
const ticketSuccess = document.getElementById("ticket-success");
const successCloseBtn = document.getElementById("success-close-btn");
const submitTicketBtn = document.getElementById("submit-ticket-btn");
const operatorChips = document.querySelectorAll("#operator-chips .chip");
const deviceChips = document.querySelectorAll("#device-chips .chip");
const locationChips = document.querySelectorAll("#location-chips .chip");
const ticketOperatorInput = document.getElementById("ticket-operator");
const ticketDeviceInput = document.getElementById("ticket-device");
const ticketLocationInput = document.getElementById("ticket-location");
const ticketServerSelect = document.getElementById("ticket-server");

// Initialize Application
function init() {
    // Event Listeners
    searchInput.addEventListener("input", handleSearch);
    filterButtons.forEach(btn => btn.addEventListener("click", handleFilter));
    manualRefreshBtn.addEventListener("click", triggerManualRefresh);

    const viewButtons = document.querySelectorAll(".view-btn");
    viewButtons.forEach(btn => btn.addEventListener("click", handleViewChange));

    // Dismiss tooltip on clicking outside
    document.addEventListener("click", (e) => {
        if (!e.target.closest(".timeline-bar")) {
            document.querySelectorAll(".timeline-bar").forEach(b => {
                b.classList.remove("tooltip-active");
            });
            hideGlobalTooltip();
        }
    });

    // Modal Event Listeners
    if (openTicketModalBtn) openTicketModalBtn.addEventListener("click", openModal);
    if (closeTicketModalBtn) closeTicketModalBtn.addEventListener("click", closeModal);
    if (cancelTicketBtn) cancelTicketBtn.addEventListener("click", closeModal);
    if (successCloseBtn) successCloseBtn.addEventListener("click", closeModal);

    // Close modal on Escape key press
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && ticketModal && ticketModal.classList.contains("active")) {
            closeModal();
        }
    });

    // Close modal when clicking outside card
    if (ticketModal) {
        ticketModal.addEventListener("click", (e) => {
            if (e.target === ticketModal) {
                closeModal();
            }
        });
    }

    if (ticketForm) {
        ticketForm.addEventListener("submit", handleTicketSubmit);
    }

    // Custom Chip Event Listeners
    operatorChips.forEach(chip => {
        chip.addEventListener("click", () => {
            operatorChips.forEach(c => c.classList.remove("selected"));
            chip.classList.add("selected");
            ticketOperatorInput.value = chip.dataset.value;
            document.getElementById("operator-chips").parentElement.classList.remove("invalid");
        });
    });

    deviceChips.forEach(chip => {
        chip.addEventListener("click", () => {
            deviceChips.forEach(c => c.classList.remove("selected"));
            chip.classList.add("selected");
            ticketDeviceInput.value = chip.dataset.value;
            document.getElementById("device-chips").parentElement.classList.remove("invalid");
        });
    });

    locationChips.forEach(chip => {
        chip.addEventListener("click", () => {
            locationChips.forEach(c => c.classList.remove("selected"));
            chip.classList.add("selected");
            ticketLocationInput.value = chip.dataset.value;
            document.getElementById("location-chips").parentElement.classList.remove("invalid");
        });
    });

    // Clear validation borders on input
    const clientInput = document.getElementById("ticket-client");
    if (clientInput) {
        clientInput.addEventListener("input", (e) => {
            e.target.parentElement.classList.remove("invalid");
        });
    }
    if (ticketServerSelect) {
        ticketServerSelect.addEventListener("change", (e) => {
            e.target.parentElement.classList.remove("invalid");
        });
    }
    const descInput = document.getElementById("ticket-description");
    if (descInput) {
        descInput.addEventListener("input", (e) => {
            e.target.parentElement.classList.remove("invalid");
        });
    }

    // Toggle active incidents inside status banner on click
    const statusBannerHeader = document.getElementById("status-banner-header");
    const activeIncidentsContainer = document.getElementById("active-incidents-container");
    if (statusBannerHeader && activeIncidentsContainer) {
        statusBannerHeader.addEventListener("click", () => {
            if (statusBanner.classList.contains("clickable")) {
                const isExpanded = statusBanner.classList.toggle("expanded");
                if (isExpanded) {
                    activeIncidentsContainer.classList.remove("hidden");
                } else {
                    activeIncidentsContainer.classList.add("hidden");
                }
            }
        });
    }

    // Initial Fetch
    fetchStatus().then(() => {
        if (dashboardConfig && (dashboardConfig.defaultView === "d" || dashboardConfig.defaultView === "m")) {
            currentView = dashboardConfig.defaultView;
            const viewButtons = document.querySelectorAll(".view-btn");
            viewButtons.forEach(btn => {
                if (btn.dataset.view === currentView) {
                    btn.classList.add("active");
                } else {
                    btn.classList.remove("active");
                }
            });
            renderMonitors();
        }
    });
}

// Helper to clean up technical monitor names into country names with ISO codes for flags
function formatMonitorName(name) {
    if (!name) return { name: "", code: "" };
    const nameUpper = name.trim().toUpperCase();

    // Dynamic config mapping
    if (window.dashboardConfig && Array.isArray(window.dashboardConfig.monitorMap)) {
        for (const item of window.dashboardConfig.monitorMap) {
            const patternUpper = item.pattern.trim().toUpperCase();
            if (nameUpper.includes(patternUpper)) {
                return { name: item.name, code: item.code || "" };
            }
        }
    }

    // Hardcoded defaults fallback
    if (nameUpper.includes("DE 443") || nameUpper === "DE" || nameUpper.includes("DE")) {
        return { name: "Германия", code: "de" };
    }
    if (nameUpper.includes("FI 443") || nameUpper === "FI" || nameUpper.includes("FI")) {
        return { name: "Финляндия", code: "fi" };
    }
    if (nameUpper.includes("NL 443") || nameUpper === "NL" || nameUpper.includes("NL")) {
        return { name: "Нидерланды", code: "nl" };
    }
    if (nameUpper.includes("SE 443") || nameUpper === "SE" || nameUpper.includes("SE")) {
        return { name: "Швеция", code: "se" };
    }
    return { name: name, code: "" };
}

// Fetch Status from Express API Gateway (proxies Gatus)
async function fetchStatus() {
    showLoading();

    try {
        const response = await fetch("/api/status");
        let statusData;
        try {
            statusData = await response.json();
        } catch (e) {
            throw new Error("Не удалось разобрать JSON-ответ сервера.");
        }

        if (response.ok && statusData && statusData.success) {
            monitorsData = statusData.monitors;
            historyData = statusData.history || {}; // Store aggregated history globally
            incidentsData = statusData.incidents || []; // Store incidents globally

            dashboardConfig = statusData.config || null;
            window.dashboardConfig = dashboardConfig;

            // Apply configuration dynamically
            if (dashboardConfig) {
                if (dashboardConfig.title) {
                    document.title = dashboardConfig.title;
                    const titleEl = document.getElementById("dashboard-title");
                    if (titleEl) titleEl.textContent = dashboardConfig.title;
                }
                if (dashboardConfig.footerText) {
                    const footerP = document.querySelector(".status-footer p:first-child");
                    if (footerP) footerP.textContent = dashboardConfig.footerText;
                }
                const reportBtn = document.getElementById("open-ticket-modal-btn");
                if (reportBtn) {
                    if (dashboardConfig.showReportBtn === false) {
                        reportBtn.style.display = "none";
                    } else {
                        reportBtn.style.display = "flex";
                    }
                }

                // Dynamic toolbar monthly view button text
                const viewMonthBtn = document.querySelector('.view-btn[data-view="m"]');
                if (viewMonthBtn) {
                    const historyDays = dashboardConfig.historyDays ? Number(dashboardConfig.historyDays) : 60;
                    viewMonthBtn.textContent = `За ${historyDays} дней`;
                }

                // Apply announcement banner configuration
                const announceBanner = document.getElementById("announcement-banner");
                const announceText = document.getElementById("announcement-text");
                const announceIcon = document.getElementById("announcement-icon-inner");
                if (announceBanner && announceText) {
                    const ann = dashboardConfig.announcement;
                    if (ann && ann.enabled && ann.text) {
                        announceText.textContent = ann.text;
                        announceBanner.className = "announcement-banner"; // reset type classes

                        const type = ann.type || "info";
                        announceBanner.classList.add(type);

                        if (announceIcon) {
                            if (type === "warning") {
                                announceIcon.className = "fa-solid fa-triangle-exclamation";
                            } else if (type === "danger" || type === "error") {
                                announceIcon.className = "fa-solid fa-circle-exclamation";
                            } else {
                                announceIcon.className = "fa-solid fa-circle-info";
                            }
                        }
                    } else {
                        announceBanner.className = "announcement-banner hidden";
                    }
                }

                // Apply support direct links configuration
                const supportBlock = document.getElementById("modal-support-info");
                const supportLink = document.getElementById("support-link");
                const supportEmail = document.getElementById("support-email");
                const supportKb = document.getElementById("support-kb");
                if (supportBlock && (supportLink || supportEmail || supportKb) && dashboardConfig.support) {
                    const sup = dashboardConfig.support;
                    let hasSupport = false;

                    if (supportLink) {
                        if (sup.url) {
                            supportLink.href = sup.url;
                            const labelSpan = supportLink.querySelector("span");
                            if (labelSpan) labelSpan.textContent = sup.text || "Поддержка";
                            supportLink.style.display = "inline-flex";
                            hasSupport = true;
                        } else {
                            supportLink.style.display = "none";
                        }
                    }

                    if (supportEmail) {
                        if (sup.email) {
                            supportEmail.href = `mailto:${sup.email}`;
                            const labelSpan = supportEmail.querySelector("span");
                            if (labelSpan) labelSpan.textContent = sup.email;
                            supportEmail.style.display = "inline-flex";
                            hasSupport = true;
                        } else {
                            supportEmail.style.display = "none";
                        }
                    }

                    if (supportKb) {
                        if (sup.kbUrl) {
                            supportKb.href = sup.kbUrl;
                            const labelSpan = supportKb.querySelector("span");
                            if (labelSpan) labelSpan.textContent = sup.kbText || "База знаний";
                            supportKb.style.display = "inline-flex";
                            hasSupport = true;
                        } else {
                            supportKb.style.display = "none";
                        }
                    }

                    if (hasSupport) {
                        supportBlock.classList.remove("hidden");
                    } else {
                        supportBlock.classList.add("hidden");
                    }
                }

                // Show/hide incidents section
                const incidentsSection = document.querySelector(".incidents-section");
                if (incidentsSection) {
                    if (dashboardConfig.ui && dashboardConfig.ui.showIncidents === false) {
                        incidentsSection.style.display = "none";
                    } else {
                        incidentsSection.style.display = "block";
                    }
                }

                // Apply footer links configuration
                const footerLinksContainer = document.getElementById("footer-links");
                if (footerLinksContainer) {
                    if (Array.isArray(dashboardConfig.customLinks) && dashboardConfig.customLinks.length > 0) {
                        footerLinksContainer.innerHTML = dashboardConfig.customLinks.map(link =>
                            `<a href="${escapeHTML(link.url)}" target="_blank">${escapeHTML(link.name)}</a>`
                        ).join("");
                        footerLinksContainer.classList.remove("hidden");
                    } else {
                        footerLinksContainer.innerHTML = "";
                        footerLinksContainer.classList.add("hidden");
                    }
                }
            }

            updateSourceBadge(statusData.source);
            updateMaintenanceBanner(statusData.maintenances);
            renderMonitors();
            updateOverallStatusBanner();
            renderIncidents(statusData.incidents);
            populateServerDropdown();
        } else {
            const msg = statusData && statusData.message ? statusData.message : `Ошибка: Статус ${response.status}`;
            throw new Error(msg);
        }
    } catch (error) {
        console.error("Error fetching status logs:", error);
        showErrorBanner(error.message);
    } finally {
        resetTimer();
    }
}

// Show skeletons while loading
function showLoading() {
    serversGrid.innerHTML = `
        <div class="skeleton-row"></div>
        <div class="skeleton-row"></div>
        <div class="skeleton-row"></div>
    `;
}

// Update source badge (Gatus Live vs Demo Mode)
function updateSourceBadge(source) {
    sourceBadge.className = "source-badge";
    if (source.includes("uptime-kuma") || source === "gatus") {
        sourceBadge.classList.add("live");
        sourceText.textContent = "Онлайн";
        sourceBadge.title = "Прямое подключение";
    } else {
        sourceBadge.classList.add("demo");
        sourceText.textContent = "Демо-режим";
        sourceBadge.title = "...";
    }
}

// Update System Header banner based on active states and incident severities
function updateOverallStatusBanner() {
    const activeIncidents = incidentsData.filter(inc => inc.status !== "resolved");
    let maxSeverityVal = 0;
    let maxSeverityInc = null;

    const severityValues = {
        "operational": 0,
        "maintenance": 1,
        "degraded": 2,
        "partial_outage": 3,
        "major_outage": 4
    };

    activeIncidents.forEach(inc => {
        const val = severityValues[inc.severity] || 0;
        if (val > maxSeverityVal) {
            maxSeverityVal = val;
            maxSeverityInc = inc;
        }
    });

    statusBanner.className = "status-banner";

    if (maxSeverityVal >= 4) {
        statusBanner.classList.add("outage");
        bannerIconInner.className = "fa-solid fa-triangle-exclamation";
        bannerTitle.textContent = maxSeverityInc ? `Критический сбой: ${maxSeverityInc.title}` : "Критический сбой в работе систем";
    } else if (maxSeverityVal === 3) {
        statusBanner.classList.add("warning");
        bannerIconInner.className = "fa-solid fa-circle-info";
        bannerTitle.textContent = maxSeverityInc ? `Частичный сбой: ${maxSeverityInc.title}` : "Обнаружены частичные сбои в работе сети";
    } else if (maxSeverityVal === 2) {
        statusBanner.classList.add("warning");
        bannerIconInner.className = "fa-solid fa-circle-info";
        bannerTitle.textContent = maxSeverityInc ? `Снижена скорость: ${maxSeverityInc.title}` : "Наблюдается снижение производительности";
    } else if (maxSeverityVal === 1) {
        statusBanner.classList.add("maint");
        bannerIconInner.className = "fa-solid fa-screwdriver-wrench";
        bannerTitle.textContent = maxSeverityInc ? `Техработы: ${maxSeverityInc.title}` : "Проводится плановое обслуживание некоторых серверов";
    } else {
        // Fallback to offline monitors count check if no active incidents override it
        const activeMonitors = monitorsData.filter(m => m.active);
        const totalActive = activeMonitors.length;
        const offlineCount = activeMonitors.filter(m => m.status === 0).length;
        const maintCount = activeMonitors.filter(m => m.status === 2).length;

        if (offlineCount === 0 && maintCount === 0) {
            statusBanner.classList.add("operational");
            bannerIconInner.className = "fa-solid fa-check";
            bannerTitle.textContent = "Все системы работают исправно";
        } else if (offlineCount > 0 && offlineCount < totalActive) {
            statusBanner.className = "status-banner warning";
            bannerIconInner.className = "fa-solid fa-circle-info";
            bannerTitle.textContent = `Обнаружены частичные сбои (недоступно серверов: ${offlineCount})`;
        } else if (offlineCount === totalActive && totalActive > 0) {
            statusBanner.className = "status-banner outage";
            bannerIconInner.className = "fa-solid fa-triangle-exclamation";
            bannerTitle.textContent = "Критический сбой в работе систем";
        } else {
            statusBanner.classList.add("operational");
            bannerIconInner.className = "fa-solid fa-check";
            bannerTitle.textContent = "Проводится плановое обслуживание некоторых серверов";
        }
    }
}

// Show Error layout
function showErrorBanner(message) {
    serversGrid.innerHTML = `
        <div class="error-container" style="text-align: center; padding: 48px 24px;">
            <i class="fa-solid fa-circle-exclamation" style="font-size: 42px; color: var(--color-down); margin-bottom: 16px; display: inline-block;"></i>
            <h3 style="color: var(--color-text-title); font-size: 16px; font-weight: 600; margin-bottom: 8px;">Не удалось загрузить статус систем</h3>
            <p style="color: var(--color-text-muted); font-size: 13px; max-width: 450px; margin: 0 auto 20px auto; line-height: 1.5;">${message || "Не удалось установить соединение с сервером мониторинга."}</p>
            <button onclick="triggerManualRefresh()" style="background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.2); color: var(--color-down); padding: 8px 18px; border-radius: 6px; font-size: 12px; font-weight: 500; cursor: pointer; transition: all 0.2s ease;" onmouseover="this.style.background='rgba(239, 68, 68, 0.15)'" onmouseout="this.style.background='rgba(239, 68, 68, 0.1)'">Повторить попытку</button>
        </div>
    `;
    statusBanner.className = "status-banner outage";
    bannerIconInner.className = "fa-solid fa-triangle-exclamation";
    bannerTitle.textContent = "Ошибка получения данных от бэкенда";
}

// Render service timelines
function renderMonitors() {
    let filtered = monitorsData;

    // Filter by tab
    if (currentFilter === "online") {
        filtered = filtered.filter(m => m.status === 1);
    } else if (currentFilter === "offline") {
        filtered = filtered.filter(m => m.status === 0);
    } else if (currentFilter === "maintenance") {
        filtered = filtered.filter(m => m.status === 2);
    }

    // Filter by search query
    if (searchQuery.trim() !== "") {
        const query = searchQuery.toLowerCase();
        filtered = filtered.filter(m => {
            const formatted = formatMonitorName(m.name);
            return (m.name && m.name.toLowerCase().includes(query)) ||
                (formatted && formatted.name && formatted.name.toLowerCase().includes(query)) ||
                (m.type && m.type.toLowerCase().includes(query)) ||
                (m.msg && m.msg.toLowerCase().includes(query));
        });
    }

    if (filtered.length === 0) {
        serversGrid.innerHTML = `
            <div style="text-align: center; padding: 60px; color: var(--color-text-muted); font-size: 13px;">
                <p>Нет серверов, соответствующих заданным критериям.</p>
            </div>
        `;
        return;
    }

    // Group monitors by group property
    const groups = {};
    filtered.forEach(monitor => {
        const grpName = monitor.group || "Основные сервисы";
        if (!groups[grpName]) {
            groups[grpName] = [];
        }
        groups[grpName].push(monitor);
    });

    serversGrid.innerHTML = "";

    // Render grouped monitors
    Object.keys(groups).sort().forEach(grpName => {
        const monitorList = groups[grpName];

        // Lookup display name and icon from groupMap config
        const groupConfig = (dashboardConfig && dashboardConfig.groupMap && dashboardConfig.groupMap[grpName]) || {};
        const displayName = groupConfig.name || grpName;
        const iconClass = groupConfig.icon || "fa-solid fa-layer-group";

        // Create group container elements
        const groupWrapper = document.createElement("div");
        groupWrapper.className = "service-group";

        const groupHeader = document.createElement("div");
        groupHeader.className = "service-group-header";
        groupHeader.innerHTML = `
            <div class="group-title-left">
                <span class="group-title-text">${displayName}</span>
                <span class="group-count-badge">${monitorList.length}</span>
            </div>
            <i class="fa-solid fa-chevron-down group-toggle-icon"></i>
        `;

        const listWrapper = document.createElement("div");
        listWrapper.className = "services-list-wrapper group-content active";

        const listGrid = document.createElement("div");
        listGrid.className = "services-list";

        monitorList.forEach(monitor => {
            const row = createMonitorRow(monitor);
            listGrid.appendChild(row);
        });

        listWrapper.appendChild(listGrid);
        groupWrapper.appendChild(groupHeader);
        groupWrapper.appendChild(listWrapper);
        serversGrid.appendChild(groupWrapper);

        // Click handler to toggle group visibility (collapse/expand)
        groupHeader.addEventListener("click", () => {
            const isActive = listWrapper.classList.contains("active");
            const icon = groupHeader.querySelector(".group-toggle-icon");
            if (isActive) {
                listWrapper.classList.remove("active");
                if (icon) icon.className = "fa-solid fa-chevron-right group-toggle-icon";
            } else {
                listWrapper.classList.add("active");
                if (icon) icon.className = "fa-solid fa-chevron-down group-toggle-icon";
            }
        });
    });
}

// Generate Google-style horizontal row with 90 timeline bars using real heartbeat history
function createMonitorRow(monitor) {
    const row = document.createElement("div");
    row.className = "service-row";

    // Detect highest active incident severity affecting this monitor
    const activeIncidents = incidentsData.filter(inc => inc.status !== "resolved");
    let maxMonitorSeverity = null;
    let maxMonitorSeverityVal = 0;

    const severityValues = {
        "operational": 0,
        "maintenance": 1,
        "degraded": 2,
        "partial_outage": 3,
        "major_outage": 4
    };

    activeIncidents.forEach(inc => {
        if (inc.affectedServers && (inc.affectedServers.includes(monitor.id) || inc.affectedServers.includes(monitor.name))) {
            const val = severityValues[inc.severity] || 0;
            if (val > maxMonitorSeverityVal) {
                maxMonitorSeverityVal = val;
                maxMonitorSeverity = inc.severity;
            }
        }
    });

    if (maxMonitorSeverity) {
        row.classList.add(`severity-border-${maxMonitorSeverity}`);
    }

    // Status formatting
    let statusClass = "offline";
    let statusText = "Недоступен";
    if (monitor.status === 1) {
        statusClass = "online";
        statusText = "Работает";
    } else if (monitor.status === 2) {
        statusClass = "maint";
        statusText = "Техработы";
    }

    const checkDate = new Date(monitor.lastChecked);
    const timeString = checkDate.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const tzLabel = getLocalTimezoneLabel(checkDate);
    const tzDisplay = tzLabel ? ` (${tzLabel})` : "";

    // Timeline bars (grouped daily/monthly)
    let barsHtml = "";
    const monitorHistory = historyData[monitor.id] || { day: [], month: [] };
    const intervals = currentView === "d" ? monitorHistory.day : monitorHistory.month;

    intervals.forEach(item => {
        let barStatusClass = "no-data";
        let dataAttributes = "";

        if (currentView === "d") {
            // Day item: slot, status, downMin
            if (item.status === "up") barStatusClass = "up";
            else if (item.status === "down") barStatusClass = "down";
            else barStatusClass = "no-data";

            let slotName = item.slot;
            if (item.time) {
                const localDate = new Date(item.time);
                const hoursStr = String(localDate.getHours()).padStart(2, '0');
                const minsStr = String(localDate.getMinutes()).padStart(2, '0');
                slotName = `${hoursStr}:${minsStr}`;
            }

            dataAttributes = `data-slot="${slotName}" data-status="${item.status}" data-down-min="${item.downMin}"`;
        } else {
            // Month item: date, uptime, downMin
            const uptime = item.uptime;
            if (uptime === null) {
                barStatusClass = "no-data";
            } else if (uptime === 100) {
                barStatusClass = "up";
            } else if (uptime >= 95) {
                barStatusClass = "warning";
            } else {
                barStatusClass = "down";
            }

            dataAttributes = `data-date="${item.date}" data-uptime="${uptime !== null ? uptime : 'нет данных'}" data-down-min="${item.downMin}"`;
        }

        barsHtml += `
            <div class="timeline-bar ${barStatusClass}"
                 ${dataAttributes}>
            </div>`;
    });

    const historyDays = (window.dashboardConfig && window.dashboardConfig.historyDays) ? Number(window.dashboardConfig.historyDays) : 60;
    const labelLeft = currentView === "m" ? `${historyDays} дней назад` : "24 часа назад";

    const nameInfo = formatMonitorName(monitor.name);
    const showFlags = !(window.dashboardConfig && window.dashboardConfig.ui && window.dashboardConfig.ui.showFlags === false);
    const flagHtml = (showFlags && nameInfo.code)
        ? `<img src="https://flagcdn.com/w20/${nameInfo.code}.png" class="flag-icon" alt="${nameInfo.code}"> `
        : "";

    let severityBadgeHtml = "";
    if (maxMonitorSeverity) {
        let sevLabel = "Сбой";
        if (maxMonitorSeverity === "maintenance") sevLabel = "Техработы";
        if (maxMonitorSeverity === "degraded") sevLabel = "Замедление";
        if (maxMonitorSeverity === "partial_outage") sevLabel = "Нестабилен";
        if (maxMonitorSeverity === "major_outage") sevLabel = "Отключен";
        severityBadgeHtml = `<span class="server-severity-badge ${maxMonitorSeverity}">${sevLabel}</span>`;
    }

    const uptime1dStr = monitor.uptime1d !== undefined ? monitor.uptime1d.toFixed(2) : "100.00";
    const uptime60dStr = monitor.uptime60d !== undefined ? monitor.uptime60d.toFixed(2) : (monitor.uptime30d !== undefined ? monitor.uptime30d.toFixed(2) : "100.00");

    const showUptime = !(window.dashboardConfig && window.dashboardConfig.ui && window.dashboardConfig.ui.showUptimePercentages === false);
    const uptimeStatsHtml = showUptime ? `
            <div class="uptime-stats">
                <span>1 день: <strong>${uptime1dStr}%</strong></span>
                <span class="separator">|</span>
                <span>${historyDays} дней: <strong>${uptime60dStr}%</strong></span>
            </div>
    ` : "";

    const showPing = !(window.dashboardConfig && window.dashboardConfig.ui && window.dashboardConfig.ui.showPing === false);
    const pingHtml = showPing ? `
                <div class="details-item">
                    <span>Текущий пинг:</span>
                    <span>${monitor.ping !== null ? `${monitor.ping} ms` : "—"}</span>
                </div>
    ` : "";

    row.innerHTML = `
        <div class="service-info-line">
            <span class="service-name">${flagHtml}${nameInfo.name} ${severityBadgeHtml}</span>
            <span class="service-status-text ${statusClass}">${statusText}</span>
        </div>
        
        <div class="timeline-bars">
            ${barsHtml}
        </div>
        
        <div class="timeline-labels">
            <span>${labelLeft}</span>
            ${uptimeStatsHtml}
            <span>Сейчас</span>
        </div>
        
        <div class="service-details">
            <div class="details-grid">
                <div class="details-item">
                    <span>Тип проверки:</span>
                    <span>${monitor.type.toUpperCase()}</span>
                </div>
                ${pingHtml}
                <div class="details-item">
                    <span>Последний ответ:</span>
                    <span>${monitor.msg || "Соединение стабильно"}</span>
                </div>
                <div class="details-item">
                    <span>Время проверки:</span>
                    <span>${timeString}${tzDisplay}</span>
                </div>
            </div>
            <div class="latency-chart-container" id="latency-chart-${monitor.id}"></div>
        </div>
    `;

    // Attach hover and click/touch events to the bars
    const bars = row.querySelectorAll(".timeline-bar");
    bars.forEach(bar => {
        bar.addEventListener("mouseenter", showGlobalTooltip);
        bar.addEventListener("mouseleave", hideGlobalTooltip);

        bar.addEventListener("click", (e) => {
            e.stopPropagation();

            const isTooltipActive = bar.classList.contains("tooltip-active");

            document.querySelectorAll(".timeline-bar").forEach(b => {
                b.classList.remove("tooltip-active");
            });

            if (!isTooltipActive) {
                bar.classList.add("tooltip-active");
                showGlobalTooltip(e);
            } else {
                hideGlobalTooltip();
            }
        });
    });

    // Click handler to toggle expanded details drawer
    row.addEventListener("click", (e) => {
        if (e.target.closest(".timeline-bars") || e.target.closest(".timeline-bar") || e.target.closest(".latency-chart-container")) return;
        
        const isExpanded = row.classList.toggle("expanded");
        if (isExpanded) {
            const chartContainer = row.querySelector(`.latency-chart-container`);
            if (chartContainer) {
                renderLatencyChart(monitor.id, chartContainer);
            }
        }
    });

    return row;
}

// Automatically detect downtime outages from heartbeat series
function getOutageIncidents() {
    const outages = [];

    for (const monitorId in heartbeatsData) {
        const hbList = heartbeatsData[monitorId] || [];
        const monitor = monitorsData.find(m => String(m.id) === String(monitorId));
        if (!monitor) continue;

        const nameInfo = formatMonitorName(monitor.name);
        const cleanedName = nameInfo.name;
        let inOutage = false;
        let outageStart = null;

        for (let i = 0; i < hbList.length; i++) {
            const hb = hbList[i];
            if (hb.status === 0) {
                if (!inOutage) {
                    inOutage = true;
                    outageStart = new Date(hb.time);
                }
            } else {
                if (inOutage) {
                    inOutage = false;
                    const outageEnd = new Date(hb.time);
                    outages.push({
                        monitorName: cleanedName,
                        start: outageStart,
                        end: outageEnd,
                        resolved: true
                    });
                }
            }
        }

        // If currently still down at the end of the history
        if (inOutage) {
            outages.push({
                monitorName: cleanedName,
                start: outageStart,
                end: null,
                resolved: false
            });
        }
    }

    // Sort outages by start date descending
    outages.sort((a, b) => b.start - a.start);
    return outages;
}

function renderIncidents(incidents) {
    const active = (incidents || []).filter(inc => inc.status !== "resolved");
    const resolved = (incidents || []).filter(inc => inc.status === "resolved");

    const severityLabels = {
        'operational': 'Operational',
        'maintenance': 'Maintenance',
        'degraded': 'Degraded',
        'partial_outage': 'Partial Outage',
        'major_outage': 'Major Outage'
    };

    const statusLabels = {
        'created': 'Обнаружен сбой',
        'investigating': 'Расследование',
        'identified': 'Проблема локализована',
        'monitoring': 'Мониторинг исправления',
        'resolved': 'Исправлено'
    };

    let activeHtml = "";
    if (active.length > 0) {
        // Берем самый свежий активный инцидент
        const inc = active[0];

        // Сборка флагов затронутых серверов
        let flagsHtml = "";
        if (inc.affectedServers && inc.affectedServers.length > 0) {
            const flags = inc.affectedServers.map(sid => {
                const s = monitorsData.find(srv => String(srv.id) === String(sid) || srv.name === sid);
                if (!s) return null;
                const nameInfo = formatMonitorName(s.name);
                if (!nameInfo.code) return null;
                return `<img src="https://flagcdn.com/w20/${nameInfo.code}.png" class="incident-flag-icon" alt="${nameInfo.code}" title="${escapeHTML(nameInfo.name)}">`;
            }).filter(Boolean);

            if (flags.length > 0) {
                flagsHtml = `
                    <div class="incident-affected-flags">
                        <div class="flags-list">
                            ${flags.join("")}
                        </div>
                    </div>
                `;
            }
        }

        // Хронологическая цепочка событий (от старых к новым)
        const timelineEvents = [
            {
                status: "created",
                message: inc.content,
                timestamp: inc.createdAt,
                label: "Обнаружен сбой"
            }
        ];

        if (inc.updates && inc.updates.length > 0) {
            inc.updates.forEach(u => {
                timelineEvents.push({
                    status: u.status,
                    message: u.message,
                    timestamp: u.timestamp,
                    label: statusLabels[u.status] || u.status.toUpperCase()
                });
            });
        }

        // Сортируем по возрастанию времени (хронологический порядок)
        timelineEvents.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

        const updatesTimelineHtml = timelineEvents.map((evt, idx) => {
            const date = new Date(evt.timestamp);
            const tStr = date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
            const dStr = date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
            const isLast = idx === timelineEvents.length - 1;

            // Вычисляем время, ушедшее с предыдущего статуса (всегда в минутах)
            let timePassedText = "";
            if (idx > 0) {
                const prevDate = new Date(timelineEvents[idx - 1].timestamp);
                const diffMs = date.getTime() - prevDate.getTime();
                const diffMins = Math.max(1, Math.round(diffMs / 60000));
                timePassedText = `+${diffMins} мин`;
            }

            return `
                <div class="update-timeline-item ${isLast ? 'current-status' : ''}">
                    <div class="update-timeline-marker"></div>
                    <div class="update-timeline-content">
                        <div class="update-timeline-meta">
                            <span class="update-status-badge ${evt.status}">${evt.label}</span>
                            ${timePassedText ? `<span class="update-time-passed">${timePassedText}</span>` : ""}
                            <span class="update-time">${dStr} в ${tStr}</span>
                        </div>
                        <div class="update-timeline-text">${escapeHTML(evt.message)}</div>
                    </div>
                </div>
            `;
        }).join("");

        activeHtml = `
            <div class="active-incident-details">
                ${flagsHtml}
                <div class="inc-card-updates" style="border-top: none; margin-top: 0; padding-top: 0;">
                    <div class="updates-timeline-title"><i class="fa-solid fa-clock-rotate-left"></i> Хронология изменений:</div>
                    <div class="updates-timeline-list">
                        ${updatesTimelineHtml}
                    </div>
                </div>
            </div>
        `;
    }

    // Group resolved incidents by day (max 5 days)
    const today = new Date();
    const daysCount = 5;
    let daysHtml = "";

    for (let dayOffset = 0; dayOffset < daysCount; dayOffset++) {
        const currentDate = new Date();
        currentDate.setDate(today.getDate() - dayOffset);

        // Format date: "12 июня 2026 г."
        const day = currentDate.getDate();
        const months = [
            "января", "февраля", "марта", "апреля", "мая", "июня",
            "июля", "августа", "сентября", "октября", "ноября", "декабря"
        ];
        const month = months[currentDate.getMonth()];
        const year = currentDate.getFullYear();
        const dateStr = `${day} ${month} ${year} г.`;

        let dayIncidentsHtml = "";

        resolved.forEach(inc => {
            const incDate = new Date(inc.createdAt || inc.createdDate);
            if (incDate.toDateString() === currentDate.toDateString()) {
                const timeStr = incDate.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
                const tzLabel = getLocalTimezoneLabel(incDate);
                const tzSuffix = tzLabel ? ` (${tzLabel})` : "";
                dayIncidentsHtml += `
                    <div class="resolved-incident-item">
                        <div class="resolved-header">
                            <span class="resolved-title">${escapeHTML(inc.title)}</span>
                            <span class="resolved-time">${timeStr}${tzSuffix}</span>
                        </div>
                        <p class="resolved-desc">${escapeHTML(inc.content)}</p>
                    </div>
                `;
            }
        });

        daysHtml += `
            <div class="incident-day">
                <div class="incident-date">${dateStr}</div>
                ${dayIncidentsHtml || `<div class="no-incidents">В этот день инцидентов не зарегистрировано.</div>`}
            </div>
        `;
    }

    const activeContainer = document.getElementById("active-incidents-container");
    const bannerToggle = document.getElementById("status-banner-toggle");

    if (activeContainer && bannerToggle) {
        if (active.length > 0) {
            activeContainer.innerHTML = activeHtml;
            bannerToggle.classList.remove("hidden");
            statusBanner.classList.add("clickable");

            if (statusBanner.classList.contains("expanded")) {
                activeContainer.classList.remove("hidden");
            } else {
                activeContainer.classList.add("hidden");
            }
        } else {
            activeContainer.innerHTML = "";
            activeContainer.classList.add("hidden");
            bannerToggle.classList.add("hidden");
            statusBanner.classList.remove("clickable");
            statusBanner.classList.remove("expanded");
        }
    }

    const incidentsList = document.getElementById("incidents-list");
    if (incidentsList) {
        incidentsList.innerHTML = `
            <div class="resolved-incidents-section">
                ${daysHtml}
            </div>
        `;
    }
}

// Handle Search Query
function handleSearch(e) {
    searchQuery = e.target.value;
    renderMonitors();
}

// Handle Tab Filtering
function handleFilter(e) {
    const btn = e.target.closest(".filter-btn");
    if (!btn) return;
    const clickedFilter = btn.dataset.filter;

    if (currentFilter === clickedFilter) {
        // Toggle off: clicked the already active filter, clear filter
        currentFilter = "all";
        btn.classList.remove("active");
    } else {
        // Toggle on: remove active from others, make clicked active
        filterButtons.forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        currentFilter = clickedFilter;
    }
    renderMonitors();
}

// Handle View Resolution (d/m) Selection
function handleViewChange(e) {
    const viewButtons = document.querySelectorAll(".view-btn");
    viewButtons.forEach(btn => btn.classList.remove("active"));
    e.target.classList.add("active");
    currentView = e.target.dataset.view;
    renderMonitors();
}

// Control Auto-Refresh Countdowns
function resetTimer() {
    if (timerInterval) clearInterval(timerInterval);

    const intervalSec = (dashboardConfig && dashboardConfig.refreshInterval) || 30;
    countdownTime = intervalSec;

    timerInterval = setInterval(() => {
        countdownTime--;

        if (countdownTime <= 0) {
            fetchStatus();
            countdownTime = intervalSec;
        }
    }, 1000);
}

// Manual Refresh
function triggerManualRefresh() {
    manualRefreshBtn.classList.add("spinning");
    fetchStatus().finally(() => {
        setTimeout(() => {
            manualRefreshBtn.classList.remove("spinning");
        }, 600);
    });
}

// Populate the Server select dropdown in form
function populateServerDropdown() {
    if (!ticketServerSelect) return;

    // Remember currently selected value
    const currentVal = ticketServerSelect.value;

    ticketServerSelect.innerHTML = `
        <option value="" disabled>Выберите сервер...</option>
        <option value="all">Все серверы / Не знаю</option>
    `;

    monitorsData.forEach(monitor => {
        const nameInfo = formatMonitorName(monitor.name);
        const option = document.createElement("option");
        option.value = monitor.id;
        option.textContent = nameInfo.name;
        ticketServerSelect.appendChild(option);
    });

    // Reapply previously selected value if it still exists
    if (currentVal) {
        ticketServerSelect.value = currentVal;
    } else {
        ticketServerSelect.value = "";
    }
}

// Open reporting modal
function openModal() {
    populateServerDropdown();

    // Reset form elements
    ticketForm.reset();
    operatorChips.forEach(c => c.classList.remove("selected"));
    deviceChips.forEach(c => c.classList.remove("selected"));
    locationChips.forEach(c => c.classList.remove("selected"));
    ticketOperatorInput.value = "";
    ticketDeviceInput.value = "";
    ticketLocationInput.value = "";

    // Clear validation error classes
    document.querySelectorAll("#ticket-form .form-group").forEach(g => g.classList.remove("invalid"));

    // Toggle screens
    formFields.classList.remove("hidden");
    ticketSuccess.classList.add("hidden");

    // Show Modal
    ticketModal.classList.add("active");
    document.body.style.overflow = "hidden"; // Prevent background scrolling
}

// Close reporting modal
function closeModal() {
    ticketModal.classList.remove("active");
    document.body.style.overflow = "";
}

// Handle ticket form submission
async function handleTicketSubmit(e) {
    e.preventDefault();

    let isValid = true;

    // Client Validation
    const clientInput = document.getElementById("ticket-client");
    const clientVal = clientInput ? clientInput.value.trim() : "";
    if (!clientVal) {
        clientInput.parentElement.classList.add("invalid");
        isValid = false;
    }

    // Operator Validation
    const operatorVal = ticketOperatorInput.value;
    if (!operatorVal) {
        document.getElementById("operator-chips").parentElement.classList.add("invalid");
        isValid = false;
    }

    // Device Validation
    const deviceVal = ticketDeviceInput.value;
    if (!deviceVal) {
        document.getElementById("device-chips").parentElement.classList.add("invalid");
        isValid = false;
    }

    // Location Validation
    const locationVal = ticketLocationInput.value;
    if (!locationVal) {
        document.getElementById("location-chips").parentElement.classList.add("invalid");
        isValid = false;
    }

    // Server Validation
    const serverVal = ticketServerSelect.value;
    if (!serverVal) {
        ticketServerSelect.parentElement.classList.add("invalid");
        isValid = false;
    }

    // Description Validation
    const descInput = document.getElementById("ticket-description");
    const descVal = descInput ? descInput.value.trim() : "";
    if (!descVal) {
        descInput.parentElement.classList.add("invalid");
        isValid = false;
    }

    if (!isValid) return;

    // Loading State
    const btnText = submitTicketBtn.querySelector(".btn-text");
    const btnLoader = submitTicketBtn.querySelector(".btn-loader");

    submitTicketBtn.disabled = true;
    if (btnText) btnText.classList.add("hidden");
    if (btnLoader) btnLoader.classList.remove("hidden");

    // Find Server Name
    let serverName = "Все серверы";
    if (serverVal !== "all") {
        const found = monitorsData.find(m => String(m.id) === String(serverVal));
        if (found) {
            const nameInfo = formatMonitorName(found.name);
            serverName = nameInfo.name;
        }
    }

    const websiteInput = document.getElementById("ticket-website");
    const websiteVal = websiteInput ? websiteInput.value : "";

    try {
        const response = await fetch("/api/tickets", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                client: clientVal,
                operator: operatorVal,
                device: deviceVal,
                location: locationVal,
                serverId: serverVal === "all" ? null : serverVal,
                serverName: serverName,
                description: descVal,
                website: websiteVal
            })
        });

        const data = await response.json();
        if (response.ok && data.success) {
            // Success view
            formFields.classList.add("hidden");
            ticketSuccess.classList.remove("hidden");
        } else {
            alert(data.error || "Не удалось сохранить обращение.");
        }
    } catch (error) {
        console.error("Error submitting ticket:", error);
        alert("Произошла сетевая ошибка. Проверьте интернет-соединение.");
    } finally {
        submitTicketBtn.disabled = false;
        if (btnText) btnText.classList.add("hidden");
        if (btnLoader) btnLoader.classList.add("hidden");
    }
}

// Helper to calculate end slot time (+30 minutes)
function getSlotEnd(slot) {
    const parts = slot.split(':');
    if (parts.length !== 2) return slot;
    let h = parseInt(parts[0], 10);
    let m = parseInt(parts[1], 10);
    m += 30;
    if (m >= 60) {
        m -= 60;
        h += 1;
        if (h >= 24) {
            h -= 24;
        }
    }
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

// Helper to format "YYYY-MM-DD" to e.g. "14 мая"
function formatMonthDate(dateStr) {
    const parts = dateStr.split('-');
    if (parts.length !== 3) return dateStr;
    const day = parseInt(parts[2], 10);
    const monthIndex = parseInt(parts[1], 10) - 1;
    const months = [
        "января", "февраля", "марта", "апреля", "мая", "июня",
        "июля", "августа", "сентября", "октября", "ноября", "декабря"
    ];
    return `${day} ${months[monthIndex]}`;
}

// Format downtime duration in minutes into e.g. "X мин" or "Xч Yмин"
function formatDuration(minutes) {
    if (minutes <= 0) return "без сбоев";
    if (minutes < 60) {
        return `${minutes} мин`;
    }
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    if (m === 0) {
        return `${h}ч`;
    }
    return `${h}ч ${m}мин`;
}

// Helper to get local timezone label (e.g. "МСК" or "GMT+3")
function getLocalTimezoneLabel(date = new Date()) {
    try {
        const parts = new Intl.DateTimeFormat("ru-RU", { timeZoneName: "short" }).formatToParts(date);
        const part = parts.find(p => p.type === "timeZoneName");
        return part ? part.value : "";
    } catch (e) {
        return "";
    }
}

// Global Tooltip Management Functions
const globalTooltip = document.getElementById("global-tooltip");

function showGlobalTooltip(e) {
    const bar = e.currentTarget;

    if (globalTooltip) {
        const slot = bar.getAttribute("data-slot");

        if (slot) {
            // Day view tooltip: slot, status, down-min
            const downMin = parseInt(bar.getAttribute("data-down-min"), 10) || 0;
            const status = bar.getAttribute("data-status");
            const slotEnd = getSlotEnd(slot);
            const rangeStr = `${slot}–${slotEnd}`;

            let contentHtml = "";
            if (status === "nodata") {
                contentHtml = `<span class="global-tooltip-value">нет данных</span>`;
            } else if (downMin === 0) {
                contentHtml = `<span class="global-tooltip-value up">без сбоев</span>`;
            } else {
                contentHtml = `<span class="global-tooltip-value down">простой: ${downMin} мин</span>`;
            }

            globalTooltip.innerHTML = `
                <div class="global-tooltip-date">${rangeStr}</div>
                <div class="global-tooltip-row">
                    ${contentHtml}
                </div>
            `;
        } else {
            // Month view tooltip: date, uptime, down-min
            const dateStr = bar.getAttribute("data-date");
            const uptimeStr = bar.getAttribute("data-uptime");
            const downMin = parseInt(bar.getAttribute("data-down-min"), 10) || 0;
            const formattedDate = formatMonthDate(dateStr);

            if (uptimeStr === "нет данных") {
                globalTooltip.innerHTML = `
                    <div class="global-tooltip-date">${formattedDate}</div>
                    <div class="global-tooltip-row">
                        <span class="global-tooltip-value">нет данных</span>
                    </div>
                `;
            } else {
                const uptimeVal = parseFloat(uptimeStr);
                const isUp = uptimeVal === 100;
                const uptimeClass = isUp ? "up" : "down";
                const downtimeText = downMin > 0 ? `простой: ${formatDuration(downMin)}` : "без сбоев";
                const downtimeClass = downMin > 0 ? "down" : "up";

                globalTooltip.innerHTML = `
                    <div class="global-tooltip-date">${formattedDate}</div>
                    <div class="global-tooltip-row">
                        <span class="global-tooltip-label">Аптайм:</span>
                        <span class="global-tooltip-value ${uptimeClass}">${uptimeVal.toFixed(1)}%</span>
                    </div>
                    <div class="global-tooltip-row">
                        <span class="global-tooltip-value ${downtimeClass}">${downtimeText}</span>
                    </div>
                `;
            }
        }

        globalTooltip.classList.remove("hidden");

        const barRect = bar.getBoundingClientRect();
        const tooltipRect = globalTooltip.getBoundingClientRect();

        const left = barRect.left + (barRect.width / 2) - (tooltipRect.width / 2);
        const top = barRect.top - tooltipRect.height - 8 + window.scrollY;

        const constrainedLeft = Math.max(10, Math.min(window.innerWidth - tooltipRect.width - 10, left));

        globalTooltip.style.left = `${constrainedLeft}px`;
        globalTooltip.style.top = `${top}px`;
        globalTooltip.classList.add("active");
    }
}

function hideGlobalTooltip() {
    if (globalTooltip) {
        globalTooltip.classList.remove("active");
        globalTooltip.classList.add("hidden");
    }
}

}

function updateMaintenanceBanner(maintenances) {
    const banner = document.getElementById("maintenance-banner");
    const titleEl = document.getElementById("maintenance-title-text");
    const descEl = document.getElementById("maintenance-desc-text");
    if (!banner || !titleEl || !descEl) return;

    if (!maintenances || maintenances.length === 0) {
        banner.classList.add("hidden");
        return;
    }

    const now = new Date();
    const activeList = [];
    const upcomingList = [];

    maintenances.forEach(m => {
        const start = new Date(m.startDate);
        const end = new Date(m.endDate);
        if (now >= start && now <= end) {
            activeList.push(m);
        } else if (start > now && (start - now) <= 24 * 3600 * 1000) {
            upcomingList.push(m);
        }
    });

    if (activeList.length > 0) {
        banner.classList.remove("hidden");
        banner.className = "maintenance-banner active";
        
        const m = activeList[0];
        const end = new Date(m.endDate);
        const endStr = end.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
        
        let servers = "Все серверы";
        if (m.affectedServers && m.affectedServers.length > 0) {
            servers = m.affectedServers.map(sid => {
                const s = monitorsData.find(srv => String(srv.id) === String(sid));
                return s ? formatMonitorName(s.name).name : sid;
            }).join(", ");
        }
        
        titleEl.textContent = `Сейчас проводятся технические работы: ${m.title}`;
        descEl.textContent = `Затронуты узлы: ${servers}. Завершение ориентировочно в ${endStr}.`;
    } else if (upcomingList.length > 0) {
        banner.classList.remove("hidden");
        banner.className = "maintenance-banner upcoming";
        
        const m = upcomingList[0];
        const start = new Date(m.startDate);
        const end = new Date(m.endDate);
        const startStr = start.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
        const endStr = end.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
        const dateStr = start.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
        
        let servers = "Все серверы";
        if (m.affectedServers && m.affectedServers.length > 0) {
            servers = m.affectedServers.map(sid => {
                const s = monitorsData.find(srv => String(srv.id) === String(sid));
                return s ? formatMonitorName(s.name).name : sid;
            }).join(", ");
        }
        
        titleEl.textContent = `Внимание: планируются технические работы: ${m.title}`;
        descEl.textContent = `Узлы: ${servers}. Период проведения: ${dateStr} с ${startStr} до ${endStr}.`;
    } else {
        banner.classList.add("hidden");
    }
}

function renderLatencyChart(monitorId, container) {
    if (!container) return;
    
    const history = historyData[monitorId];
    if (!history || !Array.isArray(history.day) || history.day.length === 0) {
        container.innerHTML = `<div class="chart-no-data">Нет данных о задержке за 24 часа</div>`;
        return;
    }
    
    const slots = history.day;
    const width = 500;
    const height = 120;
    const paddingLeft = 35;
    const paddingRight = 15;
    const paddingTop = 15;
    const paddingBottom = 20;
    
    const chartWidth = width - paddingLeft - paddingRight;
    const chartHeight = height - paddingTop - paddingBottom;
    
    const points = slots.map((item, idx) => {
        let pingVal = item.ping;
        if (pingVal === undefined || pingVal === null) {
            pingVal = null;
        }
        return {
            x: paddingLeft + (idx / (slots.length - 1)) * chartWidth,
            yVal: pingVal,
            time: item.slot || (item.time ? new Date(item.time).toLocaleTimeString("ru-RU", {hour: "2-digit", minute: "2-digit"}) : "")
        };
    });
    
    const validPings = points.filter(p => p.yVal !== null).map(p => p.yVal);
    if (validPings.length === 0) {
        container.innerHTML = `<div class="chart-no-data">Нет данных о задержке за 24 часа</div>`;
        return;
    }
    
    const maxPing = Math.max(...validPings, 50);
    
    points.forEach(p => {
        if (p.yVal !== null) {
            p.y = height - paddingBottom - (p.yVal / maxPing) * chartHeight;
        } else {
            p.y = null;
        }
    });
    
    let lineD = "";
    let areaD = "";
    let firstValid = true;
    let lastValidPoint = null;
    
    points.forEach(p => {
        if (p.y !== null) {
            if (firstValid) {
                lineD += `M ${p.x} ${p.y}`;
                areaD += `M ${p.x} ${height - paddingBottom} L ${p.x} ${p.y}`;
                firstValid = false;
            } else {
                lineD += ` L ${p.x} ${p.y}`;
                areaD += ` L ${p.x} ${p.y}`;
            }
            lastValidPoint = p;
        }
    });
    
    if (lastValidPoint) {
        areaD += ` L ${lastValidPoint.x} ${height - paddingBottom} Z`;
    }
    
    const yGridLabels = [0, Math.round(maxPing / 2), maxPing];
    let gridHtml = "";
    yGridLabels.forEach(val => {
        const y = height - paddingBottom - (val / maxPing) * chartHeight;
        gridHtml += `
            <line x1="${paddingLeft}" y1="${y}" x2="${width - paddingRight}" y2="${y}" stroke="var(--color-border || rgba(0, 0, 0, 0.05))" stroke-width="1" stroke-dasharray="2, 4" />
            <text x="${paddingLeft - 8}" y="${y + 4}" font-size="9" fill="var(--color-text-muted || #6b7280)" text-anchor="end">${val}ms</text>
        `;
    });
    
    const xLabels = [];
    if (points.length > 0) {
        xLabels.push({ x: points[0].x, label: points[0].time, anchor: "start" });
        const midIdx = Math.floor(points.length / 2);
        xLabels.push({ x: points[midIdx].x, label: points[midIdx].time, anchor: "middle" });
        xLabels.push({ x: points[points.length - 1].x, label: points[points.length - 1].time, anchor: "end" });
    }
    
    let xLabelsHtml = "";
    xLabels.forEach(xl => {
        xLabelsHtml += `
            <text x="${xl.x}" y="${height - 4}" font-size="9" fill="var(--color-text-muted || #6b7280)" text-anchor="${xl.anchor}">${xl.label}</text>
        `;
    });
    
    let hoverElementsHtml = "";
    points.forEach((p, idx) => {
        if (p.yVal === null) return;
        
        const sliceWidth = chartWidth / (slots.length - 1);
        const triggerX = p.x - sliceWidth / 2;
        
        hoverElementsHtml += `
            <circle id="maint-dot-${monitorId}-${idx}" cx="${p.x}" cy="${p.y}" r="3" fill="var(--color-primary || #0284c7)" class="chart-hover-dot" style="opacity: 0; transition: opacity 0.1s ease;" />
            <rect x="${triggerX}" y="${paddingTop}" width="${sliceWidth}" height="${chartHeight}" fill="transparent" style="cursor: pointer;"
                  onmouseenter="showChartTooltip('${monitorId}', ${idx}, ${p.x}, ${p.y}, ${p.yVal}, '${p.time}')"
                  onmouseleave="hideChartTooltip('${monitorId}', ${idx})" />
        `;
    });
    
    const svgId = `svg-${monitorId}`;
    const gradientId = `grad-${monitorId}`;
    
    container.innerHTML = `
        <div class="chart-header">Задержка за последние 24 часа</div>
        <div class="svg-chart-wrapper" style="position: relative;">
            <svg viewBox="0 0 ${width} ${height}" width="100%" height="${height}" style="overflow: visible;" id="${svgId}">
                <defs>
                    <linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stop-color="var(--color-primary || #0284c7)" stop-opacity="0.18" />
                        <stop offset="100%" stop-color="var(--color-primary || #0284c7)" stop-opacity="0.0" />
                    </linearGradient>
                </defs>
                
                <!-- Grid Lines -->
                ${gridHtml}
                
                <!-- X labels -->
                ${xLabelsHtml}
                
                <!-- Area -->
                ${areaD ? `<path d="${areaD}" fill="url(#${gradientId})" />` : ""}
                
                <!-- Line -->
                ${lineD ? `<path d="${lineD}" fill="none" stroke="var(--color-primary || #0284c7)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />` : ""}
                
                <!-- Interactive overlays -->
                ${hoverElementsHtml}
            </svg>
            <div id="chart-tooltip-${monitorId}" class="chart-tooltip hidden" style="position: absolute; pointer-events: none; transition: opacity 0.15s ease;"></div>
        </div>
    `;
}

window.showChartTooltip = function(monitorId, idx, x, y, value, time) {
    const dot = document.getElementById(`maint-dot-${monitorId}-${idx}`);
    if (dot) dot.style.opacity = "1";
    
    const tooltip = document.getElementById(`chart-tooltip-${monitorId}`);
    if (tooltip) {
        tooltip.innerHTML = `<strong>${value} ms</strong> <br/> <span style="font-size: 10px; color: rgba(255, 255, 255, 0.7);">${time}</span>`;
        tooltip.classList.remove("hidden");
        
        const container = tooltip.parentElement;
        const containerWidth = container.clientWidth;
        const svgWidth = 500;
        
        const scale = containerWidth / svgWidth;
        const px = x * scale;
        const py = y * scale;
        
        tooltip.style.left = `${px}px`;
        tooltip.style.top = `${py - 40}px`;
        tooltip.style.transform = 'translateX(-50%)';
    }
};

window.hideChartTooltip = function(monitorId, idx) {
    const dot = document.getElementById(`maint-dot-${monitorId}-${idx}`);
    if (dot) dot.style.opacity = "0";
    
    const tooltip = document.getElementById(`chart-tooltip-${monitorId}`);
    if (tooltip) tooltip.classList.add("hidden");
};

// Launch application
document.addEventListener("DOMContentLoaded", init);


