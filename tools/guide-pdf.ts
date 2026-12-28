export const GUIDE = "docs/deployment.md";
export const PDF = "docs/deployment.pdf";

/** The guide as a page to print. */
export const guidePage: (text: string, style: string) => string = () => "";

/** The line behind the end of the PDF that names the text it was printed from. */
export const stampOf: (text: string) => string = () => "";
