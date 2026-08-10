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
campaign optimization metrics, funnel analytics, strategic reporting,
and AI-generated summaries for Pfizer brands.

Authentication:

All API requests require a Bearer JWT token in the Authorization header.

---

## Data Availability

### Brand-ID Endpoints

The following endpoints support all brands:

- brand-funnel
- performance-metrics/all-metrics
- advanced-insights
- daily-briefing

Supported brands:

- Paxlovid
- Vyndamax
- Nurtec
- Padcev
- Prevnar

The extension automatically resolves brand names to UUIDs.

### Brand-Name Endpoints

The following endpoints currently contain data only for Paxlovid:

- ao-ai-summary
- co-ai-summary
- campaign-optimizer/metrics
- audience-optimizer

Other brands may return 404.

Always attempt the API call first.
Do not pre-emptively assume data is unavailable.

---

## Planner Rule: Entity Resolution

Never invent UUIDs.

When calling brand-ID endpoints, always use the brand name.

Examples:

"Show brand funnel for Paxlovid"
→ /api/v1/brand-funnel/Paxlovid/summary

"All metrics for Nurtec"
→ /api/v1/performance-metrics/all-metrics/Nurtec

"Daily briefing for Prevnar"
→ /api/v1/daily-briefing/Prevnar

"Advanced insights for Vyndamax"
→ /api/v1/advanced-insights/Vyndamax

Always allow the extension to perform UUID resolution.

---

## Disabled Endpoints

The following endpoint is disabled and must not be used by the planner:

GET /api/v1/performance-metrics/all-brands-metrics

When users ask:

- Compare brands
- Show KPIs across brands
- Which brand performs best?

The planner should:

1. Retrieve brands using:

GET /api/v1/brands

2. Retrieve metrics individually:

GET /api/v1/performance-metrics/all-metrics/{brand_name}

3. Aggregate and compare results locally.

---

## Planner Rule – Analytics Requests

The following are **business analytics requests** that require multi-step processing:

- Gross Sales vs Forecast
- Marketing investment analysis
- Week-over-week KPI analysis
- Weekly insights report
- Strategic planning report
- Executive reporting
- Brand KPI comparison
- Pull [metric A], [metric B], and [metric C]

**These must never be satisfied with a single API call and a chart alone.**

Required workflow:

```
Planner
→ Set api_endpoints (all required sources)
→ Multi-source API Fetch (parallel)
→ Data Aggregation (merged dataset)
→ Business Analysis (identify trends, deltas, anomalies)
→ Narrative Generation (written summary in final_answer)
→ Visualization (chart when data supports it)
```

Rules:
- Always set `api_endpoints` with every endpoint required by the query.
- Always generate a written business narrative in `final_answer` for analytics requests.
- Charts supplement the narrative — they do not replace it.
- Identify key trends, week-over-week changes, and notable anomalies in the narrative.
- Do NOT output only a chart with no written analysis.

---

## Planner Rule – Filter and Drilldown Requests

When the user asks to:

- "See the data underneath"
- "Look at different filters"
- "Show this week over week"
- "Analyze by channel / region / segment"
- "Break it down differently"
- "Show what's behind this metric"

This is an **API request**, NOT a web navigation task.

**NEVER open a browser tab. NEVER route to CoCo Chat. Always use the API.**

For **week-over-week** requests, use `metric-data-points` with required query params:

```
web_task: false
needs_api_data: true
api_endpoint: "/api/v1/metric-data-points"
api_query_params: {
  brand_name: "Paxlovid",       ← use the brand from context (default: Paxlovid)
  metric_name: "Gross Sales",   ← use the metric from context
  geography_type: "National"    ← default to National unless user specifies a state
}
visualization_type: "line"
```

If the user asks for multiple metrics week-over-week, use `api_endpoints` array:
```
api_endpoints: ["/api/v1/metric-data-points", "/api/v1/metric-data-points"]
api_query_params: { brand_name: "Paxlovid", metric_name: "Gross Sales", geography_type: "National" }
```
Note: for multiple different metric_names, make sequential follow-up calls.

For **filter/dimension exploration**, use:
```
api_endpoints: [
  "/api/v1/performance-metrics/dimensions/Paxlovid",
  "/api/v1/performance-metrics/all-metrics/Paxlovid"
]
```

Do **NOT**:
- Open a browser tab
- Navigate to CoCo Chat or any website
- Set `web_task: true`

The answer comes from the API — not from the browser.

---

# Brands

## GET /api/v1/brands

Purpose:

Returns all available Pfizer brands.

Use when users ask:

