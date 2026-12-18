import "@testing-library/jest-dom/vitest";
import { setLanguage } from "../src/i18n";

// 試験の文字列は、日本語で確かめる (多言語化の試験は、tests/i18n.test.ts)
setLanguage("ja");
