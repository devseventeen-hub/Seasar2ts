import { describe, it, expect, afterAll } from "vitest";
import * as fs from "fs";
import * as path from "path";
import { runConversion, generateErrorStub } from "../src/cli";

describe("Converter Error Handling & Fallback Stub Generation (Step 1)", () => {
  const tempBase = path.join(__dirname, "temp-error-handling-test");
  const inputDir = path.join(tempBase, "input");
  const outputDir = path.join(tempBase, "output");

  afterAll(() => {
    if (fs.existsSync(tempBase)) {
      fs.rmSync(tempBase, { recursive: true, force: true });
    }
  });

  it("generateErrorStub should format English comments, error reason, stub class, and original source", () => {
    const rawJava = `package com.example.broken;
public class BrokenComponent {
    /* multiline comment */
    public void brokenMethod() {
        invalid syntax here!
    }
}`;

    const stub = generateErrorStub("BrokenComponent", "Syntax error at line 5", rawJava);

    expect(stub).toContain("[CONVERSION FAILED]");
    expect(stub).toContain("Failure Reason:");
    expect(stub).toContain("Syntax error at line 5");
    expect(stub).toContain("export class BrokenComponent {");
    expect(stub).toContain("=== ORIGINAL JAVA SOURCE PRESERVED FOR PORTING ===");
    expect(stub).toContain("invalid syntax here!");
    // Ensure comment delimiters are escaped
    expect(stub).not.toContain("/* multiline comment */");
    expect(stub).toContain("/* multiline comment * /");
  });

  it("runConversion should continue on error by default and generate fallback stub for broken file", () => {
    fs.mkdirSync(inputDir, { recursive: true });

    // 1. Valid Java file
    const validJava = `package com.example.logic;
public class GoodService {
    public String execute() {
        return "success";
    }
}`;
    fs.writeFileSync(path.join(inputDir, "GoodService.java"), validJava, "utf-8");

    // 2. Malformed Java file that triggers parser/generator error
    // Note: A file with missing class or malformed structure
    const brokenJava = `package com.example.broken;
// Malformed code without valid class declaration
public broken class WithoutName {`;
    fs.writeFileSync(path.join(inputDir, "BrokenClass.java"), brokenJava, "utf-8");

    // Run conversion
    const summary = runConversion(inputDir, outputDir);

    expect(summary.totalJavaFiles).toBe(2);
    expect(summary.succeededJavaFiles).toBe(1);
    expect(summary.failedJavaFiles).toBe(1);
    expect(summary.errors.length).toBe(1);
    expect(summary.errors[0].className).toBe("BrokenClass");

    // Verify valid file was converted
    expect(fs.existsSync(path.join(outputDir, "src", "logic", "GoodService.ts"))).toBe(true);

    // Verify fallback stub was generated for broken file
    const stubPath = path.join(outputDir, "src", "logic", "BrokenClass.ts");
    expect(fs.existsSync(stubPath)).toBe(true);

    const stubContent = fs.readFileSync(stubPath, "utf-8");
    expect(stubContent).toContain("[CONVERSION FAILED]");
    expect(stubContent).toContain("export class BrokenClass");
    expect(stubContent).toContain("=== ORIGINAL JAVA SOURCE PRESERVED FOR PORTING ===");
    expect(stubContent).toContain("public broken class WithoutName");
  });

  it("runConversion should throw immediately in failFast mode", () => {
    expect(() => {
      runConversion(inputDir, path.join(tempBase, "output-failfast"), { failFast: true });
    }).toThrow(/Fail-fast triggered/);
  });
});

