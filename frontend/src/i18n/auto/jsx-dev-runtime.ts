import { Fragment, jsxDEV as reactJsxDEV } from 'react/jsx-dev-runtime';
import type { JSX as ReactJSX } from 'react';
import { translateProps } from './translate';

export { Fragment };
export type { ReactJSX as JSX };

export const jsxDEV: typeof reactJsxDEV = (type, props, key, isStatic, source, self) =>
  reactJsxDEV(type, translateProps(type, props as Record<string, unknown>), key, isStatic, source, self);
