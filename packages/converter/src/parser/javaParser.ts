import * as fs from "fs";
import { execSync } from "child_process";
import { parse as parseJavaCst, IToken, CstNode } from "java-parser";
import { SeasarClassIR, ComponentLayer, SeasarFieldIR, SeasarMethodIR } from "../ir/seasarIR";

export interface ParseOptions {
  jarPath?: string;
}

/**
 * JavaDoc コメント文字列（/** ... *\/）をクリーンなテキストに整形する
 */
export function cleanDocComment(raw?: string): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw
    .replace(/^\/\*\*|\*\/$/g, "")
    .split("\n")
    .map(line => line.replace(/^\s*\*\s?/, "").trim())
    .filter((line, i, arr) => !(i === 0 && line === "") && !(i === arr.length - 1 && line === ""))
    .join("\n")
    .trim();
  return cleaned || undefined;
}

interface CstParseContext {
  source: string;
  filePath: string;
  packageName: string;
  imports: string[];
  comments: IToken[];
}

/**
 * Java ソースコードから SeasarClassIR を抽出するパーサー
 * JavaParser CLI (JAR) が指定/存在する場合はそれを実行し、
 * なければ同梱の TypeScript/JavaScript 製 Java CST パーサー (java-parser) で構文解析を行う
 */
export class SeasarJavaParser {
  private jarPath?: string;

  constructor(options?: ParseOptions) {
    this.jarPath = options?.jarPath;
  }

  /**
   * Java ファイル単体を解析して SeasarClassIR を返す
   */
  parseFile(filePath: string): SeasarClassIR {
    const code = fs.readFileSync(filePath, "utf-8");
    return this.parseSource(code, filePath);
  }

  /**
   * Java ソースコード文字列を解析して SeasarClassIR を構築する
   */
  parseSource(source: string, filePath: string = "Unknown.java"): SeasarClassIR {
    // 外部 JAR が利用可能な場合は JavaParser CLI を実行
    if (this.jarPath && fs.existsSync(this.jarPath)) {
      try {
        const output = execSync(`java -jar "${this.jarPath}" "${filePath}"`, {
          encoding: "utf-8",
          stdio: ["pipe", "pipe", "ignore"]
        });
        const res = JSON.parse(output);
        if (!res.imports) {
          res.imports = this.extractImportsOnly(source);
        }
        return res;
      } catch (e) {
        console.warn(`[SeasarJavaParser] JavaParser CLI failed, falling back to builtin parser:`, e);
      }
    }

    return this.parseWithCstAnalyzer(source, filePath);
  }

  private extractImportsOnly(source: string): string[] {
    try {
      const cst: any = parseJavaCst(source);
      const ord = cst?.children?.ordinaryCompilationUnit?.[0]?.children;
      return this.extractImportsFromCst(ord, source);
    } catch {
      return [];
    }
  }

  /**
   * java-parser CST を用いた高精度な Java 構文解析
   */
  private parseWithCstAnalyzer(source: string, filePath: string): SeasarClassIR {
    let cst: any;
    try {
      cst = parseJavaCst(source);
    } catch (err: any) {
      const concise = this.formatJavaParserError(err?.message || String(err));
      throw new Error(`Failed to parse ${filePath}: ${concise}`);
    }

    const ord = cst?.children?.ordinaryCompilationUnit?.[0]?.children;
    if (!ord) {
      throw new Error(`Failed to parse ${filePath}: No valid compilation unit found`);
    }

    const packageName = this.extractPackageName(ord, source);
    const imports = this.extractImportsFromCst(ord, source);
    const comments: IToken[] = Array.isArray(cst.comments) ? cst.comments : [];

    const typeDecls: any[] = ord.typeDeclaration || [];
    if (typeDecls.length === 0) {
      throw new Error(`Failed to parse ${filePath}: No valid class or interface declaration found`);
    }

    const ctx: CstParseContext = {
      source,
      filePath,
      packageName,
      imports,
      comments
    };

    // public なトップレベル宣言を優先し、なければ先頭の宣言を採用
    const parsedTopTypes: SeasarClassIR[] = [];
    let primaryPublicIndex = -1;

    for (const td of typeDecls) {
      const tdChildren = td.children || {};
      const classDecl = tdChildren.classDeclaration?.[0];
      const ifaceDecl = tdChildren.interfaceDeclaration?.[0];

      if (classDecl) {
        const isPublic = this.hasPublicModifier(classDecl.children?.classModifier);
        const ir = this.extractClassDeclaration(classDecl, ctx, true);
        if (ir) {
          if (isPublic && primaryPublicIndex === -1) primaryPublicIndex = parsedTopTypes.length;
          parsedTopTypes.push(ir);
        }
      } else if (ifaceDecl) {
        const isPublic = this.hasPublicModifier(ifaceDecl.children?.interfaceModifier);
        const ir = this.extractInterfaceDeclaration(ifaceDecl, ctx, true);
        if (ir) {
          if (isPublic && primaryPublicIndex === -1) primaryPublicIndex = parsedTopTypes.length;
          parsedTopTypes.push(ir);
        }
      }
    }

    if (parsedTopTypes.length === 0) {
      throw new Error(`Failed to parse ${filePath}: No valid class or interface declaration found`);
    }

    const primary = parsedTopTypes[primaryPublicIndex !== -1 ? primaryPublicIndex : 0];
    return primary;
  }

