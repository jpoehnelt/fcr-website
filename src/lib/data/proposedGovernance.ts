export type ProposedDraftCategory = "ccioa-required" | "companion" | "operational";

export type VersionSlotKey = "original" | "proposed" | "final" | "lean";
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
  source: string;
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
  proposed: { label: string; shortLabel: string; date: string },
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
  list.push({
    key: "proposed",
    label: proposed.label,
    shortLabel: proposed.shortLabel,
    date: proposed.date,
  });
  list.push({
    key: "final",
    label: "Board Working Draft (Full)",
    shortLabel: "Working (Full)",
    date: "February 1, 2027",
  });
  list.push({
    key: "lean",
    label: "Board Working Draft (Concise)",
    shortLabel: "Working Draft",
    date: "February 1, 2027",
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
    source: "Altitude · Jul 7, 2026",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(VII)",
    currentPolicyLabel: "Current PDF (May 2023)",
    currentPolicyHref: "/uploads/documents/bylaws/adoption_and_amendment_of_policies_policy_2023_05_23.pdf",
    summary:
      "Establishes procedures for Board drafting, agenda listing, owner comment, notice of adoption, and maintaining a Policy Book.",
    reviewFlags: [
      "Does not include the July 15, 2015 Member Resolution or May 25, 2023 requirement to distribute draft text with the meeting notice, label agenda items as action items, notify Designated Contacts, or wait 30 days after website posting before taking effect.",
      "Omits the Bylaws Section 5.2 requirement to notify all Owners before amending the Schedule of Fines.",
      "Includes a broad Board deviation clause (Section 8) and uses \"Declaration\" / \"Unit\" terminology instead of \"Protective Covenants\" / \"Lot\".",
      "Pending counsel question: CCIOA does not require a 30-day post-adoption wait once drafts have been circulated for Member comment, and the Recordkeeper suggested making policies effective the day after the Board vote; confirm with legal counsel whether the Board may change that rule or must ask Members to amend Section 3 of the July 15, 2015 Member Resolution.",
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
          final: "Restored: draft distributed to Owners & Designated Contacts as action item",
          lean: "Restored & references 2015 Member Resolution (no restated boilerplate)",
        },
      },
      {
        label: "Effective-date delay",
        values: {
          original: "30 days after approval, notice, and website posting (except emergency/statute)",
          proposed: "No 30-day delay; effective date blank",
          final: "30 days after Board approval, written notice, and website posting (Feb 1, 2027 effective)",
          lean: "February 1, 2027 effective; keeps 30-day delay pending counsel review of 2015 Resolution",
        },
      },
      {
        label: "Fine schedule changes",
        values: {
          original: "Prior notice to all Owners (Bylaws Section 5.2)",
          proposed: "Omitted",
          final: "Cross-references Bylaws Section 5.2 Owner notice",
          lean: "Broadly references Bylaws Owner notice & governing-document amendment rules (no hardcoded section numbers)",
        },
      },
      {
        label: "Board deviations (Section 8)",
        values: {
          original: "None",
          proposed: "Sole Board discretion if reasonable",
          final: "Narrowed: cannot diminish Owner notice, hearing, or cure rights",
          lean: "Removed broad Deviations clause",
        },
      },
    ],
  },
  {
    id: "collection",
    title: "Collection Policy",
    source: "Altitude · Jul 7, 2026",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(I)",
    currentPolicyLabel: "Current PDF (Mar 2015)",
    currentPolicyHref: "/uploads/2012/05/FCRCollectionPolicy1.pdf",
    summary:
      "Updates assessment and water-bill collection procedures to 8% annual interest, 18-month repayment plans, payment-first allocation, multi-channel 60-day delinquency notices, and Board-approved collection/foreclosure referrals.",
    reviewFlags: [
      "Lists a stale Effective Date of October 1, 2025, and Paragraph 5 states \"15 days\" where Paragraphs 1, 3, 12, and Covenant #28 specify 30 days.",
      "References \"monthly installment\" dues in Paragraph 3 (FCR annual dues are due Aug 1 / Feb 1; water bill due dates vary monthly on the billing statement) and omits Special Assessments (Covenant #29) and Common Property repair charges (Covenant #19).",
      "References a \"managing agent\" for payment handling, which conflicts with Bylaws Section 2.3 prohibiting delegation of fund collection or disbursement.",
      "Counsel should confirm alignment with HB24-1337 and HB25-1043 foreclosure/compliance requirements, as well as Paragraph 11 acceleration and Paragraph 16 receivership language.",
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
          final: "8% per annum (2023 Bylaws Section 5.3); water due date stated on monthly bill",
          lean: "8% per annum under Bylaws; water due on billing statement date; no restated interest text",
        },
      },
      {
        label: "Late charge & NSF fee",
        values: {
          original: "No $25 flat late fee; $25 NSF fee",
          proposed: "$25/mo flat late charge; $20 NSF fee",
          final: "8% per annum only (no monthly flat late charge; $20.00 NSF fee; no $10 threshold)",
          lean: "8% per annum only (no monthly flat late charge; $20.00 NSF fee; no $10 threshold)",
        },
      },
      {
        label: "Delinquency grace period",
        values: {
          original: "30 days (Covenant #28)",
          proposed: "30 days in Paragraphs 1, 3, 12; contradicts with 15 days in Paragraph 5",
          final: "30 days consistently across all paragraphs",
          lean: "30 days; incorporates Protective Covenants assessment & repair rules broadly",
        },
      },
      {
        label: "Payment plan & order",
        values: {
          original: "6 months; fees/legal costs paid first",
          proposed: "18 months ($25+ min); assessments paid first",
          final: "18 months ($25+ min); assessments paid first (HB22-1137)",
          lean: "18 months ($25+ min); assessments paid first; points to Phone & Email Policy",
        },
      },
      {
        label: "Managing agent / Foreclosure",
        values: {
          original: "FCR Secretary/Board handles; 6-month Board resolution",
          proposed: "Authorizes managing agent; missing HB24-1337/HB25-1043",
          final: "Removes managing agent (Bylaws Section 2.3), acceleration & receivership; foreclosure follows C.R.S. 38-33.3-316",
          lean: "No managing agent under Bylaws; foreclosure & remedies follow C.R.S. 38-33.3-316 (no acceleration/receivership)",
        },
      },
    ],
  },
  {
    id: "conflict-of-interests",
    title: "Conflict of Interests Policy",
    source: "Altitude · Jul 7, 2026",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(II)",
    currentPolicyLabel: "Current PDF (Jul 2012)",
    currentPolicyHref: "/uploads/2012/05/FCRA-Board-Member-Conflict-of-Interest-1.pdf",
    summary:
      "Defines conflicting interest transactions, bans Association loans to Directors or officers, requires open-session verbal disclosure and voting abstention, and sets a Board Code of Ethics.",
    reviewFlags: [
      "Omits the Bylaws Section 2.13 rule allowing the remaining Board members, by majority vote, to determine whether a conflict exists if a Director does not self-disclose.",
    ],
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
          final: "Verbal disclosure in open session; may discuss, cannot vote",
          lean: "References Bylaws conflict rules broadly (not restated)",
        },
      },
      {
        label: "Undeclared conflict check",
        values: {
          original: "Remaining Board may determine conflict by majority vote (Bylaws Section 2.13)",
          proposed: "Omitted",
          final: "Restored: remaining Directors may determine conflict by majority vote",
          lean: "Governed via broad Bylaws reference",
        },
      },
      {
        label: "Loan ban & Code of Ethics",
        values: {
          original: "Not included (Bylaws excerpt only)",
          proposed: "Bans Director/officer loans; 11-point Code of Ethics",
          final: "Bans Director/officer loans; 11-point Code of Ethics",
          lean: "Incorporates C.R.S. 38-33.3-310.5/7-128-501 by reference; keeps Ethics Code",
        },
      },
    ],
  },
  {
    id: "conduct-of-meetings",
    title: "Conduct of Meetings Policy",
    source: "Altitude · Jul 7, 2026",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(III)",
    currentPolicyLabel: "Current PDF (May 2023)",
    currentPolicyHref: "/uploads/documents/bylaws/notice_and_conduct_of_board_meetings_updated_2023.pdf",
    summary:
      "Sets notice, floor conduct, speaker time limits, secret ballot, proxy verification, Board action-without-meeting, and executive-session rules for Owner and Board meetings.",
    reviewFlags: [
      "Action without a meeting (Section 2(c)) allows majority-level written consent under C.R.S. 7-128-202, conflicting with Bylaws Section 2.11's unanimous written consent requirement.",
      "Executive session rules (Section 2(d)) omit the May 25, 2023 Bylaws Section 3.14(a)(v) right of an Owner facing a disciplinary hearing or delinquency referral to request and receive the vote results.",
      "Omits quorum cross-references (30% Members in Bylaws Section 3.10; 50% Board in Section 2.10), 1-week advance Board agenda posting/email practice, and electronic attendance (Section 2.12); fixed speaking sign-in sheet removed to match FCR meeting practice.",
    ],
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
          final: "Keeps Bylaws Section 2.11 unanimous written consent of all Directors",
          lean: "Points broadly to Bylaws unanimous written consent of Directors",
        },
      },
      {
        label: "Executive session vote results",
        values: {
          original: "Subject owner may request and receive vote results (2023 Bylaws Section 3.14(a)(v))",
          proposed: "Omitted",
          final: "Restored: subject Lot Owner may request and receive vote results",
          lean: "References Bylaws vote-result disclosure without restating grounds",
        },
      },
      {
        label: "Owner meeting notice & quorums",
        values: {
          original: "Board meetings only (1-week email/mailbox agenda; 50% Board quorum)",
          proposed: "10-50d posted + website + 24h email for all Owner meetings; no quorums listed",
          final: "10-50d notice + 24h special-meeting email (Bylaws Section 3.5); 30%/50% quorums; 1-wk Board agenda",
          lean: "Points broadly to Bylaws notice/quorums & C.R.S. 38-33.3-308 (no hardcoded Bylaws numbers)",
        },
      },
      {
        label: "Speaker limits & floor conduct",
        values: {
          original: "Reasonable time limits; Board determines speaking window",
          proposed: "Speaking sign-in sheet at check-in; 3 min limit [CF3]; secret ballot 20% rule",
          final: "Removes speaking sign-in sheet (raise hand for chair recognition); 3 min limit; cleans outline numbering",
          lean: "No speaking sign-in sheet; raise hand for chair recognition; 3 min limit; C.R.S. 38-33.3-310 & 7-127-203",
        },
      },
    ],
  },
  {
    id: "enforcement",
    title: "Enforcement Policy",
    source: "Altitude · Jul 7, 2026",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(IV)",
    currentPolicyLabel: "Current PDF (Jun 2012)",
    currentPolicyHref: "/uploads/2012/05/Covenant-Enforcement-Dispute-Resolution-and-Fine-Policy-June-2012.pdf",
    summary:
      "Implements two-track violation procedures: 72-hour cure with $50 every-other-day fines for public safety/health threats, and optional 10-day warning plus two 30-day cure periods capped at $500 for other violations.",
    reviewFlags: [
      "Omits Covenant #31's individual Owner enforcement notice and reciprocal prevailing-party attorney fee recovery, and omits Bylaws Section 5.2 Owner notice before amending the Schedule of Fines.",
      "Uncapped $50 every-other-day public safety/health fines should be checked against Bylaws Section 5.2's compliance-limit standard, and hearing rules should restore Bylaws Section 3.14(a)(v) vote-result disclosure.",
      "Drops 2012 Policy #1 provisions on Business Judgment and Owner responsibility for tenants, guests, and contractors (relevant to July 2024 Covenant #11 lease rules).",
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
          lean: "10d Warning ($0) -> 30d Initial ($200) -> 30d Second ($300); $500 cap",
        },
      },
      {
        label: "Health / safety violations",
        values: {
          original: "Immediate abatement / injunctive relief without prior hearing",
          proposed: "72-hour cure, then $50 every other day with no total cap",
          final: "72-hour cure, then $50 every other day; $500 (20-day) Board review checkpoint under Bylaws Section 5.2",
          lean: "72-hour cure, then $50 every other day; $500 (20-day) Board review checkpoint under Bylaws",
        },
      },
      {
        label: "Attorney fees & owner enforcement",
        values: {
          original: "One-way FCRA fee recovery; Board-initiated disputes",
          proposed: "Omitted",
          final: "Restored Covenant #31: individual Lot Owner right after Board notice + prevailing-party fees",
          lean: "Broadly references Protective Covenants & Bylaws enforcement, tenant/lease, and fee rules",
        },
      },
      {
        label: "Fine schedule changes & hearings",
        values: {
          original: "Board hearing (quorum 3); decision in 5 business days",
          proposed: "15d hearing notice [CF2], 15d decision [CF3/4]; unilateral amendment",
          final: "Flexible reasonable advance hearing notice & decision (generally 10-15d); adds vote results & Owner notice",
          lean: "Flexible reasonable hearing notice & decision (generally 10-15d); cites Bylaws & C.R.S. 38-33.3-209.5",
        },
      },
    ],
  },
  {
    id: "inspection-and-copying-of-records",
    title: "Governance Policy: Inspection and Copying of Records (2026)",
    source: "Mary Ann Bryant · Mar 12, 2026",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(V)",
    currentPolicyLabel: "Current PDF (Dec 2011)",
    currentPolicyHref: "/uploads/2012/05/Inspection-and-Copying-of-Association-Records.pdf",
    summary:
      "Lists Association records subject to retention and owner inspection under C.R.S. 38-33.3-317, sets a 10-day request window, bars proper-purpose conditions, and protects directory and personal records.",
    reviewFlags: [
      "Replaces Bylaws Section 7.2's 5-business-day notice and proper-purpose requirement per C.R.S. 38-33.3-317 (which overrides conflicting bylaws); Bylaws Section 7.2 should be updated to match.",
      "Contains a duplicate \"(o)\" item at the end of Section (1), encoding artifacts, and generic \"unit owner\" / time-share statutory wording.",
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
          final: "10 days' written notice; proper-purpose barred; pair with Bylaws Section 7.2 cleanup",
          lean: "10d notice & no proper purpose; cites C.R.S. 38-33.3-317 instead of pasting text",
        },
      },
      {
        label: "Directory & private records",
        values: {
          original: "Membership list restricted from commercial/non-owner use",
          proposed: "Mandatory withholding of PII/personnel; directory requires written opt-in consent",
          final: "Mandatory withholding of PII/personnel; directory requires written opt-in consent",
          lean: "Retains directory opt-in consent, PII withholding & commercial-use bar",
        },
      },
      {
        label: "Non-compliance penalty",
        values: {
          original: "None stated",
          proposed: "$50/day after 30 days (starting day 11) up to $500 or actual damages",
          final: "$50/day after 30 days up to $500; fixes duplicate \"(o)\" and \"Lot Owner\" wording",
          lean: "Commercial bar & $50/day remedy governed via C.R.S. 38-33.3-317 citation",
        },
      },
    ],
  },
  {
    id: "adr",
    title: "ADR Policy",
    source: "Altitude · Jul 7, 2026",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(VIII)",
    currentPolicyLabel: "Current PDF (Jun 2012)",
    currentPolicyHref: "/uploads/2012/05/Dispute-Resolution-Policy.pdf",
    summary:
      "Encourages voluntary mediation or arbitration between the Association and an Owner, sets mediator selection tie-breakers and 50/50 cost splitting, and exempts enforcement, collection, and foreclosure.",
    reviewFlags: [
      "Directly conflicts with Bylaws Section 10.1, which makes mediation a mandatory precondition to filing a complaint after Notice and Hearing procedures are exhausted.",
      "Board must choose whether to align the ADR Policy with Bylaws Section 10.1 or amend Bylaws Section 10.1 under Section 12.1 (and verify alignment with HB24-1337 pre-foreclosure mediation notice).",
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
          final: "Keeps Bylaws Section 10.1 mandatory mediation precondition (narrow safety/statutory carveouts)",
          lean: "Points broadly to Bylaws mandatory mediation precondition (conflict resolved)",
        },
      },
      {
        label: "Enforcement & collection carveout",
        values: {
          original: "Exempts collection, present dangers, and statute-of-limitations claims",
          proposed: "Exempts covenant enforcement, collection, and lien foreclosure",
          final: "Exempts urgent safety/limitations filings & C.R.S. 38-33.3-316 collection/foreclosure notices",
          lean: "Allows urgent safety/limitations filings & C.R.S. 38-33.3-316 collection/foreclosure notices",
        },
      },
      {
        label: "Mediator selection & costs",
        values: {
          original: "Board meets with parties; no tie-breaker",
          proposed: "30d agreement -> 10d party picks -> 3rd mediator; 50/50 cost split",
          final: "30d agreement -> 10d party picks -> 3rd mediator; 50/50 cost split",
          lean: "Retains tolling, 30d/10d neutral tie-breaker, and 50/50 cost split",
        },
      },
    ],
  },
  {
    id: "capital-reserve-fund-investment",
    title: "Capital Reserve Fund Investment Governance Policy",
    source: "Mary Ann Bryant · May 6, 2026",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(VI)",
    currentPolicyLabel: "Current PDF (Jan 2023)",
    currentPolicyHref: "/uploads/2023/02/FCR-Capital-Reserve-Fund-Investment-Policy-January-30-2023.pdf",
    summary:
      "Updates the 2023 investment policy to preserve principal and liquidity by limiting reserve investments to FDIC-insured accounts/CDs/money markets and U.S. Treasury bills, capped at 50% or $150,000.",
    reviewFlags: [
      "Has leftover \"1/30/2023 TBD\" dates to finalize and should clarify whether the \"50% or $150,000\" investment cap applies combined or separately to the General and Water reserve accounts.",
    ],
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
          final: "Same + explicit rule that interest stays in designated capital fund",
          lean: "References Bylaws reserve & signature rules broadly; retains FDIC/Treasury rules",
        },
      },
      {
        label: "Investment cap (Paragraph 4(e))",
        values: {
          original: "Up to 50% or $150,000 of reserves (whichever is less)",
          proposed: "Up to 50% or $150,000 (unchanged wording after fund split)",
          final: "Up to 50% or $150,000 separately per reserve fund (General & Water each)",
          lean: "Up to 50% or $150,000 separately per reserve fund (General & Water each)",
        },
      },
    ],
  },
  {
    id: "capital-reserve-fund-governance",
    title: "Capital Reserve Fund Governance Policy (Draft 2026 Updates)",
    source: "Mary Ann Bryant · May 6, 2026",
    category: "ccioa-required",
    ccioaTopic: "C.R.S. 38-33.3-209.5(1)(b)(IX)",
    currentPolicyLabel: "Current PDF (Jan 2023)",
    currentPolicyHref: "/uploads/2023/02/FCR-Capital-Reserve-Fund-Policy-January-30-2023.pdf",
    summary:
      "Splits General Capital and Water System Capital reserve accounts, sets minimum balances ($150,000 General / $100,000 Water), updates annual water base fee transfers to $121,200, and tracks annual component lists.",
    reviewFlags: [
      "To satisfy CCIOA 38-33.3-209.5(1)(b)(IX), needs explicit statements on when a reserve study is prepared, whether a funding plan and projected sources exist for recommended work, and whether it relies on physical and financial analysis.",
      "Contains unmerged text edits (\"ATwo\", \"Thisese\", \"asset listinventory\", \"$60,600121,200\") and an open question on setting maximum caps for each reserve fund.",
      "Section 5's 75%-vote exception to cover operating overages (carried over from 2023) is in tension with Bylaws Sections 4.7 and 11.6 unless Bylaws Section 4.7 is amended.",
    ],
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
          final: "General ($150k min) & Water ($100k min); no fixed maximum cap",
          lean: "General ($150k min) & Water ($100k min); no fixed cap; broad Bylaws reference",
        },
      },
      {
        label: "Annual water fee transfer",
        values: {
          original: "$60,600/year ($50/mo x 101)",
          proposed: "$121,200/year (merged typo \"$60,600121,200\")",
          final: "$121,200/year as of FY 2024-25",
          lean: "$121,200/year as of FY 2024-25",
        },
      },
      {
        label: "CCIOA Reserve Study disclosures",
        values: {
          original: "Mentions periodic study; omits funding-plan & physical/financial basis",
          proposed: "Mentions periodic study; omits funding-plan & physical/financial basis",
          final: "Adds all 3 C.R.S. 38-33.3-209.5(1)(b)(IX) disclosures (annual internal review; discretionary external study)",
          lean: "Keeps all 3 C.R.S. 38-33.3-209.5(1)(b)(IX) disclosures (annual internal review; discretionary external study)",
        },
      },
      {
        label: "Operating overage borrowing (Paragraph 5)",
        values: {
          original: "Allowed on 75% Board vote with replenishment",
          proposed: "Allowed on 75% Board vote with replenishment",
          final: "Removed 75% operating-borrowing exception to comply with Bylaws Sections 4.7 & 11.6",
          lean: "Removed 75% operating-borrowing exception to match Bylaws reserve restrictions",
        },
      },
    ],
  },
  {
    id: "phone-and-email",
    title: "Phone and Email Policy",
    source: "Altitude · Jul 7, 2026",
    category: "companion",
    currentPolicyLabel: null,
    currentPolicyHref: null,
    summary:
      "Requests Owners and Designated Contacts to register telephone, cellular, and email contact details to support statutory two-channel delinquency notifications under C.R.S. 38-33.3-209.5(1.7)(a)(I).",
    reviewFlags: [
      "Not one of the 9 standalone policies listed in C.R.S. 38-33.3-209.5(1)(b), but serves as the statutory contact-registration companion to the Collection Policy.",
      "Header \"DATE:\" is blank and statutory citation formatting (\"(1.7(a)(I))\") needs cleanup; Board can adopt standalone or fold into the Collection Policy.",
    ],
    versions: makeVersions(
      null,
      { label: "Altitude Draft (Jul 2026)", shortLabel: "Altitude", date: "July 7, 2026" },
    ),
    keyTerms: [
      {
        label: "CCIOA status",
        values: {
          proposed: "Companion to Collection Policy (C.R.S. 38-33.3-209.5(1.7)(a)(I))",
          final: "Standalone or folded into Collection Policy; fixes header & citation formatting",
          lean: "Registration-only companion citing Collection Policy & C.R.S. 38-33.3-209.5(1.7)",
        },
      },
      {
        label: "Contact channels requested",
        values: {
          proposed: "Phone call, SMS cellular number, and email for Owner & Designated Contact",
          final: "Phone call, SMS cellular number, and email for Lot Owner & Designated Contact",
          lean: "Phone call, SMS cellular number, and email for Lot Owner & Designated Contact",
        },
      },
    ],
  },
  {
    id: "sample-letter-and-resolutions",
    title: "Sample Letter and Resolutions",
    source: "Altitude · Jul 7, 2026",
    category: "operational",
    currentPolicyLabel: null,
    currentPolicyHref: null,
    summary:
      "Provides operational templates for the statutory 60-day delinquency notice letter (including 18-month repayment plan options), a Collection Turnover Resolution, and a Foreclosure Resolution.",
    reviewFlags: [
      "Not policy-adoption paperwork; these are Collection Policy operational templates.",
      "Repayment plan options assume \"ongoing monthly assessments\" rather than FCR's semi-annual dues plus monthly water bills, and contain \"Unit\" terminology and section-symbol encoding glitches.",
    ],
    versions: makeVersions(
      null,
      { label: "Altitude Draft (Jul 2026)", shortLabel: "Altitude", date: "July 7, 2026" },
    ),
    keyTerms: [
      {
        label: "Document role",
        values: {
          proposed: "Misdescribed in cover text as policy-adoption paperwork",
          final: "Operational delinquency letter, Collection Turnover & Foreclosure Resolutions",
          lean: "Streamlined templates referencing Collection Policy & Protective Covenants",
        },
      },
      {
        label: "Repayment schedule wording",
        values: {
          proposed: "Assumes \"ongoing monthly assessments\"",
          final: "Updated to \"ongoing semi-annual assessments and monthly water bills\"",
          lean: "Updated to semi-annual dues & monthly water bills; drops redundant prose",
        },
      },
      {
        label: "Foreclosure resolution recitals",
        values: {
          proposed: "Cites C.R.S. 38-33.3-123(3) & 38-33.3-316(10.5)/(10.6) (had encoding glitches)",
          final: "Fixes encoding glitches & \"Lot\"; general C.R.S. 38-33.3-316 & Colorado law compliance recital",
          lean: "Streamlined recitals citing Collection Policy, C.R.S. 38-33.3-316 & Colorado law",
        },
      },
    ],
  },
  {
    id: "accounting-budgeting-financial-reporting",
    title: "Accounting, Budgeting and Financial Reporting Policies",
    source: "Mary Ann Bryant · May 6, 2026",
    category: "operational",
    currentPolicyLabel: "Current PDF (Jan 2023)",
    currentPolicyHref: "/uploads/2023/02/FCR-Accounting-Budgeting-and-Financial-Reporting-Policies-January-30-2023.pdf",
    summary:
      "Updates FCR's internal accounting, accrual, capitalization ($5,000), four-fund structure (Operating, General Capital Reserve, Water Capital Reserve, Grant Reserve), budget timeline, and CPA reporting policies.",
    reviewFlags: [
      "Internal financial policy rather than a CCIOA 38-33.3-209.5 required policy.",
      "Contains unmerged text edits (\"$50100/mo/lot\", \"$60,600121,200\", \"FY 22-2324-25\"), still refers to \"three funds\" in Financial Reporting after splitting Reserve funds into four classes, and has three open Board questions (Grant $30k seed, equipment sharing, quarterly website posting).",
    ],
    versions: makeVersions(
      { label: "Current Policy (Jan 2023)", date: "Jan 30, 2023" },
      { label: "2026 Draft (May 2026)", shortLabel: "2026 Draft", date: "May 6, 2026" },
    ),
    keyTerms: [
      {
        label: "Fund accounting structure",
        values: {
          original: "3 classes (Operating, Capital Reserve, Grant Reserve)",
          proposed: "4 classes (splits General & Water Reserve); Reporting still says \"three funds\"",
          final: "4 classes consistently across Accounting, Budgeting, and Reporting",
          lean: "4 classes; broadly references Bylaws, Protective Covenants & Reserve Policy",
        },
      },
      {
        label: "Water base rate allocation",
        values: {
          original: "$50/mo/lot ($60,600/yr) to Reserve Fund",
          proposed: "$100/mo/lot ($121,200/yr) with unmerged text edits",
          final: "$100/mo/lot ($121,200/yr) as of FY 2024-25 to Water Capital Reserve",
          lean: "$100/mo/lot ($121,200/yr) to Water Capital Reserve (effective Feb 1, 2027)",
        },
      },
      {
        label: "Open operational questions",
        values: {
          original: "Quarterly website report posting; $30k Grant seed; HOA equipment sharing",
          proposed: "3 inline parenthetical Board questions",
          final: "Removes $30k Grant seed/sweep; keeps HOA equipment sharing; semi-annual site posting (Jan 31 / Jul 31)",
          lean: "Removes $30k Grant seed/sweep; keeps HOA equipment sharing; semi-annual site posting (Jan 31 / Jul 31)",
        },
      },
    ],
  },
  {
    id: "retention-and-destruction",
    title: "Retention and Destruction of Records Policy",
    source: "Mary Ann Bryant · Mar 12, 2026",
    category: "companion",
    currentPolicyLabel: null,
    currentPolicyHref: null,
    summary:
      "Sets retention schedules (permanent, 7 years, 3 years, 1 year, and ownership duration), storage standards, and annual purge/shredding responsibilities.",
    reviewFlags: [
      "Companion operational policy supporting CCIOA 38-33.3-317 and the Inspection Policy.",
      "Contains an internal note to Justin in Section 5, a 2-year vs. 7-year contract retention discrepancy between Section 1(l) and Section 2, a 7-year vs. 3-year financial statement discrepancy with the Inspection draft, duplicate \"(o)\" numbering, and encoding glitches.",
    ],
    versions: makeVersions(
      null,
      { label: "2026 Draft (Mar 2026)", shortLabel: "2026 Draft", date: "March 12, 2026" },
    ),
    keyTerms: [
      {
        label: "Contract retention window",
        values: {
          proposed: "Section 1(l) lists 2 years; Section 2 lists 7 years after expiration",
          final: "7 years after expiration (Section 1(l) clarified as 2-year statutory inspection floor)",
          lean: "7 years after expiration; cross-references Inspection Policy instead of duplicating list",
        },
      },
      {
        label: "Annual purge workflow (Section 5)",
        values: {
          proposed: "Inline note asking Justin about Google auto-purge",
          final: "Annual Board/designee review with standardized year-prefixed files (no fixed month)",
          lean: "Annual Board/designee review with standardized year-prefixed files (no fixed month)",
        },
      },
    ],
  },
  {
    id: "records-retention-structure",
    title: "Records Retention Structure: Board and Member Access Only (2026)",
    source: "Mary Ann Bryant · Mar 12, 2026",
    category: "operational",
    currentPolicyLabel: null,
    currentPolicyHref: null,
    summary:
      "Outlines a proposed shared Google Drive folder taxonomy, access permissions, and known vendor/contractor agreements for Board and committee record management.",
    reviewFlags: [
      "Internal operational guide rather than a formal governance policy; should not be published on the public Governance Policies page.",
      "Flags missing written contracts (Ranch Manager, Kern Rucker) and open committee folder/access questions for Board Operations follow-up.",
    ],
    versions: makeVersions(
      null,
      { label: "2026 Draft (Mar 2026)", shortLabel: "2026 Draft", date: "March 12, 2026" },
    ),
    keyTerms: [
      {
        label: "Classification",
        values: {
          proposed: "Labeled \"Proposed governance document\"",
          final: "Reclassified as Internal Board & Recordkeeper Operations Guide (not published)",
          lean: "Concise internal folder map citing Inspection & Retention Policies (effective Feb 1, 2027)",
        },
      },
      {
        label: "Open recordkeeper items",
        values: {
          proposed: "Missing Ranch Manager & Kern Rucker contracts; ACC spreadsheet access",
          final: "[TODO: obtain missing vendor contracts & confirm ACC spreadsheet access]",
          lean: "Tracks missing Ranch Manager & Kern Rucker contracts outside signature line",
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
