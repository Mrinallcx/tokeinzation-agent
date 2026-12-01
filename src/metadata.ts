import { assetFields, getAssetType, type AssetType } from "./schemas.ts";

export type NftAttribute = {
  trait_type: string;
  value: string;
};

export type NftMetadata = {
  name: string;
  description: string;
  image?: string;
  external_url?: string;
  attributes: NftAttribute[];
};

const DISCLAIMER =
  "Demo record only. This token stores the submitted asset metadata; it is not legal title or a regulated security.";

export function buildMetadata(
  assetTypeId: AssetType["id"],
  fields: Record<string, string>
): NftMetadata {
  const asset = getAssetType(assetTypeId);
  if (!asset) {
    throw new Error(`Unknown asset type: ${assetTypeId}`);
  }

  const attributes: NftAttribute[] = [
    { trait_type: "Asset Type", value: asset.name },
  ];

  for (const field of assetFields[asset.id]) {
    if (field.id === "name") continue;
    const value = fields[field.id];
    if (value) {
      attributes.push({ trait_type: field.label, value });
    }
  }

  return {
    name: fields.name ?? `${asset.name} record`,
    description: `${asset.name} tokenization. ${DISCLAIMER}`,
    attributes,
  };
}
