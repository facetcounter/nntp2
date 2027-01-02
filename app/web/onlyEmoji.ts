/**
 * Whether `text` is one, two or three emoji and nothing else, white space
 * aside. Each counts as a person sees it: a flag, a family or a hand with a
 * skin tone is one. A sign that shows as text, such as © or a digit, is none.
 */
export const onlyEmoji = (text: string): boolean => /^\s*(?:\p{RGI_Emoji}\s*){1,3}$/v.test(text);
