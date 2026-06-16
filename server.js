import express from "express";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import fs from "fs/promises";
import { watch } from "fs";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import cookieParser from "cookie-parser";
import crypto from "crypto";
import Database from "better-sqlite3";

dotenv.config();


const app = express();
const PORT = process.env.PORT || 3000;
const CHECK_INTERVAL_SEC = 120; // Gatus check interval in seconds

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Security Headers (Helmet CSP)
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            ...helmet.contentSecurityPolicy.getDefaultDirectives(),
            "script-src": ["'self'", "'unsafe-inline'", "https://cdnjs.cloudflare.com"],
            "img-src": ["'self'", "data:", "https://flagcdn.com"],
            "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdnjs.cloudflare.com"],
            "font-src": ["'self'", "https://fonts.gstatic.com", "https://cdnjs.cloudflare.com"],
            "connect-src": ["'self'"]
        }
    }
}));

// Middlewares
app.use(cookieParser());
app.use(express.json({ limit: "10kb" }));
app.use(express.static(path.join(__dirname, "public")));

const SESSION_SECRET = process.env.SESSION_SECRET || "default_super_secret_session_key";

// In-memory cache for API status aggregation response (60s TTL)

// In-memory cache for API status aggregation response (60s TTL)
let apiStatusCache = null;
let lastCacheTime = 0;
const CACHE_TTL_MS = 60 * 1000;


// Persistent JSON Storage paths
const ticketsFilePath = path.join(__dirname, "data", "tickets.json");
const incidentsFilePath = path.join(__dirname, "data", "incidents.json");
const configFilePath = path.join(__dirname, "data", "config.json");
const maintenancesFilePath = path.join(__dirname, "data", "maintenances.json");

// Queue/locking system for sequential file operations to prevent write corruption
const fileLocks = {};

function getLock(filePath) {
    if (!fileLocks[filePath]) {
        fileLocks[filePath] = Promise.resolve();
    }
    return fileLocks[filePath];
}

async function executeLocked(filePath, fn) {
    const lock = getLock(filePath);
    return new Promise((resolve, reject) => {
        fileLocks[filePath] = lock.then(async () => {
            try {
                const res = await fn();
                resolve(res);
            } catch (err) {
                reject(err);
            }
        });
    });
}

async function initStorage() {
    try {
        const dir = path.dirname(ticketsFilePath);
        await fs.mkdir(dir, { recursive: true });

        // Initialize tickets file
        try {
            await fs.access(ticketsFilePath);
        } catch {
            await fs.writeFile(ticketsFilePath, JSON.stringify([], null, 2), "utf-8");
        }

        // Initialize official incidents file
        try {
            await fs.access(incidentsFilePath);
        } catch {
            await fs.writeFile(incidentsFilePath, JSON.stringify([], null, 2), "utf-8");
        }

        // Initialize maintenances file
        try {
            await fs.access(maintenancesFilePath);
        } catch {
            await fs.writeFile(maintenancesFilePath, JSON.stringify([], null, 2), "utf-8");
        }

        // Initialize configuration settings file
        try {
            await fs.access(configFilePath);
        } catch {
            const defaultConfig = {
                title: process.env.DASHBOARD_TITLE || "Maybe VPN",
                refreshInterval: 30,
                defaultView: "d",
                showReportBtn: true,
                footerText: `© 2026 ${process.env.DASHBOARD_TITLE || "Maybe VPN"}. Данные защищены.`,
                announcement: {
                    enabled: false,
                    type: "info",
                    text: "Внимание: планируются профилактические работы на стороне хостинг-провайдера."
                },
                support: {
                    url: "https://t.me/maybe_support_bot",
                    text: "Поддержка Telegram",
                    email: "[EMAIL_ADDRESS]"
                },
                customLinks: [
                    { name: "Официальный сайт", url: "https://maybevpn.org" },
                    { name: "Личный кабинет", url: "https://maybevpn.org/cabinet" },
                    { name: "Инструкции", url: "https://maybevpn.org/docs" }
                ],
                ui: {
                    showPing: true,
                    showUptimePercentages: true
                },
                groupMap: {
                    "VPN": {
                        "name": "Сеть VPN серверов",
                        "icon": "fa-solid fa-shield-halved"
                    }
                },
                monitorMap: [
                    { pattern: "DE", name: "Германия", code: "de" },
                    { pattern: "FL", name: "Финляндия", code: "fi" },
                    { pattern: "FI", name: "Финляндия", code: "fi" },
                    { pattern: "NL", name: "Нидерланды", code: "nl" },
                    { pattern: "SE", name: "Швеция", code: "se" },
                    { pattern: "SE", name: "Швеция", code: "se" },
                    { pattern: "US", name: "США", code: "us" },
                    { pattern: "GB", name: "Великобритания", code: "gb" },
                    { pattern: "UK", name: "Великобритания", code: "gb" },
                    { pattern: "FR", name: "Франция", code: "fr" },
                    { pattern: "PL", name: "Польша", code: "pl" },
                    { pattern: "KZ", name: "Казахстан", code: "kz" },
                    { pattern: "TR", name: "Турция", code: "tr" },
                    { pattern: "RU", name: "Россия", code: "ru" },
                    { pattern: "UA", name: "Украина", code: "ua" },
                    { pattern: "AT", name: "Австрия", code: "at" },
                    { pattern: "CH", name: "Швейцария", code: "ch" },
                    { pattern: "ES", name: "Испания", code: "es" },
                    { pattern: "IT", name: "Италия", code: "it" },
                    { pattern: "CA", name: "Канада", code: "ca" },
                    { pattern: "JP", name: "Япония", code: "jp" },
                    { pattern: "SG", name: "Сингапур", code: "sg" },
                    { pattern: "HK", name: "Гонконг", code: "hk" },
                    { pattern: "AU", name: "Австралия", code: "au" },
                    { pattern: "NO", name: "Норвегия", code: "no" },
                    { pattern: "DK", name: "Дания", code: "dk" },
                    { pattern: "CZ", name: "Чехия", code: "cz" },
                    { pattern: "BG", name: "Болгария", code: "bg" },
                    { pattern: "RO", name: "Румыния", code: "ro" },
                    { pattern: "HU", name: "Венгрия", code: "hu" },
                    { pattern: "EE", name: "Эстония", code: "ee" },
                    { pattern: "LV", name: "Латвия", code: "lv" },
                    { pattern: "LT", name: "Литва", code: "lt" },
                    { pattern: "IE", name: "Ирландия", code: "ie" },
                    { pattern: "IS", name: "Исландия", code: "is" },
                    { pattern: "CY", name: "Кипр", code: "cy" },
                    { pattern: "AE", name: "ОАЭ", "code": "ae" },
                    { pattern: "IN", name: "Индия", "code": "in" },
                    { pattern: "KR", name: "Южная Корея", "code": "kr" },
                    { pattern: "BR", name: "Бразилия", "code": "br" },
                    { pattern: "MX", name: "Мексика", "code": "mx" }
                ]
            };
            await fs.writeFile(configFilePath, JSON.stringify(defaultConfig, null, 2), "utf-8");
        }
    } catch (error) {
        console.error("Failed to initialize JSON storage:", error);
    }
}
initStorage();

try {
    const configDir = path.dirname(configFilePath);
    watch(configDir, (eventType, filename) => {
        console.log(`[Config Watcher Debug] Event: ${eventType}, Filename: ${filename}`);
        if (!filename || filename.toLowerCase() === "config.json") {
            console.log("[Config Watcher] config.json was modified, clearing cache in memory.");
            apiStatusCache = null;
        }
    });
} catch (err) {
    console.warn("[Config Watcher Warning] Failed to register watch listener on config directory:", err.message);
}

