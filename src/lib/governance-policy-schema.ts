import { z } from "zod";

export const PolicyListStyleSchema = z.enum([
  "decimal",
  "lower-alpha",
  "paren-decimal",
  "upper-alpha",
  "bullet",
  "none",
]);

export type PolicyListStyle = z.infer<typeof PolicyListStyleSchema>;

export const PolicyReferenceLinkSchema = z.object({
  label: z.string().min(1),
  href: z
    .string()
    .min(1)
    .refine(
      (value) => value.startsWith("/") || /^https?:\/\//.test(value),
      "Reference href must be an internal path or http(s) URL",
    ),
});

export type PolicyReferenceLink = z.infer<typeof PolicyReferenceLinkSchema>;

export const PolicyClauseNoteSchema = z.object({
  title: z.string().min(1).optional(),
  body: z.string().min(1),
  excerpt: z.string().min(1).optional(),
  citations: z.array(z.string().min(1)).optional(),
  links: z.array(PolicyReferenceLinkSchema).optional(),
});

export type PolicyClauseNote = z.infer<typeof PolicyClauseNoteSchema>;

export interface PolicyClause {
  id: string;
  heading?: string;
  text?: string;
  listStyle?: PolicyListStyle;
  notes?: PolicyClauseNote[];
  children?: PolicyClause[];
}

export const PolicyClauseSchema: z.ZodType<PolicyClause> = z.lazy(() =>
  z.object({
    id: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Clause id must be kebab-case"),
    heading: z.string().min(1).optional(),
    text: z.string().min(1).optional(),
    listStyle: PolicyListStyleSchema.optional(),
    notes: z.array(PolicyClauseNoteSchema).optional(),
    children: z.array(PolicyClauseSchema).optional(),
  }),
);

export const StructuredPolicyDocumentSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  effectiveDate: z.string().min(1),
  authority: z.string().min(1).optional(),
  intro: z.array(z.string().min(1)).optional(),
  sectionListStyle: PolicyListStyleSchema.optional(),
  sections: z.array(PolicyClauseSchema).min(1),
  footer: z.array(z.string().min(1)).optional(),
});

export type StructuredPolicyDocument = z.infer<
  typeof StructuredPolicyDocumentSchema
>;

export type RenderedBlockKind =
  | "title"
  | "meta"
  | "intro"
  | "clause"
  | "bullet"
  | "footer"
  | "signature";

export interface RenderedPolicyBlock {
  index: number;
  clauseId: string;
  depth: number;
  kind: RenderedBlockKind;
  marker: string | null;
  heading: string | null;
  body: string;
  plainText: string;
  notes: PolicyClauseNote[];
}

const DEFAULT_STYLES_BY_DEPTH: readonly PolicyListStyle[] = [
  "decimal",
  "lower-alpha",
  "paren-decimal",
  "upper-alpha",
];

function getDefaultStyleForDepth(depth: number): PolicyListStyle {
  return DEFAULT_STYLES_BY_DEPTH[
    Math.min(depth, DEFAULT_STYLES_BY_DEPTH.length - 1)
  ];
}

function normalizeInlineText(value: string): string {
  return value.replace(/\s*\r?\n\s*/g, " ").trim();
}

/**
 * Formats an outline or bullet marker for a clause based on list style and index.
 */
export function formatClauseMarker(
  style: PolicyListStyle,
  index: number,
): string | null {
  switch (style) {
    case "decimal":
      return `${index + 1}.`;
    case "lower-alpha":
      return `(${String.fromCharCode(97 + (index % 26))})`;
    case "paren-decimal":
      return `(${index + 1})`;
    case "upper-alpha":
      return `(${String.fromCharCode(65 + (index % 26))})`;
    case "bullet":
      return "-";
    case "none":
      return null;
  }
}

/**
 * Flattens a structured policy JSON tree into indexed visual and diffable blocks.
 */
