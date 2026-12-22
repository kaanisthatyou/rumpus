import { defaultUrlTransform } from 'react-markdown';

export const isFile = (url: string): boolean => /^file:\/\//i.test(url);
export const isWeb = (url: string): boolean => /^https?:\/\//i.test(url);

/** The addresses a message may link to: react-markdown's own safe ones, and files (the main process opens those). */
export const linkUrl = (url: string): string => (isFile(url) ? url : defaultUrlTransform(url));
