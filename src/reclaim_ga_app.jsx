import { useState, useEffect, useRef } from "react";

// ═══════════════════════════════════════════════════════════════════════════
// RECLAIM GA — Georgia surplus (tax-sale excess) funds recovery
// Sibling app to Reclaim CA. Same tokenized architecture; deep-green accent so
// the two read as siblings, not twins. Storage keys unchanged: sr_leads_v4,
// sr_atty_v1. Fee cap: 10% of the overage (Georgia money-finder rule).
//
// Georgia counties will only accept an excess-funds claim from the claimant or
// a licensed Georgia attorney — so every lead is assigned to an attorney from
// the roster, who files the actual claim.
// ═══════════════════════════════════════════════════════════════════════════

const LEADS_KEY = "sr_leads_v4";
const ATTY_KEY  = "sr_atty_v1";

// Hard fee ceiling — 10% of the recovered overage. Enforced everywhere a fee is
// set; no override in the UI.
const GA_FEE_CAP = 10;
const capFee = (p) => Math.min(Math.max(Number(p) || 0, 0), GA_FEE_CAP);
const feeAmountFor = (overage, pct) => Math.round((Number(overage) || 0) * capFee(pct) / 100);

const STAGES = [
  { id: "lead",              label: "Lead",                  color: "var(--stage-lead-fg)",      bg: "var(--stage-lead-bg)" },
  { id: "contacted",         label: "Contacted",             color: "var(--stage-contacted-fg)", bg: "var(--stage-contacted-bg)" },
  { id: "agreement_signed",  label: "Agreement Signed",      color: "var(--stage-agree-fg)",     bg: "var(--stage-agree-bg)" },
  { id: "attorney_assigned", label: "Attorney Assigned",     color: "var(--stage-atty-fg)",      bg: "var(--stage-atty-bg)" },
  { id: "claim_filed",       label: "Claim Filed",           color: "var(--stage-filed-fg)",     bg: "var(--stage-filed-bg)" },
  { id: "in_review",         label: "In Review / Interpleader", color: "var(--stage-review-fg)", bg: "var(--stage-review-bg)" },
  { id: "funds_disbursed",   label: "Funds Disbursed",       color: "var(--stage-disb-fg)",      bg: "var(--stage-disb-bg)" },
  { id: "fee_collected",     label: "Fee Collected",         color: "var(--stage-coll-fg)",      bg: "var(--stage-coll-bg)" },
  { id: "closed_lost",       label: "Closed Lost",           color: "var(--stage-lost-fg)",      bg: "var(--stage-lost-bg)" },
];
const OPEN_STAGES = STAGES.filter(s => s.id !== "closed_lost");

const GA_COUNTIES = [
  "Appling","Atkinson","Bacon","Baker","Baldwin","Banks","Barrow","Bartow","Ben Hill","Berrien",
  "Bibb","Bleckley","Brantley","Brooks","Bryan","Bulloch","Burke","Butts","Calhoun","Camden",
  "Candler","Carroll","Catoosa","Charlton","Chatham","Chattahoochee","Chattooga","Cherokee","Clarke","Clay",
  "Clayton","Clinch","Cobb","Coffee","Colquitt","Columbia","Cook","Coweta","Crawford","Crisp",
  "Dade","Dawson","Decatur","DeKalb","Dodge","Dooly","Dougherty","Douglas","Early","Echols",
  "Effingham","Elbert","Emanuel","Evans","Fannin","Fayette","Floyd","Forsyth","Franklin","Fulton",
  "Gilmer","Glascock","Glynn","Gordon","Grady","Greene","Gwinnett","Habersham","Hall","Hancock",
  "Haralson","Harris","Hart","Heard","Henry","Houston","Irwin","Jackson","Jasper","Jeff Davis",
  "Jefferson","Jenkins","Johnson","Jones","Lamar","Lanier","Laurens","Lee","Liberty","Lincoln",
  "Long","Lowndes","Lumpkin","Macon","Madison","Marion","McDuffie","McIntosh","Meriwether","Miller",
  "Mitchell","Monroe","Montgomery","Morgan","Murray","Muscogee","Newton","Oconee","Oglethorpe","Paulding",
  "Peach","Pickens","Pierce","Pike","Polk","Pulaski","Putnam","Quitman","Rabun","Randolph",
  "Richmond","Rockdale","Schley","Screven","Seminole","Spalding","Stephens","Stewart","Sumter","Talbot",
  "Taliaferro","Tattnall","Taylor","Telfair","Terrell","Thomas","Tift","Toombs","Towns","Treutlen",
  "Troup","Turner","Twiggs","Union","Upson","Walker","Walton","Ware","Warren","Washington",
  "Wayne","Webster","Wheeler","White","Whitfield","Wilcox","Wilkes","Wilkinson","Worth",
];

// ── Helpers ──────────────────────────────────────────────────────────────────
const fmt = (n) => "$" + Number(n || 0).toLocaleString();
const stageOf = (id) => STAGES.find(s => s.id === id) || STAGES[0];
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2);
const today = () => new Date().toISOString().slice(0, 10);
const addYears = (dateStr, yrs) => {
  if (!dateStr) return "";
  const d = new Date(dateStr); d.setFullYear(d.getFullYear() + yrs);
  return d.toISOString().slice(0, 10);
};
// Georgia holds excess funds 5 years from the sale date before remitting to the
// state DOR. Deadline = saleDate + 5 years.
const claimDeadline = (saleDate) => addYears(saleDate, 5);
const daysUntil = (dateStr) => dateStr ? Math.round((new Date(dateStr) - new Date()) / 86400000) : null;
const attyName = (attorneys, id) => (attorneys.find(a => a.id === id) || {}).name || "";

// ── Sample data ──────────────────────────────────────────────────────────────
const SAMPLE_ATTYS = [
  { id: "a1", name: "Danielle Roberts", firm: "Roberts & Cole LLC", barNumber: "441209",
    email: "droberts@robertscole.com", phone: "404-555-0142",
    counties: ["Fulton", "DeKalb", "Gwinnett", "Cobb"], feeSplit: 30, active: true,
    notes: "Primary metro-Atlanta filer. Fast turnaround." },
  { id: "a2", name: "Marcus Bell", firm: "Bell Law Group", barNumber: "778310",
    email: "mbell@belllawga.com", phone: "912-555-0188",
    counties: ["Chatham", "Bryan", "Effingham", "Glynn"], feeSplit: 35, active: true,
    notes: "Coastal counties. Handles interpleader disputes." },
];