export function flattenStructuredPolicy(
  doc: StructuredPolicyDocument,
): RenderedPolicyBlock[] {
  const blocks: RenderedPolicyBlock[] = [];

  const pushBlock = (
    block: Omit<RenderedPolicyBlock, "index">,
  ): void => {
    blocks.push({
      ...block,
      index: blocks.length,
    });
  };

  const title = normalizeInlineText(doc.title);
  pushBlock({
    clauseId: "header.title",
    depth: 0,
    kind: "title",
    marker: null,
    heading: null,
    body: title,
    plainText: title,
    notes: [],
  });

  if (doc.authority) {
    const authority = normalizeInlineText(doc.authority);
    pushBlock({
      clauseId: "header.authority",
      depth: 0,
      kind: "meta",
      marker: null,
      heading: "AUTHORITY:",
      body: authority,
      plainText: `AUTHORITY: ${authority}`,
      notes: [],
    });
  }

  const effectiveDate = normalizeInlineText(doc.effectiveDate);
  pushBlock({
    clauseId: "header.effective-date",
    depth: 0,
    kind: "meta",
    marker: null,
    heading: "EFFECTIVE DATE:",
    body: effectiveDate,
    plainText: `EFFECTIVE DATE: ${effectiveDate}`,
    notes: [],
  });

  for (const [introIdx, item] of (doc.intro ?? []).entries()) {
    const text = normalizeInlineText(item);
    pushBlock({
      clauseId: `intro.${introIdx + 1}`,
      depth: 0,
      kind: "intro",
      marker: null,
      heading: null,
      body: text,
      plainText: text,
      notes: [],
    });
  }

  const walkClauses = (
    clauses: readonly PolicyClause[],
    depth: number,
    style: PolicyListStyle,
    parentId: string | null,
  ): void => {
    for (const [idx, clause] of clauses.entries()) {
      const clauseId = parentId ? `${parentId}.${clause.id}` : clause.id;
      const marker = formatClauseMarker(style, idx);
      const heading = clause.heading
        ? normalizeInlineText(clause.heading)
        : null;
      const body = clause.text ? normalizeInlineText(clause.text) : "";
      const plainParts = [marker, heading, body].filter(
        (part): part is string => Boolean(part && part.length > 0),
      );
      const plainText = plainParts.join(" ");

      if (plainText.length > 0) {
        pushBlock({
          clauseId,
          depth,
          kind: style === "bullet" ? "bullet" : "clause",
          marker,
          heading,
          body,
          plainText,
          notes: clause.notes ?? [],
        });
      }

      if (clause.children && clause.children.length > 0) {
        const childStyle =
          clause.listStyle ?? getDefaultStyleForDepth(depth + 1);
        walkClauses(clause.children, depth + 1, childStyle, clauseId);
      }
    }
  };

  walkClauses(
    doc.sections,
    0,
    doc.sectionListStyle ?? "decimal",
    null,
  );

  for (const [footerIdx, item] of (doc.footer ?? []).entries()) {
    const text = normalizeInlineText(item);
    pushBlock({
      clauseId: `footer.${footerIdx + 1}`,
      depth: 0,
      kind: "footer",
      marker: null,
      heading: null,
      body: text,
      plainText: text,
      notes: [],
    });
  }

  pushBlock({
    clauseId: "footer.signature",
    depth: 0,
    kind: "signature",
    marker: null,
    heading: null,
    body: "Adopted by the Board of Directors of Falls Creek Ranch Association, Inc.",
    plainText:
      "Adopted by the Board of Directors of Falls Creek Ranch Association, Inc. on ____________________. President: ______________________________ Date: ________________",
    notes: [],
  });

  return blocks;
}

/**
 * Renders a structured policy document to double-newline-delimited plain text
 * matching the exact block sequence of `flattenStructuredPolicy`.
 */
export function renderStructuredPolicyToText(
  doc: StructuredPolicyDocument,
): string {
  return flattenStructuredPolicy(doc)
    .map((block) => block.plainText)
    .join("\n\n");
}
