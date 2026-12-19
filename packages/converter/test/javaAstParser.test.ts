import { describe, it, expect } from "vitest";
import * as ts from "typescript";
import { SeasarJavaParser } from "../src/parser/javaParser";
import { SeasarTsGenerator } from "../src/generator/tsGenerator";

describe("SeasarJavaParser AST/CST Accuracy (java-parser)", () => {
  const parser = new SeasarJavaParser();
  const generator = new SeasarTsGenerator();

  it("ignores class/field/method-like text inside comments, string literals, text blocks, and method bodies", () => {
    const javaSource = `
      package com.example.logic;

      import java.util.List;

      /**
       * Service comment mentioning:
       * public class FakeFromDoc { private int fakeField; }
       */
      public class RealService {
          // private String commentedField;
          /* public void commentedMethod() {} */
          private String template = "public class FakeInString { public int nope; }";
          private String block = """
              public interface FakeInTextBlock {
                  void nope();
              }
              """;

          public List<String> process(int count) {
              if (count > 0) {
                  Runnable r = new Runnable() {
                      public void run() {
                          System.out.println("anonymous class method");
                      }
                  };
                  r.run();
              }
              return null;
          }
      }
    `;

    const ir = parser.parseSource(javaSource, "RealService.java");
    expect(ir.className).toBe("RealService");
    expect(ir.layer).toBe("logic");
    expect(ir.fields.map(f => f.name)).toEqual(["template", "block"]);
    expect(ir.methods.map(m => m.name)).toEqual(["process"]);
  });

  it("parses nested generics, arrays (byte[]), multi-declarator fields, varargs, and complex annotations", () => {
    const javaSource = `
      package com.example.dao;

      import java.util.List;
      import java.util.Map;
      import java.util.Optional;

      @SuppressWarnings({"unchecked", "rawtypes"})
      @RequestMapping(value = "/items", method = {RequestMethod.GET, RequestMethod.POST})
      public interface ComplexDao {
          int DEFAULT_LIMIT = 50;

          @Sql(value = "item/search.sql")
          @Transactional
          Map<String, List<Optional<Item>>> search(
              final @Param("filters") Map<String, List<String>> filters,
              byte[] token,
              String... tags
          ) throws Exception;
      }
    `;

    const ir = parser.parseSource(javaSource, "ComplexDao.java");
    expect(ir.className).toBe("ComplexDao");
    expect(ir.isInterface).toBe(true);
    expect(ir.annotations).toEqual(["SuppressWarnings", "RequestMapping"]);
    expect(ir.fields).toEqual([
      {
        name: "DEFAULT_LIMIT",
        type: "int",
        visibility: "public",
        isBinding: false,
        docComment: undefined
      }
    ]);
    expect(ir.methods.length).toBe(1);
    const m = ir.methods[0];
    expect(m.name).toBe("search");
    expect(m.returnType).toBe("Map<String, List<Optional<Item>>>");
    expect(m.sqlFile).toBe("item/search.sql");
    expect(m.isTransactional).toBe(true);
    expect(m.annotations).toEqual(["Sql", "Transactional"]);
    expect(m.parameters).toEqual([
      { name: "filters", type: "Map<String, List<String>>" },
      { name: "token", type: "byte[]" },
      { name: "tags", type: "String[]" }
    ]);
  });

  it("isolates inner classes from outer class members and avoids broken imports for inner types", () => {
    const javaSource = `
      package com.example.logic;

      public class OrderService {
          @Binding
          private OrderDao orderDao;

          public OrderSummary getSummary(int orderId) {
              return null;
          }

          public static class OrderSummary {
              public int orderId;
              public byte[] checksum;

              public String label() {
                  return "";
              }
          }
      }
    `;

    const ir = parser.parseSource(javaSource, "OrderService.java");
    expect(ir.className).toBe("OrderService");
    expect(ir.fields.map(f => f.name)).toEqual(["orderDao"]);
    expect(ir.methods.map(m => m.name)).toEqual(["getSummary"]);
    expect(ir.innerClasses?.length).toBe(1);
    expect(ir.innerClasses?.[0].className).toBe("OrderSummary");
    expect(ir.innerClasses?.[0].fields).toEqual([
      { name: "orderId", type: "int", visibility: "public", isBinding: false, docComment: undefined },
      { name: "checksum", type: "byte[]", visibility: "public", isBinding: false, docComment: undefined }
    ]);
    expect(ir.innerClasses?.[0].methods.map(m => m.name)).toEqual(["label"]);

    const tsCode = generator.generateClassCode(ir);
    expect(tsCode).toContain("export class OrderService {");
    expect(tsCode).toContain("export class OrderSummary {");
    expect(tsCode).toContain("public checksum!: Uint8Array;");
    expect(tsCode).not.toContain('from "../entity/OrderSummary"');

    const transpileResult = ts.transpileModule(tsCode, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    });
    expect(transpileResult.diagnostics?.length ?? 0).toBe(0);
  });

  it("parses Java enum and record declarations cleanly into TypeScript", () => {
    const enumSource = `
      package com.example.entity;

      /** ユーザー権限 */
      public enum UserRole {
          ADMIN,
          MEMBER,
          GUEST;

          public boolean isAdmin() {
              return this == ADMIN;
          }
      }
    `;
    const enumIr = parser.parseSource(enumSource, "UserRole.java");
    expect(enumIr.isEnum).toBe(true);
    expect(enumIr.enumConstants).toEqual(["ADMIN", "MEMBER", "GUEST"]);
    expect(enumIr.docComment).toBe("ユーザー権限");

    const enumTs = generator.generateClassCode(enumIr);
    expect(enumTs).toContain("export enum UserRole {");
    expect(enumTs).toContain('ADMIN = "ADMIN",');
    expect(enumTs).toContain('GUEST = "GUEST",');

    const recordSource = `
      package com.example.dto;

      /** 検索レスポンスDTO */
      public record SearchResultDto(int total, byte[] payload, String... tags) {
          public boolean hasItems() {
              return total > 0;
          }
      }
    `;
    const recordIr = parser.parseSource(recordSource, "SearchResultDto.java");
    expect(recordIr.isRecord).toBe(true);
    expect(recordIr.layer).toBe("dto");
    expect(recordIr.fields).toEqual([
      { name: "total", type: "int", visibility: "public", isBinding: false, docComment: undefined },
      { name: "payload", type: "byte[]", visibility: "public", isBinding: false, docComment: undefined },
      { name: "tags", type: "String[]", visibility: "public", isBinding: false, docComment: undefined }
    ]);

    const recordTs = generator.generateClassCode(recordIr);
    expect(recordTs).toContain("export class SearchResultDto {");
    expect(recordTs).toContain("total!: number;");
    expect(recordTs).toContain("payload!: Uint8Array;");
    expect(recordTs).toContain("tags!: string[];");
  });

  it("handles multiple declarators on a single field line including trailing array dims", () => {
    const javaSource = `
      package com.example.entity;

      public class MatrixBean {
          public byte[] header, rows[];
      }
    `;

    const ir = parser.parseSource(javaSource, "MatrixBean.java");
    expect(ir.fields).toEqual([
      { name: "header", type: "byte[]", visibility: "public", isBinding: false, docComment: undefined },
      { name: "rows", type: "byte[][]", visibility: "public", isBinding: false, docComment: undefined }
    ]);
  });
});