const SAMPLE_LEADS = [
  {
    id: "1", firstName: "Gloria", lastName: "Hampton", phone: "404-555-0110", email: "ghampton@email.com",
    mailingAddress: "512 Ashwood Dr, Atlanta, GA 30318",
    propertyAddress: "1290 Vine St, Atlanta, GA 30314", county: "Fulton",
    saleDate: "2023-05-02", salePrice: 118000, taxesOwed: 21400, overage: 96600,
    attorneyId: "a1", stage: "attorney_assigned", feePercent: 10,
    source: "Fulton County Excess Funds List", leadDate: "2026-06-05",
    outreachLog: [
      { date: "2026-06-08", method: "Letter", notes: "Initial outreach letter" },
      { date: "2026-06-15", method: "Phone", notes: "Confirmed identity, signed agreement" },
    ],
    docs: { agreementSigned: true, idVerified: true, proofOfOwnership: true, attorneyEngaged: true, claimFiled: false, fundsReceived: false },
    notes: "Former owner. Has deed + ID. Assigned to Danielle for filing.",
    activity: [
      { date: "2026-06-05", action: "Lead created" },
      { date: "2026-06-15", action: "Stage → Agreement Signed" },
      { date: "2026-06-18", action: "Stage → Attorney Assigned" },
    ],
    paidDate: null, aiNotes: "",
  },
  {
    id: "2", firstName: "Reggie", lastName: "Alvarado", phone: "912-555-0164", email: "ralvarado@email.com",
    mailingAddress: "88 Palm Ct, Savannah, GA 31404",
    propertyAddress: "204 Waverly Ln, Savannah, GA 31401", county: "Chatham",
    saleDate: "2022-11-01", salePrice: 240000, taxesOwed: 38900, overage: 201100,
    attorneyId: "a2", stage: "claim_filed", feePercent: 10,
    source: "Chatham County Excess Funds List", leadDate: "2026-05-12",
    outreachLog: [
      { date: "2026-05-14", method: "Letter", notes: "Initial letter" },
      { date: "2026-05-22", method: "Phone", notes: "Heir claim — mother's property" },
    ],
    docs: { agreementSigned: true, idVerified: true, proofOfOwnership: true, attorneyEngaged: true, claimFiled: true, fundsReceived: false },
    notes: "Heir claim; probate order on file. Marcus filed 6/20.",
    activity: [
      { date: "2026-05-12", action: "Lead created" },
      { date: "2026-05-22", action: "Stage → Agreement Signed" },
      { date: "2026-05-28", action: "Stage → Attorney Assigned" },
      { date: "2026-06-20", action: "Stage → Claim Filed" },
    ],
    paidDate: null, aiNotes: "",
  },
  {
    id: "3", firstName: "Tomas", lastName: "Whitfield", phone: "770-555-0133", email: "twhitfield@email.com",
    mailingAddress: "1471 Cedar Rd, Lawrenceville, GA 30044",
    propertyAddress: "77 Bramble Way, Lawrenceville, GA 30046", county: "Gwinnett",
    saleDate: "2024-02-06", salePrice: 82000, taxesOwed: 15600, overage: 66400,
    attorneyId: "a1", stage: "fee_collected", feePercent: 10,
    source: "Gwinnett County Excess Funds List", leadDate: "2026-03-01",
    outreachLog: [{ date: "2026-03-04", method: "Letter", notes: "Initial letter" }],
    docs: { agreementSigned: true, idVerified: true, proofOfOwnership: true, attorneyEngaged: true, claimFiled: true, fundsReceived: true },
    notes: "Closed successfully. Disbursed 6/10, fee collected 6/12.",
    activity: [
      { date: "2026-03-01", action: "Lead created" },
      { date: "2026-05-01", action: "Stage → Funds Disbursed" },
      { date: "2026-06-12", action: "Stage → Fee Collected — $6,640" },
    ],
    paidDate: "2026-06-12", aiNotes: "",
  },
  {
    id: "4", firstName: "Priya", lastName: "Nair", phone: "678-555-0199", email: "pnair@email.com",
    mailingAddress: "329 Lark St, Marietta, GA 30060",
    propertyAddress: "329 Lark St, Marietta, GA 30060", county: "Cobb",
    saleDate: "2024-08-06", salePrice: 156000, taxesOwed: 29800, overage: 126200,
    attorneyId: "", stage: "lead", feePercent: 10,
    source: "Cobb County Excess Funds List", leadDate: "2026-06-25",
    outreachLog: [],
    docs: { agreementSigned: false, idVerified: false, proofOfOwnership: false, attorneyEngaged: false, claimFiled: false, fundsReceived: false },
    notes: "New lead, not yet contacted. High overage.",
    activity: [{ date: "2026-06-25", action: "Lead created" }],
    paidDate: null, aiNotes: "",
  },
];

// ── Small shared UI ──────────────────────────────────────────────────────────
function StageBadge({ stage }) {
  const s = stageOf(stage);
  return (
    <span style={{ display: "inline-block", padding: "3px 10px", borderRadius: 20, fontSize: 11.5,
      fontWeight: 700, color: s.color, background: s.bg, whiteSpace: "nowrap" }}>{s.label}</span>
  );
}

function DeadlineTag({ saleDate }) {
  const dl = claimDeadline(saleDate);
  const days = daysUntil(dl);
  if (days == null) return <span style={{ color: "var(--slate)" }}>—</span>;
  const risk = days < 0 ? "past" : days < 180 ? "soon" : "ok";
  const map = {
    past: { c: "var(--danger)", b: "var(--danger-bg)", t: "Past deadline" },
    soon: { c: "var(--warn)", b: "var(--warn-bg)", t: `${days}d left` },
    ok:   { c: "var(--slate)", b: "transparent", t: dl },
  }[risk];
  return <span style={{ padding: risk === "ok" ? 0 : "2px 8px", borderRadius: 20, fontSize: 11.5,
    fontWeight: risk === "ok" ? 400 : 700, color: map.c, background: map.b }}>{map.t}</span>;
}

function Avatar({ first, last }) {
  return (
    <div style={{ width: 34, height: 34, borderRadius: "50%", background: "var(--accent-soft)",
      color: "var(--green)", display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: 13, fontWeight: 700, flexShrink: 0 }}>
      {(first || "?")[0]}{(last || "")[0]}
    </div>
  );
}

