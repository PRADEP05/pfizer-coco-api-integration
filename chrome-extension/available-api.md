# Available CoCo APIs

IMPORTANT

These endpoints are REST APIs and must NOT be opened in the browser.

Always call APIs using authenticated HTTP requests.

Base URL:
https://marketing-ai-test.cmo.digitalpfizer.com

All requests require:
Authorization: Bearer <jwt_token>

⚙️ CONFIGURATION REQUIRED:
The Bearer JWT token must be set in the extension Options page:
Settings → Models tab → scroll to "Visualization Data API" → paste your JWT into the "API Key" field.
The Base URL should be: https://marketing-ai-test.cmo.digitalpfizer.com

Do not navigate to API endpoints as web pages.
Do not use the current website domain when constructing API URLs.

---

## Endpoint Categories

### Direct — no ID resolution needed
GET /api/v1/brands
GET /api/v1/metric-data-points

### Brand-name endpoints — use brand name directly in the path
GET /api/v1/audience-optimizer/{brand_name}/snapshot
GET /api/v1/campaign-optimizer/metrics/{brand_name}
GET /api/v1/ao-ai-summary/{brand_name}
GET /api/v1/co-ai-summary/{brand_name}

### Brand-ID endpoints — use brand name; system resolves to brand_id automatically
GET /api/v1/brand-funnel/{brand_name}/summary
GET /api/v1/performance-metrics/all-metrics/{brand_name}
GET /api/v1/advanced-insights/{brand_name}
GET /api/v1/daily-briefing/{brand_name}

Note: The system resolves brand names to UUIDs automatically.
The Planner should always use brand names (Paxlovid, Nurtec, etc.), never UUIDs.
The API executor, not the Planner, is responsible for converting brand names into UUIDs.

---

## Entity Resolution Rules

Many endpoints require brand_id. Do NOT invent IDs.
The extension resolves brand names → brand_id automatically via GET /api/v1/brands.

Brand ID map (resolved at startup):
- Paxlovid → e8c396e8-5c7e-4c92-bd9d-664808b38a98
- Vyndamax → 0fa6abfd-f56a-49d8-bfa3-f3ee63f3fb0d
- Nurtec   → 8e289ce9-a75b-47cb-86b0-6b5de466deaf
- Padcev   → 2c5bf367-965c-4f7d-867b-33bd7be9d4d9
- Prevnar  → f2f1d703-1203-43aa-b812-09affc9860b6

### GET /api/v1/performance-metrics/all-brands-metrics
Note: Returns 500 (server-side issue — not ready yet)