// Safe incidents loading that auto-converts legacy incident structures to new schema
async function loadIncidentsSafely() {
    return await executeLocked(incidentsFilePath, async () => {
        try {
            const fileContent = await fs.readFile(incidentsFilePath, "utf-8");
            let incidents = JSON.parse(fileContent);
            if (!Array.isArray(incidents)) incidents = [];

            let modified = false;
            incidents = incidents.map(inc => {
                let updatedInc = { ...inc };
                if (!updatedInc.id) {
                    updatedInc.id = Date.now().toString(36) + Math.random().toString(36).substring(2, 5);
                    modified = true;
                }
                if (!updatedInc.severity) {
                    if (updatedInc.resolved !== undefined) {
                        updatedInc.severity = updatedInc.resolved ? "operational" : "partial_outage";
                    } else {
                        updatedInc.severity = "operational";
                    }
                    modified = true;
                }
                if (!updatedInc.status) {
                    if (updatedInc.resolved !== undefined) {
                        updatedInc.status = updatedInc.resolved ? "resolved" : "investigating";
                    } else {
                        updatedInc.status = "resolved";
                    }
                    modified = true;
                }
                if (!updatedInc.affectedServers) {
                    updatedInc.affectedServers = [];
                    modified = true;
                }
                if (!updatedInc.createdAt) {
                    updatedInc.createdAt = updatedInc.createdDate || new Date().toISOString();
                    modified = true;
                }
                if (!updatedInc.updatedAt) {
                    updatedInc.updatedAt = updatedInc.createdAt;
                    modified = true;
                }
                if (!updatedInc.updates) {
                    updatedInc.updates = [];
                    modified = true;
                }
                return updatedInc;
            });

            if (modified) {
                await fs.writeFile(incidentsFilePath, JSON.stringify(incidents, null, 2), "utf-8");
            }
            return incidents;
        } catch (err) {
            console.warn("Could not read incidents file, returning empty array");
            return [];
        }
    });
}

async function loadMaintenancesSafely() {
    return await executeLocked(maintenancesFilePath, async () => {
        try {
            const fileContent = await fs.readFile(maintenancesFilePath, "utf-8");
            let maintenances = JSON.parse(fileContent);
            if (!Array.isArray(maintenances)) maintenances = [];
            return maintenances;
        } catch (err) {
            console.warn("Could not read maintenances file, returning empty array");
            return [];
        }
    });
}

// Rate limiting for admin login (max 5 requests per 15 minutes from same IP)
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: {
        success: false,
        error: "Слишком много попыток входа. Пожалуйста, попробуйте через 15 минут."
    },
    standardHeaders: true,
    legacyHeaders: false,
});

// Whitelists for incident validation
const allowedSeverities = ["operational", "maintenance", "degraded", "partial_outage", "major_outage"];
const allowedStatuses = ["investigating", "identified", "monitoring", "resolved"];
const allowedTicketStatuses = ["new", "investigating", "resolved"];

// Auth check helper
function verifyAdminSession(req) {
    const token = req.cookies.admin_session;
    if (!token) return null;
    try {
        const decoded = jwt.verify(token, SESSION_SECRET);
        if (decoded && decoded.role === "admin") {
            return decoded;
        }
    } catch (err) {
        // Token verification failed (expired or invalid)
    }
    return null;
}

// Authentication middleware
function requireAdminAuth(req, res, next) {
    const decoded = verifyAdminSession(req);
    if (!decoded) {
        if (req.originalUrl.startsWith("/api/")) {
            return res.status(401).json({ success: false, error: "Не авторизован." });
        } else {
            return res.redirect("/admin/login");
        }
    }
    req.admin = decoded;
    next();
}

// CSRF check middleware
function csrfCheck(req, res, next) {
    const method = req.method.toUpperCase();
    if (["POST", "PUT", "DELETE"].includes(method)) {
        const headerToken = req.headers["x-csrf-token"];
        const bodyToken = req.body._csrf;
        const sessionToken = req.admin ? req.admin.csrfToken : null;

        if (!sessionToken || (headerToken !== sessionToken && bodyToken !== sessionToken)) {
            return res.status(403).json({ success: false, error: "Неверный или отсутствующий CSRF токен." });
        }
    }
    next();
}

// Whitelists for ticket validation
const allowedOperators = ["МТС", "МГТС", "Билайн", "МегаФон", "Теле2", "Ростелеком", "Другой"];
const allowedDevices = ["iOS", "Android", "Windows", "macOS", "Linux", "Роутер", "Другое", "Другой"];
const allowedLocations = ["Москва", "Санкт-Петербург", "Краснодар", "Новосибирск", "Владивосток", "Другой"];

// Rate limiting for tickets submission (max 5 requests per 10 minutes from same IP)
const ticketLimiter = rateLimit({
    windowMs: 10 * 60 * 1000,
    max: 5,
    message: {
        success: false,
        error: "Превышен лимит отправки жалоб. Пожалуйста, попробуйте через 10 минут."
    },
    standardHeaders: true,
    legacyHeaders: false,
});

// API endpoint to fetch user reported tickets
app.get("/api/tickets", async (req, res) => {
    try {
        const data = await fs.readFile(ticketsFilePath, "utf-8");
        const tickets = JSON.parse(data);
        res.json({ success: true, tickets });
    } catch (error) {
        console.error("Error reading tickets:", error);
        res.status(500).json({ success: false, error: "Не удалось загрузить список обращений." });
    }
});

// API endpoint to submit a new user ticket (with honeypot, limits and validators)
app.post("/api/tickets", ticketLimiter, async (req, res) => {
    try {
        const { client, operator, device, location, serverId, serverName, description, website } = req.body;

        // 1. Honeypot check (hidden field populated by spam bots)
        if (website) {
            // Silently drop report and return success to confuse bot
            return res.status(201).json({ success: true });
        }

        // 2. Input sanitation
        const clientTrimmed = String(client || "").trim();
        const descTrimmed = String(description || "").trim();
        const operatorVal = String(operator || "").trim();
        const deviceVal = String(device || "").trim();
        const locationVal = String(location || "").trim();
        const serverNameVal = String(serverName || "").trim();

        // 3. Strict Server-Side Validation
        if (!clientTrimmed || !operatorVal || !deviceVal || !locationVal || !serverNameVal || !descTrimmed) {
            return res.status(400).json({
                success: false,
                error: "Все обязательные поля должны быть заполнены."
            });
        }

        if (clientTrimmed.length > 50) {
            return res.status(400).json({
                success: false,
                error: "Имя клиента или логин слишком длинное (максимум 50 символов)."
            });
        }

        if (descTrimmed.length > 1000) {
            return res.status(400).json({
                success: false,
                error: "Описание проблемы слишком длинное (максимум 1000 символов)."
            });
        }

        if (!allowedOperators.includes(operatorVal)) {
            return res.status(400).json({
                success: false,
                error: "Указан некорректный оператор связи."
            });
        }

        if (!allowedDevices.includes(deviceVal)) {
            return res.status(400).json({
                success: false,
                error: "Указано некорректное устройство."
            });
        }

        if (!allowedLocations.includes(locationVal)) {
            return res.status(400).json({
                success: false,
                error: "Указан некорректный регион / город."
            });
        }

        // Clean serverId to prevent injection
        const serverIdClean = serverId ? String(serverId).replace(/[^a-zA-Z0-9_\-]/g, "") : null;

        const newTicket = {
            id: Date.now().toString(36) + Math.random().toString(36).substring(2, 5),
            client: clientTrimmed,
            operator: operatorVal,
            device: deviceVal,
            location: locationVal,
            serverId: serverIdClean,
            serverName: serverNameVal,
            description: descTrimmed,
            status: "investigating",
            createdAt: new Date().toISOString()
        };

        // Save ticket sequentially using file locks
        await executeLocked(ticketsFilePath, async () => {
            let tickets = [];
            try {
                const fileContent = await fs.readFile(ticketsFilePath, "utf-8");
                tickets = JSON.parse(fileContent);
                if (!Array.isArray(tickets)) tickets = [];
            } catch (err) {
                console.warn("Could not read tickets file, resetting to empty array");
                tickets = [];
            }

            tickets.unshift(newTicket);
            await fs.writeFile(ticketsFilePath, JSON.stringify(tickets, null, 2), "utf-8");
        });

        res.status(201).json({ success: true, ticket: newTicket });
    } catch (error) {
        console.error("Error saving ticket:", error);
        res.status(500).json({ success: false, error: "Произошла внутренняя ошибка сервера при сохранении обращения." });
    }
});

