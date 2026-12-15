/**
 * The one font that every map style here serves, for labels we add ourselves.
 * OpenFreeMap (the default light and dark styles) has only Noto Sans Regular,
 * Bold and Italic and answers 404 for MapLibre's default font
 * ("Open Sans Regular, Arial Unicode MS Regular") and for any list of fonts;
 * CARTO has Noto Sans Regular but not Noto Sans Bold. A label whose font is
 * missing draws nothing, so cluster numbers vanished on the default map.
 */
export const MAP_LABEL_FONT: string[] = ["Noto Sans Regular"];