// ── Dashboard ────────────────────────────────────────────────────────────────
function Dashboard({ leads, attorneys, onSelect }) {
  const open = leads.filter(l => !["fee_collected", "closed_lost"].includes(l.stage));
  const pipelineOverage = open.reduce((s, l) => s + (Number(l.overage) || 0), 0);
  const filed = leads.filter(l => ["claim_filed", "in_review", "funds_disbursed"].includes(l.stage)).length;
  const collected = leads.filter(l => l.stage === "fee_collected");
  const feesCollected = collected.reduce((s, l) => s + feeAmountFor(l.overage, l.feePercent), 0);
  const potentialFees = open.reduce((s, l) => s + feeAmountFor(l.overage, l.feePercent), 0);

  const atRisk = leads
    .filter(l => !["fee_collected", "closed_lost"].includes(l.stage))
    .map(l => ({ l, days: daysUntil(claimDeadline(l.saleDate)) }))
    .filter(x => x.days != null && x.days < 365)
    .sort((a, b) => a.days - b.days);

  const byStage = OPEN_STAGES.map(s => ({ s, n: leads.filter(l => l.stage === s.id).length }));
  const maxN = Math.max(1, ...byStage.map(x => x.n));

  const kpis = [
    { label: "Pipeline Overage", value: fmt(pipelineOverage), sub: `${open.length} open leads` },
    { label: "Potential Fees (10%)", value: fmt(potentialFees), sub: "if all open leads close" },
    { label: "Claims Filed", value: filed, sub: "filed / in review / disbursed" },
    { label: "Fees Collected", value: fmt(feesCollected), sub: `${collected.length} closed won` },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14 }}>
        {kpis.map((k, i) => (
          <div key={i} style={{ background: i === 3 ? "var(--navy-deep)" : "var(--surface)",
            color: i === 3 ? "var(--surface)" : "var(--ink)", border: "1px solid var(--border)",
            borderRadius: 12, padding: "18px 18px" }}>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".05em",
              color: i === 3 ? "var(--surface)" : "var(--slate)", opacity: i === 3 ? .7 : 1, marginBottom: 8 }}>{k.label}</div>
            <div style={{ fontFamily: "'DM Serif Display',serif", fontSize: 30, lineHeight: 1 }}>{k.value}</div>
            <div style={{ fontSize: 12, color: i === 3 ? "var(--surface)" : "var(--slate)", opacity: i === 3 ? .6 : 1, marginTop: 6 }}>{k.sub}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 16 }}>
        <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, padding: 20 }}>
          <div style={{ fontFamily: "'DM Serif Display',serif", fontSize: 16, marginBottom: 14 }}>Pipeline by stage</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            {byStage.map(({ s, n }) => (
              <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div style={{ width: 130, fontSize: 12, color: "var(--slate)", flexShrink: 0 }}>{s.label}</div>
                <div style={{ flex: 1, height: 20, background: "var(--panel)", borderRadius: 6, overflow: "hidden" }}>
                  <div style={{ width: `${(n / maxN) * 100}%`, height: "100%", background: s.color, opacity: .85 }} />
                </div>
                <div style={{ width: 22, textAlign: "right", fontSize: 13, fontWeight: 700 }}>{n}</div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, padding: 20 }}>
          <div style={{ fontFamily: "'DM Serif Display',serif", fontSize: 16, marginBottom: 4 }}>Deadline watch</div>
          <div style={{ fontSize: 12, color: "var(--slate)", marginBottom: 12 }}>Open leads within 12 months of the 5-year cutoff</div>
          {atRisk.length === 0 && <div style={{ fontSize: 13, color: "var(--slate)" }}>Nothing urgent. 🎉</div>}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {atRisk.slice(0, 6).map(({ l }) => (
              <div key={l.id} onClick={() => onSelect(l)} style={{ display: "flex", alignItems: "center",
                justifyContent: "space-between", padding: "8px 10px", borderRadius: 8, cursor: "pointer",
                border: "1px solid var(--divider)" }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{l.firstName} {l.lastName}<span style={{ color: "var(--slate)", fontWeight: 400 }}> · {l.county}</span></div>
                <DeadlineTag saleDate={l.saleDate} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Leads Tab ────────────────────────────────────────────────────────────────
function LeadsTab({ leads, attorneys, stageFilter, setStageFilter, onSelect }) {
  const [q, setQ] = useState("");
  const filtered = leads.filter(l => {
    const matchStage = stageFilter === "all" || l.stage === stageFilter;
    const hay = `${l.firstName} ${l.lastName} ${l.county} ${l.propertyAddress}`.toLowerCase();
    return matchStage && hay.includes(q.toLowerCase());
  });
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search name, county, address…"
          style={{ flex: 1, minWidth: 220, padding: "9px 12px", border: "1px solid var(--border)", borderRadius: 8, fontSize: 13, outline: "none" }} />
        <select value={stageFilter} onChange={e => setStageFilter(e.target.value)}
          style={{ padding: "9px 12px", border: "1px solid var(--border)", borderRadius: 8, fontSize: 13, outline: "none", background: "var(--surface)" }}>
          <option value="all">All stages</option>
          {STAGES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </div>
      <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 640 }}>
          <thead>
            <tr style={{ background: "var(--panel)", textAlign: "left" }}>
              {["Claimant", "County", "Overage", "Fee (10%)", "Attorney", "Stage", "Deadline"].map(h => (
                <th key={h} style={{ padding: "10px 14px", fontSize: 11, textTransform: "uppercase", letterSpacing: ".04em", color: "var(--slate)", fontWeight: 700 }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map(l => (
              <tr key={l.id} onClick={() => onSelect(l)} style={{ cursor: "pointer", borderTop: "1px solid var(--divider)" }}
                onMouseEnter={e => e.currentTarget.style.background = "var(--cream)"}
                onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                <td style={{ padding: "10px 14px", fontWeight: 600 }}>{l.firstName} {l.lastName}</td>
                <td style={{ padding: "10px 14px", color: "var(--slate)" }}>{l.county}</td>
                <td style={{ padding: "10px 14px", fontWeight: 600 }}>{fmt(l.overage)}</td>
                <td style={{ padding: "10px 14px", color: "var(--green)", fontWeight: 700 }}>{fmt(feeAmountFor(l.overage, l.feePercent))}</td>
                <td style={{ padding: "10px 14px", color: l.attorneyId ? "var(--ink)" : "var(--slate)" }}>{attyName(attorneys, l.attorneyId) || "Unassigned"}</td>
                <td style={{ padding: "10px 14px" }}><StageBadge stage={l.stage} /></td>
                <td style={{ padding: "10px 14px" }}><DeadlineTag saleDate={l.saleDate} /></td>
              </tr>
            ))}
            {filtered.length === 0 && (
              <tr><td colSpan={7} style={{ padding: 24, textAlign: "center", color: "var(--slate)" }}>No leads match.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Pipeline Tab ─────────────────────────────────────────────────────────────
function PipelineTab({ leads, attorneys, onSelect, onMove }) {
  return (
    <div style={{ display: "flex", gap: 12, overflowX: "auto", paddingBottom: 8 }}>
      {OPEN_STAGES.map(s => {
        const col = leads.filter(l => l.stage === s.id);
        const total = col.reduce((sum, l) => sum + (Number(l.overage) || 0), 0);
        return (
          <div key={s.id} style={{ minWidth: 230, width: 230, flexShrink: 0, background: "var(--panel-2)", borderRadius: 10, padding: 10 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10,
              borderBottom: `2px solid ${s.color}`, paddingBottom: 6 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: s.color }}>{s.label}</span>
              <span style={{ fontSize: 11, color: "var(--slate)" }}>{col.length}</span>
            </div>
            <div style={{ fontSize: 11, color: "var(--slate)", marginBottom: 8 }}>{fmt(total)} overage</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {col.map(l => (
                <div key={l.id} onClick={() => onSelect(l)} style={{ background: "var(--surface)", border: "1px solid var(--border)",
                  borderRadius: 8, padding: 10, cursor: "pointer" }}>
                  <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 3 }}>{l.firstName} {l.lastName}</div>
                  <div style={{ fontSize: 11.5, color: "var(--slate)", marginBottom: 6 }}>{l.county} · {fmt(l.overage)}</div>
                  <div style={{ fontSize: 11, color: l.attorneyId ? "var(--green)" : "var(--slate)" }}>
                    {l.attorneyId ? "⚖ " + attyName(attorneys, l.attorneyId) : "Unassigned"}
                  </div>
                </div>
              ))}
              {col.length === 0 && <div style={{ fontSize: 11.5, color: "var(--slate)", textAlign: "center", padding: "10px 0" }}>—</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Attorneys Tab (roster + per-attorney caseload / capacity) ────────────────
function AttorneysTab({ attorneys, leads, onEdit, onAdd, onSelectLead }) {
  const caseload = (aid) => {
    const mine = leads.filter(l => l.attorneyId === aid);
    const active = mine.filter(l => !["fee_collected", "closed_lost"].includes(l.stage));
    return { mine, active: active.length, total: mine.length };
  };
  const CAP = 8; // active matters flagged as "at capacity" above this
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ fontSize: 13, color: "var(--slate)" }}>{attorneys.length} attorney{attorneys.length === 1 ? "" : "s"} on the roster · Georgia counties require a licensed attorney to file the claim</div>
        <button className="btn-primary" onClick={onAdd}>+ Add Attorney</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 14 }}>
        {attorneys.map(a => {
          const c = caseload(a.id);
          const atCap = c.active >= CAP;
          return (
            <div key={a.id} style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
                <div>
                  <div style={{ fontFamily: "'DM Serif Display',serif", fontSize: 18 }}>{a.name}</div>
                  <div style={{ fontSize: 12.5, color: "var(--slate)" }}>{a.firm}</div>
                </div>
                <span style={{ fontSize: 10.5, fontWeight: 700, padding: "3px 8px", borderRadius: 20,
                  color: a.active ? "var(--ok)" : "var(--slate)", background: a.active ? "var(--ok-bg)" : "var(--panel)" }}>
                  {a.active ? "Active" : "Inactive"}
                </span>
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {(a.counties || []).map(ct => (
                  <span key={ct} style={{ fontSize: 11, padding: "2px 8px", borderRadius: 6, background: "var(--accent-soft)", color: "var(--green)" }}>{ct}</span>
                ))}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--slate)", display: "flex", flexDirection: "column", gap: 3 }}>
                <div>GA Bar #{a.barNumber || "—"}</div>
                <div>{a.email}{a.phone ? " · " + a.phone : ""}</div>
                <div>Fee split to attorney: <strong style={{ color: "var(--ink)" }}>{a.feeSplit}%</strong></div>
              </div>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: "1px solid var(--divider)", paddingTop: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 9, height: 9, borderRadius: "50%", background: atCap ? "var(--warn)" : "var(--ok)" }} />
                  <span style={{ fontSize: 12.5 }}><strong>{c.active}</strong> active · {c.total} total</span>
                </div>
                <div style={{ fontSize: 11.5, color: atCap ? "var(--warn)" : "var(--slate)", fontWeight: atCap ? 700 : 400 }}>{atCap ? "At capacity" : "Has capacity"}</div>
              </div>
              {c.mine.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {c.mine.slice(0, 4).map(l => (
                    <div key={l.id} onClick={() => onSelectLead(l)} style={{ display: "flex", justifyContent: "space-between",
                      fontSize: 12, padding: "5px 8px", borderRadius: 6, cursor: "pointer", background: "var(--cream)" }}>
                      <span>{l.firstName} {l.lastName}</span>
                      <StageBadge stage={l.stage} />
                    </div>
                  ))}
                </div>
              )}
              <button className="btn-ghost" onClick={() => onEdit(a)} style={{ alignSelf: "flex-start" }}>Edit profile</button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Revenue Tab ──────────────────────────────────────────────────────────────
function RevenueTab({ leads, attorneys }) {
  const won = leads.filter(l => l.stage === "fee_collected");
  const gross = won.reduce((s, l) => s + feeAmountFor(l.overage, l.feePercent), 0);
  const attorneyCut = won.reduce((s, l) => {
    const a = attorneys.find(x => x.id === l.attorneyId);
    return s + Math.round(feeAmountFor(l.overage, l.feePercent) * ((a ? a.feeSplit : 0) / 100));
  }, 0);
  const net = gross - attorneyCut;
  const cards = [
    { label: "Gross Fees Collected", value: fmt(gross) },
    { label: "Attorney Splits", value: fmt(attorneyCut) },
    { label: "Net to Reclaim GA", value: fmt(net), hi: true },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14 }}>
        {cards.map((c, i) => (
          <div key={i} style={{ background: c.hi ? "var(--navy-deep)" : "var(--surface)", color: c.hi ? "var(--surface)" : "var(--ink)",
            border: "1px solid var(--border)", borderRadius: 12, padding: 20 }}>
            <div style={{ fontSize: 11, textTransform: "uppercase", letterSpacing: ".05em", opacity: c.hi ? .7 : 1, color: c.hi ? "var(--surface)" : "var(--slate)", marginBottom: 8 }}>{c.label}</div>
            <div style={{ fontFamily: "'DM Serif Display',serif", fontSize: 30, lineHeight: 1 }}>{c.value}</div>
          </div>
        ))}
      </div>
      <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, minWidth: 640 }}>
          <thead><tr style={{ background: "var(--panel)", textAlign: "left" }}>
            {["Claimant", "County", "Overage", "Fee", "Attorney", "Collected"].map(h => (
              <th key={h} style={{ padding: "10px 14px", fontSize: 11, textTransform: "uppercase", letterSpacing: ".04em", color: "var(--slate)", fontWeight: 700 }}>{h}</th>
            ))}
          </tr></thead>
          <tbody>
            {won.map(l => (
              <tr key={l.id} style={{ borderTop: "1px solid var(--divider)" }}>
                <td style={{ padding: "10px 14px", fontWeight: 600 }}>{l.firstName} {l.lastName}</td>
                <td style={{ padding: "10px 14px", color: "var(--slate)" }}>{l.county}</td>
                <td style={{ padding: "10px 14px" }}>{fmt(l.overage)}</td>
                <td style={{ padding: "10px 14px", color: "var(--green)", fontWeight: 700 }}>{fmt(feeAmountFor(l.overage, l.feePercent))}</td>
                <td style={{ padding: "10px 14px", color: "var(--slate)" }}>{attyName(attorneys, l.attorneyId) || "—"}</td>
                <td style={{ padding: "10px 14px", color: "var(--slate)" }}>{l.paidDate || "—"}</td>
              </tr>
            ))}
            {won.length === 0 && <tr><td colSpan={6} style={{ padding: 24, textAlign: "center", color: "var(--slate)" }}>No fees collected yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ── Lead Drawer ──────────────────────────────────────────────────────────────
function LeadDrawer({ lead, attorneys, drawerTab, setDrawerTab, onClose, onSave, onMove }) {
  const [form, setForm] = useState(lead);
  useEffect(() => { setForm(lead); }, [lead]);
  const patch = (obj) => setForm(f => {
    const n = { ...f, ...obj };
    if (obj.salePrice !== undefined || obj.taxesOwed !== undefined) {
      n.overage = Math.max(0, (Number(n.salePrice) || 0) - (Number(n.taxesOwed) || 0));
    }
    if (obj.overage !== undefined) n.overage = Number(obj.overage) || 0;
    return n;
  });
  const saveAndLog = () => onSave(form);
  const assignedAtty = attorneys.find(a => a.id === form.attorneyId);
  const fee = feeAmountFor(form.overage, GA_FEE_CAP);
  const split = assignedAtty ? Math.round(fee * (assignedAtty.feeSplit / 100)) : 0;
  const tabs = ["details", "outreach", "financials", "documents", "activity"];
  const docKeys = [
    ["agreementSigned", "Agreement signed"], ["idVerified", "ID verified"],
    ["proofOfOwnership", "Proof of ownership (deed/title)"], ["attorneyEngaged", "Attorney engaged"],
    ["claimFiled", "Claim filed with county"], ["fundsReceived", "Funds received"],
  ];
  const field = { padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 7, fontSize: 13, outline: "none", width: "100%", background: "var(--surface)" };
  const lbl = { fontSize: 11, fontWeight: 700, color: "var(--slate)", textTransform: "uppercase", letterSpacing: ".05em", marginBottom: 4, display: "block" };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 150, display: "flex", justifyContent: "flex-end", background: "var(--overlay)" }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{ width: 560, maxWidth: "94vw", height: "100%", background: "var(--cream)", overflowY: "auto", boxShadow: "-8px 0 30px rgba(0,0,0,.2)" }}>
        <div style={{ background: "var(--navy-deep)", color: "var(--surface)", padding: "18px 22px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <Avatar first={form.firstName} last={form.lastName} />
              <div>
                <div style={{ fontFamily: "'DM Serif Display',serif", fontSize: 21, lineHeight: 1.1 }}>{form.firstName} {form.lastName}</div>
                <div style={{ fontSize: 12, opacity: .7 }}>{form.county} County · {fmt(form.overage)} overage</div>
              </div>
            </div>
            <button onClick={onClose} style={{ background: "transparent", border: "none", color: "var(--surface)", fontSize: 22, cursor: "pointer", opacity: .8 }}>×</button>
          </div>
          <div style={{ marginTop: 14 }}>
            <select value={form.stage} onChange={e => { const u = { ...form, stage: e.target.value, activity: [...(form.activity || []), { date: today(), action: "Stage → " + stageOf(e.target.value).label }] }; setForm(u); onMove(u, e.target.value); }}
              style={{ ...field, background: "rgba(255,255,255,.12)", color: "var(--surface)", border: "1px solid rgba(255,255,255,.25)", width: "auto" }}>
              {STAGES.map(s => <option key={s.id} value={s.id} style={{ color: "var(--ink)" }}>{s.label}</option>)}
            </select>
          </div>
        </div>

        <div style={{ display: "flex", gap: 2, padding: "0 22px", background: "var(--surface)", borderBottom: "1px solid var(--border)" }}>
          {tabs.map(t => (
            <button key={t} onClick={() => setDrawerTab(t)} style={{ background: "none", border: "none", padding: "12px 12px",
              borderBottom: `2px solid ${drawerTab === t ? "var(--green)" : "transparent"}`, color: drawerTab === t ? "var(--ink)" : "var(--slate)",
              fontWeight: drawerTab === t ? 700 : 500, fontSize: 12.5, cursor: "pointer", textTransform: "capitalize", fontFamily: "inherit" }}>{t}</button>
          ))}
        </div>

        <div style={{ padding: 22 }}>
          {drawerTab === "details" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ background: "var(--accent-soft)", border: "1px solid var(--green-border)", borderRadius: 10, padding: 14 }}>
                <label style={lbl}>Assigned Attorney</label>
                <select value={form.attorneyId || ""} onChange={e => patch({ attorneyId: e.target.value })} style={field}>
                  <option value="">— Unassigned —</option>
                  {attorneys.filter(a => a.active).map(a => <option key={a.id} value={a.id}>{a.name} · {a.firm}</option>)}
                </select>
                {assignedAtty && <div style={{ fontSize: 12, color: "var(--slate)", marginTop: 8 }}>GA Bar #{assignedAtty.barNumber} · covers {(assignedAtty.counties || []).join(", ") || "—"} · {assignedAtty.feeSplit}% split</div>}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))", gap: 10 }}>
                <div><label style={lbl}>First name</label><input style={field} value={form.firstName || ""} onChange={e => patch({ firstName: e.target.value })} /></div>
                <div><label style={lbl}>Last name</label><input style={field} value={form.lastName || ""} onChange={e => patch({ lastName: e.target.value })} /></div>
                <div><label style={lbl}>Phone</label><input style={field} value={form.phone || ""} onChange={e => patch({ phone: e.target.value })} /></div>
                <div><label style={lbl}>Email</label><input style={field} value={form.email || ""} onChange={e => patch({ email: e.target.value })} /></div>
              </div>
              <div><label style={lbl}>Mailing address</label><input style={field} value={form.mailingAddress || ""} onChange={e => patch({ mailingAddress: e.target.value })} /></div>
              <div><label style={lbl}>Property address (at time of sale)</label><input style={field} value={form.propertyAddress || ""} onChange={e => patch({ propertyAddress: e.target.value })} /></div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))", gap: 10 }}>
                <div><label style={lbl}>County</label>
                  <select style={field} value={form.county || ""} onChange={e => patch({ county: e.target.value })}>
                    <option value="">— Select —</option>
                    {GA_COUNTIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div><label style={lbl}>Tax sale date</label><input type="date" style={field} value={form.saleDate || ""} onChange={e => patch({ saleDate: e.target.value })} /></div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 110px), 1fr))", gap: 10 }}>
                <div><label style={lbl}>Sale price</label><input type="number" style={field} value={form.salePrice || ""} onChange={e => patch({ salePrice: Number(e.target.value) })} /></div>
                <div><label style={lbl}>Taxes owed</label><input type="number" style={field} value={form.taxesOwed || ""} onChange={e => patch({ taxesOwed: Number(e.target.value) })} /></div>
                <div><label style={lbl}>Overage</label><input type="number" style={field} value={form.overage || ""} onChange={e => patch({ overage: Number(e.target.value) })} /></div>
              </div>
              <div style={{ background: "var(--panel)", borderRadius: 8, padding: "10px 12px", fontSize: 12.5, color: "var(--slate)" }}>
                5-year county deadline: <strong style={{ color: "var(--ink)" }}>{claimDeadline(form.saleDate) || "—"}</strong>
                {form.saleDate && <span> · <DeadlineTag saleDate={form.saleDate} /></span>}
              </div>
              <div><label style={lbl}>Notes</label><textarea style={{ ...field, minHeight: 70, resize: "vertical" }} value={form.notes || ""} onChange={e => patch({ notes: e.target.value })} /></div>
              <button className="btn-primary" onClick={saveAndLog} style={{ alignSelf: "flex-start" }}>Save</button>
            </div>
          )}

          {drawerTab === "outreach" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {(form.outreachLog || []).map((o, i) => (
                <div key={i} style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, padding: 12 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                    <strong>{o.method}</strong><span style={{ color: "var(--slate)" }}>{o.date}</span>
                  </div>
                  <div style={{ fontSize: 13, marginTop: 4 }}>{o.notes}</div>
                </div>
              ))}
              {(form.outreachLog || []).length === 0 && <div style={{ fontSize: 13, color: "var(--slate)" }}>No outreach logged yet.</div>}
              <button className="btn-ghost" onClick={() => patch({ outreachLog: [...(form.outreachLog || []), { date: today(), method: "Note", notes: "" }] })}>+ Add entry</button>
              <button className="btn-primary" onClick={saveAndLog} style={{ alignSelf: "flex-start" }}>Save</button>
            </div>
          )}

          {drawerTab === "financials" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ background: "var(--navy-deep)", color: "var(--surface)", borderRadius: 10, padding: 20 }}>
                <div style={{ fontSize: 11, opacity: .7, textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 4 }}>Our Fee</div>
                <div style={{ fontFamily: "'DM Serif Display',serif", fontSize: 38, lineHeight: 1 }}>{fmt(fee)}</div>
                <div style={{ fontSize: 12, opacity: .6, marginTop: 4 }}>{GA_FEE_CAP}% of {fmt(form.overage)} overage</div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))", gap: 12 }}>
                <div>
                  <label style={lbl}>Fee %</label>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 7, fontSize: 13, background: "var(--panel)" }}>
                    <span style={{ fontWeight: 700, color: "var(--green)" }}>{GA_FEE_CAP}%</span>
                    <span style={{ fontSize: 11, color: "var(--slate)" }}>🔒 locked (GA cap)</span>
                  </div>
                </div>
                <div><label style={lbl}>Date fee collected</label><input type="date" style={field} value={form.paidDate || ""} onChange={e => patch({ paidDate: e.target.value })} /></div>
              </div>
              {assignedAtty && (
                <div style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8, padding: 14, fontSize: 13 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}><span style={{ color: "var(--slate)" }}>Total fee (10%)</span><strong>{fmt(fee)}</strong></div>
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "3px 0" }}><span style={{ color: "var(--slate)" }}>Attorney split ({assignedAtty.feeSplit}% → {assignedAtty.name})</span><span>{fmt(split)}</span></div>
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0 0", borderTop: "1px solid var(--divider)", marginTop: 4 }}><span style={{ fontWeight: 700 }}>Net to Reclaim GA</span><strong style={{ color: "var(--green)" }}>{fmt(fee - split)}</strong></div>
                </div>
              )}
              <div style={{ background: "var(--green-tint)", border: "1px solid var(--green-border)", borderRadius: 8, padding: 12, fontSize: 12.5, color: "var(--slate-2)" }}>
                Georgia caps money-finder fees at <strong>{GA_FEE_CAP}%</strong> of the recovered overage. This ceiling is enforced and cannot be raised in the app.
              </div>
              <button className="btn-primary" onClick={saveAndLog} style={{ alignSelf: "flex-start" }}>Save</button>
            </div>
          )}

          {drawerTab === "documents" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {docKeys.map(([k, label]) => {
                const on = form.docs?.[k];
                return (
                  <button key={k} onClick={() => patch({ docs: { ...form.docs, [k]: !on } })}
                    style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 12px", borderRadius: 8, cursor: "pointer",
                      background: on ? "var(--green-tint)" : "var(--surface)", border: `1px solid ${on ? "var(--green-border)" : "var(--doc-idle)"}`, fontSize: 13, textAlign: "left", fontFamily: "inherit" }}>
                    <span style={{ width: 18, height: 18, borderRadius: 5, background: on ? "var(--green)" : "transparent", border: `2px solid ${on ? "var(--green)" : "var(--doc-idle)"}`, color: "var(--surface)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, flexShrink: 0 }}>{on ? "✓" : ""}</span>
                    {label}
                  </button>
                );
              })}
              <button className="btn-primary" onClick={saveAndLog} style={{ alignSelf: "flex-start", marginTop: 6 }}>Save</button>
            </div>
          )}

          {drawerTab === "activity" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
              {(form.activity || []).slice().reverse().map((a, i) => (
                <div key={i} style={{ display: "flex", gap: 12, padding: "10px 0", borderBottom: "1px solid var(--divider)" }}>
                  <div style={{ fontSize: 11.5, color: "var(--slate)", width: 92, flexShrink: 0 }}>{a.date}</div>
                  <div style={{ fontSize: 13 }}>{a.action}</div>
                </div>
              ))}
              {(form.activity || []).length === 0 && <div style={{ fontSize: 13, color: "var(--slate)" }}>No activity yet.</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Attorney Modal (add / edit roster profile) ───────────────────────────────
function AttorneyModal({ attorney, onClose, onSave, onDeactivate }) {
  const blank = { id: newId(), name: "", firm: "", barNumber: "", email: "", phone: "", counties: [], feeSplit: 30, active: true, notes: "" };
  const [form, setForm] = useState(attorney || blank);
  const [countyInput, setCountyInput] = useState("");
  const patch = (o) => setForm(f => ({ ...f, ...o }));
  const field = { padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 7, fontSize: 13, outline: "none", width: "100%", background: "var(--surface)" };
  const lbl = { fontSize: 11, fontWeight: 700, color: "var(--slate)", textTransform: "uppercase", letterSpacing: ".05em", marginBottom: 4, display: "block" };
  const addCounty = (c) => { if (c && !(form.counties || []).includes(c)) patch({ counties: [...(form.counties || []), c] }); setCountyInput(""); };
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--overlay)" }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{ width: 520, maxWidth: "94vw", maxHeight: "90vh", overflowY: "auto", background: "var(--surface)", borderRadius: 14, padding: 24 }}>
        <div style={{ fontFamily: "'DM Serif Display',serif", fontSize: 20, marginBottom: 16 }}>{attorney ? "Edit attorney" : "Add attorney"}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div><label style={lbl}>Full name</label><input style={field} value={form.name} onChange={e => patch({ name: e.target.value })} /></div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))", gap: 10 }}>
            <div><label style={lbl}>Firm</label><input style={field} value={form.firm} onChange={e => patch({ firm: e.target.value })} /></div>
            <div><label style={lbl}>GA Bar #</label><input style={field} value={form.barNumber} onChange={e => patch({ barNumber: e.target.value })} /></div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))", gap: 10 }}>
            <div><label style={lbl}>Email</label><input style={field} value={form.email} onChange={e => patch({ email: e.target.value })} /></div>
            <div><label style={lbl}>Phone</label><input style={field} value={form.phone} onChange={e => patch({ phone: e.target.value })} /></div>
          </div>
          <div>
            <label style={lbl}>Counties covered</label>
            <div style={{ display: "flex", gap: 8 }}>
              <select style={field} value={countyInput} onChange={e => addCounty(e.target.value)}>
                <option value="">+ add county…</option>
                {GA_COUNTIES.filter(c => !(form.counties || []).includes(c)).map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
              {(form.counties || []).map(c => (
                <span key={c} style={{ fontSize: 11.5, padding: "3px 8px", borderRadius: 6, background: "var(--accent-soft)", color: "var(--green)", display: "flex", alignItems: "center", gap: 6 }}>
                  {c}<span onClick={() => patch({ counties: form.counties.filter(x => x !== c) })} style={{ cursor: "pointer", fontWeight: 700 }}>×</span>
                </span>
              ))}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))", gap: 10 }}>
            <div><label style={lbl}>Fee split to attorney (%)</label><input type="number" min="0" max="100" style={field} value={form.feeSplit} onChange={e => patch({ feeSplit: Number(e.target.value) })} /></div>
            <div><label style={lbl}>Status</label>
              <select style={field} value={form.active ? "1" : "0"} onChange={e => patch({ active: e.target.value === "1" })}>
                <option value="1">Active</option><option value="0">Inactive</option>
              </select>
            </div>
          </div>
          <div><label style={lbl}>Notes</label><textarea style={{ ...field, minHeight: 60, resize: "vertical" }} value={form.notes} onChange={e => patch({ notes: e.target.value })} /></div>
          <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
            <button className="btn-primary" onClick={() => onSave(form)}>{attorney ? "Save changes" : "Add attorney"}</button>
            <button className="btn-ghost" onClick={onClose}>Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ── New Lead Modal ───────────────────────────────────────────────────────────