  private extractPackageName(ord: any, source: string): string {
    const pkgNode = ord.packageDeclaration?.[0];
    if (!pkgNode?.children?.Identifier) return "";
    return pkgNode.children.Identifier.map((t: IToken) => t.image).join(".");
  }

  private extractImportsFromCst(ord: any, source: string): string[] {
    const imports: string[] = [];
    const importNodes: any[] = ord?.importDeclaration || [];
    for (const imp of importNodes) {
      const c = imp.children || {};
      const pkgOrType = c.packageOrTypeName?.[0];
      if (!pkgOrType) continue;
      const base = this.sliceNode(pkgOrType, source).replace(/\s+/g, "");
      if (c.Star) {
        imports.push(`${base}.*`);
      } else {
        imports.push(base);
      }
    }
    return imports;
  }

  private extractClassDeclaration(
    classDecl: any,
    ctx: CstParseContext,
    includeFileContext: boolean
  ): SeasarClassIR | null {
    const children = classDecl.children || {};
    const { annotations } = this.extractModifiersAndAnnotations(children.classModifier, ctx.source);
    const docComment = this.findLeadingDocComment(ctx.comments, classDecl.location?.startOffset, ctx.source);

    if (children.normalClassDeclaration?.[0]) {
      const norm = children.normalClassDeclaration[0].children;
      const className = this.extractTypeIdentifier(norm.typeIdentifier?.[0]);
      if (!className) return null;

      const layer = this.determineLayer(className, ctx.packageName);
      const bodyDecls: any[] = norm.classBody?.[0]?.children?.classBodyDeclaration || [];
      const { fields, methods, innerClasses } = this.extractClassBodyMembers(bodyDecls, className, layer, ctx);

      return this.buildClassIr({
        ctx,
        className,
        isInterface: false,
        layer,
        annotations,
        fields,
        methods,
        innerClasses,
        docComment,
        includeFileContext
      });
    }

    if (children.enumDeclaration?.[0]) {
      const enumDecl = children.enumDeclaration[0].children;
      const className = this.extractTypeIdentifier(enumDecl.typeIdentifier?.[0]);
      if (!className) return null;

      const layer = this.determineLayer(className, ctx.packageName);
      const enumBody = enumDecl.enumBody?.[0]?.children || {};
      const enumConsts: string[] = (enumBody.enumConstantList?.[0]?.children?.enumConstant || [])
        .map((c: any) => c.children?.Identifier?.[0]?.image)
        .filter((n: any): n is string => typeof n === "string");

      const bodyDecls: any[] = enumBody.enumBodyDeclarations?.[0]?.children?.classBodyDeclaration || [];
      const { fields, methods, innerClasses } = this.extractClassBodyMembers(bodyDecls, className, layer, ctx);

      return this.buildClassIr({
        ctx,
        className,
        isInterface: false,
        isEnum: true,
        enumConstants: enumConsts,
        layer,
        annotations,
        fields,
        methods,
        innerClasses,
        docComment,
        includeFileContext
      });
    }

    if (children.recordDeclaration?.[0]) {
      const recDecl = children.recordDeclaration[0].children;
      const className = this.extractTypeIdentifier(recDecl.typeIdentifier?.[0]);
      if (!className) return null;

      const layer = this.determineLayer(className, ctx.packageName);
      const recordFields = this.extractRecordComponents(recDecl.recordHeader?.[0], ctx);
      const recBodyDecls: any[] = (recDecl.recordBody?.[0]?.children?.recordBodyDeclaration || [])
        .flatMap((rb: any) => rb.children?.classBodyDeclaration || []);
      const { fields: bodyFields, methods, innerClasses } = this.extractClassBodyMembers(
        recBodyDecls,
        className,
        layer,
        ctx
      );

      return this.buildClassIr({
        ctx,
        className,
        isInterface: false,
        isRecord: true,
        layer,
        annotations,
        fields: [...recordFields, ...bodyFields],
        methods,
        innerClasses,
        docComment,
        includeFileContext
      });
    }

    return null;
  }