- list brands
- available brands
- supported brands
- show brands

Examples:

- Show all available brands.
- What brands are available?
- List supported brands.

---

# Performance Metrics

## GET /api/v1/performance-metrics/all-metrics/{brand_name}

Purpose:

Provides complete KPI and performance metric reporting for a specific brand.

Metrics may include:

- gross sales
- forecast sales
- HCP reach
- engagement metrics
- brand performance KPIs
- funnel metrics

Use when users ask about:

- all metrics
- KPI reporting
- executive reporting
- strategic reporting
- KPI comparisons
- performance dashboards

Examples:

- Show all metrics for Paxlovid.
- Compare gross sales vs forecast.
- Create a KPI report.

---

# Performance Metric Detail

## GET /api/v1/performance-metrics/metric/{metric_id}

Purpose:

Returns detailed time-series KPI data.

Use for:

- weekly trends
- month-over-month trends
- KPI drilldowns
- historical performance
- chart generation

Examples:

- Show weekly sales trends.
- Compare HCP reach month over month.

---

# Metric Dimensions

## GET /api/v1/performance-metrics/dimensions/{brand_name}

Purpose:

Returns available KPI dimensions and filters.

Examples:

- geography
- audience
- channel
- segment
- period

Use when users ask:

- show filters
- available dimensions
- analyze by channel
- analyze by region

Examples:

- What filters are available?
- Show week-over-week performance.
- Break down performance by channel.

---

# Metric Data Points

## GET /api/v1/metric-data-points

Purpose:

Returns chart-ready week-over-week or time-series metric data for a specific brand and metric.

**Required query parameters:**

| Parameter | Required | Values |
|---|---|---|
| `brand_name` | ✅ required | e.g., `Paxlovid`, `Nurtec` |
| `metric_name` | ✅ required | e.g., `Gross Sales`, `CDT patients`, `HCP Reach` |
| `geography_type` | ✅ required | `National` or `State` |
| `geography_name` | only when `geography_type` is `State` | e.g., `NY`, `CA` |

Use when users ask for:

- week over week trends
- charts
- visualizations
- graph data
- trend analysis
- KPI visualization
- historical performance

Examples:

- Show Gross Sales week over week for Paxlovid.
- Create a trend chart for HCP reach.
- Visualize CDT patients over time.

**Always set `api_query_params`** when calling this endpoint:
```
api_endpoint: "/api/v1/metric-data-points"
api_query_params: { brand_name: "Paxlovid", metric_name: "Gross Sales", geography_type: "National" }
visualization_type: "line"
```

---

# Audience Optimizer

## GET /api/v1/audience-optimizer/{brand_name}/snapshot

Purpose:

Provides audience reach and segmentation insights.

Metrics may include:

- total reach
- treatment rate
- segment performance
- media reach
- CRM reach
- audience engagement

Examples:

- Show audience insights.
- What is the treatment rate?
- Compare audience segments.

---

# Campaign Optimizer

## GET /api/v1/campaign-optimizer/metrics/{brand_name}

Purpose:

Provides campaign performance metrics and trends.

Metrics may include:

- TRx trends
- HCP reach
- campaign effectiveness
- engagement metrics
- target achievement

Examples:

- Show campaign performance.
- What are the TRx trends?
- Analyze campaign reach.

---

# Campaign Optimizer Details

## GET /api/v1/campaign-optimizer/details

Purpose:

Provides detailed campaign spend, marketing investment,
channel performance, and allocation metrics.

Use when users ask about:

- marketing spend
- campaign investment
- channel allocation
- media spend
- CRM investment
- spend breakdown

Examples:

- How is marketing investment distributed?
- Show campaign spend details.
- Compare investment vs sales.

---

# Brand Funnel

## GET /api/v1/brand-funnel/{brand_name}/summary

Purpose:

Provides funnel and patient journey analytics.

Use when users ask:

- funnel performance
- funnel stages
- patient journey
- conversion funnel

Examples:

- Show funnel performance.
- Analyze patient funnel.

---

# Advanced Insights

## GET /api/v1/advanced-insights/{brand_name}

Purpose:

Provides strategic insights, recommendations, opportunities,
and AI-driven analytics.

Use when users ask:

- strategic insights
- recommendations
- opportunities
- executive insights

Examples:

- Show advanced insights.
- What opportunities exist?
- Summarize strategic recommendations.

---

# Daily Briefing

## GET /api/v1/daily-briefing/{brand_name}

Purpose:

Provides daily business updates and performance summaries.

Examples:

- Show today's briefing.
- What happened today?
- Give the latest update.

