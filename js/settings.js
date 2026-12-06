/**
 * @typedef {'none' | 'x' | 'y' | 'both'} AxisMode
 * @typedef {'auto' | 'none'} ScrollXMode
 * @typedef {'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'span'} CaptionTag
 *
 * @typedef {Object} TableSettings
 * @property {string} dataUrl
 * @property {string} title
 * @property {AxisMode} headers
 * @property {AxisMode} sticky
 * @property {ScrollXMode} scrollX
 * @property {AxisMode} merge
 * @property {CaptionTag} captionTag
 */

/** @type {Readonly<TableSettings>} */
export const settings = Object.freeze({
	dataUrl: "data/data.tsv",
	title: "",
	headers: "both",
	text: "center",
	sticky: "both",
	scrollX: "auto",
	merge: "both",
	captionTag: "h1",
});
