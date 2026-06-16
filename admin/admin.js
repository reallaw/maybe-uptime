// Admin panel controller

let serversList = [];
let ticketsList = [];
let incidentsList = [];
let maintenancesList = [];
let csrfToken = "";

// Cookie helper
function getCookie(name) {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) return parts.pop().split(';').shift();
    return "";
}

// Format monitor helper
function formatMonitorName(name) {
    if (!name) return { name: "", code: "" };
    const nameUpper = name.trim().toUpperCase();

    // Flexible configuration lookup
    if (window.dashboardConfig && Array.isArray(window.dashboardConfig.monitorMap)) {
        for (const item of window.dashboardConfig.monitorMap) {
            const patternUpper = item.pattern.trim().toUpperCase();
            if (nameUpper.includes(patternUpper)) {
                return { name: item.name, code: item.code || "" };
            }
        }
    }

    // Default fallbacks
    if (nameUpper.includes("DE 443") || nameUpper === "DE" || nameUpper.includes("DE")) {
        return { name: "Германия", code: "de" };
    }
    if (nameUpper.includes("FI 443") || nameUpper === "FI" || nameUpper.includes("FI")) {
        return { name: "Финляндия", code: "fi" };
    }
    if (nameUpper.includes("NL 443") || nameUpper === "NL" || nameUpper.includes("NL")) {
        return { name: "Нидерланды", code: "nl" };
    }
    return { name: name, code: "" };
}

// Tab switcher logic
function initTabs() {
    const tabButtons = document.querySelectorAll(".tab-btn");
    const tabContents = document.querySelectorAll(".tab-content");

    tabButtons.forEach(btn => {
        btn.addEventListener("click", () => {
            const tabName = btn.dataset.tab;

            tabButtons.forEach(b => b.classList.remove("active"));
            tabContents.forEach(c => c.classList.remove("active"));

            btn.classList.add("active");
            document.getElementById(`content-${tabName}`).classList.add("active");

            if (tabName === "settings") {
                loadSettings();
            } else if (tabName === "analytics") {
                loadAnalytics();
            }
        });
    });
}

// Check Auth & Redirect if necessary
async function checkAuthentication() {
    try {
        const response = await fetch("/api/admin/check-auth");
        const data = await response.json();

        if (!response.ok || !data.authenticated) {
            window.location.href = "/admin/login";
            return false;
        }

        csrfToken = getCookie("csrf_token");
        return true;
    } catch (error) {
        console.error("Auth check error:", error);
        window.location.href = "/admin/login";
        return false;
    }
}

// Fetch Active Servers from Status API (uses Gatus proxy)
async function fetchServers() {
    try {
        const response = await fetch("/api/status");
        const data = await response.json();
        if (response.ok && data.success) {
            serversList = data.monitors || [];

            // Store config dynamically
            window.dashboardConfig = data.config || null;
            if (window.dashboardConfig) {
                const title = window.dashboardConfig.title || "Uptime Monitor";
                document.title = `Админ-панель — ${title}`;
                const logoEl = document.querySelector(".logo-area .logo");
                if (logoEl) logoEl.textContent = title;
            }

            renderServerSelects();
        } else {
            console.error("Failed to load servers.");
        }
    } catch (error) {
        console.error("Error loading servers:", error);
    }
}

// Render server lists in checkbox & filters
function renderServerSelects() {
    // 1. Checkboxes for creating incident
    const serverCheckboxesContainer = document.getElementById("inc-servers-list");
    if (serverCheckboxesContainer) {
        if (serversList.length === 0) {
            serverCheckboxesContainer.innerHTML = '<div class="loading-small">Нет доступных серверов</div>';
        } else {
            serverCheckboxesContainer.innerHTML = "";
            serversList.forEach(monitor => {
                const formatted = formatMonitorName(monitor.name);
                const label = document.createElement("label");
                const isDown = monitor.status === 0;

                label.className = `server-check-label${isDown ? ' down' : ''}`;

                label.innerHTML = `
                    <input type="checkbox" name="affectedServers" value="${monitor.id}">
                    <span>${formatted.name} (${monitor.name})</span>
                `;
                serverCheckboxesContainer.appendChild(label);
            });
        }
    }

    // 1b. Checkboxes for scheduling maintenance
    const maintCheckboxesContainer = document.getElementById("maint-servers-list");
    if (maintCheckboxesContainer) {
        if (serversList.length === 0) {
            maintCheckboxesContainer.innerHTML = '<div class="loading-small">Нет доступных серверов</div>';
        } else {
            maintCheckboxesContainer.innerHTML = "";
            serversList.forEach(monitor => {
                const formatted = formatMonitorName(monitor.name);
                const label = document.createElement("label");
                label.className = "server-check-label";
                label.innerHTML = `
                    <input type="checkbox" name="maintAffectedServers" value="${monitor.id}">
                    <span>${formatted.name} (${monitor.name})</span>
                `;
                maintCheckboxesContainer.appendChild(label);
            });
        }
    }

    // 2. Dropdown filter in tickets list
    const filterServerSelect = document.getElementById("filter-server");
    if (filterServerSelect) {
        // Clear except first
        filterServerSelect.innerHTML = '<option value="all">Все серверы</option>';
        serversList.forEach(monitor => {
            const formatted = formatMonitorName(monitor.name);
            const option = document.createElement("option");
            option.value = monitor.id;
            option.textContent = formatted.name;
            filterServerSelect.appendChild(option);
        });
    }
}