function NewLeadModal({ attorneys, onClose, onSave }) {
  const blank = {
    id: newId(), firstName: "", lastName: "", phone: "", email: "", mailingAddress: "",
    propertyAddress: "", county: "", saleDate: "", salePrice: "", taxesOwed: "", overage: "",
    attorneyId: "", stage: "lead", feePercent: GA_FEE_CAP, source: "County Excess Funds List",
    leadDate: today(), outreachLog: [],
    docs: { agreementSigned: false, idVerified: false, proofOfOwnership: false, attorneyEngaged: false, claimFiled: false, fundsReceived: false },
    notes: "", activity: [{ date: today(), action: "Lead created" }], paidDate: null, aiNotes: "",
  };
  const [form, setForm] = useState(blank);
  const patch = (o) => setForm(f => {
    const n = { ...f, ...o };
    if (o.salePrice !== undefined || o.taxesOwed !== undefined)
      n.overage = Math.max(0, (Number(n.salePrice) || 0) - (Number(n.taxesOwed) || 0));
    if (o.overage !== undefined) n.overage = Number(o.overage) || 0;
    return n;
  });
  const field = { padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 7, fontSize: 13, outline: "none", width: "100%", background: "var(--surface)" };
  const lbl = { fontSize: 11, fontWeight: 700, color: "var(--slate)", textTransform: "uppercase", letterSpacing: ".05em", marginBottom: 4, display: "block" };
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 200, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--overlay)" }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{ width: 540, maxWidth: "94vw", maxHeight: "90vh", overflowY: "auto", background: "var(--surface)", borderRadius: 14, padding: 24 }}>
        <div style={{ fontFamily: "'DM Serif Display',serif", fontSize: 20, marginBottom: 16 }}>New lead</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))", gap: 10 }}>
            <div><label style={lbl}>First name</label><input style={field} value={form.firstName} onChange={e => patch({ firstName: e.target.value })} /></div>
            <div><label style={lbl}>Last name</label><input style={field} value={form.lastName} onChange={e => patch({ lastName: e.target.value })} /></div>
            <div><label style={lbl}>Phone</label><input style={field} value={form.phone} onChange={e => patch({ phone: e.target.value })} /></div>
            <div><label style={lbl}>Email</label><input style={field} value={form.email} onChange={e => patch({ email: e.target.value })} /></div>
          </div>
          <div><label style={lbl}>Property address</label><input style={field} value={form.propertyAddress} onChange={e => patch({ propertyAddress: e.target.value })} /></div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))", gap: 10 }}>
            <div><label style={lbl}>County</label>
              <select style={field} value={form.county} onChange={e => patch({ county: e.target.value })}>
                <option value="">— Select —</option>
                {GA_COUNTIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div><label style={lbl}>Tax sale date</label><input type="date" style={field} value={form.saleDate} onChange={e => patch({ saleDate: e.target.value })} /></div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 110px), 1fr))", gap: 10 }}>
            <div><label style={lbl}>Sale price</label><input type="number" style={field} value={form.salePrice} onChange={e => patch({ salePrice: e.target.value })} /></div>
            <div><label style={lbl}>Taxes owed</label><input type="number" style={field} value={form.taxesOwed} onChange={e => patch({ taxesOwed: e.target.value })} /></div>
            <div><label style={lbl}>Overage</label><input type="number" style={field} value={form.overage} onChange={e => patch({ overage: e.target.value })} /></div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))", gap: 10 }}>
            <div><label style={lbl}>Assign attorney (optional)</label>
              <select style={field} value={form.attorneyId} onChange={e => patch({ attorneyId: e.target.value })}>
                <option value="">— Unassigned —</option>
                {attorneys.filter(a => a.active).map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            </div>
            <div><label style={lbl}>Fee % (GA cap {GA_FEE_CAP})</label>
              <input type="number" min="0" max={GA_FEE_CAP} style={field} value={form.feePercent} onChange={e => patch({ feePercent: capFee(e.target.value) })} />
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 4 }}>
            <button className="btn-primary" onClick={() => onSave({ ...form, feePercent: capFee(form.feePercent) })}>Add lead</button>
            <button className="btn-ghost" onClick={onClose}>Cancel</button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// App Shell
