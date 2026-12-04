export interface CodingTestCaseInput {
  input: string
  expectedOutput: string
  hidden?: boolean
}

export interface CodingTestResult {
  caseIndex: number
  input: string | null
  expectedOutput: string | null
  actualOutput: string | null
  stderr?: string | null
  passed: boolean
  hidden: boolean
  status: string
  time: number | null
  memory: number | null
}

function stripDuplicateCppSolutionStub(driverCode: string): string {
  // AI-generated C++ drivers sometimes include a forward or dummy `class Solution { ... };`
  // which causes a `redefinition of 'class Solution'` compilation error when prepending candidate code.
  return driverCode
    .replace(/\bclass\s+Solution\s*\{[\s\S]*?\}\s*;/g, "")
    .replace(/\bclass\s+Solution\s*;/g, "")
}

function findCppSolutionMethod(code: string): string | undefined {
  const methods = Array.from(
    code.matchAll(
      /\b(?:auto|[A-Za-z_]\w*(?:::\w+)*(?:\s*<[^;{}]*>)?(?:\s*[*&]\s*)?)\s+([A-Za-z_]\w*)\s*\([^;{}]*\)\s*(?:const\s*)?\{/g
    ),
    (match) => match[1]
  ).filter((name) => name !== "main")
  return methods.includes("solve") ? "solve" : methods[0]
}

function buildCppVectorIntTwoSumDriver(code: string): string | undefined {
  const signature = code.match(
    /\b(?:std::)?vector\s*<\s*int\s*>\s+([A-Za-z_]\w*)\s*\(\s*(?:const\s+)?(?:std::)?vector\s*<\s*int\s*>\s*&\s*[A-Za-z_]\w*\s*,\s*int\s+[A-Za-z_]\w*\s*\)/
  )
  if (!signature) return undefined

  const methodName = signature[1]
  return `
int main() {
    std::string firstLine;
    std::string secondLine;
    if (!std::getline(std::cin, firstLine)) return 0;
    std::getline(std::cin, secondLine);

    auto stripNamedValue = [](std::string value) {
        std::size_t equals = value.find('=');
        if (equals != std::string::npos) value = value.substr(equals + 1);
        return value;
    };

    std::size_t closingBracket = firstLine.find(']');
    if (closingBracket != std::string::npos && secondLine.empty()) {
        secondLine = firstLine.substr(closingBracket + 1);
        firstLine = firstLine.substr(0, closingBracket + 1);
    }

    firstLine = stripNamedValue(firstLine);
    secondLine = stripNamedValue(secondLine);
    for (char& ch : firstLine) {
        if (ch == '[' || ch == ']' || ch == ',') ch = ' ';
    }

    std::vector<int> nums;
    std::istringstream input(firstLine);
    int value;
    while (input >> value) nums.push_back(value);
    int target = std::stoi(secondLine);

    Solution solution;
    std::vector<int> result = solution.${methodName}(nums, target);
    std::cout << '[';
    for (std::size_t i = 0; i < result.size(); ++i) {
        if (i) std::cout << ',';
        std::cout << result[i];
    }
    std::cout << ']';
    return 0;
}
`.trim()
}

function findGoSolutionMethod(code: string): string | undefined {
  return code.match(/\bfunc\s*\(\s*\w+\s+\*?Solution\s*\)\s+([A-Za-z_]\w*)\s*\(/)?.[1]
}

function findRustSolutionMethod(code: string): string | undefined {
  const methods = Array.from(code.matchAll(/\bfn\s+([A-Za-z_]\w*)\s*\(/g), (match) => match[1])
    .filter((name) => name !== "main")
  return methods.includes("solve") ? "solve" : methods[0]
}

export function normalizeCodeOutput(s: string): string {
  return String(s ?? "").trim().replace(/\r\n/g, "\n").replace(/\r/g, "\n")
}

export function normalizeCodeOutputLenient(s: string): string {
  return normalizeCodeOutput(s).replace(/\s+/g, "")
}

function unwrapMatchingQuotes(s: string): string {
  const t = s.trim()
  if (t.length >= 2) {
    if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
      return t.slice(1, -1)
    }
  }
  return t
}

function tryCanonicalJsonComparison(a: string, b: string): boolean {
  const parseFlexible = (raw: string): unknown | undefined => {
    const t = raw.trim()
    if (!t) return undefined
    try {
      return JSON.parse(t)
    } catch {
      // Handle Python-style booleans/None/single-quoted lists like ['a', 'b'] or True/False
      if (t === "True") return true
      if (t === "False") return false
      if (t === "None") return null
      if ((t.startsWith("[") && t.endsWith("]")) || (t.startsWith("{") && t.endsWith("}"))) {
        try {
          const normalized = t
            .replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, (_, inner) => JSON.stringify(inner))
            .replace(/\bTrue\b/g, "true")
            .replace(/\bFalse\b/g, "false")
            .replace(/\bNone\b/g, "null")
          return JSON.parse(normalized)
        } catch {
          return undefined
        }
      }
      return undefined
    }
  }

  // Handle C++ printing bool as "1"/"0" when expectedOutput is "true"/"false"
  const normA = a.trim().toLowerCase()
  const normB = b.trim().toLowerCase()
  if ((normA === "1" && normB === "true") || (normA === "0" && normB === "false")) return true
  if ((normB === "1" && normA === "true") || (normB === "0" && normA === "false")) return true

  const pa = parseFlexible(a)
  const pb = parseFlexible(b)
  if (pa !== undefined && pb !== undefined) {
    if (typeof pa === "number" && typeof pb === "number") {
      return Math.abs(pa - pb) <= 1e-6
    }
    if (typeof pa === "boolean" && typeof pb === "boolean") {
      return pa === pb
    }
    if (Array.isArray(pa) && Array.isArray(pb) && pa.length === pb.length) {
      return pa.every((item, idx) => {
        if (typeof item === "number" && typeof pb[idx] === "number") {
          return Math.abs(item - pb[idx]) <= 1e-6
        }
        return JSON.stringify(item) === JSON.stringify(pb[idx])
      })
    }
    return JSON.stringify(pa) === JSON.stringify(pb)
  }

  return false
}

/**
 * Compares candidate stdout against expectedOutput tolerating whitespace differences,
 * quoted vs unquoted string outputs (json.dumps vs System.out.println), Python vs JSON
 * booleans/single quotes, numeric precision formatting (3.0 vs 3), and space-separated arrays.
 */
export function codingOutputsMatch(actualStdout: string, expectedOutput: string): boolean {
  const s1 = normalizeCodeOutput(actualStdout)
  const s2 = normalizeCodeOutput(expectedOutput)
  if (s1 === s2) return true
  if (normalizeCodeOutputLenient(s1) === normalizeCodeOutputLenient(s2)) return true

  // Quoted vs unquoted single string equivalence (`"olleh"` vs `olleh`, `""` vs ``)
  const u1 = unwrapMatchingQuotes(s1)
  const u2 = unwrapMatchingQuotes(s2)
  if (u1 === u2) return true
  if (normalizeCodeOutputLenient(u1) === normalizeCodeOutputLenient(u2) && s1 !== "" && s2 !== "") return true

  if (tryCanonicalJsonComparison(s1, s2)) return true

  // Space-separated vector vs bracketed JSON array tolerance (`1 2 3` vs `[1,2,3]`)
  if ((s1.startsWith("[") && s1.endsWith("]")) || (s2.startsWith("[") && s2.endsWith("]"))) {
    const tokens1 = s1.replace(/^\[|\]$/g, "").replace(/,/g, " ").trim().split(/\s+/).filter(Boolean)
    const tokens2 = s2.replace(/^\[|\]$/g, "").replace(/,/g, " ").trim().split(/\s+/).filter(Boolean)
    if (tokens1.length > 0 && tokens1.length === tokens2.length && tokens1.every((t, i) => unwrapMatchingQuotes(t) === unwrapMatchingQuotes(tokens2[i]))) {
      return true
    }
  }

  return false
}

/**
 * Wraps candidate solution code with a multi-argument, edge-case-safe stdin/stdout driver
 * for the target language when the candidate did not provide their own main entrypoint.
 */
export function assembleFullCode(code: string, driverCode: string, language: string): string {
  const lang = (language || "").toLowerCase().trim()

  // If user provided their own main function, do not attach driver code
  if ((lang === "java" || lang === "cpp" || lang === "c") && /\bmain\s*\(/.test(code)) {
    return code
  }
  if (lang === "go" && /\bfunc\s+main\s*\(/.test(code)) {
    return code
  }
  if (lang === "rust" && /\bfn\s+main\s*\(/.test(code)) {
    return code
  }
  if (lang === "python" && (/if\s+__name__\s*==\s*['"]__main__['"]/.test(code) || /def\s+main\s*\(/.test(code))) {
    const typingPrelude =
      /from\s+__future__\s+import\s+annotations/.test(code)
        ? ""
        : "from __future__ import annotations\nfrom typing import Any, Dict, List, Optional, Set, Tuple\n"
    return `${typingPrelude}${code}`.trim()
  }

  if (lang === "java") {
    const importRegex = /^\s*import\s+[^;]+;\s*$/gm
    const imports = new Set<string>()
    imports.add("import java.util.*;")
    imports.add("import java.lang.reflect.*;")

    const cleanCode = code.replace(importRegex, (m) => {
      imports.add(m.trim())
      return ""
    })

    const nonPublicCode = cleanCode.replace(/\bpublic\s+class\s+Solution\b/g, "class Solution")

    const robustJavaDriver = `
public class Main {
    private static String unwrapQuotes(String s) {
        String t = s.trim();
        if (t.length() >= 2 && ((t.startsWith("\\"") && t.endsWith("\\"")) || (t.startsWith("'") && t.endsWith("'")))) {
            return t.substring(1, t.length() - 1);
        }
        return t;
    }

    private static String stripNamedPrefix(String s) {
        String t = s.trim();
        int eq = t.indexOf('=');
        if (eq > 0 && eq < 24 && !t.startsWith("[") && !t.startsWith("\\"") && !t.startsWith("'")) {
            String left = t.substring(0, eq).trim();
            if (left.matches("[A-Za-z_][A-Za-z0-9_]*")) {
                return t.substring(eq + 1).trim();
            }
        }
        return t;
    }

    private static String[] parseStringArray(String raw) {
        String t = raw.trim();
        if (t.equals("[]")) return new String[0];
        if (t.startsWith("[") && t.endsWith("]")) t = t.substring(1, t.length() - 1).trim();
        if (t.isEmpty()) return new String[0];
        List<String> out = new ArrayList<>();
        StringBuilder cur = new StringBuilder();
        boolean inQuotes = false;
        char quoteChar = 0;
        for (int i = 0; i < t.length(); i++) {
            char ch = t.charAt(i);
            if ((ch == '"' || ch == 39) && (i == 0 || t.charAt(i - 1) != 92)) {
                if (!inQuotes) { inQuotes = true; quoteChar = ch; continue; }
                else if (quoteChar == ch) { inQuotes = false; continue; }
            }
            if (!inQuotes && ch == ',') {
                out.add(unwrapQuotes(cur.toString()));
                cur.setLength(0);
            } else {
                cur.append(ch);
            }
        }
        out.add(unwrapQuotes(cur.toString()));
        return out.toArray(new String[0]);
    }

    public static void main(String[] args) throws Exception {
        Scanner sc = new Scanner(System.in);
        List<String> rawLines = new ArrayList<>();
        while (sc.hasNextLine()) {
            rawLines.add(sc.nextLine());
        }
        List<String> lines = new ArrayList<>();
        for (String rl : rawLines) {
            String trimmed = rl.trim();
            if (!trimmed.isEmpty()) lines.add(trimmed);
        }
        if (lines.isEmpty() && !rawLines.isEmpty()) {
            lines.add("");
        }

        Solution sol = new Solution();
        Method[] methods = Solution.class.getDeclaredMethods();
        Method targetMethod = null;
        for (Method m : methods) {
            if (m.getName().equals("solve")) {
                targetMethod = m;
                break;
            }
        }
        if (targetMethod == null) {
            for (Method m : methods) {
                if (Modifier.isPublic(m.getModifiers())) {
                    targetMethod = m;
                    break;
                }
            }
        }
        if (targetMethod == null) return;
        targetMethod.setAccessible(true);

        Class<?>[] paramTypes = targetMethod.getParameterTypes();
        Type[] genericParamTypes = targetMethod.getGenericParameterTypes();
        Object[] invokeArgs = new Object[paramTypes.length];

        if (lines.size() == 1 && paramTypes.length > 1 && lines.get(0).contains(",") && !lines.get(0).startsWith("\\"")) {
            // Split top-level comma arguments such as "[2,7,11,15], 9" or "nums = [2,7,11,15], target = 9"
            List<String> splitTop = new ArrayList<>();
            StringBuilder cur = new StringBuilder();
            int depth = 0;
            boolean inQ = false;
            String single = lines.get(0);
            for (int i = 0; i < single.length(); i++) {
                char c = single.charAt(i);
                if (c == '"' && (i == 0 || single.charAt(i - 1) != 92)) inQ = !inQ;
                if (!inQ) {
                    if (c == '[' || c == '{' || c == '(') depth++;
                    else if (c == ']' || c == '}' || c == ')') depth = Math.max(0, depth - 1);
                    else if (c == ',' && depth == 0) {
                        splitTop.add(cur.toString().trim());
                        cur.setLength(0);
                        continue;
                    }
                }
                cur.append(c);
            }
            if (cur.length() > 0) splitTop.add(cur.toString().trim());
            if (splitTop.size() == paramTypes.length) {
                lines = splitTop;
            }
        }

        for (int i = 0; i < paramTypes.length; i++) {
            Class<?> pt = paramTypes[i];
            String val = i < lines.size() ? stripNamedPrefix(lines.get(i)) : "";
            if (pt == int[].class) {
                val = val.replace("[", "").replace("]", "").replace(",", " ").trim();
                String[] parts = val.isEmpty() ? new String[0] : val.split("\\\\s+");
                int[] arr = new int[parts.length];
                for (int j = 0; j < parts.length; j++) arr[j] = Integer.parseInt(parts[j]);
                invokeArgs[i] = arr;
            } else if (pt == long[].class) {
                val = val.replace("[", "").replace("]", "").replace(",", " ").trim();
                String[] parts = val.isEmpty() ? new String[0] : val.split("\\\\s+");
                long[] arr = new long[parts.length];
                for (int j = 0; j < parts.length; j++) arr[j] = Long.parseLong(parts[j]);
                invokeArgs[i] = arr;
            } else if (pt == double[].class) {
                val = val.replace("[", "").replace("]", "").replace(",", " ").trim();
                String[] parts = val.isEmpty() ? new String[0] : val.split("\\\\s+");
                double[] arr = new double[parts.length];
                for (int j = 0; j < parts.length; j++) arr[j] = Double.parseDouble(parts[j]);
                invokeArgs[i] = arr;
            } else if (pt == boolean[].class) {
                val = val.replace("[", "").replace("]", "").replace(",", " ").trim();
                String[] parts = val.isEmpty() ? new String[0] : val.split("\\\\s+");
                boolean[] arr = new boolean[parts.length];
                for (int j = 0; j < parts.length; j++) arr[j] = Boolean.parseBoolean(parts[j]);
                invokeArgs[i] = arr;
            } else if (pt == char[].class) {
                String[] parts = parseStringArray(val);
                if (parts.length > 1 || (val.trim().startsWith("[") && parts.length == 1 && parts[0].length() == 1)) {
                    char[] carr = new char[parts.length];
                    for (int j = 0; j < parts.length; j++) carr[j] = parts[j].isEmpty() ? 0 : parts[j].charAt(0);
                    invokeArgs[i] = carr;
                } else {
                    invokeArgs[i] = unwrapQuotes(val).toCharArray();
                }
            } else if (pt == int[][].class) {
                String trimmed = val.trim();
                if (trimmed.equals("[]") || trimmed.length() <= 2) {
                    invokeArgs[i] = new int[0][0];
                } else {
                    String inner = trimmed.substring(1, trimmed.length() - 1).trim();
                    String[] rowStrs = inner.split("\\\\],\\\\s*\\\\[");
                    int[][] mat = new int[rowStrs.length][];
                    for (int r = 0; r < rowStrs.length; r++) {
                        String rowClean = rowStrs[r].replace("[", "").replace("]", "").replace(",", " ").trim();
                        String[] nums = rowClean.isEmpty() ? new String[0] : rowClean.split("\\\\s+");
                        mat[r] = new int[nums.length];
                        for (int c = 0; c < nums.length; c++) mat[r][c] = Integer.parseInt(nums[c]);
                    }
                    invokeArgs[i] = mat;
                }
            } else if (pt == String[].class) {
                invokeArgs[i] = parseStringArray(val);
            } else if (List.class.isAssignableFrom(pt)) {
                String gStr = genericParamTypes[i].toString();
                if (gStr.contains("List<java.lang.String>")) {
                    invokeArgs[i] = new ArrayList<>(Arrays.asList(parseStringArray(val)));
                } else if (gStr.contains("List<java.util.List<java.lang.Integer>>")) {
                    String trimmed = val.trim();
                    List<List<Integer>> outer = new ArrayList<>();
                    if (!trimmed.equals("[]") && trimmed.length() > 2) {
                        String inner = trimmed.substring(1, trimmed.length() - 1).trim();
                        String[] rowStrs = inner.split("\\\\],\\\\s*\\\\[");
                        for (String rs : rowStrs) {
                            String rc = rs.replace("[", "").replace("]", "").replace(",", " ").trim();
                            List<Integer> row = new ArrayList<>();
                            if (!rc.isEmpty()) {
                                for (String n : rc.split("\\\\s+")) row.add(Integer.parseInt(n));
                            }
                            outer.add(row);
                        }
                    }
                    invokeArgs[i] = outer;
                } else {
                    String clean = val.replace("[", "").replace("]", "").replace(",", " ").trim();
                    List<Integer> list = new ArrayList<>();
                    if (!clean.isEmpty()) {
                        for (String p : clean.split("\\\\s+")) list.add(Integer.parseInt(p));
                    }
                    invokeArgs[i] = list;
                }
            } else if (pt == int.class || pt == Integer.class) {
                invokeArgs[i] = Integer.parseInt(unwrapQuotes(val).trim());
            } else if (pt == long.class || pt == Long.class) {
                invokeArgs[i] = Long.parseLong(unwrapQuotes(val).trim());
            } else if (pt == double.class || pt == Double.class) {
                invokeArgs[i] = Double.parseDouble(unwrapQuotes(val).trim());
            } else if (pt == boolean.class || pt == Boolean.class) {
                invokeArgs[i] = Boolean.parseBoolean(unwrapQuotes(val).trim().toLowerCase());
            } else if (pt == char.class || pt == Character.class) {
                String u = unwrapQuotes(val);
                invokeArgs[i] = u.isEmpty() ? 0 : u.charAt(0);
            } else if (pt == String.class) {
                invokeArgs[i] = unwrapQuotes(val);
            } else {
                invokeArgs[i] = val;
            }
        }

        Object result = targetMethod.invoke(sol, invokeArgs);
        if (targetMethod.getReturnType() == void.class && invokeArgs.length > 0) {
            result = invokeArgs[0];
        }
        if (result instanceof int[]) {
            System.out.println(Arrays.toString((int[]) result));
        } else if (result instanceof long[]) {
            System.out.println(Arrays.toString((long[]) result));
        } else if (result instanceof double[]) {
            System.out.println(Arrays.toString((double[]) result));
        } else if (result instanceof boolean[]) {
            System.out.println(Arrays.toString((boolean[]) result));
        } else if (result instanceof char[]) {
            System.out.println(Arrays.toString((char[]) result));
        } else if (result instanceof int[][]) {
            System.out.println(Arrays.deepToString((int[][]) result));
        } else if (result instanceof Object[]) {
            System.out.println(Arrays.toString((Object[]) result));
        } else {
            System.out.println(result);
        }
    }
}
`
    const importHeader = Array.from(imports).join("\n")
    return `${importHeader}\n\n${nonPublicCode}\n\n${robustJavaDriver}`.trim()
  }

  if (lang === "python") {
    const hasFutureImport = /^\s*from\s+__future__\s+import\b/m.test(code)
    const futureLine = hasFutureImport ? "" : "from __future__ import annotations\n"
    const typingImport = "from typing import Any, Dict, List, Optional, Set, Tuple\n"

    const robustPyDriver = `
if __name__ == '__main__':
    import sys, json, inspect, ast, re
    sol = Solution()
    raw_input_text = sys.stdin.read()
    if '\\n' not in raw_input_text and '\\\\n' in raw_input_text and not (raw_input_text.strip().startswith('"') and raw_input_text.strip().endswith('"')):
        raw_input_text = raw_input_text.replace('\\\\n', '\\n')
    lines = [l.strip() for l in raw_input_text.splitlines() if l.strip()]
    if not lines and raw_input_text is not None:
        lines = [""]
    target_method = getattr(sol, 'solve', None)
    if target_method is None:
        methods = [getattr(sol, name) for name in dir(sol) if callable(getattr(sol, name)) and not name.startswith('_')]
        target_method = methods[0] if methods else None
    if target_method:
        sig = inspect.signature(target_method)
        params = [p for p in sig.parameters.values() if p.kind in (inspect.Parameter.POSITIONAL_OR_KEYWORD, inspect.Parameter.POSITIONAL_ONLY)]
        has_varargs = any(p.kind == inspect.Parameter.VAR_POSITIONAL for p in sig.parameters.values())
        num_params = len(params)

        def _parse_val(s):
            t = s.strip()
            m_assign = re.match(r'^[A-Za-z_][A-Za-z0-9_]*\\s*=\\s*(.+)$', t)
            if m_assign and not (t.startswith('[') or t.startswith('{') or t.startswith('"') or t.startswith("'")):
                t = m_assign.group(1).strip()
            if t == "":
                return ""
            for fn in (json.loads, ast.literal_eval):
                try:
                    return fn(t)
                except Exception:
                    pass
            return t

        if len(lines) == 1 and num_params > 1 and ',' in lines[0] and not (lines[0].startswith('"') and lines[0].endswith('"')):
            parts = []
            buf = []
            depth = 0
            in_q = False
            q_char = ''
            line0 = lines[0]
            for idx, ch in enumerate(line0):
                if ch in ('"', "'") and (idx == 0 or line0[idx - 1] != '\\\\'):
                    if not in_q:
                        in_q = True
                        q_char = ch
                    elif q_char == ch:
                        in_q = False
                if not in_q:
                    if ch in '[{(':
                        depth += 1
                    elif ch in ']})':
                        depth = max(0, depth - 1)
                    elif ch == ',' and depth == 0:
                        parts.append(''.join(buf).strip())
                        buf = []
                        continue
                buf.append(ch)
            if buf:
                parts.append(''.join(buf).strip())
            if len(parts) == num_params:
                lines = parts

        parsed_args = [_parse_val(l) for l in lines]
        if len(parsed_args) == 1 and num_params > 1 and isinstance(parsed_args[0], str) and ' ' in parsed_args[0].strip():
            space_parts = [_parse_val(tok) for tok in parsed_args[0].strip().split()]
            if len(space_parts) == num_params:
                parsed_args = space_parts

        if has_varargs or len(parsed_args) == num_params:
            res = target_method(*parsed_args)
        elif len(parsed_args) == 1 and isinstance(parsed_args[0], (list, tuple)) and len(parsed_args[0]) == num_params and num_params > 1:
            res = target_method(*parsed_args[0])
        elif len(parsed_args) < num_params:
            padded = list(parsed_args) + [""] * (num_params - len(parsed_args))
            res = target_method(*padded)
        else:
            res = target_method(*parsed_args[:num_params])

        if res is None and parsed_args and isinstance(parsed_args[0], list):
            res = parsed_args[0]
        if isinstance(res, tuple):
            res = list(res)
        print(json.dumps(res))
`
    const bodyWithTyping = hasFutureImport
      ? code.replace(/^(\s*from\s+__future__\s+import[^\n]*\n)/m, `$1${typingImport}`)
      : `${futureLine}${typingImport}${code}`
    return `${bodyWithTyping}\n\n${robustPyDriver}`.trim()
  }

  if (lang === "javascript" || lang === "typescript") {
    const robustJsDriver = `
const fs = require('fs');
const rawInput = fs.readFileSync(0, 'utf8');
const sol = new Solution();
const prototype = Object.getPrototypeOf(sol);
const prototypeMethod = Object.getOwnPropertyNames(prototype).find(name => name !== 'constructor' && typeof sol[name] === 'function');
const targetMethod = sol.solve ? sol.solve.bind(sol) : prototypeMethod ? sol[prototypeMethod].bind(sol) : Object.values(sol).find(f => typeof f === 'function');
if (targetMethod) {
    let lines = rawInput.split(/\\r?\\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length === 1 && lines[0].includes('\\\\n') && !(lines[0].startsWith('"') && lines[0].endsWith('"'))) {
        lines = lines[0].split('\\\\n').map(l => l.trim()).filter(Boolean);
    }
    if (lines.length === 0) lines = [''];
    const stripNamed = (s) => {
        const t = s.trim();
        const m = t.match(/^[A-Za-z_][A-Za-z0-9_]*\\s*=\\s*(.+)$/);
        return (m && !t.startsWith('[') && !t.startsWith('{') && !t.startsWith('"') && !t.startsWith("'")) ? m[1].trim() : t;
    };
    const parseVal = (raw) => {
        const t = stripNamed(raw);
        if (t === '') return '';
        if (t === 'True') return true;
        if (t === 'False') return false;
        if (t === 'None') return null;
        try { return JSON.parse(t); } catch {
            return (t !== '' && !isNaN(Number(t))) ? Number(t) : t;
        }
    };
    if (lines.length === 1 && targetMethod.length > 1 && lines[0].includes(',') && !(lines[0].startsWith('"') && lines[0].endsWith('"'))) {
        const parts = [];
        let buf = '';
        let depth = 0;
        let inQ = false;
        let qC = '';
        const l0 = lines[0];
        for (let i = 0; i < l0.length; i++) {
            const c = l0[i];
            if ((c === '"' || c === "'") && (i === 0 || l0[i - 1] !== '\\\\')) {
                if (!inQ) { inQ = true; qC = c; }
                else if (qC === c) { inQ = false; }
            }
            if (!inQ) {
                if (c === '[' || c === '{' || c === '(') depth++;
                else if (c === ']' || c === '}' || c === ')') depth = Math.max(0, depth - 1);
                else if (c === ',' && depth === 0) { parts.push(buf.trim()); buf = ''; continue; }
            }
            buf += c;
        }
        if (buf.trim()) parts.push(buf.trim());
        if (parts.length === targetMethod.length) lines = parts;
    }
    const parsedArgs = lines.map(parseVal);
    let result;
    if (parsedArgs.length === 1 && Array.isArray(parsedArgs[0]) && targetMethod.length > 1 && parsedArgs[0].length === targetMethod.length) {
        result = targetMethod(...parsedArgs[0]);
    } else if (parsedArgs.length < targetMethod.length) {
        const padded = [...parsedArgs];
        while (padded.length < targetMethod.length) padded.push('');
        result = targetMethod(...padded);
    } else {
        result = targetMethod(...parsedArgs);
    }
    if (result === undefined && Array.isArray(parsedArgs[0])) {
        result = parsedArgs[0];
    }
    console.log(JSON.stringify(result));
}
`
    return `${code}\n\n${robustJsDriver}`.trim()
  }

  if (lang === "cpp" || lang === "c") {
    const builtInCppDriver = lang === "cpp" ? buildCppVectorIntTwoSumDriver(code) : undefined
    if ((!driverCode || !driverCode.trim()) && !builtInCppDriver) return code

    const includeRegex = /^\s*#include\s*<[^>]+>\s*$/gm
    const includes = new Set<string>()
    if (lang === "cpp") {
      includes.add("#include <iostream>")
      includes.add("#include <sstream>")
      includes.add("#include <string>")
      includes.add("#include <vector>")
    }
    const cleanCode = code.replace(includeRegex, (m) => {
      includes.add(m.trim())
      return ""
    })
    let cleanDriver = builtInCppDriver || stripDuplicateCppSolutionStub(driverCode)
    if (lang === "cpp") {
      const methodName = findCppSolutionMethod(code)
      if (methodName && methodName !== "solve") {
        cleanDriver = cleanDriver.replace(/\bsolve(?=\s*\()/g, methodName)
      }
    }
    cleanDriver = cleanDriver.replace(includeRegex, (m) => {
      includes.add(m.trim())
      return ""
    })
    const namespaceDirective = lang === "cpp" && !/\busing\s+namespace\s+std\s*;/.test(code)
      ? "using namespace std;"
      : ""
    return `${Array.from(includes).join("\n")}\n${namespaceDirective}\n${cleanCode}\n\n${cleanDriver}`.trim()
  }

  if (lang === "go") {
    if (!driverCode || !driverCode.trim()) return code

    const pkgRe = /^\s*package\s+\w+\s*$/gm
    const singleImpRe = /^\s*import\s+("[^"]+")\s*$/gm
    const blockImpRe = /^\s*import\s*\(([\s\S]*?)\)\s*$/gm
    const imports = new Set<string>()
    const extractImports = (src: string) =>
      src
        .replace(pkgRe, "")
        .replace(blockImpRe, (_, inner: string) => {
          inner
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
            .forEach((imp) => imports.add(imp))
          return ""
        })
        .replace(singleImpRe, (_, imp: string) => {
          imports.add(imp.trim())
          return ""
        })
        .trim()
    const cleanCode = extractImports(code)
    let cleanDriver = extractImports(driverCode)
    const methodName = findGoSolutionMethod(code)
    if (methodName && methodName !== "Solve") {
      cleanDriver = cleanDriver.replace(/\bsol\.(?:Solve|solve)\s*\(/g, `sol.${methodName}(`)
    }
    const importHeader = imports.size > 0 ? `import (\n\t${Array.from(imports).join("\n\t")}\n)\n\n` : ""
    return `package main\n\n${importHeader}${cleanCode}\n\n${cleanDriver}`.trim()
  }

  if (lang === "rust") {
    if (!driverCode || !driverCode.trim()) return code

    const methodName = findRustSolutionMethod(code)
    const cleanDriver =
      methodName && methodName !== "solve"
        ? driverCode.replace(/\bSolution::solve\s*\(/g, `Solution::${methodName}(`)
        : driverCode
    return `${code}\n\n${cleanDriver}`
  }

  return `${code}\n\n${driverCode}`
}

const JUDGE0_URL = process.env.JUDGE0_URL || "http://16.192.215.199:2358"
const JUDGE0_LANGUAGES: Record<string, number> = {
  python: 71,
  javascript: 63,
  typescript: 74,
  java: 62,
  cpp: 54,
  c: 50,
  go: 60,
  rust: 73,
}

async function submitToJudge0(
  code: string,
  languageId: number,
  stdin: string,
  timeLimit: number,
  memoryLimit: number
): Promise<string> {
  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(`${JUDGE0_URL}/submissions?base64_encoded=true&wait=false`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          language_id: languageId,
          source_code: Buffer.from(code).toString("base64"),
          stdin: stdin ? Buffer.from(stdin).toString("base64") : "",
          cpu_time_limit: timeLimit,
          memory_limit: memoryLimit * 1024,
        }),
        signal: AbortSignal.timeout(12000),
      })
      if (!response.ok) {
        if ((response.status === 429 || response.status >= 500) && attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 300))
          continue
        }
        throw new Error(`Judge0 submit failed: ${response.status}`)
      }
      const { token } = await response.json()
      if (typeof token !== "string" || !token) throw new Error("No token returned from Judge0")
      return token
    } catch (error) {
      lastError = error
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 250))
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Judge0 submit failed")
}

async function pollJudge0(token: string): Promise<Record<string, unknown>> {
  for (let attempt = 0; attempt < 24; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, attempt < 6 ? 900 : 1200))
    const response = await fetch(
      `${JUDGE0_URL}/submissions/${token}?base64_encoded=true&fields=stdout,stderr,compile_output,status,exit_code,time,memory`,
      {
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(10000),
      }
    )
    if (!response.ok) throw new Error(`Judge0 polling failed: ${response.status}`)
    const data = await response.json()
    if (data.status?.id <= 2) continue
    return data
  }
  throw new Error("Judge0 execution timed out")
}

