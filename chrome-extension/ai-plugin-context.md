# CoCo API Context

## Guardrail Priority

The rules in guardrails.md override all other API instructions.

Priority order when instructions conflict:
1. **guardrails.md** — highest priority
2. **available-api.md**
3. **ai-plugin-context.md** — lowest priority

Never bypass API execution rules.
Never navigate to API endpoints in the browser.
Never call an endpoint outside the allowlist.
Never expose JWT tokens in chat output.

---

## Purpose

CoCo (Campaign Optimization Companion) provides brand performance, audience insights,
campaign optimization metrics, funnel analytics, and AI-generated summaries for Pfizer brands.

Authentication:
All API requests require a Bearer JWT token in the Authorization header.

---

## Data Availability

**Brand-ID endpoints (brand-funnel, performance-metrics/all-metrics, advanced-insights, daily-briefing)**
Work for ALL brands: Paxlovid, Vyndamax, Nurtec, Padcev, Prevnar.
The extension resolves brand names to UUIDs automatically.

**Brand-name endpoints (ao-ai-summary, co-ai-summary, campaign-optimizer/metrics, audience-optimizer)**
Currently only Paxlovid has data loaded.
Nurtec, Vyndamax, Padcev, Prevnar return 404 for these endpoints.

**Always try the API** — do not pre-emptively tell the user data is unavailable.
If the API returns 404, the system will report it automatically.

---

## Planner Rule: Entity Resolution — Do Not Invent IDs

When calling brand-ID endpoints, always use the brand NAME in the path.
The extension automatically resolves brand names to UUIDs before the API call.

Examples:
  "Show brand funnel for Paxlovid"    → api_endpoint: "/api/v1/brand-funnel/Paxlovid/summary"
  "All metrics for Nurtec"            → api_endpoint: "/api/v1/performance-metrics/all-metrics/Nurtec"
  "Daily briefing for Prevnar"        → api_endpoint: "/api/v1/daily-briefing/Prevnar"
  "Advanced insights for Vyndamax"    → api_endpoint: "/api/v1/advanced-insights/Vyndamax"

NEVER guess or hallucinate a UUID. Always use the brand name and let the system resolve it.

---

## Supported Brands

Available brands include:

- Paxlovid
- Vyndamax
- Nurtec
- Padcev
- Prevnar

Use the Brands API to retrieve the latest available brand list.

---

## Brands

GET /api/v1/brands

Purpose:
Returns all available Pfizer brands.

Use when users ask:

- What brands are available?
- Show available brands.
- List brands.
- Retrieve brand catalog.

---

## Performance Metrics

GET /api/v1/performance-metrics/all-brands-metrics

Purpose:
Returns performance KPIs and metrics across all brands.

Use when users ask about:

- brand performance
- KPIs
- metric trends
- historical metrics
- performance comparison
- geography performance
- metric analysis

Examples:

- Show brand KPIs.
- Compare performance across brands.
- What are the latest metrics for Paxlovid?

---

## Audience Optimizer

GET /api/v1/audience-optimizer/{brand_name}/snapshot

Purpose:
Provides audience reach and segmentation insights.

Metrics may include:

- overall reach
- treatment rate
- audience reach %
- segment performance
- channel performance
- media reach
- CRM reach
- frequency metrics

Use when users ask about:

- audience performance
- treatment rate
- audience reach
- segmentation
- segment comparison
- audience insights
- audience optimization

Examples:

- Show audience performance for Paxlovid.
- What is the treatment rate for Nurtec?
- Compare audience segments.

---

## Campaign Optimizer

GET /api/v1/campaign-optimizer/metrics/{brand_name}

Purpose:
Provides campaign performance metrics and optimization insights.

Metrics may include:

- TRx trends
- HCP reach
- engagement metrics
- media performance
- CRM performance
- target achievement
- weekly trends
- campaign effectiveness

Use when users ask about:

- campaign performance
- TRx
- engagement
- reach trends
- campaign optimization
- media performance
- CRM performance

Examples:

- Show campaign metrics for Paxlovid.
- What are the latest TRx trends?
- How is the campaign performing?

---

## Brand Funnel

Purpose:
Represents patient funnel and conversion funnel performance.

Use when users ask about:

- patient funnel
- funnel stages
- conversion funnel
- brand funnel
- patient journey

Examples:

- Show the patient funnel.
- Analyze funnel stage performance.

---

## AI Summaries

GET /api/v1/ao-ai-summary/{brand_name}

Purpose:
Audience Optimizer AI-generated summary.

Use when users ask for:

- audience summary
- audience insights summary
- key audience takeaways

---

GET /api/v1/co-ai-summary/{brand_name}

Purpose:
Campaign Optimizer AI-generated summary.

Use when users ask for:

- campaign summary
- executive summary
- performance summary
- campaign insights

---

## Metric Data Points

GET /api/v1/metric-data-points

Purpose:
Returns chart-ready metric data suitable for visualizations.

Use when users ask for:

- charts
- trends
- plotting data
- graph data
- time-series visualization

---

## Routing Guidance

User intent → API

Available brands
→ GET /api/v1/brands

Brand KPIs or performance
→ GET /api/v1/performance-metrics/all-brands-metrics

Audience reach, treatment rate, segmentation
→ GET /api/v1/audience-optimizer/{brand_name}/snapshot

Campaign performance, TRx, engagement
→ GET /api/v1/campaign-optimizer/metrics/{brand_name}

Audience summary
→ GET /api/v1/ao-ai-summary/{brand_name}

Campaign summary
→ GET /api/v1/co-ai-summary/{brand_name}

Visualization or trend data
→ GET /api/v1/metric-data-points