  private extractInterfaceDeclaration(
    ifaceDecl: any,
    ctx: CstParseContext,
    includeFileContext: boolean
  ): SeasarClassIR | null {
    const children = ifaceDecl.children || {};
    const { annotations } = this.extractModifiersAndAnnotations(children.interfaceModifier, ctx.source);
    const docComment = this.findLeadingDocComment(ctx.comments, ifaceDecl.location?.startOffset, ctx.source);

    if (children.normalInterfaceDeclaration?.[0]) {
      const norm = children.normalInterfaceDeclaration[0].children;
      const className = this.extractTypeIdentifier(norm.typeIdentifier?.[0]);
      if (!className) return null;

      const layer = this.determineLayer(className, ctx.packageName);
      const members: any[] = norm.interfaceBody?.[0]?.children?.interfaceMemberDeclaration || [];

      const fields: SeasarFieldIR[] = [];
      const methods: SeasarMethodIR[] = [];
      const innerClasses: SeasarClassIR[] = [];

      for (const m of members) {
        const mc = m.children || {};
        if (mc.constantDeclaration?.[0]) {
          fields.push(...this.extractConstantDeclaration(mc.constantDeclaration[0], ctx));
        } else if (mc.interfaceMethodDeclaration?.[0]) {
          const methodIr = this.extractMethodDeclaration(
            mc.interfaceMethodDeclaration[0],
            "interfaceMethodModifier",
            className,
            layer,
            ctx
          );
          if (methodIr) methods.push(methodIr);
        } else if (mc.classDeclaration?.[0]) {
          const inner = this.extractClassDeclaration(mc.classDeclaration[0], ctx, false);
          if (inner) innerClasses.push(inner);
        } else if (mc.interfaceDeclaration?.[0]) {
          const inner = this.extractInterfaceDeclaration(mc.interfaceDeclaration[0], ctx, false);
          if (inner) innerClasses.push(inner);
        }
      }

      return this.buildClassIr({
        ctx,
        className,
        isInterface: true,
        layer,
        annotations,
        fields,
        methods,
        innerClasses,
        docComment,
        includeFileContext
      });
    }

    if (children.annotationInterfaceDeclaration?.[0]) {
      const annIface = children.annotationInterfaceDeclaration[0].children;
      const className = this.extractTypeIdentifier(annIface.typeIdentifier?.[0]);
      if (!className) return null;

      const layer = this.determineLayer(className, ctx.packageName);
      return this.buildClassIr({
        ctx,
        className,
        isInterface: true,
        layer,
        annotations,
        fields: [],
        methods: [],
        innerClasses: [],
        docComment,
        includeFileContext
      });
    }

    return null;
  }

  private buildClassIr(args: {
    ctx: CstParseContext;
    className: string;
    isInterface: boolean;
    isEnum?: boolean;
    isRecord?: boolean;
    enumConstants?: string[];
    layer: ComponentLayer;
    annotations: string[];
    fields: SeasarFieldIR[];
    methods: SeasarMethodIR[];
    innerClasses: SeasarClassIR[];
    docComment?: string;
    includeFileContext: boolean;
  }): SeasarClassIR {
    const ir: SeasarClassIR = {
      packageName: args.ctx.packageName,
      className: args.className,
      isInterface: args.isInterface,
      layer: args.layer,
      annotations: args.annotations,
      fields: args.fields,
      methods: args.methods,
      docComment: args.docComment,
      imports: args.includeFileContext ? args.ctx.imports : undefined,
      sourceFilePath: args.includeFileContext ? args.ctx.filePath : undefined
    };

    if (args.isEnum) {
      ir.isEnum = true;
      ir.enumConstants = args.enumConstants || [];
    }
    if (args.isRecord) {
      ir.isRecord = true;
    }
    if (args.innerClasses.length > 0) {
      ir.innerClasses = args.innerClasses;
    }

    return ir;
  }

