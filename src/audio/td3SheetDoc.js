// @ts-check
import { bassNoteEvents } from "./MidiExporter";
import { STEPS_PER_MEASURE } from "../core/timeline";
import { toTd3Patterns } from "./td3Sheet";

/**
 * VMU-245: the TD-3 sheet of a document, from the very events `exportTimelineBass`
 * writes (same window, same chain).
 *
 * @param {import("../core/timeline").TimelineDoc} doc
 * @param {{ measures?: number, chain?: import("../core/sections").ChainPlan|null }} [options]
 * @returns {import("./td3Sheet").Td3Pattern[]}
 */
export function td3SheetOfDocument(doc, { measures, chain = null } = {}) {
  const events = bassNoteEvents(doc, { measures, chain });
  const totalSteps = chain && chain.segments.length > 0 ? chain.totalSteps : (measures ?? doc.lengthMeasures) * STEPS_PER_MEASURE;
  return toTd3Patterns(events, { totalSteps });
}
