export type ProposedDraftCategory = "ccioa-required" | "companion" | "operational";

export type VersionSlotKey = "original" | "proposed" | "final";
export type ComparableVersionKey = VersionSlotKey | "working";

export interface PolicyVersionMeta {
  key: VersionSlotKey;
  label: string;
  shortLabel: string;
  date: string | null;
}

export interface KeyTermRow {
  label: string;
  values: Partial<Record<VersionSlotKey, string>>;
}

export interface ProposedGovernanceDraft {
  id: string;
  title: string;
  category: ProposedDraftCategory;
  ccioaTopic?: string;
  currentPolicyLabel: string | null;
  currentPolicyHref: string | null;
  summary: string;
  reviewFlags: string[];
  versions: PolicyVersionMeta[];
  keyTerms: KeyTermRow[];
}

export interface GoverningDocumentReference {
  title: string;
  description: string;
  href: string;
}

function makeVersions(
  original: { label: string; date: string } | null,
  proposed: { label: string; shortLabel: string; date: string } | null,
): PolicyVersionMeta[] {
  const list: PolicyVersionMeta[] = [];
  if (original) {
    list.push({
      key: "original",
      label: original.label,
      shortLabel: "Current",
      date: original.date,
    });
  }
  if (proposed) {
    list.push({
      key: "proposed",
      label: proposed.label,
      shortLabel: proposed.shortLabel,
      date: proposed.date,
    });
  }
  list.push({
    key: "final",
    label: "Board Working Draft",
    shortLabel: "Working Draft",
    date: null,
  });
  return list;
}

/**
 * Unadopted 2026 governance policy drafts under Board review.
 * None of these drafts are in effect; currently adopted policies on
 * /governance/governance-policies/ remain binding until formal Board adoption
 * and completion of the 30-day notice period.
 */