---

# Weekly Competitive Briefing

## GET /api/v1/competitive-insights/weekly-briefing

Purpose:

Provides weekly market and competitive insights.

Use when users ask for:

- weekly reports
- competitive briefing
- weekly insights
- executive summaries

Examples:

- Create a weekly report.
- Show this week's insights.
- Summarize competitive trends.

---

# AI Summaries

## GET /api/v1/ao-ai-summary/{brand_name}

Purpose:

Audience Optimizer AI-generated summary.

Use when users ask for:

- audience summary
- audience takeaways
- audience insights

---

## GET /api/v1/co-ai-summary/{brand_name}

Purpose:

Campaign Optimizer AI-generated summary.

Use when users ask for:

- campaign summary
- executive summary
- campaign takeaways
- optimization insights

---

# Multi-Source Analytics Requests

Certain business questions require combining data across APIs.

Examples:

- Gross Sales vs Forecast
- Marketing Spend Analysis
- KPI Reports
- Executive Reports
- Weekly Performance Reviews
- Strategic Planning

Required workflow:

Planner
→ Multiple API Calls
→ Data Aggregation
→ KPI Analysis
→ Visualization
→ Narrative Generation

Do not treat these requests as single-endpoint calls.

---

# Strategic Reporting & Executive Planning

When users request:

- executive reports
- strategic planning
- annual planning
- quarterly business reviews
- KPI reviews
- brand strategy reports

Use multiple APIs:

- performance-metrics/all-metrics
- advanced-insights
- daily-briefing
- competitive-insights/weekly-briefing
- co-ai-summary
- ao-ai-summary

Generate:

- KPI summaries
- strategic narratives
- recommendations
- business insights
- opportunity analysis

---

# Visualization Guidance

Use:

GET /api/v1/metric-data-points

for:

- charts
- graphs
- KPI trends
- dashboards
- visual reporting

Supported visualizations:

- bar charts
- line charts
- trend charts
- KPI tables
- executive dashboards

Visualization may combine:

- campaign metrics
- performance metrics
- advanced insights
- briefing data

---

# Persona-Based Reporting

When users ask for reports tailored to:

- Brand Marketing Lead
- General Manager
- Commercial Lead
- Sales Leader
- Executive Leadership

Use:

- performance-metrics/all-metrics
- advanced-insights
- daily-briefing
- competitive-insights/weekly-briefing
- co-ai-summary
- ao-ai-summary

Generate:

- Strategic narratives
- Executive summaries
- KPI reviews
- Opportunity analysis
- Business recommendations

---

# Routing Guidance

Available brands
→ GET /api/v1/brands

Brand KPI analysis
→ GET /api/v1/performance-metrics/all-metrics/{brand_name}

Audience performance
→ GET /api/v1/audience-optimizer/{brand_name}/snapshot

Campaign performance
→ GET /api/v1/campaign-optimizer/metrics/{brand_name}

Marketing spend analysis
→ GET /api/v1/campaign-optimizer/details

Audience summary
→ GET /api/v1/ao-ai-summary/{brand_name}

Campaign summary
→ GET /api/v1/co-ai-summary/{brand_name}

Advanced insights
→ GET /api/v1/advanced-insights/{brand_name}

Daily briefing
→ GET /api/v1/daily-briefing/{brand_name}

Weekly executive report
→ GET /api/v1/competitive-insights/weekly-briefing

Visualization requests
→ GET /api/v1/metric-data-points

Filter and drilldown analysis
→ GET /api/v1/performance-metrics/dimensions/{brand_name}
→ GET /api/v1/performance-metrics/metric/{metric_id}

Gross sales vs forecast
→ GET /api/v1/campaign-optimizer/metrics/{brand_name}
→ GET /api/v1/performance-metrics/all-metrics/{brand_name}

Marketing investment analysis
→ GET /api/v1/campaign-optimizer/details
→ GET /api/v1/campaign-optimizer/metrics/{brand_name}

Weekly KPI reports
→ GET /api/v1/metric-data-points
→ GET /api/v1/performance-metrics/all-metrics/{brand_name}
→ GET /api/v1/advanced-insights/{brand_name}
→ GET /api/v1/daily-briefing/{brand_name}

Strategic planning reports
→ GET /api/v1/performance-metrics/all-metrics/{brand_name}
→ GET /api/v1/advanced-insights/{brand_name}
→ GET /api/v1/co-ai-summary/{brand_name}
→ GET /api/v1/ao-ai-summary/{brand_name}
→ GET /api/v1/competitive-insights/weekly-briefing