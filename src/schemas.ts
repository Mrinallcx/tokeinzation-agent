export type FieldType = "text" | "textarea" | "number";

export type FormField = {
  id: string;
  label: string;
  placeholder: string;
  type: FieldType;
  required: boolean;
};

export type AssetType = {
  id: "real-estate" | "artwork" | "invoice";
  name: string;
  description: string;
  summary: string;
};

export const assetTypes: AssetType[] = [
  {
    id: "real-estate",
    name: "Real estate",
    description: "Property address, title document, area, and valuation.",
    summary: "Title, address, area",
  },
  {
    id: "artwork",
    name: "Artwork",
    description: "Title, artist, year, medium, and dimensions.",
    summary: "Title, artist, medium",
  },
  {
    id: "invoice",
    name: "Invoice",
    description: "Issuer, payer, amount, due date, and invoice number.",
    summary: "Amount, payer, due date",
  },
];

export const assetFields: Record<AssetType["id"], FormField[]> = {
  "real-estate": [
    { id: "name", label: "Property name", placeholder: "Jaipur Heritage Villa", type: "text", required: true },
    { id: "address", label: "Address", placeholder: "12 Civil Lines, Jaipur", type: "textarea", required: true },
    { id: "titleId", label: "Title / document ID", placeholder: "RJ-2024-8812", type: "text", required: true },
    { id: "area", label: "Area", placeholder: "2400 sq ft", type: "text", required: true },
    { id: "ownerName", label: "Recorded owner", placeholder: "A. Sharma", type: "text", required: true },
    { id: "valuation", label: "Valuation", placeholder: "INR 2.4 Cr", type: "text", required: false },
  ],
  artwork: [
    { id: "name", label: "Title", placeholder: "Sunset Over Jaipur", type: "text", required: true },
    { id: "artist", label: "Artist", placeholder: "A. Sharma", type: "text", required: true },
    { id: "year", label: "Year", placeholder: "2024", type: "number", required: true },
    { id: "medium", label: "Medium", placeholder: "Oil on canvas", type: "text", required: true },
    { id: "dimensions", label: "Dimensions", placeholder: "36 x 48 in", type: "text", required: false },
    { id: "notes", label: "Notes", placeholder: "Signed lower right", type: "textarea", required: false },
  ],
  invoice: [
    { id: "name", label: "Invoice title", placeholder: "Invoice INV-1042", type: "text", required: true },
    { id: "invoiceNumber", label: "Invoice number", placeholder: "INV-1042", type: "text", required: true },
    { id: "issuer", label: "Issuer", placeholder: "Fidence Labs Pvt Ltd", type: "text", required: true },
    { id: "payer", label: "Payer", placeholder: "Northwind Traders", type: "text", required: true },
    { id: "amount", label: "Amount", placeholder: "12500", type: "text", required: true },
    { id: "currency", label: "Currency", placeholder: "USD", type: "text", required: true },
    { id: "dueDate", label: "Due date", placeholder: "2026-03-15", type: "text", required: true },
  ],
};

export function getAssetType(id: string | undefined): AssetType | undefined {
  return assetTypes.find((type) => type.id === id);
}

export function validateFields(
  assetTypeId: string,
  fields: Record<string, string>
): { ok: true; values: Record<string, string> } | { ok: false; error: string } {
  const asset = getAssetType(assetTypeId);
  if (!asset) {
    return { ok: false, error: `Unknown asset type "${assetTypeId}". Use real-estate, artwork, or invoice.` };
  }

  const values: Record<string, string> = {};
  for (const field of assetFields[asset.id]) {
    const value = (fields[field.id] ?? "").trim();
    if (field.required && !value) {
      return { ok: false, error: `${field.label} is required.` };
    }
    if (value) values[field.id] = value;
  }

  return { ok: true, values };
}
