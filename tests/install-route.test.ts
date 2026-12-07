import { describe, expect, test } from "bun:test";
import install from "../src/routes/install";

describe("GET /install.sh", () => {
  test("serves the install script as a shell script", async () => {
    const res = await install.handle(
      new Request("http://localhost/install.sh"),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/x-shellscript");
    const script = await res.text();
    expect(script.startsWith("#!/bin/sh")).toBe(true);
    // nothing runs before the whole script is downloaded
    expect(script.trimEnd().endsWith('main "$@"')).toBe(true);
  });
});
