import { Fragment, jsx as reactJsx, jsxs as reactJsxs } from 'react/jsx-runtime';
import type { JSX as ReactJSX } from 'react';
import { translateProps } from './translate';

export { Fragment };
export type { ReactJSX as JSX };

export const jsx: typeof reactJsx = (type, props, key) =>
  reactJsx(type, translateProps(type, props as Record<string, unknown>), key);
export const jsxs: typeof reactJsxs = (type, props, key) =>
  reactJsxs(type, translateProps(type, props as Record<string, unknown>), key);