// Admin Login API Route
app.post("/api/admin/login", loginLimiter, async (req, res) => {
    try {
        const { password } = req.body;
        if (!password) {
            return res.status(400).json({ success: false, error: "Пароль обязателен к заполнению." });
        }

        const adminPasswordHash = process.env.ADMIN_PASSWORD_HASH;
        if (!adminPasswordHash) {
            return res.status(500).json({
                success: false,
                error: "Пароль администратора не настроена на сервере (отсутствует ADMIN_PASSWORD_HASH)."
            });
        }

        const isMatch = await bcrypt.compare(password, adminPasswordHash);
        if (!isMatch) {
            return res.status(401).json({ success: false, error: "Неверный пароль." });
        }

        // Create session
        const csrfToken = crypto.randomBytes(32).toString("hex");
        const token = jwt.sign({ role: "admin", csrfToken }, SESSION_SECRET, { expiresIn: "12h" });

        res.cookie("admin_session", token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            maxAge: 12 * 60 * 60 * 1000
        });

        res.cookie("csrf_token", csrfToken, {
            httpOnly: false, // client needs to read it
            secure: process.env.NODE_ENV === "production",
            sameSite: "strict",
            maxAge: 12 * 60 * 60 * 1000
        });

        res.json({ success: true });
    } catch (err) {
        console.error("Login error:", err);
        res.status(500).json({ success: false, error: "Внутренняя ошибка сервера при авторизации." });
    }
});

// Admin Logout API Route
app.post("/api/admin/logout", requireAdminAuth, (req, res) => {
    res.clearCookie("admin_session");
    res.clearCookie("csrf_token");
    res.json({ success: true });
});

// Auth check status
app.get("/api/admin/check-auth", (req, res) => {
    const decoded = verifyAdminSession(req);
    if (decoded) {
        res.json({ success: true, authenticated: true });
    } else {
        res.json({ success: true, authenticated: false });
    }
});

// Get all tickets (admin)
app.get("/api/admin/tickets", requireAdminAuth, async (req, res) => {
    try {
        const data = await fs.readFile(ticketsFilePath, "utf-8");
        const tickets = JSON.parse(data);
        res.json({ success: true, tickets });
    } catch (error) {
        console.error("Error reading tickets:", error);
        res.status(500).json({ success: false, error: "Не удалось загрузить список обращений." });
    }
});

// Get configuration settings (admin)
app.get("/api/admin/config", requireAdminAuth, async (req, res) => {
    try {
        const configContent = await fs.readFile(configFilePath, "utf-8");
        const config = JSON.parse(configContent);
        res.json({ success: true, config });
    } catch (error) {
        console.error("Error reading config:", error);
        res.status(500).json({ success: false, error: "Не удалось загрузить настройки." });
    }
});

// Update configuration settings (admin)
app.post("/api/admin/config", requireAdminAuth, csrfCheck, async (req, res) => {
    try {
        const { 
            title, 
            footerText, 
            showReportBtn, 
            supportUrl, 
            supportText, 
            supportEmail,
            supportKbUrl,
            supportKbText,
            announcementEnabled, 
            announcementType, 
            announcementText,
            refreshInterval,
            defaultView,
            uiShowPing,
            uiShowUptimePercentages,
            uiShowFlags,
            uiShowIncidents,
            customLinks,
            historyDays,
            autoIncidentThreshold,
            autoIncidentSeverity,
            autoIncidentEnabled
        } = req.body;
        
        if (!title || !footerText) {
            return res.status(400).json({ success: false, error: "Название сайта и копирайт в футере обязательны." });
        }

        await executeLocked(configFilePath, async () => {
            let currentConfig = {};
            try {
                const configContent = await fs.readFile(configFilePath, "utf-8");
                currentConfig = JSON.parse(configContent);
            } catch (e) {
                currentConfig = {};
            }

            currentConfig.title = String(title).trim();
            currentConfig.footerText = String(footerText).trim();
            currentConfig.showReportBtn = !!showReportBtn;

            // Refresh interval & default view
            const interval = Number(refreshInterval);
            currentConfig.refreshInterval = !isNaN(interval) && interval > 0 ? interval : 30;
            currentConfig.defaultView = ["d", "m"].includes(defaultView) ? defaultView : "d";

            // History days
            const days = Number(historyDays);
            currentConfig.historyDays = !isNaN(days) && days > 0 ? days : 60;

            // Watcher triggers
            const threshold = Number(autoIncidentThreshold);
            currentConfig.autoIncidentThreshold = !isNaN(threshold) && threshold > 0 ? threshold : 3;
            currentConfig.autoIncidentSeverity = ["degraded", "partial_outage", "major_outage"].includes(autoIncidentSeverity) ? autoIncidentSeverity : "degraded";
            currentConfig.autoIncidentEnabled = !!autoIncidentEnabled;

            if (!currentConfig.support) currentConfig.support = {};
            currentConfig.support.url = String(supportUrl || "").trim();
            currentConfig.support.text = String(supportText || "").trim();
            currentConfig.support.email = String(supportEmail || "").trim();
            currentConfig.support.kbUrl = String(supportKbUrl || "").trim();
            currentConfig.support.kbText = String(supportKbText || "").trim();

            if (!currentConfig.announcement) currentConfig.announcement = {};
            currentConfig.announcement.enabled = !!announcementEnabled;
            currentConfig.announcement.type = ["info", "warning", "error"].includes(announcementType) ? announcementType : "info";
            currentConfig.announcement.text = String(announcementText || "").trim();

            if (!currentConfig.ui) currentConfig.ui = {};
            currentConfig.ui.showPing = !!uiShowPing;
            currentConfig.ui.showUptimePercentages = !!uiShowUptimePercentages;
            currentConfig.ui.showFlags = !!uiShowFlags;
            currentConfig.ui.showIncidents = !!uiShowIncidents;

            // Custom links parsing
            if (Array.isArray(customLinks)) {
                currentConfig.customLinks = customLinks
                     .map(link => ({
                        name: String(link.name || "").trim(),
                        url: String(link.url || "").trim()
                    }))
                    .filter(link => link.name && link.url);
            } else {
                currentConfig.customLinks = [];
            }

            await fs.writeFile(configFilePath, JSON.stringify(currentConfig, null, 2), "utf-8");
        });

        // Invalidate overall cache
        apiStatusCache = null;
        res.json({ success: true });
    } catch (error) {
        console.error("Error saving config:", error);
        res.status(500).json({ success: false, error: "Не удалось сохранить настройки." });
    }
});

// Get ticket analytics data (admin)
app.get("/api/admin/tickets/analytics", requireAdminAuth, async (req, res) => {
    try {
        const data = await fs.readFile(ticketsFilePath, "utf-8");
        const tickets = JSON.parse(data);
        
        const total = tickets.length;
        const newCount = tickets.filter(t => t.status === "new" || t.status === "investigating").length;
        const resolvedCount = tickets.filter(t => t.status === "resolved").length;

        const operators = {};
        const devices = {};
        const servers = {};
        const locations = {};

        tickets.forEach(ticket => {
            const op = ticket.operator || "Другой";
            operators[op] = (operators[op] || 0) + 1;

            const dev = ticket.device || "Другое";
            devices[dev] = (devices[dev] || 0) + 1;

            const srv = ticket.serverName || "Неизвестный сервер";
            servers[srv] = (servers[srv] || 0) + 1;

            const loc = ticket.location || "Не указан";
            locations[loc] = (locations[loc] || 0) + 1;
        });

        res.json({
            success: true,
            analytics: {
                total,
                newCount,
                resolvedCount,
                operators,
                devices,
                servers,
                locations
            }
        });
    } catch (error) {
        console.error("Error reading analytics:", error);
        res.status(500).json({ success: false, error: "Не удалось загрузить аналитику." });
    }
});