// ═══════════════════════════════════════════════════════════════════════════
const TABS = [
  { id: "dashboard", label: "Dashboard" },
  { id: "leads",     label: "Leads" },
  { id: "pipeline",  label: "Pipeline" },
  { id: "attorneys", label: "Attorneys" },
  { id: "revenue",   label: "Revenue" },
];

const GLOBAL_CSS = `
@import url('https://fonts.googleapis.com/css2?family=DM+Serif+Display&family=DM+Sans:opsz,wght@9..40,400;9..40,500;9..40,700&display=swap');

/* ============================================================================
   RECLAIM GA DESIGN TOKENS — single source of truth. Same cream/navy base as
   Reclaim CA, with a deep-GREEN accent instead of gold, so the two DBAs read
   as siblings. To theme another state arm, copy this block and change the
   BRAND values; stage colors that alias to brand tokens follow automatically.
   ============================================================================ */
:root {
  /* ── Brand / neutrals (shared with the Reclaim family) ── */
  --cream:       #FBF7EF;
  --surface:     #FFFFFF;
  --panel:       #F4ECDB;
  --panel-2:     #F8F1E3;
  --divider:     #EFE7D6;
  --border:      #E7DECB;
  --ink:         #1B2A3A;
  --slate:       #7C8794;
  --slate-2:     #5C6675;
  --navy:        #1E3A5F;
  --navy-deep:   #16304C;

  /* ── GA accent: deep green (this is what distinguishes GA from CA's gold) ── */
  --green:        #2C6E49;
  --green-soft:   #5FA07C;
  --green-tint:   #E7F1EA;
  --green-border: #C6DBCD;
  --accent-soft:  #EAF2EC;

  --disabled: #B9C0C9;
  --doc-idle: #D7CCB6;
  --overlay:  rgba(0,0,0,.5);

  /* ── Status ── */
  --warn: #B87514;  --warn-bg: #F7ECD8;
  --ok:   #16A34A;  --ok-bg:   #F0FDF4;
  --danger: #B0453B; --danger-bg: #F7E9E7;

  /* ── Pipeline stages (aliased to brand tokens where the value matches) ── */
  --stage-lead-fg:      var(--slate);   --stage-lead-bg:      var(--divider);
  --stage-contacted-fg: #2F6DB0;        --stage-contacted-bg: #EAF1F8;
  --stage-agree-fg:     var(--green);   --stage-agree-bg:     var(--green-tint);
  --stage-atty-fg:      #0E7C86;        --stage-atty-bg:      #E0F2F3;
  --stage-filed-fg:     #7A5CB0;        --stage-filed-bg:     #F0EBF8;
  --stage-review-fg:    #B87514;        --stage-review-bg:    #F7ECD8;
  --stage-disb-fg:      #0D8A6A;        --stage-disb-bg:      #E6F5EF;
  --stage-coll-fg:      #15734A;        --stage-coll-bg:      #E6F3EA;
  --stage-lost-fg:      #B0453B;        --stage-lost-bg:      #F7E9E7;
}

* { box-sizing: border-box; }
body { margin:0; background:var(--cream); color:var(--ink); font-family:'DM Sans',system-ui,sans-serif; }
button, input, select, textarea { font-family:inherit; }
.btn-primary { background:var(--green); color:var(--surface); border:none; padding:8px 16px; border-radius:8px; font-size:13px; font-weight:700; cursor:pointer; }
.btn-primary:hover { filter:brightness(0.94); }
.btn-ghost { background:transparent; border:1px solid var(--border); color:var(--ink); padding:8px 16px; border-radius:8px; font-size:13px; font-weight:600; cursor:pointer; }
.btn-ghost:hover { background:var(--panel); }
`;