  private extractClassBodyMembers(
    bodyDecls: any[],
    ownerClassName: string,
    ownerLayer: ComponentLayer,
    ctx: CstParseContext
  ): { fields: SeasarFieldIR[]; methods: SeasarMethodIR[]; innerClasses: SeasarClassIR[] } {
    const fields: SeasarFieldIR[] = [];
    const methods: SeasarMethodIR[] = [];
    const innerClasses: SeasarClassIR[] = [];

    for (const decl of bodyDecls) {
      const member = decl.children?.classMemberDeclaration?.[0]?.children;
      if (!member) continue;

      if (member.fieldDeclaration?.[0]) {
        fields.push(...this.extractFieldDeclaration(member.fieldDeclaration[0], ctx));
      } else if (member.methodDeclaration?.[0]) {
        const methodIr = this.extractMethodDeclaration(
          member.methodDeclaration[0],
          "methodModifier",
          ownerClassName,
          ownerLayer,
          ctx
        );
        if (methodIr) methods.push(methodIr);
      } else if (member.classDeclaration?.[0]) {
        const inner = this.extractClassDeclaration(member.classDeclaration[0], ctx, false);
        if (inner) innerClasses.push(inner);
      } else if (member.interfaceDeclaration?.[0]) {
        const inner = this.extractInterfaceDeclaration(member.interfaceDeclaration[0], ctx, false);
        if (inner) innerClasses.push(inner);
      }
    }

    return { fields, methods, innerClasses };
  }

  private extractRecordComponents(recordHeader: any, ctx: CstParseContext): SeasarFieldIR[] {
    if (!recordHeader) return [];
    const comps: any[] = recordHeader.children?.recordComponentList?.[0]?.children?.recordComponent || [];
    const fields: SeasarFieldIR[] = [];

    for (const rc of comps) {
      const c = rc.children || {};
      const baseType = this.extractTypeText(c.unannType?.[0], ctx.source);
      if (!baseType) continue;

      let name = "";
      let type = baseType;
      if (c.Identifier?.[0]) {
        name = c.Identifier[0].image;
      } else if (c.variableArityRecordComponent?.[0]) {
        const varComp = c.variableArityRecordComponent[0].children || {};
        name = varComp.Identifier?.[0]?.image || "";
        type = `${baseType}[]`;
      }
      if (!name) continue;

      const docComment = this.findLeadingDocComment(ctx.comments, rc.location?.startOffset, ctx.source);
      fields.push({
        name,
        type,
        visibility: "public",
        isBinding: false,
        docComment
      });
    }

    return fields;
  }

  private extractFieldDeclaration(fieldNode: any, ctx: CstParseContext): SeasarFieldIR[] {
    return this.extractFieldLikeDeclaration(fieldNode, "fieldModifier", "public", ctx);
  }

  private extractConstantDeclaration(constNode: any, ctx: CstParseContext): SeasarFieldIR[] {
    return this.extractFieldLikeDeclaration(constNode, "constantModifier", "public", ctx);
  }

  private extractFieldLikeDeclaration(
    declNode: any,
    modifierKey: string,
    defaultVisibility: "public" | "protected" | "private",
    ctx: CstParseContext
  ): SeasarFieldIR[] {
    const c = declNode.children || {};
    const { visibility, annotations } = this.extractModifiersAndAnnotations(
      c[modifierKey],
      ctx.source,
      defaultVisibility
    );
    const baseType = this.extractTypeText(c.unannType?.[0], ctx.source);
    if (!baseType) return [];

    const isBinding = annotations.some(a => a === "Binding" || a === "Inject" || a === "Autowired");
    const docComment = this.findLeadingDocComment(ctx.comments, declNode.location?.startOffset, ctx.source);

    const declarators: any[] = c.variableDeclaratorList?.[0]?.children?.variableDeclarator || [];
    const results: SeasarFieldIR[] = [];

    for (const d of declarators) {
      const varId = d.children?.variableDeclaratorId?.[0]?.children;
      const name = varId?.Identifier?.[0]?.image;
      if (!name) continue;

      const extraDims = this.extractDimsText(varId?.dims?.[0], ctx.source);
      results.push({
        name,
        type: `${baseType}${extraDims}`,
        visibility,
        isBinding,
        docComment
      });
    }

    return results;
  }

