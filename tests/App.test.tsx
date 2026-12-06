import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/TerminalView", () => ({
  default: () => <div data-testid="terminal-view" />,
}));

import App from "@/App";

describe("App", () => {
  it("端末を表示する", () => {
    render(<App />);
    expect(screen.getByTestId("terminal-view")).toBeInTheDocument();
  });
});
