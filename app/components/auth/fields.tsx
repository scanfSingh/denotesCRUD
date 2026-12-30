import type { ReactNode } from "react";

export const isEmailAddress = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

export const fieldClass = (invalid = false) =>
  `appearance-none relative block w-full px-4 py-3 border placeholder-gray-500 text-gray-900 dark:text-white bg-white dark:bg-gray-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all sm:text-sm ${
    invalid ? "border-red-500 dark:border-red-500" : "border-gray-300 dark:border-gray-600"
  }`;

/** Field style of the reset pages. */
export const plainFieldClass = (invalid = false) =>
  `appearance-none relative block w-full px-3 py-2 border placeholder-gray-500 text-gray-900 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 focus:z-10 sm:text-sm dark:bg-gray-700 dark:text-white dark:placeholder-gray-400 ${
    invalid ? "border-red-500 dark:border-red-500" : "border-gray-300 dark:border-gray-600"
  }`;

export const ADDRESS_HINT = "Type your address exactly as you signed up";

export const LABEL = "block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1";

export function FieldHint({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="mt-1 text-xs text-gray-600 dark:text-gray-400">
      {children}
    </p>
  );
}

export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return (
    <p id={id} className="mt-1 text-sm text-red-700 dark:text-red-400 flex items-center gap-1">
      <svg aria-hidden="true" className="w-4 h-4 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
        <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
      </svg>
      {children}
    </p>
  );
}
