export interface YamlScalars {
  number: (key: string) => number;
  boolean: (key: string) => boolean;
  text: (key: string) => string;
  numbers: (key: string) => number[];
}

/** Reads a flat `key: value` YAML file. Lists are written inline: `[1, 2, 3]`. */
export function parseYamlScalars(yaml: string, source: string): YamlScalars {
  const values = new Map<string, string>();
  for (const raw of yaml.split(/\r?\n/)) {
    const line = raw.replace(/(^|\s)#.*$/, "").trim();
    if (!line) continue;
    const separator = line.indexOf(":");
    if (separator < 1) throw new Error(`Invalid ${source} config line: ${line}`);
    values.set(line.slice(0, separator).trim(), line.slice(separator + 1).trim().replace(/^(["'])(.*)\1$/, "$2"));
  }
  const text = (key: string) => {
    const value = values.get(key);
    if (value === undefined || value === "") throw new Error(`Missing ${source} value: ${key}`);
    return value;
  };
  const toNumber = (value: string, key: string) => {
    const result = Number(value);
    if (value.trim() === "" || !Number.isFinite(result)) throw new Error(`Invalid numeric ${source} value: ${key}`);
    return result;
  };
  return {
    text,
    number: (key) => toNumber(text(key), key),
    boolean: (key) => {
      const value = text(key);
      if (value !== "true" && value !== "false") throw new Error(`Invalid boolean ${source} value: ${key}`);
      return value === "true";
    },
    numbers: (key) => {
      const list = /^\[(.*)\]$/.exec(text(key));
      if (!list) throw new Error(`Invalid list ${source} value: ${key}`);
      return list[1].split(",").map((value) => toNumber(value, key));
    },
  };
}
