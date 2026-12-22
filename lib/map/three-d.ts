import type { StyleSpecification } from "maplibre-gl";

/**
 * Open elevation tiles (Mapzen / Tilezen "Terrain Tiles", AWS Open Data):
 * no key, no account. The browser loads them only while the relief is on.
 */
export const RELIEF_HOST = "https://elevation-tiles-prod.s3.amazonaws.com";
export const RELIEF_TILES = `${RELIEF_HOST}/terrarium/{z}/{x}/{y}.png`;
/** About 25 m a pixel in Europe; closer levels only cost data. */
export const RELIEF_MAX_ZOOM = 12;
export const RELIEF_CREDIT_URL =
  "https://github.com/tilezen/joerd/blob/master/docs/attribution.md";

/** Buildings grow out of the ground between these zooms. */
export const BUILDINGS_MIN_ZOOM = 14;
/** Flatter than this nobody sees the height, so it is not drawn. */
export const BUILDINGS_MIN_PITCH = 10;

/** Where the style keeps its buildings, and which 3D layers it already has. */
export function buildingSource(style: Pick<StyleSpecification, "layers">): {
  source: string;
  sourceLayer: string;
} | null {
  for (const layer of style.layers) {
    if (
      "source-layer" in layer &&
      layer["source-layer"] === "building" &&
      typeof layer.source === "string"
    ) {
      return { source: layer.source, sourceLayer: "building" };
    }
  }
  return null;
}

/** The style's own extruded layers (liberty has one); ours replaces them. */
export function ownExtrusions(style: Pick<StyleSpecification, "layers">, ours: string): string[] {
  return style.layers
    .filter((layer) => layer.type === "fill-extrusion" && layer.id !== ours)
    .map((layer) => layer.id);
}

/** The first layer of a type, to draw below it; undefined draws on top. */
export function firstLayerOf(
  style: Pick<StyleSpecification, "layers">,
  type: "symbol" | "line"
): string | undefined {
  return style.layers.find((layer) => layer.type === type)?.id;
}
