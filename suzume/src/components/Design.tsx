import { FluentProvider, webDarkTheme, webLightTheme } from "@fluentui/react-components";
import type { ReactNode } from "react";
import { useStore } from "../store";

const themes = {
  light: webLightTheme,
  dark: webDarkTheme,
};

export function ConsoleTheme({ children }: { children: ReactNode }) {
  const { theme } = useStore();
  return (
    <FluentProvider theme={{
      ...themes[theme],
      fontFamilyBase: "var(--pc-body)",
      colorNeutralForeground1: "var(--pc-text)",
      colorNeutralBackground1: "var(--pc-surface-1)",
      colorBrandBackground: "var(--pc-accent)",
      colorBrandBackgroundHover: "var(--pc-accent-hover)",
      colorBrandBackgroundPressed: "var(--pc-accent-text)",
      colorNeutralForegroundOnBrand: "var(--pc-on-accent)",
      colorCompoundBrandStroke: "var(--pc-accent)",
      colorStrokeFocus2: "var(--pc-focus-ring)",
    }}>{children}</FluentProvider>
  );
}

export function Sparrow() {
  return <svg className="sparrow" aria-hidden="true" viewBox="0 0 40 36">
    <path fill="#189b94" d="M2 2 26 12 19 25Z"/>
    <path fill="#54c9ba" d="M2 2 20 17 26 12Z"/>
    <path fill="#0c6867" d="M1 32 20 17 34 11 25 27Z"/>
    <path fill="#15958c" d="M20 17 29 6 34 11 25 27Z"/>
    <path fill="#09484e" d="m29 6 10 6-8 1Z"/>
    <path fill="#35b9aa" d="M1 32 19 24 25 27Z"/>
  </svg>;
}
