import { describe, it, expect, afterAll } from "vitest";
import * as fs from "fs";
import * as path from "path";
import * as ts from "typescript";
import { SeasarJavaParser } from "../src/parser/javaParser";
import {
  SeasarTsGenerator,
  mapJavaTypeToTs,
  extractCustomTypeNames,
  resolveImports,
  ProjectClassInfo
} from "../src/generator/tsGenerator";
import { runConversion } from "../src/cli";

describe("Java Imports Resolution & Standard Library Filtering (Steps 2 & 3)", () => {
  const parser = new SeasarJavaParser();
  const generator = new SeasarTsGenerator();
  const tempBase = path.join(__dirname, "temp-import-stdlib-test");
  const inputDir = path.join(tempBase, "input");
  const outputDir = path.join(tempBase, "output");

  afterAll(() => {
    if (fs.existsSync(tempBase)) {
      fs.rmSync(tempBase, { recursive: true, force: true });
    }
  });

  it("SeasarJavaParser should extract standard, static, and wildcard import statements", () => {
    const javaSource = `
      package com.example.action;

      import java.util.List;
      import java.util.Map;
      import static java.math.RoundingMode.HALF_UP;
      import com.example.entity.*;
      import com.example.logic.BillingHelper;
      import org.apache.commons.lang3.StringUtils;

      public class SampleAction {
          public String execute(Map<String, String> params) {
              return "index.jsp";
          }
      }
    `;

    const ir = parser.parseSource(javaSource, "SampleAction.java");
    expect(ir.imports).toEqual([
      "java.util.List",
      "java.util.Map",
      "java.math.RoundingMode.HALF_UP",
      "com.example.entity.*",
      "com.example.logic.BillingHelper",
      "org.apache.commons.lang3.StringUtils"
    ]);
    expect(ir.methods[0].parameters).toEqual([
      { name: "params", type: "Map<String, String>" }
    ]);
  });

  it("mapJavaTypeToTs and extractCustomTypeNames should map Java stdlib types and unwrap nested generics", () => {
    expect(mapJavaTypeToTs("Map<String, BigDecimal>")).toBe("Record<string, number>");
    expect(mapJavaTypeToTs("Optional<User>")).toBe("User | null");
    expect(mapJavaTypeToTs("ArrayList<LocalDateTime>")).toBe("Date[]");
    expect(mapJavaTypeToTs("HttpServletRequest")).toBe("any");
    expect(mapJavaTypeToTs("byte[]")).toBe("Uint8Array");

    expect(extractCustomTypeNames("Map<String, CustomerModel>")).toEqual(["CustomerModel"]);
    expect(extractCustomTypeNames("Optional<List<OrderItem>>")).toEqual(["OrderItem"]);
    expect(extractCustomTypeNames("HttpServletRequest")).toEqual([]);
  });

  it("resolveImports should resolve project classes accurately and emit TODOs for external libs", () => {
    const knownClasses = new Map<string, ProjectClassInfo>([
      ["CustomerModel", { className: "CustomerModel", packageName: "com.example.entity", layer: "entity" }],
      ["com.example.entity.CustomerModel", { className: "CustomerModel", packageName: "com.example.entity", layer: "entity" }],
      ["BillingHelper", { className: "BillingHelper", packageName: "com.example.logic", layer: "logic" }],
      ["com.example.logic.BillingHelper", { className: "BillingHelper", packageName: "com.example.logic", layer: "logic" }]
    ]);

    const ir = parser.parseSource(`
      package com.example.action;

      import java.util.Map;
      import java.util.Optional;
      import javax.servlet.http.HttpServletRequest;
      import org.seasar.struts.annotation.Execute;
      import org.apache.commons.lang3.StringUtils;
      import com.example.entity.CustomerModel;
      import com.example.logic.BillingHelper;

      public class OrderAction {
          public BillingHelper billingHelper;
          public HttpServletRequest request;

          public String detail(Map<String, CustomerModel> models) {
              return "detail.jsp";
          }
      }
    `, "OrderAction.java");

    const tsCode = generator.generateClassCode(ir, { knownClasses });

    expect(tsCode).toContain(`import { BillingHelper } from "../logic/BillingHelper";`);
    expect(tsCode).toContain(`import { CustomerModel } from "../entity/CustomerModel";`);
    expect(tsCode).toContain(`// TODO: [Seasar2ts] External Java import 'org.apache.commons.lang3.StringUtils'`);
    expect(tsCode).not.toContain(`../entity/Map`);
    expect(tsCode).not.toContain(`../entity/Optional`);
    expect(tsCode).not.toContain(`../entity/HttpServletRequest`);
    expect(tsCode).not.toContain(`../entity/Execute`);
    expect(tsCode).not.toContain(`= new any()`);
    expect(tsCode).toContain(`public request!: any;`);

    const transpileResult = ts.transpileModule(tsCode, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    });
    expect(transpileResult.diagnostics?.length ?? 0).toBe(0);
  });

  it("runConversion should perform 2-pass cross-layer import resolution without suffix guesswork", () => {
    fs.mkdirSync(inputDir, { recursive: true });

    // Entity without "Entity" suffix, identified via package
    fs.writeFileSync(path.join(inputDir, "CustomerModel.java"), `
      package com.example.entity;
      import java.math.BigDecimal;
      import java.time.LocalDateTime;

      public class CustomerModel {
          public int id;
          public BigDecimal balance;
          public LocalDateTime updatedAt;
      }
    `, "utf-8");

    // Logic class without "Service"/"Logic" suffix, identified via package
    fs.writeFileSync(path.join(inputDir, "BillingHelper.java"), `
      package com.example.logic;
      import java.util.Optional;
      import com.example.entity.CustomerModel;

      public class BillingHelper {
          public Optional<CustomerModel> findActive(int id) {
              return null;
          }
      }
    `, "utf-8");

    // Action importing BillingHelper from logic layer
    fs.writeFileSync(path.join(inputDir, "BillingAction.java"), `
      package com.example.action;
      import javax.servlet.http.HttpSession;
      import org.apache.commons.lang3.*;
      import com.example.logic.BillingHelper;
      import com.example.entity.CustomerModel;

      public class BillingAction {
          @Binding
          public BillingHelper helper;
          public HttpSession session;

          public String show(CustomerModel model) {
              return "show.jsp";
          }
      }
    `, "utf-8");

    const summary = runConversion(inputDir, outputDir);
    expect(summary.failedJavaFiles).toBe(0);
    expect(summary.succeededJavaFiles).toBe(3);

    const modelTs = fs.readFileSync(path.join(outputDir, "src", "entity", "CustomerModel.ts"), "utf-8");
    expect(modelTs).toContain("balance!: number;");
    expect(modelTs).toContain("updatedAt!: Date;");
    expect(modelTs).not.toContain("BigDecimal");
    expect(modelTs).not.toContain("LocalDateTime");

    const helperTs = fs.readFileSync(path.join(outputDir, "src", "logic", "BillingHelper.ts"), "utf-8");
    expect(helperTs).toContain(`import { CustomerModel } from "../entity/CustomerModel";`);
    expect(helperTs).toContain(`findActive(id: number): CustomerModel | null`);

    const actionTs = fs.readFileSync(path.join(outputDir, "src", "action", "BillingAction.ts"), "utf-8");
    expect(actionTs).toContain(`import { BillingHelper } from "../logic/BillingHelper";`);
    expect(actionTs).toContain(`import { CustomerModel } from "../entity/CustomerModel";`);
    expect(actionTs).toContain(`External Java wildcard import 'org.apache.commons.lang3.*'`);
    expect(actionTs).toContain(`public session!: any;`);
  });
});

