import "@testing-library/jest-dom/vitest";
import { setLanguage } from "../src/i18n";

// 試験の文字列は、日本語で確かめる (多言語化の試験は、tests/i18n.test.ts)
setLanguage("ja");

// 新しいリリースの確認で, 本物の GitHub に問い合わせない (試験するファイルは, 偽物に差し替える)
globalThis.fetch = () => Promise.reject(new Error("no network in tests"));
