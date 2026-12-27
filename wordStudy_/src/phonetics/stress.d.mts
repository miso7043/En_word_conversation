export type PhoneticPart = { text: string; stressed: boolean };
export function phoneticParts(text: string): PhoneticPart[];