// Update ticket status (admin)
app.post("/api/admin/tickets/:id/status", requireAdminAuth, csrfCheck, async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        if (!allowedTicketStatuses.includes(status)) {
            return res.status(400).json({ success: false, error: "Недопустимый статус обращения." });
        }

        await executeLocked(ticketsFilePath, async () => {
            let tickets = [];
            try {
                const data = await fs.readFile(ticketsFilePath, "utf-8");
                tickets = JSON.parse(data);
            } catch (err) {
                console.warn("Could not read tickets file, resetting to empty array:", err.message);
                tickets = [];
            }
            if (!Array.isArray(tickets)) tickets = [];

            const index = tickets.findIndex(t => String(t.id) === String(id));
            if (index === -1) {
                throw new Error("TicketNotFound");
            }

            tickets[index].status = status;
            await fs.writeFile(ticketsFilePath, JSON.stringify(tickets, null, 2), "utf-8");
        });

        res.json({ success: true });
    } catch (error) {
        if (error.message === "TicketNotFound") {
            return res.status(404).json({ success: false, error: "Обращение не найдено." });
        }
        console.error("Error updating ticket status:", error);
        res.status(500).json({ success: false, error: "Не удалось обновить статус обращения." });
    }
});

// Get all incidents (admin)
app.get("/api/admin/incidents", requireAdminAuth, async (req, res) => {
    try {
        const incidents = await loadIncidentsSafely();
        res.json({ success: true, incidents });
    } catch (error) {
        console.error("Error loading incidents:", error);
        res.status(500).json({ success: false, error: "Не удалось загрузить инциденты." });
    }
});

// Create new incident (admin)
app.post("/api/admin/incidents", requireAdminAuth, csrfCheck, async (req, res) => {
    try {
        const { title, content, severity, status, affectedServers } = req.body;

        const titleTrimmed = String(title || "").trim();
        const contentTrimmed = String(content || "").trim();

        if (!titleTrimmed || !contentTrimmed) {
            return res.status(400).json({ success: false, error: "Заголовок и описание обязательны." });
        }

        if (!allowedSeverities.includes(severity)) {
            return res.status(400).json({ success: false, error: "Указана неверная степень серьезности инцидента." });
        }

        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({ success: false, error: "Указан неверный статус инцидента." });
        }

        const servers = Array.isArray(affectedServers) ? affectedServers.map(s => String(s).trim()) : [];

        const newIncident = {
            id: Date.now().toString(36) + Math.random().toString(36).substring(2, 5),
            title: titleTrimmed,
            content: contentTrimmed,
            severity,
            status,
            affectedServers: servers,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            updates: []
        };

        await executeLocked(incidentsFilePath, async () => {
            let incidents = [];
            try {
                const data = await fs.readFile(incidentsFilePath, "utf-8");
                incidents = JSON.parse(data);
            } catch (err) {
                console.warn("Could not read incidents file, resetting to empty array:", err.message);
                incidents = [];
            }
            if (!Array.isArray(incidents)) incidents = [];

            incidents.unshift(newIncident);
            await fs.writeFile(incidentsFilePath, JSON.stringify(incidents, null, 2), "utf-8");
        });

        apiStatusCache = null; // Invalidate cache on new incident
        res.status(201).json({ success: true, incident: newIncident });
    } catch (error) {
        console.error("Error creating incident:", error);
        res.status(500).json({ success: false, error: "Не удалось создать инцидент." });
    }
});

// Add update to incident (admin)
app.post("/api/admin/incidents/:id/updates", requireAdminAuth, csrfCheck, async (req, res) => {
    try {
        const { id } = req.params;
        const { status, message } = req.body;

        const messageTrimmed = String(message || "").trim();

        if (!messageTrimmed) {
            return res.status(400).json({ success: false, error: "Сообщение апдейта не может быть пустым." });
        }

        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({ success: false, error: "Указан неверный статус инцидента." });
        }

        await executeLocked(incidentsFilePath, async () => {
            let incidents = [];
            try {
                const data = await fs.readFile(incidentsFilePath, "utf-8");
                incidents = JSON.parse(data);
            } catch (err) {
                console.warn("Could not read incidents file, resetting to empty array:", err.message);
                incidents = [];
            }
            if (!Array.isArray(incidents)) incidents = [];

            const index = incidents.findIndex(inc => String(inc.id) === String(id));
            if (index === -1) {
                throw new Error("IncidentNotFound");
            }

            // Append update
            incidents[index].updates.push({
                status,
                message: messageTrimmed,
                timestamp: new Date().toISOString()
            });

            // Update main status and time
            incidents[index].status = status;
            incidents[index].updatedAt = new Date().toISOString();

            // Auto-resolve or change severity to operational if status is resolved
            if (status === "resolved") {
                incidents[index].severity = "operational";
            }

            await fs.writeFile(incidentsFilePath, JSON.stringify(incidents, null, 2), "utf-8");
        });

        apiStatusCache = null; // Invalidate cache on update
        res.json({ success: true });
    } catch (error) {
        if (error.message === "IncidentNotFound") {
            return res.status(404).json({ success: false, error: "Инцидент не найден." });
        }
        console.error("Error adding incident update:", error);
        res.status(500).json({ success: false, error: "Не удалось добавить обновление." });
    }
});

// Resolve incident (admin)
app.post("/api/admin/incidents/:id/resolve", requireAdminAuth, csrfCheck, async (req, res) => {
    try {
        const { id } = req.params;

        await executeLocked(incidentsFilePath, async () => {
            let incidents = [];
            try {
                const data = await fs.readFile(incidentsFilePath, "utf-8");
                incidents = JSON.parse(data);
            } catch (err) {
                console.warn("Could not read incidents file, resetting to empty array:", err.message);
                incidents = [];
            }
            if (!Array.isArray(incidents)) incidents = [];

            const index = incidents.findIndex(inc => String(inc.id) === String(id));
            if (index === -1) {
                throw new Error("IncidentNotFound");
            }

            incidents[index].status = "resolved";
            incidents[index].severity = "operational";
            incidents[index].updatedAt = new Date().toISOString();
            incidents[index].updates.push({
                status: "resolved",
                message: "Инцидент решен и закрыт.",
                timestamp: new Date().toISOString()
            });

            await fs.writeFile(incidentsFilePath, JSON.stringify(incidents, null, 2), "utf-8");
        });

        apiStatusCache = null; // Invalidate cache on resolve
        res.json({ success: true });
    } catch (error) {
        if (error.message === "IncidentNotFound") {
            return res.status(404).json({ success: false, error: "Инцидент не найден." });
        }
        console.error("Error resolving incident:", error);
        res.status(500).json({ success: false, error: "Не удалось закрыть инцидент." });
    }
});

// Get all maintenances (admin)
app.get("/api/admin/maintenances", requireAdminAuth, async (req, res) => {
    try {
        const maintenances = await loadMaintenancesSafely();
        res.json({ success: true, list: maintenances });
    } catch (error) {
        console.error("Error loading maintenances:", error);
        res.status(500).json({ success: false, error: "Не удалось загрузить запланированные работы." });
    }
});

// Create new maintenance (admin)
app.post("/api/admin/maintenances", requireAdminAuth, csrfCheck, async (req, res) => {
    try {
        const { title, description, startDate, endDate, affectedServers } = req.body;

        const titleTrimmed = String(title || "").trim();
        const descTrimmed = String(description || "").trim();

        if (!titleTrimmed || !descTrimmed || !startDate || !endDate) {
            return res.status(400).json({ success: false, error: "Все поля (заголовок, описание, даты начала и окончания) обязательны." });
        }

        const start = new Date(startDate);
        const end = new Date(endDate);

        if (isNaN(start.getTime()) || isNaN(end.getTime())) {
            return res.status(400).json({ success: false, error: "Некорректный формат дат." });
        }

        if (start >= end) {
            return res.status(400).json({ success: false, error: "Дата начала должна быть меньше даты окончания." });
        }

        const servers = Array.isArray(affectedServers) ? affectedServers.map(s => String(s).trim()) : [];

        const newMaintenance = {
            id: Date.now().toString(36) + Math.random().toString(36).substring(2, 5),
            title: titleTrimmed,
            description: descTrimmed,
            startDate: start.toISOString(),
            endDate: end.toISOString(),
            affectedServers: servers
        };

        await executeLocked(maintenancesFilePath, async () => {
            const list = await loadMaintenancesSafely();
            list.unshift(newMaintenance);
            await fs.writeFile(maintenancesFilePath, JSON.stringify(list, null, 2), "utf-8");
        });

        apiStatusCache = null; // Invalidate status cache
        res.status(201).json({ success: true, maintenance: newMaintenance });
    } catch (error) {
        console.error("Error creating maintenance:", error);
        res.status(500).json({ success: false, error: "Не удалось запланировать работы." });
    }
});