export default function App() {
  const [leads, setLeads] = useState(() => {
    try { const r = localStorage.getItem(LEADS_KEY); return r ? JSON.parse(r) : SAMPLE_LEADS; } catch (e) { return SAMPLE_LEADS; }
  });
  const [attorneys, setAttorneys] = useState(() => {
    try { const r = localStorage.getItem(ATTY_KEY); return r ? JSON.parse(r) : SAMPLE_ATTYS; } catch (e) { return SAMPLE_ATTYS; }
  });
  useEffect(() => { try { localStorage.setItem(LEADS_KEY, JSON.stringify(leads)); } catch (e) {} }, [leads]);
  useEffect(() => { try { localStorage.setItem(ATTY_KEY, JSON.stringify(attorneys)); } catch (e) {} }, [attorneys]);

  const [tab, setTab] = useState("dashboard");
  const [selected, setSelected] = useState(null);
  const [drawerTab, setDrawerTab] = useState("details");
  const [showNew, setShowNew] = useState(false);
  const [editingAtty, setEditingAtty] = useState(null); // attorney object | "new" | null
  const [stageFilter, setStageFilter] = useState("all");
  const [msg, setMsg] = useState("");
  const fileRef = useRef(null);

  const openLead = (l) => { setSelected(l); setDrawerTab("details"); };
  const saveLead = (u) => {
    const capped = { ...u, feePercent: GA_FEE_CAP, feeAmount: feeAmountFor(u.overage, GA_FEE_CAP) };
    setLeads(ls => ls.map(l => l.id === capped.id ? capped : l));
    setSelected(s => (s && s.id === capped.id ? capped : s));
  };
  const moveLead = (lead, stageId) => {
    const u = lead.stage === stageId ? lead
      : { ...lead, stage: stageId, activity: [...(lead.activity || []), { date: today(), action: "Stage → " + stageOf(stageId).label }] };
    setLeads(ls => ls.map(l => l.id === u.id ? u : l));
    setSelected(s => (s && s.id === u.id ? u : s));
  };
  const addLead = (lead) => {
    setLeads(ls => [{ ...lead, feePercent: GA_FEE_CAP, feeAmount: feeAmountFor(lead.overage, GA_FEE_CAP) }, ...ls]);
    setShowNew(false);
  };
  const saveAttorney = (a) => {
    setAttorneys(list => list.some(x => x.id === a.id) ? list.map(x => x.id === a.id ? a : x) : [...list, a]);
    setEditingAtty(null);
  };

  // Import leads (e.g. a county excess-funds export shaped to the lead schema).
  const importJson = async (file) => {
    if (!file) return; setMsg("");
    try {
      const rows = JSON.parse(await file.text());
      if (!Array.isArray(rows)) throw new Error("expected a JSON array");
      setLeads(ls => {
        const byId = new Map(ls.map(l => [l.id, l]));
        for (const r of rows) {
          if (!r || !r.id) continue;
          byId.set(r.id, {
            outreachLog: [], activity: [], docs: {}, notes: "", paidDate: null, attorneyId: "",
            stage: "lead", ...r,
            feePercent: GA_FEE_CAP, feeAmount: feeAmountFor(r.overage, GA_FEE_CAP),
          });
        }
        return Array.from(byId.values());
      });
      setMsg(`Imported ${rows.length} lead${rows.length === 1 ? "" : "s"}.`);
    } catch (e) { setMsg("Import failed: " + e.message); }
  };

  const renderTab = () => {
    switch (tab) {
      case "leads":     return <LeadsTab leads={leads} attorneys={attorneys} stageFilter={stageFilter} setStageFilter={setStageFilter} onSelect={openLead} />;
      case "pipeline":  return <PipelineTab leads={leads} attorneys={attorneys} onSelect={openLead} onMove={moveLead} />;
      case "attorneys": return <AttorneysTab attorneys={attorneys} leads={leads} onEdit={setEditingAtty} onAdd={() => setEditingAtty("new")} onSelectLead={openLead} />;
      case "revenue":   return <RevenueTab leads={leads} attorneys={attorneys} />;
      default:          return <Dashboard leads={leads} attorneys={attorneys} onSelect={openLead} />;
    }
  };

  return (
    <div style={{ minHeight: "100vh", background: "var(--cream)" }}>
      <style>{GLOBAL_CSS}</style>

      <header style={{ background: "var(--navy-deep)", color: "var(--surface)", padding: "0 28px" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", alignItems: "center", gap: 16, minHeight: 64, flexWrap: "wrap", rowGap: 8, paddingTop: 8, paddingBottom: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ width: 34, height: 34, borderRadius: 9, background: "var(--green)", display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "'DM Serif Display',serif", fontWeight: 700, fontSize: 17, color: "var(--surface)" }}>R</div>
            <div>
              <div style={{ fontFamily: "'DM Serif Display',serif", fontSize: 20, lineHeight: 1.1 }}>Reclaim <span style={{ color: "var(--green-soft)" }}>GA</span></div>
              <div style={{ fontSize: 11, opacity: .6, letterSpacing: ".04em" }}>Georgia Surplus Funds Recovery</div>
            </div>
          </div>
          <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
            {msg && <span style={{ fontSize: 12, opacity: .75 }}>{msg}</span>}
            <input ref={fileRef} type="file" accept="application/json,.json" style={{ display: "none" }}
              onChange={e => { importJson(e.target.files && e.target.files[0]); e.target.value = ""; }} />
            <button className="btn-ghost" onClick={() => fileRef.current && fileRef.current.click()} style={{ borderColor: "rgba(255,255,255,.25)", color: "var(--surface)" }}>Import JSON</button>
            <button className="btn-primary" onClick={() => setShowNew(true)}>+ New Lead</button>
          </div>
        </div>
        <div style={{ maxWidth: 1200, margin: "0 auto", display: "flex", gap: 4, overflowX: "auto" }}>
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)} style={{ background: "none", border: "none",
              color: tab === t.id ? "var(--surface)" : "rgba(255,255,255,.6)",
              borderBottom: `2px solid ${tab === t.id ? "var(--green-soft)" : "transparent"}`,
              padding: "12px 14px", fontSize: 13, fontWeight: tab === t.id ? 700 : 500, cursor: "pointer" }}>{t.label}</button>
          ))}
        </div>
      </header>

      <main style={{ maxWidth: 1200, margin: "0 auto", padding: "clamp(16px, 4vw, 28px)" }}>{renderTab()}</main>

      {selected && (
        <LeadDrawer lead={selected} attorneys={attorneys} drawerTab={drawerTab} setDrawerTab={setDrawerTab}
          onClose={() => setSelected(null)} onSave={saveLead} onMove={moveLead} />
      )}
      {showNew && <NewLeadModal attorneys={attorneys} onClose={() => setShowNew(false)} onSave={addLead} />}
      {editingAtty && (
        <AttorneyModal attorney={editingAtty === "new" ? null : editingAtty}
          onClose={() => setEditingAtty(null)} onSave={saveAttorney} />
      )}
    </div>
  );
}
