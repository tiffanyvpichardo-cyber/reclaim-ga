# Reclaim GA — Georgia Surplus Funds Recovery (dashboard)

Sibling to Reclaim CA, built on the same tokenized architecture with a deep-green
accent. Phase 3 — production-ready dashboard; automation (JotForm/DocuSign) is
intentionally NOT wired yet and will be added in a later session before the
September launch.

## Run / deploy
```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # -> dist/ (deploy to Netlify: build "npm run build", publish "dist")
```

## What's in it
- Dashboard: pipeline overage, potential/collected fees, claims filed, and a
  deadline watch (Georgia holds excess funds 5 years from the sale date).
- Leads: claimant, county, overage, 10% fee, assigned attorney, stage, deadline.
- Pipeline: Lead → Contacted → Agreement Signed → Attorney Assigned → Claim Filed
  → In Review / Interpleader → Funds Disbursed → Fee Collected → Closed Lost.
- Attorneys: roster (name, firm, GA bar #, counties, contact, fee split), with
  per-attorney caseload + capacity. Every lead is assigned to an attorney, who
  files the claim (Georgia counties only accept claims from the claimant or a
  licensed GA attorney).
- Revenue: gross fees, attorney splits, net to Reclaim GA.
- 10% fee cap on the overage — hard-locked, no override.
- Import JSON: load leads shaped to the lead schema (e.g. a county list export).

## Storage (unchanged from the original)
- `sr_leads_v4` — leads
- `sr_atty_v1`  — attorney roster
Data is per-browser localStorage.

## Note on fees / compliance
The 10% cap reflects Georgia's money-finder limit on tax-sale overages, and the
app assumes claims are filed through a licensed Georgia attorney. Have counsel
confirm your agreement language and process before live use.

## Brand tokens
All colors live in one `:root` block at the top of `reclaim_ga_app.jsx`. GA =
cream + navy + deep green; CA = cream + navy + gold. Copy that block to spin up
another state DBA.