// Delete maintenance (admin)
app.delete("/api/admin/maintenances/:id", requireAdminAuth, csrfCheck, async (req, res) => {
    try {
        const { id } = req.params;

        let deleted = false;
        await executeLocked(maintenancesFilePath, async () => {
            const list = await loadMaintenancesSafely();
            const index = list.findIndex(m => String(m.id) === String(id));
            if (index !== -1) {
                list.splice(index, 1);
                await fs.writeFile(maintenancesFilePath, JSON.stringify(list, null, 2), "utf-8");
                deleted = true;
            }
        });

        if (!deleted) {
            return res.status(404).json({ success: false, error: "Запланированные работы не найдены." });
        }

        apiStatusCache = null; // Invalidate status cache
        res.json({ success: true });
    } catch (error) {
        console.error("Error deleting maintenance:", error);
        res.status(500).json({ success: false, error: "Не удалось удалить запланированные работы." });
    }
});

// Pages Serving Routes
app.get("/admin/login", (req, res) => {
    const decoded = verifyAdminSession(req);
    if (decoded) {
        return res.redirect("/admin");
    }
    res.sendFile(path.join(__dirname, "admin", "login.html"));
});

app.get("/admin", requireAdminAuth, (req, res) => {
    res.sendFile(path.join(__dirname, "admin", "admin.html"));
});

app.get("/admin/admin.js", requireAdminAuth, (req, res) => {
    res.sendFile(path.join(__dirname, "admin", "admin.js"));
});

app.get("/admin/admin.css", requireAdminAuth, (req, res) => {
    res.sendFile(path.join(__dirname, "admin", "admin.css"));
});