export const PROPOSED_GOVERNANCE_DRAFTS: ProposedGovernanceDraft[] = [
  {
    id: "adoption-of-policies",
    title: "Adoption of Policies Policy",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(VII)",
    currentPolicyLabel: "Current PDF (May 2023)",
    currentPolicyHref: "/uploads/documents/bylaws/adoption_and_amendment_of_policies_policy_2023_05_23.pdf",
    summary:
      "Establishes procedures for Board drafting, agenda listing, owner comment, notice of adoption, and publishing adopted policies on fallscreekranch.org.",
    reviewFlags: [
      "Confirm with legal counsel whether replacing the 30-day post-adoption wait (making policies effective the day after the Board vote once drafts are circulated for Member comment) requires a Member vote to amend Section 3 of the July 15, 2015 Member Resolution.",
    ],
    versions: makeVersions(
      { label: "Current Policy (May 2023)", date: "May 25, 2023" },
      { label: "Altitude Draft (Jul 2026)", shortLabel: "Altitude", date: "July 7, 2026" },
    ),
    keyTerms: [
      {
        label: "Draft text with meeting notice",
        values: {
          original: "Required with notice; action vs. discussion label (2015 Resolution & 2023 Policy)",
          proposed: "Agenda listing only; no draft-distribution rule",
          final: "Simplified notice-and-comment rule following 2015 Resolution; website publication & records retention replace Policy Book",
        },
      },
      {
        label: "Effective-date delay",
        values: {
          original: "30 days after approval, notice, and website posting (except emergency/statute)",
          proposed: "No 30-day delay; effective date blank",
          final: "Effective date left blank pending adoption; keeps 30-day delay pending counsel review of 2015 Resolution",
        },
      },
      {
        label: "Fine schedule changes",
        values: {
          original: "Prior notice to all Owners (Bylaws Section 5.2)",
          proposed: "Omitted",
          final: "References Bylaws Owner notice & governing-document amendment rules",
        },
      },
      {
        label: "Board deviations (Section 8)",
        values: {
          original: "None",
          proposed: "Sole Board discretion if reasonable",
          final: "Removed broad Deviations clause",
        },
      },
    ],
  },
  {
    id: "collection",
    title: "Collection Policy",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(I)",
    currentPolicyLabel: "Current PDF (Mar 2015)",
    currentPolicyHref: "/uploads/2012/05/FCRCollectionPolicy1.pdf",
    summary:
      "Sets 8% annual interest, 30-day delinquency windows, Lot Owner responsibility for water bills, 18-month repayment plans, payment-first allocation, 60-day multi-channel delinquency notices, owner contact registration, and Board-approved collection and foreclosure referrals.",
    reviewFlags: [
      "Confirm with legal counsel that the foreclosure, attorney-fee cap, and delinquency notice terms satisfy current HB24-1337 and HB25-1043 requirements.",
    ],
    versions: makeVersions(
      { label: "Current Policy (Mar 2015)", date: "March 31, 2015" },
      { label: "Altitude Draft (Jul 2026)", shortLabel: "Altitude", date: "July 7, 2026" },
    ),
    keyTerms: [
      {
        label: "Interest rate & water billing",
        values: {
          original: "18% per annum (1.5%/mo); water balance > $10",
          proposed: "8% per annum (HB22-1137 statutory cap); hardcodes 10th of month",
          final: "8% per annum under Bylaws; water due on billing statement date; Lot Owners responsible for water bills (2014 resolution)",
        },
      },
      {
        label: "Late charge & NSF fee",
        values: {
          original: "No $25 flat late fee; $25 NSF fee",
          proposed: "$25/mo flat late charge; $20 NSF fee",
          final: "No monthly flat late charge; $20.00 returned-check fee",
        },
      },
      {
        label: "Delinquency grace period",
        values: {
          original: "30 days (Covenant #28)",
          proposed: "30 days in Paragraphs 1, 3, 12; contradicts with 15 days in Paragraph 5",
          final: "30 days across all charges (including fines and other charges)",
        },
      },
      {
        label: "Payment plan & order",
        values: {
          original: "6 months; fees/legal costs paid first",
          proposed: "18 months ($25+ min); assessments paid first",
          final: "18 months ($25+ min) per C.R.S. 38-33.3-316.3 with repeat/investor exceptions; full HB25-1043 60d notice items",
        },
      },
      {
        label: "Managing agent / Foreclosure",
        values: {
          original: "FCR Secretary/Board handles; 6-month Board resolution",
          proposed: "Authorizes managing agent; missing HB24-1337/HB25-1043",
          final: "No managing agent under Bylaws; HB24-1337/HB25-1043 & C.R.S. 38-33.3-316/123 foreclosure & fee-cap alignment",
        },
      },
    ],
  },
  {
    id: "conflict-of-interests",
    title: "Conflict of Interests Policy",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(II)",
    currentPolicyLabel: "Current PDF (Jul 2012)",
    currentPolicyHref: "/uploads/2012/05/FCRA-Board-Member-Conflict-of-Interest-1.pdf",
    summary:
      "Incorporates Colorado statutory conflict-of-interest rules and Bylaws disclosure, abstention, and Board conflict-determination rules, requires annual Board review, and sets a 9-point Director Code of Ethics.",
    reviewFlags: [],
    versions: makeVersions(
      { label: "Current Policy (Jul 2012)", date: "July 2012" },
      { label: "Altitude Draft (Jul 2026)", shortLabel: "Altitude", date: "July 7, 2026" },
    ),
    keyTerms: [
      {
        label: "Disclosure & abstention",
        values: {
          original: "Verbal declaration in open meeting; may discuss, cannot vote",
          proposed: "Verbal disclosure in open session; may discuss, cannot vote",
          final: "Governed by Bylaws conflict rules",
        },
      },
      {
        label: "Undeclared conflict check",
        values: {
          original: "Remaining Board may determine conflict by majority vote (Bylaws Section 2.13)",
          proposed: "Omitted",
          final: "Governed by Bylaws",
        },
      },
      {
        label: "Loan ban & Code of Ethics",
        values: {
          original: "Not included (Bylaws excerpt only)",
          proposed: "Bans Director/officer loans; 11-point Code of Ethics",
          final: "Incorporates C.R.S. 38-33.3-310.5/7-128-501 by reference; annual Board review & Code of Ethics",
        },
      },
    ],
  },
  {
    id: "conduct-of-meetings",
    title: "Conduct of Meetings Policy",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(III)",
    currentPolicyLabel: "Current PDF (May 2023)",
    currentPolicyHref: "/uploads/documents/bylaws/notice_and_conduct_of_board_meetings_updated_2023.pdf",
    summary:
      "Sets website and mailbox notice practices, in-person/online/hybrid meeting participation, floor order, balanced speaker opportunity, and recording rules while deferring quorums, written consent, and executive-session vote disclosure to the Bylaws.",
    reviewFlags: [],
    versions: makeVersions(
      { label: "Current Policy (May 2023)", date: "May 25, 2023" },
      { label: "Altitude Draft (Jul 2026)", shortLabel: "Altitude", date: "July 7, 2026" },
    ),
    keyTerms: [
      {
        label: "Action without a meeting",
        values: {
          original: "Unanimous written consent of all Directors (Bylaws Section 2.11)",
          proposed: "Majority written vote unless a Director demands a meeting (C.R.S. 7-128-202)",
          final: "Governed by Bylaws",
        },
      },
      {
        label: "Executive session vote results",
        values: {
          original: "Subject owner may request and receive vote results (2023 Bylaws Section 3.14(a)(v))",
          proposed: "Omitted",
          final: "Governed by Bylaws vote-result disclosure rules",
        },
      },
      {
        label: "Owner meeting notice & quorums",
        values: {
          original: "Board meetings only (1-week email/mailbox agenda; 50% Board quorum)",
          proposed: "10-50d posted + website + 24h email for all Owner meetings; no quorums listed",
          final: "Bylaws notice & quorums; C.R.S. 38-33.3-308; 10d mailbox & website posting",
        },
      },
      {
        label: "Speaker limits & floor conduct",
        values: {
          original: "Reasonable time limits; Board determines speaking window",
          proposed: "Speaking sign-in sheet at check-in; 3 min limit [CF3]; secret ballot 20% rule",
          final: "In-person/online/hybrid meetings; balanced speakers on opposing views; chair may set time limits; C.R.S. 38-33.3-310 & 7-127-203",
        },
      },
    ],
  },
  {
    id: "enforcement",
    title: "Enforcement Policy",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(IV)",
    currentPolicyLabel: "Current PDF (Jun 2012)",
    currentPolicyHref: "/uploads/2012/05/Covenant-Enforcement-Dispute-Resolution-and-Fine-Policy-June-2012.pdf",
    summary:
      "Implements two-track violation procedures: 72-hour cure with $50 every-other-day fines (and a $500 Board review checkpoint) for public safety/health threats, and an optional 10-day warning plus two 30-day cure periods capped at $500 for other violations; allows direct Board/committee initiation.",
    reviewFlags: [
      "Confirm with legal counsel that the $50 every-other-day public safety/health fine and $500 Board review checkpoint align with Bylaws fine limits and C.R.S. 38-33.3-209.5.",
    ],
    versions: makeVersions(
      { label: "Current Policy (Jun 2012)", date: "June 19, 2012" },
      { label: "Altitude Draft (Jul 2026)", shortLabel: "Altitude", date: "July 7, 2026" },
    ),
    keyTerms: [
      {
        label: "Standard violation cure & fines",
        values: {
          original: "Warning / $100 / $200 / $400 per 12-mo period; 30d cease & desist",
          proposed: "10d Warning ($0) -> 30d Initial ($200) -> 30d Second ($300); $500 max [CF5]",
          final: "10d Warning ($0) -> 30d Initial ($200) -> 30d Second ($300); $500 cap",
        },
      },
      {
        label: "Health / safety violations",
        values: {
          original: "Immediate abatement / injunctive relief without prior hearing",
          proposed: "72-hour cure, then $50 every other day with no total cap",
          final: "72-hour cure, then $50 every other day; $500 (20-day) Board review checkpoint under Bylaws",
        },
      },
      {
        label: "Attorney fees & owner enforcement",
        values: {
          original: "One-way FCRA fee recovery; Board-initiated disputes",
          proposed: "Omitted",
          final: "Covenants & Bylaws enforcement, privilege suspension, joint co-owner liability & fees",
        },
      },
      {
        label: "Fine schedule changes & hearings",
        values: {
          original: "Board hearing (quorum 3); decision in 5 business days",
          proposed: "15d hearing notice [CF2], 15d decision [CF3/4]; unilateral amendment",
          final: "7-day cure verification; flexible hearing timing (at least 10d to request; reasonable advance notice); cites Bylaws & C.R.S. 38-33.3-209.5",
        },
      },
    ],
  },
  {
    id: "inspection-and-copying-of-records",
    title: "Inspection and Copying of Records Policy",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(V)",
    currentPolicyLabel: "Current PDF (Dec 2011)",
    currentPolicyHref: "/uploads/2012/05/Inspection-and-Copying-of-Association-Records.pdf",
    summary:
      "Governs Association record retention, Association-controlled storage and verified digital backup before Board-approved shredding, 10-day written inspection requests without a proper-purpose condition under C.R.S. 38-33.3-317, directory opt-in consent, and actual-cost copying charges.",
    reviewFlags: [
      "Bylaws Section 7.2 still states a 5-business-day notice and proper-purpose requirement; C.R.S. 38-33.3-317 controls today, and the Board may update Bylaws Section 7.2 later to match.",
    ],
    versions: makeVersions(
      { label: "Current Policy (Dec 2011)", date: "Dec 17, 2011" },
      { label: "2026 Draft (Mar 2026)", shortLabel: "2026 Draft", date: "March 12, 2026" },
    ),
    keyTerms: [
      {
        label: "Notice & proper-purpose rule",
        values: {
          original: "5 business days' notice; must state good-faith proper purpose (Bylaws Section 7.2)",
          proposed: "10 days' written notice; proper-purpose condition barred (C.R.S. 38-33.3-317)",
          final: "10-day written notice; no proper-purpose condition (C.R.S. 38-33.3-317)",
        },
      },
      {
        label: "Directory & private records",
        values: {
          original: "Membership list restricted from commercial/non-owner use",
          proposed: "Mandatory withholding of PII/personnel; directory requires written opt-in consent",
          final: "Retains directory opt-in consent, PII withholding & commercial-use bar",
        },
      },
      {
        label: "Non-compliance penalty",
        values: {
          original: "None stated",
          proposed: "$50/day after 30 days (starting day 11) up to $500 or actual damages",
          final: "Commercial bar & $50/day remedy governed via C.R.S. 38-33.3-317 citation",
        },
      },
    ],
  },
  {
    id: "adr",
    title: "ADR Policy",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(VIII)",
    currentPolicyLabel: "Current PDF (Jun 2012)",
    currentPolicyHref: "/uploads/2012/05/Dispute-Resolution-Policy.pdf",
    summary:
      "Establishes mandatory mediation as a precondition to litigation under the Bylaws (after any required notice and hearing), encourages informal discussion first, excludes purely neighbor-to-neighbor disputes, sets neutral selection tie-breakers and 50/50 cost splitting, and preserves urgent safety, limitations, and statutory collection carveouts.",
    reviewFlags: [
      "Confirm with legal counsel that the mandatory mediation precondition and collection carveouts align with Bylaws Section 10.1 and HB24-1337 pre-foreclosure notices.",
    ],
    versions: makeVersions(
      { label: "Current Policy (Jun 2012)", date: "June 19, 2012" },
      { label: "Altitude Draft (Jul 2026)", shortLabel: "Altitude", date: "July 7, 2026" },
    ),
    keyTerms: [
      {
        label: "Mediation precondition",
        values: {
          original: "Bylaws Section 10.1 & 2012 Policy allow mandatory mediation precondition",
          proposed: "Voluntary only (\"if agreed upon by the parties\")",
          final: "Mandatory mediation precondition under the Bylaws",
        },
      },
      {
        label: "Enforcement & collection carveout",
        values: {
          original: "Exempts collection, present dangers, and statute-of-limitations claims",
          proposed: "Exempts covenant enforcement, collection, and lien foreclosure",
          final: "Allows urgent safety/limitations filings & C.R.S. 38-33.3-316 collection/foreclosure notices",
        },
      },
      {
        label: "Mediator selection & costs",
        values: {
          original: "Board meets with parties; no tie-breaker",
          proposed: "30d agreement -> 10d party picks -> 3rd mediator; 50/50 cost split",
          final: "Retains tolling, 30d/10d neutral tie-breaker, and 50/50 cost split",
        },
      },
    ],
  },
  {
    id: "capital-reserve-fund-investment",
    title: "Capital Reserve Fund Investment Governance Policy",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(VI)",
    currentPolicyLabel: "Current PDF (Jan 2023)",
    currentPolicyHref: "/uploads/2023/02/FCR-Capital-Reserve-Fund-Investment-Policy-January-30-2023.pdf",
    summary:
      "Preserves principal and liquidity across separate General Capital and Water System Capital reserve accounts, limiting investments to FDIC-insured accounts/CDs/money markets, direct U.S. government obligations, and daily-liquid U.S. Treasury/Government money market funds, with up to 50% of each fund in fixed-term investments.",
    reviewFlags: [],
    versions: makeVersions(
      { label: "Current Policy (Jan 2023)", date: "Jan 30, 2023" },
      { label: "2026 Draft (May 2026)", shortLabel: "2026 Draft", date: "May 6, 2026" },
    ),
    keyTerms: [
      {
        label: "Permitted investments",
        values: {
          original: "FDIC-insured accounts/CDs/MMAs and U.S. Treasury bills",
          proposed: "Same + explicit rule that interest stays in designated capital fund (Paragraph 4(h))",
          final: "FDIC-insured accounts/CDs/MMAs, direct U.S. government obligations, and daily-liquid U.S. Treasury/Government money market funds; equities & non-government mutual funds banned",
        },
      },
      {
        label: "Investment cap (Paragraph 4(e))",
        values: {
          original: "Up to 50% or $150,000 of reserves (whichever is less)",
          proposed: "Up to 50% or $150,000 (unchanged wording after fund split)",
          final: "Up to 50% of each separate reserve fund in fixed-term investments (excludes daily-liquid cash & government money market funds)",
        },
      },
    ],
  },
  {
    id: "capital-reserve-fund-governance",
    title: "Capital Reserve Fund Governance Policy",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(IX)",
    currentPolicyLabel: "Current PDF (Jan 2023)",
    currentPolicyHref: "/uploads/2023/02/FCR-Capital-Reserve-Fund-Policy-January-30-2023.pdf",
    summary:
      "Maintains separate General Capital and Water System Capital reserve accounts limited to existing capital components and emergency needs, funded through the annual budget and 100% of monthly water base fees, with component qualification criteria and CCIOA reserve study disclosures.",
    reviewFlags: [],
    versions: makeVersions(
      { label: "Current Policy (Jan 2023)", date: "Jan 30, 2023" },
      { label: "2026 Draft (May 2026)", shortLabel: "2026 Draft", date: "May 6, 2026" },
    ),
    keyTerms: [
      {
        label: "Reserve accounts & minimums",
        values: {
          original: "Single Capital Reserve Fund ($150k min / $500k cap)",
          proposed: "Two accounts: General ($150k min) & Water ($100k min); open cap question",
          final: "Separate General & Water accounts; target minimums and transfers set via annual budget",
        },
      },
      {
        label: "Annual water fee transfer",
        values: {
          original: "$60,600/year ($50/mo x 101)",
          proposed: "$121,200/year (merged typo \"$60,600121,200\")",
          final: "100% of monthly water base service fees",
        },
      },
      {
        label: "CCIOA Reserve Study disclosures",
        values: {
          original: "Mentions periodic study; omits funding-plan & physical/financial basis",
          proposed: "Mentions periodic study; omits funding-plan & physical/financial basis",
          final: "Keeps all 3 C.R.S. 38-33.3-209.5(1)(b)(IX) disclosures (annual internal review; discretionary external study)",
        },
      },
      {
        label: "Operating overage borrowing (Paragraph 5)",
        values: {
          original: "Allowed on 75% Board vote with replenishment",
          proposed: "Allowed on 75% Board vote with replenishment",
          final: "Removed 75% operating-borrowing exception to match Bylaws reserve restrictions",
        },
      },
    ],
  },
  {
    id: "accounting-budgeting-financial-reporting",
    title: "Accounting, Budgeting and Financial Reporting Policies",
    category: "operational",
    currentPolicyLabel: "Current PDF (Jan 2023)",
    currentPolicyHref: "/uploads/2023/02/FCR-Accounting-Budgeting-and-Financial-Reporting-Policies-January-30-2023.pdf",
    summary:
      "Operational financial policy covering Treasurer-administered software or CPA/bonded bookkeeping with independent CPA review, accrual accounting, $5,000 capitalization, three bank funds plus a Grant accounting class, spending/card/signer controls, statutory budget veto ratification, and semi-annual website reporting.",
    reviewFlags: [
      "Operational Board policy rather than a CCIOA 38-33.3-209.5 required policy; updates and replaces the January 2023 published PDF.",
    ],
    versions: makeVersions(
      { label: "Current Policy (Jan 2023)", date: "Jan 30, 2023" },
      { label: "2026 Draft (May 2026)", shortLabel: "2026 Draft", date: "May 6, 2026" },
    ),
    keyTerms: [
      {
        label: "Accounting & grant structure",
        values: {
          original: "External CPA firm; 3 classes (Operating, Capital Reserve, Grant Reserve)",
          proposed: "External CPA firm; 4 classes (splits General & Water Reserve); Reporting still says \"three funds\"",
          final: "Board-approved software (Treasurer) or CPA/bonded bookkeeper + periodic CPA oversight; Operating, General Reserve, Water Reserve, plus Grant class (no separate bank account required)",
        },
      },
      {
        label: "Budget ratification & spending controls",
        values: {
          original: "Covenant #28 affirmative vote; no card/signer/overrun policy",
          proposed: "3 inline parenthetical Board questions; no card/signer/overrun policy",
          final: "Cites C.R.S. 38-33.3-303(4)(a) veto vote; adds prior Board vote + quote over Board-set threshold, approved signers/cards, and independent statement review",
        },
      },
      {
        label: "Water base rate allocation",
        values: {
          original: "$50/mo/lot ($60,600/yr) to Reserve Fund",
          proposed: "$100/mo/lot ($121,200/yr) with unmerged text edits",
          final: "100% of monthly water base fees to Water Capital Reserve; water usage fees to Operating",
        },
      },
    ],
  },
  {
    id: "rental-lease-submission",
    title: "Residential Lease Submission Rule",
    category: "companion",
    ccioaTopic: "Covenant #11 (2024 3rd Amendment)",
    currentPolicyLabel: "Current Rules (Apr 2017)",
    currentPolicyHref: "/uploads/2012/05/FCR-HOA-Rental-Rules-1.pdf",
    summary:
      "Replaces the conflicting April 2017 Property Rental Rules to match the recorded 2024 Third Amendment to the Protective Covenants: one rent-redacted executed lease submitted to the Secretary at least 7 days prior, no notarization or duplicate copies, and Owner compliance responsibility.",
    reviewFlags: [],
    versions: makeVersions(
      { label: "Current Rules (Apr 2017)", date: "April 17, 2017" },
      null,
    ),
    keyTerms: [
      {
        label: "Lease copy delivery",
        values: {
          original: "2 unredacted executed copies + notarized acknowledgment form",
          final: "1 rent-redacted executed copy to Secretary >=7 days before lease start; no notarization or duplicates",
        },
      },
      {
        label: "Occupancy & STR standards",
        values: {
          original: "Cites deleted Covenant #9 (single-family occupancy) and deleted 10-day HOA lease termination",
          final: "Follows 2024 Covenant #11 (30-day minimum, STR ban, owner absence, 1 lease/lot, no sublease, voting stays with Owner)",
        },
      },
    ],
  },
  {
    id: "housekeeping-repeal-resolution",
    title: "Omnibus Housekeeping Repeal Resolution",
    category: "operational",
    currentPolicyLabel: null,
    currentPolicyHref: null,
    summary:
      "One-page Board resolution adopted alongside the 2026 policy package to formally retire the expired 2018 and 2020 temporary resolutions and supersede legacy 2006, 2007, 2010, 2013, 2016, and 2017 Board motions and rules.",
    reviewFlags: [],
    versions: makeVersions(null, null),
    keyTerms: [
      {
        label: "Expired resolutions retired",
        values: {
          final: "Aug 2018 (7 Directors, expired Aug 2019) and May 2020 (COVID Annual Meeting, expired May 2021)",
        },
      },
      {
        label: "Legacy motions & rules superseded",
        values: {
          final: "2017 Rental Rules plus orphaned 2006 promissory-note, 2007 $500 cap, 2010 committee-chair, 2013 operating-reserve, and 2016 $30k Grant A/P motions",
        },
      },
    ],
  },
];

