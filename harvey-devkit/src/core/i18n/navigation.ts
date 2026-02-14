import { redirect as nextRedirect } from 'next/navigation';

export function redirect({
  href,
}: {
  href: string;
  locale?: string;
}) {
  nextRedirect(href);
}