// API endpoint to submit a new official incident (Requires ADMIN_TOKEN)
app.post("/api/incidents", async (req, res) => {
    const adminToken = process.env.ADMIN_TOKEN;
    if (!adminToken) {
        return res.status(500).json({
            success: false,
            error: "Панель администратора не настроена на сервере (отсутствует ADMIN_TOKEN)."
        });
    }

    const authHeader = req.headers["authorization"];
    if (!authHeader || !authHeader.startsWith("Bearer ") || authHeader.split(" ")[1] !== adminToken) {
        return res.status(401).json({
            success: false,
            error: "Не авторизован: неверный или отсутствующий токен авторизации."
        });
    }

    try {
        const { title, content, resolved } = req.body;

        const titleTrimmed = String(title || "").trim();
        const contentTrimmed = String(content || "").trim();

        if (!titleTrimmed || !contentTrimmed || resolved === undefined) {
            return res.status(400).json({
                success: false,
                error: "Все обязательные поля (title, content, resolved) должны быть заполнены."
            });
        }

        const newIncident = {
            id: Date.now().toString(36) + Math.random().toString(36).substring(2, 5),
            title: titleTrimmed,
            content: contentTrimmed,
            severity: resolved ? "operational" : "partial_outage",
            status: resolved ? "resolved" : "investigating",
            affectedServers: [],
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            updates: []
        };

        // Write sequentially using file lock
        await executeLocked(incidentsFilePath, async () => {
            let incidents = [];
            try {
                const fileContent = await fs.readFile(incidentsFilePath, "utf-8");
                incidents = JSON.parse(fileContent);
                if (!Array.isArray(incidents)) incidents = [];
            } catch (err) {
                console.warn("Could not read incidents file, resetting to empty array");
                incidents = [];
            }

            incidents.unshift(newIncident);
            await fs.writeFile(incidentsFilePath, JSON.stringify(incidents, null, 2), "utf-8");
        });

        apiStatusCache = null; // Invalidate cache on public incident
        res.status(201).json({ success: true, incident: newIncident });
    } catch (error) {
        console.error("Error saving incident:", error);
        res.status(500).json({ success: false, error: "Произошла ошибка при сохранении инцидента." });
    }
});
app.get("/api/status", async (req, res) => {
    const nowTime = Date.now();

    // 1. Check in-memory cache validity (60s TTL)
    if (apiStatusCache && (nowTime - lastCacheTime < CACHE_TTL_MS)) {
        return res.json(apiStatusCache);
    }

    let configData = null;
    try {
        const configContent = await fs.readFile(configFilePath, "utf-8");
        configData = JSON.parse(configContent);
    } catch (err) {
        configData = {};
    }
    const historyDays = configData && configData.historyDays ? Number(configData.historyDays) : 60;

    let maintenances = [];
    try {
        maintenances = await loadMaintenancesSafely();
    } catch (err) {
        console.warn("Could not load maintenances:", err.message);
    }

    const GATUS_API_URL = process.env.GATUS_API_URL || "http://localhost:8080";
    let fetchUrl = `${GATUS_API_URL}/api/v1/endpoints/statuses`;
    fetchUrl = fetchUrl.replace("//localhost", "//127.0.0.1");

    let rawData = null;

    // 2. Fetch live monitor list and status from Gatus REST API
    try {
        const response = await fetch(fetchUrl, {
            method: "GET",
            headers: {
                "Content-Type": "application/json"
            },
            signal: AbortSignal.timeout(3000)
        });

        if (response.ok) {
            rawData = await response.json();
        } else {
            console.error(`Gatus API returned status: ${response.status}`);
        }
    } catch (error) {
        console.warn("Could not fetch status from Gatus API, falling back to SQLite database:", error.message);
    }

    let db = null;
    try {
        let dbPath = process.env.GATUS_DB_PATH || "data/data.db";
        if (!path.isAbsolute(dbPath)) {
            dbPath = path.join(__dirname, dbPath);
        } else {
            try {
                await fs.access(dbPath);
            } catch (err) {
                console.error(`[Database Warning] Gatus DB path "${dbPath}" is not accessible: ${err.message}. Falling back to local development database.`);
                dbPath = path.join(__dirname, "data", "data.db");
            }
        }
        db = new Database(dbPath, { readonly: true, fileMustExist: true });
        db.pragma('busy_timeout = 5000');

        // 3. Fallback: load endpoints list from SQLite if REST API was unavailable
        if (!rawData || !Array.isArray(rawData) || rawData.length === 0) {
            const endpoints = db.prepare(`
                SELECT e.endpoint_id, e.endpoint_name, e.endpoint_key, e.endpoint_group, r.success, r.timestamp
                FROM endpoints e
                LEFT JOIN (
                    SELECT r1.endpoint_id, r1.success, r1.timestamp
                    FROM endpoint_results r1
                    INNER JOIN (
                        SELECT endpoint_id, MAX(timestamp) as max_ts
                        FROM endpoint_results
                        GROUP BY endpoint_id
                    ) r2 ON r1.endpoint_id = r2.endpoint_id AND r1.timestamp = r2.max_ts
                ) r ON e.endpoint_id = r.endpoint_id
            `).all();

            rawData = endpoints.map(ep => {
                let formattedTimestamp = ep.timestamp;
                if (formattedTimestamp && formattedTimestamp.includes(" +0000 UTC")) {
                    formattedTimestamp = formattedTimestamp.substring(0, 19).replace(' ', 'T') + 'Z';
                }
                return {
                    name: ep.endpoint_name,
                    group: ep.endpoint_group,
                    key: ep.endpoint_key,
                    results: ep.timestamp ? [{
                        timestamp: formattedTimestamp,
                        success: ep.success === 1
                    }] : []
                };
            });
        }

        let monitors = [];
        let history = {};

        const now = new Date();
        const nowUnixSec = Math.floor(now.getTime() / 1000);

        // Boundaries for overall uptimes
        const ts24h = nowUnixSec - 24 * 3600;
        const ts7d = nowUnixSec - 7 * 24 * 3600;
        const ts60d = nowUnixSec - historyDays * 24 * 3600;

        const downtimeMultiplier = CHECK_INTERVAL_SEC / 60; // 120s -> 2 minutes

        function getFailedDuringMaintenance(endpointId, startUnixSec, endUnixSec, affectedMaintenances) {
            let totalFailed = 0;
            for (const m of affectedMaintenances) {
                const mStartUnix = Math.floor(new Date(m.startDate).getTime() / 1000);
                const mEndUnix = Math.floor(new Date(m.endDate).getTime() / 1000);
                
                // Intersection of maintenance window [mStartUnix, mEndUnix] and query interval [startUnixSec, endUnixSec]
                const intersectStartUnix = Math.max(startUnixSec, mStartUnix);
                const intersectEndUnix = Math.min(endUnixSec, mEndUnix);
                
                if (intersectStartUnix < intersectEndUnix) {
                    const startDb = new Date(intersectStartUnix * 1000).toISOString().substring(0, 19).replace('T', ' ');
                    const endDb = new Date(intersectEndUnix * 1000).toISOString().substring(0, 19).replace('T', ' ');
                    
                    const row = db.prepare(`
                        SELECT COUNT(*) as failed_count 
                        FROM endpoint_results 
                        WHERE endpoint_id = ? 
                          AND success = 0 
                          AND substr(timestamp, 1, 19) >= ? 
                          AND substr(timestamp, 1, 19) <= ?
                    `).get(endpointId, startDb, endDb);
                    
                    if (row) {
                        totalFailed += row.failed_count;
                    }
                }
            }
            return totalFailed;
        }

        // 1. Generate local days list for last historyDays days
        const localDays = [];
        for (let i = historyDays - 1; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const year = d.getFullYear();
            const month = String(d.getMonth() + 1).padStart(2, '0');
            const date = String(d.getDate()).padStart(2, '0');
            localDays.push(`${year}-${month}-${date}`);
        }

        // Calculate start of the oldest day (local time 00:00:00) in UTC unix timestamp (seconds)
        const oldestLocalDate = new Date();
        oldestLocalDate.setDate(oldestLocalDate.getDate() - (historyDays - 1));
        oldestLocalDate.setHours(0, 0, 0, 0);
        const startUnixTimestampSec = Math.floor(oldestLocalDate.getTime() / 1000);

        // 2. Generate local half-hour slots for last 24 hours in UTC
        const currentHalfHourUtc = new Date(now);
        currentHalfHourUtc.setUTCMinutes(now.getUTCMinutes() >= 30 ? 30 : 0, 0, 0);

        const daySlots = [];
        for (let i = 47; i >= 0; i--) {
            const slotTime = new Date(currentHalfHourUtc.getTime() - i * 30 * 60 * 1000);
            const year = slotTime.getUTCFullYear();
            const monthStr = String(slotTime.getUTCMonth() + 1).padStart(2, '0');
            const dateStr = String(slotTime.getUTCDate()).padStart(2, '0');
            const hoursStr = String(slotTime.getUTCHours()).padStart(2, '0');
            const minsStr = String(slotTime.getUTCMinutes()).padStart(2, '0');

            daySlots.push({
                slot: `${hoursStr}:${minsStr}`,
                time: slotTime.toISOString(),
                fullKey: `${year}-${monthStr}-${dateStr} ${hoursStr}:${minsStr}`,
                status: "nodata",
                downMin: 0
            });
        }

        // Prepare database statements
        const getEndpointIdStmt = db.prepare(`
            SELECT endpoint_id FROM endpoints 
            WHERE endpoint_name = ? 
               OR endpoint_key = ? 
               OR endpoint_key = ?
        `);

        const getUptimeStatsStmt = db.prepare(`
            SELECT 
              SUM(CASE WHEN hour_unix_timestamp >= ? THEN successful_executions ELSE 0 END) as successful_24h,
              SUM(CASE WHEN hour_unix_timestamp >= ? THEN total_executions ELSE 0 END) as total_24h,
              SUM(CASE WHEN hour_unix_timestamp >= ? THEN successful_executions ELSE 0 END) as successful_7d,
              SUM(CASE WHEN hour_unix_timestamp >= ? THEN total_executions ELSE 0 END) as total_7d,
              SUM(CASE WHEN hour_unix_timestamp >= ? THEN successful_executions ELSE 0 END) as successful_60d,
              SUM(CASE WHEN hour_unix_timestamp >= ? THEN total_executions ELSE 0 END) as total_60d
            FROM endpoint_uptimes
            WHERE endpoint_id = ? AND hour_unix_timestamp >= ?
        `);

        const getDailyHistoryStmt = db.prepare(`
            SELECT 
              strftime('%Y-%m-%d %H:', datetime(substr(timestamp, 1, 19))) || (CASE WHEN CAST(strftime('%M', datetime(substr(timestamp, 1, 19))) AS INTEGER) >= 30 THEN '30' ELSE '00' END) as local_slot,
              MIN(success) as min_success,
              COUNT(CASE WHEN success = 0 THEN 1 END) as failed_count,
              COUNT(*) as total_count,
              AVG(duration) as avg_duration
            FROM endpoint_results
            WHERE endpoint_id = ? AND substr(timestamp, 1, 19) >= ?
            GROUP BY local_slot
        `);

        const getHourlyUptimes24hStmt = db.prepare(`
            SELECT 
              hour_unix_timestamp,
              successful_executions,
              total_executions
            FROM endpoint_uptimes
            WHERE endpoint_id = ? AND hour_unix_timestamp >= ?
        `);

        const getMonthlyHistoryStmt = db.prepare(`
            SELECT 
              strftime('%Y-%m-%d', datetime(hour_unix_timestamp, 'unixepoch', 'localtime')) as local_date,
              SUM(successful_executions) as successful,
              SUM(total_executions) as total
            FROM endpoint_uptimes
            WHERE endpoint_id = ? AND hour_unix_timestamp >= ?
            GROUP BY local_date
        `);

        for (const service of rawData) {
            const serviceKey = service.key || (service.group ? `${service.group}_${service.name}` : service.name);
            const endpointRow = getEndpointIdStmt.get(service.name, serviceKey, service.name);

            let uptime1d = 100.00;
            let uptime7d = 100.00;
            let uptime60d = 100.00;

            // Deep clone standard structures for this service
            const day = daySlots.map(s => ({ ...s }));
            const month = localDays.map(dateStr => ({
                date: dateStr,
                uptime: null,
                downMin: 0
            }));

            // Filter maintenances affecting this server
            const serviceMaintenances = maintenances.filter(m => m.affectedServers && m.affectedServers.includes(service.name));

            if (endpointRow) {
                const endpointId = endpointRow.endpoint_id;
                console.log(`[API Status] Aggregating history for service "${service.name}" (ID: ${endpointId})`);

                // Query overall uptimes
                const stats = getUptimeStatsStmt.get(ts24h, ts24h, ts7d, ts7d, ts60d, ts60d, endpointId, ts60d);
                if (stats) {
                    // Adjust uptimes by treating failed executions during maintenance as successful
                    const failed24h = getFailedDuringMaintenance(endpointId, ts24h, nowUnixSec, serviceMaintenances);
                    const failed7d = getFailedDuringMaintenance(endpointId, ts7d, nowUnixSec, serviceMaintenances);
                    const failed60d = getFailedDuringMaintenance(endpointId, ts60d, nowUnixSec, serviceMaintenances);

                    const successful_24h_adj = Math.min(stats.total_24h, stats.successful_24h + failed24h);
                    const successful_7d_adj = Math.min(stats.total_7d, stats.successful_7d + failed7d);
                    const successful_60d_adj = Math.min(stats.total_60d, stats.successful_60d + failed60d);

                    uptime1d = stats.total_24h > 0 ? Number(((successful_24h_adj / stats.total_24h) * 100).toFixed(2)) : 100.00;
                    uptime7d = stats.total_7d > 0 ? Number(((successful_7d_adj / stats.total_7d) * 100).toFixed(2)) : 100.00;
                    uptime60d = stats.total_60d > 0 ? Number(((successful_60d_adj / stats.total_60d) * 100).toFixed(2)) : 100.00;
                }

                // Query and map daily history (local timezone) - query 25h to cover the oldest slot fully
                const yesterdayUtc = new Date(nowTime - 25 * 3600 * 1000);
                const yesterdayUtcStr = yesterdayUtc.toISOString().substring(0, 19).replace('T', ' ');

                const dailyRows = getDailyHistoryStmt.all(endpointId, yesterdayUtcStr);
                const dailyMap = new Map(dailyRows.map(r => [r.local_slot, r]));

                // Query hourly uptimes for last 25h as a fallback for pruned raw results
                const hourlyRows = getHourlyUptimes24hStmt.all(endpointId, ts24h - 3600);
                console.log(`  - loaded ${dailyRows.length} raw checks (results table) and ${hourlyRows.length} hourly aggregates (uptimes table)`);

                const hourlyMap = new Map();
                hourlyRows.forEach(row => {
                    const hourDate = new Date(row.hour_unix_timestamp * 1000);
                    const y = hourDate.getUTCFullYear();
                    const m = String(hourDate.getUTCMonth() + 1).padStart(2, '0');
                    const d = String(hourDate.getUTCDate()).padStart(2, '0');
                    const h = String(hourDate.getUTCHours()).padStart(2, '0');

                    hourlyMap.set(`${y}-${m}-${d} ${h}:00`, row);
                    hourlyMap.set(`${y}-${m}-${d} ${h}:30`, row);
                });

                day.forEach(item => {
                    const slotStartUnix = Math.floor(new Date(item.time).getTime() / 1000);
                    const slotEndUnix = slotStartUnix + 30 * 60;
                    
                    let isMaintenance = false;
                    for (const m of serviceMaintenances) {
                        const mStartUnix = Math.floor(new Date(m.startDate).getTime() / 1000);
                        const mEndUnix = Math.floor(new Date(m.endDate).getTime() / 1000);
                        if (slotStartUnix < mEndUnix && slotEndUnix > mStartUnix) {
                            isMaintenance = true;
                            break;
                        }
                    }

                    const dbRow = dailyMap.get(item.fullKey);
                    item.ping = dbRow && dbRow.total_count > 0 ? Math.round(dbRow.avg_duration / 1000000) : null;

                    if (isMaintenance) {
                        item.status = "maintenance";
                        item.downMin = 0;
                    } else {
                        if (dbRow) {
                            if (dbRow.failed_count > 0) {
                                item.status = "down";
                            } else if (dbRow.total_count > 0) {
                                item.status = "up";
                            }
                            item.downMin = dbRow.failed_count * downtimeMultiplier;
                        } else {
                            // Fallback to hourly uptime stats if raw result is missing (pruned)
                            const hourRow = hourlyMap.get(item.fullKey);
                            if (hourRow && hourRow.total_executions > 0) {
                                if (hourRow.successful_executions === hourRow.total_executions) {
                                    item.status = "up";
                                    item.downMin = 0;
                                } else {
                                    item.status = "down";
                                    const totalHourDown = (hourRow.total_executions - hourRow.successful_executions) * downtimeMultiplier;
                                    item.downMin = Math.round(totalHourDown / 2);
                                }
                            }
                        }
                    }
                    delete item.fullKey;
                });

                // Query and map monthly history (local timezone)
                const monthlyRows = getMonthlyHistoryStmt.all(endpointId, startUnixTimestampSec);
                const monthlyMap = new Map(monthlyRows.map(r => [r.local_date, r]));
                month.forEach(item => {
                    const dbRow = monthlyMap.get(item.date);
                    if (dbRow && dbRow.total > 0) {
                        const dayStartUnix = Math.floor(new Date(item.date + 'T00:00:00').getTime() / 1000);
                        const dayEndUnix = Math.floor(new Date(item.date + 'T23:59:59').getTime() / 1000);
                        const failedThisDay = getFailedDuringMaintenance(endpointId, dayStartUnix, dayEndUnix, serviceMaintenances);

                        const successful_adj = Math.min(dbRow.total, dbRow.successful + failedThisDay);
                        item.uptime = Number(((successful_adj / dbRow.total) * 100).toFixed(1));
                        item.downMin = Math.max(0, (dbRow.total - successful_adj) * downtimeMultiplier);
                    }
                });
            } else {
                // Endpoint not found in DB
                day.forEach(item => delete item.fullKey);
            }

            // Extract live status parameters (for UI details drawer / status line)
            const lastResult = service.results && service.results[service.results.length - 1];
            let status = lastResult ? (lastResult.success ? 1 : 0) : (service.results && service.results[0] ? (service.results[0].success ? 1 : 0) : 1);
            const ping = lastResult ? Math.round(lastResult.duration / 1000000) : (service.ping || null);
            let msg = lastResult ? (lastResult.success ? "Connected" : "Outage detected") : (service.msg || "Connected");
            const lastChecked = lastResult ? lastResult.timestamp : (service.lastChecked || new Date().toISOString());

            // Check if currently under active maintenance
            let isCurrentMaintenance = false;
            for (const m of serviceMaintenances) {
                const mStartUnix = Math.floor(new Date(m.startDate).getTime() / 1000);
                const mEndUnix = Math.floor(new Date(m.endDate).getTime() / 1000);
                if (nowUnixSec >= mStartUnix && nowUnixSec <= mEndUnix) {
                    isCurrentMaintenance = true;
                    break;
                }
            }

            if (isCurrentMaintenance) {
                status = 2; // Maintenance status
                msg = "Maintenance";
            }

            monitors.push({
                id: service.name,
                name: service.name,
                group: service.group || "VPN",
                type: "port", // compatibility
                active: true,
                status: status,
                msg: msg,
                ping: ping,
                uptime: uptime60d,
                uptime1d: uptime1d,
                uptime24h: uptime1d,
                uptime7d: uptime7d,
                uptime30d: uptime60d, // fallback compatibility
                uptime60d: uptime60d,
                lastChecked: lastChecked
            });

            history[service.name] = {
                day,
                month
            };
        }

        // Load official incidents
        const incidents = await loadIncidentsSafely();

        // Load configuration settings
        let configData = null;
        try {
            const configContent = await fs.readFile(configFilePath, "utf-8");
            configData = JSON.parse(configContent);
        } catch (err) {
            console.warn("Could not load config.json, using default configurations.");
            configData = {
                title: process.env.DASHBOARD_TITLE || "Maybe VPN",
                refreshInterval: 30,
                defaultView: "d",
                showReportBtn: true,
                footerText: `© 2026 ${process.env.DASHBOARD_TITLE || "Maybe VPN"}. Данные защищены.`,
                announcement: {
                    enabled: false,
                    type: "info",
                    text: "Внимание: планируются профилактические работы на стороне хостинг-провайдера."
                },
                support: {
                    url: "https://t.me/maybe_vpn_support",
                    text: "Поддержка Telegram",
                    email: "support@maybevpn.org"
                },
                customLinks: [
                    { name: "Официальный сайт", url: "https://maybevpn.org" },
                    { name: "Личный кабинет", url: "https://maybevpn.org/cabinet" },
                    { name: "Инструкции", url: "https://maybevpn.org/docs" }
                ],
                ui: {
                    showPing: true,
                    showUptimePercentages: true
                },
                groupMap: {
                    "VPN": {
                        "name": "Сеть VPN серверов",
                        "icon": "fa-solid fa-shield-halved"
                    }
                },
                monitorMap: [
                    { pattern: "DE", name: "Германия", code: "de" },
                    { pattern: "FL", name: "Финляндия", code: "fi" },
                    { pattern: "FI", name: "Финляндия", code: "fi" },
                    { pattern: "NL", name: "Нидерланды", code: "nl" },
                    { pattern: "SE", name: "Швеция", code: "se" },
                    { pattern: "SE", name: "Швеция", code: "se" },
                    { pattern: "US", name: "США", code: "us" },
                    { pattern: "GB", name: "Великобритания", code: "gb" },
                    { pattern: "UK", name: "Великобритания", code: "gb" },
                    { pattern: "FR", name: "Франция", code: "fr" },
                    { pattern: "PL", name: "Польша", code: "pl" },
                    { pattern: "KZ", name: "Казахстан", code: "kz" },
                    { pattern: "TR", name: "Турция", code: "tr" },
                    { pattern: "RU", name: "Россия", code: "ru" },
                    { pattern: "UA", name: "Украина", code: "ua" },
                    { pattern: "AT", name: "Австрия", code: "at" },
                    { pattern: "CH", name: "Швейцария", code: "ch" },
                    { pattern: "ES", name: "Испания", code: "es" },
                    { pattern: "IT", name: "Италия", code: "it" },
                    { pattern: "CA", name: "Канада", code: "ca" },
                    { pattern: "JP", name: "Япония", code: "jp" },
                    { pattern: "SG", name: "Сингапур", code: "sg" },
                    { pattern: "HK", name: "Гонконг", code: "hk" },
                    { pattern: "AU", name: "Австралия", code: "au" },
                    { pattern: "NO", name: "Норвегия", code: "no" },
                    { pattern: "DK", name: "Дания", code: "dk" },
                    { pattern: "CZ", name: "Чехия", code: "cz" },
                    { pattern: "BG", name: "Болгария", code: "bg" },
                    { pattern: "RO", name: "Румыния", code: "ro" },
                    { pattern: "HU", name: "Венгрия", code: "hu" },
                    { pattern: "EE", name: "Эстония", code: "ee" },
                    { pattern: "LV", name: "Латвия", code: "lv" },
                    { pattern: "LT", name: "Литва", code: "lt" },
                    { pattern: "IE", name: "Ирландия", code: "ie" },
                    { pattern: "IS", name: "Исландия", code: "is" },
                    { pattern: "CY", name: "Кипр", code: "cy" },
                    { pattern: "AE", name: "ОАЭ", "code": "ae" },
                    { pattern: "IN", name: "Индия", "code": "in" },
                    { pattern: "KR", name: "Южная Корея", "code": "kr" },
                    { pattern: "BR", name: "Бразилия", "code": "br" },
                    { pattern: "MX", name: "Мексика", "code": "mx" }
                ]
            };
        }

        const responseData = {
            success: true,
            source: "gatus",
            config: configData,
            monitors: monitors,
            incidents: incidents,
            history: history,
            maintenances: maintenances
        };

        // Update cache
        apiStatusCache = responseData;
        lastCacheTime = nowTime;

        // Close connection immediately
        try {
            db.close();
            db = null;
        } catch (e) {
            console.error("Error closing database connection:", e);
        }

        return res.json(responseData);

    } catch (err) {
        console.error("Error executing database status aggregation:", err);
        if (db) {
            try {
                db.close();
            } catch (closeErr) {
                console.error("Error closing database during error cleanup:", closeErr);
            }
        }

        // Fallback to cache if available
        if (apiStatusCache) {
            console.warn("Serving stale status data from cache due to database/API error:", err.message);
            return res.json(apiStatusCache);
        }

        return res.status(503).json({
            success: false,
            error: "Service Unavailable",
            message: `Не удалось загрузить данные о статусе систем. Ошибка: ${err.message}`
        });
    }
});