// Fetch Tickets and render
async function fetchTickets() {
    try {
        const response = await fetch("/api/admin/tickets");
        const data = await response.json();
        if (response.ok && data.success) {
            ticketsList = data.tickets || [];
            renderTicketsTable();
        } else {
            console.error("Failed to load tickets.");
        }
    } catch (error) {
        console.error("Error loading tickets:", error);
    }
}

// Render Tickets Table with filtering
function renderTicketsTable() {
    const tableBody = document.getElementById("tickets-table-body");
    const filterStatus = document.getElementById("filter-status").value;
    const filterServer = document.getElementById("filter-server").value;

    if (!tableBody) return;

    // Filter list
    let filtered = ticketsList;
    if (filterStatus !== "all") {
        filtered = filtered.filter(t => t.status === filterStatus);
    }
    if (filterServer !== "all") {
        filtered = filtered.filter(t => String(t.serverId) === String(filterServer));
    }

    if (filtered.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="5" style="text-align: center; padding: 48px; color: var(--color-text-muted);">
                    Обращений не найдено.
                </td>
            </tr>
        `;
        return;
    }

    tableBody.innerHTML = "";
    filtered.forEach(ticket => {
        const date = new Date(ticket.createdAt);
        const dateStr = date.toLocaleDateString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
        const tr = document.createElement("tr");

        // Format classes for status selects
        let selectClass = "new";
        if (ticket.status === "investigating") selectClass = "investigating";
        if (ticket.status === "resolved") selectClass = "resolved";

        tr.innerHTML = `
            <td><strong>${escapeHTML(ticket.client)}</strong></td>
            <td><div class="ticket-desc-text">${escapeHTML(ticket.description)}</div></td>
            <td class="ticket-date-cell">${dateStr}</td>
            <td>
                <select class="status-select ${selectClass}" data-id="${ticket.id}">
                    <option value="new" ${ticket.status === 'new' ? 'selected' : ''}>Новый</option>
                    <option value="investigating" ${ticket.status === 'investigating' ? 'selected' : ''}>В процессе</option>
                    <option value="resolved" ${ticket.status === 'resolved' ? 'selected' : ''}>Решено</option>
                </select>
            </td>
            <td>
                <button class="btn-action-sm btn-details-toggle" data-id="${ticket.id}">
                    Подробнее <i class="fa-solid fa-chevron-down"></i>
                </button>
            </td>
        `;

        const trDetails = document.createElement("tr");
        trDetails.className = "ticket-details-row";
        trDetails.style.display = "none";

        trDetails.innerHTML = `
            <td colspan="5">
                <div class="ticket-details-box">
                    <div class="detail-item">
                        <i class="fa-solid fa-location-dot"></i>
                        <strong>Регион:</strong> <span>${escapeHTML(ticket.location || "Не указан")}</span>
                    </div>
                    <div class="detail-item">
                        <i class="fa-solid fa-wifi"></i>
                        <strong>Оператор:</strong> <span>${escapeHTML(ticket.operator || "Не указан")}</span>
                    </div>
                    <div class="detail-item">
                        <i class="fa-solid fa-mobile-screen"></i>
                        <strong>Устройство:</strong> <span>${escapeHTML(ticket.device || "Не указано")}</span>
                    </div>
                    <div class="detail-item">
                        <i class="fa-solid fa-server"></i>
                        <strong>Сервер:</strong> <span>${escapeHTML(ticket.serverName || "Не указан")}</span>
                    </div>
                </div>
            </td>
        `;

        // Add event listener to status change
        const select = tr.querySelector("select.status-select");
        select.addEventListener("change", async (e) => {
            const ticketId = e.target.dataset.id;
            const newStatus = e.target.value;
            await updateTicketStatus(ticketId, newStatus);
        });

        // Add event listener to toggle details
        const toggleBtn = tr.querySelector(".btn-details-toggle");
        toggleBtn.addEventListener("click", () => {
            const isCollapsed = trDetails.style.display === "none";
            if (isCollapsed) {
                trDetails.style.display = "table-row";
                toggleBtn.innerHTML = 'Свернуть <i class="fa-solid fa-chevron-up"></i>';
                toggleBtn.classList.add("active");
            } else {
                trDetails.style.display = "none";
                toggleBtn.innerHTML = 'Подробнее <i class="fa-solid fa-chevron-down"></i>';
                toggleBtn.classList.remove("active");
            }
        });

        tableBody.appendChild(tr);
        tableBody.appendChild(trDetails);
    });
}

// Update ticket status API call
async function updateTicketStatus(ticketId, newStatus) {
    try {
        const response = await fetch(`/api/admin/tickets/${ticketId}/status`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-CSRF-Token": csrfToken
            },
            body: JSON.stringify({ status: newStatus })
        });

        const data = await response.json();
        if (response.ok && data.success) {
            // Update local state and re-render
            const index = ticketsList.findIndex(t => String(t.id) === String(ticketId));
            if (index !== -1) {
                ticketsList[index].status = newStatus;
            }
            renderTicketsTable();
        } else {
            alert(data.error || "Не удалось обновить статус.");
            fetchTickets(); // reset UI
        }
    } catch (error) {
        console.error("Error updating ticket status:", error);
        alert("Произошла ошибка при отправке запроса.");
        fetchTickets();
    }
}

// Handle pre-filling and switching tab to Create Incident
function handleCreateIncidentFromTicket(ticket) {
    // Fill title
    document.getElementById("inc-title").value = `Сбой на сервере ${ticket.serverName}`;

    // Fill content
    document.getElementById("inc-content").value = `Обращение пользователя: ${ticket.description}\n(Провайдер: ${ticket.operator}, устройство: ${ticket.device})`;

    // Check the server checkbox if it exists
    const serverCheckboxes = document.querySelectorAll('input[name="affectedServers"]');
    serverCheckboxes.forEach(cb => {
        if (ticket.serverId && cb.value === ticket.serverId) {
            cb.checked = true;
        } else {
            cb.checked = false;
        }
    });

    // Select Degraded severity by default for user reports
    const radioDegraded = document.querySelector('input[name="severity"][value="degraded"]');
    if (radioDegraded) radioDegraded.checked = true;

    // Switch tab to Incidents
    const tabIncBtn = document.querySelector('.tab-btn[data-tab="incidents"]');
    if (tabIncBtn) tabIncBtn.click();
}

// Fetch Incidents and render
async function fetchIncidents() {
    try {
        const response = await fetch("/api/admin/incidents");
        const data = await response.json();
        if (response.ok && data.success) {
            incidentsList = data.incidents || [];
            renderActiveIncidents();
        } else {
            console.error("Failed to load incidents.");
        }
    } catch (error) {
        console.error("Error loading incidents:", error);
    }
}

// Render active (non-resolved) incidents list
function renderActiveIncidents() {
    const container = document.getElementById("active-incidents-container");
    if (!container) return;

    const active = incidentsList.filter(inc => inc.status !== "resolved");

    if (active.length === 0) {
        const hasDownServers = serversList.some(srv => srv.status === 0);
        let placeholderText = "Нет активных инцидентов. Все системы работают штатно.";
        let iconClass = "fa-circle-check";
        let iconColor = "#10b981";

        if (hasDownServers) {
            placeholderText = "Нет опубликованных инцидентов. Обнаружена недоступность некоторых локаций.";
            iconClass = "fa-triangle-exclamation";
            iconColor = "#f59e0b";
        }

        container.innerHTML = `
            <div class="no-items-placeholder">
                <i class="fa-solid ${iconClass}" style="font-size: 28px; color: ${iconColor}; margin-bottom: 10px; display: block;"></i>
                ${placeholderText}
            </div>
        `;
        return;
    }

    container.innerHTML = "";
    active.forEach(inc => {
        const item = document.createElement("div");
        item.className = `active-incident-item ${inc.severity}`;

        // Find server names
        let serverNames = "Нет затронутых узлов";
        if (inc.affectedServers && inc.affectedServers.length > 0) {
            serverNames = "Затронутые серверы: " + inc.affectedServers.map(sid => {
                const s = serversList.find(srv => String(srv.id) === String(sid));
                return s ? formatMonitorName(s.name).name : sid;
            }).join(", ");
        }

        // Severity labels mapping
        const severityLabels = {
            'operational': 'Operational',
            'maintenance': 'Maintenance',
            'degraded': 'Degraded',
            'partial_outage': 'Partial Outage',
            'major_outage': 'Major Outage'
        };

        // Update status labels mapping
        const statusLabels = {
            'investigating': 'Investigating',
            'identified': 'Identified',
            'monitoring': 'Monitoring',
            'resolved': 'Resolved'
        };

        // Render updates list (newest to oldest)
        let updatesHtml = "";
        if (inc.updates && inc.updates.length > 0) {
            const sortedUpdates = [...inc.updates].reverse();
            updatesHtml = `
                <div class="incident-updates-tree">
                    <div class="tree-title">Хронология событий:</div>
                    ${sortedUpdates.map(u => {
                const date = new Date(u.timestamp);
                const timeStr = date.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
                const dateStr = date.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
                const displayStatus = statusLabels[u.status] || u.status.toUpperCase();
                return `
                            <div class="tree-item">
                                <span class="tree-item-meta">${dateStr} ${timeStr} — статус: <strong>${displayStatus}</strong></span>
                                <span>${escapeHTML(u.message)}</span>
                            </div>
                        `;
            }).join("")}
                </div>
            `;
        }

        const sevLabel = severityLabels[inc.severity] || inc.severity.replace("_", " ");

        item.innerHTML = `
            <div class="incident-header">
                <h3 class="incident-title-text">${escapeHTML(inc.title)}</h3>
                <span class="severity-badge ${inc.severity}">${sevLabel}</span>
            </div>
            <p class="incident-desc">${escapeHTML(inc.content)}</p>
            <div class="incident-servers-meta"><i class="fa-solid fa-server"></i> ${serverNames}</div>
            
            ${updatesHtml}

            <!-- Add Update Form -->
            <form class="update-form" data-id="${inc.id}">
                <div class="update-form-row">
                    <input type="text" class="update-msg" placeholder="Добавить сообщение для хроники..." required>
                    <select class="update-status">
                        <option value="investigating" ${inc.status === 'investigating' ? 'selected' : ''}>Investigating</option>
                        <option value="identified" ${inc.status === 'identified' ? 'selected' : ''}>Identified</option>
                        <option value="monitoring" ${inc.status === 'monitoring' ? 'selected' : ''}>Monitoring</option>
                        <option value="resolved">Resolved (Решить)</option>
                    </select>
                </div>
                <div style="display: flex; gap: 8px; justify-content: flex-end; margin-top: 4px;">
                    <button type="button" class="btn btn-secondary btn-sm btn-resolve-inc" data-id="${inc.id}">
                        <i class="fa-solid fa-check"></i> Решено
                    </button>
                    <button type="submit" class="btn btn-primary btn-sm">
                        <i class="fa-solid fa-plus"></i> Апдейт
                    </button>
                </div>
            </form>
        `;

        // Handle update submission
        const updForm = item.querySelector(".update-form");
        updForm.addEventListener("submit", async (e) => {
            e.preventDefault();
            const incId = updForm.dataset.id;
            const message = updForm.querySelector(".update-msg").value;
            const status = updForm.querySelector(".update-status").value;
            await addIncidentUpdate(incId, message, status);
        });

        // Handle quick resolve click
        const resolveBtn = item.querySelector(".btn-resolve-inc");
        resolveBtn.addEventListener("click", async () => {
            const incId = resolveBtn.dataset.id;
            if (confirm("Вы уверены, что хотите отметить этот инцидент как решенный?")) {
                await resolveIncident(incId);
            }
        });

        container.appendChild(item);
    });
}

// Add Update API Call
async function addIncidentUpdate(incidentId, message, status) {
    try {
        const response = await fetch(`/api/admin/incidents/${incidentId}/updates`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-CSRF-Token": csrfToken
            },
            body: JSON.stringify({ message, status })
        });

        const data = await response.json();
        if (response.ok && data.success) {
            fetchIncidents();
        } else {
            alert(data.error || "Не удалось сохранить обновление.");
        }
    } catch (error) {
        console.error("Error adding update:", error);
        alert("Произошла ошибка при связи с сервером.");
    }
}

// Resolve Incident API Call
async function resolveIncident(incidentId) {
    try {
        const response = await fetch(`/api/admin/incidents/${incidentId}/resolve`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-CSRF-Token": csrfToken
            }
        });

        const data = await response.json();
        if (response.ok && data.success) {
            fetchIncidents();
        } else {
            alert(data.error || "Не удалось закрыть инцидент.");
        }
    } catch (error) {
        console.error("Error resolving incident:", error);
        alert("Сбой сети.");
    }
}

// Incident creation form submission handler
async function handleIncidentSubmit(e) {
    e.preventDefault();

    const title = document.getElementById("inc-title").value;
    const content = document.getElementById("inc-content").value;
    const severity = document.querySelector('input[name="severity"]:checked').value;
    const status = document.getElementById("inc-status").value;

    // Affected servers multiselect
    const checkedServers = Array.from(document.querySelectorAll('input[name="affectedServers"]:checked')).map(cb => cb.value);

    const submitBtn = document.getElementById("inc-submit-btn");
    submitBtn.disabled = true;

    try {
        const response = await fetch("/api/admin/incidents", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-CSRF-Token": csrfToken
            },
            body: JSON.stringify({
                title,
                content,
                severity,
                status,
                affectedServers: checkedServers
            })
        });

        const data = await response.json();
        if (response.ok && data.success) {
            // Reset form
            document.getElementById("incident-form").reset();
            // Deselect checkboxes
            document.querySelectorAll('input[name="affectedServers"]:checked').forEach(cb => cb.checked = false);
            // Refresh
            fetchIncidents();
        } else {
            alert(data.error || "Не удалось создать инцидент.");
        }
    } catch (error) {
        console.error("Error creating incident:", error);
        alert("Ошибка сети.");
    } finally {
        submitBtn.disabled = false;
    }
}

// Logout handler
async function handleLogout() {
    try {
        const response = await fetch("/api/admin/logout", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-CSRF-Token": csrfToken
            }
        });

        window.location.href = "/admin/login";
    } catch (error) {
        console.error("Logout error:", error);
        window.location.href = "/admin/login";
    }
}

// Escape HTML utility for safety
function escapeHTML(str) {
    if (!str) return "";
    return str
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Helper to create footer link rows dynamically
function createFooterLinkRow(name = "", url = "") {
    const row = document.createElement("div");
    row.className = "footer-link-row";
    row.style.display = "grid";
    row.style.gridTemplateColumns = "1fr 2fr auto";
    row.style.gap = "8px";
    row.style.alignItems = "center";

    row.innerHTML = `
        <input type="text" class="link-name" placeholder="Название ссылки" value="${escapeHTML(name)}" style="margin-bottom: 0;">
        <input type="text" class="link-url" placeholder="https://..." value="${escapeHTML(url)}" style="margin-bottom: 0;">
        <button type="button" class="btn btn-secondary btn-sm btn-delete-link" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.2); padding: 8px 12px; height: 38px;">
            <i class="fa-solid fa-trash-can"></i>
        </button>
    `;

    row.querySelector(".btn-delete-link").addEventListener("click", () => {
        row.remove();
    });

    return row;
}

// Load config settings (admin settings tab)
async function loadSettings() {
    try {
        const response = await fetch("/api/admin/config");
        const data = await response.json();
        if (response.ok && data.success) {
            const config = data.config;
            document.getElementById("set-title").value = config.title || "";
            document.getElementById("set-footer").value = config.footerText || "";
            document.getElementById("set-show-report-btn").checked = !!config.showReportBtn;

            document.getElementById("set-refresh-interval").value = config.refreshInterval || "30";
            document.getElementById("set-default-view").value = config.defaultView || "d";
            document.getElementById("set-history-days").value = config.historyDays || "60";
            document.getElementById("set-auto-threshold").value = config.autoIncidentThreshold || "3";
            document.getElementById("set-auto-severity").value = config.autoIncidentSeverity || "degraded";
            document.getElementById("set-auto-enabled").checked = config.autoIncidentEnabled !== false;

            if (config.ui) {
                document.getElementById("set-ui-show-ping").checked = config.ui.showPing !== false;
                document.getElementById("set-ui-show-uptime").checked = config.ui.showUptimePercentages !== false;
                document.getElementById("set-ui-show-flags").checked = config.ui.showFlags !== false;
                document.getElementById("set-ui-show-incidents").checked = config.ui.showIncidents !== false;
            } else {
                document.getElementById("set-ui-show-ping").checked = true;
                document.getElementById("set-ui-show-uptime").checked = true;
                document.getElementById("set-ui-show-flags").checked = true;
                document.getElementById("set-ui-show-incidents").checked = true;
            }

            if (config.support) {
                document.getElementById("set-support-url").value = config.support.url || "";
                document.getElementById("set-support-text").value = config.support.text || "";
                document.getElementById("set-support-email").value = config.support.email || "";
                document.getElementById("set-support-kb-url").value = config.support.kbUrl || "";
                document.getElementById("set-support-kb-text").value = config.support.kbText || "";
            }

            if (config.announcement) {
                document.getElementById("set-ann-enabled").checked = !!config.announcement.enabled;
                document.getElementById("set-ann-type").value = config.announcement.type || "info";
                document.getElementById("set-ann-text").value = config.announcement.text || "";
            }

            // Clear and render custom footer links
            const editor = document.getElementById("footer-links-editor");
            if (editor) {
                editor.innerHTML = "";
                const links = config.customLinks || [];
                links.forEach(link => {
                    editor.appendChild(createFooterLinkRow(link.name, link.url));
                });
            }
        } else {
            console.error("Failed to load configuration settings.");
        }
    } catch (error) {
        console.error("Error loading settings:", error);
    }
}

// Save config settings (admin settings tab)
async function handleSettingsSubmit(e) {
    e.preventDefault();

    const title = document.getElementById("set-title").value;
    const footerText = document.getElementById("set-footer").value;
    const showReportBtn = document.getElementById("set-show-report-btn").checked;
    const refreshInterval = document.getElementById("set-refresh-interval").value;
    const defaultView = document.getElementById("set-default-view").value;
    const historyDays = document.getElementById("set-history-days").value;
    const autoIncidentThreshold = document.getElementById("set-auto-threshold").value;
    const autoIncidentSeverity = document.getElementById("set-auto-severity").value;
    const autoIncidentEnabled = document.getElementById("set-auto-enabled").checked;
    const uiShowPing = document.getElementById("set-ui-show-ping").checked;
    const uiShowUptimePercentages = document.getElementById("set-ui-show-uptime").checked;
    const uiShowFlags = document.getElementById("set-ui-show-flags").checked;
    const uiShowIncidents = document.getElementById("set-ui-show-incidents").checked;
    const supportUrl = document.getElementById("set-support-url").value;
    const supportText = document.getElementById("set-support-text").value;
    const supportEmail = document.getElementById("set-support-email").value;
    const supportKbUrl = document.getElementById("set-support-kb-url").value;
    const supportKbText = document.getElementById("set-support-kb-text").value;
    const announcementEnabled = document.getElementById("set-ann-enabled").checked;
    const announcementType = document.getElementById("set-ann-type").value;
    const announcementText = document.getElementById("set-ann-text").value;

    // Get footer links
    const linkRows = document.querySelectorAll(".footer-link-row");
    const customLinks = Array.from(linkRows).map(row => {
        return {
            name: row.querySelector(".link-name").value.trim(),
            url: row.querySelector(".link-url").value.trim()
        };
    }).filter(link => link.name && link.url);

    const submitBtn = document.getElementById("settings-submit-btn");
    submitBtn.disabled = true;
    const originalText = submitBtn.innerHTML;
    submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Сохранение...';

    try {
        const response = await fetch("/api/admin/config", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-CSRF-Token": csrfToken
            },
            body: JSON.stringify({
                title,
                footerText,
                showReportBtn,
                refreshInterval,
                defaultView,
                uiShowPing,
                uiShowUptimePercentages,
                uiShowFlags,
                uiShowIncidents,
                supportUrl,
                supportText,
                supportEmail,
                supportKbUrl,
                supportKbText,
                announcementEnabled,
                announcementType,
                announcementText,
                customLinks,
                historyDays,
                autoIncidentThreshold,
                autoIncidentSeverity,
                autoIncidentEnabled
            })
        });

        const data = await response.json();
        if (response.ok && data.success) {
            alert("Настройки успешно сохранены!");
            // Refresh local server list config
            await fetchServers();
        } else {
            alert(data.error || "Не удалось сохранить настройки.");
        }
    } catch (error) {
        console.error("Error saving settings:", error);
        alert("Ошибка сети.");
    } finally {
        submitBtn.disabled = false;
        submitBtn.innerHTML = originalText;
    }
}

// Load and render ticket analytics
async function loadAnalytics() {
    try {
        const response = await fetch("/api/admin/tickets/analytics");
        const data = await response.json();
        if (response.ok && data.success) {
            const ana = data.analytics;

            // Update top cards
            document.getElementById("analytic-total").textContent = ana.total;
            document.getElementById("analytic-new").textContent = ana.newCount;
            document.getElementById("analytic-resolved").textContent = ana.resolvedCount;

            // Render distribution lists
            renderDistribution("dist-servers", ana.servers, "fa-solid fa-server");
            renderDistribution("dist-operators", ana.operators, "fa-solid fa-wifi");
            renderDistribution("dist-devices", ana.devices, "fa-solid fa-mobile-screen");
            renderDistribution("dist-locations", ana.locations, "fa-solid fa-location-dot");
        } else {
            console.error("Failed to load analytics data.");
        }
    } catch (error) {
        console.error("Error loading analytics:", error);
    }
}

// Helper function to render distribution bars
function renderDistribution(containerId, dataMap, iconClass) {
    const container = document.getElementById(containerId);
    if (!container) return;

    if (!dataMap || Object.keys(dataMap).length === 0) {
        container.innerHTML = '<div class="no-items-placeholder">Нет данных для анализа</div>';
        return;
    }

    // Convert map to array and sort by value descending
    const items = Object.entries(dataMap).sort((a, b) => b[1] - a[1]);
    const maxVal = Math.max(...items.map(i => i[1]));

    container.innerHTML = "";
    items.forEach(([key, value]) => {
        const percentage = maxVal > 0 ? Math.round((value / maxVal) * 100) : 0;
        const div = document.createElement("div");
        div.className = "dist-item";
        div.innerHTML = `
            <div class="dist-meta">
                <span class="dist-name"><i class="${iconClass}"></i> ${escapeHTML(key)}</span>
                <span class="dist-count">${value}</span>
            </div>
            <div class="dist-bar-bg">
                <div class="dist-bar-fill" style="width: ${percentage}%"></div>
            </div>
        `;
        container.appendChild(div);
    });
}

// Apply saved theme on load
function initTheme() {
    const savedTheme = localStorage.getItem("theme") || "system";
    if (savedTheme === "system") {
        document.documentElement.removeAttribute("data-theme");
    } else {
        document.documentElement.setAttribute("data-theme", savedTheme);
    }
}

// Fetch Maintenances and render
async function fetchMaintenances() {
    try {
        const response = await fetch("/api/admin/maintenances");
        const data = await response.json();
        if (response.ok && data.success) {
            maintenancesList = data.list || [];
            renderMaintenances();
        } else {
            console.error("Failed to load maintenances.");
        }
    } catch (error) {
        console.error("Error loading maintenances:", error);
    }
}

// Render maintenances list
function renderMaintenances() {
    const container = document.getElementById("maintenances-container");
    if (!container) return;

    if (maintenancesList.length === 0) {
        container.innerHTML = `
            <div class="no-items-placeholder">
                <i class="fa-solid fa-calendar-check" style="font-size: 28px; color: var(--color-text-muted); margin-bottom: 10px; display: block;"></i>
                Нет запланированных или активных технических работ.
            </div>
        `;
        return;
    }

    container.innerHTML = "";
    maintenancesList.forEach(m => {
        const item = document.createElement("div");
        item.className = "active-incident-item maintenance"; // Uses same style as incidents

        const start = new Date(m.startDate);
        const end = new Date(m.endDate);
        const startStr = start.toLocaleDateString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
        const endStr = end.toLocaleDateString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

        // Check if current
        const now = new Date();
        const isCurrent = now >= start && now <= end;
        const statusBadge = isCurrent 
            ? `<span class="severity-badge maintenance" style="background-color: var(--color-info-bg || #e0f2fe); color: var(--color-info-text || #0284c7);">В процессе</span>`
            : `<span class="severity-badge" style="background-color: var(--color-neutral-bg || #f3f4f6); color: var(--color-neutral-text || #4b5563);">Запланировано</span>`;

        let serverNames = "Все серверы";
        if (m.affectedServers && m.affectedServers.length > 0) {
            serverNames = m.affectedServers.map(sid => {
                const s = serversList.find(srv => String(srv.id) === String(sid));
                return s ? formatMonitorName(s.name).name : sid;
            }).join(", ");
        }

        item.innerHTML = `
            <div class="incident-header">
                <h3 class="incident-title-text">${escapeHTML(m.title)}</h3>
                ${statusBadge}
            </div>
            <p class="incident-desc">${escapeHTML(m.description)}</p>
            <div class="incident-servers-meta"><i class="fa-solid fa-server"></i> Затронуты: ${escapeHTML(serverNames)}</div>
            <div class="incident-servers-meta" style="margin-top: 4px;">
                <i class="fa-solid fa-calendar"></i> Период: <strong>${startStr}</strong> — <strong>${endStr}</strong>
            </div>
            <div style="display: flex; gap: 8px; justify-content: flex-end; margin-top: 12px;">
                <button class="btn btn-secondary btn-sm btn-delete-maint" data-id="${m.id}" style="color: #ef4444; border-color: rgba(239, 68, 68, 0.2);">
                    <i class="fa-solid fa-trash-can"></i> Отменить работы
                </button>
            </div>
        `;

        item.querySelector(".btn-delete-maint").addEventListener("click", async () => {
            if (confirm("Вы действительно хотите отменить (удалить) эти технические работы?")) {
                await deleteMaintenance(m.id);
            }
        });

        container.appendChild(item);
    });
}

// Delete Maintenance API Call
async function deleteMaintenance(id) {
    try {
        const response = await fetch(`/api/admin/maintenances/${id}`, {
            method: "DELETE",
            headers: {
                "Content-Type": "application/json",
                "X-CSRF-Token": csrfToken
            }
        });

        const data = await response.json();
        if (response.ok && data.success) {
            fetchMaintenances();
        } else {
            alert(data.error || "Не удалось удалить технические работы.");
        }
    } catch (error) {
        console.error("Error deleting maintenance:", error);
        alert("Сбой сети.");
    }
}

// Maintenance creation form submission handler
async function handleMaintenanceSubmit(e) {
    e.preventDefault();

    const title = document.getElementById("maint-title").value;
    const description = document.getElementById("maint-desc").value;
    const startDate = document.getElementById("maint-start").value;
    const endDate = document.getElementById("maint-end").value;

    const checkedServers = Array.from(document.querySelectorAll('input[name="maintAffectedServers"]:checked')).map(cb => cb.value);

    const submitBtn = document.getElementById("maint-submit-btn");
    submitBtn.disabled = true;

    try {
        const response = await fetch("/api/admin/maintenances", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-CSRF-Token": csrfToken
            },
            body: JSON.stringify({
                title,
                description,
                startDate: new Date(startDate).toISOString(),
                endDate: new Date(endDate).toISOString(),
                affectedServers: checkedServers
            })
        });

        const data = await response.json();
        if (response.ok && data.success) {
            // Reset form
            document.getElementById("maintenance-form").reset();
            // Refresh
            fetchMaintenances();
        } else {
            alert(data.error || "Не удалось создать технические работы.");
        }
    } catch (error) {
        console.error("Error creating maintenance:", error);
        alert("Ошибка связи с сервером.");
    } finally {
        submitBtn.disabled = false;
    }
}

// Initialization on DOM load
document.addEventListener("DOMContentLoaded", async () => {
    // 1. Initialize Theme immediately
    initTheme();

    // 2. Double check authentication
    const authOk = await checkAuthentication();
    if (!authOk) return;

    // 3. Initialize Tabs
    initTabs();

    // 4. Register Event Listeners
    const btnLogout = document.getElementById("btn-logout");
    if (btnLogout) btnLogout.addEventListener("click", handleLogout);

    const incForm = document.getElementById("incident-form");
    if (incForm) incForm.addEventListener("submit", handleIncidentSubmit);

    const maintForm = document.getElementById("maintenance-form");
    if (maintForm) maintForm.addEventListener("submit", handleMaintenanceSubmit);

    const settingsForm = document.getElementById("settings-form");
    if (settingsForm) settingsForm.addEventListener("submit", handleSettingsSubmit);

    const btnAddLink = document.getElementById("btn-add-footer-link");
    if (btnAddLink) {
        btnAddLink.addEventListener("click", () => {
            const editor = document.getElementById("footer-links-editor");
            if (editor) {
                editor.appendChild(createFooterLinkRow());
            }
        });
    }

    // Filters for tickets
    const filterStatus = document.getElementById("filter-status");
    if (filterStatus) filterStatus.addEventListener("change", renderTicketsTable);

    const filterServer = document.getElementById("filter-server");
    if (filterServer) filterServer.addEventListener("change", renderTicketsTable);

    // 5. Load initial data
    await fetchServers();
    await fetchTickets();
    await fetchIncidents();
    await fetchMaintenances();
});
