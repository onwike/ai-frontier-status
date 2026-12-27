/** The moment a page is for, and the time zone of its reader. */
export interface Reader {
  now: Date;
  zone: string;
}

type Form = (at: Date, reader: Reader) => string;

export const timeOf: Form = () => "";
export const dateOf: Form = () => "";
export const dateAndTimeOf: Form = () => "";
export const fullTimeOf: Form = () => "";
export const hourOf: Form = () => "";
export const monthOf: Form = () => "";
export const momentOf: (reader: Reader) => string = () => "";
export const sinceOf: Form = () => "";
export const whenOf: Form = () => "";
export const agoOf: Form = () => "";