async function runAutoIncidentWatcher() {
    try {
        // Load thresholds from config
        let complaintThreshold = 3;
        let autoIncidentSeverity = "degraded";
        let autoIncidentEnabled = true;
        try {
            const configContent = await fs.readFile(configFilePath, "utf-8");
            const config = JSON.parse(configContent);
            if (config.autoIncidentEnabled !== undefined) {
                autoIncidentEnabled = !!config.autoIncidentEnabled;
            }
            if (!autoIncidentEnabled) {
                return; // Watcher is disabled in config
            }
            if (config.autoIncidentThreshold !== undefined) {
                complaintThreshold = Number(config.autoIncidentThreshold) || 3;
            }
            if (config.autoIncidentSeverity) {
                autoIncidentSeverity = config.autoIncidentSeverity;
            }
        } catch (e) {
            // Use defaults
        }

        // 1. Load tickets
        let tickets = [];
        try {
            const ticketsData = await fs.readFile(ticketsFilePath, "utf-8");
            tickets = JSON.parse(ticketsData);
        } catch (e) {
            tickets = [];
        }
        if (!Array.isArray(tickets)) tickets = [];

        // 2. Load incidents
        let incidents = [];
        try {
            const incidentsData = await fs.readFile(incidentsFilePath, "utf-8");
            incidents = JSON.parse(incidentsData);
        } catch (e) {
            incidents = [];
        }
        if (!Array.isArray(incidents)) incidents = [];

        const now = Date.now();
        const timeLimit15m = now - 15 * 60 * 1000;
        const timeLimit30m = now - 30 * 60 * 1000;

        // --- SECTION A: AUTO-CREATE INCIDENTS ---
        // Filter active tickets in last 15 minutes
        const activeTickets15m = tickets.filter(t => {
            const isRecent = new Date(t.createdAt).getTime() > timeLimit15m;
            const isActive = t.status === "new" || t.status === "investigating";
            return isRecent && isActive;
        });

        // Group by serverId
        const serverComplaints = {};
        activeTickets15m.forEach(t => {
            if (t.serverId) {
                if (!serverComplaints[t.serverId]) {
                    serverComplaints[t.serverId] = {
                        count: 0,
                        serverName: t.serverName || t.serverId
                    };
                }
                serverComplaints[t.serverId].count++;
            }
        });

        let databaseUpdated = false;

        // Check each server for complaint threshold
        for (const [serverId, info] of Object.entries(serverComplaints)) {
            if (info.count >= complaintThreshold) {
                // Check if there is already an active incident for this server
                const hasActiveIncident = incidents.some(inc => {
                    const isNotResolved = inc.status !== "resolved";
                    const affectsThisServer = Array.isArray(inc.affectedServers) && inc.affectedServers.includes(serverId);
                    return isNotResolved && affectsThisServer;
                });

                if (!hasActiveIncident) {
                    console.log(`[Watcher] Threshold exceeded for server ${info.serverName} (${info.count} complaints). Creating auto incident.`);
                    const newIncident = {
                        id: "auto-" + Date.now().toString(36) + Math.random().toString(36).substring(2, 5),
                        title: `Автоматический отчет: сбой сервера ${info.serverName}`,
                        content: `Система автоматически зафиксировала повышенное количество жалоб от пользователей на сервер ${info.serverName} (${info.count} жалоб за последние 15 минут). Проводится проверка.`,
                        severity: autoIncidentSeverity,
                        status: "investigating",
                        affectedServers: [serverId],
                        createdAt: new Date().toISOString(),
                        updatedAt: new Date().toISOString(),
                        updates: [
                            {
                                status: "investigating",
                                message: "Система зафиксировала аномальное количество жалоб на подключение.",
                                timestamp: new Date().toISOString()
                            }
                        ],
                        isAuto: true
                    };
                    incidents.unshift(newIncident);
                    databaseUpdated = true;
                }
            }
        }

        // --- SECTION B: AUTO-RESOLVE INCIDENTS ---
        // For each active auto incident, check if there are any recent tickets in the last 30 minutes
        for (let i = 0; i < incidents.length; i++) {
            const inc = incidents[i];
            if (inc.isAuto && inc.status !== "resolved") {
                const affected = Array.isArray(inc.affectedServers) ? inc.affectedServers : [];
                
                // Count tickets for these servers in the last 30 minutes
                const recentTicketsCount = tickets.filter(t => {
                    const isRecent = new Date(t.createdAt).getTime() > timeLimit30m;
                    const isActive = t.status === "new" || t.status === "investigating";
                    const isAffected = affected.includes(t.serverId);
                    return isRecent && isActive && isAffected;
                }).length;

                if (recentTicketsCount === 0) {
                    console.log(`[Watcher] No recent complaints for auto incident ${inc.title}. Resolving.`);
                    inc.status = "resolved";
                    inc.severity = "operational";
                    inc.updatedAt = new Date().toISOString();
                    inc.updates.push({
                        status: "resolved",
                        message: "Автоматическое разрешение: жалоб от пользователей больше не поступало. Система переведена в штатный режим.",
                        timestamp: new Date().toISOString()
                    });
                    databaseUpdated = true;
                }
            }
        }

        if (databaseUpdated) {
            await executeLocked(incidentsFilePath, async () => {
                await fs.writeFile(incidentsFilePath, JSON.stringify(incidents, null, 2), "utf-8");
            });
            apiStatusCache = null; // Invalidate cache
        }
    } catch (err) {
        console.error("[Watcher Error] Error running auto-incident watcher:", err);
    }
}

// Start auto-incident watcher
setInterval(runAutoIncidentWatcher, 60000);
runAutoIncidentWatcher();

app.listen(PORT, "127.0.0.1", () => {
    console.log(`Uptime Dashboard proxy running on http://127.0.0.1:${PORT}`);
    console.log(`Connecting securely to Gatus at ${process.env.GATUS_API_URL || "http://localhost:8080"}`);
});
