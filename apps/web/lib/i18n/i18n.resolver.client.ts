type I18nResources = Record<string, string>;

export async function i18nResolver(
  language: string,
  namespace: string,
): Promise<I18nResources> {
  // Render preview and production from the same bundled translations.
  if (typeof window === 'undefined') {
    const { i18nResolver: bundled } = await import('./i18n.resolver');
    return bundled(language, namespace);
  }
  const baseUrl = window.location.origin;
  const url = new URL(`/locales/${language}/${namespace}.json`, baseUrl);
  const response = await fetch(url.toString());

  if (!response.ok) {
    // Cancel the response body to prevent stalled HTTP response warnings
    await response.body?.cancel();
    throw new Error(
      `Failed to load i18n file: locales/${language}/${namespace}.json`,
    );
  }

  return (await response.json()) as I18nResources;
}