function decodeJudge0Output(value: unknown): string {
  if (typeof value !== "string" || !value) return ""
  try {
    return Buffer.from(value, "base64").toString("utf-8")
  } catch {
    return value
  }
}

export async function executeCodingTests({
  code,
  language,
  testCases,
  driverCode = "",
  timeLimit = 5,
  memoryLimit = 128,
  visibleOnly = false,
}: {
  code: string
  language: string
  testCases: CodingTestCaseInput[]
  driverCode?: string
  timeLimit?: number
  memoryLimit?: number
  visibleOnly?: boolean
}): Promise<CodingTestResult[]> {
  const normalizedLanguage = language.trim().toLowerCase().replace(/^c\+\+$/, "cpp")
  const languageId = JUDGE0_LANGUAGES[normalizedLanguage]
  if (!languageId) throw new Error(`Unsupported language: ${language}`)

  const indexedCases = testCases
    .map((testCase, caseIndex) => ({ testCase, caseIndex }))
    .filter(({ testCase }) => !visibleOnly || !testCase.hidden)
  const fullCode = assembleFullCode(code, driverCode, normalizedLanguage)

  const tokens = await Promise.all(
    indexedCases.map(({ testCase }) =>
      submitToJudge0(fullCode, languageId, testCase.input || "", timeLimit, memoryLimit)
    )
  )

  return Promise.all(
    tokens.map(async (token, index) => {
      const { testCase, caseIndex } = indexedCases[index]
      const data = await pollJudge0(token)
      const stdout = decodeJudge0Output(data.stdout)
      const stderr = decodeJudge0Output(data.stderr)
      const compileOutput = decodeJudge0Output(data.compile_output)
      const status = data.status as { id?: number; description?: string } | undefined
      const passed =
        status?.id === 3 &&
        !compileOutput &&
        codingOutputsMatch(stdout, testCase.expectedOutput)
      const hidden = Boolean(testCase.hidden)

      return {
        caseIndex,
        input: hidden ? null : testCase.input,
        expectedOutput: hidden ? null : testCase.expectedOutput,
        actualOutput: hidden ? null : compileOutput || stdout,
        stderr: hidden ? null : stderr || compileOutput || null,
        passed,
        hidden,
        status: status?.id === 3 && !passed ? "Wrong Answer" : status?.description || "Unknown",
        time: typeof data.time === "number" ? data.time : null,
        memory: typeof data.memory === "number" ? data.memory : null,
      }
    })
  )
}
