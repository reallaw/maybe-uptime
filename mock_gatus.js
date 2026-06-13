import express from "express";

const app = express();
const PORT = 8080;

function generateResults(serviceName) {
    const results = [];
    const now = Date.now();
    const intervalMs = 120 * 1000;
    const numChecks = 21600;
    
    for (let i = numChecks - 1; i >= 0; i--) {
        const timestamp = new Date(now - i * intervalMs);
        let success = true;
        let errors = [];
        
        if (serviceName === "FL 443") {
            const hours = timestamp.getUTCHours();
            const day = timestamp.getUTCDate();
            const month = timestamp.getUTCMonth();
            if (day === 11 && month === 5 && hours >= 14 && hours < 16) {
                success = false;
                errors = ["Connection timeout"];
            }
        } else if (serviceName === "NL 443") {
            if (i % 500 === 0) {
                success = false;
                errors = ["HTTP 502 Bad Gateway"];
            }
        }
        
        results.push({
            timestamp: timestamp.toISOString(),
            success: success,
            duration: Math.round((50 + Math.random() * 100) * 1000000),
            errors: errors
        });
    }
    
    return results;
}

const mockData = {
    "DE 443": {
        name: "DE 443",
        group: "VPN",
        key: "VPN_DE 443",
        results: generateResults("DE 443")
    },
    "FL 443": {
        name: "FL 443",
        group: "VPN",
        key: "VPN_FL 443",
        results: generateResults("FL 443")
    },
    "NL 443": {
        name: "NL 443",
        group: "VPN",
        key: "VPN_NL 443",
        results: generateResults("NL 443")
    }
};

app.get("/api/v1/endpoints/statuses", (req, res) => {
    const summary = Object.values(mockData).map(service => {
        return {
            name: service.name,
            group: service.group,
            key: service.key,
            results: service.results.slice(-20)
        };
    });
    res.json(summary);
});

app.get("/api/v1/endpoints/:serviceKey/statuses", (req, res) => {
    const { serviceKey } = req.params;
    const serviceName = serviceKey.replace("VPN_", "");
    const service = mockData[serviceName];
    if (service) {
        res.json({
            name: service.name,
            group: service.group,
            key: service.key,
            results: service.results
        });
    } else {
        res.status(404).json({ error: "Not found" });
    }
});

app.listen(PORT, "127.0.0.1", () => {
    console.log(`Mock Gatus API running on http://127.0.0.1:${PORT}`);
});
