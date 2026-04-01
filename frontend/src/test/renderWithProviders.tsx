import React from "react";
import { render, RenderOptions } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppProvider } from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json";
import { I18nContext, getTranslations } from "../i18n";

interface CustomRenderOptions extends Omit<RenderOptions, "wrapper"> {
  route?: string;
  locale?: "fr" | "en";
}

export function renderWithProviders(
  ui: React.ReactElement,
  options: CustomRenderOptions = {}
) {
  const { route = "/", locale = "en", ...renderOptions } = options;

  const i18nValue = {
    locale,
    t: getTranslations(locale),
    setLocale: () => {},
  };

  function Wrapper({ children }: { children: React.ReactNode }) {
    return (
      <I18nContext.Provider value={i18nValue}>
        <AppProvider i18n={enTranslations as any}>
          <MemoryRouter initialEntries={[route]}>
            {children}
          </MemoryRouter>
        </AppProvider>
      </I18nContext.Provider>
    );
  }

  return {
    ...render(ui, { wrapper: Wrapper, ...renderOptions }),
    i18n: i18nValue,
  };
}
