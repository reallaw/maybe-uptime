// Admin panel controller

let serversList = [];
let ticketsList = [];
let incidentsList = [];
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
    if (nameUpper.includes("FL 443") || nameUpper === "FL" || nameUpper.includes("FL")) {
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
                label.className = "server-check-label";
                label.innerHTML = `
                    <input type="checkbox" name="affectedServers" value="${monitor.id}">
                    <span>${formatted.name} (${monitor.name})</span>
                `;
                serverCheckboxesContainer.appendChild(label);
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
                <td colspan="8" style="text-align: center; padding: 48px; color: var(--color-text-muted);">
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
            <td><span class="ticket-meta-info">${escapeHTML(ticket.operator)}</span></td>
            <td><span class="ticket-meta-info">${escapeHTML(ticket.device)}</span></td>
            <td><strong>${escapeHTML(ticket.serverName)}</strong></td>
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
                <button class="btn-action-sm btn-create-inc-from-ticket" data-id="${ticket.id}">
                    <i class="fa-solid fa-triangle-exclamation"></i> Инцидент
                </button>
            </td>
        `;

        // Add event listener to status change
        const select = tr.querySelector("select.status-select");
        select.addEventListener("change", async (e) => {
            const ticketId = e.target.dataset.id;
            const newStatus = e.target.value;
            await updateTicketStatus(ticketId, newStatus);
        });

        // Add event listener to create incident from ticket
        const incBtn = tr.querySelector(".btn-create-inc-from-ticket");
        incBtn.addEventListener("click", () => {
            handleCreateIncidentFromTicket(ticket);
        });

        tableBody.appendChild(tr);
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
        container.innerHTML = `
            <div class="no-items-placeholder">
                <i class="fa-solid fa-circle-check" style="font-size: 28px; color: #10b981; margin-bottom: 10px; display: block;"></i>
                Нет активных инцидентов. Все системы работают штатно.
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

// Initialization on DOM load
document.addEventListener("DOMContentLoaded", async () => {
    // 1. Double check authentication
    const authOk = await checkAuthentication();
    if (!authOk) return;

    // 2. Initialize Tabs
    initTabs();

    // 3. Register Event Listeners
    const btnLogout = document.getElementById("btn-logout");
    if (btnLogout) btnLogout.addEventListener("click", handleLogout);

    const incForm = document.getElementById("incident-form");
    if (incForm) incForm.addEventListener("submit", handleIncidentSubmit);

    // Filters for tickets
    const filterStatus = document.getElementById("filter-status");
    if (filterStatus) filterStatus.addEventListener("change", renderTicketsTable);
    
    const filterServer = document.getElementById("filter-server");
    if (filterServer) filterServer.addEventListener("change", renderTicketsTable);

    // 4. Load initial data
    await fetchServers();
    await fetchTickets();
    await fetchIncidents();
});