  private extractMethodDeclaration(
    methodNode: any,
    modifierKey: string,
    ownerClassName: string,
    ownerLayer: ComponentLayer,
    ctx: CstParseContext
  ): SeasarMethodIR | null {
    const c = methodNode.children || {};
    const { annotations, rawAnnotations } = this.extractModifiersAndAnnotations(c[modifierKey], ctx.source);
    const docComment = this.findLeadingDocComment(ctx.comments, methodNode.location?.startOffset, ctx.source);

    const header = c.methodHeader?.[0]?.children;
    if (!header) return null;

    const resultNode = header.result?.[0];
    const returnType = resultNode ? this.extractTypeText(resultNode, ctx.source) : "void";

    const declarator = header.methodDeclarator?.[0]?.children;
    const name: string | undefined = declarator?.Identifier?.[0]?.image;
    if (!name) return null;

    // @Sql("...") / @Sql(value = "...") の抽出
    let sqlFile: string | undefined;
    for (const rawAnn of rawAnnotations) {
      const sqlMatch = rawAnn.match(/^@Sql\s*\(\s*(?:value\s*=\s*)?["']([^"']+)["']\s*\)/);
      if (sqlMatch) {
        sqlFile = sqlMatch[1];
        break;
      }
    }

    const isTransactional = annotations.includes("Transactional") || annotations.includes("Aspect");

    // パラメータ解析 (CST ベースなのでネストしたジェネリクス・アノテーション引数内のカンマを正確に処理)
    const parameters: { name: string; type: string; docComment?: string }[] = [];
    const formalParams: any[] = declarator?.formalParameterList?.[0]?.children?.formalParameter || [];

    for (const fp of formalParams) {
      const fc = fp.children || {};
      if (fc.variableParaRegularParameter?.[0]) {
        const reg = fc.variableParaRegularParameter[0].children || {};
        const pType = this.extractTypeText(reg.unannType?.[0], ctx.source);
        const varId = reg.variableDeclaratorId?.[0]?.children;
        const pName = varId?.Identifier?.[0]?.image;
        if (pType && pName) {
          const extraDims = this.extractDimsText(varId?.dims?.[0], ctx.source);
          parameters.push({ name: pName, type: `${pType}${extraDims}` });
        }
      } else if (fc.variableArityParameter?.[0]) {
        const arity = fc.variableArityParameter[0].children || {};
        const pType = this.extractTypeText(arity.unannType?.[0], ctx.source);
        const pName = arity.Identifier?.[0]?.image;
        if (pType && pName) {
          parameters.push({ name: pName, type: `${pType}[]` });
        }
      }
    }

    // Action レイヤーの場合のエンドポイントおよび HTTP メソッドの推定
    let httpMethod: "GET" | "POST" | "ALL" | undefined;
    let routePath: string | undefined;

    if (ownerLayer === "action") {
      const baseName = ownerClassName.replace(/(?:Action|Controller)$/, "").replace(/^[A-Z]/, ch => ch.toLowerCase());
      routePath = name === "index" ? `/${baseName}` : `/${baseName}/${name}`;

      const lower = name.toLowerCase();
      if (/^(?:submit|insert|update|delete|save|post)/.test(lower)) {
        httpMethod = "POST";
      } else if (/^(?:index|show|find|get|list|display)/.test(lower)) {
        httpMethod = "GET";
      } else {
        httpMethod = "ALL";
      }
    }

    return {
      name,
      returnType,
      parameters,
      sqlFile,
      isTransactional,
      annotations,
      docComment,
      httpMethod,
      routePath
    };
  }