export const ADOPTION_TIMELINE_NOTES: string[] = [
  "Under the July 15, 2015 Member Resolution and May 25, 2023 Adoption and Amendment of Policies Policy, non-emergency policies cannot be adopted unless the draft text is provided to Members with the meeting notice and listed as an action item on the agenda.",
  "Non-emergency adopted policies take effect no sooner than 30 days after Board approval, written notice to Members and Designated Contacts, and posting of the adopted policy on the Association website.",
  "Under Bylaws Section 12.1 and Article Tenth of the Articles of Incorporation, the Board may amend the Bylaws by majority vote following notice and comment to all Lot Owners (subject to Section 12.2 mortgagee protections).",
];

export const EXISTING_DOCUMENT_NOTES: GoverningDocumentReference[] = [
  {
    title: "Bylaws Amended and Restated (December 17, 2011)",
    description: "Core governance rules, quorums (Section 2.10, Section 3.10), unanimous consent (Section 2.11), managing-agent limits (Section 2.3), ADR (Section 10.1), reserves (Section 4.7, Section 11.6), and amendment procedure (Section 12.1).",
    href: "/uploads/documents/bylaws/Bylaws-Amended-and-Restated-December-17-2011-ocr.pdf",
  },
  {
    title: "Bylaws Partial Amendments (May 25, 2023)",
    description: "Updated executive session vote-result rights (Section 3.14(a)(v)) and interest rate alignment with the Collection Policy (Section 5.3).",
    href: "/uploads/documents/bylaws/fcr_bylaws_partial_amendments_2023_05_23.pdf",
  },
  {
    title: "Protective Covenants (May 14, 1985)",
    description: "Controlling land-use, Common Property repair charges (#19), annual budget/assessment liens (#28), and enforcement rules.",
    href: "/uploads/2012/05/Protective-Covenants-Reception-No.-51800-on-May-14-19851.pdf",
  },
  {
    title: "Protective Covenants Second Amendment (August 2011)",
    description: "Amended Common Property (#4), Special Assessments (#29), Assessment Lien subordination (#30), reciprocal fee-shifting enforcement (#31), and pre-CCIOA scope (#37).",
    href: "/uploads/2012/05/Protective-Covenant-Second-Amendment-August-2011.pdf",
  },
  {
    title: "Protective Covenants Third Amendment (July 2024)",
    description: "Deleted Covenant #9 and updated Covenant #11 residential leasing rules (30-day minimum stay, rent-redacted lease copy, enforcement fines).",
    href: "/uploads/documents/covenants/third_amendment_july_2024.pdf",
  },
  {
    title: "Member Resolution on Meeting Notices, Agendas & Policy Adoption (July 15, 2015)",
    description: "Requires draft policy text with meeting notice, action/information agenda labels, and a 30-day effective delay after written notice and website posting.",
    href: "/uploads/2012/05/Member-Resolution-Regarding-Board-Meeting-Notices-Agenda-and-Policy-Adoption-2015.pdf",
  },
];