  private extractModifiersAndAnnotations(
    modifiers: any[] | undefined,
    source: string,
    defaultVisibility: "public" | "protected" | "private" = "public"
  ): {
    visibility: "public" | "protected" | "private";
    annotations: string[];
    rawAnnotations: string[];
  } {
    let visibility: "public" | "protected" | "private" = defaultVisibility;
    const annotations: string[] = [];
    const rawAnnotations: string[] = [];

    if (!modifiers) {
      return { visibility, annotations, rawAnnotations };
    }

    for (const mod of modifiers) {
      const mc = mod.children || {};
      if (mc.Public) visibility = "public";
      else if (mc.Protected) visibility = "protected";
      else if (mc.Private) visibility = "private";
      else if (mc.annotation?.[0]) {
        const annNode = mc.annotation[0];
        const rawAnn = this.sliceNode(annNode, source).trim();
        rawAnnotations.push(rawAnn);

        const typeNameNode = annNode.children?.typeName?.[0];
        if (typeNameNode) {
          const fullName = this.sliceNode(typeNameNode, source).replace(/\s+/g, "");
          const simpleName = fullName.includes(".") ? fullName.split(".").pop()! : fullName;
          annotations.push(simpleName);
        }
      }
    }

    return { visibility, annotations, rawAnnotations };
  }

  private hasPublicModifier(modifiers: any[] | undefined): boolean {
    if (!modifiers) return false;
    return modifiers.some(m => Boolean(m.children?.Public));
  }

  private extractTypeIdentifier(node: any): string {
    return node?.children?.Identifier?.[0]?.image || "";
  }

  private extractTypeText(node: CstNode | undefined, source: string): string {
    if (!node?.location) return "";
    return this.sliceNode(node, source)
      // 型パラメータ内のアノテーション（例: List<@NonNull String>）を除去
      .replace(/@[a-zA-Z0-9_.]+(?:\([^)]*\))?\s+/g, "")
      .replace(/\s+/g, " ")
      .replace(/\s*<\s*/g, "<")
      .replace(/\s*>\s*/g, ">")
      .replace(/\s*,\s*/g, ", ")
      .replace(/\s*\[\s*\]/g, "[]")
      .replace(/\s*\.\s*/g, ".")
      .trim();
  }

  private extractDimsText(dimsNode: CstNode | undefined, source: string): string {
    if (!dimsNode?.location) return "";
    const raw = this.sliceNode(dimsNode, source);
    const count = (raw.match(/\[\s*\]/g) || []).length;
    return "[]".repeat(count);
  }

  private sliceNode(node: CstNode, source: string): string {
    if (!node?.location) return "";
    return source.slice(node.location.startOffset, node.location.endOffset + 1);
  }

  private findLeadingDocComment(
    comments: IToken[],
    declStartOffset: number | undefined,
    source: string
  ): string | undefined {
    if (declStartOffset === undefined || comments.length === 0) return undefined;

    let cursor = declStartOffset;
    for (let i = comments.length - 1; i >= 0; i--) {
      const c = comments[i];
      if (c.endOffset >= cursor) continue;

      const gap = source.slice(c.endOffset + 1, cursor);
      if (gap.trim().length > 0) {
        // コメントと宣言の間にコード・別トークンが挟まっている場合は終了
        break;
      }

      if (c.image.startsWith("/**")) {
        return cleanDocComment(c.image);
      }

      // 通常の行・ブロックコメントを挟んで直前の JavaDoc を辿る
      cursor = c.startOffset;
    }

    return undefined;
  }

  private formatJavaParserError(rawMessage: string): string {
    const lines = rawMessage.split("\n").map(l => l.trim()).filter(Boolean);
    const headline = lines[0] || rawMessage;
    const foundLine = lines.find(l => l.startsWith("but found:"));
    const ruleLine = lines.find(l => l.startsWith("->"));
    return [headline, foundLine, ruleLine].filter(Boolean).join(" ");
  }

  private determineLayer(className: string, packageName: string): ComponentLayer {
    const lowerName = className.toLowerCase();
    const lowerPkg = packageName.toLowerCase();

    if (lowerName.endsWith("action") || lowerPkg.includes(".action")) return "action";
    if (lowerName.endsWith("form") || lowerPkg.includes(".form")) return "form";
    if (lowerName.endsWith("dto") || lowerPkg.includes(".dto")) return "dto";
    if (lowerName.endsWith("logic") || lowerName.endsWith("service") || lowerPkg.includes(".logic") || lowerPkg.includes(".service")) return "logic";
    if (lowerName.endsWith("dao") || lowerPkg.includes(".dao")) return "dao";
    if (lowerPkg.includes(".entity") || lowerPkg.includes(".bean")) return "entity";
    return "other";
  }
}
